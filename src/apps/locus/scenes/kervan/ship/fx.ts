/*
 * Efektler: buhar fışkırması (yumuşak sprite parçacıklar), havadaki toz, sahte hacimsel ışık konileri, borularda akan
 * enerji/sıvı (çalışma anında tüp + kayan desen), dönen fanlar, yanıp sönen ikaz lambaları, holografik projeksiyon.
 */
import * as THREE from 'three';
import type { AnchorDef } from './types';
import { b2t } from './types';

const softTex = (() => { let t: THREE.Texture | null = null; return () => {
  if (t) return t; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); t = new THREE.CanvasTexture(c); return t; }; })();

/** steam: GPU-free CPU particles (few hundred max) rendered as one Points cloud with soft sprites */
export class Steam {
  pts: THREE.Points; private n = 260; private p: Float32Array; private v: Float32Array; private life: Float32Array; private size: Float32Array; private alpha: Float32Array; private i = 0;
  vents: { pos: THREE.Vector3; dir: THREE.Vector3; room: string; next: number; burst: number; rate: number }[] = [];
  onBurst: ((room: string, pos: THREE.Vector3) => void) | null = null;
  constructor(anchors: AnchorDef[]) {
    const g = new THREE.BufferGeometry(); this.p = new Float32Array(this.n * 3); this.v = new Float32Array(this.n * 3); this.life = new Float32Array(this.n); this.size = new Float32Array(this.n); this.alpha = new Float32Array(this.n);
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1)); g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: softTex() }, uScale: { value: 600 }, uCol: { value: new THREE.Color(0.75, 0.76, 0.78) } },
      vertexShader: `attribute float aSize; attribute float aAlpha; varying float vA; uniform float uScale; void main(){ vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = aSize * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 uCol; varying float vA; void main(){ float a = texture2D(map, gl_PointCoord).a * vA; if (a < 0.004) discard; gl_FragColor = vec4(uCol * a, a); }` });
    m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
    this.pts = new THREE.Points(g, m); this.pts.frustumCulled = false; this.pts.renderOrder = 8;
    for (const a of anchors) if (a.kind === 'steam') this.vents.push({ pos: b2t(a.p), dir: b2t(a.d).normalize(), room: a.room, next: 2 + Math.random() * 8, burst: 0, rate: Number(a.rate ?? 1) });
  }
  update(dt: number, vis: Set<string>) {
    for (const v of this.vents) {
      if (!vis.has(v.room)) continue;
      v.next -= dt; if (v.next <= 0) { v.burst = 0.6 + Math.random() * 1.2; v.next = (7 + Math.random() * 14) / v.rate; this.onBurst?.(v.room, v.pos); }
      if (v.burst > 0) { v.burst -= dt; const k = Math.ceil(dt * 70); for (let j = 0; j < k; j++) this.emit(v.pos, v.dir, v.burst); }
    }
    const P = this.p, V = this.v;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt; const t = this.life[i];
      V[i * 3] *= 1 - dt * 1.6; V[i * 3 + 1] = V[i * 3 + 1] * (1 - dt * 1.6) + dt * 0.35; V[i * 3 + 2] *= 1 - dt * 1.6;
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
      this.size[i] += dt * 0.5; this.alpha[i] = Math.min(1, t * 1.2) * 0.13;
    }
    const g = this.pts.geometry; (g.attributes.position as THREE.BufferAttribute).needsUpdate = true; (g.attributes.aSize as THREE.BufferAttribute).needsUpdate = true; (g.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
  }
  private emit(p: THREE.Vector3, d: THREE.Vector3, strength: number) {
    const i = this.i = (this.i + 1) % this.n; const sp = 2.2 + Math.random() * 1.4 * Math.min(1, strength);
    this.p[i * 3] = p.x; this.p[i * 3 + 1] = p.y; this.p[i * 3 + 2] = p.z;
    this.v[i * 3] = d.x * sp + (Math.random() - 0.5) * 0.5; this.v[i * 3 + 1] = d.y * sp + (Math.random() - 0.5) * 0.5; this.v[i * 3 + 2] = d.z * sp + (Math.random() - 0.5) * 0.5;
    this.life[i] = 1.1 + Math.random() * 0.8; this.size[i] = 0.05 + Math.random() * 0.05;
  }
}

