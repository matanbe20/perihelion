import { type V3, AU, C_KMS, DAY, GM_SUN, add, cross, dot, len, mod, mul, norm, sub, TAU, OBLIQ } from './astro/vec';
import { type Elements, atAnomaly, basis, position, solveKepler } from './astro/kepler';
import { planetElements, planetPosition } from './astro/planets';
import { moonGeocentric } from './astro/moon';
import { SATS, satElements, satNormal, satPosition, satToEcl } from './astro/satellites';
import { type Frame, bodyFrame, lockedFrame, simpleFrame } from './astro/rotation';
import { tt } from './astro/time';
import { MISSIONS, missionPosition } from './astro/missions';
import { BODIES, type BodyDef, G } from './data/bodies';

export const UNIT = 1000; // km per scene unit
export type ScaleMode = 'true' | 'big' | 'lineup';

export class Body {
  pos: V3 = [0, 0, 0]; rel: V3 = [0, 0, 0]; frame: Frame = { X: [1, 0, 0], P: [0, 0, 1] };
  dpos: V3 = [0, 0, 0]; drad = 1; active = true; parent: Body | null = null; kids: Body[] = [];
  // per-frame view data
  dist = 1; px = 0; vx = 0; vy = 0; front = false;
  constructor(public def: BodyDef) {}
  get id() { return this.def.id; }
}
const craft = (id: string, name: string, accent: string, type: string, blurb: string, radius: number, parent?: string): BodyDef => ({ id, name, kind: 'craft', accent, type, blurb, radius, parent, mass: 0, temp: '', shade: 'rock' });
const CRAFT: BodyDef[] = [
  craft('iss', 'ISS', '#bfe3ff', 'Crewed station in low Earth orbit', 'Circles Earth every 93 minutes at 7.7 km/s, 420 km up. Continuously crewed since November 2000. The orbit’s height and tilt are real; its position along the orbit is not live tracking. Model enlarged 120 times.', 6.5, 'earth'),
  craft('jwst', 'James Webb', '#ffd98a', 'Infrared observatory at Sun–Earth L2', 'Loops around a balance point 1.5 million km beyond Earth, always keeping its sunshield between the mirrors and the Sun, Earth and Moon. Model greatly enlarged.', 11, 'earth'),
  ...MISSIONS.map((m) => craft(m.id, m.name, m.color, 'Interplanetary spacecraft', m.about + ' Path computed as gravity-assist arcs between its real encounter dates. Model greatly enlarged.', 11)),
];
const ISS = { a: 6798, n: 360 * 15.4954, inc: 51.64 * Math.PI / 180, node: -4.98 };
const L2_FROM = new Date(Date.UTC(2022, 0, 24)).getTime() / 86400000 + 2440587.5 - 2451545, ISS_FROM = -406;

// Line-up mode: where each world stands, left to right, by true relative size
const ROW = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];

export class Sim {
  bodies: Body[] = []; map = new Map<string, Body>(); ut = 0; mode: ScaleMode = 'true'; blend: Record<'big' | 'lineup', number> = { big: 0, lineup: 0 };
  private row = new Map<string, V3>();
  constructor() {
    for (const d of [...BODIES, ...CRAFT]) { const b = new Body(d); this.bodies.push(b); this.map.set(d.id, b); }
    for (const b of this.bodies) if (b.def.parent) { b.parent = this.map.get(b.def.parent)!; b.parent.kids.push(b); }
    let x = 0; const R = (id: string) => this.map.get(id)!.def.radius / UNIT;
    for (const id of ROW) { const r = R(id), w = id === 'saturn' ? r * 2.35 : r; x += w + (x ? 7 : 0); this.row.set(id, [x, 0, 0]); x += w; }
    const mid = this.row.get('saturn')![0] * 0.72; for (const v of this.row.values()) v[0] -= mid;
    this.row.set('sun', [-mid - R('sun') - 26, 0, 0]);
  }
  get(id: string) { return this.map.get(id)!; }
  earthMoon(t: number): V3 { return moonGeocentric(t); }

