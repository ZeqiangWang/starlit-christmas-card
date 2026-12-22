/**
 * 12 张圣诞照片存储、高清智能压缩与 Cloudinary 无签名直传服务：
 * - 全站统一上限：MAX_PHOTOS = 12（由 src/config/commerce.js 控制）
 * - 高清压缩：长边上限 1280px，输出质量 0.88（单张清晰锐利且可控在 ~150-250KB 内）
 * - Cloudinary Unsigned Upload：
 *     1. 严格使用 https://api.cloudinary.com/v1_1/${cloudName}/image/upload
 *     2. 严禁手动设置 Content-Type（由浏览器自动附带 multipart boundary）
 *     3. FormData 仅传 Unsigned Preset 允许的 file（带匹配 MIME 的合法文件名）与 upload_preset
 *     4. 非 200 时解析 error.message 并在控制台与返回结果中暴露真实错误，绝不静默吞错
 *     5. 读取云端图直接使用清晰原上传图（零二次降质，不额外消耗转换额度）
 * - 未配置 Cloudinary 时自动降级至本机 IndexedDB 离线持久化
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
const PLACEHOLDER_RE = /^(your_|demo_placeholder|<.*>|xxx+|replace_me)$/i;

/** 读取生效的 Cloudinary 配置（支持 commerce.js 主配置 + 运行时覆盖，过滤空值与占位符） */
export function getCloudinaryConfig() {
  const runtime = (typeof window !== 'undefined' && window.__STARLIT_CLOUDINARY__) || null;
  let storedCloud = '';
  let storedPreset = '';
  try {
    storedCloud = localStorage.getItem('starlit_cloudinary_cloud') || '';
    storedPreset = localStorage.getItem('starlit_cloudinary_preset') || '';
  } catch {}

  const cloudName = String(
    runtime?.cloudName || COMMERCE_CONFIG.CLOUDINARY_CLOUD_NAME || storedCloud || ''
  ).trim();
  const uploadPreset = String(
    runtime?.uploadPreset || COMMERCE_CONFIG.CLOUDINARY_UPLOAD_PRESET || storedPreset || ''
  ).trim();

  const validCloud = cloudName && !PLACEHOLDER_RE.test(cloudName) ? cloudName : '';
  const validPreset = uploadPreset && !PLACEHOLDER_RE.test(uploadPreset) ? uploadPreset : '';
  return { cloudName: validCloud, uploadPreset: validPreset };
}

export function isCloudinaryConfigured() {
  const { cloudName, uploadPreset } = getCloudinaryConfig();
  return Boolean(cloudName && uploadPreset);
}

/** 根据 Cloudinary public_id 拼出高清原上传图链接（不降采为低清缩略图，省去实时转换额度） */
export function buildCloudinaryUrl(publicId) {
  const { cloudName } = getCloudinaryConfig();
  if (!cloudName || !publicId) return '';
  const cleanId = String(publicId).replace(/^\/+/, '');
  return `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/upload/${cleanId}`;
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

// ── 客户端高清等比缩放（长边 ≤ 1280px，质量 0.88，可控在 150-250KB） ──
function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    try {
      if (typeof canvas.toBlob !== 'function') return resolve(null);
      canvas.toBlob((b) => resolve(b && b.size > 0 ? b : null), type, quality);
    } catch {
      resolve(null);
    }
  });
}

function dataUrlToBlob(dataUrl) {
  try {
    const [head, body] = String(dataUrl || '').split(',');
    const mime = (head.match(/data:([^;]+)/) || [])[1] || 'image/jpeg';
    const bin = atob(body || '');
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  } catch {
    return null;
  }
}

function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || ''));
    fr.onerror = () => resolve('');
    fr.readAsDataURL(blob);
  });
}

function extForMime(mime) {
  const m = String(mime || '').toLowerCase();
  if (m.includes('webp')) return 'webp';
  if (m.includes('png')) return 'png';
  if (m.includes('gif')) return 'gif';
  return 'jpg';
}

export async function compressImageFile(file, maxSide = 1280, quality = 0.88, softMaxBytes = 280 * 1024) {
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

  // 特殊格式（如部分 HEIC）浏览器无法直接画到 Canvas 时，优雅降级直传原始文件，防止空文件失败
  if (!bitmapOrImg) {
    if (file && file.size > 0) {
      const fallbackDataUrl = await blobToDataUrl(file);
      return {
        blob: file,
        mime: file.type || 'image/jpeg',
        ext: extForMime(file.type),
        dataUrl: fallbackDataUrl,
      };
    }
    return null;
  }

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
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmapOrImg, 0, 0, cw, ch);

  // 优先 WebP（若浏览器支持且真实产出 image/webp），否则使用高清 JPEG；绝不暴降画质
  const candidates = ['image/webp', 'image/jpeg'];
  for (const mime of candidates) {
    const qSteps = [quality, 0.84, 0.78];
    let lastValid = null;
    for (const q of qSteps) {
      const b = await canvasToBlob(canvas, mime, q);
      if (!b || (mime === 'image/webp' && b.type !== 'image/webp')) break;
      lastValid = b;
      if (b.size <= softMaxBytes) {
        return {
          blob: b,
          mime: b.type || mime,
          ext: extForMime(b.type || mime),
          dataUrl: await blobToDataUrl(b),
        };
      }
    }
    if (lastValid) {
      return {
        blob: lastValid,
        mime: lastValid.type || mime,
        ext: extForMime(lastValid.type || mime),
        dataUrl: await blobToDataUrl(lastValid),
      };
    }
  }

  // canvas.toBlob 全部不可用时的稳健兜底：从 toDataURL 转回合法 JPEG Blob
  const fallbackUrl = canvas.toDataURL('image/jpeg', quality);
  const fallbackBlob = dataUrlToBlob(fallbackUrl) || file;
  return {
    blob: fallbackBlob,
    mime: fallbackBlob?.type || 'image/jpeg',
    ext: extForMime(fallbackBlob?.type || 'image/jpeg'),
    dataUrl: fallbackUrl,
  };
}

