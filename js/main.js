/**
 * 圣诞手势贺卡主入口：
 * 三大浪漫互动场景 + 自动场景配乐：
 *   1. 主界面（TREE）    ：星光粒子圣诞树         → 背景轻音乐《天空之城》
 *   2. ✊ 握拳（GALAXY）  ：璀璨 3D 旋涡星光银河系 → 背景轻音乐《卡农》
 *   3. 💗 比心（MEMORIES）：盛大烟花 + 很多记忆照片 → 背景轻音乐《瞬间的永恒》（赵海洋）
 *      - ✌️ 两指张开：一张一张翻看回忆照片
 *      - 👋 手掌左滑：照片向左滑切下一张（右滑切上一张，触屏同样支持左右滑动）
 *      - 🖐 张手静止：回到主界面星光圣诞树（《天空之城》）
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { CARD_CONFIG } from './card-config.js';
import { SCENE_CONFIG, STATE, GESTURE_LABELS } from './config.js';
import { ChristmasTreeScene } from './tree.js';
import { PhotoWall } from './photos.js';
import { FireworksOverlay } from './fireworks.js';
import { GestureController } from './gestures.js';
import { audioEngine, TRACK_META } from './audio.js';
import { CardUI } from './ui.js';

const DEMO_MODE = new URLSearchParams(location.search).has('demo');

let scene, camera, renderer, composer, controls, mainGroup;
let treeScene, photoWall, fireworks, gestures, ui;
const clock = new THREE.Clock();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDownPos = { x: 0, y: 0, t: 0 };
let nextMemoryFireworkAt = 0;

function fitCamera() {
  const aspect = window.innerWidth / Math.max(window.innerHeight, 1);
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
  const H = SCENE_CONFIG.particles.treeHeight + 19;
  const W = SCENE_CONFIG.particles.treeRadius * 2 + 10;
  const dH = H / 2 / Math.tan(vFov / 2);
  const dW = W / 2 / Math.tan(hFov / 2);
  const dist = Math.max(54, dH, dW);
  SCENE_CONFIG.camera.z = dist;
  camera.position.z = dist;
}

function getTrackForMode(mode) {
  if (mode === 'GALAXY') return 'canon';
  if (mode === 'MEMORIES') return 'eternalMoment';
  return 'skyCity';
}

function setMode(nextMode, opts = {}) {
  const prev = STATE.mode;
  const changed = prev !== nextMode;

  STATE.mode = nextMode;
  const nextTrack = getTrackForMode(nextMode);
  STATE.activeTrack = nextTrack;
  audioEngine.switchTrack(nextTrack);

  if (nextMode === 'TREE') {
    STATE.focusTarget = null;
    ui.hidePhotoFocus();
    if (!STATE.cameraActive) {
      ui.setStatus('🎄 星光圣诞树 · 背景轻音乐《天空之城》');
    }
  } else if (nextMode === 'GALAXY') {
    STATE.hasExpandedOnce = true;
    STATE.focusTarget = null;
    ui.hidePhotoFocus();
    if (changed) {
      ui.showToast('🌌 握拳幻化银河系 · 轻音乐《卡农》', 2800);
    }
    if (!STATE.cameraActive) {
      ui.setStatus('🌌 星光银河系 · 背景轻音乐《卡农》');
    }
  } else if (nextMode === 'MEMORIES') {
    STATE.hasExpandedOnce = true;
    const total = photoWall.items.length;
    if (total > 0) {
      const idx = typeof opts.index === 'number'
        ? ((opts.index % total) + total) % total
        : ((Math.max(0, STATE.photoIndex) % total) + total) % total;
      STATE.photoIndex = idx;
      STATE.focusTarget = photoWall.items[idx].mesh;
      ui.showPhotoFocus(photoWall.items[idx].meta, idx, total);
    } else {
      ui.hidePhotoFocus();
      ui.openModal('modal-photos');
      ui.showToast('还没有照片，直接从手机相册上传即可展示', 2600);
    }
    if (opts.fireworks || changed) {
      fireworks.spawnHeartBurst();
      setTimeout(() => fireworks.triggerCelebration(), 380);
      STATE.heartPulse = 1.0;
      if (opts.viaHeart) {
        ui.showToast('💗 烟花绽放 · 记忆照片画廊 · 《瞬间的永恒》', 3200);
      }
    }
    if (!STATE.cameraActive) {
      ui.setStatus('💗 记忆照片 · ✌️两指翻看 / 👋左滑切图 · 《瞬间的永恒》');
    }
  }

  updateDockActive();
}

function focusPhoto(index, slideDir = 0) {
  if (!photoWall.items.length) {
    ui.showToast('还没有可展示的记忆照片');
    return;
  }
  const total = photoWall.items.length;
  const safe = ((index % total) + total) % total;
  STATE.photoIndex = safe;
  if (slideDir !== 0) {
    photoWall.triggerSlide(slideDir);
  }
  if (STATE.mode !== 'MEMORIES') {
    setMode('MEMORIES', { index: safe, fireworks: true });
  } else {
    const entry = photoWall.items[safe];
    STATE.focusTarget = entry.mesh;
    ui.showPhotoFocus(entry.meta, safe, total);
    updateDockActive();
  }
}

function stepPhoto(dir, toastMsg = '') {
  if (!photoWall.items.length) return;
  const base = STATE.mode === 'MEMORIES' ? STATE.photoIndex : -1;
  focusPhoto(base + dir, dir);
  if (toastMsg) ui.showToast(toastMsg, 1400);
}

function updateDockActive() {
  document.getElementById('dock-tree')?.classList.toggle('active', STATE.mode === 'TREE');
  document.getElementById('dock-galaxy')?.classList.toggle('active', STATE.mode === 'GALAXY');
  document.getElementById('dock-memories')?.classList.toggle('active', STATE.mode === 'MEMORIES');
}

async function init() {
  if (DEMO_MODE) {
    document.getElementById('welcome-overlay')?.classList.add('hidden');
  }
  STATE.activeTheme = CARD_CONFIG.theme || 'roseGold';
  audioEngine.configure(CARD_CONFIG.audio);

  const container = document.getElementById('canvas-container');
  scene = new THREE.Scene();

  camera = new THREE.PerspectiveCamera(
    SCENE_CONFIG.camera.fov,
    window.innerWidth / Math.max(window.innerHeight, 1),
    0.1,
    1200
  );
  camera.position.set(0, 2, SCENE_CONFIG.camera.z);
  fitCamera();

  renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, SCENE_CONFIG.pixelRatioCap));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  container.appendChild(renderer.domElement);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  scene.add(new THREE.AmbientLight(0xffffff, 1.1));
  const keyWarm = new THREE.SpotLight(0xffd2a8, 920);
  keyWarm.position.set(26, 34, 38);
  keyWarm.angle = 0.6;
  keyWarm.penumbra = 0.7;
  scene.add(keyWarm);
  const rimCool = new THREE.SpotLight(0xa4b8ff, 440);
  rimCool.position.set(-30, 18, -28);
  scene.add(rimCool);

  mainGroup = new THREE.Group();
  mainGroup.position.y = -3.4;
  scene.add(mainGroup);

  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.66,
    0.58,
    0.72
  );
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.minDistance = SCENE_CONFIG.camera.minZ;
  controls.maxDistance = SCENE_CONFIG.camera.maxZ;
  controls.target.set(0, 1.2, 0);
  controls.addEventListener('start', () => (STATE.userDragging = true));
  controls.addEventListener('end', () => (STATE.userDragging = false));
  controls.update();

  treeScene = new ChristmasTreeScene(scene, mainGroup, STATE.activeTheme);
  photoWall = new PhotoWall(mainGroup);
  fireworks = new FireworksOverlay(document.getElementById('fireworks-canvas'), STATE.activeTheme);

  await photoWall.loadFromConfig(CARD_CONFIG.photos);

  // UI 控制器
  ui = new CardUI(CARD_CONFIG, {
    onEnter: async (withCamera) => {
      STATE.interactionEnabled = true;
      audioEngine.startBgm('skyCity');
      document.getElementById('btn-bgm')?.classList.add('active');
      if (withCamera) {
        const ok = await gestures.start();
        document.getElementById('dock-camera')?.classList.toggle('active', ok);
      } else {
        ui.setStatus('🎄 星光圣诞树 · 正在播放《天空之城》 · 点击下方按钮切换银河与回忆');
      }
      setTimeout(() => fireworks.triggerCelebration(), 350);
    },
    setMode,
    focusPhoto,
    stepPhoto,
    uploadPhotos: (files) => photoWall.addUploadedFiles(files),
    removePhoto: (idx) => photoWall.removeAt(idx),
    clearPhotos: () => photoWall.clearAllAndSave(),
    syncPhotos: (token) => photoWall.syncToGitHub(token),
    reloadPhotos: (list) => photoWall.loadFromConfig(list),
    getPhotos: () => photoWall.items,
    launchWish: () => {
      treeScene.launchWishStar();
      fireworks.spawnWillow(window.innerWidth * 0.5, window.innerHeight * 0.25, 42);
    },
    onHeartMemories: () => {
      STATE.heartUnlocked = true;
      setMode('MEMORIES', { index: Math.max(0, STATE.photoIndex), fireworks: true, viaHeart: true });
    },
    setTheme: (id) => {
      STATE.activeTheme = id;
      treeScene.setTheme(id);
      fireworks.setTheme(id);
    },
    toggleCamera: async () => {
      const btn = document.getElementById('dock-camera');
      const on = await gestures.toggle();
      btn?.classList.toggle('active', on);
    },
    flipCamera: async () => {
      await gestures.flipCamera();
    },
  });

  // 同步当前播放曲目徽章
  audioEngine.onTrackChange = (meta) => {
    ui.updateTrackBadge(meta);
  };
  ui.updateTrackBadge(TRACK_META.skyCity);

  // 跨端手势控制器
  gestures = new GestureController({
    onStatus: (msg) => ui.setStatus(msg),
    onToast: (msg, dur) => ui.showToast(msg, dur),
    onDiag: (txt) => ui.setDiag(txt),
    onAction: (action) => {
      if (action === 'FIST') {
        setMode('GALAXY');
        ui.flashGestureFx('🌌 星光银河系 · 卡农');
        ui.setStatus(GESTURE_LABELS.FIST);
      } else if (action === 'HEART') {
        STATE.heartUnlocked = true;
        setMode('MEMORIES', { index: 0, fireworks: true, viaHeart: true });
        ui.flashGestureFx('💗 烟花与记忆照片 · 瞬间的永恒');
        ui.setStatus(GESTURE_LABELS.HEART);
      } else if (action === 'VICTORY') {
        stepPhoto(1);
        ui.flashGestureFx('✌️ 翻看下一张回忆');
        fireworks.spawnWillow(window.innerWidth * (0.25 + Math.random() * 0.5), window.innerHeight * 0.22, 26);
        ui.setStatus(GESTURE_LABELS.VICTORY);
      } else if (action === 'SWIPE_LEFT') {
        stepPhoto(1);
        ui.flashGestureFx('← 左滑 · 下一张记忆');
        ui.setStatus(GESTURE_LABELS.SWIPE_LEFT);
      } else if (action === 'SWIPE_RIGHT') {
        stepPhoto(-1);
        ui.flashGestureFx('→ 右滑 · 上一张记忆');
        ui.setStatus(GESTURE_LABELS.SWIPE_RIGHT);
      } else if (action === 'OPEN') {
        if (STATE.mode !== 'TREE') {
          setMode('TREE');
          ui.flashGestureFx('🎄 星光圣诞树 · 天空之城');
        }
        ui.setStatus(GESTURE_LABELS.OPEN);
      }
    },
  });

  // 画布交互：支持触屏/鼠标左滑右滑切记忆照片 + 轻点照片放大
  renderer.domElement.addEventListener('pointerdown', (e) => {
    pointerDownPos = { x: e.clientX, y: e.clientY, t: performance.now() };
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!STATE.interactionEnabled || STATE.modalOpen) return;
    const dx = e.clientX - pointerDownPos.x;
    const dy = e.clientY - pointerDownPos.y;
    const dt = performance.now() - pointerDownPos.t;

    // 回忆照片模式下，触屏/鼠标快速左滑/右滑直接翻照片！
    if (STATE.mode === 'MEMORIES' && dt < 550 && Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0) stepPhoto(1, '← 左滑 · 下一张记忆照片');
      else stepPhoto(-1, '→ 右滑 · 上一张记忆照片');
      return;
    }

    if (Math.hypot(dx, dy) > 8) return;

    if (STATE.uiHidden) {
      ui.toggleUIHidden(false);
      return;
    }

    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);

    const hits = raycaster.intersectObjects(photoWall.getMeshes(), true);
    if (hits.length > 0) {
      let obj = hits[0].object;
      while (obj.parent && obj.parent !== photoWall.group) obj = obj.parent;
      const idx = photoWall.items.findIndex((it) => it.mesh === obj);
      if (idx >= 0) {
        if (STATE.mode === 'MEMORIES' && STATE.photoIndex === idx) {
          stepPhoto(1);
        } else {
          focusPhoto(idx, 1);
        }
        return;
      }
    }

    if (STATE.mode === 'TREE') setMode('GALAXY');
    else if (STATE.mode === 'GALAXY') setMode('MEMORIES', { index: 0, fireworks: true, viaHeart: true });
    else setMode('TREE');
  });

  // 键盘快捷键
  window.addEventListener('keydown', (e) => {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '')) return;
    const k = e.key.toLowerCase();
    if (k === 'h') ui.toggleUIHidden();
    else if (k === 'd') document.body.classList.toggle('show-diag');
    else if (k === 'escape') {
      if (STATE.modalOpen) ui.closeAllModals();
      else if (STATE.mode !== 'TREE') setMode('TREE');
    } else if (k === '1') setMode('TREE');
    else if (k === '2') setMode('GALAXY');
    else if (k === '3') setMode('MEMORIES', { index: 0, fireworks: true, viaHeart: true });
    else if (k === 'arrowright' || k === ' ') {
      if (STATE.mode === 'MEMORIES') {
        e.preventDefault();
        stepPhoto(1);
      } else if (k === ' ') {
        e.preventDefault();
        setMode(STATE.mode === 'TREE' ? 'GALAXY' : 'TREE');
      }
    } else if (k === 'arrowleft' && STATE.mode === 'MEMORIES') {
      stepPhoto(-1);
    }
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / Math.max(window.innerHeight, 1);
    camera.updateProjectionMatrix();
    fitCamera();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
    treeScene.setPixelRatio(window.devicePixelRatio || 1);
    fireworks.resize();
  });

  const urlMode = new URLSearchParams(location.search).get('mode');
  if (DEMO_MODE) {
    document.getElementById('welcome-overlay')?.classList.add('hidden');
    STATE.interactionEnabled = true;
    if (urlMode === 'galaxy') setMode('GALAXY');
    else if (urlMode === 'memories') setMode('MEMORIES', { index: 0, fireworks: true });
    else ui.setStatus('预览模式 · 🎄圣诞树(天空之城) / ✊银河系(卡农) / 💗烟花回忆(瞬间的永恒)');
  }

  updateDockActive();
  animate();
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  // 视角旋转：银河系时可跟随手掌轻倾观赏；回忆画廊时摆正居中；圣诞树时优雅自转
  if (STATE.mode === 'GALAXY' && STATE.hand.detected && !STATE.userDragging) {
    const tx = STATE.hand.y * Math.PI * 0.2;
    const ty = STATE.hand.x * Math.PI * 0.65;
    STATE.rotation.x += (tx - STATE.rotation.x) * Math.min(1, 2.8 * dt);
    STATE.rotation.y += (ty - STATE.rotation.y) * Math.min(1, 2.8 * dt);
  } else if (STATE.mode === 'MEMORIES' && !STATE.userDragging) {
    // 回忆画廊模式保持缓慢轻柔背景星海流转，照片始终面向镜头
    STATE.rotation.y += 0.04 * dt;
    STATE.rotation.x *= 1 - Math.min(1, 3.0 * dt);
  } else if (!STATE.userDragging) {
    STATE.rotation.y += (STATE.mode === 'TREE' ? 0.24 : 0.14) * dt;
    STATE.rotation.x *= 1 - Math.min(1, 2.2 * dt);
  }
  mainGroup.rotation.x = STATE.rotation.x;
  mainGroup.rotation.y = STATE.rotation.y;

  controls.update();
  treeScene.update(dt, elapsed, STATE, camera);
  photoWall.update(dt, STATE.mode, STATE.photoIndex, camera, elapsed);
  ui.updateHeartProgress(STATE.hand.heartProgress);

  // 回忆照片模式下，每 4.8 秒在远空轻轻绽放一朵伴随烟花，保持氛围浪漫
  if (STATE.mode === 'MEMORIES' && elapsed >= nextMemoryFireworkAt) {
    fireworks.spawnWillow(
      window.innerWidth * (0.18 + Math.random() * 0.64),
      window.innerHeight * (0.14 + Math.random() * 0.16),
      32
    );
    nextMemoryFireworkAt = elapsed + 4.8 + Math.random() * 2.2;
  }

  fireworks.updateAndDraw();

  composer.render();
}

init().catch((err) => {
  console.error('[christmas-card] init error:', err);
  const el = document.getElementById('welcome-sub');
  if (el) el.textContent = `加载出错：${err.message || err}`;
});
