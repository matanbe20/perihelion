import { describe, expect, it } from 'vitest';
import { moonLBR, moonGeocentric } from '../src/astro/moon';
import { planetPosition, planetAtUT } from '../src/astro/planets';
import { fromJD, fromDate, tt, utc, toDate } from '../src/astro/time';
import { findEclipse, solarAt } from '../src/astro/eclipses';
import { AU, R2D, angle, len, sub, GM_SUN, DAY, V3, mod, cross, dot } from '../src/astro/vec';
import { fromState, lambert, position, solveKepler, fromPerihelion } from '../src/astro/kepler';
import { MISSIONS, legMiss, missionPosition } from '../src/astro/missions';
import { satPosition } from '../src/astro/satellites';
import { bodyFrame } from '../src/astro/rotation';

const geo = (id: string, ut: number) => sub(planetAtUT(id, ut), planetAtUT('earth', ut));
const sunDir = (ut: number) => sub([0, 0, 0], planetAtUT('earth', ut));

describe('moon', () => {
  it('matches the worked example in Meeus ch. 47', () => {
    const [l, b, r] = moonLBR(fromJD(2448724.5));
    expect(mod(l, 360)).toBeCloseTo(133.162655, 4); expect(b).toBeCloseTo(-3.229126, 4); expect(r).toBeCloseTo(368409.7, 0);
  });
});
describe('eclipses against NASA canon', () => {
  const cases: [string, number, number, number, string][] = [ // date, UT, lat, lon
    ['2017-08-21', utc(2017, 8, 21, 18, 25, 32), 36.97, -87.67, 'Total'], ['2024-04-08', utc(2024, 4, 8, 18, 17, 16), 25.29, -104.14, 'Total'],
    ['2023-10-14', utc(2023, 10, 14, 17, 59, 29), 11.37, -83.1, 'Annular'], ['2027-08-02', utc(2027, 8, 2, 10, 6, 41), 25.5, 33.18, 'Total'], ['1999-08-11', utc(1999, 8, 11, 11, 3, 4), 45.08, 24.3, 'Total']];
  for (const [n, t, lat, lon, kind] of cases) it(n, () => {
    const e = findEclipse(t - 10, 'solar')!; console.log(n, toDate(e.t).toISOString(), e.kind, e.lat!.toFixed(2), e.lon!.toFixed(2), e.mag.toFixed(4));
    expect(Math.abs(e.t - t) * 1440).toBeLessThan(2); expect(e.kind).toBe(kind); expect(Math.abs(e.lat! - lat)).toBeLessThan(0.6); expect(Math.abs(e.lon! - lon)).toBeLessThan(0.8);
  });
  it('finds the 2025-03-14 total lunar eclipse', () => {
    const e = findEclipse(utc(2025, 3, 1), 'lunar')!; console.log(toDate(e.t).toISOString(), e.mag);
    expect(Math.abs(e.t - utc(2025, 3, 14, 6, 58, 47)) * 1440).toBeLessThan(3); expect(e.kind).toBe('Total'); expect(e.mag).toBeCloseTo(1.178, 1);
  });
});
describe('planets', () => {
  it('great conjunction 2020-12-21: Jupiter and Saturn ~0.1 deg apart', () => { const a = angle(geo('jupiter', utc(2020, 12, 21, 18)), geo('saturn', utc(2020, 12, 21, 18))) * R2D; console.log('JS sep', a); expect(a).toBeLessThan(0.2); });
  it('Venus transits the Sun 2012-06-06 and Mercury 2019-11-11', () => {
    const v = angle(geo('venus', utc(2012, 6, 6, 1, 30)), sunDir(utc(2012, 6, 6, 1, 30))) * R2D, m = angle(geo('mercury', utc(2019, 11, 11, 15, 20)), sunDir(utc(2019, 11, 11, 15, 20))) * R2D;
    console.log('transit sep', v, m); expect(v).toBeLessThan(0.262); expect(v).toBeGreaterThan(0.1); expect(m).toBeLessThan(0.05);
  });
  it('is continuous across the fit boundaries', () => { for (const p of ['mercury', 'earth', 'jupiter', 'saturn', 'neptune', 'pluto']) for (const T of [-2, 0.5]) { const t = T * 36525; expect(len(sub(planetPosition(p, t - 1e-4), planetPosition(p, t + 1e-4)))).toBeLessThan(2000); } });
  it('Mars closest approach Aug 2003 = 0.3727 AU', () => expect(len(geo('mars', utc(2003, 8, 27, 9, 51))) / AU).toBeCloseTo(0.3727, 3));
  it('round-trips dates', () => expect(Math.abs(fromDate(toDate(1234.5678)) - 1234.5678)).toBeLessThan(1e-7));
});
describe('orbits', () => {
  it('solves Kepler for eccentric and hyperbolic cases', () => { for (const e of [0.01, 0.5, 0.967, 0.9992]) for (let M = -3; M < 3.1; M += 0.37) { const E = solveKepler(M, e); expect(E - e * Math.sin(E)).toBeCloseTo(M, 9); } const H = solveKepler(5, 1.2); expect(1.2 * Math.sinh(H) - H).toBeCloseTo(5, 9); });
  it('state/elements/Lambert agree', () => {
    const r1: V3 = [AU, 0, 0], v: V3 = [3, 33, 2], el = fromState(r1, v), n = Math.sqrt(GM_SUN / el.a ** 3); const dt = 120 * DAY;
    const r2 = position({ ...el, M: el.M + n * dt }), w = lambert(r1, r2, dt); expect(len(sub(w, v))).toBeLessThan(1e-5);
  });
  it('mission legs join their encounters', () => { for (const m of MISSIONS) { console.log(m.name, legMiss(m).map((x) => x.toFixed(0) + 'km').join(' '), m.legs.map((l) => l.el.e.toFixed(2)).join(' ')); for (const x of legMiss(m)) expect(x).toBeLessThan(5000); } });
  it('Voyager 1 recedes at ~17 km/s and is ~172 AU out in Dec 2026', () => { const m = MISSIONS[0], a = missionPosition(m, utc(2026, 12, 1))!, b = missionPosition(m, utc(2026, 12, 2))!; console.log('V1', len(a) / AU, len(sub(b, a)) / DAY); expect(len(sub(b, a)) / DAY).toBeCloseTo(17, 0); });
  it("Halley's next perihelion is mid-2061", () => { const f = fromPerihelion(0.58598, 0.967183, 162.26, 58.42, 111.33, fromJD(2446470.96)); let best = 1e99, bt = 0; for (let t = utc(2060, 1, 1); t < utc(2063, 1, 1); t += 1) { const r = len(position(f(t))); if (r < best) { best = r; bt = t; } } console.log('Halley', toDate(bt).toISOString()); expect(Math.abs(bt - utc(2061, 7, 28))).toBeLessThan(40); });
  it('Galilean moons keep the Laplace resonance', () => { // Io, Europa, Ganymede are never all aligned
    const f = bodyFrame('jupiter', 0)!, E = cross(f.P, f.X); for (let t = 0; t < 4000; t += 97.3) { const L = ['io', 'europa', 'ganymede'].map((m) => { const p = satPosition(m, 'jupiter', t), g = bodyFrame('jupiter', 0)!; return Math.atan2(dot(p, E), dot(p, g.X)) * R2D; }); const x = mod(L[0] - 3 * L[1] + 2 * L[2], 360); expect(Math.abs(x - 180)).toBeLessThan(6); } });
  it('Moon prime meridian faces Earth within libration', () => { for (let t = 0; t < 300; t += 7) { const f = bodyFrame('moon', t)!, m = moonGeocentric(tt(t)); expect(angle(f.X, [-m[0], -m[1], -m[2]]) * R2D).toBeLessThan(11); } });
});
