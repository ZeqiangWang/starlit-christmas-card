/**
 * 3D 粒子圣诞树核心渲染层：
 * - 粒子（GPU ShaderMaterial，38000 / 18000 点精灵，逐点错峰散开与合拢）
 * - 加法混合（AdditiveBlending）
 * - 横向光晕（Anamorphic Horizontal Flare）
 * - 螺旋光带（CatmullRomCurve3 发光管体 + 沿曲线流动的星点）
 * - 立体金属反光挂饰 + 顶端五角星 + 地面暖雾光池 + 比心解锁心形光晕
 * - 许愿流星动画（在「愿望」弹窗写下愿望后飞向树顶）
 */
import * as THREE from 'three';
import { SCENE_CONFIG, THEMES, IS_MOBILE } from './config.js';
import {
  makeRadialTexture,
  makeAnamorphicFlareTexture,
  makeSnowTexture,
  makeHeartGlowTexture,
  makeSkyTexture,
} from './textures.js';

const GLOW_TEX = makeRadialTexture(256, [
  [0.0, 'rgba(255,255,255,1)'],
  [0.14, 'rgba(255,250,238,0.82)'],
  [0.38, 'rgba(255,226,188,0.20)'],
  [1.0, 'rgba(255,200,150,0)'],
]);

const FLARE_TEX = makeAnamorphicFlareTexture(512, 128);
const SNOW_TEX = makeSnowTexture();
const HEART_TEX = makeHeartGlowTexture(256);

const TREE_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uMorph;
  uniform float uGalaxy;
  uniform float uHeartPulse;
  uniform float uSizeScale;
  uniform float uPixelRatio;

  attribute vec3 aPosScatter;
  attribute vec3 aPosGalaxy;
  attribute vec3 aColor;
  attribute vec3 aGalaxyColor;
  attribute float aSize;
  attribute float aPhase;
  attribute float aDelay;
  attribute float aGalaxyRadius;

  varying vec3 vColor;
  varying float vTw;
  varying float vHeart;
  varying float vGalaxy;

  void main() {
    float m = smoothstep(aDelay, aDelay + 0.42, uMorph);
    float g = smoothstep(aDelay * 0.65, aDelay * 0.65 + 0.48, uGalaxy);

    // 银河系自转：内圈快、外圈慢，形成真实的旋涡星系流动感
    vec3 gPos = aPosGalaxy;
    if (g > 0.001) {
      float spinSpeed = 0.24 / (0.45 + aGalaxyRadius * 0.075);
      float ang = uTime * spinSpeed;
      float ca = cos(ang);
      float sa = sin(ang);
      // 在星系盘面内绕 Y 轴旋转，再倾角抬起展现 3D 旋臂全貌
      vec2 rxz = vec2(gPos.x * ca - gPos.z * sa, gPos.x * sa + gPos.z * ca);
      gPos.x = rxz.x;
      gPos.z = rxz.y;
      // 倾斜 28 度（绕 X 轴）+ 微微滚转 10 度（绕 Z 轴）
      float tilt = 0.49;
      float ct = cos(tilt);
      float st = sin(tilt);
      float gy = gPos.y * ct - gPos.z * st;
      float gz = gPos.y * st + gPos.z * ct;
      gPos.y = gy + 2.2;
      gPos.z = gz;
    }

    vec3 treeOrScatter = mix(position, aPosScatter, m);
    vec3 p = mix(treeOrScatter, gPos, g);

    // 柔和漂浮感
    float dAmt = (0.05 + m * 0.95) * (1.0 - g * 0.82) + g * 0.08;
    p.x += sin(uTime * 0.56 + aPhase * 6.2831) * dAmt;
    p.y += cos(uTime * 0.48 + aPhase * 5.1131) * dAmt * 0.85;
    p.z += sin(uTime * 0.43 + aPhase * 4.2713) * dAmt;

    // 比心解锁时，从中心向外柔和扩张的心跳脉冲
    if (uHeartPulse > 0.001) {
      float wave = sin(uTime * 7.5 - length(p) * 0.35) * 0.5 + 0.5;
      p *= 1.0 + uHeartPulse * 0.045 * wave;
    }

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float tw = 0.5 + 0.5 * sin(uTime * (2.35 + g * 1.1) + aPhase * 12.566);
    tw = pow(tw, 1.8);
    vTw = 0.22 + tw * 0.78;
    vHeart = uHeartPulse;
    vGalaxy = g;

    float ptSize = aSize * uSizeScale * uPixelRatio * (74.0 / max(-mv.z, 0.001));
    ptSize *= (0.84 + 0.36 * tw) * (1.0 + m * 0.35 + g * 0.38 + uHeartPulse * 0.25);
    gl_PointSize = min(ptSize, 44.0);
    gl_Position = projectionMatrix * mv;

    vColor = mix(aColor, aGalaxyColor, g);
  }
