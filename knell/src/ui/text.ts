import { G, type Device } from './icons';
import type { Action } from '../core/input';
import type { Settings } from '../core/settings';

/** One row per thing the player can do. `codes`/`buttons` name the bindings in src/core/input.ts; tests/ui.spec.ts presses each one and checks the Input class agrees. */
export interface Control { label: string; note?: string; kb: string; pad: string; action?: Action; codes?: string[]; mouse?: number[]; buttons?: number[] }
const { key, mouse, face, shoulder, stick, dpad } = G; const or = '<i>or</i>', hold = '<i>hold</i>';
export const CONTROLS: Control[] = [
  { label: 'Move', kb: key('W') + key('A') + key('S') + key('D'), pad: stick('L') },
  { label: 'Look', kb: mouse(''), pad: stick('R') },
  { label: 'Light attack', kb: mouse('l'), pad: shoulder('RB'), action: 'light', mouse: [0], buttons: [5] },
  { label: 'Heavy attack', kb: mouse('r'), pad: shoulder('RT'), action: 'heavy', mouse: [2], buttons: [7] },
  { label: 'Roll', note: 'standing still, step back', kb: key('Space'), pad: face('B'), action: 'roll', codes: ['Space'], buttons: [1] },
  { label: 'Sprint', kb: hold + key('Shift'), pad: hold + face('B'), action: 'sprint', codes: ['ShiftLeft', 'ShiftRight'] },
  { label: 'Guard', kb: hold + key('F'), pad: hold + shoulder('LB'), action: 'guard', codes: ['KeyF'], buttons: [4] },
  { label: 'Lock on', kb: key('Q') + or + mouse('m'), pad: '<i>press</i>' + stick('R'), action: 'lock', codes: ['KeyQ'], mouse: [1], buttons: [11] },
  { label: 'Change target', kb: '<i>turn the wheel</i>', pad: '<i>flick</i>' + stick('R') },
  { label: 'Drink Chrism', kb: key('R'), pad: face('X'), action: 'flask', codes: ['KeyR'], buttons: [2] },
  { label: 'Change weapon', kb: key('Tab') + or + key('X'), pad: dpad('x'), action: 'weapon', codes: ['Tab', 'KeyX'], buttons: [15] },
  { label: 'Interact', kb: key('E'), pad: face('A') + or + face('Y'), action: 'interact', codes: ['KeyE'], buttons: [0, 3] },
  { label: 'Pause', kb: key('Esc'), pad: shoulder('Menu'), action: 'pause', codes: ['Escape'], buttons: [9] },
];
const HINT: Record<string, [string, string]> = {
  move: [CONTROLS[0].kb, CONTROLS[0].pad], look: [CONTROLS[1].kb, CONTROLS[1].pad], light: [mouse('l'), shoulder('RB')], heavy: [mouse('r'), shoulder('RT')], roll: [key('Space'), face('B')], sprint: [hold + key('Shift'), hold + face('B')], guard: [key('F'), shoulder('LB')], lock: [key('Q'), '<i>press</i>' + stick('R')],
  flask: [key('R'), face('X')], weapon: [key('Tab'), dpad('x')], interact: [key('E'), face('A')], skip: [key('Space'), face('A')], pause: [key('Esc'), shoulder('Menu')], confirm: [key('Enter'), face('A')], back: [key('Esc'), face('B')], adjust: [key('A') + key('D'), dpad('x')], scroll: [key('W') + key('S'), stick('L')],
};
export const glyph = (a: string, d: Device) => HINT[a]?.[d === 'pad' ? 1 : 0] ?? '';

/** First-minutes lessons. Each part goes out once the action has been performed. */
export interface Lesson { id: string; parts: { a: string; t: string }[] }
export const LESSONS: Lesson[] = [
  { id: 'move', parts: [{ a: 'move', t: 'Move' }, { a: 'look', t: 'Look' }] },
  { id: 'strike', parts: [{ a: 'light', t: 'Light attack' }, { a: 'heavy', t: 'Heavy attack' }] },
  { id: 'roll', parts: [{ a: 'roll', t: 'Roll through a blow' }] },
  { id: 'lock', parts: [{ a: 'lock', t: 'Lock on' }] },
  { id: 'flask', parts: [{ a: 'flask', t: 'Drink Chrism to heal' }] },
  { id: 'weapon', parts: [{ a: 'weapon', t: 'Change weapon' }] },
];

