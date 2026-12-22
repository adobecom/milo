/* eslint-disable no-underscore-dangle */
import { readFile, setViewport, sendKeys } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { waitForRemoval, waitFor as waitUntil } from '../../helpers/waitfor.js';
import { setConfig, createTag, notifyTargetReady, resetTargetReady } from '../../../libs/utils/utils.js';

setConfig({ codeRoot: '/libs' });
document.body.innerHTML = await readFile({ path: './mocks/body.html' });

const {
  default: init,
  getModal,
  findDetails,
  getHashParams,
  delayedModal,
} = await import('../../../libs/c2/blocks/modal/modal.js');

const cleanup = () => {
  document.querySelectorAll('.dialog-modal, .modal-curtain').forEach((n) => n.remove());
  document.documentElement.classList.remove('disable-scroll');
  window.location.hash = '';
};

describe('Modal (c2)', () => {
  afterEach(() => {
    sinon.restore();
    cleanup();
  });

  describe('getHashParams', () => {
    it('returns an empty object for empty input', () => {
      expect(getHashParams()).to.deep.equal({});
    });

    it('parses the hash and delay (seconds to ms)', () => {
      expect(getHashParams('#delayed-modal:delay=2')).to.deep.equal({
        hash: '#delayed-modal',
        delay: 2000,
      });
    });
  });

  describe('findDetails', () => {
    it('derives id, path and title from a passed anchor', async () => {
      const anchor = document.getElementById('c2-modal-link');
      const details = await findDetails('#foo', anchor);
      expect(details.id).to.equal('foo');
      expect(details.path).to.equal('/path/foo');
      expect(details.title).to.equal('Modal: Foo label');
      expect(details.isHash).to.equal(window.location.hash === '#foo');
    });

    it('looks the anchor up from the DOM when none is passed', async () => {
      const details = await findDetails('#foo', null);
      expect(details.path).to.equal('/path/foo');
      expect(details.title).to.equal('Modal: Foo label');
    });

    it('ignores a hash containing markup', async () => {
      const payload = '<img src=x onerror=window.__modalXss=true>';
      const meta = document.createElement('meta');
      meta.name = `-${payload}`;
      meta.content = '/path/evil';
      document.head.append(meta);
      const details = await findDetails(`#${payload}`, null);
      expect(details.id).to.equal('');
      expect(details.path).to.be.undefined;
      meta.remove();
    });
  });

  describe('untrusted modal paths', () => {
    it('does not open a modal for script-scheme or foreign-origin paths', async () => {
      expect(await getModal({ id: 'a', path: ['java', 'script:alert(1)'].join('') })).to.be.null;
      expect(await getModal({ id: 'b', path: 'https://example.com/modal' })).to.be.null;
      expect(document.querySelector('.dialog-modal')).to.be.null;
    });
  });

  describe('delayedModal', () => {
    afterEach(async () => {
      await setViewport({ width: 1024, height: 768 });
    });

    it('returns true on desktop and rewrites the anchor to the plain hash', async () => {
      await setViewport({ width: 1500, height: 900 });
      window.sessionStorage.setItem('shown:#delayed', window.location.pathname);
      const anchor = createTag('a', { 'data-modal-hash': '#delayed:delay=1' });

      expect(delayedModal(anchor)).to.be.true;
      expect(anchor.dataset.modalHash).to.equal('#delayed');
      expect(anchor.getAttribute('href')).to.equal('#delayed');

      window.sessionStorage.removeItem('shown:#delayed');
    });

    it('returns false below the desktop breakpoint', async () => {
      await setViewport({ width: 800, height: 700 });
      const anchor = createTag('a', { 'data-modal-hash': '#delayed:delay=1' });
      expect(delayedModal(anchor)).to.be.false;
    });
  });

  describe('getModal (custom content)', () => {
    it('handles Close while showing fallback and initializes later iframe keyboard/title hooks', async () => {
      const closeCallback = sinon.spy();
      const open = () => getModal(null, { id: 'c2-late-iframe', content: createTag('div', { class: 'iframe' }, '<h2>Fallback</h2>'), closeCallback });
      const fallback = await open();
      fallback.dispatchEvent(new Event('iframe:modal:closed'));
      await waitForRemoval('#c2-late-iframe');
      const modal = await open();
      const iframe = createTag('iframe');
      const loaded = new Promise((resolve) => { iframe.addEventListener('load', resolve); });
      iframe.srcdoc = '<!doctype html><h1>Late experience</h1><button>Explore</button>';
      modal.querySelector('.iframe').replaceChildren(createTag('div', { class: 'milo-iframe' }, iframe));
      await loaded;
      await waitUntil(() => modal.getAttribute('aria-label') === 'Late experience');
      const navigated = new Promise((resolve) => {
        iframe.addEventListener('load', resolve, { once: true });
      });
      iframe.srcdoc = '<!doctype html><h1>Navigated experience</h1><button>Explore</button>';
      await navigated;
      await waitUntil(() => modal.getAttribute('aria-label') === 'Navigated experience');
      const next = createTag('iframe');
      const nextLoaded = new Promise((resolve) => { next.addEventListener('load', resolve); });
      next.srcdoc = '<!doctype html><h1>Updated experience</h1><button>Explore</button>';
      iframe.replaceWith(next);
      await nextLoaded;
      await waitUntil(() => modal.getAttribute('aria-label') === 'Updated experience');
      iframe.src = 'about:blank';
      iframe.title = 'Stale experience';
      iframe.dispatchEvent(new Event('load'));
      expect(modal.getAttribute('aria-label')).to.equal('Updated experience');
      next.contentDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await waitForRemoval('#c2-late-iframe');
      expect(next.title).to.equal('Updated experience');
      expect(closeCallback.callCount).to.equal(2);
    });

    it('initializes late commerce frames and ignores messages from removed frames', async () => {
      const modal = await getModal(null, {
        id: 'checkout-link-modal',
        class: 'commerce-frame',
        content: createTag('div', { class: 'iframe' }, '<h2>Fallback</h2>'),
      });
      const iframe = createTag('iframe');
      const loaded = new Promise((resolve) => { iframe.addEventListener('load', resolve); });
      iframe.srcdoc = '<!doctype html><h1>Commerce</h1><script>parent.postMessage({contentHeight: 360}, "*")</script>';
      const embed = createTag('div', { class: 'milo-iframe' }, iframe);
      modal.querySelector('.iframe').replaceChildren(embed);
      await loaded;
      await waitUntil(() => modal.style.height === '360px');
      expect(iframe.style.height).to.equal('100%');
      const stale = new MessageEvent('message', { source: iframe.contentWindow, data: { contentHeight: 600 } });
      embed.remove();
      window.dispatchEvent(stale);
      expect(modal.style.height).to.equal('360px');
      modal.dispatchEvent(new Event('iframe:modal:closed'));
      await waitForRemoval('#checkout-link-modal');
    });

    it('does not change accessible names for late embeds outside iframe blocks', async () => {
      for (const [blockClass, title, iframeTitle] of [
        ['', 'Custom modal', 'Video title'],
        ['', '', 'Video title'],
        ['', '', ''],
        ['iframe', 'Custom modal', 'Video title'],
        ['iframe', '', 'Video title'],
        ['iframe', '', ''],
      ]) {
        const modal = await getModal(null, {
          id: 'c2-late-video',
          title,
          content: createTag('div', { class: blockClass }, '<h2>Modal heading</h2>'),
        });
        const label = modal.getAttribute('aria-label');
        const iframe = createTag('iframe', { title: iframeTitle });
        iframe.srcdoc = '<!doctype html><h1>Embedded content heading</h1>';
        const loaded = new Promise((resolve) => {
          iframe.addEventListener('load', resolve, { once: true });
        });
        modal.append(createTag('div', { class: 'youtube' }, iframe));
        await loaded;
        expect(iframe.title).to.equal(iframeTitle);
        expect(modal.getAttribute('aria-label')).to.equal(label);
        modal.querySelector('.dialog-close').click();
        await waitForRemoval('#c2-late-video');
      }
    });

    it('accepts nested commerce messages only while their iframe remains connected', async () => {
      const modal = await getModal(null, {
        id: 'checkout-link-modal',
        class: 'commerce-frame',
        content: createTag('div', { class: 'iframe' }, '<h2>Fallback</h2>'),
      });
      const iframe = createTag('iframe');
      iframe.srcdoc = '<!doctype html><h1>Commerce</h1>';
      const loaded = new Promise((resolve) => {
        iframe.addEventListener('load', resolve, { once: true });
      });
      modal.querySelector('.iframe').replaceChildren(createTag('div', { class: 'milo-iframe' }, iframe));
      await loaded;
      const nested = createTag('iframe', { sandbox: 'allow-scripts' });
      const dimensions = sinon.spy();
      const onMessage = ({ data }) => {
        if (data?.receivedViewport) dimensions(data.receivedViewport);
      };
      window.addEventListener('message', onMessage);
      try {
        nested.srcdoc = `<!doctype html><script>
          addEventListener('message', ({ data }) => {
            if (data.viewportWidth) top.postMessage({ receivedViewport: data.viewportWidth }, '*');
          });
          top.postMessage('viewportWidth', '*');
          top.postMessage({ contentHeight: 360 }, '*');
        </script>`;
        iframe.contentDocument.body.append(nested);
        await waitUntil(() => modal.style.height === '360px' && dimensions.called);
        expect(dimensions.lastCall.args[0]).to.equal(window.innerWidth);
        const stale = new MessageEvent('message', { source: nested.contentWindow, data: { contentHeight: 600 } });
        nested.remove();
        window.dispatchEvent(stale);
        expect(modal.style.height).to.equal('360px');
        window.dispatchEvent(new MessageEvent('message', { source: window, data: { contentHeight: 600 } }));
        expect(modal.style.height).to.equal('360px');
      } finally {
        window.removeEventListener('message', onMessage);
        modal.querySelector('.dialog-close').click();
        await waitForRemoval('#checkout-link-modal');
      }
    });

    it('builds a dialog with close button, curtain and aria-label, disabling scroll', async () => {
      const content = createTag('div', {}, 'Custom modal content');
      const modal = await getModal(null, { id: 'c2-custom', content, title: 'Modal: Hello', class: 'my-modal' });

      expect(modal).to.exist;
      expect(modal.id).to.equal('c2-custom');
      expect(modal.getAttribute('role')).to.equal('dialog');
      expect(modal.getAttribute('aria-modal')).to.equal('true');
      expect(modal.getAttribute('aria-label')).to.equal('Modal: Hello');
      expect(modal.classList.contains('my-modal')).to.be.true;
      expect(modal.textContent).to.contain('Custom modal content');

      const close = modal.querySelector('button.dialog-close');
      expect(close).to.exist;
      expect(close.getAttribute('daa-ll')).to.contain('modalClose:buttonClose');

      expect(document.querySelector('.modal-curtain')).to.exist;
      expect(document.documentElement.classList.contains('disable-scroll')).to.be.true;
    });

    it('runs the closeCallback and tears the dialog down on close', async () => {
      const closeCallback = sinon.spy();
      const content = createTag('div', {}, 'Body');
      const modal = await getModal(null, { id: 'c2-close', content, title: 'Modal: Close', closeCallback });

      modal.querySelector('button.dialog-close').click();
      await waitForRemoval('#c2-close');

      expect(closeCallback.calledOnce).to.be.true;
      expect(document.getElementById('c2-close')).to.be.null;
      expect(document.querySelector('.modal-curtain')).to.be.null;
      expect(document.documentElement.classList.contains('disable-scroll')).to.be.false;
    });

    it('applies a close-button-circle breakpoint modifier verbatim, with no JS translation', async () => {
      const content = createTag('div', {}, 'Body');
      const modal = await getModal(null, {
        id: 'c2-circle',
        content,
        title: 'Modal: Circle',
        class: 'close-button-circle-mobile',
      });

      expect(modal.classList.contains('close-button-circle-mobile')).to.be.true;
      expect(modal.classList.contains('close-button-circle')).to.be.false;
    });

    it('tags the close button with escapeClose analytics and closes on Escape', async () => {
      const closeCallback = sinon.spy();
      const content = createTag('div', {}, 'Body');
      window.location.hash = '#c2-escape';
      const modal = await getModal(null, { id: 'c2-escape', content, title: 'Modal: Escape', closeCallback });
      const close = modal.querySelector('button.dialog-close');
      const clicked = sinon.spy();
      close.addEventListener('click', () => clicked(close.getAttribute('daa-ll')));

      expect(close.getAttribute('daa-ll')).to.equal('c2-escape:modalClose:buttonClose');
      close.focus();
      await sendKeys({ press: 'Escape' });
      await waitForRemoval('#c2-escape');

      expect(clicked.calledOnceWith('c2-escape:modalClose:escapeClose')).to.be.true;
      expect(closeCallback.calledOnce).to.be.true;
      expect(document.querySelector('.modal-curtain')).to.be.null;
    });

    it('marks the clicked link as trigger when focus is elsewhere (Safari)', async () => {
      const link = createTag('a', { href: '#c2-trigger', 'data-modal-hash': '#c2-trigger' }, 'Open');
      const input = createTag('input');
      document.body.append(link, input);
      input.focus();
      link.addEventListener('click', (e) => e.preventDefault(), { once: true });
      link.click();
      const content = createTag('div', {}, 'Body');
      const modal = await getModal(null, { id: 'c2-trigger', content, title: 'Modal: Trigger' });

      expect(link.dataset.isModalTrigger).to.equal('true');
      expect(input.dataset.isModalTrigger).to.be.undefined;

      modal.querySelector('button.dialog-close').click();
      await waitForRemoval('#c2-trigger');
      expect(document.activeElement).to.equal(link);
      link.remove();
      input.remove();
    });

    it('ignores a clicked link that was removed before the modal opened', async () => {
      const link = createTag('a', { href: '#c2-detached', 'data-modal-hash': '#c2-detached' }, 'Open');
      document.body.append(link);
      link.addEventListener('click', (e) => e.preventDefault(), { once: true });
      link.click();
      link.remove();
      const content = createTag('div', {}, 'Body');
      await getModal(null, { id: 'c2-detached', content, title: 'Modal: Detached' });

      expect(link.dataset.isModalTrigger).to.be.undefined;
    });

    it('returns focus to the trigger on close without scrolling the page', async () => {
      const trigger = createTag('a', { href: '#', 'data-modal-id': 'c2-trigger' }, 'Open');
      document.body.append(trigger);
      trigger.focus();
      const content = createTag('div', {}, 'Body');
      const modal = await getModal(null, { id: 'c2-trigger', content, title: 'Modal: Trigger' });

      const focusSpy = sinon.spy(HTMLElement.prototype, 'focus');
      modal.querySelector('button.dialog-close').click();
      await waitForRemoval('#c2-trigger');

      const triggerFocusCall = focusSpy.getCalls().find((call) => call.thisValue === trigger);
      expect(triggerFocusCall).to.exist;
      expect(triggerFocusCall.args[0]).to.include({ preventScroll: true });
      expect(document.activeElement).to.equal(trigger);
      expect(trigger.hasAttribute('data-is-modal-trigger')).to.be.false;
      trigger.remove();
    });
  });

  describe('init', () => {
    it('returns null when the page hash does not match the modal hash', async () => {
      notifyTargetReady();
      const anchor = createTag('a', { 'data-modal-hash': '#not-open', 'data-modal-path': '/path/x' });
      const result = await init(anchor);
      expect(result).to.be.null;
    });

    it('waits for target before opening a deep-linked modal', async () => {
      resetTargetReady();
      const prevHash = window.location.hash;
      window.location.hash = '#wait-open';
      const existing = createTag('div', { id: 'wait-open', class: 'dialog-modal' });
      document.body.append(existing);
      const anchor = createTag('a', { 'data-modal-hash': '#wait-open', 'data-modal-path': '/path/x' });
      let settled = false;
      const pending = init(anchor).then(() => { settled = true; });
      await new Promise((resolve) => { setTimeout(resolve, 20); });
      expect(settled).to.be.false;
      notifyTargetReady();
      await pending;
      expect(settled).to.be.true;
      existing.remove();
      window.location.hash = prevHash;
    });

    it('does not wait for target when the page hash does not match', async () => {
      resetTargetReady();
      const anchor = createTag('a', { 'data-modal-hash': '#not-open', 'data-modal-path': '/path/x' });
      expect(await init(anchor)).to.be.null;
      notifyTargetReady();
    });
  });
});

