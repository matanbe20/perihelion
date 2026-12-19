import * as THREE from 'three';

/** Streams maps in off-thread: 2K first, 8K when the camera gets close, evicting the least recently used. */
export class Textures {
  private base = new Map<string, Promise<THREE.Texture>>();
  private hi = new Map<string, { tex?: THREE.Texture; used: number }>();
  private loader = new THREE.ImageBitmapLoader();
  readonly aniso: number;
  constructor(private gl: THREE.WebGLRenderer, public maxHi = 3) {
    this.loader.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    this.aniso = Math.min(8, gl.capabilities.getMaxAnisotropy());
  }
  private async fetch(url: string, srgb: boolean): Promise<THREE.Texture> {
    const bmp = await this.loader.loadAsync(url);
    const t = new THREE.Texture(bmp as unknown as HTMLImageElement);
    t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = this.aniso; t.needsUpdate = true;
    this.gl.initTexture(t); // pay the upload cost here rather than mid-frame
    return t;
  }
  load(name: string, srgb = true, ext = 'webp'): Promise<THREE.Texture> {
    const k = name; let p = this.base.get(k);
    if (!p) { p = this.fetch(`tex/${name}.${ext}`, srgb); this.base.set(k, p); }
    return p;
  }
  private loading = 0;
  /** returns the hi-res map if resident, otherwise starts loading it */
  hiRes(name: string, now: number, srgb = true): THREE.Texture | null {
    const e = this.hi.get(name);
    if (e) { e.used = now; return e.tex ?? null; }
    if (this.loading > 0) return null;
    const slot: { tex?: THREE.Texture; used: number } = { used: now }; this.hi.set(name, slot); this.loading++;
    this.fetch(`tex/${name}_hi.webp`, srgb).then((t) => { slot.tex = t; this.evict(); }).catch(() => { /* keep the 2K map */ }).finally(() => { this.loading--; });
    return null;
  }
  onEvict: (t: THREE.Texture) => void = () => {};
  private evict() {
    const live = [...this.hi].filter(([, v]) => v.tex).sort((a, b) => a[1].used - b[1].used);
    while (live.length > this.maxHi) { const [k, v] = live.shift()!; this.onEvict(v.tex!); (v.tex!.image as ImageBitmap).close?.(); v.tex!.dispose(); this.hi.delete(k); }
  }
}

/** One-row ring profile (colour + opacity) for the faint ring systems, from published ring radii */
export function ringProfile(kind: 'uranus' | 'neptune' | 'jupiter', radius: number, inner: number, outer: number): THREE.DataTexture {
  const W = 4096, d = new Uint8Array(W * 4); const A = new Float32Array(W), col: [number, number, number] = kind === 'uranus' ? [126, 124, 124] : kind === 'neptune' ? [140, 124, 118] : [168, 122, 92];
  const put = (km: number, w: number, a: number) => { const c = ((km / radius - inner) / (outer - inner)) * W, s = Math.max(0.9, (w / radius / (outer - inner)) * W * 0.5); for (let x = Math.max(0, Math.floor(c - s * 4)); x < Math.min(W, c + s * 4); x++) A[x] = Math.max(A[x], a * Math.exp(-(((x - c) / s) ** 2))); };
  const band = (a: number, b: number, v: number) => { for (let x = 0; x < W; x++) { const km = (inner + ((x + 0.5) / W) * (outer - inner)) * radius; if (km > a && km < b) A[x] = Math.max(A[x], v * Math.min(1, (km - a) / ((b - a) * 0.1 + 1), (b - km) / ((b - a) * 0.1 + 1))); } };
  if (kind === 'uranus') { for (const [r, w, a] of [[41837, 20, 0.3], [42234, 20, 0.35], [42571, 20, 0.3], [44718, 24, 0.5], [45661, 24, 0.45], [47176, 20, 0.25], [47627, 20, 0.5], [48300, 22, 0.5], [50024, 16, 0.12], [51149, 96, 0.85]]) put(r, w, a); band(41000, 51500, 0.012); }
  if (kind === 'neptune') { band(41000, 43000, 0.03); put(53200, 110, 0.22); band(53200, 57200, 0.04); put(57200, 100, 0.1); put(62932, 60, 0.3); }
  if (kind === 'jupiter') { band(100000, 122500, 0.004); band(122500, 129000, 0.016); put(128940, 500, 0.02); }
  for (let x = 0; x < W; x++) { d[x * 4] = col[0]; d[x * 4 + 1] = col[1]; d[x * 4 + 2] = col[2]; d[x * 4 + 3] = Math.round(A[x] * 255); }
  const t = new THREE.DataTexture(d, W, 1); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
