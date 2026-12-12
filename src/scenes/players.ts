// Schermata "Giocatori": ognuno sceglie il suo rione e poi uno dei due cavalli del rione.
// Nel gioco in 2 ognuno entra premendo il SUO tasto (✕ sul proprio controller, Spazio o Invio sulla tastiera)
// e da lì in poi comanda solo il suo riquadro; quel comando resta suo per tutta la partita (anche nello Scontro).
import type { Game, Scene } from '../game';
import { livePads, masterPad, padLabel, type PadButton } from '../gamepad';
import { STABLE, chooseHorse, horseBars, horseIndex, type HorseStats } from '../horses';
import { input, sameSource, type ControlSource } from '../input';
import { RIONI, RIONE_IDS } from '../rioni';
import type { RioneId } from '../rules';
import { COL, H, SANS, W, drawButton, drawShield, hitButton, ornament, pressButtons, text, type Button } from '../ui';

type Step = 'join' | 'rione' | 'cavallo' | 'pronto';

interface Seat {
  step: Step;
  /** Comando del giocatore (null = gioco da soli: vale qualsiasi comando). */
  src: ControlSource | null;
  rione: RioneId;
  horse: number;
  /** Avviso nel proprio riquadro (es. rione già preso). */
  warn: string;
  warnT: number;
}

/** Cosa si gioca dopo la scelta (lo decide il menu). */
export type StartFn = (p1: RioneId, p2: RioneId | null) => void;

const P_COL = ['#e2b84a', '#7fd0ff'];
const KEYSETS = {
  wasd: { left: 'KeyA', right: 'KeyD', ok: 'Space', back: 'KeyS' },
  arrows: { left: 'ArrowLeft', right: 'ArrowRight', ok: 'Enter', back: 'ArrowDown' },
} as const;

export class PlayersScene implements Scene {
  private readonly seats: Seat[];
  private t = 0;
  private readyT = -1;
  private readonly prevKeys = new Set<string>();
  private readonly backBtn: Button;
  private readonly autoBtn: Button;
  /** Zone cliccabili del fotogramma (frecce, cavalli, conferma) per mouse e tocco. */
  private hits: { x: number; y: number; w: number; h: number; seat: number; act: () => void }[] = [];

  constructor(
    private readonly game: Game,
    private readonly title: string,
    two: boolean,
    first: RioneId,
    second: RioneId | null,
    private readonly onStart: StartFn,
    private readonly onBack: () => void,
  ) {
    game.world.setMode('menu');
    const r2 = second && second !== first ? second : RIONE_IDS.find((r) => r !== first)!;
    const seat = (rione: RioneId, step: Step): Seat => ({ step, src: null, rione, horse: horseIndex(rione), warn: '', warnT: 0 });
    this.seats = two ? [seat(first, 'join'), seat(r2, 'join')] : [seat(first, 'rione')];
    for (const k of input.keys) this.prevKeys.add(k); // un tasto già premuto entrando non vale
    this.backBtn = { x: 20, y: H - 50, w: 170, h: 36, label: '◀ Menu', onClick: () => this.onBack() };
    this.autoBtn = { x: W / 2 - 130, y: H - 50, w: 260, h: 36, label: 'Assegna in automatico', onClick: () => this.autoJoin() };
  }

  private get two(): boolean {
    return this.seats.length === 2;
  }

  // ------------------------------------------------------------------ comandi

  /** Il giocatore che usa questo comando (−1 = nessuno). */
  private seatOf(src: ControlSource): number {
    return this.seats.findIndex((s) => s.src !== null && sameSource(s.src, src));
  }

  /** Un comando qualsiasi (da soli) o quello di un giocatore: cosa fa. */
  private act(src: ControlSource, a: 'left' | 'right' | 'ok' | 'back'): void {
    if (!this.two) {
      this.actOn(0, a);
      return;
    }
    const i = this.seatOf(src);
    if (i >= 0) {
      this.actOn(i, a);
      return;
    }
    // comando di nessuno: OK fa entrare il primo posto libero, Indietro con nessuno dentro torna al menu
    if (a === 'ok') this.join(src);
    else if (a === 'back' && this.seats.every((s) => s.step === 'join')) this.onBack();
  }

  private join(src: ControlSource): void {
    const free = this.seats.find((s) => s.step === 'join');
    if (!free) return;
    free.src = typeof src === 'number' ? masterPad(src) : src;
    free.step = 'rione';
    // se il suo rione è già preso dall'altro, si sposta sul primo libero
    this.ensureFree(this.seats.indexOf(free));
    this.game.sfx.beep(true);
  }

