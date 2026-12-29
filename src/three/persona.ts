// Persone vere a piedi: giudice, maestro d'armi e collaboratore in campo; carabinieri, sicurezza e veterinario nel paddock.
// Sono le sei figure MPFB del Palio de Bastioli (stesso scheletro da 53 ossa): un modello completo da vicino e uno
// leggero da lontano, agganciato alle stesse ossa, così si anima una volta sola.
// I vestiti non sono ritagliati: ogni punto del corpo prende il colore della divisa secondo l'osso che lo muove di più
// (braccio, avambraccio, coscia...). La "canotta" del modello si colora allo stesso modo.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { assets } from '../assets';
import { input } from '../input';
import { RIONI } from '../rioni';
import type { RioneId } from '../rules';
import { MOBILE } from './graphics';
import { capelliACalotta, ombraContatto } from './pelle';
import { posa, type Posa } from './posa';
import { Scheletro } from './scheletro';
import type { Figura } from './spettatori';

export type Ruolo = 'giudice' | 'maestro' | 'collaboratore' | 'carabiniere' | 'sicurezza' | 'veterinario';

export const FIGURE: Figura[] = ['uomo', 'uomo2', 'uomo3', 'donna', 'donna2', 'donna3'];

/** Ci sono tutte e sei le figure (vicino e lontano)? Se no si usano le persone di prima. */
export function personeVere(): boolean {
  return FIGURE.every((f) => assets.persone[f]);
}

/**
 * Le zone del corpo, dall'osso che pesa di più: 0 testa e collo, 1 busto, 2 braccio, 3 avambraccio, 4 mano,
 * 5 bacino e coscia, 6 gamba, 7 piede.
 */
function zona(osso: string): number {
  if (/^(head|neck)/.test(osso)) return 0;
  if (/^(spine|clavicle)/.test(osso)) return 1;
  if (/^upperarm/.test(osso)) return 2;
  if (/^lowerarm/.test(osso)) return 3;
  if (/^(hand|index|middle|ring|pinky|thumb)/.test(osso)) return 4;
  if (/^(pelvis|thigh|root)/.test(osso)) return 5;
  if (/^calf/.test(osso)) return 6;
  if (/^(foot|ball)/.test(osso)) return 7;
  return 1;
}

/** Aggiunge alla geometria la zona di ogni punto, come due gruppi di quattro "interruttori" (uno solo acceso). */
function segnaZone(m: THREE.SkinnedMesh): void {
  const g = m.geometry;
  if (g.userData.zone) return;
  g.userData.zone = true;
  const ji = g.attributes.skinIndex;
  const jw = g.attributes.skinWeight;
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 4);
  const b = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    let forte = 0;
    let peso = -1;
    for (let j = 0; j < 4; j++) {
      const q = jw.getComponent(i, j);
      if (q > peso) [forte, peso] = [ji.getComponent(i, j), q];
    }
    const z = zona(m.skeleton.bones[forte]?.name ?? '');
    (z < 4 ? a : b)[i * 4 + (z % 4)] = 1;
  }
  g.setAttribute('aZonaA', new THREE.BufferAttribute(a, 4));
  g.setAttribute('aZonaB', new THREE.BufferAttribute(b, 4));
}

/** Come è vestito: un colore per zona (null = pelle, cioè la texture del modello), più bande e scritte. */
interface Abito {
  zone: (string | null)[];
  /** Banda sul fianco dei pantaloni (carabinieri). */
  banda?: string;
  /** Strisce catarifrangenti attorno al busto (gilet della sicurezza). */
  strisce?: string;
  stemma?: HTMLImageElement | null;
  berretto?: boolean;
}

const NERO = '#151515';

