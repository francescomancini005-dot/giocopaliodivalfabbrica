import { describe, expect, it } from 'vitest';
import { saracinoPoints, scoreRun, timeAdjustment } from './rules';

describe('tempo', () => {
  it('abbuono +1 per decimo sotto lo standard', () => {
    expect(timeAdjustment(38.5, 40, true)).toBe(15);
  });
  it('niente abbuono se non concesso', () => {
    expect(timeAdjustment(38.5, 40, false)).toBe(0);
  });
  it('penalità −1 per decimo sopra lo standard', () => {
    expect(timeAdjustment(41.2, 40, true)).toBe(-12);
    expect(timeAdjustment(41.2, 40, false)).toBe(-12);
  });
});

describe('Corsa degli Anelli', () => {
  it('tre anelli in 38 secondi = 75 + 20', () => {
    expect(scoreRun({ kind: 'anelli', rings: [true, true, true], time: 38, flags: 0, dq: false }).total).toBe(95);
  });
  it('nessun anello: niente abbuono', () => {
    expect(scoreRun({ kind: 'anelli', rings: [false, false, false], time: 38, flags: 0, dq: false }).total).toBe(0);
  });
  it('bandierine −10 ciascuna', () => {
    expect(scoreRun({ kind: 'anelli', rings: [true, false, false], time: 40, flags: 2, dq: false }).total).toBe(-5);
  });
  it('squalifica: 0 punti e tempo d’ufficio 50 s', () => {
    const s = scoreRun({ kind: 'anelli', rings: [true, true, true], time: 37, flags: 0, dq: true });
    expect(s.base).toBe(0);
    expect(s.time).toBe(50);
    expect(s.total).toBe(-100);
  });
});

describe('Corsa del Saracino', () => {
  it('settori a mezzaluna dal bordo esterno', () => {
    expect(saracinoPoints(14.5, 0)).toBe(60);
    expect(saracinoPoints(9, 0)).toBe(20);
    expect(saracinoPoints(5, 0)).toBe(10);
    expect(saracinoPoints(0, 0)).toBe(2);
    expect(saracinoPoints(-10, 5)).toBe(2);
  });
  it('linea tra 20 e 60 vale 40', () => {
    expect(saracinoPoints(11, 0)).toBe(40);
  });
  it('fuori dal disco = 0', () => {
    expect(saracinoPoints(16.1, 0)).toBe(0);
    expect(saracinoPoints(-12, 11)).toBe(0);
  });
  it('il segno della punta che tocca il bordo vale il settore toccato', () => {
    // il colpo della foto di Francesco: centro del segno 15,0 cm, nella mezzaluna da 60
    expect(saracinoPoints(14.7, -3.05)).toBe(60);
    expect(saracinoPoints(15.6, 0)).toBe(60);
    expect(saracinoPoints(-15.5, 0)).toBe(2);
  });
  it('punteggio con tempo base 22 s', () => {
    expect(scoreRun({ kind: 'saracino', points: 60, time: 20.5, flags: 0, dq: false }).total).toBe(75);
    expect(scoreRun({ kind: 'saracino', points: 0, time: 20.5, flags: 0, dq: false }).total).toBe(0);
  });
});
