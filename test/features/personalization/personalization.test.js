/* eslint-disable no-underscore-dangle */
import { expect } from '@esm-bundle/chai';
import { readFile } from '@web/test-runner-commands';
import { assert, stub } from 'sinon';
import { getConfig, setConfig, isTrustedUrl, isSameOriginManifestPath } from '../../../libs/utils/utils.js';
import {
  handleFragmentCommand, applyPers, cleanAndSortManifestList, normalizePath,
  init, matchGlob, createContent, combineMepSources, buildVariantInfo, addSectionAnchors,
  fetchData, DATA_TYPE, categorizeActions, replaceInner, deleteMarkedEls, handleTwpButtons,
  toRumExperimentSlug, getRumExperimentData,
} from '../../../libs/features/personalization/personalization.js';
import mepSettings from './mepSettings.js';
import mepSettingsPreview from './mepPreviewSettings.js';

document.head.innerHTML = await readFile({ path: './mocks/metadata.html' });
document.body.innerHTML = await readFile({ path: './mocks/personalization.html' });

const getFetchPromise = (data, type = 'json') => new Promise((resolve) => {
  resolve({
    ok: true,
    [type]: () => data,
  });
});

const setFetchResponse = (data, type = 'json') => {
  window.fetch = stub().returns(getFetchPromise(data, type));
};

async function loadManifestAndSetResponse(manifestPath) {
  let manifestJson = await readFile({ path: manifestPath });
  manifestJson = JSON.parse(manifestJson);
  setFetchResponse(manifestJson);
}

