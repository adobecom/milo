import { CHECK_PRIORITIES, PRIORITY, PRIORITY_ORDER, SEVERITY, STATUS } from '../blocks/preflight/checks/constants.js';
import { createTag, loadStyle, getConfig } from './utils.js';

const loadPreflightApi = () => import('../blocks/preflight/checks/preflightApi.js');

const MUTE_KEY = 'milo-preflight-mute';
const PAGE_MUTE_TTL_MS = 24 * 60 * 60 * 1000;
const UNDO_TIMEOUT_MS = 4500;
const SVG_NS = 'http://www.w3.org/2000/svg';
const DIFF_LABEL_ON = 'Unpublished changes highlighted';
const DIFF_LABEL_OFF = 'Unpublished changes not highlighted';

const state = {
  issues: null,
  diff: null,
  checking: false,
  expanded: false,
  userToggled: false,
  wasDismissed: false,
  diffDismissed: false,
  sidekickBound: false,
};

let sidekickObserver;
let linkCheckListener;
let pendingLinkResults;
let outsideClickListener;
let undoTimer;
let finishUndo;
let stylesLoaded = false;

const getSidekick = () => document.querySelector('aem-sidekick, helix-sidekick');

function ensureStyles() {
  if (stylesLoaded) return;
  const { base } = getConfig();
  if (!base) return;
  stylesLoaded = true;
  loadStyle(`${base}/styles/preflight-notification.css`);
}

function openPreflightPanel() {
  const sidekick = getSidekick();
  if (!sidekick) return;
  sidekick.dispatchEvent(new CustomEvent('custom:preflight', { bubbles: true }));
}

function readMuteState(now = Date.now()) {
  try {
    const raw = JSON.parse(localStorage.getItem(MUTE_KEY));
    if (!raw || typeof raw !== 'object') return { quiet: false, pages: {} };
    const pages = {};
    if (raw.pages && typeof raw.pages === 'object' && !Array.isArray(raw.pages)) {
      Object.entries(raw.pages).forEach(([path, exp]) => {
        if (typeof exp === 'number' && exp > now) pages[path] = exp;
      });
    }
    return { quiet: raw.quiet === true, pages };
  } catch {
    return { quiet: false, pages: {} };
  }
}

function writeMuteState(next) {
  try {
    if (!next.quiet && !Object.keys(next.pages).length) {
      localStorage.removeItem(MUTE_KEY);
      return;
    }
    localStorage.setItem(MUTE_KEY, JSON.stringify(next));
  } catch (e) {
    window.lana?.log?.(`Preflight mute preference not saved: ${e.message}`, { tags: 'preflight' });
  }
}

export function isQuietMode() {
  return readMuteState().quiet;
}

export function setQuietMode(enabled) {
  const current = readMuteState();
  writeMuteState({ ...current, quiet: Boolean(enabled) });
}

export function isNotificationMuted(path = window.location.pathname, now = Date.now()) {
  const { pages } = readMuteState(now);
  return (pages[path] || 0) > now;
}

export function muteNotification(
  path = window.location.pathname,
  ttlMs = PAGE_MUTE_TTL_MS,
  now = Date.now(),
) {
  const current = readMuteState(now);
  writeMuteState({ ...current, pages: { ...current.pages, [path]: now + ttlMs } });
}

export function unmuteNotification(path = window.location.pathname, now = Date.now()) {
  const current = readMuteState(now);
  const { [path]: removed, ...pages } = current.pages;
  if (removed === undefined) {
    writeMuteState(current);
    return;
  }
  writeMuteState({ ...current, pages });
}

function createIcon(paths) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  paths.forEach((d) => {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  });
  return svg;
}

const createCloseIcon = () => createIcon(['M4 4l8 8', 'M12 4l-8 8']);
const createChevronIcon = () => createIcon(['M4 10l4-4 4 4']);
const createDownChevronIcon = () => createIcon(['M4 6l4 4 4-4']);

function clearActiveListeners() {
  if (outsideClickListener) {
    document.removeEventListener('pointerdown', outsideClickListener);
    outsideClickListener = null;
  }
  if (undoTimer) {
    clearTimeout(undoTimer);
    undoTimer = null;
  }
  finishUndo = null;
}

