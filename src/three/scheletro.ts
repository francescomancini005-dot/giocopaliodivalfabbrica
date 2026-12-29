// (Copiato dal Palio de Bastioli, con il pollice corretto: si chiude sulle altre dita.)
// Muove le ossa di un modello secondo una Posa. Funziona con qualsiasi figura che abbia queste ossa, qualunque sia la sua
// posizione di riposo: gli angoli si intendono sempre rispetto al corpo (x = sinistra, y = su, z = avanti), non all'osso.
import * as THREE from 'three';
import type { Misure, Posa } from './posa';

const RAD = Math.PI / 180;
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const LATI = ['l', 'r'] as const;
const DITA = ['index', 'middle', 'ring', 'pinky'];

interface Osso {
  o: THREE.Object3D;
  locale: THREE.Quaternion; // riposo, rispetto al genitore
  mondo: THREE.Quaternion; // riposo, rispetto al corpo
  inverso: THREE.Quaternion;
}

const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();

export class Scheletro {
  readonly misure: Misure;
  readonly altezzaAnca: number; // a riposo
  private readonly ossa = new Map<string, Osso>();
  /** Rotazione che porta ogni osso di gambe e braccia dalla posizione di riposo a "dritto in giù". */
  private readonly dritto = new Map<string, THREE.Quaternion>();
  private readonly ora = new Map<string, THREE.Quaternion>();
  private readonly pelvi: THREE.Object3D;
  private readonly pelviRiposo: THREE.Vector3;
  private readonly su: THREE.Vector3; // un metro in su, nelle coordinate del genitore del bacino

  constructor(root: THREE.Object3D) {
    root.updateMatrixWorld(true);
    const inv = root.getWorldQuaternion(new THREE.Quaternion()).invert();
    root.traverse((o) => {
      if (!(o as THREE.Bone).isBone) return;
      const mondo = inv.clone().multiply(o.getWorldQuaternion(new THREE.Quaternion()));
      this.ossa.set(o.name, { o, locale: o.quaternion.clone(), mondo, inverso: mondo.clone().invert() });
    });
    const dove = (n: string) => root.worldToLocal(this.osso(n).getWorldPosition(new THREE.Vector3()));
    for (const l of LATI) {
      const verso = (a: string, b: string, mira: THREE.Vector3) =>
        new THREE.Quaternion().setFromUnitVectors(dove(`${b}_${l}`).sub(dove(`${a}_${l}`)).normalize(), mira);
      const giu = new THREE.Vector3(0, -1, 0);
      this.dritto.set(`thigh_${l}`, verso('thigh', 'calf', giu));
      this.dritto.set(`calf_${l}`, verso('calf', 'foot', giu));
      this.dritto.set(`upperarm_${l}`, verso('upperarm', 'lowerarm', giu));
      this.dritto.set(`lowerarm_${l}`, verso('lowerarm', 'hand', giu));
      // il piede a riposo guarda un po' in fuori: lo si raddrizza
      const p = dove(`ball_${l}`).sub(dove(`foot_${l}`)).setY(0).normalize();
      this.dritto.set(`foot_${l}`, new THREE.Quaternion().setFromUnitVectors(p, new THREE.Vector3(0, 0, 1)));
      this.chiudiMano(l, dove);
    }
    const [anca, gin, cav, ball] = ['thigh_l', 'calf_l', 'foot_l', 'ball_l'].map(dove);
    this.misure = { coscia: anca.distanceTo(gin), stinco: gin.distanceTo(cav), caviglia: cav.y, tacco: 0.06, avampiede: Math.abs(ball.z - cav.z) };
    this.altezzaAnca = anca.y;
    this.pelvi = this.osso('pelvis');
    this.pelviRiposo = this.pelvi.position.clone();
    const g = this.pelvi.parent!;
    this.su = g.worldToLocal(root.localToWorld(new THREE.Vector3(0, 1, 0))).sub(g.worldToLocal(root.localToWorld(new THREE.Vector3())));
  }

  osso(nome: string): THREE.Object3D {
    const o = this.ossa.get(nome);
    if (!o) throw new Error(`Nel modello manca l'osso ${nome}`);
    return o.o;
  }

