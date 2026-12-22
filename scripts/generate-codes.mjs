#!/usr/bin/env node
/**
 * 批量生成商业化明文卡密与对应 SHA-256 哈希数组（跨平台 Node.js 版）
 * 用法：node scripts/generate-codes.mjs 30 XMAS26
 */
import crypto from 'node:crypto';

const count = Math.max(1, Number(process.argv[2]) || 20);
const prefix = (process.argv[3] || 'XMAS26').toUpperCase();
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function segment(len) {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

const plains = [];
const hashes = [];

for (let i = 0; i < count; i++) {
  const code = `${prefix}-${segment(4)}-${segment(4)}`;
  const hash = crypto.createHash('sha256').update(code).digest('hex');
  plains.push(code);
  hashes.push(hash);
}

console.log('\n===== 明文卡密（仅用于发货，请勿提交到公开仓库）=====');
plains.forEach((c) => console.log(c));

console.log('\n===== SHA-256 哈希数组（粘贴到 src/config/commerce.js 的 VALID_CODE_HASHES）=====');
console.log('VALID_CODE_HASHES: [');
hashes.forEach((h) => console.log(`  '${h}',`));
console.log('],\n');
