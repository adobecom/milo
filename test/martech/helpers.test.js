import { expect } from 'chai';
import sinon from 'sinon';
import { getVisitorStatus, loadAnalyticsAndInteractionData } from '../../libs/martech/helpers.js';

describe('loadAnalyticsAndInteractionData', () => {
  beforeEach(() => {
    window.fetch = () => Promise.resolve({
      ok: true,
      json: () => Promise.resolve({
        handle: [
          {
            type: 'personalization:decisions',
            payload: [{ decisionId: '1', proposition: 'Test Proposition' }],
          },
        ],
      }),
    });
  });

  afterEach(() => {
    delete window.fetch;
  });

  it('should fetch and return the proposition data', async () => {
    window.fetch = () => Promise.resolve({
      ok: true,
      json: () => Promise.resolve({
        handle: [
          {
            type: 'personalization:decisions',
            payload: [
              {
                decisionId: '1',
                proposition: 'Test Proposition',
                items: [{
                  data: {
                    id: '901343',
                    format: 'application/json',
                  },
                },
                ],
              },
            ],
          },
        ],
      }),
    });
    const result = await loadAnalyticsAndInteractionData({
      locale: { ietf: 'en-US', prefix: 'us' },
      env: 'prod',
      calculatedTimeout: 10000,
    });

    expect(result.result.propositions).to.have.lengthOf(1);
    expect(result.type).to.be.equal('pageView');
  });

  it('should handle consent cookie being set to "out"', async () => {
    try {
      await loadAnalyticsAndInteractionData({
        locale: { ietf: 'en-US', prefix: 'us' },
        env: 'prod',
        calculatedTimeout: 10000,
      });
    } catch (err) {
      expect(err.message).to.equal('Consent Cookie doesnt allow interact');
    }
  });

  describe('lana logging', () => {
    let originalLana;
    const lanaOptions = { tags: 'martech', errorType: 'e', sampleRate: 10 };
    const params = { locale: { ietf: 'en-US', prefix: 'us' }, env: 'prod' };

    beforeEach(() => {
      originalLana = window.lana;
      window.lana = { log: sinon.stub() };
    });

    afterEach(() => {
      window.lana = originalLana;
    });

    it('logs the failure and does not flag a timeout when fetch fails', async () => {
      window.fetch = () => Promise.reject(new Error('Network error'));

      const result = await loadAnalyticsAndInteractionData({ ...params, calculatedTimeout: 10000 });

      expect(result).to.deep.equal({});
      expect(window.lana.log.calledOnceWith(
        'target response time: error: Network error (timeout 10000ms) | pzn=v2',
        lanaOptions,
      )).to.be.true;
    });

    it('logs the timeout and flags timedOut when the request exceeds the timeout', async () => {
      window.fetch = () => new Promise(() => {});

      const result = await loadAnalyticsAndInteractionData({ ...params, calculatedTimeout: 10 });

      expect(result).to.deep.equal({ timedOut: true });
      expect(window.lana.log.calledOnceWith(
        'target response time: timed out after 10ms | pzn=v2',
        lanaOptions,
      )).to.be.true;
    });

    it('does not log or flag a timeout on success', async () => {
      const result = await loadAnalyticsAndInteractionData({ ...params, calculatedTimeout: 10000 });

      expect(result.timedOut).to.be.undefined;
      expect(window.lana.log.called).to.be.false;
    });
  });

  it('should handle missing handle in the response', async () => {
    window.fetch = () => Promise.resolve({
      ok: true,
      json: () => Promise.resolve({}),
    });

    try {
      await loadAnalyticsAndInteractionData({
        locale: { ietf: 'en-US', prefix: 'us' },
        env: 'prod',
        calculatedTimeout: 10000,
      });
    } catch (err) {
      expect(err.message).to.be.string;
    }
  });

  it('should return the correct target property for non-prod environments', async () => {
    const result = await loadAnalyticsAndInteractionData({
      locale: { ietf: 'en-US', prefix: 'us' },
      env: 'dev',
      calculatedTimeout: 10000,
    });

    expect(result.result.propositions).to.have.lengthOf(1);
  });

  it('should return the correct target property for prod environment', async () => {
    const result = await loadAnalyticsAndInteractionData({
      locale: { ietf: 'en-US', prefix: 'us' },
      env: 'prod',
      calculatedTimeout: 10000,
    });

    expect(result.result.propositions).to.have.lengthOf(1);
  });

  it('should handle different screen orientations', async () => {
    window.getDeviceInfo = () => ({
      screenWidth: 1920,
      screenHeight: 1080,
      screenOrientation: 'portrait',
      viewportWidth: 800,
      viewportHeight: 600,
    });

    const result = await loadAnalyticsAndInteractionData({
      locale: { ietf: 'en-US', prefix: 'us' },
      env: 'prod',
      calculatedTimeout: 10000,
    });

    expect(result.result.propositions).to.have.lengthOf(1);
  });

  it('should generate a new FPID when ECID is not present', async () => {
    window.innerWidth = 234;
    window.innerHeight = 1234;
    const data = {
      handle: [
        {
          type: 'personalization:decisions',
          payload: [
            {
              id: '12345',
              namespace: { code: 'ECID' },
            },
            {
              id: '67890',
              namespace: { code: 'Other' },
            },
          ],
        },
        {
          type: 'user:profile',
          payload: [
            {
              id: '98765',
              namespace: { code: 'ECID' },
            },
            {
              id: '54321',
              namespace: { code: 'Other' },
            },
          ],
        },
        {
          type: 'session:info',
          payload: [
            {
              id: '11223',
              namespace: { code: 'ECID' },
            },
          ],
        },
      ],
    };
    window.fetch = () => Promise.resolve({
      ok: true,
      json: () => Promise.resolve(data),
    });

    const result = await loadAnalyticsAndInteractionData({
      locale: { ietf: 'en-US', prefix: 'us' },
      env: 'prod',
      calculatedTimeout: 10000,
    });

    expect(result.result.propositions).to.have.lengthOf(2);
  });

  it('should handle targetResp.ok as false and throw an error', async () => {
    window.fetch = () => Promise.resolve({
      ok: false,
      json: () => Promise.resolve({}),
    });
    try {
      await loadAnalyticsAndInteractionData({
        locale: { ietf: 'en-US', prefix: 'us' },
        env: 'prod',
        calculatedTimeout: 10000,
      });

      expect.fail('Error: Failed to fetch interact call');
    } catch (err) {
      expect(err.message).to.equal('Error: Failed to fetch interact call');
    }
  });

  it('should handle targetRespwhen no prepositions are there', async () => {
    window.fetch = () => Promise.resolve({
      ok: true,
      json: () => Promise.resolve({
        handle: [
          {
            type: 'personalization:decisions',
            payload: [],
          },
          {
            type: 'other:type',
            payload: [
              { decisionId: '3', proposition: 'Other Proposition' },
            ],
          },
        ],
      }),
    });
    try {
      await loadAnalyticsAndInteractionData({
        locale: { ietf: 'en-US', prefix: 'us' },
        env: 'prod',
        calculatedTimeout: 10000,
      });
    } catch (err) {
      expect(err.message).to.equal('Error: No propositions found');
    }
  });

  it('should handle cookies update on api payload', async () => {
    document.cookie = 'AMCV_9E1005A551ED61CA0A490D45%40AdobeOrg=65550139393016453617222570753620662484';
    window.fetch = () => Promise.resolve({
      ok: true,
      json: () => Promise.resolve({
        handle: [
          {
            type: 'personalization:decisions',
            payload: [],
          },
          {
            payload: [
              {
                id: '65550139393016453617222570753620662484',
                namespace: { code: 'ECID' },
              },
            ],
            type: 'identity:result',
          },
          {
            payload: [
              {
                key: 'kndctr_9E1005A551ED61CA0A490D45_AdobeOrg_cluster',
                value: 'irl1',
                maxAge: 1800,
                attrs: { SameSite: 'None' },
              },
              {
                key: 'kndctr_9E1005A551ED61CA0A490D45_AdobeOrg_identity',
                value: 'CiY2NTU1MDEzOTM5MzAxNjQ1MzYxNzIyMjU3MDc1MzYyMDY2MjQ4NFIRCOHA5pvHMhgCKgRJUkwxMAPwAeHA5pvHMg==',
                maxAge: 34128000,
                attrs: { SameSite: 'None' },
              },
            ],
            type: 'state:store',
          },
        ],
      }),
    });
    try {
      await loadAnalyticsAndInteractionData({
        locale: { ietf: 'en-US', prefix: 'us' },
        env: 'prod',
        calculatedTimeout: 10000,
      });
    } catch (err) {
      expect(err.message).to.equal('Error: No propositions found');
    }
  });

  it('should throw error when cookie prohibits it', async () => {
    document.cookie = 'kndctr_9E1005A551ED61CA0A490D45_AdobeOrg_consent=general=out';

    try {
      await loadAnalyticsAndInteractionData({
        locale: { ietf: 'en-US', prefix: 'us' },
        env: 'prod',
        calculatedTimeout: 1000,
      });
    } catch (err) {
      expect(err.message).to.equal('Consent Cookie doesnt allow interact');
    }

    document.cookie = 'kndctr_9E1005A551ED61CA0A490D45_AdobeOrg_consent=general=in';
  });

  describe('alloy_all writes', () => {
    const ECID = '65550139393016453617222570753620662484';
    const AMCV_KEY = encodeURIComponent('AMCV_9E1005A551ED61CA0A490D45@AdobeOrg');
    const KNDCTR_IDENTITY = 'kndctr_9E1005A551ED61CA0A490D45_AdobeOrg_identity';
    const KNDCTR_CLUSTER = 'kndctr_9E1005A551ED61CA0A490D45_AdobeOrg_cluster';
    const NEW_RESPONSE = 'T:123:act::opt::::';
    let cookieWrites;

    const runInteract = () => {
      window.fetch = () => Promise.resolve({
        ok: true,
        json: () => Promise.resolve({
          handle: [
            {
              type: 'personalization:decisions',
              payload: [{
                decisionId: '1',
                items: [{ meta: { 'activity.id': '123', 'activity.name': 'act', 'option.name': 'opt' } }],
              }],
            },
            { type: 'activation:pull', payload: [{ segments: [{ id: 'seg1' }, { id: 'seg2' }] }] },
            { type: 'identity:result', payload: [{ id: ECID, namespace: { code: 'ECID' } }] },
            {
              type: 'state:store',
              payload: [
                { key: KNDCTR_CLUSTER, value: 'irl1' },
                { key: KNDCTR_IDENTITY, value: 'identity-value' },
              ],
            },
          ],
        }),
      });
      return loadAnalyticsAndInteractionData({
        locale: { ietf: 'en-US', prefix: 'us' },
        env: 'prod',
        calculatedTimeout: 10000,
      });
    };
    // eslint-disable-next-line no-underscore-dangle
    const getDigitalData = () => window.alloy_all.data._adobe_corpnew.digitalData;
    const seedData = () => ({
      _adobe_corpnew: {
        digitalData: {
          page: { pageInfo: { language: 'en-US' } },
          adobe: { xlg: 'seg0,seg1', target: { response: 'T:999:old' } },
        },
      },
    });
    // Mirrors marketingtech main.js: path-only get/set that call path.split
    const launchLikeMethods = () => {
      const resolve = (path) => path.split('.').reduce((obj, key) => obj?.[key], window.alloy_all);
      return {
        get: sinon.spy((path) => resolve(path)),
        set: sinon.spy((path, val) => {
          const keys = path.split('.');
          const last = keys.pop();
          const parent = keys.reduce((obj, key) => {
            obj[key] ||= {};
            return obj[key];
          }, window.alloy_all);
          parent[last] = val;
        }),
      };
    };
    const expectSeededResult = (result) => {
      expect(result.result?.propositions).to.have.lengthOf(1);
      expect(getDigitalData().page.pageInfo.language).to.equal('en-US');
      expect(getDigitalData().adobe.xlg).to.equal('seg0,seg1,seg2');
      expect(getDigitalData().adobe.target.response).to.equal(`T:999:old,${NEW_RESPONSE}`);
    };
    const expectCookieUpdates = () => {
      expect(cookieWrites.some((c) => c.startsWith(`${AMCV_KEY}=MCMID|${ECID};`))).to.be.true;
      expect(cookieWrites.some((c) => c.startsWith(`${KNDCTR_CLUSTER}=irl1;`))).to.be.true;
      expect(cookieWrites.some((c) => c.startsWith(`${KNDCTR_IDENTITY}=identity-value;`))).to.be.true;
    };

    beforeEach(() => {
      cookieWrites = [];
      Object.defineProperty(document, 'cookie', {
        configurable: true,
        get: () => '',
        set: (val) => { cookieWrites.push(val); },
      });
    });

    afterEach(() => {
      delete document.cookie;
      delete window.alloy_all;
    });

    it('should write to alloy_all without using or replacing marketingtech get/set', async () => {
      const { get, set } = launchLikeMethods();
      window.alloy_all = { get, set, data: seedData() };
      const result = await runInteract();
      expectSeededResult(result);
      expectCookieUpdates();
      expect(window.alloy_all.get === get).to.be.true;
      expect(window.alloy_all.set === set).to.be.true;
      expect(get.called).to.be.false;
      expect(set.called).to.be.false;
    });

    it('should write to a plain alloy_all without methods and keep its existing data', async () => {
      window.alloy_all = { data: seedData() };
      const result = await runInteract();
      expectSeededResult(result);
      expectCookieUpdates();
      expect(typeof window.alloy_all.get).to.equal('undefined');
      expect(typeof window.alloy_all.set).to.equal('undefined');
    });

    it('should create alloy_all without methods when it does not exist yet', async () => {
      delete window.alloy_all;
      const result = await runInteract();
      expect(result.result?.propositions).to.have.lengthOf(1);
      expect(typeof window.alloy_all.get).to.equal('undefined');
      expect(typeof window.alloy_all.set).to.equal('undefined');
      expect(getDigitalData().adobe.xlg).to.equal('seg1,seg2');
      expect(getDigitalData().adobe.target.response).to.equal(NEW_RESPONSE);
      expectCookieUpdates();
    });
  });

  describe('getVisitorStatus', () => {
    let getCookieStub;
    let setCookieStub;
    let clock;

    const mockCurrentTime = (time) => {
      clock = sinon.useFakeTimers({ now: time, toNow: 'date' });
    };

    beforeEach(() => {
      getCookieStub = sinon.stub().returns('');
      setCookieStub = sinon.stub();
    });

    afterEach(() => {
      clock.restore();
    });

    it('should return "New" and set a new cookie when no cookie exists', () => {
      mockCurrentTime(new Date('2025-01-01T00:00:00Z'));

      const result = getVisitorStatus({
        getCookie: getCookieStub,
        setCookie: setCookieStub,
      });

      expect(result).to.equal('New');
    });

    it('should return "New" when cookie exists and is within 30 minutes of being set', () => {
      mockCurrentTime(new Date('2025-01-01T00:29:00Z'));

      getCookieStub.returns('1704084000000-New');

      const result = getVisitorStatus({
        getCookie: getCookieStub,
        setCookie: setCookieStub,
      });

      expect(result).to.equal('New');
    });

    it('should return "Repeat" when cookie exists and is older than 30 minutes', () => {
      mockCurrentTime(new Date('2025-01-01T01:01:00Z'));

      getCookieStub.returns('1704084000000-New');

      const result = getVisitorStatus({
        getCookie: getCookieStub,
        setCookie: setCookieStub,
      });

      expect(result).to.equal('Repeat');
    });
  });
});