/** floating dust motes, wrapped around the camera */
export class Dust {
  pts: THREE.Points; private n = 420; private base: Float32Array; private R = 3.2;
  constructor() {
    const g = new THREE.BufferGeometry(); this.base = new Float32Array(this.n * 3); const ph = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) { this.base[i * 3] = Math.random() * this.R * 2; this.base[i * 3 + 1] = Math.random() * this.R * 2; this.base[i * 3 + 2] = Math.random() * this.R * 2; ph[i] = Math.random() * 6.28; }
    g.setAttribute('position', new THREE.BufferAttribute(this.base, 3)); g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { map: { value: softTex() }, uT: { value: 0 }, uCam: { value: new THREE.Vector3() }, uR: { value: this.R }, uI: { value: 1 } },
      vertexShader: `attribute float aPh; uniform float uT; uniform vec3 uCam; uniform float uR; varying float vA;
        void main(){ vec3 p = position + vec3(sin(uT*0.11+aPh)*0.3, uT*0.012 + sin(uT*0.07+aPh*2.0)*0.2, cos(uT*0.09+aPh)*0.3);
          vec3 c = uCam - uR; p = c + mod(p - c, 2.0*uR); vec4 mv = modelViewMatrix * vec4(p,1.0); float d = length(p - uCam);
          vA = smoothstep(uR, uR*0.5, d) * smoothstep(0.15, 0.5, d) * (0.5 + 0.5*sin(uT*0.8+aPh*3.0)); gl_PointSize = 9.0 / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; uniform float uI; varying float vA; void main(){ float a = texture2D(map, gl_PointCoord).a * vA * 0.32 * uI; gl_FragColor = vec4(vec3(1.0,0.92,0.8)*a, a); }` });
    this.pts = new THREE.Points(g, m); this.pts.frustumCulled = false; this.pts.renderOrder = 9;
  }
  update(t: number, cam: THREE.Vector3, light: number) { const u = (this.pts.material as THREE.ShaderMaterial).uniforms; u.uT.value = t; u.uCam.value.copy(cam); u.uI.value = light; }
}

/** fake volumetric cone under a lamp: additive, fades at grazing angles and near the tip */
export function makeCone(a: AnchorDef, color: THREE.Color) {
  const len = Number(a.len ?? 1.6), r0 = Number(a.r0 ?? 0.06), r1 = Number(a.r1 ?? 0.55);
  const g = new THREE.CylinderGeometry(r0, r1, len, 32, 1, true); g.translate(0, -len / 2, 0);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uCol: { value: color }, uI: { value: Number(a.i ?? 0.06) }, uLen: { value: len }, uLvl: { value: 1 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying float vH; varying float vD; uniform float uLen; void main(){ vH = -position.y / uLen; vec4 mv = modelViewMatrix * vec4(position,1.0); vD = length(mv.xyz); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uCol; uniform float uI; uniform float uLvl; varying vec3 vN; varying vec3 vV; varying float vH; varying float vD; void main(){ float f = pow(abs(dot(normalize(vN), normalize(vV))), 2.0); float a = f * (1.0 - vH) * smoothstep(0.0, 0.08, vH) * uI * uLvl; a *= smoothstep(0.6, 3.0, vD); a = min(a, 0.3); gl_FragColor = vec4(uCol * a, a); }` });
  const mesh = new THREE.Mesh(g, m); mesh.position.copy(b2t(a.p)); const d = b2t(a.d).normalize();
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d); mesh.renderOrder = 7; mesh.userData.room = a.room;
  return mesh;
}

/** energy / fluid flowing in a glass-windowed pipe: tube along points with scrolling bands */
export function makeFlow(a: AnchorDef) {
  const pts = (a.pts as number[][]).map((p) => b2t(p)); const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.01);
  const len = curve.getLength(); const g = new THREE.TubeGeometry(curve, Math.max(8, Math.round(len * 24)), Number(a.r ?? 0.02), 10, false);
  const col = new THREE.Color().fromArray((a.color as number[]) ?? [1, 0.45, 0.1]);
  const m = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uCol: { value: col }, uLen: { value: len }, uSpd: { value: Number(a.speed ?? 0.6) }, uLvl: { value: 1 } }, toneMapped: true,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float uT; uniform vec3 uCol; uniform float uLen; uniform float uSpd; uniform float uLvl; varying vec2 vUv;
      void main(){ float x = vUv.x * uLen * 6.0 - uT * uSpd * 6.0; float b = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(x), 6.0) + 0.25 * sin(x * 3.7 + 1.3) * sin(x*0.37);
        float rim = 0.6 + 0.4 * sin(vUv.y * 6.2831); gl_FragColor = vec4(uCol * b * rim * 2.2 * uLvl, 1.0); }` });
  const mesh = new THREE.Mesh(g, m); mesh.userData.room = a.room; return mesh;
}

/** holographic projection (living table / cockpit): rotating wire ship + rings, additive */
export function makeHolo(a: AnchorDef) {
  const grp = new THREE.Group(); grp.position.copy(b2t(a.p)); grp.userData.room = a.room;
  const col = new THREE.Color(0.12, 0.42, 0.62);  // v4: dimmer cyan, bloom no longer turns it into a white floating pane
  const mat = new THREE.MeshBasicMaterial({ color: col, wireframe: true, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false });
  const body = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.42, 3, 2, 6), mat); hull.position.y = 0.14; body.add(hull);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 6, 1), mat); nose.rotation.x = -Math.PI / 2; nose.position.set(0, 0.14, -0.29); body.add(nose);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.002, 4, 64), mat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.02; body.add(ring);
  const ring2 = ring.clone(); ring2.scale.setScalar(0.7); ring2.position.y = 0.05; body.add(ring2);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.24, 0.3, 24, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 0.15; beam.visible = false; /* v4: the faint cone read as a floating glass pane */ grp.add(body); grp.userData.spin = body; grp.renderOrder = 9;
  return grp;
}
