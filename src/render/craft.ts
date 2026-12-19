import * as THREE from 'three';
/** Simple but recognisable spacecraft, modelled to fit a unit sphere. Each carries its own sun light (layer-free, parented to the model). */
const M = {
  white: () => new THREE.MeshStandardMaterial({ color: '#d9dbdd', roughness: 0.55, metalness: 0.1 }), dark: () => new THREE.MeshStandardMaterial({ color: '#2b2d31', roughness: 0.6, metalness: 0.3 }),
  gold: () => new THREE.MeshStandardMaterial({ color: '#d49a3a', roughness: 0.32, metalness: 0.55, emissive: '#3a2405', emissiveIntensity: 0.5 }), steel: () => new THREE.MeshStandardMaterial({ color: '#a4abb3', roughness: 0.4, metalness: 0.5 }),
  solar: () => new THREE.MeshStandardMaterial({ color: '#1b2a5c', roughness: 0.3, metalness: 0.35, emissive: '#0a1436', emissiveIntensity: 0.6, side: THREE.DoubleSide }), orange: () => new THREE.MeshStandardMaterial({ color: '#b86d2a', roughness: 0.45, metalness: 0.45, emissive: '#3b1d06', emissiveIntensity: 0.5, side: THREE.DoubleSide }),
};
const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };
const cyl = (r: number, l: number, m: THREE.Material, axis: 'x' | 'y' | 'z', x = 0, y = 0, z = 0, r2 = r) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, l, 20), m); if (axis === 'x') o.rotation.z = Math.PI / 2; if (axis === 'z') o.rotation.x = Math.PI / 2; o.position.set(x, y, z); return o; };
/** parabolic dish opening toward +X (the body frame's X axis points at Earth) */
const dish = (r: number, depth: number, m: THREE.MeshStandardMaterial) => { const pts = Array.from({ length: 14 }, (_, i) => { const t = i / 13; return new THREE.Vector2(r * t + 1e-4, depth * t * t); }); m.side = THREE.DoubleSide; const o = new THREE.Mesh(new THREE.LatheGeometry(pts, 48), m); o.rotation.z = -Math.PI / 2; return o; };

