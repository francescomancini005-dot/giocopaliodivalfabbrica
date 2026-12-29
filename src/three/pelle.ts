// Pelle, capelli e mantello più veri (tecniche prese dal Palio de Bastioli): la pelle non è di plastica, le ciocche
// non hanno bordi sporchi, il pelo del cavallo ha il suo velo di luce radente.
import * as THREE from 'three';
import { seeded } from '../ui';
import { LUCE_CIELO, MOBILE } from './graphics';

/** Rilievo finissimo e casuale (normal map n×n), ripetuto: rompe i riflessi troppo lisci. */
function grana(seme: number, n: number, forza: number, allunga = 1): THREE.DataTexture {
  const r = seeded(seme);
  const g = Float32Array.from({ length: n * n }, () => r());
  // allunga > 1: la grana si stira lungo x (il verso del pelo)
  const h = (x: number, y: number) => {
    let v = 0;
    let k = 0;
    for (let j = -1; j <= 1; j++)
      for (let i = -allunga; i <= allunga; i++) {
        v += g[((y + j + n) % n) * n + ((x + i + n) % n)];
        k++;
      }
    return v / k;
  };
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const nx = (h(x - 1, y) - h(x + 1, y)) * forza;
      const ny = (h(x, y - 1) - h(x, y + 1)) * forza;
      const l = 1 / Math.hypot(nx, ny, 1);
      d.set([(nx * l * 0.5 + 0.5) * 255, (ny * l * 0.5 + 0.5) * 255, (l * 0.5 + 0.5) * 255, 255], (y * n + x) * 4);
    }
  }
  const t = new THREE.DataTexture(d, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

let pori: THREE.DataTexture | null = null;
let pelo: THREE.DataTexture | null = null;

/**
 * Pelle: opaca il giusto (0,58), quasi senza riflessi del cielo (di giorno la foto a 360° la faceva sembrare cerata)
 * e con i pori. ambiente = intensità della foto a 360° nella scena (la si compensa per arrivare a ~0,14).
 */
export function pelleVera(m: THREE.MeshStandardMaterial): void {
  m.metalness = 0;
  m.roughness = 0.58;
  m.envMapIntensity = 0.18;
  if (!MOBILE && !m.normalMap) {
    pori ??= grana(33, 128, 3);
    m.normalMap = pori;
    m.normalScale.set(0.16, 0.16);
    // i pori si ripetono fitti sulla mappa del corpo
    pori.repeat.set(27, 18);
  }
  if (m.map) m.map.anisotropy = 4;
}

/**
 * Capelli: ciocche ritagliate (niente trasparenza: nessun problema di ordine, costano meno) che prendono luce come la
 * calotta della testa, da qualunque lato le si guardi. Il materiale è opaco (Lambert, senza riflessi): con quello
 * "fisico" i fari e il cielo disegnavano una calotta grigia attorno alla testa. Restituisce il materiale nuovo, già
 * messo sulla mesh.
 */
export function capelliVeri(mesh: THREE.Mesh, orig: THREE.MeshStandardMaterial): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({
    name: orig.name,
    map: orig.map,
    color: orig.color.clone(),
    alphaTest: 0.42,
    side: THREE.DoubleSide,
  });
  // due lati visibili, ma la normale non si ribalta sul retro: la ciocca vista da dietro ha la stessa luce di davanti
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/normal \*= faceDirection;/, ''));
  };
  m.customProgramCacheKey = () => 'capelli-opachi';
  mesh.material = m;
  // le ombre fra una ciocca e l'altra sembrano macchie
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  capelliACalotta(mesh.geometry);
  return m;
}

/** Normali dei capelli come se fossero una calotta attorno alla testa, mescolate al 30% con quelle vere. */
export function capelliACalotta(g: THREE.BufferGeometry): void {
  if (g.userData.morbidi) return;
  g.userData.morbidi = true;
  g.computeBoundingBox();
  const b = g.boundingBox!;
  const c = b.getCenter(new THREE.Vector3());
  c.y = b.max.y - 0.13; // il centro della testa
  const p = g.attributes.position;
  const n = g.attributes.normal;
  if (!n) return;
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(c).normalize();
    w.fromBufferAttribute(n, i);
    if (w.dot(v) < 0) w.negate();
    v.lerp(w, 0.3).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  n.needsUpdate = true;
}

/**
 * Mantello del cavallo: il pelo corto ha un velo di luce radente sui contorni (sheen) e una grana fine allungata;
 * riflessi del cielo bassi, se no sembra un cavallo di plastica laccata. Sul telefono resta il materiale semplice.
 */
export function mantelloVero(orig: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  if (MOBILE) {
    const m = orig.clone();
    m.roughness = 0.6;
    m.envMapIntensity = 0.4;
    return m;
  }
  const m = new THREE.MeshPhysicalMaterial({
    name: orig.name,
    map: orig.map,
    color: orig.color.clone(),
    side: orig.side,
    roughness: 0.52,
    metalness: 0,
    sheen: 0.55,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color(0.55, 0.45, 0.36),
    envMapIntensity: 0.4,
  });
  pelo ??= grana(71, 128, 2.2, 3);
  pelo.repeat.set(14, 14);
  m.normalMap = pelo;
  m.normalScale.set(0.22, 0.22);
  if (m.map) m.map.anisotropy = 8;
  return m;
}

/** Macchia scura morbida (texture radiale): l'ombra di contatto sotto il cavallo, che lo "appoggia" sulla sabbia. */
let macchia: THREE.CanvasTexture | null = null;
export function ombraContatto(lungo: number, largo: number, opacita = 0.42): THREE.Mesh {
  if (!macchia) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,1)');
    gr.addColorStop(0.55, 'rgba(0,0,0,0.55)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    macchia = new THREE.CanvasTexture(c);
  }
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(largo, lungo).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: macchia, transparent: true, opacity: opacita, depthWrite: false, color: 0x000000 }),
  );
  mesh.renderOrder = 1;
  mesh.name = 'ombra-contatto';
  return mesh;
}

