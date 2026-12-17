import { CheckoutWorkflowStep, Defaults, Log } from '@adobecom/mas-platform/web-components/dist/commerce.js';

import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { delay, waitFor } from '../../helpers/waitfor.js';

import { mepMasStudioUrls } from '../../../libs/blocks/merch/mas-mep-utils.js';
import merch, {
  PRICE_TEMPLATE_DISCOUNT,
  PRICE_TEMPLATE_OPTICAL,
  PRICE_TEMPLATE_STRIKETHROUGH,
  PRICE_TEMPLATE_ANNUAL,
  buildCta,
  getCheckoutContext,
  initService,
  loadMasComponent,
  polyfills,
  fetchCheckoutLinkConfigs,
  getCheckoutLinkConfig,
  getDownloadAction,
  getUpgradeAction,
  fetchEntitlements,
  getModalAction,
  getCommercePreloadUrl,
  getCheckoutAction,
  PRICE_TEMPLATE_REGULAR,
  getOptions,
  appendDexterParameters,
  getLocaleSettings,
  getMiloLocaleSettings,
  resolveCheckoutCountry,
  setCtaHash,
  openModal,
  PRICE_TEMPLATE_LEGAL,
  modalState,
  updateModalState,
  isFallbackStepUsed,
  getWorkflowStep,
  getMasComponentUrl,
  getMerchCardTemplateBundles,
  loadMerchCardWithTemplates,
  MERCH_CARD_TEMPLATE_BUNDLES,
  getMasLibsBaseUrl,
  getMasLibs,
  shouldHideStPriceLabels,
  isMasErrorEnv,
  createFragmentErrorEl,
  getAupModalHashCleanup,
  addAriaLabelToCta,
  AUP_SDK_READY_EVENT,
  waitForAupSdk,
  overrideOptions,
} from '../../../libs/blocks/merch/merch.js';
import { decorateCardCtasWithA11y, localizePreviewLinks } from '../../../libs/blocks/merch/autoblock.js';

import { mockFetch, unmockFetch, readMockText } from './mocks/fetch.js';
import { mockIms, unmockIms } from './mocks/ims.js';
import { createTag, setConfig, getConfig, notifyTargetReady, resetTargetReady } from '../../../libs/utils/utils.js';
import getUserEntitlements from '../../../libs/blocks/global-navigation/utilities/getUserEntitlements.js';

const CHECKOUT_LINK_CONFIGS = {
  data: [{
    PRODUCT_FAMILY: 'PHOTOSHOP',
    DOWNLOAD_TEXT: '',
    DOWNLOAD_URL: 'https://creativecloud.adobe.com/apps/download/photoshop',
    FREE_TRIAL_PATH: '/cc-shared/fragments/trial-modals/photoshop',
    BUY_NOW_PATH: '/cc-shared/fragments/buy-modals/photoshop',
    LOCALE: '',
  },
  {
    PRODUCT_FAMILY: 'ILLUSTRATOR',
    DOWNLOAD_TEXT: 'Download',
    DOWNLOAD_URL: 'https://creativecloud.adobe.com/apps/download/illustrator',
    FREE_TRIAL_PATH: 'https://www.adobe.com/mini-plans/illustrator.html?mid=ft&web=1',
    BUY_NOW_PATH: 'https://www.adobe.com/plans-fragments/modals/individual/modals-content-rich/illustrator/master.modal.html',
    LOCALE: '',
    CRM_HASH: 'crm-buy-illustrator',
    CRM_PATH: 'https://www.adobe.com/plans-fragments/modals/individual/crm/illustrator/master.modal.html',
  },
  {
    PRODUCT_FAMILY: 'PHOTOSHOP',
    DOWNLOAD_TEXT: '',
    DOWNLOAD_URL: 'https://creativecloud.adobe.com/fr/apps/download/photoshop?q=123',
    FREE_TRIAL_PATH: '❌',
    BUY_NOW_PATH: 'X',
    LOCALE: 'fr',
  },
  { PRODUCT_FAMILY: 'CC_ALL_APPS', DOWNLOAD_URL: 'https://creativecloud.adobe.com/apps/download', LOCALE: '' },
  { PRODUCT_FAMILY: 'ACROBAT', DOWNLOAD_URL: 'https://creativecloud.adobe.com/apps/download', LOCALE: '' },
  {
    PRODUCT_FAMILY: 'PREMIERE',
    DOWNLOAD_TEXT: 'Download',
    DOWNLOAD_URL: 'https://creativecloud.adobe.com/apps/download/premiere',
    FREE_TRIAL_PATH: '/test/blocks/merch/mocks/fragments/twp',
    BUY_NOW_PATH: '',
    LOCALE: '',
  },
  {
    PRODUCT_FAMILY: 'testPaCode',
    DOWNLOAD_TEXT: 'paCode',
  },
  {
    PRODUCT_FAMILY: 'testProductCode',
    DOWNLOAD_TEXT: 'productCode',
  },
  {
    PRODUCT_FAMILY: 'AUDITION',
    DOWNLOAD_TEXT: 'Download',
    DOWNLOAD_URL: 'https://creativecloud.adobe.com/apps/download/audition',
    FREE_TRIAL_PATH: 'https://www.adobe.com/mini-plans/audition.html?mid=ft&web=1',
    BUY_NOW_PATH: 'www.adobe.com/will/not/be/localized.html',
    LOCALE: '',
    CRM_HASH: 'crm-buy-audition',
    CRM_PATH: 'https://www.adobe.com/plans-fragments/modals/individual/crm/audition/master.modal.html',
  },
  {
    PRODUCT_FAMILY: 'CC_ALL_APPS_TEST',
    DOWNLOAD_TEXT: '',
    DOWNLOAD_URL: '',
    FREE_TRIAL_PATH: 'https://www.adobe.com/mini-plans/free_test.html?mid=ft&web=1',
    BUY_NOW_PATH: 'https://www.adobe.com/mini-plans/buy_test.html?web=1',
    LOCALE: '',
    CRM_HASH: 'crm-all-apps-test',
    CRM_PATH: 'https://www.adobe.com/individual/crm/master.modal.html | https://www.adobe.com/business/crm/master.modal.html?qs=1 | https://www.adobe.com/students/crm/master.modal.html',
  },
  {
    PRODUCT_FAMILY: 'ILLUSTRATOR+abc',
    DOWNLOAD_TEXT: 'Download',
    DOWNLOAD_URL: 'https://creativecloud.adobe.com/apps/download/illustrator',
    FREE_TRIAL_PATH: 'https://www.adobe.com/mini-plans/illustrator_abc.html?mid=ft&web=1',
    BUY_NOW_PATH: 'https://www.adobe.com/buy/mini-plans/illustrator_abc.html?mid=ft&web=1',
    LOCALE: '',
    CRM_HASH: 'crm-buy-illustrator-abc',
    CRM_PATH: 'https://www.adobe.com/plans-fragments/modals/individual/crm_abc/illustrator/master.modal.html',
  },
  ],
};

const config = {
  codeRoot: '/libs',
  env: { name: 'prod' },
  imsClientId: 'test_client_id',
  placeholders: { 'upgrade-now': 'Upgrade Now', download: 'Download' },
};

const updateSearch = ({ maslibs } = {}) => {
  const url = new URL(window.location);
  if (!maslibs) {
    url.searchParams.delete('maslibs');
  } else {
    url.searchParams.set('maslibs', maslibs);
  }
  window.history.pushState({}, '', url);
};

/**
 * utility function that tests Price spans against mock HTML
 *
 * @param {util} selector price span selector
 * @param {*} expectedAttributes { <attribute key in element dataset>:
 * <expected attribute value, UNDEF if should be undefined>}
 */
const validatePriceSpan = async (selector, expectedAttributes) => {
  const el = await merch(document.querySelector(selector));
  const { nodeName, dataset } = await el.onceSettled();
  expect(nodeName).to.equal('SPAN');
  Object.keys(expectedAttributes).forEach((key) => {
    const value = expectedAttributes[key];
    expect(dataset[key], ` ${key} should equal ${value}`).to.equal(value);
  });
  return el;
};

const SUBSCRIPTION_DATA_ALL_APPS_RAW_ELIGIBLE = [
  {
    change_plan_available: true,
    offer: { product_arrangement_v2: { family: 'CC_ALL_APPS' } },
  },
];

const SUBSCRIPTION_DATA_ARCH_RAW_ELIGIBLE = [
  {
    change_plan_available: true,
    offer: { product_code: 'ARCH', product_arrangement_v2: { family: 'ACROBAT' } },
  },
];

const SUBSCRIPTION_DATA_ACRO_RAW_ELIGIBLE = [
  {
    change_plan_available: true,
    offer: { product_code: 'ACRO', product_arrangement_v2: { family: 'ACROBAT' } },
  },
];

const SUBSCRIPTION_DATA_PHSP_RAW_ELIGIBLE = [
  {
    change_plan_available: true,
    offer: {
      offer_id: '5F2E4A8FD58D70C8860F51A4DE042E0C',
      product_arrangement_v2: { family: 'PHOTOSHOP' },
    },
  },
];

const PROD_DOMAINS = [
  'www.adobe.com',
  'www.stage.adobe.com',
  'helpx.adobe.com',
];

const createCtaInMerchCard = () => {
  const merchCard = document.createElement('merch-card');
  merchCard.setAttribute('name', 'photoshop');
  const el = document.createElement('a');
  merchCard.appendChild(el);
  return el;
};

const disable3in1 = () => {
  const meta = document.createElement('meta');
  meta.setAttribute('name', 'mas-ff-3in1');
  meta.setAttribute('content', 'off');
  document.querySelector('head').appendChild(meta);
};

