/*
 * Demir Kervan gemi içi (M3): iki güverte, oda oda pişmiş 4 kanallı ışık haritası + katmanlı PBR (aşınma/kir), oda başına
 * yansıma haritası, kayar kapılar, yürüme ızgarasıyla merdivenli yürüyüş, efektler, oda sesleri. Güverteler kademeli yüklenir.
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
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { Sanitize } from '../../hangar/shaders';
import { makeSky, makePlanet, makeRocks, rockMaterial, type RockField } from '../sky';
import { CockpitAudio } from '../audio';
import { MatLib, newRoomU, type RoomU } from './materials';
import { Nav } from './nav';
import { buildShell } from './shell';
import { ScreenSys, type ShipData } from './screens';
import { Steam, Dust, makeFlow, makeHolo } from './fx';
import { Grabber, type OccDef } from './grab';
import { ShipNet } from './mp';
import { ArmMFDs } from './arms';
import { FlightSys, derive, running, SW, LOCS, ANNOUNCE, initState, type ShipState, type Phase } from './flight';
import { CockpitPanel, type CtlId } from './controls';
const CABIN = ['living', 'hygc', 'sleep', 'wc', 'suit', 'vest', 'corr', 'hold', 'core', 'engine'];
const ALLROOMS = ['cockpit', ...CABIN];
/** v5 locations after hyper jumps: sky rotation, planet placement, asteroid belt */
const LOCV = [{ sky: [0, 0, 0], planet: 1, rocks: true, gain: 1 }, { sky: [1.1, 2.0, 0.3], planet: 0, rocks: false, gain: 0.9 }, { sky: [2.4, 0.7, 1.2], planet: 2, rocks: false, gain: 1.25 }];
const NPOOL = 14, NSHADOW = 3, LK = 0.55;
const ROOM_GAIN: Record<string, number> = { cockpit: 3.2, core: 2.2, engine: 2.6, vest: 1.3, sleep: 2.4 };
import { SMOODS, type SMood } from './moods';
import { b2t, type Manifest, type DoorDef, type InteractDef, type V3, type Grp } from './types';

