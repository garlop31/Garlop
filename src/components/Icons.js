import { html } from '../lib/html.js';

/** Jeu d'icônes SVG (24×24) en ligne : aucune dépendance, fonctionne hors ligne. */
const STROKE = {
  search: () => html`<g><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></g>`,
  shuffle: () => html`<g><path d="M16 3h5v5" /><path d="M4 20 21 3" /><path d="M21 16v5h-5" /><path d="m15 15 6 6" /><path d="m4 4 5 5" /></g>`,
  repeat: () => html`<g><path d="m17 2 4 4-4 4" /><path d="M3 11v-1a4 4 0 0 1 4-4h14" /><path d="m7 22-4-4 4-4" /><path d="M21 13v1a4 4 0 0 1-4 4H3" /></g>`,
  'repeat-one': () => html`<g><path d="m17 2 4 4-4 4" /><path d="M3 11v-1a4 4 0 0 1 4-4h14" /><path d="m7 22-4-4 4-4" /><path d="M21 13v1a4 4 0 0 1-4 4H3" /><path d="M11 10h1v4" /></g>`,
  plus: () => html`<path d="M12 5v14M5 12h14" />`,
  'list-plus': () => html`<g><path d="M3 6h13M3 12h8M3 18h8" /><path d="M18 14v7M14.5 17.5h7" /></g>`,
  external: () => html`<g><path d="M14 4h6v6" /><path d="M20 4 10 14" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></g>`,
  'chevron-down': () => html`<path d="m6 9 6 6 6-6" />`,
  'chevron-left': () => html`<path d="m15 6-6 6 6 6" />`,
  playlist: () => html`<g><path d="M3 6h11M3 12h11M3 18h6" /><circle cx="17" cy="17" r="3" /><path d="M20 17V6l-3 1" /></g>`,
  sliders: () => html`<g><path d="M4 6h8M16 6h4M4 12h2M10 12h10M4 18h10M18 18h2" /><circle cx="14" cy="6" r="2" /><circle cx="8" cy="12" r="2" /><circle cx="16" cy="18" r="2" /></g>`,
  x: () => html`<path d="M6 6l12 12M18 6 6 18" />`,
  trash: () => html`<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />`,
  pencil: () => html`<path d="M4 20h4L19 9l-4-4L4 16z" />`,
  volume: () => html`<g><path d="M4 9v6h4l5 4V5L8 9z" /><path d="M16.5 9a4 4 0 0 1 0 6" /></g>`,
  music: () => html`<g><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></g>`,
  alert: () => html`<g><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16h.01" /></g>`,
  check: () => html`<path d="m5 12 5 5L20 7" />`,
  heart: () => html`<path d="M12 20s-7-4.4-9-9.2C1.8 7.6 4 4.5 7.2 4.5c2 0 3.4 1.1 4.8 2.9 1.4-1.8 2.8-2.9 4.8-2.9 3.2 0 5.4 3.1 4.2 6.3C19 15.6 12 20 12 20z" />`,
  'thumbs-down': () => html`<g><path d="M17 4h3v10h-3z" /><path d="M17 14l-4 7a2.5 2.5 0 0 1-2.4-3.1L11.3 15H5.6a2 2 0 0 1-2-2.4l1.4-7A2 2 0 0 1 7 4h10" /></g>`,
  radio: () => html`<g><circle cx="12" cy="12" r="2" /><path d="M8.5 15.5a5 5 0 0 1 0-7M15.5 8.5a5 5 0 0 1 0 7M5.6 18.4a9 9 0 0 1 0-12.8M18.4 5.6a9 9 0 0 1 0 12.8" /></g>`,
  sparkles: () => html`<g><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" /></g>`,
  clock: () => html`<g><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></g>`,
  refresh: () => html`<g><path d="M20 11a8 8 0 0 0-14.6-4.5L4 8" /><path d="M4 3v5h5" /><path d="M4 13a8 8 0 0 0 14.6 4.5L20 16" /><path d="M20 21v-5h-5" /></g>`,
  save: () => html`<g><path d="M5 4h11l3 3v13H5z" /><path d="M8 4v5h7V4M8 20v-6h8v6" /></g>`,
  wifi: () => html`<g><path d="M2 9a15 15 0 0 1 20 0M5 13a10 10 0 0 1 14 0M8.5 16.5a5 5 0 0 1 7 0" /><path d="M12 20h.01" /></g>`,
};

const FILLED = {
  play: () => html`<path d="M8 5v14l11-7z" />`,
  pause: () => html`<path d="M7 5h3.2v14H7zM13.8 5H17v14h-3.2z" />`,
  next: () => html`<g><path d="M6 5v14l9-7z" /><rect x="16.5" y="5" width="2.5" height="14" rx="1" /></g>`,
  prev: () => html`<g><path d="M18 5v14l-9-7z" /><rect x="5" y="5" width="2.5" height="14" rx="1" /></g>`,
  grip: () => html`<g><circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" /><circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" /><circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" /></g>`,
};

export function Icon({ name, size = 22, className = '' }) {
  const filled = name in FILLED;
  const draw = filled ? FILLED[name] : STROKE[name];
  if (!draw) return null;
  return html`<svg
    class="icon ${className}"
    width=${size}
    height=${size}
    viewBox="0 0 24 24"
    aria-hidden="true"
    focusable="false"
    fill=${filled ? 'currentColor' : 'none'}
    stroke=${filled ? 'none' : 'currentColor'}
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >${draw()}</svg>`;
}
