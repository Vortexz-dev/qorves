/*
 * M5 çok oyunculu (Realtime Database, Spark): tek ortak gemi odası locus/kervan/{uid}.
 * Kendi düğümüne ~10 Hz sınırla yazar (yalnız değişince; boşta 5 sn'de bir nabız), onDisconnect ile silinir.
 * Diğer oyuncular 120 ms geriden ara değerlemeyle (interpolation) basit bir avatar + isim etiketiyle çizilir.
 */
import * as THREE from 'three';
import { getDatabase, ref, set, onDisconnect, onChildAdded, onChildChanged, onChildRemoved, remove, serverTimestamp, type Database, type DatabaseReference } from 'firebase/database';
import { app } from '../../../../../lib/backend/firebase';

const URL = 'https://qorves-sistem-default-rtdb.firebaseio.com';
const SCENE = 'kervan';
const COLORS = ['#d9a441', '#4fb3a9', '#c8553d', '#7d8cc4', '#9bc53d', '#e07a5f', '#b07bac', '#5aa9e6'];
type Pose = { x: number; y: number; z: number; yaw: number; s: string; room: string };
interface Snap { at: number; x: number; y: number; z: number; yaw: number }
interface Remote { uid: string; name: string; c: number; grp: THREE.Group; body: THREE.Group; head: THREE.Group; snaps: Snap[]; s: string; room: string; last: number }
const b2t = (x: number, y: number, z: number) => new THREE.Vector3(x, z, -y);

