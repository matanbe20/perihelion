import { V3, D2R, TAU, GM_SUN, DAY, AU, mod, len, dot, cross, sub, mul, add } from './vec';

/** Osculating elements: a in km (negative when hyperbolic), angles in radians, M the mean anomaly now */
export interface Elements { a: number; e: number; i: number; node: number; peri: number; M: number }

export function solveKepler(M: number, e: number): number {
  if (e < 1) {
    M = mod(M + Math.PI, TAU) - Math.PI;
    let E = e < 0.8 ? M + e * Math.sin(M) : Math.sign(M || 1) * Math.PI * (Math.abs(M) < 1e-12 ? 0 : 1);
    if (e >= 0.8) E = M + Math.sign(M) * e * Math.min(1, Math.cbrt(6 * Math.abs(M)) || 0);
    for (let k = 0; k < 40; k++) { const f = E - e * Math.sin(E) - M, d = 1 - e * Math.cos(E); let dE = f / d; if (dE > 1) dE = 1; if (dE < -1) dE = -1; E -= dE; if (Math.abs(dE) < 1e-12) break; }
    return E;
  }
  let H = Math.asinh(M / e);
  for (let k = 0; k < 50; k++) { const dH = (e * Math.sinh(H) - H - M) / (e * Math.cosh(H) - 1); H -= dH; if (Math.abs(dH) < 1e-12) break; }
  return H;
}

/** Perifocal basis vectors P (to periapsis) and Q */
export function basis(el: Elements): [V3, V3] {
  const cO = Math.cos(el.node), sO = Math.sin(el.node), ci = Math.cos(el.i), si = Math.sin(el.i), cw = Math.cos(el.peri), sw = Math.sin(el.peri);
  return [[cO * cw - sO * sw * ci, sO * cw + cO * sw * ci, sw * si], [-cO * sw - sO * cw * ci, -sO * sw + cO * cw * ci, cw * si]];
}
export function atAnomaly(el: Elements, E: number, B = basis(el)): V3 {
  const [P, Q] = B; let x: number, y: number;
  if (el.e < 1) { x = el.a * (Math.cos(E) - el.e); y = el.a * Math.sqrt(1 - el.e * el.e) * Math.sin(E); }
  else { x = el.a * (Math.cosh(E) - el.e); y = -el.a * Math.sqrt(el.e * el.e - 1) * Math.sinh(E); }
  return [P[0] * x + Q[0] * y, P[1] * x + Q[1] * y, P[2] * x + Q[2] * y];
}
export const position = (el: Elements): V3 => atAnomaly(el, solveKepler(el.M, el.e));

/** Elements of a small body from perihelion distance (AU), e, i, node, peri (deg) and perihelion epoch (days since J2000) */
export function fromPerihelion(q: number, e: number, i: number, node: number, peri: number, T: number) {
  const a = (q * AU) / (1 - e), n = Math.sqrt(GM_SUN / Math.abs(a) ** 3) * DAY;
  return (t: number): Elements => ({ a, e, i: i * D2R, node: node * D2R, peri: peri * D2R, M: n * (t - T) });
}
export function fromMeanAnomaly(aAU: number, e: number, i: number, node: number, peri: number, M0: number, epoch: number) {
  const a = aAU * AU, n = Math.sqrt(GM_SUN / a ** 3) * DAY;
  return (t: number): Elements => ({ a, e, i: i * D2R, node: node * D2R, peri: peri * D2R, M: M0 * D2R + n * (t - epoch) });
}

/** State vector -> elements (heliocentric by default) */
export function fromState(r: V3, v: V3, gm = GM_SUN): Elements {
  const R = len(r), h = cross(r, v), H = len(h), v2 = dot(v, v), a = 1 / (2 / R - v2 / gm);
  const ev = sub(mul(cross(v, h), 1 / gm), mul(r, 1 / R)), e = len(ev), i = Math.acos(h[2] / H);
  const nx = -h[1], ny = h[0], node = Math.atan2(ny, nx), N: V3 = [Math.cos(node), Math.sin(node), 0];
  const hh = mul(h, 1 / H), peri = Math.atan2(dot(cross(N, ev), hh), dot(N, ev));
  const nu = Math.atan2(dot(cross(ev, r), hh), dot(ev, r));
  let M: number;
  if (e < 1) { const E = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2)); M = E - e * Math.sin(E); }
  else { const F = 2 * Math.atanh(Math.sqrt((e - 1) / (e + 1)) * Math.tan(nu / 2)); M = e * Math.sinh(F) - F; }
  return { a, e, i, node, peri, M };
}

/** Lambert's problem (universal variables, bisection): velocity at r1 of the prograde conic reaching r2 after dt seconds */
export function lambert(r1: V3, r2: V3, dt: number, gm = GM_SUN): V3 {
  const R1 = len(r1), R2 = len(r2), c = cross(r1, r2); let th = Math.acos(Math.max(-1, Math.min(1, dot(r1, r2) / (R1 * R2)))); if (c[2] < 0) th = TAU - th;
  const A = Math.sin(th) * Math.sqrt((R1 * R2) / (1 - Math.cos(th)));
  const C = (z: number) => (z > 1e-6 ? (1 - Math.cos(Math.sqrt(z))) / z : z < -1e-6 ? (Math.cosh(Math.sqrt(-z)) - 1) / -z : 0.5 - z / 24);
  const S = (z: number) => { if (z > 1e-6) { const s = Math.sqrt(z); return (s - Math.sin(s)) / s ** 3; } if (z < -1e-6) { const s = Math.sqrt(-z); return (Math.sinh(s) - s) / s ** 3; } return 1 / 6 - z / 120; };
  const Y = (z: number) => R1 + R2 + (A * (z * S(z) - 1)) / Math.sqrt(C(z));
  const T = (z: number) => { const y = Y(z); return y < 0 ? -1 : ((y / C(z)) ** 1.5 * S(z) + A * Math.sqrt(y)) / Math.sqrt(gm); };
  let lo = -400, hi = 4 * Math.PI * Math.PI - 1e-6;
  for (let k = 0; k < 200; k++) { const m = (lo + hi) / 2; const t = T(m); if (!(t > dt)) lo = m; else hi = m; }
  const z = (lo + hi) / 2, y = Y(z), f = 1 - y / R1, g = A * Math.sqrt(y / gm);
  return mul(add(r2, mul(r1, -f)), 1 / g);
}
