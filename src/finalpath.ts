// Percorso dello Scontro Diretto (metri, piano x–z del campo visto dall'alto: x verso destra, z verso il basso).
// Gli stalli sono in diagonale vicino al centro. Il cavallo sgabbia verso l'esterno (l'angolo del campo),
// entra nella pista normale e ne percorre la curva in senso orario, poi lascia la pista e torna al centro
// lungo la diagonale a 45°: il bersaglio gli si trova sulla DESTRA (si colpisce a destra, senza incrociare).
// I due cavalieri passano ai due lati opposti della staccionata centrale e non si incrociano mai.
// Il giocatore usa la metà sinistra del campo, l'avversario lo stesso percorso ruotato di 180°.
import { R, S } from './track';

export interface PathPt {
  x: number;
  z: number;
  h: number; // direzione di marcia (radianti, 0 = +x, π/2 = +z)
  turn: boolean;
  r: number; // raggio della curva (0 sul dritto)
}

export const STEP = 0.25;
export const LANE_HALF = 2.6; // mezza larghezza della corsia
export const RAIL_GAP = 1.8; // distanza della corsia dalla staccionata centrale
export const DIAG = Math.PI / 4; // direzione della diagonale d'incrocio
export const RAIL_HALF = 13; // mezza lunghezza della staccionata centrale (lungo la diagonale)
export const EXIT_TURN_R = 12; // raggio della curva con cui si lascia la pista verso il centro

const START = { x: -3, z: 8 }; // gabbia del giocatore (in basso a sinistra del centro)

/** Costruisce il percorso; beta = quanto prima della fine della curva si lascia la pista. */
function build(beta: number): { pts: PathPt[]; targetD: number; miss: number } {
  const pts: PathPt[] = [];
  let x = START.x;
  let z = START.z;
  let h = Math.PI - DIAG; // stallo girato verso l'angolo in basso a sinistra
  const line = (len: number) => {
    for (let d = 0; d < len; d += STEP) {
      pts.push({ x, z, h, turn: false, r: 0 });
      x += Math.cos(h) * STEP;
      z += Math.sin(h) * STEP;
    }
  };
  /** Curva a destra (in senso orario visto dall'alto): la direzione aumenta. */
  const arcRight = (r: number, ang: number) => {
    const cx = x - Math.sin(h) * r;
    const cz = z + Math.cos(h) * r;
    const h0 = h;
    for (let d = 0; d < r * ang; d += STEP) {
      const hh = h0 + d / r;
      pts.push({ x: cx + Math.sin(hh) * r, z: cz - Math.cos(hh) * r, h: hh, turn: true, r });
    }
    h = h0 + ang;
    x = cx + Math.sin(h) * r;
    z = cz - Math.cos(h) * r;
  };
  // 1) uscita dritta verso l'angolo + raccordo di 45° che porta esattamente all'inizio della curva della pista
  const k = Math.SQRT1_2;
  const a = (START.x + S / 2) / k; // = lunghezza uscita + raggio raccordo
  const r1 = (START.z + k * a - R) / (2 * k - 1);
  line(a - r1);
  arcRight(r1, DIAG);
  // 2) la curva vera della pista (centro della curva sinistra, raggio della corsia)
  arcRight(R, Math.PI - beta);
  // 3) si lascia la pista e si gira verso il centro, fino alla diagonale
  arcRight(EXIT_TURN_R, beta + DIAG);
  // corsia d'arrivo a sinistra della staccionata (vista da chi arriva): staccionata e bersaglio a destra
  const px = Math.sin(DIAG) * RAIL_GAP;
  const pz = -Math.cos(DIAG) * RAIL_GAP;
  const miss = z - x - (pz - px); // distanza (con segno) dalla diagonale d'incrocio
  const toTarget = (px - x) * Math.cos(h) + (pz - z) * Math.sin(h);
  const targetD = pts.length * STEP + toTarget;
  line(toTarget + 16);
  return { pts, targetD, miss };
}

/** Trova di quanto anticipare l'uscita dalla curva perché il cavallo arrivi giusto sulla diagonale. */
function solve(): { pts: PathPt[]; targetD: number } {
  // beta può essere negativo: si resta sulla curva della pista un po' oltre il mezzo giro
  let lo = -0.8;
  let hi = Math.PI / 2;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (build(mid).miss < 0) lo = mid;
    else hi = mid;
  }
  const { pts, targetD } = build((lo + hi) / 2);
  return { pts, targetD };
}

export const FINAL_PATH = solve();
export const FINAL_LEN = FINAL_PATH.pts.length * STEP;

/** Punto del percorso a distanza d, spostato lateralmente di `off` (positivo = destra). mirror = avversario. */
export function finalPoint(d: number, off: number, mirror: boolean): PathPt {
  const i = Math.max(0, Math.min(FINAL_PATH.pts.length - 1, Math.floor(d / STEP)));
  const p = FINAL_PATH.pts[i];
  const x = p.x - Math.sin(p.h) * off;
  const z = p.z + Math.cos(p.h) * off;
  return mirror ? { x: -x, z: -z, h: p.h + Math.PI, turn: p.turn, r: p.r } : { x, z, h: p.h, turn: p.turn, r: p.r };
}

/**
 * Inverso di finalPoint per il giocatore: da una posizione libera trova il punto del percorso più vicino,
 * cercando solo vicino a `hintD` (così non si "salta" su un altro tratto dell'otto).
 * off = spostamento laterale (positivo = a destra di chi corre).
 */
export function finalProject(x: number, z: number, hintD: number, window = 14): { d: number; off: number; h: number; turn: boolean; r: number } {
  const pts = FINAL_PATH.pts;
  const i0 = Math.max(0, Math.floor((hintD - window) / STEP));
  const i1 = Math.min(pts.length - 1, Math.ceil((hintD + window) / STEP));
  let best = i0;
  let bestD = Infinity;
  for (let i = i0; i <= i1; i++) {
    const dd = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2;
    if (dd < bestD) {
      bestD = dd;
      best = i;
    }
  }
  const p = pts[best];
  const fx = Math.cos(p.h);
  const fz = Math.sin(p.h);
  const along = (x - p.x) * fx + (z - p.z) * fz;
  const off = (x - p.x) * -fz + (z - p.z) * fx;
  return { d: Math.max(0, best * STEP + along), off, h: p.h, turn: p.turn, r: p.r };
}
