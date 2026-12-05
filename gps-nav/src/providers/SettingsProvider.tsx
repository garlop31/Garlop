import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { resolvePalette, type Palette, type ThemeMode } from '../config/theme';
import { speech } from '../services/speech/speechService';
import { readJSON, writeJSON } from '../services/storage/storage';

export interface Settings {
  theme: ThemeMode;
  voice: boolean;
  showFlow: boolean;
  showIncidents: boolean;
  incidentAlerts: boolean;
  /** Bascule automatiquement sur un trajet plus rapide pendant la navigation. */
  autoReroute: boolean;
}

const DEFAULTS: Settings = {
  theme: 'night',
  voice: true,
  showFlow: true,
  showIncidents: true,
  incidentAlerts: true,
  autoReroute: true,
};

interface Ctx {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  palette: Palette;
  loaded: boolean;
}

const SettingsContext = createContext<Ctx | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [loaded, setLoaded] = useState(false);
  const [tick, setTick] = useState(0); // réévalue le thème auto chaque minute

  useEffect(() => {
    readJSON<Partial<Settings>>('settings', {}).then((s) => {
      setSettings({ ...DEFAULTS, ...s });
      setLoaded(true);
    });
    const id = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => speech.setEnabled(settings.voice), [settings.voice]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const palette = useMemo(() => resolvePalette(settings.theme), [settings.theme, tick]);

  const value = useMemo<Ctx>(
    () => ({
      settings,
      palette,
      loaded,
      update: (patch) =>
        setSettings((prev) => {
          const next = { ...prev, ...patch };
          void writeJSON('settings', next);
          return next;
        }),
    }),
    [settings, palette, loaded],
  );
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings hors SettingsProvider');
  return ctx;
}

export const usePalette = () => useSettings().palette;
