/**
 * Fichier de sauvegarde — version WEB.
 * iPhone : feuille de partage → « Enregistrer dans Fichiers » (iCloud Drive).
 * Ailleurs : téléchargement classique.
 */
export type ExportResult = 'shared' | 'downloaded' | 'cancelled';

export async function exportFile(text: string, filename: string): Promise<ExportResult> {
  const blob = new Blob([text], { type: 'application/json' });
  try {
    const file = new File([blob], filename, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    }
  } catch (e) {
    if ((e as { name?: string })?.name === 'AbortError') return 'cancelled';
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

export const canPickFile = true;

/** Ouvre le sélecteur de fichiers (doit être appelé directement depuis un toucher). */
export function pickFile(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.style.display = 'none';
    input.onchange = async () => {
      const file = input.files?.[0];
      input.remove();
      resolve(file ? await file.text() : null);
    };
    // Annulation : certains navigateurs émettent « cancel »
    input.addEventListener('cancel', () => {
      input.remove();
      resolve(null);
    });
    document.body.appendChild(input);
    input.click();
  });
}
