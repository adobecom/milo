/* eslint-disable no-use-before-define */
import { expect } from '@esm-bundle/chai';
import { readFile } from '@web/test-runner-commands';
import sinon from 'sinon';
import logWebVitals from '../../libs/utils/logWebVitals.js';

document.body.innerHTML = await readFile({ path: './mocks/body.html' });

function parseVitals(logStr) {
  return logStr.split(',').reduce((acc, pair) => {
    const [key, value] = pair.split('=');
    acc[key] = value;
    return acc;
  }, {});
}

function stubDocumentProp(prop, getter) {
  const original = Object.getOwnPropertyDescriptor(document, prop);
  Object.defineProperty(document, prop, {
    configurable: true,
    get: getter,
  });
  return () => {
    if (original) {
      Object.defineProperty(document, prop, original);
    } else {
      delete document[prop];
    }
  };
}

function createMockPerformanceObserver() {
  const observers = [];
  class MockPerformanceObserver {
    constructor(callback) {
      this.callback = callback;
      this.type = null;
      this.disconnected = false;
      this.pending = [];
      this.disconnect = sinon.spy(() => {
        this.disconnected = true;
      });
      this.takeRecords = sinon.spy(() => this.pending.splice(0));
      observers.push(this);
    }

    observe(opts) {
      this.type = opts.type;
    }

    emit(entries) {
      if (this.disconnected) return;
      this.callback({ getEntries: () => entries });
    }
  }

  const OriginalPerformanceObserver = window.PerformanceObserver;
  window.PerformanceObserver = MockPerformanceObserver;

  return {
    observers,
    getByType: (type) => observers.find((obs) => obs.type === type),
    restore: () => {
      window.PerformanceObserver = OriginalPerformanceObserver;
    },
  };
}

