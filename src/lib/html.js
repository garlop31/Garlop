import { createElement } from 'react';
import htm from 'htm';

/**
 * Gabarits de type JSX sans compilation : html`<div class="x">${...}</div>`.
 * Petit adaptateur : on accepte `class` (comme en HTML) et on le convertit en `className`.
 */
function h(type, props, ...children) {
  if (props && Object.prototype.hasOwnProperty.call(props, 'class')) {
    const { class: cls, ...rest } = props;
    props = { ...rest, className: cls };
  }
  return createElement(type, props, ...children);
}

export const html = htm.bind(h);
