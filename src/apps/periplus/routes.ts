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

const r1Main: [string, number, number][] = ['00', '01', '02', 'i02', '03', 'i03', '04', '05', '06', '07', '08', '09', '10'].map((id, i) => [id, 0, i * 4.2]);
const y05 = 7 * 4.2;
const r1 = graph('r1', [r1Main, [['05', 0, y05], ['b1', -3.5, y05], ['b2', -7.5, y05 + 0.2], ['b3', -11.5, y05 + 0.9]]], {
  '00': 'Dış Mahalle, şafak. Yağmur yeni dinmiş. Sol: çay evi fenerleri. Sağ: taş meyhane.',
  '05': 'Solda fenerli dar bir ara sokak açılıyor. Sağda paralı asker barınağının perçinli kapısı.',
  'b1': 'Ara sokak: fenerler, çamaşırlar, su kanalı.',
  'b3': 'Küçük bir avlu. Sokak burada bitiyor; geri dönüp ana caddeye çık.',
  '07': 'Mühür Çizgisi: kapısı sökülmüş eski kayıt duvarı, baştan aşağı grafiti.',
  '08': 'Kemerin altı. Ardında liman.',
  '10': 'Mühür Çizgisi\'nin öte yanı: Port rıhtımı, konteynerler ve vinçler.',
}, { '05>b1': 'ARA SOKAK', 'b1>05': 'CADDE' });
const r2 = graph('r2', [[['00', 0, 0], ['01', 0.3, 3.8], ['i01', 0.8, 7.6], ['02', 1.4, 11.4], ['03', 2.2, 15.2], ['04', 3.2, 19], ['05', 4.5, 22.6], ['06', 6, 26]]], {
  '00': 'Luinel kıyı yolu. Sağda yüzen bahçeler; suyun altında ışıyan resif balıkları.',
  '02': 'Villa terasına çıkan beyaz merdiven. Denizde küçük köşklü bahçe salı.',
  '05': 'Seyir terası: denize uzanan yuvarlak taş balkon.',
  '06': 'Terasın ucu. Köşklü sal hemen önünde, su ışıl ışıl.',
});

export const ROUTES: Route[] = [
  {
    id: 'r1', title: 'Dış Mahalle Sokağı', place: 'Port · Dış Mahalle', system: 'Corvallis', owner: 'Birleşik İnsanlık · sınır limanı', danger: '2 · liman 3', time: 'Şafak, yağmur sonrası',
    blurb: 'Corvallis limanının yabancılar mahallesi. Elf çay evleri, cüce meyhaneleri, Goblin pazarları ve Ork barınakları aynı ıslak sokakta. Sokak, kapısı sökülmüş eski kayıt duvarı Mühür Çizgisi\'nde biter.',
    tags: ['sıradan', 'şehir', 'gece/şafak'], amb: 'rain-port', surface: 'wet', accent: '#d4508f', nodes: r1, start: '00', cover: `${base}r1/cover.webp`,
  },
  {
    id: 'r2', title: 'Luinel Kıyı Yolu', place: 'Velmor · Luinel kıyısı', system: 'Meridian', owner: 'Velmor Cemiyeti', danger: '1', time: 'Alacakaranlık',
    blurb: 'Velmor\'un kuzeydoğu kıyısında, 300 km boyunca uzanan elf villaları ve yüzen bahçeler. Gece manzarasının yarısı, ılık sularda ışık saçan resif balıklarıdır.',
    tags: ['manzara', 'kıyı', 'alacakaranlık'], amb: 'sea-dusk', surface: 'stone', accent: '#7fd6e0', nodes: r2, start: '00', cover: `${base}r2/cover.webp`,
  },
];
export const routeById = (id: string) => ROUTES.find((r) => r.id === id);