  private autoJoin(): void {
    const live = livePads().filter((n) => this.seatOf(n) < 0);
    const pool: ControlSource[] = live.length >= 2 ? live : live.length === 1 ? ['wasd', live[0]] : ['wasd', 'arrows'];
    for (const src of pool) if (this.seatOf(src) < 0) this.join(src);
  }

  private actOn(i: number, a: 'left' | 'right' | 'ok' | 'back'): void {
    const s = this.seats[i];
    if (this.readyT >= 0 && a !== 'back') return;
    if (s.step === 'rione') {
      if (a === 'left' || a === 'right') this.cycleRione(i, a === 'right' ? 1 : -1);
      else if (a === 'ok') this.confirmRione(i);
      else if (a === 'back') {
        if (!this.two) this.onBack();
        else {
          s.step = 'join';
          s.src = null;
          this.game.sfx.beep(false);
        }
      }
    } else if (s.step === 'cavallo') {
      if (a === 'left' || a === 'right') {
        s.horse = 1 - s.horse;
        this.game.sfx.beep(false);
      } else if (a === 'ok') {
        s.step = 'pronto';
        this.game.sfx.beep(true);
        if (this.seats.every((x) => x.step === 'pronto')) this.readyT = 0;
      } else if (a === 'back') {
        s.step = 'rione';
        this.game.sfx.beep(false);
      }
    } else if (s.step === 'pronto' && a === 'back') {
      s.step = 'cavallo';
      this.readyT = -1;
      this.game.sfx.beep(false);
    }
  }

  /** Rione già confermato dall'altro giocatore? */
  private takenByOther(i: number, id: RioneId): boolean {
    return this.seats.some((o, j) => j !== i && o.rione === id && (o.step === 'cavallo' || o.step === 'pronto'));
  }

  private cycleRione(i: number, dir: number): void {
    const s = this.seats[i];
    let k = RIONE_IDS.indexOf(s.rione);
    for (let n = 0; n < RIONE_IDS.length; n++) {
      k = (k + dir + RIONE_IDS.length) % RIONE_IDS.length;
      if (!this.takenByOther(i, RIONE_IDS[k])) break;
    }
    this.setRione(i, RIONE_IDS[k]);
    this.game.sfx.beep(false);
  }

  private setRione(i: number, id: RioneId): void {
    const s = this.seats[i];
    if (s.rione === id) return;
    s.rione = id;
    s.horse = horseIndex(id);
  }

  private ensureFree(i: number): void {
    if (this.takenByOther(i, this.seats[i].rione)) this.cycleRione(i, 1);
  }

  private confirmRione(i: number): void {
    const s = this.seats[i];
    if (this.takenByOther(i, s.rione)) {
      s.warn = `${RIONI[s.rione].name} è già dell'altro giocatore`;
      s.warnT = 0;
      this.game.sfx.miss();
      return;
    }
    s.step = 'cavallo';
    this.game.sfx.beep(true);
    // l'altro stava guardando lo stesso rione: passa al primo libero
    this.seats.forEach((o, j) => {
      if (j !== i && o.step === 'rione' && o.rione === s.rione) this.cycleRione(j, 1);
    });
  }

  private start(): void {
    this.seats.forEach((s) => chooseHorse(s.rione, s.horse));
    this.game.controls = this.two ? [this.seats[0].src, this.seats[1].src] : [null, null];
    this.game.player2 = this.two ? this.seats[1].rione : null;
    this.onStart(this.seats[0].rione, this.two ? this.seats[1].rione : null);
  }

  padPress(k: PadButton, pad: number): boolean {
    const a = k === 'left' ? 'left' : k === 'right' ? 'right' : k === 'cross' ? 'ok' : k === 'circle' ? 'back' : null;
    if (a) this.act(pad, a);
    return true; // qui i tasti del controller li gestisce la schermata
  }

  padNav(): boolean {
    return true;
  }

