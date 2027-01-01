import { connect } from './app.ts';
import markup from './converter.html';
import css from './converter.css';

export function mount(container: HTMLElement) {
  const root = container.shadowRoot ?? container.attachShadow({ mode: 'open' });
  // Only static, build-time assets enter the template. Document text is always
  // read and written through the editors' value properties.
  root.innerHTML = '<style>' + css + '</style>' + markup;
  const disconnect = connect(root);
  return () => {
    disconnect();
    root.replaceChildren(document.createElement('slot'));
  };
}

// Module Federation's ESM container interface. This module has no shared
// framework dependencies, so the host's share scope needs no registration.
export function init(_shareScope?: unknown) {}

export async function get(name: string) {
  if (name !== './Converter') throw new Error('Unknown converter module ' + name);
  return () => ({ mount });
}
