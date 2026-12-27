import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { html } from '../lib/html.js';
import { KEYS, loadJSON, saveJSON } from '../lib/storage.js';

/** Préférences utilisateur, persistées en localStorage. */
const DEFAULTS = {
  apiKey: '',          // clé API YouTube Data v3 (facultative)
  liveSearch: true,    // recherche pendant la frappe (debounce)
  keepScreenOn: true,  // Wake Lock quand le lecteur plein écran est affiché
  autoResume: true,    // reprise automatique après une interruption
  keepAlive: true,     // audio silencieux pour maintenir la lecture en arrière-plan
  nativeControls: false, // expérimental : contrôles + plein écran natifs YouTube (PiP sur iPhone)
  pipMode: false,      // la lecture ouvre directement le plein écran natif (iPhone), pour passer en PiP
  lastfmKey: '',       // clé API Last.fm (facultative) : meilleures recommandations
  history: true,       // enregistrer l'historique d'écoute (sert au Flow et à Découvrir)
  themePick: {},       // playlist Deezer choisie pour chaque moment / décennie (« Autre sélection »)
  autoFlow: true,      // préparer le Flow de la semaine automatiquement le lundi
};

const Ctx = createContext(null);

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(() => ({ ...DEFAULTS, ...loadJSON(KEYS.settings, {}) }));
  useEffect(() => { saveJSON(KEYS.settings, settings); }, [settings]);

  const set = useCallback((patch) => setSettings((s) => ({ ...s, ...patch })), []);
  const value = useMemo(() => ({ settings, set }), [settings, set]);
  return html`<${Ctx.Provider} value=${value}>${children}<//>`;
}

export const useSettings = () => useContext(Ctx);
