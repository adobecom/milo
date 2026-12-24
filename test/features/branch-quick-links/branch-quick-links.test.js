import { readFile } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import processQuickLink from '../../../libs/features/branch-quick-links/branch-quick-links.js';

window.lana = { log: sinon.stub() };

describe('branch quick links', () => {
  beforeEach(async () => {
    window.adobePrivacy = {
      hasUserProvidedConsent: () => true,
      activeCookieGroups: () => ['C0002', 'C0004'],
    };
    document.head.innerHTML = await readFile({ path: '../../../test/utils/mocks/head.html' });
    document.body.innerHTML = await readFile({ path: '../../../test/utils/mocks/body.html' });
  });

  afterEach(() => {
    sinon.restore();
  });

  it('should add a class to the quick link', async () => {
    window.alloy = () => Promise.resolve({ identity: { ECID: '123' } });
    const quickLink = document.querySelector('a[href*="app.link"]');
    processQuickLink(quickLink);
    quickLink.href = '#';
    await quickLink.click();
    window.dispatchEvent(new CustomEvent('adobePrivacy:PrivacyConsent'));
    window.dispatchEvent(new CustomEvent('adobePrivacy:PrivacyCustom'));
    window.dispatchEvent(new CustomEvent('adobePrivacy:PrivacyReject'));
    expect(quickLink.classList.contains('quick-link')).to.be.true;
  });

  it('should throw an error while fetching ecid', async () => {
    window.alloy = () => Promise.reject(new Error('Error fetching ECID'));
    const quickLink = document.querySelector('a[href*="app.link"]');
    processQuickLink(quickLink);
    quickLink.href = '#';
    await quickLink.click();
  });

  describe('case: alloy is undefined', async () => {
    it('should not add ecid if alloy is undefined', async () => {
      window.alloy = undefined;
      const quickLink = document.querySelector('a');
      processQuickLink(quickLink);
      await quickLink.click();
      expect(quickLink.href.includes('ecid')).to.be.false;
    });
  });

  describe('privacy loading', () => {
    let clock;
    let open;
    let quickLink;
    let originalIdentity;
    let originalFailure;

    beforeEach(() => {
      originalIdentity = window.alloy_getIdentity;
      originalFailure = window.miloPrivacyFailed;
      delete window.adobePrivacy;
      delete window.miloPrivacyFailed;
      window.alloy_getIdentity = new Promise(() => {});
      clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      open = sinon.stub(window, 'open');
      quickLink = document.querySelector('a[href*="app.link"]');
      processQuickLink(quickLink);
    });

    afterEach(() => {
      clock.restore();
      window.alloy_getIdentity = originalIdentity;
      window.miloPrivacyFailed = originalFailure;
    });

    const click = (link) => link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));

    it('navigates within 100ms when privacy has already failed, without waiting for identity', async () => {
      window.miloPrivacyFailed = true;
      click(quickLink);
      await clock.tickAsync(100);
      expect(open.calledOnceWithExactly(quickLink.href, '_blank', 'noopener')).to.be.true;
      expect(new URL(open.firstCall.args[0]).searchParams.has('ecid')).to.be.false;
    });

    it('navigates within 100ms of privacy failing during the consent wait', async () => {
      click(quickLink);
      await clock.tickAsync(1000);
      expect(open.called).to.be.false;
      window.dispatchEvent(new CustomEvent('milo:privacy:failed'));
      await clock.tickAsync(100);
      expect(open.calledOnceWithExactly(quickLink.href, '_blank', 'noopener')).to.be.true;
      expect(new URL(open.firstCall.args[0]).searchParams.has('ecid')).to.be.false;
      window.dispatchEvent(new CustomEvent('adobePrivacy:PrivacyConsent'));
      await clock.tickAsync(30000);
      expect(open.calledOnce).to.be.true;
    });

    it('preserves ECID when privacy and identity load slowly', async () => {
      let resolveIdentity;
      window.alloy_getIdentity = new Promise((resolve) => { resolveIdentity = resolve; });
      click(quickLink);
      await clock.tickAsync(5000);
      expect(open.called).to.be.false;
      window.dispatchEvent(new CustomEvent('adobePrivacy:PrivacyConsent'));
      await clock.tickAsync(100);
      expect(open.called).to.be.false;
      resolveIdentity({ identity: { ECID: '123' } });
      await clock.tickAsync(0);
      expect(open.calledOnce).to.be.true;
      expect(new URL(open.firstCall.args[0]).searchParams.get('ecid')).to.equal('123');
    });

    it('still uses available privacy consent after an earlier failure', async () => {
      window.miloPrivacyFailed = true;
      window.adobePrivacy = { activeCookieGroups: () => ['C0002', 'C0004'] };
      window.alloy_getIdentity = Promise.resolve({ identity: { ECID: '123' } });
      click(quickLink);
      await clock.tickAsync(0);
      expect(new URL(open.firstCall.args[0]).searchParams.get('ecid')).to.equal('123');
    });

    it('keeps the 30-second fallback when privacy has not failed', async () => {
      click(quickLink);
      await clock.tickAsync(29999);
      expect(open.called).to.be.false;
      await clock.tickAsync(1);
      expect(open.calledOnce).to.be.true;
      expect(new URL(open.firstCall.args[0]).searchParams.has('ecid')).to.be.false;
    });

    it('preserves rejection without waiting for identity', async () => {
      click(quickLink);
      window.dispatchEvent(new CustomEvent('adobePrivacy:PrivacyReject'));
      await clock.tickAsync(0);
      expect(open.calledOnce).to.be.true;
      expect(new URL(open.firstCall.args[0]).searchParams.has('ecid')).to.be.false;
    });

    it('uses custom consent groups when privacy becomes available', async () => {
      window.alloy_getIdentity = Promise.resolve({ identity: { ECID: '123' } });
      click(quickLink);
      window.adobePrivacy = { activeCookieGroups: () => ['C0002', 'C0004'] };
      window.dispatchEvent(new CustomEvent('adobePrivacy:PrivacyCustom'));
      await clock.tickAsync(0);
      expect(new URL(open.firstCall.args[0]).searchParams.get('ecid')).to.equal('123');
    });
  });
});
