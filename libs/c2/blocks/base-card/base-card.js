import { decorateBlockText, decorateViewportContent } from '../../../utils/decorate.js';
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

const UNIT_PATTERN = /^(.*?\d)\s*(%|x)$/i;

function isSoloTag(el, tag) {
  if (el?.tagName !== 'P' || el.children.length !== 1) return false;
  const child = el.firstElementChild;
  return child.tagName === tag && el.textContent.trim() === child.textContent.trim();
}

function decorateMetric(metricEl) {
  const text = metricEl.textContent.trim();
  if (!text) return;
  const [, number = text, unit = ''] = text.match(UNIT_PATTERN) || [];

  const next = metricEl.nextElementSibling;
  const byline = isSoloTag(next, 'EM') ? next.textContent.trim() : '';
  if (byline) next.remove();

  metricEl.classList.remove('heading-6');
  metricEl.classList.add('heading-2');
  const nodes = [createTag('span', { class: 'stat-number' }, [number.trim()])];
  if (unit) {
    const unitClass = unit === '%' ? 'stat-unit-percent heading-3' : 'stat-unit-multiplier';
    nodes.push(createTag('span', { class: `stat-unit ${unitClass}` }, [unit]));
  }
  metricEl.replaceChildren(...nodes);

  const wrapper = createTag('div', { class: 'stat-metric' });
  metricEl.replaceWith(wrapper);
  wrapper.appendChild(metricEl);
  if (byline) wrapper.appendChild(createTag('span', { class: 'stat-byline eyebrow' }, [byline]));
}

function decorateStatTopSlot(foreground, metricEl) {
  const leading = [];
  let cursor = foreground.firstElementChild;
  while (cursor && cursor !== metricEl) {
    if (cursor.tagName === 'P' || cursor.tagName === 'PICTURE') leading.push(cursor);
    cursor = cursor.nextElementSibling;
  }
  if (!leading.length) return;

  const topSlot = createTag('div', { class: 'stat-top' });
  leading.forEach((node) => {
    const picture = node.tagName === 'PICTURE' ? node : node.querySelector('picture');
    if (picture && !node.textContent.trim()) {
      node.classList.remove('body-md', 'eyebrow');
      node.classList.add('stat-media');
      const img = picture.querySelector('img');
      if (img?.hasAttribute('src') && isSvgUrl(img.getAttribute('src'))) {
        img.src = getFederatedUrl(img.getAttribute('src'));
      }
    } else {
      node.classList.remove('body-md');
      node.classList.add('eyebrow');
    }
    topSlot.appendChild(node);
  });
  foreground.prepend(topSlot);
}

function decorateStat(foreground, isFeatured) {
  const metric = foreground.querySelector('h2');
  if (metric && isFeatured) decorateStatTopSlot(foreground, metric);
  if (metric) decorateMetric(metric);
  foreground.querySelectorAll('p').forEach((p) => {
    if (!isSoloTag(p, 'SUB')) return;
    p.classList.remove('body-md');
    p.classList.add('stat-detail', 'caption');
  });
}

function decorateCard(block, root) {
  const row = block.children[0];
  const foreground = row?.children[0];
  const media = row?.children[1];
  if (!foreground) return;

  foreground.classList.add('foreground');
  const isStat = root.classList.contains('stat');
  decorateBlockText(foreground, { heading: isStat ? '6' : '5' });
  foreground.querySelectorAll('.con-button.blue').forEach((btn) => btn.classList.replace('blue', 'fill'));
  markStandaloneLinks(foreground);

  if (isStat) {
    decorateStat(foreground, root.classList.contains('featured'));
    return;
  }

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
