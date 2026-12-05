import { useEffect, useState } from 'react';
import { html } from './lib/html.js';
import { SettingsProvider } from './context/SettingsContext.js';
import { ToastProvider, useToast } from './context/ToastContext.js';
import { UIProvider, useUI } from './context/UIContext.js';
import { PlaylistsProvider } from './context/PlaylistsContext.js';
import { PlayerProvider } from './context/PlayerContext.js';
import { SearchPage } from './pages/SearchPage.js';
import { PlaylistsPage } from './pages/PlaylistsPage.js';
import { TabBar } from './components/TabBar.js';
import { Dock } from './components/Dock.js';
import { AddToPlaylistSheet } from './components/AddToPlaylistSheet.js';
import { SettingsSheet } from './components/SettingsSheet.js';

/** Onglet initial : ?tab=playlists (raccourci de l'app installée). */
function initialTab() {
  const t = new URLSearchParams(location.search).get('tab');
  return t === 'playlists' ? 'playlists' : 'search';
}

/** Affiche un toast si une sauvegarde locale échoue (stockage plein, bloqué…). */
function StorageErrorWatcher() {
  const toast = useToast();
  useEffect(() => {
    const onError = (e) => toast(e.detail || 'Sauvegarde impossible', { duration: 6000 });
    window.addEventListener('onde:storage-error', onError);
    return () => window.removeEventListener('onde:storage-error', onError);
  }, [toast]);
  return null;
}

function Shell() {
  const [tab, setTab] = useState(initialTab);
  const { pickerTrack, closePicker, settingsOpen, closeSettings } = useUI();

  // Les deux pages restent montées (masquées) : la recherche et sa liste survivent au changement d'onglet.
  useEffect(() => { window.scrollTo(0, 0); }, [tab]);

  return html`
    <div class="app">
      <main>
        <${SearchPage} active=${tab === 'search'} />
        <${PlaylistsPage} active=${tab === 'playlists'} />
      </main>
    </div>

    <${StorageErrorWatcher} />
    <${Dock} />
    <${TabBar} active=${tab} onChange=${setTab} />

    ${pickerTrack ? html`<${AddToPlaylistSheet} track=${pickerTrack} onClose=${closePicker} />` : null}
    ${settingsOpen ? html`<${SettingsSheet} onClose=${closeSettings} />` : null}
  `;
}

/** Ordre des providers : réglages → toasts → UI → playlists → lecteur. */
export default function App() {
  return html`
    <${SettingsProvider}>
      <${ToastProvider}>
        <${UIProvider}>
          <${PlaylistsProvider}>
            <${PlayerProvider}>
              <${Shell} />
            <//>
          <//>
        <//>
      <//>
    <//>
  `;
}
