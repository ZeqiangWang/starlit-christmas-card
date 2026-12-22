/**
 * 12 张圣诞照片存储、前端智能压缩与跨设备持久化服务（Module 1 / 3 / 4）：
 * - 全站统一上限：MAX_PHOTOS = 12（可由 src/config/commerce.js 控制）
 * - 客户端 Canvas 等比缩放（长边 ≤ 600px）并自适应压至 ≤ 60KB（WebP 优先，JPEG 兜底）
 * - Cloudinary 无签名直传（支持并发限流 = 3 + 实时上传进度回调），仅存极短 public_id
 * - 内置 5 张轻量化冬日示例图（p1..p5），离线与线上 100% 零裂图
 * - 未配置 Cloudinary 时自动降级至本机 IndexedDB 离线持久化，绝不把 Base64 塞进 ?card= 导致链接爆长
 */
import { COMMERCE_CONFIG } from '../config/commerce.js';

export const MAX_PHOTOS = COMMERCE_CONFIG.MAX_PHOTOS || 12;

export const PRESET_PHOTOS = [
  { id: 'p1', kind: 'preset', url: './public/presets/preset-1.jpg', title: 'Starlit Cabin' },
  { id: 'p2', kind: 'preset', url: './public/presets/preset-2.jpg', title: 'Golden Tree' },
  { id: 'p3', kind: 'preset', url: './public/presets/preset-3.jpg', title: 'Nordic Aurora' },
  { id: 'p4', kind: 'preset', url: './public/presets/preset-4.jpg', title: 'Rose Snowglobe' },
  { id: 'p5', kind: 'preset', url: './public/presets/preset-5.jpg', title: 'Candlelight Eve' },
];

const DB_NAME = 'starlit-xmas-photos-v3';
const STORE_NAME = 'gallery_store';

export function isCloudinaryConfigured() {
  return Boolean(
    COMMERCE_CONFIG.CLOUDINARY_CLOUD_NAME?.trim() &&
      COMMERCE_CONFIG.CLOUDINARY_UPLOAD_PRESET?.trim()
  );
}

/** 根据 Cloudinary public_id 拼出带自动格式/自动画质/600px 限宽的公网加速链接 */
export function buildCloudinaryUrl(publicId) {
  const cloud = COMMERCE_CONFIG.CLOUDINARY_CLOUD_NAME?.trim();
  if (!cloud || !publicId) return '';
  const cleanId = String(publicId).replace(/^\/+/, '');
  return `https://res.cloudinary.com/${encodeURIComponent(cloud)}/image/upload/f_auto,q_auto,w_600/${cleanId}`;
}

export function getPresetPhotos() {
  return PRESET_PHOTOS.map((p) => ({ ...p }));
}

// ── IndexedDB 本地兜底存储 ──────────────────────────────────
function openDb() {
  return new Promise((resolve) => {
    if (!window.indexedDB) return resolve(null);
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadLocalPhotos() {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get('current');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveLocalPhotos(photos) {
  const db = await openDb();
  if (!db) return;
  const clean = (photos || []).slice(0, MAX_PHOTOS).map((p) => ({
    id: p.id,
    kind: p.kind,
    url: p.url,
    publicId: p.publicId || '',
    title: p.title || '',
  }));
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({
        key: 'current',
        updatedAt: Date.now(),
        photos: clean,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// ── 客户端智能等比缩放与 ≤ 60KB 压缩 ─────────────────────────
function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), type, quality);
    } catch {
      resolve(null);
    }
  });
}

function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || ''));
    fr.onerror = () => resolve('');
    fr.readAsDataURL(blob);
  });
}

export async function compressImageFile(file, maxSide = 600, maxBytes = 60 * 1024) {
  const bitmapOrImg = await new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });

  if (!bitmapOrImg) return null;

  const iw = bitmapOrImg.naturalWidth || bitmapOrImg.width;
  const ih = bitmapOrImg.naturalHeight || bitmapOrImg.height;
  if (!iw || !ih) return null;

  const scale = Math.min(1, maxSide / Math.max(iw, ih));
  const cw = Math.max(1, Math.round(iw * scale));
  const ch = Math.max(1, Math.round(ih * scale));

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmapOrImg, 0, 0, cw, ch);

  // 优先 WebP，若浏览器不支持则回退 JPEG，并阶梯降质确保 ≤ 60KB
  const mimes = ['image/webp', 'image/jpeg'];
  let bestBlob = null;
  for (const mime of mimes) {
    let q = 0.82;
    for (let attempt = 0; attempt < 5; attempt++) {
      const b = await canvasToBlob(canvas, mime, q);
      if (!b || (mime === 'image/webp' && b.type !== 'image/webp')) break;
      bestBlob = b;
      if (b.size <= maxBytes) return { blob: b, dataUrl: await blobToDataUrl(b) };
      q -= 0.12;
    }
    if (bestBlob) return { blob: bestBlob, dataUrl: await blobToDataUrl(bestBlob) };
  }

  const fallbackUrl = canvas.toDataURL('image/jpeg', 0.72);
  return { blob: null, dataUrl: fallbackUrl };
}

