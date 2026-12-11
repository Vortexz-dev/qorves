// PERIPLUS procedural audio: per-route ambience + steps + UI. No asset files.
let ctx: AudioContext | null = null; let master: GainNode | null = null; let muted = false; const VOL = 0.55;
let amb: { stop: () => void } | null = null;
function ac() {
  if (!ctx) { ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = muted ? 0 : VOL; master.connect(ctx.destination); }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}
function noiseBuf(sec = 2, brown = false) {
  const c = ac(); const b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate); const d = b.getChannelData(0); let l = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { l = (l + 0.02 * w) / 1.02; d[i] = l * 3.5; } else d[i] = w; }
  return b;
}
function loopNoise(brown: boolean, type: BiquadFilterType, f: number, q: number, g: number) {
  const c = ac(); const s = c.createBufferSource(); s.buffer = noiseBuf(3, brown); s.loop = true;
  const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const gn = c.createGain(); gn.gain.value = 0; gn.gain.linearRampToValueAtTime(g, c.currentTime + 2.5);
  s.connect(fl).connect(gn).connect(master!); s.start();
  return { s, gn, fl };
}
export function setMuted(m: boolean) { muted = m; if (master && ctx) master.gain.setTargetAtTime(m ? 0 : VOL, ctx.currentTime, 0.15); }
export function isMuted() { return muted; }
export function stopAmbience() { amb?.stop(); amb = null; }
export function startAmbience(kind: 'rain-port' | 'sea-dusk') {
  stopAmbience();
  // Only soft, steady filtered noise: a low street-air bed plus (for rain routes) a faint distant drizzle. No tonal/oscillator effects.
  const parts: AudioScheduledSourceNode[] = []; const gains: GainNode[] = [];
  const air = loopNoise(true, 'lowpass', kind === 'rain-port' ? 380 : 460, 0.5, 0.09); parts.push(air.s); gains.push(air.gn);
  if (kind === 'rain-port') { const rain = loopNoise(false, 'bandpass', 2200, 0.35, 0.018); parts.push(rain.s); gains.push(rain.gn); }
  const c = ctx!;
  amb = { stop: () => { const t = c.currentTime; gains.forEach((g) => { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.3); }); setTimeout(() => parts.forEach((p) => { try { p.stop(); } catch { /* */ } }), 1500); } };
}
export function steps(surface: 'wet' | 'stone', n = 3, gap = 0.26) {
  const c = ac(); const t0 = c.currentTime + 0.02;
  for (let i = 0; i < n; i++) {
    const t = t0 + i * gap + (Math.random() - 0.5) * 0.03; const s = c.createBufferSource(); s.buffer = noiseBuf(0.25, surface === 'stone');
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = surface === 'wet' ? 1800 + Math.random() * 600 : 700 + Math.random() * 300; f.Q.value = surface === 'wet' ? 0.8 : 1.4;
    const g = c.createGain(); const pk = surface === 'wet' ? 0.09 : 0.14; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(pk, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + (surface === 'wet' ? 0.2 : 0.11));
    s.connect(f).connect(g).connect(master!); s.start(t); s.stop(t + 0.25);
  }
}
export function tick(f = 1800, v = 0.05) { const c = ac(); const t = c.currentTime; const b = c.createBufferSource(); b.buffer = noiseBuf(0.05); const fl = c.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = 1.2; const g = c.createGain(); g.gain.setValueAtTime(Math.min(v, 0.05) * 1.4, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045); b.connect(fl).connect(g).connect(master!); b.start(t); b.stop(t + 0.05); }
export function shutter() { const c = ac(); const t = c.currentTime; [0, 0.07].forEach((d, i) => { const s = c.createBufferSource(); s.buffer = noiseBuf(0.1); const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2200 - i * 900; const g = c.createGain(); g.gain.setValueAtTime(0.14, t + d); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.06); s.connect(f).connect(g).connect(master!); s.start(t + d); }); }
export function whoosh() { const c = ac(); const t = c.currentTime; const s = c.createBufferSource(); s.buffer = noiseBuf(1.4); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(2400, t + 0.9); const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.07, t + 0.5); g.gain.linearRampToValueAtTime(0, t + 1.3); s.connect(f).connect(g).connect(master!); s.start(t); s.stop(t + 1.4); }
export function dispose() { stopAmbience(); const c = ctx; ctx = null; master = null; setTimeout(() => void c?.close(), 1600); }
