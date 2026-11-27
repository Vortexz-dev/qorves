// Battle Tracker durumu. DM istemcisi motoru çalıştırır (tek yazar); oyuncular yalnız izdüşümü dinler.
import { untrack } from 'svelte';
import { watchBattleDm, watchBattleLive, watchActs, saveBattle, clearActs, sendAct, setLayerHidden } from './api';
import { fresh, project, advance, begin, log, order, d20, tk, uid8, tbOf, type Battle, type Live, type Unit, type Act } from './model';
import { bsfx } from './sfx';
import { LIVE } from '../../../lib/live';

export interface BToast { id: string; t: string; k: 'fx' | 'warn' | 'info' }
export const bat = $state({ dm: null as Battle | null, live: null as Live | null, ready: false, toasts: [] as BToast[], console: false, err: '' });
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
export function toast(t: string, k: BToast['k'] = 'info') {
  const id = uid8(); bat.toasts = [...bat.toasts, { id, t, k }].slice(-5);
  setTimeout(() => (bat.toasts = bat.toasts.filter((x) => x.id !== id)), k === 'fx' ? 9000 : 5000);
}
let q: Promise<void> = Promise.resolve();
/** Tek yazar: her değişiklik sıraya girer, yerelde hemen görünür, Firestore'a toplu yazılır. */
export function mutate(fn: (b: Battle) => unknown) {
  const b = clone($state.snapshot(bat.dm) ?? fresh()) as Battle;
  const out = fn(b); b.at = Date.now();
  bat.dm = b; const l = project(b); bat.live = l;
  if (Array.isArray(out) && out.length) { out.forEach((t) => toast(t, 'fx')); bsfx.expire(); }
  q = q.then(() => saveBattle(b, l)).catch((e) => { bat.err = 'Kaydedilemedi: ' + (e?.code ?? e); toast(bat.err, 'warn'); });
  return b;
}

// ---------- DM motoru ----------
let dmOff: (() => void) | null = null;
function onActs(acts: Act[]) {
  const b = bat.dm; if (!b || b.phase === 'draft') return;
  for (const a of acts) {
    if (a.bid !== b.id) continue;
    const u = b.units.find((x) => x.kind === 'pc' && x.uid === a.uid);
    if (u && typeof a.init === 'number' && a.iat && u.iat !== a.iat && u.init == null) {
      mutate((d) => { const x = d.units.find((y) => y.id === u.id)!; x.init = a.init!; x.iat = a.iat; x.tb = tbOf(x); x.roll = a.roll; x.nat = (a.nat as Unit['nat']) || ''; log(d, 'roll', `${x.name} inisiyatif: ${a.init} (d20: ${a.roll ?? '?'}${x.mod ? (x.mod > 0 ? ' +' : ' ') + x.mod : ''})${a.nat === 'nat20' ? ' · DOĞAL 20' : a.nat === 'nat1' ? ' · DOĞAL 1' : ''}`); });
    }
    const cur = bat.dm!.units.find((x) => x.id === bat.dm!.active);
    if (a.end && bat.dm!.phase === 'run' && a.end === tk(bat.dm!) && cur?.uid === a.uid) next(`${cur.name} turunu bitirdi`);
  }
}
export function startDm() {
  if (dmOff) return dmOff;
  if (!LIVE) { bat.dm ??= fresh(); bat.live = project(bat.dm); bat.ready = true; }
  let acts: Act[] = [];
  const a = watchBattleDm((b) => { untrack(() => {
    if (b && (!bat.dm || b.at >= bat.dm.at)) bat.dm = b; else if (!bat.dm) bat.dm = fresh();
    bat.live = project(bat.dm!); bat.ready = true; onActs(acts);
  }); });
  const c = watchActs((l) => { acts = l; untrack(() => onActs(l)); });
  dmOff = () => { a(); c(); dmOff = null; };
  return dmOff;
}
// ---------- oyuncu ----------
export function startPlayer() {
  const off = watchBattleLive((l) => { bat.live = l; bat.ready = true; });
  return off;
}

