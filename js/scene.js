/**
 * 3D 核心视觉引擎（融合两个参考仓库之精华并全面升级）：
 * - 38000 / 18000 颗自定义 GLSL 着色器粒子（加法混合 + 十字星芒 + 亮核推白）
 * - 三态 GPU 形态插值：聚拢圣诞树 (TREE) ⇄ 星云散开 (SCATTER) ⇄ 3D 跳动爱心 (HEART)
 * - 辉光后期处理 (UnrealBloomPass + ACESFilmicToneMapping)
 * - 顶端五角星 + 双层光晕 + 电影感横向光晕 (Anamorphic Horizontal Flare)
 * - 双螺旋光带 (主光带 + 副微光丝带 + 流光灯珠)
 * - 72 颗金属反光立体挂饰球
 * - 黄金角螺旋拍立得照片墙（任意数量均不重叠）
 * - 飘落星雪、地面光池、深空星野与星云
 * - 支持实时切换主题色系、拖拽旋转、点击散开/放大照片
 */

import * as THREE from '../vendor/three/core/three.module.js';
import { EffectComposer } from '../vendor/three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from '../vendor/three/addons/environments/RoomEnvironment.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function detectMobile() {
    const ua = navigator.userAgent || '';
    return /Android|iPhone|iPad|iPod|HarmonyOS|Mobile/i.test(ua)
        || Math.min(window.innerWidth, window.innerHeight) < 640;
}

function makeRadialTexture(size, stops) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(([pos, col]) => g.addColorStop(pos, col));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

/** 电影感横向光晕贴图（Anamorphic Lens Flare） */
function makeHorizontalFlareTexture() {
    const w = 512, h = 96;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    // 横向主光带
    const hg = ctx.createLinearGradient(0, h / 2, w, h / 2);
    hg.addColorStop(0.00, 'rgba(255,255,255,0)');
    hg.addColorStop(0.24, 'rgba(255,255,255,0.08)');
    hg.addColorStop(0.42, 'rgba(255,255,255,0.42)');
    hg.addColorStop(0.50, 'rgba(255,255,255,0.96)');
    hg.addColorStop(0.58, 'rgba(255,255,255,0.42)');
    hg.addColorStop(0.76, 'rgba(255,255,255,0.08)');
    hg.addColorStop(1.00, 'rgba(255,255,255,0)');

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(1, 0.24);
    const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.48);
    rg.addColorStop(0.0, 'rgba(255,255,255,0.95)');
    rg.addColorStop(0.2, 'rgba(255,255,255,0.45)');
    rg.addColorStop(0.6, 'rgba(255,255,255,0.08)');
    rg.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(-w / 2, -h * 2.5, w, h * 5);
    ctx.restore();

    // 极细锋利光针
    ctx.fillStyle = hg;
    ctx.fillRect(0, h / 2 - 2.2, w, 4.4);

    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

function makeSkyTexture(theme) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    theme.skyStops.forEach(([p, col]) => g.addColorStop(p, col));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    const rg = ctx.createRadialGradient(256, 420, 0, 256, 420, 290);
    rg.addColorStop(0, theme.skyFogColor);
    rg.addColorStop(0.5, theme.skyFogMid);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, 512, 512);

    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

const TREE_VERT = `
    uniform float uTime;
    uniform float uMorph;
    uniform float uHeart;
    uniform float uSizeScale;
    uniform float uPixelRatio;

    attribute vec3 aPosScatter;
    attribute vec3 aPosHeart;
    attribute vec3 aColor;
    attribute vec3 aHeartColor;
    attribute float aSize;
    attribute float aPhase;
    attribute float aDelay;

    varying vec3 vColor;
    varying float vTw;

    void main() {
        float m = smoothstep(aDelay, aDelay + 0.42, uMorph);
        float h = smoothstep(aDelay * 0.65, aDelay * 0.65 + 0.45, uHeart);

        vec3 basePos = mix(position, aPosScatter, m);
        vec3 heartPos = aPosHeart * (1.0 + 0.055 * sin(uTime * 3.1));
        vec3 p = mix(basePos, heartPos, h);

        // 漂浮呼吸感
        float dAmt = 0.05 + m * 0.90 + h * 0.14;
        p.x += sin(uTime * 0.55 + aPhase * 6.283) * dAmt;
        p.y += cos(uTime * 0.47 + aPhase * 5.113) * dAmt * 0.82;
        p.z += sin(uTime * 0.41 + aPhase * 4.271) * dAmt;

        vec4 mv = modelViewMatrix * vec4(p, 1.0);

        float tw = 0.5 + 0.5 * sin(uTime * 2.5 + aPhase * 12.566);
        tw = pow(tw, 1.85);
        vTw = 0.18 + tw * 0.82;

        float boost = 1.0 + m * 0.42 + h * 0.25;
        gl_PointSize = aSize * uSizeScale * uPixelRatio * (76.0 / max(-mv.z, 0.001)) * (0.82 + 0.34 * tw) * boost;
        gl_PointSize = min(gl_PointSize, 42.0);
        gl_Position = projectionMatrix * mv;

        vColor = mix(aColor, aHeartColor, h);
    }
`;