function removeDock() {
  clearActiveListeners();
  state.expanded = false;
  document.querySelector('.milo-preflight-overlay.preflight-dock')?.remove();
}

function dismissIssuesOnly() {
  state.issues = null;
  state.checking = false;
  state.wasDismissed = true;
  if (linkCheckListener) {
    window.removeEventListener('preflightLinksComplete', linkCheckListener);
    linkCheckListener = null;
  }
  pendingLinkResults = null;
}

let renderDock;
let setupLinkCheckListener;

function dismissDiffOnly() {
  const activeDiff = state.diff;
  state.diff = null;
  if (!state.issues && !finishUndo) removeDock();
  else if (!finishUndo) renderDock();
  activeDiff?.onDismiss?.();
}

function dismissAll() {
  const activeDiff = state.diff;
  state.diff = null;
  state.diffDismissed = true;
  dismissIssuesOnly();
  removeDock();
  activeDiff?.onDismiss?.();
}

function isPreflightOpen() {
  return !!document.getElementById('preflight');
}

const SEO_CHECK_THAT_THREW = { status: STATUS.FAIL, severity: SEVERITY.CRITICAL, title: 'SEO check (could not run)' };
const isFail = (check) => check?.status === STATUS.FAIL;
const isUndecided = (check) => check?.status === STATUS.LIMBO;
const isIssue = (check) => isFail(check) || isUndecided(check);
const issue = (check, key, title, count) => (
  { key, title, count, severity: check.severity, status: check.status });

function listIssues({
  structure = [], content = [], seo = [], merch = [], accessibility = [], performance = [],
  assets = [],
} = {}) {
  const plain = (checks) => checks.filter(isIssue)
    .map((check) => issue(check, check.checkId ?? check.id, check.title));
  const contentIssues = content.filter(isIssue).map((check) => issue(
    check,
    check.checkId,
    check.title,
    isFail(check) ? check.details?.items?.length : undefined,
  ));
  const aggregates = [
    ...merch.filter(isIssue).map((check) => issue(
      check,
      check.checkId ?? check.name,
      check.title ?? check.name,
      isFail(check) ? (check.details?.unpublished ?? check.details?.prices)?.length : undefined,
    )),
    ...accessibility.filter((check) => isFail(check) && check.details?.issuesCount > 0)
      .map((check) => issue(check, check.checkId, check.title, check.details.issuesCount)),
  ];
  const assetIssues = assets.flatMap((check) => {
    const { criticalAssetFailures = [], warningAssetFailures = [] } = check?.details || {};
    return [
      issue(check, 'image-dimensions-above-fold', `${check.title} above the fold`, criticalAssetFailures.length),
      issue(check, 'image-dimensions-below-fold', `${check.title} below the fold`, warningAssetFailures.length),
    ].filter(({ count }) => count > 0);
  });
  return [...plain(structure), ...contentIssues, ...plain(seo), ...aggregates,
    ...plain(performance), ...assetIssues];
}

const priorityOf = (found) => {
  if (isUndecided(found)) return PRIORITY.NORMAL;
  return CHECK_PRIORITIES[found.key]
    ?? (found.severity === SEVERITY.CRITICAL ? PRIORITY.CRITICAL : PRIORITY.NORMAL);
};

const labelOf = (found) => {
  if (isUndecided(found)) return `${found.title} (couldn't check)`;
  return found.count ? `${found.title} (${found.count})` : found.title;
};

export function groupByPriority(runChecks) {
  const issues = listIssues(runChecks);
  return PRIORITY_ORDER.map((level) => ({
    level,
    items: issues.filter((item) => priorityOf(item) === level).map(labelOf),
  })).filter(({ items }) => items.length);
}

const pluralize = (count, singular, plural = `${singular}s`) => (
  `${count} ${count === 1 ? singular : plural}`
);

export function summarizeIssues(groups = []) {
  if (!groups.length) return { highestLevel: PRIORITY.NORMAL, label: 'Preflight issues', total: 0 };
  const total = groups.reduce((sum, { items }) => sum + items.length, 0);
  const [{ level: highestLevel, items: topItems }] = groups;
  const remaining = total - topItems.length;
  let primary;
  if (highestLevel === PRIORITY.BLOCKER) primary = pluralize(topItems.length, 'Blocker');
  else if (highestLevel === PRIORITY.CRITICAL) primary = `${topItems.length} Critical`;
  else if (highestLevel === PRIORITY.MAJOR) primary = pluralize(topItems.length, 'Major issue');
  else primary = pluralize(topItems.length, 'Preflight notice');
  const label = remaining > 0 ? `${primary} · ${remaining} more` : primary;
  return { highestLevel, label, total };
}

