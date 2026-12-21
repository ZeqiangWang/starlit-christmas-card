/**
 * 跨端手势识别引擎（全面重构适配 iOS Safari / Android Chrome / 电脑摄像头）：
 * 修复与加固要点：
 * 1. 使用 import.meta.url 精确解析 ../vendor/mediapipe/ 与 ../vendor/hand_landmarker.task，
 *    不再因为相对路径错误回退到被屏蔽的 Google CDN 导致模型失败并关掉摄像头；
 * 2. <video id="webcam"> 直接可见渲染（不再使用 display:none），彻底解决 iOS Safari 不解码视频帧问题；
 * 3. 三级渐进式 getUserMedia 约束降级（前置理想分辨率 → 纯 facingMode → { video: true }），兼容各种手机镜头；
 * 4. 针对微信内置浏览器 / 权限被拒 / 非 HTTPS 给出明确可读的引导提示；
 * 5. iOS 自动优先 CPU Delegate（避免与 Three.js WebGL2 抢占显存导致闪退），移动端 18fps 节流更流畅；
 * 6. 保持支持全部 5 种浪漫手势：✊ 银河系 / 💗 烟花与记忆照片 / ✌️ 两指翻看 / 👋 左滑切图 / 🖐 回圣诞树。
 */
import { STATE, IS_MOBILE } from './config.js';

const IS_IOS = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
const IS_WECHAT = /MicroMessenger/i.test(navigator.userAgent || '');

const LOCAL_MP = {
  name: 'local',
  bundle: new URL('../vendor/mediapipe/vision_bundle.mjs', import.meta.url).href,
  wasm: new URL('../vendor/mediapipe/wasm', import.meta.url).href,
  model: new URL('../vendor/hand_landmarker.task', import.meta.url).href,
};

