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

## Règles à respecter
- Données utilisateur : toujours en double copie (localStorage + IndexedDB) côté web, avec export/import de
  sauvegarde. L'utilisateur ouvre les PWA dans DuckDuckGo (site « protégé »), sur iPhone.
- Aucune clé API dans le dépôt (il est public) : la clé HERE est saisie dans l'app ; `deploy:web` refuse de publier
  si la clé du `.env` se retrouve dans les fichiers générés.
- Le service worker d'Onde ignore `/gps/` ; celui du GPS a la portée `/Garlop/gps/`.
- `.nojekyll` à la racine est indispensable (sinon GitHub Pages ignore `gps/_expo/`).
- Textes de l'interface en français.