// Note that the manifestPath doesn't matter as we stub the fetch
describe('Functional Test', () => {
  before(() => {
    // Add custom keys so tests doesn't rely on real data
    const config = getConfig();
    config.env = { name: 'prod' };
    config.locale = { ietf: 'en-US', prefix: '' };
    config.consumerEntitlements = {
      '11111111-aaaa-bbbb-6666-cccccccccccc': 'my-special-app',
      '22222222-xxxx-bbbb-7777-cccccccccccc': 'fireflies',
    };
  });

  it('Invalid selector should not fail page render and rest of items', async () => {
    await loadManifestAndSetResponse('./mocks/manifestInvalid.json');

    expect(document.querySelector('.marquee')).to.not.be.null;
    expect(document.querySelector('a[href="/test/features/personalization/mocks/fragments/insertafter2"]')).to.be.null;
    await init(mepSettings);
    const fragment = document.querySelector('a[href="/test/features/personalization/mocks/fragments/insertafter2"]');
    expect(fragment).to.not.be.null;
    expect(fragment.parentElement.previousElementSibling.className).to.equal('marquee');
    // TODO: add check for after3
  });

  it('Can select elements using block-#', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/personalization.html' });
    await loadManifestAndSetResponse('./mocks/manifestBlockNumber.json');

    const firstMarquee = document.getElementsByClassName('marquee')[0];
    const secondMarquee = document.getElementsByClassName('marquee')[1];
    expect(firstMarquee).to.not.be.null;
    expect(secondMarquee).to.not.be.null;
    expect(document.querySelector('a[href="/fragments/replace/marquee/r2c1"]')).to.be.null;
    expect(document.querySelector('a[href="/fragments/replace/marquee-2/r3c2"]')).to.be.null;

    await init(mepSettings);

    const fragment = document.querySelector('a[href="/fragments/replace/marquee/r2c1"]');
    const secondFrag = document.querySelector('a[href="/fragments/replace/marquee-2/r2c2"]');
    expect(fragment).to.not.be.null;
    expect(secondFrag).to.not.be.null;

    const firstMarqueeReplacedCell = firstMarquee.querySelector('a[href="/fragments/replace/marquee/r2c1"]');
    const secondMarqueeReplacedCell = secondMarquee.querySelector('a[href="/fragments/replace/marquee-2/r2c2"]');
    expect(firstMarqueeReplacedCell.href).to.equal(fragment.href);
    expect(secondMarqueeReplacedCell.href).to.equal(secondFrag.href);
  });

  it('Can select blocks using section and block indexs', async () => {
    await loadManifestAndSetResponse('./mocks/manifestSectionBlock.json');

    expect(document.querySelector('.custom-block-1')).to.not.be.null;
    expect(document.querySelector('.custom-block-2')).to.not.be.null;

    await init(mepSettings);

    expect(document.querySelector('.custom-block-1')).to.be.null;
    expect(document.querySelector('.custom-block-2')).to.be.null;
  });

  it('should not normalize absolute path to a script file, if the file is hosted in DAM', async () => {
    const DAMpath = 'https://www.adobe.com/content/dam/cc/optimization/mwpw-168109/test.js';
    const nonDAMpath = 'https://www.adobe.com/foo/test.js';
    expect(normalizePath(DAMpath)).to.include('https://www.adobe.com');
    expect(normalizePath(nonDAMpath)).to.not.include('https://www.adobe.com');
  });

  it('preserves URLs with #_dnn without localizing or federating them', () => {
    const config = getConfig();
    const { locale } = config;
    config.locale = { ietf: 'fr-FR', prefix: '/fr' };
    try {
      [
        'https://www.adobe.com/foo?source=mep',
        'https://main--milo--adobecom.aem.live/foo',
        'https://www.adobe.com/federal/foo',
        'https://www.adobe.com/content/dam/foo.jpg',
        '/foo?source=mep',
      ].forEach((path) => {
        expect(normalizePath(`${path}#_dnn`)).to.equal(path);
      });
    } finally {
      config.locale = locale;
    }
  });

  it('still strips recognized origins with #_dnt or no opt-out marker', () => {
    expect(normalizePath('https://www.adobe.com/foo?source=mep#_dnt'))
      .to.equal('/foo?source=mep');
    expect(normalizePath('https://www.adobe.com/foo?source=mep#section'))
      .to.equal('/foo?source=mep#section');
  });

  it('scheduled manifest should apply changes if active (bts)', async () => {
    const config = getConfig();
    config.mep = {
      handleFragmentCommand,
      preview: false,
      variantOverride: {},
      highlight: false,
      targetEnabled: false,
      experiments: [],
      promises: {},
      consentState: { performance: true, advertising: true },
    };
    const promoMepSettings = [
      {
        manifestPath: '/promos/bts/manifest.json',
        disabled: false,
        event: { name: 'bts', start: new Date('2023-11-24T13:00:00+00:00'), end: new Date('2222-11-24T13:00:00+00:00') },
      },
    ];
    let manifestJson = await readFile({ path: './mocks/manifestScheduledActive.json' });
    manifestJson = JSON.parse(manifestJson);
    setFetchResponse(manifestJson);
    expect(document.querySelector('a[href="/test/features/personalization/mocks/fragments/insertafter3"]')).to.be.null;
    await applyPers({ manifests: promoMepSettings });

    const fragment = document.querySelector('a[href="/test/features/personalization/mocks/fragments/insertafter3"]');
    expect(fragment).to.not.be.null;

    expect(fragment.parentElement.previousElementSibling.className).to.equal('marquee');
  });

  it('scheduled manifest should not apply changes if not active (blackfriday)', async () => {
    const config = getConfig();
    config.mep = {
      handleFragmentCommand,
      preview: false,
      variantOverride: {},
      highlight: false,
      targetEnabled: false,
      experiments: [],
      promises: {},
    };
    const promoMepSettings = [
      {
        manifestPath: '/promos/blackfriday/manifest.json',
        disabled: true,
        event: { name: 'blackfriday', start: new Date('2022-11-24T13:00:00+00:00'), end: new Date('2022-11-24T13:00:00+00:00') },
      },
    ];
    await loadManifestAndSetResponse('./mocks/manifestScheduledInactive.json');
    expect(document.querySelector('a[href="/fragments/insertafter4"]')).to.be.null;
    await applyPers({ manifests: promoMepSettings });

    const fragment = document.querySelector('a[href="/fragments/insertafter4"]');
    expect(fragment).to.be.null;
  });

  it('disabled manifest should stay disabled even when variantOverride exists for another manifest', async () => {
    const config = getConfig();
    config.mep = {
      handleFragmentCommand,
      preview: false,
      variantOverride: { '/other/manifest.json': 'default' },
      highlight: false,
      targetEnabled: false,
      experiments: [],
      promises: {},
    };
    const promoMepSettings = [
      {
        manifestPath: '/promos/blackfriday/manifest.json',
        disabled: true,
        event: { name: 'blackfriday', start: new Date('2022-11-24T13:00:00+00:00'), end: new Date('2022-11-24T13:00:00+00:00') },
      },
    ];
    await loadManifestAndSetResponse('./mocks/manifestScheduledInactive.json');
    expect(document.querySelector('a[href="/fragments/insertafter4"]')).to.be.null;
    await applyPers({ manifests: promoMepSettings });

    const fragment = document.querySelector('a[href="/fragments/insertafter4"]');
    expect(fragment).to.be.null;
  });

  it('records a manifestErrors entry when the manifest fails to fetch (bad location)', async () => {
    const config = getConfig();
    config.mep = {
      handleFragmentCommand,
      preview: false,
      variantOverride: {},
      highlight: false,
      targetEnabled: false,
      experiments: [],
      promises: {},
      consentState: { performance: true, advertising: true },
    };
    window.fetch = stub().returns(Promise.resolve({ ok: false, status: 404, json: () => ({}), text: () => '' }));
    const badManifest = [{ name: 'Broken Manifest', manifestPath: '/promos/broken/manifest.json', disabled: false }];
    await applyPers({ manifests: badManifest });

    expect(config.mep.manifestErrors).to.deep.include({ name: 'Broken Manifest', manifestPath: '/promos/broken/manifest.json', error: 'Manifest', source: undefined });
  });

  it('records a manifestErrors entry when the manifest has no experience rows (lack of tabs)', async () => {
    const config = getConfig();
    config.mep = {
      handleFragmentCommand,
      preview: false,
      variantOverride: {},
      highlight: false,
      targetEnabled: false,
      experiments: [],
      promises: {},
      consentState: { performance: true, advertising: true },
    };
    setFetchResponse({ data: [] });
    const emptyManifest = [{ name: 'Empty Manifest', manifestPath: '/promos/empty/manifest.json', disabled: false }];
    await applyPers({ manifests: emptyManifest });

    expect(config.mep.manifestErrors).to.deep.include({ name: 'Empty Manifest', manifestPath: '/promos/empty/manifest.json', error: 'Experience columns', source: undefined });
  });

  it('fires "was served" analytics when the consent requirement is met', async () => {
    const config = getConfig();
    config.mep = {
      handleFragmentCommand,
      preview: false,
      variantOverride: {},
      highlight: false,
      targetEnabled: false,
      experiments: [],
      promises: {},
      consentState: { performance: true, advertising: true },
    };
    setFetchResponse({
      info: {
        data: [
          { key: 'manifest-type', value: 'Personalization' },
          { key: 'manifest-consent-type', value: 'Personalized offer' },
        ],
      },
      experiences: { data: [{ action: 'replace', selector: 'body', 'target-var1': 'target-var1' }] },
    });
    const trackStub = stub();
    window._satellite = { track: trackStub };
    const manifest = [{ manifestPath: '/promos/consent-served/manifest.json', disabled: false }];
    await applyPers({ manifests: manifest });

    expect(trackStub.calledOnce).to.be.true;
    const [, payload] = trackStub.firstCall.args;
    expect(payload.xdm.web.webInteraction.name).to.equal('manifest was served');
    delete window._satellite;
  });

  it('does not fire "was served" analytics when the consent requirement is promo or no offer changes', async () => {
    const config = getConfig();
    config.mep = {
      handleFragmentCommand,
      preview: false,
      variantOverride: {},
      highlight: false,
      targetEnabled: false,
      experiments: [],
      promises: {},
      consentState: { performance: true, advertising: true },
    };
    setFetchResponse({
      info: {
        data: [
          { key: 'manifest-type', value: 'Personalization' },
          { key: 'manifest-consent-type', value: 'Promo or no offer changes' },
        ],
      },
      experiences: { data: [{ action: 'replace', selector: 'body', 'target-var1': 'target-var1' }] },
    });
    const trackStub = stub();
    window._satellite = { track: trackStub };
    const manifest = [{ manifestPath: '/promos/consent-skipped/manifest.json', disabled: false }];
    await applyPers({ manifests: manifest });

    expect(trackStub.called).to.be.false;
    delete window._satellite;
  });

  it('test or promo manifest', async () => {
    let config = getConfig();
    config.mep = {};
    await loadManifestAndSetResponse('./mocks/manifestTestOrPromo.json');
    config = getConfig();
    await init(mepSettings);
    expect(config.mep?.martech).to.be.undefined;
  });

  it('should choose chrome & logged out (using nickname)', async () => {
    await loadManifestAndSetResponse('./mocks/manifestWithAmpersand.json');
    await init(mepSettings);
    const config = getConfig();
    expect(config.mep?.martech).to.equal('|my nickname|ampersand');
  });

  it('should choose not firefox', async () => {
    await loadManifestAndSetResponse('./mocks/manifestWithNot.json');
    await init(mepSettings);
    const config = getConfig();
    expect(config.mep?.martech).to.equal('|not firefox|not');
  });

  it('should not error when nickname has multiple colons', async () => {
    await loadManifestAndSetResponse('./mocks/manifestWithNicknames.json');
    const tempMepSettings = {
      mepParam: '/path/to/manifest.json--pzn2: param-nickname=double:',
      mepHighlight: false,
      mepButton: false,
      pzn: '/path/to/manifest.json',
      promo: false,
      target: false,
      promises: {},
    };
    await init(tempMepSettings);
    const config = getConfig();
    console.log('test: ', config);
    expect(config.mep?.martech).to.equal('|pzn2|manifest');
  });

  it('should not error when name nickname is empty', async () => {
    await loadManifestAndSetResponse('./mocks/manifestWithNicknames.json');
    const tempMepSettings = {
      mepParam: '/path/to/manifest.json--:param-nickname=start',
      mepHighlight: false,
      mepButton: false,
      pzn: '/path/to/manifest.json',
      promo: false,
      target: false,
      promises: {},
    };
    await init(tempMepSettings);
    const config = getConfig();
    expect(config.mep?.martech).to.equal('|:param-nickname|manifest');
  });

  it('should show nickname instead of original audience when using nicknames syntax', async () => {
    await loadManifestAndSetResponse('./mocks/manifestWithNicknames.json');
    const tempMepSettings = {
      mepParam: '/path/to/manifest.json--pzn2: param-nickname=true',
      mepHighlight: false,
      mepButton: false,
      pzn: '/path/to/manifest.json',
      promo: false,
      target: false,
      promises: {},
    };
    await init(tempMepSettings);
    const config = getConfig();
    expect(config.mep?.martech).to.equal('|pzn2|manifest');
  });

  it('should read and use entitlement data', async () => {
    setConfig(getConfig());
    const config = getConfig();
    config.consumerEntitlements = { 'consumer-defined-entitlement': 'fireflies' };
    config.entitlements = () => Promise.resolve(['indesign-any', 'fireflies', 'after-effects-any']);

    await loadManifestAndSetResponse('./mocks/manifestUseEntitlements.json');
    await init(mepSettings);
    expect(getConfig().mep?.martech).to.equal('|fireflies|manifest');
  });

  it('should resolve variants correctly with entitlements and tags exist', async () => {
    expect(buildVariantInfo(['cc-all-apps-any & desktop'])).to.deep.equal({
      allNames: [
        'cc-all-apps-any',
        'desktop',
      ],
      'cc-all-apps-any & desktop': [
        'cc-all-apps-any & desktop',
      ],
    });
    expect(buildVariantInfo(['desktop & cc-all-apps-any'])).to.deep.equal({
      allNames: [
        'desktop',
        'cc-all-apps-any',
      ],
      'desktop & cc-all-apps-any': [
        'desktop & cc-all-apps-any',
      ],
    });
    expect(buildVariantInfo(['cc-all-apps-any'])).to.deep.equal({
      allNames: [
        'cc-all-apps-any',
      ],
      'cc-all-apps-any': [
        'cc-all-apps-any',
      ],
    });
    expect(buildVariantInfo(['phone, cc-all-apps-any'])).to.deep.equal({
      allNames: [
        'phone',
        'cc-all-apps-any',
      ],
      'phone, cc-all-apps-any': [
        'phone',
        'cc-all-apps-any',
      ],
    });
    expect(buildVariantInfo(['cc-all-apps-any, not desktop'])).to.deep.equal({
      allNames: [
        'cc-all-apps-any',
        'desktop',
      ],
      'cc-all-apps-any, not desktop': [
        'cc-all-apps-any',
        'not desktop',
      ],
    });
    expect(buildVariantInfo(['phone & not cc-all-apps-any'])).to.deep.equal({
      allNames: [
        'phone',
        'cc-all-apps-any',
      ],
      'phone & not cc-all-apps-any': [
        'phone & not cc-all-apps-any',
      ],
    });
    expect(buildVariantInfo(['not phone & not cc-all-apps-any'])).to.deep.equal({
      allNames: [
        'phone',
        'cc-all-apps-any',
      ],
      'not phone & not cc-all-apps-any': [
        'not phone & not cc-all-apps-any',
      ],
    });
    expect(buildVariantInfo(['not cc-free & not cc-all-apps-any'])).to.deep.equal({
      allNames: [
        'cc-free',
        'cc-all-apps-any',
      ],
      'not cc-free & not cc-all-apps-any': [
        'not cc-free & not cc-all-apps-any',
      ],
    });
    expect(buildVariantInfo(['not cc-free, not cc-all-apps-any'])).to.deep.equal({
      allNames: [
        'cc-free',
        'cc-all-apps-any',
      ],
      'not cc-free, not cc-all-apps-any': [
        'not cc-free',
        'not cc-all-apps-any',
      ],
    });
    expect(buildVariantInfo(['not cc-free, not cc-all-apps-any', 'desktop & cc-paid, ios'])).to.deep.equal({
      allNames: [
        'cc-free',
        'cc-all-apps-any',
        'desktop',
        'cc-paid',
        'ios',
      ],
      'not cc-free, not cc-all-apps-any': [
        'not cc-free',
        'not cc-all-apps-any',
      ],
      'desktop & cc-paid, ios': [
        'desktop & cc-paid',
        'ios',
      ],
    });
  });

  it('invalid selector should output error to console in preview mode', async () => {
    window.console.log = stub();
    await loadManifestAndSetResponse('./mocks/manifestInvalidSelector.json');
    await init(mepSettingsPreview);
    assert.calledWith(window.console.log, 'Invalid selector: ');
    window.console.log.reset();
  });

  it('invalid selector should not output error to console if not in preview mode', async () => {
    window.console.log = stub();
    await loadManifestAndSetResponse('./mocks/manifestInvalidSelector.json');
    await init(mepSettings);
    assert.neverCalledWith(window.console.log, 'Invalid selector: ');
    window.console.log.reset();
  });

  it('missing selector should output error to console if in preview mode', async () => {
    window.console.log = stub();
    await loadManifestAndSetResponse('./mocks/manifestEmptyAction.json');
    await init(mepSettingsPreview);
    assert.calledWith(window.console.log, 'Row found with empty action field: ');
    window.console.log.reset();
  });

  it('skips the LCP check setup in preview without ?meplcp', async () => {
    await loadManifestAndSetResponse('./mocks/manifestWithNot.json');
    await init(mepSettingsPreview);
    const { lcpCheck, lcpExperiments, lcpSection } = getConfig().mep;
    expect(lcpCheck).to.be.false;
    expect(lcpExperiments).to.be.undefined;
    expect(lcpSection).to.be.undefined;
  });

  it('keeps variants and a pre-decoration LCP section clone with ?meplcp', async () => {
    const { href } = window.location;
    window.history.replaceState({}, '', `${window.location.pathname}?mepLCP`);
    await loadManifestAndSetResponse('./mocks/manifestWithNot.json');
    const firstSection = document.querySelector('body > main > div');
    try {
      await init(mepSettingsPreview);
    } finally {
      window.history.replaceState({}, '', href);
    }
    const { lcpCheck, lcpExperiments, lcpSection } = getConfig().mep;
    expect(lcpCheck).to.be.true;
    expect(Object.keys(lcpExperiments[0].variants)).to.not.be.empty;
    expect(lcpSection.clone).to.not.equal(firstSection);
    expect(lcpSection.clone.tagName).to.equal(firstSection.tagName);
  });

  it('updateMetadata should be able to add and change metadata', async () => {
    let manifestJson = await readFile({ path: './mocks/actions/manifestUpdateMetadata.json' });
    manifestJson = JSON.parse(manifestJson);
    setFetchResponse(manifestJson);

    const geoMetadata = document.querySelector('meta[name="georouting"]');
    expect(geoMetadata.content).to.equal('off');

    expect(document.querySelector('meta[name="mynewmetadata"]')).to.be.null;
    expect(document.querySelector('meta[property="og:title"]').content).to.equal('milo');
    expect(document.querySelector('meta[property="og:image"]')).to.be.null;

    await init(mepSettings);

    expect(geoMetadata.content).to.equal('on');
    expect(document.querySelector('meta[name="mynewmetadata"]').content).to.equal('woot');
    expect(document.querySelector('meta[property="og:title"]').content).to.equal('New Title');
    expect(document.querySelector('meta[property="og:image"]').content).to.equal('https://adobe.com/path/to/image.jpg');
  });

  it('updateFramework should create new framework stylesheet link', async () => {
    const config = getConfig();
    const libsPath = config.miloLibs || config.codeRoot;
    const c1Link = document.createElement('link');
    c1Link.rel = 'stylesheet';
    c1Link.href = `${libsPath}/styles/styles.css`;
    document.head.appendChild(c1Link);
    document.querySelector('meta[name="foundation"]')?.setAttribute('content', '');

    let manifestJson = await readFile({ path: './mocks/actions/manifestUpdateFramework.json' });
    manifestJson = JSON.parse(manifestJson);
    setFetchResponse(manifestJson);
    await init(mepSettings);

    expect(document.head.querySelector(`link[href="${libsPath}/c2/styles/styles.css"]`)).to.not.be.null;

    document.head.querySelector(`link[href="${libsPath}/styles/styles.css"]`)?.remove();
    document.head.querySelector(`link[href="${libsPath}/c2/styles/styles.css"]`)?.remove();
    document.querySelector('meta[name="foundation"]')?.setAttribute('content', '');
  });

  it('updateFramework should no-op when already on target foundation', async () => {
    const config = getConfig();
    const libsPath = config.miloLibs || config.codeRoot;
    document.querySelector('meta[name="foundation"]')?.setAttribute('content', 'c2');
    const c2Link = document.createElement('link');
    c2Link.rel = 'stylesheet';
    c2Link.href = `${libsPath}/c2/styles/styles.css`;
    document.head.appendChild(c2Link);

    let manifestJson = await readFile({ path: './mocks/actions/manifestUpdateFramework.json' });
    manifestJson = JSON.parse(manifestJson);
    setFetchResponse(manifestJson);
    await init(mepSettings);

    expect(document.head.querySelector(`link[href="${libsPath}/c2/styles/styles.css"]`)).to.not.be.null;

    document.head.querySelector(`link[href="${libsPath}/c2/styles/styles.css"]`)?.remove();
    document.querySelector('meta[name="foundation"]')?.setAttribute('content', '');
  });

  it('updateFramework should no-op when value is undefined', async () => {
    const config = getConfig();
    const libsPath = config.miloLibs || config.codeRoot;
    const c1Link = document.createElement('link');
    c1Link.rel = 'stylesheet';
    c1Link.href = `${libsPath}/styles/styles.css`;
    document.head.appendChild(c1Link);

    let manifestJson = await readFile({ path: './mocks/actions/manifestUpdateFramework.json' });
    manifestJson = JSON.parse(manifestJson);
    delete manifestJson.data[0].all;
    setFetchResponse(manifestJson);
    await init(mepSettings);

    expect(document.head.querySelector(`link[href="${libsPath}/styles/styles.css"]`)).to.not.be.null;
    document.head.querySelector(`link[href="${libsPath}/styles/styles.css"]`)?.remove();
  });

  it('updateFramework should no-op when value is empty string', async () => {
    const config = getConfig();
    const libsPath = config.miloLibs || config.codeRoot;
    const c1Link = document.createElement('link');
    c1Link.rel = 'stylesheet';
    c1Link.href = `${libsPath}/styles/styles.css`;
    document.head.appendChild(c1Link);

    let manifestJson = await readFile({ path: './mocks/actions/manifestUpdateFramework.json' });
    manifestJson = JSON.parse(manifestJson);
    manifestJson.data[0].all = '';
    setFetchResponse(manifestJson);
    await init(mepSettings);

    expect(document.head.querySelector(`link[href="${libsPath}/styles/styles.css"]`)).to.not.be.null;
    document.head.querySelector(`link[href="${libsPath}/styles/styles.css"]`)?.remove();
  });

  it('updateFramework should no-op for invalid values', async () => {
    const config = getConfig();
    const libsPath = config.miloLibs || config.codeRoot;
    const c1Link = document.createElement('link');
    c1Link.rel = 'stylesheet';
    c1Link.href = `${libsPath}/styles/styles.css`;
    document.head.appendChild(c1Link);

    let manifestJson = await readFile({ path: './mocks/actions/manifestUpdateFramework.json' });
    manifestJson = JSON.parse(manifestJson);
    manifestJson.data[0].all = 'banana';
    setFetchResponse(manifestJson);
    await init(mepSettings);

    expect(document.head.querySelector(`link[href="${libsPath}/styles/styles.css"]`)).to.not.be.null;
    document.head.querySelector(`link[href="${libsPath}/styles/styles.css"]`)?.remove();
  });

  it('updateFramework should create C1 stylesheet link when switching from C2', async () => {
    const config = getConfig();
    const libsPath = config.miloLibs || config.codeRoot;
    const c2Link = document.createElement('link');
    c2Link.rel = 'stylesheet';
    c2Link.href = `${libsPath}/c2/styles/styles.css`;
    document.head.appendChild(c2Link);
    document.querySelector('meta[name="foundation"]')?.setAttribute('content', 'c2');

    let manifestJson = await readFile({ path: './mocks/actions/manifestUpdateFramework.json' });
    manifestJson = JSON.parse(manifestJson);
    manifestJson.data[0].all = 'c1';
    setFetchResponse(manifestJson);
    await init(mepSettings);

    expect(document.head.querySelector(`link[href="${libsPath}/styles/styles.css"]`)).to.not.be.null;

    document.head.querySelector(`link[href="${libsPath}/c2/styles/styles.css"]`)?.remove();
    document.head.querySelector(`link[href="${libsPath}/styles/styles.css"]`)?.remove();
    document.querySelector('meta[name="foundation"]')?.setAttribute('content', '');
  });

  it('updateFramework should handle case-insensitive values', async () => {
    const config = getConfig();
    const libsPath = config.miloLibs || config.codeRoot;
    const c1Link = document.createElement('link');
    c1Link.rel = 'stylesheet';
    c1Link.href = `${libsPath}/styles/styles.css`;
    document.head.appendChild(c1Link);
    document.querySelector('meta[name="foundation"]')?.setAttribute('content', '');

    let manifestJson = await readFile({ path: './mocks/actions/manifestUpdateFramework.json' });
    manifestJson = JSON.parse(manifestJson);
    manifestJson.data[0].all = 'C2';
    setFetchResponse(manifestJson);
    await init(mepSettings);

    expect(document.head.querySelector(`link[href="${libsPath}/c2/styles/styles.css"]`)).to.not.be.null;

    document.head.querySelector(`link[href="${libsPath}/styles/styles.css"]`)?.remove();
    document.head.querySelector(`link[href="${libsPath}/c2/styles/styles.css"]`)?.remove();
    document.querySelector('meta[name="foundation"]')?.setAttribute('content', '');
  });

  it('will add id to the section div', async () => {
    addSectionAnchors(document);
    const sectionWithId = document.querySelector('#marquee-container');
    expect(sectionWithId).to.exist;
  });
});

