// Yürüme ızgarası: 5 cm hücre, hücre başına en çok 3 zemin yüksekliği (≥1,72 m tavan boşluğu), kapı kanadı hücreleri.
export class Nav {
  floors: Int16Array; door: Uint8Array; nx: number; ny: number; cell: number; x0: number; y0: number; doorIds: string[];
  doorOpen: Float32Array; doorZ: Float32Array;
  constructor(buf: ArrayBuffer, m: { cell: number; x0: number; y0: number; nx: number; ny: number; doors: string[] }, doorFloor: Record<string, number> = {}) {
    this.nx = m.nx; this.ny = m.ny; this.cell = m.cell; this.x0 = m.x0; this.y0 = m.y0; this.doorIds = m.doors;
    const n = m.nx * m.ny; this.floors = new Int16Array(buf, 0, n * 3); this.door = new Uint8Array(buf, n * 6, n);
    this.doorOpen = new Float32Array(m.doors.length + 1);
    this.doorZ = Float32Array.from(m.doors, (id) => doorFloor[id] ?? 0);
  }
  /** floor height (m) at blender (x,y) nearest to z within [z-down, z+up]; NaN if none / blocked */
  floorAt(x: number, y: number, z: number, up = 0.46, down = 0.6): number {
    const ix = Math.floor((x - this.x0) / this.cell), iy = Math.floor((y - this.y0) / this.cell);
    if (ix < 0 || iy < 0 || ix >= this.nx || iy >= this.ny) return NaN;
    const c = iy * this.nx + ix; const d = this.door[c];
    let best = NaN, bd = 1e9;
    for (let k = 0; k < 3; k++) {
      const h = this.floors[c * 3 + k]; if (h === -32768) break;
      const f = h / 100; const dz = f - z;
      if (dz <= up && dz >= -down && Math.abs(dz) < bd) { bd = Math.abs(dz); best = f; }
    }
    // door-leaf cells block only on the door's own deck level (lower hatches share x/y with upper-deck rooms)
    if (d && this.doorOpen[d - 1] < 0.85 && Math.abs(best - this.doorZ[d - 1]) < 0.7) return NaN;
    return best;
  }
  /** a body of radius r can stand at (x,y): centre floor + 8 ring samples. returns floor z or NaN */
  stand(x: number, y: number, z: number, r = 0.19): number {
    // v3: slimmer body ring (0.19 m), one ring sample may miss (thin frames / door jambs / stair stringers no longer wedge the player)
    const f = this.floorAt(x, y, z); if (Number.isNaN(f)) return NaN;
    let miss = 0, miss2 = 0;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2; const g = this.floorAt(x + Math.cos(a) * r, y + Math.sin(a) * r, f, 0.5, 0.65);
      if (Number.isNaN(g) && ++miss > 2) return NaN;
      const g2 = this.floorAt(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, f, 0.5, 0.65); if (Number.isNaN(g2) && ++miss2 > 1) return NaN;
    }
    return f;
  }
  /** move with wall sliding. p = [x, y, zFeet]; returns new floor z (or current) */
  move(p: [number, number, number], dx: number, dy: number): boolean {
    // v4.1: + steered tries (±35°/±70°) so a body brushing a stair stringer / door jamb is funnelled into the opening instead of stopping dead
    const c1 = Math.cos(0.6), s1 = Math.sin(0.6), c2 = Math.cos(1.2), s2 = Math.sin(1.2);
    const tries: [number, number][] = [[dx, dy], [dx, 0], [0, dy], [dx * 0.5, dy * 0.5],
      [(dx * c1 - dy * s1) * 0.8, (dx * s1 + dy * c1) * 0.8], [(dx * c1 + dy * s1) * 0.8, (-dx * s1 + dy * c1) * 0.8],
      [(dx * c2 - dy * s2) * 0.5, (dx * s2 + dy * c2) * 0.5], [(dx * c2 + dy * s2) * 0.5, (-dx * s2 + dy * c2) * 0.5]];
    for (const [ax, ay] of tries) {
      if (ax === 0 && ay === 0) continue;
      const f = this.stand(p[0] + ax, p[1] + ay, p[2]);
      if (!Number.isNaN(f)) { p[0] += ax; p[1] += ay; p[2] = f; return true; }
    }
    return false;
  }
  /** nearest standable point to (x,y) around z (spawn / unstuck) */
  nearest(x: number, y: number, z: number): [number, number, number] | null {
    for (let r = 0; r < 2.5; r += 0.05) {
      for (let k = 0; k < Math.max(1, Math.round(r * 40)); k++) {
        const a = (k / Math.max(1, Math.round(r * 40))) * Math.PI * 2; const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
        const f = this.stand(px, py, z, 0.2); if (!Number.isNaN(f)) return [px, py, f];
      }
    }
    return null;
  }
}
