/* Service worker d'Onde.
 *
 * - Shell de l'app (HTML/CSS/JS locaux) : préchargé, servi depuis le cache puis
 *   mis à jour en arrière-plan (stale-while-revalidate).
 * - React & co (esm.sh, versions figées) : cache-first, remplis au premier chargement.
 * - Tout le reste (YouTube, API de recherche, miniatures, proxys) : jamais
 *   intercepté, on laisse passer le réseau.
 *
 * Penser à incrémenter VERSION à chaque déploiement pour renouveler le cache.
 */
const VERSION = 'v7';
const SHELL_CACHE = `onde-shell-${VERSION}`;
const RUNTIME_CACHE = `onde-runtime-${VERSION}`;

/** Sous-dossiers servis par d'autres applications : jamais interceptés par Onde. */
const OTHER_APPS = ['gps/', 'gps-nav/'];

const SHELL_FILES = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './src/main.js',
  './src/App.js',
  './src/config.js',
  './src/lib/html.js',
  './src/lib/utils.js',
  './src/lib/storage.js',
  './src/lib/backupFile.js',
  './src/lib/search.js',
  './src/lib/music.js',
  './src/lib/resolve.js',
  './src/lib/taste.js',
  './src/lib/autoPlaylists.js',
  './src/lib/themes.js',
  './src/lib/audioTags.js',
  './src/lib/files.js',
  './src/lib/localPlayer.js',
  './src/lib/youtubeApi.js',
  './src/lib/mediaSession.js',
  './src/lib/silence.js',
  './src/hooks/useDebounce.js',
  './src/hooks/useWakeLock.js',
  './src/context/SettingsContext.js',
  './src/context/ToastContext.js',
  './src/context/UIContext.js',
  './src/context/PlaylistsContext.js',
  './src/context/PlayerContext.js',
  './src/context/HistoryContext.js',
  './src/context/DiscoverContext.js',
  './src/context/LibraryContext.js',
  './src/components/Icons.js',
  './src/components/Music.js',
  './src/components/Sheet.js',
  './src/components/Dialogs.js',
  './src/components/SearchBar.js',
  './src/components/ResultCard.js',
  './src/components/TabBar.js',
  './src/components/SortableList.js',
  './src/components/Dock.js',
  './src/components/AddToPlaylistSheet.js',
  './src/components/SettingsSheet.js',
  './src/components/DataSection.js',
  './src/pages/SearchPage.js',
  './src/pages/PlaylistsPage.js',
  './src/pages/DiscoverPage.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      // addAll échoue en bloc : on ajoute fichier par fichier pour ne pas tout perdre.
      .then((cache) => Promise.all(SHELL_FILES.map((f) => cache.add(f).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith('onde-') && k !== SHELL_CACHE && k !== RUNTIME_CACHE)
            .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 0) Les autres applis du même site (ex. /gps/) ont leur propre service worker.
  const scopePath = new URL(self.registration.scope).pathname;
  const inOnde = url.pathname.startsWith(scopePath) && !OTHER_APPS.some((p) => url.pathname.startsWith(scopePath + p));
  if (url.origin === self.location.origin && !inOnde) return;

  // 1) Même origine : stale-while-revalidate.
  if (url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(req));
    return;
  }

  // 2) Modules esm.sh (versions figées) : cache-first.
  if (url.hostname === 'esm.sh') {
    event.respondWith(cacheFirst(req));
    return;
  }

  // 3) Le reste passe directement par le réseau.
});

async function staleWhileRevalidate(req) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
  const network = fetch(req)
    .then((res) => {
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    })
    .catch(() => null);

  if (cached) return cached;
  const res = await network;
  if (res) return res;
  // Navigation hors ligne : on retombe sur la page d'accueil en cache.
  if (req.mode === 'navigate') {
    const home = await cache.match('./index.html');
    if (home) return home;
  }
  return new Response('Hors ligne', { status: 503, statusText: 'Hors ligne' });
}

async function cacheFirst(req) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(req);
  if (cached) return cached;
  const res = await fetch(req);
  if (res && res.ok) cache.put(req, res.clone());
  return res;
}
