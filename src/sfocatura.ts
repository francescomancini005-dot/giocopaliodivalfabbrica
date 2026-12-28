// (Copiato senza modifiche dal Palio de Bastioli.)
// Lo sfondo sfocato del rallentatore quando non c'è la grafica Ultra: un velo del browser sopra la scena 3D e sotto
// le scritte, trasparente al centro. Un riquadro per giocatore, così sfoca solo chi sta cambiando.
export class Sfocatura {
  private readonly veli: HTMLElement[];

  constructor(n: number) {
    const sopra = document.getElementById('ui')!;
    this.veli = Array.from({ length: n }, (_, i) => {
      const d = document.createElement('div');
      const maschera = 'radial-gradient(ellipse 52% 62% at 50% 50%, transparent 45%, #000 100%)';
      d.style.cssText = `position:absolute;top:0;height:100%;left:${(i * 100) / n}%;width:${100 / n}%;pointer-events:none;display:none;`;
      for (const p of ['backdrop-filter', '-webkit-backdrop-filter']) d.style.setProperty(p, 'blur(6px)');
      for (const p of ['mask-image', '-webkit-mask-image']) d.style.setProperty(p, maschera);
      sopra.before(d);
      return d;
    });
  }

  /** Quanto si vede il velo di ogni giocatore (0…1). */
  mostra(quanto: number[]): void {
    this.veli.forEach((d, i) => {
      const k = quanto[i];
      d.style.display = k > 0.02 ? 'block' : 'none';
      d.style.opacity = k.toFixed(2);
    });
  }

  rimuovi(): void {
    for (const d of this.veli) d.remove();
  }
}
