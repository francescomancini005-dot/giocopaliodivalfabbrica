// Menu principale: modalità (Palio completo o allenamento su una sola prova) e impostazioni.
// Rione, cavallo e (in 2) il controller di ognuno si scelgono subito dopo, nella schermata dei giocatori.
import type * as THREE from 'three';
import type { Game, Scene } from '../game';
import { assets } from '../assets';
import { input } from '../input';
import { RIONI, RIONE_IDS } from '../rioni';
import type { RioneId } from '../rules';
import { loadAlbo, newTournament } from '../tournament';
import { COL, SANS, W, hitButton, pieno, pressButtons, schermo, text, uiFocus, type Button } from '../ui';
import { DuelScene } from './duel';
import { DuoPracticeScene } from './duo';
import { FinalScene } from './final';
import { ProvaScene } from './prova';
import { RunScene } from './run';
import { QUALITIES, takeNotice } from '../three/graphics';
import { DIFF, DIFFICULTIES, getDifficulty, setDifficulty } from '../difficulty';
import { PadTestScene } from './padtest';
import { REPLAY_PREFS, getReplayPref, setReplayPref } from '../replay';
import { PlayersScene, type StartFn } from './players';
import { acquireRider, pooledRiders, releaseRider } from '../three/rider';
import { acquirePerson, releasePerson, type Role } from '../three/people';

/** Le tessere del menu (stile console): ognuna ha la sua foto del gioco, che riempie lo sfondo quando è scelta. */
type TesseraId = 'palio' | 'anelli' | 'saracino' | 'scontro';
interface Tessera {
  id: TesseraId;
  nome: string;
  testo: string;
  nota: string;
}
const TESSERE: Tessera[] = [
  { id: 'palio', nome: 'Palio completo', testo: 'Anelli, Saracino, Anelli, Saracino: i primi due rioni vanno allo Scontro Diretto. Vince chi arriva a due prove.', nota: 'tutto di seguito, circa 10 minuti' },
  { id: 'anelli', nome: 'Anelli', testo: 'Due giri di pista: al primo si infilano i tre anelli con la lancia, il secondo è solo velocità.', nota: 'allenamento su una prova' },
  { id: 'saracino', nome: 'Saracino', testo: 'Al galoppo contro il Saracino: colpisci lo scudo nel punto giusto, poi via verso il traguardo.', nota: 'allenamento su una prova' },
  { id: 'scontro', nome: 'Scontro Diretto', testo: 'Due cavalieri, due gabbie, un bersaglio da 7 cm al centro. Chi lo colpisce per primo vince la prova.', nota: 'allenamento sulla finale' },
];

/** Foto delle tessere (in public/copertine): si scaricano una volta e restano. */
const foto = new Map<string, HTMLImageElement>();
function immagine(id: string): HTMLImageElement | null {
  const pronta = assets.copertine[id];
  if (pronta) return pronta;
  let i = foto.get(id);
  if (!i) {
    i = new Image();
    i.src = `${import.meta.env.BASE_URL}copertine/${id}.webp`;
    foto.set(id, i);
  }
  return i.complete && i.naturalWidth > 0 ? i : null;
}

/** L'ultima tessera guardata: tornando al menu si riparte da lì. */
let ultima = 0;

const LARGA = 172;
const ALTA = 104;
const PASSO = LARGA + 16;
const FILA_Y = 392;

/**
 * Prima del menu, un pezzo per volta, si preparano i cavalieri dei tre rioni e le persone in campo (la scheda video
 * compila i loro materiali con le luci della scena): così menu e corse partono senza scatti. Restituisce quanti pezzi
 * restano: lo chiama la schermata di caricamento finché non arriva a 0.
 */
