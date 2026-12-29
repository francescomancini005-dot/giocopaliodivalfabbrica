// Tabellone dopo ogni prova; dopo la quarta decide chi va allo Scontro Diretto.
import { simulateFinalProva } from '../ai';
import type { Game, Scene } from '../game';
import { horseOf } from '../horses';
import { RIONI } from '../rioni';
import { scoreRun, type RioneId } from '../rules';
import { PROVE, isHuman, playerTag, shuffle, standings, type Tournament } from '../tournament';
import { COL, SANS, W, drawButton, drawShield, pieno, pressButtons, schermo, text, type Button } from '../ui';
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
        x: bx, y: 452, w: 300, h: 48, label: 'Prossima prova', primary: true,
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
        x: bx, y: 452, w: 300, h: 48, primary: true,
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

  update(dt: number): void {
    this.tempo = Math.min(9, this.tempo + dt);
    this.game.world.orbit(performance.now() / 1000);
  }

  private tempo = 0;

  draw(g: CanvasRenderingContext2D): void {
    const t = this.t;
    const { x0, y1 } = schermo.intero;
    const L = schermo.sicura.x0 + 48;
    // come nel menu: la scena dietro, scurita a sinistra e in basso
    const sin = g.createLinearGradient(x0, 0, W * 0.95, 0);
    sin.addColorStop(0, 'rgba(6,4,2,0.9)');
    sin.addColorStop(1, 'rgba(6,4,2,0.55)');
    g.fillStyle = sin;
    pieno(g);
    const giu = g.createLinearGradient(0, 360, 0, y1);
    giu.addColorStop(0, 'rgba(6,4,2,0)');
    giu.addColorStop(1, 'rgba(6,4,2,0.8)');
    g.fillStyle = giu;
    pieno(g);

    text(g, 'CLASSIFICA', L, 62, 34, { color: COL.gold, weight: '700', spacing: 2, shadow: true });
    text(g, this.last ? 'FINE DELLE QUALIFICAZIONI · I PRIMI DUE VANNO ALLO SCONTRO DIRETTO' : `DOPO LA PROVA ${t.prova + 1} DI ${PROVE.length} · ${PROVE[t.prova].short.toUpperCase()}`, L, 86, 11, {
      color: COL.parchment, font: SANS, weight: '600', spacing: 3,
    });

    // colonne: una per prova, poi il totale
    const RX = W - 60;
    const cols = [RX - 360, RX - 275, RX - 190, RX - 105];
    const TOT = RX - 20;
    PROVE.forEach((pv, i) => text(g, pv.short.toUpperCase(), cols[i], 128, 11, { align: 'center', font: SANS, weight: '700', color: i === t.prova ? COL.gold : 'rgba(244,233,210,0.5)', spacing: 1.5 }));
    text(g, 'TOTALE', TOT, 128, 11, { align: 'center', font: SANS, weight: '700', color: COL.gold, spacing: 1.5 });

    standings(t).forEach((st, rank) => {
      const entra = Math.min(1, Math.max(0, (this.tempo - rank * 0.12) / 0.35));
      const y = 142 + rank * 92 + (1 - entra) * 16;
      const r = RIONI[st.id];
      const primo = rank === 0;
      const qualified = this.last && rank < 2;
      g.save();
      g.globalAlpha = entra;
      // la riga è una tessera: vetro scuro; la prima ha la cornice d'oro e l'alone
      g.beginPath();
      g.roundRect(L, y, RX + 30 - L, 78, 14);
      g.fillStyle = primo ? 'rgba(40,30,14,0.82)' : 'rgba(12,9,6,0.72)';
      g.shadowColor = primo ? 'rgba(226,184,74,0.35)' : 'rgba(0,0,0,0.4)';
      g.shadowBlur = primo ? 22 : 10;
      g.fill();
      g.shadowColor = 'transparent';
      g.lineWidth = primo ? 2 : 1;
      g.strokeStyle = primo ? '#f0cc6a' : 'rgba(226,184,74,0.3)';
      g.stroke();
      // striscia nel colore del rione
      g.fillStyle = r.primary;
      g.beginPath();
      g.roundRect(L, y, 6, 78, [14, 0, 0, 14]);
      g.fill();
      text(g, String(rank + 1), L + 38, y + 52, 34, { align: 'center', weight: '700', color: primo ? COL.gold : COL.parchment });
      drawShield(g, L + 92, y + 39, 46, r);
      text(g, r.name + playerTag(t, st.id), L + 128, y + 37, 22, { weight: '700', color: COL.parchment });
      const stato = this.last ? (qualified ? 'ALLO SCONTRO DIRETTO' : 'ELIMINATO') : primo ? 'IN TESTA' : '';
      if (stato) text(g, stato, L + 128, y + 59, 11, { font: SANS, weight: '700', spacing: 2, color: this.last ? (qualified ? COL.good : COL.bad) : COL.goldDark });
      t.results[st.id].forEach((res, i) => {
        if (res && res.kind === 'saracino') {
          // il disco con il punto in cui è arrivata la lancia
          drawSaracinoDisk(g, cols[i] - 20, y + 39, 15, res.hit ? [{ x: res.hit.x, y: res.hit.y, color: r.primary, ring: r.secondary }] : [], false);
          text(g, String(scoreRun(res).total), cols[i] + 18, y + 46, 19, { align: 'center', font: SANS, weight: '600', color: COL.parchment });
        } else {
          text(g, res ? String(scoreRun(res).total) : '–', cols[i], y + 46, 19, { align: 'center', font: SANS, weight: '600', color: res ? COL.parchment : 'rgba(244,233,210,0.35)' });
        }
      });
      text(g, String(st.total), TOT, y + 50, 30, { align: 'center', weight: '700', color: st.total >= 0 ? (primo ? COL.gold : COL.parchment) : COL.bad });
      g.restore();
    });
    for (const b of this.buttons) {
      b.x = L;
      b.y = 432;
      drawButton(g, b);
    }
    if (this.last && t.players.length > 1) {
      const [a, b2] = standings(t).map((x) => x.id);
      if (isHuman(t, a) && isHuman(t, b2)) {
        text(g, 'Tutti e due allo Scontro: si gioca a schermo diviso!', L + 340, 464, 13, { font: SANS, color: COL.goldDark, weight: '700' });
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