const CDN_MP = {
  name: 'cdn',
  bundle: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs',
  wasm: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm',
  model: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
};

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
    this.callbacks = callbacks; // { onAction, onStatus, onDiag, onToast }
    this.video = document.getElementById('webcam');
    this.preview = document.getElementById('webcam-preview');
    this.pCtx = this.preview ? this.preview.getContext('2d') : null;
    this.wrapper = document.getElementById('webcam-wrapper');

    this.landmarker = null;
    this.loadingModel = null;
    this.stream = null;
    this.facingMode = 'user';
    this.running = false;
    this.lastVideoTime = -1;
    this.lastInferAt = 0;
    this.lastTimestamp = 0;

    this.cand = null;
    this.candCount = 0;
    this.heartFrames = 0;
    this.heartCooldownUntil = 0;
    this.victoryFrames = 0;
    this.victoryNextAt = 0;
    this.swipeTrack = [];
    this.swipeCooldownUntil = 0;

    this.modelState = '未加载';
    this.lastErr = '';
  }

  /** 三级渐进式打开摄像头（兼容 iPhone / Android 各类前置与后置传感器） */
  async requestCameraStream(facingMode) {
    const attempts = [
      {
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: IS_MOBILE ? 480 : 640 },
          height: { ideal: IS_MOBILE ? 640 : 480 },
        },
        audio: false,
      },
      { video: { facingMode }, audio: false },
      { video: true, audio: false },
    ];

    let lastError = null;
    for (const constraints of attempts) {
      try {
        return await navigator.mediaDevices.getUserMedia(constraints);
      } catch (err) {
        lastError = err;
        // 用户明确拒绝权限时不再重复弹窗
        if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
          throw err;
        }
      }
    }
    throw lastError || new Error('无法打开摄像头');
  }

  async start(facingMode = this.facingMode) {
    this.facingMode = facingMode || 'user';
    if (this.running && this.stream) return true;

    if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
      const msg = '手机浏览器仅在 HTTPS 网址下允许开启摄像头';
      this.callbacks.onStatus(msg);
      this.callbacks.onToast?.(msg, 4200);
      return false;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      const msg = IS_WECHAT
        ? '微信内置浏览器限制了摄像头，请点右上角 ··· 在默认浏览器（Safari/Chrome）中打开'
        : '当前浏览器不支持摄像头接口，请用 Safari 或 Chrome 打开';
      this.callbacks.onStatus(msg);
      this.callbacks.onToast?.(msg, 4800);
      return false;
    }

    this.callbacks.onStatus('正在打开摄像头…');
    try {
      this.stream = await this.requestCameraStream(this.facingMode);
    } catch (err) {
      const name = err?.name || '';
      this.lastErr = `${name}: ${err?.message || ''}`.trim();
      let msg = '摄像头打开失败，请允许摄像头权限后重试';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        msg = IS_WECHAT
          ? '未获摄像头权限 · 建议点右上角 ··· 在 Safari / Chrome 打开'
          : '摄像头权限被拒绝，请在浏览器地址栏或系统设置中允许访问摄像头';
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        msg = '未检测到可用摄像头设备';
      } else if (name === 'NotReadableError') {
        msg = '摄像头正被其他应用占用，请关闭后重试';
      }
      this.callbacks.onStatus(msg);
      this.callbacks.onToast?.(msg, 4600);
      this.callbacks.onDiag(this.buildDiag(msg));
      return false;
    }

    // 立即绑定并显示实时视频画面（绝不隐藏 video，确保 iOS Safari 正常解码！）
    this.video.srcObject = this.stream;
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.setAttribute('playsinline', '');
    this.video.setAttribute('webkit-playsinline', '');
    this.video.setAttribute('muted', '');

    if (this.wrapper) {
      this.wrapper.classList.add('active');
      this.wrapper.classList.toggle('mirror', this.facingMode === 'user');
    }

    try {
      await this.video.play();
    } catch (playErr) {
      console.warn('[gesture] video.play warning:', playErr);
    }

    const syncAspect = () => {
      if (this.wrapper && this.video.videoWidth && this.video.videoHeight) {
        this.wrapper.style.height = 'auto';
        this.wrapper.style.aspectRatio = `${this.video.videoWidth} / ${this.video.videoHeight}`;
      }
    };
    this.video.addEventListener('loadedmetadata', syncAspect, { once: true });
    syncAspect();

    STATE.cameraActive = true;
    this.running = true;
    this.callbacks.onStatus('📷 摄像头已打开 · 正在加载手势识别模型…');
    this.callbacks.onDiag(this.buildDiag('视频流已就绪'));

    // 启动主检测循环（哪怕模型还在下载，摄像头画面也会实时保持显示）
    this.loop();

    // 异步加载离线手势模型（优先同域 vendor/，不会因为 Google CDN 失败而关闭摄像头）
    const ok = await this.ensureModelLoaded();
    if (ok && this.running) {
      this.callbacks.onStatus('✨ 手势已就绪：✊银河 / 💗烟花照片 / ✌️翻看 / 👋左滑 / 🖐圣诞树');
      this.callbacks.onToast?.('📷 摄像头与手势已就绪，伸手试试吧！', 3000);
    }
    return true;
  }

  async ensureModelLoaded() {
    if (this.landmarker) return true;
    if (this.loadingModel) return this.loadingModel;

    this.loadingModel = (async () => {
      this.modelState = '加载模型中…';
      this.callbacks.onDiag(this.buildDiag());

      const sources = [LOCAL_MP, CDN_MP];
      let lastLoadErr = null;

      for (const src of sources) {
        try {
          const MP = await import(src.bundle);
          const vision = await MP.FilesetResolver.forVisionTasks(src.wasm);
          // iOS 上优先 CPU Delegate 避免与 Three.js WebGL2 抢占 GPU 导致画面闪烁或崩溃
          const delegates = IS_IOS ? ['CPU', 'GPU'] : ['GPU', 'CPU'];
          for (const delegate of delegates) {
            try {
              this.landmarker = await MP.HandLandmarker.createFromOptions(vision, {
                baseOptions: { modelAssetPath: src.model, delegate },
                runningMode: 'VIDEO',
                numHands: 2,
                minHandDetectionConfidence: 0.45,
                minHandPresenceConfidence: 0.45,
                minTrackingConfidence: 0.45,
              });
              this.modelState = `${delegate} 就绪 (${src.name})`;
              this.lastErr = '';
              this.callbacks.onDiag(this.buildDiag());
              return true;
            } catch (dErr) {
              lastLoadErr = dErr;
            }
          }
        } catch (err) {
          lastLoadErr = err;
        }
      }

      this.modelState = '模型加载失败';
      this.lastErr = lastLoadErr?.message || String(lastLoadErr);
      this.callbacks.onStatus('摄像头已开，但手势模型加载较慢或失败（可稍候重试）');
      this.callbacks.onToast?.('手势模型加载失败，请刷新重试或先用触屏操作', 3800);
      this.callbacks.onDiag(this.buildDiag('模型加载失败'));
      return false;
    })();

    try {
      return await this.loadingModel;
    } finally {
      this.loadingModel = null;
    }
  }

  stop() {
    this.running = false;
    STATE.cameraActive = false;
    STATE.hand.detected = false;
    STATE.hand.heartProgress = 0;
    this.swipeTrack = [];
    this.clearSkeleton();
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

  async flipCamera() {
    const next = this.facingMode === 'user' ? 'environment' : 'user';
    this.stop();
    const ok = await this.start(next);
    if (ok) {
      this.callbacks.onToast?.(next === 'user' ? '已切换至前置摄像头' : '已切换至后置摄像头', 2000);
    }
    return ok;
  }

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

    const vSpread = dist(lm[8], lm[12]) / palm;
    const twoFingerOpen = indexExt && middleExt && !ringExt && !pinkyExt && vSpread > 0.24;
    const fingerHeart = this.detectFingerHeart(lm);
    return { palm, extended, indexExt, middleExt, ringExt, pinkyExt, twoFingerOpen, vSpread, fingerHeart };
  }

  detectPalmSwipe(mirroredX, now) {
    this.swipeTrack.push({ x: mirroredX, t: now });
    while (this.swipeTrack.length && now - this.swipeTrack[0].t > 360) {
      this.swipeTrack.shift();
    }
    if (this.swipeTrack.length < 3) return { swipe: null, dx: 0 };

    const oldest = this.swipeTrack[0];
    const dt = now - oldest.t;
    const dx = mirroredX - oldest.x;
    if (dt < 85) return { swipe: null, dx };

    if (now >= this.swipeCooldownUntil) {
      if (dx < -0.25) {
        this.swipeCooldownUntil = now + 760;
        this.swipeTrack = [];
        return { swipe: 'SWIPE_LEFT', dx };
      }
      if (dx > 0.25) {
        this.swipeCooldownUntil = now + 760;
        this.swipeTrack = [];
        return { swipe: 'SWIPE_RIGHT', dx };
      }
    }
    return { swipe: null, dx };
  }

  clearSkeleton() {
    if (this.pCtx && this.preview) {
      this.pCtx.clearRect(0, 0, this.preview.width, this.preview.height);
    }
  }

  /** 仅绘制透明手部星光骨架，叠在实时 <video> 画面上（零额外视频拷贝开销） */
  drawSkeleton(hands, highlightMode = '') {
    if (!this.pCtx || !this.preview) return;
    const w = this.preview.width;
    const h = this.preview.height;
    this.pCtx.clearRect(0, 0, w, h);
    if (!hands.length) return;

    const strokeCol =
      highlightMode === 'HEART'
        ? '#ff7da8'
        : highlightMode === 'VICTORY'
          ? '#8ef5d4'
          : highlightMode === 'SWIPE'
            ? '#8ec8ff'
            : 'rgba(255, 224, 152, 0.92)';

    this.pCtx.save();
    hands.forEach((lm) => {
      this.pCtx.strokeStyle = strokeCol;
      this.pCtx.lineWidth = 1.8;
      CONNECTIONS.forEach(([a, b]) => {
        this.pCtx.beginPath();
        this.pCtx.moveTo(lm[a].x * w, lm[a].y * h);
        this.pCtx.lineTo(lm[b].x * w, lm[b].y * h);
        this.pCtx.stroke();
      });
      this.pCtx.fillStyle = highlightMode === 'HEART' ? '#ffb5ce' : '#fff8e2';
      lm.forEach((pt, idx) => {
        this.pCtx.beginPath();
        this.pCtx.arc(pt.x * w, pt.y * h, idx === 4 || idx === 8 || idx === 12 ? 2.8 : 1.7, 0, Math.PI * 2);
        this.pCtx.fill();
      });
    });
    this.pCtx.restore();
  }

  buildDiag(extra = '') {
    return [
      `摄像头　　${STATE.cameraActive ? (this.facingMode === 'user' ? '前置已连接' : '后置已连接') : '未开启'}`,
      `视频尺寸　${this.video?.videoWidth || 0}×${this.video?.videoHeight || 0}`,
      `识别模型　${this.modelState}`,
      `检测手数　${STATE.hand.handsCount}`,
      `当前手势　${STATE.hand.gesture}`,
      `比心进度　${Math.round(STATE.hand.heartProgress * 100)}%`,
      `当前场景　${STATE.mode}`,
      extra || this.lastErr ? `提示　　　${extra || this.lastErr}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  loop() {
    if (!this.running) return;
    requestAnimationFrame(() => this.loop());

    const now = performance.now();
    // 手机端节流到 ~18fps，既保证手势丝滑又让 3D 渲染保持满帧
    const minInterval = IS_MOBILE ? 55 : 30;
    if (now - this.lastInferAt < minInterval) return;

    if (!this.landmarker || !this.video) return;
    if (this.video.readyState < 2 || !this.video.videoWidth || !this.video.videoHeight) return;
    if (this.video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.video.currentTime;
    this.lastInferAt = now;

    // 确保传给 MediaPipe 的时间戳严格递增
    const ts = Math.max(Math.floor(now), this.lastTimestamp + 1);
    this.lastTimestamp = ts;

    try {
      const result = this.landmarker.detectForVideo(this.video, ts);
      const hands = result?.landmarks || [];
      STATE.hand.handsCount = hands.length;

      if (!hands.length) {
        STATE.hand.detected = false;
        STATE.hand.gesture = 'NONE';
        this.heartFrames = Math.max(0, this.heartFrames - 1);
        this.victoryFrames = 0;
        this.swipeTrack = [];
        STATE.hand.heartProgress = this.heartFrames / 7;
        this.drawSkeleton([], '');
        this.callbacks.onDiag(this.buildDiag());
        return;
      }

      const primary = hands[0];
      const info = this.classifySingleHand(primary);

      const mirX = this.facingMode === 'user' ? -(primary[9].x - 0.5) * 2 : (primary[9].x - 0.5) * 2;
      const mirY = (primary[9].y - 0.5) * 2;
      STATE.hand.detected = true;
      STATE.hand.x = mirX;
      STATE.hand.y = mirY;

      const twoHeart = hands.length >= 2 && this.detectTwoHandHeart(hands[0], hands[1]);
      const isHeart = twoHeart || info.fingerHeart;

      // 1. 💗 比心（保持约 7 帧触发烟花 + 记忆照片 + 瞬间的永恒）
      if (isHeart) {
        this.drawSkeleton(hands, 'HEART');
        STATE.hand.gesture = 'HEART';
        this.swipeTrack = [];
        this.victoryFrames = 0;
        this.heartFrames = Math.min(7, this.heartFrames + 1);
        STATE.hand.heartProgress = this.heartFrames / 7;
        if (this.heartFrames >= 7 && now >= this.heartCooldownUntil && STATE.interactionEnabled) {
          this.heartCooldownUntil = now + 2000;
          this.heartFrames = 0;
          STATE.hand.heartProgress = 0;
          this.callbacks.onAction('HEART');
        }
        this.callbacks.onDiag(this.buildDiag('比心蓄力中'));
        return;
      }

      this.heartFrames = Math.max(0, this.heartFrames - 1);
      STATE.hand.heartProgress = this.heartFrames / 7;

      // 2. ✌️ 两个手指张开：一张一张翻看回忆照片
      if (info.twoFingerOpen) {
        this.drawSkeleton(hands, 'VICTORY');
        STATE.hand.gesture = 'VICTORY';
        this.swipeTrack = [];
        this.cand = null;
        this.candCount = 0;
        this.victoryFrames++;
        if (this.victoryFrames >= 3 && now >= this.victoryNextAt && STATE.interactionEnabled) {
          this.victoryNextAt = now + 1500;
          this.callbacks.onAction('VICTORY');
        }
        this.callbacks.onDiag(this.buildDiag(`vSpread=${info.vSpread.toFixed(2)}`));
        return;
      }
      this.victoryFrames = 0;

      // 3. 👋 手掌左滑 / 右滑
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
        const need = action === 'OPEN' ? 10 : 4;
        if (this.candCount >= need) {
          this.callbacks.onAction(action);
          this.cand = null;
          this.candCount = 0;
        }
      }

      this.callbacks.onDiag(this.buildDiag(`ext=${info.extended} dx=${swipeDx.toFixed(2)}`));
    } catch (err) {
      this.lastErr = err?.message || String(err);
    }
  }
}
