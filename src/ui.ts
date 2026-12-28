// Disegno condiviso: testi, pulsanti, pannelli, stemmi, cavalli.
// Stile "nobile": pannelli scuri laccati con doppio filo d'oro, titoli in Cinzel (lapidario),
// numeri e scritte di gara in Barlow Condensed.
import { assets } from './assets';
import { input } from './input';
import type { Emblem, Rione } from './rioni';

export const W = 960;
export const H = 540;

/**
 * Lo schermo in coordinate di gioco. Il campo 960×540 sta sempre al centro; su telefoni più lunghi (o tablet più alti)
 * si vede anche ciò che sta fuori. "sicura" esclude tacca e angoli: lì si ancorano pulsanti e scritte.
 */
export const schermo = {
  intero: { x0: 0, y0: 0, x1: W, y1: H },
  sicura: { x0: 0, y0: 0, x1: W, y1: H },
};

/** Riempie tutto lo schermo, anche fuori dal campo 960×540, con il colore (o il gradiente) attuale. */
export function pieno(g: CanvasRenderingContext2D): void {
  const { x0, y0, x1, y1 } = schermo.intero;
  g.fillRect(x0 - 1, y0 - 1, x1 - x0 + 2, y1 - y0 + 2);
}

/** Una striscia orizzontale da bordo a bordo dello schermo (barre in alto, fasce). */
export function fascia(g: CanvasRenderingContext2D, y: number, h: number): void {
  const { x0, y0, x1 } = schermo.intero;
  const top = y <= 0 ? y0 - 1 : y; // attaccata in cima: arriva fino al bordo vero
  g.fillRect(x0 - 1, top, x1 - x0 + 2, y + h - top);
}

/** Da coordinate della telecamera (-1…1, dopo project()) a coordinate di gioco, sullo schermo intero. */
export function daTelecamera(p: { x: number; y: number }): { x: number; y: number } {
  const { x0, y0, x1, y1 } = schermo.intero;
  return { x: x0 + ((p.x + 1) / 2) * (x1 - x0), y: y0 + ((1 - p.y) / 2) * (y1 - y0) };
}
export const SERIF = '"Cinzel", "Palatino Linotype", Palatino, Georgia, serif';
export const SANS = '"Barlow Condensed", "Arial Narrow", system-ui, "Segoe UI", Roboto, sans-serif';

/** Colori del gioco: testi chiari su pannelli scuri, oro per titoli e dettagli. */
export const COL = {
  ink: '#f1e6cf', // testo normale (chiaro, sui pannelli scuri)
  parchment: '#f4e9d2',
  parchmentDark: '#e3cfa6',
  gold: '#e2b84a',
  goldDark: '#c29a45', // testo secondario
  good: '#6fdc84',
  bad: '#ff7676',
  panel: '#16100b',
  dim: 'rgba(241,230,207,0.6)',
};

export interface Button {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  primary?: boolean;
  onClick: () => void;
}

export function hitButton(b: Button, x: number, y: number): boolean {
  return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
}

/** Coordinate finte di Spazio/Invio (e ✕ senza pulsante scelto): lontanissime, perché sui telefoni lunghi i tocchi veri
 * ai bordi hanno x negativa. */
export const TASTO = -1e6;
export const daTastiera = (x: number): boolean => x <= TASTO / 2;

/** Gestisce un tocco sui pulsanti; con tastiera (TASTO) preme il pulsante principale. */
export function pressButtons(buttons: Button[], x: number, y: number): boolean {
  const b = daTastiera(x) ? buttons.find((b) => b.primary) ?? buttons[0] : buttons.find((b) => hitButton(b, x, y));
  if (b) {
    b.onClick();
    return true;
  }
  return false;
}

/** Pulsanti disegnati in questo fotogramma e quello scelto con il controller (croce direzionale). */
export const uiFocus = { drawn: [] as Button[], focused: null as Button | null };

