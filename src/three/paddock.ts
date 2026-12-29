// Il paddock dietro la curva senza tribune (verso il bosco e il Chiascio), com'è il giorno del Palio:
// furgoni e camper per i cavalli, l'auto dei carabinieri, l'ambulanza, il box del veterinario e le transenne lungo la curva.
// Tutto a pezzi semplici uniti per colore: poche chiamate di disegno.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { seeded } from '../ui';

function scritta(testo: string, fondo: string, colore: string, w = 512, h = 96, fascia?: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = fondo;
  g.fillRect(0, 0, w, h);
  if (fascia) {
    g.fillStyle = fascia;
    g.fillRect(0, h * 0.62, w, h * 0.2);
  }
  g.fillStyle = colore;
  g.font = `bold ${Math.round(h * 0.42)}px "Barlow Condensed", Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(testo, w / 2, h * 0.36);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Pezzi di un veicolo, raggruppati per materiale, nel riferimento del veicolo (avanti = +x). */
interface Pezzi {
  [colore: string]: THREE.BufferGeometry[];
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const ruota = (x: number, z: number, r = 0.36) => new THREE.CylinderGeometry(r, r, 0.25, 12).rotateX(Math.PI / 2).translate(x, r, z);

/** Furgone (anche ambulanza e furgone per cavalli): lungo L, cabina davanti. */
function furgone(p: Pezzi, colore: string, L: number, alto: number, x: number, z: number, rot: number, extra?: (q: Pezzi, m: THREE.Matrix4) => void): void {
  const m = new THREE.Matrix4().makeRotationY(rot).setPosition(x, 0, z);
  const q: Pezzi = {};
  const add = (k: string, g: THREE.BufferGeometry) => (q[k] ??= []).push(g);
  add(colore, box(L * 0.74, alto, 2.1, -L * 0.13, 0.5 + alto / 2, 0)); // vano
  add(colore, box(L * 0.26, alto * 0.62, 2.05, L * 0.37, 0.5 + alto * 0.31, 0)); // cabina
  add('#22272e', box(0.06, alto * 0.3, 1.8, L * 0.5 + 0.02, 0.5 + alto * 0.45, 0)); // parabrezza
  add('#22272e', box(L * 0.2, alto * 0.25, 2.07, L * 0.38, 0.5 + alto * 0.48, 0)); // finestrini
  for (const [wx, wz] of [[L * 0.32, 1.02], [L * 0.32, -1.02], [-L * 0.3, 1.02], [-L * 0.3, -1.02]]) add('#151515', ruota(wx, wz));
  extra?.(q, m);
  for (const [k, gs] of Object.entries(q)) for (const g of gs) (p[k] ??= []).push(g.applyMatrix4(m));
}

/** Auto (carabinieri): berlina con la striscia rossa e la barra luminosa blu. */
function auto(p: Pezzi, x: number, z: number, rot: number): void {
  const m = new THREE.Matrix4().makeRotationY(rot).setPosition(x, 0, z);
  const q: Pezzi = {};
  const add = (k: string, g: THREE.BufferGeometry) => (q[k] ??= []).push(g);
  add('#16213d', box(4.6, 0.75, 1.82, 0, 0.72, 0));
  add('#16213d', box(2.4, 0.6, 1.7, -0.25, 1.38, 0));
  add('#22272e', box(2.2, 0.42, 1.74, -0.25, 1.4, 0));
  add('#c8141f', box(4.62, 0.12, 1.85, 0, 0.84, 0)); // la striscia rossa sulla fiancata
  add('#e9ecf2', box(1.6, 0.06, 1.71, -0.25, 1.69, 0)); // tetto bianco
  add('#2a6bff', box(0.9, 0.14, 1.1, -0.1, 1.79, 0)); // lampeggianti
  for (const [wx, wz] of [[1.45, 0.92], [1.45, -0.92], [-1.4, 0.92], [-1.4, -0.92]]) add('#151515', ruota(wx, wz, 0.33));
  for (const [k, gs] of Object.entries(q)) for (const g of gs) (p[k] ??= []).push(g.applyMatrix4(m));
}

/** Transenna metallica da 2,5 m (telaio con sbarre verticali e piedi), nel suo riferimento. */
function transenna(): THREE.BufferGeometry {
  const parti: THREE.BufferGeometry[] = [];
  const tubo = (a: THREE.Vector3, b: THREE.Vector3, r = 0.02) => {
    const d = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(r, r, d.length(), 5);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    parti.push(g);
  };
  const L = 2.4;
  tubo(new THREE.Vector3(-L / 2, 0.1, 0), new THREE.Vector3(-L / 2, 1.1, 0));
  tubo(new THREE.Vector3(L / 2, 0.1, 0), new THREE.Vector3(L / 2, 1.1, 0));
  tubo(new THREE.Vector3(-L / 2, 1.1, 0), new THREE.Vector3(L / 2, 1.1, 0));
  tubo(new THREE.Vector3(-L / 2, 0.25, 0), new THREE.Vector3(L / 2, 0.25, 0));
  for (let i = 1; i < 12; i++) {
    const x = -L / 2 + (i * L) / 12;
    tubo(new THREE.Vector3(x, 0.25, 0), new THREE.Vector3(x, 1.1, 0), 0.008);
  }
  for (const sx of [-L / 2, L / 2]) tubo(new THREE.Vector3(sx, 0.02, -0.3), new THREE.Vector3(sx, 0.02, 0.3), 0.025); // piedi
  return mergeGeometries(parti);
}

/**
 * Costruisce il paddock dietro la curva aperta. cx = centro della curva (x), raggio = staccionata esterna.
 * Restituisce i punti dove mettere carabinieri, sicurezza e veterinario (persone vere, le aggiunge il mondo).
 */
export function buildPaddock(scene: THREE.Scene, cx: number, raggio: number): { x: number; z: number; yaw: number; ruolo: 'carabiniere' | 'sicurezza' | 'veterinario' }[] {
  const r = seeded(404);
  const p: Pezzi = {};
  const persone: { x: number; z: number; yaw: number; ruolo: 'carabiniere' | 'sicurezza' | 'veterinario' }[] = [];

  // transenne lungo tutta la curva, appena fuori dalla staccionata (tengono lontano il pubblico dal paddock)
  const tr = transenna();
  const rt = raggio + 2.2;
  const passi: THREE.Matrix4[] = [];
  for (let a = -Math.PI / 2; a <= Math.PI / 2 + 1e-6; a += 2.5 / rt) {
    const x = cx + Math.cos(a) * rt;
    const z = Math.sin(a) * rt;
    passi.push(new THREE.Matrix4().makeRotationY(-a + Math.PI / 2).setPosition(x, 0, z));
  }
  const trMesh = new THREE.InstancedMesh(tr, new THREE.MeshLambertMaterial({ color: 0xb9bcc0 }), passi.length);
  passi.forEach((m, i) => trMesh.setMatrixAt(i, m));
  scene.add(trMesh);

  // furgoni e camper per i cavalli, a file irregolari (il muso verso l'uscita)
  const colori = ['#f2f2f0', '#e8e6e0', '#d9dde2', '#7b2a24', '#24364f', '#f2f2f0'];
  for (let k = 0; k < 9; k++) {
    const fila = k % 3;
    const x = cx + raggio + 12 + fila * 9 + (r() - 0.5) * 2;
    const z = -30 + Math.floor(k / 3) * 22 + (r() - 0.5) * 6;
    const col = colori[Math.floor(r() * colori.length)];
    const camper = r() < 0.4;
    furgone(p, col, camper ? 7.2 : 6.4, camper ? 2.6 : 2.4, x, z, Math.PI / 2 + (r() - 0.5) * 0.25, (q) => {
      if (camper) {
        (q['#9aa3ad'] ??= []).push(box(4.5, 0.18, 2.12, -0.8, 2.3, 0)); // fascia del camper
      } else {
        // il van per i cavalli: finestrelle e rampa abbassata dietro
        (q['#2f3338'] ??= []).push(box(1.2, 0.5, 2.12, -1.2, 2.2, 0), box(1.2, 0.5, 2.12, 0.4, 2.2, 0));
        if (r() < 0.6) (q['#7d7466'] ??= []).push(new THREE.BoxGeometry(1.6, 0.08, 1.8).rotateZ(0.32).translate(-3.9, 0.45, 0));
      }
    });
  }

  // l'auto dei carabinieri, all'ingresso del paddock, con due carabinieri accanto
  const ax = cx + raggio + 7;
  const az = 22;
  auto(p, ax, az, Math.PI * 0.62);
  persone.push({ x: ax - 2.4, z: az - 2.6, yaw: -Math.PI / 2, ruolo: 'carabiniere' }, { x: ax - 3.2, z: az - 1.2, yaw: -Math.PI / 2 + 0.4, ruolo: 'carabiniere' });

  // l'ambulanza (bianca con la fascia arancio-rossa e i lampeggianti blu), pronta vicino alla curva
  const amx = cx + raggio + 8;
  const amz = -24;
  furgone(p, '#f5f5f2', 6, 2.5, amx, amz, Math.PI * 0.4, (q) => {
    (q['#e2541b'] ??= []).push(box(4.4, 0.35, 2.12, -0.8, 1.35, 0));
    (q['#2a6bff'] ??= []).push(box(0.3, 0.16, 1.6, 1.8, 2.15, 0), box(0.3, 0.16, 1.6, -3.1, 3.05, 0));
  });
  // la scritta sulle due fiancate
  const amM = new THREE.Matrix4().makeRotationY(Math.PI * 0.4).setPosition(amx, 0, amz);
  for (const lato of [1, -1]) {
    const t = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.6), new THREE.MeshBasicMaterial({ map: scritta('AMBULANZA 118', '#f5f5f2', '#d62b1f'), toneMapped: false }));
    t.applyMatrix4(new THREE.Matrix4().makeRotationY(lato > 0 ? 0 : Math.PI).setPosition(-0.8, 2.05, 1.07 * lato));
    t.applyMatrix4(amM);
    scene.add(t);
  }

  // il box del veterinario: gazebo bianco con il telo verde e la scritta, il tavolo e l'acqua per i cavalli
  const vx = cx + raggio + 9;
  const vz = 4;
  const gaz: THREE.BufferGeometry[] = [];
  for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) gaz.push(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6).translate(vx + dx, 1.2, vz + dz));
  scene.add(new THREE.Mesh(mergeGeometries(gaz), new THREE.MeshLambertMaterial({ color: 0xdadada })));
  const tetto = new THREE.Mesh(new THREE.ConeGeometry(3, 1.1, 4).rotateY(Math.PI / 4), new THREE.MeshLambertMaterial({ color: 0xf4f4f2 }));
  tetto.position.set(vx, 2.95, vz);
  scene.add(tetto);
  const telo = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.7), new THREE.MeshBasicMaterial({ map: scritta('VETERINARIO', '#1f7a43', '#ffffff', 512, 96), side: THREE.DoubleSide, toneMapped: false }));
  telo.position.set(vx - 2.02, 2.1, vz);
  telo.rotation.y = -Math.PI / 2;
  scene.add(telo);
  (p['#8a6a46'] ??= []).push(box(1.8, 0.8, 0.8, vx, 0.4, vz + 0.6)); // tavolo
  (p['#3b6fb0'] ??= []).push(new THREE.CylinderGeometry(0.45, 0.45, 0.5, 12).translate(vx + 1.2, 0.25, vz - 1.2)); // secchio d'acqua
  persone.push({ x: vx - 0.4, z: vz - 0.6, yaw: -Math.PI / 2, ruolo: 'veterinario' });

  // addetti alla sicurezza lungo le transenne
  for (const a of [-1.1, -0.45, 0.35, 1.05]) {
    const rr = raggio + 3.4;
    persone.push({ x: cx + Math.cos(a) * rr, z: Math.sin(a) * rr, yaw: Math.atan2(-Math.cos(a), -Math.sin(a)), ruolo: 'sicurezza' });
  }

  for (const [col, gs] of Object.entries(p)) {
    const mesh = new THREE.Mesh(mergeGeometries(gs), new THREE.MeshLambertMaterial({ color: col }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  return persone;
}