const preparati = new Set<string>();
export function preparaUnPezzo(game: Game): number {
  const compila = (o: THREE.Object3D) => {
    try {
      game.renderer.compile(o, game.world.camera, game.world.scene);
    } catch {
      /* non indispensabile */
    }
  };
  for (const id of RIONE_IDS) {
    if (pooledRiders(id) < 1) {
      const r = acquireRider(RIONI[id]);
      compila(r.root);
      releaseRider(r);
      return 1 + PERSONE.length;
    }
  }
  for (const [role, id] of PERSONE) {
    const k = `${role}-${id}`;
    if (!preparati.has(k)) {
      preparati.add(k);
      const p = acquirePerson(role, id);
      compila(p.root);
      releasePerson(p);
      return PERSONE.length - preparati.size + 1;
    }
  }
  return 0;
}
const PERSONE: [Role, RioneId | null][] = [['giudice', null], ...RIONE_IDS.flatMap((id) => [['maestro', id], ['collaboratore', id]] as [Role, RioneId][])];
export const PEZZI_DA_PREPARARE = RIONE_IDS.length + PERSONE.length;

export class TitleScene implements Scene {
  /** Il rione dell'ultima partita (si propone per primo nella schermata dei giocatori). */
  private readonly selected: RioneId;
  private t = 0;
  private readonly albo = loadAlbo();
  private notice = takeNotice();
  private noticeT = 0;
  private scelta = ultima;
  /** Dissolvenza tra la foto di prima e quella nuova (0,7 s). */
  private prima: TesseraId | null = null;
  private cambioT = 9;
  private readonly tessere: Button[];
  private readonly gioca: Button;
  private readonly opzioni: Button[];

  constructor(private readonly game: Game, selected: RioneId = 'pedicino') {
    this.selected = selected;
    // sul telefono si gioca da soli
    if (input.touchUI) game.player2 = null;
    game.inPalio = false;
    game.controls = [null, null];
    game.world.setMode('menu');
    for (const t of TESSERE) immagine(t.id);
    this.tessere = TESSERE.map((t, i) => ({
      x: 0, y: FILA_Y, w: LARGA, h: ALTA, label: t.nome,
      // un tocco sceglie la tessera, il secondo (o ✕ / Invio) la avvia
      onClick: () => (this.scelta === i ? this.avvia() : this.guarda(i)),
    }));
    this.gioca = { x: 0, y: 312, w: 190, h: 46, label: 'Gioca', primary: true, onClick: () => this.avvia() };
    this.opzioni = [
      {
        x: 0, y: 22, w: 0, h: 30, label: this.qualityLabel(),
        onClick: () => {
          const next = QUALITIES[(QUALITIES.indexOf(this.game.quality) + 1) % QUALITIES.length];
          this.game.setQuality(next);
          this.opzioni[0].label = this.qualityLabel();
        },
      },
      {
        x: 0, y: 22, w: 0, h: 30, label: this.diffLabel(),
        onClick: () => {
          setDifficulty(DIFFICULTIES[(DIFFICULTIES.indexOf(getDifficulty()) + 1) % DIFFICULTIES.length]);
          this.opzioni[1].label = this.diffLabel();
        },
      },
      {
        x: 0, y: 22, w: 0, h: 30, label: this.todLabel(),
        onClick: () => {
          this.game.setTimeOfDay(this.game.timeOfDay === 'giorno' ? 'sera' : 'giorno');
          this.opzioni[2].label = this.todLabel();
        },
      },
      {
        x: 0, y: 22, w: 0, h: 30, label: this.replayLabel(),
        onClick: () => {
          setReplayPref(REPLAY_PREFS[(REPLAY_PREFS.indexOf(getReplayPref()) + 1) % REPLAY_PREFS.length]);
          this.opzioni[3].label = this.replayLabel();
        },
      },
      {
        x: 0, y: 22, w: 0, h: 30, label: this.playersLabel(),
        onClick: () => {
          this.game.player2 = this.game.player2 ? null : RIONE_IDS.find((r) => r !== this.selected)!;
          this.opzioni[4].label = this.playersLabel();
        },
      },
      // pagina di prova dei controller (solo sul computer)
      {
        x: 0, y: 22, w: 0, h: 30, label: 'Prova controller',
        onClick: () => this.game.go(new PadTestScene(this.game, () => this.game.go(new TitleScene(this.game, this.selected)))),
      },
    ];
  }

