// Demir Kervan gemi içi (M3) manifest tipleri. Blender koordinatları: X yan (iskele −X), Y ileri (kıçtan buruna), Z yukarı.
import * as THREE from 'three';
export type V3 = [number, number, number];
export type Grp = 'R' | 'G' | 'B' | 'A';
export interface MatDef { tex: string; tint: V3; rough: number; metal: number; ts: number; wear: number; grime: number; alpha?: 'test' | 'blend'; metalmap: boolean }
export interface EmisDef { color: V3; grp: Grp; bake: number }
export interface RoomDef { deck: 'U' | 'L' | 'X'; box: [number, number, number, number, number, number]; name: string; audio: string; lm: { lm: string; mask: string | null; scale: [number, number, number, number]; res: number } | null }
export interface LightDef { kind: string; loc: V3; energy: number; color: V3; grp: Grp; room: string; name: string; size?: [number, number] }
export interface ScreenDef { id: number; content: string; w: number; h: number; res: [number, number]; room: string }
export interface AnchorDef { kind: string; p: V3; d: V3; room: string; [k: string]: unknown }
export interface DoorDef { id: string; p: V3; u: V3; n: V3; w: number; h: number; locked: boolean; auto: boolean; room: string; room2: string; heavy: boolean; label?: string }
export interface InteractDef { kind: string; p: V3; label: string; room: string; [k: string]: unknown }
export interface Manifest {
  v: number; decks: Partial<Record<'U' | 'L' | 'X', string>>; rooms: Record<string, RoomDef>; mats: Record<string, MatDef>; emis: Record<string, EmisDef>;
  tex: Record<string, { c: string; n: string; orm: string }>; nav: { file: string; cell: number; x0: number; y0: number; nx: number; ny: number; doors: string[] };
  lights: LightDef[]; screens: ScreenDef[]; anchors: AnchorDef[]; doors: DoorDef[]; interact: InteractDef[]; spawn: { p: V3; yaw: number };
}
/** Blender (x, y, z) → three (x, z, −y) */
export const b2t = (b: ArrayLike<number>, out = new THREE.Vector3()) => out.set(b[0], b[2], -b[1]);
export const t2b = (t: THREE.Vector3): V3 => [t.x, -t.z, t.y];
