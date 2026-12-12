// All sound is synthesised with WebAudio: footsteps on soil, coin chimes,
// the key, the gate, a heartbeat that quickens as the guard closes in,
// and a quiet night forest underneath. No audio files, no network.

export class LanternAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(this.ctx.destination);
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.55;
  }

  tone(freq, dur, type = "sine", gain = 0.2, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise(dur, gain, filterFreq, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
  }

  step(running) {
    this.noise(0.11, running ? 0.16 : 0.10, running ? 520 : 380);
  }

  guardStep(closeness) {
    if (closeness <= 0) return;
    this.noise(0.14, 0.05 + closeness * 0.16, 240);
    this.tone(58, 0.16, "sine", 0.05 + closeness * 0.14, 40);
  }

  heartbeat(closeness) {
    if (closeness <= 0) return;
    const g = 0.06 + closeness * 0.30;
    this.tone(64, 0.15, "sine", g, 44);
    this.tone(56, 0.13, "sine", g * 0.7, 40, 0.17);
  }

  coin() {
    this.tone(1318, 0.16, "triangle", 0.20);
    this.tone(1760, 0.28, "triangle", 0.18, null, 0.07);
  }

  key() {
    [880, 1174, 1568].forEach((f, i) => this.tone(f, 0.34, "triangle", 0.20, null, i * 0.09));
    this.noise(0.2, 0.05, 4200, 0.05);
  }

  gateLocked() {
    this.tone(196, 0.22, "square", 0.07, 147);
    this.noise(0.12, 0.10, 900);
  }

  gateOpen() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.7, "triangle", 0.20, null, i * 0.13));
    this.noise(0.8, 0.05, 2600, 0.1);
  }

  caught() {
    this.tone(392, 0.5, "sawtooth", 0.14, 98);
    this.noise(0.5, 0.18, 700);
  }

  lanternOut() {
    this.tone(660, 0.9, "sine", 0.14, 110);
    this.noise(0.7, 0.06, 500);
  }

  turnAround() {
    this.noise(0.24, 0.07, 1100);
  }

  // Night forest: a soft cricket shimmer or a far owl, now and then.
  ambience(rng) {
    if (!this.ctx || this.muted) return;
    if (rng.next() < 0.72) {
      const base = 4200 + rng.next() * 900;
      for (let i = 0; i < 3; i++) {
        this.tone(base, 0.07, "sine", 0.018, base * 0.96, i * 0.11);
      }
    } else {
      this.tone(392, 0.32, "sine", 0.045, 370);
      this.tone(349, 0.44, "sine", 0.04, 330, 0.42);
    }
  }
}
