// Sentezlenmiş arayüz sesleri (dosya yok). AudioContext ilk kullanıcı etkileşiminde açılır.
let ctx: AudioContext | null = null, master: GainNode | null = null;
let vol = Number(localStorage.getItem('qv.vol') ?? '0.5'), mus = Number(localStorage.getItem('qv.mvol') ?? '0.7'), muted = localStorage.getItem('qv.mute') === '1';
function ensure() {
  if (!ctx) { ctx = new AudioContext(); master = ctx.createGain(); master.connect(ctx.destination); apply(); }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
const CORE_AMB = new Set(['ghoskey', 'starmap', 'timeline', 'ship', 'persona', 'codex', 'chronicles']);
const ambs: { kind: string; out: GainNode; vol: number }[] = [];
let coreAmbPaused = false;
function fadeGain(g: GainNode, to: number, sec = 0.18) {
  if (!ctx) return;
  const t0 = ctx.currentTime;
  g.gain.cancelScheduledValues(t0);
  g.gain.setValueAtTime(Math.max(g.gain.value, 0.0001), t0);
  g.gain.exponentialRampToValueAtTime(Math.max(to, 0.0001), t0 + sec);
}
/** Tam ekran uygulamaların ortam sesi: küçültülünce susar, geri gelince devam eder. Times gibi pencereli ortam buna karışmaz. */
export function setAmbientPaused(on: boolean) {
  coreAmbPaused = on;
  for (const rec of ambs) if (CORE_AMB.has(rec.kind)) fadeGain(rec.out, on ? 0.0001 : rec.vol);
}
export function setKindAmbientPaused(kind: string, on: boolean) {
  for (const rec of ambs) if (rec.kind === kind) fadeGain(rec.out, on ? 0.0001 : rec.vol);
}
function apply() { if (master) master.gain.value = muted ? 0 : vol * 0.35; }
/** Sistem ses yolu (ses ayarı + sessiz uygulanır). Hack ses kiti gibi modüller buraya bağlanır. */
export function sfxBus(): { c: AudioContext; out: GainNode } { const c = ensure(); return { c, out: master! }; }
export const audio = {
  get volume() { return vol; }, get music() { return mus; }, get muted() { return muted; },
  setVolume(v: number) { vol = v; localStorage.setItem('qv.vol', String(v)); apply(); },
  setMusic(v: number) { mus = v; localStorage.setItem('qv.mvol', String(v)); window.dispatchEvent(new Event('qv-mvol')); },
  setMuted(m: boolean) { muted = m; localStorage.setItem('qv.mute', m ? '1' : '0'); apply(); window.dispatchEvent(new Event('qv-mvol')); },
  mediaGain() { return muted ? 0 : mus; },
  suspend() { ctx?.suspend(); },
  ctx: () => { ensure(); return ctx!; },
};
function tone(f: number, d: number, type: OscillatorType = 'square', g = 0.25, slide = 0, delay = 0) {
  const c = ensure(); if (!master) return;
  const t = c.currentTime + delay, o = c.createOscillator(), a = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + d);
  a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(g, t + 0.008); a.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(a).connect(master); o.start(t); o.stop(t + d + 0.02);
}
function noise(d: number, g = 0.12, hp = 1800) {
  const c = ensure(); if (!master) return;
  const b = c.createBuffer(1, Math.floor(c.sampleRate * d), c.sampleRate), ch = b.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / ch.length);
  const s = c.createBufferSource(), f = c.createBiquadFilter(), a = c.createGain();
  f.type = 'highpass'; f.frequency.value = hp; a.gain.value = g; s.buffer = b; s.connect(f).connect(a).connect(master); s.start();
}
export const sfx = {
  click: () => tone(1800, 0.04, 'square', 0.08),
  hover: () => tone(2600, 0.02, 'sine', 0.03),
  key: () => tone(900 + Math.random() * 300, 0.025, 'square', 0.05),
  open: () => { tone(420, 0.12, 'sawtooth', 0.12, 600); noise(0.08, 0.05); },
  close: () => tone(900, 0.12, 'sawtooth', 0.1, -700),
  error: () => { tone(160, 0.18, 'square', 0.18); tone(120, 0.22, 'square', 0.14, 0, 0.12); },
  granted: () => { tone(660, 0.09, 'triangle', 0.16); tone(990, 0.12, 'triangle', 0.16, 0, 0.08); tone(1320, 0.2, 'triangle', 0.12, 0, 0.16); },
  glitch: () => noise(0.18, 0.12, 900),
  /** Tam ekranda yumuşak, kısa bildirim */
  soft: () => { tone(988, 0.09, 'sine', 0.045); tone(1480, 0.12, 'sine', 0.035, 0, 0.07); },
  ping: () => { tone(1240, 0.06, 'square', 0.07); tone(620, 0.1, 'square', 0.06, 0, 0.07); noise(0.05, 0.04, 3000); },
  alarm: () => { noise(0.25, 0.1, 600); tone(220, 0.3, 'sawtooth', 0.12, -80); tone(330, 0.25, 'sawtooth', 0.1, 0, 0.18); },
  rattle: () => { for (let i = 0; i < 7; i++) tone(380 + Math.random() * 700, 0.03, 'square', 0.05, 0, i * 0.06 + Math.random() * 0.03); noise(0.4, 0.05, 2500); },
  thud: () => { tone(90, 0.18, 'sine', 0.25, -40); noise(0.06, 0.08, 500); },
  crit: () => { tone(523, 0.12, 'triangle', 0.18); tone(784, 0.14, 'triangle', 0.18, 0, 0.1); tone(1046, 0.3, 'triangle', 0.18, 0, 0.2); tone(1568, 0.4, 'sine', 0.1, 0, 0.32); },
  fumble: () => { tone(300, 0.4, 'sawtooth', 0.16, -220); tone(150, 0.5, 'square', 0.1, -80, 0.25); noise(0.3, 0.08, 300); },
  boot: () => { tone(55, 1.2, 'sawtooth', 0.12, 110); noise(0.4, 0.04, 400); },
  /** Gemi: motor ateşleme (alçak gürleme yükselir) */
  ignite: () => { tone(38, 1.6, 'sawtooth', 0.2, 60); tone(57, 1.4, 'square', 0.06, 70, 0.2); noise(1.2, 0.07, 180); tone(1800, 0.05, 'square', 0.05, 0, 1.1); },
  /** Gemi: dorse kenetlenmesi (metal çarpma + hava) */
  clamp: () => { tone(140, 0.12, 'square', 0.2, -60); noise(0.09, 0.12, 900); tone(70, 0.3, 'sine', 0.2, -20, 0.05); noise(0.5, 0.04, 3000); },
  /** Para: jeton şıngırtısı */
  coin: () => { for (let i = 0; i < 4; i++) tone(2400 + i * 380, 0.08, 'triangle', 0.08, -200, i * 0.05); },
  /** Kaybetme: alçak düşüş */
  lose: () => { tone(240, 0.3, 'triangle', 0.14, -120); tone(160, 0.4, 'triangle', 0.1, -60, 0.16); },
  /** Bozuk kahkaha: jumpscare. Kısa, yüksek, bozulmuş. */
  laugh: () => {
    const c = ensure(); if (!master) return;
    const t0 = c.currentTime;
    const buf = c.createBuffer(1, c.sampleRate * 1.2, c.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) {
      const x = i / c.sampleRate;
      const env = x < 0.05 ? x / 0.05 : Math.max(0, 1 - (x - 0.05) / 1.1);
      const trill = Math.sin(2 * Math.PI * (9 + x * 3) * x);
      const tone0 = Math.sin(2 * Math.PI * (180 + Math.sin(2 * Math.PI * 7 * x) * 40) * x);
      ch[i] = (tone0 * 0.7 + trill * 0.5 + (Math.random() * 2 - 1) * 0.35) * env * 0.9;
    }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.7;
    s.buffer = buf; g.gain.value = 0.85; s.connect(f).connect(g).connect(master); s.start();
    tone(90, 0.5, 'sawtooth', 0.2, -40);
  },
};

