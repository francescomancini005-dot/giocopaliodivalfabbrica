// Pagina di prova dei controller: mostra cosa vede il browser, controller per controller.
// Serve a capire subito perché un controller non risponde (doppioni di Steam/DS4Windows, disposizione dei tasti…).
import type { Game, Scene } from '../game';
import { masterPad, padLabel, padSlots, type PadButton } from '../gamepad';
import { COL, H, SANS, W, drawButton, ornament, parchment, pressButtons, text, type Button } from '../ui';

const NAMES: Record<PadButton, string> = {
  cross: '✕', circle: '○', square: '□', triangle: '△', l1: 'L1', r1: 'R1', options: 'OPTIONS', up: '▲', down: '▼', left: '◀', right: '▶',
};
/** Tasti da disegnare (posizione nella disposizione "standard" del browser). */
const SHOW: [string, number][] = [
  ['✕', 0], ['○', 1], ['□', 2], ['△', 3], ['L1', 4], ['R1', 5], ['L2', 6], ['R2', 7], ['SHARE', 8], ['OPT', 9], ['L3', 10], ['R3', 11], ['▲', 12], ['▼', 13], ['◀', 14], ['▶', 15], ['PS', 16],
];

export class PadTestScene implements Scene {
  private readonly log: { s: string; t: number }[] = [];
  private t = 0;
  private optHeld = 0;
  private readonly back: Button;

  constructor(private readonly game: Game, private readonly onBack: () => void) {
    game.world.setMode('menu');
    this.back = { x: W / 2 - 110, y: H - 52, w: 220, h: 38, label: '◀ Torna al menu', primary: true, onClick: () => this.onBack() };
  }

  update(dt: number): void {
    this.t += dt;
    this.game.world.orbit(performance.now() / 1000);
    // con il controller si esce tenendo premuto OPTIONS (gli altri tasti si stanno provando)
    const raw = navigator.getGamepads ? [...navigator.getGamepads()] : [];
    const opt = raw.some((p) => p?.buttons[9]?.pressed);
    this.optHeld = opt ? this.optHeld + dt : 0;
    if (this.optHeld > 1.2) {
      this.optHeld = -99;
      this.onBack();
    }
  }

  /** Tutti i tasti finiscono qui: si scrivono nel registro, nessuno fa uscire. */
  padPress(k: PadButton, pad: number): boolean {
    this.log.unshift({ s: `${padLabel(masterPad(pad))}: ${NAMES[k]}`, t: this.t });
    if (this.log.length > 9) this.log.pop();
    return true;
  }

  padNav(): boolean {
    return true;
  }

  down(x: number, y: number): void {
    pressButtons([this.back], x, y);
  }

  up(): void {}

