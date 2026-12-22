/**
 * 极致流畅单特效互斥 60fps 渲染引擎（Module 1 & Module 3）：
 * - 单一 2D Canvas，像素比锁定 DPR ≤ 1.5，彻底移除 Three.js + 38k GLSL + 5 通道 Bloom 泛光瓶颈
 * - 严格单特效互斥 + 预分配粒子对象池（零 GC 顿挫，手机粒子 ≤ 420 / 桌面 ≤ 680）
 * - 4 套风格迥异高颜值主特效，切换与形态变化均采用 1.4s~1.8s 慢速渐进过渡：
 *     1. timeCapsule  (Time Capsule / 时空胶囊)
 *     2. fireworks    (Slow-Motion Fireworks / 慢镜圣诞烟花，同屏最多 3 朵)
 *     3. lanterns     (Warm Lanterns & Snow / 暖冬祈愿灯与落雪)
 *     4. starlight    (Dreamy Starlight / 梦幻星河圣诞树，支持树 ↔ 星河慢速渐进变形)
 * - 与 12–15 FPS 手势坐标通过低阻尼平滑插值解耦，确保 60Hz / 120Hz 手机丝滑满帧！
 */
import { IS_MOBILE, THEMES, resolveThemeId } from './config.js';
import { resolveEffectId } from './card-state.js';

const MAX_POOL = IS_MOBILE ? 360 : 640;

