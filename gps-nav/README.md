# Garlop GPS — navigation GPS (React Native / Expo, plateforme HERE)

> **Version web (iPhone, Android, ordinateur)** : https://garlop31.github.io/Garlop/gps/ — à ouvrir dans le
> navigateur, puis « Sur l'écran d'accueil ». Le **même code** servira à l'application mobile (iOS/Android) plus tard.

Application de navigation en français, interface type Waze : carte plein écran en thème sombre, recherche flottante,
panneaux coulissants, gros boutons utilisables en conduite. Données : **HERE** (tier gratuit « Base »).

| Besoin | Service HERE | Où dans le code |
|---|---|---|
| Fond de carte | Raster Tile API v3 affichée par **MapLibre** | `src/services/here/mapTiles.ts`, `src/components/MapCanvas.tsx` |
| Autocomplétion, détails, adresse d'un point | Geocoding & Search v7 (Autocomplete, Lookup, Revgeocode) | `src/services/here/searchService.ts` |
| Itinéraires + trafic temps réel | Routing API v8 (`departureTime` = maintenant) | `src/services/here/routingService.ts` |
| Fluidité et incidents | Traffic API v7 (`/flow`, `/incidents`) | `src/services/here/trafficService.ts`, `src/providers/TrafficProvider.tsx` |

> Pourquoi MapLibre plutôt que le « HERE SDK for React Native » ? HERE ne publie pas de SDK React Native officiel
> maintenu ; MapLibre est libre, gère le cache disque des tuiles et affiche directement les tuiles HERE.

---

## 0. Version web (PWA)

Le même code tourne dans un navigateur grâce à Expo (react-native-web). Seuls quelques fichiers ont une variante
web, choisie automatiquement par leur extension `.web.ts(x)` :

| Fichier web | Rôle |
|---|---|
| `src/components/MapCanvas.web.tsx` | Carte MapLibre GL JS (même interface que la carte native) ; compte exactement les tuiles HERE |
| `src/services/storage/storage.web.ts` | Stockage protégé : localStorage + copie IndexedDB horodatée, réparation automatique |
| `src/services/storage/backupFile.web.ts` | Export (partage iPhone → Fichiers, ou téléchargement) et import de fichier |
| `public/` | Page HTML, manifeste, icônes, service worker (`sw.js`, portée `/Garlop/gps/`) |

**Clé API** : le dépôt étant public, la version web ne contient aucune clé. Elle se saisit dans l'écran de
configuration, est vérifiée, puis gardée **sur l'appareil uniquement** (et dans la copie de secours).

**Publier une nouvelle version** :
```bash
cd gps-nav
npm run deploy:web     # construit dans dist-web/ puis copie dans ../gps (vérifie qu'aucune clé n'y figure)
git add ../gps && git commit -m "Publie la version web" && git push
```
GitHub Pages sert la branche `main` : la nouvelle version est en ligne une fois le commit sur `main`.

**Limites du web sur iPhone** : le GPS et la voix s'arrêtent si l'écran se verrouille ou si l'on change d'app ;
la voix est débloquée par le bouton « Démarrer » (exigence de Safari).

### Protection des données (web et mobile)
- Double copie localStorage + IndexedDB ; la plus récente gagne, l'autre est réparée.
- Demande de stockage persistant (`navigator.storage.persist()`).
- **Réglages › Mes données** : état (protégé, copie de secours, dernier enregistrement), **Exporter** (clé API
  exclue par défaut), **Importer un fichier**, **Coller** une sauvegarde (fusion, rien n'est supprimé), rappel si
  aucune sauvegarde depuis 30 jours. Message d'erreur si un enregistrement échoue.
- Conseil affiché une fois : « Protéger le site » dans DuckDuckGo, ou écran d'accueil dans Safari.

## 1. Variables d'environnement

Copie `.env.example` en `.env` (le fichier `.env` est ignoré par git) :

| Variable | Obligatoire | Rôle |
|---|---|---|
| `EXPO_PUBLIC_HERE_API_KEY` | non | Clé API HERE pour le développement. Sinon, elle est saisie dans l'app (obligatoire pour la version web publique). Jamais écrite en dur dans le code. |
| `EXPO_PUBLIC_HERE_MONTHLY_QUOTA` | non (250000) | Quota mensuel utilisé pour l'estimation de consommation dans les réglages. |
| `EXPO_PUBLIC_DEFAULT_CENTER` | non (`48.8566,2.3522`) | Centre de la carte tant que le GPS n'a pas répondu (`lat,lng`). |

Les variables `EXPO_PUBLIC_*` sont lues **au démarrage du bundler** : après toute modification, relance
`npx expo start --clear`. Elles sont incluses dans l'application compilée : dans le portail HERE, restreins la clé
si possible et surveille la consommation.

### Obtenir la clé gratuite
1. Crée un compte sur **developer.here.com**, plan **Base** (pas de carte bancaire).
2. `platform.here.com` → *Access Manager* → *Apps* → crée une app → *API Keys* → *Create API key*.
3. Vérifie que l'app a accès à : Geocoding & Search, Routing, Traffic, Map Tile (Raster).
4. Colle la clé dans `.env`.

Au lancement, l'**écran de configuration** (`src/screens/SetupScreen.tsx`) vérifie la clé (une requête, puis résultat
mémorisé 24 h) et affiche une erreur claire si elle est **absente**, **refusée** (401/403) ou **invérifiable**
(réseau coupé, quota, panne : dans ce cas on peut continuer quand même).