// ---------- DM eylemleri ----------
export function next(why = '') {
  mutate((b) => { if (b.phase !== 'run') return; if (why) log(b, 'turn', why); const r = advance(b); r.wrapped ? bsfx.round() : bsfx.turn(); return r.out; });
}
export const startCombat = () => {
  mutate((b) => { b.phase = 'init'; b.startedAt = Date.now(); b.round = 0; b.n += 1; if (!b.name.trim()) b.name = 'Çatışma'; log(b, 'info', `Savaş başladı: ${b.name}`); });
  bsfx.start(); clearActs().catch(() => {});
};
export const beginRounds = () => { mutate((b) => begin(b)); bsfx.round(); };
export function endCombat() {
  mutate((b) => { Object.assign(b, fresh()); });
  bsfx.end(); clearActs().catch(() => {});
}
export function rollNpc(ids?: string[]) {
  mutate((b) => { for (const u of b.units) if (u.kind === 'npc' && (ids ? ids.includes(u.id) : u.init == null)) { const r = d20(u.mod); u.init = r.total; u.roll = r.die; u.nat = r.nat; u.tb = tbOf(u); log(b, 'roll', `${u.name} inisiyatif: ${r.total} (d20: ${r.die})${u.hid ? ' · gizli' : ''}`); } });
  bsfx.lock();
}
export function addUnits(us: Unit[]) {
  mutate((b) => { for (const u of us) { b.units.push(u); if (b.phase !== 'draft') log(b, 'info', `${u.name} savaşa katıldı${u.hid ? ' (gizli)' : ''}`); } });
}
export function editUnit(id: string, fn: (u: Unit, b: Battle) => void) {
  mutate((b) => { const u = b.units.find((x) => x.id === id); if (u) fn(u, b); });
}
export function removeUnit(id: string) {
  mutate((b) => { const u = b.units.find((x) => x.id === id); if (!u) return; let out: string[] = [];
    if (b.phase === 'run' && b.active === id) out = advance(b).out;
    b.units = b.units.filter((x) => x.id !== id); log(b, 'info', `${u.name} savaştan çıkarıldı`); return out; });
}
/** Hasar (pozitif) önce kalkandan düşer; iyileştirme (negatif hasar) en fazla azami cana. */
export function damage(id: string, amt: number) {
  editUnit(id, (u, b) => {
    if (amt > 0) { const s = Math.min(u.sh, amt); u.sh -= s; u.hp = Math.max(0, u.hp - (amt - s)); log(b, 'hp', `${u.name} ${amt} hasar aldı${s ? ` (${s} kalkan)` : ''} → ${u.hp}/${u.mhp}`); if (u.hp === 0 && !u.st) { u.st = 'down'; log(b, 'warn', `${u.name} devre dışı`); } }
    else if (amt < 0) { u.hp = Math.min(u.mhp || 9999, u.hp - amt); if (u.st === 'down' && u.hp > 0) u.st = ''; log(b, 'hp', `${u.name} ${-amt} iyileşti → ${u.hp}/${u.mhp}`); }
  });
  amt > 0 ? bsfx.hit() : bsfx.heal();
}
export function setHidden(id: string, hid: boolean) {
  const u = bat.dm?.units.find((x) => x.id === id);
  editUnit(id, (x, b) => { x.hid = hid; log(b, 'info', `${x.name} ${hid ? 'gizlendi' : 'açığa çıktı'}`); });
  if (u?.link?.sync) setLayerHidden(u.link.sid, u.link.lid, hid).catch(() => {});
}
export function setState(id: string, st: Unit['st']) {
  const u = bat.dm?.units.find((x) => x.id === id);
  mutate((b) => { const x = b.units.find((y) => y.id === id); if (!x) return; x.st = st; log(b, st ? 'warn' : 'info', `${x.name} ${st === 'dead' ? 'öldü' : st === 'down' ? 'devre dışı' : 'savaşa döndü'}`);
    if (st && b.phase === 'run' && b.active === id) return advance(b).out; });
  if (u?.link?.sync && st === 'dead') setLayerHidden(u.link.sid, u.link.lid, true).catch(() => {});
}
/** Elle sıra: komşunun önüne/arkasına geç (gerekirse inisiyatif değeri komşuya eşitlenir). */
export function nudge(id: string, dir: -1 | 1) {
  mutate((b) => {
    const ord = order(b.units); const i = ord.findIndex((u) => u.id === id), j = i + dir; if (i < 0 || j < 0 || j >= ord.length) return;
    const u = b.units.find((x) => x.id === id)!, o = b.units.find((x) => x.id === ord[j].id)!;
    if (u.init == null || o.init == null) return;
    u.init = o.init; u.tb = o.tb + (dir < 0 ? 0.001 : -0.001);
    log(b, 'info', `${u.name} sırası elle değişti`);
  });
}

// ---------- oyuncu eylemleri ----------
export async function playerInit(uid: string, bid: string, mod: number) {
  const r = d20(mod); await sendAct({ uid, bid, init: r.total, roll: r.die, nat: r.nat, iat: Date.now(), at: Date.now() }); return r;
}
export const playerEnd = (uid: string, l: Live) => sendAct({ uid, bid: l.id, end: l.tk, at: Date.now() });
