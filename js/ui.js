/**
 * 浪漫贺卡 UI 交互层：
 * - 祝福语轮播（底部柔光诗句）
 * - 照片聚焦浮层（显示标题、日期、寄语 + 上一张/下一张/关闭）
 * - 2D 照片墙弹窗（浏览所有回忆、点击飞入 3D 放大、随时加照片）
 * - 火漆信封来信弹窗（温暖信纸展开动画）
 * - 圣诞愿望墙（展示 preset + 自己写下新愿望并放飞流星）
 * - 比心解锁隐藏录音播放器（黑胶/声波动画 + 播放/暂停 + 私语字幕）
 * - 模板定制工坊（改文案、换配色、传照片、传音频/现场录音、导出/导入 JSON 配置）
 */
import { STATE, THEMES, resolveThemeId } from './config.js';
import { audioEngine } from './audio.js';
import { getLang, onLangChange, t } from './i18n.js';
import { MAX_PHOTOS } from '../src/services/photoStorage.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const WISH_STORE_KEY = 'xmas-card-wishes-v1';

export class CardUI {
  constructor(cardConfig, handlers) {
    this.config = structuredClone(cardConfig);
    this.handlers = handlers;
    this.blessingIdx = 0;
    this.blessingTimer = null;
    this.isRecording = false;
    this.toastTimer = null;
    this.wishes = this.loadWishes();

    this.cacheEls();
    this.bindEvents();
    this.applyHeaderAndBlessings();
    this.renderWishes();
    this.renderLetter();
    this.renderSecretModal();
    this.startBlessingLoop();
    this.applyHudLanguage(getLang());
    onLangChange((lang) => this.applyHudLanguage(lang));
  }

