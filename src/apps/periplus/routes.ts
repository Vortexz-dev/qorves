// PERIPLUS routes. Image center = yaw 0 (route forward). Map coords in metres (x right, y forward).
export interface Link { to: string; yaw: number; label?: string }
export interface PNode { id: string; img: string; x: number; y: number; links: Link[]; note?: string }
export interface Route {
  id: string; title: string; place: string; system: string; owner: string; danger: string; time: string;
  blurb: string; tags: string[]; amb: 'rain-port' | 'sea-dusk'; surface: 'wet' | 'stone'; accent: string; nodes: PNode[]; start: string; cover: string;
}
const base = (import.meta.env.BASE_URL || '/') + 'pano/';
const D = Math.PI / 180;

function linear(rid: string, ids: string[], pts: [number, number][], notes: Record<string, string> = {}): PNode[] {
  return ids.map((id, i) => {
    const links: Link[] = [];
    if (i < ids.length - 1) links.push({ to: ids[i + 1], yaw: 0 });
    if (i > 0) links.push({ to: ids[i - 1], yaw: 180 * D });
    return { id, img: `${base}${rid}/${id}.webp`, x: pts[i][0], y: pts[i][1], links, note: notes[id] };
  });
}

const r1Ids = ['00', '01', '02', '03', '04', '05', '06', '07', '08', '09'];
const r1 = linear('r1', r1Ids, r1Ids.map((_, i) => [0, i * 4.5] as [number, number]), {
  '00': 'Dış Mahalle, şafak. Yağmur yeni dinmiş. Sol: çay evi fenerleri. Sağ: taş meyhane.',
  '04': 'Solda fenerli dar ara sokak. Sağda paralı asker barınağının perçinli kapısı.',
  '06': 'Mühür Çizgisi görünüyor: kapısı sökülmüş eski kayıt duvarı, baştan aşağı grafiti.',
  '07': 'Duvarın dibi. Kapı kemerinin ardında liman vinçleri.',
  '09': 'Mühür Çizgisi\'nin öte yanı: Port rıhtımı, konteynerler ve vinçler.',
});
const r2Ids = ['00', '01', '02', '03', '04', '05', '06'];
const r2 = linear('r2', r2Ids, [[0, 0], [0.6, 6], [1.6, 12], [3, 18], [4.8, 25], [7, 31], [9, 35]], {
  '00': 'Luinel kıyı yolu. Sağda yüzen bahçeler, suda ışıyan resif balıkları.',
  '02': 'Villa terasına çıkan beyaz merdiven. Denizde küçük köşklü bahçe salı.',
  '05': 'Seyir terası: denize uzanan yuvarlak taş balkon.',
  '06': 'Terasın ucu. Köşklü bahçe salı ve ışıyan balık sürüsü hemen aşağıda.',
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
