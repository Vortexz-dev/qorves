/*
 * Kokpit sesi (Web Audio, prosedürel): park halindeki geminin derin gövde uğultusu, havalandırma, ara sıra metal
 * gerilme tıkırtısı ve röle sesleri, ayak sesi (çelik zemin), koltuk sesi, alarm bip'i, kalkış ısınması.
 */
import { sfxBus } from '../../../../lib/sfx';

export class CockpitAudio {
  private c: AudioContext | null = null; private out: GainNode | null = null; private nodes: AudioScheduledSourceNode[] = []; private timers: number[] = [];
  private roomG!: GainNode; private roomF!: BiquadFilterNode; private roomO!: OscillatorNode; private room = '';
  private noise!: AudioBuffer; private engG!: GainNode; private engF!: BiquadFilterNode; private eng!: OscillatorNode; private alarmT = 0; private dead = false; private mood = 'park';
  constructor() {
    try { const b = sfxBus(); if (!b.out) return; this.c = b.c; this.out = b.c.createGain(); this.out.gain.value = 0.0001; this.out.connect(b.out); } catch { return; }
    const c = this.c!, out = this.out!; out.gain.exponentialRampToValueAtTime(0.85, c.currentTime + 2.0);
    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate); const ch = this.noise.getChannelData(0); let l = 0;
    for (let i = 0; i < ch.length; i++) { l = l * 0.985 + (Math.random() * 2 - 1) * 0.015; ch[i] = l * 6 + (Math.random() * 2 - 1) * 0.05; }
    const osc = (f: number, type: OscillatorType, g: number, dest: AudioNode, det = 0) => { const o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.value = f; o.detune.value = det; a.gain.value = g; o.connect(a).connect(dest); o.start(); this.nodes.push(o); return o; };
    const lfo = (rate: number, depth: number, p: AudioParam) => { const o = c.createOscillator(), a = c.createGain(); o.frequency.value = rate; a.gain.value = depth; o.connect(a).connect(p); o.start(); this.nodes.push(o); };
    // hull hum
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 110; lp.Q.value = 3; const hg = c.createGain(); hg.gain.value = 0.2; lp.connect(hg).connect(out);
    osc(36.7, 'sawtooth', 0.35, lp, -4); osc(36.7, 'sawtooth', 0.35, lp, 5); osc(73.4, 'triangle', 0.08, lp); lfo(0.07, 25, lp.frequency);
    // ventilation hiss
    const vs = c.createBufferSource(); vs.buffer = this.noise; vs.loop = true; const vf = c.createBiquadFilter(); vf.type = 'bandpass'; vf.frequency.value = 900; vf.Q.value = 0.4; const vg = c.createGain(); vg.gain.value = 0.035; vs.connect(vf).connect(vg).connect(out); vs.start(); this.nodes.push(vs); lfo(0.04, 180, vf.frequency);
    // engine warm-up (launch mood)
    this.engF = c.createBiquadFilter(); this.engF.type = 'lowpass'; this.engF.frequency.value = 160; this.engG = c.createGain(); this.engG.gain.value = 0; this.engF.connect(this.engG).connect(out);
    this.eng = osc(48, 'sawtooth', 0.5, this.engF); osc(96.4, 'square', 0.06, this.engF);
    // per-room bed: engine/core rooms add a heavier machine drone + slow throb
    this.roomF = c.createBiquadFilter(); this.roomF.type = 'lowpass'; this.roomF.frequency.value = 180; this.roomG = c.createGain(); this.roomG.gain.value = 0; this.roomF.connect(this.roomG).connect(out);
    this.roomO = osc(55, 'sawtooth', 0.4, this.roomF); osc(82.5, 'triangle', 0.15, this.roomF);
    const sched = () => { if (this.dead) return; this.event(); this.timers.push(window.setTimeout(sched, 3500 + Math.random() * 7000)); };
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
    if (r < 0.4) { this.burst(2400 + Math.random() * 1500, 9, 0.05, 0.12); this.burst(1800, 12, 0.04, 0.08, 0.07); } // relay clicks
    else if (r < 0.75) { this.burst(320 + Math.random() * 200, 14, 0.6, 0.09); } // hull creak
    else { this.ping(1320, 0.18, 0.025); this.ping(1760, 0.22, 0.02, 'sine', 0.12); } // console chirp
    if (this.room === 'wc' && Math.random() < 0.7) { this.drip(); setTimeout(() => this.drip(), 700 + Math.random() * 900); }
  }
  setRoom(preset: string) {
    if (preset === this.room || !this.c) return; this.room = preset; const t = this.c.currentTime;
    const lvl: Record<string, [number, number, number]> = { engine: [0.22, 420, 48], core: [0.16, 260, 41], hold: [0.05, 160, 55], corridor_l: [0.09, 220, 52], vest: [0.06, 200, 55], cockpit: [0.0, 160, 55], living: [0.0, 160, 55], sleep: [0.0, 120, 55], wc: [0.02, 140, 60], suit: [0.03, 160, 55], corridor_u: [0.02, 160, 55] };
    const [g, f, hz] = lvl[preset] ?? [0.02, 160, 55];
    this.roomG.gain.setTargetAtTime(g, t, 0.6); this.roomF.frequency.setTargetAtTime(f, t, 0.6); this.roomO.frequency.setTargetAtTime(hz, t, 0.8);
  }
  door(open: boolean, heavy = false) {
    this.burst(heavy ? 420 : 700, 1.2, heavy ? 0.9 : 0.55, heavy ? 0.16 : 0.12); this.burst(open ? 1800 : 1200, 2, 0.35, 0.05, 0.05);
    this.burst(110, 2.5, 0.14, heavy ? 0.3 : 0.18, open ? 0.5 : 0.45); this.ping(open ? 880 : 660, 0.08, 0.025, 'triangle');
  }
  steam(g = 1) { this.burst(3400, 0.6, 1.4, 0.09 * g); this.burst(900, 0.8, 1.0, 0.05 * g, 0.05); }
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
  pause(on: boolean) { if (!this.c || !this.out) return; this.out.gain.setTargetAtTime(on ? 0.0001 : 0.85, this.c.currentTime, 0.2); }
  dispose() {
    this.dead = true; this.timers.forEach((t) => clearTimeout(t)); const c = this.c, out = this.out; if (!c || !out) return;
    out.gain.setTargetAtTime(0.0001, c.currentTime, 0.15); setTimeout(() => { this.nodes.forEach((n) => { try { n.stop(); } catch { /* */ } }); out.disconnect(); }, 600);
  }
}
