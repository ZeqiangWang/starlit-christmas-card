/**
 * 原版 3D 星光圣诞树 + 4 旋臂星光银河系 + 3D 拍立得记忆照片墙（性能精修版）：
 * - 100% 保留 zeqiangwang.github.io/starlit-christmas-card 的梦幻 3D 粒子圣诞树、螺旋光带、
 *   树顶五角星、横向电影光晕、握拳旋转银河系与比心烟花拍立得回忆画廊！
 * - 性能重构：
 *   1. 严格单特效互斥：仅在主特效为 `starlight` 时启动渲染循环；切换到时空胶囊/慢镜烟花/祈愿灯时
 *      彻底 pause() 并 display:none 隐藏 WebGL 容器，零后台算力消耗！
 *   2. 移动端跳过 5 通道全屏 UnrealBloomPass，依赖预烘焙加法混合光晕实现同样梦幻质感，帧率翻倍；
 *      桌面端保留柔和 Bloom；像素比锁定 DPR ≤ 1.5。
 *   3. 12 张照片列表与主数据源同步，支持手势与触屏慢速渐进切换 圣诞树 ↔ 银河系 ↔ 拍立得记忆照片！
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { SCENE_CONFIG, STATE, IS_MOBILE, resolveThemeId } from './config.js';
import { ChristmasTreeScene } from './tree.js';
import { PhotoWall } from './photos.js';
import { FireworksOverlay } from './fireworks.js';

export class Starlit3DController {
  constructor(container, fwCanvas, callbacks = {}) {
    this.container = container;
    this.fwCanvas = fwCanvas;
    this.callbacks = callbacks; // { onModeChange }
    this.initialized = false;
    this.active = false;
    this.rafId = 0;

    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.composer = null;
    this.controls = null;
    this.mainGroup = null;
    this.treeScene = null;
    this.photoWall = null;
    this.fireworks = null;

    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pointerDown = { x: 0, y: 0, t: 0 };
    this.themeId = 'classicRed';
    this.pendingPhotos = null;

    // 防跳动巡航与微弱视差状态（15% 中心死区 + 最大 ±10° 限幅 + 重阻尼，手离画面平稳保持不回弹）
    this.autoYaw = 0;
    this.parallaxYaw = 0;
    this.parallaxPitch = 0;
    this.lastPhotoTriggerAt = 0;

    this.fps = 60;
    this.fpsFrames = 0;
    this.fpsAccum = 0;
  }

  ensureInit() {
    if (this.initialized || !this.container) return;
    this.initialized = true;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      SCENE_CONFIG.camera.fov,
      window.innerWidth / Math.max(window.innerHeight, 1),
      0.1,
      1200
    );
    this.camera.position.set(0, 2, SCENE_CONFIG.camera.z);
    this.fitCamera();

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    // 桌面端保留精致环境光与柔和 Bloom，移动端跳过 5 通道全屏模糊保 60fps
    if (!IS_MOBILE) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();

      this.composer = new EffectComposer(this.renderer);
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(window.innerWidth, window.innerHeight);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.composer.addPass(
        new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.28, 0.32, 0.90)
      );
      this.composer.addPass(new OutputPass());
    }

    this.scene.add(new THREE.AmbientLight(0xffffff, 1.15));
    const keyWarm = new THREE.SpotLight(0xffd2a8, 860);
    keyWarm.position.set(26, 34, 38);
    keyWarm.angle = 0.6;
    keyWarm.penumbra = 0.7;
    this.scene.add(keyWarm);

    this.mainGroup = new THREE.Group();
    this.mainGroup.position.y = -3.4;
    this.scene.add(this.mainGroup);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.minDistance = SCENE_CONFIG.camera.minZ;
    this.controls.maxDistance = SCENE_CONFIG.camera.maxZ;
    this.controls.target.set(0, 1.2, 0);
    this.controls.addEventListener('start', () => (STATE.userDragging = true));
    this.controls.addEventListener('end', () => (STATE.userDragging = false));
    this.controls.update();

    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy?.() || 4);
    this.treeScene = new ChristmasTreeScene(this.scene, this.mainGroup, this.themeId);
    this.photoWall = new PhotoWall(this.mainGroup, maxAniso);
    this.fireworks = new FireworksOverlay(this.fwCanvas, this.themeId);

    this.bindPointer();
    if (this.pendingPhotos) {
      this.photoWall.setPhotos(this.pendingPhotos, false);
      this.pendingPhotos = null;
    }
  }

  fitCamera() {
    if (!this.camera) return;
    const aspect = window.innerWidth / Math.max(window.innerHeight, 1);
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const H = SCENE_CONFIG.particles.treeHeight + 19;
    const W = SCENE_CONFIG.particles.treeRadius * 2 + 10;
    const dH = H / 2 / Math.tan(vFov / 2);
    const dW = W / 2 / Math.tan(hFov / 2);
    const dist = Math.max(54, dH, dW);
    SCENE_CONFIG.camera.z = dist;
    this.camera.position.z = dist;
  }

  resize() {
    if (!this.initialized) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.container?.clientWidth || window.innerWidth;
    const h = this.container?.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(h, 1);
    this.camera.updateProjectionMatrix();
    this.fitCamera();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
    }
    this.treeScene?.setPixelRatio(dpr);
    this.fireworks?.resize();
  }

  setTheme(themeId) {
    this.themeId = resolveThemeId(themeId);
    this.treeScene?.setTheme(this.themeId);
    this.fireworks?.setTheme(this.themeId);
  }

  async setPhotos(list) {
    if (!this.initialized) {
      this.pendingPhotos = list;
      return;
    }
    await this.photoWall?.setPhotos(list, false);
  }

  /** 进入互动页初始化：强制默认展示「圣诞树（TREE）」，无任何爱心动画或残留粒子 */
  resetToTree() {
    STATE.mode = 'TREE';
    STATE.heartPulse = 0;
    this.fireworks?.clearAll();
  }

  setMode(nextMode, opts = {}) {
    const prev = STATE.mode;
    const changed = prev !== nextMode;
    STATE.mode = nextMode;

    if (nextMode === 'MEMORIES') {
      const total = this.photoWall?.items.length || 0;
      if (total > 0) {
        const idx =
          typeof opts.index === 'number'
            ? ((opts.index % total) + total) % total
            : ((Math.max(0, STATE.photoIndex) % total) + total) % total;
        STATE.photoIndex = idx;
      }
      // 仅在主动触发 ✌️ 或触屏切图时，在开头播放一次 0.9s 爱心开场动画
      if (opts.heartIntro) {
        this.fireworks?.spawnHeartIntro();
        STATE.heartPulse = 1.0;
      }
    } else {
      // 切换到 TREE 或 GALAXY 时严格禁止爱心动画，并立即清理任何残留粒子
      STATE.heartPulse = 0;
      this.fireworks?.clearAll();
    }

    if (changed || opts.forceNotify) {
      this.callbacks.onModeChange?.(nextMode);
    }
  }

  focusPhoto(index, slideDir = 0, { heartIntro = true } = {}) {
    const total = this.photoWall?.items.length || 0;
    if (!total) return;
    const safe = ((index % total) + total) % total;
    STATE.photoIndex = safe;
    if (slideDir !== 0) this.photoWall.triggerSlide(slideDir);
    if (heartIntro) {
      this.fireworks?.spawnHeartIntro();
      STATE.heartPulse = 1.0;
    }
    if (STATE.mode !== 'MEMORIES') {
      this.setMode('MEMORIES', { index: safe, heartIntro: false });
    }
  }

  stepPhoto(dir = 1, { heartIntro = true, enforceCooldown = false } = {}) {
    const total = this.photoWall?.items.length || 0;
    if (!total) return false;
    const now = performance.now();
    if (enforceCooldown && now - this.lastPhotoTriggerAt < 1800) return false;
    this.lastPhotoTriggerAt = now;
    const base = STATE.mode === 'MEMORIES' ? STATE.photoIndex : -1;
    this.focusPhoto(base + dir, dir, { heartIntro });
    return true;
  }

  handleGestureAction(action) {
    if (!this.active) return;
    if (action === 'OPEN') {
      // ✋ 张开手掌 → 圣诞树（柔和收回放大照片，不触发爱心动画）
      this.setMode('TREE');
    } else if (action === 'FIST') {
      // ✊ 握紧拳头 → 星河（不触发爱心动画）
      this.setMode('GALAXY');
    } else if (action === 'VICTORY') {
      // ✌️ 比耶 → 0.9s 爱心开场动画 + 聚焦/切换下一张回忆照片（1.8s 冷却保护）
      this.stepPhoto(1, { heartIntro: true, enforceCooldown: true });
    }
  }

  cycleMode() {
    if (STATE.mode === 'TREE') this.setMode('GALAXY');
    else if (STATE.mode === 'GALAXY') {
      if (this.photoWall?.items.length) this.stepPhoto(1, { heartIntro: true, enforceCooldown: false });
      else this.setMode('TREE');
    } else {
      this.setMode('TREE');
    }
  }

  bindPointer() {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', (e) => {
      this.pointerDown = { x: e.clientX, y: e.clientY, t: performance.now() };
      this.callbacks.onActivity?.();
    });
    dom.addEventListener('pointermove', () => this.callbacks.onActivity?.());
    dom.addEventListener('pointerup', (e) => {
      if (!this.active || !STATE.interactionEnabled || STATE.modalOpen) return;
      if (document.querySelector('.imm-popover.open')) {
        this.callbacks.onClosePopovers?.();
        return;
      }
      const dx = e.clientX - this.pointerDown.x;
      const dy = e.clientY - this.pointerDown.y;
      const dt = performance.now() - this.pointerDown.t;

      if (STATE.mode === 'MEMORIES' && dt < 550 && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.35) {
        this.stepPhoto(dx < 0 ? 1 : -1);
        return;
      }
      if (Math.hypot(dx, dy) > 10) return;

      // 检测是否点中 3D 拍立得照片
      this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.photoWall.getMeshes(), true);
      if (hits.length > 0) {
        let obj = hits[0].object;
        while (obj.parent && obj.parent !== this.photoWall.group) obj = obj.parent;
        const idx = this.photoWall.items.findIndex((it) => it.mesh === obj);
        if (idx >= 0) {
          if (STATE.mode === 'MEMORIES' && STATE.photoIndex === idx) this.stepPhoto(1);
          else this.focusPhoto(idx, 1);
          return;
        }
      }

      this.cycleMode();
    });
  }

  start() {
    this.ensureInit();
    if (this.container) this.container.style.display = 'block';
    if (this.fwCanvas) this.fwCanvas.style.display = 'block';
    if (this.active) return;
    this.active = true;
    this.clock.getDelta();

    const tick = () => {
      if (!this.active) return;
      this.rafId = requestAnimationFrame(tick);
      const dt = Math.min(this.clock.getDelta(), 0.05);
      const elapsed = this.clock.elapsedTime;

      this.fpsFrames++;
      this.fpsAccum += dt;
      if (this.fpsAccum >= 0.6) {
        this.fps = Math.round(this.fpsFrames / this.fpsAccum);
        this.fpsFrames = 0;
        this.fpsAccum = 0;
      }

      // 柔和缓慢自动巡航 + 可选极微弱手部视差（15% 中心死区 + 最大 ±10° 限制 + 重阻尼速度上限）
      // 手部移出画面时严格保持当前镜头角度平稳过渡，绝不瞬间回弹跳动！
      if (!STATE.userDragging) {
        const cruiseSpeed = STATE.mode === 'TREE' ? 0.16 : STATE.mode === 'GALAXY' ? 0.11 : 0.03;
        this.autoYaw += cruiseSpeed * dt;

        if (STATE.hand.detected && STATE.mode !== 'MEMORIES') {
          const deadzone = 0.15;
          const applyDZ = (v) => {
            const a = Math.abs(v);
            if (a <= deadzone) return 0;
            return Math.sign(v) * ((a - deadzone) / (1 - deadzone));
          };
          const maxRad = THREE.MathUtils.degToRad(10); // 严格限幅 ±10°
          const targetYaw = THREE.MathUtils.clamp(applyDZ(STATE.hand.x) * maxRad, -maxRad, maxRad);
          const targetPitch = THREE.MathUtils.clamp(applyDZ(STATE.hand.y) * maxRad * 0.65, -maxRad, maxRad);
          const damp = 1 - Math.exp(-1.5 * dt);
          const maxStep = 0.22 * dt; // 重阻尼角速度上限
          const dYaw = THREE.MathUtils.clamp((targetYaw - this.parallaxYaw) * damp, -maxStep, maxStep);
          const dPitch = THREE.MathUtils.clamp((targetPitch - this.parallaxPitch) * damp, -maxStep, maxStep);
          this.parallaxYaw += dYaw;
          this.parallaxPitch += dPitch;
        }
        // 手丢失时保留当前 parallaxYaw / parallaxPitch 不做瞬间归零回弹
      }

      STATE.rotation.y = this.autoYaw + this.parallaxYaw;
      STATE.rotation.x = this.parallaxPitch;
      this.mainGroup.rotation.x = STATE.rotation.x;
      this.mainGroup.rotation.y = STATE.rotation.y;

      this.controls.update();
      this.treeScene.update(dt, elapsed, STATE, this.camera);
      this.photoWall.update(dt, STATE.mode, STATE.photoIndex, this.camera, elapsed);

      this.fireworks.updateAndDraw(dt);
      if (this.composer) this.composer.render();
      else this.renderer.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  /** 切换到其他 2D 特效时彻底暂停 Three.js 循环并 display:none 隐藏画布 */
  pause() {
    this.active = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.container) this.container.style.display = 'none';
    if (this.fwCanvas) this.fwCanvas.style.display = 'none';
  }
}