  /** physical position relative to the parent (or the Sun) in km */
  relPosition(b: Body, ut: number): V3 | null {
    const d = b.def, t = tt(ut);
    if (d.id === 'sun') return [0, 0, 0];
    if (d.id === 'moon') return moonGeocentric(t);
    if (SATS[d.id]) return satPosition(d.id, d.parent!, ut);
    if (d.elements) return position(d.elements(t));
    if (d.id === 'iss') { if (ut < ISS_FROM) return null; const el: Elements = { a: ISS.a, e: 0.0003, i: ISS.inc, node: mod(ISS.node * ut, 360) * Math.PI / 180, peri: 0, M: mod(ISS.n * ut, 360) * Math.PI / 180 }; return satToEcl('earth', position(el), ut); }
    if (d.id === 'jwst') { if (ut < L2_FROM) return null; const u = norm(planetPosition('earth', t)), w: V3 = norm(cross([0, 0, 1], u)), a = (TAU * ut) / 179; return add(mul(u, 1.5e6), add(mul(w, 6e5 * Math.cos(a)), [0, 0, 3.6e5 * Math.sin(a)])); }
    const m = MISSIONS.find((q) => q.id === d.id); if (m) return missionPosition(m, ut);
    return planetPosition(d.id, t);
  }
  frameOf(b: Body, ut: number): Frame {
    const d = b.def, f = bodyFrame(d.id, ut); if (f) return f;
    if (d.parent && SATS[d.id]) return lockedFrame(mul(b.rel, -1), satNormal(d.id, d.parent, ut));
    if (d.id === 'iss') { const i = ISS.inc, O = (mod(ISS.node * ut, 360) * Math.PI) / 180; return lockedFrame(mul(b.rel, -1), satToEcl('earth', [Math.sin(i) * Math.sin(O), -Math.sin(i) * Math.cos(O), Math.cos(i)], ut)); }
    if (d.kind === 'craft') { const e = this.get('earth'); return lockedFrame(sub(d.id === 'jwst' ? [0, 0, 0] : e.pos, b.pos), [0, 0, 1]); }
    const s = d.spin ?? [0, 90, 24]; return simpleFrame(s[0], s[1], s[2], ut);
  }
  // ---- display scaling -------------------------------------------------
  /** enlarged radius (scene units): compressed power law so Earth and Jupiter stay ordered */
  private bigRadius(d: BodyDef) { return d.kind === 'craft' ? (d.radius * 40) / UNIT : d.id === 'sun' ? 22000 : 3600 * Math.pow(Math.max(d.radius, 40) / 6371, 0.46); }
  private moonStretch(parentR: number, parentBig: number, r: number) { const x = r / parentR, y = x < 2.5 ? x : 2.5 * Math.pow(x / 2.5, 0.35); return (y * parentBig) / r; }
  radiusOf(b: Body) { const r = b.def.radius / UNIT, L = this.blend.lineup, B = this.blend.big; if (B <= 0) return r; return Math.exp(Math.log(r) * (1 - B) + Math.log(this.bigRadius(b.def)) * B) * (1 - L) + r * L; }
  /** map an offset from the parent (km) to display units, honouring the current scale blend */
  mapRel(b: Body, rel: V3): V3 {
    const p = b.parent, B = this.blend.big; if (!p || B <= 0) return mul(rel, 1 / UNIT);
    const r = len(rel), k = this.moonStretch(p.def.radius, this.bigRadius(p.def), r); return mul(rel, (1 / UNIT) * (1 - B) + k * B);
  }
  update(ut: number) {
    this.ut = ut; const L = this.blend.lineup;
    for (const b of this.bodies) {
      const r = this.relPosition(b, ut); b.active = !!r; if (!r) { if (b.parent) { b.pos = b.parent.pos; b.dpos = b.parent.dpos; } continue; }
      b.rel = r; b.pos = b.parent ? add(b.parent.pos, r) : r; b.drad = this.radiusOf(b);
      const base = b.parent ? add(b.parent.dpos, this.mapRel(b, r)) : mul(r, 1 / UNIT);
      if (L > 0 && !b.parent) { const q = this.row.get(b.id); b.dpos = q ? [base[0] * (1 - L) + q[0] * L, base[1] * (1 - L) + q[1] * L, base[2] * (1 - L) + q[2] * L] : mul(base, 1 + L * 40); } else b.dpos = base;
      b.frame = this.frameOf(b, ut);
    }
  }
  /** heliocentric-elements of anything that orbits the Sun on a conic */
  helioElements(b: Body, ut: number): Elements | null { const t = tt(ut); if (b.def.elements) return b.def.elements(t); return b.def.kind === 'planet' || b.id === 'pluto' ? planetElements(b.id, t) : null; }
  /** velocity relative to parent, km/s */
  speed(b: Body, ut: number) { const h = b.parent ? 1e-4 : 0.01, a = this.relPosition(b, ut - h), c = this.relPosition(b, ut + h); return a && c ? len(sub(c, a)) / (2 * h * DAY) : 0; }
  sunDistAU(b: Body) { return len(b.pos) / AU; }
  earthDist(b: Body) { return len(sub(b.pos, this.get('earth').pos)); }
  /** illuminated fraction seen from Earth */
  phase(b: Body) { const e = this.get('earth').pos, a = norm(mul(b.pos, -1)), c = norm(sub(e, b.pos)); return (1 + dot(a, c)) / 2; }
}
export const lightTime = (km: number) => km / C_KMS;
export const gravity = (d: BodyDef) => (G * d.mass) / d.radius ** 2 * 1000; // m/s²
export const escape = (d: BodyDef) => Math.sqrt((2 * G * d.mass) / d.radius); // km/s
export const density = (d: BodyDef) => { const a = d.axes ?? [1, 1 - (d.flat ?? 0), 1]; return (d.mass * 1e3) / ((4 / 3) * Math.PI * (d.radius * 1e5) ** 3 * a[0] * a[1] * a[2]); }; // g/cm³

