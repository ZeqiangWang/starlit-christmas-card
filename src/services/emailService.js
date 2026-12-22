/**
 * Email 直接发送火漆信封服务（Module 6）：
 * - 若在 src/config/commerce.js 配置了 EmailJS 或自定义 EMAIL_API_ENDPOINT → 页面内一键直发到收件人邮箱
 * - 若尚未配置后端发信 → 零配置提供「直接唤起系统邮箱 (mailto:)」与「Gmail 网页版一键发信」两种顺畅发送方式
 */
import { COMMERCE_CONFIG } from '../config/commerce.js';
import { t } from '../../js/i18n.js';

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

export function composeEmailContent({ toName, fromName, message, cardUrl, lang = 'en' }) {
  const subjFn = t('emailSubjectTpl', lang);
  const bodyFn = t('emailBodyTpl', lang);
  const subject =
    typeof subjFn === 'function'
      ? subjFn(toName || '', fromName || '')
      : `✨ You've received a wax-sealed Christmas card from ${fromName || 'a friend'}`;
  const excerpt = String(message || '').trim().slice(0, 140);
  const body =
    typeof bodyFn === 'function'
      ? bodyFn(toName || '', fromName || '', excerpt, cardUrl)
      : `Hi ${toName},\n\nYou received a wax-sealed interactive Christmas card:\n${cardUrl}\n\n— ${fromName}`;
  return { subject, body };
}

export function buildMailtoUrl({ toEmail, toName, fromName, message, cardUrl, lang = 'en' }) {
  const { subject, body } = composeEmailContent({ toName, fromName, message, cardUrl, lang });
  return `mailto:${encodeURIComponent(String(toEmail || '').trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function buildGmailUrl({ toEmail, toName, fromName, message, cardUrl, lang = 'en' }) {
  const { subject, body } = composeEmailContent({ toName, fromName, message, cardUrl, lang });
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(String(toEmail || '').trim())}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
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
