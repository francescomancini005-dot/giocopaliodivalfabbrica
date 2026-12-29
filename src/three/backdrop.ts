// Paesaggio attorno al Campo dei Giochi di Valfabbrica, ricostruito sulla pianta vera (satellite e OpenStreetMap):
// - a est il paese che sale sulla collina: il castello (centro storico murato in pietra), le case in mattoni e intonaco
//   lungo via Roma, via San Benedetto e via Osteria, la chiesa di Santa Maria Assunta;
// - a ovest il fiume Chiascio con la fila di pioppi e salici e, oltre i campi, la statale 318 in rilevato;
// - a nord lo stadio Giuliano Fatabbi, la scuola San Benedetto, il palazzetto, i campi da tennis e il bocciodromo.
// Coordinate: x verso est, z verso sud (il nord è -z), metri, centro del campo in (0, 0). Le distanze dal campo sono
// quelle vere, allargate quanto serve perché tutto stia fuori dalla pista del gioco (che è più grande di quella vera).
// Tutto è unito per materiale: poche chiamate di disegno anche sul telefono.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { seeded } from '../ui';
import { MOBILE } from './graphics';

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

/**
 * Dalle misure vere (E = metri a est, N = metri a nord del centro del Campo dei Giochi, prese dal satellite) alle
 * coordinate del gioco. Vicino al campo le distanze si allungano quanto serve a stare fuori dalla pista del gioco (più
 * grande di quella vera: ~45 m in più verso est-ovest, ~20 verso nord-sud); lontano restano quelle vere.
 */
export function reale(E: number, N: number): [number, number] {
  // la pista del gioco ha il settore ospiti (+z) verso nord e la curva aperta (+x) verso ovest, cioè verso il bosco e il
  // Chiascio: est = -x, nord = +z
  return [-(E + 50 * Math.tanh(E / 45)), N + 24 * Math.tanh(N / 30)];
}
const R = (pts: [number, number][]) => pts.map(([e, n]) => reale(e, n));

/** Il centro storico di Valfabbrica, sul colle a nord-est del campo (circa 210 m a est e 120 a nord). */
const [VX, VZ] = reale(210, 120);
export const VILLAGE = { x: VX, z: VZ };

/** Il Chiascio: scorre quasi da sud a nord, a ovest dello stadio (con la briglia vicino al ponte). */
const FIUME: [number, number][] = R([[-130, -450], [-140, -250], [-152, -100], [-160, 0], [-185, 120], [-200, 200], [-230, 320], [-265, 480], [-300, 650]]);
/** La statale 318: dritta da sud a nord, a ovest del fiume, su viadotto e rilevato (due carreggiate). */
const STATALE: [number, number][] = R([[-288, -800], [-292, -400], [-296, -100], [-300, 0], [-304, 300], [-308, 800]]);

/** Distanza di (x, z) da una spezzata, con la coordinata lungo la spezzata. */
function lungo(pts: [number, number][], x: number, z: number): { d: number; s: number } {
  let best = Infinity;
  let bs = 0;
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const vx = bx - ax;
    const vz = bz - az;
    const l2 = vx * vx + vz * vz;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l2));
    const d = Math.hypot(x - ax - vx * t, z - az - vz * t);
    if (d < best) {
      best = d;
      bs = acc + Math.sqrt(l2) * t;
    }
    acc += Math.sqrt(l2);
  }
  return { d: best, s: bs };
}

/**
 * Altezza del terreno: il fondovalle del Chiascio piatto attorno al campo; a est la collina su cui sale il paese (il
 * castello su un piccolo poggio); a ovest, oltre la statale, le colline dall'altra parte della valle; il letto del fiume
 * un po' incassato.
 */
export function terrainHeight(x: number, z: number): number {
  const campo = Math.hypot(x / 1.75, z) ; // 1 = bordo della zona del gioco (pista e tribune)
  const piano = smooth(75, 140, campo); // attorno al campo resta tutto in piano
  // il colle del paese, a nord-est: sale ripido dagli impianti sportivi (pendio a bosco) fino al pianoro delle case
  const colle = smooth(70, 190, -x * 0.55 + z * 0.85) * (27 + wave(x * 0.7, z) * 4);
  const est = colle + smooth(420, 950, -x + Math.sin(z * 0.006) * 60) * (62 + wave(x, z) * 20);
  const ovest = smooth(480, 950, x) * (95 + wave(x, z) * 35);
  const nordSud = smooth(520, 900, Math.abs(z)) * (50 + wave(x * 1.3, z) * 25);
  const poggio = 5 * Math.exp(-(((x - VX) / 70) ** 2 + ((z - VZ) / 55) ** 2));
  const fiume = lungo(FIUME, x, z).d;
  const letto = -2.6 * (1 - smooth(5, 16, fiume));
  return (est + ovest + nordSud + poggio) * piano + letto * smooth(70, 100, campo) - 0.25;
}

// ------------------------------------------------------------------ texture disegnate (una volta, poi riusate)

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}
function tex(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Un modulo di facciata = un piano (3 m) per una finestra (3,2 m). */
const MOD_W = 3.2;
const MOD_H = 3;
type Muro = 'pietra' | 'mattoni' | 'intonaco';

/** Finestra con cornice chiara, vetro scuro e persiane (verdi sull'intonaco, legno sulla pietra e sui mattoni). */
function finestra(g: CanvasRenderingContext2D, muro: Muro, r: () => number): void {
  const x = 46;
  const y = 30;
  const w = 36;
  const h = 58;
  g.fillStyle = muro === 'intonaco' ? '#e8dcc4' : '#d9cbb0';
  g.fillRect(x - 5, y - 6, w + 10, h + 12); // cornice in pietra
  g.fillStyle = '#e4d7bd';
  g.fillRect(x - 8, y + h + 4, w + 16, 5); // davanzale
  g.fillStyle = '#1d1a17';
  g.fillRect(x, y, w, h);
  g.fillStyle = 'rgba(160,180,200,0.18)';
  g.fillRect(x + 2, y + 2, w / 2 - 3, h / 2); // riflesso sul vetro
  const pers = muro === 'intonaco' ? ['#3f5a3a', '#4a5f3e', '#5b4630'][Math.floor(r() * 3)] : ['#5b4630', '#6a5238', '#3f5a3a'][Math.floor(r() * 3)];
  g.fillStyle = pers;
  for (const sx of [x - 17, x + w + 1]) {
    g.fillRect(sx, y - 2, 16, h + 4);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (let k = 0; k < h; k += 5) g.fillRect(sx + 1, y + k, 14, 1.5); // stecche
    g.fillStyle = pers;
  }
}

/** Facciata per tipo di muro (bianca dove va colorata dal colore dei vertici: l'intonaco). */
function facciata(muro: Muro, seme: number, conFinestra = true): THREE.CanvasTexture {
  const [c, g] = canvas(128, 120);
  const r = seeded(seme);
  if (muro === 'pietra') {
    // conci di pietra calcarea, bianco-rosa come ad Assisi, corsi irregolari
    g.fillStyle = '#8f8270';
    g.fillRect(0, 0, 128, 120);
    for (let y = 0; y < 120; ) {
      const ch = 7 + r() * 7;
      for (let x = -r() * 20; x < 128; ) {
        const cw = 10 + r() * 18;
        const t = r();
        g.fillStyle = `rgb(${200 + t * 35},${180 + t * 30 + r() * 8},${155 + t * 25})`;
        g.fillRect(x + 1, y + 1, cw - 1.6, ch - 1.6);
        x += cw;
      }
      y += ch;
    }
  } else if (muro === 'mattoni') {
    // mattoni rossi a corsi sfalsati
    g.fillStyle = '#b8a48c';
    g.fillRect(0, 0, 128, 120);
    for (let y = 0, row = 0; y < 120; y += 5, row++) {
      for (let x = row % 2 ? -8 : 0; x < 128; x += 16) {
        const t = r();
        g.fillStyle = `rgb(${150 + t * 50},${74 + t * 30},${52 + t * 20})`;
        g.fillRect(x + 0.8, y + 0.8, 14.6, 3.6);
      }
    }
  } else {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 128, 120);
    // intonaco: macchie, colature, un filo più scuro in basso
    for (let i = 0; i < 380; i++) {
      g.fillStyle = `rgba(110,90,70,${r() * 0.07})`;
      g.beginPath();
      g.arc(r() * 128, r() * 120, 1 + r() * 4, 0, 7);
      g.fill();
    }
    const gr = g.createLinearGradient(0, 90, 0, 120);
    gr.addColorStop(0, 'rgba(90,70,50,0)');
    gr.addColorStop(1, 'rgba(90,70,50,0.12)');
    g.fillStyle = gr;
    g.fillRect(0, 90, 128, 30);
  }
  if (conFinestra) finestra(g, muro, r);
  return tex(c);
}

