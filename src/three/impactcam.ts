// Primo piano del colpo: all'impatto il tempo quasi si ferma e la telecamera "taglia" su una vista
// di tre quarti davanti al bersaglio (si vedono insieme la punta della lancia, il bersaglio e il cavaliere),
// poi il tempo riparte e la telecamera torna dolcemente dietro il cavaliere.
import * as THREE from 'three';

/** Durata del primo piano (secondi veri). */
export const IMPACT_DUR = 1.0;

/** Quanto scorre il tempo durante il primo piano (1 = normale). */
export function impactScale(t: number): number {
  if (t < 0 || t >= IMPACT_DUR) return 1;
  if (t < 0.5) return 0.16; // attimo quasi fermo sull'impatto
  return 0.16 + ((t - 0.5) / (IMPACT_DUR - 0.5)) * 0.84;
}

/**
 * Posizione della telecamera nel primo piano. `target` è il centro del bersaglio, `rider` il cavaliere
 * (a terra), `fx, fz` la direzione di corsa. Restituisce il campo visivo.
 */
export function impactView(
  target: THREE.Vector3,
  rider: { x: number; z: number },
  fx: number,
  fz: number,
  t: number,
  hit: boolean,
  pos: THREE.Vector3,
  look: THREE.Vector3,
): number {
  // dal cavaliere verso il bersaglio (di lato rispetto alla corsa)
  let sx = target.x - rider.x;
  let sz = target.z - rider.z;
  const along = sx * fx + sz * fz;
  sx -= fx * along;
  sz -= fz * along;
  const sl = Math.hypot(sx, sz) || 1;
  sx /= sl;
  sz /= sl;
  const orbit = Math.min(1, t / IMPACT_DUR) * 0.5; // la telecamera gira piano
  if (Math.hypot(target.x - rider.x, target.z - rider.z) < 4) {
    // bersaglio a portata di lancia: un po' avanti al bersaglio e appena oltre, guardando indietro verso il cavaliere
    const ahead = 2.7 - orbit;
    const out = 1.1 + orbit * 1.2;
    pos.set(target.x + fx * ahead + sx * out, target.y + 0.35, target.z + fz * ahead + sz * out);
    // inquadra a metà tra il bersaglio e il busto del cavaliere
    look.set(target.x * 0.6 + rider.x * 0.4, target.y * 0.6 + 2.1 * 0.4, target.z * 0.6 + rider.z * 0.4);
  } else {
    // bersaglio ancora lontano (Scontro Diretto): primo piano del cavaliere di tre quarti, il bersaglio sullo sfondo
    pos.set(rider.x + fx * (5.6 - orbit) - sx * (2.8 + orbit), 2.7, rider.z + fz * (5.6 - orbit) - sz * (2.8 + orbit));
    look.set(rider.x * 0.8 + target.x * 0.2, 2.0, rider.z * 0.8 + target.z * 0.2);
  }
  // scossone sul colpo andato a segno
  if (hit && t < 0.3) {
    const k = (0.3 - t) * 0.12;
    pos.x += (Math.random() - 0.5) * k;
    pos.y += (Math.random() - 0.5) * k;
    pos.z += (Math.random() - 0.5) * k;
  }
  return 37;
}
