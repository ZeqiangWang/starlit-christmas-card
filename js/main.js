/**
 * 双引擎严格单特效互斥主入口：
 * - 完整保留 zeqiangwang.github.io/starlit-christmas-card 的原版 3D 星光粒子圣诞树 + 4 旋臂星光银河系
 *   + 3D 拍立得记忆照片 + 原版三首配乐（《天空之城》/《卡农》/ 赵海洋《瞬间的永恒》纯钢琴）
 * - 同时提供 3 套极轻量化 2D 新特效（时空胶囊 / 慢镜圣诞烟花 / 暖冬祈愿灯与落雪）与 3 首圣诞氛围新曲
 * - 严格互斥调度：3D Starlit 运行时彻底暂停 2D 引擎；切入 2D 特效时彻底暂停 Three.js 并 display:none 隐藏；
 *   信封/贺卡幕期间同样暂停底层渲染，实现既震撼华丽又丝滑不卡顿的真机体验！
 */
import { STATE, resolveThemeId } from './config.js';
import { Starlit3DController } from './starlit-3d.js';
import { EffectsEngine } from './effects-engine.js';
import { GestureController } from './gestures.js';
import { audioEngine } from './audio.js';
import { decodeCardPayload } from './codec.js';
import { getLang, onLangChange, t } from './i18n.js';
import { RecipientEnvelope } from './envelope.js';
import { LandingStudio } from './landing.js';
import { cardState, resolveEffectId } from './card-state.js';
import { resolveTrackId } from '../src/config/audio.js';
import {
  MAX_PHOTOS,
  getPresetPhotos,
  loadLocalPhotos,
  saveLocalPhotos,
  processPhotoFiles,
  hydratePhotosFromTokens,
} from '../src/services/photoStorage.js';

const URL_PARAMS = new URLSearchParams(location.search);
const RAW_CARD_PARAM = URL_PARAMS.get('card');
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let starlit3d, engine2d, gestures, envelope, landing;
let activeEffect = 'starlight';
let userLockedTrack = false; // 若用户手动选了特定歌曲则不随 3D 模式自动切歌；默认 skyCity 保留原版自动切歌体验
let photosList = [];
let toastTimer = null;
let whisperTimer = null;
let statusPillTimer = null;
let idleTimer = null;

/** 极简顶部手势状态小圆点（摄像头开启/模型加载期间常驻提示，就绪或识别到手后几秒柔和自动隐退） */
function updateGestureStatusPill(text, stage = 'ready') {
  const pill = document.getElementById('gesture-status-pill');
  const txt = document.getElementById('gesture-status-text');
  if (!pill || !txt) return;
  if (!text || stage === 'stopped') {
    pill.classList.remove('show');
    return;
  }
  txt.textContent = text;
  pill.dataset.stage = stage;
  pill.classList.add('show');
  clearTimeout(statusPillTimer);
  if (stage === 'ready' || stage === 'detected') {
    statusPillTimer = setTimeout(() => pill.classList.remove('show'), 3200);
  } else if (stage === 'blocked') {
    statusPillTimer = setTimeout(() => pill.classList.remove('show'), 6500);
  }
}
let pointerDown = { x: 0, y: 0, t: 0 };
let switchTimer = null;

function showToast(msg, dur = 2400) {
  const el = document.getElementById('toast');
  if (!el || !msg) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), dur);
}

function applyThemeEverywhere(themeId) {
  const id = resolveThemeId(themeId);
  STATE.activeTheme = id;
  document.body.dataset.theme = id;
  starlit3d?.setTheme(id);
  engine2d?.setTheme(id);
}

