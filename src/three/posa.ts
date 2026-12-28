// (Copiato senza modifiche dal Palio de Bastioli.)
// Come si muove un atleta: gli angoli del corpo in ogni istante, calcolati dal gioco invece che da un'animazione registrata.
// Così corsa, scatto, frenata e attesa si fondono senza strappi e i piedi seguono la strada davvero percorsa.
// Qui ci sono solo numeri (gradi e metri): le ossa le muove scheletro.ts.

/** Angoli in gradi. Anca, spalla: + avanti. Ginocchio, gomito: + piegato. Caviglia: + punta in su. */
export interface Gamba {
  anca: number;
  ginocchio: number;
  caviglia: number;
  dita: number; // piegate in su, quando si spinge con l'avampiede
}

export interface Braccio {
  spalla: number;
  gomito: number;
  apre: number; // quanto si allontana dal fianco
}

export interface Posa {
  gambe: [Gamba, Gamba]; // sinistra, destra
  braccia: [Braccio, Braccio];
  busto: number; // inclinazione in avanti
  torsione: number; // spalle rispetto al bacino, + verso sinistra
  bacino: number; // rotazione del bacino, + verso sinistra
  fianco: number; // il fianco sinistro sale (+) o scende
  testa: number; // girata, + verso sinistra
  capo: number; // chinata, + verso il basso
  respiro: number; // −1 … 1
}

/** Misure delle gambe del modello, in metri. */
export interface Misure {
  coscia: number;
  stinco: number;
  caviglia: number; // altezza da terra
  tacco: number; // dietro la caviglia
  avampiede: number; // davanti alla caviglia, dove si piegano le dita
}

/** Ciò che serve per scegliere la posa. */
export interface Moto {
  vel: number; // m/s
  fase: number; // 0…1, un ciclo = due passi; a 0 appoggia il piede sinistro
  frena: number; // 0…1
  spinta?: number; // 0…1: quanto si sta accelerando, il corpo si butta avanti
  pronto?: number; // 0…1: in posizione di partenza, in attesa dello sparo
  attesa: number; // 0…1: pronto a ricevere, si guarda indietro
  tempo: number; // secondi, per respiro e piccoli movimenti da fermo
  lato: number; // da che parte ci si gira nell'attesa: +1 sinistra, −1 destra
  // stati d'animo, 0…1
  stanco?: number; // in corsa: scomposto e con il fiato corto; da fermo: mani sulle ginocchia
  festa?: number; // braccia al cielo e saltelli
  deluso?: number; // testa bassa e spalle cadenti
}

type Curva = [number, number][];

/**
 * Un'andatura: gli angoli della gamba lungo il ciclo. Il tempo delle curve è diviso in due: da 0 a 1 il piede è a terra, da 1
 * a 2 la gamba vola avanti fino al prossimo appoggio. Così andature con appoggi più o meno brevi si mescolano senza strappi.
 */
interface Andatura {
  vel: number; // m/s a cui vale
  appoggio: number; // frazione del ciclo (due passi) con il piede a terra: più è breve, più a lungo si vola
  anca: Curva;
  ginocchio: Curva;
  caviglia: Curva;
  braccio: [number, number]; // spalla tutta indietro, tutta avanti
  gomito: [number, number]; // braccio indietro, braccio avanti
  busto: number;
  torsione: number;
  bacino: number;
}

