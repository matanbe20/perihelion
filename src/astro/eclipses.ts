import { V3, R2D, add, dot, len, mul, norm, sub, cross, angle } from './vec';
import { moonGeocentric } from './moon';
import { planetPosition } from './planets';
import { bodyFrame } from './rotation';
import { tt } from './time';

const RE = 6378.137, RM = 1737.4, RS = 695700;
export interface EclipseInfo { t: number; kind: string; mag: number; lat?: number; lon?: number; point?: V3 }

/** Where the Moon's shadow axis passes Earth (or Earth's shadow passes the Moon), all geocentric km */
export function geometry(ut: number) {
  const t = tt(ut), m = moonGeocentric(t), s = mul(planetPosition('earth', t), -1);
  const ax = norm(sub(m, s)); // direction sunlight travels through the Moon
  const along = -dot(m, ax), foot = add(m, mul(ax, along)), miss = len(foot); // closest approach of the solar axis to Earth's centre
  const sd = norm(s), ml = add(m, mul(sd, -dot(m, sd))); // Moon's offset from the anti-solar axis
  return { m, s, ax, foot, miss, lunarMiss: len(ml), lunarSide: dot(m, sd) < 0 };
}
export function subPoint(ut: number, p: V3): [number, number] {
  const f = bodyFrame('earth', ut)!, E = cross(f.P, f.X), n = norm(p);
  const phi = Math.asin(dot(n, f.P)), lat = Math.atan(Math.tan(phi) / (1 - 0.00669438)); // geodetic
  return [lat * R2D, Math.atan2(dot(n, E), dot(n, f.X)) * R2D];
}
/** minimise f around t by golden section */
function minimise(f: (t: number) => number, a: number, b: number) {
  const g = (Math.sqrt(5) - 1) / 2; let c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d);
  while (b - a > 2e-5) { if (fc < fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); } }
  return (a + b) / 2;
}
const elong = (ut: number) => { const g = geometry(ut); return angle(g.m, g.s); };
/** signed sun-moon longitude difference, degrees -180..180 */
const phase = (ut: number) => { const g = geometry(ut); let d = (Math.atan2(g.m[1], g.m[0]) - Math.atan2(g.s[1], g.s[0])) * R2D; d = ((d + 540) % 360) - 180; return d; };
const SYN = 29.530588;
export function phaseAngle(ut: number) { return phase(ut); }

export function solarAt(tNew: number): EclipseInfo | null {
  const t = minimise((x) => geometry(x).miss, tNew - 0.2, tNew + 0.2), g = geometry(t);
  const dm = len(g.m), ds = len(sub(g.m, g.s));
  const pen = RM + (dm * (RS + RM)) / ds; if (g.miss > RE + pen) return null;
  const tca = g.miss < RE ? Math.sqrt(RE * RE - g.miss * g.miss) : 0, point = add(g.foot, mul(g.ax, -tca));
  const d = len(sub(point, g.m)), umbra = RM - (d * (RS - RM)) / ds;
  const [lat, lon] = subPoint(t, point); const central = g.miss < RE * 0.997;
  const angM = RM / d, angS = RS / len(sub(point, g.s));
  return { t, kind: central ? (umbra > 0 ? 'Total' : 'Annular') : 'Partial', mag: central ? angM / angS : Math.max(0, (RE + pen - g.miss) / (2 * RM)), lat, lon, point };
}
export function lunarAt(tFull: number): EclipseInfo | null {
  const t = minimise((x) => geometry(x).lunarMiss, tFull - 0.2, tFull + 0.2), g = geometry(t), dm = len(g.m), ds = len(g.s);
  const umb = (RE - (dm * (RS - RE)) / ds) * 1.02, mag = (umb + RM - g.lunarMiss) / (2 * RM); // 2% atmosphere enlargement (Danjon)
  if (mag < 0.02) return null; return { t, kind: mag >= 1 ? 'Total' : 'Partial', mag };
}
/** scan for the next eclipse after (dir=1) or before (dir=-1) `ut` */
export function findEclipse(ut: number, type: 'solar' | 'lunar', dir: 1 | -1 = 1, filter?: (e: EclipseInfo) => boolean): EclipseInfo | null {
  const target = type === 'solar' ? 0 : 180;
  let d = phase(ut) - target; d = ((d % 360) + 360) % 360; // degrees past target phase
  let t = dir > 0 ? ut + ((360 - d) / 360) * SYN : ut - (d / 360) * SYN;
  for (let k = 0; k < 400; k++) {
    let x = t; for (let j = 0; j < 4; j++) { let e = phase(x) - target; e = ((e + 540) % 360) - 180; x -= (e / 360) * SYN; }
    const r = type === 'solar' ? solarAt(x) : lunarAt(x);
    if (r && (r.t - ut) * dir > 0.02 && (!filter || filter(r))) return r;
    t = x + dir * SYN;
  }
  return null;
}
export { elong };
