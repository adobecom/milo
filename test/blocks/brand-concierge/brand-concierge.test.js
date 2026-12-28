import { readFile } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { waitFor, waitForElement } from '../../helpers/waitfor.js';
import { getConfig, setConfig } from '../../../libs/utils/utils.js';

setConfig({ codeRoot: '/libs', brandConciergeAA: 'testAA' });

const { default: init } = await import('../../../libs/blocks/brand-concierge/brand-concierge.js');
const { updateReplicatedValue, getChatSessionId } = await import('../../../libs/blocks/brand-concierge/bc-utils.js');
const {
  getUpdatedChatUIConfig,
  createSusiComponentForModal,
  openSideModal,
  sideOverlayTop,
} = await import('../../../libs/blocks/brand-concierge/bc-bootstrap.js');
const { closeModal } = await import('../../../libs/blocks/modal/modal.js');
const { bcAnalytics } = await import('../../../libs/blocks/brand-concierge/bc-analytics.js');

describe('Brand Concierge', () => {
  afterEach(() => {
    // The side overlay is a singleton with persistent state (localStorage +
    // body class + a single #brand-concierge-modal element). Without cleanup
    // it leaks across tests, so a second modal-open test collides with the
    // overlay left open by the first. Reset it between tests.
    document.getElementById('brand-concierge-modal')?.remove();
    document.querySelector('.modal-curtain')?.remove();
    document.body.classList.remove('bc-side-open');
    localStorage.removeItem('bc-side-overlay');
    sinon.restore();
  });

  it('decorates default variant with header, cards, input and legal, and sets background', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.brand-concierge');
    await init(block);

    // background variable set
    expect(block.style.getPropertyValue('--brand-concierge-bg').trim()).to.equal('#fff');

    // header
    const header = block.querySelector('.bc-header');
    expect(header).to.exist;
    expect(header.querySelector('.bc-header-title').textContent.trim()).to.equal('AI Assistant');
    expect(header.querySelector('.bc-header-subtitle').textContent.trim()).to.equal('How can we help?');

    // cards
    const cards = block.querySelector('.bc-prompt-cards');
    expect(cards).to.exist;
    const buttons = cards.querySelectorAll('.prompt-card-button');
    expect(buttons.length).to.equal(2);
    // second card has picture and class assigned to picture
    const secondPicture = buttons[1].querySelector('picture');
    expect(secondPicture).to.exist;
    expect(secondPicture.classList.contains('prompt-card-image')).to.be.true;

    // input field
    const inputField = block.querySelector('.bc-input-field');
    expect(inputField).to.exist;
    const input = inputField.querySelector('.bc-input-field textarea');
    expect(input).to.exist;
    expect(input.getAttribute('placeholder')).to.equal("Tell us what you'd like to do or create");

    // legal
    const legal = block.querySelector('.bc-legal');
    expect(legal).to.exist;
    expect(legal.textContent).to.contain('Terms');
  });

  it('renders input before cards when input-first is set', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/input-first.html' });
    const block = document.querySelector('.brand-concierge.input-first');
    await init(block);

    const children = [...block.children];
    expect(children[0].classList.contains('bc-header')).to.be.true;
    expect(children[1].classList.contains('bc-input-field')).to.be.true;
    expect(children[2].classList.contains('bc-prompt-cards')).to.be.true;
    expect(children[3].classList.contains('bc-legal')).to.be.true;
  });

  it('enables send button on input and opens modal on Enter', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.brand-concierge');

    await init(block);

    const input = block.querySelector('.bc-input-field textarea');
    const button = block.querySelector('button.input-field-button');
    expect(button.disabled).to.equal(true);

    input.value = 'Hello world';
    input.dispatchEvent(new Event('input'));
    expect(button.disabled).to.equal(false);

    // trigger submit via Enter
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    const modal = await waitForElement('#brand-concierge-modal');
    expect(modal).to.exist;
    expect(modal.querySelector('#brand-concierge-mount')).to.exist;
    expect(modal.querySelector('#brand-concierge-mount').dataset.initialMessage).to.equal('Hello world');

    // analytics labels on modal controls
    const close = modal.querySelector('.dialog-close');
    const curtain = document.querySelector('.modal-curtain');
    expect(close.getAttribute('daa-ll')).to.equal('Filters|testAA|bc#modal-close');
    expect(curtain.getAttribute('daa-ll')).to.equal('Filters|testAA|bc#modal-close');

    // input cleared after opening
    expect(block.querySelector('.bc-input-field textarea').value).to.equal('');
  });

  it('clicking a prompt card fills input and opens modal with card text', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.brand-concierge');
    await init(block);

    const buttons = block.querySelectorAll('.prompt-card-button');
    buttons[1].click();

    const modal = await waitForElement('#brand-concierge-modal');
    const mount = modal.querySelector('#brand-concierge-mount');
    expect(mount).to.exist;
    expect(mount.dataset.initialMessage).to.contain('Prompt two');
  });

  describe('Privacy Consent Handling', () => {
    let block;
    let originalAdobePrivacy;
    let originalLana;

    beforeEach(async () => {
      document.body.innerHTML = await readFile({ path: './mocks/default.html' });
      block = document.querySelector('.brand-concierge');
      originalAdobePrivacy = window.adobePrivacy;
      originalLana = window.lana;
    });

    afterEach(() => {
      window.adobePrivacy = originalAdobePrivacy;
      window.lana = originalLana;
      sinon.restore();
    });

    it('shows the block if privacy hasnt loaded yet', async () => {
      window.adobePrivacy = undefined;
      await init(block);
      expect(block.classList.contains('hide-block')).to.be.false;
    });

    it('hides the block if the user rejects all cookies', async () => {
      window.adobePrivacy = undefined;
      await init(block);
      expect(block.classList.contains('hide-block')).to.be.false;
      window.adobePrivacy = { activeCookieGroups: sinon.stub().returns(['C0001']) };
      window.dispatchEvent(new CustomEvent('adobePrivacy:PrivacyReject'));
      expect(block.classList.contains('hide-block')).to.be.true;
    });

    it('hides the block if the user rejects performance cookies', async () => {
      window.adobePrivacy = undefined;
      await init(block);
      expect(block.classList.contains('hide-block')).to.be.false;
      window.adobePrivacy = { activeCookieGroups: sinon.stub().returns(['C0001', 'C0003']) };
      window.dispatchEvent(new CustomEvent('adobePrivacy:PrivacyReject'));
      expect(block.classList.contains('hide-block')).to.be.true;
    });
  });

  describe('updateReplicatedValue', () => {
    let textareaWrapper;
    let textarea;

    beforeEach(() => {
      textareaWrapper = document.createElement('div');
      textarea = document.createElement('textarea');
    });

    it('sets replicatedValue to textarea placeholder when value is empty', () => {
      textarea.value = '';
      textarea.placeholder = 'Enter your message here';
      updateReplicatedValue(textareaWrapper, textarea);
      expect(textareaWrapper.dataset.replicatedValue).to.equal('Enter your message here');
    });

    it('prioritizes value over placeholder when both exist', () => {
      textarea.value = 'Actual input';
      textarea.placeholder = 'Placeholder text';
      updateReplicatedValue(textareaWrapper, textarea);
      expect(textareaWrapper.dataset.replicatedValue).to.equal('Actual input');
    });
  });

  it('getUpdatedChatUIConfig returns config with authored content', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.brand-concierge');
    await init(block);

    const config = getUpdatedChatUIConfig();
    expect(config).to.exist;
    expect(config.text['welcome.heading']).to.equal('AI Assistant');
    expect(config.text['welcome.subheading']).to.equal('How can we help?');
    expect(config.text['input.placeholder']).to.equal("Tell us what you'd like to do or create");
    expect(config.arrays['welcome.examples']).to.be.an('array');
    expect(config.arrays['welcome.examples'].length).to.equal(2);
    expect(config.arrays['welcome.examples'][0].text).to.equal('Prompt one');
    expect(config.arrays['welcome.examples'][1].text).to.equal('Prompt two');
  });

  it('removes query parameters from background image URL', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/background-image.html' });
    const block = document.querySelector('.brand-concierge');
    await init(block);

    expect(block.classList.contains('has-bg-image')).to.be.true;
    const bgValue = block.style.getPropertyValue('--brand-concierge-bg');
    expect(bgValue).to.contain('url(');
    expect(bgValue).to.contain('https://example.com/image.jpg');
    expect(bgValue).to.not.contain('?width=200');
    expect(bgValue).to.not.contain('&height=300');
  });

  it('decorates floating button with correct structure and opens modal on click', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/floating-button.html' });
    const block = document.querySelector('.brand-concierge.floating-button');
    await init(block);

    const floatingButton = block.querySelector('.bc-floating-button');
    expect(floatingButton).to.exist;
    expect(floatingButton.querySelector('.bc-floating-icon')).to.exist;
    expect(floatingButton.querySelector('.bc-floating-input')).to.exist;
    expect(floatingButton.querySelector('.bc-floating-input').textContent.trim()).to.equal('Tell us what you\'d like to do or create');
    expect(floatingButton.querySelector('.bc-floating-submit')).to.exist;

    floatingButton.click();

    const modal = await waitForElement('#brand-concierge-modal');
    expect(modal).to.exist;
    const mount = modal.querySelector('#brand-concierge-mount');
    expect(mount).to.exist;
    expect(mount.dataset.initialMessage).to.be.undefined;
  });

  it('sets up bootstrap API parameters, onBeforeEventSend callback, and event handlers correctly', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.brand-concierge');

    // Mock window.adobe.concierge.bootstrap to be available immediately
    const bootstrapSpy = sinon.spy();
    window.adobe = { concierge: { bootstrap: bootstrapSpy } };

    await init(block);

    const input = block.querySelector('.bc-input-field textarea');
    input.value = 'Test message';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    const modal = await waitForElement('#brand-concierge-modal');
    expect(modal).to.exist;

    // Wait for bootstrap to be called (waitForCondition checks for API availability)
    await new Promise((resolve) => {
      const checkBootstrap = () => {
        if (bootstrapSpy.called) {
          resolve();
        } else {
          setTimeout(checkBootstrap, 50);
        }
      };
      setTimeout(() => resolve(), 2000);
      checkBootstrap();
    });

    const bootstrapArgs = bootstrapSpy.firstCall.args[0];
    expect(bootstrapArgs.instanceName).to.equal('alloy');
    expect(bootstrapArgs.selector).to.equal('#brand-concierge-mount');
    expect(bootstrapArgs.stylingConfigurations).to.exist;
    expect(bootstrapArgs.onBeforeEventSend).to.be.a('function');

    // Verify onBeforeEventSend callback sets up XDM data correctly
    const content = {};
    bootstrapArgs.onBeforeEventSend(content);
    expect(content.xdm).to.exist;
    expect(content.xdm.web.webPageDetails.URL).to.equal(window.location.href);
    expect(content.xdm.environment.browserDetails.userAgent).to.equal(window.navigator.userAgent);
    // eslint-disable-next-line no-underscore-dangle
    expect(content.xdm.environment._dc.language).to.equal(window.navigator.language);

    // Verify event listener for sign-in is set up on mount element
    const mount = modal.querySelector('#brand-concierge-mount');
    expect(mount).to.exist;
    // Event listener is attached (mount element can receive events)
    const signInEvent = new CustomEvent('bc:cta-action', {
      detail: { action: 'sign-in' },
      bubbles: true,
    });
    mount.dispatchEvent(signInEvent);

    // Clean up
    delete window.adobe;
  });

  describe('Marquee variant', () => {
    it('decorates the header with eyebrow (h3), title (h2) and subtitle (p) in order', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/marquee.html' });
      const block = document.querySelector('.brand-concierge.marquee');
      await init(block);

      const header = block.querySelector('.bc-header');
      expect(header).to.exist;
      expect(header.querySelector('.bc-header-eyebrow').textContent.trim()).to.equal('Adobe for business');
      expect(header.querySelector('.bc-header-title').textContent.trim()).to.equal('Grow your business with Adobe.');
      expect(header.querySelector('.bc-header-subtitle').textContent.trim()).to.equal('Unify data, content, and workflows.');

      const kids = [...header.children];
      expect(kids[0].classList.contains('bc-header-eyebrow')).to.be.true;
      expect(kids[1].classList.contains('bc-header-title')).to.be.true;
      expect(kids[2].classList.contains('bc-header-subtitle')).to.be.true;
    });

    it('builds a .background layer with per-breakpoint image wrappers in authored order', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/marquee.html' });
      const block = document.querySelector('.brand-concierge.marquee');
      await init(block);

      const background = block.querySelector('.background');
      expect(background).to.exist;
      const wrappers = background.querySelectorAll(':scope > div');
      expect(wrappers.length).to.equal(3);
      expect(wrappers[0].classList.contains('mobile-only')).to.be.true;
      expect(wrappers[1].classList.contains('tablet-only')).to.be.true;
      expect(wrappers[2].classList.contains('desktop-only')).to.be.true;
      wrappers.forEach((wrapper) => expect(wrapper.querySelector('picture')).to.exist);
    });

    it('wraps the content in a grid-constrained .foreground.container', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/marquee.html' });
      const block = document.querySelector('.brand-concierge.marquee');
      await init(block);

      const foreground = block.querySelector('.foreground.container');
      expect(foreground).to.exist;
      expect(foreground.querySelector('.bc-header')).to.exist;
      expect(foreground.querySelector('.bc-input-field')).to.exist;
      expect(foreground.querySelectorAll('.bc-prompt-cards .prompt-card-button').length).to.equal(3);
      expect(foreground.querySelector('.bc-legal').textContent).to.contain('Terms');

      // the background stays outside the constrained container
      expect(foreground.querySelector('.background')).to.be.null;
    });

    it('applies a single authored image without per-breakpoint wrappers', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/marquee-single-image.html' });
      const block = document.querySelector('.brand-concierge.marquee');
      await init(block);

      const background = block.querySelector('.background');
      expect(background).to.exist;
      expect(background.querySelectorAll('picture').length).to.equal(1);
      expect(background.querySelector('.desktop-only, .tablet-only, .mobile-only')).to.be.null;
    });

    it('renders the title (not an eyebrow) when only a single heading is authored', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/marquee-no-eyebrow.html' });
      const block = document.querySelector('.brand-concierge.marquee');
      await init(block);

      const header = block.querySelector('.bc-header');
      expect(header).to.exist;
      expect(header.querySelector('.bc-header-eyebrow')).to.be.null;
      expect(header.querySelector('.bc-header-title').textContent.trim()).to.equal('Grow your business with Adobe.');
      expect(header.querySelector('.bc-header-subtitle').textContent.trim()).to.equal('Unify data, content, and workflows.');

      const kids = [...header.children];
      expect(kids[0].classList.contains('bc-header-title')).to.be.true;
      expect(kids[1].classList.contains('bc-header-subtitle')).to.be.true;
    });

    it('does not set a custom gradient when none is authored', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/marquee.html' });
      const block = document.querySelector('.brand-concierge.marquee');
      await init(block);

      expect(block.style.getPropertyValue('--bc-marquee-gradient')).to.equal('');
    });

    it('suppresses the gradient overlay when no-gradient is authored', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/marquee.html' });
      const block = document.querySelector('.brand-concierge.marquee');
      block.classList.add('no-gradient');
      await init(block);

      const background = block.querySelector('.background');
      expect(getComputedStyle(background, '::after').content).to.equal('none');
    });

    it('treats a blank leading row as no custom gradient without disturbing the other rows', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/marquee-blank-gradient-row.html' });
      const block = document.querySelector('.brand-concierge.marquee');
      await init(block);

      expect(block.style.getPropertyValue('--bc-marquee-gradient')).to.equal('');

      const background = block.querySelector('.background');
      expect(background.querySelectorAll('picture').length).to.equal(3);

      const header = block.querySelector('.bc-header');
      expect(header.querySelector('.bc-header-eyebrow').textContent.trim()).to.equal('Adobe for business');
      expect(header.querySelector('.bc-header-title').textContent.trim()).to.equal('Grow your business with Adobe.');
      expect(header.querySelector('.bc-header-subtitle').textContent.trim()).to.equal('Unify data, content, and workflows.');

      expect(block.querySelectorAll('.bc-prompt-cards .prompt-card-button').length).to.equal(3);
      expect(block.querySelector('.bc-legal').textContent).to.contain('Terms');
    });

    it('does not mistake a genuinely blank background row (no image anywhere) for an authored override', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/marquee-blank-background-no-image.html' });
      const block = document.querySelector('.brand-concierge.marquee');
      await init(block);

      expect(block.style.getPropertyValue('--bc-marquee-gradient')).to.equal('');

      const header = block.querySelector('.bc-header');
      expect(header.querySelector('.bc-header-eyebrow').textContent.trim()).to.equal('Adobe for business');
      expect(header.querySelector('.bc-header-title').textContent.trim()).to.equal('Grow your business with Adobe.');
      expect(header.querySelector('.bc-header-subtitle').textContent.trim()).to.equal('Unify data, content, and workflows.');

      expect(block.querySelectorAll('.bc-prompt-cards .prompt-card-button').length).to.equal(3);
      expect(block.querySelector('.bc-legal').textContent).to.contain('Terms');
    });

    it('reads an authored leading gradient row without disturbing the other rows', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/marquee-custom-gradient.html' });
      const block = document.querySelector('.brand-concierge.marquee');
      await init(block);

      expect(block.style.getPropertyValue('--bc-marquee-gradient'))
        .to.equal('linear-gradient(270deg, rgba(0 0 0 / 0%) 0%, #000 60%)');

      const background = block.querySelector('.background');
      expect(background.querySelectorAll('picture').length).to.equal(3);

      const header = block.querySelector('.bc-header');
      expect(header.querySelector('.bc-header-eyebrow').textContent.trim()).to.equal('Adobe for business');
      expect(header.querySelector('.bc-header-title').textContent.trim()).to.equal('Grow your business with Adobe.');

      expect(block.querySelectorAll('.bc-prompt-cards .prompt-card-button').length).to.equal(3);
      expect(block.querySelector('.bc-legal').textContent).to.contain('Terms');
    });
  });

  it('does not render an eyebrow when a single heading is authored', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.brand-concierge');
    await init(block);

    const header = block.querySelector('.bc-header');
    expect(header.querySelector('.bc-header-eyebrow')).to.be.null;
    expect(header.querySelector('.bc-header-title').textContent.trim()).to.equal('AI Assistant');
  });

  it('createSusiComponentForModal creates SUSI component with correct properties and event listeners', () => {
    const onCloseRedirect = sinon.spy();
    const onSuccessfulToken = sinon.spy();
    const onError = sinon.spy();

    const authParams = {
      dt: false,
      locale: 'en-us',
      response_type: 'token',
      client_id: 'test-client-id',
    };
    const config = { consentProfile: 'free', fullWidth: true };
    const variant = 'standard';
    const redirectUrl = 'https://example.com/redirect';
    const isStage = true;
    const popup = true;

    const susi = createSusiComponentForModal({
      authParams,
      config,
      variant,
      redirectUrl,
      isStage,
      popup,
      onCloseRedirect,
      onSuccessfulToken,
      onError,
    });

    // Verify element is created
    expect(susi.tagName.toLowerCase()).to.equal('susi-sentry-light');

    // Verify properties are set correctly
    expect(susi.authParams).to.deep.include({ ...authParams, redirect_uri: redirectUrl });
    expect(susi.config).to.equal(config);
    expect(susi.variant).to.equal(variant);
    expect(susi.popup).to.be.true;
    expect(susi.stage).to.equal('true');

    // Test redirect event with popup
    const redirectEvent = new CustomEvent('redirect', { detail: 'https://example.com/auth' });
    susi.dispatchEvent(redirectEvent);
    expect(onCloseRedirect.calledOnce).to.be.true;

    // Test error event
    const errorEvent = new CustomEvent('on-error', { detail: { error: 'test error' } });
    susi.dispatchEvent(errorEvent);
    expect(onError.calledOnce).to.be.true;
    expect(onError.firstCall.args[0]).to.equal(errorEvent);

    // Test analytics event
    const analyticsEvent = new CustomEvent('on-analytics');
    susi.dispatchEvent(analyticsEvent);
    // Analytics handler is a no-op, just verify it doesn't throw

    // Test successful token event
    const tokenEvent = new CustomEvent('on-token', { detail: 'test-token' });
    susi.dispatchEvent(tokenEvent);
    expect(onSuccessfulToken.calledOnce).to.be.true;
    expect(onSuccessfulToken.firstCall.args[0].detail).to.equal('test-token');

    // Test auth failed event
    const authFailedEvent = new CustomEvent('on-auth-failed');
    susi.dispatchEvent(authFailedEvent);
    // Auth failed handler is a no-op, just verify it doesn't throw

    // Test without onSuccessfulToken
    const susiNoToken = createSusiComponentForModal({
      authParams,
      config,
      variant,
      redirectUrl,
      isStage: false,
      popup: true,
      onCloseRedirect,
    });
    const tokenEventNoHandler = new CustomEvent('on-token', { detail: 'test-token' });
    susiNoToken.dispatchEvent(tokenEventNoHandler);
    // Should not throw even without onSuccessfulToken handler
  });
});