// Forme e tempi seguono la corsa vera: la spinta finisce con la gamba tesa dietro, poi il tallone sale verso il gluteo e il
// ginocchio passa alto. Braccia, spalle e bacino sono tarati sulle registrazioni di corsa della Carnegie Mellon (mocap.cs.cmu.edu).
export const ANDATURE: Andatura[] = [
  {
    vel: 4,
    appoggio: 0.36,
    anca: [[0, 26], [0.3, 14], [0.65, -6], [1, -21], [1.12, -20], [1.35, 6], [1.58, 32], [1.75, 39], [1.9, 33]],
    ginocchio: [[0, 16], [0.4, 40], [0.7, 32], [1, 19], [1.15, 45], [1.35, 84], [1.52, 82], [1.72, 46], [1.9, 18]],
    caviglia: [[0, 2], [0.45, 20], [0.7, 12], [1, -20], [1.15, -16], [1.45, 2], [1.8, 6]],
    braccio: [-46, 14],
    gomito: [84, 104],
    busto: 6,
    torsione: 9,
    bacino: 6,
  },
  {
    vel: 9,
    appoggio: 0.235,
    anca: [[0, 31], [0.3, 17], [0.65, -7], [1, -27], [1.1, -28], [1.28, -6], [1.45, 30], [1.62, 60], [1.75, 67], [1.88, 53]],
    ginocchio: [[0, 19], [0.42, 39], [0.72, 29], [1, 15], [1.14, 56], [1.3, 108], [1.43, 124], [1.57, 108], [1.74, 66], [1.9, 23]],
    caviglia: [[0, 0], [0.45, 20], [0.7, 10], [1, -28], [1.13, -25], [1.4, 0], [1.75, 8]],
    braccio: [-62, 34],
    gomito: [82, 112],
    busto: 9,
    torsione: 13,
    bacino: 8,
  },
  {
    vel: 10.9,
    appoggio: 0.212,
    anca: [[0, 32], [0.3, 17], [0.65, -9], [1, -30], [1.1, -31], [1.28, -6], [1.45, 35], [1.61, 68], [1.74, 76], [1.88, 58]],
    ginocchio: [[0, 20], [0.42, 36], [0.72, 26], [1, 12], [1.13, 58], [1.28, 116], [1.41, 132], [1.56, 116], [1.73, 74], [1.9, 26]],
    caviglia: [[0, -4], [0.45, 17], [0.7, 6], [1, -32], [1.12, -28], [1.38, 2], [1.74, 10]],
    braccio: [-70, 46],
    gomito: [84, 116],
    busto: 13,
    torsione: 16,
    bacino: 10,
  },
];

const RAD = Math.PI / 180;
const limita = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const misto = (a: number, b: number, k: number) => a + (b - a) * k;

/** Valore di una curva chiusa di durata "giro" (poi ricomincia) con passaggi morbidi fra i punti. */
export function lungoCurva(c: Curva, dove: number, giro = 2): number {
  const f = ((dove % giro) + giro) % giro;
  const n = c.length;
  let i = n - 1;
  while (i > 0 && c[i][0] > f) i--;
  const p = (k: number): [number, number] => {
    const giri = Math.floor(k / n);
    const q = c[k - giri * n];
    return [q[0] + giri * giro, q[1]];
  };
  const [a, b, d, e] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
  const dt = d[0] - b[0];
  const u = (f - b[0]) / dt;
  const m0 = ((d[1] - a[1]) / (d[0] - a[0])) * dt;
  const m1 = ((e[1] - b[1]) / (e[0] - b[0])) * dt;
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * b[1] + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * d[1] + (u3 - u2) * m1;
}

/** Le due andature fra cui si è a questa velocità, quanto della seconda, e quanto è ampio il passo sotto la più lenta. */
function andatura(vel: number): { a: Andatura; b: Andatura; k: number; ampio: number } {
  const i = vel < ANDATURE[1].vel ? 0 : 1;
  const [a, b] = [ANDATURE[i], ANDATURE[i + 1]];
  return { a, b, k: limita((vel - a.vel) / (b.vel - a.vel), 0, 1), ampio: limita(0.45 + (0.55 * vel) / ANDATURE[0].vel, 0.45, 1) };
}

/** Frazione del ciclo con il piede a terra, a questa velocità: sotto i 4 m/s sempre di più, come camminando. */
export function appoggio(vel: number): number {
  const { a, b, k } = andatura(vel);
  return misto(a.appoggio, b.appoggio, k) + 0.02 * Math.max(0, ANDATURE[0].vel - vel);
}

function gambaGrezza(vel: number, u: number): Gamba {
  const { a, b, k, ampio } = andatura(vel);
  const v = (c: 'anca' | 'ginocchio' | 'caviglia') => misto(lungoCurva(a[c], u), lungoCurva(b[c], u), k) * ampio;
  return { anca: v('anca'), ginocchio: v('ginocchio') + (1 - ampio) * 12, caviglia: v('caviglia') + (1 - ampio) * 4, dita: 0 };
}

