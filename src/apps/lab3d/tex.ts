/*
 * Lab3D prosedürel dokular: tek seferde canvas'ta üretilir (indirme yok). Gövde paneli, güverte, tehlike şeridi, çıkartma yazıları.
 * Her doku renk + pürüzlülük + normal üçlüsüyle gelir; motorun PBR ışığında gerçek metal gibi parlasın diye.
 */
import * as THREE from 'three';

export function rng(seed: number) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const cv = (w: number, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const ctx = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;

/** Gri tonlu yükseklik kanvasından normal haritası (Sobel). */
function normalFrom(h: HTMLCanvasElement, strength: number): HTMLCanvasElement {
  const w = h.width, H = h.height, src = ctx(h).getImageData(0, 0, w, H).data, out = cv(w, H), o = ctx(out), img = o.createImageData(w, H), d = img.data;
  const at = (x: number, y: number) => src[(((y + H) % H) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
    const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
    let nx = -dx * strength, ny = dy * strength, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * w + x) * 4; d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  o.putImageData(img, 0, 0); return out;
}
function speckle(g: CanvasRenderingContext2D, w: number, h: number, r: () => number, n: number, col: () => string, size: [number, number]) {
  for (let i = 0; i < n; i++) { g.fillStyle = col(); const s = size[0] + r() * (size[1] - size[0]); g.fillRect(r() * w, r() * h, s, s); }
}
function streaks(g: CanvasRenderingContext2D, w: number, h: number, r: () => number, n: number, rgba: string) {
  for (let i = 0; i < n; i++) { const x = r() * w, y = r() * h, len = 20 + r() * 140, wd = 1 + r() * 5; const gr = g.createLinearGradient(x, y, x, y + len); gr.addColorStop(0, rgba); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x, y, wd, len); }
}
export interface PBR { map: THREE.Texture; roughnessMap: THREE.Texture; normalMap: THREE.Texture; metalnessMap?: THREE.Texture; alphaMap?: THREE.Texture }
const tex = (c: HTMLCanvasElement, srgb = false) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };

