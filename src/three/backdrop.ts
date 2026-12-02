// Paesaggio attorno al campo: colline umbre a campi coltivati, alberi (cipressi, querce, ulivi),
// il paese di Valfabbrica sulla collina con mura e torre. Tutto disegnato "in blocco" per restare leggero.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { seeded } from '../ui';

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Rumore dolce e deterministico (somma di onde): basta per colline credibili. */
function wave(x: number, z: number): number {
  return (
    Math.sin(x * 0.011 + Math.sin(z * 0.007) * 2) * 0.5 +
    Math.sin(z * 0.013 + Math.sin(x * 0.009) * 1.7) * 0.35 +
    Math.sin((x + z) * 0.027) * 0.15
  );
}

export const VILLAGE = { x: 40, z: -230 };

/** Altezza del terreno: piatto attorno al campo, colline sempre più alte allontanandosi, il colle del paese dietro le tribune. */
export function terrainHeight(x: number, z: number): number {
  const d = Math.hypot(x / 1.45, z);
  const far = smooth(105, 420, d);
  const hills = far * (45 + wave(x, z) * 38);
  const vx = (x - VILLAGE.x) / 95;
  const vz = (z - VILLAGE.z) / 70;
  const village = 52 * Math.exp(-(vx * vx + vz * vz));
  return hills + village * smooth(90, 160, d) - 0.25;
}

function facadeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 128, 128);
  // intonaco irregolare
  const rnd = seeded(31);
  for (let i = 0; i < 500; i++) {
    g.fillStyle = `rgba(120,100,80,${rnd() * 0.08})`;
    g.fillRect(rnd() * 128, rnd() * 128, 3, 3);
  }
  // finestre con le persiane verdi scure
  g.fillStyle = '#3c3a2e';
  for (const [x, y] of [[18, 22], [56, 22], [94, 22], [18, 72], [94, 72]]) g.fillRect(x, y, 16, 24);
  g.fillStyle = '#4a2f1d';
  g.fillRect(54, 78, 20, 50); // porta
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function stoneTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#b9a886';
  g.fillRect(0, 0, 128, 128);
  const rnd = seeded(17);
  for (let y = 0; y < 128; y += 12) {
    for (let x = (y / 12) % 2 ? -10 : 0; x < 128; x += 22) {
      g.fillStyle = `rgb(${165 + rnd() * 40},${148 + rnd() * 35},${115 + rnd() * 30})`;
      g.fillRect(x + 1, y + 1, 20, 10);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Colora i vertici di una geometria (per unire in un solo oggetto pezzi di colori diversi). */
function tint(g: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(arr, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

/** Tetto a capanna (prisma) largo w, profondo d, alto h. */
function gableRoof(w: number, d: number, h: number): THREE.BufferGeometry {
  const s = new THREE.Shape([new THREE.Vector2(-w / 2 - 0.4, 0), new THREE.Vector2(w / 2 + 0.4, 0), new THREE.Vector2(0, h)]);
  const g = new THREE.ExtrudeGeometry(s, { depth: d + 0.8, bevelEnabled: false });
  g.translate(0, 0, -(d + 0.8) / 2);
  return g;
}

/** Chioma irregolare: una sfera con la superficie mossa (non più un poliedro liscio). */
function lumpy(detail: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // stesso spostamento per lo stesso punto (le facce restano attaccate)
    const n = Math.sin(v.x * 5.1 + v.y * 3.7) * Math.cos(v.z * 4.3 - v.y * 2.9);
    v.multiplyScalar(1 + n * 0.14);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export function buildBackdrop(scene: THREE.Scene): void {
  const rnd = seeded(77);

  // ---------------------------------------------------------------- colline a campi coltivati
  const size = 1500;
  const seg = 150;
  const terrain = new THREE.PlaneGeometry(size, size, seg, seg);
  terrain.rotateX(-Math.PI / 2);
  const pos = terrain.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const fieldCols = [0x6e8f45, 0x7f9b4c, 0x8a9a52, 0xb9a463, 0xc8b273, 0x5f7f3c, 0x9aa35a].map((c) => new THREE.Color(c));
  const wood = new THREE.Color(0x3f5a2c);
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = terrainHeight(x, z);
    pos.setY(i, y);
    // appezzamenti di campi (verdi, stoppie dorate di settembre), boschi più scuri in alto
    const cell = Math.abs(Math.floor(x / 45) * 73856093 ^ Math.floor((z + x * 0.3) / 32) * 19349663) % fieldCols.length;
    col.copy(fieldCols[cell]);
    col.lerp(wood, smooth(35, 75, y) * 0.8);
    col.multiplyScalar(0.92 + ((i * 2654435761) % 100) / 1000);
    col.toArray(colors, i * 3);
  }
  terrain.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrain.computeVertexNormals();
  const land = new THREE.Mesh(terrain, new THREE.MeshLambertMaterial({ vertexColors: true }));
  land.receiveShadow = true;
  scene.add(land);

  // ---------------------------------------------------------------- alberi: cipressi, querce, ulivi
  const ground = (x: number, z: number) => terrainHeight(x, z);
  const nearField = (x: number, z: number) => Math.hypot(x / 1.45, z) < 95;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const leaf = new THREE.Color();
  /** vary = quanto cambia il verde da un albero all'altro (0 = tutti uguali). */
  const place = (mesh: THREE.InstancedMesh, list: [number, number, number, number, number][], vary = 0) => {
    list.forEach(([x, y, z, sxz, sy], i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
      m.compose(v.set(x, y, z), q, sc.set(sxz, sy, sxz));
      mesh.setMatrixAt(i, m);
      if (vary > 0) {
        // più chiaro o più scuro, e un filo più giallo o più blu
        const k = 1 + (rnd() - 0.5) * vary;
        const w = (rnd() - 0.5) * vary * 0.5;
        mesh.setColorAt(i, leaf.setRGB(k * (1 + w), k, k * (1 - w)));
      }
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.count = list.length;
    scene.add(mesh);
  };
  // cipressi: in file lungo le strade e attorno al campo
  const cypresses: [number, number, number, number, number][] = [];
  for (let i = 0; i < 90; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 120 + rnd() * 260;
    const x = Math.cos(a) * r * 1.4;
    const z = Math.sin(a) * r;
    if (nearField(x, z)) continue;
    const h = 8 + rnd() * 6;
    cypresses.push([x, ground(x, z) - 0.5, z, 1.2 + rnd() * 0.4, h]);
  }
  const cypGeo = new THREE.ConeGeometry(1, 1, 8);
  cypGeo.translate(0, 0.5, 0);
  place(new THREE.InstancedMesh(cypGeo, new THREE.MeshLambertMaterial({ color: 0x2c4422 }), cypresses.length), cypresses, 0.35);
  // querce: chiome tondeggianti a gruppi
  const oaks: [number, number, number, number, number][] = [];
  for (let i = 0; i < 260; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 105 + Math.pow(rnd(), 0.7) * 420;
    const x = Math.cos(a) * r * 1.4;
    const z = Math.sin(a) * r;
    if (nearField(x, z)) continue;
    const s = 3.5 + rnd() * 3;
    oaks.push([x, ground(x, z) + s * 0.9, z, s, s * 0.85]);
  }
  place(new THREE.InstancedMesh(lumpy(2), new THREE.MeshLambertMaterial({ color: 0x3e6430 }), oaks.length), oaks, 0.5);
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 1, 5);
  trunkGeo.translate(0, 0.5, 0);
  place(
    new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: 0x4b3826 }), oaks.length),
    oaks.map(([x, y, z, s]) => [x, y - s * 0.9 - 0.3, z, 1, s * 0.7]),
  );
  // ulivi: filari sulle colline, chioma grigio-argento
  const olives: [number, number, number, number, number][] = [];
  for (let g = 0; g < 14; g++) {
    const cx = (rnd() - 0.5) * 900;
    const cz = (rnd() - 0.5) * 700;
    if (nearField(cx, cz) || Math.hypot(cx / 1.45, cz) < 160) continue;
    for (let row = 0; row < 6; row++) {
      for (let k = 0; k < 8; k++) {
        const x = cx + k * 7 + (rnd() - 0.5);
        const z = cz + row * 7 + (rnd() - 0.5);
        const s = 1.6 + rnd() * 0.7;
        olives.push([x, ground(x, z) + s * 0.8, z, s, s * 0.75]);
      }
    }
  }
  place(new THREE.InstancedMesh(lumpy(1), new THREE.MeshLambertMaterial({ color: 0x7f8e62 }), olives.length), olives, 0.3);

  // ---------------------------------------------------------------- il paese di Valfabbrica
  const wallTints = [0xf1e2c4, 0xe9cfa6, 0xdfb68f, 0xf3ead6, 0xd8c09a, 0xcdb48c].map((c) => new THREE.Color(c));
  const houses: THREE.BufferGeometry[] = [];
  const roofs: THREE.BufferGeometry[] = [];
  const roofTints = [0xb55e3c, 0xa8553a, 0xc06a44].map((c) => new THREE.Color(c));
  for (let i = 0; i < 95; i++) {
    // le case seguono il colle, più fitte in cima
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * 70;
    const x = VILLAGE.x + Math.cos(a) * r * 1.3;
    const z = VILLAGE.z + Math.sin(a) * r * 0.75;
    const y = ground(x, z);
    if (y < 8) continue;
    const w = 6 + rnd() * 6;
    const h = 6 + rnd() * 7;
    const d = 6 + rnd() * 5;
    const rot = Math.round(rnd() * 3) * (Math.PI / 2) + (rnd() - 0.5) * 0.3;
    houses.push(tint(new THREE.BoxGeometry(w, h, d).rotateY(rot).translate(x, y + h / 2 - 1.5, z), wallTints[Math.floor(rnd() * wallTints.length)]));
    roofs.push(tint(gableRoof(w, d, 2.2 + rnd()).rotateY(rot).translate(x, y + h - 1.5, z), roofTints[Math.floor(rnd() * roofTints.length)]));
  }
  const houseMat = new THREE.MeshLambertMaterial({ map: facadeTexture(), vertexColors: true });
  houseMat.name = 'village-houses'; // di sera le finestre si accendono
  houseMat.emissiveMap = houseMat.map;
  scene.add(new THREE.Mesh(mergeGeometries(houses), houseMat));
  scene.add(new THREE.Mesh(mergeGeometries(roofs), new THREE.MeshLambertMaterial({ vertexColors: true })));
  // mura medievali attorno al paese, con merli
  const stone = stoneTexture();
  stone.repeat.set(4, 1);
  const wallParts: THREE.BufferGeometry[] = [];
  const ringN = 48;
  for (let i = 0; i < ringN; i++) {
    const a0 = (i / ringN) * Math.PI * 2;
    const a1 = ((i + 1) / ringN) * Math.PI * 2;
    if (a0 > 0.9 && a0 < 1.6) continue; // porta d'ingresso verso il campo
    const p0 = new THREE.Vector2(VILLAGE.x + Math.cos(a0) * 95, VILLAGE.z + Math.sin(a0) * 56);
    const p1 = new THREE.Vector2(VILLAGE.x + Math.cos(a1) * 95, VILLAGE.z + Math.sin(a1) * 56);
    const len = p0.distanceTo(p1);
    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    const y = Math.min(ground(p0.x, p0.y), ground(p1.x, p1.y));
    const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    wallParts.push(new THREE.BoxGeometry(len + 0.4, 7, 1.6).rotateY(-ang).translate(mid.x, y + 2.5, mid.y));
    for (let k = 0; k < 3; k++) {
      const t = (k + 0.5) / 3;
      const cx = p0.x + (p1.x - p0.x) * t;
      const cz = p0.y + (p1.y - p0.y) * t;
      wallParts.push(new THREE.BoxGeometry(1.4, 1.4, 1.7).rotateY(-ang).translate(cx, y + 6.7, cz));
    }
  }
  const stoneMat = new THREE.MeshLambertMaterial({ map: stone });
  scene.add(new THREE.Mesh(mergeGeometries(wallParts), stoneMat));
  // la torre (simbolo di Pedicino) e il campanile dell'abbazia (Badia)
  const towerParts: THREE.BufferGeometry[] = [];
  const tx = VILLAGE.x + 8;
  const tz = VILLAGE.z + 6;
  const ty = ground(tx, tz);
  towerParts.push(new THREE.BoxGeometry(7, 26, 7).translate(tx, ty + 12, tz));
  for (const [dx, dz] of [[-2.6, -2.6], [0, -2.6], [2.6, -2.6], [-2.6, 2.6], [0, 2.6], [2.6, 2.6], [-2.6, 0], [2.6, 0]]) {
    towerParts.push(new THREE.BoxGeometry(1.5, 1.8, 1.5).translate(tx + dx, ty + 25.9, tz + dz));
  }
  const bx = VILLAGE.x - 30;
  const bz = VILLAGE.z + 22;
  const by = ground(bx, bz);
  towerParts.push(new THREE.BoxGeometry(5, 20, 5).translate(bx, by + 9, bz));
  scene.add(new THREE.Mesh(mergeGeometries(towerParts), stoneMat));
  const spire = new THREE.Mesh(new THREE.ConeGeometry(3.9, 5, 4).rotateY(Math.PI / 4), new THREE.MeshLambertMaterial({ color: 0xa8553a }));
  spire.position.set(bx, by + 21.5, bz);
  scene.add(spire);
  const church = new THREE.Mesh(tint(new THREE.BoxGeometry(12, 10, 22).translate(bx + 8, by + 4, bz + 4), new THREE.Color(0xe2d2b0)), new THREE.MeshLambertMaterial({ vertexColors: true, map: stone }));
  scene.add(church);
  const churchRoof = new THREE.Mesh(gableRoof(12, 22, 4).translate(bx + 8, by + 9, bz + 4), new THREE.MeshLambertMaterial({ color: 0xb05a3a }));
  scene.add(churchRoof);
}
