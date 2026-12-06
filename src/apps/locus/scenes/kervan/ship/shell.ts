/*
 * Sızdırmaz iç kabuk (v3): her odanın kutusunun hemen arkasına (dış yüzlerde gövde tarafına, iç bölmelerde iki odanın tam
 * ortasına) kapı / lumbuz / merdiven boşlukları kesilmiş koyu metal levhalar. Panel araları, köşeler ve tavan boşluklarından
 * uzay görünmez. Geometri manifestteki oda kutularından çalışma anında üretilir.
 */
import * as THREE from 'three';
import type { Manifest, V3 } from './types';

type Rect = [number, number, number, number]; // a0, b0, a1, b1 in the face's two in-plane axes
export interface ShellHole { room: string; axis: number; side: number; rect: Rect }
export interface ShellQuad { room: string; pts: V3[] }
interface Viewport { id: string; c: V3; u: V3; v: V3; n: V3; w: number; h: number; depth: number }

const AX = [[1, 2], [0, 2], [0, 1]]; // in-plane axes for a face perpendicular to axis k

export function buildShell(man: Manifest & { viewports?: Viewport[]; shell?: { holes: ShellHole[]; quads: ShellQuad[]; skip?: { room: string; axis: number; side: number }[] } }, matFor: (room: string) => THREE.Material) {
  const out: { room: string; mesh: THREE.Mesh }[] = [];
  const rooms = Object.entries(man.rooms).filter(([id]) => id !== 'ext');
  const ov = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0) > 0.05;
  for (const [id, d] of rooms) {
    const B = d.box; const lo = [B[0], B[2], B[4]], hi = [B[1], B[3], B[5]];
    const geos: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 3; k++) for (const side of [-1, 1]) {
      if (man.shell?.skip?.some((s) => s.room === id && s.axis === k && s.side === side)) continue;
      const face = side < 0 ? lo[k] : hi[k]; const [ia, ib] = AX[k];
      // neighbour room across this face → put the plate half-way between the two rooms (inside the wall / slab)
      let plane = face + side * (k === 2 ? 0.035 : 0.04); let nb = 1e9;
      for (const [id2, d2] of rooms) {
        if (id2 === id) continue; const C = d2.box; const lo2 = [C[0], C[2], C[4]], hi2 = [C[1], C[3], C[5]];
        const f2 = side < 0 ? hi2[k] : lo2[k]; const gap = (f2 - face) * side;
        if (gap < -0.02 || gap > 0.45) continue;
        if (!ov(lo[ia], hi[ia], lo2[ia], hi2[ia]) || !ov(lo[ib], hi[ib], lo2[ib], hi2[ib])) continue;
        if (gap < nb) { nb = gap; plane = (face + f2) / 2; }
      }
      if (k === 2 && side < 0 && nb > 1e8) plane = face - 0.035;
      const e = 0.06; let a0 = lo[ia] - e, a1 = hi[ia] + e, b0 = lo[ib] - e, b1 = hi[ib] + e;
      // v4.2: the lowest room (core pit) has no neighbour below: its floor plate must reach the (neighbour-shifted) wall plates, and the wall plates reach below the floor plate
      if (d.box[4] < -0.5) { if (k === 2 && side < 0) { a0 -= 0.3; a1 += 0.3; b0 -= 0.3; b1 += 0.3; } else if (k !== 2) { b0 -= 0.35; a0 -= 0.3; a1 += 0.3; } }
      const holes: Rect[] = [];
      for (const dr of man.doors) {
        if (dr.room !== id && dr.room2 !== id) continue;
        const nk = Math.abs(dr.n[0]) > 0.7 ? 0 : Math.abs(dr.n[1]) > 0.7 ? 1 : 2; if (nk !== k || Math.abs(dr.p[k] - plane) > 0.4) continue;
        const uk = Math.abs(dr.u[0]) > 0.7 ? 0 : Math.abs(dr.u[1]) > 0.7 ? 1 : 2; const zb = dr.p[2] - 1.0;
        const r: number[] = [0, 0, 0, 0]; const put = (ax: number, l: number, h: number) => { if (ax === ia) { r[0] = l; r[2] = h; } else { r[1] = l; r[3] = h; } };
        put(uk, dr.p[uk] - dr.w / 2 - 0.01, dr.p[uk] + dr.w / 2 + 0.01); put(2, zb + 0.015, zb + dr.h + 0.01);
        if (uk === 2) continue; holes.push(r as Rect);
      }
      for (const vp of man.viewports ?? []) {
        const nk = Math.abs(vp.n[0]) > 0.7 ? 0 : Math.abs(vp.n[1]) > 0.7 ? 1 : 2; if (nk !== k || Math.abs(vp.c[k] - plane) > 0.3) continue;
        if (vp.c[ia] < a0 || vp.c[ia] > a1 || vp.c[ib] < b0 || vp.c[ib] > b1) continue;
        const uk = Math.abs(vp.u[0]) > 0.7 ? 0 : Math.abs(vp.u[1]) > 0.7 ? 1 : 2; const r: number[] = [0, 0, 0, 0];
        const put = (ax: number, c: number, s: number) => { if (ax === ia) { r[0] = c - s; r[2] = c + s; } else { r[1] = c - s; r[3] = c + s; } };
        put(uk, vp.c[uk], vp.w / 2 + 0.005); put(2, vp.c[2], vp.h / 2 + 0.005); holes.push(r as Rect);
      }
      for (const h of man.shell?.holes ?? []) if (h.room === id && h.axis === k && h.side === side) holes.push(h.rect);
      const shape = new THREE.Shape(); shape.moveTo(a0, b0); shape.lineTo(a1, b0); shape.lineTo(a1, b1); shape.lineTo(a0, b1); shape.closePath();
      for (const r of holes) {
        const q = [Math.max(a0 + 0.001, r[0]), Math.max(b0 + 0.001, r[1]), Math.min(a1 - 0.001, r[2]), Math.min(b1 - 0.001, r[3])]; if (q[2] <= q[0] || q[3] <= q[1]) continue;
        const p = new THREE.Path(); p.moveTo(q[0], q[1]); p.lineTo(q[0], q[3]); p.lineTo(q[2], q[3]); p.lineTo(q[2], q[1]); p.closePath(); shape.holes.push(p);
      }
      const g = new THREE.ShapeGeometry(shape); const pos = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) { const bl = [0, 0, 0]; bl[ia] = pos.getX(i); bl[ib] = pos.getY(i); bl[k] = plane; pos.setXYZ(i, bl[0], bl[2], -bl[1]); }
      g.computeVertexNormals(); geos.push(g);
    }
    for (const q of man.shell?.quads ?? []) if (q.room === id) {
      const g = new THREE.BufferGeometry(); const p = q.pts.map((b) => [b[0], b[2], -b[1]]).flat();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals(); geos.push(g);
    }
    if (!geos.length) continue;
    const merged = mergeAll(geos); const mesh = new THREE.Mesh(merged, matFor(id)); mesh.name = 'SHELL_' + id; mesh.receiveShadow = true; mesh.castShadow = true;
    out.push({ room: id, mesh });
  }
  return out;
}
function mergeAll(gs: THREE.BufferGeometry[]) {
  let n = 0, m = 0; for (const g of gs) { n += g.attributes.position.count; m += g.index ? g.index.count : g.attributes.position.count; }
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), I = new Uint32Array(m); let o = 0, oi = 0;
  for (const g of gs) {
    const c = g.attributes.position.count; P.set(g.attributes.position.array as Float32Array, o * 3); N.set(g.attributes.normal.array as Float32Array, o * 3);
    const idx = g.index ? (g.index.array as ArrayLike<number>) : Array.from({ length: c }, (_, i) => i); for (let i = 0; i < idx.length; i++) I[oi + i] = idx[i] + o;
    o += c; oi += idx.length; g.dispose();
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); return g;
}
