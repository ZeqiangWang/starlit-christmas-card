/**
 * 3D 复古拍立得烫金记忆照片墙（支持最多 12 张照片 + 双环错落螺旋排布 + 聚焦暖金光晕 + 完整显存释放）：
 * - 视觉升级：复古奶白拍立得白边 + 细烫金金属外框 + 聚焦特写时的柔和暖金 Bokeh 背光光晕
 * - 12 张排布优化：双层错落黄金角螺旋（内/外环半径交替 + 均匀纵轴分层），满载 12 张互不遮挡
 * - 数据统一对接 src/services/photoStorage.js（5 张内置冬日示例图 + Cloudinary 短 public_id + IndexedDB 本地兜底）
 * - 删除/重置照片时严格 dispose() 对应几何体、材质与纹理，确保手机端长期运行不泄露显存
 */
import * as THREE from 'three';
import { SCENE_CONFIG } from './config.js';
import {
  MAX_PHOTOS,
  getPresetPhotos,
  loadLocalPhotos,
  saveLocalPhotos,
  processPhotoFiles,
} from '../src/services/photoStorage.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const _tmpScale = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();
const _tmpLook = new THREE.Vector3();
const _invMatrix = new THREE.Matrix4();

function createBokehHaloTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 18, 128, 128, 128);
  g.addColorStop(0, 'rgba(255, 228, 162, 0.78)');
  g.addColorStop(0.45, 'rgba(255, 198, 134, 0.24)');
  g.addColorStop(1, 'rgba(255, 180, 120, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class PhotoWall {
  constructor(mainGroup, maxAnisotropy = 8) {
    this.mainGroup = mainGroup;
    this.maxAnisotropy = Math.min(8, Math.max(1, maxAnisotropy || 4));
    this.group = new THREE.Group();
    this.mainGroup.add(this.group);

    this.items = []; // { id, kind, publicId, url, title, mesh, haloMat, meta, posTree, posScatter, baseScale }
    this.loader = new THREE.TextureLoader();
    this.loader.setCrossOrigin('anonymous');

    // 细烫金画框材质
    this.goldRimMat = new THREE.MeshStandardMaterial({
      color: 0xe6c178,
      metalness: 0.78,
      roughness: 0.28,
      envMapIntensity: 0.9,
      emissive: 0x331c04,
      emissiveIntensity: 0.16,
    });
    // 复古拍立得温润米白相纸材质（控制在 Bloom 阈值以下，杜绝白边泛光发雾）
    this.polaroidMat = new THREE.MeshStandardMaterial({
      color: 0xd6ccbe,
      metalness: 0.02,
      roughness: 0.86,
      emissive: 0x16120c,
      emissiveIntensity: 0.04,
    });
    this.bokehHaloTex = createBokehHaloTexture();
    this.slideImpulse = 0;
    this.onChange = null; // 状态变更回调，保持单一数据源全链路实时同步
  }

  getMeshes() {
    return this.items.map((it) => it.mesh);
  }

  getPhotoDataList() {
    return this.items.map((it) => ({
      id: it.id,
      kind: it.kind,
      publicId: it.publicId || '',
      url: it.url,
      title: it.title || it.meta?.title || '',
    }));
  }

  triggerSlide(dir) {
    this.slideImpulse = dir * 3.8;
  }

  disposeEntry(it) {
    if (!it) return;
    this.group.remove(it.mesh);
    it.mesh.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material && child.material !== this.goldRimMat && child.material !== this.polaroidMat) {
        if (child.material.map && child.material.map !== this.bokehHaloTex) {
          child.material.map.dispose();
        }
        child.material.dispose();
      }
    });
  }

  clear() {
    this.items.forEach((it) => this.disposeEntry(it));
    this.items = [];
  }

  /** 按统一数据源列表同步重建 3D 照片墙（跨设备链接、首页编辑、预览抽屉共享此入口） */
  async setPhotos(photoDataList = [], persistLocal = true) {
    this.clear();
    const list = (photoDataList || []).slice(0, MAX_PHOTOS);
    for (const row of list) {
      if (!row?.url) continue;
      const tex = await this.loadTexture(row.url);
      if (tex) {
        this.addTexture(tex, {
          id: row.id || `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          kind: row.kind || 'remote',
          publicId: row.publicId || '',
          url: row.url,
          title: row.title || 'Holiday Memory',
        });
      }
    }
    this.layout();
    if (persistLocal) await saveLocalPhotos(this.getPhotoDataList());
    this.onChange?.(this.getPhotoDataList());
  }

  /** 启动初始化：优先使用本地已编辑照片，否则加载 5 张内置精美圣诞示例图 */
  async initDefaultPhotos() {
    const local = await loadLocalPhotos();
    if (local && Array.isArray(local.photos)) {
      await this.setPhotos(local.photos, false);
      return;
    }
    await this.setPhotos(getPresetPhotos(), false);
  }

  async restorePresets(persistLocal = true) {
    await this.setPhotos(getPresetPhotos(), persistLocal);
  }

  async clearAllAndSave(persistLocal = true) {
    this.clear();
    if (persistLocal) await saveLocalPhotos([]);
    this.onChange?.([]);
  }

  async removeAt(index, persistLocal = true) {
    if (index < 0 || index >= this.items.length) return;
    const [removed] = this.items.splice(index, 1);
    this.disposeEntry(removed);
    this.layout();
    if (persistLocal) await saveLocalPhotos(this.getPhotoDataList());
    this.onChange?.(this.getPhotoDataList());
  }

  /** 批量添加照片（带 ≤600px/≤60KB 压缩 + Cloudinary 并发限流 3 + 进度回调 + 12 张上限） */
  async addUploadedFiles(files, onProgress = null, persistLocal = true) {
    const res = await processPhotoFiles(files, this.items.length, onProgress);
    let addedCount = 0;
    for (const item of res.added) {
      if (this.items.length >= MAX_PHOTOS) break;
      const tex = await this.loadTexture(item.url);
      if (tex) {
        this.addTexture(tex, item);
        addedCount++;
      }
    }
    if (addedCount > 0) {
      this.layout();
      if (persistLocal) await saveLocalPhotos(this.getPhotoDataList());
      this.onChange?.(this.getPhotoDataList());
    }
    return { addedCount, overflow: res.overflow, cloudFailed: res.cloudFailed };
  }

  loadTexture(url) {
    return new Promise((resolve) => {
      this.loader.load(
        url,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = this.maxAnisotropy;
          tex.generateMipmaps = true;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.needsUpdate = true;
          resolve(tex);
        },
        undefined,
        () => resolve(null)
      );
    });
  }

  addTexture(texture, data) {
    if (this.items.length >= MAX_PHOTOS) {
      texture.dispose();
      return null;
    }

    let w = 1.38;
    let h = 1.62;
    if (texture.image && texture.image.width && texture.image.height) {
      const aspect = texture.image.width / texture.image.height;
      const maxDim = 1.64;
      if (aspect >= 1) {
        w = maxDim;
        h = maxDim / Math.min(aspect, 1.85);
      } else {
        h = maxDim;
        w = maxDim * Math.max(aspect, 0.58);
      }
    }

    // 拍立得白边（下方留白稍宽，复古相纸感）+ 外圈细烫金框 + 柔和暖金背光光晕
    const padSide = 0.11;
    const padTop = 0.11;
    const padBottom = 0.26;
    const cardW = w + padSide * 2;
    const cardH = h + padTop + padBottom;
    const photoOffsetY = (padBottom - padTop) * 0.5;

    const goldRim = new THREE.Mesh(
      new THREE.BoxGeometry(cardW + 0.055, cardH + 0.055, 0.042),
      this.goldRimMat
    );
    const polaroidBoard = new THREE.Mesh(
      new THREE.BoxGeometry(cardW, cardH, 0.054),
      this.polaroidMat
    );
    const photoMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: texture, color: 0xe6e2dc, side: THREE.DoubleSide, fog: false })
    );
    photoMesh.position.set(0, photoOffsetY, 0.032);

    const haloMat = new THREE.MeshBasicMaterial({
      map: this.bokehHaloTex,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const haloPlane = new THREE.Mesh(new THREE.PlaneGeometry(cardW * 1.95, cardH * 1.95), haloMat);
    haloPlane.position.z = -0.04;

    const holder = new THREE.Group();
    holder.add(haloPlane, goldRim, polaroidBoard, photoMesh);
    holder.scale.setScalar(0.9);
    this.group.add(holder);

    const rSc = 11.5 + Math.random() * 11;
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);

    const entry = {
      id: data.id,
      kind: data.kind,
      publicId: data.publicId || '',
      url: data.url,
      title: data.title || 'Memory',
      mesh: holder,
      haloMat,
      meta: { title: data.title || 'Memory', date: '', note: '' },
      baseScale: 0.9,
      posTree: new THREE.Vector3(),
      posScatter: new THREE.Vector3(
        rSc * Math.sin(ph) * Math.cos(th),
        rSc * Math.cos(ph) * 0.65 + 1.8,
        rSc * Math.sin(ph) * Math.sin(th)
      ),
    };
    this.items.push(entry);
    return entry;
  }

  /**
   * 12 张满载无遮挡双环螺旋排布：
   * - 均匀纵轴分层 + 奇偶内外环半径错落（+0 / +1.65），满 12 张层次立体、互不重叠
   */
  layout() {
    const n = this.items.length;
    if (!n) return;
    const fullH = SCENE_CONFIG.particles.treeHeight;
    const h = fullH * 0.84;
    const stepY = h / n;

    this.items.forEach((it, i) => {
      const y = -h / 2 + stepY * i + stepY / 2 - 0.35;
      const normH = (y + fullH / 2) / fullH;
      const baseR = Math.max(SCENE_CONFIG.particles.treeRadius * (1.0 - normH) * 0.92, 1.9) + 2.4;
      const ringOffset = i % 2 === 0 ? 0 : 1.55;
      const r = baseR + ringOffset;
      const angle = i * GOLDEN_ANGLE * 1.15 + normH * Math.PI * 2 * 2.2;
      it.posTree.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    });
  }

  update(dt, mode, activeIndex, camera, elapsed = 0) {
    const n = this.items.length;
    if (!n) return;

    this.slideImpulse *= Math.exp(-7.8 * dt);
    const isNarrow = window.innerWidth < 640;
    const frontZ = Math.max(camera.position.z - (isNarrow ? 18.5 : 17.5), 22);
    const spacingX = isNarrow ? 5.8 : 7.6;

    _invMatrix.copy(this.mainGroup.matrixWorld).invert();

    this.items.forEach((it, idx) => {
      let target;
      let s;
      let targetHalo = 0.22;

      if (mode === 'MEMORIES') {
        let rel = idx - activeIndex;
        if (rel > n / 2) rel -= n;
        if (rel < -n / 2) rel += n;

        const absRel = Math.abs(rel);
        const bob = Math.sin(elapsed * 1.35 + idx * 1.15) * 0.2;

        if (absRel <= 3) {
          const worldX = rel * spacingX + this.slideImpulse;
          const worldY = (rel === 0 ? 1.7 : 1.4 - absRel * 0.24) + bob;
          const worldZ = frontZ - absRel * absRel * 1.9 - absRel * 2.2;
          _tmpTarget.set(worldX, worldY, worldZ).applyMatrix4(_invMatrix);
          target = _tmpTarget;

          _tmpLook.set(camera.position.x + worldX * 0.22, camera.position.y, camera.position.z);
          it.mesh.lookAt(_tmpLook);

          if (rel === 0) {
            s = isNarrow ? 2.75 : 3.6;
            targetHalo = 0.36 + Math.sin(elapsed * 2.2) * 0.06;
          } else if (absRel === 1) {
            s = isNarrow ? 1.72 : 2.18;
            targetHalo = 0.16;
          } else if (absRel === 2) {
            s = isNarrow ? 1.24 : 1.55;
            targetHalo = 0.1;
          } else {
            s = 1.0;
            targetHalo = 0.06;
          }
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
          s = 0.96;
          targetHalo = 0.12;
        }
      } else if (mode === 'GALAXY') {
        target = it.posScatter;
        s = 0.001;
        targetHalo = 0.0;
      } else {
        const floatY = Math.sin(elapsed * 1.1 + idx * 0.95) * 0.24;
        _tmpTarget.set(it.posTree.x, it.posTree.y + floatY, it.posTree.z);
        target = _tmpTarget;
        it.mesh.lookAt(0, it.mesh.position.y, 0);
        it.mesh.rotateY(Math.PI);
        s = it.baseScale;
        targetHalo = 0.26;
      }

      // 1.5s ~ 2.0s 丝滑照片放大与收回缓动过渡
      const speed = mode === 'MEMORIES' ? 2.8 : 2.1;
      it.mesh.position.lerp(target, 1 - Math.exp(-speed * dt));
      it.mesh.scale.lerp(_tmpScale.setScalar(s), 1 - Math.exp(-2.5 * dt));
      if (it.haloMat) {
        it.haloMat.opacity += (targetHalo - it.haloMat.opacity) * (1 - Math.exp(-2.6 * dt));
      }
    });
  }
}
