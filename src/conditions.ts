// Condizioni della giornata: estratte a sorte all'inizio di ogni Palio (e di ogni allenamento).
// Vento: sposta la lancia di lato mentre si mira (va compensato). Sabbia pesante (ha piovuto):
// si tiene meno la curva e si va un filo più piano.
export interface Conditions {
  wind: number; // cm/s di spinta laterale sul mirino: 0 = niente vento
  windDir: 1 | -1; // da che parte soffia (rispetto al cavaliere)
  heavy: boolean; // sabbia pesante
}

export const CALM: Conditions = { wind: 0, windDir: 1, heavy: false };

export function randomConditions(): Conditions {
  const r = Math.random();
  const windy = r < 0.35 || r > 0.85;
  return {
    wind: windy ? 1 + Math.round(Math.random() * 2) : 0, // forza 1, 2 o 3
    windDir: Math.random() < 0.5 ? 1 : -1,
    heavy: r > 0.65,
  };
}

/** Effetto sul cavallo: moltiplicatori di velocità e tenuta in curva. */
export function groundFactor(c: Conditions): { vmax: number; grip: number } {
  return c.heavy ? { vmax: 0.97, grip: 0.92 } : { vmax: 1, grip: 1 };
}

export function describeConditions(c: Conditions): string {
  const parts: string[] = [];
  parts.push(c.wind ? `Vento forza ${c.wind}` : 'Niente vento');
  parts.push(c.heavy ? 'sabbia pesante' : 'sabbia asciutta');
  return parts.join(' · ');
}

/** Spostamento del mirino dovuto al vento (cm), che va e viene a raffiche. */
export function windDrift(c: Conditions, t: number, ring: boolean): number {
  if (!c.wind) return 0;
  const gust = 0.65 + 0.35 * Math.sin(t * 0.9) + 0.15 * Math.sin(t * 2.3);
  return c.windDir * c.wind * gust * (ring ? 0.7 : 2.2);
}

/** Bandierina del vento per l'HUD: freccia e forza. */
export function drawWind(g: CanvasRenderingContext2D, c: Conditions, x: number, y: number, font: string): void {
  if (!c.wind && !c.heavy) return;
  g.save();
  g.fillStyle = 'rgba(25,16,8,0.7)';
  g.beginPath();
  g.roundRect(x, y, 140, 26, 8);
  g.fill();
  g.fillStyle = '#fff';
  g.font = `bold 12px ${font}`;
  g.textBaseline = 'middle';
  if (c.wind) {
    g.save();
    g.translate(x + 16, y + 13);
    g.scale(c.windDir, 1);
    g.beginPath();
    g.moveTo(-8, -4);
    g.lineTo(4, -4);
    g.lineTo(4, -8);
    g.lineTo(10, 0);
    g.lineTo(4, 8);
    g.lineTo(4, 4);
    g.lineTo(-8, 4);
    g.closePath();
    g.fill();
    g.restore();
    g.fillText(`Vento ${c.wind}`, x + 30, y + 14);
  }
  if (c.heavy) {
    g.fillStyle = '#ffcf8a';
    g.fillText('Sabbia pesante', x + (c.wind ? 78 : 10), y + 14);
  }
  g.restore();
}
