/**
 * 微信支付官方 APIv3（Native 扫码支付）零依赖工具库：
 * - 全部 5 项凭证严格从 Vercel 环境变量读取，绝不写入前端或代码库：
 *     WECHAT_MCHID        (10 位商户号)
 *     WECHAT_APPID        (已关联的 wx 开头 AppID)
 *     WECHAT_APIV3_KEY    (32 位 APIv3 密钥)
 *     WECHAT_SERIAL_NO    (商户 API 证书序列号)
 *     WECHAT_PRIVATE_KEY  (apiclient_key.pem 完整私钥内容)
 */
import crypto from 'node:crypto';

export function getWechatConfig() {
  const mchid = String(process.env.WECHAT_MCHID || '').trim();
  const appid = String(process.env.WECHAT_APPID || '').trim();
  const apiV3Key = String(process.env.WECHAT_APIV3_KEY || '').trim();
  const serialNo = String(process.env.WECHAT_SERIAL_NO || '').trim();
  const rawKey = String(process.env.WECHAT_PRIVATE_KEY || '').trim();
  // 兼容 Vercel 单行转义 \n 或真实多行 PEM 格式
  const privateKey = rawKey.includes('\\n') ? rawKey.replace(/\\n/g, '\n') : rawKey;

  return {
    mchid,
    appid,
    apiV3Key,
    serialNo,
    privateKey,
    configured: Boolean(mchid && appid && apiV3Key && serialNo && privateKey),
  };
}

export function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
}

export function getPublicOrigin(req) {
  if (process.env.SITE_PUBLIC_URL) {
    return process.env.SITE_PUBLIC_URL.replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  return `${proto}://${host}`;
}

/** 构造微信支付 APIv3 官方 WECHATPAY2-SHA256-RSA2048 Authorization 请求头 */
export function buildWechatV3AuthHeader(method, urlPath, bodyStr, cfg) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = crypto.randomBytes(16).toString('hex');
  const message = `${method.toUpperCase()}\n${urlPath}\n${timestamp}\n${nonce}\n${bodyStr}\n`;

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(message);
  signer.end();
  const signature = signer.sign(cfg.privateKey, 'base64');

  return `WECHATPAY2-SHA256-RSA2048 mchid="${cfg.mchid}",nonce_str="${nonce}",timestamp="${timestamp}",serial_no="${cfg.serialNo}",signature="${signature}"`;
}

/** AES-256-GCM 解密微信支付 APIv3 异步回调 resource.ciphertext */
export function decryptWechatV3Resource(resource, apiV3Key) {
  const { ciphertext, nonce, associated_data: associatedData = '' } = resource || {};
  if (!ciphertext || !nonce || !apiV3Key) throw new Error('Missing decrypt params');

  const rawBuf = Buffer.from(ciphertext, 'base64');
  if (rawBuf.length <= 16) throw new Error('Invalid ciphertext length');
  const authTag = rawBuf.subarray(rawBuf.length - 16);
  const encrypted = rawBuf.subarray(0, rawBuf.length - 16);

  const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(apiV3Key, 'utf8'), Buffer.from(nonce, 'utf8'));
  if (associatedData) decipher.setAAD(Buffer.from(associatedData, 'utf8'));
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8'));
}

/** 生成与校验防篡改查单令牌（零数据库防止第三方枚举订单） */
export function signOrderToken(outTradeNo, secret) {
  return crypto
    .createHmac('sha256', secret || 'starlit-wxpay-token')
    .update(`wxv3|${outTradeNo}`)
    .digest('hex')
    .slice(0, 32);
}

export function verifyOrderToken(outTradeNo, sig, secret) {
  if (!outTradeNo || !sig) return false;
  const expected = signOrderToken(outTradeNo, secret);
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(String(sig).slice(0, 32).padEnd(32, '0')));
}
