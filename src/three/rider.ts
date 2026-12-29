// Cavallo animato e cavaliere 3D (modelli CC0 di Quaternius) con finimenti e lancia.
// Il cavaliere parte dalla posa "seduto" del modello; le ossa vengono poi ruotate (tabella POSE)
// per metterlo in sella: cosce ai fianchi del cavallo, piedi nelle staffe, mano destra sulla lancia,
// mano sinistra sulle redini.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { assets } from '../assets';
import { horseOf } from '../horses';
import type { RioneId } from '../rules';
import type { Rione } from '../rioni';
import { pbr } from './graphics';
import { Scheletro } from './scheletro';
import { capelliVeri, ciuffo, mantelloVero, materialeCrini, normaliACalotta, ombraContatto, pelleVera } from './pelle';
import { registraDettaglio } from './dettaglio';
import { buildHorseTack } from './tack';
import { casaccaTexture, lanceTexture } from './textures';
import { yawFor } from './world';

export const HORSE_LENGTH = 2.5;
const RIDER_HEIGHT = 1.75;
/**
 * Colore dei crini scuri (bai, morelli): un marrone quasi nero. Con il materiale opaco (senza riflessi del cielo) il
 * vecchio 0x17110c diventava nero pieno e le ciocche non si distinguevano più.
 */
const CRINI_SCURI = 0x2a1d14;
/**
 * Oltre questa distanza dalla telecamera (metri, con l'inquadratura normale) si vede il cavallo leggero al posto di
 * quello completo. Con una telecamera che stringe (zoom) la distanza conta di meno: il cavallo appare più grande.
 */
const DISTANZA_LONTANO = 26;
/** L'inquadratura "normale" (60° in verticale; in corsa la telecamera ne ha 58-62): con questa la distanza vale com'è. */
const TAN_FOV_NORMALE = Math.tan(THREE.MathUtils.degToRad(60 / 2));
/** Il cavallo leggero da vicino: non disegna né colore né profondità, fa solo l'ombra (se fosse invisibile non la farebbe). */
const SOLO_OMBRA = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

/** Quale cavallo usare: realistico (grafica Alta) o low-poly (grafica Leggera). */
export const horseSettings = { realistic: true };

interface HorseKind {
  gltf: NonNullable<typeof assets.horse>;
  realistic: boolean;
  head: string; // osso della testa (redini e cuffia)
  clips: Record<'idle' | 'walk' | 'trot' | 'canter' | 'gallop', string>;
}

const horseInfo = new Map<string, { scale: number; height: number; yaw: number }>();

/** Misura il cavallo una volta sola: scala alla lunghezza reale e gira il muso verso +Z. */
function measureHorse(model: THREE.Object3D, key: string, headBone: string): { scale: number; height: number; yaw: number } {
  const hit = horseInfo.get(key);
  if (hit) return hit;
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const scale = HORSE_LENGTH / Math.max(size.x, size.z);
  let yaw = size.z >= size.x ? 0 : -Math.PI / 2;
  const head = findBone(model, headBone);
  if (head) {
    const hp = head.getWorldPosition(new THREE.Vector3()).sub(center);
    yaw = Math.round(-Math.atan2(hp.x, hp.z) / (Math.PI / 2)) * (Math.PI / 2);
  }
  const info = { scale, height: size.y * scale, yaw };
  horseInfo.set(key, info);
  return info;
}

/**
 * Rotazioni (gradi, assi X Y Z locali dell'osso) aggiunte alla posa seduta.
 * Esportata per poterla regolare dal vivo durante lo sviluppo.
 */
export const POSE: Record<string, [number, number, number]> = {
  // cosce aperte ai fianchi del cavallo, ginocchia piegate, piedi sotto il bacino (nelle staffe)
  'UpperLeg.L': [66, -2, -31],
  'UpperLeg.R': [60, 5, 31],
  'LowerLeg.L': [-73, 0, 13],
  'LowerLeg.R': [-68, 0, -8],
  'Foot.L': [0, 0, 0],
  'Foot.R': [0, 0, 0],
  // mano destra avanti all'altezza del petto (lancia), sinistra più bassa (redini)
  'UpperArm.L': [18, 20, -35],
  'UpperArm.R': [0, 18, 25],
  'LowerArm.L': [20, 95, -24],
  'LowerArm.R': [-21, 6, 25],
  Torso: [0, 0, 0],
  Neck: [0, 0, 0],
};
/** Nomi delle ossa del cavaliere realistico (MakeHuman, scheletro "game_engine"). */
export const REAL_BONES: Record<string, string> = {
  Hips: 'pelvis',
  Spine: 'spine_01',
  Torso: 'spine_02',
  Chest: 'spine_03',
  Neck: 'neck_01',
  Head: 'head',
  'UpperLeg.L': 'thigh_l',
  'UpperLeg.R': 'thigh_r',
  'LowerLeg.L': 'calf_l',
  'LowerLeg.R': 'calf_r',
  'Foot.L': 'foot_l',
  'Foot.R': 'foot_r',
  'Ball.L': 'ball_l',
  'Ball.R': 'ball_r',
  'UpperArm.L': 'upperarm_l',
  'UpperArm.R': 'upperarm_r',
  'LowerArm.L': 'lowerarm_l',
  'LowerArm.R': 'lowerarm_r',
  'Palm.L': 'hand_l',
  'Palm.R': 'hand_r',
};

/** Regolazioni del cavaliere realistico in sella (metri, sistema della sella: x sinistra, y su, z avanti). */
export const REAL_SEAT = {
  hipY: 0.1, // bacino sopra la sella
  hipZ: -0.02,
  footX: 0.3, // piedi nelle staffe: di lato,
  footY: -0.66, // sotto la sella,
  footZ: 0.1, // poco avanti
  knee: [0.55, -0.15, 0.7] as [number, number, number], // dove puntano le ginocchia (in fuori e in avanti)
  lean: 0.12, // busto un filo in avanti anche da fermo
};

export const SEAT = { y: 0, z: 0, time: 0.5, horseZ: 0.15, horseY: 0.04 }; // regolazioni fini della posizione in sella

export type LanceKind = 'ferro' | 'legno';

/** Lunghezza davanti e dietro la mano per ogni lancia (metri). */
const LANCE = {
  ferro: { front: 2.15, back: 1.05 }, // 3,20 m, impugnata a un terzo dal fondo
  legno: { front: 2.2, back: 0.6 }, // 2,80 m, impugnata verso il fondo
};

export function findBone(root: THREE.Object3D, name: string): THREE.Bone | null {
  // il caricatore glTF toglie i punti dai nomi (UpperLeg.L → UpperLegL)
  const clean = THREE.PropertyBinding.sanitizeNodeName(name);
  let found: THREE.Bone | null = null;
  root.traverse((o) => {
    if (!found && (o as THREE.Bone).isBone && (o.name === name || o.name === clean)) found = o as THREE.Bone;
  });
  return found;
}

/** Cilindro orientato tra due punti (redini, staffili). */
function stretch(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, thick: number): void {
  const d = b.clone().sub(a);
  const len = d.length();
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.scale.set(thick, Math.max(0.001, len), thick);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
}

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _dv1 = new THREE.Vector3(); // solo per la scelta vicino/lontano (avviene durante il disegno)
const _dv2 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();

/** Ruota un osso di una rotazione espressa nel sistema del mondo. */
export function rotateWorld(bone: THREE.Object3D, q: THREE.Quaternion): void {
  const parentQ = bone.parent ? bone.parent.getWorldQuaternion(_q1) : _q1.identity();
  const worldQ = bone.getWorldQuaternion(_q2);
  bone.quaternion.copy(parentQ.clone().invert().multiply(q).multiply(worldQ));
  bone.updateMatrixWorld(true);
}

/**
 * Cinematica inversa a due ossa (braccio e avambraccio): porta la mano sul bersaglio,
 * con il gomito spinto verso il punto "pole". Funziona qualunque sia l'orientamento delle ossa.
 */
function twoBoneIK(upper: THREE.Bone, lower: THREE.Bone, hand: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3): void {
  const S = upper.getWorldPosition(new THREE.Vector3());
  const E = lower.getWorldPosition(new THREE.Vector3());
  const H = hand.getWorldPosition(new THREE.Vector3());
  const a = S.distanceTo(E);
  const b = E.distanceTo(H);
  const toT = target.clone().sub(S);
  const d = Math.min(Math.max(toT.length(), 0.01), a + b - 1e-3);
  const dir = toT.normalize();
  const cosA = Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d)));
  const sinA = Math.sqrt(1 - cosA * cosA);
  const P = pole.clone().sub(S);
  const perp = P.sub(dir.clone().multiplyScalar(P.dot(dir))).normalize();
  const Edes = S.clone().addScaledVector(dir, a * cosA).addScaledVector(perp, a * sinA);
  rotateWorld(upper, new THREE.Quaternion().setFromUnitVectors(_v1.copy(E).sub(S).normalize(), _v2.copy(Edes).sub(S).normalize()));
  const E2 = lower.getWorldPosition(new THREE.Vector3());
  const H2 = hand.getWorldPosition(new THREE.Vector3());
  rotateWorld(lower, new THREE.Quaternion().setFromUnitVectors(_v1.copy(H2).sub(E2).normalize(), _v3.copy(target).sub(E2).normalize()));
}

