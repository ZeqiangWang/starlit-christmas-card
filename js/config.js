/**
 * 主题配色、设备画质分档与全局运行时状态。
 * 融合了 starlit-christmas-tree 的星光粒子色调与 gesture-Christmas_tree 的香槟金质感。
 */

export const THEMES = {
  classicRed: {
    id: 'classicRed',
    name: '经典红金',
    bgStops: ['#0d0408', '#1c0912', '#260e16', '#14070d', '#070206'],
    mistRgb: '196, 62, 78',
    fog: 0x0d0408,
    accentHex: '#ff8da1',
    goldHex: '#ffd98a',
    treePalette: {
      deep: 0x3b1218,
      pine: 0x8a3d24,
      mid: 0xd49638,
      glow: 0xffe5ae,
      warm: 0xfffdf5,
      gold: 0xffc857,
      accent: 0xff7b9c,
      ruby: 0xe02840,
    },
    ribbonColor: 0xffc272,
    ribbonDotColor: 0xfff2cc,
    flareColor: 0xffb386,
    flareCoolColor: 0xff6e92,
    starColor: 0xfff3c4,
    starHalo1: 0xff9f64,
    starHalo2: 0xffe8bc,
    baubleColors: [0xd6243c, 0xffca62, 0xf7a4b8],
    nebula: [
      { x: -95, y: 46, z: -175, s: 220, c: 0x96263d, o: 0.14 },
      { x: 105, y: 24, z: -190, s: 240, c: 0x854c1e, o: 0.11 },
      { x: 0, y: -58, z: -165, s: 250, c: 0xa13b46, o: 0.09 },
    ],
    groundStops: [
      [0.0, 'rgba(255,212,152,0.92)'],
      [0.25, 'rgba(232,96,112,0.34)'],
      [0.58, 'rgba(166,46,66,0.12)'],
      [1.0, 'rgba(0,0,0,0)'],
    ],
    fireworks: [
      { r: 255, g: 222, b: 158 },
      { r: 255, g: 246, b: 220 },
      { r: 255, g: 146, b: 174 },
      { r: 238, g: 72, b: 92 },
    ],
    snowColor: 0xfff2e8,
  },

  emeraldGold: {
    id: 'emeraldGold',
    name: '松绿香槟金',
    bgStops: ['#02080a', '#06161b', '#0b2224', '#061416', '#020709'],
    mistRgb: '56, 138, 118',
    fog: 0x040c0f,
    accentHex: '#8ef5d4',
    goldHex: '#ffe39a',
    treePalette: {
      deep: 0x0b3624,
      pine: 0x166847,
      mid: 0x309e70,
      glow: 0xc8ffe0,
      warm: 0xfffef4,
      gold: 0xffd770,
      accent: 0x82e6c8,
      ruby: 0xf2b872,
    },
    ribbonColor: 0xffd888,
    ribbonDotColor: 0xf0fff6,
    flareColor: 0xffe0a2,
    flareCoolColor: 0x86ebd0,
    starColor: 0xfff6c8,
    starHalo1: 0xffe096,
    starHalo2: 0xfff5d4,
    baubleColors: [0xffd46c, 0xd8465a, 0x90e8c8],
    nebula: [
      { x: -100, y: 44, z: -175, s: 225, c: 0x165e4c, o: 0.14 },
      { x: 100, y: 20, z: -195, s: 230, c: 0x6b5222, o: 0.11 },
      { x: 10, y: -58, z: -160, s: 250, c: 0x1b665c, o: 0.09 },
    ],
    groundStops: [
      [0.0, 'rgba(255,224,158,0.88)'],
      [0.26, 'rgba(72,175,148,0.34)'],
      [0.58, 'rgba(32,96,88,0.12)'],
      [1.0, 'rgba(0,0,0,0)'],
    ],
    fireworks: [
      { r: 168, g: 245, b: 218 },
      { r: 255, g: 236, b: 172 },
      { r: 255, g: 248, b: 226 },
      { r: 255, g: 178, b: 198 },
    ],
    snowColor: 0xeefcf6,
  },

  midnightSilver: {
    id: 'midnightSilver',
    name: '午夜蓝银',
    bgStops: ['#040814', '#09142a', '#101f3d', '#081226', '#03060e'],
    mistRgb: '110, 152, 224',
    fog: 0x050b18,
    accentHex: '#a8d4ff',
    goldHex: '#e6f0ff',
    treePalette: {
      deep: 0x122244,
      pine: 0x264882,
      mid: 0x5c89cc,
      glow: 0xd8ecff,
      warm: 0xffffff,
      gold: 0xc8dcff,
      accent: 0x8ec8ff,
      ruby: 0xb6a4ff,
    },
    ribbonColor: 0xb8d8ff,
    ribbonDotColor: 0xf4f9ff,
    flareColor: 0x9ecaff,
    flareCoolColor: 0xcab8ff,
    starColor: 0xf6faff,
    starHalo1: 0x8ac2ff,
    starHalo2: 0xeef6ff,
    baubleColors: [0xdceaff, 0x7cb8ff, 0xc8b2ff],
    nebula: [
      { x: -95, y: 46, z: -170, s: 220, c: 0x1e4488, o: 0.16 },
      { x: 105, y: 20, z: -190, s: 235, c: 0x3b2c78, o: 0.12 },
      { x: 8, y: -60, z: -165, s: 250, c: 0x224c8a, o: 0.09 },
    ],
    groundStops: [
      [0.0, 'rgba(210,232,255,0.90)'],
      [0.25, 'rgba(116,168,245,0.36)'],
      [0.58, 'rgba(58,88,162,0.12)'],
      [1.0, 'rgba(0,0,0,0)'],
    ],
    fireworks: [
      { r: 220, g: 238, b: 255 },
      { r: 255, g: 252, b: 240 },
      { r: 152, g: 204, b: 255 },
      { r: 196, g: 176, b: 255 },
    ],
    snowColor: 0xf0f6ff,
  },

  roseGoldSnow: {
    id: 'roseGoldSnow',
    name: '浪漫初雪玫瑰',
    bgStops: ['#160910', '#29121e', '#381a2a', '#210e18', '#0e050a'],
    mistRgb: '234, 152, 178',
    fog: 0x160910,
    accentHex: '#ffb9cc',
    goldHex: '#ffe3c4',
    treePalette: {
      deep: 0x4f1e30,
      pine: 0x9b4863,
      mid: 0xdf95a8,
      glow: 0xffe4ec,
      warm: 0xfffaf6,
      gold: 0xf7cfa0,
      accent: 0xffb3c8,
      ruby: 0xe67294,
    },
    ribbonColor: 0xf6c9a8,
    ribbonDotColor: 0xfff5f0,
    flareColor: 0xffc6b8,
    flareCoolColor: 0xff9ec0,
    starColor: 0xfff7ee,
    starHalo1: 0xf6b09e,
    starHalo2: 0xffe8e2,
    baubleColors: [0xf29eb4, 0xf7d4a6, 0xfff0f4],
    nebula: [
      { x: -95, y: 46, z: -175, s: 225, c: 0xa64668, o: 0.14 },
      { x: 105, y: 24, z: -190, s: 235, c: 0x9e6b54, o: 0.11 },
      { x: 0, y: -58, z: -165, s: 250, c: 0xb86684, o: 0.09 },
    ],
    groundStops: [
      [0.0, 'rgba(255,228,208,0.92)'],
      [0.25, 'rgba(240,152,180,0.34)'],
      [0.58, 'rgba(182,88,120,0.12)'],
      [1.0, 'rgba(0,0,0,0)'],
    ],
    fireworks: [
      { r: 255, g: 204, b: 220 },
      { r: 255, g: 236, b: 208 },
      { r: 255, g: 248, b: 244 },
      { r: 244, g: 148, b: 178 },
    ],
    snowColor: 0xfff4f7,
  },
};

