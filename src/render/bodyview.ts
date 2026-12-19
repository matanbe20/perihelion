import * as THREE from 'three';
import type { Body, Sim } from '../sim';
import { UNIT } from '../sim';
import { ATMO_FRAG, CORONA_FRAG, CUTFACE_FRAG, MAX_OCC, PLANET_FRAG, RING_FRAG, SUN_FRAG, VERT } from './glsl';
import { Textures, ringProfile } from './textures';
import { byId } from '../data/bodies';
import { buildCraft } from './craft';

const SPHERES = [new THREE.SphereGeometry(1, 64, 32), new THREE.SphereGeometry(1, 160, 80), new THREE.SphereGeometry(1, 384, 192)];
export const toWorld = (v: ArrayLike<number>, out = new THREE.Vector3()) => out.set(v[0], v[2], -v[1]);
const SUN_R = 695.7;
const ROW_LIGHT = new THREE.Vector3(-0.62, 0.22, 0.75).normalize();

function lumpy(amount: number, seed: number) {
  const g = new THREE.SphereGeometry(1, 128, 64), p = g.attributes.position as THREE.BufferAttribute;
  const h = (x: number, y: number, z: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 13.7) * 43758.5453; return s - Math.floor(s); };
  const n = (x: number, y: number, z: number) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t: number) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z), l = (a: number, b: number, t: number) => a + (b - a) * t;
    return l(l(l(h(X, Y, Z), h(X + 1, Y, Z), u), l(h(X, Y + 1, Z), h(X + 1, Y + 1, Z), u), v), l(l(h(X, Y, Z + 1), h(X + 1, Y, Z + 1), u), l(h(X, Y + 1, Z + 1), h(X + 1, Y + 1, Z + 1), u), v), w); };
  const r = (x: number, y: number, z: number) => 1 + amount * ((n(x * 1.6 + 5, y * 1.6, z * 1.6) - 0.5) * 2.6 + (n(x * 4, y * 4 + 9, z * 4) - 0.5) * 1.1 + (n(x * 11, y * 11, z * 11 + 3) - 0.5) * 0.35);
  const N = g.attributes.normal as THREE.BufferAttribute, a = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), up = new THREE.Vector3(0.31, 0.91, 0.27), q = new THREE.Vector3();
  const at = (v: THREE.Vector3) => { v.normalize(); return v.multiplyScalar(r(v.x, v.y, v.z)); };
  for (let i = 0; i < p.count; i++) { a.fromBufferAttribute(p, i).normalize(); t1.crossVectors(up, a).normalize(); t2.crossVectors(a, t1); const c = at(a.clone()), e1 = at(q.copy(a).addScaledVector(t1, 0.01).clone()).sub(c), e2 = at(q.copy(a).addScaledVector(t2, 0.01).clone()).sub(c); p.setXYZ(i, c.x, c.y, c.z); const m = e1.cross(e2).normalize(); N.setXYZ(i, m.x, m.y, m.z); }
  return g;
}

const premul = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation } as const;
let dummy: THREE.DataTexture;
const blank = () => (dummy ??= (() => { const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); t.needsUpdate = true; return t; })());