/** 严格单特效互斥切换（带缓慢渐进过渡，绝不同时跑 3D + 2D 两套引擎） */
function activateEffect(effectId, immediate = false) {
  const next = resolveEffectId(effectId);
  const canvas2d = document.getElementById('scene-canvas');
  const container3d = document.getElementById('canvas-container');
  const fwCanvas = document.getElementById('fireworks-canvas');

  const applyNow = () => {
    activeEffect = next;
    cardState.update({ fx: next });

    if (next === 'starlight') {
      engine2d.stop();
      if (canvas2d) canvas2d.style.display = 'none';
      starlit3d.start();
    } else {
      starlit3d.pause();
      if (canvas2d) canvas2d.style.display = 'block';
      engine2d.switchEffect(next, immediate || !engine2d.running);
      engine2d.start();
    }

    const modeBtn = document.getElementById('imm-btn-mode');
    if (modeBtn) modeBtn.hidden = next !== 'starlight';
    syncPopovers();
  };

  if (immediate) {
    clearTimeout(switchTimer);
    [canvas2d, container3d, fwCanvas].forEach((el) => el?.classList.remove('fx-fading'));
    applyNow();
    return;
  }

  // 同为 2D 引擎内部切换，直接使用 EffectsEngine 内置 1.8s 缓动过渡
  if (activeEffect !== 'starlight' && next !== 'starlight') {
    activeEffect = next;
    cardState.update({ fx: next });
    engine2d.switchEffect(next, false);
    syncPopovers();
    return;
  }

  // 3D Starlit ↔ 2D 特效跨引擎切换：柔和淡出 0.65s → 互斥切换引擎 → 柔和渐显 0.85s
  clearTimeout(switchTimer);
  [canvas2d, container3d, fwCanvas].forEach((el) => el?.classList.add('fx-fading'));
  switchTimer = setTimeout(() => {
    applyNow();
    requestAnimationFrame(() => {
      [canvas2d, container3d, fwCanvas].forEach((el) => el?.classList.remove('fx-fading'));
    });
  }, 650);
}

/** 暂停所有底层视觉渲染（信封/贺卡幕期间释放 100% 算力） */
function pauseBackgroundRender() {
  starlit3d?.pause();
  engine2d?.stop();
}

function resumeActiveEffect() {
  activateEffect(activeEffect, true);
}

/** 统一管理 12 张照片数据源（首页、预览抽屉、3D 照片墙、2D 时空胶囊四端实时同步） */
async function syncPhotosEverywhere(nextList, persistLocal = true) {
  photosList = (nextList || []).slice(0, MAX_PHOTOS);
  cardState.update({ photos: photosList });
  engine2d?.setPhotos(photosList);
  await starlit3d?.setPhotos(photosList);
  if (persistLocal) await saveLocalPhotos(photosList);
  landing?.renderPhotoGrid();
  landing?.refreshGeneratedLinkIfShown?.();
  renderPhotoDrawer();
}

async function addPhotosBatch(files, onProgress = null, persistLocal = true) {
  const startLen = photosList.length;
  const res = await processPhotoFiles(files, startLen, (done) => {
    onProgress?.(Math.min(MAX_PHOTOS, startLen + done), MAX_PHOTOS);
  });
  if (res.added.length) {
    await syncPhotosEverywhere([...photosList, ...res.added], persistLocal);
  }
  return {
    addedCount: res.added.length,
    overflow: res.overflow,
    cloudFailed: res.cloudFailed,
    cloudErrors: res.cloudErrors || [],
  };
}

function renderPhotoDrawer() {
  const grid = document.getElementById('photo-wall-grid');
  const countBadge = document.getElementById('wall-photo-count');
  if (countBadge) countBadge.textContent = `${photosList.length} / ${MAX_PHOTOS}`;
  if (!grid) return;

  if (!photosList.length) {
    grid.innerHTML =
      `<div class="empty-tip"><p style="margin:0 0 14px">${esc(t('emptyPhotosTip'))}</p>` +
      `<div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">` +
      `<button type="button" id="empty-upload-btn" class="btn-primary" style="padding:9px 18px;font-size:12.5px;border-radius:999px">${esc(t('emptyPhotosBtn'))}</button>` +
      `<button type="button" id="empty-restore-btn" class="btn-ghost" style="padding:9px 16px;font-size:12.5px;border-radius:999px">${esc(t('photoRestoreBtn'))}</button>` +
      `</div></div>`;
    grid.querySelector('#empty-upload-btn')?.addEventListener('click', () => {
      document.getElementById('wall-photo-input')?.click();
    });
    grid.querySelector('#empty-restore-btn')?.addEventListener('click', async () => {
      await syncPhotosEverywhere(getPresetPhotos(), !RAW_CARD_PARAM);
      showToast(t('photoRestoredToast'), 2000);
    });
    return;
  }

  grid.innerHTML = photosList
    .map(
      (it, idx) => `
    <div class="pw-item" data-idx="${idx}">
      <button type="button" class="pw-del" data-del="${idx}" aria-label="Remove">×</button>
      <img src="${esc(it.url)}" alt="${esc(it.title || `Photo ${idx + 1}`)}" loading="lazy" />
    </div>`
    )
    .join('');

  grid.querySelectorAll('.pw-del').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const idx = Number(btn.dataset.del);
      await syncPhotosEverywhere(photosList.filter((_, i) => i !== idx), !RAW_CARD_PARAM);
      showToast(t('photoRemovedToast'), 1500);
    });
  });

  grid.querySelectorAll('.pw-item').forEach((card) => {
    card.addEventListener('click', () => {
      const idx = Number(card.dataset.idx);
      closeAllModals();
      if (activeEffect === 'starlight') {
        starlit3d.focusPhoto(idx, 1);
      } else {
        if (activeEffect !== 'timeCapsule') activateEffect('timeCapsule', true);
        engine2d.focusedPhotoIdx = idx;
      }
    });
  });
}

