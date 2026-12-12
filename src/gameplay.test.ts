import { describe, expect, it } from 'vitest';
import { AimFeel } from './aimfeel';
import { STABLE, Stamina, accelOf, lapFactor, nervRate } from './horses';
import { Playback } from './replay';

describe('mira', () => {
  it('nel momento di calma della falcata il mirino trema molto meno', () => {
    const f = new AimFeel();
    f.update(0.016, false, 0.5, 0.5);
    const calm = f.mul;
    expect(f.calmNow).toBe(true);
    f.update(0.016, false, 0.0, 0.5);
    expect(f.calmNow).toBe(false);
    expect(calm).toBeLessThan(f.mul * 0.4);
  });

  it('il respiro trattenuto ferma il braccio, poi finisce', () => {
    const f = new AimFeel();
    for (let i = 0; i < 30; i++) f.update(0.016, true, 0, 0.5);
    expect(f.focus).toBeGreaterThan(0.5);
    for (let i = 0; i < 200; i++) f.update(0.016, true, 0, 0.5);
    expect(f.breath).toBe(0);
    expect(f.out).toBe(true);
  });
});

describe('cavalli', () => {
  const all = Object.values(STABLE).flat();

  it('i cavalli sono equilibrati sul giro (entro il 2%)', () => {
    const v = all.map(lapFactor);
    expect(Math.max(...v) - Math.min(...v)).toBeLessThan(0.02);
  });

  it('ogni rione ha un cavallo calmo e uno inquieto', () => {
    for (const [a, b] of Object.values(STABLE)) expect([a.temperament, b.temperament].sort()).toEqual(['calmo', 'inquieto']);
  });

  it('il calmo sgabbia più forte, l\'inquieto allunga di più e si innervosisce prima', () => {
    const [i, c] = STABLE.pedicino; // Saetta inquieto, Brezza calmo
    expect(accelOf(c, 0, 14)).toBeGreaterThan(accelOf(i, 0, 14) * 1.3);
    expect(accelOf(c, 13, 14)).toBe(accelOf(i, 13, 14)); // a velocità piena lo spunto non conta più
    expect(i.vmax * i.sprint).toBeGreaterThan(c.vmax * c.sprint);
    expect(nervRate(i)).toBeGreaterThan(nervRate(c) * 1.5);
    expect(c.calm).toBeLessThan(i.calm);
  });

  it('spronare sempre stanca il cavallo, la crociera lo fa recuperare', () => {
    const s = new Stamina(STABLE.pedicino[0]);
    for (let i = 0; i < 25 * 60; i++) s.update(1 / 60, true);
    expect(s.tired).toBeGreaterThan(0.5);
    for (let i = 0; i < 10 * 60; i++) s.update(1 / 60, false);
    expect(s.tired).toBe(0);
  });
});

describe('replay', () => {
  it('interpola tra i fotogrammi e fa scattare gli eventi una volta', () => {
    const pb = new Playback([
      { dt: 0.1, ev: 0, x: 0 },
      { dt: 0.1, ev: 1, x: 10 },
      { dt: 0.1, ev: 0, x: 20 },
    ]);
    expect(pb.advance(0.15)).toBe(0);
    const { a, b, f } = pb.sample();
    expect(a.x + (b.x - a.x) * f).toBeCloseTo(5);
    expect(pb.advance(0.06)).toBe(1);
    expect(pb.advance(0.05)).toBe(0);
    expect(pb.timeOf(1)).toBeCloseTo(0.2);
  });
});
