/*
 * Demir Kervan (T1 Outrider) — gerçek ölçekli, prosedürel PBR modeli. Uzay tırı: kabin + ikiz Anvilheart motor nasel'i + takılı dorseler (canlı gemi kaydından).
 * Birim: metre. Burun -z yönünde, dorseler +z'de. Ölçüler Docked & Loaded hologramıyla aynı oran dilinde.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { stencilTex, type PBR } from './tex';

export interface KervanOpts { trailers: { label: string; model: string; red: boolean }[] }
export interface Kervan {
  group: THREE.Group; cab: THREE.Group; colliders: THREE.Box3[]; ramp: THREE.Group; radar: THREE.Object3D;
  engineGlow: THREE.MeshBasicMaterial[]; flames: THREE.Mesh[]; intake: THREE.MeshBasicMaterial[]; coreVent: THREE.MeshBasicMaterial; doorGlow: THREE.MeshBasicMaterial;
  beacons: THREE.Sprite[]; clearance: THREE.MeshBasicMaterial; anchors: { ramp: THREE.Vector3; engine: THREE.Vector3; nose: THREE.Vector3; rear: THREE.Vector3 };
  lights: { engL: THREE.PointLight; engR: THREE.PointLight; door: THREE.PointLight }; length: number;
}
const glow = (hex: string, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), toneMapped: false });

export function buildKervan(hull: PBR, o: KervanOpts, glowT: THREE.Texture): Kervan {
  const group = new THREE.Group(), cab = new THREE.Group(); group.add(cab); group.name = 'kervan';
  const rep = (t: THREE.Texture, s: number) => { const c = t.clone(); c.repeat.set(s, s); c.needsUpdate = true; return c; };
  const pm = (color: string, metal: number, s = 0.2, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: 1, map: rep(hull.map, s), roughnessMap: rep(hull.roughnessMap, s), normalMap: rep(hull.normalMap, s), normalScale: new THREE.Vector2(0.7, 0.7), ...extra });
  const paint = pm('#4a535d', 0.6), accent = pm('#9a4824', 0.4), trailerPaint = pm('#80868d', 0.55, 0.12);
  const dark = new THREE.MeshStandardMaterial({ color: '#191c20', metalness: 0.85, roughness: 0.5, roughnessMap: rep(hull.roughnessMap, 0.4), normalMap: rep(hull.normalMap, 0.4), normalScale: new THREE.Vector2(0.4, 0.4) });
  const chrome = new THREE.MeshStandardMaterial({ color: '#cfd3d8', metalness: 1, roughness: 0.16 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#081014', metalness: 0.1, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, emissive: '#0b3a48', emissiveIntensity: 0.7, envMapIntensity: 1.6 });
  const colliders: THREE.Box3[] = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = cab, shadow = true) => { const me = new THREE.Mesh(g, m); me.position.set(x, y, z); me.castShadow = shadow; me.receiveShadow = true; parent.add(me); return me; };
  const B = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const RB = (w: number, h: number, d: number, r = 0.12) => new RoundedBoxGeometry(w, h, d, 2, r);

  // --- kabin gövdesi: yan profil çekilip genişliğe uzatılır, pahlı kenarlar ---
  const prof = new THREE.Shape(); const P: [number, number][] = [[8.5, 1.7], [-8.6, 1.7], [-10.6, 2.3], [-11.2, 3.3], [-10.9, 3.9], [-9.0, 4.7], [-6.6, 6.0], [6.8, 6.0], [8.5, 5.2]];
  P.forEach(([x, y], i) => (i ? prof.lineTo(x, y) : prof.moveTo(x, y)));
  const body = new THREE.ExtrudeGeometry(prof, { depth: 6, bevelEnabled: true, bevelThickness: 0.2, bevelSize: 0.18, bevelSegments: 3, curveSegments: 4 });
  body.rotateY(-Math.PI / 2); body.translate(3, 0, 0); body.computeVertexNormals();
  add(body, paint);
  // ön cam + çerçeve
  const ws = add(B(5.4, 0.08, 2.75), glass, 0, 5.47, -7.86); ws.rotation.x = -Math.atan2(1.3, 2.4);
  const wf = add(B(0.22, 0.14, 2.8), dark, 0, 5.5, -7.84); wf.rotation.x = ws.rotation.x;
  for (const s of [-1, 1]) { add(B(0.06, 0.9, 1.6), glass, s * 3.24, 4.75, -7.0); add(B(0.1, 1.04, 0.14), dark, s * 3.26, 4.75, -6.15, cab, false); }
  // burun: pulluk tampon, ızgara, farlar
  add(RB(6.9, 0.9, 1.4, 0.15), dark, 0, 2.15, -10.7);
  const hz = new THREE.MeshStandardMaterial({ map: stencilStripe(), metalness: 0.3, roughness: 0.6 }); add(B(6.6, 0.32, 0.06), hz, 0, 2.2, -11.43, cab, false);
  const grille = mergeGeometries(Array.from({ length: 6 }, (_, i) => B(4.2, 0.07, 0.3).translate(0, 2.75 + i * 0.13, 0)));
  const gr = add(grille, chrome, 0, 0, -11.05); gr.rotation.x = 0.0; add(B(4.4, 0.95, 0.2), dark, 0, 3.08, -10.95);
  const head = glow('#fff6e8', 6);
  for (const s of [-1, 1]) { add(B(1.0, 0.26, 0.12), head, s * 2.45, 3.45, -11.08, cab, false); add(B(1.2, 0.42, 0.2), dark, s * 2.45, 3.45, -11.0); }
  // tavan: amber gabari lambaları (tır kimliği), sensör rafı, radar, antenler
  const clearance = glow('#ffb347', 4); for (let i = -2; i <= 2; i++) add(B(0.42, 0.14, 0.22), clearance, i * 1.05, 6.18, -6.45, cab, false);
  add(RB(3.4, 0.45, 4.6, 0.1), dark, 0, 6.35, -0.5); add(B(3.0, 0.12, 4.2), chrome, 0, 6.62, -0.5);
  const radar = new THREE.Group(); radar.position.set(0.6, 6.7, 0.8); cab.add(radar);
  add(new THREE.CylinderGeometry(0.12, 0.16, 0.7, 12), chrome, 0, 0.35, 0, radar);
  const dish = add(new THREE.SphereGeometry(0.9, 24, 12, 0, Math.PI * 2, 0, 0.9), paint, 0, 0.95, 0.15, radar); dish.rotation.x = -1.2; dish.material = new THREE.MeshStandardMaterial({ color: '#9aa2aa', metalness: 0.9, roughness: 0.3, side: THREE.DoubleSide });
  const beacons: THREE.Sprite[] = []; const bmat = new THREE.SpriteMaterial({ map: glowT, color: new THREE.Color('#ff3b30').multiplyScalar(3), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  for (const [x, h, z] of [[-1.2, 2.2, 1.2], [-1.5, 1.5, -1.8]] as const) { add(new THREE.CylinderGeometry(0.03, 0.05, h, 6), chrome, x, 6.55 + h / 2, z, cab, false); const b = new THREE.Sprite(bmat); b.scale.setScalar(0.9); b.position.set(x, 6.6 + h, z); cab.add(b); beacons.push(b); }
  // yan zırh eteği + pas turuncusu kimlik bandı
  for (const s of [-1, 1]) {
    for (const [a, b] of [[-8.5, -2.9], [-0.1, 6.7]]) { add(RB(0.28, 1.25, b - a, 0.08), accent, s * 3.28, 2.55, (a + b) / 2); add(B(0.06, 0.12, b - a), chrome, s * 3.43, 3.2, (a + b) / 2, cab, false); }
    for (const zz of [-7.6, -5.4, -3.6, 0.8, 3.0, 5.2]) add(B(0.1, 0.9, 0.06), dark, s * 3.44, 2.5, zz, cab, false);
    const dec = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.04), new THREE.MeshStandardMaterial({ map: nameTex(), transparent: true, metalness: 0.2, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    dec.position.set(s * 3.21, 5.35, 1.0); dec.rotation.y = s * Math.PI / 2; cab.add(dec);
  }
  // alt omurga + mavi alt ışık
  add(RB(4.6, 0.6, 15.5, 0.1), dark, 0, 1.45, -1.2); const under = glow('#2fc9ff', 1.1); add(B(4.0, 0.05, 14.5), under, 0, 1.14, -1.2, cab, false);
  // iniş ayakları (hidrolik)
  for (const [x, z] of [[-2.3, -7.2], [2.3, -7.2], [-2.3, 5.4], [2.3, 5.4]]) {
    add(new THREE.CylinderGeometry(0.28, 0.3, 0.9, 14), dark, x, 1.0, z); add(new THREE.CylinderGeometry(0.15, 0.15, 0.9, 12), chrome, x, 0.5, z);
    add(RB(1.3, 0.24, 1.5, 0.06), dark, x, 0.12, z); add(B(0.14, 0.7, 0.14), accent, x + (x > 0 ? 0.3 : -0.3), 0.85, z + 0.35);
  }
  // biniş kapısı + rampa (sağ yan)
  const doorGlow = glow('#ffcf8a', 1.6); add(B(0.05, 2.5, 2.1), doorGlow, 3.2, 3.2, -1.5, cab, false); add(B(0.2, 2.8, 0.2), dark, 3.32, 3.25, -2.65); add(B(0.2, 2.8, 0.2), dark, 3.32, 3.25, -0.35); add(B(0.2, 0.2, 2.5), dark, 3.32, 4.6, -1.5);
  const ramp = new THREE.Group(); ramp.position.set(3.28, 1.85, -1.5); cab.add(ramp);
  const rampM = new THREE.MeshStandardMaterial({ color: '#23272c', metalness: 0.55, roughness: 0.82, normalMap: dark.normalMap, normalScale: new THREE.Vector2(0.5, 0.5) }); add(RB(3.6, 0.16, 2.2, 0.05), rampM, 1.8, 0, 0, ramp); const rs = new THREE.MeshStandardMaterial({ map: stencilStripe(), metalness: 0.3, roughness: 0.6 });
  for (const s of [-1, 1]) { add(B(3.6, 0.06, 0.12), glow('#ffb347', 1.8), 1.8, 0.1, s * 1.04, ramp, false); add(B(3.4, 0.05, 0.05), chrome, 1.75, 0.95, s * 1.0, ramp); for (let i = 0; i < 3; i++) add(B(0.05, 0.9, 0.05), chrome, 0.4 + i * 1.4, 0.5, s * 1.0, ramp); }
  add(B(0.4, 0.02, 2.1), rs, 3.45, 0.09, 0, ramp, false);
  ramp.rotation.z = -Math.asin(1.8 / 3.6);
  const lDoor = new THREE.PointLight('#ffc27a', 3, 7, 2); lDoor.position.set(4.8, 4.4, -1.5); cab.add(lDoor);
  // motor nasel'leri: Anvilheart Twin
  const lathe = new THREE.LatheGeometry([[0.0, 0], [0.8, 0.15], [1.18, 0.8], [1.34, 2.2], [1.34, 6.6], [1.22, 7.8], [1.05, 8.5], [1.18, 9.3], [1.0, 9.38], [0.82, 8.7]].map(([r, y]) => new THREE.Vector2(r, y)), 40);
  lathe.rotateX(Math.PI / 2);
  const engineGlow: THREE.MeshBasicMaterial[] = [], intake: THREE.MeshBasicMaterial[] = [], flames: THREE.Mesh[] = [];
  const flameAlpha = flameTex();
  const pl: THREE.PointLight[] = [];
  for (const s of [-1, 1]) {
    const n = new THREE.Group(); n.position.set(s * 4.95, 3.7, -1.6); cab.add(n);
    add(lathe, paint, 0, 0, 0, n);
    for (const z of [1.2, 4.2, 6.9]) { const t = add(new THREE.TorusGeometry(1.37, 0.09, 8, 40), dark, 0, 0, z, n); t.castShadow = false; }
    const fins = mergeGeometries(Array.from({ length: 8 }, (_, i) => { const g = B(0.08, 0.5, 2.6); g.translate(0, 1.5, 0); g.rotateZ((i / 8) * Math.PI * 2 + Math.PI / 8); return g; })); add(fins, dark, 0, 0, 5.4, n);
    const im = glow('#4fe3ff', 2.5); intake.push(im); const ir = add(new THREE.TorusGeometry(0.62, 0.07, 8, 32), im, 0, 0, 0.42, n, false); ir.rotation.y = 0;
    add(new THREE.CircleGeometry(0.62, 32), dark, 0, 0, 0.44, n, false).rotation.y = Math.PI;
    const em = glow('#ff9a3c', 5); engineGlow.push(em); const disk = add(new THREE.CircleGeometry(0.84, 32), em, 0, 0, 8.72, n, false); disk.rotation.y = 0;
    const ring = add(new THREE.TorusGeometry(0.95, 0.05, 8, 40), em, 0, 0, 9.3, n, false); ring.castShadow = false;
    const fm = new THREE.MeshBasicMaterial({ color: new THREE.Color('#7fd8ff').multiplyScalar(2), alphaMap: flameAlpha, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const fl = add(new THREE.CylinderGeometry(0.25, 0.82, 4, 24, 1, true).rotateX(Math.PI / 2).translate(0, 0, 2), fm, 0, 0, 9.0, n, false); fl.castShadow = false; flames.push(fl);
    const gs = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: new THREE.Color('#ff8a3c').multiplyScalar(1.5), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); gs.scale.setScalar(4.2); gs.position.set(0, 0, 9.6); n.add(gs);
    add(RB(1.4, 0.9, 4.6, 0.1), paint, -s * 1.3, 0, 4.4, n);
    const L = new THREE.PointLight('#ff8a3c', 40, 16, 2); L.position.set(s * 4.95, 3.0, 9.8); cab.add(L); pl.push(L);
  }
  // çekirdek havalandırması (sol arka) — Emberhold ışıması
  const coreVent = glow('#ff6a1a', 3); add(B(0.05, 1.3, 2.6), coreVent, -3.22, 3.95, -4.5, cab, false);
  const vg = mergeGeometries(Array.from({ length: 7 }, (_, i) => B(0.14, 0.08, 2.7).translate(0, 3.4 + i * 0.18, 0))); add(vg, dark, -3.3, 0, -4.5);
  // arka: stop lambaları + bağlantı (hitch)
  const red = glow('#ff2a2a', 3.5); for (const s of [-1, 1]) add(B(0.1, 2.2, 0.3), red, s * 2.9, 3.6, 8.72, cab, false);
  add(RB(1.6, 0.8, 1.6, 0.1), dark, 0, 2.2, 9.2); add(new THREE.CylinderGeometry(0.32, 0.32, 1.2, 16).rotateX(Math.PI / 2), chrome, 0, 2.2, 10.2);
  colliders.push(new THREE.Box3(new THREE.Vector3(-3.6, 0, -11.6), new THREE.Vector3(3.6, 7, 9.0)), new THREE.Box3(new THREE.Vector3(-6.5, 0, -2), new THREE.Vector3(-3.6, 6, 8.2)), new THREE.Box3(new THREE.Vector3(3.6, 0, -2), new THREE.Vector3(6.5, 6, 8.2)), new THREE.Box3(new THREE.Vector3(3.4, 0, -2.8), new THREE.Vector3(6.6, 2, -0.2)));

  // dorseler
  let z = 10.8; const tlen = 26;
  for (const t of o.trailers.slice(0, 2)) {
    const tg = new THREE.Group(); tg.position.z = z; group.add(tg);
    add(RB(6.4, 4.8, tlen, 0.2), trailerPaint, 0, 4.1, tlen / 2, tg);
    const ribs = mergeGeometries(Array.from({ length: 13 }, (_, i) => [-1, 1].map((s) => B(0.22, 4.7, 0.34).translate(s * 3.24, 4.1, 0.9 + i * ((tlen - 1.8) / 12)))).flat()); add(ribs, dark, 0, 0, 0, tg);
    add(B(6.2, 0.3, tlen - 0.4), dark, 0, 6.62, tlen / 2, tg); add(RB(6.0, 0.5, tlen - 1, 0.08), dark, 0, 1.45, tlen / 2, tg);
    for (const s of [-1, 1]) { add(B(0.05, 0.1, tlen - 1), glow('#ffb347', 2.5), s * 3.25, 1.75, tlen / 2, tg, false); const d = new THREE.Mesh(new THREE.PlaneGeometry(12, 3), new THREE.MeshStandardMaterial({ map: trailerTex(t.label, t.model, t.red), transparent: true, metalness: 0.2, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); d.position.set(s * 3.37, 4.3, tlen / 2); d.rotation.y = s * Math.PI / 2; tg.add(d); }
    for (const s of [-1, 1]) { add(B(3.0, 4.4, 0.12), trailerPaint, s * 1.55, 4.1, tlen + 0.02, tg); add(B(0.08, 3.6, 0.1), chrome, s * 0.4, 4.1, tlen + 0.12, tg); }
    for (const [x, zz] of [[-2.2, 3], [2.2, 3], [-2.2, tlen - 3], [2.2, tlen - 3]]) { add(new THREE.CylinderGeometry(0.22, 0.24, 1.2, 12), dark, x, 0.9, zz, tg); add(RB(1.0, 0.2, 1.2, 0.05), dark, x, 0.1, zz, tg); }
    add(new THREE.CylinderGeometry(0.3, 0.3, 1.4, 16).rotateX(Math.PI / 2), chrome, 0, 2.2, -0.5, tg);
    colliders.push(new THREE.Box3(new THREE.Vector3(-3.5, 0, z - 1), new THREE.Vector3(3.5, 7, z + tlen + 0.4)));
    z += tlen + 2;
  }
  return { group, cab, colliders, ramp, radar, engineGlow, flames, intake, coreVent, doorGlow, beacons, clearance, length: z, lights: { engL: pl[0], engR: pl[1], door: lDoor },
    anchors: { ramp: new THREE.Vector3(6.4, 1.5, -1.5), engine: new THREE.Vector3(-5.6, 2.0, 10.6), nose: new THREE.Vector3(0, 3, -12), rear: new THREE.Vector3(0, 3, 10) } };
}

function nameTex() { return stencilTex([{ t: 'DEMİR KERVAN', px: 112, col: '#e9e4d8', y: 96 }, { t: 'T1 · OUTRIDER · GNISTBORN ANVILHEART TWIN', px: 30, col: '#e2a13b', y: 196, w: 600 }], 1400, 260, 9); }
function trailerTex(a: string, b: string, red: boolean) { return stencilTex([{ t: a.toUpperCase(), px: 120, col: red ? '#d8283c' : '#e9e4d8', y: 110 }, { t: b.toUpperCase(), px: 48, col: '#1a1c20', y: 214, w: 700 }], 1600, 300, 13); }
function stencilStripe() { const c = document.createElement('canvas'); c.width = 256; c.height = 32; const g = c.getContext('2d')!; g.fillStyle = '#151619'; g.fillRect(0, 0, 256, 32); g.fillStyle = '#e0ac18'; for (let x = -32; x < 300; x += 32) { g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 16, 32); g.lineTo(x + 48, 0); g.lineTo(x + 32, 0); g.fill(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.set(6, 1); return t; }
function flameTex() { const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d')!; const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#000'); gr.addColorStop(0.55, '#3a3a3a'); gr.addColorStop(0.9, '#b0b0b0'); gr.addColorStop(1, '#808080'); g.fillStyle = gr; g.fillRect(0, 0, 64, 256); return new THREE.CanvasTexture(c); }
