import { html } from '../lib/html.js';
import { Icon } from './Icons.js';

const TABS = [
  { id: 'search', label: 'Recherche', icon: 'search' },
  { id: 'discover', label: 'Découvrir', icon: 'sparkles' },
  { id: 'playlists', label: 'Playlists', icon: 'playlist' },
];

/** Onglets fixes en bas de l'écran : Recherche / Découvrir / Playlists. */
export function TabBar({ active, onChange }) {
  return html`
    <nav class="tabbar" aria-label="Navigation principale">
      ${TABS.map((t) => html`
        <button
          key=${t.id}
          class="tabbar__tab ${active === t.id ? 'is-active' : ''}"
          aria-current=${active === t.id ? 'page' : undefined}
          onClick=${() => onChange(t.id)}
        >
          <${Icon} name=${t.icon} />
          <span>${t.label}</span>
        </button>
      `)}
    </nav>
  `;
}
