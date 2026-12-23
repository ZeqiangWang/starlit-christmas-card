/**
 * Email 转发贺卡 & 客服求助邮件服务：
 * - 贺卡转发邮件：严格区分中文（zh）与英文（en/fr/es）多段落温馨节日模板，内置 3 手势互动指南与完整 ?card= 链接
 * - 客服求助邮件：直接指向 unicornjin97@gmail.com，自动附带当前语言/币种/草稿状态，方便快速定位协助
 * - 严格使用 encodeURIComponent 对主题、正文及换行符进行规范编码
 */
import { COMMERCE_CONFIG } from '../config/commerce.js';

export const SUPPORT_EMAIL = COMMERCE_CONFIG.SUPPORT_EMAIL || 'unicornjin97@gmail.com';

export function isDirectEmailConfigured() {
  if (COMMERCE_CONFIG.EMAIL_API_ENDPOINT?.trim()) return true;
  return Boolean(
    COMMERCE_CONFIG.EMAILJS_SERVICE_ID?.trim() &&
      COMMERCE_CONFIG.EMAILJS_TEMPLATE_ID?.trim() &&
      COMMERCE_CONFIG.EMAILJS_PUBLIC_KEY?.trim()
  );
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
}

/**
 * 组装多段落、富有节日温度且含 3 手势互动指引的中英文转发邮件主题与正文
 */
export function composeEmailContent({ toName = '', fromName = '', message = '', cardUrl = '', lang = 'en' } = {}) {
  const cleanTo = String(toName || '').trim();
  const cleanFrom = String(fromName || '').trim();
  const cleanUrl = String(cardUrl || '').trim();

  if (lang === 'zh') {
    const subject = '🎄 送你一份会施魔法的 3D 圣诞火漆信件 ✨';
    const greeting = cleanTo ? `${cleanTo}，见字如面，圣诞快乐！🎄✨` : '见字如面，圣诞快乐！🎄✨';
    const signOff = cleanFrom
      ? `愿这个圣诞与即将到来的新年，星光常伴，万事胜意。❤️\n—— ${cleanFrom}`
      : '愿这个圣诞与即将到来的新年，星光常伴，万事胜意。❤️';

    const body = [
      greeting,
      '',
      '在这个温暖的冬夜，我为你亲手制作了一封会施魔法的 3D 互动火漆信件，把我想对你说的话和珍藏的回忆都装进了里面。',
      '',
      '💌 打开方式与互动小魔法：',
      '1. 点击下方专属链接，轻触火漆印章拆开信封；',
      '2. 戴上耳机感受圣诞八音盒旋律，允许摄像头权限后还能隔空施展魔法：',
      '   ✋ 张开手掌 —— 召唤璀璨的 3D 粒子圣诞树',
      '   ✊ 握紧拳头 —— 化作漫天旋转的浪漫星河',
      '   ✌️ 对镜头比耶 —— 触发爱心特效，翻看我们的专属照片',
      '',
      '👉 点击这里立即拆封你的圣诞信件：',
      cleanUrl,
      '',
      signOff,
    ].join('\n');

    return { subject, body };
  }

  // English (and default for overseas locales)
  const subject = '🎄 A Little Christmas Magic Just for You ✨';
  const greeting = cleanTo ? `Hi ${cleanTo}, Merry Christmas! 🎄✨` : 'Merry Christmas! 🎄✨';
  const signOff = cleanFrom
    ? `Wishing you a cozy, joyful holiday season and a bright year ahead. ❤️\n— ${cleanFrom}`
    : 'Wishing you a cozy, joyful holiday season and a bright year ahead. ❤️';

  const body = [
    greeting,
    '',
    'I made a special 3D interactive wax-sealed Christmas card just for you—filled with warm wishes, music, and some of our favorite memories.',
    '',
    '💌 How to open your card & try the hand-gesture magic:',
    '1. Tap the link below and break the crimson wax seal to read your letter.',
    '2. Turn on your sound and allow camera access to control the 3D scene with your hands:',
    '   ✋ Open Palm — Reveal a glowing 3D particle Christmas tree',
    '   ✊ Closed Fist — Transform it into a swirling starry galaxy',
    '   ✌️ Peace Sign — Trigger a burst of hearts & flip through our photos',
    '',
    '👉 Open your personal Christmas card here:',
    cleanUrl,
    '',
    signOff,
  ].join('\n');

  return { subject, body };
}

