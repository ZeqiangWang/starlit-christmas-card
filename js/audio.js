/**
 * 三场景轻音乐 & 隐藏语音引擎：
 * 1. 主界面（圣诞树）       → 《天空之城》轻音乐（清澈八音盒/钢琴 + 柔暖弦乐铺底）
 * 2. ✊ 握拳（星光银河系）   → 《卡农》轻音乐（经典 D 大调卡农进行与星光变奏）
 * 3. 💗 比心（烟花+记忆照片）→ 赵海洋《瞬间的永恒》（深情柔焦钢琴独奏 + 暖色回声）
 *
 * 每首曲目均支持：
 * - 零配置即刻播放：高质感 Web Audio 乐器演奏 + 音乐厅回声混响 + 平滑淡入切歌
 * - 自定义替换：在 js/card-config.js 或「⚙️ 定制」中上传你自己的 MP3 即可无缝替换
 */

import { AUDIO_TRACKS, resolveTrackId } from '../src/config/audio.js';

export const TRACK_META = {
  skyCity: { id: 'skyCity', name: '天空之城', sceneLabel: '圣诞树 · 天空之城' },
  canon: { id: 'canon', name: '卡农', sceneLabel: '银河系 · 卡农' },
  eternalMoment: { id: 'eternalMoment', name: '瞬间的永恒', sceneLabel: '记忆照片 · 瞬间的永恒' },
  musicBox: { id: 'musicBox', name: '温暖八音盒', sceneLabel: '温暖八音盒' },
  winterPiano: { id: 'winterPiano', name: '静谧冬夜钢琴', sceneLabel: '静谧冬夜钢琴' },
  cozyBells: { id: 'cozyBells', name: '欢快圣诞铃音', sceneLabel: '欢快圣诞铃音' },
  off: { id: 'off', name: '静音', sceneLabel: '静音' },
};

