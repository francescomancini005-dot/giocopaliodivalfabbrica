// Livelli di difficoltà: cambiano il tremolio del mirino, la tolleranza sul bersaglio,
// quanto presto si può colpire e la bravura dei rioni guidati dal computer.
export type Difficulty = 'facile' | 'normale' | 'esperto';

export const DIFFICULTIES: Difficulty[] = ['facile', 'normale', 'esperto'];

export interface DifficultySettings {
  label: string;
  wobble: number; // moltiplica il tremolio del mirino
  tol: number; // cm in più (o in meno) di tolleranza sugli anelli e sul dischetto dello Scontro
  zone: number; // moltiplica il tratto in cui si può colpire
  skill: [number, number]; // bravura dei cavalieri del computer (minima, massima)
}

export const DIFF: Record<Difficulty, DifficultySettings> = {
  facile: { label: 'Facile', wobble: 0.7, tol: 0.5, zone: 1.5, skill: [0.66, 0.84] },
  normale: { label: 'Normale', wobble: 1, tol: 0, zone: 1, skill: [0.72, 0.92] },
  esperto: { label: 'Esperto', wobble: 1.22, tol: -0.15, zone: 0.8, skill: [0.8, 0.95] },
};

const KEY = 'palio-valfabbrica-difficolta';
let current: Difficulty = load();

function load(): Difficulty {
  try {
    const v = localStorage.getItem(KEY) as Difficulty | null;
    if (v && DIFFICULTIES.includes(v)) return v;
  } catch {
    /* storage non disponibile */
  }
  return 'normale';
}

export function getDifficulty(): Difficulty {
  return current;
}

export function diff(): DifficultySettings {
  return DIFF[current];
}

export function setDifficulty(d: Difficulty): void {
  current = d;
  try {
    localStorage.setItem(KEY, d);
  } catch {
    /* storage non disponibile */
  }
}
