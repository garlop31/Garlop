import { useEffect, useMemo, useRef, useState } from 'react';
import { html } from '../lib/html.js';
import { formatTime, formatTotal } from '../lib/utils.js';
import { TOP_SIZE, allMyTracks, likedTracks, mostPlayed } from '../lib/autoPlaylists.js';
import { ALL_THEMES, DECADES, MOMENTS, TOP50, loadTheme } from '../lib/themes.js';
import { weekId } from '../lib/taste.js';
import { useDiscover } from '../context/DiscoverContext.js';
import { useHistory } from '../context/HistoryContext.js';
import { useLibrary } from '../context/LibraryContext.js';
import { useSettings } from '../context/SettingsContext.js';
import { usePlaylists } from '../context/PlaylistsContext.js';
import { usePlayer } from '../context/PlayerContext.js';
import { useToast } from '../context/ToastContext.js';
import { useUI } from '../context/UIContext.js';
import { Icon } from '../components/Icons.js';
import { Artwork, Thumb } from '../components/ResultCard.js';
import { TrackListPage, useLoad } from '../components/Music.js';
import { SortableList } from '../components/SortableList.js';
import { ConfirmSheet, PromptSheet } from '../components/Dialogs.js';

const count = (n) => `${n} titre${n > 1 ? 's' : ''}`;
const total = (tracks) => tracks.reduce((s, t) => s + (t.duration || 0), 0);

const AUTO = {
  likes: { name: 'Coups de cœur', icon: 'heart', empty: ['Aucun coup de cœur', 'Touche le cœur dans le lecteur pour garder un titre ici.'] },
  all: { name: 'Tous mes titres', icon: 'music', empty: ['Rien pour l’instant', 'Tes coups de cœur et les titres de tes playlists se réunissent ici.'] },
  top: { name: `Mon Top ${TOP_SIZE}`, icon: 'sparkles', empty: ['Pas encore d’écoutes', 'Un titre compte après 30 secondes d’écoute.'] },
};

