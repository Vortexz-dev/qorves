/* Hangar ışık/atmosfer modları. Değerler her karede yumuşakça hedefe kayar (1–2 sn geçiş). */
export type Mood = 'normal' | 'alarm' | 'night' | 'launch';
export interface MoodDef {
  label: string; hint: string; accent: string;
  exposure: number; env: number; fog: string; fogD: number; key: string; keyI: number; fill: string; fillI: number; rimI: number; hemiI: number;
  strip: string; stripK: number; guide: string; chase: number; field: string; fieldI: number; shaft: string; shaftI: number; dust: number;
  engine: number; alarm: number; bloom: number; ramp: number;
}
export const MOODS: Record<Mood, MoodDef> = {
  normal: { label: 'Normal Bakım', hint: 'Gündüz vardiyası · tüm sistemler yeşil', accent: '#33e6ff', exposure: 1.0, env: 0.34, fog: '#0a0f16', fogD: 0.0085, key: '#e2ecff', keyI: 2600, fill: '#9fc4ff', fillI: 380, rimI: 1.4, hemiI: 0.5, strip: '#d6e9ff', stripK: 3.2, guide: '#3fd8ff', chase: 0.5, field: '#3fd8ff', fieldI: 1, shaft: '#bcd8ff', shaftI: 1, dust: 1, engine: 0.18, alarm: 0, bloom: 0.55, ramp: 1 },
  alarm: { label: 'Kırmızı Alarm', hint: 'Hangar kilitlendi · güverte personeli tahliye', accent: '#ff4a5e', exposure: 0.9, env: 0.16, fog: '#16060a', fogD: 0.012, key: '#ff7466', keyI: 650, fill: '#ff2a2a', fillI: 160, rimI: 0.6, hemiI: 0.25, strip: '#ff2a2a', stripK: 3.6, guide: '#ff2a2a', chase: 1.6, field: '#ff4a5e', fieldI: 1.35, shaft: '#ff5a4a', shaftI: 0.75, dust: 1.1, engine: 0.42, alarm: 1, bloom: 0.8, ramp: 0 },
  night: { label: 'Gece Vardiyası', hint: 'Düşük güç · sodyum lambalar · sessiz güverte', accent: '#8aa2ff', exposure: 0.95, env: 0.1, fog: '#05070d', fogD: 0.007, key: '#ffad5c', keyI: 900, fill: '#3a5cff', fillI: 90, rimI: 1.9, hemiI: 0.22, strip: '#3f5cff', stripK: 0.9, guide: '#4a6aff', chase: 0.25, field: '#5a7aff', fieldI: 0.55, shaft: '#ffb060', shaftI: 0.75, dust: 1.35, engine: 0.05, alarm: 0, bloom: 0.62, ramp: 1 },
  launch: { label: 'Kalkış Hazırlığı', hint: 'Motorlar ısınıyor · rampa kapanıyor · kuvvet alanı tam güç', accent: '#fcee0a', exposure: 1.05, env: 0.3, fog: '#0a0d14', fogD: 0.0095, key: '#e8f0ff', keyI: 2200, fill: '#59e1ff', fillI: 520, rimI: 1.4, hemiI: 0.45, strip: '#59e1ff', stripK: 4, guide: '#fcee0a', chase: 2.6, field: '#7af0ff', fieldI: 1.7, shaft: '#bfe8ff', shaftI: 1.1, dust: 0.9, engine: 1, alarm: 0, bloom: 0.85, ramp: 0 },
};
export const MOOD_ORDER: Mood[] = ['normal', 'alarm', 'night', 'launch'];
