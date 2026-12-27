import { useCallback, useEffect, useRef, useState } from 'react';
import { html } from '../lib/html.js';
import { CONFIG } from '../config.js';
import { searchYouTube } from '../lib/search.js';
import { searchAlbums, searchArtists, searchPlaylists } from '../lib/music.js';
import { useDebounce } from '../hooks/useDebounce.js';
import { useSettings } from '../context/SettingsContext.js';
import { usePlayer } from '../context/PlayerContext.js';
import { useUI } from '../context/UIContext.js';
import { SearchBar } from '../components/SearchBar.js';
import { ResultCard, SkeletonCard } from '../components/ResultCard.js';
import { Icon } from '../components/Icons.js';
import { AlbumView, ArtistView, RemotePlaylistView } from '../components/Music.js';

const SUGGESTIONS = ['lofi hip hop', 'Daft Punk', 'Stromae', 'jazz classics', 'Nina Simone'];

/** Types de recherche. Chansons : vidéos YouTube ; les autres : catalogue Deezer. */
const KINDS = [
  { id: 'songs', label: 'Chansons', one: 'chanson' },
  { id: 'artists', label: 'Artistes', one: 'artiste', search: searchArtists },
  { id: 'albums', label: 'Albums', one: 'album', search: searchAlbums },
  { id: 'playlists', label: 'Playlists', one: 'playlist', search: searchPlaylists },
];

/** Ligne de résultat : artiste, album ou playlist. */
function CatalogCard({ kind, item, onOpen }) {
  const title = kind === 'artists' ? item.name : item.title;
  const n = item.count ? `${item.count} titre${item.count > 1 ? 's' : ''}` : '';
  const sub = kind === 'artists' ? (item.fans ? `${item.fans.toLocaleString('fr-FR')} fans` : 'Artiste')
    : [kind === 'albums' ? item.artist : item.creator, n].filter(Boolean).join(' · ');
  return html`
    <article class="card">
      <button class="card__main" onClick=${onOpen} aria-label=${`Ouvrir ${title}`}>
        <span class="cover ${kind === 'artists' ? 'cover--round' : ''}">
          ${item.img ? html`<img src=${item.img} alt="" loading="lazy" referrerpolicy="no-referrer" />` : html`<${Icon} name="music" />`}
        </span>
        <span class="card__text"><strong class="card__title">${title}</strong><span class="card__artist">${sub}</span></span>
      </button>
      <${Icon} name="chevron-left" className="icon--flip" />
    </article>
  `;
}

const ERROR_TEXT = {
  offline: ['Tu es hors ligne', 'Reconnecte-toi puis relance la recherche.'],
  quota: ['Quota YouTube épuisé', 'Le quota quotidien de ta clé API est atteint. Réessaie demain ou retire la clé dans les réglages.'],
  key: ['Clé API refusée', 'YouTube a refusé la clé. Vérifie-la dans les réglages (API YouTube Data v3 activée, restrictions).'],
  catalog: ['Échec de la recherche', 'Le catalogue ne répond pas. Réessaie, ou cherche dans « Chansons ».'],
  network: ['Échec de la recherche', 'Aucune source n’a répondu. Vérifie ta connexion, ou ajoute une clé API YouTube dans les réglages.'],
};

