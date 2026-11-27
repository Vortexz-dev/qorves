/*
 * God's Eye · Battle Tracker — saf model ve motor (Firestore'dan bağımsız).
 * ge_bat/dm    Battle (tam durum, gizli birimler dahil) — yalnız DM okur/yazar
 * ge_bat/live  Live   (oyunculara açık izdüşüm; gizli birimler hiç yok) — DM yazar, herkes okur
 * ge_bat_act/{uid}  Act (oyuncu → DM: inisiyatif sonucu, tur bitirme) — oyuncu yalnız kendi belgesini yazar
 * Motor DM istemcisinde çalışır: oyuncu eylemlerini doğrular, sırayı ilerletir, efekt sürelerini düşürür.
 */
import { parse, roll } from '../../../lib/dice';

export type Side = 'enemy' | 'ally' | 'neutral';
export type Tick = 'end' | 'start';
export interface Fx { id: string; k: string; n: string; left: number | null; tick: Tick; col: string; note?: string; sec?: boolean; at: number }
export interface Link { sid: string; lid: string; label: string; sync?: boolean }
export interface Unit {
  id: string; kind: 'pc' | 'npc'; uid?: string; name: string; col: string; img?: string; side: Side;
  hp: number; mhp: number; sh: number; ac: number; mod: number;
  init: number | null; nat?: '' | 'nat20' | 'nat1'; roll?: number; iat?: number; tb: number;
  hid: boolean; st: '' | 'down' | 'dead'; fx: Fx[]; link?: Link; note?: string;
}
export interface BLog { at: number; k: 'info' | 'fx' | 'turn' | 'round' | 'roll' | 'hp' | 'warn'; t: string }
export interface Battle { id: string; name: string; phase: 'draft' | 'init' | 'run'; round: number; active: string; n: number; units: Unit[]; log: BLog[]; showHp: boolean; at: number; startedAt: number }
export interface PubFx { n: string; k: string; left: number | null; col: string; tick: Tick }
export interface PubUnit { id: string; kind: 'pc' | 'npc'; uid?: string; name: string; col: string; img?: string; side: Side; init: number | null; nat?: string; mod?: number; st: Unit['st']; hp?: number; mhp?: number; sh?: number; band?: number; fx: PubFx[] }
export interface Live { on: boolean; id: string; name: string; phase: Battle['phase']; round: number; active: string; tk: string; units: PubUnit[]; at: number }
export interface Act { uid: string; bid: string; init?: number; nat?: string; roll?: number; iat?: number; end?: string; at: number }

/** Hazır durum etkileri — ikon yolları 24'lük viewBox, çizgi. */
export const FX: { k: string; n: string; col: string; d: string; hint: string }[] = [
  { k: 'stun', n: 'Sersemlemiş', col: '#fcee0a', d: 'M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z', hint: 'Tepki yok, eylem kısıtlı' },
  { k: 'bleed', n: 'Kanama', col: '#ff2a55', d: 'M12 3c3 4.5 5 7.3 5 10a5 5 0 0 1-10 0c0-2.7 2-5.5 5-10zM10 14.5a2 2 0 0 0 2 2', hint: 'Her tur hasar' },
  { k: 'burn', n: 'Yanma', col: '#ff8a00', d: 'M12 21c-4 0-6-2.6-6-6 0-3 2-4.5 3-7 1.5 1.5 2 3 2 4.5C12 10 13 6.5 15 3c1 4 4 6.5 4 11 0 4-3 7-7 7z', hint: 'Her tur ateş hasarı' },
  { k: 'hack', n: 'Hacklendi', col: '#39ff8a', d: 'M4 5h16v11H4zM9 20h6M12 16v4M7 9l2 2-2 2M11 13h4', hint: 'Sibernetik kontrol kaybı' },
  { k: 'blind', n: 'Kör', col: '#a7b4c6', d: 'M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12zM4 4l16 16', hint: 'Görüş yok' },
  { k: 'poison', n: 'Zehirli', col: '#b6ff3c', d: 'M9 3h6M10 3v5l-5 9a2.5 2.5 0 0 0 2.2 3.7h9.6A2.5 2.5 0 0 0 19 17l-5-9V3M7.5 14h9', hint: 'Zayıflık, tur başı hasar' },
  { k: 'shield', n: 'Kalkan', col: '#00f0ff', d: 'M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z', hint: 'Geçici koruma' },
  { k: 'slow', n: 'Yavaşlamış', col: '#8c9bff', d: 'M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9', hint: 'Hareket yarıya iner' },
  { k: 'cover', n: 'Siperde', col: '#d4b26a', d: 'M3 20h18M5 20V10h14v10M5 10l2-4h10l2 4M9 14h6', hint: 'Menzilli saldırılara karşı bonus' },
  { k: 'invis', n: 'Görünmez', col: '#b46cff', d: 'M12 3a7 7 0 0 1 7 7v11l-2.3-1.7L14.3 21 12 19.3 9.7 21l-2.4-1.7L5 21V10a7 7 0 0 1 7-7zM9.5 10h.01M14.5 10h.01', hint: 'Hedef alınamaz' },
];
export const CUSTOM_D = 'M12 3l2.6 5.6 6 .7-4.5 4.1 1.3 6L12 16.4 6.6 19.4l1.3-6L3.4 9.3l6-.7z';
export const fxPath = (k: string) => FX.find((f) => f.k === k)?.d ?? CUSTOM_D;
export const SIDE: Record<Side, string> = { enemy: 'Düşman', ally: 'Müttefik', neutral: 'Tarafsız' };
export const SIDE_COL: Record<Side, string> = { enemy: '#ff2a55', ally: '#39ff8a', neutral: '#fcee0a' };
export const BAND = ['Devre dışı', 'Kritik', 'Ağır yaralı', 'Yaralı', 'Sağlam'];
export const bandOf = (hp: number, mhp: number) => (hp <= 0 ? 0 : mhp <= 0 ? 4 : hp / mhp > 0.75 ? 4 : hp / mhp > 0.4 ? 3 : hp / mhp > 0.15 ? 2 : 1);

