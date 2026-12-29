import { loadAssets } from './assets';
import { Game, type Scene } from './game';
import { FinalScene } from './scenes/final';
import { RunScene } from './scenes/run';
import { PadTestScene } from './scenes/padtest';
import { PEZZI_DA_PREPARARE, TitleScene, preparaUnPezzo } from './scenes/title';
import { newTournament } from './tournament';
import { simulateAnelli, simulateSaracino } from './ai';
import { horseOf } from './horses';
import { StandingsScene } from './scenes/standings';
import { COL, H, SANS, W, pieno, schermo, text } from './ui';
import { bootGuard } from './three/graphics';

// prima di tutto: se l'ultima volta il gioco si è chiuso da solo con la grafica Alta, si riparte in Leggera
bootGuard();
const game = new Game(document.getElementById('gl') as HTMLCanvasElement, document.getElementById('ui') as HTMLCanvasElement);
if (import.meta.env.DEV) (window as unknown as { game: Game }).game = game; // per il debug

/** Consigli mostrati mentre si carica (uno alla volta). */
const CONSIGLI = [
  'Al Saracino conta dove la punta tocca il disco: la mezzaluna da 60 è sul bordo esterno',
  'Il cavallo calmo esce più forte dalla gabbia, l’inquieto allunga di più in rettilineo',
  'Il cerchio verde del mirino è l’attimo calmo della falcata: colpisci lì',
  'Ogni bandierina abbattuta costa 10 punti',
];

/** Schermata di caricamento (nero e oro): il gioco si apre solo quando menu, modelli, suoni e materiali sono pronti. */
class LoadingScene implements Scene {
  progress = 0;
  shown = 0;
  error = '';
  private t = 0;
  update(dt: number): void {
    this.t += dt;
    this.shown += (this.progress - this.shown) * Math.min(1, dt * 6);
  }
  draw(g: CanvasRenderingContext2D): void {
    g.fillStyle = '#07050a';
    pieno(g);
    const bg = g.createRadialGradient(W / 2, H * 0.42, 20, W / 2, H * 0.42, W * 0.65);
    bg.addColorStop(0, 'rgba(120,86,30,0.28)');
    bg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = bg;
    pieno(g);
    text(g, 'PALIO DI VALFABBRICA', W / 2, H / 2 - 34, 40, { color: COL.gold, align: 'center', weight: '700', spacing: 3, shadow: true });
    text(g, 'GIOSTRA D’ITALIA · LA SFIDA DEI TRE RIONI', W / 2, H / 2 - 6, 12, { color: COL.parchment, align: 'center', font: SANS, weight: '600', spacing: 4 });
    // barra sottile d'oro, come nelle console
    const bw = 360;
    g.fillStyle = 'rgba(255,255,255,0.1)';
    g.beginPath();
    g.roundRect(W / 2 - bw / 2, H / 2 + 28, bw, 4, 2);
    g.fill();
    const gr = g.createLinearGradient(W / 2 - bw / 2, 0, W / 2 + bw / 2, 0);
    gr.addColorStop(0, '#9a7418');
    gr.addColorStop(1, '#ffe39a');
    g.fillStyle = gr;
    g.beginPath();
    g.roundRect(W / 2 - bw / 2, H / 2 + 28, Math.max(4, bw * Math.min(1, this.shown)), 4, 2);
    g.fill();
    const stato = this.error || (this.progress < 0.85 ? 'Sellando i cavalli…' : 'Preparando il campo…');
    text(g, `${stato.toUpperCase()}  ${Math.round(Math.min(1, this.shown) * 100)}%`, W / 2, H / 2 + 58, 13, { color: COL.goldDark, align: 'center', font: SANS, weight: '700', spacing: 3 });
    const c = CONSIGLI[Math.floor(this.t / 5) % CONSIGLI.length];
    text(g, c, W / 2, schermo.sicura.y1 - 30, 14, { color: 'rgba(244,233,210,0.6)', align: 'center', font: SANS, weight: '500' });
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

const fotogramma = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

Promise.all([loadFonts(), loadAssets((p) => (loading.progress = p * 0.85), game.quality !== 'leggera')])
  .then(async () => {
    game.createWorld();
    // la scheda video prepara cavalieri e persone adesso, un pezzo per fotogramma (la barra intanto avanza)
    for (let resto = preparaUnPezzo(game); resto > 0; resto = preparaUnPezzo(game)) {
      loading.progress = 0.85 + 0.15 * (1 - resto / PEZZI_DA_PREPARARE);
      await fotogramma();
    }
    loading.progress = 1;
    await new Promise((r) => setTimeout(r, 250));
    game.menuFactory = () => new TitleScene(game);
    // Scorciatoie per provare una parte sola: ?prova=anelli | ?prova=saracino | ?prova=finale | ?prova=controller
    const prova = new URLSearchParams(location.search).get('prova');
    if (import.meta.env.DEV && (prova === 'classifica' || prova === 'classifica-finale')) {
      // solo per le prove: classifica con risultati inventati
      const t = (game.tournament = newTournament('pedicino'));
      t.prova = prova === 'classifica' ? 1 : 3;
      for (const id of ['pedicino', 'badia', 'osteria'] as const) {
        for (let i = 0; i <= t.prova; i++) t.results[id][i] = i % 2 ? simulateSaracino(t.skill[id], horseOf(id)) : simulateAnelli(t.skill[id], horseOf(id));
      }
      game.go(new StandingsScene(game));
    } else if (prova === 'controller') {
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
