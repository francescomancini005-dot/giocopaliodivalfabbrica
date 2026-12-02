// Allenamento in 2 su Anelli o Saracino: si corre a turno (prima G1, poi G2), poi il confronto.
import type { Game, Scene } from '../game';
import { RIONI } from '../rioni';
import { scoreRun, type RunResult, type RioneId } from '../rules';
import { COL, H, SANS, W, drawButton, drawShield, parchment, pressButtons, text, type Button } from '../ui';
import { describeRun } from './prova';
import { RunScene } from './run';

export class DuoPracticeScene implements Scene {
  private results: (RunResult | null)[] = [null, null];
  private buttons: Button[] = [];

  constructor(
    private readonly game: Game,
    private readonly kind: 'anelli' | 'saracino',
    private readonly players: [RioneId, RioneId],
    private readonly back: () => void,
  ) {
    game.world.setMode('menu');
    this.refresh();
  }

  private get turn(): number {
    return this.results.findIndex((r) => !r);
  }

  private label(): string {
    return this.kind === 'anelli' ? 'Allenamento in 2 · Anelli' : 'Allenamento in 2 · Saracino';
  }

  private refresh(): void {
    const n = this.turn;
    if (n >= 0) {
      const id = this.players[n];
      this.buttons = [
        {
          x: W / 2 - 210, y: 420, w: 420, h: 54, primary: true,
          label: `Giocatore ${n + 1} · ${RIONI[id].name}: in sella!`,
          onClick: () => this.game.go(new RunScene(this.game, this.kind, id, `${this.label()} · Giocatore ${n + 1}`, (r) => {
            this.results[n] = r;
            this.refresh();
            this.game.go(this);
          })),
        },
        { x: W / 2 - 90, y: 484, w: 180, h: 36, label: 'Menu', onClick: () => this.back() },
      ];
    } else {
      this.game.sfx.fanfare();
      this.buttons = [
        {
          x: W / 2 - 230, y: 440, w: 220, h: 52, primary: true, label: 'Rivincita',
          onClick: () => this.game.go(new DuoPracticeScene(this.game, this.kind, this.players, this.back)),
        },
        { x: W / 2 + 10, y: 440, w: 220, h: 52, label: 'Menu', onClick: () => this.back() },
      ];
    }
  }

  update(): void {
    this.game.world.orbit(performance.now() / 1000);
  }

  draw(g: CanvasRenderingContext2D): void {
    g.fillStyle = 'rgba(20,12,6,0.35)';
    g.fillRect(0, 0, W, H);
    parchment(g, 140, 40, 680, 470);
    text(g, this.label(), W / 2, 96, 30, { align: 'center', weight: 'bold' });
    const done = this.turn < 0;
    text(g, done ? 'Il confronto' : 'Si corre a turno: prima il Giocatore 1, poi il Giocatore 2', W / 2, 128, 16, { align: 'center', font: SANS, color: COL.goldDark, weight: 'bold' });
    const totals = this.results.map((r) => (r ? scoreRun(r).total : null));
    const win = done ? winnerOf(this.results as RunResult[]) : -1;
    this.players.forEach((id, i) => {
      const y = 160 + i * 110;
      const r = RIONI[id];
      const res = this.results[i];
      g.fillStyle = win === i ? 'rgba(111,220,132,0.16)' : i === this.turn ? 'rgba(226,184,74,0.2)' : 'rgba(255,255,255,0.04)';
      g.beginPath();
      g.roundRect(180, y, 600, 92, 10);
      g.fill();
      g.fillStyle = i === 0 ? '#e2b84a' : '#7fd0ff';
      g.beginPath();
      g.roundRect(196, y + 10, 84, 20, 10);
      g.fill();
      text(g, `GIOCATORE ${i + 1}`, 238, y + 21, 10.5, { color: '#1c1208', align: 'center', baseline: 'middle', font: SANS, weight: '800' });
      drawShield(g, 238, y + 62, 40, r);
      text(g, r.name, 300, y + 46, 24, { weight: 'bold' });
      if (res) {
        text(g, describeRun(res), 300, y + 72, 15, { font: SANS, color: COL.ink });
        const tot = totals[i]!;
        text(g, String(tot), 760, y + 58, 34, { align: 'right', weight: 'bold', color: tot >= 0 ? COL.good : COL.bad });
      } else {
        text(g, i === this.turn ? 'tocca a lui!' : 'in attesa', 300, y + 72, 15, { font: SANS, color: COL.goldDark });
      }
    });
    if (done) {
      const msg = win < 0 ? 'Pari! Serve la rivincita' : `Vince il Giocatore ${win + 1} · ${RIONI[this.players[win]].name}!`;
      text(g, msg, W / 2, 410, 24, { align: 'center', weight: 'bold', color: win < 0 ? COL.goldDark : COL.good });
    }
    for (const b of this.buttons) drawButton(g, b);
  }

  down(x: number, y: number): void {
    pressButtons(this.buttons, x, y);
  }

  up(): void {}
}

/** Chi ha fatto meglio: più punti; a pari punti il tempo più basso. −1 = pari. */
export function winnerOf(r: [RunResult, RunResult] | RunResult[]): number {
  const [a, b] = [scoreRun(r[0]), scoreRun(r[1])];
  if (a.total !== b.total) return a.total > b.total ? 0 : 1;
  if (a.time !== b.time) return a.time < b.time ? 0 : 1;
  return -1;
}
