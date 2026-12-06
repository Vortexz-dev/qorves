/*
 * Uzay fonu: prosedürel yıldız alanı + galaksi bandı + soluk bulutsu (tek kubbe shader'ı), gaz devi + halkası, güneş diski
 * ve örneklenmiş asteroit kuşağı. Sahnede ışık yok: asteroitler güneşi kendi shader yamasıyla alır (kokpitin pişmiş ışığına karışmaz).
 */
import * as THREE from 'three';

const NOISE = `
float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a * n3(p); p = p * 2.03 + 0.17; a *= 0.5; } return s; }
`;

export function makeSky(sun: THREE.Vector3) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false,
    uniforms: { uSun: { value: sun.clone() }, uGain: { value: 1 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `varying vec3 vDir; uniform vec3 uSun; uniform float uGain; ${NOISE}
    float stars(vec3 d, float sc, float th){ vec3 q = d * sc; vec3 c = floor(q); float h = h3(c); if (h < th) return 0.0;
      vec3 pt = c + 0.5 + (vec3(h3(c + 3.1), h3(c + 7.7), h3(c + 1.3)) - 0.5) * 0.7; float r = length(q - pt);
      return smoothstep(0.42, 0.0, r) * pow((h - th) / (1.0 - th), 1.5); }
    void main(){
      vec3 d = normalize(vDir);
      vec3 nb = normalize(vec3(0.35, 0.82, 0.45)); float b = dot(d, nb);
      float band = exp(-b * b * 14.0);
      float mw = band * (0.35 + 0.9 * fbm(d * 5.0)) * (1.0 - 0.75 * smoothstep(0.45, 0.75, fbm(d * 11.0 + 4.0)) * band);
      vec3 col = vec3(0.006, 0.007, 0.011);
      col += mw * vec3(0.07, 0.066, 0.075);
      float neb = fbm(d * 2.2 + vec3(2.0, 0.0, 5.0)); neb = max(neb - 0.48, 0.0); neb = neb * neb * 6.0;
      float neb2 = fbm(d * 3.1 + vec3(9.0, 1.0, 2.0)); neb2 = max(neb2 - 0.52, 0.0); neb2 = neb2 * neb2 * 6.0;
      col += neb * vec3(0.11, 0.035, 0.03) + neb2 * vec3(0.02, 0.06, 0.07);
      float s = stars(d, 180.0, 0.985) * 1.6 + stars(d, 420.0, 0.975) * (0.6 + 1.6 * band) + stars(d, 900.0, 0.985) * (0.3 + 1.2 * band);
      vec3 sc = mix(vec3(1.0, 0.82, 0.66), vec3(0.72, 0.84, 1.0), h3(floor(d * 420.0) + 9.0));
      col += s * sc * 1.4;
      float sd = max(dot(d, normalize(uSun)), 0.0);
      col += vec3(1.0, 0.93, 0.82) * (pow(sd, 6000.0) * 60.0 + pow(sd, 400.0) * 1.6 + pow(sd, 24.0) * 0.05);
      gl_FragColor = vec4(col * uGain, 1.0);
    }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), mat);
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}

export function makePlanet(sun: THREE.Vector3) {
  const g = new THREE.Group();
  const R = 260;
  const pm = new THREE.ShaderMaterial({
    uniforms: { uSun: { value: sun.clone() } },
    vertexShader: `varying vec3 vN; varying vec3 vO; varying vec3 vW; void main(){ vO = normal; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec3 vN; varying vec3 vO; varying vec3 vW; uniform vec3 uSun; ${NOISE}
    void main(){
      vec3 n = normalize(vN), o = normalize(vO);
      float lat = o.y; float lon = atan(o.z, o.x);
      float turb = fbm(vec3(lon * 2.0, lat * 9.0, 1.0)) * 0.5 + fbm(o * 7.0) * 0.12;
      float bands = sin((lat + turb * 0.18) * 38.0) * 0.5 + 0.5;
      float fine = fbm(vec3(lat * 60.0, lon * 3.0 + turb * 3.0, 4.0));
      vec3 a = vec3(0.52, 0.36, 0.24), b = vec3(0.78, 0.66, 0.5), c = vec3(0.32, 0.2, 0.15);
      vec3 col = mix(a, b, bands); col = mix(col, c, smoothstep(0.55, 0.8, fine) * 0.6);
      float storm = smoothstep(0.08, 0.0, length(vec2(lon - 0.9, (lat + 0.32) * 3.0)) - 0.02);
      col = mix(col, vec3(0.75, 0.42, 0.28), storm * 0.8);
      float ndl = dot(n, normalize(uSun));
      float lit = smoothstep(-0.12, 0.55, ndl);
      vec3 v = normalize(cameraPosition - vW);
      float fr = pow(1.0 - max(dot(n, v), 0.0), 3.0);
      vec3 atm = vec3(0.95, 0.6, 0.38) * fr * smoothstep(-0.25, 0.4, ndl) * 1.2;
      gl_FragColor = vec4(col * lit * 1.15 + atm + col * 0.012, 1.0);
    }`,
  });
  const planet = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64), pm);
  g.add(planet);
  const rg = new THREE.RingGeometry(R * 1.45, R * 2.35, 192, 4);
  const rm = new THREE.ShaderMaterial({
    transparent: true, side: THREE.DoubleSide, depthWrite: false,
    uniforms: { uSun: { value: sun.clone() }, uR: { value: R } },
    vertexShader: `varying vec3 vL; varying vec3 vW; varying vec3 vC; void main(){ vL = position; vC = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec3 vL; varying vec3 vW; varying vec3 vC; uniform vec3 uSun; uniform float uR; ${NOISE}
    void main(){
      float r = length(vL.xy) / uR;
      float t = (r - 1.45) / 0.9;
      float dens = 0.35 + 0.65 * n3(vec3(r * 60.0, 0.0, 0.0)); dens *= smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.9, t);
      dens *= 1.0 - 0.85 * smoothstep(0.015, 0.0, abs(t - 0.62));
      vec3 c = mix(vec3(0.62, 0.55, 0.47), vec3(0.42, 0.36, 0.3), n3(vec3(r * 23.0, 1.0, 0.0)));
      // planet shadow on the ring (cylinder along the sun direction)
      vec3 rel = vW - vC; vec3 s = normalize(uSun);
      float along = dot(rel, s); float perp = length(rel - s * along);
      float sh = (along < 0.0 && perp < uR) ? 0.12 : 1.0;
      gl_FragColor = vec4(c * sh * 0.9, dens * 0.75);
    }`,
  });
  const ring = new THREE.Mesh(rg, rm);
  ring.rotation.x = -Math.PI / 2 + 0.12;
  g.add(ring);
  g.rotation.set(0.32, 0.4, -0.38);
  g.position.copy(new THREE.Vector3(0.62, 0.02, -0.78).normalize().multiplyScalar(1500));
  g.userData.mats = [pm, rm];
  return g;
}

export function rockMaterial(base: THREE.MeshStandardMaterial, sunU: { value: THREE.Vector3 }) {
  const m = base.clone();
  m.envMapIntensity = 0.0;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSunV = sunU;
    sh.fragmentShader = 'uniform vec3 uSunV;\n' + sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { float ndl = max(dot(normal, uSunV), 0.0); reflectedLight.directDiffuse += vec3(1.0, 0.95, 0.88) * 2.6 * ndl * BRDF_Lambert(diffuseColor.rgb);
        float back = max(dot(normal, -uSunV), 0.0); reflectedLight.indirectDiffuse += vec3(0.5, 0.33, 0.24) * 0.06 * back * diffuseColor.rgb; }`);
  };
  return m;
}

