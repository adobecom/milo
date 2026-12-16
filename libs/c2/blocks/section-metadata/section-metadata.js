import { handleFocalpoint, decoratePictures } from '../../../utils/decorate.js';
import { createTag } from '../../../utils/utils.js';

const mediaQueries = {
  mobile: window.matchMedia('(width < 768px)'),
  tablet: window.matchMedia('(768px <= width < 1280px)'),
};

const VIEWPORT_CLASSES = ['mobile-only', 'tablet-only', 'desktop-only'];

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

  const binaryVP = [['mobile-only'], ['tablet-only', 'desktop-only']];
  const allVP = VIEWPORT_CLASSES.map((vp) => [vp]);
  const viewports = items.length === 2 ? binaryVP : allVP;

  const bgContainer = createTag('div', { class: 'section-background' });

  items.forEach((item, i) => {
    if (item.type === 'video') {
      if (items.length > 1 && i < viewports.length) {
        item.value.classList.add(...viewports[i]);
      }
      bgContainer.append(item.value);
    } else if (item.type === 'image') {
      if (items.length > 1 && i < viewports.length) {
        item.value.classList.add(...viewports[i]);
      }
      handleFocalpoint(item.value, item.el);
      bgContainer.append(item.value);
    } else if (item.type === 'color') {
      const colorDiv = createTag('div');
      if (items.length > 1 && i < viewports.length) {
        colorDiv.classList.add(...viewports[i]);
      }
      colorDiv.style.background = item.value;
      bgContainer.append(colorDiv);
    }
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
    VIEWPORT_CLASSES.filter((vp) => container?.classList.contains(vp))
      .forEach((vp) => control.classList.add(vp));
    host.append(control);
  });
}

export async function handleStyle(text, section) {
  if (!text || !section) return;

  const styleSets = text.filter(Boolean).map((styleText) => (
    styleText.split(', ').map((style) => style.replaceAll(' ', '-'))
  ));

  if (styleSets.length === 0) return;

  // Single style set - apply statically (backward compatibility)
  if (styleSets.length === 1) {
    const styles = styleSets[0];
    section.classList.add(...styles);

    return;
  }

  // Multiple style sets - apply based on viewport
  const applyStyles = () => {
    let activeIndex = 0;

    if (styleSets.length === 2) {
      // Binary: mobile | tablet+desktop
      activeIndex = mediaQueries.mobile.matches ? 0 : 1;
    } else if (styleSets.length >= 3) {
      // Full: mobile | tablet | desktop
      if (mediaQueries.mobile.matches) {
        activeIndex = 0;
      } else if (mediaQueries.tablet.matches) {
        activeIndex = 1;
      } else {
        activeIndex = 2;
      }
    }

    // Remove all style classes from all sets
    styleSets.forEach((styleSet) => {
      section.classList.remove(...styleSet);
    });

    // Apply active style set
    const activeStyles = styleSets[activeIndex];
    section.classList.add(...activeStyles);
  };

  // Apply initial styles
  applyStyles();

  // Add listeners for viewport changes
  Object.keys(mediaQueries).forEach((key) => {
    mediaQueries[key].addEventListener('change', applyStyles);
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

  const applySpans = (rows) => {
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
  };

  // Single set — apply statically
  if (spanSets.length === 1) {
    applySpans(spanSets[0]);
    return;
  }

  // Multiple sets — apply based on viewport
  const applyForViewport = () => {
    let activeIndex = 0;

    if (spanSets.length === 2) {
      activeIndex = mediaQueries.mobile.matches ? 0 : 1;
    } else if (spanSets.length >= 3) {
      if (mediaQueries.mobile.matches) {
        activeIndex = 0;
      } else if (mediaQueries.tablet.matches) {
        activeIndex = 1;
      } else {
        activeIndex = 2;
      }
    }

    applySpans(spanSets[activeIndex]);
  };

  applyForViewport();

  Object.keys(mediaQueries).forEach((key) => {
    mediaQueries[key].addEventListener('change', applyForViewport);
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

const SHOW_MORE_SKIP = '.section-metadata, .section-background, .background-controls, .show-more';

/**
 * `show-more | <count>` (+ optional `show-more-label | <text>`): shows the first <count> blocks of
 * the section (e.g. the cards of a grid) and a button that reveals the rest. Blocks added later,
 * such as the cards of inline fragments, are hidden too until the button is used.
 */
/**
 * The blocks show-more counts: the repeated block of the section (e.g. its cards), so a heading
 * block before them is not one of the N.
 */
function showMoreItems(section) {
  const blocks = [...section.children].filter((el) => !el.matches(SHOW_MORE_SKIP));
  const counts = new Map();
  blocks.forEach((el) => counts.set(el.classList[0], (counts.get(el.classList[0]) || 0) + 1));
  const [repeated] = [...counts.entries()].sort((x, y) => y[1] - x[1])[0] || [];
  return blocks.filter((el) => el.classList[0] === repeated);
}

export function handleShowMore(metadata, section) {
  const count = parseInt(metadata['show-more']?.text?.[0], 10);
  if (!section || !Number.isInteger(count) || count < 1) return;
  const label = metadata['show-more-label']?.content?.[0]?.textContent.trim() || 'Show more';
  // show-more-step: how many more each click shows (default: all the rest at once)
  const stepValue = parseInt(metadata['show-more-step']?.text?.[0], 10);
  const step = Number.isInteger(stepValue) && stepValue > 0 ? stepValue : Infinity;
  const items = () => showMoreItems(section);
  // a stable id (the section's position on the page) for aria-controls and analytics
  if (!section.id) section.id = `show-more-section-${[...document.querySelectorAll('.section')].indexOf(section) + 1}`;
  const button = createTag('button', { type: 'button', class: 'con-button outline button-md', 'aria-controls': section.id }, label);
  const status = createTag('span', { class: 'show-more-status', role: 'status' });
  const wrap = createTag('div', { class: 'show-more' }, [button, status]);
  section.append(wrap);
  let shown = count;

  const update = () => {
    const all = items();
    all.forEach((el, i) => el.classList.toggle('show-more-hidden', i >= shown));
    wrap.hidden = all.length <= shown;
  };
  const observer = new MutationObserver(update);
  observer.observe(section, { childList: true });
  update();

  button.addEventListener('click', () => {
    const before = shown;
    shown += step;
    const all = items();
    if (shown >= all.length) {
      observer.disconnect();
      all.forEach((el) => el.classList.remove('show-more-hidden'));
      // the button goes; the status stays (taking no space) to announce the full list
      button.remove();
      wrap.classList.add('show-more-done');
      status.textContent = `Showing all ${all.length}`;
    } else {
      update();
      status.textContent = `Showing ${shown} of ${all.length}`;
    }
    const first = all[before];
    if (!first) return;
    const target = first.querySelector('a[href], button') || first;
    if (target === first) target.setAttribute('tabindex', '-1');
    target.focus();
  });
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
  if (metadata['show-more']) handleShowMore(metadata, section);
  handleStickyFocus(section);
  if (section?.matches('.bento.stack-mobile')) handleBentoStack(section);
}
