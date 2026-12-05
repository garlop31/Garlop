/**
 * HERE Traffic API v7 : fluidité (flow) et incidents, uniquement sur une zone
 * donnée (bbox de la vue visible ou du trajet à venir), mise en cache.
 */
import { CACHE_TTL } from '../../config/constants';
import type { Bounds, LngLat } from '../../utils/geo';
import { TtlCache } from '../cache/cache';
import { HereError, hereGet } from '../http/hereClient';
import type { FlowSegment, IncidentType, TrafficIncident } from './types';

interface Shape {
  links?: { points: { lat: number; lng: number }[] }[];
}
interface FlowResponse {
  results?: {
    location?: { shape?: Shape };
    currentFlow?: { speed?: number; freeFlow?: number; jamFactor?: number; traversability?: string };
  }[];
}
interface IncidentsResponse {
  results?: {
    location?: { shape?: Shape };
    incidentDetails?: {
      id: string;
      type?: string;
      criticality?: string;
      roadClosed?: boolean;
      description?: { value: string };
      summary?: { value: string };
      startTime?: string;
      endTime?: string;
    };
  }[];
}

const flowCache = new TtlCache<FlowSegment[]>({ namespace: 'flow', ttlMs: CACHE_TTL.trafficFlow, maxEntries: 12 });
const incidentCache = new TtlCache<TrafficIncident[]>({ namespace: 'incidents', ttlMs: CACHE_TTL.trafficIncidents, maxEntries: 20 });

const bboxParam = (b: Bounds) => `bbox:${b.map((v) => v.toFixed(4)).join(',')}`;

function shapeToLines(shape?: Shape): LngLat[][] {
  return (shape?.links ?? []).map((l) => l.points.map((p) => [p.lng, p.lat] as LngLat)).filter((l) => l.length >= 2);
}

export async function fetchFlow(bounds: Bounds, signal?: AbortSignal): Promise<FlowSegment[]> {
  return flowCache.getOrFetch(bboxParam(bounds), async () => {
    const data = await hereGet<FlowResponse>(
      'trafficFlow',
      'https://data.traffic.hereapi.com/v7/flow',
      { in: bboxParam(bounds), locationReferencing: 'shape' },
      { signal, timeoutMs: 15_000 },
    );
    const out: FlowSegment[] = [];
    for (const r of data.results ?? []) {
      const f = r.currentFlow ?? {};
      for (const line of shapeToLines(r.location?.shape)) {
        out.push({
          coordinates: line,
          jamFactor: f.jamFactor ?? 0,
          speedKmh: f.speed != null ? f.speed * 3.6 : undefined,
          freeFlowKmh: f.freeFlow != null ? f.freeFlow * 3.6 : undefined,
          closed: f.traversability === 'closed',
        });
      }
    }
    return out;
  });
}

const KNOWN_TYPES: IncidentType[] = [
  'accident', 'construction', 'congestion', 'roadClosure', 'laneRestriction', 'disabledVehicle',
  'roadHazard', 'weather', 'plannedEvent', 'massTransit',
];

export async function fetchIncidents(bounds: Bounds, signal?: AbortSignal): Promise<TrafficIncident[]> {
  return incidentCache.getOrFetch(bboxParam(bounds), async () => {
    const base = { in: bboxParam(bounds), locationReferencing: 'shape' };
    let data: IncidentsResponse;
    try {
      data = await hereGet<IncidentsResponse>('trafficIncidents', 'https://data.traffic.hereapi.com/v7/incidents', { ...base, lang: 'fr-FR' }, { signal });
    } catch (e) {
      // Si la langue n'est pas acceptée, on retente sans
      if (e instanceof HereError && e.kind === 'bad_request') {
        data = await hereGet<IncidentsResponse>('trafficIncidents', 'https://data.traffic.hereapi.com/v7/incidents', base, { signal });
      } else throw e;
    }
    const out: TrafficIncident[] = [];
    for (const r of data.results ?? []) {
      const d = r.incidentDetails;
      if (!d?.id) continue;
      const lines = shapeToLines(r.location?.shape);
      const shape = lines.flat();
      if (!shape.length) continue;
      const type = (KNOWN_TYPES as string[]).includes(d.type ?? '') ? (d.type as IncidentType) : 'other';
      out.push({
        id: d.id,
        type: d.roadClosed && type === 'other' ? 'roadClosure' : type,
        criticality: (d.criticality as TrafficIncident['criticality']) ?? 'minor',
        summary: d.summary?.value ?? d.description?.value ?? INCIDENT_LABELS[type],
        description: d.description?.value,
        roadClosed: !!d.roadClosed,
        start: d.startTime,
        end: d.endTime,
        position: shape[0],
        shape,
      });
    }
    return out;
  });
}

export const INCIDENT_LABELS: Record<IncidentType, string> = {
  accident: 'Accident',
  construction: 'Travaux',
  congestion: 'Bouchon',
  roadClosure: 'Route fermée',
  laneRestriction: 'Voie fermée',
  disabledVehicle: 'Véhicule en panne',
  roadHazard: 'Danger',
  weather: 'Météo',
  plannedEvent: 'Événement',
  massTransit: 'Transports',
  other: 'Incident',
};
