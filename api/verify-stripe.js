/**
 * Vercel Serverless API: GET /api/verify-stripe?session_id=cs_live_...
 * 核验 Stripe Payment Link / Checkout Session 付款状态（STRIPE_SECRET_KEY 仅存 Vercel 环境变量，绝不暴露前端！）
 *
 * Vercel 环境变量配置：
 *   STRIPE_SECRET_KEY = sk_live_...（或测试期 sk_test_...）
 */
import { setCorsHeaders } from './_pay-utils.js';

export default async function handler(req, res) {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, paid: false, error: 'METHOD_NOT_ALLOWED' });
  }

  const secretKey = String(process.env.STRIPE_SECRET_KEY || '').trim();
  if (!secretKey) {
    return res.status(200).json({
      ok: false,
      paid: false,
      code: 'NOT_CONFIGURED',
      message: 'STRIPE_SECRET_KEY not configured on server',
    });
  }

  const sessionId = String(req.query?.session_id || req.query?.checkout_session_id || '').trim();
  if (!/^cs_(test|live)_[a-zA-Z0-9_]+$/.test(sessionId)) {
    return res.status(400).json({ ok: false, paid: false, error: 'INVALID_SESSION_ID' });
  }

  try {
    const stripeRes = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${secretKey}`,
        },
      }
    );

    const data = await stripeRes.json();
    if (!stripeRes.ok) {
      return res.status(200).json({
        ok: false,
        paid: false,
        error: data?.error?.code || 'STRIPE_ERROR',
        message: data?.error?.message || `Stripe HTTP ${stripeRes.status}`,
      });
    }

    const amountTotal = Number(data?.amount_total || 0);
    const amountOk = !amountTotal || amountTotal >= 299;
    const paid = (data?.payment_status === 'paid' || data?.status === 'complete') && amountOk;
    return res.status(200).json({
      ok: true,
      paid,
      currency: String(data?.currency || '').toUpperCase(),
      amountTotal,
      expectedAmountCents: 299,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      paid: false,
      error: 'SERVER_ERROR',
      message: err?.message || 'Stripe verification failed',
    });
  }
}
