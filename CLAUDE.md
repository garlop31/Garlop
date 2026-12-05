# Dépôt Garlop — notes pour les prochaines sessions

Ce dépôt contient **Onde**, PWA musicale sans build (React via esm.sh + htm), servie par GitHub Pages depuis la
racine de `main` : https://garlop31.github.io/Garlop/

**Garlop GPS** a son propre dépôt depuis décembre 2026 : `garlop31/garlop-gps` → https://garlop31.github.io/garlop-gps/
(feuille de route de l'app mobile, règles HERE… dans son CLAUDE.md). Ici ne reste que `gps/` : une page de
redirection + un `sw.js` « interrupteur » qui désinscrit l'ancien service worker. Ne pas les supprimer tant que des
appareils peuvent avoir l'ancienne adresse en favori.

## Onde : Découvrir / Flow (fait)
- Historique, Flow hebdo (50 titres, lundi), radio, J'aime / Moins comme ça : `src/lib/{music,resolve,taste}.js`,
  `src/context/{History,Discover}Context.js`, `src/pages/DiscoverPage.js`. Recommandations Deezer (JSONP, sans clé)
  ou Last.fm (clé saisie dans l'app) ; vidéo YouTube trouvée au moment de la lecture (sources gratuites d'abord).
- Proposé mais pas demandé : une tâche planifiée Claude qui générerait un Flow chaque semaine.

## Règles à respecter
- Données utilisateur : toujours en double copie (localStorage + IndexedDB) côté web, avec export/import de
  sauvegarde. L'utilisateur ouvre les PWA dans DuckDuckGo (site « protégé »), sur iPhone.
- Aucune clé API dans le dépôt (il est public) : les clés sont saisies dans l'app.
- Le service worker d'Onde ignore `/gps/`.
- Onde : tout nouveau fichier de `src/` doit être ajouté à `SHELL_FILES` dans `sw.js`, et `VERSION` incrémentée.
- Textes de l'interface en français.
