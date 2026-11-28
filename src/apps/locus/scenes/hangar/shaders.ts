/* Lab3D özel shader malzemeleri: uzay kubbesi, gezegen + atmosfer, kuvvet alanı, ışık hüzmesi, toz zerreleri, hologram.
 * Tüm pow/normalize çağrıları güvenli: GLSL'de pow(negatif, y) tanımsızdır (NVIDIA'da NaN) ve normalize(0) NaN üretir.
 * Bu NaN pikseller UnrealBloomPass mip bulanıklığında siyah blok olarak yayılır. */
import * as THREE from 'three';

const SAFE = `
vec3 safeN(vec3 v){ return v * inversesqrt(max(dot(v, v), 1e-8)); }
float safePow(float x, float y){ return pow(max(x, 0.0), y); }
`;
const NOISE = `
float h31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(h31(i), h31(i+vec3(1,0,0)), f.x), mix(h31(i+vec3(0,1,0)), h31(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i+vec3(0,0,1)), h31(i+vec3(1,0,1)), f.x), mix(h31(i+vec3(0,1,1)), h31(i+vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }`;

export function skyMat() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { uTime: { value: 0 } },
    vertexShader: `${SAFE} varying vec3 vD; void main(){ vD = safeN(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: `${SAFE}${NOISE} uniform float uTime; varying vec3 vD;
    float stars(vec3 d, float sc, float th){ vec3 p = d * sc; vec3 c = floor(p); float h = h31(c); if (h < th) return 0.0;
      vec3 o = vec3(h31(c+1.7), h31(c+3.1), h31(c+5.3)) * 0.6 + 0.2; float r = length(fract(p) - o); float tw = 0.75 + 0.25 * sin(uTime * (1.0 + h * 3.0) + h * 40.0);
      return smoothstep(0.09, 0.0, r) * (h - th) / max(1.0 - th, 1e-4) * tw; }
    void main(){ vec3 d = safeN(vD);
      float nd = dot(d, safeN(vec3(0.3, 0.8, -0.5))) * 3.2; float band = exp(-nd * nd);
      float n = fbm(d * 2.4 + vec3(0.0, 0.0, uTime * 0.004)), m = fbm(d * 5.0 - 7.0);
      vec3 neb = mix(vec3(0.10, 0.02, 0.16), vec3(0.02, 0.16, 0.22), smoothstep(0.35, 0.7, m)) * smoothstep(0.42, 0.8, n) * (0.5 + band * 1.4);
      neb += vec3(0.30, 0.08, 0.18) * safePow(smoothstep(0.55, 0.9, n * m * 1.7), 2.0) * band;
      vec3 col = vec3(0.004, 0.006, 0.012) + neb * 0.9 + vec3(0.05, 0.05, 0.07) * band * fbm(d * 30.0);
      float s = stars(d, 180.0, 0.965) * 1.4 + stars(d, 420.0, 0.95) * 0.7 + stars(d, 60.0, 0.992) * 3.5;
      vec3 sc = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.85, 0.7), h31(floor(d * 180.0)));
      gl_FragColor = vec4(clamp(col + sc * s, 0.0, 16.0), 1.0); }`,
  });
}

export function planetMat(sun: THREE.Vector3) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSun: { value: sun.clone().normalize() } },
    vertexShader: `${SAFE} varying vec3 vO; varying vec3 vN; varying vec3 vV; void main(){ vO = position; vN = safeN(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position,1.0); vV = safeN(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${SAFE}${NOISE} uniform float uTime; uniform vec3 uSun; varying vec3 vO; varying vec3 vN; varying vec3 vV;
    void main(){ vec3 p = safeN(vO); float c = fbm(p * 2.6 + 3.0) + 0.25 * fbm(p * 9.0);
      float land = smoothstep(0.52, 0.56, c); float lat = abs(p.y);
      vec3 ocean = mix(vec3(0.01, 0.06, 0.09), vec3(0.02, 0.14, 0.17), fbm(p * 6.0));
      vec3 ground = mix(vec3(0.26, 0.17, 0.09), vec3(0.42, 0.34, 0.22), fbm(p * 12.0)); ground = mix(ground, vec3(0.75, 0.78, 0.8), smoothstep(0.78, 0.9, lat));
      vec3 base = mix(ocean, ground, land);
      vec3 q = p; float a = uTime * 0.012; q.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * q.xz;
      float cl = smoothstep(0.5, 0.78, fbm(q * 4.0 + vec3(0.0, uTime * 0.01, 0.0)));
      float l = dot(safeN(vN), uSun), day = smoothstep(-0.12, 0.25, l);
      vec3 col = mix(base, vec3(0.62), cl * 0.75) * (0.03 + 0.75 * max(l, 0.0));
      float city = land * (1.0 - cl) * smoothstep(0.62, 0.7, fbm(p * 40.0)) * (1.0 - day);
      col += vec3(1.0, 0.55, 0.2) * city * 1.6;
      float rim = safePow(1.0 - max(dot(safeN(vN), safeN(vV)), 0.0), 3.0);
      col += vec3(0.3, 0.6, 1.0) * rim * smoothstep(-0.3, 0.5, l) * 1.2;
      col = mix(col, col * vec3(1.1, 0.7, 0.5), smoothstep(0.25, -0.05, l) * day * 2.0 * (1.0 - day));
      gl_FragColor = vec4(clamp(col, 0.0, 16.0), 1.0); }`,
  });
}
export function atmoMat(sun: THREE.Vector3) {
  return new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide, uniforms: { uSun: { value: sun.clone().normalize() } },
    vertexShader: `${SAFE} varying vec3 vN; varying vec3 vV; void main(){ vN = safeN(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position,1.0); vV = safeN(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${SAFE} uniform vec3 uSun; varying vec3 vN; varying vec3 vV; void main(){ float f = safePow(1.0 - abs(dot(safeN(vN), safeN(vV))), 1.5); float k = safePow(max(0.0, 1.0 - f), 6.0) * 0.0 + smoothstep(0.0, 1.0, f) * (1.0 - smoothstep(0.82, 1.0, f));
      float l = smoothstep(-0.4, 0.6, dot(-safeN(vN), uSun)); gl_FragColor = vec4(clamp(vec3(0.25, 0.55, 1.0) * k * l * 1.4, 0.0, 16.0), 1.0); }`,
  });
}

/** Hangar ağzındaki kuvvet alanı: altıgen ağ, akan dalga, kenar ışıması. */
export function fieldMat() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uCol: { value: new THREE.Color('#3fd8ff') }, uI: { value: 1 }, uAspect: { value: 2.6 } },
    vertexShader: `${SAFE} varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vN = safeN(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position,1.0); vV = safeN(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${SAFE} uniform float uTime; uniform vec3 uCol; uniform float uI; uniform float uAspect; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
    float hex(vec2 p){ p.x *= 1.1547; p.y += mod(floor(p.x), 2.0) * 0.5; p = abs(fract(p) - 0.5); return abs(max(p.x * 1.5 + p.y, p.y * 2.0) - 1.0); }
    void main(){ vec2 p = vec2(vUv.x * uAspect, vUv.y) * 14.0; float h = smoothstep(0.08, 0.0, hex(p));
      float wave = sin(vUv.y * 18.0 - uTime * 1.6 + sin(vUv.x * 9.0 + uTime) * 0.8) * 0.5 + 0.5; wave = safePow(wave, 8.0);
      float ripple = safePow(0.5 + 0.5 * sin(length(vUv - vec2(0.5 + 0.3 * sin(uTime * 0.3), 0.5)) * 40.0 - uTime * 3.0), 12.0);
      vec2 e = min(vUv, 1.0 - vUv); float edge = smoothstep(0.06, 0.0, min(e.x * uAspect, e.y));
      float fres = safePow(1.0 - abs(dot(safeN(vN), safeN(vV))), 2.0);
      float a = (h * (0.05 + wave * 0.25 + ripple * 0.2) + wave * 0.025 + edge * 0.5 + fres * 0.08) * uI;
      gl_FragColor = vec4(clamp(uCol * a, 0.0, 16.0), 1.0); }`,
  });
}

/** Tavan projektörlerinden inen hacimsel görünümlü hüzme (koni). */
export function shaftMat(col: THREE.ColorRepresentation) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uCol: { value: new THREE.Color(col) }, uI: { value: 1 } },
    vertexShader: `${SAFE} varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vW; void main(){ vUv = uv; vN = safeN(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vV = safeN(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${SAFE}${NOISE} uniform float uTime; uniform vec3 uCol; uniform float uI; varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vW;
    void main(){ float f = safePow(abs(dot(safeN(vN), safeN(vV))), 2.2); float along = safePow(vUv.y, 1.6); float n = 0.65 + 0.35 * fbm(vW * 0.35 + vec3(0.0, -uTime * 0.25, uTime * 0.1));
      float near = smoothstep(3.0, 14.0, distance(cameraPosition, vW));
      gl_FragColor = vec4(clamp(uCol * f * along * n * near * 0.11 * uI, 0.0, 16.0), 1.0); }`,
  });
}

/** Havada asılı toz zerreleri: yavaş sürüklenme, ışıkta parlama. */
export function dustMat() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uCol: { value: new THREE.Color('#bfe6ff') }, uScale: { value: 34 }, uI: { value: 1 } },
    vertexShader: `attribute float aR; uniform float uTime; uniform float uScale; varying float vA; void main(){ vec3 p = position;
      p.x += sin(uTime * 0.11 + aR * 31.0) * 1.4; p.y += sin(uTime * 0.07 + aR * 17.0) * 1.1 + mod(uTime * 0.05 * (0.4 + aR), 6.0) - 3.0; p.z += cos(uTime * 0.09 + aR * 23.0) * 1.4;
      vec4 mv = modelViewMatrix * vec4(p, 1.0); float z = max(-mv.z, 1e-4); gl_PointSize = max(1.0, (0.6 + aR * 1.2) * uScale / z); vA = (0.35 + 0.65 * fract(aR * 7.3)) * smoothstep(45.0, 4.0, z) * smoothstep(1.0, 3.5, z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uCol; uniform float uI; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(clamp(uCol * a * vA * 0.9 * uI, 0.0, 16.0), 1.0); }`,
  });
}

/** Hologram (fresnel + tarama çizgisi), ShipHolo ile aynı dil. */
export function holoMat(col: THREE.ColorRepresentation) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: true, blending: THREE.AdditiveBlending, side: THREE.FrontSide, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uCol: { value: new THREE.Color(col) }, uI: { value: 1 } },
    vertexShader: `${SAFE} varying vec3 vN; varying vec3 vV; varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vN = safeN(mat3(modelMatrix) * normal); vV = safeN(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${SAFE} uniform float uTime; uniform vec3 uCol; uniform float uI; varying vec3 vN; varying vec3 vV; varying vec3 vW;
    void main(){ float f = safePow(1.0 - abs(dot(safeN(vN), safeN(vV))), 2.0); float scan = 0.6 + 0.4 * sin(vW.y * 60.0 - uTime * 6.0); float sweep = smoothstep(0.96, 1.0, fract(vW.y * 0.6 - uTime * 0.35));
      float fl = 0.92 + 0.08 * sin(uTime * 37.0); gl_FragColor = vec4(clamp(uCol * (0.02 + f * 0.8 * scan + sweep * 0.35) * fl * uI, 0.0, 16.0), 1.0); }`,
  });
}

/** Bloom öncesi NaN/Inf temizliği + HDR tavan (half-float taşmasını önler). */
export const Sanitize = {
  uniforms: { tDiffuse: { value: null }, uMax: { value: 32 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uMax; varying vec2 vUv;
  bool bad(float x){ return x != x || abs(x) > 1e20; }
  void main(){ vec4 c = texture2D(tDiffuse, vUv);
    if (bad(c.r) || bad(c.g) || bad(c.b) || bad(c.a)) c = vec4(0.0, 0.0, 0.0, 1.0);
    gl_FragColor = vec4(clamp(c.rgb, 0.0, uMax), 1.0); }`,
};
