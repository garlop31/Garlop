import { createRoot } from 'react-dom/client';
import { html } from './lib/html.js';
import App from './App.js';
import { hydrate, requestPersistence } from './lib/storage.js';

// Avant le premier rendu : restaure les données depuis la copie de secours
// (IndexedDB) si localStorage a été vidé. Ne bloque jamais plus de 1,5 s.
hydrate().finally(() => {
  createRoot(document.getElementById('root')).render(html`<${App} />`);
  requestPersistence();
});

// PWA : le service worker met le shell en cache (ouverture instantanée, installation).
// Il n'est actif qu'en http(s) — pas en file://.
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('SW non enregistré', err));
  });
}
