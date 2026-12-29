// Il campo di giostra di Valfabbrica in 3D.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DIAG, FINAL_PATH, LANE_HALF, RAIL_HALF, STEP, finalPoint } from '../finalpath';
import { RIONI } from '../rioni';
import { RING_SPECS } from '../rules';
import { LANE_IN, L, R, RAIL_OUT, S, S_MOSSA, S_RINGS, S_SAR, makeFlags, trackPoint } from '../track';
import { seeded } from '../ui';
import { buildBackdrop } from './backdrop';
import { buildCrowd, type Crowd, type Person } from './crowd';
import { FlagSet, type FlagContact } from './flags';
import { Stall } from './stall';
import { assets } from '../assets';
import type { RioneId } from '../rules';
import { Particelle, creaBandiere, creaFasci, type Bandiera } from './atmosfera';
import { buildPaddock } from './paddock';
import { creaStaff, personeVere, scegliDettagli as scegliPersone } from './persona';
import { creaSpettatori, type Spettatore } from './spettatori';
import { scegliDettagli } from './dettaglio';
import { impostaLuceCielo, pbr, type TimeOfDay } from './graphics';
import {
  bannerTexture,
  saracinoDiskTexture,
  scalesTexture,
  softDotTexture,
  stoneTexture,
  stripeTexture,
  whiteDiskTexture,
} from './textures';

/** Ingrandimento visivo di anelli e dischetti (quelli veri sono di pochi centimetri). */
export const RING_VIS = 3;
export const RING_HEIGHT = 2.15;
export const SAR_DISK_HEIGHT = 2.28;
export const SAR_DISK_VIS = 2.0;
export const SAR_OFFSET = -3.8; // il Saracino sta sul lato interno
export const SAR_DISK_OFFSET = -2.4;
export const RING_OFFSET = 2.8; // gli anelli stanno sul lato esterno
export const FINAL_DISK_Z = 0.8;
export const FINAL_DISK_HEIGHT = 2.2;

/** Posizione 3D sulla pista: x, z e direzione di marcia. */
export function trackPos(s: number, off: number): { x: number; z: number; h: number; curve: boolean } {
  const p = trackPoint(s, off);
  return { x: p.x, z: p.y, h: p.heading, curve: p.curve };
}

/** Rotazione attorno a Y che porta l'asse +Z locale nella direzione h. */
export const yawFor = (h: number) => Math.PI / 2 - h;
const _UP = new THREE.Vector3(0, 1, 0);

function stadiumPoints(r: number, step = 1): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let s = 0; s < L; s += step) {
    const p = trackPoint(s, r - R);
    pts.push(new THREE.Vector3(p.x, 0, p.y));
  }
  return pts;
}

/** Nastro piatto lungo una linea chiusa o aperta (righe bianche a terra). */
function ribbon(pts: THREE.Vector3[], width: number, closed: boolean, y = 0.015): THREE.BufferGeometry {
  const pos: number[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n];
    const b = pts[(i + 1) % n];
    const p = pts[i];
    const dir = closed || (i > 0 && i < n - 1) ? b.clone().sub(a) : i === 0 ? b.clone().sub(p) : p.clone().sub(a);
    dir.normalize();
    const nx = -dir.z * (width / 2);
    const nz = dir.x * (width / 2);
    pos.push(p.x + nx, y, p.z + nz, p.x - nx, y, p.z - nz);
  }
  const idx: number[] = [];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % n;
    idx.push(i * 2, j * 2, i * 2 + 1, i * 2 + 1, j * 2, j * 2 + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}


interface Dust {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
}