const origFetch = window.fetch;
const fragmentHtml = '<body><div><button class="frag-btn">Go</button></div></body>';
const waitFor = async (check) => {
  const start = Date.now();
  while (!check() && Date.now() - start < 3000) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((r) => { setTimeout(r, 20); });
  }
};
const bounded = (p) => Promise.race([p, new Promise((r) => { setTimeout(() => r('TIMEOUT'), 3000); })]);

const pathModalSuites = [
  ['Modal (c2)', getModal],
  ['Modal (milo)', async (...args) => (await import('../../../libs/blocks/modal/modal.js')).getModal(...args)],
];

let seq = 0;
pathModalSuites.forEach(([label, open]) => {
  describe(`${label} path modal pre-attach`, () => {
    let release = () => {};

    afterEach(() => {
      release();
      sinon.restore();
      document.querySelectorAll('.dialog-modal, .modal-curtain').forEach((n) => n.remove());
      document.documentElement.classList.remove('disable-scroll');
      document.body.classList.remove('disable-scroll');
    });

    it('loads the fragment connected, inside the dialog, hidden until ready', async () => {
      seq += 1;
      const id = `pa-${seq}`;
      const path = `/test/blocks/modal/mocks/${id}`;
      const gate = new Promise((r) => { release = r; });
      let hit = false;
      sinon.stub(window, 'fetch').callsFake((u, o) => {
        if (String(u).includes(id)) {
          hit = true;
          return gate.then(() => new Response(fragmentHtml, { status: 200 }));
        }
        return origFetch.call(window, u, o);
      });
      const p = open({ id, path });
      await waitFor(() => hit);
      expect(document.getElementById(id)).to.be.null;
      const link = document.querySelector(`body > div[hidden] > .dialog-modal > a[href$="${id}"]`);
      expect(link?.isConnected).to.be.true;
      release();
      const modal = await bounded(p);
      expect(modal.id).to.equal(id);
      expect(modal.querySelector('.frag-btn')).to.exist;
      expect(document.querySelectorAll(`.dialog-modal#${id}`).length).to.equal(1);
      expect(document.querySelector('body > div[hidden]')).to.be.null;
      expect(document.querySelector('.modal-curtain')).to.exist;
    });

    it('removes the hidden container and clears the loading guard when the fragment load fails', async () => {
      seq += 1;
      const id = `pa-${seq}`;
      const path = `/test/blocks/modal/mocks/${id}`;
      let bad = true;
      sinon.stub(window, 'fetch').callsFake((u, o) => {
        if (!String(u).includes(id)) return origFetch.call(window, u, o);
        return Promise.resolve(bad
          ? { ok: true, status: 200, text: () => Promise.reject(new Error('boom')) }
          : new Response(fragmentHtml, { status: 200 }));
      });
      expect(await bounded(open({ id, path }))).to.be.null;
      expect(document.querySelector(`.dialog-modal#${id}`)).to.be.null;
      expect(document.querySelector('body > div[hidden]')).to.be.null;
      bad = false;
      const reopened = await bounded(open({ id, path }));
      expect(reopened).to.exist;
      expect(reopened).to.not.equal('TIMEOUT');
    });
  });
});
