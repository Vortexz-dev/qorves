/** RedThread — ortak kanıt panosu veri tipleri. */
export type CardType = 'note' | 'person' | 'evidence' | 'image' | 'zone' | 'sticky';
export type Status = 'suspect' | 'ally' | 'missing' | 'target' | 'dead' | 'unknown';
export type LinkStyle = 'solid' | 'dashed' | 'dotted';
export interface Card {
  id: string; t: CardType; x: number; y: number; w: number; h: number; z: number;
  col: string; title: string; body: string;
  role?: string; status?: Status; ref?: string; src?: string; ver?: boolean;
  img?: string; tags?: string[]; lock?: boolean; fold?: boolean;
  by: string; byName: string; at: number; upd: number;
}
export interface Link {
  id: string; a: string; b: string; col: string; style: LinkStyle; curve: boolean; label: string; arrow: boolean;
  by: string; at: number; upd: number;
}
export interface Board { id: string; name: string; by: string; byName: string; at: number; upd: number; order: number; arch?: boolean }
export interface Pres { uid: string; name: string; col: string; last: number; edit: string }

export const COLORS: { id: string; name: string; hex: string }[] = [
  { id: 'red', name: 'Kırmızı', hex: '#ff2a55' },
  { id: 'cyan', name: 'Camgöbeği', hex: '#00f0ff' },
  { id: 'amber', name: 'Kehribar', hex: '#ffb020' },
  { id: 'emerald', name: 'Zümrüt', hex: '#2bff9a' },
  { id: 'violet', name: 'Mor', hex: '#a974ff' },
  { id: 'white', name: 'Beyaz', hex: '#e8eef5' },
];
export const hexOf = (c: string) => COLORS.find((x) => x.id === c)?.hex ?? '#ff2a55';
export const STATUS: Record<Status, { label: string; hex: string }> = {
  suspect: { label: 'Şüpheli', hex: '#ff2a55' },
  ally: { label: 'Müttefik', hex: '#2bff9a' },
  missing: { label: 'Kayıp', hex: '#ffb020' },
  target: { label: 'Hedef', hex: '#ff3cf2' },
  dead: { label: 'Ölü', hex: '#7d8ea3' },
  unknown: { label: 'Bilinmiyor', hex: '#00f0ff' },
};
export const SOURCES = ['ghOS-Net', 'Qorves Times', 'CHRONICLES', 'Persona.ID', "God's Eye", 'Saha', 'Muhbir', 'Diğer'];
export const TYPES: Record<CardType, { label: string; short: string; w: number; h: number; col: string }> = {
  note: { label: 'Metin / Not Kartı', short: 'NOT', w: 260, h: 170, col: 'cyan' },
  person: { label: 'Kişi / Şüpheli Kartı', short: 'KİŞİ', w: 250, h: 300, col: 'red' },
  evidence: { label: 'Kanıt / Belge Kartı', short: 'KANIT', w: 270, h: 190, col: 'amber' },
  image: { label: 'Görsel / Fotoğraf', short: 'GÖRSEL', w: 280, h: 230, col: 'white' },
  zone: { label: 'Bölge / Grup Çerçevesi', short: 'BÖLGE', w: 620, h: 420, col: 'violet' },
  sticky: { label: 'Yapışkan Not', short: 'POST-IT', w: 180, h: 160, col: 'amber' },
};
/** Kart alan sınırları (kurallarla aynı). */
export const LIM = { title: 120, body: 4000, role: 80, ref: 40, src: 40, label: 60, tag: 24, tags: 8 };
