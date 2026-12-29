import { describe, expect, it } from 'vitest';
import { risoluzioneDopo } from './risoluzione';

describe('risoluzione dopo una prova lenta', () => {
  it('scende al massimo di 0,2 e mai sotto il minimo', () => {
    expect(risoluzioneDopo(1.25, 1 / 30, 0.8)).toBeCloseTo(1.05);
    expect(risoluzioneDopo(0.9, 1 / 20, 0.8)).toBe(0.8);
    expect(risoluzioneDopo(1, 1 / 58, 0.8)).toBeCloseTo(0.98);
  });
});