const settle = (check) => Promise.resolve(check).catch(() => SEO_CHECK_THAT_THREW);
const nextTick = () => new Promise((resolve) => { setTimeout(resolve); });
const settledOrSkipped = (check) => Promise.race([settle(check), nextTick()]);

async function resolveSeo(runChecks, { skipPending = false } = {}) {
  const seo = await Promise.all((runChecks.seo ?? []).map(skipPending ? settledOrSkipped : settle));
  return { ...runChecks, seo: seo.filter(Boolean) };
}

export async function hasSettledIssues(runChecks = {}) {
  return listIssues(await resolveSeo(runChecks, { skipPending: true })).some(isFail);
}

function buildIssueGroupNodes(groups) {
  return groups.map(({ level, items }) => {
    const levelClass = `is-${level.toLowerCase()}`;
    const list = createTag(
      'ul',
      { class: 'preflight-group-items' },
      items.map((text) => createTag('li', null, text)),
    );
    return createTag('div', { class: `preflight-group ${levelClass}` }, [
      createTag('span', { class: 'preflight-level-badge' }, level),
      list,
    ]);
  });
}

function syncDiffUi(dock, active) {
  dock.querySelectorAll('.preflight-diff-dot')
    .forEach((el) => el.classList.toggle('is-on', active));
  const label = active ? DIFF_LABEL_ON : DIFF_LABEL_OFF;
  const action = active ? 'Hide' : 'Show';

  const chip = dock.querySelector('.preflight-diff-chip');
  if (chip) {
    chip.classList.toggle('is-on', active);
    chip.setAttribute('aria-pressed', String(active));
    chip.setAttribute('aria-label', active ? 'Hide unpublished changes' : 'Show unpublished changes');
    chip.title = active ? 'Hide unpublished changes' : 'Show unpublished changes';
  }

  const rowLabel = dock.querySelector('.preflight-diff-row-label');
  if (rowLabel) rowLabel.textContent = label;
  const rowBtn = dock.querySelector('.preflight-diff-row-btn');
  if (rowBtn) {
    rowBtn.textContent = action;
    rowBtn.setAttribute('aria-pressed', String(active));
  }

  const pillLabel = dock.querySelector('.preflight-diff-label');
  if (pillLabel) pillLabel.textContent = label;
  const pillBtn = dock.querySelector('.preflight-diff-toggle-btn');
  if (pillBtn) {
    pillBtn.textContent = action;
    pillBtn.setAttribute('aria-pressed', String(active));
  }
}

function toggleDiffHighlights() {
  if (!state.diff) return;
  const active = state.diff.onToggle();
  state.diff.active = active;
  const dock = document.querySelector('.milo-preflight-overlay.preflight-dock');
  if (dock) syncDiffUi(dock, active);
  else renderDock();
}

function buildDiffPopoverRow() {
  if (!state.diff) return null;
  const { active } = state.diff;
  const label = createTag(
    'span',
    { class: 'preflight-diff-row-label', 'aria-live': 'polite' },
    active ? DIFF_LABEL_ON : DIFF_LABEL_OFF,
  );
  const toggleBtn = createTag(
    'button',
    {
      type: 'button',
      class: 'preflight-diff-row-btn',
      'aria-pressed': String(active),
    },
    active ? 'Hide' : 'Show',
  );
  toggleBtn.addEventListener('click', toggleDiffHighlights);
  return createTag('div', { class: 'preflight-diff-row' }, [
    createTag('span', { class: `preflight-diff-dot${active ? ' is-on' : ''}`, 'aria-hidden': 'true' }),
    label,
    toggleBtn,
  ]);
}

function buildDiffChip(active) {
  const diffTitle = active ? 'Hide unpublished changes' : 'Show unpublished changes';
  const chip = createTag('button', {
    type: 'button',
    class: `preflight-diff-chip${active ? ' is-on' : ''}`,
    'aria-pressed': String(active),
    'aria-label': diffTitle,
    title: diffTitle,
  }, [
    createTag('span', { class: `preflight-diff-dot${active ? ' is-on' : ''}`, 'aria-hidden': 'true' }),
    'Changes',
  ]);
  chip.addEventListener('click', toggleDiffHighlights);
  return chip;
}

