/** État de la protection des données, affiché dans les réglages. */
export interface StorageStatus {
  /** Le navigateur a accepté de ne pas effacer les données (web). */
  persisted: boolean | null;
  /** Copie de secours IndexedDB opérationnelle (web). */
  backupCopyOk: boolean | null;
  lastSave: number;
  lastError: string | null;
}

let status: StorageStatus = { persisted: null, backupCopyOk: null, lastSave: 0, lastError: null };
const listeners = new Set<(s: StorageStatus) => void>();

export function getStorageStatus(): StorageStatus {
  return status;
}

export function patchStorageStatus(patch: Partial<StorageStatus>) {
  status = { ...status, ...patch };
  listeners.forEach((l) => l(status));
}

export function onStorageStatus(l: (s: StorageStatus) => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Clés importantes : doublées sur le web et incluses dans l'export. */
export const DURABLE_KEYS = ['favorites', 'history', 'settings', 'apikey', 'backupMeta', 'protectHintShown'];
export const isDurable = (key: string) => DURABLE_KEYS.includes(key) || key.startsWith('quota.');