window.adobePrivacy = { activeCookieGroups: () => ['C0002'] };
describe('Log Web Vitals', () => {
  it('Logs data to lana', (done) => {
    window.lana = {
      log: (logStr, logOpts) => {
        const vitals = parseVitals(logStr);

        expect(vitals).to.have.property('chromeVer');
        const cls = parseFloat(vitals.cls);
        expect(cls).to.be.within(0, 1);
        expect(vitals).to.have.property('country');
        const downlink = parseFloat(vitals.downlink);
        expect(downlink).to.be.within(0, 10);
        expect(parseInt(vitals.lcp, 10)).to.be.greaterThan(1);
        expect(vitals).to.have.property('lcpEl');
        expect(vitals.lcpEl).to.be.a('string').that.is.not.empty;
        expect(vitals).to.have.property('lcpElType');
        expect(vitals.lcpElType).to.be.a('string').that.is.not.empty;
        expect(vitals.lcpSectionOne).to.equal('true');
        expect(vitals.loggedIn).to.equal('false');
        expect(vitals.manifest3path).to.equal('/cc-shared/fragments/promos/2024/americas/cci-all-apps-q3/cci-all-apps-q3.json');
        expect(vitals.manifest3selected).to.equal('all');
        expect(vitals.manifest4path).to.equal('/cc-shared/fragments/tests/2024/q2/ace0875/ace0875.json');
        expect(vitals.manifest4selected).to.equal('target-var-marqueelink');
        expect(vitals.os).to.be.oneOf(['mac', 'iOS', 'win', 'android', 'linux', '']);
        expect(vitals.tablet).to.be.oneOf(['yes', 'no']);
        expect(vitals.url).to.equal('localhost:2000/');
        expect(vitals.isMep).to.equal('false');
        expect(vitals.isFrag).to.equal('false');
        expect(parseInt(vitals.windowHeight, 10)).to.be.greaterThan(200);
        expect(parseInt(vitals.windowWidth, 10)).to.be.greaterThan(200);

        expect(logOpts.clientId).to.equal('pageperf');
        expect(logOpts.sampleRate).to.equal(100);

        done();
      },
    };
    logWebVitals(mepObject, { delay: 0, sampleRate: 100 });
    window.dispatchEvent(new Event('adobePrivacy:PrivacyCustom'));
  });

  describe('visibility, prerender, lifecycle, and defaults', () => {
    let mockPO;
    let restoreFns;
    let lanaLog;
    let clock;

    const getHeroEl = () => document.querySelector('main > div img') || document.querySelector('main > div');

    const stubPerformanceEntries = ({ navigation = [], visibilityState = [] } = {}) => {
      sinon.stub(window.performance, 'getEntriesByType').callsFake((type) => {
        if (type === 'navigation') return navigation;
        if (type === 'visibility-state') return visibilityState;
        return [];
      });
    };

    beforeEach(() => {
      restoreFns = [];
      clock = null;
      mockPO = createMockPerformanceObserver();
      lanaLog = sinon.spy();
      window.lana = { log: lanaLog };
      window.adobePrivacy = { activeCookieGroups: () => ['C0002'] };
    });

    afterEach(() => {
      clock?.restore();
      mockPO.restore();
      while (restoreFns.length) restoreFns.pop()();
      sinon.restore();
    });

    it('does not log LCP for a tab opened in the background', () => {
      let state = 'hidden';
      restoreFns.push(stubDocumentProp('visibilityState', () => state));
      stubPerformanceEntries({ visibilityState: [{ name: 'hidden', startTime: 0 }] });

      logWebVitals(mepObject, { delay: 0, sampleRate: 100 });
      expect(mockPO.observers).to.have.lengthOf(0);

      state = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));
      expect(lanaLog.called).to.be.false;
    });

    it('does not log LCP for a background-opened tab focused before logWebVitals runs', () => {
      restoreFns.push(stubDocumentProp('visibilityState', () => 'visible'));
      stubPerformanceEntries({
        visibilityState: [
          { name: 'hidden', startTime: 0 },
          { name: 'visible', startTime: 1800000 },
        ],
      });

      logWebVitals(mepObject, { delay: 0, sampleRate: 100 });
      expect(mockPO.observers).to.have.lengthOf(0);
      expect(lanaLog.called).to.be.false;
    });

    it('falls back to document.visibilityState when visibility-state entries are unavailable', () => {
      restoreFns.push(stubDocumentProp('visibilityState', () => 'hidden'));
      stubPerformanceEntries({ visibilityState: [] });

      logWebVitals(mepObject, { delay: 0, sampleRate: 100 });
      expect(mockPO.observers).to.have.lengthOf(0);
      expect(lanaLog.called).to.be.false;
    });

    it('disconnects observers and skips LCP when hidden before first paint via visibilitychange', () => {
      let state = 'visible';
      restoreFns.push(stubDocumentProp('visibilityState', () => state));
      stubPerformanceEntries({ visibilityState: [{ name: 'visible', startTime: 0 }] });

      logWebVitals(mepObject, { delay: 0, sampleRate: 100 });
      const lcpObs = mockPO.getByType('largest-contentful-paint');
      const clsObs = mockPO.getByType('layout-shift');
      expect(lcpObs).to.exist;
      expect(clsObs).to.exist;

      // Visible visibilitychange should be ignored
      document.dispatchEvent(new Event('visibilitychange'));
      expect(lcpObs.disconnect.called).to.be.false;

      state = 'hidden';
      document.dispatchEvent(new Event('visibilitychange'));
      expect(lcpObs.disconnect.calledOnce).to.be.true;
      expect(clsObs.disconnect.calledOnce).to.be.true;

      state = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));
      lcpObs.emit([{ startTime: 1800000, element: getHeroEl() }]);
      expect(lanaLog.called).to.be.false;
    });

    it('disconnects observers and skips LCP when hidden before first paint via pagehide', () => {
      restoreFns.push(stubDocumentProp('visibilityState', () => 'visible'));
      stubPerformanceEntries({ visibilityState: [{ name: 'visible', startTime: 0 }] });

      logWebVitals(mepObject, { delay: 0, sampleRate: 100 });
      const lcpObs = mockPO.getByType('largest-contentful-paint');
      const clsObs = mockPO.getByType('layout-shift');

      window.dispatchEvent(new Event('pagehide'));
      expect(lcpObs.disconnect.calledOnce).to.be.true;
      expect(clsObs.disconnect.calledOnce).to.be.true;
      expect(lanaLog.called).to.be.false;
    });

    it('ignores buffered entries after firstHiddenTime while keeping valid earlier LCP entries', () => {
      clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      restoreFns.push(stubDocumentProp('visibilityState', () => 'visible'));
      stubPerformanceEntries({
        visibilityState: [
          { name: 'visible', startTime: 0 },
          { name: 'hidden', startTime: 1500 },
          { name: 'visible', startTime: 1800000 },
        ],
      });

      logWebVitals(mepObject, { delay: 100, sampleRate: 100 });
      const lcpObs = mockPO.getByType('largest-contentful-paint');
      const clsObs = mockPO.getByType('layout-shift');

      lcpObs.emit([
        { startTime: 820.9, element: getHeroEl() },
        { startTime: 1800200, element: getHeroEl() },
      ]);
      clock.tick(100);

      expect(lanaLog.calledOnce).to.be.true;
      const vitals = parseVitals(lanaLog.firstCall.args[0]);
      expect(vitals.lcp).to.equal('820');
      expect(lcpObs.disconnect.calledOnce).to.be.true;
      expect(clsObs.disconnect.calledOnce).to.be.true;
    });

    it('discards LCP and disconnects when all buffered entries occurred after firstHiddenTime', () => {
      restoreFns.push(stubDocumentProp('visibilityState', () => 'visible'));
      stubPerformanceEntries({
        visibilityState: [
          { name: 'visible', startTime: 0 },
          { name: 'hidden', startTime: 500 },
          { name: 'visible', startTime: 1800000 },
        ],
      });

      logWebVitals(mepObject, { delay: 0, sampleRate: 100 });
      const lcpObs = mockPO.getByType('largest-contentful-paint');
      const clsObs = mockPO.getByType('layout-shift');

      lcpObs.emit([{ startTime: 1800100, element: getHeroEl() }]);

      expect(lanaLog.called).to.be.false;
      expect(lcpObs.disconnect.calledOnce).to.be.true;
      expect(clsObs.disconnect.calledOnce).to.be.true;
    });

    it('keeps a valid pre-hide LCP and ignores post-hide candidates during the delay window', () => {
      clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      let state = 'visible';
      restoreFns.push(stubDocumentProp('visibilityState', () => state));
      stubPerformanceEntries({ visibilityState: [{ name: 'visible', startTime: 0 }] });

      logWebVitals(mepObject, { delay: 1000, sampleRate: 100 });
      const lcpObs = mockPO.getByType('largest-contentful-paint');

      lcpObs.emit([{ startTime: 410.4, element: getHeroEl() }]);
      state = 'hidden';
      document.dispatchEvent(new Event('visibilitychange'));

      state = 'visible';
      lcpObs.emit([{ startTime: performance.now() + 60000, element: getHeroEl() }]);
      clock.tick(1000);

      expect(lanaLog.calledOnce).to.be.true;
      expect(parseVitals(lanaLog.firstCall.args[0]).lcp).to.equal('410');
      expect(lcpObs.disconnect.called).to.be.true;
    });

    it('flushes buffered pre-hide LCP entries via takeRecords before disconnecting on hide', () => {
      clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      let state = 'visible';
      restoreFns.push(stubDocumentProp('visibilityState', () => state));
      stubPerformanceEntries({ visibilityState: [{ name: 'visible', startTime: 0 }] });

      logWebVitals(mepObject, { delay: 100, sampleRate: 100 });
      const lcpObs = mockPO.getByType('largest-contentful-paint');

      const hideEvent = new Event('visibilitychange');
      const preHideStart = hideEvent.timeStamp / 2;
      lcpObs.pending.push({ startTime: preHideStart, element: getHeroEl() });

      state = 'hidden';
      document.dispatchEvent(hideEvent);

      expect(lcpObs.takeRecords.calledOnce).to.be.true;
      expect(lcpObs.disconnect.called).to.be.false;

      clock.tick(100);
      expect(lanaLog.calledOnce).to.be.true;
      expect(parseVitals(lanaLog.firstCall.args[0]).lcp).to.equal(String(Math.floor(preHideStart)));
      expect(lcpObs.disconnect.calledOnce).to.be.true;
    });

    it('subtracts activationStart for already-activated prerendered pages', () => {
      clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      restoreFns.push(stubDocumentProp('visibilityState', () => 'visible'));
      restoreFns.push(stubDocumentProp('prerendering', () => false));
      stubPerformanceEntries({
        navigation: [{ activationStart: 15000 }],
        visibilityState: [
          { name: 'hidden', startTime: 0 },
          { name: 'visible', startTime: 15000 },
        ],
      });

      logWebVitals(mepObject, { delay: 0, sampleRate: 100 });
      const lcpObs = mockPO.getByType('largest-contentful-paint');
      lcpObs.emit([{ startTime: 15450.8, element: getHeroEl() }]);
      clock.tick(0);

      expect(lanaLog.calledOnce).to.be.true;
      expect(parseVitals(lanaLog.firstCall.args[0]).lcp).to.equal('450');
    });

    it('clamps prerendered LCP painted before activation to 0', () => {
      clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      restoreFns.push(stubDocumentProp('visibilityState', () => 'visible'));
      restoreFns.push(stubDocumentProp('prerendering', () => false));
      stubPerformanceEntries({
        navigation: [{ activationStart: 15000 }],
        visibilityState: [
          { name: 'hidden', startTime: 0 },
          { name: 'visible', startTime: 15000 },
        ],
      });

      logWebVitals(mepObject, { delay: 0, sampleRate: 100 });
      const lcpObs = mockPO.getByType('largest-contentful-paint');
      lcpObs.emit([{ startTime: 600, element: getHeroEl() }]);
      clock.tick(0);

      expect(lanaLog.calledOnce).to.be.true;
      expect(parseVitals(lanaLog.firstCall.args[0]).lcp).to.equal('0');
    });

    it('waits for prerenderingchange before observing a prerendering page', () => {
      clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      let prerendering = true;
      let state = 'hidden';
      let navEntries = [{ activationStart: 0 }];
      let visEntries = [{ name: 'hidden', startTime: 0 }];

      restoreFns.push(stubDocumentProp('prerendering', () => prerendering));
      restoreFns.push(stubDocumentProp('visibilityState', () => state));
      sinon.stub(window.performance, 'getEntriesByType').callsFake((type) => {
        if (type === 'navigation') return navEntries;
        if (type === 'visibility-state') return visEntries;
        return [];
      });

      logWebVitals(mepObject, { delay: 0, sampleRate: 100 });
      expect(mockPO.observers).to.have.lengthOf(0);
      expect(lanaLog.called).to.be.false;

      prerendering = false;
      state = 'visible';
      navEntries = [{ activationStart: 20000 }];
      visEntries = [
        { name: 'hidden', startTime: 0 },
        { name: 'visible', startTime: 20000 },
      ];
      document.dispatchEvent(new Event('prerenderingchange'));

      const lcpObs = mockPO.getByType('largest-contentful-paint');
      expect(lcpObs).to.exist;
      lcpObs.emit([{ startTime: 20320.5, element: getHeroEl() }]);
      clock.tick(0);

      expect(lanaLog.calledOnce).to.be.true;
      expect(parseVitals(lanaLog.firstCall.args[0]).lcp).to.equal('320');
    });

    it('disconnects observers after sending the beacon to lana', () => {
      clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      restoreFns.push(stubDocumentProp('visibilityState', () => 'visible'));
      stubPerformanceEntries({ visibilityState: [{ name: 'visible', startTime: 0 }] });

      logWebVitals(mepObject, { delay: 100, sampleRate: 100 });
      const lcpObs = mockPO.getByType('largest-contentful-paint');
      const clsObs = mockPO.getByType('layout-shift');

      lcpObs.emit([{ startTime: 300, element: getHeroEl() }]);
      expect(lcpObs.disconnect.called).to.be.false;

      clock.tick(100);
      expect(lanaLog.calledOnce).to.be.true;
      expect(lcpObs.disconnect.calledOnce).to.be.true;
      expect(clsObs.disconnect.calledOnce).to.be.true;
    });

    it('clears stale element fields when a subsequent LCP candidate has a null element', () => {
      clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      restoreFns.push(stubDocumentProp('visibilityState', () => 'visible'));
      stubPerformanceEntries({ visibilityState: [{ name: 'visible', startTime: 0 }] });

      logWebVitals(mepObject, { delay: 100, sampleRate: 100 });
      const lcpObs = mockPO.getByType('largest-contentful-paint');

      lcpObs.emit([{ startTime: 200, element: getHeroEl() }]);
      lcpObs.emit([{ startTime: 450, element: null }]);
      clock.tick(100);

      expect(lanaLog.calledOnce).to.be.true;
      const vitals = parseVitals(lanaLog.firstCall.args[0]);
      expect(vitals.lcp).to.equal('450');
      expect(vitals.lcpElType).to.equal('Element Was Replaced');
      expect(vitals).to.not.have.property('lcpEl');
      expect(vitals).to.not.have.property('lcpSectionOne');
      expect(vitals).to.not.have.property('isFrag');
      expect(vitals).to.not.have.property('isMep');
    });

    it('reports isFrag and isMep for an LCP element inside a .fragment', () => {
      clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      restoreFns.push(stubDocumentProp('visibilityState', () => 'visible'));
      stubPerformanceEntries({ visibilityState: [{ name: 'visible', startTime: 0 }] });

      const frag = document.createElement('div');
      frag.className = 'fragment';
      frag.dataset.path = '/cc-shared/fragments/tests/2024/q2/ace0875/ace0875';
      const fragEl = document.createElement('p');
      fragEl.textContent = 'Fragment hero';
      frag.append(fragEl);
      document.querySelector('main > div').append(frag);
      restoreFns.push(() => frag.remove());

      logWebVitals(mepObject, { delay: 0, sampleRate: 100 });
      const firstLcpObs = mockPO.observers.filter(
        (obs) => obs.type === 'largest-contentful-paint',
      )[0];
      firstLcpObs.emit([{ startTime: 220, element: fragEl }]);
      clock.tick(0);

      const mepVitals = parseVitals(lanaLog.firstCall.args[0]);
      expect(mepVitals.isFrag).to.equal('true');
      expect(mepVitals.isMep).to.equal('true');

      logWebVitals(null, { delay: 0, sampleRate: 100 });
      const secondLcpObs = mockPO.observers.filter(
        (obs) => obs.type === 'largest-contentful-paint',
      )[1];
      secondLcpObs.emit([{ startTime: 240, element: fragEl }]);
      clock.tick(0);

      const nonMepVitals = parseVitals(lanaLog.secondCall.args[0]);
      expect(nonMepVitals.isFrag).to.equal('true');
      expect(nonMepVitals.isMep).to.equal('false');
    });

    it('handles delayed consent and avoids duplicate observers across consent events', () => {
      clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      restoreFns.push(stubDocumentProp('visibilityState', () => 'visible'));
      stubPerformanceEntries({ visibilityState: [{ name: 'visible', startTime: 0 }] });

      let groups = ['C0001'];
      window.adobePrivacy = { activeCookieGroups: () => groups };

      logWebVitals(mepObject, { delay: 0, sampleRate: 100 });
      expect(mockPO.observers).to.have.lengthOf(0);

      // Event without C0002 should not start observers
      window.dispatchEvent(new Event('adobePrivacy:PrivacyConsent'));
      expect(mockPO.observers).to.have.lengthOf(0);

      groups = ['C0001', 'C0002'];
      window.dispatchEvent(new Event('adobePrivacy:PrivacyCustom'));
      expect(mockPO.observers).to.have.lengthOf(2);

      // Extra consent events should not attach duplicate observers
      window.dispatchEvent(new Event('adobePrivacy:PrivacyConsent'));
      window.dispatchEvent(new Event('adobePrivacy:PrivacyCustom'));
      expect(mockPO.observers).to.have.lengthOf(2);

      const lcpObs = mockPO.getByType('largest-contentful-paint');
      lcpObs.emit([{ startTime: 250, element: getHeroEl() }]);
      clock.tick(0);

      expect(lanaLog.calledOnce).to.be.true;
      expect(parseVitals(lanaLog.firstCall.args[0]).lcp).to.equal('250');
    });

    it('still starts observers when PrivacyCustom is later re-dispatched with C0002', () => {
      clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      restoreFns.push(stubDocumentProp('visibilityState', () => 'visible'));
      stubPerformanceEntries({ visibilityState: [{ name: 'visible', startTime: 0 }] });

      let groups = ['C0001'];
      window.adobePrivacy = { activeCookieGroups: () => groups };

      logWebVitals(mepObject, { delay: 0, sampleRate: 100 });
      window.dispatchEvent(new Event('adobePrivacy:PrivacyCustom'));
      expect(mockPO.observers).to.have.lengthOf(0);

      groups = ['C0001', 'C0002'];
      window.dispatchEvent(new Event('adobePrivacy:PrivacyCustom'));
      expect(mockPO.observers).to.have.lengthOf(2);

      const lcpObs = mockPO.getByType('largest-contentful-paint');
      lcpObs.emit([{ startTime: 275, element: getHeroEl() }]);
      clock.tick(0);

      expect(lanaLog.calledOnce).to.be.true;
      expect(parseVitals(lanaLog.firstCall.args[0]).lcp).to.equal('275');
    });

    it('tracks firstHiddenTime while waiting for delayed consent', () => {
      let state = 'visible';
      let groups = ['C0001'];
      restoreFns.push(stubDocumentProp('visibilityState', () => state));
      stubPerformanceEntries({ visibilityState: [{ name: 'visible', startTime: 0 }] });
      window.adobePrivacy = { activeCookieGroups: () => groups };

      logWebVitals(mepObject, { delay: 0, sampleRate: 100 });

      state = 'hidden';
      document.dispatchEvent(new Event('visibilitychange'));

      state = 'visible';
      groups = ['C0002'];
      window.dispatchEvent(new Event('adobePrivacy:PrivacyConsent'));

      const lcpObs = mockPO.getByType('largest-contentful-paint');
      lcpObs.emit([{ startTime: performance.now() + 60000, element: getHeroEl() }]);

      expect(lanaLog.called).to.be.false;
      expect(lcpObs.disconnect.calledOnce).to.be.true;
    });

    it('falls back to default delay (1000ms) and sampleRate (50) for null, NaN, or negative options', () => {
      clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      restoreFns.push(stubDocumentProp('visibilityState', () => 'visible'));
      stubPerformanceEntries({ visibilityState: [{ name: 'visible', startTime: 0 }] });

      const randomStub = sinon.stub(Math, 'random').returns(0.6);
      logWebVitals(mepObject, { delay: null, sampleRate: Number.NaN });
      logWebVitals(mepObject, { delay: -5, sampleRate: -10 });
      expect(mockPO.observers).to.have.lengthOf(0);

      randomStub.returns(0.1);
      logWebVitals(mepObject, { delay: null, sampleRate: Number.NaN });
      const [firstLcpObs] = mockPO.observers.filter(
        (obs) => obs.type === 'largest-contentful-paint',
      );
      expect(firstLcpObs).to.exist;

      firstLcpObs.emit([{ startTime: 300, element: getHeroEl() }]);
      clock.tick(999);
      expect(lanaLog.called).to.be.false;
      clock.tick(1);
      expect(lanaLog.calledOnce).to.be.true;

      logWebVitals(mepObject, { delay: -5, sampleRate: -10 });
      const secondLcpObs = mockPO.observers.filter(
        (obs) => obs.type === 'largest-contentful-paint',
      )[1];
      expect(secondLcpObs).to.exist;

      secondLcpObs.emit([{ startTime: 320, element: getHeroEl() }]);
      clock.tick(999);
      expect(lanaLog.calledOnce).to.be.true;
      clock.tick(1);
      expect(lanaLog.calledTwice).to.be.true;
    });

    it('preserves explicit 0 sampleRate instead of falling back to default', () => {
      restoreFns.push(stubDocumentProp('visibilityState', () => 'visible'));
      stubPerformanceEntries({ visibilityState: [{ name: 'visible', startTime: 0 }] });
      sinon.stub(Math, 'random').returns(0);

      logWebVitals(mepObject, { delay: 0, sampleRate: 0 });
      expect(mockPO.observers).to.have.lengthOf(0);
      expect(lanaLog.called).to.be.false;
    });

    it('overrides sampleRate with the pageperf-rate query parameter', () => {
      const originalUrl = window.location.href;
      restoreFns.push(() => window.history.replaceState({}, '', originalUrl));
      restoreFns.push(stubDocumentProp('visibilityState', () => 'visible'));
      stubPerformanceEntries({ visibilityState: [{ name: 'visible', startTime: 0 }] });

      const randomStub = sinon.stub(Math, 'random').returns(0.95);
      window.history.replaceState({}, '', '?pageperf-rate=100');
      logWebVitals(mepObject, { delay: 0, sampleRate: 20 });
      expect(mockPO.observers).to.have.lengthOf(2);

      randomStub.returns(0);
      window.history.replaceState({}, '', '?pageperf-rate=0');
      logWebVitals(mepObject, { delay: 0, sampleRate: 100 });
      expect(mockPO.observers).to.have.lengthOf(2);

      // Invalid or negative query param falls back to metadata/option sampleRate
      randomStub.returns(0.25);
      window.history.replaceState({}, '', '?pageperf-rate=invalid');
      logWebVitals(mepObject, { delay: 0, sampleRate: 20 });
      window.history.replaceState({}, '', '?pageperf-rate=-5');
      logWebVitals(mepObject, { delay: 0, sampleRate: 20 });
      expect(mockPO.observers).to.have.lengthOf(2);

      randomStub.returns(0.1);
      logWebVitals(mepObject, { delay: 0, sampleRate: 20 });
      expect(mockPO.observers).to.have.lengthOf(4);
    });
  });
});