function abito(ruolo: Ruolo, rione: RioneId | null): Abito {
  const P = null; // pelle
  switch (ruolo) {
    case 'carabiniere':
      // giacca blu scuro a maniche lunghe, pantaloni con la banda rossa, scarpe nere, berretto
      return { zone: [P, '#141b2e', '#141b2e', '#141b2e', P, '#121826', '#121826', '#0b0b0c'], banda: '#b3121c', berretto: true };
    case 'sicurezza':
      // gilet arancione fluo con le strisce grigie sopra una maglietta scura, pantaloni da lavoro
      return { zone: [P, '#ff6a00', '#23262b', P, P, '#2b3036', '#2b3036', '#1a1a1a'], strisce: '#c9cdd2' };
    case 'veterinario':
      // camice bianco lungo fino al ginocchio, pantaloni blu
      return { zone: [P, '#f3f3f0', '#f3f3f0', '#f3f3f0', P, '#eeeeea', '#3b4a63', '#2a2a2a'] };
    case 'giudice':
      return { zone: [P, NERO, NERO, NERO, P, NERO, NERO, '#0b0b0b'] };
    case 'maestro':
    case 'collaboratore': {
      const r = RIONI[rione ?? 'pedicino'];
      const maglia = ruolo === 'maestro' ? (r.id === 'badia' ? '#f2c40c' : r.primary) : r.secondary === '#ffffff' ? '#f2f2f2' : r.secondary;
      const pant = ruolo === 'maestro' ? '#1a1a1a' : '#2a2a2a';
      return { zone: [P, maglia, maglia, ruolo === 'maestro' ? maglia : P, P, pant, pant, '#161616'], stemma: ruolo === 'maestro' ? assets.stemmi[r.id] ?? null : null };
    }
  }
}

/** Lo stemma sul petto della canotta (davanti, in alto: vedi la disposizione in tools/atleti_2_divisa.py di Bastioli). */
function telaStemma(img: HTMLImageElement): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  const lato = 64;
  const k = Math.min(lato / img.width, lato / img.height);
  g.drawImage(img, 128 - (img.width * k) / 2, 124 - (img.height * k) / 2, img.width * k, img.height * k);
  const t = new THREE.CanvasTexture(c);
  t.flipY = false; // come le texture dei modelli glTF
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const pronti = new Map<string, THREE.Material>();
const NIENTE = new THREE.Texture();

/**
 * Pelle e vestiti in un materiale solo: dove la zona è vestita il colore della divisa (stoffa opaca, un filo staccata
 * dalla pelle), altrove la texture del modello. Condiviso dal modello vicino e da quello lontano (stesse UV).
 */
