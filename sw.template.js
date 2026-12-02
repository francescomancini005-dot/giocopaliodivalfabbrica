// Copia locale del gioco: dopo la prima apertura si apre più in fretta e funziona anche senza rete.
// Ogni pubblicazione ha un suo numero di versione (lo scrive la build al posto di __BUILD__):
// quando cambia, la copia vecchia viene buttata e si scarica quella nuova.
const CACHE = 'palio-__BUILD__';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

const put = (req, res) => {
  if (res && res.ok) {
    const c = res.clone();
    caches.open(CACHE).then((cache) => cache.put(req, c));
  }
  return res;
};

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  // la pagina principale si chiede sempre alla rete (per avere gli aggiornamenti), se manca la rete si usa la copia
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((r) => put(req, r)).catch(() => caches.match(req)));
    return;
  }
  // i file del codice hanno un nome che cambia a ogni versione: si possono tenere per sempre
  if (url.pathname.includes('/assets/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => put(req, r))));
    return;
  }
  // tutto il resto (modelli, texture, stemmi…): subito dalla copia, e intanto si controlla se c'è una versione nuova
  e.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req).then((r) => put(req, r)).catch(() => hit);
      return hit || net;
    }),
  );
});