export type Quality = 'high' | 'low';
export interface FlightInfo { ph: Phase; th: number; loc: string; pilot: boolean; armed: boolean; speed: number; power: boolean; ready: boolean }
export interface Hooks { flight?(f: FlightInfo): void; mood?(m: SMood): void; progress(p: number, label: string): void; ready(): void; stats(fps: number, calls: number, tris: number): void; lock(on: boolean): void; prompt(p: Prompt): void; room(name: string): void; error(msg: string): void; deck(label: string): void }
export interface Prompt { key: string; text: string }
const BASE = import.meta.env.BASE_URL + 'locus/';
const DIR = 'kervan2/';
const Grade = {
  uniforms: { tDiffuse: { value: null }, uFlash: { value: 0 }, uTime: { value: 0 }, uVig: { value: 0.34 }, uGrain: { value: 0.0 }, uCA: { value: 0.0003 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uFlash; uniform float uTime; uniform float uVig; uniform float uGrain; uniform float uCA; varying vec2 vUv;
  float h(vec2 p){ vec2 q = p + floor(uTime * 24.0) * vec2(5.588, 3.111); return fract(52.9829189 * fract(dot(q, vec2(0.06711056, 0.00583715)))); }
  void main(){ vec2 d = vUv - 0.5; float r2 = dot(d, d); vec2 o = d * uCA * (1.0 + r2 * 4.0);
    vec3 c = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b);
    c *= 1.0 - uVig * smoothstep(0.1, 0.75, r2 * 2.2);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, 1.07);
    c += vec3(-0.004, 0.002, 0.009) * (1.0 - smoothstep(0.0, 0.3, l)); c *= mix(vec3(1.0), vec3(1.035, 1.0, 0.955), smoothstep(0.35, 1.0, l));
    c = mix(c, vec3(0.92, 0.96, 1.0) * 1.2, uFlash); c += (h(gl_FragCoord.xy) - 0.5) * uGrain; gl_FragColor = vec4(c, 1.0); }`,
};
const GI = { R: 0, G: 1, B: 2, A: 3 } as const;
interface Room { id: string; u: RoomU; objs: THREE.Object3D[]; em: { m: THREE.MeshBasicMaterial; grp: Grp; col: THREE.Color; name: string }[]; mats: THREE.MeshStandardMaterial[]; env: THREE.Texture | null; loaded: boolean; flick: number; flickOn: boolean; vis: boolean; glass: boolean }
interface Leaf { o: THREE.Object3D; base: THREE.Vector3; slide: THREE.Vector3; q0?: THREE.Quaternion; axis?: THREE.Vector3; amt?: number }
interface Door { def: DoorDef; leaves: Leaf[]; open: number; target: number; idx: number; lights: THREE.MeshBasicMaterial[]; c: THREE.Vector3; moving: boolean }
interface Act { o: THREE.Object3D; kind: string; base: THREE.Vector3; baseQ: THREE.Quaternion; axis: THREE.Vector3; amt: number; v: number; target: number; id: string; spd: number; room: string }

export class ShipScene {
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam: THREE.PerspectiveCamera; private clock = new THREE.Clock();
  private composer!: EffectComposer; private bloom!: UnrealBloomPass; private grade!: ShaderPass; private gtao: GTAOPass | null = null;
  private pmrem: THREE.PMREMGenerator; private ktx: KTX2Loader; private gl!: GLTFLoader; private lib!: MatLib;
  man!: Manifest; private nav!: Nav; private rooms = new Map<string, Room>(); private doors = new Map<string, Door>(); private acts: Act[] = [];
  private screens = new ScreenSys(); private steam!: Steam; private dust = new Dust(); private fxObjs: THREE.Object3D[] = []; private flows: THREE.ShaderMaterial[] = []; private holos: THREE.Object3D[] = [];
  private blinks: { m: THREE.MeshBasicMaterial; col: THREE.Color; ph: number; rate: number; room: string }[] = [];
  private glassM!: THREE.MeshPhysicalMaterial; private pool: THREE.SpotLight[] = []; private poolL: (Manifest['lights'][number] | null)[] = []; private lightT = 0; private hemi!: THREE.HemisphereLight; private scrPos: [number, number, number][] = []; private magenta = new URLSearchParams(location.search).has('magenta');
  private sky!: THREE.Mesh; private planet!: THREE.Group; private rocks: RockField | null = null; private sunV = { value: new THREE.Vector3() }; private sunW = new THREE.Vector3(-0.5, 0.5, -0.7).normalize();
  private audio = new CockpitAudio(); data: ShipData;
  private grab = new Grabber(); private arms!: ArmMFDs; private lightOff = new Set<string>(); private funOn = new Set<string>();
  // player (blender coords)
  private P: [number, number, number] = [0, 8.2, 2.8]; private yaw = 0; private pitch = -0.05; private eyeH = 1.65; private keys = new Set<string>(); locked = false; lastUnlock = 0; private lockOK = true;
  private drag: { x: number; y: number } | null = null; private downAt: { x: number; y: number; t: number } | null = null; private bob = 0; private stepPh = 0; private eyeZ = 0;
  private seat: InteractDef | null = null; private seatT = 1; private seatFrom = new THREE.Vector3(); private near: InteractDef | null = null; private prompt = '';
  private zoom = 0; private zoomOn = false; private fov = 72;
  private moodId: SMood = 'park'; private cur = { R: 1, G: 0.8, B: 0.9, A: 1, exp: 1, lamp: new THREE.Color(), strip: new THREE.Color(), neon: new THREE.Color() };
  private room = ''; private vis = new Set<string>(); private shutR = new Map<string, number>(); private shutterT = 0; private shake = 0;
  private raf = 0; private dead = false; private paused = false; private ro: ResizeObserver; private fpsN = 0; private fpsT = 0; private t = 0; quality: Quality; private auto: boolean; private dpr = 1; private slow = 0;
  private shadowN = 0; private lowerP: Promise<void> | null = null; private camBase = new THREE.Vector3();

  private net: ShipNet | null = null; private netUser: { uid: string; name: string } | null = null;
  // v5 flight + cockpit controls + shared props
  private flight!: FlightSys; private panel!: CockpitPanel; private aim: ReturnType<CockpitPanel['pick']> = null; private preAlarm: SMood = 'park'; private glassVis = false; private locNow = -1;
  private thSendT = 0; private thDirty = false; private flT = 0; private seqT: number[] = []; private propPend = new Map<string, Record<string, unknown>>(); private propKeys = new Set<string>(); private lookA = { r: 'insan', c: -1 };
  private now() { return this.net?.now() ?? Date.now(); }
  private get pilot() { return this.seat?.label === 'PİLOT KOLTUĞU'; }
  constructor(private host: HTMLElement, private hooks: Hooks, opts: { quality: 'auto' | Quality; data: ShipData; net?: { uid: string; name: string } | null; look?: { r: string; c: number } }) {
    this.netUser = opts.net ?? null; if (opts.look) this.lookA = { ...opts.look };
    this.auto = opts.quality === 'auto'; this.quality = opts.quality === 'low' ? 'low' : 'high'; this.data = opts.data;
    const r = (this.r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false }));
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1; r.info.autoReset = false; r.setClearColor('#000000'); r.shadowMap.enabled = true; r.shadowMap.autoUpdate = false; /* v4.1: shadow maps re-rendered every 3rd frame (was every frame: 3 shadow passes = most of the 5M tris) */ r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none'; r.domElement.tabIndex = 0; host.appendChild(r.domElement);
    this.cam = new THREE.PerspectiveCamera(this.fov, 1, 0.03, 6000); this.cam.rotation.order = 'YXZ';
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
    this.man = await (await fetch(BASE + DIR + 'manifest.json')).json();
    this.gl = new GLTFLoader().setKTX2Loader(this.ktx).setMeshoptDecoder(MeshoptDecoder);
    this.lib = new MatLib(BASE + DIR, this.ktx, this.man); this.lib.aniso = Math.min(8, this.r.capabilities.getMaxAnisotropy());
    const navP = fetch(BASE + DIR + this.man.nav.file).then((r) => r.arrayBuffer());
    const occD = (this.man as unknown as { occ?: OccDef | null }).occ; const occP = occD ? fetch(BASE + DIR + occD.file).then((r) => r.arrayBuffer()).catch(() => null) : Promise.resolve(null);
    const rocksP = this.gl.loadAsync(BASE + 'kervan/rocks.glb').catch(() => null);
    P(0.05, 'MALZEME KÜTÜPHANESİ');
    await this.lib.preload((f) => P(0.05 + f * 0.3, 'MALZEME KÜTÜPHANESİ'));
    if (this.dead) return;
    { const ob = await occP; if (ob && occD) this.grab.setOcc(ob, occD); }
    this.grab.surfaces = () => { const out: THREE.Object3D[] = []; for (const r of this.rooms.values()) if (r.vis && r.loaded) for (const o of r.objs) if ((o as THREE.Mesh).isMesh && o.name.startsWith('ST_')) out.push(o); return out; };
    this.grab.roomAt = (v) => this.roomAt(v.x, -v.z, v.y + 0.3);
    this.grab.onImpact = (v, sp) => this.audio.impact([v.x, v.y, v.z], sp);
    this.nav = new Nav(await navP, this.man.nav, Object.fromEntries(this.man.doors.map((d) => [d.id, d.p[2] - 1.0])));
    for (const [id, def] of Object.entries(this.man.rooms)) {
      const u = newRoomU(); u.floorY.value = def.box[4] < 2.6 ? 0 : 2.8;
      this.rooms.set(id, { id, u, objs: [], em: [], mats: [], env: null, loaded: false, flick: 1, flickOn: false, vis: true, glass: false });
    }
    this.glassM = new THREE.MeshPhysicalMaterial({ color: '#cfe0e6', roughness: 0.03, metalness: 0, transparent: true, opacity: 0.1, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.3, side: THREE.DoubleSide });
    const upper = ['U', 'X'] as const;
    let k = 0;
    for (const dk of upper) {
      const f = this.man.decks[dk]; if (!f) continue;
      P(0.38 + k * 0.25, dk === 'U' ? 'ÜST GÜVERTE' : 'DIŞ GÖVDE');
      await this.loadDeck(dk, (x) => P(0.38 + k * 0.25 + x * 0.25, dk === 'U' ? 'ÜST GÜVERTE' : 'DIŞ GÖVDE')); k++;
      if (this.dead) return;
    }
    // space
    this.sky = makeSky(this.sunW); this.scene.add(this.sky);
    this.planet = makePlanet(this.sunW); this.scene.add(this.planet);
    const rocksG = await rocksP;
    if (rocksG) { const geos: THREE.BufferGeometry[] = []; let base: THREE.MeshStandardMaterial | null = null; rocksG.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { geos.push(m.geometry); base ??= m.material as THREE.MeshStandardMaterial; } }); if (base && geos.length) { this.rocks = makeRocks(geos, rockMaterial(base, this.sunV)); this.scene.add(this.rocks.group); } }
    this.steam = new Steam(this.man.anchors); this.scene.add(this.steam.pts); this.steam.onBurst = (room, pos) => { if (this.vis.has(room)) this.audio.steamAt([pos.x, pos.y, pos.z], 1); };
    this.scene.add(this.dust.pts);
    // real-time lighting: fixed pool of spot lights (no shader recompiles), 2 shadow casters; per-room masks stop light bleeding through walls
    for (let i = 0; i < NPOOL; i++) { const l = new THREE.SpotLight(0xffffff, 0, 7.5, 1.3, 0.85, 2); if (i < NSHADOW) { l.castShadow = true; l.shadow.mapSize.set(this.quality === 'high' ? 1536 : 768, this.quality === 'high' ? 1536 : 768); l.shadow.bias = -0.0004; l.shadow.normalBias = 0.02; l.shadow.radius = 4; l.shadow.camera.near = 0.05; l.shadow.camera.far = 8; } this.pool.push(l); this.poolL.push(null); this.scene.add(l); this.scene.add(l.target); }
    this.hemi = new THREE.HemisphereLight(0xb8c4d0, 0x2a2622, 0.12); this.scene.add(this.hemi); const sun = new THREE.DirectionalLight(0xfff0dc, 2.6); sun.position.copy(this.sunW).multiplyScalar(50); this.scene.add(sun); this.rooms.get('ext')?.u && (this.rooms.get('ext')!.u.sun.value = 1);
    this.magenta = new URLSearchParams(location.search).has('magenta');
    if (this.magenta) { this.r.setClearColor('#ff00ff'); (this.sky as THREE.Mesh).material = new THREE.MeshBasicMaterial({ color: '#ff00ff', side: THREE.BackSide, depthWrite: false, depthTest: false }); this.planet.visible = false; this.glassM = this.glassM; }
    this.addFx('U'); this.addFx('X'); this.initEmitters();
    const s = this.man.spawn; const sp = this.nav.nearest(s.p[0], s.p[1], s.p[2]) ?? s.p; this.P = [sp[0], sp[1], sp[2]]; this.eyeZ = this.P[2] + this.eyeH; this.yaw = s.yaw;
    this.arms = new ArmMFDs(this.scene); this.arms.onMove = (o) => this.audio.arms(o);
    for (const it of this.man.interact) if (it.kind === 'seat' && it.room === 'cockpit' && it.eye && Math.abs(it.p[0]) > 1 && it.p[1] > 13.5) this.arms.addSeat(it.label, this.seatEye(it));
    { const pe = this.man.interact.find((i) => i.label === 'PİLOT KOLTUĞU'); const eb: V3 = pe ? this.seatEye(pe) : [-1.25, 13.97, 4.72];
      this.flight = new FlightSys(this.scene, b2t([0, 8, 3]), b2t([eb[0], 14.84, eb[2] - 0.13]), b2t(eb)); this.flight.onStep = (ev) => this.flightStep(ev);
      this.panel = new CockpitPanel(); this.scene.add(this.panel.group); this.rooms.get('cockpit')?.objs.push(this.panel.group); }
    this.updateRoom(true); this.applyMood(true);
    this.buildPost(); this.resize();
    P(0.9, 'YANSIMA HARİTALARI'); this.captureEnvs(['U', 'X']);
    { const env = this.rooms.get('cockpit')?.env ?? null; this.panel.group.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m && 'envMap' in m && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial) { m.envMap = env; m.envMapIntensity = 0.7; m.needsUpdate = true; } }); }
    P(0.97, 'GÖLGELENDİRİCİLER'); await this.r.compileAsync(this.scene, this.cam).catch(() => {});
    if (this.dead) return;
    this.screens.drawAll(this.dataNow());
    if (this.netUser) { this.net = new ShipNet(this.scene); this.net.onShip = (v) => this.recvShip(v); this.net.onProp = (id, v) => this.propPend.set(id, v); this.net.start(this.netUser.uid, this.netUser.name); if (this.lookA.c >= 0) this.net.setLook(this.lookA.r, this.lookA.c); else this.net.race = this.lookA.r; }  // M5 multiplayer (RTDB) + v5 shared ship/props/look
    this.loop(); this.hooks.ready();
    // lower deck in the background
    if (this.man.decks.L) this.lowerP = this.loadDeck('L', () => {}).then(() => { if (this.dead) return; this.addFx('L'); this.initEmitters(); this.captureEnvs(['L']); this.updateRoom(true); this.hooks.deck('ALT GÜVERTE HAZIR'); }).catch((e) => console.warn('lower deck', e));
  }

  private async loadDeck(dk: 'U' | 'L' | 'X', onP: (f: number) => void) {
    const ids = [...this.rooms.keys()].filter((id) => this.man.rooms[id].deck === dk);
    const lmP = Promise.all(ids.filter((id) => this.man.rooms[id].lm).map(async (id) => {
      const d = this.man.rooms[id].lm!; const r = this.rooms.get(id)!;
      const [lm, mk] = await Promise.all([this.ktx.loadAsync(BASE + DIR + d.lm), d.mask ? this.ktx.loadAsync(BASE + DIR + d.mask) : Promise.resolve(null)]);
      for (const t of [lm, mk]) if (t) { t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.channel = 1; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; }
      r.u.lm.value = lm; r.u.mask.value = mk ?? this.lib.noise; r.u.lmScale.value.set(...d.scale);
    }));
    let last = 0;
    const glb = await new Promise<{ scene: THREE.Group }>((res, rej) => this.gl.load(BASE + DIR + this.man.decks[dk], (g) => res(g as unknown as { scene: THREE.Group }), (e) => { if (e.total) { const p = e.loaded / e.total; if (p - last > 0.02) { last = p; onP(p * 0.9); } } }, rej));
    await lmP; if (this.dead) return;
    this.setupDeck(glb.scene);
    this.addShell(dk);
    for (const id of ids) this.rooms.get(id)!.loaded = true;
    if (dk === 'X') this.rooms.get('ext')!.loaded = true;
    onP(1);
  }

  private setupDeck(root: THREE.Group) {
    const RE = /^(ST|EM|GL|SCR|DOOR|DL|DYN|BL)_/;
    // multi-material nodes load as Group + one Mesh per primitive (all named alike): take the OUTERMOST match, it carries the extras
    const meta = (o: THREE.Object3D) => { let n: THREE.Object3D | null = o; while (n && !RE.test(n.name)) n = n.parent; while (n?.parent && RE.test(n.parent.name)) n = n.parent; return n; };
    const dyn: THREE.Object3D[] = [];
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const top = meta(m); if (!top) return; const ud = top.userData as Record<string, unknown>; const nm = top.name;
      const roomId = String(ud.room ?? 'living'); const room = this.rooms.get(roomId) ?? this.rooms.get('living')!;
      const mats = (Array.isArray(m.material) ? m.material : [m.material]) as THREE.Material[];
      if (nm.startsWith('ST_')) {
        const ru = room.u; m.castShadow = true; m.receiveShadow = true;
        const nmats = mats.map((x) => { const mm = this.lib.get(x.name, room.id, ru) as THREE.MeshStandardMaterial; if (!room.mats.includes(mm)) room.mats.push(mm); return mm; });
        m.material = nmats.length === 1 ? nmats[0] : nmats; m.matrixAutoUpdate = false; m.updateMatrix(); room.objs.push(m);
      } else if (nm.startsWith('EM_') || nm.startsWith('DL_') || nm.startsWith('BL_') || ud.blink) {
        const nmats = mats.map((x) => this.emMat(x.name, room, nm, ud));
        m.material = nmats.length === 1 ? nmats[0] : nmats; room.objs.push(m);
      } else if (nm.startsWith('GL_')) {
        // v3: grow every glass pane 2 cm per side under its frame so no sliver between glass and frame can show space
        // v4.1: positions are meshopt-quantized (normalized Int16 + node scale): transforming them in place clamped to [-1,1] and
        // threw the living-room window pane 2.6 m into the room (Phoenix's floating white pane). Bake to float world space first.
        { const src = m.geometry; const pa = src.attributes.position; const f = new Float32Array(pa.count * 3); for (let i = 0; i < pa.count; i++) { f[i * 3] = pa.getX(i); f[i * 3 + 1] = pa.getY(i); f[i * 3 + 2] = pa.getZ(i); }
          const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(f, 3)); if (src.index) ng.setIndex(Array.from(src.index.array as ArrayLike<number>));
          m.updateMatrix(); ng.applyMatrix4(m.matrix); ng.computeVertexNormals(); m.geometry = ng; m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.set(1, 1, 1); m.updateMatrix(); }
        const g = m.geometry; g.computeBoundingBox(); const bb = g.boundingBox!; const c = bb.getCenter(new THREE.Vector3()); const sz = bb.getSize(new THREE.Vector3());
        g.translate(-c.x, -c.y, -c.z); g.scale(1 + 0.04 / Math.max(sz.x, 0.04), 1 + 0.04 / Math.max(sz.y, 0.04), 1 + 0.04 / Math.max(sz.z, 0.04)); g.translate(c.x, c.y, c.z);
        m.material = this.magenta ? new THREE.MeshBasicMaterial({ color: '#00ff00', side: THREE.DoubleSide }) : this.glassM; m.renderOrder = 6; room.objs.push(m); room.glass = true; }
      else if (nm.startsWith('SCR_')) { const wp = m.getWorldPosition(new THREE.Vector3()); this.scrPos.push([wp.x, wp.y, wp.z]); const id = Number(nm.slice(4)); const def = this.man.screens.find((s) => s.id === id); if (def) this.screens.add(def, m); room.objs.push(m); }
      else if (nm.startsWith('DYN_') && ud.screen !== undefined) {
        const def = this.man.screens.find((s) => s.id === Number(ud.screen)); if (def) this.screens.add(def, m);
        if (!dyn.includes(top)) dyn.push(top); room.objs.push(m);
      }
      else if (nm.startsWith('DOOR_') || nm.startsWith('DYN_')) {
        const nmats = mats.map((x) => { const mm = this.lib.get(x.name, room.id, room.u) as THREE.MeshStandardMaterial; if (!room.mats.includes(mm)) room.mats.push(mm); return mm; });
        m.material = nmats.length === 1 ? nmats[0] : nmats; m.castShadow = true; m.receiveShadow = true; if (!dyn.includes(top)) dyn.push(top); room.objs.push(m);
      }
    });
    for (const top of dyn) {
      const ud = top.userData as Record<string, unknown>;
      if (top.name.startsWith('DOOR_')) {
        const id = String(ud.door); let d = this.doors.get(id);
        if (!d) { const def = this.man.doors.find((x) => x.id === id)!; if (!def) continue; d = { def, leaves: [], open: 0, target: 0, idx: this.man.nav.doors.indexOf(id), lights: [], c: b2t(def.p), moving: false }; this.doors.set(id, d); this.data.doors[id] = { open: 0, locked: def.locked, label: def.label ?? id }; }
        const sv = (ud.slide as number[]) ?? [0, 0, 0];
        const lf: Leaf = { o: top, base: top.position.clone(), slide: new THREE.Vector3(sv[0], sv[2], -sv[1]) };
        if (ud.axis) { const ax = ud.axis as number[]; lf.axis = new THREE.Vector3(ax[0], ax[2], -ax[1]).normalize(); lf.amt = Number(ud.amt ?? 1.6);
          if (Array.isArray(ud.pv)) { const pg = new THREE.Group(); pg.position.copy(b2t(ud.pv as V3)); top.parent!.add(pg); pg.updateMatrixWorld(true); pg.attach(top); lf.o = pg; }
          lf.q0 = lf.o.quaternion.clone(); }
        d.leaves.push(lf);
      } else if (ud.act === 'grab') {
        const g = this.grab.add(top, this.scene, String(ud.room ?? ''), String(ud.item ?? ''), String(ud.id ?? '')); if (g) this.rooms.get(String(ud.room ?? ''))?.objs.push(g.g);
      } else {
        const ax = (ud.axis as number[]) ?? [0, 0, 1];
        // v4: hinge/drop rotate about the authored pivot (mesh quantization moved the node origin -> askew swings)
        let o: THREE.Object3D = top;
        if ((ud.act === 'hinge' || ud.act === 'drop') && Array.isArray(ud.pv)) { const pg = new THREE.Group(); pg.position.copy(b2t(ud.pv as V3)); top.parent!.add(pg); pg.updateMatrixWorld(true); pg.attach(top); o = pg; pg.userData = { ...ud }; }
        this.acts.push({ o, kind: String(ud.act ?? 'spin'), base: o.position.clone(), baseQ: o.quaternion.clone(), axis: new THREE.Vector3(ax[0], ax[2], -ax[1]).normalize(), amt: Number(ud.amt ?? 1), v: 0, target: 0, id: String(ud.id ?? ''), spd: Number(ud.spd ?? 1), room: String(ud.room ?? '') });
      }
    }
    // door status light materials
    root.traverse((o) => { if (o.name.startsWith('DL_')) { const id = o.name.split('_')[1]; const d = this.doors.get(id); const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial; if (d && m && !Array.isArray(m)) d.lights.push(m); } });
    this.scene.add(root);
  }
  private shellMat = new Map<string, THREE.Material>();
  private addShell(dk: string) {
    const all = buildShell(this.man as never, (room) => { let m = this.shellMat.get(room); if (!m) { const r = this.rooms.get(room)!; const base = this.lib.get('dark', room, r.u) as THREE.MeshStandardMaterial; const c = base.clone(); c.side = THREE.DoubleSide; c.onBeforeCompile = base.onBeforeCompile; c.customProgramCacheKey = base.customProgramCacheKey; c.color.multiplyScalar(0.8); m = c; this.shellMat.set(room, m); r.mats.push(c); } return m; });
    for (const { room, mesh } of all) { if (this.man.rooms[room].deck !== dk) continue; const r = this.rooms.get(room)!; r.objs.push(mesh); mesh.visible = r.vis; this.scene.add(mesh); }
  }
  private emMat(name: string, room: Room, objName: string, ud: Record<string, unknown>) {
    const def = this.man.emis[name] ?? this.man.emis.e_ind_a;
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(...def.color) }); m.name = name;
    if (objName.startsWith('DL_')) return m;
    if (ud.blink || objName.startsWith('BL_')) { this.blinks.push({ m, col: new THREE.Color(...def.color), ph: Math.random() * 6, rate: Number(ud.rate ?? 1), room: room.id }); return m; }
    room.em.push({ m, grp: def.grp, col: new THREE.Color(...def.color), name });
    return m;
  }
  private addFx(dk: string) {
    for (const a of this.man.anchors) {
      const rd = this.man.rooms[a.room]; if (!rd || rd.deck !== dk) continue;
      let o: THREE.Object3D | null = null;
      if (a.kind === 'flow') { const f = makeFlow(a); this.flows.push(f.material as THREE.ShaderMaterial); o = f; }
      else if (a.kind === 'holo') { o = makeHolo(a); this.holos.push(o); }
      else if (a.kind === 'flicker') { const r = this.rooms.get(a.room); if (r) r.flickOn = true; }
      if (o) { o.userData.room = a.room; this.fxObjs.push(o); this.scene.add(o); }
    }
  }

  private emitDone = new Set<string>();
  private initEmitters() {
    const hiss: [number, number, number][] = [];
    for (const a of this.man.anchors) if ((a.kind === 'steam' || a.kind === 'hiss') && !this.emitDone.has(JSON.stringify(a.p)) && this.rooms.get(a.room)?.loaded) { this.emitDone.add(JSON.stringify(a.p)); const v = b2t(a.p); hiss.push([v.x, v.y, v.z]); }
    const cons = this.scrPos.filter((p) => !this.emitDone.has(p.join())); cons.forEach((p) => this.emitDone.add(p.join()));
    this.audio.setEmitters(hiss, cons);
  }
  private captureEnvs(decks: string[]) {
    const rt = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
    const cc = new THREE.CubeCamera(0.05, 3000, rt); this.scene.add(cc);
    const saved = new Map<string, boolean>(); this.rooms.forEach((r) => saved.set(r.id, r.vis));
    this.rooms.forEach((r) => this.showRoom(r, true));
    for (const r of this.rooms.values()) {
      const def = this.man.rooms[r.id]; if (!decks.includes(def.deck) || r.id === 'ext' || !r.loaded) continue;
      const b = def.box; cc.position.copy(b2t([(b[0] + b[1]) / 2, (b[2] + b[3]) / 2, b[4] + 1.5])); this.assignLights(r.id, cc.position, new Set([r.id]));
      cc.update(this.r, this.scene);
      r.env?.dispose(); r.env = this.pmrem.fromCubemap(rt.texture).texture;
      for (const m of r.mats) { m.envMap = r.env; m.needsUpdate = true; }
    }
    const ext = this.rooms.get('ext'); const cock = this.rooms.get('cockpit');
    if (ext && cock?.env) for (const m of ext.mats) { m.envMap = cock.env; m.needsUpdate = true; }
    this.glassM.envMap = cock?.env ?? null;
    this.scene.remove(cc); rt.dispose(); this.lightT = 0;
    this.rooms.forEach((r) => this.showRoom(r, saved.get(r.id) ?? true));
  }
  private showRoom(r: Room, on: boolean) { if (r.vis === on) return; r.vis = on; for (const o of r.objs) o.visible = on; }

  private buildPost() {
    const r = this.r; const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.composer?.dispose(); this.gtao?.dispose(); this.gtao = null;
    const c = (this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 0 })));
    c.addPass(new RenderPass(this.scene, this.cam));
    if (this.quality === 'high') {
      const g = (this.gtao = new GTAOPass(this.scene, this.cam, w, h));
      g.updateGtaoMaterial({ radius: 0.5, distanceExponent: 1.6, thickness: 1.4, scale: 1.1, samples: 16 }); g.updatePdMaterial({ radius: 6, rings: 2, samples: 12 }); g.blendIntensity = 1.0; c.addPass(g);
    }
    c.addPass(new ShaderPass(Sanitize));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.5, 0.6, 0.9); c.addPass(this.bloom);
    c.addPass(new OutputPass());
    this.grade = new ShaderPass(Grade); c.addPass(this.grade);
    if (this.quality === 'high') c.addPass(new SMAAPass());
  }

  // ------------------------------------------------------------------ rooms / visibility
  private roomAt(x: number, y: number, z: number) {
    let best = '', bv = 1e9;
    for (const [id, d] of Object.entries(this.man.rooms)) {
      if (id === 'ext') continue; const b = d.box;
      if (x >= b[0] - 0.08 && x <= b[1] + 0.08 && y >= b[2] - 0.08 && y <= b[3] + 0.08 && z >= b[4] - 0.4 && z <= b[5]) { const v = (b[1] - b[0]) * (b[3] - b[2]); if (v < bv) { bv = v; best = id; } }
    }
    return best;
  }
  private neighbours(id: string) {
    const s = new Set<string>([id]);
    for (const d of this.man.doors) { if (d.room === id) s.add(d.room2); if (d.room2 === id) s.add(d.room); }
    for (const a of this.man.anchors) if (a.kind === 'link') { const to = ((a as unknown as { rooms?: string[] }).rooms ?? (a.to ? [String(a.to)] : [])); if (a.room === id || to.includes(id)) { s.add(a.room); to.forEach((x) => s.add(x)); } }
    return s;
  }
  private updateRoom(force = false) {
    const id = this.roomAt(this.P[0], this.P[1], this.P[2] + 0.3) || this.room || 'living';
    if (id === this.room && !force) return;
    this.room = id; this.data.room = id;
    const vis = this.neighbours(id); for (const n of [...vis]) for (const m of this.neighbours(n)) if (this.man.rooms[m]?.deck === this.man.rooms[id]?.deck) vis.add(m);
    let glass = false; for (const v of vis) if (this.rooms.get(v)?.glass) glass = true;
    if (glass) vis.add('ext');
    this.vis = vis; this.rooms.forEach((r) => this.showRoom(r, vis.has(r.id)));
    for (const o of this.fxObjs) o.visible = vis.has(String(o.userData.room));
    this.glassVis = glass; this.sky.visible = glass || this.magenta; this.planet.visible = glass && !this.magenta; if (this.rocks) this.rocks.group.visible = glass;
    this.audio.setRoom(this.man.rooms[id]?.audio ?? ''); this.hooks.room(this.man.rooms[id]?.name ?? '');
  }

  // ------------------------------------------------------------------ moods
  setMood(m: SMood) { this.moodId = m; this.audio.setMood(m === 'alarm' ? 'alarm' : m === 'launch' ? 'launch' : m); this.data.mood = m; this.data.moodLabel = SMOODS[m].label; }
  private applyMood(snap = false, dt = 0) {
    const d = SMOODS[this.moodId]; const k = snap ? 1 : 1 - Math.exp(-dt * 2.2); const c = this.cur; const t = this.t;
    let g = d.G; if (this.moodId === 'alarm') g *= 0.35 + 0.65 * Math.max(0, Math.sin(t * 3.4));
    c.R += (d.R - c.R) * k; c.G += (g - c.G) * (this.moodId === 'alarm' ? 1 : k); c.B += (d.B - c.B) * k; c.A += (d.A - c.A) * k; c.exp += (d.exp - c.exp) * k;
    c.lamp.lerp(this.col(d.lamp), k); c.strip.lerp(this.col(d.strip), k); c.neon.lerp(this.col(d.neon), k);
    const PI = Math.PI;
    for (const r of this.rooms.values()) {
      if (!r.vis && !snap) continue;
      let fl = 1; if (r.flickOn) { if (Math.random() < dt * 3) r.flick = Math.random() < 0.35 ? 0.05 + Math.random() * 0.4 : 1; fl = r.flick; }
      const u = r.u.G;
      u[0].value.set(c.lamp.r, c.lamp.g, c.lamp.b).multiplyScalar(c.R * PI);
      u[1].value.set(c.strip.r, c.strip.g, c.strip.b).multiplyScalar(c.G * PI);
      u[2].value.setScalar(c.B * PI); if (this.moodId === 'alarm') u[2].value.set(1, 0.5, 0.45).multiplyScalar(c.B * PI);
      u[3].value.setScalar(c.A * PI * fl * (1 - 0.8 * (this.shutR.get(r.id) ?? 0)));
      for (const e of r.em) {
        const lv = e.grp === 'R' ? c.R : e.grp === 'G' ? c.G : e.grp === 'B' ? c.B : c.A * fl;
        const tint = e.grp === 'R' ? c.lamp : e.grp === 'G' && (e.name === 'e_strip' || e.name === 'e_floor') ? c.strip : e.grp === 'G' && e.name === 'e_neon' ? c.neon : null;
        e.m.color.copy(e.col); if (tint) e.m.color.multiply(tint); e.m.color.multiplyScalar(0.15 + lv * (e.grp === 'R' ? 1.0 : e.grp === 'G' ? 0.7 : 1.5));
      }
    }
    this.r.toneMappingExposure = c.exp; this.screens.setLevel(Math.min(1.2, 0.55 + c.B * 0.6) * (this.flight?.out.scr ?? 1));
    for (const f of this.flows) f.uniforms.uLvl.value = 0.5 + c.A * 0.5;
  }

  // ------------------------------------------------------------------ input
  private bind() {
    const el = this.r.domElement;
    addEventListener('keydown', this.onKey); addEventListener('keyup', this.onKey); el.addEventListener('pointerdown', this.onDown); addEventListener('pointerup', this.onUp); addEventListener('pointermove', this.onMove);
    el.addEventListener('contextmenu', this.onCtx); document.addEventListener('pointerlockchange', this.onLock); document.addEventListener('visibilitychange', this.onVis); addEventListener('blur', this.onBlur);
    el.addEventListener('mousedown', this.onMouse); addEventListener('mouseup', this.onMouse);
  }
  private onCtx = (e: Event) => e.preventDefault();
  private onMouse = (e: MouseEvent) => { if (e.button === 2) this.zoomOn = e.type === 'mousedown'; };
  private onBlur = () => { this.keys.clear(); this.zoomOn = false; };
  private onVis = () => { this.paused = document.hidden; if (!this.paused) this.clock.getDelta(); };
  private onLock = () => { const was = this.locked; this.locked = document.pointerLockElement === this.r.domElement; if (was && !this.locked) this.lastUnlock = performance.now(); this.hooks.lock(this.locked); };
  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (e.type === 'keyup') { this.keys.delete(e.code); return; }
    this.keys.add(e.code); this.audio.resume();
    if (!e.repeat) { if (e.code === 'KeyF' || e.code === 'KeyE') this.use(); if (e.code === 'KeyB') this.toggleShutters(); if (e.code === 'KeyG' && this.pilot) this.autoStart(); if (e.code === 'KeyJ' && this.pilot) this.autoJump(); }
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  };
  private onMove = (e: PointerEvent) => {
    const s = this.zoom > 0.5 ? 0.6 : 1;
    if (this.locked) this.look(e.movementX, e.movementY, 0.0022 * s);
    else if (this.drag) { this.look(e.clientX - this.drag.x, e.clientY - this.drag.y, 0.0042 * s); this.drag = { x: e.clientX, y: e.clientY }; }
  };
  private look(dx: number, dy: number, s: number) {
    if (Math.abs(dx) > 300 || Math.abs(dy) > 300) return;
    this.yaw -= dx * s; this.pitch = Math.max(-1.4, Math.min(1.35, this.pitch - dy * s));
    if (this.seat) { const y0 = Number(this.seat.yaw ?? 0); const lim = this.seat.kind === 'bunk' ? 1.2 : 1.9; this.yaw = y0 + Math.max(-lim, Math.min(lim, this.yaw - y0)); }
  }
  private onDown = (e: PointerEvent) => { this.audio.resume(); if (e.button === 0 && this.locked && this.aim) { this.ctlUse(this.aim.id); return; } if (e.button === 0 && this.locked && !this.seat) { if (this.grab.pick(this.cam)) this.audio.grab(true); return; } if (e.button !== 0 || this.locked) return; this.drag = { x: e.clientX, y: e.clientY }; this.downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; };
  private onUp = (e: PointerEvent) => { if (e.button === 0 && this.grab.held) { this.grab.release(1); this.audio.grab(false); } const d = this.downAt; this.drag = null; this.downAt = null; if (!d || this.locked) return; if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5 && performance.now() - d.t < 350) this.requestLock(); };
  requestLock() { if (!this.lockOK) return; const el = this.r.domElement as unknown as { requestPointerLock(o?: unknown): Promise<void> | void }; try { const p = el.requestPointerLock({ unadjustedMovement: true }); if (p && 'catch' in p) p.catch(() => { try { const q = el.requestPointerLock(); if (q && 'catch' in q) q.catch(() => (this.lockOK = false)); } catch { this.lockOK = false; } }); } catch { this.lockOK = false; } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }

  /** F / E: sit, lie, stand up, or trigger the nearest interactable */
  use() {
    if (this.aim) { this.ctlUse(this.aim.id); this.setPrompt(); return; }
    if (this.seat) { const st = this.seat.stand as V3 | undefined; this.seatFrom.copy(this.camBase); if (st) { const f = this.nav.nearest(st[0], st[1], st[2] + 0.05) ?? [st[0], st[1], st[2]]; /* v4.1: stand z = room floor (upper bunks used to snap onto the lower mattress / ceiling) */ this.P = [f[0], f[1], f[2]]; } this.seat = null; this.seatT = 0; this.audio.seat(false); this.arms?.set(null); this.setPrompt(); return; }
    const n = this.near; if (!n) return;
    if (n.kind === 'seat' || n.kind === 'bunk') { this.seatFrom.copy(this.camBase); this.seat = n; this.seatT = 0; this.yaw = Number(n.yaw ?? 0); this.pitch = n.kind === 'bunk' ? 0.5 : -0.1; this.audio.seat(true); this.arms?.set(n.label); if (this.arms?.rigs.some((r) => r.seat === n.label)) for (const a of this.acts) if (a.id === 'ovh_drop') a.target = 0; /* v4.1: drop MFDs fold up while the arm MFDs are out (they share the overhead space) */ if (this.grab.held) this.grab.release(0.2); }
    else if (n.kind === 'door') { const d = this.doors.get(String(n.target)); if (d && !d.def.locked) { d.target = d.target > 0.5 ? 0 : 1; this.audio.doorAt([d.c.x, d.c.y, d.c.z], d.target > 0.5, true); } }
    else if (n.kind === 'locked') { this.audio.click(); this.hooks.deck(String(n.label)); }
    else if (n.kind === 'act') { let open = false; for (const a of this.acts) if (a.id === n.target) { a.target = a.target > 0.5 ? 0 : 1; open = a.target > 0.5; } const ip = b2t(n.p);
      if (n.sound === 'hatch') this.audio.hatch([ip.x, ip.y, ip.z]); else if (String(n.target).startsWith('ovh')) { this.audio.button([ip.x, ip.y, ip.z], open); this.audio.arms(open); } else this.audio.locker(open, [ip.x, ip.y, ip.z]); }
    else if (n.kind === 'fun') this.fun(n);
    else if (n.kind === 'shutter') this.toggleShutters();
    this.setPrompt();
  }
  toggleShutters() { this.shipAct({ sw: this.flight.st.sw ^ SW.SHUT }); this.audio.button(null, true); }
  private setShutters(v: number) { if (v === this.shutterT) return; this.shutterT = v; for (const a of this.acts) if (a.kind === 'shutter') a.target = this.shutterT; this.audio.shutter(this.shutterT < 0.5); }
  /** v4 fun interactables: coffee, flush, shower, radio, light switch */
  private fun(n: InteractDef) {
    const v = b2t(n.p); const p: [number, number, number] = [v.x, v.y, v.z]; const fx = String(n.fx ?? ''); const key = fx + JSON.stringify(n.p);
    if (fx === 'coffee') this.audio.coffee(p);
    else if (fx === 'flush') this.audio.flush(p);
    else if (fx === 'light') { const r = String(n.lroom ?? this.room); const off = !this.lightOff.has(r); if (off) this.lightOff.add(r); else this.lightOff.delete(r); this.audio.light(!off, p); }
    else if (fx === 'radio' || fx === 'shower') { const on = !this.funOn.has(key); if (on) this.funOn.add(key); else this.funOn.delete(key); const hp = n.head ? b2t(n.head as V3) : v; this.audio.loop(key, on, [hp.x, hp.y, hp.z], fx);
      if (fx === 'shower') this.showerOn = on ? hp : null; }
  }
  private showerOn: THREE.Vector3 | null = null;
  private seatEye(it: InteractDef): V3 { const ey = it.eye as V3 | undefined; const sp = it.p; return ey ? [ey[0], ey[1], ey[2]] : [sp[0], sp[1], sp[2] + 0.62]; }
  private setPrompt() {
    let p = '';
    if (this.aim) p = `F · ${this.aim.label(this.flight.st)}`;
    else if (this.seat) p = this.seat.kind === 'bunk' ? 'F · KALK' : 'F · KALK';
    else if (this.near) { const n = this.near; const on = (n.kind === 'act' && this.acts.some((a) => a.id === n.target && a.target > 0.5)) || (n.kind === 'door' && (this.doors.get(String(n.target))?.target ?? 0) > 0.5) || (n.kind === 'fun' && (this.funOn.has(String(n.fx) + JSON.stringify(n.p)) || (n.fx === 'light' && this.lightOff.has(String(n.lroom ?? this.room))))); p = `F · ${on && n.label_on ? String(n.label_on) : n.label}`; }
    if (p !== this.prompt) { this.prompt = p; this.hooks.prompt({ key: p ? 'F' : '', text: p.slice(4) }); }
  }

  // ------------------------------------------------------------------ simulation
  private step(dt: number) {
    const k = this.keys; const run = k.has('ShiftLeft') || k.has('ShiftRight');
    const target = new THREE.Vector3();
    if (this.seat) { const sp = this.seat.p; const ey = this.seat.eye as V3 | undefined; b2t(this.seatEye(this.seat), target); if (ey === undefined && this.seat.kind === 'bunk') b2t(sp, target); this.bob *= 0.9; }  // low stool seats (engineer): use the authored eye height
    else {
      const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      const sd = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
      const sp = (run ? 2.7 : 1.45) * (this.zoom > 0.5 ? 0.6 : 1);
      const fx = -Math.sin(this.yaw), fy = Math.cos(this.yaw); const rx = fy, ry = -fx;
      let mx = fx * f + rx * sd, my = fy * f + ry * sd; const L = Math.hypot(mx, my); const moving = L > 0 && this.seatT >= 1;
      if (moving) {
        mx = (mx / L) * sp * dt; my = (my / L) * sp * dt; const z0 = this.P[2];
        const n = Math.ceil(Math.hypot(mx, my) / 0.04); let ok = false;
        for (let i = 0; i < n; i++) ok = this.nav.move(this.P, mx / n, my / n) || ok;
        if (ok) { this.stepPh += dt * (run ? 9.5 : 6.8) * (Math.abs(this.P[2] - z0) > 0.05 ? 1.2 : 1); if (this.stepPh > Math.PI) { this.stepPh -= Math.PI; this.audio.step(run); } }
      }
      if (Number.isNaN(this.nav.floorAt(this.P[0], this.P[1], this.P[2]))) { const nn = this.nav.nearest(this.P[0], this.P[1], this.P[2]); if (nn) this.P = [nn[0], nn[1], nn[2]]; }
      this.bob += ((moving ? 1 : 0) - this.bob) * Math.min(1, dt * 8);
      const ez = this.P[2] + this.eyeH; this.eyeZ += (ez - this.eyeZ) * Math.min(1, dt * 12);
      b2t([this.P[0], this.P[1], this.eyeZ], target);
      // nearest interactable (in front, within reach)
      let best: InteractDef | null = null, bd = 1.25;
      for (const it of this.man.interact) {
        const ip = (it.at as V3) ?? it.p; const dx = ip[0] - this.P[0], dy = ip[1] - this.P[1], dz = ip[2] - (this.P[2] + 1.0);
        const dist = Math.hypot(dx, dy); if (dist > bd || Math.abs(dz) > 1.2) continue;
        const facing = (dx * fx + dy * fy) / Math.max(dist, 1e-3); if (dist > 0.5 && facing < 0.3) continue;
        bd = dist; best = it;
      }
      if (best !== this.near) this.near = best;
    }
    this.setPrompt();
    if (this.seatT < 1) { this.seatT = Math.min(1, this.seatT + dt * 2.0); const s = this.seatT * this.seatT * (3 - 2 * this.seatT); this.camBase.copy(this.seatFrom).lerp(target, s); }
    else this.camBase.copy(target);
    const bobY = Math.sin(this.stepPh * 2) * 0.016 * this.bob, bobX = Math.cos(this.stepPh) * 0.011 * this.bob;
    this.cam.position.copy(this.camBase); this.cam.position.y += bobY; this.cam.position.x += bobX * Math.cos(this.yaw); this.cam.position.z -= bobX * Math.sin(this.yaw);
    if (this.moodId === 'launch') this.shake = Math.min(1, this.shake + dt * 0.3); else this.shake = Math.max(0, this.shake - dt);
    { const fo = this.flight.out; const [sy, sp, sr] = this.flight.shakeRot(fo.shake + this.shake * 0.6); this.cam.rotation.set(this.pitch + sp, this.yaw + sy, sr); }
    // v5: aimed cockpit control (crosshair), pilot throttle on W/S
    this.aim = this.room === 'cockpit' && this.seatT >= 1 ? this.panel.pick(this.cam) : null;
    if (this.pilot) { const d = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0); if (d && running(this.flight.ph)) { const th = Math.max(0, Math.min(1, this.flight.st.th + d * dt * 0.4)); if (th !== this.flight.st.th) { this.flight.st.th = th; this.thDirty = true; } } }
    if (this.thDirty && performance.now() - this.thSendT > 250) { this.thDirty = false; this.thSendT = performance.now(); this.net?.pushShip(this.flight.st as unknown as Record<string, unknown>); }
    // right-mouse zoom
    this.zoom += ((this.zoomOn ? 1 : 0) - this.zoom) * Math.min(1, dt * 9);
    const fov = this.fov - 22 * this.zoom + this.flight.out.fov; if (Math.abs(this.cam.fov - fov) > 0.01) { this.cam.fov = fov; this.cam.updateProjectionMatrix(); }
    this.updateRoom();
  }
  private doorsStep(dt: number) {
    for (const d of this.doors.values()) {
      const p = d.def.p; const dz = this.P[2] - (p[2] - 1.0);
      const near = Math.hypot(this.P[0] - p[0], this.P[1] - p[1]) < 1.75 && Math.abs(dz) < 1.2;
      const tgt = d.def.locked ? 0 : (this.flight.st.sw & SW.DOORS) ? 1 : (d.def.auto ? (near ? 1 : 0) : d.target);
      if (tgt !== d.target || (tgt === 1 && d.open === 0) ) { if (tgt !== d.target) this.audio.doorAt([d.c.x, d.c.y, d.c.z], tgt === 1, d.def.heavy); d.target = tgt; }
      const sp = d.def.heavy ? 0.9 : 1.7; const prev = d.open;
      d.open = tgt > d.open ? Math.min(1, d.open + dt * sp) : Math.max(0, d.open - dt * sp * 0.8);
      if (d.open !== prev || !d.moving) {
        const e = d.open * d.open * (3 - 2 * d.open);
        for (const l of d.leaves) {
          if (l.axis && l.q0) { l.o.quaternion.copy(l.q0).premultiply(new THREE.Quaternion().setFromAxisAngle(l.axis, e * (l.amt ?? 1.6))); }
          else l.o.position.copy(l.base).addScaledVector(l.slide, e);
        }
        d.moving = true;
      }
      if (d.idx >= 0) this.nav.doorOpen[d.idx] = d.open;
      const st = this.data.doors[d.def.id]; if (st) st.open = d.open;
      const col = d.def.locked ? [1, 0.12, 0.06] : d.open > 0.05 ? [0.2, 1, 0.35] : [1, 0.6, 0.12];
      const blink = d.open > 0.05 && d.open < 0.95 ? (Math.sin(this.t * 18) > 0 ? 2.4 : 0.4) : 2.0;
      for (const m of d.lights) m.color.setRGB(col[0] * blink, col[1] * blink, col[2] * blink);
    }
  }
  private actsStep(dt: number) {
    const q = new THREE.Quaternion(); const sh = new Map<string, [number, number]>();
    for (const a of this.acts) {
      if (a.kind === 'spin') { a.v += dt * a.spd * (this.moodId === 'launch' ? 2 : 1); q.setFromAxisAngle(a.axis, a.v * Math.PI * 2); a.o.quaternion.copy(a.baseQ).premultiply(q); continue; }
      const sp = a.kind === 'shutter' ? 0.45 : 1.2; const prev = a.v;
      if (a.kind === 'shutter') { const z = sh.get(a.room) ?? [0, 0]; z[0] += a.v; z[1]++; sh.set(a.room, z); }
      a.v = a.target > a.v ? Math.min(1, a.v + dt * sp) : Math.max(0, a.v - dt * sp);
      if (a.v === prev) continue;
      const e = a.v * a.v * (3 - 2 * a.v);
      if (a.kind === 'hinge' || a.kind === 'drop') { q.setFromAxisAngle(a.axis, e * a.amt); a.o.quaternion.copy(a.baseQ).premultiply(q); }
      else { const s = (a.o.userData.slide as number[]) ?? [0, 0, 0]; a.o.position.copy(a.base).add(new THREE.Vector3(s[0], s[2], -s[1]).multiplyScalar(e)); }
    }
    for (const [k, z] of sh) this.shutR.set(k, z[0] / z[1]);
  }
  /** fill the spot-light pool for a room: its own lamps first (2 nearest R lamps cast shadows), then neighbours; per-room masks keep light inside its room */
  private assignLights(roomId: string, at: THREE.Vector3, rooms: Set<string>) {
    const cand: { d: number; l: Manifest['lights'][number] }[] = [];
    this.r.shadowMap.needsUpdate = true;   // v4.1: pool lights move -> refresh shadow maps now (stale maps from the previous room blacked out floors/sofa)
    for (const l of this.man.lights) { if (l.room === 'ext' || !rooms.has(l.room)) continue; cand.push({ d: b2t(l.loc).distanceToSquared(at) + (l.room === roomId || (roomId === 'cockpit' && String((l as { name?: string }).name ?? '').startsWith('stl_')) ? 0 : 400), l }); }   // v4.1: stairwell lamps also light the flight when seen from the cockpit landing
    cand.sort((a, b) => a.d - b.d);
    const sh = cand.filter((c) => c.l.grp === 'R' && c.l.room === roomId).slice(0, NSHADOW); const rest = cand.filter((c) => !sh.includes(c));
    const order: (typeof cand[number] | null)[] = [...sh]; while (order.length < NSHADOW) order.push(null); order.push(...rest);
    this.pool.forEach((pl, i) => {
      const c = order[i] ?? null; const l = c?.l ?? null; this.poolL[i] = l; if (!l) { pl.intensity = 0; return; }
      const ld = l as unknown as { axis_n?: number[]; kind: string; spot?: number[] | null; size?: number[] };
      const n = ld.axis_n ?? [0, 0, -1]; b2t(l.loc, pl.position); const dn = b2t(n).normalize(); pl.position.addScaledVector(dn, 0.07);
      pl.target.position.copy(pl.position).add(dn); pl.target.updateMatrixWorld();
      pl.angle = ld.kind === 'SPOT' ? Math.min(1.2, (ld.spot?.[0] ?? 1.2) * 0.5 + 0.15) : ld.kind === 'POINT' ? 1.5 : 1.32; pl.penumbra = 0.9;
      pl.distance = l.grp === 'R' ? 7.5 : 4.5;
    });
    for (const r of this.rooms.values()) { const a = r.u.lmask.value; for (let i = 0; i < NPOOL; i++) { const l = this.poolL[i]; a[i] = l && (l.room === r.id || (r.id === 'ext' && l.room === 'cockpit')) ? 1 : 0; } }
    this.lightLevels();
  }
  /** intensities from mood (R cabin lamps, G strips/neon, A special) */
  private lightLevels(fl?: Map<string, number>) {
    const c = this.cur;
    this.pool.forEach((pl, i) => {
      const l = this.poolL[i]; if (!l) { pl.intensity = 0; return; }
      const f = fl?.get(l.room) ?? 1; const pw = (this.flight.st.sw & SW.POWER) !== 0; const off = (this.lightOff.has(l.room) || !pw) && (l.grp === 'R' || l.grp === 'G') ? 0.05 : l.grp === 'R' || l.grp === 'G' ? this.flight.out.flick : 1;
      const lv = l.grp === 'R' ? c.R : l.grp === 'G' ? c.G : l.grp === 'B' ? c.B : c.A * f;
      pl.color.setRGB(l.color[0], l.color[1], l.color[2]); if (l.grp === 'R') pl.color.multiply(c.lamp); else if (l.grp === 'G') pl.color.multiply(c.strip);
      const gain = (ROOM_GAIN[l.room] ?? 1) * (l.grp === 'R' ? 1 : l.grp === 'G' ? 0.35 : 0.8);
      pl.intensity = off * Math.min(l.grp === 'R' ? 22 : 5, l.energy * LK * gain) * lv * (1 - 0.6 * (this.shutR.get(l.room) ?? 0) * (l.grp === 'A' ? 1 : 0));
    });
    this.hemi.intensity = 0.08 + 0.12 * c.R + (this.flight.ph === 'jump' ? 0.35 : 0); this.hemi.color.setHex(this.flight.ph === 'jump' ? 0x8fb4ff : 0xb8c4d0);
  }
  private flMap = new Map<string, number>();
  private colC = new Map<string, THREE.Color>(); private col(h: string) { let c = this.colC.get(h); if (!c) { c = new THREE.Color(h); this.colC.set(h, c); } return c; }
  private lightsStep(dt: number) {
    this.lightT -= dt; if (this.lightT <= 0) { this.lightT = 0.35; this.assignLights(this.room, this.cam.position, this.vis); }
    const fl = this.flMap; fl.clear(); for (const r of this.rooms.values()) if (r.flickOn) fl.set(r.id, r.flick); this.lightLevels(fl);
    const d = new THREE.Vector3(); this.cam.getWorldDirection(d); this.audio.listener(this.cam.position.x, this.cam.position.y, this.cam.position.z, d.x, d.y, d.z);
  }
  private animate(dt: number) {
    const t = this.t;
    this.steam?.update(dt, this.vis); this.dust.update(t, this.cam.position, SMOODS[this.moodId].dust);
    for (const f of this.flows) f.uniforms.uT.value = t * (this.moodId === 'launch' ? 2 : 1);
    for (const h of this.holos) { const s = h.userData.spin as THREE.Object3D; s.rotation.y = t * 0.4; s.position.y = Math.sin(t * 1.3) * 0.01; }
    for (const b of this.blinks) { const on = Math.sin(t * 3 * b.rate + b.ph) > 0.2 ? 2.2 : 0.15; b.m.color.copy(b.col).multiplyScalar(this.moodId === 'alarm' ? (Math.sin(t * 6) > 0 ? 2.6 : 0.1) : on); }
    this.rocks?.update(dt, this.flight.speed * dt); this.sunV.value.copy(this.sunW).transformDirection(this.cam.matrixWorldInverse);
    this.data.t = t; this.screens.tick(this.data, this.vis, 2);
    this.audio.tick(dt);
  }
  private dataNow() { this.data.t = this.t; return this.data; }

  private loop = () => {
    if (this.dead) return; this.raf = requestAnimationFrame(this.loop); if (this.paused) return;
    const dt = Math.min(0.1, this.clock.getDelta()); this.t += dt;
    this.flightFrame(dt);
    this.doorsStep(dt); this.actsStep(dt); this.step(dt); this.cam.updateMatrixWorld(); this.grab.update(dt, this.cam); this.arms?.update(dt, this.data, this.room === 'cockpit'); this.animate(dt); this.applyMood(false, dt); this.lightsStep(dt);
    this.grade.uniforms.uTime.value = this.t;
    if (this.net) {
      const sk = this.seat ? (this.seat.kind === 'bunk' ? 'bunk' : 'seat') : '';
      const px = this.seat ? this.camBase.x : this.P[0], py = this.seat ? -this.camBase.z : this.P[1], pz = this.seat ? this.camBase.y - 1.2 : this.P[2];
      this.net.publish({ x: px, y: py, z: pz, yaw: this.yaw, s: sk, room: this.room }, performance.now()); this.net.update(this.vis); this.netProps();
    }
    this.shadowN = (this.shadowN + 1) % 3; if (this.shadowN === 0) this.r.shadowMap.needsUpdate = true;
    this.r.info.reset(); this.composer.render();
    this.fpsN++; this.fpsT += dt;
    if (this.fpsT > 0.5) {
      const fps = Math.round(this.fpsN / this.fpsT); this.hooks.stats(fps, this.r.info.render.calls, this.r.info.render.triangles); this.fpsN = 0; this.fpsT = 0;
      if (this.auto) { if (fps < 40) this.slow++; else this.slow = Math.max(0, this.slow - 1); if (this.slow > 4 && this.dpr > 1) { this.slow = 0; this.dpr = Math.max(1, this.dpr - 0.25); this.resize(); } else if (this.slow > 8 && this.quality === 'high') { this.slow = 0; this.quality = 'low'; this.buildPost(); this.resize(); } }
    }
  };
  private resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    if (!this.dpr || (this.dpr === 1 && !this.composer)) this.dpr = this.quality === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    this.r.setPixelRatio(this.dpr); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    if (this.composer) { this.composer.setPixelRatio(this.dpr); this.composer.setSize(w, h); this.bloom.resolution.set(w, h); this.gtao?.setSize(w * this.dpr, h * this.dpr); }
  }
  setQuality(q: 'auto' | Quality) { this.auto = q === 'auto'; this.quality = q === 'low' ? 'low' : 'high'; this.dpr = this.quality === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : 1; if (this.composer) { this.buildPost(); this.resize(); } }
  setData(d: Partial<ShipData>) { Object.assign(this.data, d); }
  pauseExt(on: boolean) { this.paused = on; this.audio.pause(on); if (!on) this.clock.getDelta(); }
  /** QC (?qc): place the player (blender coords, feet z) and view */
  qcPose(x: number, y: number, z: number, yaw: number, pitch: number) { this.seat = null; this.seatT = 1; this.P = [x, y, z]; this.eyeZ = z + this.eyeH; this.yaw = yaw; this.pitch = pitch; this.updateRoom(true); }
  qcCam(x: number, y: number, z: number, yaw: number, pitch: number, fov = 72) { this.qcPose(x, y, z - this.eyeH, yaw, pitch); this.fov = fov; }
  qcKey(code: string, down: boolean) { if (down) this.keys.add(code); else this.keys.delete(code); }
  get qcState() { return { mp: this.net?.debug ?? null, P: [...this.P], room: this.room, vis: [...this.vis], seat: this.seat?.label ?? '', near: this.near?.label ?? '', doors: Object.fromEntries([...this.doors].map(([k, d]) => [k, Math.round(d.open * 100) / 100])), calls: this.r.info.render.calls, tris: this.r.info.render.triangles, lower: !!this.rooms.get('vest')?.loaded, zoom: this.zoom, audio: this.audio.state, alog: this.audio.log.slice(-12).map((x) => x.ev), arms: this.arms?.state, props: this.grab.props.length, held: this.grab.held?.id ?? '', lightOff: [...this.lightOff], flight: { ph: this.flight?.ph, el: Math.round((this.flight?.el ?? 0) * 10) / 10, th: this.flight?.st.th, loc: this.flight?.loc, sw: this.flight?.st.sw, pd: this.flight?.st.pd, speed: Math.round(this.flight?.speed ?? 0), shake: Math.round((this.flight?.out.shake ?? 0) * 100) / 100 }, aim: this.aim?.id ?? '', prompt: this.prompt, shutter: this.shutterT, mood: this.moodId, propKeys: this.propKeys.size }; }
  get lowerReady() { return this.lowerP; }
  /** QC: use a cockpit control directly / pilot keys */
  qcCtl(id: CtlId) { this.ctlUse(id); }
  qcSeat(label: string) { const it = this.man.interact.find((i) => i.label === label); if (it) { this.near = it; this.seat = null; this.use(); } }
  qcAim(id: CtlId) { const c = this.panel.ctls.find((x) => x.id === id); if (!c) return null; const w = c.hit.getWorldPosition(new THREE.Vector3()); return [w.x, w.y, w.z]; }
  setLook(r: string, c: number) { this.lookA = { r, c }; this.net?.setLook(r, c); }

  // ------------------------------------------------------------------ v5 flight / controls / shared ship state
  private flightFrame(dt: number) {
    const fo = this.flight.update(dt, this.now(), this.glassVis && !this.magenta);
    if (this.flight.loc !== this.locNow) this.applyLoc(this.flight.loc);
    const L = LOCV[this.flight.loc] ?? LOCV[0]; const show = this.glassVis && !this.magenta && fo.skyGain > 0.3;
    this.planet.visible = show && L.planet > 0; if (this.rocks) this.rocks.group.visible = show && L.rocks;
    if (!this.magenta) { const sm = this.sky.material as THREE.ShaderMaterial; if (sm.uniforms?.uGain) sm.uniforms.uGain.value = Math.max(0.12, fo.skyGain) * L.gain; }
    this.grade.uniforms.uFlash.value = fo.flash * 0.85; this.grade.uniforms.uCA.value = 0.0003 + fo.ca;
    this.panel.update(dt, this.flight.st, this.t, running(this.flight.ph), this.flight.ph === 'boot');
    this.audio.flight(dt, fo.hum, Math.min(1, this.flight.speed / 260), this.flight.ph === 'jump');
    this.flT -= dt; if (this.flT <= 0) { this.flT = 0.2; const st = this.flight.st; this.hooks.flight?.({ ph: this.flight.ph, th: st.th, loc: LOCS[this.flight.loc] ?? '', pilot: this.pilot, armed: (st.sw & SW.ARM) !== 0, speed: Math.round(this.flight.speed), power: (st.sw & SW.POWER) !== 0, ready: (st.sw & (SW.POWER | SW.PUMP | SW.IGN)) === (SW.POWER | SW.PUMP | SW.IGN) }); }
  }
  private applyLoc(i: number) {
    this.locNow = i; const L = LOCV[i] ?? LOCV[0];
    this.sky.rotation.set(L.sky[0], L.sky[1], L.sky[2]);
    if (L.planet === 1) { this.planet.position.copy(new THREE.Vector3(0.62, 0.02, -0.78).normalize().multiplyScalar(1500)); this.planet.scale.setScalar(1); this.planet.rotation.set(0.32, 0.4, -0.38); }
    else if (L.planet === 2) { this.planet.position.copy(new THREE.Vector3(-0.7, 0.18, -0.69).normalize().multiplyScalar(1500)); this.planet.scale.setScalar(0.55); this.planet.rotation.set(-0.5, 1.4, 0.6); }
  }
  private flightStep(ev: string) {
    const m: Record<string, string> = { b_power: 'b_power', b_mfd: 'b_mfd', b_pump: 'b_pump', b_ign: 'b_ign', b_spool: 'b_spool', b_ready: 'b_ready', spool: 'spool', jump: 'jump', exit: 'exit', down: 'down' };
    if (m[ev]) this.audio.fx(m[ev]);
    if (ev === 'b_ready') this.hooks.deck('MOTORLAR HAZIR · W/S İTKİ · J SIÇRAMA');
    if (ev === 'exit') this.hooks.deck(`VARIŞ · ${LOCS[this.flight.loc] ?? ''}`);
  }
  /** apply a (full or partial) ship state and run the side effects of switch changes */
  private applyShip(p: Partial<ShipState>) {
    const prev = { ...this.flight.st }; this.flight.apply(p); const st = this.flight.st; const ch = prev.sw ^ st.sw;
    if (ch & SW.CABIN_OFF) for (const r of CABIN) { if (st.sw & SW.CABIN_OFF) this.lightOff.add(r); else this.lightOff.delete(r); }
    if (ch & SW.ALARM) { if (st.sw & SW.ALARM) { if (this.moodId !== 'alarm') this.preAlarm = this.moodId; this.setMood('alarm'); this.hooks.mood?.('alarm'); } else if (this.moodId === 'alarm') { this.setMood(this.preAlarm); this.hooks.mood?.(this.preAlarm); } }
    if (ch & SW.SHUT) this.setShutters(st.sw & SW.SHUT ? 1 : 0);
    const now = this.now();
    if (st.at !== prev.at && now - st.at < 8000) { this.audio.fx('pa'); this.hooks.deck(`GEMİ ANONSU · ${ANNOUNCE[st.an] ?? ''}`); }
    if (st.hn !== prev.hn && now - st.hn < 5000) this.audio.fx('horn');
    this.setPrompt();
  }
  private recvShip(v: Record<string, unknown> | null) {
    if (!v) return; const t = Number(v.t) || 0;
    const n = (k: string, d: number) => (typeof v[k] === 'number' ? (v[k] as number) : d);
    const ph = String(v.ph ?? 'off') as ShipState['ph'];
    if (t && this.now() - t > 30 * 60e3) return;   // stale session: keep the parked default
    this.applyShip({ ph, ts: n('ts', 0), th: n('th', 0), loc: n('loc', 0), pl: n('pl', 0), sw: n('sw', SW.POWER), pd: n('pd', 0), an: n('an', 0), at: n('at', 0), hn: n('hn', 0) });
  }
  private shipAct(p: Partial<ShipState>) { const s = { ...this.flight.st, ...p }; this.applyShip(s); this.net?.pushShip(s as unknown as Record<string, unknown>); }
  private ctlUse(id: CtlId) {
    const st = this.flight.st, now = this.now(), d = derive(st, now); const c = this.panel.ctls.find((x) => x.id === id); if (!c) return;
    const w = c.hit.getWorldPosition(new THREE.Vector3()); const wp: [number, number, number] = [w.x, w.y, w.z]; this.panel.press(c);
    const live = d.ph === 'boot' || running(d.ph);
    const down = () => ({ ph: 'down' as const, ts: now, th: 0 });
    const flip = (b: number, kill = false) => { const on = !(st.sw & b); this.audio.fx(c.kind === 'guard' ? 'guard' : 'sw', wp); if (c.kind === 'guard') setTimeout(() => this.audio.fx('sw', wp), 140); this.shipAct({ sw: st.sw ^ b, ...(kill && !on && live ? down() : {}) }); };
    switch (id) {
      case 'power': flip(SW.POWER, true); break;
      case 'pump': flip(SW.PUMP, true); break;
      case 'ign': flip(SW.IGN, true); break;
      case 'cabin': flip(SW.CABIN_OFF); break;
      case 'doors': flip(SW.DOORS); break;
      case 'alarm': flip(SW.ALARM); break;
      case 'shut': flip(SW.SHUT); break;
      case 'start': this.audio.fx('press', wp);
        if (live) this.shipAct(down());
        else if ((st.sw & (SW.POWER | SW.PUMP | SW.IGN)) === (SW.POWER | SW.PUMP | SW.IGN)) this.shipAct({ ph: 'boot', ts: now, th: 0 });
        else { this.audio.fx('err'); this.hooks.deck(!(st.sw & SW.POWER) ? 'ÖNCE ANA GÜÇ' : !(st.sw & SW.PUMP) ? 'ÖNCE SKARNİT POMPASI' : 'ÖNCE ÇEKİRDEK ATEŞLEME'); }
        break;
      case 'pd': this.audio.fx('knob', wp); this.shipAct({ pd: (st.pd + 1) % 3 }); break;
      case 'arm':
        if (!(st.sw & SW.ARM)) { this.audio.fx('guard', wp); this.shipAct({ sw: st.sw | SW.ARM }); }
        else if (d.ph === 'idle') { this.audio.fx('sw', wp); this.shipAct({ ph: 'jmp', ts: now, pl: d.loc, loc: (d.loc + 1) % LOCS.length, sw: st.sw & ~SW.ARM, th: Math.max(st.th, 0.3) }); }
        else { this.audio.fx('err'); this.hooks.deck(d.ph === 'spool' || d.ph === 'jump' || d.ph === 'exit' ? 'SIÇRAMA SÜRÜYOR' : 'SIÇRAMA İÇİN MOTORLAR ÇALIŞMALI'); }
        break;
      case 'thr': if (running(d.ph)) { this.audio.fx('lever', wp); this.shipAct({ th: st.th >= 0.99 ? 0 : Math.min(1, Math.round(st.th * 4 + 1) / 4) }); } else { this.audio.fx('err'); this.hooks.deck('ÖNCE MOTORLARI ÇALIŞTIR'); } break;
      case 'pa': this.audio.fx('press', wp); this.shipAct({ an: (st.an + 1) % ANNOUNCE.length, at: now }); break;
      case 'horn': this.audio.fx('press', wp); this.shipAct({ hn: now }); break;
    }
    this.setPrompt();
  }
  /** G (pilot): full start-up checklist with the switches animating one by one, or shutdown */
  private autoStart() {
    this.seqT.forEach((t) => clearTimeout(t)); this.seqT = [];
    const d = derive(this.flight.st, this.now());
    if (d.ph === 'boot' || running(d.ph)) { this.ctlUse('start'); return; }
    const steps: CtlId[] = []; const sw = this.flight.st.sw;
    if (!(sw & SW.POWER)) steps.push('power'); if (!(sw & SW.PUMP)) steps.push('pump'); if (!(sw & SW.IGN)) steps.push('ign'); steps.push('start');
    steps.forEach((id, i) => this.seqT.push(window.setTimeout(() => { if (!this.dead) this.ctlUse(id); }, 120 + i * 420)));
  }
  /** J (pilot): arm + jump */
  private autoJump() {
    const d = derive(this.flight.st, this.now()); if (d.ph !== 'idle') { this.audio.fx('err'); this.hooks.deck(running(d.ph) ? 'SIÇRAMA SÜRÜYOR' : 'ÖNCE MOTORLARI ÇALIŞTIR (G)'); return; }
    if (!(this.flight.st.sw & SW.ARM)) { this.ctlUse('arm'); this.seqT.push(window.setTimeout(() => { if (!this.dead) this.ctlUse('arm'); }, 500)); } else this.ctlUse('arm');
  }
  /** shared grab props: send my held/thrown props (10 Hz while moving, final rest pose), apply others' */
  private netProps() {
    const net = this.net; if (!net) return; const me = net.myId; const nowp = performance.now();
    this.grab.props.forEach((p, i) => {
      if (!p.key) { let k = (p.id || `g${i}`).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 36); if (this.propKeys.has(k)) k = `${k}_${i}`; p.key = k; this.propKeys.add(k); }
      const pend = this.propPend.get(p.key);
      if (pend) { this.propPend.delete(p.key);
        if (!p.held && !p.mine && this.now() - (Number(pend.t) || 0) < 24 * 3600e3) {
          const n = (k: string) => Number(pend[k]) || 0; const tp = new THREE.Vector3(n('x'), n('y'), n('z')); const tq = new THREE.Quaternion(n('qx'), n('qy'), n('qz'), n('qw')); if (tq.lengthSq() < 0.5) tq.identity(); tq.normalize();
          if (p.g.position.distanceTo(tp) > 3) { p.g.position.copy(tp); p.g.quaternion.copy(tq); p.rt = null; } else p.rt = { p: tp, q: tq };
          p.awake = false; p.v.set(0, 0, 0); p.spin.set(0, 0, 0); const h = String(pend.h ?? ''); p.lockT = h && h !== me ? nowp : 0;
        } }
      if (p.held) p.mine = true;
      if (!p.mine) return;
      const q = p.g.quaternion, g = p.g.position, r3 = (v: number) => Math.round(v * 1000) / 1000;
      const send = (h: string) => { p.sendT = nowp; net.pushProp(p.key!, { x: r3(g.x), y: r3(Math.max(-29, Math.min(29, g.y))), z: r3(g.z), qx: r3(q.x), qy: r3(q.y), qz: r3(q.z), qw: r3(q.w), h }); };
      if (p.held || p.awake) { if (nowp - (p.sendT ?? 0) > 100) send(p.held ? me : ''); }
      else { send(''); p.mine = false; }
    });
  }

  dispose() {
    this.net?.stop(); this.net = null;
    this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.unlock();
    const el = this.r.domElement;
    removeEventListener('keydown', this.onKey); removeEventListener('keyup', this.onKey); el.removeEventListener('pointerdown', this.onDown); removeEventListener('pointerup', this.onUp); removeEventListener('pointermove', this.onMove);
    el.removeEventListener('contextmenu', this.onCtx); el.removeEventListener('mousedown', this.onMouse); removeEventListener('mouseup', this.onMouse);
    document.removeEventListener('pointerlockchange', this.onLock); document.removeEventListener('visibilitychange', this.onVis); removeEventListener('blur', this.onBlur);
    this.seqT.forEach((t) => clearTimeout(t)); this.flight?.dispose(); this.panel?.dispose();
    this.audio.dispose(); this.rocks?.dispose();
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); const mats = (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) as THREE.Material[]; for (const mt of mats) mt.dispose(); });
    this.rooms.forEach((r) => { r.u.lm.value?.dispose(); r.u.mask.value?.dispose(); r.env?.dispose(); });
    this.screens.items.forEach((s) => s.tex.dispose()); this.lib?.dispose(); this.pmrem.dispose(); this.ktx.dispose();
    this.gtao?.dispose(); this.composer?.passes.forEach((p) => p.dispose?.()); this.composer?.dispose();
    this.r.renderLists.dispose(); this.r.dispose(); this.r.forceContextLoss(); el.remove();
  }
}
