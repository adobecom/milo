import { createTag, getConfig } from '../../../utils/utils.js';

const PROMO_SETTLE_EVENTS = ['mas:ready', 'mas:failed', 'aem:error'];
const PROMO_FALLBACK_MS = 6000;
const LABEL_KEY = 'promotion';

const isWrapper = (node) => node.nodeName === 'DIV' && !node.className;

// Authored markup arrives as <div><div>content</div></div>: unwrap row, then cell.
const unwrap = (nodes, depth = 0) => nodes.flatMap((node) => (
  depth < 2 && isWrapper(node) ? unwrap([...node.childNodes], depth + 1) : [node]));

function localizeLabel(aside) {
  import('../../../features/placeholders.js')
    .then(({ replaceKey }) => replaceKey(LABEL_KEY, getConfig()))
    .then((label) => {
      if (label && typeof label === 'string' && label !== LABEL_KEY) {
        aside.setAttribute('aria-label', label);
      }
    })
    .catch(() => {});
}

export default function init(el) {
  if (el.querySelector(':scope > aside')) return;
  const aside = createTag('aside', { 'aria-label': 'Promotion' });
  aside.append(...unwrap([...el.childNodes]));
  el.append(aside);
  localizeLabel(aside);

  if (!el.classList.contains('promo-placeholder')) return;

  const settled = new WeakSet();
  const check = (force) => {
    if (el.classList.contains('promo-resolved')) {
      el.classList.remove('promo-collapsed');
      clearTimeout(el.promoFallbackTimer);
      return;
    }
    if (force || [...el.querySelectorAll('mas-field')].every((f) => settled.has(f))) {
      el.classList.add('promo-collapsed');
    }
  };
  const onSettled = (e) => {
    const field = e.target.closest?.('mas-field');
    if (field) settled.add(field);
    // merch.js adds promo-resolved in a document-level listener that runs after this one
    setTimeout(check, 0);
  };
  PROMO_SETTLE_EVENTS.forEach((type) => el.addEventListener(type, onSettled));
  el.promoFallbackTimer = setTimeout(() => check(true), PROMO_FALLBACK_MS);
}
