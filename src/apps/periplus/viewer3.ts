// PERIPLUS v3 viewer: rendered 3D-scene panoramas as multires cube tiles + depth-mesh forward flight between stops.
// Blender world (X right, Y forward, Z up) -> three (X, Z, -Y). Yaw + = toward +X. Each stop pano is rendered facing its heading.
import * as THREE from 'three';

export interface Stop3 { id: string; base: string; wx: number; wy: number; ez: number; heading: number; hasDepth?: boolean }
export interface PanoHandle {
  setNode(n: Stop3): Promise<void>;
  step(n: Stop3, moveYaw: number, ms?: number, turn?: number): Promise<void>;
  look(yaw: number, pitch?: number): void;
  get yaw(): number; get pitch(): number; get fov(): number;
  project(yaw: number, pitch: number): { x: number; y: number; vis: boolean };
  setFov(f: number): void; snapshot(): string; dispose(): void;
}
const FACES = ['px', 'nx', 'py', 'ny', 'pz', 'nz'] as const;
const FACE = 2048, TILE = 512, LEVELS = [256, 512, 1024, 2048];
const DW = 512, DH = 256, SEG = 24;
function faceDir(f: string, u: number, v: number): [number, number, number] {
  switch (f) { case 'px': return [1, v, -u]; case 'nx': return [-1, v, u]; case 'py': return [u, 1, -v]; case 'ny': return [u, -1, v]; case 'pz': return [u, v, 1]; default: return [-u, v, -1]; }
}
const loadImg = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.decoding = 'async'; i.onload = () => res(i); i.onerror = rej; i.src = src; });

interface StopGfx { n: Stop3; canv: HTMLCanvasElement[]; tex: THREE.CanvasTexture[]; depth: Float32Array | null; mesh: THREE.Group | null; flat: THREE.Group | null; level: number; ready: Promise<void>; full: Promise<void>; dead: boolean }

