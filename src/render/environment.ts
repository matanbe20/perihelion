import * as THREE from 'three';
import { AU, D2R, radec, TAU, GM_SUN, DAY, cross as vcross, type V3 } from '../astro/vec';
import { tt } from '../astro/time';
import { UNIT, type Body, type Sim } from '../sim';
import { LINE_FRAG, LINE_VERT, NOISE } from './glsl';
import { toWorld } from './bodyview';
import type { Textures } from './textures';

const AUU = AU / UNIT;
export interface SkyData { stars: number[]; names: [string, number, number, number][]; lines: number[][][]; con: [string, number, number, number][] }

/** B−V colour index -> approximate blackbody RGB (linear) */
function bvColor(bv: number): [number, number, number] {
  const T = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)), t = T / 100; let r = 1, g: number, b: number;
  if (t > 66) r = Math.min(1, 1.2929 * Math.pow(t - 60, -0.1332)); g = t <= 66 ? 0.39 * Math.log(t) - 0.6318 : 1.1299 * Math.pow(t - 60, -0.0755); b = t >= 66 ? 1 : t <= 19 ? 0 : 0.5432 * Math.log(t - 10) - 1.1963;
  return [r, Math.min(1, Math.max(0, g)), Math.min(1, Math.max(0, b))].map((c) => Math.pow(c, 2.2)) as [number, number, number];
}

export class Sky {
  group = new THREE.Group(); private star: THREE.ShaderMaterial; private mw: THREE.ShaderMaterial; lines: THREE.LineSegments; dim = 1; labels: { name: string; dir: THREE.Vector3; kind: 'star' | 'con' }[] = [];
  constructor(scene: THREE.Scene, data: SkyData, tex: Textures) {
    this.group.renderOrder = -10; scene.add(this.group);
    this.mw = new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthTest: false, depthWrite: false, uniforms: { uMap: { value: null }, uK: { value: 0 } }, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vU; uniform sampler2D uMap; uniform float uK; void main(){ vec3 c=texture2D(uMap,vU).rgb; c=pow(c,vec3(1.0)); gl_FragColor=vec4(c*uK,1.); }' });
    const m = new THREE.Mesh(new THREE.SphereGeometry(100, 64, 32), this.mw); m.frustumCulled = false; m.renderOrder = -12;
    // galactic frame: X to the galactic centre, Y to the north galactic pole; longitude increases leftward seen from inside
    const X = toWorld(radec(266.405, -28.936)).normalize(), Y = toWorld(radec(192.8595, 27.1283)).normalize(), E = new THREE.Vector3().crossVectors(Y, X); m.matrixAutoUpdate = false; m.matrix.makeBasis(X, Y, E); this.group.add(m);
    tex.load('milkyway').then((t) => { this.mw.uniforms.uMap.value = t; this.mwOn = 1; }).catch(() => { m.visible = false; });
    const n = data.stars.length / 4, p = new Float32Array(n * 3), c = new Float32Array(n * 3), s = new Float32Array(n), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) { const [ra, dec, mag, bv] = data.stars.slice(i * 4, i * 4 + 4); toWorld(radec(ra, dec), v); p.set([v.x * 50, v.y * 50, v.z * 50], i * 3); c.set(bvColor(bv), i * 3); s[i] = mag; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aC', new THREE.BufferAttribute(c, 3)); g.setAttribute('aM', new THREE.BufferAttribute(s, 1));
    this.star = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: { value: 1 }, uK: { value: 1 }, uT: { value: 0 } },
      vertexShader: 'attribute vec3 aC; attribute float aM; uniform float uPx; varying vec3 vC; varying float vF; void main(){ float f=pow(10.,-.4*(aM-1.)); float s=clamp(1.35+2.5*pow(f,.42),1.5,9.); vF=clamp(pow(f,.80)*2.3+.010,0.,6.); vC=mix(vec3(dot(aC,vec3(.33))),aC,1.15); gl_PointSize=s*uPx; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform float uK; varying vec3 vC; varying float vF; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=exp(-r*r*5.)*smoothstep(1.,.7,r); gl_FragColor=vec4(max(vec3(0.),vC)*a*vF*uK,1.); }' });
    const pts = new THREE.Points(g, this.star); pts.frustumCulled = false; pts.renderOrder = -11; this.group.add(pts);
    const L: number[] = []; for (const seg of data.lines) for (let i = 0; i + 1 < seg.length; i++) { const a = toWorld(radec(seg[i][0], seg[i][1])).multiplyScalar(49), b = toWorld(radec(seg[i + 1][0], seg[i + 1][1])).multiplyScalar(49); const d = b.clone().sub(a).normalize().multiplyScalar(0.5); a.add(d); b.sub(d); L.push(a.x, a.y, a.z, b.x, b.y, b.z); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(L, 3)); this.lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#5f83b8', transparent: true, opacity: 0, depthTest: false, depthWrite: false })); this.lines.frustumCulled = false; this.lines.renderOrder = -11; this.lines.visible = false; this.group.add(this.lines);
    for (const [nm, ra, dec] of data.names) this.labels.push({ name: nm, dir: toWorld(radec(ra, dec)), kind: 'star' }); for (const [nm, ra, dec] of data.con) this.labels.push({ name: nm, dir: toWorld(radec(ra, dec)), kind: 'con' });
  }
  private mwOn = 0; private mwK = 0; conOn = false;
  update(dt: number, px: number) {
    this.mwK += (this.mwOn - this.mwK) * Math.min(1, dt * 1.2); this.mw.uniforms.uK.value = 0.5 * this.mwK * this.dim * this.dim; this.star.uniforms.uK.value = this.dim; this.star.uniforms.uPx.value = px;
    const m = this.lines.material as THREE.LineBasicMaterial; m.opacity += ((this.conOn ? 0.5 : 0) - m.opacity) * Math.min(1, dt * 4); this.lines.visible = m.opacity > 0.01;
  }
}

