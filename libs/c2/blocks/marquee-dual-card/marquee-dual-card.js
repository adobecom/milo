import { createTag } from '../../../utils/utils.js';
import { decorateBlockBg, decorateBlockText, decorateViewportContent } from '../../../utils/decorate.js';

function buildCard(row, secondary) {
  const [content, background] = row.children;
  const card = createTag('div', { class: `marquee-dual-card-card${secondary ? ' marquee-dual-card-secondary dark' : ''}` });
  content.classList.add('marquee-dual-card-copy');
  decorateBlockText(content, { heading: '6', body: 'md', button: 'md' });
  const icon = content.querySelector(':scope > p:has(img)');
  if (icon) {
    const label = icon.nextElementSibling;
    const lockup = createTag('div', { class: 'marquee-dual-card-lockup' });
    lockup.append(icon);
    if (label?.matches('p:not(.action-area)')) lockup.append(label);
    content.prepend(lockup);
  }
  const features = content.querySelector('ul, ol');
  if (features) {
    features.classList.add('marquee-dual-card-features');
    features.classList.replace('body-md', 'body-sm');
    features.previousElementSibling?.classList.add('marquee-dual-card-feature-label');
  }
  if (secondary) {
    content.querySelector('.con-button.blue')?.classList.replace('blue', 'fill');
  }
  card.append(content);
  decorateBlockBg(card, background);

  // EDS emits a rowspan's following media cell as a separate one-cell row.
  const mediaRow = row.nextElementSibling;
  if (mediaRow?.children.length === 1) {
    const media = mediaRow.firstElementChild;
    media.classList.add('marquee-dual-card-artwork');
    card.prepend(media);
  }
  return card;
}

function decorate(block) {
  const [heroRow, primaryRow, secondaryRow, ...footerRows] = [...block.children]
    .filter((row) => row.children.length > 1);
  if (!heroRow || !primaryRow || !secondaryRow) {
    throw new Error('marquee-dual-card requires an introduction row and two card rows.');
  }
  const [hero, background] = heroRow.children;
  hero.classList.add('marquee-dual-card-intro');
  decorateBlockText(hero, { heading: '2', body: 'md', button: 'md' });
  decorateBlockBg(block, background);
  const cards = createTag('div', { class: 'marquee-dual-card-cards' });
  cards.append(buildCard(primaryRow, false), buildCard(secondaryRow, true));

  const footer = createTag('div', { class: 'marquee-dual-card-footer body-md' });
  footerRows.forEach((row) => footer.append(...row.firstElementChild.childNodes));
  block.replaceChildren(hero, cards);
  if (footer.hasChildNodes()) block.append(footer);
}

export default function init(el) {
  el.classList.add('container');
  decorateViewportContent(el, decorate);
}
