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
    blurb: 'Uzayda duran çekicinin iç güverteleri. Limit testi — yakında.',
    tags: ['GEZİLEBİLİR', 'ÇOK OYUNCULU'],
    status: 'soon',
    badge: 'HAZIRLANIYOR',
    hero: true,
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
