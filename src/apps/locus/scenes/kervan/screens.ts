/*
 * Kokpit ekranları (CanvasTexture): canlı gemi kaydından okunan değerler + mod durumu. Fosfor yeşili/kehribar,
 * tarama çizgileri. Her ekran yarım saniyede bir yeniden çizilir (ucuz).
 */
import * as THREE from 'three';

export interface ScreenData {
  name: string; chassis: string; engine: string; core: string;
  armor: number; shield: number; thrust: number; powerDraw: number; powerOutput: number;
  skarnit: number; skarnitMax: number; mass: number; maxMass: number; cargoUsed: number; cargoCap: number;
  warnings: string[]; mood: string; moodLabel: string; t: number;
}
const SIZES: [number, number][] = [[512, 266], [512, 266], [640, 290], [256, 146], [384, 256]];
const F = (px: number, w = 600) => `${w} ${px}px "JetBrains Mono", "DejaVu Sans Mono", ui-monospace, monospace`;
const fmt = (n: number, d = 0) => (Number.isFinite(n) ? n : 0).toLocaleString('tr-TR', { maximumFractionDigits: d, minimumFractionDigits: d });

export class Screens {
  canvases: HTMLCanvasElement[] = []; tex: THREE.CanvasTexture[] = [];
  constructor() {
    for (const [w, h] of SIZES) {
      const c = document.createElement('canvas'); c.width = w; c.height = h; this.canvases.push(c);
      const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; this.tex.push(t);
    }
  }
  draw(d: ScreenData) {
    const alarm = d.mood === 'alarm';
    const P = alarm ? '#ff5a4a' : '#7fe6c8', A = alarm ? '#ffb0a0' : '#f2c46d', DIM = alarm ? 'rgba(255,90,74,.35)' : 'rgba(127,230,200,.28)', BG = alarm ? '#120504' : '#03100d';
    this.canvases.forEach((c, i) => {
      const g = c.getContext('2d')!; const w = c.width, h = c.height;
      g.fillStyle = BG; g.fillRect(0, 0, w, h);
      g.save();
      if (i === 0) this.sys(g, w, h, d, P, A, DIM);
      else if (i === 1) this.power(g, w, h, d, P, A, DIM);
      else if (i === 2) this.nav(g, w, h, d, P, A, DIM);
      else if (i === 3) this.small(g, w, h, d, P, A);
      else this.tablet(g, w, h, d);
      g.restore();
      if (i !== 4) { g.fillStyle = 'rgba(0,0,0,.22)'; for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1); const gr = g.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, w * 0.7); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.55)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
      this.tex[i].needsUpdate = true;
    });
  }
  private head(g: CanvasRenderingContext2D, w: number, t: string, code: string, P: string, DIM: string) {
    g.fillStyle = P; g.font = F(15, 700); g.textBaseline = 'top'; g.fillText(t, 14, 10);
    g.font = F(11); g.fillStyle = DIM; g.textAlign = 'right'; g.fillText(code, w - 14, 12); g.textAlign = 'left';
    g.fillStyle = DIM; g.fillRect(14, 32, w - 28, 1);
  }
  private bar(g: CanvasRenderingContext2D, x: number, y: number, w: number, v: number, label: string, val: string, P: string, A: string, DIM: string) {
    g.font = F(12); g.fillStyle = DIM; g.fillText(label, x, y); g.textAlign = 'right'; g.fillStyle = A; g.fillText(val, x + w, y); g.textAlign = 'left';
    g.fillStyle = DIM; g.fillRect(x, y + 17, w, 6); g.fillStyle = v > 1 ? '#ff5a4a' : P; g.fillRect(x, y + 17, w * Math.max(0, Math.min(1, v)), 6);
    for (let k = 1; k < 10; k++) { g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x + (w * k) / 10, y + 17, 1, 6); }
  }
  private sys(g: CanvasRenderingContext2D, w: number, h: number, d: ScreenData, P: string, A: string, DIM: string) {
    this.head(g, w, 'SİSTEM DURUMU', 'DK-T1 · SYS', P, DIM);
    g.font = F(13); g.fillStyle = A; g.fillText(d.name.toUpperCase(), 14, 42); g.fillStyle = DIM; g.fillText(d.chassis, 14, 60);
    this.bar(g, 14, 84, w - 28, d.armor / 100, 'KABİN ZIRHI', fmt(d.armor), P, A, DIM);
    this.bar(g, 14, 118, w - 28, d.shield / 100, 'KALKAN', fmt(d.shield), P, A, DIM);
    this.bar(g, 14, 152, w - 28, d.mass / Math.max(1, d.maxMass), 'KÜTLE', `${fmt(d.mass)} / ${fmt(d.maxMass)} t`, P, A, DIM);
    this.bar(g, 14, 186, w - 28, d.cargoUsed / Math.max(1, d.cargoCap), 'KARGO', `${fmt(d.cargoUsed)} / ${fmt(d.cargoCap)}`, P, A, DIM);
    g.font = F(12, 700); g.fillStyle = d.warnings.length ? '#ffb347' : P;
    g.fillText(d.warnings.length ? '▲ ' + d.warnings[0].slice(0, 44) : '● TÜM SİSTEMLER NOMİNAL', 14, 228);
    g.fillStyle = DIM; g.font = F(11); g.textAlign = 'right'; g.fillText(d.moodLabel.toUpperCase(), w - 14, 246); g.textAlign = 'left';
  }
  private power(g: CanvasRenderingContext2D, w: number, h: number, d: ScreenData, P: string, A: string, DIM: string) {
    this.head(g, w, 'GÜÇ · ÇEKİRDEK', 'PWR-02', P, DIM);
    g.font = F(12); g.fillStyle = DIM; g.fillText('MOTOR', 14, 42); g.fillText('ÇEKİRDEK', 14, 60);
    g.fillStyle = A; g.fillText(d.engine.slice(0, 36), 100, 42); g.fillText(d.core.slice(0, 36), 100, 60);
    this.bar(g, 14, 84, w - 28, d.powerDraw / Math.max(1, d.powerOutput), 'GÜÇ ÇEKİŞİ', `${fmt(d.powerDraw)} / ${fmt(d.powerOutput)}`, P, A, DIM);
    this.bar(g, 14, 118, w - 28, d.skarnit / Math.max(1, d.skarnitMax), 'SKARNİT', `${fmt(d.skarnit, 1)} / ${fmt(d.skarnitMax)}`, P, A, DIM);
    // live waveform
    const y0 = 196, amp = d.mood === 'launch' ? 30 : d.mood === 'alarm' ? 22 : 12;
    g.strokeStyle = DIM; g.strokeRect(14, 156, w - 28, 80);
    g.strokeStyle = P; g.lineWidth = 2; g.beginPath();
    for (let x = 0; x <= w - 28; x += 3) { const t = d.t * 2 + x * 0.045; const y = y0 + Math.sin(t) * amp * 0.6 + Math.sin(t * 2.7 + 1) * amp * 0.3 + Math.sin(t * 7.1) * amp * 0.1; x ? g.lineTo(14 + x, y) : g.moveTo(14 + x, y); }
    g.stroke(); g.lineWidth = 1;
    g.font = F(11); g.fillStyle = DIM; g.fillText(`İTKİ ${fmt(d.thrust)}`, 20, 160 + 4);
  }
  private nav(g: CanvasRenderingContext2D, w: number, h: number, d: ScreenData, P: string, A: string, DIM: string) {
    this.head(g, w, 'SEYİR · YAKIN ALAN', 'NAV-03 · PARK', P, DIM);
    const cx = w * 0.36, cy = 162, R = 112;
    g.strokeStyle = DIM; for (let r = 1; r <= 4; r++) { g.beginPath(); g.arc(cx, cy, (R * r) / 4, 0, Math.PI * 2); g.stroke(); }
    g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke();
    const a = (d.t * 0.9) % (Math.PI * 2);
    const sw = g.createConicGradient ? g.createConicGradient(a - 0.6, cx, cy) : null;
    if (sw) { sw.addColorStop(0, 'rgba(0,0,0,0)'); sw.addColorStop(0.095, d.mood === 'alarm' ? 'rgba(255,90,74,.35)' : 'rgba(127,230,200,.35)'); sw.addColorStop(0.1, 'rgba(0,0,0,0)'); g.fillStyle = sw; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill(); }
    const blips = [[0.42, -0.5], [0.7, 0.3], [-0.55, -0.22], [0.15, 0.78], [-0.3, 0.52], [0.86, -0.12]];
    blips.forEach(([bx, by], k) => { const fade = 0.4 + 0.6 * Math.abs(Math.sin(d.t * 0.7 + k)); g.fillStyle = k === 0 ? A : P; g.globalAlpha = fade; g.fillRect(cx + bx * R - 2, cy + by * R - 2, 4, 4); });
    g.globalAlpha = 1; g.fillStyle = A; g.beginPath(); g.moveTo(cx, cy - 7); g.lineTo(cx - 5, cy + 5); g.lineTo(cx + 5, cy + 5); g.closePath(); g.fill();
    g.font = F(12); const tx = w * 0.7;
    const rows: [string, string][] = [['KONUM', 'SABİT'], ['HIZ', '0,0 m/s'], ['GAZ DEVİ', '≈ 1,5 km'], ['ENKAZ', '6 cisim'], ['ROTA', '—'], ['ZAMAN', new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' })]];
    rows.forEach(([k, v], i) => { g.fillStyle = DIM; g.fillText(k, tx, 50 + i * 36); g.fillStyle = i === 2 ? A : P; g.font = F(15, 700); g.fillText(v, tx, 64 + i * 36); g.font = F(12); });
  }
  private small(g: CanvasRenderingContext2D, w: number, h: number, d: ScreenData, P: string, A: string) {
    g.textBaseline = 'middle'; g.fillStyle = A; g.font = F(46, 700); g.textAlign = 'center';
    g.fillText(d.mood === 'launch' ? '0,4' : '0,0', w / 2, h * 0.42); g.font = F(14, 700); g.fillStyle = P;
    g.fillText(d.mood === 'launch' ? 'KALKIŞ HAZIR' : d.mood === 'alarm' ? 'ALARM' : 'PARK', w / 2, h * 0.8); g.textAlign = 'left';
  }
  private tablet(g: CanvasRenderingContext2D, w: number, h: number, d: ScreenData) {
    g.fillStyle = '#e9e3d4'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2a2622'; g.font = F(17, 700); g.textBaseline = 'top'; g.fillText('SEFER NOTLARI', 18, 14);
    g.fillStyle = '#9c3b2a'; g.fillRect(18, 38, 120, 2);
    g.font = F(13, 500); g.fillStyle = '#3a342e';
    const lines = ['· Skarnit hattı: sızıntı yok', '· Sol yan tank kapağı sıkı', '· Kristaller titriyor? bak.', '· Erişte stoku: 3 kutu', '· Alt güverte kapağı kapalı'];
    lines.forEach((l, i) => g.fillText(l, 18, 54 + i * 30));
    g.fillStyle = '#7a7266'; g.font = F(11); g.fillText(d.name.toUpperCase(), 18, h - 22);
  }
  dispose() { this.tex.forEach((t) => t.dispose()); }
}
