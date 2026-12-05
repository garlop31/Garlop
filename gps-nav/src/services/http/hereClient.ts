/**
 * Client HTTP commun à toutes les API HERE :
 * - ajoute la clé (saisie dans l'app ou lue depuis .env, jamais en dur) ;
 * - délai maximal, annulation ;
 * - traduit les erreurs en messages clairs en français ;
 * - compte les transactions pour l'estimation du quota.
 */
import { getApiKey } from '../../config/apiKey';
import { quota, type HereService } from '../storage/quotaService';

export type HereErrorKind =
  | 'missing_key'
  | 'invalid_key'
  | 'quota'
  | 'unavailable'
  | 'network'
  | 'timeout'
  | 'bad_request'
  | 'aborted';

const MESSAGES: Record<HereErrorKind, string> = {
  missing_key: 'Clé API HERE absente. Saisis-la dans l’écran de configuration.',
  invalid_key: 'Clé API HERE refusée (invalide, révoquée ou service non activé).',
  quota: 'Quota HERE dépassé ou trop de requêtes. Réessaie plus tard.',
  unavailable: 'Le service HERE est momentanément indisponible.',
  network: 'Pas de connexion réseau.',
  timeout: 'Le serveur HERE met trop de temps à répondre.',
  bad_request: 'Requête refusée par HERE.',
  aborted: 'Requête annulée.',
};

export class HereError extends Error {
  constructor(
    public kind: HereErrorKind,
    public status?: number,
    detail?: string,
  ) {
    super(detail ? `${MESSAGES[kind]} (${detail})` : MESSAGES[kind]);
    this.name = 'HereError';
  }
  get userMessage() {
    return MESSAGES[this.kind];
  }
}

export function isAbort(e: unknown) {
  return e instanceof HereError && e.kind === 'aborted';
}

/** Message affichable pour n'importe quelle erreur. */
export function errorMessage(e: unknown): string {
  if (e instanceof HereError) return e.userMessage;
  if (e instanceof Error) return e.message;
  return 'Erreur inattendue.';
}

type Params = Record<string, string | number | boolean | undefined | null>;

function buildQuery(params: Params): string {
  return Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    // HERE accepte les crochets non encodés (ex. avoid[features]) : on encode uniquement la valeur
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&');
}

export interface HereFetchOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
  apiKey?: string;
}

export async function hereGet<T>(
  service: HereService,
  baseUrl: string,
  params: Params,
  { timeoutMs = 12_000, signal, apiKey = getApiKey() }: HereFetchOptions = {},
): Promise<T> {
  if (!apiKey) throw new HereError('missing_key');
  if (signal?.aborted) throw new HereError('aborted');

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort);

  const url = `${baseUrl}?${buildQuery({ ...params, apiKey })}`;
  let res: Response;
  try {
    res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
  } catch {
    if (signal?.aborted) throw new HereError('aborted');
    throw new HereError(timedOut ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }

  // La requête est arrivée chez HERE : elle compte comme une transaction.
  quota.record(service);

  if (res.ok) {
    try {
      return (await res.json()) as T;
    } catch {
      throw new HereError('unavailable', res.status, 'réponse illisible');
    }
  }

  let detail: string | undefined;
  try {
    const body = (await res.json()) as { title?: string; error_description?: string; cause?: string };
    detail = body.title ?? body.error_description ?? body.cause;
  } catch {
    /* corps non JSON */
  }
  if (res.status === 401 || res.status === 403) throw new HereError('invalid_key', res.status, detail);
  if (res.status === 429) throw new HereError('quota', res.status, detail);
  if (res.status >= 500) throw new HereError('unavailable', res.status, detail);
  throw new HereError('bad_request', res.status, detail);
}
