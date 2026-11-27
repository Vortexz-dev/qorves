// Battle Tracker Firestore katmanı (Spark planı: yalnız birkaç belge, sorgu yok).
import { doc, setDoc, onSnapshot, collection, writeBatch, getDocs, getDoc, updateDoc, type Unsubscribe } from 'firebase/firestore';
import { db } from '../../../lib/backend/firebase';
import { LIVE } from '../../../lib/live';
import type { Battle, Live, Act } from './model';
const off: Unsubscribe = () => {};
const clean = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
export function watchBattleDm(cb: (b: Battle | null) => void) {
  if (!LIVE) return off; return onSnapshot(doc(db, 'ge_bat', 'dm'), (s) => cb(s.exists() ? (s.data() as Battle) : null), () => cb(null));
}
export function watchBattleLive(cb: (l: Live | null) => void) {
  if (!LIVE) return off; return onSnapshot(doc(db, 'ge_bat', 'live'), (s) => cb(s.exists() ? (s.data() as Live) : null), () => cb(null));
}
export function watchActs(cb: (a: Act[]) => void) {
  if (!LIVE) return off; return onSnapshot(collection(db, 'ge_bat_act'), (s) => cb(s.docs.map((d) => d.data() as Act)), () => cb([]));
}
/** DM: tam durum + oyuncu izdüşümü tek işlemde. */
export async function saveBattle(b: Battle, l: Live) {
  if (!LIVE) return; const w = writeBatch(db); w.set(doc(db, 'ge_bat', 'dm'), clean(b)); w.set(doc(db, 'ge_bat', 'live'), clean(l)); await w.commit();
}
export async function clearActs() {
  if (!LIVE) return; const s = await getDocs(collection(db, 'ge_bat_act')); if (!s.size) return;
  const w = writeBatch(db); s.docs.forEach((d) => w.delete(d.ref)); await w.commit();
}
/** Oyuncu: kendi eylem belgesi (inisiyatif ya da tur bitirme). */
export const sendAct = (a: Act) => (LIVE ? setDoc(doc(db, 'ge_bat_act', a.uid), clean(a), { merge: true }) : Promise.resolve());
/** Haritayla eşitleme: bağlı katmanı göster/gizle (sahnenin geri kalanına dokunmaz). */
export async function setLayerHidden(sid: string, lid: string, hid: boolean) {
  if (!LIVE) return; const ref = doc(db, 'ge_scn', sid); const s = await getDoc(ref); if (!s.exists()) return;
  const layers = (s.data().layers as { id: string; hid?: boolean }[]).map((l) => (l.id === lid ? { ...l, hid } : l));
  await updateDoc(ref, { layers, at: Date.now() });
}
