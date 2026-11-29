/*
 * Katmanlı PBR: ortak doku kütüphanesi (KTX2) × renk tonu + pişmiş kenar maskesiyle boya aşınması (çıplak çelik görünür)
 * + boşluk/akıntı kiri + oda başına 4 kanallı ışık haritası (R kabin lambaları, G şerit/neon, B ekranlar, A odaya özel).
 * Her oda kendi malzeme kopyalarını kullanır → mod/titreme oda oda değişebilir. Tek bir program önbellek anahtarı.
 */
import * as THREE from 'three';
import type { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import type { Manifest, MatDef } from './types';

export interface RoomU { lm: { value: THREE.Texture | null }; mask: { value: THREE.Texture | null }; lmScale: { value: THREE.Vector4 }; G: { value: THREE.Vector3 }[]; floorY: { value: number }; lmask: { value: Float32Array }; sun: { value: number } }
export const newRoomU = (): RoomU => ({ lm: { value: null }, mask: { value: null }, lmScale: { value: new THREE.Vector4(1, 1, 1, 1) }, G: [0, 1, 2, 3].map(() => ({ value: new THREE.Vector3() })), floorY: { value: 0 }, lmask: { value: new Float32Array(14) }, sun: { value: 0 } });

const VERT_PARS = `attribute vec4 color; varying vec4 vKvC; varying vec3 vKvW;`;
const VERT_MAIN = `vKvC = color; vKvW = (modelMatrix * vec4(transformed, 1.0)).xyz;`;
const FRAG_PARS = `
uniform sampler2D uNoise, uBare; uniform vec3 uTint; uniform float uWear, uGrime, uFloorY, uDirDiff, uVar; uniform float kvLM[14]; uniform float kvSun;
varying vec4 vKvC; varying vec3 vKvW;
#ifdef KV_LM
uniform sampler2D lmMask; uniform vec4 lmScale; uniform vec3 lmG0, lmG1, lmG2, lmG3;
#endif
float kvWear = 0.0; float kvGrime = 0.0; float kvAO = 1.0;`;
const FRAG_LAYER = `
#include <map_fragment>
{
  // v3: no per-pixel noise (it read as grain). Only per-object tone variation + soft, low-frequency grime near the floor and in vertical runs.
  diffuseColor.rgb *= 1.0 + (vKvC.r - 0.5) * uVar;
  float streak = texture2D(uNoise, vec2((vKvW.x + vKvW.z) * 0.35, vKvW.y * 0.04)).b;
  float low = 1.0 - smoothstep(0.0, 0.4, vKvW.y - uFloorY);
  float g = low * 0.55 + smoothstep(0.55, 0.95, streak) * 0.35;
  kvGrime = clamp(g, 0.0, 1.0) * uGrime * vKvC.b * 1.4;
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.55, 0.5, 0.44), clamp(kvGrime, 0.0, 1.0) * 0.6);
}`;
const FRAG_RM = `
#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor + kvGrime * 0.2, 0.04, 1.0);`;
const FRAG_MM = `
#include <metalnessmap_fragment>
metalnessFactor = metalnessFactor * (1.0 - kvGrime * 0.3);`;

export class MatLib {
  tex = new Map<string, Promise<THREE.Texture>>(); loaded = new Map<string, THREE.Texture>();
  noise!: THREE.Texture; decals!: THREE.Texture; aniso = 8;
  shared = { uNoise: { value: null as THREE.Texture | null }, uBare: { value: null as THREE.Texture | null }, uDirDiff: { value: 0.12 } };
  private cache = new Map<string, THREE.Material>(); envMap: THREE.Texture | null = null;
  constructor(private base: string, private ktx: KTX2Loader, private man: Manifest) {}
  load(url: string, srgb: boolean): Promise<THREE.Texture> {
    let p = this.tex.get(url);
    if (!p) {
      p = (url.endsWith('.ktx2') ? this.ktx.loadAsync(this.base + url) : new THREE.TextureLoader().loadAsync(this.base + url)).then((t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = this.aniso; t.flipY = false; t.needsUpdate = true;
        this.loaded.set(url, t); return t;
      });
      this.tex.set(url, p);
    }
    return p;
  }
  /** load the whole library (small: ~15 sets) */
  async preload(onP?: (f: number) => void) {
    const jobs: Promise<unknown>[] = []; let done = 0;
    const add = (p: Promise<unknown>) => jobs.push(p.then(() => onP?.(++done / jobs.length)));
    for (const k of Object.keys(this.man.tex)) { const s = this.man.tex[k]; add(this.load(s.c, true)); add(this.load(s.n, false)); add(this.load(s.orm, false)); }
    add(this.load('tex/decals.ktx2', true)); add(this.load('tex/noise.png', false));
    await Promise.all(jobs);
    this.noise = this.loaded.get('tex/noise.png')!; this.noise.generateMipmaps = true;
    this.decals = this.loaded.get('tex/decals.ktx2')!; this.decals.wrapS = this.decals.wrapT = THREE.ClampToEdgeWrapping;
    this.shared.uNoise.value = this.noise; this.shared.uBare.value = this.loaded.get(this.man.tex.steelworn.c)!;
  }
  /** lightmapped static material for a room */
  get(name: string, room: string, ru: RoomU | null): THREE.Material {
    const key = name + '@' + room + (ru ? '' : '#dyn');
    let m = this.cache.get(key); if (m) return m;
    const d: MatDef = this.man.mats[name] ?? this.man.mats.panel_grey;
    if (name === 'decal') m = this.decalMat(ru);
    else m = this.std(name, d, ru);
    m.name = name; this.cache.set(key, m); return m;
  }
  private decalMat(ru: RoomU | null) {
    const m = new THREE.MeshStandardMaterial({ map: this.decals, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.75, metalness: 0 });
    m.envMapIntensity = 0.5; this.patch(m, { tex: 'decal', tint: [1, 1, 1], rough: 0.8, metal: 0, ts: 1, wear: 0, grime: 0.25, metalmap: false }, ru, true); return m;
  }
  private std(name: string, d: MatDef, ru: RoomU | null) {
    const s = this.man.tex[d.tex]; const L = (u: string) => this.loaded.get(u) ?? null;
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(d.tint[0], d.tint[1], d.tint[2]), map: L(s.c), normalMap: L(s.n), roughnessMap: L(s.orm), roughness: d.rough, metalness: d.metal });
    if (d.metalmap) m.metalnessMap = L(s.orm);
    m.normalScale.set(1, -1);
    if (d.alpha === 'test') { m.alphaTest = 0.5; m.side = THREE.DoubleSide; }
    if (name.startsWith('chrome')) m.envMapIntensity = 1.2;
    this.patch(m, d, ru, false); return m;
  }
  private patch(m: THREE.MeshStandardMaterial, d: MatDef, ru: RoomU | null, decal: boolean) {
    const sh = this.shared; const lm = !!ru && !!ru.lm.value;
    if (ru) { m.lightMap = ru.lm.value; m.lightMapIntensity = 1; }
    const tint = { value: new THREE.Vector3(...d.tint) };
    m.onBeforeCompile = (p) => {
      p.uniforms.uNoise = sh.uNoise; p.uniforms.uBare = sh.uBare; p.uniforms.uDirDiff = sh.uDirDiff; p.uniforms.uTint = tint;
      p.uniforms.uWear = { value: decal ? 0 : d.wear }; p.uniforms.uGrime = { value: d.grime }; p.uniforms.uVar = { value: decal ? 0.0 : 0.14 };
      p.uniforms.uFloorY = ru ? ru.floorY : { value: -100 }; p.uniforms.kvLM = ru ? ru.lmask : { value: new Float32Array(14).fill(1) }; p.uniforms.kvSun = ru ? ru.sun : { value: 1 };
      if (ru) { p.uniforms.lightMap = ru.lm; p.uniforms.lmMask = ru.mask; p.uniforms.lmScale = ru.lmScale; ru.G.forEach((g, i) => (p.uniforms['lmG' + i] = g)); }
      p.vertexShader = VERT_PARS + '\n' + p.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n' + VERT_MAIN);
      let f = (lm ? '#define KV_LM\n' : '') + FRAG_PARS + '\n' + p.fragmentShader;
      f = f.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getSpotLightInfo( spotLight, geometryPosition, directLight );', 'getSpotLightInfo( spotLight, geometryPosition, directLight ); directLight.color *= kvLM[ i ];').replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= kvSun;'));
      f = f.replace('#include <map_fragment>', FRAG_LAYER).replace('#include <roughnessmap_fragment>', FRAG_RM).replace('#include <metalnessmap_fragment>', FRAG_MM);
      if (lm) {
        const chunk = THREE.ShaderChunk.lights_fragment_maps
          .replace('vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );', 'vec4 lmq = texture2D( lightMap, vLightMapUv ); lmq = lmq * lmq * lmScale;')
          .replace('vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;', 'vec3 lightMapIrradiance = lmq.x * lmG0 + lmq.y * lmG1 + lmq.z * lmG2 + lmq.w * lmG3;')
          .replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '')
          .replace('radiance += iblRadiance;', 'radiance += iblRadiance * mix(0.25, 1.0, kvAO) * clamp(dot(lmq.xyz, vec3(1.0)) * 1.5 + lmq.w + 0.15, 0.0, 1.0);');
        f = f.replace('#include <lights_fragment_maps>', chunk).replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= uDirDiff;');
      }
      p.fragmentShader = f;
    };
    m.customProgramCacheKey = () => 'kv4' + (lm ? 'L' : 'D') + (decal ? 'd' : '');
  }
  dispose() { this.loaded.forEach((t) => t.dispose()); this.cache.forEach((m) => m.dispose()); }
}
