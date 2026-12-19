import { V3, D2R, eq2ecl, cross, norm } from './vec';
import { tt } from './time';
/** Orientation of a body: X = prime meridian on the equator, P = north pole, both as ecliptic unit vectors */
export interface Frame { X: V3; P: V3 }

// IAU/WGCCRE rotational elements: pole RA, rate/cy, pole Dec, rate/cy, W0, W rate per day
const IAU: Record<string, number[]> = {
  sun: [286.13, 0, 63.87, 0, 84.176, 14.1844], mercury: [281.0103, -0.0328, 61.4155, -0.0049, 329.5988, 6.1385108], venus: [272.76, 0, 67.16, 0, 160.2, -1.4813688],
  mars: [317.68143, -0.1061, 52.8865, -0.0609, 176.63, 350.89198226], jupiter: [268.056595, -0.006499, 64.495303, 0.002413, 284.95, 870.536],
  saturn: [40.589, -0.036, 83.537, -0.004, 38.9, 810.7939024], uranus: [257.311, 0, -15.175, 0, 203.81, -501.1600928],
  neptune: [299.36, 0, 43.46, 0, 253.18, 536.3128492], pluto: [132.993, 0, -6.163, 0, 302.695, 56.3625225],
  ceres: [291.418, 0, 66.764, 0, 170.65, 952.1532], vesta: [309.031, 0, 42.235, 0, 285.39, 1617.3329428],
};
const build = (ra: number, dec: number, W: number): Frame => {
  const a = ra * D2R, d = dec * D2R, w = W * D2R;
  const P: V3 = [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)], Q: V3 = [-Math.sin(a), Math.cos(a), 0], R = cross(P, Q);
  const c = Math.cos(w), s = Math.sin(w);
  return { P: eq2ecl(P), X: eq2ecl([Q[0] * c + R[0] * s, Q[1] * c + R[1] * s, Q[2] * c + R[2] * s]) };
};
/** `ut` days UT since J2000 */
export function bodyFrame(id: string, ut: number): Frame | null {
  const t = tt(ut), T = t / 36525;
  if (id === 'earth') { // Greenwich mean sidereal time referred to the node of the precessing pole
    const gmst = 280.46061837 + 360.98564736629 * ut + 0.000387933 * T * T;
    return build(-0.6406 * T, 90 - 0.5567 * T, gmst - 90 - 0.6406 * T);
  }
  if (id === 'moon') {
    const E1 = (125.045 - 0.0529921 * t) * D2R, E2 = (250.089 - 0.1059842 * t) * D2R, E3 = (260.008 + 13.0120009 * t) * D2R, E4 = (176.625 + 13.3407154 * t) * D2R;
    return build(269.9949 + 0.0031 * T - 3.8787 * Math.sin(E1) - 0.1204 * Math.sin(E2) + 0.07 * Math.sin(E3), 66.5392 + 0.013 * T + 1.5419 * Math.cos(E1) + 0.0239 * Math.cos(E2) - 0.0278 * Math.cos(E3),
      38.3213 + 13.17635815 * t + 3.561 * Math.sin(E1) + 0.1208 * Math.sin(E2) - 0.0642 * Math.sin(E3) + 0.0158 * Math.sin(E4));
  }
  const r = IAU[id]; if (!r) return null;
  return build(r[0] + r[1] * T, r[2] + r[3] * T, (r[4] + r[5] * t) % 360);
}
/** generic spin for bodies with only a period and an approximate pole */
export function simpleFrame(poleRA: number, poleDec: number, periodH: number, ut: number): Frame { return build(poleRA, poleDec, ((ut * 24) / periodH * 360) % 360); }
/** synchronous rotation: prime meridian faces the parent */
export function lockedFrame(toParent: V3, pole: V3): Frame {
  const Y = norm(pole), d = toParent[0] * Y[0] + toParent[1] * Y[1] + toParent[2] * Y[2];
  return { P: Y, X: norm([toParent[0] - d * Y[0], toParent[1] - d * Y[1], toParent[2] - d * Y[2]]) };
}
