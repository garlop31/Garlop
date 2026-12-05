/** Réglages techniques centralisés (durées de cache, seuils de navigation…). */
export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

export const CACHE_TTL = {
  autocomplete: 1 * DAY,
  lookup: 30 * DAY,
  revgeocode: 7 * DAY,
  route: 2 * MIN,
  homeEta: 5 * MIN,
  trafficFlow: 2 * MIN,
  trafficIncidents: 5 * MIN,
  keyCheck: 1 * DAY,
};

export const SEARCH = {
  minChars: 3,
  debounceMs: 350,
  limit: 6,
};

export const TRAFFIC = {
  /** En dessous de ce zoom, on ne demande pas le trafic (zone trop grande). */
  minZoomFlow: 12,
  minZoomIncidents: 10,
  /** Taille max de la zone demandée, en degrés (lat ou lng). */
  maxSpanDeg: 0.6,
  /** Grille d'alignement des bbox pour réutiliser le cache. */
  gridDeg: 0.05,
  debounceMs: 1200,
  /** Pendant la navigation : rafraîchissement des incidents sur le trajet. */
  corridorRefreshMs: 3 * MIN,
  corridorAheadM: 15_000,
};

export const NAV = {
  offRouteDistanceM: 50,
  offRouteConsecutiveFixes: 3,
  rerouteCooldownMs: 10_000,
  arrivalDistanceM: 30,
  /** Vérification périodique d'un trajet plus rapide (trafic). */
  fasterRouteCheckMs: 3 * MIN,
  /** Gain minimal pour basculer sur un trajet plus rapide. */
  fasterRouteMinGainS: 120,
  incidentAlertDistanceM: 1500,
  incidentMatchDistanceM: 60,
};
