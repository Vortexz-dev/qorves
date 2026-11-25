// CHRONICLES: oturum günlükleri. Kimlik = evren_kampanya_N; evren/kampanya ayrı tutulur (karışmaz).
import { collection, doc, getDoc, getDocs, onSnapshot, query, setDoc, deleteDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db } from './backend/firebase';
import { LIVE } from './live';
export interface Ev { t?: string; x: string; key?: string }
export interface CharDev { name: string; x: string; key?: string }
export interface NpcMet { name: string; x: string; role?: string; key?: string }
export interface Loot { who: string; item: string; bk?: number; key?: string }
export interface Thread { x: string; done?: boolean; key?: string }
export interface Body { story: string[]; events: Ev[]; chars: CharDev[]; npcs: NpcMet[]; loot: Loot[]; threads: Thread[] }
export interface Chronicle extends Body {
  id: string; universe: string; campaign: string; campaignName: string; n: number; title: string; teaser: string; recap: string; date: number;
  status: 'draft' | 'published'; updatedAt: number; publishedAt: number | null; announce: boolean; announcedAt: number | null; announceErr?: string | null; announceMsg?: string;
}
export interface Gated extends Partial<Body> { key: string }
export const UNIVERSE = 'qorves';
export const cid = (u: string, c: string, n: number) => `${u}_${c}_${n}`.replace(/[^a-zA-Z0-9_-]/g, '');
export const slug = (s: string) => s.toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'ana';
export const empty = (n: number, campaignName = 'Ana Kampanya', campaign = slug(campaignName)): Chronicle => ({
  id: cid(UNIVERSE, campaign, n), universe: UNIVERSE, campaign, campaignName, n, title: '', teaser: '', recap: '', date: Date.now(), status: 'draft', updatedAt: Date.now(), publishedAt: null,
  announce: true, announcedAt: null, story: [], events: [], chars: [], npcs: [], loot: [], threads: [] });
const KEYS: (keyof Body)[] = ['story', 'events', 'chars', 'npcs', 'loot', 'threads'];
/** Kilitli öğeleri ayrı belgelere böler: ana belgede yalnız herkese açık olanlar kalır. */
export function split(c: Chronicle): { pub: Chronicle; gated: Gated[] } {
  const pub: Chronicle = { ...c }; const g = new Map<string, Gated>();
  const put = (k: string, f: keyof Body, v: unknown) => { const x = g.get(k) ?? { key: k }; ((x[f] ??= []) as unknown[]).push(v); g.set(k, x); };
  for (const f of KEYS) {
    const keep: unknown[] = [];
    for (const it of c[f] as unknown[]) {
      const key = f === 'story' ? /^\{(k\.[a-z.]+)\}\s*/.exec(it as string)?.[1] : (it as { key?: string }).key;
      if (key && key !== 'k.public') put(key, f, it); else keep.push(it);
    }
    (pub[f] as unknown[]) = keep;
  }
  return { pub, gated: [...g.values()] };
}
export function watchChronicles(dm: boolean, cb: (l: Chronicle[]) => void) {
  if (!LIVE) return () => {};
  const q = dm ? collection(db, 'chronicles') : query(collection(db, 'chronicles'), where('status', '==', 'published'));
  return onSnapshot(q, (s) => cb(s.docs.map((d) => ({ ...(d.data() as Chronicle), id: d.id })).filter((c) => c.universe === UNIVERSE)), () => cb([]));
}
/** Kilitli bölümler: DM hepsini, oyuncu yalnız açık anahtarlarını okur. */
export async function loadGated(id: string, dm: boolean, keys: string[]): Promise<Gated[]> {
  if (!LIVE) return [];
  if (dm) { const s = await getDocs(collection(db, 'chronicles', id, 'gated')).catch(() => null); return s ? s.docs.map((d) => ({ ...(d.data() as Gated), key: d.id })) : []; }
  const out: Gated[] = [];
  await Promise.all(keys.filter((k) => k !== 'k.public' && k !== 'k.dm').map(async (k) => { const s = await getDoc(doc(db, 'chronicles', id, 'gated', k)).catch(() => null); if (s?.exists()) out.push({ ...(s.data() as Gated), key: k }); }));
  return out;
}
export function mergeGated(c: Chronicle, g: Gated[]): Chronicle {
  const o: Chronicle = { ...c }; for (const f of KEYS) (o[f] as unknown[]) = [...(c[f] as unknown[])];
  for (const x of g) for (const f of KEYS) for (const it of (x[f] ?? []) as unknown[]) (o[f] as unknown[]).push(f === 'story' ? it : { ...(it as object), key: x.key });
  return o;
}
export async function saveChronicle(c: Chronicle, prevId?: string) {
  const { pub, gated } = split(clean({ ...c, updatedAt: Date.now() }));
  const b = writeBatch(db);
  if (prevId && prevId !== c.id) { b.delete(doc(db, 'chronicles', prevId)); const og = await getDocs(collection(db, 'chronicles', prevId, 'gated')).catch(() => null); for (const d of og?.docs ?? []) b.delete(d.ref); }
  b.set(doc(db, 'chronicles', c.id), pub);
  const old = await getDocs(collection(db, 'chronicles', c.id, 'gated')).catch(() => null);
  for (const d of old?.docs ?? []) if (!gated.some((g) => g.key === d.id)) b.delete(d.ref);
  for (const g of gated) b.set(doc(db, 'chronicles', c.id, 'gated', g.key), g);
  await b.commit();
}
export const publish = (id: string) => updateDoc(doc(db, 'chronicles', id), { status: 'published', publishedAt: Date.now(), updatedAt: Date.now() });
export const unpublish = (id: string) => updateDoc(doc(db, 'chronicles', id), { status: 'draft', updatedAt: Date.now() });
export const reannounce = (id: string) => updateDoc(doc(db, 'chronicles', id), { announceErr: null, announcedAt: null });
export async function removeChronicle(id: string) {
  const g = await getDocs(collection(db, 'chronicles', id, 'gated')).catch(() => null);
  for (const d of g?.docs ?? []) await deleteDoc(d.ref);
  await deleteDoc(doc(db, 'chronicles', id));
}
export { setDoc };