function buildReviewBtn() {
  const btn = createTag('button', {
    type: 'button',
    class: 'preflight-review-btn',
    title: 'Open full Preflight report',
  }, 'Review');
  btn.addEventListener('click', openPreflightPanel);
  return btn;
}

function buildDismissBtn(ariaLabel, onClick, title) {
  const attrs = {
    type: 'button',
    class: 'preflight-dismiss-btn',
    'aria-label': ariaLabel,
    ...(title ? { title } : {}),
  };
  const btn = createTag('button', attrs, createCloseIcon());
  btn.addEventListener('click', onClick);
  return btn;
}

function showMuteConfirmation(dock, savedIssues, savedLinkResults, focusUndo = false) {
  clearActiveListeners();
  state.expanded = false;
  dock.classList.remove('is-expanded');

  const msg = createTag(
    'span',
    { class: 'preflight-undo-text', role: 'status' },
    'Preflight hidden on this page for 24h',
  );
  const undoBtn = createTag('button', { type: 'button', class: 'preflight-undo-btn' }, 'Undo');

  const completeMute = () => {
    if (!finishUndo) return;
    clearActiveListeners();
    if (state.diff) renderDock();
    else removeDock();
  };
  finishUndo = completeMute;

  const closeBtn = buildDismissBtn('Close confirmation', completeMute);

  const pauseDismiss = () => {
    if (!undoTimer) return;
    clearTimeout(undoTimer);
    undoTimer = null;
  };

  const bar = createTag('div', { class: 'preflight-pill preflight-undo-bar' }, [
    msg,
    undoBtn,
    closeBtn,
  ]);

  const scheduleDismiss = () => {
    if (!finishUndo || !bar.isConnected) return;
    if (undoTimer) clearTimeout(undoTimer);
    undoTimer = setTimeout(() => {
      if (dock.isConnected) completeMute();
    }, UNDO_TIMEOUT_MS);
  };

  undoBtn.addEventListener('click', () => {
    clearActiveListeners();
    unmuteNotification();
    state.wasDismissed = false;
    state.issues = savedIssues;
    if (savedLinkResults) setupLinkCheckListener(savedLinkResults);
    renderDock();
  });

  bar.addEventListener('mouseenter', pauseDismiss);
  bar.addEventListener('mouseleave', scheduleDismiss);
  bar.addEventListener('focusin', pauseDismiss);
  bar.addEventListener('focusout', (e) => {
    if (!bar.contains(e.relatedTarget)) scheduleDismiss();
  });
  dock.replaceChildren(bar);
  if (focusUndo) undoBtn.focus({ preventScroll: true });
  if (document.activeElement !== undoBtn) scheduleDismiss();
}

function buildDiffOnlyPill() {
  const { active } = state.diff;
  const label = createTag(
    'span',
    { class: 'preflight-diff-label', 'aria-live': 'polite' },
    active ? DIFF_LABEL_ON : DIFF_LABEL_OFF,
  );
  const toggleBtn = createTag(
    'button',
    {
      type: 'button',
      class: 'preflight-diff-toggle-btn',
      'aria-pressed': String(active),
    },
    active ? 'Hide' : 'Show',
  );
  toggleBtn.addEventListener('click', toggleDiffHighlights);

  const items = [
    createTag('span', { class: `preflight-diff-dot${active ? ' is-on' : ''}`, 'aria-hidden': 'true' }),
    label,
    toggleBtn,
  ];
  if (getSidekick()) items.push(buildReviewBtn());
  items.push(buildDismissBtn('Dismiss unpublished changes banner', dismissDiffOnly, 'Dismiss'));

  return createTag('div', { class: 'preflight-pill preflight-diff-only' }, items);
}

function buildCheckingUnifiedPill() {
  const statusChip = createTag('span', { class: 'preflight-summary-btn preflight-checking-chip', role: 'status' }, [
    createTag('span', { class: 'preflight-dot is-checking', 'aria-hidden': 'true' }),
    createTag('span', { class: 'preflight-summary-text' }, 'Checking Preflight…'),
  ]);
  return createTag('div', { class: 'preflight-pill' }, [
    statusChip,
    buildDiffChip(state.diff.active),
    buildReviewBtn(),
    buildDismissBtn('Dismiss Preflight notification', dismissAll, 'Dismiss'),
  ]);
}

