// Menu principale: modalità (Palio completo o allenamento su una sola prova) e impostazioni.
// Rione, cavallo e (in 2) il controller di ognuno si scelgono subito dopo, nella schermata dei giocatori.
import type * as THREE from 'three';
import type { Game, Scene } from '../game';
import { input } from '../input';
import { RIONI, RIONE_IDS } from '../rioni';
import type { RioneId } from '../rules';
import { loadAlbo, newTournament } from '../tournament';
import { COL, H, SANS, W, drawButton, drawShield, ornament, pressButtons, text, type Button } from '../ui';
import { DuelScene } from './duel';
import { DuoPracticeScene } from './duo';
import { FinalScene } from './final';
import { ProvaScene } from './prova';
import { RunScene } from './run';
import { QUALITIES, takeNotice } from '../three/graphics';
import { DIFF, DIFFICULTIES, getDifficulty, setDifficulty } from '../difficulty';
import { STABLE } from '../horses';
import { PadTestScene } from './padtest';
import { PlayersScene, type StartFn } from './players';
import { acquireRider, pooledRiders, releaseRider } from '../three/rider';
import { acquirePerson, releasePerson, type Role } from '../three/people';

export class TitleScene implements Scene {
  /** Il rione dell'ultima partita (si propone per primo nella schermata dei giocatori). */
  private readonly selected: RioneId;
  private t = 0;
  private readonly buttons: Button[];
  private readonly albo = loadAlbo();
  private notice = takeNotice();
  private noticeT = 0;

  constructor(private readonly game: Game, selected: RioneId = 'pedicino') {
    this.selected = selected;
    // sul telefono si gioca da soli
    if (input.touchUI) game.player2 = null;
    game.inPalio = false;
    game.controls = [null, null];
    game.world.setMode('menu');
    const bw = 176;
    const bx = (i: number) => W / 2 - (3 * bw + 2 * 16) / 2 + i * (bw + 16);
    this.buttons = [
      // il Palio completo: quattro prove di qualificazione e Scontro Diretto, tutto di seguito
      { x: W / 2 - 160, y: 404, w: 320, h: 50, label: 'Palio completo', primary: true, onClick: () => this.choose('Palio completo', (a, b) => this.startPalio(a, b)) },
      // allenamento su una sola prova
      { x: bx(0), y: 484, w: bw, h: 36, label: 'Anelli', onClick: () => this.choose(this.practiceLabel('Anelli'), (a, b) => this.practiceRun('anelli', a, b)) },
      { x: bx(1), y: 484, w: bw, h: 36, label: 'Saracino', onClick: () => this.choose(this.practiceLabel('Saracino'), (a, b) => this.practiceRun('saracino', a, b)) },
      { x: bx(2), y: 484, w: bw, h: 36, label: 'Scontro Diretto', onClick: () => this.choose(this.practiceLabel('Scontro Diretto'), (a, b) => this.practiceFinal(a, b)) },
      {
        x: W - 186, y: 14, w: 172, h: 30, label: this.qualityLabel(),
        onClick: () => {
          const next = QUALITIES[(QUALITIES.indexOf(this.game.quality) + 1) % QUALITIES.length];
          this.game.setQuality(next);
          this.buttons[4].label = this.qualityLabel();
        },
      },
      {
        x: W - 186, y: 50, w: 172, h: 30, label: this.diffLabel(),
        onClick: () => {
          setDifficulty(DIFFICULTIES[(DIFFICULTIES.indexOf(getDifficulty()) + 1) % DIFFICULTIES.length]);
          this.buttons[5].label = this.diffLabel();
        },
      },
      {
        x: W - 186, y: 86, w: 172, h: 30, label: this.todLabel(),
        onClick: () => {
          this.game.setTimeOfDay(this.game.timeOfDay === 'giorno' ? 'sera' : 'giorno');
          this.buttons[6].label = this.todLabel();
        },
      },
      {
        x: W - 186, y: 122, w: 172, h: 30, label: this.playersLabel(),
        onClick: () => {
          this.game.player2 = this.game.player2 ? null : RIONE_IDS.find((r) => r !== this.selected)!;
          this.buttons[7].label = this.playersLabel();
        },
      },
      // pagina di prova dei controller (solo sul computer)
      {
        x: W - 186, y: 158, w: 172, h: 30, label: 'Prova controller',
        onClick: () => this.game.go(new PadTestScene(this.game, () => this.game.go(new TitleScene(this.game, this.selected)))),
      },
    ];
  }

  private get two(): boolean {
    return !!this.game.player2;
  }

  private practiceLabel(prova: string): string {
    return `${this.two ? 'Allenamento in 2' : 'Allenamento'} · ${prova}`;
  }

  /** I pulsanti attivi adesso (si disegnano e si premono questi). */
  private visibleButtons(): Button[] {
    // sul telefono niente gioco in 2 e niente prova dei controller
    return input.touchUI ? this.buttons.slice(0, 7) : this.buttons;
  }