export function createViewer(host: HTMLElement, opts: { reduce?: boolean; onframe?: () => void } = {}): PanoHandle {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement); renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b0b0c);
  const cam = new THREE.PerspectiveCamera(72, 1, 0.05, 400); cam.rotation.order = 'YXZ';
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const cache = new Map<string, StopGfx>();
  let cur: StopGfx | null = null;
  let yaw = 0, pitch = 0, fov = 72, tYaw = 0, tPitch = 0, tFov = 72; // yaw relative to current stop heading
  const P_MAX = 1.45;
  let fly: { a: StopGfx; b: StopGfx; t0: number; ms: number; res: () => void } | null = null;

  const w3 = (n: Stop3) => new THREE.Vector3(n.wx, n.ez, -n.wy);
  function buildGroup(g: StopGfx, displaced: boolean) {
    const grp = new THREE.Group();
    FACES.forEach((f, fi) => {
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      for (let r = 0; r <= SEG; r++) for (let c = 0; c <= SEG; c++) {
        const u = (c / SEG) * 2 - 1, v = 1 - (r / SEG) * 2;
        let [x, y, z] = faceDir(f, u, v); const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
        let d = 60;
        if (displaced && g.depth) { const yw = Math.atan2(x, -z), pt = Math.asin(y); const px = Math.min(DW - 1, Math.max(0, Math.floor((0.5 + yw / (2 * Math.PI)) * DW))); const py = Math.min(DH - 1, Math.max(0, Math.floor((0.5 - pt / Math.PI) * DH))); d = Math.min(90, Math.max(0.5, g.depth[py * DW + px])); }
        pos.push(x * d, y * d, z * d); uv.push((u + 1) / 2, (v + 1) / 2);
      }
      for (let r = 0; r < SEG; r++) for (let c = 0; c < SEG; c++) { const a = r * (SEG + 1) + c, b = a + 1, cc = a + SEG + 1, dd = cc + 1; idx.push(a, cc, b, b, cc, dd); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
      const m = new THREE.MeshBasicMaterial({ map: g.tex[fi], side: THREE.DoubleSide, transparent: true, depthWrite: false, depthTest: false });
      grp.add(new THREE.Mesh(geo, m));
    });
    grp.rotation.y = -g.n.heading; grp.position.copy(w3(g.n)); return grp;
  }
  function getStop(n: Stop3): StopGfx {
    let g = cache.get(n.id); if (g) return g;
    const canv = FACES.map(() => { const c = document.createElement('canvas'); c.width = c.height = FACE; return c; });
    const tex = canv.map((c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; });
    g = { n, canv, tex, depth: null, mesh: null, flat: null, level: -1, ready: Promise.resolve(), full: Promise.resolve(), dead: false };
    const gg = g;
    const drawLevel = async (lv: number) => {
      const size = LEVELS[lv], t = Math.max(1, size / TILE), span = FACE / t;
      await Promise.all(FACES.flatMap((f, fi) => Array.from({ length: t * t }, async (_, k) => {
        const i = Math.floor(k / t), j = k % t;
        try { const im = await loadImg(`${n.base}${f}_${lv}_${i}_${j}.webp`); if (gg.dead) return; gg.canv[fi].getContext('2d')!.drawImage(im, j * span, i * span, span, span); } catch { /* keep lower level */ }
      })));
      if (gg.dead) return; gg.level = lv; gg.tex.forEach((tx) => { tx.needsUpdate = true; if (gg !== cur) renderer.initTexture(tx); }); // pre-upload off-screen stops so the flight never stalls on uploads
    };
    const depthP = (n.hasDepth === false ? Promise.resolve<ArrayBuffer | null>(null) : fetch(`${n.base}depth.bin`).then((r) => (r.ok ? r.arrayBuffer() : null))).then((b) => { if (b) { const u16 = new Uint16Array(b); const f = new Float32Array(u16.length); for (let i = 0; i < u16.length; i++) f[i] = u16[i] / 100; gg.depth = f; } }).catch(() => {});
    g.ready = Promise.all([drawLevel(0).then(() => drawLevel(1)), depthP]).then(() => {});
    g.full = g.ready.then(() => drawLevel(2)).then(() => drawLevel(3));
    cache.set(n.id, g); return g;
  }
  function prune(keep: string[]) { for (const [id, g] of cache) if (!keep.includes(id) && g !== cur) { g.dead = true; g.tex.forEach((t) => t.dispose()); [g.mesh, g.flat].forEach((m) => m?.traverse((o) => { const me = o as THREE.Mesh; if (me.geometry) { me.geometry.dispose(); (me.material as THREE.Material).dispose(); } })); cache.delete(id); } }
  function showFlat(g: StopGfx) {
    scene.clear(); g.flat ??= buildGroup(g, false); g.flat.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial; if (m) m.opacity = 1; }); scene.add(g.flat);
    cam.position.copy(w3(g.n));
  }
  function resize() { const w = host.clientWidth || 1, h = host.clientHeight || 1; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  const ro = new ResizeObserver(resize); ro.observe(host); resize();
  let drag: { x: number; y: number; yaw: number; pitch: number } | null = null; const el = renderer.domElement;
  const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY, yaw: tYaw, pitch: tPitch }; el.setPointerCapture(e.pointerId); el.style.cursor = 'grabbing'; };
  const move = (e: PointerEvent) => { if (!drag) return; const k = (fov / (host.clientHeight || 1)) * (Math.PI / 180); tYaw = drag.yaw - (e.clientX - drag.x) * k; tPitch = Math.max(-P_MAX, Math.min(P_MAX, drag.pitch + (e.clientY - drag.y) * k)); };
  const up = () => { drag = null; el.style.cursor = 'grab'; };
  const wheel = (e: WheelEvent) => { e.preventDefault(); tFov = Math.max(30, Math.min(95, tFov + Math.sign(e.deltaY) * 6)); };
  el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('wheel', wheel, { passive: false }); el.style.cursor = 'grab';
  const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const setOp = (grp: THREE.Group | null, v: number) => grp?.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial; if (m) m.opacity = v; });
  let raf = 0, last = performance.now();
  function frame(now: number) {
    raf = requestAnimationFrame(frame); const dt = Math.min(0.05, (now - last) / 1000); last = now; const k = 1 - Math.exp(-dt * 12);
    yaw += (tYaw - yaw) * k; pitch += (tPitch - pitch) * k; fov += (tFov - fov) * k;
    const hd = cur ? cur.n.heading : 0;
    if (fly) {
      const x = Math.min(1, (now - fly.t0) / fly.ms), e = ease(x);
      cam.position.lerpVectors(w3(fly.a.n), w3(fly.b.n), e);
      setOp(fly.b.mesh, Math.min(1, Math.max(0, (e - 0.25) / 0.6)));
      if (x >= 1) { const f = fly; fly = null; f.res(); }
    }
    cam.fov = fov; cam.updateProjectionMatrix(); cam.rotation.set(pitch, -(hd + yaw), 0);
    renderer.render(scene, cam); opts.onframe?.();
  }
  raf = requestAnimationFrame(frame);
  const tmp = new THREE.Vector3();
  return {
    async setNode(n) { const g = getStop(n); await g.ready; cur = g; showFlat(g); },
    async step(n, _moveYaw, ms = 1000, turn = 0) {
      if (!cur) return this.setNode(n);
      const a = cur, b = getStop(n); await b.ready;
      if (opts.reduce) { cur = b; yaw -= turn; tYaw -= turn; showFlat(b); return; }
      a.mesh ??= buildGroup(a, true); b.mesh ??= buildGroup(b, true);
      scene.clear(); setOp(a.mesh, 1); setOp(b.mesh, 0); a.mesh.renderOrder = 0; b.mesh.renderOrder = 1; scene.add(a.mesh, b.mesh);
      // keep the absolute look direction while flying; heading frame switches to b at the end
      const dist = cam.position.distanceTo(w3(n)); ms = Math.max(650, Math.min(1500, ms * (0.6 + dist / 10)));
      await new Promise<void>((res) => { fly = { a, b, t0: performance.now(), ms, res }; });
      cur = b; yaw -= turn; tYaw -= turn; showFlat(b);
    },
    look(y, p) { tYaw = y; if (p !== undefined) tPitch = p; },
    get yaw() { return yaw; }, get pitch() { return pitch; }, get fov() { return fov; },
    setFov(f) { tFov = f; },
    project(yw, pt) { const h = (cur?.n.heading ?? 0) + yw; tmp.set(Math.sin(h) * Math.cos(pt), Math.sin(pt), -Math.cos(h) * Math.cos(pt)).add(cam.position); tmp.project(cam); const vis = tmp.z < 1 && Math.abs(tmp.x) < 1.2 && Math.abs(tmp.y) < 1.2; return { x: (tmp.x * 0.5 + 0.5) * host.clientWidth, y: (-tmp.y * 0.5 + 0.5) * host.clientHeight, vis }; },
    snapshot() { return renderer.domElement.toDataURL('image/jpeg', 0.92); },
    dispose() { cancelAnimationFrame(raf); ro.disconnect(); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.removeEventListener('wheel', wheel); prune([]); renderer.dispose(); el.remove(); },
    // @ts-expect-error internal helpers for Explorer
    preload(ns: Stop3[]) { ns.forEach((x) => getStop(x)); prune([...ns.map((x) => x.id), cur?.n.id ?? '']); },
  };
}
