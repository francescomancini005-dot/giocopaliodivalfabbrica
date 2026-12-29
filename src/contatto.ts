// Mira "a contatto", uguale in tutte le prove: non si sceglie quando colpire. La punta della lancia arriva al bersaglio
// in un momento solo, quello del contatto: fino ad allora si muove la punta e si trattiene il respiro, e lì il tempo scade.
// Chi preme l'AFFONDO nell'ultimo attimo prima del contatto irrigidisce il braccio e la punta trema molto meno;
// chi lo preme troppo presto stende il braccio in anticipo e trema un po' di più.
import { diff } from './difficulty';
import { COL, SANS, text } from './ui';

/** Metri fra il cavaliere e la punta della lancia: il contatto avviene quando il cavaliere è a questa distanza dal bersaglio. */
export const PUNTA = 1.8;
/** Secondi (veri) prima del contatto in cui l'affondo vale (moltiplicati per la difficoltà e per il bersaglio). */
export const FINESTRA_AFFONDO = 0.45;
/** Prima di così il tasto è ignorato: non si "spreca" l'affondo premendo per sbaglio appena inizia la mira. */
export const AFFONDO_IGNORATO = 2.2;

export type StatoAffondo = 'niente' | 'buono' | 'presto';

export class Affondo {
  stato: StatoAffondo = 'niente';
  /** Secondi (veri) da quando è stato premuto: per l'animazione. */
  t = 0;

  /** Finestra in secondi veri, per questa difficoltà (facile più larga, esperto più stretta). */
  static finestra(k = 1): number {
    return FINESTRA_AFFONDO * diff().zone * k;
  }

  /**
   * Il giocatore preme AFFONDO quando mancano "mancano" secondi (veri) al contatto.
   * Restituisce la scritta da mostrare, o null se il tasto non conta (troppo lontano o già usato).
   */
  premi(mancano: number, k = 1): string | null {
    if (this.stato !== 'niente' || mancano > AFFONDO_IGNORATO) return null;
    this.t = 0;
    if (mancano <= Affondo.finestra(k)) {
      this.stato = 'buono';
      return 'AFFONDO!';
    }
    this.stato = 'presto';
    return 'Troppo presto!';
  }

  update(dt: number): void {
    this.t += dt;
  }

  /** Quanto moltiplica il tremolio: il braccio teso al momento giusto è fermo, steso in anticipo si stanca. */
  get tremolio(): number {
    return this.stato === 'buono' ? 0.35 : this.stato === 'presto' ? 1.2 : 1;
  }
}

/** Negli ultimi metri il cavaliere si assesta e il braccio trema meno (rimasto = metri al contatto). */
export function assesta(rimasto: number): number {
  return 0.72 + 0.28 * Math.max(0, Math.min(1, rimasto / 6));
}

/** Secondi veri al contatto, con la velocità del cavallo e il rallentatore attuale. */
export function secondiAlContatto(rimasto: number, v: number, rallentatore: number): number {
  return Math.max(0, rimasto) / Math.max(0.5, Math.abs(v) * Math.max(0.05, rallentatore));
}

/**
 * L'anello del tempo attorno al mirino: si chiude man mano che la punta si avvicina al bersaglio.
 * Diventa oro nella finestra dell'affondo, verde dopo un affondo riuscito, rosso dopo uno anticipato.
 */
export function drawAnelloTempo(g: CanvasRenderingContext2D, x: number, y: number, r: number, resta: number, nellaFinestra: boolean, a: Affondo): void {
  const colore = a.stato === 'buono' ? '#6dff7a' : a.stato === 'presto' ? '#ff6b6b' : nellaFinestra ? COL.gold : 'rgba(255,255,255,0.85)';
  g.save();
  g.lineCap = 'round';
  g.lineWidth = 4;
  g.strokeStyle = 'rgba(10,9,8,0.55)';
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = colore;
  g.lineWidth = nellaFinestra && a.stato === 'niente' ? 5 : 3.5;
  g.beginPath();
  g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, resta)));
  g.stroke();
  g.restore();
}

/** Scritta dell'affondo vicino al mirino (sale e sfuma). */
export function drawScrittaAffondo(g: CanvasRenderingContext2D, x: number, y: number, a: Affondo): void {
  if (a.stato === 'niente' || a.t > 1) return;
  g.save();
  g.globalAlpha = Math.max(0, 1 - a.t);
  text(g, a.stato === 'buono' ? 'AFFONDO!' : 'Troppo presto!', x, y - 40 - a.t * 20, 22, {
    color: a.stato === 'buono' ? '#7dff8a' : '#ff8a8a', align: 'center', baseline: 'middle', weight: '800', shadow: true, font: SANS,
  });
  g.restore();
}