describe('matchGlob function', () => {
  it('should match page', async () => {
    const result = matchGlob('/products/special-offers', '/products/special-offers');
    expect(result).to.be.true;
  });

  it('should match page with HTML extension', async () => {
    const result = matchGlob('/products/special-offers', '/products/special-offers.html');
    expect(result).to.be.true;
  });

  it('should not match child page', async () => {
    const result = matchGlob('/products/special-offers', '/products/special-offers/free-download');
    expect(result).to.be.false;
  });

  it('should match child page', async () => {
    const result = matchGlob('/products/special-offers**', '/products/special-offers/free-download');
    expect(result).to.be.true;
  });

  it('should hide the wrapping <p> for the delayed modal anchor', async () => {
    const parent = document.createElement('div');
    const el = document.createElement('div');
    parent.appendChild(el);
    const wrapper = await createContent(
      el,
      {
        content: '/fragments/promos/path-to-promo/#modal-hash:delay=1',
        manifestId: 'manifest',
        targetManifestId: '',
        action: 'insertAfter',
        modifiers: [],
      },
    );
    expect(wrapper.tagName).to.equal('P');
    expect(wrapper.classList.contains('hide-block')).to.be.true;
  });

  it('keeps a section-level delayed modal hidden after loadArea resets the section class', async () => {
    const main = document.createElement('main');
    const el = document.createElement('div');
    main.appendChild(el);
    const wrapper = await createContent(
      el,
      {
        content: '/fragments/promos/path-to-promo/#modal-hash:delay=1',
        manifestId: 'manifest',
        targetManifestId: '',
        action: 'insertafter',
        modifiers: [],
      },
    );
    // hide-block must sit on an inner node, not the top-level div loadArea reclasses to `section`
    expect(wrapper.tagName).to.equal('DIV');
    expect(wrapper.classList.contains('hide-block')).to.be.false;
    const anchor = wrapper.querySelector('a');
    expect(anchor.closest('.hide-block')).to.not.be.null;
    wrapper.className = 'section'; // simulate utils.js loadArea section-class reset
    expect(anchor.closest('.hide-block')).to.not.be.null;
  });
  describe('removed media', () => {
    let prevMep;
    beforeEach(() => {
      const config = getConfig();
      prevMep = config.mep;
      config.mep = {};
    });
    afterEach(() => { getConfig().mep = prevMep; });

    it('records media of elements MEP deletes', () => {
      const root = document.createElement('div');
      root.innerHTML = '<div class="p13n-deleted"><picture><source srcset="./media_1a.png?width=750"><source srcset="./media_1a.png?width=2000 1x"><img src="./media_1a.png?width=750"></picture><img src="/other.png"></div><img class="p13n-deleted" src="./media_1b.png">';
      deleteMarkedEls(root);
      expect(root.children.length).to.equal(0);
      expect([...getConfig().mep.removedMedia]).to.deep.equal([
        './media_1a.png?width=750',
        './media_1a.png?width=2000 1x',
        './media_1b.png',
      ]);
    });

    it('does not record images that failed to load', async () => {
      const root = document.createElement('div');
      document.body.append(root);
      try {
        await new Promise((resolve) => {
          root.innerHTML = '<div class="p13n-deleted"><img src="/does-not-exist/media_1broken.png"><picture><source srcset="/does-not-exist/media_1broken.png?w=2"><img src="/does-not-exist/media_1broken.png?w=1"></picture></div>';
          const imgs = [...root.querySelectorAll('img')];
          let pending = imgs.length;
          imgs.forEach((img) => img.addEventListener('error', () => { pending -= 1; if (!pending) resolve(); }, { once: true }));
        });
        deleteMarkedEls(root);
        expect(getConfig().mep.removedMedia).to.be.undefined;
      } finally {
        root.remove();
      }
    });

    it('records the original page media on replacePage', async () => {
      const main = document.createElement('div');
      main.innerHTML = '<div><picture><img src="./media_1rp.png?width=750"></picture></div>';
      setFetchResponse('<div><a href="/fragments/hero">frag</a></div>', 'text');
      expect(await replaceInner('/products/replacement', main)).to.be.true;
      expect([...getConfig().mep.removedMedia]).to.deep.equal(['./media_1rp.png?width=750']);
    });

    it('records nothing for deleted elements without media or when MEP is off', () => {
      const root = document.createElement('div');
      root.innerHTML = '<div class="p13n-deleted"><p>no media</p></div>';
      deleteMarkedEls(root);
      expect(getConfig().mep.removedMedia).to.be.undefined;
      getConfig().mep = undefined;
      root.innerHTML = '<img class="p13n-deleted" src="./media_1c.png">';
      expect(() => deleteMarkedEls(root)).to.not.throw();
      expect(root.children.length).to.equal(0);
    });
  });
});

