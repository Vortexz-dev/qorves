/*
 * v5 uçuş modu (yalnız pilot koltuğundan): motor çalıştırma sırası (güç → pompa → ateşleme → türbinler), seyir, hiper sıçrama.
 * Görsel: uzay tozu hız çizgileri, sıçrama tüneli, flaş/renk sapması, ön camda pilot HUD'u, yumuşak sarsıntı.
 * Durum tek bir küçük düğümde (RTDB locus_ship/kervan) tutulur; alt evreler (boot→idle, spool→jump→exit) herkesin
 * istemcisinde zaman damgasından türetilir, böylece yalnızca kullanıcı eylemlerinde yazma olur (Spark dostu).
 */
import * as THREE from 'three';

export type StoredPh = 'off' | 'boot' | 'idle' | 'jmp' | 'down';
export type Phase = 'off' | 'boot' | 'idle' | 'spool' | 'jump' | 'exit' | 'down';
export interface ShipState { ph: StoredPh; ts: number; th: number; loc: number; pl: number; sw: number; pd: number; an: number; at: number; hn: number }
export const BOOT_S = 9, SPOOL_S = 6, JUMP_S = 7, EXIT_S = 2.4, DOWN_S = 4.5;
/** switch bits */
export const SW = { POWER: 1, PUMP: 2, IGN: 4, CABIN_OFF: 8, DOORS: 16, ALARM: 32, SHUT: 64, ARM: 128 } as const;
export const LOCS = ['GAZ DEVİ YÖRÜNGESİ', 'DERİN BOŞLUK', 'BULUTSU KENARI'];
export const PD_LABEL = ['DENGE', 'MOTOR', 'KALKAN'];
export const ANNOUNCE = ['MÜRETTEBAT KOKPİTE', 'KALKIŞA HAZIRLANIN · TUTUNUN', 'SIÇRAMAYA HAZIRLANIN', 'YEMEK HAZIR · MUTFAĞA', 'HERKES YERİNE · SEYİR BAŞLIYOR'];
export const initState = (): ShipState => ({ ph: 'off', ts: 0, th: 0, loc: 0, pl: 0, sw: SW.POWER, pd: 0, an: 0, at: 0, hn: 0 });
const VMAX = 260;

export function derive(s: ShipState, now: number): { ph: Phase; el: number; loc: number } {
  const el = Math.max(0, (now - s.ts) / 1000);
  switch (s.ph) {
    case 'boot': return el < BOOT_S ? { ph: 'boot', el, loc: s.loc } : { ph: 'idle', el: el - BOOT_S, loc: s.loc };
    case 'jmp': {
      if (el < SPOOL_S) return { ph: 'spool', el, loc: s.pl };
      if (el < SPOOL_S + JUMP_S) return { ph: 'jump', el: el - SPOOL_S, loc: s.pl };
      if (el < SPOOL_S + JUMP_S + EXIT_S) return { ph: 'exit', el: el - SPOOL_S - JUMP_S, loc: s.loc };
      return { ph: 'idle', el: el - SPOOL_S - JUMP_S - EXIT_S, loc: s.loc };
    }
    case 'down': return el < DOWN_S ? { ph: 'down', el, loc: s.loc } : { ph: 'off', el: el - DOWN_S, loc: s.loc };
    default: return { ph: s.ph, el, loc: s.loc };
  }
}
export const running = (p: Phase) => p === 'idle' || p === 'spool' || p === 'jump' || p === 'exit';

const STREAK_VS = `attribute float aEnd; attribute float aSeed; uniform float uTravel, uLen, uL; uniform vec3 uC; varying float vA; varying float vT;
void main(){ float z = mod(position.z + uTravel, uL) - uL * 0.8; float len = uLen * (0.6 + aSeed * 0.8); z -= len * aEnd;
  vec3 p = uC + vec3(position.x, position.y, z); vT = 1.0 - aEnd;
  vA = smoothstep(-uL * 0.8, -uL * 0.55, z) * (1.0 - smoothstep(uL * 0.05, uL * 0.2, z)) * (0.35 + 0.65 * aSeed);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`;
