/** İp geometrisi: kartların raptiyesinden raptiyesine sarkan ip. */
import type { Card } from './types';
export const pinOf = (c: Card) => (c.t === 'zone' ? { x: c.x + 18, y: c.y + 18 } : { x: c.x + c.w / 2, y: c.y + 10 });
export function linkGeom(a: Card, b: Card, curve: boolean) {
  const A = pinOf(a), B = pinOf(b), len = Math.hypot(B.x - A.x, B.y - A.y);
  const sag = curve ? Math.min(160, 24 + len * 0.18) : 0;
  const cx = (A.x + B.x) / 2, cy = (A.y + B.y) / 2 + sag;
  // quadratic: t noktası ve teğet
  const at = (t: number) => ({ x: (1 - t) ** 2 * A.x + 2 * (1 - t) * t * cx + t * t * B.x, y: (1 - t) ** 2 * A.y + 2 * (1 - t) * t * cy + t * t * B.y });
  const tan = (t: number) => Math.atan2(2 * (1 - t) * (cy - A.y) + 2 * t * (B.y - cy), 2 * (1 - t) * (cx - A.x) + 2 * t * (B.x - cx));
  const m = at(0.5), ar = at(0.68);
  const d = curve ? `M${A.x},${A.y} Q${cx},${cy} ${B.x},${B.y}` : `M${A.x},${A.y} L${B.x},${B.y}`;
  return { ax: A.x, ay: A.y, bx: B.x, by: B.y, cx, cy, d, mx: m.x, my: m.y, arrow: { x: ar.x, y: ar.y, ang: tan(0.68) } };
}