function materialeVestito(orig: THREE.MeshStandardMaterial, chiave: string, ab: Abito, misure: { vita: number; collo: number }, tela: boolean): THREE.Material {
  const k = `${chiave}-${tela ? 'tela' : 'corpo'}`;
  const gia = pronti.get(k);
  if (gia) return gia;
  const m = new THREE.MeshStandardMaterial({ name: orig.name, map: tela ? null : orig.map, color: tela ? 0xffffff : orig.color.clone(), side: THREE.DoubleSide, metalness: 0, roughness: 0.58 });
  m.envMapIntensity = 0.35;
  if (m.map) m.map.anisotropy = 4;
  const colori = ab.zone.map((z) => (z ? new THREE.Vector4(...new THREE.Color(z).toArray(), 1) : new THREE.Vector4(1, 1, 1, 0)));
  const uniformi = {
    uZone: { value: colori },
    // l'ultimo numero dice se c'è (0 = no)
    uBanda: { value: ab.banda ? new THREE.Vector4(...new THREE.Color(ab.banda).toArray(), 1) : new THREE.Vector4(0, 0, 0, 0) },
    uStrisce: { value: ab.strisce ? new THREE.Vector4(...new THREE.Color(ab.strisce).toArray(), 1) : new THREE.Vector4(0, 0, 0, 0) },
    uAltezze: { value: new THREE.Vector2(misure.vita, misure.collo) },
    uStemma: { value: ab.stemma && tela ? telaStemma(ab.stemma) : NIENTE },
    uConStemma: { value: ab.stemma && tela ? 1 : 0 },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniformi);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aZonaA; attribute vec4 aZonaB; uniform vec4 uZone[8];
        varying vec4 vZonaA; varying vec4 vZonaB; varying vec3 vRiposo; varying vec3 vNormRiposo; varying vec2 vUvTela;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vZonaA = aZonaA; vZonaB = aZonaB; vRiposo = position; vNormRiposo = normal; vUvTela = uv;
        // la stoffa sta un poco staccata dalla pelle (i pantaloni un po' di più)
        float copre = dot(aZonaA, vec4(uZone[0].w, uZone[1].w, uZone[2].w, uZone[3].w)) + dot(aZonaB, vec4(0.0, uZone[5].w, uZone[6].w, 0.0));
        transformed += normal * copre * (aZonaB.y + aZonaB.z > 0.5 ? 0.006 : 0.004) * ${tela ? '0.0' : '1.0'};`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec4 uZone[8]; uniform vec4 uBanda; uniform vec4 uStrisce; uniform vec2 uAltezze; uniform sampler2D uStemma; uniform float uConStemma;
        varying vec4 vZonaA; varying vec4 vZonaB; varying vec3 vRiposo; varying vec3 vNormRiposo; varying vec2 vUvTela;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // vince la zona che pesa di più in questo punto: gli orli restano netti
        int zi = 0; float zm = vZonaA.x;
        if (vZonaA.y > zm) { zm = vZonaA.y; zi = 1; }
        if (vZonaA.z > zm) { zm = vZonaA.z; zi = 2; }
        if (vZonaA.w > zm) { zm = vZonaA.w; zi = 3; }
        if (vZonaB.x > zm) { zm = vZonaB.x; zi = 4; }
        if (vZonaB.y > zm) { zm = vZonaB.y; zi = 5; }
        if (vZonaB.z > zm) { zm = vZonaB.z; zi = 6; }
        if (vZonaB.w > zm) { zm = vZonaB.w; zi = 7; }
        // fra busto e bacino decide l'altezza (a riposo), non l'osso: la vita resta una riga dritta
        if (zi == 1 || zi == 5) zi = vRiposo.y > uAltezze.x ? 1 : 5;
        vec4 zc = uZone[0];
        for (int i = 1; i < 8; i++) if (i == zi) zc = uZone[i];
        float copreF = zc.w;
        if (copreF > 0.5) {
          vec3 stoffa = zc.rgb;
          // pantaloni: la banda corre sul fianco esterno della gamba
          if (uBanda.w > 0.5 && (zi == 5 || zi == 6) && vRiposo.y < uAltezze.x - 0.08 && vNormRiposo.x * sign(vRiposo.x) > 0.93) stoffa = uBanda.rgb;
          // gilet: due strisce catarifrangenti attorno al busto
          if (uStrisce.w > 0.5 && zi == 1) {
            float h = (vRiposo.y - uAltezze.x) / (uAltezze.y - uAltezze.x);
            if (abs(h - 0.3) < 0.045 || abs(h - 0.62) < 0.045) stoffa = uStrisce.rgb;
          }
          diffuseColor.rgb = stoffa;
          if (uConStemma > 0.5 && zi == 1) {
            vec4 st = texture2D(uStemma, vUvTela);
            diffuseColor.rgb = mix(diffuseColor.rgb, st.rgb, st.a);
          }
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.9, copreF); // la stoffa è opaca, la pelle un po' meno`,
      );
  };
  m.customProgramCacheKey = () => `persona-${tela}`;
  pronti.set(k, m);
  return m;
}

/** Capelli (e sopracciglia e ciglia, che nel modello vicino stanno nella stessa mesh): opachi, come quelli del cavaliere. */
function materialeCapelli(orig: THREE.MeshStandardMaterial, figura: Figura): THREE.Material {
  const k = `capelli-${figura}`;
  const gia = pronti.get(k);
  if (gia) return gia;
  const m = new THREE.MeshLambertMaterial({ name: orig.name, map: orig.map, color: orig.color.clone(), alphaTest: 0.42, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/normal \*= faceDirection;/, ''));
  };
  m.customProgramCacheKey = () => 'capelli-opachi';
  pronti.set(k, m);
  return m;
}

const soloOmbra = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

/** Berretto dei carabinieri: blu scuro con la fascia rossa e la visiera nera. */
function berretto(): THREE.Group {
  const g = new THREE.Group();
  const blu = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.7 });
  const corona = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.1, 0.07, 20), blu);
  corona.position.y = 0.035;
  const fascia = new THREE.Mesh(new THREE.CylinderGeometry(0.102, 0.101, 0.03, 20), new THREE.MeshStandardMaterial({ color: 0xa3101a, roughness: 0.6 }));
  fascia.position.y = 0.012;
  const visiera = new THREE.Mesh(new THREE.CircleGeometry(0.1, 16, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.3, side: THREE.DoubleSide }));
  visiera.rotation.x = -Math.PI / 2 + 0.3; // un filo in giù
  visiera.scale.set(0.95, 0.55, 1);
  visiera.position.set(0, 0.0, 0.04);
  const fregio = new THREE.Mesh(new THREE.CircleGeometry(0.016, 10), new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.35, metalness: 0.6 }));
  fregio.position.set(0, 0.04, 0.112);
  fregio.rotation.x = -0.25;
  g.add(corona, fascia, visiera, fregio);
  for (const m of [corona, fascia, visiera]) m.castShadow = true;
  return g;
}