/** Ortam sesi: prosedürel, alçak uğultu. Ana ses düğmesine bağlı; açılışta yavaşça gelir, kapanışta söner. */
export function ambient(kind: 'codex' | 'starmap' | 'timeline' | 'ship' | 'persona' | 'ghoskey' | 'times' | 'chronicles'): () => void {
  const c = ensure(); if (!master) return () => {};
  const vol = kind === 'chronicles' ? 0.2 : kind === 'codex' ? 0.22 : kind === 'timeline' ? 0.2 : kind === 'ship' ? 0.24 : 0.26;
  const out = c.createGain(), t0 = c.currentTime; out.gain.setValueAtTime(0.0001, t0);
  if (CORE_AMB.has(kind) && coreAmbPaused) { /* küçültülüyken başlarsa sessiz kalsın */ } else out.gain.exponentialRampToValueAtTime(vol, t0 + 3);
  out.connect(master); const rec = { kind, out, vol }; ambs.push(rec); const nodes: AudioScheduledSourceNode[] = [];
  const osc = (f: number, type: OscillatorType, g: number, dest: AudioNode, det = 0) => { const o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.value = f; o.detune.value = det; a.gain.value = g; o.connect(a).connect(dest); o.start(); nodes.push(o); return { o, a }; };
  const lfo = (rate: number, depth: number, param: AudioParam) => { const o = c.createOscillator(), a = c.createGain(); o.frequency.value = rate; a.gain.value = depth; o.connect(a).connect(param); o.start(); nodes.push(o); };
  const noiseSrc = (dest: AudioNode, g: number) => { const b = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), ch = b.getChannelData(0); let last = 0;
    for (let i = 0; i < ch.length; i++) { last = last * 0.985 + (Math.random() * 2 - 1) * 0.015; ch[i] = last * 6; }
    const s = c.createBufferSource(), a = c.createGain(); s.buffer = b; s.loop = true; a.gain.value = g; s.connect(a).connect(dest); s.start(); nodes.push(s); return a; };
  if (kind === 'codex') { // sıcak arşiv uğultusu: sunucu odası, hafif titreşen 55 Hz
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 0.7; lp.connect(out);
    osc(55, 'sawtooth', 0.22, lp, -6); osc(55, 'sawtooth', 0.22, lp, 7); osc(82.4, 'triangle', 0.12, lp); osc(110, 'sine', 0.05, out);
    lfo(0.07, 90, lp.frequency);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.6; bp.connect(out); noiseSrc(bp, 0.06); lfo(0.05, 300, bp.frequency);
  } else if (kind === 'timeline') { // zaman tüneli: sıcak Re pedi, yavaş nefes alan kabarma, uzak saat tıkırtısı gibi ince ışıltı
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 340; lp.Q.value = 0.9; lp.connect(out);
    const sw = c.createGain(); sw.gain.value = 0.75; sw.connect(lp); lfo(0.04, 0.25, sw.gain);
    osc(73.4, 'triangle', 0.26, sw); osc(110, 'sine', 0.16, sw, 3); osc(146.8, 'triangle', 0.08, sw, -8); osc(146.8, 'triangle', 0.08, sw, 9); osc(220, 'sine', 0.03, sw, 5);
    lfo(0.023, 120, lp.frequency);
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2400; hp.connect(out); noiseSrc(hp, 0.03);
    const sh = osc(587.3, 'sine', 0.0, out); const tr = c.createGain(); tr.gain.value = 0.01; const tl = c.createOscillator(); tl.frequency.value = 0.07; tl.connect(tr).connect(sh.a.gain); tl.start(); nodes.push(tl);
    const sh2 = osc(880, 'sine', 0.0, out); const tr2 = c.createGain(); tr2.gain.value = 0.006; const tl2 = c.createOscillator(); tl2.frequency.value = 0.05; tl2.connect(tr2).connect(sh2.a.gain); tl2.start(); nodes.push(tl2);
  } else if (kind === 'ship') { // kabin: rölantide dev motor (yavaş vuruşlu gürleme), gövde uğultusu, havalandırma
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 150; lp.Q.value = 1.2; lp.connect(out);
    const chug = c.createGain(); chug.gain.value = 0.6; chug.connect(lp); lfo(5.5, 0.35, chug.gain);
    osc(36.7, 'sawtooth', 0.32, chug); osc(55, 'square', 0.06, chug, 6); osc(73.4, 'triangle', 0.08, lp, -4);
    const hum = c.createBiquadFilter(); hum.type = 'bandpass'; hum.frequency.value = 240; hum.Q.value = 6; hum.connect(out); osc(120, 'sawtooth', 0.05, hum);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 0.5; bp.connect(out); noiseSrc(bp, 0.035); lfo(0.06, 500, bp.frequency);
  } else if (kind === 'persona') { // klinik kimlik: yumuşak tarayıcı, nabız
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 280; lp.connect(out);
    osc(49, 'sine', 0.4, lp); osc(73.4, 'triangle', 0.12, lp, 4); osc(196, 'sine', 0.04, out);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1600; bp.Q.value = 0.7; bp.connect(out); noiseSrc(bp, 0.04); lfo(0.08, 400, bp.frequency);
    const sh = osc(392, 'sine', 0.0, out); const tr = c.createGain(); tr.gain.value = 0.02; const tl = c.createOscillator(); tl.frequency.value = 1.15; tl.connect(tr).connect(sh.a.gain); tl.start(); nodes.push(tl);
  } else if (kind === 'ghoskey') { // yasadışı terminal: tiz dijital uğultu, bozulma
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400; lp.Q.value = 1.4; lp.connect(out);
    osc(58, 'square', 0.08, lp); osc(116, 'sawtooth', 0.05, lp, 8); osc(174, 'triangle', 0.04, lp);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 2; bp.connect(out); noiseSrc(bp, 0.05); lfo(0.14, 800, bp.frequency);
  } else if (kind === 'chronicles') { // hafıza arşivi: sıcak La minör pedi, bant hışırtısı, yavaş "wow" dalgalanması, uzak makara tıkırtısı
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 0.8; lp.connect(out);
    const wow = c.createGain(); wow.gain.value = 0.7; wow.connect(lp); lfo(0.031, 0.2, wow.gain);
    const a1 = osc(55, 'triangle', 0.24, wow), a2 = osc(82.4, 'sine', 0.14, wow, 4), a3 = osc(130.8, 'triangle', 0.06, wow, -6); osc(164.8, 'sine', 0.035, wow, 7);
    for (const x of [a1, a2, a3]) lfo(0.18, 6, x.o.detune); // bant oynaması
    lfo(0.019, 140, lp.frequency);
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3200; hp.connect(out); noiseSrc(hp, 0.028);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.9; bp.connect(out); const rg = noiseSrc(bp, 0.0); lfo(0.55, 0.012, rg.gain);
    const sh = osc(659.3, 'sine', 0.0, out); const tr = c.createGain(); tr.gain.value = 0.008; const tl = c.createOscillator(); tl.frequency.value = 0.06; tl.connect(tr).connect(sh.a.gain); tl.start(); nodes.push(tl);
  } else if (kind === 'times') { // haber odası: teleks, uzak kalabalık
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320; lp.connect(out);
    osc(65.4, 'triangle', 0.2, lp); osc(98, 'sine', 0.1, lp, 3);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.5; bp.connect(out); noiseSrc(bp, 0.07); lfo(0.05, 350, bp.frequency);
  } else { // derin uzay: alçak beşli, yavaş süpürülen rüzgâr, uzak ışıltı
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180; lp.connect(out);
    osc(41.2, 'sine', 0.5, lp); osc(61.7, 'sine', 0.22, lp, 4); osc(82.4, 'triangle', 0.08, lp, -5);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 1.4; bp.connect(out); noiseSrc(bp, 0.14); lfo(0.03, 260, bp.frequency);
    const sh = osc(1318.5, 'sine', 0.0, out); const tr = c.createGain(); tr.gain.value = 0.012; const tl = c.createOscillator(); tl.frequency.value = 0.11; tl.connect(tr).connect(sh.a.gain); tl.start(); nodes.push(tl);
  }
  let done = false;
  return () => { if (done) return; done = true; const t = c.currentTime; out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(Math.max(out.gain.value, 0.0001), t); out.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    const i = ambs.indexOf(rec); if (i >= 0) ambs.splice(i, 1);
    setTimeout(() => { nodes.forEach((n) => { try { n.stop(); } catch {} }); out.disconnect(); }, 1400); };
}
