/*
 * Demir Kervan kokpiti (M2). Blender'da modellenip Cycles ile pişirilmiş 4 kanallı ışık haritası (kabin lambaları,
 * kırmızı neon, ekranlar, güneş) çalışma anında renklendirilerek toplanır → modlar pişmiş ışığı bozmadan değişir.
 * Yansımalar kokpitin kendisinden alınan küp haritadan (PMREM). Uzay fonu prosedürel. Kapanınca her kaynak serbest kalır.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { Sanitize } from '../hangar/shaders';
import { makeSky, makePlanet, makeRocks, rockMaterial, type RockField } from './sky';
import { Screens, type ScreenData } from './screens';
import { CockpitAudio } from './audio';
import { KMOODS, type KMood } from './moods';

export type Quality = 'high' | 'low';
export interface Hooks { progress(p: number, label: string): void; ready(): void; stats(fps: number, calls: number, tris: number): void; lock(on: boolean): void; seat(s: SeatInfo): void; error(msg: string): void }
export interface SeatInfo { near: '' | 'driver' | 'copilot'; seated: '' | 'driver' | 'copilot' }
interface Manifest { lm: Record<'R' | 'G' | 'B' | 'A', number>; walk: { min: [number, number]; max: [number, number] }; boxes: [number, number, number, number][]; seats: Record<'driver' | 'copilot', { eye: [number, number, number]; stand: [number, number]; center: [number, number] }>; spawn: [number, number, number]; eye: number }

const BASE = import.meta.env.BASE_URL + 'locus/';
const Grade = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: 0.36 }, uGrain: { value: 0.016 }, uCA: { value: 0.0006 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform float uVig; uniform float uGrain; uniform float uCA; varying vec2 vUv;
  float h(vec2 p){ vec2 q = p + floor(uTime * 24.0) * vec2(5.588, 3.111); return fract(52.9829189 * fract(dot(q, vec2(0.06711056, 0.00583715)))); }
  void main(){ vec2 d = vUv - 0.5; float r2 = dot(d, d); vec2 o = d * uCA * (1.0 + r2 * 4.0);
    vec3 c = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b);
    c *= 1.0 - uVig * smoothstep(0.1, 0.75, r2 * 2.2); c += (h(gl_FragCoord.xy) - 0.5) * uGrain; gl_FragColor = vec4(c, 1.0); }`,
};

/** [albedo çarpanı (lineer), metalness, roughness?] */
const MAT_TUNE: Record<string, [number, number, number?]> = {
  wall: [3.2, 0.0], floor: [3.0, 0.15], leather: [3.0, 0.0], leatherdark: [10, 0.0], darkpanel: [3.4, 0.05], hull: [2.6, 0.1],
  accent: [2.2, 0.0], rubber: [2.6, 0.0], brass: [1.6, 0.75], blacksteel: [2.6, 0.35], radiator: [3, 0.3],
  ceramic: [0.4, 0.0], paper: [0.75, 0.0], note: [0.8, 0.0], fabric: [2.2, 0.0], cork: [1.4, 0.0],
};

