/**
 * 默认首页（展示、4 语言切换、4 套场景、12 张照片管理、邮件发信与商业解锁）控制器：
 * - 单一数据源同步：所有文字（to/from/msg/postmark/header/theme/lang）与 12 张照片列表实时联动预览与分享链接
 * - 12 张照片管理：多选上传、桌面拖拽、手机相册选取、并发 3 路上传进度条、单张删除、清空、恢复示例图
 * - 紧凑编码防爆长：Cloudinary 仅存 public_id，示例图存 p1..p5，杜绝 Base64 撑爆 URL
 * - Email 直接发送火漆信封（支持 EmailJS/API 直发 + 一键系统邮箱 / Gmail 网页版）
 */
import { COMMERCE_CONFIG } from '../src/config/commerce.js';
import { encodeCardPayload, verifyAccessCode } from './codec.js';
import {
  getLang,
  setLang,
  toggleLang,
  onLangChange,
  t,
  SUPPORTED_LANGS,
  MESSAGE_TEMPLATES,
  getCardHeaderBadge,
} from './i18n.js';
import { resolveThemeId } from './config.js';
import { cardState, resolveEffectId, effectToShortCode } from './card-state.js';
import { resolveTrackId, trackToShortCode } from '../src/config/audio.js';
import {
  MAX_PHOTOS,
  isCloudinaryConfigured,
  serializePhotosForUrl,
} from '../src/services/photoStorage.js';
import {
  SUPPORT_EMAIL,
  isValidEmail,
  sendEnvelopeEmail,
  buildMailtoUrl,
  buildGmailUrl,
  buildSupportMailtoUrl,
} from '../src/services/emailService.js';
import {
  buildInviteMessage,
  buildPosterCaption,
  buildInviteSubject,
} from '../src/services/inviteCopy.js';
import { generateLetterPoster } from '../src/services/letterPoster.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class LandingStudio {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    // { onPreviewDemo, onPreviewCard, onThemePreview, onToast, getPhotos, addPhotos, removePhoto, clearPhotos, restorePresets }
    this.root = document.getElementById('landing-view');
    this.payModal = document.getElementById('modal-unlock');
    this.supportModal = document.getElementById('modal-support');
    this.resultBox = document.getElementById('generated-box');
    this.unlocked = this.readUnlockedState();
    this.currency = this.detectDefaultCurrency(getLang());
    this.currencyUserTouched = false;
    this.lastGeneratedUrl = '';
    this.lastPayload = null;
    this.lastPoster = null;
    this.posterSeq = 0;
    this.posterDebounceTimer = null;
    this.draftSaveTimer = null;
    this.inviteBtnResetTimer = null;
    this.pollTimer = null;
    this.paypalRenderedCurrency = null;
    this.paypalSdkPromise = null;
    this.paypalSdkCurrency = null;
    this._paymentSuccessBusy = false;

    this.bindEvents();
    this.restoreFormDraft();
    this.applyLanguage(getLang());
    this.renderPhotoGrid();
    this.checkAutoUnlockFromUrl();
    this.bindCrossTabUnlockSync();
    onLangChange((lang) => {
      if (lang === 'zh') {
        this.currency = 'CNY';
      } else if (this.currency === 'CNY' || !this.currencyUserTouched) {
        this.currency = this.detectDefaultCurrency(lang);
      }
      this.applyLanguage(lang);
      this.renderPhotoGrid();
    });
  }

  /**
   * 跨标签页实时同步解锁状态：
   * 买家在原标签页点击 Ko-fi 去新标签页付款，并在新标签页点回跳链接解锁后，
   * 原标签页监听 storage 事件立即同步为已解锁、关闭弹窗并滚动到生成按钮！
   */
  bindCrossTabUnlockSync() {
    window.addEventListener('storage', (e) => {
      const key = COMMERCE_CONFIG.UNLOCK_STORAGE_KEY || 'xmas_card_unlocked';
      const legacyKey = COMMERCE_CONFIG.LEGACY_UNLOCK_STORAGE_KEY || 'starlit-xmas-commerce-unlocked-v1';
      if (e.key !== key && e.key !== legacyKey) return;
      if (e.newValue === 'true' || e.newValue === '1') {
        if (this.unlocked) return;
        this.handlePaymentSuccess('sync', { restoreDraft: false });
      }
    });
  }

  /**
   * 统一「支付成功 → 自动解锁 → 直达成品页」核心状态流：
   * 兼容 wechat / paypal / stripe / gumroad / unlock / code / sync 全渠道：
   * 1. 立即写入 xmas_card_unlocked = true，完整保留当前表单文字与 12 张 Cloudinary 照片；
   * 2. 自动关闭支付弹窗并弹出节日成功提示；
   * 3. 若已填写祝福语（或收件人/寄件人），自动生成 ?card= 专属链接与 1080×1440 高清火漆信件海报并平滑滚动到成品区；
   *    若必填祝福语尚空，平滑滚动到编辑区并脉冲高亮已解锁的「生成专属贺卡」按钮。
   */
  async handlePaymentSuccess(provider = 'payment', { restoreDraft = false } = {}) {
    if (this._paymentSuccessBusy) return;
    this._paymentSuccessBusy = true;
    try {
      this.stopPayPolling();
      this.saveUnlockedState();
      if (restoreDraft) {
        this.restoreFormDraft({ silent: true });
      } else {
        this.saveFormDraft({ pendingCheckout: false });
      }
      this.clearPendingCheckoutFlag();
      this.updateMsgCounter();
      this.renderPhotoGrid();
      this.syncUnlockButtons();
      this.closePayModal();

      const lang = getLang();
      const data = this.readFormData();
      const hasRequiredMsg = Boolean(data.msg);

      if (hasRequiredMsg) {
        this.callbacks.onToast?.(t('paySuccessReady', lang), 4200);
        await this.generateShareLink({ fromPaymentSuccess: true });
        if (this.resultBox) {
          this.resultBox.classList.remove('result-ready-glow');
          void this.resultBox.offsetWidth;
          this.resultBox.classList.add('result-ready-glow');
          setTimeout(() => {
            this.resultBox?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 80);
        }
      } else {
        this.callbacks.onToast?.(t('paySuccessNeedForm', lang), 4200);
        const ctaBtn = document.getElementById('btn-generate-card');
        const msgInput = document.getElementById('inp-msg');
        setTimeout(() => {
          (msgInput || ctaBtn)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          if (ctaBtn) {
            ctaBtn.classList.remove('unlock-ready-pulse');
            void ctaBtn.offsetWidth;
            ctaBtn.classList.add('unlock-ready-pulse');
            setTimeout(() => ctaBtn.classList.remove('unlock-ready-pulse'), 3000);
          }
        }, 120);
      }

      if (provider) {
        try {
          window.dispatchEvent(new CustomEvent('starlit:payment-success', { detail: { provider } }));
        } catch {}
      }
    } finally {
      this._paymentSuccessBusy = false;
    }
  }

  scheduleDraftSave() {
    clearTimeout(this.draftSaveTimer);
    this.draftSaveTimer = setTimeout(() => {
      this.saveFormDraft({ pendingCheckout: false });
    }, 260);
  }

  /**
   * 付款前强制持久化保存草稿到 localStorage['xmas_card_draft_v1']：
   * 包含 To/From/Message/邮戳/顶部标题/主题/特效/音乐/语言 以及 12 张照片短路径与配文，
   * 买家从 Ko-fi / Stripe / 爱发电跳回或刷新页面后 100% 自动恢复！
   */
  saveFormDraft({ pendingCheckout = false } = {}) {
    try {
      const data = this.readFormData();
      const draftKey = COMMERCE_CONFIG.DRAFT_STORAGE_KEY || 'xmas_card_draft_v1';
      localStorage.setItem(
        draftKey,
        JSON.stringify({
          to: data.to,
          from: data.from,
          msg: data.msg,
          postmark: data.postmark,
          headerStyle: data.headerStyle,
          fx: data.fx,
          bgm: data.bgm,
          lang: data.lang,
          theme: data.theme,
          photoTokens: data.photoTokens || [],
          photoTitles: (data.photos || []).slice(0, 12).map((p) => String(p?.title || '')),
          pendingCheckout: Boolean(pendingCheckout),
          savedAt: Date.now(),
        })
      );
    } catch {}
  }

  clearPendingCheckoutFlag() {
    try {
      const draftKey = COMMERCE_CONFIG.DRAFT_STORAGE_KEY || 'xmas_card_draft_v1';
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d.pendingCheckout) {
        d.pendingCheckout = false;
        localStorage.setItem(draftKey, JSON.stringify(d));
      }
    } catch {}
  }

  restoreFormDraft({ silent = false } = {}) {
    try {
      const draftKey = COMMERCE_CONFIG.DRAFT_STORAGE_KEY || 'xmas_card_draft_v1';
      const raw =
        localStorage.getItem(draftKey) ||
        localStorage.getItem('starlit-xmas-checkout-draft-v2') ||
        sessionStorage.getItem('starlit-xmas-form-draft-v1');
      if (!raw) return false;
      const d = JSON.parse(raw);
      const setVal = (id, v) => {
        const el = document.getElementById(id);
        if (el && v !== undefined && v !== null && v !== '') el.value = v;
      };
      setVal('inp-to', d.to);
      setVal('inp-from', d.from);
      setVal('inp-msg', d.msg);
      setVal('inp-postmark', d.postmark);
      setVal('inp-header-style', d.headerStyle);
      setVal('inp-effect-style', d.fx);
      setVal('inp-bgm-style', d.bgm);
      setVal('inp-card-lang', d.lang);
      if (d.theme) {
        const themeId = resolveThemeId(d.theme);
        document.querySelectorAll('.ld-theme-btn').forEach((b) => {
          b.classList.toggle('active', b.dataset.theme === themeId);
        });
        document.body.dataset.theme = themeId;
        this.callbacks.onThemePreview?.(themeId);
      }
      if (d.fx) {
        this.callbacks.onEffectPreview?.(resolveEffectId(d.fx));
      }
      if (Array.isArray(d.photoTokens) && d.photoTokens.length) {
        this.callbacks.restoreDraftPhotos?.(d.photoTokens, d.photoTitles || []);
      }
      const hasAutoUnlockParam = /[?&](unlock|code|checkout_session_id|session_id|payment|token)=/i.test(location.search);
      if (!silent && !hasAutoUnlockParam && d.pendingCheckout && !this.unlocked && d.msg) {
        setTimeout(() => {
          if (!this.unlocked) {
            this.callbacks.onToast?.(t('payDraftRestored', getLang()), 3400);
          }
        }, 420);
      }
      return true;
    } catch {
      return false;
    }
  }

  /** 智能识别默认币种：中文→¥4.99 CNY；欧洲时区（Europe/*）→€1.99 EUR；北美及其他→$1.99 USD */
  detectDefaultCurrency(lang) {
    if (lang === 'zh') return 'CNY';
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      if (tz.startsWith('Europe/')) return 'EUR';
    } catch {}
    if (lang === 'fr' || lang === 'es') return 'EUR';
    return 'USD';
  }

  /** 动态加载 Gumroad Overlay 脚本（仅当配置了 GUMROAD_OVERLAY: true 且使用 gumroad.com 链接时） */
  ensureGumroadOverlayScript() {
    if (document.getElementById('gumroad-overlay-script')) return;
    const s = document.createElement('script');
    s.id = 'gumroad-overlay-script';
    s.src = 'https://gumroad.com/js/gumroad.js';
    s.async = true;
    document.head.appendChild(s);
  }

  /** 动态加载 PayPal JS SDK（仅在配置了 PAYPAL_CLIENT_ID 或页面已注入 window.paypal 时启用） */
  loadPayPalSdk(currency = 'USD') {
    const curr = currency === 'EUR' ? 'EUR' : 'USD';
    if (window.paypal && typeof window.paypal.Buttons === 'function') {
      return Promise.resolve(window.paypal);
    }
    const clientId = String(COMMERCE_CONFIG.PAYPAL_CLIENT_ID || '').trim();
    if (!clientId) return Promise.resolve(null);

    if (this.paypalSdkPromise && this.paypalSdkCurrency === curr) {
      return this.paypalSdkPromise;
    }

    const oldScript = document.getElementById('paypal-js-sdk');
    if (oldScript) oldScript.remove();

    this.paypalSdkCurrency = curr;
    this.paypalSdkPromise = new Promise((resolve) => {
      const s = document.createElement('script');
      s.id = 'paypal-js-sdk';
      s.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=${encodeURIComponent(curr)}&intent=capture`;
      s.async = true;
      s.onload = () => resolve(window.paypal || null);
      s.onerror = () => resolve(null);
      document.head.appendChild(s);
    });
    return this.paypalSdkPromise;
  }

  /** 渲染海外版 PayPal 嵌入式按钮（onApprove 捕获 status === 'COMPLETED' 后自动调用 handlePaymentSuccess('paypal')） */
  async renderPayPalButtons(currency = this.currency) {
    const container = document.getElementById('paypal-buttons-container');
    if (!container) return;

    if (currency === 'CNY') {
      container.hidden = true;
      return;
    }

    const curr = currency === 'EUR' ? 'EUR' : 'USD';
    const hasInjectedSdk = Boolean(window.paypal && typeof window.paypal.Buttons === 'function');
    const hasClientId = Boolean(String(COMMERCE_CONFIG.PAYPAL_CLIENT_ID || '').trim());
    if (!hasInjectedSdk && !hasClientId) {
      container.hidden = true;
      return;
    }

    const sdk = await this.loadPayPalSdk(curr);
    if (!sdk || typeof sdk.Buttons !== 'function') {
      container.hidden = true;
      return;
    }

    container.hidden = false;
    if (this.paypalRenderedCurrency === curr && container.childElementCount > 0) {
      return;
    }

    container.innerHTML = '';
    this.paypalRenderedCurrency = curr;
    const returnUrl = `${window.location.origin}/?payment=paypal_success`;
    const cancelUrl = `${window.location.origin}/`;

    try {
      sdk
        .Buttons({
          style: {
            layout: 'vertical',
            color: 'gold',
            shape: 'pill',
            label: 'paypal',
            height: 42,
          },
          createOrder: (_data, actions) => {
            this.saveFormDraft({ pendingCheckout: true });
            return actions.order.create({
              purchase_units: [
                {
                  description: 'Starlit 3D Wax-Sealed Christmas Card · Personal Keepsake Pass',
                  amount: {
                    currency_code: curr,
                    value: '1.99',
                  },
                },
              ],
              application_context: {
                brand_name: 'Starlit Christmas Card',
                user_action: 'PAY_NOW',
                return_url: returnUrl,
                cancel_url: cancelUrl,
              },
            });
          },
          onApprove: async (_data, actions) => {
            const errEl = document.getElementById('pay-error');
            try {
              const details = await actions.order.capture();
              const status = String(details?.status || '').toUpperCase();
              if (status === 'COMPLETED') {
                await this.handlePaymentSuccess('paypal');
              } else if (errEl) {
                errEl.textContent = `PayPal status: ${status || 'PENDING'}`;
              }
            } catch (err) {
              console.error('[paypal] capture failed:', err);
              if (errEl) errEl.textContent = err?.message || 'PayPal capture failed — please try again.';
            }
          },
          onError: (err) => {
            console.warn('[paypal] button error:', err);
          },
        })
        .render('#paypal-buttons-container');
    } catch (err) {
      console.warn('[paypal] render skipped:', err);
      container.hidden = true;
    }
  }

  /**
   * 付款成功自动跳回免输码解锁：
   * 1. PayPal 跳转回跳：?payment=paypal_success（或 ?token=<ORDER_ID>），经 /api/verify-paypal 核验并自动进入成品页
   * 2. Stripe Payment Link 回跳：?checkout_session_id=cs_...（经 /api/verify-stripe 服务端验单）
   * 3. 通用卡密回跳：?unlock=<有效卡密>（验证 SHA-256 后立即清除地址栏参数并自动进入成品页）
   */
  async checkAutoUnlockFromUrl() {
    try {
      const params = new URLSearchParams(location.search);
      const apiBase = (COMMERCE_CONFIG.AUTO_PAY_API_BASE || '').replace(/\/+$/, '');
      const cleanParamsAndReplace = (keys) => {
        keys.forEach((k) => params.delete(k));
        const nextQuery = params.toString();
        const cleanUrl = `${location.pathname}${nextQuery ? '?' + nextQuery : ''}${location.hash}`;
        window.history.replaceState(null, '', cleanUrl);
      };

      // 方案 1：PayPal 外部跳转结账回跳（return_url = `${origin}/?payment=paypal_success`）
      const paymentParam = params.get('payment');
      const paypalToken = params.get('token') || '';
      const isPayPalReturn =
        paymentParam === 'paypal_success' ||
        Boolean(paypalToken && (params.get('PayerID') || paymentParam === 'paypal'));
      if (isPayPalReturn) {
        let verified = false;
        if (paypalToken) {
          try {
            const ppRes = await fetch(
              `${apiBase}/api/verify-paypal?token=${encodeURIComponent(paypalToken)}`
            );
            if (ppRes.ok) {
              const ppData = await ppRes.json();
              if (ppData?.paid || String(ppData?.status || '').toUpperCase() === 'COMPLETED') {
                verified = true;
              }
            }
          } catch (err) {
            console.warn('[paypal] return verify skipped:', err);
          }
        }
        cleanParamsAndReplace(['payment', 'token', 'PayerID']);
        if (verified) {
          await this.handlePaymentSuccess('paypal', { restoreDraft: true });
          return;
        }
      }

      // 方案 2：Stripe Payment Link 付款后自动回跳验证
      const stripeSession = params.get('checkout_session_id') || params.get('session_id');
      if (stripeSession) {
        try {
          const stRes = await fetch(`${apiBase}/api/verify-stripe?session_id=${encodeURIComponent(stripeSession)}`);
          const stData = await stRes.json();
          if (stData?.paid) {
            cleanParamsAndReplace(['checkout_session_id', 'session_id']);
            await this.handlePaymentSuccess('stripe', { restoreDraft: true });
            return;
          }
        } catch (err) {
          console.warn('[stripe] auto-verify skipped:', err);
        }
      }

      if (params.get('preview_pay') === '1') {
        setTimeout(() => this.openPayModal(), 160);
      }

      // 方案 3：通用 ?unlock=<CODE> 一键回跳自动解锁（兼容 ?lang=en&unlock=... 任意参数组合）
      const token = params.get('unlock') || params.get('code');
      if (!token) return;
      const ok = await verifyAccessCode(token, COMMERCE_CONFIG.VALID_CODE_HASHES);
      if (ok) {
        cleanParamsAndReplace(['unlock', 'code']);
        await this.handlePaymentSuccess('unlock', { restoreDraft: true });
      }
    } catch {}
  }

  renderPricingCard(lang = getLang()) {
    // 中文模式锁定人民币，海外模式（EN/FR/ES）在 EUR/USD 间切换
    if (lang === 'zh') {
      this.currency = 'CNY';
    } else if (this.currency === 'CNY') {
      this.currency = this.detectDefaultCurrency(lang);
    }

    const pricing = COMMERCE_CONFIG.PRICING?.[this.currency] || COMMERCE_CONFIG.PRICING?.USD;
    if (!pricing) return;

    const switcher = document.getElementById('pay-overseas-switcher');
    if (switcher) switcher.hidden = lang === 'zh' || this.currency === 'CNY';

    document.querySelectorAll('.pay-curr-tab').forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.currency === this.currency);
    });

    const badgeEl = document.getElementById('pay-flash-badge');
    const priceEl = document.getElementById('pay-price');
    const origEl = document.getElementById('pay-orig-price');
    const saveEl = document.getElementById('pay-save-pill');
    const noteEl = document.getElementById('pay-note');
    const buyLink = document.getElementById('pay-buy-link');
    const kofiNoteEl = document.getElementById('pay-kofi-note');
    const trustEl = document.getElementById('pay-trust-badges');
    const scanRow = document.getElementById('pay-scan-row');
    const paypalDetails = document.getElementById('pay-paypal-details');
    const paypalImg = document.getElementById('pay-paypal-qr-img');
    const paypalToggle = document.getElementById('pay-paypal-toggle');
    const paypalHint = document.getElementById('pay-paypal-hint');

    if (badgeEl) badgeEl.textContent = pricing.badge?.[lang] || pricing.badge?.en || '';
    if (priceEl) priceEl.textContent = pricing.price;
    if (origEl) origEl.textContent = pricing.origPrice;
    if (saveEl) saveEl.textContent = pricing.saveText?.[lang] || pricing.saveText?.en || '';
    if (noteEl) noteEl.textContent = COMMERCE_CONFIG[pricing.noteKey] || '';

    // 价值清单文案
    const setTxt = (id, key) => {
      const el = document.getElementById(id);
      if (el) el.textContent = t(key, lang);
    };
    setTxt('pay-perk-1', 'payPerk1');
    setTxt('pay-perk-2', 'payPerk2');
    setTxt('pay-perk-3', 'payPerk3');

    if (buyLink) {
      if (this.currency === 'CNY') {
        // 中文版仅保留唯一「微信支付 ¥4.99」主按钮，隐藏外部跳转按钮保持界面纯净
        buyLink.hidden = true;
      } else {
        buyLink.hidden = false;
        const url =
          COMMERCE_CONFIG[pricing.payUrlKey]?.trim() ||
          COMMERCE_CONFIG[pricing.fallbackPayUrlKey]?.trim() ||
          COMMERCE_CONFIG.EN_PAY_URL?.trim() ||
          COMMERCE_CONFIG.KOFI_SHOP_URL;
        buyLink.href = url;
        buyLink.textContent = pricing.cta[lang] || pricing.cta.en;
        const useGumroadOverlay = Boolean(COMMERCE_CONFIG.GUMROAD_OVERLAY && /gumroad\.com/i.test(url));
        buyLink.classList.toggle('gumroad-button', useGumroadOverlay);
        if (useGumroadOverlay) this.ensureGumroadOverlayScript();
      }
    }

    // 海外主按钮下方回跳引导小字（仅海外模式展示）
    if (kofiNoteEl) {
      kofiNoteEl.hidden = this.currency === 'CNY';
      kofiNoteEl.textContent = t('payKofiSubnote', lang);
    }

    // 支付信任图标栏（中文仅保留微信支付，彻底移除支付宝）
    if (trustEl) {
      const chips =
        this.currency === 'CNY'
          ? ['💬 微信支付官方直连', '⚡ 付完自动解锁']
          : ['VISA', 'Mastercard', 'Apple Pay', 'PayPal'];
      trustEl.innerHTML = chips.map((c) => `<span class="pay-trust-chip">${esc(c)}</span>`).join('');
    }

    // 直接展示区：海外模式且 SHOW_PAYPAL_QR 开启时默认展开显示 PayPal 收款二维码，用户打开弹窗即可直接扫码
    const showPaypalQr = Boolean(
      this.currency !== 'CNY' &&
        COMMERCE_CONFIG.SHOW_PAYPAL_QR !== false &&
        COMMERCE_CONFIG.PAYPAL_QR_IMAGE?.trim()
    );
    if (paypalDetails) {
      paypalDetails.hidden = !showPaypalQr;
      if (showPaypalQr) paypalDetails.open = true;
    }
    if (paypalImg && showPaypalQr) paypalImg.src = COMMERCE_CONFIG.PAYPAL_QR_IMAGE;
    if (paypalToggle) paypalToggle.textContent = t('payPaypalToggle', lang);
    if (paypalHint) {
      const fn = t('payPaypalHint', lang);
      paypalHint.textContent = typeof fn === 'function' ? fn(pricing.price) : String(fn || '');
    }

    // 兑换码兜底区：中文模式默认折叠保持纯净，海外模式默认展开方便粘贴 Gumroad License Key
    const codeDetails = document.getElementById('pay-code-details');
    if (codeDetails) {
      codeDetails.open = this.currency !== 'CNY';
    }

    // 中文模式下展示唯一主按钮「💬 微信支付 ¥4.99」
    if (scanRow) {
      scanRow.hidden = this.currency !== 'CNY';
    }

    // 同步刷新各处客服邮箱 mailto 链接（自动带入当前语言、币种与草稿状态）
    this.updateSupportLinks(lang);

    // 海外模式下若配置了 PAYPAL_CLIENT_ID 或已注入 PayPal JS SDK，自动渲染嵌入式 PayPalButtons
    this.renderPayPalButtons(this.currency);
  }

  /** 动态生成带中英文温馨模板与草稿状态的客服 mailto 链接（unicornjin97@gmail.com） */
  updateSupportLinks(lang = getLang()) {
    const draftMsg = document.getElementById('inp-msg')?.value.trim() || '';
    const photoCount = (this.callbacks.getPhotos?.() || []).length;
    const href = buildSupportMailtoUrl({
      lang,
      currency: this.currency,
      hasDraft: Boolean(draftMsg),
      photoCount,
      unlocked: this.unlocked,
    });
    ['footer-support-mailto', 'pay-support-mailto', 'modal-support-mailto', 'modal-support-send-btn'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.href = href;
    });
  }

  openSupportModal() {
    this.updateSupportLinks(getLang());
    this.supportModal?.classList.add('open');
  }

  closeSupportModal() {
    this.supportModal?.classList.remove('open');
  }

  stopPayPolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    const qrPanel = document.getElementById('pay-qr-panel');
    if (qrPanel) qrPanel.hidden = true;
  }

  /** 本地用已内置的 qrcode 库将 weixin://wxpay/bizpayurl?... 渲染为纯黑白高清二维码 DataURL */
  renderQrTextToDataUrl(text, sizePx = 220) {
    try {
      const qrFactory = globalThis.qrcode;
      if (typeof qrFactory !== 'function' || !text) return '';
      if (qrFactory.stringToBytesFuncs?.UTF8) {
        qrFactory.stringToBytes = qrFactory.stringToBytesFuncs.UTF8;
      }
      const qr = qrFactory(0, 'M');
      qr.addData(String(text), 'Byte');
      qr.make();
      const count = qr.getModuleCount();
      const quiet = 3;
      const total = count + quiet * 2;
      const cell = Math.max(3, Math.floor(sizePx / total));
      const actual = total * cell;
      const c = document.createElement('canvas');
      c.width = actual;
      c.height = actual;
      const ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, actual, actual);
      ctx.fillStyle = '#000000';
      for (let r = 0; r < count; r++) {
        for (let col = 0; col < count; col++) {
          if (qr.isDark(r, col)) ctx.fillRect((col + quiet) * cell, (r + quiet) * cell, cell, cell);
        }
      }
      return c.toDataURL('image/png');
    } catch {
      return '';
    }
  }

  /** 页面内微信支付官方 APIv3 Native 扫码 → 每 2.5 秒轮询 → 付完自动关闭弹窗并直达成品页 */
  async startInstantQrPay() {
    this.stopPayPolling();
    const apiBase = (COMMERCE_CONFIG.AUTO_PAY_API_BASE || '').replace(/\/+$/, '');
    const qrPanel = document.getElementById('pay-qr-panel');
    const qrImg = document.getElementById('pay-qr-img');
    const qrStatus = document.getElementById('pay-qr-status');
    const mobileJump = document.getElementById('pay-mobile-jump');
    const errEl = document.getElementById('pay-error');

    if (errEl) errEl.textContent = '';
    if (qrPanel) qrPanel.hidden = false;
    if (qrImg) qrImg.style.display = 'none';
    if (mobileJump) mobileJump.hidden = true;
    if (qrStatus) qrStatus.textContent = '正在生成微信支付 ¥4.99 官方收款码…';

    try {
      const wxRes = await fetch(`${apiBase}/api/wechat-pay/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel: 'wechat' }),
      });
      if (!wxRes.ok) throw new Error(`HTTP_${wxRes.status}`);
      const wxData = await wxRes.json();

      if (wxData?.ok && wxData?.codeUrl) {
        const qrDataUrl = this.renderQrTextToDataUrl(wxData.codeUrl, 240);
        if (qrImg && qrDataUrl) {
          qrImg.src = qrDataUrl;
          qrImg.style.display = 'block';
        }
        if (qrStatus) qrStatus.textContent = '请使用微信扫码支付 ¥4.99 · 支付成功后自动直达成品页';

        const deadline = Date.now() + (wxData.expiresIn || 300) * 1000;
        this.pollTimer = setInterval(async () => {
          if (Date.now() > deadline) {
            this.stopPayPolling();
            if (errEl) errEl.textContent = '微信收款码已超时，请重新点击「微信支付 ¥4.99」';
            return;
          }
          try {
            const stRes = await fetch(
              `${apiBase}/api/wechat-pay/query-order?outTradeNo=${encodeURIComponent(wxData.outTradeNo)}&sig=${encodeURIComponent(wxData.sig)}`
            );
            const st = await stRes.json();
            if (st?.paid) {
              this.stopPayPolling();
              await this.handlePaymentSuccess('wechat');
            }
          } catch {}
        }, 2500);
        return;
      }

      this.stopPayPolling();
      if (wxData?.code === 'NOT_CONFIGURED') {
        if (errEl) {
          errEl.textContent = `微信支付商户密钥尚未配置完成，请联系客服 ${SUPPORT_EMAIL} 或展开下方使用兑换码解锁`;
        }
        const codeDetails = document.getElementById('pay-code-details');
        if (codeDetails) codeDetails.open = true;
        return;
      }
      if (errEl) errEl.textContent = wxData?.message || `微信下单失败 (${wxData?.code || 'ERROR'})`;
    } catch {
      this.stopPayPolling();
      if (errEl) {
        errEl.textContent = `网络繁忙，未能获取微信收款码，请重试或联系客服 ${SUPPORT_EMAIL}`;
      }
    }
  }

  readUnlockedState() {
    try {
      const v = localStorage.getItem(COMMERCE_CONFIG.UNLOCK_STORAGE_KEY || 'xmas_card_unlocked');
      if (v === 'true' || v === '1') return true;
      const legacy = localStorage.getItem(
        COMMERCE_CONFIG.LEGACY_UNLOCK_STORAGE_KEY || 'starlit-xmas-commerce-unlocked-v1'
      );
      return legacy === 'true' || legacy === '1';
    } catch {
      return false;
    }
  }

  saveUnlockedState() {
    this.unlocked = true;
    try {
      localStorage.setItem(COMMERCE_CONFIG.UNLOCK_STORAGE_KEY || 'xmas_card_unlocked', 'true');
      localStorage.setItem(
        COMMERCE_CONFIG.LEGACY_UNLOCK_STORAGE_KEY || 'starlit-xmas-commerce-unlocked-v1',
        '1'
      );
    } catch {}
    this.syncUnlockButtons();
  }

  show() {
    document.body.classList.add('landing-mode');
    document.body.classList.remove('recipient-mode');
    this.root?.classList.add('active');
    this.applyLanguage(getLang());
    this.renderPhotoGrid();
  }

  hide() {
    document.body.classList.remove('landing-mode');
    this.root?.classList.remove('active');
  }

  updateMsgCounter() {
    const el = document.getElementById('msg-char-count');
    const msg = document.getElementById('inp-msg')?.value || '';
    if (!el) return;
    const fn = t('msgCountHint', getLang());
    el.textContent = typeof fn === 'function' ? fn(msg.length) : `${msg.length} / 300`;
    el.classList.toggle('over', msg.length > 300);
  }

  applyLanguage(lang) {
    const setTxt = (id, key) => {
      const el = document.getElementById(id);
      if (el) el.textContent = t(key, lang);
    };
    const setPh = (id, key) => {
      const el = document.getElementById(id);
      if (el) el.placeholder = t(key, lang);
    };

    // 一键中英快切 & 4 语言芯片高亮
    document.querySelectorAll('.lang-toggle-btn').forEach((b) => {
      b.textContent = t('langToggle', lang);
    });
    document.querySelectorAll('.lang-chip').forEach((b) => {
      b.classList.toggle('active', b.dataset.lang === lang);
    });

    setTxt('ld-badge', 'brandBadge');
    setTxt('ld-heading', 'heroHeading');
    setTxt('ld-desc', 'heroDesc');
    setTxt('ld-demo-btn', 'previewDemoBtn');
    setTxt('ld-demo-note', 'demoNote');
    setTxt('ld-pill-1', 'pill1');
    setTxt('ld-pill-2', 'pill2');
    setTxt('ld-pill-3', 'pill3');
    setTxt('ld-pill-4', 'pill4');

    setTxt('ld-form-heading', 'formHeading');
    setTxt('ld-form-sub', 'formSub');
    setTxt('lbl-templates', 'labelTemplates');
    setTxt('lbl-to', 'labelTo');
    setPh('inp-to', 'placeholderTo');
    setTxt('lbl-from', 'labelFrom');
    setPh('inp-from', 'placeholderFrom');
    setTxt('lbl-msg', 'labelMsg');
    setPh('inp-msg', 'placeholderMsg');
    setTxt('lbl-postmark', 'labelPostmark');
    setPh('inp-postmark', 'placeholderPostmark');
    setTxt('lbl-header-style', 'labelHeaderStyle');
    setTxt('lbl-card-lang', 'labelCardLang');
    setTxt('lbl-theme', 'labelTheme');
    setTxt('lbl-effect', 'labelEffect');
    setTxt('lbl-music', 'labelMusic');

    // 4 套可选主特效 & 3 首圣诞氛围音乐下拉项
    const fxMap = {
      timeCapsule: 'fxTimeCapsule',
      fireworks: 'fxFireworks',
      lanterns: 'fxLanterns',
      starlight: 'fxStarlight',
    };
    Object.entries(fxMap).forEach(([v, k]) => {
      const opt = document.querySelector(`#inp-effect-style option[value="${v}"]`);
      if (opt) opt.textContent = t(k, lang);
    });
    const bgmMap = {
      skyCity: 'bgmSkyCity',
      canon: 'bgmCanon',
      eternalMoment: 'bgmEternalMoment',
      musicBox: 'bgmMusicBox',
      winterPiano: 'bgmWinterPiano',
      cozyBells: 'bgmCozyBells',
      off: 'bgmOff',
    };
    Object.entries(bgmMap).forEach(([v, k]) => {
      const opt = document.querySelector(`#inp-bgm-style option[value="${v}"]`);
      if (opt) opt.textContent = t(k, lang);
    });

    // 12 张照片管理区文案
    setTxt('lbl-photos', 'labelPhotos');
    setTxt('ld-photo-drop-hint', 'photoDropHint');
    setTxt('ld-photo-add-btn', 'photoAddBtn');
    setTxt('ld-photo-clear-btn', 'photoClearBtn');
    setTxt('ld-photo-restore-btn', 'photoRestoreBtn');

    const cloudNote = document.getElementById('ld-photo-cloud-note');
    if (cloudNote) {
      cloudNote.textContent = isCloudinaryConfigured()
        ? t('photoCloudReady', lang)
        : t('photoLocalOnlyWarn', lang);
      cloudNote.classList.toggle('cloud-ok', isCloudinaryConfigured());
    }

    // 4 组场景祝福模板按钮
    document.querySelectorAll('.ld-tpl-btn').forEach((btn) => {
      const tpl = MESSAGE_TEMPLATES[btn.dataset.tpl];
      if (tpl) btn.textContent = tpl.label[lang] || tpl.label.en;
    });

    // 顶部节日徽标下拉项
    ['mc', 'hm', 'sd'].forEach((k) => {
      const opt = document.querySelector(`#inp-header-style option[value="${k}"]`);
      if (opt) opt.textContent = getCardHeaderBadge(k, lang);
    });

    // 4 语言卡片选项
    const optMap = { en: 'optLangEn', zh: 'optLangZh', fr: 'optLangFr', es: 'optLangEs' };
    Object.entries(optMap).forEach(([code, key]) => {
      const opt = document.querySelector(`#inp-card-lang option[value="${code}"]`);
      if (opt) opt.textContent = t(key, lang);
    });

    const cardLangSel = document.getElementById('inp-card-lang');
    if (cardLangSel && !cardLangSel.dataset.userTouched) {
      cardLangSel.value = lang;
    }

    // 4 套场景卡片文案
    setTxt('th-name-classicRed', 'themeClassicRed');
    setTxt('th-sub-classicRed', 'themeClassicRedSub');
    setTxt('th-name-emeraldGold', 'themeEmeraldGold');
    setTxt('th-sub-emeraldGold', 'themeEmeraldGoldSub');
    setTxt('th-name-midnightSilver', 'themeMidnightSilver');
    setTxt('th-sub-midnightSilver', 'themeMidnightSilverSub');
    setTxt('th-name-roseGoldSnow', 'themeRoseGoldSnow');
    setTxt('th-sub-roseGoldSnow', 'themeRoseGoldSnowSub');

    // 解锁弹窗三币种（¥4.99 CNY / €1.99 EUR / $1.99 USD）价格与购买链接
    setTxt('pay-title', 'payPanelTitle');
    setTxt('pay-desc', 'payPanelDesc');
    setTxt('pay-code-lbl', 'codeLabel');
    setPh('inp-access-code', 'codePlaceholder');
    setTxt('btn-verify-code', 'verifyBtn');
    this.renderPricingCard(lang);

    setTxt('res-title', 'resultTitle');
    setTxt('btn-share-poster', 'sharePosterBtn');
    setTxt('btn-save-poster', 'savePosterBtn');
    setTxt('poster-tip', 'posterTip');
    setTxt('res-url-toggle', 'rawUrlToggle');

    // 中英文自适应 2×2 分享按钮文案：
    // EN 默认：左上 Copy Card Link | 右上 Share on WhatsApp | 左下 Copy Invite Text | 右下 Preview My Card
    // ZH 中文：左上 💬 分享到微信  | 右上 📋 复制贺卡链接   | 左下 复制邀请文案      | 右下 💌 预览我的贺卡
    const primaryBtn = document.getElementById('btn-copy-link');
    const secondaryBtn = document.getElementById('btn-share-wa');
    if (lang === 'zh') {
      if (primaryBtn) primaryBtn.textContent = t('shareWeChatPrimary', lang);
      if (secondaryBtn) secondaryBtn.textContent = t('copyLinkBtn', lang);
    } else {
      if (primaryBtn) primaryBtn.textContent = t('copyLinkBtn', lang);
      if (secondaryBtn) secondaryBtn.textContent = t('shareWhatsApp', lang);
    }
    setTxt('btn-share-wx', 'shareWeChat');
    setTxt('btn-preview-mine', 'previewMineBtn');

    // Email 发送面板文案
    setTxt('email-sec-title', 'emailSectionTitle');
    setPh('inp-email-to', 'emailPlaceholder');
    setTxt('btn-send-email', 'emailSendBtn');
    setTxt('btn-open-gmail', 'emailGmailBtn');

    // 客服邮箱展示区 & 客服求助弹窗文案（仅制作页显示）
    setTxt('ld-footer-help-lbl', 'supportFooterLbl');
    setTxt('pay-support-lbl', 'supportPayLbl');
    setTxt('btn-open-support-footer', 'supportBtn');
    setTxt('btn-open-support-modal', 'supportHelpCenter');
    setTxt('sup-title', 'supportModalTitle');
    setTxt('sup-desc', 'supportModalDesc');
    setTxt('sup-email-lbl', 'supportEmailLabel');
    setTxt('modal-support-send-btn', 'supportSendEmailBtn');
    setTxt('sup-tip', 'supportModalTip');
    document.querySelectorAll('[data-copy-support-email]').forEach((btn) => {
      btn.textContent = t('supportCopyEmail', lang);
    });
    this.updateSupportLinks(lang);

    this.updateMsgCounter();
    this.syncUnlockButtons();
    if (this.lastGeneratedUrl && this.resultBox && !this.resultBox.hidden) {
      this.schedulePosterRender();
    }
  }

  syncUnlockButtons() {
    const lang = getLang();
    const cta = document.getElementById('btn-generate-card');
    const badge = document.getElementById('unlocked-pill');
    if (cta) cta.textContent = this.unlocked ? t('unlockedCta', lang) : t('unlockCta', lang);
    if (badge) {
      badge.hidden = !this.unlocked;
      badge.textContent = t('unlockedBadge', lang);
    }
  }

  /** 渲染首页 12 张照片缩略图网格（与互动页照片抽屉共享同一数据源实时同步） */
  renderPhotoGrid() {
    const list = this.callbacks.getPhotos?.() || [];
    const countEl = document.getElementById('ld-photo-count');
    if (countEl) countEl.textContent = `${list.length} / ${MAX_PHOTOS}`;

    const grid = document.getElementById('ld-photo-grid');
    if (!grid) return;

    if (!list.length) {
      grid.innerHTML = '';
      return;
    }

    grid.innerHTML = list
      .map(
        (p, idx) => `
      <div class="ld-photo-thumb" data-idx="${idx}">
        <img src="${esc(p.url)}" alt="${esc(p.title || `Photo ${idx + 1}`)}" loading="lazy" />
        ${p.kind === 'cloudinary' ? '<span class="ld-photo-badge cloud">☁</span>' : ''}
        <button type="button" class="ld-photo-del" data-del="${idx}" aria-label="Remove">×</button>
      </div>`
      )
      .join('');

    grid.querySelectorAll('.ld-photo-del').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await this.callbacks.removePhoto?.(Number(btn.dataset.del));
        this.callbacks.onToast?.(t('photoRemovedToast', getLang()), 1500);
      });
    });
  }

  setUploadProgress(done, total) {
    const barWrap = document.getElementById('ld-photo-progress');
    const barFill = document.getElementById('ld-photo-progress-fill');
    const barTxt = document.getElementById('ld-photo-progress-text');
    if (!barWrap) return;
    if (!total) {
      barWrap.hidden = true;
      return;
    }
    barWrap.hidden = false;
    const pct = Math.min(100, Math.round((done / total) * 100));
    if (barFill) barFill.style.width = `${pct}%`;
    const fn = t('photoUploading', getLang());
    if (barTxt) barTxt.textContent = typeof fn === 'function' ? fn(done, total) : `${done} / ${total}`;
  }

  async handlePhotoFiles(fileList) {
    const lang = getLang();
    const current = (this.callbacks.getPhotos?.() || []).length;
    if (current >= MAX_PHOTOS) {
      const fn = t('photoLimitToast', lang);
      this.callbacks.onToast?.(typeof fn === 'function' ? fn(MAX_PHOTOS) : `Max ${MAX_PHOTOS}`, 2800);
      return;
    }
    const res = await this.callbacks.addPhotos?.(fileList, (done, total) => {
      this.setUploadProgress(done, total);
    });
    this.setUploadProgress(0, 0);
    if (!res) return;
    if (res.cloudFailed > 0) {
      const detail = res.cloudErrors?.[0] ? ` (${res.cloudErrors[0]})` : '';
      const msg =
        lang === 'zh'
          ? `云端上传失败 ${res.cloudFailed} 张${detail}，已暂存本地预览`
          : `Cloud upload failed for ${res.cloudFailed} photo(s)${detail} — saved locally`;
      this.callbacks.onToast?.(msg, 4600);
    } else if (res.addedCount > 0) {
      const fn = t('photoAddedToast', lang);
      this.callbacks.onToast?.(typeof fn === 'function' ? fn(res.addedCount) : `+${res.addedCount}`, 2400);
    }
    if (res.overflow > 0) {
      const fn = t('photoLimitToast', lang);
      setTimeout(() => {
        this.callbacks.onToast?.(typeof fn === 'function' ? fn(MAX_PHOTOS) : `Max ${MAX_PHOTOS}`, 3000);
      }, 900);
    }
  }

  /** 单一数据源：读取当前表单最新文字 + 特效/音乐 + 最新 12 张照片并写入 cardState */
  readFormData() {
    const to = document.getElementById('inp-to')?.value.trim() || '';
    const from = document.getElementById('inp-from')?.value.trim() || '';
    const msg = document.getElementById('inp-msg')?.value.trim() || '';
    const postmark = document.getElementById('inp-postmark')?.value.trim() || '';
    const headerStyle = document.getElementById('inp-header-style')?.value || 'mc';
    const fx = resolveEffectId(document.getElementById('inp-effect-style')?.value || 'starlight');
    const bgm = resolveTrackId(document.getElementById('inp-bgm-style')?.value || 'skyCity');
    const rawLang = document.getElementById('inp-card-lang')?.value || getLang();
    const lang = SUPPORTED_LANGS.includes(rawLang) ? rawLang : 'en';
    const activeThemeBtn = document.querySelector('.ld-theme-btn.active');
    const theme = resolveThemeId(activeThemeBtn?.dataset.theme || 'classicRed');
    const photos = this.callbacks.getPhotos?.() || [];
    const { tokens, hasLocalOnly } = serializePhotosForUrl(photos);
    cardState.update({ to, from, msg, postmark, headerStyle, fx, bgm, lang, theme, photos });
    return {
      to,
      from,
      msg,
      postmark,
      headerStyle,
      fx,
      fxShort: effectToShortCode(fx),
      bgm,
      bgmShort: trackToShortCode(bgm),
      lang,
      theme,
      photos,
      photoTokens: tokens,
      hasLocalOnly,
    };
  }

  /** 若已解锁且已生成过链接，任意文案/照片/特效/音乐/主题改动均自动静默刷新链接与信件图 */
  async refreshGeneratedLinkIfShown() {
    if (!this.unlocked || !this.resultBox || this.resultBox.hidden) return;
    const data = this.readFormData();
    if (!data.msg) return;
    const encoded = await encodeCardPayload(data);
    const base = `${location.origin}${location.pathname.replace(/index\.html$/, '')}`;
    this.lastGeneratedUrl = `${base}?card=${encoded}`;
    this.lastPayload = data;
    const urlInput = document.getElementById('generated-url');
    if (urlInput) urlInput.value = this.lastGeneratedUrl;
    this.schedulePosterRender();
  }

  /** 获取当前分享渠道应使用的语言（优先界面语言，若界面是中/英则与按钮语种一致） */
  getShareLang() {
    const uiLang = getLang();
    if (uiLang === 'zh' || uiLang === 'en' || uiLang === 'fr' || uiLang === 'es') return uiLang;
    return this.lastPayload?.lang || 'en';
  }

  /** 生成当前专属 1080×1440 高清复古火漆信件图片并同步到预览区 */
  schedulePosterRender() {
    clearTimeout(this.posterDebounceTimer);
    this.posterDebounceTimer = setTimeout(() => {
      this.renderLetterPoster();
    }, 80);
  }

  async renderLetterPoster() {
    if (!this.lastGeneratedUrl || !this.lastPayload) return null;
    const seq = ++this.posterSeq;
    try {
      const poster = await generateLetterPoster({
        url: this.lastGeneratedUrl,
        to: this.lastPayload.to,
        from: this.lastPayload.from,
        postmark: this.lastPayload.postmark,
        theme: this.lastPayload.theme,
        lang: this.getShareLang(),
      });
      if (seq !== this.posterSeq) return null;
      this.lastPoster = poster;
      const img = document.getElementById('poster-preview-img');
      if (img && poster?.dataUrl) {
        img.src = poster.dataUrl;
      }
      return poster;
    } catch (err) {
      console.error('[letterPoster] Failed to render poster:', err);
      return null;
    }
  }

  downloadPosterFile(poster) {
    if (!poster?.dataUrl) return;
    const a = document.createElement('a');
    a.href = poster.dataUrl;
    a.download = 'christmas-letter.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async generateShareLink() {
    const data = this.readFormData();
    const uiLang = getLang();
    if (!data.msg) {
      this.callbacks.onToast?.(t('formRequired', uiLang), 2600);
      return;
    }

    const encoded = await encodeCardPayload(data);
    const base = `${location.origin}${location.pathname.replace(/index\.html$/, '')}`;
    const fullUrl = `${base}?card=${encoded}`;

    this.lastGeneratedUrl = fullUrl;
    this.lastPayload = data;

    const urlInput = document.getElementById('generated-url');
    if (urlInput) urlInput.value = fullUrl;
    if (this.resultBox) {
      this.resultBox.hidden = false;
      this.resultBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    await this.renderLetterPoster();

    if (data.hasLocalOnly && !isCloudinaryConfigured()) {
      this.callbacks.onToast?.(t('photoLocalOnlyWarn', uiLang), 4500);
    }
  }

  openPayModal() {
    if (!this.payModal) return;
    const errEl = document.getElementById('pay-error');
    if (errEl) errEl.textContent = '';
    this.updateSupportLinks(getLang());
    if (this.currency !== 'CNY') {
      this.saveFormDraft({ pendingCheckout: true });
      this.renderPayPalButtons(this.currency);
    }
    this.payModal.classList.add('open');
  }

  closePayModal() {
    this.stopPayPolling();
    this.payModal?.classList.remove('open');
  }

  async handleVerifyCode() {
    const input = document.getElementById('inp-access-code');
    const errEl = document.getElementById('pay-error');
    const btn = document.getElementById('btn-verify-code');
    const code = input?.value.trim() || '';
    const lang = getLang();

    if (!code) {
      if (errEl) errEl.textContent = t('codeInvalid', lang);
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.textContent = t('payVerifying', lang);
    }

    try {
      // 1. 优先校验本地 SHA-256 兑换码哈希列表（支持爱发电 / 面包多 / 闲鱼 / Ko-fi / PayPal 卡密，零延迟离线可用）
      let ok = await verifyAccessCode(code, COMMERCE_CONFIG.VALID_CODE_HASHES);

      // 2. 若未命中本地卡密，且配置了 Gumroad Product ID，则经 Vercel /api/verify-gumroad 实时核销 License Key
      const gumroadProductId = String(COMMERCE_CONFIG.GUMROAD_PRODUCT_ID || '').trim();
      if (!ok && gumroadProductId) {
        try {
          const apiBase = (COMMERCE_CONFIG.AUTO_PAY_API_BASE || '').replace(/\/+$/, '');
          const res = await fetch(`${apiBase}/api/verify-gumroad`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              license_key: code,
              product_id: gumroadProductId,
            }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data?.valid) ok = true;
          }
        } catch (err) {
          console.warn('[gumroad] verify fallback:', err);
        }
      }

      if (!ok) {
        if (errEl) errEl.textContent = t('codeInvalid', lang);
        return;
      }

      if (errEl) errEl.textContent = '';
      await this.handlePaymentSuccess(gumroadProductId ? 'gumroad' : 'code');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = t('verifyBtn', getLang());
      }
    }
  }

  async copyText(str, okMsg) {
    try {
      await navigator.clipboard.writeText(str);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    this.callbacks.onToast?.(okMsg, 2600);
  }

  bindEvents() {
    // 一键中英快速切换
    document.querySelectorAll('.lang-toggle-btn').forEach((btn) => {
      btn.addEventListener('click', () => toggleLang());
    });
    // 4 语言选择器（EN / 中文 / FR / ES）
    document.querySelectorAll('.lang-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.lang) setLang(btn.dataset.lang);
      });
    });

    document.getElementById('inp-card-lang')?.addEventListener('change', (e) => {
      e.target.dataset.userTouched = '1';
    });

    document.getElementById('inp-msg')?.addEventListener('input', () => {
      this.updateMsgCounter();
      this.refreshGeneratedLinkIfShown();
      this.scheduleDraftSave();
    });
    ['inp-to', 'inp-from', 'inp-postmark'].forEach((id) => {
      document.getElementById(id)?.addEventListener('input', () => this.scheduleDraftSave());
    });
    ['inp-to', 'inp-from', 'inp-postmark', 'inp-header-style', 'inp-card-lang', 'inp-bgm-style'].forEach((id) => {
      document.getElementById(id)?.addEventListener('change', () => {
        this.refreshGeneratedLinkIfShown();
        this.scheduleDraftSave();
      });
    });
    document.getElementById('inp-effect-style')?.addEventListener('change', (e) => {
      const fx = resolveEffectId(e.target.value);
      this.callbacks.onEffectPreview?.(fx);
      this.refreshGeneratedLinkIfShown();
      this.scheduleDraftSave();
    });

    // 场景祝福一键填充（按所选贺卡语言 EN/ZH/FR/ES 自动匹配地道文案）
    document.querySelectorAll('.ld-tpl-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tpl = MESSAGE_TEMPLATES[btn.dataset.tpl];
        if (!tpl) return;
        document.querySelectorAll('.ld-tpl-btn').forEach((b) => b.classList.toggle('active', b === btn));
        const cardLang = document.getElementById('inp-card-lang')?.value || getLang();
        const msgEl = document.getElementById('inp-msg');
        const pmEl = document.getElementById('inp-postmark');
        if (msgEl) {
          msgEl.value = tpl.msg[cardLang] || tpl.msg.en;
          this.updateMsgCounter();
          msgEl.focus();
        }
        if (pmEl && !pmEl.value.trim()) {
          pmEl.value = tpl.postmark[cardLang] || tpl.postmark.en;
        }
      });
    });

    // 4 套完整冬日场景实时联动背后 3D 圣诞树与信件图片主题配色
    document.querySelectorAll('.ld-theme-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const themeId = resolveThemeId(btn.dataset.theme);
        document.querySelectorAll('.ld-theme-btn').forEach((b) => b.classList.toggle('active', b === btn));
        document.body.dataset.theme = themeId;
        this.callbacks.onThemePreview?.(themeId);
        this.refreshGeneratedLinkIfShown();
      });
    });

    // 12 张照片管理：点击上传、拖拽上传、清空、恢复示例图
    const fileInput = document.getElementById('ld-photo-input');
    const dropZone = document.getElementById('ld-photo-drop');
    document.getElementById('ld-photo-add-btn')?.addEventListener('click', () => fileInput?.click());
    dropZone?.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      fileInput?.click();
    });
    fileInput?.addEventListener('change', async (e) => {
      // ★ 必须先用 Array.from 快照拷贝 FileList，再清空 value，否则清空 value 会把动态 FileList 直接清成空数组！
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (files.length) await this.handlePhotoFiles(files);
    });
    if (dropZone) {
      ['dragenter', 'dragover'].forEach((evt) => {
        dropZone.addEventListener(evt, (e) => {
          e.preventDefault();
          dropZone.classList.add('dragover');
        });
      });
      ['dragleave', 'drop'].forEach((evt) => {
        dropZone.addEventListener(evt, (e) => {
          e.preventDefault();
          dropZone.classList.remove('dragover');
        });
      });
      dropZone.addEventListener('drop', async (e) => {
        const files = e.dataTransfer?.files;
        if (files?.length) await this.handlePhotoFiles(files);
      });
    }
    document.getElementById('ld-photo-clear-btn')?.addEventListener('click', async () => {
      await this.callbacks.clearPhotos?.();
      this.callbacks.onToast?.(t('photoClearedToast', getLang()), 1800);
    });
    document.getElementById('ld-photo-restore-btn')?.addEventListener('click', async () => {
      await this.callbacks.restorePresets?.();
      this.callbacks.onToast?.(t('photoRestoredToast', getLang()), 2000);
    });

    // 实时预览演示按钮（如买家已在表单填写了自定义文字，则实时带入最新编辑结果，否则带入当前语言默认演示）
    document.getElementById('ld-demo-btn')?.addEventListener('click', () => {
      const form = this.readFormData();
      const uiLang = getLang();
      const hasTyped = Boolean(form.to || form.from || form.msg);
      const lang = hasTyped ? form.lang : uiLang;
      this.callbacks.onPreviewDemo?.({
        to: form.to || t('demoCardTo', lang),
        from: form.from || t('demoCardFrom', lang),
        msg: form.msg || t('demoCardMsg', lang),
        postmark: form.postmark || t('demoPostmark', lang),
        headerStyle: form.headerStyle,
        fx: form.fx,
        bgm: form.bgm,
        lang,
        theme: form.theme,
        photos: form.photos,
      });
    });

    // 解锁并生成专属链接与高清火漆信件图片
    document.getElementById('btn-generate-card')?.addEventListener('click', async () => {
      const data = this.readFormData();
      if (!data.msg) {
        this.callbacks.onToast?.(t('formRequired', getLang()), 2600);
        return;
      }
      if (!this.unlocked) {
        this.openPayModal();
      } else {
        await this.generateShareLink();
      }
    });

    // 三币种切换（¥4.99 CNY / €1.99 EUR / $1.99 USD）
    document.querySelectorAll('.pay-curr-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const curr = tab.dataset.currency;
        if (!COMMERCE_CONFIG.PRICING?.[curr]) return;
        this.stopPayPolling();
        this.currency = curr;
        this.currencyUserTouched = true;
        this.renderPricingCard(getLang());
      });
    });

    // 中文版微信支付唯一通道（每 2.5 秒轮询 → 付完自动直达成品页） & 跳转外链前自动持久化草稿
    document.getElementById('btn-scan-wechat')?.addEventListener('click', () => {
      this.saveFormDraft({ pendingCheckout: true });
      this.startInstantQrPay();
    });
    document.getElementById('btn-qr-cancel')?.addEventListener('click', () => this.stopPayPolling());
    document.getElementById('pay-buy-link')?.addEventListener('click', () => this.saveFormDraft({ pendingCheckout: true }));
    document.getElementById('pay-paypal-details')?.addEventListener('toggle', (e) => {
      if (e.target.open) this.saveFormDraft({ pendingCheckout: true });
    });

    // 客服求助弹窗与一键复制客服邮箱（unicornjin97@gmail.com）
    document.getElementById('btn-open-support-footer')?.addEventListener('click', () => this.openSupportModal());
    document.getElementById('btn-open-support-modal')?.addEventListener('click', () => this.openSupportModal());
    this.supportModal?.addEventListener('click', (e) => {
      if (e.target === this.supportModal || e.target.classList.contains('modal-close')) {
        this.closeSupportModal();
      }
    });
    document.querySelectorAll('[data-copy-support-email]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const uiLang = getLang();
        await this.copyText(SUPPORT_EMAIL, t('supportCopiedToast', uiLang));
      });
    });

    document.getElementById('btn-verify-code')?.addEventListener('click', () => this.handleVerifyCode());
    document.getElementById('inp-access-code')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.handleVerifyCode();
      }
    });

    this.payModal?.addEventListener('click', (e) => {
      if (e.target === this.payModal || e.target.classList.contains('modal-close')) {
        this.closePayModal();
      }
    });

    // ── 高清复古火漆信件图片分享 & 保存 ───────────────────────────
    document.getElementById('btn-share-poster')?.addEventListener('click', async () => {
      if (!this.lastGeneratedUrl || !this.lastPayload) return;
      const uiLang = getLang();
      const shareLang = this.getShareLang();
      const poster = this.lastPoster || (await this.renderLetterPoster());
      if (!poster) return;

      const warmCaption = buildPosterCaption({
        lang: shareLang,
        to: this.lastPayload.to,
        from: this.lastPayload.from,
      });
      const fullInvite = buildInviteMessage({
        lang: shareLang,
        to: this.lastPayload.to,
        from: this.lastPayload.from,
        url: this.lastGeneratedUrl,
      });

      // 优先在支持原生文件分享的手机浏览器（iOS Safari / Android Chrome）中一步连图带话发送
      if (poster.blob && typeof File !== 'undefined' && typeof navigator.share === 'function') {
        try {
          const posterFile = new File([poster.blob], 'christmas-letter.png', { type: 'image/png' });
          if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [posterFile] })) {
            await navigator.share({
              files: [posterFile],
              title: buildInviteSubject({ lang: shareLang, to: this.lastPayload.to, from: this.lastPayload.from }),
              text: warmCaption,
            });
            return;
          }
        } catch (err) {
          if (err?.name === 'AbortError') return;
        }
      }

      // 桌面端或不支持传图的内置浏览器：优雅降级为「自动下载高清信件图片 + 同步复制暖心文案」
      this.downloadPosterFile(poster);
      await this.copyText(fullInvite, t('posterSavedSharedToast', uiLang));
    });

    document.getElementById('btn-save-poster')?.addEventListener('click', async () => {
      if (!this.lastGeneratedUrl || !this.lastPayload) return;
      const poster = this.lastPoster || (await this.renderLetterPoster());
      if (!poster) return;
      this.downloadPosterFile(poster);
      this.callbacks.onToast?.(t('posterSavedOnlyToast', getLang()), 2600);
    });

    // ── 2×2 中英文自适应分享按钮 ─────────────────────────────────
    // 左上高亮主按钮：EN = Copy Card Link（纯链接）；ZH = 💬 分享到微信（复制中文暖心文案+链接 + 友好气泡引导）
    document.getElementById('btn-copy-link')?.addEventListener('click', () => {
      if (!this.lastGeneratedUrl || !this.lastPayload) return;
      const uiLang = getLang();
      if (uiLang === 'zh') {
        const text = buildInviteMessage({
          lang: 'zh',
          to: this.lastPayload.to,
          from: this.lastPayload.from,
          url: this.lastGeneratedUrl,
        });
        this.copyText(text, t('wechatGuideToast', 'zh'));
      } else {
        this.copyText(this.lastGeneratedUrl, t('copiedToast', uiLang));
      }
    });

    // 右上按钮：EN = Share on WhatsApp（暖心英文文案+链接）；ZH = 📋 复制贺卡链接（纯链接）
    document.getElementById('btn-share-wa')?.addEventListener('click', () => {
      if (!this.lastGeneratedUrl || !this.lastPayload) return;
      const uiLang = getLang();
      if (uiLang === 'zh') {
        this.copyText(this.lastGeneratedUrl, t('copiedToast', 'zh'));
      } else {
        const text = buildInviteMessage({
          lang: this.getShareLang(),
          to: this.lastPayload.to,
          from: this.lastPayload.from,
          url: this.lastGeneratedUrl,
        });
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
      }
    });

    // 左下按钮：Copy Invite Text / 复制邀请文案（按钮临时变为 Copied! ✓ / 已复制 ✓，2 秒后恢复）
    const inviteBtn = document.getElementById('btn-share-wx');
    inviteBtn?.addEventListener('click', async () => {
      if (!this.lastGeneratedUrl || !this.lastPayload) return;
      const uiLang = getLang();
      const text = buildInviteMessage({
        lang: this.getShareLang(),
        to: this.lastPayload.to,
        from: this.lastPayload.from,
        url: this.lastGeneratedUrl,
      });
      await this.copyText(text, t('wechatCopiedToast', uiLang));
      inviteBtn.textContent = t('copiedBtnTemp', uiLang);
      clearTimeout(this.inviteBtnResetTimer);
      this.inviteBtnResetTimer = setTimeout(() => {
        inviteBtn.textContent = t('shareWeChat', getLang());
      }, 2000);
    });

    document.getElementById('btn-preview-mine')?.addEventListener('click', () => {
      const latest = this.readFormData();
      this.callbacks.onPreviewCard?.(latest.msg ? latest : this.lastPayload);
    });

    // Module 6：Email 直接转发贺卡（中英文多段落温馨模板 + 3 手势魔法指引 + 完整 ?card= 链接）
    const sendEmailBtn = document.getElementById('btn-send-email');
    sendEmailBtn?.addEventListener('click', async () => {
      const uiLang = getLang();
      const shareLang = this.getShareLang();
      const email = document.getElementById('inp-email-to')?.value.trim() || '';
      if (email && !isValidEmail(email)) {
        this.callbacks.onToast?.(t('emailInvalid', uiLang), 2400);
        document.getElementById('inp-email-to')?.focus();
        return;
      }
      if (!this.lastGeneratedUrl || !this.lastPayload) {
        await this.generateShareLink();
        if (!this.lastGeneratedUrl) return;
      }
      if (!email) {
        // 允许不填收件人邮箱直接唤起默认邮箱客户端（带完整温馨中英文主题与正文）
        const mailto = buildMailtoUrl({
          toEmail: '',
          toName: this.lastPayload.to,
          fromName: this.lastPayload.from,
          message: this.lastPayload.msg,
          cardUrl: this.lastGeneratedUrl,
          lang: shareLang,
        });
        window.location.href = mailto;
        this.callbacks.onToast?.(t('emailOpenedClient', uiLang), 3200);
        return;
      }
      sendEmailBtn.disabled = true;
      sendEmailBtn.textContent = t('emailSending', uiLang);
      try {
        const res = await sendEnvelopeEmail({
          toEmail: email,
          toName: this.lastPayload.to,
          fromName: this.lastPayload.from,
          message: this.lastPayload.msg,
          cardUrl: this.lastGeneratedUrl,
          lang: shareLang,
        });
        this.callbacks.onToast?.(
          res.mode === 'mailto' ? t('emailOpenedClient', uiLang) : t('emailSentDirect', uiLang),
          3600
        );
      } catch {
        this.callbacks.onToast?.(t('emailSendFail', uiLang), 3400);
      } finally {
        sendEmailBtn.disabled = false;
        sendEmailBtn.textContent = t('emailSendBtn', getLang());
      }
    });

    document.getElementById('btn-open-gmail')?.addEventListener('click', () => {
      if (!this.lastGeneratedUrl || !this.lastPayload) return;
      const email = document.getElementById('inp-email-to')?.value.trim() || '';
      const url = buildGmailUrl({
        toEmail: email,
        toName: this.lastPayload.to,
        fromName: this.lastPayload.from,
        message: this.lastPayload.msg,
        cardUrl: this.lastGeneratedUrl,
        lang: this.getShareLang(),
      });
      window.open(url, '_blank', 'noopener');
    });
  }
}
