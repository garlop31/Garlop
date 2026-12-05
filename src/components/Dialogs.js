import { useEffect, useRef, useState } from 'react';
import { html } from '../lib/html.js';
import { Sheet } from './Sheet.js';

/** Saisie d'un nom (création / renommage de playlist). */
export function PromptSheet({ title, initial = '', placeholder, confirmLabel = 'Valider', onSubmit, onClose }) {
  const [value, setValue] = useState(initial);
  const input = useRef(null);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const submit = (e) => {
    e.preventDefault();
    if (!value.trim()) return;
    onSubmit(value.trim());
    onClose();
  };

  return html`
    <${Sheet} title=${title} onClose=${onClose}>
      <form class="inline-form" onSubmit=${submit}>
        <input
          ref=${input}
          class="field"
          value=${value}
          maxLength="60"
          placeholder=${placeholder}
          aria-label=${title}
          onChange=${(e) => setValue(e.target.value)}
        />
        <button class="btn" type="submit" disabled=${!value.trim()}>${confirmLabel}</button>
      </form>
    <//>
  `;
}

/** Confirmation d'une action destructive. */
export function ConfirmSheet({ title, message, confirmLabel = 'Supprimer', onConfirm, onClose }) {
  return html`
    <${Sheet} title=${title} onClose=${onClose}>
      <p class="muted">${message}</p>
      <div class="row-end">
        <button class="btn btn--ghost" onClick=${onClose}>Annuler</button>
        <button class="btn btn--danger" onClick=${() => { onConfirm(); onClose(); }}>${confirmLabel}</button>
      </div>
    <//>
  `;
}