function closeAllModals() {
  document.querySelectorAll('.modal-backdrop').forEach((m) => m.classList.remove('open'));
  document.querySelectorAll('.imm-popover').forEach((p) => p.classList.remove('open'));
  STATE.modalOpen = false;
}

function openPhotoDrawer() {
  closeAllModals();
  renderPhotoDrawer();
  document.getElementById('modal-photos')?.classList.add('open');
  STATE.modalOpen = true;
}

function wakeMinimalHud() {
  const bar = document.getElementById('imm-corner-bar');
  if (!bar) return;
  bar.classList.add('awake');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (!document.querySelector('.imm-popover.open')) {
      bar.classList.remove('awake');
    }
  }, 3500);
}

function showBriefWhisper(durationMs = 4000) {
  const el = document.getElementById('imm-whisper');
  if (!el) return;
  syncGestureHintChips();
  el.classList.add('show');
  clearTimeout(whisperTimer);
  whisperTimer = setTimeout(() => el.classList.remove('show'), durationMs);
}

function syncGestureHintChips() {
  const lang = getLang();
  const setChip = (id, key) => {
    const el = document.getElementById(id);
    if (el) el.textContent = t(key, lang);
  };
  setChip('wh-btn-tree', 'chipTree');
  setChip('wh-btn-galaxy', 'chipGalaxy');
  setChip('wh-btn-photo', 'chipPhoto');
}

function syncPopovers() {
  const lang = getLang();
  const setTxt = (id, key) => {
    const el = document.getElementById(id);
    if (el) el.textContent = t(key, lang);
  };

  setTxt('pop-fx-title', 'popEffectTitle');
  setTxt('pop-bgm-title', 'popMusicTitle');
  setTxt('fx-opt-starlight', 'fxStarlight');
  setTxt('fx-opt-timeCapsule', 'fxTimeCapsule');
  setTxt('fx-opt-fireworks', 'fxFireworks');
  setTxt('fx-opt-lanterns', 'fxLanterns');
  setTxt('bgm-opt-skyCity', 'bgmSkyCity');
  setTxt('bgm-opt-canon', 'bgmCanon');
  setTxt('bgm-opt-eternalMoment', 'bgmEternalMoment');
  setTxt('bgm-opt-musicBox', 'bgmMusicBox');
  setTxt('bgm-opt-winterPiano', 'bgmWinterPiano');
  setTxt('bgm-opt-cozyBells', 'bgmCozyBells');
  setTxt('bgm-opt-off', 'bgmOff');

  setTxt('photo-modal-title', 'photoModalTitle');
  setTxt('wall-add-btn', 'photoAddBtn');
  setTxt('wall-restore-btn', 'photoRestoreBtn');
  setTxt('wall-clear-btn', 'photoClearBtn');
  setTxt('wv-title', 'wvTitle');
  setTxt('wv-desc', 'wvDesc');
  setTxt('wv-step1', 'wvStep1');
  setTxt('wv-step2', 'wvStep2');
  setTxt('wv-touch-btn', 'wvContinueTouch');
  setTxt('wv-retry-btn', 'wvRetryCam');

  const ownBtn = document.getElementById('imm-btn-own');
  if (ownBtn) ownBtn.textContent = `+ ${t('makeOwnBtn', lang)}`;
  syncGestureHintChips();

  document.querySelectorAll('.pop-fx-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.fx === activeEffect);
  });
  document.querySelectorAll('.pop-bgm-btn').forEach((b) => {
    const active = audioEngine.playing ? b.dataset.bgm === audioEngine.activeTrack : b.dataset.bgm === 'off';
    b.classList.toggle('active', active);
  });
  document.getElementById('imm-btn-music')?.classList.toggle('active', audioEngine.playing);
}

