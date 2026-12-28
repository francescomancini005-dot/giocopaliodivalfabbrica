// (Preso dal Palio de Bastioli e adattato: qui servono solo i modelli leggeri.)
// La gente più vicina alla gara, in piedi dietro le transenne e seduta nella prima fila della tribuna: sono le sei figure degli atleti (versione leggera), messe in posa una volta sola,
// vestite con abiti di tutti i giorni dal colore e copiate con l'instancing. Nessun file in più da scaricare.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { assets } from '../assets';
import { HAIR, PANTS, type Crowd } from './crowd';
export type Figura = 'uomo' | 'uomo2' | 'uomo3' | 'donna' | 'donna2' | 'donna3';
import { posa } from './posa';
import { Scheletro } from './scheletro';

export interface Spettatore {
  x: number;
  y?: number; // piano su cui sta (seduto: quello della seduta)
  z: number;
  yaw: number;
  maglia: THREE.Color;
}

const PARTE = { maglia: 0, calzoni: 1, pelle: 2, scarpe: 3 };
const SPALLA = { x: 0.17, y: 1.38 };

/** Che cosa copre un punto del corpo, dall'osso che lo muove di più. */
function vestito(osso: string, divisa: boolean): number {
  if (/^(thigh|calf|pelvis|root)/.test(osso)) return PARTE.calzoni;
  if (/^(foot|ball)/.test(osso)) return PARTE.scarpe;
  if (divisa || /^(spine|clavicle|upperarm)/.test(osso)) return PARTE.maglia;
  return PARTE.pelle;
}

/** Corpo (con i vestiti) e capelli di una figura, fermi in piedi. */
function figura(nome: Figura, k: number, seduti: boolean): { corpo: THREE.BufferGeometry; capelli: THREE.BufferGeometry; pelle: THREE.Texture | null; chioma: THREE.Texture | null } {
  const file = { lontano: assets.figure[nome]! };
  // si mettono in posa le ossa del modello caricato e poi si rimettono com'erano
  const vero = file.lontano.scene;
  const riposo = new Map<THREE.Object3D, [THREE.Vector3, THREE.Quaternion]>();
  vero.traverse((o) => riposo.set(o, [o.position.clone(), o.quaternion.clone()]));
  const s = new Scheletro(vero);
  const p = posa({ vel: 0, fase: 0, frena: 0, attesa: 0, tempo: k * 1.7, lato: k % 2 ? 1 : -1 }, s.misure);
  if (seduti) {
    p.anca = s.misure.stinco + s.misure.caviglia + 0.09;
    p.busto = 6 + (k % 3) * 7;
    p.gambe = [{ anca: 86, ginocchio: 88 + (k % 2) * 8, caviglia: 0, dita: 0 }, { anca: 88, ginocchio: 94 - (k % 2) * 8, caviglia: 0, dita: 0 }];
    p.braccia = [{ spalla: 28, gomito: 52 + k * 4, apre: 9 }, { spalla: 30, gomito: 48 + k * 5, apre: 9 }];
  }
  s.applica(p);
  const seduta = seduti ? p.anca - 0.09 : 0;
  vero.updateMatrixWorld(true);
  const pezzi: THREE.BufferGeometry[] = [];
  let capelli!: THREE.BufferGeometry;
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  vero.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const nomeMat = (m.material as THREE.Material).name;
    const da = m.geometry;
    const n = da.attributes.position.count;
    const pos = new Float32Array(n * 3);
    const parte = new Float32Array(n);
    const braccio = new Float32Array(n);
    const uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const ji = da.attributes.skinIndex;
      const jw = da.attributes.skinWeight;
      let forte = 0;
      let peso = 0;
      for (let j = 0; j < 4; j++) {
        const q = jw.getComponent(i, j);
        const nomeOsso = m.skeleton.bones[ji.getComponent(i, j)].name;
        if (q > peso) [forte, peso] = [ji.getComponent(i, j), q];
        if (/^(upperarm|lowerarm|hand|index|middle|ring|pinky|thumb)/.test(nomeOsso)) braccio[i] += nomeOsso.endsWith('_l') ? q : -q;
      }
      parte[i] = vestito(m.skeleton.bones[forte].name, nomeMat === 'divisa');
      v.fromBufferAttribute(da.attributes.position, i);
      w.fromBufferAttribute(da.attributes.normal, i);
      // la stoffa sta un po' staccata dalla pelle
      if (nomeMat === 'corpo' && parte[i] !== PARTE.pelle) v.addScaledVector(w, parte[i] === PARTE.calzoni ? 0.017 : 0.008);
      m.applyBoneTransform(i, v);
      v.applyMatrix4(m.matrixWorld);
      v.y -= seduta; // la seduta (o il suolo) è lo zero
      v.toArray(pos, i * 3);
      uv.set([da.attributes.uv.getX(i), da.attributes.uv.getY(i)], i * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aPart', new THREE.BufferAttribute(parte, 1));
    g.setAttribute('aArm', new THREE.BufferAttribute(braccio, 1));
    g.setIndex(da.index!.clone());
    g.computeVertexNormals();
    if (nomeMat === 'capelli') capelli = g;
    else pezzi.push(g);
  });
  riposo.forEach(([p, q], o) => {
    o.position.copy(p);
    o.quaternion.copy(q);
  });
  vero.updateMatrixWorld(true);
  const mappe: Record<string, THREE.Texture | null> = {};
  file.lontano.scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m) mappe[m.name] = m.map;
  });
  return { corpo: mergeGeometries(pezzi)!, capelli, pelle: mappe.corpo, chioma: mappe.capelli };
}

