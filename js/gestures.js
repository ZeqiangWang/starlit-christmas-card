/**
 * 跨端手势识别引擎（电脑摄像头 + 手机前置摄像头）：
 * - 基于 @mediapipe/tasks-vision HandLandmarker（最多检测 2 只手）
 * - GPU Delegate 失败时自动回退至 CPU Delegate（兼容更多手机浏览器）
 * - 支持四类核心手势：
 *   1. 张手（OPEN）→ 粒子散开成漫天星云，移动手掌旋转视角
 *   2. 握拳（FIST）→ 树合拢（从散开态合拢触发烟花）
 *   3. 捏合（PINCH）→ 抓取/放大照片
 *   4. 比心（HEART）→ 同时支持「单手比心」与「双手比心」，解锁隐藏语音！
 * - 实时镜像骨架小窗预览 + 手势防抖 + 诊断信息（按 D 键切换）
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
    this.running = false;
    this.lastVideoTime = -1;
    this.cand = null;
    this.candCount = 0;
    this.heartFrames = 0;
    this.heartCooldown = 0;
    this.modelState = '未开启';
    this.lastErr = '';
    this.pinchRelease = true;
  }

  async start() {
    if (this.running) return true;
    if (!navigator.mediaDevices?.getUserMedia) {
      this.callbacks.onStatus('当前环境不支持摄像头 · 可使用触屏/按钮交互');
      return false;
    }

    this.callbacks.onStatus('正在请求摄像头权限…');
    try {
      // 手机端优先前置摄像头，电脑端自动调用默认 webcam
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'user' },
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
    this.callbacks.onStatus('手势已就绪：张手 / 握拳 / 捏合 / 比心');
    this.loop();
    return true;
  }

  stop() {
    this.running = false;
    STATE.cameraActive = false;
    STATE.hand.detected = false;
    STATE.hand.heartProgress = 0;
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

  /** 判断双手比心（两只手拇指尖在下方靠近，食指尖在上方靠近形成心形） */
  detectTwoHandHeart(h1, h2) {
    const p1 = Math.max(dist(h1[0], h1[9]), 1e-4);
    const p2 = Math.max(dist(h2[0], h2[9]), 1e-4);
    const avgPalm = (p1 + p2) * 0.5;
    const thumbGap = dist(h1[4], h2[4]) / avgPalm;
    const indexGap = dist(h1[8], h2[8]) / avgPalm;
    // 食指尖应在拇指尖上方（y 更小）且两对指尖都比较接近
    const indexAvgY = (h1[8].y + h2[8].y) * 0.5;
    const thumbAvgY = (h1[4].y + h2[4].y) * 0.5;
    return thumbGap < 0.72 && indexGap < 0.72 && indexAvgY < thumbAvgY + 0.08;
  }

  /** 判断单手比心（韩式 Finger Heart：拇指尖与食指尖交叉紧贴，中/无名/小指弯曲） */
  detectFingerHeart(lm) {
    const palm = Math.max(dist(lm[0], lm[9]), 1e-4);
    const tiGap = dist(lm[4], lm[8]) / palm;
    const tipNearPip = dist(lm[4], lm[6]) / palm;
    // 其余三指处于收拢弯曲状态
    const middleCurled = dist(lm[12], lm[0]) < dist(lm[10], lm[0]) * 1.16;
    const ringCurled = dist(lm[16], lm[0]) < dist(lm[14], lm[0]) * 1.16;
    const pinkyCurled = dist(lm[20], lm[0]) < dist(lm[18], lm[0]) * 1.16;
    // 食指尖高于拇指根，避免和普通握拳混淆
    const indexUp = lm[8].y < lm[5].y + 0.04;
    const thumbNotHidden = lm[4].y < lm[0].y;
    return tiGap < 0.34 && tipNearPip < 0.55 && middleCurled && ringCurled && pinkyCurled && indexUp && thumbNotHidden;
  }

  classifySingleHand(lm) {
    const palm = Math.max(dist(lm[0], lm[9]), 1e-4);
    let extended = 0;
    const pairs = [[8, 6], [12, 10], [16, 14], [20, 18]];
    pairs.forEach(([tip, pip]) => {
      if (dist(lm[tip], lm[0]) > dist(lm[pip], lm[0]) * 1.2) extended++;
    });
    const pinch = dist(lm[4], lm[8]) / palm;
    const fingerHeart = this.detectFingerHeart(lm);
    const indexOpen = dist(lm[8], lm[0]) > dist(lm[5], lm[0]) * 1.1;
    const otherOpen =
      (dist(lm[12], lm[0]) > dist(lm[10], lm[0]) * 1.12 ? 1 : 0) +
      (dist(lm[16], lm[0]) > dist(lm[14], lm[0]) * 1.12 ? 1 : 0);

    return { palm, extended, pinch, fingerHeart, indexOpen, otherOpen };
  }

  drawSkeleton(hands, isHeart) {
    if (!this.pCtx || !this.preview) return;
    const w = this.preview.width;
    const h = this.preview.height;
    this.pCtx.save();
    this.pCtx.clearRect(0, 0, w, h);
    // 镜像绘制视频与骨架
    this.pCtx.translate(w, 0);
    this.pCtx.scale(-1, 1);
    this.pCtx.drawImage(this.video, 0, 0, w, h);
    this.pCtx.fillStyle = 'rgba(10, 6, 14, 0.28)';
    this.pCtx.fillRect(0, 0, w, h);

    hands.forEach((lm) => {
      this.pCtx.strokeStyle = isHeart ? '#ff7da8' : 'rgba(255, 224, 152, 0.85)';
      this.pCtx.lineWidth = 1.6;
      CONNECTIONS.forEach(([a, b]) => {
        this.pCtx.beginPath();
        this.pCtx.moveTo(lm[a].x * w, lm[a].y * h);
        this.pCtx.lineTo(lm[b].x * w, lm[b].y * h);
        this.pCtx.stroke();
      });
      this.pCtx.fillStyle = isHeart ? '#ffb5ce' : '#fff6dc';
      lm.forEach((pt, idx) => {
        this.pCtx.beginPath();
        this.pCtx.arc(pt.x * w, pt.y * h, idx === 4 || idx === 8 ? 2.8 : 1.7, 0, Math.PI * 2);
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
      `当前状态　${STATE.mode}`,
      extra || this.lastErr ? `提示　　　${extra || this.lastErr}` : '',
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

    if (this.heartCooldown > 0) this.heartCooldown--;

    try {
      const result = this.landmarker.detectForVideo(this.video, performance.now());
      const hands = result?.landmarks || [];
      STATE.hand.handsCount = hands.length;

      if (!hands.length) {
        STATE.hand.detected = false;
        STATE.hand.gesture = 'NONE';
        this.heartFrames = Math.max(0, this.heartFrames - 1);
        STATE.hand.heartProgress = this.heartFrames / 10;
        this.drawSkeleton([], false);
        this.callbacks.onDiag(this.buildDiag());
        return;
      }

      const primary = hands[0];
      const info = this.classifySingleHand(primary);

      // 镜像后的手掌中心坐标 [-1, 1]
      STATE.hand.detected = true;
      STATE.hand.x = -(primary[9].x - 0.5) * 2;
      STATE.hand.y = (primary[9].y - 0.5) * 2;

      const twoHeart = hands.length >= 2 && this.detectTwoHandHeart(hands[0], hands[1]);
      const isHeart = twoHeart || info.fingerHeart;
      this.drawSkeleton(hands, isHeart);

      // 优先检测比心（保持约 10 帧避免误触，同时给进度环反馈）
      if (isHeart) {
        STATE.hand.gesture = 'HEART';
        this.heartFrames = Math.min(10, this.heartFrames + 1);
        STATE.hand.heartProgress = this.heartFrames / 10;
        if (this.heartFrames >= 10 && this.heartCooldown <= 0 && STATE.interactionEnabled) {
          this.heartCooldown = 55;
          this.heartFrames = 0;
          STATE.hand.heartProgress = 0;
          this.callbacks.onAction('HEART');
        }
        this.callbacks.onDiag(this.buildDiag(`pinch=${info.pinch.toFixed(2)}`));
        return;
      }

      this.heartFrames = Math.max(0, this.heartFrames - 1);
      STATE.hand.heartProgress = this.heartFrames / 10;

      // 普通捏合 vs 握拳 vs 张手
      let action = null;
      if (info.pinch > 0.52) this.pinchRelease = true;

      if (info.pinch < 0.30 && info.indexOpen && info.otherOpen >= 1) {
        STATE.hand.gesture = 'PINCH';
        if (this.pinchRelease) {
          action = 'PINCH';
          this.pinchRelease = false;
        }
      } else if (info.extended >= 4) {
        STATE.hand.gesture = 'OPEN';
        action = 'OPEN';
      } else if (info.extended <= 1) {
        STATE.hand.gesture = 'FIST';
        action = 'FIST';
      } else {
        STATE.hand.gesture = 'NONE';
      }

      if (action && STATE.interactionEnabled) {
        if (action === this.cand) {
          this.candCount++;
        } else {
          this.cand = action;
          this.candCount = 1;
        }
        const need = action === 'PINCH' ? 2 : 6;
        if (this.candCount >= need) {
          this.callbacks.onAction(action);
          this.cand = null;
          this.candCount = 0;
        }
      }

      this.callbacks.onDiag(
        this.buildDiag(`ext=${info.extended} pinch=${info.pinch.toFixed(2)}`)
      );
    } catch (err) {
      this.lastErr = err?.message || String(err);
    }
  }
}