// ---------- DM düzenleyici satır biçimi ----------
// Her satırın sonuna {k.anahtar} eklenirse o satır bilgi kilitli olur. Hikâyede paragraf başına {k.anahtar}.
const tag = (s: string) => { const m = /\s*\{(k\.[a-z.]+)\}\s*$/.exec(s); return m ? { s: s.slice(0, m.index).trim(), key: m[1] } : { s: s.trim(), key: undefined }; };
const kOut = (k?: string) => (k && k !== 'k.public' ? ` {${k}}` : '');
const cells = (s: string) => s.split('|').map((x) => x.trim());
const lines = (t: string) => t.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
export const fmt = {
  story: { parse: (t: string) => t.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean), out: (a: string[]) => a.join('\n\n') },
  events: { parse: (t: string): Ev[] => lines(t).map((l) => { const { s, key } = tag(l); const c = cells(s); return c.length > 1 ? { t: c[0], x: c.slice(1).join(' | '), key } : { x: s, key }; }),
    out: (a: Ev[]) => a.map((e) => (e.t ? `${e.t} | ` : '') + e.x + kOut(e.key)).join('\n') },
  chars: { parse: (t: string): CharDev[] => lines(t).map((l) => { const { s, key } = tag(l); const c = cells(s); return { name: c[0], x: c.slice(1).join(' | '), key }; }),
    out: (a: CharDev[]) => a.map((e) => `${e.name} | ${e.x}${kOut(e.key)}`).join('\n') },
  npcs: { parse: (t: string): NpcMet[] => lines(t).map((l) => { const { s, key } = tag(l); const c = cells(s); return c.length > 2 ? { name: c[0], role: c[1], x: c.slice(2).join(' | '), key } : { name: c[0], x: c[1] ?? '', key }; }),
    out: (a: NpcMet[]) => a.map((e) => `${e.name} | ${e.role ? e.role + ' | ' : ''}${e.x}${kOut(e.key)}`).join('\n') },
  loot: { parse: (t: string): Loot[] => lines(t).map((l) => { const { s, key } = tag(l); const c = cells(s); const bk = Number((c[2] ?? '').replace(/[^\d-]/g, '')); return { who: c[0], item: c[1] ?? '', ...(c[2] && Number.isFinite(bk) ? { bk } : {}), key }; }),
    out: (a: Loot[]) => a.map((e) => `${e.who} | ${e.item}${e.bk !== undefined ? ' | ' + e.bk : ''}${kOut(e.key)}`).join('\n') },
  threads: { parse: (t: string): Thread[] => lines(t).map((l) => { const { s, key } = tag(l); const done = /^\[x\]\s*/i.test(s); return { x: s.replace(/^\[[ x]?\]\s*/i, ''), done, key }; }),
    out: (a: Thread[]) => a.map((e) => (e.done ? '[x] ' : '') + e.x + kOut(e.key)).join('\n') },
};
/** undefined alanları temizle (Firestore kabul etmez). */
export const clean = <T>(o: T): T => JSON.parse(JSON.stringify(o));
export async function myKeys(uid: string): Promise<string[]> {
  if (!LIVE) return [];
  const g = await getDoc(doc(db, 'grants', uid)).catch(() => null);
  return g?.exists() ? ((g.data().keys as string[]) ?? []) : [];
}
