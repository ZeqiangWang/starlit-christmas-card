/**
 * Vercel Serverless API: POST /api/wechat-pay/notify
 * 接收微信支付 APIv3 异步支付结果通知，使用 WECHAT_APIV3_KEY 解密验真并按官方规范回复 200 SUCCESS
 */
import { getWechatConfig, decryptWechatV3Resource } from './_wechat-v3.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ code: 'FAIL', message: 'Method Not Allowed' });
  }

  const cfg = getWechatConfig();
  if (!cfg.apiV3Key) {
    return res.status(500).json({ code: 'FAIL', message: 'Not configured' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    if (!body?.resource?.ciphertext) {
      return res.status(400).json({ code: 'FAIL', message: 'Missing resource' });
    }

    const decrypted = decryptWechatV3Resource(body.resource, cfg.apiV3Key);
    if (!decrypted?.out_trade_no || decrypted?.mchid !== cfg.mchid) {
      return res.status(400).json({ code: 'FAIL', message: 'Merchant mismatch' });
    }

    // 微信支付官方 APIv3 要求返回 HTTP 200 + { code: 'SUCCESS', message: '成功' } 停止重推
    return res.status(200).json({ code: 'SUCCESS', message: '成功' });
  } catch (err) {
    return res.status(400).json({ code: 'FAIL', message: err?.message || 'Decrypt failed' });
  }
}
