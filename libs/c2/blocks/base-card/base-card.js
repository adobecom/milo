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

function decorateCard(block, root) {
  const row = block.children[0];
  const foreground = row?.children[0];
  const media = row?.children[1];
  if (!foreground) return;

  foreground.classList.add('foreground');
  decorateBlockText(foreground, { heading: '5' });
  markStandaloneLinks(foreground);

  if (!media) return;

  media.classList.add('media');
  if (root.classList.contains('featured')) media.classList.add('parallax-featured-card-media');
  // featured-stacked cards keep their photo still (no 1.1 zoom-out on scroll)
  if (!root.classList.contains('featured-stacked')) media.querySelector('picture')?.classList.add('parallax-scale-down');

  // Move icon from foreground to media overlay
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

export default function init(el) {
  el.closest('.section').classList.add('base-card-section');
  decorateViewportContent(el, decorateCard);
  // photo-tile: the list shows on hover or focus. A tile without a link is a named focus stop
  // (a group labelled by its heading), so keyboard users can reveal the list too.
  if (el.classList.contains('photo-tile') && !el.querySelector('a[href], button')) {
    const heading = el.querySelector('h1, h2, h3, h4, h5, h6');
    el.setAttribute('tabindex', '0');
    el.setAttribute('role', 'group');
    if (heading) {
      if (!heading.id) heading.id = `photo-tile-${heading.textContent.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      el.setAttribute('aria-labelledby', heading.id);
    }
  }
}