/** Fill `out` with [x,y,z,alpha] (display units, relative to the body) along its orbit. Dense next to the body so it never drifts off its own line. */
export function orbitPath(sim: Sim, b: Body, ut: number, n: number, out: Float32Array): number {
  const put = (k: number, v: V3, a: number) => { const o = k * 4; out[o] = v[0]; out[o + 1] = v[2]; out[o + 2] = -v[1]; out[o + 3] = a; };
  const g = (u: number) => u - (Math.sin(TAU * u) / TAU) * 0.985;
  const L = sim.blend.lineup;
  if (b.id === 'moon' || b.id === 'iss') { // sampled from the full theory, one revolution back
    const P = b.id === 'moon' ? 27.321661 : 360 / ISS.n, me = sim.mapRel(b, b.rel);
    for (let k = 0; k < n; k++) { const f = g(k / (n - 1)), p = sim.relPosition(b, ut - P * f); if (!p) return 0; put(k, sub(sim.mapRel(b, p), me), 1 - f); } return n;
  }
  const sat = SATS[b.id]; const el = sat ? satElements(b.id, tt(ut)) : sim.helioElements(b, ut); if (!el) return 0;
  const B = basis(el), E0 = solveKepler(el.M, el.e), e = el.e;
  const nu0 = e < 1 ? 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E0 / 2), Math.sqrt(1 - e) * Math.cos(E0 / 2)) : 2 * Math.atan(Math.sqrt((e + 1) / (e - 1)) * Math.tanh(E0 / 2));
  const toE = (nu: number) => e < 1 ? 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2)) : 2 * Math.atanh(Math.max(-0.9999999, Math.min(0.9999999, Math.sqrt((e - 1) / (e + 1)) * Math.tan(nu / 2))));
  const conv = (v: V3): V3 => (sat ? sim.mapRel(b, satToEcl(b.def.parent!, v, ut)) : mul(v, 1 / UNIT));
  const me = conv(atAnomaly(el, E0, B));
  if (e < 1) { for (let k = 0; k < n; k++) { const f = g(k / (n - 1)); const v = k === 0 || k === n - 1 ? me : conv(atAnomaly(el, toE(nu0 - TAU * f), B)); put(k, sub(v, me), (1 - f) * (1 - L)); } return n; }
  const lim = Math.acos(-1 / e) * 0.985, h = n >> 1; // open path: both arms of the hyperbola
  for (let k = 0; k < n; k++) { const s = k < h ? -Math.pow(1 - k / h, 2.2) : Math.pow((k - h) / (n - 1 - h), 2.2); const nu = s < 0 ? nu0 + s * Math.max(0, nu0 + lim) : nu0 + s * Math.max(0, lim - nu0); put(k, sub(k === h ? me : conv(atAnomaly(el, toE(nu), B)), me), s < 0 ? 0.9 : 0.35); }
  return n;
}
export { GM_SUN, OBLIQ };