  draw(g: CanvasRenderingContext2D): void {
    g.fillStyle = 'rgba(8,5,3,0.82)';
    g.fillRect(0, 0, W, H);
    text(g, 'PROVA DEI CONTROLLER', W / 2, 44, 28, { color: COL.gold, align: 'center', weight: '700', spacing: 2 });
    ornament(g, W / 2, 58, 360);
    text(g, 'Premi un tasto su ogni controller: il browser li vede solo dopo la prima pressione', W / 2, 80, 13, { color: COL.parchment, align: 'center', font: SANS });

    const raw = navigator.getGamepads ? [...navigator.getGamepads()].filter((p): p is Gamepad => !!p && p.connected) : [];
    const slots = padSlots();
    if (!raw.length) {
      parchment(g, W / 2 - 260, 150, 520, 140);
      text(g, 'Nessun controller visto dal browser', W / 2, 200, 20, { align: 'center', weight: 'bold' });
      text(g, 'Collegalo (cavo o Bluetooth) e premi ✕. Meglio con Chrome o Edge.', W / 2, 232, 14, { align: 'center', font: SANS, color: COL.ink });
      text(g, 'Se usi Steam, chiudilo e riprova.', W / 2, 256, 14, { align: 'center', font: SANS, color: COL.dim });
    }
    const cols = Math.max(1, Math.min(4, raw.length));
    const cw = Math.min(300, (W - 40) / cols - 12);
    raw.slice(0, 4).forEach((p, i) => {
      const x = W / 2 - (cols * (cw + 12) - 12) / 2 + i * (cw + 12);
      const y = 100;
      const n = slots.findIndex((s) => s.connected && s.browserIndex === p.index);
      const s = slots[n];
      const twin = s && s.twinOf !== null;
      g.fillStyle = twin ? 'rgba(120,70,20,0.55)' : 'rgba(22,16,11,0.85)';
      g.beginPath();
      g.roundRect(x, y, cw, 290, 10);
      g.fill();
      g.strokeStyle = twin ? '#ffb36b' : 'rgba(226,184,74,0.7)';
      g.lineWidth = 1.5;
      g.stroke();
      text(g, n >= 0 ? padLabel(n) : `Posizione ${p.index}`, x + 12, y + 24, 17, { color: COL.gold, weight: 'bold', font: SANS });
      text(g, twin ? `COPIA di ${padLabel(s.twinOf!)}: non conta` : 'controller vero', x + cw - 12, y + 24, 12, { align: 'right', color: twin ? '#ffb36b' : COL.good, font: SANS, weight: '700' });
      // nome completo su due righe
      const id = p.id;
      text(g, id.slice(0, 44), x + 12, y + 44, 10.5, { color: COL.dim, font: SANS, maxWidth: cw - 24 });
      if (id.length > 44) text(g, id.slice(44, 88), x + 12, y + 58, 10.5, { color: COL.dim, font: SANS, maxWidth: cw - 24 });
      const std = p.mapping === 'standard';
      text(g, std ? 'Disposizione tasti: standard ✓' : `Disposizione tasti: "${p.mapping || 'sconosciuta'}" ✗ (prova con Chrome)`, x + 12, y + 78, 11.5, { color: std ? COL.good : COL.bad, font: SANS, weight: '600', maxWidth: cw - 24 });
      // tasti
      const bw = (cw - 24 - 5 * 4) / 6;
      SHOW.forEach(([label, b], j) => {
        const bx = x + 12 + (j % 6) * (bw + 4);
        const by = y + 92 + Math.floor(j / 6) * 30;
        const btn = p.buttons[b];
        const v = btn ? btn.value || (btn.pressed ? 1 : 0) : 0;
        g.fillStyle = v > 0.5 ? COL.gold : v > 0.05 ? 'rgba(226,184,74,0.4)' : 'rgba(255,255,255,0.08)';
        g.beginPath();
        g.roundRect(bx, by, bw, 24, 5);
        g.fill();
        text(g, label, bx + bw / 2, by + 13, 11, { color: v > 0.5 ? '#1c1208' : COL.ink, align: 'center', baseline: 'middle', font: SANS, weight: '700' });
      });
      // levette
      for (const [k, ax, ay] of [[0, 0, 1], [1, 2, 3]] as const) {
        const cx = x + cw / 2 + (k ? 50 : -50);
        const cy = y + 232;
        g.strokeStyle = 'rgba(255,255,255,0.3)';
        g.beginPath();
        g.arc(cx, cy, 30, 0, Math.PI * 2);
        g.stroke();
        g.fillStyle = COL.gold;
        g.beginPath();
        g.arc(cx + (p.axes[ax] ?? 0) * 26, cy + (p.axes[ay] ?? 0) * 26, 7, 0, Math.PI * 2);
        g.fill();
        text(g, k ? 'levetta destra' : 'levetta sinistra', cx, cy + 46, 10, { color: COL.dim, align: 'center', font: SANS });
      }
    });
    if (raw.length > 4) text(g, `+ altri ${raw.length - 4} controller`, W - 20, 410, 12, { align: 'right', color: COL.dim, font: SANS });

    // registro delle pressioni (come le legge il gioco, dopo aver tolto i doppioni)
    text(g, 'ULTIMI TASTI LETTI DAL GIOCO', 40, 414, 11, { color: COL.goldDark, font: SANS, weight: '800', spacing: 2 });
    this.log.slice(0, 5).forEach((e, i) => {
      g.save();
      g.globalAlpha = Math.max(0.3, 1 - (this.t - e.t) / 6);
      text(g, e.s, 40 + i * 176, 436, 14, { color: COL.ink, font: SANS, weight: '600' });
      g.restore();
    });
    const twins = slots.filter((s) => s.connected && s.twinOf !== null).length;
    const tip = twins
      ? 'Trovato un controller doppio (di solito Steam o DS4Windows aperti): il gioco lo conta una volta sola.'
      : raw.length >= 2
        ? 'Ogni controller ha il suo numero: nel gioco in 2 ognuno usa il suo.'
        : '';
    if (tip) text(g, tip, W / 2, 466, 13, { color: twins ? '#ffb36b' : COL.good, align: 'center', font: SANS, weight: '600' });
    text(g, 'Per uscire: clic su "Torna al menu", INVIO, oppure tieni premuto OPTIONS', W / 2, H - 62, 11, { color: COL.dim, align: 'center', font: SANS });
    drawButton(g, this.back);
  }
}