const tutte = new Set<PersonaVera>();

/** Ciò che una persona sta facendo, oltre a stare in piedi. */
export interface Gesti {
  bandiera?: number; // 0…1: braccio destro alzato con la bandiera
  tira?: number; // 0…1: gesto di tirare (la sbarra della gabbia)
}

export class PersonaVera {
  readonly root = new THREE.Group();
  private readonly corpo: THREE.Object3D;
  private readonly scheletro: Scheletro;
  private readonly vicino: THREE.SkinnedMesh[] = [];
  private readonly lontano: THREE.SkinnedMesh[] = [];
  private readonly materialiLontano: THREE.Material[] = [];
  private readonly visi: THREE.SkinnedMesh[] = []; // con le forme del viso (palpebre)
  private readonly mano: THREE.Object3D[]; // destra: polso, nocche di indice e mignolo, punta del medio, avambraccio
  private readonly bandiera: THREE.Group | null = null;
  private daVicino: boolean | null = null;
  private tempo = Math.random() * 20;
  private attesa = 0; // tempo non ancora mostrato (chi è lontano si aggiorna meno spesso)
  private readonly lato = Math.random() < 0.5 ? 1 : -1;
  private readonly guarda = 0.15 + Math.random() * 0.15; // quanto in fretta gira la testa

