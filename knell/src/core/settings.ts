/** User options, persisted locally. Systems subscribe and react immediately. */
export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export interface Settings { quality: Quality; master: number; music: number; sfx: number; voice: number; sensitivity: number; invertY: boolean; shake: number; subtitles: boolean }
export const DEFAULTS: Settings = { quality: 'high', master: 0.9, music: 0.8, sfx: 1, voice: 1, sensitivity: 1, invertY: false, shake: 1, subtitles: true };
type Fn = (s: Settings, changed: keyof Settings | null) => void;
class Store {
  v: Settings = { ...DEFAULTS }; private f = new Set<Fn>();
  constructor() { try { Object.assign(this.v, JSON.parse(localStorage.getItem('knell.settings') ?? '{}')); } catch { /* private mode or damaged data: defaults */ } }
  set<K extends keyof Settings>(k: K, v: Settings[K]) { this.v[k] = v; try { localStorage.setItem('knell.settings', JSON.stringify(this.v)); } catch { /* not persisted */ } this.f.forEach(f => f(this.v, k)); }
  on(f: Fn) { this.f.add(f); f(this.v, null); return () => { this.f.delete(f); }; }
}
export const settings = new Store();
