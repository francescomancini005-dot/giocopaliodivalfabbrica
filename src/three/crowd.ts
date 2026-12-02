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

/** Una persona seduta che guarda verso +z (circa 200 triangoli). */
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
  // gambe giù dal ginocchio
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.11, 0.42, 0.12).translate(s * 0.09, -0.15, 0.32), PART.pants);
  // busto
  add(new THREE.CylinderGeometry(0.16, 0.15, 0.5, 7).scale(1, 1, 0.72).translate(0, 0.38, 0), PART.shirt);
  // braccia lungo i fianchi, un po' in avanti (aArm: si alzano quando si esulta)
  for (const s of [-1, 1]) {
    const arm = new THREE.CylinderGeometry(0.05, 0.045, 0.44, 5).translate(0, -0.22, 0).rotateX(-0.35).translate(s * 0.2, 0.6, 0.02);
    add(arm, PART.shirt, s);
    add(new THREE.SphereGeometry(0.05, 5, 4).translate(0, -0.46, 0).rotateX(-0.35).translate(s * 0.2, 0.6, 0.02), PART.skin, s);
  }
  // collo e testa, capelli sopra
  add(new THREE.CylinderGeometry(0.05, 0.055, 0.08, 6).translate(0, 0.67, 0), PART.skin);
  add(new THREE.SphereGeometry(0.105, 8, 6).scale(0.92, 1.08, 1).translate(0, 0.8, 0.01), PART.skin);
  add(new THREE.SphereGeometry(0.11, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.55).translate(0, 0.82, -0.01), PART.hair);
  const g = mergeGeometries(parts)!;
  g.computeVertexNormals();
  return g;
}

const SKIN = ['#f1c9a5', '#e0ac85', '#c68863', '#8d5a3b', '#f5d6bc'];
const HAIR = ['#2a1d14', '#3b2a1e', '#5a3d25', '#141414', '#8a6a3a', '#bfbfbf', '#a0522d'];
const PANTS = ['#2b3a55', '#3d4f73', '#1e1e1e', '#5b5448', '#2f4a2f', '#6b6b6b', '#d9d4c8'];

export function buildCrowd(people: Person[], rnd: () => number, uniforms: { uTime: { value: number }; uCheer: { value: number } }): THREE.InstancedMesh {
  const geo = personGeometry();
  const n = people.length;
  const shirt = new Float32Array(n * 3);
  const pants = new Float32Array(n * 3);
  const skin = new Float32Array(n * 3);
  const hair = new Float32Array(n * 3);
  const c = new THREE.Color();
  const pick = (a: string[]) => c.set(a[Math.floor(rnd() * a.length)]).convertSRGBToLinear();
  people.forEach((p, i) => {
    const sc = p.shirt.clone().convertSRGBToLinear().multiplyScalar(0.85 + rnd() * 0.25);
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
  return mesh;
}
