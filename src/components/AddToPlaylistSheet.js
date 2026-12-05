import { useState } from 'react';
import { html } from '../lib/html.js';
import { usePlaylists } from '../context/PlaylistsContext.js';
import { useToast } from '../context/ToastContext.js';
import { Sheet } from './Sheet.js';
import { Icon } from './Icons.js';

/** Feuille « Ajouter à une playlist » : choisir une playlist existante ou en créer une. */
export function AddToPlaylistSheet({ track, onClose }) {
  const { playlists, addTrack, createPlaylist } = usePlaylists();
  const toast = useToast();
  const [name, setName] = useState('');

  const add = (pl) => {
    const res = addTrack(pl.id, track);
    if (res === 'added') {
      toast(`Ajouté à « ${pl.name} »`);
      onClose();
    } else {
      toast(`Déjà dans « ${pl.name} »`);
    }
  };

  const create = (e) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    createPlaylist(n, [track]);
    toast(`Playlist « ${n} » créée`);
    onClose();
  };

  return html`
    <${Sheet} title="Ajouter à une playlist" onClose=${onClose}>
      <p class="sheet__track"><strong>${track.title}</strong><span>${track.artist}</span></p>

      <form class="inline-form" onSubmit=${create}>
        <input
          class="field"
          value=${name}
          maxLength="60"
          placeholder="Nouvelle playlist…"
          aria-label="Nom de la nouvelle playlist"
          onChange=${(e) => setName(e.target.value)}
        />
        <button class="btn" type="submit" disabled=${!name.trim()}>Créer</button>
      </form>

      ${playlists.length
        ? html`<ul class="pick-list">
            ${playlists.map((pl) => {
              const has = pl.tracks.some((t) => t.id === track.id);
              return html`<li key=${pl.id}>
                <button class="pick-list__item" onClick=${() => add(pl)}>
                  <span class="pick-list__name">${pl.name}</span>
                  <span class="muted">${pl.tracks.length} titre${pl.tracks.length > 1 ? 's' : ''}</span>
                  ${has ? html`<${Icon} name="check" size=${18} className="ok" />` : null}
                </button>
              </li>`;
            })}
          </ul>`
        : html`<p class="muted">Aucune playlist pour l’instant : crée la première ci-dessus.</p>`}
    <//>
  `;
}
