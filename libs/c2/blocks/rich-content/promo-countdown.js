import { createTag, getConfig, getMetadata } from '../../../utils/utils.js';

const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})?$/;
const MAX_WINDOW_MS = 99 * 24 * 60 * 60 * 1000;
const ONE_SECOND_MS = 1000;
const CDT_ANNOUNCE_MINUTES = [5];

function parseDateTime(value) {
  const trimmed = value?.trim() ?? '';
  if (!ISO_DATETIME_RE.test(trimmed)) return null;
  const ms = Date.parse(trimmed);
  return Number.isNaN(ms) ? null : ms;
}

export function parseCountdownRange(raw) {
  if (!raw) return null;
  const parts = raw.split(',');
  if (parts.length !== 2) return null;
  const start = parseDateTime(parts[0]);
  const end = parseDateTime(parts[1]);
  if (start === null || end === null || start > end) return null;
  if (end - start > MAX_WINDOW_MS) return null;
  return { start, end };
}

function pad(n) {
  return String(n).padStart(2, '0');
}

export function formatCountdownTime(diffMs) {
  const totalSeconds = Math.max(0, Math.floor(diffMs / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${pad(days)}:${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function formatCoarseRemaining(diffMs) {
  const totalSeconds = Math.max(0, Math.floor(diffMs / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor(totalSeconds / 60);
  if (days >= 1) return `${days} ${days === 1 ? 'day' : 'days'}`;
  if (hours >= 1) return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  if (minutes >= 1) return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  return `${totalSeconds} ${totalSeconds === 1 ? 'second' : 'seconds'}`;
}

function resolveNow() {
  let isProd = true;
  try {
    isProd = getConfig()?.env?.name === 'prod';
  } catch {
    isProd = true;
  }
  if (isProd) return Date.now();
  const instantStr = new URL(window.location.href).searchParams.get('instant');
  if (!instantStr) return Date.now();
  return parseDateTime(instantStr) ?? Date.now();
}

function startTimer(container, endTime, baseNow, render, onEnd) {
  const wallStart = Date.now();
  let intervalId;

  const stop = () => clearInterval(intervalId);
  const tick = () => {
    if (!container.isConnected) {
      stop();
      return;
    }
    const diff = endTime - (baseNow + (Date.now() - wallStart));
    if (diff <= 0) {
      stop();
      onEnd();
      return;
    }
    render(diff);
  };

  tick();
  intervalId = setInterval(tick, ONE_SECOND_MS);
  return stop;
}

function findPromoIcon(container) {
  return container.querySelector(
    ':scope > .promo-bar-icon, :scope > .promo-bar-icons, :scope > mas-mnemonic, :scope > p:is(.eyebrow, :has(> picture:only-child, > img:only-child))',
  );
}

/**
 * Mounts a compact DD:HH:MM:SS countdown pill inside a Section 0 promo bar,
 * matching adobecom/federal's CountdownTimer component 1:1.
 */
export default function initPromoCountdown(el, rangeStr) {
  if (!el || el.querySelector('.promo-cdt')) return null;

  const rawRange = rangeStr || el.dataset.promoCountdown || getMetadata('gnav-promo-countdown');
  const range = parseCountdownRange(rawRange);
  if (!range) return null;

  const now = resolveNow();
  if (now < range.start || now > range.end) return null;

  const isMaximized = el.classList.contains('maximized') || el.classList.contains('maximized-release');
  const productRow = isMaximized ? el.querySelector('.promo-product-row') : null;
  const productName = productRow?.querySelector(':scope > .promo-bar-product') ?? null;
  const slotContainer = productRow ?? el.querySelector('.foreground .content');
  if (!slotContainer) return null;

  const insertBeforeEl = productName
    ?? slotContainer.querySelector(':scope > :not(.promo-bar-icon, .promo-bar-icons, .action-area, mas-mnemonic, p:has(> picture:only-child, > img:only-child))');

  const visualEl = createTag('span', { class: 'promo-cdt-visual', 'aria-hidden': 'true' });
  const srEl = createTag('span', { class: 'promo-cdt-sr' });
  const cdtEl = createTag('div', { class: 'promo-cdt heading-6', role: 'timer' }, [visualEl, srEl]);
  if (el.classList.contains('dark')) cdtEl.classList.add('promo-cdt--dark');

  const wrapper = createTag('div', { class: 'promo-icon-cdt' });
  const iconEl = findPromoIcon(slotContainer);
  if (iconEl) wrapper.append(iconEl);
  wrapper.append(cdtEl);

  if (insertBeforeEl) insertBeforeEl.before(wrapper);
  else slotContainer.prepend(wrapper);

  if (productName) productName.hidden = true;

  const promoText = (
    el.querySelector('.promo-bar-headline')?.textContent
    ?? insertBeforeEl?.textContent
    ?? ''
  ).trim();
  const liveEl = createTag('div', {
    class: 'promo-cdt-sr promo-cdt-live',
    'aria-live': 'polite',
    'aria-atomic': 'true',
  });
  slotContainer.append(liveEl);

  const withPromo = (msg) => (promoText ? `${promoText} ${msg}` : msg);
  const thresholdsMs = CDT_ANNOUNCE_MINUTES.map((m) => m * 60000);
  let nextThreshold = thresholdsMs.findIndex((ms) => ms < range.end - now);
  if (nextThreshold === -1) nextThreshold = thresholdsMs.length;

  return startTimer(
    cdtEl,
    range.end,
    now,
    (diff) => {
      visualEl.textContent = formatCountdownTime(diff);
      srEl.textContent = `Ends in ${formatCoarseRemaining(diff)}`;
      while (nextThreshold < thresholdsMs.length && diff <= thresholdsMs[nextThreshold]) {
        liveEl.textContent = withPromo(`Ends in ${formatCoarseRemaining(thresholdsMs[nextThreshold])}`);
        nextThreshold += 1;
      }
    },
    () => {
      liveEl.textContent = withPromo('has ended');
      if (iconEl) wrapper.before(iconEl);
      wrapper.remove();
      if (productName) productName.hidden = false;
    },
  );
}
