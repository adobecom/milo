import { readFile } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { setConfig } from '../../libs/utils/utils.js';

document.body.innerHTML = await readFile({ path: './mocks/preflight-notification.html' });
const {
  default: showNotification,
  groupByPriority,
  hasSettledIssues,
  isNotificationMuted,
  isQuietMode,
  muteNotification,
  registerDiffControl,
  setQuietMode,
  shouldAutoExpand,
  summarizeIssues,
  unmuteNotification,
} = await import('../../libs/utils/preflight-notification.js');

const MUTE_KEY = 'milo-preflight-mute';
const pressEscapeOn = (el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

describe('mute and quiet-mode preferences', () => {
  afterEach(() => localStorage.removeItem(MUTE_KEY));

  it('mutes a single page for 24h without affecting other pages and auto-expires', () => {
    const now = 1_000_000;
    muteNotification('/a', 60_000, now);
    expect(isNotificationMuted('/a', now)).to.be.true;
    expect(isNotificationMuted('/b', now)).to.be.false;
    expect(isNotificationMuted('/a', now + 60_000)).to.be.false;
    unmuteNotification('/a', now);
    expect(isNotificationMuted('/a', now)).to.be.false;
    expect(localStorage.getItem(MUTE_KEY)).to.be.null;
  });

  it('toggles quiet mode and controls severity-based auto-expansion', () => {
    expect(isQuietMode()).to.be.false;
    expect(shouldAutoExpand({ highestLevel: 'Blocker' })).to.be.true;
    expect(shouldAutoExpand({ highestLevel: 'Critical' })).to.be.true;
    expect(shouldAutoExpand({ highestLevel: 'Major' })).to.be.false;
    expect(shouldAutoExpand({ highestLevel: 'Normal' })).to.be.false;

    setQuietMode(true);
    expect(isQuietMode()).to.be.true;
    expect(shouldAutoExpand({ highestLevel: 'Blocker' })).to.be.false;
    setQuietMode(false);
    expect(localStorage.getItem(MUTE_KEY)).to.be.null;
  });

  it('survives corrupt storage data', () => {
    localStorage.setItem(MUTE_KEY, '{not json');
    expect(isNotificationMuted('/a')).to.be.false;
    expect(isQuietMode()).to.be.false;
  });
});

describe('summarizeIssues', () => {
  it('leads with the highest priority level and reports remaining issues', () => {
    expect(summarizeIssues([
      { level: 'Blocker', items: ['Navigation', 'Static prices (1)'] },
      { level: 'Major', items: ['LCP', 'H1 count'] },
    ])).to.deep.equal({
      highestLevel: 'Blocker',
      label: '2 Blockers · 2 more',
      total: 4,
    });
    expect(summarizeIssues([{ level: 'Blocker', items: ['Navigation'] }]))
      .to.deep.equal({ highestLevel: 'Blocker', label: '1 Blocker', total: 1 });
    expect(summarizeIssues([{ level: 'Critical', items: ['Accessibility (3)'] }]))
      .to.deep.equal({ highestLevel: 'Critical', label: '1 Critical', total: 1 });
    expect(summarizeIssues([{ level: 'Major', items: ['LCP', 'Title size'] }]))
      .to.deep.equal({ highestLevel: 'Major', label: '2 Major issues', total: 2 });
    expect(summarizeIssues([{ level: 'Normal', items: ['Icons'] }]))
      .to.deep.equal({ highestLevel: 'Normal', label: '1 Preflight notice', total: 1 });
    expect(summarizeIssues([]))
      .to.deep.equal({ highestLevel: 'Normal', label: 'Preflight issues', total: 0 });
  });
});

describe('hasSettledIssues', () => {
  const never = new Promise(() => {});

  it('opens the pop-up for warnings too, not only critical issues', async () => {
    expect(await hasSettledIssues({ seo: [{ status: 'fail', severity: 'warning' }] })).to.be.true;
  });

  it('does not open the pop-up for undecided (limbo) checks alone', async () => {
    expect(await hasSettledIssues({ performance: [{ status: 'limbo' }] })).to.be.false;
    expect(await hasSettledIssues({
      performance: [{ status: 'limbo' }],
      seo: [{ status: 'fail', severity: 'warning' }],
    })).to.be.true;
  });

  it('counts finished async SEO checks, including ones that threw', async () => {
    expect(await hasSettledIssues({ seo: [Promise.resolve({ status: 'fail', severity: 'critical' })] })).to.be.true;
    expect(await hasSettledIssues({ seo: [Promise.reject(new Error('down'))] })).to.be.true;
  });

  it('does not wait on a pending link check or flag a clean page', async () => {
    expect(await hasSettledIssues({ seo: [{ status: 'pass' }, never] })).to.be.false;
    expect(await hasSettledIssues()).to.be.false;
  });
});

describe('groupByPriority', () => {
  const fail = (extra) => ({ status: 'fail', ...extra });

  it('lists failing checks per level, Blocker to Normal, with counts for aggregates', () => {
    expect(groupByPriority({
      performance: [fail({ checkId: 'icons', title: 'Icons' }), fail({ checkId: 'lcp-element', title: 'LCP' })],
      seo: [fail({ checkId: 'lorem-ipsum', title: 'Lorem Ipsum' }), { checkId: 'canonical', status: 'pass' }],
      structure: [{ id: 'footer', title: 'Footer', status: 'limbo' }],
      accessibility: [fail({ checkId: 'accessibility', title: 'Accessibility', severity: 'critical', details: { issuesCount: 5 } })],
      merch: [
        fail({ name: 'M@S Unpublished Fragments', details: { unpublished: [{}, {}] } }),
        fail({ checkId: 'static-prices', title: 'Static prices', details: { prices: [{}] } }),
      ],
    })).to.deep.equal([
      { level: 'Blocker', items: ['Lorem Ipsum', 'M@S Unpublished Fragments (2)', 'Static prices (1)'] },
      { level: 'Critical', items: ['Accessibility (5)'] },
      { level: 'Major', items: ['LCP'] },
      { level: 'Normal', items: ["Footer (couldn't check)", 'Icons'] },
    ]);
  });

  it('never ranks an undecided (limbo) check above Normal, and says it could not check it', () => {
    const linkServiceDown = { checkId: 'broken-links', title: 'Links', status: 'limbo', severity: 'critical' };
    expect(groupByPriority({ seo: [linkServiceDown] }))
      .to.deep.equal([{ level: 'Normal', items: ["Links (couldn't check)"] }]);
  });

  it('lists an M@S fragment check that could not reach the server as Normal, not Blocker', () => {
    const masServerDown = { name: 'M@S Unpublished Fragments', status: 'limbo', severity: 'critical', details: { unchecked: ['uuid'], scanned: 1 } };
    expect(groupByPriority({ merch: [masServerDown] }))
      .to.deep.equal([{ level: 'Normal', items: ["M@S Unpublished Fragments (couldn't check)"] }]);
  });

  it('ranks asset dimensions above the fold as Critical and below it as Normal', () => {
    const assets = [{
      title: 'Asset Dimensions',
      status: 'pass',
      severity: 'critical',
      details: { criticalAssetFailures: [{}, {}], warningAssetFailures: [{}] },
    }];
    expect(groupByPriority({ assets })).to.deep.equal([
      { level: 'Critical', items: ['Asset Dimensions above the fold (2)'] },
      { level: 'Normal', items: ['Asset Dimensions below the fold (1)'] },
    ]);
  });

  it('falls back to severity for unmapped checks and maps ASO ids', () => {
    expect(groupByPriority({
      seo: [fail({ id: 'title', title: 'Title size' }), fail({ id: 'links', title: 'Links' })],
      structure: [
        fail({ id: 'new-critical', title: 'New A', severity: 'critical' }),
        fail({ id: 'new-warning', title: 'New B', severity: 'warning' }),
      ],
    })).to.deep.equal([
      { level: 'Blocker', items: ['Links'] },
      { level: 'Critical', items: ['New A'] },
      { level: 'Major', items: ['Title size'] },
      { level: 'Normal', items: ['New B'] },
    ]);
  });

  it('ranks unpublished fragments as Blocker and unresolved placeholders as Critical, with item counts', () => {
    const content = [
      fail({ checkId: 'unpublished-fragments', title: 'Unpublished fragments', severity: 'critical', details: { items: [{}, {}] } }),
      fail({ checkId: 'unresolved-placeholders', title: 'Unresolved placeholders', severity: 'critical', details: { items: [{}] } }),
    ];
    expect(groupByPriority({ content })).to.deep.equal([
      { level: 'Blocker', items: ['Unpublished fragments (2)'] },
      { level: 'Critical', items: ['Unresolved placeholders (1)'] },
    ]);
  });

  it('lists undecided content checks as Normal without a count, and skips passing ones', () => {
    expect(groupByPriority({
      content: [
        { checkId: 'unpublished-fragments', title: 'Unpublished fragments', status: 'limbo', severity: 'critical', details: { items: [], unchecked: ['/a'] } },
        { checkId: 'unresolved-placeholders', title: 'Unresolved placeholders', status: 'pass', details: { items: [] } },
      ],
    })).to.deep.equal([{ level: 'Normal', items: ["Unpublished fragments (couldn't check)"] }]);
  });

  it('ignores passing checks and accessibility runs that could not count issues', () => {
    expect(groupByPriority({
      accessibility: [{ checkId: 'accessibility', status: 'limbo', details: { issuesCount: null } }],
      merch: [{ name: 'M@S Unpublished Fragments', status: 'pass' }],
      seo: [{ checkId: 'title-size', status: 'pass' }],
    })).to.deep.equal([]);
    expect(groupByPriority()).to.deep.equal([]);
  });
});

describe('preview dock notification', function previewDockSuite() {
  this.timeout(10000);

  // The dock waits on the merch check's 3000ms hydration delay; run those
  // timeouts on a fake clock and tick until the awaited work settles.
  let clock;
  const fakeClock = () => {
    clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  };
  const drive = async (promise) => {
    let done = false;
    promise.then(() => { done = true; }, () => { done = true; });
    // eslint-disable-next-line no-await-in-loop
    while (!done) await clock.tickAsync(1000);
    return promise;
  };
  afterEach(() => { clock?.restore(); clock = undefined; });

  before(() => {
    setConfig({ codeRoot: '/libs', georouting: { enabled: 'off' }, footerReady: true });
    const fetchStub = sinon.stub(window, 'fetch').resolves({
      ok: true,
      status: 200,
      json: async () => ({ data: [] }),
      text: async () => '',
    });
    fetchStub.withArgs(sinon.match('/.milo/config.json')).resolves({
      ok: false,
      status: 404,
    });
  });

  after(() => {
    sinon.restore();
    document.querySelector('.milo-preflight-overlay')?.remove();
    localStorage.removeItem(MUTE_KEY);
  });

  it('skips rendering when the current page is muted', async () => {
    muteNotification();
    await showNotification();
    expect(Boolean(document.querySelector('.milo-preflight-overlay'))).to.be.false;
    unmuteNotification();
  });

  it('auto-expands for Blocker without stealing focus, supports quiet mode, mute + undo, and unified diff', async () => {
    const focusSpy = sinon.spy(HTMLElement.prototype, 'focus');
    fakeClock();
    await drive(showNotification());

    const dock = document.querySelector('.milo-preflight-overlay.preflight-dock');
    expect(Boolean(dock)).to.be.true;
    expect(dock.getAttribute('role')).to.equal('region');
    expect(Boolean(dock.querySelector('[role="dialog"]'))).to.be.false;
    expect(focusSpy.called).to.be.false;
    focusSpy.restore();

    // Blocker/Critical issues auto-expand the non-modal popover on load.
    const summaryBtn = dock.querySelector('.preflight-summary-btn');
    const popover = dock.querySelector('.preflight-popover');
    expect(summaryBtn.getAttribute('aria-expanded')).to.equal('true');
    expect(popover.hidden).to.be.false;

    const groupList = popover.querySelector('.preflight-groups');
    expect(groupList.getAttribute('tabindex')).to.equal('0');
    expect(groupList.getAttribute('role')).to.equal('region');
    expect(Boolean(groupList.getAttribute('aria-label'))).to.be.true;

    const levels = [...popover.querySelectorAll('.preflight-level-badge')]
      .map((badge) => badge.textContent);
    const order = ['Blocker', 'Critical', 'Major', 'Normal'];
    expect(levels).to.deep.equal([...levels].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
    const [firstGroup] = popover.querySelectorAll('.preflight-group');
    expect(firstGroup.classList.contains('is-blocker')).to.be.true;
    expect(firstGroup.textContent).to.include('Navigation');

    // Header Collapse button folds the popover down and returns focus to summary toggle.
    dock.querySelector('.preflight-collapse-btn').click();
    expect(popover.hidden).to.be.true;
    expect(document.activeElement === summaryBtn).to.be.true;

    // Escape also collapses an expanded popover without dismissing the pill.
    summaryBtn.click();
    pressEscapeOn(dock);
    expect(popover.hidden).to.be.true;
    expect(Boolean(document.querySelector('.milo-preflight-overlay.preflight-dock'))).to.be.true;

    // Quiet mode collapses popover, keeps a stable aria-pressed label, and persists preference.
    summaryBtn.click();
    const quietBtn = dock.querySelector('.preflight-quiet-btn');
    expect(quietBtn.textContent).to.equal("Don't auto-open");
    expect(quietBtn.getAttribute('aria-pressed')).to.equal('false');
    quietBtn.click();
    expect(isQuietMode()).to.be.true;
    expect(quietBtn.textContent).to.equal("Don't auto-open");
    expect(quietBtn.getAttribute('aria-pressed')).to.equal('true');
    expect(popover.hidden).to.be.true;
    summaryBtn.click();
    quietBtn.click();
    expect(isQuietMode()).to.be.false;
    expect(quietBtn.textContent).to.equal("Don't auto-open");
    expect(quietBtn.getAttribute('aria-pressed')).to.equal('false');

    // Mute page (24h) shows an Undo bar that restores the pill when clicked.
    dock.querySelector('.preflight-mute-page-btn').click();
    expect(isNotificationMuted()).to.be.true;
    expect(Boolean(dock.querySelector('.preflight-undo-bar'))).to.be.true;
    dock.querySelector('.preflight-undo-btn').click();
    expect(isNotificationMuted()).to.be.false;
    const restoredDock = document.querySelector('.milo-preflight-overlay.preflight-dock');
    expect(Boolean(restoredDock)).to.be.true;

    // Registering unpublished-changes highlights merges into the same single pill & popover.
    let active = true;
    const onDismiss = sinon.spy();
    const unregister = registerDiffControl({
      active,
      onToggle: () => { active = !active; return active; },
      onDismiss,
    });
    expect(document.querySelectorAll('.milo-preflight-overlay').length).to.equal(1);
    const diffChip = restoredDock.querySelector('.preflight-diff-chip');
    expect(Boolean(diffChip)).to.be.true;
    expect(diffChip.getAttribute('aria-pressed')).to.equal('true');

    diffChip.focus();
    diffChip.click();
    expect(active).to.be.false;
    expect(diffChip.getAttribute('aria-pressed')).to.equal('false');
    expect(document.activeElement === diffChip).to.be.true;

    // Popover includes a synced Unpublished changes row updated in place (no popover teardown).
    restoredDock.querySelector('.preflight-summary-btn').click();
    const openPopover = restoredDock.querySelector('.preflight-popover');
    const rowBtn = restoredDock.querySelector('.preflight-diff-row-btn');
    expect(rowBtn.textContent).to.equal('Show');
    rowBtn.focus();
    rowBtn.click();
    expect(active).to.be.true;
    expect(rowBtn.textContent).to.equal('Hide');
    expect(restoredDock.querySelector('.preflight-popover') === openPopover).to.be.true;
    expect(document.activeElement === rowBtn).to.be.true;

    // Muting alerts while diff is active, then pressing Escape on Undo, keeps diff-only pill.
    restoredDock.querySelector('.preflight-mute-page-btn').click();
    expect(Boolean(restoredDock.querySelector('.preflight-undo-bar'))).to.be.true;
    pressEscapeOn(restoredDock);
    expect(onDismiss.called).to.be.false;
    expect(Boolean(restoredDock.querySelector('.preflight-diff-only'))).to.be.true;
    unmuteNotification();

    // Escape on a collapsed pill does not dismiss the dock or drop active Changes highlights.
    pressEscapeOn(restoredDock);
    expect(onDismiss.called).to.be.false;
    expect(Boolean(restoredDock.querySelector('.preflight-diff-only'))).to.be.true;

    // Clicking the explicit Dismiss button on diff-only removes highlights and closes the dock.
    restoredDock.querySelector('.preflight-dismiss-btn').click();
    expect(onDismiss.calledOnce).to.be.true;
    expect(Boolean(document.querySelector('.milo-preflight-overlay'))).to.be.false;
    unregister();
  });

  it('keeps focus on Hide on this page when late diff rebuilds the dock, and respects Review/Hide vs × dismiss', async () => {
    // 1. Late diff arriving while focus is on "Hide on this page (24h)" keeps focus on it.
    const modFocus = '../../libs/utils/preflight-notification.js?late-diff-focus';
    const { default: showFocus, registerDiffControl: regFocus } = await import(modFocus);
    await showFocus();
    const dock = document.querySelector('.milo-preflight-overlay.preflight-dock');
    const mutePageBtn = dock.querySelector('.preflight-mute-page-btn');
    mutePageBtn.focus();
    expect(document.activeElement === mutePageBtn).to.be.true;

    const unregFocus = regFocus({ active: true, onToggle: () => true, onDismiss: () => {} });
    const rebuiltMutePageBtn = dock.querySelector('.preflight-mute-page-btn');
    expect(document.activeElement === rebuiltMutePageBtn).to.be.true;
    expect(document.activeElement === dock.querySelector('.preflight-quiet-btn')).to.be.false;
    unregFocus();
    dock.remove();

    // 2. Late diff arriving after "Hide on this page (24h)" still renders diff-only pill.
    const modHide = '../../libs/utils/preflight-notification.js?late-diff-after-hide';
    const { default: showHide, registerDiffControl: regHide } = await import(modHide);
    await showHide();
    const hideDock = document.querySelector('.milo-preflight-overlay.preflight-dock');
    hideDock.querySelector('.preflight-mute-page-btn').click();
    pressEscapeOn(hideDock);
    const hideDiffDismiss = sinon.spy();
    const unregHide = regHide({ active: true, onToggle: () => true, onDismiss: hideDiffDismiss });
    expect(hideDiffDismiss.called).to.be.false;
    expect(Boolean(document.querySelector('.preflight-dock .preflight-diff-only'))).to.be.true;
    unregHide();
    unmuteNotification();

    // 3. Late diff arriving after clicking Review (custom:preflight) still renders diff-only pill.
    const modReview = '../../libs/utils/preflight-notification.js?late-diff-after-review';
    const { default: showReview, registerDiffControl: regReview } = await import(modReview);
    await showReview();
    document.querySelector('.preflight-dock .preflight-review-btn').click();
    expect(Boolean(document.querySelector('.milo-preflight-overlay'))).to.be.false;
    const reviewDiffDismiss = sinon.spy();
    const unregReview = regReview({
      active: true,
      onToggle: () => true,
      onDismiss: reviewDiffDismiss,
    });
    expect(reviewDiffDismiss.called).to.be.false;
    expect(Boolean(document.querySelector('.preflight-dock .preflight-diff-only'))).to.be.true;
    unregReview();

    // 4. Late diff arriving after explicit × (dismissAll) stays dismissed and cleans up overlays.
    const modDismiss = '../../libs/utils/preflight-notification.js?late-diff-after-x';
    const { default: showDismiss, registerDiffControl: regDismiss } = await import(modDismiss);
    await showDismiss();
    document.querySelector('.preflight-dock .preflight-dismiss-btn').click();
    expect(Boolean(document.querySelector('.milo-preflight-overlay'))).to.be.false;
    const lateDismiss = sinon.spy();
    regDismiss({ active: true, onToggle: () => true, onDismiss: lateDismiss });
    expect(lateDismiss.calledOnce).to.be.true;
    expect(Boolean(document.querySelector('.milo-preflight-overlay'))).to.be.false;
  });

  it('preserves focus when slow SEO checks settle and never reverts to Checking Preflight', async () => {
    const { clearPreflightCache } = await import('../../libs/blocks/preflight/checks/preflightApi.js');
    clearPreflightCache();
    fakeClock();

    let releaseLinkCheck;
    const linkPending = new Promise((resolve) => { releaseLinkCheck = resolve; });
    const link = document.createElement('a');
    link.href = `${window.location.origin}/slow-seo-link`;
    link.textContent = 'Slow link';
    document.body.append(link);

    window.fetch.withArgs(sinon.match('/slow-seo-link')).callsFake(() => linkPending);

    const modUrl = '../../libs/utils/preflight-notification.js?slow-seo';
    const { default: showSlow, registerDiffControl: regDiff } = await import(modUrl);
    const unregister = regDiff({ active: true, onToggle: () => true, onDismiss: () => {} });

    const showPromise = showSlow();
    await drive(new Promise((resolve) => {
      const poll = () => {
        if (document.querySelector('.preflight-dock .preflight-collapse-btn')) resolve();
        else setTimeout(poll, 250);
      };
      poll();
    }));

    const dock = document.querySelector('.milo-preflight-overlay.preflight-dock');
    const collapseBtn = dock.querySelector('.preflight-collapse-btn');
    collapseBtn.focus();
    expect(document.activeElement === collapseBtn).to.be.true;

    // Settle the slow SEO check while focus is inside the dock: focus must stay on collapseBtn.
    releaseLinkCheck({ ok: false, status: 404 });
    await drive(showPromise);
    expect(document.activeElement === collapseBtn).to.be.true;
    unregister();
    dock.remove();

    // Also verify hiding while a slow SEO check is STILL pending never shows "Checking Preflight…".
    clearPreflightCache();
    let releaseSecond;
    const secondPending = new Promise((resolve) => { releaseSecond = resolve; });
    window.fetch.withArgs(sinon.match('/slow-seo-link')).callsFake(() => secondPending);

    const modUrl2 = '../../libs/utils/preflight-notification.js?hide-during-seo';
    const { default: showSlow2, registerDiffControl: regDiff2 } = await import(modUrl2);
    const unregister2 = regDiff2({ active: true, onToggle: () => true, onDismiss: () => {} });
    const showPromise2 = showSlow2();
    await drive(new Promise((resolve) => {
      const poll = () => {
        if (document.querySelector('.preflight-dock .preflight-mute-page-btn')) resolve();
        else setTimeout(poll, 250);
      };
      poll();
    }));

    const dock2 = document.querySelector('.milo-preflight-overlay.preflight-dock');
    dock2.querySelector('.preflight-mute-page-btn').click();
    pressEscapeOn(dock2);
    expect(Boolean(dock2.querySelector('.preflight-diff-only'))).to.be.true;
    expect(Boolean(dock2.querySelector('.preflight-checking-chip'))).to.be.false;

    releaseSecond({ ok: false, status: 404 });
    await drive(showPromise2);
    unregister2();
    unmuteNotification();
    link.remove();
  });
});
