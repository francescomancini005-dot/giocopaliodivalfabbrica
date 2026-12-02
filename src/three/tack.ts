// Sella, gualdrappa e sottopancia del cavallo realistico, "cuciti" sullo scheletro del cavallo:
// si piegano con la schiena a ogni falcata e la gualdrappa ondeggia sui fianchi.
// La forma si ricava dal cavallo stesso: si misura il "barile" (sezione del torace) dai suoi vertici.
import * as THREE from 'three';
import { assets } from '../assets';
import type { Rione } from '../rioni';
import { pbr } from './graphics';

const Z0 = -0.75; // da dove a dove si misura il torace (metri, asse del cavallo: +z = muso)
const Z1 = 0.55;
const NZ = 26;
const NT = 72; // spicchi attorno all'asse (5° l'uno)

interface Profile {
  cy: number; // altezza dell'asse del torace
  r: Float32Array; // raggio della superficie per (fetta z, angolo)
}

const profiles = new Map<string, Profile>();

/** Misura la superficie del torace: per ogni fetta lungo il cavallo e ogni angolo, quanto è lontana dall'asse. */
function measure(root: THREE.Object3D, coat: THREE.SkinnedMesh[], top: number): Profile {
  const cy = top - 0.36;
  const r = new Float32Array(NZ * NT);
  const v = new THREE.Vector3();
  for (const m of coat) {
    const n = m.geometry.attributes.position.count;
    for (let i = 0; i < n; i++) {
      m.getVertexPosition(i, v);
      m.localToWorld(v);
      root.worldToLocal(v);
      const zi = Math.round(((v.z - Z0) / (Z1 - Z0)) * (NZ - 1));
      if (zi < 0 || zi >= NZ) continue;
      const dy = v.y - cy;
      if (Math.abs(v.x) > 0.6 || dy < -0.75) continue; // gambe e collo lontani
      const th = Math.atan2(v.x, dy); // 0 = in alto, +π/2 = fianco sinistro
      const ti = ((Math.round((th / (Math.PI * 2)) * NT) % NT) + NT) % NT;
      const rr = Math.hypot(v.x, dy);
      if (rr > r[zi * NT + ti]) r[zi * NT + ti] = rr;
    }
  }
  // buchi (spicchi senza vertici): media dei vicini
  for (let pass = 0; pass < 4; pass++) {
    for (let zi = 0; zi < NZ; zi++) {
      for (let ti = 0; ti < NT; ti++) {
        if (r[zi * NT + ti] > 0) continue;
        let s = 0;
        let c = 0;
        for (const [dz, dt] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          const z2 = zi + dz;
          const t2 = (ti + dt + NT) % NT;
          if (z2 < 0 || z2 >= NZ) continue;
          const x = r[z2 * NT + t2];
          if (x > 0) {
            s += x;
            c++;
          }
        }
        if (c) r[zi * NT + ti] = s / c;
      }
    }
  }
  return { cy, r };
}

/** Punto sulla superficie del torace (con uno spessore "off" sopra la pelle). */
function surf(p: Profile, z: number, th: number, off: number, out: THREE.Vector3): THREE.Vector3 {
  const fz = Math.max(0, Math.min(NZ - 1.001, ((z - Z0) / (Z1 - Z0)) * (NZ - 1)));
  let ft = (th / (Math.PI * 2)) * NT;
  ft = ((ft % NT) + NT) % NT;
  const z0 = Math.floor(fz);
  const t0 = Math.floor(ft);
  const t1 = (t0 + 1) % NT;
  const a = fz - z0;
  const b = ft - t0;
  const R = (zi: number, ti: number) => p.r[zi * NT + ti] || 0.33;
  const rr = (1 - a) * ((1 - b) * R(z0, t0) + b * R(z0, t1)) + a * ((1 - b) * R(z0 + 1, t0) + b * R(z0 + 1, t1));
  return out.set(Math.sin(th) * (rr + off), p.cy + Math.cos(th) * (rr + off), z);
}

