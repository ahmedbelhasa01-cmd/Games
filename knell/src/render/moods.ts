// The look of each part of the game as plain numbers. Colours are written the way they are seen (sRGB hex) and converted once; light amounts are linear.
import { Color } from 'three';
import type { MoodId } from '../game/contracts';
export interface Look {
  /** direct light */ sun: number; sunI: number; /** disc: radius in degrees, brightness, corona, how far it has sunk in degrees */ disc: number; discI: number; corona: number; sink: number;
  /** haze lit by the sky, toward the sun and behind the viewer; how strongly haze catches the sun */ amb: number; ambI: number; back: number; backI: number; fogSun: number; g: number; gMix: number; /** brightest the haze may get around the sun */ cap: number;
  /** extinction per metre, height over which it thins, extra near floors */ fog: number; fogH: number; pool: number;
  zen: number; hor: number; cloud: number; rim: number; skyI: number; cover: number; haze: number;
  /** light from the sky on surfaces, and the least a closed room gets */ env: number; dark: number; /** the least skylight haze gets: above `dark` it glows behind people and pillars, which then stand out as silhouettes */ veil: number;
  fill: number; fillI: number; edge: number; /** cold light from the sky round the outline of characters, a little stronger on the player */ sky: number; ember: number;
  exposure: number; bloom: number; contrast: number; sat: number; vig: number; shadow: number; high: number; lift: number; gamma: number;
}
const dusk: Look = {
  sun: 0xfff1da, sunI: 13, disc: 1.25, discI: 4, corona: 0.3, sink: 0, amb: 0x8b98a1, ambI: 0.5, back: 0x4c5860, backI: 0.5, fogSun: 0.36, g: 0.72, gMix: 0.3, cap: 0.5,
  fog: 0.0095, fogH: 18, pool: 0.075, zen: 0x39444f, hor: 0x7f8a8d, cloud: 0x414b54, rim: 0xe9dfc4, skyI: 1, cover: 0.55, haze: 0.085, env: 0.66, dark: 0.23, veil: 0.32,
  fill: 0x8fa6b8, fillI: 0.085, edge: 0.55, sky: 0.1, ember: 0, exposure: 1.0, bloom: 0.055, contrast: 0.35, sat: 0.92, vig: 0.42, shadow: 0xc4d6e6, high: 0xfffaea, lift: 0, gamma: 1,
};
export const LOOKS: Record<MoodId, Look> = {
  dusk,
  title: { ...dusk, fog: 0.012, pool: 0.1, exposure: 1.05, vig: 0.5, bloom: 0.075, corona: 0.8 },
  cloister: { ...dusk, fog: 0.014, pool: 0.17, ambI: 1.7, backI: 1.6, fogSun: 0.5, dark: 0.3, veil: 0.58, fillI: 0.12, edge: 1, sky: 0.17, exposure: 1.4, env: 0.95 },
  nave: { ...dusk, fog: 0.013, pool: 0.07, ambI: 1.05, backI: 1.05, fogSun: 0.62, cap: 0.7, dark: 0.22, veil: 0.95, fillI: 0.1, edge: 1.1, sky: 0.17, exposure: 1.3, env: 0.8, vig: 0.5 },
  boss1: { ...dusk, fog: 0.0085, pool: 0.09, contrast: 0.4, edge: 0.7, sky: 0.36 },
  // cold slate from edge to edge: the only hot colour left is what burns, and the sinking disc
  boss2: { ...dusk, sun: 0xeaa78e, sunI: 3.4, disc: 1.8, discI: 7, corona: 0.7, sink: 4.4, amb: 0x71839a, ambI: 0.27, back: 0x4a5a6a, backI: 0.34, fogSun: 0.1, g: 0.8, gMix: 0.42, cap: 0.6, fog: 0.0105, pool: 0.12, zen: 0x141a21, hor: 0x353e48, cloud: 0x1a2027, rim: 0x857370, cover: 0.68, env: 0.72, dark: 0.22, fill: 0x9db4cc, fillI: 0.15, edge: 1.1, sky: 0.62, ember: 0, exposure: 1.2, bloom: 0.08, contrast: 0.36, sat: 0.95, vig: 0.45, shadow: 0xc4d2e0, high: 0xfff2e8 },
  death: { ...dusk, sunI: 7, fog: 0.016, exposure: 0.62, sat: 0.35, vig: 0.75, contrast: 0.45 },
  victory: { ...dusk, sun: 0xfff3dc, sunI: 10, discI: 3, amb: 0xb4bfc4, ambI: 0.95, back: 0x7f8d99, backI: 0.75, fogSun: 0.42, zen: 0x6f7d89, hor: 0xb3bcbd, cloud: 0x79858d, cover: 0.4, pool: 0.09, env: 0.95, exposure: 1.08, contrast: 0.22, sat: 0.8, vig: 0.25, shadow: 0xd6e2ea, high: 0xfffdf4 },
};
const COLOURS = new Set(['sun', 'amb', 'back', 'zen', 'hor', 'cloud', 'rim', 'fill', 'shadow', 'high']);
export type Flat = Record<string, number[]>;
const c = new Color();
/** hex to linear so that blending two moods stays clean */
export const flat = (l: Look): Flat => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, COLOURS.has(k) ? (k === 'shadow' || k === 'high' ? [(v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255] : c.setHex(v).toArray()) : [v]]));
export function blend(a: Flat, b: Flat, t: number, o: Flat) { for (const k in b) { const x = a[k], y = b[k], z = (o[k] ??= []); for (let i = 0; i < y.length; i++) z[i] = x[i] + (y[i] - x[i]) * t; } return o; }
