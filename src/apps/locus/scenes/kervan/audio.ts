/*
 * Gemi sesi (Web Audio, prosedürel): çok kısık motor uğultusu, konumsal (HRTF) boru tıslaması / konsol bip-tık / kapı, ara sıra metal
 * gerilme tıkırtısı ve röle sesleri, ayak sesi (çelik zemin), koltuk sesi, alarm bip'i, kalkış ısınması.
 */
import { sfxBus } from '../../../../lib/sfx';

export class CockpitAudio {
  private c: AudioContext | null = null; private out: GainNode | null = null; private nodes: AudioScheduledSourceNode[] = []; private timers: number[] = [];
  private roomG!: GainNode; private roomF!: BiquadFilterNode; private roomO!: OscillatorNode; private room = '';
  private noise!: AudioBuffer; private engG!: GainNode; private engF!: BiquadFilterNode; private eng!: OscillatorNode; private alarmT = 0; private dead = false; private mood = 'park';
  constructor() {
    try { const b = sfxBus(); if (!b.out) return; this.c = b.c; this.out = b.c.createGain(); this.out.gain.value = 0.0001; this.out.connect(b.out); } catch { return; }
    const c = this.c!, out = this.out!; out.gain.exponentialRampToValueAtTime(0.7, c.currentTime + 2.0);
    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate); const ch = this.noise.getChannelData(0); let l = 0;
    for (let i = 0; i < ch.length; i++) { l = l * 0.985 + (Math.random() * 2 - 1) * 0.015; ch[i] = l * 6 + (Math.random() * 2 - 1) * 0.05; }
    const osc = (f: number, type: OscillatorType, g: number, dest: AudioNode, det = 0) => { const o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.value = f; o.detune.value = det; a.gain.value = g; o.connect(a).connect(dest); o.start(); this.nodes.push(o); return o; };
    const lfo = (rate: number, depth: number, p: AudioParam) => { const o = c.createOscillator(), a = c.createGain(); o.frequency.value = rate; a.gain.value = depth; o.connect(a).connect(p); o.start(); this.nodes.push(o); };
    // hull hum
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 95; lp.Q.value = 1.2; const hg = c.createGain(); hg.gain.value = 0.06; lp.connect(hg).connect(out);
    osc(36.7, 'sawtooth', 0.35, lp, -4); osc(36.7, 'sawtooth', 0.35, lp, 5); osc(73.4, 'triangle', 0.08, lp); lfo(0.07, 12, lp.frequency);
    // engine warm-up (launch mood)
    this.engF = c.createBiquadFilter(); this.engF.type = 'lowpass'; this.engF.frequency.value = 160; this.engG = c.createGain(); this.engG.gain.value = 0; this.engF.connect(this.engG).connect(out);
    this.eng = osc(48, 'sawtooth', 0.5, this.engF); osc(96.4, 'square', 0.06, this.engF);
    // per-room bed: engine/core rooms add a heavier machine drone + slow throb
    this.roomF = c.createBiquadFilter(); this.roomF.type = 'lowpass'; this.roomF.frequency.value = 180; this.roomG = c.createGain(); this.roomG.gain.value = 0; this.roomF.connect(this.roomG).connect(out);
    this.roomO = osc(55, 'sawtooth', 0.4, this.roomF); osc(82.5, 'triangle', 0.15, this.roomF);
    const sched = () => { if (this.dead) return; this.event(); this.timers.push(window.setTimeout(sched, 2500 + Math.random() * 6000)); };
    this.timers.push(window.setTimeout(sched, 2500));
  }
  private ping(f: number, dur: number, g: number, type: OscillatorType = 'sine', at = 0) {
    const c = this.c; if (!c || !this.out) return; const t = c.currentTime + at; const o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.value = f;
    a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(g, t + 0.006); a.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(a).connect(this.out); o.start(t); o.stop(t + dur + 0.05);
  }
  private burst(f: number, q: number, dur: number, g: number, at = 0) {
    const c = this.c; if (!c || !this.out) return; const t = c.currentTime + at; const s = c.createBufferSource(); s.buffer = this.noise; const bf = c.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = f; bf.Q.value = q; const a = c.createGain();
    a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(g, t + 0.004); a.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(bf).connect(a).connect(this.out); s.start(t, Math.random() * 2); s.stop(t + dur + 0.05);
  }
  private event() {
    const r = Math.random();
    if (r < 0.35) this.burst(320 + Math.random() * 200, 14, 0.6, 0.04); // distant hull creak
    else this.consoleBlip();
    if (this.room === 'wc' && Math.random() < 0.7) { this.drip(); setTimeout(() => this.drip(), 700 + Math.random() * 900); }
  }
  // ---- positional (HRTF PannerNode, the node three.PositionalAudio wraps); coords = three world space
  private emit: { p: [number, number, number]; kind: 'hiss' | 'console'; pan?: PannerNode; g?: GainNode }[] = [];
  private panner(p: [number, number, number], ref = 1.2, max = 14) {
    const c = this.c!; const pn = c.createPanner(); pn.panningModel = 'HRTF'; pn.distanceModel = 'inverse'; pn.refDistance = ref; pn.maxDistance = max; pn.rolloffFactor = 1.6;
    pn.positionX.value = p[0]; pn.positionY.value = p[1]; pn.positionZ.value = p[2]; pn.connect(this.out!); return pn;
  }
  /** register sound sources: pipe/valve hiss points (continuous, very low) and console points (random clicks/beeps) */
  setEmitters(hiss: [number, number, number][], consoles: [number, number, number][]) {
    if (!this.c) return; const c = this.c;
    for (const p of hiss) {
      const pn = this.panner(p, 0.6, 8); const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = 0.9 + Math.random() * 0.2;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2600 + Math.random() * 1500; const g = c.createGain(); g.gain.value = 0.012;
      s.connect(hp).connect(g).connect(pn); s.start(0, Math.random() * 2); this.nodes.push(s); this.emit.push({ p, kind: 'hiss', pan: pn, g });
    }
    for (const p of consoles) this.emit.push({ p, kind: 'console' });
  }
  listener(px: number, py: number, pz: number, fx: number, fy: number, fz: number) {
    const c = this.c; if (!c) return; const L = c.listener; const t = c.currentTime;
    if (L.positionX) { L.positionX.setTargetAtTime(px, t, 0.02); L.positionY.setTargetAtTime(py, t, 0.02); L.positionZ.setTargetAtTime(pz, t, 0.02); L.forwardX.setTargetAtTime(fx, t, 0.02); L.forwardY.setTargetAtTime(fy, t, 0.02); L.forwardZ.setTargetAtTime(fz, t, 0.02); L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
    this.lp = [px, py, pz];
  }
  private lp: [number, number, number] = [0, 0, 0];
  private consoleBlip() {
    const c = this.c; if (!c || !this.out) return;
    const near = this.emit.filter((e) => e.kind === 'console' && Math.hypot(e.p[0] - this.lp[0], e.p[1] - this.lp[1], e.p[2] - this.lp[2]) < 9);
    const e = near[Math.floor(Math.random() * near.length)]; if (!e) return;
    const pn = this.panner(e.p, 0.8, 10); const t = c.currentTime; const r = Math.random();
    const tone = (f: number, at: number, dur: number, g: number, type: OscillatorType = 'sine') => { const o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.value = f; a.gain.setValueAtTime(0.0001, t + at); a.gain.exponentialRampToValueAtTime(g, t + at + 0.004); a.gain.exponentialRampToValueAtTime(0.0001, t + at + dur); o.connect(a).connect(pn); o.start(t + at); o.stop(t + at + dur + 0.05); };
    const tick = (f: number, at: number, g: number) => { const s = c.createBufferSource(); s.buffer = this.noise; const bf = c.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = f; bf.Q.value = 10; const a = c.createGain(); a.gain.setValueAtTime(0.0001, t + at); a.gain.exponentialRampToValueAtTime(g, t + at + 0.002); a.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.04); s.connect(bf).connect(a).connect(pn); s.start(t + at, Math.random() * 2); s.stop(t + at + 0.1); };
    if (r < 0.35) { tick(2800 + Math.random() * 1200, 0, 0.05); tick(2200, 0.06 + Math.random() * 0.05, 0.035); }
    else if (r < 0.7) { const f = [1320, 1568, 1760, 2093][Math.floor(Math.random() * 4)]; tone(f, 0, 0.09, 0.012); if (Math.random() < 0.5) tone(f * 1.25, 0.11, 0.08, 0.01); }
    else { for (let i = 0; i < 3 + Math.floor(Math.random() * 4); i++) tone(2400 + Math.random() * 900, i * 0.045, 0.025, 0.006, 'square'); }
    setTimeout(() => pn.disconnect(), 1500);
  }
  /** positional door / hiss burst */
  doorAt(p: [number, number, number], open: boolean, heavy = false) { if (!this.c) return; const pn = this.panner(p, 1.0, 14); const o = this.out!; this.out = pn as unknown as GainNode; this.door(open, heavy); this.out = o; setTimeout(() => pn.disconnect(), 2500); }
  steamAt(p: [number, number, number], g = 1) { if (!this.c) return; const pn = this.panner(p, 0.7, 10); const o = this.out!; this.out = pn as unknown as GainNode; this.steam(g); this.out = o; setTimeout(() => pn.disconnect(), 2500); }
  setRoom(preset: string) {
    if (preset === this.room || !this.c) return; this.room = preset; const t = this.c.currentTime;
    const lvl: Record<string, [number, number, number]> = { engine: [0.08, 260, 48], core: [0.06, 200, 41], hold: [0.02, 140, 55], corridor_l: [0.03, 160, 52], vest: [0.02, 150, 55], cockpit: [0.0, 160, 55], living: [0.0, 160, 55], sleep: [0.0, 120, 55], wc: [0.02, 140, 60], suit: [0.03, 160, 55], corridor_u: [0.02, 160, 55] };
    const [g, f, hz] = lvl[preset] ?? [0.02, 160, 55];
    this.roomG.gain.setTargetAtTime(g, t, 0.6); this.roomF.frequency.setTargetAtTime(f, t, 0.6); this.roomO.frequency.setTargetAtTime(hz, t, 0.8);
  }
  door(open: boolean, heavy = false) {
    this.burst(heavy ? 420 : 700, 1.2, heavy ? 0.9 : 0.55, heavy ? 0.16 : 0.12); this.burst(open ? 1800 : 1200, 2, 0.35, 0.05, 0.05);
    this.burst(110, 2.5, 0.14, heavy ? 0.3 : 0.18, open ? 0.5 : 0.45); this.ping(open ? 880 : 660, 0.08, 0.025, 'triangle');
  }
  steam(g = 1) { this.burst(3800, 0.7, 1.3, 0.06 * g); this.burst(1400, 0.9, 0.9, 0.025 * g, 0.05); }
  drip() { this.ping(1900 + Math.random() * 600, 0.06, 0.03); }
  hatch() { this.burst(260, 3, 0.6, 0.25); this.burst(90, 4, 0.3, 0.3, 0.55); }
  click() { this.burst(2600, 8, 0.03, 0.12); }
  step(run: boolean) { this.burst(run ? 160 : 140, 1.6, 0.09, run ? 0.32 : 0.24); this.burst(3200, 4, 0.025, 0.05, 0.005); }
  seat(down: boolean) { this.burst(down ? 220 : 300, 3, 0.25, 0.2); this.burst(900, 6, 0.08, 0.06, 0.05); }
  ui() { this.ping(1100, 0.08, 0.04, 'triangle'); }
  setMood(m: string) {
    this.mood = m; const c = this.c; if (!c) return; const t = c.currentTime;
    this.engG.gain.setTargetAtTime(m === 'launch' ? 0.18 : 0, t, 0.8); this.engF.frequency.setTargetAtTime(m === 'launch' ? 420 : 160, t, 1.2); this.eng.frequency.setTargetAtTime(m === 'launch' ? 62 : 48, t, 1.5);
    this.ping(m === 'alarm' ? 660 : 990, 0.12, 0.05, 'triangle'); this.ping(m === 'alarm' ? 440 : 1320, 0.14, 0.04, 'triangle', 0.1);
  }
  tick(dt: number) {
    if (this.mood !== 'alarm' || !this.c) return; this.alarmT -= dt;
    if (this.alarmT <= 0) { this.alarmT = 1.6; this.ping(880, 0.22, 0.06, 'square'); this.ping(660, 0.26, 0.05, 'square', 0.26); }
  }
  pause(on: boolean) { if (!this.c || !this.out) return; this.out.gain.setTargetAtTime(on ? 0.0001 : 0.7, this.c.currentTime, 0.2); }
  dispose() {
    this.dead = true; this.timers.forEach((t) => clearTimeout(t)); const c = this.c, out = this.out; if (!c || !out) return;
    out.gain.setTargetAtTime(0.0001, c.currentTime, 0.15); setTimeout(() => { this.nodes.forEach((n) => { try { n.stop(); } catch { /* */ } }); out.disconnect(); }, 600);
  }
}
