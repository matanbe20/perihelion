/** Time is carried as days since J2000.0 (JD 2451545.0) on the UT scale; `tt()` converts to dynamical time. */
export const J2000 = 2451545.0;
export const fromDate = (d: Date) => d.getTime() / 86400000 + 2440587.5 - J2000;
export const toDate = (d: number) => new Date((d + J2000 - 2440587.5) * 86400000);
export const fromJD = (jd: number) => jd - J2000;
export const utc = (y: number, m: number, d: number, h = 0, mi = 0, s = 0) => { const t = new Date(0); t.setUTCFullYear(y, m - 1, d); t.setUTCHours(h, mi, s); return fromDate(t); };
export const yearOf = (d: number) => 2000 + d / 365.25;

/** ΔT = TT − UT in seconds (Espenak & Meeus polynomials, recent years from IERS) */
export function deltaT(d: number): number {
  const y = yearOf(d);
  if (y >= 2015 && y < 2050) return 68.1 + Math.min(y - 2015, 5) * 0.25 + Math.max(0, y - 2030) * 0.25;
  if (y >= 2005 && y < 2015) return 64.7 + (y - 2005) * 0.34;
  if (y >= 1986 && y < 2005) { const t = y - 2000; return 63.86 + 0.3345 * t - 0.060374 * t * t + 0.0017275 * t ** 3 + 0.000651814 * t ** 4 + 0.00002373599 * t ** 5; }
  if (y >= 1961 && y < 1986) { const t = y - 1975; return 45.45 + 1.067 * t - t * t / 260 - t ** 3 / 718; }
  if (y >= 1941 && y < 1961) { const t = y - 1950; return 29.07 + 0.407 * t - t * t / 233 + t ** 3 / 2547; }
  if (y >= 1900 && y < 1941) { const t = y - 1920; return 21.2 + 0.84493 * t - 0.0761 * t * t + 0.0020936 * t ** 3; }
  const u = (y - 1820) / 100, p = -20 + 32 * u * u;
  if (y >= 2050 && y < 2150) return p - 0.5628 * (2150 - y);
  if (y >= 1800 && y < 1900) return 8;
  return p;
}
export const tt = (d: number) => d + deltaT(d) / 86400;

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = (n: number) => String(n).padStart(2, '0');
export function fmtDate(d: number): { date: string; time: string } {
  const t = toDate(d); const y = t.getUTCFullYear();
  const ys = y > 0 ? String(y) : `${1 - y} BC`;
  return { date: `${t.getUTCDate()} ${MON[t.getUTCMonth()]} ${ys}`, time: `${p2(t.getUTCHours())}:${p2(t.getUTCMinutes())}:${p2(t.getUTCSeconds())}` };
}
export function fmtRate(secPerSec: number): string {
  const a = Math.abs(secPerSec), s = secPerSec < 0 ? '−' : '';
  const f = (v: number, u: string) => `${s}${v >= 100 ? v.toFixed(0) : v >= 9.95 ? v.toFixed(0) : v.toFixed(1).replace(/\.0$/, '')} ${u}/s`;
  if (a < 1.01) return a === 0 ? 'Paused' : secPerSec < 0 ? 'Reverse real time' : 'Real time';
  if (a < 60) return f(a, 'sec'); if (a < 3600) return f(a / 60, 'min'); if (a < 86400) return f(a / 3600, 'hr');
  if (a < 86400 * 30.4) return f(a / 86400, 'days'); if (a < 86400 * 365.25) return f(a / 86400 / 30.4375, 'months'); return f(a / 86400 / 365.25, 'yr');
}