export const SCENE_THEME_IDS = ['classicRed', 'emeraldGold', 'midnightSilver', 'roseGoldSnow'];

// 向后兼容旧主题 ID
THEMES.roseGold = THEMES.roseGoldSnow;
THEMES.starlit = THEMES.emeraldGold;
THEMES.midnight = THEMES.midnightSilver;

export function resolveThemeId(id) {
  const map = {
    roseGold: 'roseGoldSnow',
    starlit: 'emeraldGold',
    midnight: 'midnightSilver',
  };
  const key = map[id] || id;
  return THEMES[key] ? key : 'classicRed';
}

export const IS_MOBILE = (() => {
  const ua = navigator.userAgent || '';
  return (
    /Android|iPhone|iPad|iPod|HarmonyOS|Mobile/i.test(ua) ||
    Math.min(window.innerWidth, window.innerHeight) < 620
  );
})();

export const SCENE_CONFIG = {
  particles: {
    count: IS_MOBILE ? 9500 : 20000,
    treeHeight: 23.5,
    treeRadius: 9.2,
  },
  snow: {
    count: IS_MOBILE ? 180 : 320,
    speed: 0.85,
  },
  camera: {
    fov: 42,
    z: 52,
    minZ: 28,
    maxZ: 88,
  },
  photos: {
    maxCount: 12,
    loops: 3,
  },
  pixelRatioCap: IS_MOBILE ? 1.35 : 1.5,
};

export const STATE = {
  mode: 'TREE', // 'TREE' | 'GALAXY' | 'MEMORIES'
  focusTarget: null,
  photoIndex: 0,
  photoSlideVelocity: 0,
  activeTrack: 'skyCity', // 'skyCity' | 'canon' | 'eternalMoment'
  hand: {
    detected: false,
    x: 0,
    y: 0,
    handsCount: 0,
    gesture: 'NONE',
    heartProgress: 0,
  },
  rotation: { x: 0, y: 0 },
  hasExpandedOnce: false,
  interactionEnabled: false,
  cameraActive: false,
  heartUnlocked: false,
  heartPulse: 0, // 0..1 decays smoothly after heart gesture
  uiHidden: false,
  modalOpen: false,
  activeTheme: 'classicRed',
  userDragging: false,
};

export const GESTURE_LABELS = {
  NONE: '伸出手掌试试',
  OPEN: '🖐 张开手掌 · 回到星光圣诞树（天空之城）',
  FIST: '✊ 握拳 · 幻化星光银河系（卡农）',
  HEART: '💗 比心 · 烟花与记忆照片（瞬间的永恒）',
  VICTORY: '✌️ 两指张开 · 逐张翻看回忆照片',
  SWIPE_LEFT: '👋 手掌左滑 · 切换下一张照片',
  SWIPE_RIGHT: '👋 手掌右滑 · 返回上一张照片',
};
