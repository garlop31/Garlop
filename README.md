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

## Découvrir, historique et Flow de la semaine

Onglet **Découvrir** (tout est calculé sur l'appareil, aucun compte) :

- **Historique d'écoute** : un titre compte après 30 s d'écoute (ou la moitié s'il est court) ; zappé entre 3 et 30 s, il compte « en moins ». Désactivable dans Réglages.
- **Flow de la semaine** : 50 titres préparés automatiquement le lundi (à l'ouverture d'Onde), environ 60 % proches de tes goûts, 30 % d'artistes que tu n'écoutes pas encore, 10 % de favoris. Bouton ↻ pour en refaire un, « Enregistrer en playlist » pour le garder.
- **Parce que tu as écouté…**, **Artistes à découvrir** (page artiste : titres phares, radio, « Ne plus proposer »), **Coups de cœur**, **Historique**.
- Dans le lecteur : **❤️ J'aime**, **Moins comme ça** (titre retiré des suggestions, passe au suivant, annulable) et **Radio de ce titre** (remplace la suite de la file sans couper le titre en cours).

Sources des recommandations (`src/lib/music.js`), mises en cache 7 jours :

| Source | Clé | Utilisation |
|---|---|---|
| **Deezer** | aucune | Par défaut. API publique appelée en JSONP (pas de CORS chez Deezer) : artistes liés, titres phares, « radio » d'artiste, photos. |
| **Last.fm** | gratuite, à saisir dans Réglages (last.fm/api/account/create) | Plus précis : `track.getSimilar`, `artist.getSimilar`, `artist.getTopTracks`. Repli sur Deezer si Last.fm ne répond pas. |

Les recommandations arrivent sous forme « artiste + titre ». La vidéo YouTube est cherchée **au moment de la lecture** (`src/lib/resolve.js`), d'abord par les sources gratuites (la clé YouTube ne sert qu'en dernier recours), puis mémorisée. Les deux titres suivants de la file sont préparés à l'avance pour éviter les blancs. La logique de goûts, de Flow et de radio est dans `src/lib/taste.js` (fonctions pures).

## Playlists automatiques, moments et décennies

- **Coups de cœur**, **Tous mes titres** (cœurs + playlists, sans doublon) et **Mon Top 15** : calculés sur l'appareil (`src/lib/autoPlaylists.js`).
- **Top 50 de la semaine**, **moments** et **décennies** (`src/lib/themes.js`) : playlists publiques Deezer trouvées par recherche puis notées (éditeurs Deezer préférés). « Autre sélection » passe à la suivante ; le choix est gardé dans `settings.themePick`. « Trajet domicile-travail » est composé avec les goûts de l'utilisateur.
- **Recherche** : Chansons (YouTube), Artistes, Albums et Playlists (Deezer).

## Mes fichiers (hors ligne)

Playlists › Mes fichiers › Importer : MP3, M4A, etc. Les fichiers sont copiés dans IndexedDB (`src/lib/files.js`) et lus par un vrai `<audio>` (`src/lib/localPlayer.js`), sans YouTube ni réseau. Les anciens achats iTunes protégés (`.m4p`) sont refusés. Les fichiers ne sont pas dans la sauvegarde : l'identifiant dépend du contenu, donc réimporter le même fichier rétablit les playlists.

La musique de YouTube n'est jamais téléchargée : ses conditions l'interdisent.

## Architecture

```
index.html · manifest.json · sw.js · icons/ · css/styles.css
src/
  main.js, App.js, config.js
  lib/         html (htm) · search · youtubeApi · mediaSession · silence · storage · utils
               autoPlaylists · themes · audioTags · files · localPlayer (fichiers hors ligne)
               music (Last.fm/Deezer) · resolve (titre → vidéo) · taste (goûts, Flow, radio)
  context/     Settings · Toast · UI · Playlists · History · Player (moteur de lecture) · Discover
  hooks/       useDebounce · useWakeLock
  components/  Dock (mini-lecteur + plein écran) · SearchBar · ResultCard · SortableList · Sheet…
  pages/       SearchPage · DiscoverPage · PlaylistsPage
```

Le **lecteur est unique** : l'élément hôte de l'iframe (`.dock__video`) n'est jamais déplacé dans le DOM. Réduire ou agrandir le lecteur ne change que du CSS, donc la lecture ne se coupe pas quand on navigue.

## Lecture en arrière-plan : ce qui est fait, et les limites

Mis en œuvre :
- **Media Session** : titre, artiste, pochette, lecture/pause, précédent/suivant et barre de position sur l'écran de verrouillage.
- **Audio de maintien** : un `<audio>` silencieux en boucle (désactivable dans Réglages) aide les navigateurs à garder la session média active.
- **Reprise** : la position est sauvegardée. Si la lecture est coupée sans action de l'utilisateur, un bandeau « Reprendre » apparaît ; au retour dans l'app, la reprise est automatique (option). Au redémarrage, la dernière file et la dernière position sont restaurées sans lancer le son.
- **Wake Lock** : écran allumé tant que la vidéo plein écran est affichée et en lecture (option).

- **Mode PiP** (Réglages › Expérimental) : la lecture ouvre le plein écran natif de l'iPhone. Un lecteur YouTube neuf est gardé en réserve et mis en place à l'appui suivant dans Onde, car le lecteur reste bloqué « en plein écran » après un changement de titre (défaut iOS, WebKit 304056).

Limites dues à la plateforme, pas au code : un iframe YouTube est un lecteur tiers. Les conditions de YouTube restreignent la lecture en arrière-plan des embeds, et iOS/Safari coupe souvent l'audio d'un iframe à l'extinction de l'écran. Android/Chrome avec l'app installée est le cas le plus favorable. Quand le système coupe quand même la lecture, le mode de reprise prend le relais.

## Données locales

Tout est enregistré sur l'appareil (clés `onde.*`) : playlists, réglages, clés API, dernière file, position, volume, historique et coups de cœur, Flow. Aucun compte. Les seules requêtes sortantes vont à YouTube, aux services de recherche listés plus haut et à Deezer / Last.fm (noms d'artistes et de titres, pour les suggestions).

**Protection contre les pertes** (`src/lib/storage.js`, `src/components/DataSection.js`) :
- chaque enregistrement important est fait en **double** : `localStorage` + une copie horodatée dans **IndexedDB** ; au démarrage, la version la plus récente est restaurée si l'une des deux a été vidée ;
- l'app demande au navigateur un **stockage persistant** ;
- la sauvegarde contient aussi l'**historique**, les coups de cœur et le **Flow** (les clés API seulement si on le demande) ;
- **Réglages › Mes données** : état de la protection, **export** d'une sauvegarde (sur iPhone : « Enregistrer dans Fichiers »), copie en texte, **import** par fichier ou collage (fusion, rien n'est supprimé), rappel si aucune sauvegarde depuis 30 jours ;
- un message s'affiche si un enregistrement échoue.

Rien ne protège contre un effacement volontaire des données du navigateur. Dans **DuckDuckGo**, active « Protéger le site » (menu « … ») ; dans **Safari**, ajoute Onde à l'écran d'accueil. Et exporte une sauvegarde de temps en temps.
