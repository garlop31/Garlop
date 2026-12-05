import { html } from '../lib/html.js';
import { Icon } from './Icons.js';

/** Champ de recherche + bouton réglages. La soumission lance la recherche immédiatement. */
export function SearchBar({ value, onChange, onSubmit, loading, onSettings }) {
  return html`
    <form class="searchbar" role="search" onSubmit=${(e) => { e.preventDefault(); onSubmit(); }}>
      <label class="searchbar__field">
        <${Icon} name="search" size=${20} />
        <input
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck="false"
          placeholder="Titre, artiste, album, paroles…"
          aria-label="Rechercher de la musique"
          value=${value}
          onChange=${(e) => onChange(e.target.value)}
        />
        ${loading
          ? html`<span class="spinner" role="status" aria-label="Recherche en cours"></span>`
          : value
            ? html`<button type="button" class="icon-btn icon-btn--sm" onClick=${() => onChange('')} aria-label="Effacer">
                <${Icon} name="x" size=${16} />
              </button>`
            : null}
      </label>
      <button type="button" class="icon-btn" onClick=${onSettings} aria-label="Réglages">
        <${Icon} name="sliders" />
      </button>
    </form>
  `;
}
