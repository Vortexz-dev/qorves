/*
 * Gemi ekranları: her SCR_ dörtgeni kendi CanvasTexture'ını alır, içerik anahtarına göre çizilir (kapı paneli, seyir,
 * güç, çevre, kargo, motor, çekirdek, kamera, mutfak…). Yalnız görünür odalardaki ekranlar, sırayla, saniyede ~3 kez tazelenir.
 */
import * as THREE from 'three';
import type { ScreenDef } from './types';

export interface ShipData {
  name: string; chassis: string; engine: string; core: string; armor: number; shield: number; thrust: number; powerDraw: number; powerOutput: number;
  skarnit: number; skarnitMax: number; mass: number; maxMass: number; cargoUsed: number; cargoCap: number; warnings: string[]; mood: string; moodLabel: string; t: number;
  doors: Record<string, { open: number; locked: boolean; label: string }>; room: string;
}
const F = (px: number, w = 600) => `${w} ${px}px "JetBrains Mono", "DejaVu Sans Mono", ui-monospace, monospace`;
const C = (px: number, w = 700) => `${w} ${px}px "Barlow Condensed", "Arial Narrow", sans-serif`;
const fmt = (n: number, d = 0) => (Number.isFinite(n) ? n : 0).toLocaleString('tr-TR', { maximumFractionDigits: d, minimumFractionDigits: d });
interface Pal { P: string; A: string; D: string; BG: string; W: string; R: string }
const PAL = (alarm: boolean, hue: string): Pal => alarm ? { P: '#ff5a4a', A: '#ffb0a0', D: 'rgba(255,90,74,.32)', BG: '#130504', W: '#ffd0c8', R: '#ff2a1a' }
  : hue === 'amber' ? { P: '#f2b45a', A: '#ffe0a8', D: 'rgba(242,180,90,.3)', BG: '#120c04', W: '#fff1dc', R: '#ff5a3a' }
  : hue === 'blue' ? { P: '#7cc4ff', A: '#d6ecff', D: 'rgba(124,196,255,.28)', BG: '#040a12', W: '#eef6ff', R: '#ff6a4a' }
  : { P: '#7fe6c8', A: '#f2c46d', D: 'rgba(127,230,200,.26)', BG: '#03100d', W: '#e8fff6', R: '#ff5a4a' };

