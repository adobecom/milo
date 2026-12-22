import { decorateBlockBg, decorateBlockText, decorateTextOverrides, decorateViewportContent } from '../../../utils/decorate.js';
import { createTag, getFederatedUrl } from '../../../utils/utils.js';

const TEXT_CONFIG = { heading: '5', body: 'md' };

function decorateEyebrow(foreground) {
  const heading = foreground.querySelector('h1, h2, h3, h4, h5, h6');
  const eyebrow = heading?.previousElementSibling;
  if (!eyebrow?.matches('p')) return;
  eyebrow.classList.remove(`body-${TEXT_CONFIG.body}`);
  eyebrow.classList.add('eyebrow');
  eyebrow.querySelectorAll('img[src*=".svg"]').forEach((img) => {
    img.src = getFederatedUrl(img.getAttribute('src'));
    img.closest('picture')?.classList.add('eyebrow-icon');
  });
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

const hasContent = (cell) => !!cell
  && (!!cell.textContent.trim() || !!cell.querySelector('picture, img, video, a'));

function decorateBackground(card, bgCell) {
  decorateBlockBg(card, bgCell);
  // decorateBlockBg keeps media cells but removes plain colour cells, moving the colour onto card
  if (bgCell.parentElement) return bgCell;
  if (!card.style.background) return null;
  const colorBg = createTag('div', { class: 'background', style: `background: ${card.style.background}` });
  card.style.removeProperty('background');
  return colorBg;
}

// Card row: [text, media, background (optional)]
function decorateCard(row) {
  const [foreground, media, bgCell] = row.children;
  const card = createTag('div', { class: 'card' });
  if (foreground) {
    foreground.classList.add('foreground');
    decorateBlockText(foreground, TEXT_CONFIG);
    decorateEyebrow(foreground);
    decorateListIcons(foreground);
    decorateStandaloneLinks(foreground);
    card.append(foreground);
  }
  if (media?.querySelector('picture, video')) {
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

function decorate(block) {
  block.replaceChildren(...[...block.children].map(decorateCard));
}

const CARD_INDEX = { first: 0, second: 1 };
const CARD_CUSTOMIZATION_REGEX = /^(first|second)-card-(.+)$/;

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
    // The active viewport's cards live in el; the others are still in their containers.
    const containerEl = container.children.length ? container : el;
    applyCardCustomization(containerEl, [...blockClasses, ...variants]);
    applyThemeCustomization({ container: containerEl, customization, variants, blockDark });
  });
}

// Keep mobile content until the desktop layout kicks in (matches the CSS breakpoint).
const MOBILE_CONTENT_EXTENDED_QUERY = '(768px <= width < 1024px)';
const DESKTOP_QUERY = '(width >= 1280px)';
const MOBILE_QUERY = '(width < 768px)';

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
