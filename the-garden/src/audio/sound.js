// Sound, all synthesised: wind in the leaves (filtered noise that swells with
// the gusts), running water near the streams and the spout, and birds singing
// in phrases from the trees round about. Starts on the first click (browsers
// will not play sound before one).

import { waterDist } from '../world/layout.js';
import { canopy } from '../world/wild.js';

export class Sound {
  constructor() { this.ctx = null; this.on = true; this.nextBird = 2; }

  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.on ? 0.7 : 0; this.master.connect(ctx.destination);
    // a few seconds of noise, looped
    const len = ctx.sampleRate * 4, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) { // pinkish noise
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.12;
    }
    const noise = () => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = Math.random(); s.start(0, Math.random() * 3); return s; };
    // wind: low-passed, its level and brightness following the gusts
    this.windF = ctx.createBiquadFilter(); this.windF.type = 'lowpass'; this.windF.frequency.value = 500; this.windF.Q.value = 0.4;
    this.windG = ctx.createGain(); this.windG.gain.value = 0.15;
    noise().connect(this.windF); this.windF.connect(this.windG); this.windG.connect(this.master);
    // leaves: a higher hiss under trees
    this.leafF = ctx.createBiquadFilter(); this.leafF.type = 'bandpass'; this.leafF.frequency.value = 3200; this.leafF.Q.value = 0.6;
    this.leafG = ctx.createGain(); this.leafG.gain.value = 0;
    noise().connect(this.leafF); this.leafF.connect(this.leafG); this.leafG.connect(this.master);
    // water: two bands of noise, a burble modulated by a slow wobble
    this.waterG = ctx.createGain(); this.waterG.gain.value = 0;
    for (const [f, q] of [[900, 1.2], [2400, 2]]) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 3 + Math.random() * 4; lg.gain.value = f * 0.25;
      lfo.connect(lg); lg.connect(bp.frequency); lfo.start();
      noise().connect(bp); bp.connect(this.waterG);
    }
    this.waterG.connect(this.master);
  }

  setOn(on) { this.on = on; if (this.master) this.master.gain.setTargetAtTime(on ? 0.7 : 0, this.ctx.currentTime, 0.2); }

  /** A bird's phrase: a few notes, each a quick sweep, panned somewhere about her. */
  bird(kind) {
    const ctx = this.ctx, t0 = ctx.currentTime + 0.05;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const g = ctx.createGain(); g.gain.value = 0;
    if (pan) { pan.pan.value = Math.random() * 1.6 - 0.8; g.connect(pan); pan.connect(this.master); } else g.connect(this.master);
    const o = ctx.createOscillator(); o.type = 'sine'; o.connect(g);
    const vol = 0.05 + Math.random() * 0.05;
    let t = t0;
    const base = kind === 0 ? 2600 + Math.random() * 1400 : kind === 1 ? 1700 + Math.random() * 600 : 3800 + Math.random() * 1200;
    const notes = kind === 1 ? 2 + Math.floor(Math.random() * 3) : 4 + Math.floor(Math.random() * 7);
    for (let i = 0; i < notes; i++) {
      const dur = kind === 1 ? 0.22 + Math.random() * 0.1 : 0.05 + Math.random() * 0.09;
      const f0 = base * (0.8 + Math.random() * 0.5), f1 = f0 * (kind === 2 ? 0.7 : 0.85 + Math.random() * 0.4);
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.2); g.gain.linearRampToValueAtTime(0, t + dur);
      t += dur + (kind === 1 ? 0.12 : 0.02 + Math.random() * 0.05);
    }
    o.start(t0); o.stop(t + 0.1);
  }

  /** Once a frame: where she is, how gusty it is. */
  update(dt, x, z, gust) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime, shade = canopy(x, z), wd = Math.max(0, Math.min(waterDist(x, z), Math.hypot(x - 5.4, z)));
    this.windG.gain.setTargetAtTime(0.08 + gust * 0.22, now, 0.5);
    this.windF.frequency.setTargetAtTime(350 + gust * 700, now, 0.5);
    this.leafG.gain.setTargetAtTime((0.02 + gust * 0.06) * (0.3 + shade), now, 0.5);
    this.waterG.gain.setTargetAtTime(0.35 / (1 + wd * wd * 0.08), now, 0.3);
    this.nextBird -= dt;
    if (this.nextBird <= 0) {
      this.bird(Math.floor(Math.random() * 3));
      this.nextBird = 1.5 + Math.random() * 6 * (1.2 - Math.min(1, shade + 0.3));
    }
  }
}