describe('Merch Block', () => {
  let setCheckoutLinkConfigs;
  let setSubscriptionsData;

  after(async () => {
    delete window.lana;
    setCheckoutLinkConfigs();
    unmockFetch();
    unmockIms();
  });

  before(async () => {
    window.lana = { log: () => { } };
    document.head.innerHTML = await readMockText('/test/blocks/merch/mocks/head.html');
    document.body.innerHTML = await readMockText('/test/blocks/merch/mocks/body.html');
    ({ setCheckoutLinkConfigs, setSubscriptionsData } = await mockFetch());
    setCheckoutLinkConfigs(CHECKOUT_LINK_CONFIGS);
  });

  beforeEach(async () => {
    setConfig(config);
    await mockIms('CH');
    await initService(true);
    Log.reset();
    Log.use(Log.Plugins.quietFilter);
    fetchCheckoutLinkConfigs.promise = undefined;
    await fetchCheckoutLinkConfigs('http://localhost:3000/libs');
  });

  afterEach(() => {
    setSubscriptionsData();
    updateSearch();
  });

  it('fetches checkout configs before commerce loads and reuses them for checkout actions', async () => {
    const originalPolyfills = polyfills.promise;
    let releasePolyfills;
    polyfills.promise = new Promise((resolve) => { releasePolyfills = resolve; });
    const checkoutCalls = () => window.fetch.getCalls()
      .filter(({ args: [url] }) => url.endsWith('/commerce/checkout-link.json')).length;
    const beforeCalls = checkoutCalls();
    const servicePromise = initService(true);

    try {
      expect(checkoutCalls()).to.equal(beforeCalls + 1);
      const configsPromise = fetchCheckoutLinkConfigs.promise;
      expect(configsPromise).to.exist;
      expect(document.head.querySelector('mas-commerce-service')).to.not.exist;
      expect(await getCheckoutLinkConfig('PHOTOSHOP')).to.exist;
      expect(fetchCheckoutLinkConfigs.promise).to.equal(configsPromise);
      expect(checkoutCalls()).to.equal(beforeCalls + 1);
    } finally {
      releasePolyfills();
      await servicePromise;
      polyfills.promise = originalPolyfills;
    }
  });

  it('waits for the custom-elements polyfill before loading MAS components', async () => {
    const originalPolyfills = polyfills.promise;
    let releasePolyfills;
    polyfills.promise = new Promise((resolve) => { releasePolyfills = resolve; });
    const getElement = sinon.spy(customElements, 'get');
    const loaded = loadMasComponent('mas-commerce-service');

    try {
      await delay(0);
      expect(getElement.calledWith('mas-commerce-service')).to.be.false;
      releasePolyfills();
      await loaded;
      expect(getElement.calledWith('mas-commerce-service')).to.be.true;
    } finally {
      releasePolyfills();
      await loaded;
      getElement.restore();
      polyfills.promise = originalPolyfills;
    }
  });

  it('shares the pending custom-elements polyfill across concurrent callers', async () => {
    const originalPolyfills = polyfills.promise;
    const createElement = document.createElement.bind(document);
    const createElementStub = sinon.stub(document, 'createElement').callsFake((tag, options) => (
      tag === 'div' && options ? createElement(tag) : createElement(tag, options)
    ));
    const append = sinon.stub(document.head, 'append');
    polyfills.promise = undefined;

    try {
      const first = polyfills();
      const second = polyfills();
      expect(append.calledOnce).to.be.true;
      append.firstCall.args[0].dispatchEvent(new Event('load'));
      await Promise.all([first, second]);
    } finally {
      append.restore();
      createElementStub.restore();
      polyfills.promise = originalPolyfills;
    }
  });

  it('does not decorate merch with bad content', async () => {
    let el = document.querySelector('.bad-content');
    expect(await merch(el)).to.be.undefined;
    el = document.querySelector('.merch.bad-content');
    expect(await merch(el)).to.be.null;
  });

  describe('aup-select', () => {
    const setMeta = (content) => {
      document.head.querySelector('meta[name="aup-select"]')?.remove();
      if (content) document.head.append(createTag('meta', { name: 'aup-select', content }));
    };
    const targetReady = async () => {
      notifyTargetReady();
      await delay(0);
    };

    beforeEach(() => { resetTargetReady(); });

    afterEach(async () => {
      setMeta(null);
      resetTargetReady();
      await initService(true);
    });

    it('sets aup-select on the service when the value is already available', async () => {
      setMeta('on');
      const service = await initService(true);
      expect(service.getAttribute('aup-select')).to.equal('on');
    });

    it('sets aup-select once target is ready', async () => {
      const service = await initService(true);
      expect(service.hasAttribute('aup-select')).to.be.false;
      setMeta('on');
      await targetReady();
      expect(service.getAttribute('aup-select')).to.equal('on');
    });

    it('removes aup-select it set when target turns it off', async () => {
      setMeta('on');
      const service = await initService(true);
      setMeta('off');
      await targetReady();
      expect(service.hasAttribute('aup-select')).to.be.false;
    });

    it('keeps aup-select passed in by the caller', async () => {
      const service = await initService(true, { 'aup-select': 'on' });
      await targetReady();
      expect(service.getAttribute('aup-select')).to.equal('on');
    });

    it('only updates once target is ready', async () => {
      setMeta('on');
      const service = await initService(true);
      setMeta('off');
      await delay(0);
      expect(service.getAttribute('aup-select')).to.equal('on');
      await targetReady();
      expect(service.hasAttribute('aup-select')).to.be.false;
    });

    it('stops updating a replaced service', async () => {
      const oldService = await initService(true);
      const newService = await initService(true);
      setMeta('on');
      await targetReady();
      expect(oldService.hasAttribute('aup-select')).to.be.false;
      expect(newService.getAttribute('aup-select')).to.equal('on');
    });

    describe('AUP SDK', () => {
      let previousSdk;
      let sdk;

      beforeEach(() => {
        previousSdk = window.aupsdk;
        sdk = { getOrchestratorContext: () => {}, updateConfig: sinon.stub().resolves() };
        window.aupsdk = sdk;
      });

      afterEach(() => { window.aupsdk = previousSdk; });

      const features = () => sdk.updateConfig.lastCall?.args[0].miniAppContext.features;

      it('loads the SDK when target turns aup-select on', async () => {
        await initService(true);
        setMeta('on');
        expect(sdk.updateConfig.called).to.be.false;
        await targetReady();
        await waitFor(() => sdk.updateConfig.called);
        expect(features()).to.include('tmp_aupsdk_ucv3_in_iframe');
      });
    });
  });

  describe('locale settings', () => {
    it('should map correct commerce locale depending on locale config', async () => {
      [
        { prefix: '/ar', expectedLocale: 'es_AR' },
        { prefix: '/africa', expectedLocale: 'en_MU' },
        { prefix: '', expectedLocale: 'en_US' },
        { prefix: '/ae_ar', expectedLocale: 'ar_AE' },
        { prefix: '/langstore/en', expectedLocale: 'en_US' },
        { prefix: '/langstore/es', expectedLocale: 'es_ES' },
        { prefix: '/langstore/de', expectedLocale: 'de_DE' },
        { prefix: '/langstore/id', expectedLocale: 'id_ID' },
        { prefix: '/langstore/hi', expectedLocale: 'hi_IN' },
        { prefix: '/langstore/ar', expectedLocale: 'ar_DZ' },
        { prefix: '/langstore/nb', expectedLocale: 'nb_NO' },
        { prefix: '/langstore/zh-hant', expectedLocale: 'zh-hant_TW' },
        { prefix: '/langstore/el', expectedLocale: 'el_GR' },
        { prefix: '/langstore/uk', expectedLocale: 'uk_UA' },
        { prefix: '/langstore/es-419', expectedLocale: 'es-419_ES' },
        { prefix: '/pr', expectedLocale: 'es_PR' },
      ].forEach(({ prefix, expectedLocale }) => {
        const computedLocale = getMiloLocaleSettings({ prefix })?.locale;
        expect(computedLocale).to.equal(expectedLocale);
      });
    });

    it('should use es_PR, es, US for Puerto Rico path', () => {
      const s = getMiloLocaleSettings({ prefix: '/pr' });
      expect(s.locale).to.equal('es_PR');
      expect(s.language).to.equal('es');
      expect(s.country).to.equal('US');
    });

    [
      { prefix: '/el', language: 'el', country: 'GR', locale: 'el_GR', market: 'CY' },
      { prefix: '/zh-hant', language: 'zh', country: 'TW', locale: 'zh_TW', market: 'MO' },
    ].forEach(({ prefix, language, country, locale, market }) => {
      it(`should use the commerce language and default market for ${prefix}`, () => {
        expect(getMiloLocaleSettings({ prefix })).to.deep.equal({ language, country, locale });
      });

      it(`should preserve the ${prefix} language and locale for expansion markets`, async () => {
        const previousCountry = sessionStorage.getItem('akamai');
        const geoDetectionMeta = createTag('meta', { name: 'mas-geo-detection', content: 'on' });
        sessionStorage.setItem('akamai', market);
        document.head.append(geoDetectionMeta);
        try {
          const settings = await getLocaleSettings({ prefix });
          expect(settings).to.deep.equal({ language, country: market, locale });
        } finally {
          if (previousCountry === null) sessionStorage.removeItem('akamai');
          else sessionStorage.setItem('akamai', previousCountry);
          geoDetectionMeta.remove();
        }
      });
    });

    it('should use geo locale for lang-first sites', async () => {
      sessionStorage.setItem('akamai', 'ES');
      const geoDetectionMeta = document.createElement('meta');
      geoDetectionMeta.setAttribute('name', 'mas-geo-detection');
      geoDetectionMeta.setAttribute('content', 'on');
      document.head.append(geoDetectionMeta);
      const data = [
        { prefix: '/ar', expectedLocale: 'es_AR', expectedCountry: 'ES' },
        { prefix: '/africa', expectedLocale: 'en_MU', expectedCountry: 'ES' },
        { prefix: '', expectedLocale: 'en_US', expectedCountry: 'ES' },
        { prefix: '/ae_ar', expectedLocale: 'ar_AE', expectedCountry: 'ES' },
        { prefix: '/langstore/en', expectedLocale: 'en_US', expectedCountry: 'ES' },
        { prefix: '/langstore/es', expectedLocale: 'es_ES', expectedCountry: 'ES' },
        { prefix: '/langstore/de', expectedLocale: 'de_DE', expectedCountry: 'ES' },
        { prefix: '/langstore/id', expectedLocale: 'id_ID', expectedCountry: 'ES' },
        { prefix: '/langstore/hi', expectedLocale: 'hi_IN', expectedCountry: 'ES' },
        { prefix: '/langstore/ar', expectedLocale: 'ar_DZ', expectedCountry: 'ES' },
        { prefix: '/langstore/nb', expectedLocale: 'nb_NO', expectedCountry: 'ES' },
        { prefix: '/langstore/zh-hant', expectedLocale: 'zh-hant_TW', expectedCountry: 'ES' },
        { prefix: '/langstore/el', expectedLocale: 'el_GR', expectedCountry: 'ES' },
        { prefix: '/langstore/uk', expectedLocale: 'uk_UA', expectedCountry: 'ES' },
        { prefix: '/langstore/es-419', expectedLocale: 'es-419_ES', expectedCountry: 'ES' },
      ];
      for (const { prefix, expectedLocale, expectedCountry } of data) {
        const settings = await getLocaleSettings({ prefix });
        expect(settings?.locale).to.equal(expectedLocale);
        expect(settings?.country).to.equal(expectedCountry);
      }
      sessionStorage.removeItem('akamai');
      geoDetectionMeta.remove();
    });
  });

  describe('Prices', () => {
    it('renders merch link to price without term (new)', async () => {
      await validatePriceSpan('.merch.price.hide-term', { displayRecurrence: 'false' });
    });

    it('renders merch link to price with term', async () => {
      await validatePriceSpan('.merch.price.term', { displayRecurrence: undefined });
    });

    it('renders merch link to price with term and seat', async () => {
      await validatePriceSpan('.merch.price.seat', { displayPerUnit: 'true' });
    });

    it('renders merch link to price with term and tax', async () => {
      await validatePriceSpan('.merch.price.tax', { displayTax: 'true' });
    });

    it('renders merch link to price with term, seat and tax', async () => {
      await validatePriceSpan('.merch.price.seat.tax', { displayTax: 'true' });
    });

    it('renders merch link to strikethrough price with term, seat and tax', async () => {
      await validatePriceSpan('.merch.price.strikethrough', { template: PRICE_TEMPLATE_STRIKETHROUGH });
    });

    it('renders merch link to optical price with term, seat and tax', async () => {
      await validatePriceSpan('.merch.price.optical', { template: PRICE_TEMPLATE_OPTICAL });
    });

    it('renders merch link to discount price', async () => {
      await validatePriceSpan('.merch.price.discount', { template: PRICE_TEMPLATE_DISCOUNT });
    });

    it('renders merch link to annual price', async () => {
      await validatePriceSpan('.merch.price.annual', { template: PRICE_TEMPLATE_ANNUAL });
    });

    it('renders merch link to the regular price if template is invalid', async () => {
      await validatePriceSpan('.merch.price.invalid', { template: PRICE_TEMPLATE_REGULAR });
    });

    it('renders merch link to tax exclusive price with tax exclusive attribute', async () => {
      await validatePriceSpan('.merch.price.tax-exclusive', { forceTaxExclusive: 'true' });
    });

    it('renders merch link to GB price', async () => {
      const el = await validatePriceSpan('.merch.price.gb', {});
      expect(/£/.test(el.textContent)).to.be.true;
    });

    it('MEP Highlight M@S: stamps data-mas-block=ost and captures original /tools/ost href when mep.preview is on', async () => {
      setConfig({ ...config, mep: { preview: true } });
      // Earlier tests consume the canned mock anchors via replaceWith; build
      // a fresh link in a scoped container.
      const wrap = createTag('div', { id: 'mep-ost-test-wrap', class: 'merch-mep-ost-test' });
      const link = createTag(
        'a',
        { class: 'merch price', href: '/tools/ost?osi=03&type=price&term=false' },
        'Price - MEP Test',
      );
      wrap.append(link);
      document.body.append(wrap);
      const originalHref = link.href;
      expect(originalHref).to.include('/tools/ost?');
      const renderedEl = await merch(link);
      await renderedEl.onceSettled();
      expect(renderedEl.dataset.masBlock).to.equal('ost');
      const captured = mepMasStudioUrls.get(renderedEl);
      expect(captured).to.equal(originalHref);
      expect(captured).to.include('osi=03');
      expect(captured).to.include('type=price');
      expect(captured).to.include('term=false');
      wrap.remove();
    });

    it('MEP Highlight M@S: does NOT stamp data-mas-block or capture href when mep.preview is off', async () => {
      // beforeEach calls setConfig(config) with no mep.preview.
      const wrap = createTag('div', { id: 'mep-ost-test-wrap-off', class: 'merch-mep-ost-test-off' });
      const link = createTag(
        'a',
        { class: 'merch price', href: '/tools/ost?osi=03&type=price&term=false' },
        'Price - MEP Test',
      );
      wrap.append(link);
      document.body.append(wrap);
      const renderedEl = await merch(link);
      await renderedEl.onceSettled();
      expect(renderedEl.dataset.masBlock).to.equal(undefined);
      expect(mepMasStudioUrls.get(renderedEl)).to.equal(undefined);
      wrap.remove();
    });

    it('should hide ST price labels with promo price right after', async () => {
      const div = document.createElement('div');
      const elementST = document.createElement('a');
      elementST.setAttribute('href', 'https://milo.adobe.com/tools/ost?osi=xxx&type=strikethrough');
      elementST.setAttribute('class', 'my-price');
      div.append(elementST);
      const element = document.createElement('a');
      element.setAttribute('href', 'https://milo.adobe.com/tools/ost?osi=xxx&type=price');
      div.append(element);
      document.body.appendChild(div);
      const hide = await shouldHideStPriceLabels(document.body.querySelector('.my-price'));
      expect(hide).to.be.true;
    });

    it('should hide ST price labels with promo price right after and character between', async () => {
      const div = document.createElement('div');
      const elementST = document.createElement('a');
      elementST.setAttribute('href', 'https://milo.adobe.com/tools/ost?osi=xxx&type=strikethrough');
      elementST.setAttribute('class', 'my-price2');
      div.append(elementST);
      const text = document.createTextNode('* ');
      div.append(text);
      const element = document.createElement('a');
      element.setAttribute('href', 'https://milo.adobe.com/tools/ost?osi=xxx&type=price');
      div.append(element);
      document.body.appendChild(div);
      const hide = await shouldHideStPriceLabels(document.body.querySelector('.my-price2'));
      expect(hide).to.be.true;
    });

    it('should not hide ST price labels without promo price', async () => {
      const div = document.createElement('div');
      const elementST = document.createElement('a');
      elementST.setAttribute('href', 'https://milo.adobe.com/tools/ost?osi=xxx&type=strikethrough');
      elementST.setAttribute('class', 'my-price3');
      div.append(elementST);
      document.body.appendChild(div);
      const hide = await shouldHideStPriceLabels(document.body.querySelector('.my-price3'));
      expect(hide).to.be.false;
    });

    it('should not hide ST price labels without promo price right after', async () => {
      const div = document.createElement('div');
      const elementST = document.createElement('a');
      elementST.setAttribute('href', 'https://milo.adobe.com/tools/ost?osi=xxx&type=strikethrough');
      elementST.setAttribute('class', 'my-price4');
      div.append(elementST);
      const elementI = document.createElement('i');
      div.append(elementI);
      const element = document.createElement('a');
      element.setAttribute('href', 'https://milo.adobe.com/tools/ost?osi=xxx&type=price');
      div.append(element);
      document.body.appendChild(div);
      const hide = await shouldHideStPriceLabels(document.body.querySelector('.my-price4'));
      expect(hide).to.be.false;
    });
    it('should not hide ST price labels with some link right after', async () => {
      const div = document.createElement('div');
      const elementST = document.createElement('a');
      elementST.setAttribute('href', 'https://milo.adobe.com/tools/ost?osi=xxx&type=strikethrough');
      elementST.setAttribute('class', 'my-price4');
      div.append(elementST);
      const elementI = document.createElement('i');
      div.append(elementI);
      const element = document.createElement('a');
      element.setAttribute('href', 'https://www.adobe.com/plans');
      div.append(element);
      document.body.appendChild(div);
      const hide = await shouldHideStPriceLabels(document.body.querySelector('.my-price4'));
      expect(hide).to.be.false;
    });
  });

  describe('Promo Prices', () => {
    it('renders merch link to promo price with discount', async () => {
      await validatePriceSpan('.merch.price.oldprice', { promotionCode: undefined });
    });

    it('renders merch link to promo price without discount', async () => {
      await validatePriceSpan('.merch.strikethrough.oldprice', {
        template: PRICE_TEMPLATE_STRIKETHROUGH,
        promotionCode: undefined,
      });
    });

    it('renders merch link to promo price with discount', async () => {
      await validatePriceSpan('.merch.price.promo', { promotionCode: 'nicopromo' });
    });

    it('renders merch link to full promo price', async () => {
      await validatePriceSpan('.merch.price.promo', { promotionCode: 'nicopromo' });
    });
  });

  describe('Promo Prices in a fragment', () => {
    it('renders merch link to promo price with discount', async () => {
      await validatePriceSpan('.fragment .merch.price.oldprice', { promotionCode: undefined });
    });

    it('renders merch link to promo price without discount', async () => {
      await validatePriceSpan('.fragment .merch.strikethrough.oldprice', {
        template: PRICE_TEMPLATE_STRIKETHROUGH,
        promotionCode: undefined,
      });
    });

    it('renders merch link to promo price with discount', async () => {
      await validatePriceSpan('.fragment .merch.price.promo', { promotionCode: 'nicopromo' });
    });

    it('renders merch link to full promo price', async () => {
      await validatePriceSpan('.fragment .merch.price.promo', { promotionCode: 'nicopromo' });
    });
  });

  describe('Prices: legal template', () => {
    it('renders merch link with legal template', async () => {
      const el = await validatePriceSpan('.merch.price.legal', { template: PRICE_TEMPLATE_LEGAL });
      expect(el.textContent).to.equal('per licenseAnnual, billed monthly');
    });
  });

  describe('CTAs A11Y', () => {
    it('decorate card ctas with aria label', async () => {
      const cards = document.querySelectorAll('.cards merch-card');
      cards.forEach(async (card) => {
        const el = await merch(card.querySelector('.merch.cta'));
        await el?.onceSettled();
        card.checkReady = () => Promise.resolve(true);
        decorateCardCtasWithA11y(card, true);
      });
      await delay(100);
      expect(cards[0].querySelector('a').getAttribute('aria-label')).to.equal('CTA1 Buy Now - PHSP - INDIVIDUAL');
      expect(cards[1].querySelector('a').getAttribute('aria-label')).to.equal('CTA2 Buy Now - PHSP - INDIVIDUAL');
      expect(cards[2].querySelector('a').getAttribute('aria-label')).to.equal('CTA3 Buy Now - Product three');
      expect(cards[3].querySelector('a').getAttribute('aria-label')).to.equal('CTA4 Buy Now');
    });

    describe('geo-ip product label', () => {
      let langfirstMeta;

      const setup = ({ lingo, country }) => {
        setConfig({
          ...config,
          placeholders: { CCSN: 'Creative Cloud Pro', EDU: 'Students and teachers' },
        });
        // mockFetch builds a URL from its argument, so the root must be absolute.
        getConfig().locale.contentRoot = `${window.location.origin}/test/blocks/merch/mocks`;
        if (lingo) {
          langfirstMeta = createTag('meta', { name: 'langfirst', content: 'on' });
          document.head.appendChild(langfirstMeta);
        }
        if (country) sessionStorage.setItem('akamai', country);
      };

      const getLabel = async (productCode) => {
        const attrs = {};
        await addAriaLabelToCta({
          value: [{ productArrangement: { productCode } }],
          marketSegment: 'EDU',
          textContent: 'Buy now',
          setAttribute: (name, value) => { attrs[name] = value; },
        });
        return attrs['aria-label'];
      };

      afterEach(() => {
        langfirstMeta?.remove();
        langfirstMeta = undefined;
        sessionStorage.removeItem('akamai');
      });

      it('keeps the placeholders.json label when lingo is off', async () => {
        setup({ lingo: false, country: 'KR' });
        expect(await getLabel('CCSN')).to.equal('Buy now - Creative Cloud Pro - Students and teachers');
      });

      it('uses the geo-ip sheet label for KR when lingo is on', async () => {
        setup({ lingo: true, country: 'KR' });
        expect(await getLabel('CCSN')).to.equal('Buy now - Creative Cloud All Apps - Students and teachers');
      });

      it('falls back to the placeholders.json label when the sheet has no matching row', async () => {
        setup({ lingo: true, country: 'KR' });
        expect(await getLabel('PHSP')).to.equal('Buy now - PHSP - Students and teachers');
      });

      it('falls back to the placeholders.json label for a country other than KR', async () => {
        setup({ lingo: true, country: 'US' });
        expect(await getLabel('CCSN')).to.equal('Buy now - Creative Cloud Pro - Students and teachers');
      });
    });
  });

  describe('CTAs', () => {
    it('renders merch link to CTA, default values', async () => {
      const el = await merch(document.querySelector('.merch.cta'));
      const { dataset, href, nodeName, textContent } = await el.onceSettled();
      const url = new URL(href);
      expect(nodeName).to.equal('A');
      expect(textContent).to.equal('Buy Now');
      expect(el.getAttribute('is')).to.equal('checkout-link');
      expect(dataset.promotionCode).to.equal(undefined);
      expect(dataset.checkoutWorkflowStep).to.equal(Defaults.checkoutWorkflowStep);
      expect(dataset.checkoutMarketSegment).to.equal(undefined);
      expect(url.searchParams.get('cli')).to.equal(Defaults.checkoutClientId);
    });

    it('renders merch link to CTA, config values', async () => {
      setConfig({
        ...config,
        commerce: { ...config.commerce, checkoutClientId: 'dc' },
      });
      mockIms();
      await initService(true);
      const el = await merch(document.querySelector('.merch.cta.config'));
      const { dataset, href, nodeName, textContent } = await el.onceSettled();
      const url = new URL(href);
      expect(nodeName).to.equal('A');
      expect(textContent).to.equal('Buy Now');
      expect(el.getAttribute('is')).to.equal('checkout-link');
      expect(dataset.promotionCode).to.equal(undefined);
      expect(dataset.checkoutWorkflowStep).to.equal(Defaults.checkoutWorkflowStep);
      expect(dataset.checkoutMarketSegment).to.equal(undefined);
      expect(url.searchParams.get('cli')).to.equal('dc');
    });

    it('renders merch link to CTA, metadata values', async () => {
      const metadata = createTag('meta', { name: 'checkout-workflow-step', content: CheckoutWorkflowStep.SEGMENTATION });
      document.head.appendChild(metadata);
      await initService(true);
      const el = await merch(document.querySelector(
        '.merch.cta.metadata',
      ));
      const { dataset, href, nodeName, textContent } = await el.onceSettled();
      const url = new URL(href);
      expect(nodeName).to.equal('A');
      expect(textContent).to.equal('Buy Now');
      expect(el.getAttribute('is')).to.equal('checkout-link');
      expect(dataset.promotionCode).to.equal(undefined);
      expect(dataset.checkoutWorkflowStep).to.equal(CheckoutWorkflowStep.SEGMENTATION);
      expect(dataset.checkoutMarketSegment).to.equal(undefined);
      expect(url.searchParams.get('cli')).to.equal(Defaults.checkoutClientId);
      document.head.removeChild(metadata);
    });

    it('renders merch link to cta for GB locale', async () => {
      await mockIms();
      await initService();
      const el = await merch(document.querySelector(
        '.merch.cta.gb',
      ));
      const { nodeName, href } = await el.onceSettled();
      expect(nodeName).to.equal('A');
      expect(el.getAttribute('is')).to.equal('checkout-link');
      expect(/49133266E474B3E6EE5D1CB98B95B824/.test(href)).to.be.true;
    });

    it('renders merch link to cta with empty promo', async () => {
      const el = await merch(document.querySelector(
        '.merch.cta.nopromo',
      ));
      const { nodeName, dataset } = await el.onceSettled();
      expect(nodeName).to.equal('A');
      expect(el.getAttribute('is')).to.equal('checkout-link');
      expect(dataset.promotionCode).to.equal(undefined);
    });

    it('renders merch link to cta with empty promo in a fragment', async () => {
      const el = await merch(document.querySelector(
        '.fragment .merch.cta.nopromo',
      ));
      const { nodeName, dataset } = await el.onceSettled();
      expect(nodeName).to.equal('A');
      expect(el.getAttribute('is')).to.equal('checkout-link');
      expect(dataset.promotionCode).to.equal(undefined);
    });

    it('renders merch link to promo cta with discount', async () => {
      const el = await merch(document.querySelector(
        '.merch.cta.promo',
      ));
      const { nodeName, dataset } = await el.onceSettled();
      expect(nodeName).to.equal('A');
      expect(el.getAttribute('is')).to.equal('checkout-link');
      expect(dataset.promotionCode).to.equal('nicopromo');
    });

    it('renders merch link to promo cta with discount in a fragment', async () => {
      const el = await merch(document.querySelector(
        '.fragment .merch.cta.promo',
      ));
      const { nodeName, dataset } = await el.onceSettled();
      expect(nodeName).to.equal('A');
      expect(el.getAttribute('is')).to.equal('checkout-link');
      expect(dataset.promotionCode).to.equal('nicopromo');
    });

    it('adds ims country to checkout link', async () => {
      await mockIms('CH');
      await initService();
      const el = await merch(document.querySelector(
        '.merch.cta.ims',
      ));
      const { dataset } = await el.onceSettled();
      expect(dataset.imsCountry).to.equal('CH');
    });

    it('renders blue CTAs', async () => {
      const els = await Promise.all([...document.querySelectorAll(
        '.merch.cta.strong',
      )].map(merch));
      expect(els.length).to.equal(2);
      els.forEach((el) => {
        expect(el.classList.contains('blue')).to.be.true;
      });
    });

    it('should not add button classes to cta if href includes "#_tcl"', async () => {
      const el = await merch(document.querySelector(
        '.merch.text.link',
      ));
      const { href, textContent } = await el.onceSettled();
      expect(href.includes('#_tcl')).to.be.false;
      expect(textContent).to.equal('40% off');
      expect(el.getAttribute('is')).to.equal('checkout-link');
      expect(el.classList.contains('con-button')).to.be.false;
      expect(el.classList.contains('button-l')).to.be.false;
      expect(el.classList.contains('blue')).to.be.false;
    });

    it('renders large CTA inside a marquee', async () => {
      const el = await merch(document.querySelector(
        '.merch.cta.inside-marquee',
      ));
      const { classList } = await el.onceSettled();
      expect(classList.contains('button-l')).to.be.true;
    });

    it('extracts and applies a custom button fill class from URL hash', async () => {
      const el = await merch(document.querySelector(
        '.merch.cta.fill',
      ));
      const { classList } = await el.onceSettled();
      expect(classList.contains('fill')).to.be.true;
      expect(classList.contains('con-button')).to.be.true;
    });

    it('handles hyphenated custom button classes correctly', async () => {
      const el = await merch(document.querySelector(
        '.merch.cta.custom-hyphenated',
      ));
      const { classList } = await el.onceSettled();
      expect(classList.contains('my-custom-style')).to.be.true;
      expect(classList.contains('con-button')).to.be.true;
    });

    it('ignores invalid custom button class format', async () => {
      const el = await merch(document.querySelector(
        '.merch.cta.custom-invalid',
      ));
      const { classList } = await el.onceSettled();
      expect(classList.contains('123invalid')).to.be.false;
      expect(classList.contains('con-button')).to.be.true;
    });

    it('does not apply unexpected custom classes when no custom hash parameter exist', async () => {
      const el = await merch(document.querySelector(
        '.merch.cta.primary',
      ));
      const { classList } = await el.onceSettled();
      expect(classList.contains('fill')).to.be.false;

      expect(classList.contains('con-button')).to.be.true;
    });

    it('sets target _blank if target is _blank', async () => {
      const el = await merch(document.querySelector(
        '.merch.cta.blank',
      ));
      await el.onceSettled();
      expect(el.getAttribute('target')).to.equal('_blank');
    });
  });

  describe('function "getCheckoutContext"', () => {
    it('returns null if context params do not have osi', async () => {
      const el = document.createElement('a');
      const params = new URLSearchParams();
      expect(await getCheckoutContext(el, params)).to.be.null;
    });

    it('keeps Genuine NC params in extraOptions', async () => {
      const el = document.createElement('a');
      const params = new URLSearchParams('osi=abc&type=checkoutUrl&closeWindow=1&openBrowser=1&static=0&takeAction=1&exitApp=1');
      const context = await getCheckoutContext(el, params);
      expect(JSON.parse(context.extraOptions)).to.deep.equal({ closeWindow: '1', openBrowser: '1', static: '0', takeAction: '1', exitApp: '1' });
    });

    it('forwards only the authored Genuine NC params', async () => {
      const el = document.createElement('a');
      const params = new URLSearchParams('osi=abc&type=checkoutUrl&static=0&exitApp=1');
      const context = await getCheckoutContext(el, params);
      expect(JSON.parse(context.extraOptions)).to.deep.equal({ static: '0', exitApp: '1' });
    });

    it('drops unlisted params and keeps allowed ones', async () => {
      const el = document.createElement('a');
      const params = new URLSearchParams('osi=abc&type=checkoutUrl&foo=bar&promoid=test');
      const extra = JSON.parse((await getCheckoutContext(el, params)).extraOptions);
      expect(extra.foo).to.be.undefined;
      expect(extra.promoid).to.equal('test');
    });
  });

  describe('function "buildCta"', () => {
    it('returns null if context params do not have osi', async () => {
      const el = document.createElement('a');
      const params = new URLSearchParams();
      expect(await buildCta(el, params)).to.be.null;
    });

    it('returns cta node with the correct custom class name', async () => {
      const el = document.createElement('a');
      el.setAttribute('href', '/tools/ost?osi=29&type=checkoutUrl#_button-fill');
      const params = new URLSearchParams({ osi: '123' });
      const result = await buildCta(el, params);
      expect(result).to.not.be.null;
      expect(result.classList.contains('fill')).to.be.true;
    });

    it('returns cta node ignoring invalid hash format', async () => {
      const el = document.createElement('a');
      el.setAttribute('href', '/tools/ost?osi=29&type=checkoutUrl#_button-123fill');
      const params = new URLSearchParams({ osi: '123' });
      const result = await buildCta(el, params);
      expect(result).to.not.be.null;
      expect(result.classList.contains('123fill')).not.to.be.true;
    });

    it('returns cta node without unexpected custom class', async () => {
      const el = document.createElement('a');
      el.setAttribute('href', '/tools/ost?osi=29&type=checkoutUrl');
      const params = new URLSearchParams({ osi: '123' });
      const result = await buildCta(el, params);
      expect(result).to.not.be.null;
      expect(result.classList.contains('fill')).not.to.be.true;
      expect(result.classList.contains('con-button')).to.be.true;
    });

    it('pins data-ims-country to the validated market country when mas-geo-detection is on', async () => {
      const geoDetectionMeta = document.createElement('meta');
      geoDetectionMeta.setAttribute('name', 'mas-geo-detection');
      geoDetectionMeta.setAttribute('content', 'on');
      document.head.append(geoDetectionMeta);
      sessionStorage.setItem('akamai', 'US');
      getConfig().marketsConfig = { data: [{ prefix: '', defaultMarket: 'us', supportedRegions: 'us' }] };
      try {
        const service = await initService(true);
        const el = document.createElement('a');
        el.setAttribute('href', '/tools/ost?osi=29&type=checkoutUrl');
        const params = new URLSearchParams({ osi: '123' });
        const result = await buildCta(el, params);
        // Signed-in IMS profile in this suite is mocked to 'CH' (see beforeEach), which must
        // not leak into the checkout link when geo-detection already validated a country.
        expect(result.dataset.imsCountry).to.equal(service.settings.country);
        expect(result.dataset.imsCountry).to.not.equal('CH');
      } finally {
        geoDetectionMeta.remove();
        sessionStorage.removeItem('akamai');
        delete getConfig().marketsConfig;
      }
    });

    [
      { akamai: 'AU', expectedCountry: 'AU', expectedLocale: 'en_GB' },
      { akamai: 'IN', expectedCountry: 'IN', expectedLocale: 'en_GB' },
    ].forEach(({ akamai, expectedCountry, expectedLocale }) => {
      it(`sends locale ${expectedLocale} while keeping country ${expectedCountry} for validated market ${akamai} on the EN site`, async () => {
        const geoDetectionMeta = createTag('meta', { name: 'mas-geo-detection', content: 'on' });
        document.head.append(geoDetectionMeta);
        sessionStorage.setItem('akamai', akamai);
        getConfig().marketsConfig = { data: [{ prefix: '', defaultMarket: 'us', supportedRegions: 'us,au,in,gb,fr' }] };
        try {
          const service = await initService(true);
          expect(service.settings.country).to.equal(expectedCountry);
          expect(service.settings.locale).to.equal(expectedLocale);
        } finally {
          geoDetectionMeta.remove();
          sessionStorage.removeItem('akamai');
          delete getConfig().marketsConfig;
        }
      });
    });

    [
      { prefix: 'br', ietf: 'pt-BR', market: 'PT', expectedLocale: 'pt_PT', expectedCountry: null },
      { prefix: 'br', ietf: 'pt-BR', market: 'BR', expectedLocale: 'pt_BR', expectedCountry: 'BR' },
      { prefix: 'pt', ietf: 'pt-PT', market: 'PT', expectedLocale: 'pt_PT', expectedCountry: 'PT' },
    ].forEach(({ prefix, ietf, market, expectedLocale, expectedCountry }) => {
      it(`uses ${expectedLocale} with country ${expectedCountry} for the /${prefix} page and validated market ${market}`, async () => {
        setConfig({ ...config, pathname: `/${prefix}/test.html`, locales: { [prefix]: { ietf } } });
        const geoDetectionMeta = createTag('meta', { name: 'mas-geo-detection', content: 'on' });
        document.head.append(geoDetectionMeta);
        sessionStorage.setItem('akamai', market);
        getConfig().marketsConfig = { data: [{ prefix, defaultMarket: prefix, supportedRegions: 'br,pt' }] };
        try {
          const service = await initService(true);
          expect(service.settings.language).to.equal('pt');
          expect(service.settings.locale).to.equal(expectedLocale);
          expect(service.getAttribute('country')).to.equal(expectedCountry);
        } finally {
          geoDetectionMeta.remove();
          sessionStorage.removeItem('akamai');
          delete getConfig().marketsConfig;
          setConfig(config);
        }
      });
    });

    it('resolves en_US to en_GB without a country for validated market GB', async () => {
      const geoDetectionMeta = createTag('meta', { name: 'mas-geo-detection', content: 'on' });
      document.head.append(geoDetectionMeta);
      sessionStorage.setItem('akamai', 'GB');
      getConfig().marketsConfig = { data: [{ prefix: '', defaultMarket: 'us', supportedRegions: 'us,au,in,gb,fr' }] };
      try {
        const service = await initService(true);
        expect(service.settings.locale).to.equal('en_GB');
        // en_GB already resolves the GB market; no explicit country must be stamped.
        expect(service.getAttribute('country')).to.be.null;
      } finally {
        geoDetectionMeta.remove();
        sessionStorage.removeItem('akamai');
        delete getConfig().marketsConfig;
      }
    });

    it('keeps native en_GB/GB for the /uk page when the validated market is GB', async () => {
      setConfig({ ...config, pathname: '/uk/test.html', locales: { uk: { ietf: 'en-GB' } } });
      const geoDetectionMeta = createTag('meta', { name: 'mas-geo-detection', content: 'on' });
      document.head.append(geoDetectionMeta);
      sessionStorage.setItem('akamai', 'GB');
      getConfig().marketsConfig = { data: [{ prefix: '', defaultMarket: 'us', supportedRegions: 'us,au,in,gb,fr' }] };
      try {
        const service = await initService(true);
        // The dedicated GB site already serves en_GB natively; the fallback must not alter it.
        expect(service.settings.locale).to.equal('en_GB');
        expect(service.settings.country).to.equal('GB');
      } finally {
        geoDetectionMeta.remove();
        sessionStorage.removeItem('akamai');
        delete getConfig().marketsConfig;
        setConfig(config);
      }
    });

    it('keeps native en_AU/AU for the /au page when the validated market is AU', async () => {
      setConfig({ ...config, pathname: '/au/test.html', locales: { au: { ietf: 'en-AU' } } });
      const geoDetectionMeta = createTag('meta', { name: 'mas-geo-detection', content: 'on' });
      document.head.append(geoDetectionMeta);
      sessionStorage.setItem('akamai', 'AU');
      getConfig().marketsConfig = { data: [{ prefix: '', defaultMarket: 'us', supportedRegions: 'us,au,in,gb,fr' }] };
      try {
        const service = await initService(true);
        // The dedicated AU site must not fall back to the Global-EN (en_GB) catalog.
        expect(service.settings.locale).to.equal('en_AU');
        expect(service.settings.country).to.equal('AU');
      } finally {
        geoDetectionMeta.remove();
        sessionStorage.removeItem('akamai');
        delete getConfig().marketsConfig;
        setConfig(config);
      }
    });

    it('does not override the locale for a validated market outside the fallback map', async () => {
      const geoDetectionMeta = createTag('meta', { name: 'mas-geo-detection', content: 'on' });
      document.head.append(geoDetectionMeta);
      sessionStorage.setItem('akamai', 'FR');
      getConfig().marketsConfig = { data: [{ prefix: '', defaultMarket: 'us', supportedRegions: 'us,au,in,gb,fr' }] };
      try {
        const service = await initService(true);
        expect(service.settings.country).to.equal('FR');
        expect(service.settings.locale).to.equal('en_US');
      } finally {
        geoDetectionMeta.remove();
        sessionStorage.removeItem('akamai');
        delete getConfig().marketsConfig;
      }
    });

    it('does not set data-ims-country when mas-geo-detection is off', async () => {
      const el = document.createElement('a');
      el.setAttribute('href', '/tools/ost?osi=29&type=checkoutUrl');
      const params = new URLSearchParams({ osi: '123' });
      const result = await buildCta(el, params);
      expect(result.dataset.imsCountry).to.be.undefined;
    });

    describe('market validation', () => {
      let geoDetectionMeta;

      beforeEach(() => {
        geoDetectionMeta = createTag('meta', { name: 'mas-geo-detection', content: 'on' });
        document.head.append(geoDetectionMeta);
        sessionStorage.setItem('akamai', 'US');
        getConfig().marketsConfig = { data: [{ prefix: '', defaultMarket: 'us', supportedRegions: 'us,gb,ch' }] };
      });

      afterEach(() => {
        geoDetectionMeta.remove();
        sessionStorage.removeItem('akamai');
        delete getConfig().marketsConfig;
      });

      it('falls back to the configured market when the detected country is unsupported', async () => {
        sessionStorage.setItem('akamai', 'ZZ');
        const service = await initService(true);
        expect(service.settings.country).to.equal('US');
        expect(service.settings.locale).to.equal('en_US');
      });

      it('keeps a supported signed-in IMS country on checkout links', async () => {
        await initService(true);
        const el = createTag('a', { href: '/tools/ost?osi=29&type=checkoutUrl' });
        const result = await buildCta(el, new URLSearchParams({ osi: '123' }));
        expect(result.dataset.imsCountry).to.equal('CH');
      });

      it('falls back to the validated country for an unsupported IMS country', async () => {
        const service = await initService(true);
        expect(await resolveCheckoutCountry({
          settings: service.settings,
          imsCountryPromise: Promise.resolve('ZZ'),
        })).to.equal('US');
      });

      it('corrects an unsupported IMS-country restamp after rendering', async () => {
        const service = await initService(true);
        const cta = createTag('a', { is: 'checkout-link' });
        document.body.append(cta);
        try {
          cta.dataset.imsCountry = 'ZZ';
          await waitFor(() => cta.dataset.imsCountry === service.settings.country);
          expect(cta.dataset.imsCountry).to.equal('US');
          cta.dataset.imsCountry = 'CH';
          await delay(20);
          expect(cta.dataset.imsCountry).to.equal('CH');
        } finally {
          cta.remove();
        }
      });

      it('does not fetch market or geo data when the query flag overrides metadata to off', async () => {
        const originalUrl = window.location.href;
        const url = new URL(originalUrl);
        url.searchParams.set('mas-geo-detection', 'off');
        window.history.replaceState({}, '', url);
        sessionStorage.removeItem('akamai');
        delete getConfig().marketsConfig;
        window.fetch.resetHistory();
        try {
          const service = await initService(true);
          expect(service.settings.country).to.equal('US');
          expect(service.settings.locale).to.equal('en_US');
          const marketRequests = window.fetch.getCalls().filter(({ args: [resource] }) => (
            /supported-markets|geo2\.adobe\.com/.test(String(resource))
          ));
          expect(marketRequests).to.be.empty;
        } finally {
          window.history.replaceState({}, '', originalUrl);
        }
      });
    });
  });

  describe('Download flow', () => {
    it('supports download use case', async () => {
      mockIms();
      getUserEntitlements();
      mockIms('US');
      setSubscriptionsData(SUBSCRIPTION_DATA_PHSP_RAW_ELIGIBLE);
      await initService(true);
      const cta1 = await merch(document.querySelector('.merch.cta.download'));
      await cta1.onceSettled();
      const { DOWNLOAD_URL } = CHECKOUT_LINK_CONFIGS.data[1];
      expect(cta1.textContent).to.equal('Download');
      expect(cta1.href).to.equal(DOWNLOAD_URL);

      const cta2 = await merch(document.querySelector('.merch.cta.no-entitlement-check'));
      await cta2.onceSettled();
      expect(cta2.textContent).to.equal('Buy Now');
      expect(cta2.href).to.not.equal(DOWNLOAD_URL);
    });

    it('supports download use case with locale specific values', async () => {
      const newConfig = setConfig({
        ...config,
        pathname: '/fr/test.html',
        locales: { fr: { ietf: 'fr-FR' } },
        prodDomains: PROD_DOMAINS,
        placeholders: { download: 'Télécharger' },
      });
      mockIms();
      getUserEntitlements();
      mockIms('FR');
      setSubscriptionsData(SUBSCRIPTION_DATA_PHSP_RAW_ELIGIBLE);
      await initService(true);
      const cta = await merch(document.querySelector('.merch.cta.download.fr'));
      await cta.onceSettled();
      const { DOWNLOAD_URL } = CHECKOUT_LINK_CONFIGS.data[3];
      expect(cta.textContent).to.equal(newConfig.placeholders.download);
      expect(cta.href).to.equal(DOWNLOAD_URL);
    });

    it('fetchCheckoutLinkConfigs: returns null if mapping cannot be fetched', async () => {
      fetchCheckoutLinkConfigs.promise = undefined;
      setCheckoutLinkConfigs(null);
      const mappings = await fetchCheckoutLinkConfigs('http://localhost:2000/libs');
      expect(mappings.data).to.empty;
      fetchCheckoutLinkConfigs.promise = undefined;
    });

    it('getCheckoutLinkConfig: returns undefined if productFamily is not found', async () => {
      const checkoutLinkConfig = await getCheckoutLinkConfig('XYZ');
      expect(checkoutLinkConfig).to.be.undefined;
    });

    it('getDownloadAction: returns undefined if not entitled', async () => {
      const checkoutLinkConfig = await getDownloadAction({ entitlement: true }, Promise.resolve(true), [{ productArrangement: { productFamily: 'ILLUSTRATOR' } }]);
      expect(checkoutLinkConfig).to.be.undefined;
    });

    it('getDownloadAction: returns undefined if download URL is empty', async () => {
      const [photoshopConfig] = CHECKOUT_LINK_CONFIGS.data;
      photoshopConfig.DOWNLOAD_URL = '';
      setCheckoutLinkConfigs(CHECKOUT_LINK_CONFIGS);
      const checkoutLinkConfig = await getDownloadAction({ entitlement: true }, Promise.resolve(true), [{ productArrangement: { productFamily: 'PHOTOSHOP' } }]);
      expect(checkoutLinkConfig).to.be.undefined;
    });

    it('getDownloadAction: returns download action for CC_ALL_APPS', async () => {
      fetchEntitlements.promise = undefined;
      mockIms();
      getUserEntitlements();
      mockIms('US');
      setSubscriptionsData(SUBSCRIPTION_DATA_ALL_APPS_RAW_ELIGIBLE);
      const { url } = await getDownloadAction({ entitlement: true }, Promise.resolve(true), [{ productArrangement: { productFamily: 'CC_ALL_APPS' } }]);
      expect(url).to.equal('https://creativecloud.adobe.com/apps/download');
    });

    it('getDownloadAction: returns download action for ACRO', async () => {
      fetchEntitlements.promise = undefined;
      mockIms();
      getUserEntitlements();
      mockIms('US');
      setSubscriptionsData(SUBSCRIPTION_DATA_ACRO_RAW_ELIGIBLE);
      const { url } = await getDownloadAction({ entitlement: true }, Promise.resolve(true), [{ productArrangement: { productCode: 'ACRO', productFamily: 'ACROBAT' } }]);
      expect(url).to.equal('https://creativecloud.adobe.com/apps/download');
    });

    it('getDownloadAction: returns download action for ARCH - ARCH', async () => {
      fetchEntitlements.promise = undefined;
      mockIms();
      getUserEntitlements();
      mockIms('US');
      setSubscriptionsData(SUBSCRIPTION_DATA_ARCH_RAW_ELIGIBLE);
      const { url } = await getDownloadAction({ entitlement: true }, Promise.resolve(true), [{ productArrangement: { productCode: 'ARCH', productFamily: 'ACROBAT' } }]);
      expect(url).to.equal('https://creativecloud.adobe.com/apps/download');
    });

    it('getDownloadAction: returns download action for ARCH - APCC', async () => {
      fetchEntitlements.promise = undefined;
      mockIms();
      getUserEntitlements();
      mockIms('US');
      setSubscriptionsData(SUBSCRIPTION_DATA_ARCH_RAW_ELIGIBLE);
      const { url } = await getDownloadAction({ entitlement: true }, Promise.resolve(true), [{ productArrangement: { productCode: 'APCC', productFamily: 'ACROBAT' } }]);
      expect(url).to.equal('https://creativecloud.adobe.com/apps/download');
    });

    it('getDownloadAction: returns download action for ARCH - ACRO', async () => {
      fetchEntitlements.promise = undefined;
      mockIms();
      getUserEntitlements();
      mockIms('US');
      setSubscriptionsData(SUBSCRIPTION_DATA_ARCH_RAW_ELIGIBLE);
      const checkoutLinkConfig = await getDownloadAction({ entitlement: true }, Promise.resolve(true), [{ productArrangement: { productCode: 'ACRO', productFamily: 'ACROBAT' } }]);
      expect(checkoutLinkConfig).to.be.undefined;
    });

    it('getCheckoutAction: handles errors gracefully', async () => {
      const imsSignedInPromise = new Promise((resolve, reject) => {
        setTimeout(() => {
          reject(new Error('error'));
        }, 1);
      });
      const offers = [{ productArrangement: {} }];
      const action = await getCheckoutAction(offers, { entitlement: true }, imsSignedInPromise);
      expect(action).to.be.undefined;
    });

    it('getCheckoutAction: does not wait for IMS when no action needs it', async () => {
      const action = getCheckoutAction([{ productArrangement: {} }], {}, new Promise(() => {}));
      const timeout = new Promise((resolve) => { setTimeout(() => resolve('timeout'), 50); });
      expect(await Promise.race([action, timeout])).to.be.undefined;
    });

    it('getCheckoutAction: waits for IMS for upgrade CTAs', async () => {
      const offers = [{ productArrangement: {} }];
      const action = getCheckoutAction(offers, { upgrade: true }, new Promise(() => {}));
      const timeout = new Promise((resolve) => { setTimeout(() => resolve('timeout'), 50); });
      expect(await Promise.race([action, timeout])).to.equal('timeout');
    });

    it('getCheckoutAction: returns undefined and does not throw on empty offers', async () => {
      mockIms('US');
      const options = { entitlement: true, upgrade: true };
      const action = await getCheckoutAction([], options, Promise.resolve(true));
      expect(action).to.be.undefined;
    });

    it('getCheckoutAction: returns undefined and does not throw when offers is undefined', async () => {
      mockIms('US');
      const options = { entitlement: true, upgrade: true };
      const action = await getCheckoutAction(undefined, options, Promise.resolve(true));
      expect(action).to.be.undefined;
    });

    it('getDownloadAction: returns undefined on empty offers', async () => {
      const action = await getDownloadAction({ entitlement: true }, Promise.resolve(true), []);
      expect(action).to.be.undefined;
    });
  });

  describe('Upgrade Flow', () => {
    beforeEach(() => {
      updateSearch({});
    });

    describe('getUpgradeAction without page upgrade offer', () => {
      let detached;

      beforeEach(() => {
        mockIms('US');
        getUpgradeAction.offer = undefined;
        getUpgradeAction.missReported = false;
        detached = [...document.querySelectorAll('.merch-offers.upgrade')].map(
          (el) => [el, el.parentNode, el.nextSibling],
        );
        detached.forEach(([el]) => el.remove());
      });

      afterEach(() => {
        detached.forEach(([el, parent, next]) => parent?.insertBefore(el, next));
        getUpgradeAction.offer = undefined;
        getUpgradeAction.missReported = false;
      });

      it('returns undefined when no upgrade offer is on the page', async () => {
        const action = await getUpgradeAction(
          { upgrade: true },
          Promise.resolve(true),
          [{ productArrangement: { productFamily: 'ACROBAT' } }],
          null,
        );
        expect(action).to.be.undefined;
      });

      it('reports a missing upgrade offer to lana once, with the CTA osi', async () => {
        // bind merch.js' Log module without mutating the shared fixtures
        const probe = createTag('a', { class: 'merch', href: '/tools/ost?osi=abc&type=price' });
        document.body.appendChild(probe);
        (await merch(probe))?.remove();

        const lanaLogs = [];
        const originalLana = window.lana;
        window.lana = { log: (msg) => lanaLogs.push(msg) };
        Log.reset();
        Log.use(Log.Plugins.lanaAppender);

        const cta = createTag('a', { 'data-wcs-osi': 'BROKEN_OSI' });
        try {
          await getUpgradeAction(
            { upgrade: true },
            Promise.resolve(true),
            [{ productArrangement: { productFamily: 'ACROBAT' } }],
            cta,
          );
          await getUpgradeAction(
            { upgrade: true },
            Promise.resolve(true),
            [{ productArrangement: { productFamily: 'ACROBAT' } }],
            cta,
          );
        } finally {
          window.lana = originalLana;
          Log.reset();
          Log.use(Log.Plugins.quietFilter);
        }
        const reported = lanaLogs.filter((msg) => msg.includes('merch-offers.upgrade'));
        expect(reported.length, 'must be reported exactly once per page').to.equal(1);
        expect(reported[0]).to.include('BROKEN_OSI');
      });

      it('does not cache a miss, so a later upgrade offer is still resolved', async () => {
        const missAction = await getUpgradeAction(
          { upgrade: true },
          Promise.resolve(true),
          [{ productArrangement: { productFamily: 'ACROBAT' } }],
          null,
        );
        expect(missAction).to.be.undefined;
        expect(getUpgradeAction.offer, 'a miss must not be cached').to.not.be.ok;

        const offerEl = document.createElement('a');
        offerEl.setAttribute('data-wcs-osi', 'TEST_OSI');
        const container = document.createElement('div');
        container.classList.add('merch-offers', 'upgrade');
        container.appendChild(offerEl);
        document.body.appendChild(container);
        try {
          await getUpgradeAction(
            { upgrade: true },
            Promise.resolve(true),
            [{ productArrangement: { productFamily: 'CC_ALL_APPS' } }],
            null,
          );
          expect(getUpgradeAction.offer).to.equal(offerEl);
        } finally {
          container.remove();
        }
      });

      it('refreshes a detached cached offer after fragment replacement', async () => {
        const oldOffer = document.createElement('a');
        oldOffer.setAttribute('data-wcs-osi', 'OLD_OSI');
        const oldContainer = document.createElement('div');
        oldContainer.classList.add('merch-offers', 'upgrade');
        oldContainer.appendChild(oldOffer);
        document.body.appendChild(oldContainer);
        getUpgradeAction.offer = oldOffer;
        oldContainer.remove();

        const newOffer = document.createElement('a');
        newOffer.setAttribute('data-wcs-osi', 'NEW_OSI');
        const newContainer = document.createElement('div');
        newContainer.classList.add('merch-offers', 'upgrade');
        newContainer.appendChild(newOffer);
        document.body.appendChild(newContainer);
        try {
          await getUpgradeAction(
            { upgrade: true },
            Promise.resolve(true),
            [{ productArrangement: { productFamily: 'CC_ALL_APPS' } }],
            null,
          );
          expect(getUpgradeAction.offer).to.equal(newOffer);
        } finally {
          newContainer.remove();
        }
      });
    });

    it('updates CTA text to Upgrade Now', async () => {
      mockIms();
      getUserEntitlements();
      mockIms('US');
      setSubscriptionsData(SUBSCRIPTION_DATA_PHSP_RAW_ELIGIBLE);
      const target = await merch(document.querySelector('.merch.cta.upgrade-target'));
      await target.onceSettled();
      const sourceCta = await merch(document.querySelector('.merch.cta.upgrade-source'));
      await sourceCta.onceSettled();
      expect(sourceCta.textContent).to.equal('Upgrade Now');
    });

    it('uses Acrobat-specific upgrade flow for Acrobat Studio OSI', async () => {
      mockIms();
      getUserEntitlements();
      mockIms('US');
      const ACROBAT_ENTITLEMENT = [
        {
          change_plan_available: true,
          offer: {
            offer_id: 'TEST_OFFER_ID',
            product_code: 'ACAI',
            product_arrangement_v2: { family: 'ACROBAT' },
          },
        },
      ];
      setSubscriptionsData(ACROBAT_ENTITLEMENT);

      const upgradeOfferContainer = document.createElement('div');
      upgradeOfferContainer.classList.add('merch-offers', 'upgrade');
      const upgradeOfferLink = document.createElement('a');
      upgradeOfferLink.setAttribute('href', '/tools/ost?osi=V3W0kzf4e6M2Ht1hP9ZAt3dQNmhuDFrmYmEPlE2SlG0&type=checkoutUrl');
      upgradeOfferLink.setAttribute('data-wcs-osi', 'V3W0kzf4e6M2Ht1hP9ZAt3dQNmhuDFrmYmEPlE2SlG0');
      upgradeOfferContainer.appendChild(upgradeOfferLink);
      document.body.appendChild(upgradeOfferContainer);

      const merchCard = document.createElement('merch-card');
      merchCard.setAttribute('name', 'acrobat');
      const upgradeEl = document.createElement('a');
      upgradeEl.classList.add('merch', 'cta');
      upgradeEl.setAttribute('href', '/tools/ost?osi=V3W0kzf4e6M2Ht1hP9ZAt3dQNmhuDFrmYmEPlE2SlG0&type=checkoutUrl&upgrade=true');
      upgradeEl.setAttribute('aria-label', 'Buy Now Acrobat Studio');
      upgradeEl.textContent = 'Buy Now';
      merchCard.appendChild(upgradeEl);
      document.body.appendChild(merchCard);

      await merch(upgradeOfferLink);

      const cta = await merch(upgradeEl);
      await cta.onceSettled();

      expect(cta).to.exist;
      expect(cta.getAttribute('aria-label')).to.equal('Upgrade Now Acrobat Studio');

      document.body.removeChild(merchCard);
      document.body.removeChild(upgradeOfferContainer);
    });

    it('removes other checkout links when upgrade action is set', async () => {
      mockIms();
      getUserEntitlements();
      mockIms('US');
      setSubscriptionsData(SUBSCRIPTION_DATA_PHSP_RAW_ELIGIBLE);

      const upgradeOfferContainer = document.createElement('div');
      upgradeOfferContainer.classList.add('merch-offers', 'upgrade');
      const upgradeOfferLink = document.createElement('a');
      upgradeOfferLink.setAttribute('href', '/tools/ost?osi=632B3ADD940A7FBB7864AA5AD19B8D28&type=checkoutUrl');
      upgradeOfferLink.setAttribute('data-wcs-osi', '632B3ADD940A7FBB7864AA5AD19B8D28');
      upgradeOfferContainer.appendChild(upgradeOfferLink);
      document.body.appendChild(upgradeOfferContainer);

      const merchCard = document.createElement('merch-card');
      merchCard.setAttribute('name', 'photoshop');

      const upgradeLink = document.createElement('a');
      upgradeLink.classList.add('merch', 'cta');
      upgradeLink.setAttribute('href', '/tools/ost?osi=632B3ADD940A7FBB7864AA5AD19B8D28&type=checkoutUrl&upgrade=true');
      upgradeLink.textContent = 'Upgrade';

      const otherLink1 = document.createElement('a');
      otherLink1.setAttribute('is', 'checkout-link');
      otherLink1.setAttribute('href', '/tools/ost?osi=other1&type=checkoutUrl');
      otherLink1.textContent = 'Other Link 1';

      const otherLink2 = document.createElement('a');
      otherLink2.setAttribute('is', 'checkout-link');
      otherLink2.setAttribute('href', '/tools/ost?osi=other2&type=checkoutUrl');
      otherLink2.textContent = 'Other Link 2';

      merchCard.appendChild(upgradeLink);
      merchCard.appendChild(otherLink1);
      merchCard.appendChild(otherLink2);
      document.body.appendChild(merchCard);

      expect(merchCard.querySelectorAll('a').length).to.equal(3);

      await merch(upgradeOfferLink);

      const cta = await merch(upgradeLink);
      await cta?.onceSettled();

      expect(merchCard.querySelector('a')).to.exist;

      document.body.removeChild(merchCard);
      document.body.removeChild(upgradeOfferContainer);
    });
  });

  describe('openModal', () => {
    it('sets the new hash when it is passed as argument', async () => {
      modalState.isOpen = false;
      const prevHash = window.location.hash;
      await openModal(new CustomEvent('test'), 'https://www.adobe.com/mini-plans/creativecloud.html?mid=ft&web=1', 'TRIAL', 'mini-plans-web-cta-creative-cloud-card');
      expect(window.location.hash).to.equal('#mini-plans-web-cta-creative-cloud-card');
      window.location.hash = prevHash;
      modalState.isOpen = false;
    });

    it('opens the 3-in-1 modal', async () => {
      const prevHash = window.location.hash;
      modalState.isOpen = false;
      const checkoutLink = document.createElement('a');
      checkoutLink.setAttribute('is', 'checkout-link');
      checkoutLink.setAttribute('data-checkout-workflow-step', 'segmentation');
      checkoutLink.setAttribute('data-modal', 'crm');
      checkoutLink.setAttribute('data-quantity', '1');
      checkoutLink.setAttribute('data-wcs-osi', 'JzW8dgW8U1SrgbHDmTE-ABsOKPgtl5jugiW8bA5PtKg');
      checkoutLink.setAttribute('data-extra-options', '{"rf":"uc_segmentation_hide_tabs_cr"}');
      checkoutLink.setAttribute('class', 'con-button placeholder-resolved');
      checkoutLink.setAttribute('href', 'https://commerce.adobe.com/store/segmentation?cli=creative&ctx=if&co=US&rf=uc_segmentation_hide_tabs_cr&lang=en&ms=COM&ot=TRIAL&cs=INDIVIDUAL&pa=ccsn_direct_individual&rtc=t&lo=sl&af=uc_new_user_iframe%2Cuc_new_system_close');
      checkoutLink.setAttribute('daa-ll', 'Free trial-5--creative-cloud');
      checkoutLink.setAttribute('data-modal-id', 'mini-plans-web-cta-creative-cloud-card');
      Object.defineProperty(checkoutLink, 'isOpen3in1Modal', { get: () => true });

      await openModal(new CustomEvent('test'), 'https://www.adobe.com/mini-plans/creativecloud.html?mid=ft&web=1', 'TRIAL', 'mini-plans-web-cta-creative-cloud-card', { rf: 'uc_segmentation_hide_tabs_cr' }, checkoutLink);

      const threeInOneModal = document.querySelector('.dialog-modal.three-in-one');
      expect(threeInOneModal).to.exist;
      const iFrame = document.querySelector('.dialog-modal.three-in-one iframe');
      expect(iFrame.src).to.equal('https://commerce.adobe.com/store/segmentation?cli=creative&ctx=if&co=US&rf=uc_segmentation_hide_tabs_cr&lang=en&ms=COM&ot=TRIAL&cs=INDIVIDUAL&pa=ccsn_direct_individual&rtc=t&lo=sl&af=uc_new_user_iframe%2Cuc_new_system_close');
      threeInOneModal.remove();
      window.location.hash = prevHash;
      modalState.isOpen = false;
    });

    it('opens the 3-in-1 modal with the checkout URL of an AUP checkout link', async () => {
      const prevHash = window.location.hash;
      modalState.isOpen = false;
      const checkoutUrl = 'https://commerce-stg.adobe.com/store/segmentation?cli=mini_plans&ctx=if&co=BR&lang=pt&ms=COM&ot=TRIAL&cs=INDIVIDUAL&pa=ccsn_direct_individual';
      const checkoutLink = createTag('a', {
        is: 'checkout-link',
        href: '#',
        'data-modal': 'twp',
        'data-modal-id': 'mini-plans-web-cta-creative-cloud-card',
      });
      checkoutLink.isOpen3in1Modal = true;
      checkoutLink.checkoutUrl = checkoutUrl;

      await openModal(new CustomEvent('test'), undefined, 'TRIAL', 'mini-plans-web-cta-creative-cloud-card', undefined, checkoutLink);

      const threeInOneModal = document.querySelector('.dialog-modal.three-in-one');
      expect(threeInOneModal.querySelector('iframe').src).to.equal(checkoutUrl);
      threeInOneModal.remove();
      window.location.hash = prevHash;
      modalState.isOpen = false;
    });

    it('resets the modal state when the 3-in-1 modal has no checkout URL', async () => {
      modalState.isOpen = false;
      const checkoutLink = createTag('a', { href: '#', 'data-modal': 'twp' });
      checkoutLink.isOpen3in1Modal = true;

      await openModal(new CustomEvent('test'), undefined, 'TRIAL', undefined, undefined, checkoutLink);

      expect(document.querySelector('.dialog-modal.three-in-one')).to.be.null;
      expect(modalState.isOpen).to.be.false;
    });

    it('cleans up a rejected 3-in-1 open and allows the same link to retry', async () => {
      const error = new Error('Checkout URL unavailable');
      const checkoutLink = createTag('a', {
        href: '#',
        'data-modal': 'twp',
        'data-modal-id': 'retry-three-in-one',
      });
      checkoutLink.isOpen3in1Modal = true;
      Object.defineProperty(checkoutLink, 'checkoutUrl', {
        configurable: true,
        get: () => { throw error; },
      });
      const removeListener = sinon.spy(window, 'removeEventListener');
      const { handle3in1IFrameEvents } = await import('../../../libs/blocks/merch/three-in-one.js');
      modalState.isOpen = false;
      try {
        const rejection = await openModal(new CustomEvent('test'), undefined, 'TRIAL', undefined, undefined, checkoutLink).catch((caught) => caught);

        expect(rejection).to.equal(error);
        expect(modalState.isOpen).to.be.false;
        expect(removeListener.calledWith('message', handle3in1IFrameEvents)).to.be.true;

        Object.defineProperty(checkoutLink, 'checkoutUrl', { value: 'https://commerce-stg.adobe.com/store/segmentation?cli=mini_plans&ctx=if' });
        await openModal(new CustomEvent('test'), undefined, 'TRIAL', undefined, undefined, checkoutLink);

        expect(document.querySelector('.dialog-modal.three-in-one')).to.exist;
        expect(modalState.isOpen).to.be.true;
      } finally {
        document.querySelector('.dialog-modal.three-in-one')?.dispatchEvent(new Event('closeModal'));
        window.removeEventListener('message', handle3in1IFrameEvents);
        removeListener.restore();
        modalState.isOpen = false;
      }
    });

    it('resets the modal state and preserves an invalid external checkout error', async () => {
      const checkoutLink = createTag('a', { 'data-modal': 'crm' });
      modalState.isOpen = false;
      try {
        const rejection = await openModal(new CustomEvent('test'), 'invalid-url', 'BASE', undefined, undefined, checkoutLink).catch((error) => error);

        expect(rejection).to.be.instanceOf(TypeError);
        expect(modalState.isOpen).to.be.false;
      } finally {
        modalState.isOpen = false;
      }
    });
  });

  describe('Modal flow', () => {
    it('renders TWP modal', async () => {
      mockIms();
      const el = document.querySelector('.merch.cta.twp');
      const cta = await merch(el);
      const { nodeName, textContent } = await cta.onceSettled();
      expect(nodeName).to.equal('A');
      expect(textContent).to.equal('Free Trial');
      expect(cta.getAttribute('href')).to.equal('#');
      cta.click();
      await delay(100);
      expect(document.querySelector('iframe').src).to.equal('https://www.adobe.com/mini-plans/illustrator.html?mid=ft&web=1');
      const modal = document.getElementById('checkout-link-modal');
      expect(modal).to.exist;
      document.querySelector('.modal-curtain').click();
    });

    it('renders D2P modal', async () => {
      mockIms();
      const el = document.querySelector('.merch.cta.d2p');
      const cta = await merch(el);
      const { nodeName, textContent } = await cta.onceSettled();
      expect(nodeName).to.equal('A');
      expect(textContent).to.equal('Buy Now');
      expect(cta.getAttribute('href')).to.equal('#');
      cta.click();
      await delay(100);
      expect(document.querySelector('iframe').src).to.equal('https://www.adobe.com/plans-fragments/modals/individual/modals-content-rich/illustrator/master.modal.html');
      const modal = document.getElementById('checkout-link-modal');
      expect(modal).to.exist;
      document.querySelector('.modal-curtain').click();
    });

    it('renders TWP modal with preselected plan that overrides extra options', async () => {
      mockIms();
      const meta = document.createElement('meta');
      meta.setAttribute('name', 'preselect-plan');
      meta.setAttribute('content', 'edu');
      document.getElementsByTagName('head')[0].appendChild(meta);
      const el = document.querySelector('.merch.cta.twp.preselected-plan');
      const cta = await merch(el);
      const { nodeName } = await cta.onceSettled();
      expect(nodeName).to.equal('A');
      cta.click();
      await delay(100);
      expect(document.querySelector('iframe').src).to.equal('https://www.adobe.com/mini-plans/illustrator.html?mid=ft&web=1&plan=edu');
      document.querySelector('meta[name="preselect-plan"]').remove();
    });

    it('getCheckoutLinkConfig: finds using paCode', async () => {
      let checkoutLinkConfig = await getCheckoutLinkConfig(undefined, undefined, 'testPaCode');
      expect(checkoutLinkConfig.DOWNLOAD_TEXT).to.equal('paCode');
      checkoutLinkConfig = await getCheckoutLinkConfig('', '', 'testPaCode');
      expect(checkoutLinkConfig.DOWNLOAD_TEXT).to.equal('paCode');
    });

    it('getCheckoutLinkConfig: finds using paCode and svar', async () => {
      const options = { extraOptions: '{"svar": "abc", "other": "xyz"}' };
      const checkoutLinkConfig = await getCheckoutLinkConfig(undefined, undefined, 'ILLUSTRATOR', options);
      expect(checkoutLinkConfig.FREE_TRIAL_PATH).to.equal('https://www.adobe.com/mini-plans/illustrator_abc.html?mid=ft&web=1');
      expect(checkoutLinkConfig.BUY_NOW_PATH).to.equal('https://www.adobe.com/buy/mini-plans/illustrator_abc.html?mid=ft&web=1');
      expect(checkoutLinkConfig.CRM_PATH).to.equal('https://www.adobe.com/plans-fragments/modals/individual/crm_abc/illustrator/master.modal.html');
    });

    it('getCheckoutLinkConfig: finds using paCode and no svar', async () => {
      const options = { extraOptions: '{"other": "xyz"}' };
      const checkoutLinkConfig = await getCheckoutLinkConfig(undefined, undefined, 'ILLUSTRATOR', options);
      expect(checkoutLinkConfig.FREE_TRIAL_PATH).to.equal('https://www.adobe.com/mini-plans/illustrator.html?mid=ft&web=1');
      expect(checkoutLinkConfig.BUY_NOW_PATH).to.equal('https://www.adobe.com/plans-fragments/modals/individual/modals-content-rich/illustrator/master.modal.html');
      expect(checkoutLinkConfig.CRM_PATH).to.equal('https://www.adobe.com/plans-fragments/modals/individual/crm/illustrator/master.modal.html');
    });

    it('getCheckoutLinkConfig: finds using productCode', async () => {
      let checkoutLinkConfig = await getCheckoutLinkConfig(undefined, 'testProductCode', undefined);
      expect(checkoutLinkConfig.DOWNLOAD_TEXT).to.equal('productCode');
      checkoutLinkConfig = await getCheckoutLinkConfig('', 'testProductCode', '');
      expect(checkoutLinkConfig.DOWNLOAD_TEXT).to.equal('productCode');
    });

    [
      { content: 'on', calls: 2, aup: true },
      { content: 'off', query: 'on', aup: true },
      { content: 'on', query: 'off', legacy: true },
      { content: 'enabled', calls: 2, aup: true },
      { content: 'false', legacy: true },
      { content: 'off', legacy: true },
      { content: 'off', commercePreload: 'off' },
      { content: 'on', commercePreload: 'off' },
      { content: 'off', lateContent: 'on', aup: true },
      { content: 'on', lateContent: 'off', legacy: true },
      { content: 'on', missingSdk: true, legacy: true },
      { content: 'on', failure: 'getOrchestratorContext', aup: true },
      { content: 'on', failure: 'loadUIComponent', aup: true },
      { content: 'on', modal: false },
    ].forEach(({
      content, query, commercePreload, lateContent, missingSdk, failure, calls = 1,
      modal = true, aup = false, legacy = false,
    }) => {
      it(`defers commerce preload and chooses the current experience: ${JSON.stringify({
        content,
        query,
        commercePreload,
        lateContent,
        missingSdk,
        failure,
        calls,
        modal,
      })}`, async () => {
        const previousUrl = window.location.href;
        const previousDeferred = window.milo.deferredPromise;
        const previousSdk = window.aupsdk;
        const sdk = {
          getOrchestratorContext: sinon.stub().resolves(),
          loadUIComponent: sinon.stub().resolves(),
        };
        if (failure) sdk[failure].rejects(new Error('Preload failed'));
        window.aupsdk = missingSdk ? undefined : sdk;
        let resolveDeferred;
        window.milo.deferredPromise = new Promise((resolve) => { resolveDeferred = resolve; });
        const meta = createTag('meta', { name: 'aup-select', content });
        document.head.append(meta);
        const url = new URL(previousUrl);
        if (query) url.searchParams.set('aup-select', query);
        if (commercePreload) url.searchParams.set('commerce.preload', commercePreload);
        window.history.replaceState(null, '', url);
        const scripts = [];
        const { append } = document.head;
        const appendStub = sinon.stub(document.head, 'append').callsFake((node) => {
          if (node.id === 'ucv3-preload-script') {
            scripts.push(node);
            node.dataset.loaded = 'true';
          } else {
            append.call(document.head, node);
          }
        });
        let clock;
        try {
          const el = document.createElement('a');
          el.isOpen3in1Modal = modal;
          const actions = await Promise.all(Array.from({ length: calls }, () => getModalAction(
            [{ productArrangement: { productFamily: 'ILLUSTRATOR' } }],
            { modal: true },
            el,
          )));
          actions.forEach((action) => expect(action.handler).to.be.a('function'));
          expect(sdk.getOrchestratorContext.called).to.be.false;
          expect(sdk.loadUIComponent.called).to.be.false;
          expect(scripts).to.be.empty;
          clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
          resolveDeferred();
          await Promise.resolve();
          if (lateContent) meta.content = lateContent;
          await clock.tickAsync(999);
          expect(sdk.getOrchestratorContext.called).to.be.false;
          expect(sdk.loadUIComponent.called).to.be.false;
          expect(scripts).to.be.empty;
          await clock.tickAsync(1);
          expect(sdk.getOrchestratorContext.calledOnce).to.equal(aup);
          expect(sdk.loadUIComponent.calledOnceWithExactly('commerce-select')).to.equal(aup);
          const commerce = aup || legacy;
          expect(scripts.length > 0).to.equal(commerce);
          scripts.forEach((script) => expect(script.src).to.include('/store/iframe/preload.js?cli=creative'));
        } finally {
          clock?.restore();
          appendStub.restore();
          meta.remove();
          window.history.replaceState(null, '', previousUrl);
          window.milo.deferredPromise = previousDeferred;
          window.aupsdk = previousSdk;
        }
      });
    });

    [
      { env: 'STAGE', host: 'https://commerce-stg.adobe.com' },
      { env: 'PRODUCTION', host: 'https://commerce.adobe.com' },
      { env: undefined, host: 'https://commerce.adobe.com' },
      { noService: true, host: 'https://commerce.adobe.com' },
    ].forEach(({ env, noService, host }) => {
      it(`getCommercePreloadUrl follows the commerce env: ${JSON.stringify({ env, noService })}`, () => {
        const { querySelector } = document.head;
        const stub = sinon.stub(document.head, 'querySelector').callsFake((selector) => {
          if (selector !== 'mas-commerce-service') return querySelector.call(document.head, selector);
          return noService ? null : { settings: { env } };
        });
        try {
          expect(getCommercePreloadUrl()).to.equal(`${host}/store/iframe/preload.js`);
        } finally {
          stub.restore();
        }
      });
    });

    it('getModalAction: returns undefined if modal path is cancelled', async () => {
      setConfig({
        ...config,
        pathname: '/fr/test.html',
        locales: { fr: { ietf: 'fr-FR' } },
        prodDomains: PROD_DOMAINS,
        placeholders: { download: 'Télécharger' },
      });
      fetchCheckoutLinkConfigs.promise = undefined;
      setCheckoutLinkConfigs(CHECKOUT_LINK_CONFIGS);
      const action = await getModalAction([{ productArrangement: { productFamily: 'PHOTOSHOP' } }], { modal: true });
      expect(action).to.be.undefined;
    });

    it('getModalAction: localize buy now path if it comes from us/en production', async () => {
      setConfig({
        ...config,
        pathname: '/fr/test.html',
        locales: { fr: { ietf: 'fr-FR' } },
        prodDomains: PROD_DOMAINS,
        placeholders: { download: 'Télécharger' },
      });
      fetchCheckoutLinkConfigs.promise = undefined;
      setCheckoutLinkConfigs(CHECKOUT_LINK_CONFIGS);
      const action = await getModalAction([{ productArrangement: { productFamily: 'ILLUSTRATOR' } }], { modal: true });
      expect(action.url).to.equal('https://www.adobe.com/fr/plans-fragments/modals/individual/modals-content-rich/illustrator/master.modal.html');
    });

    it('getModalAction: rewrites host to www.stage.adobe.com if on Stage or aem.page', async () => {
      setConfig({
        ...config,
        prodDomains: PROD_DOMAINS,
        placeholders: { download: 'Télécharger' },
      });
      fetchCheckoutLinkConfigs.promise = undefined;
      setCheckoutLinkConfigs(CHECKOUT_LINK_CONFIGS);
      const action = await getModalAction([{ productArrangement: { productFamily: 'ILLUSTRATOR' } }], { modal: true }, undefined, true);
      expect(action.url).to.equal('https://www.stage.adobe.com/plans-fragments/modals/individual/modals-content-rich/illustrator/master.modal.html');
    });

    it('getModalAction: localize crm path if it comes from us/en production', async () => {
      setConfig({
        ...config,
        pathname: '/fr/test.html',
        locales: { fr: { ietf: 'fr-FR' } },
        prodDomains: PROD_DOMAINS,
        placeholders: { download: 'Télécharger' },
      });
      fetchCheckoutLinkConfigs.promise = undefined;
      setCheckoutLinkConfigs(CHECKOUT_LINK_CONFIGS);
      const el = document.createElement('a');
      el.setAttribute('data-modal', 'crm');
      const action = await getModalAction([{ productArrangement: { productFamily: 'ILLUSTRATOR' } }], { modal: true }, el);
      expect(action.url).to.equal('https://www.adobe.com/fr/plans-fragments/modals/individual/crm/illustrator/master.modal.html');
    });

    it('getModalAction: rewrites host on crm path to www.stage.adobe.com if on Stage or aem.page', async () => {
      setConfig({
        ...config,
        prodDomains: PROD_DOMAINS,
        placeholders: { download: 'Télécharger' },
      });
      fetchCheckoutLinkConfigs.promise = undefined;
      setCheckoutLinkConfigs(CHECKOUT_LINK_CONFIGS);
      const el = document.createElement('a');
      el.setAttribute('data-modal', 'crm');
      const action = await getModalAction([{ productArrangement: { productFamily: 'ILLUSTRATOR' } }], { modal: true }, el, true);
      expect(action.url).to.equal('https://www.stage.adobe.com/plans-fragments/modals/individual/crm/illustrator/master.modal.html');
    });

    it('getModalAction: skip modal url localization if url is invalid', async () => {
      setConfig({
        ...config,
        pathname: '/fr/test.html',
        locales: { fr: { ietf: 'fr-FR' } },
        prodDomains: PROD_DOMAINS,
        placeholders: { download: 'Télécharger' },
      });
      fetchCheckoutLinkConfigs.promise = undefined;
      setCheckoutLinkConfigs(CHECKOUT_LINK_CONFIGS);
      const action = await getModalAction([{ productArrangement: { productFamily: 'AUDITION' } }], { modal: true });
      expect(action.url).to.equal('www.adobe.com/will/not/be/localized.html');
    });

    it('getModalAction: returns undefined if checkout-link config is not found', async () => {
      fetchCheckoutLinkConfigs.promise = undefined;
      setCheckoutLinkConfigs(CHECKOUT_LINK_CONFIGS);
      const action = await getModalAction([{ productArrangement: { productFamily: 'XZY' } }], { modal: true });
      expect(action).to.be.undefined;
    });

    it('getModalAction: returns crm path for Individuals', async () => {
      setConfig({
        ...config,
        prodDomains: PROD_DOMAINS,
        placeholders: { download: 'Télécharger' },
      });
      fetchCheckoutLinkConfigs.promise = undefined;
      setCheckoutLinkConfigs(CHECKOUT_LINK_CONFIGS);
      const el = document.createElement('a');
      el.setAttribute('data-modal', 'crm');
      el.isOpen3in1Modal = false;
      el.isCheckoutLink = true;
      const action = await getModalAction([{ productArrangement: { productFamily: 'CC_ALL_APPS_TEST' }, customerSegment: 'INDIVIDUAL', marketSegments: ['COM'] }], { modal: true }, el);
      expect(action.url).to.equal('https://www.adobe.com/individual/crm/master.modal.html');
    });

    it('getModalAction: returns crm path for Business', async () => {
      setConfig({
        ...config,
        prodDomains: PROD_DOMAINS,
        placeholders: { download: 'Télécharger' },
      });
      fetchCheckoutLinkConfigs.promise = undefined;
      setCheckoutLinkConfigs(CHECKOUT_LINK_CONFIGS);
      const el = document.createElement('a');
      el.setAttribute('data-modal', 'crm');
      el.isOpen3in1Modal = false;
      el.isCheckoutLink = true;
      const action = await getModalAction([{ productArrangement: { productFamily: 'CC_ALL_APPS_TEST' }, customerSegment: 'TEAM', marketSegments: ['COM'] }], { modal: true }, el);
      expect(action.url).to.equal('https://www.adobe.com/business/crm/master.modal.html?qs=1');
    });

    it('getModalAction: returns free trial path for crm modal if 3in1 enabled', async () => {
      setConfig({
        ...config,
        prodDomains: PROD_DOMAINS,
        placeholders: { download: 'Télécharger' },
      });
      fetchCheckoutLinkConfigs.promise = undefined;
      setCheckoutLinkConfigs(CHECKOUT_LINK_CONFIGS);
      const el = document.createElement('a');
      el.setAttribute('data-modal', 'crm');
      el.isOpen3in1Modal = true;
      el.isCheckoutLink = true;
      const action = await getModalAction([{ productArrangement: { productFamily: 'CC_ALL_APPS_TEST' }, customerSegment: 'INDIVIDUAL', marketSegments: ['COM'], offerType: 'TRIAL' }], { modal: true }, el);
      expect(action.url).to.equal('https://www.adobe.com/mini-plans/free_test.html?mid=ft&web=1');
    });

    it('setCtaHash: sets authored hash', async () => {
      const el = createCtaInMerchCard();
      const hash = setCtaHash(el, { FREE_TRIAL_HASH: 'try-photoshop-authored' }, 'TRIAL');
      expect(hash).to.equal('try-photoshop-authored');
    });

    it('setCtaHash: sets authored CRM hash', async () => {
      const el = createCtaInMerchCard();
      el.setAttribute('data-modal', 'crm');
      el.isOpen3in1Modal = false;
      const hash = setCtaHash(el, { CRM_HASH: 'crm-phsp' }, 'BASE');
      expect(hash).to.equal('crm-phsp');
    });

    it('setCtaHash: sets authored CRM hash when 3in1 is enabled', async () => {
      const el = createCtaInMerchCard();
      el.setAttribute('data-modal', 'crm');
      el.isOpen3in1Modal = true;
      const hash = setCtaHash(el, { CRM_HASH: 'crm-phsp', FREE_TRIAL_HASH: 'try-photoshop-authored' }, 'TRIAL');
      expect(hash).to.equal('try-photoshop-authored');
    });

    it('setCtaHash: does nothing with invalid params', async () => {
      expect(setCtaHash()).to.be.undefined;
    });

    it('getModalAction: manages AUP hash lifecycle from the M@S callback', async () => {
      const previousUrl = window.location.href;
      const el = document.createElement('a');
      el.dataset.modal = 'crm';
      el.isOpen3in1Modal = false;
      fetchCheckoutLinkConfigs.promise = undefined;
      setCheckoutLinkConfigs(CHECKOUT_LINK_CONFIGS);
      const action = await getModalAction([{
        offerType: 'BASE',
        productArrangement: { productFamily: 'ILLUSTRATOR' },
      }], { modal: true }, el);
      const hashchange = sinon.spy();
      window.addEventListener('hashchange', hashchange);

      try {
        expect(action.aupHandler).to.be.a('function');
        expect(el.dataset.modalId).to.equal('crm-buy-illustrator');

        action.aupHandler({ type: 'open', element: el });

        expect(window.location.hash).to.equal('#crm-buy-illustrator');
        expect(hashchange.called).to.be.false;
        expect(modalState.isOpen).to.be.true;

        action.aupHandler({ type: 'close', element: el });

        expect(window.location.href).to.equal(previousUrl);
        expect(hashchange.called).to.be.false;
        expect(modalState.isOpen).to.be.false;
      } finally {
        action.aupHandler({ type: 'close', element: el });
        window.removeEventListener('hashchange', hashchange);
        window.history.replaceState(null, '', previousUrl);
      }
    });

    it('getModalAction: provides hash cleanup for the host AUP dialog', async () => {
      const previousUrl = window.location.href;
      const el = document.createElement('a');
      el.dataset.modal = 'crm';
      el.isOpen3in1Modal = false;
      fetchCheckoutLinkConfigs.promise = undefined;
      setCheckoutLinkConfigs(CHECKOUT_LINK_CONFIGS);
      const action = await getModalAction([{
        offerType: 'BASE',
        productArrangement: { productFamily: 'ILLUSTRATOR' },
      }], { modal: true }, el);

      try {
        action.aupHandler({ type: 'open', element: el });
        const cleanup = getAupModalHashCleanup();

        expect(cleanup).to.be.a('function');
        expect(getAupModalHashCleanup()).to.equal(cleanup);
        expect(window.location.hash).to.equal('#crm-buy-illustrator');
        expect(modalState.isOpen).to.be.true;

        cleanup();
        cleanup();

        expect(window.location.href).to.equal(previousUrl);
        expect(modalState.isOpen).to.be.false;
        action.aupHandler({ type: 'close', element: el });
        expect(window.location.href).to.equal(previousUrl);
      } finally {
        action.aupHandler({ type: 'close', element: el });
        window.history.replaceState(null, '', previousUrl);
      }
    });

    it('getModalAction: ignores a stale AUP close after a replacement opens', async () => {
      const previousUrl = window.location.href;
      fetchCheckoutLinkConfigs.promise = undefined;
      setCheckoutLinkConfigs(CHECKOUT_LINK_CONFIGS);
      const createAction = async (productFamily) => {
        const el = document.createElement('a');
        el.dataset.modal = 'crm';
        el.isOpen3in1Modal = false;
        const action = await getModalAction([{
          offerType: 'BASE',
          productArrangement: { productFamily },
        }], { modal: true }, el);
        return { action, el };
      };
      const first = await createAction('ILLUSTRATOR');
      const second = await createAction('AUDITION');

      try {
        first.action.aupHandler({
          type: 'open',
          element: first.el,
        });
        const firstCleanup = getAupModalHashCleanup();
        second.action.aupHandler({
          type: 'open',
          element: second.el,
        });
        const secondCleanup = getAupModalHashCleanup();
        firstCleanup();
        first.action.aupHandler({
          type: 'close',
          element: first.el,
        });

        expect(window.location.hash).to.equal('#crm-buy-audition');
        expect(modalState.isOpen).to.be.true;

        secondCleanup();

        expect(window.location.href).to.equal(previousUrl);
        expect(modalState.isOpen).to.be.false;
      } finally {
        second.action.aupHandler({
          type: 'close',
          element: second.el,
        });
        window.history.replaceState(null, '', previousUrl);
      }
    });

    it('getModalAction: ignores stale cleanup and callbacks after the same modal hash is reused', async () => {
      const previousUrl = window.location.href;
      fetchCheckoutLinkConfigs.promise = undefined;
      setCheckoutLinkConfigs(CHECKOUT_LINK_CONFIGS);
      const createAction = async () => {
        const element = createTag('a', { 'data-modal': 'crm' });
        element.isOpen3in1Modal = false;
        const action = await getModalAction([{
          offerType: 'BASE',
          productArrangement: { productFamily: 'ILLUSTRATOR' },
        }], { modal: true }, element);
        return { element, action };
      };
      const first = await createAction();
      const second = await createAction();
      try {
        first.action.aupHandler({ type: 'open', element: first.element });
        const firstCleanup = getAupModalHashCleanup();
        second.action.aupHandler({ type: 'open', element: second.element });
        firstCleanup();
        first.action.aupHandler({ type: 'close', element: first.element });

        expect(window.location.hash).to.equal('#crm-buy-illustrator');
        expect(modalState.isOpen).to.be.true;

        second.action.aupHandler({ type: 'close', element: second.element });

        expect(window.location.href).to.equal(previousUrl);
        expect(modalState.isOpen).to.be.false;
      } finally {
        second.action.aupHandler({ type: 'close', element: second.element });
        window.history.replaceState(null, '', previousUrl);
      }
    });

    it('applyDexterPromo: applies promo to external modal', () => {
      const url = 'https://www.adobe.com/plans-fragments/modals/all-apps/master.modal.html';
      const promoUrl = 'https://www.adobe.com/plans-fragments/modals/all-apps/black-friday.modal.html';
      setConfig({
        ...config,
        mep: { inBlock: { merch: { fragments: { '/plans-fragments/modals/all-apps/master.modal.html': { content: promoUrl } } } } },
      });
      const resultUrl = appendDexterParameters(url);
      expect(resultUrl).to.equal(promoUrl);
    });

    const MODAL_URLS = [
      {
        url: 'https://www.adobe.com/mini-plans/illustrator1.html?mid=ft&web=1',
        plan: 'edu',
        urlWithPlan: 'https://www.adobe.com/mini-plans/illustrator1.html?mid=ft&web=1&plan=edu',
      },
      {
        url: 'https://www.adobe.com/mini-plans/illustrator2.html?mid=ft&web=1&plan=abc',
        plan: 'edu',
        urlWithPlan: 'https://www.adobe.com/mini-plans/illustrator2.html?mid=ft&web=1&plan=edu',
      },
      {
        url: 'https://www.adobe.com/mini-plans/illustrator3.html?mid=ft&web=1#thisishash',
        plan: 'edu',
        urlWithPlan: 'https://www.adobe.com/mini-plans/illustrator3.html?mid=ft&web=1&plan=edu#thisishash',
      },
      {
        url: 'https://www.adobe.com/mini-plans/illustrator4.html',
        plan: 'edu',
        urlWithPlan: 'https://www.adobe.com/mini-plans/illustrator4.html?plan=edu',
      },
      {
        url: '/mini-plans/illustrator4.html',
        plan: 'edu',
        urlWithPlan: '/mini-plans/illustrator4.html?plan=edu',
      },
      {
        url: 'https://www.adobe.com/mini-plans/illustrator5.html#thisishash',
        plan: 'edu',
        urlWithPlan: 'https://www.adobe.com/mini-plans/illustrator5.html?plan=edu#thisishash',
      },
      {
        url: 'https://www.adobe.com/mini-plans/illustrator6.html?mid=ft&web=1',
        plan: 'team',
        urlWithPlan: 'https://www.adobe.com/mini-plans/illustrator6.html?mid=ft&web=1&plan=team',
      },
      {
        url: 'https://www.adobe.com/mini-plans/illustrator7.html?mid=ft&web=1',
        plan: '',
        urlWithPlan: 'https://www.adobe.com/mini-plans/illustrator7.html?mid=ft&web=1',
      },
      {
        url: 'https://www.adobe.com/mini-plans/illustrator8.selector.html/resource?mid=ft&web=1#thisishash',
        plan: 'team',
        urlWithPlan: 'https://www.adobe.com/mini-plans/illustrator8.selector.html/resource?mid=ft&web=1&plan=team#thisishash',
      },
      {
        url: '/mini-plans/illustrator8.selector.html/resource?mid=ft&web=1#thisishash',
        plan: 'team',
        urlWithPlan: '/mini-plans/illustrator8.selector.html/resource?mid=ft&web=1&plan=team#thisishash',
      },
      {
        url: 'https://www.adobe.com/mini-plans/illustrator9.sel1.sel2.html/resource#thisishash',
        plan: 'team',
        urlWithPlan: 'https://www.adobe.com/mini-plans/illustrator9.sel1.sel2.html/resource?plan=team#thisishash',
      },
      {
        url: 'www.adobe.com/mini-plans/illustrator10.html?mid=ft&web=1', // invalid URL, protocol is missing
        plan: 'edu',
        urlWithPlan: 'www.adobe.com/mini-plans/illustrator10.html?mid=ft&web=1',
      },
    ];
    MODAL_URLS.forEach((modalUrl) => {
      it(`appends preselected plan ${modalUrl.plan} to modal URL ${modalUrl.url}`, async () => {
        const meta = document.createElement('meta');
        meta.setAttribute('name', 'preselect-plan');
        meta.setAttribute('content', modalUrl.plan);
        document.getElementsByTagName('head')[0].appendChild(meta);

        const resultUrl = appendDexterParameters(modalUrl.url);
        expect(resultUrl).to.equal(modalUrl.urlWithPlan);
        document.querySelector('meta[name="preselect-plan"]').remove();
      });
    });

    [{ param: 'promoid', value: 'test', result: 'promoid=test' },
      { param: 'ms', value: 'e', result: 'plan=edu' },
      { param: 'cs', value: 't', result: 'plan=team' },
    ].forEach(({ param, value, result }) => {
      it(`appends extra options with param ${param}=${value} to legacy modal URL`, () => {
        const url = 'https://www.adobe.com/plans-fragments/modals/individual/modals-content-rich/all-apps/master.modal.html';
        const resultUrl = appendDexterParameters(url, JSON.stringify({ [param]: value }));
        expect(resultUrl).to.equal(`${url}?${result}`);
      });
    });

    it('does not append extra options to URL if invalid URL or params not provided', () => {
      const invalidUrl = 'invalid-url';
      const resultUrl = appendDexterParameters(invalidUrl, JSON.stringify({ promoid: 'test' }));
      expect(resultUrl).to.equal(invalidUrl);
      const resultUrl2 = appendDexterParameters(invalidUrl);
      expect(resultUrl2).to.equal(invalidUrl);
    });

    it('appends extra options if the provided url is relative', () => {
      const relativeUrl = '/plans-fragments/modals/individual/modals-content-rich/all-apps/master.modal.html';
      const resultUrl = appendDexterParameters(relativeUrl, JSON.stringify({ promoid: 'test' }));
      expect(resultUrl).to.include('?promoid=test');
    });
  });

  describe('updateModalState', () => {
    const prevHash = window.location.hash;

    afterEach(() => {
      modalState.isOpen = false;
      document.querySelector('.dialog-modal')?.remove();
      window.location.hash = prevHash;
    });

    describe('scroll cleanup on pricing filter hashes', () => {
      let previousLenis;
      let getC2Modal;
      let getLegacyModal;

      before(async () => {
        ({ getModal: getC2Modal } = await import('../../../libs/c2/blocks/modal/modal.js'));
        ({ getModal: getLegacyModal } = await import('../../../libs/blocks/modal/modal.js'));
      });

      beforeEach(() => {
        previousLenis = window.lenis;
        window.lenis = { stop: sinon.spy(), start: sinon.spy() };
        document.querySelectorAll('.dialog-modal, .modal-curtain').forEach((el) => el.remove());
        document.documentElement.classList.remove('disable-scroll');
        document.body.classList.remove('disable-scroll');
        window.history.replaceState(null, '', '#filter=acrobat-pdf&pricing=individuals');
      });

      afterEach(() => {
        window.lenis = previousLenis;
        document.querySelectorAll('.dialog-modal, .modal-curtain').forEach((el) => el.remove());
        document.documentElement.classList.remove('disable-scroll');
        document.body.classList.remove('disable-scroll');
        document.querySelectorAll('header, main, footer')
          .forEach((el) => el.removeAttribute('aria-disabled'));
      });

      it('restores C2 scrolling after removing the last modal and curtain', async () => {
        await getC2Modal(null, {
          id: 'pricing-scroll-modal',
          title: 'Pricing',
          content: document.createElement('div'),
        });
        modalState.isOpen = true;
        expect(document.documentElement.classList.contains('disable-scroll')).to.be.true;
        expect(window.lenis.stop.calledOnce).to.be.true;

        expect(await updateModalState()).to.be.false;

        expect(document.querySelector('.dialog-modal, .modal-curtain')).to.be.null;
        expect(document.documentElement.classList.contains('disable-scroll')).to.be.false;
        expect(window.lenis.start.calledOnce).to.be.true;
        expect(window.location.hash).to.equal('#filter=acrobat-pdf&pricing=individuals');
      });

      it('preserves legacy body scroll cleanup without Lenis', async () => {
        window.lenis = undefined;
        await getLegacyModal(null, {
          id: 'pricing-legacy-scroll-modal',
          title: 'Pricing',
          content: document.createElement('div'),
        });
        expect(document.body.classList.contains('disable-scroll')).to.be.true;

        await updateModalState();

        expect(document.querySelector('.dialog-modal, .modal-curtain')).to.be.null;
        expect(document.body.classList.contains('disable-scroll')).to.be.false;
      });

      it('keeps scrolling locked until all modal curtains are removed', async () => {
        await getC2Modal(null, {
          id: 'pricing-first-scroll-modal',
          title: 'Pricing',
          content: document.createElement('div'),
        });
        await getC2Modal(null, {
          id: 'pricing-second-scroll-modal',
          title: 'Pricing',
          content: document.createElement('div'),
        });
        document.body.classList.add('disable-scroll');

        await updateModalState();

        expect(document.querySelectorAll('.modal-curtain')).to.have.lengthOf(1);
        expect(document.documentElement.classList.contains('disable-scroll')).to.be.true;
        expect(document.body.classList.contains('disable-scroll')).to.be.true;
        expect(window.lenis.start.called).to.be.false;

        await updateModalState();

        expect(document.querySelector('.dialog-modal, .modal-curtain')).to.be.null;
        expect(document.documentElement.classList.contains('disable-scroll')).to.be.false;
        expect(document.body.classList.contains('disable-scroll')).to.be.false;
        expect(window.lenis.start.calledOnce).to.be.true;
      });
    });

    it('closes the modal on back navigation on catalog page when filters were selected', async () => {
      modalState.isOpen = false;
      const modal = document.createElement('div');
      modal.classList.add('dialog-modal');
      modal.id = 'mini-plans-web-cta-creative-cloud-card';
      document.body.appendChild(modal);
      window.location.hash = '#category=photo&types=desktop';
      modalState.isOpen = true;
      const isModalOpen = await updateModalState();
      expect(isModalOpen).to.be.false;
    });

    it('reflects the state when the modal gets closed by user click', async () => {
      const modal = document.createElement('div');
      modal.classList.add('dialog-modal');
      modal.id = 'mini-plans-web-cta-creative-cloud-card';
      document.body.appendChild(modal);
      const isModalOpen = await updateModalState({ closedByUser: true });
      expect(isModalOpen).to.be.false;
    });

    it('closes the modal when the hash was removed from the URL', async () => {
      window.location.hash = '';
      const modal = document.createElement('div');
      modal.id = 'mini-plans-web-cta-creative-cloud-card';
      modal.classList.add('dialog-modal');
      document.body.appendChild(modal);
      const isModalOpen = await updateModalState();
      expect(isModalOpen).to.be.false;
    });

    it('leaves AUP hash cleanup to the host when a shared close event fires', async () => {
      const cta = createTag('a', {
        is: 'checkout-link',
        href: '#',
        'data-modal-id': 'aup-deep-link-card',
      });
      const click = sinon.spy(cta, 'click');
      const aupDialog = document.createElement('div');
      aupDialog.id = 'aup-workflow-dialog';
      const geoDialog = createTag('div', { id: 'locale-modal-v2', class: 'dialog-modal' });
      document.body.append(cta, geoDialog, aupDialog);
      window.history.replaceState(null, '', '#aup-deep-link-card');
      modalState.isOpen = true;
      try {
        window.dispatchEvent(new CustomEvent(
          'milo:modal:closed',
          { detail: { id: aupDialog.id, hash: window.location.hash } },
        ));
        await delay(0);

        expect(click.called).to.be.false;
        expect(modalState.isOpen).to.be.true;
        expect(document.getElementById('locale-modal-v2')).to.equal(geoDialog);
        expect(document.getElementById('aup-workflow-dialog')).to.equal(aupDialog);
      } finally {
        click.restore();
        cta.remove();
        geoDialog.remove();
        aupDialog.remove();
      }
    });

    describe('with AUP Select', () => {
      const modalId = 'aup-deep-link-card';
      const timeoutMessage = 'AUP SDK readiness timed out after 10000ms; falling back to legacy checkout';
      let meta;
      let previousSdk;
      let previousUrl;
      let merchLog;

      const createCta = () => {
        const cta = createTag('a', { is: 'checkout-link', href: '#', 'data-modal-id': modalId });
        cta.addEventListener('click', (e) => e.preventDefault());
        sinon.spy(cta, 'click');
        return cta;
      };

      const setSdkReady = () => {
        window.aupsdk = { getOrchestratorContext: sinon.stub().resolves() };
        window.dispatchEvent(new CustomEvent(AUP_SDK_READY_EVENT));
      };

      beforeEach(() => {
        previousSdk = window.aupsdk;
        previousUrl = window.location.href;
        window.aupsdk = undefined;
        meta = createTag('meta', { name: 'aup-select', content: 'on' });
        document.head.append(meta);
        window.history.replaceState(null, '', `#${modalId}`);
        merchLog = sinon.spy();
        Log.reset();
        Log.use({
          append: ({ message, level, namespace }) => {
            if (namespace === 'mas/commerce/merch') merchLog(message, level);
          },
        });
      });

      afterEach(() => {
        meta.remove();
        window.aupsdk = previousSdk;
        window.history.replaceState(null, '', previousUrl);
        sinon.restore();
      });

      it('waits for the AUP SDK before reopening a deep-linked modal', async () => {
        const cta = createCta();
        const state = updateModalState({ cta });
        await delay(0);
        expect(cta.click.called).to.be.false;
        expect(modalState.isOpen).to.be.false;

        setSdkReady();

        expect(await state).to.be.true;
        expect(cta.click.calledOnce).to.be.true;
        expect(merchLog.calledWith(timeoutMessage)).to.be.false;
      });

      it('reopens the modal once when several CTAs share the hash', async () => {
        const ctas = [createCta(), createCta()];
        const states = ctas.map((cta) => updateModalState({ cta }));

        setSdkReady();
        await Promise.all(states);

        expect(ctas.filter((cta) => cta.click.called)).to.have.lengthOf(1);
      });

      it('waits for the AUP SDK on hash navigation', async () => {
        const cta = createCta();
        document.body.append(cta);
        try {
          const state = updateModalState();
          await delay(0);
          expect(cta.click.called).to.be.false;

          setSdkReady();

          expect(await state).to.be.true;
          expect(cta.click.calledOnce).to.be.true;
        } finally {
          cta.remove();
        }
      });

      it('does not reopen the modal if the hash changed while waiting', async () => {
        const cta = createCta();
        const state = updateModalState({ cta });
        window.history.replaceState(null, '', '#another-modal');

        setSdkReady();

        expect(await state).to.be.false;
        expect(cta.click.called).to.be.false;
      });

      it('cancels a pending restore when another AUP modal opens and restores its hash on close', async () => {
        const cta = createCta();
        const state = updateModalState({ cta });
        const otherCta = createTag('a', { 'data-modal': 'crm' });
        otherCta.isOpen3in1Modal = false;
        fetchCheckoutLinkConfigs.promise = Promise.resolve(CHECKOUT_LINK_CONFIGS);
        const action = await getModalAction([{
          offerType: 'BASE',
          productArrangement: { productFamily: 'ILLUSTRATOR' },
        }], { modal: true }, otherCta);
        try {
          action.aupHandler({ type: 'open', element: otherCta });
          expect(window.location.hash).to.equal('#crm-buy-illustrator');
          action.aupHandler({ type: 'close', element: otherCta });
          expect(window.location.hash).to.equal(`#${modalId}`);

          setSdkReady();

          expect(await state).to.be.false;
          expect(cta.click.called).to.be.false;
          expect(modalState.isOpen).to.be.false;
          expect(merchLog.calledWith(timeoutMessage)).to.be.false;
        } finally {
          action.aupHandler({ type: 'close', element: otherCta });
          setSdkReady();
          await state;
        }
      });

      it('does not restore a modal from a shared user-close notification', async () => {
        const cta = createCta();
        document.body.append(cta);
        const state = updateModalState();
        try {
          window.dispatchEvent(new Event('milo:modal:closed'));
          setSdkReady();

          expect(await state).to.be.false;
          expect(cta.click.called).to.be.false;
          expect(modalState.isOpen).to.be.false;
          expect(cta.dataset.clickDisabled).to.be.undefined;
        } finally {
          cta.remove();
          setSdkReady();
          await state;
        }
      });

      it('cancels a pending restore when a non-checkout SDK workflow opens', async () => {
        const cta = createCta();
        const state = updateModalState({ cta });
        const dialog = document.createElement('div');
        dialog.id = 'aup-workflow-dialog';
        dialog.className = 'dialog-modal aup-modal';
        document.body.append(dialog);
        try {
          window.dispatchEvent(new CustomEvent(
            'milo:modal:loaded',
            { detail: { id: dialog.id, hash: window.location.hash } },
          ));
          setSdkReady();
          await state;

          expect(cta.click.called).to.be.false;
          expect(dialog.isConnected).to.be.true;
          expect(document.getElementById('aup-workflow-dialog')).to.equal(dialog);
        } finally {
          dialog.remove();
          setSdkReady();
          await state;
        }
      });

      it('does not cancel the deep link when a locale prompt opens while waiting', async () => {
        const cta = createCta();
        const state = updateModalState({ cta });
        const dialog = createTag('div', { id: 'locale-modal-v2', class: 'dialog-modal' });
        document.body.append(dialog);
        try {
          window.dispatchEvent(new CustomEvent(
            'milo:modal:loaded',
            { detail: { id: dialog.id, hash: window.location.hash } },
          ));
          setSdkReady();

          expect(await state).to.be.true;
          expect(cta.click.calledOnce).to.be.true;
          expect(dialog.isConnected).to.be.true;
        } finally {
          dialog.remove();
          setSdkReady();
          await state;
        }
      });

      it('cancels a pending restore when a legacy checkout attempt fails and restores the hash', async () => {
        const cta = createCta();
        const state = updateModalState({ cta });
        const otherCta = createTag('a', { href: '#', 'data-modal': 'twp' });
        otherCta.isOpen3in1Modal = true;
        await openModal(new CustomEvent('test'), undefined, 'TRIAL', 'other-checkout', undefined, otherCta);
        expect(modalState.isOpen).to.be.false;
        window.history.pushState(null, '', `#${modalId}`);

        setSdkReady();

        await state;
        expect(cta.click.called).to.be.false;
        expect(modalState.isOpen).to.be.false;
      });

      it('allows a fresh navigation restore after canceling the previous SDK wait', async () => {
        const cta = createCta();
        document.body.append(cta);
        const state = updateModalState();
        try {
          window.history.replaceState(null, '', '#another-modal');
          await updateModalState();
          window.history.replaceState(null, '', `#${modalId}`);
          const newState = updateModalState();

          setSdkReady();

          expect(await newState).to.be.true;
          await state;
          expect(cta.click.calledOnce).to.be.true;
        } finally {
          cta.remove();
          setSdkReady();
          await state;
        }
      });

      it('reopens the modal immediately when the AUP SDK is ready', async () => {
        window.aupsdk = { getOrchestratorContext: sinon.stub().resolves() };
        const cta = createCta();

        const state = updateModalState({ cta });

        expect(cta.click.calledOnce).to.be.true;
        expect(await state).to.be.true;
        expect(merchLog.calledWith(timeoutMessage)).to.be.false;
      });

      it('reopens the modal immediately when AUP Select is off', async () => {
        meta.content = 'off';
        const cta = createCta();

        const state = updateModalState({ cta });

        expect(cta.click.calledOnce).to.be.true;
        expect(await state).to.be.true;
        expect(merchLog.calledWith(timeoutMessage)).to.be.false;
      });

      ['canceled', 'hash changed', 'another modal open'].forEach((reason) => {
        it(`does not log an SDK timeout when the restore is ${reason}`, async () => {
          const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
          try {
            const cta = createCta();
            const state = updateModalState({ cta });
            if (reason === 'canceled') await updateModalState({ closedByUser: true });
            if (reason === 'hash changed') window.history.replaceState(null, '', '#another-modal');
            if (reason === 'another modal open') modalState.isOpen = true;

            await clock.tickAsync(10000);
            await state;

            expect(cta.click.called).to.be.false;
            expect(merchLog.calledWith(timeoutMessage)).to.be.false;
          } finally {
            clock.restore();
          }
        });
      });

      it('ignores a readiness event until the SDK is actually available', async () => {
        const cta = createCta();
        const state = updateModalState({ cta });
        window.dispatchEvent(new CustomEvent(AUP_SDK_READY_EVENT));

        await delay(0);
        expect(cta.click.called).to.be.false;
        setSdkReady();
        expect(await state).to.be.true;
        expect(cta.click.calledOnce).to.be.true;
        expect(merchLog.calledWith(timeoutMessage)).to.be.false;
      });

      it('does not log a timeout if the SDK is available at the deadline without a ready event', async () => {
        const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        try {
          const cta = createCta();
          const state = updateModalState({ cta });
          await clock.tickAsync(9999);
          window.aupsdk = { getOrchestratorContext: sinon.stub().resolves() };
          await clock.tickAsync(1);

          expect(await state).to.be.true;
          expect(cta.click.calledOnce).to.be.true;
          expect(merchLog.calledWith(timeoutMessage)).to.be.false;
        } finally {
          clock.restore();
        }
      });

      it('logs the 10-second legacy fallback once per page through the merch logger', async () => {
        const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        try {
          const cta = createCta();
          const state = updateModalState({ cta });

          await clock.tickAsync(9999);
          expect(cta.click.called).to.be.false;
          expect(merchLog.calledWith(timeoutMessage)).to.be.false;
          await clock.tickAsync(1);

          expect(await state).to.be.true;
          expect(cta.click.calledOnce).to.be.true;
          expect(merchLog.withArgs(timeoutMessage).calledOnceWithExactly(timeoutMessage, 'info')).to.be.true;

          await updateModalState({ closedByUser: true });
          const ctas = [createCta(), createCta()];
          const states = ctas.map((nextCta) => updateModalState({ cta: nextCta }));
          await clock.tickAsync(10000);
          await Promise.all(states);

          expect(ctas.filter((nextCta) => nextCta.click.called)).to.have.lengthOf(1);
          expect(merchLog.withArgs(timeoutMessage).calledOnce).to.be.true;
        } finally {
          clock.restore();
        }
      });

      it('still falls back when Lana is not available', async () => {
        const previousLana = window.lana;
        const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        window.lana = undefined;
        try {
          const cta = createCta();
          const state = updateModalState({ cta });
          await clock.tickAsync(10000);

          expect(await state).to.be.true;
          expect(cta.click.calledOnce).to.be.true;
        } finally {
          window.lana = previousLana;
          clock.restore();
        }
      });
    });
  });

  describe('waitForAupSdk', () => {
    let previousSdk;

    beforeEach(() => {
      previousSdk = window.aupsdk;
      window.aupsdk = undefined;
    });

    afterEach(() => {
      window.aupsdk = previousSdk;
      sinon.restore();
    });

    it('resolves when the AUP SDK becomes ready', async () => {
      const onTimeout = sinon.spy();
      const ready = waitForAupSdk(10000, { onTimeout });
      window.aupsdk = { getOrchestratorContext: () => {} };
      window.dispatchEvent(new CustomEvent(AUP_SDK_READY_EVENT));
      expect(await ready).to.be.true;
      expect(onTimeout.called).to.be.false;
    });

    it('resolves false on timeout', async () => {
      const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const onTimeout = sinon.spy();
        const ready = waitForAupSdk(100, { onTimeout });
        await clock.tickAsync(99);
        expect(onTimeout.called).to.be.false;
        await clock.tickAsync(1);
        expect(await ready).to.be.false;
        expect(onTimeout.calledOnce).to.be.true;
      } finally {
        clock.restore();
      }
    });

    it('cancels the SDK wait and releases its listener and timeout', async () => {
      const controller = new AbortController();
      const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const addListener = sinon.spy(window, 'addEventListener');
      const removeListener = sinon.spy(window, 'removeEventListener');
      try {
        const initialTimers = clock.countTimers();
        const onTimeout = sinon.spy();
        const ready = waitForAupSdk(10000, { signal: controller.signal, onTimeout });
        const listener = addListener.withArgs(AUP_SDK_READY_EVENT).firstCall.args[1];
        controller.abort();
        const result = await Promise.race([ready, Promise.resolve('pending')]);

        expect(result).to.be.false;
        expect(clock.countTimers()).to.equal(initialTimers);
        expect(removeListener.calledWith(AUP_SDK_READY_EVENT, listener)).to.be.true;
        await clock.tickAsync(10000);
        expect(onTimeout.called).to.be.false;
      } finally {
        clock.restore();
      }
    });

    it('does not wait or report ready when the request is already aborted', async () => {
      const controller = new AbortController();
      controller.abort();
      window.aupsdk = { getOrchestratorContext: () => {} };

      expect(await waitForAupSdk(10000, { signal: controller.signal })).to.be.false;
    });
  });

  describe('locale settings', () => {
    it('should map correct commerce locale', async () => {
      [
        { prefix: '/ar', expectedLocale: 'es_AR' },
        { prefix: '/africa', expectedLocale: 'en_MU' },
        { prefix: '', expectedLocale: 'en_US' },
        { prefix: '/ae_ar', expectedLocale: 'ar_AE' },
      ].forEach(({ prefix, expectedLocale }) => {
        const wcsLocale = getMiloLocaleSettings({ prefix }).locale;
        expect(wcsLocale).to.be.equal(expectedLocale);
      });
    });
  });

  describe('getOptions method', () => {
    it('gets fragment id', () => {
      const a = document.createElement('a');
      a.setAttribute('href', 'https://mas.adobe.com/studio.html#content-type=merch-card-collection&path=acom&fragment=07b8be51-492a-4814-9953-a657fd3d9f67');
      expect(getOptions(a).fragment).to.equal('07b8be51-492a-4814-9953-a657fd3d9f67');
    });

    it('gets fragment id from query', () => {
      const a = document.createElement('a');
      a.setAttribute('href', 'https://mas.adobe.com/studio.html#content-type=merch-card-collection&path=acom&query=07b8be51-492a-4814-9953-a657fd3d9f67');
      expect(getOptions(a).fragment).to.equal('07b8be51-492a-4814-9953-a657fd3d9f67');
    });

    it('handles missing fragment id', () => {
      const a = document.createElement('a');
      a.setAttribute('href', 'https://mas.adobe.com/studio.html#content-type=merch-card-collection&path=acom');
      expect(getOptions(a).fragment).to.be.undefined;
    });
  });
  describe('Localize preview links', async () => {
    it('check if only preview URL is relative', async () => {
      const div = document.createElement('div');

      const a1 = document.createElement('a');
      a1.classList.add('link1');
      a1.setAttribute('href', 'https://main--milo--adobecom.aem.page/test/milo/path');
      div.append(a1);

      const a2 = document.createElement('a');
      a2.classList.add('link2');
      a2.setAttribute('href', 'https://main--cc--adobecom.aem.live/test/cc/path');
      div.append(a2);

      const a3 = document.createElement('a');
      a3.classList.add('link3');
      a3.setAttribute('href', 'https://mas.adobe.com/studio.html#content-type=merch-card-collection&path=acom');
      div.append(a3);

      const aNoHref = document.createElement('a');
      div.append(aNoHref);

      await localizePreviewLinks(div);

      expect(div.querySelector('.link1').getAttribute('href')).to.equal('/test/milo/path');
      expect(div.querySelector('.link2').getAttribute('href')).to.equal('/test/cc/path');
      expect(div.querySelector('.link3').getAttribute('href')).to.equal('https://mas.adobe.com/studio.html#content-type=merch-card-collection&path=acom');
    });
  });

  describe('isFallbackStepUsed', () => {
    it('returns true if modal is 3-in-1, fallbackStep is provided and 3-in-1 is disabled', () => {
      disable3in1();
      expect(isFallbackStepUsed({
        modal: 'twp',
        fallbackStep: 'commitment',
        wcsOsi: 'vQmS1H18A6_kPd0tYBgKnp-TQIF0GbT6p8SH8rWcLMs',
        checkoutClientId: 'doc_cloud',
      })).to.be.true;
      expect(isFallbackStepUsed({
        modal: 'd2p',
        fallbackStep: 'commitment',
        wcsOsi: 'vQmS1H18A6_kPd0tYBgKnp-TQIF0GbT6p8SH8rWcLMs',
        checkoutClientId: 'doc_cloud',
      })).to.be.true;
      expect(isFallbackStepUsed({
        modal: 'crm',
        fallbackStep: 'commitment',
        wcsOsi: 'vQmS1H18A6_kPd0tYBgKnp-TQIF0GbT6p8SH8rWcLMs',
        checkoutClientId: 'doc_cloud',
      })).to.be.true;
      document.querySelector('meta[name="mas-ff-3in1"]').remove();
    });

    it('returns false if 3-in-1 is enabled', () => {
      expect(isFallbackStepUsed({
        modal: 'crm',
        fallbackStep: 'commitment',
        wcsOsi: 'vQmS1H18A6_kPd0tYBgKnp-TQIF0GbT6p8SH8rWcLMs',
        checkoutClientId: 'adobe_com',
      })).to.be.false;
    });

    it('returns false if modal is not 3-in-1', () => {
      expect(isFallbackStepUsed({
        modal: undefined,
        fallbackStep: 'commitment',
        wcsOsi: 'vQmS1H18A6_kPd0tYBgKnp-TQIF0GbT6p8SH8rWcLMs',
        checkoutClientId: 'doc_cloud',
      })).to.be.false;
      expect(isFallbackStepUsed({
        modal: 'typo',
        fallbackStep: 'commitment',
        wcsOsi: 'vQmS1H18A6_kPd0tYBgKnp-TQIF0GbT6p8SH8rWcLMs',
        checkoutClientId: 'doc_cloud',
      })).to.be.false;
    });
  });

  describe('getWorkflowStep', () => {
    it('returns checkoutWorkflowStep if 3-in-1 is enabled', () => {
      const workflowStep = getWorkflowStep({
        wcsOsi: 'vQmS1H18A6_kPd0tYBgKnp-TQIF0GbT6p8SH8rWcLMs',
        modal: 'twp',
        fallbackStep: 'commitment',
        checkoutWorkflowStep: 'segmentation',
        checkoutClientId: 'doc_cloud',
      });
      expect(workflowStep).to.equal('segmentation');
    });

    it('returns checkoutWorkflowStep if fallbackStep is not provided', () => {
      disable3in1();
      const workflowStep = getWorkflowStep({
        wcsOsi: 'vQmS1H18A6_kPd0tYBgKnp-TQIF0GbT6p8SH8rWcLMs',
        modal: 'twp',
        fallbackStep: undefined,
        checkoutWorkflowStep: 'segmentation',
        checkoutClientId: 'adobe_com',
      });
      expect(workflowStep).to.equal('segmentation');
      document.querySelector('meta[name="mas-ff-3in1"]').remove();
    });

    it('returns fallbackStep if fallbackStep is provided, and 3-in-1 is disabled', () => {
      disable3in1();
      const workflowStep = getWorkflowStep({
        wcsOsi: 'vQmS1H18A6_kPd0tYBgKnp-TQIF0GbT6p8SH8rWcLMs',
        modal: 'twp',
        fallbackStep: 'commitment',
        checkoutWorkflowStep: 'segmentation',
        checkoutClientId: 'doc_cloud',
      });
      expect(workflowStep).to.equal('commitment');
      document.querySelector('meta[name="mas-ff-3in1"]').remove();
    });
  });

  describe('getMasComponentUrl', () => {
    it('returns correct URL based on masLibsBase and hostname', () => {
      // When masLibsBase is provided, use it regardless of hostname
      expect(getMasComponentUrl('commerce', 'https://main--mas--adobecom.aem.live/web-components/dist', 'www.adobe.com'))
        .to.equal('https://main--mas--adobecom.aem.live/web-components/dist/commerce.js');
      expect(getMasComponentUrl('merch-card', 'https://main--mas--adobecom.aem.live/web-components/dist', 'www.stage.adobe.com'))
        .to.equal('https://main--mas--adobecom.aem.live/web-components/dist/merch-card.js');

      // When masLibsBase is null and hostname is www.adobe.com, use Adobe prod URL
      expect(getMasComponentUrl('commerce', null, 'www.adobe.com'))
        .to.equal('https://www.adobe.com/mas/libs/commerce.js');

      // When masLibsBase is null and hostname is not www.adobe.com, use aem.live URL
      expect(getMasComponentUrl('commerce', null, 'www.stage.adobe.com'))
        .to.equal('https://main--mas--adobecom.aem.live/web-components/dist/commerce.js');
      expect(getMasComponentUrl('merch-card', null, 'main--cc--adobecom.aem.live'))
        .to.equal('https://main--mas--adobecom.aem.live/web-components/dist/merch-card.js');
      expect(getMasComponentUrl('commerce', null, 'localhost'))
        .to.equal('https://main--mas--adobecom.aem.live/web-components/dist/commerce.js');
    });
  });

  describe('getMerchCardTemplateBundles', () => {
    let lanaLog;

    beforeEach(() => {
      lanaLog = sinon.stub();
      window.lana = { log: lanaLog };
    });

    afterEach(() => {
      delete window.lana;
    });

    it('matches all-locale rules with and without locale prefix, .html optional', () => {
      expect(getMerchCardTemplateBundles('/acrobat/plans.html')).to.deep.equal(['dc']);
      expect(getMerchCardTemplateBundles('/acrobat/plans')).to.deep.equal(['dc']);
      expect(getMerchCardTemplateBundles('/fr/acrobat/plans.html', '/fr')).to.deep.equal(['dc']);
      expect(getMerchCardTemplateBundles('/ae_ar/acrobat/plans', '/ae_ar')).to.deep.equal(['dc']);
      expect(getMerchCardTemplateBundles('/express/pricing', '')).to.deep.equal(['express']);
      expect(lanaLog.called).to.be.false;
    });

    it('matches exact pages without trailing slash and every sub page with it', () => {
      expect(getMerchCardTemplateBundles('/acrobat/plans/business.html')).to.not.deep.equal(['dc']);
      expect(getMerchCardTemplateBundles('/products/photoshop.html')).to.deep.equal(['cc']);
      expect(getMerchCardTemplateBundles('/de/creativecloud/plans.html', '/de')).to.deep.equal(['cc']);
      expect(getMerchCardTemplateBundles('/products/firefly/features/generate.html')).to.deep.equal(['firefly']);
      expect(getMerchCardTemplateBundles('/products/firefly.html')).to.deep.equal(['cc']);
    });

    it('matches the creativecloud landing page itself, not only the pages under it', () => {
      expect(getMerchCardTemplateBundles('/creativecloud.html')).to.deep.equal(['cc']);
      expect(getMerchCardTemplateBundles('/creativecloud')).to.deep.equal(['cc']);
      expect(getMerchCardTemplateBundles('/de/creativecloud.html', '/de')).to.deep.equal(['cc']);
      expect(getMerchCardTemplateBundles('/creativecloud/business.html')).to.deep.equal(['cc']);
      expect(getMerchCardTemplateBundles('/creativecloud-plans.html')).to.not.deep.equal(['cc']);
    });

    it('prefers the longest matching rule', () => {
      expect(getMerchCardTemplateBundles('/products/catalog.html')).to.deep.equal(['catalog']);
      expect(getMerchCardTemplateBundles('/jp/products/catalog', '/jp')).to.deep.equal(['catalog']);
      expect(getMerchCardTemplateBundles('/products/catalog/extra.html')).to.deep.equal(['cc']);
      expect(getMerchCardTemplateBundles('/products/firefly/plans.html')).to.deep.equal(['firefly']);
    });

    it('matches locale-specific rules only on that exact path and prefers them', () => {
      const rules = {
        'acrobat/plans': 'dc',
        '/fr/acrobat/plans': 'cc',
        '/de/products/': 'express',
        'products/catalog': 'catalog',
      };
      expect(getMerchCardTemplateBundles('/fr/acrobat/plans.html', '/fr', rules)).to.deep.equal(['cc']);
      expect(getMerchCardTemplateBundles('/acrobat/plans.html', '', rules)).to.deep.equal(['dc']);
      expect(getMerchCardTemplateBundles('/de/acrobat/plans.html', '/de', rules)).to.deep.equal(['dc']);
      expect(getMerchCardTemplateBundles('/de/products/catalog.html', '/de', rules)).to.deep.equal(['express']);
      expect(getMerchCardTemplateBundles('/fr/products/catalog.html', '/fr', rules)).to.deep.equal(['catalog']);
    });

    it('does not strip a locale prefix that is only a partial path segment', () => {
      expect(getMerchCardTemplateBundles('/fresh/acrobat/plans.html', '/fr')).to.deep.equal(MERCH_CARD_TEMPLATE_BUNDLES);
    });

    it('returns every web bundle when no rule matches, without logging (the loader logs)', () => {
      expect(getMerchCardTemplateBundles('/unknown/page.html', ''))
        .to.deep.equal(['dc', 'catalog', 'cc', 'firefly', 'express']);
      expect(lanaLog.called).to.be.false;
    });
  });

  describe('loadMerchCardWithTemplates', () => {
    const CARD_URL = 'https://main--mas--adobecom.aem.live/web-components/dist/merch-card.js';
    let lanaLog;
    let customElementsGet;

    const deferred = () => {
      let resolve;
      let reject;
      const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
      return { promise, resolve, reject };
    };

    const stubMerchCard = (MerchCard) => {
      const originalGet = customElements.get.bind(customElements);
      customElementsGet = sinon.stub(customElements, 'get')
        .callsFake((name) => (name === 'merch-card' ? MerchCard : originalGet(name)));
    };

    beforeEach(() => {
      lanaLog = sinon.stub();
      window.lana = { log: lanaLog };
    });

    afterEach(() => {
      customElementsGet?.restore();
      customElementsGet = undefined;
      delete window.lana;
    });

    it('loads the matched bundle next to merch-card.js (non-prod, prod, masLibs, locale)', async () => {
      const load = sinon.stub().resolves({});
      await loadMerchCardWithTemplates(CARD_URL, null, { hostname: 'main--cc--adobecom.aem.live', pathname: '/acrobat/plans.html', load });
      expect(load.args.map(([url]) => url)).to.have.members([
        CARD_URL,
        'https://main--mas--adobecom.aem.live/web-components/dist/templates/dc.js',
      ]);

      load.resetHistory();
      await loadMerchCardWithTemplates('https://www.adobe.com/mas/libs/merch-card.js', null, {
        hostname: 'www.adobe.com',
        pathname: '/fr/products/catalog.html',
        localePrefix: '/fr',
        load,
      });
      expect(load.args.map(([url]) => url)).to.have.members([
        'https://www.adobe.com/mas/libs/merch-card.js',
        'https://www.adobe.com/mas/libs/templates/catalog.js',
      ]);

      load.resetHistory();
      const masLibsBase = 'https://feature--mas--adobecom.aem.live/web-components/dist';
      await loadMerchCardWithTemplates(`${masLibsBase}/merch-card.js`, masLibsBase, { hostname: 'www.stage.adobe.com', pathname: '/express/pricing', load });
      expect(load.args.map(([url]) => url)).to.have.members([
        `${masLibsBase}/merch-card.js`,
        `${masLibsBase}/templates/express.js`,
      ]);
    });

    it('loads every web bundle when no rule matches', async () => {
      const load = sinon.stub().resolves({});
      await loadMerchCardWithTemplates(CARD_URL, null, { hostname: 'localhost', pathname: '/no/rule.html', load });
      expect(load.args.map(([url]) => url)).to.have.members([
        CARD_URL,
        ...MERCH_CARD_TEMPLATE_BUNDLES.map((bundle) => `https://main--mas--adobecom.aem.live/web-components/dist/templates/${bundle}.js`),
      ]);
      expect(lanaLog.calledOnce).to.be.true;
      expect(lanaLog.firstCall.args[0]).to.include('/no/rule.html');
      expect(lanaLog.firstCall.args[1]).to.deep.include({ tags: 'merch' });
    });

    it('starts merch-card.js and the bundle in parallel and resolves when both are done', async () => {
      const card = deferred();
      const bundle = deferred();
      const cardModule = { name: 'merch-card' };
      const load = sinon.stub();
      load.withArgs(CARD_URL).returns(card.promise);
      load.returns(bundle.promise);
      let resolved = false;
      const promise = loadMerchCardWithTemplates(CARD_URL, null, { hostname: 'localhost', pathname: '/acrobat/plans', load })
        .then((module) => { resolved = true; return module; });
      expect(load.callCount).to.equal(2);
      card.resolve(cardModule);
      await delay(0);
      expect(resolved).to.be.false;
      bundle.resolve({});
      expect(await promise).to.equal(cardModule);
    });

    it('ignores bundle failures silently with MAS without whenTemplate', async () => {
      stubMerchCard({});
      const cardModule = {};
      const load = sinon.stub();
      load.withArgs(CARD_URL).resolves(cardModule);
      load.rejects(new Error('404'));
      expect(await loadMerchCardWithTemplates(CARD_URL, null, { hostname: 'localhost', pathname: '/acrobat/plans', load }))
        .to.equal(cardModule);
      expect(lanaLog.called).to.be.false;
    });

    it('logs bundle failures to LANA with MAS that has whenTemplate, without rejecting', async () => {
      stubMerchCard({ whenTemplate: () => {} });
      const cardModule = {};
      const load = sinon.stub();
      load.withArgs(CARD_URL).resolves(cardModule);
      load.rejects(new Error('404'));
      expect(await loadMerchCardWithTemplates(CARD_URL, null, { hostname: 'localhost', pathname: '/acrobat/plans', load }))
        .to.equal(cardModule);
      expect(lanaLog.calledOnce).to.be.true;
      expect(lanaLog.firstCall.args[0]).to.include('dc').and.include('404');
    });

    it('rejects when merch-card.js itself fails', async () => {
      const load = sinon.stub();
      load.withArgs(CARD_URL).rejects(new Error('card failed'));
      load.resolves({});
      let error;
      try {
        await loadMerchCardWithTemplates(CARD_URL, null, { hostname: 'localhost', pathname: '/acrobat/plans', load });
      } catch (e) {
        error = e;
      }
      expect(error?.message).to.equal('card failed');
    });
  });

  describe('getMasLibsBaseUrl', () => {
    const originalHref = window.location.href;

    afterEach(() => {
      window.history.pushState({}, '', originalHref);
    });

    it('returns correct base URL for all maslibs parameter variations', () => {
      // No maslibs parameter
      window.history.pushState({}, '', '/');
      expect(getMasLibsBaseUrl()).to.be.null;

      // Empty maslibs parameter
      window.history.pushState({}, '', '/?maslibs=');
      expect(getMasLibsBaseUrl()).to.be.null;

      // Local development
      window.history.pushState({}, '', '/?maslibs=local');
      expect(getMasLibsBaseUrl()).to.equal('http://localhost:3000');

      // Main branch
      window.history.pushState({}, '', '/?maslibs=main');
      expect(getMasLibsBaseUrl()).to.equal('https://main--mas--adobecom.aem.live');

      // Feature branch (simple name)
      window.history.pushState({}, '', '/?maslibs=feature-branch');
      expect(getMasLibsBaseUrl()).to.equal('https://feature-branch--mas--adobecom.aem.live');

      // Full branch name with --mas--
      window.history.pushState({}, '', '/?maslibs=mybranch--mas--adobecom');
      expect(getMasLibsBaseUrl()).to.equal('https://mybranch--mas--adobecom.aem.live');

      // Branch name with -- but not --mas--
      window.history.pushState({}, '', '/?maslibs=feature--other--repo');
      expect(getMasLibsBaseUrl()).to.equal('https://feature--other--repo.aem.live');
    });

    it('always uses .aem.live (never .aem.page regardless of hostname)', () => {
      // MWPW-189073: base URL always uses .aem.live, not hostname-based .page vs .live
      window.history.pushState({}, '', '/?maslibs=main');
      const url = getMasLibsBaseUrl();
      expect(url).to.include('.aem.live');
      expect(url).to.not.include('.aem.page');
      window.history.pushState({}, '', '/?maslibs=some-branch');
      const url2 = getMasLibsBaseUrl();
      expect(url2).to.include('.aem.live');
      expect(url2).to.not.include('.aem.page');
    });

    it('returns null for hostile maslibs values (VULN-36379)', () => {
      const hostile = [
        'evil.com',
        'cdn.jsdelivr.net/gh/u/r@main--mas--aem',
        'evil.com%23',
        'a--b@evil.com',
        'evil.com:8080/x--y',
        'a----b',
        'a--b--c--d',
        '-a',
        'a-',
        'a--',
        // eslint-disable-next-line no-script-url -- payload must prove script URLs are rejected
        'javascript:alert(1)',
      ];
      hostile.forEach((payload) => {
        window.history.pushState({}, '', `/?maslibs=${payload}`);
        expect(getMasLibsBaseUrl(), payload).to.be.null;
      });
    });

    it('returns null for overlong maslibs values', () => {
      window.history.pushState({}, '', `/?maslibs=${'a'.repeat(200)}`);
      expect(getMasLibsBaseUrl()).to.be.null;
    });

    it('ignores maslibs on www.adobe.com (prod guard)', () => {
      window.history.pushState({}, '', '/?maslibs=feature-branch');
      expect(getMasLibsBaseUrl('www.adobe.com')).to.be.null;
      expect(getMasLibsBaseUrl('www.stage.adobe.com')).to.equal('https://feature-branch--mas--adobecom.aem.live');
    });
  });

  describe('getMasLibs', () => {
    const originalHref = window.location.href;

    afterEach(() => {
      window.history.pushState({}, '', originalHref);
    });

    it('returns correct web-components URL for maslibs parameter variations', () => {
      // No maslibs parameter
      window.history.pushState({}, '', '/');
      expect(getMasLibs()).to.be.null;

      // Local development
      window.history.pushState({}, '', '/?maslibs=local');
      expect(getMasLibs()).to.equal('http://localhost:3000/web-components/dist');

      // Main branch
      window.history.pushState({}, '', '/?maslibs=main');
      expect(getMasLibs()).to.equal('https://main--mas--adobecom.aem.live/web-components/dist');

      // Feature branch
      window.history.pushState({}, '', '/?maslibs=feature-branch');
      expect(getMasLibs()).to.equal('https://feature-branch--mas--adobecom.aem.live/web-components/dist');
    });
  });
});

