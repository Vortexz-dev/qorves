// Kokpit modları: pişmiş ışık kanallarının renk/şiddeti + pozlama. Değişim yumuşak geçişli.
export type KMood = 'park' | 'alarm' | 'night' | 'launch';
export interface KMoodDef { label: string; hint: string; accent: string; lamps: number; lampColor: string; neon: number; neonColor: string; screens: number; sun: number; exposure: number; rpm: number; temp: number }
export const KMOODS: Record<KMood, KMoodDef> = {
  park: { label: 'Park Modu', hint: 'PARK HALİNDE', accent: '#e8b56a', lamps: 1.0, lampColor: '#ffd2a0', neon: 0.45, neonColor: '#ff2a18', screens: 0.85, sun: 1.0, exposure: 1.0, rpm: 0.12, temp: 0.38 },
  alarm: { label: 'Kırmızı Alarm', hint: 'ALARM PROTOKOLÜ', accent: '#ff4a3a', lamps: 0.12, lampColor: '#ff6a50', neon: 1.9, neonColor: '#ff1a0c', screens: 0.7, sun: 0.9, exposure: 1.05, rpm: 0.22, temp: 0.62 },
  night: { label: 'Gece Seyri', hint: 'SESSİZ SEYİR', accent: '#7fb8d8', lamps: 0.22, lampColor: '#ffb070', neon: 0.25, neonColor: '#ff3a20', screens: 1.0, sun: 0.4, exposure: 0.9, rpm: 0.1, temp: 0.3 },
  launch: { label: 'Kalkış Hazırlığı', hint: 'MOTORLAR ISINIYOR', accent: '#f2c46d', lamps: 0.85, lampColor: '#fff0dc', neon: 1.0, neonColor: '#ff8a20', screens: 1.25, sun: 1.0, exposure: 1.0, rpm: 0.46, temp: 0.55 },
};
export const KMOOD_ORDER: KMood[] = ['park', 'alarm', 'night', 'launch'];
