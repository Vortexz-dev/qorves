/** RedThread yardımcıları: görsel sıkıştırma, sesler, basit markdown. */
import { sfxBus } from '../../lib/sfx';

/** Görseli (dosya / veri adresi / adres) en fazla ~600k karakterlik webp/jpeg veri adresine sıkıştırır. */
export async function compress(input: Blob | string, maxSide = 1600, budget = 600_000): Promise<string> {
  const url = typeof input === 'string' ? input : URL.createObjectURL(input);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => rej(new Error('Görsel okunamadı')); i.src = url;
    });
    let side = maxSide;
    for (let n = 0; n < 7; n++) {
      const s = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
      const g = c.getContext('2d')!; g.fillStyle = '#0b0e17'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      for (const q of [0.86, 0.74, 0.6]) {
        let d = c.toDataURL('image/webp', q); if (!d.startsWith('data:image/webp')) d = c.toDataURL('image/jpeg', q);
        if (d.length <= budget) return d;
      }
      side = Math.round(side * 0.72);
    }
    throw new Error('Görsel çok büyük');
  } finally { if (typeof input !== 'string') URL.revokeObjectURL(url); }
}

// ---------- dokunsal sesler (prosedürel) ----------
function env(t: number, dur: number, peak: number, g: GainNode, c: AudioContext) {
  g.gain.setValueAtTime(0.0001, c.currentTime + t); g.gain.exponentialRampToValueAtTime(peak, c.currentTime + t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t + dur);
}
function osc(f: number, dur: number, type: OscillatorType, peak: number, t = 0, glide = 0, lp = 0) {
  try {
    const { c, out } = sfxBus(); const o = c.createOscillator(), g = c.createGain(); o.type = type;
    o.frequency.setValueAtTime(f, c.currentTime + t); if (glide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + glide), c.currentTime + t + dur);
    let n: AudioNode = o; if (lp) { const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); n = fl; }
    n.connect(g).connect(out); env(t, dur, peak, g, c); o.start(c.currentTime + t); o.stop(c.currentTime + t + dur + 0.02);
  } catch { /* ses yok */ }
}
function hiss(dur: number, peak: number, hp: number, t = 0) {
  try {
    const { c, out } = sfxBus(); const b = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; f.type = 'highpass'; f.frequency.value = hp;
    s.connect(f).connect(g).connect(out); env(t, dur, peak, g, c); s.start(c.currentTime + t);
  } catch { /* ses yok */ }
}
export const fx = {
  /** iğne batırma: metal tık + mantar tok sesi */
  pin: () => { osc(3200, 0.03, 'square', 0.05); osc(140, 0.09, 'sine', 0.16, 0.012, -60); hiss(0.05, 0.05, 2500, 0.01); },
  /** iğne çekme */
  unpin: () => { osc(180, 0.06, 'sine', 0.1, 0, 120); osc(2600, 0.04, 'triangle', 0.04, 0.03); },
  /** ip gerilmesi / bağlama: tel tınısı */
  string: () => { osc(196, 0.5, 'sawtooth', 0.07, 0, -6, 1400); osc(392, 0.35, 'triangle', 0.05, 0.005, -4); hiss(0.06, 0.03, 4000); },
  /** ip kopar / bağ sil */
  snap: () => { osc(520, 0.12, 'sawtooth', 0.08, 0, -380, 2200); hiss(0.08, 0.05, 1800); },
  /** kâğıt hışırtısı: kart oluştur / taşı */
  paper: () => { hiss(0.12, 0.05, 1200); hiss(0.07, 0.03, 3500, 0.06); },
  /** buruşturup at: silme */
  crumple: () => { for (let i = 0; i < 5; i++) hiss(0.05, 0.05, 900 + Math.random() * 2400, i * 0.035); },
  /** damga (doğrulandı) */
  stamp: () => { osc(80, 0.14, 'sine', 0.22, 0, -30); hiss(0.05, 0.08, 600); },
  tick: () => osc(2100, 0.02, 'square', 0.03),
};

// ---------- mini markdown (güvenli) ----------
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export function md(src: string) {
  const lines = esc(src || '').split('\n'); let out = '', list = false;
  for (const raw of lines) {
    let l = raw.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<i>$2</i>').replace(/`(.+?)`/g, '<code>$1</code>')
      .replace(/~~(.+?)~~/g, '<s>$1</s>').replace(/==(.+?)==/g, '<mark>$1</mark>');
    const li = /^\s*[-•*]\s+(.*)$/.exec(l), ck = /^\s*\[( |x)\]\s+(.*)$/i.exec(l), h = /^#{1,3}\s+(.*)$/.exec(l);
    if (li || ck) { if (!list) { out += '<ul>'; list = true; } out += ck ? `<li class="ck${ck[1] !== ' ' ? ' on' : ''}">${ck[2]}</li>` : `<li>${li![1]}</li>`; continue; }
    if (list) { out += '</ul>'; list = false; }
    out += h ? `<h4>${h[1]}</h4>` : l ? `<p>${l}</p>` : '<br>';
  }
  return out + (list ? '</ul>' : '');
}
export const fmtAgo = (t: number) => {
  const s = (Date.now() - t) / 1000; if (s < 60) return 'şimdi'; if (s < 3600) return Math.floor(s / 60) + ' dk önce';
  if (s < 86400) return Math.floor(s / 3600) + ' sa önce'; return new Date(t).toLocaleDateString('tr-TR');
};
export function download(name: string, data: string | Blob) {
  const a = document.createElement('a'); a.download = name; a.href = typeof data === 'string' ? data : URL.createObjectURL(data);
  document.body.appendChild(a); a.click(); a.remove(); if (typeof data !== 'string') setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