/**
 * Ciocche di crini (criniera e coda): striscie di peli disegnate, radice in basso (v = 0) e punte in alto, che si
 * diradano verso la punta. Usate su piani incrociati: da qualunque lato si veda un ciuffo pieno, non una lamina.
 */
let crini: THREE.CanvasTexture | null = null;
export function texturaCrini(): THREE.CanvasTexture {
  if (crini) return crini;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d')!;
  const r = seeded(19);
  g.lineCap = 'round';
  for (let i = 0; i < 260; i++) {
    const x = 4 + r() * 120;
    const lung = 0.55 + r() * 0.45; // non tutti i peli arrivano in fondo: la punta si sfrangia
    const curva = (r() - 0.5) * 14;
    const v = 0.65 + r() * 0.35;
    g.strokeStyle = `rgba(${Math.round(255 * v)},${Math.round(255 * v)},${Math.round(255 * v)},${0.75 + r() * 0.25})`;
    g.lineWidth = 0.8 + r() * 1.6;
    g.beginPath();
    g.moveTo(x, 256);
    g.quadraticCurveTo(x + curva * 0.5, 256 - 128 * lung, x + curva, 256 - 250 * lung);
    g.stroke();
  }
  crini = new THREE.CanvasTexture(c);
  crini.colorSpace = THREE.SRGBColorSpace;
  crini.anisotropy = 4;
  return crini;
}

/**
 * Il materiale dei crini: ritagliato (niente trasparenza), opaco e senza riflessi (Lambert). Con il materiale "fisico"
 * il cielo si rifletteva sulle ciocche e in controluce la criniera diventava una calotta grigia, a scaglie chiare.
 * Le due facce di ogni ciocca hanno la stessa normale (non si ribalta sul retro): da qualunque lato la si guardi,
 * la ciocca è illuminata come la massa di crini a cui appartiene, senza strisce chiare e scure.
 */
export function materialeCrini(colore: THREE.ColorRepresentation): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({
    map: texturaCrini(),
    color: colore,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
  });
  m.onBeforeCompile = (s) => {
    // la luce del cielo: la foto a 360° illumina solo i materiali fisici, qui la si aggiunge a mano (come per sabbia e prato)
    s.uniforms.uCielo = LUCE_CIELO;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uCielo;')
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/normal \*= faceDirection;/, ''))
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse += uCielo * BRDF_Lambert(diffuseColor.rgb);');
  };
  m.customProgramCacheKey = () => 'crini-opachi';
  return m;
}

/** Quanto pesano le normali vere delle ciocche rispetto a quelle "a calotta" (il resto). */
const MISCELA_CRINI = 0.3;

/**
 * Normali dei crini come se fossero una calotta attorno a un centro (il collo, la fronte): ogni punto guarda
 * dalla parte opposta al centro. Si mescolano al 30% con quelle vere della ciocca (girate dalla stessa parte),
 * così la massa resta morbida e tonda ma le ciocche non diventano tutte uguali. La geometria deve già avere le
 * normali vere (computeVertexNormals).
 */
export function normaliACalotta(g: THREE.BufferGeometry, centro: THREE.Vector3): void {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(centro).normalize();
    w.fromBufferAttribute(n, i);
    if (w.dot(v) < 0) w.negate();
    v.lerp(w, MISCELA_CRINI).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  n.needsUpdate = true;
}

/**
 * Un ciuffo di crini lungo l'asse +Y (dalla radice y = 0 alla punta y = lung): `piani` strisce incrociate attorno
 * all'asse, larghe w0 alla radice e w1 in punta; piega = di quanto la punta si sposta in avanti/indietro (z).
 */
export function ciuffo(lung: number, w0: number, w1: number, piani = 3, piega = 0): THREE.BufferGeometry {
  const parti: THREE.BufferGeometry[] = [];
  for (let k = 0; k < piani; k++) {
    const p = new THREE.PlaneGeometry(1, lung, 1, 6);
    const pos = p.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getY(i) / lung + 0.5; // 0 radice, 1 punta
      pos.setX(i, pos.getX(i) * (w0 + (w1 - w0) * t));
      pos.setY(i, t * lung);
      pos.setZ(i, piega * t * t);
    }
    p.rotateY((k / piani) * Math.PI);
    parti.push(p);
  }
  const out = mergeTutte(parti);
  // normali a calotta allungata attorno all'asse del ciuffo: si illumina come un fascio rotondo, mai a strisce.
  // Di lato guardano in fuori, verso la radice un po' in su e verso la punta un po' in giù (come i capelli attorno alla testa);
  // poi si mescolano al 30% con quelle vere dei piani
  const pos = out.attributes.position;
  const nor = out.attributes.normal;
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / lung;
    const r = Math.max(0.01, (w0 + (w1 - w0) * t) / 2);
    v.set(pos.getX(i) / r, 0.6 * (t - 0.5), (pos.getZ(i) - piega * t * t) / r).normalize();
    w.fromBufferAttribute(nor, i);
    if (w.dot(v) < 0) w.negate();
    v.lerp(w, MISCELA_CRINI).normalize();
    nor.setXYZ(i, v.x, v.y, v.z);
  }
  return out;
}

function mergeTutte(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let base = 0;
  for (const g of gs) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      uv.push(u.getX(i), u.getY(i));
    }
    const ix = g.index!;
    for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + base);
    base += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}
