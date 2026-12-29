// (Preso dal Palio de Bastioli e adattato al campo di Valfabbrica.)
// Ciò che si muove attorno alla gara: bandiere e gonfaloni dei rioni, fumo dello sparo, coriandoli, polvere e fasci dei fari.
// Ogni gruppo è un disegno solo e il movimento lo calcola la scheda video.
import * as THREE from 'three';
import type { RioneId } from '../rules';
import { RIONI } from '../rioni';
import { MOBILE } from './graphics';

type Tempo = { value: number };

// ------------------------------------------------------------------ bandiere

export interface Bandiera {
  rione: RioneId;
  x: number;
  y: number; // altezza dell'attacco
  z: number;
  yaw: number; // verso cui guarda il drappo
  largo: number;
  alto: number;
  /** 0 = gonfalone appeso, 1 = bandiera sventolata da un tifoso */
  sventola: 0 | 1;
}

/** Drappi in tinta con una fascia, tutti in un disegno; quelle dei tifosi si agitano di più quando si esulta. */
export function creaBandiere(elenco: Bandiera[], uTime: Tempo, uCheer: Tempo): THREE.Group {
  const n = elenco.length;
  const drappo = new THREE.PlaneGeometry(1, 1, 4, 7).translate(0, -0.5, 0);
  const colA = new Float32Array(n * 3);
  const colB = new Float32Array(n * 3);
  const tipo = new Float32Array(n);
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.uniforms.uCheer = uCheer;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uCheer; attribute vec3 aA; attribute vec3 aB; attribute float aTipo; varying vec3 vA; varying vec3 vB; varying vec3 vD;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vA = aA; vB = aB; vD = vec3(uv, aTipo);
        float f = instanceMatrix[3].x * 3.1 + instanceMatrix[3].z * 1.7;
        if (aTipo < 0.5) {
          float giu = -position.y;
          transformed.z += sin(uTime * 1.5 + f - giu * 3.5) * 0.16 * giu + sin(uTime * 2.7 + f + position.x * 5.0) * 0.05 * giu;
        } else {
          float via = position.x + 0.5;
          float forza = 0.35 + uCheer;
          transformed.z += sin(uTime * 8.0 + f - via * 5.0) * 0.16 * via;
          transformed.y += sin(uTime * 6.0 + f - via * 3.0) * 0.08 * via - 0.12 * via;
          // l'asta oscilla: tutta la bandiera va di qua e di là
          transformed.x += sin(uTime * 3.4 + f) * 0.55 * forza;
          transformed.z += cos(uTime * 3.4 + f) * 0.2 * forza;
        }`,
      );
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vA; varying vec3 vB; varying vec3 vD;').replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      { vec2 u = vD.xy;
        if (vD.z < 0.5 && u.y < 0.16 - abs(u.x - 0.5) * 0.32) discard; // punta a coda di rondine
        float fascia = vD.z < 0.5 ? step(abs(u.x - 0.5), 0.13) : step(abs(u.y - 0.5), 0.13);
        float bordo = vD.z < 0.5 ? step(0.44, abs(u.x - 0.5)) + step(0.965, u.y) : 0.0;
        diffuseColor.rgb *= mix(vA, vB, clamp(fascia + bordo, 0.0, 1.0)); }`,
    );
  };
  const mesh = new THREE.InstancedMesh(drappo, mat, n);
  const aste = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.05, 0.05), new THREE.MeshLambertMaterial({ color: 0x3a2f22 }), n);
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  elenco.forEach((b, i) => {
    c.set(RIONI[b.rione].primary).toArray(colA, i * 3);
    c.set(RIONI[b.rione].secondary).toArray(colB, i * 3);
    tipo[i] = b.sventola;
    o.position.set(b.x, b.y, b.z);
    o.rotation.set(0, b.yaw, 0);
    o.scale.set(b.largo, b.alto, 1);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    // i gonfaloni hanno il braccio in alto; l'asta dei tifosi non si vede fra la gente
    o.scale.set(b.sventola ? 0.001 : b.largo * 1.12, 1, 1);
    o.updateMatrix();
    aste.setMatrixAt(i, o.matrix);
  });
  drappo.setAttribute('aA', new THREE.InstancedBufferAttribute(colA, 3));
  drappo.setAttribute('aB', new THREE.InstancedBufferAttribute(colB, 3));
  drappo.setAttribute('aTipo', new THREE.InstancedBufferAttribute(tipo, 1));
  mesh.frustumCulled = aste.frustumCulled = false;
  const g = new THREE.Group();
  g.add(mesh, aste);
  return g;
}

