import { useEffect, useRef, useState } from 'react';
import { html } from '../lib/html.js';
import {
  buildBackup, getStorageStatus, markExported, onStorageStatus, parseBackup,
} from '../lib/storage.js';
import { copyText, shareOrDownload, todayStamp } from '../lib/backupFile.js';
import { usePlaylists } from '../context/PlaylistsContext.js';
import { useSettings } from '../context/SettingsContext.js';
import { useToast } from '../context/ToastContext.js';
import { useHistory } from '../context/HistoryContext.js';
import { useDiscover } from '../context/DiscoverContext.js';

const DAY = 86_400_000;

function ago(ms) {
  if (!ms) return 'jamais';
  const d = Math.floor((Date.now() - ms) / DAY);
  if (d <= 0) return 'aujourd’hui';
  if (d === 1) return 'hier';
  return `il y a ${d} jours`;
}

/** Réglages › Mes données : état de la protection, export et import. */
export function DataSection() {
  const toast = useToast();
  const { playlists, importPlaylists } = usePlaylists();
  const { settings, set } = useSettings();
  const { history, importHistory } = useHistory();
  const { importFlow } = useDiscover();
  const [st, setSt] = useState(getStorageStatus);
  const [includeKey, setIncludeKey] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState('');
  const fileInput = useRef(null);

  useEffect(() => onStorageStatus(setSt), []);

  const tracks = playlists.reduce((n, p) => n + p.tracks.length, 0);
  const stale = playlists.length > 0 && (!st.lastExport || Date.now() - st.lastExport > 30 * DAY);

  const doExport = async () => {
    const res = await shareOrDownload(buildBackup({ includeKey }), `onde-sauvegarde-${todayStamp()}.json`);
    if (res === 'cancelled') return;
    markExported();
    toast(res === 'shared' ? 'Sauvegarde prête : choisis « Enregistrer dans Fichiers »' : 'Sauvegarde téléchargée');
  };

  const doCopy = async () => {
    try {
      await copyText(buildBackup({ includeKey }));
      markExported();
      toast('Sauvegarde copiée : colle-la dans une note pour la garder');
    } catch {
      toast('Copie impossible dans ce navigateur');
    }
  };

  const restore = (text) => {
    try {
      const backup = parseBackup(text);
      const { added, updated } = importPlaylists(backup.playlists);
      // On garde les clés API actuelles si la sauvegarde n'en contient pas
      const { apiKey, lastfmKey, ...rest } = backup.settings;
      set({ ...rest, ...(apiKey ? { apiKey } : {}), ...(lastfmKey ? { lastfmKey } : {}) });
      if (backup.history) importHistory(backup.history);
      if (backup.flow) importFlow(backup.flow);
      const n = backup.history?.plays?.length || 0;
      toast(`Restauré : ${added} playlist(s) ajoutée(s), ${updated} mise(s) à jour${n ? `, ${n} écoute(s)` : ''}`);
      setPasting(false);
      setPasted('');
    } catch (e) {
      toast(e.message || 'Import impossible');
    }
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) restore(await file.text());
  };

  return html`
    <section class="settings-group">
      <h3>Mes données</h3>
      <p class="hint">
        ${playlists.length} playlist(s), ${tracks} titre(s), ${history.plays.length} écoute(s) et ${history.likes.length} coup(s) de cœur, enregistrés sur cet appareil (double copie).
        <br />Stockage protégé : ${st.persisted === true ? html`<span class="ok">oui</span>` : st.persisted === false ? 'non (le navigateur peut l’effacer)' : 'inconnu'}${' · '}Copie de secours : ${st.idbOk === false ? html`<span class="danger-text">indisponible</span>` : 'active'}
        <br />Dernier enregistrement : ${st.lastSave ? new Date(st.lastSave).toLocaleTimeString('fr-FR') : '—'}${' · '}Dernière sauvegarde exportée : ${html`<span class=${stale ? 'danger-text' : ''}>${ago(st.lastExport)}</span>`}
      </p>
      ${st.lastError ? html`<p class="hint danger-text">${st.lastError}</p>` : null}
      ${stale ? html`<p class="hint danger-text">Pense à exporter une sauvegarde : c’est la seule protection si le navigateur efface ses données.</p>` : null}

      <div class="row-center">
        <button class="btn" onClick=${doExport}>Exporter une sauvegarde</button>
        <button class="btn btn--ghost" onClick=${() => fileInput.current?.click()}>Importer un fichier</button>
      </div>
      <div class="row-center">
        <button class="btn btn--ghost btn--sm" onClick=${doCopy}>Copier en texte</button>
        <button class="btn btn--ghost btn--sm" onClick=${() => setPasting((v) => !v)}>Coller une sauvegarde</button>
      </div>
      <input ref=${fileInput} type="file" accept="application/json,.json" hidden onChange=${onFile} />

      ${pasting
        ? html`<div class="paste-box">
            <textarea class="field" rows="4" placeholder="Colle ici le texte de la sauvegarde" value=${pasted}
              onChange=${(e) => setPasted(e.target.value)}></textarea>
            <button class="btn btn--sm" disabled=${!pasted.trim()} onClick=${() => restore(pasted)}>Restaurer</button>
          </div>`
        : null}

      <label class="switch-row">
        <span>Inclure les clés API dans la sauvegarde
          <small class="hint">Désactivé par défaut : un fichier qui circule ne doit pas contenir ta clé.</small></span>
        <input type="checkbox" checked=${includeKey} disabled=${!settings.apiKey && !settings.lastfmKey} onChange=${(e) => setIncludeKey(e.target.checked)} />
      </label>

      <p class="hint">
        L’import <strong>ajoute</strong> les playlists et l’historique de la sauvegarde sans rien supprimer
        (une playlist identique est mise à jour). Tes fichiers audio n’y sont pas : garde les originaux. Pour éviter les pertes : DuckDuckGo → menu « … » → « Protéger le site » ;
        Safari → ajoute Onde à l’écran d’accueil et ouvre-la depuis l’icône.
      </p>
    </section>
  `;
}
