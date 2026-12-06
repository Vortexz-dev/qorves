/*
 * v5 çalışan kokpit kontrolleri: pilotun solundaki yan konsolun iç şeridine (boş alan) oturan uçuş paneli.
 * Mafsallı toggle'lar (emniyet kapaklı ateşleme/sıçrama), START butonu, itki kolu, güç dağıtımı döner anahtarı,
 * kabin ışığı / kapılar / alarm / kepenk, anons ve korna. Hepsi gerçek iş yapar; durum ShipState'ten okunur (MP ortak).
 */
import * as THREE from 'three';
import { SW, PD_LABEL, type ShipState } from './flight';

export type CtlId = 'power' | 'pump' | 'ign' | 'start' | 'cabin' | 'doors' | 'alarm' | 'shut' | 'pd' | 'arm' | 'thr' | 'pa' | 'horn';
interface Ctl { id: CtlId; kind: 'toggle' | 'guard' | 'button' | 'knob' | 'lever'; hit: THREE.Mesh; piv: THREE.Object3D; guard?: THREE.Object3D; led?: THREE.MeshBasicMaterial; v: number; g: number; press: number; label: (s: ShipState) => string }
// side console top frame (blender): origin (-2.28, 14.0, 4.078), u=(0,1,0) fore, v=(-cos16,0,sin16) outboard-up, n=(sin16,0,cos16); slab top at n=+0.01
const C16 = Math.cos((16 * Math.PI) / 180), S16 = Math.sin((16 * Math.PI) / 180);
const b2t = (x: number, y: number, z: number) => new THREE.Vector3(x, z, -y);

