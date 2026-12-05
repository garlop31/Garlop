/**
 * Clé API HERE utilisée par l'app :
 *  1. clé saisie dans l'app (stockée sur l'appareil) — indispensable pour la
 *     version web publiée, dont le code est public ;
 *  2. sinon EXPO_PUBLIC_HERE_API_KEY du fichier .env (développement, app native).
 * La clé n'est jamais écrite dans le code source.
 */
import { ENV } from './env';

let deviceKey = '';

export function getApiKey(): string {
  return deviceKey || ENV.hereApiKey;
}

export function setDeviceKey(key: string) {
  deviceKey = key.trim();
}

export function keySource(): 'device' | 'env' | 'none' {
  if (deviceKey) return 'device';
  return ENV.hereApiKey ? 'env' : 'none';
}

/** Affiche la clé de façon masquée (ex. « abcd…wxyz »). */
export function maskedKey(key = getApiKey()): string {
  if (!key) return '(aucune)';
  if (key.length <= 8) return '••••';
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
}
