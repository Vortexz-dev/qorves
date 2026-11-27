/*
 * RedThread veri katmanı. Firestore (Spark): evidenceBoards/{bid} + alt koleksiyonlar
 *   cards/{cid}, links/{lid}, blobs/{id} (sıkıştırılmış görsel veri adresi), pres/{uid} (kim bakıyor).
 * Her kart/bağ ayrı doküman → eşzamanlı düzenlemeler birbirini ezmez; yalnız değişen alanlar yazılır.
 * ?mock=1 iken localStorage + BroadcastChannel ile aynı API (yerel deneme, sekmeler arası canlı).
 */
import { doc, setDoc, getDoc, getDocs, updateDoc, deleteDoc, collection, onSnapshot, writeBatch, type Unsubscribe } from 'firebase/firestore';
import { db } from '../../lib/backend/firebase';
import { LIVE } from '../../lib/live';
import type { Board, Card, Link, Pres } from './types';

export const ROOT = 'evidenceBoards';
export const MAIN = 'main';
export const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const strip = <T extends object>(o: T) => JSON.parse(JSON.stringify(o)) as T; // undefined alanları atar, proxy'yi çözer

type Col = 'cards' | 'links' | 'blobs' | 'pres';
interface Driver {
  watchBoards(cb: (b: Board[]) => void): Unsubscribe;
  watchCol<T>(bid: string, col: Col, cb: (added: T[], removed: string[], first: boolean) => void): Unsubscribe;
  set(path: string[], v: object): Promise<void>;
  patch(path: string[], v: object): Promise<void>;
  del(path: string[]): Promise<void>;
  get<T>(path: string[]): Promise<T | null>;
  list<T>(path: string[]): Promise<T[]>;
}

// ---------- Firestore ----------
const fsd: Driver = {
  watchBoards(cb) { return onSnapshot(collection(db, ROOT), (s) => cb(s.docs.map((d) => ({ ...(d.data() as Board), id: d.id }))), (e) => { console.warn('rt boards', e.code); cb([]); }); },
  watchCol(bid, col, cb) {
    let first = true;
    return onSnapshot(collection(db, ROOT, bid, col), (s) => {
      const add: any[] = [], rem: string[] = [];
      for (const c of s.docChanges()) { if (c.type === 'removed') rem.push(c.doc.id); else add.push({ ...c.doc.data(), id: c.doc.id }); }
      cb(add, rem, first); first = false;
    }, (e) => console.warn('rt watch', col, e.code));
  },
  set: (p, v) => setDoc(doc(db, p.join('/')), v),
  patch: (p, v) => updateDoc(doc(db, p.join('/')), v as any),
  del: (p) => deleteDoc(doc(db, p.join('/'))),
  async get(p) { const s = await getDoc(doc(db, p.join('/'))); return s.exists() ? (s.data() as any) : null; },
  async list(p) { const s = await getDocs(collection(db, p.join('/'))); return s.docs.map((d) => ({ ...d.data(), id: d.id }) as any); },
};

// ---------- yerel (mock) ----------
const LK = 'rt.db';
const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('rt') : null;
const lsubs = new Set<() => void>();
bc?.addEventListener('message', () => lsubs.forEach((f) => f()));
const ldb = (): Record<string, any> => JSON.parse(localStorage.getItem(LK) || '{}');
const lput = (f: (d: Record<string, any>) => void) => { const d = ldb(); f(d); localStorage.setItem(LK, JSON.stringify(d)); bc?.postMessage(1); queueMicrotask(() => lsubs.forEach((x) => x())); };
const key = (p: string[]) => p.join('/');
const lsd: Driver = {
  watchBoards(cb) {
    const run = () => { const d = ldb(); cb(Object.entries(d).filter(([k]) => k.split('/').length === 2).map(([, v]) => v)); };
    lsubs.add(run); run(); return () => lsubs.delete(run);
  },
  watchCol(bid, col, cb) {
    let prev = new Map<string, string>(), first = true;
    const run = () => {
      const d = ldb(), pre = `${ROOT}/${bid}/${col}/`, now = new Map<string, string>();
      for (const [k, v] of Object.entries(d)) if (k.startsWith(pre)) now.set(k.slice(pre.length), JSON.stringify(v));
      const add = [...now].filter(([k, v]) => prev.get(k) !== v).map(([k, v]) => ({ ...JSON.parse(v), id: k }));
      const rem = [...prev.keys()].filter((k) => !now.has(k));
      prev = now; if (add.length || rem.length || first) cb(add, rem, first); first = false;
    };
    lsubs.add(run); run(); return () => lsubs.delete(run);
  },
  async set(p, v) { lput((d) => (d[key(p)] = strip(v))); },
  async patch(p, v) { lput((d) => { if (!d[key(p)]) throw new Error('not-found'); Object.assign(d[key(p)], strip(v)); }); },
  async del(p) { lput((d) => delete d[key(p)]); },
  async get(p) { return ldb()[key(p)] ?? null; },
  async list(p) { const pre = key(p) + '/'; return Object.entries(ldb()).filter(([k]) => k.startsWith(pre) && !k.slice(pre.length).includes('/')).map(([k, v]) => ({ ...v, id: k.slice(pre.length) })); },
};
const D: Driver = LIVE ? fsd : lsd;