  applyHudLanguage(lang) {
    const setTxt = (id, key) => {
      const el = document.getElementById(id);
      if (el) el.textContent = t(key, lang);
    };
    const setPh = (id, key) => {
      const el = document.getElementById(id);
      if (el) el.placeholder = t(key, lang);
    };

    // 同步 4 语言选择器高亮
    document.querySelectorAll('.lang-toggle-btn').forEach((b) => {
      b.textContent = t('langToggle', lang);
    });
    document.querySelectorAll('.lang-chip').forEach((b) => {
      b.classList.toggle('active', b.dataset.lang === lang);
    });

    setTxt('dock-tree', 'dockTree');
    setTxt('dock-galaxy', 'dockGalaxy');
    setTxt('dock-memories', 'dockMemories');
    setTxt('dock-photos', 'dockPhotos');
    setTxt('dock-letter', 'dockLetter');
    setTxt('dock-wishes', 'dockWishes');
    setTxt('dock-camera', 'dockCamera');
    setTxt('dock-studio', 'dockStudio');
    setTxt('heart-hint', 'heartHint');
    setTxt('btn-view-card', 'viewCardBtn');
    setTxt('btn-make-own', 'makeOwnBtn');

    // 手势动作图例条
    setTxt('gl-prompt', 'gestureBannerPrompt');
    setTxt('gl-open-lbl', 'gestureOpenLabel');
    setTxt('gl-open-act', 'gestureOpenAct');
    setTxt('gl-fist-lbl', 'gestureFistLabel');
    setTxt('gl-fist-act', 'gestureFistAct');
    setTxt('gl-heart-lbl', 'gestureHeartLabel');
    setTxt('gl-heart-act', 'gestureHeartAct');
    setTxt('gl-swipe-lbl', 'gestureSwipeLabel');
    setTxt('gl-swipe-act', 'gestureSwipeAct');

    // 内置浏览器容错遮罩
    setTxt('wv-title', 'wvTitle');
    setTxt('wv-desc', 'wvDesc');
    setTxt('wv-step1', 'wvStep1');
    setTxt('wv-step2', 'wvStep2');
    setTxt('wv-touch-btn', 'wvContinueTouch');
    setTxt('wv-retry-btn', 'wvRetryCam');

    // 照片管理抽屉、愿望墙、语音与工坊全量 4 语言本土化（确保英文/法/西模式下零中文残留！）
    setTxt('photo-modal-title', 'photoModalTitle');
    setTxt('wall-add-btn', 'photoAddBtn');
    setTxt('wall-restore-btn', 'photoRestoreBtn');
    setTxt('wall-clear-btn', 'photoClearBtn');
    setTxt('wish-modal-title', 'wishModalTitle');
    setPh('wish-input', 'wishPlaceholder');
    setTxt('wish-submit-btn', 'wishSubmitBtn');
    setTxt('secret-title', 'secretModalTitle');
    setTxt('studio-modal-title', 'studioModalTitle');
    setTxt('st-lbl-theme', 'studioThemeLabel');
    setTxt('st-lbl-recipient', 'studioRecipientLabel');
    setTxt('st-lbl-sender', 'studioSenderLabel');
    setTxt('st-lbl-title', 'studioTitleLabel');
    setTxt('st-lbl-subtitle', 'studioSubtitleLabel');
    setTxt('st-lbl-blessings', 'studioBlessingsLabel');
    setTxt('st-lbl-ltitle', 'studioLetterTitleLabel');
    setTxt('st-lbl-lgreet', 'studioLetterGreetLabel');
    setTxt('st-lbl-lbody', 'studioLetterBodyLabel');
    setTxt('st-lbl-lsig', 'studioLetterSigLabel');
    setTxt('st-lbl-secret', 'studioSecretLabel');
    setTxt('st-apply-btn', 'studioApplyBtn');
    setTxt('st-export-btn', 'studioExportBtn');
    setTxt('st-import-btn', 'studioImportBtn');

    // 愿望标签选项同步语言
    const wishSel = document.getElementById('wish-tag');
    const wishTags = t('wishTags', lang);
    if (wishSel && Array.isArray(wishTags)) {
      wishSel.innerHTML = wishTags.map((tg) => `<option value="${esc(tg)}">${esc(tg)}</option>`).join('');
    }

    // 同步当前状态与曲目徽章语言
    if (!STATE.cameraActive) {
      const statusKey =
        STATE.mode === 'GALAXY' ? 'statusGalaxy' : STATE.mode === 'MEMORIES' ? 'statusMemories' : 'statusTree';
      this.setStatus(t(statusKey, lang));
    }
    this.updateTrackBadge({ id: STATE.activeTrack || 'skyCity' });

    // 未注入专属 ?card= 时，全部默认内容（副标题、祝福语、默认信件、默认愿望）全部同步为当前语言！
    if (!this.hasCustomRecipient) {
      this.config.subtitle = t('defaultSubtitle', lang);
      this.config.blessings = [...(t('defaultBlessings', lang) || [])];
      this.config.letter = {
        ...this.config.letter,
        title: t('defaultLetterTitle', lang),
        greeting: t('defaultLetterGreeting', lang),
        paragraphs: [...(t('defaultLetterBody', lang) || [])],
        closing: '',
        signature: t('demoCardFrom', lang),
        date: t('defaultLetterDate', lang),
      };
      if (!this.userAddedWish) {
        this.wishes = [...(t('defaultWishes', lang) || [])];
      }
      this.applyHeaderAndBlessings();
      this.renderLetter();
      this.renderWishes();
    }
    this.renderPhotoWall();
  }

  /** 将收件人专属单一数据源注入顶部、轮播祝福与信件弹窗（100% 同步无占位残留） */
  applyRecipientPayload(cardData) {
    if (!cardData) return;
    const L = cardData.lang || getLang();
    this.hasCustomRecipient = true;
    this.config.recipient = cardData.to || t('demoCardTo', L);
    this.config.sender = cardData.from || t('demoCardFrom', L);
    this.config.theme = resolveThemeId(cardData.theme || this.config.theme);
    this.config.subtitle =
      L === 'zh'
        ? `致${this.config.recipient} · 来自${this.config.sender}`
        : `${t('envelopeFor', L)} ${this.config.recipient} · ${t('envelopeFromPrefix', L)} ${this.config.sender}`;
    this.config.blessings = [...(t('defaultBlessings', L) || [])];
    this.config.letter = {
      ...this.config.letter,
      title: t('defaultLetterTitle', L),
      greeting: L === 'zh' ? `${this.config.recipient}：` : `${t('cardToPrefix', L)} ${this.config.recipient},`,
      paragraphs: String(cardData.msg || '').split(/\r?\n/).filter((l) => l.trim()),
      closing: '',
      signature: this.config.sender,
      date: cardData.postmark || t('defaultPostmark', L),
    };
    this.applyHeaderAndBlessings();
    this.renderLetter();
  }

