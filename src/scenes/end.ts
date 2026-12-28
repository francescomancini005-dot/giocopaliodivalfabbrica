// Proclamazione del vincitore del Palio.
import type { Game, Scene } from '../game';
import { RIONI } from '../rioni';
import type { RioneId } from '../rules';
import { addToAlbo, isHuman } from '../tournament';
import { COL, H, SANS, W, drawButton, drawEmblem, drawShield, pressButtons, text, type Button, pieno } from '../ui';
import { TitleScene } from './title';

interface Confetto {
  x: number;
  y: number;
  vy: number;
  vx: number;
  rot: number;
  c: string;
}

export class EndScene implements Scene {
  private readonly winner: RioneId;
  private readonly buttons: Button[];
  private readonly confetti: Confetto[] = [];
  private t = 0;

  /** proveWinners = vincitore di ogni prova dello Scontro Diretto, in ordine. */
  constructor(
    private readonly game: Game,
    private readonly proveWinners: RioneId[],
    private readonly finalists: [RioneId, RioneId],
    private readonly practice = false,
  ) {
    const wins = (id: RioneId) => proveWinners.filter((w) => w === id).length;
    this.winner = wins(finalists[0]) >= 2 ? finalists[0] : finalists[1];
    if (!practice && isHuman(game.tournament, this.winner)) addToAlbo(this.winner);
    const r = RIONI[this.winner];
    for (let i = 0; i < 140; i++) {
      this.confetti.push({
        x: Math.random() * W, y: -Math.random() * H, vy: 60 + Math.random() * 90, vx: -20 + Math.random() * 40,
        rot: Math.random() * 6, c: [r.primary, r.secondary, COL.gold][i % 3],
      });
    }
    this.buttons = [{ x: W / 2 - 130, y: 470, w: 260, h: 52, label: 'Gioca ancora', primary: true, onClick: () => this.game.go(new TitleScene(this.game, game.tournament?.player)) }];
    game.sfx.fanfare();
    game.sfx.boato(0.9, 0.3);
    game.world.festa(this.winner); // coriandoli veri sul campo, nei colori del rione
  }

  update(dt: number): void {
    this.t += dt;
    this.game.world.orbit(performance.now() / 1000);
    for (const c of this.confetti) {
      c.y += c.vy * dt;
      c.x += c.vx * dt + Math.sin(this.t * 3 + c.rot) * 0.5;
      c.rot += dt * 4;
      if (c.y > H + 10) {
        c.y = -10;
        c.x = Math.random() * W;
      }
    }
  }

  draw(g: CanvasRenderingContext2D): void {
    const r = RIONI[this.winner];
    const t = this.game.tournament;
    const two = !!t && t.players.length > 1;
    const player = two ? undefined : t?.player;
    const gNum = t ? t.players.indexOf(this.winner) + 1 : 0;
    g.fillStyle = 'rgba(20,12,6,0.35)';
    pieno(g);

    // il drappo del Palio
    const cx = W / 2;
    const top = 40;
    const sway = Math.sin(this.t * 1.5) * 4;
    g.fillStyle = '#5a3b1c';
    g.fillRect(cx - 130, top - 6, 260, 10);
    g.save();
    g.beginPath();
    g.moveTo(cx - 120, top);
    g.lineTo(cx + 120, top);
    g.lineTo(cx + 120 + sway, top + 250);
    g.lineTo(cx + sway, top + 285);
    g.lineTo(cx - 120 + sway, top + 250);
    g.closePath();
    const gr = g.createLinearGradient(cx - 120, 0, cx + 120, 0);
    gr.addColorStop(0, r.primary);
    gr.addColorStop(0.5, shade(r.primary));
    gr.addColorStop(1, r.primary);
    g.fillStyle = gr;
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = COL.gold;
    g.stroke();
    g.restore();
    text(g, 'PALIO DI', cx + sway / 2, top + 34, 20, { align: 'center', weight: 'bold', color: r.secondary });
    text(g, 'VALFABBRICA', cx + sway / 2, top + 60, 26, { align: 'center', weight: 'bold', color: r.secondary });
    drawShield(g, cx + sway * 0.7, top + 150, 100, r);
    text(g, new Date().getFullYear().toString(), cx + sway, top + 240, 22, { align: 'center', weight: 'bold', color: r.secondary });
    drawEmblem(g, r.emblem, cx - 200, 180, 70, r.secondary, r.primary);
    drawEmblem(g, r.emblem, cx + 200, 180, 70, r.secondary, r.primary);

    for (const c of this.confetti) {
      g.save();
      g.translate(c.x, c.y);
      g.rotate(c.rot);
      g.fillStyle = c.c;
      g.fillRect(-4, -2, 8, 4);
      g.restore();
    }

    const headline = this.practice
      ? two && gNum > 0 ? `Allenamento: vince il Giocatore ${gNum}` : this.winner === player ? 'Allenamento: hai vinto lo Scontro Diretto!' : `Allenamento: vince ${r.name}`
      : two && gNum > 0 ? `VINCE IL GIOCATORE ${gNum}!` : this.winner === player ? 'HAI VINTO IL PALIO!' : `Il Palio va al Rione ${r.name}`;
    text(g, headline, cx, 370, 44, { align: 'center', weight: 'bold', color: '#fff', shadow: true });
    const [a, b] = this.finalists;
    const score = `${RIONI[a].name} ${this.proveWinners.filter((w) => w === a).length} – ${this.proveWinners.filter((w) => w === b).length} ${RIONI[b].name}`;
    text(g, `Scontro Diretto: ${score}`, cx, 408, 20, { align: 'center', color: COL.parchment, shadow: true, font: SANS, weight: 'bold' });
    if (two && gNum > 0 && !this.practice) {
      text(g, `Il Palio va al Rione ${r.name}`, cx, 440, 18, { align: 'center', color: '#fff2c4', shadow: true, font: SANS, weight: 'bold' });
    } else if (two && t && !this.practice) {
      text(g, `${t.players.map((id) => RIONI[id].name).join(' e ')}, sarà per il prossimo anno!`, cx, 440, 18, { align: 'center', color: '#ffd6d6', shadow: true, font: SANS });
    }
    if (player && player !== this.winner) {
      text(g, `${RIONI[player].name}, sarà per il prossimo anno!`, cx, 440, 18, { align: 'center', color: '#ffd6d6', shadow: true, font: SANS });
    }
    for (const bt of this.buttons) drawButton(g, bt);
  }

  down(x: number, y: number): void {
    if (this.t > 1) pressButtons(this.buttons, x, y);
  }

  up(): void {}
}

function shade(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.min(255, Math.round(v * 1.25 + 10));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