/** Gövde levhaları: rastgele bölünmüş paneller, perçinler, kir izleri, pas lekeleri. Taban rengi beyaz-gri; boya rengi malzemeden gelir. */
export function hullTex(seed = 7, size = 1024): PBR {
  const r = rng(seed), C = cv(size), R = cv(size), Hh = cv(size), c = ctx(C), rr = ctx(R), h = ctx(Hh);
  c.fillStyle = '#c9ccd0'; c.fillRect(0, 0, size, size); rr.fillStyle = '#7a7a7a'; rr.fillRect(0, 0, size, size); h.fillStyle = '#808080'; h.fillRect(0, 0, size, size);
  const rects: [number, number, number, number][] = [];
  const split = (x: number, y: number, w: number, hh: number, d: number) => {
    if (d > 4 || (d > 1 && r() < 0.22) || w < 90 || hh < 90) { rects.push([x, y, w, hh]); return; }
    if (w > hh ? r() < 0.8 : r() < 0.2) { const s = Math.round(w * (0.3 + r() * 0.4)); split(x, y, s, hh, d + 1); split(x + s, y, w - s, hh, d + 1); }
    else { const s = Math.round(hh * (0.3 + r() * 0.4)); split(x, y, w, s, d + 1); split(x, y + s, w, hh - s, d + 1); }
  };
  split(0, 0, size, size, 0);
  for (const [x, y, w, hh] of rects) {
    const v = 190 + Math.floor(r() * 40), up = r() < 0.3;
    c.fillStyle = `rgb(${v},${v + 2},${v + 5})`; c.fillRect(x + 2, y + 2, w - 4, hh - 4);
    const rv = 90 + Math.floor(r() * 60); rr.fillStyle = `rgb(${rv},${rv},${rv})`; rr.fillRect(x + 2, y + 2, w - 4, hh - 4);
    h.fillStyle = up ? '#8c8c8c' : '#808080'; h.fillRect(x + 3, y + 3, w - 6, hh - 6);
    // oluklar
    h.strokeStyle = '#202020'; h.lineWidth = 3; h.strokeRect(x + 1.5, y + 1.5, w - 3, hh - 3);
    c.strokeStyle = 'rgba(40,42,46,.85)'; c.lineWidth = 2.5; c.strokeRect(x + 1.5, y + 1.5, w - 3, hh - 3);
    rr.strokeStyle = '#d8d8d8'; rr.lineWidth = 3; rr.strokeRect(x + 1.5, y + 1.5, w - 3, hh - 3);
    // kenar aşınması (açık)
    c.strokeStyle = 'rgba(245,247,250,.35)'; c.lineWidth = 1; c.strokeRect(x + 4, y + 4, w - 8, hh - 8);
    // perçinler
    if (r() < 0.75) { const step = 22 + Math.floor(r() * 14); for (let px = x + 10; px < x + w - 6; px += step) for (const py of [y + 9, y + hh - 9]) { h.fillStyle = '#b4b4b4'; h.beginPath(); h.arc(px, py, 2.6, 0, 7); h.fill(); c.fillStyle = 'rgba(70,72,76,.9)'; c.beginPath(); c.arc(px, py, 2.4, 0, 7); c.fill(); c.fillStyle = 'rgba(255,255,255,.5)'; c.fillRect(px - 1, py - 1.5, 1.2, 1.2); } }
    // erişim kapağı
    if (w > 160 && hh > 120 && r() < 0.25) { const aw = 40 + r() * 50, ah = 26 + r() * 30, ax = x + 14 + r() * (w - aw - 28), ay = y + 14 + r() * (hh - ah - 28); h.strokeStyle = '#303030'; h.lineWidth = 2; h.strokeRect(ax, ay, aw, ah); c.strokeStyle = 'rgba(30,30,34,.8)'; c.lineWidth = 1.5; c.strokeRect(ax, ay, aw, ah); }
  }
  // kir, pas, çizik
  streaks(c, size, size, r, 160, 'rgba(40,34,28,.28)');
  speckle(c, size, size, r, 4000, () => `rgba(${30 + r() * 30},${28 + r() * 20},${24 + r() * 10},${0.05 + r() * 0.12})`, [1, 3]);
  for (let i = 0; i < 26; i++) { const x = r() * size, y = r() * size, rad = 6 + r() * 26; const g = c.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, 'rgba(120,62,30,.55)'); g.addColorStop(1, 'rgba(120,62,30,0)'); c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2); rr.fillStyle = 'rgba(230,230,230,.5)'; rr.beginPath(); rr.arc(x, y, rad * 0.6, 0, 7); rr.fill(); }
  rr.globalAlpha = 0.35; streaks(rr, size, size, r, 140, 'rgba(220,220,220,.6)'); rr.globalAlpha = 1;
  c.strokeStyle = 'rgba(235,238,242,.25)'; c.lineWidth = 0.8; for (let i = 0; i < 90; i++) { const x = r() * size, y = r() * size, a = r() * 6.28, l = 6 + r() * 30; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
  return { map: tex(C, true), roughnessMap: tex(R), normalMap: tex(normalFrom(Hh, 2.2)) };
}