/** Le finestre accese di sera (stessa disposizione delle facciate). */
function finestreAccese(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 120);
  g.fillStyle = '#000';
  g.fillRect(0, 0, 128, 120);
  // vetro acceso: più chiaro in alto, più caldo in basso (come nel Palio de Bastioli)
  const gr = g.createLinearGradient(0, 30, 0, 88);
  gr.addColorStop(0, 'rgb(255,214,140)');
  gr.addColorStop(1, 'rgb(232,160,84)');
  g.fillStyle = gr;
  g.fillRect(46, 30, 36, 58);
  // tende ai lati: lasciano passare meno luce
  g.fillStyle = 'rgba(0,0,0,0.38)';
  g.fillRect(46, 30, 9, 58);
  g.fillRect(73, 30, 9, 58);
  return tex(c);
}

/**
 * Ombra negli angoli e finestre accese a caso, per le case del paese. Ogni vertice porta (piede, gronda, seme):
 * vicino a terra e sotto la gronda il muro riceve meno luce del cielo; di sera si accende circa una finestra su tre.
 */
function ombraCase(m: THREE.MeshLambertMaterial): void {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aCasa; varying vec3 vCasa; varying float vAltezza;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvCasa = aCasa; vAltezza = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCasa; varying float vAltezza;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        #ifdef USE_EMISSIVEMAP
        { vec2 cella = floor(vEmissiveMapUv) + vCasa.z * 17.0; // una finestra = un modulo della facciata
          totalEmissiveRadiance *= step(0.68, fract(sin(dot(cella, vec2(12.9898, 78.233))) * 43758.5453)); }
        #endif`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        { float h = vAltezza - vCasa.x;
          float ao = mix(0.55, 1.0, smoothstep(0.0, 2.4, h)) * mix(0.8, 1.0, smoothstep(0.0, 0.9, vCasa.y - vAltezza));
          reflectedLight.indirectDiffuse *= ao;
          reflectedLight.directDiffuse *= mix(ao, 1.0, 0.55); }`,
      );
  };
  m.customProgramCacheKey = () => 'case-ombra';
}

/** Una macchia d'ombra morbida: piena al centro, sfuma ai bordi (rettangolo arrotondato o cerchio). */
function macchiaOmbra(tonda: boolean): THREE.CanvasTexture {
  const [c, g] = canvas(64, 64);
  g.fillStyle = '#000';
  g.fillRect(0, 0, 64, 64);
  if (tonda) {
    const gr = g.createRadialGradient(32, 32, 4, 32, 32, 31);
    gr.addColorStop(0, '#fff');
    gr.addColorStop(0.55, 'rgba(255,255,255,0.75)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  } else {
    g.filter = 'blur(7px)';
    g.fillStyle = '#fff';
    g.fillRect(14, 14, 36, 36);
  }
  const t = tex(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** Coppi: file di tegole curve rosso-bruno, con ombre fra una fila e l'altra. */
function coppi(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 128);
  const r = seeded(5);
  g.fillStyle = '#6d3b26';
  g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 16) {
    for (let x = 0; x < 128; x += 10) {
      const t = r();
      const gr = g.createLinearGradient(x, 0, x + 10, 0);
      const base = `${150 + t * 45},${78 + t * 25},${52 + t * 18}`;
      gr.addColorStop(0, `rgba(${base},1)`);
      gr.addColorStop(0.5, `rgba(${Math.min(255, 175 + t * 50)},${100 + t * 25},${70 + t * 15},1)`);
      gr.addColorStop(1, `rgba(${base},1)`);
      g.fillStyle = gr;
      g.fillRect(x + 0.5, y, 9, 15);
      g.fillStyle = 'rgba(0,0,0,0.28)';
      g.fillRect(x + 0.5, y + 13, 9, 3); // ombra sotto la fila
      if (r() < 0.12) {
        g.fillStyle = 'rgba(80,90,60,0.35)'; // un po' di muschio
        g.fillRect(x + 1, y + 4, 7, 6);
      }
    }
  }
  return tex(c);
}

function asfalto(): THREE.CanvasTexture {
  const [c, g] = canvas(64, 64);
  const r = seeded(9);
  g.fillStyle = '#4a4a4a';
  g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 500; i++) {
    const v = 55 + r() * 40;
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(r() * 64, r() * 64, 1.2, 1.2);
  }
  return tex(c);
}

/** Il campo da calcio dello stadio: erba a strisce e linee bianche (texture di tutto il campo). */
function campoCalcio(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 330);
  for (let i = 0; i < 12; i++) {
    g.fillStyle = i % 2 ? '#4f7f35' : '#5a8c3c';
    g.fillRect((i * 512) / 12, 0, 512 / 12 + 1, 330);
  }
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 3;
  g.strokeRect(12, 12, 488, 306);
  g.beginPath();
  g.moveTo(256, 12);
  g.lineTo(256, 318);
  g.stroke();
  g.beginPath();
  g.arc(256, 165, 46, 0, 7);
  g.stroke();
  for (const x of [12, 500 - 80]) g.strokeRect(x, 90, 80, 150);
  return tex(c);
}

// ------------------------------------------------------------------ geometrie

/** Colora i vertici di una geometria (per unire in un solo oggetto pezzi di colori diversi). */
function tint(g: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(arr, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

/** Corpo di una casa (w × h × d) con le UV in moduli di facciata: le finestre hanno la stessa misura su ogni casa. */
function corpo(w: number, h: number, d: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  // ordine delle facce di BoxGeometry: +x, -x, +y, -y, +z, -z (4 vertici ciascuna)
  const larg = [d, d, w, w, w, w];
  const alt = [h, h, d, d, h, h];
  // le finestre partono da terra: si allinea il modulo al piede del muro
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, (uv.getX(i) * larg[f]) / MOD_W, f === 2 || f === 3 ? 0 : (uv.getY(i) * alt[f]) / MOD_H);
    }
  }
  return g;
}

/** Tetto a capanna con le UV in metri (coppi della misura giusta): falde lungo w, colmo parallelo a d. */
function tetto(w: number, d: number, h: number): THREE.BufferGeometry {
  const o = 0.5; // sporgenza della gronda
  const x0 = -w / 2 - o;
  const x1 = w / 2 + o;
  const z0 = -d / 2 - o;
  const z1 = d / 2 + o;
  const yG = -o * (h / (w / 2)); // la gronda scende un po' sotto il filo del muro
  const p: number[] = [];
  const t: number[] = [];
  const falda = Math.hypot(w / 2 + o, h - yG);
  const quad = (a: number[], b: number[], c: number[], e: number[], u: number) => {
    p.push(...a, ...b, ...c, ...a, ...c, ...e);
    const L = (d + 2 * o) / 2.4;
    const V = falda / 2.4;
    t.push(0, 0, L, 0, L, V * u, 0, 0, L, V * u, 0, V * u);
  };
  quad([x0, yG, z1], [x0, yG, z0], [0, h, z0], [0, h, z1], 1);
  quad([x1, yG, z0], [x1, yG, z1], [0, h, z1], [0, h, z0], 1);
  // i due timpani (triangoli) chiudono il sottotetto
  p.push(-w / 2, 0, d / 2, w / 2, 0, d / 2, 0, h, d / 2, w / 2, 0, -d / 2, -w / 2, 0, -d / 2, 0, h, -d / 2);
  t.push(0, 0, w / 2.4, 0, w / 4.8, h / 2.4, 0, 0, w / 2.4, 0, w / 4.8, h / 2.4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2));
  g.computeVertexNormals();
  return g;
}

/** Chioma irregolare: una sfera con la superficie mossa, più scura sotto (ombra della chioma su sé stessa). */
function chioma(detail: number, seme: number): THREE.BufferGeometry {
  // vertici condivisi: la chioma si illumina morbida, non a faccette
  const ico = new THREE.IcosahedronGeometry(1, detail);
  ico.deleteAttribute('normal');
  ico.deleteAttribute('uv');
  const g = mergeVertices(ico);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 5.1 + seme + v.y * 3.7) * Math.cos(v.z * 4.3 - v.y * 2.9 + seme);
    v.multiplyScalar(1 + n * 0.16);
    p.setXYZ(i, v.x, v.y, v.z);
    const k = 0.55 + 0.45 * smooth(-1, 1, v.y); // sotto in ombra, sopra al sole
    col.set([k, k, k], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Normali "a calotta" (dai capelli del Palio de Bastioli): si piegano verso la direzione dal centro della chioma,
 * così la luce passa morbida su tutta la pianta invece di accendere ogni bozzo a scaglie.
 */
function calotta(g: THREE.BufferGeometry, quanto = 0.5): THREE.BufferGeometry {
  g.computeBoundingBox();
  const c = g.boundingBox!.getCenter(new THREE.Vector3());
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    a.fromBufferAttribute(p, i).sub(c).normalize();
    b.fromBufferAttribute(n, i).lerp(a, quanto).normalize();
    n.setXYZ(i, b.x, b.y, b.z);
  }
  return g;
}

/** Quercia: tre-quattro chiome unite su un tronco (la sagoma non è più una palla). */
function quercia(): THREE.BufferGeometry {
  const parti = [
    chioma(2, 0).scale(1, 0.85, 1).translate(0, 1.0, 0),
    chioma(1, 2).scale(0.7, 0.6, 0.7).translate(0.65, 0.75, 0.2),
    chioma(1, 4).scale(0.65, 0.6, 0.65).translate(-0.55, 0.8, -0.35),
    chioma(1, 6).scale(0.55, 0.5, 0.55).translate(0.1, 1.55, 0.1),
  ];
  return calotta(mergeGeometries(parti));
}

/** Pioppo (lungo il fiume): alto e stretto. */
function pioppo(): THREE.BufferGeometry {
  return calotta(mergeGeometries([chioma(2, 3).scale(0.5, 0.75, 0.5).translate(0, 1.05, 0), chioma(1, 5).scale(0.36, 0.4, 0.36).translate(0.12, 1.65, 0)]), 0.4);
}

/** Cipresso: cono mosso, più largo in basso. */
function cipresso(): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(1, 1, 9, 6);
  g.translate(0, 0.5, 0);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const k = 1 + Math.sin(a * 5 + y * 11) * 0.12;
    p.setX(i, p.getX(i) * k * (0.6 + 0.4 * Math.sin(y * Math.PI * 0.9 + 0.3)));
    p.setZ(i, p.getZ(i) * k * (0.6 + 0.4 * Math.sin(y * Math.PI * 0.9 + 0.3)));
    const c = 0.6 + 0.4 * y;
    col.set([c, c, c], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Vento sugli alberi: la chioma ondeggia (più in alto, più si muove), ogni albero con il suo ritmo; raffiche lente
 * che passano sul paesaggio. Si aggiunge al materiale degli alberi istanziati.
 */
function vento(m: THREE.MeshLambertMaterial, uTime: { value: number }, forza: number): void {
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = uTime;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec3 base = instanceMatrix[3].xyz;
          float fase = base.x * 0.031 + base.z * 0.027;
          float raffica = 0.6 + 0.4 * sin(uTime * 0.35 + base.x * 0.004 - base.z * 0.003);
          float alto = max(transformed.y, 0.0);
          float k = alto * alto * ${forza.toFixed(3)} * raffica;
          transformed.x += (sin(uTime * 1.3 + fase) + 0.35 * sin(uTime * 2.9 + fase * 1.7)) * k;
          transformed.z += cos(uTime * 1.1 + fase * 1.3) * k * 0.6;
        }`,
      );
  };
  m.customProgramCacheKey = () => `vento-${forza}`;
}