describe('createContent sanitization', () => {
  it('sanitizes inline content on replace: keeps markup, drops script and event handlers', async () => {
    const el = document.createElement('div');
    el.textContent = 'old';
    const result = await createContent(el, {
      content: '<p>New <strong>copy</strong><img src="x" onerror="window.mepPersXss = true"></p><script>window.mepPersXss = true</script>',
      action: 'replace',
      modifiers: [],
    });
    expect(result).to.equal(el);
    expect(el.querySelector('strong').textContent).to.equal('copy');
    expect(el.querySelector('img').hasAttribute('onerror')).to.be.false;
    expect(!!el.querySelector('script')).to.be.false;
  });

  it('sanitizes inline content inserted into a new container', async () => {
    const el = document.createElement('div');
    const container = await createContent(el, {
      content: '<a href="javascript:alert(1)">link</a><img src="x" onerror="window.mepPersXss = true">',
      action: 'insertafter',
      modifiers: [],
    });
    expect(container.querySelector('a').hasAttribute('href')).to.be.false;
    expect(container.querySelector('img').hasAttribute('onerror')).to.be.false;
  });

  it('keeps a fragment path as anchor text instead of parsing it as markup', async () => {
    const parent = document.createElement('div');
    const el = document.createElement('div');
    parent.appendChild(el);
    const content = 'https://www.adobe.com/fragments/x<img src=x onerror="window.mepPersXss = true">';
    const wrapper = await createContent(el, { content, action: 'insertafter', modifiers: [] });
    const anchor = wrapper.querySelector('a');
    expect(!!anchor.querySelector('img')).to.be.false;
    expect(anchor.textContent).to.equal(content);
  });

  it('keeps leading <style> in inline content', async () => {
    const el = document.createElement('div');
    await createContent(el, { content: '<style>.x{color:red}</style><p>a</p>', action: 'replace', modifiers: [] });
    expect(el.firstElementChild.tagName).to.equal('STYLE');
    expect(el.querySelector('p').textContent).to.equal('a');
  });
});