  /** Tastiera: ogni metà (W A S D · Spazio, frecce · Invio) è un comando a sé; da soli valgono tutte. */
  private pollKeys(): void {
    const edge = (c: string) => input.keys.has(c) && !this.prevKeys.has(c);
    for (const [name, ks] of Object.entries(KEYSETS) as ['wasd' | 'arrows', (typeof KEYSETS)['wasd' | 'arrows']][]) {
      for (const a of ['left', 'right', 'ok', 'back'] as const) if (edge(ks[a])) this.act(name, a);
    }
    if (edge('Escape')) {
      if (this.two && this.seats.some((s) => s.step !== 'join')) {
        const s = [...this.seats].reverse().find((x) => x.step !== 'join')!;
        this.actOn(this.seats.indexOf(s), 'back');
      } else this.onBack();
    }
    this.prevKeys.clear();
    for (const k of input.keys) this.prevKeys.add(k);
  }

  update(dt: number): void {
    this.t += dt;
    this.game.world.orbit(performance.now() / 1000);
    this.pollKeys();
    for (const s of this.seats) if (s.warn && (s.warnT += dt) > 2.5) s.warn = '';
    if (this.readyT >= 0) {
      this.readyT += dt;
      if (this.readyT > (this.two ? 1.1 : 0.45)) {
        this.readyT = -99;
        this.start();
      }
    }
  }