/** photovoltaic blanket: rows of cells with thin silver joints */
function cells() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d')!; x.fillStyle = '#3d4258'; x.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 32; i++) for (let j = 0; j < 8; j++) { const v = 0.85 + 0.3 * Math.abs(Math.sin(i * 12.9 + j * 78.2)); x.fillStyle = `rgb(${24 * v},${38 * v},${86 * v})`; x.fillRect(i * 16 + 1, j * 16 + 1 + (j === 4 ? 2 : 0), 14, 14 - (j === 3 ? 2 : 0)); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function iss() {
  const g = new THREE.Group(), s = M.steel(), w = M.white(), k = M.dark(), gold = M.gold(), r = M.white(); const p = new THREE.MeshStandardMaterial({ map: cells(), roughness: 0.35, metalness: 0.25, side: THREE.DoubleSide });
  for (const [y, z] of [[0.028, 0.028], [-0.028, 0.028], [0.028, -0.028], [-0.028, -0.028]]) g.add(box(0.008, 0.008, 1.8, s, y, z * 1, 0)); for (let i = 0; i < 36; i++) { const z = -0.88 + i * 0.0503; g.add(box(0.06, 0.006, 0.006, s, 0, i % 2 ? 0.028 : -0.028, z), box(0.006, 0.075, 0.006, s, i % 2 ? 0.028 : -0.028, 0, z)); } // lattice truss
  for (const z of [-0.84, -0.62, 0.62, 0.84]) { for (const x of [-1, 1]) { for (const q of [-0.042, 0.042]) g.add(box(0.6, 0.003, 0.074, p, x * 0.37, 0, z + q)); g.add(box(0.64, 0.01, 0.008, s, x * 0.36, 0.004, z)); } g.add(cyl(0.03, 0.07, gold, 'y', 0, 0, z)); }
  for (const z of [-0.32, 0.32]) for (let i = 0; i < 3; i++) g.add(box(0.36, 0.004, 0.066, r, -0.24, -0.02, z + (i - 1) * 0.072)); // radiators
  const y = -0.085; const mod = (rad: number, len: number, ax: 'x' | 'y' | 'z', a: number, b: number, c: number, m = w) => { g.add(cyl(rad, len, m, ax, a, b, c)); for (const e of [-1, 1]) { const o = ax === 'x' ? [a + e * len / 2, b, c] : ax === 'y' ? [a, b + e * len / 2, c] : [a, b, c + e * len / 2]; g.add(cyl(rad * 0.72, 0.03, k, ax, o[0], o[1], o[2])); } };
  mod(0.052, 0.2, 'x', 0.0, y, 0); mod(0.05, 0.14, 'x', 0.2, y, 0); mod(0.05, 0.15, 'z', 0.2, y, 0.14); mod(0.05, 0.22, 'z', 0.2, y, -0.18); mod(0.05, 0.12, 'x', -0.19, y, 0); mod(0.044, 0.22, 'x', -0.37, y, 0, r); mod(0.036, 0.14, 'x', -0.56, y, 0); mod(0.048, 0.13, 'y', -0.1, y - 0.11, 0); mod(0.04, 0.12, 'y', 0.02, y + 0.11, 0.0); mod(0.026, 0.12, 'y', -0.4, y - 0.1, 0); mod(0.024, 0.1, 'x', -0.68, y, 0, gold); g.add(cyl(0.02, 0.03, k, 'y', -0.1, y - 0.19, 0, 0.03));
  for (const z of [-0.17, 0.17]) g.add(box(0.09, 0.003, 0.2, p, -0.4, y, z), box(0.07, 0.003, 0.16, p, -0.58, y, z * 0.9));
  const o = new THREE.Group(); o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0))); o.add(g); return o; // +y up, away from Earth
}
function voyager(pale = '#e8e6df') {
  const g = new THREE.Group(), w = M.white(); w.color.set(pale); const bus = M.gold(), s = M.steel(), k = M.dark();
  const d = dish(0.5, 0.14, w); d.position.x = 0.05; g.add(d, cyl(0.07, 0.1, s, 'x', 0.24), cyl(0.2, 0.13, bus, 'x', -0.07)); for (const [y, z] of [[0.09, 0], [-0.05, 0.08], [-0.05, -0.08]]) { const t = cyl(0.006, 0.26, s, 'x', 0.14, y, z); g.add(t); }
  g.add(box(0.015, 0.015, 1.5, s, -0.1, 0.1, 0.85)); for (let i = 0; i < 3; i++) g.add(cyl(0.05, 0.12, k, 'y', -0.12, -0.32 - i * 0.15, -0.12)); g.add(box(0.015, 0.55, 0.015, s, -0.12, -0.32, -0.05)); // magnetometer boom, RTGs
  g.add(box(0.015, 0.5, 0.015, s, -0.12, 0.36, 0)); g.add(box(0.1, 0.1, 0.16, k, -0.08, 0.62, 0)); for (const a of [0.8, -0.8]) { const t = cyl(0.004, 1.2, s, 'y', -0.15, Math.cos(a) * -0.5, Math.sin(a) * -0.6); t.rotation.x = a; g.add(t); }
  return g;
}
function horizons() { const g = new THREE.Group(), gold = M.gold(), sh = new THREE.Shape([new THREE.Vector2(-0.4, -0.3), new THREE.Vector2(0.45, -0.12), new THREE.Vector2(0.45, 0.12), new THREE.Vector2(-0.4, 0.3)]); const b = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: false }), gold); b.rotation.y = -Math.PI / 2; b.position.x = 0.02; g.add(b); const d = dish(0.42, 0.11, M.white()); d.position.x = 0.08; g.add(d, cyl(0.06, 0.42, M.dark(), 'z', -0.08, 0, 0.68), cyl(0.05, 0.16, M.steel(), 'x', 0.24)); return g; }
function cassini() { const g = new THREE.Group(), d = dish(0.46, 0.12, M.white()); d.position.x = 0.42; g.add(d, cyl(0.15, 0.85, M.gold(), 'x', 0), cyl(0.2, 0.1, M.dark(), 'x', 0.3), cyl(0.07, 0.16, M.steel(), 'x', -0.5), cyl(0.26, 0.07, M.gold(), 'z', 0.02, 0, 0.2)); g.add(box(0.012, 1.0, 0.012, M.steel(), 0.1, 0.6, 0)); for (const a of [0, 2.1, 4.2]) { const c = cyl(0.045, 0.2, M.dark(), 'y', -0.35, Math.cos(a) * 0.24, Math.sin(a) * 0.24); g.add(c); } return g; }
function jwst() {
  const g = new THREE.Group(), gold = new THREE.MeshStandardMaterial({ color: '#ffc04a', roughness: 0.18, metalness: 0.7, emissive: '#6b3c00', emissiveIntensity: 0.55 });
  const hex = new THREE.CylinderGeometry(0.098, 0.098, 0.014, 6); const pos: [number, number][] = []; for (let q = -2; q <= 2; q++) for (let r = -2; r <= 2; r++) if (Math.abs(q + r) <= 2 && (q || r)) pos.push([q, r]);
  for (const [q, r] of pos) { const m = new THREE.Mesh(hex, gold), y = 0.172 * (r + q / 2), z = 0.149 * q; m.rotation.z = Math.PI / 2; m.position.set(-0.1 + (y * y + z * z) * 0.12, y + 0.38, z); g.add(m); } // 18 segments facing away from the Sun
  for (let i = 0; i < 5; i++) { const s = new THREE.Shape([new THREE.Vector2(-0.95, 0), new THREE.Vector2(0, 0.5), new THREE.Vector2(0.95, 0), new THREE.Vector2(0, -0.5)]); const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshStandardMaterial({ color: i === 0 ? '#c9a7c6' : '#bdb6c9', roughness: 0.28, metalness: 0.5, side: THREE.DoubleSide, emissive: '#221a2a' })); m.rotation.set(Math.PI / 2, 0, 0); m.rotation.y = 0; m.position.set(0, -0.05 - i * 0.022, 0); m.scale.setScalar(1 - i * 0.02); g.add(m); }
  for (const a of [0, 2.2, -2.2]) { const t = cyl(0.007, 0.85, M.dark(), 'x', -0.5, 0.38 + Math.cos(a) * 0.2, Math.sin(a) * 0.2); g.add(t); } g.add(cyl(0.05, 0.02, gold, 'x', -0.9, 0.38, 0), box(0.2, 0.16, 0.2, M.gold(), 0.1, -0.22, 0), box(0.06, 0.02, 0.6, M.solar(), 0.2, -0.3, 0));
  const w = new THREE.Group(); g.rotation.z = -Math.PI / 2 + 0.35; w.add(g); return w;
}
export function buildCraft(id: string): THREE.Object3D {
  const g = new THREE.Group(), m = id === 'iss' ? iss() : id === 'jwst' ? jwst() : id === 'cassini' ? cassini() : id === 'newhorizons' ? horizons() : voyager(id === 'pioneer10' ? '#cfc9bb' : undefined);
  g.add(m); m.traverse((o) => { o.frustumCulled = false; });
  // one directional sun per visible craft; only the craft being viewed is ever close enough to render
  const l = new THREE.DirectionalLight('#fff4e2', 3.4); g.add(l, l.target); g.add(new THREE.AmbientLight('#9fb0cc', 0.6)); g.userData.light = l; if (id === 'iss') { const e = new THREE.DirectionalLight('#8fb6ff', 0.9); e.position.set(5, 0, 0); g.add(e, e.target); } return g;
}