describe('MEP Utils', () => {
  describe('combineMepSources', async () => {
    it('yields an empty list when everything is undefined', async () => {
      const manifests = await combineMepSources(undefined, undefined, undefined, undefined);
      expect(manifests.length).to.equal(0);
    });
    it('combines promos and personalization', async () => {
      document.head.innerHTML = await readFile({ path: '../../utils/mocks/mep/head-promo.html' });
      const promos = { manifestnames: 'pre-black-friday-global,black-friday-global' };
      const manifests = await combineMepSources('/pers/manifest.json', undefined, promos, undefined);
      expect(manifests.length).to.equal(3);
      expect(manifests[0].manifestPath).to.equal('/pers/manifest.json');
      expect(manifests[1].manifestPath).to.equal('/pre-black-friday.json');
      expect(manifests[2].manifestPath).to.equal('/black-friday.json');
    });
    it('combines promos and personalization and mep param', async () => {
      document.head.innerHTML = await readFile({ path: '../../utils/mocks/mep/head-promo.html' });
      const promos = { manifestnames: 'pre-black-friday-global,black-friday-global' };
      const manifests = await combineMepSources(
        '/pers/manifest.json',
        undefined,
        promos,
        '/pers/manifest.json--var1---/mep-param/manifest1.json--all---/mep-param/manifest2.json--all',
      );
      expect(manifests.length).to.equal(5);
      expect(manifests[0].manifestPath).to.equal('/pers/manifest.json');
      expect(manifests[1].manifestPath).to.equal('/pre-black-friday.json');
      expect(manifests[2].manifestPath).to.equal('/black-friday.json');
      expect(manifests[3].manifestPath).to.equal('/mep-param/manifest1.json');
      expect(manifests[4].manifestPath).to.equal('/mep-param/manifest2.json');
    });
    it('blocks absolute manifest URLs from mep param', async () => {
      const manifests = await combineMepSources(
        undefined,
        undefined,
        undefined,
        'https://attacker.com/manifest.json--all---https://evil.github.io/manifest--all',
      );
      expect(manifests.length).to.equal(0);
    });
    it('blocks trusted absolute manifest URLs from mep param', async () => {
      const manifests = await combineMepSources(
        undefined,
        undefined,
        undefined,
        'https://www.adobe.com/manifest.json--all',
      );
      expect(manifests.length).to.equal(0);
    });
    it('blocks protocol-relative manifest URLs from mep param', async () => {
      const manifests = await combineMepSources(
        undefined,
        undefined,
        undefined,
        '//evil.com/manifest.json--all',
      );
      expect(manifests.length).to.equal(0);
    });
    it('blocks manifest URLs that normalize to a cross-origin host', async () => {
      const manifests = await combineMepSources(
        undefined,
        undefined,
        undefined,
        [
          '/\\evil.com/manifest.json--all',
          '\\/evil.com/manifest.json--all',
          '/\t/evil.com/manifest.json--all',
          '/\n/evil.com/manifest.json--all',
          '/\r/evil.com/manifest.json--all',
        ].join('---'),
      );
      expect(manifests.length).to.equal(0);
    });
    it('blocks untrusted manifest URLs from personalization sources', async () => {
      const persValue = [
        '/\\evil.com/manifest.json',
        '\\/evil.com/manifest.json',
        'https://attacker.com/manifest.json',
      ].join(',');
      const manifests = await combineMepSources(
        persValue,
        persValue,
        undefined,
        undefined,
        persValue,
      );
      expect(manifests.length).to.equal(0);
    });
    it('blocks malformed scheme prefixes across all personalization sources', async () => {
      const bypassValue = [
        'https:/evil.com/manifest.json',
        'https:\\evil.com/manifest.json',
        'HTTPS:/evil.com/manifest.json',
        'http:/evil.com/manifest.json',
      ].join(',');
      const manifests = await combineMepSources(
        bypassValue,
        bypassValue,
        undefined,
        undefined,
        bypassValue,
      );
      expect(manifests.length).to.equal(0);
    });
    it('allows trusted AEM-hosted manifest URLs from personalization sources', async () => {
      const aemUrl = 'https://main--milo--adobecom.aem.page/path/manifest.json';
      const manifests = await combineMepSources(aemUrl, undefined, undefined, undefined);
      expect(manifests.length).to.equal(1);
      expect(manifests[0].manifestPath).to.equal(aemUrl);
    });
    it('allows relative manifest URLs from personalization sources', async () => {
      const manifests = await combineMepSources('/promos/manifest.json', undefined, undefined, undefined);
      expect(manifests.length).to.equal(1);
      expect(manifests[0].manifestPath).to.equal('/promos/manifest.json');
    });
    it('allows relative path manifest URLs from mep param', async () => {
      const manifests = await combineMepSources(
        undefined,
        undefined,
        undefined,
        '/path/manifest.json--all',
      );
      expect(manifests.length).to.equal(1);
    });
    it('allows federal manifest via mep param alongside repo manifests', async () => {
      const manifests = await combineMepSources(
        undefined,
        undefined,
        undefined,
        '/homepage/fragments/tests/site-redesign.json--target-var1---/federal/tests/mep/ace1151/ace1151-gnav-and-banners.json--all',
      );
      expect(manifests.length).to.equal(2);
      expect(manifests[0].manifestPath).to.equal('/homepage/fragments/tests/site-redesign.json');
      expect(manifests[1].manifestPath).to.equal('/federal/tests/mep/ace1151/ace1151-gnav-and-banners.json');
    });
  });
  describe('isTrustedUrl', () => {
    it('allows relative paths', () => {
      expect(isTrustedUrl('/path/to/script.js')).to.be.true;
      expect(isTrustedUrl('/content/dam/cc/test.js')).to.be.true;
    });
    it('allows trusted Adobe domains', () => {
      expect(isTrustedUrl('https://www.adobe.com/content/dam/cc/test.js')).to.be.true;
      expect(isTrustedUrl('https://main--milo--adobecom.aem.page/script.js')).to.be.true;
      expect(isTrustedUrl('https://main--milo--adobecom.aem.live/script.js')).to.be.true;
      expect(isTrustedUrl('https://main--milo--adobecom.hlx.page/script.js')).to.be.true;
      expect(isTrustedUrl('https://main--milo--adobecom.hlx.live/script.js')).to.be.true;
    });
    it('blocks untrusted external URLs', () => {
      expect(isTrustedUrl('https://attacker.com/script.js')).to.be.false;
      expect(isTrustedUrl('https://evil.github.io/script.js')).to.be.false;
      expect(isTrustedUrl('https://attacker.com/content/dam/fake.js')).to.be.false;
    });
    it('blocks non-adobecom aem/hlx domains', () => {
      expect(isTrustedUrl('https://evil--project--inc.aem.page/manifest.json')).to.be.false;
      expect(isTrustedUrl('https://evil--project--inc.hlx.live/script.js')).to.be.false;
      expect(isTrustedUrl('https://evildomainadobecom.hlx.page/script.js')).to.be.false;
    });
    it('blocks non-https protocols', () => {
      expect(isTrustedUrl('http://www.adobe.com/script.js')).to.be.false;
      expect(isTrustedUrl('data:text/javascript,alert(1)')).to.be.false;
    });
    it('blocks null/empty values', () => {
      expect(isTrustedUrl(null)).to.be.false;
      expect(isTrustedUrl(undefined)).to.be.false;
      expect(isTrustedUrl('')).to.be.false;
    });
    it('blocks protocol-relative URLs', () => {
      expect(isTrustedUrl('//evil.com/script.js')).to.be.false;
    });
    it('rejects URLs that normalize to a cross-origin host', () => {
      expect(isTrustedUrl('/\\evil.com/script.js')).to.be.false;
      expect(isTrustedUrl('\\/evil.com/script.js')).to.be.false;
      expect(isTrustedUrl('/\t/evil.com/script.js')).to.be.false;
      expect(isTrustedUrl('/\n/evil.com/script.js')).to.be.false;
      expect(isTrustedUrl('/\r/evil.com/script.js')).to.be.false;
    });
    it('rejects malformed scheme prefixes (CDN slash-collapse bypass)', () => {
      expect(isTrustedUrl('https:/evil.com/script.js')).to.be.false;
      expect(isTrustedUrl('https:\\evil.com/script.js')).to.be.false;
      expect(isTrustedUrl('https:\\\\evil.com/script.js')).to.be.false;
      expect(isTrustedUrl('HTTPS:/evil.com/script.js')).to.be.false;
      expect(isTrustedUrl('HtTpS:/evil.com/script.js')).to.be.false;
      expect(isTrustedUrl('https:evil.com/script.js')).to.be.false;
      expect(isTrustedUrl('http:/evil.com/script.js')).to.be.false;
      // eslint-disable-next-line no-script-url
      expect(isTrustedUrl('javascript:alert(1)')).to.be.false;
    });
    it('rejects additional scheme-prefix edge cases', () => {
      expect(isTrustedUrl('https:foo')).to.be.false;
      expect(isTrustedUrl('https:\t/evil.com/script.js')).to.be.false;
      expect(isTrustedUrl('https:\n/evil.com/script.js')).to.be.false;
      expect(isTrustedUrl('﻿https:/evil.com/script.js')).to.be.false;
      expect(isTrustedUrl(' https:/evil.com/script.js')).to.be.false;
      expect(isTrustedUrl('https:///evil.com/script.js')).to.be.false;
      expect(isTrustedUrl('https:////evil.com/script.js')).to.be.false;
    });
    it('safe-by-accident: IDN homograph hostnames blocked because parser punycodes them', () => {
      expect(isTrustedUrl('https://www.аdobe.com/script.js')).to.be.false;
    });
    it('rejects non-string inputs', () => {
      expect(isTrustedUrl(123)).to.be.false;
      expect(isTrustedUrl({})).to.be.false;
      expect(isTrustedUrl([])).to.be.false;
    });
  });
  describe('isSameOriginManifestPath', () => {
    it('allows same-origin absolute paths', () => {
      expect(isSameOriginManifestPath('/path/to/data/')).to.be.true;
      expect(isSameOriginManifestPath('/content/dam/cc/')).to.be.true;
      expect(isSameOriginManifestPath('/drafts/x/')).to.be.true;
    });
    it('rejects absolute URLs, even same-origin or trusted', () => {
      expect(isSameOriginManifestPath(`${window.location.origin}/x`)).to.be.false;
      expect(isSameOriginManifestPath('https://www.adobe.com/x')).to.be.false;
      expect(isSameOriginManifestPath('http://www.adobe.com/x')).to.be.false;
    });
    it('rejects protocol-relative paths', () => {
      expect(isSameOriginManifestPath('//evil.com/')).to.be.false;
    });
    it('rejects paths that normalize to a cross-origin host', () => {
      expect(isSameOriginManifestPath('/\\evil.com/')).to.be.false;
      expect(isSameOriginManifestPath('\\/evil.com/')).to.be.false;
      expect(isSameOriginManifestPath('/\t/evil.com/')).to.be.false;
      expect(isSameOriginManifestPath('/\n/evil.com/')).to.be.false;
      expect(isSameOriginManifestPath('/\r/evil.com/')).to.be.false;
    });
    it('rejects non-path schemes', () => {
      // eslint-disable-next-line no-script-url
      expect(isSameOriginManifestPath('javascript:alert(1)')).to.be.false;
      expect(isSameOriginManifestPath('data:text/html,x')).to.be.false;
    });
    it('rejects null/empty and non-string inputs', () => {
      expect(isSameOriginManifestPath(null)).to.be.false;
      expect(isSameOriginManifestPath(undefined)).to.be.false;
      expect(isSameOriginManifestPath('')).to.be.false;
      expect(isSameOriginManifestPath(123)).to.be.false;
      expect(isSameOriginManifestPath({})).to.be.false;
      expect(isSameOriginManifestPath([])).to.be.false;
    });
  });
  describe('fetchData', () => {
    it('forwards redirect option to underlying fetch', async () => {
      const originalFetch = window.fetch;
      const fetchStub = stub().returns(getFetchPromise({}));
      window.fetch = fetchStub;
      try {
        await fetchData('/manifest.json', DATA_TYPE.JSON, { redirect: 'error' });
        expect(fetchStub.firstCall.args[1]?.redirect).to.equal('error');
      } finally {
        window.fetch = originalFetch;
      }
    });
    it('returns null when fetch throws (simulating blocked redirect)', async () => {
      const originalFetch = window.fetch;
      window.fetch = stub().throws(new TypeError('Failed to fetch'));
      try {
        const result = await fetchData('/manifest.json', DATA_TYPE.JSON, { redirect: 'error' });
        expect(result).to.be.null;
      } finally {
        window.fetch = originalFetch;
      }
    });
  });
  describe('cleanAndSortManifestList', async () => {
    it('chooses server manifest over target manifest if same manifest path', async () => {
      const config = { env: { name: 'stage' } };
      let manifests = await readFile({ path: './mocks/manifestLists/two-manifests-one-from-target.json' });
      manifests = JSON.parse(manifests);
      manifests[0].manifestPath = 'same path';
      manifests[1].manifestPath = 'same path';
      const response = cleanAndSortManifestList(manifests, config);
      const result = response.find((manifest) => manifest.source.length > 1);
      expect(result).to.be.not.null;
      expect(result.selectedVariant.commands[0].action).to.equal('appendtosection');
    });
    it('chooses target manifest over server manifest if same manifest path and in production and selected audience is "target-*"', async () => {
      const config = { env: { name: 'prod' } };
      let manifests = await readFile({ path: './mocks/manifestLists/two-manifests-one-from-target.json' });
      manifests = JSON.parse(manifests);
      manifests[0].manifestPath = 'same path';
      manifests[1].manifestPath = 'same path';
      const response = cleanAndSortManifestList(manifests, config);
      const result = response.find((manifest) => manifest.source.length > 1);
      expect(result).to.be.not.null;
      expect(result.selectedVariant.commands[0].action).to.equal('append');
    });
  });
  describe('handleTwpButtons', async () => {
    before(async () => {
      document.body.innerHTML = await readFile({ path: './mocks/personalization-twp.html' });
      await loadManifestAndSetResponse('./mocks/manifest-remove-twp.json');
    });
    it('should remove TWP buttons if TWP buttons are present', async () => {
      let allLinks = document.querySelectorAll('a');
      let ftLinks = [...allLinks].filter((link) => link.innerHTML.toLowerCase().match(/free.trial/));
      expect(ftLinks.length).to.not.equal(0);

      await init(mepSettings);

      allLinks = document.querySelectorAll('a');
      ftLinks = [...allLinks].filter((link) => link.innerHTML.toLowerCase().match(/free.trial/));
      expect(ftLinks.length).to.equal(0);
    });

    it('promotes the secondary <em> button to <strong> without rebuilding siblings', () => {
      const p = document.createElement('p');
      p.innerHTML = '<strong><a href="/buy">Buy</a></strong> <em class="x"><a href="/trial">Free trial</a></em>';
      const buy = p.querySelector('a[href="/buy"]');
      const trial = p.querySelector('a[href="/trial"]');
      handleTwpButtons(trial, 'twp buttons');
      expect(!!p.querySelector('em')).to.be.false;
      const strongs = p.querySelectorAll('strong');
      expect(strongs.length).to.equal(2);
      expect(strongs[1].className).to.equal('x');
      expect(p.querySelector('a[href="/buy"]')).to.equal(buy);
      expect(p.querySelector('a[href="/trial"]')).to.equal(trial);
    });
  });
});

