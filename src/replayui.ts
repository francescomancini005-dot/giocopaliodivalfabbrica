// Grafica comune dei replay, in stile console nero e oro: bande cinema, targhetta REPLAY,
// titolo del momento, inquadratura, barra di avanzamento e invito a saltare.
import { hint } from './gamepad';
import { input } from './input';
import { COL, H, SANS, W, fascia, text } from './ui';

export interface ReplayCard {
  /** Il momento rivisto ("Anello da 6 cm", "Il colpo al Saracino"…). */
  title: string;
  /** Da dove lo si guarda ("dalla tribuna"…). */
  view?: string;
  /** In basso al centro (es. il distacco del fotofinish). */
  footer?: string;
  /** 1 di 3… (più momenti nello stesso replay). */
  index?: number;
  count?: number;
  /** 0…1 avanzamento del replay. */
  progress: number;
  slow: boolean;
  /** Secondi dall'inizio (animazioni). */
  t: number;
}

const BAND = 46;

export function drawReplayCard(g: CanvasRenderingContext2D, c: ReplayCard): void {
  // le bande scendono dentro all'inizio
  const k = Math.min(1, c.t / 0.35);
  const band = BAND * (1 - Math.pow(1 - k, 3));
  g.fillStyle = '#000';
  fascia(g, 0, band);
  fascia(g, H - band, BAND + 40);
  if (k < 1) return;

  // targhetta REPLAY: vetro scuro con filo oro e punto rosso che pulsa
  const x = 18;
  const y = 10;
  g.save();
  g.font = `800 15px ${SANS}`;
  const tw = g.measureText('REPLAY').width + 34;
  g.beginPath();
  g.roundRect(x, y, tw, 26, 13);
  g.fillStyle = 'rgba(14,13,12,0.92)';
  g.fill();
  g.lineWidth = 1;
  g.strokeStyle = 'rgba(226,184,74,0.85)';
  g.stroke();
  g.fillStyle = `rgba(229,57,53,${0.55 + 0.45 * Math.max(0, Math.sin(c.t * 5))})`;
  g.beginPath();
  g.arc(x + 14, y + 13, 4.5, 0, Math.PI * 2);
  g.fill();
  g.restore();
  text(g, 'REPLAY', x + 23, y + 14, 14, { color: COL.gold, baseline: 'middle', font: SANS, weight: '800', spacing: 2 });

  // titolo e inquadratura
  const tx = x + tw + 14;
  text(g, c.title.toUpperCase(), tx, y + 14, 17, { color: COL.parchment, baseline: 'middle', font: SANS, weight: '700', spacing: 1 });
  if (c.view) {
    g.save();
    g.font = `700 ${Math.round(17 * 1.12)}px ${SANS}`;
    (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '1px';
    const w = g.measureText(c.title.toUpperCase()).width;
    g.restore();
    text(g, `·  ${c.view}`, tx + w + 10, y + 14, 15, { color: COL.dim, baseline: 'middle', font: SANS, weight: '500' });
  }
  if (c.count && c.count > 1 && c.index !== undefined) {
    text(g, `${c.index + 1} / ${c.count}`, W - 18, y + 14, 15, { color: COL.gold, align: 'right', baseline: 'middle', font: SANS, weight: '700' });
  }

  // barra di avanzamento sottile sul bordo della banda in alto
  g.fillStyle = 'rgba(226,184,74,0.18)';
  g.fillRect(0, BAND - 2, W, 2);
  g.fillStyle = COL.gold;
  g.fillRect(0, BAND - 2, W * Math.max(0, Math.min(1, c.progress)), 2);

  // in basso: rallentatore, scritta del momento, saltare
  const by = H - BAND / 2;
  if (c.slow) text(g, 'RALLENTATORE', 18, by, 14, { color: COL.gold, baseline: 'middle', font: SANS, weight: '800', spacing: 2.5 });
  if (c.footer) text(g, c.footer, W / 2, by, 18, { color: COL.parchment, align: 'center', baseline: 'middle', font: SANS, weight: '700' });
  text(g, input.touchUI ? 'Tocca per saltare' : hint('Clic o SPAZIO per saltare', '✕ per saltare'), W - 18, by, 14, {
    color: COL.dim, align: 'right', baseline: 'middle', font: SANS, weight: '600',
  });
}
