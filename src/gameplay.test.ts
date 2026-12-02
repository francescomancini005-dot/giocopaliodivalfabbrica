import { describe, expect, it } from 'vitest';
import { AimFeel } from './aimfeel';
import { HORSES, Stamina, lapFactor } from './horses';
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
  it('i cavalli sono equilibrati sul giro (entro il 5%)', () => {
    const v = Object.values(HORSES).map(lapFactor);
    expect(Math.max(...v) - Math.min(...v)).toBeLessThan(0.05);
  });

  it('spronare sempre stanca il cavallo, la crociera lo fa recuperare', () => {
    const s = new Stamina(HORSES.pedicino);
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
