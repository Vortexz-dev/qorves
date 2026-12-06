// PERIPLUS procedural audio: per-route ambience + steps + UI. No asset files.
let ctx: AudioContext | null = null; let master: GainNode | null = null; let muted = false;
let amb: { stop: () => void } | null = null;
function ac() {
  if (!ctx) { ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination); }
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
export function setMuted(m: boolean) { muted = m; if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.15); }
export function isMuted() { return muted; }
export function stopAmbience() { amb?.stop(); amb = null; }
export function startAmbience(kind: 'rain-port' | 'sea-dusk') {
  stopAmbience(); const c = ac(); const parts: AudioScheduledSourceNode[] = []; const gains: GainNode[] = []; const timers: number[] = [];
  if (kind === 'rain-port') {
    const rain = loopNoise(false, 'highpass', 2600, 0.3, 0.05); parts.push(rain.s); gains.push(rain.gn);
    const hum = loopNoise(true, 'lowpass', 160, 0.7, 0.32); parts.push(hum.s); gains.push(hum.gn);
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 50; const og = c.createGain(); og.gain.value = 0.018; o.connect(og).connect(master!); o.start(); parts.push(o);
    // drips + distant horn / crane clanks
    const drip = () => { const t = c.currentTime; const os = c.createOscillator(); const g = c.createGain(); os.type = 'sine'; os.frequency.setValueAtTime(1400 + Math.random() * 900, t); os.frequency.exponentialRampToValueAtTime(380, t + 0.08); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05 + Math.random() * 0.04, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14); os.connect(g).connect(master!); os.start(t); os.stop(t + 0.16); timers.push(window.setTimeout(drip, 180 + Math.random() * 1300)); };
    const horn = () => { const t = c.currentTime; const os = c.createOscillator(); const g = c.createGain(); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; os.type = 'sawtooth'; os.frequency.value = 73; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.8); g.gain.linearRampToValueAtTime(0, t + 3.4); os.connect(f).connect(g).connect(master!); os.start(t); os.stop(t + 3.6); timers.push(window.setTimeout(horn, 16000 + Math.random() * 22000)); };
    timers.push(window.setTimeout(drip, 600), window.setTimeout(horn, 7000));
  } else {
    const surf = loopNoise(true, 'lowpass', 520, 0.5, 0.0); parts.push(surf.s); gains.push(surf.gn);
    const t0 = c.currentTime; for (let i = 0; i < 120; i++) { const t = t0 + 2 + i * 6.5; surf.gn.gain.linearRampToValueAtTime(0.28, t + 2.6); surf.gn.gain.linearRampToValueAtTime(0.07, t + 6.4); }
    const air = loopNoise(false, 'bandpass', 900, 0.4, 0.012); parts.push(air.s); gains.push(air.gn);
    const chime = () => { const t = c.currentTime; const base = [523.25, 659.25, 783.99, 987.77, 1174.66][Math.floor(Math.random() * 5)]; const os = c.createOscillator(); const g = c.createGain(); os.type = 'sine'; os.frequency.value = base; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.03, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8); os.connect(g).connect(master!); os.start(t); os.stop(t + 3); timers.push(window.setTimeout(chime, 1800 + Math.random() * 5200)); };
    const bird = () => { const t = c.currentTime; const os = c.createOscillator(); const g = c.createGain(); os.type = 'sine'; const f0 = 2400 + Math.random() * 900; os.frequency.setValueAtTime(f0, t); os.frequency.linearRampToValueAtTime(f0 * 1.3, t + 0.09); os.frequency.linearRampToValueAtTime(f0 * 0.9, t + 0.2); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.012, t + 0.03); g.gain.linearRampToValueAtTime(0, t + 0.22); os.connect(g).connect(master!); os.start(t); os.stop(t + 0.25); timers.push(window.setTimeout(bird, 5000 + Math.random() * 11000)); };
    timers.push(window.setTimeout(chime, 1200), window.setTimeout(bird, 4000));
  }
  amb = { stop: () => { const t = c.currentTime; gains.forEach((g) => { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.3); }); timers.forEach(clearTimeout); setTimeout(() => parts.forEach((p) => { try { p.stop(); } catch { /* */ } }), 1500); } };
}
export function steps(surface: 'wet' | 'stone', n = 3, gap = 0.26) {
  const c = ac(); const t0 = c.currentTime + 0.02;
  for (let i = 0; i < n; i++) {
    const t = t0 + i * gap + (Math.random() - 0.5) * 0.03; const s = c.createBufferSource(); s.buffer = noiseBuf(0.25, surface === 'stone');
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = surface === 'wet' ? 1800 + Math.random() * 600 : 700 + Math.random() * 300; f.Q.value = surface === 'wet' ? 0.8 : 1.4;
    const g = c.createGain(); const pk = surface === 'wet' ? 0.22 : 0.5; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(pk, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + (surface === 'wet' ? 0.2 : 0.11));
    s.connect(f).connect(g).connect(master!); s.start(t); s.stop(t + 0.25);
  }
}
export function tick(f = 1800, v = 0.05) { const c = ac(); const t = c.currentTime; const o = c.createOscillator(); const g = c.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06); o.connect(g).connect(master!); o.start(t); o.stop(t + 0.07); }
export function shutter() { const c = ac(); const t = c.currentTime; [0, 0.07].forEach((d, i) => { const s = c.createBufferSource(); s.buffer = noiseBuf(0.1); const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2200 - i * 900; const g = c.createGain(); g.gain.setValueAtTime(0.3, t + d); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.06); s.connect(f).connect(g).connect(master!); s.start(t + d); }); }
export function whoosh() { const c = ac(); const t = c.currentTime; const s = c.createBufferSource(); s.buffer = noiseBuf(1.4); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(2400, t + 0.9); const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14, t + 0.5); g.gain.linearRampToValueAtTime(0, t + 1.3); s.connect(f).connect(g).connect(master!); s.start(t); s.stop(t + 1.4); }
export function dispose() { stopAmbience(); const c = ctx; ctx = null; master = null; setTimeout(() => void c?.close(), 1600); }
