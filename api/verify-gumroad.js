/**
 * Vercel Serverless API: POST /api/verify-gumroad
 * 服务端代理转发 Gumroad License Key 核销请求（彻底解决浏览器直接调 Gumroad API 的 CORS 跨域问题）
 *
 * Vercel 环境变量（推荐优先使用环境变量，也可由前端传入 commerce.js 中的公开 product_id）：
 *   GUMROAD_PRODUCT_ID = 你的 Gumroad 商品 ID（在 Gumroad 商品后台查看）
 */
import { setCorsHeaders } from './_pay-utils.js';

export default async function handler(req, res) {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, valid: false, error: 'METHOD_NOT_ALLOWED' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const licenseKey = String(body.license_key || body.licenseKey || '').trim();
    const productId = String(process.env.GUMROAD_PRODUCT_ID || body.product_id || body.productId || '').trim();

    if (!licenseKey) {
      return res.status(400).json({ ok: false, valid: false, error: 'MISSING_LICENSE_KEY' });
    }
    if (!productId) {
      return res.status(200).json({
        ok: false,
        valid: false,
        code: 'NOT_CONFIGURED',
        message: 'GUMROAD_PRODUCT_ID not configured',
      });
    }

    const form = new URLSearchParams();
    form.set('product_id', productId);
    form.set('license_key', licenseKey);
    form.set('increment_uses_count', 'true');

    const grRes = await fetch('https://api.gumroad.com/v2/licenses/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });

    let data = null;
    try {
      data = await grRes.json();
    } catch {
      data = null;
    }

    const refunded = Boolean(data?.purchase?.refunded || data?.purchase?.chargebacked);
    const valid = Boolean(grRes.ok && data?.success && !refunded);

    return res.status(200).json({
      ok: true,
      valid,
      uses: Number(data?.uses || 0),
      message: valid ? 'License verified' : data?.message || 'Invalid license key',
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      valid: false,
      error: 'SERVER_ERROR',
      message: err?.message || 'Gumroad verification failed',
    });
  }
}
