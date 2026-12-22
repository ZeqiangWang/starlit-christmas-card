/**
 * 统一多语言“暖心邀请文案”生成器（微信 / WhatsApp / 复制邀请文案 / 邮件 / 原生发图全渠道复用）：
 * - 严格跟随所选语言，并在未填写 To / From 时优雅降级，绝不出现 undefined 或多余空行
 */

export function buildInviteMessage({ lang = 'en', to = '', from = '', url = '' } = {}) {
  const cleanTo = String(to || '').trim();
  const cleanFrom = String(from || '').trim();
  const cleanUrl = String(url || '').trim();
  const L = ['zh', 'en', 'fr', 'es'].includes(lang) ? lang : 'en';

  if (L === 'zh') {
    const lines = [];
    lines.push(cleanTo ? `🎄 给 ${cleanTo} 的一封圣诞火漆来信：` : '🎄 你收到了一封圣诞火漆来信：');
    lines.push('我为你封存了一份专属的圣诞魔法，点击拆开火漆信封，伸出手看看藏在里面的冬日惊喜吧 ✨🕯️');
    if (cleanFrom) lines.push(`—— ${cleanFrom}`);
    if (cleanUrl) {
      lines.push('');
      lines.push('💌 点击拆开贺卡：');
      lines.push(cleanUrl);
    }
    return lines.join('\n');
  }

  if (L === 'fr') {
    const lines = [];
    lines.push(
      cleanTo
        ? `✨ Bonjour ${cleanTo}, j'ai scellé un peu de magie de Noël rien que pour toi.`
        : `✨ J'ai scellé un peu de magie de Noël rien que pour toi.`
    );
    lines.push('Touche le sceau de cire pour ouvrir ta carte, puis lève la main pour une douce surprise 🎄🕯️');
    if (cleanFrom) lines.push(`— De ${cleanFrom}`);
    if (cleanUrl) {
      lines.push('');
      lines.push('💌 Ouvrir ta carte :');
      lines.push(cleanUrl);
    }
    return lines.join('\n');
  }

  if (L === 'es') {
    const lines = [];
    lines.push(
      cleanTo
        ? `✨ Hola ${cleanTo}, he sellado un poco de magia navideña solo para ti.`
        : '✨ He sellado un poco de magia navideña solo para ti.'
    );
    lines.push('Toca el sello de lacre para abrir tu tarjeta y levanta la mano para una cálida sorpresa 🎄🕯️');
    if (cleanFrom) lines.push(`— De ${cleanFrom}`);
    if (cleanUrl) {
      lines.push('');
      lines.push('💌 Abre tu tarjeta:');
      lines.push(cleanUrl);
    }
    return lines.join('\n');
  }

  // English (default)
  const lines = [];
  lines.push(
    cleanTo
      ? `✨ Hi ${cleanTo}, I sealed a little Christmas magic just for you.`
      : '✨ I sealed a little Christmas magic just for you.'
  );
  lines.push('Tap the wax seal to open your card, and raise your hand for a cozy holiday surprise 🎄🕯️');
  if (cleanFrom) lines.push(`— From ${cleanFrom}`);
  if (cleanUrl) {
    lines.push('');
    lines.push('💌 Open your card:');
    lines.push(cleanUrl);
  }
  return lines.join('\n');
}

/** 仅暖心正文（用于随信件图片一起分享时，图片已内置二维码，避免在配文中再暴露冗长网址） */
export function buildPosterCaption({ lang = 'en', to = '', from = '' } = {}) {
  return buildInviteMessage({ lang, to, from, url: '' });
}

export function buildInviteSubject({ lang = 'en', to = '', from = '' } = {}) {
  const cleanTo = String(to || '').trim();
  const cleanFrom = String(from || '').trim();
  const L = ['zh', 'en', 'fr', 'es'].includes(lang) ? lang : 'en';

  if (L === 'zh') {
    if (cleanTo && cleanFrom) return `🎄 ${cleanTo}，你收到一封来自 ${cleanFrom} 的圣诞火漆来信 ✨`;
    if (cleanTo) return `🎄 给 ${cleanTo} 的一封圣诞火漆来信 ✨`;
    if (cleanFrom) return `🎄 你收到一封来自 ${cleanFrom} 的圣诞火漆来信 ✨`;
    return '🎄 你收到了一封圣诞火漆来信 ✨';
  }
  if (L === 'fr') {
    return cleanFrom
      ? `✨ ${cleanTo ? `${cleanTo}, ` : ''}Une carte de Noël scellée à la cire de ${cleanFrom}`
      : `✨ ${cleanTo ? `${cleanTo}, ` : ''}Une carte de Noël scellée à la cire pour toi`;
  }
  if (L === 'es') {
    return cleanFrom
      ? `✨ ${cleanTo ? `${cleanTo}, ` : ''}Una tarjeta navideña con sello de lacre de ${cleanFrom}`
      : `✨ ${cleanTo ? `${cleanTo}, ` : ''}Una tarjeta navideña con sello de lacre para ti`;
  }
  return cleanFrom
    ? `✨ ${cleanTo ? `${cleanTo}, ` : ''}You've received a wax-sealed Christmas card from ${cleanFrom}`
    : `✨ ${cleanTo ? `${cleanTo}, ` : ''}You've received a wax-sealed Christmas card`;
}