/** 进入收件人三幕剧（信封与贺卡幕暂停底层重渲染，进入第三幕再瞬间唤醒选定特效） */
async function launchRecipientFlow(cardData, isExternalLink = false) {
  landing.hide();
  STATE.interactionEnabled = false;
  pauseBackgroundRender();

  const fx = resolveEffectId(cardData.fx || 'starlight');
  const bgm = resolveTrackId(cardData.bgm || 'skyCity');
  const theme = resolveThemeId(cardData.theme || 'classicRed');
  activeEffect = fx;
  userLockedTrack = bgm !== 'skyCity';

  applyThemeEverywhere(theme);

  if (isExternalLink) {
    const hydrated = hydratePhotosFromTokens(cardData.photoTokens);
    await syncPhotosEverywhere(hydrated !== null ? hydrated : getPresetPhotos(), false);
  } else if (Array.isArray(cardData.photos)) {
    await syncPhotosEverywhere(cardData.photos, false);
  }

  const unified = { ...cardData, theme, fx, bgm };
  cardState.update(unified);
  envelope.start(unified);
  syncPopovers();
}

async function enterMagicExperience({ withCamera = true, cardData = null } = {}) {
  document.body.classList.remove('landing-mode', 'recipient-mode');
  document.body.classList.add('magic-active');
  STATE.interactionEnabled = true;

  // ★ 初始默认状态：强制停留在平稳的「圣诞树（TREE）」状态，无爱心动画！
  starlit3d?.resetToTree();
  if (engine2d) {
    engine2d.clearHeartIntro();
    engine2d.targetGalaxy = 0;
    engine2d.focusedPhotoIdx = -1;
  }

  // ★ 关键兼容：必须在点击事件同步调用栈最顶部发起 getUserMedia 与音频解锁，
  //   避免被 Three.js 初始化耗时截断导致 iOS Safari / Android Chrome 拦截摄像头或静音！
  const camPromise = withCamera ? gestures.start() : null;

  const track = resolveTrackId(cardData?.bgm || cardState.get().bgm || 'skyCity');
  if (!audioEngine.playing && track !== 'off') {
    audioEngine.startTrack(track, 1.5);
  }

  resumeActiveEffect();
  syncPopovers();
  showBriefWhisper(4000);
  wakeMinimalHud();

  if (camPromise) {
    const ok = await camPromise;
    document.getElementById('imm-btn-cam')?.classList.toggle('active', ok);
  }
}

function returnToLanding() {
  audioEngine.stop(0.45);
  gestures.stop();
  closeAllModals();
  document.getElementById('imm-btn-cam')?.classList.remove('active');
  document.body.classList.remove('magic-active');
  STATE.interactionEnabled = false;
  landing.show();
  resumeActiveEffect();
}

