// Sensazione della mira, uguale in tutte le prove.
// 1) Il mirino segue il ritmo del galoppo: a ogni falcata c'è un attimo di "volo" in cui quasi si ferma.
// 2) Tenendo premuto W (o RESPIRA sul telefono) si trattiene il respiro: il tremolio cala,
//    ma il respiro dura poco: finito quello, il braccio trema di più.
export const BREATH_TIME = 1.8; // secondi (veri) di respiro trattenuto

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class AimFeel {
  focus = 0; // 0…1: quanto si è concentrati
  breath = 1; // 0…1: respiro rimasto
  out = false; // respiro finito mentre si tiene premuto
  env = 1; // tremolio dovuto alla falcata (0.3 nel momento di calma)
  bob = 0; // su e giù della falcata (0 nel momento di calma)
  calmNow = false; // momento buono per colpire
  mul = 1; // moltiplicatore finale del tremolio

  update(dt: number, hold: boolean, phase: number, calmPhase: number): void {
    if (hold && this.breath > 0) {
      this.breath = Math.max(0, this.breath - dt / BREATH_TIME);
      this.focus = Math.min(1, this.focus + dt * 2.5);
    } else {
      this.focus = Math.max(0, this.focus - dt * 3);
      if (!hold) this.breath = Math.min(1, this.breath + dt * 0.2);
    }
    this.out = hold && this.breath <= 0;
    const x = Math.abs(((((phase - calmPhase) % 1) + 1.5) % 1) - 0.5); // distanza dal momento di calma (0…0.5)
    this.env = 0.3 + 0.7 * smooth(0.05, 0.2, x);
    this.bob = (1 - Math.cos(2 * Math.PI * x)) / 2;
    this.calmNow = x < 0.1;
    this.mul = this.env * (1 - 0.55 * this.focus) * (this.out ? 1.45 : 1);
  }
}

/** Barra del respiro e indicatore del ritmo, disegnati sotto il mirino. */
export function drawAimFeel(g: CanvasRenderingContext2D, f: AimFeel, x: number, y: number, touch: boolean, font: string): void {
  g.save();
  g.fillStyle = 'rgba(25,16,8,0.7)';
  g.beginPath();
  g.roundRect(x - 110, y - 10, 220, 20, 8);
  g.fill();
  g.fillStyle = f.out ? '#e53935' : f.focus > 0.1 ? '#7fd3ff' : 'rgba(127,211,255,0.55)';
  g.fillRect(x - 104, y - 5, 208 * f.breath, 10);
  g.font = `bold 12px ${font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  g.fillText(f.out ? 'Respiro finito: il braccio trema!' : touch ? 'Tieni RESPIRA per fermare il braccio' : 'Tieni W per trattenere il respiro', x, y + 1);
  g.restore();
}
