// Bandierine del percorso disegnate in blocco (due soli oggetti per tutto il gruppo, invece di due per bandierina).
// Contatto vero: una bandierina cade solo se il cavallo le passa davvero accanto, a meno di ~40 cm
// (corpo del cavallo e gamba del cavaliere). Più in là la sfiora: oscilla e torna dritta, senza penalità.
// Quando cade, si piega nella direzione in cui la spinge il cavallo e rimbalza un poco a terra.
import * as THREE from 'three';

interface FlagItem {
  x: number;
  z: number;
  yaw: number;
  s: number; // posizione lungo il percorso
  knocked: boolean;
  t: number; // secondi da quando è stata abbattuta o sfiorata (−1 = ferma)
  dx: number; // direzione in cui viene spinta (sul piano)
  dz: number;
  wobble: number; // ampiezza dell'oscillazione se sfiorata
}

export interface FlagContact {
  kind: 'knock' | 'brush';
  index: number;
  x: number;
  z: number;
  dx: number;
  dz: number;
}

const POLE_H = 1.15;
const KNOCK = 0.4; // metri dall'asse del cavallo: sotto, la bandierina cade
const BRUSH = 0.65; // fin qui viene solo sfiorata
const ALONG = 1.1; // deve essere accanto al cavallo (non metri prima o dopo)

export class FlagSet {
  readonly group = new THREE.Group();
  private readonly items: FlagItem[] = [];
  private poles: THREE.InstancedMesh | null = null;
  private cloths: THREE.InstancedMesh | null = null;
  private readonly m = new THREE.Matrix4();
  private readonly qYaw = new THREE.Quaternion();
  private readonly qTilt = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly p = new THREE.Vector3();
  private readonly one = new THREE.Vector3(1, 1, 1);

  /** h = direzione del percorso in quel punto (la bandierina sventola di lato). */
  add(x: number, z: number, h: number, s: number): void {
    this.items.push({ x, z, yaw: Math.PI / 2 - h - Math.PI / 2, s, knocked: false, t: -1, dx: 1, dz: 0, wobble: 0 });
  }

  build(poleMat: THREE.Material, clothMat: THREE.Material): void {
    const n = this.items.length;
    const poleGeo = new THREE.CylinderGeometry(0.022, 0.022, POLE_H, 6);
    poleGeo.translate(0, POLE_H / 2, 0);
    const clothGeo = new THREE.ShapeGeometry(
      new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.34, -0.09), new THREE.Vector2(0, -0.2)]),
    );
    clothGeo.translate(0, POLE_H, 0);
    this.poles = new THREE.InstancedMesh(poleGeo, poleMat, n);
    this.cloths = new THREE.InstancedMesh(clothGeo, clothMat, n);
    this.poles.castShadow = true;
    this.group.add(this.poles, this.cloths);
    for (let i = 0; i < n; i++) this.place(i);
  }

  /** Angolo di inclinazione dell'asta (0 = dritta, π/2 = a terra). */
  private angle(f: FlagItem): number {
    if (f.knocked) {
      if (f.t < 0) return Math.PI / 2;
      const T = 0.34; // cade sempre più in fretta (gravità), poi rimbalza
      if (f.t < T) return (Math.PI / 2) * (f.t / T) ** 2;
      const b = f.t - T;
      return Math.PI / 2 - 0.16 * Math.abs(Math.sin(b * 13)) * Math.exp(-b * 6);
    }
    if (f.t < 0) return 0;
    return f.wobble * Math.sin(f.t * 15) * Math.exp(-f.t * 3.5);
  }

  private place(i: number): void {
    const f = this.items[i];
    const a = this.angle(f);
    this.qYaw.setFromAxisAngle(this.up, f.yaw);
    // si inclina verso (dx, dz): asse = su × direzione
    this.axis.set(f.dz, 0, -f.dx).normalize();
    this.qTilt.setFromAxisAngle(this.axis, a).multiply(this.qYaw);
    this.m.compose(this.p.set(f.x, 0, f.z), this.qTilt, this.one);
    this.poles!.setMatrixAt(i, this.m);
    this.cloths!.setMatrixAt(i, this.m);
  }

  private flush(): void {
    this.poles!.instanceMatrix.needsUpdate = true;
    this.cloths!.instanceMatrix.needsUpdate = true;
    this.poles!.computeBoundingSphere();
    this.cloths!.computeBoundingSphere();
  }

  reset(): void {
    if (!this.poles) return;
    this.items.forEach((f, i) => {
      f.knocked = false;
      f.t = -1;
      f.wobble = 0;
      this.place(i);
    });
    this.flush();
  }

  /**
   * Controlla il contatto con il cavallo in (hx, hz) che va in direzione (fx, fz).
   * s = posizione lungo il percorso (per guardare solo le bandierine vicine), wrap = lunghezza del giro (0 se aperto).
   */
  contact(s: number, wrap: number, hx: number, hz: number, fx: number, fz: number): FlagContact | null {
    const rx = -fz; // destra del cavallo
    const rz = fx;
    for (let i = 0; i < this.items.length; i++) {
      const f = this.items[i];
      if (f.knocked) continue;
      let ds = Math.abs(f.s - s);
      if (wrap) ds = Math.min(ds, wrap - ds);
      if (ds > 4) continue;
      const ox = f.x - hx;
      const oz = f.z - hz;
      const along = ox * fx + oz * fz;
      if (Math.abs(along) > ALONG) continue;
      const lat = ox * rx + oz * rz;
      const side = Math.sign(lat) || 1;
      // spinta: in avanti e via dal cavallo
      let dx = fx + rx * side * 0.7;
      let dz = fz + rz * side * 0.7;
      const n = Math.hypot(dx, dz);
      dx /= n;
      dz /= n;
      if (Math.abs(lat) < KNOCK) {
        this.knockIndex(i, dx, dz);
        return { kind: 'knock', index: i, x: f.x, z: f.z, dx, dz };
      }
      if (Math.abs(lat) < BRUSH && (f.t < 0 || f.t > 0.6)) {
        f.t = 0;
        f.dx = dx;
        f.dz = dz;
        f.wobble = 0.28 * (1 - (Math.abs(lat) - KNOCK) / (BRUSH - KNOCK)) + 0.06;
        return { kind: 'brush', index: i, x: f.x, z: f.z, dx, dz };
      }
    }
    return null;
  }

  /** Fa cadere la bandierina i nella direzione (dx, dz). */
  knockIndex(i: number, dx: number, dz: number): void {
    const f = this.items[i];
    if (!f) return;
    f.knocked = true;
    f.t = 0;
    f.dx = dx;
    f.dz = dz;
  }

  /** Rimette in piedi la bandierina i (per rivedere la caduta nel replay). */
  standUp(i: number): void {
    const f = this.items[i];
    if (!f || !this.poles) return;
    f.knocked = false;
    f.t = -1;
    f.wobble = 0;
    this.place(i);
    this.flush();
  }

  /** Anima le bandierine che cadono o oscillano. */
  update(dt: number): void {
    if (!this.poles) return;
    let changed = false;
    for (let i = 0; i < this.items.length; i++) {
      const f = this.items[i];
      if (f.t < 0) continue;
      f.t += dt;
      if (f.t > 2) f.t = -1; // ferma (a terra o di nuovo dritta)
      this.place(i);
      changed = true;
    }
    if (changed) this.flush();
  }
}