function bindMinimalHudEvents() {
  const togglePop = (id) => {
    const target = document.getElementById(id);
    const wasOpen = target?.classList.contains('open');
    document.querySelectorAll('.imm-popover').forEach((p) => p.classList.remove('open'));
    if (target && !wasOpen) {
      target.classList.add('open');
      syncPopovers();
    }
    wakeMinimalHud();
  };

  document.getElementById('imm-btn-music')?.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePop('pop-music');
  });
  document.getElementById('imm-btn-fx')?.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePop('pop-effects');
  });
  document.getElementById('imm-btn-mode')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (activeEffect === 'starlight') starlit3d.cycleMode();
    wakeMinimalHud();
  });
  document.getElementById('imm-btn-card')?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAllModals();
    envelope.reopenCard();
  });
  document.getElementById('imm-btn-photos')?.addEventListener('click', (e) => {
    e.stopPropagation();
    openPhotoDrawer();
  });
  document.getElementById('imm-btn-cam')?.addEventListener('click', async (e) => {
    e.stopPropagation();
    const ok = await gestures.toggle();
    document.getElementById('imm-btn-cam')?.classList.toggle('active', ok);
    wakeMinimalHud();
  });
  document.getElementById('imm-btn-hint')?.addEventListener('click', (e) => {
    e.stopPropagation();
    showBriefWhisper(4000);
    wakeMinimalHud();
  });
  document.getElementById('imm-btn-own')?.addEventListener('click', (e) => {
    e.stopPropagation();
    returnToLanding();
  });

  // 底部极简 3 手势胶囊既做提示也做触屏快捷切换按钮（✋ 圣诞树 / ✊ 星河 / ✌️ 切换照片）
  document.querySelectorAll('.wh-chip').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const act = btn.dataset.action;
      if (act === 'OPEN') {
        if (activeEffect === 'starlight') starlit3d.setMode('TREE');
        else engine2d.handleGestureAction('OPEN');
      } else if (act === 'FIST') {
        if (activeEffect === 'starlight') starlit3d.setMode('GALAXY');
        else engine2d.handleGestureAction('FIST');
      } else if (act === 'VICTORY') {
        if (activeEffect === 'starlight') starlit3d.stepPhoto(1, { heartIntro: true, enforceCooldown: false });
        else {
          engine2d.lastPhotoTriggerAt = 0;
          engine2d.handleGestureAction('VICTORY');
        }
      }
      showBriefWhisper(4000);
      wakeMinimalHud();
    });
  });

  // 4 套特效慢速互斥切换
  document.querySelectorAll('.pop-fx-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      activateEffect(btn.dataset.fx, false);
      closeAllModals();
    });
  });

  // 原版三曲 + 圣诞三曲 + 静音平滑切歌
  document.querySelectorAll('.pop-bgm-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const track = resolveTrackId(btn.dataset.bgm);
      userLockedTrack = track !== 'skyCity';
      audioEngine.switchTrack(track);
      cardState.update({ bgm: track });
      closeAllModals();
      syncPopovers();
    });
  });

  // 照片管理抽屉事件
  const wallInput = document.getElementById('wall-photo-input');
  document.getElementById('wall-add-btn')?.addEventListener('click', () => wallInput?.click());
  document.getElementById('wall-restore-btn')?.addEventListener('click', async () => {
    await syncPhotosEverywhere(getPresetPhotos(), !RAW_CARD_PARAM);
    showToast(t('photoRestoredToast'), 2000);
  });
  document.getElementById('wall-clear-btn')?.addEventListener('click', async () => {
    await syncPhotosEverywhere([], !RAW_CARD_PARAM);
    showToast(t('photoClearedToast'), 1800);
  });
  wallInput?.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    if (photosList.length >= MAX_PHOTOS) {
      const fn = t('photoLimitToast');
      showToast(typeof fn === 'function' ? fn(MAX_PHOTOS) : `Max ${MAX_PHOTOS}`, 2600);
      return;
    }
    const wrap = document.getElementById('wall-upload-progress');
    const fill = document.getElementById('wall-upload-fill');
    const txt = document.getElementById('wall-upload-text');
    const res = await addPhotosBatch(
      files,
      (done, total) => {
        if (wrap) wrap.hidden = false;
        if (fill) fill.style.width = `${Math.min(100, Math.round((done / total) * 100))}%`;
        const fn = t('photoUploading');
        if (txt) txt.textContent = typeof fn === 'function' ? fn(done, total) : `${done} / ${total}`;
      },
      !RAW_CARD_PARAM
    );
    if (wrap) wrap.hidden = true;
    if (res.cloudFailed > 0) {
      const detail = res.cloudErrors?.[0] ? ` (${res.cloudErrors[0]})` : '';
      const msg =
        getLang() === 'zh'
          ? `云端上传失败 ${res.cloudFailed} 张${detail}，已暂存本地预览`
          : `Cloud upload failed for ${res.cloudFailed} photo(s)${detail} — saved locally`;
      showToast(msg, 4600);
    } else if (res.addedCount) {
      const fn = t('photoAddedToast');
      showToast(typeof fn === 'function' ? fn(res.addedCount) : `+${res.addedCount}`, 2200);
    }
    if (res.overflow > 0) {
      const fn = t('photoLimitToast');
      setTimeout(() => showToast(typeof fn === 'function' ? fn(MAX_PHOTOS) : `Max ${MAX_PHOTOS}`, 2600), 800);
    }
  });

  document.querySelectorAll('.modal-close, .modal-backdrop').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target === el) closeAllModals();
    });
  });
  document.getElementById('wv-touch-btn')?.addEventListener('click', () => {
    closeAllModals();
    showToast(t('toastTouchMode'), 2400);
  });
  document.getElementById('wv-retry-btn')?.addEventListener('click', async () => {
    closeAllModals();
    const ok = await gestures.start();
    document.getElementById('imm-btn-cam')?.classList.toggle('active', ok);
  });
  document.getElementById('btn-cam-flip')?.addEventListener('click', (e) => {
    e.stopPropagation();
    gestures.flipCamera();
  });

  // 2D 轻量化画布点击与滑动交互
  const canvas = document.getElementById('scene-canvas');
  canvas?.addEventListener('pointerdown', (e) => {
    pointerDown = { x: e.clientX, y: e.clientY, t: performance.now() };
    wakeMinimalHud();
  });
  canvas?.addEventListener('pointermove', (e) => {
    if (!STATE.interactionEnabled || activeEffect === 'starlight') return;
    if (!STATE.hand.detected) {
      engine2d.setHandInput(
        (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2,
        (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2
      );
    }
    wakeMinimalHud();
  });
  canvas?.addEventListener('pointerup', (e) => {
    if (!STATE.interactionEnabled || STATE.modalOpen || activeEffect === 'starlight') return;
    if (document.querySelector('.imm-popover.open')) {
      closeAllModals();
      return;
    }
    const dx = e.clientX - pointerDown.x;
    const dy = e.clientY - pointerDown.y;
    const dt = performance.now() - pointerDown.t;
    if (dt < 550 && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      engine2d.handleSwipe(dx < 0 ? 1 : -1);
      return;
    }
    if (Math.hypot(dx, dy) < 12) {
      engine2d.handleTap(e.clientX, e.clientY);
    }
  });

  window.addEventListener('keydown', (e) => {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '')) return;
    if (e.key === 'Escape') {
      if (STATE.modalOpen) closeAllModals();
      else if (activeEffect === 'starlight') starlit3d.setMode('TREE');
      else engine2d.focusedPhotoIdx = -1;
    } else if (e.key === 'ArrowRight' && STATE.interactionEnabled) {
      if (activeEffect === 'starlight') starlit3d.stepPhoto(1);
      else engine2d.handleSwipe(1);
    } else if (e.key === 'ArrowLeft' && STATE.interactionEnabled) {
      if (activeEffect === 'starlight') starlit3d.stepPhoto(-1);
      else engine2d.handleSwipe(-1);
    }
  });
}

