/**
 * 1080×1440 高清「复古火漆信件邀请图」纯前端 Canvas 生成器（含高对比度可秒扫二维码）：
 * - 严格同步 4 套圣诞主题配色（红金壁炉 / 静谧松林 / 午夜极光 / 初雪玫瑰）
 * - 3:4 竖版实体圣诞邀请函排版：顶部节日抬头 + 立体棉纸信封与有机火漆印章 + 暖心引言 + 底部高对比度扫码区
 * - 二维码严格使用容错等级 L（低密度）、关闭抗锯齿整数像素对齐、纯黑码点 + 纯白 Quiet Zone 安全边，
 *   尺寸 ≥ 288×288px，即使满载 12 张照片链接也能微信长按 / 手机相机 1 秒精准扫出！
 */
import { resolveThemeId } from '../../js/config.js';

const POSTER_W = 1080;
const POSTER_H = 1440;

const POSTER_THEMES = {
  classicRed: {
    bgTop: '#1a060d',
    bgMid: '#310e19',
    bgBot: '#110409',
    bokeh1: 'rgba(255, 198, 126, 0.16)',
    bokeh2: 'rgba(226, 78, 102, 0.14)',
    foil: '#ebd08c',
    foilSoft: 'rgba(235, 208, 140, 0.42)',
    foilLine: 'rgba(235, 208, 140, 0.65)',
    envBodyTop: '#7a1728',
    envBodyBot: '#4d0c18',
    envFlapTop: '#8e1c30',
    envFlapBot: '#61101f',
    envInnerShadow: 'rgba(20, 3, 8, 0.45)',
    waxBase: '#a81e30',
    waxDark: '#5b0c18',
    waxHighlight: '#e86878',
    waxGold: '#f4d996',
    emblem: 'tree',
    textMain: '#fff7ea',
    textSoft: 'rgba(255, 238, 214, 0.84)',
    textMuted: 'rgba(244, 218, 184, 0.64)',
    qrPanelBg: 'rgba(22, 7, 13, 0.72)',
    qrDecor: {
      style: 'fireside',
      pine: '#d4af37',
      pineDark: '#947420',
      berry: '#c82838',
      berryHi: '#ff8a96',
      accent: '#f5dc99',
      borderOuter: '#d4af37',
      borderInner: 'rgba(139, 30, 36, 0.85)',
    },
  },
  emeraldGold: {
    bgTop: '#041213',
    bgMid: '#0c2824',
    bgBot: '#030b0c',
    bokeh1: 'rgba(255, 224, 142, 0.15)',
    bokeh2: 'rgba(84, 196, 158, 0.14)',
    foil: '#edd492',
    foilSoft: 'rgba(237, 212, 146, 0.42)',
    foilLine: 'rgba(237, 212, 146, 0.65)',
    envBodyTop: '#144c3a',
    envBodyBot: '#0a2e23',
    envFlapTop: '#1a5f49',
    envFlapBot: '#0f3c2d',
    envInnerShadow: 'rgba(3, 18, 14, 0.48)',
    waxBase: '#c69a47',
    waxDark: '#7a591e',
    waxHighlight: '#f5dc9c',
    waxGold: '#fff3cf',
    emblem: 'snowflake',
    textMain: '#f8fbf6',
    textSoft: 'rgba(234, 248, 238, 0.84)',
    textMuted: 'rgba(218, 236, 220, 0.64)',
    qrPanelBg: 'rgba(5, 22, 19, 0.74)',
    qrDecor: {
      style: 'holly',
      pine: '#2c7d5c',
      pineDark: '#164d38',
      berry: '#e5be67',
      berryHi: '#fff0c2',
      accent: '#edd492',
      borderOuter: '#e5c678',
      borderInner: 'rgba(32, 110, 82, 0.88)',
    },
  },
  midnightSilver: {
    bgTop: '#050b1c',
    bgMid: '#102042',
    bgBot: '#040814',
    bokeh1: 'rgba(138, 198, 255, 0.17)',
    bokeh2: 'rgba(162, 134, 255, 0.14)',
    foil: '#d4e6ff',
    foilSoft: 'rgba(212, 230, 255, 0.42)',
    foilLine: 'rgba(212, 230, 255, 0.66)',
    envBodyTop: '#1b3466',
    envBodyBot: '#0e1f42',
    envFlapTop: '#24427d',
    envFlapBot: '#142a57',
    envInnerShadow: 'rgba(4, 10, 28, 0.50)',
    waxBase: '#6389c2',
    waxDark: '#2f4978',
    waxHighlight: '#bcd8ff',
    waxGold: '#f2f7ff',
    emblem: 'star',
    textMain: '#f5f9ff',
    textSoft: 'rgba(224, 238, 255, 0.85)',
    textMuted: 'rgba(196, 218, 248, 0.64)',
    qrPanelBg: 'rgba(8, 16, 36, 0.76)',
    qrDecor: {
      style: 'aurora',
      pine: '#9cc6f8',
      pineDark: '#4f78b8',
      berry: '#e8f3ff',
      berryHi: '#ffffff',
      accent: '#f0d894',
      borderOuter: '#b8d7ff',
      borderInner: 'rgba(78, 122, 192, 0.88)',
    },
  },
  roseGoldSnow: {
    bgTop: '#1e0b15',
    bgMid: '#391829',
    bgBot: '#14060d',
    bokeh1: 'rgba(255, 206, 182, 0.17)',
    bokeh2: 'rgba(244, 152, 186, 0.15)',
    foil: '#f5cfb0',
    foilSoft: 'rgba(245, 207, 176, 0.44)',
    foilLine: 'rgba(245, 207, 176, 0.68)',
    envBodyTop: '#8e4560',
    envBodyBot: '#5d273c',
    envFlapTop: '#a35170',
    envFlapBot: '#71324a',
    envInnerShadow: 'rgba(34, 10, 20, 0.44)',
    waxBase: '#cf8394',
    waxDark: '#874454',
    waxHighlight: '#ffd2dc',
    waxGold: '#fff1e4',
    emblem: 'heart',
    textMain: '#fff8f4',
    textSoft: 'rgba(255, 236, 238, 0.85)',
    textMuted: 'rgba(246, 214, 218, 0.66)',
    qrPanelBg: 'rgba(32, 12, 22, 0.74)',
    qrDecor: {
      style: 'starlight',
      pine: '#eab89a',
      pineDark: '#a56876',
      berry: '#f4a2b8',
      berryHi: '#ffe4ec',
      accent: '#f8dcb4',
      borderOuter: '#f2c8a6',
      borderInner: 'rgba(166, 86, 114, 0.85)',
    },
  },
};

