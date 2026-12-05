/**
 * Hook de navigation turn-by-turn : suit la position, annonce les consignes,
 * recalcule si on sort du tracé, cherche périodiquement un trajet plus rapide
 * (trafic temps réel) et prévient à l'approche des incidents.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NAV, TRAFFIC } from '../config/constants';
import { useLocation } from '../providers/LocationProvider';
import { useSettings } from '../providers/SettingsProvider';
import { useTraffic } from '../providers/TrafficProvider';
import { errorMessage } from '../services/http/hereClient';
import { fetchRoutes, sameGeometry } from '../services/here/routingService';
import { INCIDENT_LABELS } from '../services/here/trafficService';
import type { Route, TrafficIncident } from '../services/here/types';
import { speech } from '../services/speech/speechService';
import { formatClock, spokenDistance, spokenDuration } from '../utils/format';
import { sliceByDistance } from '../utils/geo';
import {
  computeProgress,
  incidentsOnRoute,
  maneuverKey,
  maneuverPhrase,
  stageFor,
  type NavProgress,
} from './navigationEngine';

export interface FasterRouteOffer {
  route: Route;
  gainS: number;
}

export interface IncidentAlert {
  incident: TrafficIncident;
  distanceM: number;
}

export function useNavigation(initialRoute: Route) {
  const { position, setPrecision } = useLocation();
  const { settings } = useSettings();
  const { corridorIncidents, setCorridor } = useTraffic();

  const [route, setRoute] = useState<Route>(initialRoute);
  const [progress, setProgress] = useState<NavProgress | null>(null);
  const [rerouting, setRerouting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [offer, setOffer] = useState<FasterRouteOffer | null>(null);
  const [alert, setAlert] = useState<IncidentAlert | null>(null);

  const lastIndex = useRef(0);
  const offRouteCount = useRef(0);
  const lastReroute = useRef(0);
  const announced = useRef(new Set<string>());
  const alerted = useRef(new Set<string>());
  const progressRef = useRef<NavProgress | null>(null);
  const positionRef = useRef(position);
  positionRef.current = position;
  const routeRef = useRef(route);
  routeRef.current = route;

  // GPS haute précision pendant la navigation
  useEffect(() => {
    setPrecision('navigation');
    return () => {
      setPrecision('normal');
      setCorridor(null);
      speech.stop();
    };
  }, [setPrecision, setCorridor]);

  // Annonce de départ
  useEffect(() => {
    const eta = new Date(Date.now() + initialRoute.durationS * 1000);
    speech.say(`C'est parti. ${spokenDuration(initialRoute.durationS)} de trajet, arrivée prévue à ${formatClock(eta)}.`);
  }, [initialRoute]);

  const replaceRoute = useCallback((next: Route) => {
    lastIndex.current = 0;
    offRouteCount.current = 0;
    setRoute(next);
    setOffer(null);
  }, []);

  const reroute = useCallback(
    async (reason: 'offRoute' | 'manual') => {
      const pos = positionRef.current;
      if (!pos || Date.now() - lastReroute.current < NAV.rerouteCooldownMs) return;
      lastReroute.current = Date.now();
      setRerouting(true);
      if (reason === 'offRoute') speech.say('Recalcul de l’itinéraire.', { interrupt: true });
      try {
        const [next] = await fetchRoutes(
          { origin: { lat: pos.lat, lng: pos.lng, headingDeg: pos.heading }, destination: routeRef.current.destination, variant: 'fastest' },
          { useCache: false },
        );
        replaceRoute(next);
        setNotice(null);
      } catch (e) {
        setNotice(`Recalcul impossible : ${errorMessage(e)}`);
      } finally {
        setRerouting(false);
      }
    },
    [replaceRoute],
  );

  // Incidents sur le tracé (recalculés quand le tracé ou les incidents changent)
  const routeIncidents = useMemo(() => incidentsOnRoute(route, corridorIncidents), [route, corridorIncidents]);

  // À chaque position GPS
  useEffect(() => {
    if (!position) return;
    const p = computeProgress(route, [position.lng, position.lat], lastIndex.current);
    if (!p) return;
    lastIndex.current = p.index;
    progressRef.current = p;
    setProgress(p);

    // Hors trajet ? (on ignore les positions trop imprécises)
    const precise = (position.accuracy ?? 0) < 60;
    if (precise && p.distanceToRouteM > NAV.offRouteDistanceM) {
      offRouteCount.current += 1;
      if (offRouteCount.current >= NAV.offRouteConsecutiveFixes) {
        offRouteCount.current = 0;
        void reroute('offRoute');
        return;
      }
    } else {
      offRouteCount.current = 0;
    }

    // Consignes vocales
    const m = route.maneuvers[p.maneuverIndex];
    if (m) {
      const stage = stageFor(p.distanceToManeuverM, position.speed);
      if (stage) {
        const k = `${maneuverKey(route, m)}:${stage}`;
        if (!announced.current.has(k)) {
          announced.current.add(k);
          // Une annonce « maintenant » rend les étapes précédentes inutiles
          if (stage === 'now') {
            announced.current.add(`${maneuverKey(route, m)}:mid`);
            announced.current.add(`${maneuverKey(route, m)}:far`);
          }
          speech.say(maneuverPhrase(m, p.distanceToManeuverM, stage), { interrupt: stage === 'now' });
        }
      }
    }

    // Alerte à l'approche d'un incident
    if (settings.incidentAlerts) {
      const ahead = routeIncidents.find((ri) => ri.atM > p.alongM && ri.atM - p.alongM < NAV.incidentAlertDistanceM);
      if (ahead) {
        const d = ahead.atM - p.alongM;
        setAlert({ incident: ahead.incident, distanceM: d });
        if (!alerted.current.has(ahead.incident.id)) {
          alerted.current.add(ahead.incident.id);
          const label = INCIDENT_LABELS[ahead.incident.type].toLowerCase();
          speech.say(`Attention, ${label} signalé dans ${spokenDistance(d)}.`);
        }
      } else {
        setAlert(null);
      }
    }

    // Couloir de trafic : les 15 prochains kilomètres
    setCorridor(sliceByDistance(route.coordinates, route.cumulative, p.alongM, p.alongM + TRAFFIC.corridorAheadM));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, route]);

  // Recherche périodique d'un trajet plus rapide (trafic temps réel)
  useEffect(() => {
    const id = setInterval(async () => {
      const pos = positionRef.current;
      const cur = progressRef.current;
      const r = routeRef.current;
      if (!pos || !cur || cur.remainingM < 2000) return;
      try {
        const [fresh] = await fetchRoutes(
          { origin: { lat: pos.lat, lng: pos.lng, headingDeg: pos.heading }, destination: r.destination, variant: 'fastest' },
          { useCache: false },
        );
        // Tracé restant actuel, pour comparer à géométrie égale
        const remainingCoords = sliceByDistance(r.coordinates, r.cumulative, cur.alongM, r.lengthM);
        const remaining: Route = {
          ...r,
          coordinates: remainingCoords,
          cumulative: r.cumulative.filter((d) => d >= cur.alongM && d <= r.lengthM).map((d) => d - cur.alongM),
          lengthM: cur.remainingM,
        };
        const same = remainingCoords.length > 1 && sameGeometry(remaining, fresh, 60);
        if (same) {
          // Même chemin : on met simplement à jour la durée avec le trafic actuel
          const diff = fresh.durationS - cur.remainingS;
          replaceRoute(fresh);
          if (diff > 5 * 60) {
            speech.say(`Ralentissement sur votre trajet. Arrivée prévue à ${formatClock(new Date(Date.now() + fresh.durationS * 1000))}.`);
          }
          return;
        }
        const gainS = cur.remainingS - fresh.durationS;
        if (gainS >= NAV.fasterRouteMinGainS) {
          if (settings.autoReroute) {
            replaceRoute(fresh);
            speech.say(`Itinéraire plus rapide trouvé. Vous gagnez ${spokenDuration(gainS)}.`, { interrupt: true });
            setNotice(`Itinéraire plus rapide : −${Math.round(gainS / 60)} min`);
          } else {
            setOffer({ route: fresh, gainS });
            speech.say(`Un itinéraire plus rapide est disponible, ${spokenDuration(gainS)} de gagné.`);
          }
        }
      } catch {
        /* silencieux : on réessaiera au prochain cycle */
      }
    }, NAV.fasterRouteCheckMs);
    return () => clearInterval(id);
  }, [replaceRoute, settings.autoReroute]);

  // Message temporaire
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  return {
    route,
    progress,
    rerouting,
    notice,
    offer,
    alert,
    routeIncidents,
    acceptOffer: () => offer && replaceRoute(offer.route),
    dismissOffer: () => setOffer(null),
    reroute: () => reroute('manual'),
  };
}