  constructor(readonly figura: Figura, readonly ruolo: Ruolo, rione: RioneId | null = null) {
    const file = assets.persone[figura]!;
    this.corpo = cloneSkinned(file.vicino.scene);
    this.corpo.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) this.vicino.push(o as THREE.SkinnedMesh);
    });
    const ossa = this.vicino[0].skeleton;
    // il modello leggero usa le stesse ossa: si anima una volta sola
    file.lontano.scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      const l = new THREE.SkinnedMesh(m.geometry, m.material);
      l.bind(ossa, this.vicino[0].bindMatrix);
      this.lontano.push(l);
    });
    this.vicino[0].parent!.add(...this.lontano);
    this.corpo.updateMatrixWorld(true);
    const y = (n: string) => this.corpo.getObjectByName(n)!.getWorldPosition(new THREE.Vector3()).y;
    const misure = { vita: (y('spine_01') + y('pelvis')) / 2, collo: y('neck_01') };
    const ab = abito(ruolo, rione);
    const chiave = `${figura}-${ruolo}-${rione ?? ''}`;
    // i materiali nascono dal modello vicino (che ha le texture) e valgono anche per quello lontano
    const origine: Record<string, THREE.MeshStandardMaterial> = {};
    for (const m of this.vicino) origine[(m.material as THREE.Material).name] = m.material as THREE.MeshStandardMaterial;
    for (const m of [...this.vicino, ...this.lontano]) {
      const nome = (m.material as THREE.Material).name;
      const orig = origine[nome] ?? (m.material as THREE.MeshStandardMaterial);
      const capelli = nome === 'capelli';
      segnaZone(m);
      if (capelli) capelliACalotta(m.geometry);
      m.material = capelli ? materialeCapelli(orig, figura) : materialeVestito(orig, chiave, ab, misure, nome === 'divisa');
      m.castShadow = !capelli;
      m.receiveShadow = !capelli; // le ombre fra una ciocca e l'altra sembrano macchie
      // ingombro per non disegnare chi è fuori dallo schermo: quello della posa di riposo, allargato per le braccia
      m.geometry.computeBoundingSphere();
      m.boundingSphere = m.geometry.boundingSphere!.clone();
      m.boundingSphere.radius *= 1.35;
    }
    for (const m of this.vicino) {
      m.castShadow = false; // da vicino l'ombra la fa il modello leggero, che costa un decimo
      if (m.morphTargetDictionary && 'palpebre' in m.morphTargetDictionary) {
        // nel file le espressioni sono tutte al massimo: qui viso tranquillo, appena un sorriso
        const d = m.morphTargetDictionary;
        m.morphTargetInfluences!.fill(0);
        if ('gioia' in d) m.morphTargetInfluences![d.gioia] = 0.12;
        this.visi.push(m);
      }
    }
    this.materialiLontano.push(...this.lontano.map((m) => m.material as THREE.Material));
    if (ab.berretto) {
      // il berretto si appoggia sulla testa a riposo, poi segue l'osso della testa
      const testa = this.corpo.getObjectByName('head')!;
      const cima = new THREE.Box3().setFromBufferAttribute(this.vicino.find((m) => (m.material as THREE.Material).name === 'capelli')?.geometry.attributes.position as THREE.BufferAttribute ?? this.vicino[0].geometry.attributes.position);
      const b = berretto();
      const t = testa.getWorldPosition(new THREE.Vector3());
      b.position.set(t.x, cima.max.y - 0.055, t.z + 0.006);
      b.rotation.x = -0.08;
      this.corpo.add(b);
      b.updateMatrixWorld(true);
      testa.attach(b);
    }
    this.scheletro = new Scheletro(this.corpo); // chiude anche le mani a pugno
    const s = this.scheletro;
    this.mano = ['hand_r', 'index_01_r', 'pinky_01_r', 'middle_03_r', 'lowerarm_r'].map((n) => s.osso(n));
    if (ruolo === 'giudice') {
      // la bandiera bianca del via, con l'asta: si mette nel pugno destro a ogni fotogramma
      const b = (this.bandiera = new THREE.Group());
      const asta = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.9, 6), new THREE.MeshStandardMaterial({ color: 0x5a3a20, roughness: 0.6 }));
      asta.position.y = 0.3;
      const telo = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.3), new THREE.MeshStandardMaterial({ color: 0xf4f1e8, side: THREE.DoubleSide, roughness: 0.9 }));
      telo.position.set(0.21, 0.6, 0);
      asta.castShadow = telo.castShadow = true;
      b.add(asta, telo);
    }
    this.root.add(this.corpo);
    if (this.bandiera) this.root.add(this.bandiera);
    // sul telefono chi è lontano non ha l'ombra vera: basta una macchia scura sotto i piedi
    if (MOBILE) {
      const macchia = ombraContatto(0.7, 0.7, 0.3);
      macchia.position.y = 0.02;
      this.root.add(macchia);
    }
    this.dettaglio(true);
    this.anima(0);
    tutte.add(this);
  }

  /** Sceglie il modello completo (da vicino) o quello leggero. */
  dettaglio(vicino: boolean): void {
    if (this.daVicino === vicino) return;
    this.daVicino = vicino;
    for (const m of this.vicino) m.visible = vicino;
    // da vicino il modello leggero resta solo per fare l'ombra (un modello invisibile non ne fa)
    this.lontano.forEach((m, i) => {
      const ombra = this.materialiLontano[i].name !== 'capelli' && (vicino || !MOBILE);
      m.material = vicino ? soloOmbra : this.materialiLontano[i];
      m.castShadow = ombra;
      m.visible = !vicino || ombra;
    });
  }

  /** Posizione e direzione dello sguardo (heading come nel resto del gioco: 0 = +x, π/2 = +z). */
  place(x: number, z: number, faceH: number): void {
    this.root.position.set(x, 0, z);
    this.root.rotation.y = Math.PI / 2 - faceH; // il modello guarda verso +z
  }

  /** In piedi, in attesa: respira, sposta il peso, gira la testa ogni tanto. Più i gesti chiesti. */
  anima(dt: number, gesti: Gesti = {}): void {
    this.tempo += dt;
    // da lontano i piccoli movimenti non si notano: basta muovere le ossa venti volte al secondo
    this.attesa += dt;
    if (!this.daVicino && this.attesa < 0.05 && dt > 0) return;
    this.attesa = 0;
    const t = this.tempo;
    const p: Posa & { anca: number } = posa({ vel: 0, fase: 0, frena: 0, attesa: 0, tempo: t, lato: this.lato }, this.scheletro.misure);
    // lo sguardo va piano da una parte all'altra, con qualche pausa
    p.testa = Math.sin(t * this.guarda) * 28 + Math.sin(t * this.guarda * 2.7) * 6;
    p.torsione += Math.sin(t * this.guarda * 0.6) * 5;
    const destra = p.braccia[1];
    const alza = gesti.bandiera ?? 0;
    if (alza > 0) {
      destra.spalla += (168 - destra.spalla) * alza;
      destra.gomito *= 1 - alza * 0.8;
      destra.apre += 8 * alza;
    }
    const tira = Math.sin((gesti.tira ?? 0) * Math.PI);
    if (tira > 0) {
      destra.spalla += 70 * tira;
      destra.gomito += 40 * tira;
    }
    this.scheletro.applica(p);
    if (this.daVicino && this.visi.length) {
      // un battito di palpebre ogni quattro secondi circa, qualche volta doppio
      const u = t + this.lato * 3;
      const chiude = (dopo: number) => Math.max(0, 1 - Math.abs(((u + Math.sin(u * 0.37)) % 4.1) - dopo) / 0.09);
      const v = Math.max(chiude(0.1), Math.sin(u * 0.8) > 0.6 ? chiude(0.4) : 0);
      for (const m of this.visi) m.morphTargetInfluences![m.morphTargetDictionary!.palpebre] = v;
    }
    if (this.bandiera) this.impugna();
  }

  /** Mette l'asta della bandiera nel pugno destro: passa fra le nocche e prosegue il braccio. */
  private impugna(): void {
    this.root.updateMatrixWorld(true);
    const [polso, indice, mignolo, dita, gomito] = this.mano.map((o) => o.getWorldPosition(new THREE.Vector3()));
    const pugno = indice.clone().add(mignolo).multiplyScalar(0.5).lerp(polso, 0.12).lerp(dita, 0.45);
    const braccio = polso.clone().sub(gomito).normalize();
    const verso = indice.sub(mignolo).normalize().multiplyScalar(0.6).add(braccio).normalize();
    const b = this.bandiera!;
    b.position.copy(this.root.worldToLocal(pugno.addScaledVector(verso, -0.15)));
    const giro = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), verso);
    b.quaternion.copy(this.root.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(giro));
  }

  /** Distanza dalla telecamera (per scegliere chi vede il modello completo); Infinity se non è in una scena. */
  distanza(cam: THREE.Vector3): number {
    let o: THREE.Object3D | null = this.root;
    while (o.parent) o = o.parent;
    if (!(o as THREE.Scene).isScene || !this.root.visible) return Infinity;
    return this.root.getWorldPosition(new THREE.Vector3()).distanceTo(cam);
  }
}