/** Griglia che segue il torace: z da za a zb, angolo da ta a tb; off(z, θ) = spessore sopra la pelle. */
function shell(
  p: Profile, za: number, zb: number, ta: number, tb: number, nz: number, nt: number,
  off: (z: number, th: number) => number, edge?: (z: number, th: number) => number,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const ed: number[] = [];
  const v = new THREE.Vector3();
  for (let j = 0; j <= nz; j++) {
    const z = za + ((zb - za) * j) / nz;
    for (let i = 0; i <= nt; i++) {
      const th = ta + ((tb - ta) * i) / nt;
      surf(p, z, th, off(z, th), v);
      pos.push(v.x, v.y, v.z);
      uv.push(i / nt, 1 - j / nz);
      ed.push(edge ? edge(z, th) : 0);
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nt; i++) {
      const a = j * (nt + 1) + i;
      const b = a + nt + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aEdge', new THREE.Float32BufferAttribute(ed, 1));
  g.setIndex(idx);
  return g;
}

/** Gualdrappa: colore del rione, bordo, stemma su entrambi i fianchi. */
function clothTexture(r: Rione): THREE.CanvasTexture {
  const W = 512;
  const H = 320;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = r.primary;
  g.fillRect(0, 0, W, H);
  // trama leggera della stoffa
  for (let y = 0; y < H; y += 3) {
    g.fillStyle = `rgba(0,0,0,${0.03 + (y % 6 ? 0 : 0.03)})`;
    g.fillRect(0, y, W, 1);
  }
  const trim = r.id === 'osteria' ? r.secondary : r.secondary === '#ffffff' ? '#ffffff' : r.secondary;
  g.fillStyle = trim;
  g.fillRect(0, 0, 18, H); // bordo in basso sul fianco destro
  g.fillRect(W - 18, 0, 18, H); // bordo in basso sul fianco sinistro
  g.fillRect(0, 0, W, 10);
  g.fillRect(0, H - 10, W, 10);
  g.fillStyle = '#d4a92a'; // filetto dorato
  g.fillRect(24, 0, 4, H);
  g.fillRect(W - 28, 0, 4, H);
  const img = assets.stemmi[r.id];
  if (img) {
    const s = 92 / img.width;
    const w = img.width * s;
    const h = img.height * s;
    // u (x della tela) = giro attorno al torace, v (y della tela) = lungo il cavallo (y cresce verso il muso).
    // fianco sinistro (u alto): giù = u che cresce; destra di chi guarda = verso la coda (y che cala)
    g.setTransform(0, -s, s, 0, W * 0.8 - h / 2, H * 0.5 + w / 2);
    g.drawImage(img, 0, 0);
    // fianco destro (u basso): giù = u che cala; destra di chi guarda = verso il muso (y che cresce)
    g.setTransform(0, s, -s, 0, W * 0.2 + h / 2, H * 0.5 - w / 2);
    g.drawImage(img, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const sstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Costruisce i finimenti e li lega alle ossa della schiena del cavallo.
 * Restituisce le uniform dell'ondeggiare (fase della falcata).
 */
export function buildHorseTack(
  root: THREE.Object3D, model: THREE.Object3D, top: number, rione: Rione, boneNames: string[],
): { phase: { value: number }; speed: { value: number } } | null {
  const coat: THREE.SkinnedMesh[] = [];
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (m.isSkinnedMesh && (m.material as THREE.Material).name === 'horse_coat') coat.push(m);
  });
  if (!coat.length) return null;
  root.updateMatrixWorld(true);
  let prof = profiles.get('real');
  if (!prof) {
    prof = measure(root, coat, top);
    profiles.set('real', prof);
  }
  const p = prof;
  const skel = coat[0].skeleton;
  const bones = boneNames
    .map((n) => skel.bones.find((b) => b.name === n || b.name === THREE.PropertyBinding.sanitizeNodeName(n)))
    .filter((b): b is THREE.Bone => !!b);
  if (!bones.length) return null;
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const bonePos = bones.map((b) => b.getWorldPosition(new THREE.Vector3()).applyMatrix4(toRoot));
  const boneIdx = bones.map((b) => skel.bones.indexOf(b));
  const uniforms = { phase: { value: 0 }, speed: { value: 0 } };
  const D = THREE.MathUtils.degToRad;

  /** Trasforma la geometria (coordinate del cavallo) nello spazio di "legatura" dello scheletro e la pesa sulle ossa. */
  const skin = (geo: THREE.BufferGeometry, mat: THREE.Material): THREE.SkinnedMesh => {
    const pos = geo.attributes.position;
    const si = new Uint16Array(pos.count * 4);
    const sw = new Float32Array(pos.count * 4);
    const v = new THREE.Vector3();
    const M = new THREE.Matrix4();
    const tmp = new THREE.Matrix4();
    const bindInv = coat[0].bindMatrix.clone().invert();
    const rootW = root.matrixWorld;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      // le due ossa più vicine (lungo la schiena)
      const d = bonePos.map((bp, k) => [k, Math.hypot(v.z - bp.z, (v.y - bp.y) * 0.3)] as [number, number]).sort((a, b) => a[1] - b[1]);
      const [k1, d1] = d[0];
      const [k2, d2] = d[1] ?? d[0];
      let w1 = 1 / (d1 + 0.02);
      let w2 = 1 / (d2 + 0.02);
      const s = w1 + w2;
      w1 /= s;
      w2 /= s;
      si.set([boneIdx[k1], boneIdx[k2], 0, 0], i * 4);
      sw.set([w1, w2, 0, 0], i * 4);
      // matrice di deformazione attuale (miscela delle due ossa), invertita: dal mondo allo spazio di legatura
      M.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      for (const [k, w] of [[k1, w1], [k2, w2]] as [number, number][]) {
        tmp.multiplyMatrices(skel.bones[boneIdx[k]].matrixWorld, skel.boneInverses[boneIdx[k]]);
        for (let e = 0; e < 16; e++) M.elements[e] += tmp.elements[e] * w;
      }
      v.applyMatrix4(rootW).applyMatrix4(M.invert()).applyMatrix4(bindInv);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    geo.computeVertexNormals();
    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    coat[0].parent!.add(mesh);
    mesh.bind(skel, coat[0].bindMatrix);
    return mesh;
  };

  // gualdrappa: dal garrese alle reni, scende sui fianchi; i bordi in basso ondeggiano
  const cloth = new THREE.MeshStandardMaterial({ map: clothTexture(rione), roughness: 0.9, side: THREE.DoubleSide });
  cloth.onBeforeCompile = (sh) => {
    sh.uniforms.uPhase = uniforms.phase;
    sh.uniforms.uSpeed = uniforms.speed;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aEdge;\nuniform float uPhase;\nuniform float uSpeed;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float sway = sin(uPhase * 6.2832 + position.z * 2.0) * aEdge * (0.012 + 0.03 * uSpeed);
        transformed += objectNormal * sway;`,
      );
  };
  const clothGeo = shell(p, -0.6, 0.3, D(-100), D(100), 18, 40, () => 0.018, (_z, th) => sstep(D(45), D(100), Math.abs(th)) ** 1.5);
  skin(clothGeo, cloth);

  // sella in cuoio: seduta incavata, arcione davanti e paletta dietro rialzati
  const leather = pbr('leather', 1, { color: 0x6e4a32 });
  const seatOff = (z: number, th: number) => {
    const side = Math.abs(th) / D(55);
    return 0.045 + 0.1 * sstep(0.08, 0.2, z) + 0.12 * sstep(-0.24, -0.38, z) - 0.02 * side * side + 0.012 * (1 - side * side);
  };
  skin(shell(p, -0.38, 0.2, D(-55), D(55), 14, 18, seatOff), leather);
  // bordo della sella che scende fino alla gualdrappa (così non si vede "sotto")
  for (const zEnd of [-0.38, 0.2]) {
    const g = shell(p, zEnd, zEnd, D(-55), D(55), 1, 18, () => 0.02);
    // seconda fila al livello della sella
    const top2 = shell(p, zEnd, zEnd, D(-55), D(55), 1, 18, seatOff);
    const a = g.attributes.position;
    const b = top2.attributes.position;
    const n = 19;
    const pos: number[] = [];
    for (let i = 0; i < n; i++) pos.push(a.getX(i), a.getY(i), a.getZ(i));
    for (let i = 0; i < n; i++) pos.push(b.getX(i), b.getY(i), b.getZ(i));
    const idx: number[] = [];
    for (let i = 0; i < n - 1; i++) idx.push(i, i + 1, n + i, i + 1, n + i + 1, n + i);
    const wall = new THREE.BufferGeometry();
    wall.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    wall.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(n * 4).fill(0.5), 2));
    wall.setIndex(idx);
    skin(wall, new THREE.MeshStandardMaterial({ color: 0x4a2f1e, roughness: 0.52, side: THREE.DoubleSide })); // cuoio lucidato
  }
  // quartieri (falde di cuoio ai lati, sotto le cosce)
  for (const s of [-1, 1]) {
    const ta = s > 0 ? D(48) : D(-88);
    const tb = s > 0 ? D(88) : D(-48);
    skin(shell(p, -0.24, 0.16, ta, tb, 6, 8, () => 0.03), leather);
  }
  // sottopancia
  const strap = new THREE.MeshStandardMaterial({ color: 0x2a1d14, roughness: 0.6, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const ta = s > 0 ? D(85) : D(-180);
    const tb = s > 0 ? D(180) : D(-85);
    skin(shell(p, 0.06, 0.14, ta, tb, 1, 16, () => 0.012), strap);
  }
  return uniforms;
}
