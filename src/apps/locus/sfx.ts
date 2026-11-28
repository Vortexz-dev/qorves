/** LOCUS sounds — paper, air, dry ticks. No hydraulics, brass or engine hum. */
import { sfxBus } from '../../lib/sfx';

let c: AudioContext | null = null, out: GainNode | null = null;
let nodes: AudioScheduledSourceNode[] = [], timers: number[] = [];
let noise: AudioBuffer | null = null, dead = false, amb: GainNode | null = null;

function bus() {
  if (dead) return null;
  if (out) return { c: c!, out };
  try {
    const b = sfxBus();
    c = b.c; out = b.c.createGain(); out.gain.value = 0.0001;
    out.connect(b.out);
    const t = c.currentTime;
    out.gain.exponentialRampToValueAtTime(0.85, t + 0.4);
    noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const ch = noise.getChannelData(0); let last = 0;
    for (let i = 0; i < ch.length; i++) { last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; ch[i] = last * 4; }
    return { c, out };
  } catch { return null; }
}

function src(buf: AudioBuffer, loop = false) {
  const s = c!.createBufferSource(); s.buffer = buf; s.loop = loop; nodes.push(s); return s;
}

/** Quiet room air for the hub. */
export function startHub(): () => void {
  const b = bus(); if (!b || !noise) return () => {};
  const { c, out } = b;
  amb = c.createGain(); amb.gain.value = 0.0001; amb.connect(out);
  amb.gain.exponentialRampToValueAtTime(0.22, c.currentTime + 1.6);
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 480; f.Q.value = 0.5;
  const s = src(noise, true); s.connect(f).connect(amb); s.start();
  const tick = () => {
    if (dead) return;
    if (Math.random() < 0.45) dry(1800 + Math.random() * 800, 0.03, 0.018);
    timers.push(window.setTimeout(tick, 4000 + Math.random() * 7000));
  };
  timers.push(window.setTimeout(tick, 3500));
  return () => { if (!amb) return; const t = c.currentTime; amb.gain.setTargetAtTime(0.0001, t, 0.2); };
}

export function pause(on: boolean) {
  if (!c || !out || dead) return;
  out.gain.cancelScheduledValues(c.currentTime);
  out.gain.setTargetAtTime(on ? 0.0001 : 0.85, c.currentTime, 0.18);
}

export function tick() { dry(2100, 0.05, 0.03); }
export function paper() { dry(1400, 0.07, 0.04); noiseBurst(0.08, 0.03, 1800); }
export function soft() { tone(392, 0.12, 'sine', 0.03); tone(588, 0.16, 'sine', 0.018, 0.04); }
export function shutter() { noiseBurst(0.07, 0.05, 2600); dry(2400, 0.06, 0.04); tone(220, 0.1, 'sine', 0.04); }
export function enter() { shutter(); tone(330, 0.18, 'sine', 0.035, 0.02); }
export function axis() { dry(1600, 0.06, 0.028); }
export function ring() { tone(262, 0.28, 'sine', 0.045); tone(393, 0.32, 'sine', 0.02, 0.05); }
export function letter() { dry(1900 + Math.random() * 400, 0.04, 0.02); }
export function air() { const b = bus(); if (!b) return; noiseBurst(1.2, 0.03, 700); }

function tone(f: number, d: number, type: OscillatorType, g: number, delay = 0) {
  const b = bus(); if (!b) return;
  const t = b.c.currentTime + delay, o = b.c.createOscillator(), a = b.c.createGain();
  o.type = type; o.frequency.value = f;
  a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(g, t + 0.012); a.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(a).connect(b.out); o.start(t); o.stop(t + d + 0.03);
}
function dry(f: number, d: number, g: number) {
  const b = bus(); if (!b || !noise) return;
  const t = b.c.currentTime, s = src(noise), bp = b.c.createBiquadFilter(), a = b.c.createGain();
  bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 2.4;
  a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(g, t + 0.006); a.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(bp).connect(a).connect(b.out); s.start(t, Math.random() * 1.5); s.stop(t + d + 0.04);
}
function noiseBurst(d: number, g: number, hp: number) {
  const b = bus(); if (!b || !noise) return;
  const t = b.c.currentTime, s = src(noise), f = b.c.createBiquadFilter(), a = b.c.createGain();
  f.type = 'highpass'; f.frequency.value = hp;
  a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(g, t + 0.02); a.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(f).connect(a).connect(b.out); s.start(t, Math.random()); s.stop(t + d + 0.05);
}

export function dispose() {
  dead = true; timers.forEach(clearTimeout); timers = [];
  if (!c || !out) return;
  out.gain.setTargetAtTime(0.0001, c.currentTime, 0.15);
  setTimeout(() => {
    nodes.forEach((n) => { try { n.stop(); } catch { /* */ } });
    try { out?.disconnect(); } catch { /* */ }
    nodes = []; out = null; c = null; amb = null; dead = false;
  }, 300);
}
