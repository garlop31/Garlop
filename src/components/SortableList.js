import { useEffect, useRef, useState } from 'react';
import { html } from '../lib/html.js';

/**
 * Liste réordonnable par glisser-déposer, au doigt comme à la souris (Pointer Events,
 * contrairement au drag & drop HTML5 qui ne fonctionne pas au tactile).
 * - On saisit la poignée (handleProps), le reste de la ligne reste cliquable / scrollable.
 * - Clavier : flèches haut / bas sur la poignée.
 * - Défilement automatique près des bords de l'écran.
 *
 * renderItem(item, index, { handleProps, dragging }) → élément
 */
export function SortableList({ items, getKey, onReorder, renderItem }) {
  const [drag, setDrag] = useState(null); // { from, over, dy, h }
  const nodes = useRef([]);
  const cleanup = useRef(null);

  useEffect(() => () => cleanup.current?.(), []);

  const start = (index) => (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    const el = nodes.current[index];
    if (!el) return;
    const handle = e.currentTarget;
    try { handle.setPointerCapture(e.pointerId); } catch { /* ignore */ }

    const h = el.getBoundingClientRect().height;
    const startY = e.clientY;
    const startScroll = window.scrollY;
    let pointerY = startY;
    let raf = 0;
    let over = index;

    const update = () => {
      // Défilement automatique près des bords
      if (pointerY < 120) window.scrollBy(0, -12);
      else if (pointerY > window.innerHeight - 220) window.scrollBy(0, 12);
      const dy = pointerY - startY + (window.scrollY - startScroll);
      over = Math.max(0, Math.min(items.length - 1, Math.round(index + dy / h)));
      setDrag({ from: index, over, dy, h });
      raf = requestAnimationFrame(update);
    };

    const move = (ev) => { pointerY = ev.clientY; };
    const end = () => {
      cancelAnimationFrame(raf);
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      cleanup.current = null;
      setDrag(null);
      if (over !== index) onReorder(index, over);
    };

    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    cleanup.current = () => {
      cancelAnimationFrame(raf);
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
    };
    update();
  };

  const onKeyDown = (index) => (e) => {
    if (e.key === 'ArrowUp' && index > 0) {
      e.preventDefault();
      onReorder(index, index - 1);
    } else if (e.key === 'ArrowDown' && index < items.length - 1) {
      e.preventDefault();
      onReorder(index, index + 1);
    }
  };

  /** Décalage visuel de chaque ligne pendant le glissement. */
  const offsetOf = (i) => {
    if (!drag) return 0;
    if (i === drag.from) return drag.dy;
    if (drag.from < drag.over && i > drag.from && i <= drag.over) return -drag.h;
    if (drag.from > drag.over && i < drag.from && i >= drag.over) return drag.h;
    return 0;
  };

  return html`
    <ul class="sortable">
      ${items.map((item, i) => {
        const dragging = drag?.from === i;
        return html`
          <li
            key=${getKey(item, i)}
            ref=${(el) => { nodes.current[i] = el; }}
            class="sortable__item ${dragging ? 'is-dragging' : ''}"
            style=${{
              transform: `translateY(${offsetOf(i)}px)`,
              transition: dragging || !drag ? 'none' : 'transform .15s ease',
            }}
          >
            ${renderItem(item, i, {
              dragging,
              handleProps: {
                onPointerDown: start(i),
                onKeyDown: onKeyDown(i),
                'aria-label': 'Réorganiser : glisser, ou flèches haut et bas',
                title: 'Glisser pour réorganiser',
              },
            })}
          </li>
        `;
      })}
    </ul>
  `;
}
