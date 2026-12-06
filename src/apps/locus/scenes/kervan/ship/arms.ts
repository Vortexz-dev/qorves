/*
 * v4 koltuk MFD kolları: pilot / yardımcı pilot koltuğuna oturunca sol, sağ ve tepeden mafsallı kollar ekranları göz hizasına
 * uzatır; kalkınca katlanıp kompakt yuvaya döner. Ekranlar canlı gemi değerleri, tarayıcı (mini harita) ve sistem durumunu gösterir.
 */
import * as THREE from 'three';
import type { ShipData } from './screens';
type V3 = [number, number, number];
const b2t = (v: V3) => new THREE.Vector3(v[0], v[2], -v[1]);
const F = (px: number, w = 600) => `${w} ${px}px "JetBrains Mono", "DejaVu Sans Mono", ui-monospace, monospace`;
const C = (px: number, w = 700) => `${w} ${px}px "Barlow Condensed", "Arial Narrow", sans-serif`;
interface Arm { base: THREE.Vector3; stow: THREE.Vector3; dep: THREE.Vector3; bend: THREE.Vector3; qs: THREE.Quaternion; qd: THREE.Quaternion; seg1: THREE.Mesh; seg2: THREE.Mesh; j1: THREE.Mesh; j2: THREE.Mesh; scr: THREE.Group; kind: 'sys' | 'scan' | 'nav'; cv: HTMLCanvasElement; tex: THREE.CanvasTexture }
interface Rig { seat: string; eye: THREE.Vector3; arms: Arm[]; t: number; target: number; grp: THREE.Group }
export class ArmMFDs {
  rigs: Rig[] = []; private metal: THREE.MeshStandardMaterial; private dark: THREE.MeshStandardMaterial; private drawT = 0;
  onMove: (out: boolean) => void = () => {};
  constructor(private scene: THREE.Scene) {
    this.metal = new THREE.MeshStandardMaterial({ color: '#4a4f55', metalness: 0.85, roughness: 0.38 });
    this.dark = new THREE.MeshStandardMaterial({ color: '#16181b', metalness: 0.5, roughness: 0.55 });
  }
  /** seat: blender seat pos p + eye; sx = -1 pilot (port) / +1 co-pilot */
  addSeat(label: string, eyeB: V3) {
    const eye = b2t(eyeB); const grp = new THREE.Group(); this.scene.add(grp); const arms: Arm[] = [];
    const x = eyeB[0], y = eyeB[1], z = eyeB[2];
    const mk = (kind: Arm['kind'], base: V3, stow: V3, dep: V3, bend: V3, stowNormal: V3) => {
      const seg = (r: number) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 10), this.metal);
      const joint = () => new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 8), this.dark);
      const s1 = seg(0.017), s2 = seg(0.014), j1 = joint(), j2 = joint();
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 320; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const scr = new THREE.Group();
      const W = 0.3, H = 0.19;
      const bez = new THREE.Mesh(new THREE.BoxGeometry(W + 0.03, H + 0.03, 0.026), this.dark); bez.position.z = -0.014; scr.add(bez);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); face.position.z = 0.0005; scr.add(face);
      // v4.1: rigid VESA-style bracket on the screen back: plate + stub + clevis; the arm hinges at the clevis (local z -0.12), never through the screen
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.012), this.metal); plate.position.z = -0.033; scr.add(plate);
      const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.016, 0.08, 10), this.metal); stub.rotation.x = Math.PI / 2; stub.position.z = -0.079; scr.add(stub);
      for (const sx of [-1, 1]) { const ck = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.04, 0.04), this.dark); ck.position.set(sx * 0.024, 0, -0.12); scr.add(ck); }
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.06, 8), this.metal); pin.rotation.z = Math.PI / 2; pin.position.z = -0.12; scr.add(pin);
      for (const sx of [-1, 1]) { const h = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.06, 0.02), this.metal); h.position.set(sx * (W / 2 + 0.024), 0, -0.01); scr.add(h); }
      const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.05, 12), this.dark); mount.position.copy(b2t(base)); grp.add(mount);
      const sh = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), this.metal); sh.position.copy(b2t(base)); grp.add(sh);
      grp.add(s1, s2, j1, j2, scr);
      const D = b2t(dep), S = b2t(stow);
      const look = (pos: THREE.Vector3, tgt: THREE.Vector3) => { const m = new THREE.Matrix4().lookAt(tgt, pos, new THREE.Vector3(0, 1, 0)); return new THREE.Quaternion().setFromRotationMatrix(m); };
      const qd = look(D, eye); const sn = b2t(stowNormal).sub(b2t([0, 0, 0])); const qs = look(S, S.clone().add(sn));
      arms.push({ base: b2t(base), stow: S, dep: D, bend: b2t(bend), qs, qd, seg1: s1, seg2: s2, j1, j2, scr, kind, cv, tex });
    };
    // left (systems), right (scanner), overhead (nav/attitude)
    mk('sys', [x - 0.36, y - 0.18, z - 0.55], [x - 0.36, y - 0.02, z - 0.42], [x - 0.5, y + 0.5, z - 0.15], [-0.12, 0.05, 0.0], [-1, 0, 0]);
    mk('scan', [x + 0.36, y - 0.18, z - 0.55], [x + 0.36, y - 0.02, z - 0.42], [x + 0.5, y + 0.5, z - 0.15], [0.12, 0.05, 0.0], [1, 0, 0]);
    mk('nav', [x, y + 0.1, z + 0.745], [x, y + 0.18, z + 0.62], [x, y + 0.56, z + 0.36], [0, -0.05, 0.12], [0, 0, -1]);
    const rig: Rig = { seat: label, eye, arms, t: 0, target: 0, grp }; this.rigs.push(rig); this.pose(rig); return rig;
  }
  set(seatLabel: string | null) { for (const r of this.rigs) { const tg = r.seat === seatLabel ? 1 : 0; if (tg !== r.target) { r.target = tg; this.onMove(tg === 1); } } }
  private pose(r: Rig) {
    const e = r.t * r.t * (3 - 2 * r.t);
    for (const a of r.arms) {
      const p = a.stow.clone().lerp(a.dep, e); const q = a.qs.clone().slerp(a.qd, Math.min(1, e * 1.2));
      a.scr.position.copy(p); a.scr.quaternion.copy(q);
      const back = new THREE.Vector3(0, 0, -0.12).applyQuaternion(q).add(p);                 // wrist = bracket clevis behind the screen
      // elbow in screen space: behind the screen plane and past the screen edge on the base's side, so neither segment crosses the panel
      const qi = q.clone().invert(); const bl = a.base.clone().sub(p).applyQuaternion(qi);
      const sy = bl.y >= 0 ? 1 : -1; const top = a.kind === 'nav'; /* v4.1: overhead arm: elbow straight above the clevis (stays under the stowed drop MFDs, clears the screen top edge) */ const el = top ? new THREE.Vector3(0, 0.22, -0.12) : new THREE.Vector3(THREE.MathUtils.clamp(bl.x * 0.4, -0.12, 0.12), sy * Math.max(0.24, Math.abs(bl.y) * 0.45), -0.3);
      const elbow = el.applyQuaternion(q).add(p);
      this.segment(a.seg1, a.base, elbow); this.segment(a.seg2, elbow, back); a.j1.position.copy(elbow); a.j2.position.copy(back);
    }
    r.grp.visible = true;
  }
  private segment(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
    const d = b.clone().sub(a); const L = Math.max(0.01, d.length()); m.position.copy(a).addScaledVector(d, 0.5); m.scale.set(1, L, 1);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  }
  update(dt: number, data: ShipData, inCockpit: boolean) {
    for (const r of this.rigs) {
      r.grp.visible = inCockpit; if (!inCockpit) continue;
      const prev = r.t; r.t = r.target > r.t ? Math.min(1, r.t + dt * 1.1) : Math.max(0, r.t - dt * 1.3);
      if (r.t !== prev) this.pose(r);
    }
    this.drawT -= dt; if (this.drawT > 0 || !inCockpit) return; this.drawT = 0.12;
    for (const r of this.rigs) if (r.t > 0.05) for (const a of r.arms) this.draw(a, data, r.t);
  }
  private draw(a: Arm, d: ShipData, open: number) {
    const g = a.cv.getContext('2d')!; const W = 512, H = 320; const t = d.t;
    const P = '#ffb347', A = '#ffd9a0', D = '#7a5a33', R = '#ff5a3c', G = '#7dffb2';
    g.fillStyle = '#07090b'; g.fillRect(0, 0, W, H); g.strokeStyle = D; g.lineWidth = 2; g.strokeRect(6, 6, W - 12, H - 12);
    g.textBaseline = 'top'; g.fillStyle = P; g.font = C(30);
    const title = a.kind === 'sys' ? 'SİSTEMLER' : a.kind === 'scan' ? 'TARAYICI' : 'SEYİR'; g.fillText(title, 18, 14);
    g.font = F(15); g.fillStyle = D; g.textAlign = 'right'; g.fillText(open < 0.98 ? 'AÇILIYOR…' : (d.moodLabel || d.mood || '').toUpperCase(), W - 18, 22); g.textAlign = 'left';
    const bar = (y: number, label: string, v: number, txt: string, col = P) => {
      g.font = F(16); g.fillStyle = D; g.fillText(label, 18, y); g.textAlign = 'right'; g.fillStyle = A; g.fillText(txt, W - 18, y); g.textAlign = 'left';
      g.fillStyle = '#1a1410'; g.fillRect(18, y + 22, W - 36, 10); g.fillStyle = col; g.fillRect(18, y + 22, (W - 36) * Math.max(0, Math.min(1, v)), 10);
    };
    if (a.kind === 'sys') {
      const pw = d.powerOutput > 0 ? d.powerDraw / d.powerOutput : 0.5; const sk = d.skarnitMax > 0 ? d.skarnit / d.skarnitMax : 0.6;
      bar(62, 'GÜÇ ÇEKİŞİ', pw, `${Math.round(d.powerDraw)} / ${Math.round(d.powerOutput)} kW`, pw > 0.9 ? R : P);
      bar(108, 'SKARNİT', sk, `${Math.round(d.skarnit)} / ${Math.round(d.skarnitMax)}`);
      bar(154, 'ZIRH', Math.min(1, (d.armor || 0) / 100), `${Math.round(d.armor || 0)}`);
      bar(200, 'KALKAN', Math.min(1, (d.shield || 0) / 100), `${Math.round(d.shield || 0)}`, '#8fd0ff');
      const open_ = Object.values(d.doors).filter((x) => x.open > 0.5).length;
      g.font = F(15); g.fillStyle = A; g.fillText(`KAPI AÇIK ${open_}   KÜTLE ${Math.round(d.mass)} / ${Math.round(d.maxMass)} t   O₂ ${(98.4 + Math.sin(t * 0.2) * 0.3).toFixed(1)}%`, 18, 250);
      g.fillStyle = (d.warnings?.length ? R : G); g.fillText(d.warnings?.length ? `⚠ ${d.warnings[0]}` : 'TÜM SİSTEMLER NOMİNAL', 18, 278);
    } else if (a.kind === 'scan') {
      const cx = W / 2, cy = 178, rr = 120; g.strokeStyle = D; g.lineWidth = 1.5;
      for (const k of [1, 2, 3]) { g.beginPath(); g.arc(cx, cy, (rr * k) / 3, 0, Math.PI * 2); g.stroke(); }
      g.beginPath(); g.moveTo(cx - rr, cy); g.lineTo(cx + rr, cy); g.moveTo(cx, cy - rr); g.lineTo(cx, cy + rr); g.stroke();
      const sw = (t * 1.3) % (Math.PI * 2); const gr = g.createConicGradient ? g.createConicGradient(sw - 0.6, cx, cy) : null;
      if (gr) { gr.addColorStop(0, 'rgba(255,179,71,0)'); gr.addColorStop(0.09, 'rgba(255,179,71,0.35)'); gr.addColorStop(0.1, 'rgba(255,179,71,0)'); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, rr, 0, Math.PI * 2); g.fill(); }
      const blips: [number, number, string][] = [[0.6, 0.5, 'KYA-3'], [2.2, 0.8, 'ENKAZ'], [3.9, 0.35, 'KYA-7'], [5.1, 0.7, '?']];
      for (const [ang, dist, lab] of blips) { const bx = cx + Math.cos(ang) * rr * dist, by = cy + Math.sin(ang) * rr * dist; const age = (sw - ang + Math.PI * 4) % (Math.PI * 2); const al = Math.max(0.25, 1 - age / 5);
        g.fillStyle = `rgba(255,217,160,${al})`; g.beginPath(); g.arc(bx, by, 4, 0, Math.PI * 2); g.fill(); g.font = F(12); g.fillText(lab, bx + 7, by - 6); }
      g.fillStyle = G; g.beginPath(); g.moveTo(cx, cy - 8); g.lineTo(cx + 6, cy + 6); g.lineTo(cx - 6, cy + 6); g.closePath(); g.fill();
      g.font = F(14); g.fillStyle = D; g.fillText('MENZİL 2,4 km', 18, 60); g.fillText(`TEMAS ${blips.length}`, 18, 80);
    } else {
      const cx = W / 2, cy = 175; const roll = Math.sin(t * 0.13) * 0.05, pitch = Math.sin(t * 0.09) * 12;
      g.save(); g.beginPath(); g.rect(60, 60, W - 120, 220); g.clip(); g.translate(cx, cy); g.rotate(roll);
      g.strokeStyle = P; g.lineWidth = 2; g.font = F(13); g.fillStyle = P;
      for (let k = -4; k <= 4; k++) { const y = k * 28 + pitch; const w = k === 0 ? 180 : 70; g.beginPath(); g.moveTo(-w, y); g.lineTo(w, y); g.stroke(); if (k) g.fillText(`${-k * 10}`, w + 6, y - 7); }
      g.restore(); g.strokeStyle = A; g.lineWidth = 3; g.beginPath(); g.moveTo(cx - 40, cy); g.lineTo(cx - 12, cy); g.lineTo(cx, cy + 10); g.lineTo(cx + 12, cy); g.lineTo(cx + 40, cy); g.stroke();
      g.font = F(15); g.fillStyle = A; g.fillText(`HIZ ${d.mood === 'launch' ? (40 + Math.sin(t) * 3).toFixed(0) : '0'} m/s`, 18, 60); g.fillText(`İTKİ ${Math.round(d.thrust || 0)} kN`, 18, 82);
      g.textAlign = 'right'; g.fillText(`RTA ${(118 + Math.sin(t * 0.05) * 2).toFixed(1)}°`, W - 18, 60); g.fillText('PARK · DEMİR', W - 18, 82); g.textAlign = 'left';
    }
    a.tex.needsUpdate = true;
  }
  get state() { return this.rigs.map((r) => ({ seat: r.seat, t: Math.round(r.t * 100) / 100 })); }
}