function easeInOutCubic(t) {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** 预渲染高清锐利星核光点精灵（128~256px，收紧高亮核心边缘避免整屏发雾，每帧零梯度创建） */
function makeGlowSprite(r, g, b, size = 128, softHalo = false) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  if (softHalo) {
    grad.addColorStop(0, `rgba(255,252,240,1)`);
    grad.addColorStop(0.16, `rgba(${r},${g},${b},0.82)`);
    grad.addColorStop(0.45, `rgba(${r},${g},${b},0.22)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  } else {
    grad.addColorStop(0, `rgba(255,255,255,1)`);
    grad.addColorStop(0.14, `rgba(${r},${g},${b},0.92)`);
    grad.addColorStop(0.36, `rgba(${r},${g},${b},0.32)`);
    grad.addColorStop(0.68, `rgba(${r},${g},${b},0.06)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return c;
}

export class EffectsEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d', { alpha: false }) : null;
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.dpr = 1;

    this.themeId = 'classicRed';
    this.bgGrad = null;

    // 单特效互斥状态机：idle | fadeOut (0.8s) | fadeIn (1.0s)
    this.activeEffect = 'timeCapsule';
    this.pendingEffect = null;
    this.transPhase = 'idle';
    this.transTimer = 0;
    this.sceneAlpha = 1;
    this.sceneScale = 1;

    this.running = false;
    this.rafId = 0;
    this.lastTime = 0;
    this.elapsed = 0;
    this.fps = 60;
    this.fpsFrames = 0;
    this.fpsAccum = 0;

    // 预渲染高清粒子精灵缓存（128×128 / 256×256，核心锐利清透）
    this.sprites = {
      gold: makeGlowSprite(255, 224, 152, 128),
      warm: makeGlowSprite(255, 174, 108, 128),
      pink: makeGlowSprite(255, 184, 206, 128),
      white: makeGlowSprite(255, 250, 244, 128),
      ice: makeGlowSprite(186, 222, 255, 128),
      amber: makeGlowSprite(255, 192, 112, 256, true),
    };

    // 低频手势/指针坐标 → 高频渲染低阻尼平滑目标
    this.targetParallaxX = 0;
    this.targetParallaxY = 0;
    this.parallaxX = 0;
    this.parallaxY = 0;

    // 12 张照片缓存与平滑聚焦状态（0 = 环绕，1 = 居中放大特写）
    this.photos = []; // { id, url, title, img, loaded, ratio, screenX, screenY, screenW, screenH }
    this.focusedPhotoIdx = -1;
    this.focusAmount = 0; // 慢速渐进 0..1

    // 2D 照片切图专属轻盈爱心开场动画（持续 0.9s，仅 ✌️ / 触屏切图开头触发，其余状态严格为 0）
    this.heartIntro = 0;
    this.lastPhotoTriggerAt = 0;

    // 星河树渐进变形状态（0 = 圣诞树，1 = 银河漩涡）
    this.targetGalaxy = 0;
    this.galaxyMorph = 0;

    // 预分配粒子对象池（所有特效复用同一块内存，彻底消除 GC 抖动）
    this.pool = Array.from({ length: MAX_POOL }, () => ({
      active: false,
      x: 0, y: 0, z: 0,
      vx: 0, vy: 0,
      tx: 0, ty: 0, tz: 0,
      gx: 0, gy: 0, gz: 0,
      size: 2,
      alpha: 1,
      life: 0,
      maxLife: 1,
      phase: 0,
      sprite: 'gold',
      kind: 0, // 0=normal, 1=rocket, 2=lantern, 3=snow
    }));

    // 烟花专属并发限制（最多 3 朵）
    this.activeRockets = 0;
    this.activeBursts = 0;
    this.nextAutoFirework = 0.6;

    // 慢动作旋转角
    this.orbitAngle = 0;

    this.resize();
    this.seedEffect(this.activeEffect);
  }

  resize() {
    if (!this.canvas || !this.ctx) return;
    // 物理像素比上限恢复至 2，兼顾手机 Retina 2x/3x 与桌面高分屏锐利度
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = this.canvas.clientWidth || window.innerWidth;
    this.h = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.max(1, Math.round(this.w * this.dpr));
    this.canvas.height = Math.max(1, Math.round(this.h * this.dpr));
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
    this.rebuildBackground();
  }

  rebuildBackground() {
    if (!this.ctx) return;
    const th = THEMES[this.themeId] || THEMES.classicRed;
    const stops = th.bgStops || ['#0d0408', '#1c0912', '#070206'];
    const g = this.ctx.createLinearGradient(0, 0, 0, this.h);
    g.addColorStop(0, stops[0]);
    g.addColorStop(0.52, stops[2] || stops[1] || stops[0]);
    g.addColorStop(1, stops[stops.length - 1]);
    this.bgGrad = g;
  }

  setTheme(themeId) {
    this.themeId = resolveThemeId(themeId);
    this.rebuildBackground();
  }

  /** 安全替换照片列表，旧 Image 引用即时释放防内存泄露 */
  setPhotos(photoList = []) {
    const existingByUrl = new Map(this.photos.map((p) => [p.url, p]));
    const next = [];

    for (const item of (photoList || []).slice(0, 12)) {
      if (!item?.url) continue;
      const reused = existingByUrl.get(item.url);
      if (reused) {
        reused.title = item.title || reused.title;
        next.push(reused);
        existingByUrl.delete(item.url);
      } else {
        const entry = {
          id: item.id,
          url: item.url,
          title: item.title || '',
          img: null,
          loaded: false,
          ratio: 0.84,
          screenX: 0, screenY: 0, screenW: 0, screenH: 0,
        };
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.decoding = 'async';
        img.onload = () => {
          entry.loaded = true;
          if (img.naturalWidth && img.naturalHeight) {
            entry.ratio = Math.max(0.62, Math.min(1.5, img.naturalWidth / img.naturalHeight));
          }
        };
        img.src = item.url;
        entry.img = img;
        next.push(entry);
      }
    }

    // 显式解除已删除照片的 Image 引用，助 GC 及时回收显存
    existingByUrl.forEach((old) => {
      if (old.img) {
        old.img.onload = null;
        old.img.src = '';
        old.img = null;
      }
    });

    this.photos = next;
    if (this.focusedPhotoIdx >= this.photos.length) {
      this.focusedPhotoIdx = -1;
    }
  }

  setHandInput(x, y) {
    // 15% 中心死区 + 微幅限幅，避免画面剧烈跳动
    const dz = 0.15;
    const apply = (v) => {
      const c = Math.max(-1, Math.min(1, v));
      const a = Math.abs(c);
      if (a <= dz) return 0;
      return Math.sign(c) * ((a - dz) / (1 - dz)) * 0.45;
    };
    this.targetParallaxX = apply(x);
    this.targetParallaxY = apply(y);
  }

  triggerHeartIntro() {
    this.heartIntro = 1.0;
  }

  clearHeartIntro() {
    this.heartIntro = 0;
  }

  /** 单特效互斥慢速渐进切换（先 0.8s 淡出收缩 → 回收对象池 → 再 1.0s 渐显展开） */
  switchEffect(effectId, immediate = false) {
    const id = resolveEffectId(effectId);
    if (immediate) {
      this.activeEffect = id;
      this.pendingEffect = null;
      this.transPhase = 'idle';
      this.sceneAlpha = 1;
      this.sceneScale = 1;
      this.focusedPhotoIdx = -1;
      this.seedEffect(id);
      return;
    }
    if (id === this.activeEffect && this.transPhase === 'idle') return;
    this.pendingEffect = id;
    this.transPhase = 'fadeOut';
    this.transTimer = 0;
  }

  /** 清空回收对象池（不创建新数组，零 GC） */
  resetPool() {
    for (let i = 0; i < this.pool.length; i++) {
      this.pool[i].active = false;
    }
    this.activeRockets = 0;
    this.activeBursts = 0;
  }

  seedEffect(id) {
    this.resetPool();
    this.targetGalaxy = 0;
    this.galaxyMorph = 0;

    if (id === 'timeCapsule') {
      const count = IS_MOBILE ? 120 : 210;
      const sprites = ['gold', 'warm', 'white', 'pink'];
      for (let i = 0; i < count; i++) {
        const p = this.pool[i];
        p.active = true;
        p.phase = Math.random() * Math.PI * 2;
        p.tx = 0.28 + Math.random() * 0.72; // radial factor
        p.ty = (Math.random() - 0.5) * 1.4; // vertical height
        p.tz = 0.14 + Math.random() * 0.35; // angular speed
        p.size = 4 + Math.random() * 14;
        p.alpha = 0.25 + Math.random() * 0.6;
        p.sprite = sprites[i % sprites.length];
      }
    } else if (id === 'fireworks') {
      // 柔和静谧夜空微星基底（极轻量，仅 45~75 颗）
      const bgStars = IS_MOBILE ? 45 : 75;
      for (let i = 0; i < bgStars; i++) {
        const p = this.pool[i];
        p.active = true;
        p.kind = 3; // static twinkling star
        p.x = Math.random() * this.w;
        p.y = Math.random() * this.h * 0.72;
        p.size = 2 + Math.random() * 5;
        p.phase = Math.random() * Math.PI * 2;
        p.sprite = i % 3 === 0 ? 'gold' : 'white';
      }
      this.nextAutoFirework = 0.35;
    } else if (id === 'lanterns') {
      // 暖冬祈愿灯 + 极少量轻柔飘雪
      const lanternCount = IS_MOBILE ? 22 : 34;
      const snowCount = IS_MOBILE ? 36 : 62;
      for (let i = 0; i < lanternCount; i++) {
        const p = this.pool[i];
        p.active = true;
        p.kind = 2; // lantern
        const depth = 0.35 + Math.random() * 0.85;
        p.x = Math.random() * this.w;
        p.y = Math.random() * this.h;
        p.z = depth;
        p.vy = -(14 + depth * 22);
        p.vx = (Math.random() - 0.5) * 8;
        p.size = 11 + depth * 18;
        p.phase = Math.random() * Math.PI * 2;
        p.alpha = 0.45 + depth * 0.5;
        p.sprite = 'amber';
      }
      for (let i = lanternCount; i < lanternCount + snowCount; i++) {
        const p = this.pool[i];
        p.active = true;
        p.kind = 3; // snow
        const d = 0.3 + Math.random() * 0.7;
        p.x = Math.random() * this.w;
        p.y = Math.random() * this.h;
        p.vy = 16 + d * 24;
        p.vx = (Math.random() - 0.5) * 10;
        p.size = 3 + d * 6;
        p.phase = Math.random() * Math.PI * 2;
        p.alpha = 0.25 + d * 0.5;
        p.sprite = 'white';
      }
    } else if (id === 'starlight') {
      // 精修轻量化梦幻星河圣诞树（手机 320 颗 / 桌面 560 颗，高质感零卡顿）
      const count = IS_MOBILE ? 320 : 560;
      const sprites =
        this.themeId === 'midnightSilver'
          ? ['ice', 'white', 'gold']
          : this.themeId === 'roseGoldSnow'
            ? ['pink', 'gold', 'white']
            : ['gold', 'warm', 'white', 'pink'];

      for (let i = 0; i < count; i++) {
        const p = this.pool[i];
        p.active = true;
        const u = Math.pow(Math.random(), 0.78); // 0=top, 1=bottom
        const treeY = -0.92 + u * 1.84;
        const spiral = u * Math.PI * 12 + (Math.random() - 0.5) * 0.9;
        const radius = u * 0.82 * (0.42 + Math.random() * 0.62);
        p.tx = Math.cos(spiral) * radius;
        p.ty = treeY;
        p.tz = Math.sin(spiral) * radius;

        // 对应银河系旋臂目标位置
        const arm = i % 3;
        const gr = 0.1 + Math.pow(Math.random(), 0.85) * 1.15;
        const ga = (arm / 3) * Math.PI * 2 + gr * 3.8 + (Math.random() - 0.5) * 0.55;
        p.gx = Math.cos(ga) * gr;
        p.gy = (Math.random() - 0.5) * 0.22 * (1.2 - gr * 0.6);
        p.gz = Math.sin(ga) * gr;

        p.size = 5 + Math.random() * 14;
        p.phase = Math.random() * Math.PI * 2;
        p.alpha = 0.45 + Math.random() * 0.55;
        p.sprite = sprites[i % sprites.length];
      }
    }
  }

  /** 精简 3 手势统一交互入口（严格状态保持 + 1.8s 冷却 + 仅 ✌️ 切图开头播放 0.9s 爱心开场） */
  handleGestureAction(action) {
    if (action === 'OPEN') {
      // ✋ 圣诞树 / 收回特写照片（无爱心动画）
      this.clearHeartIntro();
      this.targetGalaxy = 0;
      this.focusedPhotoIdx = -1;
    } else if (action === 'FIST') {
      // ✊ 星河（无爱心动画）
      this.clearHeartIntro();
      this.targetGalaxy = 1;
      this.focusedPhotoIdx = -1;
    } else if (action === 'VICTORY') {
      // ✌️ 爱心开场 + 聚焦/切换下一张回忆照片（1.8s 冷却保护）
      const now = performance.now();
      if (now - this.lastPhotoTriggerAt < 1800) return;
      this.lastPhotoTriggerAt = now;
      if (this.photos.length) {
        this.triggerHeartIntro();
        this.focusedPhotoIdx = (this.focusedPhotoIdx + 1) % this.photos.length;
      }
    }
  }

  /** 屏幕轻触交互：点中照片温柔播放爱心开场并放大，或平滑切换状态 */
  handleTap(clientX, clientY) {
    // 1. 聚焦态点击空白柔和归位（无爱心动画）
    if (this.focusedPhotoIdx >= 0) {
      this.clearHeartIntro();
      this.focusedPhotoIdx = -1;
      return 'unfocus';
    }
    if ((this.activeEffect === 'timeCapsule' || this.activeEffect === 'starlight') && this.photos.length) {
      for (let i = this.photos.length - 1; i >= 0; i--) {
        const ph = this.photos[i];
        if (
          ph.screenW > 10 &&
          Math.abs(clientX - ph.screenX) <= ph.screenW * 0.55 &&
          Math.abs(clientY - ph.screenY) <= ph.screenH * 0.55
        ) {
          this.triggerHeartIntro();
          this.focusedPhotoIdx = i;
          return 'focus';
        }
      }
    }

    // 2. 各特效专属轻柔点击响应
    if (this.activeEffect === 'fireworks') {
      this.launchSlowFirework(clientX, Math.min(clientY, this.h * 0.58));
      return 'firework';
    }
    if (this.activeEffect === 'lanterns') {
      this.releaseWishLantern(clientX, clientY);
      return 'lantern';
    }
    if (this.activeEffect === 'starlight') {
      this.clearHeartIntro();
      this.targetGalaxy = this.targetGalaxy > 0.5 ? 0 : 1;
      return 'morph';
    }
    if (this.activeEffect === 'timeCapsule' && this.photos.length) {
      this.triggerHeartIntro();
      this.focusedPhotoIdx = 0;
      return 'focus';
    }
    return 'none';
  }

  handleSwipe(dir) {
    if (!this.photos.length) return;
    this.triggerHeartIntro();
    if (this.focusedPhotoIdx < 0) {
      this.focusedPhotoIdx = 0;
    } else {
      this.focusedPhotoIdx = (this.focusedPhotoIdx + dir + this.photos.length) % this.photos.length;
    }
  }

  /** 慢镜烟花发射（同屏严格限制 ≤ 3 朵，绝不堆叠卡顿） */
  launchSlowFirework(targetX, targetY) {
    if (this.activeRockets + this.activeBursts >= 3) return;
    const bgSkip = IS_MOBILE ? 45 : 75;
    for (let i = bgSkip; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.active) {
        p.active = true;
        p.kind = 1; // ascending rocket
        p.x = targetX + (Math.random() - 0.5) * 40;
        p.y = this.h + 12;
        p.tx = targetX;
        p.ty = Math.max(this.h * 0.14, Math.min(this.h * 0.52, targetY));
        p.vx = (p.tx - p.x) * 0.72;
        p.vy = (p.ty - p.y) * 0.78;
        p.life = 0;
        p.maxLife = 1.25; // 慢速优雅升空 1.25s
        p.size = 10;
        p.sprite = 'gold';
        this.activeRockets++;
        return;
      }
    }
  }

  bloomSlowFirework(cx, cy) {
    const bgSkip = IS_MOBILE ? 45 : 75;
    const count = IS_MOBILE ? 46 : 68;
    const palette = ['gold', 'pink', 'white', 'warm'];
    const mainSprite = palette[Math.floor(Math.random() * palette.length)];
    const secSprite = palette[(palette.indexOf(mainSprite) + 1) % palette.length];
    let spawned = 0;

    for (let i = bgSkip; i < this.pool.length && spawned < count; i++) {
      const p = this.pool[i];
      if (!p.active) {
        const ang = (spawned / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
        const ring = spawned % 3 === 0 ? 0.58 : 1.0;
        const speed = (55 + Math.random() * 82) * ring * (Math.min(this.w, this.h) / 760);
        p.active = true;
        p.kind = 0; // slow-motion willow spark
        p.x = cx;
        p.y = cy;
        p.tx = cx; // previous x for soft stardust trail
        p.ty = cy;
        p.vx = Math.cos(ang) * speed;
        p.vy = Math.sin(ang) * speed;
        p.life = 0;
        p.maxLife = 2.6 + Math.random() * 1.1; // 电影感慢镜头飘落消散
        p.size = 8 + Math.random() * 11;
        p.sprite = spawned % 3 === 0 ? secSprite : mainSprite;
        p.phase = Math.random() * Math.PI * 2;
        spawned++;
      }
    }
    if (spawned > 0) {
      this.activeBursts++;
      setTimeout(() => {
        this.activeBursts = Math.max(0, this.activeBursts - 1);
      }, 2400);
    }
  }

  /** 暖冬祈愿灯点击放飞一盏新灯 */
  releaseWishLantern(x, y) {
    const idx = Math.floor(Math.random() * (IS_MOBILE ? 22 : 34));
    const p = this.pool[idx];
    if (p && p.kind === 2) {
      p.x = x;
      p.y = y;
      p.z = 1.0;
      p.size = 24;
      p.vy = -26;
      p.alpha = 0.95;
    }
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      this.rafId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.elapsed += dt;

      // 实时 FPS 统计（用于验收排查）
      this.fpsFrames++;
      this.fpsAccum += dt;
      if (this.fpsAccum >= 0.6) {
        this.fps = Math.round(this.fpsFrames / this.fpsAccum);
        this.fpsFrames = 0;
        this.fpsAccum = 0;
      }

      this.update(dt);
      this.render();
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  update(dt) {
    // 1. 重阻尼微幅视差过渡（手部移出时保持平稳角度，绝不跳动回弹）
    const damp = 1 - Math.exp(-1.5 * dt);
    this.parallaxX += (this.targetParallaxX - this.parallaxX) * damp;
    this.parallaxY += (this.targetParallaxY - this.parallaxY) * damp;

    // 2. 照片聚焦特写慢速渐进（1.5s ~ 1.8s 丝滑到位）
    const targetFocus = this.focusedPhotoIdx >= 0 ? 1 : 0;
    this.focusAmount += (targetFocus - this.focusAmount) * (1 - Math.exp(-2.1 * dt));

    // 3. 2D 爱心开场动画限定 0.9s 后自然消散；离开聚焦态立即归零
    if (this.focusedPhotoIdx < 0) {
      this.heartIntro = 0;
    } else if (this.heartIntro > 0) {
      this.heartIntro = Math.max(0, this.heartIntro - dt * 1.12);
    }

    // 4. 星河树变形慢速渐进（1.6s ~ 2.0s）
    this.galaxyMorph += (this.targetGalaxy - this.galaxyMorph) * (1 - Math.exp(-1.75 * dt));

    // 4. 单特效互斥 1.8s 慢速切换过渡（0.8s 淡出收缩 → 1.0s 渐显展开）
    if (this.transPhase === 'fadeOut') {
      this.transTimer += dt;
      const p = easeInOutCubic(this.transTimer / 0.8);
      this.sceneAlpha = 1 - p;
      this.sceneScale = 1 - p * 0.08;
      if (this.transTimer >= 0.8) {
        this.activeEffect = this.pendingEffect || this.activeEffect;
        this.pendingEffect = null;
        this.focusedPhotoIdx = -1;
        this.seedEffect(this.activeEffect);
        this.transPhase = 'fadeIn';
        this.transTimer = 0;
      }
    } else if (this.transPhase === 'fadeIn') {
      this.transTimer += dt;
      const p = easeInOutCubic(this.transTimer / 1.0);
      this.sceneAlpha = p;
      this.sceneScale = 0.92 + p * 0.08;
      if (this.transTimer >= 1.0) {
        this.transPhase = 'idle';
        this.sceneAlpha = 1;
        this.sceneScale = 1;
      }
    }

    this.orbitAngle += dt * (this.focusedPhotoIdx >= 0 ? 0.04 : 0.16);

    // 5. 仅更新当前唯一激活的主特效
    if (this.activeEffect === 'fireworks') {
      this.nextAutoFirework -= dt;
      if (this.nextAutoFirework <= 0 && this.activeRockets + this.activeBursts < 2) {
        this.launchSlowFirework(
          this.w * (0.2 + Math.random() * 0.6),
          this.h * (0.18 + Math.random() * 0.24)
        );
        this.nextAutoFirework = 2.1 + Math.random() * 1.4;
      }
      const bgSkip = IS_MOBILE ? 45 : 75;
      for (let i = bgSkip; i < this.pool.length; i++) {
        const p = this.pool[i];
        if (!p.active) continue;
        p.life += dt;
        if (p.kind === 1) {
          p.tx = p.x;
          p.ty = p.y;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vx *= Math.pow(0.92, dt * 60);
          p.vy *= Math.pow(0.955, dt * 60);
          if (p.life >= p.maxLife) {
            p.active = false;
            this.activeRockets = Math.max(0, this.activeRockets - 1);
            this.bloomSlowFirework(p.x, p.y);
          }
        } else {
          p.tx = p.x;
          p.ty = p.y;
          p.vx *= Math.pow(0.968, dt * 60);
          p.vy *= Math.pow(0.968, dt * 60);
          p.vy += 18 * dt; // 电影慢镜柔缓重力
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.life >= p.maxLife) p.active = false;
        }
      }
    } else if (this.activeEffect === 'lanterns') {
      const total = (IS_MOBILE ? 22 : 34) + (IS_MOBILE ? 36 : 62);
      for (let i = 0; i < total; i++) {
        const p = this.pool[i];
        if (!p.active) continue;
        if (p.kind === 2) {
          p.y += p.vy * dt;
          p.x += (p.vx + Math.sin(this.elapsed * 0.75 + p.phase) * 10 + this.parallaxX * 14) * dt;
          if (p.y < -45) {
            p.y = this.h + 40;
            p.x = Math.random() * this.w;
          }
          if (p.x < -40) p.x = this.w + 40;
          if (p.x > this.w + 40) p.x = -40;
        } else if (p.kind === 3) {
          p.y += p.vy * dt;
          p.x += (p.vx + Math.sin(this.elapsed * 0.6 + p.phase) * 8) * dt;
          if (p.y > this.h + 10) {
            p.y = -10;
            p.x = Math.random() * this.w;
          }
        }
      }
    }
  }

  render() {
    const ctx = this.ctx;
    if (!ctx) return;

    // 1. 深冬渐变夜空背景
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = this.bgGrad || '#0a040a';
    ctx.fillRect(0, 0, this.w, this.h);

    if (this.sceneAlpha <= 0.005) return;

    ctx.save();
    ctx.globalAlpha = this.sceneAlpha;
    if (Math.abs(this.sceneScale - 1) > 0.001) {
      ctx.translate(this.w * 0.5, this.h * 0.5);
      ctx.scale(this.sceneScale, this.sceneScale);
      ctx.translate(-this.w * 0.5, -this.h * 0.5);
    }

    if (this.activeEffect === 'timeCapsule') {
      this.renderTimeCapsule(ctx);
    } else if (this.activeEffect === 'fireworks') {
      this.renderSlowFireworks(ctx);
    } else if (this.activeEffect === 'lanterns') {
      this.renderLanterns(ctx);
    } else {
      this.renderStarlightTree(ctx);
    }

    // 2. 聚焦照片特写层（柔和景深暗化 + 暖金 Bokeh 光晕 + 平滑居中放大拍立得）
    if (this.focusAmount > 0.01 && this.focusedPhotoIdx >= 0 && this.photos[this.focusedPhotoIdx]) {
      this.renderFocusedPhoto(ctx, this.photos[this.focusedPhotoIdx], easeInOutCubic(this.focusAmount));
    }

    // 3. 仅在 ✌️ / 触屏切图开头的 0.9s 内播放一次轻盈爱心开场粒子，其余时间完全不渲染
    if (this.heartIntro > 0.01 && this.focusedPhotoIdx >= 0) {
      this.renderHeartIntro(ctx, this.heartIntro);
    }

    ctx.restore();
  }

  /** 轻盈 0.9s 爱心开场凝聚绽放动效（仅切换照片开头出现一次） */
  renderHeartIntro(ctx, progress) {
    const cx = this.w * 0.5;
    const cy = this.h * 0.46;
    const expand = 1 - progress; // 0 -> 1
    const fade = Math.sin(progress * Math.PI);
    const scale = Math.min(this.w, this.h) * (0.008 + expand * 0.006);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const count = 42;
    for (let i = 0; i < count; i++) {
      const t = (i / count) * Math.PI * 2;
      const hx = 16 * Math.pow(Math.sin(t), 3);
      const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      const x = cx + hx * scale;
      const y = cy + hy * scale;
      const sz = (10 + (1 - expand) * 8) * (i % 3 === 0 ? 1.25 : 0.9);
      ctx.globalAlpha = fade * 0.85 * this.sceneAlpha;
      ctx.drawImage(this.sprites[i % 3 === 0 ? 'gold' : 'pink'], x - sz * 0.5, y - sz * 0.5, sz, sz);
    }
    ctx.restore();
  }

  /** 绘制单张复古拍立得白边 + 细烫金边框照片 */
  drawPolaroid(ctx, ph, cx, cy, cardW, alpha = 1, rot = 0) {
    const photoW = cardW * 0.86;
    const photoH = photoW / ph.ratio;
    const padX = (cardW - photoW) * 0.5;
    const padTop = padX;
    const padBot = padX * 2.4;
    const cardH = photoH + padTop + padBot;

    ph.screenX = cx;
    ph.screenY = cy;
    ph.screenW = cardW;
    ph.screenH = cardH;

    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(cx, cy);
    if (rot) ctx.rotate(rot);

    // 柔和暗影
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.fillRect(-cardW * 0.5 + 3, -cardH * 0.5 + 7, cardW, cardH);

    // 奶白拍立得纸板
    ctx.fillStyle = '#fbf5e9';
    ctx.fillRect(-cardW * 0.5, -cardH * 0.5, cardW, cardH);

    // 细烫金外框线
    ctx.strokeStyle = 'rgba(222, 182, 108, 0.82)';
    ctx.lineWidth = 1.25;
    ctx.strokeRect(-cardW * 0.5 + 0.6, -cardH * 0.5 + 0.6, cardW - 1.2, cardH - 1.2);

    // 照片内容（开启高质量双三次重采样，特写放大边缘锐利无锯齿）
    if (ph.loaded && ph.img) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(ph.img, -photoW * 0.5, -cardH * 0.5 + padTop, photoW, photoH);
    } else {
      ctx.fillStyle = '#2a1820';
      ctx.fillRect(-photoW * 0.5, -cardH * 0.5 + padTop, photoW, photoH);
    }
    ctx.restore();
  }

  /** 聚焦特写层（景深暗化 + 暖金光斑 + 居中拍立得） */
  renderFocusedPhoto(ctx, ph, ease) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(6, 3, 10, ${0.68 * ease})`;
    ctx.fillRect(0, 0, this.w, this.h);

    const cx = this.w * 0.5;
    const cy = this.h * 0.48;
    const maxW = Math.min(this.w * 0.78, 360);
    const cardW = maxW * (0.55 + 0.45 * ease);

    // 暖金 Bokeh 柔和背光
    ctx.globalCompositeOperation = 'lighter';
    const halo = cardW * 1.9;
    ctx.globalAlpha = 0.52 * ease * this.sceneAlpha;
    ctx.drawImage(this.sprites.gold, cx - halo * 0.5, cy - halo * 0.5, halo, halo);

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = this.sceneAlpha;
    this.drawPolaroid(ctx, ph, cx, cy, cardW, ease, 0);
    ctx.restore();
  }

  /** 特效 1：Time Capsule / 时空胶囊（时光光环 + 12 张拍立得慢速螺旋轨道漂浮） */
  renderTimeCapsule(ctx) {
    const cx = this.w * 0.5 + this.parallaxX * 26;
    const cy = this.h * 0.5 + this.parallaxY * 18;
    const minDim = Math.min(this.w, this.h);

    // 柔和时光隧道光环（3 道慢速流转椭圆）
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let r = 0; r < 3; r++) {
      const rx = minDim * (0.24 + r * 0.13) + Math.sin(this.elapsed * 0.6 + r) * 10;
      const ry = rx * 0.46;
      ctx.strokeStyle = r === 1 ? 'rgba(255, 214, 146, 0.22)' : 'rgba(255, 186, 162, 0.14)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, Math.sin(this.elapsed * 0.22 + r) * 0.12, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 暖金记忆微光球体
    const count = IS_MOBILE ? 120 : 210;
    for (let i = 0; i < count; i++) {
      const p = this.pool[i];
      if (!p.active) continue;
      const ang = p.phase + this.orbitAngle * (0.8 + p.tz);
      const rad = minDim * 0.46 * p.tx;
      const depth = Math.sin(ang); // -1..1
      const scale = 0.65 + (depth + 1) * 0.35;
      const x = cx + Math.cos(ang) * rad;
      const y = cy + p.ty * minDim * 0.32 + depth * minDim * 0.14;
      const s = p.size * scale;
      ctx.globalAlpha = p.alpha * (0.45 + 0.55 * ((depth + 1) * 0.5)) * this.sceneAlpha;
      ctx.drawImage(this.sprites[p.sprite], x - s * 0.5, y - s * 0.5, s, s);
    }
    ctx.restore();

    // 12 张拍立得照片沿双环螺旋轨道慢速环绕（按 Z 深度从远到近绘制）
    const n = this.photos.length;
    if (!n) return;
    const order = [];
    for (let i = 0; i < n; i++) {
      const ang = this.orbitAngle + (i / n) * Math.PI * 2;
      const depth = Math.sin(ang); // -1 背面, +1 前景
      order.push({ i, ang, depth });
    }
    order.sort((a, b) => a.depth - b.depth);

    const orbitRx = Math.min(this.w * 0.38, 310);
    const orbitRy = Math.min(this.h * 0.15, 115);
    const baseW = IS_MOBILE ? 74 : 98;

    for (const item of order) {
      if (item.i === this.focusedPhotoIdx && this.focusAmount > 0.6) continue;
      const ph = this.photos[item.i];
      const normD = (item.depth + 1) * 0.5; // 0..1
      const rowOffset = (item.i % 2 === 0 ? -1 : 1) * (minDim * 0.085);
      const bob = Math.sin(this.elapsed * 0.9 + item.i * 1.1) * 7;
      const x = cx + Math.cos(item.ang) * orbitRx;
      const y = cy + item.depth * orbitRy + rowOffset + bob;
      const cardW = baseW * (0.68 + normD * 0.52);
      const alpha = (0.42 + normD * 0.58) * (1 - this.focusAmount * 0.65);
      const rot = Math.cos(item.ang) * 0.09;
      this.drawPolaroid(ctx, ph, x, y, cardW, alpha, rot);
    }
  }

  /** 特效 2：Slow-Motion Fireworks / 慢镜圣诞烟花 */
  renderSlowFireworks(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const bgSkip = IS_MOBILE ? 45 : 75;

    // 极轻静谧夜空微星
    for (let i = 0; i < bgSkip; i++) {
      const p = this.pool[i];
      if (!p.active) continue;
      const tw = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(this.elapsed * 1.4 + p.phase));
      ctx.globalAlpha = tw * 0.55 * this.sceneAlpha;
      ctx.drawImage(this.sprites[p.sprite], p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
    }

    // 慢动作烟花光束与柔细星尘尾迹
    for (let i = bgSkip; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.active) continue;
      const ratio = Math.max(0, 1 - p.life / p.maxLife);
      const fade = p.kind === 1 ? 0.9 : Math.pow(ratio, 1.35);

      ctx.strokeStyle =
        p.sprite === 'pink'
          ? `rgba(255, 194, 214, ${fade * 0.62})`
          : p.sprite === 'white'
            ? `rgba(255, 250, 244, ${fade * 0.62})`
            : `rgba(255, 224, 152, ${fade * 0.68})`;
      ctx.lineWidth = p.kind === 1 ? 2.2 : 1.4;
      ctx.beginPath();
      ctx.moveTo(p.tx, p.ty);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();

      const sz = p.size * (0.45 + fade * 0.75);
      ctx.globalAlpha = fade * 0.92 * this.sceneAlpha;
      ctx.drawImage(this.sprites[p.sprite], p.x - sz * 0.5, p.y - sz * 0.5, sz, sz);
    }
    ctx.restore();
  }

  /** 特效 3：Warm Lanterns & Snow / 暖冬祈愿灯与落雪 */
  renderLanterns(ctx) {
    const lanternCount = IS_MOBILE ? 22 : 34;
    const snowCount = IS_MOBILE ? 36 : 62;

    // 1. 少量柔雪
    ctx.save();
    for (let i = lanternCount; i < lanternCount + snowCount; i++) {
      const p = this.pool[i];
      if (!p.active) continue;
      ctx.globalAlpha = p.alpha * this.sceneAlpha;
      ctx.drawImage(this.sprites.white, p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
    }

    // 2. 暖橙微光祈愿灯（柔光 Bokeh + 半透明纸灯剪影 + 暖心灯火）
    for (let i = 0; i < lanternCount; i++) {
      const p = this.pool[i];
      if (!p.active) continue;
      const flicker = 0.88 + 0.12 * Math.sin(this.elapsed * 2.8 + p.phase);
      const glowSz = p.size * 3.6;

      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = p.alpha * 0.55 * flicker * this.sceneAlpha;
      ctx.drawImage(this.sprites.amber, p.x - glowSz * 0.5, p.y - glowSz * 0.5, glowSz, glowSz);

      // 纸灯轮廓
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = p.alpha * 0.85 * this.sceneAlpha;
      const lw = p.size * 0.72;
      const lh = p.size * 0.95;
      ctx.fillStyle = 'rgba(246, 148, 68, 0.78)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, lw * 0.5, lh * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // 灯底暖白烛芯
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255, 244, 204, 0.92)';
      ctx.beginPath();
      ctx.arc(p.x, p.y + lh * 0.22, lw * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** 特效 4：Dreamy Starlight / 梦幻星河圣诞树（轻量化精修 + 慢速树↔银河变形） */
  renderStarlightTree(ctx) {
    const cx = this.w * 0.5 + this.parallaxX * 32;
    const cy = this.h * 0.52 + this.parallaxY * 20;
    const scale = Math.min(this.w * 0.44, this.h * 0.34);
    const count = IS_MOBILE ? 320 : 560;
    const g = easeInOutCubic(this.galaxyMorph);
    const spin = this.elapsed * 0.28 + this.parallaxX * 0.6;
    const cosS = Math.cos(spin);
    const sinS = Math.sin(spin);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 树顶星芒（随银河态柔和淡出）
    if (g < 0.95) {
      const topY = cy - scale * 0.96;
      const starSz = scale * 0.38 * (0.9 + 0.1 * Math.sin(this.elapsed * 2.2));
      ctx.globalAlpha = (1 - g) * 0.85 * this.sceneAlpha;
      ctx.drawImage(this.sprites.gold, cx - starSz * 0.5, topY - starSz * 0.5, starSz, starSz);
    }

    for (let i = 0; i < count; i++) {
      const p = this.pool[i];
      if (!p.active) continue;

      const lx = p.tx + (p.gx - p.tx) * g;
      const ly = p.ty + (p.gy - p.ty) * g;
      const lz = p.tz + (p.gz - p.tz) * g;

      // 绕 Y 轴缓慢旋转 + 银河倾角
      const rx = lx * cosS - lz * sinS;
      const rz = lx * sinS + lz * cosS;
      const tilt = g * 0.46;
      const ry = ly * Math.cos(tilt) - rz * Math.sin(tilt);
      const rz2 = ly * Math.sin(tilt) + rz * Math.cos(tilt);

      const persp = 2.6 / (2.6 - rz2 * 0.72);
      const sx = cx + rx * scale * persp;
      const sy = cy + ry * scale * persp;
      const tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(this.elapsed * 2.1 + p.phase));
      const sz = p.size * persp * (0.75 + 0.35 * tw);

      ctx.globalAlpha = p.alpha * tw * this.sceneAlpha;
      ctx.drawImage(this.sprites[p.sprite], sx - sz * 0.5, sy - sz * 0.5, sz, sz);
    }
    ctx.restore();

    // 环绕树身的 12 张精巧拍立得缩略漂浮（轻点即可放大特写）
    const n = this.photos.length;
    if (n && g < 0.75) {
      const baseW = IS_MOBILE ? 46 : 60;
      for (let i = 0; i < n; i++) {
        if (i === this.focusedPhotoIdx && this.focusAmount > 0.6) continue;
        const ph = this.photos[i];
        const ang = spin * 0.75 + (i / n) * Math.PI * 2;
        const depth = Math.sin(ang);
        const u = 0.2 + (i / Math.max(1, n - 1)) * 0.68;
        const rad = scale * (0.28 + u * 0.76);
        const x = cx + Math.cos(ang) * rad;
        const y = cy + (-0.8 + u * 1.55) * scale + depth * 18;
        const normD = (depth + 1) * 0.5;
        this.drawPolaroid(
          ctx,
          ph,
          x,
          y,
          baseW * (0.75 + normD * 0.45),
          (0.35 + normD * 0.6) * (1 - g) * (1 - this.focusAmount * 0.7),
          Math.cos(ang) * 0.08
        );
      }
    }
  }
}
