import { decorateBlockText, decorateViewportContent, hangOpeningQuote } from '../../../utils/decorate.js';
import { createTag } from '../../../utils/utils.js';

function decorateQuote(block, root) {
  const cell = block.querySelector(':scope > div > div');
  const quote = cell?.querySelector(':scope > :is(h1, h2, h3, h4, h5, h6)');
  if (!quote) return;
  // Emptied during decoration, so its inline links don't become buttons
  const quoteContent = [...quote.childNodes];
  quote.replaceChildren();
  decorateBlockText(cell, { heading: '1' });
  quote.append(...quoteContent);
  const [name, role] = [...cell.querySelectorAll(':scope > p:not(.action-area, :has(picture))')];
  const isCondensed = root.classList.contains('condensed');
  const logo = isCondensed ? cell.querySelector(':scope > p:has(picture)') : null;
  const cta = isCondensed ? cell.querySelector(':scope > .action-area') : null;

  hangOpeningQuote(quote);
  quote.setAttribute('role', 'paragraph');
  const figure = createTag('figure', { class: 'foreground' }, createTag('blockquote', { class: 'quote-copy' }, quote));

  if (name || cta) {
    name?.classList.add('quote-name');
    role?.classList.add('quote-role');
    cta?.classList.add('quote-cta');
    const figcaption = createTag('figcaption', { class: 'quote-attribution' }, [name, role, cta].filter(Boolean));
    figure.append(figcaption);
  }

  figure.append(createTag('div', { class: 'quote-frame', 'aria-hidden': 'true' }));
  block.replaceChildren(figure);
  if (logo) {
    logo.classList.add('quote-logo');
    figure.before(logo);
  }
}

export default function init(el) {
  decorateViewportContent(el, decorateQuote);
}
