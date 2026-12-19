import { Ambient } from './audio';

/** Any audio file dropped into /music is picked up here, no code change needed. */
const FILES = import.meta.glob('../music/*.{mp3,m4a,ogg,opus,wav,flac}', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const FADE = 5, VOLUME = 0.5;
interface Track { name: string; url: string; tags: string[] }
interface Deck { track: Track; el: HTMLAudioElement; gain: GainNode; done: boolean }

/** tracks for a place: the first matching tag wins, then untagged tracks, then anything at all */
export function poolFor<T extends { tags: string[] }>(tracks: T[], place: string[]): T[] {
  for (const p of place) { const m = tracks.filter((t) => t.tags.includes(p)); if (m.length) return m; }
  const free = tracks.filter((t) => !t.tags.length); return free.length ? free : tracks;
}
export function tagsOf(file: string, known: Set<string>) { return file.toLowerCase().replace(/\.\w+$/, '').split(/[^a-z0-9]+/).map((w) => (w === 'planet' ? 'planets' : w)).filter((w) => known.has(w)); }

/** Recorded music matched to where the camera is, with long crossfades. Falls back to the generated score when /music is empty. */
export class Music {
  on = false; private tracks: Track[]; private ambient = new Ambient(); private ctx?: AudioContext; private deck: Deck | null = null; private place: string[] = []; private since = 0; private last = '';
  constructor(ids: string[]) { const known = new Set([...ids, 'planets', 'deep']); this.tracks = Object.entries(FILES).map(([p, url]) => { const name = p.split('/').pop()!; return { name, url, tags: tagsOf(name, known) }; }); }
  get playing() { return this.deck?.track.name ?? null; }
  toggle(): boolean {
    this.on = !this.on; if (!this.tracks.length) { this.ambient.toggle(); return this.on; }
    if (this.on) { this.ctx ??= new AudioContext(); void this.ctx.resume(); this.next(); } else { this.fadeOut(1.2); this.deck = null; } return this.on;
  }
  /** On by default: starts now if the browser allows it, otherwise on the first click, tap or key. A visitor who mutes stays muted. */
  autoStart(changed: () => void) {
    if (localStorage.getItem('music') === 'off') return; const ev = ['pointerdown', 'pointerup', 'keydown'] as const, done = () => ev.forEach((e) => removeEventListener(e, go, true));
    const go = (e: Event) => { if (this.on || localStorage.getItem('music') === 'off') return done(); const k = (e as KeyboardEvent).key; if ((e.target as Element | null)?.closest?.('[data-act=sound]') || k === 'm' || k === 'M') return; if (navigator.userActivation && !navigator.userActivation.isActive) return; done(); this.toggle(); changed(); }; // the button and M do their own toggling
    ev.forEach((e) => addEventListener(e, go, true)); const c = (this.ctx = new AudioContext()), early = () => { if (c.state !== 'running') return; c.onstatechange = null; done(); if (!this.on && localStorage.getItem('music') !== 'off') { this.toggle(); changed(); } }; c.onstatechange = early; early();
  }
  /** most specific place first, e.g. ['io', 'jupiter', 'planets']; waits a few seconds so quick hops do not restart the music */
  at(place: string[]) {
    const k = place.join(); if (k !== this.place.join()) { this.place = place; this.since = performance.now(); return; }
    if (this.on && this.deck && performance.now() - this.since > 3000 && !poolFor(this.tracks, place).includes(this.deck.track)) this.next();
  }
  private fadeOut(s: number) { const d = this.deck; if (!d || !this.ctx) return; d.done = true; const g = d.gain.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + s); setTimeout(() => { d.el.pause(); d.el.removeAttribute('src'); d.el.load(); d.gain.disconnect(); }, s * 1000 + 200); }
  private next() {
    const c = this.ctx!, pool = poolFor(this.tracks, this.place); if (!pool.length) { this.deck = null; if (this.on && !this.ambient.on) this.ambient.toggle(); return; }
    const pick = pool.filter((t) => t.name !== this.last), list = pick.length ? pick : pool, track = list[Math.floor(Math.random() * list.length)]; this.last = track.name; const first = !this.deck; this.fadeOut(FADE);
    const el = new Audio(track.url), gain = c.createGain(); gain.gain.value = 0; c.createMediaElementSource(el).connect(gain).connect(c.destination); const d: Deck = (this.deck = { track, el, gain, done: false });
    el.addEventListener('playing', () => { const t = c.currentTime; gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(VOLUME, t + (first ? 2 : FADE)); }, { once: true });
    el.addEventListener('timeupdate', () => { if (!d.done && this.on && el.duration - el.currentTime < Math.min(FADE, el.duration / 4)) this.next(); });
    el.addEventListener('ended', () => { if (!d.done && this.on) this.next(); });
    el.addEventListener('error', () => { if (d.done) return; d.done = true; console.warn('could not play', track.name); this.tracks = this.tracks.filter((x) => x !== track); if (this.on) { this.deck = null; this.next(); } });
    void el.play().catch(() => {});
  }
}
