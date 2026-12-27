import { useEffect, useRef, useState } from 'react';
import { html } from '../lib/html.js';
import { duckLink, formatTime } from '../lib/utils.js';
import { usePlayer, usePlayerTime } from '../context/PlayerContext.js';
import { useSettings } from '../context/SettingsContext.js';
import { useUI } from '../context/UIContext.js';
import { useHistory } from '../context/HistoryContext.js';
import { useDiscover } from '../context/DiscoverContext.js';
import { useWakeLock } from '../hooks/useWakeLock.js';
import { isLocalId } from '../lib/files.js';
import { Icon } from './Icons.js';
import { LocalCover } from './ResultCard.js';

/** Curseur (position / volume). onInput suit le doigt, onCommit n'est appelé qu'au relâchement. */
function Slider({ value, max, step = 1, onInput, onCommit, label, disabled }) {
  const ref = useRef(null);
  const commit = useRef(onCommit);
  commit.current = onCommit;

  // L'événement natif « change » ne part qu'au relâchement (React, lui, mappe onChange sur « input »).
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const handler = () => commit.current?.(Number(el.value));
    el.addEventListener('change', handler);
    return () => el.removeEventListener('change', handler);
  }, []);

  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return html`<input
    ref=${ref}
    type="range"
    class="range"
    min="0"
    max=${max || 0}
    step=${step}
    value=${Math.min(value, max || 0)}
    disabled=${disabled}
    aria-label=${label}
    style=${{ '--p': `${pct}%` }}
    onChange=${(e) => onInput(Number(e.target.value))}
  />`;
}

/**
 * Mini-lecteur ancré en bas de l'écran, extensible en lecteur plein écran.
 *
 * IMPORTANT : l'hôte de l'iframe YouTube (`hostRef`, dans `.dock__video`) n'est jamais déplacé ni
 * recréé dans le DOM. Seule la classe CSS `dock--open` change sa taille et sa position,
 * donc la lecture ne se coupe pas quand on déplie ou replie le lecteur.
 */
