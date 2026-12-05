import { createTag } from '../../../utils/utils.js';
import {
  parseViewportContent,
  VIEWPORT_QUERIES,
  syncPausePlayIcon,
  USER_PAUSED_ATTR,
} from '../../../utils/decorate.js';
import createCarousel from '../../../utils/carousel.js';

const ARROW = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="m8 4 6 6-6 6M14 10H3" stroke="currentColor" stroke-width="1.5"/></svg>';
const FOCUSABLE = 'a[href], button, input, select, textarea, summary, iframe, [controls], [tabindex], [contenteditable]';
const DEFAULT_LABELS = {
  'previous label': 'Previous slide',
  'next label': 'Next slide',
  'slide label': 'Slide {index} of {total}',
  'position label': 'Slides {start}-{end} of {total}',
  'carousel description': 'carousel',
  'slide description': 'slide',
};
let carouselCount = 0;
const format = (template, values) => template.replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match);

function visibleCount(variants) {
  const counts = variants.filter((name) => name.startsWith('show-'));
  if (counts.some((name) => !/^show-[1-6]$/.test(name))) {
    throw new Error('Content Carousel supports show-1 through show-6.');
  }
  return Number(counts.at(-1)?.slice(5) || 1);
}

function readConfig(block) {
  const [first, ...rows] = [...block.children];
  const key = first?.children[0]?.textContent.trim();
  const label = first?.children[1]?.textContent.trim();
  if (!key || !label) throw new Error('Content Carousel requires a key and an accessible label.');
  const labels = { ...DEFAULT_LABELS };
  rows.forEach((row) => {
    const name = row.children[0]?.textContent.trim().toLowerCase();
    const value = row.children[1]?.textContent.trim();
    if (!Object.keys(DEFAULT_LABELS).includes(name) || !value) {
      throw new Error(`Invalid Content Carousel label: ${name}`);
    }
    labels[name] = value;
  });
  return { key, label, labels };
}