export interface RockField { group: THREE.Group; update(dt: number, dz?: number): void; dispose(): void }
export function makeRocks(geos: THREE.BufferGeometry[], mat: THREE.Material, seed = 7): RockField {
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const group = new THREE.Group(); const meshes: THREE.InstancedMesh[] = []; const data: { p: THREE.Vector3; q: THREE.Quaternion; ax: THREE.Vector3; w: number; sc: number }[][] = [];
  const per = 34;
  geos.forEach((g, gi) => {
    const im = new THREE.InstancedMesh(g, mat, per); im.frustumCulled = false; const arr: typeof data[0] = [];
    for (let i = 0; i < per; i++) {
      // band in front / sides of the ship; a few close ones visible through the windshield
      const near = i < 3 && gi < 3;
      const dist = near ? 70 + rnd() * 60 : 160 + rnd() * 900;
      let az = near ? (rnd() - 0.5) * 1.6 : (rnd() - 0.5) * Math.PI * 1.6;
      // gezegen diskinin/halkasının önüne düşmesin (yön ≈ az 0.67 rad)
      if (Math.abs(az - 0.67) < 0.5) az = az < 0.67 ? 0.67 - 0.5 - rnd() * 0.3 : 0.67 + 0.5 + rnd() * 0.3;
      const el = (rnd() - 0.5) * (near ? 0.4 : 0.55) - 0.05;
      const p = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).multiplyScalar(dist);
      p.y += 3;
      const sc = near ? 3 + rnd() * 5 : 2 + Math.pow(rnd(), 3) * 26;
      arr.push({ p, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6)), ax: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), w: (rnd() - 0.5) * 0.08, sc });
    }
    meshes.push(im); data.push(arr); group.add(im);
  });
  const m4 = new THREE.Matrix4(), dq = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(); let travel = 0;
  // v5 flight: dz = metres flown this frame; rocks drift aft (+z) and wrap from behind to far ahead
  const update = (dt: number, dz = 0) => {
    travel += dz;
    meshes.forEach((im, gi) => {
      data[gi].forEach((d, i) => { dq.setFromAxisAngle(d.ax, d.w * dt); d.q.premultiply(dq); S.setScalar(d.sc); P.copy(d.p); if (travel) { P.z = ((((d.p.z + travel + 1150) % 1500) + 1500) % 1500) - 1150; const ry = P.y - 3, r = Math.hypot(P.x, ry), mn = 22 + d.sc * 1.3; if (r < mn) { const k = mn / Math.max(r, 0.01); P.x = P.x * k + (r < 0.01 ? mn : 0); P.y = 3 + ry * k; } } m4.compose(P, d.q, S); im.setMatrixAt(i, m4); });
      im.instanceMatrix.needsUpdate = true;
    });
  };
  update(0);
  return { group, update, dispose: () => meshes.forEach((m) => m.dispose()) };
}