/**
 * 静默上传单张高清照片至 Cloudinary（Unsigned Upload）：
 * - 严格不手写 Content-Type header，由浏览器自动设置 multipart/form-data boundary
 * - FormData 仅附加 file（带合法文件名与 MIME）与 upload_preset，无冲突字段
 * - 非 200 时解析 error.message 并在控制台完整打印，绝不静默吞错
 */
export async function uploadBlobToCloudinary(blob, filename = 'photo.jpg') {
  const { cloudName, uploadPreset } = getCloudinaryConfig();
  if (!cloudName || !uploadPreset) {
    throw new Error('Cloudinary 未配置（请在 src/config/commerce.js 填写 CLOUDINARY_CLOUD_NAME 和 CLOUDINARY_UPLOAD_PRESET）');
  }
  if (!blob || !blob.size) {
    throw new Error('图片文件为空，无法上传');
  }

  const mime = blob.type || 'image/jpeg';
  const safeExt = extForMime(mime);
  const baseName = String(filename || 'photo').replace(/\.[^.]+$/, '');
  const finalName = `${baseName}.${safeExt}`;

  // 构造带合法文件名与 MIME 类型的 File 对象（兼容 iOS Safari / Chrome FormData）
  let uploadPayload = blob;
  try {
    uploadPayload = new File([blob], finalName, { type: mime });
  } catch {
    uploadPayload = blob;
  }

  const form = new FormData();
  form.append('file', uploadPayload, finalName);
  form.append('upload_preset', uploadPreset);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`;
  const res = await fetch(endpoint, {
    method: 'POST',
    body: form,
  });

  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }

  if (!res.ok) {
    const cloudMsg = json?.error?.message || `HTTP ${res.status}`;
    console.error('[Cloudinary Upload Failed]', {
      status: res.status,
      endpoint,
      uploadPreset,
      mime,
      sizeBytes: blob.size,
      error: json?.error || cloudMsg,
    });
    throw new Error(cloudMsg);
  }

  const publicId = String(json?.public_id || '').trim();
  const secureUrl = String(json?.secure_url || '').trim();
  if (!publicId && !secureUrl) {
    console.error('[Cloudinary Upload Failed] Unexpected payload:', json);
    throw new Error('Cloudinary 返回缺少 secure_url / public_id');
  }

  return {
    publicId,
    secureUrl: secureUrl || buildCloudinaryUrl(publicId),
    url: secureUrl || buildCloudinaryUrl(publicId),
  };
}

/**
 * 批量处理用户选中的多张图片：
 * - 自动裁截以严格不超过 MAX_PHOTOS (12)
 * - 并发上限为 3，防止手机同时拉起 12 路上传卡顿或失败
 * - 暴露真实 cloudErrors 列表，避免吞掉上传失败原因
 */
export async function processPhotoFiles(files, currentCount = 0, onProgress = null) {
  const validFiles = Array.from(files || []).filter(
    (f) => f && (f.type?.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(f.name || ''))
  );
  const remaining = Math.max(0, MAX_PHOTOS - currentCount);
  const overflow = Math.max(0, validFiles.length - remaining);
  const batch = validFiles.slice(0, remaining);

  if (!batch.length) {
    return { added: [], overflow, cloudFailed: 0, cloudErrors: [] };
  }

  const useCloud = isCloudinaryConfigured();
  const results = new Array(batch.length);
  const cloudErrors = [];
  let completed = 0;
  let cloudFailed = 0;
  let cursor = 0;
  const concurrency = 3;

  const worker = async () => {
    while (cursor < batch.length) {
      const idx = cursor++;
      const file = batch[idx];
      try {
        const compressed = await compressImageFile(file, 1280, 0.88);
        if (!compressed) continue;
        const title = (file.name || '').replace(/\.[^.]+$/, '').slice(0, 22) || `Photo ${currentCount + idx + 1}`;
        const uid = `u_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 6)}`;

        if (useCloud && compressed.blob) {
          try {
            const uploaded = await uploadBlobToCloudinary(compressed.blob, `${uid}.${compressed.ext}`);
            if (uploaded?.secureUrl || uploaded?.publicId) {
              results[idx] = {
                id: uid,
                kind: 'cloudinary',
                publicId: uploaded.publicId,
                url: uploaded.secureUrl || uploaded.url,
                title,
              };
              continue;
            }
          } catch (err) {
            cloudFailed++;
            const reason = err?.message || String(err);
            cloudErrors.push(reason);
            console.error(`[photoStorage] Photo "${file.name}" Cloudinary upload failed:`, reason);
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
  return { added: results.filter(Boolean), overflow, cloudFailed, cloudErrors };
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

/** 收件人端从 URL 短 Token 还原为可直接渲染的高清图片列表（无缓存跨设备 100% 还原） */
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