function getPosterCopy(lang) {
  if (lang === 'zh') {
    return {
      kicker: '一封来自冬日的火漆来信',
      defaultPostmark: '2026 圣诞限定 · 星光寄达',
      toPrefix: (name) => (name ? `致 ${name}：` : '致特别的你：'),
      teaser1: '我为你封存了一份专属的圣诞魔法，',
      teaser2: '亲手拆开火漆，看看藏在信里的冬日惊喜吧。',
      fromPrefix: (name) => (name ? `—— ${name}` : ''),
      qrTitle: '微信长按识别二维码',
      qrSub: '亲手拆开这封圣诞火漆来信 ✨',
      qrHint: '支持 3D 圣诞树 · 手势星河 · 回忆相册',
      serifFont: '"Songti SC", "STSong", "Noto Serif SC", "SimSun", Georgia, serif',
      sansFont: '"PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
    };
  }
  if (lang === 'fr') {
    return {
      kicker: 'UNE LETTRE DE NOËL SCELLÉE À LA CIRE',
      defaultPostmark: 'DÉCEMBRE 2026 · MAGIE D’HIVER',
      toPrefix: (name) => (name ? `Pour ${name}` : 'Pour quelqu’un de spécial'),
      teaser1: 'J’ai scellé un peu de magie de Noël rien que pour toi.',
      teaser2: 'Brise le sceau de cire pour révéler ta surprise 3D.',
      fromPrefix: (name) => (name ? `— De ${name}` : ''),
      qrTitle: 'Scanner ou Appui Long',
      qrSub: 'Brise le sceau et révèle la magie de Noël ✨',
      qrHint: 'Arbre 3D · Gestes magiques · Souvenirs',
      serifFont: '"Playfair Display", Georgia, "Times New Roman", serif',
      sansFont: '"Inter", system-ui, -apple-system, sans-serif',
    };
  }
  if (lang === 'es') {
    return {
      kicker: 'UNA CARTA NAVIDEÑA CON SELLO DE LACRE',
      defaultPostmark: 'DICIEMBRE 2026 · MAGIA INVERNAL',
      toPrefix: (name) => (name ? `Para ${name}` : 'Para alguien especial'),
      teaser1: 'He sellado un poco de magia navideña solo para ti.',
      teaser2: 'Rompe el sello de lacre para descubrir tu sorpresa 3D.',
      fromPrefix: (name) => (name ? `— De ${name}` : ''),
      qrTitle: 'Escanea o Mantén Pulsado',
      qrSub: 'Rompe el sello y abre tu sorpresa navideña ✨',
      qrHint: 'Árbol 3D · Gestos mágicos · Recuerdos',
      serifFont: '"Playfair Display", Georgia, "Times New Roman", serif',
      sansFont: '"Inter", system-ui, -apple-system, sans-serif',
    };
  }
  return {
    kicker: 'A WAX-SEALED CHRISTMAS LETTER',
    defaultPostmark: 'DECEMBER 2026 · SPECIAL DELIVERY',
    toPrefix: (name) => (name ? `To ${name}` : 'For Someone Special'),
    teaser1: 'I sealed a little Christmas magic just for you.',
    teaser2: 'Break the wax seal to unlock your cozy 3D holiday surprise.',
    fromPrefix: (name) => (name ? `— From ${name}` : ''),
    qrTitle: 'Scan or Long-Press to Open',
    qrSub: 'Break the wax seal & unlock your holiday magic ✨',
    qrHint: '3D Starlit Tree · Hand Gestures · Memories',
    serifFont: '"Playfair Display", Georgia, "Times New Roman", serif',
    sansFont: '"Inter", system-ui, -apple-system, sans-serif',
  };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawSparkStar(ctx, cx, cy, r, color, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx, cy, cx + r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy + r);
  ctx.quadraticCurveTo(cx, cy, cx - r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy - r);
  ctx.fill();
  ctx.restore();
}