`;

const TREE_FRAG = /* glsl */ `
  uniform float uAlpha;
  varying vec3 vColor;
  varying float vTw;
  varying float vHeart;
  varying float vGalaxy;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float r = length(uv) * 2.0;
    if (r > 1.0) discard;

    float core = pow(1.0 - r, 3.0);

    // 十字星芒 + 轻微横向辉光（银河模式下星芒更璀璨锐利）
    float rayX = max(0.0, 1.0 - abs(uv.y) * 28.0) * max(0.0, 1.0 - abs(uv.x) * 1.9);
    float rayY = max(0.0, 1.0 - abs(uv.x) * 30.0) * max(0.0, 1.0 - abs(uv.y) * 2.35);
    float rays = rayX * (0.56 + vGalaxy * 0.24) + rayY * (0.42 + vGalaxy * 0.20);

    float a = clamp((core + rays * 0.60) * vTw, 0.0, 1.0);
    if (a < 0.004) discard;

    vec3 baseCol = mix(vColor, vec3(1.0, 0.52, 0.72), vHeart * 0.42);
    vec3 col = mix(baseCol, vec3(1.0), pow(core, 3.6) * (0.58 + vGalaxy * 0.14));
    gl_FragColor = vec4(col * (0.60 + core * 0.96 + vHeart * 0.25 + vGalaxy * 0.18), a * (0.22 + vGalaxy * 0.05) * uAlpha);
  }