function normalizeTrackId(id) {
  return resolveTrackId(id);
}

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

    this.trackAudios = {
      skyCity: null,
      canon: null,
      eternalMoment: null,
      musicBox: null,
      winterPiano: null,
      cozyBells: null,
    };
    this.activeTrack = 'skyCity';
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
    this.onStateChange = null;
    this.mediaRecorder = null;
    this.recordChunks = [];

    // 读取 src/config/audio.js 中的可选 .mp3 自定义音源
    Object.values(AUDIO_TRACKS).forEach((cfg) => {
      if (cfg?.src) this.setTrackSrc(cfg.id, cfg.src);
    });
  }

  get playing() {
    return this.bgmPlaying;
  }

  ensureCtx() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.9;
      this.masterGain.connect(this.ctx.destination);

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 1.0;
      this.musicBus.connect(this.masterGain);

      // 柔和立体声音乐厅延迟混响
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
    if (tracks.skyCity || tracks.nightingale) {
      this.setTrackSrc('skyCity', tracks.skyCity || tracks.nightingale);
    }
    if (tracks.canon) this.setTrackSrc('canon', tracks.canon);
    if (tracks.eternalMoment || tracks.nightPiano) {
      this.setTrackSrc('eternalMoment', tracks.eternalMoment || tracks.nightPiano);
    }
    if (!tracks.skyCity && !tracks.nightingale && audioCfg.bgmSrc) {
      this.setTrackSrc('skyCity', audioCfg.bgmSrc);
    }
    if (audioCfg.secretVoiceSrc) this.setVoiceSrc(audioCfg.secretVoiceSrc);
  }

  setTrackSrc(rawId, url) {
    const trackId = normalizeTrackId(rawId);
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
  // 细腻轻音乐合成音色：柔焦钢琴 / 晶莹八音盒竖琴 / 温暖弦乐铺底
  // =========================================================================

  /** 柔焦原声钢琴（用于《瞬间的永恒》《天空之城》《卡农》） */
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
    env.gain.exponentialRampToValueAtTime(volume * 0.44, now + Math.min(0.45, duration * 0.35));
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

  /** 晶莹八音盒 / 竖琴音色（用于《天空之城》星光点缀与交互音效） */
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
    g2.gain.value = 0.22;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(volume, now + 0.014);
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

  /** 温暖丝绒弦乐铺底 */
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

  /** 已静音所有交互叮咚提示音，只保留纯净的背景轻音乐 */
  playSparkle() {}

  // =========================================================================
  // 三首场景专属轻音乐编排：天空之城 / 卡农 / 赵海洋·瞬间的永恒
  // =========================================================================

  /** 1. 《天空之城》（主界面 · 圣诞树）：经典 A 小调八音盒钢琴与弦乐和声 */
  startSkyCitySynth(session) {
    // [主旋律, 伴奏和弦音数组, 拍数(1拍=440ms)]
    const score = [
      // 弱起引子 A - B
      ['A4', [], 0.5],
      ['B4', [], 0.5],
      // C. B C E | B - - E
      ['C5', ['A2', 'E3', 'A3', 'C4'], 1.5],
      ['B4', ['E3'], 0.5],
      ['C5', ['A3'], 1.0],
      ['E5', ['C4'], 1.0],
      ['B4', ['E2', 'B2', 'E3', 'G#3'], 3.0],
      ['E4', ['B2'], 1.0],
      // A. G A C | G - - E
      ['A4', ['F2', 'C3', 'F3', 'A3'], 1.5],
      ['G4', ['C3'], 0.5],
      ['A4', ['F3'], 1.0],
      ['C5', ['A3'], 1.0],
      ['G4', ['C2', 'G2', 'C3', 'E3'], 3.0],
      ['E4', ['G2'], 1.0],
      // F. E F C | E - - C
      ['F4', ['D2', 'A2', 'D3', 'F3'], 1.5],
      ['E4', ['A2'], 0.5],
      ['F4', ['D3'], 1.0],
      ['C5', ['A3'], 1.0],
      ['E4', ['A2', 'E3', 'A3', 'C4'], 2.5],
      ['-', [], 0.5],
      ['C5', ['E3'], 0.5],
      ['C5', ['A3'], 0.5],
      // B. F# F# B | B - A B
      ['B4', ['D#2', 'B2', 'F#3'], 1.5],
      ['F#4', ['B2'], 0.5],
      ['F#4', ['F#3'], 1.0],
      ['B4', ['B3'], 1.0],
      ['B4', ['E2', 'B2', 'E3', 'G#3'], 3.0],
      ['A4', ['B2'], 0.5],
      ['B4', ['E3'], 0.5],

      // 副歌高潮：C. B C E | B - - E → A. G A C | G - - E
      ['C5', ['A2', 'E3', 'A3', 'C4'], 1.5],
      ['B4', ['E3'], 0.5],
      ['C5', ['A3'], 1.0],
      ['E5', ['C4'], 1.0],
      ['B4', ['E2', 'B2', 'E3', 'G#3'], 3.0],
      ['E4', ['B2'], 1.0],

      ['C5', ['F2', 'C3', 'F3', 'A3'], 0.5],
      ['D5', ['C3'], 0.5],
      ['E5', ['C3', 'G3', 'C4', 'E4'], 1.5],
      ['D5', ['G3'], 0.5],
      ['E5', ['C4'], 1.0],
      ['G5', ['E4'], 1.0],
      ['D5', ['G2', 'D3', 'G3', 'B3'], 3.0],
      ['G4', ['D3'], 1.0],

      ['C5', ['A2', 'E3', 'A3', 'C4'], 1.5],
      ['B4', ['E3'], 0.5],
      ['C5', ['A3'], 1.0],
      ['E5', ['C4'], 1.0],
      ['E5', ['E2', 'B2', 'E3', 'G#3'], 3.0],
      ['-', ['B2'], 1.0],

      ['A4', ['F2', 'C3', 'F3', 'A3'], 0.5],
      ['B4', ['C3'], 0.5],
      ['C5', ['F3'], 1.0],
      ['B4', ['G2', 'D3', 'G3'], 0.5],
      ['C5', ['D3'], 0.5],
      ['D5', ['G3'], 1.0],
      ['C5', ['C2', 'G2', 'C3', 'E3'], 1.5],
      ['G4', ['G2'], 0.5],
      ['G4', ['C3'], 2.0],

      ['F5', ['D2', 'A2', 'D3', 'F3'], 1.0],
      ['E5', ['A2'], 1.0],
      ['D5', ['E2', 'B2', 'E3', 'G#3'], 1.0],
      ['C5', ['B2'], 1.0],
      ['A4', ['A2', 'E3', 'A3', 'C4'], 3.5],
      ['-', ['E3'], 0.5],
    ];

    let idx = 0;
    const beatMs = 450;
    const step = () => {
      if (!this.bgmPlaying || this.synthSession !== session) return;
      const [mel, acc, beats] = score[idx];
      const duck = this.voicePlaying ? 0.25 : 1.0;
      const durSec = (beats * beatMs) / 1000;

      if (mel && mel !== '-') {
        const mf = noteFreq(mel);
        // 清澈八音盒 + 柔焦钢琴双层叠奏，空灵浪漫
        this.playHarp(mf, Math.max(0.8, durSec * 1.3), 0.056 * duck, 0);
        this.playPiano(mf, Math.max(0.9, durSec * 1.35), 0.052 * duck, 0.008);
      }
      if (acc && acc.length) {
        acc.forEach((n, i) => {
          this.playPiano(noteFreq(n), Math.max(1.4, durSec * 1.5), (i === 0 ? 0.044 : 0.03) * duck, i * 0.055);
        });
        if (acc.length >= 3) {
          this.playPad(acc.slice(0, 3), Math.max(2.0, durSec * 1.9), 0.015 * duck);
        }
      }
      idx = (idx + 1) % score.length;
      this.synthTimer = setTimeout(step, beats * beatMs);
    };
    step();
  }

  /** 2. 《卡农》（握拳 · 星光银河系）：经典 D 大调卡农进行与星光变奏 */
  startCanonSynth(session) {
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

    const sections = [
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

      const arpNote = chord[subIdx % chord.length];
      this.playPiano(noteFreq(arpNote), 1.85, (subIdx === 0 ? 0.056 : 0.036) * duck, 0);
      if (subIdx === 0) {
        this.playPad([chord[0], chord[2], chord[3]], 1.9, 0.017 * duck);
      }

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

  /** 仿真三角钢琴独奏音色（带琴槌瞬态敲击、自然泛音衰减与柔暖共鸣） */
  playGrandPiano(freq, duration = 2.6, volume = 0.11, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx || !freq) return;
    const now = ctx.currentTime + delay;

    // 1. 琴槌轻触琴弦的微弱瞬态暖声（让钢琴听起来有真实木质触键感）
    const hammerOsc = ctx.createOscillator();
    hammerOsc.type = 'sine';
    hammerOsc.frequency.setValueAtTime(freq * 4.02, now);
    const hammerGain = ctx.createGain();
    hammerGain.gain.setValueAtTime(0.0001, now);
    hammerGain.gain.linearRampToValueAtTime(volume * 0.16, now + 0.006);
    hammerGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    hammerOsc.connect(hammerGain);
    hammerGain.connect(this.musicBus);
    hammerOsc.start(now);
    hammerOsc.stop(now + 0.065);

    // 2. 多泛音共鸣琴弦 + 随时间柔和闭拢的低通滤波器
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.7;
    filter.frequency.setValueAtTime(Math.min(5400, freq * 7.2), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.65), now + duration * 0.85);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(volume, now + 0.011);
    env.gain.exponentialRampToValueAtTime(volume * 0.56, now + 0.24);
    env.gain.exponentialRampToValueAtTime(volume * 0.22, now + duration * 0.65);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration + 0.18);

    // 基频双弦微失谐（真实钢琴同音双/三弦的温润合唱感）
    const partials = [
      [1.0, 0.0, 'sine', 0.62],
      [1.0, 1.4, 'triangle', 0.24],
      [1.0, -1.4, 'sine', 0.22],
      [2.0, 0.5, 'sine', 0.26],
      [3.0, 0.0, 'sine', 0.11],
      [4.0, 0.0, 'sine', 0.04],
    ];

    filter.connect(env);
    env.connect(this.musicBus);

    const stopAt = now + duration + 0.24;
    partials.forEach(([mult, detune, type, amp]) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq * mult, now);
      if (detune) o.detune.setValueAtTime(detune, now);
      g.gain.value = amp;
      o.connect(g);
      g.connect(filter);
      o.start(now);
      o.stop(stopAt);
    });
  }

  /** 3. 赵海洋《瞬间的永恒》（纯钢琴独奏版，C 大调慢板 66 BPM，还原真实前奏与主题旋律） */
  startEternalMomentSynth(session) {
    // 依据《瞬间的永恒》经典 C 调钢琴简谱编排（4/4 拍，每小节 8 个八分音符槽位）：
    // 前奏：3 - 5 - | 6 - 5 - | 3 - 2 - | 1 - - - | 3 - 5 - | 6 - i - | 5 - 3 - | 2 - - -
    // 主题：3 5 6 i - 5 - | 6 i 5 3 - - - | 2 3 5 6 - 3 - | 2 - 1 - - - -
    const bars = [
      // ── 前奏（轻柔如水，纯钢琴单音 + 左手分解和弦）──
      { left: ['C3', 'G3', 'C4', 'E4', 'G3', 'C4', 'E4', 'G3'], right: ['E5', '-', '-', '-', 'G5', '-', '-', '-'] },
      { left: ['A2', 'E3', 'A3', 'C4', 'E3', 'A3', 'C4', 'E3'], right: ['A5', '-', '-', '-', 'G5', '-', '-', '-'] },
      { left: ['F2', 'C3', 'F3', 'A3', 'C3', 'F3', 'A3', 'C3'], right: ['E5', '-', '-', '-', 'D5', '-', '-', '-'] },
      { left: ['C3', 'G3', 'C4', 'D4', 'E4', 'D4', 'C4', 'G3'], right: ['C5', '-', '-', '-', '-', '-', '-', '-'] },
      { left: ['C3', 'G3', 'C4', 'E4', 'G3', 'C4', 'E4', 'G3'], right: ['E5', '-', '-', '-', 'G5', '-', '-', '-'] },
      { left: ['A2', 'E3', 'A3', 'C4', 'E3', 'A3', 'C4', 'E3'], right: ['A5', '-', '-', '-', 'C6', '-', '-', '-'] },
      { left: ['F2', 'C3', 'F3', 'A3', 'G2', 'D3', 'G3', 'B3'], right: ['G5', '-', '-', '-', 'E5', '-', '-', '-'] },
      { left: ['G2', 'D3', 'G3', 'A3', 'B3', 'A3', 'G3', 'D3'], right: ['D5', '-', '-', '-', '-', '-', '-', '-'] },

      // ── 主题 A（温柔深情的主旋律进入）──
      { left: ['C3', 'G3', 'C4', 'E4', 'G3', 'C4', 'E4', 'G3'], right: ['E5', 'G5', 'A5', 'C6', '-', '-', 'G5', '-'] },
      { left: ['A2', 'E3', 'A3', 'C4', 'E3', 'A3', 'C4', 'E3'], right: ['A5', 'C6', 'G5', 'E5', '-', '-', '-', '-'] },
      { left: ['F2', 'C3', 'F3', 'A3', 'C3', 'F3', 'A3', 'C3'], right: ['D5', 'E5', 'G5', 'A5', '-', '-', 'E5', '-'] },
      { left: ['G2', 'D3', 'G3', 'B3', 'C3', 'G3', 'C4', 'E4'], right: ['D5', '-', '-', '-', 'C5', '-', '-', '-'] },

      { left: ['F2', 'C3', 'F3', 'A3', 'C4', 'A3', 'F3', 'C3'], right: ['E5', 'G5', 'A5', 'C6', '-', '-', 'D6', 'C6'] },
      { left: ['E2', 'B2', 'E3', 'G3', 'B3', 'G3', 'E3', 'B2'], right: ['G5', '-', 'A5', 'G5', 'E5', '-', '-', '-'] },
      { left: ['D2', 'A2', 'D3', 'F3', 'G2', 'D3', 'G3', 'B3'], right: ['D5', 'E5', 'G5', 'E5', 'D5', '-', 'C5', 'D5'] },
      { left: ['C3', 'G3', 'C4', 'D4', 'E4', 'G4', 'C5', '-'], right: ['C5', '-', '-', '-', '-', '-', '-', '-'] },
    ];

    let barIdx = 0;
    let stepIdx = 0;
    const eighthMs = 435; // 约 69 BPM 抒情慢板

    const tick = () => {
      if (!this.bgmPlaying || this.synthSession !== session) return;
      const duck = this.voicePlaying ? 0.25 : 1.0;
      const bar = bars[barIdx];

      const leftNote = bar.left[stepIdx];
      const rightNote = bar.right[stepIdx];

      // 纯钢琴左手柔和流动分解和弦（无任何电子铺底）
      if (leftNote && leftNote !== '-') {
        const lVol = stepIdx === 0 ? 0.068 : stepIdx === 4 ? 0.052 : 0.036;
        this.playGrandPiano(noteFreq(leftNote), 2.8, lVol * duck, 0);
      }
      // 纯钢琴右手歌唱性主旋律
      if (rightNote && rightNote !== '-') {
        this.playGrandPiano(noteFreq(rightNote), 3.1, 0.105 * duck, 0.008);
      }

      stepIdx++;
      if (stepIdx >= 8) {
        stepIdx = 0;
        barIdx = (barIdx + 1) % bars.length;
      }
      this.synthTimer = setTimeout(tick, eighthMs);
    };
    tick();
  }

  // =========================================================================
  // 新增 3 首圣诞氛围轻音乐（温暖八音盒 / 静谧冬夜钢琴 / 欢快圣诞铃音）+ 拆封微音效
  // =========================================================================
  startHolidayPatternSynth(session, trackId) {
    const scores = {
      musicBox: {
        stepMs: 395,
        bars: [
          ['G5', 'C4', 'E4'], ['A5', '-', 'G4'], ['G5', 'C4', '-'], ['E5', '-', 'G4'],
          ['G5', 'C4', 'E4'], ['A5', '-', 'G4'], ['G5', 'C4', '-'], ['E5', '-', 'G4'],
          ['D6', 'G3', 'B4'], ['D6', '-', 'G4'], ['B5', 'G3', '-'], ['-', 'D4', 'G4'],
          ['C6', 'C4', 'E4'], ['C6', '-', 'G4'], ['G5', 'C4', '-'], ['-', 'E4', 'G4'],
          ['A5', 'F3', 'C4'], ['A5', '-', 'F4'], ['C6', 'F3', 'A4'], ['B5', '-', 'F4'],
          ['A5', 'F3', 'C4'], ['G5', 'C4', 'E4'], ['A5', '-', 'G4'], ['G5', 'C4', '-'],
          ['E5', 'G3', 'B4'], ['D6', '-', 'F4'], ['B5', 'G3', 'D4'], ['G5', '-', 'B4'],
          ['C6', 'C4', 'E4'], ['G5', '-', 'E4'], ['E5', 'C4', 'G4'], ['C5', '-', '-'],
        ],
      },
      winterPiano: {
        stepMs: 465,
        bars: [
          ['E5', 'C3', 'G3'], ['G5', 'E4', '-'], ['C6', 'C4', 'G4'], ['B5', 'E4', '-'],
          ['A5', 'A2', 'E3'], ['E5', 'C4', '-'], ['G5', 'A3', 'E4'], ['E5', 'C4', '-'],
          ['D5', 'F2', 'C3'], ['F5', 'A3', '-'], ['A5', 'F3', 'C4'], ['G5', 'A3', '-'],
          ['F5', 'G2', 'D3'], ['E5', 'B3', '-'], ['D5', 'G3', 'D4'], ['-', 'B3', '-'],
          ['E5', 'C3', 'G3'], ['C6', 'E4', '-'], ['D6', 'C4', 'G4'], ['C6', 'E4', '-'],
          ['B5', 'E2', 'B2'], ['G5', 'G3', '-'], ['A5', 'E3', 'B3'], ['G5', 'G3', '-'],
          ['F5', 'D2', 'A2'], ['A5', 'F3', '-'], ['G5', 'G2', 'D3'], ['D5', 'B3', '-'],
          ['E5', 'C3', 'G3'], ['C5', 'E4', '-'], ['-', 'G4', '-'], ['-', 'C4', '-'],
        ],
      },
      cozyBells: {
        stepMs: 325,
        bars: [
          ['E5', 'C4', 'G4'], ['E5', '-', 'C5'], ['E5', 'C4', 'G4'], ['-', '-', '-'],
          ['E5', 'C4', 'G4'], ['E5', '-', 'C5'], ['E5', 'C4', 'G4'], ['-', '-', '-'],
          ['E5', 'C4', 'G4'], ['G5', '-', 'E4'], ['C5', 'C4', 'G4'], ['D5', '-', 'G4'],
          ['E5', 'C4', 'G4'], ['-', 'E4', 'C5'], ['-', 'G4', '-'], ['-', '-', '-'],
          ['F5', 'F3', 'C4'], ['F5', '-', 'A4'], ['F5', 'F3', 'C4'], ['F5', '-', 'A4'],
          ['F5', 'C4', 'G4'], ['E5', '-', 'C5'], ['E5', 'C4', 'G4'], ['E5', '-', 'G4'],
          ['E5', 'G3', 'D4'], ['D5', '-', 'B4'], ['D5', 'G3', 'D4'], ['E5', '-', 'B4'],
          ['D5', 'G3', 'D4'], ['-', '-', '-'], ['G5', 'G3', 'B4'], ['-', '-', '-'],
        ],
      },
    };
    const spec = scores[trackId] || scores.musicBox;
    let idx = 0;

    const tick = () => {
      if (!this.bgmPlaying || this.synthSession !== session) return;
      const [lead, bass, harm] = spec.bars[idx % spec.bars.length];
      idx++;
      const fL = noteFreq(lead);
      const fB = noteFreq(bass);
      const fH = noteFreq(harm);

      if (trackId === 'winterPiano') {
        if (fL) this.playGrandPiano(fL, 2.5, 0.095, 0);
        if (fB) this.playGrandPiano(fB, 2.8, 0.068, 0);
        if (fH) this.playGrandPiano(fH, 2.1, 0.048, 0.01);
      } else if (trackId === 'cozyBells') {
        if (fL) this.playHarp(fL, 1.4, 0.078, 0);
        if (fB) this.playPiano(fB, 1.6, 0.056, 0);
        if (fH) this.playHarp(fH, 1.2, 0.045, 0.01);
      } else {
        if (fL) this.playHarp(fL, 1.75, 0.082, 0);
        if (fB) this.playPiano(fB, 1.9, 0.052, 0);
        if (fH) this.playHarp(fH, 1.4, 0.042, 0.01);
      }
      this.synthTimer = setTimeout(tick, spec.stepMs);
    };
    tick();
  }

  playUnsealMicroSfx() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.22;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1500, now);
    bp.frequency.exponentialRampToValueAtTime(860, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.045, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0005, now + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(now);

    [1046.5, 1318.5, 1567.98, 2093.0].forEach((f, idx) => {
      const t0 = now + 0.03 + idx * 0.065;
      const o = ctx.createOscillator();
      const eg = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t0);
      eg.gain.setValueAtTime(0.0001, t0);
      eg.gain.linearRampToValueAtTime(0.046 - idx * 0.006, t0 + 0.015);
      eg.gain.exponentialRampToValueAtTime(0.0004, t0 + 0.85);
      o.connect(eg);
      eg.connect(ctx.destination);
      o.start(t0);
      o.stop(t0 + 0.9);
    });
  }

  // =========================================================================
  // 曲目切换与播放控制（支持 1.5s 平滑淡入淡出）
  // =========================================================================

  stopAllHtmlTracks() {
    Object.values(this.trackAudios).forEach((a) => {
      if (a) a.pause();
    });
  }

  switchTrack(rawId) {
    const trackId = normalizeTrackId(rawId);
    if (trackId === 'off') {
      this.activeTrack = 'off';
      this.stop(0.45);
      return false;
    }
    const changed = this.activeTrack !== trackId;
    this.activeTrack = trackId;
    if (this.onTrackChange) this.onTrackChange(TRACK_META[trackId]);

    if (this.bgmPlaying && changed) {
      this.startActiveTrack(1.0);
    } else if (!this.bgmPlaying) {
      this.startActiveTrack(1.5);
    }
    return true;
  }

  startTrack(trackId = this.activeTrack, fadeInSec = 1.5) {
    const id = normalizeTrackId(trackId);
    this.activeTrack = id;
    if (id === 'off') {
      this.stop(0.45);
      return false;
    }
    if (this.onTrackChange) this.onTrackChange(TRACK_META[id]);
    this.startActiveTrack(fadeInSec);
    return true;
  }

  startActiveTrack(fadeInSec = 1.2) {
    this.ensureCtx();
    clearTimeout(this.synthTimer);
    this.synthSession++;
    this.stopAllHtmlTracks();

    if (this.ctx && this.musicBus) {
      const now = this.ctx.currentTime;
      this.musicBus.gain.cancelScheduledValues(now);
      this.musicBus.gain.setValueAtTime(0.001, now);
      this.musicBus.gain.linearRampToValueAtTime(1.0, now + fadeInSec);
    }

    this.bgmPlaying = true;
    this.onStateChange?.({ track: this.activeTrack, playing: true });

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
    else if (trackId === 'eternalMoment') this.startEternalMomentSynth(session);
    else if (trackId === 'musicBox' || trackId === 'winterPiano' || trackId === 'cozyBells') {
      this.startHolidayPatternSynth(session, trackId);
    } else {
      this.startSkyCitySynth(session);
    }
  }

  startBgm(trackId) {
    this.startTrack(trackId || this.activeTrack, 1.5);
  }

  stop(fadeOutSec = 0.5) {
    this.bgmPlaying = false;
    this.synthSession++;
    clearTimeout(this.synthTimer);
    this.stopAllHtmlTracks();
    if (this.ctx && this.musicBus) {
      const now = this.ctx.currentTime;
      this.musicBus.gain.cancelScheduledValues(now);
      this.musicBus.gain.setValueAtTime(Math.max(0.001, this.musicBus.gain.value), now);
      this.musicBus.gain.linearRampToValueAtTime(0.0001, now + fadeOutSec);
    }
    this.onStateChange?.({ track: this.activeTrack, playing: false });
  }

  stopBgm() {
    this.stop(0.45);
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