function buildUnifiedDock(dock) {
  const { groups, summary } = state.issues;
  dock.dataset.level = summary.highestLevel.toLowerCase();

  const summaryText = createTag('span', { class: 'preflight-summary-text' }, summary.label);
  const chevron = createTag('span', { class: 'preflight-chevron', 'aria-hidden': 'true' }, createChevronIcon());
  const summaryBtn = createTag('button', {
    type: 'button',
    class: 'preflight-summary-btn',
    'aria-expanded': String(state.expanded),
    'aria-controls': 'preflight-popover',
    title: state.expanded ? 'Collapse issue list' : 'Expand issue list',
  }, [createTag('span', { class: 'preflight-dot', 'aria-hidden': 'true' }), summaryText, chevron]);

  const pillChildren = [summaryBtn];
  if (state.diff) pillChildren.push(buildDiffChip(state.diff.active));
  pillChildren.push(
    buildReviewBtn(),
    buildDismissBtn('Dismiss Preflight notification', dismissAll, 'Dismiss'),
  );

  const collapseBtn = createTag('button', {
    type: 'button',
    class: 'preflight-collapse-btn',
    'aria-label': 'Collapse issue list',
    title: 'Collapse to pill',
  }, [createDownChevronIcon(), 'Collapse']);
  const popoverMeta = createTag('div', { class: 'preflight-popover-meta' }, [
    createTag('span', { class: 'preflight-popover-title' }, 'Preflight issues'),
    createTag('span', { class: 'preflight-popover-count' }, pluralize(summary.total, 'issue')),
  ]);
  const popoverHeader = createTag('div', { class: 'preflight-popover-header' }, [
    popoverMeta,
    collapseBtn,
  ]);
  const groupList = createTag('div', {
    class: 'preflight-groups',
    tabindex: '0',
    role: 'region',
    'aria-label': 'Preflight issues list',
  }, buildIssueGroupNodes(groups));
  const diffRow = buildDiffPopoverRow();

  const quiet = isQuietMode();
  const quietBtn = createTag(
    'button',
    {
      type: 'button',
      class: 'preflight-mute-btn preflight-quiet-btn',
      'aria-pressed': String(quiet),
      title: 'Start minimized to the small bar on future page loads',
    },
    "Don't auto-open",
  );
  const mutePageBtn = createTag('button', {
    type: 'button',
    class: 'preflight-mute-btn preflight-mute-page-btn',
    title: 'Hide Preflight on this page for 24 hours',
  }, 'Hide on this page (24h)');
  const popoverFooter = createTag('div', { class: 'preflight-popover-footer' }, [
    createTag('span', { class: 'preflight-mute-label' }, 'On page load'),
    createTag('div', { class: 'preflight-mute-actions' }, [quietBtn, mutePageBtn]),
  ]);

  const popover = createTag('div', {
    id: 'preflight-popover',
    class: 'preflight-popover',
    ...(state.expanded ? {} : { hidden: '' }),
  }, [popoverHeader, groupList, diffRow, popoverFooter].filter(Boolean));

  const pill = createTag('div', { class: 'preflight-pill' }, pillChildren);

  const setExpanded = (expanded, userInitiated = false) => {
    state.expanded = expanded;
    if (userInitiated) state.userToggled = true;
    summaryBtn.setAttribute('aria-expanded', String(expanded));
    summaryBtn.title = expanded ? 'Collapse issue list' : 'Expand issue list';
    popover.hidden = !expanded;
    dock.classList.toggle('is-expanded', expanded);
  };

  summaryBtn.addEventListener('click', () => setExpanded(popover.hidden, true));
  collapseBtn.addEventListener('click', () => {
    setExpanded(false, true);
    summaryBtn.focus({ preventScroll: true });
  });

  quietBtn.addEventListener('click', () => {
    const nextQuiet = !isQuietMode();
    setQuietMode(nextQuiet);
    quietBtn.setAttribute('aria-pressed', String(nextQuiet));
    if (nextQuiet) setExpanded(false, true);
  });

  mutePageBtn.addEventListener('click', (e) => {
    const savedIssues = state.issues;
    const savedLinkResults = linkCheckListener ? pendingLinkResults : null;
    muteNotification();
    dismissIssuesOnly();
    showMuteConfirmation(dock, savedIssues, savedLinkResults, e.detail === 0);
  });

  dock.classList.toggle('is-expanded', state.expanded);
  dock.replaceChildren(popover, pill);

  outsideClickListener = (e) => {
    if (!popover.hidden && !dock.contains(e.target)) setExpanded(false, true);
  };
  document.addEventListener('pointerdown', outsideClickListener);
}

