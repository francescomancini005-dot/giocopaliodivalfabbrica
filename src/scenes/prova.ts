// Ordine di giostra di una prova: i rivali corrono (simulati), poi tocca a te.
import { simulateAnelli, simulateSaracino } from '../ai';
import { describeConditions } from '../conditions';
import type { Game, Scene } from '../game';
import { horseOf } from '../horses';
import { RIONI } from '../rioni';
import { RING_SPECS, scoreRun, type RunResult } from '../rules';
import { PROVE, isHuman, playerTag, type Tournament } from '../tournament';
import { COL, H, SANS, W, drawButton, drawShield, parchment, pressButtons, text, type Button } from '../ui';
import { RunScene } from './run';
import { StandingsScene } from './standings';

export function describeRun(r: RunResult): string {
  const s = scoreRun(r);
  if (s.dq) return 'Squalificato';
  const what =
    r.kind === 'anelli'
      ? r.rings.map((h, i) => (h ? String(RING_SPECS[i].points) : '✕')).join(' · ')
      : r.points
        ? `Saracino ${r.points}`
        : 'Disco mancato';
  return `${what}   ·   ${s.time.toFixed(1)} s${r.flags ? `   ·   ${r.flags} band.` : ''}`;
}

export class ProvaScene implements Scene {
  private buttons: Button[] = [];
  private flash = -1;
  private flashT = 0;

  constructor(private readonly game: Game) {
    game.world.setMode('menu');
    this.refresh();
  }

  private get t(): Tournament {
    return this.game.tournament!;
  }

  private refresh(): void {
    const t = this.t;
    const kind = PROVE[t.prova].kind;
    const bx = W / 2 - 150;
    if (t.turn >= t.order.length) {
      this.buttons = [{ x: bx, y: 440, w: 300, h: 54, label: 'Vedi la classifica', primary: true, onClick: () => this.game.go(new StandingsScene(this.game)) }];
      return;
    }
    const id = t.order[t.turn];
    if (isHuman(t, id)) {
      const two = t.players.length > 1;
      this.buttons = [{
        x: bx - (two ? 60 : 0), y: 440, w: two ? 420 : 300, h: 54, primary: true,
        label: two ? `Giocatore ${t.players.indexOf(id) + 1} · ${RIONI[id].name}: in sella!` : 'Tocca a te! In sella',
        onClick: () => this.game.go(new RunScene(this.game, kind, id, PROVE[t.prova].label, (r) => {
          t.results[id][t.prova] = r;
          t.turn++;
          this.refresh();
          this.game.go(this);
        })),
      }];
    } else {
      this.buttons = [{
        x: bx, y: 440, w: 300, h: 54, label: `Corre ${RIONI[id].name}`, primary: true,
        onClick: () => {
          t.results[id][t.prova] = kind === 'anelli' ? simulateAnelli(t.skill[id], horseOf(id), t.cond) : simulateSaracino(t.skill[id], horseOf(id), t.cond);
          this.flash = t.turn;
          this.flashT = 0;
          t.turn++;
          const r = t.results[id][t.prova]!;
          if (scoreRun(r).base > 0) this.game.sfx.hit();
          else this.game.sfx.miss();
          this.refresh();
        },
      }];
    }
  }

  private autoT = 0;

  update(dt: number): void {
    this.flashT += dt;
    this.game.world.orbit(performance.now() / 1000);
    // i rioni del computer corrono uno dopo l'altro senza bisogno di toccare; poi si va da soli alla classifica
    const t = this.t;
    const aiTurn = t.turn < t.order.length && !isHuman(t, t.order[t.turn]);
    const finished = t.turn >= t.order.length;
    if (aiTurn || finished) {
      this.autoT += dt;
      if (this.autoT > (finished ? 2.2 : 1.3)) {
        this.autoT = 0;
        this.buttons[0]?.onClick();
      }
    } else {
      this.autoT = 0;
    }
  }

  draw(g: CanvasRenderingContext2D): void {
    const t = this.t;
    g.fillStyle = 'rgba(20,12,6,0.35)';
    g.fillRect(0, 0, W, H);
    parchment(g, 140, 40, 680, 470);
    text(g, `Prova ${t.prova + 1} di 4`, W / 2, 84, 18, { align: 'center', color: COL.goldDark, font: SANS, weight: 'bold' });
    text(g, PROVE[t.prova].label, W / 2, 120, 32, { align: 'center', weight: 'bold' });
    text(g, `Ordine di giostra (sorteggio) · ${describeConditions(t.cond)}`, W / 2, 152, 16, { align: 'center', font: SANS });

    t.order.forEach((id, i) => {
      const y = 180 + i * 80;
      const r = RIONI[id];
      const active = i === t.turn;
      g.fillStyle = active ? 'rgba(226,184,74,0.2)' : 'rgba(255,255,255,0.04)';
      g.beginPath();
      g.roundRect(180, y, 600, 68, 10);
      g.fill();
      if (this.flash === i && this.flashT < 0.6) {
        g.fillStyle = `rgba(255,255,255,${0.6 - this.flashT})`;
        g.fill();
      }
      text(g, `${i + 1}.`, 200, y + 42, 22, { weight: 'bold' });
      drawShield(g, 250, y + 34, 40, r);
      text(g, r.name + playerTag(t, id), 285, y + 32, 22, { weight: 'bold' });
      const res = t.results[id][t.prova];
      if (res) {
        text(g, describeRun(res), 285, y + 54, 14, { font: SANS, color: COL.ink });
        const tot = scoreRun(res).total;
        text(g, String(tot), 760, y + 44, 30, { align: 'right', weight: 'bold', color: tot >= 0 ? COL.good : COL.bad });
      } else {
        text(g, active ? 'pronto alla mossa…' : 'in attesa', 285, y + 54, 14, { font: SANS, color: COL.goldDark });
      }
    });
    for (const b of this.buttons) drawButton(g, b);
  }

  down(x: number, y: number): void {
    pressButtons(this.buttons, x, y);
  }

  up(): void {}
}