async function init() {
  starlit3d = new Starlit3DController(
    document.getElementById('canvas-container'),
    document.getElementById('fireworks-canvas'),
    {
      onModeChange: (mode) => {
        // 原版经典体验：自动模式下，树=天空之城、银河=卡农、回忆照片=赵海洋《瞬间的永恒》
        if (!userLockedTrack && audioEngine.playing) {
          const track = mode === 'GALAXY' ? 'canon' : mode === 'MEMORIES' ? 'eternalMoment' : 'skyCity';
          audioEngine.switchTrack(track);
        }
      },
      onActivity: () => wakeMinimalHud(),
      onClosePopovers: () => closeAllModals(),
    }
  );

  engine2d = new EffectsEngine(document.getElementById('scene-canvas'));

  const handleViewportResize = () => {
    starlit3d.resize();
    engine2d.resize();
  };
  window.addEventListener('resize', handleViewportResize);
  window.addEventListener('orientationchange', () => setTimeout(handleViewportResize, 120));

  window.__STARLIT_PERF__ = () => ({
    fps: activeEffect === 'starlight' ? starlit3d.fps : engine2d.fps,
    effect: activeEffect,
    mode3d: STATE.mode,
    heartPulse: Number(STATE.heartPulse.toFixed(3)),
    fireworksCount: starlit3d?.fireworks?.particles?.length || 0,
    heartIntro2d: Number((engine2d?.heartIntro || 0).toFixed(3)),
    focusedPhotoIdx: activeEffect === 'starlight' ? (STATE.mode === 'MEMORIES' ? STATE.photoIndex : -1) : engine2d.focusedPhotoIdx,
    photos: photosList.length,
    music: audioEngine.activeTrack,
    playing: audioEngine.playing,
  });

  if (!RAW_CARD_PARAM || RAW_CARD_PARAM === 'demo') {
    const local = await loadLocalPhotos();
    photosList = local && Array.isArray(local.photos) ? local.photos.slice(0, MAX_PHOTOS) : getPresetPhotos();
    cardState.update({ photos: photosList });
    engine2d.setPhotos(photosList);
    await starlit3d.setPhotos(photosList);
  }

  envelope = new RecipientEnvelope({
    onActivateMagic: ({ withCamera, cardData }) => enterMagicExperience({ withCamera, cardData }),
    onReturnHome: () => returnToLanding(),
  });

  landing = new LandingStudio({
    onPreviewDemo: (demoCard) => launchRecipientFlow(demoCard, false),
    onPreviewCard: (customCard) => launchRecipientFlow(customCard, false),
    onThemePreview: (themeId) => applyThemeEverywhere(themeId),
    onEffectPreview: (fx) => activateEffect(fx, false),
    onToast: (msg, dur) => showToast(msg, dur),
    getPhotos: () => photosList,
    addPhotos: (files, onProgress) => addPhotosBatch(files, onProgress, true),
    removePhoto: async (idx) => {
      await syncPhotosEverywhere(photosList.filter((_, i) => i !== idx), true);
    },
    clearPhotos: () => syncPhotosEverywhere([], true),
    restorePresets: () => syncPhotosEverywhere(getPresetPhotos(), true),
    restoreDraftPhotos: async (tokens, titles = []) => {
      if (!Array.isArray(tokens) || !tokens.length) return;
      // 若当前照片仍是默认示例图且草稿中含云端上传照片，则自动还原草稿中的云端 12 张照片及配文
      const hasCloudInDraft = tokens.some((tk) => String(tk).startsWith('c:') || String(tk).startsWith('u:'));
      const currentHasCustom = photosList.some((p) => p.kind === 'cloudinary' || p.kind === 'local');
      if (hasCloudInDraft && !currentHasCustom) {
        const hydrated = hydratePhotosFromTokens(tokens);
        if (hydrated && hydrated.length) {
          hydrated.forEach((p, idx) => {
            if (titles[idx]) p.title = titles[idx];
          });
          await syncPhotosEverywhere(hydrated, true);
        }
      }
    },
  });

  gestures = new GestureController({
    onStatus: (text, stage) => updateGestureStatusPill(text, stage),
    onToast: (msg, dur) => showToast(msg, dur),
    onDiag: () => {},
    getCurrentMode: () => {
      if (activeEffect === 'starlight') return STATE.mode;
      if (engine2d.focusedPhotoIdx >= 0) return 'MEMORIES';
      return engine2d.targetGalaxy > 0.5 ? 'GALAXY' : 'TREE';
    },
    onCameraBlocked: () => {
      document.getElementById('imm-btn-cam')?.classList.remove('active');
      syncPopovers();
      document.getElementById('webview-fallback')?.classList.add('open');
      STATE.modalOpen = true;
    },
    onAction: (action) => {
      if (activeEffect === 'starlight') starlit3d.handleGestureAction(action);
      else engine2d.handleGestureAction(action);
    },
  });

  setInterval(() => {
    if (STATE.hand.detected && STATE.interactionEnabled && activeEffect !== 'starlight') {
      engine2d.setHandInput(STATE.hand.x, STATE.hand.y);
    }
  }, 66);

  audioEngine.onStateChange = () => syncPopovers();
  onLangChange(() => syncPopovers());
  bindMinimalHudEvents();
  syncPopovers();

  if (RAW_CARD_PARAM) {
    let payload = null;
    if (RAW_CARD_PARAM === 'demo') {
      const lang = getLang();
      payload = {
        to: t('demoCardTo', lang),
        from: t('demoCardFrom', lang),
        msg: t('demoCardMsg', lang),
        postmark: t('demoPostmark', lang),
        headerStyle: URL_PARAMS.get('h') || 'mc',
        fx: URL_PARAMS.get('fx') || 'st',
        bgm: URL_PARAMS.get('bgm') || 'sc',
        lang,
        theme: resolveThemeId(URL_PARAMS.get('theme') || 'classicRed'),
      };
    } else {
      payload = await decodeCardPayload(RAW_CARD_PARAM);
    }

    if (payload) {
      await launchRecipientFlow(payload, RAW_CARD_PARAM !== 'demo');
    } else {
      await syncPhotosEverywhere(getPresetPhotos(), false);
      landing.show();
      activateEffect('starlight', true);
      showToast(t('toastInvalidLink'), 2800);
    }
  } else {
    landing.show();
    activateEffect('starlight', true);
  }
}

init().catch((err) => {
  console.error('[starlit-card] init error:', err);
});
