import { html } from '../../../deps/htm-preact.js';

/**
 * A fieldset of checkboxes whose checked values are tracked as a single
 * comma-separated string (matching the API's multi-value filter param
 * shape). An empty selection clears the filter.
 */
function CheckboxFilterGroup({
  id, legend, options, value, onChange, renderNested, hidden = false, requiredSelection = false,
}) {
  const checked = new Set((value ?? '').split(',').map((v) => v.trim()).filter(Boolean));

  const toggle = (optionValue, event) => {
    const next = new Set(checked);
    if (requiredSelection && next.has(optionValue) && next.size === 1) {
      event.preventDefault();
      return;
    }
    if (next.has(optionValue)) next.delete(optionValue);
    else next.add(optionValue);

    onChange(options.map((o) => o.value).filter((v) => next.has(v)).join(', '));
  };

  return html`
    <fieldset id=${id} class="mmm2-checkbox-group" hidden=${hidden} disabled=${hidden}>
      <legend>${legend}</legend>
      ${options.map((option) => {
    const optionId = `${id}-${option.value.replace(/\s+/g, '-')}`;
    return html`
        <div class="mmm2-checkbox-entry" key=${option.value}>
        <div class="mmm2-checkbox-option">
          <input
            type="checkbox"
            id=${optionId}
            checked=${checked.has(option.value)}
            onClick=${(event) => toggle(option.value, event)}
          />
          <label for=${optionId}>${option.label}</label>
        </div>
        ${renderNested?.(option.value)}
        </div>
      `;
  })}
    </fieldset>
  `;
}

export default CheckboxFilterGroup;
