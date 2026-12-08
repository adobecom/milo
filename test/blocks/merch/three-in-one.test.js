import { readFile } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { setConfig, createTag } from '../../../libs/utils/utils.js';
import { mockFetch, unmockFetch } from './mocks/fetch.js';
import { mockIms, unmockIms } from './mocks/ims.js';
import { stubVisibility } from '../../helpers/visibility.js';

document.body.innerHTML = await readFile({ path: './mocks/threeInOne.html' });

const {
  MSG_SUBTYPE,
  reloadIframe,
  showErrorMsg,
  handle3in1IFrameEvents,
  handleTimeoutError,
  createContent,
  getIframeUrl,
  default: openThreeInOneModal,
} = await import('../../../libs/blocks/merch/three-in-one.js');

const { default: initMerch } = await import('../../../libs/blocks/merch/merch.js');

setConfig({ codeRoot: '/libs', locale: { contentRoot: '/test/blocks/merch/mocks' } });

describe('Three-in-One Modal', () => {
  describe('error handling', () => {
    const originalModal = document.querySelector('.three-in-one');
    let modal;
    let clock;

    beforeEach(() => {
      clock = sinon.useFakeTimers();
      modal = originalModal.cloneNode(true);
      document.body.replaceChild(modal, originalModal);
    });

    afterEach(() => {
      sinon.restore();
      clock.restore();
      document.body.replaceChild(originalModal, modal);
    });

    it('reloads the iframe', () => {
      const iframe = document.querySelector('iframe');
      const theme = document.querySelector('sp-theme');
      const msgWrapper = document.querySelector('.error-wrapper');
      const handleTimeoutErrorSpy = sinon.spy();
      expect(modal).to.exist;

      reloadIframe({ iframe, theme, msgWrapper, handleTimeoutError: handleTimeoutErrorSpy });

      expect(document.querySelector('.error-wrapper')).to.not.exist;
      expect(iframe.getAttribute('data-wasreloaded')).to.equal('true');
      expect(iframe.style.display).to.equal('block');
      expect(iframe.classList.contains('loading')).to.be.true;
      expect(theme.style.display).to.equal('block');
      clock.tick(15000);
      expect(handleTimeoutErrorSpy.calledOnce).to.be.true;
    });

    it('does not fire the reload timeout while the page is hidden (MWPW-207104)', () => {
      const iframe = document.querySelector('iframe');
      const theme = document.querySelector('sp-theme');
      const msgWrapper = document.querySelector('.error-wrapper');
      const handleTimeoutErrorSpy = sinon.spy();
      const visibility = stubVisibility();
      try {
        reloadIframe({ iframe, theme, msgWrapper, handleTimeoutError: handleTimeoutErrorSpy });

        // Frozen webview: the checkout error UI must not appear on resume.
        visibility.hide();
        clock.tick(60000);
        expect(handleTimeoutErrorSpy.called).to.be.false;

        visibility.show();
        clock.tick(14999);
        expect(handleTimeoutErrorSpy.called).to.be.false;
        clock.tick(1);
        expect(handleTimeoutErrorSpy.calledOnce).to.be.true;
      } finally {
        visibility.restore();
      }
    });

    it('should create error message with retry button', async () => {
      const iframe = document.querySelector('iframe');
      const theme = document.querySelector('sp-theme');
      const miloIframe = document.querySelector('.milo-iframe');
      const handleTimeoutErrorSpy = sinon.spy();
      await showErrorMsg({
        iframe,
        miloIframe,
        showBtn: true,
        theme,
        handleTimeoutError: handleTimeoutErrorSpy,
      });
      expect(theme.style.display).to.equal('none');
      expect(iframe.style.display).to.equal('none');
      const errorWrapper = miloIframe.querySelector('.error-wrapper');
      expect(errorWrapper).to.exist;
      expect(errorWrapper.querySelector('.icon-and-text')).to.exist;
      expect(errorWrapper.querySelector('.error-msg')).to.exist;
      const tryAgainBtn = errorWrapper.querySelector('.try-again-btn');
      expect(tryAgainBtn).to.exist;
    });

    it('should show error message on timeout', () => {
      const miloIframe = document.querySelector('.milo-iframe');
      const iframe = document.querySelector('iframe');
      const theme = document.querySelector('sp-theme');
      handleTimeoutError();
      expect(theme.style.display).to.equal('none');
      expect(iframe.style.display).to.equal('none');
      const errorWrapper = miloIframe.querySelector('.error-wrapper');
      expect(errorWrapper).to.exist;
      expect(errorWrapper.querySelector('.icon-and-text')).to.exist;
      expect(errorWrapper.querySelector('.error-msg')).to.exist;
      const tryAgainBtn = errorWrapper.querySelector('.try-again-btn');
      expect(tryAgainBtn).to.exist;
    });
  });

  describe('handle3in1IFrameEvents', () => {
    afterEach(() => {
      sinon.restore();
    });

    it('should handle AppInitiated message', () => {
      const message = {
        app: 'ucv3',
        subType: MSG_SUBTYPE.AppInitiated,
      };
      handle3in1IFrameEvents({ data: JSON.stringify(message), origin: 'https://commerce.adobe.com' });
      const iframe = document.querySelector('iframe');
      const theme = document.querySelector('sp-theme');
      const closeBtn = document.querySelector('.dialog-close');
      expect(theme).to.not.exist;
      expect(iframe.getAttribute('data-pageloaded')).to.equal('true');
      expect(iframe.classList.contains('loading')).to.be.false;
      expect(closeBtn.getAttribute('aria-hidden')).to.equal('true');
      expect(closeBtn.style.opacity).to.equal('0');
    });

    it('should handle AppLoaded message', () => {
      const message = {
        app: 'ucv3',
        subType: MSG_SUBTYPE.AppLoaded,
      };
      handle3in1IFrameEvents({ data: JSON.stringify(message), origin: 'https://commerce.adobe.com' });
      const iframe = document.querySelector('iframe');
      const theme = document.querySelector('sp-theme');
      const closeBtn = document.querySelector('.dialog-close');
      expect(theme).to.not.exist;
      expect(iframe.getAttribute('data-pageloaded')).to.equal('true');
      expect(iframe.classList.contains('loading')).to.be.false;
      expect(closeBtn.getAttribute('aria-hidden')).to.equal('true');
      expect(closeBtn.style.opacity).to.equal('0');
    });

    it('should handle Close message', () => {
      const closeEvent = sinon.spy();
      const modal = document.querySelector('.three-in-one');
      modal.addEventListener('closeModal', closeEvent);
      const message = {
        app: 'ucv3',
        subType: MSG_SUBTYPE.Close,
      };
      handle3in1IFrameEvents({ data: JSON.stringify(message), origin: 'https://commerce.adobe.com' });
      expect(closeEvent.calledOnce).to.be.true;
    });

    it('should handle EXTERNAL message and open window with external URL', () => {
      const windowOpenSpy = sinon.spy(window, 'open');
      const message = {
        app: 'ucv3',
        subType: MSG_SUBTYPE.EXTERNAL,
        data: {
          externalUrl: 'https://commerce.adobe.com/',
          target: '_blank',
        },
      };
      handle3in1IFrameEvents({ data: JSON.stringify(message), origin: 'https://commerce.adobe.com' });
      expect(windowOpenSpy.calledWith('https://commerce.adobe.com/', '_blank')).to.be.true;
    });

    it('should handle SWITCH message and open window with external URL', () => {
      const windowOpenSpy = sinon.spy(window, 'open');
      const message = {
        app: 'ucv3',
        subType: MSG_SUBTYPE.SWITCH,
        data: {
          externalUrl: 'https://commerce.adobe.com/',
          target: '_blank',
        },
      };
      handle3in1IFrameEvents({ data: JSON.stringify(message), origin: 'https://commerce.adobe.com' });
      expect(windowOpenSpy.calledWith('https://commerce.adobe.com/', '_blank')).to.be.true;
    });

    it('should handle RETURN_BACK message and open window with external URL', () => {
      const windowOpenSpy = sinon.spy(window, 'open');
      const message = {
        app: 'ucv3',
        subType: MSG_SUBTYPE.RETURN_BACK,
        data: {
          externalUrl: 'https://commerce.adobe.com/',
          target: '_blank',
        },
      };
      handle3in1IFrameEvents({ data: JSON.stringify(message), origin: 'https://commerce.adobe.com' });
      expect(windowOpenSpy.calledWith('https://commerce.adobe.com/', '_blank')).to.be.true;
    });

    it('should handle Close message with action URL', () => {
      const windowOpenSpy = sinon.spy(window, 'open');
      const message = {
        app: 'ucv3',
        subType: MSG_SUBTYPE.Close,
        data: {
          actionRequired: true,
          actionUrl: 'https://subdomain.adobe.com/action',
        },
      };
      handle3in1IFrameEvents({ data: JSON.stringify(message), origin: 'https://commerce.adobe.com' });
      expect(windowOpenSpy.calledWith('https://subdomain.adobe.com/action')).to.be.true;
    });

    it('should dispatch merch-modal:addon-and-quantity-update event on Close message with cart items', () => {
      const modal = document.querySelector('.three-in-one');
      modal.id = 'test-modal-id';
      const link = createTag('a', { 'data-modal-id': 'test-modal-id' });
      const merchCard = createTag('merch-card');
      merchCard.appendChild(link);
      document.body.appendChild(merchCard);

      const eventSpy = sinon.spy();
      merchCard.addEventListener('merch-modal:addon-and-quantity-update', eventSpy);

      const message = {
        app: 'ucv3',
        subType: MSG_SUBTYPE.Close,
        data: { state: { cart: { items: ['item1', 'item2'] } } },
      };
      handle3in1IFrameEvents({ data: JSON.stringify(message), origin: 'https://commerce.adobe.com' });

      expect(eventSpy.calledOnce).to.be.true;
      expect(eventSpy.firstCall.args[0].detail).to.deep.equal({
        id: 'test-modal-id',
        items: ['item1', 'item2'],
      });
    });

    it('should fail silently if invalid data is passed', () => {
      const mockLana = { log: sinon.spy() };
      window.lana = mockLana;
      handle3in1IFrameEvents({ data: {}, origin: 'https://commerce.adobe.com' });
      expect(window.lana.log.calledOnce).to.be.false;
      delete window.lana;
    });

    it('should log to window.lana when available', () => {
      const mockLana = { log: sinon.spy() };
      window.lana = mockLana;
      const message = {
        app: 'ucv3',
        subType: MSG_SUBTYPE.AppInitiated,
      };
      handle3in1IFrameEvents({ data: JSON.stringify(message), origin: 'https://commerce.adobe.com' });
      expect(mockLana.log.calledWith('3-in-1 modal: AppInitiated')).to.be.true;
      delete window.lana;
    });

    it('should handle unknown message subTypes gracefully (default case)', () => {
      const message = {
        app: 'ucv3',
        subType: 'UNKNOWN_SUBTYPE',
      };
      expect(() => handle3in1IFrameEvents({ data: JSON.stringify(message) })).to.not.throw();
    });
  });

  describe('createContent', () => {
    it('should create iframe content with correct URL', async () => {
      const testUrl = 'https://test.com/';
      const content = createContent(testUrl);
      expect(content.classList.contains('milo-iframe')).to.be.true;
      expect(content.querySelector('sp-theme')).to.exist;
      expect(content.querySelector('sp-progress-circle')).to.exist;
      expect(content.querySelector('iframe')).to.exist;
      expect(content.querySelector('iframe').src).to.equal(testUrl);
      expect(content.querySelector('iframe').classList.contains('loading')).to.be.true;
    });

    it('should detect Mobile Safari and omit loading="lazy" attribute', () => {
      const originalUserAgent = navigator.userAgent;
      Object.defineProperty(navigator, 'userAgent', {
        writable: true,
        value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
      });
      const testUrl = 'https://test.com/';
      const content = createContent(testUrl);
      const iframe = content.querySelector('iframe');
      expect(iframe.hasAttribute('loading')).to.be.false;
      Object.defineProperty(navigator, 'userAgent', {
        writable: true,
        value: originalUserAgent,
      });
    });

    it('should add loading="lazy" attribute for non-Mobile Safari browsers', () => {
      const originalUserAgent = navigator.userAgent;
      Object.defineProperty(navigator, 'userAgent', {
        writable: true,
        value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      });
      const testUrl = 'https://test.com/';
      const content = createContent(testUrl);
      const iframe = content.querySelector('iframe');
      expect(iframe.getAttribute('loading')).to.equal('lazy');
      Object.defineProperty(navigator, 'userAgent', {
        writable: true,
        value: originalUserAgent,
      });
    });

    it('should handle iPad user agent (Mobile Safari)', () => {
      const originalUserAgent = navigator.userAgent;
      Object.defineProperty(navigator, 'userAgent', {
        writable: true,
        value: 'Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
      });
      const testUrl = 'https://test.com/';
      const content = createContent(testUrl);
      const iframe = content.querySelector('iframe');
      expect(iframe.hasAttribute('loading')).to.be.false;
      Object.defineProperty(navigator, 'userAgent', {
        writable: true,
        value: originalUserAgent,
      });
    });

    it('should handle Chrome on iOS (not Mobile Safari)', () => {
      const originalUserAgent = navigator.userAgent;
      Object.defineProperty(navigator, 'userAgent', {
        writable: true,
        value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.0.0 Mobile/15E148 Safari/604.1',
      });
      const testUrl = 'https://test.com/';
      const content = createContent(testUrl);
      const iframe = content.querySelector('iframe');
      expect(iframe.getAttribute('loading')).to.equal('lazy');
      Object.defineProperty(navigator, 'userAgent', {
        writable: true,
        value: originalUserAgent,
      });
    });
  });

  describe('openThreeInOneModal', () => {
    it('should open modal with correct content', async () => {
      const link = document.querySelector('a');
      const modal = await openThreeInOneModal(link);
      expect(modal).to.exist;
      expect(modal.querySelector('iframe')).to.exist;
      expect(modal.classList.contains('three-in-one')).to.be.true;
      expect(modal.id).to.equal('mini-plans-web-cta-illustrator-card');
      expect(modal.querySelector('iframe').src).to.equal('https://commerce-stg.adobe.com/store/segmentation?ms=COM&ot=TRIAL&pa=ilst_direct_individual&cli=mini_plans&ctx=if&co=US&lang=en&rtc=t&lo=sl&af=uc_new_user_iframe%2Cuc_new_system_close');
    });

    it('clears the retry timeout when the modal closes', async () => {
      const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const modal = await openThreeInOneModal(document.querySelector('a'));
        const iframe = modal.querySelector('iframe');
        const theme = modal.querySelector('sp-theme');
        const msgWrapper = createTag('div', { class: 'error-wrapper' });
        const handleTimeoutErrorSpy = sinon.spy();

        reloadIframe({ iframe, theme, msgWrapper, handleTimeoutError: handleTimeoutErrorSpy });
        await modal.closeCallback(modal);
        clock.tick(15000);
        expect(handleTimeoutErrorSpy.called).to.be.false;
        modal.remove();
      } finally {
        clock.restore();
      }
    });

    it('clears the load timeout once the checkout app has initiated', async () => {
      const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const modal = await openThreeInOneModal(document.querySelector('a'));
        const iframe = modal.querySelector('iframe');
        const theme = modal.querySelector('sp-theme');
        const msgWrapper = createTag('div', { class: 'error-wrapper' });
        const handleTimeoutErrorSpy = sinon.spy();

        reloadIframe({ iframe, theme, msgWrapper, handleTimeoutError: handleTimeoutErrorSpy });
        // Earlier tests leave other .three-in-one modals behind; the handler targets the first one.
        document.body.prepend(modal);
        handle3in1IFrameEvents({
          origin: 'https://commerce.adobe.com',
          data: JSON.stringify({ app: 'ucv3', subType: MSG_SUBTYPE.AppInitiated }),
        });
        clock.tick(15000);
        expect(handleTimeoutErrorSpy.called).to.be.false;
        modal.remove();
      } finally {
        clock.restore();
      }
    });

    it('clears the load timeout once the checkout app has loaded', async () => {
      const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const modal = await openThreeInOneModal(document.querySelector('a'));
        const iframe = modal.querySelector('iframe');
        const theme = modal.querySelector('sp-theme');
        const msgWrapper = createTag('div', { class: 'error-wrapper' });
        const handleTimeoutErrorSpy = sinon.spy();

        reloadIframe({ iframe, theme, msgWrapper, handleTimeoutError: handleTimeoutErrorSpy });
        // Earlier tests leave other .three-in-one modals behind; the handler targets the first one.
        document.body.prepend(modal);
        handle3in1IFrameEvents({
          origin: 'https://commerce.adobe.com',
          data: JSON.stringify({ app: 'ucv3', subType: MSG_SUBTYPE.AppLoaded }),
        });
        clock.tick(15000);
        expect(handleTimeoutErrorSpy.called).to.be.false;
        modal.remove();
      } finally {
        clock.restore();
      }
    });

    it('should return undefined for invalid input', async () => {
      const result = await openThreeInOneModal();
      expect(result).to.be.undefined;
    });

    it('cleans up its foreground timeout when modal creation throws', async () => {
      const link = createTag('a', {
        href: 'https://commerce-stg.adobe.com/store/segmentation?ctx=if',
        'data-modal': 'twp',
        'data-modal-id': 'failed-three-in-one',
      });
      const error = new Error('Modal title unavailable');
      const getAttribute = link.getAttribute.bind(link);
      sinon.stub(link, 'getAttribute').callsFake((name) => {
        if (name === 'aria-label') throw error;
        return getAttribute(name);
      });
      const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const initialTimers = clock.countTimers();
        const rejection = await openThreeInOneModal(link).catch((caught) => caught);

        expect(rejection).to.equal(error);
        expect(clock.countTimers()).to.equal(initialTimers);
      } finally {
        sinon.restore();
        clock.restore();
      }
    });
  });

  describe('getIframeUrl', () => {
    const checkoutUrl = 'https://commerce-stg.adobe.com/store/segmentation?cli=mini_plans&ctx=if';

    it('uses the link href', () => {
      const link = createTag('a', { href: checkoutUrl });
      link.checkoutUrl = 'https://commerce-stg.adobe.com/store/other';
      expect(getIframeUrl(link)).to.equal(checkoutUrl);
    });

    it('uses the checkout URL when the href is a hash', () => {
      const link = createTag('a', { href: '#' });
      link.checkoutUrl = checkoutUrl;
      expect(getIframeUrl(link)).to.equal(checkoutUrl);
    });

    it('never returns a hash URL', () => {
      const link = createTag('a', { href: '#' });
      expect(getIframeUrl(link)).to.be.undefined;
      link.checkoutUrl = '#';
      expect(getIframeUrl(link)).to.be.undefined;
      expect(getIframeUrl(createTag('a'))).to.be.undefined;
      expect(getIframeUrl()).to.be.undefined;
    });
  });

  describe('handle3in1Params', () => {
    before(async () => {
      await mockFetch();
      await mockIms('CH');
    });

    after(() => {
      unmockFetch();
      unmockIms();
    });

    it('should override market segment param', async () => {
      const link = document.querySelector('#ms-override');
      await initMerch(link);
      const checkoutLink = document.querySelector('[data-wcs-osi="1ZyMOJpSngx9IU5AjEDyp7oRBz843zNlbbtPKbIb1gM"]');
      await checkoutLink.render();
      expect(checkoutLink).to.exist;
      expect(checkoutLink.href).to.include('ms=myoverride');
    });

    it('should override customer segment param', async () => {
      const link = document.querySelector('#cs-override');
      await initMerch(link);
      const checkoutLink = document.querySelector('[data-wcs-osi="VbDsK1jsr3uGWMCxyps3lJH_voQxJHKsRR5tz9lZoDo"]');
      await checkoutLink.render();
      expect(checkoutLink).to.exist;
      expect(checkoutLink.href).to.include('cs=myoverride');
    });

    it('should unhide tabs on the CRM modal', async () => {
      const link = document.querySelector('#unhide-tabs-crm');
      await initMerch(link);
      const checkoutLink = document.querySelector('[data-wcs-osi="cNKNAZtQxpD-jCOXiERTprpDatlhaoWsbZo1Onvrh_M"]');
      await checkoutLink.render();
      expect(checkoutLink).to.exist;
      expect(checkoutLink.href).to.include('rf=uc_segmentation_hide_tabs_cr');
    });
  });
});
