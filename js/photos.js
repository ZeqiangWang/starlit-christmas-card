/**
 * 3D 拍立得记忆照片墙管理器：
 * - 默认不含内置占位图，支持手机相册 / 电脑直接多选上传
 * - 自动将手机高清原图安全压缩至 900px（体积小、加载快、防止手机 WebGL 爆显存）
 * - 双重保存机制：
 *   1. 本机 IndexedDB 自动保存（手机刷新不丢）
 *   2. 一键「同步保存给对方看」：通过 GitHub 官方 Contents API 将照片数据直接保存到仓库的
 *      assets/photos/shared-photos.json，约 30 秒后对方打开同一网址就能直接看到全部照片！
 */
import * as THREE from 'three';
import { SCENE_CONFIG } from './config.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const _tmpScale = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();
const _tmpLook = new THREE.Vector3();
const _invMatrix = new THREE.Matrix4();

const DB_NAME = 'starlit-xmas-photos-v2';
const STORE_NAME = 'state';
const SHARED_JSON_PATH = 'assets/photos/shared-photos.json';
const GH_OWNER = 'ZeqiangWang';
const GH_REPO = 'starlit-christmas-card';

function openPhotoDb() {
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

async function readLocalRecord() {
  const db = await openPhotoDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get('gallery');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveLocalRecord(photos, updatedAt = Date.now()) {
  const db = await openPhotoDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({
        key: 'gallery',
        updatedAt,
        photos,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** 安全 UTF-8 字符串转 Base64（分块处理，支持数 MB 照片 JSON 不爆栈） */
function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** 将手机高像素原图压缩到 900px 以内（兼顾高清画质与手机端秒开加载） */
function compressImageFile(file, maxSide = 900) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve('');
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(reader.result || '');
      img.onload = () => {
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        if (!iw || !ih) return resolve(reader.result || '');
        const scale = Math.min(1, maxSide / Math.max(iw, ih));
        const cw = Math.max(1, Math.round(iw * scale));
        const ch = Math.max(1, Math.round(ih * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, cw, ch);
        try {
          resolve(canvas.toDataURL('image/jpeg', 0.80));
        } catch {
          resolve(reader.result || '');
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export class PhotoWall {
  constructor(mainGroup) {
    this.mainGroup = mainGroup;
    this.group = new THREE.Group();
    this.mainGroup.add(this.group);
    this.items = []; // { mesh, meta, posTree, posScatter, spinSpeed, baseScale, url }
    this.loader = new THREE.TextureLoader();
    this.frameMat = new THREE.MeshStandardMaterial({
      color: 0xd4ad68,
      metalness: 0.72,
      roughness: 0.34,
      envMapIntensity: 0.85,
      emissive: 0x261500,
      emissiveIntensity: 0.14,
    });
    this.slideImpulse = 0;
  }

  getMeshes() {
    return this.items.map((it) => it.mesh);
  }

  triggerSlide(dir) {
    this.slideImpulse = dir * 3.8;
  }

  serialize() {
    return this.items.map((it) => ({
      url: it.url,
      title: it.meta?.title || '回忆',
    }));
  }

  clear() {
    this.items.forEach((it) => {
      this.group.remove(it.mesh);
      it.mesh.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material && child.material !== this.frameMat) {
          if (child.material.map) child.material.map.dispose();
          child.material.dispose();
        }
      });
    });
    this.items = [];
  }

  async clearAllAndSave() {
    this.clear();
    await saveLocalRecord([], Date.now());
  }

  async removeAt(index) {
    if (index < 0 || index >= this.items.length) return;
    const [removed] = this.items.splice(index, 1);
    if (removed) {
      this.group.remove(removed.mesh);
      removed.mesh.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material && child.material !== this.frameMat) {
          if (child.material.map) child.material.map.dispose();
          child.material.dispose();
        }
      });
    }
    this.layout();
    await saveLocalRecord(this.serialize(), Date.now());
  }

  /** 读取云端共享的 shared-photos.json（对方打开链接直接看到的最新照片） */
  async fetchSharedJson() {
    try {
      const res = await fetch(`./${SHARED_JSON_PATH}?t=${Date.now()}`, { cache: 'no-cache' });
      if (!res.ok) return null;
      const data = await res.json();
      if (data && Array.isArray(data.photos)) return data;
    } catch {}
    return null;
  }

  /**
   * 启动时智能加载：
   * - 对比云端 shared-photos.json 与本机 IndexedDB 的 updatedAt，谁更新用谁
   * - 对方手机首次打开无本地缓存，会直接加载云端 shared-photos.json 看到你上传的照片！
   */
  async loadFromConfig(photoList = []) {
    this.clear();
    const [remote, local] = await Promise.all([this.fetchSharedJson(), readLocalRecord()]);

    let chosen = [];
    const remoteTs = remote?.updatedAt || 0;
    const localTs = local?.updatedAt || 0;

    if (remote && remoteTs >= localTs && remote.photos.length > 0) {
      chosen = remote.photos;
    } else if (local && Array.isArray(local.photos) && local.photos.length > 0) {
      chosen = local.photos;
    } else if (remote && remote.photos.length > 0) {
      chosen = remote.photos;
    } else {
      chosen = (photoList || [])
        .filter((item) => item && item.src)
        .map((item) => ({ url: item.src, title: item.title || '回忆' }));
    }

    for (const row of chosen.slice(0, SCENE_CONFIG.photos.maxCount)) {
      const tex = row.url ? await this.loadTexture(row.url) : null;
      if (tex) this.addTexture(tex, { title: row.title || '回忆', date: '', note: '' }, row.url);
    }
    this.layout();
  }

  /**
   * 手机端一键将当前已上传的照片直接保存到 GitHub 仓库（assets/photos/shared-photos.json），
   * 约 30 秒后 GitHub Pages 自动更新，对方打开同一网址就能直接看到！
   */
  async syncToGitHub(token) {
    const cleanToken = String(token || '').trim();
    if (!cleanToken) throw new Error('请先填写 GitHub Token');

    const apiUrl = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/contents/${SHARED_JSON_PATH}`;
    const headers = {
      Authorization: `Bearer ${cleanToken}`,
      Accept: 'application/vnd.github+json',
    };

    let sha;
    const getRes = await fetch(apiUrl, { headers });
    if (getRes.ok) {
      const meta = await getRes.json();
      sha = meta.sha;
    } else if (getRes.status === 401 || getRes.status === 403) {
      throw new Error('GitHub Token 无效或缺少仓库写入权限（Contents: Read and write）');
    }

    const updatedAt = Date.now();
    const payload = {
      updatedAt,
      photos: this.serialize(),
    };
    const body = {
      message: `chore: sync ${payload.photos.length} memory photos from device`,
      content: utf8ToBase64(JSON.stringify(payload)),
      ...(sha ? { sha } : {}),
    };

    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!putRes.ok) {
      const errData = await putRes.json().catch(() => ({}));
      throw new Error(errData.message || `同步失败（HTTP ${putRes.status}）`);
    }

    await saveLocalRecord(payload.photos, updatedAt);
    return payload.photos.length;
  }

  loadTexture(url) {
    return new Promise((resolve) => {
      this.loader.load(
        url,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          resolve(tex);
        },
        undefined,
        () => resolve(null)
      );
    });
  }

  addTexture(texture, meta, displayUrl) {
    if (this.items.length >= SCENE_CONFIG.photos.maxCount) {
      texture.dispose();
      return null;
    }

    let w = 1.4;
    let h = 1.65;
    if (texture.image && texture.image.width && texture.image.height) {
      const aspect = texture.image.width / texture.image.height;
      const maxDim = 1.68;
      if (aspect >= 1) {
        w = maxDim;
        h = maxDim / Math.min(aspect, 1.9);
      } else {
        h = maxDim;
        w = maxDim * Math.max(aspect, 0.56);
      }
    }

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.14, h + 0.14, 0.055),
      this.frameMat
    );
    const photo = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: texture, color: 0xd6cfc6, side: THREE.DoubleSide, fog: false })
    );
    photo.position.z = 0.036;

    const holder = new THREE.Group();
    holder.add(frame, photo);
    holder.scale.setScalar(0.95);
    this.group.add(holder);

    const rSc = 11 + Math.random() * 11;
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);

    const entry = {
      mesh: holder,
      meta,
      url: displayUrl,
      baseScale: 0.95,
      posTree: new THREE.Vector3(),
      posScatter: new THREE.Vector3(
        rSc * Math.sin(ph) * Math.cos(th),
        rSc * Math.cos(ph) * 0.65 + 1.8,
        rSc * Math.sin(ph) * Math.sin(th)
      ),
      spinSpeed: new THREE.Vector3(
        (Math.random() - 0.5) * 0.35,
        (Math.random() - 0.5) * 0.45,
        (Math.random() - 0.5) * 0.25
      ),
    };
    this.items.push(entry);
    return entry;
  }

  async addUploadedFiles(files) {
    const imgs = Array.from(files || []).filter(
      (f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|heic)$/i.test(f.name)
    );
    if (!imgs.length) return 0;
    let added = 0;
    for (const file of imgs) {
      if (this.items.length >= SCENE_CONFIG.photos.maxCount) break;
      const dataUrl = await compressImageFile(file, 900);
      if (!dataUrl) continue;
      const tex = await this.loadTexture(dataUrl);
      if (tex) {
        const title = file.name.replace(/\.[^.]+$/, '').slice(0, 18) || '新的回忆';
        this.addTexture(tex, { title, date: '', note: '' }, dataUrl);
        added++;
      }
    }
    this.layout();
    if (added > 0) await saveLocalRecord(this.serialize(), Date.now());
    return added;
  }

  layout() {
    if (!this.items.length) return;
    const fullH = SCENE_CONFIG.particles.treeHeight;
    const h = fullH * 0.82;
    const stepY = h / this.items.length;

    this.items.forEach((it, i) => {
      const y = -h / 2 + stepY * i + stepY / 2 - 0.4;
      const normH = (y + fullH / 2) / fullH;
      const r = Math.max(SCENE_CONFIG.particles.treeRadius * (1.0 - normH) * 0.94, 1.5) + 2.65;
      const angle = normH * Math.PI * 2 * SCENE_CONFIG.photos.loops + i * GOLDEN_ANGLE;
      it.posTree.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    });
  }

  update(dt, mode, activeIndex, camera, elapsed = 0) {
    const n = this.items.length;
    if (!n) return;

    this.slideImpulse *= Math.exp(-7.5 * dt);
    const isNarrow = window.innerWidth < 640;
    const frontZ = Math.max(camera.position.z - (isNarrow ? 18.5 : 17.5), 22);
    const spacingX = isNarrow ? 5.8 : 7.6;

    _invMatrix.copy(this.mainGroup.matrixWorld).invert();

    this.items.forEach((it, idx) => {
      let target;
      let s;

      if (mode === 'MEMORIES') {
        let rel = idx - activeIndex;
        if (rel > n / 2) rel -= n;
        if (rel < -n / 2) rel += n;

        const absRel = Math.abs(rel);
        const bob = Math.sin(elapsed * 1.4 + idx * 1.2) * 0.22;

        if (absRel <= 3) {
          const worldX = rel * spacingX + this.slideImpulse;
          const worldY = (rel === 0 ? 1.8 : 1.5 - absRel * 0.25) + bob;
          const worldZ = frontZ - absRel * absRel * 1.9 - absRel * 2.2;
          _tmpTarget.set(worldX, worldY, worldZ).applyMatrix4(_invMatrix);
          target = _tmpTarget;

          _tmpLook.set(camera.position.x + worldX * 0.22, camera.position.y, camera.position.z);
          it.mesh.lookAt(_tmpLook);

          if (rel === 0) s = isNarrow ? 2.9 : 3.85;
          else if (absRel === 1) s = isNarrow ? 1.85 : 2.35;
          else if (absRel === 2) s = isNarrow ? 1.3 : 1.65;
          else s = 1.1;
        } else {
          const bgAngle = (idx / n) * Math.PI * 2 + elapsed * 0.08;
          const bgR = isNarrow ? 18 : 23;
          _tmpTarget.set(
            Math.cos(bgAngle) * bgR,
            Math.sin(idx * 2.1) * 7.5 + 2.5,
            frontZ - 14 - Math.sin(bgAngle) * 7
          ).applyMatrix4(_invMatrix);
          target = _tmpTarget;
          it.mesh.lookAt(camera.position);
          s = 1.05;
        }
      } else if (mode === 'GALAXY') {
        target = it.posScatter;
        s = 0.001;
      } else {
        target = it.posTree;
        it.mesh.lookAt(0, it.mesh.position.y, 0);
        it.mesh.rotateY(Math.PI);
        s = it.baseScale;
      }

      const speed = mode === 'MEMORIES' ? 5.6 : 2.6;
      it.mesh.position.lerp(target, 1 - Math.exp(-speed * dt));
      it.mesh.scale.lerp(_tmpScale.setScalar(s), 1 - Math.exp(-4.8 * dt));
    });
  }
}
