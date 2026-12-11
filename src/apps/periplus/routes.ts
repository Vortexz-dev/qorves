// PERIPLUS routes. Image center = yaw 0 (route forward). Map coords in metres (x right, y forward).
export interface Link { to: string; yaw: number; label?: string }
export interface PNode { id: string; img: string; x: number; y: number; heading: number; links: Link[]; note?: string; base?: string; ez?: number }
export interface Route {
  id: string; title: string; place: string; system: string; owner: string; danger: string; time: string;
  blurb: string; tags: string[]; amb: 'rain-port' | 'sea-dusk'; surface: 'wet' | 'stone'; accent: string; nodes: PNode[]; start: string; cover: string; locked?: boolean;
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

import lib from './libertas.json';

/** Rendered-scene route: stops carry their render heading (deg, + toward +x) and eye height; links are generated from rendered stops only. */
function sceneGraph(rid: string, d: { stops: { id: string; x: number; y: number; yaw: number; ez: number }[]; links: string[][] }, notes: Record<string, string>, labels: Record<string, string> = {}): PNode[] {
  const m = new Map<string, PNode>();
  for (const s of d.stops) m.set(s.id, { id: s.id, img: `${base}${rid}/${s.id}/pz_1_0_0.webp`, base: `${base}${rid}/${s.id}/`, x: s.x, y: s.y, ez: s.ez, heading: (s.yaw * Math.PI) / 180, links: [], note: notes[s.id] });
  const link = (a: PNode, b: PNode) => { if (!a.links.some((l) => l.to === b.id)) a.links.push({ to: b.id, yaw: wrap(dirTo(a, b) - a.heading), label: labels[`${a.id}>${b.id}`] }); };
  for (const [a, b] of d.links) { const A = m.get(a), B = m.get(b); if (A && B) { link(A, B); link(B, A); } }
  return [...m.values()].filter((n) => n.links.length || d.stops.length === 1);
}
const libNodes = sceneGraph('libertas', lib, {
  m00: 'Senet Mahallesi, Libertas. Şehrin borçla yaşayan yarısı burada uyanır.',
  m05: 'Duvarlarda Castanar SS 216 afişleri. Seçim haftası.',
  m09: 'Solda dar bir ara sokak: mangal dumanı, yangın merdivenleri.',
  a3: 'Ara sokağın dibi. Varil sobası hâlâ sıcak.',
  m14: 'Tuzlu balık ekmeği kokusu: Hür Liman’ın en ucuz doyurucusu.',
  s2: 'Kürsü Meydanı. Saat 19:00’da herkes konuşabilir; dinlenmek ayrı mesele.',
}, { 'm09>a0': 'ARA SOKAK', 'a0>m09': 'CADDE', 'm21>s0': 'MEYDAN' });

export const ROUTES: Route[] = libNodes.length ? [{
  id: 'libertas', title: 'Senet Mahallesi → Kürsü Meydanı', place: 'Libertas · Senet Mahallesi', system: 'Concordia', owner: 'Hür Liman',
  danger: 'Düşük', time: 'Yağmur sonrası, ikindi', blurb: 'Islak bir mahalle caddesi, dumanlı bir ara sokak ve kürsünün beklediği meydan.',
  tags: ['Şehir', 'Islak sokak', 'Kürsü'], amb: 'rain-port', surface: 'wet', accent: '#c9a25a', nodes: libNodes, start: libNodes[0].id, cover: libNodes[0].img, locked: true,
}] : [];
export const routeById = (id: string) => ROUTES.find((r) => r.id === id);
