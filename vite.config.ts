import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Crea il service worker (da sw.template.js) con il numero di versione della build:
 * così, a ogni pubblicazione, i telefoni scaricano gli aggiornamenti.
 */
function swVersion(): Plugin {
  return {
    name: 'palio-sw-version',
    apply: 'build',
    generateBundle() {
      const version = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
      const source = readFileSync(resolve(import.meta.dirname, 'sw.template.js'), 'utf8').replace("'palio-__BUILD__'", `'palio-${version}'`);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

// base './' = il gioco funziona da qualsiasi cartella o hosting statico
export default defineConfig({
  base: './',
  server: { host: true, port: 5173 },
  plugins: [swVersion()],
  define: { __VERSIONE__: JSON.stringify(new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date())) },
});
