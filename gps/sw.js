/* Service worker de Garlop GPS (version web), portée : /Garlop/gps/
 *
 * - Page d'accueil : réseau d'abord (pour recevoir les mises à jour), cache si hors ligne.
 * - Fichiers de l'app (JS/CSS/polices/icônes, noms versionnés) : cache d'abord.
 * - API et tuiles HERE : jamais interceptées (toujours le réseau, pas de données périmées).
 * BUILD est remplacé à chaque déploiement par le script deploy:web.
 */
const BUILD = '202612052115';
const CACHE = `gps-${BUILD}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => Promise.all(['./', './manifest.json', './icons/icon-192.png'].map((u) => c.add(u).catch(() => null))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('gps-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // HERE, etc. : réseau direct

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./', copy));
          return res;
        })
        .catch(() => caches.match('./').then((r) => r || new Response('Hors ligne', { status: 503 }))),
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
