/**
 * 收件人模式三幕剧控制器（高质感手工信封 + 逼真有机火漆 + 4 套动态场景 + 微音效 + 烫金贺卡）：
 * - 第一幕（data-act="envelope"）：
 *   4 套专属 2D 动态氛围特效（壁炉光斑/松林萤火/极光星河/玫瑰初雪）
 *   + 棉纸质感 3D 信封 + 烫金边框 + 随主题切换的信封内衬图案
 *   + 不规则自然融化感 SVG 火漆印章（随主题切换树/雪花/星芒/爱心徽章）
 *   点击火漆 → 轻柔纸张与风铃微音效 + 金色星尘迸溅 + 火漆消散 + 3D 翻盖露出内衬 + 暖光溢出 → 贺卡优雅升起
 * - 第二幕（data-act="card"）：
 *   流动烫金光泽艺术贺卡 + 复古邮戳 + 顶部节日徽标 + 花纹角饰 + 克制「制作同款」入口
 * - 第三幕：
 *   点击「Unlock the Gesture Magic ✨」在同步点击栈内激活音乐与摄像头，并暂停信封氛围画布以零开销进入 3D 手势互动。
 */
import { t, setLang, getCardHeaderText, URL_LANG_OVERRIDE, SUPPORTED_LANGS } from './i18n.js';
import { resolveThemeId } from './config.js';
import { SceneAtmosphere } from './atmosphere.js';
import { audioEngine } from './audio.js';
import { resolveTrackId } from '../src/config/audio.js';

const THEME_EMBLEM_MAP = {
  classicRed: 'tree',
  emeraldGold: 'snowflake',
  midnightSilver: 'star',
  roseGoldSnow: 'heart',
};

const THEME_SPARK_COLORS = {
  classicRed: ['#fff4cc', '#ffd478', '#ffb06b', '#ff8aa4'],
  emeraldGold: ['#fff8dc', '#ffe28f', '#b5f7dc', '#f5c76e'],
  midnightSilver: ['#ffffff', '#cce6ff', '#8fd2ff', '#c9baff'],
  roseGoldSnow: ['#fff7f2', '#ffd8e4', '#f7cba2', '#ffafc8'],
};

const THEME_CREST_ICON = {
  classicRed: '✦',
  emeraldGold: '❄',
  midnightSilver: '✧',
  roseGoldSnow: '♡',
};

export class RecipientEnvelope {
  constructor(callbacks = {}) {
    this.callbacks = callbacks; // { onActivateMagic, onReturnHome }
    this.stage = document.getElementById('recipient-stage');
    this.envelopeWrap = document.getElementById('wax-envelope');
    this.sealBtn = document.getElementById('wax-seal-btn');
    this.sparkContainer = document.getElementById('seal-sparks');
    this.btnMagic = document.getElementById('btn-activate-magic');
    this.btnTouch = document.getElementById('btn-activate-touch');
    this.btnCardClose = document.getElementById('btn-card-back-to-tree');
    this.btnCardMakeOwn = document.getElementById('btn-card-make-own');
    this.btnMute = document.getElementById('env-mute-btn');

    this.atmosphere = new SceneAtmosphere(document.getElementById('env-atmosphere-canvas'));
    this.sfxMuted = false;
    this.sfxCtx = null;

    this.cardData = null;
    this.opened = false;
    this.hasEnteredMagic = false;

    this.bindEvents();
  }