/** Colora i vestiti e fa muovere la gente: oscilla, e quando si esulta salta con le braccia in alto. */
function materiale(map: THREE.Texture | null, capelli: boolean, uTime: { value: number }, uCheer: { value: number }, spalla: number): THREE.Material {
  const mat = new THREE.MeshLambertMaterial(capelli ? { map, alphaTest: 0.42, side: THREE.DoubleSide } : { map });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.uniforms.uCheer = uCheer;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uCheer; attribute float aPart; attribute float aArm; attribute vec3 aSopra; attribute vec3 aSotto; varying vec3 vSopra; varying vec3 vSotto; varying vec4 vParte;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSopra = aSopra; vSotto = aSotto;
        vParte = vec4(equal(vec4(floor(aPart + 0.5)), vec4(0.0, 1.0, 2.0, 3.0)));
        float rnd = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        float ph = rnd * 6.2831;
        float cheer = uCheer * step(0.3, rnd);
        float a = -abs(aArm) * cheer * (2.5 + 0.35 * sin(uTime * 9.0 + ph));
        vec3 spalla = vec3(sign(aArm) * ${SPALLA.x}, ${spalla.toFixed(2)}, 0.0);
        vec3 q = transformed - spalla;
        transformed = spalla + vec3(q.x, q.y * cos(a) - q.z * sin(a), q.y * sin(a) + q.z * cos(a));
        transformed.x += sin(uTime * 1.1 + ph) * 0.012 * max(position.y, 0.0);
        transformed.y += cheer * abs(sin(uTime * 8.0 + ph)) * 0.16;`,
      );
    // fra un vertice e l'altro vince il capo che pesa di più: gli orli restano netti
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSopra; varying vec3 vSotto; varying vec4 vParte;').replace(
      '#include <color_fragment>',
      capelli
        ? 'diffuseColor.rgb *= vSopra;'
        : `float forte = max(max(vParte.x, vParte.y), max(vParte.z, vParte.w));
           if (forte == vParte.x) diffuseColor.rgb = vSopra; else if (forte == vParte.y) diffuseColor.rgb = vSotto; else if (forte == vParte.w) diffuseColor.rgb = vSotto * 0.35 + 0.02;`,
    );
  };
  mat.customProgramCacheKey = () => `spettatori-${capelli}-${spalla}`;
  return mat;
}

export function creaSpettatori(gente: Spettatore[], rnd: () => number, uTime: { value: number }, uCheer: { value: number }, seduti = false): Crowd {
  const nomi = Object.keys(assets.figure) as Figura[];
  const group = new THREE.Group();
  const tutti: THREE.InstancedMesh[] = [];
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  nomi.forEach((nome, k) => {
    const f = figura(nome, k, seduti);
    const donna = nome.startsWith('donna');
    // metà piazza per volta: quella alle spalle della telecamera non si disegna
    for (const nord of [true, false]) {
      const chi = gente.filter((p, i) => i % nomi.length === k && p.z < 0 === nord);
      if (!chi.length) continue;
      const coppia = [f.corpo.clone(), f.capelli.clone()].map((g, i) => new THREE.InstancedMesh(g, materiale(i ? f.chioma : f.pelle, i === 1, uTime, uCheer, seduti ? 0.58 : SPALLA.y), chi.length));
      const sopra = [new Float32Array(chi.length * 3), new Float32Array(chi.length * 3)];
      const sotto = new Float32Array(chi.length * 3);
      chi.forEach((p, i) => {
        o.position.set(p.x, p.y ?? 0, p.z);
        o.rotation.y = p.yaw + (rnd() - 0.5) * 0.7;
        o.scale.setScalar((donna ? 0.95 : 0.98) + rnd() * 0.08);
        o.updateMatrix();
        coppia.forEach((m) => m.setMatrixAt(i, o.matrix));
        p.maglia.toArray(sopra[0], i * 3);
        c.set(HAIR[Math.floor(rnd() * HAIR.length)]).multiplyScalar(1.5).toArray(sopra[1], i * 3);
        c.set(PANTS[Math.floor(rnd() * PANTS.length)]).toArray(sotto, i * 3);
      });
      coppia.forEach((m, i) => {
        m.geometry.setAttribute('aSopra', new THREE.InstancedBufferAttribute(sopra[i], 3));
        m.geometry.setAttribute('aSotto', new THREE.InstancedBufferAttribute(sotto, 3));
        m.computeBoundingSphere();
        m.boundingSphere!.radius += 1;
        tutti.push(m);
        group.add(m);
      });
    }
  });
  return {
    group,
    setDensity(k) {
      for (const m of tutti) m.count = Math.max(1, Math.round(m.instanceMatrix.count * Math.min(1, Math.max(0, k))));
    },
  };
}
