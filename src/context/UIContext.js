import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { html } from '../lib/html.js';

/**
 * État d'interface partagé : feuille « Ajouter à une playlist », réglages,
 * et invite d'installation de la PWA (beforeinstallprompt).
 */
const Ctx = createContext(null);

export function UIProvider({ children }) {
  const [pickerTrack, setPickerTrack] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [installEvent, setInstallEvent] = useState(null);

  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault(); // on déclenche l'invite nous-mêmes, depuis les réglages
      setInstallEvent(e);
    };
    const onInstalled = () => setInstallEvent(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const value = useMemo(
    () => ({
      pickerTrack,
      openPicker: (track) => setPickerTrack(track),
      closePicker: () => setPickerTrack(null),
      settingsOpen,
      openSettings: () => setSettingsOpen(true),
      closeSettings: () => setSettingsOpen(false),
      canInstall: !!installEvent,
      install: async () => {
        if (!installEvent) return;
        installEvent.prompt();
        await installEvent.userChoice.catch(() => null);
        setInstallEvent(null);
      },
    }),
    [pickerTrack, settingsOpen, installEvent]
  );
  return html`<${Ctx.Provider} value=${value}>${children}<//>`;
}

export const useUI = () => useContext(Ctx);
