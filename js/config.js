/**
 * 主题配色、设备画质分档与全局运行时状态。
 * 融合了 starlit-christmas-tree 的星光粒子色调与 gesture-Christmas_tree 的香槟金质感。
 */

export const THEMES = {
  roseGold: {
    id: 'roseGold',
    name: '鎏金玫瑰',
    bgStops: ['#08050d', '#140b18', '#1d1016', '#10080e', '#050308'],
    mistRgb: '180, 92, 108',
    fog: 0x09050c,
    accentHex: '#ff9ab5',
    goldHex: '#ffd98a',
    // 粒子色板：深墨绿/暗金作骨架，香槟白/暖金/玫瑰粉做闪光点缀
    treePalette: {
      deep: 0x2a2016,
      pine: 0x6f5327,
      mid: 0xc28a3e,
      glow: 0xffe4ad,
      warm: 0xfffdf5,
      gold: 0xffc759,
      accent: 0xff7da3,
      ruby: 0xd9384f,
    },
    ribbonColor: 0xffbe7a,
    ribbonDotColor: 0xfff0cc,
    flareColor: 0xffb38a,
    flareCoolColor: 0xff7ea8,
    starColor: 0xfff3c4,
    starHalo1: 0xff9f68,
    starHalo2: 0xffe6ba,
    baubleColors: [0xcf2b48, 0xffc966, 0xf29bb2],
    nebula: [
      { x: -95, y: 46, z: -175, s: 220, c: 0x8d3a58, o: 0.13 },
      { x: 105, y: 24, z: -190, s: 240, c: 0x7c4820, o: 0.11 },
      { x: 0, y: -58, z: -165, s: 250, c: 0x994a38, o: 0.08 },
    ],
    groundStops: [
      [0.0, 'rgba(255,212,158,0.92)'],
      [0.25, 'rgba(255,140,145,0.34)'],
      [0.58, 'rgba(180,82,92,0.12)'],
      [1.0, 'rgba(0,0,0,0)'],
    ],
    fireworks: [
      { r: 255, g: 222, b: 158 },
      { r: 255, g: 246, b: 220 },
      { r: 255, g: 154, b: 186 },
      { r: 238, g: 82, b: 102 },
    ],
    snowColor: 0xfff0e6,
  },

  starlit: {
    id: 'starlit',
    name: '星夜翠绿',
    bgStops: ['#02050d', '#061124', '#0b1c2d', '#071220', '#03070e'],
    mistRgb: '52, 130, 128',
    fog: 0x050a14,
    accentHex: '#8ef5d4',
    goldHex: '#ffe39a',
    treePalette: {
      deep: 0x0b3526,
      pine: 0x166447,
      mid: 0x2e9a70,
      glow: 0xc2ffdf,
      warm: 0xfffef4,
      gold: 0xffd770,
      accent: 0x7ec8ff,
      ruby: 0xe86ca8,
    },
    ribbonColor: 0xffd888,
    ribbonDotColor: 0xeafff6,
    flareColor: 0x8ae8ff,
    flareCoolColor: 0xffdca2,
    starColor: 0xfff6c8,
    starHalo1: 0x7adfff,
    starHalo2: 0xfff2c2,
    baubleColors: [0xffd268, 0xe84b68, 0x74baff],
    nebula: [
      { x: -100, y: 44, z: -175, s: 225, c: 0x1d4b8c, o: 0.14 },
      { x: 100, y: 20, z: -195, s: 230, c: 0x4b2a78, o: 0.11 },
      { x: 10, y: -58, z: -160, s: 250, c: 0x1b665c, o: 0.09 },
    ],
    groundStops: [
      [0.0, 'rgba(190,255,228,0.85)'],
      [0.26, 'rgba(72,175,165,0.34)'],
      [0.58, 'rgba(40,90,145,0.12)'],
      [1.0, 'rgba(0,0,0,0)'],
    ],
    fireworks: [
      { r: 165, g: 245, b: 222 },
      { r: 255, g: 236, b: 172 },
      { r: 162, g: 208, b: 255 },
      { r: 255, g: 168, b: 208 },
    ],
    snowColor: 0xe8f6ff,
  },

  midnight: {
    id: 'midnight',
    name: '午夜香槟',
    bgStops: ['#050a14', '#0b1426', '#131d32', '#0a1120', '#03060c'],
    mistRgb: '160, 120, 62',
    fog: 0x050d1a,
    accentHex: '#ffd966',
    goldHex: '#ffe6a3',
    treePalette: {
      deep: 0x16241d,
      pine: 0x5c471b,
      mid: 0xba8b2e,
      glow: 0xffe4a0,
      warm: 0xfffcf0,
      gold: 0xffd252,
      accent: 0xffaa68,
      ruby: 0xc22026,
    },
    ribbonColor: 0xffb858,
    ribbonDotColor: 0xfff2cc,
    flareColor: 0xffcb7a,
    flareCoolColor: 0x7ca2ff,
    starColor: 0xfff2bd,
    starHalo1: 0xffb648,
    starHalo2: 0xfff2c8,
    baubleColors: [0xffd066, 0xb81d2c, 0xf2dfc0],
    nebula: [
      { x: -95, y: 46, z: -170, s: 215, c: 0x1f3a6e, o: 0.14 },
      { x: 105, y: 20, z: -190, s: 235, c: 0x7a4f1c, o: 0.10 },
      { x: 8, y: -60, z: -165, s: 250, c: 0x3b2c5a, o: 0.08 },
    ],
    groundStops: [
      [0.0, 'rgba(255,214,132,0.92)'],
      [0.25, 'rgba(255,172,72,0.36)'],
      [0.58, 'rgba(130,90,48,0.12)'],
      [1.0, 'rgba(0,0,0,0)'],
    ],
    fireworks: [
      { r: 255, g: 218, b: 142 },
      { r: 255, g: 245, b: 210 },
      { r: 162, g: 198, b: 255 },
      { r: 226, g: 76, b: 68 },
    ],
    snowColor: 0xfff6e0,
  },
};