/** Pulsante: oro pieno (principale) o scuro con filo d'oro; si illumina sotto il mouse. */
export function drawButton(g: CanvasRenderingContext2D, b: Button): void {
  uiFocus.drawn.push(b);
  const padFocus = input.padActive && uiFocus.focused === b;
  const hover = padFocus || (!input.touchUI && !input.padActive && hitButton(b, input.mouse.x, input.mouse.y));
  const r = Math.min(8, b.h / 2);
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.55)';
  g.shadowBlur = hover ? 18 : 10;
  g.shadowOffsetY = 4;
  g.beginPath();
  g.roundRect(b.x, b.y, b.w, b.h, r);
  if (b.primary) {
    const gr = g.createLinearGradient(0, b.y, 0, b.y + b.h);
    gr.addColorStop(0, hover ? '#ffe9a3' : '#f6d985');
    gr.addColorStop(0.5, hover ? '#e7bd4f' : '#d9a93a');
    gr.addColorStop(1, '#a5761c');
    g.fillStyle = gr;
  } else {
    const gr = g.createLinearGradient(0, b.y, 0, b.y + b.h);
    gr.addColorStop(0, hover ? 'rgba(70,50,30,0.95)' : 'rgba(40,28,18,0.92)');
    gr.addColorStop(1, hover ? 'rgba(40,28,18,0.95)' : 'rgba(20,14,9,0.92)');
    g.fillStyle = gr;
  }
  g.fill();
  g.shadowColor = 'transparent';
  // riflesso in alto
  g.save();
  g.clip();
  const sh = g.createLinearGradient(0, b.y, 0, b.y + b.h * 0.5);
  sh.addColorStop(0, b.primary ? 'rgba(255,255,255,0.45)' : 'rgba(255,230,170,0.12)');
  sh.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sh;
  g.fillRect(b.x, b.y, b.w, b.h * 0.5);
  g.restore();
  g.lineWidth = b.primary ? 1.5 : hover ? 2 : 1.25;
  g.strokeStyle = b.primary ? '#7a5512' : hover ? '#f0cc6a' : 'rgba(226,184,74,0.75)';
  g.stroke();
  if (padFocus) {
    // cornice del pulsante scelto con il controller
    g.lineWidth = 3;
    g.strokeStyle = '#fff3c4';
    g.beginPath();
    g.roundRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8, r + 3);
    g.stroke();
  }
  const size = Math.min(b.primary ? 22 : 19, b.h * 0.46);
  text(g, b.label.toUpperCase(), b.x + b.w / 2, b.y + b.h / 2 + 1, size, {
    weight: '700', align: 'center', baseline: 'middle', font: SANS, spacing: 2,
    color: b.primary ? '#2a1a08' : hover ? '#ffe9a8' : COL.ink, maxWidth: b.w - 16,
  });
  g.restore();
}

export interface TextOpts {
  color?: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  weight?: string;
  font?: string;
  shadow?: boolean;
  maxWidth?: number;
  spacing?: number; // spaziatura tra le lettere (px)
}