/** 46,000 belt objects drawn as points, each solving its own Kepler orbit on the GPU. Populations follow the real resonance structure. */
export class Belts {
  points: THREE.Points; private mat: THREE.ShaderMaterial; private M0: Float32Array; private n: Float32Array; private aM: THREE.BufferAttribute; private base = 1e99; on = 1; private k = 1;
  constructor(scene: THREE.Scene, sim: Sim, count = 1) {
    let sd = 1234567; const R = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; }, N01 = () => Math.sqrt(-2 * Math.log(R() + 1e-9)) * Math.cos(TAU * R()), ray = (s: number) => s * Math.sqrt(-2 * Math.log(R() + 1e-9));
    const A: number[] = [], B: number[] = [], C: number[] = [], M: number[] = []; const gaps: [number, number][] = [[2.065, 0.02], [2.502, 0.022], [2.825, 0.014], [2.958, 0.011], [3.279, 0.05]]; // Kirkwood gaps
    const push = (a: number, e: number, i: number, c: number[], lon?: number) => { const O = R() * TAU, w = R() * TAU; A.push(a * AUU, Math.min(e, 0.9), i); B.push(O, w); M.push(lon === undefined ? R() * TAU : lon - O - w); const s = 0.6 + R() * 0.6; C.push(c[0] * s, c[1] * s, c[2] * s, Math.pow(R(), 5)); };
    for (let i = 0; i < 24000 * count; i++) { let a = 0; do { const u = R(); a = u < 0.3 ? 2.1 + R() * 0.4 : u < 0.68 ? 2.5 + R() * 0.33 : 2.82 + R() * 0.46; } while (gaps.some(([g, w]) => Math.abs(a - g) < w * (0.6 + R() * 0.7))); push(a, 0.04 + ray(0.1), ray(0.12), a < 2.5 ? [1, 0.82, 0.64] : a < 2.82 ? [0.86, 0.79, 0.7] : [0.66, 0.68, 0.72]); }
    for (let i = 0; i < 900 * count; i++) push(3.97 + N01() * 0.02, 0.1 + R() * 0.15, ray(0.1), [0.7, 0.56, 0.46]); // Hildas
    const ju = sim.relPosition(sim.get('jupiter'), 0)!, lj = Math.atan2(ju[1], ju[0]); for (let i = 0; i < 4200 * count; i++) { const s = R() < 0.6 ? 1 : -1; push(5.2026 + N01() * 0.012, ray(0.045), ray(0.19), [0.72, 0.52, 0.4], lj + s * (Math.PI / 3) + N01() * 0.2); } // Trojans at L4 and L5
    for (let i = 0; i < 17000 * count; i++) { const u = R(); if (u < 0.22) push(39.45 + N01() * 0.14, 0.1 + R() * 0.2, ray(0.17), [0.85, 0.62, 0.5]); else if (u < 0.8) push(42.2 + R() * 5.2, ray(0.05), R() < 0.55 ? ray(0.035) : ray(0.22), [0.95, 0.56, 0.42]); else { const q = 33 + R() * 6, a = 48 + Math.pow(R(), 1.8) * 70; push(a, 1 - q / a, ray(0.24), [0.62, 0.7, 0.85]); } }
    const n = M.length; this.M0 = Float32Array.from(M); this.n = new Float32Array(n); for (let i = 0; i < n; i++) this.n[i] = Math.sqrt(GM_SUN / (A[i * 3] * UNIT) ** 3) * DAY;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(A, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(B, 2)); g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 4)); g.setAttribute('aN', new THREE.BufferAttribute(this.n, 1)); this.aM = new THREE.BufferAttribute(new Float32Array(n), 1); this.aM.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aM', this.aM);
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uCamP: { value: new THREE.Vector3() }, uDt: { value: 0 }, uPx: { value: 1 }, uK: { value: 1 }, uAU: { value: AUU } },
      vertexShader: `#include <common>\n#include <logdepthbuf_pars_vertex>
        attribute vec2 aB; attribute vec4 aC; attribute float aN,aM; uniform vec3 uCamP; uniform float uDt,uPx,uK,uAU; varying vec4 vC;
        void main(){ float a=position.x,e=position.y,M=mod(aM+aN*uDt+PI,2.*PI)-PI,E=M+e*sin(M); for(int i=0;i<4;i++) E-=(E-e*sin(E)-M)/(1.-e*cos(E));
          float x=a*(cos(E)-e),y=a*sqrt(1.-e*e)*sin(E),cO=cos(aB.x),sO=sin(aB.x),cw=cos(aB.y),sw=sin(aB.y),ci=cos(position.z),si=sin(position.z);
          vec3 p=vec3((cO*cw-sO*sw*ci)*x+(-cO*sw-sO*cw*ci)*y,(sO*cw+cO*sw*ci)*x+(-sO*sw+cO*cw*ci)*y,sw*si*x+cw*si*y); vec3 w=vec3(p.x,p.z,-p.y)-uCamP;
          gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); float d=length(w)/uAU; float big=aC.w; float near=clamp(2.2/(d+.12),0.,1.);
          gl_PointSize=uPx*(1.15+big*1.6+near*1.2); float far=a>12.*uAU?clamp(34./(d+4.),.15,1.)*.62:clamp(5.2/(d+1.2),.05,1.)*.62; vC=vec4(aC.rgb*(.55+big*1.5),far*uK);
          #include <logdepthbuf_vertex>
        }`, fragmentShader: `#include <common>\n#include <logdepthbuf_pars_fragment>\nvarying vec4 vC; void main(){\n#include <logdepthbuf_fragment>\nfloat r=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.2,r); gl_FragColor=vec4(vC.rgb*a*vC.a,1.); }` });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 1; scene.add(this.points);
  }
  update(ut: number, cam: ArrayLike<number>, px: number, dt: number, lineup: number, dim = 1) {
    this.k += (this.on - this.k) * Math.min(1, dt * 4); const k = this.k * (1 - lineup) * dim; this.points.visible = k > 0.01; if (!this.points.visible) return;
    const t = tt(ut); if (Math.abs(t - this.base) > 1200) { this.base = t; const a = this.aM.array as Float32Array; for (let i = 0; i < a.length; i++) { const m = this.M0[i] + this.n[i] * t; a[i] = m - TAU * Math.floor(m / TAU); } this.aM.needsUpdate = true; }
    const u = this.mat.uniforms; u.uDt.value = t - this.base; u.uPx.value = px; u.uK.value = k; (u.uCamP.value as THREE.Vector3).set(cam[0], cam[1], cam[2]);
  }
}

