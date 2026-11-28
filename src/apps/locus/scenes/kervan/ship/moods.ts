// Gemi modları: pişmiş ışık kanallarının (R lamba, G şerit/neon, B ekran, A özel) şiddet/rengi + pozlama. Yumuşak geçiş.
export type SMood = 'park' | 'alarm' | 'night' | 'launch';
export interface SMoodDef { label: string; hint: string; accent: string; R: number; G: number; B: number; A: number; lamp: string; strip: string; neon: string; exp: number; rpm: number; dust: number }
export const SMOODS: Record<SMood, SMoodDef> = {
  park: { label: 'Park Modu', hint: 'PARK HALİNDE', accent: '#e8b56a', R: 1.0, G: 0.8, B: 0.9, A: 1.0, lamp: '#ffe2c0', strip: '#ffd9b0', neon: '#ff2a18', exp: 1.0, rpm: 0.12, dust: 1 },
  alarm: { label: 'Kırmızı Alarm', hint: 'ALARM PROTOKOLÜ', accent: '#ff4a3a', R: 0.1, G: 1.6, B: 0.75, A: 0.8, lamp: '#ff7a60', strip: '#ff2a14', neon: '#ff1a0c', exp: 1.1, rpm: 0.22, dust: 0.6 },
  night: { label: 'Gece Seyri', hint: 'SESSİZ SEYİR', accent: '#7fb8d8', R: 0.16, G: 0.55, B: 1.0, A: 0.6, lamp: '#ffb070', strip: '#7fb0ff', neon: '#ff3a20', exp: 0.95, rpm: 0.1, dust: 0.5 },
  launch: { label: 'Kalkış Hazırlığı', hint: 'MOTORLAR ISINIYOR', accent: '#f2c46d', R: 0.9, G: 1.0, B: 1.2, A: 1.2, lamp: '#fff0dc', strip: '#ffc070', neon: '#ff8a20', exp: 1.0, rpm: 0.46, dust: 1.2 },
};
export const SMOOD_ORDER: SMood[] = ['park', 'alarm', 'night', 'launch'];
