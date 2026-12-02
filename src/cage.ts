// Gabbie dello Scontro Diretto: come ci si entra (camminando, dall'accesso posteriore),
// le pareti che non si attraversano e il cavallo che in gabbia non sta mai fermo.
// Sistema locale di una gabbia: x = verso l'uscita (davanti al cavallo), z = destra del cavallo.
import * as THREE from 'three';
import { finalPoint } from './finalpath';

// misure della gabbia (vedi three/stall.ts): mezza larghezza interna, dietro, davanti
const CW = 0.95;
const CX0 = -1.75;
const CX1 = 1.3;

export interface Pose {
  x: number;
  z: number;
  h: number;
}

/** Posa della gabbia (mirror = quella dell'avversario). */
export function cagePose(mirror: boolean): Pose {
  const p = finalPoint(0, 0, mirror);
  return { x: p.x, z: p.z, h: p.h };
}

function toLocal(c: Pose, x: number, z: number): { lx: number; lz: number } {
  const fx = Math.cos(c.h);
  const fz = Math.sin(c.h);
  const dx = x - c.x;
  const dz = z - c.z;
  return { lx: dx * fx + dz * fz, lz: -dx * fz + dz * fx };
}

function toWorld(c: Pose, lx: number, lz: number): { x: number; z: number } {
  const fx = Math.cos(c.h);
  const fz = Math.sin(c.h);
  return { x: c.x + fx * lx - fz * lz, z: c.z + fz * lx + fx * lz };
}

/**
 * Percorso di ingresso: dal punto in cui si trova il cavallo gira attorno alla gabbia (senza attraversarla),
 * va dietro, si allinea e cammina dentro dall'accesso posteriore fino al suo posto.
 */
export class CagePath {
  private readonly curve: THREE.CatmullRomCurve3;
  readonly length: number;

  constructor(from: Pose, cage: Pose) {
    const { lx, lz } = toLocal(cage, from.x, from.z);
    const s = lz >= 0 ? 1 : -1; // da che lato della gabbia si gira
    const side = Math.max(Math.abs(lz), 2.4);
    const pts: [number, number][] = [[lx, lz]];
    if (lx > -3.2) {
      // davanti o di fianco: prima ci si allarga, poi si va dietro lungo il fianco
      if (Math.abs(lz) < 2.4) pts.push([lx, s * 2.4]);
      pts.push([-3.4, s * Math.min(side, 3.2)]);
      pts.push([-5.2, s * 1.1]);
    } else if (Math.abs(lz) > 1.4) {
      pts.push([Math.min(lx, -5.2), s * 1.1]);
    }
    // allineati dietro l'apertura, poi dritti dentro
    pts.push([-4.3, 0], [-2.6, 0], [0, 0]);
    const v = pts.map(([a, b]) => {
      const w = toWorld(cage, a, b);
      return new THREE.Vector3(w.x, 0, w.z);
    });
    this.curve = new THREE.CatmullRomCurve3(v, false, 'centripetal');
    this.length = this.curve.getLength();
  }

  /** Posa a una frazione u (0…1) del percorso, a velocità costante. */
  at(u: number): Pose {
    const k = Math.min(1, Math.max(0, u));
    const p = this.curve.getPointAt(k);
    const t = this.curve.getTangentAt(Math.min(0.999, k));
    return { x: p.x, z: p.z, h: Math.atan2(t.z, t.x) };
  }
}

/**
 * Le gabbie sono ostacoli: se il cavallo (libero, prima di entrare) finisce dentro il loro ingombro
 * viene spinto fuori dal lato più vicino. Restituisce true se ha urtato.
 */
export function pushOutOfCages(p: { x: number; z: number }): boolean {
  let hit = false;
  for (const mirror of [false, true]) {
    const c = cagePose(mirror);
    const { lx, lz } = toLocal(c, p.x, p.z);
    // ingombro della gabbia più mezzo cavallo (lungo in avanti, stretto di lato)
    const x0 = CX0 - 1.1;
    const x1 = CX1 + 1.1;
    const zw = CW + 0.55;
    if (lx > x0 && lx < x1 && Math.abs(lz) < zw) {
      hit = true;
      // il lato più vicino da cui uscire
      const outs = [
        { d: lx - x0, lx: x0, lz },
        { d: x1 - lx, lx: x1, lz },
        { d: zw - Math.abs(lz), lx, lz: Math.sign(lz || 1) * zw },
      ].sort((a, b) => a.d - b.d);
      const w = toWorld(c, outs[0].lx, outs[0].lz);
      p.x = w.x;
      p.z = w.z;
    }
  }
  return hit;
}

/**
 * Il cavallo in gabbia non sta mai fermo: sposta il peso, fa un passo avanti e indietro, gira la testa.
 * Più è nervoso più si muove. Restituisce lo spostamento rispetto al suo posto e la velocità per le zampe.
 */
export function cageFidget(t: number, nerv: number, seed: number): { lx: number; lz: number; dh: number; v: number; bump: number } {
  const amp = 0.18 + 0.82 * Math.min(1, nerv);
  const sp = 0.7 + nerv * 0.9; // nervoso: movimenti più rapidi
  const a = t * sp;
  const lz = 0.21 * amp * (0.7 * Math.sin(a * 0.9 + seed) + 0.3 * Math.sin(a * 2.3 + seed * 2));
  const lx = 0.28 * amp * (0.6 * Math.sin(a * 0.55 + seed * 3) + 0.4 * Math.sin(a * 1.7 + seed));
  const dh = 0.11 * amp * Math.sin(a * 1.15 + seed * 1.7);
  // velocità degli spostamenti (per muovere le zampe al passo)
  const vz = 0.21 * amp * sp * (0.63 * Math.cos(a * 0.9 + seed) + 0.69 * Math.cos(a * 2.3 + seed * 2));
  const vx = 0.28 * amp * sp * (0.33 * Math.cos(a * 0.55 + seed * 3) + 0.68 * Math.cos(a * 1.7 + seed));
  const v = Math.min(1.4, Math.hypot(vx, vz) * 4 + amp * 0.25);
  // quando è nervoso e arriva al fianco urta la parete
  const bump = nerv > 0.4 && Math.abs(lz) > 0.17 * amp ? (nerv - 0.4) * 0.8 : 0;
  return { lx, lz, dh, v, bump };
}

/** Posa nel mondo del cavallo in gabbia, con il suo movimento. */
export function fidgetPose(cage: Pose, f: { lx: number; lz: number; dh: number }): Pose {
  const w = toWorld(cage, f.lx, f.lz);
  return { x: w.x, z: w.z, h: cage.h + f.dh };
}
