/**
 * 3D 拍立得照片墙管理器：
 * - 黄金角螺旋排布（避免照片数量正好整除圈数时叠成一列）
 * - 支持自定义图片路径、内置浪漫插画记忆卡兜底、运行时批量上传
 * - FOCUS 聚焦模式下平滑飞至镜头前，并回传元数据（标题、日期、记忆寄语）
 */
import * as THREE from 'three';
import { SCENE_CONFIG } from './config.js';
import { createMemoryCardDataUrl } from './textures.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const _tmpScale = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();
const _invMatrix = new THREE.Matrix4();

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
  }

  getMeshes() {
    return this.items.map((it) => it.mesh);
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

  async loadFromConfig(photoList = []) {
    this.clear();
    const list = photoList.slice(0, SCENE_CONFIG.photos.maxCount);
    for (const item of list) {
      const meta = {
        title: item.title || '冬日记忆',
        date: item.date || '2026.12.25',
        note: item.note || '愿这一刻被好好收藏。',
        preset: item.preset || 'snow',
      };
      const loaded = item.src ? await this.loadTexture(item.src) : null;
      if (loaded) {
        this.addTexture(loaded, meta, item.src);
      } else {
        const dataUrl = createMemoryCardDataUrl(meta.preset, meta.title, meta.date);
        const tex = await this.loadTexture(dataUrl);
        if (tex) this.addTexture(tex, meta, dataUrl);
      }
    }
    this.layout();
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
      const maxDim = 1.62;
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
      new THREE.MeshBasicMaterial({ map: texture, color: 0xc8c0b6, side: THREE.DoubleSide, fog: false })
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
    const imgs = Array.from(files || []).filter((f) => f.type.startsWith('image/'));
    if (!imgs.length) return 0;
    let added = 0;
    for (const file of imgs) {
      if (this.items.length >= SCENE_CONFIG.photos.maxCount) break;
      const url = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => resolve('');
        reader.readAsDataURL(file);
      });
      if (!url) continue;
      const tex = await this.loadTexture(url);
      if (tex) {
        const title = file.name.replace(/\.[^.]+$/, '').slice(0, 18) || '新的回忆';
        this.addTexture(
          tex,
          { title, date: '2026.12.25', note: '新添加的专属回忆照片。', preset: 'snow' },
          url
        );
        added++;
      }
    }
    this.layout();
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

  update(dt, mode, focusTargetMesh, camera) {
    const focusWorld = new THREE.Vector3(0, 2.2, Math.max(camera.position.z - 16.5, 22));
    this.items.forEach((it) => {
      const isFocused = mode === 'FOCUS' && it.mesh === focusTargetMesh;
      let target;
      let s;

      if (isFocused) {
        _invMatrix.copy(this.mainGroup.matrixWorld).invert();
        target = _tmpTarget.copy(focusWorld).applyMatrix4(_invMatrix);
        it.mesh.lookAt(camera.position);
        s = window.innerWidth < 640 ? 3.2 : 4.2;
      } else if (mode === 'SCATTER' || mode === 'FOCUS') {
        target = it.posScatter;
        it.mesh.rotation.x += it.spinSpeed.x * dt;
        it.mesh.rotation.y += it.spinSpeed.y * dt;
        it.mesh.rotation.z += it.spinSpeed.z * dt;
        s = mode === 'FOCUS' ? it.baseScale * 0.95 : it.baseScale * 2.1;
      } else {
        target = it.posTree;
        it.mesh.lookAt(0, it.mesh.position.y, 0);
        it.mesh.rotateY(Math.PI);
        s = it.baseScale;
      }

      const speed = isFocused ? 5.2 : 2.3;
      it.mesh.position.lerp(target, 1 - Math.exp(-speed * dt));
      it.mesh.scale.lerp(_tmpScale.setScalar(s), 1 - Math.exp(-4.5 * dt));
    });
  }
}
