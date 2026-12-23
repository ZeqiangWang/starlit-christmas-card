/**
 * Vercel Serverless API: POST /api/wechat-pay/create-order
 * 调用微信支付官方 APIv3 Native 下单接口，实时返回 weixin://wxpay/bizpayurl?... 收款二维码链接
 */
import crypto from 'node:crypto';
import {
  getWechatConfig,
  setCorsHeaders,
  getPublicOrigin,
  buildWechatV3AuthHeader,
  signOrderToken,
} from './_wechat-v3.js';

export default async function handler(req, res) {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'METHOD_NOT_ALLOWED' });

  const cfg = getWechatConfig();
  if (!cfg.configured) {
    return res.status(200).json({
      ok: false,
      code: 'NOT_CONFIGURED',
      message: 'WeChat Pay APIv3 env vars not configured yet',
    });
  }

  try {
    const outTradeNo = `SC${Date.now()}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const origin = getPublicOrigin(req);
    const notifyUrl = `${origin}/api/wechat-pay/notify`;

    const payload = {
      appid: cfg.appid,
      mchid: cfg.mchid,
      description: '3D星光圣诞火漆互动贺卡解锁',
      out_trade_no: outTradeNo,
      notify_url: notifyUrl,
      amount: {
        total: 499, // ¥4.99（单位：分）
        currency: 'CNY',
      },
    };

    const urlPath = '/v3/pay/transactions/native';
    const bodyStr = JSON.stringify(payload);
    const authHeader = buildWechatV3AuthHeader('POST', urlPath, bodyStr, cfg);

    const wxRes = await fetch(`https://api.mch.weixin.qq.com${urlPath}`, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'StarlitChristmasCard/1.0',
      },
      body: bodyStr,
    });

    const wxData = await wxRes.json();
    if (!wxRes.ok || !wxData?.code_url) {
      return res.status(200).json({
        ok: false,
        code: wxData?.code || `WX_HTTP_${wxRes.status}`,
        message: wxData?.message || '微信支付下单失败，请稍后重试',
      });
    }

    const sig = signOrderToken(outTradeNo, cfg.apiV3Key);
    return res.status(200).json({
      ok: true,
      provider: 'wechat_v3',
      outTradeNo,
      sig,
      amount: '4.99',
      codeUrl: wxData.code_url,
      expiresIn: 300,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      code: 'SERVER_ERROR',
      message: err?.message || 'WeChat order creation error',
    });
  }
}
