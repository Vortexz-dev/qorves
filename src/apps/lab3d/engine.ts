/*
 * Lab3D motoru: Hangar Bay 07 + Demir Kervan. Fizik tabanlı ışık (PBR + PMREM ortam), ACES ton eşleme, Unreal bloom,
 * gerçek düzlem yansıma (Yüksek), yumuşak gölge, birinci şahıs yürüyüş (WASD + fare kilidi / sürükle) ve yörünge kamerası.
 * Kapanınca her GPU kaynağı serbest bırakılır (dispose + context kaybı) — sızıntı yok.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { hullTex, deckTex, glowTex, type PBR } from './tex';
import { buildHangar, HW, ZF, ZB, type Hangar } from './hangar';
import { buildKervan, type Kervan, type KervanOpts } from './kervan';
import { holoMat, dustMat, Sanitize } from './shaders';
import { MOODS, type Mood, type MoodDef } from './moods';
import { HangarAudio } from './audio';

export type Quality = 'high' | 'mid';
export type CamMode = 'walk' | 'orbit';
export type HotId = 'ramp' | 'engine' | 'cargo' | 'viewport' | 'comms';
export interface HotView { id: HotId; x: number; y: number; d: number; on: boolean }
export interface Hooks { stats(fps: number, calls: number, tris: number): void; hot(list: HotView[], focus: HotId | null): void; lock(on: boolean): void; open(id: HotId): void; ready(): void }

const Grade = { // vinyet + ince film greni + kenarlarda hafif renk kayması (görüntü uzayında)
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: 0.32 }, uGrain: { value: 0.035 }, uCA: { value: 0.0016 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform float uVig; uniform float uGrain; uniform float uCA; varying vec2 vUv;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 7.0) * 43758.5453); }
  void main(){ vec2 d = vUv - 0.5; float r2 = dot(d, d); vec2 o = d * uCA * (1.0 + r2 * 4.0);
    vec3 c = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b);
    c *= 1.0 - uVig * smoothstep(0.1, 0.75, r2 * 2.2); c += (h(vUv * 900.0) - 0.5) * uGrain; gl_FragColor = vec4(c, 1.0); }`,
};

export class HangarScene {
  private renderer: THREE.WebGLRenderer; private scene = new THREE.Scene(); private camera: THREE.PerspectiveCamera; private clock = new THREE.Clock();
  private composer!: EffectComposer; private bloom!: UnrealBloomPass; private grade!: ShaderPass; private pmrem: THREE.PMREMGenerator; private envTex: THREE.Texture;
  private hangar: Hangar; private kervan!: Kervan; private holo: THREE.Group | null = null; private holoMats: THREE.ShaderMaterial[] = []; private reflector: Reflector | null = null;
  private dust: THREE.Points; private dustMat: THREE.ShaderMaterial; private glowT: THREE.Texture; private hullT!: PBR; private deckT!: PBR & { alphaMap: THREE.Texture }; private scrT = 0;
  private key: THREE.SpotLight; private fills: THREE.SpotLight[] = []; private alarms: THREE.SpotLight[] = []; private rim: THREE.DirectionalLight; private hemi: THREE.HemisphereLight;
  private ro: ResizeObserver; private raf = 0; private paused = false; private dead = false; private audio: HangarAudio;
  // kamera
  mode: CamMode = 'walk'; private orbit: OrbitControls | null = null; private pos = new THREE.Vector3(17, 0, 26); private vel = new THREE.Vector3(); private yaw = 0.62; private pitch = -0.04; private bob = 0; private stepN = 0;
  private keys = new Set<string>(); locked = false; lastUnlock = 0; private drag: { x: number; y: number } | null = null; private lockOK = true; auto = false;
  private colliders: THREE.Box3[] = []; private hot: { id: HotId; p: THREE.Vector3 }[] = []; private focus: HotId | null = null; private hotT = 0;
  // mod
  private moodId: Mood = 'normal'; private cur: Record<string, number | THREE.Color>; private tgt: MoodDef = MOODS.normal;
  private fpsN = 0; private fpsT = 0; private t = 0; private craneDir = 1; quality: Quality;
  private trSig = '';

  constructor(private host: HTMLElement, private hooks: Hooks, opts: { quality: Quality; ship: KervanOpts }) {
    this.quality = opts.quality;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false }));
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1;
    r.info.autoReset = false; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.setClearColor('#000000');
    r.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none'; r.domElement.tabIndex = 0; host.appendChild(r.domElement);
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.08, 6000); this.camera.rotation.order = 'YXZ';
    this.pmrem = new THREE.PMREMGenerator(r); const room = new RoomEnvironment(); this.envTex = this.pmrem.fromScene(room, 0.04).texture; room.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); if (m.material) (m.material as THREE.Material).dispose(); });
    this.scene.environment = this.envTex; this.scene.environmentIntensity = 0.34; this.scene.fog = new THREE.FogExp2('#0a0f16', 0.0085);
    this.glowT = glowTex(); this.hullT = hullTex(7, opts.quality === 'high' ? 1024 : 512); this.deckT = deckTex(3, opts.quality === 'high' ? 1024 : 512);
    const aniso = Math.min(8, r.capabilities.getMaxAnisotropy()); for (const t of [this.deckT.map, this.deckT.roughnessMap, this.deckT.normalMap]) t.anisotropy = aniso;
    this.hangar = buildHangar(this.hullT, this.deckT, this.glowT); this.scene.add(this.hangar.group);
    for (const m of [this.hangar.deckMat]) for (const k of ['map', 'roughnessMap', 'normalMap'] as const) if (m[k]) m[k]!.anisotropy = aniso;
    this.setShip(opts.ship);
    // ışıklar (sayısı sabit; mod değişimi yalnız renk/şiddet → shader yeniden derlenmez)
    this.hemi = new THREE.HemisphereLight('#2a3646', '#0b0c0e', 0.5); this.scene.add(this.hemi);
    this.key = new THREE.SpotLight('#e2ecff', 2600, 70, 0.62, 0.65, 2); this.key.position.set(2, 27, 2); this.key.target.position.set(0, 0, 3); this.key.castShadow = true;
    this.key.shadow.bias = -0.0003; this.key.shadow.normalBias = 0.04; this.key.shadow.camera.near = 6; this.key.shadow.camera.far = 50; this.scene.add(this.key, this.key.target);
    for (const s of [-1, 1]) { const f = new THREE.SpotLight('#9fc4ff', 380, 60, 0.6, 0.9, 2); f.position.set(s * 24, 13, s * 6); f.target.position.set(0, 3, 0); this.scene.add(f, f.target); this.fills.push(f); }
    for (const s of [-1, 1]) { const a = new THREE.SpotLight('#ff2020', 0, 55, 0.35, 0.5, 1.6); a.position.set(s * (HW - 1), 11.5, -10); a.target.position.set(0, 0, -10); this.scene.add(a, a.target); this.alarms.push(a); }
    this.rim = new THREE.DirectionalLight('#8fb4ff', 1.4); this.rim.position.set(-20, 115, ZF - 40); // yüksek açı: parlak güvertede göz hizasında 'güneş parlaması' oluşmasın this.rim.target.position.set(0, 2, 0); this.scene.add(this.rim, this.rim.target);
    // toz
    const N = 2600, pos = new Float32Array(N * 3), rnd = new Float32Array(N); for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * (HW * 2 - 4); pos[i * 3 + 1] = 0.4 + Math.random() * 22; pos[i * 3 + 2] = ZF + 4 + Math.random() * (ZB - ZF - 6); rnd[i] = Math.random(); }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); dg.setAttribute('aR', new THREE.BufferAttribute(rnd, 1));
    this.dustMat = dustMat(); this.dust = new THREE.Points(dg, this.dustMat); this.dust.frustumCulled = false; this.dust.renderOrder = 4; this.scene.add(this.dust);
    this.hot = [{ id: 'ramp', p: this.kervan.anchors.ramp }, { id: 'engine', p: this.kervan.anchors.engine }, { id: 'cargo', p: this.hangar.anchors.cargo }, { id: 'viewport', p: this.hangar.anchors.viewport }, { id: 'comms', p: this.hangar.anchors.comms }];
    this.cur = this.snap(MOODS.normal);
    this.audio = new HangarAudio();
    this.applyQuality(true);
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host); this.resize();
    this.bind();
    r.compileAsync(this.scene, this.camera).catch(() => {}).finally(() => { if (this.dead) return; this.loop(); this.hooks.ready(); });
  }

  // ---------- gemi (canlı kayıttan dorse imzası değişince yeniden kurulur) ----------
  setShip(o: KervanOpts) {
    const sig = JSON.stringify(o.trailers); if (sig === this.trSig && this.kervan) return; this.trSig = sig;
    if (this.kervan) { this.scene.remove(this.kervan.group); disposeTree(this.kervan.group); }
    if (this.holo) { this.scene.remove(this.holo); disposeTree(this.holo, true); this.holo = null; this.holoMats = []; }
    this.kervan = buildKervan(this.hullT, o, this.glowT);
    const n = Math.min(2, o.trailers.length); this.kervan.group.position.z = n === 2 ? -12 : n === 1 ? -4 : 0;
    this.scene.add(this.kervan.group); this.kervan.group.updateMatrixWorld(true);
    this.colliders = [...this.hangar.colliders, ...this.kervan.colliders.map((b) => b.clone().translate(this.kervan.group.position))];
    for (const k of ['ramp', 'engine'] as const) this.kervan.anchors[k].add(this.kervan.group.position);
    if (this.hot.length) { this.hot[0].p = this.kervan.anchors.ramp; this.hot[1].p = this.kervan.anchors.engine; }
    this.buildHolo();
    if (this.cur) this.applyMood(0, true);
  }
  private buildHolo() {
    const h = new THREE.Group(), cy = holoMat('#33e6ff'), am = holoMat('#ffb347'); cy.uniforms.uI.value = 0.6; am.uniforms.uI.value = 0.4; this.holoMats = [cy, am];
    this.kervan.group.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || (m.material as THREE.Material).transparent) return; const c = new THREE.Mesh(m.geometry, (m.material as THREE.MeshBasicMaterial).isMeshBasicMaterial ? am : cy); m.updateWorldMatrix(true, false); c.applyMatrix4(m.matrixWorld.clone().premultiply(new THREE.Matrix4().makeTranslation(-this.kervan.group.position.x, -this.kervan.group.position.y, -this.kervan.group.position.z))); h.add(c); });
    const bb = new THREE.Box3().setFromObject(h), sz = bb.getSize(new THREE.Vector3()), ctr = bb.getCenter(new THREE.Vector3()), s = 4.6 / Math.max(sz.z, 20); h.scale.setScalar(s); h.position.set(-ctr.x * s, -bb.min.y * s, -ctr.z * s); const pivot = new THREE.Group(); pivot.add(h);
    pivot.position.set(this.hangar.projector.x, 2.0, this.hangar.projector.z); pivot.userData.inner = h; this.holo = pivot; this.scene.add(pivot);
  }

  // ---------- giriş ----------
  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    const k = e.code; if (e.type === 'keyup') { this.keys.delete(k); return; }
    this.keys.add(k); if (k === 'KeyE' && this.focus) { this.hooks.open(this.focus); this.audio.ui(); }
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k) && this.mode === 'walk') e.preventDefault();
  };
  private onMove = (e: PointerEvent | MouseEvent) => {
    if (this.mode !== 'walk') return;
    if (this.locked) this.look(e.movementX, e.movementY, 0.0022);
    else if (this.drag) { this.look(e.clientX - this.drag.x, e.clientY - this.drag.y, 0.0042); this.drag = { x: e.clientX, y: e.clientY }; }
  };
  private look(dx: number, dy: number, s: number) { if (Math.abs(dx) > 300 || Math.abs(dy) > 300) return; this.yaw -= dx * s; this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch - dy * s)); }
  private onDown = (e: PointerEvent) => {
    if (this.mode !== 'walk' || e.button !== 0) return;
    if (this.locked) { if (this.focus) { this.hooks.open(this.focus); this.audio.ui(); } return; }
    this.drag = { x: e.clientX, y: e.clientY }; this.downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
  };
  private downAt: { x: number; y: number; t: number } | null = null;
  private onUp = (e: PointerEvent) => {
    const d = this.downAt; this.drag = null; this.downAt = null; if (this.mode !== 'walk' || !d || this.locked) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5 && performance.now() - d.t < 350) this.requestLock(); // tıklama → fare kilidi; sürükleme → serbest bakış
  };
  requestLock() { if (!this.lockOK) return; const el = this.renderer.domElement as unknown as { requestPointerLock(o?: unknown): Promise<void> | void }; try { const p = el.requestPointerLock({ unadjustedMovement: true }); if (p && 'catch' in p) p.catch(() => { try { const q = el.requestPointerLock(); if (q && 'catch' in q) q.catch(() => (this.lockOK = false)); } catch { this.lockOK = false; } }); } catch { this.lockOK = false; } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  private onLock = () => { const on = document.pointerLockElement === this.renderer.domElement; if (!on && this.locked) this.lastUnlock = performance.now(); this.locked = on; this.keys.clear(); this.hooks.lock(on); };
  private onBlur = () => this.keys.clear();
  private ext = false;
  private onVis = () => this.setPaused(document.hidden || this.ext);
  /** Dış duraklatma (küçültülünce). */
  pauseExt(p: boolean) { this.ext = p; this.setPaused(p || document.hidden); }
  private bind() {
    addEventListener('keydown', this.onKey); addEventListener('keyup', this.onKey); addEventListener('blur', this.onBlur);
    const c = this.renderer.domElement; c.addEventListener('pointerdown', this.onDown); addEventListener('pointerup', this.onUp); addEventListener('pointermove', this.onMove);    document.addEventListener('pointerlockchange', this.onLock); document.addEventListener('visibilitychange', this.onVis);
  }

  setMode(m: CamMode) {
    if (m === this.mode) return; this.mode = m; this.keys.clear();
    if (m === 'orbit') {
      this.unlock(); const o = (this.orbit = new OrbitControls(this.camera, this.renderer.domElement)); o.enableDamping = true; o.dampingFactor = 0.06; o.minDistance = 9; o.maxDistance = 70; o.maxPolarAngle = 1.5; o.target.set(0, 3.4, this.kervan.group.position.z + this.kervan.length / 2 - 6);
      o.autoRotate = this.auto; o.autoRotateSpeed = 0.45; if (this.camera.position.distanceTo(o.target) > 60 || this.camera.position.y < 2) this.camera.position.set(26, 11, 30); o.update();
    } else { this.orbit?.dispose(); this.orbit = null; }
  }
  setAuto(on: boolean) { this.auto = on; if (this.orbit) this.orbit.autoRotate = on; }
  setMood(m: Mood) { this.moodId = m; this.tgt = MOODS[m]; this.audio.ui(); }
  private setPaused(p: boolean) { if (p === this.paused) return; this.paused = p; this.audio.pause(p); if (!p) this.clock.getDelta(); }
  setQuality(q: Quality) { if (q === this.quality) return; this.quality = q; this.applyQuality(false); }

  private applyQuality(first: boolean) {
    const hi = this.quality === 'high', r = this.renderer;
    r.setPixelRatio(Math.min(devicePixelRatio || 1, hi ? 1.5 : 1));
    const sz = hi ? 2048 : 1024; if (this.key.shadow.mapSize.x !== sz || first) { this.key.shadow.mapSize.set(sz, sz); this.key.shadow.map?.dispose(); (this.key.shadow as unknown as { map: null }).map = null; }
    r.shadowMap.type = hi ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    const dm = this.hangar.deckMat;
    if (hi) {
      if (!this.reflector) { const w = this.host.clientWidth || 1280, h = this.host.clientHeight || 720; this.reflector = new Reflector(new THREE.PlaneGeometry(HW * 2, ZB - ZF), { textureWidth: Math.round(w * 0.6), textureHeight: Math.round(h * 0.6), color: 0x9aa3ad, clipBias: 0.003, multisample: 0 }); this.reflector.rotation.x = -Math.PI / 2; this.reflector.position.set(0, 0, (ZF + ZB) / 2); this.scene.add(this.reflector); }
      this.reflector.visible = true; dm.transparent = true; dm.alphaMap = dm.userData.alpha; dm.opacity = 1;
    } else { if (this.reflector) this.reflector.visible = false; dm.transparent = false; dm.alphaMap = null; }
    dm.needsUpdate = true; this.dust.geometry.setDrawRange(0, hi ? 2600 : 1100);
    this.makeComposer();
  }
  private makeComposer() {
    const w = Math.max(2, this.host.clientWidth), h = Math.max(2, this.host.clientHeight), pr = this.renderer.getPixelRatio(), hi = this.quality === 'high';
    if (this.composer) { this.composer.passes.forEach((p) => p.dispose?.()); this.composer.dispose(); }
    const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: hi ? 4 : 2 });
    const c = (this.composer = new EffectComposer(this.renderer, rt)); c.setPixelRatio(pr); c.setSize(w, h);
    c.addPass(new RenderPass(this.scene, this.camera));
    c.addPass(new ShaderPass(Sanitize)); // NaN/Inf öldür + HDR tavan; bloom mip'e siyah blok yayılmasın
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w * (hi ? 1 : 0.5), h * (hi ? 1 : 0.5)), 0.55, 0.62, 0.86); c.addPass(this.bloom);
    c.addPass(new OutputPass()); this.grade = new ShaderPass(Grade); c.addPass(this.grade);
  }
  private resize() {
    const w = Math.max(2, this.host.clientWidth), h = Math.max(2, this.host.clientHeight); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.composer?.setSize(w, h); if (this.reflector) this.reflector.getRenderTarget().setSize(Math.round(w * 0.6), Math.round(h * 0.6));
  }

  // ---------- mod geçişi ----------
  private snap(d: MoodDef) { const o: Record<string, number | THREE.Color> = {}; for (const [k, v] of Object.entries(d)) if (typeof v === 'number') o[k] = v; else if (typeof v === 'string' && v.startsWith('#')) o[k] = new THREE.Color(v); return o; }
  private applyMood(dt: number, instant = false) {
    const c = this.cur, T = this.tgt, a = instant ? 1 : 1 - Math.exp(-dt * 2.0);
    for (const [k, v] of Object.entries(T)) { const cv = c[k]; if (typeof v === 'number') c[k] = (cv as number) + (v - (cv as number)) * a; else if (cv instanceof THREE.Color) cv.lerp(new THREE.Color(v as string), a); }
    const n = (k: string) => c[k] as number, col = (k: string) => c[k] as THREE.Color, t = this.t;
    this.renderer.toneMappingExposure = n('exposure'); this.scene.environmentIntensity = n('env');
    const fog = this.scene.fog as THREE.FogExp2; fog.color.copy(col('fog')); fog.density = n('fogD');
    const alarm = n('alarm'), flash = alarm * (0.5 + 0.5 * Math.sin(t * 5.2)), power = n('engine');
    this.key.color.copy(col('key')); this.key.intensity = n('keyI') * (1 - alarm * 0.35 * (0.5 + 0.5 * Math.sin(t * 5.2)));
    this.fills.forEach((f) => { f.color.copy(col('fill')); f.intensity = n('fillI'); }); this.rim.intensity = n('rimI'); this.hemi.intensity = n('hemiI');
    this.alarms.forEach((s, i) => { s.intensity = alarm * 1400; const a2 = t * 2.4 + i * Math.PI; s.target.position.set(Math.cos(a2) * 18, 0, -6 + Math.sin(a2) * 22); });
    this.hangar.alarmLamps[0].material.opacity = flash;
    const sk = n('stripK'); this.hangar.roofStrip.color.copy(col('strip')).multiplyScalar(sk * (1 - flash * 0.6)); this.hangar.wallStrip.color.copy(col('strip')).multiplyScalar(sk * 0.6 * (0.4 + flash));
    this.hangar.field.uniforms.uCol.value.copy(col('field')); this.hangar.field.uniforms.uI.value = n('fieldI'); this.hangar.fieldFrame.color.copy(col('field')).multiplyScalar(2.5 * n('fieldI'));
    this.hangar.shafts.forEach((s) => { s.uniforms.uCol.value.copy(col('shaft')); s.uniforms.uI.value = n('shaftI'); });
    this.dustMat.uniforms.uI.value = n('dust'); this.dustMat.uniforms.uCol.value.copy(col('shaft')).lerp(new THREE.Color('#ffffff'), 0.5);
    this.bloom && (this.bloom.strength = n('bloom'));
    // motorlar
    const K = this.kervan, hot = new THREE.Color('#ff8a3c').lerp(new THREE.Color('#9fe6ff'), Math.min(1, power * 1.2)), pul = 1 + Math.sin(t * 31) * 0.04 * power;
    K.engineGlow.forEach((m) => m.color.copy(hot).multiplyScalar((1.5 + power * 9) * pul)); K.intake.forEach((m) => m.color.set('#4fe3ff').multiplyScalar(0.8 + power * 4));
    K.flames.forEach((f) => { f.scale.set(1, 1, 0.15 + power * 1.9 * pul); f.visible = power > 0.06; (f.material as THREE.MeshBasicMaterial).color.copy(hot).multiplyScalar(0.4 + power * 2.6); });
    K.lights.engL.intensity = K.lights.engR.intensity = 10 + power * 160; K.lights.engL.color.copy(hot); K.lights.engR.color.copy(hot);
    K.coreVent.color.set('#ff6a1a').multiplyScalar(1.6 + power * 3 + Math.sin(t * 2.1) * 0.5);
    K.ramp.rotation.z = THREE.MathUtils.lerp(Math.PI / 2, -Math.asin(1.8 / 3.6), n('ramp')); K.doorGlow.color.set('#ffcf8a').multiplyScalar(0.12 + 0.75 * n('ramp')); K.lights.door.intensity = 3 * n('ramp');
    const hc = this.moodId === 'alarm' ? '#ff4a5e' : '#33e6ff'; this.holoMats[0]?.uniforms.uCol.value.lerp(new THREE.Color(hc), a);
    this.audio.set(power, this.moodId === 'alarm' ? 1 : 0);
    // ekran renkleri
    this.hangar.screens.forEach((s) => s.setCol(this.moodId === 'alarm' ? '#ff4a5e' : this.moodId === 'night' ? '#8aa2ff' : this.moodId === 'launch' ? '#fcee0a' : '#33e6ff'));
  }

  // ---------- döngü ----------
  private loop = () => {
    if (this.dead) return; this.raf = requestAnimationFrame(this.loop);
    if (this.paused) return;
    const dt = Math.min(0.05, this.clock.getDelta()); this.t += dt; const t = this.t;
    if (this.mode === 'walk') this.walk(dt); else { this.orbit!.update(dt); const p = this.camera.position; p.x = THREE.MathUtils.clamp(p.x, -HW + 2, HW - 2); p.y = THREE.MathUtils.clamp(p.y, 0.8, 24); p.z = THREE.MathUtils.clamp(p.z, ZF + 3, ZB - 3); }
    this.applyMood(dt);
    const H = this.hangar, K = this.kervan;
    // sahne animasyonları
    H.sky.uniforms.uTime.value = t; H.planetMat.uniforms.uTime.value = t; H.planet.rotation.y = t * 0.004; H.field.uniforms.uTime.value = t; H.shafts.forEach((s) => (s.uniforms.uTime.value = t)); this.dustMat.uniforms.uTime.value = t; this.grade.uniforms.uTime.value = t;
    const cz = Math.sin(t * 0.045) * 22 + 2, prevDir = this.craneDir; this.craneDir = Math.cos(t * 0.045) >= 0 ? 1 : -1; if (prevDir !== this.craneDir) this.audio.hydraulic();
    H.crane.bridge.position.z = cz; H.crane.trolley.position.x = Math.sin(t * 0.083) * 15; const L = 3.2 + Math.sin(t * 0.13) * 0.8; H.crane.cable.scale.y = L; H.crane.hook.position.y = -1.0 - L - 0.5; H.crane.hook.rotation.y = Math.sin(t * 0.21) * 0.08;
    H.crane.lamps.forEach((l, i) => (l.material.opacity = 0.3 + 0.7 * (Math.sin(t * 4 + i * 3) > 0.3 ? 1 : 0)));
    K.radar.rotation.y = t * 0.9; K.beacons.forEach((b, i) => (b.material.opacity = Math.sin(t * 3.1 + i * 1.7) > 0.75 ? 1 : 0.08)); K.clearance.color.set('#ffb347').multiplyScalar(3.4 + Math.sin(t * 1.3) * 0.4);
    for (const tr of H.traffic) { tr.g.position.addScaledVector(tr.v, dt); if (tr.g.position.distanceTo(tr.start) > 900) tr.g.position.copy(tr.start); tr.b.material.opacity = Math.sin(t * 3 + tr.ph) > 0.6 ? 1 : 0; }
    // yönlendirme ışıkları: kuvvet alanına doğru akan dalga + pist çevresi dönüşü
    const chase = this.cur.chase as number, gcol = this.cur.guide as THREE.Color, tmp = new THREE.Color();
    H.stripMeta.forEach((m, i) => { const ph = m.lane ? (m.phase - t * chase * 0.15) : (m.phase - t * chase * 0.4); const v = Math.pow(0.5 + 0.5 * Math.cos(ph * Math.PI * 2 * (m.lane ? 6 : 3)), 6); H.strips.setColorAt(i, tmp.copy(gcol).multiplyScalar(0.25 + v * 5)); });
    H.strips.instanceColor!.needsUpdate = true;
    if (this.holo) { this.holo.rotation.y = t * 0.35; this.holo.position.y = 1.05 + Math.sin(t * 0.8) * 0.06; this.holoMats.forEach((m) => (m.uniforms.uTime.value = t)); }
    this.scrT += dt; if (this.scrT > 0.12) { H.screens.forEach((s) => s.draw(this.scrT)); this.scrT = 0; }
    // kalkış hazırlığında hafif titreşim
    const power = this.cur.engine as number; if (power > 0.6 && this.mode === 'walk') { const j = (power - 0.6) * 0.012; this.camera.position.x += (Math.random() - 0.5) * j; this.camera.position.y += (Math.random() - 0.5) * j; }
    this.hotspots();
    this.renderer.info.reset(); this.composer.render(dt);
    this.fpsN++; this.fpsT += dt; if (this.fpsT >= 0.5) { const i = this.renderer.info.render; this.hooks.stats(Math.round(this.fpsN / this.fpsT), i.calls, i.triangles); this.fpsN = 0; this.fpsT = 0; }
  };
  private walk(dt: number) {
    const k = this.keys, f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0), s = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    if (!this.locked) { if (k.has('KeyQ')) this.yaw += dt * 1.8; if (k.has('KeyR')) this.yaw -= dt * 1.8; }
    const run = k.has('ShiftLeft') || k.has('ShiftRight'), sp = run ? 7.2 : 3.4;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    let wx = fx * f + rx * s, wz = fz * f + rz * s; const l = Math.hypot(wx, wz); if (l > 0) { wx /= l; wz /= l; }
    const a = 1 - Math.exp(-dt * 9); this.vel.x += (wx * sp - this.vel.x) * a; this.vel.z += (wz * sp - this.vel.z) * a;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; this.collide();
    const v = Math.hypot(this.vel.x, this.vel.z); this.bob += v * dt * 1.75; const n = Math.floor(this.bob / Math.PI); if (n !== this.stepN) { this.stepN = n; if (v > 1) this.audio.step(run); }
    const amp = Math.min(1, v / 3.4) * 0.035;
    this.camera.position.set(this.pos.x, 1.72 + Math.abs(Math.sin(this.bob)) * amp * 1.4 - amp * 0.7, this.pos.z); this.camera.rotation.set(this.pitch + Math.sin(this.bob * 2) * amp * 0.08, this.yaw, Math.sin(this.bob) * amp * 0.05);
  }
  private collide() {
    const R = 0.45, p = this.pos;
    for (let it = 0; it < 2; it++) for (const b of this.colliders) {
      const cx = Math.max(b.min.x, Math.min(p.x, b.max.x)), cz = Math.max(b.min.z, Math.min(p.z, b.max.z)), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
      if (d < R) { if (d > 1e-5) { p.x = cx + (dx / d) * R; p.z = cz + (dz / d) * R; } else { const o = [p.x - b.min.x, b.max.x - p.x, p.z - b.min.z, b.max.z - p.z], m = Math.min(...o), i = o.indexOf(m); if (i === 0) p.x = b.min.x - R; else if (i === 1) p.x = b.max.x + R; else if (i === 2) p.z = b.min.z - R; else p.z = b.max.z + R; } }
    }
    p.x = THREE.MathUtils.clamp(p.x, -HW + 1.6, HW - 1.6); p.z = THREE.MathUtils.clamp(p.z, ZF + 4.2, ZB - 2.6);
  }
  private v3 = new THREE.Vector3();
  private hotspots() {
    const w = this.host.clientWidth, h = this.host.clientHeight, cam = this.camera.position, list: HotView[] = []; let best: HotId | null = null, bd = 1e9;
    for (const hs of this.hot) {
      const d = cam.distanceTo(hs.p); this.v3.copy(hs.p).project(this.camera); const on = this.v3.z < 1 && Math.abs(this.v3.x) < 1.05 && Math.abs(this.v3.y) < 1.05 && d < (this.mode === 'walk' ? 34 : 90);
      list.push({ id: hs.id, x: (this.v3.x * 0.5 + 0.5) * w, y: (-this.v3.y * 0.5 + 0.5) * h, d, on });
      if (this.mode === 'walk' && on && d < 6.5 && Math.abs(this.v3.x) < 0.42 && Math.abs(this.v3.y) < 0.6 && d < bd) { bd = d; best = hs.id; }
    }
    this.focus = best; this.hooks.hot(list, best);
  }
  /** Gezinmeyi bir noktaya ışınla (HUD'daki "Git" kısayolları). */
  goto(id: HotId) { const p = this.hot.find((h) => h.id === id)?.p; if (!p) return; if (this.mode !== 'walk') this.setMode('walk'); const dir = new THREE.Vector3(p.x, 0, p.z).sub(new THREE.Vector3(0, 0, this.kervan.group.position.z)).setY(0); if (dir.lengthSq() < 1) dir.set(0, 0, 1); dir.normalize(); this.pos.set(p.x + dir.x * 3.2, 0, p.z + dir.z * 3.2); this.collide(); this.yaw = Math.atan2(-(p.x - this.pos.x), -(p.z - this.pos.z)); this.pitch = -0.08; this.vel.set(0, 0, 0); }

  dispose() {
    this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.unlock();
    removeEventListener('keydown', this.onKey); removeEventListener('keyup', this.onKey); removeEventListener('blur', this.onBlur); removeEventListener('pointerup', this.onUp); removeEventListener('pointermove', this.onMove);
    this.renderer.domElement.removeEventListener('pointerdown', this.onDown); document.removeEventListener('pointerlockchange', this.onLock); document.removeEventListener('visibilitychange', this.onVis);
    this.orbit?.dispose(); this.audio.dispose();
    if (this.holo) disposeTree(this.holo, true); disposeTree(this.scene); this.reflector?.dispose();
    this.hangar.screens.forEach((s) => s.dispose()); for (const t of [this.glowT, ...Object.values(this.hullT), ...Object.values(this.deckT)]) (t as THREE.Texture)?.dispose?.();
    this.composer.passes.forEach((p) => p.dispose?.()); this.composer.dispose(); this.envTex.dispose(); this.pmrem.dispose(); this.key.shadow.map?.dispose();
    this.renderer.renderLists.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss(); this.renderer.domElement.remove();
  }
}

/** Ağaçtaki tüm geometri, malzeme ve dokuları serbest bırakır. matsOnly: paylaşılan geometrileri (hologram kopyası) dokunmadan bırak. */
function disposeTree(root: THREE.Object3D, matsOnly = false) {
  root.traverse((o) => {
    const m = o as THREE.Mesh; if (!matsOnly && m.geometry) m.geometry.dispose();
    const mats = (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) as THREE.Material[];
    for (const mat of mats) { for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose(); const u = (mat as THREE.ShaderMaterial).uniforms; if (u) for (const x of Object.values(u)) if (x.value instanceof THREE.Texture) x.value.dispose(); mat.dispose(); }
    if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
  });
}