// ---------- durum ----------
export interface Op { k: 'c' | 'l'; id: string; b: Card | Link | null; a: Card | Link | null }
export const ev = $state({
  boards: [] as Board[], bid: '', ready: false, err: '',
  cards: {} as Record<string, Card>, links: {} as Record<string, Link>, pres: [] as Pres[],
  undo: [] as Op[][], redo: [] as Op[][],
});
/** Sürüklenen kartlar: gelen anlık görüntüler bunları ezmez. */
export const busy = new Set<string>();

export function watchBoards(cb?: () => void) { return D.watchBoards((b) => { ev.boards = b.sort((x, y) => (x.order ?? 0) - (y.order ?? 0) || x.at - y.at); cb?.(); }); }

export function openBoard(bid: string) {
  ev.bid = bid; ev.cards = {}; ev.links = {}; ev.pres = []; ev.undo = []; ev.redo = []; ev.ready = false;
  let got = 0;
  const u1 = D.watchCol<Card>(bid, 'cards', (add, rem, first) => {
    for (const c of add) if (!busy.has(c.id)) ev.cards[c.id] = c;
    for (const id of rem) delete ev.cards[id];
    if (first && ++got >= 2) ev.ready = true;
  });
  const u2 = D.watchCol<Link>(bid, 'links', (add, rem, first) => {
    for (const l of add) ev.links[l.id] = l;
    for (const id of rem) delete ev.links[id];
    if (first && ++got >= 2) ev.ready = true;
  });
  const u3 = D.watchCol<Pres>(bid, 'pres', (add, rem) => {
    const m = new Map(ev.pres.map((p) => [p.uid, p]));
    for (const p of add) m.set(p.uid, { ...p, uid: (p as any).id ?? p.uid });
    for (const id of rem) m.delete(id);
    ev.pres = [...m.values()];
  });
  return () => { u1(); u2(); u3(); };
}

const P = (col: Col, id: string) => [ROOT, ev.bid, col, id];
const fail = (e: any) => { console.warn('rt write', e?.code ?? e); ev.err = 'Kaydedilemedi: ' + (e?.code ?? 'bağlantı'); setTimeout(() => (ev.err = ''), 3500); };

// Ham yazımlar (geçmişe girmez)
function rawPut(k: 'c' | 'l', v: Card | Link) {
  const s = strip(v) as any; delete s.id;
  if (k === 'c') ev.cards[v.id] = strip(v) as Card; else ev.links[v.id] = strip(v) as Link;
  return D.set(P(k === 'c' ? 'cards' : 'links', v.id), { ...s, id: v.id }).catch(fail);
}
function rawDel(k: 'c' | 'l', id: string) {
  if (k === 'c') delete ev.cards[id]; else delete ev.links[id];
  return D.del(P(k === 'c' ? 'cards' : 'links', id)).catch(fail);
}
function apply(o: { k: 'c' | 'l'; id: string; v: Card | Link | null }) { return o.v ? rawPut(o.k, o.v) : rawDel(o.k, o.id); }

