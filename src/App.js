import { useEffect } from 'react';
import { html } from './lib/html.js';
import { SettingsProvider } from './context/SettingsContext.js';
import { ToastProvider, useToast } from './context/ToastContext.js';
import { UIProvider, useUI } from './context/UIContext.js';
import { PlaylistsProvider } from './context/PlaylistsContext.js';
import { PlayerProvider } from './context/PlayerContext.js';
import { HistoryProvider } from './context/HistoryContext.js';
import { DiscoverProvider } from './context/DiscoverContext.js';
import { LibraryProvider } from './context/LibraryContext.js';
import { SearchPage } from './pages/SearchPage.js';
import { PlaylistsPage } from './pages/PlaylistsPage.js';
import { DiscoverPage } from './pages/DiscoverPage.js';
import { TabBar } from './components/TabBar.js';
import { Dock } from './components/Dock.js';
import { AddToPlaylistSheet } from './components/AddToPlaylistSheet.js';
import { SettingsSheet } from './components/SettingsSheet.js';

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
  const { tab, setTab, pickerTrack, closePicker, settingsOpen, closeSettings } = useUI();

  // Les pages restent montées (masquées) : la recherche et sa liste survivent au changement d'onglet.
  useEffect(() => { window.scrollTo(0, 0); }, [tab]);

  return html`
    <div class="app">
      <main>
        <${SearchPage} active=${tab === 'search'} />
        <${DiscoverPage} active=${tab === 'discover'} />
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

/** Ordre des providers : réglages → toasts → UI → playlists → historique → lecteur → découvertes → fichiers. */
export default function App() {
  return html`
    <${SettingsProvider}>
      <${ToastProvider}>
        <${UIProvider}>
          <${PlaylistsProvider}>
            <${HistoryProvider}>
              <${PlayerProvider}>
                <${DiscoverProvider}>
                  <${LibraryProvider}>
                    <${Shell} />
                  <//>
                <//>
              <//>
            <//>
          <//>
        <//>
      <//>
    <//>
  `;
}
