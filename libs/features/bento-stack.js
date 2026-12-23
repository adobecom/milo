import { fitsInViewport } from '../utils/viewport-fit.js';
import { onGnavHeightChange } from '../c2/blocks/global-navigation/global-navigation.js';

const MOBILE = '(width < 768px)';

export function getCards(section) {
  return [...section.querySelectorAll(':scope > .explore-card')];
}

// Natural-height element per card: the content box is not slot-height-locked
// so reading its offsetHeight is transform-agnostic and loop-free to observe.
function naturalEl(card) {
  return card.querySelector('.explore-card-content') || card;
}

export function maxCardHeight(cards) {
  return cards.reduce((max, card) => Math.max(max, naturalEl(card).offsetHeight), 0);
}

function setIndices(section, cards) {
  section.style.setProperty('--slides', cards.length);
  cards.forEach((card, i) => card.style.setProperty('--card-idx', i));
}

function measure(section, cards) {
  // Clear the imposed height first so offsetHeight reads each card's NATURAL height.
  // The offsetHeight read below forces a synchronous reflow, so the natural value is current.
  section.style.removeProperty('--card-height');
  const max = maxCardHeight(cards);
  if (max) section.style.setProperty('--card-height', `${Math.round(max)}px`);

  const title = section.querySelector(':scope > .rich-content');
  if (title) section.style.setProperty('--title-height', `${Math.round(title.offsetHeight)}px`);

  // The nav's bottom edge includes a promo pinned above it.
  const gnav = document.querySelector('header.global-navigation nav');
  const bottom = gnav?.getBoundingClientRect().bottom;
  if (bottom > 0) section.style.setProperty('--gnav-offset', `${Math.round(bottom)}px`);

  // Stacked cards pin at --card-front-y; if the tallest card can't fit below that, part of
  // it is never visible (e.g. 200%+ zoom, short windows), so use the static layout instead.
  const pinTop = parseFloat(getComputedStyle(cards[0]).top) || 0;
  section.classList.toggle('bento-stack-static', !fitsInViewport(max, pinTop));
}

function clearMeasurements(section) {
  section.style.removeProperty('--card-height');
  section.style.removeProperty('--title-height');
  section.style.removeProperty('--gnav-offset');
  section.classList.remove('bento-stack-static');
}

export function contentReady(cards) {
  return cards.every((card) => card.querySelector('.explore-card-content'));
}

// Sibling blocks (e.g. explore-card) decorate in parallel with this module's own
// (lazy-imported) load, so a card's content wrapper may not exist yet on first run —
// wait for it (bounded, so a malformed card can't stall the feature forever) rather
// than measuring the raw, undecorated card and locking that height in permanently.
export function whenReady(cards, cb, deadline = performance.now() + 1000) {
  if (contentReady(cards) || performance.now() >= deadline) {
    cb();
    return;
  }
  requestAnimationFrame(() => whenReady(cards, cb, deadline));
}

export default function initBentoStack(section) {
  const cards = getCards(section);
  if (!cards.length || section.classList.contains('bento-stack-ready')) return;

  whenReady(cards, () => {
    setIndices(section, cards);
    // If this module fails to load/run, the class is never added and the
    // bento degrades to its normal static layout
    section.classList.add('bento-stack-ready');

    const mq = window.matchMedia(MOBILE);
    let frame = 0;
    let measuring = false;
    let ro;
    let unsubscribe;
    const remeasure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        measuring = true;
        if (mq.matches) measure(section, cards);
        else clearMeasurements(section);
        requestAnimationFrame(() => { measuring = false; });
      });
    };
    const update = () => {
      // Self-heal: an MEP replaceInner() can detach this section and re-init on a
      // fresh one. Drop the orphaned observer + listener so they neither pin the
      // detached nodes nor keep firing on a dead section.
      if (!section.isConnected) {
        ro?.disconnect();
        unsubscribe?.();
        mq.removeEventListener('change', update);
        window.removeEventListener('resize', update);
        return;
      }
      // (clearing/setting --card-height resizes the observed content).
      if (measuring) return;
      remeasure();
    };

    update();

    ro = new ResizeObserver(update);
    cards.forEach((card) => ro.observe(naturalEl(card)));
    const title = section.querySelector(':scope > .rich-content');
    if (title) ro.observe(title);
    mq.addEventListener('change', update);
    // Viewport height can change without crossing the MOBILE breakpoint, so re-check the fit.
    window.addEventListener('resize', update);
    // Not gated by `measuring`: a nav change only moves the pin, so it can't loop.
    unsubscribe = onGnavHeightChange(() => (section.isConnected ? remeasure() : update()));
  });
}
