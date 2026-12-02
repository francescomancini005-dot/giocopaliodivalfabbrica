// Geometria del campo di giostra (in metri), vista dall'alto.
// Pista ad anello: rettilineo A in basso (verso destra), curva destra, rettilineo B in alto, curva sinistra.

// Campo vero: 100 m × 55 m (staccionata esterna). Larghezza 55 → raggio della staccionata 27,5 m;
// lunghezza 100 → rettilinei da 100 − 55 = 45 m. Un giro di corsia ≈ 238 m: due giri degli Anelli a buon ritmo ≈ 36–37 s.
export const S = 45; // lunghezza dei rettilinei
export const R = 23.5; // raggio della corsia (centro)
export const LANE_IN = R - 3; // riga bianca interna con le bandierine
export const RAIL_OUT = R + 4; // staccionata esterna
export const L = 2 * S + 2 * Math.PI * R; // un giro

export const FIELD = { cx: 480, cy: 305, k: 5 }; // centro a schermo e pixel per metro

export const sx = (x: number) => FIELD.cx + x * FIELD.k;
export const sy = (y: number) => FIELD.cy + y * FIELD.k;

// Punti notevoli (ascissa curvilinea s lungo la corsia)
export const S_LINE = S - 8; // linea del Saracino: partenza e traguardo
export const S_SAR = S - 12; // Saracino, sul lato interno
/**
 * Linea della mossa: nella curva della partenza, davanti al settore del Pedicino. Prima di questa linea
 * il cavallo va solo al passo/trotto; passata, può galoppare. Il tempo parte comunque alla linea del Saracino.
 */
export const S_MOSSA = 2 * S + Math.PI * R * 1.4;
export const S_RINGS = [S + Math.PI * R + S / 2, S - 37, S - 24]; // 7 cm (da solo), 6 e 5 cm (consecutivi dopo la curva)

export interface TrackPoint {
  x: number;
  y: number;
  heading: number;
  curve: boolean;
}

/** Punto della pista a distanza s, spostato di `offset` metri verso l'esterno. */
export function trackPoint(s: number, offset = 0): TrackPoint {
  s = ((s % L) + L) % L;
  const r = R + offset;
  const C = Math.PI * R;
  if (s < S) return { x: -S / 2 + s, y: r, heading: 0, curve: false };
  if (s < S + C) {
    const a = Math.PI / 2 - (s - S) / R;
    return { x: S / 2 + r * Math.cos(a), y: r * Math.sin(a), heading: Math.atan2(-Math.cos(a), Math.sin(a)), curve: true };
  }
  if (s < 2 * S + C) return { x: S / 2 - (s - S - C), y: -r, heading: Math.PI, curve: false };
  const a = -Math.PI / 2 - (s - 2 * S - C) / R;
  return { x: -S / 2 + r * Math.cos(a), y: r * Math.sin(a), heading: Math.atan2(-Math.cos(a), Math.sin(a)), curve: true };
}

/** Metri che mancano alla prossima curva (0 se si è già in curva). */
export function distToCurve(s: number): number {
  s = ((s % L) + L) % L;
  const C = Math.PI * R;
  if (s < S) return S - s;
  if (s >= S + C && s < 2 * S + C) return 2 * S + C - s;
  return 0;
}

export function stadiumPath(g: CanvasRenderingContext2D, r: number): void {
  const k = FIELD.k;
  g.beginPath();
  g.moveTo(sx(-S / 2), sy(r));
  g.lineTo(sx(S / 2), sy(r));
  g.arc(sx(S / 2), sy(0), r * k, Math.PI / 2, -Math.PI / 2, true);
  g.lineTo(sx(-S / 2), sy(-r));
  g.arc(sx(-S / 2), sy(0), r * k, -Math.PI / 2, Math.PI / 2, true);
  g.closePath();
}

export interface Flag {
  s: number;
  x: number;
  y: number;
  knocked: boolean;
}

/** Bandierine sulla riga interna: fitte in curva, più rade sui rettilinei. */
export function makeFlags(): Flag[] {
  const flags: Flag[] = [];
  let s = 0;
  while (s < L) {
    const p = trackPoint(s, LANE_IN - R);
    flags.push({ s, x: p.x, y: p.y, knocked: false });
    s += p.curve ? 4.5 : 9;
  }
  return flags;
}

/**
 * Inverso di trackPoint: da una posizione libera (x, y) nel campo trova il punto della pista più vicino.
 * s = distanza lungo la corsia, offset = quanto si è spostati verso l'esterno (negativo = verso l'interno),
 * heading = direzione della pista lì, curve = se si è in curva.
 */
export function trackProject(x: number, y: number): { s: number; offset: number; heading: number; curve: boolean } {
  const C = Math.PI * R;
  if (x >= -S / 2 && x <= S / 2) {
    if (y >= 0) return { s: x + S / 2, offset: y - R, heading: 0, curve: false };
    return { s: S + C + (S / 2 - x), offset: -y - R, heading: Math.PI, curve: false };
  }
  if (x > S / 2) {
    const a = Math.atan2(y, x - S / 2); // da +π/2 (in basso) a −π/2 (in alto)
    const r = Math.hypot(x - S / 2, y);
    const s = S + (Math.PI / 2 - a) * R;
    return { s, offset: r - R, heading: Math.atan2(-Math.cos(a), Math.sin(a)), curve: true };
  }
  let a = Math.atan2(y, x + S / 2); // metà sinistra: da −π/2 (in alto) giù fino a −3π/2 (in basso)
  if (a > 0) a -= 2 * Math.PI;
  const r = Math.hypot(x + S / 2, y);
  const s = 2 * S + C + (-Math.PI / 2 - a) * R;
  return { s: ((s % L) + L) % L, offset: r - R, heading: Math.atan2(-Math.cos(a), Math.sin(a)), curve: true };
}