function drawCornerFlourish(ctx, x, y, sx, sy, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx, sy);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, 34);
  ctx.lineTo(0, 0);
  ctx.lineTo(34, 0);
  ctx.stroke();

  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(9, 26);
  ctx.quadraticCurveTo(9, 9, 26, 9);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(14, 14, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 绘制立体手工折痕信封 + 有机融化感火漆印章（随主题自动切换 4 种浮雕徽章） */
function drawLuxuryEnvelope(ctx, cx, cy, w, h, pal) {
  const left = cx - w / 2;
  const top = cy - h / 2;

  ctx.save();
  // 柔和外投影
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 22;
  drawRoundedRect(ctx, left, top, w, h, 20);
  const bodyGrad = ctx.createLinearGradient(left, top, left + w, top + h);
  bodyGrad.addColorStop(0, pal.envBodyTop);
  bodyGrad.addColorStop(1, pal.envBodyBot);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.restore();

  // 裁切信封内部折痕与纹理
  ctx.save();
  drawRoundedRect(ctx, left, top, w, h, 20);
  ctx.clip();

  // 极细腻棉纸纹理斜纹
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
  ctx.lineWidth = 1;
  for (let i = -h; i < w + h; i += 14) {
    ctx.beginPath();
    ctx.moveTo(left + i, top);
    ctx.lineTo(left + i - h * 0.45, top + h);
    ctx.stroke();
  }

  // 左/右口袋折叠三角形阴影
  ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(cx, cy + 28);
  ctx.lineTo(left, top + h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.beginPath();
  ctx.moveTo(left + w, top);
  ctx.lineTo(cx, cy + 28);
  ctx.lineTo(left + w, top + h);
  ctx.closePath();
  ctx.fill();

  // 底部口袋折痕
  ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
  ctx.beginPath();
  ctx.moveTo(left, top + h);
  ctx.lineTo(cx, cy - 8);
  ctx.lineTo(left + w, top + h);
  ctx.closePath();
  ctx.fill();

  // 信封折痕细金线
  ctx.strokeStyle = pal.foilSoft;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(left + 12, top + h - 8);
  ctx.lineTo(cx, cy - 6);
  ctx.lineTo(left + w - 12, top + h - 8);
  ctx.stroke();

  // 顶部倒三角封盖（带真实立体投影）
  ctx.save();
  ctx.shadowColor = pal.envInnerShadow;
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  const flapGrad = ctx.createLinearGradient(cx, top, cx, cy + 36);
  flapGrad.addColorStop(0, pal.envFlapTop);
  flapGrad.addColorStop(1, pal.envFlapBot);
  ctx.fillStyle = flapGrad;
  ctx.beginPath();
  ctx.moveTo(left - 6, top - 4);
  ctx.lineTo(left + w + 6, top - 4);
  ctx.lineTo(cx + 18, cy + 24);
  ctx.quadraticCurveTo(cx, cy + 38, cx - 18, cy + 24);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 封盖边缘细烫金滚边
  ctx.strokeStyle = pal.foilLine;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left + 10, top + 6);
  ctx.lineTo(cx - 16, cy + 22);
  ctx.quadraticCurveTo(cx, cy + 34, cx + 16, cy + 22);
  ctx.lineTo(left + w - 10, top + 6);
  ctx.stroke();

  // 信封内框细烫金压纹线
  drawRoundedRect(ctx, left + 16, top + 16, w - 32, h - 32, 12);
  ctx.strokeStyle = pal.foilSoft;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();

  // ── 立体有机火漆印章（自然融化不规则边缘 + 径向光泽 + 浮雕徽章） ──
  const sealX = cx;
  const sealY = cy + 26;
  const sealR = 66;

  // 火漆外微光呼吸光晕
  const glow = ctx.createRadialGradient(sealX, sealY, sealR * 0.4, sealX, sealY, sealR * 1.9);
  glow.addColorStop(0, pal.foilSoft);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(sealX, sealY, sealR * 1.9, 0, Math.PI * 2);
  ctx.fill();

  // 不规则有机融化边缘
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.56)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 10;
  ctx.beginPath();
  const pts = 36;
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const wobble =
      1 +
      0.048 * Math.sin(a * 5 + 0.6) +
      0.032 * Math.cos(a * 7 - 0.8) +
      0.018 * Math.sin(a * 11 + 1.4);
    const r = sealR * wobble;
    const px = sealX + Math.cos(a) * r;
    const py = sealY + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  const waxGrad = ctx.createRadialGradient(sealX - 20, sealY - 22, 8, sealX, sealY, sealR * 1.12);
  waxGrad.addColorStop(0, pal.waxHighlight);
  waxGrad.addColorStop(0.45, pal.waxBase);
  waxGrad.addColorStop(1, pal.waxDark);
  ctx.fillStyle = waxGrad;
  ctx.fill();
  ctx.restore();

  // 火漆内凹金属浮雕环
  ctx.save();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(sealX, sealY, sealR * 0.72, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = pal.waxGold;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(sealX, sealY, sealR * 0.69, 0, Math.PI * 2);
  ctx.stroke();

  // 中央浮雕主题徽章（圣诞树 / 雪花 / 星芒 / 爱心）
  ctx.translate(sealX, sealY);
  ctx.fillStyle = pal.waxGold;
  ctx.strokeStyle = pal.waxGold;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (pal.emblem === 'snowflake') {
    ctx.lineWidth = 3.2;
    for (let k = 0; k < 6; k++) {
      ctx.save();
      ctx.rotate((k * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.lineTo(0, 24);
      ctx.moveTo(-7, -15);
      ctx.lineTo(0, -9);
      ctx.lineTo(7, -15);
      ctx.stroke();
      ctx.restore();
    }
  } else if (pal.emblem === 'star') {
    drawSparkStar(ctx, 0, 0, 28, pal.waxGold, 0.98);
    ctx.rotate(Math.PI / 4);
    drawSparkStar(ctx, 0, 0, 15, pal.waxGold, 0.72);
  } else if (pal.emblem === 'heart') {
    ctx.beginPath();
    ctx.moveTo(0, 22);
    ctx.bezierCurveTo(28, 4, 28, -22, 0, -8);
    ctx.bezierCurveTo(-28, -22, -28, 4, 0, 22);
    ctx.fill();
  } else {
    // Christmas tree emblem
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(-14, -6);
    ctx.lineTo(-7, -6);
    ctx.lineTo(-19, 10);
    ctx.lineTo(-10, 10);
    ctx.lineTo(-22, 22);
    ctx.lineTo(22, 22);
    ctx.lineTo(10, 10);
    ctx.lineTo(19, 10);
    ctx.lineTo(7, -6);
    ctx.lineTo(14, -6);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-4, 21, 8, 7);
  }
  ctx.restore();
}

/**
 * 将长 URL 渲染到独立的温润象牙白 (#FBF8F1) + 纯黑无抗锯齿离屏 Canvas
 * - 容错等级 L（低密度，确保长链接微信长按 / 相机秒扫）
 * - 收窄多余白边至 3 格静音区，兼顾柔和视觉与高可靠识别
 */
function buildCrispQrCanvas(url, targetPx = 264) {
  const qrFactory = globalThis.qrcode;
  if (typeof qrFactory !== 'function') {
    throw new Error('QR library not loaded (vendor/qrcode.js)');
  }
  if (qrFactory.stringToBytesFuncs?.UTF8) {
    qrFactory.stringToBytes = qrFactory.stringToBytesFuncs.UTF8;
  }
  const qr = qrFactory(0, 'L');
  qr.addData(String(url || ''), 'Byte');
  qr.make();

  const modules = qr.getModuleCount();
  const quiet = 3; // 紧凑 3 格扫码静音区（消除厚重纯白块，同时保证微信/手机相机秒扫）
  const totalCells = modules + quiet * 2;
  const cellPx = Math.max(2, Math.floor(targetPx / totalCells));
  const actualSize = totalCells * cellPx;

  const qrCanvas = document.createElement('canvas');
  qrCanvas.width = actualSize;
  qrCanvas.height = actualSize;
  const qctx = qrCanvas.getContext('2d');
  qctx.imageSmoothingEnabled = false;

  // 温润象牙白底色（#FBF8F1），柔和高级且保持 19:1 超高扫码对比度
  qctx.fillStyle = '#FBF8F1';
  qctx.fillRect(0, 0, actualSize, actualSize);

  // 深墨黑锐利像素点（整数像素坐标，绝不模糊）
  qctx.fillStyle = '#111014';
  for (let r = 0; r < modules; r++) {
    for (let c = 0; c < modules; c++) {
      if (qr.isDark(r, c)) {
        qctx.fillRect((c + quiet) * cellPx, (r + quiet) * cellPx, cellPx, cellPx);
      }
    }
  }
  return { canvas: qrCanvas, modules, size: actualSize };
}

/** 矢量绘制圣诞松枝/冬青叶、浆果、雪花与星轨（严格绘于二维码边框外侧，绝不遮挡定位角标） */
function drawPineSprig(ctx, x, y, angle, len, colMain, colDark) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.lineCap = 'round';
  ctx.strokeStyle = colDark;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.5, -4, len, 0);
  ctx.stroke();

  const steps = Math.max(5, Math.floor(len / 7));
  for (let i = 1; i <= steps; i++) {
    const t = i / (steps + 1);
    const sx = t * len;
    const needle = 7 + (1 - Math.abs(t - 0.5) * 1.4) * 5;
    ctx.strokeStyle = i % 2 === 0 ? colMain : colDark;
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    ctx.moveTo(sx, -1);
    ctx.lineTo(sx - 4, -needle);
    ctx.moveTo(sx, 1);
    ctx.lineTo(sx - 4, needle);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHollyLeaf(ctx, x, y, angle, scale, fillCol, veinCol) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.fillStyle = fillCol;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(8, -10, 17, -6);
  ctx.quadraticCurveTo(22, -12, 30, 0);
  ctx.quadraticCurveTo(22, 12, 17, 6);
  ctx.quadraticCurveTo(8, 10, 0, 0);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = veinCol;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(2, 0);
  ctx.lineTo(26, 0);
  ctx.stroke();
  ctx.restore();
}

function drawBerryCluster(ctx, x, y, col, hiCol) {
  const offsets = [
    [0, 0, 4.4],
    [6.5, -3.5, 3.8],
    [-5.5, 4.2, 3.6],
  ];
  for (const [dx, dy, r] of offsets) {
    ctx.save();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hiCol;
    ctx.beginPath();
    ctx.arc(x + dx - r * 0.3, y + dy - r * 0.3, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawMiniSnowflake(ctx, cx, cy, r, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -r);
    ctx.moveTo(-r * 0.28, -r * 0.62);
    ctx.lineTo(0, -r * 0.42);
    ctx.lineTo(r * 0.28, -r * 0.62);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawThemedQrFrameDecor(ctx, x, y, size, pal) {
  const d = pal.qrDecor || POSTER_THEMES.classicRed.qrDecor;

  // 双层主题色精细圆角边框（紧贴象牙白二维码外缘）
  ctx.save();
  drawRoundedRect(ctx, x - 5, y - 5, size + 10, size + 10, 17);
  ctx.strokeStyle = d.borderOuter;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  drawRoundedRect(ctx, x - 1, y - 1, size + 2, size + 2, 14);
  ctx.strokeStyle = d.borderInner;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.restore();

  // 四角外侧 & 边缘动态主题圣诞矢量装饰（严格不越界进入二维码内部）
  const corners = [
    [x - 4, y - 4, 0],
    [x + size + 4, y - 4, Math.PI / 2],
    [x + size + 4, y + size + 4, Math.PI],
    [x - 4, y + size + 4, -Math.PI / 2],
  ];

  if (d.style === 'fireside') {
    // 酒红壁炉：鎏金松枝 + 火漆红浆果 + 烫金星芒
    drawPineSprig(ctx, x + 2, y - 7, -0.08, 56, d.pine, d.pineDark);
    drawPineSprig(ctx, x - 7, y + 6, Math.PI / 2 + 0.08, 52, d.pine, d.pineDark);
    drawBerryCluster(ctx, x - 4, y - 4, d.berry, d.berryHi);

    drawPineSprig(ctx, x + size - 2, y + size + 7, Math.PI - 0.08, 56, d.pine, d.pineDark);
    drawPineSprig(ctx, x + size + 7, y + size - 6, -Math.PI / 2 + 0.08, 52, d.pine, d.pineDark);
    drawBerryCluster(ctx, x + size + 4, y + size + 4, d.berry, d.berryHi);

    drawSparkStar(ctx, x + size + 6, y - 7, 10, d.accent, 0.92);
    drawSparkStar(ctx, x - 7, y + size + 6, 9, d.accent, 0.88);
    drawSparkStar(ctx, x + size / 2, y - 9, 6.5, d.accent, 0.78);
  } else if (d.style === 'holly') {
    // 祖母绿松林：香槟金与冬青叶 + 暖金浆果 + 松针
    drawHollyLeaf(ctx, x - 2, y - 5, -0.25, 0.92, d.pine, d.accent);
    drawHollyLeaf(ctx, x - 5, y - 2, 1.35, 0.86, d.pineDark, d.accent);
    drawBerryCluster(ctx, x - 4, y - 4, d.berry, d.berryHi);

    drawHollyLeaf(ctx, x + size + 2, y + size + 5, Math.PI - 0.25, 0.92, d.pine, d.accent);
    drawHollyLeaf(ctx, x + size + 5, y + size + 2, -1.78, 0.86, d.pineDark, d.accent);
    drawBerryCluster(ctx, x + size + 4, y + size + 4, d.berry, d.berryHi);

    drawPineSprig(ctx, x + size - 54, y - 7, 0.05, 50, d.accent, d.pine);
    drawSparkStar(ctx, x + size + 6, y - 6, 9.5, d.accent, 0.9);
    drawSparkStar(ctx, x - 6, y + size + 6, 9, d.accent, 0.85);
  } else if (d.style === 'aurora') {
    // 午夜冰雪蓝：冰晶银蓝雪花 + 银松针 + 四角星芒
    drawPineSprig(ctx, x + 4, y - 7, -0.05, 52, d.pine, d.pineDark);
    drawPineSprig(ctx, x + size - 4, y + size + 7, Math.PI - 0.05, 52, d.pine, d.pineDark);
    drawMiniSnowflake(ctx, x - 6, y - 6, 13, d.berry);
    drawMiniSnowflake(ctx, x + size + 6, y + size + 6, 13, d.berry);
    drawMiniSnowflake(ctx, x + size + 7, y - 5, 9, d.pine);
    drawSparkStar(ctx, x - 7, y + size + 6, 10, d.accent, 0.95);
    drawSparkStar(ctx, x + size / 2, y - 9, 7, d.berry, 0.85);
  } else {
    // 浪漫初雪玫瑰 / 星河：流光星轨 + 玫瑰金浆果 + 雪花与四角星芒
    ctx.save();
    ctx.strokeStyle = d.accent;
    ctx.lineWidth = 1.4;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.arc(x - 2, y - 2, 16, Math.PI * 0.85, Math.PI * 1.95);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + size + 2, y + size + 2, 16, -Math.PI * 0.15, Math.PI * 0.95);
    ctx.stroke();
    ctx.restore();

    drawPineSprig(ctx, x + 6, y - 7, -0.06, 48, d.pine, d.pineDark);
    drawPineSprig(ctx, x + size - 6, y + size + 7, Math.PI - 0.06, 48, d.pine, d.pineDark);
    drawBerryCluster(ctx, x - 4, y - 4, d.berry, d.berryHi);
    drawMiniSnowflake(ctx, x + size + 6, y - 6, 11, d.accent);
    drawSparkStar(ctx, x + size + 5, y + size + 5, 11, d.accent, 0.95);
    drawSparkStar(ctx, x - 6, y + size + 6, 8.5, d.berryHi, 0.88);
  }

  // 四角微光金点点缀
  for (const [cx, cy] of corners) {
    drawSparkStar(ctx, cx, cy, 4.5, d.accent, 0.6);
  }
}

/** 文字自动缩放防超宽溢出 */
function drawFittedText(ctx, text, x, y, maxWidth, fontBuilder, startSize, minSize = 24) {
  let size = startSize;
  ctx.font = fontBuilder(size);
  while (size > minSize && ctx.measureText(text).width > maxWidth) {
    size -= 2;
    ctx.font = fontBuilder(size);
  }
  ctx.fillText(text, x, y, maxWidth);
}

/**
 * 生成 1080×1440px 高清复古火漆信件图片
 * 返回：{ dataUrl, blob, width, height, qrModules }
 */
export async function generateLetterPoster({
  url,
  to = '',
  from = '',
  postmark = '',
  theme = 'classicRed',
  lang = 'en',
} = {}) {
  const themeId = resolveThemeId(theme);
  const pal = POSTER_THEMES[themeId] || POSTER_THEMES.classicRed;
  const copy = getPosterCopy(lang);

  // 等待网页字体就绪（不阻塞超过 500ms）
  if (document.fonts?.ready) {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 500))]);
  }

  const canvas = document.createElement('canvas');
  canvas.width = POSTER_W;
  canvas.height = POSTER_H;
  const ctx = canvas.getContext('2d');

  // 1. 深冬奢华丝绒背景渐变
  const bg = ctx.createLinearGradient(0, 0, 0, POSTER_H);
  bg.addColorStop(0, pal.bgTop);
  bg.addColorStop(0.5, pal.bgMid);
  bg.addColorStop(1, pal.bgBot);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, POSTER_W, POSTER_H);

  // 2. 柔和壁炉/星河散景光斑
  const orbs = [
    [190, 260, 260, pal.bokeh1],
    [910, 420, 290, pal.bokeh2],
    [540, 520, 420, pal.bokeh1],
    [220, 1140, 240, pal.bokeh2],
    [880, 1220, 260, pal.bokeh1],
  ];
  for (const [ox, oy, or, col] of orbs) {
    const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, or);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(ox - or, oy - or, or * 2, or * 2);
  }

  // 3. 细腻星尘与四芒微光装饰（确定性分布）
  const hash = (n) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  };
  for (let i = 0; i < 64; i++) {
    const sx = 64 + hash(i * 2 + 1) * (POSTER_W - 128);
    const sy = 64 + hash(i * 2 + 2) * (POSTER_H - 128);
    if (i % 7 === 0) {
      drawSparkStar(ctx, sx, sy, 6 + hash(i * 3) * 8, pal.foil, 0.35 + hash(i * 5) * 0.45);
    } else {
      ctx.fillStyle = pal.foil;
      ctx.globalAlpha = 0.14 + hash(i * 4) * 0.36;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.3 + hash(i * 6) * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // 4. 双重烫金细线边框与复古角饰
  ctx.strokeStyle = pal.foilLine;
  ctx.lineWidth = 2.2;
  drawRoundedRect(ctx, 42, 42, POSTER_W - 84, POSTER_H - 84, 24);
  ctx.stroke();

  ctx.strokeStyle = pal.foilSoft;
  ctx.lineWidth = 1.2;
  drawRoundedRect(ctx, 58, 58, POSTER_W - 116, POSTER_H - 116, 16);
  ctx.stroke();

  drawCornerFlourish(ctx, 74, 74, 1, 1, pal.foil);
  drawCornerFlourish(ctx, POSTER_W - 74, 74, -1, 1, pal.foil);
  drawCornerFlourish(ctx, 74, POSTER_H - 74, 1, -1, pal.foil);
  drawCornerFlourish(ctx, POSTER_W - 74, POSTER_H - 74, -1, -1, pal.foil);

  // 5. 顶部小字节日邮戳 / 抬头
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = pal.foil;
  drawFittedText(
    ctx,
    copy.kicker,
    POSTER_W / 2,
    132,
    820,
    (sz) => `600 ${sz}px ${copy.sansFont}`,
    lang === 'zh' ? 26 : 23,
    18
  );

  // 细分隔线 + 中心四芒星
  ctx.strokeStyle = pal.foilSoft;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(260, 174);
  ctx.lineTo(510, 174);
  ctx.moveTo(570, 174);
  ctx.lineTo(820, 174);
  ctx.stroke();
  drawSparkStar(ctx, POSTER_W / 2, 174, 12, pal.foil, 0.92);

  const pmText = String(postmark || '').trim() || copy.defaultPostmark;
  ctx.fillStyle = pal.textMuted;
  drawFittedText(
    ctx,
    pmText.toUpperCase(),
    POSTER_W / 2,
    214,
    780,
    (sz) => `500 ${sz}px ${copy.sansFont}`,
    20,
    15
  );

  // 6. 视觉中心：高质感立体手工信封与有机火漆印章
  drawLuxuryEnvelope(ctx, POSTER_W / 2, 476, 756, 412, pal);

  // 7. 优雅收件人 / 暖心引言 / 寄件人署名（保留拆封惊喜感，不剧透正文）
  const cleanTo = String(to || '').trim();
  const cleanFrom = String(from || '').trim();

  ctx.fillStyle = pal.textMain;
  drawFittedText(
    ctx,
    copy.toPrefix(cleanTo),
    POSTER_W / 2,
    766,
    840,
    (sz) => `600 ${sz}px ${copy.serifFont}`,
    lang === 'zh' ? 54 : 56,
    34
  );

  ctx.fillStyle = pal.textSoft;
  drawFittedText(
    ctx,
    copy.teaser1,
    POSTER_W / 2,
    842,
    860,
    (sz) => `400 ${sz}px ${copy.sansFont}`,
    lang === 'zh' ? 30 : 27,
    21
  );
  drawFittedText(
    ctx,
    copy.teaser2,
    POSTER_W / 2,
    888,
    860,
    (sz) => `400 ${sz}px ${copy.sansFont}`,
    lang === 'zh' ? 30 : 27,
    21
  );

  const fromLine = copy.fromPrefix(cleanFrom);
  if (fromLine) {
    ctx.fillStyle = pal.foil;
    drawFittedText(
      ctx,
      fromLine,
      POSTER_W / 2,
      958,
      820,
      (sz) => `italic 500 ${sz}px ${copy.serifFont}`,
      lang === 'zh' ? 34 : 36,
      24
    );
  }

  // 8. 底部高对比度扫码拆信区（温润象牙白 #FBF8F1 + 主题圣诞矢量装饰框，严格避开定位角标）
  const panelX = 96;
  const panelY = 1020;
  const panelW = POSTER_W - 192;
  const panelH = 336;

  drawRoundedRect(ctx, panelX, panelY, panelW, panelH, 24);
  ctx.fillStyle = pal.qrPanelBg;
  ctx.fill();
  ctx.strokeStyle = pal.foilSoft;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // 生成无抗锯齿温润象牙白二维码（268px 居中，外围留出主题圣诞装饰呼吸空间）
  const qrBoxSize = 268;
  const qrResult = buildCrispQrCanvas(url, qrBoxSize);
  const qrBoxX = panelX + 34;
  const qrBoxY = panelY + Math.round((panelH - qrBoxSize) / 2);

  // 圆角温润象牙白安全底框（弱化生硬纯白块）
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.36)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 13);
  ctx.fillStyle = '#FBF8F1';
  ctx.fill();
  ctx.restore();

  const innerOffset = Math.floor((qrBoxSize - qrResult.size) / 2);
  ctx.save();
  drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 13);
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrResult.canvas, qrBoxX + innerOffset, qrBoxY + innerOffset);
  ctx.restore();

  // 在二维码外围与四角外侧绘制随主题动态切换的圣诞矢量装饰
  drawThemedQrFrameDecor(ctx, qrBoxX, qrBoxY, qrBoxSize, pal);

  // 右侧极简清晰的扫码操作引导
  const textX = qrBoxX + qrBoxSize + 40;
  const textMaxW = panelX + panelW - textX - 26;
  ctx.textAlign = 'left';

  ctx.fillStyle = pal.foil;
  drawFittedText(
    ctx,
    copy.qrTitle,
    textX,
    panelY + 104,
    textMaxW,
    (sz) => `700 ${sz}px ${copy.sansFont}`,
    lang === 'zh' ? 35 : 32,
    24
  );

  ctx.fillStyle = pal.textMain;
  drawFittedText(
    ctx,
    copy.qrSub,
    textX,
    panelY + 162,
    textMaxW,
    (sz) => `400 ${sz}px ${copy.sansFont}`,
    lang === 'zh' ? 26 : 24,
    18
  );

  // 极细分割线
  ctx.strokeStyle = pal.foilSoft;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(textX, panelY + 206);
  ctx.lineTo(textX + Math.min(260, textMaxW), panelY + 206);
  ctx.stroke();

  ctx.fillStyle = pal.textMuted;
  drawFittedText(
    ctx,
    copy.qrHint,
    textX,
    panelY + 244,
    textMaxW,
    (sz) => `400 ${sz}px ${copy.sansFont}`,
    lang === 'zh' ? 22 : 21,
    16
  );

  const blob = await new Promise((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), 'image/png');
    } catch {
      resolve(null);
    }
  });
  const dataUrl = canvas.toDataURL('image/png');

  return {
    dataUrl,
    blob,
    width: POSTER_W,
    height: POSTER_H,
    qrModules: qrResult.modules,
  };
}