describe('analyticifseen', () => {
  let observerCallback;
  let observeStub;
  let unobserveStub;
  let originalIO;

  before(() => {
    originalIO = window.IntersectionObserver;
    observeStub = stub();
    unobserveStub = stub();
    window.IntersectionObserver = function MockIO(callback) {
      observerCallback = callback;
      this.observe = observeStub;
      this.unobserve = unobserveStub;
    };
  });

  afterEach(() => {
    observeStub.resetHistory();
    unobserveStub.resetHistory();
    delete window._satellite;
  });

  after(() => {
    window.IntersectionObserver = originalIO;
  });

  it('should set up IntersectionObserver on target elements', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/personalization.html' });
    await loadManifestAndSetResponse('./mocks/manifestAnalyticIfSeen.json');
    await init(mepSettings);
    expect(observeStub.called).to.be.true;
  });

  it('should fire analytics and unobserve when element is intersecting', () => {
    window._satellite = { track: stub() };
    observerCallback([{ isIntersecting: true }]);
    expect(window._satellite.track.calledOnce).to.be.true;
    const [eventName, payload] = window._satellite.track.firstCall.args;
    expect(eventName).to.equal('event');
    expect(payload.xdm.web.webInteraction.name).to.equal('my-marquee-tracking was seen');
    expect(unobserveStub.calledOnce).to.be.true;
  });

  it('should not fire analytics when element is not intersecting', () => {
    window._satellite = { track: stub() };
    observerCallback([{ isIntersecting: false }]);
    expect(window._satellite.track.called).to.be.false;
  });

  it('should defer analytics to alloy_sendEvent when _satellite is unavailable', () => {
    window.dispatchEvent(new Event('alloy_sendEvent'));

    observerCallback([{ isIntersecting: true }]);
    window._satellite = { track: stub() };
    window.dispatchEvent(new Event('alloy_sendEvent'));
    expect(window._satellite.track.calledOnce).to.be.true;
    const [, payload] = window._satellite.track.firstCall.args;
    expect(payload.xdm.web.webInteraction.name).to.equal('my-marquee-tracking was seen');
  });
});