  private guarda(i: number): void {
    if (i === this.scelta || !TESSERE[i]) return;
    this.prima = TESSERE[this.scelta].id;
    this.scelta = ultima = i;
    this.cambioT = 0;
    this.game.sfx.beep(false);
  }

  private avvia(): void {
    const t = TESSERE[this.scelta].id;
    if (t === 'palio') this.choose('Palio completo', (a, b) => this.startPalio(a, b));
    else if (t === 'anelli') this.choose(this.practiceLabel('Anelli'), (a, b) => this.practiceRun('anelli', a, b));
    else if (t === 'saracino') this.choose(this.practiceLabel('Saracino'), (a, b) => this.practiceRun('saracino', a, b));
    else this.choose(this.practiceLabel('Scontro Diretto'), (a, b) => this.practiceFinal(a, b));
  }

  /** I pulsanti attivi adesso (si disegnano e si premono questi). */
  private visibleButtons(): Button[] {
    // sul telefono niente gioco in 2 e niente prova dei controller
    const opz = input.touchUI ? this.opzioni.slice(0, 4) : this.opzioni;
    return [this.gioca, ...this.tessere, ...opz];
  }

  private get two(): boolean {
    return !!this.game.player2;
  }

  private practiceLabel(prova: string): string {
    return `${this.two ? 'Allenamento in 2' : 'Allenamento'} · ${prova}`;
  }


  /** Dopo la modalità: la schermata dove ognuno sceglie rione e cavallo (e, in 2, il suo controller). */
  private choose(label: string, run: StartFn): void {
    this.game.sfx.beep(true);
    const back = () => this.game.go(new TitleScene(this.game, this.selected));
    this.game.go(new PlayersScene(this.game, label, this.two, this.selected, this.game.player2, run, back));
  }

  private replayLabel(): string {
    return `Replay: ${getReplayPref()}`;
  }

  private playersLabel(): string {
    return this.game.player2 ? 'Giocatori: 2' : 'Giocatori: 1';
  }

  private todLabel(): string {
    return this.game.timeOfDay === 'sera' ? 'Ora: sera' : 'Ora: giorno';
  }

  private diffLabel(): string {
    return `Livello: ${DIFF[getDifficulty()].label}`;
  }

  private qualityLabel(): string {
    return `Grafica: ${{ leggera: 'Leggera', alta: 'Alta', ultra: 'Ultra' }[this.game.quality]}`;
  }

  private startPalio(p1: RioneId, p2: RioneId | null): void {
    this.game.sfx.drumroll();
    this.game.tournament = newTournament(p1, p2);
    this.game.inPalio = true;
    this.game.go(new ProvaScene(this.game));
  }

  private practiceRun(kind: 'anelli' | 'saracino', p1: RioneId, p2: RioneId | null): void {
    this.game.tournament = newTournament(p1, p2);
    const back = () => this.game.go(new TitleScene(this.game, p1));
    if (p2) {
      // in 2: si corre a turno, poi il confronto
      this.game.go(new DuoPracticeScene(this.game, kind, [p1, p2], back));
      return;
    }
    const label = kind === 'anelli' ? 'Allenamento · Anelli' : 'Allenamento · Saracino';
    this.game.go(new RunScene(this.game, kind, p1, label, back));
  }

  private practiceFinal(p1: RioneId, p2: RioneId | null): void {
    this.game.tournament = newTournament(p1, p2);
    if (p2) {
      // in 2: allenamento allo Scontro tra i due giocatori, a schermo diviso
      this.game.go(new DuelScene(this.game, p1, p2, true));
      return;
    }
    const others = RIONE_IDS.filter((id) => id !== p1);
    const rival = others[Math.floor(Math.random() * others.length)];
    this.game.go(new FinalScene(this.game, p1, rival, true));
  }