const STREAK_FS = `uniform vec3 uCol; uniform float uA; varying float vA; varying float vT; void main(){ gl_FragColor = vec4(uCol * vA * uA * (0.15 + 0.85 * vT), 1.0); }`;
const TUN_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const TUN_FS = `uniform float uT, uA; varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main(){ float a = vUv.x * 6.2831853; vec2 q = vec2(vUv.x * 24.0, vUv.y * 60.0 + uT * 9.0);
  float s = n(q) * 0.6 + n(q * 2.3 + 7.0) * 0.4; float rib = pow(n(vec2(vUv.x * 64.0, vUv.y * 6.0 + uT * 2.0)), 6.0) * 2.0;
  float sw = 0.5 + 0.5 * sin(vUv.y * 40.0 - uT * 14.0 + sin(a * 3.0) * 1.7);
  vec3 c = mix(vec3(0.03, 0.08, 0.32), vec3(0.35, 0.65, 1.4), s * s) + vec3(1.1, 0.75, 0.4) * rib * 0.35 + vec3(0.6, 0.85, 1.6) * pow(sw, 12.0) * 0.5;
  float fade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.7, vUv.y);
  gl_FragColor = vec4(c * fade * uA * 2.4, 1.0); }`;

export interface FlightOut { shake: number; fov: number; flash: number; ca: number; flick: number; scr: number; hum: number; skyGain: number }