/** Dust and ion tails. Dust grains follow the push of sunlight and lag behind; ions stream straight away from the Sun. */
export class CometTail {
  points: THREE.Points; private mat: THREE.ShaderMaterial; private glow: THREE.Sprite; static tex: THREE.Texture;
  constructor(public body: Body, scene: THREE.Scene) {
    const n = 15000, a = new Float32Array(n * 4), b = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const r = Math.random; a.set([Math.pow(r(), 1.7), r(), i < n * 0.4 ? 1 : 0, r()], i * 4); const g = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(TAU * r()); b.set([g(), g(), g()], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(b, 3)); g.setAttribute('aA', new THREE.BufferAttribute(a, 4));
    const d = body.def.tail!; this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uS: { value: new THREE.Vector3() }, uV: { value: new THREE.Vector3() }, uL: { value: 1 }, uT: { value: 0 }, uK: { value: 0 }, uH: { value: 1000 }, uGas: { value: d.gas }, uDust: { value: d.dust } },
      vertexShader: `#include <common>\n#include <logdepthbuf_pars_vertex>\n${NOISE}
        attribute vec4 aA; uniform vec3 uS,uV; uniform float uL,uT,uK,uH,uGas,uDust; varying vec4 vC;
        void main(){ vec3 p; vec3 c; float a,w; float t=fract(aA.x+uT*(aA.z>.5?.05:.012)); vec3 B=normalize(cross(uS,uV));
          if(aA.z>.5){ float ray=floor(aA.y*13.); vec3 o=h33(vec3(ray,3.,7.))-.5; float wob=sin(t*9.-uT*1.4+ray)*.006*t; w=uL*(.0025+.022*t); p=uS*uL*1.25*t*uGas+(uV*(o.x*.16+wob)+B*(o.y*.16+wob))*uL*t*.75+position*w*.32; c=vec3(.22,.52,1.); a=pow(1.-t,1.5)*.55*uGas; }
          else { float beta=.12+.88*aA.y,tt=t; float out_=beta*tt*tt; p=uS*uL*.95*out_*uDust-uV*uL*.62*pow(beta,.5)*tt*tt*tt*uDust*(.75+.5*aA.w); w=uL*(.0025+.034*tt); p+=position*w*vec3(.9)*.9; float str=.6+.8*vn(vec3(aA.y*26.,tt*4.,1.)); c=vec3(1.,.80,.56); a=pow(1.-tt,1.25)*.50*uDust*str*(.3+.7*smoothstep(0.,.3,tt)); }
          vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; float px=w*1.6*uH/max(1e-6,-mv.z); float s=clamp(px,1.5,46.); gl_PointSize=s; float dens=clamp(px*px/(s*s),0.,1.5); vC=vec4(c,a*uK*dens*clamp(7./s,.06,1.)*smoothstep(0.,uL*.02,-mv.z));
          #include <logdepthbuf_vertex>
        }`, fragmentShader: `#include <common>\n#include <logdepthbuf_pars_fragment>\nvarying vec4 vC; void main(){\n#include <logdepthbuf_fragment>\nfloat r=length(gl_PointCoord-.5)*2.; float a=exp(-r*r*3.5)*smoothstep(1.,.6,r); gl_FragColor=vec4(vC.rgb*vC.a*a*.20,1.); }` });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 6; scene.add(this.points);
    if (!CometTail.tex) { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!, gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.12, 'rgba(220,245,255,.55)'); gr.addColorStop(0.4, 'rgba(150,225,235,.13)'); gr.addColorStop(1, 'rgba(100,200,220,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); CometTail.tex = new THREE.CanvasTexture(c); }
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: CometTail.tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); this.glow.renderOrder = 6; scene.add(this.glow);
  }
  update(cam: ArrayLike<number>, vel: V3, time: number, h: number, fov: number, lineup: number) {
    const b = this.body, r = Math.hypot(...b.pos) / AU, act = THREE.MathUtils.smoothstep(4.5 - r, 0, 2.6) * (1 - lineup); this.points.visible = this.glow.visible = b.active && act > 0.01; if (!this.points.visible) return;
    const L = AUU * 0.34 * act * Math.pow(Math.max(r, 0.3), -0.45), p = this.points.position.set(b.dpos[0] - cam[0], b.dpos[2] - cam[1], -b.dpos[1] - cam[2]), d = p.length(); this.glow.position.copy(p);
    const u = this.mat.uniforms, S = toWorld(b.pos, u.uS.value as THREE.Vector3).normalize(), V = toWorld(vel, u.uV.value as THREE.Vector3); V.addScaledVector(S, -V.dot(S)).normalize(); const near = THREE.MathUtils.smoothstep(Math.log10(d / b.drad), 1.5, 4.5);
    u.uL.value = L; u.uT.value = time; u.uK.value = act * (0.12 + 0.88 * near); u.uH.value = h / (2 * Math.tan((fov * Math.PI) / 360)); const s = Math.min(L * 0.045, d * 0.22); this.glow.scale.setScalar(s); (this.glow.material as THREE.SpriteMaterial).opacity = act * (0.06 + 0.6 * near) * 0.5;
  }
}

