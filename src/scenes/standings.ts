// Tabellone dopo ogni prova; dopo la quarta decide chi va allo Scontro Diretto.
import { simulateFinalProva } from '../ai';
import type { Game, Scene } from '../game';
import { horseOf } from '../horses';
import { RIONI } from '../rioni';
import { scoreRun, type RioneId } from '../rules';
import { PROVE, isHuman, playerTag, shuffle, standings, type Tournament } from '../tournament';
import { COL, H, SANS, W, drawButton, drawShield, parchment, pressButtons, text, type Button } from '../ui';
import { drawSaracinoDisk } from '../diskdraw';
import { EndScene } from './end';
import { DuelScene } from './duel';
import { FinalScene } from './final';
import { ProvaScene } from './prova';

export class StandingsScene implements Scene {
  private readonly buttons: Button[];
  private readonly last: boolean;

  constructor(private readonly game: Game) {
    const t = this.t;
    this.last = t.prova === PROVE.length - 1;
    const bx = W / 2 - 160;
    if (!this.last) {
      this.buttons = [{
        x: bx, y: 452, w: 320, h: 52, label: 'Prossima prova', primary: true,
        onClick: () => {
          t.prova++;
          t.turn = 0;
          t.order = shuffle(t.order);
          this.game.go(new ProvaScene(this.game));
        },
      }];
    } else {
      const [a, b] = standings(t).map((s) => s.id);
      const playerIn = isHuman(t, a) || isHuman(t, b);
      this.buttons = [{
        x: bx, y: 452, w: 320, h: 52, primary: true,
        label: playerIn ? 'Allo Scontro Diretto!' : 'Guarda lo Scontro Diretto',
        onClick: () => {
          if (isHuman(t, a) && isHuman(t, b)) {
            // tutti e due i giocatori: Scontro a schermo diviso (G1 a sinistra, G2 a destra)
            this.game.go(new DuelScene(this.game, t.players[0], t.players[1]));
          } else if (playerIn) {
            const me = isHuman(t, a) ? a : b;
            this.game.go(new FinalScene(this.game, me, me === a ? b : a));
          } else {
            this.game.go(new EndScene(this.game, simulateFinal(t, a, b), [a, b]));
          }
        },
      }];
    }
    if (this.last) this.game.sfx.fanfare();
  }

  private get t(): Tournament {
    return this.game.tournament!;
  }

  update(): void {
    this.game.world.orbit(performance.now() / 1000);
  }

  draw(g: CanvasRenderingContext2D): void {
    const t = this.t;
    g.fillStyle = 'rgba(20,12,6,0.35)';
    g.fillRect(0, 0, W, H);
    parchment(g, 90, 36, 780, 486);
    text(g, this.last ? 'Classifica finale delle qualificazioni' : `Classifica dopo la prova ${t.prova + 1}`, W / 2, 84, 28, { align: 'center', weight: 'bold' });

    const cols = [450, 545, 640, 735];
    PROVE.forEach((p, i) => text(g, p.short, cols[i], 124, 14, { align: 'center', font: SANS, weight: 'bold', color: COL.goldDark }));
    text(g, 'Totale', 815, 124, 14, { align: 'center', font: SANS, weight: 'bold', color: COL.goldDark });

    standings(t).forEach((st, rank) => {
      const y = 140 + rank * 86;
      const r = RIONI[st.id];
      const qualified = this.last && rank < 2;
      g.fillStyle = qualified ? 'rgba(111,220,132,0.13)' : this.last ? 'rgba(255,118,118,0.1)' : 'rgba(255,255,255,0.04)';
      g.beginPath();
      g.roundRect(120, y, 720, 74, 10);
      g.fill();
      text(g, `${rank + 1}°`, 140, y + 46, 26, { weight: 'bold' });
      drawShield(g, 208, y + 37, 44, r);
      text(g, r.name + playerTag(t, st.id), 245, y + 36, 22, { weight: 'bold' });
      if (this.last) {
        text(g, qualified ? 'allo Scontro Diretto' : 'eliminato', 245, y + 58, 14, { font: SANS, weight: 'bold', color: qualified ? COL.good : COL.bad });
      }
      t.results[st.id].forEach((res, i) => {
        if (res && res.kind === 'saracino') {
          // il disco con il punto in cui è arrivata la lancia
          drawSaracinoDisk(g, cols[i] - 22, y + 37, 17, res.hit ? [{ x: res.hit.x, y: res.hit.y, color: r.primary, ring: r.secondary }] : [], false);
          text(g, String(scoreRun(res).total), cols[i] + 20, y + 44, 20, { align: 'center', font: SANS });
        } else {
          text(g, res ? String(scoreRun(res).total) : '–', cols[i], y + 44, 20, { align: 'center', font: SANS });
        }
      });
      text(g, String(st.total), 815, y + 46, 30, { align: 'center', weight: 'bold', color: st.total >= 0 ? COL.good : COL.bad });
    });
    for (const b of this.buttons) drawButton(g, b);
    if (this.last && t.players.length > 1) {
      const [a, b2] = standings(t).map((x) => x.id);
      if (isHuman(t, a) && isHuman(t, b2)) {
        text(g, 'Tutti e due allo Scontro: si gioca a schermo diviso!', W / 2, 516, 13, { align: 'center', font: SANS, color: COL.goldDark, weight: 'bold' });
      }
    }
  }

  down(x: number, y: number): void {
    pressButtons(this.buttons, x, y);
  }

  up(): void {}
}

/** Scontro Diretto tra due rioni del computer: al meglio delle tre prove. */
function simulateFinal(t: Tournament, a: RioneId, b: RioneId): RioneId[] {
  const winners: RioneId[] = [];
  let wa = 0;
  let wb = 0;
  while (wa < 2 && wb < 2) {
    if (simulateFinalProva(t.skill[a], t.skill[b], horseOf(a), horseOf(b))) {
      wa++;
      winners.push(a);
    } else {
      wb++;
      winners.push(b);
    }
  }
  return winners;
}