export class Rider {
  readonly root = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer | null = null;
  private readonly actions: Record<string, THREE.AnimationAction> = {};
  /** Cavallo realistico: perno del corpo, ossa per misurare beccheggio e appoggi, altezza degli zoccoli a riposo. */
  private corpo: THREE.Group | null = null;
  /** Il modello del cavallo (dentro root, o dentro il perno del corpo). */
  private modello: THREE.Object3D | null = null;
  private corpoY = 0;
  private chestTail: [THREE.Bone, THREE.Bone] | null = null;
  /** Pezzi del cavallo completo e del leggero, nello stesso ordine (vedi preparaLontano). */
  private readonly cavVicino: THREE.SkinnedMesh[] = [];
  private readonly cavLontano: THREE.SkinnedMesh[] = [];
  private materialiLontano: THREE.Material[] = [];
  private daVicino: boolean | null = null;
  private zoccoli: THREE.Bone[] = [];
  private terraRest = 0;
  private beccheggioMedio = NaN;
  private alzata = 0;
  /** Quanto la sella sale e scende rispetto a riposo (il cavaliere ne assorbe una parte con le ginocchia). */
  private sobbalzo = 0;
  private current = '';
  /** Gruppo del cavaliere: si muove con il galoppo. */
  private readonly seat = new THREE.Group();
  private human: THREE.Object3D | null = null;
  private humanMixer: THREE.AnimationMixer | null = null;
  private basePose: [THREE.Object3D, THREE.Vector3, THREE.Quaternion, THREE.Vector3][] | null = null;
  private readonly bones: Record<string, THREE.Bone> = {};
  private horseHead: THREE.Bone | null = null;
  readonly lance = new THREE.Group();
  private readonly lances: Record<LanceKind, THREE.Group> = { ferro: new THREE.Group(), legno: new THREE.Group() };
  private lanceKind: LanceKind = 'ferro';
  private lanceSide = 1; // 1 bersaglio a destra, −1 a sinistra
  private aimTarget: THREE.Vector3 | null = null;
  private readonly reins: THREE.Mesh[] = [];
  private readonly stirrups: { strap: THREE.Mesh; iron: THREE.Mesh; side: number }[] = [];
  /** Sella e cavaliere: seguono la schiena del cavallo (perno sotto la sella). */
  private readonly saddlePivot = new THREE.Group();
  private readonly saddleInner = new THREE.Group();
  private backBones: [THREE.Bone, THREE.Bone] | null = null;
  private backRest = { y: 0, pitch: 0 };
  private lean = 0; // inclinazione in avanti del busto (cresce con la velocità)
  private prep = 0; // concentrazione prima del colpo: busto raccolto in avanti (0…1)
  private bank = 0; // inclinazione in curva
  private bankTarget = 0;
  private thrustT = 0; // colpo di lancia in corso (1 → 0)
  // ---- caduta (il cavallo perde l'appoggio): il cavallo va giù sul fianco, il cavaliere vola via, la lancia cade
  private fallT = -1; // secondi dall'inizio della caduta (−1 = niente caduta)
  private fallDir = 1; // da che parte scivola il cavallo: +1 = verso la sua sinistra, −1 = verso la destra (l'interno della curva)
  private fallLift = 0;
  private fallYaw = 0; // la groppa scivola fuori: il muso gira verso l'interno
  private fallSpeed = 0;
  private bankAtFall = 0;
  private extendTime = 0; // istante del galoppo con le zampe distese (posa a terra)
  private detached = false; // il cavaliere è scivolato giù dalla sella
  private landAt = -1;
  private sitK = 0; // 0…1: quanto è già seduto a terra
  private readonly seatHome = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  private readonly fly = {
    seat: { p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), lie: new THREE.Quaternion(), landed: false },
    lance: { p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), lie: new THREE.Quaternion(), landed: false },
  };
  /** 0 = lancia alta in diagonale (in giro), 1 = abbassata verso il bersaglio. */
  private lower = 0;
  private lowerTarget = 0;
  private cheerT = 0; // esultanza in corso (secondi rimasti)
  private gaitPhase = 0;
  /** Fase della falcata in cui la schiena è più in alto (cavallo "in volo"): il momento più calmo per mirare. */
  calmPhase = 0.5;
  private cycleMaxY = -Infinity;
  private cycleMaxPhase = 0.5;
  /** Punto della mano destra sulla lancia e della sinistra sulle redini (coordinate della sella). */
  private readonly grip = new THREE.Vector3(-0.22, 0.42, 0.3);
  readonly height: number;
  /** Accesso alla tabella delle pose (per regolarla durante lo sviluppo). */
  readonly pose = POSE;
  readonly seatTune = SEAT;

  private kind: HorseKind | null = null;
  /** Sella e gualdrappa "a scatole" (cavallo low-poly): nascoste quando ci sono quelle vere. */
  private readonly boxTack: THREE.Object3D[] = [];
  private tackSway: { phase: { value: number }; speed: { value: number } } | null = null;
  /** true = cavaliere realistico (MakeHuman), messo in sella con la cinematica inversa. */
  private real = false;

  constructor(readonly rione: Rione) {
    const kind: HorseKind | null =
      horseSettings.realistic && assets.horseReal
        ? {
            gltf: assets.horseReal,
            realistic: true,
            head: 'DEF-skull',
            clips: { idle: 'horse.walk', walk: 'horse.walk', trot: 'horse.trot', canter: 'horse.canter', gallop: 'horse.gallop' },
          }
        : assets.horse
          ? { gltf: assets.horse, realistic: false, head: 'Head', clips: { idle: 'Idle', walk: 'Walk', trot: 'Walk', canter: 'Gallop', gallop: 'Gallop' } }
          : null;
    this.kind = kind;
    let saddleY = 1.35;
    if (kind) {
      const model = cloneSkinned(kind.gltf.scene);
      const info = measureHorse(model, kind.realistic ? 'real' : 'low', kind.head);
      model.scale.setScalar(info.scale);
      model.rotation.y = info.yaw;
      model.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
          o.frustumCulled = false;
        }
      });
      this.root.add(model);
      this.modello = model;
      // ombra di contatto: anche dove l'ombra vera è sfocata o assente (telefono, lontano) il cavallo poggia a terra
      const contatto = ombraContatto(info.height * 1.75, info.height * 0.62);
      contatto.position.y = 0.025;
      this.root.add(contatto);
      this.tintCoat(model);
      if (kind.realistic) this.preparaLontano(model);
      saddleY = info.height * (kind.realistic ? 0.62 : 0.7);
      if (kind.realistic) {
        // il modello non è centrato: la sella va a metà tra petto e attaccatura della coda
        this.root.updateMatrixWorld(true);
        const chest = findBone(model, 'DEF-chest');
        const tail = findBone(model, 'DEF-tail.001');
        if (chest && tail) {
          const c = this.root.worldToLocal(chest.getWorldPosition(new THREE.Vector3()));
          const t = this.root.worldToLocal(tail.getWorldPosition(new THREE.Vector3()));
          model.position.x -= (c.x + t.x) / 2;
          model.position.z -= (c.z + t.z) / 2 + SEAT.horseZ;
          saddleY = Math.max(c.y, t.y) + SEAT.horseY;
          // perno a metà del corpo: da qui si corregge il beccheggio e l'altezza (zoccoli a terra), vedi correggiGaloppo
          this.root.remove(model);
          const corpo = new THREE.Group();
          corpo.name = 'corpo-cavallo';
          corpo.position.set(0, (c.y + t.y) / 2, -SEAT.horseZ);
          model.position.sub(corpo.position);
          corpo.add(model);
          this.root.add(corpo);
          this.corpo = corpo;
          this.corpoY = corpo.position.y;
          this.chestTail = [chest, tail];
          this.zoccoli = ['DEF-f_hoof.L', 'DEF-f_hoof.R', 'DEF-r_hoof.L', 'DEF-r_hoof.R'].map((n) => findBone(model, n)).filter((b): b is THREE.Bone => !!b);
          this.root.updateMatrixWorld(true);
          this.terraRest = this.zoccoloPiuBasso();
        }
      }
      this.mixer = new THREE.AnimationMixer(model);
      for (const [gait, name] of Object.entries(kind.clips)) {
        const clip = THREE.AnimationClip.findByName(kind.gltf.animations, name);
        if (clip) this.actions[gait] = this.mixer.clipAction(clip);
      }
      this.play('idle');
      this.horseHead = findBone(model, kind.head);
      // la cuffia colorata va solo sul cavallo low-poly: quello realistico ha già la sua briglia
      if (kind.realistic) this.buildManeAndTail(model);
      else this.dressHorse(model);
    }
    this.height = saddleY;
    // perno della sella: tutto ciò che sta sulla schiena (sella, gualdrappa, cavaliere) si muove con lei
    this.saddlePivot.position.set(0, saddleY, -0.1);
    this.saddleInner.position.set(0, -saddleY, 0.1);
    this.saddlePivot.add(this.saddleInner);
    this.root.add(this.saddlePivot);
    this.buildTack(saddleY);
    this.seat.position.set(0, saddleY, -0.1);
    this.saddleInner.add(this.seat);
    this.seatHome.p.copy(this.seat.position);
    this.seatHome.q.copy(this.seat.quaternion);
    this.findBack();
    // cavallo realistico: sella e gualdrappa vere, legate allo scheletro (si piegano con la schiena)
    if (this.kind?.realistic && this.modello) {
      this.tackSway = buildHorseTack(this.root, this.modello, saddleY, this.rione, ['DEF-spine.002', 'DEF-spine.003', 'DEF-spine.004', 'DEF-spine.005', 'DEF-spine.006', 'DEF-chest']);
      if (this.tackSway) this.boxTack.forEach((m) => (m.visible = false));
    }
    if (horseSettings.realistic && assets.riderReal) this.buildRealHuman();
    else this.buildHuman();
    this.buildLances();
    this.setLanceSide(1);
  }

  // ------------------------------------------------------------------ costruzione

  /**
   * Criniera e coda del cavallo realistico: nel file originale erano peli simulati (non esportabili),
   * qui sono ciocche attaccate alle ossa di criniera e coda, così si muovono con il galoppo.
   */
  private buildManeAndTail(model: THREE.Object3D): void {
    model.updateMatrixWorld(true);
    // crini veri: ciuffi di peli su piani incrociati (prima erano lamine e cilindri pieni, da lontano sembravano plastica)
    const hair = (this.maneMat = materialeCrini(CRINI_SCURI));
    const addAlong = (bone: THREE.Bone, next: THREE.Object3D | null, geo: (len: number) => THREE.BufferGeometry) => {
      const ws = bone.getWorldScale(new THREE.Vector3());
      const a = bone.getWorldPosition(new THREE.Vector3());
      const b = next ? next.getWorldPosition(new THREE.Vector3()) : a.clone().add(new THREE.Vector3(0, -0.15, 0));
      const len = Math.max(0.05, a.distanceTo(b));
      const m = new THREE.Mesh(geo(len), hair);
      m.castShadow = true;
      bone.add(m);
      // le ossa puntano lungo il proprio asse +Y: la ciocca va dall'osso verso il successivo
      m.scale.set(1 / ws.x, 1 / ws.y, 1 / ws.z);
      return m;
    };
    // coda: un ciuffo per osso, sempre più largo; l'ultimo scende fino ai garretti e si apre in fondo
    const tail: THREE.Bone[] = [];
    for (let i = 1; i <= 5; i++) {
      const b = findBone(model, `DEF-tail.00${i}`);
      if (b) tail.push(b);
    }
    tail.forEach((b, i) => {
      const last = i === tail.length - 1;
      addAlong(b, last ? null : tail[i + 1], (len) =>
        last ? ciuffo(0.72, 0.12, 0.2, 4, -0.05) : ciuffo(len * 1.6, 0.07 + i * 0.02, 0.1 + i * 0.025, 3),
      );
    });
    // criniera: strisce di crini che partono dalla cresta del collo e ricadono su un lato. Costruite nel mondo (le ossa
    // della criniera hanno assi poco utili), poi legate ciascuna al suo osso così seguono il collo nel galoppo.
    // la cresta del collo, dal garrese alla nuca (nel file le ossa non sono in ordine); 06 è il ciuffo sulla fronte
    const crest: THREE.Bone[] = [];
    for (let i = 1; i <= 5; i++) {
      const b = findBone(model, `DEF-mane_base.0${i}`);
      if (b) crest.push(b);
    }
    // le strisce si legano alle ossa del collo (quelle della criniera oscillano troppo: le strisce volavano via)
    const neck = ['DEF-neck.001', 'DEF-neck.002', 'DEF-neck.003', 'DEF-neck.004', 'DEF-head'].map((n) => findBone(model, n)).filter((b): b is THREE.Bone => !!b);
    const head = findBone(model, 'DEF-head');
    if (crest.length >= 2 && neck.length) {
      const toLocal = (b: THREE.Object3D) => this.root.worldToLocal(b.getWorldPosition(new THREE.Vector3()));
      crest.sort((x, y) => toLocal(x).z - toLocal(y).z);
      const pts = crest.map((b) => b.getWorldPosition(new THREE.Vector3()));
      const q = this.root.getWorldQuaternion(new THREE.Quaternion());
      const side = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
      const up = new THREE.Vector3(0, 1, 0);
      const nearest = (p: THREE.Vector3) => neck.reduce((best, b) => (b.getWorldPosition(new THREE.Vector3()).distanceTo(p) < best.getWorldPosition(new THREE.Vector3()).distanceTo(p) ? b : best));
      const card = (a: THREE.Vector3, b: THREE.Vector3, h: number, lean: number) => {
        // da a a b lungo la cresta, poi giù verso il lato (lean = quanto ricade di lato: 0 dritta, 1 tutta di lato)
        const along = b.clone().sub(a);
        const ext = along.clone().multiplyScalar(0.18);
        const a2 = a.clone().sub(ext);
        const b2 = b.clone().add(ext);
        const d = up.clone().multiplyScalar(1 - lean * 1.6).addScaledVector(side, lean).normalize();
        const v = [a2, b2, b2.clone().addScaledVector(d, h), a2.clone().addScaledVector(d, h)];
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(v.flatMap((p) => [p.x, p.y, p.z]), 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
        g.setIndex([0, 1, 2, 0, 2, 3]);
        g.computeVertexNormals();
        return g;
      };
      // i crini come una calotta attorno al collo: il centro è dentro il collo, poco sotto la cresta
      const calotta = (g: THREE.BufferGeometry, a: THREE.Vector3, b: THREE.Vector3, giu: number) =>
        normaliACalotta(g, a.clone().lerp(b, 0.5).addScaledVector(up, -giu));
      // ciuffo sulla fronte, appena sotto le orecchie
      const fore = findBone(model, 'DEF-mane_base.06');
      if (fore && head) {
        const f = fore.getWorldPosition(new THREE.Vector3());
        const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
        const m = new THREE.Mesh(card(f.clone().addScaledVector(side, -0.05), f.clone().addScaledVector(side, 0.05), 0.12, 0), hair);
        // ricade in avanti sulla fronte
        const pos = m.geometry.attributes.position as THREE.BufferAttribute;
        for (const i of [2, 3]) pos.setXYZ(i, pos.getX(i) + fwd.x * 0.1, f.y - 0.06, pos.getZ(i) + fwd.z * 0.1);
        m.geometry.computeVertexNormals();
        calotta(m.geometry, f, f, 0.12); // il centro è dentro la testa
        head.attach(m);
      }
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        if (i + 1 >= pts.length) break;
        const b = pts[i + 1];
        const h = (0.17 + 0.05 * Math.sin((i / pts.length) * Math.PI)); // più lunga a metà collo
        for (const [hh, lean] of [[h, 0.85], [h * 0.45, 0.55]] as const) {
          const g = card(a, b, hh, lean);
          calotta(g, a, b, 0.18);
          const m = new THREE.Mesh(g, hair);
          m.castShadow = true;
          nearest(a.clone().lerp(b, 0.5)).attach(m); // senza genitore la striscia è già nelle coordinate del mondo
        }
      }
    }
  }


  /**
   * Il cavallo leggero (circa un ottavo dei triangoli), agganciato alle stesse ossa del completo: si anima una volta sola.
   * Da vicino fa solo l'ombra al posto del completo; da lontano si vede lui, con gli stessi materiali (stesso mantello).
   * Il file si prepara con tools/cavallo_lontano.mjs.
   */
  private preparaLontano(model: THREE.Object3D): void {
    const file = assets.horseRealLontano;
    if (!file) return;
    const pezzi = (o: THREE.Object3D) => {
      const out: THREE.SkinnedMesh[] = [];
      o.traverse((m) => {
        if ((m as THREE.SkinnedMesh).isSkinnedMesh) out.push(m as THREE.SkinnedMesh);
      });
      return out;
    };
    const vicino = pezzi(model);
    const leggero = pezzi(file.scene);
    // stessi pezzi, nello stesso ordine, con le stesse ossa; se no (file vecchio o rifatto male) resta il cavallo completo
    const nome = (m: THREE.Mesh) => (m.material as THREE.Material).name;
    const uguali =
      vicino.length === leggero.length &&
      vicino.every((v, i) => {
        const a = v.skeleton.bones;
        const b = leggero[i].skeleton.bones;
        return nome(v) === nome(leggero[i]) && a.length === b.length && a.every((o, j) => o.name === b[j].name);
      });
    if (!uguali) {
      console.warn('Cavallo leggero diverso da quello completo: non lo uso');
      return;
    }
    vicino.forEach((v, i) => {
      const l = new THREE.SkinnedMesh(leggero[i].geometry, v.material);
      l.name = `${v.name}-leggero`;
      l.position.copy(v.position);
      l.quaternion.copy(v.quaternion);
      l.scale.copy(v.scale);
      v.parent!.add(l);
      l.bind(v.skeleton, v.bindMatrix); // lo stesso scheletro del completo (e la stessa memoria per le ossa)
      l.frustumCulled = false; // come il completo: il corpo animato esce dall'ingombro della posa ferma
      l.castShadow = true;
      l.receiveShadow = true;
      v.castShadow = false; // l'ombra la fa sempre il leggero: a terra non si distingue
      this.cavVicino.push(v);
      this.cavLontano.push(l);
    });
    this.materialiLontano = vicino.map((v) => v.material as THREE.Material);
    this.dettaglio(true);
    registraDettaglio((camera) => this.scegliDettaglio(camera));
  }

  /** Prima di ogni disegno: completo o leggero secondo la distanza da questa telecamera. */
  private scegliDettaglio(camera: THREE.Camera): void {
    if (!this.root.parent) return; // non è in campo (riposto per la prossima corsa)
    let d = camera.getWorldPosition(_dv1).distanceTo(this.root.getWorldPosition(_dv2));
    const c = camera as THREE.PerspectiveCamera;
    if (c.isPerspectiveCamera) d *= Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) / c.zoom / TAN_FOV_NORMALE;
    // un metro e mezzo di margine per parte: chi sta sul confine non salta da un modello all'altro a ogni passo
    if (this.daVicino && d > DISTANZA_LONTANO + 1.5) this.dettaglio(false);
    else if (!this.daVicino && d < DISTANZA_LONTANO - 1.5) this.dettaglio(true);
  }

  /** true = cavallo completo (il leggero fa solo l'ombra); false = si vede il leggero. */
  private dettaglio(vicino: boolean): void {
    if (this.daVicino === vicino) return;
    this.daVicino = vicino;
    for (const m of this.cavVicino) m.visible = vicino;
    this.cavLontano.forEach((m, i) => (m.material = vicino ? SOLO_OMBRA : this.materialiLontano[i]));
  }

  /** Due ossa della schiena del cavallo (davanti e dietro la sella): da qui si legge come si muove il dorso. */
  private findBack(): void {
    const model = this.modello ?? this.root.children[0];
    if (!model || !this.kind) return;
    const names = this.kind.realistic ? ['DEF-spine.004', 'DEF-spine.002'] : ['Torso2', 'Back'];
    const f = findBone(model, names[0]);
    const b = findBone(model, names[1]);
    if (!f || !b) return;
    this.backBones = [f, b];
    this.mixer?.update(0);
    this.backRest = this.readBack();
  }

  /** Altezza (nel riferimento del cavallo) dello zoccolo più basso. */
  private zoccoloPiuBasso(): number {
    let min = Infinity;
    for (const z of this.zoccoli) min = Math.min(min, this.root.worldToLocal(z.getWorldPosition(_v1)).y);
    return min;
  }

  /**
   * Il galoppo del modello è fatto a mano ed esagera: il corpo dondola come un cavallo a dondolo e in parte della falcata
   * tutti gli zoccoli restano sollevati (sembra volare). Qui, dopo l'animazione:
   * - il beccheggio intorno alla media si riduce del 60% (la schiena di un cavallo vero al galoppo resta quasi piana);
   * - il corpo si abbassa o si alza perché lo zoccolo più basso tocchi la sabbia (resta una breve fase in volo).
   */
  private correggiGaloppo(dt: number, speed: number): void {
    const corpo = this.corpo!;
    const [chest, tail] = this.chestTail!;
    // misura nel riferimento del perno: la correzione del fotogramma prima non conta
    corpo.updateMatrixWorld(true);
    const c = corpo.worldToLocal(chest.getWorldPosition(_v1));
    const t = corpo.worldToLocal(tail.getWorldPosition(_v2));
    const dz = c.z - t.z;
    const pitch = Math.atan2(c.y - t.y, Math.abs(dz));
    if (Number.isNaN(this.beccheggioMedio)) this.beccheggioMedio = pitch;
    this.beccheggioMedio += (pitch - this.beccheggioMedio) * Math.min(1, dt * 1.2);
    const forza = 0.6 * Math.min(1, speed / 6); // al passo il dondolio è poco e va lasciato
    corpo.rotation.x = forza * (pitch - this.beccheggioMedio) * Math.sign(dz || 1);
    corpo.position.y = this.corpoY;
    // zoccoli a terra: di quanto lo zoccolo più basso è sopra (o sotto) la sabbia rispetto a riposo
    this.root.updateMatrixWorld(true);
    const su = this.zoccoloPiuBasso() - this.terraRest;
    // in volo resta al massimo qualche centimetro (la fase sospesa del galoppo vero è breve)
    const volo = speed > 9.5 ? 0.04 : 0;
    const voluto = su > 0 ? -Math.min(0.35, Math.max(0, su - volo)) : Math.min(0.12, -su);
    this.alzata += (voluto - this.alzata) * Math.min(1, dt * 22);
    corpo.position.y = this.corpoY + this.alzata;
  }

  private readBack(): { y: number; pitch: number } {
    const [f, b] = this.backBones!;
    this.root.updateMatrixWorld(true);
    const pf = this.root.worldToLocal(f.getWorldPosition(_v1));
    const y1 = pf.y;
    const z1 = pf.z;
    const pb = this.root.worldToLocal(b.getWorldPosition(_v2));
    return { y: (y1 + pb.y) / 2, pitch: Math.atan2(y1 - pb.y, z1 - pb.z) };
  }

  /** Cuffia colorata sulla testa del cavallo. */
  private dressHorse(model: THREE.Object3D): void {
    const head = this.horseHead;
    if (!head) return;
    model.updateMatrixWorld(true);
    const ws = head.getWorldScale(new THREE.Vector3());
    const hood = new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({ color: this.rione.primary, roughness: 0.8 }),
    );
    hood.scale.set(1 / ws.x, (1 / ws.y) * 1.2, (1 / ws.z) * 1.1);
    head.add(hood);
    hood.castShadow = true;
  }

  /** Sella, gualdrappa, sottopancia, staffe e redini. */
  private buildTack(saddleY: number): void {
    const r = this.rione;
    const leather = pbr('leather', 1, { color: 0x8a6448 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b140e, roughness: 0.7 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xbfc4c9, metalness: 0.85, roughness: 0.3 });
    const cloth = new THREE.MeshStandardMaterial({ color: r.primary, roughness: 0.85 });
    const trim = new THREE.MeshStandardMaterial({ color: r.secondary, roughness: 0.8 });
    // gualdrappa nei colori del rione, con il bordo
    const g1 = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.03, 0.9), cloth);
    g1.position.set(0, saddleY - 0.05, -0.12);
    const g2 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.02, 0.94), trim);
    g2.position.set(0, saddleY - 0.07, -0.12);
    // le falde della gualdrappa scendono sui fianchi
    for (const s of [-1, 1]) {
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.3, 0.8), cloth);
      flap.position.set(s * 0.27, saddleY - 0.17, -0.12);
      flap.rotation.z = s * 0.12;
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 0.82), trim);
      edge.position.set(s * 0.29, saddleY - 0.32, -0.12);
      edge.rotation.z = s * 0.12;
      this.saddleInner.add(flap, edge);
      this.boxTack.push(flap, edge);
    }
    // sella in cuoio con arcione e paletta
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.08, 0.56), leather);
    seat.position.set(0, saddleY, -0.1);
    const pommel = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.08), leather);
    pommel.position.set(0, saddleY + 0.06, 0.17);
    const cantle = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.07), leather);
    cantle.position.set(0, saddleY + 0.07, -0.37);
    this.saddleInner.add(g1, g2, seat, pommel, cantle);
    this.boxTack.push(g1, g2, seat, pommel, cantle);
    // staffe (posizionate ogni fotogramma sotto i piedi del cavaliere)
    const unitY = new THREE.CylinderGeometry(1, 1, 1, 6);
    for (const s of [-1, 1]) {
      const strap = new THREE.Mesh(unitY, dark);
      const iron = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.01, 6, 16, Math.PI), steel);
      this.root.add(strap, iron);
      this.stirrups.push({ strap, iron, side: s });
    }
    // redini (dalla bocca del cavallo alla mano sinistra)
    for (let i = 0; i < 2; i++) {
      const rein = new THREE.Mesh(unitY, dark);
      this.root.add(rein);
      this.reins.push(rein);
    }
    [g1, g2, seat, pommel, cantle].forEach((m) => (m.castShadow = true));
  }

  /** Il cavaliere: modello umano, vestito nei colori del rione, con il casco. */
  private buildHuman(): void {
    const gltf = assets.rider;
    if (!gltf) return;
    const h = cloneSkinned(gltf.scene);
    h.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(h);
    h.scale.setScalar(RIDER_HEIGHT / Math.max(0.01, box.max.y - box.min.y));
    const r = this.rione;
    const shirt = r.id === 'pedicino' ? r.primary : r.id === 'badia' ? '#f2c40c' : '#161616';
    const pants = r.id === 'pedicino' ? '#c8141f' : '#161616';
    h.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      const recolor = (m: THREE.Material) => {
        const c = (m as THREE.MeshStandardMaterial).clone();
        const n = m.name.toLowerCase();
        if (n.includes('shirt')) c.color.set(shirt);
        else if (n.includes('pants')) c.color.set(pants);
        else if (n.includes('socks')) c.color.set('#111111'); // stivali
        else if (n.includes('hair')) c.color.set('#2a1d14');
        return c;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(recolor) : recolor(mesh.material);
    });
    for (const name of [...Object.keys(POSE), 'Hips', 'Head', 'Palm.L', 'Palm.R', 'Body', 'Shoulder.L', 'Shoulder.R']) {
      const b = findBone(h, name);
      if (b) this.bones[name] = b;
    }
    this.human = h;
    this.seat.add(h);
    // posa seduta del modello come base
    const clip = gltf.animations.find((a) => /sitting/i.test(a.name));
    if (clip) {
      this.humanMixer = new THREE.AnimationMixer(h);
      this.humanMixer.clipAction(clip).play();
    }
    this.applyPose();
    // casacca con lo stemma davanti e dietro (pannelli sul busto)
    const hips = this.bones.Hips;
    const neck = this.bones.Neck;
    if (hips && neck) {
      this.seat.updateMatrixWorld(true);
      const a = this.seat.worldToLocal(hips.getWorldPosition(new THREE.Vector3()));
      const c = this.seat.worldToLocal(neck.getWorldPosition(new THREE.Vector3()));
      const mid = a.clone().lerp(c, 0.55);
      const tex = casaccaTexture(r);
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, side: THREE.DoubleSide });
      const hgt = c.y - a.y;
      for (const dir of [1, -1]) {
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.34, hgt * 0.78), mat);
        panel.position.set(mid.x, mid.y, mid.z + dir * 0.125);
        panel.rotation.set(dir * 0.08, dir > 0 ? 0 : Math.PI, 0);
        this.seat.add(panel);
        // la casacca segue il busto quando si china
        const torso = this.bones.Torso;
        if (torso) {
          this.seat.updateMatrixWorld(true);
          torso.attach(panel);
        }
      }
    }
    this.dressRider(h);
    // casco sopra la testa
    const head = this.bones.Head;
    if (head) {
      h.updateMatrixWorld(true);
      const ws = head.getWorldScale(new THREE.Vector3());
      const helmet = new THREE.Mesh(
        new THREE.SphereGeometry(0.135, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
        new THREE.MeshStandardMaterial({ color: r.id === 'osteria' ? '#161616' : r.secondary, roughness: 0.4, metalness: 0.2 }),
      );
      helmet.scale.set(1 / ws.x, 1 / ws.y, 1 / ws.z);
      helmet.position.set(0, 0.11 / ws.y, 0);
      head.add(helmet);
    }
  }

  /**
   * Cavaliere realistico (MakeHuman, CC0): corpo, viso, capelli, camicia e pantaloni, stivali.
   * Camicia e pantaloni prendono i colori del rione (si tengono le pieghe della stoffa).
   * Il modello è in posa a T: la posa in sella si fa ogni fotogramma con la cinematica inversa
   * (gambe verso le staffe, mano destra sulla lancia, sinistra sulle redini).
   */
  private buildRealHuman(): void {
    const gltf = assets.riderReal!;
    const h = cloneSkinned(gltf.scene);
    this.real = true;
    const r = this.rione;
    const shirt = r.id === 'pedicino' ? r.primary : r.id === 'badia' ? '#f2c40c' : '#161616';
    const pants = r.id === 'pedicino' ? '#f2f2f2' : r.id === 'badia' ? '#161616' : '#d0141f';
    for (const [key, name] of Object.entries(REAL_BONES)) {
      const b = findBone(h, name);
      if (b) this.bones[key] = b;
    }
    h.updateMatrixWorld(true);
    const pelvisY = this.bones.Hips ? this.bones.Hips.getWorldPosition(new THREE.Vector3()).y : 0.95;
    h.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      const m = (mesh.material as THREE.MeshStandardMaterial).clone();
      const n = m.name.toLowerCase();
      // il glTF li segna trasparenti: opachi si disegnano nell'ordine giusto (niente bocca che si vede attraverso il viso)
      m.transparent = false;
      m.depthWrite = true;
      if (n.includes('suit')) {
        // casacca a tinta unita con lo stemma stampato davanti e dietro, pantaloni sotto (la stoffa tiene le pieghe)
        const neckY = this.bones.Neck ? this.bones.Neck.getWorldPosition(new THREE.Vector3()).y : pelvisY + 0.55;
        if (m.map) m.map = paintSuit(mesh.geometry, m.map, shirt, pants, pelvisY, neckY, assets.stemmi[r.id] ?? null);
        m.color.set(0xffffff);
        m.roughness = 0.85;
      } else if (n.includes('shoes')) {
        m.color.set(0x2a2a2a);
        m.roughness = 0.35;
      } else if (n.includes('body')) {
        pelleVera(m);
      } else if (n.includes('short02')) {
        capelliVeri(mesh, m); // mette sulla mesh un materiale opaco tutto suo
        return;
      } else if (n.includes('eyebrow') || n.includes('eyelash')) {
        m.transparent = true;
        m.alphaTest = 0.35;
        m.depthWrite = true;
      }
      mesh.material = m;
    });
    // dita chiuse a pugno (una volta sola, sulla posa di base), con il pollice che si chiude sulle altre dita:
    // lo fa lo scheletro preso dal Palio de Bastioli (stesse ossa). Se al modello mancasse qualche osso, pugno semplice.
    try {
      new Scheletro(h);
    } catch {
      for (const sd of ['l', 'r']) {
        for (const f of ['index', 'middle', 'ring', 'pinky', 'thumb']) {
          for (let k = 1; k <= 3; k++) {
            const b = findBone(h, `${f}_0${k}_${sd}`);
            const next = findBone(h, `${f}_0${Math.min(3, k + 1)}_${sd}`);
            if (!b) continue;
            h.updateMatrixWorld(true);
            const dir = k < 3 && next ? next.getWorldPosition(new THREE.Vector3()).sub(b.getWorldPosition(new THREE.Vector3())).normalize() : new THREE.Vector3(sd === 'l' ? 1 : -1, 0, 0);
            // in posa a T i palmi guardano in basso: le dita si piegano verso il basso
            const axis = dir.clone().cross(new THREE.Vector3(0, -1, 0)).normalize();
            rotateWorld(b, new THREE.Quaternion().setFromAxisAngle(axis, f === 'thumb' ? 0.45 : 1.1));
          }
        }
      }
    }
    // nocche dell'indice e del mignolo e punta del medio piegato: dicono dov'è il pugno (vedi pugno())
    for (const [sd, S] of [['l', 'L'], ['r', 'R']] as const) {
      for (const [k, n] of [['Index', 'index_01'], ['Pinky', 'pinky_01'], ['Middle', 'middle_03']] as const) {
        const b = findBone(h, `${n}_${sd}`);
        if (b) this.bones[`${k}.${S}`] = b;
      }
    }
    this.human = h;
    this.seat.add(h);
    h.updateMatrixWorld(true);
    this.basePose = [];
    h.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.basePose!.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]);
    });
    // casco
    const head = this.bones.Head;
    if (head) {
      const helmet = new THREE.Mesh(
        new THREE.SphereGeometry(0.122, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
        new THREE.MeshStandardMaterial({ color: r.id === 'osteria' ? '#161616' : r.secondary, roughness: 0.35, metalness: 0.25 }),
      );
      const hp = h.worldToLocal(head.getWorldPosition(new THREE.Vector3()));
      // il bordo appena sopra gli occhi, la calotta copre la testa fino in cima
      helmet.position.set(hp.x, hp.y + 0.058, hp.z - 0.012);
      helmet.scale.set(0.95, 1, 1.1);
      helmet.castShadow = true;
      h.add(helmet);
      h.updateMatrixWorld(true);
      head.attach(helmet);
    }
    this.applyPose();
  }

  /** Posa in sella del cavaliere realistico: bacino sulla sella, gambe nelle staffe (IK), piedi in avanti. */
  private applyRealPose(): void {
    const h = this.human!;
    for (const [o, pos, q, sc] of this.basePose!) {
      o.position.copy(pos);
      o.quaternion.copy(q);
      o.scale.copy(sc);
    }
    // bacino sulla sella
    h.position.set(0, 0, 0);
    this.seat.updateMatrixWorld(true);
    const hips = this.bones.Hips;
    if (hips) {
      const p = this.seat.worldToLocal(hips.getWorldPosition(new THREE.Vector3()));
      // le ginocchia assorbono quasi metà del su e giù della sella (al galoppo il cavaliere sta sulle staffe)
      const ammortizza = -this.sobbalzo * 0.45 * Math.min(1, this.lean / 0.25);
      h.position.set(-p.x - 0.09 * this.reach, -p.y + REAL_SEAT.hipY - 0.02 * this.reach + ammortizza, -p.z + REAL_SEAT.hipZ);
      h.updateMatrixWorld(true);
    }
    const S = REAL_SEAT;
    const toWorld = (x: number, y: number, z: number) => this.seat.localToWorld(new THREE.Vector3(x, y, z));
    const fwd = new THREE.Vector3(0, 0, 1).transformDirection(this.seat.matrixWorld);
    const down = new THREE.Vector3(0, -1, 0).transformDirection(this.seat.matrixWorld);
    for (const [sd, sx] of [['L', 1], ['R', -1]] as const) {
      const up = this.bones[`UpperLeg.${sd}`];
      const lo = this.bones[`LowerLeg.${sd}`];
      const ft = this.bones[`Foot.${sd}`];
      const ball = this.bones[`Ball.${sd}`];
      if (!up || !lo || !ft) continue;
      // scivolando giù le gambe si allungano; seduto a terra: ginocchia su, piedi avanti
      const tu = this.detached ? 1 - this.sitK : 0;
      const sk = this.sitK;
      const foot = new THREE.Vector3(sx * (S.footX + 0.05 * tu), S.footY - 0.12 * tu, S.footZ + 0.35 * tu).lerp(new THREE.Vector3(sx * 0.2, -0.02, 0.62), sk);
      const knee = new THREE.Vector3(sx * S.knee[0], S.knee[1] + 0.3 * tu, S.knee[2]).lerp(new THREE.Vector3(sx * 0.3, 0.9, 0.45), sk);
      twoBoneIK(up, lo, ft, toWorld(foot.x, foot.y, foot.z), toWorld(knee.x, knee.y, knee.z));
      // piede in avanti, punta un po' in su (tallone giù, come in staffa)
      if (ball) {
        const a = ft.getWorldPosition(new THREE.Vector3());
        const b = ball.getWorldPosition(new THREE.Vector3());
        const want = fwd.clone().addScaledVector(down, -0.12).normalize();
        rotateWorld(ft, new THREE.Quaternion().setFromUnitVectors(b.sub(a).normalize(), want));
      }
    }
  }

  /** Maniche lunghe, guanti e stivali alti attaccati alle ossa (seguono ogni movimento). */
  private dressRider(h: THREE.Object3D): void {
    const r = this.rione;
    const sleeve = r.id === 'pedicino' ? '#ffffff' : r.id === 'osteria' ? '#d0141f' : '#141414';
    const sleeveMat = new THREE.MeshStandardMaterial({ color: sleeve, roughness: 0.8 });
    const gloveMat = new THREE.MeshStandardMaterial({ color: r.id === 'pedicino' ? '#f4f4f4' : '#1a1a1a', roughness: 0.6 });
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.35, metalness: 0.1 });
    h.updateMatrixWorld(true);
    const along = (bone: THREE.Bone | undefined, next: THREE.Object3D | undefined, r0: number, r1: number, mat: THREE.Material, from = 0, to = 1) => {
      if (!bone || !next) return;
      const ws = bone.getWorldScale(new THREE.Vector3());
      const len = bone.getWorldPosition(new THREE.Vector3()).distanceTo(next.getWorldPosition(new THREE.Vector3()));
      const L = len * (to - from);
      const g = new THREE.CylinderGeometry(r1, r0, L, 10);
      g.translate(0, len * from + L / 2, 0);
      const m = new THREE.Mesh(g, mat);
      m.scale.set(1 / ws.x, 1 / ws.y, 1 / ws.z);
      m.castShadow = true;
      bone.add(m);
    };
    for (const sd of ['L', 'R']) {
      along(this.bones[`UpperArm.${sd}`], this.bones[`LowerArm.${sd}`], 0.058, 0.05, sleeveMat);
      along(this.bones[`LowerArm.${sd}`], this.bones[`Palm.${sd}`], 0.05, 0.042, sleeveMat, 0, 0.92);
      along(this.bones[`LowerLeg.${sd}`], this.bones[`Foot.${sd}`], 0.062, 0.056, bootMat, 0.05, 1);
      const palm = this.bones[`Palm.${sd}`];
      if (palm) {
        const ws = palm.getWorldScale(new THREE.Vector3());
        const glove = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), gloveMat);
        glove.scale.set(1 / ws.x, 1.2 / ws.y, 1 / ws.z);
        glove.position.set(0, 0.04 / ws.y, 0);
        palm.add(glove);
      }
    }
  }

  /** Riapplica la posa di base (seduto) + le correzioni POSE. Si può richiamare dopo aver cambiato POSE. */
  applyPose(): void {
    const h = this.human;
    if (!h) return;
    if (this.real) {
      this.applyRealPose();
      return;
    }
    // posa di base (seduto) memorizzata una volta: ogni chiamata riparte da lì, così le correzioni non si sommano
    if (!this.basePose) {
      if (this.humanMixer) this.humanMixer.setTime(SEAT.time);
      this.basePose = [];
      h.traverse((o) => {
        if ((o as THREE.Bone).isBone) this.basePose!.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]);
      });
    }
    for (const [o, pos, q, sc] of this.basePose) {
      o.position.copy(pos);
      o.quaternion.copy(q);
      o.scale.copy(sc);
    }
    // nel modello i piedi non sono figli degli stinchi (sono comandati a parte): li leghiamo agli stinchi
    h.updateMatrixWorld(true);
    const footRel: [THREE.Bone, THREE.Bone, THREE.Matrix4][] = [];
    for (const s of ['L', 'R']) {
      const shin = this.bones[`LowerLeg.${s}`];
      const foot = this.bones[`Foot.${s}`];
      if (shin && foot) footRel.push([shin, foot, shin.matrixWorld.clone().invert().multiply(foot.matrixWorld)]);
    }
    const d = THREE.MathUtils.degToRad;
    for (const [name, [x, y, z]] of Object.entries(POSE)) {
      const b = this.bones[name];
      if (!b || name.startsWith('Foot')) continue;
      b.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(d(x), d(y), d(z))));
    }
    h.updateMatrixWorld(true);
    for (const [shin, foot, rel] of footRel) {
      const target = shin.matrixWorld.clone().multiply(rel);
      const local = foot.parent!.matrixWorld.clone().invert().multiply(target);
      local.decompose(foot.position, foot.quaternion, foot.scale);
      const off = POSE[foot.name === THREE.PropertyBinding.sanitizeNodeName('Foot.L') ? 'Foot.L' : 'Foot.R'];
      if (off) foot.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(d(off[0]), d(off[1]), d(off[2]))));
    }
    // il bacino va appoggiato sulla sella
    h.position.set(0, 0, 0);
    this.seat.updateMatrixWorld(true);
    const hips = this.bones.Hips;
    if (hips) {
      const p = this.seat.worldToLocal(hips.getWorldPosition(new THREE.Vector3()));
      h.position.set(-p.x, -p.y + 0.12 + SEAT.y, -p.z + SEAT.z);
    }
  }

  private buildLances(): void {
    const steel = new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: 0.95, roughness: 0.18, envMapIntensity: 1.4 });
    // lancia degli anelli: asta di ferro scuro, sottile, punta d'acciaio
    {
      const { front, back } = LANCE.ferro;
      const g = this.lances.ferro;
      const iron = new THREE.MeshStandardMaterial({ color: 0x2b2d30, metalness: 0.7, roughness: 0.45 });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.016, front + back, 8), iron);
      shaft.rotation.x = Math.PI / 2;
      shaft.position.z = (front - back) / 2;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.16, 8), steel);
      tip.rotation.x = Math.PI / 2;
      tip.position.z = front + 0.06;
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.22, 8), new THREE.MeshStandardMaterial({ color: 0x3a2416 }));
      grip.rotation.x = Math.PI / 2;
      g.add(shaft, tip, grip);
    }
    // lancia di legno (Saracino e Scontro Diretto): grossa, dipinta a spirale, con il paramano a cono
    {
      const { front, back } = LANCE.legno;
      const g = this.lances.legno;
      const paint = new THREE.MeshStandardMaterial({ map: lanceTexture(this.rione), roughness: 0.55 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.042, front - 0.15, 12), paint);
      body.rotation.x = Math.PI / 2;
      body.position.z = 0.15 + (front - 0.15) / 2;
      const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.026, back, 10), new THREE.MeshStandardMaterial({ color: 0x5a3a20, roughness: 0.6 }));
      butt.rotation.x = Math.PI / 2;
      butt.position.z = -back / 2;
      const guard = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.26, 16, 1, true), new THREE.MeshStandardMaterial({ map: lanceTexture(this.rione), roughness: 0.5, side: THREE.DoubleSide }));
      guard.rotation.x = -Math.PI / 2; // la base del cono verso la mano
      guard.position.z = 0.17;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.12, 10), steel);
      tip.rotation.x = Math.PI / 2;
      tip.position.z = front + 0.04;
      g.add(body, butt, guard, tip);
    }
    for (const g of Object.values(this.lances)) {
      g.traverse((o) => (o.castShadow = true));
      this.lance.add(g);
    }
    this.lance.rotation.order = 'YXZ'; // prima l'imbardata, poi l'inclinazione
    this.seat.add(this.lance);
  }

  // ------------------------------------------------------------------ comandi

  /**
   * side: 1 = bersaglio a destra (anelli, lancia di ferro), −1 = a sinistra (Saracino e Scontro Diretto, lancia di legno).
   * La lancia è sempre nella mano destra: per i bersagli a sinistra passa sopra il collo del cavallo.
   */
  setLanceSide(side: number, kind: LanceKind = side > 0 ? 'ferro' : 'legno'): void {
    this.lanceSide = side;
    this.lanceKind = kind;
    this.lances.ferro.visible = kind === 'ferro';
    this.lances.legno.visible = kind === 'legno';
    this.aimTarget = null;
  }

  /** Punta la lancia verso un punto del mondo; null = posizione di riposo. */
  aimLanceAt(target: THREE.Vector3 | null): void {
    this.aimTarget = target ? target.clone() : null;
    this.orientLance();
  }

  /**
   * Quanto abbassare la lancia: 0 = in giro (alta in diagonale, punta verso sinistra),
   * 1 = pronta sul bersaglio. Il passaggio avviene in modo graduale e visibile.
   */
  setLanceLower(v: number): void {
    this.lowerTarget = Math.max(0, Math.min(1, v));
  }

  /** Andatura durante la caduta: zampe che scappano, poi distese a terra, poi di nuovo in piedi. */
  private fallHorseGait(): void {
    const t = this.fallT;
    const gal = this.actions.gallop;
    if (t < 2.9 && gal) {
      this.play('gallop');
      if (t < 0.55) {
        gal.timeScale = Math.max(0.5, this.fallSpeed / 13);
      } else {
        gal.timeScale = 0;
        gal.time = this.extendTime + (t < 2.2 ? Math.sin(t * 7) * 0.025 : 0);
      }
    } else {
      this.play('idle');
      const a = this.actions.idle;
      if (a && this.kind?.realistic) a.timeScale = 0;
    }
  }

  private orientLance(): void {
    if (this.detached) return;
    // la lancia ruota attorno all'impugnatura; nel colpo si spinge in avanti
    const thrust = this.thrustT > 0 ? Math.sin((1 - this.thrustT) * Math.PI) : 0;
    const k = this.aimTarget ? 1 : this.lower;
    const e = k * k * (3 - 2 * k); // arco morbido
    // in giro: mano più bassa e vicina al corpo, lancia alta in diagonale (punta in alto a sinistra)
    const carryPos = _v1.set(-0.17, 0.3, 0.16);
    this.lance.position.copy(carryPos).lerp(this.grip, e).add(_v3.set(-0.3 * this.reach, 0.04 * this.reach + 0.02 * thrust, 0.38 * this.reach + 0.36 * thrust));
    this.seat.updateMatrixWorld(true);
    const bob = Math.sin(this.gaitPhase * Math.PI * 2) * 0.03 * (1 - e);
    _q1.setFromEuler(new THREE.Euler(-1.02 + bob, 0.95, 0, 'YXZ'));
    if (this.aimTarget) {
      const local = this.seat.worldToLocal(this.aimTarget.clone()).sub(this.lance.position);
      _q2.setFromEuler(new THREE.Euler(-Math.atan2(local.y, Math.hypot(local.x, local.z)), Math.atan2(local.x, local.z), 0, 'YXZ'));
    } else if (this.lanceKind === 'ferro') {
      _q2.setFromEuler(new THREE.Euler(-0.18, 0.08, 0, 'YXZ')); // pronta: quasi orizzontale, verso gli anelli a destra
    } else {
      _q2.setFromEuler(new THREE.Euler(-0.1, this.lanceSide < 0 ? 0.32 : -0.12, 0, 'YXZ')); // in resta verso sinistra
    }
    this.lance.quaternion.copy(_q1).slerp(_q2, e);
  }

  /** Fase attuale della falcata (0…1). */
  get stridePhase(): number {
    return this.gaitPhase;
  }

  /** Materiali del mantello con il loro colore di partenza (per cambiare cavallo senza rifare il modello). */
  private coatMats: { mat: THREE.MeshStandardMaterial; base: THREE.Color }[] = [];
  /** Criniera e coda del cavallo realistico. */
  private maneMat: THREE.MeshLambertMaterial | null = null;

  /** Prepara il mantello del cavallo: materiali propri, poi il colore del cavallo scelto. */
  private tintCoat(model: THREE.Object3D): void {
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || Array.isArray(m.material)) return;
      const orig = m.material as THREE.MeshStandardMaterial;
      // il mantello vero (pelo con velo di luce); finimenti e occhi restano com'erano
      const mat = this.kind?.realistic && orig.name === 'horse_coat' ? mantelloVero(orig) : orig.clone();
      m.material = mat;
      this.coatMats.push({ mat, base: mat.color.clone() });
    });
    this.applyCoat();
  }

  /** Colore del mantello del cavallo che monta ora il rione (baio, sauro, morello, grigio…). */
  applyCoat(): void {
    const [r, g, b] = horseOf(this.rione.id as RioneId).tint;
    const t = new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace); // valori pensati in sRGB
    for (const { mat, base } of this.coatMats) mat.color.copy(base).multiply(t);
    // crini: neri per bai, morelli e isabella; nei sauri dello stesso colore del mantello, un po' più chiari
    const sauro = r > 1 && b < 0.8;
    this.maneMat?.color.set(sauro ? new THREE.Color().setRGB(r * 0.42, g * 0.26, b * 0.16, THREE.SRGBColorSpace) : CRINI_SCURI);
  }

  /** Posizione nel mondo della punta della lancia. */
  lanceTipWorld(): THREE.Vector3 {
    return this.lance.localToWorld(new THREE.Vector3(0, 0, LANCE[this.lanceKind].front));
  }

  /** Colpo di lancia (spinta in avanti del braccio). */
  thrust(): void {
    this.thrustT = 1;
  }

  /** Esultanza: braccio sinistro alzato per un attimo. */
  cheer(): void {
    this.cheerT = 1.6;
  }

  /** Inclinazione in curva (radianti, positivo = verso destra). */
  setBank(rad: number): void {
    this.bankTarget = rad;
  }

  /**
   * Caduta per scivolata: il cavallo perde le zampe verso l'interno della curva (side = +1 sua sinistra,
   * −1 sua destra), va giù sul fianco e scivola un po'; il cavaliere scende con lui, si stacca a terra
   * e resta seduto, disperato. Dopo un paio di secondi il cavallo si rialza.
   */
  fall(side: number, speed: number): void {
    if (this.fallT >= 0) return;
    this.fallT = 0;
    this.fallDir = side;
    this.fallSpeed = speed;
    this.bankAtFall = this.bank;
    this.detached = false;
    this.landAt = -1;
    this.sitK = 0;
    this.extendTime = this.findExtendedTime();
  }

  /** Cerca nel galoppo l'istante con le zampe più distese (anteriori avanti, posteriori indietro). */
  private findExtendedTime(): number {
    const a = this.actions.gallop;
    const model = this.modello ?? this.root.children[0];
    if (!a || !this.mixer || !model) return 0;
    const front = findBone(model, 'DEF-forearm.L.001') ?? findBone(model, 'DEF-forearm.L');
    const hind = findBone(model, 'DEF-thigh.L.001') ?? findBone(model, 'DEF-thigh.L');
    if (!front || !hind) return 0;
    const saveT = a.time;
    const saveS = a.timeScale;
    const saveW = a.getEffectiveWeight();
    a.enabled = true;
    a.setEffectiveWeight(1);
    let best = 0;
    let bestD = -1;
    const dur = a.getClip().duration;
    const v1 = new THREE.Vector3();
    const v2 = new THREE.Vector3();
    for (let i = 0; i < 24; i++) {
      a.time = (dur * i) / 24;
      this.mixer.update(0);
      this.root.updateMatrixWorld(true);
      const d = this.root.worldToLocal(front.getWorldPosition(v1)).z - this.root.worldToLocal(hind.getWorldPosition(v2)).z;
      if (d > bestD) {
        bestD = d;
        best = a.time;
      }
    }
    a.time = saveT;
    a.timeScale = saveS;
    a.setEffectiveWeight(saveW);
    return best;
  }

  /** Il cavaliere scivola giù dalla sella: da qui in poi si muove per conto suo (e la lancia gli sfugge). */
  private detach(): void {
    this.detached = true;
    this.root.updateMatrixWorld(true);
    const rq = this.root.getWorldQuaternion(new THREE.Quaternion());
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(rq);
    fwd.y = 0;
    fwd.normalize();
    const left = new THREE.Vector3(-fwd.z, 0, fwd.x); // sinistra del cavallo sul piano
    const up = new THREE.Vector3(0, 1, 0);
    const heading = Math.atan2(fwd.x, fwd.z);
    const f = this.fly;
    const sp = this.fallSpeed * 0.55;
    this.seat.getWorldPosition(f.seat.p);
    this.seat.getWorldQuaternion(f.seat.q);
    f.seat.v.copy(fwd).multiplyScalar(sp).addScaledVector(left, this.fallDir * 0.9).addScaledVector(up, 0.3);
    f.seat.w.copy(fwd).multiplyScalar(-this.fallDir * 1.2);
    // seduto a terra, girato un po' verso il cavallo
    f.seat.lie.setFromAxisAngle(up, heading - this.fallDir * 0.6);
    f.seat.landed = false;
    this.lance.getWorldPosition(f.lance.p);
    this.lance.getWorldQuaternion(f.lance.q);
    f.lance.v.copy(fwd).multiplyScalar(sp * 1.1).addScaledVector(left, this.fallDir * 1.4).addScaledVector(up, 1.0);
    f.lance.w.set(Math.random() * 3 - 1.5, Math.random() * 4 - 2, Math.random() * 3 - 1.5);
    f.lance.lie.setFromAxisAngle(up, heading + Math.random() * 1.2 - 0.6);
    f.lance.landed = false;
    for (const st of this.stirrups) st.strap.visible = st.iron.visible = false;
    for (const r of this.reins) r.visible = false;
  }

  private footfalls = 0;

  /** Zoccoli che hanno toccato terra dall'ultima chiamata. */
  takeFootfalls(): number {
    const n = this.footfalls;
    this.footfalls = 0;
    return n;
  }

  /** Cavallo realistico (per il riuso: se cambia la grafica serve un cavaliere nuovo). */
  get realisticHorse(): boolean {
    return !!this.kind?.realistic;
  }

  /** Come nuovo: per riusare lo stesso cavaliere in un'altra corsa. */
  resetAll(): void {
    this.resetFall();
    this.reach = 0;
    this.reachTarget = 0;
    this.rear = 0;
    this.lower = 0;
    this.lowerTarget = 0;
    this.thrustT = 0;
    this.cheerT = 0;
    this.bank = 0;
    this.bankTarget = 0;
    this.aimTarget = null;
    this.root.rotation.set(0, 0, 0);
    this.root.position.set(0, 0, 0);
  }

  /** Rimette tutto a posto dopo una caduta (nuova prova). */
  resetFall(): void {
    if (this.fallT < 0) return;
    this.fallT = -1;
    this.fallLift = 0;
    this.fallYaw = 0;
    this.detached = false;
    this.sitK = 0;
    this.landAt = -1;
    this.bank = this.bankTarget = 0;
    this.seat.position.copy(this.seatHome.p);
    this.seat.quaternion.copy(this.seatHome.q);
    for (const st of this.stirrups) st.strap.visible = st.iron.visible = true;
    for (const r of this.reins) r.visible = true;
  }

  get fallen(): boolean {
    return this.fallT >= 0;
  }

  /** Secondi passati dall'inizio della caduta (−1 se non si è caduti). */
  get fallTime(): number {
    return this.fallT;
  }

  /** Un corpo che vola (cavaliere o lancia): gravità, rotazione, atterraggio; poi resta disteso. */
  private flyStep(b: typeof this.fly.seat, dt: number, groundY: number, slerpTo: number): void {
    if (!b.landed) {
      b.v.y -= 9.81 * dt;
      b.p.addScaledVector(b.v, dt);
      const ang = b.w.length() * dt;
      if (ang > 0) b.q.premultiply(new THREE.Quaternion().setFromAxisAngle(b.w.clone().normalize(), ang));
      // in volo si avvicina alla posa "disteso" (così atterra sdraiato)
      b.q.slerp(b.lie, Math.min(1, dt * slerpTo));
      if (b.p.y <= groundY && b.v.y < 0) {
        b.landed = true;
        b.p.y = groundY;
        b.v.y = 0;
      }
    } else {
      // scivola un po' sulla sabbia
      b.v.multiplyScalar(Math.max(0, 1 - dt * 3));
      b.p.addScaledVector(b.v, dt);
      b.q.slerp(b.lie, Math.min(1, dt * 6));
    }
  }

  /** Mette un oggetto nella posa del mondo indicata, qualunque sia il suo genitore. */
  private placeWorld(o: THREE.Object3D, p: THREE.Vector3, q: THREE.Quaternion): void {
    const parent = o.parent!;
    parent.updateMatrixWorld(true);
    const m = new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1));
    m.premultiply(parent.matrixWorld.clone().invert());
    m.decompose(o.position, o.quaternion, new THREE.Vector3());
    o.updateMatrixWorld(true);
  }

  /** Impennata o scalpitio (0 = fermo, 1 = impennato): il cavallo nervoso alza il davanti. */
  rear = 0;
  /** Allungo verso destra (0…1): busto sporto di lato, bacino che scivola, braccio della lancia tutto disteso. */
  private reach = 0;
  private reachTarget = 0;
  setReach(on: boolean): void {
    this.reachTarget = on ? 1 : 0;
  }

  private poseHeading = 0;

  /**
   * Dove sono gli occhi del cavaliere (per la visuale in soggettiva): un po' davanti al viso,
   * così il casco non copre la vista. Senza osso della testa si stima dall'altezza della sella.
   */
  eyePosition(out: THREE.Vector3): THREE.Vector3 {
    const h = this.poseHeading;
    const head = this.bones.Head;
    if (head) {
      head.getWorldPosition(out);
      out.y += 0.1;
    } else {
      out.copy(this.root.position);
      out.y += 2.55;
    }
    out.x += Math.cos(h) * 0.22;
    out.z += Math.sin(h) * 0.22;
    return out;
  }

  setPose(x: number, z: number, heading: number, yawExtra = 0): void {
    this.poseHeading = heading;
    // impennandosi ruota sulle zampe posteriori: il davanti sale, il dietro resta a terra
    this.root.position.set(x, this.fallLift + this.rear * 0.38, z);
    this.root.rotation.y = yawFor(heading) + yawExtra + this.fallYaw;
    this.root.rotation.z = this.bank;
    this.root.rotation.x = -this.rear * 0.5;
  }

  private play(name: string): void {
    if (name === this.current || !this.actions[name]) return;
    const next = this.actions[name];
    next.reset().play();
    const prev = this.actions[this.current];
    if (prev) {
      // il nuovo passo parte dallo stesso punto della falcata: niente salto nel cambio di andatura
      const dp = prev.getClip().duration;
      if (dp > 0 && this.current !== 'idle') next.time = ((prev.time % dp) / dp) * next.getClip().duration;
      next.crossFadeFrom(prev, this.current === 'canter' || name === 'canter' ? 0.35 : 0.25, false);
    }
    this.current = name;
  }

  /** Avanza l'animazione: gdt = tempo di gioco (rallenta al rallentatore). */
  /** Anelli infilati sulla lancia: scivolano verso la mano e restano lì, oscillando un po'. */
  private readonly threaded: { m: THREE.Object3D; z: number; to: number; v: number; t: number; drop: number }[] = [];

  /** Anello preso: si infila sulla punta della lancia (r = raggio, per appoggiarlo sull'asta). */
  threadRing(m: THREE.Object3D, r: number, fermo = false): void {
    m.removeFromParent();
    const to = 0.62 + this.threaded.length * 0.07;
    const z = fermo ? to : LANCE[this.lanceKind].front - 0.02;
    m.position.set(0, 0, z);
    m.rotation.set(0, 0, 0);
    m.visible = true;
    this.lance.add(m);
    // fermo: già appoggiato vicino alla mano (rimesso dopo un replay)
    this.threaded.push({ m, z, to, v: fermo ? 0.5 : 3.2, t: fermo ? 10 : 0, drop: Math.max(0, r - 0.014) });
  }

  /** Toglie gli anelli dalla lancia (nuova corsa). */
  clearThreaded(): void {
    for (const k of this.threaded) k.m.removeFromParent();
    this.threaded.length = 0;
  }

  private updateThreaded(dt: number): void {
    for (const k of this.threaded) {
      k.t += dt;
      // scivola indietro per lo slancio del colpo, poi si ferma vicino alla mano
      k.z = Math.max(k.to, k.z - k.v * dt);
      k.v = Math.max(0.5, k.v - 2.6 * dt);
      // mentre scivola si appoggia sull'asta (cade sotto di lei) e dondola sempre meno
      const sag = Math.min(1, k.t * 6);
      const sw = 0.35 * Math.exp(-k.t * 1.4) * Math.sin(k.t * 13) + 0.05 * Math.sin(k.t * 7.5);
      k.m.position.set(0, -k.drop * sag, k.z);
      k.m.rotation.set(sw, 0.12 * Math.exp(-k.t * 2) * Math.sin(k.t * 9), 0);
    }
  }

  update(gdt: number, speed: number): void {
    if (this.threaded.length) this.updateThreaded(gdt);
    // andatura in base alla velocità (il cavallo realistico ha passo, trotto, canter e galoppo)
    const real = this.kind?.realistic;
    if (this.fallT >= 0) this.fallHorseGait();
    else if (speed < 0.4) this.play('idle');
    else if (speed < 3) this.play('walk');
    else if (speed < 6) this.play('trot');
    else if (speed < 9.5) this.play('canter');
    else this.play('gallop');
    const a = this.actions[this.current];
    if (a && this.fallT < 0) {
      const refs: Record<string, number> = real
        ? { walk: 1.7, trot: 4, canter: 8, gallop: 13 }
        : { walk: 2.2, trot: 2.2, canter: 10, gallop: 10 };
      a.timeScale = this.current === 'idle' ? (real ? 0 : 1) : speed / (refs[this.current] ?? 10);
    }
    this.mixer?.update(gdt);
    if (this.corpo && this.fallT < 0) this.correggiGaloppo(gdt, speed);
    const prevPhase = this.gaitPhase;
    if (a && a.getClip().duration > 0) this.gaitPhase = a.time / a.getClip().duration;
    // appoggi degli zoccoli (quattro per falcata): servono per il suono
    if (speed > 1.5) {
      for (const b of [0.02, 0.2, 0.52, 0.7]) {
        const crossed = prevPhase <= this.gaitPhase ? prevPhase < b && this.gaitPhase >= b : prevPhase < b || this.gaitPhase >= b;
        if (crossed) this.footfalls++;
      }
    }
    // la sella segue la schiena del cavallo (su e giù e beccheggio)
    if (this.backBones) {
      const now = this.readBack();
      // a ogni falcata si ricorda in che fase la schiena è più alta
      if (this.gaitPhase < prevPhase - 0.5) {
        if (this.cycleMaxY > -Infinity) this.calmPhase = this.cycleMaxPhase;
        this.cycleMaxY = -Infinity;
      }
      if (now.y > this.cycleMaxY) {
        this.cycleMaxY = now.y;
        this.cycleMaxPhase = this.gaitPhase;
      }
      this.sobbalzo = now.y - this.backRest.y;
      this.saddlePivot.position.y = this.height + this.sobbalzo;
      this.saddlePivot.rotation.x = -(now.pitch - this.backRest.pitch) * 0.8;
    }
    // inclinazione in curva (cavallo e cavaliere insieme), arrivo graduale
    const k = 1 - Math.exp(-gdt * 4);
    if (this.fallT >= 0) {
      // scivolata: giù sul fianco interno in 0,6 s, a terra, poi si rialza (sollevato quanto serve per non entrare nella sabbia)
      this.fallT += gdt;
      const t = this.fallT;
      const down = -this.fallDir * 1.4; // rotazione z negativa = verso la sinistra del cavallo
      let roll = 0;
      if (t < 0.6) {
        const u = t / 0.6;
        roll = this.bankAtFall + (down - this.bankAtFall) * u * u; // sempre più veloce: le zampe vanno via
      } else if (t < 2.9) {
        roll = down + (t < 2.3 ? Math.sin(t * 6) * 0.025 : 0); // a terra scalcia un poco
      } else if (t < 4.1) {
        const u = (t - 2.9) / 1.2;
        roll = down * (1 - u * u * (3 - 2 * u)); // si rialza
      }
      this.bank = roll;
      this.fallLift = 0.34 * Math.sin(Math.abs(roll));
      this.fallYaw = this.fallDir * 0.35 * Math.min(1, t / 0.7);
      this.root.position.y = this.fallLift;
      if (!this.detached && t > 0.5) this.detach();
      if (this.detached && this.landAt < 0 && this.fly.seat.landed) this.landAt = t;
      if (this.landAt >= 0) this.sitK = Math.min(1, Math.max(0, (t - this.landAt - 0.25) / 0.9));
    } else {
      this.bank += (this.bankTarget - this.bank) * k;
    }
    this.root.rotation.z = this.bank;
    // busto: più chino in avanti quando si va forte
    this.lean += (Math.min(1, speed / 14) * 0.32 - this.lean) * k;
    this.thrustT = Math.max(0, this.thrustT - gdt * 2.2);
    // mentre prende la mira il cavaliere si raccoglie in avanti; dopo il colpo si raddrizza
    this.prep += ((this.aimTarget && this.thrustT === 0 ? 1 : 0) - this.prep) * Math.min(1, gdt * (this.aimTarget ? 3 : 2));
    // la lancia scende (o risale) con un movimento di circa mezzo secondo
    this.lower += (this.lowerTarget - this.lower) * Math.min(1, gdt * 3.2);
    this.reach += (this.reachTarget - this.reach) * Math.min(1, gdt * 7);
    if (this.tackSway) {
      this.tackSway.phase.value = this.gaitPhase;
      this.tackSway.speed.value = Math.min(1, speed / 14);
    }
    this.cheerT = Math.max(0, this.cheerT - gdt);
    this.root.updateMatrixWorld(true);
    this.orientLance();
    if (this.detached) {
      // cavaliere e lancia a terra: scivolano un po' sulla sabbia e si fermano
      const f = this.fly;
      this.flyStep(f.seat, gdt, 0.03, 2.5);
      this.placeWorld(this.seat, f.seat.p, f.seat.q);
      this.flyStep(f.lance, gdt, 0.04, 3);
      this.placeWorld(this.lance, f.lance.p, f.lance.q);
    }
    this.animateRider(speed);
    if (!this.detached) this.updateTack();
  }

  /**
   * Il cavaliere vivo: parte dalla posa in sella, poi
   * - il busto si china in avanti con la velocità e ammortizza il galoppo,
   * - la testa resta stabile (lo sguardo non balla),
   * - la mano destra va sull'impugnatura della lancia, la sinistra sulle redini (o in alto quando esulta).
   */
  private animateRider(speed: number): void {
    if (!this.human) return;
    this.applyPose();
    const seatQ = this.seat.getWorldQuaternion(new THREE.Quaternion());
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(seatQ); // asse attorno a cui ci si china in avanti
    const absorb = speed > 5 ? Math.sin(this.gaitPhase * Math.PI * 2) * 0.05 * Math.min(1, speed / 12) : 0;
    const base = this.real ? REAL_SEAT.lean : 0;
    const sk = this.sitK;
    const torso = this.real ? this.bones.Spine : this.bones.Torso;
    // seduto e disperato: busto piegato in avanti, testa bassa che dondola
    // colpo: affondo in avanti con il busto, poi un piccolo rinculo all'indietro
    const tp = 1 - this.thrustT;
    const lunge = this.thrustT > 0 ? Math.sin(Math.min(1, tp * 1.6) * Math.PI) * 0.2 - (tp > 0.62 ? Math.sin(((tp - 0.62) / 0.38) * Math.PI) * 0.06 : 0) : 0;
    if (torso) rotateWorld(torso, new THREE.Quaternion().setFromAxisAngle(right, base + this.lean * (1 - sk) + absorb + sk * 0.5 + this.reach * 0.15 + (this.prep * 0.1 + lunge) * (1 - sk)));
    if (torso && this.reach > 0.01) {
      // ruotando attorno all'asse "avanti" della sella il busto si inclina verso destra
      const fwdAx = new THREE.Vector3(0, 0, 1).applyQuaternion(seatQ);
      rotateWorld(torso, new THREE.Quaternion().setFromAxisAngle(fwdAx, this.reach * 0.42));
    }
    const neck = this.bones.Neck;
    const pitch = this.saddlePivot.rotation.x;
    if (neck) {
      rotateWorld(neck, new THREE.Quaternion().setFromAxisAngle(right, -(base + this.lean + absorb + pitch) * 0.75 * (1 - sk) + sk * 0.3));
      if (sk > 0) {
        const upAx = new THREE.Vector3(0, 1, 0).applyQuaternion(seatQ);
        rotateWorld(neck, new THREE.Quaternion().setFromAxisAngle(upAx, Math.sin(this.fallT * 2.2) * 0.25 * sk));
      }
    }
    // braccia
    const toWorld = (x: number, y: number, z: number) => this.seat.localToWorld(new THREE.Vector3(x, y, z));
    // il polso del modello realistico sta qualche centimetro dietro e sotto l'impugnatura
    const gripW = this.lance.localToWorld(this.real ? new THREE.Vector3(0.02, -0.04, -0.08) : new THREE.Vector3(0, 0, 0));
    const uR = this.bones['UpperArm.R'];
    const lR = this.bones['LowerArm.R'];
    const pR = this.bones['Palm.R'];
    // a terra: prima le mani avanti per ripararsi, poi le mani sul casco (disperato)
    const head = this.bones.Head;
    const seatRight = new THREE.Vector3(-1, 0, 0).applyQuaternion(seatQ);
    const seatUp = new THREE.Vector3(0, 1, 0).applyQuaternion(seatQ);
    const handOnHead = (s: number) =>
      head ? head.getWorldPosition(new THREE.Vector3()).addScaledVector(seatRight, s * 0.14).addScaledVector(seatUp, 0.1) : toWorld(-s * 0.14, 1.0, 0.1);
    const ground = (s: number) => toWorld(-s * 0.28, 0.3, 0.5).lerp(handOnHead(s), sk);
    if (uR && lR && pR) {
      if (this.detached) twoBoneIK(uR, lR, pR, ground(1), toWorld(-0.6, 0.7, 0.35));
      else {
        const pole = toWorld(-0.55, 0.3, -0.25);
        twoBoneIK(uR, lR, pR, gripW, pole);
        // l'asta passa proprio dentro il pugno: si gira il polso lungo l'asta, si misura quanto il pugno ne è lontano
        // e si sposta la mano di altrettanto (due passate bastano)
        if (this.real) {
          const asta = this.lance.getWorldPosition(new THREE.Vector3());
          const verso = new THREE.Vector3(0, 0, 1).applyQuaternion(this.lance.getWorldQuaternion(new THREE.Quaternion()));
          for (let k = 0; k < 2; k++) {
            this.giraPugno('R', verso);
            const f = this.pugno('R');
            if (!f) break;
            const sullAsta = asta.clone().addScaledVector(verso, f.clone().sub(asta).dot(verso));
            twoBoneIK(uR, lR, pR, pR.getWorldPosition(new THREE.Vector3()).add(sullAsta.sub(f)), pole);
          }
          this.giraPugno('R', verso);
        }
      }
    }
    const uL = this.bones['UpperArm.L'];
    const lL = this.bones['LowerArm.L'];
    const pL = this.bones['Palm.L'];
    if (uL && lL && pL) {
      const c = Math.min(1, this.cheerT / 0.4) * (this.cheerT > 0 ? 1 : 0);
      const reins = new THREE.Vector3(0.08, 0.34 + this.lean * 0.1, 0.4 + this.lean * 0.15);
      const up = new THREE.Vector3(0.3, 1.1, 0.05);
      if (this.detached) {
        twoBoneIK(uL, lL, pL, ground(-1), toWorld(0.6, 0.7, 0.35));
      } else {
        const t = reins.lerp(up, c).lerp(new THREE.Vector3(0.02, 0.2, 0.28), this.reach * 0.8);
        twoBoneIK(uL, lL, pL, toWorld(t.x, t.y, t.z), toWorld(0.55, 0.3 + c * 0.6, -0.25));
        // le redini entrano nel pugno dal lato del mignolo ed escono verso la bocca del cavallo
        const f = this.real && this.horseHead ? this.pugno('L') : null;
        if (f && c < 0.5) this.giraPugno('L', this.horseHead!.getWorldPosition(new THREE.Vector3()).sub(f).normalize(), 0.8);
      }
    }
  }

  /** Dov'è il pugno nel mondo: fra le nocche, verso la punta del medio piegato. null se al modello mancano le dita. */
  private pugno(lato: 'L' | 'R'): THREE.Vector3 | null {
    const [i, p, m, w] = ['Index', 'Pinky', 'Middle', 'Palm'].map((k) => this.bones[`${k}.${lato}`]);
    if (!i || !p || !m || !w) return null;
    const v = i.getWorldPosition(new THREE.Vector3()).add(p.getWorldPosition(_v1)).multiplyScalar(0.5);
    return v.lerp(m.getWorldPosition(_v1), 0.45).lerp(w.getWorldPosition(_v1), 0.12);
  }

  /** Gira il polso perché ciò che la mano stringe (asta o redini) attraversi il pugno lungo "verso", dal mignolo all'indice. */
  private giraPugno(lato: 'L' | 'R', verso: THREE.Vector3, peso = 1): void {
    const [i, p, w] = ['Index', 'Pinky', 'Palm'].map((k) => this.bones[`${k}.${lato}`]);
    if (!i || !p || !w) return;
    const asse = i.getWorldPosition(new THREE.Vector3()).sub(p.getWorldPosition(_v1)).normalize();
    rotateWorld(w, new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(asse, verso), peso));
  }

  /** Staffe sotto i piedi e redini tra la bocca del cavallo e la mano sinistra. */
  private updateTack(): void {
    const toRoot = (v: THREE.Vector3) => this.root.worldToLocal(v);
    for (const st of this.stirrups) {
      const foot = this.bones[st.side < 0 ? 'Foot.R' : 'Foot.L'];
      // a destra del cavaliere = −X locale: il piede destro sta sul lato −X
      const fp = foot ? toRoot(foot.getWorldPosition(new THREE.Vector3())) : new THREE.Vector3(st.side * 0.3, this.height - 0.75, 0);
      const iron = fp.clone().add(new THREE.Vector3(0, -0.06, 0.02));
      st.iron.position.copy(iron);
      st.iron.rotation.set(Math.PI, 0, 0);
      const top = new THREE.Vector3(Math.sign(fp.x || st.side) * 0.24, this.height - 0.02, -0.08);
      stretch(st.strap, top, iron.clone().add(new THREE.Vector3(0, 0.06, 0)), 0.012);
    }
    if (this.horseHead) {
      const mouth = toRoot(this.horseHead.localToWorld(new THREE.Vector3(0, 0, 0)));
      const palm = this.bones['Palm.L'];
      // le redini finiscono dentro il pugno (non al polso)
      const pugno = this.pugno('L');
      const hand = pugno ? toRoot(pugno) : palm ? toRoot(palm.getWorldPosition(new THREE.Vector3())) : new THREE.Vector3(0.1, this.height + 0.4, 0.4);
      this.reins.forEach((rein, i) => {
        const side = i === 0 ? 1 : -1;
        stretch(rein, mouth.clone().add(new THREE.Vector3(side * 0.08, -0.12, 0.12)), hand, 0.008);
      });
    }
  }
}

