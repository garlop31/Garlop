import type { LngLat } from '../../utils/geo';

/** Lieu géocodé, prêt pour le calcul d'itinéraire. */
export interface Place {
  id: string;
  title: string;
  subtitle?: string;
  lat: number;
  lng: number;
}

/** Suggestion d'autocomplétion (sans coordonnées : résolue via Lookup au clic). */
export interface Suggestion {
  id: string;
  title: string;
  subtitle?: string;
  distanceM?: number;
}

export type RouteVariant = 'fastest' | 'alternative' | 'noToll' | 'noHighway';

export interface Maneuver {
  action: string;
  direction?: 'left' | 'right' | 'middle';
  severity?: 'light' | 'quite' | 'heavy';
  instruction: string;
  /** Index du point de la polyligne où a lieu la manœuvre. */
  offset: number;
  /** Distance depuis le départ (m). */
  atM: number;
  lengthM: number;
  durationS: number;
  roadName?: string;
  roadNumber?: string;
  exit?: number;
}

export interface Route {
  id: string;
  variant: RouteVariant;
  label: string;
  coordinates: LngLat[];
  cumulative: number[];
  lengthM: number;
  /** Durée AVEC trafic temps réel. */
  durationS: number;
  /** Durée en trafic fluide (sans trafic). */
  baseDurationS: number;
  /** Retard dû au trafic = durationS - baseDurationS. */
  delayS: number;
  maneuvers: Maneuver[];
  fetchedAt: number;
  destination: Place;
}

export type IncidentType =
  | 'accident'
  | 'construction'
  | 'congestion'
  | 'roadClosure'
  | 'laneRestriction'
  | 'disabledVehicle'
  | 'roadHazard'
  | 'weather'
  | 'plannedEvent'
  | 'massTransit'
  | 'other';

export interface TrafficIncident {
  id: string;
  type: IncidentType;
  criticality: 'critical' | 'major' | 'minor' | 'lowImpact';
  summary: string;
  description?: string;
  roadClosed: boolean;
  start?: string;
  end?: string;
  position: LngLat;
  shape: LngLat[];
}

export interface FlowSegment {
  coordinates: LngLat[];
  jamFactor: number;
  speedKmh?: number;
  freeFlowKmh?: number;
  closed: boolean;
}
