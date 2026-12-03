import { decorateBlockText, decorateViewportContent, hangOpeningQuote } from '../../../utils/decorate.js';
import { createTag } from '../../../utils/utils.js';

// A cell with a single paragraph arrives without its <p>; wrap its text so it decorates like one.
function wrapBareText(cell) {
  if (cell.querySelector(':scope > :is(h1, h2, h3, h4, h5, h6, p, div, ul, ol)') || !cell.textContent.trim()) return;
  const p = document.createElement('p');
  p.append(...cell.childNodes);
  cell.append(p);
}

// decorateButtons reads a link under <em> or <strong> as a button: it lifts the link out and
// drops the rest of its sentence. A link that shares its line with other text is prose, so hold
// it aside while the text is decorated. A line that is only an emphasised link stays a button.
function holdInlineLinks(cell) {
  const links = new Set([...cell.querySelectorAll('em a, strong a, p > a strong')].map((el) => el.closest('a')));
  const held = [...links]
    .filter((a) => a.closest('p, li, h1, h2, h3, h4, h5, h6, div').textContent.trim() !== a.textContent.trim())
    .map((a) => {
      const stand = createTag('span');
      stand.append(...a.childNodes);
      a.replaceWith(stand);
      return [stand, a];
    });
  return () => held.forEach(([stand, a]) => {
    a.append(...stand.childNodes);
    stand.replaceWith(a);
  });
}

function decorateQuote(block) {
  const cell = block.querySelector(':scope > div > div');
  if (!cell) return;
  wrapBareText(cell);
  const restoreLinks = holdInlineLinks(cell);
  decorateBlockText(cell, { heading: '1' });
  restoreLinks();
  const [quote, name, role] = [...cell.querySelectorAll(':scope > :is(h1, h2, h3, h4, h5, h6, p)')];
  if (!quote) return;

  hangOpeningQuote(quote);
  quote.setAttribute('role', 'paragraph');
  const figure = createTag('figure', { class: 'foreground' }, createTag('blockquote', { class: 'quote-copy' }, quote));

  if (name) {
    name.classList.add('quote-name');
    const figcaption = createTag('figcaption', { class: 'quote-attribution' }, name);
    if (role) {
      role.classList.add('quote-role');
      figcaption.append(role);
    }
    figure.append(figcaption);
  }

  figure.append(createTag('div', { class: 'quote-frame', 'aria-hidden': 'true' }));
  block.replaceChildren(figure);
}

export default function init(el) {
  decorateViewportContent(el, decorateQuote);
}
