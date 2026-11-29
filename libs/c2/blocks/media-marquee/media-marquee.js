import { createTag } from '../../../utils/utils.js';
import { decorateBlockBg, decorateBlockText, decorateViewportContent } from '../../../utils/decorate.js';

const HEADINGS = 'h1, h2, h3, h4, h5, h6';

const hasContent = (cell) => !!cell && (!!cell.textContent.trim() || !!cell.querySelector('img, video'));

const stripTypeClasses = (el) => [...el.classList]
  .filter((cls) => cls.startsWith('body-') || cls === 'supplemental-text')
  .forEach((cls) => el.classList.remove(cls));

function isPriceHeadline(el) {
  if (!el.matches('p') || el.querySelector('a')) return false;
  const strong = el.querySelector(':scope > strong');
  return !!strong && strong.textContent.trim() === el.textContent.trim();
}

function decorateEyebrow(eyebrow) {
  if (!eyebrow || eyebrow.querySelector('picture')) return;
  eyebrow.classList.remove('heading-1');
  stripTypeClasses(eyebrow);
  eyebrow.classList.add('eyebrow');
}

// Copy-based widget: optional price headline + detail lines, then the CTAs.
function decorateWidget(copy, title) {
  const children = [...copy.children];
  const afterTitle = children.slice(children.indexOf(title) + 1);
  const priceHeadline = afterTitle.find(isPriceHeadline);
  const actionArea = afterTitle.find((child) => child.classList.contains('action-area'));
  const start = priceHeadline ?? actionArea;
  if (!start) return null;

  const items = children.slice(children.indexOf(start));
  const widget = createTag('div', { class: 'media-marquee-widget' });
  if (!priceHeadline) {
    widget.append(...items);
    return widget;
  }

  const price = createTag('div', { class: 'media-marquee-price' });
  widget.append(price);
  items.forEach((item, i) => {
    if (item.classList.contains('action-area')) {
      widget.append(item);
      return;
    }
    stripTypeClasses(item);
    if (item === priceHeadline) {
      item.classList.add('media-marquee-price-headline');
      price.append(item);
      return;
    }
    item.classList.add('media-marquee-price-detail');
    // The line right after the headline (commitment type) groups with it.
    (i === 1 ? price : widget).append(item);
  });
  return widget;
}

function decorateCopy(copy) {
  const headings = copy.querySelectorAll(HEADINGS);
  const [eyebrowHeading, title] = headings.length > 1 ? headings : [null, headings[0]];
  decorateBlockText(copy, { heading: '1', body: 'md', button: 'md' });
  if (!title) return null;

  title.classList.add('media-marquee-title');
  const eyebrow = eyebrowHeading ?? title.previousElementSibling;
  if (eyebrow?.matches(`p, ${HEADINGS}`)) decorateEyebrow(eyebrow);

  const widget = decorateWidget(copy, title);
  const remaining = [...copy.children];
  remaining.slice(remaining.indexOf(title) + 1)
    .forEach((child) => child.classList.add('media-marquee-body'));
  copy.classList.add('media-marquee-copy');
  return widget;
}

function decorateBackground(block, bg) {
  if (!hasContent(bg)) return null;
  decorateBlockBg(block, bg, { className: 'media-marquee-background' });
  if (bg.classList.contains('media-marquee-background')) return bg;
  if (!block.style.background) return null;
  const colorBg = createTag('div', { class: 'media-marquee-background', style: `background: ${block.style.background}` });
  block.style.removeProperty('background');
  return colorBg;
}

function decorate(block) {
  const rows = [...block.children];
  const copy = rows.at(-1)?.children[0];
  if (!copy) return;
  const bgCell = rows.length > 1 ? rows[0].children[0] : null;

  const widget = decorateCopy(copy);
  const foreground = createTag('div', { class: 'media-marquee-foreground container' }, [copy, widget].filter(Boolean));
  const background = decorateBackground(block, bgCell);
  block.replaceChildren(...[background, foreground].filter(Boolean));
  block.querySelectorAll('video:not([controls])').forEach((video) => video.setAttribute('tabindex', '-1'));
}

export default function init(el) {
  decorateViewportContent(el, decorate);
}
