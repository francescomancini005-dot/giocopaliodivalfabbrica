// Suoni generati dal codice: zoccoli, colpi, tamburi, chiarine. Il pubblico invece è registrato-sintetico (file in suoni/,
// dal Palio de Bastioli): brusio e tifo sempre in ciclo, boato e "ooooh" a comando. Senza i file resta il brusio di prima.
// I colpi e le cadute fanno anche vibrare il controller, se collegato.
import { assets } from './assets';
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
        this.caricaPubblico();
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

  private voci: Partial<Record<'brusio' | 'tifo' | 'boato' | 'ohh', AudioBuffer>> = {};
  private cicli: { brusio: GainNode; tifo: GainNode } | null = null;
  private livelloCicli = -1;

  private caricaPubblico(): void {
    const c = this.ctx!;
    for (const nome of ['brusio', 'tifo', 'boato', 'ohh'] as const) {
      // già scaricati durante il caricamento; altrimenti si scaricano adesso
      const pronto = assets.suoni[nome];
      (pronto
        ? Promise.resolve(pronto.slice(0))
        : fetch(`${import.meta.env.BASE_URL}suoni/${nome}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      )
        .then((b) => c.decodeAudioData(b))
        .then((buf) => {
          this.voci[nome] = buf;
        })
        .catch(() => undefined);
    }
  }

  private voce(nome: 'boato' | 'ohh', vol: number, delay = 0): boolean {
    const c = this.ready();
    const buf = this.voci[nome];
    if (!c || !buf) return false;
    const src = c.createBufferSource();
    src.buffer = buf;
    const g = c.createGain();
    g.gain.value = vol;
    src.connect(g).connect(c.destination);
    src.start(c.currentTime + delay);
    return true;
  }

  /** Boato del pubblico (colpo riuscito, vittoria). */
  boato(vol = 0.7, delay = 0): void {
    this.voce('boato', vol, delay);
  }

  /** "Ohhh" del pubblico (caduta). */
  gasp(delay = 0): void {
    if (this.voce('ohh', 0.75, delay)) return;
    this.burst(420, 1.3, 0.13, delay);
    this.burst(650, 1.0, 0.09, delay + 0.08);
    this.burst(300, 1.6, 0.08, delay + 0.15);
  }

  private amb: { gain: GainNode; level: number } | null = null;

  /** Brusio continuo del pubblico (0 = silenzio, 1 = tifo pieno). */
  ambience(level: number): void {
    const c = this.ready();
    if (!c || !this.noise) return;
    // con i file: brusio sempre, il tifo sale con l'entusiasmo
    if (this.voci.brusio && this.voci.tifo) {
      if (!this.cicli) {
        const ciclo = (buf: AudioBuffer) => {
          const src = c.createBufferSource();
          src.buffer = buf;
          src.loop = true;
          const g = c.createGain();
          g.gain.value = 0;
          src.connect(g).connect(c.destination);
          src.start(c.currentTime, Math.random() * buf.duration);
          return g;
        };
        this.cicli = { brusio: ciclo(this.voci.brusio), tifo: ciclo(this.voci.tifo) };
        this.amb?.gain.gain.setTargetAtTime(0, c.currentTime, 0.3); // spegne il brusio sintetico
      }
      if (Math.abs(level - this.livelloCicli) < 0.02) return;
      this.livelloCicli = level;
      this.cicli.brusio.gain.setTargetAtTime(0.18 + 0.22 * Math.min(1, level), c.currentTime, 0.4);
      this.cicli.tifo.gain.setTargetAtTime(Math.max(0, level - 0.4) * 0.75, c.currentTime, 0.4);
      return;
    }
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
    this.boato(0.45, 0.15); // il pubblico esulta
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
