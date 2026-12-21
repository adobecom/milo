import { createTag, getConfig, getMetadata } from '../../../utils/utils.js';
import { replaceKey } from '../../../features/placeholders.js';

const ISO_DATE_OR_DATETIME_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})?)?$/;
const MAX_WINDOW_MS = 99 * 24 * 60 * 60 * 1000;
const MAX_TIMEOUT_MS = 0x7FFFFFFF;
const ONE_SECOND_MS = 1000;
const CDT_ANNOUNCE_MINUTES = [5];

const DEFAULT_LABELS = {
  endsIn: 'Ends in',
  days: 'days',
  hours: 'hours',
  mins: 'minutes',
  secs: 'seconds',
  ended: 'has ended',
};

// Normalize date-only strings to local midnight so both offset-less forms share one timezone;
// values with an explicit Z or ±HH:MM offset keep their exact UTC instant.
function parseDateTime(value) {
  const trimmed = value?.trim() ?? '';
  if (!ISO_DATE_OR_DATETIME_RE.test(trimmed)) return null;
  const normalized = trimmed.length === 10 ? `${trimmed}T00:00:00` : trimmed;
  const ms = Date.parse(normalized);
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

export function formatCoarseRemaining(diffMs, labels = DEFAULT_LABELS) {
  const totalSeconds = Math.max(0, Math.floor(diffMs / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor(totalSeconds / 60);
  if (days >= 1) return `${days} ${labels.days}`;
  if (hours >= 1) return `${hours} ${labels.hours}`;
  if (minutes >= 1) return `${minutes} ${labels.mins}`;
  return `${totalSeconds} ${labels.secs}`;
}

async function resolveCdtLabels() {
  const keyMap = [
    ['endsIn', 'cdt-ends-in'],
    ['days', 'cdt-days'],
    ['hours', 'cdt-hours'],
    ['mins', 'cdt-mins'],
    ['secs', 'cdt-secs'],
  ];
  const resolved = { ...DEFAULT_LABELS };
  let config;
  try {
    config = getConfig();
  } catch {
    return resolved;
  }
  if (!config?.placeholders && !config?.locale?.contentRoot) return resolved;

  await Promise.all(keyMap.map(async ([prop, key]) => {
    try {
      const val = await replaceKey(key, config);
      if (val && val !== key.replaceAll('-', ' ')) resolved[prop] = val;
    } catch {
      // Keep default label when placeholders cannot be fetched.
    }
  }));
  return resolved;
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

function findPromoIcon(container) {
  return container.querySelector(
    ':scope > .promo-bar-icon, :scope > .promo-bar-icons, :scope > mas-mnemonic, :scope > p:is(.eyebrow, :has(> picture:only-child, > img:only-child))',
  );
}

function mountActiveCountdown(el, range, now) {
  const isMaximized = el.classList.contains('maximized') || el.classList.contains('maximized-release');
  const productRow = isMaximized ? el.querySelector('.promo-product-row') : null;
  const productName = productRow?.querySelector(':scope > .promo-bar-product') ?? null;
  const slotContainer = productRow ?? el.querySelector('.foreground .content');
  if (!slotContainer) return null;

  el.classList.add('has-promo-cdt');
  const existingSlot = slotContainer.querySelector(':scope > .promo-cdt-slot');
  const insertBeforeEl = productName
    ?? slotContainer.querySelector(':scope > :not(.promo-cdt-slot, .promo-bar-icon, .promo-bar-icons, .action-area, mas-mnemonic, p:has(> picture:only-child, > img:only-child))');

  const visualEl = createTag('span', { class: 'promo-cdt-visual', 'aria-hidden': 'true' });
  const srEl = createTag('span', { class: 'promo-cdt-sr' });
  const cdtEl = createTag('div', { class: 'promo-cdt heading-6', role: 'timer' }, [visualEl, srEl]);
  if (el.classList.contains('dark')) cdtEl.classList.add('promo-cdt--dark');

  const wrapper = createTag('div', { class: 'promo-icon-cdt' });
  const iconEl = findPromoIcon(slotContainer);
  if (iconEl) wrapper.append(iconEl);
  wrapper.append(cdtEl);

  if (existingSlot) {
    existingSlot.removeAttribute('aria-hidden');
    existingSlot.replaceChildren(wrapper);
  } else if (insertBeforeEl) {
    insertBeforeEl.before(wrapper);
  } else {
    slotContainer.prepend(wrapper);
  }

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

  let labels = DEFAULT_LABELS;
  let intervalId = null;
  let stopped = false;
  let lastDiff = range.end - now;
  const wallStart = Date.now();
  const withPromo = (msg) => (promoText ? `${promoText} ${msg}` : msg);
  const thresholdsMs = CDT_ANNOUNCE_MINUTES.map((m) => m * 60000);
  let nextThreshold = thresholdsMs.findIndex((ms) => ms < range.end - now);
  if (nextThreshold === -1) nextThreshold = thresholdsMs.length;

  const teardown = ({ announceEnd = false } = {}) => {
    if (stopped) return;
    stopped = true;
    clearInterval(intervalId);
    if (announceEnd) liveEl.textContent = withPromo(labels.ended);
    else liveEl.remove();
    if (iconEl && wrapper.parentNode) wrapper.before(iconEl);
    wrapper.remove();
    if (existingSlot) {
      if (announceEnd) existingSlot.setAttribute('aria-hidden', 'true');
      else existingSlot.remove();
    }
    if (productName) productName.hidden = false;
  };

  const render = (diff) => {
    lastDiff = diff;
    visualEl.textContent = formatCountdownTime(diff);
    srEl.textContent = `${labels.endsIn} ${formatCoarseRemaining(diff, labels)}`;
    while (nextThreshold < thresholdsMs.length && diff <= thresholdsMs[nextThreshold]) {
      liveEl.textContent = withPromo(
        `${labels.endsIn} ${formatCoarseRemaining(thresholdsMs[nextThreshold], labels)}`,
      );
      nextThreshold += 1;
    }
  };

  const tick = () => {
    if (!cdtEl.isConnected) {
      teardown();
      return;
    }
    const diff = range.end - (now + (Date.now() - wallStart));
    if (diff <= 0) {
      teardown({ announceEnd: true });
      return;
    }
    render(diff);
  };

  resolveCdtLabels().then((resolved) => {
    if (stopped) return;
    labels = resolved;
    srEl.textContent = `${labels.endsIn} ${formatCoarseRemaining(lastDiff, labels)}`;
  });

  tick();
  if (!stopped) intervalId = setInterval(tick, ONE_SECOND_MS);
  return () => teardown();
}

/**
 * Mounts a compact DD:HH:MM:SS countdown pill inside a Section 0 promo bar,
 * matching adobecom/federal's CountdownTimer component 1:1.
 * Schedules mount when loaded before range.start and tears down cleanly on detach.
 */
export default function initPromoCountdown(el, rangeStr) {
  if (!el || el.querySelector('.promo-cdt')) return null;

  const rawRange = rangeStr || el.dataset.promoCountdown || getMetadata('gnav-promo-countdown');
  const range = parseCountdownRange(rawRange);
  if (!range) return null;

  const now = resolveNow();
  if (now > range.end) return null;

  if (now >= range.start) return mountActiveCountdown(el, range, now);

  let startTimerId = null;
  let activeStop = null;
  let cancelled = false;

  const scheduleMount = () => {
    if (cancelled || !el.isConnected) return;
    const currentNow = resolveNow();
    if (currentNow > range.end) return;
    const remainingToStart = range.start - currentNow;
    if (remainingToStart <= 0) {
      if (!el.querySelector('.promo-cdt')) {
        activeStop = mountActiveCountdown(el, range, currentNow);
      }
      return;
    }
    startTimerId = setTimeout(scheduleMount, Math.min(remainingToStart, MAX_TIMEOUT_MS));
  };

  scheduleMount();

  return () => {
    cancelled = true;
    clearTimeout(startTimerId);
    activeStop?.();
  };
}
