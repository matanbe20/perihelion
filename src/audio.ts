/** Generative ambient score: slow detuned pads through a long synthetic reverb. Off until the user asks for it. */
export class Ambient {
  private ctx?: AudioContext; private out?: GainNode; private timer = 0; on = false; private root = 0; private filt?: BiquadFilterNode;
  private chords = [[0, 7, 14, 16], [-4, 3, 10, 15], [-7, 0, 9, 14], [-2, 5, 12, 17], [-5, 2, 11, 14]];
  toggle(): boolean { this.on = !this.on; if (this.on) this.start(); else this.stop(); return this.on; }
  private start() {
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext()), g = (this.out = c.createGain()), f = (this.filt = c.createBiquadFilter()), v = c.createConvolver(), n = c.sampleRate * 6, ir = c.createBuffer(2, n, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { lp += ((Math.random() * 2 - 1) - lp) * (0.35 * Math.exp(-i / n * 3) + 0.03); d[i] = lp * Math.pow(1 - i / n, 2.6); } }
      v.buffer = ir; f.type = 'lowpass'; f.frequency.value = 900; g.gain.value = 0; const dry = c.createGain(); dry.gain.value = 0.35; f.connect(dry).connect(g); f.connect(v).connect(g); g.connect(c.destination);
    }
    this.ctx.resume(); this.out!.gain.cancelScheduledValues(0); this.out!.gain.setTargetAtTime(0.42, this.ctx.currentTime, 1.5); this.step();
  }
  private stop() { clearTimeout(this.timer); if (this.ctx) { this.out!.gain.cancelScheduledValues(0); this.out!.gain.setTargetAtTime(0, this.ctx.currentTime, 0.5); setTimeout(() => { if (!this.on) this.ctx?.suspend(); }, 2500); } }
  private step() {
    if (!this.on || !this.ctx) return; const c = this.ctx, t = c.currentTime, ch = this.chords[this.root++ % this.chords.length], dur = 13;
    ch.forEach((s, i) => { const f0 = 82.4 * Math.pow(2, s / 12); for (const d of [-4, 4]) { const o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); o.type = i ? 'triangle' : 'sine'; o.frequency.value = f0; o.detune.value = d + Math.random() * 3; p.pan.value = (i / 3 - 0.5) * 1.2 * Math.sign(d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05 / (1 + i * 0.35), t + 4.5 + i); g.gain.linearRampToValueAtTime(0, t + dur + 4); o.connect(g).connect(p).connect(this.filt!); o.start(t); o.stop(t + dur + 4.2); } });
    if (Math.random() < 0.8) { const s = ch[1 + Math.floor(Math.random() * 3)] + 24, o = c.createOscillator(), g = c.createGain(), w = t + 2 + Math.random() * 6; o.frequency.value = 82.4 * Math.pow(2, s / 12); g.gain.setValueAtTime(0, w); g.gain.linearRampToValueAtTime(0.028, w + 0.05); g.gain.exponentialRampToValueAtTime(0.0004, w + 5); o.connect(g).connect(this.filt!); o.start(w); o.stop(w + 5.2); }
    this.filt!.frequency.setTargetAtTime(600 + Math.random() * 900, t, 4); this.timer = window.setTimeout(() => this.step(), dur * 1000);
  }
}
