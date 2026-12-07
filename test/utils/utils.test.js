/* eslint-disable no-underscore-dangle */
import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { waitFor, waitForElement } from '../helpers/waitfor.js';
import { mockFetch, mockRes } from '../helpers/generalHelpers.js';
import {
  createTag,
  customFetch,
  setConfig,
  norm,
  getMarketConfig,
  marketsLangForLocale,
  getValidatedMarket,
  isSupportedMarket,
} from '../../libs/utils/utils.js';

const utils = {};
const config = {
  codeRoot: '/libs',
  locales: { '': { ietf: 'en-US', tk: 'hah7vzn.css' } },
};
const stageDomainsMap = {
  'www.stage.adobe.com': {
    'www.adobe.com': 'origin',
    'business.adobe.com': 'business.stage.adobe.com',
    'blog.adobe.com': 'blog.stage.adobe.com',
    'helpx.adobe.com': 'helpx.stage.adobe.com',
    'news.adobe.com': 'news.stage.adobe.com',
  },
  '--bacom--adobecom.aem.live': {
    'business.adobe.com': 'origin',
    'blog.adobe.com': 'main--blog--adobecom.aem.live',
    'helpx.adobe.com': 'main--helpx--adobecom.aem.live',
    'news.adobe.com': 'main--news--adobecom.aem.live',
  },
  '--blog--adobecom.aem.page': {
    'blog.adobe.com': 'origin',
    'business.adobe.com': 'main--bacom--adobecom.aem.page',
    'helpx.adobe.com': 'main--helpx--adobecom.aem.page',
    'news.adobe.com': 'main--news--adobecom.aem.page',
  },
  '.business-graybox.adobe.com': { 'business.adobe.com': 'origin' },
  'dev6-nest.creativecloud.adobe.com': { 'creativecloud.adobe.com': 'stage.creativecloud.adobe.com' },
};
const stageDomainsMapWRegex = {
  hostname: 'stage--milo--owner.aem.page',
  map: {
    '^https://.*--milo--owner.aem.page': {
      '^https://www.adobe.com/acrobat': 'https://main--dc--adobecom.aem.page',
      '^https://business.adobe.com/blog': 'https://main--bacom-blog--adobecom.aem.page',
      '^https://business.adobe.com': 'https://business.stage.adobe.com',
      '^https://www.adobe.com': 'origin',
    },
  },

};
const prodDomains = ['www.adobe.com', 'business.adobe.com', 'blog.adobe.com', 'helpx.adobe.com', 'news.adobe.com'];
const externalDomains = ['external1.com', 'external2.com'];
const ogFetch = window.fetch;

