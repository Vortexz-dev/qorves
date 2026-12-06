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
  /** /locus/covers/<covers>.webp varsa önce o kullanılır (kapak üretimi sonradan eklenir). */
  covers?: string;
  load?: () => Promise<{ default: Component<any> }>;
}

export const coverUrl = (s: SceneCard) => (s.covers ? base + 'covers/' + s.covers + '.webp' : '');
export const SCENES: SceneCard[] = [
  {
    id: 'kervan',
    title: 'Demir Kervan',
    kicker: 'İç mekân',
    blurb: 'Çekicinin iki güvertesi: kokpit, mutfak, ranzalar, kargo ambarı, çekirdek ve motor bölmesi. Yürü, tut, kurcala; arkadaşların aynı gemide seninle.',
    tags: ['İKİ GÜVERTE', 'ÇOK OYUNCULU', 'ETKİLEŞİMLİ'],
    status: 'live',
    badge: 'TAM İÇ MEKÂN',
    hero: true,
    cover: base + 'kervan-cover.webp',
    covers: 'kervan',
    load: () => import('./scenes/kervan/KervanApp.svelte'),
  },
  {
    id: 'hangar',
    title: 'Hangar Bay 07',
    kicker: 'Yörünge hangarı',
    blurb: 'Demir Kervan’ın park ettiği hangarda yürü, gemiyi dışarıdan incele, ışık modlarını değiştir.',
    tags: ['GEZİLEBİLİR', 'DIŞ GÖRÜNÜM'],
    status: 'live',
    badge: 'VİTRİN',
    cover: base + 'hangar-cover.webp',
    covers: 'hangar',
    load: () => import('./scenes/hangar/HangarApp.svelte'),
  },
  {
    id: 'city',
    title: 'Şehir haritası',
    kicker: 'Açık mekân',
    blurb: 'Sokaklar, tabelalar, kalabalık: ileride eklenecek açık mekân gezintisi.',
    covers: 'city',
    tags: ['PLANLANIYOR'],
    status: 'soon',
    badge: 'YAKINDA',
  },
];

export const sceneById = (id: string) => SCENES.find((s) => s.id === id);
