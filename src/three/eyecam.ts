// Visuale in soggettiva durante la mira: la telecamera negli occhi del cavaliere, che guarda il bersaglio.
// Il su e giù del galoppo si sente ma attenuato (altrimenti mirare sarebbe impossibile).
import * as THREE from 'three';
import type { Rider } from './rider';

const KEY = 'palio-valfabbrica-aimview';

export type AimView = 'occhi' | 'dietro';

/** Visuale scelta per la mira (ricordata sul dispositivo): occhi del cavaliere oppure da dietro. */
let cached: AimView | null = null;

export function getAimView(): AimView {
  if (cached) return cached;
  try {
    cached = localStorage.getItem(KEY) === 'dietro' ? 'dietro' : 'occhi';
  } catch {
    cached = 'occhi';
  }
  return cached;
}

export function setAimView(v: AimView): void {
  cached = v;
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* non indispensabile */
  }
}

export class EyeCam {
  private y = NaN;

  reset(): void {
    this.y = NaN;
  }

  /**
   * Posizione (pos) e punto guardato (look) della soggettiva verso il bersaglio; restituisce il campo visivo.
   * shake = scossone del colpo andato a segno (0…1).
   */
  view(rider: Rider, target: THREE.Vector3, dt: number, pos: THREE.Vector3, look: THREE.Vector3, shake = 0): number {
    rider.eyePosition(pos);
    // il su e giù della testa al galoppo: se ne lascia passare solo una parte
    if (Number.isNaN(this.y)) this.y = pos.y;
    this.y += (pos.y - this.y) * Math.min(1, dt * 6);
    pos.y = this.y * 0.7 + pos.y * 0.3;
    look.copy(target);
    if (shake > 0) {
      pos.x += (Math.random() - 0.5) * shake * 0.05;
      pos.y += (Math.random() - 0.5) * shake * 0.05;
    }
    // lontano si "mette a fuoco" stringendo l'inquadratura, vicino si allarga per vedere lancia e bersaglio
    const dist = pos.distanceTo(target);
    return Math.max(34, Math.min(52, 24 + dist * 1.9));
  }
}

/**
 * Passaggio dolce verso la soggettiva: per i primi istanti si mescola la visuale di prima con quella degli occhi.
 * Poi la telecamera resta esattamente negli occhi (niente ritardo, altrimenti finirebbe dentro il cavaliere).
 */
export class EyeBlend {
  t = -1;
  readonly fromPos = new THREE.Vector3();
  readonly fromLook = new THREE.Vector3();
  fromFov = 58;

  /** Da chiamare a ogni fotogramma in soggettiva; restituisce il peso (0…1) della soggettiva. */
  step(dt: number, camPos: THREE.Vector3, camLook: THREE.Vector3, fov: number): number {
    if (this.t < 0) {
      this.t = 0;
      this.fromPos.copy(camPos);
      this.fromLook.copy(camLook);
      this.fromFov = fov;
    }
    this.t += dt;
    const u = Math.min(1, this.t / 0.45);
    return u * u * (3 - 2 * u);
  }

  /** Mescola pos/look/fov della soggettiva con quelli di partenza. */
  apply(e: number, pos: THREE.Vector3, look: THREE.Vector3, fov: number): number {
    pos.lerpVectors(this.fromPos, pos, e);
    look.lerpVectors(this.fromLook, look, e);
    return this.fromFov + (fov - this.fromFov) * e;
  }

  stop(): void {
    this.t = -1;
  }
}