/**
 * La gamba in un punto del ciclo (0 = il piede tocca terra). A terra l'anca si corregge perché l'avampiede arretri a velocità
 * costante, cioè resti fermo sul pavimento; le dita si piegano quando il tallone si alza.
 */
export function gambaIn(vel: number, fase: number, m: Misure): Gamba {
  const f = ((fase % 1) + 1) % 1;
  const st = appoggio(vel);
  if (f >= st) {
    const u = (f - st) / (1 - st);
    const g = gambaGrezza(vel, 1 + u);
    // staccato il piede, le dita tornano dritte
    return { ...g, dita: Math.max(0, -assetto(gambaGrezza(vel, 1))) * limita(1 - u / 0.16, 0, 1) };
  }
  const u = f / st;
  const g = gambaGrezza(vel, u);
  const [x0, x1] = [piede(gambaGrezza(vel, 0), m).avanti, piede(gambaGrezza(vel, 1), m).avanti];
  const vuole = misto(x0, x1, u);
  for (let i = 0; i < 4; i++) {
    const x = piede(g, m).avanti;
    const pendenza = (piede({ ...g, anca: g.anca + 1 }, m).avanti - x) / 1;
    g.anca += (vuole - x) / pendenza;
  }
  g.dita = Math.max(0, -assetto(g));
  return g;
}

/** Inclinazione della pianta del piede: 0 = piatta, negativa = tallone alzato. */
const assetto = (g: Gamba) => g.anca - g.ginocchio + g.caviglia;

/** Dove sta l'avampiede rispetto all'anca: avanti, e quanto più in basso arriva la pianta (tallone o avampiede). */
export function piede(g: Gamba, m: Misure): { avanti: number; giu: number } {
  const a = g.anca * RAD;
  const b = (g.anca - g.ginocchio) * RAD;
  const c = assetto(g) * RAD;
  const cx = m.coscia * Math.sin(a) + m.stinco * Math.sin(b);
  const cy = m.coscia * Math.cos(a) + m.stinco * Math.cos(b);
  // il piede gira con la caviglia: avampiede davanti, tallone dietro
  const avampiede = m.caviglia * Math.cos(c) - m.avampiede * Math.sin(c);
  const tacco = m.caviglia * Math.cos(c) + m.tacco * Math.sin(c);
  return { avanti: cx + m.avampiede * Math.cos(c) + m.caviglia * Math.sin(c), giu: cy + Math.max(avampiede, tacco) };
}

/** La gamba che porta l'avampiede in un punto preciso (rispetto all'anca) con la pianta così inclinata. */
export function gambaVerso(avanti: number, giu: number, pianta: number, m: Misure): Gamba {
  const c = pianta * RAD;
  const x = avanti - m.avampiede * Math.cos(c) - m.caviglia * Math.sin(c);
  const y = giu - m.caviglia * Math.cos(c) + m.avampiede * Math.sin(c);
  const d = limita(Math.hypot(x, y), 0.1, (m.coscia + m.stinco) * 0.999);
  const ang = (p: number, q: number, r: number) => Math.acos(limita((p * p + q * q - r * r) / (2 * p * q), -1, 1)) / RAD;
  const ginocchio = 180 - ang(m.coscia, m.stinco, d);
  const anca = Math.atan2(x, y) / RAD + ang(m.coscia, d, m.stinco);
  return { anca, ginocchio, caviglia: pianta - anca + ginocchio, dita: Math.max(0, -pianta) };
}

/** Metri percorsi in un ciclo (due passi): quanti ne servono perché il piede a terra non scivoli. */
export function passata(vel: number, m: Misure): number {
  const spazza = piede(gambaGrezza(vel, 0), m).avanti - piede(gambaGrezza(vel, 1), m).avanti;
  return Math.max(0.7, spazza / appoggio(vel));
}