  /** Dopo la modalità: la schermata dove ognuno sceglie rione e cavallo (e, in 2, il suo controller). */
  private choose(label: string, run: StartFn): void {
    this.game.sfx.beep(true);
    const back = () => this.game.go(new TitleScene(this.game, this.selected));
    this.game.go(new PlayersScene(this.game, label, this.two, this.selected, this.game.player2, run, back));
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

  private prepT = 0;
  private prepDone = false;

  /**
   * Nel menu, un pezzo per volta, si preparano i cavalieri dei tre rioni e le persone in campo:
   * così le corse partono subito, senza scatti.
   */
  private prepare(dt: number): void {
    if (this.prepDone) return;
    this.prepT += dt;
    if (this.prepT < 1.2) return;
    this.prepT = 1;
    for (const id of RIONE_IDS) {
      if (pooledRiders(id) < 1) {
        const r = acquireRider(RIONI[id]);
        this.compile(r.root);
        releaseRider(r);
        return;
      }
    }
    const people: [Role, RioneId | null][] = [['giudice', null], ...RIONE_IDS.flatMap((id) => [['maestro', id], ['collaboratore', id]] as [Role, RioneId][])];
    for (const [role, id] of people) {
      if (!this.prepared.has(`${role}-${id}`)) {
        this.prepared.add(`${role}-${id}`);
        const p = acquirePerson(role, id);
        this.compile(p.root);
        releasePerson(p);
        return;
      }
    }
    this.prepDone = true;
  }

  private readonly prepared = new Set<string>();

  /** La scheda video prepara subito i materiali (con le luci della scena): niente attesa all'inizio della corsa. */
  private compile(o: THREE.Object3D): void {
    try {
      this.game.renderer.compile(o, this.game.world.camera, this.game.world.scene);
    } catch {
      /* non indispensabile */
    }
  }

  update(dt: number): void {
    this.t += dt;
    this.prepare(dt);
    if (this.notice) {
      this.noticeT += dt;
      if (this.noticeT > 7) this.notice = null;
    }
    this.game.world.orbit(performance.now() / 1000);
  }

  private cardX(i: number): number {
    return W / 2 + (i - 1) * 196;
  }

  draw(g: CanvasRenderingContext2D): void {
    // il campo 3D resta visibile: si scurisce solo dietro le scritte
    const top = g.createLinearGradient(0, 0, 0, H);
    top.addColorStop(0, 'rgba(8,5,3,0.78)');
    top.addColorStop(0.28, 'rgba(8,5,3,0.25)');
    top.addColorStop(0.62, 'rgba(8,5,3,0.35)');
    top.addColorStop(1, 'rgba(8,5,3,0.9)');
    g.fillStyle = top;
    g.fillRect(0, 0, W, H);

    // titolo
    text(g, 'PALIO DI VALFABBRICA', W / 2, 62, 40, { color: COL.gold, align: 'center', weight: '700', shadow: true, spacing: 2 });
    ornament(g, W / 2, 80, 420);
    text(g, 'GIOSTRA D’ITALIA · LA SFIDA DEI TRE RIONI', W / 2, 104, 13, { color: COL.parchment, align: 'center', font: SANS, weight: '600', spacing: 4, shadow: true });

    // i tre rioni come drappi (si scelgono dopo, insieme al cavallo)
    RIONE_IDS.forEach((id, i) => this.drawCard(g, id, this.cardX(i)));
    const vis = this.visibleButtons();
    for (const b of vis) drawButton(g, b);
    if (this.two) {
      text(g, 'GIOCO IN 2', 20, 172, 15, { color: COL.gold, font: SANS, weight: '800', spacing: 2, shadow: true });
      ['Scegli cosa giocare:', 'poi ognuno entra con il', 'suo controller e sceglie', 'rione e cavallo'].forEach((tp, i) =>
        text(g, tp, 20, 196 + i * 18, 12, { color: COL.parchment, font: SANS, shadow: true }),
      );
    }
    if (input.pad.connected) {
      text(g, '🎮 Controller collegato · croce o levetta per muoverti · ✕ conferma · ○ indietro', 16, 30, 12, { color: COL.parchment, font: SANS, weight: '600', shadow: true });
    }
    if (this.notice) {
      g.save();
      g.globalAlpha = Math.min(1, 7 - this.noticeT);
      g.fillStyle = 'rgba(120,20,20,0.9)';
      g.beginPath();
      g.roundRect(W / 2 - 300, 118, 600, 30, 8);
      g.fill();
      text(g, this.notice, W / 2, 138, 14, { color: '#fff', align: 'center', font: SANS, weight: '600' });
      g.restore();
    }
    {
      text(g, 'ANELLI · SARACINO · ANELLI · SARACINO, POI I PRIMI DUE ALLO SCONTRO DIRETTO', W / 2, 470, 11, { color: COL.dim, align: 'center', font: SANS, weight: '600', spacing: 1.5 });
      text(g, 'ALLENAMENTO', 60, 506, 13, { color: COL.goldDark, font: SANS, weight: '700', spacing: 2, align: 'left' });
    }
    text(g, 'Gioco amatoriale non ufficiale, fatto dagli amici del Rione Pedicino', W / 2, 534, 10, { align: 'center', color: 'rgba(255,255,255,0.45)', font: SANS });
  }

  /** Drappo del rione: stoffa nei colori del rione, stemma, nome, cavallo. Quello scelto è più grande e illuminato. */
  private drawCard(g: CanvasRenderingContext2D, id: RioneId, cx: number): void {
    const r = RIONI[id];
    const sel = id === this.selected;
    const w = sel ? 176 : 160;
    const h = sel ? 262 : 240;
    const x = cx - w / 2;
    const y = (sel ? 124 : 134) + (sel ? Math.sin(this.t * 2) * 2 : 0);
    g.save();
    // forma del drappo: rettangolo con la punta in basso
    const path = () => {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + w, y);
      g.lineTo(x + w, y + h - 26);
      g.lineTo(cx, y + h);
      g.lineTo(x, y + h - 26);
      g.closePath();
    };
    g.shadowColor = sel ? 'rgba(226,184,74,0.55)' : 'rgba(0,0,0,0.6)';
    g.shadowBlur = sel ? 26 : 14;
    g.shadowOffsetY = sel ? 0 : 6;
    path();
    const gr = g.createLinearGradient(x, y, x, y + h);
    gr.addColorStop(0, r.primary);
    gr.addColorStop(1, shade(r.primary, -0.55));
    g.fillStyle = gr;
    g.fill();
    g.shadowColor = 'transparent';
    g.save();
    g.clip();
    // pieghe della stoffa
    for (let k = 0; k < 5; k++) {
      const fx = x + (w / 5) * (k + 0.5);
      const fg = g.createLinearGradient(fx - 18, 0, fx + 18, 0);
      fg.addColorStop(0, 'rgba(0,0,0,0)');
      fg.addColorStop(0.5, 'rgba(255,255,255,0.08)');
      fg.addColorStop(1, 'rgba(0,0,0,0.12)');
      g.fillStyle = fg;
      g.fillRect(fx - 18, y, 36, h);
    }
    // fascia scura in basso per leggere le scritte
    const fade = g.createLinearGradient(0, y + h * 0.45, 0, y + h);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(1, 'rgba(0,0,0,0.75)');
    g.fillStyle = fade;
    g.fillRect(x, y, w, h);
    g.restore();
    // bordo nel colore secondario e filo d'oro
    path();
    g.lineWidth = 4;
    g.strokeStyle = r.secondary;
    g.stroke();
    path();
    g.lineWidth = sel ? 2 : 1;
    g.strokeStyle = sel ? '#ffe39a' : 'rgba(226,184,74,0.8)';
    g.stroke();
    // asta in cima
    g.fillStyle = '#c9a24a';
    g.fillRect(x - 8, y - 6, w + 16, 6);
    g.beginPath();
    g.arc(x - 10, y - 3, 5, 0, Math.PI * 2);
    g.arc(x + w + 10, y - 3, 5, 0, Math.PI * 2);
    g.fill();
    // stemma, nome, cavallo
    drawShield(g, cx, y + 70, sel ? 86 : 76, r);
    text(g, r.name.toUpperCase(), cx, y + 146, sel ? 22 : 20, { color: '#ffffff', align: 'center', weight: '700', shadow: true });
    text(g, r.zone.toUpperCase(), cx, y + 165, 10, { color: 'rgba(255,255,255,0.7)', align: 'center', font: SANS, weight: '600', spacing: 2 });
    const [h1, h2] = STABLE[id];
    text(g, 'CAVALLI', cx, y + 190, 11, { color: COL.gold, align: 'center', font: SANS, weight: '700', spacing: 2, shadow: true });
    text(g, `${h1.name} · ${h2.name}`, cx, y + 207, 13, { color: 'rgba(255,255,255,0.88)', align: 'center', font: SANS, weight: '600', maxWidth: w - 20 });
    if (this.albo[id]) text(g, `${this.albo[id]} PALII VINTI`, cx, y + 226, 10, { color: COL.goldDark, align: 'center', font: SANS, weight: '700', spacing: 1.5 });
    g.restore();
  }

  down(x: number, y: number): void {
    pressButtons(this.visibleButtons(), x, y);
  }

  up(): void {}

}

/** Schiarisce (k > 0) o scurisce (k < 0) un colore esadecimale. */
function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k);
  const r = f((n >> 16) & 255);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return `rgb(${r},${g},${b})`;
}