export class Ribbon {
  mesh: THREE.Mesh; data: Float32Array; private buf: THREE.InstancedInterleavedBuffer; private geo: THREE.InstancedBufferGeometry; mat: THREE.ShaderMaterial;
  constructor(scene: THREE.Scene, public n: number, color: string, res: THREE.Vector2, width = 1.4) {
    this.data = new Float32Array(n * 4); this.buf = new THREE.InstancedInterleavedBuffer(this.data, 4, 1); this.buf.setUsage(THREE.DynamicDrawUsage); const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3)); g.setIndex([0, 2, 1, 1, 2, 3]); g.setAttribute('aA', new THREE.InterleavedBufferAttribute(this.buf, 4, 0)); g.setAttribute('aB', new THREE.InterleavedBufferAttribute(this.buf, 4, 4)); g.instanceCount = n - 1;
    this.mat = new THREE.ShaderMaterial({ ...{ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }, uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 1 }, uWidth: { value: width }, uRes: { value: res } }, vertexShader: LINE_VERT, fragmentShader: LINE_FRAG });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; scene.add(this.mesh);
  }
  commit(n = this.n) { this.geo.instanceCount = Math.max(0, n - 1); this.buf.needsUpdate = true; }
}
export const toV3 = (v: V3) => v; export { vcross, D2R };
