> Ce dépôt contient deux applications : **Onde** (ci-dessous, à la racine) et **Garlop GPS**
> (navigation, code dans [`gps-nav/`](gps-nav/README.md), version web publiée dans `gps/` →
> https://garlop31.github.io/Garlop/gps/).

# Onde — recherche et écoute musicale (PWA)

Application React autonome, sans backend. Les résultats viennent uniquement de YouTube et la lecture se fait dans l'app via le lecteur YouTube IFrame, sans ouvrir YouTube.

## Lancer

Il n'y a **aucune étape de build** : React 18 est chargé via une import map (esm.sh) et les gabarits utilisent `htm`. Il suffit de servir le dossier en statique.

```bash
cd onde
python3 -m http.server 8080      # ou : npx serve .
# → http://localhost:8080
```

- Le **premier lancement demande une connexion** (React est téléchargé puis mis en cache par le service worker).
- Le lecteur YouTube refuse de s'initialiser en `file://` : il faut un serveur http(s).
- Pour tester sur téléphone et **installer la PWA**, il faut du **HTTPS**. Déploie le dossier tel quel sur Netlify, Cloudflare Pages, GitHub Pages ou Vercel.
- À chaque déploiement, incrémente `VERSION` dans `sw.js` pour renouveler le cache.

## Recherche

| Mode | Fonctionnement |
|---|---|
| **Avec clé API** (recommandé) | YouTube Data API v3 : `search.list` (100 unités) + `videos.list` pour les durées. Saisis la clé dans Réglages. Restreins-la à ton domaine dans Google Cloud. |
| **Sans clé** | Chaîne de secours dans `src/config.js` : Piped → Invidious → DuckDuckGo (`site:youtube.com` via un proxy CORS). Ce sont des services publics gratuits qui peuvent tomber : édite les listes d'instances si besoin. |

La recherche se lance après 600 ms sans frappe (3 caractères minimum), ou tout de suite avec Entrée. Les requêtes identiques sont mises en cache pour la session.

## Architecture

```
index.html · manifest.json · sw.js · icons/ · css/styles.css
src/
  main.js, App.js, config.js
  lib/         html (htm) · search · youtubeApi · mediaSession · silence · storage · utils
  context/     Settings · Toast · UI · Playlists · Player (moteur de lecture)
  hooks/       useDebounce · useWakeLock
  components/  Dock (mini-lecteur + plein écran) · SearchBar · ResultCard · SortableList · Sheet…
  pages/       SearchPage · PlaylistsPage
```

Le **lecteur est unique** : l'élément hôte de l'iframe (`.dock__video`) n'est jamais déplacé dans le DOM. Réduire ou agrandir le lecteur ne change que du CSS, donc la lecture ne se coupe pas quand on navigue.

## Lecture en arrière-plan : ce qui est fait, et les limites

Mis en œuvre :
- **Media Session** : titre, artiste, pochette, lecture/pause, précédent/suivant, ±10 s et barre de position sur l'écran de verrouillage.
- **Audio de maintien** : un `<audio>` silencieux en boucle (désactivable dans Réglages) aide les navigateurs à garder la session média active.
- **Reprise** : la position est sauvegardée. Si la lecture est coupée sans action de l'utilisateur, un bandeau « Reprendre » apparaît ; au retour dans l'app, la reprise est automatique (option). Au redémarrage, la dernière file et la dernière position sont restaurées sans lancer le son.
- **Wake Lock** : écran allumé tant que la vidéo plein écran est affichée et en lecture (option).

Limites dues à la plateforme, pas au code : un iframe YouTube est un lecteur tiers. Les conditions de YouTube restreignent la lecture en arrière-plan des embeds, et iOS/Safari coupe souvent l'audio d'un iframe à l'extinction de l'écran. Android/Chrome avec l'app installée est le cas le plus favorable. Quand le système coupe quand même la lecture, le mode de reprise prend le relais.

## Données locales

Tout est enregistré sur l'appareil (clés `onde.*`) : playlists, réglages, clé API, dernière file, position, volume. Aucun compte, aucune donnée envoyée à un serveur autre que YouTube et les services de recherche listés plus haut.

**Protection contre les pertes** (`src/lib/storage.js`, `src/components/DataSection.js`) :
- chaque enregistrement important est fait en **double** : `localStorage` + une copie horodatée dans **IndexedDB** ; au démarrage, la version la plus récente est restaurée si l'une des deux a été vidée ;
- l'app demande au navigateur un **stockage persistant** ;
- **Réglages › Mes données** : état de la protection, **export** d'une sauvegarde (sur iPhone : « Enregistrer dans Fichiers »), copie en texte, **import** par fichier ou collage (fusion, rien n'est supprimé), rappel si aucune sauvegarde depuis 30 jours ;
- un message s'affiche si un enregistrement échoue.

Rien ne protège contre un effacement volontaire des données du navigateur. Dans **DuckDuckGo**, active « Protéger le site » (menu « … ») ; dans **Safari**, ajoute Onde à l'écran d'accueil. Et exporte une sauvegarde de temps en temps.
