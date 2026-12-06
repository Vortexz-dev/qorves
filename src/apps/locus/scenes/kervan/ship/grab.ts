/*
 * v4 tutup-taşı (Half-Life / GMod tarzı): küçük eşyalar sol tık basılı tutulunca kameranın önünde taşınır, bırakınca atılır.
 * Hafif kendi fiziğimiz: 5 cm x 10 cm statik doluluk ızgarası (occ.bin) ile dünya çarpışması, eşya-eşya itme/üst üste binme,
 * oyuncuyla ÇARPIŞMA YOK. İnişte tek bir aşağı ışın (oda meshleri) yüzeyi tam bulur.
 */
import * as THREE from 'three';
export interface OccDef { cell: number; x0: number; y0: number; z0: number; zb: number; nx: number; ny: number; nb: number; bpc: number; file: string }
export interface GProp { g: THREE.Group; meshes: THREE.Mesh[]; hx: number; hz: number; h: number; v: THREE.Vector3; spin: THREE.Vector3; awake: boolean; still: number; held: boolean; room: string; q0: THREE.Quaternion; item: string; id: string; key?: string; mine?: boolean; rt?: { p: THREE.Vector3; q: THREE.Quaternion } | null; lockT?: number; sendT?: number }
const G = -9.8;
export class Grabber {
  props: GProp[] = []; held: GProp | null = null; private occ: Uint8Array | null = null; private o: OccDef | null = null; private ray = new THREE.Raycaster();
  holdDist = 1.05; private tmp = new THREE.Vector3(); private yawOff = 0;
  onImpact: (p: THREE.Vector3, v: number) => void = () => {};
  surfaces: () => THREE.Object3D[] = () => [];
  roomAt: (p: THREE.Vector3) => string = () => '';
  setOcc(buf: ArrayBuffer, d: OccDef) { this.occ = new Uint8Array(buf); this.o = d; }
  /** wrap a dynamic node in a group whose origin = bottom centre (world space) */
  add(top: THREE.Object3D, scene: THREE.Object3D, room: string, item: string, id: string) {
    top.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(top); if (bb.isEmpty()) return null;
    const c = bb.getCenter(new THREE.Vector3()); const s = bb.getSize(new THREE.Vector3());
    const g = new THREE.Group(); g.position.set(c.x, bb.min.y, c.z); scene.add(g); g.updateMatrixWorld(true); g.attach(top);
    const meshes: THREE.Mesh[] = []; top.traverse((m) => { if ((m as THREE.Mesh).isMesh) meshes.push(m as THREE.Mesh); });
    const p: GProp = { g, meshes, hx: Math.max(0.025, s.x / 2), hz: Math.max(0.025, s.z / 2), h: Math.max(0.02, s.y), v: new THREE.Vector3(), spin: new THREE.Vector3(), awake: false, still: 0, held: false, room, q0: g.quaternion.clone(), item, id };
    this.props.push(p); return p;
  }
  /** static voxel solid at three-space point */
  solid(x: number, y: number, z: number) {
    const o = this.o, d = this.occ; if (!o || !d) return false;
    const bx = x, by = -z, bz = y;
    const ix = Math.floor((bx - o.x0) / o.cell), iy = Math.floor((by - o.y0) / o.cell), iz = Math.floor((bz - o.z0) / o.zb);
    if (ix < 0 || iy < 0 || ix >= o.nx || iy >= o.ny || iz < 0 || iz >= o.nb) return true;
    return ((d[(iy * o.nx + ix) * o.bpc + (iz >> 3)] >> (iz & 7)) & 1) === 1;
  }
  private hitBox(p: GProp, x: number, y: number, z: number, y0f = 0.35) {
    const sx = p.hx * 0.8, sz = p.hz * 0.8;
    for (const yy of [y + Math.max(0.03, p.h * y0f), y + p.h * 0.9]) for (const [ax, az] of [[0, 0], [sx, sz], [-sx, sz], [sx, -sz], [-sx, -sz]]) if (this.solid(x + ax, yy, z + az)) return true;
    return false;
  }
  private floorHit(p: GProp, x: number, y: number, z: number) {
    const sx = p.hx * 0.7, sz = p.hz * 0.7;
    for (const [ax, az] of [[0, 0], [sx, sz], [-sx, sz], [sx, -sz], [-sx, -sz]]) if (this.solid(x + ax, y, z + az)) return true;
    return false;
  }
  /** exact rest height under (x,z) from the room meshes (one ray on landing) */
  private surfaceY(x: number, y: number, z: number) {
    this.ray.set(this.tmp.set(x, y + 0.12, z), new THREE.Vector3(0, -1, 0)); this.ray.far = 0.35;
    const hits = this.ray.intersectObjects(this.surfaces(), false); return hits.length ? hits[0].point.y : NaN;
  }
  pick(cam: THREE.Camera, maxD = 2.3) {
    this.ray.setFromCamera(new THREE.Vector2(0, 0), cam); this.ray.far = maxD;
    const now = performance.now(); const ms = this.props.flatMap((p) => (p.g.visible && !(p.lockT && now - p.lockT < 2500) ? p.meshes : []));   /* v5: not while another player holds it */ const hit = this.ray.intersectObjects(ms, false)[0];
    if (!hit) return null; const p = this.props.find((q) => q.meshes.includes(hit.object as THREE.Mesh)) ?? null;
    if (p) { p.held = true; p.awake = true; this.held = p; this.holdDist = Math.max(0.7, Math.min(1.3, hit.distance)); this.yawOff = 0; }
    return p;
  }
  release(throwV = 1) { const p = this.held; if (!p) return; p.held = false; p.v.multiplyScalar(throwV); p.spin.set((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4).multiplyScalar(Math.min(1, p.v.length() / 3)); this.held = null; }
  update(dt: number, cam: THREE.Camera) {
    // v5 MP: props moved by other players glide to the received pose
    for (const p of this.props) if (p.rt && !p.held) { const k = Math.min(1, dt * 14); p.g.position.lerp(p.rt.p, k); p.g.quaternion.slerp(p.rt.q, k); if (p.g.position.distanceToSquared(p.rt.p) < 1e-6) p.rt = null; }
    const n = Math.max(1, Math.ceil(dt / 0.012)); const h = dt / n;
    for (let s = 0; s < n; s++) for (const p of this.props) if (p.awake) this.stepOne(p, h, cam);
    // prop-prop: horizontal separation + stacking
    for (const a of this.props) { if (!a.awake) continue;
      for (const b of this.props) { if (a === b) continue; const g1 = a.g.position, g2 = b.g.position;
        const dx = g1.x - g2.x, dz = g1.z - g2.z, ox = a.hx + b.hx - Math.abs(dx), oz = a.hz + b.hz - Math.abs(dz);
        if (ox <= 0 || oz <= 0 || g1.y > g2.y + b.h || g2.y > g1.y + a.h) continue;
        if (g1.y > g2.y + b.h * 0.6 && a.v.y <= 0) { g1.y = g2.y + b.h; a.v.y = 0; continue; }   // rest on top
        if (ox < oz) { const k = Math.sign(dx || 1) * ox * 0.5; g1.x += k; if (!b.held) { g2.x -= k; b.awake = true; } }
        else { const k = Math.sign(dz || 1) * oz * 0.5; g1.z += k; if (!b.held) { g2.z -= k; b.awake = true; } }
      } }
    for (const p of this.props) if (p.awake && !p.held) { const r = this.roomAt(p.g.position); if (r && r !== p.room) p.room = r; }
  }
  private stepOne(p: GProp, h: number, cam: THREE.Camera) {
    const g = p.g.position;
    if (p.held) {
      const d = new THREE.Vector3(); cam.getWorldDirection(d);
      const tgt = cam.position.clone().addScaledVector(d, this.holdDist); tgt.y -= p.h * 0.5;
      const want = tgt.sub(g).multiplyScalar(14); if (want.length() > 9) want.setLength(9);
      p.v.lerp(want, Math.min(1, h * 25)); p.spin.multiplyScalar(0.8);
      const e = new THREE.Euler(0, Math.atan2(-d.x, -d.z), 0); const q = p.q0.clone().premultiply(new THREE.Quaternion().setFromEuler(e)); p.g.quaternion.slerp(q, Math.min(1, h * 10));
    } else p.v.y += G * h;
    // x / z with wall test
    const nx = g.x + p.v.x * h; if (this.hitBox(p, nx, g.y, g.z)) { if (Math.abs(p.v.x) > 1.2) this.onImpact(g, Math.abs(p.v.x)); p.v.x *= -0.25; } else g.x = nx;
    const nz = g.z + p.v.z * h; if (this.hitBox(p, g.x, g.y, nz)) { if (Math.abs(p.v.z) > 1.2) this.onImpact(g, Math.abs(p.v.z)); p.v.z *= -0.25; } else g.z = nz;
    const ny = g.y + p.v.y * h;
    if (p.v.y < 0 && this.floorHit(p, g.x, ny, g.z)) {
      const vy = -p.v.y; let sy = this.surfaceY(g.x, g.y, g.z); if (Number.isNaN(sy) || sy > g.y + 0.06 || sy < ny - 0.12) sy = g.y;
      g.y = sy; if (vy > 1.0) this.onImpact(g, vy);
      p.v.y = vy > 1.4 && !p.held ? vy * 0.22 : 0; p.v.x *= 0.82; p.v.z *= 0.82; p.spin.multiplyScalar(0.5);
      if (!p.held) { // settle upright (keep current heading)
        const yaw = new THREE.Euler().setFromQuaternion(p.g.quaternion, 'YXZ').y; const up = p.q0.clone().premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw - new THREE.Euler().setFromQuaternion(p.q0, 'YXZ').y, 0)));
        p.g.quaternion.slerp(up, Math.min(1, h * 12));
      }
    } else if (p.v.y > 0 && this.hitBox(p, g.x, ny + 0.02, g.z, 0.95)) p.v.y = 0;
    else g.y = ny;
    if (!p.held && p.spin.lengthSq() > 1e-4) { const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(p.spin.x * h, p.spin.y * h, p.spin.z * h)); p.g.quaternion.premultiply(q); p.spin.multiplyScalar(0.995); }
    if (g.y < -20) { g.y = -20; p.v.set(0, 0, 0); }
    if (!p.held) { const sp = p.v.length(); p.still = sp < 0.06 ? p.still + h : 0; if (p.still > 0.4) { p.awake = false; p.v.set(0, 0, 0); p.spin.set(0, 0, 0); } }
  }
}
