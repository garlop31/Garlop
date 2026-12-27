import { useEffect, useMemo, useRef, useState } from 'react';
import { html } from '../lib/html.js';
import { formatTime, formatTotal } from '../lib/utils.js';
import { albumTracks, artistAlbums, artistKey, playlistTracks, trackKey } from '../lib/music.js';
import { withCachedId } from '../lib/resolve.js';
import { useDiscover, errorText } from '../context/DiscoverContext.js';
import { useHistory } from '../context/HistoryContext.js';
import { usePlayer } from '../context/PlayerContext.js';
import { useUI } from '../context/UIContext.js';
import { useToast } from '../context/ToastContext.js';
import { Icon } from './Icons.js';
import { Thumb } from './ResultCard.js';

/** Éléments partagés par Recherche, Découvrir et Playlists : listes de titres, artistes, albums. */

const SRC_LABEL = { close: 'Proche', disco: 'Découverte', known: 'Favori', radio: '' };
const total = (list) => list.reduce((s, t) => s + (t.duration || 0), 0);
export const countLabel = (n) => `${n} titre${n > 1 ? 's' : ''}`;

/**
 * Charge des données asynchrones quand la page est visible et que `key` change.
 * Garde le résultat précédent affiché pendant un rechargement.
 */
export function useLoad(key, fn, enabled) {
  const [st, setSt] = useState({ status: 'idle', data: null, error: null });
  const last = useRef(null);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    if (!enabled || key == null || last.current === key) return undefined;
    last.current = key;
    let off = false;
    let finished = false;
    setSt((s) => ({ ...s, status: 'loading', error: null }));
    fnRef.current()
      .then((data) => { finished = true; if (!off) setSt({ status: 'done', data, error: null }); })
      .catch((error) => {
        finished = true;
        if (off) return;
        last.current = null;
        setSt({ status: 'error', data: null, error });
      });
    return () => {
      off = true;
      if (!finished && last.current === key) last.current = null; // interrompu : on rechargera
    };
  }, [key, enabled]);
  return st;
}

/* ---------------------------------------------------------------- Ligne de titre */

export function TrackRow({ track, onPlay, tag, children }) {
  const P = usePlayer();
  const current = P.track && trackKey(P.track) === trackKey(track);
  return html`
    <div class="row ${current ? 'row--current' : ''}">
      <button class="row__main" onClick=${onPlay} aria-label=${`Lire ${track.title} — ${track.artist}`}>
        <${Thumb} track=${track} current=${current} playing=${P.playing} />
        <span class="row__text">
          <strong class="row__title">${track.title}</strong>
          <span class="row__artist">
            ${tag ? html`<span class="tag tag--${tag}">${SRC_LABEL[tag] || tag}</span>` : null}${track.artist}${track.duration ? ` · ${formatTime(track.duration)}` : ''}
          </span>
        </span>
      </button>
      ${children}
    </div>
  `;
}

function AddAction({ track }) {
  const D = useDiscover();
  return html`
    <button class="icon-btn" onClick=${() => D.addToPlaylist(track)} aria-label=${`Ajouter ${track.title} à une playlist`} title="Ajouter à une playlist">
      <${Icon} name="list-plus" />
    </button>
  `;
}

/** Actions d'un titre recommandé : ajouter à une playlist, « moins comme ça ». */
function RecoActions({ track }) {
  const D = useDiscover();
  return html`
    <${AddAction} track=${track} />
    <button class="icon-btn" onClick=${() => D.dislikeTrack(track)} aria-label=${`Moins comme ${track.title}`} title="Moins comme ça">
      <${Icon} name="thumbs-down" size=${20} />
    </button>
  `;
}