describe('categorizeActions ordering (parallelization-safe)', () => {
  const mkExp = (name, page, fw) => ({
    manifestPath: `/m-${name}.json`,
    selectedVariant: {
      name,
      replacepage: page ? [{ val: page }] : undefined,
      updateframework: fw ? [fw] : undefined,
    },
  });

  it('applies the later experiment replacepage/updateframework (last write wins)', async () => {
    const config = getConfig();
    config.mep = { ...(config.mep || {}) };
    delete config.mep.replacepage;
    delete config.mep.updateframework;

    // applyPers runs categorizeActions via Promise.all(experiments.map(...)).
    // categorizeActions has no internal awaits, so .map invokes each body
    // synchronously in execution order and the last manifest's writes win —
    // identical to the old sequential loop. Pin that observable contract.
    const experiments = [mkExp('a', '/page-a', 'fw-a'), mkExp('b', '/page-b', 'fw-b')];
    await Promise.all(experiments.map((exp) => categorizeActions(exp, config)));

    expect(config.mep.replacepage).to.deep.equal({ val: '/page-b' });
    expect(config.mep.updateframework).to.equal('fw-b');
  });

  it('returns { experiment } for a default variant without touching shared config', async () => {
    const config = getConfig();
    config.mep = { ...(config.mep || {}) };
    delete config.mep.replacepage;
    const experiment = { manifestPath: '/d.json', selectedVariant: 'default' };
    const result = await categorizeActions(experiment, config);
    expect(result).to.deep.equal({ experiment });
    expect(config.mep.replacepage).to.be.undefined;
  });
});