export const IS_MOBILE = (() => {
  const ua = navigator.userAgent || '';
  return (
    /Android|iPhone|iPad|iPod|HarmonyOS|Mobile/i.test(ua) ||
    Math.min(window.innerWidth, window.innerHeight) < 620
  );
})();

export const SCENE_CONFIG = {
  particles: {
    count: IS_MOBILE ? 18000 : 38000,
    treeHeight: 23.5,
    treeRadius: 9.2,
  },
  snow: {
    count: IS_MOBILE ? 320 : 560,
    speed: 0.85,
  },
  camera: {
    fov: 42,
    z: 52,
    minZ: 28,
    maxZ: 88,
  },
  photos: {
    maxCount: 36,
    loops: 3,
  },
  pixelRatioCap: IS_MOBILE ? 1.6 : 2.0,
};

export const STATE = {
  mode: 'TREE', // 'TREE' | 'GALAXY' | 'MEMORIES'
  focusTarget: null,
  photoIndex: 0,
  photoSlideVelocity: 0,
  activeTrack: 'nightingale', // 'nightingale' | 'canon' | 'nightPiano'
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
  activeTheme: 'roseGold',
  userDragging: false,
};

export const GESTURE_LABELS = {
  NONE: '伸出手掌试试',
  OPEN: '🖐 张开手掌 · 回到星光圣诞树（夜莺）',
  FIST: '✊ 握拳 · 幻化星光银河系（卡农）',
  HEART: '💗 比心 · 烟花与记忆照片（夜色钢琴曲）',
  VICTORY: '✌️ 两指张开 · 逐张翻看回忆照片',
  SWIPE_LEFT: '👋 手掌左滑 · 切换下一张照片',
  SWIPE_RIGHT: '👋 手掌右滑 · 返回上一张照片',
};
