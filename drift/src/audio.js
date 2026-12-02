// Synthesised sound: laser zaps, hits, explosions, an engine hum. Nothing
// loaded. The context starts on the first tap or click (browsers require it).
// (Sound in space is a game convention too.)

export class Audio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.master = null;
    this.noise = null;
    this.hum = null;
  }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? 0.5 : 0;
    this.master.connect(ctx.destination);
    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // engine hum: looping filtered noise, gain follows thrust
    const src = ctx.createBufferSource();
    src.buffer = this.noise; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(lp).connect(g).connect(this.master);
    src.start();
    this.hum = { g, lp };
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 0.5 : 0, this.ctx.currentTime, 0.05);
  }

  ok() { return this.ctx && this.enabled && this.ctx.state === 'running'; }

  zap(f0, f1, dur, vol, type = 'square') {
    if (!this.ok()) return;
    const { ctx } = this, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(f).connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  burst(dur, vol, f0, f1) {
    if (!this.ok()) return;
    const { ctx } = this, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }

  shoot() { this.zap(1400, 260, 0.09, 0.07); }
  enemyShoot(dist) { this.zap(520, 140, 0.16, 0.09 * Math.max(0, 1 - dist / 700), 'sawtooth'); }
  hit() { this.burst(0.08, 0.15, 5000, 800); }
  hurt() { this.burst(0.25, 0.35, 1600, 120); }
  explode(dist) {
    const v = Math.max(0.08, 1 - dist / 900);
    this.burst(1.1, 0.6 * v, 1800, 50);
    this.zap(120, 30, 0.6, 0.25 * v, 'sine');
  }

  heal() { this.zap(440, 1320, 0.35, 0.12, 'sine'); this.zap(660, 1760, 0.35, 0.06, 'triangle'); }
  jump() { this.burst(1.4, 0.4, 300, 6000); this.zap(80, 900, 1.2, 0.2, 'sawtooth'); }

  thrust(level) {
    if (!this.hum || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.hum.g.gain.setTargetAtTime(level * 0.35, t, 0.08);
    this.hum.lp.frequency.setTargetAtTime(140 + level * 260, t, 0.1);
  }
}