export function TrackList({ tracks, tags = false, actions = 'reco', onRemove }) {
  const D = useDiscover();
  return html`
    <div class="track-list">
      ${tracks.map((t, i) => html`
        <${TrackRow} key=${t.id || trackKey(t)} track=${t} tag=${tags ? t.src : null} onPlay=${() => D.playList(tracks, i, { shuffle: false })}>
          ${actions === 'reco' ? html`<${RecoActions} track=${t} />` : null}
          ${actions === 'add' ? html`<${AddAction} track=${t} />` : null}
          ${onRemove
            ? html`<button class="icon-btn" onClick=${() => onRemove(t, i)} aria-label=${`Retirer ${t.title}`}><${Icon} name="x" size=${20} /></button>`
            : null}
        <//>`)}
    </div>
  `;
}

export function SkeletonRows({ n = 4 }) {
  return html`<div class="track-list" aria-busy="true">
    ${Array.from({ length: n }, (_, i) => html`<div key=${i} class="row row--skeleton"><span class="thumb skeleton"></span>
      <span class="row__text"><span class="skeleton skeleton--line"></span><span class="skeleton skeleton--line skeleton--short"></span></span></div>`)}
  </div>`;
}

export function SectionError({ error, onRetry }) {
  const { openSettings } = useUI();
  return html`<p class="hint disco-error">
    ${errorText(error)}${' '}
    <button class="link-btn" onClick=${onRetry}>Réessayer</button>
    ${error?.code === 'key' ? html`${' · '}<button class="link-btn" onClick=${openSettings}>Réglages</button>` : null}
  </p>`;
}

/* ------------------------------------------------------------------- Artistes */

export function ArtistChip({ artist, onOpen }) {
  const D = useDiscover();
  const [img, setImg] = useState(artist.img || '');
  useEffect(() => {
    if (img) return undefined;
    let off = false;
    D.api.artistImage(artist.name).then((u) => { if (!off && u) setImg(u); });
    return () => { off = true; };
  }, [artist.name]);
  return html`
    <button class="artist-chip" onClick=${() => onOpen(artist.name)} title=${artist.because ? `Proche de ${artist.because}` : artist.name}>
      <span class="artist-chip__img">
        ${img ? html`<img src=${img} alt="" loading="lazy" referrerpolicy="no-referrer" />` : artist.name.charAt(0).toUpperCase()}
      </span>
      <span class="artist-chip__name">${artist.name}</span>
      ${artist.because ? html`<small class="artist-chip__why">comme ${artist.because}</small>` : null}
    </button>
  `;
}

export function ArtistView({ name, onBack, onOpenArtist, onOpenAlbum }) {
  const D = useDiscover();
  const H = useHistory();
  const toast = useToast();
  const [retry, setRetry] = useState(0);
  const top = useLoad(`${name}|${D.api.source}|${retry}`, () => D.api.topTracks(name, { limit: 15 }), true);
  const sims = useLoad(`${name}|${D.api.source}|${retry}`, () => D.api.similarArtists(name, { limit: 12 }), true);
  const albums = useLoad(`albums|${name}|${retry}`, () => artistAlbums(name), !!onOpenAlbum);
  const tracks = useMemo(() => (top.data || []).map(withCachedId), [top.data]);

  const hide = () => {
    H.hideArtist(name);
    toast(`« ${name} » ne sera plus proposé`, { actionLabel: 'Annuler', onAction: () => H.unhideArtist(artistKey(name)) });
    onBack();
  };

  return html`
    <header class="topbar topbar--title">
      <button class="icon-btn" onClick=${onBack} aria-label="Retour"><${Icon} name="chevron-left" /></button>
      <h1 class="ellipsis">${name}</h1>
    </header>
    <div class="page__body">
      <div class="pl-controls">
        <button class="btn" disabled=${!tracks.length} onClick=${() => D.playList(tracks, 0, { shuffle: false })}>
          <${Icon} name="play" size=${20} /> Titres phares
        </button>
        <button class="btn btn--ghost" disabled=${!tracks.length} onClick=${() => D.startRadio(tracks[0])}>
          <${Icon} name="radio" size=${20} /> Radio
        </button>
        <button class="btn btn--ghost btn--sm" onClick=${hide}>Ne plus proposer</button>
      </div>
      ${top.status === 'loading' && !tracks.length ? html`<${SkeletonRows} n=${6} />` : null}
      ${top.status === 'error' ? html`<${SectionError} error=${top.error} onRetry=${() => setRetry((r) => r + 1)} />` : null}
      ${top.status === 'done' && !tracks.length ? html`<p class="hint">Aucun titre trouvé pour cet artiste.</p>` : null}
      ${tracks.length ? html`<${TrackList} tracks=${tracks} />` : null}

      ${(albums.data || []).length
        ? html`<h2 class="disco-h">Albums</h2>
          <div class="artist-row">
            ${albums.data.slice(0, 30).map((a) => html`
              <button key=${a.id} class="album-chip" onClick=${() => onOpenAlbum(a)}>
                <img src=${a.img} alt="" loading="lazy" referrerpolicy="no-referrer" />
                <span class="artist-chip__name">${a.title}</span>
                <small class="artist-chip__why">${a.year}</small>
              </button>`)}
          </div>`
        : null}

      ${(sims.data || []).length
        ? html`<h2 class="disco-h">Artistes similaires</h2>
          <div class="artist-row">
            ${sims.data.map((a) => html`<${ArtistChip} key=${a.name} artist=${a} onOpen=${onOpenArtist} />`)}
          </div>`
        : null}
    </div>
  `;
}

/* ------------------------------------------------- Page d'une liste de titres */

/**
 * Page générique : en-tête, lecture / aléatoire, enregistrement en playlist, titres.
 * `load` : résultat de useLoad (facultatif) ; `extra` : boutons d'en-tête ; `children` : sous les boutons.
 */
export function TrackListPage({ title, subtitle, tracks, load, onRetry, onBack, extra, save = true, actions, onRemove, empty, children }) {
  const D = useDiscover();
  const list = useMemo(() => tracks.map(withCachedId), [tracks]);
  const loading = load?.status === 'loading';
  const failed = load?.status === 'error';
  return html`
    <header class="topbar topbar--title">
      <button class="icon-btn" onClick=${onBack} aria-label="Retour"><${Icon} name="chevron-left" /></button>
      <h1 class="ellipsis">${title}</h1>
      <div class="topbar__actions">${extra}</div>
    </header>
    <div class="page__body">
      <p class="muted pl-summary">
        ${list.length ? `${countLabel(list.length)}${total(list) ? ` · ${formatTotal(total(list))}` : ''}` : ''}${list.length && subtitle ? ' · ' : ''}${subtitle}
      </p>
      <div class="pl-controls">
        <button class="btn" disabled=${!list.length} onClick=${() => D.playList(list, 0, { shuffle: false })}>
          <${Icon} name="play" size=${20} /> Lecture
        </button>
        <button class="btn btn--ghost" disabled=${!list.length} onClick=${() => D.playList(list, 0, { shuffle: true, randomStart: true })}>
          <${Icon} name="shuffle" size=${20} /> Aléatoire
        </button>
        ${save
          ? html`<button class="btn btn--ghost btn--sm" disabled=${!list.length || !!D.saving} onClick=${() => D.savePlaylist(title, list)}>
              <${Icon} name="save" size=${18} /> ${D.saving ? `Recherche des vidéos… ${D.saving.done}/${D.saving.total}` : 'Enregistrer en playlist'}
            </button>`
          : null}
      </div>
      ${children}
      ${loading && !list.length ? html`<${SkeletonRows} n=${8} />` : null}
      ${failed ? html`<${SectionError} error=${load.error} onRetry=${onRetry} />` : null}
      ${!list.length && !loading && !failed ? empty || html`<p class="hint">Aucun titre.</p>` : null}
      ${list.length ? html`<${TrackList} tracks=${list} actions=${actions || 'reco'} onRemove=${onRemove} />` : null}
    </div>
  `;
}

export function AlbumView({ album, onBack }) {
  const [retry, setRetry] = useState(0);
  const st = useLoad(`${album.id}|${retry}`, () => albumTracks(album), true);
  return html`<${TrackListPage} title=${album.title} subtitle=${[album.artist, album.year].filter(Boolean).join(', ')}
    tracks=${st.data || NONE} load=${st} onRetry=${() => setRetry((r) => r + 1)} onBack=${onBack} />`;
}

export function RemotePlaylistView({ playlist, onBack }) {
  const [retry, setRetry] = useState(0);
  const st = useLoad(`${playlist.id}|${retry}`, () => playlistTracks(playlist.id), true);
  return html`<${TrackListPage} title=${playlist.title} subtitle=${playlist.creator}
    tracks=${st.data || NONE} load=${st} onRetry=${() => setRetry((r) => r + 1)} onBack=${onBack} />`;
}

const NONE = [];
