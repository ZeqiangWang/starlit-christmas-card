/**
 * 3D 拍立得记忆照片墙管理器：
 * - TREE 态：黄金角螺旋排布，环绕在圣诞树外围
 * - GALAXY 态：柔和退场隐藏，让 3D 旋涡银河系完整璀璨呈现
 * - MEMORIES 态（比心解锁）：所有记忆照片化作弧形 3D 全景画廊浮现在眼前，
 *   当前照片居中放大，左右排布更多回忆卡片，支持「✌️ 两指张开一张张翻看」与「👋 手掌左滑/右滑切换」！
 */
import * as THREE from 'three';
import { SCENE_CONFIG } from './config.js';
import { createMemoryCardDataUrl } from './textures.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const _tmpScale = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();
const _tmpLook = new THREE.Vector3();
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
    // 用于平滑记录左右滑动时的轻盈惯性偏移
    this.slideImpulse = 0;
  }

  getMeshes() {
    return this.items.map((it) => it.mesh);
  }

  triggerSlide(dir) {
    // dir = +1（向左滑切下一张），dir = -1（向右滑切上一张）
    this.slideImpulse = dir * 3.8;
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
        // 计算相对于当前选中照片的环形位置（-floor(n/2) .. +floor(n/2)）
        let rel = idx - activeIndex;
        if (rel > n / 2) rel -= n;
        if (rel < -n / 2) rel += n;

        const absRel = Math.abs(rel);
        const bob = Math.sin(elapsed * 1.4 + idx * 1.2) * 0.22;

        if (absRel <= 3) {
          // 弧形 3D 全景记忆画廊：中间最大最清晰，左右柔和后退并面向镜头
          const worldX = rel * spacingX + this.slideImpulse;
          const worldY = (rel === 0 ? 2.1 : 1.7 - absRel * 0.25) + bob;
          const worldZ = frontZ - absRel * absRel * 1.9 - absRel * 2.2;
          _tmpTarget.set(worldX, worldY, worldZ).applyMatrix4(_invMatrix);
          target = _tmpTarget;

          // 朝向镜头前方一点，让左右侧卡片呈现自然的弧形斜角
          _tmpLook.set(camera.position.x + worldX * 0.22, camera.position.y, camera.position.z);
          it.mesh.lookAt(_tmpLook);

          if (rel === 0) s = isNarrow ? 2.9 : 3.85;
          else if (absRel === 1) s = isNarrow ? 1.85 : 2.35;
          else if (absRel === 2) s = isNarrow ? 1.3 : 1.65;
          else s = 1.1;
        } else {
          // 其余更多记忆照片环绕漂浮在远景星海里，营造“满满回忆”的氛围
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
        // 银河系模式下照片轻柔收起，让璀璨星河毫无遮挡
        target = it.posScatter;
        s = 0.001;
      } else {
        // TREE 主界面：沿黄金角螺旋环绕在圣诞树周围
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