  down(x: number, y: number): void {
    if (x < 0) return; // Spazio e Invio li legge pollKeys (servono a capire quale metà della tastiera)
    for (const h of this.hits) {
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) {
        h.act();
        return;
      }
    }
    const btns = [this.backBtn];
    if (this.two && this.seats.some((s) => s.step === 'join')) btns.push(this.autoBtn);
    pressButtons(btns, x, y);
  }

  up(): void {}

  // ------------------------------------------------------------------ disegno

  draw(g: CanvasRenderingContext2D): void {
    g.fillStyle = 'rgba(8,5,3,0.72)';
    g.fillRect(0, 0, W, H);
    text(g, this.title.toUpperCase(), W / 2, 40, 26, { color: COL.gold, align: 'center', weight: '700', spacing: 2, shadow: true });
    ornament(g, W / 2, 54, 380);
    text(g, this.two ? 'OGNUNO SCEGLIE CON IL SUO CONTROLLER (O LA SUA METÀ DI TASTIERA) IL RIONE E IL CAVALLO' : 'SCEGLI IL RIONE, POI IL CAVALLO', W / 2, 74, 12, { color: COL.parchment, align: 'center', font: SANS, weight: '600', spacing: 2 });
    this.hits = [];
    const pw = this.two ? W / 2 - 40 : 470;
    this.seats.forEach((s, i) => {
      const x = this.two ? (i === 0 ? 28 : W / 2 + 12) : W / 2 - pw / 2;
      this.drawSeat(g, s, i, x, 88, pw, 384);
    });
    drawButton(g, this.backBtn);
    if (this.two && this.seats.some((s) => s.step === 'join')) drawButton(g, this.autoBtn);
    if (this.readyT >= 0) {
      g.fillStyle = 'rgba(8,5,3,0.55)';
      g.fillRect(0, 0, W, H);
      text(g, 'IN SELLA!', W / 2, H / 2 + 10, 54, { color: COL.gold, align: 'center', weight: '700', spacing: 4, shadow: true });
    }
  }

  private srcName(s: Seat): string {
    if (s.src === null) return this.two ? '' : 'Controller, tastiera o mouse';
    if (typeof s.src === 'number') return padLabel(s.src);
    return s.src === 'wasd' ? 'Tastiera W A S D' : 'Tastiera frecce';
  }

  /** Suggerimento dei tasti per quel giocatore. */
  private keysHint(s: Seat): string {
    const src = s.src;
    const [lr, ok, back] =
      typeof src === 'number' ? ['◀ ▶', '✕', '○'] : src === 'wasd' ? ['A D', 'SPAZIO', 'S'] : src === 'arrows' ? ['◀ ▶', 'INVIO', '▼'] : input.padActive ? ['◀ ▶', '✕', '○'] : ['◀ ▶ o A D', 'INVIO', 'ESC'];
    if (s.step === 'rione') return `${lr} cambia rione · ${ok} conferma · ${back} indietro`;
    if (s.step === 'cavallo') return `${lr} cambia cavallo · ${ok} conferma · ${back} indietro`;
    if (s.step === 'pronto') return `${back} per cambiare`;
    return '';
  }

  private drawSeat(g: CanvasRenderingContext2D, s: Seat, i: number, x: number, y: number, w: number, h: number): void {
    const col = P_COL[i];
    g.save();
    g.fillStyle = 'rgba(20,14,9,0.88)';
    g.beginPath();
    g.roundRect(x, y, w, h, 12);
    g.fill();
    g.strokeStyle = s.step === 'pronto' ? COL.good : col;
    g.globalAlpha = s.step === 'join' ? 0.5 + 0.3 * Math.sin(this.t * 4) : 1;
    g.lineWidth = 2;
    g.stroke();
    g.restore();
    // intestazione: giocatore e comando
    g.fillStyle = col;
    g.beginPath();
    g.roundRect(x + 14, y + 12, 104, 22, 11);
    g.fill();
    text(g, this.two ? `GIOCATORE ${i + 1}` : 'GIOCATORE', x + 66, y + 24, 11, { color: '#1c1208', align: 'center', baseline: 'middle', font: SANS, weight: '800', spacing: 1 });
    text(g, this.srcName(s), x + w - 14, y + 28, 13, { align: 'right', color: COL.parchment, font: SANS, weight: '600' });

    if (s.step === 'join') {
      const first = this.seats.findIndex((q) => q.step === 'join') === i;
      text(g, first ? 'Premi il tuo tasto per entrare' : 'Aspetta il tuo turno…', x + w / 2, y + 150, 22, { align: 'center', weight: 'bold', color: first ? COL.ink : COL.dim });
      if (first) {
        ['✕ sul tuo controller', 'oppure SPAZIO (tastiera W A S D)', 'oppure INVIO (tastiera con le frecce)'].forEach((l, k) =>
          text(g, l, x + w / 2, y + 190 + k * 24, 15, { align: 'center', font: SANS, color: k ? COL.goldDark : COL.gold, weight: '700' }),
        );
        text(g, 'Il primo che preme è il Giocatore 1, il secondo il Giocatore 2', x + w / 2, y + 290, 12, { align: 'center', font: SANS, color: COL.dim });
      }
      return;
    }

    // --- rione: ◀ stemma e nome ▶
    const ry = y + 48;
    const activeR = s.step === 'rione';
    const r = RIONI[s.rione];
    g.fillStyle = activeR ? 'rgba(226,184,74,0.12)' : 'rgba(255,255,255,0.03)';
    g.beginPath();
    g.roundRect(x + 12, ry, w - 24, 112, 10);
    g.fill();
    text(g, 'RIONE', x + 26, ry + 18, 11, { color: COL.goldDark, font: SANS, weight: '800', spacing: 2 });
    drawShield(g, x + w / 2 - 90, ry + 60, 62, r);
    text(g, r.name, x + w / 2 - 44, ry + 58, 28, { weight: 'bold', color: '#fff' });
    text(g, r.zone, x + w / 2 - 44, ry + 80, 12, { font: SANS, color: COL.dim });
    if (activeR) {
      this.arrow(g, x + 22, ry + 40, -1, i, () => this.actOn(i, 'left'));
      this.arrow(g, x + w - 62, ry + 40, 1, i, () => this.actOn(i, 'right'));
      this.hits.push({ x: x + 70, y: ry + 20, w: w - 140, h: 80, seat: i, act: () => this.actOn(i, 'ok') });
      if (this.takenByOther(i, s.rione)) text(g, "già dell'altro giocatore", x + w / 2, ry + 104, 12, { align: 'center', color: COL.bad, font: SANS, weight: '700' });
    } else {
      text(g, '✓', x + w - 34, ry + 64, 26, { color: COL.good, align: 'center', weight: 'bold' });
      this.hits.push({
        x: x + 12, y: ry, w: w - 24, h: 112, seat: i,
        act: () => {
          s.step = 'rione';
          this.readyT = -1;
        },
      });
    }

    // --- cavallo: i due cavalli del rione
    const cy = ry + 124;
    text(g, 'CAVALLO', x + 26, cy + 14, 11, { color: COL.goldDark, font: SANS, weight: '800', spacing: 2 });
    const cw = (w - 36) / 2;
    STABLE[s.rione].forEach((hs, k) => {
      const hx = x + 12 + k * (cw + 12);
      const sel = k === s.horse;
      this.drawHorseCard(g, hs, hx, cy + 22, cw, 150, sel, s.step === 'cavallo', s.step === 'pronto' && sel);
      if (s.step === 'cavallo') {
        this.hits.push({ x: hx, y: cy + 22, w: cw, h: 150, seat: i, act: () => (sel ? this.actOn(i, 'ok') : ((s.horse = k), this.game.sfx.beep(false))) });
      }
    });

    // --- in fondo: suggerimento, avviso o "PRONTO"
    const fy = y + h - 16;
    if (s.step === 'pronto') {
      text(g, this.two && this.seats.some((q) => q.step !== 'pronto') ? "PRONTO! Aspetta l'altro giocatore" : 'PRONTO!', x + w / 2, fy - 4, 18, { align: 'center', color: COL.good, font: SANS, weight: '800', spacing: 2 });
    } else if (s.warn) {
      text(g, s.warn, x + w / 2, fy - 4, 14, { align: 'center', color: COL.bad, font: SANS, weight: '700' });
    } else {
      text(g, this.keysHint(s), x + w / 2, fy - 4, 13, { align: 'center', color: COL.parchment, font: SANS, weight: '600' });
    }
    // sul telefono e col mouse: tocca per confermare
    if (!this.two && input.touchUI && s.step !== 'pronto') {
      text(g, s.step === 'rione' ? 'Tocca lo stemma per confermare' : 'Tocca due volte il cavallo per sceglierlo', x + w / 2, fy - 24, 11, { align: 'center', color: COL.dim, font: SANS });
    }
  }

  /** Freccia ◀ ▶ cliccabile. */
  private arrow(g: CanvasRenderingContext2D, x: number, y: number, dir: number, seat: number, act: () => void): void {
    const b: Button = { x, y, w: 40, h: 40, label: dir < 0 ? '◀' : '▶', onClick: act };
    const hover = !input.touchUI && hitButton(b, input.mouse.x, input.mouse.y);
    g.fillStyle = hover ? 'rgba(226,184,74,0.35)' : 'rgba(255,255,255,0.08)';
    g.beginPath();
    g.roundRect(x, y, 40, 40, 8);
    g.fill();
    text(g, b.label, x + 20, y + 21, 20, { color: COL.gold, align: 'center', baseline: 'middle', font: SANS, weight: '700' });
    this.hits.push({ x, y, w: 40, h: 40, seat, act });
  }

  private drawHorseCard(g: CanvasRenderingContext2D, h: HorseStats, x: number, y: number, w: number, hh: number, sel: boolean, choosing: boolean, done: boolean): void {
    g.save();
    g.fillStyle = sel ? 'rgba(226,184,74,0.16)' : 'rgba(255,255,255,0.04)';
    g.beginPath();
    g.roundRect(x, y, w, hh, 10);
    g.fill();
    if (sel) {
      g.strokeStyle = done ? COL.good : COL.gold;
      g.lineWidth = choosing ? 2 + Math.sin(this.t * 6) : 2;
      g.stroke();
    }
    g.restore();
    // mantello: tondo del colore del cavallo
    const [r, gg, b] = h.tint;
    const base = [123, 74, 37];
    const c = `rgb(${Math.min(255, base[0] * r * 1.25)},${Math.min(255, base[1] * gg * 1.25)},${Math.min(255, base[2] * b * 1.25)})`;
    g.fillStyle = c;
    g.beginPath();
    g.arc(x + 24, y + 24, 12, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.4)';
    g.lineWidth = 1;
    g.stroke();
    text(g, h.name, x + 44, y + 29, 19, { weight: 'bold', color: sel ? '#fff' : COL.ink, maxWidth: w - 52 });
    const calm = h.temperament === 'calmo';
    g.fillStyle = calm ? 'rgba(111,220,132,0.22)' : 'rgba(255,140,90,0.25)';
    g.beginPath();
    g.roundRect(x + 12, y + 44, 74, 18, 9);
    g.fill();
    text(g, calm ? 'CALMO' : 'INQUIETO', x + 49, y + 54, 10.5, { align: 'center', baseline: 'middle', color: calm ? COL.good : '#ffb38a', font: SANS, weight: '800', spacing: 1 });
    text(g, calm ? 'sgabbia forte, mira ferma' : 'allunga forte, parte piano', x + 92, y + 57, 11, { color: COL.dim, font: SANS, maxWidth: w - 98 });
    horseBars(h).forEach(([label, v], k) => {
      const yy = y + 74 + k * 17;
      text(g, label, x + 12, yy + 9, 12, { color: '#fff', font: SANS });
      g.fillStyle = 'rgba(255,255,255,0.15)';
      g.fillRect(x + 68, yy + 1, w - 82, 9);
      g.fillStyle = COL.gold;
      g.fillRect(x + 68, yy + 1, (w - 82) * (v / 5), 9);
    });
  }
}
