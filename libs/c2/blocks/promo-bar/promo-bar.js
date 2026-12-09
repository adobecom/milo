import { createTag } from '../../../utils/utils.js';

const PROMO_SETTLE_EVENTS = ['mas:ready', 'mas:failed', 'aem:error'];
const PROMO_FALLBACK_MS = 6000;

export default function init(el) {
  if (el.querySelector(':scope > aside[role="region"]')) return;
  const aside = createTag('aside', { role: 'region', 'aria-label': 'Promotion' });
  aside.append(...el.childNodes);
  el.append(aside);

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
