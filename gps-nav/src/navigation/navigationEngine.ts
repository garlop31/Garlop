/**
 * Logique pure du guidage : position sur le tracé, prochaine manœuvre,
 * distance/temps restants, consignes vocales. Sans dépendance React : testable.
 */
import { NAV } from '../config/constants';
import type { Maneuver, Route, TrafficIncident } from '../services/here/types';
import { projectOnLine, type LngLat } from '../utils/geo';
import { spokenDistance } from '../utils/format';

export interface NavProgress {
  snapped: LngLat;
  index: number;
  alongM: number;
  distanceToRouteM: number;
  maneuverIndex: number;
  distanceToManeuverM: number;
  remainingM: number;
  /** Temps restant avec trafic (proportionnel à la durée HERE). */
  remainingS: number;
  eta: Date;
  arrived: boolean;
}

/** Fenêtre de recherche autour de la dernière position connue sur le tracé. */
const WINDOW_BACK = 5;
const WINDOW_AHEAD = 250;

export function computeProgress(route: Route, pos: LngLat, lastIndex: number): NavProgress | null {
  const { coordinates, cumulative } = route;
  let proj = projectOnLine(pos, coordinates, cumulative, lastIndex - WINDOW_BACK, lastIndex + WINDOW_AHEAD);
  if (!proj || proj.distance > NAV.offRouteDistanceM) {
    // On a pu sauter loin (tunnel, GPS perdu) : recherche sur tout le tracé
    const full = projectOnLine(pos, coordinates, cumulative);
    if (full && (!proj || full.distance < proj.distance)) proj = full;
  }
  if (!proj) return null;

  const along = proj.along;
  let maneuverIndex = route.maneuvers.findIndex((m) => m.action !== 'depart' && m.atM > along + 3);
  if (maneuverIndex < 0) maneuverIndex = route.maneuvers.length - 1;
  const m = route.maneuvers[maneuverIndex];
  const remainingM = Math.max(0, route.lengthM - along);
  const remainingS = route.lengthM > 0 ? (route.durationS * remainingM) / route.lengthM : 0;
  const distanceToManeuverM = m ? Math.max(0, m.atM - along) : remainingM;

  return {
    snapped: proj.point,
    index: proj.index,
    alongM: along,
    distanceToRouteM: proj.distance,
    maneuverIndex,
    distanceToManeuverM,
    remainingM,
    remainingS,
    eta: new Date(Date.now() + remainingS * 1000),
    arrived: remainingM < NAV.arrivalDistanceM,
  };
}

export type AnnounceStage = 'far' | 'mid' | 'now';

/** Étape d'annonce correspondant à la distance (selon la vitesse). */
export function stageFor(distanceM: number, speedMs: number | null): AnnounceStage | null {
  const v = speedMs ?? 10;
  const far = v > 22 ? 2000 : 1000; // > 80 km/h : on prévient plus tôt
  const mid = v > 22 ? 700 : 300;
  const now = Math.max(40, v * 4);
  if (distanceM <= now) return 'now';
  if (distanceM <= mid && distanceM > now * 2) return 'mid';
  if (distanceM <= far && distanceM > mid * 1.6) return 'far';
  return null;
}

function lowerFirst(s: string) {
  return s ? s[0].toLowerCase() + s.slice(1) : s;
}

export function maneuverPhrase(m: Maneuver, distanceM: number, stage: AnnounceStage): string {
  const instr = m.instruction || defaultInstruction(m);
  if (m.action === 'arrive') {
    return stage === 'now' ? 'Vous êtes arrivé à destination.' : `Dans ${spokenDistance(distanceM)}, vous arriverez à destination.`;
  }
  if (stage === 'now') return instr;
  return `Dans ${spokenDistance(distanceM)}, ${lowerFirst(instr)}`;
}

export function defaultInstruction(m: Maneuver): string {
  const road = m.roadName ? ` sur ${m.roadName}` : '';
  const dir = m.direction === 'left' ? 'à gauche' : m.direction === 'right' ? 'à droite' : 'tout droit';
  switch (m.action) {
    case 'depart':
      return `Départ${road}`;
    case 'arrive':
      return 'Arrivée à destination';
    case 'turn':
      return `Tournez ${dir}${road}`;
    case 'roundaboutEnter':
    case 'roundaboutExit':
    case 'roundaboutPass':
      return m.exit ? `Au rond-point, prenez la ${m.exit === 1 ? '1re' : `${m.exit}e`} sortie${road}` : `Au rond-point, continuez${road}`;
    case 'keep':
      return `Restez ${dir}${road}`;
    case 'exit':
    case 'ramp':
      return `Prenez la sortie ${dir}${road}`;
    case 'uTurn':
      return 'Faites demi-tour';
    default:
      return `Continuez${road}`;
  }
}

/** Clé stable d'une manœuvre (survit au remplacement du tracé par un tracé équivalent). */
export function maneuverKey(route: Route, m: Maneuver): string {
  const p = route.coordinates[Math.min(m.offset, route.coordinates.length - 1)];
  return p ? `${p[0].toFixed(4)},${p[1].toFixed(4)}:${m.action}` : `${m.offset}`;
}

export interface IncidentOnRoute {
  incident: TrafficIncident;
  atM: number;
}

/** Incidents situés sur le tracé (à moins de 60 m), avec leur position le long du tracé. */
export function incidentsOnRoute(route: Route, incidents: TrafficIncident[]): IncidentOnRoute[] {
  const out: IncidentOnRoute[] = [];
  for (const incident of incidents) {
    const p = projectOnLine(incident.position, route.coordinates, route.cumulative);
    if (p && p.distance <= NAV.incidentMatchDistanceM) out.push({ incident, atM: p.along });
  }
  return out.sort((a, b) => a.atM - b.atM);
}
