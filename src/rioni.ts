import type { RioneId } from './rules';

export type Emblem = 'torre' | 'lupo' | 'aquila';

export interface Rione {
  id: RioneId;
  name: string;
  primary: string; // colore dello scudo e della casacca
  secondary: string; // colore dello stemma e dei bordi
  emblem: Emblem;
  zone: string;
}

export const RIONI: Record<RioneId, Rione> = {
  pedicino: { id: 'pedicino', name: 'Pedicino', primary: '#c8141f', secondary: '#ffffff', emblem: 'torre', zone: 'Zona del Castello' },
  badia: { id: 'badia', name: 'Badia', primary: '#f2c40c', secondary: '#141414', emblem: 'lupo', zone: "Zona dell'Abbazia" },
  osteria: { id: 'osteria', name: 'Osteria', primary: '#161616', secondary: '#d0141f', emblem: 'aquila', zone: 'Zona Rurale' },
};

export const RIONE_IDS: RioneId[] = ['pedicino', 'badia', 'osteria'];
