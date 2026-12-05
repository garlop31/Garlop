import { useEffect, useMemo, useRef, useState } from 'react';
import { html } from '../lib/html.js';
import { formatTime, formatTotal } from '../lib/utils.js';
import { artistKey, trackKey } from '../lib/music.js';
import { withCachedId } from '../lib/resolve.js';
import { discoverArtists, weekId } from '../lib/taste.js';
import { useDiscover, errorText } from '../context/DiscoverContext.js';
import { useHistory } from '../context/HistoryContext.js';
import { usePlayer } from '../context/PlayerContext.js';
import { useUI } from '../context/UIContext.js';
import { useToast } from '../context/ToastContext.js';
import { Icon } from '../components/Icons.js';
import { Thumb } from '../components/ResultCard.js';
import { ConfirmSheet } from '../components/Dialogs.js';

const SRC_LABEL = { close: 'Proche', disco: 'Découverte', known: 'Favori', radio: '' };
const count = (n) => `${n} titre${n > 1 ? 's' : ''}`;
const total = (list) => list.reduce((s, t) => s + (t.duration || 0), 0);

/**
 * Charge des données asynchrones quand la page est visible et que `key` change.
 * Garde le résultat précédent affiché pendant un rechargement.
 */
function useLoad(key, fn, enabled) {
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

function TrackRow({ track, onPlay, tag, children }) {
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

/** Actions d'un titre recommandé : ajouter à une playlist, « moins comme ça ». */
function RecoActions({ track }) {
  const D = useDiscover();
  return html`
    <button class="icon-btn" onClick=${() => D.addToPlaylist(track)} aria-label=${`Ajouter ${track.title} à une playlist`} title="Ajouter à une playlist">
      <${Icon} name="list-plus" />
    </button>
    <button class="icon-btn" onClick=${() => D.dislikeTrack(track)} aria-label=${`Moins comme ${track.title}`} title="Moins comme ça">
      <${Icon} name="thumbs-down" size=${20} />
    </button>
  `;
}

function TrackList({ tracks, tags = false, actions = 'reco', onRemove }) {
  const D = useDiscover();
  return html`
    <div class="track-list">
      ${tracks.map((t, i) => html`
        <${TrackRow} key=${t.id || trackKey(t)} track=${t} tag=${tags ? t.src : null} onPlay=${() => D.playList(tracks, i, { shuffle: false })}>
          ${actions === 'reco' ? html`<${RecoActions} track=${t} />` : null}
          ${onRemove
            ? html`<button class="icon-btn" onClick=${() => onRemove(t, i)} aria-label=${`Retirer ${t.title}`}><${Icon} name="x" size=${20} /></button>`
            : null}
        <//>`)}
    </div>
  `;
}

function SkeletonRows({ n = 4 }) {
  return html`<div class="track-list" aria-busy="true">
    ${Array.from({ length: n }, (_, i) => html`<div key=${i} class="row row--skeleton"><span class="thumb skeleton"></span>
      <span class="row__text"><span class="skeleton skeleton--line"></span><span class="skeleton skeleton--line skeleton--short"></span></span></div>`)}
  </div>`;
}

function SectionError({ error, onRetry }) {
  const { openSettings } = useUI();
  return html`<p class="hint disco-error">
    ${errorText(error)}${' '}
    <button class="link-btn" onClick=${onRetry}>Réessayer</button>
    ${error?.code === 'key' ? html`${' · '}<button class="link-btn" onClick=${openSettings}>Réglages</button>` : null}
  </p>`;
}

/* ------------------------------------------------------------------- Artistes */

function ArtistChip({ artist, onOpen }) {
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

function ArtistView({ name, onBack, onOpenArtist }) {
  const D = useDiscover();
  const H = useHistory();
  const toast = useToast();
  const [retry, setRetry] = useState(0);
  const top = useLoad(`${name}|${D.api.source}|${retry}`, () => D.api.topTracks(name, { limit: 15 }), true);
  const sims = useLoad(`${name}|${D.api.source}|${retry}`, () => D.api.similarArtists(name, { limit: 12 }), true);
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

      ${(sims.data || []).length
        ? html`<h2 class="disco-h">Artistes similaires</h2>
          <div class="artist-row">
            ${sims.data.map((a) => html`<${ArtistChip} key=${a.name} artist=${a} onOpen=${onOpenArtist} />`)}
          </div>`
        : null}
    </div>
  `;
}

/* ------------------------------------------------------------------------ Flow */

function FlowCard({ onOpen }) {
  const D = useDiscover();
  const { flow, flowTracks, flowStatus, profile } = D;
  const building = flowStatus.state === 'building';
  const stale = flow && flow.week !== weekId();
  const covers = flowTracks.slice(0, 4);

  let body;
  if (building) {
    body = html`<p class="flow-card__sub"><span class="spinner" aria-hidden="true"></span> ${flowStatus.step || 'Préparation…'}</p>`;
  } else if (!flow) {
    body = profile.ready
      ? html`<p class="flow-card__sub">50 titres choisis pour toi chaque lundi : 60 % proches de tes goûts, 30 % de découvertes, 10 % de favoris.</p>
          <div class="pl-controls"><button class="btn" onClick=${() => D.generateFlow()}><${Icon} name="sparkles" size=${20} /> Créer mon Flow</button></div>`
      : html`<p class="flow-card__sub">Écoute quelques titres (au moins 30 secondes chacun) ou crée une playlist : ton premier Flow sera prêt ensuite.</p>`;
  } else {
    body = html`
      <p class="flow-card__sub">
        ${count(flowTracks.length)}${flowTracks.length ? ` · ${formatTotal(total(flowTracks)) || '≈ 3 h'}` : ''}
        ${' · '}${stale ? html`<span class="danger-text">semaine passée</span>` : `préparé le ${new Date(flow.createdAt).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}`}
      </p>
      <div class="pl-controls">
        <button class="btn" disabled=${!flowTracks.length} onClick=${() => D.playList(flowTracks, 0, { shuffle: false })}>
          <${Icon} name="play" size=${20} /> Lecture
        </button>
        <button class="btn btn--ghost" disabled=${!flowTracks.length} onClick=${() => D.playList(flowTracks, 0, { shuffle: true, randomStart: true })}>
          <${Icon} name="shuffle" size=${20} /> Aléatoire
        </button>
        <button class="btn btn--ghost btn--sm" onClick=${onOpen}>Voir les titres</button>
      </div>`;
  }

  return html`
    <section class="flow-card" aria-label="Flow de la semaine">
      <div class="flow-card__head">
        <div class="flow-card__mosaic" aria-hidden="true">
          ${covers.length
            ? covers.map((t) => html`<${Thumb} key=${trackKey(t)} track=${t} />`)
            : html`<span class="flow-card__logo"><${Icon} name="sparkles" size=${34} /></span>`}
        </div>
        <div class="flow-card__title">
          <h2>Flow de la semaine</h2>
          <p class="muted">${flow?.source ? `Recommandations ${flow.source}` : 'Ta playlist personnelle, renouvelée chaque lundi'}</p>
        </div>
        ${flow && !building
          ? html`<button class="icon-btn" onClick=${() => D.generateFlow()} aria-label="Préparer un nouveau Flow" title="Préparer un nouveau Flow">
              <${Icon} name="refresh" />
            </button>`
          : null}
      </div>
      ${body}
      ${flowStatus.state === 'error' && !building ? html`<p class="hint danger-text">${flowStatus.step}</p>` : null}
    </section>
  `;
}

function FlowView({ onBack }) {
  const D = useDiscover();
  const { flowTracks, saving } = D;
  return html`
    <header class="topbar topbar--title">
      <button class="icon-btn" onClick=${onBack} aria-label="Retour"><${Icon} name="chevron-left" /></button>
      <h1 class="ellipsis">Flow de la semaine</h1>
      <div class="topbar__actions">
        <button class="icon-btn" onClick=${() => D.generateFlow()} disabled=${D.flowStatus.state === 'building'}
          aria-label="Préparer un nouveau Flow" title="Préparer un nouveau Flow"><${Icon} name="refresh" /></button>
      </div>
    </header>
    <div class="page__body">
      ${D.flowStatus.state === 'building' ? html`<p class="hint"><span class="spinner" aria-hidden="true"></span> ${D.flowStatus.step}</p>` : null}
      <div class="pl-controls">
        <button class="btn" disabled=${!flowTracks.length} onClick=${() => D.playList(flowTracks, 0, { shuffle: false })}>
          <${Icon} name="play" size=${20} /> Lecture
        </button>
        <button class="btn btn--ghost" disabled=${!flowTracks.length} onClick=${() => D.playList(flowTracks, 0, { shuffle: true, randomStart: true })}>
          <${Icon} name="shuffle" size=${20} /> Aléatoire
        </button>
        <button class="btn btn--ghost btn--sm" disabled=${!flowTracks.length || !!saving} onClick=${D.saveFlowAsPlaylist}>
          <${Icon} name="save" size=${18} /> ${saving ? `Recherche des vidéos… ${saving.done}/${saving.total}` : 'Enregistrer en playlist'}
        </button>
      </div>
      <p class="hint">
        <span class="tag tag--close">Proche</span> proche de tes goûts${' · '}
        <span class="tag tag--disco">Découverte</span> artiste que tu n’écoutes pas encore${' · '}
        <span class="tag tag--known">Favori</span> déjà aimé.
        Touche <${Icon} name="thumbs-down" size=${14} /> pour en entendre moins : le prochain Flow en tiendra compte.
      </p>
      <${TrackList} tracks=${flowTracks} tags=${true} />
    </div>
  `;
}

/* ------------------------------------------------------------ Historique / J'aime */

function dayLabel(ms) {
  const d = new Date(ms);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Aujourd’hui';
  if (d.toDateString() === y.toDateString()) return 'Hier';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

function HistoryView({ onBack, onOpenArtist }) {
  const H = useHistory();
  const D = useDiscover();
  const [confirm, setConfirm] = useState(false);
  const plays = useMemo(() => H.history.plays.filter((p) => !p.skip).slice(-400).reverse(), [H.history.plays]);
  const groups = useMemo(() => {
    const out = [];
    for (const p of plays) {
      const label = dayLabel(p.at);
      if (!out.length || out[out.length - 1].label !== label) out.push({ label, items: [] });
      out[out.length - 1].items.push(p);
    }
    return out;
  }, [plays]);
  const top = D.profile.artists.slice(0, 10);

  return html`
    <header class="topbar topbar--title">
      <button class="icon-btn" onClick=${onBack} aria-label="Retour"><${Icon} name="chevron-left" /></button>
      <h1 class="ellipsis">Historique</h1>
      <div class="topbar__actions">
        <button class="icon-btn" disabled=${!plays.length} onClick=${() => setConfirm(true)} aria-label="Effacer l’historique"><${Icon} name="trash" size=${20} /></button>
      </div>
    </header>
    <div class="page__body">
      <p class="muted pl-summary">${plays.length} écoute${plays.length > 1 ? 's' : ''} enregistrée${plays.length > 1 ? 's' : ''} sur cet appareil</p>
      ${top.length
        ? html`<h2 class="disco-h">Tes artistes du moment</h2>
          <div class="chips chips--left">
            ${top.map((a) => html`<button key=${a.key} class="chip" onClick=${() => onOpenArtist(a.name)}>${a.name}</button>`)}
          </div>`
        : null}
      ${!plays.length ? html`<div class="state"><${Icon} name="clock" size=${36} /><h2>Rien pour l’instant</h2>
        <p>Un titre est ajouté à l’historique après 30 secondes d’écoute.</p></div>` : null}
      ${groups.map((g) => html`
        <h2 key=${g.label} class="disco-h">${g.label}</h2>
        <div class="track-list">
          ${g.items.map((p) => html`
            <${TrackRow} key=${p.at} track=${p} onPlay=${() => D.playList(plays, plays.indexOf(p), { shuffle: false })}>
              <span class="row__time">${new Date(p.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
              <button class="icon-btn" onClick=${() => H.removePlay(p.at)} aria-label=${`Retirer ${p.title} de l’historique`}><${Icon} name="x" size=${20} /></button>
            <//>`)}
        </div>`)}
    </div>
    ${confirm
      ? html`<${ConfirmSheet}
          title="Effacer l’historique ?"
          message="Les écoutes enregistrées seront supprimées de cet appareil. Tes coups de cœur, playlists et le Flow actuel sont conservés."
          onConfirm=${H.clearHistory}
          onClose=${() => setConfirm(false)}
        />`
      : null}
  `;
}

function LikesView({ onBack }) {
  const H = useHistory();
  const D = useDiscover();
  const likes = useMemo(() => [...H.history.likes].reverse().map(withCachedId), [H.history.likes]);
  return html`
    <header class="topbar topbar--title">
      <button class="icon-btn" onClick=${onBack} aria-label="Retour"><${Icon} name="chevron-left" /></button>
      <h1 class="ellipsis">Coups de cœur</h1>
    </header>
    <div class="page__body">
      <div class="pl-controls">
        <button class="btn" disabled=${!likes.length} onClick=${() => D.playList(likes, 0, { shuffle: false })}><${Icon} name="play" size=${20} /> Lecture</button>
        <button class="btn btn--ghost" disabled=${!likes.length} onClick=${() => D.playList(likes, 0, { shuffle: true, randomStart: true })}><${Icon} name="shuffle" size=${20} /> Aléatoire</button>
      </div>
      ${!likes.length ? html`<div class="state"><${Icon} name="heart" size=${36} /><h2>Aucun coup de cœur</h2>
        <p>Touche le cœur dans le lecteur pour garder un titre ici : il comptera beaucoup pour ton Flow.</p></div>` : null}
      <${TrackList} tracks=${likes} actions="none" onRemove=${(t) => D.likeTrack(t)} />
    </div>
  `;
}

/* ---------------------------------------------------------------------- Accueil */

function Home({ active, go }) {
  const D = useDiscover();
  const H = useHistory();
  const { openSettings, setTab } = useUI();
  const { profile, api } = D;
  const [nonce, setNonce] = useState(0);

  // « Parce que tu as écouté… » : un titre récent, figé jusqu'au prochain rafraîchissement
  const [seed, setSeed] = useState(null);
  const seedNonce = useRef(-1);
  const hasRecent = profile.recent.length > 0;
  useEffect(() => {
    if (!active || !hasRecent || seedNonce.current === nonce) return;
    seedNonce.current = nonce;
    const pool = profile.recent.slice(0, 5);
    setSeed(nonce === 0 ? pool[0] : pool[Math.floor(Math.random() * pool.length)]);
  }, [active, nonce, hasRecent]);

  const because = useLoad(
    seed ? `${trackKey(seed)}|${api.source}|${nonce}` : null,
    () => api.similarTracks(seed, { limit: 12 }),
    active,
  );
  const becauseTracks = useMemo(
    () => (because.data || [])
      .filter((t) => !profile.disliked.has(trackKey(t)) && !profile.hidden.has(artistKey(t.artist)))
      .slice(0, 10)
      .map(withCachedId),
    [because.data, profile],
  );

  const artists = useLoad(
    profile.ready ? `${nonce}|${api.source}` : null,
    () => discoverArtists(profile, api, { seeds: 6, limit: 12 }),
    active,
  );

  // Prépare les deux premiers titres du Flow (lecture immédiate quand on appuie sur « Lecture »)
  useEffect(() => {
    if (!active) return;
    D.flowTracks.slice(0, 2).forEach((t) => { if (!t.id) D.resolve(t).catch(() => {}); });
  }, [active, D.flow]);

  const recent = useMemo(() => {
    const seen = new Set();
    const out = [];
    const plays = H.history.plays;
    for (let i = plays.length - 1; i >= 0 && out.length < 6; i--) {
      const p = plays[i];
      if (p.skip || seen.has(trackKey(p))) continue;
      seen.add(trackKey(p));
      out.push(p);
    }
    return out;
  }, [H.history.plays]);

  const likes = H.history.likes;

  return html`
    <header class="topbar topbar--title">
      <h1>Découvrir</h1>
      <div class="topbar__actions">
        <button class="icon-btn" onClick=${() => setNonce((n) => n + 1)} disabled=${!profile.ready}
          aria-label="Nouvelles suggestions" title="Nouvelles suggestions"><${Icon} name="refresh" /></button>
        <button class="icon-btn" onClick=${openSettings} aria-label="Réglages"><${Icon} name="sliders" /></button>
      </div>
    </header>
    <div class="page__body">
      <${FlowCard} onOpen=${() => go({ type: 'flow' })} />

      ${!profile.ready
        ? html`<div class="state">
            <${Icon} name="sparkles" size=${40} />
            <h2>Onde apprend tes goûts</h2>
            <p>Chaque titre écouté plus de 30 secondes, chaque playlist et chaque cœur affinent tes suggestions. Tout reste sur ton appareil.</p>
            <button class="btn" onClick=${() => setTab('search')}>Chercher de la musique</button>
          </div>`
        : null}

      ${seed
        ? html`<section class="disco-section">
            <h2 class="disco-h">Parce que tu as écouté <em>${seed.title}</em></h2>
            ${because.status === 'loading' && !becauseTracks.length ? html`<${SkeletonRows} n=${3} />` : null}
            ${because.status === 'error' ? html`<${SectionError} error=${because.error} onRetry=${() => setNonce((n) => n + 1)} />` : null}
            ${because.status === 'done' && !becauseTracks.length ? html`<p class="hint">Pas de suggestion pour ce titre. Touche ↻ pour en essayer un autre.</p>` : null}
            ${becauseTracks.length
              ? html`<div class="pl-controls">
                  <button class="btn btn--sm" onClick=${() => D.playList(becauseTracks, 0, { shuffle: false })}><${Icon} name="play" size=${18} /> Tout lire</button>
                  <button class="btn btn--ghost btn--sm" onClick=${() => D.startRadio(seed)}><${Icon} name="radio" size=${18} /> Radio de ce titre</button>
                </div>
                <${TrackList} tracks=${becauseTracks} />`
              : null}
          </section>`
        : null}

      ${profile.ready
        ? html`<section class="disco-section">
            <h2 class="disco-h">Artistes à découvrir</h2>
            ${artists.status === 'loading' && !artists.data ? html`<div class="artist-row">${[0, 1, 2, 3].map((i) => html`<span key=${i} class="artist-chip artist-chip--skeleton skeleton"></span>`)}</div>` : null}
            ${artists.status === 'error' ? html`<${SectionError} error=${artists.error} onRetry=${() => setNonce((n) => n + 1)} />` : null}
            ${artists.data && !artists.data.length ? html`<p class="hint">Pas encore de suggestion d’artiste.</p>` : null}
            ${artists.data?.length
              ? html`<div class="artist-row">
                  ${artists.data.map((a) => html`<${ArtistChip} key=${a.name} artist=${a} onOpen=${(name) => go({ type: 'artist', name })} />`)}
                </div>`
              : null}
          </section>`
        : null}

      ${likes.length
        ? html`<section class="disco-section">
            <button class="disco-link" onClick=${() => go({ type: 'likes' })}>
              <span class="disco-link__icon"><${Icon} name="heart" className="icon--filled" /></span>
              <span><strong>Coups de cœur</strong><small class="muted">${count(likes.length)}</small></span>
              <${Icon} name="chevron-left" className="icon--flip" />
            </button>
          </section>`
        : null}

      ${recent.length
        ? html`<section class="disco-section">
            <div class="disco-h-row">
              <h2 class="disco-h">Récemment écouté</h2>
              <button class="link-btn" onClick=${() => go({ type: 'history' })}>Tout voir</button>
            </div>
            <${TrackList} tracks=${recent} actions="none" />
          </section>`
        : null}

      <p class="hint disco-foot">
        Suggestions ${api.source === 'Last.fm' ? 'Last.fm' : 'Deezer'} calculées sur ton appareil.
        ${api.source !== 'Last.fm' ? html`${' '}<button class="link-btn" onClick=${openSettings}>Ajouter une clé Last.fm</button> pour des titres similaires plus précis.` : null}
      </p>
    </div>
  `;
}

/** Onglet « Découvrir » : Flow de la semaine, suggestions, artistes, historique. */
export function DiscoverPage({ active }) {
  const [stack, setStack] = useState([]); // vues ouvertes par-dessus l'accueil
  const view = stack[stack.length - 1] || null;
  const go = (v) => { setStack((s) => [...s, v]); window.scrollTo(0, 0); };
  const back = () => setStack((s) => s.slice(0, -1));
  const openArtist = (name) => go({ type: 'artist', name });

  let content;
  if (view?.type === 'artist') content = html`<${ArtistView} key=${view.name} name=${view.name} onBack=${back} onOpenArtist=${openArtist} />`;
  else if (view?.type === 'flow') content = html`<${FlowView} onBack=${back} />`;
  else if (view?.type === 'history') content = html`<${HistoryView} onBack=${back} onOpenArtist=${openArtist} />`;
  else if (view?.type === 'likes') content = html`<${LikesView} onBack=${back} />`;

  return html`
    <section class="page" hidden=${!active} aria-label="Découvrir">
      <div hidden=${!!view}><${Home} active=${active && !view} go=${go} /></div>
      ${content}
    </section>
  `;
}
