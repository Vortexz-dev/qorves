/*
 * Gemi sesi v4 (Web Audio, prosedürel, gürültü yatağı YOK): tonal motor uğultusu (55 Hz + harmonikler, yavaş vuruşma),
 * konumsal (HRTF) olaylar: kapı servo + pnömatik + kilit, dolap menteşe/mandal, kepenk motoru, koltuk, düğme bip,
 * ara sıra boru basınç tahliyesi (yalnızca vanalarda, kısa), konsol bip/tık, sifon, kahve makinesi, radyo, duş, çarpma.
 */
import { sfxBus } from '../../../../lib/sfx';
type P3 = [number, number, number];
export class CockpitAudio {
  private c: AudioContext | null = null; private out: GainNode | null = null; private nodes: AudioScheduledSourceNode[] = []; private timers: number[] = [];
  private humG!: GainNode; private humO: OscillatorNode[] = []; private roomG!: GainNode; private roomO!: OscillatorNode; private room = '';
  private noise!: AudioBuffer; private engG!: GainNode; private eng!: OscillatorNode; private alarmT = 0; private dead = false; private mood = 'park';
  private hissT = 6; private lp: P3 = [0, 0, 0]; private loops = new Map<string, { g: GainNode; stop: () => void }>();
  log: { t: number; ev: string }[] = [];
  private flG!: GainNode; private flF!: BiquadFilterNode; private launchG = 0; private flT = 0; private flHum = 0;
  constructor() {
    try { const b = sfxBus(); if (!b.out) return; this.c = b.c; this.out = b.c.createGain(); this.out.gain.value = 0.0001; this.out.connect(b.out); } catch { return; }
    const c = this.c!, out = this.out!; out.gain.exponentialRampToValueAtTime(0.8, c.currentTime + 2.0);
    // white noise buffer: only for short filtered transients (clicks, pneumatic puffs), never looped as a bed
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const ch = this.noise.getChannelData(0); for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    const osc = (f: number, type: OscillatorType, g: number, dest: AudioNode, det = 0) => { const o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.value = f; o.detune.value = det; a.gain.value = g; o.connect(a).connect(dest); o.start(); this.nodes.push(o); return o; };
    const lfo = (rate: number, depth: number, p: AudioParam) => { const o = c.createOscillator(), a = c.createGain(); o.frequency.value = rate; a.gain.value = depth; o.connect(a).connect(p); o.start(); this.nodes.push(o); };
    // engine hum: tonal drone. 55 Hz fundamental + harmonic series (sine), two slightly detuned layers beat slowly, gentle swell
    this.humG = c.createGain(); this.humG.gain.value = 0.05; const hl = c.createBiquadFilter(); hl.type = 'lowpass'; hl.frequency.value = 420; hl.Q.value = 0.4; hl.connect(this.humG).connect(out);
    const H: [number, number][] = [[55, 0.55], [110, 0.42], [165, 0.2], [220, 0.12], [275, 0.05], [330, 0.035]];
    for (const [f, g] of H) { this.humO.push(osc(f, 'sine', g, hl, -3)); this.humO.push(osc(f, 'sine', g * 0.7, hl, 4)); }
    lfo(0.11, 0.012, this.humG.gain); lfo(0.031, 30, hl.frequency);
    // launch: engine spool (tonal)
    this.engG = c.createGain(); this.engG.gain.value = 0; const ef = c.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 600; ef.connect(this.engG).connect(out);
    this.eng = osc(48, 'triangle', 0.5, ef); osc(96, 'sine', 0.25, ef); osc(144, 'sine', 0.1, ef);
    // engine / core rooms: heavier machine tone (still tonal)
    this.roomG = c.createGain(); this.roomG.gain.value = 0; const rf = c.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 300; rf.connect(this.roomG).connect(out);
    this.roomO = osc(41, 'triangle', 0.5, rf); osc(82, 'sine', 0.3, rf); osc(123, 'sine', 0.12, rf); lfo(0.6, 0.02, this.roomG.gain);
    // v5 flight: cruise rush (filtered noise loop, silent until moving)
    this.flG = c.createGain(); this.flG.gain.value = 0; this.flF = c.createBiquadFilter(); this.flF.type = 'lowpass'; this.flF.frequency.value = 300; this.flF.Q.value = 0.7; this.flF.connect(this.flG).connect(out);
    { const sn = c.createBufferSource(); sn.buffer = this.noise; sn.loop = true; sn.connect(this.flF); sn.start(); this.nodes.push(sn); }
    const sched = () => { if (this.dead) return; this.event(); this.timers.push(window.setTimeout(sched, 3000 + Math.random() * 6000)); };
    this.timers.push(window.setTimeout(sched, 2500));
  }
  /** call from a user gesture: browsers start AudioContext suspended */
  resume() { const c = this.c; if (c && c.state !== 'running') c.resume().catch(() => {}); }
  get state() { return this.c?.state ?? 'none'; }
  private L(ev: string) { this.log.push({ t: Math.round(performance.now()), ev }); if (this.log.length > 200) this.log.shift(); }
  // ---------------------------------------------------------------- primitives (dest = panner or out)
  private tone(dest: AudioNode, f: number, at: number, dur: number, g: number, type: OscillatorType = 'sine', f2?: number) {
    const c = this.c!; const t = c.currentTime + at; const o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(g, t + Math.min(0.012, dur * 0.2)); a.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(a).connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  private nz(dest: AudioNode, f: number, q: number, at: number, dur: number, g: number, type: BiquadFilterType = 'bandpass', atk = 0.003) {
    const c = this.c!; const t = c.currentTime + at; const s = c.createBufferSource(); s.buffer = this.noise; const bf = c.createBiquadFilter(); bf.type = type; bf.frequency.value = f; bf.Q.value = q; const a = c.createGain();
    a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(g, t + atk); a.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(bf).connect(a).connect(dest); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  private thump(dest: AudioNode, f: number, at: number, g: number, dur = 0.18) { this.tone(dest, f * 1.6, at, dur, g, 'sine', f); this.nz(dest, 900, 1.5, at, 0.03, g * 0.35); }
  private pan(p: P3 | null, ref = 1.2, max = 16, keep = false): AudioNode {
    const c = this.c!; if (!p) return this.out!;
    const pn = c.createPanner(); pn.panningModel = 'HRTF'; pn.distanceModel = 'inverse'; pn.refDistance = ref; pn.maxDistance = max; pn.rolloffFactor = 1.3;
    pn.positionX.value = p[0]; pn.positionY.value = p[1]; pn.positionZ.value = p[2]; pn.connect(this.out!); if (!keep) setTimeout(() => pn.disconnect(), 4000); return pn;
  }
  // ---------------------------------------------------------------- ambience events
  private event() {
    if (!this.c) return; const r = Math.random();
    if (r < 0.25) { const d = this.pan([this.lp[0] + (Math.random() - 0.5) * 8, this.lp[1] + 1.2, this.lp[2] + (Math.random() - 0.5) * 8], 2); this.tone(d, 70 + Math.random() * 30, 0, 0.5, 0.05, 'sine', 55); this.nz(d, 400, 6, 0, 0.25, 0.02); this.L('creak'); }
    else this.consoleBlip();
    if (this.room === 'wc' && Math.random() < 0.6) { this.drip(); setTimeout(() => this.drip(), 700 + Math.random() * 900); }
  }
  private emit: { p: P3; kind: 'hiss' | 'console' }[] = [];
  setEmitters(hiss: P3[], consoles: P3[]) { for (const p of hiss) this.emit.push({ p, kind: 'hiss' }); for (const p of consoles) this.emit.push({ p, kind: 'console' }); }
  listener(px: number, py: number, pz: number, fx: number, fy: number, fz: number) {
    const c = this.c; if (!c) return; const L = c.listener; const t = c.currentTime;
    if (L.positionX) { L.positionX.setTargetAtTime(px, t, 0.02); L.positionY.setTargetAtTime(py, t, 0.02); L.positionZ.setTargetAtTime(pz, t, 0.02); L.forwardX.setTargetAtTime(fx, t, 0.02); L.forwardY.setTargetAtTime(fy, t, 0.02); L.forwardZ.setTargetAtTime(fz, t, 0.02); L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
    this.lp = [px, py, pz];
  }
  private near(kind: 'hiss' | 'console', r: number) { return this.emit.filter((e) => e.kind === kind && Math.hypot(e.p[0] - this.lp[0], e.p[1] - this.lp[1], e.p[2] - this.lp[2]) < r); }
  private consoleBlip() {
    const n = this.near('console', 8); const e = n[Math.floor(Math.random() * n.length)]; if (!e) return; const d = this.pan(e.p, 0.8, 10); const r = Math.random();
    if (r < 0.35) { this.nz(d, 3000, 9, 0, 0.03, 0.06); this.nz(d, 2300, 9, 0.07, 0.03, 0.04); }
    else if (r < 0.75) { const f = [1320, 1568, 1760, 2093][Math.floor(Math.random() * 4)]; this.tone(d, f, 0, 0.09, 0.02); if (Math.random() < 0.5) this.tone(d, f * 1.25, 0.11, 0.08, 0.016); }
    else for (let i = 0; i < 3 + Math.floor(Math.random() * 4); i++) this.tone(d, 2400 + Math.random() * 900, i * 0.045, 0.025, 0.008, 'square');
    this.L('console');
  }
  /** pipe pressure release at a valve: short, not continuous */
  private pressure(p: P3, g = 1) { const d = this.pan(p, 0.8, 9); this.nz(d, 4200, 0.9, 0, 0.9, 0.05 * g, 'bandpass', 0.02); this.nz(d, 1800, 1.2, 0.02, 0.5, 0.02 * g); this.tone(d, 140, 0, 0.35, 0.025 * g, 'sine', 90); this.L('pressure'); }
  // ---------------------------------------------------------------- public sfx (p = three world pos or null = head)
  door(open: boolean, heavy = false, p: P3 | null = null) {
    if (!this.c) return; const d = this.pan(p, 1.2, 16); const k = heavy ? 0.7 : 1;
    this.tone(d, 600 * k, 0, 0.05, 0.03, 'square'); // unlock beep
    this.thump(d, 95 * k, 0.04, 0.12);                // latch release
    this.nz(d, 2400, 0.8, 0.06, 0.32, 0.07, 'bandpass', 0.02);   // pneumatic puff
    this.tone(d, open ? 180 * k : 260 * k, 0.08, 0.55, 0.035, 'sawtooth', open ? 260 * k : 170 * k); // servo whine
    this.thump(d, 70 * k, 0.62, open ? 0.12 : 0.2, 0.25);  // end stop / seal
    this.L(open ? 'door_open' : 'door_close');
  }
  doorAt(p: P3, open: boolean, heavy = false) { this.door(open, heavy, p); }
  locker(open: boolean, p: P3 | null = null) { if (!this.c) return; const d = this.pan(p, 0.8, 10); this.nz(d, 3200, 6, 0, 0.03, 0.07); this.tone(d, open ? 420 : 380, 0.02, 0.28, 0.012, 'triangle', open ? 520 : 300); this.thump(d, 140, open ? 0.32 : 0.26, 0.09); this.L(open ? 'locker_open' : 'locker_close'); }
  shutter(open: boolean) { if (!this.c) return; const d = this.out!; this.tone(d, 90, 0, 2.2, 0.03, 'sawtooth', open ? 120 : 80); this.tone(d, 180, 0, 2.2, 0.012, 'square', open ? 240 : 160); this.thump(d, 60, 2.2, 0.18, 0.3); this.L('shutter'); }
  steam(g = 1) { this.pressure(this.lp, g); }
  steamAt(p: P3, g = 1) { if (Math.hypot(p[0] - this.lp[0], p[1] - this.lp[1], p[2] - this.lp[2]) < 9) this.pressure(p, g * 0.8); }
  drip() { if (!this.c) return; this.tone(this.out!, 1900 + Math.random() * 600, 0, 0.06, 0.03, 'sine', 900); }
  hatch(p: P3 | null = null) { if (!this.c) return; const d = this.pan(p); this.thump(d, 60, 0, 0.3, 0.4); this.tone(d, 300, 0.1, 1.2, 0.02, 'sawtooth', 200); this.thump(d, 50, 1.3, 0.3, 0.5); this.L('hatch'); }
  click(p: P3 | null = null) { if (!this.c) return; const d = this.pan(p, 0.6, 8); this.nz(d, 2800, 8, 0, 0.025, 0.12); this.tone(d, 1760, 0.01, 0.06, 0.02); this.L('click'); }
  button(p: P3 | null = null, on = true) { if (!this.c) return; const d = this.pan(p, 0.6, 8); this.nz(d, 3400, 8, 0, 0.02, 0.1); this.tone(d, on ? 1320 : 990, 0.02, 0.08, 0.025, 'triangle'); if (on) this.tone(d, 1760, 0.11, 0.07, 0.02, 'triangle'); this.L('button'); }
  step(run: boolean) { if (!this.c) return; this.thump(this.out!, run ? 85 : 75, 0, run ? 0.1 : 0.075, 0.09); this.nz(this.out!, 2600, 3, 0.005, 0.03, 0.02); }
  seat(down: boolean) { if (!this.c) return; this.thump(this.out!, down ? 110 : 140, 0, 0.14, 0.2); this.nz(this.out!, 700, 2, 0.03, 0.25, 0.03); this.tone(this.out!, 2200, 0.15, 0.04, 0.01); this.L(down ? 'seat_down' : 'seat_up'); }
  ui() { if (!this.c) return; this.tone(this.out!, 1100, 0, 0.08, 0.04, 'triangle'); }
  arms(out: boolean) { if (!this.c) return; const d = this.out!; this.tone(d, out ? 320 : 420, 0, 0.7, 0.018, 'sawtooth', out ? 460 : 300); this.nz(d, 3000, 10, 0.72, 0.02, 0.06); this.L(out ? 'arms_out' : 'arms_in'); }
  impact(p: P3, v: number) { if (!this.c) return; const g = Math.min(0.2, 0.03 + v * 0.04); const d = this.pan(p, 0.8, 10); this.thump(d, 180 + Math.random() * 120, 0, g, 0.12); this.tone(d, 900 + Math.random() * 1400, 0, 0.12, g * 0.2, 'triangle'); this.L('impact'); }
  grab(on: boolean) { if (!this.c) return; this.tone(this.out!, on ? 520 : 380, 0, 0.12, 0.012, 'sine', on ? 760 : 260); }
  flush(p: P3) { const d = this.pan(p); this.button(p); this.nz(d, 600, 0.7, 0.15, 2.4, 0.08, 'lowpass', 0.3); this.tone(d, 120, 0.2, 2.2, 0.03, 'sine', 70); this.L('flush'); }
  coffee(p: P3) { const d = this.pan(p); this.button(p); for (let i = 0; i < 10; i++) this.tone(d, 60, 0.3 + i * 0.25, 0.2, 0.05, 'square'); this.nz(d, 2500, 1, 2.8, 1.0, 0.04, 'bandpass', 0.2); this.tone(d, 1568, 4.0, 0.12, 0.03); this.tone(d, 2093, 4.15, 0.18, 0.03); this.L('coffee'); }
  light(on: boolean, p: P3) { const d = this.pan(p, 0.6, 8); this.thump(d, 260, 0, 0.09, 0.05); this.nz(d, 4000, 6, 0, 0.015, 0.12); if (on) this.tone(d, 120, 0.02, 0.4, 0.01, 'sawtooth'); this.L(on ? 'light_on' : 'light_off'); }
  /** looping positional source (radio music box / shower), toggled */
  loop(id: string, on: boolean, p: P3, kind: 'radio' | 'shower') {
    const c = this.c; if (!c) return; const old = this.loops.get(id); if (old) { old.stop(); this.loops.delete(id); }
    this.L(`${kind}_${on ? 'on' : 'off'}`); if (!on) { this.click(p); return; }
    const d = this.pan(p, 1, 12, true); const g = c.createGain(); g.gain.value = 0.0001; g.connect(d); g.gain.exponentialRampToValueAtTime(kind === 'radio' ? 0.05 : 0.06, c.currentTime + 0.3);
    const srcs: AudioScheduledSourceNode[] = []; let tm = 0;
    if (kind === 'shower') { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 5000; f.Q.value = 0.6; s.connect(f).connect(g); s.start(); srcs.push(s); }
    else { // tiny procedural "radio": soft chord arpeggio through a band-limited speaker
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1200; bp.Q.value = 0.8; bp.connect(g); const notes = [220, 277.2, 329.6, 415.3, 246.9, 311.1, 370, 493.9]; let i = 0;
      const play = () => { if (this.dead) return; const f = notes[i++ % notes.length]; this.tone(bp, f, 0, 0.5, 0.25, 'triangle'); this.tone(bp, f / 2, 0, 0.9, 0.12, 'sine'); tm = window.setTimeout(play, 260); };
      play(); this.nz(bp, 3000, 0.5, 0, 0.2, 0.2);
    }
    this.loops.set(id, { g, stop: () => { clearTimeout(tm); g.gain.setTargetAtTime(0.0001, c.currentTime, 0.1); setTimeout(() => { srcs.forEach((s) => { try { s.stop(); } catch { /* */ } }); g.disconnect(); d.disconnect(); }, 500); } });
  }
  setRoom(preset: string) {
    if (preset === this.room || !this.c) return; this.room = preset; const t = this.c.currentTime;
    const lvl: Record<string, [number, number]> = { engine: [0.09, 41], core: [0.07, 37], hold: [0.02, 41], corridor_l: [0.03, 41], vest: [0.025, 41], wc: [0.0, 41], suit: [0.01, 41] };
    const [g, hz] = lvl[preset] ?? [0, 41]; this.roomG.gain.setTargetAtTime(g, t, 0.6); this.roomO.frequency.setTargetAtTime(hz, t, 0.8);
    this.humG.gain.setTargetAtTime(preset === 'engine' || preset === 'core' ? 0.075 : 0.05, t, 0.8);
  }
  setMood(m: string) {
    this.mood = m; const c = this.c; if (!c) return; const t = c.currentTime;
    this.launchG = m === 'launch' ? 0.12 : 0; this.engG.gain.setTargetAtTime(Math.max(this.launchG, this.flHum * 0.075), t, 0.8); this.eng.frequency.setTargetAtTime(m === 'launch' ? 62 : 48 + this.flHum * 26, t, 1.5);
    this.humO.forEach((o, i) => o.detune.setTargetAtTime((i % 2 ? 4 : -3) + (m === 'launch' ? 120 : 0), t, 2));
    this.tone(this.out!, m === 'alarm' ? 660 : 990, 0, 0.12, 0.05, 'triangle'); this.tone(this.out!, m === 'alarm' ? 440 : 1320, 0.1, 0.14, 0.04, 'triangle');
  }
  tick(dt: number) {
    if (!this.c) return;
    this.hissT -= dt; if (this.hissT <= 0) { this.hissT = 7 + Math.random() * 12; const n = this.near('hiss', 7); const e = n[Math.floor(Math.random() * n.length)]; if (e) this.pressure(e.p, 0.8); }
    if (this.mood !== 'alarm') return; this.alarmT -= dt;
    if (this.alarmT <= 0) { this.alarmT = 1.6; this.tone(this.out!, 880, 0, 0.22, 0.05, 'square'); this.tone(this.out!, 660, 0.26, 0.26, 0.04, 'square'); }
  }
  /** v5 flight: continuous engine/rush levels (hum 0..2, sp = speed 0..1, jump) — throttled to 10 Hz */
  flight(dt: number, hum: number, sp: number, jump: boolean) {
    const c = this.c; if (!c) return; this.flT -= dt; if (this.flT > 0) return; this.flT = 0.1; const t = c.currentTime; this.flHum = hum;
    this.engG.gain.setTargetAtTime(Math.max(this.launchG, Math.min(0.16, hum * 0.075)), t, 0.3); this.eng.frequency.setTargetAtTime(48 + hum * 26, t, 0.6);
    this.flG.gain.setTargetAtTime(Math.min(0.05, sp * 0.022 + (jump ? 0.03 : 0)), t, 0.4); this.flF.frequency.setTargetAtTime(220 + sp * 900 + (jump ? 1600 : 0), t, 0.5);
    this.humO.forEach((o, i) => o.detune.setTargetAtTime((i % 2 ? 4 : -3) + hum * 60 + (this.mood === 'launch' ? 120 : 0), t, 0.8));
  }
  /** v5 flight one-shots (start-up sequence, jump, panel) */
  fx(ev: string, p: P3 | null = null) {
    if (!this.c) return; const o = this.out!; const d = p ? this.pan(p, 0.6, 8) : o; this.L('f_' + ev);
    switch (ev) {
      case 'b_power': this.thump(o, 55, 0, 0.25, 0.4); this.tone(o, 180, 0.05, 1.2, 0.02, 'sawtooth', 900); this.nz(o, 5000, 4, 0.05, 0.05, 0.05); break;
      case 'b_mfd': [1320, 1568, 2093].forEach((f, i) => this.tone(o, f, i * 0.14, 0.09, 0.025, 'triangle')); break;
      case 'b_pump': this.tone(o, 70, 0, 1.8, 0.05, 'square', 150); this.nz(o, 900, 2, 0, 1.8, 0.03, 'bandpass', 0.4); for (let i = 0; i < 8; i++) this.thump(o, 120, 0.2 + i * 0.2, 0.03, 0.08); break;
      case 'b_ign': this.thump(o, 42, 0, 0.42, 0.9); this.nz(o, 320, 0.8, 0, 1.6, 0.22, 'lowpass', 0.005); this.tone(o, 30, 0, 1.4, 0.18, 'sine', 24); this.nz(o, 3000, 1, 0.02, 0.4, 0.05); break;
      case 'b_spool': this.tone(o, 260, 0, 2.6, 0.018, 'sine', 1400); this.tone(o, 520, 0.2, 2.4, 0.008, 'sine', 2600); this.nz(o, 1500, 1.5, 0, 2.5, 0.025, 'bandpass', 1.2); break;
      case 'b_ready': this.tone(o, 784, 0, 0.18, 0.03, 'triangle'); this.tone(o, 1175, 0.16, 0.3, 0.03, 'triangle'); break;
      case 'spool': this.tone(o, 110, 0, 6.2, 0.04, 'sawtooth', 820); this.tone(o, 220, 0.3, 5.9, 0.018, 'sine', 1900); this.nz(o, 600, 1.2, 0, 6.0, 0.05, 'bandpass', 4.5); break;
      case 'jump': this.thump(o, 34, 0, 0.5, 1.4); this.nz(o, 2200, 0.6, 0, 1.8, 0.16, 'lowpass', 0.004); this.tone(o, 1800, 0, 1.2, 0.02, 'sine', 120); break;
      case 'exit': this.nz(o, 900, 0.7, 0, 1.6, 0.14, 'lowpass', 0.01); this.thump(o, 48, 0.05, 0.35, 0.8); this.tone(o, 90, 0, 1.8, 0.05, 'sine', 40); break;
      case 'down': this.tone(o, 380, 0, 4.2, 0.03, 'sine', 50); this.tone(o, 95, 0, 4.4, 0.05, 'triangle', 30); this.thump(o, 60, 4.0, 0.12, 0.3); break;
      case 'sw': this.nz(d, 3600, 6, 0, 0.018, 0.12); this.thump(d, 320, 0.004, 0.06, 0.04); break;
      case 'guard': this.nz(d, 2200, 5, 0, 0.03, 0.06); this.thump(d, 200, 0.01, 0.05, 0.06); break;
      case 'knob': this.nz(d, 2800, 9, 0, 0.02, 0.1); this.thump(d, 400, 0, 0.05, 0.03); break;
      case 'lever': for (let i = 0; i < 3; i++) this.nz(d, 3000, 8, i * 0.035, 0.015, 0.07); this.thump(d, 160, 0, 0.05, 0.08); break;
      case 'press': this.nz(d, 3000, 6, 0, 0.02, 0.1); this.thump(d, 250, 0.01, 0.07, 0.05); break;
      case 'err': this.tone(o, 330, 0, 0.14, 0.04, 'square'); this.tone(o, 262, 0.17, 0.2, 0.04, 'square'); break;
      case 'horn': for (const f of [98, 123.5, 146.8]) { this.tone(o, f, 0, 1.5, 0.05, 'sawtooth'); this.tone(o, f * 2, 0, 1.5, 0.012, 'square'); } this.nz(o, 400, 1, 0, 1.4, 0.03, 'lowpass', 0.05); break;
      case 'pa': this.nz(o, 2500, 0.8, 0, 0.15, 0.03); this.tone(o, 784, 0.1, 0.5, 0.05, 'sine'); this.tone(o, 622.3, 0.55, 0.8, 0.05, 'sine'); break;
    }
  }
  pause(on: boolean) { if (!this.c || !this.out) return; this.out.gain.setTargetAtTime(on ? 0.0001 : 0.8, this.c.currentTime, 0.2); }
  dispose() {
    this.dead = true; this.timers.forEach((t) => clearTimeout(t)); this.loops.forEach((l) => l.stop()); const c = this.c, out = this.out; if (!c || !out) return;
    out.gain.setTargetAtTime(0.0001, c.currentTime, 0.15); setTimeout(() => { this.nodes.forEach((n) => { try { n.stop(); } catch { /* */ } }); out.disconnect(); }, 600);
  }
}
