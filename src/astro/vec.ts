export type V3 = [number, number, number];
export const D2R = Math.PI / 180, R2D = 180 / Math.PI, TAU = Math.PI * 2;
export const AU = 149597870.7; // km
export const C_KMS = 299792.458;
export const GM_SUN = 1.32712440018e11; // km^3/s^2
export const DAY = 86400;
export const OBLIQ = 23.4392911 * D2R;
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const angle = (a: V3, b: V3) => Math.atan2(len(cross(a, b)), dot(a, b));
export const mod = (a: number, n: number) => ((a % n) + n) % n;
/** J2000 equatorial (ICRF) -> J2000 ecliptic */
export const eq2ecl = (v: V3): V3 => { const c = Math.cos(OBLIQ), s = Math.sin(OBLIQ); return [v[0], c * v[1] + s * v[2], -s * v[1] + c * v[2]]; };
export const ecl2eq = (v: V3): V3 => { const c = Math.cos(OBLIQ), s = Math.sin(OBLIQ); return [v[0], c * v[1] - s * v[2], s * v[1] + c * v[2]]; };
/** right ascension / declination in degrees -> ecliptic unit vector */
export const radec = (ra: number, dec: number): V3 => { const a = ra * D2R, d = dec * D2R; return eq2ecl([Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]); };