export class CockpitScene {
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam: THREE.PerspectiveCamera; private clock = new THREE.Clock();
  private composer!: EffectComposer; private bloom!: UnrealBloomPass; private smaa: SMAAPass | null = null; private grade!: ShaderPass;
  private pmrem: THREE.PMREMGenerator; private env: THREE.Texture | null = null; private ktx: KTX2Loader;
  private man!: Manifest; private lm: THREE.Texture[] = []; private G = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()].map((v) => ({ value: v }));
  private lmS = { value: new THREE.Vector4(1, 1, 1, 1) };
  private sky!: THREE.Mesh; private planet!: THREE.Group; private rocks: RockField | null = null; private sunV = { value: new THREE.Vector3() };
  private sunW = new THREE.Vector3(-0.5, 0.5, -0.7).normalize();
  private neon: THREE.MeshBasicMaterial[] = []; private lamps: THREE.MeshBasicMaterial[] = []; private inds: { m: THREE.MeshBasicMaterial; k: number }[] = []; private ext: THREE.MeshBasicMaterial[] = [];
  private gaugeM: THREE.MeshBasicMaterial[] = []; private needles: { o: THREE.Object3D; kind: string; v: number }[] = []; private crystals: { o: THREE.Object3D; ph: number }[] = []; private crystalM: THREE.MeshStandardMaterial[] = [];
  private screens = new Screens(); private screenM: THREE.MeshBasicMaterial[] = []; private scrT = 0; data: ScreenData;
  private audio = new CockpitAudio();
  // controls
  private pos = new THREE.Vector3(); private yaw = 0; private pitch = -0.05; private keys = new Set<string>(); locked = false; lastUnlock = 0; private lockOK = true;
  private drag: { x: number; y: number } | null = null; private downAt: { x: number; y: number; t: number } | null = null; private bob = 0; private stepPh = 0;
  private seated: '' | 'driver' | 'copilot' = ''; private near: '' | 'driver' | 'copilot' = ''; private seatT = 1; private seatFrom = new THREE.Vector3();
  private moodId: KMood = 'park'; private cur = { R: 1, G: 0.5, B: 0.8, A: 1, exp: 1, neon: new THREE.Color(), lamp: new THREE.Color() }; private shake = 0;
  private raf = 0; private dead = false; private paused = false; private ro: ResizeObserver; private fpsN = 0; private fpsT = 0; private t = 0; quality: Quality; private auto: boolean; private dpr = 1; private slow = 0;

  constructor(private host: HTMLElement, private hooks: Hooks, opts: { quality: 'auto' | Quality; data: ScreenData }) {
    this.auto = opts.quality === 'auto'; this.quality = opts.quality === 'low' ? 'low' : 'high'; this.data = opts.data;
    const r = (this.r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false }));
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1; r.info.autoReset = false; r.setClearColor('#000000');
    r.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none'; r.domElement.tabIndex = 0; host.appendChild(r.domElement);
    this.cam = new THREE.PerspectiveCamera(72, 1, 0.03, 6000); this.cam.rotation.order = 'YXZ';
    this.pmrem = new THREE.PMREMGenerator(r);
    this.ktx = new KTX2Loader().setTranscoderPath(BASE + 'basis/').detectSupport(r);
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    this.bind();
    this.load().catch((e) => { console.error(e); if (!this.dead) hooks.error(String((e as Error)?.message ?? e)); });
  }

  // ------------------------------------------------------------------ loading
  private async load() {
    const P = (p: number, l: string) => !this.dead && this.hooks.progress(p, l);
    P(0.02, 'MANİFESTO');
    this.man = await (await fetch(BASE + 'kervan/manifest.json')).json();
    const gl = new GLTFLoader().setKTX2Loader(this.ktx).setMeshoptDecoder(MeshoptDecoder);
    const tl = new THREE.TextureLoader();
    const lmP = Promise.all((['r', 'g', 'b', 'a'] as const).map((k) => tl.loadAsync(BASE + `kervan/lm_${k}.webp`)));
    const dialP = tl.loadAsync(BASE + 'kervan/dial.webp');
    const rocksP = gl.loadAsync(BASE + 'kervan/rocks.glb');
    let lastP = 0;
    const glb = await new Promise<{ scene: THREE.Group }>((res, rej) => gl.load(BASE + 'kervan/cockpit.glb', (g) => res(g as unknown as { scene: THREE.Group }), (e) => { if (e.total) { const p = e.loaded / e.total; if (p - lastP > 0.01) { lastP = p; P(0.05 + p * 0.75, 'GÖVDE · MALZEMELER'); } } }, rej));
    if (this.dead) return;
    P(0.82, 'IŞIK HARİTASI');
    this.lm = await lmP; const dial = await dialP; const rocksG = await rocksP;
    if (this.dead) return;
    for (const t of this.lm) { t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.channel = 1; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; }
    dial.flipY = false; dial.colorSpace = THREE.SRGBColorSpace; dial.anisotropy = 8;
    const L = this.man.lm; this.lmS.value.set(L.R, L.G, L.B, L.A);
    P(0.88, 'SAHNE KURULUYOR');
    this.setupCockpit(glb.scene, dial);
    // space
    this.sky = makeSky(this.sunW); this.scene.add(this.sky);
    this.planet = makePlanet(this.sunW); this.scene.add(this.planet);
    const rockGeos: THREE.BufferGeometry[] = []; let rockBase: THREE.MeshStandardMaterial | null = null;
    rocksG.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { rockGeos.push(m.geometry); rockBase ??= m.material as THREE.MeshStandardMaterial; } });
    if (rockBase && rockGeos.length) { this.rocks = makeRocks(rockGeos, rockMaterial(rockBase, this.sunV)); this.scene.add(this.rocks.group); }
    const s = this.man.spawn; this.pos.set(s[0], s[1], s[2]); this.camBase.copy(this.pos); this.yaw = 0;
    this.applyMood(true);
    this.buildPost(); this.resize();
    P(0.94, 'YANSIMA HARİTASI');
    this.captureEnv();
    P(0.98, 'GÖLGELENDİRİCİLER');
    await this.r.compileAsync(this.scene, this.cam).catch(() => {});
    if (this.dead) return;
    this.screens.draw(this.data);
    this.loop(); this.hooks.ready();
  }

  private lmPatch(m: THREE.MeshStandardMaterial) {
    m.lightMap = this.lm[0]; m.lightMapIntensity = 1;
    const chunk = THREE.ShaderChunk.lights_fragment_maps
      .replace('vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;',
        `vec4 lmq = vec4(lightMapTexel.r, texture2D(lmTexG, vLightMapUv).r, texture2D(lmTexB, vLightMapUv).r, texture2D(lmTexA, vLightMapUv).r);
         lmq = lmq * lmq * lmScale;
         vec3 lightMapIrradiance = (lmq.x * lmG0 + lmq.y * lmG1 + lmq.z * lmG2 + lmq.w * lmG3) * lightMapIntensity;`)
      .replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '');
    m.onBeforeCompile = (sh) => {
      sh.uniforms.lmTexG = { value: this.lm[1] }; sh.uniforms.lmTexB = { value: this.lm[2] }; sh.uniforms.lmTexA = { value: this.lm[3] }; sh.uniforms.lmScale = this.lmS;
      sh.uniforms.lmG0 = this.G[0]; sh.uniforms.lmG1 = this.G[1]; sh.uniforms.lmG2 = this.G[2]; sh.uniforms.lmG3 = this.G[3];
      sh.fragmentShader = 'uniform sampler2D lmTexG, lmTexB, lmTexA; uniform vec4 lmScale; uniform vec3 lmG0, lmG1, lmG2, lmG3;\n' + sh.fragmentShader.replace('#include <lights_fragment_maps>', chunk);
    };
    m.customProgramCacheKey = () => 'kervan-lm4';
  }

  private setupCockpit(root: THREE.Group, dial: THREE.Texture) {
    const aniso = Math.min(8, this.r.capabilities.getMaxAnisotropy());
    const glassM = new THREE.MeshStandardMaterial({ color: '#cfe0e6', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.07, depthWrite: false, envMapIntensity: 1.4 });
    const mirrorM = new THREE.MeshStandardMaterial({ color: '#d8dde0', roughness: 0.03, metalness: 1, envMapIntensity: 1.3 });
    const brassM = new THREE.MeshStandardMaterial({ color: '#b48a4c', roughness: 0.3, metalness: 1 });
    const done = new Set<THREE.Material>();
    const nameOf = (o: THREE.Object3D) => (o.name.match(/^[A-Z]+_/) ? o.name : o.parent?.name ?? '');
    root.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const nm = nameOf(m); const ud = { ...(m.parent?.userData ?? {}), ...m.userData };
      if (nm.startsWith('KERVAN_STATIC') || nm === '') {
        const mats = (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[];
        for (const mt of mats) {
          if (done.has(mt)) continue; done.add(mt);
          for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap'] as const) if (mt[k]) mt[k]!.anisotropy = aniso;
          if (mt.name === 'chrome') { mt.roughness = 0.12; mt.envMapIntensity = 1.2; }
          if (mt.name === 'radiator') mt.envMapIntensity = 0.3;
          // Lightmap yalnız diffüz taşır: tekstür albedoları koyu kaldığı için çarpan + metalik sınır
          const T = MAT_TUNE[mt.name]; if (T) { mt.color.multiplyScalar(T[0]); mt.metalness = T[1]; if (T[2] !== undefined) mt.roughness = T[2]; }
          this.lmPatch(mt);
        }
        m.matrixAutoUpdate = false; m.updateMatrix();
      } else if (nm.startsWith('GLASS_')) { m.material = glassM; m.renderOrder = 5; }
      else if (nm.startsWith('MIRROR_')) m.material = mirrorM;
      else if (nm.startsWith('NEON_')) { const b = new THREE.MeshBasicMaterial({ color: '#ff2a1a' }); this.neon.push(b); m.material = b; }
      else if (nm.startsWith('LAMP_')) { const b = new THREE.MeshBasicMaterial({ color: '#ffd9a8' }); this.lamps.push(b); m.material = b; }
      else if (nm.startsWith('SCREEN_')) { const i = Number(ud.idx ?? nm.split('_')[1]) || 0; const b = new THREE.MeshBasicMaterial({ map: this.screens.tex[i] ?? null, color: '#ffffff' }); this.screenM[i] = b; m.material = b; }
      else if (nm.startsWith('GAUGE_')) { const b = new THREE.MeshBasicMaterial({ map: dial, color: '#fff2dc' }); this.gaugeM.push(b); m.material = b; }
      else if (nm.startsWith('NEEDLE_')) { m.material = new THREE.MeshBasicMaterial({ color: '#ff5a2a' }); this.needles.push({ o: m.parent?.name?.startsWith('NEEDLE_') ? m.parent : m, kind: String(ud.kind ?? ''), v: 0 }); }
      else if (nm.startsWith('IND_')) { const b = new THREE.MeshBasicMaterial({ color: '#ffb347' }); this.inds.push({ m: b, k: this.inds.length }); m.material = b; }
      else if (nm.startsWith('PORT_')) m.material = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb070').multiplyScalar(0.5) });
      else if (nm.startsWith('HEAD_')) { const b = new THREE.MeshBasicMaterial({ color: new THREE.Color('#f4f8ff').multiplyScalar(2.2) }); m.material = b; }
      else if (nm.startsWith('TURN_') || nm.startsWith('MARKER_')) { const b = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffa030').multiplyScalar(1.8) }); this.ext.push(b); m.material = b; }
      else if (nm.startsWith('CRYSTAL_')) { const c = new THREE.MeshStandardMaterial({ color: '#9fe8e0', emissive: '#3fb8ad', emissiveIntensity: 0.6, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.86, flatShading: true, envMapIntensity: 2 }); this.crystalM.push(c); m.material = c; }
      else if (nm.startsWith('CRYSCH_')) m.material = brassM;
    });
    root.traverse((o) => { if (o.name.startsWith('CRYSTAL_') || o.name.startsWith('CRYSCH_')) this.crystals.push({ o, ph: (Number(o.userData.idx) || 0) * 1.7 }); });
    // NEEDLE: the node itself carries the pivot (origin at gauge centre)
    this.needles = []; root.traverse((o) => { if (o.name.startsWith('NEEDLE_') && !(o.parent && o.parent.name.startsWith('NEEDLE_'))) this.needles.push({ o, kind: String(o.userData.kind ?? ''), v: 0 }); });
    this.scene.add(root);
  }

  private captureEnv() {
    const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
    const cc = new THREE.CubeCamera(0.05, 3000, rt); const s = this.man.seats.driver.eye; cc.position.set(0, s[1], (this.man.spawn[2] + s[2]) / 2);
    this.scene.add(cc); this.sky.visible = true; cc.update(this.r, this.scene); this.scene.remove(cc);
    this.env?.dispose(); this.env = this.pmrem.fromCubemap(rt.texture).texture; rt.dispose();
    this.scene.environment = this.env; this.scene.environmentIntensity = 1;
  }

  private buildPost() {
    const r = this.r; const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.composer?.dispose();
    const c = (this.composer = new EffectComposer(r)); c.addPass(new RenderPass(this.scene, this.cam)); c.addPass(new ShaderPass(Sanitize));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.55, 0.55, 0.92); c.addPass(this.bloom);
    c.addPass(new OutputPass());
    this.grade = new ShaderPass(Grade); c.addPass(this.grade);
    if (this.quality === 'high') { this.smaa = new SMAAPass(); c.addPass(this.smaa); } else this.smaa = null;
  }

  // ------------------------------------------------------------------ moods
  setMood(m: KMood) { this.moodId = m; this.audio.setMood(m); this.data.mood = m; this.data.moodLabel = KMOODS[m].label; this.screens.draw(this.data); }
  private applyMood(snap = false, dt = 0) {
    const d = KMOODS[this.moodId]; const k = snap ? 1 : 1 - Math.exp(-dt * 2.2); const c = this.cur;
    let neonI = d.neon;
    if (this.moodId === 'alarm') neonI *= 0.55 + 0.45 * Math.max(0, Math.sin(this.t * 3.6));
    c.R += (d.lamps - c.R) * k; c.G += (neonI - c.G) * (this.moodId === 'alarm' ? 1 : k); c.B += (d.screens - c.B) * k; c.A += (d.sun - c.A) * k; c.exp += (d.exposure - c.exp) * k;
    c.neon.lerp(new THREE.Color(d.neonColor), k); c.lamp.lerp(new THREE.Color(d.lampColor), k);
    const PI = Math.PI;
    this.G[0].value.set(c.lamp.r, c.lamp.g, c.lamp.b).multiplyScalar(c.R * 2.2 * PI);
    this.G[1].value.set(c.neon.r, c.neon.g, c.neon.b).multiplyScalar(c.G * 1.6 * PI);
    this.G[2].value.set(0.55, 0.92, 0.82).multiplyScalar(c.B * 0.9 * PI);
    if (this.moodId === 'alarm') this.G[2].value.set(1, 0.4, 0.33).multiplyScalar(c.B * 0.9 * PI);
    this.G[3].value.set(1.0, 0.95, 0.88).multiplyScalar(c.A * 1.5 * PI);
    this.r.toneMappingExposure = c.exp;
    const nc = c.neon.clone().multiplyScalar(0.6 + c.G * 2.2); this.neon.forEach((m) => m.color.copy(nc));
    const lc = c.lamp.clone().multiplyScalar(0.25 + c.R * 1.6); this.lamps.forEach((m) => m.color.copy(lc));
    const sc = 0.55 + c.B * 0.7; this.screenM.forEach((m, i) => m?.color.setScalar(i === 4 ? Math.min(0.62, sc * 0.55) : Math.min(1, sc))); this.gaugeM.forEach((m) => m.color.setRGB(1.0 * sc, 0.92 * sc, 0.8 * sc));
  }

  // ------------------------------------------------------------------ input
  private bind() {
    const el = this.r.domElement;
    addEventListener('keydown', this.onKey); addEventListener('keyup', this.onKey); el.addEventListener('pointerdown', this.onDown); addEventListener('pointerup', this.onUp); addEventListener('pointermove', this.onMove);
    document.addEventListener('pointerlockchange', this.onLock); document.addEventListener('visibilitychange', this.onVis); addEventListener('blur', this.onBlur);
  }
  private onBlur = () => this.keys.clear();
  private onVis = () => { this.paused = document.hidden; if (!this.paused) this.clock.getDelta(); };
  private onLock = () => { const was = this.locked; this.locked = document.pointerLockElement === this.r.domElement; if (was && !this.locked) this.lastUnlock = performance.now(); this.hooks.lock(this.locked); };
  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (e.type === 'keyup') { this.keys.delete(e.code); return; }
    this.keys.add(e.code);
    if (e.code === 'KeyF' && !e.repeat) this.toggleSeat();
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  };
  private onMove = (e: PointerEvent) => {
    if (this.locked) this.look(e.movementX, e.movementY, 0.0022);
    else if (this.drag) { this.look(e.clientX - this.drag.x, e.clientY - this.drag.y, 0.0042); this.drag = { x: e.clientX, y: e.clientY }; }
  };
  private look(dx: number, dy: number, s: number) {
    if (Math.abs(dx) > 300 || Math.abs(dy) > 300) return;
    this.yaw -= dx * s; this.pitch = Math.max(-1.4, Math.min(1.35, this.pitch - dy * s));
    if (this.seated) this.yaw = Math.max(-1.9, Math.min(1.9, this.yaw));
  }
  private onDown = (e: PointerEvent) => { if (e.button !== 0 || this.locked) return; this.drag = { x: e.clientX, y: e.clientY }; this.downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; };
  private onUp = (e: PointerEvent) => { const d = this.downAt; this.drag = null; this.downAt = null; if (!d || this.locked) return; if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5 && performance.now() - d.t < 350) this.requestLock(); };
  requestLock() { if (!this.lockOK) return; const el = this.r.domElement as unknown as { requestPointerLock(o?: unknown): Promise<void> | void }; try { const p = el.requestPointerLock({ unadjustedMovement: true }); if (p && 'catch' in p) p.catch(() => { try { const q = el.requestPointerLock(); if (q && 'catch' in q) q.catch(() => (this.lockOK = false)); } catch { this.lockOK = false; } }); } catch { this.lockOK = false; } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }

  toggleSeat() {
    this.seatFrom.copy(this.camBase);
    if (this.seated) { const st = this.man.seats[this.seated].stand; this.pos.set(st[0], this.man.eye, st[1]); this.seated = ''; this.seatT = 0; this.audio.seat(false); }
    else if (this.near) { this.seated = this.near; this.seatT = 0; this.yaw = 0; this.pitch = -0.12; this.audio.seat(true); }
    this.hooks.seat({ near: this.near, seated: this.seated });
  }
  private camBase = new THREE.Vector3();

  // ------------------------------------------------------------------ simulation
  private collide(p: THREE.Vector3) {
    const R = 0.24, w = this.man.walk;
    p.x = Math.max(w.min[0] + R, Math.min(w.max[0] - R, p.x)); p.z = Math.max(w.min[1] + R, Math.min(w.max[1] - R, p.z));
    for (const [x0, z0, x1, z1] of this.man.boxes) {
      const cx = Math.max(x0, Math.min(x1, p.x)), cz = Math.max(z0, Math.min(z1, p.z)); const dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
      if (d2 < R * R) {
        if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = cx + (dx / d) * R; p.z = cz + (dz / d) * R; }
        else { const l = p.x - x0, rr = x1 - p.x, f = p.z - z0, b = z1 - p.z; const m = Math.min(l, rr, f, b); if (m === l) p.x = x0 - R; else if (m === rr) p.x = x1 + R; else if (m === f) p.z = z0 - R; else p.z = z1 + R; }
      }
    }
  }
  private step(dt: number) {
    const k = this.keys; const run = k.has('ShiftLeft') || k.has('ShiftRight');
    let near: '' | 'driver' | 'copilot' = '';
    const target = new THREE.Vector3();
    if (this.seated) { const e = this.man.seats[this.seated].eye; target.set(e[0], e[1], e[2]); this.bob *= 0.9; }
    else {
      const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      const sd = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
      const sp = run ? 2.6 : 1.45; const fw = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); const rt = new THREE.Vector3(-fw.z, 0, fw.x);
      const mv = fw.multiplyScalar(f).add(rt.multiplyScalar(sd)); const moving = mv.lengthSq() > 0 && this.seatT >= 1;
      if (moving) { mv.normalize().multiplyScalar(sp * dt); this.pos.add(mv); this.collide(this.pos); this.stepPh += dt * (run ? 9.5 : 6.8); if (this.stepPh > Math.PI) { this.stepPh -= Math.PI; this.audio.step(run); } }
      this.bob += ((moving ? 1 : 0) - this.bob) * Math.min(1, dt * 8);
      if (this.pos.y === 0 || Math.abs(this.pos.y - this.man.eye) > 0.6) this.pos.y = this.man.eye;
      target.copy(this.pos);
      for (const id of ['driver', 'copilot'] as const) { const c = this.man.seats[id].center; if (Math.hypot(this.pos.x - c[0], this.pos.z - c[1]) < 1.05) near = id; }
    }
    if (this.seatT < 1) { this.seatT = Math.min(1, this.seatT + dt * 2.2); const s = this.seatT * this.seatT * (3 - 2 * this.seatT); this.camBase.copy(this.seatFrom).lerp(target, s); }
    else this.camBase.copy(target);
    if (near !== this.near) { this.near = near; this.hooks.seat({ near, seated: this.seated }); }
    const bobY = Math.sin(this.stepPh * 2) * 0.018 * this.bob, bobX = Math.cos(this.stepPh) * 0.012 * this.bob;
    this.cam.position.copy(this.camBase); this.cam.position.y += bobY; this.cam.position.x += bobX * Math.cos(this.yaw); this.cam.position.z -= bobX * Math.sin(this.yaw);
    if (this.moodId === 'launch') this.shake = Math.min(1, this.shake + dt * 0.3); else this.shake = Math.max(0, this.shake - dt);
    const sh = this.shake * 0.0025; this.cam.rotation.set(this.pitch + (Math.random() - 0.5) * sh, this.yaw + (Math.random() - 0.5) * sh, 0);
  }
  private animate(dt: number) {
    const t = this.t; const d = KMOODS[this.moodId];
    // gauges
    const tgt: Record<string, number> = { speed: this.moodId === 'launch' ? 0.06 : 0, rpm: d.rpm, skarnit: this.data.skarnit / Math.max(1, this.data.skarnitMax), temp: d.temp, press: 0.55, volt: 0.62 };
    for (const n of this.needles) {
      const g = (tgt[n.kind] ?? 0.3) + (n.kind === 'rpm' ? Math.sin(t * 7) * 0.01 + (Math.random() - 0.5) * 0.008 : Math.sin(t * 0.7 + n.kind.length) * 0.004);
      n.v += (g - n.v) * Math.min(1, dt * 2.5); n.o.rotation.z = -(n.v * 270 - 135) * (Math.PI / 180);
    }
    // indicators
    this.inds.forEach(({ m, k }) => {
      const on = this.moodId === 'alarm' ? (Math.sin(t * 6 + k) > 0 ? 1 : 0.08) : (Math.sin(t * (0.6 + (k % 5) * 0.37) + k * 2.1) > -0.2 ? 1 : 0.12);
      const col = this.moodId === 'alarm' ? [1, 0.12, 0.08] : k % 4 === 0 ? [0.3, 1, 0.55] : k % 3 === 0 ? [1, 0.2, 0.12] : [1, 0.62, 0.2];
      m.color.setRGB(col[0] * on * 2.2, col[1] * on * 2.2, col[2] * on * 2.2);
    });
    const ex = this.moodId === 'alarm' ? (Math.sin(t * 5) > 0 ? 2.4 : 0.15) : 1.6 + Math.sin(t * 1.3) * 0.05; this.ext.forEach((m) => m.color.setRGB(1 * ex, 0.6 * ex, 0.18 * ex));
    // crystals sway (pendulum, slightly faster in launch)
    const amp = this.moodId === 'launch' ? 0.05 : 0.018;
    for (const c of this.crystals) { c.o.rotation.x = Math.sin(t * 1.1 + c.ph) * amp; c.o.rotation.z = Math.sin(t * 0.83 + c.ph * 1.3) * amp * 0.8; c.o.rotation.y = t * 0.1 + c.ph; }
    const glow = this.moodId === 'alarm' ? 0.3 : 0.5 + Math.sin(t * 0.9) * 0.15; this.crystalM.forEach((m) => (m.emissiveIntensity = glow));
    this.rocks?.update(dt);
    this.sunV.value.copy(this.sunW).transformDirection(this.cam.matrixWorldInverse);
    // screens
    this.scrT -= dt; if (this.scrT <= 0) { this.scrT = 0.5; this.data.t = t; this.screens.draw(this.data); }
    this.audio.tick(dt);
  }

  private loop = () => {
    if (this.dead) return; this.raf = requestAnimationFrame(this.loop); if (this.paused) return;
    const dt = Math.min(0.1, this.clock.getDelta()); this.t += dt;
    this.step(dt); this.cam.updateMatrixWorld(); this.animate(dt); this.applyMood(false, dt);
    this.grade.uniforms.uTime.value = this.t;
    this.r.info.reset(); this.composer.render();
    this.fpsN++; this.fpsT += dt;
    if (this.fpsT > 0.5) {
      const fps = Math.round(this.fpsN / this.fpsT); this.hooks.stats(fps, this.r.info.render.calls, this.r.info.render.triangles); this.fpsN = 0; this.fpsT = 0;
      if (this.auto) { if (fps < 42) this.slow++; else this.slow = Math.max(0, this.slow - 1); if (this.slow > 4 && this.dpr > 1) { this.slow = 0; this.dpr = Math.max(1, this.dpr - 0.25); this.resize(); } }
    }
  };

  private resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    if (!this.dpr || this.dpr === 1 && !this.composer) this.dpr = this.quality === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    this.r.setPixelRatio(this.dpr); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    if (this.composer) { this.composer.setPixelRatio(this.dpr); this.composer.setSize(w, h); this.bloom.resolution.set(w, h); }
  }
  setQuality(q: 'auto' | Quality) {
    this.auto = q === 'auto'; this.quality = q === 'low' ? 'low' : 'high'; this.dpr = this.quality === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    if (this.composer) { this.buildPost(); this.resize(); }
  }
  setData(d: Partial<ScreenData>) { Object.assign(this.data, d); }
  pauseExt(on: boolean) { this.paused = on; this.audio.pause(on); if (!on) this.clock.getDelta(); }
  /** QC yardımcı (yalnız ?qc ile açılır): kamerayı belirli bir noktaya koy. */
  qcPose(x: number, y: number, z: number, yaw: number, pitch: number) { this.seated = ''; this.seatT = 1; this.pos.set(x, y, z); this.camBase.set(x, y, z); this.yaw = yaw; this.pitch = pitch; }
  get qcState() { return { x: this.pos.x, y: this.pos.y, z: this.pos.z, seated: this.seated, near: this.near, calls: this.r.info.render.calls, tris: this.r.info.render.triangles }; }
  get seatState(): SeatInfo { return { near: this.near, seated: this.seated }; }

  dispose() {
    this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.unlock();
    removeEventListener('keydown', this.onKey); removeEventListener('keyup', this.onKey); this.r.domElement.removeEventListener('pointerdown', this.onDown); removeEventListener('pointerup', this.onUp); removeEventListener('pointermove', this.onMove);
    document.removeEventListener('pointerlockchange', this.onLock); document.removeEventListener('visibilitychange', this.onVis); removeEventListener('blur', this.onBlur);
    this.audio.dispose(); this.rocks?.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose();
      const mats = (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) as THREE.Material[];
      for (const mat of mats) { for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose(); const u = (mat as THREE.ShaderMaterial).uniforms; if (u) for (const x of Object.values(u)) if (x.value instanceof THREE.Texture) x.value.dispose(); mat.dispose(); }
    });
    this.lm.forEach((t) => t.dispose()); this.screens.dispose(); this.env?.dispose(); this.pmrem.dispose(); this.ktx.dispose();
    this.composer?.passes.forEach((p) => p.dispose?.()); this.composer?.dispose();
    this.r.renderLists.dispose(); this.r.dispose(); this.r.forceContextLoss(); this.r.domElement.remove();
  }
}
