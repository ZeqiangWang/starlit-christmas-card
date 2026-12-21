/**
 * 三套电影感浪漫配色主题：
 * - gold    : 鎏金暖夜（香槟金 / 朱红 / 琥珀星光）
 * - starlit : 星夜秘境（午夜蓝 / 祖母绿 / 紫粉微光）
 * - rose    : 玫瑰冰雪（玫瑰金 / 珍珠白 / 丁香粉雾）
 */

export const THEMES = {
    gold: {
        id: 'gold',
        name: '鎏金暖夜',
        dot: '#ffcf70',
        bgHex: '#0c0603',
        fogColor: 0x090503,
        skyStops: [
            [0.00, '#090402'],
            [0.36, '#150b05'],
            [0.62, '#1f1207'],
            [0.84, '#130903'],
            [1.00, '#060302'],
        ],
        skyFogColor: 'rgba(150, 88, 30, 0.30)',
        skyFogMid: 'rgba(104, 48, 22, 0.13)',
        accent: '#ffd88a',
        accentStrong: '#ffb84d',
        accentSoft: 'rgba(255, 210, 130, 0.18)',
        borderSoft: 'rgba(255, 212, 136, 0.30)',
        titleGradient: 'linear-gradient(to bottom, #fffdf4 0%, #ffe6a8 42%, #f7be5c 74%, #df9832 100%)',
        titleShadow: '0 0 28px rgba(255, 226, 160, 0.65), 0 0 90px rgba(255, 174, 70, 0.38)',
        panelBg: 'rgba(24, 13, 6, 0.72)',
        treePalette: {
            deep: 0x422b0e,
            midDark: 0x996718,
            mid: 0xd4962c,
            glow: 0xffe29f,
            warm: 0xfffdf2,
            highlight: 0xffc64d,
            accent1: 0xdc372f,
            accent2: 0xff9f73,
        },
        heartPalette: [0xff6b8b, 0xff9ebb, 0xffd29c, 0xfff5e6],
        starColor: 0xfff2be,
        starHaloOuter: 0xffb347,
        starHaloInner: 0xfff4d4,
        flareColor: 0xffcb74,
        ribbonTubeColor: 0xffb34f,
        ribbonDotColor: 0xffeab3,
        innerGlowA: 0xff9a3d,
        innerGlowB: 0xffd07a,
        baubleA: { color: 0xc81a2c, emissive: 0x2c0205, metalness: 0.92, roughness: 0.12 },
        baubleB: { color: 0xffc74d, emissive: 0x2b1900, metalness: 1.0, roughness: 0.10 },
        groundStops: [
            [0.00, 'rgba(255, 212, 136, 0.92)'],
            [0.26, 'rgba(255, 162, 68, 0.38)'],
            [0.56, 'rgba(196, 88, 38, 0.12)'],
            [1.00, 'rgba(0, 0, 0, 0)'],
        ],
        snowColor: 0xfff0c8,
        nebula: [
            { x: -95, y: 46, z: -170, s: 215, c: 0x8a4a1e, o: 0.12 },
            { x: 105, y: 20, z: -190, s: 235, c: 0x6f2418, o: 0.10 },
            { x: 10, y: -58, z: -160, s: 255, c: 0xa06e2d, o: 0.08 },
        ],
        frameGold: 0xffe0a8,
        fireworks: [
            { name: 'gold', r: 255, g: 214, b: 145 },
            { name: 'champagne', r: 255, g: 244, b: 210 },
            { name: 'rose', r: 255, g: 162, b: 196 },
            { name: 'crimson', r: 235, g: 82, b: 68 },
        ],
    },

    starlit: {
        id: 'starlit',
        name: '星夜秘境',
        dot: '#72e3a8',
        bgHex: '#040814',
        fogColor: 0x050914,
        skyStops: [
            [0.00, '#02050f'],
            [0.36, '#070f26'],
            [0.64, '#0c1933'],
            [0.85, '#071124'],
            [1.00, '#03060f'],
        ],
        skyFogColor: 'rgba(54, 118, 168, 0.28)',
        skyFogMid: 'rgba(84, 62, 132, 0.14)',
        accent: '#a9f3cf',
        accentStrong: '#ffd58e',
        accentSoft: 'rgba(130, 224, 182, 0.16)',
        borderSoft: 'rgba(162, 232, 200, 0.28)',
        titleGradient: 'linear-gradient(to bottom, #ffffff 0%, #d8f8ea 45%, #ffd996 100%)',
        titleShadow: '0 0 28px rgba(164, 240, 206, 0.56), 0 0 90px rgba(255, 206, 128, 0.28)',
        panelBg: 'rgba(8, 16, 32, 0.72)',
        treePalette: {
            deep: 0x12643e,
            midDark: 0x269c6a,
            mid: 0x60dc9a,
            glow: 0xb0f5cc,
            warm: 0xfff8e6,
            highlight: 0xffd088,
            accent1: 0xcab6ff,
            accent2: 0xffb3d1,
        },
        heartPalette: [0xff8ab5, 0xd8b8ff, 0xffe8c2, 0xffffff],
        starColor: 0xfff5d4,
        starHaloOuter: 0x99d6ff,
        starHaloInner: 0xfff4d6,
        flareColor: 0xd9eeff,
        ribbonTubeColor: 0xffc878,
        ribbonDotColor: 0xfff0c8,
        innerGlowA: 0x3eb88a,
        innerGlowB: 0xffd08a,
        baubleA: { color: 0xffd088, emissive: 0x241600, metalness: 0.96, roughness: 0.10 },
        baubleB: { color: 0xcbb0ff, emissive: 0x190b30, metalness: 0.88, roughness: 0.14 },
        groundStops: [
            [0.00, 'rgba(255, 214, 152, 0.86)'],
            [0.28, 'rgba(104, 198, 168, 0.34)'],
            [0.58, 'rgba(72, 92, 166, 0.14)'],
            [1.00, 'rgba(0, 0, 0, 0)'],
        ],
        snowColor: 0xe6f4ff,
        nebula: [
            { x: -100, y: 48, z: -175, s: 220, c: 0x1c4a82, o: 0.14 },
            { x: 105, y: 20, z: -195, s: 235, c: 0x4b2a78, o: 0.12 },
            { x: 0, y: -56, z: -165, s: 245, c: 0x1e6b54, o: 0.08 },
        ],
        frameGold: 0xffe4b8,
        fireworks: [
            { name: 'champagne', r: 255, g: 242, b: 208 },
            { name: 'mint', r: 132, g: 240, b: 192 },
            { name: 'violet', r: 206, g: 176, b: 255 },
            { name: 'rose', r: 255, g: 176, b: 208 },
        ],
    },

    rose: {
        id: 'rose',
        name: '玫瑰冰雪',
        dot: '#ff9ebb',
        bgHex: '#100712',
        fogColor: 0x0f0711,
        skyStops: [
            [0.00, '#0a040c'],
            [0.36, '#1b0d1f'],
            [0.64, '#261229'],
            [0.85, '#170b1a'],
            [1.00, '#080309'],
        ],
        skyFogColor: 'rgba(182, 88, 134, 0.28)',
        skyFogMid: 'rgba(116, 68, 146, 0.14)',
        accent: '#ffc2d6',
        accentStrong: '#ff8fb8',
        accentSoft: 'rgba(255, 168, 200, 0.18)',
        borderSoft: 'rgba(255, 190, 214, 0.30)',
        titleGradient: 'linear-gradient(to bottom, #fff9fc 0%, #ffdbe8 45%, #f7b3a8 78%, #ffd79e 100%)',
        titleShadow: '0 0 28px rgba(255, 178, 210, 0.65), 0 0 90px rgba(226, 128, 176, 0.36)',
        panelBg: 'rgba(28, 12, 26, 0.72)',
        treePalette: {
            deep: 0x6e2a4a,
            midDark: 0xb8527c,
            mid: 0xee8fb4,
            glow: 0xffd6e6,
            warm: 0xfff8f5,
            highlight: 0xffcfa0,
            accent1: 0xdcc4ff,
            accent2: 0xff9ec4,
        },
        heartPalette: [0xff5c8a, 0xff94b8, 0xffd6e4, 0xffe0a8],
        starColor: 0xfff0e6,
        starHaloOuter: 0xff9ec2,
        starHaloInner: 0xfff5f0,
        flareColor: 0xffcde0,
        ribbonTubeColor: 0xffd0a8,
        ribbonDotColor: 0xfff0e8,
        innerGlowA: 0xe6689c,
        innerGlowB: 0xffcca8,
        baubleA: { color: 0xffb8a8, emissive: 0x2e0e14, metalness: 0.94, roughness: 0.12 },
        baubleB: { color: 0xfff0f5, emissive: 0x281020, metalness: 0.86, roughness: 0.10 },
        groundStops: [
            [0.00, 'rgba(255, 200, 218, 0.88)'],
            [0.26, 'rgba(228, 122, 168, 0.34)'],
            [0.56, 'rgba(136, 78, 168, 0.14)'],
            [1.00, 'rgba(0, 0, 0, 0)'],
        ],
        snowColor: 0xfff0f6,
        nebula: [
            { x: -95, y: 46, z: -170, s: 220, c: 0x8a325c, o: 0.13 },
            { x: 105, y: 20, z: -190, s: 235, c: 0x5c2e82, o: 0.11 },
            { x: 10, y: -58, z: -160, s: 255, c: 0xb05a74, o: 0.08 },
        ],
        frameGold: 0xffe6d8,
        fireworks: [
            { name: 'rose', r: 255, g: 162, b: 198 },
            { name: 'pearl', r: 255, g: 242, b: 248 },
            { name: 'rosegold', r: 255, g: 202, b: 164 },
            { name: 'lilac', r: 218, g: 176, b: 255 },
        ],
    },
};

export function getTheme(id) {
    return THEMES[id] || THEMES.gold;
}

export function applyThemeCssVars(theme) {
    const root = document.documentElement;
    root.style.setProperty('--bg', theme.bgHex);
    root.style.setProperty('--accent', theme.accent);
    root.style.setProperty('--accent-strong', theme.accentStrong);
    root.style.setProperty('--accent-soft', theme.accentSoft);
    root.style.setProperty('--border-soft', theme.borderSoft);
    root.style.setProperty('--title-gradient', theme.titleGradient);
    root.style.setProperty('--title-shadow', theme.titleShadow);
    root.style.setProperty('--panel-bg', theme.panelBg);
}
