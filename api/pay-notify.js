/**
 * Vercel Serverless API: POST /api/pay-notify
 * 接收蓝兔支付 / 虎皮椒的异步支付成功回调并验签回复 SUCCESS，确保支付平台完成结算闭环。
 */
import { signLtzf, signXunhu, detectProvider } from './_pay-utils.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).send('METHOD_NOT_ALLOWED');

  const provider = String(req.query?.provider || detectProvider()).toLowerCase();
  const data = typeof req.body === 'string' ? Object.fromEntries(new URLSearchParams(req.body)) : req.body || {};

  try {
    if (provider === 'ltzf' && process.env.LTZF_KEY) {
      const expected = signLtzf(data, process.env.LTZF_KEY.trim());
      if (String(data.sign || '').toUpperCase() !== expected) {
        return res.status(400).send('FAIL');
      }
      return res.status(200).send('SUCCESS');
    }

    if (provider === 'xunhupay' && process.env.XUNHU_APPSECRET) {
      const expected = signXunhu(data, process.env.XUNHU_APPSECRET.trim());
      if (String(data.hash || '').toLowerCase() !== expected) {
        return res.status(400).send('fail');
      }
      return res.status(200).send('success');
    }

    return res.status(200).send('SUCCESS');
  } catch {
    return res.status(500).send('FAIL');
  }
}
