// Discord Recorder: PC'deki exe ile Firestore üzerinden konuşma. Durum yalnız bottan gelir; ışık yalnız taze kalp atışında yeşil.
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from './backend/firebase';
import { LIVE, nid } from './live';
import { session } from './session.svelte';
export interface RecStatus {
  v: string; host: string; startedAt: number; hb: number; every: number;
  phase: 'starting' | 'idle' | 'joining' | 'joined' | 'recording' | 'processing' | 'stopping' | 'offline' | 'error'; presence: string;
  discord: { state: 'connecting' | 'ready' | 'error' | 'notoken'; tag: string; err: string };
  voice: { id: string; name: string; guild: string; state: 'connecting' | 'ready' | 'reconnecting'; dave: boolean | null } | null;
  channels: { id: string; name: string; guild: string; guildId: string; n: number }[]; members: { id: string; name: string }[];
  rec: { id: string; n: number; startedAt: number; users: { id: string; name: string }[]; mb: number; gaps: number; down: boolean } | null;
  proc: { id: string; n: number; step: string; pct: number } | null;
  whisper: { state: 'missing' | 'downloading' | 'ready' | 'error'; pct: number; msg: string; gpu: boolean };
  transcripts: { id: string; n: number; file: string; at: number; lines: number; dmOk: boolean; err: string; audio?: boolean }[];
  pending: { id: string; n: number; startedAt: number; endedAt: number | null }[];
  ack: { id: string; ok: boolean; msg: string; at: number } | null; audioMB: number; err: string;
}
export const rec = $state<{ s: RecStatus | null; seenAt: number; hb: number; now: number; loaded: boolean }>({ s: null, seenAt: 0, hb: 0, now: Date.now(), loaded: false });
/** Taze mi: son kalp atışını gördüğümüz yerel zaman (saat kayması etkisiz). */
export const fresh = () => !!rec.s && rec.s.phase !== 'offline' && rec.now - rec.seenAt < (rec.s.every || 10000) * 2.2 + 6000;
let n = 0, unsub: (() => void) | null = null, tick: ReturnType<typeof setInterval> | null = null;
export function watchRec() {
  if (!LIVE) return () => {};
  if (n++ === 0) {
    unsub = onSnapshot(doc(db, 'recorder', 'status'), (s) => {
      const v = s.exists() ? (s.data() as RecStatus) : null; rec.loaded = true;
      // ilk okumada belge eski olabilir: botun kendi zaman damgası esas (ileri kaymaya karşı şimdiye kırpılır); sonra yerel alış zamanı
      if (v && v.hb !== rec.hb) { rec.seenAt = rec.hb ? Date.now() : Math.min(Date.now(), v.hb || 0); rec.hb = v.hb; }
      rec.s = v;
    }, () => { rec.loaded = true; });
    tick = setInterval(() => (rec.now = Date.now()), 1000);
  }
  return () => { if (--n === 0) { unsub?.(); if (tick) clearInterval(tick); unsub = null; } };
}
export type Cmd = 'refresh' | 'join' | 'leave' | 'start' | 'stop' | 'shutdown' | 'resend' | 'process';
export async function sendCmd(type: Cmd, extra: { arg?: string; n?: number; campaign?: string } = {}) {
  const id = nid();
  await setDoc(doc(db, 'recorder', 'cmd'), { id, type, ...extra, for: rec.s?.startedAt ?? 0, by: session.user?.uid ?? '', at: Date.now() }); // for: hedef bot örneği (eski komut yeni örnekte çalışmaz)
  return id;
}
/** Komutu yolla, botun yanıtını (ack) bekle. Zaman aşımında hata. */
export function cmdWait(type: Cmd, extra: Parameters<typeof sendCmd>[1] = {}, ms = 35000) {
  return new Promise<string>(async (res, rej) => {
    let id = '';
    const t0 = Date.now();
    const iv = setInterval(() => {
      const a = rec.s?.ack;
      if (id && a && a.id === id) { clearInterval(iv); a.ok ? res(a.msg) : rej(new Error(a.msg)); }
      else if (Date.now() - t0 > ms) { clearInterval(iv); rej(new Error('Bot yanıt vermedi')); }
    }, 250);
    try { id = await sendCmd(type, extra); } catch (e) { clearInterval(iv); rej(e); }
  });
}
