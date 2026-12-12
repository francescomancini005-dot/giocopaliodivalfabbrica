// Cavalieri degli altri rioni guidati dal computer: bravura del cavaliere + carattere del cavallo.
import { CALM, type Conditions } from './conditions';
import { diff } from './difficulty';
import { lapFactor, type HorseStats } from './horses';
import {
  ANELLI_DQ_TIME,
  RING_SPECS,
  SARACINO_DQ_TIME,
  saracinoPoints,
  type AnelliRun,
  type SaracinoRun,
} from './rules';

export function gauss(mean: number, sd: number): number {
  let u = 0;
  while (u === 0) u = Math.random();
  const v = Math.random();
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Bravura del cavaliere: dipende dal livello di difficoltà (es. 0.72 giornata storta – 0.92 campione). */
export function randomSkill(): number {
  const [lo, hi] = diff().skill;
  return lo + Math.random() * (hi - lo);
}

export function simulateAnelli(skill: number, horse: HorseStats, cond: Conditions = CALM): AnelliRun {
  if (Math.random() < 0.025) {
    return { kind: 'anelli', rings: [false, false, false], time: ANELLI_DQ_TIME, flags: 0, dq: true };
  }
  const baseProb = [0.9, 0.78, 0.62];
  // un cavallo calmo aiuta la mira, uno nervoso la peggiora
  const calm = (1 - horse.calm) * 0.5;
  const rings = RING_SPECS.map((_, i) => Math.random() < clamp(baseProb[i] + (skill - 0.82) * 0.8 + calm - cond.wind * 0.04, 0.2, 0.98));
  const time = clamp(gauss(36.9 - (skill - 0.82) * 7 - (lapFactor(horse) - 1) * 27 + (cond.heavy ? 0.8 : 0), 0.9), 34, 43); // giro più corto: di solito 36–38 s
  const flags = Math.random() < (cond.heavy ? 0.11 : 0.07) / horse.grip ? 1 : 0;
  return { kind: 'anelli', rings, time, flags, dq: false };
}

export function simulateSaracino(skill: number, horse: HorseStats, cond: Conditions = CALM): SaracinoRun {
  if (Math.random() < 0.02) {
    return { kind: 'saracino', points: 0, time: SARACINO_DQ_TIME, flags: 0, dq: true };
  }
  // Mira verso la mezzaluna da 60, con una dispersione che dipende dalla bravura e dalla calma del cavallo.
  const sd = (2.2 + (0.92 - skill) * 8) * horse.calm + cond.wind * 0.5;
  const hit = { x: gauss(12, sd), y: gauss(0, sd) };
  const points = saracinoPoints(hit.x, hit.y);
  const time = clamp(gauss(19.2 - (skill - 0.82) * 4.5 - (lapFactor(horse) - 1) * 13 + (cond.heavy ? 0.4 : 0), 0.6), 17.2, 23);
  const flags = Math.random() < (cond.heavy ? 0.08 : 0.05) / horse.grip ? 1 : 0;
  return { kind: 'saracino', points, time, flags, dq: false, hit };
}

/** Una prova dello Scontro Diretto tra due cavalieri del computer: restituisce true se vince A. */
export function simulateFinalProva(skillA: number, skillB: number, horseA: HorseStats, horseB: HorseStats): boolean {
  // nello Scontro si parte da fermo dalla gabbia: lo spunto conta
  const a = skillA + (lapFactor(horseA) - 1) * 0.8 + (horseA.start - 1) * 0.1 + (1 - horseA.calm) * 0.2;
  const b = skillB + (lapFactor(horseB) - 1) * 0.8 + (horseB.start - 1) * 0.1 + (1 - horseB.calm) * 0.2;
  return Math.random() < clamp(0.5 + (a - b) * 1.5, 0.2, 0.8);
}
