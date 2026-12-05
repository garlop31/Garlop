/**
 * Service de stockage local (AsyncStorage) : JSON typé + écriture différée.
 * Toutes les clés de l'app sont préfixées par « gps. ».
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFIX = 'gps.';

export async function readJSON<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export async function writeJSON(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch (e) {
    console.warn('[storage] écriture impossible', key, e);
  }
}

export async function removeKey(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(PREFIX + key);
  } catch {
    /* ignoré */
  }
}

export async function removeByPrefix(prefix: string): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const targets = keys.filter((k) => k.startsWith(PREFIX + prefix));
    if (targets.length) await AsyncStorage.multiRemove(targets);
  } catch {
    /* ignoré */
  }
}

/** Écrit au plus une fois toutes les `delayMs` (regroupe les écritures fréquentes). */
export function debouncedWriter(key: string, delayMs = 1500) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: unknown;
  return (value: unknown) => {
    pending = value;
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      void writeJSON(key, pending);
    }, delayMs);
  };
}