/** Güverte: 4 m'lik levhalar, kaymaz desen, cıvatalar, yağ/ıslak lekeler (çok düşük pürüzlülük → yansıma). */
export function deckTex(seed = 3, size = 1024): PBR & { alphaMap: THREE.Texture } {
  const r = rng(seed), C = cv(size), R = cv(size), Hh = cv(size), A = cv(size), c = ctx(C), rr = ctx(R), h = ctx(Hh), a = ctx(A);
  c.fillStyle = '#3a3d42'; c.fillRect(0, 0, size, size); rr.fillStyle = '#8a8a8a'; rr.fillRect(0, 0, size, size); h.fillStyle = '#808080'; h.fillRect(0, 0, size, size); a.fillStyle = '#f0f0f0'; a.fillRect(0, 0, size, size);
  const n = 2, s = size / n; // doku 2x2 levha = 8 m
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = i * s, y = j * s, v = 52 + Math.floor(r() * 16), plate = r();
    c.fillStyle = `rgb(${v},${v + 3},${v + 7})`; c.fillRect(x + 4, y + 4, s - 8, s - 8);
    if (plate < 0.5) { // kaymaz baklava deseni
      for (let py = y + 14; py < y + s - 10; py += 14) for (let px = x + 14 + ((py / 14) % 2) * 7; px < x + s - 10; px += 14) { const o = ((px + py) / 14) % 2 ? 1 : -1; h.strokeStyle = '#a0a0a0'; h.lineWidth = 2.4; h.beginPath(); h.moveTo(px - 4, py - 2 * o); h.lineTo(px + 4, py + 2 * o); h.stroke(); c.strokeStyle = 'rgba(120,126,134,.55)'; c.lineWidth = 2; c.beginPath(); c.moveTo(px - 4, py - 2 * o); c.lineTo(px + 4, py + 2 * o); c.stroke(); }
    } else { // düz levha + iç çerçeve
      h.strokeStyle = '#6c6c6c'; h.lineWidth = 3; h.strokeRect(x + s * 0.12, y + s * 0.12, s * 0.76, s * 0.76); c.strokeStyle = 'rgba(20,22,26,.6)'; c.lineWidth = 2; c.strokeRect(x + s * 0.12, y + s * 0.12, s * 0.76, s * 0.76);
    }
    h.strokeStyle = '#141414'; h.lineWidth = 7; h.strokeRect(x + 2, y + 2, s - 4, s - 4); c.strokeStyle = '#121418'; c.lineWidth = 5; c.strokeRect(x + 2, y + 2, s - 4, s - 4); rr.strokeStyle = '#e0e0e0'; rr.lineWidth = 6; rr.strokeRect(x + 2, y + 2, s - 4, s - 4);
    for (const [bx, by] of [[x + 16, y + 16], [x + s - 16, y + 16], [x + 16, y + s - 16], [x + s - 16, y + s - 16], [x + s / 2, y + 16], [x + s / 2, y + s - 16]]) { h.fillStyle = '#c8c8c8'; h.beginPath(); h.arc(bx, by, 5, 0, 7); h.fill(); c.fillStyle = '#6a6e74'; c.beginPath(); c.arc(bx, by, 4.5, 0, 7); c.fill(); c.fillStyle = '#25272b'; c.fillRect(bx - 3, by - 0.8, 6, 1.6); }
  }
  // lastik izleri, kir, ıslak lekeler
  c.globalAlpha = 0.18; for (let i = 0; i < 10; i++) { c.strokeStyle = '#0c0d0f'; c.lineWidth = 10 + r() * 14; c.beginPath(); const y0 = r() * size; c.moveTo(-20, y0); c.bezierCurveTo(size * 0.3, y0 + (r() - 0.5) * 300, size * 0.7, y0 + (r() - 0.5) * 300, size + 20, y0 + (r() - 0.5) * 200); c.stroke(); } c.globalAlpha = 1;
  speckle(c, size, size, r, 9000, () => `rgba(${r() < 0.5 ? 10 : 140},${r() < 0.5 ? 10 : 140},${r() < 0.5 ? 12 : 150},${0.04 + r() * 0.08})`, [1, 2.5]);
  for (let i = 0; i < 14; i++) {
    const x = r() * size, y = r() * size, rad = 30 + r() * 110, sx = 0.5 + r();
    const paint = (g: CanvasRenderingContext2D, col: string, edge: string) => { g.save(); g.translate(x, y); g.scale(sx, 1); const gr = g.createRadialGradient(0, 0, 0, 0, 0, rad); gr.addColorStop(0, col); gr.addColorStop(0.7, col); gr.addColorStop(1, edge); g.fillStyle = gr; g.beginPath(); for (let k = 0; k <= 18; k++) { const an = (k / 18) * 6.283, rd = rad * (0.75 + r() * 0.3); k ? g.lineTo(Math.cos(an) * rd, Math.sin(an) * rd) : g.moveTo(rd, 0); } g.fill(); g.restore(); };
    paint(c, 'rgba(14,15,18,.45)', 'rgba(14,15,18,0)'); paint(rr, 'rgba(42,42,42,1)', 'rgba(42,42,42,0)'); paint(a, 'rgba(178,178,178,1)', 'rgba(178,178,178,0)');
  }
  rr.globalAlpha = 0.5; speckle(rr, size, size, r, 3000, () => (r() < 0.5 ? '#606060' : '#b0b0b0'), [1, 4]); rr.globalAlpha = 1;
  return { map: tex(C, true), roughnessMap: tex(R), normalMap: tex(normalFrom(Hh, 2.6)), alphaMap: tex(A) };
}

