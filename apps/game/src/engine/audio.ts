import type { CrazyKind, GadgetKind, Vec3, WeaponClass } from '@wts/sim';

/**
 * Every sound is synthesised here (no audio files): filtered noise for shots, steps and blasts,
 * short tones for the interface. Position in the world becomes volume, panning and muffling.
 */
interface Ears {
  at: Vec3;
  yaw: number;
}

export interface SoundOptions {
  at?: Vec3;
  /** Behind a wall. */
  muffled?: boolean;
  gain?: number;
}

const SHOT: Record<WeaponClass, { body: number; tone: number; time: number; crack: number; gain: number }> = {
  pistol: { body: 900, tone: 170, time: 0.16, crack: 3200, gain: 0.5 },
  smg: { body: 1300, tone: 210, time: 0.11, crack: 4000, gain: 0.38 },
  rifle: { body: 1000, tone: 140, time: 0.19, crack: 3600, gain: 0.5 },
  lmg: { body: 760, tone: 110, time: 0.2, crack: 2900, gain: 0.52 },
  shotgun: { body: 620, tone: 85, time: 0.34, crack: 2200, gain: 0.72 },
  sniper: { body: 700, tone: 75, time: 0.6, crack: 4200, gain: 0.85 },
  launcher: { body: 420, tone: 70, time: 0.42, crack: 900, gain: 0.6 },
};

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private ears: Ears = { at: { x: 0, y: 0, z: 0 }, yaw: 0 };
  private volume = 0.7;
  /** Sounds alive, so that a firefight doesn't choke a phone. */
  private live = 0;

  /** Browsers only allow sound after a click or a touch. */
  unlock() {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive' }));
      const limit = ctx.createDynamicsCompressor();
      limit.threshold.value = -14;
      limit.ratio.value = 8;
      this.master = ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(limit).connect(ctx.destination);
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }
  listen(at: Vec3, yaw: number) {
    this.ears = { at, yaw };
  }
  close() {
    void this.ctx?.close();
    this.ctx = null;
  }

  /** Where a sound goes out through; null when it isn't worth playing. */
  private out(o: SoundOptions, reach: number, seconds: number): AudioNode | null {
    const { ctx } = this;
    if (!ctx || ctx.state !== 'running' || this.live > 40) return null;
    let gain = o.gain ?? 1;
    let pan = 0;
    let dist = 0;
    if (o.at) {
      const dx = o.at.x - this.ears.at.x;
      const dz = o.at.z - this.ears.at.z;
      dist = Math.hypot(dx, dz, (o.at.y - this.ears.at.y) * 1.5);
      gain *= reach / (reach + dist * dist * 0.12 + dist);
      if (gain < 0.012) return null;
      const right = (Math.cos(this.ears.yaw) * dx - Math.sin(this.ears.yaw) * dz) / Math.max(1, dist);
      pan = right * Math.min(0.85, dist / 4);
    }
    const g = ctx.createGain();
    g.gain.value = gain;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.muffled ? 900 : Math.max(1600, 18000 - dist * 380);
    g.connect(f).connect(p).connect(this.master);
    this.live++;
    setTimeout(() => {
      this.live--;
      p.disconnect();
    }, seconds * 1000 + 150);
    return g;
  }

  private hiss(to: AudioNode, o: { type?: BiquadFilterType; from: number; to?: number; q?: number; time: number; gain: number; delay?: number; attack?: number }) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + (o.delay ?? 0);
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type ?? 'lowpass';
    f.Q.value = o.q ?? 0.7;
    f.frequency.setValueAtTime(o.from, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + o.time);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.gain, t + (o.attack ?? 0.001));
    g.gain.exponentialRampToValueAtTime(0.0008, t + o.time);
    s.connect(f).connect(g).connect(to);
    s.start(t, Math.random() * 1.5);
    s.stop(t + o.time + 0.02);
  }

  private tone(to: AudioNode, o: { type?: OscillatorType; from: number; to?: number; time: number; gain: number; delay?: number }) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + (o.delay ?? 0);
    const s = ctx.createOscillator();
    s.type = o.type ?? 'sine';
    s.frequency.setValueAtTime(o.from, t);
    if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, t + o.time);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.gain, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0008, t + o.time);
    s.connect(g).connect(to);
    s.start(t);
    s.stop(t + o.time + 0.02);
  }

  shot(c: WeaponClass, o: SoundOptions & { silenced?: boolean } = {}) {
    if (o.silenced) return this.hush(o);
    const s = SHOT[c];
    const out = this.out({ ...o, gain: (o.gain ?? 1) * s.gain }, 60, s.time * 2.2);
    if (!out) return;
    const v = 0.94 + Math.random() * 0.12;
    this.hiss(out, { type: 'highpass', from: s.crack * v, time: 0.035, gain: 0.7 });
    this.hiss(out, { from: s.body * 4 * v, to: s.body * 0.35, time: s.time, gain: 1.1 });
    this.tone(out, { type: 'triangle', from: s.tone * v, to: s.tone * 0.35, time: s.time * 0.8, gain: 0.9 });
    // Tail of the room.
    this.hiss(out, { from: s.body * 1.2, to: 160, time: s.time * 2.1, gain: 0.16, delay: 0.03 });
    if (c === 'launcher') this.hiss(out, { type: 'bandpass', from: 700, to: 1900, q: 0.8, time: 0.55, gain: 0.5 });
  }

  /** The crazy weapons: nothing in them sounds like gunpowder. */
  crazy(kind: CrazyKind, o: SoundOptions = {}) {
    const v = 0.94 + Math.random() * 0.12;
    const out = this.out({ ...o, gain: (o.gain ?? 1) * 0.6 }, 40, kind === 'lift' || kind === 'wind' || kind === 'hole' ? 0.9 : 0.45);
    if (!out) return;
    switch (kind) {
      case 'fire':
        this.hiss(out, { from: 900 * v, to: 380, time: 0.2, gain: 0.75, attack: 0.03 });
        this.hiss(out, { type: 'bandpass', from: 2600 * v, to: 1400, q: 0.6, time: 0.12, gain: 0.25, attack: 0.02 });
        break;
      case 'ice':
        this.hiss(out, { type: 'highpass', from: 3400 * v, time: 0.18, gain: 0.35, attack: 0.03 });
        this.tone(out, { from: (2300 + Math.random() * 1600) * v, time: 0.09, gain: 0.09 });
        break;
      case 'arc':
        for (const delay of [0, 0.05, 0.09, 0.16]) this.hiss(out, { type: 'highpass', from: 2200, time: 0.05, gain: 1.1, delay });
        this.tone(out, { type: 'sawtooth', from: 1500 * v, to: 70, time: 0.26, gain: 0.55 });
        this.tone(out, { type: 'square', from: 110, to: 55, time: 0.3, gain: 0.35 });
        break;
      case 'lift':
        [1, 1.5, 2.02].forEach((k, i) => this.tone(out, { from: 160 * k * v, to: 640 * k, time: 0.6, gain: 0.4, delay: i * 0.05 }));
        this.hiss(out, { type: 'bandpass', from: 500, to: 3200, q: 4, time: 0.5, gain: 0.4, attack: 0.15 });
        break;
      case 'wind':
        this.hiss(out, { type: 'bandpass', from: 1500 * v, to: 220, q: 0.6, time: 0.75, gain: 2, attack: 0.03 });
        this.tone(out, { from: 130, to: 40, time: 0.35, gain: 0.9 });
        break;
      case 'hole':
        this.tone(out, { from: 60, to: 320, time: 0.5, gain: 0.9 });
        this.tone(out, { type: 'triangle', from: 420, to: 45, time: 0.7, gain: 0.5, delay: 0.1 });
        break;
      case 'hen':
        this.tone(out, { from: 130, to: 420, time: 0.09, gain: 0.9 });
        this.squawk(out, 0.06);
        break;
      case 'disco':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(out, { type: 'square', from: f, time: 0.09, gain: 0.25, delay: i * 0.05 }));
        this.hiss(out, { type: 'bandpass', from: 700, to: 1900, time: 0.25, gain: 0.5 });
        break;
      case 'shrink':
        // Down the drain.
        [0, 0.07, 0.14].forEach((delay, i) => this.tone(out, { from: 1900 * v - i * 350, to: 420, time: 0.16, gain: 0.5, delay }));
        this.hiss(out, { type: 'bandpass', from: 4200, to: 900, q: 5, time: 0.3, gain: 0.3 });
        break;
      case 'slots':
        this.hiss(out, { from: 2600 * v, to: 240, time: 0.24, gain: 1.4 });
        this.tone(out, { type: 'triangle', from: 170, to: 50, time: 0.2, gain: 1 });
        for (const delay of [0.05, 0.11, 0.17]) this.tone(out, { type: 'square', from: 1300, time: 0.025, gain: 0.2, delay });
        break;
      case 'pierce':
        this.hiss(out, { type: 'highpass', from: 5200, to: 1500, time: 0.12, gain: 0.9 });
        this.tone(out, { type: 'sawtooth', from: 2600 * v, to: 190, time: 0.34, gain: 0.5 });
        this.tone(out, { from: 95, to: 40, time: 0.3, gain: 1 });
        break;
      case 'portal':
        this.tone(out, { from: 240 * v, to: 980, time: 0.22, gain: 0.5 });
        this.tone(out, { type: 'triangle', from: 1960, to: 490, time: 0.3, gain: 0.3, delay: 0.05 });
        this.hiss(out, { type: 'bandpass', from: 600, to: 3600, q: 3, time: 0.25, gain: 0.5 });
        break;
      case 'piano':
        // A run down the keyboard.
        [1319, 1175, 988, 880].forEach((f, i) => this.key(out, f * (v > 1 ? 1.122 : 1), 0.4, i * 0.055));
        break;
      case 'hook':
        this.hiss(out, { type: 'bandpass', from: 900, to: 3600, q: 2, time: 0.2, gain: 1.1, attack: 0.04 });
        for (let i = 0; i < 6; i++) this.tone(out, { type: 'square', from: 1500 * v, time: 0.014, gain: 0.16, delay: 0.16 + i * 0.03 });
        break;
      case 'disc':
        for (const delay of [0, 0.1, 0.2]) this.hiss(out, { type: 'bandpass', from: 500 * v, to: 1300, q: 1.6, time: 0.1, gain: 1.3, attack: 0.04, delay });
        this.tone(out, { type: 'triangle', from: 210, to: 90, time: 0.12, gain: 0.6 });
        break;
      case 'swap':
        this.tone(out, { type: 'triangle', from: 330 * v, to: 990, time: 0.2, gain: 0.5 });
        this.tone(out, { type: 'triangle', from: 990 * v, to: 330, time: 0.2, gain: 0.5 });
        this.hiss(out, { type: 'highpass', from: 3000, time: 0.08, gain: 0.5 });
        break;
      case 'swarm':
        this.hiss(out, { from: 1500, to: 300, time: 0.2, gain: 1 });
        this.tone(out, { from: 520 * v, to: 2300, time: 0.42, gain: 0.35 });
        this.hiss(out, { type: 'bandpass', from: 900, to: 3000, q: 1.2, time: 0.42, gain: 0.7, attack: 0.05 });
    }
  }
  /** What the slot machine has given: the better, the more it rings. */
  prize(roll: number, at?: Vec3) {
    const out = this.out({ at, gain: 0.45 }, 30, 1.6);
    if (!out) return;
    const notes = [[330], [660, 880], [660, 880, 1109], [784, 988, 1175, 1568, 1175, 1568, 1976]][roll] ?? [];
    notes.forEach((f, i) => this.tone(out, { type: roll ? 'square' : 'triangle', from: f, time: roll === 3 ? 0.2 : 0.11, gain: 0.25, delay: 0.12 + i * 0.08 }));
    if (roll === 3) for (let i = 0; i < 16; i++) this.tone(out, { from: 2400 + Math.random() * 1500, time: 0.06, gain: 0.2, delay: 0.5 + i * 0.055 });
  }
  /** A string of a piano. */
  private key(out: AudioNode, f: number, gain: number, delay = 0, time = 0.5) {
    [1, 2.003, 3.01].forEach((k, i) => this.tone(out, { type: i ? 'sine' : 'triangle', from: f * k, time: time / (1 + i), gain: gain / (1 + i * 1.6), delay }));
  }
  /** All of them at once, against the floor. */
  piano(at: Vec3, muffled: boolean) {
    const out = this.out({ at, gain: 0.8, muffled }, 45, 2.4);
    if (!out) return;
    this.hiss(out, { from: 1500, to: 120, time: 0.4, gain: 1.6 });
    this.tone(out, { from: 90, to: 32, time: 0.5, gain: 1.2 });
    for (const f of [65, 98, 104, 165, 233, 247, 370, 392, 622, 932]) this.key(out, f * (0.98 + Math.random() * 0.04), 0.22, Math.random() * 0.05, 1.6);
    for (let i = 0; i < 5; i++) this.key(out, 500 + Math.random() * 1500, 0.1, 0.25 + Math.random() * 0.5, 0.5);
  }
  private squawk(out: AudioNode, delay = 0, high = 1) {
    for (const [i, f] of [620, 900, 760].entries()) {
      this.tone(out, { type: 'sawtooth', from: f * high * (0.9 + Math.random() * 0.2), to: f * high * 0.6, time: i === 1 ? 0.16 : 0.07, gain: 0.3, delay: delay + i * 0.09 });
      this.hiss(out, { type: 'bandpass', from: f * 3, q: 6, time: 0.07, gain: 0.35, delay: delay + i * 0.09 });
    }
  }
  cluck(at: Vec3, last = false) {
    const out = this.out({ at, gain: last ? 0.7 : 0.35 }, 22, 0.5);
    if (out) this.squawk(out, 0, last ? 1.6 : 1);
  }
  /** What the crazy weapons leave there: when it begins, and then a short stretch to be repeated. */
  private beat = 0;
  thing(kind: Exclude<GadgetKind, 'drone'>, at: Vec3, on = false) {
    if (kind === 'hen') return void ((!on || Math.random() < 0.3) && this.cluck(at));
    if (kind === 'mine' || (on && kind === 'flame' && Math.random() < 0.6) || (on && kind === 'acid' && Math.random() < 0.8)) return;
    const out = this.out({ at, gain: kind === 'flame' || kind === 'acid' ? 0.12 : 0.5 }, 24, 0.6);
    if (!out) return;
    if (kind === 'piano') {
      // The whistle of whatever falls from far up.
      if (!on) this.tone(out, { from: 2100, to: 420, time: 0.55, gain: 0.45 });
    } else if (kind === 'hole') {
      this.tone(out, { type: 'sawtooth', from: on ? 48 : 300, to: 42, time: 0.42, gain: 0.5 });
      this.hiss(out, { type: 'bandpass', from: 260, to: 900, q: 2, time: 0.36, gain: 0.7, attack: 0.1 });
    } else if (kind === 'portal') {
      if (on) this.tone(out, { type: 'triangle', from: 96 + Math.random() * 8, to: 108, time: 0.36, gain: 0.16 });
      else [196, 294, 440].forEach((f, i) => this.tone(out, { from: f, to: f * 2, time: 0.4, gain: 0.35, delay: i * 0.05 }));
    } else if (kind === 'tornado') this.hiss(out, { type: 'bandpass', from: 240, to: 620, q: 1.4, time: 0.42, gain: 1.4, attack: 0.12 });
    else if (kind === 'flame' || kind === 'acid') this.hiss(out, { type: 'bandpass', from: 900 + Math.random() * 900, q: 0.8, time: 0.3, gain: 0.7, attack: 0.05 });
    else {
      // Four to the floor.
      const n = this.beat++ % 8;
      this.tone(out, { from: 150, to: 42, time: 0.14, gain: 1.2 });
      this.hiss(out, { type: 'highpass', from: 7000, time: 0.04, gain: 0.3, delay: 0.14 });
      this.tone(out, { type: 'sawtooth', from: [110, 110, 131, 110, 147, 131, 98, 98][n]!, time: 0.11, gain: 0.3, delay: 0.14 });
    }
  }
  /** Somebody goes through a portal. */
  warp(at?: Vec3) {
    const out = this.out({ at, gain: 0.5 }, 26, 0.7);
    if (!out) return;
    this.hiss(out, { type: 'bandpass', from: 3200, to: 500, q: 2.5, time: 0.22, gain: 0.9 });
    this.tone(out, { from: 880, to: 330, time: 0.2, gain: 0.4 });
  }
  freeze(at: Vec3) {
    const out = this.out({ at, gain: 0.45 }, 24, 0.5);
    if (!out) return;
    this.hiss(out, { type: 'highpass', from: 4200, time: 0.12, gain: 0.8 });
    for (let i = 0; i < 5; i++) this.tone(out, { from: 1900 + i * 460 + Math.random() * 200, time: 0.18, gain: 0.14, delay: i * 0.035 });
  }
  pop(at: Vec3) {
    const out = this.out({ at, gain: 0.7 }, 34, 0.6);
    if (!out) return;
    this.hiss(out, { from: 3000, to: 300, time: 0.16, gain: 1.2 });
    [784, 988, 1175].forEach((f, i) => this.tone(out, { type: 'triangle', from: f, time: 0.12, gain: 0.35, delay: 0.05 + i * 0.05 }));
  }
  /** Something good has turned up. */
  chime(at?: Vec3) {
    const out = this.out({ at, gain: at ? 0.6 : 0.34 }, 40, 1);
    [784, 1175, 988, 1568].forEach((f, i) => out && this.tone(out, { from: f, time: 0.4, gain: 0.5, delay: i * 0.09 }));
  }

  /** A shot through a silencer. */
  private hush(o: SoundOptions) {
    const out = this.out({ ...o, gain: (o.gain ?? 1) * 0.34 }, 14, 0.25);
    if (!out) return;
    const v = 0.94 + Math.random() * 0.12;
    this.hiss(out, { type: 'bandpass', from: 1900 * v, to: 520, q: 0.9, time: 0.09, gain: 1.2 });
    this.hiss(out, { type: 'highpass', from: 5200, time: 0.025, gain: 0.35 });
    this.tone(out, { type: 'triangle', from: 210 * v, to: 90, time: 0.06, gain: 0.5 });
  }
  dazzle(at: Vec3, muffled: boolean) {
    const out = this.out({ at, muffled, gain: 1.1 }, 90, 0.9);
    if (!out) return;
    this.hiss(out, { type: 'highpass', from: 1800, time: 0.18, gain: 1.4 });
    this.hiss(out, { from: 2600, to: 200, time: 0.5, gain: 0.8 });
  }
  /** Ears ringing after a flashbang, 0…1. */
  ringing(strength: number) {
    const out = this.out({ gain: 0.22 * strength }, 9, 2.8);
    if (!out) return;
    this.tone(out, { from: 3150, to: 3050, time: 2.6, gain: 0.8 });
    this.tone(out, { from: 4270, to: 4200, time: 1.8, gain: 0.35 });
  }
  stick(at: Vec3) {
    const out = this.out({ at, gain: 0.4 }, 14, 0.12);
    if (!out) return;
    this.hiss(out, { type: 'bandpass', from: 700, q: 2, time: 0.05, gain: 1 });
    this.tone(out, { type: 'square', from: 1500, time: 0.05, gain: 0.12, delay: 0.05 });
  }
  /** Rotors: a short stretch, to be repeated while it flies. */
  hum(at: Vec3, heavy: boolean | 'rotor' = false) {
    if (heavy === 'rotor') {
      const out = this.out({ at, gain: 0.3 }, 45, 0.34);
      if (!out) return;
      // Blades: a few thumps, and the turbine behind.
      for (const i of [0, 1, 2]) this.hiss(out, { type: 'lowpass', from: 210, to: 70, time: 0.085, gain: 0.95, attack: 0.012, delay: i * 0.095 });
      return this.tone(out, { type: 'sawtooth', from: 96, to: 92, time: 0.34, gain: 0.12 });
    }
    const out = this.out({ at, gain: heavy ? 0.22 : 0.16 }, heavy ? 16 : 9, 0.34);
    if (!out) return;
    if (heavy) {
      this.tone(out, { type: 'sawtooth', from: 58, to: 54, time: 0.34, gain: 0.8 });
      return this.hiss(out, { type: 'bandpass', from: 320, q: 1.2, time: 0.34, gain: 0.5, attack: 0.05 });
    }
    this.tone(out, { type: 'sawtooth', from: 172, to: 178, time: 0.34, gain: 0.5 });
    this.hiss(out, { type: 'bandpass', from: 900, q: 1.5, time: 0.34, gain: 0.35, attack: 0.05 });
  }
  zap(at: Vec3) {
    const out = this.out({ at, gain: 0.32 }, 26, 0.12);
    if (!out) return;
    this.tone(out, { type: 'square', from: 1300, to: 300, time: 0.07, gain: 0.4 });
    this.hiss(out, { type: 'highpass', from: 2800, time: 0.05, gain: 0.7 });
  }
  /** Somebody is aiming a missile at one, or it's already on its way. */
  beep(near: boolean) {
    const out = this.out({ gain: 0.22 }, 9, 0.12);
    if (out) this.tone(out, { type: 'square', from: near ? 1480 : 980, to: near ? 1480 : 980, time: near ? 0.09 : 0.07, gain: 0.35 });
  }
  /** A lift: its bell when it gets there, its doors and motor when it leaves. */
  lift(at: Vec3, arrives: boolean) {
    const out = this.out({ at, gain: arrives ? 0.4 : 0.3 }, 24, 1.4);
    if (!out) return;
    if (arrives) [1318, 1046].forEach((f, i) => this.tone(out, { type: 'sine', from: f, time: 0.5, gain: 0.6, delay: i * 0.22 }));
    this.hiss(out, { type: 'bandpass', from: 700, to: 300, q: 1, time: 0.6, gain: 0.4, attack: 0.1 });
    if (!arrives) this.tone(out, { type: 'triangle', from: 62, to: 96, time: 1.3, gain: 0.5, delay: 0.5 });
  }
  /** A steel shutter rolling up. */
  shutter(at: Vec3) {
    const out = this.out({ at, gain: 0.6 }, 60, 1.6);
    if (!out) return;
    this.tone(out, { type: 'sawtooth', from: 70, to: 120, time: 1, gain: 0.22 });
    for (let i = 0; i < 15; i++) this.hiss(out, { type: 'bandpass', from: 1500 + (i % 2) * 700, q: 3, time: 0.05, gain: 0.6, delay: i * 0.066 });
    this.tone(out, { type: 'triangle', from: 190, to: 90, time: 0.3, gain: 0.8, delay: 1 });
    this.hiss(out, { type: 'bandpass', from: 900, q: 2, time: 0.14, gain: 0.8, delay: 1 });
  }
  poof(at: Vec3) {
    const out = this.out({ at, gain: 0.35 }, 18, 0.4);
    if (out) this.hiss(out, { type: 'bandpass', from: 1800, to: 400, time: 0.3, gain: 0.8, attack: 0.02 });
  }
  /** A reward is ready. */
  earned() {
    const out = this.out({ gain: 0.32 }, 9, 0.7);
    [587, 880, 1175, 1480].forEach((f, i) => out && this.tone(out, { type: 'triangle', from: f, time: 0.2, gain: 0.7, delay: i * 0.07 }));
  }
  /** Somebody uses one: good news, or a warning. */
  power(good: boolean) {
    const out = this.out({ gain: 0.36 }, 9, 0.9);
    if (!out) return;
    this.hiss(out, { type: 'bandpass', from: good ? 400 : 1600, to: good ? 2400 : 300, q: 1, time: 0.45, gain: 0.5, attack: 0.06 });
    for (const [i, f] of (good ? [440, 660] : [330, 233]).entries()) this.tone(out, { type: 'sawtooth', from: f, time: 0.32, gain: 0.25, delay: i * 0.16 });
  }

  explosion(at: Vec3, muffled: boolean) {
    const out = this.out({ at, muffled, gain: 1.25 }, 130, 1.9);
    if (!out) return;
    this.hiss(out, { from: 3800, to: 90, time: 1.1, gain: 1.4 });
    this.hiss(out, { from: 420, to: 45, time: 1.8, gain: 1 });
    this.tone(out, { from: 95, to: 26, time: 0.9, gain: 1.3 });
  }

  step(at: Vec3 | undefined, loud: boolean, muffled = false) {
    const out = this.out({ at, muffled, gain: loud ? 0.3 : 0.13 }, 12, 0.12);
    if (!out) return;
    this.hiss(out, { from: 700 + Math.random() * 350, to: 170, time: 0.085, gain: 0.9 });
    this.hiss(out, { type: 'bandpass', from: 2200 + Math.random() * 900, time: 0.03, gain: 0.16, delay: 0.012 });
  }
  /** A step in the water. */
  splash(at: Vec3 | undefined, muffled = false) {
    const out = this.out({ at, muffled, gain: 0.34 }, 14, 0.4);
    if (!out) return;
    this.hiss(out, { type: 'bandpass', from: 900 + Math.random() * 500, to: 2600, q: 0.8, time: 0.2, gain: 0.8, attack: 0.02 });
    this.hiss(out, { from: 480, to: 140, time: 0.16, gain: 0.8 });
    this.tone(out, { from: 300 + Math.random() * 160, to: 620, time: 0.07, gain: 0.12, delay: 0.07 });
  }
  /** A whole body into the water. */
  dive(at: Vec3 | undefined, muffled = false) {
    const out = this.out({ at, muffled, gain: 0.8 }, 30, 1.1);
    if (!out) return;
    this.hiss(out, { from: 1900, to: 240, time: 0.5, gain: 1, attack: 0.015 });
    this.hiss(out, { type: 'bandpass', from: 3200, to: 900, q: 0.7, time: 0.8, gain: 0.5, delay: 0.09 });
    for (let i = 0; i < 4; i++) this.tone(out, { from: 180 + Math.random() * 200, to: 520, time: 0.08, gain: 0.12, delay: 0.35 + i * 0.13 });
  }
  jump(at?: Vec3) {
    const out = this.out({ at, gain: 0.22 }, 10, 0.2);
    if (out) this.hiss(out, { type: 'bandpass', from: 500, to: 1100, time: 0.13, gain: 0.7, attack: 0.03 });
  }
  land(at?: Vec3) {
    const out = this.out({ at, gain: 0.5 }, 14, 0.2);
    if (!out) return;
    this.hiss(out, { from: 520, to: 90, time: 0.14, gain: 1 });
    this.tone(out, { from: 90, to: 48, time: 0.1, gain: 0.5 });
  }

  /** Magazine out, magazine in, bolt. */
  reload(time: number, at?: Vec3) {
    const out = this.out({ at, gain: 0.35 }, 9, time);
    if (!out) return;
    const click = (delay: number, f: number, gain = 0.8) => {
      this.hiss(out, { type: 'bandpass', from: f, q: 3, time: 0.035, gain, delay });
      this.tone(out, { type: 'square', from: f * 0.42, to: f * 0.3, time: 0.025, gain: gain * 0.12, delay });
    };
    if (time < 0.9) return click(time * 0.55, 1700);
    click(time * 0.16, 1500);
    click(time * 0.66, 1150, 1);
    click(time * 0.7, 2100, 0.6);
    click(time * 0.9, 2600);
  }
  swap() {
    const out = this.out({ gain: 0.25 }, 9, 0.3);
    if (!out) return;
    this.hiss(out, { type: 'bandpass', from: 900, to: 2200, time: 0.12, gain: 0.5, attack: 0.03 });
    this.hiss(out, { type: 'bandpass', from: 2300, q: 3, time: 0.03, gain: 0.8, delay: 0.2 });
  }
  stab(at?: Vec3) {
    const out = this.out({ at, gain: 0.45 }, 9, 0.25);
    if (!out) return;
    this.hiss(out, { type: 'bandpass', from: 1400, to: 4200, q: 1.2, time: 0.14, gain: 0.8, attack: 0.05 });
    this.hiss(out, { type: 'highpass', from: 5200, time: 0.09, gain: 0.25, delay: 0.06 });
  }
  /** A shot that does nothing: whoever it's for has just come back. */
  block() {
    const out = this.out({ gain: 0.3 }, 9, 0.2);
    if (!out) return;
    this.tone(out, { type: 'sine', from: 420, to: 300, time: 0.14, gain: 1 });
    this.tone(out, { type: 'triangle', from: 640, to: 480, time: 0.09, gain: 0.4 });
  }
  dry() {
    const out = this.out({ gain: 0.35 }, 9, 0.06);
    if (out) this.hiss(out, { type: 'bandpass', from: 2700, q: 4, time: 0.03, gain: 1 });
  }
  glass(at: Vec3) {
    const out = this.out({ at, gain: 0.6 }, 30, 0.7);
    if (!out) return;
    this.hiss(out, { type: 'highpass', from: 3800, time: 0.3, gain: 0.7 });
    for (let i = 0; i < 7; i++) this.tone(out, { from: 2600 + Math.random() * 4200, time: 0.1 + Math.random() * 0.16, gain: 0.1, delay: Math.random() * 0.35 });
  }
  /** Cloth that tears and falls. */
  cloth(at: Vec3) {
    const out = this.out({ at, gain: 0.5 }, 16, 0.5);
    if (!out) return;
    this.hiss(out, { type: 'bandpass', from: 1900, q: 1.2, time: 0.16, gain: 0.8 });
    this.hiss(out, { type: 'lowpass', from: 420, time: 0.32, gain: 0.7 });
  }
  bounce(at: Vec3) {
    const out = this.out({ at, gain: 0.35 }, 14, 0.1);
    if (!out) return;
    this.tone(out, { type: 'triangle', from: 950, to: 620, time: 0.05, gain: 0.5 });
    this.hiss(out, { type: 'bandpass', from: 1500, q: 2, time: 0.05, gain: 0.6 });
  }
  /** Something gives way: plaster and bricks, wood that cracks, or sheet metal. `much`: 0…1. */
  crack(at: Vec3, of: 'wall' | 'wood' | 'metal', much: number, muffled: boolean) {
    const out = this.out({ at, muffled, gain: 0.3 + 0.35 * much }, 24, 0.6);
    if (!out) return;
    if (of === 'metal') {
      this.tone(out, { type: 'triangle', from: 420, to: 260, time: 0.3, gain: 0.5 });
      this.hiss(out, { type: 'bandpass', from: 2400, q: 4, time: 0.18, gain: 0.7 });
      return;
    }
    this.hiss(out, { from: of === 'wall' ? 1100 : 2400, to: 240, time: 0.12 + 0.14 * much, gain: 1 });
    const n = Math.round(3 + 4 * much);
    for (let i = 0; i < n; i++) this.hiss(out, { type: 'bandpass', from: (of === 'wall' ? 500 : 1100) * (0.7 + Math.random()), q: 3, time: 0.04, gain: 0.7, delay: 0.05 + Math.random() * 0.35 });
  }
  /** A hammer blow; the last one, with a finishing touch. */
  hammer(at: Vec3 | undefined, muffled: boolean, done: boolean) {
    const out = this.out({ at, muffled, gain: at ? 0.55 : 0.35 }, 25, 0.4);
    if (!out) return;
    this.hiss(out, { type: 'bandpass', from: 1700, to: 600, q: 1.4, time: 0.05, gain: 1 });
    this.tone(out, { type: 'triangle', from: 330, to: 170, time: 0.09, gain: 0.7 });
    if (done) this.tone(out, { type: 'triangle', from: 660, to: 700, time: 0.16, gain: 0.35, delay: 0.09 });
  }
  impact(at: Vec3, metal: boolean) {
    const out = this.out({ at, gain: 0.2 }, 9, 0.16);
    if (!out) return;
    this.hiss(out, { type: 'bandpass', from: metal ? 3400 : 1300, q: metal ? 5 : 1, time: metal ? 0.12 : 0.06, gain: 1 });
  }

  // ---------- feedback, always centred ----------
  hit(head: boolean) {
    const out = this.out({ gain: 0.28 }, 9, 0.1);
    if (out) this.tone(out, { type: 'triangle', from: head ? 1900 : 1250, to: head ? 1500 : 950, time: 0.055, gain: 1 });
  }
  kill() {
    const out = this.out({ gain: 0.3 }, 9, 0.4);
    if (!out) return;
    this.tone(out, { type: 'triangle', from: 880, time: 0.12, gain: 0.8 });
    this.tone(out, { type: 'triangle', from: 1320, time: 0.22, gain: 0.8, delay: 0.07 });
  }
  hurt() {
    const out = this.out({ gain: 0.4 }, 9, 0.2);
    if (!out) return;
    this.hiss(out, { from: 480, to: 120, time: 0.13, gain: 1 });
    this.tone(out, { from: 150, to: 75, time: 0.12, gain: 0.7 });
  }
  pickup() {
    const out = this.out({ gain: 0.25 }, 9, 0.35);
    [660, 990, 1320].forEach((f, i) => out && this.tone(out, { type: 'triangle', from: f, time: 0.12, gain: 0.7, delay: i * 0.055 }));
  }
  /** Somebody says a quick message. It never comes from anywhere: it would tell where they are. */
  chat() {
    const out = this.out({ gain: 0.16 }, 9, 0.25);
    [784, 1047].forEach((f, i) => out && this.tone(out, { type: 'sine', from: f, time: 0.1, gain: 0.7, delay: i * 0.07 }));
  }
  /** A round of undead begins. */
  horn(boss: boolean) {
    const out = this.out({ gain: 0.4 }, 9, 2.2);
    if (!out) return;
    for (const [i, f] of (boss ? [98, 92, 65] : [147, 110]).entries()) this.tone(out, { type: 'sawtooth', from: f, to: f * 0.96, time: 0.9, gain: 0.3, delay: i * 0.42 });
    this.hiss(out, { from: 300, to: 90, time: 1.6, gain: 0.5, attack: 0.3 });
  }
  /** One of them, somewhere. `deep`: 0 the light ones … 1 the bosses. */
  groan(at: Vec3, deep: number, muffled: boolean, loud = false) {
    const out = this.out({ at, muffled, gain: loud ? 0.75 : 0.2 }, loud ? 40 : 14, 1.3);
    if (!out) return;
    const f = (150 - deep * 85) * (0.85 + Math.random() * 0.3);
    const time = loud ? 1.1 : 0.55 + Math.random() * 0.4;
    this.tone(out, { type: 'sawtooth', from: f * 0.8, to: f * (loud ? 1.3 : 0.62), time, gain: 0.45 });
    this.tone(out, { type: 'square', from: f * 1.03, to: f * 0.7, time: time * 0.8, gain: 0.14 });
    this.hiss(out, { type: 'bandpass', from: f * 5, to: f * 3, q: 3, time, gain: 0.7, attack: 0.12 });
  }
  splat(at: Vec3, muffled: boolean) {
    const out = this.out({ at, muffled, gain: 0.5 }, 22, 0.4);
    if (!out) return;
    this.hiss(out, { from: 1400, to: 220, time: 0.22, gain: 1 });
    this.tone(out, { from: 210, to: 70, time: 0.14, gain: 0.5 });
  }
  // ---------- hide and seek ----------
  /** An object being dragged: hardly a rustle. */
  slide(at: Vec3 | undefined, loud: boolean, muffled = false) {
    const out = this.out({ at, muffled, gain: loud ? 0.2 : 0.1 }, 9, 0.22);
    if (out) this.hiss(out, { type: 'bandpass', from: 520 + Math.random() * 200, to: 300, q: 0.8, time: 0.2, gain: 0.8, attack: 0.05 });
  }
  /** Little wheels over the floor. */
  trundle(at: Vec3, fast: boolean) {
    const out = this.out({ at, gain: fast ? 0.24 : 0.12 }, 12, 0.24);
    if (!out) return;
    this.hiss(out, { type: 'bandpass', from: 260 + Math.random() * 120, to: 210, q: 1.4, time: 0.2, gain: 0.9, attack: 0.04 });
    this.tone(out, { from: 1500 + Math.random() * 500, to: 1350, time: 0.05, gain: 0.05, delay: Math.random() * 0.1 });
  }
  /** Each one whistles in its own way, so that one learns whom it's after. */
  whistle(at: Vec3 | undefined, voice: number, muffled = false) {
    const out = this.out({ at, muffled, gain: at ? 0.85 : 0.3 }, 34, 0.9);
    if (!out) return;
    const f = 1150 + (voice % 7) * 130;
    const tune = [[1, 1.5], [1.5, 1], [1, 1.25, 1.5], [1.33, 1, 1.33], [1, 1, 1.6]][voice % 5]!;
    tune.forEach((k, i) => {
      this.tone(out, { from: f * k * 0.94, to: f * k, time: 0.17, gain: 0.7, delay: i * 0.18 });
      this.hiss(out, { type: 'bandpass', from: f * k, q: 9, time: 0.15, gain: 0.5, delay: i * 0.18, attack: 0.02 });
    });
  }
  knock(at?: Vec3) {
    const out = this.out({ at, gain: 0.5 }, 14, 0.2);
    if (!out) return;
    this.tone(out, { type: 'triangle', from: 190, to: 80, time: 0.12, gain: 1 });
    this.hiss(out, { from: 900, to: 200, time: 0.07, gain: 0.7 });
  }
  /** The shot has cost health. */
  toll() {
    const out = this.out({ gain: 0.3 }, 9, 0.25);
    if (!out) return;
    this.tone(out, { type: 'square', from: 180, to: 110, time: 0.13, gain: 0.45 });
  }
  /** Only one left: a heart under everything else. */
  heart(fast: boolean) {
    const out = this.out({ gain: fast ? 0.5 : 0.36 }, 9, 0.5);
    if (out) [0, 0.17].forEach((delay, i) => this.tone(out, { from: 66 - i * 8, to: 40, time: 0.16, gain: 1, delay }));
  }

  /** Three notes up or down: end of the match, zone won or lost. */
  fanfare(good: boolean) {
    const out = this.out({ gain: 0.35 }, 9, 1.2);
    (good ? [523, 659, 784, 1047] : [440, 392, 330, 262]).forEach((f, i) => out && this.tone(out, { type: 'triangle', from: f, time: 0.4, gain: 0.6, delay: i * 0.13 }));
  }
}
