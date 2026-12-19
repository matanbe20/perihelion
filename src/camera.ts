import * as THREE from 'three';
import type { Body, Sim } from './sim';
import { toWorld } from './render/bodyview';

export type FrameMode = 'space' | 'surface' | 'sun';
const V = () => new THREE.Vector3();
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export interface View { zoom: number; phase?: number; pitch?: number; yaw?: number; frame?: FrameMode }
interface Flight { from: [number, number, number]; w0: number; t: number; dur: number; yaw0: number; pitch0: number; yaw1: number; pitch1: number; zoom1: number }
interface Observe { from: Body; to: Body; off: THREE.Vector3 | null; lift: number }

/** Orbit camera whose focus is a moving body. Position is kept in doubles; everything is rendered relative to it. */
export class Rig {
  target: Body; pos: [number, number, number] = [0, 0, 0]; yaw = 0; pitch = 0.25; zoom = 1.6; yawG = 0; pitchG = 0.25; zoomG = 1.6; mode: FrameMode = 'space';
  fov = 42; fovG = 42; flight: Flight | null = null; obs: Observe | null = null; private ox = 0; private oy = 0; private oxG = 0; private oyG = 0; drift = 0; offsetX = 0; offsetG = 0; offsetY = 0; offsetYG = 0;
  constructor(public camera: THREE.PerspectiveCamera, private sim: Sim, start: Body) { this.target = start; }
  wide = false; private wideK = 0;
  /** in the side-by-side view the camera frames the middle of the row instead of one planet */
  private center(b: Body): [number, number, number] { const k = b.id === 'jupiter' ? this.wideK * this.sim.blend.lineup : 0; return [b.dpos[0] * (1 - k), b.dpos[2], -b.dpos[1]]; }
  private basis(b: Body): [THREE.Vector3, THREE.Vector3, THREE.Vector3] {
    let P = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
    if (this.mode === 'surface' && b.id === 'iss') { P = toWorld(b.frame.X).negate(); X = toWorld(b.frame.P); } else if (this.mode === 'surface') { P = toWorld(b.frame.P); X = toWorld(b.frame.X); } else if (this.mode === 'sun') { X = b.id === 'sun' ? X : toWorld(b.dpos).multiplyScalar(-1).normalize(); }
    const e1 = X.addScaledVector(P, -X.dot(P)).normalize(); return [e1, V().crossVectors(P, e1), P];
  }
  dir(b = this.target, yaw = this.yaw, pitch = this.pitch) { const [a, c, P] = this.basis(b), cp = Math.cos(pitch); return a.multiplyScalar(cp * Math.cos(yaw)).addScaledVector(c, cp * Math.sin(yaw)).addScaledVector(P, Math.sin(pitch)); }
  private solve(d: THREE.Vector3, b: Body): [number, number] { const [a, c, P] = this.basis(b); return [Math.atan2(d.dot(c), d.dot(a)), Math.asin(THREE.MathUtils.clamp(d.dot(P), -1, 1))]; }
  setMode(m: FrameMode) { const d = this.dir(); this.mode = m; const [y, p] = this.solve(d, this.target); this.yaw = this.yawG = y; this.pitch = this.pitchG = p; }
  minZoom(b = this.target) { const d = b.def; return Math.log(d.kind === 'craft' ? 1.4 : d.id === 'sun' ? 1.25 : Math.max((d.atmo?.top ?? 1) * 1.03, 1.06)); }
  maxZoom(b = this.target) { return Math.log(2.2e7 / b.drad); }
  get dist() { return this.target.drad * Math.exp(this.zoom); }
  /** default framing: sunlit side, a little off-axis so the terminator shows */
  viewFor(b: Body, v: View): [number, number] {
    if (v.yaw !== undefined) return [v.yaw, v.pitch ?? 0.2]; const s = b.id === 'sun' ? new THREE.Vector3(0.4, 0, 1) : this.sim.blend.lineup > 0.5 ? new THREE.Vector3(0, 0, 1) : toWorld(b.dpos).multiplyScalar(-1).normalize();
    const ph = this.sim.blend.lineup > 0.5 ? 0 : v.phase ?? 0.75, [y] = this.solve(s.applyAxisAngle(new THREE.Vector3(0, 1, 0), ph), b); return [y, v.pitch ?? 0.2];
  }
  place(b: Body, v: View) { this.wide = false; this.mode = v.frame ?? 'space'; this.obs = null; this.flight = null; this.target = b; const [y, p] = this.viewFor(b, v); this.yaw = this.yawG = y; this.pitch = this.pitchG = p; this.zoom = this.zoomG = Math.max(v.zoom, this.minZoom(b)); this.fov = this.fovG = this.baseFov; this.ox = this.oy = this.oxG = this.oyG = 0; }
  baseFov = 42;
  flyTo(b: Body, v: View, dur?: number) {
    this.wide = false;
    if (this.obs) { this.place(b, v); return; }
    const c = this.flight ? this.focus : this.center(this.target), w0 = this.flight ? this.width : this.dist, d = this.dir(); this.mode = v.frame ?? 'space';
    this.target = b; const [y0, p0] = this.solve(d, b); const [y1, p1] = this.viewFor(b, v); let dy = ((y1 - y0 + Math.PI * 3) % (Math.PI * 2)) - Math.PI; if (dy < -Math.PI) dy += Math.PI * 2;
    const z = Math.max(v.zoom, this.minZoom(b)); const S = this.path(c, w0, this.center(b), b.drad * Math.exp(z)).S;
    this.flight = { from: c, w0, t: 0, dur: dur ?? THREE.MathUtils.clamp(1.3 + S * 0.26, 1.6, 7), yaw0: y0, pitch0: p0, yaw1: y0 + dy, pitch1: p1, zoom1: z }; this.fovG = this.baseFov;
  }
  private focus: [number, number, number] = [0, 0, 0]; private width = 1;
  /** van Wijk & Nuij optimal zoom/pan path, written to stay precise over 10 orders of magnitude */
  private path(a: number[], w0: number, b: number[], w1: number) {
    const rho = 1.25, r2 = rho * rho, dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], u1 = Math.hypot(dx, dy, dz);
    if (u1 < w1 * 1e-5) { const S = Math.abs(Math.log(w1 / w0)) / rho, s = Math.sign(w1 - w0); return { S, at: (q: number) => ({ back: 0, fwd: 1, w: w0 * Math.exp(s * rho * q), end: true }) }; }
    const b0 = (w1 * w1 - w0 * w0 + r2 * r2 * u1 * u1) / (2 * w0 * r2 * u1), b1 = (w1 * w1 - w0 * w0 - r2 * r2 * u1 * u1) / (2 * w1 * r2 * u1), r0 = -Math.asinh(b0), r1 = -Math.asinh(b1), S = (r1 - r0) / rho;
    return { S, at: (q: number) => { const half = q > S / 2, f = half ? 0 : ((w0 / r2) * Math.sinh(rho * q)) / Math.cosh(rho * q + r0) / u1, k = half ? ((w1 / r2) * Math.sinh(rho * (S - q))) / Math.cosh(rho * (S - q) - r1) / u1 : 0, w = half ? (w1 * Math.cosh(r1)) / Math.cosh(rho * (S - q) - r1) : (w0 * Math.cosh(r0)) / Math.cosh(rho * q + r0); return { fwd: f, back: k, w, end: half }; } };
  }
  observe(from: Body, to: Body, fov: number, off: THREE.Vector3 | null = null, lift = 1.03) { this.flight = null; this.target = to; this.obs = { from, to, off, lift }; this.fov = fov * 1.6; this.fovG = fov; this.ox = this.oy = this.oxG = this.oyG = 0; }
  drag(dx: number, dy: number) { if (this.flight) return; if (this.obs) { this.oxG -= dx * this.fov * 0.02; this.oyG += dy * this.fov * 0.02; return; } const k = 0.0052 * THREE.MathUtils.clamp((Math.exp(this.zoom) - 1) * 1.3, 0.08, 1); this.yawG -= dx * k; this.pitchG = THREE.MathUtils.clamp(this.pitchG + dy * k, -1.5, 1.5); this.drift = 0; }
  wheel(d: number) { if (this.flight) return; if (this.obs) { this.fovG = THREE.MathUtils.clamp(this.fovG * Math.exp(d * 0.9), 0.02, 70); return; } const mn = this.minZoom(); const h = this.zoomG - mn; this.zoomG = THREE.MathUtils.clamp(this.zoomG + d * (h < 0.5 ? 0.25 + h : 1), mn, this.maxZoom()); this.drift = 0; }
  update(dt: number) {
    this.wideK += ((this.wide ? 1 : 0) - this.wideK) * (1 - Math.exp(-dt * 3));
    const k = 1 - Math.exp(-dt * 7.5), cam = this.camera; this.fov += (this.fovG - this.fov) * (1 - Math.exp(-dt * 2.2)); cam.fov = this.fov; this.offsetX += (this.offsetG - this.offsetX) * k; this.offsetY += (this.offsetYG - this.offsetY) * k;
    if (this.obs) {
      const { from, to, off, lift } = this.obs, a = this.center(from), b = this.center(to), o = (off ? off.clone() : V().set(b[0] - a[0], b[1] - a[1], b[2] - a[2])).normalize().multiplyScalar(from.drad * lift); this.pos = [a[0] + o.x, a[1] + o.y, a[2] + o.z];
      this.ox += (this.oxG - this.ox) * k; this.oy += (this.oyG - this.oy) * k; const l = V().set(b[0] - this.pos[0], b[1] - this.pos[1], b[2] - this.pos[2]).normalize(), up = new THREE.Vector3(0, 1, 0), r = V().crossVectors(l, up).normalize(); l.applyAxisAngle(up, this.ox * Math.PI / 180); l.applyAxisAngle(r, this.oy * Math.PI / 180); cam.up.copy(up); cam.position.set(0, 0, 0); cam.lookAt(l); this.project(); return;
    }
    const c = this.center(this.target); let d: number, f = c;
    if (this.flight) {
      const F = this.flight; F.t += dt; const u = Math.min(1, F.t / F.dur), e = ease(u), w1 = this.target.drad * Math.exp(F.zoom1), P = this.path(F.from, F.w0, c, w1), s = P.at(P.S * e);
      f = s.end ? [c[0] - (c[0] - F.from[0]) * s.back, c[1] - (c[1] - F.from[1]) * s.back, c[2] - (c[2] - F.from[2]) * s.back] : [F.from[0] + (c[0] - F.from[0]) * s.fwd, F.from[1] + (c[1] - F.from[1]) * s.fwd, F.from[2] + (c[2] - F.from[2]) * s.fwd];
      d = s.w; this.yaw = this.yawG = F.yaw0 + (F.yaw1 - F.yaw0) * e; this.pitch = this.pitchG = F.pitch0 + (F.pitch1 - F.pitch0) * e; this.zoom = this.zoomG = F.zoom1; if (u >= 1) { this.flight = null; f = c; d = w1; }
    } else { this.yawG += this.drift * dt; this.yaw += (this.yawG - this.yaw) * k; this.pitch += (this.pitchG - this.pitch) * k; this.zoomG = Math.max(this.zoomG, this.minZoom()); this.zoom += (this.zoomG - this.zoom) * k; d = this.dist; }
    this.focus = f; this.width = d; const n = this.dir(); this.pos = [f[0] + n.x * d, f[1] + n.y * d, f[2] + n.z * d];
    cam.up.copy(this.basis(this.target)[2]); cam.position.set(0, 0, 0); cam.lookAt(n.multiplyScalar(-1)); this.project();
  }
  /** shift the optical centre so the subject sits clear of the side panel */
  private project() { const c = this.camera, w = 1000 * c.aspect; c.setViewOffset(w, 1000, this.offsetX * w, this.offsetY * 1000, w, 1000); c.updateMatrixWorld(true); }
}