function updateUnifiedDockIssues(dock) {
  const { groups, summary } = state.issues;
  dock.dataset.level = summary.highestLevel.toLowerCase();
  const summaryText = dock.querySelector('.preflight-summary-text');
  if (summaryText) summaryText.textContent = summary.label;
  const count = dock.querySelector('.preflight-popover-count');
  if (count) count.textContent = pluralize(summary.total, 'issue');
  const groupList = dock.querySelector('.preflight-groups');
  if (groupList) groupList.replaceChildren(...buildIssueGroupNodes(groups));
  const popover = dock.querySelector('.preflight-popover');
  const summaryBtn = dock.querySelector('.preflight-summary-btn');
  if (popover) popover.hidden = !state.expanded;
  dock.classList.toggle('is-expanded', state.expanded);
  if (summaryBtn) {
    summaryBtn.setAttribute('aria-expanded', String(state.expanded));
    summaryBtn.title = state.expanded ? 'Collapse issue list' : 'Expand issue list';
  }
}

renderDock = () => {
  if (!state.issues && !state.diff) {
    removeDock();
    return;
  }

  ensureStyles();

  let dock = document.querySelector('.milo-preflight-overlay.preflight-dock');
  if (
    dock
    && state.issues
    && !finishUndo
    && dock.querySelector('.preflight-popover')
    && Boolean(dock.querySelector('.preflight-diff-chip')) === Boolean(state.diff)
  ) {
    updateUnifiedDockIssues(dock);
    return;
  }

  const focusedSelector = dock?.contains(document.activeElement)
    ? [...document.activeElement.classList]
      .filter((cls) => cls.startsWith('preflight-'))
      .map((cls) => `.${cls}`)
      .join('')
    : null;

  clearActiveListeners();

  if (!dock) {
    dock = createTag('div', {
      class: 'milo-preflight-overlay preflight-dock',
      role: 'region',
      'aria-label': 'Preflight status',
      'data-level': 'normal',
    });
    dock.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const popover = dock.querySelector('.preflight-popover');
      if (popover && !popover.hidden) {
        state.expanded = false;
        state.userToggled = true;
        popover.hidden = true;
        dock.classList.remove('is-expanded');
        const summaryBtn = dock.querySelector('.preflight-summary-btn');
        summaryBtn?.setAttribute('aria-expanded', 'false');
        summaryBtn?.focus({ preventScroll: true });
        return;
      }
      if (finishUndo) {
        finishUndo();
      }
    });
    document.body.append(dock);
  }

  if (state.issues) {
    buildUnifiedDock(dock);
  } else {
    dock.dataset.level = 'diff';
    dock.classList.remove('is-expanded');
    dock.replaceChildren(state.checking ? buildCheckingUnifiedPill() : buildDiffOnlyPill());
  }

  if (focusedSelector) dock.querySelector(focusedSelector)?.focus({ preventScroll: true });
};

export function registerDiffControl(control) {
  if (state.diffDismissed) {
    control?.onDismiss?.();
    return () => {};
  }
  state.diff = control;
  if (!finishUndo) renderDock();
  return function unregister() {
    if (state.diff !== control) return;
    state.diff = null;
    if (!finishUndo) renderDock();
  };
}

export function shouldAutoExpand(summary) {
  if (isQuietMode()) return false;
  return summary?.highestLevel === PRIORITY.BLOCKER || summary?.highestLevel === PRIORITY.CRITICAL;
}

