import './style.css';
import { Engine } from './engine';
import { App } from './app';
import { fromDate } from './astro/time';

const boot = document.getElementById('boot')!, bar = boot.querySelector<HTMLElement>('.bar i')!, msg = boot.querySelector<HTMLElement>('.boot-msg')!;
async function main() {
  let engine: Engine;
  try { engine = new Engine(document.getElementById('view') as HTMLCanvasElement); } catch (err) { console.error(err); msg.textContent = 'This needs WebGL 2. Turn on hardware acceleration in your browser settings, then reload.'; return; }
  engine.ut = fromDate(new Date()); engine.resize(true);
  const app = new App(engine); await engine.init((f) => { bar.style.transform = `scaleX(${f})`; if (f > 0.9) msg.textContent = 'Preparing the sky'; }); app.labels.buildSky();
  const q = new URLSearchParams(location.hash.slice(1)), manual = q.has('manual'); Object.assign(window, { app });
  boot.classList.add('done'); app.intro(!q.has('still')); if (manual) return; // automated checks step frames themselves
  let last = performance.now(); const loop = (t: number) => { requestAnimationFrame(loop); const dt = (t - last) / 1000; last = t; if (!document.hidden) engine.frame(dt); }; requestAnimationFrame(loop);
}
main().catch((e) => { console.error(e); msg.textContent = 'Something failed while loading. Reload to try again.'; });
