/* eslint-disable no-use-before-define */
import { expect } from '@esm-bundle/chai';
import { readFile } from '@web/test-runner-commands';
import sinon from 'sinon';
import { getConfig, loadDeferred } from '../../libs/utils/utils.js';

document.head.innerHTML = `
  <meta name="pageperf" content="on">
  <meta name="pageperf-rate" content="100">
  <meta name="pageperf-delay" content="0">
`;

document.body.innerHTML = await readFile({ path: './mocks/body.html' });

describe('Log Web Vitals Utils', () => {
  let intervalId;
  before(() => {
    window.adobePrivacy = { activeCookieGroups: () => ['C0002'] };
    intervalId = setInterval(() => {
      window.dispatchEvent(new Event('adobePrivacy:PrivacyCustom'));
    }, 100);
  });

  afterEach(() => {
    sinon.restore();
  });

  after(() => {
    delete window.adobePrivacy;
    clearInterval(intervalId);
  });

  it('Logs data to lana', (done) => {
    window.lana = {
      log: (logStr, logOpts) => {
        const vitals = logStr.split(',').reduce((acc, pair) => {
          const [key, value] = pair.split('=');
          acc[key] = value;
          return acc;
        }, {});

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
        expect(vitals.os).to.be.oneOf(['mac', 'iOS', 'win', 'android', 'linux', '']);
        expect(vitals.tablet).to.be.oneOf(['yes', 'no']);
        expect(vitals.url).to.equal('localhost:2000/');
        expect(parseInt(vitals.windowHeight, 10)).to.be.greaterThan(200);
        expect(parseInt(vitals.windowWidth, 10)).to.be.greaterThan(200);

        expect(logOpts.clientId).to.equal('pageperf');
        expect(logOpts.sampleRate).to.equal(100);

        done();
      },
    };
    loadDeferred(document, undefined, getConfig());
  }).timeout(5000);

  it('falls back to default sampleRate (50) and delay (1000) when metadata is omitted', async () => {
    document.head.innerHTML = '<meta name="pageperf" content="on">';
    const lanaLog = sinon.spy();
    window.lana = { log: lanaLog };

    const setTimeoutSpy = sinon.spy(window, 'setTimeout');
    const randomStub = sinon.stub(Math, 'random').returns(0.6);
    await loadDeferred(document, undefined, getConfig());
    await new Promise((resolve) => { setTimeout(resolve, 50); });
    expect(setTimeoutSpy.getCalls().some((call) => call.args[1] === 1000)).to.be.false;
    expect(lanaLog.called).to.be.false;

    randomStub.returns(0.1);
    await loadDeferred(document, undefined, getConfig());
    const delayCall = await new Promise((resolve) => {
      const check = () => {
        const match = setTimeoutSpy.getCalls().find((call) => call.args[1] === 1000);
        if (match) {
          resolve(match);
        } else {
          setTimeout(check, 20);
        }
      };
      check();
    });
    expect(lanaLog.called).to.be.false;
    clearTimeout(delayCall.returnValue);
    delayCall.args[0]();
    expect(lanaLog.calledOnce).to.be.true;
  }).timeout(5000);

  it('allows pageperf-rate query param to override pageperf-rate metadata', async () => {
    const originalUrl = window.location.href;
    document.head.innerHTML = `
      <meta name="pageperf" content="on">
      <meta name="pageperf-rate" content="0">
      <meta name="pageperf-delay" content="0">
    `;
    const lanaLog = sinon.spy();
    window.lana = { log: lanaLog };
    sinon.stub(Math, 'random').returns(0.95);
    window.history.replaceState({}, '', '?pageperf-rate=100');

    try {
      await loadDeferred(document, undefined, getConfig());
      await new Promise((resolve) => {
        const check = () => {
          if (lanaLog.called) {
            resolve();
          } else {
            setTimeout(check, 20);
          }
        };
        check();
      });
      expect(lanaLog.calledOnce).to.be.true;
    } finally {
      window.history.replaceState({}, '', originalUrl);
    }
  }).timeout(5000);
});

// Sample log string:
// eslint-disable-next-line max-len
// chromeVer=127.0.6533.17,cls=0.1842,country=,downlink=10,lcp=82,loggedIn=false,manifest3path=/cc-shared/fragments/promos/2024/americas/cci-all-apps-q3/cci-all-apps-q3.json,manifest3selected=all,manifest4path=/cc-shared/fragments/tests/2024/q2/ace0875/ace0875.json,manifest4selected=target-var-marqueelink,os=mac,url=localhost:2000/,windowHeight=600,windowWidth=800');
