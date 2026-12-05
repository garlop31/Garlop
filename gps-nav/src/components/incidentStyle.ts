import type { IncidentType, TrafficIncident } from '../services/here/types';
import type { IconName } from './RoundButton';

export const INCIDENT_ICONS: Record<IncidentType, IconName> = {
  accident: 'car-emergency',
  construction: 'traffic-cone',
  congestion: 'car-clock',
  roadClosure: 'cancel',
  laneRestriction: 'road-variant',
  disabledVehicle: 'car-brake-alert',
  roadHazard: 'alert',
  weather: 'weather-pouring',
  plannedEvent: 'calendar-star',
  massTransit: 'bus',
  other: 'alert-circle',
};

export function incidentColor(i: Pick<TrafficIncident, 'criticality' | 'roadClosed'>): string {
  if (i.roadClosed || i.criticality === 'critical') return '#ff4d5e';
  if (i.criticality === 'major') return '#ff7a1a';
  return '#ffb020';
}
