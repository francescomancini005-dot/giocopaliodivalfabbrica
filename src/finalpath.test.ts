import { describe, expect, it } from 'vitest';
import { DIAG, FINAL_PATH, RAIL_GAP, finalPoint } from './finalpath';

describe('percorso dello Scontro Diretto', () => {
  it('arriva al bersaglio con il bersaglio sulla destra', () => {
    const p = finalPoint(FINAL_PATH.targetD, 0, false);
    // direzione di marcia lungo la diagonale (verso il basso a destra)
    expect(Math.cos(p.h - DIAG)).toBeGreaterThan(0.99);
    // destra del cavaliere = (−sin h, cos h): il centro (bersaglio) deve stare da quella parte, a RAIL_GAP
    const toCenter = { x: -p.x, z: -p.z };
    const right = -Math.sin(p.h) * toCenter.x + Math.cos(p.h) * toCenter.z;
    expect(right).toBeCloseTo(RAIL_GAP, 1);
  });

  it('il giro è in senso orario e la traiettoria non incrocia quella del rivale', () => {
    const pts = FINAL_PATH.pts;
    expect(pts[pts.length - 1].h - pts[0].h).toBeGreaterThan(Math.PI); // sempre curve a destra (orario)
    // distanza minima tra i due percorsi (il rivale è lo stesso ruotato di 180°)
    let min = Infinity;
    for (let i = 0; i < pts.length; i += 8) {
      for (let j = 0; j < pts.length; j += 8) {
        min = Math.min(min, Math.hypot(pts[i].x + pts[j].x, pts[i].z + pts[j].z));
      }
    }
    expect(min).toBeGreaterThan(2.5);
  });
});

import { finalProject } from './finalpath';
describe('proiezione sul percorso dello Scontro', () => {
  it('ritrova distanza e spostamento laterale', () => {
    for (let d = 2; d < FINAL_PATH.targetD + 10; d += 3.3) {
      for (const off of [-1.5, 0, 1.2]) {
        const p = finalPoint(d, off, false);
        const q = finalProject(p.x, p.z, d + 2);
        expect(Math.abs(q.d - d)).toBeLessThan(0.3);
        expect(q.off).toBeCloseTo(off, 1);
      }
    }
  });
});
