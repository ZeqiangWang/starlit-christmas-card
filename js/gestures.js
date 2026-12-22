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
    this.candSince = 0;
    this.victoryCooldownUntil = 0;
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
    this.cand = null;
    this.candCount = 0;
    this.candSince = 0;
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

  /**
   * 精简高区分度 3 手势分类器（基于伸展手指数与指尖到掌心/手腕距离比值）：
   * - OPEN    : 张开手掌（4 或 5 根手指伸展）→ 圣诞树（TREE）
   * - FIST    : 握紧拳头（除拇指外 4 指弯曲收回）→ 星河（GALAXY）
   * - VICTORY : 比耶 V 字（仅食指与中指伸展，无名指与小指弯曲，不限制拇指）→ 爱心开场 + 下一张照片
   * - NEUTRAL : 其余中间动作，严格保持当前状态不变！
   */
  classifySingleHand(lm, aspect) {
    const palm = Math.max(dist(lm[0], lm[9], aspect), 1e-4);
    // 掌心参考点（手腕 0 与中指根 9 中点），配合手腕距离比值抗透视畸变
    const palmCenter = { x: (lm[0].x + lm[9].x) * 0.5, y: (lm[0].y + lm[9].y) * 0.5 };

    const isExtended = (tip, pip, mcp) => {
      const tipWrist = dist(lm[tip], lm[0], aspect);
      const pipWrist = dist(lm[pip], lm[0], aspect);
      const tipCenter = dist(lm[tip], palmCenter, aspect);
      const mcpCenter = dist(lm[mcp], palmCenter, aspect);
      return tipWrist > pipWrist * 1.14 && tipCenter > Math.max(mcpCenter * 1.22, palm * 0.62);
    };

    const isCurled = (tip, pip) => {
      const tipWrist = dist(lm[tip], lm[0], aspect);
      const pipWrist = dist(lm[pip], lm[0], aspect);
      const tipCenter = dist(lm[tip], palmCenter, aspect);
      return tipWrist < pipWrist * 1.08 || tipCenter < palm * 0.72;
    };

    const indexExt = isExtended(8, 6, 5);
    const middleExt = isExtended(12, 10, 9);
    const ringExt = isExtended(16, 14, 13);
    const pinkyExt = isExtended(20, 18, 17);
    const thumbExt = dist(lm[4], lm[17], aspect) > dist(lm[3], lm[17], aspect) * 1.08 && dist(lm[4], lm[5], aspect) > palm * 0.36;

    const nonThumbExt = (indexExt ? 1 : 0) + (middleExt ? 1 : 0) + (ringExt ? 1 : 0) + (pinkyExt ? 1 : 0);
    const totalExt = nonThumbExt + (thumbExt ? 1 : 0);

    const indexCurl = isCurled(8, 6);
    const middleCurl = isCurled(12, 10);
    const ringCurl = isCurled(16, 14);
    const pinkyCurl = isCurled(20, 18);

    const vSpread = dist(lm[8], lm[12], aspect) / palm;

    let gesture = 'NEUTRAL';
    if (nonThumbExt === 4 && totalExt >= 4) {
      // ✋ Open Palm：4 或 5 根手指伸展
      gesture = 'OPEN';
    } else if (indexExt && middleExt && !ringExt && !pinkyExt && ringCurl && pinkyCurl && vSpread > 0.16) {
      // ✌️ Peace / V-Sign：仅食指与中指伸展，无名指与小指弯曲，不限制拇指
      gesture = 'VICTORY';
    } else if (nonThumbExt === 0 && indexCurl && middleCurl && ringCurl && pinkyCurl) {
      // ✊ Closed Fist：除拇指外 4 指全部弯曲收回
      gesture = 'FIST';
    }

    return { palm, extended: totalExt, nonThumbExt, gesture, vSpread };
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
        // 无手势 / 手移出画面：严格保持当前场景状态不变，绝不回弹重置！
        STATE.hand.detected = false;
        STATE.hand.gesture = 'NEUTRAL';
        this.cand = null;
        this.candCount = 0;
        this.candSince = 0;
        this.filterX.reset();
        this.filterY.reset();
        this.handCursor?.classList.remove('visible');
        this.drawSkeleton([], '');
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
      STATE.hand.gesture = info.gesture;

      // 柔和的手部微光跟随指示点（GPU translate3d，无重排）
      if (this.handCursor) {
        const px = (mirX * 0.5 + 0.5) * window.innerWidth;
        const py = (mirY * 0.5 + 0.5) * window.innerHeight;
        this.handCursor.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0)`;
        this.handCursor.classList.add('visible');
      }

      this.drawSkeleton(hands, info.gesture === 'VICTORY' ? 'VICTORY' : '');

      // 严格状态保持机制（Sticky State Machine）：
      // 仅当连续 >= 350ms 且 >= 4 帧稳定识别为 OPEN / FIST / VICTORY 时才触发切换；
      // 任何 NEUTRAL 中间态绝不触发、绝不回退！
      if (info.gesture === 'NEUTRAL') {
        this.cand = null;
        this.candCount = 0;
        this.candSince = 0;
      } else if (STATE.interactionEnabled) {
        if (info.gesture === this.cand) {
          this.candCount++;
        } else {
          this.cand = info.gesture;
          this.candCount = 1;
          this.candSince = now;
        }

        const heldMs = now - this.candSince;
        if (this.candCount >= 4 && heldMs >= 350) {
          if (info.gesture === 'VICTORY') {
            // ✌️ 比耶：受 1.8 秒冷却期保护，避免持续比耶时连闪狂切
            if (now >= this.victoryCooldownUntil) {
              this.victoryCooldownUntil = now + 1800;
              this.cand = null;
              this.candCount = 0;
              this.candSince = 0;
              this.callbacks.onAction('VICTORY');
            }
          } else if (now >= this.actionLockUntil) {
            // ✋ OPEN（圣诞树）或 ✊ FIST（星河）：仅在目标态与当前态不同时触发切换
            const currentMode = this.callbacks.getCurrentMode?.() || STATE.mode;
            const wantsTree = info.gesture === 'OPEN';
            const wantsGalaxy = info.gesture === 'FIST';
            const isDifferent =
              (wantsTree && currentMode !== 'TREE') ||
              (wantsGalaxy && currentMode !== 'GALAXY');
            if (isDifferent) {
              this.actionLockUntil = now + 700;
              this.cand = null;
              this.candCount = 0;
              this.candSince = 0;
              this.callbacks.onAction(info.gesture);
            }
          }
        }
      }

      if (now - this.lastStatusUpdate > 650) {
        this.lastStatusUpdate = now;
        this.callbacks.onStatus(t('camHandSeen')(info.extended), 'detected');
      }

      this.callbacks.onDiag(this.buildDiag(`g=${info.gesture} ext=${info.extended}`));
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
