/**
 * Clé HERE : chargement (appareil ou .env), vérification au démarrage
 * (résultat mémorisé 24 h pour ne pas consommer de quota à chaque ouverture),
 * saisie et suppression depuis l'app.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getApiKey, keySource, setDeviceKey } from '../config/apiKey';
import { CACHE_TTL } from '../config/constants';
import { HereError } from '../services/http/hereClient';
import { verifyApiKey } from '../services/here/searchService';
import { readJSON, removeKey, writeJSON } from '../services/storage/storage';

export type KeyState =
  | { state: 'checking' }
  | { state: 'missing' }
  | { state: 'invalid'; message: string }
  /** Vérification impossible (réseau, quota, panne) : on laisse continuer. */
  | { state: 'unverified'; message: string }
  | { state: 'ok'; checkedAt: number };

interface Ctx {
  status: KeyState;
  source: 'device' | 'env' | 'none';
  recheck: () => Promise<void>;
  /** Vérifie puis enregistre une clé saisie. Renvoie un message d'erreur ou null. */
  saveKey: (key: string) => Promise<string | null>;
  forgetKey: () => Promise<void>;
  /** L'utilisateur choisit de continuer malgré une vérification impossible. */
  proceed: () => void;
  proceeded: boolean;
}
const KeyContext = createContext<Ctx | null>(null);

// Empreinte courte de la clé (pour savoir si la vérification mémorisée la concerne)
const fingerprint = (k: string) => `${k.length}:${k.slice(0, 2)}${k.slice(-3)}`;

export function KeyStatusProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<KeyState>({ state: 'checking' });
  const [source, setSource] = useState(keySource());
  const [proceeded, setProceeded] = useState(false);

  const check = useCallback(async (force: boolean) => {
    const key = getApiKey();
    setSource(keySource());
    if (!key) {
      setStatus({ state: 'missing' });
      return;
    }
    setStatus({ state: 'checking' });
    if (!force) {
      const saved = await readJSON<{ fp: string; at: number } | null>('keycheck', null);
      if (saved && saved.fp === fingerprint(key) && Date.now() - saved.at < CACHE_TTL.keyCheck) {
        setStatus({ state: 'ok', checkedAt: saved.at });
        return;
      }
    }
    try {
      await verifyApiKey(key);
      const at = Date.now();
      await writeJSON('keycheck', { fp: fingerprint(key), at });
      setStatus({ state: 'ok', checkedAt: at });
    } catch (e) {
      if (e instanceof HereError && (e.kind === 'invalid_key' || e.kind === 'missing_key')) {
        setStatus({ state: 'invalid', message: e.message });
      } else {
        setStatus({ state: 'unverified', message: e instanceof Error ? e.message : String(e) });
      }
    }
  }, []);

  useEffect(() => {
    (async () => {
      const stored = await readJSON<string>('apikey', '');
      if (stored) setDeviceKey(stored);
      await check(false);
    })();
  }, [check]);

  const saveKey = useCallback(
    async (raw: string) => {
      const key = raw.trim();
      if (!/^[\w-]{20,}$/.test(key)) return 'Format inattendu : une clé HERE contient au moins 20 lettres, chiffres, - ou _.';
      try {
        await verifyApiKey(key);
      } catch (e) {
        if (e instanceof HereError && e.kind === 'invalid_key') return e.message;
        if (!(e instanceof HereError)) return String(e);
        // Réseau ou quota : on enregistre quand même, la vérification sera refaite
      }
      setDeviceKey(key);
      await writeJSON('apikey', key);
      await check(true);
      return null;
    },
    [check],
  );

  const forgetKey = useCallback(async () => {
    setDeviceKey('');
    await removeKey('apikey');
    await removeKey('keycheck');
    await check(true);
  }, [check]);

  const value = useMemo<Ctx>(
    () => ({ status, source, recheck: () => check(true), saveKey, forgetKey, proceed: () => setProceeded(true), proceeded }),
    [status, source, check, saveKey, forgetKey, proceeded],
  );
  return <KeyContext.Provider value={value}>{children}</KeyContext.Provider>;
}

export function useKeyStatus() {
  const ctx = useContext(KeyContext);
  if (!ctx) throw new Error('useKeyStatus hors KeyStatusProvider');
  return ctx;
}
