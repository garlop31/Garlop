# Dépôt Garlop — notes pour les prochaines sessions

Le site GitHub Pages est servi depuis la racine de `main` : https://garlop31.github.io/Garlop/

| Dossier | Quoi | Adresse publique |
|---|---|---|
| `/` (index.html, src/, css/, sw.js) | **Onde**, PWA musicale sans build (React via esm.sh + htm) | `/Garlop/` |
| `gps-nav/` | **Garlop GPS**, code source Expo/React Native (iOS, Android **et web**) | — |
| `gps/` | Version web de Garlop GPS **générée** (`cd gps-nav && npm run deploy:web`) — ne pas éditer à la main | `/Garlop/gps/` |

## Feuille de route (demandée par l'utilisateur)
- **Plus tard : publier Garlop GPS en vraie application mobile** (l'utilisateur a un iPhone). Le code de `gps-nav/`
  est déjà commun iOS/Android/web ; il restera : compte Apple Developer, build EAS, icônes natives, éventuellement
  guidage en arrière-plan (expo-task-manager) et un module de choix de fichier pour l'import de sauvegarde.
- Option envisagée : comptes + synchronisation en ligne (Supabase/Firebase) si l'utilisateur veut retrouver ses
  données sur plusieurs appareils. Non fait pour l'instant (protections locales + export/import suffisent).

## Onde : Découvrir / Flow (fait)
- Historique, Flow hebdo (50 titres, lundi), radio, J'aime / Moins comme ça : `src/lib/{music,resolve,taste}.js`,
  `src/context/{History,Discover}Context.js`, `src/pages/DiscoverPage.js`. Recommandations Deezer (JSONP, sans clé)
  ou Last.fm (clé saisie dans l'app) ; vidéo YouTube trouvée au moment de la lecture (sources gratuites d'abord).
- Proposé mais pas demandé : une tâche planifiée Claude qui générerait un Flow chaque semaine.

## Onde : playlists automatiques, thèmes, fichiers hors ligne (fait)
- `src/lib/{autoPlaylists,themes,audioTags,files,localPlayer}.js`, `src/context/LibraryContext.js`, `src/components/Music.js`.
- `PlayerContext` pilote YouTube ou le lecteur local via `engine()` (même interface). Identifiants locaux : `local:…`.
- Fichiers audio : exception assumée à la double copie (trop lourds) ; l'original reste chez l'utilisateur.
- Pas de téléchargement depuis YouTube (conditions d'utilisation).
- CarPlay : « ♪ » devant le titre = repère de diagnostic, à retirer quand le problème des boutons sera résolu.

## Règles à respecter
- Données utilisateur : toujours en double copie (localStorage + IndexedDB) côté web, avec export/import de
  sauvegarde. L'utilisateur ouvre les PWA dans DuckDuckGo (site « protégé »), sur iPhone.
- Aucune clé API dans le dépôt (il est public) : la clé HERE est saisie dans l'app ; `deploy:web` refuse de publier
  si la clé du `.env` se retrouve dans les fichiers générés.
- Le service worker d'Onde ignore `/gps/` ; celui du GPS a la portée `/Garlop/gps/`.
- Onde : tout nouveau fichier de `src/` doit être ajouté à `SHELL_FILES` dans `sw.js`, et `VERSION` incrémentée.
- `.nojekyll` à la racine est indispensable (sinon GitHub Pages ignore `gps/_expo/`).
- Textes de l'interface en français.
