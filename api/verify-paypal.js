/**
 * Vercel Serverless API: GET / POST /api/verify-paypal?token=<PAYPAL_ORDER_ID>
 * 核验并捕获 PayPal Orders v2 付款状态（PAYPAL_CLIENT_SECRET 仅存 Vercel 环境变量，绝不暴露前端！）
 *
 * Vercel 环境变量配置：
 *   PAYPAL_CLIENT_ID     = PayPal Live App Client ID
 *   PAYPAL_CLIENT_SECRET = PayPal Live App Secret
 *   PAYPAL_ENV           = 'live'（默认）或 'sandbox'
 */
import { setCorsHeaders } from './_pay-utils.js';

function getPayPalApiBase() {
  return String(process.env.PAYPAL_ENV || '').toLowerCase() === 'sandbox'
    ? 'https://api-m.sandbox.paypal.com'
    : 'https://api-m.paypal.com';
}

async function getPayPalAccessToken(clientId, clientSecret) {
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const res = await fetch(`${getPayPalApiBase()}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  const data = await res.json();
  if (!res.ok || !data?.access_token) {
    throw new Error(data?.error_description || data?.error || `PayPal OAuth HTTP ${res.status}`);
  }
  return data.access_token;
}

export default async function handler(req, res) {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ ok: false, paid: false, error: 'METHOD_NOT_ALLOWED' });
  }

  const clientId = String(process.env.PAYPAL_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.PAYPAL_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) {
    return res.status(200).json({
      ok: false,
      paid: false,
      code: 'NOT_CONFIGURED',
      message: 'PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET not configured on server',
    });
  }

  const body = req.method === 'POST' && req.body && typeof req.body === 'object' ? req.body : {};
  const orderId = String(
    req.query?.token || req.query?.orderId || body.token || body.orderId || ''
  ).trim();

  if (!/^[A-Z0-9_-]{8,64}$/i.test(orderId)) {
    return res.status(400).json({ ok: false, paid: false, error: 'INVALID_ORDER_ID' });
  }

  try {
    const accessToken = await getPayPalAccessToken(clientId, clientSecret);
    const apiBase = getPayPalApiBase();

    // 1. 查询订单当前状态
    const orderRes = await fetch(`${apiBase}/v2/checkout/orders/${encodeURIComponent(orderId)}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    });
    let orderData = await orderRes.json();
    if (!orderRes.ok) {
      return res.status(200).json({
        ok: false,
        paid: false,
        error: orderData?.name || 'PAYPAL_ORDER_ERROR',
        message: orderData?.message || `PayPal HTTP ${orderRes.status}`,
      });
    }

    // 2. 若买家刚完成外部跳转审批（APPROVED），服务端立即完成扣款捕获（capture）
    if (orderData?.status === 'APPROVED') {
      const capRes = await fetch(
        `${apiBase}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
        }
      );
      const capData = await capRes.json();
      if (capRes.ok && capData?.status) {
        orderData = capData;
      }
    }

    const status = String(orderData?.status || '').toUpperCase();
    const unit = orderData?.purchase_units?.[0] || {};
    const capture = unit?.payments?.captures?.[0] || {};
    const paidAmount = Number(capture?.amount?.value ?? unit?.amount?.value ?? 0);
    const amountOk = !paidAmount || Math.abs(paidAmount - 2.99) < 0.01;
    const paid = status === 'COMPLETED' && amountOk;
    return res.status(200).json({
      ok: true,
      paid,
      status,
      amount: paidAmount ? paidAmount.toFixed(2) : '2.99',
      orderId,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      paid: false,
      error: 'SERVER_ERROR',
      message: err?.message || 'PayPal verification failed',
    });
  }
}
