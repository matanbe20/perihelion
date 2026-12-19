import * as THREE from 'three';
import { AU, C_KMS, DAY, add, mul, type V3 } from './astro/vec';
import { MISSIONS, missionPosition } from './astro/missions';
import { tt, utc } from './astro/time';
import { Sim, UNIT, orbitPath, type Body, type ScaleMode } from './sim';
import { Rig } from './camera';
import { BodyView, toWorld } from './render/bodyview';
import { Belts, CometTail, Ribbon, Sky, type SkyData } from './render/environment';
import { Post } from './render/post';
import { Textures } from './render/textures';

export interface Layers { orbits: boolean; labels: boolean; moons: boolean; small: boolean; belts: boolean; con: boolean; zone: boolean; craft: boolean }
const MIN_T = utc(-2999, 1, 1), MAX_T = utc(3000, 1, 1);

export class Engine {
  gl: THREE.WebGLRenderer; scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(42, 1, 1e-4, 1e11); sim = new Sim(); rig: Rig; views = new Map<string, BodyView>(); post: Post; tex: Textures; sky!: Sky; belts!: Belts; comets: CometTail[] = [];
  ut = 0; rate = 1; rateNow = 1; paused = false; time = 0; layers: Layers = { orbits: true, labels: true, moons: true, small: true, belts: true, con: false, zone: false, craft: true }; w = 1; h = 1;
  private orbits = new Map<string, Ribbon>(); private missions: { r: Ribbon; pts: V3[]; ts: number[] }[] = []; private res = new THREE.Vector2(); private dots!: THREE.Points; private zone!: THREE.Mesh; private pulseR!: Ribbon; pulse: number | null = null;
  private op = new Map<string, number>(); fade = 0; fadeG = 1; sunVis = 1; onFrame: (dt: number) => void = () => {}; quality = 1; private pr = 1; private prMax = 1; private acc = 0; private cnt = 0; private good = 0; private raised = 0; private bright = 1; running = true; private cometVel = new Map<string, V3>();
  constructor(public canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, logarithmicDepthBuffer: true, powerPreference: 'high-performance', preserveDrawingBuffer: false }); this.gl.toneMapping = THREE.NoToneMapping; this.gl.setClearColor(0, 1); this.gl.info.autoReset = true;
    this.tex = new Textures(this.gl, 3); this.sim.update(0); this.rig = new Rig(this.camera, this.sim, this.sim.get('earth')); this.post = new Post(this.gl, this.scene, this.camera, 4);
    this.tex.onEvict = (t) => this.views.forEach((v) => v.dropHi(t));
    for (const b of this.sim.bodies) this.views.set(b.id, new BodyView(b, this.sim, this.tex, this.scene));
    for (const b of this.sim.bodies) { if (b.def.tail) this.comets.push(new CometTail(b, this.scene)); const k = b.def.kind; if (b.id === 'sun' || (k === 'craft' && b.id !== 'iss')) continue; this.orbits.set(b.id, new Ribbon(this.scene, k === 'planet' ? 420 : k === 'moon' ? 200 : 420, b.def.accent, this.res, k === 'planet' ? 1.5 : 1.1)); }
    for (const m of MISSIONS) { const ts: number[] = [], pts: V3[] = []; for (const l of m.legs) { const n = 170; for (let i = 0; i < n; i++) { const q = i / (n - 1), s = q - Math.sin(Math.PI * 2 * q) / (Math.PI * 2) * 0.9, t = l.t0 + (l.t1 - l.t0) * s; ts.push(t); pts.push(missionPosition(m, t)!); } } const r = new Ribbon(this.scene, pts.length + 1, m.color, this.res, 1.5); this.missions.push({ r, pts, ts }); }
    this.pulseR = new Ribbon(this.scene, 257, '#fff1c9', this.res, 2); this.makeDots(); this.makeZone();
  }
  async init(progress: (f: number) => void) {
    const data: SkyData = await fetch('sky.json').then((r) => r.json()); this.sky = new Sky(this.scene, data, this.tex); this.belts = new Belts(this.scene, this.sim);
    const first = ['sun', 'earth', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']; let n = 0; await Promise.all(first.map((id) => this.views.get(id)!.load().catch((e) => console.warn('map failed', id, e)).then(() => progress(++n / (first.length + 1)))));
    this.resize(); // compile every program up front, off the main thread where the driver allows it
    this.views.forEach((v) => { v.group.visible = v.body.def.kind !== 'craft'; }); await this.gl.compileAsync(this.scene, this.camera).catch(() => {}); progress(1);
  }
  private makeDots() {
    const n = this.sim.bodies.length, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
    this.dots = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: { value: 1 } }, vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nattribute vec4 aC; attribute float aS; uniform float uPx; varying vec4 vC; void main(){ vC=aC; gl_PointSize=aS*uPx; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);\n#include <logdepthbuf_vertex>\n}', fragmentShader: '#include <common>\n#include <logdepthbuf_pars_fragment>\nvarying vec4 vC; void main(){\n#include <logdepthbuf_fragment>\nfloat r=length(gl_PointCoord-.5)*2.; float a=exp(-r*r*4.5)*1.5+exp(-r*r*1.6)*.12; gl_FragColor=vec4(vC.rgb*a*vC.a*smoothstep(1.,.75,r),1.); }' })); this.dots.frustumCulled = false; this.dots.renderOrder = 7; this.scene.add(this.dots);
  }
  private makeZone() {
    const g = new THREE.RingGeometry(0.8, 1.9, 256, 1); g.rotateX(-Math.PI / 2); this.zone = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 } }, vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);\n#include <logdepthbuf_vertex>\n}', fragmentShader: '#include <common>\n#include <logdepthbuf_pars_fragment>\nvarying vec3 vP; uniform float uK; void main(){\n#include <logdepthbuf_fragment>\nfloat r=length(vP); float a=smoothstep(.93,.99,r)*smoothstep(1.70,1.60,r); float l=exp(-pow((r-.95)/.004,2.))+exp(-pow((r-1.67)/.004,2.)); float h=.9+.1*sin(r*160.); gl_FragColor=vec4(vec3(.16,.85,.5)*(a*.045*h+l*.22)*uK,1.); }' })); this.zone.frustumCulled = false; this.zone.renderOrder = 1; this.zone.scale.setScalar(AU / UNIT); this.scene.add(this.zone);
  }
  resize(force = false) {
    const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 2), cap = Math.sqrt(3.7e6 / (w * h)); const mx = Math.min(dpr, cap); if (mx !== this.prMax || force) { this.prMax = mx; this.pr = mx; }
    this.w = w; this.h = h; this.camera.aspect = w / h; this.rig.baseFov = w / h < 0.8 ? 58 : 42; if (!this.rig.obs) this.rig.fovG = this.rig.baseFov; this.post.setSize(w, h, this.pr); this.res.set(w, h);
  }
  private govern(dt: number) {
    if (dt > 0.25) return; this.acc += dt; this.cnt++; if (this.acc < 1.5) return; const ms = (this.acc / this.cnt) * 1000; this.acc = 0; this.cnt = 0;
    if (ms > 24 && this.pr > 0.55) { this.pr = Math.max(0.55, this.pr * 0.84); this.good = 0; this.post.setSize(this.w, this.h, this.pr); } else if (ms < 17.8 && this.pr < this.prMax && this.raised < 3) { if (++this.good > 6) { this.good = 0; this.raised++; this.pr = Math.min(this.prMax, this.pr * 1.15); this.post.setSize(this.w, this.h, this.pr); } }
    this.quality = this.pr < 0.7 ? 0 : 1;
  }
  setTime(ut: number) { this.ut = THREE.MathUtils.clamp(ut, MIN_T, MAX_T); }
  setScale(m: ScaleMode) { this.sim.mode = m; }
  /** run `fn` behind a quick dip to black */
  async cut(fn: () => void) { this.fadeG = 0; await new Promise((r) => setTimeout(r, 420)); fn(); this.fadeG = 1; }

  frame(dt: number) {
    const s = this.sim, r = this.rig; this.time += Math.min(dt, 0.1); const d = Math.min(dt, 0.1); this.govern(dt);
    const target = this.paused ? 0 : this.rate; this.rateNow += (target - this.rateNow) * (1 - Math.exp(-d * 6)); if (Math.abs(this.rateNow - target) < Math.abs(target) * 1e-3 + 1e-3) this.rateNow = target; this.setTime(this.ut + (this.rateNow * d) / DAY); if (this.ut === MIN_T || this.ut === MAX_T) this.paused = true;
    for (const k of ['big', 'lineup'] as const) { const g = s.mode === k ? 1 : 0, c = s.blend[k]; s.blend[k] = Math.abs(g - c) < 1e-3 ? g : c + Math.sign(g - c) * Math.min(Math.abs(g - c), d / 2.6); }
    const raw = { ...s.blend }; for (const k of ['big', 'lineup'] as const) { const x = raw[k]; s.blend[k] = x * x * x * (x * (x * 6 - 15) + 10); } s.update(this.ut); r.update(d); this.draw(d); Object.assign(s.blend, raw); this.onFrame(d); this.post.render();
  }
  private tmp = new THREE.Vector3();
  private draw(d: number) {
    const s = this.sim, cam = this.rig.pos, c = this.camera, L = s.blend.lineup; this.fade += (this.fadeG - this.fade) * (1 - Math.exp(-d * 9)); const sunV = this.views.get('sun')!; sunV.corePower = 1 + 2.4 * (1 - this.sunVis) * (this.rig.obs ? 1 : 0.35);
    let cover = 0; for (const b of s.bodies) { const v = this.views.get(b.id)!; v.update(cam, c, this.time, d, this.h, this.quality); this.tmp.copy(v.group.position).applyMatrix4(c.matrixWorldInverse); b.front = this.tmp.z < 0; this.tmp.applyMatrix4(c.projectionMatrix); b.vx = (this.tmp.x * 0.5 + 0.5) * this.w; b.vy = (0.5 - this.tmp.y * 0.5) * this.h; if (b.px > 60 && b.id !== 'sun' && b.def.kind !== 'craft' && b.front) cover = Math.max(cover, Math.min(1, b.px / (this.h * 0.45))); }
    this.sunGlare(); const want = THREE.MathUtils.clamp(1 - 0.74 * cover - 0.25 * this.sunVis * (s.get('sun').front ? 1 : 0) * THREE.MathUtils.smoothstep(s.get('sun').px, 2, 60), 0.22, 1); this.bright += (want - this.bright) * (1 - Math.exp(-d * 2)); this.sky.dim = this.bright; this.sky.conOn = this.layers.con; this.sky.update(d, this.pr * Math.max(0.85, this.h / 1000)); this.belts.on = this.layers.belts ? 1 : 0; this.belts.update(this.ut, cam, this.pr, d, L, 1 - 0.9 * THREE.MathUtils.smoothstep(cover, 0.1, 0.9) - (this.rig.obs ? 0.1 : 0));
    this.drawDots(); this.drawOrbits(cam, d); this.drawMissions(cam, d, L);
    for (const t of this.comets) { if (Math.hypot(...t.body.pos) < 6 * AU) { let v = this.cometVel.get(t.body.id); const a = s.relPosition(t.body, this.ut + 0.02); if (a) { v = [a[0] - t.body.pos[0], a[1] - t.body.pos[1], a[2] - t.body.pos[2]]; this.cometVel.set(t.body.id, v); } if (v) t.update(cam, v, this.time, this.h, c.fov, L); } else t.points.visible = false; }
    const z = this.zone.material as THREE.ShaderMaterial, sun = s.get('sun').dpos; z.uniforms.uK.value += ((this.layers.zone ? 1 - L : 0) - z.uniforms.uK.value) * Math.min(1, d * 4); this.zone.visible = z.uniforms.uK.value > 0.01; this.zone.position.set(sun[0] - cam[0], sun[2] - cam[1], -sun[1] - cam[2]);
    const p = this.post.final.uniforms; p.uT.value = this.time; p.uFade.value = this.fade;
  }
  private sunGlare() {
    const s = this.sim.get('sun'), p = this.post.final.uniforms, v = this.views.get('sun')!.group.position, ds = v.length(), as = s.drad / ds, dir = v.clone().divideScalar(ds); let vis = 1;
    for (const b of this.sim.bodies) { if (b.id === 'sun' || !b.active || b.def.kind === 'craft' || b.px < 0.8) continue; const q = this.views.get(b.id)!.group.position, dist = q.length(); if (dist > ds) continue; const a = (b.drad * (b.def.atmo ? 1.004 : 1)) / dist, sep = Math.acos(THREE.MathUtils.clamp(this.tmp.copy(q).divideScalar(dist).dot(dir), -1, 1)), soft = Math.max(as, 2e-4); const full = Math.min(1, (a * a) / (as * as)); vis *= 1 - full * THREE.MathUtils.clamp((a + soft - sep) / (2 * Math.min(soft, a)), 0, 1); }
    this.sunVis = vis; p.uSun.value.set(s.vx / this.w, 1 - s.vy / this.h, s.front ? 1 : -1); p.uSunPx.value = s.px; p.uVis.value = vis * (1 - this.sim.blend.lineup) * THREE.MathUtils.clamp(0.35 + 0.65 * Math.pow(THREE.MathUtils.clamp(s.px / 4.5, 0, 1), 0.35), 0.35, 1) * (this.rig.obs ? 0.35 : 1);
  }
  private sep(b: Body) { const p = b.parent; return p ? Math.hypot(b.vx - p.vx, b.vy - p.vy) : 1e9; }
  shown(b: Body) { const k = b.def.kind, l = this.layers; if (!b.active) return false; if (b === this.rig.target) return true; if (k === 'moon') return l.moons && this.sim.blend.lineup < 0.5; if (k === 'craft') return l.craft && this.sim.blend.lineup < 0.5; if (k === 'dwarf' || k === 'asteroid' || k === 'comet') return l.small && (this.sim.blend.lineup < 0.5 || b.id === 'pluto'); return true; }
  private drawDots() {
    const p = this.dots.geometry.attributes.position.array as Float32Array, c = this.dots.geometry.attributes.aC.array as Float32Array, z = this.dots.geometry.attributes.aS.array as Float32Array, col = new THREE.Color();
    this.sim.bodies.forEach((b, i) => { const q = this.views.get(b.id)!.group.position, k = b.def.kind; q.toArray(p, i * 3); let a = this.shown(b) && b.id !== 'sun' ? 1 - THREE.MathUtils.smoothstep(b.px, 1, 3.2) : 0; if (b.parent) a *= THREE.MathUtils.smoothstep(this.sep(b), 5, 14) * THREE.MathUtils.clamp(1.4 - Math.log10(1 + b.dist / (b.drad * 3e4)), 0, 1); if (b.def.minor) a *= 0.6; col.set(b.def.accent); c.set([col.r, col.g, col.b, a * (k === 'planet' ? 1.5 : 0.95)], i * 4); z[i] = k === 'planet' ? 7.5 : k === 'dwarf' ? 5.5 : 4.6; });
    for (const k of ['position', 'aC', 'aS']) this.dots.geometry.attributes[k].needsUpdate = true; (this.dots.material as THREE.ShaderMaterial).uniforms.uPx.value = this.pr;
  }
  private smooth(id: string, want: number, d: number) { const o = this.op.get(id) ?? 0, n = o + (want - o) * Math.min(1, d * 5); this.op.set(id, n); return n; }
  private drawOrbits(cam: number[], d: number) {
    const t = this.rig.target, focus = t.parent ?? t, near = THREE.MathUtils.smoothstep(Math.max(...this.sim.bodies.filter((b) => b.def.kind === 'planet').map((b) => b.px)), 60, 420), L = this.sim.blend.lineup, obs = this.rig.obs ? 0 : 1;
    for (const [id, r] of this.orbits) {
      const b = this.sim.get(id), k = b.def.kind; let a = 0; if (this.layers.orbits && this.shown(b) && obs && L < 0.98) {
        if (b.parent) { const orb = (Math.hypot(b.dpos[0] - b.parent.dpos[0], b.dpos[1] - b.parent.dpos[1], b.dpos[2] - b.parent.dpos[2]) / b.parent.dist) * this.h; a = b.parent === focus || b.parent.px > 2 ? THREE.MathUtils.smoothstep(orb, 14, 60) * 0.5 * (b === t ? 1 - THREE.MathUtils.smoothstep(b.px, 60, 300) * 0.85 : 1) : 0; if (id === 'iss' && b !== t && b.parent.px < 60) a = 0; }
        else a = (k === 'planet' ? 0.62 : b === t ? 0.6 : b.def.minor ? 0.13 : 0.24) * (1 - near * (b === t || b === focus ? 0.8 : 0.88)) * (b === t ? 1 - THREE.MathUtils.smoothstep(b.px, 60, 260) * 0.8 : 1);
      }
      const o = this.smooth(id, a, d); r.mesh.visible = o > 0.01; if (!r.mesh.visible) continue; const n = orbitPath(this.sim, b, this.ut, r.n, r.data); r.commit(n); r.mat.uniforms.uOpacity.value = o; r.mesh.position.set(b.dpos[0] - cam[0], b.dpos[2] - cam[1], -b.dpos[1] - cam[2]);
      for (let i = 0; i < n; i++) { const j = i * 4 + 3, f = r.data[j]; r.data[j] = 0.16 + 0.84 * f * f; }
    }
  }
  private drawMissions(cam: number[], d: number, L: number) {
    const sun = this.sim.get('sun').dpos; MISSIONS.forEach((m, i) => { const q = this.missions[i], b = this.sim.get(m.id), sel = this.rig.target === b; const a = this.layers.craft && !this.rig.obs && b.active ? (sel ? 0.95 : 0.3 * (1 - THREE.MathUtils.smoothstep(this.rig.target.px, 20, 160) * 0.8)) * (1 - L) : 0; const o = this.smooth('m' + m.id, a, d); q.r.mesh.visible = o > 0.01; if (!q.r.mesh.visible) return;
      // the craft itself is spliced into the line so the drawn path always passes exactly through it
      const D = q.r.data; let k = 0, put = false; const push = (p: V3, al: number) => { D[k * 4] = p[0] / UNIT - cam[0]; D[k * 4 + 1] = p[2] / UNIT - cam[1]; D[k * 4 + 2] = -p[1] / UNIT - cam[2]; D[k * 4 + 3] = al; k++; };
      for (let j = 0; j < q.pts.length; j++) { if (!put && q.ts[j] >= this.ut) { if (b.active) push(b.pos, 1); put = true; } push(q.pts[j], q.ts[j] <= this.ut ? 0.8 : 0.16); } if (!put && b.active) push(b.pos, 1); q.r.commit(k); q.r.mat.uniforms.uOpacity.value = o; q.r.mesh.position.set(0, 0, 0); });
    const P = this.pulseR; P.mesh.visible = false; if (this.pulse !== null && L < 0.5) { const R = ((this.ut - this.pulse) * DAY * C_KMS) / UNIT; if (R <= 0 || R > (60 * AU) / UNIT) { if (R > 0) this.pulse = null; } else { for (let i = 0; i < P.n; i++) { const a = (i / (P.n - 1)) * Math.PI * 2; P.data.set([Math.cos(a) * R, 0, Math.sin(a) * R, 1], i * 4); } P.commit(); P.mat.uniforms.uOpacity.value = 0.95; P.mesh.position.set(sun[0] - cam[0], sun[2] - cam[1], -sun[1] - cam[2]); P.mesh.visible = true; } }
  }
  pick(x: number, y: number): Body | null { let best: Body | null = null, bd = 1e9; for (const b of this.sim.bodies) { if (!b.front || !this.shown(b)) continue; if (b.parent && b.px < 2 && this.sep(b) < 8) continue; const d = Math.hypot(b.vx - x, b.vy - y), R = Math.max(b.px, 13); if (d < R) { const s = d / R + (b.px > 20 ? 0.5 : 0) + b.dist * 1e-12; if (s < bd) { bd = s; best = b; } } } return best; }
  snapshot() { this.post.render(); return new Promise<Blob | null>((r) => this.canvas.toBlob(r, 'image/png')); }
}
export { add, mul, tt, toWorld };
