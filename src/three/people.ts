// Persone in campo durante le prove:
//  - il giudice di gara, sempre vestito di nero, con la bandiera del via (la alza quando si è pronti, la abbassa al via);
//  - il maestro d'armi del rione in gara (casacca del rione con lo stemma);
//  - un collaboratore del rione (maglia del rione): nello Scontro Diretto chiude la sbarra dietro la gabbia.
// Sono le persone vere del Palio de Bastioli (persona.ts), con qualunque grafica. Se i loro modelli non sono arrivati:
// con grafica Alta/Ultra il modello MakeHuman del cavaliere, in Leggera le figure semplici.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { assets } from '../assets';
import { RIONI } from '../rioni';
import type { RioneId } from '../rules';
import { PersonaVera, personeVere } from './persona';
import { REAL_BONES, findBone, horseSettings, paintSuit, rotateWorld } from './rider';
import type { Figura } from './spettatori';

export type Role = 'giudice' | 'maestro' | 'collaboratore';

const UP = new THREE.Vector3(0, 1, 0);

/** Chi è chi: il giudice e il maestro d'armi sono uomini, il collaboratore cambia con il rione. */
function figuraDi(role: Role, rione: RioneId | null): Figura {
  if (role === 'giudice') return 'uomo';
  if (role === 'maestro') return 'uomo3';
  return rione === 'badia' ? 'uomo2' : rione === 'osteria' ? 'donna3' : 'donna';
}

/** Le persone si fanno vere se ci sono i modelli del Palio de Bastioli, o con il cavaliere realistico. */
function realistiche(): boolean {
  return personeVere() || !!(horseSettings.realistic && assets.riderReal);
}

/** Ruota l'osso (nel mondo) perché il segmento osso→figlio punti nella direzione data. */
function aimBone(bone: THREE.Object3D, child: THREE.Object3D, dir: THREE.Vector3): void {
  bone.updateMatrixWorld(true);
  const a = bone.getWorldPosition(new THREE.Vector3());
  const b = child.getWorldPosition(new THREE.Vector3());
  const cur = b.sub(a).normalize();
  rotateWorld(bone, new THREE.Quaternion().setFromUnitVectors(cur, dir.clone().normalize()));
}

export class FieldPerson {
  readonly root = new THREE.Group();
  readonly realistic: boolean;
  readonly vere = personeVere(); // persona vera del Palio de Bastioli
  private readonly bones: Record<string, THREE.Bone> = {};
  private base: [THREE.Object3D, THREE.Quaternion][] = [];
  private mixer: THREE.AnimationMixer | null = null;
  private t = Math.random() * 10;
  private raise = 0; // braccio con la bandiera alzato (0…1)
  private raiseTarget = 0;
  private pull = 0; // gesto di chiudere la sbarra (1 → 0)
  private readonly face = new THREE.Vector3();
  private vera: PersonaVera | null = null;

  constructor(readonly role: Role, readonly rione: RioneId | null) {
    this.realistic = realistiche();
    if (this.vere) {
      // la persona vera ha già la sua bandiera (il giudice) e si muove da sola
      this.vera = new PersonaVera(figuraDi(role, rione), role, rione);
      this.root.add(this.vera.root);
      return;
    }
    if (this.realistic) this.buildReal();
    else this.buildSimple();
    if (role === 'giudice') this.addFlag();
  }

  private colors(): { shirt: string; pants: string; stemma: HTMLImageElement | null } {
    if (this.role === 'giudice' || !this.rione) return { shirt: '#141414', pants: '#141414', stemma: null };
    const r = RIONI[this.rione];
    const shirt = r.id === 'badia' ? '#f2c40c' : r.primary;
    if (this.role === 'maestro') return { shirt, pants: '#1a1a1a', stemma: assets.stemmi[r.id] ?? null };
    return { shirt: r.secondary === '#ffffff' ? '#f2f2f2' : r.secondary, pants: '#2a2a2a', stemma: null };
  }

