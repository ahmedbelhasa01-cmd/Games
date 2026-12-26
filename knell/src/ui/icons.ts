// Every pictogram in the interface, drawn by hand in the manner of an engraved plate: `s` the inked shape with a bone edge, `b` the side
// that catches the light, `h` hatching over the shadow side, `c` lines cut back into the light. A slight displacement keeps edges from being ruled.
const art = (vb: string, body: string, cls = '') => `<svg class="kn-art ${cls}" viewBox="${vb}" aria-hidden="true"><g filter="url(#kn-rough)">${body}</g></svg>`;
export const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="kn-rough" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="1.5" xChannelSelector="R" yChannelSelector="G"/></filter></svg>`;
/** an uneven run of strokes: the hand never repeats itself, but the drawing must */
const run = (y0: number, y1: number, d: number, f: (y: number, j: number, k: number) => string) => { let o = '', i = 0; for (let y = y0; y <= y1; y += d * (0.86 + 0.28 * Math.abs(Math.sin(i * 7.3)))) o += f(+y.toFixed(1), +(Math.sin(i++ * 12.9) * 0.5 + 0.5).toFixed(2), (y - y0) / (y1 - y0)); return o; };
const tilt = (s: string) => `<g transform="rotate(45 50 50)">${s}</g>`;

const SWORD = tilt(`
<path class="s" d="M44.2 81 45.7 4Q46.8-8 50-16 53.2-8 54.3 4L55.8 81Z"/><path class="b" d="M44.2 81 45.7 4Q46.8-8 50-16L50.2 81Z"/>
<path class="c" d="M48.6 78 48.9 20"/><path class="h" d="${run(2, 78, 4.2, (y, j, k) => `M${51 + j * 0.6} ${y}L${(54 + k * 1.1).toFixed(1)} ${(y - 2.6 - j).toFixed(1)}`)}"/><path class="c t" d="M45.4 26.4l1.5.5M45 52l1.9-.8M46 9.5l1.4.6"/>
<path class="b" d="M29.4 80.4Q32.4 78.4 36 80.2L50 79.2 64 80.2Q67.6 78.4 70.6 80.4L71 86Q67.6 88.4 64 86.4L50 87.2 36 86.4Q32.4 88.4 29 86Z"/><path class="c t" d="M33 84.4Q42 85.6 50 84.8T67 84.2M38 82l5 .3M58 81.8l6-.2"/>
<path class="s" d="M46.3 87 47 106H53L53.7 87Z"/><path class="h w" d="${run(90, 105, 2.9, (y, j) => `M46.6 ${y}L53.4 ${(y - 2 - j * 0.6).toFixed(1)}`)}"/>
<path class="b" d="M50 104.6Q57.4 105 57.2 112 56.6 118.6 50 118.8 43.4 118.6 42.8 112 42.6 105 50 104.6Z"/><path class="c" d="M50 108.6Q53.2 108.8 53.2 111.8 53 114.8 50 114.8 47 114.8 46.8 111.8 46.8 108.8 50 108.6Z"/>`);

const GREATSWORD = tilt(`
<path class="s" d="M41 70 41.4 2Q42.6-7 46.4-12L49.6-19 53.2-11.4Q57.6-6.4 58.6 2.6L58.8 22 56.6 24 59 26.4 59 70 63.4 73.4 58.4 77H41.6L36.6 73.2Z"/><path class="b" d="M41 70 41.4 2Q42.6-7 46.4-12L49.6-19 50 77H41.6L36.6 73.2Z"/>
<path class="c" d="M45.4 68 45.6 8M48.2 68V4"/><path class="h" d="${run(0, 68, 4.4, (y, j) => `M${(51.4 + j * 1.2).toFixed(1)} ${y}L${(56 + j * 1.8).toFixed(1)} ${(y - 4 - j * 1.4).toFixed(1)}`)}"/><path class="c t" d="M41.6 16.4l2.6.8M41.4 40l2 .4 1-1M41.6 57l2-.8M44 -4.6l1.6 1"/>
<path class="b" d="M24.6 86.6Q23.4 81.4 28.4 80.4 33 80.4 34.4 83.4L50 76.6 65.6 83.4Q67 80.4 71.6 80.4 76.6 81.4 75.4 86.6 73 91 68.6 89.2 66 89.4 64.4 88.2L50 84 35.6 88.2Q34 89.4 31.4 89.2 27 91 24.6 86.6Z"/><path class="c t" d="M36 85.6 50 80.4 64 85.6M28 85.4q1.8-1.8 3.4 0M68.6 85.4q1.8-1.8 3.4 0"/>
<path class="s" d="M45.4 85.4 46.4 112H53.6L54.6 85.4 50 84Z"/><path class="h w" d="${run(89, 111, 3, (y, j) => `M45.8 ${y}L54.2 ${(y - 2.4 - j * 0.6).toFixed(1)}`)}"/>
<path class="b" d="M42.4 116.6 46 110.8H54L57.6 116.6 50 123.4Z"/><path class="c" d="M46.4 116.4H53.6"/>`);

const PIKE = tilt(`
<path class="s" d="M47.4 30 47.8 122H52.2L52.6 30Z"/><path class="b" d="M47.4 30 47.8 122H49.8V30Z"/><path class="h w" d="${run(47, 57, 2.4, (y, j) => `M47.4 ${y}L52.6 ${(y - 1.8 - j * 0.5).toFixed(1)}`)}${run(86, 94, 2.4, (y, j) => `M47.6 ${y}L52.4 ${(y - 1.8 - j * 0.5).toFixed(1)}`)}"/><path class="c" d="${run(47, 57, 2.4, y => `M47.4 ${y + 1}l2.4-.8`)}${run(86, 94, 2.4, y => `M47.6 ${y + 1}l2.2-.8`)}"/>
<path class="s" d="M50-20Q58.4-5 57.4 10 56.6 18 53 23.4L53.8 40H46.2L47 23.4Q43.4 18 42.6 10 41.6-5 50-20Z"/><path class="b" d="M50-20V40H46.2L47 23.4Q43.4 18 42.6 10 41.6-5 50-20Z"/><path class="h" d="${run(-6, 20, 3.6, (y, j, k) => `M${51.2 + j * 0.4} ${y}L${(55.6 + Math.sin(k * 3) * 1.2 - k * 1.6).toFixed(1)} ${(y - 3 - j).toFixed(1)}`)}"/><path class="c t" d="M44.4 4l2 .6M44 12l1.8-.4"/>
<path class="b" d="M46.6 28.2Q38 27.4 34.2 19 34 32.4 46.4 34.4ZM53.4 28.2Q62 27.4 65.8 19 66 32.4 53.6 34.4Z"/><path class="c t" d="M37 26.4Q41 31 46 31.4M63 26.4Q59 31 54 31.4"/>`);

/** a tear-bottle of blown glass; the HUD slides the `liquid` group down as the chrism is used */
export const VIAL = art('8 0 64 100', `
<defs><clipPath id="kn-vial"><path d="M36.6 17.6 36.2 42Q35.4 52 27.6 60.4 20.6 68.4 21 77.4 22.4 92.4 40 93 57.6 92.4 59 77.4 59.4 68.4 52.4 60.4 44.6 52 43.8 42L43.4 17.6Z"/></clipPath></defs>
<path class="s" d="M34.6 13.6 34.2 42Q33.4 51 25.8 59.2 18.4 67.4 18.8 77.6 20.2 95 40 95.4 59.8 95 61.2 77.6 61.6 67.4 54.2 59.2 46.6 51 45.8 42L45.4 13.6Z"/>
<g clip-path="url(#kn-vial)"><g class="liquid"><path class="fluid" d="M14 40Q28 38.6 40 40.2T66 39.8V98H14Z"/><path class="c t" d="${run(62, 90, 3.4, (y, j, k) => `M${(47 + j * 2 + Math.abs(k - 0.5) * 6).toFixed(1)} ${y}L60 ${(y - 6 - j).toFixed(1)}`)}"/></g></g>
<path class="h g" d="M24.6 73Q25.4 66.4 30.6 61M24.2 79.6 24.8 82.4M38 24V38"/>
<path class="b" d="M29.8 9.8Q31 6.8 40 6.8T50.2 9.8L49.6 14.6Q45 16 40 16T30.4 14.6Z"/><path class="c t" d="M32.6 12.4Q40 14.2 47.4 12.4"/>
<path class="b" d="M34.8 7.2 35.8.8Q40-.6 44.2.8L45.2 7.2Q40 8.4 34.8 7.2Z"/><path class="c t" d="M38 1.6v4M41.6 1.4v4.2"/>
<path class="b" d="M33.6 30.4Q40 32.6 46.4 30.4L46.6 34.6Q40 36.8 33.4 34.6Z"/><path class="c t" d="M34.6 33.4l2-2.2M38 34.4l2-2.4M41.4 34.4l2-2.4"/><path class="h g" d="M46 33.6Q50 38 51.6 44.4"/><path class="b" d="M48.8 43.8 54.2 43 55.8 51.6 50.4 52.6Z"/><path class="c t" d="M51 46.4l2.6-.4M51.4 49l2.6-.4"/>`, 'vial');

/** an old struck obol: uneven flan, beaded border, a long cross with pellets in the quarters */
const pellet = (x: number, y: number, r = 3.6) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0-${2 * r} 0Z`;
export const OBOL = art('0 0 100 100', `
<path class="b" d="M50 4Q67.4 2.4 80.8 15 95.6 27.4 95.2 49 96.6 69.8 82.8 82.8 70.4 96.8 50.4 95.6 29.6 96.4 17 83 3.2 71 4.6 50.4 3.6 31.2 16.6 17.4 24 9 33.4 6.8L37 14.6 41.4 4.8Q45 4 50 4Z"/>
<path class="i" d="${Array.from({ length: 22 }, (_, i) => { const a = (i / 22) * Math.PI * 2 + 0.14, r = 36.5; return pellet(+(50 + Math.cos(a) * r).toFixed(1), +(50 + Math.sin(a) * r).toFixed(1), 1.9 + (i % 3) * 0.25); }).join('')}"/>
<path class="i" d="M47.2 47V30.4L41 22.6Q50 26.4 59.4 22.4L53 30.4 52.8 47 69.6 47.2 77.4 41Q73.6 50 77.6 59.2L69.6 53 53 53.2 52.8 69.8 59 77.4Q50 73.8 40.6 77.6L47.2 69.8V53L30.4 52.8 22.6 59Q26.4 50 22.4 40.8L30.4 47Z"/>
<path class="i" d="${[[37, 37], [63, 37], [37, 63], [63, 63]].map(([x, y]) => pellet(x, y, 4.4)).join('')}"/>`, 'coin');