export function buildMailtoUrl({ toEmail = '', toName = '', fromName = '', message = '', cardUrl = '', lang = 'en' } = {}) {
  const { subject, body } = composeEmailContent({ toName, fromName, message, cardUrl, lang });
  return `mailto:${encodeURIComponent(String(toEmail || '').trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function buildGmailUrl({ toEmail = '', toName = '', fromName = '', message = '', cardUrl = '', lang = 'en' } = {}) {
  const { subject, body } = composeEmailContent({ toName, fromName, message, cardUrl, lang });
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(String(toEmail || '').trim())}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/**
 * 客服求助邮件链接（mailto:unicornjin97@gmail.com）
 * 严格区分中英文，自动附带当前草稿状态与币种信息，方便快速定位协助
 */
export function buildSupportMailtoUrl({
  lang = 'en',
  currency = 'USD',
  hasDraft = false,
  photoCount = 0,
  unlocked = false,
} = {}) {
  const email = SUPPORT_EMAIL;

  if (lang === 'zh') {
    const subject = '【圣诞贺卡咨询/订单协助】';
    const draftLine = hasDraft
      ? `已保存草稿（含 ${photoCount} 张照片）`
      : `尚未填写完整祝福草稿（当前 ${photoCount} 张照片）`;
    const unlockLine = unlocked ? '当前页面已解锁' : '当前页面待解锁';
    const body = [
      '你好！我在制作 3D 圣诞火漆互动贺卡时遇到一点问题，希望能获得协助：',
      '',
      '【请在这里简单描述你的问题，或附上微信支付订单时间/截图】',
      '',
      '--- 当前页面状态（方便客服快速核对）---',
      `• 草稿状态：${draftLine}`,
      `• 解锁状态：${unlockLine}`,
      '• 币种通道：CNY ¥4.99（微信支付）',
      '',
      '感谢帮助，祝圣诞快乐！🎄✨',
    ].join('\n');
    return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  const subject = 'Christmas Card Support & Unlock Assistance';
  const currLabel = currency === 'EUR' ? 'EUR (€1.99)' : 'USD ($1.99)';
  const draftLine = hasDraft
    ? `Draft saved (${photoCount} photo(s) attached)`
    : `No message draft yet (${photoCount} photo(s))`;
  const unlockLine = unlocked ? 'Unlocked' : 'Not unlocked yet';
  const body = [
    'Hi there! 🎄',
    '',
    'I need a quick hand with my Starlit 3D Wax-Sealed Christmas Card:',
    '',
    '[Please share your question or receipt / PayPal / Gumroad email here]',
    '',
    '--- Current Page Details (for faster help) ---',
    `• Selected Currency: ${currLabel}`,
    `• Draft Status: ${draftLine}`,
    `• Unlock Status: ${unlockLine}`,
    '',
    'Thank you so much, and Merry Christmas! ✨',
  ].join('\n');
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/**
 * 发送信封邮件：
 * - 返回 { mode: 'api' | 'emailjs' | 'mailto' }
 */
export async function sendEnvelopeEmail({ toEmail, toName, fromName, message, cardUrl, lang = 'en' }) {
  const cleanEmail = String(toEmail || '').trim();
  if (!isValidEmail(cleanEmail)) {
    throw new Error('INVALID_EMAIL');
  }

  const { subject, body } = composeEmailContent({ toName, fromName, message, cardUrl, lang });

  // 模式 1：自定义发信接口
  const customApi = COMMERCE_CONFIG.EMAIL_API_ENDPOINT?.trim();
  if (customApi) {
    const res = await fetch(customApi, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to_email: cleanEmail,
        to_name: toName,
        from_name: fromName,
        subject,
        message,
        body,
        card_url: cardUrl,
        lang,
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { mode: 'api' };
  }

  // 模式 2：免费 EmailJS REST API（无需引入额外 SDK）
  const svc = COMMERCE_CONFIG.EMAILJS_SERVICE_ID?.trim();
  const tpl = COMMERCE_CONFIG.EMAILJS_TEMPLATE_ID?.trim();
  const pub = COMMERCE_CONFIG.EMAILJS_PUBLIC_KEY?.trim();
  if (svc && tpl && pub) {
    const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: svc,
        template_id: tpl,
        user_id: pub,
        template_params: {
          to_email: cleanEmail,
          to_name: toName,
          from_name: fromName,
          subject,
          message,
          card_url: cardUrl,
        },
      }),
    });
    if (!res.ok) throw new Error(`EmailJS HTTP ${res.status}`);
    return { mode: 'emailjs' };
  }

  // 模式 3：零配置直开本机邮箱客户端（100% 即刻可用）
  const mailto = buildMailtoUrl({ toEmail: cleanEmail, toName, fromName, message, cardUrl, lang });
  window.location.href = mailto;
  return { mode: 'mailto', mailto };
}