/** Bir grup değişikliği uygula ve geri alma yığınına koy. */
export function commit(ops: Op[], hist = true) {
  if (!ops.length) return;
  for (const o of ops) void apply({ k: o.k, id: o.id, v: o.a });
  if (hist) { ev.undo.push(ops); if (ev.undo.length > 80) ev.undo.shift(); ev.redo = []; }
}
export function undo() { const g = ev.undo.pop(); if (!g) return false; for (const o of [...g].reverse()) void apply({ k: o.k, id: o.id, v: o.b }); ev.redo.push(g); return true; }
export function redo() { const g = ev.redo.pop(); if (!g) return false; for (const o of g) void apply({ k: o.k, id: o.id, v: o.a }); ev.undo.push(g); return true; }

const snap = <T>(v: T) => (v ? strip(v) : null) as T;
export function addCard(c: Card) { commit([{ k: 'c', id: c.id, b: null, a: c }]); }
export function addLink(l: Link) { commit([{ k: 'l', id: l.id, b: null, a: l }]); }
/** Kart alanlarını değiştir. 'before' verilirse (ör. sürükleme başı) geçmişe o durumdan girer. */
export function patchCards(list: { id: string; p: Partial<Card>; before?: Card }[], hist = true) {
  const ops: Op[] = [];
  for (const { id, p, before } of list) {
    const cur = ev.cards[id]; if (!cur) continue;
    const b = before ?? snap(cur), a = { ...snap(cur), ...p, upd: Date.now() } as Card;
    ops.push({ k: 'c', id, b, a });
  }
  if (!hist) { for (const o of ops) { ev.cards[o.id] = o.a as Card; const { id, ...rest } = o.a as Card; void D.patch(P('cards', o.id), diff(o.b as Card, rest)).catch(fail); } return; }
  // uzaktan değişiklikleri ezmemek için yalnız değişen alanlar yazılır
  for (const o of ops) { ev.cards[o.id] = o.a as Card; const { id, ...rest } = o.a as Card; void D.patch(P('cards', o.id), diff(o.b as Card, rest)).catch(fail); }
  if (ops.length) { ev.undo.push(ops); if (ev.undo.length > 80) ev.undo.shift(); ev.redo = []; }
}
function diff(b: Record<string, any>, a: Record<string, any>) {
  const o: Record<string, any> = {};
  for (const k of Object.keys(a)) if (JSON.stringify(a[k]) !== JSON.stringify(b?.[k])) o[k] = a[k];
  o.upd = a.upd; return strip(o);
}
export function patchLink(id: string, p: Partial<Link>) {
  const cur = ev.links[id]; if (!cur) return;
  const b = snap(cur), a = { ...b, ...p, upd: Date.now() } as Link;
  ev.links[id] = a; const { id: _i, ...rest } = a; void D.patch(P('links', id), diff(b, rest)).catch(fail);
  ev.undo.push([{ k: 'l', id, b, a }]); ev.redo = [];
}
export function deleteCards(ids: string[]) {
  const set = new Set(ids), ops: Op[] = [];
  for (const l of Object.values(ev.links)) if (set.has(l.a) || set.has(l.b)) ops.push({ k: 'l', id: l.id, b: snap(l), a: null });
  for (const id of ids) if (ev.cards[id]) ops.push({ k: 'c', id, b: snap(ev.cards[id]), a: null });
  commit(ops);
}
export function deleteLink(id: string) { const l = ev.links[id]; if (l) commit([{ k: 'l', id, b: snap(l), a: null }]); }

// ---------- görsel blobları ----------
const bcache = new Map<string, Promise<string>>();
export const blobs = $state<Record<string, string>>({});
export async function putBlob(data: string, by: string) {
  const id = nid(); bcache.set(id, Promise.resolve(data)); blobs[id] = data;
  await D.set(P('blobs', id), { d: data, by, at: Date.now() }); return id;
}
/** Şablonda: blob('id') → veri adresi (yüklenene dek ''). http(s) adresleri olduğu gibi döner. */
export function blob(id?: string) {
  if (!id) return ''; if (/^(https?:|data:)/.test(id)) return id;
  if (blobs[id]) return blobs[id];
  if (!bcache.has(id)) { const bid = ev.bid; const p = D.get<{ d: string }>([ROOT, bid, 'blobs', id]).then((v) => v?.d ?? '').catch(() => ''); bcache.set(id, p); p.then((v) => { if (v) blobs[id] = v; else bcache.delete(id); }); }
  return '';
}
export const blobAsync = (id: string) => { blob(id); return bcache.get(id) ?? Promise.resolve(id); };