const TREE_FRAG = `
    uniform float uAlpha;
    varying vec3 vColor;
    varying float vTw;

    void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float r = length(uv) * 2.0;
        if (r > 1.0) discard;

        float core = pow(1.0 - r, 2.55);

        // 十字星芒
        float rayX = max(0.0, 1.0 - abs(uv.y) * 25.0) * max(0.0, 1.0 - abs(uv.x) * 2.2);
        float rayY = max(0.0, 1.0 - abs(uv.x) * 25.0) * max(0.0, 1.0 - abs(uv.y) * 2.2);
        float rays = (rayX + rayY) * 0.46;

        float a = clamp((core + rays * 0.58) * vTw, 0.0, 1.0);
        if (a < 0.004) discard;

        vec3 col = mix(vColor, vec3(1.0), pow(core, 3.8) * 0.58);
        gl_FragColor = vec4(col * (0.58 + core * 0.94), a * 0.21 * uAlpha);
    }
`;

export class ChristmasScene {
    constructor(container, config, theme, callbacks = {}) {
        this.container = container;
        this.config = config;
        this.theme = theme;
        this.callbacks = callbacks;
        this.isMobile = detectMobile();

        this.state = {
            mode: 'TREE', // TREE | SCATTER | FOCUS | HEART
            focusTarget: null,
            photoIndex: -1,
            hand: { detected: false, x: 0, y: 0 },
            rotation: { x: 0, y: 0 },
            userDragging: false,
            dragStartX: 0,
            dragStartY: 0,
            dragMoved: false,
            interactionEnabled: false,
            hasExpandedOnce: false,
        };

        this.clock = new THREE.Clock();
        this.raycaster = new THREE.Raycaster();
        this.pointer = new THREE.Vector2();

        this.uniforms = {
            uTime: { value: 0 },
            uMorph: { value: 0 },
            uHeart: { value: 0 },
            uAlpha: { value: 1 },
            uSizeScale: { value: 1 },
            uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.6 : 2) },
        };

        this.photos = []; // { mesh, group, meta, posTree, posScatter, baseScale, spinSpeed }
        this.photoGroups = [];
        this.nebulaSprites = [];
        this.baubles = [];
        this.baubleMats = [];

        this.glowTex = makeRadialTexture(128, [
            [0.00, 'rgba(255,255,255,1)'],
            [0.22, 'rgba(255,248,232,0.62)'],
            [0.52, 'rgba(255,226,180,0.16)'],
            [1.00, 'rgba(255,210,150,0)'],
        ]);
        this.flareTex = makeHorizontalFlareTexture();

        this.initThree();
        this.buildEnvironment();
        this.bindPointerEvents();
    }

    initThree() {
        this.scene = new THREE.Scene();
        this.scene.background = makeSkyTexture(this.theme);
        this.scene.fog = new THREE.FogExp2(this.theme.fogColor, 0.0042);

        this.camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 1200);
        this.camera.position.set(0, 2, 52);
        this.fitCamera();

        this.renderer = new THREE.WebGLRenderer({
            antialias: true,
            alpha: false,
            powerPreference: 'high-performance',
        });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.6 : 2));
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.08;
        this.container.appendChild(this.renderer.domElement);

        this.mainGroup = new THREE.Group();
        this.mainGroup.position.y = -1.6;
        this.scene.add(this.mainGroup);

        // Post-processing Bloom（所有档位保留，保证星光辉光质感）
        this.bloomPass = new UnrealBloomPass(
            new THREE.Vector2(window.innerWidth, window.innerHeight),
            0.76,
            0.64,
            0.48
        );
        this.composer = new EffectComposer(this.renderer);
        this.composer.addPass(new RenderPass(this.scene, this.camera));
        this.composer.addPass(this.bloomPass);
        this.composer.addPass(new OutputPass());

        // 灯光主要照亮 3D 挂饰球与拍立得金框
        this.scene.add(new THREE.AmbientLight(0xffffff, 1.15));
        const keyWarm = new THREE.SpotLight(0xffd6a6, 950);
        keyWarm.position.set(26, 34, 38);
        keyWarm.angle = 0.6;
        keyWarm.penumbra = 0.7;
        this.scene.add(keyWarm);

        const rimCool = new THREE.SpotLight(0x88b0ff, 440);
        rimCool.position.set(-30, 18, -28);
        this.scene.add(rimCool);

        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        pmrem.dispose();
    }

    fitCamera() {
        const H = this.config.visuals.treeHeight + 11.5;
        const W = this.config.visuals.treeRadius * 2 + 7.5;
        const vFov = THREE.MathUtils.degToRad(this.camera.fov);
        const aspect = Math.max(0.42, window.innerWidth / Math.max(1, window.innerHeight));
        const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
        const dH = (H / 2) / Math.tan(vFov / 2);
        const dW = (W / 2) / Math.tan(hFov / 2);
        this.baseCameraZ = Math.max(49, dH, dW);
        this.camera.position.z = this.baseCameraZ;
    }

    buildEnvironment() {
        this.createStarfield();
        this.createNebula();
        this.createGround();
        this.createTreeField();
        this.createInnerGlow();
        this.createDoubleRibbon();
        this.createBaubles();
        this.createTopStar();
        this.createSnow();
    }

    createStarfield() {
        const layers = [
            { n: 1500, size: 1.5, op: 0.85, radius: 215 },
            { n: 180, size: 3.1, op: 0.94, radius: 200 },
        ];
        const palette = [0xfffaf0, 0xffdba8, 0xffc8d6, 0xffeec6];
        layers.forEach((L) => {
            const geo = new THREE.BufferGeometry();
            const pos = new Float32Array(L.n * 3);
            const col = new Float32Array(L.n * 3);
            for (let i = 0; i < L.n; i++) {
                const th = Math.random() * Math.PI * 2;
                const ph = Math.acos(2 * Math.random() - 1);
                const r = L.radius * (0.85 + Math.random() * 0.15);
                pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
                pos[i * 3 + 1] = r * Math.cos(ph);
                pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
                if (pos[i * 3 + 1] < -40) pos[i * 3 + 1] *= 0.22;
                const c = new THREE.Color(palette[Math.floor(Math.random() * palette.length)]);
                col[i * 3] = c.r;
                col[i * 3 + 1] = c.g;
                col[i * 3 + 2] = c.b;
            }
            geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
            geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
            const mat = new THREE.PointsMaterial({
                size: L.size,
                map: this.glowTex,
                vertexColors: true,
                transparent: true,
                opacity: L.op,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                sizeAttenuation: false,
                fog: false,
            });
            this.scene.add(new THREE.Points(geo, mat));
        });
    }

    createNebula() {
        this.theme.nebula.forEach((b) => {
            const m = new THREE.SpriteMaterial({
                map: this.glowTex,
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
            this.nebulaSprites.push(sp);
        });
    }

    createGround() {
        const H = this.config.visuals.treeHeight;
        this.groundTex = makeRadialTexture(256, this.theme.groundStops);
        this.groundPlane = new THREE.Mesh(
            new THREE.PlaneGeometry(48, 48),
            new THREE.MeshBasicMaterial({
                map: this.groundTex,
                transparent: true,
                opacity: 0.28,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                fog: false,
            })
        );
        this.groundPlane.rotation.x = -Math.PI / 2;
        this.groundPlane.position.y = -H / 2 - 2.3;
        this.scene.add(this.groundPlane);

        this.groundCore = new THREE.Mesh(
            new THREE.PlaneGeometry(18, 18),
            new THREE.MeshBasicMaterial({
                map: this.groundTex,
                transparent: true,
                opacity: 0.14,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                fog: false,
            })
        );
        this.groundCore.rotation.x = -Math.PI / 2;
        this.groundCore.position.y = -H / 2 - 2.2;
        this.scene.add(this.groundCore);
    }

    pickTreeColor(nearSurface, pal) {
        const r = Math.random();
        if (nearSurface) {
            if (r < 0.28) return pal.mid;
            if (r < 0.50) return pal.midDark;
            if (r < 0.66) return pal.warm;
            if (r < 0.84) return pal.highlight;
            if (r < 0.915) return pal.glow;
            if (r < 0.972) return pal.accent1;
            return pal.accent2;
        }
        if (r < 0.45) return pal.deep;
        if (r < 0.85) return pal.midDark;
        return pal.mid;
    }

    createTreeField() {
        const count = this.isMobile
            ? this.config.visuals.mobileParticles
            : this.config.visuals.desktopParticles;
        const H = this.config.visuals.treeHeight;
        const R = this.config.visuals.treeRadius;
        const y0 = -H / 2;

        const pos = new Float32Array(count * 3);
        const sca = new Float32Array(count * 3);
        const hrt = new Float32Array(count * 3);
        const col = new Float32Array(count * 3);
        const hcol = new Float32Array(count * 3);
        const siz = new Float32Array(count);
        const pha = new Float32Array(count);
        const dly = new Float32Array(count);

        this.particleMeta = new Uint8Array(count); // bit flags: 0=inner, 1=surface, 2=accent1, 3=accent2, 4=sparkle

        const pal = this.theme.treePalette;
        const hpal = this.theme.heartPalette;
        const cTmp = new THREE.Color();

        for (let i = 0; i < count; i++) {
            // ── 树形坐标（分层裙边冷杉轮廓）──
            const t = Math.pow(Math.random(), 1.22);
            const y = y0 + t * H;
            let rMax = Math.max(1.15, R * Math.pow(1 - t, 0.94));
            const tp = (t * 7) % 1;
            rMax *= (1 - 0.34 * tp) * (1 + 0.035 * (Math.random() - 0.5));

            const shellF = 0.34 + 0.66 * Math.pow(Math.random(), 0.52);
            const nearSurface = shellF > 0.70;
            const frond = Math.pow(Math.random(), 2.6) * (nearSurface ? 1.9 : 0.7);
            const r = rMax * shellF + frond;
            const a = Math.random() * Math.PI * 2;

            pos[i * 3] = Math.cos(a) * r;
            pos[i * 3 + 1] = y - frond * 0.62 + (Math.random() - 0.5) * 0.22;
            pos[i * 3 + 2] = Math.sin(a) * r;

            // ── 散开星云坐标 ──
            const rr = 7 + Math.pow(Math.random(), 1.55) * 22;
            const th = Math.random() * Math.PI * 2;
            const ph = Math.acos(2 * Math.random() - 1);
            sca[i * 3] = rr * Math.sin(ph) * Math.cos(th);
            sca[i * 3 + 1] = rr * Math.cos(ph) * 0.76 + 1.8;
            sca[i * 3 + 2] = rr * Math.sin(ph) * Math.sin(th);

            // ── 3D 立体爱心坐标（比心解锁彩蛋形态）──
            const ht = Math.random() * Math.PI * 2;
            const hShell = Math.random() < 0.72
                ? 0.86 + Math.random() * 0.18
                : Math.pow(Math.random(), 0.55) * 0.88;
            const hx = 16 * Math.pow(Math.sin(ht), 3);
            const hy = 13 * Math.cos(ht) - 5 * Math.cos(2 * ht) - 2 * Math.cos(3 * ht) - Math.cos(4 * ht);
            const depth = (Math.random() - 0.5) * 2;
            const hz = depth * (4.6 * Math.sqrt(Math.max(0.05, 1 - hShell * 0.35))) * (0.4 + 0.6 * Math.abs(Math.sin(ht)));
            hrt[i * 3] = hx * 0.58 * hShell;
            hrt[i * 3 + 1] = (hy * 0.58 + 1.6) * hShell + 0.6;
            hrt[i * 3 + 2] = hz * 0.72;

            // ── 粒子大小与颜色 ──
            let s = nearSurface ? 2.0 + Math.random() * 2.0 : 1.0 + Math.random() * 0.9;
            let colorHex;
            if (Math.random() < 0.01) {
                s = 3.8 + Math.random() * 2.9;
                colorHex = Math.random() < 0.6 ? pal.warm : pal.highlight;
                this.particleMeta[i] = 4;
            } else {
                colorHex = this.pickTreeColor(nearSurface, pal);
                if (colorHex === pal.accent1) {
                    s = 2.6 + Math.random() * 1.8;
                    this.particleMeta[i] = 2;
                } else if (colorHex === pal.accent2) {
                    s = 2.0 + Math.random() * 1.3;
                    this.particleMeta[i] = 3;
                } else {
                    this.particleMeta[i] = nearSurface ? 1 : 0;
                }
            }
            siz[i] = s;
            cTmp.setHex(colorHex);
            col[i * 3] = cTmp.r;
            col[i * 3 + 1] = cTmp.g;
            col[i * 3 + 2] = cTmp.b;

            cTmp.setHex(hpal[i % hpal.length]);
            hcol[i * 3] = cTmp.r;
            hcol[i * 3 + 1] = cTmp.g;
            hcol[i * 3 + 2] = cTmp.b;

            pha[i] = Math.random();
            dly[i] = Math.random() * 0.5;
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('aPosScatter', new THREE.BufferAttribute(sca, 3));
        geo.setAttribute('aPosHeart', new THREE.BufferAttribute(hrt, 3));
        geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
        geo.setAttribute('aHeartColor', new THREE.BufferAttribute(hcol, 3));
        geo.setAttribute('aSize', new THREE.BufferAttribute(siz, 1));
        geo.setAttribute('aPhase', new THREE.BufferAttribute(pha, 1));
        geo.setAttribute('aDelay', new THREE.BufferAttribute(dly, 1));
        geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 65);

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

    createInnerGlow() {
        this.innerGlowA = new THREE.Sprite(new THREE.SpriteMaterial({
            map: this.glowTex,
            color: this.theme.innerGlowA,
            transparent: true,
            opacity: 0.11,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: false,
            fog: false,
        }));
        this.innerGlowA.position.set(0, -1.8, -2.5);
        this.innerGlowA.scale.set(20, 25, 1);
        this.mainGroup.add(this.innerGlowA);

        this.innerGlowB = new THREE.Sprite(new THREE.SpriteMaterial({
            map: this.glowTex,
            color: this.theme.innerGlowB,
            transparent: true,
            opacity: 0.08,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: false,
            fog: false,
        }));
        this.innerGlowB.position.set(0, -1.8, -3.0);
        this.innerGlowB.scale.set(32, 32, 1);
        this.mainGroup.add(this.innerGlowB);
    }

    /** 双螺旋光带：主螺旋灯带 + 轻盈副光丝 + 流光灯珠 */
    createDoubleRibbon() {
        const H = this.config.visuals.treeHeight;
        const R = this.config.visuals.treeRadius;
        const y0 = -H / 2;

        const buildCurve = (turns, radiusScale, phaseOffset) => {
            const pts = [];
            const N = 620;
            for (let i = 0; i < N; i++) {
                const t = 0.05 + (i / (N - 1)) * 0.89;
                const y = y0 + t * H;
                const rM = R * Math.pow(1 - t, 0.94) * radiusScale;
                const a = (t - 0.05) * turns * Math.PI * 2 + phaseOffset;
                pts.push(new THREE.Vector3(Math.cos(a) * rM, y, Math.sin(a) * rM));
            }
            return new THREE.CatmullRomCurve3(pts);
        };

        const curveMain = buildCurve(4.6, 0.74, 0);
        const curveSub = buildCurve(3.8, 0.82, Math.PI);

        this.ribbonTubeA = new THREE.Mesh(
            new THREE.TubeGeometry(curveMain, 540, 0.036, 6, false),
            new THREE.MeshBasicMaterial({
                color: this.theme.ribbonTubeColor,
                transparent: true,
                opacity: 0.28,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                fog: false,
            })
        );
        this.mainGroup.add(this.ribbonTubeA);

        this.ribbonTubeB = new THREE.Mesh(
            new THREE.TubeGeometry(curveSub, 420, 0.018, 5, false),
            new THREE.MeshBasicMaterial({
                color: this.theme.ribbonDotColor,
                transparent: true,
                opacity: 0.14,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                fog: false,
            })
        );
        this.mainGroup.add(this.ribbonTubeB);

        // 沿螺旋线分布的流光灯珠
        const dots = 460;
        const dpos = new Float32Array(dots * 3);
        for (let i = 0; i < dots; i++) {
            const p = (i < 340)
                ? curveMain.getPoint(i / 339)
                : curveSub.getPoint((i - 340) / 119);
            dpos[i * 3] = p.x;
            dpos[i * 3 + 1] = p.y;
            dpos[i * 3 + 2] = p.z;
        }
        const dGeo = new THREE.BufferGeometry();
        dGeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
        this.ribbonDots = new THREE.Points(
            dGeo,
            new THREE.PointsMaterial({
                size: 0.32,
                map: this.glowTex,
                color: this.theme.ribbonDotColor,
                transparent: true,
                opacity: 0.62,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                fog: false,
            })
        );
        this.ribbonDots.frustumCulled = false;
        this.mainGroup.add(this.ribbonDots);
    }

    createBaubles() {
        const H = this.config.visuals.treeHeight;
        const R = this.config.visuals.treeRadius;
        const y0 = -H / 2;
        const geo = new THREE.SphereGeometry(1, 16, 12);

        const matA = new THREE.MeshStandardMaterial({
            ...this.theme.baubleA,
            emissiveIntensity: 0.38,
            transparent: true,
            opacity: 1,
            envMapIntensity: 1.7,
        });
        const matB = new THREE.MeshStandardMaterial({
            ...this.theme.baubleB,
            emissiveIntensity: 0.38,
            transparent: true,
            opacity: 1,
            envMapIntensity: 2.0,
        });
        this.baubleMats = [matA, matB];

        this.baubleGroup = new THREE.Group();
        const N = this.isMobile ? 44 : 72;
        for (let i = 0; i < N; i++) {
            const t = Math.pow(Math.random(), 0.92);
            const y = y0 + t * H;
            const tierScale = 1 - 0.34 * ((t * 7) % 1);
            const rMax = Math.max(0.9, R * Math.pow(1 - t, 0.94) * tierScale);
            const a = Math.random() * Math.PI * 2;
            const r = rMax * (0.88 + Math.random() * 0.12);

            const m = new THREE.Mesh(geo, Math.random() < 0.58 ? matA : matB);
            m.scale.setScalar((this.isMobile ? 0.17 : 0.21) + Math.random() * 0.14);
            m.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
            this.baubleGroup.add(m);
            this.baubles.push(m);
        }
        this.mainGroup.add(this.baubleGroup);
    }

    createTopStar() {
        const shape = new THREE.Shape();
        const spikes = 5;
        const outer = 2.45;
        const inner = 0.96;
        for (let i = 0; i < spikes * 2; i++) {
            const rad = i % 2 === 0 ? outer : inner;
            const ang = -Math.PI / 2 + (i * Math.PI) / spikes;
            const x = Math.cos(ang) * rad;
            const y = Math.sin(ang) * rad;
            if (i === 0) shape.moveTo(x, y);
            else shape.lineTo(x, y);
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
        star.position.set(0, this.config.visuals.treeHeight / 2 + 0.65, 0);
        this.mainGroup.add(star);

        const haloOuter = new THREE.Sprite(new THREE.SpriteMaterial({
            map: this.glowTex,
            color: this.theme.starHaloOuter,
            transparent: true,
            opacity: 0.18,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: false,
            fog: false,
        }));
        haloOuter.position.copy(star.position);
        haloOuter.scale.set(5.4, 5.4, 1);
        this.mainGroup.add(haloOuter);

        const haloInner = new THREE.Sprite(new THREE.SpriteMaterial({
            map: this.glowTex,
            color: this.theme.starHaloInner,
            transparent: true,
            opacity: 0.22,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: false,
            fog: false,
        }));
        haloInner.position.copy(star.position);
        haloInner.scale.set(3.0, 3.0, 1);
        this.mainGroup.add(haloInner);

        // ★ 横向电影感镜头光晕 (Anamorphic Horizontal Lens Flare)
        const flare = new THREE.Sprite(new THREE.SpriteMaterial({
            map: this.flareTex,
            color: this.theme.flareColor,
            transparent: true,
            opacity: 0.52,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: false,
            fog: false,
        }));
        flare.position.copy(star.position);
        flare.scale.set(18.5, 3.4, 1);
        this.mainGroup.add(flare);

        const starLight = new THREE.PointLight(this.theme.starHaloOuter, 290, 95, 2);
        starLight.position.copy(star.position);
        this.mainGroup.add(starLight);

        this.starRig = { star, haloOuter, haloInner, flare, light: starLight };
    }

    createSnow() {
        const n = this.isMobile ? Math.floor(this.config.visuals.snowCount * 0.65) : this.config.visuals.snowCount;
        const geo = new THREE.BufferGeometry();
        const pos = new Float32Array(n * 3);
        this.snowVel = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
            pos[i * 3] = (Math.random() - 0.5) * 92;
            pos[i * 3 + 1] = (Math.random() - 0.5) * 86 + 8;
            pos[i * 3 + 2] = (Math.random() - 0.5) * 92;
            this.snowVel[i * 3] = (Math.random() - 0.5) * 0.5;
            this.snowVel[i * 3 + 1] = -(Math.random() * 0.55 + 0.38);
            this.snowVel[i * 3 + 2] = (Math.random() - 0.5) * 0.5;
        }
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        this.snowCount = n;
        this.snowSystem = new THREE.Points(
            geo,
            new THREE.PointsMaterial({
                size: 0.4,
                map: this.glowTex,
                color: this.theme.snowColor,
                transparent: true,
                opacity: 0.34,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                fog: false,
            })
        );
        this.snowSystem.frustumCulled = false;
        this.scene.add(this.snowSystem);
    }

    /** 实时切换主题配色 */
    applyTheme(theme) {
        this.theme = theme;
        this.scene.background = makeSkyTexture(theme);
        this.scene.fog.color.setHex(theme.fogColor);

        // 更新星云
        this.nebulaSprites.forEach((sp, i) => {
            const b = theme.nebula[i];
            if (!b) return;
            sp.material.color.setHex(b.c);
            sp.material.opacity = b.o;
        });

        // 更新地面光池
        const gTex = makeRadialTexture(256, theme.groundStops);
        this.groundPlane.material.map = gTex;
        this.groundPlane.material.needsUpdate = true;
        this.groundCore.material.map = gTex;
        this.groundCore.material.needsUpdate = true;

        // 更新粒子属性色板
        const colAttr = this.treePoints.geometry.attributes.aColor;
        const hColAttr = this.treePoints.geometry.attributes.aHeartColor;
        const pal = theme.treePalette;
        const hpal = theme.heartPalette;
        const cTmp = new THREE.Color();
        const count = colAttr.count;
        for (let i = 0; i < count; i++) {
            const flag = this.particleMeta[i];
            let hex;
            if (flag === 4) hex = (i % 3 === 0) ? pal.highlight : pal.warm;
            else if (flag === 2) hex = pal.accent1;
            else if (flag === 3) hex = pal.accent2;
            else if (flag === 1) hex = this.pickTreeColor(true, pal);
            else hex = this.pickTreeColor(false, pal);
            cTmp.setHex(hex);
            colAttr.setXYZ(i, cTmp.r, cTmp.g, cTmp.b);

            cTmp.setHex(hpal[i % hpal.length]);
            hColAttr.setXYZ(i, cTmp.r, cTmp.g, cTmp.b);
        }
        colAttr.needsUpdate = true;
        hColAttr.needsUpdate = true;

        // 更新内光、双螺旋、挂饰、顶星、横向光晕、雪花
        this.innerGlowA.material.color.setHex(theme.innerGlowA);
        this.innerGlowB.material.color.setHex(theme.innerGlowB);
        this.ribbonTubeA.material.color.setHex(theme.ribbonTubeColor);
        this.ribbonTubeB.material.color.setHex(theme.ribbonDotColor);
        this.ribbonDots.material.color.setHex(theme.ribbonDotColor);
        this.snowSystem.material.color.setHex(theme.snowColor);

        this.baubleMats[0].color.setHex(theme.baubleA.color);
        this.baubleMats[0].emissive.setHex(theme.baubleA.emissive);
        this.baubleMats[0].metalness = theme.baubleA.metalness;
        this.baubleMats[0].roughness = theme.baubleA.roughness;

        this.baubleMats[1].color.setHex(theme.baubleB.color);
        this.baubleMats[1].emissive.setHex(theme.baubleB.emissive);
        this.baubleMats[1].metalness = theme.baubleB.metalness;
        this.baubleMats[1].roughness = theme.baubleB.roughness;

        this.starRig.star.material.color.setHex(theme.starColor);
        this.starRig.haloOuter.material.color.setHex(theme.starHaloOuter);
        this.starRig.haloInner.material.color.setHex(theme.starHaloInner);
        this.starRig.flare.material.color.setHex(theme.flareColor);
        this.starRig.light.color.setHex(theme.starHaloOuter);

        this.photos.forEach((p) => {
            p.frameMat.color.setHex(theme.frameGold);
        });
    }

    /** 替换全部拍立得照片（黄金角螺旋排布，保证不堆叠） */
    setPhotos(photoList) {
        // 清理旧照片
        this.photos.forEach((p) => {
            this.mainGroup.remove(p.group);
        });
        this.photos = [];
        this.photoGroups = [];

        const loader = new THREE.TextureLoader();
        photoList.forEach((meta) => {
            const tex = loader.load(meta.src);
            tex.colorSpace = THREE.SRGBColorSpace;
            const aspect = Math.max(0.55, Math.min(meta.aspect || 0.85, 2.0));
            const baseH = aspect >= 1 ? 1.5 / aspect : 1.55;
            const baseW = baseH * aspect;

            const frameGeo = new THREE.BoxGeometry(baseW + 0.16, baseH + 0.16, 0.05);
            const frameMat = new THREE.MeshStandardMaterial({
                color: this.theme.frameGold,
                metalness: 0.92,
                roughness: 0.24,
                envMapIntensity: 1.4,
                emissive: 0x332000,
                emissiveIntensity: 0.22,
            });
            const frame = new THREE.Mesh(frameGeo, frameMat);
            const photo = new THREE.Mesh(
                new THREE.PlaneGeometry(baseW, baseH),
                new THREE.MeshBasicMaterial({ map: tex, fog: false })
            );
            photo.position.z = 0.032;

            const group = new THREE.Group();
            group.add(frame, photo);
            group.scale.setScalar(0.86);
            this.mainGroup.add(group);

            const rScatter = 10.5 + Math.random() * 12;
            const th = Math.random() * Math.PI * 2;
            const ph = Math.acos(2 * Math.random() - 1);

            const item = {
                group,
                frameMat,
                meta,
                baseScale: 0.86,
                posTree: new THREE.Vector3(),
                posScatter: new THREE.Vector3(
                    rScatter * Math.sin(ph) * Math.cos(th),
                    rScatter * Math.cos(ph) * 0.65 + 1.5,
                    rScatter * Math.sin(ph) * Math.sin(th)
                ),
                spinSpeed: new THREE.Vector3(
                    (Math.random() - 0.5) * 0.55,
                    (Math.random() - 0.5) * 0.75,
                    (Math.random() - 0.5) * 0.35
                ),
            };
            this.photos.push(item);
            this.photoGroups.push(group);
        });

        this.layoutPhotosGoldenAngle();
    }

    addPhotos(extraList) {
        const current = this.photos.map((p) => p.meta);
        // 如果之前只有内置演示卡，用户首次上传真实照片时自动替换为用户的照片
        const onlyDemo = current.length > 0 && current.every((m) => m.isDemo);
        const merged = onlyDemo ? extraList : [...current, ...extraList];
        this.setPhotos(merged);
    }

    layoutPhotosGoldenAngle() {
        const total = this.photos.length;
        if (!total) return;
        const fullH = this.config.visuals.treeHeight;
        const h = fullH * 0.78;
        const stepY = h / total;
        const loops = this.config.visuals.photoLoops || 3.2;

        this.photos.forEach((p, i) => {
            const y = -h / 2 + stepY * i + stepY / 2 - 0.5;
            const normH = (y + fullH / 2) / fullH;
            const r = Math.max(this.config.visuals.treeRadius * (1 - normH), 1.4) + 2.55;
            const angle = normH * Math.PI * 2 * loops + i * GOLDEN_ANGLE;
            p.posTree.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
            p.group.position.copy(p.posTree);
        });
    }

    setMode(newMode, opts = {}) {
        const prev = this.state.mode;
        if (newMode === 'SCATTER') {
            this.state.hasExpandedOnce = true;
            this.state.focusTarget = null;
        } else if (newMode === 'TREE') {
            this.state.focusTarget = null;
            if ((prev === 'SCATTER' || prev === 'HEART') && this.state.hasExpandedOnce && this.callbacks.onReform) {
                this.callbacks.onReform();
            }
        } else if (newMode === 'HEART') {
            this.state.hasExpandedOnce = true;
            this.state.focusTarget = null;
        } else if (newMode === 'FOCUS') {
            if (!this.photos.length) return;
            const idx = typeof opts.index === 'number'
                ? ((opts.index % this.photos.length) + this.photos.length) % this.photos.length
                : (this.state.photoIndex + 1) % this.photos.length;
            this.state.photoIndex = idx;
            this.state.focusTarget = this.photos[idx].group;
            if (this.callbacks.onPhotoFocus) {
                this.callbacks.onPhotoFocus(this.photos[idx].meta, idx, this.photos.length);
            }
        }

        if (newMode !== 'FOCUS' && prev === 'FOCUS' && this.callbacks.onPhotoBlur) {
            this.callbacks.onPhotoBlur();
        }

        this.state.mode = newMode;
        if (this.callbacks.onModeChange) {
            this.callbacks.onModeChange(newMode, prev);
        }
    }

    focusNextPhoto(delta = 1) {
        if (!this.photos.length) return;
        const base = this.state.photoIndex < 0 ? 0 : this.state.photoIndex + delta;
        this.setMode('FOCUS', { index: base });
    }

    bindPointerEvents() {
        const el = this.renderer.domElement;

        el.addEventListener('pointerdown', (e) => {
            if (!this.state.interactionEnabled) return;
            this.state.userDragging = true;
            this.state.dragMoved = false;
            this.state.dragStartX = e.clientX;
            this.state.dragStartY = e.clientY;
        });

        window.addEventListener('pointermove', (e) => {
            if (!this.state.userDragging) return;
            const dx = e.clientX - this.state.dragStartX;
            const dy = e.clientY - this.state.dragStartY;
            if (Math.hypot(dx, dy) > 6) this.state.dragMoved = true;
            this.state.rotation.y += dx * 0.0055;
            this.state.rotation.x = THREE.MathUtils.clamp(this.state.rotation.x + dy * 0.0032, -0.45, 0.45);
            this.state.dragStartX = e.clientX;
            this.state.dragStartY = e.clientY;
        });

        window.addEventListener('pointerup', (e) => {
            if (!this.state.userDragging) return;
            const wasMoved = this.state.dragMoved;
            this.state.userDragging = false;
            if (wasMoved || !this.state.interactionEnabled) return;
            this.handleTap(e.clientX, e.clientY);
        });

        window.addEventListener('resize', () => {
            this.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
            this.camera.updateProjectionMatrix();
            this.fitCamera();
            this.renderer.setSize(window.innerWidth, window.innerHeight);
            this.composer.setSize(window.innerWidth, window.innerHeight);
            this.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.6 : 2);
        });
    }

    handleTap(clientX, clientY) {
        this.pointer.x = (clientX / window.innerWidth) * 2 - 1;
        this.pointer.y = -(clientY / window.innerHeight) * 2 + 1;
        this.raycaster.setFromCamera(this.pointer, this.camera);

        // 优先检测是否点击了某张拍立得照片
        const hits = this.raycaster.intersectObjects(this.photoGroups, true);
        if (hits.length > 0) {
            let obj = hits[0].object;
            while (obj.parent && obj.parent !== this.mainGroup) obj = obj.parent;
            const idx = this.photos.findIndex((p) => p.group === obj);
            if (idx >= 0) {
                if (this.state.mode === 'FOCUS' && this.state.focusTarget === obj) {
                    this.setMode('SCATTER');
                } else {
                    this.setMode('FOCUS', { index: idx });
                }
                return;
            }
        }

        if (this.state.mode === 'TREE') this.setMode('SCATTER');
        else if (this.state.mode === 'SCATTER' || this.state.mode === 'HEART') this.setMode('TREE');
        else if (this.state.mode === 'FOCUS') this.setMode('SCATTER');
    }

    update() {
        const dt = Math.min(this.clock.getDelta(), 0.05);
        const t = this.clock.elapsedTime;

        this.uniforms.uTime.value = t;

        const targetMorph = (this.state.mode === 'SCATTER' || this.state.mode === 'FOCUS') ? 1 : 0;
        const targetHeart = (this.state.mode === 'HEART') ? 1 : 0;
        this.uniforms.uMorph.value += (targetMorph - this.uniforms.uMorph.value) * Math.min(1, 2.0 * dt);
        this.uniforms.uHeart.value += (targetHeart - this.uniforms.uHeart.value) * Math.min(1, 2.4 * dt);

        const k = Math.max(this.uniforms.uMorph.value, this.uniforms.uHeart.value);
        const solid = Math.max(0, 1 - k);
        this.uniforms.uAlpha.value = 1 - 0.08 * this.uniforms.uMorph.value;

        // 双螺旋光带与内光随散开/爱心平滑淡出
        this.ribbonTubeA.material.opacity = 0.24 * solid;
        this.ribbonTubeB.material.opacity = 0.13 * solid;
        this.ribbonDots.material.opacity = 0.62 * solid;
        this.innerGlowA.material.opacity = (0.11 * solid) + (0.09 * this.uniforms.uHeart.value);
        this.innerGlowB.material.opacity = 0.08 * solid;

        this.baubleMats[0].opacity = solid;
        this.baubleMats[1].opacity = solid;
        this.baubleGroup.visible = solid > 0.03;

        // 飘雪
        const spos = this.snowSystem.geometry.attributes.position.array;
        for (let i = 0; i < this.snowCount; i++) {
            spos[i * 3 + 1] += this.snowVel[i * 3 + 1] * dt * 4.2;
            spos[i * 3] += Math.sin(t * 0.45 + i) * 0.015;
            if (spos[i * 3 + 1] < -26) spos[i * 3 + 1] = 44;
        }
        this.snowSystem.geometry.attributes.position.needsUpdate = true;

        // 视角旋转：散开态且检测到手掌时跟随手掌丝滑旋转
        if (!this.state.userDragging) {
            if (this.state.mode === 'SCATTER' && this.state.hand.detected) {
                const tx = this.state.hand.y * Math.PI * 0.22;
                const ty = this.state.hand.x * Math.PI * 0.92;
                this.state.rotation.x += (tx - this.state.rotation.x) * 3.0 * dt;
                this.state.rotation.y += (ty - this.state.rotation.y) * 3.0 * dt;
            } else if (this.state.mode === 'HEART') {
                this.state.rotation.y += (0 - this.state.rotation.y % (Math.PI * 2)) * 1.4 * dt;
                this.state.rotation.x *= 0.94;
            } else if (this.state.mode === 'FOCUS') {
                this.state.rotation.y += 0.05 * dt;
                this.state.rotation.x *= 0.95;
            } else {
                this.state.rotation.y += (this.state.mode === 'TREE' ? 0.22 : 0.09) * dt;
                this.state.rotation.x *= 0.95;
            }
        }
        this.mainGroup.rotation.x = this.state.rotation.x;
        this.mainGroup.rotation.y = this.state.rotation.y;

        // 镜头轻微呼吸
        this.camera.position.x = Math.sin(t * 0.17) * 0.72;
        this.camera.position.y = 2.0 + Math.sin(t * 0.23) * 0.36;

        // 顶星与电影感横向光晕呼吸
        const pulse = 0.82 + 0.18 * Math.sin(t * 1.8);
        this.starRig.star.rotation.y = Math.sin(t * 0.45) * 0.14;
        this.starRig.star.rotation.z = Math.sin(t * 0.5) * 0.04;
        this.starRig.star.material.opacity = Math.min(1, solid * 1.6);
        this.starRig.haloOuter.material.opacity = (0.11 * pulse + 0.06) * solid;
        this.starRig.haloInner.material.opacity = (0.16 * pulse + 0.07) * solid;
        this.starRig.flare.material.opacity = (0.38 * pulse + 0.14) * solid;
        this.starRig.flare.scale.set(17.5 + Math.sin(t * 1.4) * 2.2, 3.2 + Math.sin(t * 1.4) * 0.35, 1);
        this.starRig.haloOuter.scale.set(5.1 + Math.sin(t * 1.6) * 0.5, 5.1 + Math.sin(t * 1.6) * 0.5, 1);
        this.starRig.light.intensity = 280 * solid;
        const starVis = solid > 0.03;
        this.starRig.star.visible = starVis;
        this.starRig.haloOuter.visible = starVis;
        this.starRig.haloInner.visible = starVis;
        this.starRig.flare.visible = starVis;

        // 更新拍立得照片位置与朝向
        const invMat = new THREE.Matrix4().copy(this.mainGroup.matrixWorld).invert();
        const desiredWorldFocus = new THREE.Vector3(
            0,
            this.isMobile ? 2.4 : 1.8,
            this.baseCameraZ - (this.isMobile ? 16 : 15)
        );
        const focusLocalTarget = desiredWorldFocus.applyMatrix4(invMat);

        this.photos.forEach((p) => {
            let target = p.posTree;
            let s = p.baseScale;

            if (this.state.mode === 'FOCUS' && p.group === this.state.focusTarget) {
                target = focusLocalTarget;
                p.group.lookAt(this.camera.position);
                s = this.isMobile ? 3.2 : 4.1;
            } else if (this.state.mode === 'SCATTER' || this.state.mode === 'FOCUS') {
                target = p.posScatter;
                p.group.rotation.y += p.spinSpeed.y * dt;
                s = p.baseScale * 1.35;
            } else if (this.state.mode === 'HEART') {
                target = p.posScatter;
                s = 0.001; // 爱心彩蛋期间隐藏照片干扰，让粒子爱心最纯粹
            } else {
                // 树状态下照片轻微外面向镜头/圆周
                const lookTarget = new THREE.Vector3(p.posTree.x * 2, p.posTree.y, p.posTree.z * 2);
                p.group.lookAt(this.mainGroup.localToWorld(lookTarget.clone()));
            }

            p.group.position.lerp(target, Math.min(1, 3.0 * dt));
            p.group.scale.lerp(new THREE.Vector3(s, s, s), Math.min(1, 4.4 * dt));
        });

        this.composer.render();
    }
}
