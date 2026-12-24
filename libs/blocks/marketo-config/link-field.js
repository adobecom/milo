import { html, useState } from '../../deps/htm-preact.js';
import { getConfig, loadStyle } from '../../utils/utils.js';
import { Input } from '../../ui/controls/formControls.js';

export default function LinkField({
  name, label, tooltip, url = '', text = '', defaultText = 'Open link', onChange,
}) {
  const { miloLibs, codeRoot } = getConfig();
  const [draft, setDraft] = useState({ url, text });

  loadStyle(`${miloLibs || codeRoot}/blocks/marketo-config/link-field.css`);

  const onToggle = (e) => {
    if (e.currentTarget.open) setDraft({ url, text });
  };

  const close = (e) => {
    e.target.closest('details').open = false;
  };

  const apply = (e) => {
    onChange({ url: draft.url.trim(), text: draft.text.trim() });
    close(e);
  };

  return html`
    <div class="link-field">
      <span class="link-field-label">${label}</span>
      ${tooltip && html`<i class="tooltip"></i>`}
      <details class="link-field-details" onToggle=${onToggle}>
        <summary class="link-field-display ${url ? '' : 'empty'}">
          <span class="link-field-text">${url ? (text || defaultText) : 'Add link'}</span>
          <span class="link-field-edit">Edit link</span>
        </summary>
        <div class="link-field-editor" role="group" aria-label="Edit link">
          <${Input} label="URL" name=${`${name}-url`} type="text" value=${draft.url}
            onChange=${(v) => setDraft({ ...draft, url: v })} />
          <${Input} label="Display text" name=${`${name}-text`} type="text" value=${draft.text}
            placeholder=${defaultText} onChange=${(v) => setDraft({ ...draft, text: v })} />
          <div class="link-field-actions">
            <button type="button" class="cancel" onClick=${close}>Cancel</button>
            <button type="button" class="ok" onClick=${apply}>OK</button>
          </div>
        </div>
      </details>
      ${tooltip && html`<span class="tooltip-text">${tooltip}</span>`}
    </div>
  `;
}
