// Preso dal Palio de Bastioli.
/**
 * Con quanti pixel disegnare la prossima prova, se in quella appena finita un fotogramma durava "media" secondi invece di
 * 1/60. I pixel crescono col quadrato della risoluzione; si scende al massimo di 0,2 per volta, mai sotto "minimo".
 */
export function risoluzioneDopo(ora: number, media: number, minimo: number): number {
  const serve = ora * Math.sqrt(1 / 60 / media);
  return Math.max(minimo, Math.round(Math.min(ora, Math.max(ora - 0.2, serve)) * 100) / 100);
}