/* eslint-disable no-underscore-dangle */
describe('Brand Concierge back-navigation analytics', () => {
  const SESSION_COOKIE = 'kndctr_9E1005A551ED61CA0A490D45_AdobeOrg_bc_session_id';

  afterEach(() => {
    document.cookie = `${SESSION_COOKIE}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
    delete window._satellite;
    sinon.restore();
  });

  describe('getChatSessionId', () => {
    it('returns the decoded session id from the cookie', () => {
      document.cookie = `${SESSION_COOKIE}=${encodeURIComponent('sess 123')}; path=/`;
      expect(getChatSessionId()).to.equal('sess 123');
    });

    it('returns an empty string when the cookie is absent', () => {
      expect(getChatSessionId()).to.equal('');
    });
  });

  describe('bcAnalytics navigation:backNavigation', () => {
    it('tracks a back-navigation event with all required fields', () => {
      const track = sinon.spy();
      window._satellite = { track };

      bcAnalytics({
        eventType: 'navigation:backNavigation',
        data: {
          clickType: 'inline_hyperlink',
          sessionId: 'sess-1',
          sourcePage: 'https://www.adobe.com/source',
          destinationPage: 'https://www.adobe.com/dest',
          loginStatus: 'logged-in',
          navigatedBack: true,
        },
      });

      expect(track.calledOnce).to.be.true;
      const [type, payload] = track.firstCall.args;
      expect(type).to.equal('event');
      const eventName = 'BC-chat_inline_hyperlink_back_navigation';
      expect(payload.data.web.webInteraction.name).to.equal(`${eventName}|loginStatus:logged-in`);
      expect(payload.data.bc).to.include({
        eventName,
        sessionId: 'sess-1',
        clickType: 'inline_hyperlink',
        sourcePage: 'https://www.adobe.com/source',
        destinationPage: 'https://www.adobe.com/dest',
        navigatedBack: true,
        loginStatus: 'logged-in',
      });
      expect(payload.data.bc.timestamp).to.be.a('string');
    });

    it('does not track when _satellite is unavailable', () => {
      delete window._satellite;
      expect(() => bcAnalytics({
        eventType: 'navigation:backNavigation',
        data: { clickType: 'cta' },
      })).to.not.throw();
    });
  });

  describe('card:clicked navigation recording', () => {
    it('records the resolved destinationUrl from the event payload', () => {
      const replaceState = sinon.spy(window.history, 'replaceState');

      bcAnalytics({
        eventType: 'card:clicked',
        data: { destinationUrl: 'https://acrobat.adobe.com/pdf-editor?adobe_brand_concierge_source=bc-adobe-product-card' },
      });

      expect(replaceState.calledOnce).to.be.true;
      const [state] = replaceState.firstCall.args;
      expect(state.bcClickType).to.equal('product_card_cta');
      expect(state.bcDestinationPage).to.equal('https://acrobat.adobe.com/pdf-editor?adobe_brand_concierge_source=bc-adobe-product-card');
    });

    it('stores an empty destination without falling back to the referrer', () => {
      const replaceState = sinon.spy(window.history, 'replaceState');

      bcAnalytics({ eventType: 'card:clicked', data: {} });

      const [state] = replaceState.firstCall.args;
      expect(state.bcDestinationPage).to.equal('');
    });
  });

  describe('card analytics formatting', () => {
    it('formats nested product fields and keeps login status only for Firefly clicks', () => {
      const track = sinon.spy();
      window._satellite = { track };

      bcAnalytics({
        eventType: 'cards:rendered',
        data: {
          element: [{
            cardType: 'acomProduct',
            entity_info: {
              productName: 'Acrobat',
              productPageURL: 'https://acrobat.adobe.com/pdf-editor',
            },
          }],
          displayMode: 'single',
        },
      });
      bcAnalytics({
        eventType: 'card:clicked',
        data: {
          element: { cardType: 'acomProduct', loginStatus: 'logged-in', entity_info: { productName: 'Acrobat' } },
          destinationUrl: 'https://acrobat.adobe.com/pdf-editor?adobe_brand_concierge_source=bc-adobe-product-card',
        },
      });
      bcAnalytics({
        eventType: 'card:clicked',
        data: {
          element: {
            type: 'firefly-community-gallery',
            cardType: 'firefly-community-gallery',
            productName: 'Firefly',
            loginStatus: 'logged-in',
          },
          destinationUrl: 'https://firefly.adobe.com',
        },
      });

      const impressionData = track.firstCall.args[1].data;
      const impressions = impressionData._adobe_corpnew.digitalData.primaryEvent.eventInfo
        .interaction.additionalImpressions;
      expect(impressions)
        .to.equal('BC-card|acomProduct|Acrobat|https://acrobat.adobe.com/pdf-editor');
      const productData = track.secondCall.args[1].data;
      expect(productData.web.webInteraction.name).to.equal('BC-card_clicked|acomProduct|Acrobat');
      const productClick = productData._adobe_corpnew.digitalData.primaryEvent.eventInfo
        .interaction.click;
      expect(productClick)
        .to.equal('BC-card|acomProduct|Acrobat|https://acrobat.adobe.com/pdf-editor?adobe_brand_concierge_source=bc-adobe-product-card');
      const fireflyData = track.thirdCall.args[1].data;
      expect(fireflyData.web.webInteraction.name)
        .to.equal('BC-card_clicked|firefly-community-gallery|Firefly|loginStatus:logged-in');
    });
  });
});
/* eslint-enable no-underscore-dangle */

describe('Brand Concierge - AcomAssistant flag', () => {
  let sendUserMessageSpy;
  let openMessagingWindowSpy;
  let capturedInitConfig;
  let originalClient;
  let clientScript;
  let pageMetadata;
  let originalConfig;

  before(() => {
    originalConfig = getConfig();
    setConfig({ ...originalConfig, jarvis: { id: 'brand-concierge-jarvis', version: '3.0' } });
    pageMetadata = document.createElement('div');
    pageMetadata.innerHTML = `
      <meta property="og:title" content="Explore Adobe apps">
      <meta property="og:description" content="Find the right creative tools for you.">
      <meta name="acom-assistant-id" content="unused-assistant-id">
      <meta name="acom-assistant-version" content="unused-assistant-version">
    `;
    pageMetadata = [...pageMetadata.children];
    document.head.append(...pageMetadata);
    originalClient = window.AdobeMessagingExperienceClient;
    clientScript = document.createElement('script');
    clientScript.type = 'javascript/blocked';
    clientScript.src = 'https://stage-client.messaging.adobe.com/latest/AdobeMessagingClient.js';
    clientScript.dataset.loaded = 'true';
    document.head.append(clientScript);
    window.AdobeMessagingExperienceClient = {
      initialize: (cfg) => {
        capturedInitConfig = cfg;
        cfg.callbacks?.onReadyCallback?.();
      },
      reinitialize: () => {},
      sendUserMessage: () => {},
      openMessagingWindow: () => {},
    };
  });

  after(() => {
    pageMetadata.forEach((meta) => meta.remove());
    clientScript.remove();
    window.AdobeMessagingExperienceClient = originalClient;
    setConfig(originalConfig);
  });

  beforeEach(() => {
    sendUserMessageSpy = sinon.spy(window.AdobeMessagingExperienceClient, 'sendUserMessage');
    openMessagingWindowSpy = sinon.spy(window.AdobeMessagingExperienceClient, 'openMessagingWindow');
  });

  afterEach(() => {
    sendUserMessageSpy.restore();
    openMessagingWindowSpy.restore();
    document.head.querySelector('meta[name="acom-assistant"]')?.remove();
    document.getElementById('brand-concierge-modal')?.remove();
    document.querySelector('.modal-curtain')?.remove();
  });

  it('routes typed input through AcomAssistant instead of the legacy modal when the flag is on', async () => {
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'acom-assistant');
    meta.setAttribute('content', 'on');
    document.head.appendChild(meta);

    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.brand-concierge');
    await init(block);

    const input = block.querySelector('.bc-input-field textarea');
    input.value = 'Hello acom';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    await waitFor(() => sendUserMessageSpy.calledWith({ label: 'Hello acom' }));

    expect(document.getElementById('brand-concierge-modal')).to.not.exist;
    expect(sendUserMessageSpy.calledWith({ label: 'Hello acom' })).to.be.true;
    expect(openMessagingWindowSpy.called).to.be.true;

    expect(capturedInitConfig.appid).to.equal(getConfig().jarvis.id);
    expect(capturedInitConfig.appver).to.equal(getConfig().jarvis.version);
    expect(capturedInitConfig.pageTitle).to.equal('Explore Adobe apps');
    expect(capturedInitConfig.pageDescription).to.equal('Find the right creative tools for you.');
    const context = capturedInitConfig.callbacks.getContextCallback();
    expect(context.appid).to.equal(getConfig().jarvis.id);
    expect(context.appver).to.equal(getConfig().jarvis.version);
  });

  it('routes a marquee suggested-prompt-card click through AcomAssistant instead of the legacy modal when the flag is on', async () => {
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'acom-assistant');
    meta.setAttribute('content', 'on');
    document.head.appendChild(meta);

    document.body.innerHTML = await readFile({ path: './mocks/marquee.html' });
    const block = document.querySelector('.brand-concierge.marquee');
    await init(block);

    const button = block.querySelector('.prompt-card-button');
    const cardText = button.querySelector('.prompt-card-text').textContent.trim();
    button.click();

    const expected = {
      label: cardText,
      action: { click_analytics: `BC-suggested_prompt_clicked|inline|${cardText}` },
    };
    await waitFor(() => sendUserMessageSpy.calledWith(expected));

    expect(document.getElementById('brand-concierge-modal')).to.not.exist;
    expect(sendUserMessageSpy.calledWith(expected)).to.be.true;
  });
});

describe('Brand Concierge side overlay top', () => {
  const root = document.documentElement;
  const overlayTop = () => document.body.style.getPropertyValue('--bc-side-overlay-top');
  const settle = async () => {
    for (let frame = 0; frame < 3; frame += 1) {
      await new Promise((resolve) => { requestAnimationFrame(resolve); });
    }
  };
  let header;

  beforeEach(() => {
    header = document.createElement('header');
    header.className = 'global-navigation';
    header.style.cssText = 'position: fixed; top: 0; width: 100%; height: 64px;';
    document.body.prepend(header);
  });

  afterEach(async () => {
    header.remove();
    document.querySelector('meta[name="gnav-foundation"]')?.remove();
    document.querySelector('.bc-test-spacer')?.remove();
    ['--c2-gnav-offset', '--feds-localnav-height', '--feds-sticky-promo-height', '--global-height-breadcrumbs']
      .forEach((prop) => root.style.removeProperty(prop));
    document.body.style.removeProperty('--bc-side-overlay-top');
    window.scrollTo(0, 0);
    // Let the scroll event fire before the next test opens the overlay.
    await settle();
  });

  it('keeps a pinned promo above the scrolled compact local nav', () => {
    header.classList.add('local-nav', 'is-compact');
    root.style.setProperty('--feds-localnav-height', '40px');
    root.style.setProperty('--feds-sticky-promo-height', '56px');
    const spacer = document.createElement('div');
    spacer.className = 'bc-test-spacer';
    spacer.style.height = '3000px';
    document.body.append(spacer);
    window.scrollTo(0, 500);
    sideOverlayTop();
    expect(overlayTop()).to.equal('96px');
  });

  it('ignores the C1 breadcrumbs height when the C2 nav already includes the row', () => {
    document.head.append(Object.assign(document.createElement('meta'), { name: 'gnav-foundation', content: 'c2' }));
    root.style.setProperty('--global-height-breadcrumbs', '33px');
    header.classList.add('has-breadcrumbs');
    header.style.height = '124px';
    header.innerHTML = '<ul class="feds-breadcrumbs" style="position: absolute; top: 72px; height: 52px; margin: 0;"></ul>';
    sideOverlayTop();
    expect(overlayTop()).to.equal('124px');
  });

  it('follows C2 nav height changes on C1 pages while the side overlay is open', async () => {
    document.head.append(Object.assign(document.createElement('meta'), { name: 'gnav-foundation', content: 'c2' }));
    root.style.setProperty('--c2-gnav-offset', '64px');
    await openSideModal(null, () => {});
    expect(overlayTop()).to.equal('64px');
    header.style.top = '56px';
    root.style.setProperty('--c2-gnav-offset', '120px');
    header.classList.add('promo-pinned');
    await waitFor(() => overlayTop() === '120px');

    await closeModal(document.getElementById('brand-concierge-side'));
    header.style.top = '0px';
    root.style.setProperty('--c2-gnav-offset', '64px');
    header.classList.remove('promo-pinned');
    await settle();
    expect(overlayTop()).to.equal('120px');
  });
});
