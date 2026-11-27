/*
 * Hangar Bay 07 — yörünge rıhtımında kemerli endüstriyel hangar. Kabuk, kaburgalar, iskeleler, gezer vinç, iniş pisti,
 * kuvvet alanlı gözlem ağzı, dışarıda derin uzay + dönen gezegen + uzak trafik. Ölçüler metre.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hazardTex, stencilTex, Screen, rng, type PBR } from './tex';
import { skyMat, planetMat, atmoMat, fieldMat, shaftMat } from './shaders';

export const HW = 30, ZF = -52, ZB = 46, SPRING = 16, RISE = 12;
export interface Hangar {
  group: THREE.Group; colliders: THREE.Box3[]; deck: THREE.Mesh; deckMat: THREE.MeshStandardMaterial;
  strips: THREE.InstancedMesh; stripMeta: { phase: number; lane: number }[]; roofStrip: THREE.MeshBasicMaterial; wallStrip: THREE.MeshBasicMaterial;
  crane: { bridge: THREE.Group; trolley: THREE.Group; cable: THREE.Mesh; hook: THREE.Group; lamps: THREE.Sprite[] };
  field: THREE.ShaderMaterial; fieldFrame: THREE.MeshBasicMaterial; shafts: THREE.ShaderMaterial[]; sky: THREE.ShaderMaterial; planet: THREE.Mesh; planetMat: THREE.ShaderMaterial; clouds?: THREE.Mesh;
  traffic: { g: THREE.Group; a: THREE.Sprite; b: THREE.Sprite; v: THREE.Vector3; ph: number; start: THREE.Vector3 }[];
  alarmLamps: THREE.Sprite[]; screens: Screen[]; projector: THREE.Vector3; sun: THREE.Vector3;
  anchors: { cargo: THREE.Vector3; viewport: THREE.Vector3; comms: THREE.Vector3 };
}
const glow = (hex: string, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), toneMapped: false });

export function buildHangar(hull: PBR, deckT: PBR & { alphaMap: THREE.Texture }, glowT: THREE.Texture): Hangar {
  const group = new THREE.Group(), colliders: THREE.Box3[] = [], r = rng(21);
  const rep = (t: THREE.Texture, x: number, y = x) => { const c = t.clone(); c.repeat.set(x, y); c.needsUpdate = true; return c; };
  const pm = (color: string, metal: number, s: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: 1, map: rep(hull.map, s), roughnessMap: rep(hull.roughnessMap, s), normalMap: rep(hull.normalMap, s), normalScale: new THREE.Vector2(0.6, 0.6), ...extra });
  const shellM = pm('#3a4047', 0.55, 0.11), ribM = pm('#262b31', 0.7, 0.3), craneM = pm('#c99418', 0.45, 0.25), crateM = pm('#ffffff', 0.35, 0.35), tankM = pm('#6f777f', 0.7, 0.2);
  const dark = new THREE.MeshStandardMaterial({ color: '#16191d', metalness: 0.8, roughness: 0.55 }), chrome = new THREE.MeshStandardMaterial({ color: '#b9bec4', metalness: 1, roughness: 0.22 });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = group, cast = false) => { const me = new THREE.Mesh(g, m); me.position.set(x, y, z); me.castShadow = cast; me.receiveShadow = true; parent.add(me); return me; };
  const B = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d), RB = (w: number, h: number, d: number, rr = 0.1) => new RoundedBoxGeometry(w, h, d, 2, rr);
  const arch = (path: THREE.Path | THREE.Shape, a: number, b: number, reverse = false) => { const pts: THREE.Vector2[] = []; pts.push(new THREE.Vector2(a, 0), new THREE.Vector2(a, SPRING)); for (let i = 1; i < 40; i++) { const t = (i / 40) * Math.PI; pts.push(new THREE.Vector2(a * Math.cos(t), SPRING + b * Math.sin(t))); } pts.push(new THREE.Vector2(-a, SPRING), new THREE.Vector2(-a, 0)); if (reverse) pts.reverse(); pts.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y))); return pts; };

  // --- kabuk (iç yüzey görünür) ---
  const shellS = new THREE.Shape(); const inner = arch(new THREE.Path(), HW, RISE), outer = arch(new THREE.Path(), HW + 1, RISE + 1, true);
  [...inner, ...outer].forEach((p, i) => (i ? shellS.lineTo(p.x, p.y) : shellS.moveTo(p.x, p.y)));
  const shell = new THREE.ExtrudeGeometry(shellS, { depth: ZB - ZF, bevelEnabled: false, curveSegments: 1 }); shell.translate(0, 0, ZF); add(shell, shellM);
  // kaburgalar (tek çizim çağrısı)
  const ribS = new THREE.Shape(); const ri = arch(new THREE.Path(), HW - 1.3, RISE - 1.3), ro = arch(new THREE.Path(), HW + 0.05, RISE + 0.05, true); [...ri, ...ro].forEach((p, i) => (i ? ribS.lineTo(p.x, p.y) : ribS.moveTo(p.x, p.y)));
  const ribG: THREE.BufferGeometry[] = []; for (let z = ZF + 4; z < ZB; z += 10) ribG.push(new THREE.ExtrudeGeometry(ribS, { depth: 1.1, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 1, curveSegments: 1 }).translate(0, 0, z));
  add(mergeGeometries(ribG.map((g) => g.toNonIndexed())), ribM);
  // tavan ışık bantları + duvar dibi ışık şeridi
  const roofStrip = glow('#cfe6ff', 3), wallStrip = glow('#3fd8ff', 2);
  for (const s of [-1, 1]) { const t = Math.PI / 2 - s * 0.26, x = HW * Math.cos(t), y = SPRING + RISE * Math.sin(t) - 0.25; const m = add(B(0.7, 0.12, ZB - ZF - 6), roofStrip, x, y, (ZF + ZB) / 2); m.rotation.z = -s * 0.1; }
  for (const s of [-1, 1]) { add(B(0.1, 0.12, ZB - ZF - 4), wallStrip, s * (HW - 0.05), 0.35, (ZF + ZB) / 2); add(B(0.1, 0.08, ZB - ZF - 4), wallStrip, s * (HW - 2.65), 7.72, (ZF + ZB) / 2); }
  // duvar panelleri: girintili koyu levhalar, kablo kanalları
  const wp: THREE.BufferGeometry[] = [], cond: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) for (let z = ZF + 9; z < ZB - 2; z += 10) { wp.push(B(0.3, 5.2, 7.4).translate(s * (HW - 0.15), 3.6, z)); cond.push(new THREE.CylinderGeometry(0.16, 0.16, 9.4, 8).rotateX(Math.PI / 2).translate(s * (HW - 0.4), 1.1, z), new THREE.CylinderGeometry(0.1, 0.1, 9.4, 8).rotateX(Math.PI / 2).translate(s * (HW - 0.4), 1.5, z)); }
  add(mergeGeometries(wp), pm('#2c3238', 0.6, 0.2)); add(mergeGeometries(cond.map((g) => g.toNonIndexed())), dark);

  // --- güverte (yansımalı) ---
  const deckMat = new THREE.MeshStandardMaterial({ color: '#a7adb5', metalness: 0.55, roughness: 1, map: rep(deckT.map, HW * 2 / 8, (ZB - ZF) / 8), roughnessMap: rep(deckT.roughnessMap, HW * 2 / 8, (ZB - ZF) / 8), normalMap: rep(deckT.normalMap, HW * 2 / 8, (ZB - ZF) / 8), normalScale: new THREE.Vector2(0.8, 0.8) });
  deckMat.userData.alpha = rep(deckT.alphaMap, HW * 2 / 8, (ZB - ZF) / 8);
  const deck = add(new THREE.PlaneGeometry(HW * 2, ZB - ZF), deckMat, 0, 0.012, (ZF + ZB) / 2); deck.rotation.x = -Math.PI / 2;
  // iniş pisti işaretleri
  const padY = 0.03, pad = new THREE.Group(); pad.position.set(0, padY, 0); group.add(pad);
  const ringM = new THREE.MeshStandardMaterial({ color: '#d9a21b', metalness: 0.2, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -1 });
  for (const [a, b] of [[15.4, 15.8], [13.2, 13.4]]) { const m = add(new THREE.RingGeometry(a, b, 96), ringM, 0, 0, 0, pad); m.rotation.x = -Math.PI / 2; }
  const dashes = mergeGeometries(Array.from({ length: 48 }, (_, i) => { const g = B(1.1, 0.01, 0.4); g.translate(14.6, 0, 0); g.rotateY((i / 48) * Math.PI * 2); return g; })); add(dashes, ringM, 0, 0, 0, pad);
  const pnum = new THREE.Mesh(new THREE.PlaneGeometry(12, 3), new THREE.MeshStandardMaterial({ map: stencilTex([{ t: 'BAY 07', px: 190, col: '#d9a21b', y: 128 }], 1024, 256, 4), transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
  pnum.rotation.x = -Math.PI / 2; pnum.rotation.z = Math.PI / 2; pnum.position.set(11.8, 0.035, 0); group.add(pnum);
  const thr = new THREE.Mesh(new THREE.PlaneGeometry(48, 1.2), new THREE.MeshStandardMaterial({ map: (() => { const t = hazardTex(); t.wrapS = THREE.RepeatWrapping; t.repeat.set(12, 1); return t; })(), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
  thr.rotation.x = -Math.PI / 2; thr.position.set(0, 0.035, ZF + 3.2); group.add(thr);
  const warn = new THREE.Mesh(new THREE.PlaneGeometry(22, 1.6), new THREE.MeshStandardMaterial({ map: stencilTex([{ t: 'KUVVET ALANI · ÇİZGİYİ GEÇMEYİN', px: 72, col: '#e9e4d8', y: 128 }], 1536, 256, 8), transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
  warn.rotation.x = -Math.PI / 2; warn.position.set(0, 0.036, ZF + 5.2); group.add(warn);
  // yönlendirme ışıkları (anında renklenen örnekler)
  const lanes: [number, number][] = []; for (let z = -14; z > ZF + 4; z -= 2.2) for (const x of [-8.5, 8.5]) lanes.push([x, z]);
  const perim = 36; for (let i = 0; i < perim; i++) { const a = (i / perim) * Math.PI * 2; lanes.push([Math.cos(a) * 16.6, Math.sin(a) * 16.6]); }
  const strips = new THREE.InstancedMesh(B(0.5, 0.06, 0.9), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), lanes.length);
  const stripMeta: { phase: number; lane: number }[] = []; const mtx = new THREE.Matrix4(), q = new THREE.Quaternion();
  lanes.forEach(([x, z], i) => { const perimI = i - (lanes.length - perim); const a = perimI >= 0 ? (perimI / perim) * Math.PI * 2 : 0; q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a); mtx.compose(new THREE.Vector3(x, 0.04, z), q, new THREE.Vector3(1, 1, 1)); strips.setMatrixAt(i, mtx); strips.setColorAt(i, new THREE.Color(0, 0, 0)); stripMeta.push({ phase: perimI >= 0 ? perimI / perim : (-z - 14) / 40, lane: perimI >= 0 ? 1 : 0 }); });
  group.add(strips);

  // --- iskeleler (iki yan, y=8) ---
  const cw: THREE.BufferGeometry[] = [], posts: THREE.BufferGeometry[] = [], rails: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const x = s * (HW - 1.4); cw.push(B(2.6, 0.2, ZB - ZF - 4).translate(x, 8, (ZF + ZB) / 2));
    for (let z = ZF + 3; z < ZB - 2; z += 2.5) posts.push(B(0.07, 1.1, 0.07).translate(x - s * 1.25, 8.6, z));
    for (const y of [8.6, 9.12]) rails.push(new THREE.CylinderGeometry(0.04, 0.04, ZB - ZF - 4, 6).rotateX(Math.PI / 2).translate(x - s * 1.25, y, (ZF + ZB) / 2));
    for (let z = ZF + 4.5; z < ZB; z += 10) cw.push(B(0.25, 3.2, 0.25).rotateZ(s * 0.7).translate(s * (HW - 1.0), 6.6, z));
  }
  add(mergeGeometries(cw), dark, 0, 0, 0, group, true); add(mergeGeometries(posts), chrome); add(mergeGeometries(rails.map((g) => g.toNonIndexed())), chrome);
  // iskele altı lambalar + duvar alarm lambaları
  const alarmLamps: THREE.Sprite[] = [], am = new THREE.SpriteMaterial({ map: glowT, color: new THREE.Color('#ff2020').multiplyScalar(3), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0 });
  for (const s of [-1, 1]) for (let z = ZF + 9; z < ZB; z += 20) { add(RB(0.5, 0.5, 0.5, 0.1), dark, s * (HW - 0.3), 11.5, z); const sp = new THREE.Sprite(am); sp.scale.setScalar(3); sp.position.set(s * (HW - 0.7), 11.5, z); group.add(sp); alarmLamps.push(sp); }

  // --- gezer vinç ---
  const CX = 25.8; for (const s of [-1, 1]) add(B(1.0, 0.8, ZB - ZF - 4), ribM, s * CX, 18, (ZF + ZB) / 2);
  const bridge = new THREE.Group(); bridge.position.set(0, 18.9, 0); group.add(bridge);
  add(B(CX * 2, 1.4, 1.8), craneM, 0, 0, 0, bridge, true); add(B(CX * 2, 0.3, 2.6), dark, 0, -0.8, 0, bridge, true);
  for (const s of [-1, 1]) add(RB(1.6, 1.6, 3.4, 0.1), craneM, s * CX, -0.2, 0, bridge, true);
  const lamps: THREE.Sprite[] = []; const lm = new THREE.SpriteMaterial({ map: glowT, color: new THREE.Color('#ffae2a').multiplyScalar(3), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  for (const s of [-1, 1]) { const l = new THREE.Sprite(lm); l.scale.setScalar(1.6); l.position.set(s * CX, 1.0, 0); bridge.add(l); lamps.push(l); }
  const trolley = new THREE.Group(); trolley.position.set(0, -1.3, 0); bridge.add(trolley); add(RB(3, 1.2, 3.2, 0.1), craneM, 0, 0, 0, trolley, true); add(B(1.4, 0.5, 1.4), dark, 0, -0.8, 0, trolley, true);
  const cable = add(new THREE.CylinderGeometry(0.05, 0.05, 1, 6).translate(0, -0.5, 0), chrome, 0, -1.0, 0, trolley, true);
  const hook = new THREE.Group(); trolley.add(hook); add(RB(1.2, 1.0, 1.2, 0.1), craneM, 0, 0, 0, hook, true);
  const cont = add(RB(6, 2.6, 2.6, 0.12), pm('#3e6f86', 0.5, 0.25), 0, -2.4, 0, hook, true); cont.rotation.y = 0.2;
  add(B(6.05, 0.3, 2.65), new THREE.MeshStandardMaterial({ map: (() => { const t = hazardTex(3); t.repeat.set(4, 1); return t; })(), roughness: 0.6 }), 0, -1.0, 0, hook).rotation.y = 0.2;

  // --- gözlem ağzı: ön duvar + kuvvet alanı ---
  const OW = 24, OY0 = 1.5, OY1 = 20.5;
  const fw = new THREE.Shape(); arch(fw, HW, RISE); const hole = new THREE.Path(); hole.moveTo(-OW, OY0); hole.lineTo(OW, OY0); hole.lineTo(OW, OY1 - 2); hole.quadraticCurveTo(OW, OY1, OW - 2, OY1); hole.lineTo(-OW + 2, OY1); hole.quadraticCurveTo(-OW, OY1, -OW, OY1 - 2); hole.lineTo(-OW, OY0); fw.holes.push(hole);
  add(new THREE.ExtrudeGeometry(fw, { depth: 2.2, bevelEnabled: false, curveSegments: 6 }), pm('#2e343b', 0.6, 0.12), 0, 0, ZF - 1.2);
  const fieldFrame = glow('#3fd8ff', 3);
  add(B(OW * 2, 0.18, 0.2), fieldFrame, 0, OY0 + 0.1, ZF + 1.05); add(B(OW * 2 - 4, 0.18, 0.2), fieldFrame, 0, OY1 - 0.1, ZF + 1.05); for (const s of [-1, 1]) add(B(0.18, OY1 - OY0 - 2, 0.2), fieldFrame, s * (OW - 0.1), (OY0 + OY1) / 2 - 1, ZF + 1.05);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) add(RB(1.0, 1.4, 1.4, 0.12), dark, s * (OW + 0.6), OY0 + 1.5 + i * 3.8, ZF + 1.3);
  const field = fieldMat(); field.uniforms.uAspect.value = (OW * 2) / (OY1 - OY0);
  const fp = new THREE.Mesh(new THREE.PlaneGeometry(OW * 2, OY1 - OY0), field); fp.position.set(0, (OY0 + OY1) / 2, ZF + 0.6); fp.renderOrder = 2; group.add(fp);
  // arka duvar: patlama kapısı + BAY 07
  const bw = new THREE.Shape(); arch(bw, HW, RISE); add(new THREE.ShapeGeometry(bw, 6), shellM, 0, 0, ZB - 0.01).rotation.y = Math.PI;
  add(RB(26, 15, 1.2, 0.2), pm('#3b4249', 0.65, 0.18), 0, 7.5, ZB - 0.6, group, true);
  const bh = new THREE.MeshStandardMaterial({ map: (() => { const t = hazardTex(7); t.repeat.set(8, 1); return t; })(), roughness: 0.6 }); add(B(26.2, 0.8, 1.3), bh, 0, 15.2, ZB - 0.6); add(B(0.3, 15, 1.3), dark, 0, 7.5, ZB - 1.25);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(16, 4), new THREE.MeshStandardMaterial({ map: stencilTex([{ t: 'HANGAR BAY 07', px: 132, col: '#e9e4d8', y: 128 }], 1400, 256, 6), transparent: true, depthWrite: false, roughness: 0.6 }));
  sign.position.set(0, 19, ZB - 0.1); sign.rotation.y = Math.PI; group.add(sign);
  colliders.push(new THREE.Box3(new THREE.Vector3(-14, 0, ZB - 2.2), new THREE.Vector3(14, 16, ZB)));

  // --- dış uzay ---
  const sky = skyMat(); const skyM = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 24), sky); skyM.renderOrder = -10; skyM.frustumCulled = false; group.add(skyM);
  const sun = new THREE.Vector3(1, 0.35, 0.25).normalize();
  const pMat = planetMat(sun), planet = new THREE.Mesh(new THREE.SphereGeometry(700, 96, 64), pMat); planet.position.set(-480, -260, -1750); planet.rotation.z = 0.35; group.add(planet);
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(760, 96, 64), atmoMat(sun)); atmo.position.copy(planet.position); group.add(atmo);
  const traffic: Hangar['traffic'] = [];
  const tw = new THREE.SpriteMaterial({ map: glowT, color: new THREE.Color('#dfefff').multiplyScalar(2.5), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  const tr = new THREE.SpriteMaterial({ map: glowT, color: new THREE.Color('#ff4a3a').multiplyScalar(2.5), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  for (let i = 0; i < 16; i++) { const g = new THREE.Group(), a = new THREE.Sprite(tw), b = new THREE.Sprite(tr); const d = 260 + r() * 900, sc = d / 160; a.scale.setScalar(sc); b.scale.setScalar(sc * 0.8); b.position.x = sc * 1.6; g.add(a, b); const start = new THREE.Vector3((r() - 0.5) * d * 1.6, -40 + r() * d * 0.35, ZF - d); g.position.copy(start); group.add(g); traffic.push({ g, a, b, v: new THREE.Vector3((r() < 0.5 ? -1 : 1) * (6 + r() * 22), (r() - 0.5) * 2, (r() - 0.5) * 6), ph: r() * 10, start }); }

  // --- ışık hüzmeleri ---
  const shafts: THREE.ShaderMaterial[] = [];
  for (const [x, z, rb] of [[-7.2, -6, 6.5], [7.2, -6, 6.5], [-7.2, 10, 6.5], [7.2, 10, 6.5], [0, -30, 5], [0, 26, 5]] as const) {
    const m = shaftMat('#bcd8ff'); shafts.push(m); const g = new THREE.CylinderGeometry(0.9, rb, 26.5, 32, 1, true); const me = new THREE.Mesh(g, m); me.position.set(x, 13.6, z); me.renderOrder = 3; group.add(me);
    add(RB(2.4, 0.5, 2.4, 0.1), dark, x, 27.3, z); add(new THREE.CircleGeometry(0.9, 24), roofStrip, x, 27.0, z).rotation.x = Math.PI / 2;
  }

  // --- donanım ve sahne eşyaları ---
  const screens: Screen[] = [];
  const console_ = (x: number, z: number, ry: number, title: string, col: string, lines: string[]) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; group.add(g);
    add(RB(3.4, 1.05, 1.3, 0.08), dark, 0, 0.52, 0, g, true); add(B(3.2, 0.06, 1.1), pm('#2a3036', 0.5, 0.4), 0, 1.06, 0, g);
    const sc = new Screen(title, col, lines); screens.push(sc); const sm = new THREE.MeshBasicMaterial({ map: sc.tex, color: new THREE.Color(1.6, 1.6, 1.6), toneMapped: false });
    const scr = add(new THREE.PlaneGeometry(2.9, 1.63), sm, 0, 1.95, -0.35, g); scr.rotation.x = -0.32; add(B(3.1, 1.8, 0.1), dark, 0, 1.93, -0.42, g).rotation.x = -0.32;
    const keys = mergeGeometries(Array.from({ length: 18 }, (_, i) => B(0.22, 0.03, 0.14).translate(-1.2 + (i % 9) * 0.3, 1.1, 0.15 + Math.floor(i / 9) * 0.22))); add(keys, glow(col, 1.6), 0, 0, 0, g);
    colliders.push(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, 1, z), new THREE.Vector3(3.6, 2, 3.6)));
    return g;
  };
  console_(-15, ZF + 14, 0.35, 'LİMAN KONTROL', '#33e6ff', ['KANAL 07 · AÇIK', 'TRAFİK: 16 TEMAS', 'GÜMRÜK: BEKLEMEDE']);
  console_(-12.5, 15.5, -1.2, 'KARGO MANİFESTOSU', '#ffb347', ['AMBAR TARAMASI', 'MÜHÜR KONTROLÜ', 'AĞIRLIK DENGESİ']);
  // kasalar (tek çizim çağrısı)
  const cg = new RoundedBoxGeometry(2.4, 2.4, 2.4, 2, 0.08), crates = new THREE.InstancedMesh(cg, crateM, 16); crates.castShadow = crates.receiveShadow = true;
  const cc = ['#5a6b4a', '#7a5a3a', '#3f5866', '#6b6f73', '#8a3f2a']; let ci = 0;
  for (const [x, y, z, ry] of [[-19, 1.2, 12, 0.05], [-21.5, 1.2, 12.2, -0.04], [-24, 1.2, 12, 0.02], [-19.2, 3.6, 12.1, 0.1], [-21.6, 3.6, 12, -0.08], [-19, 1.2, 14.5, 0.0], [-21.5, 1.2, 14.6, 0.06], [-24, 1.2, 14.4, -0.03], [-20.3, 3.6, 14.5, 0.2], [-19.5, 1.2, 19, 0.4], [-22.3, 1.2, 19.4, 0.3], [-20.9, 3.6, 19.2, 0.35], [22, 1.2, -30, 0.1], [24.5, 1.2, -30.2, -0.1], [23.2, 3.6, -30, 0.05], [22.4, 1.2, -27.5, 0.2]] as const) {
    mtx.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(1, 1, 1)); crates.setMatrixAt(ci, mtx); crates.setColorAt(ci, new THREE.Color(cc[Math.floor(r() * cc.length)])); ci++;
  }
  group.add(crates); colliders.push(new THREE.Box3(new THREE.Vector3(-25.6, 0, 10.6), new THREE.Vector3(-17.6, 5, 16)), new THREE.Box3(new THREE.Vector3(-23.8, 0, 17.6), new THREE.Vector3(-18, 5, 20.8)), new THREE.Box3(new THREE.Vector3(20.6, 0, -31.5), new THREE.Vector3(26, 5, -26.2)));
  // yakıt (skarnit) tankları — sağ duvar
  for (const z of [16, 24, 32]) { add(new THREE.CylinderGeometry(1.8, 1.8, 6.4, 32).rotateX(Math.PI / 2), tankM, 25.4, 2.4, z, group, true); for (const dz of [-2.4, 2.4]) add(new THREE.TorusGeometry(1.82, 0.12, 8, 32), dark, 25.4, 2.4, z + dz); add(B(0.6, 0.6, 6.6), dark, 25.4, 0.3, z); add(new THREE.CylinderGeometry(0.2, 0.2, 2.2, 10), chrome, 25.4, 5.0, z); add(B(2.6, 0.2, 0.3), glow('#ffb347', 2), 23.6, 2.4, z + 3.3); }
  colliders.push(new THREE.Box3(new THREE.Vector3(23.2, 0, 12.4), new THREE.Vector3(28, 5, 35.6)));
  const lab = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.3), new THREE.MeshStandardMaterial({ map: stencilTex([{ t: 'SKARNİT · YANICI', px: 96, col: '#e2a13b', y: 128 }], 1200, 256, 2), transparent: true, depthWrite: false, roughness: 0.6 }));
  lab.position.set(HW - 0.32, 6.4, 24); lab.rotation.y = -Math.PI / 2; group.add(lab);
  // varil ve alet arabaları
  const barrels = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.45, 1.2, 18), pm('#ffffff', 0.4, 0.5), 9); barrels.castShadow = barrels.receiveShadow = true;
  for (let i = 0; i < 9; i++) { mtx.compose(new THREE.Vector3(18 + (i % 3) * 1.0 + r() * 0.1, 0.6, 38 + Math.floor(i / 3) * 1.0), q.identity(), new THREE.Vector3(1, 1, 1)); barrels.setMatrixAt(i, mtx); barrels.setColorAt(i, new THREE.Color(i % 4 ? '#2d5f8a' : '#b8541c')); }
  group.add(barrels); colliders.push(new THREE.Box3(new THREE.Vector3(17.3, 0, 37.3), new THREE.Vector3(21, 2, 41)));
  for (const [x, z, ry] of [[-26, -8, 0.3], [26, -14, -0.5], [-8, 36, 1.2]] as const) { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; group.add(g); add(RB(1.6, 0.9, 0.9, 0.06), craneM, 0, 0.75, 0, g, true); add(B(1.5, 0.05, 0.8), dark, 0, 1.22, 0, g); for (const sx of [-0.6, 0.6]) for (const sz of [-0.3, 0.3]) add(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10).rotateZ(Math.PI / 2), dark, sx, 0.1, sz, g); colliders.push(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, 1, z), new THREE.Vector3(2, 2, 2))); }
  // hologram projektörü
  const projector = new THREE.Vector3(11, 0, -19);
  add(new THREE.CylinderGeometry(1.5, 1.8, 0.7, 40), dark, projector.x, 0.35, projector.z, group, true); add(new THREE.TorusGeometry(1.25, 0.06, 8, 48).rotateX(Math.PI / 2), glow('#33e6ff', 3), projector.x, 0.72, projector.z);
  colliders.push(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(projector.x, 1, projector.z), new THREE.Vector3(3.8, 2, 3.8)));

  return { group, colliders, deck, deckMat, strips, stripMeta, roofStrip, wallStrip, crane: { bridge, trolley, cable, hook, lamps }, field, fieldFrame, shafts, sky, planet, planetMat: pMat, traffic, alarmLamps, screens, projector, sun,
    anchors: { cargo: new THREE.Vector3(-12.5, 1.9, 15.5), viewport: new THREE.Vector3(0, 2.2, ZF + 6.5), comms: new THREE.Vector3(-15, 1.9, ZF + 14) } };
}
