// Vicino e lontano: subito prima di disegnare la scena con una telecamera, chi ha due versioni di sé (il cavallo completo
// e quello leggero) sceglie quale mostrare, in base a quanto è lontano da QUELLA telecamera. Così funziona anche con lo
// schermo diviso e con le inquadrature speciali: ognuna sceglie per conto suo.
import type * as THREE from 'three';

const scelte = new Set<(camera: THREE.Camera) => void>();

/** Aggiunge chi deve scegliere a ogni disegno (si chiama una volta sola, quando lo si costruisce). */
export function registraDettaglio(f: (camera: THREE.Camera) => void): void {
  scelte.add(f);
}

/** Da chiamare prima di disegnare la scena (la chiama il mondo, da scene.onBeforeRender). */
export function scegliDettagli(camera: THREE.Camera): void {
  for (const f of scelte) f(camera);
}