  private buildReal(): void {
    const h = cloneSkinned(assets.riderReal!.scene);
    for (const [key, name] of Object.entries(REAL_BONES)) {
      const b = findBone(h, name);
      if (b) this.bones[key] = b;
    }
    h.updateMatrixWorld(true);
    const pelvisY = this.bones.Hips ? this.bones.Hips.getWorldPosition(new THREE.Vector3()).y : 0.95;
    const neckY = this.bones.Neck ? this.bones.Neck.getWorldPosition(new THREE.Vector3()).y : pelvisY + 0.55;
    const col = this.colors();
    h.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      const m = (mesh.material as THREE.MeshStandardMaterial).clone();
      const n = m.name.toLowerCase();
      m.transparent = false;
      m.depthWrite = true;
      if (n.includes('suit') && m.map) {
        m.map = paintSuit(mesh.geometry, m.map, col.shirt, col.pants, pelvisY, neckY, col.stemma);
        m.color.set(0xffffff);
      } else if (n.includes('shoes')) {
        m.color.set(0x1d1d1d);
      } else if (n.includes('short02') || n.includes('eyebrow') || n.includes('eyelash')) {
        m.transparent = true;
        m.alphaTest = 0.35;
      }
      mesh.material = m;
    });
    // braccia giù lungo i fianchi, un filo staccate dal corpo e con i gomiti appena piegati.
    // Si misura dove puntano davvero le ossa (posa a T o ad A, qualunque sia) e le si porta nella direzione voluta:
    // così le mani non finiscono mai davanti al corpo, incrociate.
    for (const [side, sx] of [['L', 1], ['R', -1]] as const) {
      const upper = this.bones[`UpperArm.${side}`];
      const lower = this.bones[`LowerArm.${side}`];
      const hand = this.bones[`Palm.${side}`];
      if (!upper || !lower) continue;
      // il modello guarda verso +z: la sua sinistra è +x
      aimBone(upper, lower, new THREE.Vector3(sx * 0.17, -1, -0.02));
      if (hand) aimBone(lower, hand, new THREE.Vector3(sx * 0.1, -1, 0.2));
    }
    // dita leggermente chiuse
    h.updateMatrixWorld(true);
    h.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.base.push([o, o.quaternion.clone()]);
    });
    this.root.add(h);
  }

  private buildSimple(): void {
    const gltf = assets.rider;
    if (!gltf) return;
    const h = cloneSkinned(gltf.scene);
    h.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(h);
    h.scale.setScalar(1.72 / Math.max(0.01, box.max.y - box.min.y));
    const col = this.colors();
    h.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      const recolor = (m: THREE.Material) => {
        const c = (m as THREE.MeshStandardMaterial).clone();
        const n = m.name.toLowerCase();
        if (n.includes('shirt')) c.color.set(col.shirt);
        else if (n.includes('pants')) c.color.set(col.pants);
        else if (n.includes('socks')) c.color.set('#111111');
        return c;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(recolor) : recolor(mesh.material);
    });
    const clip = gltf.animations.find((a) => /idle/i.test(a.name)) ?? gltf.animations.find((a) => /stand/i.test(a.name));
    if (clip) {
      this.mixer = new THREE.AnimationMixer(h);
      this.mixer.clipAction(clip).play();
      this.mixer.setTime(Math.random() * 2);
    }
    for (const name of ['UpperArm.R', 'Palm.R', 'Hand.R']) {
      const b = findBone(h, name);
      if (b) this.bones[name === 'Hand.R' ? 'Palm.R' : name] = b;
    }
    this.root.add(h);
  }

  /** La bandiera del giudice (bianca, con l'asta), nella mano destra. */
  private addFlag(): void {
    const hand = this.bones['Palm.R'];
    const flag = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.9, 6), new THREE.MeshStandardMaterial({ color: 0x5a3a20 }));
    pole.position.y = 0.3;
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.3), new THREE.MeshStandardMaterial({ color: 0xf4f1e8, side: THREE.DoubleSide }));
    cloth.position.set(0.21, 0.62, 0);
    flag.add(pole, cloth);
    if (hand) {
      this.root.updateMatrixWorld(true);
      const ws = hand.getWorldScale(new THREE.Vector3());
      flag.scale.set(1 / ws.x, 1 / ws.y, 1 / ws.z);
      hand.add(flag);
    } else {
      flag.position.set(-0.3, 0.9, 0.1);
      this.root.add(flag);
    }
  }

  /** Posizione e direzione dello sguardo (heading come nel resto del gioco: 0 = +x, π/2 = +z). */
  place(x: number, z: number, faceH: number): void {
    this.root.position.set(x, 0, z);
    this.root.rotation.y = Math.PI / 2 - faceH; // il modello guarda verso +z
    this.face.set(Math.cos(faceH), 0, Math.sin(faceH));
  }

  /** Giudice: bandiera alzata (pronti) o abbassata (via). */
  raiseFlag(on: boolean): void {
    this.raiseTarget = on ? 1 : 0;
  }

  /** Collaboratore: gesto di chiudere la sbarra della gabbia. */
  pullBar(): void {
    this.pull = 1;
  }

  update(dt: number): void {
    this.t += dt;
    this.raise += (this.raiseTarget - this.raise) * Math.min(1, dt * (this.raiseTarget > this.raise ? 5 : 9));
    this.pull = Math.max(0, this.pull - dt * 1.6);
    if (this.vera) {
      this.vera.anima(dt, { bandiera: this.role === 'giudice' ? this.raise : 0, tira: this.pull });
      return;
    }
    if (this.mixer) {
      this.mixer.update(dt);
      return;
    }
    if (!this.base.length) return;
    for (const [o, q] of this.base) o.quaternion.copy(q);
    this.root.updateMatrixWorld(true);
    const q = this.root.getWorldQuaternion(new THREE.Quaternion());
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    // respiro e piccolo dondolio
    const spine = this.bones.Torso;
    if (spine) rotateWorld(spine, new THREE.Quaternion().setFromAxisAngle(right, Math.sin(this.t * 1.4) * 0.025));
    const neck = this.bones.Neck;
    if (neck) rotateWorld(neck, new THREE.Quaternion().setFromAxisAngle(UP, Math.sin(this.t * 0.37) * 0.25));
    // braccio destro: bandiera alzata (giudice) o gesto di tirare la sbarra (collaboratore)
    const arm = this.bones['UpperArm.R'];
    const lift = this.role === 'giudice' ? this.raise * 2.7 : Math.sin(this.pull * Math.PI) * 1.4;
    if (arm && lift > 0.01) rotateWorld(arm, new THREE.Quaternion().setFromAxisAngle(right, -lift));
  }
}

// ------------------------------------------------------------------ riuso: le persone si preparano una volta sola

const pool: FieldPerson[] = [];

/** Prende una persona già pronta (se c'è) o ne crea una nuova. */
export function acquirePerson(role: Role, rione: RioneId | null): FieldPerson {
  const realistic = realistiche();
  const i = pool.findIndex((p) => p.role === role && p.rione === rione && p.realistic === realistic && p.vere === personeVere());
  if (i >= 0) {
    const p = pool.splice(i, 1)[0];
    p.raiseFlag(false);
    return p;
  }
  return new FieldPerson(role, rione);
}

/** La rimette da parte (e la toglie dalla scena). */
export function releasePerson(p: FieldPerson): void {
  p.root.removeFromParent();
  pool.push(p);
}