describe('overrideOptions method', () => {
  const withRows = (rows) => setConfig({
    ...getConfig(),
    mep: { inBlock: { mas: { fragments: { f1: rows } } } },
  });

  it('sets pzn for card links', () => {
    withRows({ '': { action: 'replace', content: 't1', pzn: 'pzn-cc-lapsed' } });
    expect(overrideOptions('f1', { fragment: 'f1' })).to.deep.equal({ fragment: 't1', pzn: 'pzn-cc-lapsed' });
  });

  it('sets pzn for field links via the card-level row', () => {
    withRows({ '': { action: 'replace', content: 't1', pzn: 'pzn-cc-lapsed' } });
    expect(overrideOptions('f1', { fragment: 'f1', field: 'prices' }))
      .to.deep.equal({ fragment: 't1', field: 'prices', pzn: 'pzn-cc-lapsed' });
  });

  it('does not add pzn for commands without it', () => {
    withRows({ '': { action: 'replace', content: 't2' } });
    expect(overrideOptions('f1', { fragment: 'f1' })).to.deep.equal({ fragment: 't2' });
  });

  it('does not apply a card-level row without pzn to field links', () => {
    withRows({ '': { action: 'replace', content: 't2' } });
    const options = { fragment: 'f1', field: 'prices' };
    expect(overrideOptions('f1', options)).to.equal(options);
  });

  it('returns options unchanged when no command matches', () => {
    withRows({});
    const options = { fragment: 'f1' };
    expect(overrideOptions('f1', options)).to.equal(options);
  });
});

