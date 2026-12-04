import {
  decorateBlockText,
  decorateButtons,
  decorateViewportContent,
  hangOpeningQuote,
} from '../../../utils/decorate.js';
import { createTag, getFederatedUrl } from '../../../utils/utils.js';

const HEADING = '3';
const BODY = 'lg';
const BUTTON = 'md';

function isSvgUrl(url) { return /\.svg(\?.*)?$/i.test(url || ''); }

/* decorateButtons flags the element after a CTA as supplemental text,
 * which here would restyle the attribution, so undo that. */
function extractActions(el) {
  const actions = [...el.querySelectorAll('.action-area')];
  actions.forEach((action) => {
    action.nextElementSibling?.classList.remove('supplemental-text', 'body-xl');
    action.remove();
  });
  return actions;
}

function groupQuoteAndActions(quote, actions) {
  if (!actions.length) return quote;
  const group = createTag('div', { class: 'quote-action' });
  quote.replaceWith(group);
  group.append(quote, ...actions);
  return group;
}

function createContent(foreground, actions) {
  const heading = foreground?.querySelector('h1, h2, h3, h4, h5, h6');
  if (!heading) return;
  const quote = groupQuoteAndActions(heading, actions);
  const content = createTag('div', { class: 'content' });
  [...foreground.children].forEach((child) => {
    if (child !== quote) content.appendChild(child);
  });
  foreground.appendChild(content);
}

function decorateBlockQuote(blockQuote, actions) {
  const figure = createTag('figure');
  figure.append(blockQuote);
  const [quote, ...captions] = [...blockQuote.children];
  hangOpeningQuote(quote);
  quote.classList.add(`heading-${HEADING}`);
  const caption = createTag('figcaption', { class: `body-${BODY}` }, [
    ...captions.map((cap) => {
      const text = cap.textContent;
      cap.remove();
      return createTag('span', {}, text);
    }),
  ]);
  groupQuoteAndActions(blockQuote, actions);
  figure.appendChild(caption);
  return figure;
}

function setLogoSize(img) {
  if (!img.naturalWidth) return;
  img.style.setProperty('--logo-width', `${img.naturalWidth}px`);
}

function decorateLogo(mediaCell) {
  const pictures = mediaCell.querySelectorAll('picture');
  if (pictures.length < 2) return;
  const [logoPic, mediaPic] = pictures;
  const logoParent = logoPic.parentElement;
  const logo = createTag('div', { class: 'logo' }, logoPic);
  if (logoParent !== mediaCell && !logoParent.textContent.trim() && !logoParent.children.length) {
    logoParent.remove();
  }
  // Multiple images get wrapped in <p>, which breaks the media's full-height sizing.
  const mediaParent = mediaPic.parentElement;
  if (mediaParent !== mediaCell && mediaParent.tagName === 'P') {
    mediaParent.replaceWith(...mediaParent.childNodes);
  }
  mediaCell.append(logo);
  const img = logoPic.querySelector('img');
  if (!img) return;
  if (isSvgUrl(img.src)) img.src = getFederatedUrl(img.src);
  if (img.complete) setLogoSize(img);
  else img.addEventListener('load', () => setLogoSize(img), { once: true });
}

function decorate(block) {
  const firstRow = block.children[0];
  const secondRow = block.children[1];
  if (!firstRow) return;

  const [foreground, bgCell] = firstRow.children;

  const bgColor = bgCell?.textContent.trim();
  if (bgColor) firstRow.style.backgroundColor = bgColor;
  bgCell?.remove();

  const mediaCell = secondRow?.children[0];
  if (mediaCell) {
    mediaCell.classList.add('media');
    decorateLogo(mediaCell);
    firstRow.appendChild(mediaCell);
  }
  secondRow?.remove();

  foreground?.classList.add('foreground');
  const blockQuote = foreground.querySelector('blockquote');
  if (blockQuote) {
    decorateButtons(foreground, `button-${BUTTON}`);
    const quote = decorateBlockQuote(blockQuote, extractActions(foreground));
    foreground.append(quote);
    return;
  }
  decorateBlockText(foreground, { heading: HEADING, body: BODY, button: BUTTON });
  hangOpeningQuote(foreground?.querySelector('h1, h2, h3, h4, h5, h6'));
  createContent(foreground, extractActions(foreground));
}

export default function init(el) {
  decorateViewportContent(el, decorate);
}
