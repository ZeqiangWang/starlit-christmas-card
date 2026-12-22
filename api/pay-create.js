/**
 * Vercel Serverless API: POST /api/pay-create
 * 为前端实时生成 ¥4.99 微信 / 支付宝收款二维码（零数据库，直接对接蓝兔支付或虎皮椒）
 *
 * Vercel 环境变量配置（任选其一即可生效）：
 * 【方案 1：蓝兔支付 ltzf.cn（推荐，支持个人微信小微商户 + 支付宝）】
 *   PAY_PROVIDER = ltzf
 *   LTZF_MCH_ID  = 你的蓝兔商户号
 *   LTZF_KEY     = 你的蓝兔商户密钥
 *
 * 【方案 2：虎皮椒 xunhupay.com（支持个人微信 + 支付宝）】
 *   PAY_PROVIDER    = xunhupay
 *   XUNHU_APPID     = 你的虎皮椒 APPID
 *   XUNHU_APPSECRET = 你的虎皮椒 APPSECRET
 *   XUNHU_GATEWAY   = https://api.xunhupay.com/payment/do.html （可选，默认此值）
 */
import {
  signLtzf,
  signXunhu,
  signOrderToken,
  setCorsHeaders,
  detectProvider,
  getPublicOrigin,
} from './_pay-utils.js';

export default async function handler(req, res) {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'METHOD_NOT_ALLOWED' });

  const provider = detectProvider();
  if (!provider) {
    return res.status(200).json({
      ok: false,
      code: 'NOT_CONFIGURED',
      message: 'Payment gateway env vars not configured yet',
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const channel = body.channel === 'alipay' ? 'alipay' : 'wechat';
    const amount = '4.99';
    const orderId = `SC${Date.now()}${Math.floor(1000 + Math.random() * 9000)}`;
    const origin = getPublicOrigin(req);
    const notifyUrl = `${origin}/api/pay-notify?provider=${provider}&channel=${channel}`;
    const sig = signOrderToken(orderId, channel);

    if (provider === 'ltzf') {
      const mchId = process.env.LTZF_MCH_ID.trim();
      const key = process.env.LTZF_KEY.trim();
      const timestamp = String(Math.floor(Date.now() / 1000));
      const params = {
        mch_id: mchId,
        out_trade_no: orderId,
        total_fee: amount,
        body: '3D星光圣诞贺卡定制解锁',
        timestamp,
        notify_url: notifyUrl,
      };
      params.sign = signLtzf(params, key);

      const endpoint =
        channel === 'alipay'
          ? 'https://api.ltzf.cn/api/alipay/native'
          : 'https://api.ltzf.cn/api/wxpay/native';

      const formBody = new URLSearchParams(params).toString();
      const gwRes = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formBody,
      });
      const gwData = await gwRes.json();

      if (Number(gwData.code) !== 0 || !gwData.data) {
        return res.status(200).json({
          ok: false,
          code: 'GATEWAY_ERROR',
          message: gwData.msg || '创建蓝兔支付订单失败',
        });
      }

      return res.status(200).json({
        ok: true,
        provider: 'ltzf',
        channel,
        orderId,
        sig,
        amount,
        qrImg: gwData.data.QRcode_url || '',
        codeUrl: gwData.data.code_url || '',
        expiresIn: 300,
      });
    }

    if (provider === 'xunhupay') {
      const appid = process.env.XUNHU_APPID.trim();
      const secret = process.env.XUNHU_APPSECRET.trim();
      const gateway = (process.env.XUNHU_GATEWAY || 'https://api.xunhupay.com/payment/do.html').trim();
      const params = {
        version: '1.1',
        appid,
        trade_order_id: orderId,
        total_fee: amount,
        title: '3D星光圣诞贺卡定制解锁',
        time: String(Math.floor(Date.now() / 1000)),
        notify_url: notifyUrl,
        return_url: `${origin}/zh/`,
        nonce_str: Math.random().toString(36).slice(2, 12),
        type: channel === 'alipay' ? 'ALIPAY' : 'WAP',
        wap_url: origin,
        wap_name: '星光贺卡工坊',
      };
      params.hash = signXunhu(params, secret);

      const gwRes = await fetch(gateway, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(params).toString(),
      });
      const gwData = await gwRes.json();

      if (Number(gwData.errcode) !== 0) {
        return res.status(200).json({
          ok: false,
          code: 'GATEWAY_ERROR',
          message: gwData.errmsg || '创建虎皮椒支付订单失败',
        });
      }

      return res.status(200).json({
        ok: true,
        provider: 'xunhupay',
        channel,
        orderId,
        sig,
        amount,
        qrImg: gwData.url_qrcode || '',
        codeUrl: gwData.url || '',
        expiresIn: 300,
      });
    }

    return res.status(200).json({ ok: false, code: 'UNSUPPORTED_PROVIDER' });
  } catch (err) {
    return res.status(500).json({ ok: false, code: 'SERVER_ERROR', message: err?.message || 'Unknown error' });
  }
}