  showWebViewFallback() {
    this.applyHudLanguage(getLang());
    document.getElementById('webview-fallback')?.classList.add('open');
  }

  hideWebViewFallback() {
    document.getElementById('webview-fallback')?.classList.remove('open');
  }

  cacheEls() {
    this.elTitle = document.getElementById('main-title');
    this.elSubtitle = document.getElementById('main-subtitle');
    this.elBlessing = document.getElementById('blessing-line');
    this.elStatus = document.getElementById('gesture-status');
    this.elMusicBadge = document.getElementById('music-badge');
    this.elHeartHint = document.getElementById('heart-hint');
    this.elHeartRing = document.getElementById('heart-progress');
    this.elGestureFx = document.getElementById('gesture-fx');
    this.elPhotoCard = document.getElementById('photo-focus-card');
    this.elPhotoDots = document.getElementById('pfc-dots');
    this.elToast = document.getElementById('toast');
    this.elDiag = document.getElementById('diag');
    this.fxTimer = null;
  }

  flashGestureFx(text) {
    if (!this.elGestureFx || !text) return;
    this.elGestureFx.textContent = text;
    this.elGestureFx.classList.add('show');
    clearTimeout(this.fxTimer);
    this.fxTimer = setTimeout(() => this.elGestureFx.classList.remove('show'), 1250);
  }

  loadWishes() {
    try {
      const saved = JSON.parse(localStorage.getItem(WISH_STORE_KEY) || '[]');
      if (Array.isArray(saved) && saved.length) return saved;
    } catch {}
    return [...(this.config.wishes || [])];
  }

  saveWishes() {
    try {
      localStorage.setItem(WISH_STORE_KEY, JSON.stringify(this.wishes));
    } catch {}
  }

