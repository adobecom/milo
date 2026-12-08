import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import autoHighlightUnpublished from '../../../../../libs/blocks/preflight/checks/diff/autoHighlight.js';
import { clearHighlights } from '../../../../../libs/blocks/preflight/panels/diff-onpage.js';
import { clearPageStatusCache } from '../../../../../libs/blocks/preflight/checks/adminStatus.js';

const PAGE_HTML = '<body><div><p>Same text</p><img src="/icons/new.svg" alt=""></div></body>';
const PREVIEW = 'Thu, 02 Jan 2026 00:00:00 GMT';
const LIVE = 'Wed, 01 Jan 2026 00:00:00 GMT';

const parseUrl = (url) => new URL(String(url), window.location.origin);

function stubFetch(statusByPath) {
  return sinon.stub(window, 'fetch').callsFake((url) => {
    const parsed = parseUrl(url);
    if (parsed.hostname !== 'admin.hlx.page') {
      return Promise.resolve({ ok: true, text: () => Promise.resolve(PAGE_HTML) });
    }
    const [, path] = parsed.pathname.match(/\/main(\/.*)/);
    const { preview, live } = statusByPath[path] || { preview: LIVE, live: LIVE };
    const json = { preview: { lastModified: preview }, live: { lastModified: live } };
    return Promise.resolve({ ok: true, json: () => Promise.resolve(json) });
  });
}

