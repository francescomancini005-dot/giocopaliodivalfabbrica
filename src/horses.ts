// I cavalli dei rioni: ognuno ha il suo carattere. Nessuno è il più forte in assoluto:
// chi è più veloce è anche più nervoso in mira, chi è calmo ha meno spunto.
import type { RioneId } from './rules';

export interface HorseStats {
  name: string;
  trait: string; // carattere in poche parole
  vmax: number; // velocità massima (1 = media)
  acc: number; // spunto: accelerazione
  grip: number; // tenuta in curva (velocità di curva)
  calm: number; // tremolio del mirino (meno è meglio)
  stamina: number; // fiato: quanto a lungo si può spronare
  tint: [number, number, number]; // colore del mantello (moltiplica la texture)
}

export const HORSES: Record<RioneId, HorseStats> = {
  pedicino: { name: 'Saetta', trait: 'Velocissimo, ma nervoso', vmax: 1.05, acc: 1.0, grip: 0.97, calm: 1.08, stamina: 0.95, tint: [1, 1, 1] },
  badia: { name: 'Quercia', trait: 'Calmo e resistente', vmax: 0.98, acc: 0.97, grip: 1.0, calm: 0.85, stamina: 1.2, tint: [1.0, 0.82, 0.62] },
  osteria: { name: 'Tramontana', trait: 'Scattante e agile in curva', vmax: 0.98, acc: 1.04, grip: 1.03, calm: 1.0, stamina: 0.9, tint: [0.42, 0.4, 0.4] },
};

/** Quanto il cavallo è veloce sul giro, in media (per i cavalieri del computer). */
export function lapFactor(h: HorseStats): number {
  return 0.5 * h.vmax + 0.25 * h.acc + 0.25 * h.grip;
}

/** Le caratteristiche da mostrare, in "stelle" da 1 a 5. */
export function horseBars(h: HorseStats): [string, number][] {
  const s = (v: number, lo: number, hi: number) => Math.max(1, Math.min(5, 1 + ((v - lo) / (hi - lo)) * 4));
  return [
    ['Velocità', s(h.vmax, 0.94, 1.06)],
    ['Spunto', s(h.acc, 0.92, 1.12)],
    ['Curva', s(h.grip, 0.93, 1.08)],
    ['Calma', s(2 - h.calm, 0.82, 1.2)],
    ['Fiato', s(h.stamina, 0.82, 1.25)],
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
