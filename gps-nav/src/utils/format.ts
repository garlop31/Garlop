/** Formats d'affichage et de synthèse vocale (français). */
const nf1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

export function formatDistance(m: number): string {
  if (!Number.isFinite(m)) return '–';
  if (m < 50) return `${Math.max(0, Math.round(m / 5) * 5)} m`;
  if (m < 1000) return `${Math.round(m / 10) * 10} m`;
  if (m < 10_000) return `${nf1.format(m / 1000)} km`;
  return `${Math.round(m / 1000)} km`;
}

export function formatDuration(s: number): string {
  if (!Number.isFinite(s)) return '–';
  const totalMin = Math.max(0, Math.round(s / 60));
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h} h ${String(m).padStart(2, '0')}`;
}

export function formatClock(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatDelay(s: number): string | null {
  const min = Math.round(s / 60);
  if (min < 1) return null;
  return `+${formatDuration(s)}`;
}

/** Distance lue par la synthèse vocale. */
export function spokenDistance(m: number): string {
  if (m < 1000) {
    const r = m < 100 ? Math.round(m / 10) * 10 : Math.round(m / 50) * 50;
    return `${r} mètres`;
  }
  const km = Math.round(m / 100) / 10;
  const txt = nf1.format(km);
  return km >= 2 ? `${txt} kilomètres` : `${txt} kilomètre`;
}

export function spokenDuration(s: number): string {
  const min = Math.max(1, Math.round(s / 60));
  if (min < 60) return `${min} minute${min > 1 ? 's' : ''}`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h} heure${h > 1 ? 's' : ''}${m ? ` ${m}` : ''}`;
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('fr-FR').format(Math.round(n));
}
