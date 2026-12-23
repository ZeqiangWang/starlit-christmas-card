/**
 * Vercel Serverless API: POST /api/create-paypal-order
 * 创建 PayPal Orders v2 跳转结账订单，自动设置 return_url = `${origin}/?payment=paypal_success`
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
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'METHOD_NOT_ALLOWED' });
  }

  const clientId = String(process.env.PAYPAL_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.PAYPAL_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) {
    return res.status(200).json({
      ok: false,
      code: 'NOT_CONFIGURED',
      message: 'PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET not configured on server',
    });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const currency = String(body.currency || 'USD').toUpperCase() === 'EUR' ? 'EUR' : 'USD';
  const originRaw = String(body.origin || req.headers.origin || 'https://starlit-christmas-card.vercel.app').trim();
  const origin = /^https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?$/.test(originRaw)
    ? originRaw
    : 'https://starlit-christmas-card.vercel.app';

  try {
    const accessToken = await getPayPalAccessToken(clientId, clientSecret);
    const orderRes = await fetch(`${getPayPalApiBase()}/v2/checkout/orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [
          {
            description: 'Starlit 3D Wax-Sealed Christmas Card · Personal Keepsake Pass',
            amount: {
              currency_code: currency,
              value: '1.99',
            },
          },
        ],
        application_context: {
          brand_name: 'Starlit Christmas Card',
          user_action: 'PAY_NOW',
          return_url: `${origin}/?payment=paypal_success`,
          cancel_url: `${origin}/`,
        },
      }),
    });

    const data = await orderRes.json();
    if (!orderRes.ok || !data?.id) {
      return res.status(200).json({
        ok: false,
        error: data?.name || 'PAYPAL_CREATE_ERROR',
        message: data?.message || `PayPal HTTP ${orderRes.status}`,
      });
    }

    const approveLink = (data.links || []).find((l) => l.rel === 'approve')?.href || '';
    return res.status(200).json({
      ok: true,
      orderId: data.id,
      approveUrl: approveLink,
      returnUrl: `${origin}/?payment=paypal_success`,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: 'SERVER_ERROR',
      message: err?.message || 'Failed to create PayPal order',
    });
  }
}