describe('OpTel RUM experiment checkpoints', () => {
  afterEach(() => {
    delete window.hlx;
  });

  it('normalizes slugs to collector-valid /^[\\w-]+$/ and rejects PII/opaque IDs', () => {
    expect(toRumExperimentSlug('  ACOM Plans Hero: Test 2  ')).to.equal('acom-plans-hero-test-2');
    expect(toRumExperimentSlug('q4_promo_banner')).to.equal('q4-promo-banner');
    expect(toRumExperimentSlug('user@example.com')).to.equal('');
    expect(toRumExperimentSlug('AT:eyJjb250ZXh0Ijp7fX0=')).to.equal('');
    expect(toRumExperimentSlug('12345678-1234-1234-1234-123456789abc')).to.equal('');
    expect(toRumExperimentSlug('target-12345678-1234-1234-1234-123456789abc')).to.equal('');
    expect(toRumExperimentSlug('a'.repeat(80))).to.have.lengthOf(64);
  });

  it('builds sanitized experiment and audience payloads with unified engine prefixes', () => {
    // Active Adobe Target activity -> experiment with tgt- prefix and stripped target- variant
    expect(getRumExperimentData({
      name: 'CC Plans Hero Test',
      manifestPath: '/cc-shared/manifests/plans-hero.json',
      selectedVariantName: 'target-Experience B',
      selectedVariant: { commands: [] },
      source: ['target'],
    })).to.deep.equal({
      checkpoint: 'experiment',
      data: { source: 'tgt-cc-plans-hero-test', target: 'experience-b' },
    });

    // Target control arm is included (distinct from default)
    expect(getRumExperimentData({
      name: 'CC Plans Hero Test',
      manifestPath: '/cc-shared/manifests/plans-hero.json',
      selectedVariantName: 'target-control',
      selectedVariant: { commands: [] },
      source: ['target'],
    })).to.deep.equal({
      checkpoint: 'experiment',
      data: { source: 'tgt-cc-plans-hero-test', target: 'control' },
    });

    // AJO offer -> experiment with ajo- prefix
    expect(getRumExperimentData({
      name: 'Acrobat Banner',
      manifestPath: '/dc-shared/manifests/banner.json',
      selectedVariantName: 'var-a',
      selectedVariant: { commands: [] },
      source: ['ajo'],
    })).to.deep.equal({
      checkpoint: 'experiment',
      data: { source: 'ajo-acrobat-banner', target: 'var-a' },
    });

    // Opaque AT: fallback ID falls back to manifest parent folder for manifest.json
    expect(getRumExperimentData({
      name: 'AT:eyJjb250ZXh0Ijp7fX0=',
      manifestPath: '/promos/black-friday-2026/manifest.json',
      selectedVariantName: 'bf-nick: loggedout, param-user=secret123',
      selectedVariant: { commands: [] },
      source: ['promo'],
    })).to.deep.equal({
      checkpoint: 'experiment',
      data: { source: 'promo-black-friday-2026', target: 'bf-nick' },
    });

    // Query param values stripped from non-nickname variant
    expect(getRumExperimentData({
      event: { name: 'Q4 Promo' },
      manifestPath: '/promos/manifest.json',
      selectedVariantName: 'param-campaign=secret_value',
      selectedVariant: { commands: [] },
      source: ['promo'],
    })).to.deep.equal({
      checkpoint: 'experiment',
      data: { source: 'promo-q4-promo', target: 'param-campaign' },
    });

    // MEP Personalization (PZN) -> audience checkpoint with shared manifest cohort target
    const pznActive = getRumExperimentData({
      manifestPath: '/creativecloud/plans-pzn.json',
      manifestType: 'personalization',
      variantNames: ['phone', 'desktop'],
      selectedVariantName: 'phone',
      selectedVariant: { commands: [] },
      source: ['pzn'],
    });
    expect(pznActive).to.deep.equal({
      checkpoint: 'audience',
      data: { source: 'mep-phone', target: 'mep-plans-pzn:mep-phone:mep-desktop' },
    });
    expect(pznActive.data.target.split(':')).to.include(pznActive.data.source);

    // MEP PZN falling back to default still emits audience default for baseline comparison
    expect(getRumExperimentData({
      manifestPath: '/creativecloud/plans-pzn.json',
      manifestType: 'personalization',
      variantNames: ['phone', 'desktop'],
      selectedVariantName: 'default',
      selectedVariant: 'default',
      source: ['pzn'],
    })).to.deep.equal({
      checkpoint: 'audience',
      data: { source: 'default', target: 'mep-plans-pzn:mep-phone:mep-desktop' },
    });

    // AJO activity with target-prefixed variant still uses ajo- prefix
    expect(getRumExperimentData({
      name: 'AJO Plans Banner',
      manifestPath: '/dc-shared/ajo.json',
      selectedVariantName: 'target-exp-a',
      selectedVariant: { commands: [] },
      source: ['ajo'],
    })).to.deep.equal({
      checkpoint: 'experiment',
      data: { source: 'ajo-plans-banner', target: 'exp-a' },
    });

    // Page-listed Test manifest with pzn source does not leak fake PZN audience on default
    expect(getRumExperimentData({
      manifestPath: '/dc-shared/target-test.json',
      manifestType: 'test',
      variantNames: ['target-var-a', 'target-var-b'],
      selectedVariantName: 'default',
      selectedVariant: 'default',
      source: ['pzn'],
    })).to.be.null;

    // Capitalized default manifestType 'Promo' on a page-listed (pzn) manifest classifies as promo
    expect(getRumExperimentData({
      manifestPath: '/cc-shared/manifests/no-info-promo.json',
      manifestType: 'Promo',
      selectedVariantName: 'promo-b',
      selectedVariant: { commands: [] },
      source: ['pzn'],
    })).to.deep.equal({
      checkpoint: 'experiment',
      data: { source: 'promo-no-info-promo', target: 'promo-b' },
    });

    // Default promo/test and disabled entries are skipped
    expect(getRumExperimentData({
      manifestPath: '/m.json',
      manifestType: 'promo',
      selectedVariantName: 'default',
      selectedVariant: 'default',
      source: ['promo'],
    })).to.be.null;
    expect(getRumExperimentData({
      manifestPath: '/m.json',
      manifestType: 'test',
      selectedVariantName: 'Default',
      selectedVariant: { commands: [] },
      source: ['non-pzn-offer'],
    })).to.be.null;
    expect(getRumExperimentData({
      manifestPath: '/m.json',
      disabled: true,
      selectedVariantName: 'variant-a',
      selectedVariant: { commands: [] },
      source: ['pzn'],
    })).to.be.null;
  });

  it('emits deduped experiment and audience checkpoints across pre-LCP and post-LCP applyPers calls', async () => {
    const sampleRUMStub = stub();
    window.hlx = { rum: { isSelected: true, sampleRUM: sampleRUMStub } };
    const config = getConfig();
    config.mep = {
      ...(config.mep || {}),
      experiments: [],
      consentState: { performance: true, advertising: true },
    };

    const initialManifest = {
      manifestPath: '/cc-shared/manifests/plans-promo.json',
      manifestData: [{ action: 'append', selector: 'main', 'promo-a': 'hello' }],
      manifestInfo: [
        { key: 'manifest-type', value: 'Promo' },
        { key: 'manifest-consent-type', value: 'promo or no offer changes' },
      ],
      variantLabel: 'promo-a',
      source: ['promo'],
    };
    await applyPers({ manifests: [initialManifest] });

    expect(sampleRUMStub.calledOnce).to.be.true;
    expect(sampleRUMStub.getCall(0).args).to.deep.equal([
      'experiment',
      { source: 'promo-plans-promo', target: 'promo-a' },
    ]);

    // Simulate post-LCP Target offer arriving via martechReturned:
    // cleanAndSortManifestList merges prior config.mep.experiments, so plans-promo must not re-emit
    const postLcpTargetManifest = {
      name: 'Acrobat Plans Target Test',
      manifestPath: '/dc-shared/manifests/acrobat-target.json',
      manifestData: [{ action: 'append', selector: 'main', 'target-exp-b': 'hello' }],
      manifestInfo: [
        { key: 'manifest-type', value: 'Test' },
        { key: 'manifest-consent-type', value: 'promo or no offer changes' },
      ],
      variantLabel: 'target-exp-b',
      source: ['target'],
    };
    await applyPers({ manifests: [postLcpTargetManifest] });

    expect(sampleRUMStub.calledTwice).to.be.true;
    expect(sampleRUMStub.getCall(1).args).to.deep.equal([
      'experiment',
      { source: 'tgt-acrobat-plans-target-test', target: 'exp-b' },
    ]);
    sampleRUMStub.getCalls().forEach(({ args: [, payload] }) => {
      expect(payload.source).to.match(/^[\w-]+$/);
      expect(payload.target).to.match(/^[\w-]+$/);
    });
  });

  it('skips emitting when RUM is not selected and supports deferred rumInit promise', async () => {
    const sampleRUMStub = stub();
    window.hlx = { rum: { isSelected: false, sampleRUM: sampleRUMStub } };
    const config = getConfig();
    config.mep = {
      ...(config.mep || {}),
      experiments: [],
      consentState: { performance: true, advertising: true },
    };

    const manifest = {
      manifestPath: '/cc-shared/manifests/unselected-test.json',
      manifestData: [{ action: 'append', selector: 'main', 'var-a': 'hello' }],
      manifestInfo: [{ key: 'manifest-consent-type', value: 'promo or no offer changes' }],
      variantLabel: 'var-a',
      source: ['promo'],
    };
    await applyPers({ manifests: [manifest] });
    expect(sampleRUMStub.called).to.be.false;

    // Deferred rumInit resolves after applyPers starts
    let resolveInit;
    window.hlx = { rumInit: new Promise((resolve) => { resolveInit = resolve; }) };
    config.mep.experiments = [];

    await applyPers({ manifests: [manifest] });
    expect(sampleRUMStub.called).to.be.false;

    window.hlx.rum = { isSelected: true, sampleRUM: sampleRUMStub };
    resolveInit(sampleRUMStub);
    await window.hlx.rumInit;

    expect(sampleRUMStub.calledOnce).to.be.true;
    expect(sampleRUMStub.getCall(0).args).to.deep.equal([
      'experiment',
      { source: 'promo-unselected-test', target: 'var-a' },
    ]);
  });
});