// ---------- panolar ----------
export async function ensureMain(uid: string, name: string) {
  const b = await D.get<Board>([ROOT, MAIN]).catch(() => null);
  if (!b) await D.set([ROOT, MAIN], { id: MAIN, name: 'Ana Soruşturma', by: uid, byName: name, at: Date.now(), upd: Date.now(), order: 0 }).catch(fail);
}
export async function createBoard(name: string, uid: string, by: string) {
  const id = nid(), order = Math.max(0, ...ev.boards.map((b) => b.order ?? 0)) + 1;
  await D.set([ROOT, id], { id, name: name.slice(0, 60), by: uid, byName: by, at: Date.now(), upd: Date.now(), order }).catch(fail); return id;
}
export const renameBoard = (id: string, name: string) => D.patch([ROOT, id], { name: name.slice(0, 60), upd: Date.now() }).catch(fail);
export async function deleteBoard(id: string) {
  for (const col of ['cards', 'links', 'blobs', 'pres'] as Col[]) {
    const docs = await D.list<{ id: string }>([ROOT, id, col]).catch(() => []);
    if (LIVE) { for (let i = 0; i < docs.length; i += 400) { const b = writeBatch(db); for (const d of docs.slice(i, i + 400)) b.delete(doc(db, ROOT, id, col, d.id)); await b.commit(); } }
    else for (const d of docs) await D.del([ROOT, id, col, d.id]);
  }
  await D.del([ROOT, id]);
}
/** JSON içe aktarma: kartlar/bağlar/görseller yeni panoya. */
export async function importBoard(data: { name?: string; cards: Card[]; links: Link[]; blobs?: Record<string, string> }, uid: string, by: string) {
  const id = await createBoard((data.name || 'İçe aktarılan') + ' (kopya)', uid, by);
  const imap: Record<string, string> = {};
  for (const [k, v] of Object.entries(data.blobs ?? {})) { if (typeof v !== 'string' || v.length > 700_000) continue; const nb = nid(); imap[k] = nb; await D.set([ROOT, id, 'blobs', nb], { d: v, by: uid, at: Date.now() }); }
  for (const c of data.cards ?? []) { const v = strip({ ...c, img: c.img && imap[c.img] ? imap[c.img] : c.img }) as any; await D.set([ROOT, id, 'cards', c.id], v); }
  for (const l of data.links ?? []) await D.set([ROOT, id, 'links', l.id], strip(l) as any);
  return id;
}

// ---------- canlı varlık ----------
let hb: ReturnType<typeof setInterval> | undefined, mine: Pres | null = null;
export function presence(p: Omit<Pres, 'last' | 'edit'>) {
  const bid = ev.bid; mine = { ...p, last: Date.now(), edit: '' };
  const beat = () => { if (mine && document.visibilityState !== 'hidden') { mine.last = Date.now(); void D.set([ROOT, bid, 'pres', p.uid], mine).catch(() => {}); } };
  beat(); clearInterval(hb); hb = setInterval(beat, 40_000);
  return () => { clearInterval(hb); mine = null; void D.del([ROOT, bid, 'pres', p.uid]).catch(() => {}); };
}
/** Düzenlenen kartı diğerlerine göster (yalnız başta/sonda yazılır). */
export function editing(cid: string) { if (!mine || mine.edit === cid) return; mine.edit = cid; void D.patch([ROOT, ev.bid, 'pres', mine.uid], { edit: cid, last: Date.now() }).catch(() => {}); }
export const PRES_MS = 120_000;

/** Yazmadan geçmişe ekle (ör. metin düzenleme bitişi). */
export function pushHist(ops: Op[]) { if (!ops.length) return; ev.undo.push(ops); if (ev.undo.length > 80) ev.undo.shift(); ev.redo = []; }
/** Ham alan yazımı (geçmişsiz; yazarken ertelemeli kayıt). */
export function writeFields(id: string, f: Partial<Card>) { return D.patch(P('cards', id), strip({ ...f, upd: Date.now() })).catch(fail); }
export const snapCard = (id: string) => (ev.cards[id] ? (strip(ev.cards[id]) as Card) : null);
