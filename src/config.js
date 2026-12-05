/**
 * Réglages techniques de l'application (non modifiables par l'utilisateur).
 * Les préférences utilisateur (clé API, options) sont dans SettingsContext.
 */
export const CONFIG = {
  // Recherche
  DEBOUNCE_MS: 600,          // délai avant la recherche « en direct »
  MIN_QUERY_LENGTH: 3,       // longueur minimale pour la recherche en direct
  MAX_RESULTS: 20,
  REQUEST_TIMEOUT_MS: 7000,

  // Recherche SANS clé API : ordre des fournisseurs de secours.
  // Tous renvoient uniquement des vidéos YouTube (la lecture passe par l'embed YouTube).
  // Les instances publiques disparaissent régulièrement : édite ces listes au besoin.
  FALLBACK_ORDER: ['piped', 'invidious', 'duckduckgo'],
  PIPED_INSTANCES: [
    'https://pipedapi.kavin.rocks',
    'https://api.piped.private.coffee',
    'https://pipedapi.adminforge.de',
  ],
  INVIDIOUS_INSTANCES: [
    'https://yewtu.be',
    'https://inv.nadeko.net',
  ],
  // DuckDuckGo n'autorise pas le CORS : on passe par un proxy CORS public.
  CORS_PROXIES: [
    'https://api.allorigins.win/raw?url=',
    'https://corsproxy.io/?url=',
  ],

  // Lecteur
  SKIP_BACK_RESTART_AFTER_S: 3,  // « précédent » relance le titre s'il est lu depuis plus de 3 s
  SEEK_STEP_S: 10,
};
