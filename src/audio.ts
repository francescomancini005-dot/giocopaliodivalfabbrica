// Suoni generati dal codice (nessun file audio esterno): zoccoli, colpi, tamburi, chiarine.
// I colpi e le cadute fanno anche vibrare il controller, se collegato.
import { rumble } from './gamepad';
export class Sfx {
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  muted = false;

  /** I browser permettono l'audio solo dopo un tocco dell'utente. */
  unlock(): void {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
        const len = Math.floor(this.ctx.sampleRate * 0.3);
        this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      } catch {
        this.ctx = null;
      }
    } else if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private ready(): AudioContext | null {
    return this.muted || !this.ctx ? null : this.ctx;
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0): void {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const gn = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    gn.gain.setValueAtTime(0.0001, t);
    gn.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(gn).connect(c.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private burst(cutoff: number, dur: number, vol: number, delay = 0): void {
    const c = this.ready();
    if (!c || !this.noise) return;
    const t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const gn = c.createGain();
    gn.gain.setValueAtTime(vol, t);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(gn).connect(c.destination);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  /** "Ohhh" del pubblico (caduta). */
  gasp(delay = 0): void {
    this.burst(420, 1.3, 0.13, delay);
    this.burst(650, 1.0, 0.09, delay + 0.08);
    this.burst(300, 1.6, 0.08, delay + 0.15);
  }

  private amb: { gain: GainNode; level: number } | null = null;

  /** Brusio continuo del pubblico (0 = silenzio, 1 = tifo pieno). */
  ambience(level: number): void {
    const c = this.ready();
    if (!c || !this.noise) return;
    if (!this.amb) {
      const src = c.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 520;
      f.Q.value = 0.6;
      const g = c.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(c.destination);
      src.start();
      this.amb = { gain: g, level: -1 };
    }
    if (Math.abs(level - this.amb.level) < 0.02) return;
    this.amb.level = level;
    this.amb.gain.gain.setTargetAtTime(level * 0.05, c.currentTime, 0.35);
  }

  /** Sbuffo del cavallo stanco. */
  snort(): void {
    this.burst(900, 0.35, 0.22);
    this.burst(500, 0.25, 0.18, 0.18);
  }
  hoof(vol = 0.35): void {
    this.burst(320, 0.07, vol);
  }
  hit(): void {
    rumble(0.55, 1, 200);
    this.tone(880, 0.18, 'triangle', 0.25);
    this.tone(1320, 0.3, 'triangle', 0.2, 0.08);
  }
  miss(): void {
    this.tone(150, 0.3, 'sine', 0.3);
  }
  thud(): void {
    rumble(1, 0.5, 280);
    this.tone(200, 0.15, 'square', 0.08);
    this.burst(600, 0.15, 0.25);
  }
  beep(high = false): void {
    this.tone(high ? 988 : 659, high ? 0.45 : 0.18, 'square', 0.08);
  }
  drumroll(): void {
    for (let i = 0; i < 14; i++) this.burst(180, 0.09, 0.3 + i * 0.02, i * 0.07);
  }
  fanfare(): void {
    const notes = [523, 659, 784, 1047, 784, 1047];
    notes.forEach((n, i) => this.tone(n, i === notes.length - 1 ? 0.7 : 0.2, 'sawtooth', 0.06, i * 0.17));
  }
}