// Sample log string:
// eslint-disable-next-line max-len
// chromeVer=127.0.6533.17,cls=0.1842,country=,downlink=10,lcp=82,loggedIn=false,manifest3path=/cc-shared/fragments/promos/2024/americas/cci-all-apps-q3/cci-all-apps-q3.json,manifest3selected=all,manifest4path=/cc-shared/fragments/tests/2024/q2/ace0875/ace0875.json,manifest4selected=target-var-marqueelink,os=mac,url=localhost:2000/,windowHeight=600,windowWidth=800');

const mepObject = JSON.parse(`
{"preview":true,"variantOverride":{"/products/illustrator.json":"default","/cc-shared/fragments/promos/2024/americas/ste-back-to-school-q3/ste-back-to-school-q3.json":"default","/cc-shared/fragments/promos/2024/americas/cci-all-apps-q3/cci-all-apps-q3.json":"all","/cc-shared/fragments/tests/2024/q2/ace0875/ace0875.json":"target-var-marqueelink"},"highlight":false,"targetEnabled":true,"experiments":[{"variantNames":["target-edu_pzn","target-b2b_pzn","target-cpro_pzn","phone & cc-all-apps-any","cc-all-apps-any","illustrator-any"],"manifestOverrideName":"","manifestType":"personalization","executionOrder":"1-0","manifestPath":"/products/illustrator.json","selectedVariantName":"default","name":"PZN | US | Illustrator","manifest":"https://main--cc--adobecom.aem.live/products/illustrator.json"},{"variantNames":["all"],"manifestOverrideName":"","manifestType":"promo","executionOrder":"1-1","manifestPath":"/cc-shared/fragments/promos/2024/americas/ste-back-to-school-q3/ste-back-to-school-q3.json","selectedVariantName":"default","selectedVariant":"default","manifest":"https://main--cc--adobecom.aem.page/cc-shared/fragments/promos/2024/americas/ste-back-to-school-q3/ste-back-to-school-q3.json","disabled":true,"event":{"name":"ste-bts-americas","start":"2024-08-19T14:00:00.000Z","end":"2024-09-03T14:00:00.000Z"}},{"variantNames":["all"],"manifestOverrideName":"","manifestType":"promo","executionOrder":"1-1","manifestPath":"/cc-shared/fragments/promos/2024/americas/cci-all-apps-q3/cci-all-apps-q3.json","run":true,"selectedVariantName":"all","selectedVariant":{"commands":[{"action":"replace","selector":".marquee","pageFilter":"**/products/illustrator","target":"https://main--cc--adobecom.aem.page/cc-shared/fragments/promos/2024/americas/cci-all-apps-q3/products/illustrator/marquee-gen-ai","selectorType":"css","manifestId":"cci-all-apps-q3.json","targetManifestId":false},{"action":"insertbefore","selector":"main > div","pageFilter":"**/products/illustrator","target":"https://main--cc--adobecom.aem.page/cc-shared/fragments/promos/2024/americas/cci-all-apps-q3/shared/creativecloud/individual/modal#modal-hash:delay=1","selectorType":"css","manifestId":"cci-all-apps-q3.json","targetManifestId":false}],"fragments":[{"selector":"/cc-shared/fragments/merch/products/illustrator/mini-compare/creativecloud/individual/default","val":"/cc-shared/fragments/promos/2024/americas/cci-all-apps-q3/products/illustrator/creativecloud/individual/mini-compare","action":"replace","manifestId":"cci-all-apps-q3.json","targetManifestId":false}]},"manifest":"https://main--cc--adobecom.aem.page/cc-shared/fragments/promos/2024/americas/cci-all-apps-q3/cci-all-apps-q3.json","disabled":false,"event":{"name":"cci-all-apps-q3","start":"2024-07-22T14:00:00.000Z","end":"2024-08-04T14:00:00.000Z"}},{"variantNames":["target-var-marqueelink"],"manifestOverrideName":"","manifestType":"test","executionOrder":"1-2","manifestPath":"/cc-shared/fragments/tests/2024/q2/ace0875/ace0875.json","run":true,"selectedVariantName":"target-var-marqueelink","selectedVariant":{"commands":[{"action":"replace","selector":".marquee","pageFilter":"","target":"https://www.adobe.com/cc-shared/fragments/tests/2024/q2/ace0875/ace0875","selectorType":"css","manifestId":"ace0875.json","targetManifestId":"ace0875"}],"fragments":[{"selector":"/cc-shared/fragments/tests/2024/q2/ace0758/illustrator/marquee-default","val":"/cc-shared/fragments/tests/2024/q2/ace0875/ace0875","action":"replace","manifestId":"ace0875.json","targetManifestId":"ace0875"}]},"manifest":"https://www.adobe.com/cc-shared/fragments/tests/2024/q2/ace0875/ace0875.json"}],"blocks":{},"fragments":{"/cc-shared/fragments/merch/products/illustrator/mini-compare/creativecloud/individual/default":{"action":"replace","fragment":"/cc-shared/fragments/promos/2024/americas/cci-all-apps-q3/products/illustrator/creativecloud/individual/mini-compare","selector":"/cc-shared/fragments/merch/products/illustrator/mini-compare/creativecloud/individual/default","manifestPath":"/cc-shared/fragments/promos/2024/americas/cci-all-apps-q3/cci-all-apps-q3.json","manifestId":"cci-all-apps-q3.json","targetManifestId":false},"/cc-shared/fragments/tests/2024/q2/ace0758/illustrator/marquee-default":{"action":"replace","fragment":"/cc-shared/fragments/tests/2024/q2/ace0875/ace0875","selector":"/cc-shared/fragments/tests/2024/q2/ace0758/illustrator/marquee-default","manifestPath":"/cc-shared/fragments/tests/2024/q2/ace0875/ace0875.json","manifestId":"ace0875.json","targetManifestId":"ace0875"}},"commands":[{"action":"replace","selector":".marquee","pageFilter":"**/products/illustrator","target":"https://main--cc--adobecom.aem.page/cc-shared/fragments/promos/2024/americas/cci-all-apps-q3/products/illustrator/marquee-gen-ai","selectorType":"css","manifestId":"cci-all-apps-q3.json","targetManifestId":false},{"action":"insertbefore","selector":"main > div","pageFilter":"**/products/illustrator","target":"https://main--cc--adobecom.aem.page/cc-shared/fragments/promos/2024/americas/cci-all-apps-q3/shared/creativecloud/individual/modal#modal-hash:delay=1","selectorType":"css","manifestId":"cci-all-apps-q3.json","targetManifestId":false},{"action":"replace","selector":".marquee","pageFilter":"","target":"https://www.adobe.com/cc-shared/fragments/tests/2024/q2/ace0875/ace0875","selectorType":"css","manifestId":"ace0875.json","targetManifestId":"ace0875"}],"martech":"|nopzn|illustrator"}
`);