export class ShipNet {
  private db: Database | null = null; private me: DatabaseReference | null = null; private uid = ''; private name = ''; private c = 0;
  private lastSent = 0; private lastPose: Pose | null = null; private remotes = new Map<string, Remote>(); private offs: (() => void)[] = [];
  private grp = new THREE.Group(); private mats = new Map<number, THREE.MeshStandardMaterial>(); private sent = 0; ok = false; err = '';
  constructor(private scene: THREE.Scene) { this.grp.name = 'mp_players'; scene.add(this.grp); }
  get count() { return this.remotes.size; }
  get debug() { return { ok: this.ok, err: this.err, sent: this.sent, others: [...this.remotes.values()].map((r) => { const p = r.grp.position; return { n: r.name, x: +p.x.toFixed(2), y: +(-p.z).toFixed(2), z: +p.y.toFixed(2), vis: r.grp.visible, ns: r.snaps.length, last: r.snaps[r.snaps.length - 1] }; }), upd: this.upd }; }
  start(uid: string, name: string) {
    try {
      this.db = getDatabase(app, URL); this.uid = uid; this.name = (name || 'oyuncu').slice(0, 24);
      let h = 0; for (const ch of uid) h = (h * 31 + ch.charCodeAt(0)) >>> 0; this.c = h % COLORS.length;
      this.me = ref(this.db, `locus/${SCENE}/${uid}`); onDisconnect(this.me).remove().catch((e) => (this.err = String(e)));
      const room = ref(this.db, `locus/${SCENE}`);
      const up = (snap: { key: string | null; val: () => unknown }) => { if (!snap.key || snap.key === this.uid) return; this.upsert(snap.key, snap.val() as Record<string, unknown>); };
      this.offs.push(onChildAdded(room, up, (e) => (this.err = String(e))), onChildChanged(room, up), onChildRemoved(room, (s) => s.key && this.drop(s.key)));
      this.ok = true;
    } catch (e) { this.err = String((e as Error)?.message ?? e); }
  }
  /** called every frame with the local pose (blender coords: feet x, y, z, yaw) */
  publish(p: Pose, nowMs: number) {
    if (!this.me) return;
    const L = this.lastPose; const moved = !L || Math.abs(L.x - p.x) > 0.02 || Math.abs(L.y - p.y) > 0.02 || Math.abs(L.z - p.z) > 0.02 || Math.abs(L.yaw - p.yaw) > 0.03 || L.s !== p.s || L.room !== p.room;
    const dt = nowMs - this.lastSent;
    if ((moved && dt >= 100) || dt >= 5000) {
      this.lastSent = nowMs; this.lastPose = { ...p }; this.sent++;
      const r2 = (v: number) => Math.round(v * 100) / 100;
      set(this.me, { n: this.name, c: this.c, x: r2(p.x), y: r2(p.y), z: r2(p.z), yaw: r2(((p.yaw % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI), s: p.s.slice(0, 8), room: p.room.slice(0, 12), t: serverTimestamp() }).catch((e) => (this.err = String(e)));
    }
  }
  private mat(c: number) { let m = this.mats.get(c); if (!m) { m = new THREE.MeshStandardMaterial({ color: COLORS[c % COLORS.length], roughness: 0.6, metalness: 0.2 }); this.mats.set(c, m); } return m; }
  private avatar(name: string, c: number) {
    const grp = new THREE.Group(); const body = new THREE.Group(); const head = new THREE.Group(); grp.add(body);
    const suit = this.mat(c), dark = new THREE.MeshStandardMaterial({ color: '#2a2c30', roughness: 0.7, metalness: 0.3 }), visor = new THREE.MeshStandardMaterial({ color: '#0d1418', roughness: 0.15, metalness: 0.8, emissive: new THREE.Color(COLORS[c % COLORS.length]).multiplyScalar(0.25) });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.42, 4, 12), suit); torso.position.y = 1.12; torso.scale.set(1.15, 1, 0.8); body.add(torso);
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.07, 14), dark); belt.position.y = 0.88; belt.scale.z = 0.8; body.add(belt);
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.58, 4, 8), dark); leg.position.set(sx * 0.11, 0.42, 0); body.add(leg);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.24), dark); boot.position.set(sx * 0.11, 0.04, -0.04); body.add(boot);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.5, 4, 8), suit); arm.position.set(sx * 0.33, 1.1, 0); arm.rotation.z = sx * 0.12; body.add(arm);
    }
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.14), dark); pack.position.set(0, 1.18, 0.2); body.add(pack);
    head.position.y = 1.56; body.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), suit); skull.scale.set(1, 1.08, 1); head.add(skull);
    const vz = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.06), visor); vz.position.set(0, 0.01, -0.13); head.add(vz);
    // name label (always faces the camera)
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const g = cv.getContext('2d')!;
    g.fillStyle = 'rgba(11,12,14,0.72)'; g.fillRect(0, 8, 256, 48); g.fillStyle = COLORS[c % COLORS.length]; g.fillRect(0, 8, 6, 48);
    g.font = '600 28px "Barlow Condensed", "Arial Narrow", sans-serif'; g.fillStyle = '#ece8de'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name.slice(0, 18), 131, 33);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true, transparent: true, toneMapped: false })); tag.scale.set(0.5, 0.125, 1); tag.position.y = 1.95; grp.add(tag);
    grp.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; } });
    return { grp, body, head };
  }
  private upsert(uid: string, v: Record<string, unknown>) {
    const num = (k: string) => (typeof v[k] === 'number' ? (v[k] as number) : 0);
    let r = this.remotes.get(uid); const now = performance.now();
    if (!r) { const name = String(v.n ?? 'oyuncu'); const c = num('c'); const a = this.avatar(name, c); r = { uid, name, c, ...a, snaps: [], s: '', room: '', last: now }; this.grp.add(a.grp); this.remotes.set(uid, r); }
    r.snaps.push({ at: now, x: num('x'), y: num('y'), z: num('z'), yaw: num('yaw') }); if (r.snaps.length > 12) r.snaps.shift();
    r.s = String(v.s ?? ''); r.room = String(v.room ?? ''); r.last = now;
  }
  private drop(uid: string) { const r = this.remotes.get(uid); if (!r) return; this.grp.remove(r.grp); r.grp.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); }); this.remotes.delete(uid); }
  /** per frame: interpolate 120 ms behind, hide players in rooms we don't render, fade stale ones */
  private upd = 0;
  update(visRooms: Set<string>) {
    this.upd++;
    const now = performance.now(); const tt = now - 120;
    for (const r of this.remotes.values()) {
      if (now - r.last > 20000) { r.grp.visible = false; continue; }
      const S = r.snaps; if (!S.length) continue;
      let a = S[0], b = S[S.length - 1];
      for (let i = S.length - 1; i > 0; i--) if (S[i - 1].at <= tt) { a = S[i - 1]; b = S[i]; break; }
      const k = b.at === a.at ? 1 : THREE.MathUtils.clamp((tt - a.at) / (b.at - a.at), 0, 1);
      let dy = b.yaw - a.yaw; if (dy > Math.PI) dy -= Math.PI * 2; if (dy < -Math.PI) dy += Math.PI * 2;
      r.grp.position.copy(b2t(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k));
      r.body.rotation.y = a.yaw + dy * k;
      const sit = r.s === 'seat' || r.s === 'bunk'; r.body.scale.y = sit ? 0.72 : 1; r.body.rotation.x = r.s === 'bunk' ? -1.2 : 0;
      r.grp.visible = !r.room || visRooms.has(r.room);
    }
  }
  stop() { for (const o of this.offs) o(); this.offs = []; if (this.me) remove(this.me).catch(() => {}); this.me = null; for (const k of [...this.remotes.keys()]) this.drop(k); this.scene.remove(this.grp); }
}