export function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, o: TextOpts = {}): void {
  g.save();
  const font = o.font ?? SERIF;
  // Barlow Condensed è stretto: un filo più grande per la stessa leggibilità; "bold" diventa 700 in entrambi
  const sz = font === SANS ? Math.round(size * 1.12) : size;
  const weight = o.weight === 'bold' ? '700' : o.weight ?? (font === SANS ? '500' : '400');
  g.font = `${weight} ${sz}px ${font}`;
  g.fillStyle = o.color ?? COL.ink;
  g.textAlign = o.align ?? 'left';
  g.textBaseline = o.baseline ?? 'alphabetic';
  if (o.spacing) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${o.spacing}px`;
  if (o.shadow) {
    g.shadowColor = 'rgba(0,0,0,0.85)';
    g.shadowBlur = 8;
    g.shadowOffsetY = 2;
  }
  g.fillText(s, x, y, o.maxWidth);
  g.restore();
}

/** Pannello "laccato": scuro e caldo, doppio filo d'oro, angoli decorati. (Il nome resta "parchment" per compatibilità.) */
export function parchment(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.6)';
  g.shadowBlur = 28;
  g.shadowOffsetY = 10;
  g.beginPath();
  g.roundRect(x, y, w, h, 6);
  const gr = g.createLinearGradient(x, y, x, y + h);
  gr.addColorStop(0, 'rgba(36,25,16,0.94)');
  gr.addColorStop(1, 'rgba(15,10,7,0.95)');
  g.fillStyle = gr;
  g.fill();
  g.shadowColor = 'transparent';
  // luce calda dall'alto
  g.save();
  g.clip();
  const glow = g.createRadialGradient(x + w / 2, y, 10, x + w / 2, y, Math.max(w, h) * 0.8);
  glow.addColorStop(0, 'rgba(226,184,74,0.16)');
  glow.addColorStop(1, 'rgba(226,184,74,0)');
  g.fillStyle = glow;
  g.fillRect(x, y, w, h);
  g.restore();
  // doppio filo d'oro
  g.lineWidth = 1.5;
  g.strokeStyle = 'rgba(226,184,74,0.9)';
  g.stroke();
  g.beginPath();
  g.roundRect(x + 6, y + 6, w - 12, h - 12, 3);
  g.lineWidth = 0.75;
  g.strokeStyle = 'rgba(226,184,74,0.45)';
  g.stroke();
  // angoli: piccoli rombi d'oro
  g.fillStyle = COL.gold;
  for (const [cx, cy] of [[x + 6, y + 6], [x + w - 6, y + 6], [x + 6, y + h - 6], [x + w - 6, y + h - 6]]) {
    g.beginPath();
    g.moveTo(cx, cy - 5);
    g.lineTo(cx + 5, cy);
    g.lineTo(cx, cy + 5);
    g.lineTo(cx - 5, cy);
    g.closePath();
    g.fill();
  }
  g.restore();
}

/** Bandierine abbattute: una piccola bandierina rossa per ognuna e la penalità. */
export function drawFlagCount(g: CanvasRenderingContext2D, n: number, x: number, y: number, label: string): void {
  if (!n) return;
  g.save();
  g.fillStyle = 'rgba(12,8,5,0.7)';
  g.beginPath();
  g.roundRect(x, y - 13, 40 + n * 16 + label.length * 7.5, 26, 7);
  g.fill();
  for (let i = 0; i < n; i++) {
    const fx = x + 10 + i * 16;
    g.strokeStyle = '#e8e1d0';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(fx, y + 8);
    g.lineTo(fx, y - 8);
    g.stroke();
    g.fillStyle = '#e53935';
    g.beginPath();
    g.moveTo(fx, y - 8);
    g.lineTo(fx + 10, y - 4);
    g.lineTo(fx, y);
    g.closePath();
    g.fill();
  }
  text(g, label, x + 14 + n * 16, y + 5, 14, { color: '#ffb3b3', weight: '700', font: SANS });
  g.restore();
}

/** "−10" che sale e sfuma sopra la bandierina abbattuta (sx, sy in coordinate di schermo). */
export function drawPenaltyPopup(g: CanvasRenderingContext2D, sx: number, sy: number, t: number, label = '−10'): void {
  if (t > 1.4) return;
  g.save();
  g.globalAlpha = Math.min(1, (1.4 - t) * 2);
  const s = 1 + Math.max(0, 0.25 - t) * 2;
  g.translate(sx, sy - t * 40);
  g.scale(s, s);
  text(g, label, 0, 0, 26, { color: '#ff4d4d', align: 'center', baseline: 'middle', weight: '700', font: SANS, shadow: true });
  g.restore();
}

/** Bordo dello schermo che pulsa in rosso dalla parte indicata (−1 sinistra, +1 destra): "troppo all'interno". */
export function drawEdgeWarning(g: CanvasRenderingContext2D, side: number, k: number, t: number): void {
  if (k <= 0) return;
  g.save();
  const a = k * (0.35 + 0.25 * Math.sin(t * 10));
  const x0 = side < 0 ? 0 : W;
  const gr = g.createLinearGradient(x0, 0, x0 - side * 140, 0);
  gr.addColorStop(0, `rgba(229,57,53,${a})`);
  gr.addColorStop(1, 'rgba(229,57,53,0)');
  g.fillStyle = gr;
  g.fillRect(side < 0 ? 0 : W - 140, 0, 140, H);
  g.restore();
}

/** Fregio orizzontale d'oro: due linee che sfumano e un rombo al centro (sotto i titoli). */
export function ornament(g: CanvasRenderingContext2D, cx: number, y: number, w: number): void {
  g.save();
  for (const s of [-1, 1]) {
    const gr = g.createLinearGradient(cx, 0, cx + (s * w) / 2, 0);
    gr.addColorStop(0, 'rgba(226,184,74,0.95)');
    gr.addColorStop(1, 'rgba(226,184,74,0)');
    g.strokeStyle = gr;
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(cx + s * 10, y);
    g.lineTo(cx + (s * w) / 2, y);
    g.stroke();
  }
  g.fillStyle = COL.gold;
  g.beginPath();
  g.moveTo(cx, y - 5);
  g.lineTo(cx + 6, y);
  g.lineTo(cx, y + 5);
  g.lineTo(cx - 6, y);
  g.closePath();
  g.fill();
  g.restore();
}

/** Barra in alto durante la corsa: sfumata scura con filo d'oro sotto. */
export function hudBar(g: CanvasRenderingContext2D, h = 46): void {
  g.save();
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, 'rgba(12,8,5,0.92)');
  gr.addColorStop(1, 'rgba(22,15,10,0.78)');
  g.fillStyle = gr;
  fascia(g, 0, h);
  const line = g.createLinearGradient(0, 0, W, 0);
  line.addColorStop(0, 'rgba(226,184,74,0)');
  line.addColorStop(0.5, 'rgba(226,184,74,0.9)');
  line.addColorStop(1, 'rgba(226,184,74,0)');
  g.fillStyle = line;
  g.fillRect(0, h - 1.5, W, 1.5);
  g.restore();
}

export function shieldPath(g: CanvasRenderingContext2D, cx: number, cy: number, w: number): void {
  const h = w * 1.18;
  const x = cx - w / 2;
  const y = cy - h / 2;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + w, y);
  g.lineTo(x + w, y + h * 0.52);
  g.quadraticCurveTo(x + w, y + h * 0.86, cx, y + h);
  g.quadraticCurveTo(x, y + h * 0.86, x, y + h * 0.52);
  g.closePath();
}

/** Scudo del rione: campo nel colore principale e stemma (torre, lupo, aquila) nel secondario. */
export function drawShield(g: CanvasRenderingContext2D, cx: number, cy: number, w: number, r: Rione): void {
  const img = assets.stemmi[r.id];
  if (img) {
    // stemma ufficiale del rione
    const h = w * 1.2;
    const iw = Math.min(w, (img.width / img.height) * h);
    const ih = (img.height / img.width) * iw;
    g.drawImage(img, cx - iw / 2, cy - ih / 2, iw, ih);
    return;
  }
  g.save();
  shieldPath(g, cx, cy, w);
  g.fillStyle = r.primary;
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.fillRect(cx - w / 2, cy - w, w / 2, w * 2);
  g.restore();
  drawEmblem(g, r.emblem, cx, cy - w * 0.04, w * 0.62, r.secondary, r.id === 'pedicino' ? '#7a0a10' : r.primary);
  shieldPath(g, cx, cy, w);
  g.lineWidth = Math.max(1.5, w * 0.06);
  g.strokeStyle = COL.gold;
  g.stroke();
  g.restore();
}

export function drawEmblem(g: CanvasRenderingContext2D, e: Emblem, cx: number, cy: number, s: number, fill: string, stroke: string): void {
  g.save();
  g.translate(cx, cy);
  g.scale(s, s);
  g.fillStyle = fill;
  g.strokeStyle = stroke;
  g.lineWidth = 0.035;
  g.lineJoin = 'round';
  g.beginPath();
  if (e === 'torre') {
    // Torre merlata con porta
    g.moveTo(-0.3, 0.45);
    g.lineTo(-0.3, -0.28);
    g.lineTo(-0.38, -0.28);
    g.lineTo(-0.38, -0.48);
    for (let i = 0; i < 4; i++) {
      const x0 = -0.38 + i * 0.2;
      g.lineTo(x0 + 0.12, -0.48);
      g.lineTo(x0 + 0.12, -0.4);
      g.lineTo(x0 + 0.2, -0.4);
      g.lineTo(x0 + 0.2, -0.48);
    }
    g.lineTo(0.38, -0.48);
    g.lineTo(0.38, -0.28);
    g.lineTo(0.3, -0.28);
    g.lineTo(0.3, 0.45);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = stroke;
    g.beginPath();
    g.moveTo(-0.1, 0.45);
    g.lineTo(-0.1, 0.22);
    g.arc(0, 0.22, 0.1, Math.PI, 0);
    g.lineTo(0.1, 0.45);
    g.fill();
    g.fillRect(-0.04, -0.15, 0.08, 0.14);
  } else if (e === 'lupo') {
    // Testa di lupo di profilo
    const pts = [
      [-0.38, 0.42], [-0.36, -0.05], [-0.28, -0.5], [-0.12, -0.2], [0.0, -0.46], [0.08, -0.14],
      [0.46, 0.04], [0.48, 0.14], [0.2, 0.2], [0.24, 0.3], [0.05, 0.28], [-0.05, 0.46],
    ];
    g.moveTo(pts[0][0], pts[0][1]);
    for (const [x, y] of pts.slice(1)) g.lineTo(x, y);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = stroke;
    g.beginPath();
    g.arc(0.08, -0.04, 0.045, 0, Math.PI * 2);
    g.fill();
  } else {
    // Aquila ad ali spiegate
    g.moveTo(0, -0.44);
    g.lineTo(0.08, -0.36);
    g.lineTo(0.06, -0.24);
    g.lineTo(0.48, -0.36);
    g.lineTo(0.42, -0.24);
    g.lineTo(0.5, -0.2);
    g.lineTo(0.38, -0.08);
    g.lineTo(0.44, -0.02);
    g.lineTo(0.12, 0.06);
    g.lineTo(0.18, 0.4);
    g.lineTo(0.06, 0.32);
    g.lineTo(0, 0.46);
    g.lineTo(-0.06, 0.32);
    g.lineTo(-0.18, 0.4);
    g.lineTo(-0.12, 0.06);
    g.lineTo(-0.44, -0.02);
    g.lineTo(-0.38, -0.08);
    g.lineTo(-0.5, -0.2);
    g.lineTo(-0.42, -0.24);
    g.lineTo(-0.48, -0.36);
    g.lineTo(-0.06, -0.24);
    g.lineTo(-0.1, -0.34);
    g.closePath();
    g.fill();
    g.stroke();
  }
  g.restore();
}

/**
 * Cavallo con cavaliere visto dall'alto. heading = direzione di marcia (radianti),
 * m = pixel per metro, lance = lato della lancia.
 */
export function drawHorse(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  heading: number,
  phase: number,
  r: Rione,
  m: number,
  lance: 'right' | 'left' | 'front' | 'none',
): void {
  g.save();
  g.translate(x, y);
  g.rotate(heading);
  const ell = (ex: number, ey: number, rx: number, ry: number) => {
    g.beginPath();
    g.ellipse(ex * m, ey * m, rx * m, ry * m, 0, 0, Math.PI * 2);
  };
  // ombra
  g.fillStyle = 'rgba(0,0,0,0.2)';
  ell(0.2, 0.3, 1.6, 0.6);
  g.fill();
  // zampe
  const sw = Math.sin(phase) * 0.45;
  g.strokeStyle = '#3a2414';
  g.lineCap = 'round';
  g.lineWidth = 0.15 * m;
  const leg = (x0: number, y0: number, dx: number, y1: number) => {
    g.beginPath();
    g.moveTo(x0 * m, y0 * m);
    g.lineTo((x0 + dx) * m, y1 * m);
    g.stroke();
  };
  leg(0.75, -0.28, sw, -0.4);
  leg(0.75, 0.28, -sw, 0.4);
  leg(-0.75, -0.28, -sw, -0.4);
  leg(-0.75, 0.28, sw, 0.4);
  // coda
  g.strokeStyle = '#24140a';
  g.lineWidth = 0.14 * m;
  g.beginPath();
  g.moveTo(-1.05 * m, 0);
  g.quadraticCurveTo(-1.4 * m, Math.sin(phase * 0.5) * 0.2 * m, -1.7 * m, Math.sin(phase * 0.5 + 1) * 0.15 * m);
  g.stroke();
  // corpo, collo e testa
  g.fillStyle = '#7b4a25';
  ell(0, 0, 1.15, 0.42);
  g.fill();
  g.fillStyle = '#6a3d1d';
  ell(1.25, 0, 0.55, 0.21);
  g.fill();
  ell(1.72, 0, 0.32, 0.17);
  g.fill();
  // gualdrappa del rione
  g.beginPath();
  g.roundRect(-0.75 * m, -0.48 * m, 1.25 * m, 0.96 * m, 0.22 * m);
  g.fillStyle = r.primary;
  g.fill();
  g.lineWidth = 0.09 * m;
  g.strokeStyle = r.secondary;
  g.stroke();
  // lancia
  if (lance !== 'none') {
    const side = lance === 'right' ? 1 : lance === 'left' ? -1 : 0;
    g.strokeStyle = '#9b7a4c';
    g.lineWidth = 0.1 * m;
    g.beginPath();
    g.moveTo(-0.3 * m, 0.25 * side * m);
    g.lineTo(3.0 * m, 0.55 * side * m);
    g.stroke();
    g.strokeStyle = '#d8d8d8';
    g.beginPath();
    g.moveTo(3.0 * m, 0.55 * side * m);
    g.lineTo(3.35 * m, 0.6 * side * m);
    g.stroke();
  }
  // cavaliere: spalle e casco
  g.fillStyle = r.primary;
  ell(-0.05, 0, 0.24, 0.4);
  g.fill();
  g.lineWidth = 0.07 * m;
  g.strokeStyle = r.secondary;
  g.stroke();
  g.fillStyle = r.secondary;
  ell(0.06, 0, 0.18, 0.18);
  g.fill();
  g.strokeStyle = '#222';
  g.lineWidth = 0.05 * m;
  g.stroke();
  g.restore();
}

/** Generatore pseudo-casuale con seme (per folla e decorazioni sempre uguali). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Folla stilizzata in un rettangolo, con i colori del rione. */
export function drawCrowd(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, colors: string[], seed: number): void {
  const rnd = seeded(seed);
  const skins = ['#f1c9a5', '#e0ac85', '#c98e66', '#f6d7b8'];
  for (let row = 0; row < Math.floor(h / 9); row++) {
    for (let px = x + (row % 2) * 4; px < x + w - 3; px += 7.5) {
      const cy = y + row * 9 + 5 + rnd() * 2;
      const cx = px + rnd() * 2.5;
      g.fillStyle = colors[Math.floor(rnd() * colors.length)];
      g.beginPath();
      g.ellipse(cx, cy + 2, 3.3, 2.6, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = skins[Math.floor(rnd() * skins.length)];
      g.beginPath();
      g.arc(cx, cy - 1, 1.7, 0, Math.PI * 2);
      g.fill();
    }
  }
}

/** Rende una funzione di disegno statica su un canvas fuori schermo, rigenerato solo se cambia la risoluzione. */
const caches = new Map<string, { rs: number; canvas: HTMLCanvasElement }>();
export function cached(key: string, rs: number, draw: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const hit = caches.get(key);
  if (hit && hit.rs === rs) return hit.canvas;
  const c = document.createElement('canvas');
  c.width = Math.round(W * rs);
  c.height = Math.round(H * rs);
  const g = c.getContext('2d')!;
  g.scale(rs, rs);
  draw(g);
  caches.set(key, { rs, canvas: c });
  return c;
}
