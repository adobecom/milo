import { createTag, getConfig } from '../../utils/utils.js';

// Same placeholders as the C1 countdown timer, plus seconds
const LABEL_KEYS = { endsIn: 'cdt-ends-in', day: 'cdt-days', hour: 'cdt-hours', minute: 'cdt-mins', second: 'cdt-secs' };

export async function getCountdownLabels() {
  const { replaceKeyArray } = await import('../../features/placeholders.js');
  const labels = await replaceKeyArray(Object.values(LABEL_KEYS), getConfig());
  return Object.fromEntries(Object.keys(LABEL_KEYS).map((key, i) => [key, labels[i]]));
}

// Default DD:HH:MM:SS display for a countdown from ./countdown.js; blocks can render their own
export default function createCountdownTimer(countdown, labels, className = 'countdown') {
  const el = createTag('div', { class: className, role: 'timer' });
  // Follows the page direction so RTL flips the unit order like the C1 countdown timer
  const digits = createTag('span', { class: 'countdown-digits', 'aria-hidden': 'true' }, null, { parent: el });
  const label = createTag('span', { class: 'sr-only' }, null, { parent: el });
  const values = [];

  const render = ({ status, parts }) => {
    if (status !== 'running') return;
    if (!values.length) {
      parts.forEach((part, i) => {
        if (i) createTag('span', { class: 'countdown-separator' }, ':', { parent: digits });
        // Digits stay left to right inside a unit in RTL, like the C1 countdown timer
        values.push(createTag('span', { class: 'countdown-value', dir: 'ltr' }, null, { parent: digits }));
      });
    }
    // One span per digit, so a changing digit doesn't shift its neighbours in a proportional font
    parts.forEach(({ value }, i) => {
      const text = String(value).padStart(2, '0');
      if (values[i].childElementCount !== text.length) {
        values[i].replaceChildren(...[...text].map(() => createTag('span', { class: 'countdown-digit' })));
      }
      [...text].forEach((digit, d) => { values[i].children[d].textContent = digit; });
    });
    const units = parts.map(({ unit, value }) => `${value} ${labels[unit]}`);
    label.textContent = [labels.endsIn, ...units].filter(Boolean).join(' ');
  };

  return { el, destroy: countdown.subscribe(render) };
}
