// Lente di mira: un riquadro rotondo, disegnato direttamente a schermo (quindi sempre nitido, a qualunque
// risoluzione della grafica 3D), con il bersaglio ingrandito e il mirino nel punto in cui arriverebbe la lancia.
import { drawSaracinoDisk } from './diskdraw';
import { DISK_RADIUS_CM } from './rules';

export interface LensTarget {
  kind: 'ring' | 'disk' | 'saracino';
  /** Diametro dell'anello o del dischetto, in cm (non serve per il Saracino). */
  sizeCm: number;
  /** Punta della lancia rispetto al centro del bersaglio, in cm (y verso il basso). */
  tipX: number;
  tipY: number;
  /** Momento di calma della falcata: mirino verde. */
  calm: boolean;
}

/** Disegna la lente con centro (cx, cy) e raggio r (unità dell'interfaccia). */
export function drawAimLens(g: CanvasRenderingContext2D, t: LensTarget, cx: number, cy: number, r: number): void {
  // quanti cm stanno nel raggio della lente
  const viewCm = t.kind === 'saracino' ? DISK_RADIUS_CM + 4 : Math.max(5, t.sizeCm / 2 + 3.5);
  const px = r / viewCm;
  g.save();
  // ombra e fondo
  g.shadowColor = 'rgba(0,0,0,0.5)';
  g.shadowBlur = 10;
  g.fillStyle = '#26303a';
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  g.shadowBlur = 0;
  g.save();
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.clip();
  const bg = g.createRadialGradient(cx, cy - r * 0.3, r * 0.1, cx, cy, r);
  bg.addColorStop(0, '#9fb8cc');
  bg.addColorStop(1, '#4f6272');
  g.fillStyle = bg;
  g.fillRect(cx - r, cy - r, r * 2, r * 2);
  if (t.kind === 'saracino') {
    drawSaracinoDisk(g, cx, cy, DISK_RADIUS_CM * px, [], false);
  } else if (t.kind === 'ring') {
    // anello di metallo: bordo scuro, riflesso chiaro
    const rr = (t.sizeCm / 2) * px;
    g.lineWidth = Math.max(3, 0.7 * px);
    g.strokeStyle = '#59606a';
    g.beginPath();
    g.arc(cx, cy, rr, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = Math.max(1.2, 0.25 * px);
    g.strokeStyle = '#eef2f6';
    g.beginPath();
    g.arc(cx, cy, rr, Math.PI * 1.05, Math.PI * 1.75);
    g.stroke();
    // il filo che lo regge
    g.strokeStyle = 'rgba(40,40,40,0.8)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(cx, cy - rr);
    g.lineTo(cx, cy - r);
    g.stroke();
  } else {
    // dischetto dello Scontro: bianco con il bordo e il centro segnati
    const rr = (t.sizeCm / 2) * px;
    g.fillStyle = '#f7f4ec';
    g.beginPath();
    g.arc(cx, cy, rr, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#3a3a3a';
    g.lineWidth = Math.max(1.5, 0.2 * px);
    g.stroke();
    g.fillStyle = '#c8141f';
    g.beginPath();
    g.arc(cx, cy, Math.max(2, 0.6 * px), 0, Math.PI * 2);
    g.fill();
  }
  // mirino nel punto in cui arriverebbe la lancia
  const x = cx + t.tipX * px;
  const y = cy + t.tipY * px;
  g.strokeStyle = t.calm ? '#6dff7a' : '#ffffff';
  g.lineWidth = t.calm ? 2.5 : 2;
  g.beginPath();
  g.arc(x, y, 7, 0, Math.PI * 2);
  g.moveTo(x - 14, y);
  g.lineTo(x - 4, y);
  g.moveTo(x + 4, y);
  g.lineTo(x + 14, y);
  g.moveTo(x, y - 14);
  g.lineTo(x, y - 4);
  g.moveTo(x, y + 4);
  g.lineTo(x, y + 14);
  g.stroke();
  g.fillStyle = '#ff3b3b';
  g.beginPath();
  g.arc(x, y, 2.5, 0, Math.PI * 2);
  g.fill();
  g.restore();
  // cornice dorata
  g.strokeStyle = 'rgba(226,184,74,0.95)';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = 'rgba(20,12,6,0.85)';
  g.beginPath();
  g.roundRect(cx - 26, cy + r - 9, 52, 18, 6);
  g.fill();
  g.fillStyle = '#e2b84a';
  g.font = 'bold 11px "Barlow Condensed", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('MIRA', cx, cy + r);
  g.restore();
}
