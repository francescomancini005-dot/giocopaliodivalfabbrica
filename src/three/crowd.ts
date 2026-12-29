// Pubblico sulle tribune: persone sedute a pochi poligoni, tutte in un solo disegno (instancing).
// Ogni persona ha i suoi colori (maglia, pantaloni, pelle, capelli) e la sua direzione (guarda la pista).
// Il movimento è nella scheda video: dondolano, saltano e alzano le braccia quando si fa punto.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface Person {
  x: number;
  y: number; // piano del gradone
  z: number;
  yaw: number; // direzione dello sguardo
  shirt: THREE.Color;
  flag?: boolean;
}

const PART = { shirt: 0, pants: 1, skin: 2, hair: 3 };

/**
 * Una persona seduta che guarda verso +z, leggera (circa 110 triangoli: dalla pista non si vede la differenza,
 * ma sono quasi duemila persone). Niente facce nascoste: busto e braccia senza tappi, gambe senza il lato dietro.
 */
function personGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, part: number, arm = 0) => {
    const g2 = g.index ? g.toNonIndexed() : g;
    const n = g2.attributes.position.count;
    g2.setAttribute('aPart', new THREE.Float32BufferAttribute(new Array(n).fill(part), 1));
    g2.setAttribute('aArm', new THREE.Float32BufferAttribute(new Array(n).fill(arm), 1));
    g2.deleteAttribute('uv');
    parts.push(g2);
  };
  // bacino e cosce (sedute, in avanti)
  add(new THREE.BoxGeometry(0.34, 0.14, 0.44).translate(0, 0.07, 0.12), PART.pants);
  // gambe giù dal ginocchio (prismi a 4 lati, aperti sopra e sotto)
  for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.07, 0.065, 0.42, 4, 1, true).rotateY(Math.PI / 4).translate(s * 0.09, -0.15, 0.32), PART.pants);
  // busto (aperto: sopra c'è la testa, sotto il bacino)
  add(new THREE.CylinderGeometry(0.16, 0.15, 0.5, 6, 1, true).scale(1, 1, 0.72).translate(0, 0.38, 0), PART.shirt);
  // spalle: un tappo sopra il busto
  add(new THREE.CircleGeometry(0.16, 6).rotateX(-Math.PI / 2).scale(1, 1, 0.72).translate(0, 0.63, 0), PART.shirt);
  // braccia lungo i fianchi, un po' in avanti (aArm: si alzano quando si esulta); la punta è la mano
  for (const s of [-1, 1]) {
    const arm = new THREE.CylinderGeometry(0.05, 0.04, 0.46, 4, 1, true).translate(0, -0.23, 0).rotateX(-0.35).translate(s * 0.2, 0.6, 0.02);
    add(arm, PART.shirt, s);
  }
  // testa e capelli sopra
  add(new THREE.SphereGeometry(0.11, 6, 4).scale(0.92, 1.12, 1).translate(0, 0.77, 0.01), PART.skin);
  add(new THREE.SphereGeometry(0.115, 6, 2, 0, Math.PI * 2, 0, Math.PI * 0.5).translate(0, 0.8, -0.01), PART.hair);
  const g = mergeGeometries(parts)!;
  g.computeVertexNormals();
  return g;
}

/** Spicchi del pubblico (attorno al centro del campo): ognuno si disegna solo se la telecamera lo inquadra. */
const SECTORS = 16;

const SKIN = ['#f1c9a5', '#e0ac85', '#c68863', '#8d5a3b', '#f5d6bc'];
export const HAIR = ['#2a1d14', '#3b2a1e', '#5a3d25', '#141414', '#8a6a3a', '#bfbfbf', '#a0522d'];
export const PANTS = ['#2b3a55', '#3d4f73', '#1e1e1e', '#5b5448', '#2f4a2f', '#6b6b6b', '#d9d4c8'];

/** Il pubblico: un gruppo di spicchi; density (0…1) toglie a caso una parte delle persone (schermo diviso). */
export interface Crowd {
  group: THREE.Group;
  setDensity(k: number): void;
}

