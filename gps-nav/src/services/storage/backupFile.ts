/** Fichier de sauvegarde — version NATIVE : feuille de partage du système (texte). */
import { Share } from 'react-native';

export type ExportResult = 'shared' | 'downloaded' | 'cancelled';

export async function exportFile(text: string, filename: string): Promise<ExportResult> {
  const res = await Share.share({ title: filename, message: text });
  return res.action === Share.dismissedAction ? 'cancelled' : 'shared';
}

/** Choix d'un fichier : non disponible sans module natif supplémentaire → collage. */
export const canPickFile = false;
export async function pickFile(): Promise<string | null> {
  return null;
}