  update(dt: number): void {
    this.t += dt;
    this.cambioT += dt;
    if (this.notice) {
      this.noticeT += dt;
      if (this.noticeT > 7) this.notice = null;
    }
    this.game.world.orbit(performance.now() / 1000);
    // con il controller la tessera scelta segue il riquadro di selezione
    const f = uiFocus.focused;
    const i = f ? this.tessere.indexOf(f as Button) : -1;
    if (i >= 0 && input.padActive) this.guarda(i);
    // con la tastiera: frecce a destra e a sinistra
    for (const [k, d] of [['ArrowRight', 1], ['ArrowLeft', -1]] as const) {
      const giu = input.keys.has(k);
      if (giu && !this.tasti.has(k)) this.guarda(Math.max(0, Math.min(TESSERE.length - 1, this.scelta + d)));
      if (giu) this.tasti.add(k);
      else this.tasti.delete(k);
    }
  }
  private readonly tasti = new Set<string>();

  /** Una foto che copre tutto lo schermo (si taglia ai lati o sopra e sotto, mai deformata). */
  private copri(g: CanvasRenderingContext2D, img: HTMLImageElement, alpha: number): void {
    const { x0, y0, x1, y1 } = schermo.intero;
    const w = x1 - x0;
    const h = y1 - y0;
    const k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const iw = img.naturalWidth * k;
    const ih = img.naturalHeight * k;
    // un lentissimo avvicinamento, come nelle console
    const z = 1 + Math.min(1, this.cambioT / 20) * 0.04;
    g.save();
    g.globalAlpha = alpha;
    g.drawImage(img, x0 + (w - iw * z) / 2, y0 + (h - ih * z) / 2, iw * z, ih * z);
    g.restore();
  }

