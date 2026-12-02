// Gabbia di partenza dello Scontro Diretto (come nella foto): telaio in tubolare scuro, pannelli laterali
// neri imbottiti, cancello davanti a doppia anta e sbarra imbottita dietro.
// Sistema locale: x = verso l'uscita (davanti al cavallo), z = destra del cavallo, origine sotto il cavallo.
// Animazioni: la sbarra dietro si abbassa quando il cavallo è entrato (da lì non si esce),
// le ante si spalancano di scatto con un rimbalzo, la gabbia trema quando il cavallo nervoso la urta.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const W = 0.95; // mezza larghezza interna
const X0 = -1.75; // dietro
const X1 = 1.3; // davanti
const H = 2.1; // altezza dei montanti

/** Unisce i figli diretti di un gruppo che hanno lo stesso materiale (e le stesse ombre) in un solo oggetto. */
function mergeByMaterial(group: THREE.Object3D): void {
  const buckets = new Map<string, THREE.Mesh[]>();
  for (const o of group.children) {
    if (!(o instanceof THREE.Mesh) || o.children.length) continue;
    const m = o.material as THREE.Material;
    const key = `${m.uuid}|${o.castShadow}|${o.receiveShadow}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(o);
  }
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const geos = list.map((o) => {
      o.updateMatrix();
      const ge = o.geometry.clone().applyMatrix4(o.matrix);
      return ge.index ? ge.toNonIndexed() : ge;
    });
    const merged = mergeGeometries(geos);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, list[0].material);
    mesh.castShadow = list[0].castShadow;
    mesh.receiveShadow = list[0].receiveShadow;
    for (const o of list) {
      group.remove(o);
      o.geometry.dispose();
    }
    group.add(mesh);
  }
}

interface Spring {
  a: number; // angolo attuale
  v: number;
  target: number;
}

export class Stall {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group(); // tutto ciò che trema
  private readonly leafL = new THREE.Group();
  private readonly leafR = new THREE.Group();
  private readonly bar = new THREE.Group();
  private readonly leaf: [Spring, Spring] = [{ a: 0, v: 0, target: 0 }, { a: 0, v: 0, target: 0 }];
  private readonly rear: Spring = { a: Math.PI / 2, v: 0, target: Math.PI / 2 };
  private shake = 0;
  private t = 0;

  constructor(trim: THREE.ColorRepresentation) {
    const metal = new THREE.MeshStandardMaterial({ color: 0x1c1d20, metalness: 0.75, roughness: 0.45 });
    const pad = new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.88 });
    const strap = new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.7 });
    const accent = new THREE.MeshStandardMaterial({ color: trim, roughness: 0.6 });
    const g = this.body;
    this.group.add(g);
    const tube = (len: number, r = 0.038) => new THREE.CylinderGeometry(r, r, len, 10);
    // montanti agli angoli e a metà
    for (const x of [X0, (X0 + X1) / 2, X1]) {
      for (const z of [-W, W]) {
        const p = new THREE.Mesh(tube(H, 0.045), metal);
        p.position.set(x, H / 2, z);
        p.castShadow = true;
        g.add(p);
      }
    }
    // correnti orizzontali lungo i lati (in alto e a metà) e traverse in alto davanti/dietro
    for (const z of [-W, W]) {
      for (const y of [H - 0.04, 1.85]) {
        const r = new THREE.Mesh(tube(X1 - X0), metal);
        r.rotation.z = Math.PI / 2;
        r.position.set((X0 + X1) / 2, y, z);
        g.add(r);
      }
    }
    for (const x of [X0, X1]) {
      const r = new THREE.Mesh(tube(W * 2), metal);
      r.rotation.x = Math.PI / 2;
      r.position.set(x, H - 0.04, 0);
      g.add(r);
    }
    // pannelli laterali imbottiti, con le cinghie verticali e un filo nel colore del rione
    for (const z of [-W, W]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(X1 - X0 - 0.12, 1.25, 0.1), pad);
      panel.position.set((X0 + X1) / 2, 1.15, z + Math.sign(z) * 0.02);
      panel.castShadow = true;
      panel.receiveShadow = true;
      g.add(panel);
      for (let x = X0 + 0.35; x < X1 - 0.2; x += 0.55) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.27, 0.115), strap);
        s.position.set(x, 1.15, z + Math.sign(z) * 0.02);
        g.add(s);
      }
      const line = new THREE.Mesh(new THREE.BoxGeometry(X1 - X0 - 0.12, 0.06, 0.115), accent);
      line.position.set((X0 + X1) / 2, 1.72, z + Math.sign(z) * 0.02);
      g.add(line);
    }
    // ante davanti (imbottite), incernierate ai montanti esterni
    const leafGeo = new THREE.BoxGeometry(0.09, 1.3, W - 0.02);
    for (const [leaf, side] of [[this.leafL, -1], [this.leafR, 1]] as const) {
      leaf.position.set(X1 + 0.06, 0, side * W);
      const m = new THREE.Mesh(leafGeo, pad);
      m.position.set(0, 1.0, -side * (W / 2));
      m.castShadow = true;
      leaf.add(m);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, W - 0.04), accent);
      band.position.set(0, 1.55, -side * (W / 2));
      leaf.add(band);
      g.add(leaf);
    }
    // sbarra dietro, imbottita, incernierata al montante destro: alzata = aperta
    this.bar.position.set(X0 - 0.06, 1.15, W);
    const barMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, W * 2, 12), pad);
    barMesh.rotation.x = Math.PI / 2;
    barMesh.position.set(0, 0, -W);
    barMesh.castShadow = true;
    this.bar.add(barMesh);
    for (const k of [0.3, 1, 1.7]) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 12), accent);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 0, -W * k);
      this.bar.add(ring);
    }
    g.add(this.bar);
    // meno pezzi da disegnare: dentro ogni parte (telaio, ante, sbarra) si uniscono quelli con lo stesso materiale
    for (const part of [g, this.leafL, this.leafR, this.bar]) mergeByMaterial(part);
    this.apply();
  }

  /** Ante chiuse, sbarra alzata (si può entrare). */
  reset(): void {
    this.leaf.forEach((l) => Object.assign(l, { a: 0, v: 0, target: 0 }));
    Object.assign(this.rear, { a: Math.PI / 2, v: 0, target: Math.PI / 2 });
    this.shake = 0;
    this.apply();
  }

  /** La sbarra si abbassa dietro al cavallo: da qui non si torna indietro. */
  closeRear(): void {
    this.rear.target = 0;
  }

  /** Le ante si spalancano di scatto. */
  open(): void {
    this.leaf[0].target = 1.75;
    this.leaf[1].target = -1.75;
    this.leaf[0].v = 9;
    this.leaf[1].v = -9;
  }

  closeFront(): void {
    this.leaf[0].target = 0;
    this.leaf[1].target = 0;
  }

  /** Urto del cavallo nervoso: la gabbia trema (intensità 0…1). */
  bump(k: number): void {
    this.shake = Math.max(this.shake, k);
    // le ante chiuse vibrano un poco
    if (this.leaf[0].target === 0) {
      this.leaf[0].v += 0.8 * k;
      this.leaf[1].v -= 0.8 * k;
    }
  }

  update(dt: number): void {
    this.t += dt;
    const step = (s: Spring, k: number, c: number) => {
      s.v += ((s.target - s.a) * k - s.v * c) * dt;
      s.a += s.v * dt;
    };
    step(this.leaf[0], 60, 7);
    step(this.leaf[1], 60, 7);
    step(this.rear, 40, 9);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.apply();
  }

  private apply(): void {
    this.leafL.rotation.y = this.leaf[0].a;
    this.leafR.rotation.y = this.leaf[1].a;
    this.bar.rotation.x = this.rear.a;
    const s = this.shake * 0.025;
    this.body.position.set(Math.sin(this.t * 61) * s, Math.abs(Math.sin(this.t * 47)) * s * 0.5, Math.sin(this.t * 53) * s);
  }
}