describe('isMasErrorEnv', () => {
  it('returns true for localhost', () => {
    expect(isMasErrorEnv('localhost:6456')).to.be.true;
  });

  it('returns true for aem.page', () => {
    expect(isMasErrorEnv('main--milo--adobecom.aem.page')).to.be.true;
  });

  it('returns false for aem.live', () => {
    expect(isMasErrorEnv('main--milo--adobecom.aem.live')).to.be.false;
  });

  it('returns false for stage.adobe.com', () => {
    expect(isMasErrorEnv('stage.adobe.com')).to.be.false;
  });

  it('returns false for www.adobe.com', () => {
    expect(isMasErrorEnv('www.adobe.com')).to.be.false;
  });
});

describe('createFragmentErrorEl', () => {
  let fetchStub;

  afterEach(() => {
    fetchStub?.restore();
  });

  it('shows Not Found badge when fragment API returns 404', async () => {
    fetchStub = sinon.stub(window, 'fetch').resolves(new Response('', { status: 404 }));
    const el = await createFragmentErrorEl('test-uuid', 'Card');
    expect(el.classList.contains('mas-frag-error')).to.be.true;
    expect(el.querySelector('.mas-frag-error-badge').textContent).to.equal('Not Found');
    expect(el.querySelector('.mas-frag-error-label').textContent).to.equal('Card:');
    expect(el.querySelector('.mas-frag-error-id').textContent).to.equal('test-uuid');
  });

  it('shows Load Error badge when fragment API returns non-404', async () => {
    fetchStub = sinon.stub(window, 'fetch').resolves(new Response('', { status: 500 }));
    const el = await createFragmentErrorEl('test-uuid', 'Card');
    expect(el.querySelector('.mas-frag-error-badge').textContent).to.equal('Load Error');
  });

  it('shows Load Error badge when fetch throws', async () => {
    fetchStub = sinon.stub(window, 'fetch').rejects(new Error('network error'));
    const el = await createFragmentErrorEl('test-uuid', 'Card');
    expect(el.querySelector('.mas-frag-error-badge').textContent).to.equal('Load Error');
  });

  it('uses Collection label for collections', async () => {
    fetchStub = sinon.stub(window, 'fetch').resolves(new Response('', { status: 404 }));
    const el = await createFragmentErrorEl('some-collection', 'Collection');
    expect(el.querySelector('.mas-frag-error-label').textContent).to.equal('Collection:');
    expect(el.querySelector('.mas-frag-error-id').textContent).to.equal('some-collection');
  });

  it('shows unknown when uuid is not provided', async () => {
    const el = await createFragmentErrorEl(null, 'Card');
    expect(el.querySelector('.mas-frag-error-id').textContent).to.equal('unknown');
    expect(el.querySelector('.mas-frag-error-badge').textContent).to.equal('Load Error');
  });

  it('shows Not Found when status 404 is passed directly without fetching', async () => {
    fetchStub = sinon.stub(window, 'fetch');
    const el = await createFragmentErrorEl('test-uuid', 'Card', 404);
    expect(el.querySelector('.mas-frag-error-badge').textContent).to.equal('Not Found');
    expect(fetchStub.called).to.be.false;
  });
});
