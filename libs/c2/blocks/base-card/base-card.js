import { decorateBlockText, decorateViewportContent } from '../../../utils/decorate.js';
import { getFederatedUrl } from '../../../utils/utils.js';

function markStandaloneLinks(foreground) {
  foreground.querySelectorAll('a').forEach((a) => {
    if (a.classList.contains('con-button')) return;
    const parent = a.parentElement;
    if (!parent) return;
    const parentText = parent.textContent?.trim() ?? '';
    const linkText = a.textContent?.trim() ?? '';
    if (parentText === linkText) a.classList.add('standalone-link', 'label');
  });
}

const isSvgUrl = (url) => /\.svg(\?.*)?$/i.test(url || '');

function decorateIconPicture(firstCell, className) {
  if (firstCell?.childElementCount !== 1 || firstCell?.firstElementChild?.tagName !== 'PICTURE') {
    return null;
  }

  const picture = firstCell.firstElementChild;
  const img = picture.querySelector('img');
  if (img?.hasAttribute('src') && isSvgUrl(img?.src)) {
    img.src = getFederatedUrl(img.getAttribute('src'));
  }
  picture.classList.add(className);
  return picture;
}

function decorateCard(block, root) {
  const row = block.children[0];
  const foreground = row?.children[0];
  const media = row?.children[1];
  if (!foreground) return;

  foreground.classList.add('foreground');
  decorateBlockText(foreground, { heading: '5' });
  markStandaloneLinks(foreground);

  const isForegroundLogo = root.classList.contains('foreground-logo');
  if (isForegroundLogo) decorateIconPicture(foreground.children[0], 'logo');

  if (!media) return;

  media.classList.add('media');
  if (root.classList.contains('featured')) media.classList.add('parallax-featured-card-media');
  media.querySelector('picture')?.classList.add('parallax-scale-down');

  if (isForegroundLogo) return;

  // Move icon from foreground to media overlay
  const firstCell = foreground.children[0];
  const iconPicture = decorateIconPicture(firstCell, 'icon');
  if (!iconPicture) return;

  media.appendChild(iconPicture);
  firstCell.remove();
}

export default function init(el) {
  el.closest('.section').classList.add('base-card-section');
  decorateViewportContent(el, decorateCard);
}
