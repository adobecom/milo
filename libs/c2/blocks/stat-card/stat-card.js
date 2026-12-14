import { decorateBlockText, decorateViewportContent } from '../../../utils/decorate.js';
import { getFederatedUrl } from '../../../utils/utils.js';

const UNIT_PATTERN = /^(.+?\d)\s*(%|x)$/i;
const isSvgUrl = (url) => /\.svg(\?.*)?$/i.test(url || '');

function isSoloTag(el, tag) {
  if (el?.tagName !== 'P' || el.children.length !== 1) return false;
  const child = el.firstElementChild;
  return child.tagName === tag && el.textContent.trim() === child.textContent.trim();
}

function parseMetric(metricEl) {
  const text = metricEl.textContent.trim();
  const match = text.match(UNIT_PATTERN);
  const number = match ? match[1].trim() : text;
  const unit = match ? match[2] : '';

  const next = metricEl.nextElementSibling;
  let byline = '';
  if (isSoloTag(next, 'EM')) {
    byline = next.textContent.trim();
    next.remove();
  }

  return { number, unit, byline };
}

function decorateMetric(metricEl) {
  const { number, unit, byline } = parseMetric(metricEl);
  metricEl.classList.remove('heading-6');
  metricEl.classList.add('heading-2');

  const nodes = [];
  if (number) {
    const numSpan = document.createElement('span');
    numSpan.className = 'stat-number';
    numSpan.textContent = number;
    nodes.push(numSpan);
  }

  if (unit) {
    const unitSpan = document.createElement('span');
    const unitClass = unit === '%' ? 'stat-unit-percent heading-3' : 'stat-unit-multiplier';
    unitSpan.className = `stat-unit ${unitClass}`;
    unitSpan.textContent = unit;
    nodes.push(unitSpan);
  }

  metricEl.replaceChildren(...nodes);

  const wrapper = document.createElement('div');
  wrapper.className = 'stat-metric';
  metricEl.replaceWith(wrapper);
  wrapper.appendChild(metricEl);

  if (byline) {
    const bylineEl = document.createElement('span');
    bylineEl.className = 'stat-byline eyebrow';
    bylineEl.textContent = byline;
    wrapper.appendChild(bylineEl);
  }
}

function decorateTopSlot(content, isFeatured) {
  if (!isFeatured) return;

  const firstHeading = content.querySelector('h2, h3, h4, h5, h6');
  if (!firstHeading) return;
  const leading = [];
  let cursor = content.firstElementChild;
  while (cursor && cursor !== firstHeading) {
    if (cursor.tagName === 'P' || cursor.tagName === 'PICTURE') leading.push(cursor);
    cursor = cursor.nextElementSibling;
  }

  if (!leading.length) return;

  const topSlot = document.createElement('div');
  topSlot.className = 'stat-top';

  leading.forEach((node) => {
    const isBarePicture = node.tagName === 'PICTURE';
    const picture = isBarePicture ? node : node.querySelector('picture');
    const img = node.querySelector('img');
    if (isBarePicture || ((picture || img) && !node.textContent.trim())) {
      node.classList.remove('body-md', 'eyebrow');
      node.classList.add('stat-media');
      if (img?.hasAttribute('src') && isSvgUrl(img.getAttribute('src'))) {
        img.src = getFederatedUrl(img.getAttribute('src'));
      }
    } else {
      node.classList.remove('body-md');
      node.classList.add('eyebrow');
    }
    topSlot.appendChild(node);
  });

  content.prepend(topSlot);
}

function decorateDetailLines(content) {
  content.querySelectorAll('p').forEach((p) => {
    if (!isSoloTag(p, 'SUB')) return;
    p.classList.remove('body-md');
    p.classList.add('stat-detail', 'caption');
  });
}

function markStandaloneLinks(content) {
  content.querySelectorAll('a').forEach((a) => {
    if (a.classList.contains('con-button')) return;
    const parent = a.parentElement;
    if (parent?.tagName !== 'P') return;
    const parentText = parent.textContent?.trim() ?? '';
    const linkText = a.textContent?.trim() ?? '';
    if (linkText && parentText === linkText) a.classList.add('standalone-link', 'label');
  });
}

function decorateCard(block, root) {
  const row = block.children[0];
  const content = row?.children[0];
  if (!content) return;

  content.classList.add('stat-content');
  decorateBlockText(content, { heading: '6' });
  decorateTopSlot(content, root.classList.contains('featured'));

  const metric = content.querySelector('h2');
  if (metric) decorateMetric(metric);

  decorateDetailLines(content);
  markStandaloneLinks(content);
}

export default function init(el) {
  el.closest('.section')?.classList.add('stat-card-section');
  decorateViewportContent(el, decorateCard);
}
