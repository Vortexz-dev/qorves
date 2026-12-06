/*
 * M5 çok oyunculu (Realtime Database, Spark): tek ortak gemi odası locus/kervan/{uid}.
 * Kendi düğümüne ~10 Hz sınırla yazar (yalnız değişince; boşta 5 sn'de bir nabız), onDisconnect ile silinir.
 * Diğer oyuncular 120 ms geriden ara değerlemeyle (interpolation) basit bir avatar + isim etiketiyle çizilir.
 */
import * as THREE from 'three';
import { getDatabase, ref, set, onDisconnect, onChildAdded, onChildChanged, onChildRemoved, onValue, remove, serverTimestamp, type Database, type DatabaseReference } from 'firebase/database';
import { buildAvatar } from './avatar';
import { app } from '../../../../../lib/backend/firebase';

const URL = 'https://qorves-sistem-default-rtdb.firebaseio.com';
const SCENE = 'kervan';
export const COLORS = ['#d9a441', '#4fb3a9', '#c8553d', '#7d8cc4', '#9bc53d', '#e07a5f', '#b07bac', '#5aa9e6', '#e8e4da', '#3b3f45'];
type Pose = { x: number; y: number; z: number; yaw: number; s: string; room: string };
interface Snap { at: number; x: number; y: number; z: number; yaw: number }
interface Remote { uid: string; name: string; c: number; r: string; hs: number; grp: THREE.Group; body: THREE.Group; head: THREE.Group; snaps: Snap[]; s: string; room: string; last: number }
const b2t = (x: number, y: number, z: number) => new THREE.Vector3(x, z, -y);

export class ShipNet {
  private db: Database | null = null; private me: DatabaseReference | null = null; private uid = ''; private name = ''; private c = 0;
  private lastSent = 0; private lastPose: Pose | null = null; private remotes = new Map<string, Remote>(); private offs: (() => void)[] = [];
  private ship: DatabaseReference | null = null; private off = 0; race = 'insan';
  /** v5: shared ship state (flight + cockpit switches) and shared grab props */
  onShip: (v: Record<string, unknown> | null) => void = () => {}; onProp: (id: string, v: Record<string, unknown>) => void = () => {};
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
      this.ship = ref(this.db, `locus_ship/${SCENE}`); this.offs.push(onValue(this.ship, (v) => this.onShip(v.val() as Record<string, unknown> | null), (e) => (this.err = String(e))));
      this.offs.push(onValue(ref(this.db, '.info/serverTimeOffset'), (v) => (this.off = Number(v.val()) || 0)));
      const gr = ref(this.db, `locus_grab/${SCENE}`); const gp = (v: { key: string | null; val: () => unknown }) => { if (v.key) this.onProp(v.key, v.val() as Record<string, unknown>); };
      this.offs.push(onChildAdded(gr, gp), onChildChanged(gr, gp));
      this.ok = true;
    } catch (e) { this.err = String((e as Error)?.message ?? e); }
  }
  get myId() { return this.uid; }
  /** shared clock (server-corrected ms) */
  now() { return Date.now() + this.off; }
  pushShip(v: Record<string, unknown>) { if (!this.ship) return false; set(this.ship, { ...v, by: this.uid.slice(0, 64), t: serverTimestamp() }).catch((e) => (this.err = String(e))); this.sent++; return true; }
  pushProp(id: string, v: Record<string, number | string>) { if (!this.db) return; set(ref(this.db, `locus_grab/${SCENE}/${id}`), { ...v, t: serverTimestamp() }).catch((e) => (this.err = String(e))); this.sent++; }
  /** avatar look: race id + colour index (others see it) */
  setLook(race: string, c: number) { this.race = race.slice(0, 16); this.c = Math.max(0, Math.min(COLORS.length - 1, c | 0)); this.lastPose = null; this.lastSent = 0; }
  /** called every frame with the local pose (blender coords: feet x, y, z, yaw) */
  publish(p: Pose, nowMs: number) {
    if (!this.me) return;
    const L = this.lastPose; const moved = !L || Math.abs(L.x - p.x) > 0.02 || Math.abs(L.y - p.y) > 0.02 || Math.abs(L.z - p.z) > 0.02 || Math.abs(L.yaw - p.yaw) > 0.03 || L.s !== p.s || L.room !== p.room;
    const dt = nowMs - this.lastSent;
    if ((moved && dt >= 100) || dt >= 5000) {
      this.lastSent = nowMs; this.lastPose = { ...p }; this.sent++;
      const r2 = (v: number) => Math.round(v * 100) / 100;
      set(this.me, { n: this.name, c: this.c, r: this.race, x: r2(p.x), y: r2(p.y), z: r2(p.z), yaw: r2(((p.yaw % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI), s: p.s.slice(0, 8), room: p.room.slice(0, 12), t: serverTimestamp() }).catch((e) => (this.err = String(e)));
    }
  }
  private mat(c: number) { let m = this.mats.get(c); if (!m) { m = new THREE.MeshStandardMaterial({ color: COLORS[c % COLORS.length], roughness: 0.6, metalness: 0.2 }); this.mats.set(c, m); } return m; }
  private avatar(name: string, c: number, race: string) { return buildAvatar(name, COLORS[c % COLORS.length], race); }
  private upsert(uid: string, v: Record<string, unknown>) {
    const num = (k: string) => (typeof v[k] === 'number' ? (v[k] as number) : 0);
    let r = this.remotes.get(uid); const now = performance.now();
    const race = String(v.r ?? 'insan');
    if (r && (r.c !== num('c') || r.r !== race)) { const keep = r.snaps; this.drop(uid); r = undefined; if (keep.length) { const a = this.avatar(String(v.n ?? 'oyuncu'), num('c'), race); r = { uid, name: String(v.n ?? 'oyuncu'), c: num('c'), r: race, ...a, snaps: keep, s: '', room: '', last: now }; this.grp.add(a.grp); this.remotes.set(uid, r); } }
    if (!r) { const name = String(v.n ?? 'oyuncu'); const c = num('c'); const a = this.avatar(name, c, race); r = { uid, name, c, r: race, ...a, snaps: [], s: '', room: '', last: now }; this.grp.add(a.grp); this.remotes.set(uid, r); }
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