export const uid8 = () => Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 7);
export const fresh = (): Battle => ({ id: uid8(), name: '', phase: 'draft', round: 0, active: '', n: 0, units: [], log: [], showHp: false, at: Date.now(), startedAt: 0 });
export const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toLocaleUpperCase('tr') || '?';
export const tk = (b: { id: string; n: number }) => b.id + ':' + b.n;

/** d20 + değiştirici (siteyle aynı kripto zar motoru). */
export function d20(mod: number) {
  const r = roll(parse('d20' + (mod ? (mod > 0 ? '+' : '') + mod : ''))!, '');
  return { total: r.total, die: r.groups[0].vals[0], nat: r.nat };
}

/** Eşitlik bozucu: değiştirici, sonra oyuncu önceliği, sonra kura. Elle sıralama yalnız tb'yi değiştirir. */
export const tbOf = (u: { mod: number; kind: string }) => u.mod + (u.kind === 'pc' ? 0.5 : 0) + Math.random() * 0.1;
/** İnisiyatif sırası: yüksek önce, eşitlikte tb. Atmamış olanlar sonda. */
export function order<T extends { init: number | null; tb?: number }>(us: T[]): T[] {
  return [...us].sort((a, b) => (b.init ?? -1e9) - (a.init ?? -1e9) || (b.tb ?? 0) - (a.tb ?? 0));
}
export function log(b: Battle, k: BLog['k'], t: string) { b.log = [{ at: Date.now(), k, t: t.slice(0, 220) }, ...b.log].slice(0, 80); }
const durTxt = (n: number | null) => (n == null ? 'süresiz' : n + ' tur');
export { durTxt };

/** Birimin efektlerini verilen sınırda düşür; biten efektlerin metnini döndürür. */
function tickFx(b: Battle, u: Unit, mode: Tick, out: string[]) {
  const keep: Fx[] = [];
  for (const f of u.fx) {
    if (f.tick !== mode || f.left == null) { keep.push(f); continue; }
    f.left -= 1;
    if (f.left <= 0) { const t = `${u.name}: ${f.n} etkisi sona erdi`; out.push(t); log(b, 'fx', t); } else keep.push(f);
  }
  u.fx = keep;
}
/** İlk turu başlat: sıranın başı aktif olur. */
export function begin(b: Battle): string[] {
  const out: string[] = []; const ord = order(b.units).filter((u) => !u.st);
  b.phase = 'run'; b.round = 1; b.n += 1; b.active = ord[0]?.id ?? '';
  log(b, 'round', 'Tur 1 başladı'); const u = ord[0]; if (u) { tickFx(b, u, 'start', out); log(b, 'turn', `Sıra: ${u.name}`); }
  return out;
}
/** Sırayı ilerlet: aktifin "tur sonu" efektleri düşer, sıradakine geçilir; son birimden sonra Tur +1. */
export function advance(b: Battle): { out: string[]; wrapped: boolean } {
  const out: string[] = []; const full = order(b.units); let i = full.findIndex((u) => u.id === b.active);
  const cur = full[i]; if (cur) tickFx(b, cur, 'end', out);
  let wrapped = false, next: Unit | undefined;
  for (let s = 0; s < full.length; s++) {
    i += 1; if (i >= full.length) { i = 0; wrapped = true; }
    if (!full[i].st) { next = full[i]; break; }
  }
  if (wrapped || !cur) { b.round += 1; log(b, 'round', `Tur ${b.round} başladı`); wrapped = true; }
  b.n += 1; b.active = next?.id ?? '';
  if (next) { tickFx(b, next, 'start', out); log(b, 'turn', `Sıra: ${next.name}`); }
  return { out, wrapped };
}
/** Oyunculara giden izdüşüm: gizli birimler ve gizli efektler hiç yazılmaz; düşman canı yalnız kuşak olarak. */
export function project(b: Battle): Live {
  const vis = order(b.units).filter((u) => !u.hid);
  const act = b.units.find((u) => u.id === b.active);
  return {
    on: b.phase !== 'draft', id: b.id, name: b.name, phase: b.phase, round: b.round, active: act && !act.hid ? act.id : act ? '?' : '', tk: tk(b), at: Date.now(),
    units: vis.map((u) => {
      const exact = u.kind === 'pc' || u.side === 'ally' || b.showHp;
      const p: PubUnit = { id: u.id, kind: u.kind, name: u.name, col: u.col, side: u.side, init: u.init, st: u.st, fx: u.fx.filter((f) => !f.sec).map((f) => ({ n: f.n, k: f.k, left: f.left, col: f.col, tick: f.tick })) };
      if (u.uid) p.uid = u.uid; if (u.img) p.img = u.img; if (u.nat) p.nat = u.nat; if (u.kind === 'pc') p.mod = u.mod;
      if (exact) { p.hp = u.hp; p.mhp = u.mhp; p.sh = u.sh; } else p.band = bandOf(u.hp, u.mhp);
      return p;
    }),
  };
}