export class CockpitPanel {
  group = new THREE.Group(); ctls: Ctl[] = []; private ray = new THREE.Raycaster(); private lbl: THREE.CanvasTexture;
  constructor() {
    const g = this.group;
    // basis: local x = u (fore), local y = v (outboard-up), local z = n (surface normal)
    const U = b2t(0, 1, 0), V = b2t(-C16, 0, S16), N = b2t(S16, 0, C16);
    g.matrixAutoUpdate = false; g.matrix.makeBasis(U, V, N).setPosition(b2t(-2.28, 14.0, 4.078 + 0.0)); g.matrix.multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.01));
    const steel = new THREE.MeshStandardMaterial({ color: '#6b6f74', metalness: 0.85, roughness: 0.35 });
    const dark = new THREE.MeshStandardMaterial({ color: '#17191c', metalness: 0.45, roughness: 0.6 });
    const plate = new THREE.MeshStandardMaterial({ color: '#2a2d31', metalness: 0.6, roughness: 0.55 });
    const red = new THREE.MeshStandardMaterial({ color: '#a3241b', metalness: 0.2, roughness: 0.45 });
    const yel = new THREE.MeshStandardMaterial({ color: '#c99a1e', metalness: 0.2, roughness: 0.5 });
    const rubber = new THREE.MeshStandardMaterial({ color: '#0e0f10', metalness: 0.0, roughness: 0.85 });
    const hitM = new THREE.MeshBasicMaterial({ visible: false });
    const add = (o: THREE.Object3D, p: [number, number, number], parent: THREE.Object3D = g) => { o.position.set(...p); parent.add(o); return o; };
    const box = (s: [number, number, number], m: THREE.Material) => new THREE.Mesh(new THREE.BoxGeometry(...s), m);
    const cyl = (r: number, h: number, m: THREE.Material, n = 16) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, n), m); c.rotation.x = Math.PI / 2; return c; };   // axis = local z
    // base plate (v -0.47..-0.145, u -0.52..0.52), 12 mm, with bolts
    add(box([1.04, 0.325, 0.012], plate), [0, -0.3075, 0.006]);
    for (const x of [-0.5, 0.5]) for (const y of [-0.455, -0.16]) add(cyl(0.006, 0.004, steel, 8), [x, y, 0.014]);
    // engraved labels (canvas)
    const cv = document.createElement('canvas'); cv.width = 1664; cv.height = 520; this.lbl = new THREE.CanvasTexture(cv); this.lbl.colorSpace = THREE.SRGBColorSpace; this.lbl.anisotropy = 4;
    const lp = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.325), new THREE.MeshStandardMaterial({ map: this.lbl, transparent: true, metalness: 0.3, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    add(lp, [0, -0.3075, 0.0124]);
    const cx = cv.getContext('2d')!; const toPx = (u: number, v: number) => [(u + 0.52) / 1.04 * 1664, (1 - (v + 0.47) / 0.325) * 520] as const;
    const text = (s: string, u: number, v: number, px = 26, col = '#d8d2c2') => { const [x, y] = toPx(u, v); cx.font = `700 ${px}px "Barlow Condensed", "Arial Narrow", sans-serif`; cx.fillStyle = col; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(s, x, y); };
    const frame = (u0: number, v0: number, u1: number, v1: number, t: string) => { const [x0, y0] = toPx(u0, v1), [x1, y1] = toPx(u1, v0); cx.strokeStyle = 'rgba(216,210,194,0.55)'; cx.lineWidth = 3; cx.strokeRect(x0, y0, x1 - x0, y1 - y0); if (t) { cx.fillStyle = '#2a2d31'; const w = t.length * 13 + 20; cx.fillRect((x0 + x1) / 2 - w / 2, y0 - 14, w, 28); text(t, (u0 + u1) / 2, v1, 22, '#c9a35a'); } };
    // layout (u along, v across): throttle aft by the hand, then start group, cabin group, rotary, jump
    const R1 = -0.215, R2 = -0.39;   // rows (v)
    const cols = [-0.13, -0.035, 0.06, 0.155];
    frame(-0.48, -0.455, -0.2, -0.16, 'İTKİ'); frame(-0.18, -0.455, 0.2, -0.16, ''); frame(0.22, -0.455, 0.505, -0.16, 'SIÇRAMA');
    text('MOTOR', 0.01, -0.165, 20, '#c9a35a'); text('KABİN', 0.01, -0.45, 20, '#c9a35a');
    const names: [CtlId, string][] = [['power', 'ANA GÜÇ'], ['pump', 'POMPA'], ['ign', 'ATEŞLEME'], ['start', 'START'], ['cabin', 'IŞIK'], ['doors', 'KAPILAR'], ['alarm', 'ALARM'], ['shut', 'KEPENK']];
    names.forEach(([, s], i) => text(s, cols[i % 4], (i < 4 ? R1 : R2) + 0.055, 22));
    text('GÜÇ DAĞ.', 0.29, -0.2, 20); PD_LABEL.forEach((s, i) => text(s, 0.29 + (i - 1) * 0.045, -0.365 + (i === 1 ? -0.035 : 0), 16, '#a8a294'));
    text('ANONS', 0.435, -0.2, 18); text('KORNA', 0.435, -0.42, 18); text('EMNİYET', 0.36, -0.42, 16);
    for (let k = 0; k <= 4; k++) { const [x, y] = toPx(-0.44 + k * 0.05, -0.43); cx.fillStyle = '#a8a294'; cx.fillRect(x - 1, y - 8, 3, 16); }
    text('0', -0.44, -0.41, 16); text('%100', -0.24, -0.41, 16);
    this.lbl.needsUpdate = true;
    const led = (p: [number, number, number]) => { const m = new THREE.MeshBasicMaterial({ color: '#201a10', toneMapped: false }); add(new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.004, 10).rotateX(Math.PI / 2), m), p); return m; };
    const hit = (s: [number, number, number], p: [number, number, number]) => add(new THREE.Mesh(new THREE.BoxGeometry(...s), hitM), p) as THREE.Mesh;
    const mk = (id: CtlId, kind: Ctl['kind'], piv: THREE.Object3D, h: THREE.Mesh, label: Ctl['label'], extra: Partial<Ctl> = {}) => { const c: Ctl = { id, kind, hit: h, piv, v: 0, g: 0, press: 0, label, ...extra }; h.userData.ctl = c; this.ctls.push(c); return c; };
    // toggles
    const toggle = (id: CtlId, u: number, v: number, guarded: boolean, label: Ctl['label'], gm: THREE.Material = red) => {
      add(cyl(0.013, 0.006, dark), [u, v, 0.015]); add(cyl(0.007, 0.01, steel, 12), [u, v, 0.02]);
      const piv = add(new THREE.Group(), [u, v, 0.022]);
      const rod = cyl(0.0032, 0.03, steel, 8); rod.position.z = 0.015; piv.add(rod);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 12, 8), steel); tip.position.z = 0.031; piv.add(tip);
      const L = led([u + 0.028, v, 0.0135]);
      let gd: THREE.Object3D | undefined;
      if (guarded) { // hinged guard cover at the aft edge, swings up/back
        const gp = add(new THREE.Group(), [u - 0.022, v, 0.014]); const cover = new THREE.Group(); gp.add(cover);
        const top = box([0.044, 0.034, 0.003], gm); top.position.set(0.022, 0, 0.041); cover.add(top);
        for (const s of [-1, 1]) { const side = box([0.044, 0.003, 0.04], gm); side.position.set(0.022, s * 0.0165, 0.021); cover.add(side); }
        const fr = box([0.003, 0.034, 0.04], gm); fr.position.set(0.0435, 0, 0.021); cover.add(fr);
        add(box([0.006, 0.04, 0.008], steel), [u - 0.022, v, 0.016]); gd = gp;
      }
      return mk(id, guarded ? 'guard' : 'toggle', piv, hit([0.05, 0.05, 0.06], [u, v, 0.035]), label, { led: L, guard: gd });
    };
    const on = (b: number) => (s: ShipState) => (s.sw & b) !== 0;
    const tl = (b: number, a: string, z: string) => (s: ShipState) => (on(b)(s) ? z : a);
    toggle('power', cols[0], R1, false, tl(SW.POWER, 'ANA GÜÇ · AÇ', 'ANA GÜÇ · KAPAT'));
    toggle('pump', cols[1], R1, false, tl(SW.PUMP, 'SKARNİT POMPASI · AÇ', 'SKARNİT POMPASI · KAPAT'));
    toggle('ign', cols[2], R1, true, tl(SW.IGN, 'ÇEKİRDEK ATEŞLEME · AÇ', 'ÇEKİRDEK ATEŞLEME · KAPAT'));
    // START push button with lit ring
    { const u = cols[3], v = R1; add(cyl(0.02, 0.008, dark), [u, v, 0.016]); const ring = new THREE.MeshBasicMaterial({ color: '#3a2a10', toneMapped: false });
      add(new THREE.Mesh(new THREE.TorusGeometry(0.0165, 0.0025, 8, 24), ring), [u, v, 0.0205]);
      const piv = add(new THREE.Group(), [u, v, 0.02]); const cap = cyl(0.013, 0.012, new THREE.MeshStandardMaterial({ color: '#2f6b3a', roughness: 0.4, metalness: 0.1 })); cap.position.z = 0.006; piv.add(cap);
      mk('start', 'button', piv, hit([0.05, 0.05, 0.05], [u, v, 0.03]), (s) => (s.ph === 'off' || s.ph === 'down' ? 'MOTORLARI ÇALIŞTIR' : 'MOTORLARI DURDUR'), { led: ring }); }
    toggle('cabin', cols[0], R2, false, tl(SW.CABIN_OFF, 'KABİN IŞIKLARI · KAPAT', 'KABİN IŞIKLARI · AÇ'));
    toggle('doors', cols[1], R2, false, tl(SW.DOORS, 'KAPILARI AÇIK TUT', 'KAPILAR · OTOMATİK'));
    toggle('alarm', cols[2], R2, true, tl(SW.ALARM, 'ALARM · AÇ', 'ALARM · KAPAT'), yel);
    toggle('shut', cols[3], R2, false, tl(SW.SHUT, 'KEPENKLERİ İNDİR', 'KEPENKLERİ KALDIR'));
    // power distribution rotary (3 detents)
    { const u = 0.29, v = -0.3; add(cyl(0.026, 0.006, dark, 24), [u, v, 0.015]); const piv = add(new THREE.Group(), [u, v, 0.018]);
      const k = cyl(0.019, 0.022, rubber, 24); k.position.z = 0.011; piv.add(k); const bar = box([0.006, 0.032, 0.006], steel); bar.position.set(0, 0, 0.024); piv.add(bar);
      const ptr = box([0.004, 0.01, 0.003], yel); ptr.position.set(0, 0.012, 0.0275); piv.add(ptr);
      mk('pd', 'knob', piv, hit([0.06, 0.06, 0.05], [u, v, 0.03]), (s) => `GÜÇ DAĞITIMI · ${PD_LABEL[s.pd]} → ${PD_LABEL[(s.pd + 1) % 3]}`); }
    // jump arm: guarded yellow/black switch
    toggle('arm', 0.36, -0.36, true, (s) => ((s.sw & SW.ARM) ? 'SIÇRA (EMNİYET AÇIK)' : 'SIÇRAMA EMNİYETİ · AÇ'), yel);
    // PA + horn buttons
    const btn = (id: CtlId, u: number, v: number, col: string, label: string) => { add(cyl(0.017, 0.007, dark), [u, v, 0.0155]); const piv = add(new THREE.Group(), [u, v, 0.019]);
      const cap = cyl(0.012, 0.01, new THREE.MeshStandardMaterial({ color: col, roughness: 0.5, metalness: 0.1 })); cap.position.z = 0.005; piv.add(cap); mk(id, 'button', piv, hit([0.045, 0.045, 0.045], [u, v, 0.03]), () => label); };
    btn('pa', 0.465, -0.25, '#5d6670', 'GEMİ ANONSU'); btn('horn', 0.465, -0.38, '#8a5a1e', 'KORNA');
    // throttle lever in a slotted quadrant (aft, right under the pilot's left hand)
    { const u = -0.34, v = -0.3; add(box([0.25, 0.05, 0.016], dark), [u, v, 0.02]); add(box([0.21, 0.01, 0.003], rubber), [u, v, 0.0285]);
      const piv = add(new THREE.Group(), [u, v, 0.02]); const rod = cyl(0.007, 0.09, steel, 10); rod.position.z = 0.045; piv.add(rod);
      const grip = box([0.045, 0.042, 0.06], rubber); grip.position.z = 0.115; piv.add(grip); const cap = box([0.047, 0.044, 0.01], red); cap.position.z = 0.149; piv.add(cap);
      const thumb = cyl(0.006, 0.006, yel, 10); thumb.position.set(0.012, -0.022, 0.13); thumb.rotation.set(0, 0, 0); piv.add(thumb);
      mk('thr', 'lever', piv, hit([0.26, 0.08, 0.17], [u, v, 0.085]), (s) => `İTKİ %${Math.round(s.th * 100)} · TIKLA +%25 (W/S)`); }
    g.updateMatrixWorld(true);
  }
  /** aimed control (within reach) */
  pick(cam: THREE.Camera, maxD = 1.6): Ctl | null {
    this.ray.setFromCamera(new THREE.Vector2(0, 0), cam); this.ray.far = maxD;
    const h = this.ray.intersectObjects(this.ctls.map((c) => c.hit), false)[0]; return h ? (h.object.userData.ctl as Ctl) : null;
  }
  press(c: Ctl) { c.press = 1; }
  update(dt: number, s: ShipState, t: number, running: boolean, booting: boolean) {
    const k = Math.min(1, dt * 14);
    for (const c of this.ctls) {
      const bit = ({ power: SW.POWER, pump: SW.PUMP, ign: SW.IGN, cabin: SW.CABIN_OFF, doors: SW.DOORS, alarm: SW.ALARM, shut: SW.SHUT, arm: SW.ARM } as Record<string, number>)[c.id];
      if (c.kind === 'toggle' || c.kind === 'guard') {
        const onv = bit ? ((s.sw & bit) ? 1 : 0) : 0; c.v += (onv - c.v) * k; c.piv.rotation.y = (c.v - 0.5) * 0.9;
        if (c.guard) { c.g += (onv - c.g) * Math.min(1, dt * 8); c.guard.rotation.y = -c.g * 1.9; }
        if (c.led) { const col = c.id === 'alarm' ? [1, 0.25, 0.1] : c.id === 'arm' ? [1, 0.7, 0.1] : [0.25, 1, 0.35]; const lv = onv ? (c.id === 'alarm' || c.id === 'arm' ? (Math.sin(t * 7) > 0 ? 2.2 : 0.4) : 1.8) : 0.08; c.led.color.setRGB(col[0] * lv, col[1] * lv, col[2] * lv); }
      } else if (c.kind === 'button') {
        c.press = Math.max(0, c.press - dt * 5); c.piv.position.z = 0.019 - 0.004 * Math.min(1, c.press * 2);
        if (c.led) { const lv = running ? 1.6 : booting ? (Math.sin(t * 10) > 0 ? 2 : 0.3) : (s.sw & SW.IGN) && (s.sw & SW.PUMP) && (s.sw & SW.POWER) ? (Math.sin(t * 3) > 0 ? 1.4 : 0.3) : 0.1; c.led.color.setRGB(0.3 * lv, 1.0 * lv, 0.4 * lv); }
      } else if (c.kind === 'knob') { const tgt = (s.pd - 1) * -0.785; c.v += (tgt - c.v) * k; c.piv.rotation.z = c.v; }
      else if (c.kind === 'lever') { const tgt = (s.th - 0.5) * 1.0; c.v += (tgt - c.v) * Math.min(1, dt * 8); c.piv.rotation.y = c.v; }
    }
  }
  dispose() { this.group.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose?.(); }); this.lbl.dispose(); }
}
