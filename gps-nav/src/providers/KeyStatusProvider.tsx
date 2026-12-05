/**
 * Vérification de la clé HERE au démarrage (résultat mémorisé 24 h pour
 * ne pas consommer de quota à chaque ouverture).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { CACHE_TTL } from '../config/constants';
import { ENV } from '../config/env';
import { HereError } from '../services/http/hereClient';
import { verifyApiKey } from '../services/here/searchService';
import { readJSON, writeJSON } from '../services/storage/storage';

export type KeyState =
  | { state: 'checking' }
  | { state: 'missing' }
  | { state: 'invalid'; message: string }
  /** Vérification impossible (réseau, quota, panne) : on laisse continuer. */
  | { state: 'unverified'; message: string }
  | { state: 'ok'; checkedAt: number };

interface Ctx {
  status: KeyState;
  recheck: () => Promise<void>;
  /** L'utilisateur choisit de continuer malgré une vérification impossible. */
  proceed: () => void;
  proceeded: boolean;
}
const KeyContext = createContext<Ctx | null>(null);

// Empreinte non réversible de la clé : la clé elle-même n'est jamais stockée
const fingerprint = (k: string) => `${k.length}:${k.slice(0, 2)}${k.slice(-3)}`;

export function KeyStatusProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<KeyState>({ state: 'checking' });
  const [proceeded, setProceeded] = useState(false);

  const check = useCallback(async (force: boolean) => {
    const key = ENV.hereApiKey;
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
    void check(false);
  }, [check]);

  const value = useMemo<Ctx>(
    () => ({ status, recheck: () => check(true), proceed: () => setProceeded(true), proceeded }),
    [status, check, proceeded],
  );
  return <KeyContext.Provider value={value}>{children}</KeyContext.Provider>;
}

export function useKeyStatus() {
  const ctx = useContext(KeyContext);
  if (!ctx) throw new Error('useKeyStatus hors KeyStatusProvider');
  return ctx;
}
