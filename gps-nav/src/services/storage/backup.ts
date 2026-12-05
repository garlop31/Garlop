/**
 * Sauvegarde / restauration des données (favoris, historique, réglages,
 * clé API facultative) dans un fichier JSON. C'est la seule protection si le
 * navigateur ou le téléphone efface les données de l'app.
 */
import type { Favorite, HistoryEntry } from '../../providers/FavoritesProvider';
import type { Settings } from '../../providers/SettingsProvider';
import { readJSON, writeJSON } from './storage';

const APP = 'garlop-gps';
const VERSION = 1;

export interface BackupData {
  favorites: Favorite[];
  history: HistoryEntry[];
  settings: Partial<Settings>;
  apiKey?: string;
  exportedAt?: string;
}

export async function buildBackup(includeKey: boolean): Promise<string> {
  const data: BackupData = {
    favorites: await readJSON<Favorite[]>('favorites', []),
    history: await readJSON<HistoryEntry[]>('history', []),
    settings: await readJSON<Partial<Settings>>('settings', {}),
  };
  if (includeKey) {
    const key = await readJSON<string>('apikey', '');
    if (key) data.apiKey = key;
  }
  return JSON.stringify({ app: APP, version: VERSION, exportedAt: new Date().toISOString(), data }, null, 1);
}

const isPlace = (p: unknown): boolean => {
  const o = p as { id?: unknown; lat?: unknown; lng?: unknown } | null;
  return !!o && typeof o.id === 'string' && typeof o.lat === 'number' && typeof o.lng === 'number';
};

/** Valide le texte d'une sauvegarde ; lève une erreur lisible sinon. */
export function parseBackup(text: string): BackupData {
  let obj: { app?: string; exportedAt?: string; data?: Partial<BackupData> };
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error('Ce texte n’est pas une sauvegarde valide.');
  }
  if (obj?.app !== APP || !obj.data) throw new Error('Ce fichier n’est pas une sauvegarde Garlop GPS.');
  const favorites = (Array.isArray(obj.data.favorites) ? obj.data.favorites : []).filter(
    (f) => f && typeof f.id === 'string' && typeof f.name === 'string' && isPlace(f.place),
  );
  const history = (Array.isArray(obj.data.history) ? obj.data.history : []).filter((h) => h && isPlace(h.place));
  return {
    favorites,
    history,
    settings: obj.data.settings && typeof obj.data.settings === 'object' ? obj.data.settings : {},
    apiKey: typeof obj.data.apiKey === 'string' ? obj.data.apiKey : undefined,
    exportedAt: obj.exportedAt,
  };
}

export const backupFileName = () => `garlop-gps-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;

export async function getLastExport(): Promise<number> {
  return (await readJSON<{ lastExport?: number }>('backupMeta', {})).lastExport ?? 0;
}
export async function markExported(): Promise<void> {
  await writeJSON('backupMeta', { lastExport: Date.now() });
}
