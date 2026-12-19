import * as THREE from 'three';
import type { Engine } from '../engine';
import type { Body } from '../sim';

/** Name tags. Greedy de-cluttering: important names claim space first. */
export class Labels {
  private el = new Map<string, { n: HTMLElement; w: number; on: boolean }>(); private sky: { n: HTMLElement; dir: THREE.Vector3; kind: string }[] = []; private rank = new Map<string, number>(); private v = new THREE.Vector3();
  constructor(private e: Engine, private root: HTMLElement) {
    const R = { star: 0, planet: 1, dwarf: 3, moon: 2, comet: 4, asteroid: 5, craft: 4 } as const;
    e.sim.bodies.forEach((b, i) => { const n = document.createElement('span'); n.textContent = b.def.name; n.className = `lb lb-${b.def.kind}`; n.style.setProperty('--c', b.def.accent); root.append(n); this.el.set(b.id, { n, w: b.def.name.length * 6.6 + 18, on: false }); this.rank.set(b.id, R[b.def.kind] * 100 + (b.def.kind === 'moon' ? -b.def.radius / 100 : i) + (b.def.minor ? 60 : 0)); });
  }
  buildSky() { for (const s of this.e.sky.labels) { const n = document.createElement('span'); n.textContent = s.name; n.className = s.kind === 'con' ? 'lb-con' : 'lb-sky'; this.root.append(n); this.sky.push({ n, dir: s.dir, kind: s.kind }); } }
  private hidden(b: Body) { for (const o of this.e.sim.bodies) if (o !== b && o.px > 6 && o.dist < b.dist && Math.hypot(o.vx - b.vx, o.vy - b.vy) < o.px * 0.97) return true; return false; }
  update() {
    const e = this.e, t = e.rig.target, show = e.layers.labels && !e.rig.obs, used: number[][] = []; const px0 = document.body.classList.contains('panel-open') && !document.body.matches('.touring,.clean') && e.w >= 900 ? e.w - 372 : 1e9; const list = [...e.sim.bodies].sort((a, b) => (a === t ? -1 : this.rank.get(a.id)!) - (b === t ? -1 : this.rank.get(b.id)!));
    for (const b of list) {
      const L = this.el.get(b.id)!; let ok = show && b.front && e.shown(b) && b.px < Math.min(e.h * 0.16, 130) && b.vx > -40 && b.vx < e.w + 40 && b.vy > 0 && b.vy < e.h;
      if (ok && b.parent) { const s = Math.hypot(b.vx - b.parent.vx, b.vy - b.parent.vy); ok = s > Math.max(26, b.parent.px * 1.02 + 6) && (b.parent.px > 1.2 || b === t || b.parent === t); if (b.def.kind === 'craft' && b !== t && b.parent !== t) ok = false; }
      if (ok && b.def.minor && b !== t && Math.hypot(...b.pos) > 2.2e9 && b.def.kind !== 'craft') ok = false; if (ok && b.vx + b.px + 60 > px0 && b.vy > 76 && b.vy < e.h - 96) ok = false; if (ok && this.hidden(b)) ok = false;
      if (ok) { const x = b.vx + b.px + 9, y = b.vy - 8, r = [x, y, x + L.w, y + 16]; if (used.some((u) => r[0] < u[2] && r[2] > u[0] && r[1] < u[3] && r[3] > u[1])) ok = false; else { used.push(r); L.n.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; } }
      if (ok !== L.on) { L.on = ok; L.n.classList.toggle('on', ok); }
    }
    const con = e.layers.con; for (const s of this.sky) { const on = con; if (on) { this.v.copy(s.dir).applyMatrix4(e.camera.matrixWorldInverse); const f = this.v.z < 0; this.v.applyMatrix4(e.camera.projectionMatrix); const vis = f && Math.abs(this.v.x) < 1.05 && Math.abs(this.v.y) < 1.05; s.n.classList.toggle('on', vis); if (vis) s.n.style.transform = `translate(${((this.v.x * 0.5 + 0.5) * e.w + (s.kind === 'star' ? 8 : 0)).toFixed(1)}px,${((0.5 - this.v.y * 0.5) * e.h).toFixed(1)}px)`; } else s.n.classList.remove('on'); }
  }
}
