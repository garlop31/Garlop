/**
 * HERE Routing API v8, trafic temps réel intégré :
 * departureTime = maintenant → la durée renvoyée (summary.duration) tient compte
 * du trafic actuel ; summary.baseDuration donne la durée en trafic fluide.
 * Le retard trafic est la différence des deux.
 */
import { CACHE_TTL } from '../../config/constants';
import { cumulativeDistances, haversine, projectOnLine, type LngLat } from '../../utils/geo';
import { decodeFlexiblePolyline } from '../../utils/flexiblePolyline';
import { TtlCache } from '../cache/cache';
import { hereGet } from '../http/hereClient';
import type { Maneuver, Place, Route, RouteVariant } from './types';

interface HereAction {
  action: string;
  duration: number;
  length: number;
  offset: number;
  instruction?: string;
  direction?: 'left' | 'right' | 'middle';
  severity?: 'light' | 'quite' | 'heavy';
  exit?: number;
  nextRoad?: { name?: { value: string }[]; number?: { value: string }[] };
}
interface HereSection {
  polyline: string;
  summary: { duration: number; length: number; baseDuration?: number; typicalDuration?: number };
  actions?: HereAction[];
  turnByTurnActions?: HereAction[];
}
interface HereRoutesResponse {
  routes: { id: string; sections: HereSection[] }[];
  notices?: { title: string; code: string }[];
}

export interface RouteRequest {
  origin: { lat: number; lng: number; headingDeg?: number | null };
  destination: Place;
  variant: Exclude<RouteVariant, 'alternative'>;
  alternatives?: number;
}

const routeCache = new TtlCache<Route[]>({ namespace: 'routes', ttlMs: CACHE_TTL.route, maxEntries: 30 });

const LABELS: Record<RouteVariant, string> = {
  fastest: 'Le plus rapide',
  alternative: 'Alternative',
  noToll: 'Sans péage',
  noHighway: 'Sans autoroute',
};

const AVOID: Partial<Record<RouteVariant, string>> = {
  noToll: 'tollRoad',
  noHighway: 'controlledAccessHighway',
};

function parseRoute(raw: HereRoutesResponse['routes'][number], variant: RouteVariant, destination: Place): Route {
  const coordinates: LngLat[] = [];
  const maneuvers: Maneuver[] = [];
  let lengthM = 0;
  let durationS = 0;
  let baseDurationS = 0;

  for (const section of raw.sections) {
    const pointOffset = coordinates.length > 0 ? coordinates.length - 1 : 0;
    const pts = decodeFlexiblePolyline(section.polyline);
    // Les sections se touchent : on évite de dupliquer le point de jonction
    coordinates.push(...(coordinates.length > 0 ? pts.slice(1) : pts));
    lengthM += section.summary.length;
    durationS += section.summary.duration;
    baseDurationS += section.summary.baseDuration ?? section.summary.duration;

    // Nom de la prochaine route : dans turnByTurnActions, indexé par offset
    const roads = new Map<number, HereAction['nextRoad']>();
    for (const t of section.turnByTurnActions ?? []) if (t.nextRoad) roads.set(t.offset, t.nextRoad);

    for (const a of section.actions ?? section.turnByTurnActions ?? []) {
      const road = a.nextRoad ?? roads.get(a.offset);
      maneuvers.push({
        action: a.action,
        direction: a.direction,
        severity: a.severity,
        instruction: a.instruction ?? '',
        offset: a.offset + pointOffset,
        atM: 0,
        lengthM: a.length,
        durationS: a.duration,
        roadName: road?.name?.[0]?.value,
        roadNumber: road?.number?.[0]?.value,
        exit: a.exit,
      });
    }
  }

  const cumulative = cumulativeDistances(coordinates);
  for (const m of maneuvers) m.atM = cumulative[Math.min(m.offset, cumulative.length - 1)] ?? 0;

  return {
    id: `${variant}:${raw.id}`,
    variant,
    label: LABELS[variant],
    coordinates,
    cumulative,
    lengthM,
    durationS,
    baseDurationS,
    delayS: Math.max(0, durationS - baseDurationS),
    maneuvers,
    fetchedAt: Date.now(),
    destination,
  };
}

const r4 = (v: number) => v.toFixed(4); // ~10 m

