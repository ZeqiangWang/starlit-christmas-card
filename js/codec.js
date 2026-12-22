/**
 * 贺卡数据编解码与 SHA-256 兑换码校验模块：
 * - 支持将 { to, from, msg, lang, theme } 压缩（浏览器原生 deflate-raw，自动降级纯 UTF-8）并转为 URL-safe Base64
 * - 支持浏览器 WebCrypto SHA-256（HTTPS / localhost），并内置纯 JS SHA-256 回退（确保任何本地局域网 HTTP 也能校验）
 */

// ── URL-safe Base64 编解码 ─────────────────────────────────
function bytesToBase64Url(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str) {
  let b64 = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function deflateBytes(bytes) {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const buf = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

async function inflateBytes(bytes) {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const buf = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

/**
 * 编码贺卡数据为紧凑的 URL 查询参数字符串
 * 前缀标记：'z.' 表示 deflate-raw 压缩；'u.' 表示未压缩 UTF-8（兼容性极强）
 */
const VALID_LANGS = ['en', 'zh', 'fr', 'es'];

/**
 * 编码贺卡数据为极致紧凑的 URL 查询参数字符串（支持 4 语言 + 12 张短 Token 照片 + fx 特效 + bgm 音乐）：
 * - 极短键名：t(to), f(from), m(msg), l(lang), c(theme), p(postmark), h(header), x(fx), b(bgm), ph(photos)
 * - 优先原生 deflate-raw ('z.')，老旧 WebView 自动降级 UTF-8 Base64URL ('u.')，兼容所有历史链接
 */
export async function encodeCardPayload(data) {
  const lang = VALID_LANGS.includes(data.lang) ? data.lang : 'en';
  const theme = data.theme || 'classicRed';
  const compact = {};
  const cleanTo = String(data.to || '').trim().slice(0, 48);
  const cleanFrom = String(data.from || '').trim().slice(0, 48);
  const cleanMsg = String(data.msg || '').trim().slice(0, 600);
  if (cleanTo) compact.t = cleanTo;
  if (cleanFrom) compact.f = cleanFrom;
  if (cleanMsg) compact.m = cleanMsg;
  if (lang !== 'en') compact.l = lang;
  if (theme !== 'classicRed') compact.c = theme;

  const postmark = String(data.postmark || '').trim().slice(0, 44);
  if (postmark) compact.p = postmark;
  const headerStyle = data.headerStyle || 'mc';
  if (headerStyle && headerStyle !== 'mc') compact.h = String(headerStyle).slice(0, 8);
  if (data.fxShort && data.fxShort !== 'st') compact.x = String(data.fxShort).slice(0, 4);
  if (data.bgmShort && data.bgmShort !== 'sc') compact.b = String(data.bgmShort).slice(0, 4);
  if (Array.isArray(data.photoTokens)) {
    const isDefaultPresets =
      data.photoTokens.length === 5 &&
      data.photoTokens.every((tok, idx) => tok === `p${idx + 1}`);
    if (!isDefaultPresets) {
      compact.ph = data.photoTokens.slice(0, 12).map((s) => String(s).slice(0, 180));
    }
  }

  const rawBytes = new TextEncoder().encode(JSON.stringify(compact));
  const compressed = await deflateBytes(rawBytes);
  if (compressed && compressed.length < rawBytes.length) {
    return 'z.' + bytesToBase64Url(compressed);
  }
  return 'u.' + bytesToBase64Url(rawBytes);
}

/** 解码 ?card=... 参数，兼容 z./u. 及历史旧版字段名；损坏时返回 null */
export async function decodeCardPayload(param) {
  if (!param || typeof param !== 'string') return null;
  const trimmed = param.trim();
  if (!trimmed) return null;

  try {
    let bytes;
    if (trimmed.startsWith('z.')) {
      const deflated = base64UrlToBytes(trimmed.slice(2));
      bytes = await inflateBytes(deflated);
      if (!bytes) return null;
    } else if (trimmed.startsWith('u.')) {
      bytes = base64UrlToBytes(trimmed.slice(2));
    } else {
      bytes = base64UrlToBytes(trimmed);
    }

    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || typeof parsed !== 'object') return null;

    const validHeaders = ['mc', 'hm', 'sd'];
    const rawHeader = String(parsed.h ?? parsed.hd ?? parsed.headerStyle ?? 'mc');
    const rawLang = String(parsed.l ?? parsed.lg ?? parsed.lang ?? 'en');
    const rawPhotos = parsed.ph ?? parsed.imgs ?? parsed.photos;

    return {
      to: String(parsed.t ?? parsed.to ?? '').trim(),
      from: String(parsed.f ?? parsed.from ?? '').trim(),
      msg: String(parsed.m ?? parsed.msg ?? '').trim(),
      lang: VALID_LANGS.includes(rawLang) ? rawLang : 'en',
      theme: parsed.c ?? parsed.th ?? parsed.theme ?? 'classicRed',
      postmark: String(parsed.p ?? parsed.pm ?? parsed.postmark ?? '').trim().slice(0, 44),
      headerStyle: validHeaders.includes(rawHeader) ? rawHeader : 'mc',
      fx: parsed.x ?? parsed.fx ?? 'st',
      bgm: parsed.b ?? parsed.bgm ?? 'sc',
      photoTokens: Array.isArray(rawPhotos) ? rawPhotos.slice(0, 12) : null,
    };
  } catch {
    return null;
  }
}

// ── SHA-256 哈希（优先原生 WebCrypto，自动降级纯 JS 实现）──────
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256Fallback(str) {
  const bytes = new TextEncoder().encode(str);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));

  for (let i = 0; i < paddedLen; i += 64) {
    for (let j = 0; j < 16; j++) w[j] = view.getUint32(i + j * 4, false);
    for (let j = 16; j < 64; j++) {
      const s0 = rotr(w[j - 15], 7) ^ rotr(w[j - 15], 18) ^ (w[j - 15] >>> 3);
      const s1 = rotr(w[j - 2], 17) ^ rotr(w[j - 2], 19) ^ (w[j - 2] >>> 10);
      w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let j = 0; j < 64; j++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA256_K[j] + w[j]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

export async function sha256Hex(text) {
  const normalized = String(text || '').trim().toUpperCase();
  if (globalThis.crypto?.subtle) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {}
  }
  return sha256Fallback(normalized);
}

/** 校验用户输入的兑换码/卡密是否匹配哈希列表 */
export async function verifyAccessCode(code, validHashes = []) {
  const cleaned = String(code || '').trim().toUpperCase();
  if (!cleaned) return false;
  const hash = await sha256Hex(cleaned);
  return validHashes.some((h) => String(h).toLowerCase() === hash);
}
