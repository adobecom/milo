import { createTag } from '../../../utils/utils.js';

export default function init(el) {
  if (el.querySelector(':scope > aside[role="region"]')) return;
  const aside = createTag('aside', { role: 'region', 'aria-label': 'Promotion' });
  aside.append(...el.childNodes);
  el.append(aside);
}
