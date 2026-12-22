/**
 * 贺卡全局单一数据源（Single Source of Truth）：
 * 统一托管所有文字内容、4 套场景、默认主特效 (fx)、背景音乐 (bgm) 与最多 12 张照片，
 * 任何页面（首页表单、实时预览、信封、贺卡、互动页照片抽屉、分享链接）变更均实时双向同步。
 */
import { resolveThemeId } from './config.js';
import { resolveTrackId } from '../src/config/audio.js';
import { SUPPORTED_LANGS, getLang } from './i18n.js';
import { MAX_PHOTOS } from '../src/services/photoStorage.js';

export const EFFECT_IDS = ['starlight', 'timeCapsule', 'fireworks', 'lanterns'];

export function resolveEffectId(raw) {
  const map = {
    st: 'starlight',
    tc: 'timeCapsule',
    fw: 'fireworks',
    ln: 'lanterns',
  };
  const id = map[raw] || raw;
  return EFFECT_IDS.includes(id) ? id : 'starlight';
}

export function effectToShortCode(id) {
  const map = { starlight: 'st', timeCapsule: 'tc', fireworks: 'fw', lanterns: 'ln' };
  return map[resolveEffectId(id)] || 'st';
}

class CardStateStore {
  constructor() {
    this.state = {
      to: '',
      from: '',
      msg: '',
      postmark: '',
      headerStyle: 'mc',
      theme: 'classicRed',
      lang: getLang(),
      fx: 'starlight',
      bgm: 'skyCity',
      photos: [],
    };
    this.listeners = new Set();
  }

  get() {
    return this.state;
  }

  update(patch = {}) {
    const next = { ...this.state, ...patch };
    if (patch.theme !== undefined) next.theme = resolveThemeId(patch.theme);
    if (patch.fx !== undefined) next.fx = resolveEffectId(patch.fx);
    if (patch.bgm !== undefined) next.bgm = resolveTrackId(patch.bgm);
    if (patch.lang !== undefined) next.lang = SUPPORTED_LANGS.includes(patch.lang) ? patch.lang : 'en';
    if (Array.isArray(patch.photos)) next.photos = patch.photos.slice(0, MAX_PHOTOS);
    this.state = next;
    this.listeners.forEach((fn) => fn(this.state, patch));
    return this.state;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

export const cardState = new CardStateStore();
