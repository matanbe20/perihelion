import { V3, D2R, cross, norm, mod } from './vec';
import { bodyFrame } from './rotation';
import { tt } from './time';
import { Elements, position } from './kepler';
import { eq2ecl } from './vec';

/** a [km], period [d, sidereal], e, inclination to parent's equator [deg], mean longitude from the equator's ascending node at `epoch`, peri longitude, node, node rate deg/yr */
export interface SatDef { a: number; P: number; e: number; inc: number; L0: number; n?: number; peri?: number; periRate?: number; node?: number; nodeRate?: number; epoch?: number; lockPrime?: boolean }
const LIES = 2443000.5 - 2451545, SAT1 = 2411093 - 2451545, SAT4 = 2411368 - 2451545, PSI = 316.5182, OMS = 168.8112;

// Galileans: Lieske E5 mean longitudes (Laplace resonance exact). Saturn: Meeus ch. 46 mean longitudes.
// Remaining moons: JPL mean orbits (size, shape, period and tilt are right; the phase along the orbit is approximate).
export const SATS: Record<string, SatDef> = {
  phobos: { a: 9376, P: 0.31891023, e: 0.0151, inc: 1.075, L0: 92.5, peri: 150.1, periRate: 158.8, node: 207.8, nodeRate: -158.8 },
  deimos: { a: 23458, P: 1.2624407, e: 0.0002, inc: 1.788, L0: 296.2, node: 24.5, nodeRate: -6.6 },
  io: { a: 421800, P: 1.769138, e: 0.0041, inc: 0.036, n: 203.48895579, L0: 106.07719 - PSI, peri: 97.0881 - PSI, periRate: 58.9, epoch: LIES },
  europa: { a: 671100, P: 3.551181, e: 0.0094, inc: 0.466, n: 101.374724735, L0: 175.73161 - PSI, peri: 154.8663 - PSI, periRate: 17.3, node: 219, nodeRate: -11.9, epoch: LIES },
  ganymede: { a: 1070400, P: 7.154553, e: 0.0013, inc: 0.177, n: 50.317609207, L0: 120.55883 - PSI, peri: 188.184 - PSI, periRate: 2.6, node: 63.5, nodeRate: -2.6, epoch: LIES },
  callisto: { a: 1882700, P: 16.689017, e: 0.0074, inc: 0.192, n: 21.571071177, L0: 84.44459 - PSI, peri: 335.2868 - PSI, periRate: 0.67, node: 298.8, nodeRate: -0.64, epoch: LIES },
  mimas: { a: 185540, P: 0.9424218, e: 0.0196, inc: 1.574, n: 381.994497, L0: 127.64 - OMS, peri: 107 - OMS, periRate: 365.5, node: 66.2, nodeRate: -365, epoch: SAT1 },
  enceladus: { a: 238040, P: 1.370218, e: 0.0047, inc: 0.009, n: 262.7319002, L0: 200.317 - OMS, peri: 309 - OMS, periRate: 123.4, epoch: SAT1 },
  tethys: { a: 294670, P: 1.887802, e: 0.0001, inc: 1.091, n: 190.69791226, L0: 285.306 - OMS, node: 111, nodeRate: -72.2, epoch: SAT1 },
  dione: { a: 377420, P: 2.736915, e: 0.0022, inc: 0.028, n: 131.53493193, L0: 254.712 - OMS, peri: 174 - OMS, periRate: 30.8, epoch: SAT1 },
  rhea: { a: 527070, P: 4.5175, e: 0.0010, inc: 0.345, n: 79.6900472, L0: 359.244 - OMS, peri: 276 - OMS, periRate: 10, node: 345, nodeRate: -10, epoch: SAT1 },
  titan: { a: 1221870, P: 15.945421, e: 0.0288, inc: 0.306, n: 22.57697855, L0: 261.1582 - OMS, peri: 275.8 - OMS, periRate: 0.51, node: 28, nodeRate: -0.5, epoch: SAT4 },
  iapetus: { a: 3560840, P: 79.330183, e: 0.0283, inc: 15.47, L0: 201.8, peri: 356, node: 81 },
  miranda: { a: 129900, P: 1.413479, e: 0.0013, inc: 4.338, L0: 311.3, node: 326.4, nodeRate: -20 }, ariel: { a: 190900, P: 2.520379, e: 0.0012, inc: 0.041, L0: 39.5 }, umbriel: { a: 266000, P: 4.144176, e: 0.0039, inc: 0.128, L0: 12.5 },
  titania: { a: 436300, P: 8.705867, e: 0.0011, inc: 0.079, L0: 24.6 }, oberon: { a: 583500, P: 13.463234, e: 0.0014, inc: 0.068, L0: 283.1 },
  proteus: { a: 117647, P: 1.122315, e: 0.0005, inc: 0.075, L0: 117 }, triton: { a: 354759, P: 5.876854, e: 0.00002, inc: 156.885, L0: 352.3, node: 177.6, nodeRate: 0.52 },
  charon: { a: 19596, P: 6.3872304, e: 0.0002, inc: 0, L0: 0, lockPrime: true },
};
const zAxis: V3 = [0, 0, 1];
const poleCache = new Map<string, { t: number; n: V3; m: V3; p: V3 }>();
function equator(parent: string, ut: number) {
  let c = poleCache.get(parent);
  if (!c || Math.abs(c.t - ut) > 365) { const p = bodyFrame(parent, ut)!.P; const n = norm(cross(zAxis, p)); c = { t: ut, p, n, m: cross(p, n) }; poleCache.set(parent, c); }
  return c;
}
/** elements relative to the parent's equator plane */
export function satElements(id: string, t: number): Elements {
  const s = SATS[id], d = t - (s.epoch ?? 0), n = s.n ?? 360 / s.P, yr = d / 365.25, node = (s.node ?? 0) + (s.nodeRate ?? 0) * yr, peri = (s.peri ?? 0) + (s.periRate ?? 0) * yr;
  return { a: s.a, e: s.e, i: s.inc * D2R, node: mod(node, 360) * D2R, peri: mod(peri - node, 360) * D2R, M: mod(s.L0 + n * d - peri, 360) * D2R };
}
export function satToEcl(parent: string, v: V3, ut: number): V3 { const { n, m, p } = equator(parent, ut); return [n[0] * v[0] + m[0] * v[1] + p[0] * v[2], n[1] * v[0] + m[1] * v[1] + p[1] * v[2], n[2] * v[0] + m[2] * v[1] + p[2] * v[2]]; }
/** position relative to parent, J2000 ecliptic, km */
export function satPosition(id: string, parent: string, ut: number): V3 {
  const s = SATS[id];
  if (s.lockPrime) { const f = bodyFrame(parent, ut)!; return [f.X[0] * s.a, f.X[1] * s.a, f.X[2] * s.a]; }
  return satToEcl(parent, position(satElements(id, tt(ut))), ut);
}
export function satNormal(id: string, parent: string, ut: number): V3 {
  const el = satElements(id, tt(ut)), si = Math.sin(el.i);
  return satToEcl(parent, [si * Math.sin(el.node), -si * Math.cos(el.node), Math.cos(el.i)], ut);
}
export const moonPole = (ut: number) => bodyFrame('moon', ut)!.P;
export { eq2ecl };
