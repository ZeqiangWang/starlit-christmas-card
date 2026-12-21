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
import { STATE, THEMES } from './config.js';
import { audioEngine } from './audio.js';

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
    this.elMusicBadge.textContent = `♫ ${meta.sceneLabel}`;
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
    document.body.dataset.theme = this.config.theme || 'roseGold';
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
    if (!items.length) {
      grid.innerHTML =
        '<div class="empty-tip">' +
        '<p style="margin:0 0 14px">还没有上传照片，点击下方按钮即可直接从手机或电脑相册多选上传（刷新也会自动保存）。</p>' +
        '<button type="button" id="empty-upload-btn" class="btn-primary" style="padding:10px 22px;font-size:13.5px;border-radius:999px">📷 选择相册照片</button>' +
        '</div>';
      grid.querySelector('#empty-upload-btn')?.addEventListener('click', () => {
        document.getElementById('wall-photo-input')?.click();
      });
      return;
    }
    grid.innerHTML = items
      .map(
        (it, i) => `
      <div class="pw-item" data-idx="${i}">
        <button type="button" class="pw-del" data-del="${i}" aria-label="删除这张照片">×</button>
        <img src="${it.url}" alt="${esc(it.meta.title)}" loading="lazy" />
      </div>`
      )
      .join('');
    grid.querySelectorAll('.pw-del').forEach((delBtn) => {
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await this.handlers.removePhoto?.(Number(delBtn.dataset.del));
        this.renderPhotoWall();
        this.showToast('已删除该照片', 1500);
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
    this.showToast('已应用定制内容');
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
    // 欢迎入场
    document.getElementById('enter-btn')?.addEventListener('click', () => {
      document.getElementById('welcome-overlay')?.classList.add('hidden');
      this.handlers.onEnter(true);
    });
    document.getElementById('enter-touch-btn')?.addEventListener('click', () => {
      document.getElementById('welcome-overlay')?.classList.add('hidden');
      this.handlers.onEnter(false);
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
      if (bgmBtn) bgmBtn.title = on ? '暂停音乐' : '播放音乐';
      this.showToast(on ? '轻音乐已开启' : '轻音乐已暂停', 1600);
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

    // 照片墙上传、一键云端同步给对方看 & 清空
    const GH_TOKEN_KEY = 'starlit-gh-sync-token';
    const photoAddInput = document.getElementById('wall-photo-input');
    const syncPanel = document.getElementById('sync-panel');
    const tokenInput = document.getElementById('gh-token-input');
    const syncBtn = document.getElementById('wall-sync-btn');
    const syncConfirmBtn = document.getElementById('gh-sync-confirm');

    const doCloudSync = async (token) => {
      if (!syncConfirmBtn || !syncBtn) return;
      syncBtn.disabled = true;
      syncConfirmBtn.disabled = true;
      syncBtn.textContent = '☁️ 同步中…';
      syncConfirmBtn.textContent = '正在保存…';
      try {
        const count = await this.handlers.syncPhotos(token);
        localStorage.setItem(GH_TOKEN_KEY, token);
        if (syncPanel) syncPanel.hidden = true;
        this.showToast(`✅ 已保存 ${count} 张照片！约 30 秒后对方打开链接就能看到`, 4200);
      } catch (err) {
        if (syncPanel) syncPanel.hidden = false;
        this.showToast(`同步失败：${err.message || err}`, 4200);
      } finally {
        syncBtn.disabled = false;
        syncConfirmBtn.disabled = false;
        syncBtn.textContent = '☁️ 保存给对方看';
        syncConfirmBtn.textContent = '立即保存同步';
      }
    };

    document.getElementById('wall-add-btn')?.addEventListener('click', () => photoAddInput?.click());
    syncBtn?.addEventListener('click', () => {
      const savedToken = localStorage.getItem(GH_TOKEN_KEY) || '';
      if (savedToken) {
        doCloudSync(savedToken);
      } else if (syncPanel) {
        syncPanel.hidden = !syncPanel.hidden;
        if (!syncPanel.hidden && tokenInput) tokenInput.focus();
      }
    });
    syncConfirmBtn?.addEventListener('click', () => {
      const tk = tokenInput?.value.trim() || localStorage.getItem(GH_TOKEN_KEY) || '';
      if (!tk) {
        this.showToast('请先粘贴 GitHub Token');
        return;
      }
      doCloudSync(tk);
    });
    document.getElementById('gh-token-clear')?.addEventListener('click', () => {
      localStorage.removeItem(GH_TOKEN_KEY);
      if (tokenInput) tokenInput.value = '';
      this.showToast('已清除本机保存的 Token', 1800);
    });

    document.getElementById('wall-clear-btn')?.addEventListener('click', async () => {
      if (!this.handlers.getPhotos().length) return;
      await this.handlers.clearPhotos?.();
      this.renderPhotoWall();
      this.showToast('已清空全部照片（点「保存给对方看」可同步清空云端）', 2400);
    });
    photoAddInput?.addEventListener('change', async (e) => {
      const n = await this.handlers.uploadPhotos(e.target.files);
      e.target.value = '';
      if (n) {
        this.renderPhotoWall();
        this.showToast(`已上传 ${n} 张照片，点「☁️ 保存给对方看」即可同步给对方！`, 3400);
      }
    });

    // 愿望表单
    document.getElementById('wish-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('wish-input');
      const tag = document.getElementById('wish-tag').value;
      const text = input.value.trim();
      if (!text) return;
      this.wishes.unshift({ text, tag, from: this.config.recipient || '此刻' });
      this.saveWishes();
      this.renderWishes();
      input.value = '';
      this.handlers.launchWish();
      this.showToast('愿望已化作流星飞上圣诞树');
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
        playBtn.textContent = '▶ 重新播放';
      }
    };

    playBtn?.addEventListener('click', () => {
      const playing = audioEngine.toggleVoice();
      playBtn.classList.toggle('playing', playing);
      playBtn.textContent = playing ? '⏸ 暂停播放' : '▶ 继续播放';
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
    if (STATE.uiHidden) this.showToast('沉浸模式 · 按 H 或点击空白处恢复', 1800);
  }
}
