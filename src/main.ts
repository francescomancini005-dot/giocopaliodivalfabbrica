import { loadAssets } from './assets';
import { Game, type Scene } from './game';
import { FinalScene } from './scenes/final';
import { RunScene } from './scenes/run';
import { PadTestScene } from './scenes/padtest';
import { TitleScene } from './scenes/title';
import { newTournament } from './tournament';
import { COL, H, SANS, W, ornament, text } from './ui';
import { bootGuard } from './three/graphics';

// prima di tutto: se l'ultima volta il gioco si è chiuso da solo con la grafica Alta, si riparte in Leggera
bootGuard();
const game = new Game(document.getElementById('gl') as HTMLCanvasElement, document.getElementById('ui') as HTMLCanvasElement);
if (import.meta.env.DEV) (window as unknown as { game: Game }).game = game; // per il debug

/** Schermata di caricamento mentre arrivano cavallo e stemmi. */
class LoadingScene implements Scene {
  progress = 0;
  error = '';
  update(): void {}
  draw(g: CanvasRenderingContext2D): void {
    const bg = g.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.7);
    bg.addColorStop(0, '#2a1d12');
    bg.addColorStop(1, '#0d0907');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    text(g, 'PALIO DI VALFABBRICA', W / 2, H / 2 - 30, 42, { color: COL.gold, align: 'center', weight: 'bold' });
    ornament(g, W / 2, H / 2 - 8, 300);
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.beginPath();
    g.roundRect(W / 2 - 160, H / 2 + 14, 320, 6, 3);
    g.fill();
    const gr = g.createLinearGradient(W / 2 - 160, 0, W / 2 + 160, 0);
    gr.addColorStop(0, '#8a6a12');
    gr.addColorStop(1, '#f3d27a');
    g.fillStyle = gr;
    g.beginPath();
    g.roundRect(W / 2 - 160, H / 2 + 14, Math.max(6, 320 * this.progress), 6, 3);
    g.fill();
    text(g, (this.error || 'Sellando i cavalli…').toUpperCase(), W / 2, H / 2 + 50, 15, { color: COL.goldDark, align: 'center', font: SANS, weight: '600', spacing: 3 });
  }
  down(): void {}
  up(): void {}
}

const loading = new LoadingScene();
game.start(loading);

/** I caratteri del gioco vanno caricati prima di disegnare (sul canvas non si aggiornano da soli). */
function loadFonts(): Promise<unknown> {
  if (!document.fonts) return Promise.resolve();
  return Promise.all([
    document.fonts.load('700 40px "Cinzel"'),
    document.fonts.load('400 20px "Cinzel"'),
    document.fonts.load('600 20px "Barlow Condensed"'),
    document.fonts.load('700 20px "Barlow Condensed"'),
    document.fonts.load('500 20px "Barlow Condensed"'),
  ]).catch(() => undefined);
}

Promise.all([loadFonts(), loadAssets((p) => (loading.progress = p), game.quality !== 'leggera')])
  .then(() => {
    game.createWorld();
    game.menuFactory = () => new TitleScene(game);
    // Scorciatoie per provare una parte sola: ?prova=anelli | ?prova=saracino | ?prova=finale | ?prova=controller
    const prova = new URLSearchParams(location.search).get('prova');
    if (prova === 'controller') {
      game.go(new PadTestScene(game, () => game.go(new TitleScene(game))));
    } else if (prova) {
      game.tournament = newTournament('pedicino');
      const back = () => game.go(new TitleScene(game));
      if (prova === 'finale') game.go(new FinalScene(game, 'pedicino', 'badia'));
      else {
        const run = new RunScene(game, prova === 'saracino' ? 'saracino' : 'anelli', 'pedicino', 'Prova libera', back);
        const da = Number(new URLSearchParams(location.search).get('da'));
        if (da) run.skipTo(da);
        game.go(run);
      }
    } else {
      game.go(new TitleScene(game));
    }
  })
  .catch((e) => {
    loading.error = 'Errore nel caricamento: ricarica la pagina';
    console.error(e);
  });

// Versione pubblicata: copia locale per giocare anche senza rete e installazione come app ("Aggiungi a schermata Home")
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('sw.js').catch(() => undefined));
}
