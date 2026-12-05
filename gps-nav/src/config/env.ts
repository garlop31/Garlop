/**
 * Lecture des variables d'environnement.
 * Expo remplace `process.env.EXPO_PUBLIC_*` au moment du build : l'accès doit
 * rester statique (pas de process.env[nom]). Aucune clé n'est écrite en dur ici.
 */
function parseCenter(raw: string | undefined): { lat: number; lng: number } {
  const fallback = { lat: 48.8566, lng: 2.3522 }; // Paris
  if (!raw) return fallback;
  const [lat, lng] = raw.split(',').map((v) => Number(v.trim()));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return fallback;
  return { lat, lng };
}

const quota = Number(process.env.EXPO_PUBLIC_HERE_MONTHLY_QUOTA);

export const ENV = {
  hereApiKey: (process.env.EXPO_PUBLIC_HERE_API_KEY ?? '').trim(),
  monthlyQuota: Number.isFinite(quota) && quota > 0 ? quota : 250_000,
  defaultCenter: parseCenter(process.env.EXPO_PUBLIC_DEFAULT_CENTER),
};

/** Affiche la clé de façon masquée (ex. « abcd…wxyz »). */
export function maskedKey(key = ENV.hereApiKey): string {
  if (!key) return '(aucune)';
  if (key.length <= 8) return '••••';
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
}
