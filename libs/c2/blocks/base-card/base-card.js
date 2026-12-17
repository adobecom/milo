import { decorateBlockText, decorateViewportContent } from '../../../utils/decorate.js';
import { getFederatedUrl } from '../../../utils/utils.js';

function markStandaloneLinks(foreground) {
  foreground.querySelectorAll('a').forEach((a) => {
    const parent = a.parentElement;
    if (!parent) return;
    const parentText = parent.textContent?.trim() ?? '';
    const linkText = a.textContent?.trim() ?? '';
    if (parentText === linkText) a.classList.add('standalone-link', 'label');
  });
}

const isSvgUrl = (url) => /\.svg(\?.*)?$/i.test(url || '');

function decorateCard(block) {
  const row = block.children[0];
  const foreground = row?.children[0];
  const media = row?.children[1];
  if (!foreground) return;

  foreground.classList.add('foreground');
  decorateBlockText(foreground, { heading: '5' });
  markStandaloneLinks(foreground);

  if (!media) return;

  media.classList.add('media');
  const firstCell = foreground.children[0];
  if (firstCell?.childElementCount !== 1 || firstCell?.firstElementChild?.tagName !== 'PICTURE') return;

  const iconPicture = firstCell.firstElementChild;
  const iconImg = iconPicture.querySelector('img');
  if (iconImg?.hasAttribute('src') && isSvgUrl(iconImg?.src)) {
    iconImg.src = getFederatedUrl(iconImg.getAttribute('src'));
  }
  iconPicture.classList.add('icon');
  media.appendChild(iconPicture);
  firstCell.remove();
}

function syncCard(el) {
  const media = el.querySelector('.media');
  media?.classList.toggle('parallax-featured-card-media', el.classList.contains('featured'));
  media?.querySelector('picture:not(.icon)')?.classList.toggle('parallax-scale-down', !el.classList.contains('featured-stacked'));

  if (!el.classList.contains('photo-tile') || el.querySelector('a[href], button')) return undefined;

  el.tabIndex = 0;
  el.setAttribute('role', 'group');
  const heading = el.querySelector('h1, h2, h3, h4, h5, h6');
  if (heading) {
    heading.id ||= `photo-tile-${crypto.randomUUID()}`;
    el.setAttribute('aria-labelledby', heading.id);
  }

  return () => {
    el.removeAttribute('tabindex');
    el.removeAttribute('role');
    el.removeAttribute('aria-labelledby');
  };
}

export default function init(el) {
  el.closest('.section').classList.add('base-card-section');
  const { hasViewportVariations } = decorateViewportContent(el, decorateCard);
  let clearTileFocus = syncCard(el);
  if (hasViewportVariations) {
    const observer = new MutationObserver(() => {
      clearTileFocus?.();
      clearTileFocus = syncCard(el);
    });
    observer.observe(el, { childList: true });
  }
}
