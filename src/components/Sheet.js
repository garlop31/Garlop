import { useEffect } from 'react';
import { html } from '../lib/html.js';
import { Icon } from './Icons.js';

/** Feuille modale (bottom sheet sur mobile, boîte centrée sur grand écran). Échap pour fermer. */
export function Sheet({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return html`
    <div class="sheet-backdrop" onClick=${onClose}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label=${title} onClick=${(e) => e.stopPropagation()}>
        <header class="sheet__head">
          <h2>${title}</h2>
          <button class="icon-btn" onClick=${onClose} aria-label="Fermer"><${Icon} name="x" /></button>
        </header>
        <div class="sheet__body">${children}</div>
      </div>
    </div>
  `;
}