/** Altezza dell'anca da terra mentre si corre: appoggiati sul piede, poi un volo vero, con la durata e la gravità giuste. */
function altezzaAnca(vel: number, fase: number, m: Misure): number {
  const st = appoggio(vel);
  const f = (((fase % 0.5) + 0.5) % 0.5); // ogni passo è uguale all'altro
  const giu = (x: number) => piede(gambaIn(vel, x, m), m).giu;
  if (f <= st) return giu(f);
  const u = (f - st) / (0.5 - st);
  const durata = ((0.5 - st) * passata(vel, m)) / Math.max(1, vel);
  return misto(giu(st - 1e-6), giu(0), u) + ((9.8 * durata * durata) / 2) * u * (1 - u);
}

const mescolaGamba = (a: Gamba, b: Gamba, k: number): Gamba => ({
  anca: misto(a.anca, b.anca, k), ginocchio: misto(a.ginocchio, b.ginocchio, k), caviglia: misto(a.caviglia, b.caviglia, k), dita: misto(a.dita, b.dita, k),
});
const mescolaBraccio = (a: Braccio, b: Braccio, k: number): Braccio => ({ spalla: misto(a.spalla, b.spalla, k), gomito: misto(a.gomito, b.gomito, k), apre: misto(a.apre, b.apre, k) });