/** Nastro (strada, fiume) che segue il terreno lungo una spezzata. */
function nastro(pts: [number, number][], larghezza: number, alza: number, passo = 8): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let s = 0;
  const dense: [number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / passo));
    for (let k = 0; k < n; k++) dense.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  dense.push(pts[pts.length - 1]);
  dense.forEach(([x, z], i) => {
    const [px, pz] = dense[Math.max(0, i - 1)];
    const [nx, nz] = dense[Math.min(dense.length - 1, i + 1)];
    let dx = nx - px;
    let dz = nz - pz;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    if (i > 0) s += Math.hypot(x - dense[i - 1][0], z - dense[i - 1][1]);
    for (const side of [-1, 1]) {
      const ex = x - dz * side * (larghezza / 2);
      const ez = z + dx * side * (larghezza / 2);
      pos.push(ex, terrainHeight(ex, ez) + alza, ez);
      uv.push((side + 1) / 2, s / larghezza);
    }
    if (i > 0) {
      const a = (i - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** La pista del gioco (staccionata esterna) occupa questo ovale: niente case né alberi qui dentro. */
const dentroPista = (x: number, z: number) => (x / 98) ** 2 + (z / 56) ** 2 < 1; // pista, tribune e fari del gioco

// ------------------------------------------------------------------ costruzione

export function buildBackdrop(scene: THREE.Scene, uTime: { value: number } = { value: 0 }): void {
  const rnd = seeded(77);
  const ground = terrainHeight;

  // ---------------------------------------------------------------- terreno: campi nel fondovalle, ulivi e boschi in collina
  const size = 2000;
  const seg = MOBILE ? 140 : 200;
  const terrain = new THREE.PlaneGeometry(size, size, seg, seg);
  terrain.rotateX(-Math.PI / 2);
  terrain.translate(-150, 0, 0); // più spazio a est (-x), dove sale il paese
  const pos = terrain.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const campi = [0x6e8f45, 0x7f9b4c, 0x8a9a52, 0xb9a463, 0xc8b273, 0x5f7f3c, 0x9aa35a, 0xa39060].map((c) => new THREE.Color(c));
  const bosco = new THREE.Color(0x3a5428);
  const uliveto = new THREE.Color(0x8c9461);
  const paese = new THREE.Color(0x8e8a7c);
  const riva = new THREE.Color(0x4d6b33);
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = ground(x, z);
    pos.setY(i, y);
    // appezzamenti a strisce come nella valle del Chiascio (orientati lungo la valle)
    const u = x * 0.8 + z * 0.6;
    const v2 = -x * 0.6 + z * 0.8;
    const cell = Math.abs((Math.floor(u / 55) * 73856093) ^ (Math.floor(v2 / 28) * 19349663)) % campi.length;
    col.copy(campi[cell]);
    // collina a est: ulivi sopra il paese, boschi più in alto; boschi anche sulle colline a ovest
    col.lerp(uliveto, smooth(22, 40, y) * 0.6 * smooth(300, 420, -x));
    col.lerp(bosco, smooth(55, 90, y) * 0.85);
    // il paese: terra più grigia sotto le case
    const dv = Math.hypot((x - VX + 60) / 260, (z - VZ - 60) / 260);
    col.lerp(paese, (1 - smooth(0.55, 1, dv)) * 0.55 * smooth(150, 200, x));
    // erba fitta lungo il fiume
    col.lerp(riva, 1 - smooth(8, 30, lungo(FIUME, x, z).d));
    // vicino al campo: prato come quello attorno alla pista (il passaggio non si vede)
    col.lerp(new THREE.Color(0x86a457), 1 - smooth(70, 130, Math.hypot(x / 1.75, z)));
    col.multiplyScalar(0.93 + ((i * 2654435761) % 100) / 1400);
    col.toArray(colors, i * 3);
  }
  terrain.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrain.computeVertexNormals();
  const land = new THREE.Mesh(terrain, new THREE.MeshLambertMaterial({ vertexColors: true }));
  land.receiveShadow = true;
  land.name = 'terreno';
  land.renderOrder = 1; // per ultimo fra gli opachi: dove c'è già altro davanti non si calcola (dal Palio de Bastioli)
  scene.add(land);

  // ---------------------------------------------------------------- il Chiascio
  const acqua = new THREE.MeshStandardMaterial({ color: 0x51604a, roughness: 0.12, metalness: 0.1, envMapIntensity: 0.9 });
  const fiume = new THREE.Mesh(nastro(FIUME, 13, 0.35, 6), acqua); // l'acqua sta appena sopra il letto incassato
  fiume.name = 'fiume-chiascio';
  scene.add(fiume);

  // ---------------------------------------------------------------- la statale 318 su rilevato, con il guardrail
  const asf = asfalto();
  asf.repeat.set(1, 1);
  const strada = new THREE.MeshLambertMaterial({ map: asf });
  const rilevato = new THREE.Mesh(nastro(STATALE, 26, 2.2, 12), new THREE.MeshLambertMaterial({ color: 0x6f8a46 }));
  scene.add(rilevato);
  const off = (d: number) => STATALE.map(([x, z]) => [x + d, z] as [number, number]);
  scene.add(new THREE.Mesh(mergeGeometries([nastro(off(-6.5), 10, 4.2, 12), nastro(off(6.5), 10, 4.2, 12)]), strada));
  scene.add(new THREE.Mesh(nastro(STATALE, 2.6, 4.5, 12), new THREE.MeshLambertMaterial({ color: 0x9a9a92 }))); // spartitraffico
  const linee = mergeGeometries([-11.3, -1.7, 1.7, 11.3].map((d) => nastro(off(d), 0.22, 4.27, 12)));
  scene.add(new THREE.Mesh(linee, new THREE.MeshBasicMaterial({ color: 0xdedede })));

  // ---------------------------------------------------------------- strade del paese (via Roma, via San Benedetto, via Osteria…)
  // strade misurate sul satellite (E, N in metri dal campo)
  const VIA_ROMA = R([[290, 560], [292, 300], [295, 150], [300, 40], [320, -60], [370, -160], [430, -260], [470, -420]]);
  const VIA_SAN_BENEDETTO = R([[-150, 175], [-40, 155], [60, 140], [150, 130], [230, 125], [295, 140]]);
  const VIA_OSTERIA = R([[120, 95], [150, 30], [200, -40], [260, -90], [330, -70]]);
  const VIA_COLLE = R([[295, 300], [380, 330], [480, 380], [600, 430]]);
  const VIA_OLIVI = R([[300, 40], [400, 60], [520, 40], [650, 20]]);
  const VIA_SANTA_MARIA = R([[150, 130], [170, 230], [180, 300], [230, 400]]);
  const vie = [VIA_ROMA, VIA_SAN_BENEDETTO, VIA_OSTERIA, VIA_COLLE, VIA_OLIVI, VIA_SANTA_MARIA];
  scene.add(new THREE.Mesh(mergeGeometries(vie.map((v) => nastro(v, 7, 0.18))), strada));

  // ---------------------------------------------------------------- le case
  const r = rnd;
  const pareti: Record<Muro, THREE.BufferGeometry[]> = { pietra: [], mattoni: [], intonaco: [] };
  const tetti: THREE.BufferGeometry[] = [];
  const intonaci = [0xf1e2c4, 0xe9cfa6, 0xe8b98c, 0xf3ead6, 0xdcc19b, 0xe6c7a0, 0xf0d9b5, 0xd9a77e].map((c) => new THREE.Color(c));
  const tinteTetto = [0xd8a890, 0xc89a85, 0xe6b8a0, 0xbfa08c].map((c) => new THREE.Color(c));
  const occupato: [number, number, number][] = [];
  /** Macchie d'ombra a terra sotto case e alberi: x, z, larghezza, profondità, direzione, forza, tonda. */
  const ombre: [number, number, number, number, number, number, boolean][] = [];
  const libero = (x: number, z: number, raggio: number) => occupato.every(([ox, oz, or]) => Math.hypot(x - ox, z - oz) > raggio + or);
  /** Una casa: w lungo la strada, d in profondità, piani di 3 m; rot = direzione della strada. */
  const casa = (x: number, z: number, rot: number, w: number, d: number, piani: number, muro: Muro) => {
    const raggio = Math.max(w, d) * 0.55;
    if (dentroPista(x, z) || !libero(x, z, raggio)) return false;
    // il piede della casa va al punto più basso del terreno sotto (sul pendio si vede lo zoccolo)
    let y = Infinity;
    for (const [dx, dz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) {
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      y = Math.min(y, ground(x + dx * c - dz * s, z + dx * s + dz * c));
    }
    const h = piani * MOD_H;
    const b = corpo(w, h + 1.2, d).translate(0, (h + 1.2) / 2 - 1.2, 0).rotateY(-rot).translate(x, y, z);
    // per l'ombra negli angoli: il piede (terreno più alto sotto la casa), la gronda e un seme per le finestre accese
    let piede = -Infinity;
    for (const [dx, dz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [0, 0]]) {
      piede = Math.max(piede, ground(x + dx * Math.cos(rot) - dz * Math.sin(rot), z + dx * Math.sin(rot) + dz * Math.cos(rot)));
    }
    const nv = b.getAttribute('position').count;
    const dati = new Float32Array(nv * 3);
    const seme = (Math.abs(Math.sin(x * 12.9898 + z * 78.233)) * 43758.5453) % 97; // senza toccare la sequenza casuale del paese
    for (let i = 0; i < nv; i++) dati.set([Math.min(piede, y + 0.8), y + h, seme], i * 3);
    b.setAttribute('aCasa', new THREE.BufferAttribute(dati, 3));
    pareti[muro].push(muro === 'intonaco' ? tint(b, intonaci[Math.floor(r() * intonaci.length)]) : b);
    ombre.push([x, z, w + 3, d + 3, rot, 0.42, false]);
    // falde parallele al lato lungo
    const lungoW = w >= d;
    const t = tetto(lungoW ? d : w, lungoW ? w : d, 1.6 + r() * 0.8).rotateY(lungoW ? Math.PI / 2 : 0).rotateY(-rot).translate(x, y + h, z);
    tetti.push(tint(t, tinteTetto[Math.floor(r() * tinteTetto.length)]));
    occupato.push([x, z, raggio]);
    return true;
  };

  // il castello: dentro le mura case di pietra alte e strette, a schiera lungo tre vicoli
  const C = VILLAGE;
  const angCast = -0.35; // il centro storico è allungato da sud-ovest a nord-est
  for (let v = -1; v <= 1; v++) {
    for (let k = -4; k <= 4; k++) {
      for (const lato of [-1, 1]) {
        const ux = k * 11 + (r() - 0.5) * 2;
        const uz = v * 30 + lato * 8;
        const x = C.x + ux * Math.cos(angCast) - uz * Math.sin(angCast);
        const z = C.z + ux * Math.sin(angCast) + uz * Math.cos(angCast);
        if (((x - C.x) / 70) ** 2 + ((z - C.z) / 52) ** 2 > 1) continue;
        casa(x, z, angCast, 9 + r() * 3, 9 + r() * 2, 3 + Math.floor(r() * 2), r() < 0.7 ? 'pietra' : 'mattoni');
      }
    }
  }
  // lungo le strade: case a due-tre piani, intonaco colorato o mattoni, con un po' di giardino davanti
  for (const via of vie) {
    for (let i = 0; i < via.length - 1; i++) {
      const [ax, az] = via[i];
      const [bx, bz] = via[i + 1];
      const L = Math.hypot(bx - ax, bz - az);
      const rot = Math.atan2(bz - az, bx - ax);
      for (let s = 6; s < L; s += 15 + r() * 6) {
        for (const lato of [-1, 1]) {
          if (r() < 0.12) continue;
          const px = ax + ((bx - ax) * s) / L;
          const pz = az + ((bz - az) * s) / L;
          const off = 11 + r() * 5;
          const x = px - Math.sin(rot) * lato * off;
          const z = pz + Math.cos(rot) * lato * off;
          const q = r();
          casa(x, z, rot, 9 + r() * 5, 8 + r() * 4, 2 + Math.floor(r() * 2), q < 0.62 ? 'intonaco' : q < 0.85 ? 'mattoni' : 'pietra');
        }
      }
    }
  }
  // case sparse e villette sul pendio, sempre più rade salendo
  for (let i = 0; i < (MOBILE ? 160 : 280); i++) {
    // il paese nuovo: a nord (attorno a Santa Maria Assunta) e a est del centro storico, sul pianoro e oltre
    const E = 100 + Math.pow(r(), 1.2) * 520;
    const [x, z] = reale(E, -150 + r() * 650);
    if (ground(x, z) < 18 && E < 330) continue; // non sul pendio a bosco sotto il paese
    if (r() > 1 - smooth(250, 750, E) * 0.6) continue;
    const q = r();
    casa(x, z, (r() - 0.5) * 0.6 + Math.round(r()) * (Math.PI / 2), 9 + r() * 4, 8 + r() * 3, 2 + Math.floor(r() * 2), q < 0.75 ? 'intonaco' : q < 0.92 ? 'mattoni' : 'pietra');
  }

  const accese = finestreAccese();
  for (const muro of ['pietra', 'mattoni', 'intonaco'] as Muro[]) {
    if (!pareti[muro].length) continue;
    const geo = mergeGeometries(pareti[muro].map((g) => (g.getAttribute('color') ? g : tint(g, new THREE.Color(1, 1, 1)))));
    const mat = new THREE.MeshLambertMaterial({ map: facciata(muro, muro.length * 7), vertexColors: true, emissiveMap: accese });
    mat.name = 'village-houses'; // di sera le finestre si accendono
    ombraCase(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  scene.add(new THREE.Mesh(mergeGeometries(tetti), new THREE.MeshLambertMaterial({ map: coppi(), vertexColors: true })));

  // ---------------------------------------------------------------- mura del castello, la torre, le chiese
  const pietra = facciata('pietra', 99, false); // mura, torre e chiese: pietra piena, senza finestre
  const murMat = new THREE.MeshLambertMaterial({ map: pietra });
  const mura: THREE.BufferGeometry[] = [];
  const N = 44;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2;
    const a1 = ((i + 1) / N) * Math.PI * 2;
    if (a0 > 2.6 && a0 < 3.1) continue; // la porta verso il campo (a ovest)
    const e = (a: number) => {
      const lx = Math.cos(a) * 66;
      const lz = Math.sin(a) * 50;
      return [C.x + lx * Math.cos(angCast) - lz * Math.sin(angCast), C.z + lx * Math.sin(angCast) + lz * Math.cos(angCast)] as const;
    };
    const [x0, z0] = e(a0);
    const [x1, z1] = e(a1);
    const len = Math.hypot(x1 - x0, z1 - z0);
    const y = Math.min(ground(x0, z0), ground(x1, z1));
    const ang = Math.atan2(z1 - z0, x1 - x0);
    mura.push(corpo(len + 0.5, 9, 1.8).rotateY(-ang).translate((x0 + x1) / 2, y + 3.3, (z0 + z1) / 2));
    for (let k = 0; k < 3; k++) {
      const t = (k + 0.5) / 3;
      mura.push(corpo(1.4, 1.3, 1.9).rotateY(-ang).translate(x0 + (x1 - x0) * t, y + 8.4, z0 + (z1 - z0) * t)); // merli
    }
    if (i % 11 === 0) mura.push(corpo(6, 14, 6).rotateY(-ang).translate(x0, y + 5.8, z0)); // torrioni
  }
  // la torre del castello (simbolo del Pedicino), con i merli
  const tx = C.x + 18;
  const tz = C.z - 14;
  const ty = ground(tx, tz);
  mura.push(corpo(7.5, 28, 7.5).translate(tx, ty + 13, tz));
  for (const [dx, dz] of [[-2.8, -2.8], [0, -2.8], [2.8, -2.8], [-2.8, 2.8], [0, 2.8], [2.8, 2.8], [-2.8, 0], [2.8, 0]]) {
    mura.push(corpo(1.5, 1.8, 1.5).translate(tx + dx, ty + 27.9, tz + dz));
  }
  // San Sebastiano, dentro le mura, e Santa Maria Assunta col campanile, a nord lungo via Roma
  const [smx, smz] = reale(175, 275); // Santa Maria Assunta, a nord del centro storico
  const chiese: [number, number, number][] = [[C.x - 20, C.z + 12, angCast], [smx, smz, 0.1]];
  for (const [cx, cz, a] of chiese) {
    const cy = ground(cx, cz);
    mura.push(corpo(12, 11, 24).rotateY(-a).translate(cx, cy + 4.5, cz));
    mura.push(corpo(5, 22, 5).rotateY(-a).translate(cx + 8 * Math.cos(a) + 9 * Math.sin(a), cy + 10, cz + 8 * Math.sin(a) - 9 * Math.cos(a)));
    const t = tetto(12, 24, 4).rotateY(-a).translate(cx, cy + 10, cz);
    scene.add(new THREE.Mesh(t, new THREE.MeshLambertMaterial({ map: coppi(), color: 0xd9a990 })));
  }
  const muraMesh = new THREE.Mesh(mergeGeometries(mura), murMat);
  muraMesh.receiveShadow = true;
  scene.add(muraMesh);

  // ---------------------------------------------------------------- impianti sportivi attorno al Campo dei Giochi (dal satellite)
  const posa = (o: THREE.Object3D, E: number, N: number, rot: number, alza = 0) => {
    const [x, z] = reale(E, N);
    o.position.set(x, ground(x, z) + alza, z);
    o.rotation.y = rot;
    scene.add(o);
    return o;
  };
  const bianco = new THREE.MeshLambertMaterial({ color: 0xeeede8 });
  const verdeScuro = new THREE.MeshLambertMaterial({ color: 0x2f5b50 });
  const piano = (w: number, d: number, mat: THREE.Material) => {
    const m2 = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat);
    m2.receiveShadow = true;
    return m2;
  };
  // la tensostruttura bianca (palestra coperta) subito a nord del campo, con lo zoccolo verde
  const tenso = new THREE.Group();
  const volta = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 34, 24, 1, false, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), bianco);
  volta.scale.set(1, 0.62, 1);
  volta.position.y = 2.2;
  tenso.add(volta);
  const zoccolo = new THREE.Mesh(corpo(28.4, 2.2, 34.4), verdeScuro);
  zoccolo.position.y = 1.1;
  tenso.add(zoccolo);
  posa(tenso, -15, 45, 0.12);
  // bocciodromo coperto (tetto arancio), campo da tennis in terra rossa, calcetto in erba, spiazzo di sabbia
  const bocc = new THREE.Group();
  const boccMuro = new THREE.Mesh(corpo(14, 4.5, 26).translate(0, 2.25, 0), new THREE.MeshLambertMaterial({ map: facciata('intonaco', 21, false), color: 0xe6dccb }));
  bocc.add(boccMuro);
  const boccTetto = new THREE.Mesh(tetto(14, 26, 1.6).translate(0, 4.5, 0), new THREE.MeshLambertMaterial({ map: coppi(), color: 0xf0b090 }));
  bocc.add(boccTetto);
  posa(bocc, 6, 50, 0.12);
  posa(piano(17, 34, new THREE.MeshLambertMaterial({ color: 0xb04a35 })), 24, 57, 0.12, 0.08);
  posa(piano(22, 38, new THREE.MeshLambertMaterial({ color: 0x5f8d43 })), 44, 64, 0.12, 0.08);
  posa(piano(26, 30, new THREE.MeshLambertMaterial({ color: 0xc9b48a })), 66, 77, 0.12, 0.06);
  // campo d'allenamento in erba a est, recintato
  posa(piano(48, 30, new THREE.MeshLambertMaterial({ map: campoCalcio(), color: 0xd8e8c8 })), 68, 12, 0.12, 0.07);
  // spogliatoi e casette dai tetti rossi all'ingresso, a ovest del campo
  for (const [E, N, w, d] of [[-55, 20, 16, 8], [-62, 8, 10, 7], [100, 10, 7, 6]] as const) {
    const g2 = new THREE.Group();
    g2.add(new THREE.Mesh(corpo(w, 3.2, d).translate(0, 1.6, 0), new THREE.MeshLambertMaterial({ map: facciata('intonaco', 5), color: 0xeadbc2 })));
    g2.add(new THREE.Mesh(tetto(d, w, 1.3).rotateY(Math.PI / 2).translate(0, 3.2, 0), new THREE.MeshLambertMaterial({ map: coppi(), color: 0xf2b39a })));
    posa(g2, E, N, 0.12);
  }

  // lo stadio Giuliano Fatabbi, a nord-ovest: campo in erba nord-sud, tribuna coperta gialla a ovest, gradoni a est
  const stadio = new THREE.Group();
  const prato = piano(100, 64, new THREE.MeshLambertMaterial({ map: campoCalcio() }));
  prato.position.y = 0.06;
  stadio.add(prato);
  const tubo = new THREE.MeshLambertMaterial({ color: 0x9a9a9a });
  for (const [px, pz] of [[-55, -36], [55, -36], [-55, 36], [55, 36]]) {
    const palo = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 20, 6), tubo);
    palo.position.set(px, 10, pz);
    stadio.add(palo);
  }
  // tribuna coperta: corpo giallo con la pensilina
  const tribuna = new THREE.Mesh(corpo(70, 7, 9).translate(0, 3.5, 0), new THREE.MeshLambertMaterial({ map: facciata('intonaco', 13), color: 0xe7c25a }));
  tribuna.position.set(0, 0, 41);
  stadio.add(tribuna);
  const pensilina = new THREE.Mesh(corpo(72, 0.4, 12), new THREE.MeshLambertMaterial({ color: 0xd9d6cc }));
  pensilina.position.set(0, 8, 39);
  stadio.add(pensilina);
  const gradoni = new THREE.Mesh(corpo(80, 3, 6).translate(0, 1.5, 0), new THREE.MeshLambertMaterial({ color: 0xbdb6a6 }));
  gradoni.position.set(0, 0, -36);
  stadio.add(gradoni);
  // il campo ha il lato lungo da nord a sud: la tribuna (lato +z del gruppo) guarda a ovest
  posa(stadio, -105, 100, -Math.PI / 2 + 0.08);
  // parcheggio sterrato tra lo stadio e il fiume
  posa(piano(30, 110, new THREE.MeshLambertMaterial({ color: 0xcdc3ad })), -150, 95, 0.08, 0.05);

  // la scuola San Benedetto sul pendio a nord, e i capannoni dai tetti rossi a nord-ovest
  const scuola = new THREE.Group();
  scuola.add(new THREE.Mesh(corpo(46, 10, 16).translate(0, 5, 0), new THREE.MeshLambertMaterial({ map: facciata('intonaco', 8), color: 0xf0e4cc })));
  scuola.add(new THREE.Mesh(tetto(16, 46, 3).rotateY(Math.PI / 2).translate(0, 10, 0), new THREE.MeshLambertMaterial({ map: coppi(), color: 0xf0b49a })));
  scuola.add(new THREE.Mesh(corpo(18, 7, 22).translate(-16, 3.5, -16), new THREE.MeshLambertMaterial({ map: facciata('intonaco', 9), color: 0xc9c4ba })));
  posa(scuola, -25, 150, 0.3);
  for (const [E, N] of [[-100, 215], [-70, 230], [-40, 245]] as const) {
    const cap = new THREE.Group();
    cap.add(new THREE.Mesh(corpo(18, 6, 30).translate(0, 3, 0), new THREE.MeshLambertMaterial({ color: 0xd8d0c0 })));
    const vt = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 30, 16, 1, false, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xb0563c }));
    vt.scale.set(1, 0.3, 1);
    vt.position.y = 6;
    cap.add(vt);
    posa(cap, E, N, 0.05);
  }

  // ---------------------------------------------------------------- alberi (con il vento)
  type Albero = [number, number, number, number, number]; // x, y, z, larghezza, altezza
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const foglia = new THREE.Color();
  const metti = (geo: THREE.BufferGeometry, colore: number, lista: Albero[], varia: number, forzaVento: number) => {
    if (!lista.length) return;
    const mat = new THREE.MeshLambertMaterial({ color: colore, vertexColors: !!geo.getAttribute('color') });
    vento(mat, uTime, forzaVento);
    const mesh = new THREE.InstancedMesh(geo, mat, lista.length);
    lista.forEach(([x, y, z, s, h], i) => {
      // macchia d'ombra sotto la chioma, spostata dalla parte opposta al sole (gli alberi non fanno ombre vere)
      const alto = y - ground(x, z) + h;
      // il sole del pomeriggio arriva da ovest-sud (−x, +z): l'ombra della chioma cade verso +x, −z
      ombre.push([x + alto * 0.55, z - alto * 0.42, s * 2.7, s * 2.4, -0.66, 0.55, true]);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.28);
      m.compose(v.set(x, y, z), q, sc.set(s, h, s));
      mesh.setMatrixAt(i, m);
      const k = 1 + (r() - 0.5) * varia;
      const w = (r() - 0.5) * varia * 0.5;
      mesh.setColorAt(i, foglia.setRGB(k * (1 + w), k, k * (1 - w)));
    });
    mesh.instanceColor!.needsUpdate = true;
    mesh.castShadow = false;
    scene.add(mesh);
  };
  const tronchi: Albero[] = [];
  // pioppi e salici fitti lungo le due rive del Chiascio
  const pioppi: Albero[] = [];
  const salici: Albero[] = [];
  let acc = 0;
  for (let i = 0; i < FIUME.length - 1; i++) {
    const [ax, az] = FIUME[i];
    const [bx, bz] = FIUME[i + 1];
    const L = Math.hypot(bx - ax, bz - az);
    for (let s = 0; s < L; s += (MOBILE ? 10 : 6) + r() * 5) {
      for (const lato of [-1, 1]) {
        if (r() < 0.2) continue; // qualche varco nella fila
        const off = 8 + r() * 14;
        const x = ax + ((bx - ax) * s) / L - ((bz - az) / L) * lato * off;
        const z = az + ((bz - az) * s) / L + ((bx - ax) / L) * lato * off;
        if (dentroPista(x, z)) continue;
        const y = ground(x, z);
        if (r() < 0.18) {
          const h = 13 + r() * 7;
          pioppi.push([x, y, z, 4.5 + r() * 2, h]);
        } else {
          const s2 = 3.5 + r() * 2;
          salici.push([x, y + s2 * 0.3, z, s2, s2 * 0.85]);
          tronchi.push([x, y, z, 1, s2 * 0.5]);
        }
      }
    }
    acc += L;
  }
  void acc;
  metti(pioppo(), 0x6a8a45, pioppi, 0.35, 0.004);
  metti(quercia(), 0x6c8a4a, salici, 0.35, 0.012);
  // querce sparse nei campi e sulle colline, a gruppi
  const querce: Albero[] = [];
  for (let gr = 0; gr < (MOBILE ? 45 : 80); gr++) {
    const cx = -700 + r() * 1500;
    const cz = -750 + r() * 1500;
    const n = 2 + Math.floor(r() * 6);
    for (let k = 0; k < n; k++) {
      const x = cx + (r() - 0.5) * 50;
      const z = cz + (r() - 0.5) * 50;
      if (dentroPista(x, z) || !libero(x, z, 4) || lungo(STATALE, x, z).d < 20) continue;
      const s = 3.2 + r() * 3;
      const y = ground(x, z);
      querce.push([x, y + s * 0.15, z, s, s * 0.95]);
      tronchi.push([x, y, z, 1.2, s * 0.6]);
    }
  }
  // i boschi veri attorno al campo (dal satellite): la fascia fitta a sud e a sud-ovest verso il fiume, quella a ovest
  // tra campo e Chiascio, il pendio a bosco sotto il paese e la fila lungo il sentiero a est
  const fasce: [number, number, number, number, number][] = [
    // E0, E1, N0, N1, quanti
    [-170, 70, -150, -55, 260],
    [-160, -70, -60, 40, 120],
    [20, 220, 80, 120, 180],
    [-60, 30, 60, 125, 60],
    [85, 150, -70, 60, 90],
    [150, 260, -160, -40, 90],
  ];
  for (const [e0, e1, n0, n1, n] of fasce) {
    for (let k = 0; k < (MOBILE ? n * 0.6 : n); k++) {
      const [x, z] = reale(e0 + r() * (e1 - e0), n0 + r() * (n1 - n0));
      if (dentroPista(x, z) || !libero(x, z, 3.5) || lungo(FIUME, x, z).d < 9) continue;
      const s2 = 4 + r() * 3.5;
      const y = ground(x, z);
      querce.push([x, y + s2 * 0.15, z, s2, s2 * (0.85 + r() * 0.3)]);
      tronchi.push([x, y, z, 1.3, s2 * 0.6]);
    }
  }
  metti(quercia(), 0x55753c, querce, 0.45, 0.006);
  // cipressi: in fila lungo via Roma verso nord, attorno alle chiese e sparsi
  const cipressi: Albero[] = [];
  for (let i = 0; i < 12; i++) {
    // qualche cipresso attorno a Santa Maria Assunta
    const x = smx + (r() - 0.5) * 50;
    const z = smz + (r() - 0.5) * 50;
    if (!libero(x, z, 2)) continue;
    cipressi.push([x, ground(x, z) - 0.4, z, 1.3 + r() * 0.3, 10 + r() * 5]);
  }
  for (let i = 0; i < 30; i++) {
    const x = -600 + r() * 1400;
    const z = -700 + r() * 1400;
    if (dentroPista(x, z) || !libero(x, z, 2)) continue;
    cipressi.push([x, ground(x, z) - 0.4, z, 1.2 + r() * 0.4, 9 + r() * 6]);
  }
  metti(cipresso(), 0x3a5530, cipressi, 0.3, 0.004);
  // ulivi: filari sul pendio sopra e attorno al paese
  const ulivi: Albero[] = [];
  for (let g = 0; g < (MOBILE ? 14 : 26); g++) {
    const [cx, cz] = reale(120 + r() * 520, -350 + r() * 750);
    if (ground(cx, cz) < 6) continue;
    const a = r() * 0.6;
    for (let row = 0; row < 6; row++) {
      for (let k = 0; k < 9; k++) {
        const lx = k * 7 + (r() - 0.5);
        const lz = row * 7 + (r() - 0.5);
        const x = cx + lx * Math.cos(a) - lz * Math.sin(a);
        const z = cz + lx * Math.sin(a) + lz * Math.cos(a);
        if (!libero(x, z, 2.5)) continue;
        const s = 1.7 + r() * 0.7;
        ulivi.push([x, ground(x, z) + s * 0.45, z, s, s * 0.75]);
      }
    }
  }
  metti(chioma(2, 8), 0x8e9a6c, ulivi, 0.3, 0.02);
  // boschi sulle colline lontane: tante chiome scure, senza tronco
  const bosco2: Albero[] = [];
  for (let i = 0; i < (MOBILE ? 500 : 1100); i++) {
    const x = -900 + r() * 1950;
    const z = -900 + r() * 1800;
    const y = ground(x, z);
    if (y < 48 || r() > smooth(48, 80, y) * 0.9 + 0.1) continue;
    const s = 4 + r() * 4;
    bosco2.push([x, y + s * 0.2, z, s, s * 0.9]);
  }
  metti(chioma(1, 11), 0x3f5a2c, bosco2, 0.4, 0.004);
  const tronco = new THREE.CylinderGeometry(0.22, 0.34, 1, 5);
  tronco.translate(0, 0.5, 0);
  const tm = new THREE.InstancedMesh(tronco, new THREE.MeshLambertMaterial({ color: 0x4b3826 }), tronchi.length);
  tronchi.forEach(([x, y, z, s, h], i) => {
    m.compose(v.set(x, y - 0.3, z), q.identity(), sc.set(s, h, s));
    tm.setMatrixAt(i, m);
  });
  scene.add(tm);

  // ---------------------------------------------------------------- ombre a terra: case e alberi poggiano sul terreno
  // Ogni macchia è una piccola griglia che segue il terreno disegnato (che è più grezzo della funzione dell'altezza).
  const passo = size / seg;
  const visto = (x: number, z: number) => {
    const gx = (x + 150 + size / 2) / passo;
    const gz = (z + size / 2) / passo;
    const x0 = Math.floor(gx);
    const z0 = Math.floor(gz);
    const fx = gx - x0;
    const fz = gz - z0;
    const h = (i: number, k: number) => ground((x0 + i) * passo - size / 2 - 150, (z0 + k) * passo - size / 2);
    return (h(0, 0) * (1 - fx) + h(1, 0) * fx) * (1 - fz) + (h(0, 1) * (1 - fx) + h(1, 1) * fx) * fz;
  };
  for (const tonda of [false, true]) {
    const lista = ombre.filter((o) => o[6] === tonda);
    if (!lista.length) continue;
    const N = 4;
    const posA = new Float32Array(lista.length * (N + 1) * (N + 1) * 3);
    const uvA = new Float32Array(lista.length * (N + 1) * (N + 1) * 2);
    const colA = new Float32Array(lista.length * (N + 1) * (N + 1) * 3);
    const idx: number[] = [];
    lista.forEach(([x, z, w, d, rot, forza], o) => {
      const base = o * (N + 1) * (N + 1);
      for (let j = 0; j <= N; j++) {
        for (let i = 0; i <= N; i++) {
          const lx = (i / N - 0.5) * w;
          const lz = (j / N - 0.5) * d;
          const px = x + lx * Math.cos(rot) - lz * Math.sin(rot);
          const pz = z + lx * Math.sin(rot) + lz * Math.cos(rot);
          const k = base + j * (N + 1) + i;
          posA.set([px, visto(px, pz) + 0.12, pz], k * 3);
          uvA.set([i / N, j / N], k * 2);
          colA.set([forza, forza, forza], k * 3);
        }
      }
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const a = base + j * (N + 1) + i;
          idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2);
        }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(posA, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvA, 2));
    g.setAttribute('color', new THREE.BufferAttribute(colA, 3));
    g.setIndex(idx);
    // trasparenza = macchia × forza (la forza sta nel colore del vertice, letto come alfa)
    const mat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: macchiaOmbra(tonda), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 color; varying float vForza;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvForza = color.r;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vForza;').replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\ndiffuseColor.a *= vForza;');
    };
    mat.customProgramCacheKey = () => 'ombra-terra';
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = tonda ? 'ombre-alberi' : 'ombre-case';
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    scene.add(mesh);
  }
}