export class FlightSys {
  st = initState(); ph: Phase = 'off'; el = 0; loc = 0; speed = 0; travel = 0;
  private streaks: THREE.LineSegments; private sMat: THREE.ShaderMaterial; private tunnel: THREE.Mesh; private tMat: THREE.ShaderMaterial;
  private hud: THREE.Mesh; private hudCv: HTMLCanvasElement; private hudTex: THREE.CanvasTexture; private hudT = 0; private flashV = 0; private fovV = 0; private t = 0; private lastStep = '';
  out: FlightOut = { shake: 0, fov: 0, flash: 0, ca: 0, flick: 1, scr: 1, hum: 0, skyGain: 1 };
  onStep: (ev: string) => void = () => {};
  constructor(scene: THREE.Scene, private center: THREE.Vector3, hudPos: THREE.Vector3, hudLook: THREE.Vector3) {
    // dust streaks: line segments in a hollow cylinder around the hull (6..140 m), moving aft (+z)
    const N = 1500, pos = new Float32Array(N * 6), end = new Float32Array(N * 2), seed = new Float32Array(N * 2);
    let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < N; i++) { const r = 7 + Math.pow(rnd(), 0.7) * 133, a = rnd() * Math.PI * 2, z = rnd() * 1000, k = rnd();
      for (let e = 0; e < 2; e++) { pos.set([Math.cos(a) * r, Math.sin(a) * r * 0.8, z], (i * 2 + e) * 3); end[i * 2 + e] = e; seed[i * 2 + e] = k; } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.sMat = new THREE.ShaderMaterial({ vertexShader: STREAK_VS, fragmentShader: STREAK_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      uniforms: { uTravel: { value: 0 }, uLen: { value: 1 }, uL: { value: 1000 }, uC: { value: center.clone() }, uCol: { value: new THREE.Color(0.75, 0.82, 0.95) }, uA: { value: 0 } } });
    this.streaks = new THREE.LineSegments(g, this.sMat); this.streaks.frustumCulled = false; this.streaks.renderOrder = 5; this.streaks.visible = false; scene.add(this.streaks);
    // jump tunnel
    this.tMat = new THREE.ShaderMaterial({ vertexShader: TUN_VS, fragmentShader: TUN_FS, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { uT: { value: 0 }, uA: { value: 0 } } });
    const tg = new THREE.CylinderGeometry(26, 26, 1400, 64, 1, true); tg.rotateX(Math.PI / 2);
    this.tunnel = new THREE.Mesh(tg, this.tMat); this.tunnel.position.copy(center).add(new THREE.Vector3(0, 0, -300)); this.tunnel.frustumCulled = false; this.tunnel.renderOrder = -5; this.tunnel.visible = false; scene.add(this.tunnel);
    // pilot HUD combiner (amber, additive) in front of the pilot, above the dash hood
    this.hudCv = document.createElement('canvas'); this.hudCv.width = 768; this.hudCv.height = 384;
    this.hudTex = new THREE.CanvasTexture(this.hudCv); this.hudTex.colorSpace = THREE.SRGBColorSpace;
    this.hud = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.3), new THREE.MeshBasicMaterial({ map: this.hudTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }));
    this.hud.position.copy(hudPos); this.hud.lookAt(hudLook); this.hud.renderOrder = 7; this.hud.visible = false; scene.add(this.hud);
  }
  get hudObj() { return this.hud; }
  apply(s: Partial<ShipState>) { Object.assign(this.st, s); }
  /** per frame; now = shared server ms; vis: glass visible (streaks only matter then) */
  update(dt: number, now: number, glassVis: boolean): FlightOut {
    this.t += dt; const d = derive(this.st, now); const prev = this.ph; this.ph = d.ph; this.el = d.el; this.loc = d.loc; const el = d.el; const o = this.out;
    const powered = (this.st.sw & SW.POWER) !== 0;
    // sub-steps -> one-shot events (every client hears the same sequence)
    let step = d.ph as string;
    if (d.ph === 'boot') step = el < 0.8 ? 'b_power' : el < 2 ? 'b_mfd' : el < 4 ? 'b_pump' : el < 6 ? 'b_ign' : el < 8.5 ? 'b_spool' : 'b_ready';
    if (step !== this.lastStep) { const was = this.lastStep; this.lastStep = step; if (was !== '' || (d.ph !== 'off' && el < 3)) this.onStep(step); }
    if (prev !== d.ph && d.ph === 'exit') this.flashV = 1.4;
    if (prev !== d.ph && d.ph === 'jump') { this.flashV = 1.6; this.fovV = 22; }
    // target speed (m/s) and visual parameters
    const th = this.st.th; let vt = 0, len = 0.1, ga = 0, shake = 0, ca = 0, flick = 1, scr = powered ? 1 : 0.05, hum = 0, sky = 1, tun = 0;
    switch (d.ph) {
      case 'boot': { flick = el > 4 && el < 4.7 ? (Math.sin(this.t * 60) > 0 ? 0.35 : 1) : 1; scr = el < 0.8 ? 0.05 : el < 2.5 ? (Math.random() < 0.15 ? 0.2 : Math.min(1, (el - 0.8) / 1.5)) : 1;
        shake = el > 4 ? (el < 4.6 ? 1.6 : 0.12 + 0.2 * Math.min(1, (el - 4) / 4)) : 0; hum = el > 4 ? Math.min(0.5, (el - 4) / 8) : 0; break; }
      case 'idle': vt = th * VMAX; shake = 0.12 + th * 0.35; hum = 0.5 + th * 0.5; break;
      case 'spool': { const k = el / SPOOL_S; vt = Math.max(th * VMAX, 80) + k * k * 700; shake = 0.3 + k * 1.3; ca = k * 0.0025; hum = 1 + k; flick = Math.random() < k * 0.08 ? 0.5 : 1; this.fovV += (-5 * k - this.fovV) * Math.min(1, dt * 3); break; }
      case 'jump': vt = 3200; shake = 0.55 + 0.15 * Math.sin(this.t * 3); ca = 0.0035; hum = 1.6; sky = 0.0; tun = Math.min(1, el / 0.35) * (1 - Math.max(0, (el - JUMP_S + 0.4) / 0.4)); break;
      case 'exit': { const k = el / EXIT_S; vt = THREE.MathUtils.lerp(1800, 0.3 * VMAX, Math.min(1, k * 1.6)); shake = 1.2 * (1 - k) + 0.15; ca = 0.003 * (1 - k); hum = 1.2 - k * 0.5; sky = Math.min(1, k * 2); break; }
      case 'down': { const k = el / DOWN_S; vt = 0; shake = 0.15 * (1 - k); hum = 0.5 * (1 - k); flick = el < 0.5 && Math.sin(this.t * 50) > 0.6 ? 0.6 : 1; break; }
    }
    this.speed += (vt - this.speed) * Math.min(1, dt * (d.ph === 'jump' ? 4 : d.ph === 'exit' ? 2.5 : 0.8));
    this.travel += this.speed * dt;
    len = d.ph === 'jump' ? 420 : Math.min(260, this.speed * 0.09 + 0.2);
    ga = Math.min(1, this.speed / 60) * (d.ph === 'jump' ? 1.6 : 1);
    this.sMat.uniforms.uTravel.value = this.travel % 1000; this.sMat.uniforms.uLen.value = len; this.sMat.uniforms.uA.value = ga;
    { const hot = d.ph === 'jump' || d.ph === 'spool'; (this.sMat.uniforms.uCol.value as THREE.Color).setRGB(hot ? 0.55 : 0.75, hot ? 0.75 : 0.8, hot ? 1.3 : 0.92); }
    this.streaks.visible = glassVis && ga > 0.01;
    this.tMat.uniforms.uT.value = this.t; this.tMat.uniforms.uA.value = tun; this.tunnel.visible = glassVis && tun > 0.01;
    this.flashV = Math.max(0, this.flashV - dt * 2.8); if (d.ph !== 'spool') this.fovV += (0 - this.fovV) * Math.min(1, dt * (d.ph === 'jump' ? 0.9 : 2));
    o.shake = shake; o.fov = this.fovV; o.flash = Math.min(1, this.flashV); o.ca = ca; o.flick = flick; o.scr = scr; o.hum = hum; o.skyGain = sky;
    // HUD
    this.hud.visible = powered && d.ph !== 'off';
    this.hudT -= dt; if (this.hud.visible && this.hudT <= 0) { this.hudT = 1 / 15; this.drawHud(); }
    return o;
  }
  /** smooth (non-random) shake offsets for yaw/pitch/roll in radians */
  shakeRot(amount: number) { const t = this.t, a = amount * 0.0028; return [a * (Math.sin(t * 31.7) * 0.6 + Math.sin(t * 13.1) * 0.4), a * (Math.sin(t * 27.3 + 1.3) * 0.6 + Math.sin(t * 9.7) * 0.4), a * 0.6 * Math.sin(t * 19.9 + 0.7)]; }
  private drawHud() {
    const c = this.hudCv.getContext('2d')!; const W = 768, H = 384; c.clearRect(0, 0, W, H);
    const A = 'rgba(255,184,92,'; c.strokeStyle = A + '0.9)'; c.fillStyle = A + '0.95)'; c.lineWidth = 2; c.shadowColor = 'rgba(255,150,60,0.9)'; c.shadowBlur = 8;
    const mono = (px: number) => `600 ${px}px "JetBrains Mono", "DejaVu Sans Mono", monospace`;
    c.font = mono(18); c.textBaseline = 'middle';
    const ph = this.ph, el = this.el;
    if (ph === 'boot' && el < 8.5) {
      c.textAlign = 'left'; c.font = mono(20); c.fillText('DEMİR KERVAN · UÇUŞ SİSTEMİ', 40, 46);
      const rows: [string, number, number][] = [['GÜÇ VERİYOLU', 0.3, 0.9], ['MFD / SENSÖR', 0.9, 2.0], ['SKARNİT POMPASI', 2.0, 4.0], ['ÇEKİRDEK ATEŞLEME', 4.0, 6.0], ['İTKİ TÜRBİNLERİ', 6.0, 8.5]];
      c.font = mono(17);
      rows.forEach(([l, a, b], i) => { if (el < a) return; const y = 100 + i * 46; const k = Math.min(1, (el - a) / (b - a));
        c.fillText(l, 40, y); c.strokeRect(390, y - 9, 220, 18); c.fillRect(392, y - 7, 216 * k, 14); c.fillText(k >= 1 ? 'TAMAM' : `%${Math.round(k * 100)}`, 630, y); });
      this.hudTex.needsUpdate = true; return;
    }
    if (ph === 'down') { c.textAlign = 'center'; c.font = mono(26); c.fillText('MOTORLAR KAPANIYOR', W / 2, H / 2); this.hudTex.needsUpdate = true; return; }
    // reticle + pitch ladder
    const cx = W / 2, cy = H / 2 + 10;
    c.beginPath(); c.arc(cx, cy, 14, 0, Math.PI * 2); c.moveTo(cx - 34, cy); c.lineTo(cx - 18, cy); c.moveTo(cx + 18, cy); c.lineTo(cx + 34, cy); c.moveTo(cx, cy - 28); c.lineTo(cx, cy - 18); c.stroke();
    c.lineWidth = 1.5; for (const k of [-2, -1, 1, 2]) { const y = cy + k * 52; c.beginPath(); c.moveTo(cx - 120, y); c.lineTo(cx - 60, y); c.moveTo(cx + 60, y); c.lineTo(cx + 120, y); c.stroke(); c.font = mono(12); c.textAlign = 'right'; c.fillText(String(-k * 10), cx - 128, y); }
    // heading tape
    c.font = mono(13); c.textAlign = 'center'; const hd = (this.travel * 0.002) % 10;
    for (let i = -5; i <= 5; i++) { const x = cx + (i - hd % 1) * 34; c.fillRect(x, 22, 1.5, i % 2 ? 6 : 12); }
    c.fillText('000', cx, 46);
    // throttle bar (left) + speed (right)
    const th = this.st.th; c.lineWidth = 2; c.strokeRect(40, 80, 22, 230); c.fillRect(43, 80 + 227 * (1 - th), 16, 227 * th + 0.5);
    c.textAlign = 'left'; c.font = mono(15); c.fillText(`İTKİ %${Math.round(th * 100)}`, 30, 334);
    c.textAlign = 'right'; c.font = mono(30); const v = ph === 'jump' ? '- - -' : String(Math.round(this.speed)); c.fillText(v, 728, 190); c.font = mono(14); c.fillText(ph === 'jump' ? 'SIÇRAMA' : 'm/s', 728, 222);
    c.fillText(PD_LABEL[this.st.pd] ?? '', 728, 100);
    // status line
    c.textAlign = 'center'; c.font = mono(17);
    const status = ph === 'spool' ? `SIÇRAMA ŞARJI %${Math.round(Math.min(1, el / SPOOL_S) * 100)}` : ph === 'jump' ? 'HİPER SIÇRAMA' : ph === 'exit' ? `VARIŞ · ${LOCS[this.loc]}` : th > 0.01 ? `SEYİR · ${LOCS[this.loc]}` : `RÖLANTİ · ${LOCS[this.loc]}`;
    c.fillText(status, cx, 352);
    if (ph === 'spool') { const k = Math.min(1, el / SPOOL_S); c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); c.stroke(); }
    if ((this.st.sw & SW.ALARM) && Math.sin(this.t * 8) > 0) { c.fillStyle = 'rgba(255,90,60,0.95)'; c.font = mono(18); c.fillText('ALARM', cx, 80); }
    this.hudTex.needsUpdate = true;
  }
  dispose() { this.streaks.geometry.dispose(); this.sMat.dispose(); this.tunnel.geometry.dispose(); this.tMat.dispose(); this.hudTex.dispose(); (this.hud.material as THREE.Material).dispose(); this.hud.geometry.dispose(); }
}