/** La posa di questo istante e l'altezza dell'anca da terra. */
export function posa(o: Moto, m: Misure): Posa & { anca: number } {
  const { a: A, b: B, k: mix, ampio } = andatura(o.vel);
  const fra = (f: (x: Andatura) => number) => misto(f(A), f(B), mix);
  const corre = limita(o.vel / 1.6, 0, 1);
  const s = Math.sin(o.fase * Math.PI * 2 + 0.7);
  const { stanco = 0, festa = 0, deluso = 0, spinta = 0, pronto = 0 } = o;
  // con il fiatone si respira più in fretta e più a fondo
  const affanno = Math.sin(o.tempo * 7.5);
  const respiro = misto(Math.sin(o.tempo * 2.4), affanno * 2.4, stanco);

  // --- in corsa
  const freno = o.frena * corre;
  const stile = 1 - stanco * 0.22; // senza fiato braccia e ginocchia si alzano meno
  const braccio = (lato: number): Braccio => {
    const x = (1 - Math.cos(o.fase * Math.PI * 2 - 0.25) * lato) / 2; // 0 indietro, 1 avanti: opposto alla gamba dello stesso lato
    const slancio = Math.max(ampio, spinta); // nei primi passi le braccia spingono già forte
    const spalla = misto(fra((q) => q.braccio[0]), fra((q) => q.braccio[1]), x);
    return {
      spalla: (spalla + 10) * slancio * stile - 10 - freno * 8,
      gomito: misto(fra((q) => q.gomito[0]), fra((q) => q.gomito[1]), x) - freno * 28 - stanco * 14,
      apre: 9 + freno * 26 + stanco * 5,
    };
  };
  const inCorsa = [gambaIn(o.vel, o.fase, m), gambaIn(o.vel, o.fase + 0.5, m)].map((g) => ({
    ...g, anca: g.anca + freno * 12, ginocchio: g.ginocchio + freno * 14, caviglia: g.caviglia + freno * 6,
  }));

  // --- fermo: rilassato oppure pronto a ricevere, con le ginocchia piegate
  const p = o.attesa;
  const molla = Math.sin(o.tempo * 5) * 2 * p;
  const fermo = (lato: number): Gamba => {
    const avanti = lato * misto(3, 17, p); // un piede avanti e uno dietro
    const k = misto(5, 34, p) + molla;
    return { anca: avanti + k * 0.52, ginocchio: k, caviglia: k * 0.48 - avanti, dita: 0 };
  };
  const fermoB = (lato: number): Braccio => ({ spalla: misto(2 + respiro, -lato * 24 - 4, p), gomito: misto(16, 78, p), apre: misto(9, 14, p) });

  // --- dopo la corsa: ogni stato d'animo sposta la posa da fermo
  const salto = Math.abs(Math.sin(o.tempo * 5.2)); // 0 a terra, 1 nel punto più alto
  const pugni = Math.sin(o.tempo * 10.4) * 7;
  const animoG = (g: Gamba, lato: number): Gamba => {
    const verso = (k: number, ginocchio: number, anca: number): void => {
      g = { anca: misto(g.anca, anca, k), ginocchio: misto(g.ginocchio, ginocchio, k), caviglia: misto(g.caviglia, ginocchio - anca, k), dita: g.dita };
    };
    verso(stanco, 40, 32 + lato * 3);
    verso(deluso, 8, 4 + lato * 4);
    const molle = (1 - salto) * 34 + 4; // ci si carica sulle ginocchia, poi le gambe si stendono
    verso(festa, molle, molle * 0.5);
    g.caviglia -= festa * salto * 24; // in volo le punte guardano giù
    return g;
  };
  const animoB = (b: Braccio, lato: number): Braccio => {
    const verso = (k: number, spalla: number, gomito: number, apre: number): void => {
      b = { spalla: misto(b.spalla, spalla, k), gomito: misto(b.gomito, gomito, k), apre: misto(b.apre, apre, k) };
    };
    verso(stanco, 30 + affanno, 8, 7);
    verso(deluso, 6, 8, 5);
    verso(festa, 158 + pugni * lato, 24 - pugni, 14);
    return b;
  };
  // --- pronti al via: un piede avanti, peso sull'avampiede, busto basso e braccia già opposte alle gambe
  const lungo = m.coscia + m.stinco;
  const anteprima = 0.8 * lungo + m.caviglia + Math.sin(o.tempo * 1.9) * 0.006;
  const viaG = [gambaVerso(0.3 * lungo, anteprima, -6, m), gambaVerso(-0.42 * lungo, anteprima, -52, m)];
  const viaB: Braccio[] = [{ spalla: -26, gomito: 78, apre: 12 }, { spalla: 62, gomito: 84, apre: 8 }];

  const g = [0, 1].map((i) => {
    const a = mescolaGamba(animoG(fermo(i ? -1 : 1), i ? -1 : 1), viaG[i], pronto);
    return mescolaGamba(a, inCorsa[i], corre);
  }) as [Gamba, Gamba];
  const br = [0, 1].map((i) => {
    const a = mescolaBraccio(animoB(fermoB(i ? -1 : 1), i ? -1 : 1), viaB[i], pronto);
    return mescolaBraccio(a, braccio(i ? -1 : 1), corre);
  }) as [Braccio, Braccio];

  const aTerra = Math.max(piede(g[0], m).giu, piede(g[1], m).giu);
  // frenando (o quasi fermi) si resta piantati a terra
  const anca = misto(aTerra, altezzaAnca(o.vel, o.fase, m), corre * (1 - freno)) + festa * (1 - corre) * salto * 0.2;
  const bustoFermo = misto(misto(misto(misto(2, 26, p), 74 + affanno * 2, stanco), 9, deluso), 46, pronto);
  const capoFermo = misto(misto(misto(0, -16, stanco), 34, deluso), -14, pronto);
  return {
    gambe: g,
    braccia: br,
    busto: misto(misto(bustoFermo, -4, festa), fra((q) => q.busto) * ampio + stanco * 9 + spinta * 32, corre) - freno * 20,
    torsione: misto(misto(o.lato * p * 28, 14, pronto), s * fra((q) => q.torsione) * ampio * (1 + stanco * 0.4), corre),
    bacino: -s * fra((q) => q.bacino) * ampio * corre,
    // sulla gamba d'appoggio il fianco opposto cede un poco
    fianco: Math.sin(o.fase * Math.PI * 2 + 0.75) * 5 * ampio * corre,
    testa: o.lato * p * 62 + deluso * (1 - corre) * Math.sin(o.tempo * 1.7) * 14,
    capo: misto(misto(capoFermo, -12, festa), stanco * -14 + Math.sin(o.fase * Math.PI * 4) * stanco * 4 - spinta * 8, corre), // senza fiato si butta la testa indietro
    respiro: respiro * (1 - corre * 0.5),
    anca,
  };
}
