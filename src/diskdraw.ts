// Disegno 2D del disco del Saracino (uguale alla texture 3D): mezzelune dal bordo esterno a destra.
import { DISK_RADIUS_CM, SARACINO_BANDS, TIP_RADIUS_CM } from './rules';

export interface DiskHit {
  x: number; // cm, positivo verso il bordo esterno (mezzaluna da 60)
  y: number; // cm, positivo verso il basso
  color: string;
  ring?: string;
}

export function drawSaracinoDisk(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, hits: DiskHit[], labels = true): void {
  const px = r / DISK_RADIUS_CM;
  g.save();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.clip();
  // la mezzaluna da 60 in rosso tenue, per leggerla meglio
  g.fillStyle = 'rgba(200,20,31,0.12)';
  g.beginPath();
  g.arc(cx + r, cy, SARACINO_BANDS[0].radiusCm * px, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#3a3a3a';
  g.lineWidth = Math.max(1, r / 60);
  for (const b of SARACINO_BANDS) {
    g.beginPath();
    g.arc(cx + r, cy, b.radiusCm * px, 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();
  g.strokeStyle = '#8a8a8a';
  g.lineWidth = Math.max(1.5, r / 40);
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.stroke();
  if (labels) {
    g.fillStyle = 'rgba(70,70,70,0.75)';
    g.font = `bold ${Math.round(r / 7)}px sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const lab = (s: string, cm: number) => g.fillText(s, cx + r - cm * px, cy);
    lab('60', 2);
    lab('20', 6);
    lab('10', 10);
    lab('2', 21);
  }
  for (const h of hits) {
    const x = cx + h.x * px;
    const y = cy + h.y * px;
    const s = Math.max(3, TIP_RADIUS_CM * px); // il segno alla misura vera della punta: quello che si vede è quello che conta
    g.fillStyle = h.color;
    g.strokeStyle = h.ring ?? '#ffffff';
    g.lineWidth = Math.max(1.5, s / 3);
    g.beginPath();
    g.arc(x, y, s, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  g.restore();
}