/**
 * Il modello completo solo a chi è vicino alla telecamera: gli altri occupano pochi punti sullo schermo.
 * Sul telefono al massimo tre, e più vicini.
 */
export function scegliDettagli(camera: THREE.Camera): void {
  if (!tutte.size) return;
  const da = camera.getWorldPosition(new THREE.Vector3());
  const max = input.touchUI ? 3 : 6;
  const vicino = input.touchUI ? 6 : 11;
  const elenco = [...tutte].map((p) => [p, p.distanza(da)] as const).sort((a, b) => a[1] - b[1]);
  elenco.forEach(([p, d], i) => p.dettaglio(i < max && d < vicino));
}

/** Le persone del paddock (carabinieri, sicurezza, veterinario): ognuna con la sua figura, ferme ad aspettare. */
export function creaStaff(posti: { x: number; z: number; yaw: number; ruolo: 'carabiniere' | 'sicurezza' | 'veterinario' }[]): { group: THREE.Group; aggiorna(dt: number): void } {
  const group = new THREE.Group();
  // carabinieri uomini con i capelli corti (sotto il berretto), le altre figure a giro
  const chi: Record<string, Figura[]> = { carabiniere: ['uomo', 'uomo3'], veterinario: ['donna2'], sicurezza: ['uomo2', 'donna', 'uomo3', 'donna3'] };
  const conta: Record<string, number> = {};
  const persone = posti.map((p) => {
    const k = (conta[p.ruolo] = (conta[p.ruolo] ?? -1) + 1);
    const lista = chi[p.ruolo];
    const v = new PersonaVera(lista[k % lista.length], p.ruolo);
    // yaw come in spettatori.ts: rotazione attorno a y, il modello guarda verso +z
    v.root.position.set(p.x, 0, p.z);
    v.root.rotation.y = p.yaw;
    group.add(v.root);
    return v;
  });
  return {
    group,
    aggiorna(dt) {
      for (const p of persone) p.anima(dt);
    },
  };
}
