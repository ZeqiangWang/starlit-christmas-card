/**
 * 音频与隐藏语音引擎：
 * 1. 支持真实上传/配置的背景音乐（bgm）与隐藏录音（secretVoice）；
 * 2. 支持直接在浏览器里按住/点击录制隐藏语音（MediaRecorder）；
 * 3. 若未提供音频文件，自动启用轻柔的 Web Audio API 八音盒圣诞旋律兜底，保证比心解锁永远有温暖仪式感！
 */

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.bgmAudio = null;
    this.voiceAudio = null;
    this.bgmUrl = '';
    this.voiceUrl = '';
    this.bgmPlaying = false;
    this.voicePlaying = false;
    this.synthTimer = null;
    this.synthActive = false;
    this.voiceSynthTimer = null;
    this.useSynthFallback = true;
    this.onVoiceProgress = null;
    this.onVoiceEnd = null;
    this.mediaRecorder = null;
    this.recordChunks = [];
  }

  ensureCtx() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  configure(audioCfg = {}) {
    this.useSynthFallback = audioCfg.useSynthFallback !== false;
    if (audioCfg.bgmSrc) this.setBgmSrc(audioCfg.bgmSrc);
    if (audioCfg.secretVoiceSrc) this.setVoiceSrc(audioCfg.secretVoiceSrc);
  }

  setBgmSrc(url) {
    if (this.bgmAudio) {
      this.bgmAudio.pause();
    }
    this.bgmUrl = url;
    if (!url) {
      this.bgmAudio = null;
      return;
    }
    this.bgmAudio = new Audio(url);
    this.bgmAudio.loop = true;
    this.bgmAudio.volume = 0.42;
  }

  setVoiceSrc(url) {
    if (this.voiceAudio) {
      this.voiceAudio.pause();
    }
    this.voiceUrl = url;
    if (!url) {
      this.voiceAudio = null;
      return;
    }
    this.voiceAudio = new Audio(url);
    this.voiceAudio.volume = 0.92;
    this.voiceAudio.addEventListener('timeupdate', () => {
      if (this.onVoiceProgress && this.voiceAudio.duration) {
        this.onVoiceProgress(
          this.voiceAudio.currentTime / this.voiceAudio.duration,
          this.voiceAudio.currentTime,
          this.voiceAudio.duration
        );
      }
    });
    this.voiceAudio.addEventListener('ended', () => {
      this.voicePlaying = false;
      this.restoreBgmDuck();
      if (this.onVoiceEnd) this.onVoiceEnd();
    });
  }

  /** 播放一颗柔和的八音盒音符 */
  playChime(freq, duration = 1.4, volume = 0.08, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, now);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.18, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    osc2.connect(g2);
    g2.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + duration + 0.05);
    osc2.stop(now + duration + 0.05);
  }

  /** 轻轻的星光音效（散开 / 合拢 / 许愿） */
  playSparkle(kind = 'scatter') {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const sets = {
      scatter: [523.25, 659.25, 783.99, 1046.5],
      tree: [783.99, 659.25, 523.25],
      wish: [587.33, 739.99, 880, 1174.66],
      heart: [523.25, 659.25, 783.99, 987.77, 1318.51],
    };
    const notes = sets[kind] || sets.scatter;
    notes.forEach((f, i) => this.playChime(f, 0.95, 0.045, i * 0.07));
  }

  /** 开关背景音乐（无文件时自动播放轻柔圣诞八音盒） */
  toggleBgm() {
    if (this.bgmPlaying) {
      this.stopBgm();
      return false;
    }
    this.startBgm();
    return true;
  }

  startBgm() {
    this.ensureCtx();
    if (this.bgmAudio) {
      this.bgmAudio.play().catch(() => {});
      this.bgmPlaying = true;
      return;
    }
    if (!this.useSynthFallback) return;
    this.bgmPlaying = true;
    this.synthActive = true;
    // 《We Wish You a Merry Christmas》轻柔慢速八音盒序列
    const seq = [
      [392, 0.5], [523, 0.5], [523, 0.25], [587, 0.25], [523, 0.25], [494, 0.25],
      [440, 0.5], [440, 0.5], [440, 0.5], [587, 0.5], [587, 0.25], [659, 0.25],
      [587, 0.25], [523, 0.25], [494, 0.5], [392, 0.5], [392, 0.5], [659, 0.5],
      [659, 0.25], [698, 0.25], [659, 0.25], [587, 0.25], [523, 0.5], [440, 0.5],
      [392, 0.25], [392, 0.25], [440, 0.5], [587, 0.5], [494, 0.5], [523, 1.0],
    ];
    let idx = 0;
    const step = () => {
      if (!this.synthActive) return;
      const [freq, beats] = seq[idx];
      const vol = this.voicePlaying ? 0.014 : 0.038;
      this.playChime(freq, 1.65, vol, 0);
      if (idx % 6 === 0) this.playChime(freq * 0.5, 2.2, vol * 0.55, 0);
      idx = (idx + 1) % seq.length;
      this.synthTimer = setTimeout(step, beats * 920);
    };
    step();
  }

  stopBgm() {
    this.bgmPlaying = false;
    this.synthActive = false;
    clearTimeout(this.synthTimer);
    if (this.bgmAudio) this.bgmAudio.pause();
  }

  duckBgm() {
    if (this.bgmAudio) this.bgmAudio.volume = 0.12;
  }

  restoreBgmDuck() {
    if (this.bgmAudio) this.bgmAudio.volume = 0.42;
  }

  /** 播放 / 暂停比心解锁的隐藏语音 */
  toggleVoice() {
    if (this.voicePlaying) {
      this.stopVoice();
      return false;
    }
    this.playVoice();
    return true;
  }

  playVoice() {
    this.ensureCtx();
    this.stopVoice();
    this.voicePlaying = true;
    this.duckBgm();

    if (this.voiceAudio) {
      this.voiceAudio.currentTime = 0;
      this.voiceAudio.play().catch(() => {
        this.voicePlaying = false;
        this.restoreBgmDuck();
      });
      return;
    }

    // 兜底：浪漫的八音盒《平安夜》乐段 + 模拟进度
    const notes = [
      [392.0, 1.1], [440.0, 0.4], [392.0, 0.8], [329.6, 1.6],
      [392.0, 1.1], [440.0, 0.4], [392.0, 0.8], [329.6, 1.6],
      [587.3, 1.2], [587.3, 0.6], [493.9, 1.8],
      [523.3, 1.2], [523.3, 0.6], [392.0, 1.8],
      [440.0, 1.0], [440.0, 0.5], [523.3, 0.9], [493.9, 0.4], [440.0, 0.7],
      [392.0, 1.0], [440.0, 0.4], [392.0, 0.8], [329.6, 2.0],
    ];
    const totalMs = notes.reduce((s, [, b]) => s + b * 680, 0);
    let start = performance.now();
    let idx = 0;

    const tick = () => {
      if (!this.voicePlaying) return;
      const elapsed = performance.now() - start;
      if (this.onVoiceProgress) {
        this.onVoiceProgress(Math.min(1, elapsed / totalMs), elapsed / 1000, totalMs / 1000);
      }
      if (elapsed >= totalMs) {
        this.voicePlaying = false;
        this.restoreBgmDuck();
        if (this.onVoiceEnd) this.onVoiceEnd();
        return;
      }
      this.voiceSynthTimer = setTimeout(tick, 120);
    };

    const playNext = () => {
      if (!this.voicePlaying || idx >= notes.length) return;
      const [freq, beats] = notes[idx++];
      this.playChime(freq, 2.2, 0.085, 0);
      this.playChime(freq * 0.5, 2.6, 0.04, 0.02);
      this.voiceNoteTimer = setTimeout(playNext, beats * 680);
    };

    playNext();
    tick();
  }

  stopVoice() {
    this.voicePlaying = false;
    clearTimeout(this.voiceSynthTimer);
    clearTimeout(this.voiceNoteTimer);
    if (this.voiceAudio) this.voiceAudio.pause();
    this.restoreBgmDuck();
  }

  /** 在浏览器内直接录制隐藏语音（用于定制模板！） */
  async startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      throw new Error('当前浏览器不支持录音功能，请改为上传音频文件。');
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.recordChunks = [];
    this.mediaRecorder = new MediaRecorder(stream);
    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.recordChunks.push(e.data);
    };
    this.mediaRecorder.start();
    return stream;
  }

  stopRecording() {
    return new Promise((resolve) => {
      if (!this.mediaRecorder) return resolve(null);
      const rec = this.mediaRecorder;
      rec.onstop = () => {
        const blob = new Blob(this.recordChunks, { type: rec.mimeType || 'audio/webm' });
        rec.stream.getTracks().forEach((t) => t.stop());
        const url = URL.createObjectURL(blob);
        this.setVoiceSrc(url);
        resolve({ blob, url });
      };
      rec.stop();
      this.mediaRecorder = null;
    });
  }
}

export const audioEngine = new AudioEngine();