`;

export class ChristmasTreeScene {
  constructor(scene, mainGroup, themeId = 'roseGold') {
    this.scene = scene;
    this.mainGroup = mainGroup;
    this.theme = THEMES[themeId] || THEMES.roseGold;

    this.uniforms = {
      uTime: { value: 0 },
      uMorph: { value: 0 },
      uGalaxy: { value: 0 },
      uHeartPulse: { value: 0 },
      uAlpha: { value: 1 },
      uSizeScale: { value: 1 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, SCENE_CONFIG.pixelRatioCap) },
    };

    this.starfieldObjs = [];
    this.nebulaObjs = [];
    this.groundObjs = [];
    this.treePoints = null;
    this.treeGeo = null;
    this.ribbonTube = null;
    this.ribbonTube2 = null;
    this.ribbonDots = null;
    this.ribbonCurve = null;
    this.ribbonPhases = null;
    this.baubleGroup = null;
    this.baubleMats = [];
    this.starRig = null;
    this.innerGlow1 = null;
    this.innerGlow2 = null;
    this.midFlare = null;
    this.heartHalo = null;
    this.galaxyDecor = null;
    this.galaxySprites = [];
    this.galaxyCoreFlareV = null;
    this.snowSystem = null;
    this.wishStars = [];
    this.meteors = [];
    this.nextMeteorAt = 3.2;

    this.buildAll();
  }

  buildAll() {
    this.scene.background = makeSkyTexture(this.theme);
    this.scene.fog = new THREE.FogExp2(this.theme.fog, 0.0046);

    this.createStarfield();
    this.createNebula();
    this.createGround();
    this.createTreeParticles();
    this.createInnerGlowAndFlares();
    this.createGalaxyNebula();
    this.createSpiralRibbons();
    this.createBaubles();
    this.createTopStar();
    this.createHeartHalo();
    this.createSnow();
  }

  createStarfield() {
    const layers = [
      { n: IS_MOBILE ? 900 : 1600, size: 1.6, op: 0.82, radius: 210 },
      { n: IS_MOBILE ? 110 : 200, size: 3.3, op: 0.94, radius: 200 },
    ];
    layers.forEach((L) => {
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(L.n * 3);
      const col = new Float32Array(L.n * 3);
      const palette = [
        new THREE.Color(0xfffaf2),
        new THREE.Color(0xffdfa8),
        new THREE.Color(0xffc8d6),
        new THREE.Color(0xcfe4ff),
      ];
      for (let i = 0; i < L.n; i++) {
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        const r = L.radius * (0.85 + Math.random() * 0.15);
        pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
        pos[i * 3 + 1] = r * Math.cos(ph);
        pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
        if (pos[i * 3 + 1] < -40) pos[i * 3 + 1] *= 0.22;
        const c = palette[Math.floor(Math.random() * palette.length)];
        col[i * 3] = c.r;
        col[i * 3 + 1] = c.g;
        col[i * 3 + 2] = c.b;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mat = new THREE.PointsMaterial({
        size: L.size,
        map: GLOW_TEX,
        vertexColors: true,
        transparent: true,
        opacity: L.op,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: false,
        fog: false,
      });
      const pts = new THREE.Points(geo, mat);
      this.scene.add(pts);
      this.starfieldObjs.push(pts);
    });
  }

  createNebula() {
    this.nebulaObjs.forEach((s) => this.scene.remove(s));
    this.nebulaObjs = [];
    this.theme.nebula.forEach((b) => {
      const m = new THREE.SpriteMaterial({
        map: GLOW_TEX,
        color: b.c,
        transparent: true,
        opacity: b.o,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const sp = new THREE.Sprite(m);
      sp.position.set(b.x, b.y, b.z);
      sp.scale.set(b.s, b.s, 1);
      this.scene.add(sp);
      this.nebulaObjs.push(sp);
    });
  }

  createGround() {
    this.groundObjs.forEach((g) => this.scene.remove(g));
    this.groundObjs = [];
    const H = SCENE_CONFIG.particles.treeHeight;
    const tex = makeRadialTexture(256, this.theme.groundStops);

    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(48, 48),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
    );
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = -H / 2 - 2.3;
    this.scene.add(plane);
    this.groundObjs.push(plane);

    const core = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
    );
    core.rotation.x = -Math.PI / 2;
    core.position.y = -H / 2 - 2.15;
    this.scene.add(core);
    this.groundObjs.push(core);
  }

  pickParticleColor(nearSurface) {
    const P = this.theme.treePalette;
    const r = Math.random();
    if (nearSurface) {
      if (r < 0.26) return P.mid;
      if (r < 0.46) return P.pine;
      if (r < 0.62) return P.warm;
      if (r < 0.80) return P.gold;
      if (r < 0.89) return P.glow;
      if (r < 0.955) return P.accent;
      return P.ruby;
    }
    if (r < 0.45) return P.deep;
    if (r < 0.82) return P.pine;
    return P.mid;
  }

  createTreeParticles() {
    const count = SCENE_CONFIG.particles.count;
    const H = SCENE_CONFIG.particles.treeHeight;
    const R = SCENE_CONFIG.particles.treeRadius;
    const y0 = -H / 2;

    const pos = new Float32Array(count * 3);
    const sca = new Float32Array(count * 3);
    const gal = new Float32Array(count * 3);
    const gRad = new Float32Array(count);
    const col = new Float32Array(count * 3);
    const gCol = new Float32Array(count * 3);
    const siz = new Float32Array(count);
    const pha = new Float32Array(count);
    const dly = new Float32Array(count);
    this.nearSurfaceFlags = new Uint8Array(count);

    // 银河系浪漫星光色板：炽白银核 → 香槟暖金 → 浅粉星云 → 冰蓝/紫罗兰旋臂
    const galCore = new THREE.Color(0xfff6dc);
    const galInner = new THREE.Color(0xffc996);
    const galRose = new THREE.Color(0xff98c8);
    const galCyan = new THREE.Color(0x88d4ff);
    const galViolet = new THREE.Color(0x8c7bff);
    const galStarWhite = new THREE.Color(0xffffff);
    const tmpGal = new THREE.Color();

    const GALAXY_ARMS = 4;
    const GALAXY_RADIUS = 25.5;

    for (let i = 0; i < count; i++) {
      const t = Math.pow(Math.random(), 1.2);
      const y = y0 + t * H;

      let rMax = R * Math.pow(1 - t, 0.94);
      if (rMax < 1.15) rMax = 1.15;

      // 7 层冷杉裙边轮廓
      const tp = (t * 7) % 1;
      const tierScale = (1 - 0.34 * tp) * (1 + 0.036 * (Math.random() - 0.5));
      rMax *= tierScale;

      const shellF = 0.34 + 0.66 * Math.pow(Math.random(), 0.52);
      const nearSurface = shellF > 0.7;
      this.nearSurfaceFlags[i] = nearSurface ? 1 : 0;
      const frond = Math.pow(Math.random(), 2.55) * (nearSurface ? 1.95 : 0.7);
      const r = rMax * shellF + frond;
      const a = Math.random() * Math.PI * 2;

      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = y - frond * 0.6 + (Math.random() - 0.5) * 0.22;
      pos[i * 3 + 2] = Math.sin(a) * r;

      // 散开星云球壳（回忆照片背景星海）
      const rr = 8.5 + Math.pow(Math.random(), 1.48) * 23;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      sca[i * 3] = rr * Math.sin(ph) * Math.cos(th);
      sca[i * 3 + 1] = rr * Math.cos(ph) * 0.74 + 1.8;
      sca[i * 3 + 2] = rr * Math.sin(ph) * Math.sin(th);

      // ★ 璀璨 3D 旋涡银河系（4 条主旋臂 + 明亮银核 + 立体星光晕）
      const isHaloStar = Math.random() < 0.14;
      let gx, gy, gz, grNorm;
      if (isHaloStar) {
        // 环绕银河的外围闪烁星光
        const hr = 4 + Math.pow(Math.random(), 0.72) * 27;
        const hth = Math.random() * Math.PI * 2;
        const hph = Math.acos(2 * Math.random() - 1);
        gx = hr * Math.sin(hph) * Math.cos(hth);
        gy = hr * Math.cos(hph) * 0.42;
        gz = hr * Math.sin(hph) * Math.sin(hth);
        grNorm = Math.min(1, hr / GALAXY_RADIUS);
        gRad[i] = hr;
      } else {
        const armIdx = i % GALAXY_ARMS;
        const radius = Math.pow(Math.random(), 1.62) * GALAXY_RADIUS;
        grNorm = radius / GALAXY_RADIUS;
        const branchAngle = (armIdx / GALAXY_ARMS) * Math.PI * 2;
        const spinAngle = radius * 0.235;
        const spread = (0.28 + grNorm * 1.45) * (Math.pow(Math.random(), 2.2) * (Math.random() < 0.5 ? 1 : -1));
        const angle = branchAngle + spinAngle + spread * 0.42;
        const radialJitter = (Math.random() - 0.5) * (0.45 + grNorm * 2.8);
        const finalR = Math.max(0.12, radius + radialJitter);
        // 银核呈柔和椭圆隆起，外臂轻薄飘逸
        const diskThick = (1.9 * Math.exp(-grNorm * 3.8) + 0.35 + grNorm * 0.45);
        gx = Math.cos(angle) * finalR;
        gy = (Math.random() - 0.5) * 2.0 * diskThick * Math.pow(Math.random(), 1.3);
        gz = Math.sin(angle) * finalR;
        gRad[i] = finalR;
      }
      gal[i * 3] = gx;
      gal[i * 3 + 1] = gy;
      gal[i * 3 + 2] = gz;

      // 银河渐变着色
      if (Math.random() < 0.035) {
        tmpGal.copy(galStarWhite);
      } else if (grNorm < 0.16) {
        tmpGal.copy(galCore).lerp(galInner, grNorm / 0.16);
      } else if (grNorm < 0.52) {
        const u = (grNorm - 0.16) / 0.36;
        const midTone = (i % 3 === 0) ? galRose : galCyan;
        tmpGal.copy(galInner).lerp(midTone, u);
      } else {
        const u = Math.min(1, (grNorm - 0.52) / 0.48);
        const outerA = (i % 2 === 0) ? galCyan : galRose;
        tmpGal.copy(outerA).lerp(galViolet, u);
      }
      gCol[i * 3] = tmpGal.r;
      gCol[i * 3 + 1] = tmpGal.g;
      gCol[i * 3 + 2] = tmpGal.b;

      let s = nearSurface ? 2.0 + Math.random() * 2.0 : 1.0 + Math.random() * 0.95;
      let c;
      if (Math.random() < 0.011) {
        s = 3.8 + Math.random() * 2.8;
        c = Math.random() < 0.55 ? this.theme.treePalette.warm : this.theme.treePalette.gold;
      } else {
        c = this.pickParticleColor(nearSurface);
      }
      if (c === this.theme.treePalette.ruby) s = 2.7 + Math.random() * 1.8;
      else if (c === this.theme.treePalette.accent) s = 2.2 + Math.random() * 1.4;
      siz[i] = s;

      const c3 = new THREE.Color(c);
      col[i * 3] = c3.r;
      col[i * 3 + 1] = c3.g;
      col[i * 3 + 2] = c3.b;

      pha[i] = Math.random();
      dly[i] = Math.random() * 0.52;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aPosScatter', new THREE.BufferAttribute(sca, 3));
    geo.setAttribute('aPosGalaxy', new THREE.BufferAttribute(gal, 3));
    geo.setAttribute('aGalaxyRadius', new THREE.BufferAttribute(gRad, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aGalaxyColor', new THREE.BufferAttribute(gCol, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(siz, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(pha, 1));
    geo.setAttribute('aDelay', new THREE.BufferAttribute(dly, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 70);
    this.treeGeo = geo;

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: TREE_VERT,
      fragmentShader: TREE_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    });

    this.treePoints = new THREE.Points(geo, mat);
    this.treePoints.frustumCulled = false;
    this.mainGroup.add(this.treePoints);
  }

  createInnerGlowAndFlares() {
    this.innerGlow1 = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: GLOW_TEX,
        color: this.theme.flareColor,
        transparent: true,
        opacity: 0.11,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        fog: false,
      })
    );
    this.innerGlow1.position.set(0, -1.5, -2.5);
    this.innerGlow1.scale.set(19, 25, 1);
    this.mainGroup.add(this.innerGlow1);

    this.innerGlow2 = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: GLOW_TEX,
        color: this.theme.flareCoolColor,
        transparent: true,
        opacity: 0.08,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        fog: false,
      })
    );
    this.innerGlow2.position.set(0, -1.8, -3.2);
    this.innerGlow2.scale.set(32, 32, 1);
    this.mainGroup.add(this.innerGlow2);

    // 横向光晕（树身中景电影感宽幅光晕）
    this.midFlare = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: FLARE_TEX,
        color: this.theme.flareColor,
        transparent: true,
        opacity: 0.18,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        fog: false,
      })
    );
    this.midFlare.position.set(0, 1.5, -1.0);
    this.midFlare.scale.set(38, 7.5, 1);
    this.mainGroup.add(this.midFlare);
  }

  /** 银河系专属星云团与十字星核（仅在握拳进入银河系时柔和显现） */
  createGalaxyNebula() {
    this.galaxyDecor = new THREE.Group();
    this.galaxyDecor.position.set(0, 2.2, 0);
    this.galaxyDecor.rotation.x = 0.49; // 与顶点着色器中的 28° 倾角完美对齐
    this.mainGroup.add(this.galaxyDecor);

    const clouds = [
      { r: 0, a: 0, s: 18, c: 0xfff0cc, o: 0.42 },
      { r: 6.5, a: 0.4, s: 15, c: 0xff98c8, o: 0.22 },
      { r: 8.5, a: 2.1, s: 17, c: 0x76c8ff, o: 0.22 },
      { r: 10.5, a: 3.7, s: 18, c: 0x9b7eff, o: 0.20 },
      { r: 12.0, a: 5.1, s: 16, c: 0xffb399, o: 0.18 },
      { r: 15.5, a: 1.2, s: 20, c: 0x62a8ff, o: 0.16 },
      { r: 16.5, a: 4.3, s: 21, c: 0xb685ff, o: 0.15 },
    ];
    this.galaxySprites = clouds.map((cl) => {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: GLOW_TEX,
          color: cl.c,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: false,
          fog: false,
        })
      );
      sp.position.set(Math.cos(cl.a) * cl.r, 0, Math.sin(cl.a) * cl.r);
      sp.scale.set(cl.s, cl.s, 1);
      sp.userData = { baseOpacity: cl.o, baseScale: cl.s };
      this.galaxyDecor.add(sp);
      return sp;
    });

    // 银核竖向十字星芒（搭配横向 midFlare 构成璀璨星核）
    this.galaxyCoreFlareV = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: FLARE_TEX,
        color: 0xd8ebff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        fog: false,
      })
    );
    this.galaxyCoreFlareV.material.rotation = Math.PI / 2;
    this.galaxyCoreFlareV.position.set(0, 2.2, 0);
    this.galaxyCoreFlareV.scale.set(16, 3.2, 1);
    this.mainGroup.add(this.galaxyCoreFlareV);
  }

  /** 在高空生成一颗浪漫划过的细长流星 */
  spawnAmbientMeteor() {
    const startX = (Math.random() - 0.5) * 80;
    const startY = 26 + Math.random() * 18;
    const startZ = -45 - Math.random() * 45;
    const dirX = (startX > 0 ? -1 : 1) * (18 + Math.random() * 16);
    const dirY = -(12 + Math.random() * 10);

    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: FLARE_TEX,
        color: 0xfff4d8,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        fog: false,
      })
    );
    sp.material.rotation = Math.atan2(dirY, dirX);
    sp.position.set(startX, startY, startZ);
    sp.scale.set(11, 1.35, 1);
    this.scene.add(sp);

    this.meteors.push({
      sprite: sp,
      t: 0,
      dur: 0.95 + Math.random() * 0.45,
      start: new THREE.Vector3(startX, startY, startZ),
      end: new THREE.Vector3(startX + dirX * 1.8, startY + dirY * 1.8, startZ + 4),
    });
  }

  createSpiralRibbons() {
    const H = SCENE_CONFIG.particles.treeHeight;
    const R = SCENE_CONFIG.particles.treeRadius;
    const y0 = -H / 2;

    const makeCurve = (turns, offsetAngle, radiusScale) => {
      const pts = [];
      const N = 220;
      for (let i = 0; i < N; i++) {
        const t = 0.04 + (i / (N - 1)) * 0.90;
        const y = y0 + t * H;
        const rM = R * Math.pow(1 - t, 0.93) * radiusScale;
        const a = (t - 0.04) * turns * Math.PI * 2 + offsetAngle;
        pts.push(new THREE.Vector3(Math.cos(a) * rM, y, Math.sin(a) * rM));
      }
      return new THREE.CatmullRomCurve3(pts);
    };

    // 主螺旋光带
    const curve1 = makeCurve(4.6, 0, 0.77);
    this.ribbonCurve = curve1;
    this.ribbonTube = new THREE.Mesh(
      new THREE.TubeGeometry(curve1, 520, 0.042, 6, false),
      new THREE.MeshBasicMaterial({
        color: this.theme.ribbonColor,
        transparent: true,
        opacity: 0.30,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
    );
    this.mainGroup.add(this.ribbonTube);

    // 副螺旋光带（细柔反向流光，增加浪漫层次）
    const curve2 = makeCurve(3.4, Math.PI, 0.85);
    this.ribbonTube2 = new THREE.Mesh(
      new THREE.TubeGeometry(curve2, 420, 0.022, 6, false),
      new THREE.MeshBasicMaterial({
        color: this.theme.flareCoolColor,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
    );
    this.mainGroup.add(this.ribbonTube2);

    // 沿螺旋光带流动的灯珠
    const dots = IS_MOBILE ? 300 : 520;
    const dpos = new Float32Array(dots * 3);
    this.ribbonPhases = new Float32Array(dots);
    for (let i = 0; i < dots; i++) {
      const u = i / dots;
      this.ribbonPhases[i] = u;
      const p = curve1.getPoint(u);
      dpos[i * 3] = p.x;
      dpos[i * 3 + 1] = p.y;
      dpos[i * 3 + 2] = p.z;
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    this.ribbonDots = new THREE.Points(
      dGeo,
      new THREE.PointsMaterial({
        size: 0.34,
        map: GLOW_TEX,
        color: this.theme.ribbonDotColor,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
    );
    this.ribbonDots.frustumCulled = false;
    this.mainGroup.add(this.ribbonDots);
  }

  createBaubles() {
    const H = SCENE_CONFIG.particles.treeHeight;
    const R = SCENE_CONFIG.particles.treeRadius;
    const y0 = -H / 2;
    const geo = new THREE.SphereGeometry(1, 18, 14);

    this.baubleMats = this.theme.baubleColors.map(
      (hex, idx) =>
        new THREE.MeshStandardMaterial({
          color: hex,
          metalness: idx === 1 ? 1.0 : 0.9,
          roughness: idx === 1 ? 0.1 : 0.14,
          emissive: hex,
          emissiveIntensity: 0.16,
          transparent: true,
          opacity: 1,
          envMapIntensity: 1.9,
        })
    );

    this.baubleGroup = new THREE.Group();
    const N = IS_MOBILE ? 44 : 76;
    for (let i = 0; i < N; i++) {
      const t = Math.pow(Math.random(), 0.92);
      const y = y0 + t * H;
      const tierScale = 1 - 0.34 * ((t * 7) % 1);
      let rMax = R * Math.pow(1 - t, 0.94) * tierScale;
      if (rMax < 0.9) rMax = 0.9;
      const a = Math.random() * Math.PI * 2;
      const r = rMax * (0.86 + Math.random() * 0.14);

      const mat = this.baubleMats[i % this.baubleMats.length];
      const m = new THREE.Mesh(geo, mat);
      const sc = (IS_MOBILE ? 0.17 : 0.21) + Math.random() * 0.14;
      m.scale.setScalar(sc);
      m.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      this.baubleGroup.add(m);
    }
    this.mainGroup.add(this.baubleGroup);
  }

  createTopStar() {
    const y = SCENE_CONFIG.particles.treeHeight / 2 + 0.72;
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? 2.45 : 0.94;
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      const x = Math.cos(ang) * rad;
      const yy = Math.sin(ang) * rad;
      if (i === 0) shape.moveTo(x, yy);
      else shape.lineTo(x, yy);
    }
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: false });
    geo.center();
    const star = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        color: this.theme.starColor,
        fog: false,
        transparent: true,
        opacity: 1,
      })
    );
    star.position.set(0, y, 0);
    this.mainGroup.add(star);

    // 双层柔和光晕
    const halo1 = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: GLOW_TEX,
        color: this.theme.starHalo1,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        fog: false,
      })
    );
    halo1.position.copy(star.position);
    halo1.scale.set(6.4, 6.4, 1);
    this.mainGroup.add(halo1);

    const halo2 = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: GLOW_TEX,
        color: this.theme.starHalo2,
        transparent: true,
        opacity: 0.30,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        fog: false,
      })
    );
    halo2.position.copy(star.position);
    halo2.scale.set(3.4, 3.4, 1);
    this.mainGroup.add(halo2);

    // 树顶横向电影光晕（Anamorphic Flare）
    const flare = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: FLARE_TEX,
        color: this.theme.starHalo2,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        fog: false,
      })
    );
    flare.position.copy(star.position);
    flare.scale.set(22, 4.2, 1);
    this.mainGroup.add(flare);

    const starLight = new THREE.PointLight(this.theme.starHalo1, 320, 95, 2);
    starLight.position.copy(star.position);
    this.mainGroup.add(starLight);

    this.starRig = { star, halo1, halo2, flare, light: starLight };
  }

  createHeartHalo() {
    this.heartHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: HEART_TEX,
        color: 0xffb3cd,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        fog: false,
      })
    );
    this.heartHalo.position.set(0, 2.2, 1.5);
    this.heartHalo.scale.set(16, 16, 1);
    this.mainGroup.add(this.heartHalo);
  }

  createSnow() {
    const n = SCENE_CONFIG.snow.count;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 95;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 85 + 8;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 90;
      vel[i * 3] = (Math.random() - 0.5) * 0.5;
      vel[i * 3 + 1] = -(Math.random() * 0.55 + 0.35) * SCENE_CONFIG.snow.speed;
      vel[i * 3 + 2] = (Math.random() - 0.5) * 0.45;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.snowVel = vel;
    const mat = new THREE.PointsMaterial({
      size: 0.44,
      map: SNOW_TEX,
      color: this.theme.snowColor,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.snowSystem = new THREE.Points(geo, mat);
    this.snowSystem.frustumCulled = false;
    this.scene.add(this.snowSystem);
  }

  /** 放飞一颗许愿流星到树顶 */
  launchWishStar() {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: GLOW_TEX,
        color: 0xffe8a8,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
      })
    );
    const startX = (Math.random() - 0.5) * 18;
    sp.position.set(startX, -14, 14);
    sp.scale.set(2.4, 2.4, 1);
    this.scene.add(sp);
    this.wishStars.push({
      sprite: sp,
      t: 0,
      dur: 1.5,
      start: sp.position.clone(),
      end: new THREE.Vector3(0, SCENE_CONFIG.particles.treeHeight / 2 + 0.5, 0),
    });
  }

  /** 动态切换主题配色（无须刷新页面） */
  setTheme(themeId) {
    const next = THEMES[themeId];
    if (!next) return;
    this.theme = next;
    this.scene.background = makeSkyTexture(next);
    this.scene.fog.color.setHex(next.fog);
    this.createNebula();
    this.createGround();

    if (this.treeGeo) {
      const colAttr = this.treeGeo.attributes.aColor;
      for (let i = 0; i < colAttr.count; i++) {
        const c = new THREE.Color(this.pickParticleColor(this.nearSurfaceFlags[i] === 1));
        colAttr.setXYZ(i, c.r, c.g, c.b);
      }
      colAttr.needsUpdate = true;
    }

    if (this.ribbonTube) this.ribbonTube.material.color.setHex(next.ribbonColor);
    if (this.ribbonTube2) this.ribbonTube2.material.color.setHex(next.flareCoolColor);
    if (this.ribbonDots) this.ribbonDots.material.color.setHex(next.ribbonDotColor);
    if (this.innerGlow1) this.innerGlow1.material.color.setHex(next.flareColor);
    if (this.innerGlow2) this.innerGlow2.material.color.setHex(next.flareCoolColor);
    if (this.midFlare) this.midFlare.material.color.setHex(next.flareColor);
    if (this.snowSystem) this.snowSystem.material.color.setHex(next.snowColor);

    this.baubleMats.forEach((m, i) => {
      const hex = next.baubleColors[i % next.baubleColors.length];
      m.color.setHex(hex);
      m.emissive.setHex(hex);
    });

    if (this.starRig) {
      this.starRig.star.material.color.setHex(next.starColor);
      this.starRig.halo1.material.color.setHex(next.starHalo1);
      this.starRig.halo2.material.color.setHex(next.starHalo2);
      this.starRig.flare.material.color.setHex(next.starHalo2);
      this.starRig.light.color.setHex(next.starHalo1);
    }
  }

  setPixelRatio(pr) {
    this.uniforms.uPixelRatio.value = Math.min(pr, SCENE_CONFIG.pixelRatioCap);
  }

  update(dt, elapsed, state, camera) {
    this.uniforms.uTime.value = elapsed;

    // TREE (morph=0, galaxy=0) ↔ GALAXY (galaxy=1) ↔ MEMORIES (morph=1, galaxy=0)
    // 慢速丝滑过渡（1.5s ~ 2.0s 平滑渐进，60Hz/120Hz 一致）
    const targetMorph = state.mode === 'MEMORIES' ? 1 : 0;
    const targetGalaxy = state.mode === 'GALAXY' ? 1 : 0;
    this.uniforms.uMorph.value += (targetMorph - this.uniforms.uMorph.value) * (1 - Math.exp(-1.75 * dt));
    this.uniforms.uGalaxy.value += (targetGalaxy - this.uniforms.uGalaxy.value) * (1 - Math.exp(-1.65 * dt));

    const k = Math.max(this.uniforms.uMorph.value, this.uniforms.uGalaxy.value);
    const g = this.uniforms.uGalaxy.value;
    const solid = Math.max(0, 1 - k);

    // 爱心开场动画限定：仅在 MEMORIES 照片切图触发开头播放约 0.9s 后自然消散，其余状态强制归零禁止显示！
    if (state.mode !== 'MEMORIES') {
      state.heartPulse = 0;
    } else if (state.heartPulse > 0) {
      state.heartPulse = Math.max(0, state.heartPulse - dt * 1.12);
    }
    this.uniforms.uHeartPulse.value = state.heartPulse;
    this.uniforms.uAlpha.value = (state.mode === 'MEMORIES' ? 0.58 : 1.0) * (1 - 0.05 * this.uniforms.uMorph.value);

    // 地面光池在银河系模式下淡出，营造深空悬浮感
    this.groundObjs.forEach((mesh, idx) => {
      mesh.material.opacity = (idx === 0 ? 0.28 : 0.14) * Math.max(0.12, 1 - g * 0.88);
    });

    // 螺旋光带随散开/银河态渐隐，并让灯珠沿螺旋缓缓向上流转
    if (this.ribbonTube) this.ribbonTube.material.opacity = (0.28 + state.heartPulse * 0.2) * solid;
    if (this.ribbonTube2) this.ribbonTube2.material.opacity = 0.16 * solid;
    if (this.ribbonDots && this.ribbonCurve) {
      this.ribbonDots.material.opacity = (0.72 + state.heartPulse * 0.25) * solid;
      const posArr = this.ribbonDots.geometry.attributes.position.array;
      for (let i = 0; i < this.ribbonPhases.length; i++) {
        const u = (this.ribbonPhases[i] + elapsed * 0.045) % 1;
        const p = this.ribbonCurve.getPoint(u);
        posArr[i * 3] = p.x;
        posArr[i * 3 + 1] = p.y;
        posArr[i * 3 + 2] = p.z;
      }
      this.ribbonDots.geometry.attributes.position.needsUpdate = true;
    }

    // 内光与横向光晕：树态做树心辉光，银河态化作炽热银核光晕 + 宇宙横向光带
    if (this.innerGlow1) {
      this.innerGlow1.position.y = -1.5 + g * 3.7;
      this.innerGlow1.material.opacity = (0.11 + state.heartPulse * 0.14) * solid + 0.34 * g;
      const gs1 = 19 + g * 6;
      this.innerGlow1.scale.set(gs1, 25 - g * 9, 1);
    }
    if (this.innerGlow2) {
      this.innerGlow2.position.y = -1.8 + g * 4.0;
      this.innerGlow2.material.opacity = (0.08 + state.heartPulse * 0.10) * solid + 0.20 * g;
      this.innerGlow2.scale.set(32 + g * 12, 32 - g * 10, 1);
    }
    if (this.midFlare) {
      this.midFlare.position.y = 1.5 + g * 0.7;
      this.midFlare.material.opacity =
        (0.16 + 0.06 * Math.sin(elapsed * 1.1) + state.heartPulse * 0.28) * Math.max(0.25, solid) +
        (0.42 + 0.08 * Math.sin(elapsed * 1.4)) * g;
      const fw = 34 + Math.sin(elapsed * 0.9) * 3.5 + state.heartPulse * 14 + g * 16;
      this.midFlare.scale.set(fw, 7.2 + state.heartPulse * 2.5 - g * 1.2, 1);
    }

    if (this.baubleGroup) {
      this.baubleMats.forEach((m) => (m.opacity = solid));
      this.baubleGroup.visible = solid > 0.03;
    }

    // 顶端五角星始终朝向镜头（billboard），避免转成薄片
    if (this.starRig) {
      const pulse = 0.84 + 0.16 * Math.sin(elapsed * 1.8);
      this.starRig.star.lookAt(camera.position);
      this.starRig.star.material.opacity = Math.min(1, solid * 1.6);
      this.starRig.halo1.material.opacity = (0.16 * pulse + 0.06) * solid;
      this.starRig.halo2.material.opacity = (0.24 * pulse + 0.08) * solid;
      this.starRig.flare.material.opacity = (0.50 * pulse + 0.14 + state.heartPulse * 0.35) * solid;
      this.starRig.flare.scale.set(21 + Math.sin(elapsed * 1.6) * 2.8, 4.2, 1);
      this.starRig.halo1.scale.set(6.0 + Math.sin(elapsed * 1.6) * 0.6, 6.0 + Math.sin(elapsed * 1.6) * 0.6, 1);
      this.starRig.light.intensity = 300 * solid;
      const vis = solid > 0.03;
      this.starRig.star.visible = vis;
      this.starRig.halo1.visible = vis;
      this.starRig.halo2.visible = vis;
      this.starRig.flare.visible = vis;
    }

    // 爱心开场光晕（仅 MEMORIES 切换照片开头的 0.9s 内柔和绽放，其余状态严格隐藏）
    if (this.heartHalo) {
      const hp = state.mode === 'MEMORIES' ? state.heartPulse : 0;
      this.heartHalo.visible = hp > 0.015;
      this.heartHalo.material.opacity = hp * 0.72;
      const hs = 12 + (1 - hp) * 10;
      this.heartHalo.scale.set(hs, hs, 1);
    }

    // 飘雪
    if (this.snowSystem) {
      const pos = this.snowSystem.geometry.attributes.position.array;
      const vel = this.snowVel;
      for (let i = 0; i < SCENE_CONFIG.snow.count; i++) {
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt * 4.5;
        pos[i * 3] += Math.sin(elapsed * 0.55 + i) * 0.016 + vel[i * 3] * dt * 0.4;
        if (pos[i * 3 + 1] < -24) {
          pos[i * 3 + 1] = 44;
          pos[i * 3] = (Math.random() - 0.5) * 95;
          pos[i * 3 + 2] = (Math.random() - 0.5) * 90;
        }
      }
      this.snowSystem.geometry.attributes.position.needsUpdate = true;
    }

    // 银河系专属星云团与十字银核星芒
    if (this.galaxyDecor) {
      this.galaxyDecor.visible = g > 0.01;
      this.galaxyDecor.rotation.y = elapsed * 0.14;
      this.galaxySprites.forEach((sp, i) => {
        const pulse = 0.88 + 0.12 * Math.sin(elapsed * 1.3 + i * 1.1);
        sp.material.opacity = sp.userData.baseOpacity * g * pulse;
        const sc = sp.userData.baseScale * (0.7 + 0.3 * g);
        sp.scale.set(sc, sc, 1);
      });
    }
    if (this.galaxyCoreFlareV) {
      this.galaxyCoreFlareV.visible = g > 0.02;
      this.galaxyCoreFlareV.material.opacity = (0.34 + 0.1 * Math.sin(elapsed * 2.0)) * g;
    }

    // 定时在深空划过一颗温柔流星（圣诞树与银河系均有效）
    if (state.mode !== 'MEMORIES' && elapsed >= this.nextMeteorAt) {
      this.spawnAmbientMeteor();
      this.nextMeteorAt = elapsed + (state.mode === 'GALAXY' ? 2.8 + Math.random() * 2.5 : 5.0 + Math.random() * 4.5);
    }
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const mt = this.meteors[i];
      mt.t += dt / mt.dur;
      if (mt.t >= 1) {
        this.scene.remove(mt.sprite);
        mt.sprite.material.dispose();
        this.meteors.splice(i, 1);
        continue;
      }
      mt.sprite.position.lerpVectors(mt.start, mt.end, mt.t);
      const fade = Math.sin(mt.t * Math.PI);
      mt.sprite.material.opacity = fade * 0.82;
    }

    // 许愿流星
    for (let i = this.wishStars.length - 1; i >= 0; i--) {
      const ws = this.wishStars[i];
      ws.t += dt / ws.dur;
      if (ws.t >= 1) {
        this.scene.remove(ws.sprite);
        ws.sprite.material.dispose();
        this.wishStars.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - ws.t, 3);
      ws.sprite.position.lerpVectors(ws.start, ws.end, ease);
      ws.sprite.position.x += Math.sin(ws.t * Math.PI) * 5.0;
      const sc = 2.6 * (1 - ws.t * 0.5);
      ws.sprite.scale.set(sc, sc, 1);
      ws.sprite.material.opacity = 1 - Math.pow(ws.t, 3) * 0.4;
    }
  }
}