export type Opt = { k: keyof Settings; label: string; note: string } & ({ kind: 'choice'; of: [Settings[keyof Settings], string][] } | { kind: 'range'; min: number; max: number; step: number; show?: (v: number) => string });
const ON: [boolean, string][] = [[true, 'On'], [false, 'Off']]; const pct = (v: number) => String(Math.round(v * 100));
export const OPTIONS: { head: string; rows: Opt[] }[] = [
  { head: 'Picture', rows: [
    { k: 'quality', label: 'Quality', kind: 'choice', of: [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']], note: 'Fog, shadow and resolution. Lower this first if movement is not smooth.' },
    { k: 'shake', label: 'Screen shake', kind: 'range', min: 0, max: 1, step: 0.1, show: pct, note: 'How far heavy blows and the bell move the view. At zero the view stays still.' }] },
  { head: 'Sound', rows: [
    { k: 'master', label: 'Master volume', kind: 'range', min: 0, max: 1, step: 0.05, show: pct, note: 'Everything you hear.' },
    { k: 'music', label: 'Music', kind: 'range', min: 0, max: 1, step: 0.05, show: pct, note: 'Strings, choir and the tolling beneath them.' },
    { k: 'sfx', label: 'Effects', kind: 'range', min: 0, max: 1, step: 0.05, show: pct, note: 'Steel, footsteps, water and wind.' },
    { k: 'voice', label: 'Voice', kind: 'range', min: 0, max: 1, step: 0.05, show: pct, note: 'The narrator and Ormund.' },
    { k: 'subtitles', label: 'Subtitles', kind: 'choice', of: ON as [boolean, string][], note: 'Spoken lines in Japanese and English.' }] },
  { head: 'Camera', rows: [
    { k: 'sensitivity', label: 'Sensitivity', kind: 'range', min: 0.2, max: 2.5, step: 0.1, show: v => v.toFixed(1), note: 'How quickly the view turns, for mouse and stick alike.' },
    { k: 'invertY', label: 'Invert vertical look', kind: 'choice', of: ON as [boolean, string][], note: 'Push up to look down.' }] },
];

export const STATS: { k: 'vigor' | 'endurance' | 'strength'; label: string; note: string }[] = [
  { k: 'vigor', label: 'Vigor', note: 'More health' },
  { k: 'endurance', label: 'Endurance', note: 'More stamina' },
  { k: 'strength', label: 'Strength', note: 'Heavier blows' },
];

/** The credits page. Extend freely: a heading and its lines; an array line is [what, who]. */
export const CREDITS: { head?: string; lines: (string | [string, string])[] }[] = [
  { lines: ['KNELL is a small, finished game about a bell that will not stop, and a sea that must not wake.'] },
  { head: 'Voices', lines: [['Narrator', 'VOICEVOX:麒ヶ島宗麟'], ['Ormund, the Bell-Worn, and the dead', 'VOICEVOX:青山龍星']] },
  { head: 'Figures and movement', lines: [['Universal Animation Library, Modular Character Outfits', 'Quaternius (CC0)']] },
  { head: 'Music and sound', lines: [['VSCO 2 Community Edition, recorded orchestra', 'Versilian Studios (CC0)']] },
  { head: 'Engine', lines: [['three.js', 'the three.js authors (MIT)'], ['Rapier physics', 'Dimforge (Apache 2.0)']] },
  { head: 'Lettering', lines: [['Cormorant Garamond', 'The Cormorant Project Authors (OFL)'], ['EB Garamond', 'The EB Garamond Project Authors (OFL)'], ['Shippori Mincho', 'The Shippori Mincho Project Authors (OFL)']] },
];

/** a line for the dark while the abbey loads */
export const OMENS = ['While the bell sounds, the sea stands back.', 'No bell was ever rung for you.', 'He stopped tolling for the dead, and began to keep them.', 'What the tide returns, it has not forgiven.'];
export const BANNERS = {
  death: { en: 'UNMOURNED', ja: '弔われず', total: 4.6 }, victory: { en: 'THE KNELL IS RUNG', ja: '弔鐘、鳴り渡る', total: 6.5 }, vigil: { en: 'VIGIL KEPT', ja: '', total: 3.4 }, recovered: { en: 'RITES RECLAIMED', ja: '', total: 3.2 },
} as const;