export function Dock() {
  const P = usePlayer();
  const { current, duration } = usePlayerTime();
  const { settings, set } = useSettings();
  const { openPicker } = useUI();
  const { isLiked } = useHistory();
  const D = useDiscover();
  const [open, setOpen] = useState(false);
  const [seekVal, setSeekVal] = useState(null);
  const { track, playing, buffering, interrupted } = P;
  const hasTrack = !!track;
  const local = isLocalId(track?.id);     // fichier de l'utilisateur : pas besoin de YouTube
  const apiError = local ? null : P.apiError;
  const liked = isLiked(track);
  const heartLabel = liked ? 'Retirer des coups de cœur' : 'J’aime (ajouter aux coups de cœur)';

  // Écran allumé tant que la vidéo est affichée (lecteur plein écran) et en lecture.
  useWakeLock(settings.keepScreenOn && playing && open);

  // Réserve la place du mini-lecteur dans la mise en page.
  useEffect(() => {
    document.body.classList.toggle('has-dock', hasTrack);
    return () => document.body.classList.remove('has-dock');
  }, [hasTrack]);

  useEffect(() => {
    document.body.classList.toggle('no-scroll', open);
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => { if (!hasTrack) setOpen(false); }, [hasTrack]);

  const shown = seekVal ?? current;
  const pct = duration > 0 ? Math.min(100, (current / duration) * 100) : 0;
  const repeatIcon = P.repeat === 'one' ? 'repeat-one' : 'repeat';
  const repeatLabel = { off: 'Répétition : désactivée', all: 'Répétition : toute la file', one: 'Répétition : ce titre' }[P.repeat];

  const alert = interrupted && !playing
    ? html`<div class="dock__alert" role="alert">
        <span>Lecture interrompue à ${formatTime(interrupted.at)}</span>
        <button class="btn btn--sm" onClick=${P.resume}>Reprendre</button>
      </div>`
    : null;

  return html`
    <section class="dock ${open ? 'dock--open' : ''}" hidden=${!hasTrack} aria-label="Lecteur">
      <div class="dock__top">
        <button class="icon-btn" onClick=${() => setOpen(false)} aria-label="Réduire le lecteur"><${Icon} name="chevron-down" /></button>
        <span class="dock__top-title">Lecture en cours</span>
        <button class="icon-btn ${liked ? 'is-on' : ''}" onClick=${() => track && D.likeTrack(track)} aria-pressed=${liked}
          aria-label=${heartLabel} title=${heartLabel}>
          <${Icon} name="heart" className=${liked ? 'icon--filled' : ''} />
        </button>
        <button class="icon-btn" disabled=${!track?.id} onClick=${() => track?.id && openPicker(track)} aria-label="Ajouter à une playlist" title="Ajouter à une playlist">
          <${Icon} name="list-plus" />
        </button>
      </div>

      ${alert}

      <div class="dock__progress" aria-hidden="true"><i style=${{ width: `${pct}%` }}></i></div>

      <div class="dock__row">
        <div class="dock__video">
          <div ref=${P.hostRef}></div>
          ${local ? html`<div class="dock__cover"><${LocalCover} id=${track.id} /></div>` : null}
        </div>

        <button class="dock__meta" onClick=${() => setOpen((o) => !o)} aria-label=${open ? 'Réduire le lecteur' : 'Agrandir le lecteur'}>
          <strong class="dock__title">${track?.title || ''}</strong>
          <span class="dock__artist">
            ${apiError ? 'Lecteur YouTube indisponible' : track?.artist || ''}
          </span>
        </button>

        <div class="dock__mini">
          <button class="icon-btn" onClick=${P.prev} aria-label="Précédent"><${Icon} name="prev" /></button>
          <button class="icon-btn icon-btn--play" onClick=${P.toggle} aria-label=${playing ? 'Pause' : 'Lecture'}>
            <${Icon} name=${playing ? 'pause' : 'play'} size=${24} />
          </button>
          <button class="icon-btn" onClick=${P.next} aria-label="Suivant"><${Icon} name="next" /></button>
        </div>
      </div>

      ${apiError
        ? html`<div class="dock__alert dock__alert--static" role="alert">
            <span>${apiError}</span>
            <button class="btn btn--sm" onClick=${P.retryPlayer}>Réessayer</button>
          </div>`
        : null}

      <div class="dock__full">
        <div class="seek">
          <${Slider}
            value=${shown}
            max=${duration}
            step="0.1"
            label="Position de lecture"
            disabled=${!duration}
            onInput=${setSeekVal}
            onCommit=${(v) => { P.seek(v); setSeekVal(null); }}
          />
          <div class="seek__times"><span>${formatTime(shown)}</span><span>${formatTime(duration)}</span></div>
        </div>

        <div class="transport">
          <button class="icon-btn ${P.shuffle ? 'is-on' : ''}" aria-pressed=${P.shuffle} onClick=${P.toggleShuffle}
            aria-label="Lecture aléatoire" title="Lecture aléatoire"><${Icon} name="shuffle" /></button>
          <button class="icon-btn icon-btn--lg" onClick=${P.prev} aria-label="Précédent"><${Icon} name="prev" size=${28} /></button>
          <button class="icon-btn icon-btn--play icon-btn--xl ${buffering ? 'is-busy' : ''}" onClick=${P.toggle}
            aria-label=${playing ? 'Pause' : 'Lecture'}><${Icon} name=${playing ? 'pause' : 'play'} size=${32} /></button>
          <button class="icon-btn icon-btn--lg" onClick=${P.next} aria-label="Suivant"><${Icon} name="next" size=${28} /></button>
          <button class="icon-btn ${P.repeat !== 'off' ? 'is-on' : ''}" onClick=${P.cycleRepeat}
            aria-label=${repeatLabel} title=${repeatLabel}><${Icon} name=${repeatIcon} /></button>
        </div>

        <div class="volume">
          <${Icon} name="volume" size=${20} />
          <${Slider} value=${P.volume} max=${100} label="Volume" onInput=${P.setVolume} />
          <span class="volume__val">${P.volume}</span>
        </div>

        <div class="dock__extras">
          <button class="btn btn--ghost btn--sm" disabled=${!track?.id} onClick=${() => track?.id && openPicker(track)}>
            <${Icon} name="list-plus" size=${18} /> Ajouter à une playlist
          </button>
          <button class="btn btn--ghost btn--sm" onClick=${() => track && D.startRadio(track)}>
            <${Icon} name="radio" size=${18} /> Radio de ce titre
          </button>
          <button class="btn btn--ghost btn--sm" onClick=${() => track && D.dislikeTrack(track)}>
            <${Icon} name="thumbs-down" size=${18} /> Moins comme ça
          </button>
          ${track?.id && !local
            ? html`<a class="btn btn--ghost btn--sm" href=${duckLink(track.id)} target="_blank" rel="noopener noreferrer">
                <${Icon} name="external" size=${18} /> Voir la page
              </a>`
            : null}
        </div>

        <label class="switch-row">
          <span>Garder l’écran allumé pendant la vidéo</span>
          <input type="checkbox" checked=${settings.keepScreenOn} onChange=${(e) => set({ keepScreenOn: e.target.checked })} />
        </label>
      </div>
    </section>
  `;
}