/** Copia in scala di grigi (e un po' schiarita) di una texture: serve a ricolorare la stoffa tenendo le pieghe. */
export function greyTexture(tex: THREE.Texture): THREE.Texture {
  const img = tex.image as CanvasImageSource & { width: number; height: number };
  if (!img || !img.width) return tex;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height);
  const a = d.data;
  for (let i = 0; i < a.length; i += 4) {
    const l = 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2];
    const v = Math.min(255, 70 + l * 0.9);
    a[i] = a[i + 1] = a[i + 2] = v;
  }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.flipY = tex.flipY;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = tex.wrapS;
  t.wrapT = tex.wrapT;
  return t;
}

/**
 * Stoffa del cavaliere ridipinta: ogni triangolo nel colore della casacca (sopra la vita) o dei pantaloni,
 * poi le pieghe originali in "moltiplica", poi lo stemma sul petto e sulla schiena.
 * Lo stemma è orientato studiando come la stoffa è distesa nella texture (le coordinate UV).
 */
export function paintSuit(
  geo: THREE.BufferGeometry, tex: THREE.Texture, shirt: string, pants: string, waistY: number, neckY: number, stemma: HTMLImageElement | null,
): THREE.Texture {
  const img = tex.image as CanvasImageSource & { width: number; height: number };
  if (!img || !img.width) return tex;
  const W = img.width;
  const H = img.height;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const idx = geo.index;
  const tri = (k: number) => (idx ? idx.getX(k) : k);
  const n = idx ? idx.count : pos.count;
  g.fillStyle = pants;
  g.fillRect(0, 0, W, H);
  g.lineJoin = 'round';
  g.lineWidth = 3;
  for (let k = 0; k < n; k += 3) {
    const a = tri(k), b = tri(k + 1), d = tri(k + 2);
    const y = (pos.getY(a) + pos.getY(b) + pos.getY(d)) / 3;
    const col = y > waistY + 0.07 ? shirt : pants;
    g.fillStyle = col;
    g.strokeStyle = col;
    g.beginPath();
    g.moveTo(uv.getX(a) * W, uv.getY(a) * H);
    g.lineTo(uv.getX(b) * W, uv.getY(b) * H);
    g.lineTo(uv.getX(d) * W, uv.getY(d) * H);
    g.closePath();
    g.fill();
    g.stroke();
  }
  // pieghe della stoffa
  const grey = greyTexture(tex).image as HTMLCanvasElement;
  g.globalCompositeOperation = 'multiply';
  g.drawImage(grey, 0, 0, W, H);
  g.globalCompositeOperation = 'source-over';
  // stemma: davanti (z > 0) e dietro (z < 0), al centro del petto
  if (stemma) {
    const y0 = waistY + 0.2;
    const y1 = neckY - 0.08;
    for (const side of [1, -1]) {
      // piano che lega (x, y) del corpo alle coordinate (u, v) della texture, stimato sui vertici del petto
      const pts: [number, number, number, number][] = [];
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        if (y > y0 && y < y1 && Math.abs(x) < 0.11 && z * side > 0.03) pts.push([x, y, uv.getX(i), uv.getY(i)]);
      }
      const fit = fitPlane(pts);
      if (!fit) continue;
      const cx = 0;
      const cy = (y0 + y1) / 2 + 0.03;
      const wM = 0.15; // larghezza dello stemma in metri
      const hM = wM * (stemma.height / stemma.width);
      // angolo in alto a sinistra visto da chi guarda (davanti: destra = +x; dietro: destra = −x)
      const tlx = cx - (side * wM) / 2;
      const tly = cy + hM / 2;
      const s = wM / stemma.width;
      const [au, bu, cu] = fit.u;
      const [av, bv, cv] = fit.v;
      g.save();
      g.setTransform(
        au * side * s * W, av * side * s * H, // un pixel dell'immagine verso destra
        -bu * s * W, -bv * s * H, // un pixel verso il basso
        (au * tlx + bu * tly + cu) * W, (av * tlx + bv * tly + cv) * H,
      );
      g.drawImage(stemma, 0, 0);
      g.restore();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.flipY = tex.flipY;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = tex.wrapS;
  t.wrapT = tex.wrapT;
  t.anisotropy = 4;
  return t;
}

/** Minimi quadrati: u = a·x + b·y + c e v = a'·x + b'·y + c' sui punti (x, y, u, v). */
function fitPlane(pts: [number, number, number, number][]): { u: [number, number, number]; v: [number, number, number] } | null {
  if (pts.length < 6) return null;
  let sxx = 0, sxy = 0, syy = 0, sx = 0, sy = 0;
  const n = pts.length;
  for (const [x, y] of pts) {
    sxx += x * x; sxy += x * y; syy += y * y; sx += x; sy += y;
  }
  const M = new THREE.Matrix3().set(sxx, sxy, sx, sxy, syy, sy, sx, sy, n);
  if (Math.abs(M.determinant()) < 1e-12) return null;
  const inv = M.clone().invert();
  const solve = (k: 2 | 3): [number, number, number] => {
    let bx = 0, by = 0, b1 = 0;
    for (const p of pts) {
      bx += p[0] * p[k]; by += p[1] * p[k]; b1 += p[k];
    }
    const r = new THREE.Vector3(bx, by, b1).applyMatrix3(inv);
    return [r.x, r.y, r.z];
  };
  return { u: solve(2), v: solve(3) };
}

// ------------------------------------------------------------------ riuso dei cavalieri
// Preparare cavallo, cavaliere, sella e casacca dipinta costa qualche decimo di secondo (sul telefono anche di più):
// si fa una volta sola per rione, poi a ogni corsa si riprende quello già pronto.

const riderPool: Rider[] = [];
const realisticNow = () => !!(horseSettings.realistic && assets.horseReal);

export function acquireRider(r: Rione): Rider {
  const want = realisticNow();
  const i = riderPool.findIndex((x) => x.rione.id === r.id && x.realisticHorse === want);
  if (i >= 0) {
    const x = riderPool.splice(i, 1)[0];
    x.resetAll();
    x.applyCoat(); // il rione può montare un altro cavallo rispetto all'ultima volta
    return x;
  }
  return new Rider(r);
}

export function releaseRider(x: Rider): void {
  x.clearThreaded();
  x.root.removeFromParent();
  if (!riderPool.includes(x)) riderPool.push(x);
}

/** Quanti cavalieri pronti ci sono per questo rione (per prepararli in anticipo nel menu). */
export function pooledRiders(id: string): number {
  const want = realisticNow();
  return riderPool.filter((x) => x.rione.id === id && x.realisticHorse === want).length;
}
