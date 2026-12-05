import { useEffect, useState } from 'react';
import { html } from '../lib/html.js';
import { formatTime, formatTotal, thumbUrl } from '../lib/utils.js';
import { usePlaylists } from '../context/PlaylistsContext.js';
import { usePlayer } from '../context/PlayerContext.js';
import { useToast } from '../context/ToastContext.js';
import { useUI } from '../context/UIContext.js';
import { Icon } from '../components/Icons.js';
import { Thumb } from '../components/ResultCard.js';
import { SortableList } from '../components/SortableList.js';
import { ConfirmSheet, PromptSheet } from '../components/Dialogs.js';

const count = (n) => `${n} titre${n > 1 ? 's' : ''}`;
const total = (tracks) => tracks.reduce((s, t) => s + (t.duration || 0), 0);

/** Onglet « Playlists » : liste des playlists, puis détail d'une playlist (file d'attente). */
export function PlaylistsPage({ active }) {
  const { playlists, createPlaylist, renamePlaylist, deletePlaylist } = usePlaylists();
  const toast = useToast();
  const { openSettings } = useUI();
  const [openId, setOpenId] = useState(null);
  const [dialog, setDialog] = useState(null); // { type: 'create' | 'rename' | 'delete', id? }

  const selected = playlists.find((p) => p.id === openId) || null;
  useEffect(() => { if (openId && !selected) setOpenId(null); }, [openId, selected]);

  const target = dialog?.id ? playlists.find((p) => p.id === dialog.id) : null;

  return html`
    <section class="page" hidden=${!active} aria-label="Playlists">
      ${selected
        ? html`<${PlaylistDetail}
            playlist=${selected}
            onBack=${() => setOpenId(null)}
            onRename=${() => setDialog({ type: 'rename', id: selected.id })}
            onDelete=${() => setDialog({ type: 'delete', id: selected.id })}
          />`
        : html`<${PlaylistList}
            playlists=${playlists}
            onOpen=${setOpenId}
            onCreate=${() => setDialog({ type: 'create' })}
            onSettings=${openSettings}
          />`}

      ${dialog?.type === 'create'
        ? html`<${PromptSheet}
            title="Nouvelle playlist"
            placeholder="Nom de la playlist"
            confirmLabel="Créer"
            onSubmit=${(name) => { const id = createPlaylist(name); setOpenId(id); }}
            onClose=${() => setDialog(null)}
          />`
        : null}
      ${dialog?.type === 'rename' && target
        ? html`<${PromptSheet}
            title="Renommer la playlist"
            initial=${target.name}
            confirmLabel="Renommer"
            onSubmit=${(name) => renamePlaylist(target.id, name)}
            onClose=${() => setDialog(null)}
          />`
        : null}
      ${dialog?.type === 'delete' && target
        ? html`<${ConfirmSheet}
            title="Supprimer la playlist ?"
            message=${`« ${target.name} » et ses ${count(target.tracks.length)} seront supprimés de cet appareil.`}
            onConfirm=${() => { deletePlaylist(target.id); toast(`« ${target.name} » supprimée`); }}
            onClose=${() => setDialog(null)}
          />`
        : null}
    </section>
  `;
}

/* ----------------------------------------------------------------- Liste */

function PlaylistList({ playlists, onOpen, onCreate, onSettings }) {
  const { playQueue } = usePlayer();

  return html`
    <header class="topbar topbar--title">
      <h1>Mes playlists</h1>
      <div class="topbar__actions">
        <button class="btn btn--sm" onClick=${onCreate}><${Icon} name="plus" size=${18} /> Nouvelle</button>
        <button class="icon-btn" onClick=${onSettings} aria-label="Réglages"><${Icon} name="sliders" /></button>
      </div>
    </header>
    <div class="page__body">
      ${playlists.length === 0
        ? html`<div class="state">
            <${Icon} name="playlist" size=${40} />
            <h2>Aucune playlist</h2>
            <p>Crée une playlist ici, ou ajoute un titre depuis les résultats de recherche avec le bouton « + ».</p>
            <button class="btn" onClick=${onCreate}>Créer une playlist</button>
          </div>`
        : html`<ul class="pl-list">
            ${playlists.map((pl) => html`
              <li key=${pl.id} class="pl-card">
                <button class="pl-card__main" onClick=${() => onOpen(pl.id)} aria-label=${`Ouvrir la playlist ${pl.name}`}>
                  <span class="pl-card__cover">
                    ${pl.tracks[0]
                      ? html`<img src=${thumbUrl(pl.tracks[0].id)} alt="" loading="lazy" />`
                      : html`<${Icon} name="music" size=${26} />`}
                  </span>
                  <span class="pl-card__text">
                    <strong>${pl.name}</strong>
                    <span class="muted">${count(pl.tracks.length)}${pl.tracks.length ? ` · ${formatTotal(total(pl.tracks))}` : ''}</span>
                  </span>
                </button>
                <button
                  class="icon-btn icon-btn--play"
                  disabled=${!pl.tracks.length}
                  onClick=${() => playQueue(pl.tracks, 0, { shuffle: false })}
                  aria-label=${`Lire ${pl.name}`}
                ><${Icon} name="play" size=${22} /></button>
              </li>`)}
          </ul>`}
    </div>
  `;
}

