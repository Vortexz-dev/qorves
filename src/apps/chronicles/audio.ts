// CHRONICLES ses kiti: bant/makara karakterli, tümü sentez (dosya yok). Sistem ses ayarına bağlı (sfxBus).
import { sfxBus } from '../../lib/sfx';
type O = OscillatorType;
function env(g: GainNode, t: number, a: number, d: number, peak: number) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function tone(f: number, d: number, type: O = 'sine', peak = 0.1, slide = 0, delay = 0, lp = 0) {
  const { c, out } = sfxBus(); const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f + slide), t + d);
  env(g, t, 0.006, d, peak);
  if (lp) { const f2 = c.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = lp; o.connect(f2).connect(g); } else o.connect(g);
  g.connect(out); o.start(t); o.stop(t + d + 0.05);
}
function hiss(d: number, peak = 0.08, f0 = 1200, f1 = 0, q = 0.8, delay = 0) {
  const { c, out } = sfxBus(); const t = c.currentTime + delay;
  const b = c.createBuffer(1, Math.ceil(c.sampleRate * d), c.sampleRate), ch = b.getChannelData(0); for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; bp.type = 'bandpass'; bp.Q.value = q;
  bp.frequency.setValueAtTime(f0, t); if (f1) bp.frequency.exponentialRampToValueAtTime(f1, t + d);
  env(g, t, Math.min(0.05, d / 4), d, peak); s.connect(bp).connect(g).connect(out); s.start(t); s.stop(t + d + 0.05);
}
export const cs = {
  /** açılış: makara motoru kalkışı */
  spin: () => { tone(40, 1.3, 'sawtooth', 0.09, 160, 0, 500); tone(80, 1.2, 'square', 0.03, 260, 0.1, 900); hiss(1.1, 0.05, 400, 3800, 0.6); },
  /** harf kilitlenmesi */
  tick: (i = 0) => tone(1400 + i * 90, 0.03, 'square', 0.035, -300, 0, 5000),
  /** başlık oturdu: sıcak akor + vuruş */
  lock: () => { tone(55, 0.9, 'sine', 0.22, -10); hiss(0.25, 0.07, 300, 120, 0.5); [220, 277.2, 329.6, 440].forEach((f, i) => tone(f, 1.6, 'triangle', 0.06, 0, 0.02 * i, 1800)); tone(1760, 0.5, 'sine', 0.02, 0, 0.12); },
  whoosh: () => hiss(0.55, 0.09, 300, 5200, 0.7),
  hover: () => tone(2900, 0.018, 'sine', 0.018),
  click: () => { tone(1250, 0.03, 'square', 0.05, 0, 0, 3500); tone(620, 0.05, 'triangle', 0.04, 0, 0.015); },
  /** oturum değişimi: bant geri sarma cıvıltısı */
  rewind: (fwd = false) => { for (let i = 0; i < 9; i++) tone(fwd ? 600 + i * 140 : 1800 - i * 140, 0.045, 'square', 0.03, fwd ? 200 : -200, i * 0.035, 4000); hiss(0.4, 0.05, fwd ? 900 : 4000, fwd ? 4000 : 900, 1.2); tone(90, 0.25, 'sine', 0.08, -30, 0.32); },
  /** kilitli bölüm çözüldü */
  decrypt: () => { [0, 1, 2, 3, 4, 5].forEach((i) => tone(880 * Math.pow(1.122, i), 0.05, 'square', 0.03, 0, i * 0.045, 3000)); tone(1320, 0.4, 'sine', 0.05, 0, 0.3); },
  section: () => { tone(330, 0.18, 'triangle', 0.05, 110); hiss(0.12, 0.03, 2000); },
  coin: () => { for (let i = 0; i < 5; i++) tone(2300 + i * 260, 0.09, 'triangle', 0.05, -260, i * 0.055); },
  /** yayın: kısa fanfar */
  publish: () => { [[440, 0], [554.4, 0.1], [659.3, 0.2], [880, 0.32]].forEach(([f, d]) => tone(f, 0.5, 'sawtooth', 0.05, 0, d, 2400)); tone(110, 1.2, 'sine', 0.16, 0, 0.3); hiss(0.8, 0.04, 800, 6000, 0.5, 0.3); },
  error: () => { tone(180, 0.2, 'square', 0.08, -40); tone(130, 0.3, 'square', 0.06, 0, 0.12); },
  type: () => tone(700 + Math.random() * 400, 0.016, 'square', 0.012, 0, 0, 2600),
};
