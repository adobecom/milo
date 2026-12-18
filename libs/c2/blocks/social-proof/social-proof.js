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

function createContent(foreground) {
  const heading = foreground?.querySelector('h1, h2, h3, h4, h5, h6');
  if (!heading) return;
  const quote = groupQuoteAndActions(heading, extractActions(foreground));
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

function decorateLogo(logoRow, mediaCell) {
  if (!logoRow) return;
  const logoPic = logoRow.querySelector('picture');
  if (!logoPic) {
    window.lana?.log('social-proof: logo row has no image and was ignored', { tags: 'social-proof', severity: 'info' });
    return;
  }
  const logoLink = logoPic.closest('a');
  const logo = logoLink && logoRow.contains(logoLink) ? logoLink : logoPic;
  mediaCell.append(createTag('div', { class: 'logo' }, logo));
  const img = logoPic.querySelector('img');
  if (img && isSvgUrl(img.src)) img.src = getFederatedUrl(img.src);
}

function decorate(block) {
  const firstRow = block.children[0];
  const secondRow = block.children[1];
  const logoRow = block.children[2];
  if (!firstRow) return;

  const [foreground, bgCell] = firstRow.children;

  const bgColor = bgCell?.textContent.trim();
  if (bgColor) firstRow.style.backgroundColor = bgColor;
  bgCell?.remove();

  const mediaCell = secondRow?.children[0];
  if (mediaCell) {
    mediaCell.classList.add('media');
    decorateLogo(logoRow, mediaCell);
    firstRow.appendChild(mediaCell);
  }
  secondRow?.remove();
  logoRow?.remove();

  foreground?.classList.add('foreground');
  const blockQuote = foreground.querySelector('blockquote');
  if (blockQuote) {
    [...foreground.children]
      .filter((child) => !child.contains(blockQuote))
      .forEach((child) => decorateButtons(child, `button-${BUTTON}`));
    const quote = decorateBlockQuote(blockQuote, extractActions(foreground));
    foreground.append(quote);
    return;
  }
  decorateBlockText(foreground, { heading: HEADING, body: BODY, button: BUTTON });
  hangOpeningQuote(foreground?.querySelector('h1, h2, h3, h4, h5, h6'));
  createContent(foreground);
}

export default function init(el) {
  decorateViewportContent(el, decorate);
}
