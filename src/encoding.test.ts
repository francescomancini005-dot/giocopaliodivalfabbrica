/// <reference types="vite/client" />
// Le scritte del gioco devono restare in UTF-8 pulito: se un file viene riletto con la codifica sbagliata
// "è" diventa "Ã¨", "·" diventa "Â·", "✕" diventa "âœ•"… Questo test lo scopre prima della pubblicazione.
import { describe, expect, it } from 'vitest';

const sources = import.meta.glob(['./**/*.ts', '../README.md', '../index.html', '!./encoding.test.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

// sequenze tipiche di UTF-8 letto come Windows-1252, BOM e carattere sostitutivo
const BAD = /Ã[\u0080-¿]|Â[\u0080-¿·]|â€|â[\u0080-\u009FŒ-™]|﻿|�/;

describe('codifica dei testi', () => {
  it('ci sono file da controllare', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(20);
  });
  it.each(Object.keys(sources))('%s non ha caratteri rovinati', (f) => {
    const bad = sources[f]
      .split('\n')
      .map((l, i) => (BAD.test(l) ? `${i + 1}: ${l.trim().slice(0, 80)}` : ''))
      .filter(Boolean);
    expect(bad).toEqual([]);
  });
});
