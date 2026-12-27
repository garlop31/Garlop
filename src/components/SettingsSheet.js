import { useState } from 'react';
import { html } from '../lib/html.js';
import { useSettings } from '../context/SettingsContext.js';
import { useUI } from '../context/UIContext.js';
import { useHistory } from '../context/HistoryContext.js';
import { useToast } from '../context/ToastContext.js';
import { clearMusicCache } from '../lib/music.js';
import { Sheet } from './Sheet.js';
import { DataSection } from './DataSection.js';

function Switch({ label, hint, checked, onChange }) {
  return html`
    <label class="switch-row">
      <span>
        ${label}
        ${hint ? html`<small class="hint">${hint}</small>` : null}
      </span>
      <input type="checkbox" checked=${checked} onChange=${(e) => onChange(e.target.checked)} />
    </label>
  `;
}

/** Réglages : clé API YouTube, options de lecture, données (sauvegarde), installation de l'app. */
export function SettingsSheet({ onClose }) {
  const { settings, set } = useSettings();
  const { canInstall, install } = useUI();
  const [showKey, setShowKey] = useState(false);
  const [showLfm, setShowLfm] = useState(false);
  const H = useHistory();
  const toast = useToast();
  const [confirmReset, setConfirmReset] = useState(false);

  return html`
    <${Sheet} title="Réglages" onClose=${onClose}>
      <section class="settings-group">
        <h3>Recherche</h3>
        <label class="field-label" for="api-key">Clé API YouTube Data v3 (facultative)</label>
        <div class="inline-form">
          <input
            id="api-key"
            class="field"
            type=${showKey ? 'text' : 'password'}
            autoComplete="off"
            spellCheck="false"
            placeholder="AIza…"
            value=${settings.apiKey}
            onChange=${(e) => set({ apiKey: e.target.value.trim() })}
          />
          <button class="btn btn--ghost" type="button" onClick=${() => setShowKey((s) => !s)}>
            ${showKey ? 'Masquer' : 'Afficher'}
          </button>
        </div>
        <p class="hint">
          Sans clé, la recherche passe par des services publics gratuits (Piped, Invidious, DuckDuckGo) qui
          peuvent être lents ou indisponibles. Avec une clé, chaque recherche coûte 100 unités sur un quota
          de 10 000 par jour. La clé reste dans ce navigateur ; restreins-la à l’adresse de ton site dans la
          console Google Cloud.
        </p>
        <${Switch}
          label="Recherche pendant la frappe"
          hint="Désactive-la pour économiser le quota : seule la touche Entrée lancera la recherche."
          checked=${settings.liveSearch}
          onChange=${(v) => set({ liveSearch: v })}
        />
      </section>

      <section class="settings-group">
        <h3>Découvertes et Flow</h3>
        <label class="field-label" for="lastfm-key">Clé API Last.fm (facultative)</label>
        <div class="inline-form">
          <input
            id="lastfm-key"
            class="field"
            type=${showLfm ? 'text' : 'password'}
            autoComplete="off"
            spellCheck="false"
            placeholder="32 caractères"
            value=${settings.lastfmKey}
            onChange=${(e) => { set({ lastfmKey: e.target.value.trim() }); }}
          />
          <button class="btn btn--ghost" type="button" onClick=${() => setShowLfm((s) => !s)}>
            ${showLfm ? 'Masquer' : 'Afficher'}
          </button>
        </div>
        <p class="hint">
          Sans clé, les suggestions viennent de Deezer (artistes proches, titres phares). Avec une clé Last.fm
          gratuite (last.fm/api/account/create), Onde trouve des <em>titres similaires</em> bien plus précis.
          Les vidéos sont cherchées seulement au moment de la lecture, d’abord sans utiliser ta clé YouTube.
        </p>
        <${Switch}
          label="Enregistrer l’historique d’écoute"
          hint="Un titre compte après 30 s d’écoute ; zappé avant, il compte « en moins ». Reste sur cet appareil."
          checked=${settings.history}
          onChange=${(v) => set({ history: v })}
        />
        <${Switch}
          label="Flow automatique le lundi"
          hint="Prépare 50 titres chaque semaine à l’ouverture d’Onde (60 % proches, 30 % découvertes, 10 % favoris)."
          checked=${settings.autoFlow}
          onChange=${(v) => set({ autoFlow: v })}
        />
        ${H.history.hidden.length
          ? html`<p class="hint">Artistes masqués (touche pour les rétablir) :</p>
            <div class="chips chips--left">
              ${H.history.hidden.map((a) => html`<button key=${a.key} class="chip" onClick=${() => H.unhideArtist(a.key)}>${a.name} ✕</button>`)}
            </div>`
          : null}
        <div class="row-center">
          <button class="btn btn--ghost btn--sm" onClick=${() => { clearMusicCache(); toast('Cache des suggestions vidé'); }}>Vider le cache des suggestions</button>
          <button class="btn btn--ghost btn--sm" onClick=${() => setConfirmReset(true)}>Réinitialiser mes goûts</button>
        </div>
        ${confirmReset
          ? html`<div class="paste-box">
              <p class="hint">Efface l’historique, les coups de cœur, les « moins comme ça » et les artistes masqués. Les playlists sont conservées.</p>
              <div class="row-center">
                <button class="btn btn--danger btn--sm" onClick=${() => { H.resetTaste(); setConfirmReset(false); toast('Goûts réinitialisés'); }}>Tout effacer</button>
                <button class="btn btn--ghost btn--sm" onClick=${() => setConfirmReset(false)}>Annuler</button>
              </div>
            </div>`
          : null}
      </section>

      <section class="settings-group">
        <h3>Expérimental</h3>
        <${Switch}
          label="Mode PiP (iPhone)"
          hint="La lecture ouvre directement la vidéo en plein écran : il reste à quitter l’app pour passer en petite fenêtre. Le plein écran peut se rouvrir à chaque titre. L’app se recharge quand tu changes ce réglage."
          checked=${settings.pipMode}
          onChange=${(v) => {
            set({ pipMode: v });
            // Les options du lecteur YouTube sont fixées à sa création : on recharge (file et position gardées).
            setTimeout(() => location.reload(), 500);
          }}
        />
        <${Switch}
          label="Contrôles YouTube natifs (plein écran / PiP)"
          hint="Rend la vidéo cliquable dans le lecteur agrandi et affiche le bouton plein écran de YouTube. Sur iPhone, quitter l’app depuis le plein écran peut lancer l’image dans l’image. Fermer puis rouvrir l’app après avoir changé ce réglage."
          checked=${settings.nativeControls}
          onChange=${(v) => set({ nativeControls: v })}
        />
      </section>

      <section class="settings-group">
        <h3>Lecture en arrière-plan</h3>
        <${Switch}
          label="Audio de maintien"
          hint="Joue un son silencieux en boucle pour que le navigateur garde la lecture et les contrôles de l’écran de verrouillage."
          checked=${settings.keepAlive}
          onChange=${(v) => set({ keepAlive: v })}
        />
        <${Switch}
          label="Reprise automatique"
          hint="Si le système coupe la lecture, elle repart à la bonne position au retour dans l’app."
          checked=${settings.autoResume}
          onChange=${(v) => set({ autoResume: v })}
        />
        <${Switch}
          label="Garder l’écran allumé"
          hint="Seulement quand le lecteur plein écran (vidéo) est affiché."
          checked=${settings.keepScreenOn}
          onChange=${(v) => set({ keepScreenOn: v })}
        />
      </section>

      <${DataSection} />

      <section class="settings-group">
        <h3>Application</h3>
        ${canInstall
          ? html`<button class="btn" onClick=${install}>Installer Onde</button>`
          : html`<p class="hint">
              Pour l’installer : Chrome / Edge → menu « Installer l’application » ; Safari (iPhone) → Partager →
              « Sur l’écran d’accueil ». L’installation améliore nettement la lecture en arrière-plan.
            </p>`}
      </section>
    <//>
  `;
}
