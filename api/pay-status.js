/**
 * Vercel Serverless API: GET /api/pay-status?orderId=...&channel=wechat|alipay&sig=...
 * 直接向蓝兔支付 / 虎皮椒官方查单接口实时核验支付结果（零数据库、无冷启动丢单风险！）
 * 一旦官方返回已付款 → 前端 1 秒内收到 { paid: true } 并立即自动解锁使用！
 */
import {
  signLtzf,
  signXunhu,
  verifyOrderToken,
  setCorsHeaders,
  detectProvider,
} from './_pay-utils.js';

export default async function handler(req, res) {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') return res.status(204).end();

  const provider = detectProvider();
  if (!provider) {
    return res.status(200).json({ ok: false, paid: false, code: 'NOT_CONFIGURED' });
  }

  const orderId = String(req.query?.orderId || '').trim();
  const channel = req.query?.channel === 'alipay' ? 'alipay' : 'wechat';
  const sig = String(req.query?.sig || '').trim();

  if (!verifyOrderToken(orderId, channel, sig)) {
    return res.status(403).json({ ok: false, paid: false, error: 'INVALID_SIG' });
  }

  try {
    if (provider === 'ltzf') {
      const mchId = process.env.LTZF_MCH_ID.trim();
      const key = process.env.LTZF_KEY.trim();
      const params = {
        mch_id: mchId,
        out_trade_no: orderId,
        timestamp: String(Math.floor(Date.now() / 1000)),
      };
      params.sign = signLtzf(params, key);

      const endpoint =
        channel === 'alipay'
          ? 'https://api.ltzf.cn/api/alipay/get_pay_order'
          : 'https://api.ltzf.cn/api/wxpay/get_pay_order';

      const gwRes = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(params).toString(),
      });
      const gwData = await gwRes.json();
      const paid = Number(gwData.code) === 0 && Number(gwData.data?.pay_status) === 1;
      return res.status(200).json({ ok: true, paid });
    }

    if (provider === 'xunhupay') {
      const appid = process.env.XUNHU_APPID.trim();
      const secret = process.env.XUNHU_APPSECRET.trim();
      const params = {
        appid,
        out_trade_order: orderId,
        time: String(Math.floor(Date.now() / 1000)),
        nonce_str: Math.random().toString(36).slice(2, 12),
      };
      params.hash = signXunhu(params, secret);

      const gwRes = await fetch('https://api.xunhupay.com/payment/query.html', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(params).toString(),
      });
      const gwData = await gwRes.json();
      const status = String(gwData.data?.status || '').toUpperCase();
      const paid = Number(gwData.errcode) === 0 && (status === 'OD' || status === 'PAID');
      return res.status(200).json({ ok: true, paid });
    }

    return res.status(200).json({ ok: false, paid: false });
  } catch (err) {
    return res.status(500).json({ ok: false, paid: false, message: err?.message || 'Query error' });
  }
}
