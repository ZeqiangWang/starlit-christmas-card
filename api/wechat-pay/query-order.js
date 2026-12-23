/**
 * Vercel Serverless API: GET /api/wechat-pay/query-order?outTradeNo=...&sig=...
 * 调用微信支付官方 APIv3 商户订单号查单接口，实时确认买家是否已支付成功（零数据库）
 */
import {
  getWechatConfig,
  setCorsHeaders,
  buildWechatV3AuthHeader,
  verifyOrderToken,
} from './_wechat-v3.js';

export default async function handler(req, res) {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ ok: false, paid: false, error: 'METHOD_NOT_ALLOWED' });

  const cfg = getWechatConfig();
  if (!cfg.configured) {
    return res.status(200).json({ ok: false, paid: false, code: 'NOT_CONFIGURED' });
  }

  const outTradeNo = String(req.query?.outTradeNo || req.query?.out_trade_no || '').trim();
  const sig = String(req.query?.sig || '').trim();
  if (!/^SC[A-Za-z0-9_-]{8,28}$/.test(outTradeNo) || !verifyOrderToken(outTradeNo, sig, cfg.apiV3Key)) {
    return res.status(403).json({ ok: false, paid: false, error: 'INVALID_SIG' });
  }

  try {
    const urlPath = `/v3/pay/transactions/out-trade-no/${encodeURIComponent(outTradeNo)}?mchid=${encodeURIComponent(cfg.mchid)}`;
    const authHeader = buildWechatV3AuthHeader('GET', urlPath, '', cfg);

    const wxRes = await fetch(`https://api.mch.weixin.qq.com${urlPath}`, {
      method: 'GET',
      headers: {
        Authorization: authHeader,
        Accept: 'application/json',
        'User-Agent': 'StarlitChristmasCard/1.0',
      },
    });

    const wxData = await wxRes.json();
    if (!wxRes.ok) {
      return res.status(200).json({
        ok: false,
        paid: false,
        code: wxData?.code || `WX_HTTP_${wxRes.status}`,
        message: wxData?.message || 'Query failed',
      });
    }

    const tradeState = String(wxData?.trade_state || '').toUpperCase();
    return res.status(200).json({
      ok: true,
      paid: tradeState === 'SUCCESS',
      tradeState,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      paid: false,
      message: err?.message || 'Query error',
    });
  }
}