const W: Record<string, string> = { sword: art('0 0 100 100', SWORD), greatsword: art('0 0 100 100', GREATSWORD), pike: art('0 0 100 100', PIKE) };
export const weaponIcon = (id: string) => W[id] ?? W.sword;

// ---- input glyphs
export type Device = 'kb' | 'pad';
const key = (s: string) => `<kbd class="kn-key${s.length > 1 ? ' wide' : ''}">${s}</kbd>`;
const mouse = (part: 'l' | 'r' | 'm' | '') => `<svg class="kn-mouse" viewBox="0 0 24 32" aria-label="${{ l: 'Left mouse button', r: 'Right mouse button', m: 'Mouse wheel', '': 'Mouse' }[part]}"><path class="o" d="M12 1.5C5.6 1.5 2 6 2 12V20C2 26 5.6 30.5 12 30.5S22 26 22 20V12C22 6 18.4 1.5 12 1.5Z"/>${part === 'l' ? '<path class="f" d="M11.2 3.2V13H3.6V12C3.6 7 6.4 3.5 11.2 3.2Z"/>' : part === 'r' ? '<path class="f" d="M12.8 3.2V13H20.4V12C20.4 7 17.6 3.5 12.8 3.2Z"/>' : ''}<path class="o" d="M2 13.6H22M12 1.5V13.6"/>${part === 'm' ? '<rect class="f" x="9.8" y="6" width="4.4" height="9" rx="2.2"/>' : ''}</svg>`;
const face = (s: string) => `<kbd class="kn-pad face">${s}</kbd>`, shoulder = (s: string) => `<kbd class="kn-pad shoulder">${s}</kbd>`, stick = (s: string, press = false) => `<kbd class="kn-pad stick${press ? ' press' : ''}">${s}</kbd>`;
const dpad = (d: 'x' | '') => `<svg class="kn-dpad" viewBox="0 0 32 32" aria-label="Directional pad"><path class="o" d="M11.5 2.5H20.5V11.5H29.5V20.5H20.5V29.5H11.5V20.5H2.5V11.5H11.5Z"/>${d === 'x' ? '<path class="f" d="M5 16 10 12.6V19.4ZM27 16 22 12.6V19.4Z"/>' : ''}</svg>`;
export const G = { key, mouse, face, shoulder, stick, dpad };
