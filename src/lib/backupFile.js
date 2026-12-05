/** Partage/téléchargement et lecture d'un fichier de sauvegarde (navigateur). */

/**
 * Sur iPhone, la feuille de partage permet « Enregistrer dans Fichiers » (iCloud Drive).
 * Sinon on déclenche un téléchargement classique.
 * Renvoie 'shared' | 'downloaded' | 'cancelled'.
 */
export async function shareOrDownload(text, filename) {
  const blob = new Blob([text], { type: 'application/json' });
  try {
    const file = new File([blob], filename, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    }
  } catch (e) {
    if (e?.name === 'AbortError') return 'cancelled';
    // Partage refusé : on tente le téléchargement
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}

export async function copyText(text) {
  await navigator.clipboard.writeText(text);
}

export const todayStamp = () => new Date().toISOString().slice(0, 10);
