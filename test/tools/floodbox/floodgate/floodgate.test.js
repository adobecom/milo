/* eslint-disable no-underscore-dangle, object-curly-newline */
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
// eslint-disable-next-line import/no-unresolved
import { render } from 'https://da.live/deps/lit/dist/index.js';

import {
  readPromoteIgnorePaths,
  applyPromoteIgnore,
  prepareFilesForPromote,
  preparePathsForDelete,
} from '../../../../tools/floodbox/floodgate/floodgate-workflows.js';
import {
  aemUrlToPageUrl,
  getDoneSteps,
  renderDoneStepCard,
  stripAdminPreviewPrefixForDisplay,
} from '../../../../tools/floodbox/floodgate/floodgate-render.js';

/** Mock da.live fetches; avoids WTR disallowed-external-fetch console errors. */
function mockDaLiveFetchResponse(url) {
  const u = String(url);
  if (u.includes('.css') || u.includes('/styles/')) {
    return new Response('/* mock */', { status: 200, headers: { 'Content-Type': 'text/css' } });
  }
  if (u.endsWith('.svg') || u.includes('/icons/') || u.includes('Smock_')) {
    return new Response('<svg xmlns="http://www.w3.org/2000/svg"></svg>', { status: 200, headers: { 'Content-Type': 'image/svg+xml' } });
  }
  if (u.includes('floodgate/config.json') || u.includes('.milo/floodgate')) {
    return new Response(JSON.stringify({ data: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  return new Response('', { status: 200 });
}

function resolveFetchUrl(input) {
  if (typeof input === 'string') return input;
  if (input instanceof Request) return input.url;
  return String(input?.url ?? input ?? '');
}

function installDaLiveFetchStub() {
  const passThrough = window.fetch.bind(window);
  sinon.stub(window, 'fetch').callsFake((input, init) => {
    const s = resolveFetchUrl(input);
    if (s.includes('da.live') || s.includes('admin.da.live')) {
      return Promise.resolve(mockDaLiveFetchResponse(s));
    }
    return passThrough(input, init);
  });
}

before(async () => {
  installDaLiveFetchStub();
  await import('../../../../tools/floodbox/floodgate/floodgate.js');
});

function createComponent() {
  const el = document.createElement('milo-floodgate');
  el.token = 'test-token';
  el.email = 'user@test.com';
  document.body.appendChild(el);
  return el;
}

function removeComponent(el) {
  el?.remove();
}

describe('MiloFloodgate', () => {
  let el;

  afterEach(() => {
    removeComponent(el);
    document.querySelectorAll('milo-floodgate').forEach((node) => node.remove());
    el = null;
    sinon.restore();
    installDaLiveFetchStub();
    sessionStorage.removeItem('floodgate-paths');
  });

  describe('constructor defaults', () => {
    it('sets default state properties', () => {
      el = createComponent();
      expect(el._selectedOption).to.equal('fgCopy');
      expect(el._selectedColor).to.equal('');
      expect(el._org).to.equal('');
      expect(el._sourceRepo).to.equal('');
      expect(el._canStart).to.be.false;
      expect(el._finding).to.be.false;
      expect(el._actionReady).to.be.false;
      expect(el._done).to.be.false;
      expect(el._accessMode).to.equal('unknown');
      expect(el._accessBlockScope).to.equal('none');
      expect(el._configLoading).to.be.false;
      expect(el._filesToProcess).to.deep.equal([]);
      expect(el._copiedErrorList).to.deep.equal([]);
      expect(el._promoteErrorList).to.deep.equal([]);
    });
  });

  describe('_applyAccessResult', () => {
    beforeEach(() => {
      el = createComponent();
    });

    it('sets full access mode', () => {
      el._applyAccessResult({ mode: 'full', blockScope: 'none' });
      expect(el._accessMode).to.equal('full');
      expect(el._accessBlockScope).to.equal('none');
      expect(el._errorMessage).to.equal('');
    });

    it('sets blocked mode with error message for all scope', () => {
      el._applyAccessResult({ mode: 'blocked', blockScope: 'all', errorMessage: 'Not authorized' });
      expect(el._accessMode).to.equal('blocked');
      expect(el._accessBlockScope).to.equal('all');
      expect(el._errorMessage).to.equal('Not authorized');
    });

    it('sets error message for paths scope', () => {
      el._applyAccessResult({ mode: 'blocked', blockScope: 'paths', errorMessage: 'Bad paths' });
      expect(el._errorMessage).to.equal('Bad paths');
    });

    it('sets error message for operation scope', () => {
      el._applyAccessResult({ mode: 'blocked', blockScope: 'operation', errorMessage: 'No promote' });
      expect(el._errorMessage).to.equal('No promote');
    });

    it('clears error when not blocked', () => {
      el._errorMessage = 'old error';
      el._applyAccessResult({ mode: 'draftsOnly', blockScope: 'none', infoMessage: 'Drafts only' });
      expect(el._errorMessage).to.equal('');
      expect(el._accessInfoMessage).to.equal('Drafts only');
    });
  });

  describe('_accessBlocksFind', () => {
    beforeEach(() => {
      el = createComponent();
    });

    it('blocks when there is no token', () => {
      el.token = '';
      expect(el._accessBlocksFind()).to.be.true;
    });

    it('blocks when config is loading', () => {
      el._configLoading = true;
      expect(el._accessBlocksFind()).to.be.true;
    });

    it('blocks when config is not a FloodgateConfig instance', () => {
      el._floodgateConfig = {};
      expect(el._accessBlocksFind()).to.be.true;
    });

    it('blocks when scope is all', () => {
      // Need a real FloodgateConfig to get past the instanceof check
      const FloodgateConfig = el._floodgateConfig.constructor;
      el._floodgateConfig = Object.create(FloodgateConfig.prototype);
      el._accessBlockScope = 'all';
      expect(el._accessBlocksFind()).to.be.true;
    });

    it('blocks when scope is paths', () => {
      el._accessBlockScope = 'paths';
      expect(el._accessBlocksFind()).to.be.true;
    });

    it('blocks when scope is operation', () => {
      el._accessBlockScope = 'operation';
      expect(el._accessBlocksFind()).to.be.true;
    });

    it('does not block when token present, config loaded, and scope is none', async () => {
      // Import FloodgateConfig to create a real instance
      const { default: FC } = await import('../../../../tools/floodbox/floodgate/floodgate-config.js');
      el._floodgateConfig = new FC('org', 'repo', 'token');
      el._configLoading = false;
      el._accessBlockScope = 'none';
      expect(el._accessBlocksFind()).to.be.false;
    });
  });

  describe('paste-to-promote (-fg- detection)', () => {
    async function setLoadedConfig(element, {
      colors = ['pink', 'blue'],
      allAccessUsers = ['user@test.com'],
      copyOnlyUsers = [],
      draftsAllowed = false,
      org = 'adobecom',
      sourceRepo = 'da-events',
    } = {}) {
      const { default: FC } = await import('../../../../tools/floodbox/floodgate/floodgate-config.js');
      const cfg = new FC(org, sourceRepo, 'test-token');
      cfg.colors = colors;
      cfg.allAccessUsers = allAccessUsers;
      cfg.copyOnlyUsers = copyOnlyUsers;
      cfg.draftsAllowed = draftsAllowed;
      element._floodgateConfig = cfg;
      // Match context so handleInputChange does not trigger a config reload.
      element._configContextKey = `${org}|${sourceRepo}`;
      element._prevOrg = org;
      element._prevSourceRepo = sourceRepo;
      return cfg;
    }

    const change = (element, value) => element.handleInputChange({ target: { value } });

    beforeEach(() => {
      el = createComponent();
    });

    it('switches to promote, locks, and derives repos from an fg path', () => {
      change(el, '/adobecom/da-events-fg-pink/events/my/stuff');
      expect(el._selectedColor).to.equal('pink');
      expect(el._selectedOption).to.equal('fgPromote');
      expect(el._fgPathLock).to.be.true;
      expect(el._sourceRepo).to.equal('da-events');
      expect(el._floodgateRepo).to.equal('da-events-fg-pink');
    });

    it('keeps Delete selected when an fg path is pasted while Delete is active', () => {
      el._selectedOption = 'fgDelete';
      change(el, '/adobecom/da-events-fg-pink/a');
      expect(el._selectedOption).to.equal('fgDelete');
      expect(el._fgPathLock).to.be.true;
    });

    it('disables the Copy option and color select while locked', async () => {
      change(el, '/adobecom/da-events-fg-pink/a');
      await el.updateComplete;
      const copyOption = el.shadowRoot.querySelector('.action-select option[value="fgCopy"]');
      const colorSelect = el.shadowRoot.querySelector('.color-select');
      expect(copyOption.disabled).to.be.true;
      expect(colorSelect.disabled).to.be.true;
    });

    it('flags a conflict for two different colors and preserves the error', () => {
      change(el, '/adobecom/da-events-fg-pink/a\n/adobecom/da-events-fg-blue/b');
      expect(el._fgPathLock).to.be.true;
      expect(el._canStart).to.be.false;
      expect(el._repoReady).to.be.false;
      expect(el._errorMessage).to.contain('Multiple floodgate colors');
    });

    it('allows plain paths mixed with a single fg color', () => {
      change(el, '/adobecom/da-events/a\n/adobecom/da-events-fg-pink/b');
      expect(el._selectedColor).to.equal('pink');
      expect(el._sourceRepo).to.equal('da-events');
      expect(el._canStart).to.be.true;
    });

    it('does not overwrite a detected color with the config default (TRAP 1)', async () => {
      // Deterministically drive a config load whose default first color is blue,
      // while a pasted fg path has already set the color to pink under the lock.
      sinon.restore();
      sinon.stub(window, 'fetch').callsFake((input) => {
        const u = resolveFetchUrl(input);
        if (u.includes('floodgate/config.json')) {
          return Promise.resolve(new Response(
            JSON.stringify({ data: [{ key: 'colors', value: 'blue,pink' }] }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ));
        }
        return Promise.resolve(mockDaLiveFetchResponse(u));
      });
      el._fgPathLock = true;
      el._selectedColor = 'pink';
      el._org = 'adobecom';
      el._sourceRepo = 'da-events';
      await el._loadFloodgateConfig();
      expect(el._floodgateConfig.colors).to.eql(['blue', 'pink']);
      expect(el._selectedColor).to.equal('pink');
    });

    it('blocks an unknown color not in config', async () => {
      await setLoadedConfig(el, { colors: ['pink', 'blue'] });
      change(el, '/adobecom/da-events-fg-purple/a');
      el._evaluateAccess();
      expect(el._fgColorInvalid).to.be.true;
      expect(el._accessBlocksFind()).to.be.true;
      expect(el._errorMessage).to.contain('purple');
    });

    it('does not force copy for a copyOnly user on fg paths (TRAP 2)', async () => {
      await setLoadedConfig(el, {
        colors: ['pink'],
        allAccessUsers: [],
        copyOnlyUsers: ['user@test.com'],
      });
      change(el, '/adobecom/da-events-fg-pink/a');
      el._evaluateAccess();
      expect(el._selectedOption).to.equal('fgPromote');
      expect(el._accessBlocksFind()).to.be.true;
      expect(el._errorMessage).to.contain('Promote and Delete');
    });

    it('evaluates access against the source repo, never the floodgate repo', async () => {
      const cfg = await setLoadedConfig(el, { colors: ['pink'] });
      change(el, '/adobecom/da-events-fg-pink/a');
      el._evaluateAccess();
      expect(el._sourceRepo).to.equal('da-events');
      expect(cfg.repo).to.equal('da-events');
    });

    it('prevents switching to Copy while locked', () => {
      change(el, '/adobecom/da-events-fg-pink/a');
      el.handleOptionChange({ target: { value: 'fgCopy' } });
      expect(el._selectedOption).to.equal('fgPromote');
    });

    it('no-ops color change while locked', () => {
      change(el, '/adobecom/da-events-fg-pink/a');
      el.handleColorChange({ target: { value: 'blue' } });
      expect(el._selectedColor).to.equal('pink');
    });

    it('clears the lock when fg paths are removed', () => {
      change(el, '/adobecom/da-events-fg-pink/a');
      expect(el._fgPathLock).to.be.true;
      change(el, '/adobecom/da-events/a');
      expect(el._fgPathLock).to.be.false;
      expect(el._sourceRepo).to.equal('da-events');
    });
  });

  describe('tabUi', () => {
    beforeEach(() => {
      el = createComponent();
    });

    it('returns copy tabs by default', () => {
      el._selectedOption = 'fgCopy';
      const tabs = el.tabUi;
      expect(tabs.map((t) => t.id)).to.deep.equal(['find', 'copy', 'done']);
    });

    it('includes preview tab when previewAfterCopy is on', () => {
      el._selectedOption = 'fgCopy';
      el._previewAfterCopy = true;
      const tabs = el.tabUi;
      expect(tabs.map((t) => t.id)).to.deep.equal(['find', 'copy', 'preview', 'done']);
    });

    it('returns promote tabs', () => {
      el._selectedOption = 'fgPromote';
      const tabs = el.tabUi;
      expect(tabs.map((t) => t.id)).to.deep.equal(['find', 'promote', 'preview', 'done']);
    });

    it('includes publish tab when publishAfterPromote is on', () => {
      el._selectedOption = 'fgPromote';
      el._publishAfterPromote = true;
      const tabs = el.tabUi;
      expect(tabs.map((t) => t.id)).to.include('publish');
    });

    it('returns delete tabs', () => {
      el._selectedOption = 'fgDelete';
      const tabs = el.tabUi;
      expect(tabs.map((t) => t.id)).to.deep.equal(['find', 'unpublish', 'delete', 'done']);
    });
  });

  describe('removeFile', () => {
    beforeEach(() => {
      el = createComponent();
    });

    it('removes a file by path', () => {
      el._filesToProcess = ['/a', '/b', '/c'];
      el.removeFile('/b');
      expect(el._filesToProcess).to.deep.equal(['/a', '/c']);
    });

    it('is a no-op when the path is not in the list', () => {
      el._filesToProcess = ['/a', '/b', '/c'];
      el.removeFile('/missing');
      expect(el._filesToProcess).to.deep.equal(['/a', '/b', '/c']);
    });
  });

  describe('handleCancel', () => {
    beforeEach(() => {
      el = createComponent();
    });

    it('sets cancelled flag', () => {
      el.handleCancel();
      expect(el._cancelled).to.be.true;
    });

    it('aborts the abort controller when one is present', () => {
      el._abortController = new AbortController();
      const { signal } = el._abortController;
      expect(signal.aborted).to.be.false;
      el.handleCancel();
      expect(signal.aborted).to.be.true;
    });

    it('is safe when no abort controller has been created yet', () => {
      el._abortController = null;
      expect(() => el.handleCancel()).to.not.throw();
      expect(el._cancelled).to.be.true;
    });
  });

  describe('showConfirmDialog / handleConfirm / handleDialogCancel', () => {
    beforeEach(() => {
      el = createComponent();
    });

    it('opens dialog with type and message', () => {
      el.showConfirmDialog('delete', 'Are you sure?');
      expect(el._showDialog).to.be.true;
      expect(el._dialogType).to.equal('delete');
      expect(el._dialogMessage).to.equal('Are you sure?');
    });

    it('handleDialogCancel closes the dialog', () => {
      el.showConfirmDialog('copy', 'msg');
      el.handleDialogCancel({ preventDefault: () => {} });
      expect(el._showDialog).to.be.false;
      expect(el._dialogType).to.equal('');
    });
  });

  describe('prepareFilesForPromote', () => {
    beforeEach(() => {
      el = createComponent();
      el._org = 'myorg';
      el._sourceRepo = 'myrepo';
      el._selectedColor = 'pink';
    });

    it('maps source paths to fg paths with extensions', () => {
      el._filesToProcess = ['/myorg/myrepo/page'];
      const result = prepareFilesForPromote(el);
      expect(result).to.deep.equal([
        { path: '/myorg/myrepo-fg-pink/page.html', ext: 'html', name: 'page' },
      ]);
    });

    it('preserves existing extensions', () => {
      el._filesToProcess = ['/myorg/myrepo/data.json'];
      const result = prepareFilesForPromote(el);
      expect(result).to.deep.equal([
        { path: '/myorg/myrepo-fg-pink/data.json', ext: 'json', name: 'data.json' },
      ]);
    });
  });

  describe('preparePathsForDelete', () => {
    beforeEach(() => {
      el = createComponent();
      el._org = 'myorg';
      el._sourceRepo = 'myrepo';
      el._selectedColor = 'blue';
    });

    it('maps source paths to fg paths', () => {
      el._filesToProcess = ['/myorg/myrepo/page', '/myorg/myrepo/file.json'];
      const result = preparePathsForDelete(el);
      expect(result).to.deep.equal([
        '/myorg/myrepo-fg-blue/page.html',
        '/myorg/myrepo-fg-blue/file.json',
      ]);
    });
  });

  describe('readPromoteIgnorePaths', () => {
    beforeEach(() => {
      el = createComponent();
    });

    it('reads paths from config getPromoteIgnorePaths', () => {
      el._floodgateConfig = {
        getPromoteIgnorePaths: () => ['/placeholders.json', '/metadata.json'],
      };
      readPromoteIgnorePaths(el);
      expect(el._promoteIgnorePaths).to.deep.equal(['/placeholders.json', '/metadata.json']);
    });

    it('appends .html to paths without extension or trailing slash', () => {
      el._floodgateConfig = {
        getPromoteIgnorePaths: () => ['/my-page'],
      };
      readPromoteIgnorePaths(el);
      expect(el._promoteIgnorePaths).to.deep.equal(['/my-page.html']);
    });

    it('handles missing getPromoteIgnorePaths gracefully', () => {
      el._floodgateConfig = {};
      readPromoteIgnorePaths(el);
      expect(el._promoteIgnorePaths).to.deep.equal([]);
    });

    it('keeps wildcard paths without appending .html', () => {
      el._floodgateConfig = { getPromoteIgnorePaths: () => ['/summit25/*', '/promo*'] };
      readPromoteIgnorePaths(el);
      expect(el._promoteIgnorePaths).to.deep.equal(['/summit25/*', '/promo*']);
    });
  });

  describe('applyPromoteIgnore', () => {
    beforeEach(() => {
      el = createComponent();
    });

    it('filters files that match ignore paths', () => {
      el._filesToProcess = ['/org/repo/page.html', '/org/repo/placeholders.json', '/org/repo/other.html'];
      el._promoteIgnorePaths = ['/placeholders.json'];
      applyPromoteIgnore(el);
      expect(el._filesToProcess).to.deep.equal(['/org/repo/page.html', '/org/repo/other.html']);
      expect(el._promoteIgnoreList).to.deep.equal([
        { href: '/org/repo/placeholders.json', status: 'Ignored' },
      ]);
    });

    it('filters folder-based ignore paths', () => {
      el._filesToProcess = ['/org/repo/summit25/page.html', '/org/repo/other.html'];
      el._promoteIgnorePaths = ['/summit25/'];
      applyPromoteIgnore(el);
      expect(el._filesToProcess).to.deep.equal(['/org/repo/other.html']);
    });

    it('filters wildcard ignore paths', () => {
      el._filesToProcess = [
        '/org/repo/summit25/page',
        '/org/repo/summit25/sub/data.json',
        '/org/repo/promo-a',
        '/org/repo/other',
      ];
      el._promoteIgnorePaths = ['/org/repo/summit25/*', '/promo*'];
      applyPromoteIgnore(el);
      expect(el._filesToProcess).to.deep.equal(['/org/repo/other']);
      expect(el._promoteIgnoreList).to.have.length(3);
    });

    it('matches extensionless pages against normalized ignore paths', () => {
      el._filesToProcess = ['/org/repo/page', '/org/repo/other'];
      el._promoteIgnorePaths = ['/page.html'];
      applyPromoteIgnore(el);
      expect(el._filesToProcess).to.deep.equal(['/org/repo/other']);
      expect(el._promoteIgnoreList).to.deep.equal([
        { href: '/org/repo/page', status: 'Ignored' },
      ]);
    });
  });

  describe('promote path report', () => {
    let createUrl;
    let click;
    let clock;

    beforeEach(async () => {
      el = createComponent();
      el._selectedOption = 'fgPromote';
      el._tabUiStart = true;
      el._startFind = true;
      el._actionReady = true;
      el._filesToProcess = [
        '/org/repo/page',
        '/org/repo/fragments/banner',
        '/org/repo/assets/image.png',
        '/org/repo/metadata.json',
      ];
      el._fragmentsAssets = new Set(['/org/repo/fragments/banner', '/org/repo/assets/image.png']);
      el._floodgateConfig = { getPromoteIgnorePaths: () => ['/metadata.json'] };
      await el.updateComplete;
      clock = sinon.useFakeTimers();
      createUrl = sinon.stub(URL, 'createObjectURL').returns('blob:test-report');
      sinon.stub(URL, 'revokeObjectURL');
      click = sinon.stub(HTMLAnchorElement.prototype, 'click');
    });

    async function downloadReport() {
      el.shadowRoot.querySelector('.promote-report-btn').click();
      const blob = createUrl.firstCall.args[0];
      const link = click.firstCall.thisValue;
      expect(blob.type).to.equal('text/plain;charset=utf-8');
      expect(link.download).to.equal('promote-paths.txt');
      expect(link.href).to.equal('blob:test-report');
      expect(link.isConnected).to.be.false;
      clock.tick(0);
      expect(URL.revokeObjectURL.calledOnceWithExactly('blob:test-report')).to.be.true;
      return blob.text();
    }

    it('downloads pages, fragments and assets in list order, excluding configured ignores', async () => {
      expect(await downloadReport()).to.equal(
        '/org/repo/page\n/org/repo/fragments/banner\n/org/repo/assets/image.png',
      );
      expect(el._filesToProcess).to.have.length(4);
      expect(el._promoteIgnoreList).to.deep.equal([]);
      expect(el._actionReady).to.be.true;
      expect(el._startPromote).to.be.false;
    });

    it('reads the latest ignore textarea and excludes pages and folders', async () => {
      el._promoteIgnore = true;
      el.requestUpdate();
      await el.updateComplete;
      el.shadowRoot.querySelector('textarea[name="promote-ignore-paths"]').value = ' /page \n\n/fragments/\n';
      expect(await downloadReport()).to.equal('/org/repo/assets/image.png');
      expect(el._filesToProcess).to.have.length(4);
    });

    it('downloads an empty report when every path is ignored', async () => {
      el._promoteIgnore = true;
      el.requestUpdate();
      await el.updateComplete;
      el.shadowRoot.querySelector('textarea[name="promote-ignore-paths"]').value = '/org/repo/';
      expect(await downloadReport()).to.equal('');
    });

    it('only displays the report button for promote', async () => {
      const button = el.shadowRoot.querySelector('.promote-report-btn');
      expect(button.textContent).to.equal('Get Report');
      expect(button.parentElement.classList.contains('find-cards')).to.be.true;
      expect(button.disabled).to.be.false;
      el._selectedOption = 'fgCopy';
      el.requestUpdate();
      await el.updateComplete;
      expect(el.shadowRoot.querySelector('.promote-report-btn')).to.be.null;
      el._selectedOption = 'fgDelete';
      el.requestUpdate();
      await el.updateComplete;
      expect(el.shadowRoot.querySelector('.promote-report-btn')).to.be.null;
    });

    it('aligns the report with the top of the pills and the right of Start Promote', () => {
      const report = el.shadowRoot.querySelector('.promote-report-btn').getBoundingClientRect();
      const total = el.shadowRoot.querySelector('.find-cards .detail-card:last-of-type').getBoundingClientRect();
      const start = el.shadowRoot.querySelector('.find-header-actions .accent').getBoundingClientRect();
      expect(report.width).to.be.greaterThan(0);
      expect(report.top).to.equal(total.top);
      expect(report.right).to.equal(start.right);
      expect(report.top).to.be.greaterThan(start.bottom);
    });

    [900, 700, 500, 360, 280].forEach((width) => {
      it(`keeps pills and actions within a ${width}px component without overlap`, () => {
        el.style.width = `${width}px`;
        el.style.maxWidth = 'none';
        el.style.fontSize = '18px';
        el.style.setProperty('--spacing-200', '12px');
        el.style.setProperty('--spacing-300', '18px');
        el.style.setProperty('--spacing-400', '24px');
        const root = el.shadowRoot;
        const container = root.querySelector('.find-cards');
        const bounds = container.getBoundingClientRect();
        const cards = [...container.children];
        cards.forEach((card, index) => {
          const rect = card.getBoundingClientRect();
          expect(rect.left).to.be.at.least(bounds.left - 1);
          expect(rect.right).to.be.at.most(bounds.right + 1);
          expect(card.scrollWidth).to.be.at.most(card.clientWidth + 1);
          cards.slice(index + 1).forEach((other) => {
            const otherRect = other.getBoundingClientRect();
            const overlaps = rect.left < otherRect.right && rect.right > otherRect.left
              && rect.top < otherRect.bottom && rect.bottom > otherRect.top;
            expect(overlaps).to.be.false;
          });
        });
        const report = root.querySelector('.promote-report-btn').getBoundingClientRect();
        expect(report.right).to.be.closeTo(bounds.right, 1);
        const header = root.querySelector('.find-header').getBoundingClientRect();
        root.querySelectorAll('.find-header-actions button').forEach((button) => {
          const rect = button.getBoundingClientRect();
          expect(rect.left).to.be.at.least(header.left - 1);
          expect(rect.right).to.be.at.most(header.right + 1);
        });
      });
    });

    it('disables the report button when there are no files', async () => {
      el._filesToProcess = [];
      el.requestUpdate();
      await el.updateComplete;
      expect(el.shadowRoot.querySelector('.promote-report-btn').disabled).to.be.true;
    });
  });

  describe('aemUrlToPageUrl', () => {
    it('converts admin preview URL to page URL', () => {
      const result = aemUrlToPageUrl('https://admin.aem.page/preview/myorg/myrepo/main/path/to/page');
      expect(result).to.equal('https://main--myrepo--myorg.aem.page/path/to/page');
    });

    it('converts admin live URL to live URL', () => {
      const result = aemUrlToPageUrl('https://admin.aem.page/live/myorg/myrepo/main/path/to/page');
      expect(result).to.equal('https://main--myrepo--myorg.aem.live/path/to/page');
    });

    it('returns original string for invalid URLs', () => {
      expect(aemUrlToPageUrl('not-a-url')).to.equal('not-a-url');
    });

    it('returns the original URL when the path is missing required segments', () => {
      // Missing org/repo/branch — would otherwise emit "main--undefined--undefined."
      expect(aemUrlToPageUrl('https://admin.aem.page/preview'))
        .to.equal('https://admin.aem.page/preview');
      expect(aemUrlToPageUrl('https://admin.aem.page/preview/myorg'))
        .to.equal('https://admin.aem.page/preview/myorg');
      expect(aemUrlToPageUrl('https://admin.aem.page/preview/myorg/myrepo'))
        .to.equal('https://admin.aem.page/preview/myorg/myrepo');
    });

    it('returns a bare host (no path) when only the branch segment is present', () => {
      const result = aemUrlToPageUrl('https://admin.aem.page/preview/myorg/myrepo/main');
      expect(result).to.equal('https://main--myrepo--myorg.aem.page');
    });
  });

  describe('stripAdminPreviewPrefixForDisplay', () => {
    it('strips admin preview prefix', () => {
      expect(stripAdminPreviewPrefixForDisplay('https://admin.aem.page/preview/org/repo/main/page'))
        .to.equal('/org/repo/main/page');
    });

    it('strips admin live (publish) prefix', () => {
      expect(stripAdminPreviewPrefixForDisplay('https://admin.hlx.page/live/org/repo/main/page'))
        .to.equal('/org/repo/main/page');
    });

    it('returns empty string for falsy input', () => {
      expect(stripAdminPreviewPrefixForDisplay(null)).to.equal('');
      expect(stripAdminPreviewPrefixForDisplay('')).to.equal('');
    });

    it('returns non-matching strings as-is', () => {
      expect(stripAdminPreviewPrefixForDisplay('/some/path')).to.equal('/some/path');
    });
  });

  describe('renderDoneStepCard', () => {
    it('renders publish errors in an expandable card', () => {
      const container = document.createElement('div');
      const cmp = {
        _publishErrorList: [{ href: 'https://admin.hlx.page/live/org/repo/main/adobe.link', status: 500 }],
      };
      render(renderDoneStepCard(cmp, { name: 'Publish', success: 5, errors: 1, duration: 6 }), container);
      const details = container.querySelector('details.done-step-expandable');
      expect(details).to.exist;
      expect(details.querySelector('.url-list-publish-errors h2').textContent).to.equal('Publish Errors');
      expect(details.querySelector('.url-path').textContent).to.equal('/org/repo/main/adobe.link');
      expect(details.querySelector('.url-status').textContent.trim()).to.equal('500');
    });

    it('renders a plain card when a step has no errors', () => {
      const container = document.createElement('div');
      render(renderDoneStepCard({}, { name: 'Publish', success: 6, errors: 0, duration: 6 }), container);
      expect(container.querySelector('details')).to.not.exist;
      expect(container.querySelector('.done-card-time').textContent).to.equal('6s');
    });
  });

  describe('getDoneSteps', () => {
    beforeEach(() => {
      el = createComponent();
    });

    it('returns copy steps for fgCopy', () => {
      el._selectedOption = 'fgCopy';
      el._copiedFilesCount = 5;
      el._copiedErrorList = [{ href: '/a', status: 500 }];
      el._copyDuration = 10;
      const { steps, allErrors } = getDoneSteps(el);
      expect(steps).to.have.length(1);
      expect(steps[0].name).to.equal('Copy');
      expect(steps[0].success).to.equal(5);
      expect(steps[0].errors).to.equal(1);
      expect(allErrors).to.have.length(1);
    });

    it('includes preview step for fgCopy when previewAfterCopy and previewDuration > 0', () => {
      el._selectedOption = 'fgCopy';
      el._previewAfterCopy = true;
      el._previewDuration = 5;
      el._copiedFilesCount = 3;
      el._copyDuration = 2;
      el._previewedFilesCount = 3;
      const { steps } = getDoneSteps(el);
      expect(steps).to.have.length(2);
      expect(steps[1].name).to.equal('Preview');
    });

    it('returns promote + preview steps for fgPromote', () => {
      el._selectedOption = 'fgPromote';
      el._promotedFilesCount = 4;
      el._promoteDuration = 3;
      el._previewedFilesCount = 4;
      el._previewDuration = 2;
      const { steps } = getDoneSteps(el);
      expect(steps.map((s) => s.name)).to.deep.equal(['Promote', 'Preview']);
    });

    it('returns unpublish + delete steps for fgDelete', () => {
      el._selectedOption = 'fgDelete';
      el._unpublishFilesCount = 2;
      el._unpublishDuration = 1;
      el._deletedFilesCount = 2;
      el._deleteDuration = 1;
      const { steps } = getDoneSteps(el);
      expect(steps.map((s) => s.name)).to.deep.equal(['Unpublish', 'Delete']);
    });
  });

  describe('_resetWorkflowState', () => {
    beforeEach(() => {
      el = createComponent();
    });

    it('resets workflow state but preserves org/repo/config', () => {
      el._org = 'myorg';
      el._sourceRepo = 'myrepo';
      el._selectedColor = 'pink';
      el._floodgateConfig = { some: 'config' };
      el._copiedFilesCount = 5;
      el._startCopy = true;
      el._done = true;

      el._resetWorkflowState();

      // Workflow state reset
      expect(el._copiedFilesCount).to.equal(0);
      expect(el._startCopy).to.be.false;
      expect(el._done).to.be.false;
      expect(el._filesToProcess).to.deep.equal([]);

      // Config/org/repo preserved
      expect(el._org).to.equal('myorg');
      expect(el._sourceRepo).to.equal('myrepo');
      expect(el._selectedColor).to.equal('pink');
    });
  });

  describe('resetState', () => {
    beforeEach(() => {
      el = createComponent();
    });

    it('fully resets including org, repo, config, and sessionStorage', () => {
      sessionStorage.setItem('floodgate-paths', 'test');
      el._org = 'myorg';
      el._sourceRepo = 'myrepo';
      el._selectedColor = 'pink';
      el._configContextKey = 'myorg|myrepo';

      el.resetState();

      expect(el._org).to.equal('');
      expect(el._sourceRepo).to.equal('');
      expect(el._selectedColor).to.equal('');
      expect(el._configContextKey).to.equal('');
      expect(sessionStorage.getItem('floodgate-paths')).to.be.null;
    });
  });

  describe('toggles', () => {
    beforeEach(() => {
      el = createComponent();
    });

    it('togglePreviewAfterCopy sets flag', () => {
      el.togglePreviewAfterCopy({ target: { checked: true } });
      expect(el._previewAfterCopy).to.be.true;
      el.togglePreviewAfterCopy({ target: { checked: false } });
      expect(el._previewAfterCopy).to.be.false;
    });

    it('togglePublishAfterPromote sets flag', () => {
      el.togglePublishAfterPromote({ target: { checked: true } });
      expect(el._publishAfterPromote).to.be.true;
    });

    it('togglePromoteIgnore sets flag', () => {
      el.togglePromoteIgnore({ target: { checked: true } });
      expect(el._promoteIgnore).to.be.true;
    });
  });

  describe('getPlaceholder', () => {
    beforeEach(() => {
      el = createComponent();
      el._selectedColor = 'pink';
    });

    it('returns copy placeholder for fgCopy', () => {
      el._selectedOption = 'fgCopy';
      expect(el.getPlaceholder()).to.include('copy to the Pink site');
    });

    it('returns promote placeholder for fgPromote', () => {
      el._selectedOption = 'fgPromote';
      expect(el.getPlaceholder()).to.include('promote from the Pink site');
    });

    it('returns delete placeholder for fgDelete', () => {
      el._selectedOption = 'fgDelete';
      expect(el.getPlaceholder()).to.include('delete from the Pink site');
    });
  });

  describe('sessionStorage persistence', () => {
    it('handleInputChange saves to sessionStorage', async () => {
      el = createComponent();
      await el.updateComplete;
      const textarea = el.shadowRoot.querySelector('textarea[name="paths"]');
      textarea.value = '/myorg/myrepo/path1\n/myorg/myrepo/path2';
      el.handleInputChange({ target: textarea });
      expect(sessionStorage.getItem('floodgate-paths')).to.equal('/myorg/myrepo/path1\n/myorg/myrepo/path2');
    });

    it('handleClear removes from sessionStorage', async () => {
      sessionStorage.setItem('floodgate-paths', '/saved/paths');
      el = createComponent();
      await el.updateComplete;
      el.handleClear({ preventDefault: () => {} });
      expect(sessionStorage.getItem('floodgate-paths')).to.be.null;
    });

    it('restores paths from sessionStorage on first mount and parses them', async () => {
      sessionStorage.setItem('floodgate-paths', '/myorg/myrepo/page1\n/myorg/myrepo/page2');
      el = createComponent();
      await el.updateComplete;
      const textarea = el.shadowRoot.querySelector('textarea[name="paths"]');
      expect(textarea.value).to.equal('/myorg/myrepo/page1\n/myorg/myrepo/page2');
      // Parsing should have run during firstUpdated, not been blocked by the
      // initial token-change reset in updated().
      expect(el._org).to.equal('myorg');
      expect(el._sourceRepo).to.equal('myrepo');
      expect(el._pathCount).to.equal(2);
      expect(el._canStart).to.be.true;
      // The config-load controller created during the initial restore must not
      // have been aborted by updated()'s token-change handler.
      expect(el._prevOrg).to.equal('myorg');
      expect(el._prevSourceRepo).to.equal('myrepo');
    });
  });

  describe('handleInputChange path parsing', () => {
    it('sets org, repo, pathCount from valid paths', async () => {
      el = createComponent();
      await el.updateComplete;
      const textarea = el.shadowRoot.querySelector('textarea[name="paths"]');
      textarea.value = '/myorg/myrepo/page1\n/myorg/myrepo/page2';
      el.handleInputChange({ target: textarea });
      expect(el._org).to.equal('myorg');
      expect(el._sourceRepo).to.equal('myrepo');
      expect(el._pathCount).to.equal(2);
      expect(el._canStart).to.be.true;
    });

    it('sets canStart false for invalid paths', async () => {
      el = createComponent();
      await el.updateComplete;
      el.handleInputChange({ target: { value: 'not-a-path' } });
      expect(el._canStart).to.be.false;
    });

    it('refuses to parse input over the size cap and surfaces an error', async () => {
      el = createComponent();
      await el.updateComplete;
      // Build a payload longer than MAX_PATHS_INPUT_CHARS (500_000) without
      // running parsePathInput on it — we want to confirm the early-return path.
      const oversized = '/myorg/myrepo/p'.repeat(40_000); // ~600k chars
      el.handleInputChange({ target: { value: oversized } });
      expect(el._canStart).to.be.false;
      expect(el._pathCount).to.equal(0);
      expect(el._pathsLines).to.eql([]);
      expect(el._errorMessage).to.match(/too large/i);
    });

    it('does not throw when sessionStorage rejects an oversize value', async () => {
      el = createComponent();
      await el.updateComplete;
      const setItem = sinon.stub(window.sessionStorage, 'setItem').throws(new Error('QuotaExceeded'));
      try {
        const big = '/myorg/myrepo/p'.repeat(40_000);
        // Should not throw despite sessionStorage failure + cap trigger.
        el.handleInputChange({ target: { value: big } });
        expect(el._canStart).to.be.false;
      } finally {
        setItem.restore();
      }
    });
  });

  describe('handleStart error handling', () => {
    it('surfaces an error message and resets state when runFindStep throws', async () => {
      el = createComponent();
      await el.updateComplete;
      // Inflight fetches normally pass through to the DA-live stub. Override here
      // so runFindStep's HEAD checks reject with a real network error.
      sinon.restore();
      const fetchStub = sinon.stub(window, 'fetch').rejects(new Error('boom'));

      const textarea = el.shadowRoot.querySelector('textarea[name="paths"]');
      textarea.value = '/myorg/myrepo/page1';
      el.handleInputChange({ target: textarea });

      // Build a real FloodgateConfig with the test user pre-authorized so the
      // access gate passes — we're testing the find-step error path, not access.
      const { default: FC } = await import('../../../../tools/floodbox/floodgate/floodgate-config.js');
      const fc = new FC('myorg', 'myrepo', 'test-token');
      fc.allAccessUsers = ['user@test.com'];
      fc.colors = ['pink'];
      el._floodgateConfig = fc;
      el._configContextKey = 'myorg|myrepo';
      el._selectedColor = 'pink';
      el._canStart = true;

      try {
        await el.handleStart({ preventDefault: () => {} });
      } finally {
        fetchStub.restore();
      }

      expect(el._finding).to.be.false;
      expect(el._tabUiStart).to.be.false;
      expect(el._errorMessage).to.match(/Could not finish finding files/);
      expect(el._actionReady).to.not.be.true;
    });
  });

  describe('config load supersession', () => {
    it('aborts the in-flight config controller when token changes', async () => {
      el = createComponent();
      await el.updateComplete;
      // Simulate an in-flight load
      const controller = new AbortController();
      el._configLoadController = controller;
      el._configLoadKey = 'org|repo';
      el._configLoadPromise = Promise.resolve();
      el._configContextKey = 'org|repo';

      el.token = 'new-token';
      await el.updateComplete;

      expect(controller.signal.aborted).to.be.true;
      expect(el._configLoadController).to.be.null;
      expect(el._configLoadKey).to.equal('');
      expect(el._configLoadPromise).to.be.null;
      expect(el._configContextKey).to.equal('');
    });
  });
});
