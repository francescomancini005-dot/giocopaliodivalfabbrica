import { randomSkill } from './ai';
import { randomConditions, type Conditions } from './conditions';
import { randomizeComputerHorses } from './horses';
import { RIONE_IDS } from './rioni';
import { scoreRun, type RioneId, type RunResult } from './rules';

export type ProvaKind = 'anelli' | 'saracino';

export const PROVE: { kind: ProvaKind; label: string; short: string }[] = [
  { kind: 'anelli', label: '1° giro · Corsa degli Anelli', short: 'Anelli 1' },
  { kind: 'saracino', label: '1° giro · Corsa del Saracino', short: 'Saracino 1' },
  { kind: 'anelli', label: '2° giro · Corsa degli Anelli', short: 'Anelli 2' },
  { kind: 'saracino', label: '2° giro · Corsa del Saracino', short: 'Saracino 2' },
];

export interface Tournament {
  /** Il rione del giocatore 1 (= players[0]). */
  player: RioneId;
  /** I rioni guidati da persone: uno, oppure due nel gioco in 2. */
  players: RioneId[];
  prova: number; // indice in PROVE
  order: RioneId[]; // ordine di giostra della prova corrente
  turn: number; // chi corre ora (indice in order)
  results: Record<RioneId, (RunResult | null)[]>;
  skill: Record<RioneId, number>;
  cond: Conditions; // vento e sabbia della giornata
}

export function shuffle<T>(a: T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

export function newTournament(player: RioneId, player2: RioneId | null = null): Tournament {
  const results = {} as Record<RioneId, (RunResult | null)[]>;
  const skill = {} as Record<RioneId, number>;
  for (const id of RIONE_IDS) {
    results[id] = PROVE.map(() => null);
    skill[id] = randomSkill();
  }
  const players = player2 && player2 !== player ? [player, player2] : [player];
  randomizeComputerHorses(players);
  return { player, players, prova: 0, order: shuffle(RIONE_IDS), turn: 0, results, skill, cond: randomConditions() };
}

/** Il rione è guidato da una persona? */
export function isHuman(t: Tournament | null | undefined, id: RioneId): boolean {
  return !!t && t.players.includes(id);
}

/** Etichetta dopo il nome del rione: "(tu)" da soli, "(G1)"/"(G2)" in due. */
export function playerTag(t: Tournament | null | undefined, id: RioneId): string {
  if (!t || !t.players.includes(id)) return '';
  return t.players.length > 1 ? ` (G${t.players.indexOf(id) + 1})` : ' (tu)';
}

export function totalOf(t: Tournament, id: RioneId): number {
  return t.results[id].reduce((sum, r) => sum + (r ? scoreRun(r).total : 0), 0);
}

/** Classifica: a parità (non succede mai al Palio) decide il miglior Saracino. */
export function standings(t: Tournament): { id: RioneId; total: number }[] {
  const sarBest = (id: RioneId) =>
    Math.max(0, ...t.results[id].map((r) => (r && r.kind === 'saracino' ? r.points : 0)));
  return RIONE_IDS.map((id) => ({ id, total: totalOf(t, id) })).sort(
    (a, b) => b.total - a.total || sarBest(b.id) - sarBest(a.id),
  );
}

// Albo d'oro personale salvato sul telefono
const ALBO_KEY = 'palio-valfabbrica-albo';

export function loadAlbo(): Record<RioneId, number> {
  try {
    const raw = localStorage.getItem(ALBO_KEY);
    if (raw) return { pedicino: 0, badia: 0, osteria: 0, ...JSON.parse(raw) };
  } catch {
    /* storage non disponibile */
  }
  return { pedicino: 0, badia: 0, osteria: 0 };
}

export function addToAlbo(id: RioneId): void {
  const albo = loadAlbo();
  albo[id]++;
  try {
    localStorage.setItem(ALBO_KEY, JSON.stringify(albo));
  } catch {
    /* storage non disponibile */
  }
}
