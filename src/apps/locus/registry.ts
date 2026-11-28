import type { Component } from 'svelte';
const base = import.meta.env.BASE_URL + 'locus/';

export type SceneId = 'hangar' | 'kervan' | 'city';
export type SceneStatus = 'live' | 'soon';
export interface SceneCard {
  id: SceneId;
  title: string;
  kicker: string;
  blurb: string;
  tags: string[];
  status: SceneStatus;
  badge?: string;
  hero?: boolean;
  cover?: string;
  load?: () => Promise<{ default: Component<any> }>;
}

export const SCENES: SceneCard[] = [
  {
    id: 'kervan',
    title: 'Demir Kervan',
    kicker: 'İç mekân',
    blurb: 'Uzayda park etmiş çekicinin kokpiti: uzun burun, gaz devi manzarası, pişmiş ışık. Diğer güverteler yolda.',
    tags: ['GEZİLEBİLİR', 'KOKPİT', 'LİMİT TESTİ'],
    status: 'live',
    badge: 'M2 · KOKPİT',
    hero: true,
    cover: base + 'kervan-cover.webp',
    load: () => import('./scenes/kervan/KervanApp.svelte'),
  },
  {
    id: 'hangar',
    title: 'Hangar Bay 07',
    kicker: 'Yörünge hangarı',
    blurb: 'Demir Kervan’ın park ettiği hangarda yürü, gemiyi incele, ışık modlarını değiştir.',
    tags: ['GEZİLEBİLİR', 'DENEYSEL'],
    status: 'live',
    badge: 'ESKİ VİTRİN',
    cover: base + 'hangar-cover.webp',
    load: () => import('./scenes/hangar/HangarApp.svelte'),
  },
  {
    id: 'city',
    title: 'Şehir haritası',
    kicker: 'Açık mekân',
    blurb: 'İleride eklenecek bir şehir gezintisi.',
    tags: ['PLANLANIYOR'],
    status: 'soon',
    badge: 'YAKINDA',
  },
];

export const sceneById = (id: string) => SCENES.find((s) => s.id === id);
