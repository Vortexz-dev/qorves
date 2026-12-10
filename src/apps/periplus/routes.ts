// PERIPLUS routes. Image center = yaw 0 (route forward). Map coords in metres (x right, y forward).
export interface Link { to: string; yaw: number; label?: string }
export interface PNode { id: string; img: string; x: number; y: number; heading: number; links: Link[]; note?: string }
export interface Route {
  id: string; title: string; place: string; system: string; owner: string; danger: string; time: string;
  blurb: string; tags: string[]; amb: 'rain-port' | 'sea-dusk'; surface: 'wet' | 'stone'; accent: string; nodes: PNode[]; start: string; cover: string;
}
const base = (import.meta.env.BASE_URL || '/') + 'pano/';
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const dirTo = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.atan2(b.x - a.x, b.y - a.y);

/** Build a graph from chains of [id, x, y]. Each chain links consecutive stops both ways; a chain may start from an existing stop (branch). Heading = direction of travel along its chain. */
function graph(rid: string, chains: [string, number, number][][], notes: Record<string, string>, labels: Record<string, string> = {}): PNode[] {
  const m = new Map<string, PNode>();
  for (const ch of chains) ch.forEach(([id, x, y], i) => {
    if (m.has(id)) return;
    const nx = ch[Math.min(i + 1, ch.length - 1)], pv = ch[Math.max(i - 1, 0)];
    const h = i < ch.length - 1 ? dirTo({ x, y }, { x: nx[1], y: nx[2] }) : dirTo({ x: pv[1], y: pv[2] }, { x, y });
    m.set(id, { id, img: `${base}${rid}/${id}.webp`, x, y, heading: h, links: [], note: notes[id] });
  });
  const link = (a: PNode, b: PNode) => { if (!a.links.some((l) => l.to === b.id)) a.links.push({ to: b.id, yaw: wrap(dirTo(a, b) - a.heading), label: labels[`${a.id}>${b.id}`] }); };
  for (const ch of chains) for (let i = 0; i < ch.length - 1; i++) { const a = m.get(ch[i][0])!, b = m.get(ch[i + 1][0])!; link(a, b); link(b, a); }
  return [...m.values()];
}

// Test routes (Corvallis Dış Mahalle, Velmor Luinel) removed per Phoenix t215u; Blender-rendered Libertas route comes next.
export const ROUTES: Route[] = [];
export const routeById = (id: string) => ROUTES.find((r) => r.id === id);
