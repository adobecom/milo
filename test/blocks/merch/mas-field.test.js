import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { getConfig, setConfig, updateConfig } from '../../../libs/utils/utils.js';
import { mepMasStudioUrls } from '../../../libs/blocks/merch/mas-mep-utils.js';
import { decoratePromo } from '../../../libs/blocks/global-navigation/utilities/menu/menu.js';
import decorateAside from '../../../libs/blocks/global-navigation/features/aside/aside.js';
import { stubVisibility } from '../../helpers/visibility.js';
import { waitFor as waitForCondition } from '../../helpers/waitfor.js';

// TODO: Remove once mas-field is published to @adobecom/mas-platform.
// All other MAS components (merch-card, merch-quantity-select, etc.) resolve via the import map
// in web-test-runner.config.mjs: https://www.adobe.com/mas/libs/ → node_modules.
// mas-field isn't in the npm package yet, so we register a stub to prevent loadMasComponent
// from failing. Once published, replace this block with a static import like the others.
if (!customElements.get('mas-field')) {
  customElements.define('mas-field', class extends HTMLElement {
    checkReady() {
      if (!this.querySelector('[data-role="mas-field-content"]')) {
        const content = document.createElement('span');
        content.setAttribute('data-role', 'mas-field-content');
        const field = this.getAttribute('field');
        if (field === 'description') {
          content.innerHTML = '<h3><strong>Resolved description</strong></h3><a href="https://www.adobe.com/">See terms</a><a href="https://main--milo--adobecom.aem.live/test/fragments/modal#cardmodal">Open modal</a>';
        } else if (field === 'description-inline') {
          // Copy with an inline link and no block wrapper — must stay a description (MWPW-207084).
          content.innerHTML = 'Save 40% off your first year. <a href="https://www.adobe.com/terms">Terms apply</a>';
        } else if (field === 'ctas') {
          content.innerHTML = '<strong><a href="https://www.adobe.com/">Buy now</a></strong><em><a href="https://main--milo--adobecom.aem.page/some/test/page">Go</a></em>';
        } else if (field === 'ctas-checkout') {
          // Simulates a plain commerce link (no em/strong from MAS — e.g. checkout-link)
          content.innerHTML = '<a is="checkout-link" href="https://commerce.adobe.com/">Buy now</a>';
        } else if (field === 'ctas-aria') {
          content.innerHTML = '<a is="checkout-link" data-wcs-osi="OSI-ARIA" href="https://commerce.adobe.com/">Buy now</a>';
          const cta = content.querySelector('a');
          Object.defineProperty(cta, 'onceSettled', { value: () => Promise.resolve(cta) });
          Object.defineProperty(cta, 'value', { value: [{ productArrangement: { productCode: 'PHSP' } }] });
        } else if (field === 'ctas-promo') {
          // Pre-stamped like real mas-field; asserts the unwrap preserves it.
          content.innerHTML = '<a is="checkout-link" data-wcs-osi="OSI-CTA" data-promotion-code="PROMO26" href="https://commerce.adobe.com/">Buy now</a>';
        } else if (field === 'ctas-gnav') {
          content.innerHTML = '<div slot="footer" class="action-area"><a href="https://www.adobe.com/products/special-offers.html?promoid=MH16SFKV&mv=other">Economize agora</a></div>';
        } else if (field === 'ctas-gnav-login') {
          content.innerHTML = '<div slot="footer" class="action-area"><a href="https://www.adobe.com/#_evt-login">Sign in</a></div>';
        } else if (field === 'ctas-gnav-checkout') {
          content.innerHTML = '<div slot="footer" class="action-area"><a is="checkout-link" data-wcs-osi="OSI-CTA" data-promotion-code="PROMO26" href="https://commerce.adobe.com/">Buy now</a></div>';
        } else if (field === 'ctas-gnav-dnt') {
          content.innerHTML = '<div slot="footer" class="action-area"><a href="https://www.adobe.com/products/special-offers.html#_dnt">See offers</a></div>';
        } else if (field === 'prices-promo') {
          // Price + terms link triggers the unwrap; promo pre-stamped on the span.
          content.innerHTML = '<span is="inline-price" data-template="price" data-wcs-osi="OSI-X" data-promotion-code="PROMO26"></span> <a href="https://www.adobe.com/">See terms</a>';
        } else {
          content.textContent = 'Resolved inline value';
        }
        this.append(content);
      }
      return Promise.resolve(Boolean(this));
    }
  });
}

const merchModule = await import('../../../libs/blocks/merch/merch.js');
const { initMasField: init, holdCtaUntilPrice } = merchModule;
const merch = merchModule.default;

const originalFetch = window.fetch;
const { adobeIMS } = window;
async function mockIms(countryCode) {
  window.adobeIMS = {
    initialized: true,
    isSignedInUser: () => !!countryCode,
    async getProfile() {
      return { countryCode };
    },
  };
}

function unmockIms() {
  window.adobeIMS = adobeIMS;
}