/* ---------------------------------------------------------------- Détail */

function PlaylistDetail({ playlist, onBack, onRename, onDelete }) {
  const { removeTrack, reorderTracks } = usePlaylists();
  const P = usePlayer();
  const { tracks } = playlist;
  const repeatIcon = P.repeat === 'one' ? 'repeat-one' : 'repeat';
  const repeatLabel = { off: 'Répétition : désactivée', all: 'Répétition : toute la file', one: 'Répétition : ce titre' }[P.repeat];

  return html`
    <header class="topbar topbar--title">
      <button class="icon-btn" onClick=${onBack} aria-label="Retour aux playlists"><${Icon} name="chevron-left" /></button>
      <h1 class="ellipsis">${playlist.name}</h1>
      <div class="topbar__actions">
        <button class="icon-btn" onClick=${onRename} aria-label="Renommer"><${Icon} name="pencil" size=${20} /></button>
        <button class="icon-btn" onClick=${onDelete} aria-label="Supprimer la playlist"><${Icon} name="trash" size=${20} /></button>
      </div>
    </header>

    <div class="page__body">
      <p class="muted pl-summary">${count(tracks.length)}${tracks.length ? ` · ${formatTotal(total(tracks))}` : ''}</p>

      <div class="pl-controls">
        <button class="btn" disabled=${!tracks.length} onClick=${() => P.playQueue(tracks, 0, { shuffle: false })}>
          <${Icon} name="play" size=${20} /> Lecture
        </button>
        <button class="btn btn--ghost" disabled=${!tracks.length}
          onClick=${() => P.playQueue(tracks, 0, { shuffle: true, randomStart: true })}>
          <${Icon} name="shuffle" size=${20} /> Aléatoire
        </button>
        <button class="icon-btn ${P.repeat !== 'off' ? 'is-on' : ''}" onClick=${P.cycleRepeat}
          aria-label=${repeatLabel} title=${repeatLabel}><${Icon} name=${repeatIcon} /></button>
      </div>

      ${tracks.length === 0
        ? html`<div class="state">
            <${Icon} name="list-plus" size=${36} />
            <h2>Playlist vide</h2>
            <p>Va dans l’onglet Recherche et touche « + » sur un résultat pour l’ajouter ici.</p>
          </div>`
        : html`<${SortableList}
            items=${tracks}
            getKey=${(t) => t.id}
            onReorder=${(from, to) => reorderTracks(playlist.id, from, to)}
            renderItem=${(t, i, { handleProps, dragging }) => html`
              <div class="row ${dragging ? 'row--dragging' : ''} ${P.track?.id === t.id ? 'row--current' : ''}">
                <button class="drag-handle" ...${handleProps}><${Icon} name="grip" size=${22} /></button>
                <button class="row__main" onClick=${() => P.playQueue(tracks, i)} aria-label=${`Lire ${t.title}`}>
                  <${Thumb} track=${t} current=${P.track?.id === t.id} playing=${P.playing} />
                  <span class="row__text">
                    <strong class="row__title">${t.title}</strong>
                    <span class="row__artist">${t.artist}${t.duration ? ` · ${formatTime(t.duration)}` : ''}</span>
                  </span>
                </button>
                <button class="icon-btn" onClick=${() => removeTrack(playlist.id, i)} aria-label=${`Retirer ${t.title}`}>
                  <${Icon} name="x" size=${20} />
                </button>
              </div>`}
          />`}
    </div>
  `;
}
