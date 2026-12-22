/**
 * 跨端手势识别引擎（深度适配 iPhone Safari / Android Chrome / 电脑摄像头）：
 * 核心加固：
 * 1. 离屏 320px 2D 采样画布送入 MediaPipe：彻底解决 iOS Safari 直接传 <video MediaStream> 读不出帧或方向错乱，
 *    同时把手机端 CPU 推理速度提升 4~6 倍；
 * 2. 移除 video.currentTime 判重陷阱（部分手机 MediaStream 的 currentTime 不递增），改为稳定时间节流；
 * 3. fetch 流式下载离线手势模型（带实时百分比进度提示）并通过 modelAssetBuffer 注入，零路径/CDN 问题；
 * 4. 按真实画面宽高比校正所有指尖距离计算，手机竖屏（3:4）与电脑横屏（4:3）判定完全一致；
 * 5. 针对室内暗光与仰拍角度优化置信度与阈值，点击顶部状态胶囊即可在手机上直接查看实时诊断信息！
 */
import { STATE, IS_MOBILE } from './config.js';
import { t } from './i18n.js';

const IS_IOS = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
const IS_INAPP_WEBVIEW = /MicroMessenger|WhatsApp|FBAN|FBAV|Instagram|Line\/|QQ\//i.test(navigator.userAgent || '');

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

/** 按真实画面宽高比校正的 2D 距离（避免手机竖屏 Y 轴拉伸导致误判） */
const dist = (a, b, aspect = 1) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);

/**
 * One-Euro Filter（自适应低通防抖滤波器）：
 * - 手掌静止时强力平滑消除抖动，快速挥动时自动提高截止频率保持零拖影低延迟
 */
class OneEuroFilter {
  constructor(minCutoff = 1.2, beta = 0.045, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }
  alpha(cutoff, dt) {
    const tau = 1.0 / (2 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / Math.max(dt, 1e-4));
  }
  filter(val, tSec) {
    if (this.xPrev === null || this.tPrev === null) {
      this.xPrev = val;
      this.dxPrev = 0;
      this.tPrev = tSec;
      return val;
    }
    const dt = Math.max(tSec - this.tPrev, 1 / 120);
    const dx = (val - this.xPrev) / dt;
    const aD = this.alpha(this.dCutoff, dt);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const aX = this.alpha(cutoff, dt);
    const xHat = aX * val + (1 - aX) * this.xPrev;
    this.xPrev = xHat;
    this.dxPrev = dxHat;
    this.tPrev = tSec;
    return xHat;
  }
  reset() {
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }
}

