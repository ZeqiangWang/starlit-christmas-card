/**
 * 浪漫加法混合烟花层（独立 2D Canvas 叠加在 3D 场景上）：
 * - 树从散开态重新合拢时绽放金粉柳枝烟花；
 * - 比心解锁隐藏语音时绽放浪漫心形烟花礼炮！
 */
import { THEMES } from './config.js';

export class FireworksOverlay {
  constructor(canvas, themeId = 'roseGold') {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.theme = THEMES[themeId] || THEMES.roseGold;
    this.width = 0;
    this.height = 0;
    this.scale = 1;
    this.particles = [];
    this.smokes = [];
    this.pendingTimers = [];
    this.glowCanvas = this.makeGlow(128);
    this.resize();
  }

  /** 切换离开照片态或进入默认树/星河态时，立即清理全部残留爱心/烟花粒子与定时器 */
  clearAll() {
    this.pendingTimers.forEach((id) => clearTimeout(id));
    this.pendingTimers = [];
    this.particles = [];
    if (this.ctx) {
      this.ctx.clearRect(0, 0, this.width, this.height);
    }
  }

  setTheme(themeId) {
    this.theme = THEMES[themeId] || THEMES.roseGold;
  }

  makeGlow(size) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.16, 'rgba(255,248,232,0.82)');
    g.addColorStop(0.42, 'rgba(255,234,204,0.22)');
    g.addColorStop(1, 'rgba(255,220,200,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return c;
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = this.canvas?.clientWidth || window.innerWidth;
    this.height = this.canvas?.clientHeight || window.innerHeight;
    this.canvas.width = Math.max(1, Math.round(this.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(this.height * this.dpr));
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.scale = Math.min(this.width, this.height) / 900;
  }

  spawnWillow(x, y, count = 68) {
    const colors = this.theme.fireworks;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = (3.5 + Math.random() * 14) * this.scale;
      const color = colors[Math.floor(Math.random() * colors.length)];
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        life: 110 + Math.random() * 75,
        maxLife: 185,
        friction: 0.945,
        gravity: 0.065 * this.scale,
        width: (1.8 + Math.random() * 1.4) * this.scale,
        color,
        trail: [],
      });
    }
  }

  /**
   * ✌️ 比耶切图专属：轻盈精致的爱心开场动画（约 0.85~0.95 秒柔和凝聚绽放后自然消散，无残留杂乱礼炮）
   * 仅在成功触发切换照片的开头调用，其余状态严格禁止出现！
   */
  spawnHeartIntro() {
    this.clearAll();
    const cx = this.width / 2;
    const cy = this.height * 0.45;
    const s = Math.min(this.width, this.height) * 0.0115;
    const colors = [
      { r: 255, g: 138, b: 184 },
      { r: 255, g: 204, b: 222 },
      { r: 255, g: 228, b: 172 },
    ];
    const total = 68;
    for (let i = 0; i < total; i++) {
      const t = (i / total) * Math.PI * 2;
      const hx = 16 * Math.pow(Math.sin(t), 3);
      const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      const color = colors[i % colors.length];
      this.particles.push({
        x: cx + hx * s * 0.45,
        y: cy + hy * s * 0.45,
        vx: hx * s * 0.24,
        vy: hy * s * 0.24,
        life: 48 + Math.random() * 10, // ~0.85-0.95s at 60fps
        maxLife: 58,
        friction: 0.935,
        gravity: 0.008 * this.scale,
        width: 2.2 * this.scale,
        color,
        trail: [],
      });
    }
  }

  /** 兼容旧名，直接代理到轻盈 0.9s 爱心开场动画 */
  spawnHeartBurst() {
    this.spawnHeartIntro();
  }

  triggerCelebration() {
    const cx = this.width / 2;
    const positions = [
      [cx - this.width * 0.24, this.height * 0.26],
      [cx, this.height * 0.2],
      [cx + this.width * 0.24, this.height * 0.26],
    ];
    positions.forEach(([x, y], i) => {
      setTimeout(() => this.spawnWillow(x, y, 56), i * 240);
    });
  }

  /** 切换或聚焦回忆照片时的轻柔暖金光尘过渡特效 */
  spawnPhotoSparkle() {
    const cx = this.width * 0.5;
    const cy = this.height * 0.46;
    const colors = [
      { r: 255, g: 234, b: 178 },
      { r: 255, g: 248, b: 228 },
      { r: 255, g: 196, b: 158 },
    ];
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const spd = (2.2 + Math.random() * 5.2) * this.scale;
      this.particles.push({
        x: cx + Math.cos(ang) * 42 * this.scale,
        y: cy + Math.sin(ang) * 52 * this.scale,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 0.5 * this.scale,
        life: 36 + Math.random() * 24,
        maxLife: 60,
        friction: 0.93,
        gravity: 0.018 * this.scale,
        width: (1.5 + Math.random() * 1.4) * this.scale,
        color: colors[i % colors.length],
        trail: [],
      });
    }
  }

  updateAndDraw(dt = 1 / 60) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);
    if (!this.particles.length) return;

    // 帧率无关步长：60Hz 时 step≈1.0，120Hz 高刷屏 step≈0.5，物理速度完全一致
    const step = Math.min(Math.max(dt, 0.001), 0.05) * 60;

    ctx.globalCompositeOperation = 'lighter';
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.trail.push({ x: p.x, y: p.y });
      if (p.trail.length > 14) p.trail.shift();

      const damp = Math.pow(p.friction, step);
      p.vx *= damp;
      p.vy *= damp;
      p.vy += p.gravity * step;
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.life -= step;

      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      const progress = p.life / p.maxLife;
      const alpha = Math.min(1, progress * 2.2) * 0.88;
      if (p.trail.length > 1) {
        ctx.beginPath();
        ctx.moveTo(p.trail[0].x, p.trail[0].y);
        for (let k = 1; k < p.trail.length; k++) ctx.lineTo(p.trail[k].x, p.trail[k].y);
        ctx.lineTo(p.x, p.y);
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(0.6, p.width * alpha);
        ctx.strokeStyle = `rgba(${p.color.r},${p.color.g},${p.color.b},${alpha})`;
        ctx.stroke();
      }
      const gs = p.width * 3.0;
      ctx.drawImage(this.glowCanvas, p.x - gs / 2, p.y - gs / 2, gs, gs);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}
