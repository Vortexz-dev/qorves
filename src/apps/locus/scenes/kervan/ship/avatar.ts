/*
 * v5 avatar görünümü: oynanabilir ırkların (karakter oluşturma listesi) siluetine göre basit, okunur gövde + seçilen tulum rengi.
 * Ölçüler/özellikler yalnızca görsel yorumdur (kanon değil): boy, omuz, kulak, sakal, boynuz, diş, kuyruk, at gövdesi.
 */
import * as THREE from 'three';
type Look = { h: number; w: number; ears?: 'long' | 'cat' | 'big'; beard?: boolean; horns?: boolean; tusks?: boolean; snout?: boolean; tail?: boolean; horse?: boolean; glow?: boolean };
export const LOOKS: Record<string, Look> = {
  insan: { h: 1, w: 1 }, tasarlanmis: { h: 1.03, w: 1.06, glow: true },
  'ilk-dogan': { h: 1.05, w: 0.92, ears: 'long' }, 'kok-dogan': { h: 1.08, w: 0.95, ears: 'long' }, 'yildiz-dogan': { h: 1.05, w: 0.9, ears: 'long', glow: true }, 'bosluk-dogan': { h: 1.04, w: 0.9, ears: 'long' },
  ondrum: { h: 0.74, w: 1.28, beard: true }, vargrund: { h: 0.76, w: 1.38, beard: true }, skarn: { h: 0.74, w: 1.25, beard: true }, dolgrim: { h: 0.72, w: 1.32, beard: true }, hrothmar: { h: 0.75, w: 1.3, beard: true },
  ork: { h: 1.08, w: 1.25, tusks: true }, goliath: { h: 1.22, w: 1.3 }, ogre: { h: 1.32, w: 1.55, tusks: true }, minotor: { h: 1.28, w: 1.42, horns: true, snout: true },
  tabaxi: { h: 0.98, w: 0.88, ears: 'cat', tail: true }, centaur: { h: 1.08, w: 1.05, horse: true },
  'kucuk-halk': { h: 0.62, w: 0.95 }, goblin: { h: 0.62, w: 0.85, ears: 'big' }, kobold: { h: 0.64, w: 0.85, snout: true, tail: true },
};
export function buildAvatar(name: string, color: string, race: string) {
  const L = LOOKS[race] ?? LOOKS.insan;
  const grp = new THREE.Group(); const body = new THREE.Group(); const head = new THREE.Group(); grp.add(body);
  const suit = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.2 }), dark = new THREE.MeshStandardMaterial({ color: '#2a2c30', roughness: 0.7, metalness: 0.3 });
  const visor = new THREE.MeshStandardMaterial({ color: '#0d1418', roughness: 0.15, metalness: 0.8, emissive: new THREE.Color(color).multiplyScalar(L.glow ? 0.8 : 0.25) });
  const bone = new THREE.MeshStandardMaterial({ color: '#d8ccb0', roughness: 0.6 }), hair = new THREE.MeshStandardMaterial({ color: '#5a3a24', roughness: 0.9 });
  const M = (g: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number], par: THREE.Object3D = body) => { const x = new THREE.Mesh(g, m); x.position.set(...p); par.add(x); return x; };
  const legH = L.horse ? 0 : 1;
  if (L.horse) { // horse body + 4 legs, human torso on the front
    const hb = M(new THREE.CapsuleGeometry(0.24, 0.7, 4, 12), suit, [0, 0.95, 0.3]); hb.rotation.x = Math.PI / 2;
    for (const [x, z] of [[-0.14, -0.05], [0.14, -0.05], [-0.14, 0.68], [0.14, 0.68]]) M(new THREE.CapsuleGeometry(0.06, 0.62, 4, 8), dark, [x, 0.4, z]);
    const t = M(new THREE.CapsuleGeometry(0.03, 0.4, 4, 6), hair, [0, 1.0, 1.05]); t.rotation.x = 0.6;
    body.position.y = 0; const torso = M(new THREE.CapsuleGeometry(0.2, 0.36, 4, 12), suit, [0, 1.38, -0.1]); torso.scale.set(1.1, 1, 0.8);
    for (const sx of [-1, 1]) { const a = M(new THREE.CapsuleGeometry(0.065, 0.45, 4, 8), suit, [sx * 0.3, 1.36, -0.1]); a.rotation.z = sx * 0.12; }
    head.position.set(0, 1.8, -0.1);
  } else {
    const s = L.h; body.scale.set(L.w, s, L.w);
    const torso = M(new THREE.CapsuleGeometry(0.21, 0.42, 4, 12), suit, [0, 1.12, 0]); torso.scale.set(1.15, 1, 0.8);
    M(new THREE.CylinderGeometry(0.235, 0.235, 0.07, 14), dark, [0, 0.88, 0]).scale.z = 0.8;
    for (const sx of [-1, 1]) {
      M(new THREE.CapsuleGeometry(0.085, 0.58, 4, 8), dark, [sx * 0.11, 0.42 * legH, 0]); M(new THREE.BoxGeometry(0.13, 0.08, 0.24), dark, [sx * 0.11, 0.04, -0.04]);
      M(new THREE.CapsuleGeometry(0.07, 0.5, 4, 8), suit, [sx * 0.33, 1.1, 0]).rotation.z = sx * 0.12;
    }
    M(new THREE.BoxGeometry(0.36, 0.42, 0.14), dark, [0, 1.18, 0.2]);
    if (L.tail) { const t = M(new THREE.CapsuleGeometry(0.035, 0.55, 4, 6), suit, [0, 0.62, 0.28]); t.rotation.x = 0.9; }
    head.position.y = 1.56;
  }
  body.add(head);
  const skull = M(new THREE.SphereGeometry(0.15, 16, 12), suit, [0, 0, 0], head); skull.scale.set(1, 1.08, 1);
  M(new THREE.BoxGeometry(0.22, 0.08, 0.06), visor, [0, 0.01, -0.13], head);
  if (L.ears === 'long') for (const sx of [-1, 1]) { const e = M(new THREE.ConeGeometry(0.03, 0.17, 6), suit, [sx * 0.15, 0.04, 0.01], head); e.rotation.z = -sx * 1.05; }
  if (L.ears === 'big') for (const sx of [-1, 1]) { const e = M(new THREE.ConeGeometry(0.06, 0.16, 6), suit, [sx * 0.17, 0.02, 0.0], head); e.rotation.z = -sx * 1.3; e.scale.z = 0.4; }
  if (L.ears === 'cat') for (const sx of [-1, 1]) M(new THREE.ConeGeometry(0.045, 0.09, 4), suit, [sx * 0.08, 0.16, 0.0], head);
  if (L.beard) { const b = M(new THREE.ConeGeometry(0.11, 0.22, 10), hair, [0, -0.17, -0.07], head); b.rotation.x = Math.PI; }
  if (L.horns) for (const sx of [-1, 1]) { const h = M(new THREE.ConeGeometry(0.035, 0.22, 8), bone, [sx * 0.17, 0.1, 0], head); h.rotation.z = -sx * 1.0; }
  if (L.tusks) for (const sx of [-1, 1]) M(new THREE.ConeGeometry(0.014, 0.06, 6), bone, [sx * 0.05, -0.07, -0.13], head);
  if (L.snout) { const sn = M(new THREE.BoxGeometry(0.1, 0.07, 0.09), suit, [0, -0.05, -0.16], head); sn.rotation.x = 0.1; }
  const hs = L.horse ? 1.2 : L.h;
  // name label (always faces the camera)
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const g = cv.getContext('2d')!;
  g.fillStyle = 'rgba(11,12,14,0.72)'; g.fillRect(0, 8, 256, 48); g.fillStyle = color; g.fillRect(0, 8, 6, 48);
  g.font = '600 28px "Barlow Condensed", "Arial Narrow", sans-serif'; g.fillStyle = '#ece8de'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name.slice(0, 18), 131, 33);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true, transparent: true, toneMapped: false })); tag.scale.set(0.5, 0.125, 1); tag.position.y = L.horse ? 2.15 : 0.4 + 1.55 * L.h; grp.add(tag);
  grp.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return { grp, body, head, hs };
}