describe('mas-field', () => {
  describe('init method', () => {
    before(async () => {
      await mockIms();
      sinon.stub(window, 'fetch').callsFake(async (url) => {
        if (url.includes('.plain.html')) {
          return new Response('<div>Modal content</div>', { status: 200 });
        }
        let fileName = '';
        if (url.includes('/mas/io/fragment')) {
          fileName = 'fragment.json';
        }
        if (url.includes('/web_commerce_artifact')) {
          fileName = 'artifact.json';
        }
        const result = await originalFetch(`/test/blocks/merch-card-autoblock/mocks/${fileName}`).then(async (res) => {
          if (res.ok) return res;
          throw new Error(
            `Failed to get fragment: ${res.status} ${res.statusText}`,
          );
        });
        return result;
      });
    });

    afterEach(() => {
      document.body.innerHTML = '';
    });

    after(() => {
      unmockIms();
      sinon.restore();
    });

    it('uses the localized anchor of a resolved gnav CTA without cloning its MAS field', async () => {
      const previousConfig = getConfig();
      const promo = document.createElement('div');
      try {
        setConfig({
          codeRoot: '/libs',
          pathname: '/br/test.html',
          locales: { br: { ietf: 'pt-BR' } },
          prodDomains: ['www.adobe.com'],
        });
        promo.className = 'gnav-promo';
        promo.innerHTML = `<div><div><p>Creative Cloud</p><p><strong>
          <a class="merch" href="https://mas.adobe.com/studio.html#content-type=merch-card&fragment=gnav-promo&field=ctas-gnav">MAS CTA</a>
        </strong></p></div></div>`;
        document.body.append(promo);

        await decoratePromo(promo, 0);

        const link = promo.querySelector('.feds-cta-wrapper > a.feds-cta--primary');
        expect(link, 'style the resolved anchor, not a cloned MAS field').to.exist;
        expect(link.href).to.equal('https://www.adobe.com/br/products/special-offers.html?promoid=MH16SFKV&mv=other');
        expect(link.textContent).to.equal('Economize agora');
        expect(link.getAttribute('daa-ll')).to.equal('Economize agora-1');
        expect(promo.querySelector('mas-field')).to.equal(null);
      } finally {
        promo.remove();
        updateConfig(previousConfig);
      }
    });

    it('preserves the sign-in handler on a resolved gnav CTA', async () => {
      const previousConfig = getConfig();
      const promo = document.createElement('div');
      const signIn = sinon.spy();
      const imsStub = sinon.stub(window, 'adobeIMS').value({ ...window.adobeIMS, signIn });
      const signInContext = { id: 'gnav-promo' };
      try {
        setConfig({ codeRoot: '/libs', signInContext });
        promo.className = 'gnav-promo';
        promo.innerHTML = `<div><div><p>Creative Cloud</p><p><strong>
          <a class="merch" href="https://mas.adobe.com/studio.html#content-type=merch-card&fragment=gnav-login&field=ctas-gnav-login">MAS CTA</a>
        </strong></p></div></div>`;
        document.body.append(promo);

        await decoratePromo(promo, 0);

        const link = promo.querySelector('.feds-cta-wrapper > a.feds-cta--primary');
        expect(link).to.exist;
        expect(link.href).not.to.include('#_evt-login');
        link.addEventListener('click', (event) => event.preventDefault(), { once: true });
        link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        expect(signIn.calledOnceWithExactly(signInContext)).to.be.true;
      } finally {
        promo.remove();
        imsStub.restore();
        updateConfig(previousConfig);
      }
    });

    [
      { field: 'ctas-gnav-checkout', label: 'checkout and promotion attributes' },
      { field: 'ctas-gnav-dnt', label: 'the localization opt-out' },
    ].forEach(({ field, label }) => {
      it(`preserves ${label} on a resolved gnav CTA`, async () => {
        const previousConfig = getConfig();
        const promo = document.createElement('div');
        try {
          setConfig({
            codeRoot: '/libs',
            pathname: '/br/test.html',
            locales: { br: { ietf: 'pt-BR' } },
            prodDomains: ['www.adobe.com'],
          });
          promo.className = 'gnav-promo';
          promo.innerHTML = `<div><div><p>Creative Cloud</p><p><strong>
            <a class="merch" href="https://mas.adobe.com/studio.html#content-type=merch-card&fragment=gnav-preserve&field=${field}">MAS CTA</a>
          </strong></p></div></div>`;
          document.body.append(promo);

          await decoratePromo(promo, 0);

          const link = promo.querySelector('.feds-cta-wrapper > a.feds-cta--primary');
          expect(link).to.exist;
          if (field === 'ctas-gnav-checkout') {
            expect(link.getAttribute('is')).to.equal('checkout-link');
            expect(link.getAttribute('data-wcs-osi')).to.equal('OSI-CTA');
            expect(link.getAttribute('data-promotion-code')).to.equal('PROMO26');
            expect(link.href).to.equal('https://commerce.adobe.com/');
          } else {
            expect(link.href).to.equal('https://www.adobe.com/products/special-offers.html');
            expect(link.dataset.hasDnt).to.equal('true');
          }
          expect(promo.querySelector('mas-field')).to.equal(null);
        } finally {
          promo.remove();
          updateConfig(previousConfig);
        }
      });
    });

    it('mep replace on one headless field does not affect other fields sharing the same source fragment', async () => {
      setConfig({
        mep: {
          inBlock: {
            mas: {
              fragments: {
                'field-scope-1': {
                  cardTitle: {
                    action: 'replace',
                    content: '1234',
                  },
                },
              },
            },
          },
        },
      });
      const title = document.createElement('a');
      title.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=field-scope-1&field=cardTitle';
      title.textContent = '[[field-scope-test:cardTitle]]';
      const description = document.createElement('a');
      description.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=field-scope-1&field=description';
      description.textContent = '[[field-scope-test:description]]';
      document.body.append(title, description);
      await init(title);
      await init(description);
      const masFields = [...document.querySelectorAll('mas-field')];
      const titleField = masFields.find((mf) => mf.getAttribute('field') === 'cardTitle');
      const descriptionField = masFields.find((mf) => mf.getAttribute('field') === 'description');
      expect(titleField.querySelector('aem-fragment').getAttribute('fragment')).to.equal('1234');
      expect(descriptionField.querySelector('aem-fragment').getAttribute('fragment')).to.equal('field-scope-1');
    });

    const fieldLink = (fragment, field) => {
      const a = document.createElement('a');
      a.href = `https://mas.adobe.com/studio.html#content-type=merch-card&fragment=${fragment}&field=${field}`;
      a.textContent = `[[pzn-test:${field}]]`;
      document.body.append(a);
      return a;
    };
    const fragmentOf = (field) => document.querySelector(`mas-field[field="${field}"] aem-fragment`);

    it('card-level mep row with pzn applies fragment and pzn to field links', async () => {
      setConfig({ mep: { inBlock: { mas: { fragments: { 'pzn-card-1': { '': { action: 'replace', content: 'tgt-pzn', pzn: 'pzn-cc-lapsed' } } } } } } });
      await init(fieldLink('pzn-card-1', 'description'));
      const el = fragmentOf('description');
      expect(el.getAttribute('fragment')).to.equal('tgt-pzn');
      expect(el.getAttribute('pzn')).to.equal('pzn-cc-lapsed');
    });

    it('field-specific mep row wins over card-level pzn row', async () => {
      setConfig({
        mep: {
          inBlock: {
            mas: {
              fragments: {
                'pzn-card-2': {
                  '': { action: 'replace', content: 'tgt-pzn', pzn: 'pzn-cc-lapsed' },
                  cardTitle: { action: 'replace', content: 'title-only' },
                },
              },
            },
          },
        },
      });
      await init(fieldLink('pzn-card-2', 'cardTitle'));
      await init(fieldLink('pzn-card-2', 'description'));
      expect(fragmentOf('cardTitle').getAttribute('fragment')).to.equal('title-only');
      expect(fragmentOf('cardTitle').hasAttribute('pzn')).to.be.false;
      expect(fragmentOf('description').getAttribute('fragment')).to.equal('tgt-pzn');
      expect(fragmentOf('description').getAttribute('pzn')).to.equal('pzn-cc-lapsed');
    });

    it('card-level mep row without pzn does not apply to field links', async () => {
      setConfig({ mep: { inBlock: { mas: { fragments: { 'pzn-none-1': { '': { action: 'replace', content: 'no-pzn-tgt' } } } } } } });
      await init(fieldLink('pzn-none-1', 'description'));
      const el = fragmentOf('description');
      expect(el.getAttribute('fragment')).to.equal('pzn-none-1');
      expect(el.hasAttribute('pzn')).to.be.false;
    });

    it('creates mas-field wrapping aem-fragment with correct attributes', async () => {
      const p = document.createElement('p');
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=9de46774-dafe-4f3e-badd-0cbeed37ea08&field=prices';
      a.textContent = '[[my-card:prices]]';
      p.append(a);
      document.body.append(p);
      await init(a);
      const masField = document.querySelector('mas-field');
      expect(masField).to.exist;
      expect(masField.getAttribute('field')).to.equal('prices');
      const frag = masField.querySelector('aem-fragment');
      expect(frag).to.exist;
      expect(frag.getAttribute('fragment')).to.equal('9de46774-dafe-4f3e-badd-0cbeed37ea08');
      expect(frag.getAttribute('field')).to.not.exist;
    });

    it('initializes staged promo fields and preserves layout when preview notifications arrive', async () => {
      const previousConfig = getConfig();
      const fetchStub = window.fetch;
      const stagingContainers = new Set();
      const fieldPrototype = customElements.get('mas-field').prototype;
      const originalCheckReady = fieldPrototype.checkReady;
      const checkReady = sinon.stub(fieldPrototype, 'checkReady').callsFake(function ready() {
        expect(this.isConnected, 'fields must connect before readiness is checked').to.be.true;
        expect([...stagingContainers].some((container) => container.contains(this))).to.be.true;
        const aside = this.closest('.aside');
        if (!aside.querySelector('.block-label-container')) {
          const label = document.createElement('div');
          label.className = 'block-label-container';
          label.innerHTML = '<div class="notification-label">obsolete</div><div class="con-label">Not consonant</div>';
          aside.append(label);
        }
        return originalCheckReady.call(this);
      });
      const promoPath = `${window.location.origin}/test/fragments/staged-promo`;
      const headerElem = document.createElement('header');
      const fedsPromoWrapper = document.createElement('div');
      document.body.append(headerElem, fedsPromoWrapper);
      try {
        setConfig({ codeRoot: '/libs' });
        window.fetch = async (url, options) => {
          if (url.includes('staged-promo.plain.html')) {
            const link = document.querySelector(`a[href="${promoPath}"]`);
            expect(link.isConnected).to.be.true;
            stagingContainers.add(link.parentElement);
            expect(link.parentElement.style.display).to.equal('none');
            const cells = Array.from({ length: 3 }, (_, cell) => {
              const fields = ['description', 'promoText', 'shortDescription'].map((field) => `<a href="https://mas.adobe.com/studio.html#content-type=merch-card&fragment=staged-${cell}&field=${field}">Promo</a>`).join(' ');
              return `<div><p>${fields}</p><p><strong><a href="https://www.adobe.com/creativecloud/plans.html">See offers</a></strong></p></div>`;
            }).join('');
            return new Response(`<div><div class="aside promobar dark"><div><div>#000</div></div><div>${cells}</div></div></div>`);
          }
          return fetchStub(url, options);
        };

        const aside = await decorateAside({ headerElem, fedsPromoWrapper, promoPath });

        expect(checkReady.callCount).to.equal(9);
        expect(aside.querySelectorAll(':scope > .foreground > .promo-text').length).to.equal(3);
        expect(aside.querySelectorAll('.action-area .con-button').length).to.equal(3);
        expect(aside.querySelector(':scope > .block-label-container')).to.exist;
        expect(aside.querySelector('.block-label-container').classList.contains('foreground')).to.be.false;
        expect([...aside.querySelectorAll('mas-field')].every((field) => field.querySelector('[data-role="mas-field-content"]'))).to.be.true;
        expect([...stagingContainers].every((container) => !container.isConnected)).to.be.true;
        fedsPromoWrapper.append(aside);
        expect(aside.isConnected).to.be.true;
      } finally {
        checkReady.restore();
        window.fetch = fetchStub;
        headerElem.remove();
        fedsPromoWrapper.remove();
        updateConfig(previousConfig);
      }
    });

    it('removes hidden promo staging when the fragment has no aside', async () => {
      const previousConfig = getConfig();
      const fetchStub = window.fetch;
      const promoPath = `${window.location.origin}/test/fragments/invalid-staged-promo`;
      const headerElem = document.createElement('header');
      headerElem.classList.add('has-promo');
      const fedsPromoWrapper = document.createElement('div');
      document.body.append(headerElem, fedsPromoWrapper);
      let stagingContainer;
      try {
        setConfig({ codeRoot: '/libs' });
        window.fetch = async (url, options) => {
          if (url.includes('invalid-staged-promo.plain.html')) {
            stagingContainer = document.querySelector(`a[href="${promoPath}"]`).parentElement;
            expect(stagingContainer.isConnected).to.be.true;
            return new Response('<div><p>No promo aside</p></div>');
          }
          return fetchStub(url, options);
        };

        const aside = await decorateAside({ headerElem, fedsPromoWrapper, promoPath });

        expect(aside).to.equal('');
        expect(stagingContainer.isConnected).to.be.false;
        expect(fedsPromoWrapper.isConnected).to.be.false;
        expect(headerElem.classList.contains('has-promo')).to.be.false;
      } finally {
        window.fetch = fetchStub;
        headerElem.remove();
        fedsPromoWrapper.remove();
        updateConfig(previousConfig);
      }
    });

    it('creates mas-field with description field', async () => {
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=abc-123&field=description';
      a.textContent = '[[my-card:description]]';
      document.body.append(a);
      await init(a);
      const masField = document.querySelector('mas-field');
      expect(masField).to.exist;
      expect(masField.getAttribute('field')).to.equal('description');
      const frag = masField.querySelector('aem-fragment');
      expect(frag).to.exist;
    });

    it('decorates modal links inside inline mas-field content', async () => {
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=modal-link-1&field=description';
      a.textContent = '[[modal-link-test:description]]';
      document.body.append(a);
      await init(a);
      const modalLink = document.querySelector('mas-field a[href="#cardmodal"]');
      expect(modalLink.classList.contains('modal')).to.be.true;
      expect(modalLink.getAttribute('data-modal-path')).to.equal('/test/fragments/modal');
    });

    it('keeps description copy and its discount percentage when a link is authored inline (MWPW-207084)', async () => {
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=inline-link-1&field=description-inline';
      a.textContent = '[[inline-link-test:description]]';
      document.body.append(a);
      await init(a);
      const masField = document.querySelector('mas-field');
      expect(masField).to.exist;
      const content = masField.querySelector('[data-role="mas-field-content"]');
      expect(content).to.exist;
      // The copy (carrying the discount percentage) survives instead of collapsing to the link.
      expect(content.textContent).to.contain('Save 40% off your first year.');
      expect(content.querySelector('a[href="https://www.adobe.com/terms"]')).to.exist;
      expect(masField.querySelector('.con-button')).to.not.exist;
    });

    it('returns early for inline fragment when fragment is missing', async () => {
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&field=prices';
      a.textContent = '[[no-id]]';
      document.body.append(a);
      await init(a);
      const masField = document.querySelector('mas-field');
      expect(masField).to.not.exist;
    });

    it('unwraps parent <p> when inline fragment resolves to block content', async () => {
      const p = document.createElement('p');
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=unwrap-789&field=description';
      a.textContent = '[[unwrap-test:description]]';
      p.append(a);
      document.body.append(p);
      await init(a);
      const masField = document.querySelector('mas-field');
      expect(masField).to.exist;
      expect(masField.parentElement).to.equal(document.body);
      expect(document.querySelector('p')).to.not.exist;
    });

    it('preserves parent <p> and its Milo classes when inline fragment renders inline content', async () => {
      const p = document.createElement('p');
      p.classList.add('body-m');
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=inline-body-1&field=prices';
      a.textContent = '[[inline-body-test:prices]]';
      p.append(a);
      document.body.append(p);
      await init(a);
      const masField = document.querySelector('mas-field');
      expect(masField).to.exist;
      expect(masField.parentElement).to.equal(p);
      expect(p.classList.contains('body-m')).to.be.true;
    });

    it('preserves parent <p> for inline fragment when link has siblings', async () => {
      const p = document.createElement('p');
      const span = document.createElement('span');
      span.textContent = 'sibling';
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=sibling-101&field=prices';
      a.textContent = '[[sibling-test:prices]]';
      p.append(span, a);
      document.body.append(p);
      await init(a);
      const masField = document.querySelector('mas-field');
      expect(masField).to.exist;
      expect(masField.parentElement).to.equal(p);
      expect(p.querySelector('span')).to.exist;
    });

    it('unwraps heading wrappers when inline fragment resolves to block content', async () => {
      const heading = document.createElement('h3');
      heading.id = 'inline-fragment-heading';
      heading.classList.add('heading-xxl');
      const strong = document.createElement('strong');
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=heading-unwrap-1&field=description';
      a.textContent = '[[heading-unwrap-test:description]]';
      strong.append(a);
      heading.append(strong);
      document.body.append(heading);

      await init(a);

      const masField = document.querySelector('mas-field');
      expect(masField).to.exist;
      expect(masField.parentElement).to.equal(document.body);
      expect(document.querySelector('#inline-fragment-heading > mas-field')).to.not.exist;
      const resolvedHeading = masField.querySelector('[data-role="mas-field-content"] h3');
      expect(resolvedHeading).to.exist;
      expect(resolvedHeading.id).to.equal('inline-fragment-heading');
      expect(resolvedHeading.classList.contains('heading-xxl')).to.be.true;
    });

    it('preserves heading wrappers when inline fragment stays inline', async () => {
      const heading = document.createElement('h3');
      heading.id = 'inline-price-heading';
      const strong = document.createElement('strong');
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=heading-inline-1&field=prices';
      a.textContent = '[[heading-inline-test:prices]]';
      strong.append(a);
      heading.append(strong);
      document.body.append(heading);

      await init(a);

      const masField = document.querySelector('mas-field');
      expect(masField).to.exist;
      expect(masField.closest('#inline-price-heading')).to.exist;
    });

    it('decorates ctas using sibling button context (size + utility classes)', async () => {
      const section = document.createElement('div');

      // Simulate already-decorated sibling button (block ran decorateButtons before our checkReady)
      const siblingBtn = document.createElement('a');
      siblingBtn.classList.add('con-button', 'blue', 'button-l', 'button-justified-mobile');
      section.append(siblingBtn);

      const p = document.createElement('p');
      const strong = document.createElement('strong');
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=ctas-inherit-1&field=ctas';
      a.textContent = '[[cta-test:ctas]]';
      strong.append(a);
      p.append(strong);

      const em = document.createElement('em');
      const a2 = document.createElement('a');
      a2.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=ctas-inherit-2&field=ctas';
      a2.textContent = '[[cta-test:ctas]]';
      a2.classList.add('some-class', 'merch', 'link-block');
      em.append(a2);
      p.append(em);

      section.append(p);
      document.body.append(section);

      await init(a);

      const masField = p.querySelector('mas-field');
      expect(masField).to.exist;
      const link = masField.querySelector('a.con-button');
      expect(link).to.exist;
      expect(link.classList.contains('blue')).to.be.true;
      expect(link.classList.contains('button-l')).to.be.true;
      expect(link.classList.contains('button-justified-mobile')).to.be.true;

      const linkNotDecorated = p.querySelector('a.some-class');
      expect(linkNotDecorated).to.exist;
      expect(linkNotDecorated.className).to.equal('some-class merch link-block');
    });

    it('skips decorateButtons in a router-marquee so it keeps em > strong (self-decorated CTA)', async () => {
      const section = document.createElement('div');
      section.classList.add('section');
      const block = document.createElement('div');
      block.classList.add('router-marquee');
      const p = document.createElement('p');
      const em = document.createElement('em');
      const strong = document.createElement('strong');
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=rm-cta-1&field=ctas-checkout';
      a.textContent = '[[cta-test:ctas]]';
      strong.append(a);
      em.append(strong);
      p.append(em);
      block.append(p);
      section.append(block);
      document.body.append(section);

      await init(a);

      // <strong> survives, so router-marquee can still detect the primary via em > strong.
      const cta = p.querySelector('em > strong a[is="checkout-link"]');
      expect(cta, 'strong wrapper preserved').to.exist;
      // decorateButtons did not run: no con-button/size class added by merch.
      expect(cta.classList.contains('con-button')).to.be.false;
      expect([...cta.classList].some((c) => c.startsWith('button-'))).to.be.false;
    });
    it('preserves the stamped promo code on inline prices through unwrapping', async () => {
      const section = document.createElement('div');
      const p = document.createElement('p');
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=promo-1&field=prices-promo';
      a.textContent = '[[promo-test:prices-promo]]';
      p.append(a);
      section.append(p);
      document.body.append(section);

      await init(a);

      const masField = p.querySelector('mas-field');
      expect(masField).to.exist;
      const price = masField.querySelector('span[is="inline-price"]');
      expect(price).to.exist;
      expect(price.getAttribute('data-promotion-code')).to.equal('PROMO26');
    });

    it('preserves the stamped promo code on checkout links through unwrapping', async () => {
      const section = document.createElement('div');
      const p = document.createElement('p');
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=promo-3&field=ctas-promo';
      a.textContent = '[[promo-cta-test:ctas-promo]]';
      p.append(a);
      section.append(p);
      document.body.append(section);

      await init(a);

      const masField = section.querySelector('mas-field');
      expect(masField).to.exist;
      const cta = masField.querySelector('a[is="checkout-link"]');
      expect(cta).to.exist;
      expect(cta.getAttribute('data-promotion-code')).to.equal('PROMO26');
    });

    it('loads merch.css when unwrapping price content', async () => {
      const section = document.createElement('div');
      const p = document.createElement('p');
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=promo-2&field=prices-promo';
      a.textContent = '[[promo-css-test:prices-promo]]';
      p.append(a);
      section.append(p);
      document.body.append(section);

      await init(a);

      expect(document.head.querySelector('link[href*="blocks/merch/merch.css"]')).to.exist;
    });

    it('holds the CTA action area hidden until the card price is ready', async () => {
      const card = document.createElement('div');
      const pricing = document.createElement('p');
      const price = document.createElement('mas-field');
      price.setAttribute('field', 'prices');
      let resolvePrice;
      price.checkReady = () => new Promise((r) => { resolvePrice = r; });
      pricing.append(price);
      const actionArea = document.createElement('p');
      actionArea.append(document.createElement('a'));
      card.append(pricing, actionArea);

      holdCtaUntilPrice(actionArea);
      expect(actionArea.style.visibility).to.equal('hidden');

      resolvePrice(true);
      await new Promise((r) => { setTimeout(r); });
      expect(actionArea.style.visibility).to.equal('');
    });

    it('does not hide the CTA action area when the card has no price', () => {
      const card = document.createElement('div');
      const actionArea = document.createElement('p');
      actionArea.append(document.createElement('a'));
      card.append(actionArea);

      holdCtaUntilPrice(actionArea);
      expect(actionArea.style.visibility).to.equal('');
    });

    it('reveals the CTA after the field timeout when the price never resolves', async () => {
      const clock = sinon.useFakeTimers();
      try {
        const card = document.createElement('div');
        const pricing = document.createElement('p');
        const price = document.createElement('mas-field');
        price.setAttribute('field', 'prices');
        price.checkReady = () => new Promise(() => {}); // never resolves
        pricing.append(price);
        const actionArea = document.createElement('p');
        actionArea.append(document.createElement('a'));
        card.append(pricing, actionArea);

        holdCtaUntilPrice(actionArea);
        expect(actionArea.style.visibility).to.equal('hidden');

        await clock.tickAsync(5000); // mirrors FIELD_TIMEOUT in merch.js
        expect(actionArea.style.visibility).to.equal('');
      } finally {
        clock.restore();
      }
    });

    it('keeps the CTA held while the page is hidden (MWPW-207104)', async () => {
      const clock = sinon.useFakeTimers();
      const visibility = stubVisibility();
      try {
        const card = document.createElement('div');
        const pricing = document.createElement('p');
        const price = document.createElement('mas-field');
        price.setAttribute('field', 'prices');
        let resolvePrice;
        price.checkReady = () => new Promise((r) => { resolvePrice = r; });
        pricing.append(price);
        const actionArea = document.createElement('p');
        actionArea.append(document.createElement('a'));
        card.append(pricing, actionArea);

        holdCtaUntilPrice(actionArea);
        expect(actionArea.style.visibility).to.equal('hidden');

        // Frozen webview: the CTA must not be revealed over a still-unresolved price.
        visibility.hide();
        await clock.tickAsync(60000);
        expect(actionArea.style.visibility).to.equal('hidden');

        resolvePrice(true);
        visibility.show();
        await clock.tickAsync(0);
        expect(actionArea.style.visibility).to.equal('');
      } finally {
        clock.restore();
        visibility.restore();
      }
    });

    it('does not hold the CTA when the only price is outside the block (walk stops at .section)', () => {
      const section = document.createElement('div');
      section.classList.add('section');
      // Price sits directly under the section, not inside the CTA's block subtree.
      const otherPricing = document.createElement('p');
      const price = document.createElement('mas-field');
      price.setAttribute('field', 'prices');
      price.checkReady = () => new Promise(() => {});
      otherPricing.append(price);

      const block = document.createElement('div');
      const actionArea = document.createElement('p');
      actionArea.append(document.createElement('a'));
      block.append(actionArea);

      section.append(otherPricing, block);
      document.body.append(section);

      holdCtaUntilPrice(actionArea);
      expect(actionArea.style.visibility).to.equal('');

      section.remove();
    });

    it('upgrades plain commerce links and decorates using block context', async () => {
      const section = document.createElement('div');
      const siblingBtn = document.createElement('a');
      siblingBtn.classList.add('con-button', 'blue', 'button-xl');
      section.append(siblingBtn);

      const p = document.createElement('p');
      const strong = document.createElement('strong');
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=checkout-1&field=ctas-checkout';
      a.textContent = '[[checkout-test:ctas-checkout]]';
      strong.append(a);
      p.append(strong);
      section.append(p);
      document.body.append(section);

      await init(a);

      const masField = p.querySelector('mas-field');
      expect(masField).to.exist;
      const link = masField.querySelector('a.con-button.blue.button-xl');
      expect(link).to.exist;
    });

    it('decorateInlineCtas sets aria-label on mas-field CTAs via addAriaLabelToCta', async () => {
      const section = document.createElement('div');
      const p = document.createElement('p');
      const strong = document.createElement('strong');
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=aria-1&field=ctas-aria';
      a.textContent = '[[aria-test:ctas-aria]]';
      strong.append(a);
      p.append(strong);
      section.append(p);
      document.body.append(section);

      await init(a);

      const link = p.querySelector('a[is="checkout-link"]');
      expect(link).to.exist;
      await waitForCondition(() => link.getAttribute('aria-label')?.startsWith('Buy now'));
      expect(link.getAttribute('aria-label')).to.equal('Buy now - PHSP');
      section.remove();
    });

    it('removes aem-fragment after hoisting an inline CTA so a later aem:load cannot duplicate it', async () => {
      const section = document.createElement('div');
      const p = document.createElement('p');
      const strong = document.createElement('strong');
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=dup-cta-1&field=ctas-checkout';
      a.textContent = '[[dup-test:ctas-checkout]]';
      strong.append(a);
      p.append(strong);
      section.append(p);
      document.body.append(section);

      await init(a);

      const masField = p.querySelector('mas-field');
      expect(masField).to.exist;
      expect(masField.querySelector('aem-fragment')).to.be.null;
      expect(masField.querySelectorAll('a').length).to.equal(1);
    });

    it('adds button-justified-mobile to a hero-marquee CTA with no decorated sibling', async () => {
      setConfig({ codeRoot: '/libs' });
      const section = document.createElement('div');
      section.classList.add('section');
      const block = document.createElement('div');
      block.classList.add('hero-marquee');

      // Single headless CTA, no already-decorated sibling button in the block.
      const p = document.createElement('p');
      const strong = document.createElement('strong');
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=hero-solo-cta-1&field=ctas';
      a.textContent = '[[hero-cta:ctas]]';
      strong.append(a);
      p.append(strong);
      block.append(p);
      section.append(block);
      document.body.append(section);

      await init(a);

      const masField = p.querySelector('mas-field');
      expect(masField).to.exist;
      const link = masField.querySelector('a.con-button');
      expect(link).to.exist;
      expect(link.classList.contains('button-xl')).to.be.true;
      expect(link.classList.contains('button-justified-mobile')).to.be.true;
    });

    it('keeps button-xl on late CTAs when a sibling con-button has no size class', async () => {
      // A pre-existing unsized con-button (e.g. a mas-field footer CTA, self-styled with
      // con-button but no size) must NOT be used as the size reference, or button-xl is
      // dropped. Two unsized con-buttons resolving late stand in for that case.
      setConfig({ codeRoot: '/libs' });
      const section = document.createElement('div');
      section.classList.add('section');
      const block = document.createElement('div');
      block.classList.add('hero-marquee');
      const p = document.createElement('p');
      p.innerHTML = `
        <em><mas-field field="ctas[0]"><span data-role="mas-field-content"><a class="button con-button outline" is="checkout-link" href="https://commerce.adobe.com/">Free trial</a></span></mas-field></em>
        <strong><mas-field field="ctas[1]"><span data-role="mas-field-content"><a class="button con-button blue" is="checkout-link" href="https://commerce.adobe.com/">Buy now</a></span></mas-field></strong>`;
      block.append(p);
      section.append(block);
      document.body.append(section);

      // watchMasFieldCtas is registered on first init (module-level); prior tests did that.
      // Dispatch the late mas:ready from each mas-field, as the real component does.
      [...p.querySelectorAll('mas-field')].forEach((mf) => {
        mf.dispatchEvent(new CustomEvent('mas:ready', { bubbles: true, composed: true }));
      });
      await new Promise((resolve) => { setTimeout(resolve, 0); });

      expect(p.querySelectorAll('mas-field').length).to.equal(2);
      const links = [...p.querySelectorAll('mas-field a.con-button')];
      expect(links.length).to.equal(2);
      links.forEach((link) => expect(link.classList.contains('button-xl')).to.be.true);
    });

    it('upgrades a late plain commerce CTA to checkout-link on mas:ready (MWPW-201497)', async () => {
      // Regression: a CTA that resolves after its block decorated fires mas:ready and is
      // hoisted, but the late path skipped upgradeCommerceLinks — so the anchor got button
      // classes yet no is="checkout-link", leaving it unhydrated (no href, no modal).
      setConfig({ codeRoot: '/libs' });
      const section = document.createElement('div');
      section.classList.add('section');
      const block = document.createElement('div');
      block.classList.add('hero-marquee');
      const p = document.createElement('p');
      p.innerHTML = '<em><mas-field field="ctas[0]"><span data-role="mas-field-content">'
        + '<a data-wcs-osi="abc" data-checkout-workflow="UCv3" data-modal="twp">Free trial</a>'
        + '</span></mas-field></em>';
      block.append(p);
      section.append(block);
      document.body.append(section);

      // Late resolution: the component fires mas:ready after the block already decorated.
      p.querySelector('mas-field').dispatchEvent(
        new CustomEvent('mas:ready', { bubbles: true, composed: true }),
      );
      await new Promise((resolve) => { setTimeout(resolve, 0); });

      expect(p.querySelectorAll('mas-field').length).to.equal(1);
      const link = p.querySelector('mas-field a[data-wcs-osi]');
      expect(link, 'CTA anchor should be hoisted').to.exist;
      expect(link.outerHTML).to.include('is="checkout-link"');
      expect(link.classList.contains('con-button')).to.be.true;
    });

    it('re-localizes a non-CTA link (e.g. "See Terms") when its mas-field re-renders late', async () => {
      // Regression: block-level content (not an inline CTA) is left attached in the DOM
      // (MWPW-207700-adjacent code path). If the external mas-field component re-renders it
      // independently after the initial decoration (e.g. router-marquee toggling
      // visibility/inert), the fresh anchor it injects must still get localized.
      setConfig({
        codeRoot: '/libs',
        pathname: '/fr/test.html',
        locales: { fr: { ietf: 'fr-FR' } },
        prodDomains: ['www.adobe.com'],
      });
      const p = document.createElement('p');
      p.innerHTML = '<mas-field field="description"><span data-role="mas-field-content">'
        + '<h3>Starting at $9.99/mo.</h3><a href="https://www.adobe.com/">See terms</a>'
        + '</span></mas-field>';
      document.body.append(p);

      // Late/independent re-render: the component regenerates its content with a fresh,
      // un-localized anchor, then fires mas:ready again.
      p.querySelector('mas-field').dispatchEvent(
        new CustomEvent('mas:ready', { bubbles: true, composed: true }),
      );
      await new Promise((resolve) => { setTimeout(resolve, 0); });

      const link = p.querySelector('mas-field a');
      expect(link.href).to.equal('https://www.adobe.com/fr/');
      p.remove();
    });

    describe('late preview modal links', () => {
      let previousConfig;
      const modalPath = '/test/fragments/modals/inline-field-modal';
      const modalHash = '#inline-field-modal';

      beforeEach(() => {
        previousConfig = getConfig();
        setConfig({
          codeRoot: '/libs',
          miloLibs: '/libs',
          pathname: '/no/test.html',
          locales: { '': { ietf: 'en-US' }, no: { ietf: 'no-NO' } },
        });
      });

      afterEach(() => updateConfig(previousConfig));

      for (const { wrapper, dnt } of [
        { wrapper: 'p', dnt: false },
        { wrapper: 'em', dnt: false },
        { wrapper: 'p', dnt: true },
      ]) {
        it(`${dnt ? 'preserves the localization opt-out for' : 'localizes'} a preview modal in a late ${wrapper === 'em' ? 'emphasized CTA' : 'standalone field'}`, async () => {
          const container = document.createElement('div');
          container.className = 'section';
          container.innerHTML = `<div class="hero-marquee"><p>${wrapper === 'em' ? '<em>' : ''}`
            + '<mas-field field="ctas[1]"><span data-role="mas-field-content">'
            + `<a href="https://main--test--adobecom.aem.page${modalPath}${modalHash}${dnt ? '#_dnt' : ''}">See what's included</a>`
            + `</span></mas-field>${wrapper === 'em' ? '</em>' : ''}</p></div>`;
          document.body.append(container);
          const masField = container.querySelector('mas-field');
          const link = masField.querySelector('a');

          masField.dispatchEvent(new CustomEvent('mas:ready', { bubbles: true, composed: true }));
          await waitForCondition(() => link.dataset.blockStatus === 'loaded');

          expect(link.dataset.modalPath).to.equal(`${dnt ? '' : '/no'}${modalPath}`);
          expect(link.getAttribute('href')).to.equal(modalHash);
          if (dnt) expect(link.dataset.hasDnt).to.equal('true');
        });
      }
    });

    it('decorates two CTAs in the same paragraph correctly when processed concurrently', async () => {
      setConfig({ codeRoot: '/libs' });
      const section = document.createElement('div');
      const siblingBtn = document.createElement('a');
      siblingBtn.classList.add('con-button', 'blue', 'button-l');
      section.append(siblingBtn);

      // Two CTA mas-field links in the same <p> — mirrors the marquee pattern
      const p = document.createElement('p');
      // Use ctas-checkout which renders a plain <a> — same as real MAS checkout links
      const em = document.createElement('em');
      const a1 = document.createElement('a');
      a1.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=two-ctas-1&field=ctas-checkout';
      a1.textContent = '[[cta1]]';
      em.append(a1);

      const strong = document.createElement('strong');
      const a2 = document.createElement('a');
      a2.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=two-ctas-1&field=ctas-checkout';
      a2.textContent = '[[cta2]]';
      strong.append(a2);

      p.append(em, strong);
      section.append(p);
      document.body.append(section);

      await Promise.all([init(a1), init(a2)]);

      expect(document.querySelectorAll('mas-field').length).to.equal(2);
      // Both CTAs should be decorated — outline for em, blue for strong
      const outline = p.querySelector('mas-field a.con-button.outline');
      const blue = p.querySelector('mas-field a.con-button.blue');
      expect(outline).to.exist;
      expect(blue).to.exist;
      expect(outline.classList.contains('button-l')).to.be.true;
      expect(blue.classList.contains('button-l')).to.be.true;
    });

    it('collapses a field link split across sibling anchors (doc-authored bold label) to the canonical, strong-wrapped anchor', async () => {
      setConfig({ codeRoot: '/libs' });
      const p = document.createElement('p');
      const href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=split-anchor-1&field=ctas[key1]';

      // Doc-authored content can't nest a bolded run inside a single <a>, so a link whose
      // label has "Buy now" bolded round-trips as 3 sibling anchors sharing the same href.
      const before = document.createElement('a');
      before.className = 'merch link-block';
      before.href = href;
      before.textContent = 'ctas[';

      const strong = document.createElement('strong');
      const bold = document.createElement('a');
      bold.className = 'merch link-block';
      bold.href = href;
      bold.textContent = 'Buy now';
      strong.append(bold);

      const after = document.createElement('a');
      after.className = 'merch link-block';
      after.href = href;
      after.textContent = ']';

      p.append(before, strong, after);
      document.body.append(p);

      // decorateAutoBlock tagged all three independently; each would otherwise reach
      // initMasField on its own and duplicate the CTA.
      await merch(before);
      await merch(bold);
      await merch(after);

      expect(document.querySelectorAll('mas-field').length).to.equal(1);
      expect(before.isConnected).to.be.false;
      expect(after.isConnected).to.be.false;
      // The strong wrapper - and the button style it implies - survives on the CTA that's kept.
      expect(document.querySelector('mas-field').closest('strong')).to.equal(strong);
    });

    it('passes mask and pzn to aem-fragment in createInline', async () => {
      setConfig({ codeRoot: '/libs' });
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=mask-pzn-inline-1&mask=baz&pzn=qux&field=prices';
      document.body.append(a);
      await init(a);
      const frag = document.querySelector('mas-field aem-fragment');
      expect(frag.getAttribute('mask')).to.equal('baz');
      expect(frag.getAttribute('pzn')).to.equal('qux');
    });

    it('make preview links relative in createInline', async () => {
      setConfig({ codeRoot: '/libs' });
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=mask-pzn-inline-1&field=ctas';
      const div = document.createElement('div');
      div.appendChild(a);
      document.body.append(div);
      await init(a);
      expect(document.querySelector('.con-button.outline').getAttribute('href')).to.equal('/some/test/page');
    });

    it('preserves Milo typography classes on parent heading when inline fragment stays inline', async () => {
      const heading = document.createElement('h1');
      heading.id = 'heading-milo-class-test';
      heading.classList.add('heading-xxxl');
      const a = document.createElement('a');
      a.href = 'https://mas.adobe.com/studio.html#content-type=merch-card&fragment=milo-class-inline-1&field=prices';
      a.textContent = '[[milo-class-inline-test:prices]]';
      heading.append(a);
      document.body.append(heading);

      await init(a);

      const heading1 = document.querySelector('#heading-milo-class-test');
      expect(heading1).to.exist;
      expect(heading1.classList.contains('heading-xxxl')).to.be.true;
    });

    describe('promo-placeholder reveal', () => {
      // watchPromoPlaceholders is registered on first initMasField call (module-level);
      // prior tests did that. It reveals a .promo-placeholder when a mas-field inside it
      // resolves to a promotion variation (data-promotion-project), else stays hidden.
      const buildField = (field, { onField, contentHTML } = {}) => {
        const mf = document.createElement('mas-field');
        mf.setAttribute('field', field);
        if (onField) mf.setAttribute('data-promotion-project', onField);
        const content = document.createElement('span');
        content.setAttribute('data-role', 'mas-field-content');
        content.innerHTML = contentHTML ?? '';
        mf.append(content);
        return mf;
      };

      const dispatchReady = async (mf) => {
        mf.dispatchEvent(new CustomEvent('mas:ready', { bubbles: true, composed: true }));
        await new Promise((resolve) => { setTimeout(resolve, 0); });
      };

      it('reveals when a field resolves a promotion variation (marker on the mas-field)', async () => {
        const container = document.createElement('div');
        container.classList.add('promo-placeholder');
        const mf = buildField('description', { onField: 'someproject', contentHTML: 'Promo copy' });
        container.append(mf);
        document.body.append(container);

        await dispatchReady(mf);

        expect(container.classList.contains('promo-resolved')).to.be.true;
      });

      it('reveals when the promotion marker is on a resolved child, not the mas-field', async () => {
        const container = document.createElement('div');
        container.classList.add('promo-placeholder');
        const mf = buildField('ctas', { contentHTML: '<a is="checkout-link" data-promotion-project="proj" href="https://commerce.adobe.com/">Buy now</a>' });
        container.append(mf);
        document.body.append(container);

        await dispatchReady(mf);

        expect(container.classList.contains('promo-resolved')).to.be.true;
      });

      it('stays hidden when the field has no promotion variation', async () => {
        const container = document.createElement('div');
        container.classList.add('promo-placeholder');
        const mf = buildField('description', { contentHTML: ' ' });
        container.append(mf);
        document.body.append(container);

        await dispatchReady(mf);

        expect(container.classList.contains('promo-resolved')).to.be.false;
      });

      it('reveals once any field resolves a promotion, ignoring earlier non-promo fields', async () => {
        const container = document.createElement('div');
        container.classList.add('promo-placeholder');
        const empty = buildField('description', { contentHTML: ' ' });
        const promo = buildField('ctas', {
          onField: 'proj',
          contentHTML: '<a is="checkout-link" href="https://commerce.adobe.com/">Buy now</a>',
        });
        container.append(empty, promo);
        document.body.append(container);

        await dispatchReady(empty);
        expect(container.classList.contains('promo-resolved'), 'not revealed by non-promo field').to.be.false;

        await dispatchReady(promo);
        expect(container.classList.contains('promo-resolved'), 'revealed once promo field resolves').to.be.true;
      });

      it('does nothing when the mas-field is not inside a .promo-placeholder', async () => {
        const mf = buildField('description', { onField: 'proj', contentHTML: 'Promo copy' });
        document.body.append(mf);

        await dispatchReady(mf);

        expect(document.querySelector('.promo-resolved')).to.not.exist;
      });

      it('is a no-op (non-mas-field target) for foreign mas:ready events', async () => {
        const container = document.createElement('div');
        container.classList.add('promo-placeholder');
        const other = document.createElement('div');
        container.append(other);
        document.body.append(container);

        other.dispatchEvent(new CustomEvent('mas:ready', { bubbles: true, composed: true }));
        await new Promise((resolve) => { setTimeout(resolve, 0); });

        expect(container.classList.contains('promo-resolved')).to.be.false;
      });
    });

    describe('promo modal', () => {
      // watchPromoModals is registered on first initMasField call (module-level; prior tests
      // did that). When a promo mas-field resolves to a sentinel link labelled "modal", it
      // consumes the link and opens its href as a modal.
      before(() => setConfig({ codeRoot: '/libs' }));

      afterEach(() => {
        document.querySelectorAll('.dialog-modal, .modal-curtain').forEach((el) => el.remove());
        document.body.classList.remove('disable-scroll');
      });

      const buildModalField = (href, { promo = 'proj', text = 'modal', content = '' } = {}) => {
        const mf = document.createElement('mas-field');
        mf.setAttribute('field', 'shortDescription');
        if (promo) mf.setAttribute('data-promotion-project', promo);
        if (content) {
          const copy = document.createElement('p');
          copy.innerHTML = content;
          mf.append(copy);
        }
        const a = document.createElement('a');
        a.href = href;
        a.textContent = text;
        mf.append(a);
        document.body.append(mf);
        return { mf, a };
      };

      const dispatchReady = (mf) => mf.dispatchEvent(
        new CustomEvent('mas:ready', { bubbles: true, composed: true }),
      );

      const waitFor = async (fn, ms = 2000) => {
        const start = Date.now();
        let value = fn();
        while (!value && Date.now() - start < ms) {
          // eslint-disable-next-line no-await-in-loop
          await new Promise((resolve) => { setTimeout(resolve, 10); });
          value = fn();
        }
        return value;
      };

      it('opens the modal and consumes the link when the fragment resolves with content', async () => {
        const { mf, a } = buildModalField('/drafts/promo/promo-modal');
        dispatchReady(mf);

        const opened = await waitFor(() => document.querySelector('.dialog-modal[id="promo-modal"]'));
        expect(opened, 'modal dialog opened').to.exist;
        expect(a.isConnected, 'sentinel link removed').to.be.false;
      });

      it('finds and consumes the modal link when the field also contains existing content', async () => {
        const { mf, a } = buildModalField('/drafts/promo/content-modal', { content: 'Existing copy <a href="/terms">Terms</a>' });
        dispatchReady(mf);

        const opened = await waitFor(() => document.querySelector('.dialog-modal[id="content-modal"]'));
        expect(opened, 'modal dialog opened').to.exist;
        expect(a.isConnected, 'sentinel link removed').to.be.false;
        expect(mf.textContent).to.include('Existing copy');
        expect(mf.querySelector('a[href="/terms"]')).to.exist;
      });

      it('processes the modal: id from the path, fragment content, close button and curtain', async () => {
        const { mf } = buildModalField('/drafts/promo/offer-modal');
        dispatchReady(mf);

        const dialog = await waitFor(() => document.querySelector('.dialog-modal[id="offer-modal"]'));
        expect(dialog, 'dialog created with id from last path segment').to.exist;
        expect(dialog.getAttribute('role')).to.equal('dialog');
        expect(dialog.getAttribute('aria-modal')).to.equal('true');
        // getPathModal fetched /drafts/promo/offer-modal.plain.html and inlined its content.
        expect(dialog.querySelector('.fragment'), 'fragment content inlined').to.exist;
        expect(dialog.textContent).to.include('Modal content');
        expect(dialog.querySelector('button.dialog-close'), 'close button rendered').to.exist;
        expect(document.querySelector('.modal-curtain'), 'curtain shown').to.exist;
        expect(document.body.classList.contains('disable-scroll')).to.be.true;
      });

      it('opens a modal only once when mas:ready fires repeatedly for the same field', async () => {
        const { mf } = buildModalField('/drafts/promo/dupe-modal');
        dispatchReady(mf);
        // Fire again before the first modal finishes loading.
        dispatchReady(mf);
        const dialog = await waitFor(() => document.querySelector('.dialog-modal[id="dupe-modal"]'));

        expect(dialog).to.exist;
        expect(document.querySelectorAll('.dialog-modal[id="dupe-modal"]').length).to.equal(1);
      });

      it('ignores a non-promo mas-field (link stays, no modal)', async () => {
        const { mf, a } = buildModalField('/drafts/promo/promo-modal', { promo: null });
        dispatchReady(mf);
        await new Promise((resolve) => { setTimeout(resolve, 200); });

        expect(a.isConnected, 'link untouched').to.be.true;
        expect(document.querySelector('.dialog-modal')).to.not.exist;
      });

      it('ignores a promo link that is not labelled "modal"', async () => {
        const { mf, a } = buildModalField('/drafts/promo/promo-modal', { text: 'Learn more' });
        dispatchReady(mf);
        await new Promise((resolve) => { setTimeout(resolve, 200); });

        expect(a.isConnected, 'link untouched').to.be.true;
        expect(document.querySelector('.dialog-modal')).to.not.exist;
      });
    });

    describe('MAS countdown timer', () => {
      const futureCdtEnd = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
      const waitFor = async (fn, ms = 2000) => {
        const start = Date.now();
        let value = fn();
        while (!value && Date.now() - start < ms) {
          // eslint-disable-next-line no-await-in-loop
          await new Promise((resolve) => { setTimeout(resolve, 10); });
          value = fn();
        }
        return value;
      };

      const buildCountdownField = () => {
        const mf = document.createElement('mas-field');
        const fragment = document.createElement('aem-fragment');
        fragment.rawData = {
          cdtStart: '2001-12-12T12:12:00Z',
          cdtEnd: futureCdtEnd,
        };
        const content = document.createElement('span');
        content.setAttribute('data-role', 'mas-field-content');
        content.innerHTML = 'Existing copy <a href="/terms">Terms</a> <a href="#">countdown-timer</a>';
        mf.append(fragment, content);
        return mf;
      };

      it('loads the timer from cdtStart and cdtEnd on the resolved fragment', async () => {
        document.head.innerHTML = '';
        const container = document.createElement('div');
        container.classList.add('countdown-timer');
        const mf = buildCountdownField();
        container.append(mf);
        document.body.append(container);

        mf.dispatchEvent(new CustomEvent('mas:ready', { bubbles: true, composed: true }));
        await new Promise((resolve) => { setTimeout(resolve, 0); });

        expect([...mf.querySelectorAll('a')].some((a) => a.textContent.trim() === 'countdown-timer')).to.be.false;
        expect(mf.textContent).to.include('Existing copy Terms');
        expect(mf.querySelector('a[href="/terms"]')).to.exist;
        const timer = await waitFor(() => container.querySelector('.timer-label'));
        expect(timer).to.exist;
      });

      it('renders the timer from the sentinel link alone, with no block variant class required', async () => {
        document.head.innerHTML = '';
        const container = document.createElement('div');
        const mf = buildCountdownField();
        container.append(mf);
        document.body.append(container);

        mf.dispatchEvent(new CustomEvent('mas:ready', { bubbles: true, composed: true }));
        await new Promise((resolve) => { setTimeout(resolve, 0); });

        expect([...mf.querySelectorAll('a')].some((a) => a.textContent.trim() === 'countdown-timer')).to.be.false;
        const timer = await waitFor(() => container.querySelector('.timer-label'));
        expect(timer).to.exist;
      });

      it('keeps the sentinel link when the resolved fragment has no cdtStart/cdtEnd', async () => {
        const mf = document.createElement('mas-field');
        const fragment = document.createElement('aem-fragment');
        fragment.rawData = {};
        const content = document.createElement('span');
        content.setAttribute('data-role', 'mas-field-content');
        content.innerHTML = 'Existing copy <a href="#">countdown-timer</a>';
        mf.append(fragment, content);
        const container = document.createElement('div');
        container.append(mf);
        document.body.append(container);

        mf.dispatchEvent(new CustomEvent('mas:ready', { bubbles: true, composed: true }));
        await new Promise((resolve) => { setTimeout(resolve, 0); });

        expect(mf.querySelector('a')).to.exist;
        expect(container.querySelector('.timer-label')).to.not.exist;
      });

      it('keeps the timer attached when the authored wrapper is replaced while loading', async () => {
        document.head.innerHTML = '';
        const block = document.createElement('div');
        block.classList.add('marquee');
        const wrapper = document.createElement('p');
        const mf = buildCountdownField();
        wrapper.append(mf);
        block.append(wrapper);
        document.body.append(block);

        mf.dispatchEvent(new CustomEvent('mas:ready', { bubbles: true, composed: true }));
        // normalizeBlockFieldWrappers replaces the authored <p> while loadCDT is still awaiting.
        wrapper.replaceWith(mf);

        const timer = await waitFor(() => block.querySelector('.countdown-timer'));
        expect(timer, 'timer rendered inside the block').to.exist;
        expect(timer.isConnected, 'timer stays attached to the document').to.be.true;
        expect(block.querySelector('.timer-label')).to.exist;
      });

      it('renders a single timer when the block also loads its own countdown', async () => {
        document.head.innerHTML = '';
        const { loadCDT } = await import('../../../libs/utils/decorate.js');
        const block = document.createElement('div');
        block.classList.add('marquee', 'countdown-timer');
        const text = document.createElement('div');
        text.classList.add('text');
        const mf = buildCountdownField();
        text.append(mf);
        block.append(text);
        document.body.append(block);

        mf.dispatchEvent(new CustomEvent('mas:ready', { bubbles: true, composed: true }));
        // marquee.init() renders its own countdown from page metadata right after.
        await loadCDT(text, block.classList, '2001-12-12T12:12:00Z,2036-12-12T12:12:00Z');

        await waitFor(() => block.querySelector('.timer-label'));
        expect(block.querySelectorAll('.countdown-timer').length).to.equal(1);
        expect(block.querySelectorAll('.timer-label').length).to.equal(1);
      });

      it('skips MAS activation when the block rendered its countdown first', async () => {
        document.head.innerHTML = '';
        const { loadCDT } = await import('../../../libs/utils/decorate.js');
        const block = document.createElement('div');
        block.classList.add('marquee', 'countdown-timer');
        const text = document.createElement('div');
        text.classList.add('text');
        const mf = buildCountdownField();
        text.append(mf);
        block.append(text);
        document.body.append(block);

        await loadCDT(text, block.classList, '2001-12-12T12:12:00Z,2036-12-12T12:12:00Z');
        await waitFor(() => block.querySelector('.timer-label'));
        mf.dispatchEvent(new CustomEvent('mas:ready', { bubbles: true, composed: true }));
        await new Promise((resolve) => { setTimeout(resolve, 100); });

        expect(block.querySelectorAll('.countdown-timer').length).to.equal(1);
      });

      it('rebuilds the timer when a MAS re-render wipes the previous one', async () => {
        document.head.innerHTML = '';
        const block = document.createElement('div');
        block.classList.add('marquee');
        const text = document.createElement('div');
        text.classList.add('text');
        const mf = buildCountdownField();
        text.append(mf);
        block.append(text);
        document.body.append(block);

        mf.dispatchEvent(new CustomEvent('mas:ready', { bubbles: true, composed: true }));
        await waitFor(() => block.querySelector('.timer-label'));

        // MAS re-resolves the field and replaces its content, taking the timer with it.
        block.querySelector('.countdown-timer').remove();
        const resentinel = document.createElement('a');
        resentinel.href = '#';
        resentinel.textContent = 'countdown-timer';
        mf.querySelector('[data-role="mas-field-content"]').append(resentinel);
        mf.dispatchEvent(new CustomEvent('mas:ready', { bubbles: true, composed: true }));

        const timer = await waitFor(() => block.querySelector('.countdown-timer'));
        expect(timer, 'timer rebuilt after re-render').to.exist;
        expect(block.querySelectorAll('.countdown-timer').length).to.equal(1);
      });
    });
  });

  describe('MEP Highlight M@S Content markers', () => {
    // Defensive clear — prior describes can leak async-hydrated <mas-field> nodes.
    beforeEach(() => { document.body.innerHTML = ''; });
    afterEach(() => { document.body.innerHTML = ''; });

    it('createInline stamps data-mas-block=inline and captures original href on the mas-field wrapper when mep.preview is on', async () => {
      setConfig({ codeRoot: '/libs', autoBlocks: [{}], mep: { preview: true } });
      const studioHref = 'https://mas.adobe.com/studio.html#content-type=merch-card&path=acom&query=9de46774-dafe-4f3e-badd-0cbeed37ea08&field=description';
      const a = document.createElement('a');
      a.href = studioHref;
      a.textContent = '[[my-card:description]]';
      const wrap = document.createElement('div');
      wrap.id = 'mep-inline-test-wrap';
      wrap.append(a);
      document.body.append(wrap);
      await init(a);
      const masField = wrap.querySelector('mas-field');
      expect(masField, 'mas-field should be created inside the test container').to.exist;
      expect(masField.dataset.masBlock).to.equal('inline');
      expect(mepMasStudioUrls.get(masField)).to.equal(studioHref);
    });

    it('createInline does NOT stamp data-mas-block or capture href when mep.preview is off', async () => {
      setConfig({ codeRoot: '/libs', autoBlocks: [{}] });
      const studioHref = 'https://mas.adobe.com/studio.html#content-type=merch-card&path=acom&query=9de46774-dafe-4f3e-badd-0cbeed37ea08&field=description';
      const a = document.createElement('a');
      a.href = studioHref;
      a.textContent = '[[my-card:description]]';
      const wrap = document.createElement('div');
      wrap.id = 'mep-inline-test-wrap-off';
      wrap.append(a);
      document.body.append(wrap);
      await init(a);
      const masField = wrap.querySelector('mas-field');
      expect(masField, 'mas-field should be created inside the test container').to.exist;
      expect(masField.dataset.masBlock).to.equal(undefined);
      expect(mepMasStudioUrls.get(masField)).to.equal(undefined);
    });
  });
});