/** Onglet « Recherche » : barre, états (vide / chargement / erreur / aucun résultat) et résultats. */
export function SearchPage({ active }) {
  const { settings } = useSettings();
  const { playQueue } = usePlayer();
  const { openSettings } = useUI();

  const [query, setQuery] = useState('');
  const [view, setView] = useState({ status: 'idle', tracks: [], source: '', error: null, q: '', kind: 'songs' });
  const [kind, setKind] = useState('songs');
  const [stack, setStack] = useState([]); // artiste / album / playlist ouverts par-dessus les résultats
  const top = stack[stack.length - 1] || null;
  const open = (v) => { setStack((l) => [...l, v]); window.scrollTo(0, 0); };
  const back = () => setStack((l) => l.slice(0, -1));

  const debounced = useDebounce(query, CONFIG.DEBOUNCE_MS);
  const lastQuery = useRef('');   // dernière requête lancée (évite les doublons debounce + Entrée)
  const abortRef = useRef(null);

  const run = useCallback(async (raw, force = false, k = kind) => {
    const q = raw.trim();
    if (!q) {
      abortRef.current?.abort();
      lastQuery.current = '';
      setView({ status: 'idle', tracks: [], source: '', error: null, q: '', kind: k });
      return;
    }
    if (!force && `${k}|${q}` === lastQuery.current) return;
    lastQuery.current = `${k}|${q}`;

    abortRef.current?.abort(); // une seule recherche à la fois : la plus récente gagne
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setView((v) => ({ ...v, tracks: v.kind === k ? v.tracks : [], status: 'loading', error: null, q, kind: k }));

    try {
      const def = KINDS.find((x) => x.id === k);
      const { tracks, source } = def.search
        ? { tracks: await def.search(q), source: 'Deezer' }
        : await searchYouTube(q, { apiKey: settings.apiKey, signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      setView({ status: tracks.length ? 'done' : 'empty', tracks, source, error: null, q, kind: k });
    } catch (e) {
      if (ctrl.signal.aborted) return;
      lastQuery.current = ''; // permet de réessayer la même requête
      setView({ status: 'error', tracks: [], source: '', error: k !== 'songs' && e.code !== 'offline' ? 'catalog' : e.code || 'network', q, kind: k });
    }
  }, [settings.apiKey, kind]);

  // Recherche « en direct » avec debounce
  useEffect(() => {
    if (!settings.liveSearch) return;
    const q = debounced.trim();
    if (q.length === 0) run('');
    else if (q.length >= CONFIG.MIN_QUERY_LENGTH) run(q);
  }, [debounced, settings.liveSearch, run]);

  useEffect(() => () => abortRef.current?.abort(), []);

  // Changer de type relance la recherche en cours
  const choose = (k) => {
    if (k === kind) return;
    setKind(k);
    if (query.trim()) run(query, true, k);
  };

  const pick = (s) => { setQuery(s); run(s, true); };
  const onPlay = (index) => playQueue(view.tracks, index);

  let body;
  if (view.status === 'loading' && !view.tracks.length) {
    body = html`<div class="results" aria-busy="true">${[0, 1, 2, 3, 4, 5].map((i) => html`<${SkeletonCard} key=${i} />`)}</div>`;
  } else if (view.status === 'error') {
    const [title, text] = ERROR_TEXT[view.error] || ERROR_TEXT.network;
    body = html`
      <div class="state state--error" role="alert">
        <${Icon} name=${view.error === 'offline' ? 'wifi' : 'alert'} size=${36} />
        <h2>${title}</h2>
        <p>${text}</p>
        <div class="row-center">
          <button class="btn" onClick=${() => run(view.q, true)}>Réessayer</button>
          ${view.error === 'key' || view.error === 'quota' || view.error === 'network'
            ? html`<button class="btn btn--ghost" onClick=${openSettings}>Réglages</button>`
            : null}
        </div>
      </div>`;
  } else if (view.status === 'empty') {
    body = html`
      <div class="state">
        <${Icon} name="search" size=${36} />
        <h2>Aucun résultat</h2>
        <p>Rien trouvé pour « ${view.q} ». Essaie d’autres mots (artiste + titre, ou un bout de paroles).</p>
      </div>`;
  } else if (view.status === 'done' || (view.status === 'loading' && view.tracks.length)) {
    body = html`
      <p class="results__meta" aria-live="polite">
        ${view.tracks.length} ${KINDS.find((x) => x.id === view.kind).one}${view.tracks.length > 1 ? 's' : ''} · ${view.source}
        ${view.status === 'loading' ? ' · mise à jour…' : ''}
      </p>
      <div class="results">
        ${view.kind === 'songs'
          ? view.tracks.map((t, i) => html`<${ResultCard} key=${t.id} track=${t} index=${i} onPlay=${onPlay} />`)
          : view.tracks.map((x) => html`<${CatalogCard} key=${x.id} kind=${view.kind} item=${x} onOpen=${() => open({ type: view.kind, item: x })} />`)}
      </div>`;
  } else {
    body = html`
      <div class="state">
        <${Icon} name="music" size=${40} />
        <h2>Que veux-tu écouter ?</h2>
        <p>Cherche un titre, un artiste, un album ou des paroles. La lecture se fait directement ici.</p>
        <div class="chips">
          ${SUGGESTIONS.map((s) => html`<button key=${s} class="chip" onClick=${() => pick(s)}>${s}</button>`)}
        </div>
      </div>`;
  }

  const openArtist = (name) => open({ type: 'artists', item: { id: name, name } });
  const detail = top && {
    artists: () => html`<${ArtistView} key=${top.item.name} name=${top.item.name} onBack=${back} onOpenArtist=${openArtist}
      onOpenAlbum=${(a) => open({ type: 'albums', item: a })} />`,
    albums: () => html`<${AlbumView} key=${top.item.id} album=${top.item} onBack=${back} />`,
    playlists: () => html`<${RemotePlaylistView} key=${top.item.id} playlist=${top.item} onBack=${back} />`,
  }[top.type]();

  return html`
    <section class="page" hidden=${!active} aria-label="Recherche">
      ${detail}
      <div hidden=${!!detail}>
      <header class="topbar">
        <${SearchBar}
          value=${query}
          onChange=${setQuery}
          onSubmit=${() => run(query, true)}
          loading=${view.status === 'loading'}
          onSettings=${openSettings}
        />
        <div class="kinds" role="group" aria-label="Type de recherche">
          ${KINDS.map((k) => html`<button key=${k.id} class="chip ${kind === k.id ? 'chip--on' : ''}" aria-pressed=${kind === k.id}
            onClick=${() => choose(k.id)}>${k.label}</button>`)}
        </div>
      </header>
      <div class="page__body">${body}</div>
      </div>
    </section>
  `;
}
