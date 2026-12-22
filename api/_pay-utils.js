/**
 * 支付签名与校验公共工具（零第三方 npm 依赖，纯 Node.js 原生 crypto，部署到 Vercel 零配置即跑）
 * 支持两家个人小微商户可用通道：
 *   1. 蓝兔支付（LTZF，微信/支付宝官方服务商通道）：PAY_PROVIDER=ltzf
 *   2. 虎皮椒（XunhuPay，个人微信/支付宝通道）：    PAY_PROVIDER=xunhupay
 */
import crypto from 'node:crypto';

export function md5(str) {
  return crypto.createHash('md5').update(String(str), 'utf8').digest('hex');
}

/** 蓝兔支付签名：按 ASCII 升序拼接非空参数 + &key=KEY 再转大写 MD5 */
export function signLtzf(params, key) {
  const sorted = Object.keys(params)
    .filter((k) => k !== 'sign' && params[k] !== undefined && params[k] !== null && String(params[k]) !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return md5(`${sorted}&key=${key}`).toUpperCase();
}

/** 虎皮椒签名：按 ASCII 升序拼接非空参数 + appsecret 再转小写 MD5 */
export function signXunhu(params, secret) {
  const sorted = Object.keys(params)
    .filter((k) => k !== 'hash' && params[k] !== undefined && params[k] !== null && String(params[k]) !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return md5(`${sorted}${secret}`).toLowerCase();
}

/** 生成与校验防篡改订单查询令牌（无需数据库即可防别人枚举订单号） */
export function signOrderToken(orderId, channel) {
  const salt =
    process.env.PAY_SECRET_SALT ||
    process.env.LTZF_KEY ||
    process.env.XUNHU_APPSECRET ||
    'starlit-xmas-order-salt';
  return crypto
    .createHmac('sha256', salt)
    .update(`${orderId}|${channel}`)
    .digest('hex')
    .slice(0, 32);
}

export function verifyOrderToken(orderId, channel, sig) {
  if (!orderId || !channel || !sig) return false;
  const expected = signOrderToken(orderId, channel);
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(String(sig).slice(0, 32).padEnd(32, '0')));
}

export function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
}

export function detectProvider() {
  const explicit = (process.env.PAY_PROVIDER || '').trim().toLowerCase();
  if (explicit === 'ltzf' || explicit === 'xunhupay') return explicit;
  if (process.env.LTZF_MCH_ID && process.env.LTZF_KEY) return 'ltzf';
  if (process.env.XUNHU_APPID && process.env.XUNHU_APPSECRET) return 'xunhupay';
  return '';
}

export function getPublicOrigin(req) {
  if (process.env.SITE_PUBLIC_URL) {
    return process.env.SITE_PUBLIC_URL.replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  return `${proto}://${host}`;
}
