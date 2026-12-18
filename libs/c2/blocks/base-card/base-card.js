import {
  decorateBlockBg,
  decorateBlockText,
  decorateViewportContent,
} from '../../../utils/decorate.js';
import { createTag, getFederatedUrl } from '../../../utils/utils.js';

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

function hasContent(node) {
  return !!node
    && (!!node.textContent.trim() || !!node.querySelector('img, picture, video, a[href*=".mp4"]'));
}

function decorateBackground(block, bgRow) {
  if (!bgRow) return;
  if (!hasContent(bgRow)) {
    bgRow.remove();
    return;
  }

  decorateBlockBg(block, bgRow, { useHandleFocalpoint: true });
  if (bgRow.classList.contains('background')) {
    block.prepend(bgRow);
    return;
  }
  if (!block.style.background) return;

  const colorBg = createTag('div', {
    class: 'background',
    style: `background: ${block.style.background}`,
  });
  block.style.removeProperty('background');
  block.prepend(colorBg);
}

function decorateIconPicture(cell, className) {
  if (cell?.childElementCount !== 1 || cell?.firstElementChild?.tagName !== 'PICTURE') {
    return null;
  }

  const picture = cell.firstElementChild;
  const img = picture.querySelector('img');
  if (img?.hasAttribute('src') && isSvgUrl(img?.src)) {
    img.src = getFederatedUrl(img.getAttribute('src'));
  }
  picture.classList.add(className);
  return picture;
}

function decorateCard(block, root) {
  const [row, bgRow] = block.children;
  const foreground = row?.children[0];
  const media = row?.children[1];
  if (!foreground) return;

  decorateBackground(block, bgRow);
  foreground.classList.add('foreground');
  decorateBlockText(foreground, { heading: '6' });
  foreground.querySelectorAll('.con-button.blue').forEach((btn) => btn.classList.replace('blue', 'fill'));
  markStandaloneLinks(foreground);

  const [firstCell, logoCell] = foreground.children;
  decorateIconPicture(logoCell, 'logo');

  if (!media) return;

  media.classList.add('media');
  if (root.classList.contains('featured')) media.classList.add('parallax-featured-card-media');
  media.querySelector('picture')?.classList.add('parallax-scale-down');

  // Move icon from foreground to media overlay
  const iconPicture = decorateIconPicture(firstCell, 'icon');
  if (!iconPicture) return;

  media.appendChild(iconPicture);
  firstCell.remove();
}

export default function init(el) {
  el.closest('.section').classList.add('base-card-section');
  decorateViewportContent(el, decorateCard);
}