  draw(g: CanvasRenderingContext2D): void {
    const { x0, y1 } = schermo.intero;
    const sx0 = schermo.sicura.x0;
    const sx1 = schermo.sicura.x1;
    // sfondo: la foto della tessera scelta (sopra la scena 3D, che resta finché la foto non arriva)
    const ora = immagine(TESSERE[this.scelta].id);
    const k = Math.min(1, this.cambioT / 0.7);
    const vecchia = this.prima ? immagine(this.prima) : null;
    if (vecchia && k < 1) this.copri(g, vecchia, 1);
    if (ora) this.copri(g, ora, vecchia ? k * k * (3 - 2 * k) : 1);
    // nero e oro: si scurisce a sinistra (dove ci sono le scritte) e in basso (dove c'è la fila)
    const sin = g.createLinearGradient(x0, 0, sx0 + 620, 0);
    sin.addColorStop(0, 'rgba(6,4,2,0.92)');
    sin.addColorStop(0.55, 'rgba(6,4,2,0.6)');
    sin.addColorStop(1, 'rgba(6,4,2,0)');
    g.fillStyle = sin;
    pieno(g);
    const giu = g.createLinearGradient(0, 300, 0, y1);
    giu.addColorStop(0, 'rgba(6,4,2,0)');
    giu.addColorStop(0.45, 'rgba(6,4,2,0.75)');
    giu.addColorStop(1, 'rgba(6,4,2,0.95)');
    g.fillStyle = giu;
    pieno(g);

    // in alto a sinistra il nome del gioco
    const L = sx0 + 48;
    text(g, 'PALIO DI VALFABBRICA', L, 46, 22, { color: COL.gold, weight: '700', spacing: 2, shadow: true });
    text(g, 'GIOSTRA D’ITALIA · LA SFIDA DEI TRE RIONI', L, 66, 11, { color: COL.parchment, font: SANS, weight: '600', spacing: 3.5, shadow: true });

    // in alto a destra le impostazioni: pillole piccole
    const opz = input.touchUI ? this.opzioni.slice(0, 4) : this.opzioni;
    let px = sx1 - 24;
    g.save();
    g.font = `600 14px ${SANS}`;
    for (let i = opz.length - 1; i >= 0; i--) {
      const b = opz[i];
      b.w = Math.ceil(g.measureText(b.label).width) + 30;
      px -= b.w;
      b.x = px;
      px -= 8;
    }
    g.restore();
    for (const b of opz) pillola(g, b, false);

    // la tessera scelta: titolo grande, cosa si fa, quanto dura
    const t = TESSERE[this.scelta];
    const entra = Math.min(1, this.cambioT / 0.35);
    g.save();
    g.globalAlpha = entra;
    const dx = (1 - entra) * -14;
    text(g, t.nome.toUpperCase(), L + dx, 170, 44, { color: COL.gold, weight: '700', shadow: true, spacing: 1 });
    righe(g, t.testo, L + dx, 206, 440, 17, COL.parchment);
    let ny = 206 + 3 * 24;
    if (t.id === 'palio') {
      const vinti = RIONE_IDS.map((id) => `${RIONI[id].name} ${this.albo[id] ?? 0}`).join(' · ');
      text(g, `PALII VINTI · ${vinti}`, L + dx, ny, 12, { color: COL.goldDark, font: SANS, weight: '700', spacing: 1.5 });
      ny += 20;
    }
    text(g, t.nota, L + dx, ny, 13, { color: 'rgba(244,233,210,0.6)', font: SANS, weight: '600' });
    g.restore();

    // il pulsante per giocare, e in 2 come si entra
    this.gioca.x = L;
    this.gioca.label = this.two ? 'Gioca in 2' : 'Gioca';
    pillola(g, this.gioca, true);
    if (this.two) text(g, 'poi ognuno entra con il suo controller e sceglie rione e cavallo', L + 206, 341, 13, { color: COL.parchment, font: SANS, weight: '600', shadow: true });

    // la fila delle tessere, in basso
    this.tessere.forEach((b, i) => {
      b.x = L + i * PASSO;
      this.tessera(g, b, TESSERE[i], i === this.scelta);
    });

    if (input.pad.connected) {
      text(g, 'Controller collegato · croce o levetta per muoverti · ✕ conferma · ○ indietro', L, y1 - 14, 12, { color: 'rgba(244,233,210,0.7)', font: SANS, weight: '600' });
    } else {
    }
    text(g, 'Gioco amatoriale non ufficiale, fatto dagli amici del Rione Pedicino', sx1 - 24, 72, 10, { align: 'right', color: 'rgba(255,255,255,0.45)', font: SANS });
    if (this.notice) {
      g.save();
      g.globalAlpha = Math.min(1, 7 - this.noticeT);
      g.fillStyle = 'rgba(120,20,20,0.92)';
      g.beginPath();
      g.roundRect(W / 2 - 300, 84, 600, 30, 15);
      g.fill();
      text(g, this.notice, W / 2, 104, 14, { color: '#fff', align: 'center', font: SANS, weight: '600' });
      g.restore();
    }
  }