async function applyIssueState(runChecks) {
  const apply = (resolved) => {
    if (state.wasDismissed || isPreflightOpen() || isNotificationMuted()) return;
    const groups = groupByPriority(resolved);
    if (!groups.length) return;
    const summary = summarizeIssues(groups);
    if (!state.userToggled) state.expanded = shouldAutoExpand(summary);
    state.issues = { runChecks: resolved, groups, summary };
    renderDock();
  };
  apply(await resolveSeo(runChecks, { skipPending: true }));
  apply(await resolveSeo(runChecks));
}

async function createPreflightNotification(results) {
  if (state.issues || isPreflightOpen() || isNotificationMuted()) return;
  await applyIssueState(results?.runChecks ?? {});
}

function initSidekickListeners() {
  if (state.sidekickBound) return;
  const sidekick = getSidekick();
  if (!sidekick) return;
  state.sidekickBound = true;

  ['previewed', 'published'].forEach((event) => {
    sidekick.addEventListener(event, async () => {
      const [
        { getPreflightResults },
        { default: captureMetrics },
        { clearPageStatusCache },
      ] = await Promise.all([
        loadPreflightApi(),
        import('../blocks/preflight/checks/captureMetrics.js'),
        import('../blocks/preflight/checks/adminStatus.js'),
      ]);
      clearPageStatusCache();
      const results = await getPreflightResults({
        url: window.location.href,
        area: document,
        useCache: false,
      }).catch(() => null);
      if (!results) return;
      window.hasCapturedPreflightMetrics = false;
      captureMetrics(results.runChecks).catch((e) => window.lana?.log?.(`Preflight metrics capture failed: ${e}`, { tags: 'preflight' }));
    });
  });

  sidekick.addEventListener('custom:preflight', () => {
    dismissIssuesOnly();
    renderDock();
  });
}

setupLinkCheckListener = (results) => {
  if (linkCheckListener) return;
  pendingLinkResults = results;

  linkCheckListener = async (event) => {
    linkCheckListener = null;
    pendingLinkResults = null;
    const { hasFailures } = event.detail;
    if (!hasFailures || state.wasDismissed || isNotificationMuted()) return;

    const sidekick = getSidekick();
    const isPublishButtonDisabled = sidekick?.shadowRoot
      ?.querySelector('plugin-action-bar')?.shadowRoot
      ?.querySelector('sk-action-button.publish[disabled]');

    if (!state.issues && !isPublishButtonDisabled) {
      await createPreflightNotification(results);
    }
  };

  window.addEventListener('preflightLinksComplete', linkCheckListener, { once: true });
};

function createObserver() {
  if (sidekickObserver) return;
  const sidekick = getSidekick();
  if (!sidekick) return;
  sidekickObserver = new MutationObserver(async () => {
    if (state.wasDismissed) return;
    if (sidekick.getAttribute('open') !== 'true') {
      state.issues = null;
      renderDock();
      return;
    }
    if (isNotificationMuted()) return;

    const { getPreflightResults } = await loadPreflightApi();
    const results = await getPreflightResults({
      url: window.location.href,
      area: document,
    }).catch(() => null);
    if (results && await hasSettledIssues(results.runChecks)) {
      await createPreflightNotification(results);
    }
  });

  sidekickObserver.observe(sidekick, {
    attributes: true,
    attributeFilter: ['open'],
  });
}

export default async function show() {
  initSidekickListeners();
  const preflightPromise = loadPreflightApi()
    .then(({ getPreflightResults }) => getPreflightResults({
      url: window.location.href,
      area: document,
    }))
    .catch(() => null);

  if (state.wasDismissed || isNotificationMuted() || state.issues) return;

  const sidekick = getSidekick();
  const isPublishButtonDisabled = sidekick?.shadowRoot
    ?.querySelector('plugin-action-bar')?.shadowRoot
    ?.querySelector('sk-action-button.publish[disabled]');

  if (isPublishButtonDisabled) return;

  createObserver();
  if (sidekick && sidekick.getAttribute('open') !== 'true') return;

  state.checking = true;
  if (state.diff && !finishUndo) renderDock();

  try {
    const results = await preflightPromise;
    if (!results) return;

    const hasIssues = await hasSettledIssues(results.runChecks);
    state.checking = false;
    if (hasIssues) {
      await createPreflightNotification(results);
    } else {
      setupLinkCheckListener(results);
    }
  } finally {
    state.checking = false;
    if (!state.issues && state.diff && !finishUndo) renderDock();
  }
}
