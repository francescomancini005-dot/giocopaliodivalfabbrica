// Regolamento del Palio di Valfabbrica usato dal gioco.
// Fonti: indicazioni del Rione Pedicino + articolo "Tutto ma proprio tutto sul Palio di Valfabbrica" (Passione Quintana).

export type RioneId = 'pedicino' | 'badia' | 'osteria';

/** Anelli in ordine di presa: il primo (da solo) al 1° giro, gli altri due consecutivi al 2° giro. */
export const RING_SPECS = [
  { diamCm: 7, points: 15 },
  { diamCm: 6, points: 25 },
  { diamCm: 5, points: 35 },
] as const;

export const ANELLI_STD_TIME = 40; // secondi per i due giri
export const ANELLI_DQ_TIME = 50; // tempo d'ufficio in caso di squalifica
export const SARACINO_STD_TIME = 22; // secondi per il giro
export const SARACINO_DQ_TIME = 32;
export const FLAG_PENALTY = 10; // per ogni bandierina abbattuta

/** Disco del Saracino: 30 cm. Le mezzelune partono dal bordo esterno (lato opposto al Saracino). */
export const DISK_RADIUS_CM = 15;
export const SARACINO_BANDS = [
  { radiusCm: 4, points: 60 },
  { radiusCm: 8, points: 20 },
  { radiusCm: 12, points: 10 },
] as const;
export const SARACINO_REST_POINTS = 2;
/** Raggio della punta della lancia (il segno che lascia sul disco): basta che il segno tocchi il disco per colpirlo. */
export const TIP_RADIUS_CM = 0.9;
/** Metà spessore della linea di separazione: colpirla vale la media dei due settori (es. 20|60 = 40). */
export const LINE_HALF_WIDTH_CM = 0.35;

export function roundTenth(t: number): number {
  return Math.round(t * 10) / 10;
}

/** +1 punto per decimo sotto lo standard (solo se il bonus è concesso), −1 per decimo sopra. */
export function timeAdjustment(time: number, std: number, bonusAllowed: boolean): number {
  const tenths = Math.round((std - roundTenth(time)) * 10);
  if (tenths > 0) return bonusAllowed ? tenths : 0;
  return tenths;
}

/**
 * Punti del Saracino per un colpo in (x, y) cm rispetto al centro del disco.
 * x positivo = verso il bordo esterno, dove c'è la mezzaluna da 60.
 */
export function saracinoPoints(x: number, y: number): number {
  const dist = Math.hypot(x, y);
  // la punta ha uno spessore: se il centro del segno è appena fuori ma il segno tocca il disco, il colpo vale il settore
  // toccato (quello sul bordo, nel punto più vicino)
  if (dist > DISK_RADIUS_CM + TIP_RADIUS_CM) return 0;
  if (dist > DISK_RADIUS_CM - 0.01) {
    const k = (DISK_RADIUS_CM - 0.01) / dist;
    x *= k;
    y *= k;
  }
  const d = Math.hypot(x - DISK_RADIUS_CM, y);
  const values = [...SARACINO_BANDS.map((b) => b.points), SARACINO_REST_POINTS];
  for (let i = 0; i < SARACINO_BANDS.length; i++) {
    if (Math.abs(d - SARACINO_BANDS[i].radiusCm) <= LINE_HALF_WIDTH_CM) {
      return (values[i] + values[i + 1]) / 2;
    }
  }
  for (const b of SARACINO_BANDS) if (d < b.radiusCm) return b.points;
  return SARACINO_REST_POINTS;
}

export interface AnelliRun {
  kind: 'anelli';
  rings: boolean[]; // [7 cm, 6 cm, 5 cm]
  time: number;
  flags: number;
  dq: boolean;
}

export interface SaracinoRun {
  kind: 'saracino';
  points: number;
  time: number;
  flags: number;
  dq: boolean;
  hit?: { x: number; y: number }; // dove la lancia ha toccato il disco (cm), se l'ha toccato
}

export type RunResult = AnelliRun | SaracinoRun;

export interface ScoreBreakdown {
  base: number;
  time: number;
  timeAdj: number;
  flagPen: number;
  total: number;
  dq: boolean;
}

export function scoreRun(r: RunResult): ScoreBreakdown {
  const std = r.kind === 'anelli' ? ANELLI_STD_TIME : SARACINO_STD_TIME;
  if (r.dq) {
    const time = r.kind === 'anelli' ? ANELLI_DQ_TIME : SARACINO_DQ_TIME;
    const timeAdj = timeAdjustment(time, std, false);
    return { base: 0, time, timeAdj, flagPen: 0, total: timeAdj, dq: true };
  }
  const base =
    r.kind === 'anelli'
      ? r.rings.reduce((sum, hit, i) => sum + (hit ? RING_SPECS[i].points : 0), 0)
      : r.points;
  // Anelli: abbuono solo con almeno un anello valido. Saracino: almeno il settore da 2.
  const bonusAllowed = r.kind === 'anelli' ? base > 0 : base >= SARACINO_REST_POINTS;
  const time = roundTenth(r.time);
  const timeAdj = timeAdjustment(time, std, bonusAllowed);
  const flagPen = r.flags * FLAG_PENALTY;
  return { base, time, timeAdj, flagPen, total: base + timeAdj - flagPen, dq: false };
}