// ------------------------------------------------------------------ particelle

/** Quadratini sempre rivolti alla telecamera; "moto" calcola centro, misura e colore di ognuno dai suoi numeri a caso. */
function particelle(n: number, moto: string, forma: string, uniforms: Record<string, THREE.IUniform>, luminose: boolean): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry();
  const q = new THREE.PlaneGeometry(1, 1);
  g.index = q.index;
  g.setAttribute('position', q.attributes.position);
  g.setAttribute('uv', q.attributes.uv);
  const caso = new Float32Array(n * 4).map(() => Math.random());
  g.setAttribute('aCaso', new THREE.InstancedBufferAttribute(caso, 4));
  g.instanceCount = n;
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: luminose ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute vec4 aCaso; uniform float uTime; uniform float uDa; varying vec2 vUv; varying vec4 vCol;
        ${Object.keys(uniforms).includes('uColore') ? 'uniform vec3 uColore; uniform vec3 uColore2;' : ''}
        void main(){
          vUv = uv; vec3 p; vec2 s; float giro = 0.0; vec4 r = aCaso; float t = uTime - uDa;
          ${moto}
          vec4 v = modelViewMatrix * vec4(p, 1.0);
          vec2 k = position.xy * s; float a = cos(giro), b = sin(giro);
          v.xy += vec2(k.x * a - k.y * b, k.x * b + k.y * a);
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: `varying vec2 vUv; varying vec4 vCol;
        void main(){ vec4 c = vCol; ${forma} gl_FragColor = c;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = 5;
  return m;
}

const TONDO = 'c.a *= pow(max(0.0, 1.0 - length(vUv - 0.5) * 2.0), 1.6);';
const DURATA = { fumo: 3.4, coriandoli: 7 };

export class Particelle {
  readonly gruppo = new THREE.Group();
  private readonly fumo: THREE.Mesh;
  private readonly coriandoli: THREE.Mesh;
  private readonly daFumo = { value: -99 };
  private readonly daCoriandoli = { value: -99 };
  private readonly colore = { value: new THREE.Color() };
  private readonly colore2 = { value: new THREE.Color() };
  /** Polvere sospesa nella luce dei fari (solo di sera). */
  polvere: THREE.Mesh | null = null;

  /** traguardo: metà della linea d'arrivo (dove cadono i coriandoli); l'altra posizione è quella della pistola dello starter. */
  constructor(private readonly uTime: Tempo, traguardo: THREE.Vector3, mossiere: THREE.Vector3, larghezza: number) {
    const v = (p: THREE.Vector3) => `vec3(${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`;
    this.fumo = particelle(
      30,
      `float e = clamp(t / ${DURATA.fumo.toFixed(1)}, 0.0, 1.0); float via = 1.0 - exp(-t * (2.0 + r.x * 3.0));
       p = ${v(mossiere)} + (r.xyz - 0.5) * vec3(1.7, 1.1, 1.7) * via + vec3(-0.35 * t, 0.3 * t + r.w * 0.5 * via, 0.0);
       s = vec2(0.25 + 1.5 * via + 0.35 * t); giro = r.w * 6.28 + t * (r.x - 0.5);
       vCol = vec4(vec3(0.42, 0.42, 0.46) + 2.2 * exp(-t * 18.0) * vec3(1.0, 0.75, 0.4), 0.42 * (1.0 - e) * (1.0 - e));`,
      TONDO,
      { uTime, uDa: this.daFumo },
      false,
    );
    this.coriandoli = particelle(
      MOBILE ? 220 : 520,
      `float lato = r.x < 0.5 ? -1.0 : 1.0; float ritardo = r.y * 0.35; float q = max(0.0, t - ritardo);
       float freno = (1.0 - exp(-q * 1.7)) / 1.7;
       vec3 spinta = vec3(-lato * (0.6 + r.z * 5.4), 8.0 + r.w * 6.5, (fract(r.y * 7.3) - 0.5) * 16.0);
       p = ${v(traguardo)} + vec3(lato * ${(larghezza / 2).toFixed(2)}, 0.0, 0.0) + spinta * freno + vec3(0.0, -1.25 * max(0.0, q - 0.4), 0.0);
       p.xz += vec2(sin(q * 2.2 + r.z * 6.28), cos(q * 1.8 + r.w * 6.28)) * 0.28 * min(q, 1.0);
       float fermo = step(p.y, 0.03); p.y = max(p.y, 0.03);
       float gira = abs(cos(q * (4.0 + r.w * 7.0) + r.x * 6.28));
       s = vec2(0.075, 0.12 * mix(0.15 + 0.85 * gira, 0.35, fermo)); giro = r.z * 6.28 + q * (r.y - 0.5) * 3.0 * (1.0 - fermo);
       float quale = fract(r.x * 13.7); vec3 tinta = quale < 0.45 ? uColore : quale < 0.72 ? uColore2 : vec3(1.0, 0.72, 0.2);
       vCol = vec4(tinta * (0.55 + 0.75 * gira), smoothstep(0.0, 0.05, t - ritardo) * (1.0 - smoothstep(${(DURATA.coriandoli - 1.2).toFixed(1)}, ${DURATA.coriandoli.toFixed(1)}, t)));`,
      '',
      { uTime, uDa: this.daCoriandoli, uColore: this.colore, uColore2: this.colore2 },
      false,
    );
    this.fumo.visible = this.coriandoli.visible = false;
    this.gruppo.add(this.fumo, this.coriandoli);
    // polvere sospesa nella luce dei fari
    if (!MOBILE) {
      this.polvere = particelle(
          900,
          `p = vec3(-62.0 + fract(r.x + uTime * 0.0009 * (r.w - 0.3)) * 124.0, 0.4 + fract(r.y + uTime * (0.004 + r.w * 0.006)) * 8.0, -32.0 + r.z * 64.0);
           p.x += sin(uTime * 0.35 + r.w * 6.28) * 0.7; p.y += sin(uTime * 0.5 + r.x * 6.28) * 0.25;
           s = vec2(0.02 + 0.03 * r.w); float lontano = length((modelViewMatrix * vec4(p, 1.0)).xyz);
           vCol = vec4(vec3(1.0, 0.93, 0.8), (0.35 + 0.35 * sin(uTime * (0.6 + r.x) + r.y * 6.28)) * smoothstep(1.0, 2.5, lontano) * (1.0 - smoothstep(14.0, 26.0, lontano)));`,
          TONDO,
          { uTime, uDa: { value: 0 } },
          true,
        );
      this.polvere.visible = false;
      this.gruppo.add(this.polvere);
    }
  }

  sparo(): void {
    this.daFumo.value = this.uTime.value;
  }

  festa(rione: RioneId): void {
    this.colore.value.set(RIONI[rione].primary);
    this.colore2.value.set(RIONI[rione].secondary);
    this.daCoriandoli.value = this.uTime.value;
  }

  /** Per la preparazione della scheda video si mostrano tutte; altrimenti solo finché durano. */
  aggiorna(tutte = false): void {
    const t = this.uTime.value;
    this.fumo.visible = tutte || t - this.daFumo.value < DURATA.fumo;
    this.coriandoli.visible = tutte || t - this.daCoriandoli.value < DURATA.coriandoli;
  }

  spegni(): void {
    this.daFumo.value = this.daCoriandoli.value = -99;
  }
}

// ------------------------------------------------------------------ fasci dei fari

/** Un cono di luce appena visibile per ogni faro: più intenso vicino alla lampada, sfumato ai bordi. */
export function creaFasci(fari: THREE.Vector3[], versi: THREE.Vector3[], L = 19, apertura = 5.2): THREE.InstancedMesh {
  const g = new THREE.CylinderGeometry(0.5, apertura, L, 20, 1, true).translate(0, -L / 2, 0);
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying float vGiu; varying vec3 vN; varying vec3 vV;
      void main(){ vGiu = 1.0 - uv.y; vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vN = normalMatrix * mat3(instanceMatrix) * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying float vGiu; varying vec3 vN; varying vec3 vV;
      void main(){ float bordo = pow(abs(dot(normalize(vN), normalize(vV))), 2.5);
        gl_FragColor = vec4(vec3(0.75, 0.84, 1.0) * bordo * pow(max(0.0, 1.0 - vGiu), 1.8) * 0.085, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(g, m, fari.length);
  const uno = new THREE.Vector3(1, 1, 1);
  fari.forEach((p, i) => {
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), versi[i].clone().normalize());
    mesh.setMatrixAt(i, new THREE.Matrix4().compose(p, q, uno));
  });
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}
