/**
 * 四套场景专属轻量化 2D 氛围特效引擎（针对移动端 iOS Safari / Android Chrome 深度节流优化）：
 * 1. classicRed     (Classic Fireside) : 暖橙壁炉虚化光斑 Bokeh 缓浮 + 细柔冬雪
 * 2. emeraldGold    (Nordic Pine)      : 缓浮金色萤火微粒 + 景深层次飘雪
 * 3. midnightSilver (Midnight Aurora)  : 流动极光柔和帷幕 + 闪烁银蓝星尘
 * 4. roseGoldSnow   (Rose Gold Snow)   : 柔和粉金微光粒子 + 漂浮星雪光点
 *
 * 仅在收件人信封/贺卡幕激活时运行；进入第三幕摄像头手势互动后自动暂停，绝不抢占 WebGL/手势算力。
 */
import { IS_MOBILE, resolveThemeId } from './config.js';

export class SceneAtmosphere {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d', { alpha: true }) : null;
    this.theme = 'classicRed';
    this.running = false;
    this.rafId = 0;
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.particles = [];
    this.orbs = [];
    this.t = 0;
    this.lastFrame = 0;

    this.handleResize = () => this.resize();
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', () => setTimeout(this.handleResize, 120));
  }

  setTheme(themeId) {
    this.theme = resolveThemeId(themeId);
    this.seed();
  }

  resize() {
    if (!this.canvas || !this.ctx) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = this.canvas.clientWidth || window.innerWidth;
    this.h = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.max(1, Math.round(this.w * this.dpr));
    this.canvas.height = Math.max(1, Math.round(this.h * this.dpr));
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (!this.particles.length) this.seed();
  }

  seed() {
    const w = this.w || window.innerWidth || 390;
    const h = this.h || window.innerHeight || 844;
    const snowCount = IS_MOBILE ? 34 : 62;
    const orbCount = IS_MOBILE ? 9 : 15;

    this.particles = [];
    for (let i = 0; i < snowCount; i++) {
      const depth = Math.random(); // 0=far, 1=near
      this.particles.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 1.0 + depth * (this.theme === 'emeraldGold' ? 3.2 : 2.3),
        vy: 12 + depth * 28,
        vx: (Math.random() - 0.5) * 14,
        phase: Math.random() * Math.PI * 2,
        twinkle: 0.8 + Math.random() * 1.8,
        depth,
        isStar: Math.random() < 0.24,
      });
    }

    this.orbs = [];
    for (let i = 0; i < orbCount; i++) {
      this.orbs.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r:
          this.theme === 'classicRed'
            ? 24 + Math.random() * 54
            : this.theme === 'roseGoldSnow'
              ? 18 + Math.random() * 44
              : 3 + Math.random() * 7,
        vx: (Math.random() - 0.5) * 12,
        vy: -6 - Math.random() * 14,
        phase: Math.random() * Math.PI * 2,
        speed: 0.6 + Math.random() * 1.1,
        hueShift: Math.random(),
      });
    }
  }

  start(themeId) {
    if (!this.canvas || !this.ctx) return;
    if (themeId) this.theme = resolveThemeId(themeId);
    this.resize();
    this.seed();
    if (this.running) return;
    this.running = true;
    this.lastFrame = performance.now();
    const tick = (now) => {
      if (!this.running) return;
      this.rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrame) / 1000));
      this.lastFrame = now;
      this.t += dt;
      this.draw(dt);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.ctx && this.w && this.h) {
      this.ctx.clearRect(0, 0, this.w, this.h);
    }
  }

  drawStar4(ctx, x, y, r, alpha, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(0, -r * 2.1);
    ctx.quadraticCurveTo(0, 0, r * 2.1, 0);
    ctx.quadraticCurveTo(0, 0, 0, r * 2.1);
    ctx.quadraticCurveTo(0, 0, -r * 2.1, 0);
    ctx.quadraticCurveTo(0, 0, 0, -r * 2.1);
    ctx.fill();
    ctx.restore();
  }

  draw(dt) {
    const ctx = this.ctx;
    const w = this.w;
    const h = this.h;
    ctx.clearRect(0, 0, w, h);

    if (this.theme === 'classicRed') {
      this.drawFireside(ctx, w, h, dt);
    } else if (this.theme === 'emeraldGold') {
      this.drawNordicPine(ctx, w, h, dt);
    } else if (this.theme === 'midnightSilver') {
      this.drawMidnightAurora(ctx, w, h, dt);
    } else {
      this.drawRoseGoldSnow(ctx, w, h, dt);
    }
  }

  /** 1. Classic Fireside: 暖橙壁炉 Bokeh 光斑 + 轻柔冬雪 */
  drawFireside(ctx, w, h, dt) {
    for (const o of this.orbs) {
      o.y += o.vy * dt;
      o.x += (o.vx + Math.sin(this.t * 0.6 + o.phase) * 8) * dt;
      if (o.y < -o.r * 2) {
        o.y = h + o.r;
        o.x = Math.random() * w;
      }
      if (o.x < -o.r) o.x = w + o.r;
      if (o.x > w + o.r) o.x = -o.r;

      const pulse = 0.55 + 0.45 * Math.sin(this.t * o.speed + o.phase);
      const alpha = (0.07 + 0.08 * pulse);
      const grad = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, o.r);
      const inner = o.hueShift > 0.45 ? `rgba(255, 194, 118, ${alpha})` : `rgba(255, 134, 92, ${alpha * 0.9})`;
      grad.addColorStop(0, inner);
      grad.addColorStop(0.55, `rgba(218, 92, 54, ${alpha * 0.35})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const p of this.particles) {
      p.y += p.vy * dt;
      p.x += (p.vx + Math.sin(this.t * 0.8 + p.phase) * 10) * dt;
      if (p.y > h + 8) { p.y = -8; p.x = Math.random() * w; }
      if (p.x < -8) p.x = w + 8;
      if (p.x > w + 8) p.x = -8;
      const a = (0.25 + 0.45 * p.depth) * (0.75 + 0.25 * Math.sin(this.t * p.twinkle + p.phase));
      ctx.fillStyle = `rgba(255, 244, 228, ${a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** 2. Nordic Pine: 缓浮金色萤火微粒 + 景深层次飘雪 */
  drawNordicPine(ctx, w, h, dt) {
    // 金色萤火虫微粒
    for (const o of this.orbs) {
      o.x += Math.sin(this.t * 0.7 + o.phase) * 16 * dt;
      o.y += (o.vy * 0.65 + Math.cos(this.t * 0.55 + o.phase) * 8) * dt;
      if (o.y < -16) { o.y = h + 16; o.x = Math.random() * w; }
      if (o.x < -16) o.x = w + 16;
      if (o.x > w + 16) o.x = -16;

      const glow = 0.45 + 0.55 * Math.sin(this.t * (o.speed * 1.4) + o.phase);
      const r = o.r * 2.8;
      const grad = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, r);
      grad.addColorStop(0, `rgba(255, 240, 178, ${0.72 * glow})`);
      grad.addColorStop(0.4, `rgba(222, 186, 98, ${0.24 * glow})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(o.x, o.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 层次感景深飘雪（近景虚化大雪片 + 远景清晰小雪点）
    for (const p of this.particles) {
      p.y += p.vy * (0.7 + p.depth * 0.65) * dt;
      p.x += (p.vx + Math.sin(this.t * 0.65 + p.phase) * (8 + p.depth * 14)) * dt;
      if (p.y > h + 12) { p.y = -12; p.x = Math.random() * w; }
      if (p.x < -12) p.x = w + 12;
      if (p.x > w + 12) p.x = -12;

      if (p.depth > 0.72) {
        const rad = p.r * 2.1;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad);
        g.addColorStop(0, 'rgba(240, 255, 248, 0.45)');
        g.addColorStop(1, 'rgba(240, 255, 248, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(232, 252, 244, ${0.22 + p.depth * 0.48})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  /** 3. Midnight Aurora: 缓慢流动极光渐变帷幕 + 闪烁星尘 */
  drawMidnightAurora(ctx, w, h, dt) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const bands = [
      { yBase: h * 0.24, amp: 34, freq: 0.0042, speed: 0.34, c1: 'rgba(66, 224, 198, 0.14)', c2: 'rgba(68, 128, 255, 0.04)' },
      { yBase: h * 0.36, amp: 42, freq: 0.0033, speed: -0.26, c1: 'rgba(136, 118, 255, 0.13)', c2: 'rgba(92, 194, 255, 0.03)' },
    ];
    for (const b of bands) {
      const grad = ctx.createLinearGradient(0, b.yBase - 110, 0, b.yBase + 120);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.45, b.c1);
      grad.addColorStop(0.8, b.c2);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, b.yBase + 130);
      for (let x = 0; x <= w; x += 36) {
        const y =
          b.yBase +
          Math.sin(x * b.freq + this.t * b.speed) * b.amp +
          Math.cos(x * b.freq * 0.55 - this.t * b.speed * 0.7) * (b.amp * 0.5);
        ctx.lineTo(x, y - 65);
      }
      ctx.lineTo(w, b.yBase + 130);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 闪烁星尘与冰银微雪
    for (const p of this.particles) {
      p.y += p.vy * 0.35 * dt;
      p.x += Math.sin(this.t * 0.4 + p.phase) * 5 * dt;
      if (p.y > h + 8) { p.y = -8; p.x = Math.random() * w; }
      const tw = 0.3 + 0.7 * Math.pow(0.5 + 0.5 * Math.sin(this.t * p.twinkle * 1.5 + p.phase), 2);
      if (p.isStar) {
        this.drawStar4(ctx, p.x, p.y, p.r * 1.15, tw * 0.85, '#dceeff');
      } else {
        ctx.fillStyle = `rgba(216, 236, 255, ${tw * 0.65})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 0.78, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  /** 4. Rose Gold Snow: 柔和粉金微光粒子 + 偶发漂浮星雪 */
  drawRoseGoldSnow(ctx, w, h, dt) {
    for (const o of this.orbs) {
      o.y += o.vy * 0.75 * dt;
      o.x += (o.vx + Math.sin(this.t * 0.55 + o.phase) * 9) * dt;
      if (o.y < -o.r * 2) { o.y = h + o.r; o.x = Math.random() * w; }
      if (o.x < -o.r) o.x = w + o.r;
      if (o.x > w + o.r) o.x = -o.r;

      const pulse = 0.5 + 0.5 * Math.sin(this.t * o.speed + o.phase);
      const a = 0.06 + 0.08 * pulse;
      const g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, o.r);
      const col = o.hueShift > 0.5 ? `rgba(255, 192, 210, ${a})` : `rgba(255, 224, 186, ${a})`;
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const p of this.particles) {
      p.y += p.vy * 0.68 * dt;
      p.x += (p.vx + Math.sin(this.t * 0.75 + p.phase) * 12) * dt;
      if (p.y > h + 8) { p.y = -8; p.x = Math.random() * w; }
      if (p.x < -8) p.x = w + 8;
      if (p.x > w + 8) p.x = -8;

      const tw = 0.45 + 0.55 * Math.sin(this.t * p.twinkle + p.phase);
      if (p.isStar) {
        this.drawStar4(ctx, p.x, p.y, p.r * 1.15, tw * 0.78, '#ffe6d6');
      } else {
        ctx.fillStyle = `rgba(255, 232, 238, ${tw * 0.6})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