export class BodyView {
  group = new THREE.Group(); mesh?: THREE.Mesh; atmo?: THREE.Mesh; ring?: THREE.Mesh; corona?: THREE.Mesh; craft?: THREE.Object3D; light?: THREE.DirectionalLight;
  private u: Record<string, THREE.IUniform>; private shape: THREE.Vector3; private rot = new THREE.Matrix4(); private mode = ''; private state: 'none' | 'loading' | 'ready' = 'none'; private baseMap?: THREE.Texture;
  private cut?: THREE.Group; cutOpen = 0; cutTarget = 0; private cutAz = 0; private cutSide = 1; private cutMats: THREE.ShaderMaterial[] = []; private lumps?: THREE.BufferGeometry; corePower = 1;
  constructor(public body: Body, private sim: Sim, private tex: Textures, scene: THREE.Scene) {
    const d = body.def, a = d.axes; this.shape = a ? new THREE.Vector3(...a) : new THREE.Vector3(1, 1 - (d.flat ?? 0), 1);
    const at = d.atmo, v3 = (x?: ArrayLike<number>) => new THREE.Vector3(x?.[0] ?? 0, x?.[1] ?? 0, x?.[2] ?? 0);
    this.u = {
      uRot: { value: new THREE.Matrix3() }, uShape: { value: this.shape }, uShell: { value: 1 }, uMap: { value: blank() }, uHasTex: { value: 0 }, uTexel: { value: new THREE.Vector2(1 / 2048, 1 / 1024) }, uCam: { value: new THREE.Vector3() }, uTint: { value: new THREE.Color(d.tint ?? ({ mars: '#fff3d6', neptune: '#eafcff' } as Record<string, string>)[d.id] ?? '#ffffff').multiplyScalar(d.id === 'neptune' ? 1.45 : 1) },
      uLight: { value: 1 }, uBump: { value: (d.bump ?? 0) * 1.25 }, uTime: { value: 0 }, uNear: { value: 0 }, uFill: { value: 0 }, uSat: { value: ({ mars: 0.74, neptune: 0.3, io: 0.85, europa: 0.7 } as Record<string, number>)[d.id] ?? 1 }, uFlow: { value: d.id === 'jupiter' ? 1 : d.id === 'saturn' ? 0.45 : 0.28 }, uOccGlow: { value: d.id === 'moon' ? new THREE.Color(0.115, 0.024, 0.008) : new THREE.Color(0, 0, 0) },
      uSun: { value: new THREE.Vector3(1e5, 0, 0) }, uSunR: { value: 1 }, uOcc: { value: Array.from({ length: MAX_OCC }, () => new THREE.Vector4()) }, uOccN: { value: 0 }, uPole: { value: new THREE.Vector3(0, 1, 0) }, uSq: { value: 1 / this.shape.y - 1 },
      uBetaR: { value: v3(at?.betaR) }, uBetaM: { value: v3(at?.betaM) }, uBetaA: { value: v3(at?.abs) }, uHR: { value: at?.HR ?? 0.01 }, uHM: { value: at?.HM ?? 0.01 }, uTop: { value: at?.top ?? 1.01 }, uMieG: { value: at?.g ?? 0.7 }, uGain: { value: at?.gain ?? 1 }, uFade: { value: 1 },
      uCut: { value: 0 }, uCutA: { value: new THREE.Vector3() }, uCutB: { value: new THREE.Vector3() }, uCutP: { value: new THREE.Vector3(0, 1, 0) }, uPower: { value: 1 }, uSize: { value: 7 },
      uNight: { value: blank() }, uCloud: { value: blank() }, uAux: { value: blank() }, uCloudShift: { value: 0 }, uMag: { value: new THREE.Vector3() },
      uRingTex: { value: blank() }, uRingR: { value: new THREE.Vector2(d.ring?.inner ?? 1, d.ring?.outer ?? 2) }, uRingOn: { value: 0 }, uGainR: { value: ({ saturn: 2.1, uranus: 0.7, neptune: 0.2, jupiter: 0.22 } as Record<string, number>)[d.id] ?? 1 }, uGrain: { value: d.id === 'saturn' ? 1 : 0.2 },
    };
    scene.add(this.group); this.group.visible = false;
    if (d.kind === 'craft') { this.craft = buildCraft(d.id); this.group.add(this.craft); return; }
    if (d.lumpy) this.lumps = lumpy(d.lumpy, d.radius);
    const defs: Record<string, string> = { LSMIX: '0.62' }; if (d.shade === 'earth') defs.EARTH = ''; if (d.shade === 'rock') defs.ROCK = ''; if (d.shade === 'gas') defs.GAS = ''; if (d.shade === 'cloud') defs.CLOUD = ''; if (at) defs.ATM = ''; if (d.id === 'saturn') defs.RING = '';
    this.mesh = new THREE.Mesh(this.lumps ?? SPHERES[0], new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: d.shade === 'sun' ? SUN_FRAG : PLANET_FRAG, defines: defs })); this.mesh.frustumCulled = false; this.group.add(this.mesh);
    if (at) { const u = { ...this.u, uShell: { value: at.top } }; this.atmo = new THREE.Mesh(SPHERES[1], new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: ATMO_FRAG, defines: d.id === 'earth' ? { GLOW: '' } : {}, ...premul })); this.atmo.frustumCulled = false; this.atmo.renderOrder = 4; this.group.add(this.atmo); }
    if (d.ring) {
      const g = new THREE.RingGeometry(d.ring.inner, d.ring.outer, 360, 1); g.rotateX(-Math.PI / 2);
      this.ring = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, side: THREE.DoubleSide, ...premul, fragmentShader: RING_FRAG, vertexShader: `#include <common>\n#include <logdepthbuf_pars_vertex>\nuniform mat3 uRot; varying vec3 vP; void main(){ vP=uRot*position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);\n#include <logdepthbuf_vertex>\n}` }));
      this.ring.frustumCulled = false; this.ring.renderOrder = 5; this.group.add(this.ring);
      if (d.ring.kind === 'saturn') tex.load('saturn_ring', true, 'png').then((t) => { t.wrapS = THREE.ClampToEdgeWrapping; t.needsUpdate = true; this.u.uRingTex.value = t; this.u.uRingOn.value = 1; });
      else this.u.uRingTex.value = ringProfile(d.ring.kind, d.radius, d.ring.inner, d.ring.outer);
    }
    if (d.id === 'sun') {
      this.corona = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { ...this.u, uPower: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fragmentShader: CORONA_FRAG, vertexShader: `#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec2 vQ; void main(){ vQ=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);\n#include <logdepthbuf_vertex>\n}` }));
      this.corona.frustumCulled = false; this.corona.renderOrder = 3; this.group.add(this.corona);
    }
  }
  get ready() { return this.state === 'ready' || !!this.craft; }
  async load() {
    const d = this.body.def; if (this.state !== 'none' || !d.tex) return; this.state = 'loading';
    const [m, n, c, a] = await Promise.all([this.tex.load(d.tex), ...(d.shade === 'earth' ? [this.tex.load('earth_night'), this.tex.load('earth_clouds', false), this.tex.load('earth_aux', false)] : [])]);
    this.baseMap = m; this.u.uMap.value = m; this.u.uHasTex.value = 1; this.setTexel(m); if (n) { this.u.uNight.value = n; this.u.uCloud.value = c; this.u.uAux.value = a; } this.state = 'ready';
  }
  private setTexel(t: THREE.Texture) { const i = t.image as { width: number; height: number }; (this.u.uTexel.value as THREE.Vector2).set(1 / i.width, 1 / i.height); }
  dropHi(t: THREE.Texture) { if (this.u.uMap.value === t && this.baseMap) { this.u.uMap.value = this.baseMap; this.setTexel(this.baseMap); this.mode = ''; } for (const [k, n] of [['uNight', 'earth_night'], ['uCloud', 'earth_clouds']] as const) if (this.u[k].value === t) this.tex.load(n, k === 'uNight').then((b) => { this.u[k].value = b; }); }

  toggleCut(open: boolean, camDir: THREE.Vector3) {
    this.cutTarget = open ? 1 : 0; if (!open) return; const L = this.body.def.layers; if (!L) return;
    if (!this.cut) {
      this.cut = new THREE.Group(); const R = Array(5).fill(0), G = Array(5).fill(0), C = Array.from({ length: 5 }, () => new THREE.Color(0, 0, 0)); L.forEach((l, i) => { R[i] = l.r; G[i] = l.glow ?? 0; C[i].set(l.color); });
      const mk = (geo: THREE.BufferGeometry, show = 1, inset = 1) => { const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uR: { value: R }, uC: { value: C }, uG: { value: G }, uNL: { value: L.length }, uTime: this.u.uTime, uShow: { value: show }, uIn: { value: inset } }, fragmentShader: CUTFACE_FRAG, vertexShader: `#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec3 vO; void main(){ vO=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);\n#include <logdepthbuf_vertex>\n}` }); this.cutMats.push(m); const q = new THREE.Mesh(geo, m); q.frustumCulled = false; return q; };
      const quarter = new THREE.CircleGeometry(1, 96, 0, Math.PI / 2), floor = new THREE.CircleGeometry(1, 192); floor.rotateX(-Math.PI / 2); this.cut.add(mk(quarter, 0.66), mk(quarter, 0.9), mk(new THREE.SphereGeometry(L.at(-1)!.r, 96, 48), 1.12, 0.9), mk(floor, 1.04)); this.group.add(this.cut);
    }
    const p = this.u.uPole.value as THREE.Vector3; this.cutSide = camDir.dot(p) < 0 ? -1 : 1; const h = camDir.clone().addScaledVector(p, -camDir.dot(p)).normalize(), [e1, e2] = this.azBasis(); this.cutAz = Math.atan2(h.dot(e2), h.dot(e1)) + 0.12;
  }
  private azBasis(): [THREE.Vector3, THREE.Vector3] { const p = this.u.uPole.value as THREE.Vector3, e1 = new THREE.Vector3(1, 0, 0).addScaledVector(p, -p.x).normalize(); return [e1, new THREE.Vector3().crossVectors(p, e1)]; }

  /** cam: camera position in scene units (world axes, heliocentric) */
  update(cam: ArrayLike<number>, camera: THREE.PerspectiveCamera, time: number, dt: number, h: number, quality: number) {
    const b = this.body, d = b.def, g = this.group; if (!b.active) { g.visible = false; b.px = 0; return; }
    g.position.set(b.dpos[0] - cam[0], b.dpos[2] - cam[1], -b.dpos[1] - cam[2]); b.dist = g.position.length();
    b.px = (b.drad / Math.max(b.dist, b.drad * 1.0001)) * (h / 2) / Math.tan((camera.fov * Math.PI) / 360);
    const reach = d.ring ? d.ring.outer : d.id === 'sun' ? 7 : 1.1; const show = b.px * reach > (d.id === 'sun' ? 0.05 : 0.45);
    g.visible = show; if (!show) return;
    if (this.state === 'none' && b.px > 1.5) this.load();
    const u = this.u, R = b.drad, f = b.frame, X = toWorld(f.X), P = toWorld(f.P), Z = new THREE.Vector3().crossVectors(X, P); this.rot.makeBasis(X, P, Z); (u.uRot.value as THREE.Matrix3).setFromMatrix4(this.rot); (u.uPole.value as THREE.Vector3).copy(P);
    const q = new THREE.Quaternion().setFromRotationMatrix(this.rot);
    const sunW = new THREE.Vector3(-b.dpos[0], -b.dpos[2], b.dpos[1]), L = this.sim.blend.lineup;
    if (L > 0 && d.id !== 'sun') { const s = sunW.clone().normalize().lerp(ROW_LIGHT, L).normalize(); sunW.copy(s).multiplyScalar(1.5e5); }
    if (this.craft) { this.craft.quaternion.copy(q); this.craft.scale.setScalar(R); const lt = this.craft.userData.light as THREE.DirectionalLight; lt.position.copy(sunW).normalize().multiplyScalar(5).applyQuaternion(q.clone().invert()); return; }
    const mesh = this.mesh!; mesh.quaternion.copy(q); mesh.scale.copy(this.shape).multiplyScalar(R);
    if (!this.lumps) mesh.geometry = SPHERES[b.px > 420 ? 2 : b.px > 60 ? 1 : 0];
    const uc = u.uCam.value as THREE.Vector3; uc.copy(g.position).multiplyScalar(-1 / R);
    (u.uSun.value as THREE.Vector3).copy(sunW).multiplyScalar(1 / R); u.uSunR.value = (L > 0 ? 400 : this.sim.get('sun').drad) / R; u.uTime.value = time;
    const au = this.sim.sunDistAU(b); u.uLight.value = (d.shade === 'rock' ? (d.id === 'enceladus' || d.id === 'europa' ? 1.15 : 1.62) : d.shade === 'gas' ? 1.6 : d.shade === 'cloud' ? 1.35 : 1.8) * THREE.MathUtils.lerp(Math.pow(THREE.MathUtils.clamp(au, 0.25, 60), -0.16), 1, L);
    const surf = Math.max(1.001, uc.length()); u.uNear.value = d.lumpy ? 0.25 * THREE.MathUtils.smoothstep(b.px, 120, 600) : THREE.MathUtils.smoothstep(b.px, 350, 1500) * quality; u.uFill.value = L * 0.012;
    if (this.atmo) { this.atmo.visible = b.px > 4; this.atmo.quaternion.copy(q); this.atmo.scale.copy(mesh.scale).multiplyScalar(d.atmo!.top); this.atmo.geometry = b.px > 420 ? SPHERES[2] : SPHERES[1]; u.uFade.value = THREE.MathUtils.smoothstep(b.px, 4, 14); }
    if (this.ring) { this.ring.quaternion.copy(q); this.ring.scale.setScalar(R); this.ring.visible = b.px > (d.ring!.kind === 'saturn' ? 1 : 14); if (!this.atmo) u.uFade.value = 1; }
    if (d.id === 'sun') {
      this.corona!.quaternion.copy(camera.quaternion); this.corona!.scale.setScalar(R * 7); const a = THREE.MathUtils.smoothstep(b.px, 8, 150); u.uPower.value = THREE.MathUtils.lerp(9, 1.28, a) * (1 - 0.35 * L); (this.corona!.material as THREE.ShaderMaterial).uniforms.uPower.value = this.corePower * THREE.MathUtils.lerp(1.2, 0.62, a) * (1 - 0.93 * L); this.corona!.visible = b.px > 3;
    }
    if (d.shade === 'earth') { // clouds drift east a little; geomagnetic pole 80.7°N 72.7°W
      u.uCloudShift.value = -((this.sim.ut * 0.011) % 1); const la = 80.7 * Math.PI / 180, lo = -72.7 * Math.PI / 180; (u.uMag.value as THREE.Vector3).copy(X).multiplyScalar(Math.cos(la) * Math.cos(lo)).addScaledVector(Z, -Math.cos(la) * Math.sin(lo)).addScaledVector(P, Math.sin(la));
    }
    if (b.px > 6) this.occluders(R); else u.uOccN.value = 0;
    // hi-res streaming
    if (d.hi && b.px > 260 && this.state === 'ready') {
      const now = performance.now(), t = this.tex.hiRes(d.tex!, now); if (t && this.mode !== 'hi') { u.uMap.value = t; this.setTexel(t); this.mode = 'hi'; }
      if (d.shade === 'earth') { const c = this.tex.hiRes('earth_clouds', now, false); if (c) u.uCloud.value = c; const n = this.tex.hiRes('earth_night', now); if (n) u.uNight.value = n; }
    }
    // cutaway
    const k = this.cutOpen; this.cutOpen += (this.cutTarget - this.cutOpen) * Math.min(1, dt * 3.2); if (this.cutTarget === 0 && this.cutOpen < 0.004) this.cutOpen = 0; u.uCut.value = this.cutOpen;
    if (this.cut) { this.cut.visible = this.cutOpen > 0; if (k > 0 || this.cutOpen > 0) {
      const Q = P.clone().multiplyScalar(this.cutSide); (u.uCutP.value as THREE.Vector3).copy(Q); const th = this.cutOpen * 1.02, [e1, e2] = this.azBasis(), dir = (a: number) => e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
      (u.uCutA.value as THREE.Vector3).copy(dir(this.cutAz + th - Math.PI / 2)); (u.uCutB.value as THREE.Vector3).copy(dir(this.cutAz - th + Math.PI / 2));
      [1, -1].forEach((s, i) => { const x = dir(this.cutAz + s * th), m = new THREE.Matrix4().makeBasis(x, Q, new THREE.Vector3().crossVectors(x, Q)); this.cut!.children[i].quaternion.setFromRotationMatrix(m); this.cut!.children[i].scale.copy(this.shape).multiplyScalar(R * 0.9995); });
      for (const i of [2, 3]) { this.cut.children[i].quaternion.copy(q); this.cut.children[i].scale.copy(this.shape).multiplyScalar(i === 3 ? R * 0.9995 : R); }
    } }
    void surf;
  }
  /** nearest bodies whose shadow cone can touch this one, in this body's radii */
  private occluders(R: number) {
    const u = this.u, b = this.body; let n = 0; if (this.sim.blend.big > 0 || this.sim.blend.lineup > 0) { u.uOccN.value = 0; return; }
    const cand = b.parent ? [b.parent, ...b.parent.kids] : b.kids; const S = (u.uSun.value as THREE.Vector3), sd = S.length(), sl = S.clone().divideScalar(sd), O = new THREE.Vector3(), km = R * UNIT;
    const hits: { v: THREE.Vector4; s: number }[] = [];
    for (const o of cand) {
      if (o === b || !o.active || o.def.kind === 'craft') continue; toWorld([o.pos[0] - b.pos[0], o.pos[1] - b.pos[1], o.pos[2] - b.pos[2]], O).divideScalar(km); const al = O.dot(sl); if (al <= 0) continue;
      const w = (o.def.radius / km) * (o.id === 'earth' ? 1.012 : 1), miss = Math.sqrt(Math.max(0, O.lengthSq() - al * al)); if (miss < 1.02 + w + (al * (SUN_R * UNIT / km + w)) / sd) hits.push({ v: new THREE.Vector4(O.x, O.y, O.z, w), s: w });
    }
    hits.sort((a, c) => c.s - a.s); for (const t of hits.slice(0, MAX_OCC)) (u.uOcc.value as THREE.Vector4[])[n++].copy(t.v); u.uOccN.value = n;
  }
}
export { byId };
