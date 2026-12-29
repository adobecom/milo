import {
  decorateBlockBg,
  decorateBlockText,
  decorateMediaFocalpoints,
  decorateTextOverrides,
  decorateViewportContent,
  setBackgroundFocus,
} from '../../../utils/decorate.js';
import { createTag, getFederatedUrl } from '../../../utils/utils.js';

const TEXT_CONFIG = { heading: '5', body: 'md' };
const MEDIA_SELECTOR = 'picture, img, video, .video-container, .video-holder';
const MEDIA_BG_SELECTOR = 'img, video, a[href*=".mp4"]';
const MAX_CARDS = 2;
const CARD_INDEX = { first: 0, second: 1 };
const CARD_CUSTOMIZATION_REGEX = /^(first|second)-card-(.+)$/;
// Keep mobile content until the desktop layout kicks in (matches the CSS breakpoint).
const MOBILE_CONTENT_EXTENDED_QUERY = '(768px <= width < 1024px)';
const DESKTOP_QUERY = '(width >= 1280px)';
const MOBILE_QUERY = '(width < 768px)';

function decorateEyebrows(foreground) {
  const heading = foreground.querySelector(':scope > :is(h1, h2, h3, h4, h5, h6)');
  let eyebrow = heading?.previousElementSibling;
  while (eyebrow?.matches('p')) {
    eyebrow.classList.remove(`body-${TEXT_CONFIG.body}`);
    eyebrow.classList.add('eyebrow');
    eyebrow.querySelectorAll('img[src*=".svg"]').forEach((img) => {
      img.src = getFederatedUrl(img.getAttribute('src'));
      img.closest('picture')?.classList.add('eyebrow-icon');
    });
    if (eyebrow.querySelector('.eyebrow-icon')) eyebrow.classList.add('eyebrow-lockup');
    eyebrow = eyebrow.previousElementSibling;
  }
}

function decorateStandaloneLinks(foreground) {
  foreground.querySelectorAll(':scope > p > a:not(.con-button)').forEach((a) => {
    const parent = a.parentElement;
    if (parent.textContent.trim() !== a.textContent.trim()) return;
    parent.classList.remove(`body-${TEXT_CONFIG.body}`);
    parent.classList.add('label', 'link-container');
    a.classList.add('standalone-link');
  });
}

function decorateListIcons(foreground) {
  foreground.querySelectorAll('li > p:first-child').forEach((iconP) => {
    if (!iconP.querySelector('picture') || iconP.textContent.trim()) return;
    iconP.classList.add('list-icon');
    iconP.parentElement.classList.add('icon-list-item');
  });
}

function decorateFocalpoints(cell) {
  if (!cell) return;
  cell.querySelectorAll('picture').forEach(setBackgroundFocus);
  decorateMediaFocalpoints(cell);
}

/* Extra paragraphs (e.g. position text) keep the media inside its <p>, which breaks the
 * media sizing; flatten media-only paragraphs so the cell matches the single-paragraph case. */
function unwrapMedia(cell) {
  cell?.querySelectorAll(':scope > p').forEach((p) => {
    const isMediaOnly = [...p.childNodes].every((node) => (node.nodeType === Node.ELEMENT_NODE
      ? node.matches(`${MEDIA_SELECTOR}, a.hide-video`)
      : !node.textContent.trim()));
    if (isMediaOnly && p.querySelector(MEDIA_SELECTOR)) p.replaceWith(...p.childNodes);
  });
}

const hasContent = (cell) => !!cell
  && (!!cell.textContent.trim() || !!cell.querySelector('picture, img, video, a'));

// A single colour cell becomes a .background div; media or per-viewport cells use decorateBlockBg.
function decorateBackground(card, bgCell) {
  if (bgCell.querySelector(MEDIA_BG_SELECTOR) || bgCell.childElementCount > 1) {
    decorateBlockBg(card, bgCell);
    return bgCell;
  }
  const colorBg = createTag('div', { class: 'background' });
  colorBg.style.background = bgCell.textContent.trim();
  return colorBg.style.background ? colorBg : null;
}

/* A card is 1 or 2 rows: the text cell (merged when 2 rows) and 1 or 2 right-hand cells.
 * With 2 right-hand cells the upper one is the background and the lower one the media. */