## 2. Lancer l'application

MapLibre contient du code natif : **Expo Go ne suffit pas**, il faut un *development build*.

```bash
cd gps-nav
npm install
cp .env.example .env            # puis colle ta clé
npx expo run:android            # ou : npx expo run:ios (macOS + Xcode)
# sans machine de build locale :
npx eas-cli@latest build --profile development --platform android
npx expo start --dev-client
```

Vérifications : `npx tsc --noEmit` (types), `npx expo-doctor`.

---

## 3. Étapes de développement (dans l'ordre demandé)

### Étape 1 — MVP : carte, recherche, itinéraire, favoris
- **Carte** (`MapCanvas`) : tuiles HERE `explore.night` / `explore.day` (thème jour/nuit/auto), position GPS en temps
  réel (`UserLocation`), bouton **recentrer**, appui long sur la carte pour choisir un point (géocodage inverse).
- **Recherche** (`SearchBar` + `useAutocomplete`) : anti-rebond 350 ms, 3 caractères min., requêtes annulées si l'on
  continue à taper, résultats triés autour de la position. Au toucher, *Lookup* donne les coordonnées (point d'accès
  routier de préférence).
- **Itinéraires** (`RoutePanel`) : 3 requêtes en parallèle — *le plus rapide* (+1 alternative), *sans péage*
  (`avoid[features]=tollRoad`), *sans autoroute* (`avoid[features]=controlledAccessHighway`). Les tracés identiques sont
  fusionnés. Chaque carte affiche la durée **avec trafic**, le **retard dû au trafic**
  (`summary.duration − summary.baseDuration`), la distance, l'heure d'arrivée et l'écart avec le plus rapide. On peut
  aussi toucher un tracé sur la carte pour le choisir.
- **Favoris & historique** (`FavoritesProvider`, AsyncStorage) : raccourcis *Maison* et *Boulot* sur l'accueil (appui
  long pour modifier/supprimer), autres favoris nommés (étoile), 15 destinations récentes. **Le temps vers Maison**
  (avec trafic) s'affiche dès l'ouverture (`useHomeEta` : 1 requête, cache 5 min, recalcul seulement après ~1 km).

### Étape 2 — Navigation turn-by-turn
- `src/navigation/navigationEngine.ts` (logique pure, testable) : projection de la position sur le tracé, prochaine
  manœuvre, distance/temps restants, ETA, détection d'arrivée, phrases vocales.
- `src/navigation/useNavigation.ts` : GPS haute précision, annonces vocales natives (`expo-speech`, `fr-FR`) à ~1 km
  (2 km sur autoroute), ~300 m (700 m) et au moment de tourner ; **recalcul** automatique après 3 positions à plus de
  50 m du tracé (avec le cap actuel transmis à HERE pour éviter les demi-tours).
- `NavigationScreen` : écran plein écran qui reste allumé (`expo-keep-awake`), carte inclinée qui suit le sens de la
  marche, grosse flèche + distance + rue, « Puis » pour les manœuvres rapprochées, ETA / temps / distance restants,
  vitesse, couper la voix, vue d'ensemble, recentrer, recalcul manuel, arrêt.

