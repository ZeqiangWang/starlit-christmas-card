/**
 * 圣诞手势贺卡主入口：
 * - 组装 Three.js 场景、PMREM 环境反射、UnrealBloomPass 辉光与 ACES 色调映射
 * - 连接 OrbitControls（鼠标/触屏兜底）、射线点击放大照片、MediaPipe 跨端手势与 UI
 * - 自适应桌面与手机竖屏取景（fitCamera）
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
import { audioEngine } from './audio.js';
import { CardUI } from './ui.js';

const DEMO_MODE = new URLSearchParams(location.search).has('demo');

let scene, camera, renderer, composer, controls, mainGroup;
let treeScene, photoWall, fireworks, gestures, ui;
const clock = new THREE.Clock();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDownPos = { x: 0, y: 0 };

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

function setMode(nextMode) {
  const prev = STATE.mode;
  if (prev === nextMode) return;

  if (nextMode === 'SCATTER') {
    STATE.hasExpandedOnce = true;
    STATE.focusTarget = null;
    ui.hidePhotoFocus();
    audioEngine.playSparkle('scatter');
  } else if (nextMode === 'TREE') {
    STATE.focusTarget = null;
    ui.hidePhotoFocus();
    audioEngine.playSparkle('tree');
    if (prev === 'SCATTER' && STATE.hasExpandedOnce) {
      fireworks.triggerCelebration();
    }
  }
  STATE.mode = nextMode;
  updateDockActive();
  if (!STATE.cameraActive) {
    ui.setStatus(
      nextMode === 'TREE'
        ? '树已合拢 · 拖拽旋转或张开手掌散开'
        : nextMode === 'SCATTER'
          ? '星云散开 · 点选照片放大查看'
          : '正在放大照片'
    );
  }
}

function focusPhoto(index) {
  if (!photoWall.items.length) {
    ui.showToast('还没有可放大的照片');
    return;
  }
  const safe = ((index % photoWall.items.length) + photoWall.items.length) % photoWall.items.length;
  STATE.photoIndex = safe;
  STATE.mode = 'FOCUS';
  const entry = photoWall.items[safe];
  STATE.focusTarget = entry.mesh;
  ui.showPhotoFocus(entry.meta, safe, photoWall.items.length);
  updateDockActive();
  audioEngine.playSparkle('scatter');
}

function updateDockActive() {
  document.getElementById('dock-tree')?.classList.toggle('active', STATE.mode === 'TREE');
  document.getElementById('dock-scatter')?.classList.toggle('active', STATE.mode === 'SCATTER');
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

  // 环境反射贴图，让金属挂饰与金色相框有细腻光泽
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  // 基础光源（照顾照片金框与金属挂饰）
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

  // 后期辉光（Bloom）：适中阈值避免拍立得相纸过曝发白，保留星光与横向光晕通透感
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

  // 鼠标 / 触屏轨道控制（无摄像头时的流畅交互兜底）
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

  // 3D 核心组件
  treeScene = new ChristmasTreeScene(scene, mainGroup, STATE.activeTheme);
  photoWall = new PhotoWall(mainGroup);
  fireworks = new FireworksOverlay(document.getElementById('fireworks-canvas'), STATE.activeTheme);

  await photoWall.loadFromConfig(CARD_CONFIG.photos);

  // UI 控制器
  ui = new CardUI(CARD_CONFIG, {
    onEnter: async (withCamera) => {
      STATE.interactionEnabled = true;
      audioEngine.startBgm();
      document.getElementById('btn-bgm')?.classList.add('active');
      if (withCamera) {
        const ok = await gestures.start();
        document.getElementById('dock-camera')?.classList.toggle('active', ok);
      } else {
        ui.setStatus('触屏/鼠标模式 · 点按按钮或画面体验');
      }
      setTimeout(() => fireworks.triggerCelebration(), 350);
    },
    setMode,
    focusPhoto,
    stepPhoto: (dir) => focusPhoto(STATE.photoIndex + dir),
    uploadPhotos: (files) => photoWall.addUploadedFiles(files),
    reloadPhotos: (list) => photoWall.loadFromConfig(list),
    getPhotos: () => photoWall.items,
    launchWish: () => {
      treeScene.launchWishStar();
      fireworks.spawnWillow(window.innerWidth * 0.5, window.innerHeight * 0.25, 42);
    },
    onHeartUnlock: () => {
      fireworks.spawnHeartBurst();
      audioEngine.playSparkle('heart');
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
  });

  // 跨端手势控制器
  gestures = new GestureController({
    onStatus: (msg) => ui.setStatus(msg),
    onDiag: (txt) => ui.setDiag(txt),
    onAction: (action) => {
      if (action === 'OPEN') {
        setMode('SCATTER');
        ui.setStatus(GESTURE_LABELS.OPEN);
      } else if (action === 'FIST') {
        setMode('TREE');
        ui.setStatus(GESTURE_LABELS.FIST);
      } else if (action === 'PINCH') {
        focusPhoto(STATE.photoIndex + 1);
        ui.setStatus(GESTURE_LABELS.PINCH);
      } else if (action === 'HEART') {
        ui.unlockSecretVoice(true);
        ui.setStatus(GESTURE_LABELS.HEART);
      }
    },
  });

  // 画布轻点交互（区别于拖拽旋转）
  renderer.domElement.addEventListener('pointerdown', (e) => {
    pointerDownPos = { x: e.clientX, y: e.clientY };
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!STATE.interactionEnabled || STATE.modalOpen) return;
    if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 8) return;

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
        if (STATE.mode === 'FOCUS' && STATE.photoIndex === idx) setMode('SCATTER');
        else focusPhoto(idx);
        return;
      }
    }

    if (STATE.mode === 'FOCUS') setMode('SCATTER');
    else if (STATE.mode === 'TREE') setMode('SCATTER');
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
      else if (STATE.mode === 'FOCUS') setMode('SCATTER');
    } else if (k === ' ' && !STATE.modalOpen) {
      e.preventDefault();
      setMode(STATE.mode === 'TREE' ? 'SCATTER' : 'TREE');
    } else if (k === 'arrowright' && STATE.mode === 'FOCUS') {
      focusPhoto(STATE.photoIndex + 1);
    } else if (k === 'arrowleft' && STATE.mode === 'FOCUS') {
      focusPhoto(STATE.photoIndex - 1);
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

  // ?demo=1 直接跳过欢迎页便于快速预览
  if (DEMO_MODE) {
    document.getElementById('welcome-overlay')?.classList.add('hidden');
    STATE.interactionEnabled = true;
    ui.setStatus('预览模式 · 点击屏幕或下方按钮体验');
  }

  updateDockActive();
  animate();
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  // 视角旋转：散开且检测到手时跟随手掌；否则缓慢浪漫自转
  if (STATE.mode === 'SCATTER' && STATE.hand.detected && !STATE.userDragging) {
    const tx = STATE.hand.y * Math.PI * 0.22;
    const ty = STATE.hand.x * Math.PI * 0.9;
    STATE.rotation.x += (tx - STATE.rotation.x) * Math.min(1, 3.2 * dt);
    STATE.rotation.y += (ty - STATE.rotation.y) * Math.min(1, 3.2 * dt);
  } else if (!STATE.userDragging && STATE.mode !== 'FOCUS') {
    STATE.rotation.y += (STATE.mode === 'TREE' ? 0.24 : 0.09) * dt;
    STATE.rotation.x *= 1 - Math.min(1, 2.2 * dt);
  }
  mainGroup.rotation.x = STATE.rotation.x;
  mainGroup.rotation.y = STATE.rotation.y;

  controls.update();
  treeScene.update(dt, elapsed, STATE, camera);
  photoWall.update(dt, STATE.mode, STATE.focusTarget, camera);
  ui.updateHeartProgress(STATE.hand.heartProgress);
  fireworks.updateAndDraw();

  composer.render();
}

init().catch((err) => {
  console.error('[christmas-card] init error:', err);
  const el = document.getElementById('welcome-sub');
  if (el) el.textContent = `加载出错：${err.message || err}`;
});
