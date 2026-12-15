import { decorateBlockText, decorateViewportContent } from '../../../utils/decorate.js';
import { createTag } from '../../../utils/utils.js';
import createCountdown, { parseRanges } from '../../utils/countdown.js';
import createCountdownTimer, { getCountdownLabels } from '../../utils/countdown-timer.js';

const TEXT_CONFIG = { heading: '4', body: 'md' };
let idCount = 0;

const nextId = (prefix) => {
  idCount += 1;
  return `${prefix}-${idCount}`;
};

function decorateHeading(heading, nodesBefore) {
  heading.id ||= nextId('promo-heading');
  const picture = heading.querySelector('picture')
    ?? nodesBefore.map((node) => (node.matches('picture') ? node : node.querySelector('picture')))
      .find(Boolean);
  if (!picture) return;
  const holder = picture.parentElement;
  // The space keeps the logo alt and heading text as separate words in the accessible name
  heading.prepend(createTag('span', { class: 'promo-logo' }, picture), ' ');
  const isEmpty = !holder.textContent.trim() && !holder.children.length;
  if (isEmpty && !heading.contains(holder)) holder.remove();
}

function decorateCtas(callout, heading) {
  if (!heading) return;
  callout.querySelectorAll('a').forEach((link) => {
    // Label from the visible text span so automated-aria's aria-label can't leak into the name
    const text = createTag('span', { id: nextId('promo-cta') }, [...link.childNodes]);
    link.append(text);
    link.setAttribute('aria-labelledby', `${text.id} ${heading.id}`);
  });
}

function decorateContent(row) {
  decorateBlockText(row, TEXT_CONFIG);
  const nodes = [...row.children].flatMap((cell) => [...cell.children]);
  const headingIndex = nodes.findIndex((node) => /^H[1-6]$/.test(node.nodeName));
  const heading = nodes[headingIndex];
  const content = createTag('div', { class: 'promo-content' });
  const callout = createTag('div', { class: 'promo-callout' });

  if (heading) {
    const nodesBefore = nodes.slice(0, headingIndex);
    decorateHeading(heading, nodesBefore);
    const headingGroup = createTag('div', { class: 'promo-heading-group' });
    headingGroup.append(...nodesBefore.filter((node) => node.isConnected), heading);
    content.append(headingGroup);
  }
  callout.append(...nodes.slice(headingIndex + 1));
  decorateCtas(callout, heading);
  if (callout.children.length) content.append(callout);
  return content;
}

function addTimer(content, countdown, labels) {
  let callout = content.querySelector('.promo-callout');
  if (!callout) callout = createTag('div', { class: 'promo-callout' }, null, { parent: content });
  let actions = callout.querySelector('.promo-actions');
  if (!actions) {
    const actionArea = [callout.querySelector('.action-area')].filter(Boolean);
    actions = createTag('div', { class: 'promo-actions' }, actionArea, { parent: callout });
  }
  const timer = createCountdownTimer(countdown, labels, 'promo-timer heading-6');
  actions.prepend(timer.el);
  return timer;
}

function decorate(block, state) {
  const [main, live] = [...block.children].map(decorateContent);
  const card = createTag('div', { class: 'promo-card' });
  if (main) card.append(main);
  live?.classList.add('live');
  state.views.push({ card, main, live });
  block.replaceChildren(card);
}

async function startCountdown(el, state, ranges) {
  state.labels ??= getCountdownLabels();
  const labels = await state.labels;
  state.countdown?.stop();
  state.timers.forEach(({ el: timer, destroy }) => { destroy(); timer.remove(); });
  const countdown = createCountdown(ranges);
  const views = state.views.filter(({ main }) => main);
  state.countdown = countdown;
  state.timers = views.map(({ card, main, live }) => {
    if (live) card.append(live);
    return addTimer(main, countdown, labels);
  });
  let wasConnected = false;
  countdown.subscribe(({ status }) => {
    // Stop once the block is removed from the page
    if (el.isConnected) wasConnected = true;
    else if (wasConnected) {
      countdown.stop();
      return;
    }
    el.classList.toggle('has-timer', status === 'running');
    // Per card, since viewports without live content keep their main content
    views.forEach(({ card, live }) => card.classList.toggle('is-live', status === 'ended' && !!live));
  });
  countdown.start();
}

function parseDates(dates) {
  const ranges = parseRanges(dates);
  if (!ranges) {
    window.lana?.log(`Invalid promo countdown: ${dates}`, { tags: 'promo', severity: 'warning' });
  }
  return ranges;
}

// On C2 pages merch.js sends a MAS fragment's cdtStart/cdtEnd as `milo:mas-countdown`
// instead of adding the C1 timer; these dates win over page sources.
function watchMasCountdown(el, state) {
  const applyMasDates = (dates) => {
    if (!dates || dates === state.masDates) return;
    const ranges = parseDates(dates);
    if (!ranges) return;
    state.masDates = dates;
    startCountdown(el, state, ranges);
  };
  el.addEventListener('milo:mas-countdown', ({ detail: { dates } }) => applyMasDates(dates));
  // Fields inside the block load before its init, so their event has usually fired already
  const readyDates = el.querySelector('mas-field[data-countdown-dates]')?.dataset.countdownDates;
  if (readyDates) applyMasDates(readyDates);
}

function watchParallax(el) {
  if (!el.classList.contains('parallax')) return;
  const update = () => {
    // Layout position, so the parallax translate doesn't move the measurement
    let top = 0;
    for (let node = el; node; node = node.offsetParent) top += node.offsetTop;
    el.classList.toggle('below-fold', top > window.innerHeight);
  };
  // Sections are hidden while decorating, so measure on the first scroll, then on resize
  window.addEventListener('scroll', update, { once: true, passive: true });
  window.addEventListener('resize', update, { passive: true });
}

// The promo overlays the next section, so push that section's content down by the part of the
// promo below the seam, then keep its authored top spacing on top of that
function clearNextSection(el) {
  const section = el.closest('.section');
  const next = section?.nextElementSibling;
  if (!next) return;
  let height = 0;
  const update = () => {
    const overlap = height + el.offsetTop - section.offsetHeight;
    next.style.removeProperty('padding-block-start');
    if (overlap <= 0) return;
    const authored = parseFloat(getComputedStyle(next).paddingBlockStart) || 0;
    next.style.paddingBlockStart = `${overlap + authored}px`;
  };
  new ResizeObserver(([entry]) => {
    height = entry.borderBoxSize[0].blockSize;
    update();
  }).observe(el);
  // The next section's spacing class is added when its section-metadata decorates, often later
  new MutationObserver(update).observe(next, { attributeFilter: ['class'] });
}

export default async function init(el) {
  const state = { views: [], timers: [], countdown: null, masDates: null };
  decorateViewportContent(el, (block) => decorate(block, state));
  watchParallax(el);
  if (el.classList.contains('parallax')) clearNextSection(el);
  watchMasCountdown(el, state);
  if (!el.classList.contains('countdown-timer')) return;
  const { getCountdownDates } = await import('../../../features/personalization/promo-utils.js');
  const dates = getCountdownDates();
  if (!dates) return;
  const ranges = parseDates(dates);
  if (ranges && !state.masDates) await startCountdown(el, state, ranges);
}
