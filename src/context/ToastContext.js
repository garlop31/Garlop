import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { html } from '../lib/html.js';

/**
 * Notifications brèves en bas d'écran.
 * const toast = useToast();  toast('Ajouté', { actionLabel: 'Annuler', onAction: fn })
 */
const Ctx = createContext(() => {});

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const timer = useRef(0);

  const show = useCallback((message, opts = {}) => {
    clearTimeout(timer.current);
    setToast({ id: Date.now(), message, ...opts });
    timer.current = setTimeout(() => setToast(null), opts.duration || 3400);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return html`
    <${Ctx.Provider} value=${show}>
      ${children}
      ${toast
        ? html`<div class="toast" role="status" aria-live="polite" key=${toast.id}>
            <span>${toast.message}</span>
            ${toast.actionLabel
              ? html`<button class="toast__action" onClick=${() => { toast.onAction?.(); setToast(null); }}>
                  ${toast.actionLabel}
                </button>`
              : null}
          </div>`
        : null}
    <//>
  `;
}

export const useToast = () => useContext(Ctx);
