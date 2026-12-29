// Registrazione e riproduzione dei momenti decisivi (colpo al Saracino, fotofinish dello Scontro Diretto).
// Si registra lo stato di ogni fotogramma (pochi numeri), poi lo si rigioca con interpolazione,
// così anche al rallentatore il movimento resta fluido.

/** Eventi di un fotogramma (bit). */
export const EV_THRUST = 1;
export const EV_CHEER = 2;
export const EV_HIT = 4;
export const EV_RIVAL_THRUST = 8;
export const EV_RING = 16; // anello: preso, caduto o mancato (dettagli nel fotogramma)

export interface BaseFrame {
  dt: number; // tempo di gioco trascorso in questo fotogramma
  ev: number;
}

export class Recorder<F extends BaseFrame> {
  frames: F[] = [];
  on = false;
  push(f: F): void {
    if (this.on && this.frames.length < 20000) this.frames.push(f);
  }
  clear(): void {
    this.frames = [];
    this.on = false;
  }
}

export class Playback<F extends BaseFrame> {
  private readonly cum: number[] = [];
  readonly total: number;
  t = 0;
  private idx = 0;

  constructor(readonly frames: F[]) {
    let c = 0;
    for (const f of frames) {
      c += f.dt;
      this.cum.push(c);
    }
    this.total = c;
  }

  get done(): boolean {
    return this.t >= this.total;
  }

  /** Salta a un istante senza far scattare gli eventi precedenti. */
  seek(t: number): void {
    this.t = Math.max(0, Math.min(this.total, t));
    this.idx = 0;
    while (this.idx < this.frames.length && this.cum[this.idx] <= this.t) this.idx++;
  }

  /** Fotogrammi attraversati nell'ultimo advance(). */
  crossed: F[] = [];

  /** Avanza di dt (tempo di gioco) e restituisce gli eventi incontrati. */
  advance(dt: number): number {
    this.t = Math.min(this.total, this.t + dt);
    let ev = 0;
    this.crossed = [];
    while (this.idx < this.frames.length && this.cum[this.idx] <= this.t) {
      const f = this.frames[this.idx++];
      this.crossed.push(f);
      ev |= f.ev;
    }
    return ev;
  }

  /** I due fotogrammi attorno all'istante attuale e la frazione tra loro. */
  sample(): { a: F; b: F; f: number } {
    const i = Math.min(this.frames.length - 1, this.idx);
    const b = this.frames[i];
    const a = this.frames[Math.max(0, i - 1)];
    const start = this.cum[i] - b.dt;
    const f = b.dt > 0 ? Math.max(0, Math.min(1, (this.t - start) / b.dt)) : 1;
    return { a, b, f };
  }

  /** Istante del primo fotogramma con uno degli eventi richiesti (−1 se non c'è). */
  timeOf(mask: number): number {
    const i = this.frames.findIndex((f) => f.ev & mask);
    return i < 0 ? -1 : this.cum[i];
  }
}

export const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

// ---------------------------------------------------------------- quando mostrare i replay

const PREF_KEY = 'palio-valfabbrica-replay';
export type ReplayPref = 'tutti' | 'migliori' | 'nessuno';
export const REPLAY_PREFS: ReplayPref[] = ['tutti', 'migliori', 'nessuno'];
let pref: ReplayPref | null = null;

export function getReplayPref(): ReplayPref {
  if (pref) return pref;
  try {
    const v = localStorage.getItem(PREF_KEY) as ReplayPref | null;
    pref = v && REPLAY_PREFS.includes(v) ? v : 'tutti';
  } catch {
    pref = 'tutti';
  }
  return pref;
}

export function setReplayPref(v: ReplayPref): void {
  pref = v;
  try {
    localStorage.setItem(PREF_KEY, v);
  } catch {
    /* non indispensabile */
  }
}

/** Si mostra il replay? "migliori" = momenti speciali (tre anelli, Saracino da 40 in su, Scontro deciso o al fotofinish). */
export function wantReplay(special: boolean): boolean {
  const p = getReplayPref();
  return p === 'tutti' || (p === 'migliori' && special);
}