  bindEvents() {
    this.sealBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openSeal();
    });
    this.envelopeWrap?.addEventListener('click', (e) => {
      if (this.opened) return;
      if (e.target === this.sealBtn || this.sealBtn?.contains(e.target)) return;
      this.openSeal();
    });

    this.btnMute?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.sfxMuted = !this.sfxMuted;
      if (this.sfxMuted) audioEngine.stop(0.4);
      else if (this.opened && this.cardData?.bgm && this.cardData.bgm !== 'off') {
        audioEngine.startTrack(this.cardData.bgm, 1.2);
      }
      this.syncMuteButton();
    });

    // ★ 关键兼容：在点击事件同步栈中直接回调 onActivateMagic，确保 iOS Safari / Android Chrome 放行摄像头与音频
    this.btnMagic?.addEventListener('click', () => this.enterThirdAct(true));
    this.btnTouch?.addEventListener('click', () => this.enterThirdAct(false));
    this.btnCardClose?.addEventListener('click', () => this.hideStage());
    this.btnCardMakeOwn?.addEventListener('click', () => {
      this.hideStage();
      this.callbacks.onReturnHome?.();
    });
  }

  syncMuteButton() {
    if (!this.btnMute) return;
    this.btnMute.textContent = this.sfxMuted ? '🔇' : '🔔';
    this.btnMute.classList.toggle('muted', this.sfxMuted);
    this.btnMute.setAttribute('aria-pressed', String(this.sfxMuted));
    this.btnMute.title = t('sfxMuteTitle', this.cardData?.lang || 'en');
  }

  /** 启动收件人三幕剧体验（从第一幕火漆信封开始） */
  start(cardData) {
    // 语言优先级：1. URL ?lang= 覆盖 → 2. 贺卡封装语言（en/zh/fr/es）→ 3. 默认英文
    const rawCardLang = SUPPORTED_LANGS.includes(cardData.lang) ? cardData.lang : 'en';
    const resolvedLang = URL_LANG_OVERRIDE || rawCardLang;
    const resolvedTheme = resolveThemeId(cardData.theme || 'classicRed');

    this.cardData = {
      to: cardData.to || t('demoCardTo', resolvedLang),
      from: cardData.from || t('demoCardFrom', resolvedLang),
      msg: cardData.msg || t('demoCardMsg', resolvedLang),
      lang: resolvedLang,
      theme: resolvedTheme,
      postmark: (cardData.postmark || '').trim(),
      headerStyle: cardData.headerStyle || 'mc',
      bgm: resolveTrackId(cardData.bgm || 'skyCity'),
      fx: cardData.fx || 'starlight',
    };

    setLang(this.cardData.lang);
    document.body.dataset.theme = this.cardData.theme;
    this.opened = false;
    this.hasEnteredMagic = false;

    this.applyEmblem(this.cardData.theme);
    this.populateTexts();
    this.syncMuteButton();

    if (this.envelopeWrap) {
      this.envelopeWrap.classList.remove('opening', 'opened');
    }
    if (this.stage) {
      this.stage.dataset.theme = this.cardData.theme;
      this.stage.dataset.lang = this.cardData.lang;
      this.stage.dataset.act = 'envelope';
      this.stage.classList.add('active');
    }
    if (this.btnCardClose) this.btnCardClose.hidden = true;
    document.body.classList.add('recipient-mode');
    document.body.classList.remove('landing-mode');

    this.atmosphere.start(this.cardData.theme);
  }

  applyEmblem(themeId) {
    const emblemKey = THEME_EMBLEM_MAP[themeId] || 'tree';
    document.querySelectorAll('.wax-emblem-group').forEach((g) => {
      g.classList.toggle('active', g.dataset.emblem === emblemKey);
    });
    const crestEl = document.getElementById('vc-crest');
    if (crestEl) crestEl.textContent = THEME_CREST_ICON[themeId] || '✦';
  }

  populateTexts() {
    const d = this.cardData;
    if (!d) return;
    const L = d.lang;

    const setTxt = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };

    const headerTitle = getCardHeaderText(d.headerStyle, L);
    const postmarkText = d.postmark || t('defaultPostmark', L);

    setTxt('env-for-label', t('envelopeFor', L));
    setTxt('env-to-name', d.to);
    setTxt('env-from-name', `${t('envelopeFromPrefix', L)} · ${d.from}`);
    setTxt('env-tap-hint', t('envelopeHint', L));
    setTxt('env-peek-title', headerTitle);

    setTxt('card-postmark-text', postmarkText);
    setTxt('card-heading', headerTitle);
    setTxt('card-to', L === 'zh' ? `${d.to}：` : `${t('cardToPrefix', L)} ${d.to},`);
    setTxt('card-from', `${t('cardFromPrefix', L)}${d.from}`);
    setTxt('btn-activate-magic', t('activateMagicBtn', L));
    setTxt('btn-activate-touch', t('activateTouchBtn', L));
    setTxt('btn-card-make-own', t('cardMakeOwnBtn', L));

    const msgEl = document.getElementById('card-message');
    if (msgEl) {
      msgEl.innerHTML = '';
      const lines = d.msg.split(/\r?\n/);
      lines.forEach((line) => {
        const p = document.createElement('p');
        p.textContent = line.trim() || '\u00A0';
        msgEl.appendChild(p);
      });
    }
  }

  /** Web Audio API 轻量合成：纸张轻启声 + 清脆柔暖魔法风铃（仅在点击火漆时触发） */
  playUnsealChime() {
    if (this.sfxMuted) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this.sfxCtx) this.sfxCtx = new AC();
      const ctx = this.sfxCtx;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});

      const now = ctx.currentTime;

      // 1. 轻柔棉纸开启声（极轻带通滤波白噪，0.24s）
      const dur = 0.26;
      const sampleCount = Math.floor(ctx.sampleRate * dur);
      const noiseBuf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / sampleCount) * Math.PI);
      }
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1650, now);
      bp.frequency.exponentialRampToValueAtTime(920, now + dur);
      bp.Q.value = 1.4;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.055, now + 0.04);
      nGain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      noiseSrc.connect(bp);
      bp.connect(nGain);
      nGain.connect(ctx.destination);
      noiseSrc.start(now);

      // 2. 清脆柔美魔法风铃琶音（C6 - E6 - G6 - B6 - D7）
      const notes = [1046.5, 1318.5, 1567.98, 1975.53, 2349.32];
      notes.forEach((freq, idx) => {
        const start = now + 0.04 + idx * 0.068;
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(freq * 2, start);

        const overGain = ctx.createGain();
        overGain.gain.value = 0.14;

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.065 - idx * 0.006, start + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0005, start + 0.95);

        osc.connect(gain);
        overtone.connect(overGain);
        overGain.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        overtone.start(start);
        osc.stop(start + 1.0);
        overtone.stop(start + 1.0);
      });
    } catch {}
  }

  /** 第一幕点击火漆印章：严格在点击事件内解锁 AudioContext + 1.5s 渐入圣诞轻音乐 + 拆封微音效 */
  openSeal() {
    if (this.opened || !this.envelopeWrap) return;
    this.opened = true;

    if (!this.sfxMuted) {
      audioEngine.playUnsealMicroSfx();
      const track = this.cardData?.bgm || 'musicBox';
      if (track !== 'off') {
        audioEngine.startTrack(track, 1.5);
      }
    }
    this.spawnSealSparks();
    this.envelopeWrap.classList.add('opening');

    setTimeout(() => {
      this.envelopeWrap?.classList.add('opened');
    }, 360);

    setTimeout(() => {
      if (this.stage) this.stage.dataset.act = 'card';
    }, 1080);
  }

  spawnSealSparks() {
    if (!this.sparkContainer) return;
    this.sparkContainer.innerHTML = '';

    // 扩散光环波纹
    const wave = document.createElement('span');
    wave.className = 'seal-shockwave';
    this.sparkContainer.appendChild(wave);

    const palette = THEME_SPARK_COLORS[this.cardData?.theme] || THEME_SPARK_COLORS.classicRed;
    const count = 28;
    for (let i = 0; i < count; i++) {
      const dot = document.createElement('span');
      dot.className = i % 4 === 0 ? 'seal-spark star' : 'seal-spark';
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
      const dist = 48 + Math.random() * 96;
      dot.style.setProperty('--tx', `${Math.cos(angle) * dist}px`);
      dot.style.setProperty('--ty', `${Math.sin(angle) * dist - 14}px`);
      dot.style.setProperty('--sz', `${3 + Math.random() * 5.2}px`);
      dot.style.setProperty('--sc', palette[i % palette.length]);
      dot.style.animationDelay = `${Math.random() * 0.1}s`;
      this.sparkContainer.appendChild(dot);
    }
  }

  /** 第二幕 → 第三幕：淡出卡片并暂停氛围画布，同步激活手势与背景音乐 */
  enterThirdAct(withCamera) {
    this.hasEnteredMagic = true;
    this.hideStage();
    this.callbacks.onActivateMagic?.({
      withCamera,
      cardData: this.cardData,
    });
  }

  /** 在第三幕手势页点击悬浮「查看贺卡」时随时回看第二幕 */
  reopenCard() {
    if (!this.cardData || !this.stage) return;
    this.populateTexts();
    this.stage.dataset.act = 'card';
    this.stage.classList.add('active');
    this.atmosphere.start(this.cardData.theme);
    if (this.btnCardClose) {
      this.btnCardClose.hidden = false;
      this.btnCardClose.textContent = t('cardBackToTree', this.cardData.lang);
    }
  }

  hideStage() {
    this.atmosphere.stop();
    if (this.stage) {
      this.stage.classList.remove('active');
    }
  }
}