  /** Il pugno morbido di chi corre: le dita si piegano verso il palmo una volta per tutte. */
  private chiudiMano(l: string, dove: (n: string) => THREE.Vector3): void {
    const mano = dove(`hand_${l}`);
    const palmo = dove(`index_01_${l}`).sub(mano).cross(dove(`pinky_01_${l}`).sub(mano)).normalize();
    if (palmo.y > 0) palmo.negate(); // a riposo i palmi guardano in basso
    // il pollice si chiude sulle altre dita: prima si accosta all'indice, poi si piega verso il mignolo
    const verso = dove(`thumb_02_${l}`).sub(dove(`thumb_01_${l}`)).normalize();
    const avanti = dove(`index_01_${l}`).sub(mano).normalize();
    const traverso = dove(`pinky_01_${l}`).sub(dove(`index_01_${l}`)).normalize();
    const mira = avanti.clone().multiplyScalar(0.72).addScaledVector(palmo, 0.62).normalize();
    const accosta = new THREE.Quaternion().setFromUnitVectors(verso, mira);
    const cerniera = mira.clone().cross(traverso).normalize().applyQuaternion(accosta.clone().invert());
    [accosta, ...[38, 34].map((a) => new THREE.Quaternion().setFromAxisAngle(cerniera, a * RAD))].forEach((giro, i) => {
      const b = this.ossa.get(`thumb_0${i + 1}_${l}`);
      if (b) this.piega(b, giro);
    });
    for (const d of DITA) {
      const asse = dove(`${d}_02_${l}`).sub(dove(`${d}_01_${l}`)).normalize().cross(palmo).normalize();
      [58, 82, 48].forEach((a, i) => {
        const b = this.ossa.get(`${d}_0${i + 1}_${l}`);
        if (b) this.piega(b, new THREE.Quaternion().setFromAxisAngle(asse, a * RAD));
      });
    }
  }

  /** Ruota un osso di "giro" rispetto al suo genitore, con gli assi del corpo. */
  private piega(b: Osso, giro: THREE.Quaternion): void {
    b.o.quaternion.copy(b.locale).multiply(b.inverso).multiply(giro).multiply(b.mondo);
  }

  /** Dà a un osso l'orientamento voluto rispetto al corpo; "padre" è l'osso già orientato da cui dipende. */
  private orienta(nome: string, padre: string | null, voluto: THREE.Quaternion): void {
    let mio = this.ora.get(nome);
    if (!mio) this.ora.set(nome, (mio = new THREE.Quaternion()));
    mio.copy(voluto);
    const giro = q2.copy(voluto);
    if (padre) giro.premultiply(q1.copy(this.ora.get(padre)!).invert());
    this.piega(this.ossa.get(nome)!, giro);
  }

  applica(p: Posa & { anca: number }): void {
    const gira = (avanti: number, lato = 0, apre = 0) =>
      new THREE.Quaternion().setFromAxisAngle(Y, lato * RAD).multiply(new THREE.Quaternion().setFromAxisAngle(X, avanti * RAD)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), apre * RAD));
    this.pelvi.position.copy(this.pelviRiposo).addScaledVector(this.su, p.anca - this.altezzaAnca);
    this.orienta('pelvis', null, gira(p.busto * 0.35, p.bacino, p.fianco));
    this.orienta('spine_01', 'pelvis', gira(p.busto * 0.6, p.bacino * 0.4 + p.torsione * 0.2));
    this.orienta('spine_02', 'spine_01', gira(p.busto * 0.85 - p.respiro * 0.6, p.torsione * 0.6));
    this.orienta('spine_03', 'spine_02', gira(p.busto - p.respiro * 1.4, p.torsione));
    // la testa resta quasi dritta: gli occhi guardano avanti
    this.orienta('neck_01', 'spine_03', gira(p.busto * 0.55 + p.capo * 0.5, p.testa * 0.4 + p.torsione * 0.3));
    this.orienta('head', 'neck_01', gira(p.busto * 0.15 + p.capo, p.testa));
    LATI.forEach((l, i) => {
      const segno = i ? -1 : 1;
      const g = p.gambe[i];
      this.orienta(`thigh_${l}`, 'pelvis', gira(-g.anca, 0, segno * 2).multiply(this.dritto.get(`thigh_${l}`)!));
      this.orienta(`calf_${l}`, `thigh_${l}`, gira(g.ginocchio - g.anca).multiply(this.dritto.get(`calf_${l}`)!));
      this.orienta(`foot_${l}`, `calf_${l}`, gira(g.ginocchio - g.anca - g.caviglia, segno * 4).multiply(this.dritto.get(`foot_${l}`)!));
      const dita = this.ossa.get(`ball_${l}`);
      if (dita) this.piega(dita, q2.setFromAxisAngle(X, -g.dita * RAD));
      const b = p.braccia[i];
      const spalle = gira(p.busto * 0.6, p.torsione);
      this.orienta(`clavicle_${l}`, 'spine_03', gira(p.busto, p.torsione + segno * b.spalla * -0.1));
      this.orienta(`upperarm_${l}`, `clavicle_${l}`, spalle.clone().multiply(gira(-b.spalla, 0, segno * b.apre)).multiply(this.dritto.get(`upperarm_${l}`)!));
      // l'avambraccio converge un po' verso il centro del corpo
      this.orienta(`lowerarm_${l}`, `upperarm_${l}`, spalle.multiply(gira(-b.spalla - b.gomito, 0, segno * (b.apre * 0.3 - 9))).multiply(this.dritto.get(`lowerarm_${l}`)!));
    });
  }
}
