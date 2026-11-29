import { createTag } from '../../../utils/utils.js';
import { decorateBlockBg, decorateBlockText, decorateButtons, decorateViewportContent } from '../../../utils/decorate.js';

const HEADINGS = 'h1, h2, h3, h4, h5, h6';

const hasContent = (cell) => !!cell && (!!cell.textContent.trim() || !!cell.querySelector('img, video'));

const stripTypeClasses = (el) => [...el.classList]
  .filter((cls) => cls.startsWith('body-') || cls === 'supplemental-text')
  .forEach((cls) => el.classList.remove(cls));

function decorateEyebrow(eyebrow) {
  if (!eyebrow || eyebrow.querySelector('picture')) return;
  eyebrow.classList.remove('heading-1');
  stripTypeClasses(eyebrow);
  eyebrow.classList.add('eyebrow');
}

// Widget row: optional price headline + detail lines, then the CTAs.
function decorateWidget(cell) {
  decorateButtons(cell, 'button-md');
  const items = [...cell.children].filter((child) => child.classList.contains('action-area') || hasContent(child));
  if (!items.length) return null;

  const widget = createTag('div', { class: 'media-marquee-widget' });
  const price = createTag('div', { class: 'media-marquee-price' });
  let textIndex = 0;
  items.forEach((item) => {
    if (item.classList.contains('action-area')) {
      widget.append(item);
      return;
    }
    stripTypeClasses(item);
    if (textIndex === 0) {
      item.classList.add('media-marquee-price-headline');
      price.append(item);
      widget.append(price);
    } else {
      item.classList.add('media-marquee-price-detail');
      // The line right after the headline (commitment type) groups with it.
      (textIndex === 1 ? price : widget).append(item);
    }
    textIndex += 1;
  });
  return widget;
}

function decorateCopy(copy) {
  const headings = copy.querySelectorAll(HEADINGS);
  const [eyebrowHeading, title] = headings.length > 1 ? headings : [null, headings[0]];
  decorateBlockText(copy, { heading: '1', body: 'md', button: 'md' });
  copy.classList.add('media-marquee-copy');
  if (!title) return;

  title.classList.add('media-marquee-title');
  const eyebrow = eyebrowHeading ?? title.previousElementSibling;
  if (eyebrow?.matches(`p, ${HEADINGS}`)) decorateEyebrow(eyebrow);

  const children = [...copy.children];
  children.slice(children.indexOf(title) + 1)
    .filter((child) => !child.classList.contains('action-area'))
    .forEach((child) => child.classList.add('media-marquee-body'));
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

// Rows: [background], copy (the row with the title), [widget]
function decorate(block) {
  const rows = [...block.children];
  const headingRow = rows.findIndex((row) => row.querySelector(HEADINGS));
  const copyIndex = headingRow !== -1 ? headingRow : Number(rows.length > 2);
  const copy = rows[copyIndex]?.children[0];
  if (!copy) return;
  const bgCell = copyIndex > 0 ? rows[0].children[0] : null;
  const widgetCell = rows[copyIndex + 1]?.children[0];

  decorateCopy(copy);
  const widget = widgetCell ? decorateWidget(widgetCell) : null;
  const foreground = createTag('div', { class: 'media-marquee-foreground container' }, [copy, widget].filter(Boolean));
  const background = decorateBackground(block, bgCell);
  block.replaceChildren(...[background, foreground].filter(Boolean));
  block.querySelectorAll('video:not([controls])').forEach((video) => video.setAttribute('tabindex', '-1'));
}

export default function init(el) {
  decorateViewportContent(el, decorate);
}