function decorateCard(rows) {
  const [foreground] = rows[0].children;
  const rightCells = rows.map((row) => row.children[row.children.length > 1 ? 1 : 0]);
  const [bgCell, media] = rightCells.length > 1 ? rightCells : [null, rightCells[0]];
  const card = createTag('div', { class: 'card' });
  [bgCell, media].filter((cell) => cell !== foreground).forEach(decorateFocalpoints);
  if (foreground) {
    foreground.classList.add('foreground');
    decorateBlockText(foreground, TEXT_CONFIG);
    decorateEyebrows(foreground);
    decorateListIcons(foreground);
    decorateStandaloneLinks(foreground);
    card.append(foreground);
  }
  if (media?.querySelector('picture, video')) {
    unwrapMedia(media);
    media.classList.add('media');
    card.append(media);
  }
  if (hasContent(bgCell)) {
    const background = decorateBackground(card, bgCell);
    if (background) {
      card.append(background);
      card.classList.add('has-background');
    }
  }
  return card;
}

/* A row with a non-empty text cell and a right-hand cell starts a card; any other row
 * (single merged cell or empty, unmerged text cell) belongs to the card above. */
function groupCardRows(rows) {
  return rows.reduce((cards, row) => {
    const startsCard = row.children.length > 1 && hasContent(row.children[0]);
    if (!cards.length || startsCard) cards.push([row]);
    else cards[cards.length - 1].push(row);
    return cards;
  }, []);
}

function decorate(block) {
  const cards = groupCardRows([...block.children]);
  if (cards.length > MAX_CARDS) {
    window.lana?.log(`bento-hero: ${cards.length} cards authored, only the first ${MAX_CARDS} are shown`, { tags: 'bento-hero', severity: 'warning' });
  }
  block.replaceChildren(...cards.slice(0, MAX_CARDS).map(decorateCard));
}

function applyCardCustomization(container, classes) {
  classes.forEach((cls) => {
    const [, position, token] = cls.match(CARD_CUSTOMIZATION_REGEX) || [];
    const card = container.children[CARD_INDEX[position]];
    if (!token || !card) return;
    card.classList.add(token);
  });
}

function applyThemeCustomization({ container, customization, variants, blockDark }) {
  const hasThemeCustomization = customization.includes('dark') || customization.includes('light');
  if (!hasThemeCustomization) return;

  const isBlockDark = blockDark || variants?.includes('dark');
  container.classList.remove('dark');
  if (variants?.includes('dark')) variants.splice(variants.indexOf('dark'), 1);
  [...container.children].forEach((card) => {
    if (isBlockDark) card.classList.add('dark');
    if (card.classList.contains('light')) card.classList.remove('dark');
    card.classList.remove('light');
  });
}

function decorateCardCustomization(el, viewports) {
  const allVariants = viewports?.allVariants || [];
  const blockClasses = [...el.classList].filter((cls) => !allVariants.includes(cls));
  const customization = [...blockClasses, ...allVariants]
    .map((cls) => (cls.match(CARD_CUSTOMIZATION_REGEX)?.[2] || null))
    .filter(Boolean);

  if (!customization.length) return;

  const blockDark = blockClasses.includes('dark');
  if (!viewports?.hasViewportVariations) {
    applyCardCustomization(el, blockClasses);
    applyThemeCustomization({ container: el, customization, blockDark });
    return;
  }

  Object.values(viewports.content).forEach(({ container, variants }) => {
    const containerEl = container.children.length ? container : el;
    applyCardCustomization(containerEl, [...blockClasses, ...variants]);
    applyThemeCustomization({ container: containerEl, customization, variants, blockDark });
  });
}

function extendMobileContent(el, viewports) {
  const { hasViewportVariations, content, allVariants } = viewports;
  if (el.classList.contains('ignore-portrait')) return;
  if (!hasViewportVariations || !content.mobile || !content.tablet) return;

  // The active viewport's rows were moved into el; the others remain in their containers.
  const children = Object.fromEntries(Object.entries(content).map(([vp, { container }]) => [
    vp, container.children.length ? [...container.children] : [...el.children],
  ]));

  const setContent = (vp) => {
    el.classList.remove(...allVariants);
    if (content[vp].variants.length) el.classList.add(...content[vp].variants);
    el.replaceChildren(...children[vp]);
    decorateTextOverrides(el);
  };

  const getDefaultViewport = () => {
    if (window.matchMedia(MOBILE_QUERY).matches) return 'mobile';
    if (content.desktop && window.matchMedia(DESKTOP_QUERY).matches) return 'desktop';
    return 'tablet';
  };

  // Registered after decorateViewportContent's listeners, so it runs after them on change.
  const mq = window.matchMedia(MOBILE_CONTENT_EXTENDED_QUERY);
  const onChange = () => setContent(mq.matches ? 'mobile' : getDefaultViewport());
  if (mq.matches) setContent('mobile');
  mq.addEventListener('change', onChange);
}

export default function init(el) {
  const viewports = decorateViewportContent(el, decorate);
  decorateCardCustomization(el, viewports);
  extendMobileContent(el, viewports);
}