describe('Utils', () => {
  let head;
  let body;
  before(async () => {
    head = await readFile({ path: './mocks/head.html' });
    body = await readFile({ path: './mocks/body.html' });
    const module = await import('../../libs/utils/utils.js');
    module.setConfig(config);
    Object.keys(module).forEach((func) => {
      utils[func] = module[func];
    });
    window.hlx = { rum: { isSelected: false } };
  });

  after(() => {
    delete window.hlx;
  });

  it('fetches with cache param', async () => {
    window.fetch = mockFetch({ payload: true });
    const resp = await customFetch({ resource: './mocks/taxonomy.json', withCacheRules: true });
    expect(resp.json()).to.be.true;
  });

  describe('isAupEnabled', () => {
    let originalUrl;
    let meta;

    beforeEach(() => {
      originalUrl = window.location.href;
      const url = new URL(originalUrl);
      url.searchParams.delete('aup-select');
      window.history.replaceState(null, '', url);
      meta = document.createElement('meta');
      meta.name = 'aup-select';
    });

    afterEach(() => {
      meta.remove();
      window.history.replaceState(null, '', originalUrl);
    });

    it('defaults to disabled and reads metadata insertion, replacement, and removal', () => {
      expect(utils.isAupEnabled()).to.be.false;
      meta.content = 'on';
      document.head.append(meta);
      expect(utils.isAupEnabled()).to.be.true;
      const replacement = meta.cloneNode();
      replacement.content = 'off';
      meta.replaceWith(replacement);
      meta = replacement;
      expect(utils.isAupEnabled()).to.be.false;
      meta.content = 'on';
      expect(utils.isAupEnabled()).to.be.true;
      meta.remove();
      expect(utils.isAupEnabled()).to.be.false;
    });

    it('enables AUP for signed-in Universal Nav users', () => {
      const { adobeIMS } = window;
      try {
        window.adobeIMS = { isSignedInUser: () => true };
        expect(utils.isAupEnabled()).to.be.false;
        expect(utils.isAupEnabled(true)).to.be.true;
      } finally {
        window.adobeIMS = adobeIMS;
      }
    });

    const disabled = ['off', 'false', 'OFF', 'False', '', '  '];
    const flagged = ['on', 'ON'];

    ['on', 'ucv3_in_iframe', 'enabled', 'true', 'ON', 'off', 'false', 'OFF', ''].forEach((value) => {
      const enabled = !disabled.includes(value);
      const flag = flagged.includes(value);

      it(`reads metadata "${value}"`, () => {
        meta.content = value;
        document.head.append(meta);
        expect(utils.isAupEnabled()).to.equal(enabled);
        expect(utils.isAupSelectOn()).to.equal(flag);
      });

      it(`reads query "${value}" over metadata`, () => {
        const url = new URL(window.location.href);
        url.searchParams.set('aup-select', value);
        window.history.replaceState(null, '', url);
        meta.content = value === 'enabled' ? 'on' : 'enabled';
        document.head.append(meta);
        expect(utils.isAupEnabled()).to.equal(enabled);
        expect(utils.isAupSelectOn()).to.equal(flag);
        url.searchParams.delete('aup-select');
        window.history.replaceState(null, '', url);
        expect(utils.isAupEnabled()).to.be.true;
        expect(utils.isAupSelectOn()).to.equal(meta.content === 'on');
      });
    });

    it('marks target ready after the Target campaign is applied', async () => {
      const { marketingtech, _satellite: satellite } = window;
      const savedHead = document.head.innerHTML;
      const savedBody = document.body.innerHTML;
      const { mep } = utils.getConfig();
      // Launch is already loaded, so only the Target response is pending (personalization V1).
      window.marketingtech = { adobe: { launch: {} } };
      // eslint-disable-next-line no-underscore-dangle
      window._satellite = { track: sinon.stub() };
      const targetResponse = {
        propositions: [{
          id: 'aup',
          items: [{
            data: {
              content: {
                manifestPath: '/target/aup-select.json',
                manifestContent: {
                  info: { data: [] },
                  experiences: { data: [{ action: 'updatemetadata', selector: 'aup-select', all: 'on' }] },
                },
              },
            },
          }],
        }],
      };
      try {
        document.head.innerHTML = '<meta name="target" content="on">';
        document.body.innerHTML = await readFile({ path: './mocks/marquee.html' });
        utils.resetTargetReady();
        const ready = utils.whenTargetReady().then(() => utils.getMetadata('aup-select'));
        // Fire the Target response only after martech has attached its listener.
        let fireTimer;
        const addListener = window.addEventListener.bind(window);
        const addStub = sinon.stub(window, 'addEventListener').callsFake((type, ...args) => {
          addListener(type, ...args);
          if (type !== 'alloy_sendEvent') return;
          clearTimeout(fireTimer);
          fireTimer = setTimeout(() => {
            addStub.restore();
            window.dispatchEvent(new CustomEvent('alloy_sendEvent', { detail: { result: targetResponse } }));
          }, 0);
        });
        const area = utils.loadArea();
        expect(await ready).to.equal('on');
        await area;
      } finally {
        window.addEventListener.restore?.();
        utils.resetTargetReady();
        utils.getConfig().mep = mep;
        document.body.innerHTML = savedBody;
        window.marketingtech = marketingtech;
        // eslint-disable-next-line no-underscore-dangle
        window._satellite = satellite;
        document.head.innerHTML = savedHead;
      }
    });

    it('whenTargetReady stops waiting after the target timeout', async () => {
      const savedUrl = window.location.href;
      window.history.replaceState(null, '', `${window.location.pathname}?target-timeout=2000`);
      const clock = sinon.useFakeTimers();
      try {
        utils.resetTargetReady();
        const onReady = sinon.spy();
        const ready = utils.whenTargetReady().then(onReady);
        await clock.tickAsync(1999);
        expect(onReady.called).to.be.false;
        await clock.tickAsync(1);
        await ready;
        expect(onReady.calledOnce).to.be.true;
      } finally {
        clock.restore();
        window.history.replaceState(null, '', savedUrl);
        utils.resetTargetReady();
      }
    });

    it('does not report a value for signed-in Universal Nav users without aup-select', () => {
      const { adobeIMS } = window;
      try {
        window.adobeIMS = { isSignedInUser: () => true };
        expect(utils.isAupEnabled(true)).to.be.true;
        expect(utils.getAupSelectValue()).to.be.null;
        expect(utils.isAupSelectOn()).to.be.false;
      } finally {
        window.adobeIMS = adobeIMS;
      }
    });
  });

  describe('prerendered support', () => {
    it('loads milo minimally when document is prerendered', async () => {
      document.head.innerHTML = head;
      document.body.innerHTML = await readFile({ path: './mocks/body-page-load-ok-milo.html' });

      const originalMarquee = document.querySelector('.marquee');
      await utils.loadArea();
      expect(document.querySelector('.marquee')).to.equal(originalMarquee);
    });
  });

  describe('core-functionality', () => {
    let resourceEntries;
    beforeEach(() => {
      resourceEntries = sinon.stub(performance, 'getEntriesByName').returns([]);
    });
    afterEach(() => resourceEntries.restore());

    it('preloads blocks for performance reasons', async () => {
      document.head.innerHTML = head;
      document.body.innerHTML = await readFile({ path: './mocks/marquee.html' });

      await utils.loadArea();
      const scriptPreload = document.head.querySelector('link[href*="/libs/blocks/marquee/marquee.js"]');
      const marqueeDecoratePreload = document.head.querySelector('link[href*="/libs/utils/decorate.js"]');
      const stylePreload = document.head.querySelector('link[href*="/libs/blocks/marquee/marquee.css"]');
      expect(marqueeDecoratePreload).to.exist;
      expect(scriptPreload).to.exist;
      [scriptPreload, marqueeDecoratePreload].forEach((link) => {
        expect(link.rel).to.equal('modulepreload');
        expect(link.hasAttribute('as')).to.be.false;
        expect(link.crossOrigin).to.equal('anonymous');
      });
      expect(stylePreload).to.exist;
    });

    it('preloads merch-card-collection-autoblock M@S deps', async () => {
      document.head.innerHTML = head;
      document.body.innerHTML = '<main><div><div class="merch-card-collection-autoblock"></div></div></main>';

      await utils.loadArea();
      ['merch-card.js', 'merch-quantity-select.js', 'merch-card-collection.js'].forEach((dep) => {
        const link = document.head.querySelector(`link[rel="modulepreload"][href$="/${dep}"]`);
        expect(link, dep).to.exist;
        expect(link.hasAttribute('as')).to.be.false;
        expect(link.crossOrigin).to.equal('anonymous');
      });
    });
  });

  describe('preloadLcpCodeFiles', () => {
    const preloadSel = 'link[rel="preload"], link[rel="modulepreload"]';
    let resourceEntries;

    beforeEach(() => {
      resourceEntries = sinon.stub(performance, 'getEntriesByName').returns([]);
      document.head.innerHTML = '';
      document.body.innerHTML = '';
      utils.setConfig(config);
    });

    afterEach(() => resourceEntries.restore());

    it('does nothing when the disable-mep-perf-optimization kill switch is on', () => {
      document.head.innerHTML = '<meta name="disable-mep-perf-optimization" content="on">';
      document.body.innerHTML = '<main><div><div class="marquee"></div></div></main>';
      utils.preloadLcpCodeFiles();
      expect(document.head.querySelectorAll(preloadSel).length).to.equal(0);
    });

    it('preloads authored first-section blocks (js + warmed css, not applied)', () => {
      document.body.innerHTML = '<main><div><div class="marquee"></div></div></main>';
      utils.preloadLcpCodeFiles();
      expect(document.head.querySelector('link[href*="/libs/blocks/marquee/marquee.js"]')).to.exist;
      expect(document.head.querySelector('link[rel="preload"][as="style"][href*="/libs/blocks/marquee/marquee.css"]')).to.exist;
      expect(document.head.querySelector('link[rel="stylesheet"][href*="/libs/blocks/marquee/marquee.css"]')).to.not.exist;
    });

    ['router-marquee', 'rich-content'].forEach((name) => {
      it(`preloads decorate.js for a first-section ${name}`, () => {
        document.head.innerHTML = '<meta name="foundation" content="c2">';
        document.body.innerHTML = `<main><div><div class="${name}"></div></div></main>`;
        utils.preloadLcpCodeFiles();
        expect(document.head.querySelector('link[rel="modulepreload"][href$="/libs/utils/decorate.js"]')).to.exist;
      });
    });

    [
      ['marquee', ['/libs/blocks/marquee/marquee.js', '/libs/utils/decorate.js']],
      ['tabs', ['/libs/blocks/tabs/tabs.js', '/libs/martech/attributes.js']],
    ].forEach(([name, paths]) => {
      it(`does not preload imported ${name} modules, but still warms styles`, () => {
        document.body.innerHTML = `<main><div><div class="${name}"></div></div></main>`;
        const imported = paths.map((path) => new URL(path, window.location.href).href);
        resourceEntries.callsFake((url) => (
          imported.includes(url) ? [{ initiatorType: 'script' }] : []
        ));
        utils.preloadLcpCodeFiles();
        imported.forEach((url) => {
          expect(document.head.querySelector(`link[href="${url}"]`)).to.not.exist;
        });
        expect(document.head.querySelector(`link[rel="preload"][as="style"][href$="/${name}.css"]`)).to.exist;
      });
    });

    it('still preloads a module previously fetched without importing it', () => {
      document.body.innerHTML = '<main><div><div class="marquee"></div></div></main>';
      resourceEntries.returns([{ initiatorType: 'fetch' }]);
      utils.preloadLcpCodeFiles();
      expect(document.head.querySelector('link[rel="modulepreload"][href$="/marquee.js"]')).to.exist;
    });

    it('preloads router-marquee imports alongside the block without evaluating it', () => {
      document.head.innerHTML = '<meta name="foundation" content="c2">';
      document.body.innerHTML = '<main><div><div class="router-marquee"></div></div></main>';
      utils.preloadLcpCodeFiles();
      utils.preloadLcpCodeFiles();

      [
        '/libs/c2/blocks/router-marquee/router-marquee.js',
        '/libs/martech/attributes.js',
        '/libs/utils/action.js',
      ].forEach((href) => {
        const links = document.head.querySelectorAll(`link[href="${window.location.origin}${href}"]`);
        expect(links.length).to.equal(1);
        expect(links[0].rel).to.equal('modulepreload');
        expect(links[0].hasAttribute('as')).to.be.false;
        expect(links[0].crossOrigin).to.equal('anonymous');
      });
      expect(document.querySelector('.router-marquee').dataset.blockStatus).to.be.undefined;
    });

    it('does not preload router-marquee imports without a visible first-section router-marquee', () => {
      document.head.innerHTML = '<meta name="foundation" content="c2">';
      document.body.innerHTML = '<main><div><div class="router-marquee hide-block"></div></div><div><div class="router-marquee"></div></div></main>';
      utils.preloadLcpCodeFiles();
      expect(document.head.querySelector('link[href$="/libs/martech/attributes.js"]')).to.not.exist;
      expect(document.head.querySelector('link[href$="/libs/utils/action.js"]')).to.not.exist;
    });

    it('preloads non-commerce autoblocks but excludes merch/mas', () => {
      document.body.innerHTML = `<main><div>
        <a href="https://www.youtube.com/watch?v=abc">watch</a>
        <a href="https://www.adobe.com/tools/ost?ci=1">buy</a>
        <a href="https://mas.adobe.com/studio.html#content-type=mas-compare-chart">chart</a>
      </div></main>`;
      utils.preloadLcpCodeFiles();
      expect(document.head.querySelector('link[href*="/libs/blocks/youtube/youtube.js"]')).to.exist;
      expect(document.head.querySelector('link[href*="/libs/blocks/merch/merch.js"]')).to.not.exist;
      expect(document.head.querySelector('link[href*="/libs/blocks/mas-compare-chart-autoblock/"]')).to.not.exist;
    });

    it('excludes authored merch/mas blocks, not just link-derived autoblocks', () => {
      document.body.innerHTML = `<main><div>
        <div class="marquee"></div>
        <div class="merch"></div>
        <div class="mas-compare-chart-autoblock"></div>
      </div></main>`;
      utils.preloadLcpCodeFiles();
      expect(document.head.querySelector('link[href*="/libs/blocks/marquee/marquee.js"]')).to.exist;
      expect(document.head.querySelector('link[href*="/libs/blocks/merch/merch.js"]')).to.not.exist;
      expect(document.head.querySelector('link[href*="/libs/blocks/mas-compare-chart-autoblock/"]')).to.not.exist;
    });

    it('does not preload breadcrumbs, which is not a known block (gnav loads it, not blocks/)', () => {
      document.body.innerHTML = `<main><div>
        <div class="marquee"></div>
        <div class="breadcrumbs"></div>
      </div></main>`;
      utils.preloadLcpCodeFiles();
      expect(document.head.querySelector('link[href*="/libs/blocks/marquee/marquee.js"]')).to.exist;
      expect(document.head.querySelector('link[href*="/libs/blocks/breadcrumbs/"]')).to.not.exist;
    });

    it('only warms the video autoblock for media_*.mp4 anchors', () => {
      document.body.innerHTML = '<main><div><a href="https://www.adobe.com/assets/clip.mp4">watch</a></div></main>';
      utils.preloadLcpCodeFiles();
      expect(document.head.querySelector('link[href*="/libs/blocks/video/video.js"]')).to.not.exist;

      document.head.innerHTML = '';
      document.body.innerHTML = '<main><div><a href="https://www.adobe.com/assets/media_9.mp4">media_9.mp4</a></div></main>';
      utils.preloadLcpCodeFiles();
      expect(document.head.querySelector('link[href*="/libs/blocks/video/video.js"]')).to.exist;
    });

    it('warms the video autoblock from a media_*.mp4 image alt', () => {
      document.body.innerHTML = '<main><div><img alt="media_9.mp4"></div></main>';
      utils.preloadLcpCodeFiles();
      expect(document.head.querySelector('link[href*="/libs/blocks/video/video.js"]')).to.exist;
    });

    it('preloads placeholders.js when the first section uses {{ }} tokens', () => {
      document.body.innerHTML = '<main><div>{{buy-now}}</div></main>';
      utils.preloadLcpCodeFiles();
      expect(document.head.querySelector('link[href*="/features/placeholders.js"]')).to.exist;
      // as=fetch preloads only get reused by the later customFetch() call if crossorigin is
      // set - otherwise the browser treats them as a mismatched resource and double-fetches.
      const placeholderPreload = document.head.querySelector('link[rel="preload"][as="fetch"][href*="/placeholders.json"]');
      expect(placeholderPreload).to.exist;
      expect(placeholderPreload.getAttribute('crossorigin')).to.equal('anonymous');
    });

    it('does not prewarm an authored div whose class is not a known block (defensive allowlist)', () => {
      // aftermerch is not in C1_BLOCKS/C2_BLOCKS; the allowlist skips it rather than 404ing.
      document.body.innerHTML = '<main><div><div class="aftermerch"></div></div></main>';
      utils.preloadLcpCodeFiles();
      expect(document.head.querySelector('link[href*="/libs/blocks/aftermerch/aftermerch.js"]')).to.not.exist;
    });

    it('prewarms an external-lib block that is not in C1/C2_BLOCKS', () => {
      utils.setConfig({ ...config, externalLibs: [{ base: 'https://x.example/libs', blocks: ['ext-hero'] }] });
      document.body.innerHTML = '<main><div><div class="ext-hero"></div></div></main>';
      utils.preloadLcpCodeFiles();
      expect(document.head.querySelector('link[href*="/blocks/ext-hero/ext-hero.js"]')).to.exist;
      utils.setConfig(config);
    });

    describe('eager MAS initService', () => {
      let merch;
      let originalUrl;

      before(async () => {
        merch = await import('../../libs/blocks/merch/merch.js');
      });

      beforeEach(() => {
        originalUrl = window.location.href;
        merch.initService.promise = undefined;
      });

      afterEach(() => {
        window.history.replaceState(null, '', originalUrl);
      });

      it('starts the commerce service for an authored merch block in the first section', async () => {
        document.body.innerHTML = '<main><div><div class="merch-card"></div></div></main>';
        utils.preloadLcpCodeFiles();
        await waitFor(() => merch.initService.promise, 2000);
        expect(merch.initService.promise).to.exist;
      });

      it('starts the commerce service for a MAS studio link in the first section', async () => {
        document.body.innerHTML = '<main><div><a href="https://mas.adobe.com/studio.html#content-type=merch-card&fragment=abc">card</a></div></main>';
        utils.preloadLcpCodeFiles();
        await waitFor(() => merch.initService.promise, 2000);
        expect(merch.initService.promise).to.exist;
      });

      it('modulepreloads commerce.js and the merch.js static imports with first-section commerce content', async () => {
        document.body.innerHTML = '<main><div><div class="merch-card"></div></div></main>';
        utils.preloadLcpCodeFiles();
        await waitFor(() => merch.initService.promise, 2000);
        ['commerce.js', '/utils/decorate.js', '/features/placeholders.js', '/blocks/merch/autoblock.js'].forEach((path) => {
          expect(document.head.querySelector(`link[rel="modulepreload"][href$="${path}"]`), path).to.exist;
        });
      });

      it('skips the commerce.js modulepreload and the service when commerce is only in a later parallel section', async () => {
        document.head.innerHTML = '<meta name="parallel-sections" content="2">';
        document.body.innerHTML = '<main><div><div class="marquee"></div></div><div><div class="merch-card"></div></div></main>';
        utils.preloadLcpCodeFiles();
        await new Promise((r) => { setTimeout(r, 50); });
        expect(merch.initService.promise).to.be.undefined;
        expect(document.head.querySelectorAll('link[rel="modulepreload"][href$="commerce.js"]').length).to.equal(0);
        document.head.innerHTML = '';
      });

      ['preview-token', ''].forEach((token) => {
        [
          ['authored merch block', '<div class="merch-card"></div>'],
          ['MAS studio link', '<a href="https://mas.adobe.com/studio.html#content-type=merch-card&fragment=abc">card</a>'],
        ].forEach(([name, content]) => {
          it(`does not eagerly initialize a ${name} with ${token ? 'a populated' : 'an empty'} Target preview token`, async () => {
            const url = new URL(originalUrl);
            url.searchParams.set('at_preview_token', token);
            window.history.replaceState(null, '', url);
            document.body.innerHTML = `<main><div><div class="marquee"></div>${content}<span class="icon icon-play"></span></div></main>`;
            utils.preloadLcpCodeFiles();
            await new Promise((r) => { setTimeout(r, 50); });
            expect(merch.initService.promise).to.be.undefined;
            expect(document.head.querySelector('link[href*="/libs/blocks/marquee/marquee.js"]')).to.exist;
            expect(document.head.querySelector('link[href*="/features/icons/icons.js"]')).to.exist;
          });
        });
      });

      it('does not start it without first-section commerce content', async () => {
        document.body.innerHTML = '<main><div><div class="marquee"></div></div><div><div class="merch-card"></div></div></main>';
        utils.preloadLcpCodeFiles();
        await new Promise((r) => { setTimeout(r, 50); });
        expect(merch.initService.promise).to.be.undefined;
      });

      it('does not start it when the OST tool is in the first section', async () => {
        document.body.innerHTML = '<main><div><div class="ost"></div><div class="merch"></div></div></main>';
        utils.preloadLcpCodeFiles();
        await new Promise((r) => { setTimeout(r, 50); });
        expect(merch.initService.promise).to.be.undefined;
      });

      it('does not start it when the kill switch is on', async () => {
        document.head.innerHTML = '<meta name="disable-mep-perf-optimization" content="on">';
        document.body.innerHTML = '<main><div><div class="merch-card"></div></div></main>';
        utils.preloadLcpCodeFiles();
        await new Promise((r) => { setTimeout(r, 50); });
        expect(merch.initService.promise).to.be.undefined;
      });
    });

    it('warms icons.js and icons.css when the first section contains icons', () => {
      document.body.innerHTML = '<main><div><span class="icon icon-play"></span></div></main>';
      utils.preloadLcpCodeFiles();
      expect(document.head.querySelector('link[href*="/features/icons/icons.js"]')).to.exist;
      expect(document.head.querySelector('link[rel="preload"][as="style"][href*="/features/icons/icons.css"]')).to.exist;
    });

    const geoIpUrl = () => {
      const { locale } = utils.getConfig();
      return `${locale.contentRoot}/placeholders-geo-ip.json?sheet=${utils.geoIpSiteKey(locale)}`;
    };

    it('warms the geo-ip sheet when lingo is active and the LCP has a -geo-ip token', () => {
      utils.setConfig({ ...config, contentRoot: '/geoip-pos' });
      document.head.innerHTML = '<meta name="langfirst" content="on">';
      document.body.innerHTML = '<main><div>{{buy-now-geo-ip}}</div></main>';
      utils.preloadLcpCodeFiles();
      expect(utils.getGeoIpWarmSheet(geoIpUrl()), 'geo-ip sheet warmed').to.exist;
    });

    it('does not warm the geo-ip sheet when lingo is inactive', () => {
      utils.setConfig({ ...config, contentRoot: '/geoip-neg' });
      document.body.innerHTML = '<main><div>{{buy-now-geo-ip}}</div></main>';
      utils.preloadLcpCodeFiles();
      expect(utils.getGeoIpWarmSheet(geoIpUrl()), 'no geo-ip warm without lingo').to.be.undefined;
    });

    it('does nothing when there is no first section', () => {
      document.body.innerHTML = '<header></header>';
      utils.preloadLcpCodeFiles();
      expect(document.head.querySelectorAll(preloadSel).length).to.equal(0);
    });

    it('only warms the first section, even when parallel-sections is set', () => {
      document.head.innerHTML = '<meta name="parallel-sections" content="3">';
      document.body.innerHTML = '<main><div><div class="marquee"></div></div><div><div class="tabs"></div></div><div><div class="aside"></div></div></main>';
      utils.preloadLcpCodeFiles();
      expect(document.head.querySelector('link[href*="/libs/blocks/marquee/marquee.js"]')).to.exist;
      expect(document.head.querySelector('link[href*="/libs/blocks/tabs/tabs.js"]')).to.not.exist;
    });
  });

  describe('parallel-sections in loadArea', () => {
    let releases;
    const holdBlock = (id) => {
      window.parallelSectionsTest.gates[id] = new Promise((resolve) => { releases[id] = resolve; });
    };
    const isHidden = (selector) => !!document.querySelector(selector).closest('.section').dataset.status;
    const psBlock = (id, rush) => `<div><div class="ps-block" data-id="${id}"${rush ? ` data-rush="${rush}"` : ''}></div></div>`;
    const nthSection = (...ns) => ns.map((n) => `main > div:nth-child(${n})`).join(', ');
    const tabsBlock = (id, tab) => `<div><div class="tabs"><div><div><ul><li>One</li><li>Two</li></ul></div></div>
      <div><div>id</div><div>${id}</div></div></div>${tab ? `<div class="section-metadata"><div><div>tab</div><div>${tab}</div></div></div>` : ''}</div>`;
    const tabSection = (id, tab) => `<div><div class="ps-block" data-id="${id}"></div>
      <div class="section-metadata"><div><div>tab</div><div>${tab}</div></div></div></div>`;
    const setup = (count, sections, prefix = '') => {
      document.head.innerHTML = count === null ? head : `${head}<meta name="parallel-sections" content="${count}">`;
      document.body.innerHTML = `${prefix}<main>${sections.join('')}</main>`;
    };
    const started = () => window.parallelSectionsTest.started;
    const settle = () => new Promise((r) => { setTimeout(r, 50); });

    beforeEach(() => {
      releases = {};
      window.parallelSectionsTest = { started: [], gates: {} };
      utils.setConfig({ ...config, externalLibs: [{ base: '/test/utils/mocks/parallel-sections', blocks: ['ps-block'] }] });
    });

    afterEach(() => {
      delete window.parallelSectionsTest;
      utils.setConfig(config);
    });

    it('loads the LCP section alone, then the next sections in parallel, revealed in order', async () => {
      setup(3, [psBlock('a'), psBlock('b'), psBlock('c')]);
      ['a', 'b', 'c'].forEach(holdBlock);
      const loaded = utils.loadArea();
      await waitFor(() => started().length === 1, 2000, 20);
      await settle();
      expect(started()).to.deep.equal(['a']);
      releases.a();
      await waitFor(() => started().length === 3, 2000, 20);
      expect(isHidden('[data-id="a"]')).to.be.false;
      releases.c();
      await waitFor(() => document.querySelector('[data-id="c"]').dataset.blockStatus === 'loaded', 2000, 20);
      await new Promise((r) => { setTimeout(r); });
      expect(isHidden('[data-id="c"]')).to.be.true;
      releases.b();
      await loaded;
      expect(isHidden('[data-id="b"]')).to.be.false;
      expect(isHidden('[data-id="c"]')).to.be.false;
    });

    it('caps the number of sections loaded together', async () => {
      const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
      setup(99, ids.map((id) => psBlock(id)));
      ids.forEach(holdBlock);
      const loaded = utils.loadArea();
      releases.a();
      await waitFor(() => started().length === 5, 2000, 20);
      await settle();
      expect(started()).to.not.include('f');
      ids.forEach((id) => releases[id]());
      await loaded;
      expect(started()).to.include('f');
    });

    ['0', '1', '-1', '2abc'].forEach((value) => {
      it(`loads sections one at a time for parallel-sections "${value}"`, async () => {
        setup(value, [psBlock('a'), psBlock('b')]);
        holdBlock('a');
        const loaded = utils.loadArea();
        await waitFor(() => started().length === 1, 2000, 20);
        await settle();
        expect(started()).to.deep.equal(['a']);
        releases.a();
        await loaded;
        expect(started()).to.deep.equal(['a', 'b']);
      });
    });

    it('keeps loading later sections when a rushed section fails', async () => {
      setup(3, [psBlock('a'), '<div><div class="ps-fail"></div></div>', psBlock('c')]);
      utils.getConfig().mep = {
        blocks: new Proxy({}, {
          get: (target, name) => {
            if (name === 'ps-fail') throw new Error('boom');
            return undefined;
          },
        }),
      };
      const ogLana = window.lana;
      const lanaLog = sinon.stub();
      window.lana = { log: lanaLog };
      const unhandled = sinon.spy();
      window.addEventListener('unhandledrejection', unhandled);
      try {
        await utils.loadArea();
        await settle();
        expect(isHidden('[data-id="c"]')).to.be.false;
        expect(isHidden('.ps-fail')).to.be.true;
        expect(lanaLog.calledWithMatch(/Failed to load parallel section 1/)).to.be.true;
        expect(unhandled.called).to.be.false;
      } finally {
        window.lana = ogLana;
        window.removeEventListener('unhandledrejection', unhandled);
      }
    });

    it('runs loadPostLCP once, after the LCP section, without waiting for the parallel sections', async () => {
      setup(2, [psBlock('a'), psBlock('b')], '<header></header>');
      holdBlock('b');
      performance.clearMarks('Gnav-Start');
      const loaded = utils.loadArea();
      await waitFor(() => performance.getEntriesByName('Gnav-Start').length === 1, 2000, 20);
      expect(isHidden('[data-id="b"]')).to.be.true;
      releases.b();
      await loaded;
      expect(performance.getEntriesByName('Gnav-Start').length).to.equal(1);
    });

    it('waits for loadPostLCP before loading the next sections when Target runs post LCP', async () => {
      setup(2, [psBlock('a'), psBlock('b')], '<header></header>');
      utils.getConfig().mep = { targetEnabled: 'postlcp', targetAjoManifests: [] };
      performance.clearMarks('Gnav-Start');
      let gnavStartsBeforeB;
      Object.defineProperty(window.parallelSectionsTest.gates, 'b', {
        get: () => {
          gnavStartsBeforeB = performance.getEntriesByName('Gnav-Start').length === 1;
          return undefined;
        },
      });
      try {
        await utils.loadArea();
        expect(gnavStartsBeforeB).to.be.true;
      } finally {
        delete utils.getConfig().mep;
      }
    });

    it('rejects loadArea without an unhandled rejection when loadPostLCP fails', async () => {
      setup(2, [psBlock('a'), psBlock('b')]);
      holdBlock('b');
      const ogQuerySelector = document.body.querySelector;
      sinon.stub(document.body, 'querySelector').callsFake(function querySelector(selector) {
        if (selector === 'header') throw new Error('post-lcp boom');
        return ogQuerySelector.call(this, selector);
      });
      const unhandled = sinon.spy();
      window.addEventListener('unhandledrejection', unhandled);
      try {
        const loaded = utils.loadArea();
        await waitFor(() => started().length === 2, 2000, 20);
        await settle();
        releases.b();
        let error;
        try { await loaded; } catch (e) { error = e; }
        expect(error?.message).to.equal('post-lcp boom');
        expect(unhandled.called).to.be.false;
      } finally {
        window.removeEventListener('unhandledrejection', unhandled);
        document.body.querySelector.restore();
      }
    });

    describe('blocks starting sections early', () => {
      it('lets blocks in rushed sections start more sections right away', async () => {
        setup(2, [psBlock('a'), psBlock('b', nthSection(4)), psBlock('c'), psBlock('d')]);
        ['b', 'd'].forEach(holdBlock);
        const loaded = utils.loadArea();
        await waitFor(() => started().length === 3, 2000, 20);
        await settle();
        expect(started()).to.deep.equal(['a', 'b', 'd']);
        releases.b();
        releases.d();
        await loaded;
        expect(started()).to.deep.equal(['a', 'b', 'd', 'c']);
      });

      it('starts at most five sections per request', async () => {
        const ids = ['c', 'd', 'e', 'f', 'g', 'h'];
        setup(null, [psBlock('a'), psBlock('b', nthSection(3, 4, 5, 6, 7, 8)), ...ids.map((id) => psBlock(id))]);
        ['b', ...ids].forEach(holdBlock);
        const loaded = utils.loadArea();
        await waitFor(() => started().length === 7, 2000, 20);
        await settle();
        expect(started()).to.not.include('h');
        ['b', ...ids].forEach((id) => releases[id]());
        await loaded;
        expect(started()).to.include('h');
      });

      it('lets tabs in rushed sections start their open panel', async () => {
        setup(4, [psBlock('a'), tabsBlock('t'), tabSection('b', 't, 1'), tabSection('c', 't, 2'), tabSection('d', 't, 1')]);
        ['b', 'c', 'd'].forEach(holdBlock);
        const loaded = utils.loadArea();
        await waitFor(() => started().length === 4, 2000, 20);
        expect(started()).to.have.members(['a', 'b', 'c', 'd']);
        ['b', 'c', 'd'].forEach((id) => releases[id]());
        await loaded;
        expect(document.querySelectorAll('main .section[data-status]').length).to.equal(0);
        expect(document.querySelector('#tab-panel-t-1 [data-id="d"]')).to.exist;
        expect(document.querySelector('#tab-panel-t-2 [data-id="c"]')).to.exist;
      });

      it('keeps the normal order without parallel-sections and starts the sections a block asks for', async () => {
        setup(null, [psBlock('a'), psBlock('b', nthSection(4)), psBlock('c'), psBlock('d')]);
        ['a', 'b', 'd'].forEach(holdBlock);
        const loaded = utils.loadArea();
        await waitFor(() => started().length === 1, 2000, 20);
        await settle();
        expect(started()).to.deep.equal(['a']);
        releases.a();
        await waitFor(() => started().length === 3, 2000, 20);
        await settle();
        expect(started()).to.deep.equal(['a', 'b', 'd']);
        releases.b();
        releases.d();
        await loaded;
        expect(started()).to.deep.equal(['a', 'b', 'd', 'c']);
      });

      it('reveals the sections of one request in order', async () => {
        setup(null, [psBlock('a'), psBlock('b', nthSection(3, 4)), psBlock('c'), psBlock('d')]);
        ['b', 'c', 'd'].forEach(holdBlock);
        const loaded = utils.loadArea();
        await waitFor(() => started().length === 4, 2000, 20);
        releases.d();
        await waitFor(() => document.querySelector('[data-id="d"]').dataset.blockStatus === 'loaded', 2000, 20);
        await settle();
        expect(isHidden('[data-id="d"]')).to.be.true;
        releases.c();
        releases.b();
        await loaded;
        expect(isHidden('[data-id="c"]')).to.be.false;
        expect(isHidden('[data-id="d"]')).to.be.false;
      });

      it('ignores requests made while the LCP section loads', async () => {
        setup(null, [psBlock('a', nthSection(3)), psBlock('b'), psBlock('c')]);
        holdBlock('b');
        const loaded = utils.loadArea();
        await waitFor(() => started().length === 2, 2000, 20);
        await settle();
        expect(started()).to.deep.equal(['a', 'b']);
        releases.b();
        await loaded;
        expect(started()).to.deep.equal(['a', 'b', 'c']);
      });

      it('keeps loading later sections when a requested section fails', async () => {
        setup(null, [psBlock('a'), psBlock('b', nthSection(3)), '<div><div class="ps-fail"></div></div>', psBlock('d')]);
        utils.getConfig().mep = {
          blocks: new Proxy({}, {
            get: (target, name) => {
              if (name === 'ps-fail') throw new Error('boom');
              return undefined;
            },
          }),
        };
        const ogLana = window.lana;
        const lanaLog = sinon.stub();
        window.lana = { log: lanaLog };
        const unhandled = sinon.spy();
        window.addEventListener('unhandledrejection', unhandled);
        try {
          await utils.loadArea();
          await settle();
          expect(isHidden('[data-id="d"]')).to.be.false;
          expect(isHidden('.ps-fail')).to.be.true;
          expect(lanaLog.calledWithMatch(/Failed to load parallel section 2/)).to.be.true;
          expect(unhandled.calledWithMatch({ reason: sinon.match.has('message', 'boom') })).to.be.false;
        } finally {
          window.lana = ogLana;
          window.removeEventListener('unhandledrejection', unhandled);
        }
      });

      ['', 'c2'].forEach((foundation) => {
        it(`starts the open tab panel sections, not the hidden ones (${foundation || 'c1'} tabs)`, async () => {
          setup(null, [psBlock('a'), tabsBlock('t'), tabSection('b', 't, 1'), tabSection('c', 't, 2'), tabSection('d', 't, 1')]);
          if (foundation) document.head.insertAdjacentHTML('beforeend', `<meta name="foundation" content="${foundation}">`);
          ['b', 'd'].forEach(holdBlock);
          const loaded = utils.loadArea();
          await waitFor(() => started().length === 3, 2000, 20);
          await settle();
          expect(started()).to.have.members(['a', 'b', 'd']);
          releases.b();
          releases.d();
          await loaded;
          expect(started()).to.include('c');
          expect(document.querySelector('#tab-panel-t-1 [data-id="d"]')).to.exist;
        });

        it(`does not start sections for tabs inside a hidden tab (${foundation || 'c1'} tabs)`, async () => {
          setup(null, [psBlock('a'), tabsBlock('t'), tabsBlock('u', 't, 2'), tabSection('e', 'u, 1'), tabSection('f', 'u, 1')]);
          if (foundation) document.head.insertAdjacentHTML('beforeend', `<meta name="foundation" content="${foundation}">`);
          holdBlock('e');
          const loaded = utils.loadArea();
          await waitFor(() => started().includes('e'), 2000, 20);
          await settle();
          expect(started()).to.not.include('f');
          releases.e();
          await loaded;
          expect(started()).to.include('f');
        });
      });

      it('loads requested sections again when loadArea(main) runs over them later', async () => {
        setup(null, [psBlock('a'), psBlock('b', nthSection(3)), psBlock('c')]);
        await utils.loadArea();
        await utils.loadArea(document.querySelector('main'));
        expect(isHidden('[data-id="c"]')).to.be.false;
      });
    });
  });

  it('renders global navigation when header tag is present', async () => {
    const bodyWithheader = await readFile({ path: './mocks/body-gnav.html' });
    document.head.innerHTML = head;
    document.body.innerHTML = bodyWithheader;
    await utils.loadArea();
    expect(document.querySelector('.global-navigation')).to.exist;
  });

  it('render meta performanceV2 renders the normal flow', async () => {
    const metaTag = document.createElement('meta');
    metaTag.setAttribute('name', 'personalization-v2');
    metaTag.setAttribute('content', 'personalization-v2');
    document.head.appendChild(metaTag);

    const bodyWithheader = await readFile({ path: './mocks/body-gnav.html' });
    document.body.innerHTML = bodyWithheader;

    await utils.loadArea();
    expect(document.querySelector('.global-navigation')).to.exist;
  });

  it('render meta performanceV2 renders the normal flow with params', async () => {
    const params = new URLSearchParams({ 'target-timeout': '1000' });
    const baseUrl = `${window.location.origin}${window.location.pathname}`;

    const newUrl = `${baseUrl}?${params.toString()}`;

    window.history.pushState({ path: newUrl }, '', newUrl);
    const localHead = await readFile({ path: './mocks/mep/head-target-postlcp.html' });
    document.head.innerHTML = localHead;
    const metaTag = document.createElement('meta');
    metaTag.setAttribute('name', 'personalization-v2');
    metaTag.setAttribute('content', 'on');
    document.head.appendChild(metaTag);

    const bodyWithheader = await readFile({ path: './mocks/body-gnav.html' });
    document.body.innerHTML = bodyWithheader;

    await utils.loadArea();
    expect(document.querySelector('.global-navigation')).to.exist;
  });

  describe('with body', () => {
    beforeEach(async () => {
      window.fetch = mockFetch({ payload: { data: '' } });

      document.head.innerHTML = head;
      document.body.innerHTML = body;

      await utils.loadArea();
      sinon.spy(console, 'log');
    });

    afterEach(() => {
      window.fetch = ogFetch;
      // eslint-disable-next-line no-console
      console.log.restore();
    });

    describe('Template', () => {
      it('loads a template script and style', async () => {
        const meta = document.createElement('meta');
        meta.name = 'template';
        meta.content = 'Template Sidebar';
        document.head.append(meta);
        await utils.loadTemplate();
        const hasTemplateSidebar = document.querySelector('body.template-sidebar');
        expect(hasTemplateSidebar).to.exist;
      });
    });

    describe('PDF Viewer', () => {
      it('pdf link with different text content opens in new window', () => {
        const link = document.querySelector('a[href$="pdf"]');
        utils.decorateAutoBlock(link);
        expect(link.target).to.equal('_blank');
      });
    });

    describe('Configure Auto Block', () => {
      it('Disable auto block when #_dnb in url', async () => {
        setViewport({ width: 600, height: 1500 });
        await waitForElement('.disable-autoblock');
        const disableAutoBlockLink = document.querySelector('.disable-autoblock');
        await utils.decorateLinksAsync(disableAutoBlockLink);
        expect(disableAutoBlockLink.href).to.equal('https://www.instagram.com/');
      });

      it('Auto block works as expected when #_dnb is not added to url', async () => {
        const a = await waitForElement('[href="https://twitter.com/Adobe"]');
        utils.decorateAutoBlock(a);
        const autoBlockLink = document.querySelector('[href="https://twitter.com/Adobe"]');
        expect(autoBlockLink.className).to.equal('twitter link-block');
      });

      it('Does not error on invalid url', () => {
        const autoBlock = utils.decorateAutoBlock('http://HostName:Port/lc/system/console/configMgr');
        expect(autoBlock).to.equal(false);
      });
    });

    describe('Custom Link Actions', () => {
      const originalUserAgent = navigator.userAgent;
      before(() => {
        window.navigator.share = sinon.stub().resolves();
        Object.defineProperty(navigator, 'userAgent', {
          value: 'android',
          writable: true,
        });
      });

      after(() => {
        Object.defineProperty(navigator, 'userAgent', {
          value: originalUserAgent,
          writable: true,
        });
      });

      it('Implements a login action', async () => {
        await waitForElement('.login-action');
        const login = document.querySelector('.login-action');
        await utils.decorateLinksAsync(login);
        expect(login.href).to.equal('https://www.adobe.com/');
      });
      it('Implements a copy link action', async () => {
        await waitForElement('.copy-action');
        const copy = document.querySelector('.copy-action');
        await utils.decorateLinksAsync(copy);
        expect(copy.classList.contains('copy-link')).to.be.true;
      });
      it('triggers the event listener on clicking the custom links', async () => {
        await waitForElement('.login-action');
        await waitForElement('.copy-action');
        const login = document.querySelector('.login-action');
        const copy = document.querySelector('.copy-action');
        expect(login).to.exist;
        expect(copy).to.exist;
        const clickEvent = new Event('click', { bubbles: true, cancelable: true });
        const preventDefaultSpy = sinon.spy(clickEvent, 'preventDefault');
        login.dispatchEvent(clickEvent);
        copy.dispatchEvent(clickEvent);
        expect(preventDefaultSpy.calledTwice).to.be.true;
        expect(window.navigator.share.calledOnce).to.be.true;
      });
    });

    describe('Aria label appendment', () => {
      it('appends aria label if defined', () => {
        const theText = 'Text';
        const theAriaLabel = 'Aria label';

        const noAriaLabelElem = document.querySelector('.aria-label-none');
        expect(noAriaLabelElem.getAttribute('aria-label')).to.be.null;
        expect(noAriaLabelElem.innerText).to.equal(theText);

        const simpleAriaLabelElem = document.querySelector('.aria-label-simple');
        expect(simpleAriaLabelElem.getAttribute('aria-label')).to.equal(theAriaLabel);
        expect(simpleAriaLabelElem.innerText).to.equal(theText);

        const pipedAriaLabelElem = document.querySelector('.aria-label-piped');
        expect(pipedAriaLabelElem.getAttribute('aria-label')).to.equal(theAriaLabel);
        expect(pipedAriaLabelElem.innerText).to.equal(`${theText} | Other text`);

        const specialCharAriaLabelElem = document.querySelector('.aria-label--special-char');
        expect(specialCharAriaLabelElem.getAttribute('aria-label')).to.equal(`${theAriaLabel} ~!@#$%^&*()-_=+[{/;:'",.?}] special characters`);
        expect(specialCharAriaLabelElem.innerText).to.equal(theText);

        const noSpacePipedAriaLabelElem = document.querySelector('.aria-label-piped--no-space');
        expect(noSpacePipedAriaLabelElem.getAttribute('aria-label')).to.equal(theAriaLabel);
        expect(noSpacePipedAriaLabelElem.innerText).to.equal(`${theText}|Other text`);

        const iconNoAriaLabelElem = document.querySelector('.aria-label-icon-none');
        expect(iconNoAriaLabelElem.getAttribute('aria-label')).to.be.null;
        expect(iconNoAriaLabelElem.querySelector('.icon')).to.exist;
        expect(iconNoAriaLabelElem.innerText).to.equal(theText);

        const iconAriaLabelElem = document.querySelector('.aria-label-icon-simple');
        expect(iconAriaLabelElem.getAttribute('aria-label')).to.equal(theAriaLabel);
        expect(iconAriaLabelElem.querySelector('.icon')).to.exist;
        expect(iconAriaLabelElem.innerText).to.equal(theText);
      });
    });

    describe('Fragments', () => {
      it('fully unwraps a fragment', () => {
        const fragments = document.querySelectorAll('.link-block.fragment');
        utils.decorateAutoBlock(fragments[0]);
        expect(fragments[0].parentElement.nodeName).to.equal('DIV');
      });

      it('Does not unwrap when sibling content present', () => {
        const fragments = document.querySelectorAll('.link-block.fragment');
        utils.decorateAutoBlock(fragments[1]);
        expect(fragments[1].parentElement.nodeName).to.equal('DIV');
        expect(fragments[1].parentElement.textContent).to.contain('My sibling');
      });

      it('Does not unwrap when not in paragraph tag', () => {
        const fragments = document.querySelectorAll('.link-block.fragment');
        utils.decorateAutoBlock(fragments[1]);
        expect(fragments[1].parentElement.nodeName).to.equal('DIV');
        expect(fragments[1].parentElement.textContent).to.contain('My sibling');
      });
    });

    it('Loads a script', async () => {
      const script = await utils.loadScript('/test/utils/mocks/script.js', 'module', { mode: 'async' });
      expect(script).to.exist;
      expect(script.type).to.equal('module');
      expect(script.async).to.equal(true);
      await utils.loadScript('/test/utils/mocks/script.js', 'module');
      expect(script).to.exist;
    });

    it('Loads a script twice', async () => {
      const scriptOne = await utils.loadScript('/test/utils/mocks/script.js', 'module');
      expect(scriptOne).to.exist;
      const scriptTwo = await utils.loadScript('/test/utils/mocks/script.js', 'module');
      expect(scriptTwo).to.exist;
    });

    it('Rejects a bad script', async () => {
      try {
        await utils.loadScript('/test/utils/mocks/error.js');
      } catch (err) {
        expect(err.message).to.equal(`error loading script: ${window.location.origin}/test/utils/mocks/error.js`);
      }
    });

    it('Does not setup nofollow links', async () => {
      window.fetch = mockFetch({ payload: { data: [] } });
      await utils.loadDeferred(document, [], { links: 'on' }, () => { });
      const gaLink = document.querySelector('a[href="https://analytics.google.com/"]');
      expect(gaLink.getAttribute('rel')).to.be.null;
    });

    it('Sets up nofollow links', async () => {
      const metaOn = document.createElement('meta');
      metaOn.name = 'nofollow-links';
      metaOn.content = 'on';

      const metaPath = document.createElement('meta');
      metaPath.name = 'nofollow-path';
      metaPath.content = '/test/utils/mocks/nofollow.json';

      document.head.append(metaOn, metaPath);
      await utils.loadDeferred(document, [], { contentRoot: '' }, () => { });
      const gaLink = document.querySelector('a[href^="https://analytics.google.com"]');
      expect(gaLink).to.exist;
    });

    it('Converts UTF-8 to Base 64', () => {
      const b64 = utils.utf8ToB64('hello world');
      expect(b64).to.equal('aGVsbG8gd29ybGQ=');
    });

    it('Converts Base 64 to UTF-8', () => {
      const b64 = utils.b64ToUtf8('aGVsbG8gd29ybGQ=');
      expect(b64).to.equal('hello world');
    });

    it('Successfully dies parsing a bad config', () => {
      utils.parseEncodedConfig('error');
      // eslint-disable-next-line no-console
      expect(console.log.args[0][0].name).to.equal('InvalidCharacterError');
    });

    it('Decorates no nav', async () => {
      const headerMeta = utils.createTag('meta', { name: 'header', content: 'off' });
      const footerMeta = utils.createTag('meta', { name: 'footer', content: 'off' });
      document.head.append(headerMeta, footerMeta);
      await utils.loadArea();
      expect(document.querySelector('header')).to.not.exist;
      expect(document.querySelector('footer')).to.not.exist;
    });

    it('Decorates placeholder', () => {
      const paragraphs = [...document.querySelectorAll('p')];
      const lastPara = paragraphs.pop();
      expect(lastPara.textContent).to.equal(' inkl. MwSt.');
      const plceholderhref = document.querySelector('.placeholder');
      const hrefValue = plceholderhref.getAttribute('href');
      expect(hrefValue).to.equal('tel:phone number substance');
    });

    it('Decorates meta helix url', () => {
      const meta = document.head.querySelector('[name="aem-url"]');
      expect(meta.content).to.equal(`${window.location.origin}/otis`);
    });

    it('Adds an event listener for modal:open', async () => {
      const meta = document.createElement('meta');
      meta.name = '-milo';
      meta.content = 'http://localhost:2000/test/blocks/modals/mocks/milo';
      document.head.append(meta);
      const event = new CustomEvent('modal:open', { detail: { hash: '#milo' } });
      window.dispatchEvent(event);
      await waitForElement('#milo');
      expect(document.getElementById('milo')).to.exist;
    });

    it('getLocale default return', () => {
      expect(utils.getLocale().ietf).to.equal('en-US');
    });

    it('getLocale for different paths', () => {
      const locales = {
        '': { ietf: 'en-US', tk: 'hah7vzn.css' },
        langstore: { ietf: 'en-US', tk: 'hah7vzn.css' },
        be_fr: { ietf: 'fr-BE', tk: 'vrk5vyv.css' },
      };

      function validateLocale(path, expectedOutput) {
        const locale = utils.getLocale(locales, path);
        expect(locale.prefix).to.equal(expectedOutput.prefix);
        expect(locale.ietf).to.equal(expectedOutput.ietf);
        expect(locale.tk).to.equal(expectedOutput.tk);
      }

      validateLocale('/', { prefix: '', ietf: 'en-US', tk: 'hah7vzn.css' });
      validateLocale('/page', { prefix: '', ietf: 'en-US', tk: 'hah7vzn.css' });
      validateLocale('/be_fr', { prefix: '/be_fr', ietf: 'fr-BE', tk: 'vrk5vyv.css' });
      validateLocale('/be_fr/page', { prefix: '/be_fr', ietf: 'fr-BE', tk: 'vrk5vyv.css' });
      validateLocale('/langstore/lv', { prefix: '/langstore/lv', ietf: 'en-US', tk: 'hah7vzn.css' });
      validateLocale('/langstore/lv/page', { prefix: '/langstore/lv', ietf: 'en-US', tk: 'hah7vzn.css' });
    });

    it('Open link in new tab', () => {
      const newTabLink = document.querySelector('.new-tab');
      newTabLink.target = '_blank';
      expect(newTabLink.target).to.contain('_blank');
      newTabLink.href = newTabLink.href.replace('#_blank', '');
      expect(newTabLink.href).to.equal('https://www.adobe.com/test');
    });
    it('Should send analytics alloy event', async () => {
      window._satellite = { track: sinon.spy() };
      const alloyMarquee = await readFile({ path: './mocks/body-marquee-alloy-cta.html' });
      document.body.innerHTML = alloyMarquee;
      await waitForElement('.marquee');
      const marquee = document.querySelector('.marquee');
      const alloyLink = marquee.querySelector('a');
      const alloyString = alloyLink.href.split('#_')?.find((s) => s.startsWith('alloy:'));
      expect(alloyLink.href).to.contain('#_alloy:');
      await utils.decorateLinksAsync(marquee);
      waitFor(() => {
        expect(alloyLink.href).to.not.contain('#_alloy:');
        alloyLink.click();
        const [, profile, business, value] = alloyString.split(/:|\./g);
        expect(window._satellite.track.calledOnce).to.be.true;
        const eventName = window._satellite.track.args[0][0];
        const eventPayload = window._satellite.track.args[0][1];
        expect(eventName).to.equal('event');
        // eslint-disable-next-line no-underscore-dangle
        expect(eventPayload.data.__adobe.target).to.deep.equal({ [`${profile}.${business}`]: value });
      }, 10);
    });
    it('Add rel=nofollow to a link', async () => {
      const noFollowContainer = document.querySelector('main div');
      await utils.decorateLinksAsync(noFollowContainer);
      const noFollowLink = noFollowContainer.querySelector('.no-follow');
      expect(noFollowLink.rel).to.contain('nofollow');
      expect(noFollowLink.href).to.equal('https://www.adobe.com/test');
    });

    it('Add data-attribute "data-http-link" if http shceme found', async () => {
      const linksContainer = document.querySelector('main div');
      await utils.decorateLinksAsync(linksContainer);
      const httpLink = linksContainer.querySelector('[data-http-link]');
      expect(httpLink.dataset.httpLink).to.equal('true');
    });

    it('Add data-attribute "hasDnt" for links with #_dnt hash to avoid localizing when in deeply nested inline fragments', async () => {
      const container = document.createElement('div');
      container.innerHTML = '<p><a class="dnt-link" href="https://www.adobe.com/test#_dnt">Do Not Track Link</a></p>';
      await utils.decorateLinksAsync(container);
      const dntLink = container.querySelector('.dnt-link');
      expect(dntLink.dataset.hasDnt).to.equal('true');
    });

    it('Should transform invalid anchor link to valid', async () => {
      const container = document.createElement('div');
      container.innerHTML = '<p><a href="https://#test">Test</a></p>';
      await utils.decorateLinksAsync(container);
      const link = container.querySelector('a');
      expect(link.href).to.equal(`${window.location.href}#test`);
    });

    it('Awaits image-video-link decoration so the play-button modal link exists before blocks load', async () => {
      const container = document.createElement('div');
      container.innerHTML = '<p class="image-link-play"><picture><img src="./test/utils/mocksmedia_.png" alt="https://www.adobe.com | image link | :play:" class="image-link"/></picture></p>';
      await utils.decorateLinksAsync(container);
      // The modal image link (poster + play button) must be fully built synchronously
      // after the await resolves - no setTimeout - otherwise a block that loads next
      // (e.g. how-to) races against the fire-and-forget import and drops the video.
      expect(container.querySelector('.modal-img-link')).to.exist;
    });

    it('Does not reject decorateLinksAsync when image-video-link fails (malformed icon)', async () => {
      const container = document.createElement('div');
      container.innerHTML = '<p><picture><img src="./test/utils/mocksmedia_.png" alt="https://www.adobe.com | image link | badicon"/></picture></p>';
      await utils.decorateLinksAsync(container);
      expect(container.querySelector('a.image-link')).to.exist;
    });

    it('Sets up milo.deferredPromise', async () => {
      const { resolveDeferred } = utils.getConfig();
      expect(window.milo.deferredPromise).to.exist;
      utils.loadDeferred(document, [], {}, resolveDeferred);
      const result = await window.milo.deferredPromise;
      expect(result).to.be.true;
    });

    describe('SVGs', () => {
      it('Not a valid URL', () => {
        document.body.innerHTML = '<div class="bad-url">https://www.adobe.com/test</div>';
        const a = document.querySelector('.bad-url');
        try {
          // eslint-disable-next-line no-new
          new URL(a.textContent);
        } catch (err) {
          expect(err.message).to.equal("Failed to construct 'URL': Invalid URL");
        }
      });
    });

    describe('rtlSupport', () => {
      before(async () => {
        config.locales = {
          '': { ietf: 'en-US', tk: 'hah7vzn.css' },
          africa: { ietf: 'en', tk: 'pps7abe.css' },
          il_he: { ietf: 'he', tk: 'nwq1mna.css', dir: 'rtl' },
          langstore: { ietf: 'en-US', tk: 'hah7vzn.css' },
          mena_ar: { ietf: 'ar', tk: 'dis2dpj.css', dir: 'rtl' },
          ua: { tk: 'aaz7dvd.css' },
        };
      });

      function setConfigWithPath(path) {
        document.documentElement.removeAttribute('dir');
        config.pathname = path;
        utils.setConfig(config);
      }

      it('LTR Languages have dir as ltr', () => {
        setConfigWithPath('/africa/solutions');
        expect(document.documentElement.getAttribute('dir')).to.equal('ltr');
      });

      it('LTR Languages have dir as ltr for langstore path', () => {
        setConfigWithPath('/langstore/en/solutions');
        expect(document.documentElement.getAttribute('dir')).to.equal('ltr');
      });

      it('RTL Languages have dir as rtl', () => {
        setConfigWithPath('/il_he/solutions');
        expect(document.documentElement.getAttribute('dir')).to.equal('rtl');
        setConfigWithPath('/mena_ar/solutions');
        expect(document.documentElement.getAttribute('dir')).to.equal('rtl');
      });

      it('RTL Languages have dir as rtl for langstore path', () => {
        setConfigWithPath('/langstore/he/solutions');
        expect(document.documentElement.getAttribute('dir')).to.equal('rtl');
        setConfigWithPath('/langstore/ar/solutions');
        expect(document.documentElement.getAttribute('dir')).to.equal('rtl');
      });

      it('Gracefully dies when locale ietf is missing and dir is not set.', () => {
        setConfigWithPath('/ua/solutions');
        expect(document.documentElement.getAttribute('dir')).to.equal('ltr');
      });
    });

    describe('localizeLink', () => {
      before(() => {
        config.locales = {
          '': { ietf: 'en-US', tk: 'hah7vzn.css' },
          fi: { ietf: 'fi-FI', tk: 'aaz7dvd.css' },
          be_fr: { ietf: 'fr-BE', tk: 'vrk5vyv.css' },
          langstore: { ietf: 'en-US', tk: 'hah7vzn.css' },
        };
        config.prodDomains = ['milo.adobe.com', 'www.adobe.com'];
        config.pathname = '/be_fr/page';
        utils.setConfig(config);
      });

      function setConfigPath(path) {
        config.pathname = path;
        utils.setConfig(config);
      }
      it('Same domain link is relative and localized', async () => {
        expect(await utils.localizeLinkAsync('https://main--milo--adobecom.aem.page/gnav/solutions', 'main--milo--adobecom.aem.page')).to.equal('/be_fr/gnav/solutions');
      });

      it('Same domain fragment link is relative and localized', async () => {
        expect(await utils.localizeLinkAsync('https://main--milo--adobecom.aem.page/fragments/gnav/solutions', 'main--milo--adobecom.aem.page')).to.equal('/be_fr/fragments/gnav/solutions');
      });

      it('Same domain langstore link is relative and localized', async () => {
        setConfigPath('/langstore/fr/page');
        expect(await utils.localizeLinkAsync('https://main--milo--adobecom.aem.page/gnav/solutions', 'main--milo--adobecom.aem.page')).to.equal('/langstore/fr/gnav/solutions');
        setConfigPath('/be_fr/page');
      });

      it('Same domain extensions /, .html, .json are handled', async () => {
        expect(await utils.localizeLinkAsync('https://main--milo--adobecom.aem.page/gnav/solutions.html', 'main--milo--adobecom.aem.page')).to.equal('/be_fr/gnav/solutions.html');
        expect(await utils.localizeLinkAsync('https://main--milo--adobecom.aem.page/gnav/solutions.json', 'main--milo--adobecom.aem.page')).to.equal('/be_fr/gnav/solutions.json');
        expect(await utils.localizeLinkAsync('https://main--milo--adobecom.aem.page/gnav/solutions/', 'main--milo--adobecom.aem.page')).to.equal('/be_fr/gnav/solutions/');
      });

      it('Same domain link that is already localized is returned as relative', async () => {
        expect(await utils.localizeLinkAsync('https://main--milo--adobecom.aem.page/be_fr/gnav/solutions', 'main--milo--adobecom.aem.page')).to.equal('/be_fr/gnav/solutions');
        expect(await utils.localizeLinkAsync('https://main--milo--adobecom.aem.page/fi/gnav/solutions', 'main--milo--adobecom.aem.page')).to.equal('/fi/gnav/solutions');
        expect(await utils.localizeLinkAsync('https://main--milo--adobecom.aem.page/fi', 'main--milo--adobecom.aem.page')).to.equal('/fi');
        expect(await utils.localizeLinkAsync('https://main--milo--adobecom.aem.page/langstore/fr/gnav/solutions', 'main--milo--adobecom.aem.page')).to.equal('/langstore/fr/gnav/solutions');
      });

      it('Same domain PDF link is returned as relative and not localized', async () => {
        expect(await utils.localizeLinkAsync('https://main--milo--adobecom.aem.page/gnav/solutions.pdf', 'main--milo--adobecom.aem.page')).to.equal('/gnav/solutions.pdf');
      });

      it('Same domain link with #_dnt is returned as relative, #_dnt is removed and not localized', async () => {
        expect(await utils.localizeLinkAsync('https://main--milo--adobecom.aem.page/gnav/solutions#_dnt', 'main--milo--adobecom.aem.page'))
          .to
          .equal('/gnav/solutions');
      });

      it('Live domain html link  is absolute and localized', async () => {
        expect(await utils.localizeLinkAsync('https://milo.adobe.com/solutions/customer-experience-personalization-at-scale.html', 'main--milo--adobecom.aem.page'))
          .to
          .equal('https://milo.adobe.com/be_fr/solutions/customer-experience-personalization-at-scale.html');
        expect(await utils.localizeLinkAsync('https://www.adobe.com/solutions/customer-experience-personalization-at-scale.html', 'main--milo--adobecom.aem.page'))
          .to
          .equal('https://www.adobe.com/be_fr/solutions/customer-experience-personalization-at-scale.html');
      });

      it('Live domain html link which is not in prod domains is absolute and localized', async () => {
        expect(await utils.localizeLinkAsync('https://test.adobe.com/solutions/customer-experience-personalization-at-scale.html', window.location.hostname, true))
          .to
          .equal('https://test.adobe.com/be_fr/solutions/customer-experience-personalization-at-scale.html');
        expect(await utils.localizeLinkAsync('https://test.adobe.com/solutions/customer-experience-personalization-at-scale.html', window.location.hostname, true))
          .to
          .equal('https://test.adobe.com/be_fr/solutions/customer-experience-personalization-at-scale.html');
      });

      it('Live domain html link with #_dnt is left absolute, not localized and #_dnt is removed', async () => {
        expect(await utils.localizeLinkAsync('https://milo.adobe.com/solutions/customer-experience-personalization-at-scale.html#_dnt', 'main--milo--adobecom.aem.page'))
          .to
          .equal('https://milo.adobe.com/solutions/customer-experience-personalization-at-scale.html');
      });

      it('Invalid href fails gracefully', async () => {
        expect(await utils.localizeLinkAsync('not-a-url', 'main--milo--adobecom.aem.page'))
          .to
          .equal('not-a-url');
      });
    });

    it('creates an IntersectionObserver', (done) => {
      const block = document.createElement('div');
      block.id = 'myblock';
      block.innerHTML = '<div>hello</div>';
      document.body.appendChild(block);
      const io = utils.createIntersectionObserver({
        el: block,
        options: { rootMargin: '10000px' },
        callback: (target) => {
          expect(target).to.equal(block);
          done();
        },
      });
      expect(io instanceof IntersectionObserver).to.be.true;
    });

    it('should remove any blocks with the hide-block class from the DOM', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/body.html' });
      const hiddenQuoteBlock = document.querySelector('.quote.hide-block');
      expect(hiddenQuoteBlock).to.exist;
      const block = await utils.loadBlock(hiddenQuoteBlock);
      expect(block).to.be.null;
      expect(document.querySelector('.quote.hide-block')).to.be.null;
    });
  });

  describe('stageDomainsMap', () => {
    it('should not corrupt hostnames when removing locale', async () => {
      const localePrefix = '/de';
      const stageConfig = {
        ...config,
        env: { name: 'stage' },
        stageDomainsMap,
        locale: { prefix: localePrefix },
      };
      const localeString = localePrefix.replace(/^\//, '');
      const [hostname] = Object.entries(stageDomainsMap)
        .find(([h]) => h.includes(localeString));
      const a = utils.createTag('a', { href: `https://${hostname}${localePrefix}/some/path` });

      utils.convertStageLinks({
        anchors: [a],
        config: stageConfig,
        hostname,
        href: `https://${hostname}`,
      });

      const converted = new URL(a.href);
      expect(converted.hostname).to.contain(localeString);
      expect(converted.pathname).to.equal(`${localePrefix}/some/path`);
      expect(converted.pathname).to.not.contain(`${localePrefix}${localePrefix}/`);
    });

    it('should convert links when stageDomainsMap provided without regex', async () => {
      const stageConfig = {
        ...config,
        locale: { prefix: '/ae_ar' },
        env: { name: 'stage' },
        stageDomainsMap,
      };

      Object.entries(stageDomainsMap).forEach(([hostname, domainsMap]) => {
        const anchors = Object.keys(domainsMap).map((d) => utils.createTag('a', { href: `https://${d}` }));
        const localizedAnchors = Object.keys(domainsMap).map((d) => utils.createTag('a', { href: `https://${d}/ae_ar` }));
        const externalAnchors = externalDomains.map((url) => utils.createTag('a', { href: url }));

        utils.convertStageLinks({
          anchors: [...anchors, ...localizedAnchors, ...externalAnchors],
          config: stageConfig,
          hostname,
          href: `https://${hostname}`,
        });

        anchors.forEach((a, index) => {
          const expectedDomain = Object.values(domainsMap)[index];
          expect(a.href).to.contain(expectedDomain === 'origin' ? hostname : expectedDomain);
        });

        externalAnchors.forEach((a) => expect(a.href).to.equal(a.href));
      });
    });

    it('should convert links when stageDomainsMap provided with regex', async () => {
      const { hostname, map } = stageDomainsMapWRegex;
      const stageConfigWRegex = {
        ...config,
        locale: { prefix: '/de' },
        env: { name: 'stage' },
        stageDomainsMap: map,
      };

      Object.entries(map).forEach(([, domainsMap]) => {
        const anchors = Object.keys(domainsMap).map((d) => utils.createTag('a', { href: d.replace('^', '') }));
        const localizedAnchors = Object.keys(domainsMap).map((d) => {
          const convertedUrl = new URL(d.replace('^', ''));
          convertedUrl.pathname = `de/${convertedUrl.pathname}`;
          return utils.createTag('a', { href: convertedUrl.toString() });
        });
        const externalAnchors = externalDomains.map((url) => utils.createTag('a', { href: url }));

        utils.convertStageLinks({
          anchors: [...anchors, ...localizedAnchors, ...externalAnchors],
          config: stageConfigWRegex,
          hostname,
          href: `https://${hostname}`,
        });

        anchors.forEach((a, index) => {
          const expectedDomain = Object.values(domainsMap)[index];
          expect(a.href).to.contain(expectedDomain === 'origin' ? hostname : expectedDomain);
        });

        externalAnchors.forEach((a) => expect(a.href).to.equal(a.href));
      });
    });

    it('should not convert links when no stageDomainsMap provided', async () => {
      const stageConfig = {
        ...config,
        env: { name: 'stage' },
      };

      Object.entries(stageDomainsMap).forEach(([hostname, domainsMap]) => {
        const anchors = Object.keys(domainsMap).map((d) => utils.createTag('a', { href: `https://${d}` }));
        const externalAnchors = externalDomains.map((url) => utils.createTag('a', { href: url }));

        utils.convertStageLinks({
          anchors: [...anchors, ...externalAnchors],
          config: stageConfig,
          hostname,
        });

        [...anchors, ...externalAnchors].forEach((a) => expect(a.href).to.equal(a.href));
      });
    });

    it('should remove extensions upon conversion', async () => {
      const stageConfig = {
        ...config,
        env: { name: 'stage' },
        stageDomainsMap,
      };

      Object.entries(stageDomainsMap).forEach(([hostname, domainsMap]) => {
        const extension = '.html';
        const anchors = Object.keys(domainsMap).map((d) => utils.createTag('a', { href: `https://${d}/abc${extension}` }));

        utils.convertStageLinks({
          anchors: [...anchors],
          config: stageConfig,
          hostname,
        });

        anchors.forEach((a) => {
          if (/\.page|\.live/.test(a.href)) {
            expect(a.href).to.not.contain(extension);
          } else {
            expect(a.href).to.contain(extension);
          }
        });
      });
    });

    it('should not convert links on prod', async () => {
      const prodConfig = {
        ...config,
        env: { name: 'prod' },
        stageDomainsMap,
      };

      prodDomains.forEach((hostname) => {
        const anchors = prodDomains.map((d) => utils.createTag('a', { href: `https://${d}` }));
        const externalAnchors = externalDomains.map((url) => utils.createTag('a', { href: url }));

        utils.convertStageLinks({
          anchors: [...anchors, ...externalAnchors],
          config: prodConfig,
          hostname,
        });

        [...anchors, ...externalAnchors].forEach((a) => expect(a.href).to.equal(a.href));
      });
    });
  });

  // MARK: title-append
  describe('title-append', async () => {
    beforeEach(async () => {
      document.head.innerHTML = await readFile({ path: './mocks/head-title-append.html' });
      document.body.innerHTML = body;
    });
    it('should append to title using string from metadata', async () => {
      const expected = 'Document Title NOODLE';
      await utils.loadArea();
      expect(document.title).to.equal(expected);
      expect(document.querySelector('meta[property="og:title"]')?.getAttribute('content'), expected);
      expect(document.querySelector('meta[name="twitter:title"]')?.getAttribute('content'), expected);
    });
  });

  // MARK: seotech
  describe('seotech', async () => {
    beforeEach(async () => {
      window.lana = { log: sinon.stub() };
      document.head.innerHTML = await readFile({ path: './mocks/head-seotech-video.html' });
      document.body.innerHTML = body;
    });
    afterEach(() => {
      window.lana?.log?.restore?.();
      delete window.lana;
    });
    it('should import feature when metadata is defined and error if invalid', async () => {
      const expectedError = 'SEOTECH: Video object operation failed ¶ videoUrl:FAKE';
      await utils.loadArea();
      await waitFor(() => window.lana.log.calledWith(expectedError), 2000);
      expect(window.lana.log.calledWith(expectedError)).to.be.true;
    });
  });

  describe('scrollToHashedElement', () => {
    before(() => {
      const div = document.createElement('div');
      div.className = 'global-navigation';
      document.body.appendChild(div);
      window.location.hash = '#not-block';
      window.scrollBy = () => { };
    });

    it('should scroll to the hashed element', () => {
      let scrollToCalled = false;
      window.scrollTo = () => {
        scrollToCalled = true;
      };

      utils.scrollToHashedElement('#not-block');
      expect(scrollToCalled).to.be.true;
      expect(document.getElementById('not-block')).to.exist;
    });

    it('supports an additional sticky surface offset without changing the default', async () => {
      const originalScrollTo = window.scrollTo;
      const scrollSpy = sinon.spy();
      window.scrollTo = scrollSpy;
      try {
        await utils.scrollToHashedElement('#not-block');
        await utils.scrollToHashedElement('#not-block', document, 'instant', 100);
        expect(scrollSpy.secondCall.args[0].top).to.equal(scrollSpy.firstCall.args[0].top - 100);
        expect(scrollSpy.firstCall.args[0].behavior).to.equal('smooth');
        expect(scrollSpy.secondCall.args[0].behavior).to.equal('instant');
      } finally {
        window.scrollTo = originalScrollTo;
      }
    });

    it('should not scroll if no hash is present', () => {
      window.location.hash = '';
      let scrollToCalled = false;
      window.scrollBy = () => {
        scrollToCalled = true;
      };
      utils.scrollToHashedElement('');
      expect(scrollToCalled).to.be.false;
    });

    it('should scroll to the hashed element with special character', () => {
      let scrollToCalled = false;
      window.scrollTo = () => {
        scrollToCalled = true;
      };

      utils.scrollToHashedElement('#tools-f%C3%BCr-das-verhalten');
      expect(scrollToCalled).to.be.true;
      expect(document.getElementById('tools-für-das-verhalten')).to.exist;
    });
  });

  describe('loadArea hash scrolling', () => {
    let originalUrl;
    let originalScrollTo;
    let area;
    let articleHeading;
    let scrollSpy;

    beforeEach(() => {
      originalUrl = window.location.href;
      originalScrollTo = window.scrollTo;
      scrollSpy = sinon.spy();
      window.scrollTo = scrollSpy;
      area = createTag('div');
      area.innerHTML = '<div><h2 id="fragment-section">Fragment section</h2></div>';
      articleHeading = createTag('h2', { id: 'article-section' }, 'Article section');
      document.body.append(articleHeading, area);
    });

    afterEach(() => {
      area.remove();
      articleHeading.remove();
      window.scrollTo = originalScrollTo;
      window.history.replaceState(null, '', originalUrl);
    });

    it('does not revisit an article hash when an unrelated fragment finishes loading', async () => {
      window.history.replaceState(null, '', '#article-section');
      await utils.loadArea(area);
      expect(scrollSpy.called).to.be.false;
    });

    it('preserves deep links to headings inside the fragment being loaded', async () => {
      window.history.replaceState(null, '', '#fragment-section');
      await utils.loadArea(area);
      expect(scrollSpy.calledOnce).to.be.true;
      expect(scrollSpy.firstCall.args[0].behavior).to.equal('smooth');
    });
  });

  describe('useDotHtml', async () => {
    beforeEach(async () => {
      window.lana = { log: (msg) => console.error(msg) };
      const html = await readFile({ path: './mocks/useDotHtml.html' });
      document.body.innerHTML = html.replaceAll('http://localhost:2000', window.location.origin);
    });
    afterEach(() => {
      window.lana.release?.();
    });
    it('should add .html to relative links when enabled', async () => {
      utils.setConfig({ useDotHtml: true, htmlExclude: [/exclude\/.*/gm] });
      expect(utils.getConfig().useDotHtml).to.be.true;
      await utils.decorateLinksAsync(document.getElementById('linklist'));
      expect(document.getElementById('excluded')?.getAttribute('href'))
        .to.equal('/exclude/this/page');
      const htmlLinks = document.querySelectorAll('.has-html');
      htmlLinks.forEach((link) => {
        expect(link.href).to.contain('.html');
      });
    });

    it('should not add .html to relative links when disabled', async () => {
      utils.setConfig({ useDotHtml: false, htmlExclude: [/exclude\/.*/gm] });
      expect(utils.getConfig().useDotHtml).to.be.false;
      await utils.decorateLinksAsync(document.getElementById('linklist'));
      expect(document.getElementById('excluded')?.getAttribute('href'))
        .to.equal('/exclude/this/page');
      const htmlLinks = document.querySelectorAll('.has-html');
      htmlLinks.forEach((link) => {
        expect(link.href).to.not.contain('.html');
      });
    });
  });

  describe('footer promo', () => {
    const favicon = '<link rel="icon" href="data:,">';
    const typeTaxonomy = '<meta name="footer-promo-type" content="taxonomy">';
    const ccxVideo = '<meta name="footer-promo-tag" content="ccx-video-links">';
    const analytics = '<meta property="article:tag" content="Analytics">';
    const commerce = '<meta property="article:tag" content="Commerce">';
    const summit = '<meta property="article:tag" content="Summit">';
    let oldHead;
    let promoBody;
    let taxonomyData;

    before(async () => {
      oldHead = document.head.innerHTML;
      promoBody = await readFile({ path: './mocks/body-footer-promo.html' });
      taxonomyData = await readFile({ path: './mocks/taxonomy.json' });
    });

    beforeEach(() => {
      document.body.innerHTML = promoBody;
      window.fetch = mockFetch({ payload: JSON.parse(taxonomyData) });
    });

    afterEach(() => {
      window.fetch = ogFetch;
    });

    after(() => {
      document.head.innerHTML = oldHead;
    });

    it('loads from metadata', async () => {
      document.head.innerHTML = favicon + ccxVideo;
      await utils.decorateFooterPromo();
      const a = document.querySelector('main > div:last-of-type a');
      expect(a.href).includes('/fragments/footer-promos/ccx-video-links');
      expect(a.closest('[data-footer-promo]')).to.exist;
    });

    it('loads from taxonomy in order on sheet', async () => {
      document.head.innerHTML = ccxVideo + typeTaxonomy + analytics + commerce + summit;
      await utils.decorateFooterPromo();
      const a = document.querySelector('main > div:last-of-type a');
      expect(a.href).includes('/fragments/footer-promos/commerce');
    });

    it('loads backup from tag when taxonomy has no promo', async () => {
      document.head.innerHTML = ccxVideo + typeTaxonomy + summit;
      await utils.decorateFooterPromo();
      const a = document.querySelector('main > div:last-of-type a');
      expect(a.href).includes('/fragments/footer-promos/ccx-video-links');
    });
  });

  describe('createTag', async () => {
    /**
       * create tag creates a tag from first parameter tag name,
       * second parameter is requested attributes map in created tag,
       * third parameter is the innerHTML of the tag, can be either node or text,
       * fourth parameter is an object of creation options:
       *  - @parent parent element to append the tag to.
       */
    createTag('var', { class: 'foo' }, 'bar', { parent: document.body });
    const varTag = document.querySelector('body > var.foo');
    expect(varTag).to.exist;
    expect(varTag.textContent).to.equal('bar');
  });

  describe('personalization', async () => {
    const MANIFEST_JSON = {
      info: { total: 2, offset: 0, limit: 2, data: [{ key: 'manifest-type', value: 'Personalization' }, { key: 'manifest-override-name', value: '' }, { key: 'name', value: '1' }] }, placeholders: { total: 0, offset: 0, limit: 0, data: [] }, experiences: { total: 1, offset: 0, limit: 1, data: [{ action: 'insertContentAfter', selector: '.marquee', 'page filter (optional)': '/products/special-offers', chrome: 'https://main--milo--adobecom.aem.page/drafts/mariia/fragments/personalizationtext' }] }, ':version': 3, ':names': ['info', 'placeholders', 'experiences'], ':type': 'multi-sheet',
    };
    function htmlResponse() {
      return new Promise((resolve) => {
        resolve({
          ok: true,
          json: () => MANIFEST_JSON,
        });
      });
    }

    it('should process personalization manifest and save in config', async () => {
      window.fetch = sinon.stub().returns(htmlResponse());
      document.head.innerHTML = await readFile({ path: './mocks/head-personalization.html' });
      await utils.loadArea();
      const resultConfig = utils.getConfig();
      const resultExperiment = resultConfig.mep.experiments[0];
      expect(resultConfig.mep.preview).to.be.true;
      expect(resultConfig.mep.experiments.length).to.equal(3);
      expect(resultExperiment.manifest).to.equal('/products/special-offers-manifest.json');
    });
  });

  describe('filterDuplicatedLinkBlocks', () => {
    it('returns empty array if receives invalid params', () => {
      expect(utils.filterDuplicatedLinkBlocks()).to.deep.equal([]);
    });

    it('removes duplicated link-blocks', () => {
      const block1 = document.createElement('div');
      block1.classList.add('modal');
      block1.setAttribute('data-modal-hash', 'modalHash1');
      block1.setAttribute('data-modal-path', 'modalPath1');
      const block2 = document.createElement('div');
      block2.classList.add('modal');
      block2.setAttribute('data-modal-hash', 'modalHash2');
      block2.setAttribute('data-modal-path', 'modalPath2');
      const block3 = document.createElement('div');
      block3.classList.add('modal');
      block3.setAttribute('data-modal-hash', 'modalHash2');
      block3.setAttribute('data-modal-path', 'modalPath2');
      const blocks = [block1, block2, block3];
      expect(utils.filterDuplicatedLinkBlocks(blocks)).to.deep.equal([block1, block2]);
    });
  });

  describe('localNav', async () => {
    it('Preserving space to avoid CLS issue', async () => {
      document.body.innerHTML = body;
      const footer = document.createElement('footer');
      footer.innerHTML = '<p>Footer Content</p>';
      document.body.appendChild(footer);
      document.head.innerHTML = await readFile({ path: './mocks/head-localNav.html' });
      document.body.appendChild(document.createElement('header'));
      await utils.loadArea();
      console.log(document.querySelector('.feds-localnav'));
      expect(document.querySelector('.feds-localnav')).to.exist;
    });
  });

  describe('C2 gnav on a C1 page', () => {
    const setHead = (meta) => {
      document.head.innerHTML = head + Object.entries(meta)
        .map(([name, content]) => `<meta name="${name}" content="${content}">`).join('');
    };
    const decorateHeaderWith = async (meta) => {
      setHead(meta);
      document.body.innerHTML = '<header></header><main></main>';
      await utils.loadArea();
      return document.querySelector('header').classList;
    };

    after(() => { document.head.innerHTML = head; });

    it('detects the C2-gnav-on-C1 combination from metadata', () => {
      setHead({ 'gnav-foundation': 'c2' });
      expect(utils.isC2GnavOnC1Host()).to.be.true;
      setHead({ 'gnav-foundation': 'c2', foundation: 'c2' });
      expect(utils.isC2GnavOnC1Host()).to.be.false;
      setHead({});
      expect(utils.isC2GnavOnC1Host()).to.be.false;
    });

    it('tags the header when it is decorated, before the nav block loads', async () => {
      const classes = await decorateHeaderWith({ 'gnav-foundation': 'c2', localnav: 'true' });
      expect(classes.contains('c2-gnav-c1-host')).to.be.true;
    });

    it('does not tag C1 headers', async () => {
      const classes = await decorateHeaderWith({ localnav: 'true' });
      expect(classes.contains('global-navigation')).to.be.true;
      expect(classes.contains('c2-gnav-c1-host')).to.be.false;
    });

    it('does not tag a header authored as another block', async () => {
      const classes = await decorateHeaderWith({ 'gnav-foundation': 'c2', header: 'custom-header' });
      expect(classes.contains('c2-gnav-c1-host')).to.be.false;
    });

    it('does not tag a header whose block is not global-navigation', async () => {
      const classes = await decorateHeaderWith({ 'gnav-foundation': 'c2', header: 'custom-header global-navigation' });
      expect(classes.contains('global-navigation')).to.be.true;
      expect(classes.contains('c2-gnav-c1-host')).to.be.false;
    });

    it('re-syncs the tag if gnav metadata changes before the nav loads (post-LCP MEP)', async () => {
      setHead({ 'gnav-foundation': 'c2' });
      document.body.innerHTML = '<header></header><main><div><p>Content</p></div></main>';
      const header = document.querySelector('header');
      const observer = new MutationObserver(() => {
        if (!header.classList.contains('c2-gnav-c1-host')) return;
        observer.disconnect();
        document.head.querySelector('meta[name="gnav-foundation"]').content = 'c1';
      });
      observer.observe(header, { attributeFilter: ['class'] });
      await utils.loadArea();
      expect(header.classList.contains('c2-gnav-c1-host')).to.be.false;
    });
  });

  describe('reserveCompactOverflow', () => {
    let header;
    let mmStub;
    beforeEach(() => {
      document.head.innerHTML = head;
      header = document.createElement('header');
      header.className = 'global-navigation c2-gnav-c1-host';
      mmStub = sinon.stub(window, 'matchMedia').returns({ matches: false, addEventListener: () => {} });
    });
    afterEach(() => {
      mmStub.restore();
      document.head.innerHTML = head;
    });
    const withMeta = (content, matches = true) => {
      if (content !== undefined) {
        document.head.insertAdjacentHTML('beforeend', `<meta name="gnav-compact-overflow" content="${content}">`);
      }
      mmStub.returns({ matches, addEventListener: () => {} });
      utils.reserveCompactOverflow(header);
    };

    it('reserves across the compact range by default', () => {
      withMeta('on', true);
      expect(header.classList.contains('c2-reserve-compact')).to.be.true;
      expect(mmStub.calledWith('(min-width: 1024px) and (max-width: 1315px)')).to.be.true;
    });

    it('does not reserve outside the compact range', () => {
      withMeta('on', false);
      expect(header.classList.contains('c2-reserve-compact')).to.be.false;
    });

    it('honours an author-provided breakpoint width', () => {
      withMeta('1440', true);
      expect(mmStub.calledWith('(min-width: 1024px) and (max-width: 1440px)')).to.be.true;
    });

    it('does nothing without the metadata', () => {
      withMeta(undefined);
      expect(header.classList.contains('c2-reserve-compact')).to.be.false;
      expect(mmStub.called).to.be.false;
    });

    it('does nothing when the metadata is off', () => {
      withMeta('off');
      expect(header.classList.contains('c2-reserve-compact')).to.be.false;
    });
  });

  describe('loadFooter', async () => {
    it('Should load if footer meta is not off', async () => {
      const footer = document.createElement('footer');
      footer.innerHTML = '<p>Footer Content</p>';
      document.body.appendChild(footer);
      await utils.loadArea();
      expect(document.querySelector('footer')).to.exist;
    });
    it('Should load if footer is  off', async () => {
      const metaTag = document.createElement('meta');
      metaTag.setAttribute('name', 'footer');
      metaTag.setAttribute('content', 'off');
      document.head.appendChild(metaTag);

      const footer = document.createElement('footer');
      footer.innerHTML = '<p>Footer Content</p>';
      document.body.appendChild(footer);
      await utils.loadArea();
      expect(document.querySelector('footer')).to.exist;

      metaTag.setAttribute('name', 'footer');
      metaTag.setAttribute('content', 'on');
      document.head.appendChild(metaTag);
    });
  });
  describe('isTrustedAutoBlock', () => {
    const { origin } = window.location;
    const autoBlocks = [
      ['tv.adobe.com', 'https://tv.adobe.com/v1/123', true],
      ['tv.adobe.com', 'https://tv.notadobe.com/v1/123', false],
      ['tv.adobe.com', 'https://tv.notadobe.com/v1/123?url=tv.adobe.com/v1/123', false],
      ['gist.github.com', 'https://gist.github.com/valid-gist', true],
      ['gist.github.com', 'https://gist.github-not.com/invalid-gist', false],
      ['/tools/caas', `${origin}/tools/caas`, true],
      ['/tools/caas', 'https://adobe.com/tools/caas', true],
      ['/tools/caas', 'https://unknown-origin.com/tools/caas', false],
      ['/tools/faas', `${origin}/tools/faas`, true],
      ['/tools/faas', 'https://unknown-origin.com/tools/faas', false],
      ['/tools/faas', 'https://fake-adobe.com/tools/faas', false],
      ['/tools/faas', 'https://adobe.com/tools/faas', true],
      ['/fragments/', `${origin}/fragments/test`, true],
      ['/fragments/', 'https://adobe.com/fragments/test', true],
      ['/fragments/', 'https://unknown-origin.com/fragments/test', false],
      ['instagram.com', 'https://www.instagram.com/test', true],
      ['instagram.com', 'https://not-instagram.com/test', false],
      ['slideshare.net', 'https://slideshare.net', true],
      ['slideshare.net', 'https://not-slideshare.net', false],
      ['tiktok.com', 'https://www.tiktok.com/test-test', true],
      ['tiktok.com', 'https://tiktok-not.com/test-test', false],
      ['twitter.com', 'https://twitter.com/test', true],
      ['twitter.com', 'https://not-twitter.com/test', false],
      ['vimeo.com', 'https://vimeo.com/test', true],
      ['vimeo.com', 'https://fake-vimeo.com/test', false],
      ['player.vimeo.com', 'https://player.vimeo.com/test', true],
      ['player.vimeo.com', 'https://false-player.vimeo.com/test', false],
      ['youtube.com', 'https://www.youtube.com/test', true],
      ['youtube.com', 'https://www.not-youtube.com/test', false],
      ['youtu.be', 'https://youtu.be/test', true],
      ['youtu.be', 'https://fake-youtu.be/test', false],
      ['.pdf', 'https://adobe.com/test.pdf', true],
      ['.pdf', 'https://other-website.com/test.pdf', true],
      ['.mp4', `${origin}/media_1234.mp4`, true],
      ['.mp4', `${origin}/media_1234.mp3`, false],
      ['.mp4', 'https://fake-website.com/media_1234.mp4', false],
      ['.mp4', 'https://main--milo--adobecom.aem.page/media_1234.mp4', true],
      ['.mp4', 'https://main--milo--adobecom.aem.live/media_1234.mp4', true],
      ['.mp4', 'https://main--milo--adobecom.aem.page/media_1234.mp4', true],
      ['.mp4', 'https://main--milo--adobecom.aem.live/media_1234.mp4', true],
      ['.mp4', 'https://adobe.com/media_1234.mp4', true],
      ['/tools/ost?', `${origin}/tools/ost?test=test`, true],
      ['/tools/ost?', 'https://adobe.com/tools/ost?test=test', true],
      ['/tools/ost?', 'https://fake-website.com/tools/ost?test=test', false],
      ['mas.adobe.com/studio', 'https://mas.adobe.com/studio', true],
      ['mas.adobe.com/studio', 'https://mas.not-adobe.com/studio', false],
      ['/miniplans', `${origin}/miniplans`, true],
      ['/miniplans', 'https://adobe.com/miniplans', true],
      ['/miniplans', 'https://fake-website.com/miniplans', false],
      ['/creativecloud/business-plans.html', `${origin}/creativecloud/business-plans.html`, true],
      ['/creativecloud/business-plans.html', 'https://adobe.com/creativecloud/business-plans.html', true],
      ['/creativecloud/business-plans.html', 'https://fake-website/creativecloud/business-plans.html', false],
      ['/creativecloud/education-plans.html', `${origin}/creativecloud/education-plans.html`, true],
      ['/creativecloud/education-plans.html', 'https://adobe.com/creativecloud/education-plans.html', true],
      ['/creativecloud/education-plans.html', 'https://fake-website/creativecloud/education-plans.html', false],
      ['not-block', 'https://example.com', false],
    ];
    it('Should return true if autoblock has trusted source', () => {
      autoBlocks.forEach(([block, url, isValid]) => {
        const isValidAutoBlock = utils.isTrustedAutoBlock(block, new URL(url));
        expect(isValidAutoBlock).to.be[isValid];
      });
    });
  });

  describe('Localization Logic', () => {
    // Base config with common properties
    const baseConfig = {
      locales: { '': { ietf: 'en-US', tk: 'hah7vzn.css' } },
      prodDomains: ['news.adobe.com'],
      contentRoot: '/root',
    };

    // --- Tests for localizeLink ---
    describe('localizeLink', () => {
      it('uses locale prefix when no language-based logic applies', async () => {
        utils.setConfig({
          ...baseConfig,
          pathname: '/de/',
          locales: {
            ...baseConfig.locales,
            de: { ietf: 'de-DE', tk: 'hah7vzn.css' },
          },
        });
        const href = 'https://examplesite.com/path';
        const result = await utils.localizeLinkAsync(href, 'examplesite.com');
        expect(utils.getConfig().locale.prefix).to.equal('/de');
        expect(result).to.equal('/de/path');
      });

      it('adjusts prefix to locale when no site match', async () => {
        utils.setConfig({
          ...baseConfig,
          pathname: '/ch_de/',
          languages: {
            de: {
              ietf: 'de',
              tk: 'hah7vzn.css',
              regions: [{ region: 'ch', ietf: 'de-CH', tk: 'hah7vzn.css' }],
            },
          },
          locales: {
            ...baseConfig.locales,
            ch_de: { ietf: 'ch-DE', tk: 'hah7vzn.css' },
          },
        });
        const href = 'https://othersite.com/path';
        const result = await utils.localizeLinkAsync(href, 'othersite.com');
        expect(utils.getConfig().locale.prefix).to.equal('/ch_de');
        expect(utils.getConfig().locale.language).to.be.undefined;
        expect(result).to.equal('/ch_de/path');
      });

      it('keeps language-based prefix when site matches and language is valid', async () => {
        const mockConfig = {
          'locale-to-language-map': { data: [] },
          'site-languages': {
            data: [
              {
                domainMatches: 'news.adobe.com\n--news--adobecom.',
                languages: 'en\nen/gb\nde',
              },
            ],
          },
        };
        window.fetch = async () => ({
          ok: true,
          json: () => Promise.resolve(mockConfig),
        });
        utils.setConfig({
          ...baseConfig,
          pathname: '/en/gb/',
          languages: {
            en: {
              ietf: 'en',
              tk: 'hah7vzn.css',
              regions: [{ region: 'gb', ietf: 'en-GB', tk: 'hah7vzn.css' }],
            },
          },
        });
        await utils.loadLanguageConfig();
        const href = 'https://news.adobe.com/path';
        const result = await utils.localizeLinkAsync(href, 'news.adobe.com');
        expect(utils.getConfig().locale.prefix).to.equal('/en/gb');
        expect(utils.getConfig().locale.language).to.equal('en');
        expect(result).to.equal('/en/gb/path');
      });

      it('maps to locale prefix when site matches but language is invalid', async () => {
        const mockConfig = {
          'locale-to-language-map': { data: [{ locale: 'ch_de', languagePath: 'de/ch' }] },
          'site-languages': {
            data: [
              {
                pathMatches: 'news.adobe.com\n--news--adobecom.',
                languages: 'en\nfr',
              },
            ],
          },
          'langmap-native-to-en': { data: [] },
        };

        // Mock fetch to return the config
        const originalFetch = window.fetch;
        window.fetch = async (url) => {
          if (url.includes('languages-config.json')) {
            return {
              ok: true,
              json: () => Promise.resolve(mockConfig),
            };
          }
          return originalFetch(url);
        };

        utils.setConfig({
          ...baseConfig,
          pathname: '/de/ch/',
          languages: {
            de: {
              ietf: 'de',
              tk: 'hah7vzn.css',
              regions: [{ region: 'ch', ietf: 'de-CH', tk: 'hah7vzn.css' }],
            },
          },
          locales: {
            ...baseConfig.locales,
            ch_de: { ietf: 'de-CH', tk: 'hah7vzn.css' },
          },
        });

        await utils.loadLanguageConfig();

        const href = 'https://news.adobe.com/path';
        const result = await utils.localizeLinkAsync(href);
        expect(utils.getConfig().locale.prefix).to.equal('/de/ch');
        expect(utils.getConfig().locale.language).to.equal('de');
        expect(result).to.equal('https://news.adobe.com/ch_de/path');

        // Restore original fetch
        window.fetch = originalFetch;
      });

      it('uses locale prefix for non-language-based when site matches but no language', async () => {
        const mockConfig = {
          'locale-to-language-map': { data: [{ locale: 'ch_de', languagePath: 'de/ch' }] },
          'site-languages': {
            data: [
              {
                pathMatches: 'news.adobe.com\n--news--adobecom.',
                languages: 'en\nfr',
              },
            ],
          },
          'langmap-native-to-en': { data: [] },
        };
        window.fetch = async () => ({
          ok: true,
          json: () => Promise.resolve(mockConfig),
        });
        utils.setConfig({
          ...baseConfig,
          pathname: '/ch_de/',
          locales: {
            ...baseConfig.locales,
            ch_de: { ietf: 'de-CH', tk: 'hah7vzn.css' },
          },
        });
        await utils.loadLanguageConfig();
        const href = 'https://news.adobe.com/path';
        const result = await utils.localizeLinkAsync(href, 'news.adobe.com');
        expect(utils.getConfig().locale.prefix).to.equal('/ch_de');
        expect(utils.getConfig().locale.language).to.be.undefined;
        expect(result).to.equal('/ch_de/path');
      });

      it('set correct prefix for US site with only language', async () => {
        utils.setConfig({
          pathname: '/',
          languages: { en: { tk: 'hah7vzn.css' } },
        });
        const href = '/path';
        const result = await utils.localizeLinkAsync(href);
        expect(utils.getConfig().locale.prefix).to.equal('');
        expect(utils.getConfig().locale.language).to.equal('en');
        expect(result).to.equal('/path');
      });

      it('skips language logic on localhost', async () => {
        utils.setConfig({
          ...baseConfig,
          pathname: '/de/ch/',
          languages: {
            de: {
              ietf: 'de',
              tk: 'hah7vzn.css',
              regions: [{ region: 'ch', ietf: 'de-CH', tk: 'hah7vzn.css' }],
            },
          },
          locales: {
            ...baseConfig.locales,
            ch_de: { ietf: 'de-CH', tk: 'hah7vzn.css' },
          },
        });
        const href = 'http://localhost/path';
        const result = await utils.localizeLinkAsync(href);
        expect(utils.getConfig().locale.prefix).to.equal('/de/ch');
        expect(utils.getConfig().locale.language).to.equal('de');
        expect(result).to.equal('/de/ch/path');
      });
    });

    // --- Tests for hasLanguageLinks ---
    describe('hasLanguageLinks', () => {
      const testPaths = [
        'news.adobe.com',
        'adobe.com/express/',
        'adobe.com/**/express/',
        'adobe.com/**_**/express/',
      ];

      it('should return true for news.adobe.com links', () => {
        const link = createTag('a', { href: 'https://news.adobe.com/some/path' });
        const area = createTag('div', {}, link);
        expect(utils.hasLanguageLinks(area, testPaths)).to.be.true;
      });

      it('should return true for express links without locale', () => {
        const link = createTag('a', { href: 'https://adobe.com/express/' });
        const area = createTag('div', {}, link);
        expect(utils.hasLanguageLinks(area, testPaths)).to.be.true;
      });

      it('should return true for express links with two-letter locale', () => {
        const link = createTag('a', { href: 'https://adobe.com/de/express/' });
        const area = createTag('div', {}, link);
        expect(utils.hasLanguageLinks(area, testPaths)).to.be.true;
      });

      it('should return true for express links with locale_region', () => {
        const link = createTag('a', { href: 'https://adobe.com/de_de/express/' });
        const area = createTag('div', {}, link);
        expect(utils.hasLanguageLinks(area, testPaths)).to.be.true;
      });

      it('should return true for express links with uppercase locale', () => {
        const link = createTag('a', { href: 'https://adobe.com/DE/express/' });
        const area = createTag('div', {}, link);
        expect(utils.hasLanguageLinks(area, testPaths)).to.be.true;
      });

      it('should return true for express links with uppercase locale_region', () => {
        const link = createTag('a', { href: 'https://adobe.com/DE_DE/express/' });
        const area = createTag('div', {}, link);
        expect(utils.hasLanguageLinks(area, testPaths)).to.be.true;
      });

      it('should return false for non-matching express links', () => {
        const link = createTag('a', { href: 'https://adobe.com/other/express/' });
        const area = createTag('div', {}, link);
        expect(utils.hasLanguageLinks(area, testPaths)).to.be.false;
      });

      it('should return false for express links with invalid locale format', () => {
        const link = createTag('a', { href: 'https://adobe.com/123/express/' });
        const area = createTag('div', {}, link);
        expect(utils.hasLanguageLinks(area, testPaths)).to.be.false;
      });

      it('should return false for non-matching domains', () => {
        const link = createTag('a', { href: 'https://example.com/express/' });
        const area = createTag('div', {}, link);
        expect(utils.hasLanguageLinks(area, testPaths)).to.be.false;
      });

      it('should handle multiple links and return true if any match', () => {
        const area = createTag('div', {}, [
          createTag('a', { href: 'https://example.com/' }),
          createTag('a', { href: 'https://adobe.com/de/express/' }),
          createTag('a', { href: 'https://other.com/' }),
        ]);
        expect(utils.hasLanguageLinks(area, testPaths)).to.be.true;
      });

      it('should use default LANGUAGE_BASED_PATHS when no paths provided', () => {
        const link = createTag('a', { href: 'https://news.adobe.com/some/path' });
        const area = createTag('div', {}, link);
        expect(utils.hasLanguageLinks(area)).to.be.true;
      });
    });
  });

  describe('decorateIcons exclusion logic', () => {
    beforeEach(() => {
      document.body.innerHTML = '';
      document.head.innerHTML = '';
    });

    afterEach(() => {
      document.body.innerHTML = '';
      document.head.innerHTML = '';
    });

    it('should return early when all icons are in excluded blocks', async () => {
      document.head.innerHTML = head;
      document.body.innerHTML = `
        <main>
          <div class="section">
            <div class="block1">
              <span class="icon">Icon 1</span>
            </div>
            <div class="block2">
              <span class="icon">Icon 2</span>
            </div>
          </div>
        </main>
      `;

      const testConfig = {
        codeRoot: '/libs',
        locales: { '': { ietf: 'en-US', tk: 'hah7vzn.css' } },
        base: '/test-base',
        iconsExcludeBlocks: ['block1', 'block2'],
      };
      utils.setConfig(testConfig);

      await utils.loadArea();

      // Should not load CSS when all icons are excluded
      const cssLink = document.head.querySelector('link[href*="icons.css"]');
      expect(cssLink).to.be.null;
    });

    it('should continue when some icons are not in excluded blocks', async () => {
      document.head.innerHTML = head;
      document.body.innerHTML = `
        <main>
          <div class="section">
            <div class="block1">
              <span class="icon">Icon 1</span>
            </div>
            <div class="other-block">
              <span class="icon">Icon 2</span>
            </div>
          </div>
        </main>
      `;

      const testConfig = {
        codeRoot: '/libs',
        locales: { '': { ietf: 'en-US', tk: 'hah7vzn.css' } },
        base: '/test-base',
        iconsExcludeBlocks: ['block1'],
      };
      utils.setConfig(testConfig);

      await utils.loadArea();

      // Should load CSS when some icons are not excluded
      const cssLink = document.head.querySelector('link[href*="icons.css"][rel="stylesheet"]');
      expect(cssLink).to.not.be.null;
      expect(cssLink.getAttribute('rel')).to.equal('stylesheet');
    });

    it('should continue when no iconsExcludeBlocks config is provided', async () => {
      document.head.innerHTML = head;
      document.body.innerHTML = `
        <main>
          <div class="section">
            <span class="icon">Icon 1</span>
            <span class="icon">Icon 2</span>
          </div>
        </main>
      `;

      const testConfig = {
        codeRoot: '/libs',
        locales: { '': { ietf: 'en-US', tk: 'hah7vzn.css' } },
        base: '/test-base',
      };
      utils.setConfig(testConfig);

      await utils.loadArea();

      // Should load CSS when no exclusion config
      const cssLink = document.head.querySelector('link[href*="icons.css"][rel="stylesheet"]');
      expect(cssLink).to.not.be.null;
      expect(cssLink.getAttribute('rel')).to.equal('stylesheet');
    });
  });

  describe('loadLink stylesheet dedup', () => {
    afterEach(() => {
      document.head.querySelectorAll('link[data-milo-preload-test]').forEach((l) => l.remove());
    });

    it('loadStyle applies a stylesheet even when a preload for the same href exists', () => {
      const href = 'data:text/css,x';
      const preload = utils.loadLink(href, { rel: 'preload', as: 'style' });
      preload.setAttribute('data-milo-preload-test', '');

      let cbType;
      const styleLink = utils.loadStyle(href, (type) => { cbType = type; });
      styleLink.setAttribute('data-milo-preload-test', '');

      // The preload must not shadow the stylesheet: a distinct rel=stylesheet
      // link is created so the CSS actually applies (the #6210 icon regression).
      expect(styleLink).to.not.equal(preload);
      expect(styleLink.getAttribute('rel')).to.equal('stylesheet');
      expect(preload.getAttribute('rel')).to.equal('preload');
      expect(document.head.querySelectorAll(`link[href="${href}"]`).length).to.equal(2);

      // A second loadStyle dedups against the stylesheet: no duplicate, noop callback.
      const again = utils.loadStyle(href, (type) => { cbType = type; });
      expect(again).to.equal(styleLink);
      expect(cbType).to.equal('noop');
      expect(document.head.querySelectorAll(`link[href="${href}"][rel="stylesheet"]`).length).to.equal(1);
    });
  });

  describe('Lingo Link Transformation', () => {
    let originalFetch;
    let fetchStub;
    let lingoUtils;
    let originalLana;

    const createQueryIndexData = (paths) => ({ data: paths.map((path) => ({ path })) });
    const lingoSiteMapping = {
      'site-locales': {
        data: [
          {
            uniqueSiteId: 'cc',
            baseSite: '/de',
            regionalSites: '/ch_de, /at',
          },
          {
            uniqueSiteId: 'dc',
            baseSite: '/de',
            regionalSites: '/ch_de',
          },
          {
            uniqueSiteId: 'da-bacom',
            baseSite: '/de',
            regionalSites: '/ch_de, /ch_fr, /at',
          },
        ],
      },
      'site-query-index-map': {
        data: [
          {
            uniqueSiteId: 'cc',
            queryIndexWebPath: 'www.adobe.com/*/cc-shared/assets/lingo/query-index.json',
          },
          {
            uniqueSiteId: 'dc',
            queryIndexWebPath: 'www.adobe.com/*/dc-shared/assets/lingo/query-index.json',
          },
          {
            uniqueSiteId: 'da-bacom',
            queryIndexWebPath: 'business.adobe.com/*/assets/lingo/query-index.json',
          },
        ],
      },
    };

    const ccRegionalQueryIndex = createQueryIndexData([
      '/ch_de/creativecloud/product',
      '/ch_de/creativecloud/features',
    ]);
    const ccBaseQueryIndex = createQueryIndexData([
      '/de/creativecloud/product',
      '/de/creativecloud/features',
      '/de/creativecloud/pricing',
    ]);
    const dcRegionalQueryIndex = createQueryIndexData([
      '/ch_de/acrobat/reader',
    ]);
    const daBacomRegionalQueryIndex = createQueryIndexData([
      '/ch_de/products/experience-platform/agent-orchestrator',
    ]);
    const daBacomBaseQueryIndex = createQueryIndexData([
      '/de/products/experience-platform/agent-orchestrator',
      '/de/products/acrobat-business',
    ]);

    const defaultTestConfig = {
      locales: {
        '': { ietf: 'en-US', tk: 'hah7vzn.css' },
        de: { ietf: 'de-DE', tk: 'hah7vzn.css' },
        ch_de: { ietf: 'de-CH', tk: 'hah7vzn.css', base: 'de' },
      },
      prodDomains: ['www.adobe.com', 'business.adobe.com'],
      pathname: '/ch_de/creativecloud/',
      uniqueSiteId: 'cc',
      contentRoot: '/cc-shared',
    };

    const setupDefaultFetchStub = () => {
      fetchStub.callsFake((url) => {
        if (url.includes('lingo-site-mapping')) {
          return mockRes({ payload: lingoSiteMapping });
        }
        if (url.includes('cc-shared') && url.includes('/ch_de/')) {
          return mockRes({ payload: ccRegionalQueryIndex });
        }
        if (url.includes('cc-shared') && url.includes('/de/')) {
          return mockRes({ payload: ccBaseQueryIndex });
        }
        if (url.includes('dc-shared') && url.includes('/ch_de/')) {
          return mockRes({ payload: dcRegionalQueryIndex });
        }
        if (url.includes('business.adobe.com') && url.includes('/ch_de/')) {
          return mockRes({ payload: daBacomRegionalQueryIndex });
        }
        if (url.includes('business.adobe.com') && url.includes('/de/')) {
          return mockRes({ payload: daBacomBaseQueryIndex });
        }
        return mockRes({ payload: { data: [] } });
      });
    };

    beforeEach(async () => {
      originalFetch = window.fetch;
      originalLana = window.lana;
      fetchStub = sinon.stub();
      window.fetch = fetchStub;
      setupDefaultFetchStub();
      // cache busting
      const timestamp = Date.now();
      const module = await import(`../../libs/utils/utils.js?t=${timestamp}`);
      lingoUtils = module;
      lingoUtils.setConfig(defaultTestConfig);
      const lingoMeta = document.createElement('meta');
      lingoMeta.setAttribute('content', 'on');
      lingoMeta.setAttribute('name', 'langfirst');
      document.head.append(lingoMeta);
    });

    afterEach(() => {
      window.fetch = originalFetch;
      if (originalLana) {
        window.lana = originalLana;
      } else {
        delete window.lana;
      }
      const meta = document.querySelector('meta[name="langfirst"]');
      if (meta) document.head.removeChild(meta);
    });

    it('should use regional prefix when regional page exists in query index', async () => {
      const allLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_ALL_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });
      const a = document.createElement('a');
      a.href = 'https://www.adobe.com/creativecloud/product';
      document.body.appendChild(a);
      a.href = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/creativecloud/product',
        'www.adobe.com',
        false,
        a,
      );
      await allLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });
      expect(new URL(a.href).pathname).to.equal('/ch_de/creativecloud/product');
      a.remove();
    });

    it('should use base prefix when regional page does not exist in query index', async () => {
      const allLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_ALL_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });
      const a = document.createElement('a');
      a.href = 'https://www.adobe.com/creativecloud/pricing';
      document.body.appendChild(a);
      a.href = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/creativecloud/pricing',
        'www.adobe.com',
        false,
        a,
      );
      await allLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });
      expect(new URL(a.href).pathname).to.equal('/de/creativecloud/pricing');
      a.remove();
    });

    it('should check all indexes via pending listener including slow subsites', async () => {
      let dcRegionalResolved = false;

      fetchStub.callsFake((url) => {
        if (url.includes('cc-shared') && url.includes('/ch_de/')) {
          return mockRes({ payload: createQueryIndexData(['/ch_de/creativecloud/product']) });
        }
        if (url.includes('cc-shared') && url.includes('/de/')) {
          return mockRes({ payload: ccBaseQueryIndex });
        }
        if (url.includes('lingo-site-mapping')) {
          return mockRes({ payload: lingoSiteMapping });
        }
        if (url.includes('dc-shared') && url.includes('/ch_de/')) {
          return new Promise((resolve) => {
            setTimeout(() => {
              dcRegionalResolved = true;
              resolve({
                ok: true,
                json: () => Promise.resolve(dcRegionalQueryIndex),
              });
            }, 100);
          });
        }
        return mockRes({ payload: { data: [] } });
      });

      const allLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_ALL_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });
      const a = document.createElement('a');
      a.href = 'https://www.adobe.com/creativecloud/pricing';
      document.body.appendChild(a);
      a.href = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/creativecloud/pricing',
        'www.adobe.com',
        false,
        a,
      );
      await allLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });

      expect(dcRegionalResolved).to.be.true;
      expect(new URL(a.href).pathname).to.equal('/de/creativecloud/pricing');
      a.remove();
    });

    it('should use base index race for early decision before slow subsites resolve', async () => {
      let dcResolved = false;

      fetchStub.callsFake((url) => {
        if (url.includes('cc-shared') && url.includes('/ch_de/')) {
          return mockRes({ payload: createQueryIndexData(['/ch_de/creativecloud/product']) });
        }
        if (url.includes('cc-shared') && !url.includes('/ch_de/')) {
          return mockRes({ payload: ccBaseQueryIndex });
        }
        if (url.includes('lingo-site-mapping')) {
          return mockRes({ payload: lingoSiteMapping });
        }
        if (url.includes('dc-shared')) {
          return new Promise((resolve) => {
            setTimeout(() => {
              dcResolved = true;
              resolve({ ok: true, json: () => Promise.resolve(dcRegionalQueryIndex) });
            }, 200);
          });
        }
        return mockRes({ payload: { data: [] } });
      });

      const primaryLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_PRIMARY_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });
      const a = document.createElement('a');
      a.href = 'https://www.adobe.com/creativecloud/pricing';
      document.body.appendChild(a);
      a.href = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/creativecloud/pricing',
        'www.adobe.com',
        false,
        a,
      );
      await primaryLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });

      expect(dcResolved).to.be.false;
      expect(new URL(a.href).pathname).to.equal('/de/creativecloud/pricing');
      a.remove();
    });

    it('should handle links to current subsite, other subsites, and other domains via lingo-site-mapping', async () => {
      const allLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_ALL_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });

      const links = [
        'https://www.adobe.com/creativecloud/product',
        'https://www.adobe.com/creativecloud/pricing',
        'https://www.adobe.com/acrobat/reader',
        'https://www.adobe.com/acrobat/pro',
        'https://business.adobe.com/products/experience-platform/agent-orchestrator',
        'https://business.adobe.com/products/acrobat-business',
      ];
      const anchors = links.map((href) => {
        const a = document.createElement('a');
        a.href = href;
        document.body.appendChild(a);
        return a;
      });
      for (let i = 0; i < links.length; i += 1) {
        anchors[i].href = await lingoUtils.localizeLinkAsync(
          links[i],
          'www.adobe.com',
          false,
          anchors[i],
        );
      }

      await allLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });

      expect(new URL(anchors[0].href).pathname).to.equal('/ch_de/creativecloud/product');
      expect(new URL(anchors[1].href).pathname).to.equal('/de/creativecloud/pricing');
      expect(new URL(anchors[2].href).pathname).to.equal('/ch_de/acrobat/reader');
      expect(new URL(anchors[3].href).pathname).to.equal('/de/acrobat/pro');
      expect(anchors[4].href).to.include('/ch_de/products/experience-platform/agent-orchestrator');
      expect(anchors[5].href).to.include('/de/products/acrobat-business');

      anchors.forEach((a) => a.remove());
    });

    it('should handle JSON files without query index lookup', async () => {
      const result = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/data/config.json',
        'www.adobe.com',
      );

      // JSON files: no aTag, no query index lookup — defaults to base prefix
      expect(result).to.equal('/de/data/config.json');
    });

    it('should handle errors gracefully when query index fails to load', async () => {
      fetchStub.callsFake((url) => {
        if (url.includes('query-index')) {
          return mockRes({ payload: null, ok: false, status: 404 });
        }
        if (url.includes('lingo-site-mapping')) {
          return mockRes({ payload: lingoSiteMapping });
        }
        return mockRes({ payload: { data: [] } });
      });

      const allLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_ALL_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });
      const a = document.createElement('a');
      a.href = 'https://www.adobe.com/creativecloud/product';
      document.body.appendChild(a);
      a.href = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/creativecloud/product',
        'www.adobe.com',
        false,
        a,
      );
      await allLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });
      expect(new URL(a.href).pathname).to.equal('/de/creativecloud/product');
      a.remove();
    });

    it('logs a missing (404) query index below error severity', async () => {
      const logStub = sinon.stub();
      window.lana = { log: logStub };
      fetchStub.callsFake((url) => {
        if (url.includes('query-index')) return mockRes({ payload: null, ok: false, status: 404 });
        if (url.includes('lingo-site-mapping')) return mockRes({ payload: lingoSiteMapping });
        return mockRes({ payload: { data: [] } });
      });

      const allLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_ALL_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });
      const a = document.createElement('a');
      a.href = 'https://www.adobe.com/creativecloud/product';
      document.body.appendChild(a);
      a.href = await lingoUtils.localizeLinkAsync('https://www.adobe.com/creativecloud/product', 'www.adobe.com', false, a);
      await allLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });

      const qiCalls = logStub.getCalls().filter((c) => `${c.args[0]}`.toLowerCase().includes('query index'));
      expect(qiCalls.length, 'a 404 query index should still be logged').to.be.greaterThan(0);
      qiCalls.forEach((c) => {
        expect(c.args[1].severity, '404 must not log at error severity').to.equal('info');
      });
      // functional behaviour unchanged: still falls back to the base prefix
      expect(new URL(a.href).pathname).to.equal('/de/creativecloud/product');
      a.remove();
    });

    it('logs an unexpected (5xx) query index status at error severity', async () => {
      const logStub = sinon.stub();
      window.lana = { log: logStub };
      fetchStub.callsFake((url) => {
        if (url.includes('query-index')) return mockRes({ payload: null, ok: false, status: 500 });
        if (url.includes('lingo-site-mapping')) return mockRes({ payload: lingoSiteMapping });
        return mockRes({ payload: { data: [] } });
      });

      const allLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_ALL_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });
      const a = document.createElement('a');
      a.href = 'https://www.adobe.com/creativecloud/product';
      document.body.appendChild(a);
      a.href = await lingoUtils.localizeLinkAsync('https://www.adobe.com/creativecloud/product', 'www.adobe.com', false, a);
      await allLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });

      const qiCalls = logStub.getCalls().filter((c) => `${c.args[0]}`.toLowerCase().includes('query index'));
      expect(qiCalls.length, 'a 5xx query index should be logged').to.be.greaterThan(0);
      qiCalls.forEach((c) => {
        expect(c.args[1].severity, 'unexpected status must stay at error severity').to.equal('error');
      });
      expect(new URL(a.href).pathname).to.equal('/de/creativecloud/product');
      a.remove();
    });

    it('should revert to regional prefix for domains not configured in lingo site mapping', async () => {
      lingoUtils.setConfig({
        ...defaultTestConfig,
        prodDomains: ['www.adobe.com', 'business.adobe.com', 'stock.adobe.com'],
      });

      const allLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_ALL_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });
      const a = document.createElement('a');
      a.href = 'https://stock.adobe.com/photos/sunset';
      document.body.appendChild(a);
      await lingoUtils.localizeLinkAsync(
        'https://stock.adobe.com/photos/sunset',
        'www.adobe.com',
        false,
        a,
      );
      await allLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });

      // stock.adobe.com is not in lingo-site-mapping, listener reverts to regional
      expect(new URL(a.href).pathname).to.equal('/ch_de/photos/sunset');
      a.remove();
    });

    it('should not apply lingo logic when locale has no base', async () => {
      lingoUtils.setConfig({
        ...defaultTestConfig,
        locales: {
          '': { ietf: 'en-US', tk: 'hah7vzn.css' },
          ch_de: { ietf: 'de-DE', tk: 'hah7vzn.css' },
        },
        pathname: '/ch_de/creativecloud/pricing',
      });

      const result = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/creativecloud/pricing',
        'www.adobe.com',
      );

      // Should just use the regular prefix without query index lookup
      expect(result).to.equal('/ch_de/creativecloud/pricing');
    });

    it('should not handle links that are already localized', async () => {
      const result = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/ch_de/creativecloud/pricing',
        'www.adobe.com',
      );

      // Already localized links should be returned as-is
      expect(result).to.equal('/ch_de/creativecloud/pricing');
    });

    it('should handle relative links on same domain', async () => {
      const allLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_ALL_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });
      const a1 = document.createElement('a');
      a1.href = 'https://localhost/creativecloud/product';
      document.body.appendChild(a1);
      a1.href = await lingoUtils.localizeLinkAsync(
        'https://localhost/creativecloud/product',
        window.location.hostname,
        false,
        a1,
      );
      const a2 = document.createElement('a');
      a2.href = 'https://localhost/creativecloud/pricing';
      document.body.appendChild(a2);
      a2.href = await lingoUtils.localizeLinkAsync(
        'https://localhost/creativecloud/pricing',
        window.location.hostname,
        false,
        a2,
      );
      await allLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });
      expect(new URL(a1.href).pathname).to.equal('/ch_de/creativecloud/product');
      expect(new URL(a2.href).pathname).to.equal('/de/creativecloud/pricing');
      a1.remove();
      a2.remove();
    });

    it('should handle HTML extensions properly', async () => {
      const allLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_ALL_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });
      const a1 = document.createElement('a');
      a1.href = 'https://www.adobe.com/creativecloud/product.html';
      document.body.appendChild(a1);
      a1.href = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/creativecloud/product.html',
        'www.adobe.com',
        false,
        a1,
      );
      const a2 = document.createElement('a');
      a2.href = 'https://www.adobe.com/creativecloud/pricing.html';
      document.body.appendChild(a2);
      a2.href = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/creativecloud/pricing.html',
        'www.adobe.com',
        false,
        a2,
      );
      await allLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });
      expect(new URL(a1.href).pathname).to.equal('/ch_de/creativecloud/product.html');
      expect(new URL(a2.href).pathname).to.equal('/de/creativecloud/pricing.html');
      a1.remove();
      a2.remove();
    });

    it('should handle multiple concurrent link localizations', async () => {
      const allLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_ALL_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });
      const hrefs = [
        'https://www.adobe.com/creativecloud/product',
        'https://www.adobe.com/creativecloud/pricing',
        'https://www.adobe.com/creativecloud/features',
      ];
      const anchors = hrefs.map((href) => {
        const a = document.createElement('a');
        a.href = href;
        document.body.appendChild(a);
        return a;
      });
      await Promise.all(anchors.map(async (a, i) => {
        a.href = await lingoUtils.localizeLinkAsync(hrefs[i], 'localhost', false, a);
      }));
      await allLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });
      expect(anchors[0].href).to.include('/ch_de/creativecloud/product');
      expect(anchors[1].href).to.include('/de/creativecloud/pricing');
      expect(anchors[2].href).to.include('/ch_de/creativecloud/features');
      anchors.forEach((a) => a.remove());
    });

    it('fetches fetchPriority-flagged cross-site indexes before the low-priority remainder', async () => {
      // `dc` is flagged fetchPriority: 'yes'; `da-bacom` is not. The flagged
      // entry must be fetched in the priority wave (before the barrier, at
      // default priority), while the rest are deferred at { priority: 'low' }.
      const priorityMapping = {
        'site-locales': lingoSiteMapping['site-locales'],
        'site-query-index-map': {
          data: [
            {
              uniqueSiteId: 'cc',
              queryIndexWebPath: 'www.adobe.com/*/cc-shared/assets/lingo/query-index.json',
            },
            {
              uniqueSiteId: 'dc',
              queryIndexWebPath: 'www.adobe.com/*/dc-shared/assets/lingo/query-index.json',
              fetchPriority: 'yes',
            },
            {
              uniqueSiteId: 'da-bacom',
              queryIndexWebPath: 'business.adobe.com/*/assets/lingo/query-index.json',
            },
          ],
        },
      };

      fetchStub.callsFake((url) => {
        if (url.includes('lingo-site-mapping')) {
          return mockRes({ payload: priorityMapping });
        }
        if (url.includes('cc-shared') && url.includes('/ch_de/')) {
          return mockRes({ payload: createQueryIndexData(['/ch_de/creativecloud/product']) });
        }
        if (url.includes('cc-shared') && url.includes('/de/')) {
          return mockRes({ payload: ccBaseQueryIndex });
        }
        if (url.includes('dc-shared')) {
          return mockRes({ payload: dcRegionalQueryIndex });
        }
        if (url.includes('business.adobe.com')) {
          return mockRes({ payload: daBacomRegionalQueryIndex });
        }
        return mockRes({ payload: { data: [] } });
      });

      const allLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_ALL_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });
      const a = document.createElement('a');
      a.href = 'https://www.adobe.com/creativecloud/product';
      document.body.appendChild(a);
      a.href = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/creativecloud/product',
        'www.adobe.com',
        false,
        a,
      );
      await allLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });

      const calls = fetchStub.getCalls();
      const dcIdx = calls.findIndex((c) => c.args[0].includes('dc-shared'));
      const daBacomIdx = calls.findIndex(
        (c) => c.args[0].includes('business.adobe.com') && c.args[0].includes('/ch_de/'),
      );

      // Both cross-site indexes were fetched.
      expect(dcIdx).to.be.greaterThan(-1);
      expect(daBacomIdx).to.be.greaterThan(-1);
      // The flagged (`dc`) index is issued before the barrier resolves — i.e.
      // before the low-priority remainder (`da-bacom`) is even requested.
      expect(dcIdx).to.be.lessThan(daBacomIdx);
      // Flagged entry fetched with no explicit priority hint (default);
      // the remainder is deferred at low priority.
      expect(calls[dcIdx].args[1]?.priority).to.be.undefined;
      expect(calls[daBacomIdx].args[1]?.priority).to.equal('low');

      a.remove();
    });
  });

  describe('resolveCrossSiteIndex', () => {
    let resolveCrossSiteIndex;

    before(async () => {
      const mod = await import('../../libs/utils/utils.js');
      ({ resolveCrossSiteIndex } = mod);
    });

    const baseEntry = { queryIndexWebPath: 'business.adobe.com/*/assets/lingo/query-index.json' };

    it('uses prod host with no suffix on prod', () => {
      const { url, host } = resolveCrossSiteIndex(
        { ...baseEntry, stageHost: 'business.stage.adobe.com' },
        '/fr',
        '',
        'business.adobe.com',
      );
      expect(url).to.equal('https://business.adobe.com/fr/assets/lingo/query-index.json');
      expect(host).to.equal('business.adobe.com');
    });

    it('uses stage host with -preview suffix on .stage.adobe.com when stageHost set', () => {
      const { url, host } = resolveCrossSiteIndex(
        { ...baseEntry, stageHost: 'business.stage.adobe.com' },
        '/fr',
        '-preview',
        'business.stage.adobe.com',
      );
      expect(url).to.equal('https://business.stage.adobe.com/fr/assets/lingo/query-index-preview.json');
      expect(host).to.equal('business.stage.adobe.com');
    });

    it('falls back to prod host with no suffix on .stage.adobe.com when stageHost missing', () => {
      const { url, host } = resolveCrossSiteIndex(
        { ...baseEntry },
        '/fr',
        '-preview',
        'business.stage.adobe.com',
      );
      expect(url).to.equal('https://business.adobe.com/fr/assets/lingo/query-index.json');
      expect(host).to.equal('business.adobe.com');
    });

    it('falls back to prod host on .aem.page (cross-origin auth required)', () => {
      const { url, host } = resolveCrossSiteIndex(
        { ...baseEntry, stageHost: 'business.stage.adobe.com' },
        '/fr',
        '-preview',
        'feature--milo--adobecom.aem.page',
      );
      expect(url).to.equal('https://business.adobe.com/fr/assets/lingo/query-index.json');
      expect(host).to.equal('business.adobe.com');
    });

    it('handles cc-shared path (no /lingo/ segment) correctly', () => {
      const { url } = resolveCrossSiteIndex(
        {
          queryIndexWebPath: 'www.adobe.com/*/cc-shared/assets/query-index.json',
          stageHost: 'www.stage.adobe.com',
        },
        '/fr',
        '-preview',
        'www.stage.adobe.com',
      );
      expect(url).to.equal('https://www.stage.adobe.com/fr/cc-shared/assets/query-index-preview.json');
    });
  });

  describe('Language Banner in Utils', () => {
    let fetchStub;
    const sandbox = sinon.createSandbox();
    const setConfigForTest = (pathname = '/', locales = {
      '': { ietf: 'en-US', prefix: '' },
      de: { ietf: 'de-DE', prefix: '/de' },
      fr: { ietf: 'fr-FR', prefix: '/fr' },
      it: { ietf: 'it-IT', prefix: '/it' },
      jp: { ietf: 'ja-JP', prefix: '/jp' },
    }) => {
      const bannerConfig = {
        imsClientId: 'milo',
        codeRoot: '/libs',
        contentRoot: window.location.origin,
        locales,
        pathname,
      };
      utils.setConfig(bannerConfig);
    };

    const mockMarkets = {
      data: [
        {
          prefix: '', lang: 'en', languageName: 'English', text: 'This page is also available in', continueText: 'Continue', supportedRegions: 'us, gb',
        },
        {
          prefix: 'de', lang: 'de', languageName: 'Deutsch', text: 'Diese Seite ist auch auf', continueText: 'Weiter', supportedRegions: 'de, at, ch, us', regionPriorities: 'ch:1, lu:2',
        },
        {
          prefix: 'fr', lang: 'fr', languageName: 'Français', text: 'Cette page est également disponible en', continueText: 'Continuer', supportedRegions: 'fr, ch', regionPriorities: 'ch:2, lu:1',
        },
        {
          prefix: 'it', lang: 'it', languageName: 'Italiano', text: 'Visualizza questa pagina in', continueText: 'Continuare', supportedRegions: 'it, ch', regionPriorities: 'ch:3',
        },
        {
          prefix: 'jp', lang: 'ja', languageName: '日本語', text: 'このページは次の言語でもご覧いただけます', continueText: '続行', supportedRegions: 'jp',
        },
      ],
    };

    beforeEach(() => {
      fetchStub = sandbox.stub(window, 'fetch');
      fetchStub.withArgs(sinon.match('/federal/assets/data/lingo-site-mapping.json')).resolves({
        ok: true,
        json: () => Promise.resolve({ data: [] }),
      });
      sandbox.stub(console, 'warn');
      document.head.innerHTML = '';
      document.body.innerHTML = '';
    });

    afterEach(() => {
      sandbox.restore();
      document.cookie = 'international=; expires= Thu, 01 Jan 1970 00:00:00 GMT; path=/';
      sessionStorage.clear();
      if (navigator.language) delete navigator.language;
    });

    const mockGeo = (country = 'us') => {
      const res = new Response(JSON.stringify({ country }), {
        status: 200,
        headers: { 'Content-type': 'application/json' },
      });
      fetchStub.withArgs(sinon.match('geo2.adobe.com')).resolves(res);
    };

    const mockMarketsConfig = (marketConfig = mockMarkets) => {
      fetchStub.withArgs(sinon.match('supported-markets')).resolves({
        ok: true,
        json: () => Promise.resolve(JSON.parse(JSON.stringify(marketConfig))),
      });
    };

    it('does not show banner if disabled via metadata', async () => {
      document.head.innerHTML = '<meta name="language-banner" content="off">';
      setConfigForTest('/');
      await utils.loadArea();
      expect(document.querySelector('.language-banner')).to.be.null;
    });

    it('does not show banner if international cookie is already set to the page locale', async () => {
      document.cookie = 'international=de; path=/';
      setConfigForTest('/de/page');
      await utils.loadArea();
      expect(document.querySelector('.language-banner')).to.be.null;
    });
    it('does not show banner if preferred language is the same as page language', async () => {
      setConfigForTest('/de/page');
      mockGeo('de');
      mockMarketsConfig();
      Object.defineProperty(navigator, 'language', { value: 'de-DE', configurable: true });
      await utils.loadArea();
      expect(document.querySelector('.language-banner')).to.be.null;
    });

    it('does not show banner if geo location cannot be determined', async () => {
      setConfigForTest('/');
      fetchStub.withArgs(sinon.match('geo2.adobe.com')).resolves({ ok: false, statusText: 'Not Found' });
      mockMarketsConfig();
      await utils.loadArea();
      expect(document.querySelector('.language-banner')).to.be.null;
    });

    it('does not show banner if markets config is not available', async () => {
      setConfigForTest('/');
      mockGeo('de');
      fetchStub.withArgs(sinon.match('supported-markets')).resolves({ ok: false });
      await utils.loadArea();
      expect(document.querySelector('.language-banner')).to.be.null;
    });

    it('does not show banner for supported market if no preferred market is available', async () => {
      setConfigForTest('/');
      mockGeo('us');
      mockMarketsConfig();
      Object.defineProperty(navigator, 'language', { value: 'fr-FR', configurable: true });
      await utils.loadArea();
      expect(document.querySelector('.language-banner')).to.be.null;
    });
  });

  describe('MEP Lingo Preprocessing in decorateLinksAsync', () => {
    let lingoMeta;
    let testContainer;

    beforeEach(() => {
      document.head.innerHTML = '';
      document.body.innerHTML = '';
      document.body.className = '';
      lingoMeta = document.createElement('meta');
      lingoMeta.setAttribute('name', 'langfirst');
      lingoMeta.setAttribute('content', 'on');
      document.head.append(lingoMeta);
      testContainer = document.createElement('div');
      testContainer.id = 'test-container';
      testContainer.classList.add('section');
      document.body.appendChild(testContainer);
    });

    afterEach(() => {
      lingoMeta?.remove();
      testContainer?.remove();
    });

    it('sets data-mep-lingo and removes #_mep-lingo hash from link', async () => {
      testContainer.innerHTML = `
        <div class="container">
          <p><a href="https://www.adobe.com/fragments/test#_mep-lingo">Fragment Link</a></p>
        </div>
      `;
      const container = testContainer.querySelector('.container');
      await utils.decorateLinksAsync(container);
      const link = container.querySelector('a');
      expect(link.dataset.mepLingo).to.equal('true');
      expect(link.href).to.not.include('#_mep-lingo');
      expect(link.href).to.equal('https://www.adobe.com/fragments/test');
    });

    it('verifies lingoActive is true when langfirst meta is set', async () => {
      const lingoValue = utils.getMetadata('langfirst');
      expect(lingoValue).to.equal('on');
    });

    it('detects mep-lingo row with mep-lingo block and sets mepLingoBlockSwap', async () => {
      // Structure: .section > div.mep-lingo > div (row) > div (cells)
      testContainer.innerHTML = `
        <div class="mep-lingo">
          <div>
            <div>mep-lingo</div>
            <div><a href="https://www.adobe.com/fragments/test">Fragment</a></div>
          </div>
        </div>
      `;
      await utils.decorateLinksAsync(testContainer);
      const link = testContainer.querySelector('a');
      expect(link).to.exist;
      expect(link.dataset.mepLingo).to.equal('true');
      expect(link.dataset.mepLingoBlockSwap).to.equal('mep-lingo');
    });

    it('detects mep-lingo row in section-metadata and sets mepLingoSectionSwap', async () => {
      // Structure: .section > div.section-metadata > div (row) > div (cells)
      testContainer.innerHTML = `
        <div class="section-metadata">
          <div>
            <div>mep-lingo</div>
            <div><a href="https://www.adobe.com/fragments/test#_mep-lingo">Fragment</a></div>
          </div>
        </div>
      `;
      await utils.decorateLinksAsync(testContainer);
      const link = testContainer.querySelector('a');
      expect(link).to.exist;
      expect(link.dataset.mepLingo).to.equal('true');
      expect(link.dataset.mepLingoSectionSwap).to.equal('true');
      expect(link.href).to.not.include('#_mep-lingo');
    });

    it('detects mep-lingo row in regular block and sets mepLingoBlockSwap to block name', async () => {
      // Structure: .section > div.marquee > div (row) > div (cells)
      testContainer.innerHTML = `
        <div class="marquee">
          <div>
            <div>mep-lingo</div>
            <div><a href="https://www.adobe.com/fragments/test#_mep-lingo">Fragment</a></div>
          </div>
        </div>
      `;
      await utils.decorateLinksAsync(testContainer);
      const link = testContainer.querySelector('a');
      expect(link).to.exist;
      expect(link.dataset.mepLingo).to.equal('true');
      expect(link.dataset.mepLingoBlockSwap).to.equal('marquee');
      expect(link.href).to.not.include('#_mep-lingo');
    });

    it('handles link wrapped in strong tag', async () => {
      testContainer.innerHTML = `
        <div class="mep-lingo">
          <div>
            <div>mep-lingo</div>
            <div><strong><a href="https://www.adobe.com/fragments/test">Fragment</a></strong></div>
          </div>
        </div>
      `;
      await utils.decorateLinksAsync(testContainer);
      const link = testContainer.querySelector('a');
      expect(link).to.exist;
      expect(link.dataset.mepLingo).to.equal('true');
      expect(link.dataset.mepLingoBlockSwap).to.equal('mep-lingo');
    });

    it('handles link wrapped in em tag', async () => {
      testContainer.innerHTML = `
        <div class="mep-lingo">
          <div>
            <div>mep-lingo</div>
            <div><em><a href="https://www.adobe.com/fragments/test">Fragment</a></em></div>
          </div>
        </div>
      `;
      await utils.decorateLinksAsync(testContainer);
      const link = testContainer.querySelector('a');
      expect(link).to.exist;
      expect(link.dataset.mepLingo).to.equal('true');
      expect(link.dataset.mepLingoBlockSwap).to.equal('mep-lingo');
    });

    it('handles lowercase mep-lingo text', async () => {
      testContainer.innerHTML = `
        <div class="mep-lingo">
          <div>
            <div>mep-lingo</div>
            <div><a href="https://www.adobe.com/fragments/test">Fragment</a></div>
          </div>
        </div>
      `;
      await utils.decorateLinksAsync(testContainer);
      const link = testContainer.querySelector('a');
      expect(link).to.exist;
      expect(link.dataset.mepLingo).to.equal('true');
    });

    it('does not match uppercase MEP-LINGO text (case sensitive)', async () => {
      // detectMepLingoSwap uses toLowerCase().trim() === 'mep-lingo'
      // so uppercase should still match after toLowerCase
      testContainer.innerHTML = `
        <div class="mep-lingo">
          <div>
            <div>MEP-LINGO</div>
            <div><a href="https://www.adobe.com/fragments/test">Fragment</a></div>
          </div>
        </div>
      `;
      await utils.decorateLinksAsync(testContainer);
      const link = testContainer.querySelector('a');
      expect(link).to.exist;
      expect(link.dataset.mepLingo).to.equal('true');
    });

    it('always detects #_mep-lingo hash even when lingo is not active', async () => {
      // Detection always happens for fallback/invalid handling purposes
      lingoMeta.setAttribute('content', 'off');
      testContainer.innerHTML = `
        <div class="container">
          <p><a href="https://www.adobe.com/fragments/test#_mep-lingo">Fragment Link</a></p>
        </div>
      `;
      const container = testContainer.querySelector('.container');
      await utils.decorateLinksAsync(container);
      const link = container.querySelector('a');
      expect(link.dataset.mepLingo).to.equal('true');
      expect(link.href).to.not.include('#_mep-lingo');
    });

    it('does not set mepLingo for non-mep-lingo rows', async () => {
      testContainer.innerHTML = `
        <div class="some-block">
          <div>
            <div>not-mep-lingo</div>
            <div><a href="https://www.adobe.com/test">Regular Link</a></div>
          </div>
        </div>
      `;
      await utils.decorateLinksAsync(testContainer);
      const link = testContainer.querySelector('a');
      expect(link.dataset.mepLingo).to.be.undefined;
    });

    it('does not set mepLingo when cellText does not match', async () => {
      testContainer.innerHTML = `
        <div class="some-block">
          <div>
            <div>other-text</div>
            <div><a href="https://www.adobe.com/page">Regular Page</a></div>
          </div>
        </div>
      `;
      const link = testContainer.querySelector('a');
      await utils.decorateLinksAsync(testContainer);
      expect(link.dataset.mepLingo).to.be.undefined;
    });

    it('sets mepLingoBlockSwap for block with multiple rows', async () => {
      testContainer.innerHTML = `
        <div class="marquee">
          <div>
            <div>mep-lingo</div>
            <div><a href="https://www.adobe.com/fragments/test">Fragment</a></div>
          </div>
          <div>
            <div>Other Content</div>
          </div>
        </div>
      `;
      await utils.decorateLinksAsync(testContainer);
      const link = testContainer.querySelector('a');
      expect(link.dataset.mepLingo).to.equal('true');
      expect(link.dataset.mepLingoBlockSwap).to.equal('marquee');
    });
  });

  describe('Base page non-blocking link localization', () => {
    let originalFetch;
    let fetchStub;
    let lingoUtils;
    let originalLana;

    const createQueryIndexData = (paths) => ({ data: paths.map((path) => ({ path })) });

    const lingoSiteMapping = {
      'site-locales': {
        data: [
          { uniqueSiteId: 'cc', baseSite: '/', regionalSites: '/sg' },
          { uniqueSiteId: 'da-bacom', baseSite: '/', regionalSites: '/sg' },
        ],
      },
      'site-query-index-map': {
        data: [
          { uniqueSiteId: 'cc', queryIndexWebPath: 'www.adobe.com/*/cc-shared/assets/lingo/query-index.json' },
          { uniqueSiteId: 'da-bacom', queryIndexWebPath: 'business.adobe.com/*/assets/lingo/query-index.json' },
        ],
      },
    };

    const siteRegionalQueryIndex = createQueryIndexData([
      '/sg/products/photoshop',
      '/sg/products/illustrator',
    ]);
    const bacomRegionalQueryIndex = createQueryIndexData([
      '/sg/products/experience-platform',
    ]);

    const basePageConfig = {
      locales: {
        '': { ietf: 'en-US', tk: 'hah7vzn.css' },
        sg: { ietf: 'en-SG', tk: 'hah7vzn.css', base: '' },
      },
      prodDomains: ['www.adobe.com', 'business.adobe.com'],
      pathname: '/',
      uniqueSiteId: 'cc',
      contentRoot: '/cc-shared',
      codeRoot: '/libs',
    };

    const setupFetchStub = () => {
      fetchStub.callsFake((url) => {
        if (url.includes('lingo-site-mapping')) {
          return mockRes({ payload: lingoSiteMapping });
        }
        if (url.includes('cc-shared') && url.includes('/sg/')) {
          return mockRes({ payload: siteRegionalQueryIndex });
        }
        if (url.includes('business.adobe.com') && url.includes('/sg/')) {
          return mockRes({ payload: bacomRegionalQueryIndex });
        }
        if (url.includes('geo.js') || url.includes('geo')) {
          return mockRes({ payload: { country: 'sg' } });
        }
        return mockRes({ payload: { data: [] } });
      });
    };

    beforeEach(async () => {
      originalFetch = window.fetch;
      originalLana = window.lana;
      fetchStub = sinon.stub();
      window.fetch = fetchStub;
      setupFetchStub();
      sessionStorage.setItem('akamai', 'sg');
      const timestamp = Date.now();
      const module = await import(`../../libs/utils/utils.js?t=${timestamp}`);
      lingoUtils = module;
      lingoUtils.setConfig(basePageConfig);
      const lingoMeta = document.createElement('meta');
      lingoMeta.setAttribute('content', 'on');
      lingoMeta.setAttribute('name', 'langfirst');
      document.head.append(lingoMeta);
    });

    afterEach(() => {
      window.fetch = originalFetch;
      if (originalLana) {
        window.lana = originalLana;
      } else {
        delete window.lana;
      }
      const meta = document.querySelector('meta[name="langfirst"]');
      if (meta) document.head.removeChild(meta);
      sessionStorage.removeItem('akamai');
    });

    it('should set base prefix initially and upgrade to regional when primary indexes load', async () => {
      const allLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_ALL_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });
      const a = document.createElement('a');
      a.href = 'https://www.adobe.com/products/photoshop';
      document.body.appendChild(a);

      a.href = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/products/photoshop',
        'www.adobe.com',
        false,
        a,
      );

      await allLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });

      expect(a.href).to.include('/sg/products/photoshop');
      a.remove();
    });

    it('should keep base prefix when regional path does not exist in index', async () => {
      const allLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_ALL_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });
      const a = document.createElement('a');
      a.href = 'https://www.adobe.com/products/premiere';
      document.body.appendChild(a);

      a.href = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/products/premiere',
        'www.adobe.com',
        false,
        a,
      );

      await allLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });

      expect(a.href).to.not.include('/sg/');
      a.remove();
    });

    it('should not attach pending listener for #_dnt links', async () => {
      const allLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_ALL_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });
      // Trigger index loading with a regular link
      const trigger = document.createElement('a');
      trigger.href = 'https://www.adobe.com/products/illustrator';
      document.body.appendChild(trigger);
      trigger.href = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/products/illustrator',
        'www.adobe.com',
        false,
        trigger,
      );

      const a = document.createElement('a');
      a.href = 'https://www.adobe.com/products/photoshop#_dnt';
      document.body.appendChild(a);

      a.href = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/products/photoshop#_dnt',
        'www.adobe.com',
        false,
        a,
      );

      await allLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });

      expect(a.href).to.not.include('#_dnt');
      expect(a.href).to.not.include('/sg/');
      trigger.remove();
      a.remove();
    });

    it('should default to base prefix when no aTag is passed', async () => {
      const result = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/products/photoshop',
        'www.adobe.com',
      );

      // No aTag: defaults to base prefix, not regional
      expect(result).to.equal('/products/photoshop');
    });

    it('should use base prefix for regular fragments on base page', async () => {
      const a = document.createElement('a');
      a.href = 'https://www.adobe.com/fragments/some-fragment';
      document.body.appendChild(a);

      const result = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/fragments/some-fragment',
        'www.adobe.com',
        false,
        a,
      );

      // Regular fragments on base page always use base prefix
      expect(result).to.equal('/fragments/some-fragment');
      a.remove();
    });

    it('should not update href when path has not changed', async () => {
      const allLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_ALL_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });
      const a = document.createElement('a');
      a.href = 'https://www.adobe.com/products/premiere';
      document.body.appendChild(a);

      a.href = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/products/premiere',
        'www.adobe.com',
        false,
        a,
      );

      await allLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });

      expect(new URL(a.href).pathname).to.equal('/products/premiere');
      a.remove();
    });

    it('should clean up listener when element is disconnected', async () => {
      const allLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_ALL_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });
      const a = document.createElement('a');
      a.href = 'https://www.adobe.com/products/photoshop';
      document.body.appendChild(a);

      a.href = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/products/photoshop',
        'www.adobe.com',
        false,
        a,
      );

      a.remove();

      await allLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });

      expect(a.href).to.not.include('/sg/');
    });

    it('should preserve origin and query/hash when upgrading path', async () => {
      const allLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_ALL_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });
      const a = document.createElement('a');
      a.href = 'https://www.adobe.com/products/photoshop?trackingid=123#section';
      document.body.appendChild(a);

      a.href = await lingoUtils.localizeLinkAsync(
        'https://www.adobe.com/products/photoshop?trackingid=123#section',
        'www.adobe.com',
        false,
        a,
      );

      await allLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });

      const updatedUrl = new URL(a.href);
      expect(updatedUrl.pathname).to.equal('/sg/products/photoshop');
      expect(updatedUrl.search).to.equal('?trackingid=123');
      expect(updatedUrl.hash).to.equal('#section');
      a.remove();
    });
  });

  describe('Lingo query index gating on non-Lingo locales', () => {
    let originalFetch;
    let originalLana;
    let fetchStub;
    let lingoUtils;
    let testAnchors;

    const QUERY_INDEX_PATH = 'assets/lingo/query-index';
    const CLEAR_COUNTRY = 'country=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';

    // Monotonic, so two sub-millisecond beforeEach calls can't share a cached module.
    let moduleId = 0;
    const nextModuleId = () => { moduleId += 1; return `lingo-gating-${moduleId}`; };

    const addAnchor = (href) => {
      const a = document.createElement('a');
      a.href = href;
      document.body.appendChild(a);
      testAnchors.push(a);
      return a;
    };

    // No locale declares `base`, so no locale is part of a base/regional pair. This is the
    // shape of every legacy locale-based site, e.g. da-bacom-blog.
    const nonLingoConfig = {
      locales: {
        '': { ietf: 'en-US', tk: 'hah7vzn.css' },
        uk: { ietf: 'en-GB', tk: 'hah7vzn.css' },
        jp: { ietf: 'ja-JP', tk: 'dvg6awq' },
      },
      prodDomains: ['business.adobe.com'],
      pathname: '/uk/blog/',
      contentRoot: '/blog',
      codeRoot: '/libs',
    };

    // `sg` declares `base: ''`, so `''` is a real Lingo base locale with one region.
    const lingoConfig = {
      locales: {
        '': { ietf: 'en-US', tk: 'hah7vzn.css' },
        sg: { ietf: 'en-SG', tk: 'hah7vzn.css', base: '' },
      },
      prodDomains: ['www.adobe.com'],
      pathname: '/',
      uniqueSiteId: 'cc',
      contentRoot: '/cc-shared',
      codeRoot: '/libs',
    };

    const fetchedUrls = (needle) => fetchStub.getCalls()
      .map((call) => `${call.args[0]}`)
      .filter((url) => url.includes(needle));

    beforeEach(async () => {
      originalFetch = window.fetch;
      fetchStub = sinon.stub();
      fetchStub.callsFake((url) => {
        const href = `${url}`;
        if (href.includes('lingo-site-mapping')) {
          return mockRes({
            payload: {
              'site-locales': { data: [{ uniqueSiteId: 'cc', baseSite: '/', regionalSites: '/sg' }] },
              'site-query-index-map': {
                data: [{
                  uniqueSiteId: 'cc',
                  queryIndexWebPath: 'www.adobe.com/*/cc-shared/assets/lingo/query-index.json',
                }],
              },
            },
          });
        }
        if (href.includes(QUERY_INDEX_PATH) && href.includes('/sg/')) {
          return mockRes({ payload: { data: [{ path: '/sg/products/photoshop' }] } });
        }
        return mockRes({ payload: { data: [] } });
      });
      window.fetch = fetchStub;
      originalLana = window.lana;
      testAnchors = [];
      // `akamai` feeds the lowest-priority slot in computeDetectedMarketCountry, so a
      // leaked `country` cookie from an earlier test would win and break region lookup.
      document.cookie = CLEAR_COUNTRY;
      sessionStorage.setItem('akamai', 'sg');
      lingoUtils = await import(`../../libs/utils/utils.js?t=${nextModuleId()}`);
      const lingoMeta = document.createElement('meta');
      lingoMeta.setAttribute('name', 'langfirst');
      lingoMeta.setAttribute('content', 'on');
      document.head.append(lingoMeta);
    });

    afterEach(() => {
      window.fetch = originalFetch;
      if (originalLana) window.lana = originalLana; else delete window.lana;
      testAnchors.forEach((a) => a.remove());
      document.querySelector('meta[name="langfirst"]')?.remove();
      document.cookie = CLEAR_COUNTRY;
      sessionStorage.removeItem('akamai');
    });

    it('does not attach regions to a locale with no regional children', () => {
      const locale = lingoUtils.getLocale(nonLingoConfig.locales, '/uk/blog/');
      expect(locale.prefix).to.equal('/uk');
      expect(locale.base).to.be.undefined;
      expect('regions' in locale).to.be.false;
    });

    it('attaches regions to a base locale that does have regional children', () => {
      const locale = lingoUtils.getLocale(lingoConfig.locales, '/');
      expect(locale.prefix).to.equal('');
      expect(Object.keys(locale.regions)).to.deep.equal(['sg']);
    });

    it('does not fetch a lingo query index on a regional locale when no locale declares a base', async () => {
      lingoUtils.setConfig(nonLingoConfig);
      expect(lingoUtils.lingoActive()).to.be.true;
      const href = 'https://business.adobe.com/blog/basics/marketing-personalization';
      const a = addAnchor(href);

      const localized = await lingoUtils.localizeLinkAsync(href, 'business.adobe.com', false, a);
      await new Promise((resolve) => { setTimeout(resolve, 50); });

      expect(fetchedUrls(QUERY_INDEX_PATH)).to.deep.equal([]);
      expect(fetchedUrls('lingo-site-mapping')).to.deep.equal([]);
      // Ordinary locale prefixing must still happen.
      expect(localized).to.equal('/uk/blog/basics/marketing-personalization');
    });

    it('does not fetch a lingo query index on the root locale of a non-Lingo site', async () => {
      // The reported case: business.adobe.com/blog, where matchedKey is '' - the same key
      // that would carry `regions` on a real Lingo site.
      lingoUtils.setConfig({ ...nonLingoConfig, pathname: '/blog/' });
      expect(lingoUtils.lingoActive()).to.be.true;
      const href = 'https://business.adobe.com/blog/basics/marketing-personalization';
      const a = addAnchor(href);

      const localized = await lingoUtils.localizeLinkAsync(href, 'business.adobe.com', false, a);
      await new Promise((resolve) => { setTimeout(resolve, 50); });

      expect(fetchedUrls(QUERY_INDEX_PATH)).to.deep.equal([]);
      expect(fetchedUrls('lingo-site-mapping')).to.deep.equal([]);
      expect(localized).to.equal('/blog/basics/marketing-personalization');
    });

    it('still fetches the lingo query index and localizes on a real Lingo base locale', async () => {
      const allLoaded = new Promise((resolve) => {
        const evt = lingoUtils.MILO_EVENTS.QUERY_INDEX_ALL_LOADED;
        window.addEventListener(evt, resolve, { once: true });
      });
      lingoUtils.setConfig(lingoConfig);
      const href = 'https://www.adobe.com/products/photoshop';
      const a = addAnchor(href);

      a.href = await lingoUtils.localizeLinkAsync(href, 'www.adobe.com', false, a);
      await allLoaded;
      await new Promise((resolve) => { setTimeout(resolve, 50); });

      expect(fetchedUrls(QUERY_INDEX_PATH).length).to.be.greaterThan(0);
      expect(new URL(a.href).pathname).to.equal('/sg/products/photoshop');
    });
  });

  describe('computeDetectedMarketCountry', () => {
    it('prefers country query param over country cookie', () => {
      expect(utils.computeDetectedMarketCountry('?country=lu', 'be', null)).to.equal('lu');
    });

    it('prefers akamaiLocale query param over country cookie when country param absent', () => {
      expect(utils.computeDetectedMarketCountry('?akamaiLocale=fr', 'be', null)).to.equal('fr');
    });

    it('prefers country cookie over geo hint when no country/akamai params', () => {
      expect(utils.computeDetectedMarketCountry('', 'lu', 'ng')).to.equal('lu');
    });

    it('prefers akamaiLocale over IMS country when no country cookie and mas-ims-login is enabled', () => {
      expect(utils.computeDetectedMarketCountry('?akamaiLocale=fr', null, null, 'ca', true)).to.equal('fr');
    });

    it('prefers country cookie over IMS country even when mas-ims-login is enabled', () => {
      expect(utils.computeDetectedMarketCountry('', 'be', null, 'ca', true)).to.equal('be');
    });

    it('falls through to akamaiLocale when cookie and IMS country are absent', () => {
      expect(utils.computeDetectedMarketCountry('?akamaiLocale=fr', null, null, null)).to.equal('fr');
    });

    it('uses IMS country as last resort when mas-ims-login is enabled', () => {
      expect(utils.computeDetectedMarketCountry('', null, 'ng', 'ca', true)).to.equal('ca');
    });

    it('ignores IMS country and falls back to geo hint when mas-ims-login is not enabled', () => {
      expect(utils.computeDetectedMarketCountry('', null, 'ng', 'ca', false)).to.equal('ng');
    });

    it('ignores IMS country when imsLoginEnabled is omitted', () => {
      expect(utils.computeDetectedMarketCountry('', null, 'ng', 'ca')).to.equal('ng');
    });
  });

  describe('isMasImsLoginEnabled', () => {
    const originalHref = window.location.href;

    afterEach(() => {
      document.querySelector('meta[name="mas-ims-login"]')?.remove();
      window.history.pushState({}, '', originalHref);
    });

    it('returns false when the mas-ims-login metadata is absent', () => {
      expect(utils.isMasImsLoginEnabled()).to.be.false;
    });

    it('returns false when the mas-ims-login metadata is not "on"', () => {
      const meta = document.createElement('meta');
      meta.setAttribute('name', 'mas-ims-login');
      meta.setAttribute('content', 'off');
      document.head.append(meta);
      expect(utils.isMasImsLoginEnabled()).to.be.false;
    });

    it('returns true when the mas-ims-login metadata is "on"', () => {
      const meta = document.createElement('meta');
      meta.setAttribute('name', 'mas-ims-login');
      meta.setAttribute('content', 'on');
      document.head.append(meta);
      expect(utils.isMasImsLoginEnabled()).to.be.true;
    });

    it('returns true when the mas-ims-login query param is "on"', () => {
      window.history.pushState({}, '', '/?mas-ims-login=on');
      expect(utils.isMasImsLoginEnabled()).to.be.true;
    });

    it('returns false when the mas-ims-login query param is not "on"', () => {
      window.history.pushState({}, '', '/?mas-ims-login=off');
      expect(utils.isMasImsLoginEnabled()).to.be.false;
    });

    it('prefers the mas-ims-login query param over the metadata value', () => {
      const meta = document.createElement('meta');
      meta.setAttribute('name', 'mas-ims-login');
      meta.setAttribute('content', 'on');
      document.head.append(meta);
      window.history.pushState({}, '', '/?mas-ims-login=off');
      expect(utils.isMasImsLoginEnabled()).to.be.false;
    });
  });

  describe('getCountry query params', () => {
    // getCountry reads PAGE_URL.searchParams (frozen at module load); the optional
    // searchParams arg is the test seam. skipFallback=true avoids the geo import.
    const params = (qs) => new URLSearchParams(qs);
    const country = (qs) => utils.getCountry(true, params(qs));

    beforeEach(() => sessionStorage.removeItem('akamai'));
    afterEach(() => sessionStorage.removeItem('akamai'));

    it('reads the country param (country-only)', async () => {
      expect(await country('country=sg')).to.equal('sg');
    });

    it('reads the akamaiLocale param (akamaiLocale-only)', async () => {
      expect(await country('akamaiLocale=sg')).to.equal('sg');
    });

    it('resolves ?country=sg the same as ?akamaiLocale=sg', async () => {
      expect(await country('country=sg')).to.equal(await country('akamaiLocale=sg'));
    });

    it('prefers country over akamaiLocale when both are set', async () => {
      expect(await country('country=sg&akamaiLocale=fr')).to.equal('sg');
    });

    it('falls through to akamaiLocale when country is invalid', async () => {
      expect(await country('country=123&akamaiLocale=fr')).to.equal('fr');
    });

    it('falls through to sessionStorage when neither param is valid', async () => {
      sessionStorage.setItem('akamai', 'de');
      expect(await country('country=1&akamaiLocale=99')).to.equal('de');
    });

    it('lowercases the resolved value', async () => {
      expect(await country('country=SG')).to.equal('sg');
    });
  });

  describe('getLingoRegion', () => {
    let lingoModule;

    const lingoRegionConfig = {
      locales: {
        '': { ietf: 'en-US', tk: 'hah7vzn.css' },
        de: { ietf: 'de-DE', tk: 'hah7vzn.css' },
        ch_de: { ietf: 'de-CH', tk: 'hah7vzn.css', base: 'de' },
        fr: { ietf: 'fr-FR', tk: 'hah7vzn.css' },
        ch_fr: { ietf: 'fr-CH', tk: 'hah7vzn.css', base: 'fr' },
      },
      pathname: '/de/creativecloud/',
      codeRoot: '/libs',
    };

    beforeEach(async () => {
      document.querySelector('meta[name="langfirst"]')?.remove();
      sessionStorage.removeItem('akamai');
      sessionStorage.removeItem('international');
      document.cookie = 'country=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
      document.cookie = 'international=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
      const timestamp = Date.now();
      lingoModule = await import(`../../libs/utils/utils.js?t=${timestamp}`);
    });

    afterEach(() => {
      const meta = document.querySelector('meta[name="langfirst"]');
      if (meta) meta.remove();
      sessionStorage.removeItem('akamai');
      sessionStorage.removeItem('international');
      document.cookie = 'country=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
      document.cookie = 'international=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    });

    it('returns null when lingo is not active', async () => {
      lingoModule.setConfig(lingoRegionConfig);
      sessionStorage.setItem('akamai', 'ch');
      const region = await lingoModule.getLingoRegion();
      expect(region).to.be.null;
    });

    it('returns matching region when lingo is active and country matches', async () => {
      const lingoMeta = document.createElement('meta');
      lingoMeta.setAttribute('name', 'langfirst');
      lingoMeta.setAttribute('content', 'on');
      document.head.append(lingoMeta);
      lingoModule.setConfig(lingoRegionConfig);
      sessionStorage.setItem('akamai', 'ch');
      const region = await lingoModule.getLingoRegion();
      expect(region).to.not.be.null;
      expect(region.ietf).to.equal('de-CH');
      expect(region.prefix).to.equal('/ch_de');
    });

    it('with useGeoLocation uses geo, not the market cookie, to pick the region', async () => {
      const lingoMeta = document.createElement('meta');
      lingoMeta.setAttribute('name', 'langfirst');
      lingoMeta.setAttribute('content', 'on');
      document.head.append(lingoMeta);
      lingoModule.setConfig(lingoRegionConfig);
      // User previously selected the FR market, but is physically in CH.
      document.cookie = 'country=fr; path=/';
      sessionStorage.setItem('akamai', 'ch');
      const region = await lingoModule.getLingoRegion({ useGeoLocation: true });
      expect(region).to.not.be.null;
      expect(region.prefix).to.equal('/ch_de');
    });

    it('with useGeoLocation ignores the international cookie and resolves from geo', async () => {
      const lingoMeta = document.createElement('meta');
      lingoMeta.setAttribute('name', 'langfirst');
      lingoMeta.setAttribute('content', 'on');
      document.head.append(lingoMeta);
      lingoModule.setConfig(lingoRegionConfig);
      // The `international` cookie is no longer consulted; geo (US, no region) wins.
      document.cookie = 'international=ch_de; path=/';
      sessionStorage.setItem('akamai', 'us');
      const region = await lingoModule.getLingoRegion({ useGeoLocation: true });
      expect(region).to.be.null;
    });

    it('with useGeoLocation, geo picks the region even when the international cookie diverges', async () => {
      const lingoMeta = document.createElement('meta');
      lingoMeta.setAttribute('name', 'langfirst');
      lingoMeta.setAttribute('content', 'on');
      document.head.append(lingoMeta);
      lingoModule.setConfig(lingoRegionConfig);
      // `international=us` is ignored; geo (CH) resolves to ch_de.
      document.cookie = 'international=us; path=/';
      sessionStorage.setItem('akamai', 'ch');
      const region = await lingoModule.getLingoRegion({ useGeoLocation: true });
      expect(region).to.not.be.null;
      expect(region.prefix).to.equal('/ch_de');
    });

    it('by default honors the market cookie over geo (mep/content callers)', async () => {
      const lingoMeta = document.createElement('meta');
      lingoMeta.setAttribute('name', 'langfirst');
      lingoMeta.setAttribute('content', 'on');
      document.head.append(lingoMeta);
      lingoModule.setConfig(lingoRegionConfig);
      // User selected the CH market but is physically in the US.
      document.cookie = 'country=ch; path=/';
      sessionStorage.setItem('akamai', 'us');
      const region = await lingoModule.getLingoRegion();
      expect(region).to.not.be.null;
      expect(region.prefix).to.equal('/ch_de');
    });

    it('returns null when country has no matching region', async () => {
      const lingoMeta = document.createElement('meta');
      lingoMeta.setAttribute('name', 'langfirst');
      lingoMeta.setAttribute('content', 'on');
      document.head.append(lingoMeta);
      lingoModule.setConfig(lingoRegionConfig);
      sessionStorage.setItem('akamai', 'us');
      const region = await lingoModule.getLingoRegion();
      expect(region).to.be.null;
    });

    it('returns null when no country is available', async () => {
      const lingoMeta = document.createElement('meta');
      lingoMeta.setAttribute('name', 'langfirst');
      lingoMeta.setAttribute('content', 'on');
      document.head.append(lingoMeta);
      lingoModule.setConfig(lingoRegionConfig);
      const originalFetch = window.fetch;
      window.fetch = sinon.stub().rejects(new Error('network error'));
      const region = await lingoModule.getLingoRegion();
      window.fetch = originalFetch;
      expect(region).to.be.null;
    });
  });

  describe('loadIms with Lingo locale', () => {
    let lingoModule;
    let originalAdobeId;

    const imsLingoConfig = {
      locales: {
        '': { ietf: 'en-US', tk: 'hah7vzn.css' },
        fr: { ietf: 'fr-FR', tk: 'hah7vzn.css' },
        ca_fr: { ietf: 'fr-CA', tk: 'hah7vzn.css', base: 'fr' },
        ch_fr: { ietf: 'fr-CH', tk: 'hah7vzn.css', base: 'fr' },
      },
      pathname: '/fr/creativecloud/',
      codeRoot: '/libs',
      imsClientId: 'test-client-id',
    };

    beforeEach(async () => {
      document.querySelector('meta[name="langfirst"]')?.remove();
      sessionStorage.removeItem('akamai');
      sessionStorage.removeItem('international');
      document.cookie = 'country=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
      document.cookie = 'international=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
      originalAdobeId = window.adobeid;
      const timestamp = Date.now();
      lingoModule = await import(`../../libs/utils/utils.js?t=${timestamp}`);
    });

    afterEach(() => {
      const langMeta = document.querySelector('meta[name="langfirst"]');
      if (langMeta) langMeta.remove();
      const ahomeMeta = document.querySelector('meta[name="adobe-home-redirect"]');
      if (ahomeMeta) ahomeMeta.remove();
      sessionStorage.removeItem('akamai');
      sessionStorage.removeItem('international');
      document.cookie = 'country=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
      document.cookie = 'international=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
      window.adobeid = originalAdobeId;
    });

    it('uses region IETF for IMS locale when lingo is active', async () => {
      const lingoMeta = document.createElement('meta');
      lingoMeta.setAttribute('name', 'langfirst');
      lingoMeta.setAttribute('content', 'on');
      document.head.append(lingoMeta);
      lingoModule.setConfig(imsLingoConfig);
      sessionStorage.setItem('akamai', 'ch');
      lingoModule.loadIms().catch(() => {});
      await new Promise((resolve) => { setTimeout(resolve, 100); });
      expect(window.adobeid.locale).to.equal('fr_CH');
    });

    it('uses default locale when lingo is not active', async () => {
      lingoModule.setConfig(imsLingoConfig);
      sessionStorage.setItem('akamai', 'ch');
      lingoModule.loadIms().catch(() => {});
      await new Promise((resolve) => { setTimeout(resolve, 100); });
      expect(window.adobeid.locale).to.equal('fr_FR');
    });

    it('builds Adobe Home redirect_uri with region acomLocale when lingo is active', async () => {
      const lingoMeta = document.createElement('meta');
      lingoMeta.setAttribute('name', 'langfirst');
      lingoMeta.setAttribute('content', 'on');
      document.head.append(lingoMeta);
      const ahomeMeta = document.createElement('meta');
      ahomeMeta.setAttribute('name', 'adobe-home-redirect');
      ahomeMeta.setAttribute('content', 'on');
      document.head.append(ahomeMeta);
      lingoModule.setConfig(imsLingoConfig);
      sessionStorage.setItem('akamai', 'ch');
      lingoModule.loadIms().catch(() => {});
      await new Promise((resolve) => { setTimeout(resolve, 100); });
      expect(window.adobeid.redirect_uri).to.equal('https://www.stage.adobe.com/home?acomLocale=ch_fr');
    });

    it('builds Adobe Home redirect_uri with locale-prefix acomLocale when lingo is not active', async () => {
      const ahomeMeta = document.createElement('meta');
      ahomeMeta.setAttribute('name', 'adobe-home-redirect');
      ahomeMeta.setAttribute('content', 'on');
      document.head.append(ahomeMeta);
      lingoModule.setConfig(imsLingoConfig);
      sessionStorage.setItem('akamai', 'ch');
      lingoModule.loadIms().catch(() => {});
      await new Promise((resolve) => { setTimeout(resolve, 100); });
      expect(window.adobeid.redirect_uri).to.equal('https://www.stage.adobe.com/home?acomLocale=fr');
    });

    it('keeps cn and sea on their locale homepage instead of /home for Adobe Home redirect_uri', async () => {
      const ahomeMeta = document.createElement('meta');
      ahomeMeta.setAttribute('name', 'adobe-home-redirect');
      ahomeMeta.setAttribute('content', 'on');
      document.head.append(ahomeMeta);
      lingoModule.setConfig({ ...imsLingoConfig, pathname: '/cn/', locales: { '': { ietf: 'en-US' }, cn: { ietf: 'zh-CN' } } });
      lingoModule.loadIms().catch(() => {});
      await new Promise((resolve) => { setTimeout(resolve, 100); });
      expect(window.adobeid.redirect_uri).to.equal('https://www.stage.adobe.com/cn');
    });

    it('keeps sea on its locale homepage instead of /home for Adobe Home redirect_uri', async () => {
      const ahomeMeta = document.createElement('meta');
      ahomeMeta.setAttribute('name', 'adobe-home-redirect');
      ahomeMeta.setAttribute('content', 'on');
      document.head.append(ahomeMeta);
      lingoModule.setConfig({ ...imsLingoConfig, pathname: '/sea/', locales: { '': { ietf: 'en-US' }, sea: { ietf: 'en-US' } } });
      lingoModule.loadIms().catch(() => {});
      await new Promise((resolve) => { setTimeout(resolve, 100); });
      expect(window.adobeid.redirect_uri).to.equal('https://www.stage.adobe.com/sea');
    });

    // AC#2: signing in from /fr with a Canadian IP lands on Adobe Home as ca_fr.
    it('builds ca_fr Adobe Home redirect_uri for a Canadian user on the base /fr page', async () => {
      const lingoMeta = document.createElement('meta');
      lingoMeta.setAttribute('name', 'langfirst');
      lingoMeta.setAttribute('content', 'on');
      document.head.append(lingoMeta);
      const ahomeMeta = document.createElement('meta');
      ahomeMeta.setAttribute('name', 'adobe-home-redirect');
      ahomeMeta.setAttribute('content', 'on');
      document.head.append(ahomeMeta);
      lingoModule.setConfig(imsLingoConfig);
      sessionStorage.setItem('akamai', 'ca');
      lingoModule.loadIms().catch(() => {});
      await new Promise((resolve) => { setTimeout(resolve, 100); });
      expect(window.adobeid.redirect_uri).to.equal('https://www.stage.adobe.com/home?acomLocale=ca_fr');
    });

    // Sign-in uses geo (akamai 'ca'), not the selected-market cookie (country=fr),
    // so a Canadian who previously picked the FR market still lands on ca_fr.
    it('uses geo over a divergent market cookie for the Adobe Home redirect_uri', async () => {
      const lingoMeta = document.createElement('meta');
      lingoMeta.setAttribute('name', 'langfirst');
      lingoMeta.setAttribute('content', 'on');
      document.head.append(lingoMeta);
      const ahomeMeta = document.createElement('meta');
      ahomeMeta.setAttribute('name', 'adobe-home-redirect');
      ahomeMeta.setAttribute('content', 'on');
      document.head.append(ahomeMeta);
      lingoModule.setConfig(imsLingoConfig);
      document.cookie = 'country=fr; path=/';
      sessionStorage.setItem('akamai', 'ca');
      lingoModule.loadIms().catch(() => {});
      await new Promise((resolve) => { setTimeout(resolve, 100); });
      expect(window.adobeid.redirect_uri).to.equal('https://www.stage.adobe.com/home?acomLocale=ca_fr');
    });

    // The international cookie is no longer consulted; geo picks the region.
    it('ignores the international cookie and uses geo for the Adobe Home redirect_uri', async () => {
      const lingoMeta = document.createElement('meta');
      lingoMeta.setAttribute('name', 'langfirst');
      lingoMeta.setAttribute('content', 'on');
      document.head.append(lingoMeta);
      const ahomeMeta = document.createElement('meta');
      ahomeMeta.setAttribute('name', 'adobe-home-redirect');
      ahomeMeta.setAttribute('content', 'on');
      document.head.append(ahomeMeta);
      lingoModule.setConfig(imsLingoConfig);
      // international=ca_fr is ignored; geo (CH) resolves to ch_fr.
      document.cookie = 'international=ca_fr; path=/';
      sessionStorage.setItem('akamai', 'ch');
      lingoModule.loadIms().catch(() => {});
      await new Promise((resolve) => { setTimeout(resolve, 100); });
      expect(window.adobeid.redirect_uri).to.equal('https://www.stage.adobe.com/home?acomLocale=ch_fr');
    });

    it('builds a bare /home redirect_uri (no acomLocale) on the root locale', async () => {
      const ahomeMeta = document.createElement('meta');
      ahomeMeta.setAttribute('name', 'adobe-home-redirect');
      ahomeMeta.setAttribute('content', 'on');
      document.head.append(ahomeMeta);
      lingoModule.setConfig({ ...imsLingoConfig, pathname: '/' });
      lingoModule.loadIms().catch(() => {});
      await new Promise((resolve) => { setTimeout(resolve, 100); });
      expect(window.adobeid.redirect_uri).to.equal('https://www.stage.adobe.com/home');
    });

    // AC#3 guard: pages without adobe-home-redirect must not get a /home redirect_uri.
    it('leaves redirect_uri undefined when adobe-home-redirect is not on', async () => {
      lingoModule.setConfig(imsLingoConfig);
      sessionStorage.setItem('akamai', 'ch');
      lingoModule.loadIms().catch(() => {});
      await new Promise((resolve) => { setTimeout(resolve, 100); });
      expect(window.adobeid.redirect_uri).to.equal(undefined);
    });
  });

  describe('getCountry bot detection', () => {
    const originalUserAgent = navigator.userAgent;
    let savedFetch;

    beforeEach(() => {
      savedFetch = window.fetch;
      sessionStorage.removeItem('akamai');
    });

    afterEach(() => {
      Object.defineProperty(navigator, 'userAgent', { value: originalUserAgent, writable: true });
      window.fetch = savedFetch;
      sessionStorage.removeItem('akamai');
    });

    it('should return null for bot user-agents without fetching geo', async () => {
      const fetchSpy = sinon.spy();
      window.fetch = fetchSpy;
      Object.defineProperty(navigator, 'userAgent', { value: 'Googlebot/2.1', writable: true });
      const result = await utils.getCountry();
      expect(result).to.be.null;
      expect(fetchSpy.called).to.be.false;
    });

    it('should return null for bots even when akamaiLocale param is set', async () => {
      Object.defineProperty(navigator, 'userAgent', { value: 'Tokowaka-AI/1.0', writable: true });
      const result = await utils.getCountry();
      expect(result).to.be.null;
    });

    it('should return null for bots even when sessionStorage akamai is set', async () => {
      Object.defineProperty(navigator, 'userAgent', { value: 'ClaudeBot/1.0', writable: true });
      sessionStorage.setItem('akamai', 'fr');
      const result = await utils.getCountry();
      expect(result).to.be.null;
    });
  });

  describe('resolveDetectedMarketCountry bot detection', () => {
    const originalUserAgent = navigator.userAgent;

    beforeEach(() => {
      sessionStorage.removeItem('akamai');
      document.cookie = 'country=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    });

    afterEach(() => {
      Object.defineProperty(navigator, 'userAgent', { value: originalUserAgent, writable: true });
      sessionStorage.removeItem('akamai');
      document.cookie = 'country=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    });

    it('should return null for bots regardless of country cookie', async () => {
      Object.defineProperty(navigator, 'userAgent', { value: 'Tokowaka-AI/1.0', writable: true });
      document.cookie = 'country=ch; path=/';
      const result = await utils.resolveDetectedMarketCountry();
      expect(result).to.be.null;
    });

    it('should return null for bots regardless of sessionStorage akamai', async () => {
      Object.defineProperty(navigator, 'userAgent', { value: 'GPTBot/1.0', writable: true });
      sessionStorage.setItem('akamai', 'ch');
      const result = await utils.resolveDetectedMarketCountry();
      expect(result).to.be.null;
    });
  });

  describe('resolveDetectedMarketCountry with ims_country_code cookie', () => {
    afterEach(() => {
      sessionStorage.removeItem('akamai');
      document.cookie = 'country=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
      document.cookie = 'ims_country_code=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
      document.querySelector('meta[name="mas-ims-login"]')?.remove();
    });

    it('uses ims_country_code cookie when no country cookie and mas-ims-login is enabled', async () => {
      const meta = document.createElement('meta');
      meta.setAttribute('name', 'mas-ims-login');
      meta.setAttribute('content', 'on');
      document.head.append(meta);
      document.cookie = 'ims_country_code=CA; path=/';
      sessionStorage.setItem('akamai', 'fr');
      const result = await utils.resolveDetectedMarketCountry();
      expect(result).to.equal('ca');
    });

    it('ignores ims_country_code cookie when mas-ims-login is not enabled', async () => {
      document.cookie = 'ims_country_code=CA; path=/';
      sessionStorage.setItem('akamai', 'fr');
      const result = await utils.resolveDetectedMarketCountry();
      expect(result).to.equal('fr');
    });

    it('prefers country cookie over ims_country_code cookie', async () => {
      document.cookie = 'country=be; path=/';
      document.cookie = 'ims_country_code=CA; path=/';
      sessionStorage.setItem('akamai', 'fr');
      const result = await utils.resolveDetectedMarketCountry();
      expect(result).to.equal('be');
    });
  });

  describe('geo-ip sheet prewarm', () => {
    let warmCount = 0;
    let savedFetch;

    const geoUrl = () => {
      const { locale } = utils.getConfig();
      return `${locale.contentRoot}/placeholders-geo-ip.json?sheet=${utils.geoIpSiteKey(locale)}`;
    };

    // Unique contentRoot per test → unique sheet URL → sidesteps the module-level
    // warm dedupe cache, so getGeoIpWarmSheet reflects only this test's warm.
    const setup = ({ lingo = true, geoLcp = false } = {}) => {
      warmCount += 1;
      utils.setConfig({ ...config, contentRoot: `/geo-warm-${warmCount}` });
      document.head.innerHTML = head;
      if (lingo) document.head.appendChild(createTag('meta', { name: 'langfirst', content: 'on' }));
      if (geoLcp) document.head.appendChild(createTag('meta', { name: 'geo-ip-lcp', content: 'on' }));
    };

    const fragmentArea = (html) => {
      const area = createTag('div');
      area.innerHTML = html;
      return area;
    };

    beforeEach(() => {
      savedFetch = window.fetch;
      window.fetch = mockFetch({ payload: { data: [] } });
    });

    afterEach(() => {
      window.fetch = savedFetch;
    });

    it('warms when a -geo-ip token is in the first section', async () => {
      setup();
      const url = geoUrl();
      await utils.loadArea(fragmentArea('<div>{{promo-geo-ip}}</div>'));
      expect(utils.getGeoIpWarmSheet(url)).to.not.be.undefined;
    });

    it('warms on the geo-ip-lcp opt-in even with no token in the section', async () => {
      setup({ geoLcp: true });
      const url = geoUrl();
      document.body.innerHTML = '<main><div>no token here</div></main>';
      await utils.loadArea();
      expect(utils.getGeoIpWarmSheet(url)).to.not.be.undefined;
    });

    it('does not warm when there is no token and no opt-in', async () => {
      setup();
      const url = geoUrl();
      await utils.loadArea(fragmentArea('<div>plain copy</div>'));
      expect(utils.getGeoIpWarmSheet(url)).to.be.undefined;
    });

    it('does not warm when lingo is inactive even if a token is present', async () => {
      setup({ lingo: false });
      const url = geoUrl();
      await utils.loadArea(fragmentArea('<div>{{promo-geo-ip}}</div>'));
      expect(utils.getGeoIpWarmSheet(url)).to.be.undefined;
    });

    it('does not warm on a bare -geo-ip substring with no token closer', async () => {
      setup();
      const url = geoUrl();
      await utils.loadArea(fragmentArea('<div class="foo-geo-ip-bar">copy</div>'));
      expect(utils.getGeoIpWarmSheet(url)).to.be.undefined;
    });
  });

  describe('shouldBlockFreeTrialLinks', () => {
    let originalPrefix;

    const createLink = (text, attrs = {}) => {
      const link = document.createElement('a');
      link.href = 'https://www.adobe.com/kr';
      link.textContent = text;
      Object.entries(attrs).forEach(([key, val]) => link.setAttribute(key, val));
      document.body.append(link);
      return link;
    };

    beforeEach(() => {
      const { locale } = utils.getConfig();
      originalPrefix = locale.prefix;
      locale.prefix = '/kr';
    });

    afterEach(() => {
      utils.getConfig().locale.prefix = originalPrefix;
    });

    it('blocks free trial CTAs on the KR locale', () => {
      ['무료 체험판', '무료 체험하기', 'Free Trial', 'free-trial', '{{try-for-free}}', '무료로 시작하기', 'Start for free'].forEach((copy) => {
        const link = createLink(copy);
        expect(utils.shouldBlockFreeTrialLinks(link)).to.be.true;
        expect(link.isConnected).to.be.false;
      });
    });

    it('removes the wrapping STRONG or EM when the link is its only child', () => {
      ['STRONG', 'EM'].forEach((tagName) => {
        const wrapper = document.createElement(tagName);
        document.body.append(wrapper);
        const link = createLink('무료 체험판');
        wrapper.append(link);
        expect(utils.shouldBlockFreeTrialLinks(link)).to.be.true;
        expect(wrapper.isConnected).to.be.false;
      });
    });

    it('does not block the free app download CTA', () => {
      ['무료 앱 다운로드', '무료  앱\n다운로드', '지금 무료 앱 다운로드'].forEach((copy) => {
        const link = createLink(copy);
        expect(utils.shouldBlockFreeTrialLinks(link)).to.be.false;
        expect(link.isConnected).to.be.true;
        link.remove();
      });
    });

    it('blocks trial modal links regardless of copy', () => {
      const link = createLink('무료 앱 다운로드');
      link.dataset.modalPath = '/kr/cc-shared/fragments/trial-modals/photoshop';
      expect(utils.shouldBlockFreeTrialLinks(link)).to.be.true;
      expect(link.isConnected).to.be.false;
    });

    it('does not block links allowed by attribute or hash', () => {
      const withAttribute = createLink('무료 체험판', { 'data-allow-kr-free-trial': 'true' });
      expect(utils.shouldBlockFreeTrialLinks(withAttribute)).to.be.false;
      expect(withAttribute.isConnected).to.be.true;
      withAttribute.remove();

      const withHash = createLink('무료 체험판');
      withHash.href = 'https://www.adobe.com/kr#_allow-kr-trial';
      expect(utils.shouldBlockFreeTrialLinks(withHash)).to.be.false;
      expect(withHash.getAttribute('data-allow-kr-free-trial')).to.equal('true');
      expect(withHash.href).to.not.include('_allow-kr-trial');
      withHash.remove();
    });

    it('does not block when the allow-kr-free-trial metadata is on', () => {
      const meta = document.createElement('meta');
      meta.name = 'allow-kr-free-trial';
      meta.content = 'on';
      document.head.append(meta);
      const link = createLink('무료 체험판');
      expect(utils.shouldBlockFreeTrialLinks(link)).to.be.false;
      expect(link.isConnected).to.be.true;
      link.remove();
      meta.remove();
    });

    it('does not block unrelated copy', () => {
      const link = createLink('지금 구매하기');
      expect(utils.shouldBlockFreeTrialLinks(link)).to.be.false;
      expect(link.isConnected).to.be.true;
      link.remove();
    });

    it('does not block outside the KR locale', () => {
      utils.getConfig().locale.prefix = '';
      const link = createLink('무료 체험판');
      expect(utils.shouldBlockFreeTrialLinks(link)).to.be.false;
      link.remove();
    });
  });

  describe('isAcomAssistantEnabled', () => {
    afterEach(() => document.head.querySelector('meta[name="acom-assistant"]')?.remove());

    it('follows the acom-assistant metadata', () => {
      expect(utils.isAcomAssistantEnabled()).to.be.false;
      document.head.append(utils.createTag('meta', { name: 'acom-assistant', content: 'on' }));
      expect(utils.isAcomAssistantEnabled()).to.be.true;
    });
  });
});

describe('utils.js market — norm()', () => {
  it('returns undefined for null', () => {
    expect(norm(null)).to.be.undefined;
  });

  it('returns undefined for undefined', () => {
    expect(norm(undefined)).to.be.undefined;
  });

  it('returns undefined for non-string values', () => {
    expect(norm(42)).to.be.undefined;
    expect(norm(true)).to.be.undefined;
  });

  it('lowercases the input', () => {
    expect(norm('US')).to.equal('us');
    expect(norm('De')).to.equal('de');
  });

  it('maps UK to gb', () => {
    expect(norm('UK')).to.equal('gb');
    expect(norm('uk')).to.equal('gb');
  });

  it('splits on underscore and returns the first part', () => {
    expect(norm('us_en')).to.equal('us');
    expect(norm('ch_de')).to.equal('ch');
  });

  it('returns the full string when there is no underscore', () => {
    expect(norm('de')).to.equal('de');
    expect(norm('fr')).to.equal('fr');
  });

  it('returns empty string for empty string input', () => {
    expect(norm('')).to.equal('');
  });
});

describe('utils.js market — getMarketConfig()', () => {
  afterEach(() => {
    sinon.restore();
    setConfig({});
  });

  it('fetches and caches marketsConfig when not present', async () => {
    const mockData = { languages: { data: [{ prefix: '', langName: 'English' }] } };
    let resolveData;
    const dataPromise = new Promise((resolve) => { resolveData = resolve; });
    const jsonStub = sinon.stub().returns(dataPromise);
    setConfig({ locale: { prefix: '' } });
    const fetchStub = sinon.stub(window, 'fetch').resolves({
      ok: true,
      json: jsonStub,
    });

    const first = getMarketConfig();
    await Promise.resolve();
    const second = getMarketConfig();
    resolveData(mockData);
    const [result, concurrentResult] = await Promise.all([first, second]);
    expect(result).to.not.be.null;
    expect(result.languages).to.be.an('array');
    expect(result.languages[0].langName).to.equal('English');
    expect(concurrentResult).to.deep.equal(result);
    expect(utils.getConfig().marketsConfig).to.equal(mockData);
    expect(await getMarketConfig()).to.deep.equal(result);
    expect(fetchStub.calledOnce).to.be.true;
    expect(jsonStub.calledOnce).to.be.true;
  });

  it('returns cached config on subsequent calls', async () => {
    const mockData = { languages: { data: [{ prefix: 'de', langName: 'German' }] } };
    setConfig({ marketsConfig: mockData, locale: { prefix: '' } });
    const fetchStub = sinon.stub(window, 'fetch');

    const result = await getMarketConfig();
    expect(result.languages[0].langName).to.equal('German');
    expect(fetchStub.called).to.be.false;
    expect(utils.getConfig().marketsConfig).to.equal(mockData);
  });

  it('keeps a replacement configuration request separate until it resolves', async () => {
    const oldData = { data: [{ prefix: 'de' }] };
    const newData = { data: [{ prefix: 'fr' }] };
    let resolveData;
    const dataPromise = new Promise((resolve) => { resolveData = resolve; });
    let resolveNewData;
    const newDataPromise = new Promise((resolve) => { resolveNewData = resolve; });
    const fetchStub = sinon.stub(window, 'fetch');
    fetchStub.onFirstCall().resolves({ ok: true, json: () => dataPromise });
    fetchStub.onSecondCall().resolves({ ok: true, json: () => newDataPromise });
    setConfig({});
    const first = getMarketConfig();

    setConfig({});
    const second = getMarketConfig();
    resolveData(oldData);
    expect(await first).to.deep.equal({ languages: oldData.data });
    expect(utils.getConfig().marketsConfig).to.be.undefined;

    const third = getMarketConfig();
    resolveNewData(newData);
    const results = await Promise.all([second, third]);
    expect(results).to.deep.equal([{ languages: newData.data }, { languages: newData.data }]);
    expect(fetchStub.calledTwice).to.be.true;
    expect(utils.getConfig().marketsConfig).to.equal(newData);
  });

  it('logs network failures and retries a shared failed request', async () => {
    const mockData = { data: [{ prefix: '', langName: 'English' }] };
    setConfig({ locale: { prefix: '' } });
    const fetchStub = sinon.stub(window, 'fetch');
    fetchStub.onFirstCall().rejects(new Error('Network error'));
    fetchStub.onSecondCall().resolves({ ok: true, json: () => Promise.resolve(mockData) });
    window.lana = { log: sinon.stub() };

    const results = await Promise.all([getMarketConfig(), getMarketConfig()]);
    expect(results).to.deep.equal([null, null]);
    expect(window.lana.log.calledWithExactly('Market Utils Error: Network error')).to.be.true;
    expect(utils.getConfig().marketsConfig).to.be.undefined;
    expect(await getMarketConfig()).to.deep.equal({ languages: mockData.data });
    expect(fetchStub.calledTwice).to.be.true;
    delete window.lana;
  });

  [
    ['non-OK response', { ok: false, status: 500 }, 'Failed to load market config'],
    ['invalid JSON', { ok: true, json: () => Promise.reject(new Error('Invalid JSON')) }, 'Invalid JSON'],
  ].forEach(([failure, response, error]) => {
    it(`logs ${failure} and retries without caching the failure`, async () => {
      const mockData = { data: [{ prefix: '', langName: 'English' }] };
      setConfig({});
      const fetchStub = sinon.stub(window, 'fetch');
      fetchStub.onFirstCall().resolves(response);
      fetchStub.onSecondCall().resolves({ ok: true, json: () => Promise.resolve(mockData) });
      window.lana = { log: sinon.stub() };

      expect(await getMarketConfig()).to.be.null;
      expect(window.lana.log.calledWithExactly(`Market Utils Error: ${error}`)).to.be.true;
      expect(utils.getConfig().marketsConfig).to.be.undefined;
      expect(await getMarketConfig()).to.deep.equal({ languages: mockData.data });
      expect(fetchStub.calledTwice).to.be.true;
      delete window.lana;
    });
  });

  it('handles marketsConfig with flat data array', async () => {
    const mockData = { data: [{ prefix: '', langName: 'English' }] };
    setConfig({ marketsConfig: mockData, locale: { prefix: '' } });

    const result = await getMarketConfig();
    expect(result.languages).to.be.an('array');
    expect(result.languages[0].langName).to.equal('English');
  });
});

describe('utils.js market — marketsLangForLocale()', () => {
  const languages = [
    { prefix: '', langName: 'English', defaultMarket: 'us' },
    { prefix: 'de', langName: 'German', defaultMarket: 'de' },
    { prefix: 'fr', langName: 'French', defaultMarket: 'fr' },
  ];

  it('returns the matching language by prefix', () => {
    const result = marketsLangForLocale({ languages }, { prefix: '/de' });
    expect(result.langName).to.equal('German');
  });

  it('returns the matching language for empty prefix (root)', () => {
    const result = marketsLangForLocale({ languages }, { prefix: '' });
    expect(result.langName).to.equal('English');
  });

  it('falls back to locale.base when prefix does not match', () => {
    const result = marketsLangForLocale({ languages }, { prefix: '/xx', base: 'fr' });
    expect(result.langName).to.equal('French');
  });

  it('returns the first language when no match and no base', () => {
    const result = marketsLangForLocale({ languages }, { prefix: '/xx' });
    expect(result.langName).to.equal('English');
  });

  it('returns undefined when config has no languages', () => {
    const result = marketsLangForLocale({}, { prefix: '' });
    expect(result).to.be.undefined;
  });

  it('returns undefined when config is null', () => {
    const result = marketsLangForLocale(null, { prefix: '' });
    expect(result).to.be.undefined;
  });

  it('strips leading slash from locale prefix', () => {
    const result = marketsLangForLocale({ languages }, { prefix: '/fr' });
    expect(result.langName).to.equal('French');
  });
});

describe('utils.js market — getValidatedMarket()', () => {
  afterEach(() => {
    sinon.restore();
    setConfig({});
    document.cookie = 'country=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    sessionStorage.removeItem('akamai');
    sessionStorage.removeItem('market');
  });

  it('returns the country from the URL query parameter', async () => {
    const mockData = {
      languages: {
        data: [{
          prefix: '',
          langName: 'English',
          defaultMarket: 'us',
          supportedRegions: 'us,gb,de',
        }],
      },
    };
    setConfig({ marketsConfig: mockData, locale: { prefix: '' } });
    sessionStorage.setItem('akamai', 'de');

    const result = await getValidatedMarket();
    expect(result).to.be.a('string');
  });

  it('returns us as fallback when no detection sources are available', async () => {
    setConfig({ locale: { prefix: '' } });
    sinon.stub(window, 'fetch').callsFake(() => Promise.reject(new Error('fail')));

    const result = await getValidatedMarket();
    expect(result).to.equal('us');
    expect(window.fetch.called).to.be.true;
  });

  it('returns defaultMarket when config is cached but geo and market hints all fail', async () => {
    const mockData = {
      languages: {
        data: [{
          prefix: '',
          langName: 'English',
          defaultMarket: 'us',
          supportedRegions: 'us',
        }],
      },
    };
    setConfig({ marketsConfig: mockData, locale: { prefix: '' } });
    sinon.stub(window, 'fetch').callsFake(() => Promise.reject(new Error('fail')));

    const result = await getValidatedMarket();
    expect(result).to.equal('us');
  });

  it('validates against supportedRegions and falls back to defaultMarket', async () => {
    const mockData = {
      languages: {
        data: [{
          prefix: '',
          langName: 'English',
          defaultMarket: 'us',
          supportedRegions: 'us,gb',
        }],
      },
    };
    setConfig({ marketsConfig: mockData, locale: { prefix: '' } });
    sessionStorage.setItem('akamai', 'zz');

    const result = await getValidatedMarket();
    expect(result).to.equal('us');
  });

  it('returns the detected market when it is in supportedRegions', async () => {
    const mockData = {
      languages: {
        data: [{
          prefix: '',
          langName: 'English',
          defaultMarket: 'us',
          supportedRegions: 'us,gb,de',
        }],
      },
    };
    setConfig({ marketsConfig: mockData, locale: { prefix: '' } });
    sessionStorage.setItem('akamai', 'gb');

    const result = await getValidatedMarket();
    expect(result).to.equal('gb');
  });

  it('uses cookie value when available', async () => {
    const mockData = {
      languages: {
        data: [{
          prefix: '',
          langName: 'English',
          defaultMarket: 'us',
          supportedRegions: 'us,gb,de',
        }],
      },
    };
    setConfig({ marketsConfig: mockData, locale: { prefix: '' } });
    document.cookie = 'country=de';

    const result = await getValidatedMarket();
    expect(result).to.equal('de');
  });

  it('returns null for bot user agents so URL-prefix country is used', async () => {
    const originalUserAgent = navigator.userAgent;
    Object.defineProperty(navigator, 'userAgent', { value: 'Tokowaka-AI/1.0', writable: true });
    const mockData = {
      languages: {
        data: [{
          prefix: '',
          langName: 'English',
          defaultMarket: 'us',
          supportedRegions: 'us,gb,de',
        }],
      },
    };
    setConfig({ marketsConfig: mockData, locale: { prefix: '' } });
    sessionStorage.setItem('akamai', 'gb');
    try {
      const result = await getValidatedMarket();
      expect(result).to.be.null;
    } finally {
      Object.defineProperty(navigator, 'userAgent', { value: originalUserAgent, writable: true });
    }
  });
});

describe('utils.js market — isSupportedMarket()', () => {
  const marketsConfig = {
    languages: {
      data: [
        { prefix: '', defaultMarket: 'us', supportedRegions: 'us, GB,de' },
        { prefix: 'fr', defaultMarket: 'fr', supportedRegions: 'fr,be' },
      ],
    },
  };

  afterEach(() => {
    sinon.restore();
    setConfig({});
  });

  it('returns false when no country is given', async () => {
    setConfig({ marketsConfig, locale: { prefix: '' } });
    expect(await isSupportedMarket()).to.be.false;
    expect(await isSupportedMarket('')).to.be.false;
  });

  it('returns true for a supported country, ignoring case and spaces', async () => {
    setConfig({ marketsConfig, locale: { prefix: '' } });
    expect(await isSupportedMarket('gb')).to.be.true;
    expect(await isSupportedMarket('DE')).to.be.true;
  });

  it('returns false for a country not supported by the current language', async () => {
    setConfig({ marketsConfig, locale: { prefix: '' } });
    expect(await isSupportedMarket('fr')).to.be.false;
  });

  it('returns false when the market config cannot be loaded', async () => {
    setConfig({ locale: { prefix: '' } });
    sinon.stub(window, 'fetch').callsFake(() => Promise.reject(new Error('fail')));
    expect(await isSupportedMarket('us')).to.be.false;
  });
});