export class ScreenSys {
  items: { def: ScreenDef; c: HTMLCanvasElement; g: CanvasRenderingContext2D; tex: THREE.CanvasTexture; mat: THREE.MeshBasicMaterial; room: string; ph: number; seed: number }[] = [];
  private rr = 0; level = 1;
  add(def: ScreenDef, mesh: THREE.Mesh) {
    const c = document.createElement('canvas'); const [w, h] = def.res ?? [256, 160]; c.width = w; c.height = h;
    const tex = new THREE.CanvasTexture(c); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: true }); mesh.material = mat;
    this.items.push({ def, c, g: c.getContext('2d')!, tex, mat, room: def.room, ph: Math.random() * 10, seed: def.id * 7.31 });
  }
  /** redraw a few screens in visible rooms each frame */
  tick(d: ShipData, vis: Set<string>, budget = 3) {
    const n = this.items.length; if (!n) return;
    for (let k = 0, done = 0; k < n && done < budget; k++) {
      this.rr = (this.rr + 1) % n; const it = this.items[this.rr];
      if (!vis.has(it.room)) continue;
      this.draw(it, d); done++;
    }
  }
  setLevel(v: number) { this.level = v; for (const it of this.items) it.mat.color.setScalar(v); }
  drawAll(d: ShipData) { for (const it of this.items) this.draw(it, d); }
  private draw(it: ScreenSys['items'][number], d: ShipData) {
    const { g, c, def } = it; const w = c.width, h = c.height; const [kind, arg = ''] = def.content.split(':');
    const alarm = d.mood === 'alarm'; const pal = PAL(alarm, kind === 'door' ? 'amber' : kind === 'env' || kind === 'water' ? 'blue' : 'green');
    g.save(); g.fillStyle = pal.BG; g.fillRect(0, 0, w, h); g.textBaseline = 'top';
    const fn = (this as unknown as Record<string, (g: CanvasRenderingContext2D, w: number, h: number, d: ShipData, p: Pal, arg: string, s: number) => void>)['p_' + kind];
    try { (fn ?? this.p_sys).call(this, g, w, h, d, pal, arg, it.seed); } catch { /* */ }
    g.restore();
    if (h > 60) { g.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1); }
    const gr = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.75); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.5)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    it.tex.needsUpdate = true;
  }
  private head(g: CanvasRenderingContext2D, w: number, h: number, t: string, code: string, p: Pal) {
    const s = h / 160; g.fillStyle = p.P; g.font = C(Math.max(9, 17 * s)); g.fillText(t, 8 * s, 6 * s);
    g.font = F(Math.max(7, 9 * s)); g.fillStyle = p.D; g.textAlign = 'right'; g.fillText(code, w - 8 * s, 9 * s); g.textAlign = 'left';
    g.fillStyle = p.D; g.fillRect(8 * s, 26 * s, w - 16 * s, Math.max(1, s));
    return s;
  }
  private bar(g: CanvasRenderingContext2D, x: number, y: number, w: number, v: number, label: string, val: string, p: Pal, s: number) {
    g.font = F(Math.max(7, 10 * s)); g.fillStyle = p.D; g.fillText(label, x, y); g.textAlign = 'right'; g.fillStyle = p.A; g.fillText(val, x + w, y); g.textAlign = 'left';
    g.fillStyle = p.D; g.fillRect(x, y + 13 * s, w, 5 * s); g.fillStyle = v > 1 ? p.R : p.P; g.fillRect(x, y + 13 * s, w * Math.max(0, Math.min(1, v)), 5 * s);
  }
  p_door(g: CanvasRenderingContext2D, w: number, h: number, d: ShipData, p: Pal, id: string) {
    const st = d.doors[id]; const open = st ? st.open > 0.5 : false; const locked = st?.locked;
    const s = h / 90;
    g.fillStyle = locked ? '#2a0806' : open ? '#06200f' : '#1a1204'; g.fillRect(0, 0, w, h);
    g.strokeStyle = locked ? p.R : open ? '#4ade80' : p.P; g.lineWidth = 2 * s; g.strokeRect(4 * s, 4 * s, w - 8 * s, h - 8 * s);
    g.fillStyle = locked ? '#ff6a5a' : open ? '#86efac' : p.A; g.font = C(22 * s); g.textAlign = 'center';
    g.fillText(locked ? 'KİLİTLİ' : open ? 'AÇIK' : 'KAPALI', w / 2, 14 * s);
    g.font = F(9 * s, 500); g.fillStyle = p.D; g.fillText((st?.label ?? id).toUpperCase().slice(0, 18), w / 2, 46 * s);
    g.fillStyle = locked ? p.R : open ? '#4ade80' : p.P; const k = (d.t * 2) % 1; g.fillRect(w * 0.2, 66 * s, w * 0.6 * (open ? 1 : k), 4 * s);
    g.textAlign = 'left';
  }
  p_sys(g: CanvasRenderingContext2D, w: number, h: number, d: ShipData, p: Pal) {
    const s = this.head(g, w, h, 'SİSTEM DURUMU', 'DK-T1 · SYS', p);
    g.font = F(11 * s); g.fillStyle = p.A; g.fillText(d.name.toUpperCase(), 8 * s, 32 * s);
    this.bar(g, 8 * s, 50 * s, w - 16 * s, d.armor / 100, 'KABİN ZIRHI', fmt(d.armor), p, s);
    this.bar(g, 8 * s, 74 * s, w - 16 * s, d.shield / 100, 'KALKAN', fmt(d.shield), p, s);
    this.bar(g, 8 * s, 98 * s, w - 16 * s, d.mass / Math.max(1, d.maxMass), 'KÜTLE', `${fmt(d.mass)} / ${fmt(d.maxMass)} t`, p, s);
    g.font = F(10 * s, 700); g.fillStyle = d.warnings.length ? '#ffb347' : p.P;
    g.fillText(d.warnings.length ? '▲ ' + d.warnings[0].slice(0, 30) : '● TÜM SİSTEMLER NOMİNAL', 8 * s, 128 * s);
  }
  p_power(g: CanvasRenderingContext2D, w: number, h: number, d: ShipData, p: Pal) {
    const s = this.head(g, w, h, 'GÜÇ · ÇEKİRDEK', 'PWR-02', p);
    this.bar(g, 8 * s, 34 * s, w - 16 * s, d.powerDraw / Math.max(1, d.powerOutput), 'GÜÇ ÇEKİŞİ', `${fmt(d.powerDraw)} / ${fmt(d.powerOutput)}`, p, s);
    this.bar(g, 8 * s, 58 * s, w - 16 * s, d.skarnit / Math.max(1, d.skarnitMax), 'SKARNİT', `${fmt(d.skarnit, 1)} / ${fmt(d.skarnitMax)}`, p, s);
    const y0 = 118 * s, amp = (d.mood === 'launch' ? 22 : 10) * s;
    g.strokeStyle = p.D; g.strokeRect(8 * s, 86 * s, w - 16 * s, 64 * s); g.strokeStyle = p.P; g.lineWidth = 1.6 * s; g.beginPath();
    for (let x = 0; x <= w - 16 * s; x += 3) { const t = d.t * 2 + x * 0.045 / s; const y = y0 + Math.sin(t) * amp * 0.6 + Math.sin(t * 2.7 + 1) * amp * 0.3 + Math.sin(t * 7.1) * amp * 0.1; x ? g.lineTo(8 * s + x, y) : g.moveTo(8 * s + x, y); }
    g.stroke();
  }
  p_nav(g: CanvasRenderingContext2D, w: number, h: number, d: ShipData, p: Pal) {
    const s = this.head(g, w, h, 'SEYİR · YAKIN ALAN', 'NAV-03', p);
    const cx = w * 0.36, cy = h * 0.58, R = Math.min(w * 0.3, h * 0.38);
    g.strokeStyle = p.D; g.lineWidth = 1; for (let r = 1; r <= 4; r++) { g.beginPath(); g.arc(cx, cy, (R * r) / 4, 0, Math.PI * 2); g.stroke(); }
    g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke();
    const a = (d.t * 0.9) % (Math.PI * 2); g.strokeStyle = p.P; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke();
    [[0.42, -0.5], [0.7, 0.3], [-0.55, -0.22], [0.15, 0.78], [-0.3, 0.52]].forEach(([bx, by], k) => { g.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(d.t * 0.7 + k)); g.fillStyle = k ? p.P : p.A; g.fillRect(cx + bx * R - 2 * s, cy + by * R - 2 * s, 4 * s, 4 * s); });
    g.globalAlpha = 1; g.font = F(10 * s); const tx = w * 0.7;
    ([['KONUM', 'SABİT'], ['HIZ', d.mood === 'launch' ? '0,4 m/s' : '0,0 m/s'], ['GAZ DEVİ', '≈ 1,5 km'], ['ZAMAN', new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' })]] as [string, string][])
      .forEach(([k, v], i) => { g.fillStyle = p.D; g.fillText(k, tx, 34 * s + i * 30 * s); g.fillStyle = p.P; g.font = F(12 * s, 700); g.fillText(v, tx, 45 * s + i * 30 * s); g.font = F(10 * s); });
  }
  p_env(g: CanvasRenderingContext2D, w: number, h: number, d: ShipData, p: Pal, arg: string, seed: number) {
    const s = this.head(g, w, h, 'YAŞAM DESTEK', 'ENV-' + (arg || 'A1').toUpperCase(), p);
    const rows: [string, number, string][] = [['O₂', 0.209 + Math.sin(d.t * 0.2 + seed) * 0.001, '%'], ['CO₂', 0.0041 + Math.sin(d.t * 0.13) * 0.0003, '%'], ['BASINÇ', 101.2 + Math.sin(d.t * 0.1) * 0.2, 'kPa'], ['SICAKLIK', 21.4 + Math.sin(d.t * 0.05 + seed) * 0.3, '°C'], ['NEM', 41 + Math.sin(d.t * 0.07) * 2, '%']];
    rows.forEach(([k, v, u], i) => { g.font = F(10 * s); g.fillStyle = p.D; g.fillText(k, 8 * s, 34 * s + i * 22 * s); g.font = F(13 * s, 700); g.fillStyle = p.P; g.textAlign = 'right'; g.fillText(`${fmt(u === '%' && v < 1 ? v * 100 : v, 1)} ${u}`, w - 8 * s, 32 * s + i * 22 * s); g.textAlign = 'left'; });
  }
  p_cargo(g: CanvasRenderingContext2D, w: number, h: number, d: ShipData, p: Pal) {
    const s = this.head(g, w, h, 'AMBAR · YÜK', 'CRG-01', p);
    this.bar(g, 8 * s, 34 * s, w - 16 * s, d.cargoUsed / Math.max(1, d.cargoCap), 'DOLULUK', `${fmt(d.cargoUsed)} / ${fmt(d.cargoCap)}`, p, s);
    const cols = 6, rows = 3, cw = (w - 16 * s) / cols, ch = 26 * s; const fill = d.cargoUsed / Math.max(1, d.cargoCap);
    for (let i = 0; i < cols * rows; i++) { const x = 8 * s + (i % cols) * cw, y = 64 * s + Math.floor(i / cols) * (ch + 4 * s); g.strokeStyle = p.D; g.strokeRect(x + 2, y, cw - 4, ch); if (i / (cols * rows) < fill) { g.fillStyle = p.P; g.globalAlpha = 0.5; g.fillRect(x + 4, y + 2, cw - 8, ch - 4); g.globalAlpha = 1; } }
  }
  p_engine(g: CanvasRenderingContext2D, w: number, h: number, d: ShipData, p: Pal) {
    const s = this.head(g, w, h, 'MOTOR · ' + d.engine.toUpperCase().slice(0, 18), 'ENG-1/2', p);
    const rpm = d.mood === 'launch' ? 0.62 : 0.14; for (let k = 0; k < 2; k++) {
      const cx = w * (0.27 + k * 0.46), cy = h * 0.62, R = Math.min(w * 0.18, h * 0.3);
      g.strokeStyle = p.D; g.lineWidth = 6 * s; g.beginPath(); g.arc(cx, cy, R, Math.PI * 0.75, Math.PI * 2.25); g.stroke();
      const v = rpm + Math.sin(d.t * 5 + k) * 0.01; g.strokeStyle = p.P; g.beginPath(); g.arc(cx, cy, R, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * v)); g.stroke();
      g.font = F(12 * s, 700); g.fillStyle = p.A; g.textAlign = 'center'; g.fillText(fmt(v * 9000), cx, cy - 6 * s); g.font = F(8 * s); g.fillStyle = p.D; g.fillText(k ? 'SAĞ BLOK' : 'SOL BLOK', cx, cy + 10 * s); g.textAlign = 'left';
    }
    g.lineWidth = 1;
  }
  p_core(g: CanvasRenderingContext2D, w: number, h: number, d: ShipData, p: Pal) {
    const s = this.head(g, w, h, 'ÇEKİRDEK · ' + d.core.toUpperCase().slice(0, 16), 'CORE', p);
    const cx = w / 2, cy = h * 0.6; for (let r = 0; r < 5; r++) { g.strokeStyle = r % 2 ? p.D : p.P; g.beginPath(); g.arc(cx, cy, (12 + r * 9 + Math.sin(d.t * 2 + r) * 2) * s, 0, Math.PI * 2); g.stroke(); }
    g.font = F(10 * s); g.fillStyle = p.A; g.fillText(`ÇIKIŞ ${fmt(d.powerOutput)}`, 8 * s, h - 18 * s); g.textAlign = 'right'; g.fillText(`ISI ${fmt(780 + Math.sin(d.t) * 6)} K`, w - 8 * s, h - 18 * s); g.textAlign = 'left';
  }
  p_diag(g: CanvasRenderingContext2D, w: number, h: number, d: ShipData, p: Pal, arg: string, seed: number) {
    const s = this.head(g, w, h, 'TANILAMA', 'DGN-' + Math.floor(seed * 10 % 90 + 10), p); g.font = F(9 * s);
    const lines = ['RÖLE 4B ......... OK', 'HAT 07 .......... OK', 'POMPA P2 ........ OK', 'SENSÖR S-11 ..... ±0,2', 'DÖNÜŞ VALFİ ..... %62', 'TOPRAK ........... OK', 'BUS-A ........... 28,1 V', 'BUS-B ........... 27,9 V'];
    const off = Math.floor(d.t * 1.5 + seed) % lines.length;
    for (let i = 0; i < 9; i++) { g.fillStyle = i === 8 ? p.A : p.P; g.globalAlpha = 0.5 + i * 0.06; g.fillText(lines[(off + i) % lines.length], 8 * s, 32 * s + i * 13 * s); }
    g.globalAlpha = 1; if (Math.floor(d.t * 2) % 2) g.fillRect(8 * s, 32 * s + 9 * 13 * s, 6 * s, 9 * s);
  }
  p_cam(g: CanvasRenderingContext2D, w: number, h: number, d: ShipData, p: Pal, arg: string) {
    const s = h / 160; g.fillStyle = '#0a0d0c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(160,190,180,${0.04 + Math.random() * 0.06})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 1); }
    g.strokeStyle = 'rgba(160,220,200,.35)'; g.strokeRect(w * 0.2, h * 0.3, w * 0.6, h * 0.5); g.beginPath(); g.moveTo(w * 0.2, h * 0.8); g.lineTo(w * 0.05, h); g.moveTo(w * 0.8, h * 0.8); g.lineTo(w * 0.95, h); g.stroke();
    g.font = F(9 * s, 700); g.fillStyle = '#e8fff6'; g.fillText('KAM ' + (arg || '2').toUpperCase(), 6 * s, 6 * s); g.fillStyle = Math.floor(d.t * 2) % 2 ? '#ff4a3a' : 'transparent'; g.beginPath(); g.arc(w - 10 * s, 10 * s, 3 * s, 0, 7); g.fill();
    g.fillStyle = '#b8d8cc'; g.textAlign = 'right'; g.fillText(new Date().toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul' }), w - 6 * s, h - 14 * s); g.textAlign = 'left';
  }
  p_galley(g: CanvasRenderingContext2D, w: number, h: number, d: ShipData, p: Pal) {
    const s = this.head(g, w, h, 'MUTFAK', 'GLY', p); g.font = F(10 * s);
    [['SU TANKI', '%74'], ['ISITICI', d.mood === 'night' ? 'KAPALI' : '62 °C'], ['ERİŞTE', '3 KUTU'], ['ÇAY', 'DEMLENİYOR']].forEach(([k, v], i) => { g.fillStyle = p.D; g.fillText(k, 8 * s, 34 * s + i * 22 * s); g.fillStyle = p.A; g.textAlign = 'right'; g.fillText(v, w - 8 * s, 34 * s + i * 22 * s); g.textAlign = 'left'; });
  }
  p_bunk(g: CanvasRenderingContext2D, w: number, h: number, d: ShipData, p: Pal, arg: string) {
    const s = h / 90; g.font = C(18 * s); g.fillStyle = p.A; g.fillText('RANZA ' + (arg || '1'), 6 * s, 6 * s);
    g.font = F(9 * s); g.fillStyle = p.P; g.fillText(new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' }), 6 * s, 34 * s);
    g.fillStyle = p.D; g.fillText('ALARM 06:30 · IŞIK %20', 6 * s, 52 * s);
  }
  p_water(g: CanvasRenderingContext2D, w: number, h: number, d: ShipData, p: Pal) {
    const s = this.head(g, w, h, 'SU · ATIK', 'H2O', p);
    this.bar(g, 8 * s, 36 * s, w - 16 * s, 0.74, 'TEMİZ SU', '%74', p, s); this.bar(g, 8 * s, 62 * s, w - 16 * s, 0.31, 'GRİ SU', '%31', p, s); this.bar(g, 8 * s, 88 * s, w - 16 * s, 0.12, 'ATIK', '%12', p, s);
  }
  p_map(g: CanvasRenderingContext2D, w: number, h: number, d: ShipData, p: Pal) {
    const s = this.head(g, w, h, 'GEMİ PLANI', 'DK-T1', p);
    const rooms: [string, number, number, number, number][] = [['UYKU', 0.3, 3.7, -2.9, 2.9], ['HİJ', 3.9, 6.5, -2.9, 2.9], ['YAŞAM', 6.7, 11, -2.9, 2.9], ['KOKPİT', 11.2, 15.4, -2.9, 2.9]];
    const X = (y: number) => 8 * s + (y / 16) * (w - 16 * s), Y = (x: number) => h * 0.55 + (x / 3) * h * 0.3;
    for (const [n, y0, y1, x0, x1] of rooms) { const on = d.room && n.startsWith(d.room.slice(0, 3).toUpperCase()); g.strokeStyle = on ? p.A : p.P; g.strokeRect(X(y0), Y(x0), X(y1) - X(y0), Y(x1) - Y(x0)); g.font = F(8 * s); g.fillStyle = on ? p.A : p.D; g.fillText(n, X(y0) + 3 * s, Y(x0) + 3 * s); }
  }
}