  showToast(msg, duration = 2600) {
    if (!this.elToast) return;
    this.elToast.textContent = msg;
    this.elToast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.elToast.classList.remove('show'), duration);
  }

  setStatus(text) {
    if (this.elStatus) this.elStatus.textContent = text;
  }

  updateTrackBadge(meta) {
    if (!this.elMusicBadge || !meta) return;
    const id = meta.id || 'skyCity';
    const key = id === 'canon' ? 'trackCanon' : id === 'eternalMoment' ? 'trackEternal' : 'trackSkyCity';
    this.elMusicBadge.textContent = `♫ ${t(key)}`;
  }

  setDiag(text) {
    if (this.elDiag) this.elDiag.textContent = text;
  }

  updateHeartProgress(p) {
    if (!this.elHeartRing) return;
    this.elHeartRing.style.setProperty('--p', `${Math.round(p * 100)}%`);
    this.elHeartRing.classList.toggle('active', p > 0.05);
  }

  applyHeaderAndBlessings() {
    if (this.elTitle) this.elTitle.textContent = this.config.title || 'Merry Christmas';
    if (this.elSubtitle) this.elSubtitle.textContent = this.config.subtitle || '';
    this.showBlessing(0);
    document.body.dataset.theme = resolveThemeId(this.config.theme || 'classicRed');
  }

  showBlessing(idx) {
    const list = this.config.blessings || [];
    if (!this.elBlessing || !list.length) return;
    this.blessingIdx = ((idx % list.length) + list.length) % list.length;
    this.elBlessing.classList.add('fade');
    setTimeout(() => {
      if (this.elBlessing) {
        this.elBlessing.textContent = list[this.blessingIdx];
        this.elBlessing.classList.remove('fade');
      }
    }, 260);
  }

  startBlessingLoop() {
    clearInterval(this.blessingTimer);
    this.blessingTimer = setInterval(() => {
      if (!STATE.modalOpen && STATE.mode !== 'MEMORIES') {
        this.showBlessing(this.blessingIdx + 1);
      }
    }, 6200);
  }

  openModal(id) {
    document.querySelectorAll('.modal-backdrop').forEach((m) => m.classList.remove('open'));
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('open');
    STATE.modalOpen = true;
    // 打开相册、信件、愿望、定制等其他页面时，自动切换播放赵海洋《瞬间的永恒》
    audioEngine.switchTrack('eternalMoment');
    if (id === 'modal-photos') this.renderPhotoWall();
    if (id === 'modal-studio') this.fillStudioForm();
  }

  closeAllModals() {
    document.querySelectorAll('.modal-backdrop').forEach((m) => m.classList.remove('open'));
    STATE.modalOpen = false;
    // 关闭弹窗回到主场景后，平滑切回当前 3D 场景对应的轻音乐
    const sceneTrack =
      STATE.mode === 'GALAXY' ? 'canon' : STATE.mode === 'MEMORIES' ? 'eternalMoment' : 'skyCity';
    audioEngine.switchTrack(sceneTrack);
  }

  showPhotoFocus() {
    document.body.classList.add('in-memories');
  }

  hidePhotoFocus() {
    document.body.classList.remove('in-memories');
  }

  renderPhotoWall() {
    const grid = document.getElementById('photo-wall-grid');
    if (!grid) return;
    const items = this.handlers.getPhotos();
    const countBadge = document.getElementById('wall-photo-count');
    if (countBadge) countBadge.textContent = `${items.length} / ${MAX_PHOTOS}`;

    if (!items.length) {
      grid.innerHTML =
        '<div class="empty-tip">' +
        `<p style="margin:0 0 14px">${esc(t('emptyPhotosTip'))}</p>` +
        '<div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">' +
        `<button type="button" id="empty-upload-btn" class="btn-primary" style="padding:10px 20px;font-size:13px;border-radius:999px">${esc(t('emptyPhotosBtn'))}</button>` +
        `<button type="button" id="empty-restore-btn" class="btn-ghost" style="padding:10px 18px;font-size:13px;border-radius:999px">${esc(t('photoRestoreBtn'))}</button>` +
        '</div></div>';
      grid.querySelector('#empty-upload-btn')?.addEventListener('click', () => {
        document.getElementById('wall-photo-input')?.click();
      });
      grid.querySelector('#empty-restore-btn')?.addEventListener('click', async () => {
        await this.handlers.restorePresets?.();
        this.renderPhotoWall();
        this.showToast(t('photoRestoredToast'), 2000);
      });
      return;
    }
    grid.innerHTML = items
      .map(
        (it, i) => `
      <div class="pw-item" data-idx="${i}">
        <button type="button" class="pw-del" data-del="${i}" aria-label="Remove">×</button>
        <img src="${esc(it.url)}" alt="${esc(it.meta?.title || `Photo ${i + 1}`)}" loading="lazy" />
      </div>`
      )
      .join('');
    grid.querySelectorAll('.pw-del').forEach((delBtn) => {
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await this.handlers.removePhoto?.(Number(delBtn.dataset.del));
        this.renderPhotoWall();
        this.showToast(t('photoRemovedToast'), 1500);
      });
    });
    grid.querySelectorAll('.pw-item').forEach((card) => {
      card.addEventListener('click', () => {
        const idx = Number(card.dataset.idx);
        this.closeAllModals();
        this.handlers.focusPhoto(idx);
      });
    });
  }

  setDrawerUploadProgress(done, total) {
    const wrap = document.getElementById('wall-upload-progress');
    const fill = document.getElementById('wall-upload-fill');
    const txt = document.getElementById('wall-upload-text');
    if (!wrap) return;
    if (!total) {
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;
    if (fill) fill.style.width = `${Math.min(100, Math.round((done / total) * 100))}%`;
    const fn = t('photoUploading');
    if (txt) txt.textContent = typeof fn === 'function' ? fn(done, total) : `${done} / ${total}`;
  }

  renderLetter() {
    const L = this.config.letter || {};
    const title = document.getElementById('letter-title');
    const greet = document.getElementById('letter-greeting');
    const body = document.getElementById('letter-body');
    const sig = document.getElementById('letter-signature');
    const dt = document.getElementById('letter-date');
    if (title) title.textContent = L.title || '一封圣诞来信';
    if (greet) greet.textContent = L.greeting || `${this.config.recipient}：`;
    if (body) {
      body.innerHTML = (L.paragraphs || [])
        .map((p) => `<p>${esc(p)}</p>`)
        .join('');
    }
    if (sig) sig.textContent = `${L.closing ? L.closing + '　' : ''}${L.signature || this.config.sender}`;
    if (dt) dt.textContent = L.date || this.config.date;
  }

  renderWishes() {
    const list = document.getElementById('wish-list');
    if (!list) return;
    list.innerHTML = this.wishes
      .map(
        (w, idx) => `
      <div class="wish-card">
        <span class="wish-tag">${esc(w.tag || '星愿')}</span>
        <p>${esc(w.text)}</p>
        <small>${esc(w.from || '悄悄许下')}</small>
        <button type="button" class="wish-del" data-i="${idx}" aria-label="移除愿望">×</button>
      </div>`
      )
      .join('');
    list.querySelectorAll('.wish-del').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.i);
        this.wishes.splice(i, 1);
        this.saveWishes();
        this.renderWishes();
      });
    });
  }

  renderSecretModal() {
    const A = this.config.audio || {};
    const title = document.getElementById('secret-title');
    const sub = document.getElementById('secret-subtitle');
    const text = document.getElementById('secret-transcript');
    const badge = document.getElementById('secret-mode-badge');
    if (title) title.textContent = A.secretTitle || '比心解锁 · 隐藏语音';
    if (sub) sub.textContent = A.secretSubtitle || `致${this.config.recipient}`;
    if (text) text.textContent = A.secretTranscript || '';
    if (badge) {
      badge.textContent = audioEngine.voiceAudio
        ? '专属录音已加载'
        : '内置八音盒旋律演示（可在「定制」里录音或上传语音）';
    }
  }

  /** 触发比心解锁仪式（手势比心 or 点击解锁） */
  unlockSecretVoice(viaGesture = false) {
    const firstTime = !STATE.heartUnlocked;
    STATE.heartUnlocked = true;
    STATE.heartPulse = 1.0;

    if (this.elHeartHint) {
      this.elHeartHint.textContent = '💗 语音已解锁 · 点击重听';
      this.elHeartHint.classList.add('unlocked');
    }

    this.renderSecretModal();
    this.openModal('modal-secret');
    this.handlers.onHeartUnlock();

    if (firstTime) {
      this.showToast(viaGesture ? '检测到比心 · 隐藏语音已为你解锁' : '隐藏语音已解锁，愿你听见这份心意', 3400);
    }

    const playBtn = document.getElementById('secret-play-btn');
    audioEngine.playVoice();
    if (playBtn) {
      playBtn.classList.add('playing');
      playBtn.textContent = '⏸ 暂停播放';
    }
  }

  fillStudioForm() {
    document.getElementById('st-recipient').value = this.config.recipient || '';
    document.getElementById('st-sender').value = this.config.sender || '';
    document.getElementById('st-title').value = this.config.title || '';
    document.getElementById('st-subtitle').value = this.config.subtitle || '';
    document.getElementById('st-blessings').value = (this.config.blessings || []).join('\n');
    document.getElementById('st-letter-title').value = this.config.letter?.title || '';
    document.getElementById('st-letter-greeting').value = this.config.letter?.greeting || '';
    document.getElementById('st-letter-body').value = (this.config.letter?.paragraphs || []).join('\n\n');
    document.getElementById('st-letter-sig').value = this.config.letter?.signature || '';
    document.getElementById('st-secret-text').value = this.config.audio?.secretTranscript || '';

    document.querySelectorAll('.theme-chip').forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.theme === this.config.theme);
    });
  }

  applyStudioForm() {
    this.config.recipient = document.getElementById('st-recipient').value.trim() || '亲爱的你';
    this.config.sender = document.getElementById('st-sender').value.trim() || '惦记你的人';
    this.config.title = document.getElementById('st-title').value.trim() || 'Merry Christmas';
    this.config.subtitle = document.getElementById('st-subtitle').value.trim();

    const bl = document.getElementById('st-blessings').value.split('\n').map((s) => s.trim()).filter(Boolean);
    if (bl.length) this.config.blessings = bl;

    this.config.letter = {
      ...this.config.letter,
      title: document.getElementById('st-letter-title').value.trim() || '一封圣诞来信',
      greeting: document.getElementById('st-letter-greeting').value.trim() || `${this.config.recipient}：`,
      paragraphs: document
        .getElementById('st-letter-body')
        .value.split(/\n{2,}/)
        .map((s) => s.trim())
        .filter(Boolean),
      signature: document.getElementById('st-letter-sig').value.trim() || this.config.sender,
    };

    this.config.audio = {
      ...this.config.audio,
      secretTranscript: document.getElementById('st-secret-text').value.trim(),
      secretSubtitle: `致${this.config.recipient} · 圣诞夜私语`,
    };

    this.applyHeaderAndBlessings();
    this.renderLetter();
    this.renderSecretModal();
    this.showToast(t('studioApplyToast'));
  }

  exportConfigJson() {
    this.applyStudioForm();
    const blob = new Blob([JSON.stringify(this.config, null, 2)], { type: 'application/json;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `christmas-card-${(this.config.recipient || 'config').replace(/[\\/:*?"<>|]/g, '')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    this.showToast('已导出配置 JSON，替换到新贺卡中即可复用');
  }

  bindEvents() {
    // 欢迎入场（兼容旧 DOM 如存在）
    document.getElementById('enter-btn')?.addEventListener('click', () => {
      document.getElementById('welcome-overlay')?.classList.add('hidden');
      this.handlers.onEnter(true);
    });
    document.getElementById('enter-touch-btn')?.addEventListener('click', () => {
      document.getElementById('welcome-overlay')?.classList.add('hidden');
      this.handlers.onEnter(false);
    });

    // 右上角「查看贺卡」与「制作我的贺卡」
    document.getElementById('btn-view-card')?.addEventListener('click', () => {
      this.handlers.onViewCard?.();
    });
    document.getElementById('btn-make-own')?.addEventListener('click', () => {
      this.handlers.onReturnLanding?.();
    });

    // 内置浏览器容错遮罩按钮
    document.getElementById('wv-touch-btn')?.addEventListener('click', () => {
      this.hideWebViewFallback();
      this.showToast(t('toastTouchMode'), 2600);
    });
    document.getElementById('wv-retry-btn')?.addEventListener('click', () => {
      this.hideWebViewFallback();
      this.handlers.retryCamera?.();
    });

    // 手势动作图例条关闭按钮
    document.getElementById('gl-dismiss')?.addEventListener('click', () => {
      document.getElementById('gesture-legend')?.classList.add('dismissed');
    });

    // 关闭弹窗
    document.querySelectorAll('.modal-close, .modal-backdrop').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target === el) this.closeAllModals();
      });
    });

    // 底部交互 Dock
    document.getElementById('dock-tree')?.addEventListener('click', () => this.handlers.setMode('TREE'));
    document.getElementById('dock-galaxy')?.addEventListener('click', () => this.handlers.setMode('GALAXY'));
    document.getElementById('dock-memories')?.addEventListener('click', () => this.handlers.onHeartMemories());
    document.getElementById('dock-photos')?.addEventListener('click', () => this.openModal('modal-photos'));
    document.getElementById('dock-letter')?.addEventListener('click', () => {
      this.renderLetter();
      this.openModal('modal-letter');
    });
    document.getElementById('dock-wishes')?.addEventListener('click', () => {
      this.renderWishes();
      this.openModal('modal-wishes');
    });
    document.getElementById('dock-camera')?.addEventListener('click', () => this.handlers.toggleCamera());
    document.getElementById('btn-cam-flip')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.handlers.flipCamera?.();
    });
    document.getElementById('dock-studio')?.addEventListener('click', () => this.openModal('modal-studio'));

    // 右上角音乐按钮 & 顶部曲目徽章均可一键切换静音/播放
    const bgmBtn = document.getElementById('btn-bgm');
    const toggleMusic = () => {
      const on = audioEngine.toggleBgm();
      bgmBtn?.classList.toggle('active', on);
      if (bgmBtn) bgmBtn.title = on ? t('toastBgmOn') : t('toastBgmOff');
      this.showToast(on ? t('toastBgmOn') : t('toastBgmOff'), 1600);
    };
    bgmBtn?.addEventListener('click', toggleMusic);
    this.elMusicBadge?.addEventListener('click', toggleMusic);
    document.getElementById('btn-hide')?.addEventListener('click', () => this.toggleUIHidden());

    // 手机端点击顶部状态胶囊即可开关实时手势诊断面板（无需按 D 键）
    this.elStatus?.addEventListener('click', () => {
      document.body.classList.toggle('show-diag');
    });

    // 点击底部祝福语切换下一句
    this.elBlessing?.addEventListener('click', () => this.showBlessing(this.blessingIdx + 1));

    // 比心提示胶囊点击直接触发烟花 + 记忆照片画廊
    this.elHeartHint?.addEventListener('click', () => this.handlers.onHeartMemories());

    // 回忆照片模式左右边缘极简翻页箭头
    document.getElementById('mem-prev')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.handlers.stepPhoto(-1);
    });
    document.getElementById('mem-next')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.handlers.stepPhoto(1);
    });

    // 照片抽屉：添加（最多 12 张带进度）、恢复示例图、清空
    const photoAddInput = document.getElementById('wall-photo-input');
    document.getElementById('wall-add-btn')?.addEventListener('click', () => photoAddInput?.click());
    document.getElementById('wall-restore-btn')?.addEventListener('click', async () => {
      await this.handlers.restorePresets?.();
      this.renderPhotoWall();
      this.showToast(t('photoRestoredToast'), 2000);
    });
    document.getElementById('wall-clear-btn')?.addEventListener('click', async () => {
      if (!this.handlers.getPhotos().length) return;
      await this.handlers.clearPhotos?.();
      this.renderPhotoWall();
      this.showToast(t('photoClearedToast'), 2000);
    });
    photoAddInput?.addEventListener('change', async (e) => {
      const files = e.target.files;
      e.target.value = '';
      if (!files?.length) return;
      const current = this.handlers.getPhotos().length;
      if (current >= MAX_PHOTOS) {
        const fn = t('photoLimitToast');
        this.showToast(typeof fn === 'function' ? fn(MAX_PHOTOS) : `Max ${MAX_PHOTOS}`, 2800);
        return;
      }
      const res = await this.handlers.uploadPhotos(files, (done, total) => {
        this.setDrawerUploadProgress(done, total);
      });
      this.setDrawerUploadProgress(0, 0);
      if (res?.addedCount) {
        this.renderPhotoWall();
        const fn = t('photoAddedToast');
        this.showToast(typeof fn === 'function' ? fn(res.addedCount) : `+${res.addedCount}`, 2600);
      }
      if (res?.overflow > 0) {
        const fn = t('photoLimitToast');
        setTimeout(() => this.showToast(typeof fn === 'function' ? fn(MAX_PHOTOS) : `Max ${MAX_PHOTOS}`, 2800), 900);
      }
    });

    // 愿望表单
    document.getElementById('wish-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('wish-input');
      const tag = document.getElementById('wish-tag').value;
      const text = input.value.trim();
      if (!text) return;
      this.userAddedWish = true;
      this.wishes.unshift({ text, tag, from: this.config.recipient || t('demoCardFrom') });
      this.saveWishes();
      this.renderWishes();
      input.value = '';
      this.handlers.launchWish();
      this.showToast(t('wishSentToast'));
    });

    // 隐藏语音播放控制
    const playBtn = document.getElementById('secret-play-btn');
    const progBar = document.getElementById('secret-progress-bar');
    const timeLabel = document.getElementById('secret-time');

    const fmt = (sec) => {
      const s = Math.max(0, Math.floor(sec || 0));
      return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    };

    audioEngine.onVoiceProgress = (ratio, cur, dur) => {
      if (progBar) progBar.style.width = `${Math.round(ratio * 100)}%`;
      if (timeLabel) timeLabel.textContent = `${fmt(cur)} / ${fmt(dur)}`;
    };
    audioEngine.onVoiceEnd = () => {
      if (playBtn) {
        playBtn.classList.remove('playing');
        playBtn.textContent = t('secretReplayBtn');
      }
    };

    playBtn?.addEventListener('click', () => {
      const playing = audioEngine.toggleVoice();
      playBtn.classList.toggle('playing', playing);
      playBtn.textContent = playing ? t('secretPauseBtn') : t('secretResumeBtn');
    });

    // 定制工坊：主题切换
    document.querySelectorAll('.theme-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const id = chip.dataset.theme;
        if (!THEMES[id]) return;
        this.config.theme = id;
        document.body.dataset.theme = id;
        document.querySelectorAll('.theme-chip').forEach((c) => c.classList.toggle('active', c === chip));
        this.handlers.setTheme(id);
      });
    });

    document.getElementById('st-apply-btn')?.addEventListener('click', () => this.applyStudioForm());
    document.getElementById('st-export-btn')?.addEventListener('click', () => this.exportConfigJson());

    // 导入 JSON 配置
    const importInput = document.getElementById('st-import-input');
    document.getElementById('st-import-btn')?.addEventListener('click', () => importInput?.click());
    importInput?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      e.target.value = '';
      if (!f) return;
      try {
        const parsed = JSON.parse(await f.text());
        this.config = { ...this.config, ...parsed };
        this.wishes = [...(this.config.wishes || [])];
        this.applyHeaderAndBlessings();
        this.renderLetter();
        this.renderWishes();
        this.renderSecretModal();
        this.fillStudioForm();
        if (this.config.theme) this.handlers.setTheme(this.config.theme);
        if (Array.isArray(this.config.photos)) await this.handlers.reloadPhotos(this.config.photos);
        this.showToast('已导入模板配置');
      } catch {
        this.showToast('配置文件格式有误，请检查 JSON');
      }
    });

    // 上传照片（工坊）
    document.getElementById('st-photo-input')?.addEventListener('change', async (e) => {
      const n = await this.handlers.uploadPhotos(e.target.files);
      e.target.value = '';
      if (n) this.showToast(`已添加 ${n} 张照片`);
    });

    // 分别上传三首场景轻音乐（天空之城 / 卡农 / 瞬间的永恒）与隐藏语音
    [
      ['st-bgm-skycity', 'skyCity', '《天空之城》'],
      ['st-bgm-canon', 'canon', '《卡农》'],
      ['st-bgm-eternal', 'eternalMoment', '《瞬间的永恒》'],
    ].forEach(([elId, trackId, label]) => {
      document.getElementById(elId)?.addEventListener('change', (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        audioEngine.setTrackSrc(trackId, URL.createObjectURL(f));
        this.showToast(`已替换${label}音频：${f.name}`);
      });
    });
    document.getElementById('st-voice-input')?.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      e.target.value = '';
      if (!f) return;
      audioEngine.setVoiceSrc(URL.createObjectURL(f));
      this.renderSecretModal();
      this.showToast(`已设置隐藏语音：${f.name}`);
    });

    // 浏览器内直接录制隐藏语音
    const recBtn = document.getElementById('st-record-btn');
    recBtn?.addEventListener('click', async () => {
      if (this.isRecording) {
        const res = await audioEngine.stopRecording();
        this.isRecording = false;
        recBtn.classList.remove('recording');
        recBtn.textContent = '🎙 重新录制隐藏语音';
        if (res) {
          this.renderSecretModal();
          this.showToast('录音已保存！试着比个心听听看');
        }
      } else {
        try {
          await audioEngine.startRecording();
          this.isRecording = true;
          recBtn.classList.add('recording');
          recBtn.textContent = '⏹ 正在录音…点击停止';
        } catch (err) {
          this.showToast(err.message || '无法开启麦克风录音');
        }
      }
    });
  }

  toggleUIHidden(force) {
    STATE.uiHidden = typeof force === 'boolean' ? force : !STATE.uiHidden;
    document.body.classList.toggle('ui-hidden', STATE.uiHidden);
    if (STATE.uiHidden) this.showToast(t('toastUiHidden'), 1800);
  }
}
