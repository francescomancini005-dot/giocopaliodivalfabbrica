// Prepara il cavallo leggero (public/models/horse_real_lontano.glb) partendo da quello completo (horse_real.glb).
//
// Il cavallo leggero ha le STESSE ossa, nello stesso ordine: nel gioco si aggancia allo scheletro del cavallo completo
// e si anima una volta sola (vedi rider.ts). Serve per due cose:
// - da vicino fa solo l'ombra (costa un decimo e a terra non si distingue);
// - da lontano si vede al posto del completo.
//
// Cosa fa: unisce i pezzi del mantello, salda i vertici doppi, riduce i triangoli (mantenendo ossa e pesi), toglie
// animazioni e immagini (il gioco usa quelle del cavallo completo). Si può rifare quando si vuole:
//   cd tools && npm install && node cavallo_lontano.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, join, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { fileURLToPath } from 'node:url';

const qui = (p) => fileURLToPath(new URL(p, import.meta.url));
const DA = qui('../public/models/horse_real.glb');
const A = qui('../public/models/horse_real_lontano.glb');
/** Quanti triangoli tenere (frazione) e quanto può spostarsi la forma (frazione della grandezza del cavallo). */
const QUANTI = 0.1;
const ERRORE = 0.01;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(DA);
const root = doc.getRoot();

const triangoli = () =>
  root.listMeshes().reduce((t, m) => t + m.listPrimitives().reduce((s, p) => s + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);
const ossa = (d) => d.getRoot().listSkins().map((s) => s.listJoints().map((j) => j.getName()));
const ossaPrima = JSON.stringify(ossa(doc));
const prima = triangoli();

// niente animazioni (le muove lo scheletro del cavallo completo) e niente immagini (i materiali li dà il gioco, per nome)
for (const a of root.listAnimations()) {
  for (const c of a.listChannels()) c.dispose();
  for (const s of a.listSamplers()) {
    s.getInput()?.dispose();
    s.getOutput()?.dispose();
    s.dispose();
  }
  a.dispose();
}
for (const t of root.listTextures()) t.dispose();

await MeshoptSimplifier.ready;
await doc.transform(
  join(), // i quattro pezzi del mantello diventano uno (stesso materiale)
  weld(), // vertici uguali uniti: senza questo la riduzione non può toccare le cuciture tra un pezzo e l'altro
  simplify({ simplifier: MeshoptSimplifier, ratio: QUANTI, error: ERRORE }),
  dedup(),
  prune({ keepLeaves: true, keepAttributes: true }), // le ossa senza figli servono allo scheletro; le UV servono al mantello del gioco
);

if (JSON.stringify(ossa(doc)) !== ossaPrima) throw new Error('Le ossa del cavallo leggero non sono più quelle del completo');
for (const m of root.listMeshes())
  for (const p of m.listPrimitives())
    if (!p.getAttribute('JOINTS_0') || !p.getAttribute('WEIGHTS_0')) throw new Error(`Pezzo senza pesi delle ossa: ${m.getName()}`);

await io.write(A, doc);
console.log(`Triangoli: ${prima} → ${triangoli()} (${((triangoli() / prima) * 100).toFixed(1)}%)`);
for (const m of root.listMeshes())
  for (const p of m.listPrimitives()) console.log(`  ${m.getName()} · ${p.getMaterial()?.getName()}: ${(p.getIndices()?.getCount() ?? 0) / 3}`);
