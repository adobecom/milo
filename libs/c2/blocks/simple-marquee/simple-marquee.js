import { createTag, getFederatedUrl } from '../../../utils/utils.js';
import { decorateBlockBg, decorateBlockText, decorateButtons, decorateViewportContent } from '../../../utils/decorate.js';

const HEADINGS = 'h1, h2, h3, h4, h5, h6';
const PRICE = '[is="inline-price"], mas-field[field="prices"]';
const MAS_CTAS = 'mas-field[field^="ctas"]';
// Commerce elements can still be empty while their prices/fields resolve.
const COMMERCE = 'mas-field, [is="inline-price"], .con-button, a[data-wcs-osi]';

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
  const items = [...cell.children].filter((child) => child.matches(`.action-area, ${COMMERCE}`)
    || !!child.querySelector(COMMERCE) || hasContent(child));
  if (!items.length) return null;

  items.forEach((item) => {
    if (item.matches(`.action-area, ${MAS_CTAS}`)) return;
    stripTypeClasses(item);
    const isPrice = item.matches(`${PRICE}, :has(${PRICE})`);
    item.classList.add(isPrice ? 'simple-marquee-price' : 'simple-marquee-widget-text');
  });
  return createTag('div', { class: 'simple-marquee-widget' }, items);
}

function decorateCopy(copy) {
  const headings = copy.querySelectorAll(HEADINGS);
  const [eyebrowHeading, title] = headings.length > 1 ? headings : [null, headings[0]];
  decorateBlockText(copy, { heading: '1', body: 'md', button: 'md' });
  copy.classList.add('simple-marquee-copy');
  if (!title) return;

  title.classList.add('simple-marquee-title');
  const children = [...copy.children];
  const beforeTitle = children.slice(0, children.indexOf(title));
  // Product lockup (icon + name) and the eyebrow above the title both render as eyebrows.
  const product = beforeTitle.find((child) => child.matches('p') && child.querySelector('picture, img'));
  const eyebrow = eyebrowHeading ?? title.previousElementSibling;
  new Set([product, eyebrow].filter((el) => el?.matches(`p, ${HEADINGS}`))).forEach(decorateEyebrow);

  children.slice(children.indexOf(title) + 1)
    .filter((child) => !child.classList.contains('action-area'))
    .forEach((child) => child.classList.add('simple-marquee-body'));
}

function decorateBackground(block, bg) {
  if (!hasContent(bg)) return null;
  decorateBlockBg(block, bg, { className: 'simple-marquee-background' });
  if (bg.classList.contains('simple-marquee-background')) return bg;
  if (!block.style.background) return null;
  const colorBg = createTag('div', { class: 'simple-marquee-background', style: `background: ${block.style.background}` });
  block.style.removeProperty('background');
  return colorBg;
}

// Rows: [copy | background], [widget]
function decorate(block) {
  const [copyRow, widgetRow] = block.children;
  const [copy, bgCell] = copyRow?.children ?? [];
  if (!copy) return;
  const widgetCell = widgetRow?.children[0];

  decorateCopy(copy);
  const widget = widgetCell ? decorateWidget(widgetCell) : null;
  const foreground = createTag('div', { class: 'simple-marquee-foreground container' }, [copy, widget].filter(Boolean));
  const background = decorateBackground(block, bgCell);
  block.replaceChildren(...[background, foreground].filter(Boolean));
  block.querySelectorAll('video:not([controls])').forEach((video) => video.setAttribute('tabindex', '-1'));
}

export default function init(el) {
  decorateViewportContent(el, decorate);
}
