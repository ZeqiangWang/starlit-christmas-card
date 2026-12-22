/**
 * 程序化贴图生成器：
 * - 柔和径向光晕贴图
 * - 横向光晕（Anamorphic Horizontal Flare / Streak）贴图
 * - 夜空渐变背景贴图
 * - 内置冬日浪漫插画记忆卡（零外部依赖，离线也能呈现精美照片墙！）
 */
import * as THREE from 'three';

export function makeRadialTexture(size, stops) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([pos, color]) => g.addColorStop(pos, color));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 横向电影感镜头光晕（Anamorphic Horizontal Glare / Halo） */
export function makeAnamorphicFlareTexture(w = 512, h = 128) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const cx = w / 2;
  const cy = h / 2;

  ctx.clearRect(0, 0, w, h);

  // 宽阔柔雾横向光带
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, 0.20);
  const wide = ctx.createRadialGradient(0, 0, 0, 0, 0, cx);
  wide.addColorStop(0.0, 'rgba(255,252,240,0.95)');
  wide.addColorStop(0.18, 'rgba(255,226,184,0.52)');
  wide.addColorStop(0.45, 'rgba(255,188,160,0.16)');
  wide.addColorStop(1.0, 'rgba(255,160,140,0)');
  ctx.fillStyle = wide;
  ctx.beginPath();
  ctx.arc(0, 0, cx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 锐利细长横向耀斑线条
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, 0.045);
  const streak = ctx.createRadialGradient(0, 0, 0, 0, 0, cx);
  streak.addColorStop(0.0, 'rgba(255,255,255,1)');
  streak.addColorStop(0.28, 'rgba(255,244,218,0.65)');
  streak.addColorStop(0.68, 'rgba(255,212,175,0.14)');
  streak.addColorStop(1.0, 'rgba(255,200,160,0)');
  ctx.fillStyle = streak;
  ctx.beginPath();
  ctx.arc(0, 0, cx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 中央柔光核
  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, h * 0.42);
  core.addColorStop(0.0, 'rgba(255,255,255,0.95)');
  core.addColorStop(0.35, 'rgba(255,236,204,0.35)');
  core.addColorStop(1.0, 'rgba(255,210,170,0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, w, h);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 高清雪花纹理（128×128，收紧雪晶核心避免模糊） */
export function makeSnowTexture() {
  return makeRadialTexture(128, [
    [0.0, 'rgba(255,255,255,1)'],
    [0.22, 'rgba(255,250,242,0.86)'],
    [0.52, 'rgba(255,244,230,0.22)'],
    [1.0, 'rgba(255,240,224,0)'],
  ]);
}

/** 柔美心形光晕纹理（比心解锁时叠加） */
export function makeHeartGlowTexture(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size * 0.54;
  const s = size * 0.28;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.shadowColor = 'rgba(255, 130, 175, 0.95)';
  ctx.shadowBlur = size * 0.14;
  ctx.beginPath();
  ctx.moveTo(0, s * 0.85);
  ctx.bezierCurveTo(s * 1.45, s * 0.05, s * 1.35, -s * 1.1, 0, -s * 0.4);
  ctx.bezierCurveTo(-s * 1.35, -s * 1.1, -s * 1.45, s * 0.05, 0, s * 0.85);
  ctx.closePath();

  const grad = ctx.createRadialGradient(0, -s * 0.15, 0, 0, 0, s * 1.4);
  grad.addColorStop(0.0, 'rgba(255, 240, 245, 0.95)');
  grad.addColorStop(0.45, 'rgba(255, 138, 178, 0.72)');
  grad.addColorStop(1.0, 'rgba(255, 92, 136, 0.05)');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 232, 240, 0.9)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 根据主题生成带底部暖雾的夜空背景 */
export function makeSkyTexture(theme) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 1024;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 1024);
  const stops = theme.bgStops;
  g.addColorStop(0.0, stops[0]);
  g.addColorStop(0.38, stops[1]);
  g.addColorStop(0.62, stops[2]);
  g.addColorStop(0.84, stops[3]);
  g.addColorStop(1.0, stops[4]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 1024);

  const rg = ctx.createRadialGradient(256, 820, 0, 256, 820, 420);
  rg.addColorStop(0.0, `rgba(${theme.mistRgb}, 0.28)`);
  rg.addColorStop(0.5, `rgba(${theme.mistRgb}, 0.10)`);
  rg.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, 512, 1024);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * 为默认模板生成高颜值插画风记忆照片卡（返回 DataURL）。
 * 这样在没有替换真实照片前，也能呈现完整的浪漫照片墙！
 */
