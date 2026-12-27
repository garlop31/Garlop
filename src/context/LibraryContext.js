import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { html } from '../lib/html.js';
import { addFile, forgetCover, listFiles, removeFile } from '../lib/files.js';
import { requestPersistence } from '../lib/storage.js';
import { useToast } from './ToastContext.js';

/** « Mes fichiers » : musique de l'utilisateur, enregistrée sur l'appareil et lisible hors ligne. */
const Ctx = createContext(null);
const s = (n) => (n > 1 ? 's' : '');

export function LibraryProvider({ children }) {
  const toast = useToast();
  const [files, setFiles] = useState([]);
  const [importing, setImporting] = useState(null); // { done, total }

  const refresh = useCallback(() => listFiles().then(setFiles).catch(() => {}), []);
  useEffect(() => { refresh(); }, [refresh]);

  const importFiles = useCallback(async (list) => {
    const all = [...list];
    if (!all.length) return;
    setImporting({ done: 0, total: all.length });
    const bad = { protected: 0, unreadable: 0 };
    let ok = 0;
    let stop = '';
    for (let i = 0; i < all.length; i++) {
      try {
        const m = await addFile(all[i]); // un par un : plusieurs gros fichiers satureraient la mémoire
        forgetCover(m.id);
        ok += 1;
      } catch (e) {
        if (e?.code === 'protected' || e?.code === 'unreadable') bad[e.code] += 1;
        else { stop = e?.code === 'full' ? 'Plus assez de place sur l’appareil.' : 'Enregistrement impossible dans ce navigateur.'; break; }
      }
      setImporting({ done: i + 1, total: all.length });
    }
    await refresh();
    setImporting(null);
    requestPersistence();
    const msg = [`${ok} fichier${s(ok)} importé${s(ok)}`];
    if (bad.protected) msg.push(`${bad.protected} protégé${s(bad.protected)} par Apple (.m4p), illisible${s(bad.protected)} ici`);
    if (bad.unreadable) msg.push(`${bad.unreadable} illisible${s(bad.unreadable)}`);
    if (stop) msg.push(stop);
    toast(msg.join(' · '), { duration: bad.protected || bad.unreadable || stop ? 8000 : 3400 });
  }, [refresh, toast]);

  const deleteFile = useCallback(async (id) => {
    await removeFile(id).catch(() => {});
    refresh();
  }, [refresh]);

  const value = useMemo(() => ({ files, importing, importFiles, deleteFile }), [files, importing, importFiles, deleteFile]);
  return html`<${Ctx.Provider} value=${value}>${children}<//>`;
}

export const useLibrary = () => useContext(Ctx);
