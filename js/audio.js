/**
 * 三场景轻音乐 & 隐藏语音引擎：
 * 1. 主界面（圣诞树）       → 《夜莺》轻音乐（清澈笛声 + 竖琴柔光伴奏）
 * 2. ✊ 握拳（星光银河系）   → 《卡农》轻音乐（经典 D 大调卡农和声与流动旋律）
 * 3. 💗 比心（烟花+记忆照片）→ 《夜色钢琴曲》轻音乐（温柔浪漫的夜曲独奏钢琴）
 *
 * 每首曲目均支持：
 * - 零配置即刻播放：高质感 Web Audio 乐器合成 + 音乐厅回声混响
 * - 自定义替换：在 card-config.js 或「定制工坊」上传你自己的 MP3 音频即可无缝替换
 */

export const TRACK_META = {
  nightingale: { id: 'nightingale', name: '夜莺', sceneLabel: '圣诞树 · 夜莺' },
  canon: { id: 'canon', name: '卡农', sceneLabel: '银河系 · 卡农' },
  nightPiano: { id: 'nightPiano', name: '夜色钢琴曲', sceneLabel: '记忆照片 · 夜色钢琴曲' },
};

// 音名转频率辅助（如 'D4', 'F#5', 'C#4'）
const NOTE_SEMITONE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function noteFreq(name) {
  if (!name || name === '-') return 0;
  const m = /^([A-G])([#b]?)(\d)$/.exec(name);
  if (!m) return 0;
  let semi = NOTE_SEMITONE[m[1]];
  if (m[2] === '#') semi += 1;
  else if (m[2] === 'b') semi -= 1;
  const oct = Number(m[3]);
  const midi = (oct + 1) * 12 + semi;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicBus = null;
    this.reverbBus = null;

    this.trackAudios = { nightingale: null, canon: null, nightPiano: null };
    this.activeTrack = 'nightingale';
    this.bgmPlaying = false;
    this.synthTimer = null;
    this.synthSession = 0;

    this.voiceAudio = null;
    this.voicePlaying = false;
    this.voiceSynthTimer = null;
    this.voiceNoteTimer = null;
    this.onVoiceProgress = null;
    this.onVoiceEnd = null;
    this.onTrackChange = null;
    this.mediaRecorder = null;
    this.recordChunks = [];
  }

  ensureCtx() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();

      // 总音量总线 + 柔和立体声延迟混响，让轻音乐有音乐厅空间感
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.90;
      this.masterGain.connect(this.ctx.destination);

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 1.0;
      this.musicBus.connect(this.masterGain);

      const delayL = this.ctx.createDelay(1.0);
      delayL.delayTime.value = 0.28;
      const delayR = this.ctx.createDelay(1.0);
      delayR.delayTime.value = 0.41;

      const fbL = this.ctx.createGain();
      fbL.gain.value = 0.28;
      const fbR = this.ctx.createGain();
      fbR.gain.value = 0.25;

      const wetFilter = this.ctx.createBiquadFilter();
      wetFilter.type = 'lowpass';
      wetFilter.frequency.value = 2600;

      const wetGain = this.ctx.createGain();
      wetGain.gain.value = 0.28;

      this.reverbBus = this.ctx.createGain();
      this.reverbBus.connect(wetFilter);
      wetFilter.connect(delayL);
      wetFilter.connect(delayR);
      delayL.connect(fbL);
      fbL.connect(delayR);
      delayR.connect(fbR);
      fbR.connect(delayL);
      delayL.connect(wetGain);
      delayR.connect(wetGain);
      wetGain.connect(this.masterGain);
      this.musicBus.connect(this.reverbBus);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  configure(audioCfg = {}) {
    const tracks = audioCfg.tracks || {};
    if (tracks.nightingale) this.setTrackSrc('nightingale', tracks.nightingale);
    if (tracks.canon) this.setTrackSrc('canon', tracks.canon);
    if (tracks.nightPiano) this.setTrackSrc('nightPiano', tracks.nightPiano);
    // 兼容旧配置 bgmSrc 作为主界面夜莺曲目
    if (!tracks.nightingale && audioCfg.bgmSrc) {
      this.setTrackSrc('nightingale', audioCfg.bgmSrc);
    }
    if (audioCfg.secretVoiceSrc) this.setVoiceSrc(audioCfg.secretVoiceSrc);
  }

  setTrackSrc(trackId, url) {
    if (!TRACK_META[trackId]) return;
    if (this.trackAudios[trackId]) {
      this.trackAudios[trackId].pause();
      this.trackAudios[trackId] = null;
    }
    if (!url) return;
    const a = new Audio(url);
    a.loop = true;
    a.volume = 0.48;
    this.trackAudios[trackId] = a;
    if (this.bgmPlaying && this.activeTrack === trackId) {
      this.startActiveTrack();
    }
  }

  setBgmSrc(url) {
    this.setTrackSrc(this.activeTrack, url);
  }

  setVoiceSrc(url) {
    if (this.voiceAudio) this.voiceAudio.pause();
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

  // =========================================================================
  // 细腻轻音乐合成音色：柔焦钢琴 / 悠扬夜莺长笛 / 晶莹竖琴
  // =========================================================================

  /** 柔焦原声钢琴（用于《夜色钢琴曲》与《卡农》和声） */
  playPiano(freq, duration = 2.0, volume = 0.085, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx || !freq) return;
    const now = ctx.currentTime + delay;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(4800, freq * 6.5), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(480, freq * 1.9), now + duration * 0.78);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(volume, now + 0.014);
    env.gain.exponentialRampToValueAtTime(volume * 0.42, now + Math.min(0.45, duration * 0.35));
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, now);
    const g2 = ctx.createGain();
    g2.gain.value = 0.24;

    const osc3 = ctx.createOscillator();
    osc3.type = 'sine';
    osc3.frequency.setValueAtTime(freq * 3, now);
    const g3 = ctx.createGain();
    g3.gain.value = 0.07;

    osc1.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    osc3.connect(g3);
    g3.connect(filter);
    filter.connect(env);
    env.connect(this.musicBus);

    osc1.start(now);
    osc2.start(now);
    osc3.start(now);
    const stopAt = now + duration + 0.08;
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    osc3.stop(stopAt);
  }

  /** 悠扬清澈的夜莺长笛（用于主界面《夜莺》主旋律） */
  playFlute(freq, duration = 1.6, volume = 0.075, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx || !freq) return;
    const now = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 0.992, now);
    osc.frequency.exponentialRampToValueAtTime(freq, now + 0.07);

    // 轻微颤音（Vibrato），让笛声有呼吸感
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 5.2;
    lfoGain.gain.setValueAtTime(0.0, now);
    lfoGain.gain.linearRampToValueAtTime(freq * 0.0055, now + Math.min(0.42, duration * 0.45));
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    // 柔和泛音
    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, now);
    const g2 = ctx.createGain();
    g2.gain.value = 0.11;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(volume, now + Math.min(0.14, duration * 0.25));
    env.gain.setValueAtTime(volume * 0.86, now + Math.max(0.15, duration * 0.65));
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration + 0.12);

    osc.connect(env);
    osc2.connect(g2);
    g2.connect(env);
    env.connect(this.musicBus);

    osc.start(now);
    osc2.start(now);
    lfo.start(now);
    const stopAt = now + duration + 0.18;
    osc.stop(stopAt);
    osc2.stop(stopAt);
    lfo.stop(stopAt);
  }

  /** 晶莹竖琴/星光音色（用于《卡农》星光拨弦与交互音效） */
  playHarp(freq, duration = 1.6, volume = 0.068, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx || !freq) return;
    const now = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, now);
    const g2 = ctx.createGain();
    g2.gain.value = 0.2;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(env);
    osc2.connect(g2);
    g2.connect(env);
    env.connect(this.musicBus);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + duration + 0.06);
    osc2.stop(now + duration + 0.06);
  }

  /** 温暖丝绒弦乐铺底（增强三首轻音乐的沉浸氛围感） */
  playPad(noteNames, duration = 2.6, volume = 0.018) {
    const ctx = this.ensureCtx();
    if (!ctx || !noteNames?.length) return;
    const now = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1150;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(volume, now + Math.min(0.65, duration * 0.32));
    env.gain.setValueAtTime(volume * 0.85, now + Math.max(0.7, duration * 0.72));
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration + 0.35);

    filter.connect(env);
    env.connect(this.musicBus);

    noteNames.forEach((name) => {
      const f = noteFreq(name);
      if (!f) return;
      [-3.5, 3.5].forEach((detune) => {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now);
        osc.detune.setValueAtTime(detune, now);
        osc.connect(filter);
        osc.start(now);
        osc.stop(now + duration + 0.4);
      });
    });
  }

  /** 交互星光提示音 */
  playSparkle(kind = 'tree') {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const sets = {
      tree: ['E5', 'G5', 'B5', 'E6'],
      galaxy: ['D5', 'F#5', 'A5', 'D6', 'F#6'],
      heart: ['A4', 'C5', 'E5', 'A5', 'C6'],
      swipe: ['E5', 'A5'],
      wish: ['D5', 'F#5', 'A5', 'D6'],
    };
    const notes = sets[kind] || sets.tree;
    notes.forEach((n, i) => this.playHarp(noteFreq(n), 0.95, 0.042, i * 0.065));
  }

  // =========================================================================
  // 三首场景专属轻音乐编排：夜莺 / 卡农 / 夜色钢琴曲
  // =========================================================================

  /** 1. 《夜莺》（主界面 · 圣诞树）：悠扬长笛 + 竖琴流动伴奏 */
  startNightingaleSynth(session) {
    // [主旋律笛声, 竖琴伴奏和弦音数组, 拍数(1拍=460ms)]
    const score = [
      // 主题 A：轻盈宛转的夜莺啼鸣
      ['B4', ['E3', 'B3', 'E4'], 1.5],
      ['E5', ['G4'], 0.5],
      ['F#5', ['B3', 'F#4'], 1.0],
      ['G5', ['E4'], 1.0],
      ['F#5', ['D3', 'A3', 'D4'], 1.5],
      ['E5', ['F#4'], 0.5],
      ['D5', ['A3', 'D4'], 2.0],

      ['E5', ['C3', 'G3', 'C4'], 1.5],
      ['F#5', ['E4'], 0.5],
      ['G5', ['G3', 'B3'], 1.0],
      ['A5', ['E4'], 1.0],
      ['B5', ['B2', 'F#3', 'B3'], 2.5],
      ['A5', ['D#4'], 0.5],
      ['G5', ['F#3'], 1.0],

      // 主题 B：高飞舒展的星夜乐句
      ['B5', ['E3', 'B3', 'G4'], 1.0],
      ['C6', ['E4'], 0.5],
      ['B5', ['B3'], 0.5],
      ['A5', ['D3', 'A3', 'F#4'], 1.5],
      ['G5', ['D4'], 0.5],
      ['F#5', ['C3', 'G3', 'E4'], 1.5],
      ['G5', ['C4'], 0.5],
      ['E5', ['G2', 'D3', 'B3'], 2.0],

      ['A5', ['A2', 'E3', 'C4'], 1.5],
      ['G5', ['E4'], 0.5],
      ['F#5', ['B2', 'F#3', 'D#4'], 1.0],
      ['G5', ['B3'], 0.5],
      ['F#5', ['F#3'], 0.5],
      ['E5', ['E3', 'B3', 'G4'], 3.5],
      ['-', ['B3', 'E4'], 0.5],
    ];

    let idx = 0;
    const beatMs = 470;
    const step = () => {
      if (!this.bgmPlaying || this.synthSession !== session) return;
      const [mel, acc, beats] = score[idx];
      const duck = this.voicePlaying ? 0.25 : 1.0;
      const durSec = (beats * beatMs) / 1000;

      if (mel && mel !== '-') {
        this.playFlute(noteFreq(mel), Math.max(0.55, durSec * 1.15), 0.068 * duck, 0);
      }
      if (acc && acc.length) {
        acc.forEach((n, i) => {
          this.playHarp(noteFreq(n), Math.max(1.4, durSec * 1.5), 0.036 * duck, i * 0.06);
        });
        if (acc.length >= 3) {
          this.playPad(acc, Math.max(2.0, durSec * 2.2), 0.016 * duck);
        }
      }
      idx = (idx + 1) % score.length;
      this.synthTimer = setTimeout(step, beats * beatMs);
    };
    step();
  }

  /** 2. 《卡农》（握拳 · 星光银河系）：经典 D 大调卡农进行与星光变奏 */
  startCanonSynth(session) {
    // 8 小节经典卡农和声根音 + 分解和弦：D - A - Bm - F#m - G - D - G - A
    const chords = [
      ['D3', 'A3', 'D4', 'F#4'],
      ['A2', 'E3', 'A3', 'C#4'],
      ['B2', 'F#3', 'B3', 'D4'],
      ['F#2', 'C#3', 'F#3', 'A3'],
      ['G2', 'D3', 'G3', 'B3'],
      ['D2', 'A2', 'D3', 'F#3'],
      ['G2', 'D3', 'G3', 'B3'],
      ['A2', 'E3', 'A3', 'C#4'],
    ];

    // 3 段循环递进的主旋律（每小节 4 个八分音符槽位，清晰呈现经典卡农旋律线）
    const sections = [
      // 第一遍：经典二分音符咏叹
      [
        ['F#5', '-', '-', '-'],
        ['E5', '-', '-', '-'],
        ['D5', '-', '-', '-'],
        ['C#5', '-', '-', '-'],
        ['B4', '-', '-', '-'],
        ['A4', '-', '-', '-'],
        ['B4', '-', '-', '-'],
        ['C#5', '-', '-', '-'],
      ],
      // 第二遍：流动四分/八分旋律变奏
      [
        ['D5', '-', 'F#5', 'A5'],
        ['A5', '-', 'E5', 'G5'],
        ['F#5', '-', 'D5', 'F#5'],
        ['C#5', '-', 'F#5', 'E5'],
        ['D5', 'B4', 'D5', 'G5'],
        ['F#5', 'D5', 'A4', 'D5'],
        ['B4', 'D5', 'G5', 'F#5'],
        ['E5', 'A4', 'C#5', 'E5'],
      ],
      // 第三遍：璀璨银河高音回响
      [
        ['F#5', 'D5', 'E5', 'F#5'],
        ['E5', 'C#5', 'D5', 'E5'],
        ['D5', 'B4', 'C#5', 'D5'],
        ['C#5', 'A4', 'B4', 'C#5'],
        ['B4', 'G4', 'A4', 'B4'],
        ['A4', 'F#4', 'G4', 'A4'],
        ['B4', 'G4', 'B4', 'D5'],
        ['C#5', 'A4', 'E5', 'C#5'],
      ],
    ];

    let secIdx = 0;
    let barIdx = 0;
    let subIdx = 0;
    const eighthMs = 340;

    const step = () => {
      if (!this.bgmPlaying || this.synthSession !== session) return;
      const duck = this.voicePlaying ? 0.25 : 1.0;
      const chord = chords[barIdx];
      const melNote = sections[secIdx][barIdx][subIdx];

      // 左手分解和弦按拍流动 + 每小节第一拍叠加柔暖弦乐和声铺底
      const arpNote = chord[subIdx % chord.length];
      this.playPiano(noteFreq(arpNote), 1.85, (subIdx === 0 ? 0.056 : 0.036) * duck, 0);
      if (subIdx === 0) {
        this.playPad([chord[0], chord[2], chord[3]], 1.9, 0.017 * duck);
      }

      // 主旋律以清透钢琴 + 星光竖琴双层叠加
      if (melNote && melNote !== '-') {
        const mf = noteFreq(melNote);
        const dur = secIdx === 0 ? 2.4 : 1.35;
        this.playPiano(mf, dur, 0.072 * duck, 0);
        this.playHarp(mf, dur * 0.9, 0.038 * duck, 0.01);
      }

      subIdx++;
      if (subIdx >= 4) {
        subIdx = 0;
        barIdx++;
        if (barIdx >= 8) {
          barIdx = 0;
          secIdx = (secIdx + 1) % sections.length;
        }
      }
      this.synthTimer = setTimeout(step, eighthMs);
    };
    step();
  }

  /** 3. 《夜色钢琴曲》（比心 · 烟花与记忆照片）：深情温柔的浪漫钢琴夜曲 */
  startNightPianoSynth(session) {
    // 浪漫夜曲和弦进行：Am9 → Fmaj7 → Cmaj7 → G6 → Dm7 → Am7 → Fmaj7 → E7sus4
    const bars = [
      { left: ['A2', 'E3', 'A3', 'B3', 'C4', 'B3'], right: ['E5', '-', 'A5', 'G5', 'E5', '-'] },
      { left: ['F2', 'C3', 'F3', 'A3', 'C4', 'A3'], right: ['D5', '-', 'E5', 'C5', '-', '-'] },
      { left: ['C3', 'G3', 'C4', 'D4', 'E4', 'D4'], right: ['G5', '-', 'E5', 'D5', 'C5', '-'] },
      { left: ['G2', 'D3', 'G3', 'B3', 'D4', 'B3'], right: ['D5', '-', 'B4', 'C5', 'D5', '-'] },
      { left: ['D2', 'A2', 'D3', 'F3', 'A3', 'F3'], right: ['F5', '-', 'E5', 'D5', 'C5', '-'] },
      { left: ['A2', 'E3', 'A3', 'C4', 'E4', 'C4'], right: ['E5', '-', 'C5', 'B4', 'A4', '-'] },
      { left: ['F2', 'C3', 'F3', 'A3', 'C4', 'A3'], right: ['C5', 'D5', 'E5', 'G5', 'F5', 'E5'] },
      { left: ['E2', 'B2', 'E3', 'G#3', 'B3', 'E4'], right: ['E5', '-', '-', 'B4', 'C5', 'D5'] },
    ];

    let barIdx = 0;
    let stepIdx = 0;
    const stepMs = 360;

    const tick = () => {
      if (!this.bgmPlaying || this.synthSession !== session) return;
      const duck = this.voicePlaying ? 0.25 : 1.0;
      const bar = bars[barIdx];

      const leftNote = bar.left[stepIdx];
      const rightNote = bar.right[stepIdx];

      if (leftNote) {
        this.playPiano(noteFreq(leftNote), 2.35, (stepIdx === 0 ? 0.062 : 0.038) * duck, 0);
        if (stepIdx === 0) {
          this.playPad([bar.left[0], bar.left[2], bar.left[4]], 2.3, 0.014 * duck);
        }
      }
      if (rightNote && rightNote !== '-') {
        this.playPiano(noteFreq(rightNote), 2.45, 0.082 * duck, 0.012);
      }

      stepIdx++;
      if (stepIdx >= 6) {
        stepIdx = 0;
        barIdx = (barIdx + 1) % bars.length;
      }
      this.synthTimer = setTimeout(tick, stepMs);
    };
    tick();
  }

  // =========================================================================
  // 曲目切换与播放控制
  // =========================================================================

  stopAllHtmlTracks() {
    Object.values(this.trackAudios).forEach((a) => {
      if (a) a.pause();
    });
  }

  /** 切换当前场景对应的轻音乐（若已在播放则无缝平滑切歌） */
  switchTrack(trackId) {
    if (!TRACK_META[trackId]) return;
    const changed = this.activeTrack !== trackId;
    this.activeTrack = trackId;
    if (this.onTrackChange) this.onTrackChange(TRACK_META[trackId]);

    if (this.bgmPlaying && changed) {
      this.startActiveTrack();
    }
  }

  startActiveTrack() {
    this.ensureCtx();
    clearTimeout(this.synthTimer);
    this.synthSession++;
    this.stopAllHtmlTracks();

    // 平滑淡入，避免切歌突兀
    if (this.ctx && this.musicBus) {
      const now = this.ctx.currentTime;
      this.musicBus.gain.cancelScheduledValues(now);
      this.musicBus.gain.setValueAtTime(0.05, now);
      this.musicBus.gain.linearRampToValueAtTime(1.0, now + 0.45);
    }

    this.bgmPlaying = true;
    const customAudio = this.trackAudios[this.activeTrack];
    if (customAudio) {
      customAudio.currentTime = 0;
      customAudio.volume = this.voicePlaying ? 0.14 : 0.48;
      customAudio.play().catch(() => this.startSynthByTrack(this.activeTrack, this.synthSession));
      return;
    }

    this.startSynthByTrack(this.activeTrack, this.synthSession);
  }

  startSynthByTrack(trackId, session) {
    if (trackId === 'canon') this.startCanonSynth(session);
    else if (trackId === 'nightPiano') this.startNightPianoSynth(session);
    else this.startNightingaleSynth(session);
  }

  startBgm(trackId) {
    if (trackId && TRACK_META[trackId]) this.activeTrack = trackId;
    if (this.onTrackChange) this.onTrackChange(TRACK_META[this.activeTrack]);
    this.startActiveTrack();
  }

  stopBgm() {
    this.bgmPlaying = false;
    this.synthSession++;
    clearTimeout(this.synthTimer);
    this.stopAllHtmlTracks();
  }

  toggleBgm() {
    if (this.bgmPlaying) {
      this.stopBgm();
      return false;
    }
    this.startActiveTrack();
    return true;
  }

  duckBgm() {
    const a = this.trackAudios[this.activeTrack];
    if (a) a.volume = 0.14;
  }

  restoreBgmDuck() {
    const a = this.trackAudios[this.activeTrack];
    if (a) a.volume = 0.48;
  }

  /** 播放 / 暂停可选的专属录音彩蛋 */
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

    const notes = [
      ['E5', 1.0], ['G5', 0.5], ['A5', 1.2], ['G5', 0.8],
      ['E5', 1.0], ['D5', 0.6], ['C5', 1.6],
      ['D5', 1.0], ['E5', 0.6], ['G5', 1.2], ['E5', 1.4],
    ];
    const totalMs = notes.reduce((s, [, b]) => s + b * 620, 0);
    const start = performance.now();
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

    const next = () => {
      if (!this.voicePlaying || idx >= notes.length) return;
      const [n, b] = notes[idx++];
      this.playPiano(noteFreq(n), 2.1, 0.09, 0);
      this.voiceNoteTimer = setTimeout(next, b * 620);
    };
    next();
    tick();
  }

  stopVoice() {
    this.voicePlaying = false;
    clearTimeout(this.voiceSynthTimer);
    clearTimeout(this.voiceNoteTimer);
    if (this.voiceAudio) this.voiceAudio.pause();
    this.restoreBgmDuck();
  }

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