export function createMemoryCardDataUrl(preset, title, date) {
  const w = 640;
  const h = 760;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // 柔和暖米色拍立得相纸底（避免在辉光阈值下过曝发白）
  ctx.fillStyle = '#e7dac6';
  ctx.fillRect(0, 0, w, h);

  // 内框画面区域
  const px = 38;
  const py = 38;
  const pw = w - px * 2;
  const ph = 540;

  ctx.save();
  ctx.beginPath();
  ctx.rect(px, py, pw, ph);
  ctx.clip();

  const scenes = {
    snow: ['#16243d', '#344c6e', '#d6c6b8'],
    cocoa: ['#2b1815', '#5a2d24', '#c98856'],
    sunset: ['#2c142c', '#8a3958', '#f2a47e'],
    ferris: ['#0b132b', '#1c2b54', '#5c4b7d'],
    lantern: ['#1c1112', '#47251b', '#d98f4a'],
    stars: ['#070b1a', '#182442', '#3f3d6b'],
    sea: ['#071429', '#13325c', '#46749e'],
    flower: ['#261423', '#612c48', '#d998a4'],
    book: ['#1f1510', '#4f3220', '#c79258'],
    eve: ['#140d1d', '#341e3d', '#9e5365'],
  };
  const pal = scenes[preset] || scenes.snow;
  const bg = ctx.createLinearGradient(0, py, 0, py + ph);
  bg.addColorStop(0.0, pal[0]);
  bg.addColorStop(0.55, pal[1]);
  bg.addColorStop(1.0, pal[2]);
  ctx.fillStyle = bg;
  ctx.fillRect(px, py, pw, ph);

  // 细腻星点（使用伪随机哈希均匀分布，避免出现斜线规律）
  const hash = (n) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  };
  for (let i = 0; i < 42; i++) {
    const sx = px + hash(i * 2 + 1) * pw;
    const sy = py + hash(i * 2 + 2) * (ph * 0.62);
    const sr = i % 5 === 0 ? 2.2 : 1.2;
    ctx.fillStyle = `rgba(255,248,230,${0.32 + hash(i * 3) * 0.52})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // 主视觉剪影与暖光
  const cx = w / 2;
  const cy = py + ph * 0.56;

  if (preset === 'snow') {
    // 暖光路灯与飘雪
    const glow = ctx.createRadialGradient(cx + 85, cy - 80, 0, cx + 85, cy - 80, 170);
    glow.addColorStop(0, 'rgba(255,232,175,0.92)');
    glow.addColorStop(0.3, 'rgba(255,198,125,0.35)');
    glow.addColorStop(1, 'rgba(255,180,100,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(px, py, pw, ph);
    ctx.fillStyle = '#182133';
    ctx.fillRect(cx + 81, cy - 72, 8, 250);
    ctx.beginPath();
    ctx.arc(cx + 85, cy - 80, 18, 0, Math.PI * 2);
    ctx.fillStyle = '#fff3c9';
    ctx.fill();
    // 远方雪坡
    ctx.fillStyle = '#f2ece4';
    ctx.beginPath();
    ctx.moveTo(px, py + ph);
    ctx.quadraticCurveTo(cx - 40, cy + 75, px + pw, cy + 125);
    ctx.lineTo(px + pw, py + ph);
    ctx.fill();
    // 飘雪
    for (let i = 0; i < 36; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.4 + (i % 5) * 0.12})`;
      ctx.beginPath();
      ctx.arc(px + ((i * 73) % pw), py + ((i * 113) % ph), 2 + (i % 4), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (preset === 'cocoa') {
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 190);
    glow.addColorStop(0, 'rgba(255,204,132,0.5)');
    glow.addColorStop(1, 'rgba(255,140,80,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(px, py, pw, ph);
    // 两只热可可杯子
    const drawCup = (x, y, col) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.roundRect(x - 46, y, 92, 88, [6, 6, 26, 26]);
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(x + 48, y + 40, 18, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,244,230,0.42)';
      ctx.lineWidth = 4;
      for (let k = -1; k <= 1; k++) {
        ctx.beginPath();
        ctx.moveTo(x + k * 20, y - 16);
        ctx.bezierCurveTo(x + k * 20 - 12, y - 48, x + k * 20 + 12, y - 78, x + k * 20, y - 108);
        ctx.stroke();
      }
    };
    drawCup(cx - 82, cy + 16, '#fff2df');
    drawCup(cx + 82, cy + 28, '#f0b8a8');
  } else if (preset === 'sunset') {
    const sun = ctx.createRadialGradient(cx, cy + 32, 0, cx, cy + 32, 165);
    sun.addColorStop(0, 'rgba(255,244,210,1)');
    sun.addColorStop(0.32, 'rgba(255,172,126,0.85)');
    sun.addColorStop(1, 'rgba(255,120,120,0)');
    ctx.fillStyle = sun;
    ctx.beginPath();
    ctx.arc(cx, cy + 32, 165, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#24142b';
    ctx.beginPath();
    ctx.moveTo(px, cy + 88);
    ctx.quadraticCurveTo(cx, cy + 56, px + pw, cy + 96);
    ctx.lineTo(px + pw, py + ph);
    ctx.lineTo(px, py + ph);
    ctx.fill();
    // 海面反光
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = `rgba(255,222,175,${0.48 - i * 0.05})`;
      ctx.fillRect(cx - 75 + i * 8, cy + 106 + i * 16, 150 - i * 16, 4);
    }
  } else if (preset === 'ferris') {
    // 摩天轮
    const r = 138;
    const fy = cy - 10;
    const glow = ctx.createRadialGradient(cx, fy, 0, cx, fy, 195);
    glow.addColorStop(0, 'rgba(255,208,162,0.4)');
    glow.addColorStop(1, 'rgba(130,100,200,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = 'rgba(255,236,196,0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, fy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, fy, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const gx = cx + Math.cos(a) * r;
      const gy = fy + Math.sin(a) * r;
      ctx.beginPath();
      ctx.moveTo(cx, fy);
      ctx.lineTo(gx, gy);
      ctx.strokeStyle = 'rgba(255,236,196,0.32)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = i % 2 === 0 ? '#ffd88a' : '#ff9eb8';
      ctx.beginPath();
      ctx.arc(gx, gy, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#ffd88a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx - 88, py + ph);
    ctx.lineTo(cx, fy);
    ctx.lineTo(cx + 88, py + ph);
    ctx.stroke();
  } else if (preset === 'lantern') {
    for (let i = 0; i < 5; i++) {
      const lx = px + 95 + i * 94;
      const ly = cy - 75 + (i % 2) * 34;
      const lg = ctx.createRadialGradient(lx, ly, 0, lx, ly, 92);
      lg.addColorStop(0, 'rgba(255,238,186,0.92)');
      lg.addColorStop(0.32, 'rgba(255,168,86,0.45)');
      lg.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, ly, 92, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff3cf';
      ctx.beginPath();
      ctx.arc(lx, ly, 16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,214,158,0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px, cy - 90);
    ctx.quadraticCurveTo(cx, cy - 28, px + pw, cy - 88);
    ctx.stroke();
  } else if (preset === 'sea') {
    // 夏夜海风：银月倒影 + 温柔潮汐波光
    const moon = ctx.createRadialGradient(cx, cy - 82, 0, cx, cy - 82, 130);
    moon.addColorStop(0, 'rgba(255,252,235,0.98)');
    moon.addColorStop(0.28, 'rgba(182,222,255,0.45)');
    moon.addColorStop(1, 'rgba(70,130,200,0)');
    ctx.fillStyle = moon;
    ctx.beginPath();
    ctx.arc(cx, cy - 82, 130, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff9e6';
    ctx.beginPath();
    ctx.arc(cx, cy - 82, 34, 0, Math.PI * 2);
    ctx.fill();
    // 深蓝海面
    ctx.fillStyle = '#091b36';
    ctx.fillRect(px, cy + 40, pw, ph - (cy + 40 - py));
    // 月光水波
    for (let i = 0; i < 11; i++) {
      const rw = 128 - i * 8;
      ctx.fillStyle = `rgba(218,240,255,${0.55 - i * 0.04})`;
      ctx.fillRect(cx - rw / 2 + Math.sin(i * 1.7) * 14, cy + 54 + i * 16, rw, 3.5);
    }
  } else if (preset === 'flower') {
    // 巷口花店：暖光花束与柔粉玫瑰剪影
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 210);
    glow.addColorStop(0, 'rgba(255,222,190,0.68)');
    glow.addColorStop(0.55, 'rgba(240,140,175,0.22)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(px, py, pw, ph);
    // 牛皮纸花束包装
    ctx.fillStyle = '#cfa078';
    ctx.beginPath();
    ctx.moveTo(cx, cy + 165);
    ctx.lineTo(cx - 110, cy - 10);
    ctx.lineTo(cx + 110, cy - 10);
    ctx.closePath();
    ctx.fill();
    // 几朵粉/香槟玫瑰花球
    const blooms = [
      [cx - 48, cy - 26, 36, '#ff9cb8'],
      [cx + 46, cy - 20, 34, '#ffc5a1'],
      [cx, cy - 52, 42, '#ffb4cb'],
      [cx - 18, cy - 4, 30, '#ffe3be'],
      [cx + 24, cy + 2, 28, '#f78cab'],
    ];
    blooms.forEach(([bx, by, br, bc]) => {
      ctx.fillStyle = bc;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,248,242,0.45)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(bx, by, br * 0.55, 0.3, Math.PI * 1.6);
      ctx.stroke();
    });
    // 丝带蝴蝶结
    ctx.fillStyle = '#fff0dc';
    ctx.fillRect(cx - 32, cy + 88, 64, 12);
  } else if (preset === 'book') {
    // 午后书屋：斜阳窗格 + 翻开的温暖书页
    ctx.fillStyle = 'rgba(255,224,162,0.16)';
    ctx.beginPath();
    ctx.moveTo(px + 60, py);
    ctx.lineTo(px + 290, py);
    ctx.lineTo(px + pw, py + ph);
    ctx.lineTo(px + 180, py + ph);
    ctx.closePath();
    ctx.fill();
    // 木桌
    ctx.fillStyle = '#3b2116';
    ctx.fillRect(px, cy + 92, pw, ph - (cy + 92 - py));
    // 翻开的书本
    ctx.fillStyle = '#f7ebd6';
    ctx.beginPath();
    ctx.moveTo(cx, cy + 102);
    ctx.quadraticCurveTo(cx - 80, cy + 52, cx - 155, cy + 82);
    ctx.lineTo(cx - 140, cy + 126);
    ctx.quadraticCurveTo(cx - 70, cy + 100, cx, cy + 128);
    ctx.quadraticCurveTo(cx + 70, cy + 100, cx + 140, cy + 126);
    ctx.lineTo(cx + 155, cy + 82);
    ctx.quadraticCurveTo(cx + 80, cy + 52, cx, cy + 102);
    ctx.fill();
    // 书页上方悬浮暖光尘埃
    for (let i = 0; i < 20; i++) {
      ctx.fillStyle = `rgba(255,232,175,${0.3 + (i % 4) * 0.14})`;
      ctx.beginPath();
      ctx.arc(cx - 120 + ((i * 53) % 240), cy - 90 + ((i * 37) % 160), 2 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (preset === 'eve') {
    // 平安夜约定：星光小圣诞树 + 粉金散景光斑
    for (let i = 0; i < 16; i++) {
      const bx = px + hash(i * 5 + 3) * pw;
      const by = py + hash(i * 5 + 7) * ph;
      const br = 16 + hash(i * 7) * 32;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,212,138,0.14)' : 'rgba(255,154,186,0.14)';
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    const tg = ctx.createRadialGradient(cx, cy - 10, 0, cx, cy - 10, 185);
    tg.addColorStop(0, 'rgba(255,222,155,0.62)');
    tg.addColorStop(1, 'rgba(255,140,170,0)');
    ctx.fillStyle = tg;
    ctx.fillRect(px, py, pw, ph);
    // 发光线框小圣诞树
    ctx.strokeStyle = '#ffe6aa';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 125);
    ctx.lineTo(cx - 64, cy - 35);
    ctx.lineTo(cx + 64, cy - 35);
    ctx.closePath();
    ctx.moveTo(cx, cy - 72);
    ctx.lineTo(cx - 88, cy + 32);
    ctx.lineTo(cx + 88, cy + 32);
    ctx.closePath();
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx - 112, cy + 106);
    ctx.lineTo(cx + 112, cy + 106);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = '#fff5cc';
    ctx.beginPath();
    ctx.arc(cx, cy - 134, 13, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // 星空与弯月
    const mg = ctx.createRadialGradient(cx, cy - 50, 0, cx, cy - 50, 170);
    mg.addColorStop(0, 'rgba(255,232,190,0.46)');
    mg.addColorStop(1, 'rgba(120,120,210,0)');
    ctx.fillStyle = mg;
    ctx.fillRect(px, py, pw, ph);
    ctx.fillStyle = '#fff2c9';
    ctx.beginPath();
    ctx.arc(cx, cy - 50, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal[1];
    ctx.beginPath();
    ctx.arc(cx + 22, cy - 64, 50, 0, Math.PI * 2);
    ctx.fill();
    // 远山剪影
    ctx.fillStyle = '#090e1f';
    ctx.beginPath();
    ctx.moveTo(px, py + ph);
    ctx.lineTo(px, cy + 92);
    ctx.lineTo(cx - 120, cy + 32);
    ctx.lineTo(cx - 10, cy + 88);
    ctx.lineTo(cx + 125, cy + 12);
    ctx.lineTo(px + pw, cy + 94);
    ctx.lineTo(px + pw, py + ph);
    ctx.fill();
  }

  ctx.restore();

  // 相纸下方手写感标题与日期
  ctx.fillStyle = '#2b201b';
  ctx.font = '600 32px "Microsoft YaHei", "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title || '冬日记忆', w / 2, 650);

  ctx.fillStyle = '#9c7868';
  ctx.font = '400 22px "Georgia", serif';
  ctx.fillText(date || '2026.12.25', w / 2, 698);

  return c.toDataURL('image/png');
}
