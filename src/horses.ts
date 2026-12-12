// I cavalli: ogni rione ne ha due, uno CALMO e uno INQUIETO, e chi gioca sceglie quale montare.
// Nessuno è il più forte in assoluto:
// - CALMO: spunto forte (esce prima dalla gabbia e dalla mossa, riparte meglio quando rallenta),
//   mira più ferma, più fiato, in gabbia si innervosisce piano; ma ha un po' meno velocità di punta.
// - INQUIETO: allunga di più (velocità di punta e volata un po' più forti), ma parte un po' più piano,
//   in gabbia si innervosisce in fretta (rischio impennata) e il mirino trema di più.
// Numeri tarati con una simulazione del giro: negli Anelli l'inquieto guadagna circa mezzo secondo,
// nello Scontro il calmo arriva al bersaglio circa 0,4 s prima.
import { RIONE_IDS } from './rioni';
import type { RioneId } from './rules';

export type Temperament = 'calmo' | 'inquieto';

export interface HorseStats {
  name: string;
  temperament: Temperament;
  trait: string; // carattere in poche parole
  vmax: number; // velocità massima (1 = media)
  acc: number; // accelerazione
  start: number; // spunto: accelerazione in più da fermo o da lento (gabbia, mossa, dopo una frenata)
  sprint: number; // allungo nella volata finale (moltiplica la spinta oltre la velocità massima)
  grip: number; // tenuta in curva (velocità di curva)
  calm: number; // tremolio del mirino e nervosismo in gabbia (meno è meglio)
  stamina: number; // fiato: quanto a lungo si può spronare
  tint: [number, number, number]; // colore del mantello (moltiplica la texture)
}

const CALMO = { temperament: 'calmo', trait: 'Calmo: sgabbia forte, mira ferma', vmax: 1.0, acc: 1.0, start: 1.3, sprint: 1.0, grip: 1.0, calm: 0.88, stamina: 1.12 } as const;
const INQUIETO = { temperament: 'inquieto', trait: 'Inquieto: allunga forte, parte piano', vmax: 1.008, acc: 1.0, start: 0.88, sprint: 1.03, grip: 1.0, calm: 1.08, stamina: 1.0 } as const;

/** La scuderia: due cavalli per rione (il primo è quello proposto all'inizio). */
export const STABLE: Record<RioneId, [HorseStats, HorseStats]> = {
  pedicino: [
    { ...INQUIETO, name: 'Saetta', tint: [1, 1, 1] }, // baio
    { ...CALMO, name: 'Brezza', tint: [1.55, 1.3, 0.9] }, // isabella (chiaro)
  ],
  badia: [
    { ...CALMO, name: 'Quercia', tint: [1.1, 0.78, 0.5] }, // sauro
    { ...INQUIETO, name: 'Furia', tint: [0.62, 0.52, 0.48] }, // baio scuro
  ],
  osteria: [
    { ...INQUIETO, name: 'Tramontana', tint: [0.42, 0.4, 0.4] }, // morello
    { ...CALMO, name: 'Roccia', tint: [1.2, 0.95, 0.75] }, // sauro chiaro
  ],
};

const STORE_KEY = 'palio-valfabbrica-cavalli';

/** Il cavallo scelto per ogni rione (0 o 1 nella scuderia). */
const chosen: Record<RioneId, number> = loadChoices();

function loadChoices(): Record<RioneId, number> {
  const base = { pedicino: 0, badia: 0, osteria: 0 };
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORE_KEY) : null;
    if (raw) {
      const v = JSON.parse(raw) as Partial<Record<RioneId, number>>;
      for (const id of RIONE_IDS) if (v[id] === 0 || v[id] === 1) base[id] = v[id]!;
    }
  } catch {
    /* storage non disponibile */
  }
  return base;
}

/** Il cavallo che monta adesso il rione. */
export function horseOf(id: RioneId): HorseStats {
  return STABLE[id][chosen[id]];
}

/** Quale dei due cavalli del rione è scelto (0 o 1). */
export function horseIndex(id: RioneId): number {
  return chosen[id];
}

/** Sceglie il cavallo di un rione; save = ricordalo per la prossima volta (scelta di un giocatore). */
export function chooseHorse(id: RioneId, index: number, save = true): void {
  chosen[id] = index ? 1 : 0;
  if (!save) return;
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const v = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    v[id] = chosen[id];
    localStorage.setItem(STORE_KEY, JSON.stringify(v));
  } catch {
    /* storage non disponibile */
  }
}

/** I rioni del computer montano un cavallo a sorte (la scelta dei giocatori non cambia). */
export function randomizeComputerHorses(humans: RioneId[]): void {
  for (const id of RIONE_IDS) if (!humans.includes(id)) chosen[id] = Math.random() < 0.5 ? 0 : 1;
}

/** Accelerazione del cavallo alla velocità v (lo spunto vale finché è sotto l'80% della sua velocità massima). */
export function accelOf(h: HorseStats, v: number, vmax: number): number {
  return h.acc * (v < 0.8 * vmax ? h.start : 1);
}

/** Quanto in fretta il cavallo si innervosisce in gabbia (1 = medio): il calmo molto più piano dell'inquieto. */
export function nervRate(h: HorseStats): number {
  return h.calm ** 2.5;
}

/** Quanto il cavallo è veloce sul giro, in media (per i cavalieri del computer). */
export function lapFactor(h: HorseStats): number {
  return 0.5 * h.vmax + 0.25 * h.acc + 0.25 * h.grip + 0.4 * (h.sprint - 1);
}

/** Le caratteristiche da mostrare, in "stelle" da 1 a 5. */
export function horseBars(h: HorseStats): [string, number][] {
  const s = (v: number, lo: number, hi: number) => Math.max(1, Math.min(5, 1 + ((v - lo) / (hi - lo)) * 4));
  return [
    ['Spunto', s(h.start, 0.8, 1.4)],
    ['Allungo', s(h.vmax + 0.5 * (h.sprint - 1), 0.985, 1.03)],
    ['Calma', s(2 - h.calm, 0.82, 1.2)],
    ['Fiato', s(h.stamina, 0.85, 1.2)],
  ];
}

/**
 * Fiato del cavallo: spronare lo consuma, andare di crociera lo fa recuperare.
 * Sotto il 35% il cavallo è stanco: perde un po' di velocità e il mirino trema di più.
 */
export class Stamina {
  value = 1;
  constructor(private readonly h: HorseStats) {}
  /** mult > 1: si consuma più in fretta (volata finale). */
  update(dt: number, spurring: boolean, mult = 1): void {
    if (spurring) this.value = Math.max(0, this.value - (dt * mult) / (20 * this.h.stamina));
    else this.value = Math.min(1, this.value + dt / 9);
  }
  /** 0 = fresco, 1 = sfinito */
  get tired(): number {
    return Math.max(0, Math.min(1, (0.35 - this.value) / 0.35));
  }
}