export class World {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 2200);
  readonly rings: THREE.Mesh[] = [];
  readonly ringGroup = new THREE.Group();
  readonly saracino = new THREE.Group();
  readonly saracinoSpin = new THREE.Group();
  readonly saracinoDisk: THREE.Mesh;
  readonly finalGroup = new THREE.Group();
  readonly mechSpin = new THREE.Group();
  readonly finalDisks: THREE.Mesh[] = []; // [giocatore, avversario]
  /** Gabbie dello Scontro Diretto: [giocatore, rivale]. */
  readonly stalls: Stall[] = [];
  private readonly trackFlags = new FlagSet();
  private readonly finalFlags = new FlagSet();
  private readonly finalFlagsMirror = new FlagSet();
  private readonly flagPoleMat = new THREE.MeshLambertMaterial({ map: stripeTexture() });
  private readonly flagClothMat = new THREE.MeshLambertMaterial({ color: 0x2e8b3e, side: THREE.DoubleSide });
  private readonly sunOffset = new THREE.Vector3(-80, 68, 62);
  private hemi!: THREE.HemisphereLight;
  private skyMat!: THREE.ShaderMaterial;
  /** Cielo di notte: blu profondo, chiarore del paese all'orizzonte, nubi sottili, stelle e luna. */
  private nightSkyMat!: THREE.ShaderMaterial;
  /** Coni di luce dei fari, appena visibili (di sera). */
  private fasci: THREE.InstancedMesh | null = null;
  /** Coriandoli del vincitore e polvere nei fari. */
  private particelle!: Particelle;
  private readonly floodGlows: THREE.Object3D[] = [];
  private floodHeadMat!: THREE.MeshBasicMaterial;
  /** 'sera' = Palio con i fari del campo accesi. */
  timeOfDay: TimeOfDay = 'giorno';
  private readonly guide: THREE.InstancedMesh;
  private crowd!: Crowd;
  /** Prima fila delle tribune e gente in piedi in curva: persone vere (vedi spettatori.ts). */
  private primaFila: Crowd | null = null;
  private inPiedi: Crowd | null = null;
  /** Carabinieri, sicurezza e veterinario del paddock, persone vere (vedi persona.ts). */
  private staff: { group: THREE.Group; aggiorna(dt: number): void } | null = null;

  /** Quante persone sulle tribune (1 = tutte): con lo schermo diviso se ne disegnano meno. */
  setCrowdDensity(k: number): void {
    this.crowd?.setDensity(k);
    this.primaFila?.setDensity(k);
    this.inPiedi?.setDensity(k);
  }
  private readonly crowdUniforms = { uTime: { value: 0 }, uCheer: { value: 0 } };
  private cheer = 0;
  private t = 0;
  private dust: Dust[] = [];
  /** Pezzi che volano via al colpo (anello sfilato, schegge del bersaglio). */
  private debris: { m: THREE.Object3D; vel: THREE.Vector3; spin: THREE.Vector3; life: number; ground: number }[] = [];
  /** Scala del tempo per i pezzi in volo (le scene la abbassano durante il rallentatore). */
  fxScale = 1;
  private mossa: THREE.Group | null = null;
  // impronte degli zoccoli sulla sabbia (le più vecchie vengono riusate)
  private readonly prints = new THREE.InstancedMesh(
    new THREE.CircleGeometry(0.075, 10).rotateX(-Math.PI / 2).scale(1, 1, 1.25),
    new THREE.MeshBasicMaterial({ color: 0x5e4a30, transparent: true, opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    700,
  );
  private printN = 0;
  private printSide = 1;

  /** Lascia un'impronta dove il cavallo ha appena poggiato lo zoccolo. */
  hoofPrint(x: number, z: number, h: number): void {
    if (this.printN === 0) {
      this.prints.count = 0;
      this.prints.frustumCulled = false;
      if (!this.prints.parent) this.scene.add(this.prints);
    }
    this.printSide = -this.printSide;
    const lx = -Math.sin(h) * 0.2 * this.printSide;
    const lz = Math.cos(h) * 0.2 * this.printSide;
    const back = 0.3 + Math.random() * 0.5;
    this.tmpM.compose(
      new THREE.Vector3(x + lx - Math.cos(h) * back, 0.012, z + lz - Math.sin(h) * back),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2 - h + (Math.random() - 0.5) * 0.5),
      new THREE.Vector3(1, 1, 1),
    );
    this.prints.setMatrixAt(this.printN % 700, this.tmpM);
    this.printN++;
    this.prints.count = Math.min(700, this.printN);
    this.prints.instanceMatrix.needsUpdate = true;
  }

  /** Sabbia pulita (nuova prova). */
  clearPrints(): void {
    this.printN = 0;
    this.prints.count = 0;
  }
  private glowMat: THREE.MeshStandardMaterial | null = null;
  private glowPrev = new THREE.Color();

  /** Mette in risalto il bersaglio da colpire (un filo di luce propria), o lo spegne con null. */
  highlight(mesh: THREE.Object3D | null): void {
    const m = mesh && ((mesh as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined);
    const mat = m && 'emissive' in m ? m : null;
    if (mat === this.glowMat) return;
    if (this.glowMat) this.glowMat.emissive.copy(this.glowPrev);
    this.glowMat = mat;
    if (mat) {
      this.glowPrev.copy(mat.emissive);
      mat.emissive.set(0x3a3428);
    }
  }
  /** Quanto si sente la velocità (0…1): le scene lo impostano, la scia di velocità lo usa. */
  speedFx = 0;
  /** Polvere più ricca (grafica Alta e Ultra). */
  dustRich = false;
  private splinterGeo = new THREE.BoxGeometry(0.035, 0.012, 0.11);
  private splinterMat = new THREE.MeshStandardMaterial({ color: 0xc9a46a, roughness: 0.8 });
  /** Distanza di messa a fuoco per la sfocatura al rallentatore (null = niente sfocatura). */
  focus: number | null = null;
  private sun!: THREE.DirectionalLight;
  /** Di sera: controluce caldo (lampioni e luci del paese) dalla parte opposta ai fari, senza ombra. Di giorno è spento. */
  private controluce!: THREE.DirectionalLight;
  private dustPoints: THREE.Points;
  private sarSpinV = 0;
  private mechSpinV = 0;
  private readonly tmpM = new THREE.Matrix4();

  constructor() {
    const scene = this.scene;
    // prima di ogni disegno, per la telecamera che disegna: cavallo completo o leggero (vicino/lontano)
    // e persone a piedi: il modello completo solo ai più vicini a quella telecamera
    scene.onBeforeRender = (_r, _s, camera) => {
      scegliDettagli(camera);
      scegliPersone(camera);
    };
    this.buildSky();
    this.buildLights();
    this.buildGround();
    this.buildRails();
    this.buildTrackFlags();
    this.buildMossa();
    this.buildRings();
    this.saracinoDisk = this.buildSaracino();
    this.buildCoinAndStatues();
    this.buildStands();
    this.buildBackdrop();
    this.buildFinal();

    // segnalini dorati per la traiettoria ideale verso il bersaglio
    const chevron = new THREE.ShapeGeometry(
      new THREE.Shape([new THREE.Vector2(-0.6, -0.35), new THREE.Vector2(0, 0.35), new THREE.Vector2(0.6, -0.35), new THREE.Vector2(0, -0.1)]),
    );
    chevron.rotateX(-Math.PI / 2);
    this.guide = new THREE.InstancedMesh(chevron, new THREE.MeshBasicMaterial({ color: 0xffd23c, transparent: true, opacity: 0.85 }), 14);
    this.guide.count = 0;
    this.guide.frustumCulled = false;
    scene.add(this.guide);

    // polvere degli zoccoli
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(300 * 3), 3));
    this.dustPoints = new THREE.Points(
      dg,
      new THREE.PointsMaterial({ size: 1.3, map: softDotTexture(), color: 0xdccaa2, transparent: true, opacity: 0.45, depthWrite: false }),
    );
    this.dustPoints.frustumCulled = false;
    scene.add(this.dustPoints);
    this.setMode('track');
  }

  // ------------------------------------------------------------------ costruzione

  private buildSky(): void {
    const geo = new THREE.SphereGeometry(1200, 32, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: new THREE.Color(0x6fa3d6) }, bottom: { value: new THREE.Color(0xe8eef0) } },
      vertexShader: 'varying float vY; void main(){ vY = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying float vY; void main(){ gl_FragColor = vec4(mix(bottom, top, clamp(pow(max(vY,0.0),0.6),0.0,1.0)),1.0); }',
    });
    this.skyMat = mat;
    this.nightSkyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      // (dal Palio de Bastioli) blu della sera, chiarore caldo del paese all'orizzonte, velo di nubi, stelle e luna
      fragmentShader: `varying vec3 vP;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main(){
          vec3 d = normalize(vP); float su = max(d.y, 0.0);
          vec3 c = mix(vec3(0.030, 0.042, 0.105), vec3(0.006, 0.011, 0.034), pow(su, 0.55));
          c += vec3(0.150, 0.075, 0.045) * exp(-su * 7.0);
          vec2 q = d.xz / (su + 0.22);
          float nubi = n(q * 1.6) * 0.5 + n(q * 3.7 + 5.0) * 0.3 + n(q * 8.3 + 9.0) * 0.2;
          nubi = smoothstep(0.46, 0.85, nubi) * smoothstep(0.02, 0.3, su);
          vec2 g = q * 75.0; vec2 cella = floor(g); float r = h(cella);
          vec2 dove = vec2(h(cella + 3.1), h(cella + 7.7)) * 0.6 + 0.2;
          float stella = step(0.982, r) * smoothstep(0.13, 0.02, length(fract(g) - dove)) * (0.25 + 0.75 * h(cella + 1.3));
          c += stella * mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.85, 0.65), h(cella + 5.5)) * smoothstep(0.05, 0.4, su) * (1.0 - nubi * 0.9) * 0.8;
          vec3 L = normalize(vec3(0.42, 0.40, -0.80)); float a = dot(d, L);
          c = mix(c, vec3(0.055, 0.058, 0.085) + vec3(0.035, 0.02, 0.012) * exp(-su * 4.0), nubi * 0.7);
          c += vec3(0.30, 0.34, 0.46) * (pow(max(a, 0.0), 900.0) * 0.35 + pow(max(a, 0.0), 60.0) * 0.07);
          float disco = smoothstep(0.99955, 0.99964, a);
          vec2 m = vec2(dot(d, normalize(cross(L, vec3(0, 1, 0)))), d.y - L.y) * 90.0;
          c = mix(c, vec3(0.95, 0.92, 0.82) * (0.62 + 0.38 * n(m * 1.6 + 4.0)), disco);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const sky = new THREE.Mesh(geo, mat);
    sky.renderOrder = 2; // il cielo si disegna solo dove non c'è altro davanti
    sky.name = 'sky'; // nascosto quando c'è la foto HDRI del cielo
    this.scene.add(sky);
    this.scene.fog = new THREE.Fog(0xd8e0e2, 260, 1500); // foschia del pomeriggio: le colline lontane sfumano
  }

  private buildLights(): void {
    this.hemi = new THREE.HemisphereLight(0xcfe2ff, 0x8a6f48, 0.42);
    this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xffe4bd, 2.45); // sole di metà pomeriggio, caldo
    this.sun = sun;
    sun.position.set(-80, 68, 62); // più basso: ombre più lunghe
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -75;
    sc.right = 75;
    sc.top = 50;
    sc.bottom = -50;
    sc.near = 10;
    sc.far = 300;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);
    this.scene.add(sun.target);
    // disegna un bordo dorato su cavalli e figure; non fa ombra, quindi costa pochissimo (e di giorno è spento del tutto)
    // intensità un po' sotto quella di Bastioli (1,1): qui i fari sono più deboli (1,75) e a 1,1 la sabbia diventava arancione
    this.controluce = new THREE.DirectionalLight(0xffc48a, 0.9);
    this.controluce.position.set(32, 22, -39); // verso il centro del campo, dal lato opposto ai fari della sera
    this.controluce.visible = false;
    this.scene.add(this.controluce);
  }

  private buildGround(): void {
    // prato: texture PBR (le UV del piano vanno da 0 a 1 su 1600 m → ripetizione ogni 4 m)
    // prato attorno alla pista: solo la parte in piano (oltre comincia il terreno vero della valle, con il fiume)
    const grass = new THREE.Mesh(new THREE.CircleGeometry(66, 64).scale(1.6, 1, 1), pbr('grass', 115, { color: 0xa8c48a }));
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.03;
    grass.receiveShadow = true;
    this.scene.add(grass);

    // sabbia: tutta l'area dentro la staccionata esterna
    const outline = stadiumPoints(RAIL_OUT + 1.2, 1).map((p) => new THREE.Vector2(p.x, -p.z));
    const sandGeo = new THREE.ShapeGeometry(new THREE.Shape(outline));
    sandGeo.rotateX(-Math.PI / 2);
    // sabbia: texture PBR con i granelli in rilievo (UV in metri → ripetizione ogni 3 m)
    const sandMat = pbr('sand', 1 / 3, { color: 0xfff2dc, normal: 1.9, usura: { mezzo: S / 2, raggio: R, staccionata: RAIL_OUT } }); // granelli e impronte più in rilievo
    const sand = new THREE.Mesh(sandGeo, sandMat);
    sand.receiveShadow = true;
    this.scene.add(sand);

    // riga bianca interna
    const white = new THREE.MeshBasicMaterial({ color: 0xf6f6f2 });
    this.scene.add(new THREE.Mesh(ribbon(stadiumPoints(LANE_IN, 0.8), 0.12, true), white));
  }

  private railAlong(pts: THREE.Vector3[], closed: boolean, height = 1.0): THREE.Group {
    const grp = new THREE.Group();
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.05 });
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, height, p.z)), closed);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(16, pts.length), 0.06, 6, closed), white);
    tube.castShadow = true;
    grp.add(tube);
    const len = curve.getLength();
    const n = Math.floor(len / 2.4);
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, height, 0.08), white, n);
    for (let i = 0; i < n; i++) {
      const p = curve.getPointAt(i / n);
      this.tmpM.makeTranslation(p.x, height / 2, p.z);
      posts.setMatrixAt(i, this.tmpM);
    }
    posts.castShadow = true;
    grp.add(posts);
    return grp;
  }

  private buildRails(): void {
    this.scene.add(this.railAlong(stadiumPoints(RAIL_OUT, 1.5), true));
    // staccionata centrale (quella dello Scontro Diretto), leggermente curva
    const pts: THREE.Vector3[] = [];
    // staccionata centrale dello Scontro Diretto, sulla diagonale a 45°, leggermente curva
    for (let u = -RAIL_HALF; u <= RAIL_HALF; u += 1) {
      const bow = 0.5 * Math.sin((u / RAIL_HALF) * Math.PI);
      pts.push(new THREE.Vector3(u * Math.cos(DIAG) - bow * Math.sin(DIAG), 0, u * Math.sin(DIAG) + bow * Math.cos(DIAG)));
    }
    this.scene.add(this.railAlong(pts, false));
  }

  /** Linea della mossa: riga bianca sulla sabbia attraverso la corsia, con due paletti bianchi e rossi. */
  private buildMossa(): void {
    const g = new THREE.Group();
    const a = trackPoint(S_MOSSA, LANE_IN - R);
    const b = trackPoint(S_MOSSA, RAIL_OUT - R - 0.3);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.14), new THREE.MeshBasicMaterial({ color: 0xf6f6f2 }));
    line.rotation.x = -Math.PI / 2;
    line.rotation.z = -Math.atan2(b.y - a.y, b.x - a.x);
    line.position.set((a.x + b.x) / 2, 0.025, (a.y + b.y) / 2);
    g.add(line);
    const poleMat = new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: 0.6 });
    for (const p of [trackPoint(S_MOSSA, LANE_IN - R - 0.6), trackPoint(S_MOSSA, RAIL_OUT - R - 0.15)]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 8), poleMat);
      pole.position.set(p.x, 0.75, p.y);
      pole.castShadow = true;
      g.add(pole);
    }
    this.mossa = g;
    this.scene.add(g);
  }

  private buildTrackFlags(): void {
    for (const f of makeFlags()) {
      const p = trackPos(f.s, LANE_IN - R - 0.05);
      this.trackFlags.add(p.x, p.z, p.h, f.s);
    }
    this.trackFlags.build(this.flagPoleMat, this.flagClothMat);
    this.scene.add(this.trackFlags.group);
  }

  private buildRings(): void {
    const dark = new THREE.MeshStandardMaterial({ color: 0x1d1d1d, roughness: 0.8 });
    const metal = new THREE.MeshStandardMaterial({ color: 0xd8dde2, metalness: 0.95, roughness: 0.16, envMapIntensity: 1.5 });
    S_RINGS.forEach((s, i) => {
      const base = trackPos(s, RAIL_OUT - R + 0.6);
      const top = trackPos(s, RING_OFFSET);
      const mid = trackPos(s, RAIL_OUT - R - 0.2);
      // braccio a collo di cigno
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(base.x, 0, base.z),
        new THREE.Vector3(base.x, 2.6, base.z),
        new THREE.Vector3(mid.x, 3.45, mid.z),
        new THREE.Vector3(top.x, 3.2, top.z),
        new THREE.Vector3(top.x, 2.95, top.z),
      ]);
      const arm = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.07, 8, false), dark);
      arm.castShadow = true;
      this.ringGroup.add(arm);
      const r = (RING_SPECS[i].diamCm / 200) * RING_VIS;
      const string = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 2.95 - RING_HEIGHT - r), dark);
      string.position.set(top.x, (2.95 + RING_HEIGHT + r) / 2, top.z);
      this.ringGroup.add(string);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 8, 32), metal);
      ring.position.set(top.x, RING_HEIGHT, top.z);
      ring.rotation.y = yawFor(top.h);
      ring.castShadow = true;
      this.ringGroup.add(ring);
      this.rings.push(ring);
      this.ringHang.push({ string, x: top.x, z: top.z, yaw: yawFor(top.h), r, amp: 0, t: 0, dx: 1, dz: 0 });
    });
    this.scene.add(this.ringGroup);
  }

  /** Cordino e oscillazione di ogni anello (quando la lancia passa senza prenderlo). */
  private readonly ringHang: { string: THREE.Mesh; x: number; z: number; yaw: number; r: number; amp: number; t: number; dx: number; dz: number }[] = [];

  /** Anello mancato: resta appeso e dondola per lo spostamento d'aria (amp in radianti). */
  swingRing(i: number, fx: number, fz: number, amp: number): void {
    const h = this.ringHang[i];
    if (!h) return;
    h.amp = amp;
    h.t = 0;
    h.dx = fx;
    h.dz = fz;
  }

  /** Anello preso: sparisce dal cordino e se ne restituisce una copia (da infilare sulla lancia). */
  takeRing(i: number): { mesh: THREE.Mesh; r: number } | null {
    const ring = this.rings[i];
    const h = this.ringHang[i];
    if (!ring || !h) return null;
    const m = ring.clone();
    ring.visible = false;
    h.amp = 0;
    return { mesh: m, r: h.r };
  }

  /** Preso il bordo: l'anello si sgancia, rimbalza sulla punta e cade sulla sabbia (dove resta). */
  dropRing(i: number, fx: number, fz: number): void {
    const r = this.rings[i];
    if (!r) return;
    r.updateMatrixWorld(true);
    const fall = r.clone();
    fall.matrixAutoUpdate = true;
    r.matrixWorld.decompose(fall.position, fall.quaternion, fall.scale);
    fall.rotation.setFromQuaternion(fall.quaternion);
    fall.visible = true;
    r.visible = false;
    this.scene.add(fall);
    const side = Math.random() < 0.5 ? -1 : 1;
    this.debris.push({
      m: fall,
      vel: new THREE.Vector3(fx * 1.6 - fz * side * 0.7, 1.1 + Math.random() * 0.4, fz * 1.6 + fx * side * 0.7),
      spin: new THREE.Vector3(4 + Math.random() * 3, 1.5, 2.5 * side),
      life: 4,
      ground: 0.03,
    });
  }

  private readonly _swQ = new THREE.Quaternion();
  private readonly _swY = new THREE.Quaternion();
  private readonly _swA = new THREE.Vector3();

  /** Anelli che dondolano sul cordino (pendolo smorzato attorno all'attacco in cima). */
  private updateRingSwing(dt: number): void {
    const L = 2.95 - RING_HEIGHT;
    const w = Math.sqrt(9.81 / L);
    this.ringHang.forEach((h, i) => {
      if (h.amp <= 0) return;
      h.t += dt;
      const env = h.amp * Math.exp(-h.t * 0.7);
      const a = env * Math.sin(h.t * w);
      if (env < 0.002) h.amp = 0;
      const ang = h.amp > 0 ? a : 0;
      // giro attorno all'asse orizzontale perpendicolare alla corsa: il basso va verso la direzione di corsa
      this._swQ.setFromAxisAngle(this._swA.set(-h.dz, 0, h.dx).normalize(), ang);
      const ring = this.rings[i];
      const sx = Math.sin(ang);
      const cy = Math.cos(ang);
      ring.position.set(h.x + h.dx * sx * L, 2.95 - cy * L, h.z + h.dz * sx * L);
      this._swY.setFromAxisAngle(_UP, h.yaw);
      ring.quaternion.copy(this._swQ).multiply(this._swY);
      const ls = (L - h.r) / 2; // metà del cordino
      h.string.position.set(h.x + h.dx * Math.sin(ang) * ls, 2.95 - Math.cos(ang) * ls, h.z + h.dz * Math.sin(ang) * ls);
      h.string.quaternion.copy(this._swQ);
    });
  }

  /** Anelli di nuovo fermi al loro posto (nuova corsa). */
  resetRings(): void {
    this.ringHang.forEach((h, i) => {
      h.amp = 0;
      const ring = this.rings[i];
      ring.visible = true;
      ring.position.set(h.x, RING_HEIGHT, h.z);
      ring.rotation.set(0, h.yaw, 0);
      h.string.position.set(h.x, (2.95 + RING_HEIGHT + h.r) / 2, h.z);
      h.string.rotation.set(0, 0, 0);
    });
  }

  private buildSaracino(): THREE.Mesh {
    const iron = new THREE.MeshStandardMaterial({ color: 0x45403a, metalness: 0.5, roughness: 0.6 });
    const scales = new THREE.MeshStandardMaterial({ map: scalesTexture(), metalness: 0.4, roughness: 0.7 });
    const p = trackPos(S_SAR, SAR_OFFSET);
    this.saracino.position.set(p.x, 0, p.z);
    // il palo resta fermo, il busto gira
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 1.4, 10), iron);
    pole.position.y = 0.7;
    pole.castShadow = true;
    this.saracino.add(pole);
    this.saracino.add(this.saracinoSpin);
    const sp = this.saracinoSpin;
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.3, 0.95, 12), scales);
    torso.position.y = 1.85;
    torso.castShadow = true;
    sp.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), iron);
    head.position.y = 2.5;
    sp.add(head);
    const helm = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.38, 12), iron);
    helm.position.y = 2.72;
    sp.add(helm);
    const shield = new THREE.Mesh(new THREE.CircleGeometry(0.16, 3), new THREE.MeshStandardMaterial({ color: 0x5b4b3b }));
    shield.position.set(-0.31, 1.95, 0);
    shield.rotation.set(0, -Math.PI / 2, Math.PI / 2);
    sp.add(shield);
    // braccio verso la corsia (+z) con il disco
    const armLen = SAR_DISK_OFFSET - SAR_OFFSET;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, armLen), iron);
    arm.position.set(0, SAR_DISK_HEIGHT, armLen / 2);
    arm.castShadow = true;
    sp.add(arm);
    const dr = (15 / 100) * SAR_DISK_VIS;
    const disk = new THREE.Mesh(
      new THREE.CircleGeometry(dr, 40),
      new THREE.MeshStandardMaterial({ map: saracinoDiskTexture(), transparent: true, side: THREE.DoubleSide, roughness: 0.9 }),
    );
    disk.position.set(-0.02, SAR_DISK_HEIGHT, armLen);
    disk.rotation.y = -Math.PI / 2; // guarda il cavaliere che arriva, mezzelune verso l'esterno
    sp.add(disk);
    // braccio opposto con la catena e le tre palle del flagello
    const arm2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.9), iron);
    arm2.position.set(0, 2.15, -0.6);
    sp.add(arm2);
    for (let i = 0; i < 3; i++) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), iron);
      ball.position.set(0, 1.5 - i * 0.18, -1.0);
      sp.add(ball);
    }
    this.scene.add(this.saracino);
    return disk;
  }

  private buildCoinAndStatues(): void {
    const stone = new THREE.MeshStandardMaterial({ map: stoneTexture(), roughness: 0.95 });
    // la grande moneta di pietra in piedi
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 0.9, 40), stone);
    coin.rotation.z = Math.PI / 2;
    coin.rotation.y = 0.5;
    coin.position.set(2, 3, -16);
    coin.castShadow = true;
    this.scene.add(coin);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.08, 8, 40), stone);
    rim.position.copy(coin.position).add(new THREE.Vector3(Math.cos(0.5) * 0.46, 0, -Math.sin(0.5) * 0.46));
    rim.rotation.y = Math.PI / 2 + 0.5;
    this.scene.add(rim);
    // statue degli armati lungo la staccionata degli anelli
    const statue = new THREE.MeshStandardMaterial({ color: 0xc9c2b2, roughness: 1 });
    const stoneGeos: THREE.BufferGeometry[] = [];
    const spearGeos: THREE.BufferGeometry[] = [];
    for (let x = -28; x <= 28; x += 7) {
      const z = RAIL_OUT + 1.3;
      stoneGeos.push(new THREE.CylinderGeometry(0.28, 0.35, 1.5, 8).translate(x, 0.75, z));
      stoneGeos.push(new THREE.SphereGeometry(0.2, 10, 8).translate(x, 1.7, z));
      spearGeos.push(new THREE.CylinderGeometry(0.025, 0.025, 2.6).translate(x + 0.35, 1.3, z));
    }
    const statues = new THREE.Mesh(mergeGeometries(stoneGeos), statue);
    const spears = new THREE.Mesh(mergeGeometries(spearGeos), new THREE.MeshLambertMaterial({ color: 0x5a4a35 }));
    statues.castShadow = spears.castShadow = true;
    this.scene.add(statues, spears);
  }

  private buildStands(): void {
    const concrete = pbr('concrete', 2, { color: 0xd8d6d0 });
    const seeds = seeded(42);
    const people: (Person & { color: THREE.Color })[] = [];
    const P = RIONI.pedicino;
    const B = RIONI.badia;
    const O = RIONI.osteria;
    const STEPS = 7;
    const DEPTH = 1.2;
    const standGeos: THREE.BufferGeometry[] = []; // gradoni uniti in un solo oggetto (più leggero da disegnare)
    const postMat = new THREE.MeshLambertMaterial({ color: 0x555555 });
    // y = come prima (centro della vecchia sagoma); la persona siede sul gradone, 0,45 m più in basso
    // le prime due file si vedono da vicino: persone vere (solo sul computer, se le figure sono arrivate)
    const figure = Object.keys(assets.figure).length === 6;
    const davanti: Spettatore[] = [];
    const addPeople = (x: number, y: number, z: number, colors: string[], yaw: number, fila = 9) => {
      if (seeds() < 0.12) return;
      const color = new THREE.Color(colors[Math.floor(seeds() * colors.length)]);
      if (figure && fila < 2) {
        davanti.push({ x: x - Math.sin(yaw) * 0.12, y: y - 0.45, z: z - Math.cos(yaw) * 0.12, yaw, maglia: color });
        return;
      }
      people.push({ x, y, z, color, shirt: color, yaw });
    };
    const addBanner = (tex: THREE.Texture, w: number, x: number, z: number, yaw: number) => {
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.156), new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
      banner.position.set(x, 0.45 * STEPS + 3.2, z);
      banner.rotation.y = yaw;
      this.scene.add(banner);
      for (const bx of [-w / 2, w / 2]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.45 * STEPS + 4), postMat);
        post.position.set(x + Math.cos(yaw) * bx, (0.45 * STEPS + 4) / 2, z - Math.sin(yaw) * bx);
        this.scene.add(post);
      }
    };
    // tribune sui lati lunghi: Osteria in alto (lato dell'anello singolo), settore ospiti in basso (Saracino e anelli doppi)
    const straights = [
      { side: -1, colors: ['#161616', '#161616', '#d0141f', '#d0141f'], banner: bannerTexture('RIONE OSTERIA', O.primary, O.secondary, O) },
      { side: 1, colors: ['#3d6fb0', '#ffffff', '#2e8b3e', '#888888', '#d9a441', '#161616'], banner: bannerTexture('SETTORE OSPITI', '#2b2b2b', '#e8d08a') },
    ];
    const x0 = -S / 2 + 2;
    const x1 = S / 2 - 2;
    for (const sec of straights) {
      const zFront = sec.side * (RAIL_OUT + 3.5);
      for (let i = 0; i < STEPS; i++) {
        const box = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.45 * (i + 1), DEPTH, 1, i + 1, 1), concrete);
        box.position.set(0, (0.45 * (i + 1)) / 2, zFront + sec.side * (i * DEPTH + DEPTH / 2));
        box.updateMatrix();
        standGeos.push(bakeStepShade(box.geometry.applyMatrix4(box.matrix)));
        for (let x = x0 + 0.5; x < x1 - 0.3; x += 0.62) {
          addPeople(x + (seeds() - 0.5) * 0.2, 0.45 * (i + 1) + 0.45, zFront + sec.side * (i * DEPTH + DEPTH / 2), sec.colors, sec.side > 0 ? Math.PI : 0, i);
        }
      }
      addBanner(sec.banner, 26, 0, zFront + sec.side * (STEPS * DEPTH + 0.3), sec.side > 0 ? Math.PI : 0);
    }
    // tribune in curva, attaccate: Badia e Pedicino, lungo la curva sinistra (meno stretta)
    const curved = [
      // Pedicino e Badia attaccate, senza spazio in mezzo (si toccano a metà curva)
      { a0: Math.PI, a1: 1.5 * Math.PI - 0.2, colors: ['#c8141f', '#c8141f', '#ffffff', '#ffffff', '#eeeeee'], banner: bannerTexture('RIONE PEDICINO', P.primary, '#ffffff', P) },
      { a0: 0.5 * Math.PI + 0.2, a1: Math.PI, colors: ['#f2c40c', '#f2c40c', '#141414', '#ffffff'], banner: bannerTexture('RIONE BADIA', B.primary, B.secondary, B) },
    ];
    const ccx = -S / 2;
    for (const sec of curved) {
      for (let i = 0; i < STEPS; i++) {
        const rr = RAIL_OUT + 3.5 + i * DEPTH + DEPTH / 2;
        const da = 1.6 / rr;
        for (let a = sec.a0; a < sec.a1; a += da) {
          const am = a + da / 2;
          const box = new THREE.Mesh(new THREE.BoxGeometry(rr * da + 0.12, 0.45 * (i + 1), DEPTH, 1, i + 1, 1), concrete);
          box.position.set(ccx + rr * Math.cos(am), (0.45 * (i + 1)) / 2, rr * Math.sin(am));
          box.rotation.y = -am - Math.PI / 2;
          box.updateMatrix();
          standGeos.push(bakeStepShade(box.geometry.applyMatrix4(box.matrix)));
        }
        for (let a = sec.a0 + 0.3 / rr; a < sec.a1; a += 0.62 / rr) {
          addPeople(ccx + rr * Math.cos(a), 0.45 * (i + 1) + 0.45, rr * Math.sin(a), sec.colors, Math.atan2(-Math.cos(a), -Math.sin(a)), i);
        }
      }
      const am = (sec.a0 + sec.a1) / 2;
      const rb = RAIL_OUT + 3.5 + STEPS * DEPTH + 0.6;
      addBanner(sec.banner, 18, ccx + rb * Math.cos(am), rb * Math.sin(am), Math.atan2(-Math.cos(am), -Math.sin(am)));
    }
    // gonfaloni dei rioni in cima alle tribune: drappi lunghi a coda di rondine che ondeggiano al vento
    const gonf: Bandiera[] = [];
    const topZ = RAIL_OUT + 3.5 + STEPS * DEPTH + 0.5;
    const alto = 0.45 * STEPS + 6.2;
    for (const x of [-17, 17]) gonf.push({ rione: 'osteria', x, y: alto, z: -topZ, yaw: 0, largo: 1.3, alto: 3.2, sventola: 0 });
    (['pedicino', 'badia', 'osteria'] as const).forEach((rione, k) => gonf.push({ rione, x: -14 + k * 14, y: alto, z: topZ, yaw: Math.PI, largo: 1.3, alto: 3.2, sventola: 0 }));
    for (const [rione, a] of [['pedicino', 1.32 * Math.PI], ['pedicino', 1.12 * Math.PI], ['badia', 0.88 * Math.PI], ['badia', 0.68 * Math.PI]] as const) {
      gonf.push({ rione, x: ccx + topZ * Math.cos(a), y: alto, z: topZ * Math.sin(a), yaw: Math.atan2(-Math.cos(a), -Math.sin(a)), largo: 1.3, alto: 3.2, sventola: 0 });
    }
    this.scene.add(creaBandiere(gonf, this.crowdUniforms.uTime, this.crowdUniforms.uCheer));
    const asta = new THREE.CylinderGeometry(0.05, 0.06, alto + 0.6);
    const aste = new THREE.InstancedMesh(asta, postMat, gonf.length);
    gonf.forEach((b, i) => {
      // l'asta sta dietro al drappo, verso il bordo sinistro
      const o = new THREE.Object3D();
      o.position.set(b.x - Math.cos(b.yaw) * b.largo * 0.56, (alto + 0.6) / 2, b.z + Math.sin(b.yaw) * b.largo * 0.56);
      o.updateMatrix();
      aste.setMatrixAt(i, o.matrix);
    });
    this.scene.add(aste);
    concrete.vertexColors = true; // ombre "cotte" ai piedi dei gradoni
    const stands = new THREE.Mesh(mergeGeometries(standGeos), concrete);
    stands.receiveShadow = true;
    this.scene.add(stands);
    // tifosi: persone sedute che guardano la pista (in profondità sui gradoni, un filo indietro dal bordo)
    this.crowd = buildCrowd(
      people.map((p) => ({ ...p, y: p.y - 0.45, x: p.x - Math.sin(p.yaw) * 0.18, z: p.z - Math.cos(p.yaw) * 0.18 })),
      seeds,
      this.crowdUniforms,
    );
    this.scene.add(this.crowd.group);
    if (davanti.length) {
      this.primaFila = creaSpettatori(davanti, seeds, this.crowdUniforms.uTime, this.crowdUniforms.uCheer, true);
      this.scene.add(this.primaFila.group);
    }
    // dietro la curva senza tribune (verso il bosco e il Chiascio) non c'è pubblico: c'è il paddock, con furgoni e camper
    // dei cavalli, carabinieri, ambulanza, box del veterinario e transenne
    const staff = buildPaddock(this.scene, S / 2, RAIL_OUT);
    if (personeVere()) {
      this.staff = creaStaff(staff);
      this.scene.add(this.staff.group);
    } else if (figure) {
      const divise = { carabiniere: '#16213d', sicurezza: '#ff8a1c', veterinario: '#f4f4f2' } as const;
      this.inPiedi = creaSpettatori(staff.map((p) => ({ x: p.x, z: p.z, yaw: p.yaw, maglia: new THREE.Color(divise[p.ruolo]) })), seeds, this.crowdUniforms.uTime, { value: 0 });
      this.scene.add(this.inPiedi.group);
    }
    // bandiere dei rioni sventolate dal pubblico
    const fans = people.filter(() => seeds() < 0.03);
    const flagGeo = new THREE.PlaneGeometry(0.9, 0.6, 6, 1);
    flagGeo.translate(0.45, 1.25, 0);
    const flags = new THREE.InstancedMesh(flagGeo, this.animateCrowd(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), true), fans.length);
    const poleGeo = new THREE.CylinderGeometry(0.015, 0.015, 1.6, 4);
    poleGeo.translate(0, 0.8, 0);
    const poles = new THREE.InstancedMesh(poleGeo, this.animateCrowd(new THREE.MeshLambertMaterial({ color: 0x6b5a45 })), fans.length);
    fans.forEach((p, i) => {
      this.tmpM.makeRotationY(seeds() * 6.28).setPosition(p.x, p.y, p.z);
      flags.setMatrixAt(i, this.tmpM);
      poles.setMatrixAt(i, this.tmpM);
      flags.setColorAt(i, p.color);
    });
    this.scene.add(flags, poles);
  }

  /** Fa "vivere" il pubblico direttamente nella scheda video: dondolio continuo, salti quando si esulta, bandiere al vento. */
  private animateCrowd(mat: THREE.MeshLambertMaterial, wave = false): THREE.MeshLambertMaterial {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.crowdUniforms.uTime;
      shader.uniforms.uCheer = this.crowdUniforms.uCheer;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uCheer;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec4 ip = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float ph = fract(sin(dot(ip.xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831;
          transformed.y += 0.03 * sin(uTime * 2.2 + ph) + uCheer * abs(sin(uTime * 9.0 + ph)) * 0.35;
          ${wave ? 'transformed.z += sin(uTime * 7.0 + ph + position.x * 5.0) * 0.12 * position.x;' : ''}`,
        );
    };
    return mat;
  }

  private buildBackdrop(): void {
    // paesaggio sulla pianta vera: paese a est, Chiascio e statale a ovest, stadio e palazzetto a nord (al posto della
    // vecchia tensostruttura bianca, che nella realtà non c'è)
    buildBackdrop(this.scene, this.crowdUniforms.uTime);
    // torri faro (di sera si accendono)
    const lampMat = new THREE.MeshLambertMaterial({ color: 0x8a8a8a });
    this.floodHeadMat = new THREE.MeshBasicMaterial({ color: 0x8a8a8a });
    const glowMat = new THREE.SpriteMaterial({ map: softDotTexture(), color: 0xfff1d6, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    for (const [x, z] of [[-60, -38], [0, -42], [60, -38], [-60, 34], [60, 34]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 22), lampMat);
      pole.position.set(x, 11, z);
      this.scene.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(3, 1.2, 0.5), this.floodHeadMat);
      head.position.set(x, 22, z);
      head.lookAt(0, 0, 0);
      this.scene.add(head);
      const glow = new THREE.Sprite(glowMat);
      glow.position.set(x * 0.98, 22, z * 0.98);
      glow.scale.setScalar(8); // prima 14: di sera sembravano lune
      glow.visible = false;
      this.scene.add(glow);
      this.floodGlows.push(glow);
    }
    // coni di luce dai fari verso il centro del campo
    const torri = [[-60, -38], [0, -42], [60, -38], [-60, 34], [60, 34]];
    const fari = torri.map(([x, z]) => new THREE.Vector3(x * 0.98, 21.5, z * 0.98));
    const versi = fari.map((f) => new THREE.Vector3(-f.x * 0.55, -f.y, -f.z * 0.55));
    this.fasci = creaFasci(fari, versi, 30, 11);
    this.fasci.visible = false;
    this.scene.add(this.fasci);
    // coriandoli (al centro del campo, per la festa del vincitore) e polvere sospesa nei fari
    this.particelle = new Particelle(this.crowdUniforms.uTime, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1.5, 0), 22);
    this.scene.add(this.particelle.gruppo);
  }

  private buildFinal(): void {
    const fg = this.finalGroup;
    const dark = new THREE.MeshStandardMaterial({ color: 0x232325, roughness: 0.7 });
    // meccanismo del bersaglio al centro, sopra la staccionata
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, FINAL_DISK_HEIGHT + 0.3, 10), dark);
    pole.position.y = (FINAL_DISK_HEIGHT + 0.3) / 2;
    pole.castShadow = true;
    fg.add(pole);
    this.mechSpin.position.y = FINAL_DISK_HEIGHT;
    fg.add(this.mechSpin);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, FINAL_DISK_Z * 2), dark);
    this.mechSpin.add(bar);
    const r = (7 / 200) * RING_VIS;
    const diskMat = new THREE.MeshStandardMaterial({ map: whiteDiskTexture(), transparent: true, side: THREE.DoubleSide });
    for (const side of [1, -1]) {
      const d = new THREE.Mesh(new THREE.CircleGeometry(r, 24), diskMat);
      d.position.set(0, 0, side * FINAL_DISK_Z);
      d.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2; // ognuno guarda il cavaliere che arriva dal suo lato
      this.mechSpin.add(d);
      this.finalDisks.push(d);
    }
    // corsie a terra e bandierine nella curva, per entrambi i cavalieri
    const white = new THREE.MeshBasicMaterial({ color: 0xf6f6f2 });
    for (const mirror of [false, true]) {
      for (const off of [-LANE_HALF, LANE_HALF]) {
        const pts: THREE.Vector3[] = [];
        for (let d = 0; d < FINAL_PATH.pts.length * STEP - 2; d += 1) {
          const p = finalPoint(d, off, mirror);
          // sul lato della staccionata centrale il limite è la staccionata stessa
          if (off > 0 && d > FINAL_PATH.targetD - RAIL_HALF) break; // la staccionata è a destra
          pts.push(new THREE.Vector3(p.x, 0, p.z));
        }
        fg.add(new THREE.Mesh(ribbon(pts, 0.1, false, 0.02), white));
      }
      for (let d = 0; d < FINAL_PATH.pts.length * STEP; d += 2.5) {
        const p = finalPoint(d, LANE_HALF + 0.1, mirror); // interno delle curve a destra
        if (!p.turn) continue;
        (mirror ? this.finalFlagsMirror : this.finalFlags).add(p.x, p.z, p.h, d);
      }
      if (mirror) {
        this.finalFlags.build(this.flagPoleMat, this.flagClothMat);
        this.finalFlagsMirror.build(this.flagPoleMat, this.flagClothMat);
        fg.add(this.finalFlags.group, this.finalFlagsMirror.group);
      }
      // gabbia di partenza (telaio, pannelli imbottiti, ante davanti, sbarra dietro)
      const start = finalPoint(0, 0, mirror);
      const st = new Stall(0x7a6a48);
      const stall = st.group;
      stall.position.set(start.x, 0, start.z);
      stall.rotation.y = -start.h;
      this.stalls.push(st);
      fg.add(stall);
    }
    this.scene.add(fg);
  }

  // ------------------------------------------------------------------ stato di gioco

  /** Risoluzione delle ombre (più alta = bordi più definiti). */
  setShadowQuality(size: number): void {
    const sh = this.sun.shadow;
    if (sh.mapSize.x === size) return;
    sh.mapSize.set(size, size);
    sh.map?.dispose();
    sh.map = null;
  }

  /** Mostra per un attimo frecce e polvere, così la scheda video le prepara prima della corsa. */
  showForWarmUp(on: boolean): void {
    this.guide.count = on ? 1 : 0;
    this.dustPoints.geometry.setDrawRange(0, on ? 1 : 0);
  }

  /** Le ombre coprono solo la zona attorno a (x, z); null = tutto il campo (menu). */
  followShadow(x: number | null, z = 0): void {
    const sun = this.sun;
    const cam = sun.shadow.camera;
    const half = x === null ? 75 : 30;
    if (cam.right !== half) {
      cam.left = -half;
      cam.right = half;
      cam.top = x === null ? 50 : half;
      cam.bottom = -cam.top;
      cam.updateProjectionMatrix();
    }
    const cx = x ?? 0;
    sun.target.position.set(cx, 0, z);
    sun.position.set(cx + this.sunOffset.x, this.sunOffset.y, z + this.sunOffset.z);
  }

  setMode(mode: 'track' | 'final' | 'menu'): void {
    if (mode === 'menu') this.followShadow(null);
    const final = mode === 'final';
    this.focus = null;
    this.finalGroup.visible = final;
    this.ringGroup.visible = !final;
    this.saracino.visible = !final;
    this.trackFlags.group.visible = !final;
    if (this.mossa) this.mossa.visible = !final;
    this.resetFlags();
    this.setGuide(null);
    this.saracinoSpin.rotation.y = 0;
    this.sarSpinV = 0;
    this.mechSpin.rotation.y = -DIAG + Math.PI; // il dischetto del giocatore (0) dalla sua parte della staccionata
    this.mechSpinV = 0;
    this.finalDisks.forEach((d) => (d.visible = true));
    this.stalls.forEach((st) => st.reset());
    this.resetRings();
    this.clearDebris();
    this.clearPrints();
  }

  private clearDebris(): void {
    for (const d of this.debris) d.m.removeFromParent();
    this.debris.length = 0;
  }

  /** L'anello sfilato dalla lancia vola via in avanti, girando, e cade sulla sabbia. */
  launchRing(i: number, fx: number, fz: number): void {
    const r = this.rings[i];
    if (!r) return;
    r.updateMatrixWorld(true);
    const fly = r.clone();
    fly.matrixAutoUpdate = true;
    r.matrixWorld.decompose(fly.position, fly.quaternion, fly.scale);
    fly.visible = true;
    r.visible = false;
    this.scene.add(fly);
    const sp = 5 + Math.random() * 1.5;
    this.debris.push({
      m: fly,
      vel: new THREE.Vector3(fx * sp, 2.2 + Math.random() * 0.8, fz * sp),
      spin: new THREE.Vector3(9 + Math.random() * 5, 2, 4),
      life: 4,
      ground: 0.03,
    });
  }

  /** Schegge di legno che saltano dal punto colpito. */
  splinters(at: THREE.Vector3, fx: number, fz: number, n = 12): void {
    for (let k = 0; k < n; k++) {
      const m = new THREE.Mesh(this.splinterGeo, this.splinterMat);
      m.position.copy(at);
      m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      m.scale.setScalar(0.6 + Math.random() * 0.9);
      this.scene.add(m);
      const sp = 1.5 + Math.random() * 3;
      this.debris.push({
        m,
        vel: new THREE.Vector3(fx * sp + (Math.random() - 0.5) * 3, 1 + Math.random() * 2.5, fz * sp + (Math.random() - 0.5) * 3),
        spin: new THREE.Vector3(Math.random() * 20 - 10, Math.random() * 20 - 10, Math.random() * 20 - 10),
        life: 2.2,
        ground: 0.01,
      });
    }
  }

  resetFlags(): void {
    this.trackFlags.reset();
    this.finalFlags.reset();
    this.finalFlagsMirror.reset();
  }

  /** Abbatte la bandierina più vicina (in avanti) alla distanza s. Restituisce false se non ce n'è una vicina. */
  /** Contatto del cavallo (in hx, hz, diretto verso fx, fz) con le bandierine del percorso o dello Scontro Diretto. */
  flagContact(which: 'track' | 'final', s: number, hx: number, hz: number, fx: number, fz: number, mirror = false): FlagContact | null {
    if (which === 'track') return this.trackFlags.contact(s, L, hx, hz, fx, fz);
    return (mirror ? this.finalFlagsMirror : this.finalFlags).contact(s, 0, hx, hz, fx, fz);
  }

  /** Per il replay: rimette in piedi / fa ricadere una bandierina. */
  flagStand(which: 'track' | 'final', i: number): void {
    (which === 'track' ? this.trackFlags : this.finalFlags).standUp(i);
  }

  flagKnock(which: 'track' | 'final', i: number, dx: number, dz: number): void {
    (which === 'track' ? this.trackFlags : this.finalFlags).knockIndex(i, dx, dz);
  }

  /** Segno del colpo sul disco del Saracino (cm dal centro, x verso il bordo esterno, y verso il basso). */
  private sarMark: THREE.Mesh | null = null;
  markSaracino(worldPoint: THREE.Vector3 | null): void {
    if (!this.sarMark) {
      this.sarMark = new THREE.Mesh(
        new THREE.CircleGeometry(0.022 * SAR_DISK_VIS, 16),
        new THREE.MeshBasicMaterial({ color: 0x1a1a1a, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      );
      this.saracinoDisk.add(this.sarMark);
    }
    if (!worldPoint) {
      this.sarMark.visible = false;
      return;
    }
    this.saracinoDisk.updateMatrixWorld(true);
    const local = this.saracinoDisk.worldToLocal(worldPoint.clone());
    this.sarMark.position.set(local.x, local.y, 0.004);
    this.sarMark.visible = true;
  }

  showSaracinoMark(v: boolean): void {
    if (this.sarMark && this.sarMark.position.lengthSq() > 0) this.sarMark.visible = v;
  }

  /** Riporta il Saracino fermo (per il replay). */
  resetSaracino(): void {
    this.saracinoSpin.rotation.y = 0;
    this.sarSpinV = 0;
  }

  /**
   * Giorno o sera. Di sera: cielo blu notte con l'ultimo chiarore all'orizzonte, i fari del campo accesi
   * (la luce principale arriva dall'alto, come dai fari), il paese con le finestre illuminate.
   * Va richiamato dopo applySky (che rimette il cielo di giorno).
   */
  setTimeOfDay(t: TimeOfDay, renderer: THREE.WebGLRenderer): void {
    this.timeOfDay = t;
    const night = t === 'sera';
    const sc = this.scene;
    if (!this.dayBackground && sc.background) this.dayBackground = sc.background as THREE.Texture;
    const sky = sc.getObjectByName('sky');
    if (sky) (sky as THREE.Mesh).material = night ? this.nightSkyMat : this.skyMat;
    if (this.fasci) this.fasci.visible = night;
    if (this.particelle?.polvere) this.particelle.polvere.visible = night;
    if (night) {
      sc.background = null;
      if (sky) sky.visible = true;
      this.skyMat.uniforms.top.value.set(0x0b1530);
      this.skyMat.uniforms.bottom.value.set(0x3a3550);
      sc.environmentIntensity = 0.14;
      impostaLuceCielo(0.14, new THREE.Color(0.08, 0.1, 0.18)); // cielo di notte (la foto è di giorno)
      sc.fog = new THREE.Fog(0x121828, 120, 700);
      this.hemi.color.set(0x5d6f9a);
      this.hemi.groundColor.set(0x2a2218);
      this.hemi.intensity = 0.35;
      this.sun.color.set(0xf4f1ff);
      this.sun.intensity = 1.75; // la sabbia di sera era chiara come di giorno
      this.sunOffset.set(-18, 110, 22); // i fari illuminano dall'alto
      this.floodHeadMat.color.set(0xfffbea);
      renderer.toneMappingExposure = 1.15;
    } else {
      if (this.dayBackground) {
        sc.background = this.dayBackground;
        if (sky) sky.visible = false;
      } else if (sky) sky.visible = true;
      this.skyMat.uniforms.top.value.set(0x6fa3d6);
      this.skyMat.uniforms.bottom.value.set(0xe8eef0);
      sc.environmentIntensity = 0.8;
      impostaLuceCielo(this.dayBackground ? 0.62 : 0.25); // un po' meno della foto: senza riflessi la sabbia sembrava più chiara
      sc.fog = new THREE.Fog(0xd8e0e2, 260, 1500);
      this.hemi.color.set(0xcfe2ff);
      this.hemi.groundColor.set(0x8a6f48);
      this.hemi.intensity = 0.42;
      this.sun.color.set(0xffe4bd);
      this.sun.intensity = 2.45;
      this.sunOffset.set(-80, 68, 62);
      this.floodHeadMat.color.set(0x8a8a8a);
      renderer.toneMappingExposure = 1.05;
    }
    for (const g of this.floodGlows) g.visible = night;
    this.controluce.visible = night;
    // finestre del paese accese di sera
    sc.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined;
      if (m && m.name === 'village-houses') m.emissive.set(night ? 0x8a5a20 : 0x000000); // si accende solo una finestra su tre: più luminose
    });
  }

  private dayBackground: THREE.Texture | null = null;

  spinSaracino(): void {
    this.sarSpinV = 16;
  }

  spinMechanism(dir: number): void {
    this.mechSpinV = 10 * dir;
  }

  openGates(): void {
    this.stalls.forEach((st) => st.open());
  }

  closeGates(): void {
    this.stalls.forEach((st) => st.reset());
  }

  /** Quanto sta esultando il pubblico (0…1), per il brusio. */
  get cheerLevel(): number {
    return this.cheer;
  }

  /** Festa del vincitore: coriandoli nei colori del rione e boato del pubblico. */
  festa(rione: RioneId): void {
    this.particelle.festa(rione);
    this.cheerCrowd(1);
  }

  cheerCrowd(amount = 1): void {
    this.cheer = Math.max(this.cheer, amount);
  }

  /** Mostra i segnalini sulla traiettoria ideale (punti già calcolati), o li nasconde. */
  setGuide(points: { x: number; z: number; h: number }[] | null): void {
    if (!points) {
      this.guide.count = 0;
      return;
    }
    const n = Math.min(points.length, 14);
    for (let i = 0; i < n; i++) {
      const p = points[i];
      this.tmpM.compose(
        new THREE.Vector3(p.x, 0.05, p.z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawFor(p.h) + Math.PI),
        new THREE.Vector3(1, 1, 1),
      );
      this.guide.setMatrixAt(i, this.tmpM);
    }
    this.guide.count = n;
    this.guide.instanceMatrix.needsUpdate = true;
  }

  kickDust(x: number, z: number, h: number, speed: number): void {
    if (this.dust.length > 280) return;
    // a galoppo pieno la sabbia si alza di più
    const n = this.dustRich ? (speed > 11 ? 4 : 3) : 2;
    for (let i = 0; i < n; i++) {
      this.dust.push({
        pos: new THREE.Vector3(x - Math.cos(h) * 1.1 + (Math.random() - 0.5) * 0.6, 0.15, z - Math.sin(h) * 1.1 + (Math.random() - 0.5) * 0.6),
        vel: new THREE.Vector3(-Math.cos(h) * speed * 0.08 + (Math.random() - 0.5), 0.8 + Math.random() * 0.8, -Math.sin(h) * speed * 0.08 + (Math.random() - 0.5)),
        life: this.dustRich ? 0.8 + Math.random() * 0.6 : 0.9,
      });
    }
  }

  update(dt: number): void {
    this.t += dt;
    this.trackFlags.update(dt);
    for (const st of this.stalls) st.update(dt);
    this.finalFlags.update(dt);
    if (this.sarSpinV > 0) {
      this.saracinoSpin.rotation.y += this.sarSpinV * dt;
      this.sarSpinV = Math.max(0, this.sarSpinV - dt * 6);
      if (this.sarSpinV === 0) this.saracinoSpin.rotation.y = 0;
    }
    if (this.mechSpinV !== 0) {
      this.mechSpin.rotation.y += this.mechSpinV * dt;
      const sgn = Math.sign(this.mechSpinV);
      this.mechSpinV = sgn * Math.max(0, Math.abs(this.mechSpinV) - dt * 5);
    }
    // folla: l'animazione è nella scheda video, qui si aggiornano solo tempo ed entusiasmo
    this.cheer = Math.max(0, this.cheer - dt * 0.5);
    this.crowdUniforms.uTime.value = this.t;
    this.particelle?.aggiorna();
    this.crowdUniforms.uCheer.value = this.cheer;
    // persone a piedi: lo staff del paddock respira e si guarda attorno; il modello completo solo ai più vicini
    this.staff?.aggiorna(dt);
    // polvere
    const arr = this.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    let i = 0;
    this.dust = this.dust.filter((d) => (d.life -= dt) > 0);
    for (const d of this.dust) {
      d.vel.y -= 1.5 * dt;
      d.pos.addScaledVector(d.vel, dt);
      if (i < 300) arr.setXYZ(i++, d.pos.x, Math.max(0.05, d.pos.y), d.pos.z);
    }
    this.dustPoints.geometry.setDrawRange(0, i);
    arr.needsUpdate = true;
    // pezzi in volo
    const fdt = dt * this.fxScale;
    this.updateRingSwing(fdt);
    for (const d of this.debris) {
      d.life -= fdt;
      if (d.m.position.y > d.ground) {
        d.vel.y -= 9.81 * fdt;
        d.m.position.addScaledVector(d.vel, fdt);
        d.m.rotation.x += d.spin.x * fdt;
        d.m.rotation.y += d.spin.y * fdt;
        d.m.rotation.z += d.spin.z * fdt;
        if (d.m.position.y <= d.ground) {
          // a terra: si posa piatto e resta lì
          d.m.position.y = d.ground;
          if (d.ground > 0.02) d.m.rotation.set(Math.PI / 2, 0, d.m.rotation.z); // anello sdraiato
          else d.m.rotation.set(0, d.m.rotation.y, 0); // scheggia piatta
        }
      }
    }
    // le schegge spariscono dopo un po' (l'anello resta a terra fino alla prossima prova)
    this.debris = this.debris.filter((d) => {
      if (d.life > 0 || d.ground > 0.02) return true;
      d.m.removeFromParent();
      return false;
    });
  }

  /** Telecamera che gira lentamente sopra il campo (menu). */
  orbit(time: number): void {
    const a = time * 0.05 + 0.8;
    this.camera.fov = 50;
    this.camera.position.set(Math.cos(a) * 75, 26, Math.sin(a) * 55);
    this.camera.lookAt(0, 2, 0);
    this.camera.updateProjectionMatrix();
  }
}


/**
 * Ombra "cotta" su un gradone: i punti in basso (dove il gradone tocca quello sotto) più scuri, quelli in alto
 * pieni di luce. Costa zero mentre si gioca: è scritta nei vertici una volta sola.
 */
function bakeStepShade(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  let y1 = -Infinity;
  for (let i = 0; i < p.count; i++) y1 = Math.max(y1, p.getY(i));
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    // si vede solo l'alzata in cima (0,45 m): scura dove tocca il gradone sotto, piena di luce sul bordo
    const k = Math.max(0, Math.min(1, (p.getY(i) - (y1 - 0.45)) / 0.45));
    const v = 0.6 + 0.4 * Math.sqrt(k);
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = v;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
