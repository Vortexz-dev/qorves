/** Panoyu PNG olarak dışa aktar: içerik sınırları, ızgara, bölgeler, ipler, kartlar ve görseller. */
import type { Card, Link } from './types';
import { hexOf, STATUS, TYPES } from './types';
import { pinOf, linkGeom } from './geom';

const loadImg = (src: string) => new Promise<HTMLImageElement | null>((r) => { if (!src) return r(null); const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });
function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, lh: number, maxY: number) {
  for (const para of text.replace(/[*`#=~]/g, '').split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const t = line ? line + ' ' + word : word;
      if (g.measureText(t).width > w && line) { if (y > maxY) return y; g.fillText(line, x, y); y += lh; line = word; } else line = t;
    }
    if (y > maxY) return y; g.fillText(line, x, y); y += lh;
  }
  return y;
}
export async function exportPng(name: string, cards: Card[], links: Link[], img: (id?: string) => Promise<string>) {
  if (!cards.length) throw new Error('Pano boş');
  const pad = 80, x0 = Math.min(...cards.map((c) => c.x)) - pad, y0 = Math.min(...cards.map((c) => c.y)) - pad - 40;
  const x1 = Math.max(...cards.map((c) => c.x + c.w)) + pad, y1 = Math.max(...cards.map((c) => c.y + (c.fold ? 44 : c.h))) + pad;
  const sc = Math.min(2, 8000 / Math.max(x1 - x0, y1 - y0)), W = Math.ceil((x1 - x0) * sc), H = Math.ceil((y1 - y0) * sc);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!;
  g.scale(sc, sc); g.translate(-x0, -y0);
  g.fillStyle = '#070a12'; g.fillRect(x0, y0, x1 - x0, y1 - y0);
  g.strokeStyle = 'rgba(0,240,255,.06)'; g.lineWidth = 1;
  for (let x = Math.floor(x0 / 40) * 40; x < x1; x += 40) { g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke(); }
  for (let y = Math.floor(y0 / 40) * 40; y < y1; y += 40) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); }
  g.font = '600 18px Orbitron, sans-serif'; g.fillStyle = '#fcee0a'; g.fillText('REDTHREAD // ' + name.toUpperCase(), x0 + 24, y0 + 40);
  g.font = '12px "Share Tech Mono", monospace'; g.fillStyle = '#7d8ea3'; g.fillText(new Date().toLocaleString('tr-TR'), x0 + 24, y0 + 60);
  const byId = Object.fromEntries(cards.map((c) => [c.id, c]));
  const sorted = [...cards].sort((a, b) => (a.t === 'zone' ? -1 : 0) - (b.t === 'zone' ? -1 : 0) || a.z - b.z);
  // bölgeler önce
  for (const c of sorted.filter((c) => c.t === 'zone')) {
    const col = hexOf(c.col); g.fillStyle = col + '14'; g.fillRect(c.x, c.y, c.w, c.h); g.setLineDash([8, 6]); g.strokeStyle = col + 'aa'; g.strokeRect(c.x, c.y, c.w, c.h); g.setLineDash([]);
    g.fillStyle = col; g.font = '600 15px Orbitron, sans-serif'; g.fillText((c.title || 'Bölge').toUpperCase(), c.x + 34, c.y + 26);
  }
  // kartlar
  for (const c of sorted.filter((c) => c.t !== 'zone')) {
    const col = hexOf(c.col), h = c.fold ? 44 : c.h;
    g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 18; g.shadowOffsetY = 6;
    g.fillStyle = c.t === 'sticky' ? col : '#0d1220'; g.fillRect(c.x, c.y, c.w, h); g.restore();
    g.fillStyle = col; if (c.t !== 'sticky') g.fillRect(c.x, c.y, c.w, 3);
    const ink = c.t === 'sticky' ? '#141018' : '#d8f6ff';
    g.font = '10px "Share Tech Mono", monospace'; g.fillStyle = c.t === 'sticky' ? '#14101899' : col; g.fillText(TYPES[c.t].short + (c.ref ? ' · ' + c.ref : ''), c.x + 12, c.y + 22);
    g.font = '600 15px Rajdhani, sans-serif'; g.fillStyle = ink; g.fillText((c.title || '').slice(0, 40), c.x + 12, c.y + 42);
    if (c.fold) continue;
    let y = c.y + 60;
    if (c.img) {
      const im = await loadImg(await img(c.img));
      if (im) { const iw = c.w - 24, ih = c.t === 'person' ? 130 : h - 80, s = Math.max(iw / im.width, ih / im.height), sw = iw / s, sh = ih / s;
        g.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, c.x + 12, y, iw, ih); y += ih + 14; }
    }
    if (c.t === 'person' && c.status) { const st = STATUS[c.status]; g.fillStyle = st.hex; g.font = '11px "Share Tech Mono", monospace'; g.fillText('■ ' + st.label.toUpperCase() + (c.role ? '  ·  ' + c.role : ''), c.x + 12, y); y += 18; }
    if (c.t === 'evidence') { g.fillStyle = c.ver ? '#2bff9a' : '#ffb020'; g.font = '11px "Share Tech Mono", monospace'; g.fillText((c.ver ? 'DOĞRULANDI' : 'DOĞRULANMADI') + (c.src ? ' · ' + c.src : ''), c.x + 12, y); y += 18; }
    g.fillStyle = ink; g.font = '13px Rajdhani, sans-serif'; wrap(g, c.body || '', c.x + 12, y, c.w - 24, 17, c.y + h - 12);
  }
  // ipler en üstte (gerçek pano gibi)
  for (const l of links) {
    const a = byId[l.a], b = byId[l.b]; if (!a || !b) continue;
    const G = linkGeom(a, b, l.curve), col = hexOf(l.col);
    g.strokeStyle = col; g.lineWidth = 2.2; g.setLineDash(l.style === 'dashed' ? [10, 7] : l.style === 'dotted' ? [2, 6] : []); g.lineCap = 'round';
    g.beginPath(); g.moveTo(G.ax, G.ay); if (l.curve) g.quadraticCurveTo(G.cx, G.cy, G.bx, G.by); else g.lineTo(G.bx, G.by); g.stroke(); g.setLineDash([]);
    if (l.arrow) { g.fillStyle = col; g.beginPath(); const { x, y, ang } = G.arrow; g.moveTo(x + Math.cos(ang) * 9, y + Math.sin(ang) * 9); g.lineTo(x + Math.cos(ang + 2.5) * 9, y + Math.sin(ang + 2.5) * 9); g.lineTo(x + Math.cos(ang - 2.5) * 9, y + Math.sin(ang - 2.5) * 9); g.fill(); }
    if (l.label) { g.font = '12px "Share Tech Mono", monospace'; const tw = g.measureText(l.label).width; g.fillStyle = '#05060bee'; g.fillRect(G.mx - tw / 2 - 6, G.my - 10, tw + 12, 20); g.fillStyle = col; g.fillText(l.label, G.mx - tw / 2, G.my + 4); }
  }
  for (const c of cards) { const p = pinOf(c); g.fillStyle = hexOf(c.col); g.beginPath(); g.arc(p.x, p.y, 5, 0, 7); g.fill(); g.fillStyle = '#fff8'; g.beginPath(); g.arc(p.x - 1.5, p.y - 1.5, 1.6, 0, 7); g.fill(); }
  return new Promise<Blob>((r, j) => cv.toBlob((b) => (b ? r(b) : j(new Error('PNG oluşturulamadı'))), 'image/png'));
}
