/**
 * Cache clé → valeur avec durée de vie, limite d'entrées (LRU simple),
 * persistance facultative dans AsyncStorage et déduplication des requêtes
 * simultanées. Chaque réponse servie depuis le cache économise une transaction HERE.
 */
import { debouncedWriter, readJSON, removeKey } from '../storage/storage';
import { quota } from '../storage/quotaService';

interface Entry<V> {
  v: V;
  exp: number;
}

export interface CacheOptions {
  namespace: string;
  ttlMs: number;
  maxEntries?: number;
  persist?: boolean;
}

const allCaches: TtlCache<unknown>[] = [];

export class TtlCache<V> {
  private map = new Map<string, Entry<V>>();
  private inflight = new Map<string, Promise<V>>();
  private ready: Promise<void>;
  private write?: (v: unknown) => void;

  constructor(private opts: CacheOptions) {
    allCaches.push(this as TtlCache<unknown>);
    if (opts.persist) {
      this.write = debouncedWriter(`cache.${opts.namespace}`, 2000);
      this.ready = readJSON<[string, Entry<V>][]>(`cache.${opts.namespace}`, []).then((rows) => {
        const now = Date.now();
        for (const [k, e] of rows) if (e.exp > now && !this.map.has(k)) this.map.set(k, e);
      });
    } else {
      this.ready = Promise.resolve();
    }
  }

  get(key: string): V | undefined {
    const e = this.map.get(key);
    if (!e) return undefined;
    if (e.exp < Date.now()) {
      this.map.delete(key);
      return undefined;
    }
    // LRU : remet l'entrée en fin de Map
    this.map.delete(key);
    this.map.set(key, e);
    return e.v;
  }

  set(key: string, v: V, ttlMs = this.opts.ttlMs) {
    this.map.set(key, { v, exp: Date.now() + ttlMs });
    const max = this.opts.maxEntries ?? 200;
    while (this.map.size > max) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
    this.write?.([...this.map.entries()]);
  }

  /** Renvoie la valeur en cache, ou appelle `fetcher` (une seule fois par clé en parallèle). */
  async getOrFetch(key: string, fetcher: () => Promise<V>, ttlMs?: number): Promise<V> {
    await this.ready;
    const hit = this.get(key);
    if (hit !== undefined) {
      quota.recordCacheHit();
      return hit;
    }
    const running = this.inflight.get(key);
    if (running) return running;
    const p = fetcher()
      .then((v) => {
        this.set(key, v, ttlMs);
        return v;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }

  async clear() {
    this.map.clear();
    if (this.opts.persist) await removeKey(`cache.${this.opts.namespace}`);
  }
}

export async function clearAllCaches() {
  await Promise.all(allCaches.map((c) => c.clear()));
}
