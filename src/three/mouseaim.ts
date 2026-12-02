// Mira con il mouse: converte la posizione del cursore in centimetri sul bersaglio.
import * as THREE from 'three';
import { padAimCm } from '../gamepad';
import { input } from '../input';
import { H, W } from '../ui';

/**
 * Restituisce dove punta il mouse sul bersaglio, in cm rispetto al centro (x verso destra, y verso il basso),
 * oppure null se non si sta mirando con il tasto destro.
 * center = centro del bersaglio nel mondo, right = direzione "destra" del cavaliere, cm = metri per centimetro a schermo.
 */
export function mouseTargetCm(camera: THREE.Camera, center: THREE.Vector3, right: THREE.Vector3, cm: number, lim = 5): { x: number; y: number } | null {
  // controller: L2 tenuto, la lancia segue la levetta sinistra
  const pad = padAimCm(lim);
  if (pad) return pad;
  if (!input.mouseAim || input.mouse.x < 0) return null;
  const toScreen = (v: THREE.Vector3) => {
    const p = v.clone().project(camera);
    return { x: ((p.x + 1) / 2) * W, y: ((1 - p.y) / 2) * H };
  };
  const c = toScreen(center);
  const rx = toScreen(center.clone().addScaledVector(right, cm));
  const dn = toScreen(center.clone().add(new THREE.Vector3(0, -cm, 0)));
  const pxX = Math.max(0.5, Math.hypot(rx.x - c.x, rx.y - c.y));
  const pxY = Math.max(0.5, Math.hypot(dn.x - c.x, dn.y - c.y));
  return { x: (input.mouse.x - c.x) / pxX, y: (input.mouse.y - c.y) / pxY };
}

/** Quanto la mira col mouse segue il cursore (ritardo) e quanto resta del tremolio del galoppo. */
export const MOUSE_FOLLOW = 7;
export const MOUSE_WOBBLE = 0.35;
