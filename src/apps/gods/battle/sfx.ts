// Battle Tracker sesleri: sistem ses yoluna (ses ayarı + sessiz) bağlı, dosyasız sentez.
import { sfxBus } from '../../../lib/sfx';
function t(f: number, d: number, type: OscillatorType, g: number, slide = 0, at = 0, q = 0) {
  const { c, out } = sfxBus(); const s = c.currentTime + at, o = c.createOscillator(), a = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, s); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), s + d);
  a.gain.setValueAtTime(0.0001, s); a.gain.exponentialRampToValueAtTime(g, s + 0.012); a.gain.exponentialRampToValueAtTime(0.0001, s + d);
  if (q) { const f2 = c.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = q; o.connect(f2).connect(a); } else o.connect(a);
  a.connect(out); o.start(s); o.stop(s + d + 0.03);
}
function hiss(d: number, g: number, f = 2400, at = 0) {
  const { c, out } = sfxBus(); const b = c.createBuffer(1, Math.floor(c.sampleRate * d), c.sampleRate), ch = b.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ch.length, 2);
  const s = c.createBufferSource(), bp = c.createBiquadFilter(), a = c.createGain(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 0.9; a.gain.value = g;
  s.buffer = b; s.connect(bp).connect(a).connect(out); s.start(c.currentTime + at);
}
const safe = (fn: () => void) => () => { try { fn(); } catch { /* ses kapalı / izin yok */ } };
export const bsfx = {
  /** savaş başladı: alçak boru + yükselen alarm taraması */
  start: safe(() => { t(55, 1.1, 'sawtooth', 0.22, 0, 0, 600); t(82.4, 1.0, 'sawtooth', 0.12, 0, 0.05, 700); t(440, 0.5, 'square', 0.05, 440, 0.2, 2400); t(440, 0.5, 'square', 0.05, 440, 0.75, 2400); hiss(0.6, 0.05, 900, 0.05); }),
  /** sıra sende: iki parlak yükselen ton + ışıltı */
  mine: safe(() => { t(660, 0.14, 'triangle', 0.2); t(990, 0.18, 'triangle', 0.18, 0, 0.1); t(1480, 0.32, 'sine', 0.12, 0, 0.2); hiss(0.25, 0.04, 6000, 0.2); }),
  /** genel sıra değişimi: yumuşak dijital tık */
  turn: safe(() => { t(1200, 0.05, 'square', 0.05, 0, 0, 3000); t(1600, 0.07, 'sine', 0.05, 0, 0.05); }),
  /** yeni tur: metalik çan */
  round: safe(() => { for (const [f, g] of [[196, 0.16], [392.4, 0.07], [588, 0.05], [911, 0.025]] as const) t(f, 1.4, 'sine', g); hiss(0.08, 0.06, 4000); }),
  /** efekt bitti: inen üçlü */
  expire: safe(() => { t(880, 0.12, 'triangle', 0.12); t(659, 0.12, 'triangle', 0.12, 0, 0.1); t(440, 0.24, 'triangle', 0.12, 0, 0.2); }),
  /** savaş bitti: güç kesilmesi */
  end: safe(() => { t(520, 0.8, 'sawtooth', 0.1, -460, 0, 1800); t(130, 0.9, 'sine', 0.16, -60, 0.1); }),
  /** zar kilitlendi */
  lock: safe(() => { t(180, 0.08, 'square', 0.14, -60, 0, 1400); hiss(0.06, 0.08, 3000); }),
  /** hasar / iyileştirme */
  hit: safe(() => { t(120, 0.16, 'square', 0.16, -50, 0, 900); hiss(0.12, 0.08, 1400); }),
  heal: safe(() => { t(520, 0.2, 'sine', 0.1, 260); t(780, 0.26, 'sine', 0.07, 260, 0.06); }),
};
