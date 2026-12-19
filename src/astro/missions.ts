import { V3, AU, GM_SUN, sub, len, mul, add, radec } from './vec';
import { Elements, atAnomaly, basis, fromState, lambert, solveKepler } from './kepler';
import { planetPosition } from './planets';
import { tt, utc } from './time';
import { DAY } from './vec';

export interface Waypoint { t: number; body?: string; pos?: V3; label: string }
export interface Leg { t0: number; t1: number; el: Elements; B: [V3, V3]; n: number; r0: V3; c0: V3; c1: V3 }
export interface Mission { id: string; name: string; color: string; about: string; way: Waypoint[]; legs: Leg[]; end: number }

const at = (au: number, raH: number, dec: number): V3 => mul(radec(raH * 15, dec), au * AU);
const END = utc(2025, 1, 1);
const DEF: Omit<Mission, 'legs' | 'end'>[] = [
  { id: 'voyager1', name: 'Voyager 1', color: '#ffd27a', about: 'The most distant human-made object. It crossed the heliopause into interstellar space on 25 August 2012.', way: [
    { t: utc(1977, 9, 5, 12, 56), body: 'earth', label: 'Launch' }, { t: utc(1979, 3, 5, 12, 5), body: 'jupiter', label: 'Jupiter flyby' }, { t: utc(1980, 11, 12, 23, 46), body: 'saturn', label: 'Saturn and Titan flyby' }, { t: END, pos: at(165.9, 17.26, 12.3), label: 'Interstellar space' }] },
  { id: 'voyager2', name: 'Voyager 2', color: '#8fd0ff', about: 'The only spacecraft to visit Uranus and Neptune, riding an alignment of the outer planets that recurs about every 175 years.', way: [
    { t: utc(1977, 8, 20, 14, 29), body: 'earth', label: 'Launch' }, { t: utc(1979, 7, 9, 22, 29), body: 'jupiter', label: 'Jupiter flyby' }, { t: utc(1981, 8, 26, 3, 24), body: 'saturn', label: 'Saturn flyby' }, { t: utc(1986, 1, 24, 17, 59), body: 'uranus', label: 'Uranus flyby' }, { t: utc(1989, 8, 25, 3, 56), body: 'neptune', label: 'Neptune and Triton flyby' }, { t: END, pos: at(138.9, 20.1, -59.4), label: 'Interstellar space' }] },
  { id: 'pioneer10', name: 'Pioneer 10', color: '#ff9d7a', about: 'First spacecraft through the asteroid belt and first to reach Jupiter. Last signal received 23 January 2003.', way: [
    { t: utc(1972, 3, 3, 1, 49), body: 'earth', label: 'Launch' }, { t: utc(1973, 12, 4, 2, 26), body: 'jupiter', label: 'First Jupiter flyby' }, { t: END, pos: at(138.4, 5.22, 26.0), label: 'Silent, outbound' }] },
  { id: 'newhorizons', name: 'New Horizons', color: '#a8f0c6', about: 'Crossed the Solar System in nine and a half years to take the first close images of Pluto.', way: [
    { t: utc(2006, 1, 19, 19, 0), body: 'earth', label: 'Launch' }, { t: utc(2007, 2, 28, 5, 43), body: 'jupiter', label: 'Jupiter gravity assist' }, { t: utc(2015, 7, 14, 11, 49), body: 'pluto', label: 'Pluto flyby' }, { t: END, pos: at(60.4, 19.33, -20.4), label: 'Kuiper Belt' }] },
  { id: 'cassini', name: 'Cassini–Huygens', color: '#e6b3ff', about: 'Used four gravity assists to reach Saturn, orbited it for 13 years, and landed the Huygens probe on Titan.', way: [
    { t: utc(1997, 10, 15, 8, 43), body: 'earth', label: 'Launch' }, { t: utc(1998, 4, 26, 13, 45), body: 'venus', label: 'Venus flyby 1' }, { t: utc(1999, 6, 24, 20, 30), body: 'venus', label: 'Venus flyby 2' }, { t: utc(1999, 8, 18, 3, 28), body: 'earth', label: 'Earth flyby' }, { t: utc(2000, 12, 30, 10, 5), body: 'jupiter', label: 'Jupiter flyby' }, { t: utc(2004, 7, 1, 2, 48), body: 'saturn', label: 'Saturn orbit insertion' }] },
];
/** Patched conics: each leg is the exact solar orbit (Lambert arc) joining two dated encounters */
export const MISSIONS: Mission[] = DEF.map((m) => {
  const P = m.way.map((w) => w.pos ?? planetPosition(w.body!, tt(w.t)));
  const legs: Leg[] = [];
  for (let k = 0; k + 1 < P.length; k++) {
    const t0 = m.way[k].t, t1 = m.way[k + 1].t, v = lambert(P[k], P[k + 1], (t1 - t0) * DAY), el = fromState(P[k], v), B = basis(el), n = Math.sqrt(GM_SUN / Math.abs(el.a) ** 3) * DAY;
    const leg: Leg = { t0, t1, el, B, n, r0: P[k], c0: [0, 0, 0], c1: [0, 0, 0] };
    leg.c0 = sub(P[k], raw(leg, t0)); leg.c1 = sub(P[k + 1], raw(leg, t1)); legs.push(leg);
  }
  return { ...m, legs, end: m.way.at(-1)!.body ? m.way.at(-1)!.t : Infinity };
});
function raw(l: Leg, t: number): V3 { return atAnomaly(l.el, solveKepler(l.el.M + l.n * (t - l.t0), l.el.e), l.B); }
export function missionPosition(m: Mission, ut: number): V3 | null {
  if (ut < m.legs[0].t0 || ut > m.end) return null;
  const l = m.legs.find((q) => ut <= q.t1) ?? m.legs[m.legs.length - 1], s = Math.min(1, (ut - l.t0) / (l.t1 - l.t0));
  return add(raw(l, ut), add(mul(l.c0, 1 - s), mul(l.c1, s)));
}
export const legMiss = (m: Mission) => m.legs.map((l) => len(l.c1));
