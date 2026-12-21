/**
 * 跨端手势识别引擎（电脑摄像头 + 手机前置摄像头）：
 * 支持五类核心浪漫手势（零冲突防抖设计）：
 *   ✊ 握拳（FIST）          → 幻化璀璨 3D 银河系 + 《卡农》
 *   💗 比心（HEART）         → 单手/双手比心，盛大烟花 + 浮现记忆照片画廊 + 《瞬间的永恒》
 *   ✌️ 两指张开（VICTORY）   → 一张一张翻看我们的回忆照片（保持可连续翻页）
 *   👋 手掌左滑（SWIPE_LEFT）→ 照片向左滑动切下一张（同步支持右滑切上一张）
 *   🖐 张开手掌静止（OPEN）  → 回到主界面星光圣诞树 + 《天空之城》
 */
import { STATE } from './config.js';

const MP_SOURCES = [
  {
    name: 'local-vendor',
    bundle: './vendor/mediapipe/vision_bundle.mjs',
    wasm: './vendor/mediapipe/wasm',
    model: './vendor/hand_landmarker.task',
  },
  {
    name: 'cdn',
    bundle: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs',
    wasm: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm',
    model: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
  },
];

const CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export class GestureController {
  constructor(callbacks) {
    this.callbacks = callbacks; // { onAction, onStatus, onDiag }
    this.video = document.getElementById('webcam');
    this.preview = document.getElementById('webcam-preview');
    this.pCtx = this.preview ? this.preview.getContext('2d') : null;
    this.wrapper = document.getElementById('webcam-wrapper');
    this.landmarker = null;
    this.stream = null;
    this.facingMode = 'user';
    this.running = false;
    this.lastVideoTime = -1;

    this.cand = null;
    this.candCount = 0;
    this.heartFrames = 0;
    this.heartCooldownUntil = 0;

    // ✌️ 两指张开连续翻页节拍控制
    this.victoryFrames = 0;
    this.victoryNextAt = 0;

    // 👋 手掌左右滑轨迹缓冲
    this.swipeTrack = [];
    this.swipeCooldownUntil = 0;

    this.modelState = '未开启';
    this.lastErr = '';
  }

  async start(facingMode = this.facingMode) {
    this.facingMode = facingMode || 'user';
    if (this.running) return true;
    if (!navigator.mediaDevices?.getUserMedia) {
      this.callbacks.onStatus('当前环境不支持摄像头 · 可使用触屏/按钮交互');
      return false;
    }

    this.callbacks.onStatus('正在请求摄像头权限…');
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: this.facingMode },
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30 },
        },
        audio: false,
      });
    } catch (err) {
      this.lastErr = err?.message || '权限被拒绝';
      this.callbacks.onStatus('未授权摄像头 · 仍可使用触屏/按钮操作');
      this.callbacks.onDiag(this.buildDiag('未授权'));
      return false;
    }

    this.video.srcObject = this.stream;
    this.video.muted = true;
    this.video.setAttribute('playsinline', '');
    this.video.setAttribute('webkit-playsinline', '');
    await this.video.play().catch(() => {});

    if (this.wrapper) this.wrapper.classList.add('active');
    STATE.cameraActive = true;
    this.callbacks.onStatus('摄像头已连接，正在加载手势模型…');

    if (!this.landmarker) {
      let lastLoadErr = null;
      for (const src of MP_SOURCES) {
        try {
          const MP = await import(src.bundle);
          const vision = await MP.FilesetResolver.forVisionTasks(src.wasm);
          const makeOpts = (delegate) => ({
            baseOptions: { modelAssetPath: src.model, delegate },
            runningMode: 'VIDEO',
            numHands: 2,
          });
          try {
            this.landmarker = await MP.HandLandmarker.createFromOptions(vision, makeOpts('GPU'));
            this.modelState = `GPU 就绪 (${src.name})`;
          } catch {
            this.landmarker = await MP.HandLandmarker.createFromOptions(vision, makeOpts('CPU'));
            this.modelState = `CPU 就绪 (${src.name})`;
          }
          break;
        } catch (err) {
          lastLoadErr = err;
        }
      }
      if (!this.landmarker) {
        this.modelState = '模型加载失败';
        this.lastErr = lastLoadErr?.message || String(lastLoadErr);
        this.callbacks.onStatus('手势模型加载失败 · 请检查网络或用触屏交互');
        this.callbacks.onDiag(this.buildDiag('加载失败'));
        this.stop();
        return false;
      }
    }

    this.running = true;
    this.callbacks.onStatus('手势已就绪：✊银河 / 💗烟花回忆 / ✌️翻看 / 👋左滑 / 🖐圣诞树');
    this.loop();
    return true;
  }

  stop() {
    this.running = false;
    STATE.cameraActive = false;
    STATE.hand.detected = false;
    STATE.hand.heartProgress = 0;
    this.swipeTrack = [];
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.video) this.video.srcObject = null;
    if (this.wrapper) this.wrapper.classList.remove('active');
    this.callbacks.onStatus('已关闭摄像头 · 触屏/鼠标模式');
  }

  toggle() {
    if (this.running) {
      this.stop();
      return false;
    }
    return this.start();
  }

  /** 手机端切换前置 / 后置摄像头 */
  async flipCamera() {
    const next = this.facingMode === 'user' ? 'environment' : 'user';
    this.stop();
    const ok = await this.start(next);
    if (ok) {
      this.callbacks.onStatus(next === 'user' ? '已切换至前置摄像头' : '已切换至后置摄像头');
    }
    return ok;
  }

  /** 判断双手比心（两只手拇指尖在下方靠近，食指尖在上方靠近） */
  detectTwoHandHeart(h1, h2) {
    const p1 = Math.max(dist(h1[0], h1[9]), 1e-4);
    const p2 = Math.max(dist(h2[0], h2[9]), 1e-4);
    const avgPalm = (p1 + p2) * 0.5;
    const thumbGap = dist(h1[4], h2[4]) / avgPalm;
    const indexGap = dist(h1[8], h2[8]) / avgPalm;
    const indexAvgY = (h1[8].y + h2[8].y) * 0.5;
    const thumbAvgY = (h1[4].y + h2[4].y) * 0.5;
    return thumbGap < 0.72 && indexGap < 0.72 && indexAvgY < thumbAvgY + 0.08;
  }

  /** 判断单手比心（韩式 Finger Heart） */
  detectFingerHeart(lm) {
    const palm = Math.max(dist(lm[0], lm[9]), 1e-4);
    const tiGap = dist(lm[4], lm[8]) / palm;
    const tipNearPip = dist(lm[4], lm[6]) / palm;
    const middleCurled = dist(lm[12], lm[0]) < dist(lm[10], lm[0]) * 1.15;
    const ringCurled = dist(lm[16], lm[0]) < dist(lm[14], lm[0]) * 1.15;
    const pinkyCurled = dist(lm[20], lm[0]) < dist(lm[18], lm[0]) * 1.15;
    const indexUp = lm[8].y < lm[5].y + 0.04;
    const thumbNotHidden = lm[4].y < lm[0].y;
    return tiGap < 0.34 && tipNearPip < 0.54 && middleCurled && ringCurled && pinkyCurled && indexUp && thumbNotHidden;
  }

  classifySingleHand(lm) {
    const palm = Math.max(dist(lm[0], lm[9]), 1e-4);
    const indexExt = dist(lm[8], lm[0]) > dist(lm[6], lm[0]) * 1.18;
    const middleExt = dist(lm[12], lm[0]) > dist(lm[10], lm[0]) * 1.18;
    const ringExt = dist(lm[16], lm[0]) > dist(lm[14], lm[0]) * 1.16;
    const pinkyExt = dist(lm[20], lm[0]) > dist(lm[18], lm[0]) * 1.16;
    const extended = (indexExt ? 1 : 0) + (middleExt ? 1 : 0) + (ringExt ? 1 : 0) + (pinkyExt ? 1 : 0);

    // ✌️ 两个手指张开：食指与中指伸直并明显张开，无名指与小指弯曲
    const vSpread = dist(lm[8], lm[12]) / palm;
    const twoFingerOpen = indexExt && middleExt && !ringExt && !pinkyExt && vSpread > 0.24;

    const fingerHeart = this.detectFingerHeart(lm);
    return { palm, extended, indexExt, middleExt, ringExt, pinkyExt, twoFingerOpen, vSpread, fingerHeart };
  }

  /** 检测手掌左滑 / 右滑（在镜像坐标中 x 向左减小为左滑，向右增大为右滑） */
  detectPalmSwipe(mirroredX, now) {
    this.swipeTrack.push({ x: mirroredX, t: now });
    // 只保留最近 340ms 的轨迹
    while (this.swipeTrack.length && now - this.swipeTrack[0].t > 340) {
      this.swipeTrack.shift();
    }
    if (this.swipeTrack.length < 4) return { swipe: null, dx: 0 };

    const oldest = this.swipeTrack[0];
    const dt = now - oldest.t;
    const dx = mirroredX - oldest.x;
    if (dt < 90) return { swipe: null, dx };

    if (now >= this.swipeCooldownUntil) {
      if (dx < -0.26) {
        this.swipeCooldownUntil = now + 760;
        this.swipeTrack = [];
        return { swipe: 'SWIPE_LEFT', dx };
      }
      if (dx > 0.26) {
        this.swipeCooldownUntil = now + 760;
        this.swipeTrack = [];
        return { swipe: 'SWIPE_RIGHT', dx };
      }
    }
    return { swipe: null, dx };
  }

  drawSkeleton(hands, highlightMode = '') {
    if (!this.pCtx || !this.preview) return;
    const w = this.preview.width;
    const h = this.preview.height;
    this.pCtx.save();
    this.pCtx.clearRect(0, 0, w, h);
    if (this.facingMode === 'user') {
      this.pCtx.translate(w, 0);
      this.pCtx.scale(-1, 1);
    }
    this.pCtx.drawImage(this.video, 0, 0, w, h);
    this.pCtx.fillStyle = 'rgba(10, 6, 14, 0.28)';
    this.pCtx.fillRect(0, 0, w, h);

    const strokeCol =
      highlightMode === 'HEART'
        ? '#ff7da8'
        : highlightMode === 'VICTORY'
          ? '#8ef5d4'
          : highlightMode === 'SWIPE'
            ? '#8ec8ff'
            : 'rgba(255, 224, 152, 0.85)';

    hands.forEach((lm) => {
      this.pCtx.strokeStyle = strokeCol;
      this.pCtx.lineWidth = 1.6;
      CONNECTIONS.forEach(([a, b]) => {
        this.pCtx.beginPath();
        this.pCtx.moveTo(lm[a].x * w, lm[a].y * h);
        this.pCtx.lineTo(lm[b].x * w, lm[b].y * h);
        this.pCtx.stroke();
      });
      this.pCtx.fillStyle = highlightMode === 'HEART' ? '#ffb5ce' : '#fff6dc';
      lm.forEach((pt, idx) => {
        this.pCtx.beginPath();
        this.pCtx.arc(pt.x * w, pt.y * h, idx === 4 || idx === 8 || idx === 12 ? 2.6 : 1.6, 0, Math.PI * 2);
        this.pCtx.fill();
      });
    });
    this.pCtx.restore();
  }

  buildDiag(extra = '') {
    return [
      `摄像头　　${STATE.cameraActive ? '已连接' : '未开启'}`,
      `识别模型　${this.modelState}`,
      `检测手数　${STATE.hand.handsCount}`,
      `当前手势　${STATE.hand.gesture}`,
      `比心进度　${Math.round(STATE.hand.heartProgress * 100)}%`,
      `当前场景　${STATE.mode}`,
      `当前轻音乐 ${STATE.activeTrack}`,
      extra || this.lastErr ? `调试　　　${extra || this.lastErr}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  loop() {
    if (!this.running) return;
    requestAnimationFrame(() => this.loop());
    if (!this.landmarker || !this.video || this.video.readyState < 2) return;
    if (this.video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.video.currentTime;

    const now = performance.now();

    try {
      const result = this.landmarker.detectForVideo(this.video, now);
      const hands = result?.landmarks || [];
      STATE.hand.handsCount = hands.length;

      if (!hands.length) {
        STATE.hand.detected = false;
        STATE.hand.gesture = 'NONE';
        this.heartFrames = Math.max(0, this.heartFrames - 1);
        this.victoryFrames = 0;
        this.swipeTrack = [];
        STATE.hand.heartProgress = this.heartFrames / 8;
        this.drawSkeleton([], '');
        this.callbacks.onDiag(this.buildDiag());
        return;
      }

      const primary = hands[0];
      const info = this.classifySingleHand(primary);

      // 前置摄像头镜像坐标 [-1, 1]（向左移变小，向右移变大）
      const mirX = this.facingMode === 'user' ? -(primary[9].x - 0.5) * 2 : (primary[9].x - 0.5) * 2;
      const mirY = (primary[9].y - 0.5) * 2;
      STATE.hand.detected = true;
      STATE.hand.x = mirX;
      STATE.hand.y = mirY;

      const twoHeart = hands.length >= 2 && this.detectTwoHandHeart(hands[0], hands[1]);
      const isHeart = twoHeart || info.fingerHeart;

      // 1. 优先识别：💗 比心（保持约 8 帧触发烟花 + 记忆照片 + 瞬间的永恒）
      if (isHeart) {
        this.drawSkeleton(hands, 'HEART');
        STATE.hand.gesture = 'HEART';
        this.swipeTrack = [];
        this.victoryFrames = 0;
        this.heartFrames = Math.min(8, this.heartFrames + 1);
        STATE.hand.heartProgress = this.heartFrames / 8;
        if (this.heartFrames >= 8 && now >= this.heartCooldownUntil && STATE.interactionEnabled) {
          this.heartCooldownUntil = now + 2000;
          this.heartFrames = 0;
          STATE.hand.heartProgress = 0;
          this.callbacks.onAction('HEART');
        }
        this.callbacks.onDiag(this.buildDiag('比心蓄力中'));
        return;
      }

      this.heartFrames = Math.max(0, this.heartFrames - 1);
      STATE.hand.heartProgress = this.heartFrames / 8;

      // 2. ✌️ 两个手指张开：一张一张翻看回忆照片
      if (info.twoFingerOpen) {
        this.drawSkeleton(hands, 'VICTORY');
        STATE.hand.gesture = 'VICTORY';
        this.swipeTrack = [];
        this.cand = null;
        this.candCount = 0;
        this.victoryFrames++;
        if (this.victoryFrames >= 4 && now >= this.victoryNextAt && STATE.interactionEnabled) {
          this.victoryNextAt = now + 1500;
          this.callbacks.onAction('VICTORY');
        }
        this.callbacks.onDiag(this.buildDiag(`vSpread=${info.vSpread.toFixed(2)}`));
        return;
      }
      this.victoryFrames = 0;

      // 3. 👋 手掌左滑 / 右滑（张开至少 3 指时追踪手掌横移速度）
      let swipeDx = 0;
      if (info.extended >= 3) {
        const sw = this.detectPalmSwipe(mirX, now);
        swipeDx = sw.dx;
        if (sw.swipe && STATE.interactionEnabled) {
          this.drawSkeleton(hands, 'SWIPE');
          STATE.hand.gesture = sw.swipe;
          this.cand = null;
          this.candCount = 0;
          this.callbacks.onAction(sw.swipe);
          this.callbacks.onDiag(this.buildDiag(`dx=${sw.dx.toFixed(2)}`));
          return;
        }
      } else {
        this.swipeTrack = [];
      }

      this.drawSkeleton(hands, '');

      // 4. ✊ 握拳（银河系 + 卡农）vs 🖐 静止张手（回到圣诞树 + 天空之城）
      let action = null;
      if (info.extended <= 1) {
        STATE.hand.gesture = 'FIST';
        action = 'FIST';
      } else if (info.extended >= 4 && Math.abs(swipeDx) < 0.09) {
        // 只有手掌基本静止时才判定为「张手回圣诞树」，绝不和「左滑照片」冲突
        STATE.hand.gesture = 'OPEN';
        action = 'OPEN';
      } else {
        STATE.hand.gesture = 'NONE';
      }

      if (action && STATE.interactionEnabled) {
        if (action === this.cand) this.candCount++;
        else {
          this.cand = action;
          this.candCount = 1;
        }
        const need = action === 'OPEN' ? 14 : 6;
        if (this.candCount >= need) {
          this.callbacks.onAction(action);
          this.cand = null;
          this.candCount = 0;
        }
      }

      this.callbacks.onDiag(
        this.buildDiag(`ext=${info.extended} dx=${swipeDx.toFixed(2)}`)
      );
    } catch (err) {
      this.lastErr = err?.message || String(err);
    }
  }
}