export function buildCrowd(people: Person[], rnd: () => number, uniforms: { uTime: { value: number }; uCheer: { value: number } }): Crowd {
  const base = personGeometry();
  const mat = crowdMaterial(uniforms);
  // spicchi per angolo attorno al centro; dentro ogni spicchio l'ordine è mescolato, così togliendo le ultime
  // persone se ne va un po' di pubblico qua e là (non un blocco intero)
  const buckets: Person[][] = Array.from({ length: SECTORS }, () => []);
  for (const p of people) {
    const a = Math.atan2(p.z, p.x);
    buckets[Math.min(SECTORS - 1, Math.floor(((a + Math.PI) / (Math.PI * 2)) * SECTORS))].push(p);
  }
  const group = new THREE.Group();
  const meshes: THREE.InstancedMesh[] = [];
  for (const b of buckets) {
    if (!b.length) continue;
    for (let i = b.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [b[i], b[j]] = [b[j], b[i]];
    }
    const mesh = buildChunk(base, mat, b, rnd);
    meshes.push(mesh);
    group.add(mesh);
  }
  return {
    group,
    setDensity(k: number) {
      for (const m of meshes) m.count = Math.max(1, Math.round(m.instanceMatrix.count * Math.min(1, Math.max(0, k))));
    },
  };
}

function buildChunk(base: THREE.BufferGeometry, mat: THREE.Material, people: Person[], rnd: () => number): THREE.InstancedMesh {
  const geo = base.clone();
  const n = people.length;
  const shirt = new Float32Array(n * 3);
  const pants = new Float32Array(n * 3);
  const skin = new Float32Array(n * 3);
  const hair = new Float32Array(n * 3);
  const c = new THREE.Color();
  // Color.set('#…') converte già da sRGB a lineare: una seconda conversione scuriva tutta la folla
  const pick = (a: string[]) => c.set(a[Math.floor(rnd() * a.length)]);
  people.forEach((p, i) => {
    const sc = p.shirt.clone().multiplyScalar(0.85 + rnd() * 0.25);
    shirt.set([sc.r, sc.g, sc.b], i * 3);
    pick(PANTS);
    pants.set([c.r, c.g, c.b], i * 3);
    pick(SKIN);
    skin.set([c.r, c.g, c.b], i * 3);
    pick(HAIR);
    hair.set([c.r, c.g, c.b], i * 3);
  });
  geo.setAttribute('aShirt', new THREE.InstancedBufferAttribute(shirt, 3));
  geo.setAttribute('aPants', new THREE.InstancedBufferAttribute(pants, 3));
  geo.setAttribute('aSkin', new THREE.InstancedBufferAttribute(skin, 3));
  geo.setAttribute('aHair', new THREE.InstancedBufferAttribute(hair, 3));
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const s = new THREE.Vector3();
  people.forEach((p, i) => {
    const k = 0.92 + rnd() * 0.16; // persone di altezze diverse
    s.set(k, k, k);
    q.setFromAxisAngle(up, p.yaw + (rnd() - 0.5) * 0.4);
    m.compose(new THREE.Vector3(p.x, p.y, p.z), q, s);
    mesh.setMatrixAt(i, m);
  });
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  // ingombro per il taglio fuori inquadratura (con un margine per i saltelli e le braccia alzate)
  mesh.computeBoundingSphere();
  if (mesh.boundingSphere) mesh.boundingSphere.radius += 1;
  return mesh;
}

function crowdMaterial(uniforms: { uTime: { value: number }; uCheer: { value: number } }): THREE.Material {
  const mat = new THREE.MeshLambertMaterial();
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.uniforms.uCheer = uniforms.uCheer;
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uCheer;
        attribute float aPart;
        attribute float aArm;
        attribute vec3 aShirt;
        attribute vec3 aPants;
        attribute vec3 aSkin;
        attribute vec3 aHair;
        varying vec3 vPC;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPC = aPart < 0.5 ? aShirt : aPart < 1.5 ? aPants : aPart < 2.5 ? aSkin : aHair;
        vec4 ip = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float rnd = fract(sin(dot(ip.xz, vec2(12.9898, 78.233))) * 43758.5453);
        float ph = rnd * 6.2831;
        // quando si esulta: braccia in alto (ruotano attorno alla spalla), saltelli
        float cheer = uCheer * step(0.35, rnd);
        if (abs(aArm) > 0.5) {
          float a = -cheer * (2.4 + 0.4 * sin(uTime * 9.0 + ph));
          vec3 sh = vec3(aArm * 0.2, 0.6, 0.02);
          vec3 q = transformed - sh;
          float cs = cos(a), sn = sin(a);
          q = vec3(q.x, q.y * cs - q.z * sn, q.y * sn + q.z * cs);
          transformed = sh + q;
        }
        transformed.y += 0.02 * sin(uTime * 2.2 + ph) + cheer * abs(sin(uTime * 9.0 + ph)) * 0.22;
        transformed.x += 0.015 * sin(uTime * 1.3 + ph);`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPC;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vPC;');
  };
  return mat;
}
