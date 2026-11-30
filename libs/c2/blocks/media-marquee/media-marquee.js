import { createTag, getFederatedUrl } from '../../../utils/utils.js';
import { decorateBlockBg, decorateBlockText, decorateButtons, decorateViewportContent } from '../../../utils/decorate.js';

const HEADINGS = 'h1, h2, h3, h4, h5, h6';
const PRICE = '[is="inline-price"], mas-field[field="prices"]';
const MAS_CTAS = 'mas-field[field^="ctas"]';

const hasContent = (cell) => !!cell && (!!cell.textContent.trim() || !!cell.querySelector('img, video'));

const stripTypeClasses = (el) => [...el.classList]
  .filter((cls) => cls.startsWith('body-') || cls === 'supplemental-text')
  .forEach((cls) => el.classList.remove(cls));

function decorateEyebrow(eyebrow) {
  eyebrow.classList.remove('heading-1');
  stripTypeClasses(eyebrow);
  eyebrow.classList.add('eyebrow');
  const icon = eyebrow.querySelector('img[src]');
  if (icon) icon.src = getFederatedUrl(icon.getAttribute('src'));
}

// Widget row: text and OST/MAS price lines in authored order, plus CTAs.
function decorateWidget(cell) {
  decorateButtons(cell, 'button-md');
  const items = [...cell.children].filter((child) => child.matches('.action-area, mas-field') || hasContent(child));
  if (!items.length) return null;

  items.forEach((item) => {
    if (item.matches(`.action-area, ${MAS_CTAS}`)) return;
    stripTypeClasses(item);
    const isPrice = item.matches(`${PRICE}, :has(${PRICE})`);
    item.classList.add(isPrice ? 'media-marquee-price' : 'media-marquee-widget-text');
  });
  return createTag('div', { class: 'media-marquee-widget' }, items);
}

function decorateCopy(copy) {
  const headings = copy.querySelectorAll(HEADINGS);
  const [eyebrowHeading, title] = headings.length > 1 ? headings : [null, headings[0]];
  decorateBlockText(copy, { heading: '1', body: 'md', button: 'md' });
  copy.classList.add('media-marquee-copy');
  if (!title) return;

  title.classList.add('media-marquee-title');
  const children = [...copy.children];
  const beforeTitle = children.slice(0, children.indexOf(title));
  // Product lockup (icon + name) and the eyebrow above the title both render as eyebrows.
  const product = beforeTitle.find((child) => child.matches('p') && child.querySelector('picture, img'));
  const eyebrow = eyebrowHeading ?? title.previousElementSibling;
  new Set([product, eyebrow].filter((el) => el?.matches(`p, ${HEADINGS}`))).forEach(decorateEyebrow);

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