/** Sarı-siyah tehlike şeridi (aşınmış). */
export function hazardTex(seed = 11): THREE.Texture {
  const r = rng(seed), C = cv(256, 64), c = ctx(C); c.fillStyle = '#16171a'; c.fillRect(0, 0, 256, 64);
  c.fillStyle = '#e8b416'; for (let x = -64; x < 320; x += 48) { c.beginPath(); c.moveTo(x, 64); c.lineTo(x + 24, 64); c.lineTo(x + 88, 0); c.lineTo(x + 64, 0); c.fill(); }
  speckle(c, 256, 64, r, 900, () => `rgba(20,20,22,${0.2 + r() * 0.5})`, [1, 3]);
  const t = tex(C, true); return t;
}

/** Şablon (stencil) yazı çıkartması, şeffaf zemin, aşınma. */
export function stencilTex(lines: { t: string; px: number; col: string; y: number; w?: number }[], w = 1024, h = 256, seed = 5): THREE.Texture {
  const r = rng(seed), C = cv(w, h), c = ctx(C); c.clearRect(0, 0, w, h); c.textBaseline = 'middle';
  for (const L of lines) { c.font = `${L.w ?? 800} ${L.px}px Orbitron, "Arial Black", sans-serif`; c.fillStyle = L.col; c.fillText(L.t, 12, L.y); }
  c.globalCompositeOperation = 'destination-out'; speckle(c, w, h, r, 2600, () => `rgba(0,0,0,${0.3 + r() * 0.7})`, [1, 4]); c.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(C); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** Yumuşak parıltı (sprite) dokusu. */
export function glowTex(): THREE.Texture {
  const C = cv(128), c = ctx(C), g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,.55)'); g.addColorStop(0.45, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(C); return t;
}

/** Konsol ekranı: canlı güncellenen küçük kanvas (dalga formu + satırlar). */
export class Screen {
  c = cv(512, 288); g = ctx(this.c); tex = new THREE.CanvasTexture(this.c); private t = 0;
  constructor(private title: string, private col = '#33e6ff', private lines: string[] = []) { this.tex.colorSpace = THREE.SRGBColorSpace; this.draw(0); }
  setCol(c: string) { this.col = c; }
  draw(dt: number) {
    this.t += dt; const g = this.g, W = 512, H = 288, t = this.t; g.fillStyle = '#04080c'; g.fillRect(0, 0, W, H);
    g.strokeStyle = this.col; g.globalAlpha = 0.25; g.lineWidth = 1; for (let x = 0; x < W; x += 32) { g.beginPath(); g.moveTo(x, 40); g.lineTo(x, H); g.stroke(); } for (let y = 40; y < H; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    g.globalAlpha = 1; g.fillStyle = this.col; g.font = '700 22px Orbitron, sans-serif'; g.fillText(this.title, 16, 28); g.fillRect(16, 36, W - 32, 2);
    g.lineWidth = 2.5; g.beginPath(); for (let x = 0; x <= W; x += 4) { const y = 150 + Math.sin(x * 0.03 + t * 3) * 26 * Math.sin(t * 0.7 + x * 0.004) + Math.sin(x * 0.11 - t * 7) * 6; x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
    g.globalAlpha = 0.55; g.beginPath(); for (let x = 0; x <= W; x += 4) { const y = 150 + Math.cos(x * 0.02 - t * 2) * 34; x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); g.globalAlpha = 1;
    g.font = '16px ui-monospace, monospace'; this.lines.forEach((l, i) => { g.globalAlpha = 0.55 + 0.45 * ((Math.floor(t * 2) + i) % 5 === 0 ? 0 : 1); g.fillText(l, 16, 214 + i * 22); }); g.globalAlpha = 1;
    for (let i = 0; i < 12; i++) { const hh = 8 + Math.abs(Math.sin(t * (1.3 + i * 0.37) + i)) * 40; g.fillRect(W - 200 + i * 15, 270 - hh, 9, hh); }
    this.tex.needsUpdate = true;
  }
  dispose() { this.tex.dispose(); }
}
