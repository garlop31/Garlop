/**
 * Compteur local de transactions HERE, par service et par mois.
 * C'est une ESTIMATION : la référence reste le tableau de bord HERE
 * (platform.here.com > Usage). Les tuiles de carte sont chargées par le moteur
 * natif : leur nombre est estimé à partir des mouvements de la carte.
 */
import { ENV } from '../../config/env';
import { debouncedWriter, readJSON, writeJSON } from './storage';

export type HereService =
  | 'autocomplete'
  | 'lookup'
  | 'revgeocode'
  | 'routing'
  | 'trafficFlow'
  | 'trafficIncidents'
  | 'mapTiles'
  | 'keyCheck';

export const SERVICE_LABELS: Record<HereService, string> = {
  autocomplete: 'Autocomplétion',
  lookup: 'Détails de lieu',
  revgeocode: 'Géocodage inverse',
  routing: 'Itinéraires',
  trafficFlow: 'Trafic (fluidité)',
  trafficIncidents: 'Trafic (incidents)',
  mapTiles: 'Tuiles de carte (estim.)',
  keyCheck: 'Vérification de clé',
};

export interface QuotaSnapshot {
  month: string;
  counts: Partial<Record<HereService, number>>;
  cacheHits: number;
  total: number;
  projected: number;
  limit: number;
  percent: number;
  projectedPercent: number;
}

const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

let month = monthKey();
let counts: Partial<Record<HereService, number>> = {};
let cacheHits = 0;
let loaded = false;
const listeners = new Set<() => void>();
let persist = debouncedWriter(`quota.${month}`);

async function ensureLoaded() {
  if (loaded) return;
  const saved = await readJSON<{ counts: typeof counts; cacheHits: number }>(`quota.${month}`, {
    counts: {},
    cacheHits: 0,
  });
  // Fusionne avec ce qui a été compté avant la fin du chargement.
  for (const [k, v] of Object.entries(saved.counts)) {
    counts[k as HereService] = (counts[k as HereService] ?? 0) + (v ?? 0);
  }
  cacheHits += saved.cacheHits;
  loaded = true;
  emit();
}
void ensureLoaded();

function rollMonth() {
  const now = monthKey();
  if (now !== month) {
    month = now;
    counts = {};
    cacheHits = 0;
    persist = debouncedWriter(`quota.${month}`);
  }
}

function emit() {
  persist({ counts, cacheHits });
  listeners.forEach((l) => l());
}

export const quota = {
  record(service: HereService, n = 1) {
    rollMonth();
    counts[service] = (counts[service] ?? 0) + n;
    emit();
  },
  recordCacheHit() {
    rollMonth();
    cacheHits += 1;
    emit();
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
  snapshot(now = new Date()): QuotaSnapshot {
    rollMonth();
    const total = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0);
    const day = now.getDate() - 1 + now.getHours() / 24;
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const projected = day > 0.5 ? (total / day) * daysInMonth : total;
    return {
      month,
      counts: { ...counts },
      cacheHits,
      total,
      projected,
      limit: ENV.monthlyQuota,
      percent: (total / ENV.monthlyQuota) * 100,
      projectedPercent: (projected / ENV.monthlyQuota) * 100,
    };
  },
  async reset() {
    counts = {};
    cacheHits = 0;
    await writeJSON(`quota.${month}`, { counts, cacheHits });
    listeners.forEach((l) => l());
  },
};
