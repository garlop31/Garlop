import { useCallback, useEffect, useRef, useState } from 'react';
import { html } from '../lib/html.js';
import { CONFIG } from '../config.js';
import { searchYouTube } from '../lib/search.js';
import { useDebounce } from '../hooks/useDebounce.js';
import { useSettings } from '../context/SettingsContext.js';
import { usePlayer } from '../context/PlayerContext.js';
import { useUI } from '../context/UIContext.js';
import { SearchBar } from '../components/SearchBar.js';
import { ResultCard, SkeletonCard } from '../components/ResultCard.js';
import { Icon } from '../components/Icons.js';

const SUGGESTIONS = ['lofi hip hop', 'Daft Punk', 'Stromae', 'jazz classics', 'Nina Simone'];

const ERROR_TEXT = {
  offline: ['Tu es hors ligne', 'Reconnecte-toi puis relance la recherche.'],
  quota: ['Quota YouTube épuisé', 'Le quota quotidien de ta clé API est atteint. Réessaie demain ou retire la clé dans les réglages.'],
  key: ['Clé API refusée', 'YouTube a refusé la clé. Vérifie-la dans les réglages (API YouTube Data v3 activée, restrictions).'],
  network: ['Échec de la recherche', 'Aucune source n’a répondu. Vérifie ta connexion, ou ajoute une clé API YouTube dans les réglages.'],
};

/** Onglet « Recherche » : barre, états (vide / chargement / erreur / aucun résultat) et résultats. */
export function SearchPage({ active }) {
  const { settings } = useSettings();
  const { playQueue } = usePlayer();
  const { openSettings } = useUI();

  const [query, setQuery] = useState('');
  const [view, setView] = useState({ status: 'idle', tracks: [], source: '', error: null, q: '' });

  const debounced = useDebounce(query, CONFIG.DEBOUNCE_MS);
  const lastQuery = useRef('');   // dernière requête lancée (évite les doublons debounce + Entrée)
  const abortRef = useRef(null);

  const run = useCallback(async (raw, force = false) => {
    const q = raw.trim();
    if (!q) {
      abortRef.current?.abort();
      lastQuery.current = '';
      setView({ status: 'idle', tracks: [], source: '', error: null, q: '' });
      return;
    }
    if (!force && q === lastQuery.current) return;
    lastQuery.current = q;

    abortRef.current?.abort(); // une seule recherche à la fois : la plus récente gagne
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setView((v) => ({ ...v, status: 'loading', error: null, q }));

    try {
      const { tracks, source } = await searchYouTube(q, { apiKey: settings.apiKey, signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      setView({ status: tracks.length ? 'done' : 'empty', tracks, source, error: null, q });
    } catch (e) {
      if (ctrl.signal.aborted) return;
      lastQuery.current = ''; // permet de réessayer la même requête
      setView({ status: 'error', tracks: [], source: '', error: e.code || 'network', q });
    }
  }, [settings.apiKey]);

  // Recherche « en direct » avec debounce
  useEffect(() => {
    if (!settings.liveSearch) return;
    const q = debounced.trim();
    if (q.length === 0) run('');
    else if (q.length >= CONFIG.MIN_QUERY_LENGTH) run(q);
  }, [debounced, settings.liveSearch, run]);

  useEffect(() => () => abortRef.current?.abort(), []);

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
        ${view.tracks.length} résultat${view.tracks.length > 1 ? 's' : ''} · ${view.source}
        ${view.status === 'loading' ? ' · mise à jour…' : ''}
      </p>
      <div class="results">
        ${view.tracks.map((t, i) => html`<${ResultCard} key=${t.id} track=${t} index=${i} onPlay=${onPlay} />`)}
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

  return html`
    <section class="page" hidden=${!active} aria-label="Recherche">
      <header class="topbar">
        <${SearchBar}
          value=${query}
          onChange=${setQuery}
          onSubmit=${() => run(query, true)}
          loading=${view.status === 'loading'}
          onSettings=${openSettings}
        />
      </header>
      <div class="page__body">${body}</div>
    </section>
  `;
}
