import { useEffect, useState } from 'react';
import { html } from '../lib/html.js';
import { getCoverUrl, isLocalId } from '../lib/files.js';
import { duckLink, formatTime, thumbUrl } from '../lib/utils.js';
import { usePlayer } from '../context/PlayerContext.js';
import { useUI } from '../context/UIContext.js';
import { Icon } from './Icons.js';

/** Petit égaliseur animé : indique le titre en cours de lecture. */
export function Equalizer({ active }) {
  return html`<span class="eq ${active ? 'eq--on' : ''}" aria-hidden="true"><i></i><i></i><i></i></span>`;
}

/** Pochette contenue dans un fichier de l'utilisateur, ou une note de musique. */
export function LocalCover({ id }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let off = false;
    setUrl('');
    getCoverUrl(id).then((u) => { if (!off) setUrl(u); });
    return () => { off = true; };
  }, [id]);
  return url
    ? html`<img src=${url} alt="" />`
    : html`<span class="thumb__ph" aria-hidden="true"><${Icon} name="music" size=${22} /></span>`;
}

/** Image d'un titre : fichier local, vidéo YouTube, pochette Deezer ou initiale de l'artiste. */
export function Artwork({ track }) {
  if (isLocalId(track.id)) return html`<${LocalCover} id=${track.id} />`;
  if (track.id) return html`<img src=${thumbUrl(track.id)} alt="" loading="lazy" width="320" height="180" />`;
  if (track.img) return html`<img class="thumb__cover" src=${track.img} alt="" loading="lazy" referrerpolicy="no-referrer" />`;
  return html`<span class="thumb__ph" aria-hidden="true">${(track.artist || '?').trim().charAt(0).toUpperCase()}</span>`;
}

/**
 * Miniature + badge de durée (réutilisée par les résultats, les playlists et Découvrir).
 * Titre recommandé pas encore associé à une vidéo : pochette (Deezer) ou initiale de l'artiste.
 */
export function Thumb({ track, current, playing }) {
  return html`
    <span class="thumb">
      <${Artwork} track=${track} />
      ${track.duration ? html`<span class="badge">${formatTime(track.duration)}</span>` : null}
      ${current ? html`<span class="thumb__now"><${Equalizer} active=${playing} /></span>` : null}
    </span>
  `;
}

/**
 * Carte de résultat : titre, artiste, miniature.
 * Clic = lecture intégrée ; « + » = ajout à une playlist ; ↗ = page DuckDuckGo (nouvel onglet).
 */
export function ResultCard({ track, index, onPlay }) {
  const { track: now, playing } = usePlayer();
  const { openPicker } = useUI();
  const current = now?.id === track.id;

  return html`
    <article class="card ${current ? 'card--current' : ''}">
      <button class="card__main" onClick=${() => onPlay(index)} aria-label=${`Lire ${track.title} — ${track.artist}`}>
        <${Thumb} track=${track} current=${current} playing=${playing} />
        <span class="card__text">
          <strong class="card__title">${track.title}</strong>
          <span class="card__artist">${track.artist}</span>
        </span>
      </button>
      <div class="card__actions">
        <button class="icon-btn" onClick=${() => openPicker(track)} aria-label="Ajouter à une playlist" title="Ajouter à une playlist">
          <${Icon} name="list-plus" />
        </button>
        <a
          class="icon-btn"
          href=${duckLink(track.id)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Voir la page via DuckDuckGo (nouvel onglet)"
          title="Voir la page via DuckDuckGo (nouvel onglet)"
        >
          <${Icon} name="external" size=${20} />
        </a>
      </div>
    </article>
  `;
}

export function SkeletonCard() {
  return html`
    <article class="card card--skeleton" aria-hidden="true">
      <div class="card__main">
        <span class="thumb skeleton"></span>
        <span class="card__text">
          <span class="skeleton skeleton--line"></span>
          <span class="skeleton skeleton--line skeleton--short"></span>
        </span>
      </div>
    </article>
  `;
}