describe('preflight auto highlight', () => {
  let main;

  beforeEach(() => {
    main = document.createElement('main');
    main.innerHTML = '<div><p>Same text</p><img src="/icons/new.svg" alt=""></div>';
    document.body.append(main);
  });

  afterEach(() => {
    clearHighlights(main);
    main.remove();
    sinon.restore();
    clearPageStatusCache();
  });

  it('frames an unpublished dependency even when the page itself has no unpublished changes', async () => {
    stubFetch({ '/icons/new.svg': { preview: PREVIEW, live: undefined } });

    await autoHighlightUnpublished(true);

    expect(main.querySelector('div > img')).to.exist;
    expect(main.querySelector('.preflight-diff-overlay-layer > .preflight-diff-overlay.is-added')).to.exist;
    expect(main.querySelector('p .preflight-diff-overlay')).to.not.exist;
  });

  it('frames nothing when the page and its dependencies are all published', async () => {
    stubFetch({});

    await autoHighlightUnpublished(true);

    expect(main.querySelector('.preflight-diff-overlay')).to.not.exist;
  });

  it('frames an unpublished dependency once when the page diff already marks it as new', async () => {
    sinon.stub(window, 'fetch').callsFake((url) => {
      const parsed = parseUrl(url);
      if (parsed.hostname === 'admin.hlx.page') {
        const json = { preview: { lastModified: PREVIEW }, live: { lastModified: parsed.pathname.endsWith('/new.svg') ? undefined : LIVE } };
        return Promise.resolve({ ok: true, json: () => Promise.resolve(json) });
      }
      const html = parsed.hostname.endsWith('.aem.live') ? '<body><div><p>Same text</p></div></body>' : PAGE_HTML;
      return Promise.resolve({ ok: true, text: () => Promise.resolve(html) });
    });

    await autoHighlightUnpublished(true);

    expect(main.querySelectorAll('.preflight-diff-overlay')).to.have.length(1);
  });

  it('reads the fragments on the page after the page diff has been fetched', async () => {
    let releasePageFetch;
    const pageFetchGate = new Promise((resolve) => { releasePageFetch = resolve; });
    sinon.stub(window, 'fetch').callsFake((url) => {
      const parsed = parseUrl(url);
      if (parsed.hostname === 'admin.hlx.page') {
        const status = { preview: { lastModified: PREVIEW }, live: { lastModified: LIVE } };
        return Promise.resolve({ ok: true, json: () => Promise.resolve(status) });
      }
      return pageFetchGate.then(() => ({ ok: true, text: () => Promise.resolve(PAGE_HTML) }));
    });

    const run = autoHighlightUnpublished(true);
    const fragment = Object.assign(document.createElement('div'), { className: 'fragment' });
    fragment.dataset.path = '/fragments/late';
    main.firstElementChild.append(fragment);
    releasePageFetch();
    await run;

    const fetched = window.fetch.getCalls().map(({ args }) => parseUrl(args[0]).pathname);
    expect(fetched.some((pathname) => pathname.includes('/fragments/late'))).to.equal(true);
  });

  it('paints page highlights immediately without waiting for throttled dependency status calls', async () => {
    let releaseDependencyStatus;
    const dependencyGate = new Promise((resolve) => { releaseDependencyStatus = resolve; });
    const liveHtml = '<body><div><p>Old text</p><img src="/icons/new.svg" alt=""></div></body>';
    sinon.stub(window, 'fetch').callsFake((url) => {
      const parsed = parseUrl(url);
      if (parsed.hostname === 'admin.hlx.page') {
        if (parsed.pathname.endsWith('/new.svg')) {
          return dependencyGate.then(() => ({
            ok: true,
            json: () => Promise.resolve({
              preview: { lastModified: PREVIEW },
              live: { lastModified: undefined },
            }),
          }));
        }
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            preview: { lastModified: PREVIEW },
            live: { lastModified: LIVE },
          }),
        });
      }
      const html = parsed.hostname.endsWith('.aem.live') ? liveHtml : PAGE_HTML;
      return Promise.resolve({ ok: true, text: () => Promise.resolve(html) });
    });

    const run = autoHighlightUnpublished(true);
    await new Promise((resolve) => {
      const obs = new MutationObserver(() => {
        if (main.querySelector('p > .preflight-diff-overlay.is-modified')) {
          obs.disconnect();
          resolve();
        }
      });
      obs.observe(main, { childList: true, subtree: true });
    });

    expect(main.querySelector('p > .preflight-diff-overlay.is-modified')).to.exist;
    expect(main.querySelector('.preflight-diff-overlay-layer')).to.not.exist;

    releaseDependencyStatus();
    await run;

    expect(main.querySelector('p > .preflight-diff-overlay.is-modified')).to.exist;
    expect(main.querySelector('.preflight-diff-overlay-layer > .preflight-diff-overlay.is-added')).to.exist;
  });

  it('cancels pending dependency highlights if the user navigates away via popstate', async () => {
    let releaseDependencyStatus;
    const dependencyGate = new Promise((resolve) => { releaseDependencyStatus = resolve; });
    sinon.stub(window, 'fetch').callsFake((url) => {
      const parsed = parseUrl(url);
      if (parsed.hostname === 'admin.hlx.page' && parsed.pathname.endsWith('/new.svg')) {
        return dependencyGate.then(() => ({
          ok: true,
          json: () => Promise.resolve({
            preview: { lastModified: PREVIEW },
            live: { lastModified: undefined },
          }),
        }));
      }
      if (parsed.hostname === 'admin.hlx.page') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            preview: { lastModified: LIVE },
            live: { lastModified: LIVE },
          }),
        });
      }
      return Promise.resolve({ ok: true, text: () => Promise.resolve(PAGE_HTML) });
    });

    const run = autoHighlightUnpublished(true);
    window.dispatchEvent(new PopStateEvent('popstate'));
    releaseDependencyStatus();
    await run;

    expect(main.querySelector('.preflight-diff-overlay')).to.not.exist;
  });

  it('keeps highlights hidden after the user clicks Hide before dependency results arrive', async () => {
    let releaseDependencyStatus;
    const dependencyGate = new Promise((resolve) => { releaseDependencyStatus = resolve; });
    const liveHtml = '<body><div><p>Old text</p><img src="/icons/new.svg" alt=""></div></body>';
    sinon.stub(window, 'fetch').callsFake((url) => {
      const parsed = parseUrl(url);
      if (parsed.hostname !== 'admin.hlx.page') {
        const html = parsed.hostname.endsWith('.aem.live') ? liveHtml : PAGE_HTML;
        return Promise.resolve({ ok: true, text: () => Promise.resolve(html) });
      }
      const isDependency = parsed.pathname.endsWith('/new.svg');
      const live = { lastModified: isDependency ? undefined : LIVE };
      const json = { preview: { lastModified: PREVIEW }, live };
      const status = { ok: true, json: () => Promise.resolve(json) };
      return isDependency ? dependencyGate.then(() => status) : Promise.resolve(status);
    });

    const run = autoHighlightUnpublished(true);
    await new Promise((resolve) => {
      const obs = new MutationObserver(() => {
        if (main.querySelector('p > .preflight-diff-overlay')) {
          obs.disconnect();
          resolve();
        }
      });
      obs.observe(main, { childList: true, subtree: true });
    });
    document.querySelector('.preflight-diff-control-hide').click();
    releaseDependencyStatus();
    await run;

    expect(main.querySelectorAll('.preflight-diff-overlay').length).to.equal(0);
    expect(document.querySelector('.preflight-diff-control-hide').textContent).to.equal('Show');
  });

  it('drops page highlights and skips the dependency paint when popstate fires while dependencies are pending', async () => {
    let releaseDependencyStatus;
    const dependencyGate = new Promise((resolve) => { releaseDependencyStatus = resolve; });
    const liveHtml = '<body><div><p>Old text</p><img src="/icons/new.svg" alt=""></div></body>';
    sinon.stub(window, 'fetch').callsFake((url) => {
      const parsed = parseUrl(url);
      if (parsed.hostname !== 'admin.hlx.page') {
        const html = parsed.hostname.endsWith('.aem.live') ? liveHtml : PAGE_HTML;
        return Promise.resolve({ ok: true, text: () => Promise.resolve(html) });
      }
      const isDependency = parsed.pathname.endsWith('/new.svg');
      const live = { lastModified: isDependency ? undefined : LIVE };
      const json = { preview: { lastModified: PREVIEW }, live };
      const status = { ok: true, json: () => Promise.resolve(json) };
      return isDependency ? dependencyGate.then(() => status) : Promise.resolve(status);
    });

    const run = autoHighlightUnpublished(true);
    await new Promise((resolve) => {
      const obs = new MutationObserver(() => {
        if (main.querySelector('p > .preflight-diff-overlay')) {
          obs.disconnect();
          resolve();
        }
      });
      obs.observe(main, { childList: true, subtree: true });
    });
    window.dispatchEvent(new PopStateEvent('popstate'));
    releaseDependencyStatus();
    await run;

    expect(main.querySelectorAll('.preflight-diff-overlay').length).to.equal(0);
  });
});
