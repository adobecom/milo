import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { setViewport } from '@web/test-runner-commands';
import { getConfig, loadBlock, loadStyle, setConfig, utf8ToB64 } from '../../../../libs/utils/utils.js';
import { fetchPlaceholders } from '../../../../libs/features/placeholders.js';
import init, { getMarketoLibsBase } from '../../../../libs/c2/blocks/marketo/marketo.js';
import loadMkto from './mocks/mkto.js';
import initStatus from '../../../../libs/c2/blocks/marketo/status.js';

const formConfig = {
  'marketo host': 'engage.adobe.com',
  'marketo munckin': '360-KCI-804',
  'form id': '1723',
};

function makeBlock(config = formConfig) {
  const block = document.createElement('div');
  block.className = 'marketo';
  block.innerHTML = `<div><div><a href="https://milo.adobe.com/tools/marketo#${utf8ToB64(JSON.stringify(config))}">Marketo Configurator</a></div></div>`;
  document.body.append(block);
  return block;
}

function readySDK(form) {
  window.MktoForms2.whenReady.callsFake((callback) => callback(form));
}

async function waitForError(block, text) {
  const matches = () => block.querySelector('.marketo-form-error-message')?.textContent === text;
  if (matches()) return;
  await new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      if (!matches()) return;
      observer.disconnect();
      resolve();
    });
    observer.observe(block, { childList: true, subtree: true });
  });
}

function mockRenderedForm() {
  const form = {
    getFormElem: () => [document.querySelector('form')],
    onValidate: sinon.spy(),
    onSubmit: sinon.spy(),
    onSuccess: sinon.spy(),
  };
  loadMkto.callsFake(async () => {
    const root = form.getFormElem()[0];
    root.className = 'mktoForm';
    root.innerHTML = '<input name="Email" value="test@example.com" aria-invalid="true"><div class="mktoButtonRow"><button type="submit">Submit</button></div>';
    root.dataset.mktoState = 'ready';
    readySDK(form);
  });
  return form;
}