/** Onglet « Playlists » : automatiques, personnelles, fichiers hors ligne, moments et décennies. */
export function PlaylistsPage({ active }) {
  const { playlists, createPlaylist, renamePlaylist, deletePlaylist } = usePlaylists();
  const toast = useToast();
  const { openSettings } = useUI();
  const [openId, setOpenId] = useState(null);
  const [view, setView] = useState(null); // page ouverte : clé de AUTO, 'files' ou identifiant de thème
  const go = (v) => { setView(v); window.scrollTo(0, 0); };
  const back = () => go(null);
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
        : view === 'files'
          ? html`<${FilesView} onBack=${back} />`
          : view && AUTO[view]
            ? html`<${AutoView} key=${view} kind=${view} onBack=${back} />`
            : view
              ? html`<${ThemeView} key=${view} theme=${ALL_THEMES.find((t) => t.id === view)} onBack=${back} />`
              : html`<${PlaylistList}
            playlists=${playlists}
            onView=${go}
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

/* ----------------------------------------------------------- Playlists automatiques */

/** Contenu des playlists automatiques, recalculé quand l'historique ou les playlists changent. */
function useAutoTracks() {
  const { history } = useHistory();
  const { playlists } = usePlaylists();
  return useMemo(() => ({
    likes: likedTracks(history),
    all: allMyTracks(history, playlists),
    top: mostPlayed(history),
  }), [history, playlists]);
}

function Empty({ icon, title, text }) {
  return html`<div class="state"><${Icon} name=${icon} size=${36} /><h2>${title}</h2><p>${text}</p></div>`;
}

function AutoView({ kind, onBack }) {
  const D = useDiscover();
  const a = AUTO[kind];
  const tracks = useAutoTracks()[kind];
  return html`<${TrackListPage}
    title=${a.name}
    subtitle=${kind === 'top' ? 'les plus écoutés' : ''}
    tracks=${tracks}
    onBack=${onBack}
    save=${false}
    actions=${kind === 'likes' ? 'none' : 'add'}
    onRemove=${kind === 'likes' ? (t) => D.likeTrack(t) : undefined}
    empty=${html`<${Empty} icon=${a.icon} title=${a.empty[0]} text=${a.empty[1]} />`}
  />`;
}

/* ------------------------------------------------------- Moments, décennies, Top 50 */

const NONE = [];

function ThemeView({ theme, onBack }) {
  const D = useDiscover();
  const { settings, set } = useSettings();
  const [retry, setRetry] = useState(0);
  const pick = settings.themePick?.[theme.id] ?? null;
  const st = useLoad(`${theme.id}|${pick}|${retry}|${weekId()}`, () => loadTheme(theme, { pick, profile: D.profile, api: D.api }), true);
  // Les titres notés « moins comme ça » et les artistes masqués ne reviennent pas ici.
  const tracks = useMemo(
    () => (st.data ? st.data.tracks.filter((t) => D.allowed(t)) : NONE),
    [st.data, D.allowed],
  );
  const nextPick = st.status === 'done' ? st.data?.nextPick : null;
  return html`<${TrackListPage}
    title=${theme.name}
    subtitle=${st.data?.source || ''}
    tracks=${st.status === 'loading' ? NONE : tracks}
    load=${st}
    onRetry=${() => setRetry((r) => r + 1)}
    onBack=${onBack}
    extra=${theme.chart
      ? null
      : html`<button class="btn btn--ghost btn--sm" disabled=${nextPick == null}
          onClick=${() => set({ themePick: { ...settings.themePick, [theme.id]: nextPick } })}>
          <${Icon} name="refresh" size=${18} /> Autre sélection
        </button>`}
  />`;
}

function ThemeTiles({ themes, onView }) {
  return html`<div class="tiles">
    ${themes.map((t) => html`<button key=${t.id} class="tile" style=${{ '--h': t.hue }} onClick=${() => onView(t.id)}>${t.name}</button>`)}
  </div>`;
}

/* ----------------------------------------------------------- Mes fichiers (hors ligne) */

const ACCEPT = 'audio/*,.mp3,.m4a,.m4b,.m4p,.aac,.wav,.flac,.aif,.aiff';

function FilesView({ onBack }) {
  const L = useLibrary();
  const input = useRef(null);
  const [remove, setRemove] = useState(null);
  const size = L.files.reduce((n, f) => n + f.size, 0);
  const sizeLabel = size > 1e9 ? `${(size / 1e9).toFixed(1).replace('.', ',')} Go` : `${Math.max(1, Math.round(size / 1e6))} Mo`;
  const add = html`<button class="btn btn--sm" disabled=${!!L.importing} onClick=${() => input.current?.click()}>
    <${Icon} name="plus" size=${18} /> ${L.importing ? `${L.importing.done}/${L.importing.total}` : 'Importer'}
  </button>`;
  return html`
    <${TrackListPage}
      title="Mes fichiers"
      subtitle=${L.files.length ? `${sizeLabel}, disponibles hors ligne` : ''}
      tracks=${L.files}
      onBack=${onBack}
      extra=${add}
      save=${false}
      actions="add"
      onRemove=${setRemove}
      empty=${html`<${Empty} icon="music" title="Ta musique, même sans internet"
        text="Touche « Importer » et choisis tes MP3 ou M4A dans l’app Fichiers. Ils sont copiés dans Onde, sur cet appareil." />`}
    >
      <p class="hint">Garde tes fichiers d’origine : si les données du navigateur sont effacées, réimporte-les et tes playlists les retrouveront.</p>
    <//>
    <input ref=${input} type="file" accept=${ACCEPT} multiple hidden
      onChange=${(e) => { const list = [...e.target.files]; e.target.value = ''; L.importFiles(list); }} />
    ${remove
      ? html`<${ConfirmSheet}
          title="Retirer ce fichier ?"
          message=${`« ${remove.title} » sera effacé d’Onde. Ton fichier d’origine n’est pas touché.`}
          confirmLabel="Retirer"
          onConfirm=${() => L.deleteFile(remove.id)}
          onClose=${() => setRemove(null)}
        />`
      : null}
  `;
}

/* ----------------------------------------------------------------- Liste */

function PlaylistCard({ name, tracks, icon, onOpen }) {
  const D = useDiscover();
  return html`
    <li class="pl-card">
      <button class="pl-card__main" onClick=${onOpen} aria-label=${`Ouvrir la playlist ${name}`}>
        <span class="pl-card__cover ${icon ? 'pl-card__cover--auto' : ''}">
          ${icon
            ? html`<${Icon} name=${icon} size=${26} className=${icon === 'heart' ? 'icon--filled' : ''} />`
            : tracks[0]
              ? html`<${Artwork} track=${tracks[0]} />`
              : html`<${Icon} name="music" size=${26} />`}
        </span>
        <span class="pl-card__text">
          <strong>${name}</strong>
          <span class="muted">${count(tracks.length)}${total(tracks) ? ` · ${formatTotal(total(tracks))}` : ''}</span>
        </span>
      </button>
      <button class="icon-btn icon-btn--play" disabled=${!tracks.length}
        onClick=${() => D.playList(tracks, 0, { shuffle: false })} aria-label=${`Lire ${name}`}
      ><${Icon} name="play" size=${22} /></button>
    </li>
  `;
}

function PlaylistList({ playlists, onOpen, onView, onCreate, onSettings }) {
  const auto = useAutoTracks();
  const { files } = useLibrary();

  return html`
    <header class="topbar topbar--title">
      <h1>Playlists</h1>
      <div class="topbar__actions">
        <button class="btn btn--sm" onClick=${onCreate}><${Icon} name="plus" size=${18} /> Nouvelle</button>
        <button class="icon-btn" onClick=${onSettings} aria-label="Réglages"><${Icon} name="sliders" /></button>
      </div>
    </header>
    <div class="page__body">
      <ul class="pl-list">
        ${Object.keys(AUTO).map((k) => html`<${PlaylistCard} key=${k} name=${AUTO[k].name} icon=${AUTO[k].icon} tracks=${auto[k]} onOpen=${() => onView(k)} />`)}
        <${PlaylistCard} key="files" name="Mes fichiers (hors ligne)" icon="save" tracks=${files} onOpen=${() => onView('files')} />
      </ul>

      <h2 class="disco-h">Mes playlists</h2>
      ${playlists.length === 0
        ? html`<p class="hint">Aucune playlist pour l’instant. Touche « Nouvelle », ou « + » à côté d’un titre.</p>`
        : html`<ul class="pl-list">
            ${playlists.map((pl) => html`<${PlaylistCard} key=${pl.id} name=${pl.name} tracks=${pl.tracks} onOpen=${() => onOpen(pl.id)} />`)}
          </ul>`}

      <h2 class="disco-h">En ce moment</h2>
      <${ThemeTiles} themes=${[TOP50]} onView=${onView} />
      <h2 class="disco-h">Pour chaque moment</h2>
      <${ThemeTiles} themes=${MOMENTS} onView=${onView} />
      <h2 class="disco-h">Par décennie</h2>
      <${ThemeTiles} themes=${DECADES} onView=${onView} />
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