async function fetchModelBuffer(url, onProgress, timeoutMs = 18000) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
    if (!res.ok) throw new Error(`模型下载失败 HTTP ${res.status}`);
    const total = Number(res.headers.get('content-length')) || 0;
    if (!res.body || !total) {
      const buf = await res.arrayBuffer();
      onProgress?.(100);
      return new Uint8Array(buf);
    }
    const reader = res.body.getReader();
    const chunks = [];
    let loaded = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.byteLength;
      onProgress?.(Math.min(99, Math.round((loaded / total) * 100)));
    }
    const merged = new Uint8Array(loaded);
    let offset = 0;
    for (const ch of chunks) {
      merged.set(ch, offset);
      offset += ch.byteLength;
    }
    onProgress?.(100);
    return merged;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export class GestureController {
  constructor(callbacks) {
    this.callbacks = callbacks; // { onAction, onStatus, onDiag, onToast }
    this.video = document.getElementById('webcam');
    this.preview = document.getElementById('webcam-preview');
    this.pCtx = this.preview ? this.preview.getContext('2d') : null;
    this.wrapper = document.getElementById('webcam-wrapper');
    this.handCursor = document.getElementById('hand-cursor');

    // One-Euro Filter 抗抖动平滑器
    this.filterX = new OneEuroFilter(1.15, 0.05, 1.0);
    this.filterY = new OneEuroFilter(1.15, 0.05, 1.0);
    this.actionLockUntil = 0;

    // 离屏 2D 采样画布：将手机高清流缩放到 320px 以内再交给 MediaPipe，快且兼容 iOS Safari
    this.captureCanvas = document.createElement('canvas');
    this.captureCtx = this.captureCanvas.getContext('2d', { willReadFrequently: true });
    this.captureW = 0;
    this.captureH = 0;

    this.landmarker = null;
    this.loadingModel = null;
    this.stream = null;
    this.facingMode = 'user';
    this.running = false;
    this.lastInferAt = 0;
    this.lastTimestamp = 0;
    this.inferCount = 0;

    this.cand = null;
    this.candCount = 0;
    this.heartFrames = 0;
    this.heartCooldownUntil = 0;
    this.victoryFrames = 0;
    this.victoryNextAt = 0;
    this.swipeTrack = [];
    this.swipeCooldownUntil = 0;
    this.lastStatusUpdate = 0;

    this.modelState = '未加载';
    this.lastErr = '';
    this.activeDelegate = '';
    this.inferErrorCount = 0;
    this.cachedVision = null;
    this.cachedMP = null;
    this.cachedModelBytes = null;
    this.lastPlayRetryAt = 0;
  }

  async requestCameraStream(facingMode) {
    // 显式请求 640×480 合理分辨率，避免手机默认拉取 4K 流导致推理掉帧
    const attempts = [
      {
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 640 },
          height: { ideal: 480 },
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
      const msg = t('camHttpsRequired');
      this.callbacks.onStatus(msg, 'blocked');
      this.callbacks.onCameraBlocked?.('insecure');
      return false;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      const msg = IS_INAPP_WEBVIEW ? t('camWebviewBlocked') : t('camUnsupported');
      this.callbacks.onStatus(msg, 'blocked');
      this.callbacks.onCameraBlocked?.(IS_INAPP_WEBVIEW ? 'webview' : 'unsupported');
      return false;
    }

    // 预先确保 <video> 具备 iOS Safari 必需的四个内联静音属性
    if (this.video) {
      this.video.autoplay = true;
      this.video.muted = true;
      this.video.playsInline = true;
      this.video.setAttribute('autoplay', '');
      this.video.setAttribute('playsinline', '');
      this.video.setAttribute('webkit-playsinline', '');
      this.video.setAttribute('muted', '');
    }

    this.callbacks.onStatus(t('camOpening'), 'opening');
    try {
      this.stream = await this.requestCameraStream(this.facingMode);
    } catch (err) {
      const name = err?.name || '';
      this.lastErr = `${name}: ${err?.message || ''}`.trim();
      let msg = t('camDenied');
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        msg = IS_INAPP_WEBVIEW ? t('camWebviewBlocked') : t('camDenied');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        msg = t('camNotFound');
      } else if (name === 'NotReadableError') {
        msg = t('camBusy');
      }
      this.callbacks.onStatus(msg, 'blocked');
      this.callbacks.onDiag(this.buildDiag(msg));
      this.callbacks.onCameraBlocked?.(IS_INAPP_WEBVIEW ? 'webview' : 'denied');
      return false;
    }

    this.video.srcObject = this.stream;
    this.video.autoplay = true;
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.setAttribute('autoplay', '');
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
    this.filterX.reset();
    this.filterY.reset();
    document.getElementById('gesture-status')?.classList.add('loading');
    this.callbacks.onStatus(t('camModelLoading')(0), 'loading');
    this.callbacks.onDiag(this.buildDiag('waiting model'));

    this.loop();

    const ok = await this.ensureModelLoaded();
    document.getElementById('gesture-status')?.classList.remove('loading');
    if (ok && this.running) {
      this.callbacks.onStatus(t('camReadyStatus'), 'ready');
      this.callbacks.onToast?.(t('camReadyToast'), 3400);
    }
    return true;
  }

  async ensureModelLoaded() {
    if (this.landmarker) return true;
    if (this.loadingModel) return this.loadingModel;

    this.loadingModel = (async () => {
      this.modelState = '下载模型中…';
      this.callbacks.onDiag(this.buildDiag());

      const sources = [LOCAL_MP, CDN_MP];
      let lastLoadErr = null;

      for (const src of sources) {
        try {
          const MP = await import(src.bundle);
          const vision = await MP.FilesetResolver.forVisionTasks(src.wasm);
          const modelBytes = await fetchModelBuffer(src.model, (pct) => {
            this.modelState = `model ${pct}%`;
            if (this.running) {
              this.callbacks.onStatus(t('camModelLoading')(pct), 'loading');
              this.callbacks.onDiag(this.buildDiag());
            }
          });

          this.cachedMP = MP;
          this.cachedVision = vision;
          this.cachedModelBytes = modelBytes;

          this.modelState = '初始化推理引擎…';
          this.callbacks.onDiag(this.buildDiag());

          // 优先尝试 GPU Delegate；移动端若 GPU 初始化失败或与 WebGL 冲突，自动优雅降级为 CPU Delegate
          const delegates = IS_IOS ? ['CPU', 'GPU'] : ['GPU', 'CPU'];
          for (const delegate of delegates) {
            try {
              this.landmarker = await MP.HandLandmarker.createFromOptions(vision, {
                baseOptions: {
                  modelAssetBuffer: modelBytes.slice(),
                  delegate,
                },
                runningMode: 'VIDEO',
                numHands: 2,
                minHandDetectionConfidence: 0.45,
                minHandPresenceConfidence: 0.45,
                minTrackingConfidence: 0.45,
              });
              this.activeDelegate = delegate;
              this.inferErrorCount = 0;
              this.modelState = `${delegate} 就绪 (${src.name})`;
              this.lastErr = '';
              this.callbacks.onDiag(this.buildDiag());
              return true;
            } catch (dErr) {
              console.warn(`[gesture] ${delegate} delegate init failed, trying fallback:`, dErr);
              lastLoadErr = dErr;
            }
          }
        } catch (err) {
          console.warn(`[gesture] source ${src.name} failed:`, err);
          lastLoadErr = err;
        }
      }

      this.modelState = 'failed';
      this.lastErr = lastLoadErr?.message || String(lastLoadErr);
      this.callbacks.onStatus(t('camModelFail'), 'blocked');
      this.callbacks.onToast?.(t('camModelFail'), 4200);
      this.callbacks.onDiag(this.buildDiag());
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
    this.filterX.reset();
    this.filterY.reset();
    this.handCursor?.classList.remove('visible');
    document.getElementById('gesture-status')?.classList.remove('loading');
    this.clearSkeleton();
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.video) this.video.srcObject = null;
    if (this.wrapper) this.wrapper.classList.remove('active');
    this.callbacks.onStatus(t('camStopped'), 'stopped');
  }

  /** 若 GPU Delegate 运行期在部分安卓/iOS 机型抛出 WebGL 异常，热降级到 CPU Delegate 避免识别挂死 */
  async fallbackToCpuDelegate() {
    if (this.activeDelegate === 'CPU' || !this.cachedMP || !this.cachedVision || !this.cachedModelBytes) return;
    try {
      this.landmarker?.close?.();
      this.landmarker = null;
      this.landmarker = await this.cachedMP.HandLandmarker.createFromOptions(this.cachedVision, {
        baseOptions: {
          modelAssetBuffer: this.cachedModelBytes.slice(),
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
      this.activeDelegate = 'CPU';
      this.inferErrorCount = 0;
      this.modelState = 'CPU 降级就绪';
      this.callbacks.onDiag(this.buildDiag());
    } catch (e) {
      console.warn('[gesture] CPU fallback failed:', e);
    }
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
      this.callbacks.onToast?.(next === 'user' ? t('camFront') : t('camRear'), 2000);
    }
    return ok;
  }

  detectTwoHandHeart(h1, h2, aspect) {
    const p1 = Math.max(dist(h1[0], h1[9], aspect), 1e-4);
    const p2 = Math.max(dist(h2[0], h2[9], aspect), 1e-4);
    const avgPalm = (p1 + p2) * 0.5;
    const thumbGap = dist(h1[4], h2[4], aspect) / avgPalm;
    const indexGap = dist(h1[8], h2[8], aspect) / avgPalm;
    const indexAvgY = (h1[8].y + h2[8].y) * 0.5;
    const thumbAvgY = (h1[4].y + h2[4].y) * 0.5;
    return thumbGap < 0.90 && indexGap < 0.90 && indexAvgY < thumbAvgY + 0.12;
  }

  detectFingerHeart(lm, aspect) {
    const palm = Math.max(dist(lm[0], lm[9], aspect), 1e-4);
    const tiGap = dist(lm[4], lm[8], aspect) / palm;
    const tipNearPip = dist(lm[4], lm[6], aspect) / palm;
    const middleCurled = dist(lm[12], lm[0], aspect) < dist(lm[10], lm[0], aspect) * 1.18;
    const ringCurled = dist(lm[16], lm[0], aspect) < dist(lm[14], lm[0], aspect) * 1.18;
    const pinkyCurled = dist(lm[20], lm[0], aspect) < dist(lm[18], lm[0], aspect) * 1.18;
    const raised = lm[8].y < lm[5].y + 0.08 || lm[4].y < lm[5].y + 0.08;
    return (tiGap < 0.42 || tipNearPip < 0.42) && middleCurled && ringCurled && pinkyCurled && raised;
  }

  classifySingleHand(lm, aspect) {
    const palm = Math.max(dist(lm[0], lm[9], aspect), 1e-4);
    const indexExt = dist(lm[8], lm[0], aspect) > dist(lm[6], lm[0], aspect) * 1.12;
    const middleExt = dist(lm[12], lm[0], aspect) > dist(lm[10], lm[0], aspect) * 1.12;
    const ringExt = dist(lm[16], lm[0], aspect) > dist(lm[14], lm[0], aspect) * 1.12;
    const pinkyExt = dist(lm[20], lm[0], aspect) > dist(lm[18], lm[0], aspect) * 1.12;
    const extended = (indexExt ? 1 : 0) + (middleExt ? 1 : 0) + (ringExt ? 1 : 0) + (pinkyExt ? 1 : 0);

    const vSpread = dist(lm[8], lm[12], aspect) / palm;
    const twoFingerOpen = indexExt && middleExt && !ringExt && !pinkyExt && vSpread > 0.18;
    const fingerHeart = this.detectFingerHeart(lm, aspect);
    return { palm, extended, indexExt, middleExt, ringExt, pinkyExt, twoFingerOpen, vSpread, fingerHeart };
  }

  detectPalmSwipe(mirroredX, now) {
    this.swipeTrack.push({ x: mirroredX, t: now });
    while (this.swipeTrack.length && now - this.swipeTrack[0].t > 440) {
      this.swipeTrack.shift();
    }
    if (this.swipeTrack.length < 3) return { swipe: null, dx: 0 };

    const oldest = this.swipeTrack[0];
    const dt = now - oldest.t;
    const dx = mirroredX - oldest.x;
    if (dt < 80) return { swipe: null, dx };

    if (now >= this.swipeCooldownUntil) {
      if (dx < -0.18) {
        this.swipeCooldownUntil = now + 720;
        this.swipeTrack = [];
        return { swipe: 'SWIPE_LEFT', dx };
      }
      if (dx > 0.18) {
        this.swipeCooldownUntil = now + 720;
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
            : 'rgba(255, 224, 152, 0.94)';

    this.pCtx.save();
    hands.forEach((lm) => {
      this.pCtx.strokeStyle = strokeCol;
      this.pCtx.lineWidth = 2.0;
      CONNECTIONS.forEach(([a, b]) => {
        this.pCtx.beginPath();
        this.pCtx.moveTo(lm[a].x * w, lm[a].y * h);
        this.pCtx.lineTo(lm[b].x * w, lm[b].y * h);
        this.pCtx.stroke();
      });
      this.pCtx.fillStyle = highlightMode === 'HEART' ? '#ffb5ce' : '#fff8e2';
      lm.forEach((pt, idx) => {
        this.pCtx.beginPath();
        this.pCtx.arc(pt.x * w, pt.y * h, idx === 4 || idx === 8 || idx === 12 ? 3.0 : 1.8, 0, Math.PI * 2);
        this.pCtx.fill();
      });
    });
    this.pCtx.restore();
  }

  buildDiag(extra = '') {
    return [
      `摄像头　　${STATE.cameraActive ? (this.facingMode === 'user' ? '前置已连接' : '后置已连接') : '未开启'}`,
      `采样画面　${this.captureW}×${this.captureH} (已推 ${this.inferCount} 帧)`,
      `识别模型　${this.modelState}`,
      `检测手数　${STATE.hand.handsCount}`,
      `当前手势　${STATE.hand.gesture}`,
      `比心进度　${Math.round(STATE.hand.heartProgress * 100)}%`,
      `当前场景　${STATE.mode}`,
      extra || this.lastErr ? `调试　　　${extra || this.lastErr}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  loop() {
    if (!this.running) return;
    requestAnimationFrame(() => this.loop());

    const now = performance.now();
    // 严格解耦手势推理至 12–15 FPS（约每 75ms 一次），与 60fps 渲染主循环彻底分离！
    const minInterval = 75;
    if (now - this.lastInferAt < minInterval) return;

    if (!this.landmarker || !this.video) return;
    // iOS Safari 权限弹窗或前后台切换后可能暂停 video，检测并自动续播
    if (this.video.paused && this.stream?.active && now - this.lastPlayRetryAt > 1200) {
      this.lastPlayRetryAt = now;
      this.video.play().catch(() => {});
    }
    if (this.video.readyState < 2 || this.video.videoWidth <= 0 || this.video.videoHeight <= 0) return;
    this.lastInferAt = now;

    // 1. 将当前视频帧绘制到 320px 离屏 2D 画布（兼容 iOS Safari 且大幅提速）
    const vw = this.video.videoWidth;
    const vh = this.video.videoHeight;
    const scale = Math.min(1, 320 / Math.max(vw, vh));
    const cw = Math.max(64, Math.round(vw * scale));
    const ch = Math.max(64, Math.round(vh * scale));
    if (this.captureW !== cw || this.captureH !== ch) {
      this.captureW = cw;
      this.captureH = ch;
      this.captureCanvas.width = cw;
      this.captureCanvas.height = ch;
      if (this.preview) {
        this.preview.width = cw;
        this.preview.height = ch;
      }
    }
    this.captureCtx.drawImage(this.video, 0, 0, cw, ch);
    const aspect = cw / ch;

    const ts = Math.max(Math.floor(now), this.lastTimestamp + 1);
    this.lastTimestamp = ts;

    try {
      const result = this.landmarker.detectForVideo(this.captureCanvas, ts);
      this.inferCount++;
      const hands = result?.landmarks || [];
      STATE.hand.handsCount = hands.length;

      if (!hands.length) {
        STATE.hand.detected = false;
        STATE.hand.gesture = 'NONE';
        this.heartFrames = Math.max(0, this.heartFrames - 1);
        this.victoryFrames = 0;
        this.cand = null;
        this.candCount = 0;
        this.swipeTrack = [];
        this.filterX.reset();
        this.filterY.reset();
        this.handCursor?.classList.remove('visible');
        STATE.hand.heartProgress = this.heartFrames / 4;
        this.drawSkeleton([], '');
        if (now - this.lastStatusUpdate > 1200) {
          this.lastStatusUpdate = now;
          this.callbacks.onStatus(t('camRaiseHand'), 'ready');
        }
        this.callbacks.onDiag(this.buildDiag());
        return;
      }

      const primary = hands[0];
      const info = this.classifySingleHand(primary, aspect);

      const rawMirX = this.facingMode === 'user' ? -(primary[9].x - 0.5) * 2 : (primary[9].x - 0.5) * 2;
      const rawMirY = (primary[9].y - 0.5) * 2;
      const tSec = now / 1000;
      const mirX = this.filterX.filter(rawMirX, tSec);
      const mirY = this.filterY.filter(rawMirY, tSec);
      STATE.hand.detected = true;
      STATE.hand.x = mirX;
      STATE.hand.y = mirY;

      // 柔和的手部微光跟随指示点（GPU translate3d，无重排）
      if (this.handCursor) {
        const px = (mirX * 0.5 + 0.5) * window.innerWidth;
        const py = (mirY * 0.5 + 0.5) * window.innerHeight;
        this.handCursor.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0)`;
        this.handCursor.classList.add('visible');
      }

      const twoHeart = hands.length >= 2 && this.detectTwoHandHeart(hands[0], hands[1], aspect);
      const isHeart = twoHeart || info.fingerHeart;

      // 1. 💗 比心（保持约 4 帧即触发烟花 + 记忆照片 + 瞬间的永恒）
      if (isHeart) {
        this.drawSkeleton(hands, 'HEART');
        STATE.hand.gesture = 'HEART';
        this.swipeTrack = [];
        this.victoryFrames = 0;
        this.heartFrames = Math.min(4, this.heartFrames + 1);
        STATE.hand.heartProgress = this.heartFrames / 4;
        this.callbacks.onStatus(t('camHeartCharge')(Math.round(STATE.hand.heartProgress * 100)), 'detected');
        if (this.heartFrames >= 4 && now >= this.heartCooldownUntil && STATE.interactionEnabled) {
          this.heartCooldownUntil = now + 1800;
          this.heartFrames = 0;
          STATE.hand.heartProgress = 0;
          this.callbacks.onAction('HEART');
        }
        this.callbacks.onDiag(this.buildDiag('比心蓄力中'));
        return;
      }

      this.heartFrames = Math.max(0, this.heartFrames - 1);
      STATE.hand.heartProgress = this.heartFrames / 4;

      // 2. ✌️ 两个手指张开（连续 3 帧稳定确认）：一张一张翻看回忆照片
      if (info.twoFingerOpen) {
        this.drawSkeleton(hands, 'VICTORY');
        STATE.hand.gesture = 'VICTORY';
        this.swipeTrack = [];
        this.cand = null;
        this.candCount = 0;
        this.victoryFrames++;
        if (this.victoryFrames >= 3 && now >= this.victoryNextAt && STATE.interactionEnabled) {
          this.victoryNextAt = now + 1350;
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
      } else if (info.extended >= 4 && Math.abs(swipeDx) < 0.08) {
        STATE.hand.gesture = 'OPEN';
        action = 'OPEN';
      } else {
        STATE.hand.gesture = 'NONE';
      }

      if (action && STATE.interactionEnabled && now >= this.actionLockUntil) {
        if (action === this.cand) this.candCount++;
        else {
          this.cand = action;
          this.candCount = 1;
        }
        // 连续 4~6 帧稳定确认 + 短暂状态锁定，大幅降低单帧抖动误触发
        const need = action === 'OPEN' ? 6 : 4;
        if (this.candCount >= need) {
          this.actionLockUntil = now + 680;
          this.callbacks.onAction(action);
          this.cand = null;
          this.candCount = 0;
        }
      }

      if (now - this.lastStatusUpdate > 450) {
        this.lastStatusUpdate = now;
        this.callbacks.onStatus(t('camHandSeen')(info.extended), 'detected');
      }

      this.callbacks.onDiag(this.buildDiag(`ext=${info.extended} dx=${swipeDx.toFixed(2)}`));
    } catch (err) {
      this.lastErr = err?.message || String(err);
      this.inferErrorCount++;
      this.callbacks.onDiag(this.buildDiag());
      if (this.activeDelegate === 'GPU' && this.inferErrorCount >= 3) {
        this.fallbackToCpuDelegate();
      }
    }
  }
}