  /** Una tessera: la foto, il nome sotto; quella scelta è più grande, con la cornice d'oro e un alone. */
  private tessera(g: CanvasRenderingContext2D, b: Button, t: Tessera, sel: boolean): void {
    uiFocus.drawn.push(b);
    const fuoco = input.padActive && uiFocus.focused === b;
    const sopra = !input.touchUI && !input.padActive && hitButton(b, input.mouse.x, input.mouse.y);
    const s = sel ? 1.08 : sopra ? 1.03 : 1;
    const w = b.w * s;
    const h = b.h * s;
    const x = b.x + (b.w - w) / 2;
    const y = b.y + b.h - h;
    g.save();
    g.shadowColor = sel ? 'rgba(226,184,74,0.5)' : 'rgba(0,0,0,0.6)';
    g.shadowBlur = sel ? 24 : 10;
    g.beginPath();
    g.roundRect(x, y, w, h, 10);
    g.fillStyle = '#100f0d';
    g.fill();
    g.shadowColor = 'transparent';
    g.clip();
    const img = immagine(t.id);
    if (img) {
      const k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      g.globalAlpha = sel ? 1 : 0.72;
      g.drawImage(img, x + (w - img.naturalWidth * k) / 2, y + (h - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
      g.globalAlpha = 1;
    }
    g.restore();
    g.save();
    g.beginPath();
    g.roundRect(x, y, w, h, 10);
    g.lineWidth = sel ? 3 : 1;
    g.strokeStyle = sel ? '#f0cc6a' : 'rgba(226,184,74,0.35)';
    g.stroke();
    if (fuoco) {
      g.beginPath();
      g.roundRect(x - 5, y - 5, w + 10, h + 10, 14);
      g.lineWidth = 2;
      g.strokeStyle = '#fff3c4';
      g.stroke();
    }
    g.restore();
    text(g, t.nome, b.x + b.w / 2, b.y + b.h + 22, sel ? 15 : 13, { color: sel ? COL.gold : 'rgba(244,233,210,0.7)', align: 'center', font: SANS, weight: '700', spacing: 1 });
  }

  down(x: number, y: number): void {
    pressButtons(this.visibleButtons(), x, y);
  }

  up(): void {}

}

/** Pulsante a pillola: oro pieno (principale) o vetro scuro con filo d'oro, come nei menu delle console. */
function pillola(g: CanvasRenderingContext2D, b: Button, principale: boolean): void {
  uiFocus.drawn.push(b);
  const fuoco = input.padActive && uiFocus.focused === b;
  const sopra = fuoco || (!input.touchUI && !input.padActive && hitButton(b, input.mouse.x, input.mouse.y));
  g.save();
  g.beginPath();
  g.roundRect(b.x, b.y, b.w, b.h, b.h / 2);
  if (principale) {
    const gr = g.createLinearGradient(0, b.y, 0, b.y + b.h);
    gr.addColorStop(0, sopra ? '#ffe9a3' : '#f3d27a');
    gr.addColorStop(1, sopra ? '#e0b043' : '#c99a2e');
    g.fillStyle = gr;
    g.shadowColor = 'rgba(226,184,74,0.45)';
    g.shadowBlur = sopra ? 22 : 12;
  } else {
    g.fillStyle = sopra ? 'rgba(60,44,24,0.82)' : 'rgba(14,10,6,0.62)';
  }
  g.fill();
  g.shadowColor = 'transparent';
  g.lineWidth = fuoco ? 2.5 : 1;
  g.strokeStyle = principale ? (fuoco ? '#fff3c4' : 'rgba(122,85,18,0.9)') : fuoco ? '#fff3c4' : sopra ? '#f0cc6a' : 'rgba(226,184,74,0.55)';
  g.stroke();
  g.restore();
  text(g, principale ? b.label.toUpperCase() : b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, principale ? 18 : 14, {
    color: principale ? '#21160a' : COL.parchment, align: 'center', baseline: 'middle', font: SANS, weight: principale ? '800' : '600', spacing: principale ? 2 : 0.5,
  });
}

/** Testo su più righe (a capo sulle parole), largo al massimo w. */
function righe(g: CanvasRenderingContext2D, s: string, x: number, y: number, w: number, size: number, color: string): void {
  g.save();
  g.font = `500 ${size * 1.08}px ${SANS}`;
  const parole = s.split(' ');
  let riga = '';
  let n = 0;
  for (const p of parole) {
    const prova = riga ? `${riga} ${p}` : p;
    if (g.measureText(prova).width > w && riga) {
      text(g, riga, x, y + n * 24, size, { color, font: SANS, weight: '500', shadow: true });
      riga = p;
      n++;
    } else riga = prova;
  }
  if (riga) text(g, riga, x, y + n * 24, size, { color, font: SANS, weight: '500', shadow: true });
  g.restore();
}