export async function fetchRoutes(req: RouteRequest, { useCache = true } = {}): Promise<Route[]> {
  const { origin, destination, variant, alternatives = 0 } = req;
  let originParam = `${origin.lat},${origin.lng}`;
  // Cap de départ : évite les demi-tours au démarrage et lors d'un recalcul en roulant
  if (origin.headingDeg != null && Number.isFinite(origin.headingDeg)) {
    originParam += `;course=${Math.round(origin.headingDeg)}`;
  }
  const params = {
    transportMode: 'car',
    origin: originParam,
    destination: `${destination.lat},${destination.lng}`,
    // Trafic temps réel : départ maintenant (équivalent de departureTime=now)
    departureTime: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    return: 'polyline,summary,actions,instructions,turnByTurnActions',
    lang: 'fr-FR',
    units: 'metric',
    alternatives: alternatives || undefined,
    'avoid[features]': AVOID[variant],
  };

  const fetcher = async () => {
    const data = await hereGet<HereRoutesResponse>('routing', 'https://router.hereapi.com/v8/routes', params);
    if (!data.routes?.length) {
      const notice = data.notices?.[0]?.title;
      throw new Error(notice ? `Aucun itinéraire : ${notice}` : 'Aucun itinéraire trouvé.');
    }
    return data.routes.map((r, i) => parseRoute(r, i === 0 ? variant : 'alternative', destination));
  };

  if (!useCache) return fetcher();
  const key = [r4(origin.lat), r4(origin.lng), r4(destination.lat), r4(destination.lng), variant, alternatives].join('|');
  return routeCache.getOrFetch(key, fetcher);
}

/** Deux tracés sont-ils (quasi) identiques ? Échantillonne le tracé B sur le tracé A. */
export function sameGeometry(a: Route, b: Route, toleranceM = 40): boolean {
  if (Math.abs(a.lengthM - b.lengthM) / Math.max(a.lengthM, 1) > 0.03) return false;
  for (const f of [0.2, 0.4, 0.6, 0.8]) {
    const idx = Math.floor(f * (b.coordinates.length - 1));
    const p = projectOnLine(b.coordinates[idx], a.coordinates, a.cumulative);
    if (!p || p.distance > toleranceM) return false;
  }
  return true;
}

/**
 * Comparatif : le plus rapide (+ 1 alternative), sans péage, sans autoroute.
 * 3 requêtes en parallèle ; les doublons de tracé sont fusionnés.
 */
export async function fetchRouteOptions(
  origin: RouteRequest['origin'],
  destination: Place,
): Promise<{ routes: Route[]; errors: unknown[] }> {
  const settled = await Promise.allSettled([
    fetchRoutes({ origin, destination, variant: 'fastest', alternatives: 1 }),
    fetchRoutes({ origin, destination, variant: 'noToll' }),
    fetchRoutes({ origin, destination, variant: 'noHighway' }),
  ]);
  const errors: unknown[] = [];
  const out: Route[] = [];
  for (const s of settled) {
    if (s.status === 'rejected') {
      errors.push(s.reason);
      continue;
    }
    for (const r of s.value) {
      const dup = out.find((o) => sameGeometry(o, r));
      if (dup) {
        // Même tracé : on garde le premier et on note la qualité supplémentaire
        if (r.variant === 'noToll' && !dup.label.includes('sans péage')) dup.label += ' · sans péage';
        if (r.variant === 'noHighway' && !dup.label.includes('sans autoroute')) dup.label += ' · sans autoroute';
        continue;
      }
      out.push(r);
    }
  }
  if (!out.length) throw errors[0] ?? new Error('Aucun itinéraire trouvé.');
  out.sort((a, b) => (a.variant === 'fastest' ? -1 : b.variant === 'fastest' ? 1 : a.durationS - b.durationS));
  return { routes: out, errors };
}

const homeCache = new TtlCache<Route>({ namespace: 'homeEta', ttlMs: CACHE_TTL.homeEta, maxEntries: 5 });

/** Temps vers un favori (une seule requête, origine arrondie à ~1 km, cache 5 min). */
export async function etaTo(origin: { lat: number; lng: number }, destination: Place): Promise<Route | null> {
  if (haversine([origin.lng, origin.lat], [destination.lng, destination.lat]) < 150) return null;
  const key = `${origin.lat.toFixed(2)}|${origin.lng.toFixed(2)}|${destination.id}`;
  return homeCache.getOrFetch(key, async () => {
    const [r] = await fetchRoutes({ origin, destination, variant: 'fastest' }, { useCache: false });
    return r;
  });
}