### Étape 3 — Trafic temps réel et recalcul automatique
- **`TrafficProvider` isolé** : fluidité colorée (vert < 4, orange < 8, rouge ≥ 8 sur le *jamFactor* HERE, bordeaux si
  fermé) et **incidents** (accidents, travaux, bouchons, fermetures…) en pictogrammes **cliquables** (`IncidentCard`).
- **Limité à la zone visible** : rien sous le zoom 12 (fluidité) / 10 (incidents) ni si la zone dépasse 0,6° ; la bbox
  est alignée sur une grille de 0,05° pour réutiliser le cache (2 min fluidité, 5 min incidents).
- Pendant la navigation, les incidents sont chargés sur un **couloir** couvrant les 15 km à venir (rafraîchi toutes
  les 3 min) ; **alerte visuelle et vocale** à 1,5 km d'un incident situé sur le tracé.
- **Trajet plus rapide** : toutes les 3 min, un nouveau calcul depuis la position actuelle. Même chemin → l'ETA est
  simplement mis à jour (annonce si +5 min). Chemin différent et gain ≥ 2 min → bascule automatique annoncée, ou
  proposition « Prendre / Ignorer » si l'option est désactivée dans les réglages.

---

## 4. Économie du quota (250 000 transactions/mois)

- **Cache** (`src/services/cache/cache.ts`) : durée de vie, LRU, déduplication des requêtes simultanées, persistance
  disque pour l'autocomplétion (24 h), le Lookup (30 j) et le géocodage inverse (7 j). Itinéraires : 2 min.
- Autocomplétion : anti-rebond, minimum 3 caractères, position arrondie à ~10 km dans la clé de cache.
- Trafic : seulement la zone visible, au-delà d'un zoom minimal, après 1,2 s d'immobilité de la carte.
- Clé vérifiée une fois par jour seulement.
- Tuiles de carte en cache disque par MapLibre ; tuiles 512 px.
- **Réglages → Consommation HERE** : compteur par service, projection en fin de mois, requêtes évitées par le cache.
  C'est une estimation locale (les tuiles sont estimées d'après les mouvements de carte) : la référence reste le
  tableau de bord HERE, et les conditions exactes du plan (par service) peuvent évoluer, vérifie-les sur
  platform.here.com.

## 5. Gestion des erreurs
- `HereError` (`src/services/http/hereClient.ts`) : clé absente/invalide, **quota dépassé (429)**, **service
  indisponible (5xx)**, **pas de réseau**, délai dépassé — messages en français, affichés en bandeaux/toasts sans
  bloquer la carte.
- **Localisation refusée** : bandeau avec bouton *Autoriser* ou *Réglages* (refus définitif), GPS désactivé détecté,
  nouvelle vérification au retour dans l'app ; la carte et la recherche restent utilisables.
- Variantes d'itinéraire en échec : les autres sont quand même affichées.

## 6. Architecture

```
App.tsx                      fournisseurs + choix d'écran (configuration / carte / navigation)
src/config/                  env.ts (variables), constants.ts (seuils, TTL), theme.ts (jour/nuit)
src/services/
  http/hereClient.ts         client HERE commun : clé, délai, erreurs, comptage quota
  cache/cache.ts             cache TTL/LRU persistant
  here/                      searchService, routingService, trafficService, mapTiles, types
  geolocation/               locationService (permissions, suivi GPS)
  storage/                   storage (AsyncStorage), quotaService
  speech/                    speechService (TTS fr-FR)
src/providers/               Settings, KeyStatus, Location, Favorites, Traffic, Toast
src/navigation/              navigationEngine (pur), useNavigation (hook)
src/hooks/                   useAutocomplete, useHomeEta, useQuota, useDebounce
src/components/              MapCanvas, SearchBar, SlidingPanel, HomePanel, RoutePanel, IncidentCard…
src/screens/                 SetupScreen, MapScreen, NavigationScreen, SettingsScreen
```

## Feuille de route
- **Application mobile iOS/Android** (prévue) : build EAS (compte Apple Developer pour l'iPhone), icônes natives,
  guidage écran verrouillé (`expo-task-manager`), choix de fichier natif pour l'import de sauvegarde.
- Éventuellement : comptes et synchronisation en ligne entre appareils.

## Limites connues
- Le guidage fonctionne application ouverte (premier plan). Le guidage écran verrouillé demanderait la localisation
  en arrière-plan (`expo-task-manager`) et une justification auprès des stores.
- Les libellés des rues dépendent des données HERE (`nextRoad`) ; à défaut, l'instruction HERE complète est affichée.