describe('C2 marketo', () => {
  let foundation;
  let importMap;
  let originalURL;
  let originalViewport;
  let originalSDK;
  let originalDataLayer;
  let originalLana;

  before(() => {
    importMap = document.createElement('script');
    importMap.type = 'importmap';
    importMap.textContent = JSON.stringify({
      imports: {
        'https://main--da-marketo--adobecom.aem.live/mkto/mkto.js': '/test/c2/blocks/marketo/mocks/mkto.js',
        'https://main--da-marketo--adobecom.aem.live/mkto/c2/mkto.js': '/test/c2/blocks/marketo/mocks/mkto.js',
      },
    });
    document.head.append(importMap);
  });

  after(() => { importMap.remove(); });

  beforeEach(async () => {
    originalURL = window.location.href;
    originalSDK = window.MktoForms2;
    originalDataLayer = window.mcz_marketoForm_pref;
    originalLana = window.lana;
    window.lana = { log: sinon.spy() };
    window.MktoForms2 = { whenReady: sinon.stub() };
    window.mcz_marketoForm_pref = {};
    setConfig({ codeRoot: '/libs' });
    await fetchPlaceholders({
      config: getConfig(),
      sheet: 'default',
      placeholderRequest: Promise.resolve(new Response(JSON.stringify({
        data: [
          { key: 'marketo-load-error', value: 'Unable to load the form.' },
          { key: 'marketo-try-again', value: 'Try again' },
          { key: 'marketo-submit-error', value: 'Your submission failed. Please try again.' },
          { key: 'marketo-validation-error', value: 'Please correct the highlighted fields.' },
        ],
      }))),
    });
    loadMkto.reset();
    loadMkto.resolves();
    foundation = document.createElement('meta');
    foundation.name = 'foundation';
    foundation.content = 'c2';
    document.head.append(foundation);
  });

  afterEach(async () => {
    if (originalViewport) {
      await setViewport(originalViewport);
      originalViewport = null;
    }
    window.history.replaceState({}, '', originalURL);
    sinon.restore();
    delete window.mktoSubmitted;
    window.MktoForms2 = originalSDK;
    window.mcz_marketoForm_pref = originalDataLayer;
    window.lana = originalLana;
    foundation.remove();
    document.body.innerHTML = '';
    document.querySelector('link[href$="/libs/c2/blocks/marketo/marketo.css"]')?.remove();
    document.querySelector('link[href="/libs/c2/styles/styles.css"]')?.remove();
  });

  it('publishes the legacy data layer before loading into the C2 form target', async () => {
    const block = makeBlock();
    window.mcz_marketoForm_pref.profile = { known_visitor: true };
    loadMkto.callsFake(async () => {
      expect(block.querySelector('form')?.id).to.equal('mktoForm_1723');
      expect(window.mcz_marketoForm_pref.form.status).to.equal('decorated');
      expect(window.mcz_marketoForm_pref.profile.known_visitor).to.be.true;
    });

    await loadBlock(block);

    expect(block.dataset.blockStatus).to.equal('loaded');
    expect(loadMkto.calledOnceWithExactly('engage.adobe.com', '360-KCI-804', '1723')).to.be.true;
    expect(block.className).to.equal('marketo');
    expect(block.querySelector('a')).to.be.null;
    expect(block.querySelector('.marketo-required').textContent).to.equal('All fields are required.');
    expect(block.querySelector('.marketo-form-header h1, .marketo-form-header h2')).to.be.null;
    const stylesheet = document.querySelector('link[href$="/libs/c2/blocks/marketo/marketo.css"]');
    expect(stylesheet).to.exist;
    const imports = [...stylesheet.sheet.cssRules].filter((rule) => rule.href);
    expect(imports.some((rule) => new URL(rule.href, stylesheet.href).pathname
      .startsWith('/libs/blocks/marketo/'))).to.be.false;
  });

  it('passes a normalized origin to the dedicated SDK instead of the legacy bare host', async () => {
    const location = new URL(window.location.href);
    location.searchParams.set('new', '1');
    window.history.replaceState({}, '', location);
    for (const [host, expected] of [
      ['engage.adobe.com', 'https://engage.adobe.com'],
      ['http://localhost:8585/forms', 'http://localhost:8585'],
    ]) {
      await init(makeBlock({ ...formConfig, 'marketo host': host }));
      expect(loadMkto.lastCall.args).to.deep.equal([expected, '360-KCI-804', '1723']);
    }
  });

  it('adds a non-production status widget with current form details and open/close controls', async () => {
    setConfig({ codeRoot: '/libs', env: { name: 'stage' } });
    mockRenderedForm();
    const block = makeBlock();
    await init(block);
    if (!block.querySelector('.marketo-info-widget')) {
      await new Promise((resolve) => {
        const observer = new MutationObserver(() => {
          if (!block.querySelector('.marketo-info-widget')) return;
          observer.disconnect();
          resolve();
        });
        observer.observe(block, { childList: true });
      });
    }
    const widget = block.querySelector('.marketo-info-widget');
    const badge = widget.querySelector('.miw-badge');
    const details = widget.querySelector('.miw-details');
    expect(badge.tagName).to.equal('BUTTON');
    expect(badge.getAttribute('aria-expanded')).to.equal('false');
    window.mcz_marketoForm_pref.form.template = 'flex';
    badge.click();
    expect(badge.getAttribute('aria-expanded')).to.equal('true');
    expect(details.textContent).to.include('Form ID: 1723');
    expect(details.textContent).to.include('Template: flex');
    expect(details.textContent).to.include('Marketo libs: main');
    badge.click();
    expect(details.classList.contains('hidden')).to.be.true;
    window.mcz_marketoForm_pref.form.success = { content: 'https://example.com/thankyou' };
    badge.click();
    expect(details.querySelector('a').href).to.equal('https://example.com/thankyou');
    expect(details.querySelector('a').target).to.equal('_blank');
    badge.click();
    window.mcz_marketoForm_pref.form.template = 'essential';
    window.mcz_marketoForm_pref.form.success = { content: '<img src=x onerror=alert(1)>' };
    badge.click();
    expect(details.textContent).to.include('Template: essential');
    expect(details.textContent).to.include('<img src=x onerror=alert(1)>');
    expect(details.querySelector('img')).to.be.null;
    details.querySelector('.miw-close').click();
    expect(block.querySelector('.marketo-info-widget')).to.be.null;
  });

  it('does not add the status widget in production', async () => {
    setConfig({ codeRoot: '/libs', env: { name: 'prod' } });
    mockRenderedForm();
    const block = makeBlock();
    await init(block);
    await new Promise((resolve) => { setTimeout(resolve); });
    expect(block.querySelector('.marketo-info-widget')).to.be.null;
  });

  it('identifies local and branch libraries in the status widget without requiring SDK data', () => {
    delete window.mcz_marketoForm_pref;
    for (const [base, branch] of [
      ['http://localhost:6586/mkto', 'local'],
      ['https://c2--da-marketo--adobecom.aem.live/mkto', 'c2'],
    ]) {
      const block = makeBlock();
      initStatus(block, formConfig, base);
      block.querySelector('.miw-badge').click();
      expect(block.querySelector('.miw-details').textContent).to.include(`Marketo libs: ${branch}`);
    }
  });

  it('finishes block loading with the minimum form height before the SDK is ready, then wires integration', async () => {
    await new Promise((resolve) => { loadStyle('/libs/c2/styles/styles.css', resolve); });
    let finish;
    const pending = new Promise((resolve) => { finish = resolve; });
    loadMkto.returns(pending);
    const block = makeBlock();
    block.firstElementChild.firstElementChild.insertAdjacentHTML('afterbegin', '<h3>Form heading - please fill out the form.</h3>');
    const heading = block.querySelector('h3');
    await loadBlock(block);
    expect(block.dataset.blockStatus).to.equal('loaded');
    expect(block.querySelector('.marketo-form-header h3')).to.equal(heading);
    expect(heading.textContent).to.equal('Form heading - please fill out the form.');
    expect(heading.nextElementSibling.textContent).to.equal('All fields are required.');
    const root = block.querySelector('form');
    expect(root.dataset.mktoState).to.be.undefined;
    expect(root.getBoundingClientRect().height).to.be.greaterThan(0);
    const registered = new Promise((resolve) => {
      window.MktoForms2.whenReady.callsFake((callback) => resolve(callback));
    });
    finish();
    const onReady = await registered;
    expect(root.dataset.mktoState).to.be.undefined;
    const onSuccess = sinon.spy();
    onReady({ getFormElem: () => [document.createElement('form')], onSuccess });
    expect(onSuccess.called).to.be.false;
    const integrated = new Promise((resolve) => {
      onReady({ getFormElem: () => [root], onSuccess: resolve });
    });
    expect(await integrated).to.be.a('function');
    expect(root.dataset.mktoState).to.be.undefined;
    expect(root.getAttribute('aria-busy')).to.equal('true');
    root.dataset.mktoState = 'ready';
    await new Promise((resolve) => { setTimeout(resolve); });
    expect(root.getAttribute('aria-busy')).to.equal('false');
  });

  it('reveals a small legacy form at its natural height after preferences settle, without signals or counts', async () => {
    await new Promise((resolve) => { loadStyle('/libs/c2/styles/styles.css', resolve); });
    const block = makeBlock({
      ...formConfig,
      'field_visibility.name': 'hidden',
      'field_visibility.company': 'hidden',
      'field_filters.job_role': 'hidden',
      'field_filters.functional_area': 'hidden',
      'field_filters.industry': 'hidden',
      'field_filters.products': 'hidden',
    });
    await loadBlock(block);
    const root = block.querySelector('form');
    originalViewport = { width: window.innerWidth, height: window.innerHeight };
    for (const width of [375, 768, 1440]) {
      await setViewport({ width, height: 1000 });
      expect(root.getBoundingClientRect().height).to.equal(width < 768 ? 140 : 156);
    }
    root.className = 'mktoForm mktoVisible';
    root.innerHTML = `<input name="__mktoFieldPreferences" type="hidden">
      <div class="mktoFormRow"><div class="mktoFieldWrap">
        <label class="mktoLabel">Business email</label><input class="mktoField" name="Email">
      </div></div>
      <div class="mktoFormRow"><div class="mktoFieldWrap">
        <label class="mktoLabel">Country</label><select class="mktoField" name="Country"></select>
      </div></div>
      <div class="mktoButtonRow"><span class="mktoButtonWrap">
        <button class="mktoButton" type="submit">Submit</button>
      </span></div>`;
    root.removeAttribute('style');
    await new Promise((resolve) => { setTimeout(resolve); });
    expect(root.getAttribute('aria-busy')).to.equal('true');
    expect(root.inert).to.be.true;
    expect(root.getBoundingClientRect().height).to.equal(156);
    root.firstElementChild.dispatchEvent(new Event('change', { bubbles: true }));
    expect(root.getAttribute('aria-busy')).to.equal('true');
    await new Promise((resolve) => { setTimeout(resolve); });
    expect(root.getAttribute('aria-busy')).to.equal('false');
    expect(root.inert).to.be.false;
    expect(block.querySelector('.marketo-form-error')).to.be.null;
    for (const width of [375, 768, 1440]) {
      await setViewport({ width, height: 1000 });
      expect(root.getBoundingClientRect().height).to.equal(width < 768 ? 224 : 156);
    }
  });

  it('waits for SDK readiness without row counts, even after legacy reveals fields', async () => {
    loadMkto.callsFake(async () => {
      const root = document.querySelector('form');
      root.dataset.mktoState = 'loaded';
    });
    const block = makeBlock();
    await init(block);
    const root = block.querySelector('form');
    root.className = 'mktoForm mktoVisible';
    root.innerHTML = '<input name="__mktoFieldPreferences" type="hidden">';
    root.firstElementChild.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((resolve) => { setTimeout(resolve); });
    expect(root.getAttribute('aria-busy')).to.equal('true');
    root.dataset.mktoState = 'ready';
    await new Promise((resolve) => { setTimeout(resolve); });
    expect(root.getAttribute('aria-busy')).to.equal('false');
    expect(root.inert).to.be.false;
  });

  it('uses legacy readiness when row counts exist without lifecycle signals', async () => {
    loadMkto.callsFake(async () => {
      document.querySelector('form').style.setProperty('--mkto-rows-1col', '2');
    });
    const block = makeBlock();
    await init(block);
    const root = block.querySelector('form');
    root.className = 'mktoForm mktoVisible';
    root.innerHTML = '<input name="__mktoFieldPreferences" type="hidden">';
    root.firstElementChild.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((resolve) => { setTimeout(resolve); });
    expect(root.dataset.mktoState).to.be.undefined;
    expect(root.getAttribute('aria-busy')).to.equal('false');
    expect(root.inert).to.be.false;
  });

  it('reveals a load error on timeout and recovers when the old loader finishes late', async () => {
    const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const block = makeBlock();
    await init(block);
    const root = block.querySelector('form');
    await clock.tickAsync(10000);
    const alert = block.querySelector('.marketo-form-error');
    expect(root.dataset.mktoState).to.be.undefined;
    expect(window.lana.log.calledWithMatch('Marketo form not ready after 10000ms (state: none)')).to.be.true;
    expect(alert.hidden).to.be.false;
    expect(root.getAttribute('aria-busy')).to.equal('false');
    expect(root.inert).to.be.false;
    root.insertAdjacentHTML('beforeend', '<input name="__mktoFieldPreferences" type="hidden">');
    root.querySelector('input').dispatchEvent(new Event('change', { bubbles: true }));
    await clock.tickAsync(0);
    expect(alert.hidden).to.be.false;
    root.classList.add('mktoVisible');
    await clock.tickAsync(0);
    expect(alert.hidden).to.be.true;
  });

  it('logs the SDK state on timeout without changing it and recovers on readiness', async () => {
    const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    loadMkto.callsFake(async () => {
      document.querySelector('form').dataset.mktoState = 'loaded';
    });
    const block = makeBlock();
    await init(block);
    const root = block.querySelector('form');
    await clock.tickAsync(10000);
    expect(root.dataset.mktoState).to.equal('loaded');
    expect(window.lana.log.calledWithMatch('Marketo form not ready after 10000ms (state: loaded)')).to.be.true;
    expect(root.getAttribute('aria-busy')).to.equal('false');
    expect(root.inert).to.be.false;
    const alert = block.querySelector('.marketo-form-error');
    expect(alert.hidden).to.be.false;
    root.dataset.mktoState = 'ready';
    await clock.tickAsync(0);
    expect(root.dataset.mktoState).to.equal('ready');
    expect(alert.hidden).to.be.true;
  });

  it('preserves authored descriptions and inline formatting without treating body links as configuration', async () => {
    const form = mockRenderedForm();
    const block = makeBlock();
    const cell = block.firstElementChild.firstElementChild;
    const configLink = cell.querySelector('a').outerHTML;
    cell.innerHTML = `<h3>Contact us</h3>
      <p>Read <strong><a href="https://example.com/guide#overview">our guide</a> carefully</strong> and <em><a href="https://example.com/help">tell us</a> what you need</em>.</p>
      <p>We will help you find the right solution.</p>
      <p> </p><p><strong>${configLink}</strong></p>`;
    const description = cell.querySelector('p');
    block.insertAdjacentHTML('beforeend', '<div><div>cta-override</div><div>Contact sales</div></div>');
    await init(block);
    const header = block.querySelector('.marketo-form-header');
    expect(header.querySelector('h3').nextElementSibling).to.equal(description);
    expect(description.classList.contains('body-md')).to.be.true;
    expect(description.querySelector('a').href).to.equal('https://example.com/guide#overview');
    expect(description.textContent).to.equal('Read our guide carefully and tell us what you need.');
    expect(description.querySelector('strong').textContent).to.equal('our guide carefully');
    expect(description.querySelector('em').textContent).to.equal('tell us what you need');
    expect(description.querySelector('.con-button')).to.be.null;
    expect(header.querySelectorAll('p')).to.have.length(3);
    expect(header.lastElementChild.classList.contains('marketo-required')).to.be.true;
    expect(header.textContent).not.to.include('Marketo Configurator');
    expect(window.mcz_marketoForm_pref.form.cta.override).to.equal('Contact sales');
    expect(form.getFormElem()[0].querySelector('input').value).to.equal('test@example.com');
  });

  it('supports a description without a title and skips empty or configuration-only paragraphs', async () => {
    mockRenderedForm();
    const block = makeBlock();
    const cell = block.firstElementChild.firstElementChild;
    cell.innerHTML = `<p></p><p>Get help from our team.</p><p>${cell.querySelector('a').outerHTML}</p>`;
    await init(block);
    const header = block.querySelector('.marketo-form-header');
    expect(header.querySelector('h1, h2, h3, h4, h5, h6')).to.be.null;
    expect(header.children).to.have.length(2);
    expect(header.firstElementChild.textContent).to.equal('Get help from our team.');
    expect(header.firstElementChild.classList.contains('body-md')).to.be.true;
    expect(header.lastElementChild.classList.contains('marketo-required')).to.be.true;
  });

  it('localizes the automatic required-fields notice separately from authored content', async () => {
    const placeholders = await fetchPlaceholders({ config: getConfig(), sheet: 'default' });
    placeholders['marketo-all-fields-required'] = 'Alle Felder sind erforderlich.';
    try {
      const block = makeBlock();
      await init(block);
      expect(block.querySelector('.marketo-required').textContent).to.equal('Alle Felder sind erforderlich.');
    } finally {
      delete placeholders['marketo-all-fields-required'];
    }
  });

  it('handles background SDK failure after the block has finished loading', async () => {
    let reject;
    loadMkto.returns(new Promise((resolve, fail) => { reject = fail; }));
    const block = makeBlock();
    await loadBlock(block);
    reject(new Error('SDK unavailable'));
    await waitForError(block, 'Unable to load the form.');
    expect(block.dataset.blockStatus).to.equal('loaded');
    expect(block.querySelector('form').dataset.mktoState).to.equal('error');
    expect(block.querySelector('form').getAttribute('aria-busy')).to.equal('false');
    expect(block.querySelector('[role="alert"]').hidden).to.be.false;
    expect(block.querySelector('.marketo-form-error-retry').hidden).to.be.false;
  });

  it('propagates synchronous library failures without falling back to C1', async () => {
    const failure = new Error('C2 library unavailable');
    loadMkto.throws(failure);
    const block = makeBlock();
    try {
      await init(block);
      expect.fail('Expected library initialization to fail');
    } catch (error) {
      expect(error).to.equal(failure);
    }
    expect(block.className).to.equal('marketo');
    expect(document.querySelector('script[src$="forms2.min.js"]')).to.be.null;
    await waitForError(block, 'Unable to load the form.');
    expect(block.querySelector('[role="alert"]').hidden).to.be.false;
    expect(block.querySelector('.marketo-form-error-retry').hidden).to.be.false;
    expect(block.querySelector('.marketo-overlay')).to.be.null;
  });

  it('accepts a fully qualified Marketo host', async () => {
    await init(makeBlock({ ...formConfig, 'marketo host': 'https://engage.adobe.com' }));
    expect(loadMkto.calledOnceWithExactly('engage.adobe.com', '360-KCI-804', '1723')).to.be.true;
  });

  it('applies authored overrides using legacy nested preference keys', async () => {
    const block = makeBlock({ ...formConfig, 'field_visibility.phone': 'required', 'field visibility.website': 'visible' });
    block.insertAdjacentHTML('beforeend', `
      <div><div>Form ID</div><div>2277</div></div>
      <div><div>POI Field</div><div>DX</div></div>
      <div><div>SFDC Campaign ID</div><div>campaign</div></div>
      <div><div>Destination URL</div><div><a href="/destination">Download</a></div></div>`);
    await init(block);
    const config = window.mcz_marketoForm_pref;
    expect(loadMkto.firstCall.args[2]).to.equal('2277');
    expect(config.field_visibility.phone).to.equal('required');
    expect(config.field_visibility.website).to.equal('visible');
    expect(config.field_filters.products).to.equal('DX');
    expect(config.program.campaignids.sfdc).to.equal('campaign');
    expect(config.form.success.content).to.equal(`${window.location.origin}/destination`);
    expect(config).not.to.have.property('field visibility');
    expect(config).not.to.have.property('field filters');
  });

  [
    { query: '3456', env: 'stage', expected: '3456' },
    { query: '3456', env: 'prod', expected: '1723' },
    { query: 'prod', env: 'prod', expected: '2277' },
    { query: 'invalid', env: 'stage', expected: '1723' },
  ].forEach(({ query, env, expected }) => {
    it(`restricts marketoform=${query} in ${env}`, async () => {
      window.history.replaceState({}, '', `?marketoform=${query}`);
      setConfig({ codeRoot: '/libs', env: { name: env } });
      await init(makeBlock());
      expect(loadMkto.firstCall.args[2]).to.equal(expected);
    });
  });

  it('localizes an explicit redirect without changing external destinations to new-tab', async () => {
    setConfig({ codeRoot: '/libs', locales: { '': { ietf: 'en-US' }, de: { ietf: 'de-DE' } }, pathname: '/de/page' });
    await fetchPlaceholders({
      config: getConfig(),
      sheet: 'default',
      placeholderRequest: Promise.resolve(new Response(JSON.stringify({ data: [] }))),
    });
    await init(makeBlock({ ...formConfig, 'form.success.type': 'redirect', 'form.success.content': '/destination?source=form#download' }));
    const config = window.mcz_marketoForm_pref;
    expect(config.form.success.type).to.equal('redirect');
    expect(config.form.success.content).to.include('/de/destination?source=form#download');
  });

  it('reveals ungated sections, including deferred sections, without loading the form', async () => {
    window.history.replaceState({}, '', '?form=off');
    sinon.stub(window, 'scrollTo');
    document.body.insertAdjacentHTML('beforeend', '<div class="section download hide-block"></div><div class="section gated"></div>');
    const block = makeBlock({
      ...formConfig,
      'form.success.type': 'section',
      'form.success.section': 'Download',
      'form.success.hide.section': 'Gated',
    });
    await init(block);
    expect(loadMkto.called).to.be.false;
    expect(block.classList.contains('hide-block')).to.be.true;
    expect(document.querySelector('.download').classList.contains('hide-block')).to.be.false;
    expect(document.querySelector('.gated').classList.contains('hide-block')).to.be.true;
    document.body.insertAdjacentHTML('beforeend', '<div class="section download hide-block"></div>');
    document.dispatchEvent(new Event('milo:deferred'));
    expect([...document.querySelectorAll('.download')].every((section) => !section.classList.contains('hide-block'))).to.be.true;
  });

  it('shows success sections and emits the Milo submission event without following the SDK destination', async () => {
    sinon.stub(window, 'scrollTo');
    const submitted = sinon.spy();
    window.addEventListener('mktoSubmit', submitted, { once: true });
    const onSuccess = sinon.spy();
    loadMkto.callsFake(async () => readySDK({ getFormElem: () => [document.querySelector('form')], onSuccess }));
    document.body.insertAdjacentHTML('beforeend', '<div class="section download hide-block"></div>');
    const block = makeBlock({ ...formConfig, 'form.success.type': 'section', 'form.success.section': 'download' });
    await init(block);
    expect(block.querySelector('form').dispatchEvent(new CustomEvent('mkto:success', { cancelable: true }))).to.be.false;
    expect(onSuccess.firstCall.args[0]()).to.be.false;
    expect(submitted.calledOnce).to.be.true;
    expect(window.mktoSubmitted).to.be.true;
    expect(block.classList.contains('hide-block')).to.be.true;
    expect(document.querySelector('.download').classList.contains('hide-block')).to.be.false;
  });

  it('closes the containing modal after submission', async () => {
    const onSuccess = sinon.spy();
    loadMkto.callsFake(async () => readySDK({ getFormElem: () => [document.querySelector('form')], onSuccess }));
    const modal = document.createElement('div');
    modal.className = 'dialog-modal';
    modal.innerHTML = '<button class="dialog-close">Close</button>';
    document.body.append(modal);
    modal.append(makeBlock());
    const close = sinon.spy();
    modal.querySelector('button').addEventListener('click', close);
    await init(modal.querySelector('.marketo'));
    expect(modal.querySelector('form').dispatchEvent(new CustomEvent('mkto:success', { cancelable: true }))).to.be.false;
    expect(onSuccess.firstCall.args[0]()).to.be.false;
    expect(close.calledOnce).to.be.true;
  });

  it('preserves the latest submitted panel height when inline confirmation replaces fields', async () => {
    const form = mockRenderedForm();
    const block = makeBlock();
    block.firstElementChild.firstElementChild.insertAdjacentHTML('afterbegin', '<h2>Form heading - please fill out the form.</h2><p>Our team will contact you.</p>');
    block.style.cssText = 'box-sizing: border-box; padding: 24px; width: 320px;';
    await loadBlock(block);
    const root = form.getFormElem()[0];
    root.style.blockSize = '300px';
    form.onSubmit.firstCall.args[0]();
    root.style.blockSize = '420px';
    root.dispatchEvent(new CustomEvent('mkto:submit', { bubbles: true }));
    const submittedHeight = block.getBoundingClientRect().height;
    root.style.blockSize = '';
    expect(root.dispatchEvent(new CustomEvent('mkto:success', { cancelable: true }))).to.be.true;
    root.innerHTML = '<h2>Thank you for your interest in Adobe.</h2><p>We will contact you shortly.</p>';
    expect(block.getBoundingClientRect().height).to.be.lessThan(submittedHeight);
    expect(form.onSuccess.firstCall.args[0]()).to.be.true;
    expect(block.getBoundingClientRect().height).to.equal(submittedHeight);
    expect(getComputedStyle(block.querySelector('.marketo-form-header')).display).to.equal('none');
    expect(block.querySelector('.marketo-form-header p').textContent).to.equal('Our team will contact you.');
    expect(root.querySelector('input')).to.be.null;
  });

  it('opens the explicit redirect destination instead of following the SDK destination', async () => {
    const onSuccess = sinon.spy();
    loadMkto.callsFake(async () => readySDK({ getFormElem: () => [document.querySelector('form')], onSuccess }));
    const destination = `${window.location.href.split('#')[0]}#thank-you`;
    const block = makeBlock({ ...formConfig, 'form.success.type': 'redirect', 'form.success.content': destination });
    await init(block);
    expect(block.querySelector('form').dispatchEvent(new CustomEvent('mkto:success', { cancelable: true }))).to.be.false;
    expect(onSuccess.firstCall.args[0]()).to.be.false;
    expect(window.location.hash).to.equal('#thank-you');
  });

  it('does not follow the SDK destination when IMS redirect metadata is incomplete', async () => {
    const onSuccess = sinon.spy();
    loadMkto.callsFake(async () => readySDK({ getFormElem: () => [document.querySelector('form')], onSuccess }));
    const block = makeBlock({ ...formConfig, 'form.success.type': 'ims' });
    await init(block);
    expect(block.querySelector('form').dispatchEvent(new CustomEvent('mkto:success', { cancelable: true }))).to.be.false;
    expect(onSuccess.firstCall.args[0]()).to.be.false;
  });

  it('leaves SDK-only automatic and emulated success follow-ups active', async () => {
    mockRenderedForm();
    const block = makeBlock({ ...formConfig, 'form.success.type': 'section' });
    await init(block);
    const root = block.querySelector('form');
    for (const detail of [{ auto: true }, { emulated: true }]) {
      expect(root.dispatchEvent(new CustomEvent('mkto:success', { cancelable: true, detail }))).to.be.true;
    }
  });

  it('shows a localized validation summary above Submit without changing fields or SDK errors', async () => {
    const form = mockRenderedForm();
    const block = makeBlock();
    await init(block);
    const root = form.getFormElem()[0];
    root.insertAdjacentHTML('afterbegin', '<div class="mktoErrorMsg">This field is required.</div>');
    form.onValidate.firstCall.args[0](false);
    await waitForError(block, 'Please correct the highlighted fields.');
    expect(root.dataset.mktoValidation).to.equal('invalid');
    const alert = block.querySelector('[role="alert"]');
    expect(alert.hidden).to.be.false;
    expect(alert.nextElementSibling).to.equal(root.querySelector('.mktoButtonRow'));
    expect(root.querySelector('input').value).to.equal('test@example.com');
    expect(root.querySelector('input').getAttribute('aria-invalid')).to.equal('true');
    expect(root.querySelector('.mktoErrorMsg').textContent).to.equal('This field is required.');
    expect(root.inert).to.be.false;
    expect(alert.querySelector('button').hidden).to.be.true;
    form.onValidate.firstCall.args[0](true);
    expect(alert.hidden).to.be.true;
    expect(root.dataset.mktoValidation).to.equal('valid');
  });

  it('clears inline submission failures on retry and success without showing an overlay', async () => {
    const form = mockRenderedForm();
    const block = makeBlock();
    await init(block);
    const root = form.getFormElem()[0];
    root.dispatchEvent(new CustomEvent('mkto:submit-error', { bubbles: true, detail: { reason: 'timeout' } }));
    await waitForError(block, 'Your submission failed. Please try again.');
    const alert = root.querySelector('[role="alert"]');
    expect(alert.hidden).to.be.false;
    expect(root.querySelector('input').value).to.equal('test@example.com');
    expect(root.inert).to.be.false;
    expect(block.querySelector('.marketo-overlay')).to.be.null;
    root.dispatchEvent(new CustomEvent('mkto:submit', { bubbles: true }));
    expect(alert.hidden).to.be.true;
    root.dispatchEvent(new CustomEvent('mkto:submit-error', { bubbles: true, detail: { reason: 'native' } }));
    expect(alert.hidden).to.be.false;
    root.dispatchEvent(new CustomEvent('mkto:success', { bubbles: true }));
    expect(alert.hidden).to.be.true;
    expect(root.querySelectorAll('[role="alert"]')).to.have.length(1);
  });

  it('reports stalled legacy submissions, preserves values, and restarts the timeout on retry', async () => {
    const form = mockRenderedForm();
    const block = makeBlock();
    await init(block);
    const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const root = form.getFormElem()[0];
    const submit = form.onSubmit.firstCall.args[0];
    submit();
    clock.tick(9999);
    expect(root.querySelector('[role="alert"]:not([hidden])')).to.be.null;
    clock.tick(1);
    await waitForError(block, 'Your submission failed. Please try again.');
    const alert = root.querySelector('[role="alert"]');
    expect(alert.hidden).to.be.false;
    expect(root.querySelector('input').value).to.equal('test@example.com');
    expect(root.querySelector('button[type="submit"]').disabled).to.be.false;
    expect(root.inert).to.be.false;
    submit();
    expect(alert.hidden).to.be.true;
    clock.tick(5000);
    submit();
    clock.tick(5000);
    expect(alert.hidden).to.be.true;
    clock.tick(5000);
    expect(alert.hidden).to.be.false;
  });

  it('cancels legacy timeouts on native success and SDK failure or success events', async () => {
    const form = mockRenderedForm();
    const block = makeBlock();
    await init(block);
    const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const root = form.getFormElem()[0];
    const submit = form.onSubmit.firstCall.args[0];
    submit();
    root.dispatchEvent(new CustomEvent('mkto:submit-error'));
    clock.tick(10000);
    expect(window.lana.log.called).to.be.false;
    expect(root.querySelector('[role="alert"]').hidden).to.be.false;
    submit();
    root.dispatchEvent(new CustomEvent('mkto:success'));
    clock.tick(10000);
    expect(root.querySelector('[role="alert"]').hidden).to.be.true;
    submit();
    form.onSuccess.firstCall.args[0]();
    clock.tick(10000);
    expect(root.querySelector('[role="alert"]').hidden).to.be.true;
  });

  it('leaves SDK-protected submissions and legacy test records without a Milo watchdog', async () => {
    const form = mockRenderedForm();
    const block = makeBlock();
    await init(block);
    const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const root = form.getFormElem()[0];
    root.dataset.mktoSubmitState = 'idle';
    form.onSubmit.firstCall.args[0]();
    clock.tick(10000);
    expect(root.querySelector('[role="alert"]:not([hidden])')).to.be.null;
    root.dispatchEvent(new CustomEvent('mkto:submit-error'));
    expect(root.querySelector('[role="alert"]').hidden).to.be.false;
    root.removeAttribute('data-mkto-submit-state');
    const originalTestRecord = window.mkto_isTestRecord;
    try {
      window.mkto_isTestRecord = () => 'test_no_submit';
      form.onSubmit.firstCall.args[0]();
      clock.tick(10000);
      expect(root.querySelector('[role="alert"]').hidden).to.be.true;
      expect(window.lana.log.called).to.be.false;
      window.mkto_isTestRecord = () => 'not_test';
      form.onSubmit.firstCall.args[0]();
      clock.tick(10000);
      expect(root.querySelector('[role="alert"]').hidden).to.be.false;
      form.onSuccess.firstCall.args[0]();
    } finally {
      window.mkto_isTestRecord = originalTestRecord;
    }
  });

  it('keeps the validation summary above Submit after the SDK re-renders the form', async () => {
    const form = mockRenderedForm();
    const block = makeBlock();
    await init(block);
    form.onValidate.firstCall.args[0](false);
    await waitForError(block, 'Please correct the highlighted fields.');
    const root = form.getFormElem()[0];
    const actions = document.createElement('div');
    actions.className = 'mktoButtonRow';
    actions.innerHTML = '<button type="submit">Submit</button>';
    const positioned = new Promise((resolve) => {
      const observer = new MutationObserver(() => {
        if (!actions.previousElementSibling?.matches('[role="alert"]')) return;
        observer.disconnect();
        resolve();
      });
      observer.observe(root, { childList: true, subtree: true });
    });
    root.replaceChildren(actions);
    await positioned;
    expect(root.querySelector('[role="alert"]').hidden).to.be.false;
  });

  it('maintains date hints after field conversion and scrolls focused mobile fields', async () => {
    originalViewport = { width: window.innerWidth, height: window.innerHeight };
    await setViewport({ width: 800, height: 800 });
    const scroll = sinon.stub(window, 'scrollTo');
    sinon.stub(window, 'matchMedia').returns({ matches: false });
    loadMkto.callsFake(async () => {
      const form = document.querySelector('form');
      form.innerHTML = '<div class="mktoFieldWrap"><input type="text"></div><div class="mktoFieldWrap"><input type="date" max="2030-12-31"></div>';
      form.dataset.mktoState = 'ready';
      readySDK({ getFormElem: () => [form], onSuccess: sinon.spy() });
    });
    const block = makeBlock();
    await loadBlock(block);
    const input = block.querySelector('input');
    input.focus();
    expect(scroll.calledOnce).to.be.true;
    const converted = new Promise((resolve) => {
      const observer = new MutationObserver(() => {
        if (!input.parentElement.querySelector('.mktoDatePlaceholder')) return;
        observer.disconnect();
        resolve();
      });
      observer.observe(input.parentElement, { childList: true });
    });
    input.type = 'date';
    await converted;
    expect(input.max).to.equal('9999-12-31');
    expect(block.querySelector('input[max="2030-12-31"]')).to.exist;
    const wrapper = input.parentElement;
    expect(wrapper.querySelector('.mktoDatePlaceholder').textContent).to.include('YYYY');
    expect(wrapper.classList.contains('mktoDateFieldEmpty')).to.be.true;
    const outside = document.createElement('button');
    document.body.append(outside);
    outside.focus();
    await new Promise((resolve) => { requestAnimationFrame(resolve); });
    expect(getComputedStyle(wrapper.querySelector('.mktoDatePlaceholder')).display).to.equal('block');
    input.value = '2026-12-17';
    input.dispatchEvent(new Event('input'));
    expect(wrapper.classList.contains('mktoDateFieldEmpty')).to.be.false;
    expect(getComputedStyle(wrapper.querySelector('.mktoDatePlaceholder')).display).to.equal('none');
    expect(block.querySelectorAll('.mktoDatePlaceholder')).to.have.length(2);
  });

  [
    { name: 'missing configuration', config: {} },
    { name: 'missing Munchkin ID', config: { ...formConfig, 'marketo munckin': '' } },
    { name: 'invalid form ID', config: { ...formConfig, 'form id': 'not-a-form' } },
    { name: 'unsupported host protocol', config: { ...formConfig, 'marketo host': 'ftp://engage.adobe.com' } },
  ].forEach(({ name, config }) => {
    it(`rejects ${name} without consuming authored content`, async () => {
      const block = makeBlock(config);
      const content = block.innerHTML;
      let failure;
      try {
        await init(block);
      } catch (error) {
        failure = error;
      }
      expect(failure).to.be.instanceOf(Error);
      expect(loadMkto.called).to.be.false;
      expect(block.innerHTML).to.equal(content);
    });
  });
});

describe('C2 Marketo library resolution', () => {
  const hostname = 'main--da-bacom--adobecom.aem.live';

  [
    { search: '', expected: 'https://main--da-marketo--adobecom.aem.live/mkto' },
    { search: '?marketolibs=local', expected: 'http://localhost:6586/mkto' },
    { search: '?marketolibs=c2-forms', expected: 'https://c2-forms--da-marketo--adobecom.aem.live/mkto' },
    { search: '?marketolibs=c2-forms--da-marketo--adobecom', expected: 'https://c2-forms--da-marketo--adobecom.aem.live/mkto' },
  ].forEach(({ search, expected }) => {
    it(`resolves ${search || 'the default library without metadata'}`, () => {
      expect(getMarketoLibsBase({ hostname, search })).to.equal(expected);
    });
  });

  it('uses the production library regardless of preview overrides', () => {
    expect(getMarketoLibsBase({ hostname: 'business.adobe.com', search: '?marketolibs=local' })).to.equal('/mkto');
  });

  it('rejects invalid branch names', () => {
    expect(() => getMarketoLibsBase({ hostname, search: '?marketolibs=../other' })).to.throw('Invalid marketolibs');
  });
});