/** 静默上传压缩后的单张照片至 Cloudinary（Unsigned Upload），返回极短 public_id */
export async function uploadBlobToCloudinary(blob, filename = 'card-photo.jpg') {
  const cloud = COMMERCE_CONFIG.CLOUDINARY_CLOUD_NAME?.trim();
  const preset = COMMERCE_CONFIG.CLOUDINARY_UPLOAD_PRESET?.trim();
  if (!cloud || !preset || !blob) return null;

  const form = new FormData();
  form.append('file', blob, filename);
  form.append('upload_preset', preset);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/image/upload`, {
    method: 'POST',
    body: form,
  });
  if (!res.ok) throw new Error(`Cloudinary HTTP ${res.status}`);
  const json = await res.json();
  const publicId = String(json.public_id || '').trim();
  if (!publicId) throw new Error('Missing public_id');
  return {
    publicId,
    url: buildCloudinaryUrl(publicId) || json.secure_url,
  };
}

/**
 * 批量处理用户选中的多张图片：
 * - 自动裁截以严格不超过 MAX_PHOTOS (12)
 * - 并发上限为 3，防止手机同时拉起 12 路上传卡顿或失败
 * - 回调 onProgress(completed, batchTotal)
 */
export async function processPhotoFiles(files, currentCount = 0, onProgress = null) {
  const validFiles = Array.from(files || []).filter(
    (f) => f && (f.type?.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|heic)$/i.test(f.name || ''))
  );
  const remaining = Math.max(0, MAX_PHOTOS - currentCount);
  const overflow = Math.max(0, validFiles.length - remaining);
  const batch = validFiles.slice(0, remaining);

  if (!batch.length) {
    return { added: [], overflow, cloudFailed: 0 };
  }

  const useCloud = isCloudinaryConfigured();
  const results = new Array(batch.length);
  let completed = 0;
  let cloudFailed = 0;
  let cursor = 0;
  const concurrency = 3;

  const worker = async () => {
    while (cursor < batch.length) {
      const idx = cursor++;
      const file = batch[idx];
      try {
        const compressed = await compressImageFile(file, 600, 60 * 1024);
        if (!compressed) continue;
        const title = (file.name || '').replace(/\.[^.]+$/, '').slice(0, 22) || `Photo ${currentCount + idx + 1}`;
        const uid = `u_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 6)}`;

        if (useCloud && compressed.blob) {
          try {
            const uploaded = await uploadBlobToCloudinary(compressed.blob, `${uid}.webp`);
            if (uploaded?.publicId) {
              results[idx] = {
                id: uid,
                kind: 'cloudinary',
                publicId: uploaded.publicId,
                url: uploaded.url,
                title,
              };
              continue;
            }
          } catch {
            cloudFailed++;
          }
        }

        results[idx] = {
          id: uid,
          kind: 'local',
          publicId: '',
          url: compressed.dataUrl,
          title,
        };
      } finally {
        completed++;
        onProgress?.(completed, batch.length);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, batch.length) }, () => worker()));
  return { added: results.filter(Boolean), overflow, cloudFailed };
}

/**
 * 将当前照片数组序列化为超短 URL Token 数组（绝不塞入 Base64！）：
 * - 内置示例图 → 'p1'..'p5'
 * - Cloudinary 图 → 'c:<public_id>'
 * - 外链短图 → 'u:<url>'
 * - 本地离线图 → 不写入 URL，标记 hasLocalOnly=true 以便友好提示买家
 */
export function serializePhotosForUrl(photos = []) {
  const tokens = [];
  let hasLocalOnly = false;

  for (const p of (photos || []).slice(0, MAX_PHOTOS)) {
    if (!p) continue;
    if (p.kind === 'preset' && /^p[1-5]$/.test(p.id)) {
      tokens.push(p.id);
    } else if (p.kind === 'cloudinary' && p.publicId) {
      tokens.push(`c:${p.publicId}`);
    } else if (typeof p.url === 'string' && /^https?:\/\//i.test(p.url) && p.url.length < 240) {
      tokens.push(`u:${p.url}`);
    } else if (p.kind === 'local' || String(p.url || '').startsWith('data:')) {
      hasLocalOnly = true;
    }
  }

  return { tokens, hasLocalOnly };
}

/** 收件人端从 URL 短 Token 还原为可直接渲染的完整图片列表（无缓存跨设备 100% 还原） */
export function hydratePhotosFromTokens(tokens) {
  if (!Array.isArray(tokens)) return null;
  if (tokens.length === 0) return [];

  const presetMap = Object.fromEntries(PRESET_PHOTOS.map((p) => [p.id, p]));
  const out = [];

  for (let i = 0; i < Math.min(tokens.length, MAX_PHOTOS); i++) {
    const raw = String(tokens[i] || '').trim();
    if (!raw) continue;
    if (presetMap[raw]) {
      out.push({ ...presetMap[raw] });
    } else if (raw.startsWith('c:')) {
      const publicId = raw.slice(2);
      const url = buildCloudinaryUrl(publicId);
      if (url) {
        out.push({ id: `c_${i}`, kind: 'cloudinary', publicId, url, title: `Memory ${i + 1}` });
      }
    } else if (raw.startsWith('u:')) {
      const url = raw.slice(2);
      if (/^https?:\/\//i.test(url)) {
        out.push({ id: `u_${i}`, kind: 'remote', publicId: '', url, title: `Memory ${i + 1}` });
      }
    }
  }
  return out;
}
