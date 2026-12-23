/* eslint-disable no-unused-expressions */

import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { sampleRUM } from '../../libs/utils/samplerum.js';
import {
  configureRumRate,
  enhanceRum,
  initRum,
  observeCustomElementBlocksForRUM,
  parsePageperfRate,
  resolveRumRate,
  toRumSlug,
  trackRumCheckpoint,
} from '../../libs/utils/utils.js';

describe('SampleRUM', () => {
  const originalUrl = window.location.href;
  const originalAddEventListener = window.addEventListener.bind(window);
  let addedListeners;
  let sendBeacon;

  const setSearch = (search, hash = '') => {
    const url = new URL(originalUrl);
    url.search = search;
    url.hash = hash;
    window.history.replaceState({}, '', url.href);
  };

  const getBeaconPayload = async (callIndex = 0) => {
    const [url, body] = sendBeacon.getCall(callIndex).args;
    const text = body instanceof Blob ? await body.text() : body;
    return { url, data: JSON.parse(text), body };
  };

  beforeEach(() => {
    addedListeners = [];
    window.addEventListener = (type, listener, options) => {
      addedListeners.push([type, listener, options]);
      originalAddEventListener(type, listener, options);
    };
    sendBeacon = sinon.stub(navigator, 'sendBeacon');
    window.hlx = { RUM_MANUAL_ENHANCE: true };
  });

  afterEach(() => {
    window.addEventListener = originalAddEventListener;
    addedListeners.forEach(([type, listener, options]) => {
      window.removeEventListener(type, listener, options);
    });
    sendBeacon.restore();
    sinon.restore();
    delete window.hlx;
    delete window.SAMPLE_PAGEVIEWS_AT_RATE;
    delete window.RUM_BASE;
    delete window.RUM_PARAMS;
    delete sampleRUM.baseURL;
    delete sampleRUM.collectBaseURL;
    delete sampleRUM.sendPing;
    delete sampleRUM.enhancerContext;
    document.querySelectorAll('script[src*="rum-enhancer"]').forEach((el) => el.remove());
    document.getElementById('RUM_BASE')?.remove();
    window.history.replaceState({}, '', originalUrl);
  });

  it('collects RUM data with 9-char UUID, sanitized referer, and webdriver marker', async () => {
    setSearch('?rum=on&secret=token', '#section-1');

    sampleRUM();

    expect(sendBeacon.calledOnce).to.be.true;
    const { url, data } = await getBeaconPayload(0);
    expect(url).to.equal('https://rum.hlx.page/.rum/1');
    expect(data.checkpoint).to.equal('top');
    expect(data.weight).to.equal(1);
    expect(data.id).to.match(/^[0-9a-f]{9}$/);
    expect(data.referer).to.equal(window.location.origin + window.location.pathname);
    expect(data.referer).to.not.include('secret=token');
    expect(data.referer).to.not.include('#section-1');
    if (navigator.webdriver) {
      expect(data.ua).to.include('+http://navigator.webdriver');
    }

    sendBeacon.resetHistory();
    window.hlx.rum.collector = sinon.stub();
    sampleRUM('cwv', { foo: 'bar' });
    expect(window.hlx.rum.collector.calledOnce).to.be.true;

    window.hlx.rum.collector.resetHistory();
    sampleRUM('error', { foo: 'bar' });
    expect(window.hlx.rum.collector.calledOnce).to.be.true;

    // loadresource is suppressed to avoid bundle bloat while missingresource is preserved
    window.hlx.rum.collector.resetHistory();
    sampleRUM('loadresource', { source: 'https://www.adobe.com/foo.json', target: 120 });
    expect(window.hlx.rum.collector.called).to.be.false;

    sampleRUM('missingresource', { source: 'https://www.adobe.com/missing.json', target: 404 });
    expect(window.hlx.rum.collector.calledOnce).to.be.true;
  });

  it('omits webdriver ua marker when navigator.webdriver is false', async () => {
    sinon.stub(navigator, 'webdriver').value(false);
    setSearch('?rum=on');

    sampleRUM();

    const { data } = await getBeaconPayload(0);
    expect(data.ua).to.be.undefined;
  });

  it('supports rate precedence for ?rum, SAMPLE_PAGEVIEWS_AT_RATE, and ?optel', async () => {
    // ?rum=on overrides SAMPLE_PAGEVIEWS_AT_RATE
    window.SAMPLE_PAGEVIEWS_AT_RATE = 'high';
    setSearch('?rum=on');
    sampleRUM();
    expect(window.hlx.rum.weight).to.equal(1);
    expect(window.hlx.rum.isSelected).to.be.true;

    // ?rum=off disables collection
    delete window.hlx;
    window.hlx = { RUM_MANUAL_ENHANCE: true };
    sendBeacon.resetHistory();
    setSearch('?rum=off');
    sampleRUM();
    expect(window.hlx.rum.weight).to.equal(0);
    expect(window.hlx.rum.isSelected).to.be.false;
    expect(sendBeacon.called).to.be.false;

    // SAMPLE_PAGEVIEWS_AT_RATE=high sets weight 10; default when unset is weight 20 (5%)
    delete window.hlx;
    window.hlx = { RUM_MANUAL_ENHANCE: true };
    setSearch('');
    window.SAMPLE_PAGEVIEWS_AT_RATE = 'high';
    sampleRUM();
    expect(window.hlx.rum.weight).to.equal(10);

    delete window.hlx;
    delete window.SAMPLE_PAGEVIEWS_AT_RATE;
    window.hlx = { RUM_MANUAL_ENHANCE: true };
    sampleRUM();
    expect(window.hlx.rum.weight).to.equal(20);

    // ?optel=on overrides SAMPLE_PAGEVIEWS_AT_RATE just like ?rum=on
    delete window.hlx;
    window.SAMPLE_PAGEVIEWS_AT_RATE = '20';
    window.hlx = { RUM_MANUAL_ENHANCE: true };
    setSearch('?optel=on');
    sampleRUM();
    expect(window.hlx.rum.weight).to.equal(1);
    expect(window.hlx.rum.isSelected).to.be.true;
  });

  it('preserves sampleRUM.enhance across subsequent checkpoint calls and injects script once', () => {
    setSearch('?rum=on');
    sampleRUM.enhancerContext = {
      enhancerVersion: '2.10.0',
      enhancerHash: 'sha384-testHash',
    };
    const appended = [];
    sinon.stub(document.head, 'appendChild').callsFake((node) => {
      appended.push(node);
      node.type = 'text/plain';
      document.body.appendChild(node);
      return node;
    });

    sampleRUM();
    sampleRUM('utm', { source: 'utm_source', target: 'test' });
    expect(appended).to.have.lengthOf(0);

    sampleRUM.enhance();
    sampleRUM.enhance();

    expect(appended).to.have.lengthOf(1);
    expect(appended[0].src).to.equal('https://rum.hlx.page/.rum/@adobe/helix-rum-enhancer@2.10.0/src/index.js');
    expect(appended[0].integrity).to.equal('sha384-testHash');
    expect(appended[0].getAttribute('crossorigin')).to.equal('anonymous');

    // Auto-enhances immediately when RUM_MANUAL_ENHANCE is unset
    appended.pop().remove();
    delete window.hlx;
    delete sampleRUM.enhancerContext;
    sampleRUM();
    expect(appended).to.have.lengthOf(1);
    expect(appended[0].src).to.equal('https://rum.hlx.page/.rum/@adobe/helix-rum-enhancer@%5E2/src/index.js');
  });

  it('ignores DOM-clobbered window.RUM_BASE and accepts URL objects', async () => {
    const clobber = document.createElement('a');
    clobber.id = 'RUM_BASE';
    clobber.href = 'https://evil.example/';
    document.body.appendChild(clobber);
    setSearch('?rum=on');

    sampleRUM();
    const { url } = await getBeaconPayload(0);
    expect(url).to.equal('https://rum.hlx.page/.rum/1');

    // Valid URL instance matching window.location.origin sends a Blob
    clobber.remove();
    delete window.hlx;
    delete sampleRUM.baseURL;
    delete sampleRUM.collectBaseURL;
    sendBeacon.resetHistory();
    window.hlx = { RUM_MANUAL_ENHANCE: true };
    window.RUM_BASE = new URL(window.location.origin);
    window.RUM_PARAMS = { foo: 'bar' };

    sampleRUM();
    const sameOrigin = await getBeaconPayload(0);
    expect(sameOrigin.url).to.equal(`${window.location.origin}/.rum/1?foo=bar`);
    expect(sameOrigin.body).to.be.instanceOf(Blob);
  });

  it('reports DOM Event unhandled rejections with an element locator and Error stack traces', () => {
    setSearch('?rum=on');
    sampleRUM();

    const collector = sinon.stub();
    window.hlx.rum.collector = collector;

    const [, onRejection] = addedListeners.find(([type]) => type === 'unhandledrejection');
    const [, onError] = addedListeners.find(([type]) => type === 'error');

    const scriptEl = document.createElement('script');
    scriptEl.src = 'https://example.com/failed.js';
    const failEvent = new Event('error');
    Object.defineProperty(failEvent, 'target', { value: scriptEl });
    onRejection({ reason: failEvent });

    expect(collector.calledOnce).to.be.true;
    expect(collector.getCall(0).args[0]).to.equal('error');
    expect(collector.getCall(0).args[1]).to.deep.equal({
      source: 'Unhandled Rejection',
      target: 'script@https://example.com/failed.js',
    });

    // Long locator is capped at 200 chars
    collector.resetHistory();
    const longEl = document.createElement('link');
    longEl.href = `https://example.com/${'a'.repeat(250)}.css`;
    const longEvent = new Event('error');
    Object.defineProperty(longEvent, 'target', { value: longEl });
    onRejection({ reason: longEvent });
    expect(collector.getCall(0).args[1].target).to.have.lengthOf(200);

    // Error rejection and window error extract stack source and message
    collector.resetHistory();
    const err = new Error('boom');
    err.stack = 'Error: boom\n    at loadBlock (https://www.adobe.com/libs/utils/utils.js:10:5)';
    onRejection({ reason: err });
    expect(collector.getCall(0).args[1]).to.deep.equal({
      source: 'loadBlock@https://www.adobe.com/libs/utils/utils.js:10:5',
      target: 'Error: boom',
    });

    collector.resetHistory();
    onError({ error: err });
    expect(collector.getCall(0).args[1]).to.deep.equal({
      source: 'loadBlock@https://www.adobe.com/libs/utils/utils.js:10:5',
      target: 'Error: boom',
    });
  });

  it('sends immediate CSP error ping only for enforced helix-rum-enhancer violations', async () => {
    setSearch('?rum=on');
    sampleRUM();
    sendBeacon.resetHistory();

    const dispatchCsp = (blockedURI, disposition) => {
      const ev = new Event('securitypolicyviolation');
      Object.defineProperties(ev, {
        blockedURI: { value: blockedURI },
        disposition: { value: disposition },
      });
      window.dispatchEvent(ev);
    };

    // Ignored: report-only or unrelated URI
    dispatchCsp('https://rum.hlx.page/.rum/@adobe/helix-rum-enhancer@^2/src/index.js', 'report');
    dispatchCsp('https://example.com/other.js', 'enforce');
    expect(sendBeacon.called).to.be.false;

    // Reported: enforced violation for helix-rum-enhancer
    const blocked = 'https://rum.hlx.page/.rum/@adobe/helix-rum-enhancer@^2/src/index.js';
    dispatchCsp(blocked, 'enforce');
    expect(sendBeacon.calledOnce).to.be.true;
    const { data } = await getBeaconPayload(0);
    expect(data.checkpoint).to.equal('error');
    expect(data.source).to.equal('csp');
    expect(data.target).to.equal(blocked);
  });

  describe('configureRumRate and initRum', () => {
    const addMeta = (name, content) => {
      const meta = document.createElement('meta');
      meta.name = name;
      meta.content = content;
      document.head.appendChild(meta);
      return meta;
    };

    afterEach(() => {
      document.head.querySelectorAll('meta[name="rum-rate"], meta[name="pageperf-rate"], meta[name="template"]')
        .forEach((m) => m.remove());
    });

    it('applies <meta name="rum-rate" content="high"> and defers enhancer in initRum()', async () => {
      delete window.hlx;
      addMeta('rum-rate', 'high');
      sinon.stub(Math, 'random').returns(0);
      const appendStub = sinon.stub(document.head, 'appendChild');

      await initRum();

      expect(window.SAMPLE_PAGEVIEWS_AT_RATE).to.equal('high');
      expect(window.hlx.RUM_MANUAL_ENHANCE).to.be.true;
      expect(window.hlx.rum.weight).to.equal(10);
      expect(sendBeacon.calledOnce).to.be.true;
      const { url, data } = await getBeaconPayload(0);
      expect(url).to.equal('https://rum.hlx.page/.rum/10');
      expect(data.checkpoint).to.equal('top');
      expect(appendStub.called).to.be.false;
    });

    it('rejects disallowed 100% metadata (on / 1) and defaults to weight 20 (5%)', async () => {
      delete window.hlx;
      addMeta('rum-rate', 'on');
      await initRum();
      expect(window.SAMPLE_PAGEVIEWS_AT_RATE).to.be.undefined;
      expect(window.hlx.RUM_MANUAL_ENHANCE).to.be.true;
      expect(window.hlx.rum.weight).to.equal(20);

      expect(resolveRumRate('1')).to.be.null;
    });

    it('sets high sampling rate for 404 template metadata when rum-rate is unset', () => {
      delete window.hlx;
      addMeta('template', '404');

      configureRumRate();

      expect(window.SAMPLE_PAGEVIEWS_AT_RATE).to.equal('high');
    });

    it('supports pageperf-rate interchangeably with rum-rate for named rates and collector weights', async () => {
      expect(resolveRumRate('0')).to.equal('off');
      expect(resolveRumRate('10')).to.equal('high');
      expect(resolveRumRate('20')).to.equal('20');
      expect(resolveRumRate('default')).to.equal('20');
      expect(resolveRumRate('100')).to.equal('medium');
      expect(resolveRumRate('1000')).to.equal('low');
      expect(resolveRumRate('on')).to.be.null;
      expect(resolveRumRate('1')).to.be.null;
      expect(resolveRumRate('-5')).to.be.null;
      expect(resolveRumRate('invalid')).to.be.null;

      // Existing adobe.com <meta name="pageperf-rate" content="20"> maps to weight 20 (5%)
      delete window.hlx;
      addMeta('pageperf-rate', '20');
      sinon.stub(Math, 'random').returns(0);
      await initRum();
      expect(window.SAMPLE_PAGEVIEWS_AT_RATE).to.equal('20');
      expect(window.hlx.rum.weight).to.equal(20);
      const { url } = await getBeaconPayload(0);
      expect(url).to.equal('https://rum.hlx.page/.rum/20');

      // rum-rate takes precedence over pageperf-rate when both are set
      delete window.hlx;
      delete window.SAMPLE_PAGEVIEWS_AT_RATE;
      addMeta('rum-rate', 'low');
      configureRumRate();
      expect(window.SAMPLE_PAGEVIEWS_AT_RATE).to.equal('low');
    });

    it('preserves pre-set SAMPLE_PAGEVIEWS_AT_RATE and lets ?rum=on override rum-rate', async () => {
      delete window.hlx;
      window.SAMPLE_PAGEVIEWS_AT_RATE = 'low';
      addMeta('rum-rate', 'high');
      configureRumRate();
      expect(window.SAMPLE_PAGEVIEWS_AT_RATE).to.equal('low');

      delete window.hlx;
      delete window.SAMPLE_PAGEVIEWS_AT_RATE;
      setSearch('?rum=on');
      await initRum();
      expect(window.SAMPLE_PAGEVIEWS_AT_RATE).to.equal('high');
      expect(window.hlx.rum.weight).to.equal(1);
    });

    it('enhanceRum injects enhancer once and re-notifies loaded custom-element blocks', async () => {
      const card = document.createElement('merch-card');
      card.dataset.blockName = 'merch-card';
      card.dataset.blockStatus = 'loaded';
      document.body.appendChild(card);

      const appended = [];
      const appendStub = sinon.stub(document.head, 'appendChild').callsFake((node) => {
        if (node.tagName === 'SCRIPT' && node.src?.includes('rum-enhancer')) {
          appended.push(node);
          node.type = 'text/plain';
          document.body.appendChild(node);
          return node;
        }
        return appendStub.wrappedMethod.call(document.head, node);
      });

      const mutated = [];
      const mo = new MutationObserver((records) => {
        records.forEach((r) => mutated.push(r.target));
      });
      mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-block-status'] });

      try {
        delete window.hlx;
        setSearch('?optel=on');
        await initRum();
        expect(appended).to.have.lengthOf(0);

        await enhanceRum();
        await enhanceRum();
        expect(appended).to.have.lengthOf(1);
        expect(mutated).to.have.lengthOf(0);

        appended[0].dispatchEvent(new Event('load'));
        await new Promise((resolve) => { setTimeout(resolve, 0); });
        expect(mutated).to.include(card);

        // Idempotent guard prevents re-notifying twice
        const before = mutated.length;
        observeCustomElementBlocksForRUM();
        appended[0].dispatchEvent(new Event('load'));
        await new Promise((resolve) => { setTimeout(resolve, 0); });
        expect(window.hlx.rumCustomBlocksObserved).to.be.true;
        expect(mutated).to.have.lengthOf(before);
      } finally {
        mo.disconnect();
        appendStub.restore();
        card.remove();
        appended.forEach((el) => el.remove());
      }
    });

    it('observeCustomElementBlocksForRUM notifies immediately when enhancer trackCheckpoint is already active', async () => {
      const card = document.createElement('merch-card');
      card.dataset.blockName = 'merch-card';
      card.dataset.blockStatus = 'loaded';
      document.body.appendChild(card);

      const mutated = [];
      const mo = new MutationObserver((records) => {
        records.forEach((r) => mutated.push(r.target));
      });
      mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-block-status'] });

      const trackCheckpoint = function trackCheckpoint() {};
      try {
        window.hlx = { rum: { isSelected: true, collector: trackCheckpoint } };
        observeCustomElementBlocksForRUM();
        await new Promise((resolve) => { setTimeout(resolve, 0); });
        expect(mutated).to.include(card);
      } finally {
        mo.disconnect();
        card.remove();
      }
    });

    it('parsePageperfRate converts named rates, preserves pageperf percentages, and converts rum-rate weights', () => {
      expect(parsePageperfRate('high')).to.equal(10);
      expect(parsePageperfRate('default')).to.equal(5);
      expect(parsePageperfRate('medium')).to.equal(1);
      expect(parsePageperfRate('low')).to.equal(0.1);
      expect(parsePageperfRate('off')).to.equal(0);
      expect(parsePageperfRate('25')).to.equal(25);
      expect(parsePageperfRate('100')).to.equal(100);
      expect(parsePageperfRate('invalid')).to.be.undefined;
      expect(parsePageperfRate(null)).to.be.undefined;

      // Fallback to rum-rate converts OpTel collector weights to percentages
      expect(parsePageperfRate(null, '1000')).to.equal(0.1);
      expect(parsePageperfRate(null, '100')).to.equal(1);
      expect(parsePageperfRate(null, '20')).to.equal(5);
      expect(parsePageperfRate(null, '10')).to.equal(10);
      expect(parsePageperfRate(null, '0')).to.equal(0);
      expect(parsePageperfRate(null, 'default')).to.equal(5);
      expect(parsePageperfRate(null, 'on')).to.be.undefined;
      expect(parsePageperfRate('50', '1000')).to.equal(50);
    });

    it('toRumSlug, trackRumCheckpoint, and enhanceRum handle normalization, dedupe, and null rumInit safely', async () => {
      expect(toRumSlug('  Hello_World 2026! ')).to.equal('hello-world-2026');
      expect(toRumSlug(null)).to.equal('');

      const stub = sinon.stub();
      window.hlx = { rum: { isSelected: true, sampleRUM: stub } };
      trackRumCheckpoint('audience', { source: 'mas-en-ch', target: 'mas-en-us:mas-en-ch' }, 'audience:mas');
      trackRumCheckpoint('audience', { source: 'mas-en-ch', target: 'mas-en-us:mas-en-ch' }, 'audience:mas');
      expect(stub.calledOnce).to.be.true;

      window.hlx = { rumInit: Promise.resolve(null) };
      trackRumCheckpoint('audience', { source: 'tab-1-1', target: 'tab-1:tab-1-1:tab-1-2' });
      await enhanceRum();
      expect(stub.calledOnce).to.be.true;

      window.hlx = { rumInit: Promise.resolve(() => {}) };
      await enhanceRum();
    });
  });
});
