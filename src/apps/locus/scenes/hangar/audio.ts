/*
 * Hangar ortam sesi (Web Audio, prosedürel, dosya yok): reaktör uğultusu, oda tonu, uzak hidrolik/metal tıkırtıları,
 * ayak sesi, alarm klaksonu, motor ısınması. Sitenin ana ses düğmesine (master) bağlı; kapanınca tüm düğümler durur.
 */
import { sfxBus } from '../../../../lib/sfx';

export class HangarAudio {
  private c: AudioContext | null = null; private out: GainNode | null = null; private nodes: AudioScheduledSourceNode[] = []; private timers: number[] = [];
  private eng!: OscillatorNode; private engG!: GainNode; private engF!: BiquadFilterNode; private alarmG!: GainNode; private hum!: GainNode; private noiseBuf!: AudioBuffer; private alarm = 0; private dead = false;
  constructor() {
    try { const b = sfxBus(); if (!b.out) return; this.c = b.c; this.out = b.c.createGain(); this.out.gain.value = 0.0001; this.out.connect(b.out); } catch { return; }
    const c = this.c!, out = this.out!, t0 = c.currentTime; out.gain.exponentialRampToValueAtTime(0.9, t0 + 2.5);
    this.noiseBuf = c.createBuffer(1, c.sampleRate * 3, c.sampleRate); const ch = this.noiseBuf.getChannelData(0); let last = 0; for (let i = 0; i < ch.length; i++) { last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; ch[i] = last * 5 + (Math.random() * 2 - 1) * 0.08; }
    const osc = (f: number, type: OscillatorType, g: number, dest: AudioNode, det = 0) => { const o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.value = f; o.detune.value = det; a.gain.value = g; o.connect(a).connect(dest); o.start(); this.nodes.push(o); return { o, a }; };
    const lfo = (rate: number, depth: number, p: AudioParam) => { const o = c.createOscillator(), a = c.createGain(); o.frequency.value = rate; a.gain.value = depth; o.connect(a).connect(p); o.start(); this.nodes.push(o); };
    // reaktör uğultusu
    this.hum = c.createGain(); this.hum.gain.value = 0.22; this.hum.connect(out);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 140; lp.Q.value = 2; lp.connect(this.hum);
    osc(41.2, 'sawtooth', 0.4, lp, -5); osc(41.2, 'sawtooth', 0.4, lp, 6); osc(82.4, 'triangle', 0.1, lp); lfo(0.05, 40, lp.frequency);
    const mains = c.createBiquadFilter(); mains.type = 'bandpass'; mains.frequency.value = 300; mains.Q.value = 9; mains.connect(this.hum); osc(150, 'sawtooth', 0.05, mains);
    // oda tonu (geniş hangar hava akışı)
    const room = c.createBufferSource(); room.buffer = this.noiseBuf; room.loop = true; const rf = c.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 600; const rg = c.createGain(); rg.gain.value = 0.07; room.connect(rf).connect(rg).connect(out); room.start(); this.nodes.push(room); lfo(0.03, 250, rf.frequency);
    // motor (güç ile perde/ses yükselir)
    this.engF = c.createBiquadFilter(); this.engF.type = 'lowpass'; this.engF.frequency.value = 200; this.engG = c.createGain(); this.engG.gain.value = 0.0; this.engF.connect(this.engG).connect(out);
    const e = osc(55, 'sawtooth', 0.5, this.engF); this.eng = e.o; osc(110.5, 'square', 0.08, this.engF);
    const hiss = c.createBufferSource(); hiss.buffer = this.noiseBuf; hiss.loop = true; const hf = c.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 2400; hf.Q.value = 0.5; const hg = c.createGain(); hg.gain.value = 0.25; hiss.connect(hf).connect(hg).connect(this.engG); hiss.start(); this.nodes.push(hiss);
    // alarm klaksonu (iki tonlu)
    this.alarmG = c.createGain(); this.alarmG.gain.value = 0; const af = c.createBiquadFilter(); af.type = 'bandpass'; af.frequency.value = 900; af.Q.value = 1.5; af.connect(this.alarmG).connect(out);
    const k = osc(620, 'square', 0.18, af); const kl = c.createOscillator(), kg = c.createGain(); kl.type = 'square'; kl.frequency.value = 0.9; kg.gain.value = 110; kl.connect(kg).connect(k.o.frequency); kl.start(); this.nodes.push(kl);
    // rastgele uzak olaylar
    const sched = () => { if (this.dead) return; this.event(); this.timers.push(window.setTimeout(sched, 4000 + Math.random() * 9000)); }; this.timers.push(window.setTimeout(sched, 2500));
  }
  private burst(freq: number, q: number, dur: number, g: number, sweep = 0, delay = 0) {
    const c = this.c, out = this.out; if (!c || !out) return; const t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), a = c.createGain();
    s.buffer = this.noiseBuf; f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + dur); f.Q.value = q;
    a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(g, t + 0.02); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(a).connect(out); s.start(t, Math.random() * 2); s.stop(t + dur + 0.05);
  }
  private ping(freq: number, dur: number, g: number, delay = 0) { const c = this.c, out = this.out; if (!c || !out) return; const t = c.currentTime + delay, o = c.createOscillator(), a = c.createGain(); o.type = 'triangle'; o.frequency.value = freq; a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(g, t + 0.005); a.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(a).connect(out); o.start(t); o.stop(t + dur + 0.05); }
  private event() { const r = Math.random(); if (r < 0.45) this.burst(500, 1.2, 1.6, 0.06, 0.35); else if (r < 0.8) { this.ping(180 + Math.random() * 300, 1.2, 0.03); this.ping(523 + Math.random() * 200, 0.8, 0.015, 0.03); } else { this.burst(1800, 3, 0.25, 0.03); this.burst(1600, 3, 0.25, 0.03, 0, 0.35); } }
  /** Vinç yön değiştirince hidrolik tıslama. */
  hydraulic() { this.burst(900, 0.9, 1.1, 0.05, 0.4); }
  step(run: boolean) { this.burst(run ? 160 : 130, 1.4, 0.12, run ? 0.11 : 0.08); this.burst(2400, 2, 0.05, 0.02); }
  ui() { this.ping(1320, 0.18, 0.04); this.ping(1980, 0.14, 0.02, 0.05); }
  set(power: number, alarm: number) {
    const c = this.c; if (!c) return; const t = c.currentTime;
    this.eng.frequency.setTargetAtTime(48 + power * 70, t, 0.6); this.engF.frequency.setTargetAtTime(160 + power * 1400, t, 0.6); this.engG.gain.setTargetAtTime(0.02 + power * 0.22, t, 0.5);
    if (alarm !== this.alarm) { this.alarm = alarm; this.alarmG.gain.setTargetAtTime(alarm ? 0.09 : 0, t, 0.15); }
  }
  pause(on: boolean) { const c = this.c, out = this.out; if (!c || !out || this.dead) return; out.gain.cancelScheduledValues(c.currentTime); out.gain.setTargetAtTime(on ? 0.0001 : 0.9, c.currentTime, 0.2); }
  dispose() {
    this.dead = true; this.timers.forEach(clearTimeout); const c = this.c, out = this.out; if (!c || !out) return;
    out.gain.setTargetAtTime(0.0001, c.currentTime, 0.25); setTimeout(() => { this.nodes.forEach((n) => { try { n.stop(); } catch { /* */ } }); try { out.disconnect(); } catch { /* */ } }, 900);
  }
}
