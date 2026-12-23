import { handleFocalpoint, decoratePictures } from '../../../utils/decorate.js';
import { createTag } from '../../../utils/utils.js';

const mediaQueries = {
  mobile: window.matchMedia('(width < 768px)'),
  tablet: window.matchMedia('(768px <= width < 1280px)'),
  'tablet-portrait': window.matchMedia('(768px <= width < 1024px)'),
  'tablet-landscape': window.matchMedia('(1024px <= width < 1280px)'),
  desktop: window.matchMedia('(width >= 1280px)'),
};

const isTabletSplit = (section) => !!section.querySelector(':scope > .section-metadata.tablet-split');

const getViewports = (count, split) => {
  if (count === 2) return [['mobile'], ['tablet', 'desktop']];
  if (count >= 4 && split) return [['mobile'], ['tablet-portrait'], ['tablet-landscape'], ['desktop']];
  return [['mobile'], ['tablet'], ['desktop']];
};

function applyPerViewport(sets, section, apply) {
  if (sets.length === 1) {
    apply(sets[0]);
    return;
  }
  const split = isTabletSplit(section);
  const viewports = getViewports(sets.length, split);
  const isActive = (vps) => vps.some((vp) => mediaQueries[vp].matches);
  const update = () => apply(sets[viewports.findIndex(isActive)]);
  update();
  // All viewports but desktop, so any viewport change fires; shared by rows to keep their order.
  const queries = split ? ['mobile', 'tablet-portrait', 'tablet-landscape'] : ['mobile', 'tablet'];
  queries.forEach((vp) => mediaQueries[vp].addEventListener('change', update));
}

export function handleBackground(div, section) {
  const items = div.background.content.map((el, i) => {
    const pic = el.querySelector('picture');
    const video = el.querySelector('.video-container');
    const text = div.background.text[i]?.trim();
    if (video) return { type: 'video', value: video, el };
    if (pic) return { type: 'image', value: pic, el };
    if (text) return { type: 'color', value: text };
    return null;
  }).filter(Boolean);

  if (items.length === 0) return;

  section.classList.add('has-background');

  const viewports = getViewports(items.length, isTabletSplit(section));
  const bgContainer = createTag('div', { class: 'section-background' });

  items.slice(0, viewports.length).forEach((item, i) => {
    const node = item.type === 'color' ? createTag('div') : item.value;
    if (items.length > 1) node.classList.add(...viewports[i].map((vp) => `${vp}-only`));
    if (item.type === 'image') handleFocalpoint(item.value, item.el);
    if (item.type === 'color') node.style.background = item.value;
    bgContainer.append(node);
  });

  section.insertAdjacentElement('afterbegin', bgContainer);
}

let backgroundVideoId = 0;

// Relocating the control out of its `.video-holder` breaks the ancestry the shared
// video handlers use, so re-link it to the video via `aria-controls`.
function handleBackgroundControls(section) {
  const host = section.querySelector(':scope > .background-controls');
  if (!host) return;

  section.querySelectorAll('.section-background .play-pause-button').forEach((control) => {
    const container = control.closest('.video-container');
    const video = container?.querySelector('video');
    if (video) {
      if (!video.id) {
        backgroundVideoId += 1;
        video.id = `background-video-${backgroundVideoId}`;
      }
      control.setAttribute('aria-controls', video.id);
    }
    // Carry the container's viewport classes onto the control so CSS can gate it.
    Object.keys(mediaQueries).map((vp) => `${vp}-only`)
      .filter((cls) => container?.classList.contains(cls))
      .forEach((cls) => control.classList.add(cls));
    host.append(control);
  });
}

// Style and layout rows share section classes; a resize removes only classes no row has active.
const styleRows = new WeakMap();

export async function handleStyle(text, section) {
  if (!text || !section) return;

  const styleSets = text.filter(Boolean).map((styleText) => (
    styleText.split(', ').map((style) => style.replaceAll(' ', '-'))
  ));

  if (styleSets.length === 0) return;

  if (!styleRows.has(section)) styleRows.set(section, []);
  const rows = styleRows.get(section);
  const row = { sets: styleSets, active: [] };
  rows.push(row);

  applyPerViewport(styleSets, section, (styles) => {
    row.active = styles;
    const active = rows.flatMap((r) => r.active);
    rows.flatMap((r) => r.sets.flat()).filter((cls) => !active.includes(cls))
      .forEach((cls) => section.classList.remove(cls));
    section.classList.add(...active);
  });
}

function handleMasonry(text, section) {
  const spanSets = text.filter(Boolean).map((entry) => (
    entry.split('\n').map((line) => line.trim().split(',').map((s) => s.trim() || 'span 4'))
  ));

  if (spanSets.length === 0) return;

  section.classList.add('masonry-layout');
  if (spanSets.length > 1) section.classList.add('masonry-responsive');
  const isStagger = section.className.includes('parallax-stagger-');
  const divs = [...section.querySelectorAll(":scope > div:not([class*='metadata']):not(.section-background)")];

  applyPerViewport(spanSets, section, (rows) => {
    const cards = rows.flatMap((row) => row.map((span, j) => ({
      span,
      index: isStagger ? ((j + 0.5) / row.length).toFixed(2) : undefined,
    })));

    divs.forEach((div, i) => {
      const { span = 'span 4', index } = cards[i] ?? {};
      div.classList.remove(...[...div.classList].filter((cls) => cls.startsWith('grid-')));
      div.classList.add(`grid-${span.replace(' ', '-')}`);
      if (index !== undefined) {
        div.style.setProperty('--parallax-stagger-index', index);
      }
    });
  });
}

function handleStickyFocus(section) {
  if (!section.classList.contains('parallax-move-up-fast')) return;

  section.addEventListener('focusin', ({ target }) => {
    // Blocks that keep their own focus in view opt out with data-no-focus-scroll.
    if (target.closest('[data-no-focus-scroll]')) return;
    setTimeout(() => { window.scrollTo({ top: 0, behavior: 'smooth' }); }, 0);
  });
}

function handleAnchor(anchor, section) {
  if (!anchor || !section) return;
  section.id = anchor.toLowerCase().trim().replaceAll(/\s+/g, '-');
  section.classList.add('section-anchor');
}

function handleImages(imageOptions, section) {
  decoratePictures(section, imageOptions);
}

function handleBentoStack(section) {
  import('../../../features/bento-stack.js')
    .then(({ default: initBentoStack }) => initBentoStack(section))
    .catch((e) => window.lana?.log(`bento-stack init failed: ${e}`, { tags: 'bento-stack', severity: 'info' }));
}

export const getMetadata = (el) => [...el.childNodes].reduce((rdx, row) => {
  if (row.children) {
    const key = row.children[0].textContent.trim().toLowerCase();
    const content = [...row.children].slice(1);
    const text = content.map((bp) => bp.textContent?.trim().toLowerCase());
    if (key && content) rdx[key] = { content, text };
  }
  return rdx;
}, {});

export default async function init(el) {
  const section = el.closest('.section');
  const metadata = getMetadata(el);
  if (metadata.style) await handleStyle(metadata.style.text, section);
  if (metadata.background) {
    handleBackground(metadata, section);
    handleBackgroundControls(section);
  }
  if (metadata.masonry) handleMasonry(metadata.masonry.text, section);
  if (metadata.anchor) handleAnchor(metadata.anchor.text[0], section);
  if (metadata.layout) handleStyle(metadata.layout.text, section);
  if (metadata.images) handleImages(metadata.images?.text[0], section);
  handleStickyFocus(section);
  if (section?.matches('.bento.stack-mobile')) handleBentoStack(section);
}
