import { describe, expect, it } from 'vitest';
import { L, trackPoint, trackProject } from './track';

describe('proiezione sulla pista', () => {
  it('trackProject è l\'inverso di trackPoint in ogni punto del giro', () => {
    for (let s = 0.5; s < L; s += 3.7) {
      for (const off of [-6, -2, 0, 3]) {
        const p = trackPoint(s, off);
        const q = trackProject(p.x, p.y);
        const ds = Math.min(Math.abs(q.s - s), L - Math.abs(q.s - s));
        expect(ds).toBeLessThan(0.01);
        expect(q.offset).toBeCloseTo(off, 3);
        expect(Math.cos(q.heading - p.heading)).toBeGreaterThan(0.999);
      }
    }
  });
});