export default function init(el) {
  if (!el.closest('.section')) throw new Error('Content Carousel must be inside a section.');
  const baseClasses = [...el.classList];
  const viewports = parseViewportContent(el);
  const configs = viewports.hasViewportVariations
    ? Object.entries(viewports.content).map(([viewport, { container, variants }]) => (
      { viewport, variants, ...readConfig(container) }
    ))
    : [{ variants: [], ...readConfig(el) }];
  const { key } = configs[0];
  if (configs.some((config) => config.key !== key)) {
    throw new Error('Content Carousel must use the same key in every viewport.');
  }
  configs.forEach((config) => {
    config.visible = visibleCount([...baseClasses, ...config.variants]);
  });
  const queries = viewports.hasViewportVariations
    && VIEWPORT_QUERIES[configs.map(({ viewport: name }) => name).join('-')];
  if (viewports.hasViewportVariations && !queries) {
    throw new Error('Content Carousel requires a supported C2 viewport combination.');
  }
  const area = el.closest('.fragment') || document;
  const sections = [...area.querySelectorAll('.section-metadata > div > div:first-child')]
    .filter((cell) => cell.textContent === 'carousel' && cell.nextElementSibling?.textContent === key)
    .map((cell) => cell.closest('.section'));
  if (!sections.length || sections.some((section) => section.contains(el))) {
    throw new Error(`Content Carousel "${key}" needs separate matching slide sections.`);
  }

  const controller = new AbortController();
  const { signal } = controller;
  const tabletUp = window.matchMedia(VIEWPORT_QUERIES['mobile-tablet'].tablet);
  const viewport = createTag('div', { class: 'content-carousel-viewport' });
  const track = createTag('div', { class: 'content-carousel-track', role: 'group' });
  carouselCount += 1;
  const id = `content-carousel-${carouselCount}`;
  const slides = sections.map((section, i) => {
    const slot = createTag('div', {
      class: 'content-carousel-slide',
      id: `${id}-${i + 1}`,
      'data-carousel-slide': '',
      role: 'group',
    });
    slot.append(section);
    return slot;
  });
  track.append(...slides);
  viewport.append(track);
  const controls = createTag('div', { class: 'content-carousel-controls' });
  const previous = createTag('button', { type: 'button', class: 'content-carousel-previous' }, ARROW);
  const next = createTag('button', { type: 'button', class: 'content-carousel-next' }, ARROW);
  controls.append(previous, next);
  const status = createTag('div', { class: 'sr-only', 'aria-live': 'polite', 'aria-atomic': 'true' });
  el.replaceChildren(viewport, controls, status);
  el.setAttribute('role', 'region');
  let labels;
  let activeSlides = [];
  let wrapped = false;
  const carousel = createCarousel({
    track,
    slides,
    onPause: (video, wasPlaying) => {
      // Prevent the shared autoplay handlers from restarting a carousel-paused video.
      video.setAttribute(USER_PAUSED_ATTR, '');
      if (wasPlaying) syncPausePlayIcon(video);
    },
    onChange: ({ start, end, total, navigable, announce }) => {
      controls.hidden = !navigable;
      wrapped = end <= start;
      const count = wrapped ? total - start + end : end - start;
      activeSlides = Array.from({ length: count }, (_, i) => slides[(start + i) % total]);
      track.setAttribute('aria-owns', activeSlides.map((slide) => slide.id).join(' '));
      if (announce) {
        status.textContent = wrapped
          ? activeSlides.map((slide) => slide.getAttribute('aria-label')).join(', ')
          : format(labels['position label'], { start: start + 1, end, total });
      }
    },
  });
  previous.addEventListener('click', carousel.previous, { signal });
  next.addEventListener('click', carousel.next, { signal });
  el.addEventListener('keydown', (event) => {
    if (!wrapped || event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
    const focusable = activeSlides.flatMap((slide) => [...slide.querySelectorAll(FOCUSABLE)])
      .filter((element) => element.tabIndex >= 0 && !element.matches(':disabled')
        && !element.closest('[inert]') && element.getClientRects().length
        && getComputedStyle(element).visibility !== 'hidden');
    let target;
    if (event.target === track && !event.shiftKey) [target] = focusable;
    else if (event.target === previous && event.shiftKey) target = focusable.at(-1);
    else {
      const position = focusable.indexOf(event.target);
      if (position < 0) return;
      target = focusable[position + (event.shiftKey ? -1 : 1)]
        || (event.shiftKey ? track : previous);
    }
    if (target) { event.preventDefault(); target.focus(); }
  }, { signal });
  let currentConfig;
  const apply = (config) => {
    currentConfig = config;
    labels = config.labels;
    if (viewports.hasViewportVariations) {
      el.classList.remove(...viewports.allVariants);
      el.classList.add(...config.variants);
    }
    el.setAttribute('aria-label', config.label);
    el.setAttribute('aria-roledescription', labels['carousel description']);
    track.setAttribute('aria-label', config.label);
    previous.setAttribute('aria-label', labels['previous label']);
    next.setAttribute('aria-label', labels['next label']);
    slides.forEach((slide, i) => {
      slide.setAttribute('aria-label', format(labels['slide label'], { index: i + 1, total: slides.length }));
      slide.setAttribute('aria-roledescription', labels['slide description']);
    });
    carousel.refresh({
      visible: tabletUp.matches ? config.visible : 1,
      page: el.classList.contains('advance-page'),
    });
  };
  if (viewports.hasViewportVariations) {
    configs.forEach((config) => {
      const mq = window.matchMedia(queries[config.viewport]);
      if (mq.matches) apply(config);
      mq.addEventListener('change', () => { if (mq.matches) apply(config); }, { signal });
    });
  } else apply(configs[0]);
  tabletUp.addEventListener('change', () => apply(currentConfig), { signal });
  return {
    ...carousel,
    destroy: () => { controller.abort(); carousel.destroy(); },
  };
}
