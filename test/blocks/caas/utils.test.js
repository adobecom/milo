import { expect } from '@esm-bundle/chai';
import { stub } from 'sinon';
import { setConfig } from '../../../libs/utils/utils.js';
import { getLingoActive } from '../../../libs/utils/lingo-active.js';
import caasTags from '../../../libs/blocks/caas-config/caas-tags.js';
import {
  defaultState,
  getConfig,
  loadStrings,
  arrayToObj,
  getPageLocale,
  getCountryAndLang,
  stageMapToCaasTransforms,
  getGrayboxExperienceId,
  initBulkPublisherLingoMapping,
  isLingoLangFirstPath,
  getLanguageFirstCountryAndLang,
  getRequestSize,
  isResolvableCardReference,
  resetIdentityNoticesForTesting,
} from '../../../libs/blocks/caas/utils.js';

describe('utils.js export sanity', () => {
  it('getLingoActive() is callable and returns a boolean', async () => {
    const val = await getLingoActive();
    expect(val).to.be.a('boolean');
  });
});

const mockLocales = ['ar', 'br', 'ca', 'ca_fr', 'cl', 'co', 'la', 'mx', 'pe', '', 'africa', 'be_fr', 'be_en', 'be_nl',
  'cy_en', 'dk', 'de', 'ee', 'es', 'fr', 'gr_en', 'ie', 'il_en', 'it', 'lv', 'lt', 'lu_de', 'lu_en', 'lu_fr', 'hu',
  'mt', 'mena_en', 'nl', 'no', 'pl', 'pt', 'ro', 'sa_en', 'ch_de', 'si', 'sk', 'ch_fr', 'fi', 'se', 'ch_it', 'tr',
  'ae_en', 'uk', 'at', 'cz', 'bg', 'ru', 'ua', 'il_he', 'ae_ar', 'mena_ar', 'sa_ar', 'au', 'hk_en', 'in', 'id_id',
  'id_en', 'my_ms', 'my_en', 'nz', 'ph_en', 'ph_fil', 'sg', 'th_en', 'in_hi', 'th_th', 'cn', 'hk_zh', 'tw', 'jp', 'kr',
  'langstore'];

const strings = {
  collectionTitle: 'My Awesome Title',
  onErrorDesc: 'Error Desc',
  onErrorTitle: 'Error Loading Title',
  prettyDateIntervalFormat: '',
  totalResults: '{total} Results',
  sortLabel1: 'Featured Sort',
  sortLabel2: 'Most recent',
  sortLabel3: 'Title',
  sortType1: 'featured',
  sortType2: 'dateDesc',
  sortType3: 'titleAsc',
};

function fileNotFoundResponse() {
  return new Promise((resolve) => {
    resolve({
      ok: false,
      statusCode: 404,
      text: () => {},
    });
  });
}

function htmlResponse() {
  return new Promise((resolve) => {
    resolve({
      ok: true,
      text: () => {
        const fetchCalledWith = fetch.args[0].toString();
        const fetchLocale = fetchCalledWith.split('/')[3];
        return `
            <div class="string-mappings">
              <div>
                <div>collectionTitle</div>
                <div>${mockLocales.includes(fetchLocale) ? fetchLocale : ''} collection title</div>
                <div>Card Collection Title</div>
                <div></div>
                <div></div>
              </div>
            </div>`;
      },
    });
  });
}

describe('isResolvableCardReference', () => {
  // The configurator now validates all three reference lists against the
  // resolver itself rather than restating its rules, so these cases pin the
  // authoring contract the three MultiFields advertise.
  it('accepts a uuid, with or without stray whitespace', () => {
    expect(isResolvableCardReference('b1b1b1b1-2c2c-4d4d-8e8e-f0f0f0f0f0f0')).to.be.true;
    expect(isResolvableCardReference('  b1b1b1b1-2c2c-4d4d-8e8e-f0f0f0f0f0f0  ')).to.be.true;
  });

  it('accepts a url whether or not it carries a scheme', () => {
    expect(isResolvableCardReference('business.adobe.com/blog/post')).to.be.true;
    expect(isResolvableCardReference('https://business.adobe.com/blog/post')).to.be.true;
    expect(isResolvableCardReference('http://business.adobe.com/blog/post')).to.be.true;
  });

  it('accepts a url with an explicit default port', () => {
    expect(isResolvableCardReference('https://business.adobe.com:443/blog/post')).to.be.true;
    expect(isResolvableCardReference('http://business.adobe.com:80/blog/post')).to.be.true;
  });

  it('rejects a bare scheme, which would otherwise hash the empty string', () => {
    // The host test deliberately runs on the post-scheme remainder. Were it
    // short-circuited by the scheme, `https://` would classify as resolvable
    // and mint a deterministic garbage id that matches no card.
    expect(isResolvableCardReference('https://')).to.be.false;
  });

  it('rejects values that are neither a uuid nor a host', () => {
    expect(isResolvableCardReference('not a reference')).to.be.false;
    expect(isResolvableCardReference('')).to.be.false;
    expect(isResolvableCardReference(undefined)).to.be.false;
    expect(isResolvableCardReference(null)).to.be.false;
    // A legacy short id works in hideCtaIds but not in the other two lists,
    // so one shared validator marks it. Advisory only: FormInput styles an
    // invalid value, it does not reject it.
    expect(isResolvableCardReference('abc123')).to.be.false;
  });
});

describe('arrayToObj', () => {
  it('should convert array to object', () => {
    expect(arrayToObj([{ key: 'a', value: 1 }, { key: 'b', value: 2 }])).to.be.eql({ a: 1, b: 2 });
    expect(arrayToObj({})).to.be.eql({});
  });
});
describe('additionalQueryParams', () => {
  expect(arrayToObj([{ key: 'a', value: 1 }, { key: 'b', value: 2 }])).to.be.eql({ a: 1, b: 2 });
  expect(arrayToObj({})).to.be.eql({});
});

describe('loadStrings', () => {
  const ogFetch = window.fetch;

  beforeEach(() => {
    window.fetch = stub().returns(htmlResponse());
  });

  afterEach(() => {
    window.fetch = ogFetch;
  });

  it('should fetch mappings for en_US', async () => {
    const pathname = '/tools/caas';
    const loadedStrings = await loadStrings('https://milo.adobe.com/drafts/caas/mappings', pathname, mockLocales);
    const expected = { collectionTitle: ' collection title' };
    expect(loadedStrings).to.eql(expected);
  });

  it('should be able to get correct page locale for en_US', () => {
    const locale = getPageLocale('/tools/caas', mockLocales);
    expect(locale).to.eql('');
  });

  for (const locale of mockLocales) {
    it('should be able to fetch mappings all other mockLocales ', async () => {
      const expected = { collectionTitle: `${locale} collection title` };
      const pathname = `/${locale}/tools/caas`;
      const loadedStrings = await loadStrings('https://milo.adobe.com/drafts/caas/mappings', pathname, mockLocales);
      expect(loadedStrings).to.eql(expected);
    });
  }

  for (const locale of mockLocales) {
    it('should be able to get correct page locale', () => {
      const pageLocale = getPageLocale(`/${locale}/tools/caas`, mockLocales);
      expect(locale).to.eql(pageLocale);
    });
  }

  it('should be able to handle multiple 404s', async () => {
    const pathname = '/fr/tools/caas';
    window.fetch = stub().returns(fileNotFoundResponse());
    const loadedStrings = await loadStrings('https://milo.adobe.com/drafts/caas/mappings', pathname, mockLocales);
    expect(loadedStrings).to.eql({});
  });
});

describe('getConfig', () => {
  const state = defaultState;

  state.featuredCards = [{ contentId: 'https://business.adobe.com/resources/articles/4-pieces-of-social-media-real-estate-you-shouldnt-ignore.html' }, { contentId: 'e9d71f5e-e7c9-5d6d-89e9-2ffdad17b8bd' }];
  state.andLogicTags = [
    { intraTagLogic: 'AND', andTags: ['caas:products/indesign', 'caas:products/reader'] },
    { intraTagLogic: 'OR', andTags: ['caas:country/br', 'caas:country/ca'] },
  ];
  state.orLogicTags = [{ orTags: ['caas:content-type/video', 'caas:content-type/blog'] }];
  state.targetEnabled = true;
  state.targetActivity = 'myTargetActivity';
  state.tagsUrl = '';
  state.showFilters = true;
  state.filters = [
    {
      filterTag: [
        'caas:industry/life-sciences',
      ],
      openedOnLoad: true,
      icon: '',
      excludeTags: [],
    },
    {
      filterTag: [
        'caas:journey-phase',
      ],
      openedOnLoad: '',
      icon: '/path/to/icon.svg',
      excludeTags: [
        'caas:journey-phase/use-re-invest',
        'caas:journey-phase/expansion',
      ],
    },
  ];

  it('should return a caas config object', async () => {
    const config = await getConfig(state, strings);
    expect(config).to.be.eql({
      style: '',
      c2CardBackground: 'default',
      collection: {
        mode: 'lightest',
        partialLoadWithBackgroundFetch: {
          enabled: false,
          partialLoadCount: 100,
        },
        layout: { type: '4up', gutter: '4x', container: '1200MaxWidth' },
        button: { style: 'primary' },
        collectionButtonStyle: 'primary',
        resultsPerPage: 5,
        endpoint:
          'https://www.adobe.com/chimera-api/collection/myTargetActivity.json?originSelection=hawks&contentTypeTags=&secondSource=&secondaryTags=&collectionTags=&excludeContentWithTags=&language=en&country=us&complexQuery=((%22caas%3Aproducts%2Findesign%22%2BAND%2B%22caas%3Aproducts%2Freader%22)%2BAND%2B(%22caas%3Acountry%2Fbr%22%2BOR%2B%22caas%3Acountry%2Fca%22))%2BAND%2B((%22caas%3Acontent-type%2Fvideo%22%2BAND%2B%22caas%3Acontent-type%2Fblog%22))&excludeIds=1fffd42e-9a20-5118-89eb-fae87a84665b&currentEntityId=&featuredCards=c94ec235-50c2-595e-9fa8-0b4602c08712%2Ce9d71f5e-e7c9-5d6d-89e9-2ffdad17b8bd&environment=&draft=true&size=10&flatFile=false',
        fallbackEndpoint: '',
        hideDateInterval: false,
        totalCardsToShow: 10,
        cardStyle: 'half-height',
        ctaAction: '_self',
        cardHoverEffect: 'default',
        detailsTextOption: 'default',
        showTotalResults: false,
        i18n: {
          cardTitleAccessibilityLevel: 6,
          lastModified: 'Last modified {date}',
          playVideo: 'Play, {cardTitle}',
          prettyDateIntervalFormat: '{ddd}, {LLL} {dd} | {timeRange} {timeZone}',
          totalResultsText: '{total} Results',
          title: '',
          onErrorTitle: 'Error Loading Title',
          onErrorDescription: 'Error Desc',
          titleHeadingLevel: 'h3',
          nextCards: 'Next Cards',
          prevCards: 'Previous Cards',
          sortBy: 'Sort by',
        },
        setCardBorders: false,
        showCardBadges: false,
        showFooterDivider: false,
        useOverlayLinks: false,
        useCenterVideoPlay: false,
        additionalRequestParams: {},
        dynamicCTAForLiveEvents: false,
        banner: {
          register: { description: 'Sign Up', url: '#registration' },
          upcoming: { description: 'Upcoming' },
          live: { description: 'Live' },
          onDemand: { description: 'On Demand' },
        },
        useLightText: false,
        disableBanners: false,
        reservoir: { sample: 3, pool: 1000 },
      },
      featuredCards: ['c94ec235-50c2-595e-9fa8-0b4602c08712', 'e9d71f5e-e7c9-5d6d-89e9-2ffdad17b8bd'],
      headers: [['X-Adobe-Floodgate', 'pink']],
      hideCtaIds: [''],
      hideCtaTags: [],
      filterPanel: {
        enabled: true,
        eventFilter: [],
        type: 'left',
        showEmptyFilters: false,
        categoryMappings: {},
        categories: [
          {
            group: 'All Topics',
            id: '',
            items: [],
            title: 'All Topics',
          },
          {
            group: 'photo',
            icon: '',
            id: 'caas:product-categories/photo',
            items: [],
            title: 'Photo',
          },
          {
            group: 'graphic-design',
            id: 'caas:product-categories/graphic-design',
            icon: '',
            items: [],
            title: 'Graphic Design',
          },
          {
            group: 'video',
            id: 'caas:product-categories/video',
            icon: '',
            items: [],
            title: 'Video',
          },
          {
            group: 'illustration',
            id: 'caas:product-categories/illustration',
            icon: '',
            items: [],
            title: 'Illustration',
          },
          {
            group: 'ui-and-ux',
            id: 'caas:product-categories/ui-and-ux',
            icon: '',
            items: [],
            title: 'UI and UX',
          },
          {
            group: 'acrobat-and-pdf',
            id: 'caas:product-categories/acrobat-and-pdf',
            icon: '',
            items: [],
            title: 'Acrobat and PDF',
          },
          {
            group: '3d-and-ar',
            id: 'caas:product-categories/3d-and-ar',
            icon: '',
            items: [],
            title: '3D and AR',
          },
          {
            group: 'social-media',
            id: 'caas:product-categories/social-media',
            icon: '',
            items: [],
            title: 'Social Media',
          },
        ],
        filters: [
          {
            group: 'Life Sciences',
            id: 'caas:industry/life-sciences',
            items: [],
            openedOnLoad: true,
          },
          {
            group: 'Journey Phase',
            icon: '/path/to/icon.svg',
            id: 'caas:journey-phase',
            items: [
              {
                id: 'caas:journey-phase/acceleration',
                label: 'Acceleration',
              },
              {
                id: 'caas:journey-phase/acquisition',
                label: 'Acquisition',
              },
              {
                id: 'caas:journey-phase/discover',
                label: 'Discover',
              },
              {
                id: 'caas:journey-phase/evaluate',
                label: 'Evaluate',
              },
              {
                id: 'caas:journey-phase/explore',
                label: 'Explore',
              },
              {
                id: 'caas:journey-phase/retention',
                label: 'Retention',
              },
            ],
            openedOnLoad: false,
          },
        ],
        filterLogic: 'or',
        i18n: {
          leftPanel: {
            header: 'Refine Your Results',
            c2header: 'Results',
            clearAllFiltersText: 'Clear All',
            clearAllFiltersAriaLabel: 'Clear all filters',
            mobile: {
              filtersBtnLabel: 'Filters',
              panel: {
                header: 'Filter by',
                totalResultsText: '{total} Results',
                applyBtnText: 'Apply',
                clearFilterText: 'Clear',
                doneBtnText: 'Done',
              },
              group: {
                totalResultsText: '{total} Results',
                applyBtnText: 'Apply',
                clearFilterText: 'Clear',
                doneBtnText: 'Done',
              },
            },
          },
          topPanel: {
            groupLabel: 'Filters:',
            clearAllFiltersText: 'Clear All',
            clearAllFiltersAriaLabel: 'Clear all filters',
            moreFiltersBtnText: 'More Filters +',
            mobile: {
              group: {
                totalResultsText: '{total} Results',
                applyBtnText: 'Apply',
                clearFilterText: 'Clear',
                doneBtnText: 'Done',
              },
            },
          },
        },
      },
      sort: {
        enabled: false,
        defaultSort: 'dateDesc',
        options: [],
      },
      pagination: {
        animationStyle: 'paged',
        enabled: false,
        resultsQuantityShown: false,
        loadMoreButton: { style: 'primary', useThemeThree: false },
        type: 'paginator',
        i18n: {
          loadMore: { btnText: 'Load more', resultsQuantityText: '{start} of {end} displayed' },
          paginator: {
            resultsQuantityText: '{start} - {end} of {total} results',
            prevLabel: 'Prev',
            nextLabel: 'Next',
          },
        },
      },
      bookmarks: {
        showOnCards: false,
        leftFilterPanel: {
          bookmarkOnlyCollection: false,
          showBookmarksFilter: false,
          selectBookmarksIcon: '',
          unselectBookmarksIcon: '',
        },
        i18n: {
          leftFilterPanel: { filterTitle: 'My favorites' },
          card: { saveText: 'Save Card', unsaveText: 'Unsave Card' },
        },
      },
      products: {},
      search: {
        enabled: false,
        searchFields: [],
        i18n: {
          noResultsTitle: 'No Results Found',
          noResultsDescription: 'Try checking your spelling or broadening your search.',
          leftFilterPanel: { searchTitle: 'Search', searchPlaceholderText: 'Search Here' },
          topFilterPanel: { searchPlaceholderText: 'Search Here' },
          filterInfo: { searchPlaceholderText: 'Search Here' },
        },
      },
      language: 'en',
      country: 'us',
      linkTransformer: {},
      customCard: [
        'card',
        'return ``',
      ],
      analytics: { trackImpressions: '', collectionIdentifier: '' },
      target: {
        enabled: true,
        lastViewedSession: '',
      },
    });
  });

  it('should include clearAllFiltersAriaLabel when authored', async () => {
    const config = await getConfig(state, { ...strings, filterClearAllAriaLabel: 'Clear all Topic filters' });
    expect(config.filterPanel.i18n.leftPanel.clearAllFiltersAriaLabel).to.equal('Clear all Topic filters');
    expect(config.filterPanel.i18n.topPanel.clearAllFiltersAriaLabel).to.equal('Clear all Topic filters');
    expect(config.filterPanel.i18n.leftPanel.clearAllFiltersText).to.equal('Clear All');
    expect(config.filterPanel.i18n.topPanel.clearAllFiltersText).to.equal('Clear All');
  });

  it('should default clearAllFiltersAriaLabel to "Clear all filters" when not authored', async () => {
    const config = await getConfig(state, strings);
    expect(config.filterPanel.i18n.leftPanel.clearAllFiltersAriaLabel).to.equal('Clear all filters');
    expect(config.filterPanel.i18n.topPanel.clearAllFiltersAriaLabel).to.equal('Clear all filters');
    expect(config.filterPanel.i18n.leftPanel.clearAllFiltersText).to.equal('Clear All');
    expect(config.filterPanel.i18n.topPanel.clearAllFiltersText).to.equal('Clear All');
  });

  it('should return localized filters', async () => {
    const cfg = {
      pathname: '/be_fr/blah.html',
      locales: {
        '': { ietf: 'en-US' },
        be_fr: { ietf: 'fr-BE' },
      },
    };
    setConfig(cfg);
    const myState = JSON.parse(JSON.stringify(state));
    myState.language = 'fr';
    myState.country = 'be';
    const config = await getConfig(myState, strings);
    expect(config).to.be.eql({
      style: '',
      c2CardBackground: 'default',
      collection: {
        mode: 'lightest',
        partialLoadWithBackgroundFetch: {
          enabled: false,
          partialLoadCount: 100,
        },
        layout: { type: '4up', gutter: '4x', container: '1200MaxWidth' },
        button: { style: 'primary' },
        collectionButtonStyle: 'primary',
        resultsPerPage: 5,
        endpoint:
          'https://www.adobe.com/chimera-api/collection/myTargetActivity.json?originSelection=hawks&contentTypeTags=&secondSource=&secondaryTags=&collectionTags=&excludeContentWithTags=&language=fr&country=be&complexQuery=((%22caas%3Aproducts%2Findesign%22%2BAND%2B%22caas%3Aproducts%2Freader%22)%2BAND%2B(%22caas%3Acountry%2Fbr%22%2BOR%2B%22caas%3Acountry%2Fca%22))%2BAND%2B((%22caas%3Acontent-type%2Fvideo%22%2BAND%2B%22caas%3Acontent-type%2Fblog%22))&excludeIds=1fffd42e-9a20-5118-89eb-fae87a84665b&currentEntityId=&featuredCards=b6aa23a7-f6bf-51f4-a2b6-0a93fc31bd16%2Ce9d71f5e-e7c9-5d6d-89e9-2ffdad17b8bd&environment=&draft=true&size=10&flatFile=false',
        fallbackEndpoint: '',
        hideDateInterval: false,
        totalCardsToShow: 10,
        cardStyle: 'half-height',
        ctaAction: '_self',
        cardHoverEffect: 'default',
        detailsTextOption: 'default',
        showTotalResults: false,
        i18n: {
          cardTitleAccessibilityLevel: 6,
          lastModified: 'Last modified {date}',
          playVideo: 'Play, {cardTitle}',
          prettyDateIntervalFormat: '{ddd}, {LLL} {dd} | {timeRange} {timeZone}',
          totalResultsText: '{total} Results',
          title: '',
          onErrorTitle: 'Error Loading Title',
          onErrorDescription: 'Error Desc',
          titleHeadingLevel: 'h3',
          nextCards: 'Next Cards',
          prevCards: 'Previous Cards',
          sortBy: 'Sort by',
        },
        setCardBorders: false,
        showCardBadges: false,
        showFooterDivider: false,
        useOverlayLinks: false,
        useCenterVideoPlay: false,
        additionalRequestParams: {},
        dynamicCTAForLiveEvents: false,
        banner: {
          register: { description: 'Sign Up', url: '#registration' },
          upcoming: { description: 'Upcoming' },
          live: { description: 'Live' },
          onDemand: { description: 'On Demand' },
        },
        useLightText: false,
        disableBanners: false,
        reservoir: { sample: 3, pool: 1000 },
      },
      featuredCards: ['b6aa23a7-f6bf-51f4-a2b6-0a93fc31bd16', 'e9d71f5e-e7c9-5d6d-89e9-2ffdad17b8bd'],
      headers: [['X-Adobe-Floodgate', 'pink']],
      hideCtaIds: [''],
      hideCtaTags: [],
      filterPanel: {
        enabled: true,
        eventFilter: [],
        type: 'left',
        showEmptyFilters: false,
        categoryMappings: {},
        categories: [
          {
            group: 'All Topics',
            id: '',
            items: [],
            title: 'All Topics',
          },
          {
            group: 'photo',
            icon: '',
            id: 'caas:product-categories/photo',
            items: [],
            title: 'Photo',
          },
          {
            group: 'graphic-design',
            id: 'caas:product-categories/graphic-design',
            icon: '',
            items: [],
            title: 'Graphic Design',
          },
          {
            group: 'video',
            id: 'caas:product-categories/video',
            icon: '',
            items: [],
            title: 'Video',
          },
          {
            group: 'illustration',
            id: 'caas:product-categories/illustration',
            icon: '',
            items: [],
            title: 'Illustration',
          },
          {
            group: 'ui-and-ux',
            id: 'caas:product-categories/ui-and-ux',
            icon: '',
            items: [],
            title: 'UI and UX',
          },
          {
            group: 'acrobat-and-pdf',
            id: 'caas:product-categories/acrobat-and-pdf',
            icon: '',
            items: [],
            title: 'Acrobat and PDF',
          },
          {
            group: '3d-and-ar',
            id: 'caas:product-categories/3d-and-ar',
            icon: '',
            items: [],
            title: '3D and AR',
          },
          {
            group: 'social-media',
            id: 'caas:product-categories/social-media',
            icon: '',
            items: [],
            title: 'Social Media',
          },
        ],
        filters: [
          {
            group: 'Sciences de la vie',
            id: 'caas:industry/life-sciences',
            items: [],
            openedOnLoad: true,
          },
          {
            group: 'Journey Phase',
            icon: '/path/to/icon.svg',
            id: 'caas:journey-phase',
            items: [
              {
                id: 'caas:journey-phase/acceleration',
                label: 'Accélération',
              },
              {
                id: 'caas:journey-phase/acquisition',
                label: 'Acquisition',
              },
              {
                id: 'caas:journey-phase/discover',
                label: 'Découvrir',
              },
              {
                id: 'caas:journey-phase/explore',
                label: 'Explorer',
              },
              {
                id: 'caas:journey-phase/retention',
                label: 'Fidélisation',
              },
              {
                id: 'caas:journey-phase/evaluate',
                label: 'Évaluation',
              },
            ],
            openedOnLoad: false,
          },
        ],
        filterLogic: 'or',
        i18n: {
          leftPanel: {
            header: 'Refine Your Results',
            c2header: 'Results',
            clearAllFiltersText: 'Clear All',
            clearAllFiltersAriaLabel: 'Clear all filters',
            mobile: {
              filtersBtnLabel: 'Filters',
              panel: {
                header: 'Filter by',
                totalResultsText: '{total} Results',
                applyBtnText: 'Apply',
                clearFilterText: 'Clear',
                doneBtnText: 'Done',
              },
              group: {
                totalResultsText: '{total} Results',
                applyBtnText: 'Apply',
                clearFilterText: 'Clear',
                doneBtnText: 'Done',
              },
            },
          },
          topPanel: {
            groupLabel: 'Filters:',
            clearAllFiltersText: 'Clear All',
            clearAllFiltersAriaLabel: 'Clear all filters',
            moreFiltersBtnText: 'More Filters +',
            mobile: {
              group: {
                totalResultsText: '{total} Results',
                applyBtnText: 'Apply',
                clearFilterText: 'Clear',
                doneBtnText: 'Done',
              },
            },
          },
        },
      },
      sort: {
        enabled: false,
        defaultSort: 'dateDesc',
        options: [],
      },
      pagination: {
        animationStyle: 'paged',
        enabled: false,
        resultsQuantityShown: false,
        loadMoreButton: { style: 'primary', useThemeThree: false },
        type: 'paginator',
        i18n: {
          loadMore: { btnText: 'Load more', resultsQuantityText: '{start} of {end} displayed' },
          paginator: {
            resultsQuantityText: '{start} - {end} of {total} results',
            prevLabel: 'Prev',
            nextLabel: 'Next',
          },
        },
      },
      bookmarks: {
        showOnCards: false,
        leftFilterPanel: {
          bookmarkOnlyCollection: false,
          showBookmarksFilter: false,
          selectBookmarksIcon: '',
          unselectBookmarksIcon: '',
        },
        i18n: {
          leftFilterPanel: { filterTitle: 'My favorites' },
          card: { saveText: 'Save Card', unsaveText: 'Unsave Card' },
        },
      },
      products: {},
      search: {
        enabled: false,
        searchFields: [],
        i18n: {
          noResultsTitle: 'No Results Found',
          noResultsDescription: 'Try checking your spelling or broadening your search.',
          leftFilterPanel: { searchTitle: 'Search', searchPlaceholderText: 'Search Here' },
          topFilterPanel: { searchPlaceholderText: 'Search Here' },
          filterInfo: { searchPlaceholderText: 'Search Here' },
        },
      },
      language: 'fr',
      country: 'be',
      customCard: [
        'card',
        'return ``',
      ],
      analytics: { trackImpressions: '', collectionIdentifier: '' },
      target: {
        enabled: true,
        lastViewedSession: '',
      },
      linkTransformer: {},
    });
  });

  it('should pass stageDomainsMap as caasLinkTransformer on stage', async () => {
    expect(stageMapToCaasTransforms({
      env: { name: 'stage' },
      stageDomainsMap: { localhost: { 'www.adobe.com': 'stage.adobe.com', 'business.adobe.com': 'origin' } },
    })).to.eql({
      enabled: true,
      hostnameTransforms: [
        { from: 'www.adobe.com', to: 'stage.adobe.com' },
        { from: 'business.adobe.com', to: 'localhost' },
      ],
    });
  });

  it('should not pass stageDomainsMap as caasLinkTransformer on prod', async () => {
    expect(stageMapToCaasTransforms({
      env: { name: 'prod' },
      stageDomainsMap: { localhost: { 'www.adobe.com': 'stage.adobe.com', 'business.adobe.com': 'origin' } },
    })).to.eql({});
  });

  describe('localFirstRecencyThreshold', () => {
    it('is included in sort config when sortDefault is localFirst and threshold is set', async () => {
      const localState = {
        ...defaultState,
        sortDefault: 'localFirst',
        sortLocalFirstRecencyThreshold: 6,
      };
      const config = await getConfig(localState, strings);
      expect(config.sort.localFirstRecencyThreshold).to.equal(6);
    });

    it('is included in sort config when sortLocalFirst popup option is checked and threshold is set', async () => {
      const localState = {
        ...defaultState,
        sortEnablePopup: true,
        sortLocalFirst: true,
        sortLocalFirstRecencyThreshold: 3,
      };
      const config = await getConfig(localState, strings);
      expect(config.sort.localFirstRecencyThreshold).to.equal(3);
    });

    it('is omitted from sort config when threshold is null', async () => {
      const localState = {
        ...defaultState,
        sortDefault: 'localFirst',
        sortLocalFirstRecencyThreshold: null,
      };
      const config = await getConfig(localState, strings);
      expect(config.sort).to.not.have.property('localFirstRecencyThreshold');
    });

    it('is omitted from sort config when localFirst is not active', async () => {
      const localState = {
        ...defaultState,
        sortDefault: 'dateDesc',
        sortLocalFirst: false,
        sortLocalFirstRecencyThreshold: 6,
      };
      const config = await getConfig(localState, strings);
      expect(config.sort).to.not.have.property('localFirstRecencyThreshold');
    });
  });
});

describe('getCountryAndLang', () => {
  const caasCfg = {
    country: 'caas:country/ec',
    language: 'caas:laguange/es',
  };
  const cfg = {
    pathname: '/be_fr/blah.html',
    locales: {
      '': { ietf: 'en-US' },
      be_fr: { ietf: 'fr-BE' },
    },
  };

  beforeEach(() => {
    // Ensure no langfirst metadata exists for tests that don't explicitly set it
    const existingLangFirst = document.querySelector('meta[name="langfirst"]');
    if (existingLangFirst) {
      existingLangFirst.remove();
    }
  });

  it('should use country and lang from CaaS Config', async () => {
    setConfig(cfg);
    const expected = await getCountryAndLang({
      ...caasCfg,
      autoCountryLang: false,
    });
    expect(expected).to.deep.eq({
      country: 'ec',
      geoCountry: null,
      language: 'es',
      locales: '',
    });
  });

  it('should use default country and lang from CaaS Config', async () => {
    setConfig(cfg);
    const expected = await getCountryAndLang({ autoCountryLang: false });
    expect(expected).to.deep.eq({
      country: 'US',
      geoCountry: null,
      language: 'en',
      locales: '',
    });
  });

  it('should use country and lang from locale in Milo Config', async () => {
    setConfig(cfg);
    const expected = await getCountryAndLang({
      ...caasCfg,
      autoCountryLang: true,
    });
    expect(expected).to.deep.eq({
      country: 'BE',
      geoCountry: null,
      language: 'fr',
      locales: '',
    });
  });

  it('should use default country and lang from locale in Milo Config', async () => {
    setConfig({
      ...cfg,
      pathname: '/whatever/blah.html',
    });
    const expected = await getCountryAndLang({
      ...caasCfg,
      autoCountryLang: true,
    });
    expect(expected).to.deep.eq({
      country: 'US',
      geoCountry: null,
      language: 'en',
      locales: '',
    });
  });

  describe('langFirst with GEO IP', () => {
    let metaLangFirst;
    let ogFetch;
    const LINGO_MAPPING_URL = 'https://www.adobe.com/federal/assets/data/lingo-site-mapping.json';
    const lingoMappingResponse = () => Promise.resolve({
      ok: true,
      json: () => Promise.resolve({
        'site-query-index-map': { data: [{ uniqueSiteId: 'hawks-site', caasOrigin: 'hawks' }] },
        'site-locales': {
          data: [
            { uniqueSiteId: 'hawks-site', baseSite: '/fr', regionalSites: '/be, /ch' },
            { uniqueSiteId: 'hawks-site', baseSite: '/', regionalSites: '/be, /us' },
          ],
        },
      }),
    });

    beforeEach(() => {
      metaLangFirst = document.createElement('meta');
      metaLangFirst.setAttribute('name', 'langfirst');
      metaLangFirst.setAttribute('content', 'true');
      document.head.appendChild(metaLangFirst);
      ogFetch = window.fetch;
      window.fetch = stub().callsFake((url) => {
        const urlStr = typeof url === 'string' ? url : (url?.url ?? url?.href ?? '');
        const isLingoMapping = urlStr === LINGO_MAPPING_URL || urlStr.includes('lingo-site-mapping.json');
        return isLingoMapping ? lingoMappingResponse() : ogFetch(url);
      });
    });

    afterEach(() => {
      if (metaLangFirst && metaLangFirst.parentNode) {
        document.head.removeChild(metaLangFirst);
      }
      if (ogFetch) window.fetch = ogFetch;
    });

    it('should use GEO IP for langFirst when not news source', async () => {
      setConfig({
        pathname: '/en/blah.html',
        locales: { '': { ietf: 'en-US' } },
        mep: { countryIP: 'us' },
      });

      const expected = await getCountryAndLang({
        autoCountryLang: true,
        source: ['hawks'],
      });

      expect(expected.country).to.not.eq('xx');
      expect(expected.language).to.eq('en');
    });

    it('should NOT use GEO IP for news source', async () => {
      setConfig({
        pathname: '/en/blah.html',
        locales: { '': { ietf: 'en-US' } },
      });

      const expected = await getCountryAndLang({
        autoCountryLang: true,
        source: ['news'],
      });

      expect(expected.country).to.eq('xx');
      expect(expected.language).to.eq('en');
    });

    it('should return valid country with fallback support', async () => {
      setConfig({
        pathname: '/en/be/blah.html',
        locales: {
          '': { ietf: 'en-US' },
          be: { ietf: 'nl-BE' },
        },
        mep: { countryIP: 'us' },
      });

      const expected = await getCountryAndLang({
        autoCountryLang: true,
        source: ['hawks'],
      });

      expect(expected).to.have.property('country');
      expect(expected).to.have.property('language');
      expect(expected.language).to.eq('en');
      expect(expected.country).to.not.eq('xx');
      expect(expected.country).to.be.a('string');
      expect(expected.country.length).to.be.greaterThan(0);
    });
  });

  it('should include partial load settings in the config', async () => {
    const state = {
      ...defaultState,
      partialLoadEnabled: true,
      partialLoadCount: 75,
    };

    const config = await getConfig(state, strings);

    expect(config.collection.partialLoadWithBackgroundFetch).to.deep.equal({
      enabled: true,
      partialLoadCount: 75,
    });
  });

  it('should include useRoundedCorners in the config when enabled', async () => {
    const state = { ...defaultState, useRoundedCorners: true };
    const config = await getConfig(state, strings);
    expect(config.collection.useRoundedCorners).to.be.true;
  });

  it('should NOT include useRoundedCorners in the config when disabled', async () => {
    const state = { ...defaultState, useRoundedCorners: false };
    const config = await getConfig(state, strings);
    expect(config.collection).to.not.have.property('useRoundedCorners');
  });

  it('should include editorialOpenVariant when cardStyle is editorial-card and variant is enabled', async () => {
    const state = {
      ...defaultState,
      cardStyle: 'editorial-card',
      editorialCardOpenVariant: true,
    };
    const config = await getConfig(state, strings);
    expect(config.collection.editorialOpenVariant).to.be.true;
  });

  it('passes horizontal card variant and surface options to the collection', async () => {
    const state = {
      ...defaultState,
      cardStyle: 'c2-horizontal-card',
      c2HorizontalVariant: 'blog',
      c2CardBackground: 'subtle',
    };
    const config = await getConfig(state, strings);
    expect(config.style).to.equal('consonant-2');
    expect(config.collection.c2HorizontalCard).to.deep.equal({ variant: 'blog', background: 'subtle' });
  });

  it('defaults the horizontal card and does not apply its options to other card styles', async () => {
    const horizontal = await getConfig({ ...defaultState, cardStyle: 'c2-horizontal-card' }, strings);
    expect(horizontal.collection.c2HorizontalCard).to.deep.equal({ variant: 'related', background: 'default' });
    const other = await getConfig({ ...defaultState, cardStyle: 'c2-small-card', c2HorizontalVariant: 'blog' }, strings);
    expect(other.collection).to.not.have.property('c2HorizontalCard');
  });

  it('should NOT include editorialOpenVariant when cardStyle is editorial-card but variant is disabled', async () => {
    const state = {
      ...defaultState,
      cardStyle: 'editorial-card',
      editorialCardOpenVariant: false,
    };
    const config = await getConfig(state, strings);
    expect(config.collection).to.not.have.property('editorialOpenVariant');
  });

  it('should NOT include editorialOpenVariant when cardStyle is not editorial-card', async () => {
    const state = {
      ...defaultState,
      cardStyle: 'half-height',
      editorialCardOpenVariant: true,
    };
    const config = await getConfig(state, strings);
    expect(config.collection).to.not.have.property('editorialOpenVariant');
  });

  it('should include flexCard.showDateOnFooter in the config when enabled', async () => {
    const state = {
      ...defaultState,
      cardStyle: 'flex-card',
      flexCardShowDateOnFooter: true,
    };
    const config = await getConfig(state, strings);
    expect(config.collection.flexCard).to.deep.equal({
      imageOption: 'default',
      textAlign: 'default',
      textSize: 'default',
      hideDetails: false,
      hideTitle: false,
      hideDescription: false,
      showDateOnFooter: true,
    });
  });

  it('shoold not show date on footer when flexCardShowDateOnFooter is disabled', async () => {
    const state = {
      ...defaultState,
      cardStyle: 'flex-card',
      flexCardShowDateOnFooter: false,
    };
    const config = await getConfig(state, strings);
    expect(config.collection.flexCard.showDateOnFooter).to.be.false;
  });

  it('should populate products from getProducts when detailsTextOption is productName', async () => {
    const state = { ...defaultState, detailsTextOption: 'productName' };
    const config = await getConfig(state, strings);
    expect(config.products).to.deep.equal(caasTags.namespaces.caas.tags.mnemonics.tags);
    expect(config.products).to.not.be.empty;
  });

  it('should NOT call getProducts when detailsTextOption is not productName', async () => {
    const state = { ...defaultState, detailsTextOption: 'default' };
    const config = await getConfig(state, strings);
    expect(config.products).to.deep.equal({});
  });

  it('should include localFirst sort option when sortLocalFirst is enabled', async () => {
    const state = { ...defaultState, sortLocalFirst: true };
    const config = await getConfig(state, strings);
    const sortOptions = config.sort.options;
    expect(sortOptions.some((o) => o.sort === 'localFirst')).to.be.true;
  });

  it('should include localLast sort option when sortLocalLast is enabled', async () => {
    const state = { ...defaultState, sortLocalLast: true };
    const config = await getConfig(state, strings);
    const sortOptions = config.sort.options;
    expect(sortOptions.some((o) => o.sort === 'localLast')).to.be.true;
  });

  it('should NOT include localFirst or localLast sort options by default', async () => {
    const config = await getConfig(defaultState, strings);
    const sortOptions = config.sort.options;
    expect(sortOptions.some((o) => o.sort === 'localFirst')).to.be.false;
    expect(sortOptions.some((o) => o.sort === 'localLast')).to.be.false;
  });

  it('should append current page UUID to excludeIds in the endpoint', async () => {
    const config = await getConfig(defaultState, strings);
    const { endpoint } = config.collection;
    const excludeIds = new URLSearchParams(endpoint.replace(/.*\?/, '?')).get('excludeIds');
    // The current page UUID must be present in excludeIds
    expect(excludeIds).to.be.a('string');
    expect(excludeIds.length).to.be.greaterThan(0);
  });

  it('should combine existing excludedCards with current page UUID in excludeIds', async () => {
    const existingId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    const state = {
      ...defaultState,
      excludedCards: [{ contentId: existingId }],
    };
    const config = await getConfig(state, strings);
    const { endpoint } = config.collection;
    const excludeIdsEncoded = endpoint.match(/excludeIds=([^&]*)/)?.[1] ?? '';
    const excludeIds = decodeURIComponent(excludeIdsEncoded);
    expect(excludeIds).to.include(existingId);
    // Should also have the page UUID (a second UUID separated by comma)
    expect(excludeIds.split(',').length).to.be.greaterThan(1);
  });
});

describe('getCountryAndLang with a BACOM /ara base-site (autodetect lingo)', () => {
  // Mirrors the real-world scenario: BACOM onboards '/ara' as a base site in
  // lingo-site-mapping.json (same convention as '/fr'), and a BACOM author
  // publishes a page at /ara/... with "Auto detect country & lang" enabled
  // (autoCountryLang) on a langFirst-active site. The resolved country must
  // be 'xx' (base-site convention) and the resolved language must be the
  // 'ar' CaaS language tag id — NOT the raw 3-letter 'ara' path segment,
  // which has no corresponding caas:language tag in the taxonomy.
  const MOCK_MAPPING = {
    'site-query-index-map': { data: [{ uniqueSiteId: 'bacom-site', caasOrigin: 'bacom' }] },
    'site-locales': {
      data: [
        { uniqueSiteId: 'bacom-site', baseSite: '/', regionalSites: '/ca, /au' },
        // regionalSites carries a GEO-IP-promotable Arabic regional ('/ae_ar') so
        // the alias-normalization change can be exercised against a real country
        // promotion, not just the base '/ara' -> 'xx'/'ar' case.
        { uniqueSiteId: 'bacom-site', baseSite: '/ara', regionalSites: '/ae_ar' },
      ],
    },
  };
  let metaLangFirst;
  let ogFetch;

  beforeEach(() => {
    metaLangFirst = document.createElement('meta');
    metaLangFirst.setAttribute('name', 'langfirst');
    metaLangFirst.setAttribute('content', 'true');
    document.head.appendChild(metaLangFirst);

    ogFetch = window.fetch;
    window.fetch = stub().resolves({ ok: true, json: () => Promise.resolve(MOCK_MAPPING) });
    initBulkPublisherLingoMapping();
  });

  afterEach(() => {
    if (metaLangFirst?.parentNode) document.head.removeChild(metaLangFirst);
    if (ogFetch) window.fetch = ogFetch;
  });

  it('resolves to country: xx, language: ar (not the raw "ara" path segment)', async () => {
    setConfig({
      pathname: '/ara/products/brand-concierge.html',
      locales: { '': { ietf: 'en-US' } },
      // Short-circuits the GEO IP fallback with a non-regional country so the
      // test doesn't attempt a real network/Akamai lookup via getCountry().
      mep: { countryIP: 'us' },
    });

    const expected = await getCountryAndLang({
      autoCountryLang: true,
      source: ['bacom'],
    });

    expect(expected.country).to.eq('xx');
    expect(expected.language).to.eq('ar');
  });

  // Catches regressions in Arabic GEO-IP promotion that the base-case test above
  // can't: it uses GEO country 'us' with no matching regional, so it produces
  // the same result before and after the alias-normalization changes.
  it('promotes to country: ae when GEO IP matches the /ara regional site', async () => {
    setConfig({
      pathname: '/ara/products/brand-concierge.html',
      locales: { '': { ietf: 'en-US' } },
      mep: { countryIP: 'ae' },
    });

    const expected = await getCountryAndLang({
      autoCountryLang: true,
      source: ['bacom'],
    });

    expect(expected.country).to.eq('ae');
    expect(expected.language).to.eq('ar');
  });

  it('does NOT promote to country: ar for GEO IP Argentina (must not collide with the "ara" alias)', async () => {
    setConfig({
      pathname: '/ara/products/brand-concierge.html',
      locales: { '': { ietf: 'en-US' } },
      mep: { countryIP: 'ar' },
    });

    const expected = await getCountryAndLang({
      autoCountryLang: true,
      source: ['bacom'],
    });

    expect(expected.country).to.eq('xx');
    expect(expected.language).to.eq('ar');
  });
});

describe('getFloodgateCaasConfig', () => {
  const caasFgState = defaultState;
  caasFgState.fetchCardsFromFloodgateTree = true;
  caasFgState.floodgateColor = 'pink';
  caasFgState.draftDb = true;

  it('should return a floodgate enabled caas config object', async () => {
    const caasFgConfig = await getConfig(caasFgState, strings);
    expect(caasFgConfig).to.be.eql({
      style: '',
      c2CardBackground: 'default',
      collection: {
        mode: 'lightest',
        partialLoadWithBackgroundFetch: {
          enabled: false,
          partialLoadCount: 100,
        },
        layout: { type: '4up', gutter: '4x', container: '1200MaxWidth' },
        button: { style: 'primary' },
        collectionButtonStyle: 'primary',
        resultsPerPage: 5,
        endpoint:
          'https://www.adobe.com/chimera-api/collection/myTargetActivity.json?originSelection=hawks&contentTypeTags=&secondSource=&secondaryTags=&collectionTags=&excludeContentWithTags=&language=en&country=us&complexQuery=((%22caas%3Aproducts%2Findesign%22%2BAND%2B%22caas%3Aproducts%2Freader%22)%2BAND%2B(%22caas%3Acountry%2Fbr%22%2BOR%2B%22caas%3Acountry%2Fca%22))%2BAND%2B((%22caas%3Acontent-type%2Fvideo%22%2BAND%2B%22caas%3Acontent-type%2Fblog%22))&excludeIds=1fffd42e-9a20-5118-89eb-fae87a84665b&currentEntityId=&featuredCards=c94ec235-50c2-595e-9fa8-0b4602c08712%2Ce9d71f5e-e7c9-5d6d-89e9-2ffdad17b8bd&environment=&draft=true&size=10&flatFile=false',
        fallbackEndpoint: '',
        hideDateInterval: false,
        totalCardsToShow: 10,
        cardStyle: 'half-height',
        ctaAction: '_self',
        cardHoverEffect: 'default',
        detailsTextOption: 'default',
        showTotalResults: false,
        i18n: {
          cardTitleAccessibilityLevel: 6,
          lastModified: 'Last modified {date}',
          playVideo: 'Play, {cardTitle}',
          prettyDateIntervalFormat: '{ddd}, {LLL} {dd} | {timeRange} {timeZone}',
          totalResultsText: '{total} Results',
          title: '',
          onErrorTitle: 'Error Loading Title',
          onErrorDescription: 'Error Desc',
          titleHeadingLevel: 'h3',
          nextCards: 'Next Cards',
          prevCards: 'Previous Cards',
          sortBy: 'Sort by',
        },
        setCardBorders: false,
        showCardBadges: false,
        showFooterDivider: false,
        useOverlayLinks: false,
        useCenterVideoPlay: false,
        additionalRequestParams: {},
        dynamicCTAForLiveEvents: false,
        banner: {
          register: { description: 'Sign Up', url: '#registration' },
          upcoming: { description: 'Upcoming' },
          live: { description: 'Live' },
          onDemand: { description: 'On Demand' },
        },
        useLightText: false,
        disableBanners: false,
        reservoir: { sample: 3, pool: 1000 },
      },
      featuredCards: ['c94ec235-50c2-595e-9fa8-0b4602c08712', 'e9d71f5e-e7c9-5d6d-89e9-2ffdad17b8bd'],
      headers: [['X-Adobe-Floodgate', 'pink']],
      hideCtaIds: [''],
      hideCtaTags: [],
      filterPanel: {
        enabled: true,
        eventFilter: [],
        type: 'left',
        showEmptyFilters: false,
        categoryMappings: {},
        categories: [
          {
            group: 'All Topics',
            id: '',
            items: [],
            title: 'All Topics',
          },
          {
            group: 'photo',
            icon: '',
            id: 'caas:product-categories/photo',
            items: [],
            title: 'Photo',
          },
          {
            group: 'graphic-design',
            id: 'caas:product-categories/graphic-design',
            icon: '',
            items: [],
            title: 'Graphic Design',
          },
          {
            group: 'video',
            id: 'caas:product-categories/video',
            icon: '',
            items: [],
            title: 'Video',
          },
          {
            group: 'illustration',
            id: 'caas:product-categories/illustration',
            icon: '',
            items: [],
            title: 'Illustration',
          },
          {
            group: 'ui-and-ux',
            id: 'caas:product-categories/ui-and-ux',
            icon: '',
            items: [],
            title: 'UI and UX',
          },
          {
            group: 'acrobat-and-pdf',
            id: 'caas:product-categories/acrobat-and-pdf',
            icon: '',
            items: [],
            title: 'Acrobat and PDF',
          },
          {
            group: '3d-and-ar',
            id: 'caas:product-categories/3d-and-ar',
            icon: '',
            items: [],
            title: '3D and AR',
          },
          {
            group: 'social-media',
            id: 'caas:product-categories/social-media',
            icon: '',
            items: [],
            title: 'Social Media',
          },
        ],
        filters: [
          {
            group: 'Life Sciences',
            id: 'caas:industry/life-sciences',
            items: [],
            openedOnLoad: true,
          },
          {
            group: 'Journey Phase',
            icon: '/path/to/icon.svg',
            id: 'caas:journey-phase',
            items: [
              {
                id: 'caas:journey-phase/acceleration',
                label: 'Acceleration',
              },
              {
                id: 'caas:journey-phase/acquisition',
                label: 'Acquisition',
              },
              {
                id: 'caas:journey-phase/discover',
                label: 'Discover',
              },
              {
                id: 'caas:journey-phase/evaluate',
                label: 'Evaluate',
              },
              {
                id: 'caas:journey-phase/explore',
                label: 'Explore',
              },
              {
                id: 'caas:journey-phase/retention',
                label: 'Retention',
              },
            ],
            openedOnLoad: false,
          },
        ],
        filterLogic: 'or',
        i18n: {
          leftPanel: {
            header: 'Refine Your Results',
            c2header: 'Results',
            clearAllFiltersText: 'Clear All',
            clearAllFiltersAriaLabel: 'Clear all filters',
            mobile: {
              filtersBtnLabel: 'Filters',
              panel: {
                header: 'Filter by',
                totalResultsText: '{total} Results',
                applyBtnText: 'Apply',
                clearFilterText: 'Clear',
                doneBtnText: 'Done',
              },
              group: {
                totalResultsText: '{total} Results',
                applyBtnText: 'Apply',
                clearFilterText: 'Clear',
                doneBtnText: 'Done',
              },
            },
          },
          topPanel: {
            groupLabel: 'Filters:',
            clearAllFiltersText: 'Clear All',
            clearAllFiltersAriaLabel: 'Clear all filters',
            moreFiltersBtnText: 'More Filters +',
            mobile: {
              group: {
                totalResultsText: '{total} Results',
                applyBtnText: 'Apply',
                clearFilterText: 'Clear',
                doneBtnText: 'Done',
              },
            },
          },
        },
      },
      sort: {
        enabled: false,
        defaultSort: 'dateDesc',
        options: [],
      },
      pagination: {
        animationStyle: 'paged',
        enabled: false,
        resultsQuantityShown: false,
        loadMoreButton: { style: 'primary', useThemeThree: false },
        type: 'paginator',
        i18n: {
          loadMore: { btnText: 'Load more', resultsQuantityText: '{start} of {end} displayed' },
          paginator: {
            resultsQuantityText: '{start} - {end} of {total} results',
            prevLabel: 'Prev',
            nextLabel: 'Next',
          },
        },
      },
      bookmarks: {
        showOnCards: false,
        leftFilterPanel: {
          bookmarkOnlyCollection: false,
          showBookmarksFilter: false,
          selectBookmarksIcon: '',
          unselectBookmarksIcon: '',
        },
        i18n: {
          leftFilterPanel: { filterTitle: 'My favorites' },
          card: { saveText: 'Save Card', unsaveText: 'Unsave Card' },
        },
      },
      products: {},
      search: {
        enabled: false,
        searchFields: [],
        i18n: {
          noResultsTitle: 'No Results Found',
          noResultsDescription: 'Try checking your spelling or broadening your search.',
          leftFilterPanel: { searchTitle: 'Search', searchPlaceholderText: 'Search Here' },
          topFilterPanel: { searchPlaceholderText: 'Search Here' },
          filterInfo: { searchPlaceholderText: 'Search Here' },
        },
      },
      language: 'en',
      country: 'us',
      customCard: [
        'card',
        'return ``',
      ],
      analytics: { trackImpressions: '', collectionIdentifier: '' },
      target: {
        enabled: true,
        lastViewedSession: '',
      },
      linkTransformer: {},
    });
  });
});

describe('getGrayboxExperienceId', () => {
  it('should extract experience ID from graybox.adobe.com format', () => {
    const hostname = 'test-exp.us-graybox.adobe.com';
    const pathname = '/some/path.html';

    const experienceId = getGrayboxExperienceId(hostname, pathname);
    expect(experienceId).to.equal('test-exp');
  });

  it('should extract experience ID from stage graybox format', () => {
    const hostname = 'stage--us-graybox-adobecom.aem.page';
    const pathname = '/my-experience/some/path';

    const experienceId = getGrayboxExperienceId(hostname, pathname);
    expect(experienceId).to.equal('my-experience');
  });

  it('should return null for non-graybox domains', () => {
    const hostname = 'www.adobe.com';
    const pathname = '/some/path';

    const experienceId = getGrayboxExperienceId(hostname, pathname);
    expect(experienceId).to.be.null;
  });

  it('should return null for malformed graybox URLs', () => {
    const hostname = 'graybox.adobe.com';
    const pathname = '/some/path';

    const experienceId = getGrayboxExperienceId(hostname, pathname);
    expect(experienceId).to.be.null;
  });

  it('should handle empty pathname in stage format', () => {
    const hostname = 'stage--us-graybox-adobecom.aem.page';
    const pathname = '/';

    const experienceId = getGrayboxExperienceId(hostname, pathname);
    expect(experienceId).to.be.null;
  });

  it('should work with default parameters (window.location)', () => {
    // Test the function directly with graybox parameters
    // This simulates what would happen when window.location has graybox values
    const hostname = 'test-exp.us-graybox.adobe.com';
    const pathname = '/some/path.html';

    const experienceId = getGrayboxExperienceId(hostname, pathname);
    expect(experienceId).to.equal('test-exp');
  });
});

describe('isLocaleInRegionalSites helper function tests', () => {
  // This tests the helper function logic inline since it's not exported
  const isLocaleInRegionalSites = (regionalSites, locStr, langStr) => {
    if (!regionalSites) return false;
    const sites = regionalSites
      .split(',')
      .map((site) => site.trim().replace(/^\//, ''));
    return (
      sites.includes(locStr)
      || (Boolean(langStr) && sites.includes(`${locStr}_${langStr}`))
    );
  };

  describe('Locale examples', () => {
    it('should match "ca_fr" in "/ca_fr, /ch_fr, /be_fr"', () => {
      const result = isLocaleInRegionalSites('/ca_fr, /ch_fr, /be_f', 'ca_fr');
      expect(result).to.be.true;
    });

    it('should NOT match "ca" in "/africa" (was a substring bug)', () => {
      const result = isLocaleInRegionalSites('/africa', 'ca');
      expect(result).to.be.false;
    });

    it('should NOT match "ca" in "/ca_fr" (partial locale bug)', () => {
      const result = isLocaleInRegionalSites('/ca_fr', 'ca');
      expect(result).to.be.false;
    });

    it('should NOT match "en" in "/ae_en, /be_en" (suffix bug)', () => {
      const result = isLocaleInRegionalSites('/ae_en, /be_en', 'en');
      expect(result).to.be.false;
    });

    it('should NOT match "fr" in "/ca_fr, /be_fr, /ch_fr" (suffix bug)', () => {
      const result = isLocaleInRegionalSites('/ca_fr, /be_fr, /ch_fr', 'fr');
      expect(result).to.be.false;
    });

    it('should match compound locale when locStr and langStr combine to a list entry', () => {
      const result = isLocaleInRegionalSites('/ca_fr, /ch_fr', 'ca', 'fr');
      expect(result).to.be.true;
    });

    it('should not match compound when langStr is omitted and list only has combined codes', () => {
      const result = isLocaleInRegionalSites('/ca_fr', 'ca');
      expect(result).to.be.false;
    });
  });

  describe('Edge cases and error handling', () => {
    it('should return false for empty string', () => {
      const result = isLocaleInRegionalSites('', 'ca');
      expect(result).to.be.false;
    });

    it('should return false for null', () => {
      const result = isLocaleInRegionalSites(null, 'ca');
      expect(result).to.be.false;
    });

    it('should return false for undefined', () => {
      const result = isLocaleInRegionalSites(undefined, 'ca');
      expect(result).to.be.false;
    });

    it('should handle whitespace in list "/ca , /ie , /nz"', () => {
      const result = isLocaleInRegionalSites('/ca , /ie , /nz', 'ie');
      expect(result).to.be.true;
    });

    it('should return false when locale not in list', () => {
      const result = isLocaleInRegionalSites('/ca, /ie, /nz', 'sg');
      expect(result).to.be.false;
    });
  });
});

describe('isLingoLangFirstPath', () => {
  // bacom is in mapping; /de/ is a LFL baseSite; /at/ is regional of /de/
  // /gb/ and /au/ are English regionals
  const MOCK_MAPPING = {
    'site-query-index-map': { data: [{ uniqueSiteId: 'bacom-site', caasOrigin: 'bacom' }] },
    'site-locales': {
      data: [
        { uniqueSiteId: 'bacom-site', baseSite: '/de', regionalSites: '/at' },
        { uniqueSiteId: 'bacom-site', baseSite: '/', regionalSites: '/gb, /au' },
      ],
    },
  };
  let ogFetch;

  beforeEach(() => {
    ogFetch = window.fetch;
    window.fetch = stub().resolves({ ok: true, json: () => Promise.resolve(MOCK_MAPPING) });
    initBulkPublisherLingoMapping();
  });

  afterEach(() => {
    window.fetch = ogFetch;
  });

  it('returns null when origin is absent from the mapping', async () => {
    const result = await isLingoLangFirstPath('unknown-origin', '/de/article', 'test');
    expect(result).to.be.null;
  });

  it('returns true when locale matches the baseSite of a non-English entry', async () => {
    const result = await isLingoLangFirstPath('bacom', '/de/article', 'test');
    expect(result).to.be.true;
  });

  it('returns true when locale is a regional site of a non-English baseSite', async () => {
    const result = await isLingoLangFirstPath('bacom', '/at/article', 'test');
    expect(result).to.be.true;
  });

  it('returns false when locale is an English regional site', async () => {
    const result = await isLingoLangFirstPath('bacom', '/gb/article', 'test');
    expect(result).to.be.false;
  });

  it('returns true for an unprefixed path (base English page, no locale segment)', async () => {
    // e.g. business.adobe.com/products/brand-concierge.html: the first path
    // segment ("products") is real content, not a locale, and must not be
    // mistaken for one just because it occupies that position in the URL.
    const result = await isLingoLangFirstPath('bacom', '/products/brand-concierge.html', 'test');
    expect(result).to.be.true;
  });

  it('returns false for a real locale code that is simply not onboarded to this site\'s Lingo mapping', async () => {
    // 'uk' is not in bacom-site's mapping (mock has no /uk anywhere) but IS a
    // real locale prefix in Milo's classic locale table — it must fall
    // through to the classic non-LFL lookup, not be swept into the
    // unprefixed root family the way genuine content segments (e.g.
    // "products") are.
    const result = await isLingoLangFirstPath('bacom', '/uk/article', 'test');
    expect(result).to.be.false;
  });

  it('throws when fetch fails so the caller can surface it as an error', async () => {
    window.fetch = stub().rejects(new Error('network error'));
    initBulkPublisherLingoMapping();
    let caught;
    try {
      await isLingoLangFirstPath('bacom', '/de/article', 'test');
    } catch (e) {
      caught = e;
    }
    expect(caught).to.be.instanceOf(Error);
    expect(caught.message).to.equal('network error');
  });
});

describe('getLanguageFirstCountryAndLang', () => {
  // Same shape as bacom's real lingo-site-mapping entry: a root ('/') English
  // family plus a French family, each with their own regional variants.
  const MOCK_MAPPING = {
    'site-query-index-map': { data: [{ uniqueSiteId: 'bacom-site', caasOrigin: 'bacom' }] },
    'site-locales': {
      data: [
        { uniqueSiteId: 'bacom-site', baseSite: '/', regionalSites: '/gb, /au' },
        { uniqueSiteId: 'bacom-site', baseSite: '/fr', regionalSites: '/be_fr' },
      ],
    },
  };
  let ogFetch;

  beforeEach(() => {
    ogFetch = window.fetch;
    window.fetch = stub().resolves({ ok: true, json: () => Promise.resolve(MOCK_MAPPING) });
    initBulkPublisherLingoMapping();
  });

  afterEach(() => {
    window.fetch = ogFetch;
  });

  it('resolves an unprefixed base-English path to en/xx, not the classic en-US fallback', async () => {
    const result = await getLanguageFirstCountryAndLang('/products/brand-concierge.html', 'bacom', 'test');
    expect(result).to.deep.equal({ country: 'xx', lang: 'en' });
  });

  it('resolves a French-prefixed path to fr/xx', async () => {
    const result = await getLanguageFirstCountryAndLang('/fr/products/brand-concierge.html', 'bacom', 'test');
    expect(result).to.deep.equal({ country: 'xx', lang: 'fr' });
  });

  it('resolves an English-regional path to its country with language en (not blank)', async () => {
    const result = await getLanguageFirstCountryAndLang('/gb/products/brand-concierge.html', 'bacom', 'test');
    expect(result).to.deep.equal({ country: 'gb', lang: 'en' });
  });

  it('resolves a French-regional path to its country with language fr', async () => {
    const result = await getLanguageFirstCountryAndLang('/be_fr/products/brand-concierge.html', 'bacom', 'test');
    expect(result).to.deep.equal({ country: 'be', lang: 'fr' });
  });

  it('falls through to the classic locale for a real locale code not onboarded to this site', async () => {
    // 'uk' isn't in this mock's mapping (no /uk anywhere), but it IS a real
    // locale in Milo's classic locale table (en-GB) — it must resolve via
    // that classic lookup, not be misclassified as the unprefixed root
    // family's en/xx.
    const result = await getLanguageFirstCountryAndLang('/uk/products/brand-concierge.html', 'bacom', 'test');
    expect(result).to.deep.equal({ country: 'gb', lang: 'en' });
  });
});

describe('initBulkPublisherLingoMapping', () => {
  let ogFetch;
  const LINGO_MAPPING_URL = 'https://milo.adobe.com/federal/assets/data/lingo-site-mapping.json';

  beforeEach(() => {
    ogFetch = window.fetch;
  });

  afterEach(() => {
    window.fetch = ogFetch;
  });

  it('overwrites a previously cached fqdn with bulkpublisher', async () => {
    const fetchedUrls = [];
    window.fetch = stub().callsFake((url) => {
      fetchedUrls.push(url);
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });

    // Simulate cache already warmed by a different fqdn
    window.fetch(`${LINGO_MAPPING_URL}?www.adobe.com`);
    fetchedUrls.length = 0;

    initBulkPublisherLingoMapping();

    expect(fetchedUrls).to.have.length(1);
    expect(fetchedUrls[0]).to.equal(`${LINGO_MAPPING_URL}?bulkpublisher`);
  });
});

describe('getRequestSize', () => {
  const pinnedOnly = {
    collectionSize: '150',
    totalCardsToShow: '3',
    sortDefault: 'featured',
    sortEnablePopup: false,
    showFilters: false,
    showSearch: false,
    showBookmarksFilter: false,
    onlyShowBookmarkedCards: false,
    partialLoadEnabled: false,
    filterEvent: [],
    container: 'carousel',
  };

  it('uses totalCardsToShow when collectionSize is empty', () => {
    expect(getRequestSize({ ...pinnedOnly, collectionSize: '', totalCardsToShow: 10 })).to.equal(10);
  });

  it('requests only totalCardsToShow when cards are shown in server order', () => {
    expect(getRequestSize(pinnedOnly)).to.equal(3);
  });

  it('keeps collectionSize when it is not larger than totalCardsToShow', () => {
    expect(getRequestSize({ ...pinnedOnly, collectionSize: '3' })).to.equal('3');
    expect(getRequestSize({ ...pinnedOnly, totalCardsToShow: '' })).to.equal('150');
  });

  [
    ['a non-featured default sort', { sortDefault: 'dateDesc' }],
    ['the sort popup', { sortEnablePopup: true }],
    ['filters', { showFilters: true }],
    ['search', { showSearch: true }],
    ['the bookmarks filter', { showBookmarksFilter: true }],
    ['bookmark-only collections', { onlyShowBookmarkedCards: true }],
    ['partial load', { partialLoadEnabled: true }],
    ['event filters', { filterEvent: ['live'] }],
    ['the categories container', { container: 'categories' }],
  ].forEach(([name, override]) => {
    it(`keeps collectionSize with ${name}`, () => {
      expect(getRequestSize({ ...pinnedOnly, ...override })).to.equal('150');
    });
  });

  describe('when featured cards fill every shown slot', () => {
    const threeFeatured = {
      ...pinnedOnly,
      featuredCards: [{ contentId: 'a' }, { contentId: 'b' }, { contentId: 'c' }],
    };

    it('requests only the shown cards with the featured sort', () => {
      expect(getRequestSize(threeFeatured)).to.equal(3);
    });

    // An unavailable featured card is backfilled by the default sort or event filter,
    // which needs the full set of cards.
    [
      ['a non-featured default sort', { sortDefault: 'titleAsc' }],
      ['the random sort', { sortDefault: 'random', sortReservoirSample: '2' }],
      ['event filters', { filterEvent: ['live'] }],
    ].forEach(([name, override]) => {
      it(`keeps collectionSize with ${name}`, () => {
        expect(getRequestSize({ ...threeFeatured, ...override })).to.equal('150');
      });
    });
  });
});

describe('caas consumer: htmlIdentity', () => {
  // The publisher half of this feature keeps minting `.html`-based ids. This is
  // the half that has to RESOLVE them: once bacom's authored links go
  // extensionless, an authored featured-card link reads `/resources/x` while
  // the card it points at is still identified by `/resources/x.html`. Without
  // the flag the lookup hashes the extensionless string, misses, and the
  // featured card silently disappears from the collection.
  const BACOM = 'https://business.adobe.com';
  const ARTICLE = '/resources/articles/4-pieces-of-social-media-real-estate-you-shouldnt-ignore';
  // Same id the existing `.html` fixture above resolves to.
  const HTML_ID = 'c94ec235-50c2-595e-9fa8-0b4602c08712';
  // The id the SAME bacom article hashes to without the terminal `.html` --
  // i.e. the miss the flag exists to prevent. Pinned exactly so that a
  // regression which stops applying the policy fails loudly here instead of
  // merely resolving to "something that isn't HTML_ID".
  const EXTENSIONLESS_ID = 'b9630808-7828-5767-9dab-d02dda39e475';
  // The `.html` ids for two paths the exemption must NOT match. Pinned because
  // comparing the bare and .html forms to each other cannot discriminate: both
  // land on the same value whether the exemption is right or wrong.
  const RESOURCES_BLOG_ID = '2510050f-4cc1-5b8c-a4a8-d50f5b14559b';
  const BLOG_SUBSTRING_ID = '2dab309e-898a-5cee-b48d-c79048636bfc';
  // Same path under a host the policy does not cover.
  const OTHER_HOST_ID = 'd54536b8-c7c4-5799-a890-0b441f0dd8a3';

  let meta;
  // The locale prefixes come from the CONSUMING SITE's config, so this models a
  // real one rather than relying on a Milo default. `ara` is included because
  // it is a live bacom prefix that Milo's own static table does not carry.
  beforeEach(() => {
    // Both identity notices latch at module level, so without this the first
    // test to trip one silences it for every test after it -- and the
    // once-per-list assertions below would quietly start passing against zero
    // logs instead of verifying the latch.
    resetIdentityNoticesForTesting();
    setConfig({
      locales: {
        '': { ietf: 'en-US', tk: 'hah7vzn.css' },
        de: { ietf: 'de-DE', tk: 'hah7vzn.css' },
        africa: { ietf: 'en', tk: 'hah7vzn.css' },
        ch_de: { ietf: 'de-CH', tk: 'hah7vzn.css' },
        ara: { ietf: 'ar', tk: 'qxw8hzm.css' },
      },
    });
  });
  const setFlag = (content) => {
    meta = document.createElement('meta');
    meta.name = 'caas-identity-html';
    meta.content = content;
    document.head.append(meta);
  };
  // The section list is configured per site, exactly like the flag, so a test
  // exercising the carve-out has to declare it the way a project does.
  const setSections = (content) => {
    const el = document.createElement('meta');
    el.name = 'caas-identity-extensionless-sections';
    el.content = content;
    document.head.append(el);
  };
  afterEach(() => {
    meta?.remove();
    meta = null;
    document.head.querySelectorAll('meta[name="caas-identity-extensionless-sections"]')
      .forEach((el) => el.remove());
  });

  const featuredIds = async (contentId) => {
    const state = { ...defaultState, featuredCards: [{ contentId }] };
    const { featuredCards } = await getConfig(state);
    return featuredCards;
  };

  it('passes a non-url, non-uuid reference through verbatim', async () => {
    // The collection bundle matches hideCtaIds against both the authored value
    // and its rolling hash, so a legacy short id works there today. Resolving
    // only urls keeps that intact; hashing every value would quietly break it
    // on every tenant, flag or no flag.
    setFlag('true');
    expect(await featuredIds('2gye5uy')).to.eql(['2gye5uy']);
    const { hideCtaIds } = await getConfig({ ...defaultState, hideCtaIds: [{ contentId: '2gye5uy' }] });
    expect(hideCtaIds).to.eql(['2gye5uy']);
  });

  it('resolves an extensionless link to the id the card was published under', async () => {
    setFlag('true');
    expect(await featuredIds(`${BACOM}${ARTICLE}`)).to.eql([HTML_ID]);
  });

  it('still resolves an authored .html link to the same id', async () => {
    // Mid-migration both link shapes coexist in authored collections.
    setFlag('true');
    expect(await featuredIds(`${BACOM}${ARTICLE}.html`)).to.eql([HTML_ID]);
  });

  it('is a no-op for a host the policy does not cover', async () => {
    setFlag('true');
    const ids = await featuredIds(`https://www.adobe.com${ARTICLE}`);
    expect(ids).to.eql([OTHER_HOST_ID]);
  });

  it('leaves resolution unchanged when the flag is off', async () => {
    const ids = await featuredIds(`${BACOM}${ARTICLE}`);
    expect(ids).to.eql([EXTENSIONLESS_ID]);
  });

  // excludedCards and hideCtaIds used to be concatenated verbatim, so an
  // authored url was handed to Chimera as a url and matched nothing. They now
  // share getCardsString with featuredCards, which is what makes a url and a
  // uuid interchangeable in all three lists.
  const excludeIds = async (excludedCards) => {
    const { endpoint } = (await getConfig({ ...defaultState, excludedCards })).collection;
    const raw = endpoint.match(/excludeIds=([^&]*)/)?.[1] ?? '';
    return decodeURIComponent(raw).split(',');
  };

  it('trims a pasted uuid in excludedCards', async () => {
    // A uuid pasted with stray whitespace fails the anchored uuid regex and the
    // host test, so without the trim it reaches excludeIds RAW, matches no card
    // and the exclusion silently does not apply. The url path has its own trim,
    // so this is the only case that pins the uuid one.
    setFlag('true');
    const authored = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    expect(await excludeIds([{ contentId: `  ${authored}  ` }])).to.include(authored);
  });

  it('resolves an extensionless excluded-card url to the published id', async () => {
    setFlag('true');
    expect(await excludeIds([{ contentId: `${BACOM}${ARTICLE}` }])).to.include(HTML_ID);
  });

  ['?utm_source=email', '#details', '?utm_source=email#details'].forEach((suffix) => {
    it(`resolves card references with ${suffix} to their pathname identity`, async () => {
      setFlag('true');
      const card = { contentId: `${BACOM}${ARTICLE}${suffix}` };
      const config = await getConfig({
        ...defaultState,
        featuredCards: [card],
        hideCtaIds: [card],
      });
      expect(config.featuredCards).to.eql([HTML_ID]);
      expect(config.hideCtaIds).to.eql([HTML_ID]);
      expect(await excludeIds([card])).to.include(HTML_ID);
    });
  });

  ['https://business.adobe.com:443', 'http://business.adobe.com:80'].forEach((host) => {
    it(`resolves references from ${host} to the published id`, async () => {
      setFlag('true');
      const card = { contentId: `${host}${ARTICLE}` };
      const config = await getConfig({
        ...defaultState,
        featuredCards: [card],
        hideCtaIds: [card],
      });
      expect(config.featuredCards).to.eql([HTML_ID]);
      expect(config.hideCtaIds).to.eql([HTML_ID]);
      expect(await excludeIds([card])).to.include(HTML_ID);
    });
  });

  it('passes an explicit uuid in excludedCards through untouched', async () => {
    setFlag('true');
    const authored = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    expect(await excludeIds([{ contentId: authored }])).to.include(authored);
  });

  it('resolves a mixed excludedCards list of uuids and urls', async () => {
    setFlag('true');
    const authored = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    const ids = await excludeIds([
      { contentId: authored },
      { contentId: `${BACOM}${ARTICLE}` },
    ]);
    expect(ids).to.include(authored);
    expect(ids).to.include(HTML_ID);
  });

  it('resolves an extensionless url in hideCtaIds', async () => {
    setFlag('true');
    const state = { ...defaultState, hideCtaIds: [{ contentId: `${BACOM}${ARTICLE}` }] };
    expect((await getConfig(state)).hideCtaIds).to.eql([HTML_ID]);
  });

  it('preserves authored order in a mixed featuredCards list', async () => {
    // Featured order is the authored ranking, so resolving urls asynchronously
    // must not reorder the list.
    setFlag('true');
    const authored = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    const state = {
      ...defaultState,
      featuredCards: [
        { contentId: authored },
        { contentId: `${BACOM}${ARTICLE}` },
      ],
    };
    expect((await getConfig(state)).featuredCards).to.eql([authored, HTML_ID]);
  });

  // The blog is published extensionless and its cards are hashed from the bare
  // url, while every other bacom section is hashed with `.html`. The flag is
  // per page but a collection references both, so the policy is resolved per
  // url. Ids are pinned rather than compared to "not the .html id" so that a
  // carve-out which stops matching fails here instead of passing vacuously.
  const BLOG = '/blog/perspectives/the-future-of-work';
  const BLOG_ID = 'c63cbac8-d47e-5989-9c68-8d2f9edf3eaf';
  const DE_BLOG_ID = '88407f2f-338e-5f6c-be0b-9f7dbf83440f';
  // A locale a two-letter shape rule could never have matched.
  const AFRICA_BLOG_ID = '8785abc1-94fd-5ffd-b2fa-0dfce4d68cbe';

  it('leaves a blog url extensionless with the flag on', async () => {
    setSections('blog');
    setFlag('true');
    const ids = await featuredIds(`${BACOM}${BLOG}`);
    expect(ids).to.eql([BLOG_ID]);
  });

  it('reports a resolution failure once per list, not once per page', async () => {
    // The failure is systemic, so it is latched -- but a PAGE-WIDE latch meant
    // featuredCards, which resolves first and whose failure is merely cosmetic,
    // permanently suppressed the excludedCards report, which FAILS OPEN and is
    // the one that matters. Both must be reported, at different severities.
    setFlag('true');
    const entries = [];
    const priorLana = window.lana;
    window.lana = { log: (message, options) => entries.push({ message, options }) };
    const digest = stub(window.crypto.subtle, 'digest').rejects(new Error('boom'));
    try {
      const state = {
        ...defaultState,
        featuredCards: [{ contentId: `${BACOM}${ARTICLE}` }, { contentId: `${BACOM}/x` }],
        excludedCards: [{ contentId: `${BACOM}${ARTICLE}` }],
      };
      await getConfig(state);
    } finally {
      digest.restore();
      window.lana = priorLana;
    }
    const resolveLogs = entries.filter((e) => e.options?.tags === 'caas,card-resolve');
    expect(resolveLogs.length).to.equal(2);
    expect(resolveLogs[0].message).to.contain('featuredCards');
    expect(resolveLogs[0].options.severity).to.equal('warning');
    expect(resolveLogs[1].message).to.contain('excludedCards');
    expect(resolveLogs[1].options.severity).to.equal('error');
    // lana drops ~99% of calls at its default sampleRate of 1.
    expect(resolveLogs.every((e) => e.options.sampleRate === 100)).to.be.true;
    // The page's own identity fails alone, so it is tagged separately rather
    // than being counted among the authored-reference failures.
    const pageLogs = entries.filter((e) => e.options?.tags === 'caas,page-identity');
    expect(pageLogs.length).to.equal(1);
    expect(pageLogs[0].message).to.contain('boom');
  });

  it('hashes an http:// url to the same id as https://', async () => {
    // The old split('https://') left the scheme on the hash input for http://
    // links specifically, so they could never match a published card. Ids are
    // a uuid v5 of the SCHEME-LESS url, so both shapes must converge. Pinned
    // end-to-end rather than only at the validator boolean, which cannot show
    // that the resulting ids agree.
    setFlag('true');
    expect(await featuredIds(`http://business.adobe.com${ARTICLE}`)).to.eql([HTML_ID]);
  });

  it('resolves an authored .html blog link to the same bare id', async () => {
    setSections('blog');
    // Mid-migration the same page is linked both ways. The exemption has to
    // canonicalize, not merely skip the policy, or a pasted legacy blog link
    // hashes to an id no card holds and the card silently disappears.
    setFlag('true');
    expect(await featuredIds(`${BACOM}${BLOG}.html`)).to.eql([BLOG_ID]);
  });

  it('exempts a locale-prefixed blog url', async () => {
    setSections('blog');
    // Locale prefixes need no special handling and there is no locale table:
    // the exemption matches any whole path segment, so whatever sits in front
    // of `blog` is irrelevant by construction. Pinned here against a
    // regression to a shape rule, which silently missed africa, sea, mena_en
    // and ph_fil.
    setFlag('true');
    expect(await featuredIds(`${BACOM}/de${BLOG}`)).to.eql([DE_BLOG_ID]);
    expect(await featuredIds(`${BACOM}/africa${BLOG}`)).to.eql([AFRICA_BLOG_ID]);
    expect(await featuredIds(`${BACOM}/africa${BLOG}.html`)).to.eql([AFRICA_BLOG_ID]);
  });

  it('resolves a scheme-less and a schemed url to the SAME card on a localized page', async () => {
    setSections('blog');
    // localizeLinkCore opens with `new URL(href)` and swallows the throw with
    // `catch { return href; }`, so a scheme-less value used to come back
    // UNLOCALIZED while the schemed form got the page prefix prepended. On a
    // /de page the two forms of one authored link then resolved different
    // cards -- and for excludedCards and hideCtaIds that fails OPEN, putting
    // back the content the author removed.
    setFlag('true');
    setConfig({
      locales: { '': { ietf: 'en-US', tk: 'x' }, de: { ietf: 'de-DE', tk: 'x' } },
      pathname: '/de/some/page',
    });
    expect(await featuredIds(`https://business.adobe.com${BLOG}`)).to.eql([DE_BLOG_ID]);
    expect(await featuredIds(`business.adobe.com${BLOG}`)).to.eql([DE_BLOG_ID]);
  });

  it('resolves a scheme-less authored url', async () => {
    // Card identity is a hash of the scheme-less url, so this is an ordinary
    // authored value and the exact shape this file builds for the current
    // page. Requiring a scheme would stop resolving it.
    setFlag('true');
    expect(await featuredIds(`business.adobe.com${ARTICLE}`)).to.eql([HTML_ID]);
  });

  it('resolves a url with stray surrounding whitespace', async () => {
    // Easy to produce by copy-paste into the configurator. Deciding on the
    // trimmed value but hashing the untrimmed one leaves the whitespace in the
    // hash input, which matches nothing.
    setFlag('true');
    expect(await featuredIds(`  ${BACOM}${ARTICLE}  `)).to.eql([HTML_ID]);
  });

  it('still applies the policy to a blog segment below the section root', async () => {
    // /resources/blog belongs to the .html-publishing repo. Exempting it would
    // orphan the card, so it must resolve exactly like any other section.
    // Pinned, not compared to each other: if the exemption wrongly matched
    // here, the bare url would stay bare and the .html one would be stripped
    // to the same bare value, so an equality check between them still passes.
    // A mutation that matched `blog` in ANY segment left that assertion green.
    setFlag('true');
    const slug = '/resources/blog/q3-report';
    expect(await featuredIds(`${BACOM}${slug}`)).to.eql([RESOURCES_BLOG_ID]);
    expect(await featuredIds(`${BACOM}${slug}.html`)).to.eql([RESOURCES_BLOG_ID]);
  });

  it('still applies the policy to a path that merely contains "blog"', async () => {
    // A substring match would wrongly exempt these, orphaning the card.
    setFlag('true');
    const slug = '/resources/blog-post-roundup';
    expect(await featuredIds(`${BACOM}${slug}`)).to.eql([BLOG_SUBSTRING_ID]);
    expect(await featuredIds(`${BACOM}${slug}.html`)).to.eql([BLOG_SUBSTRING_ID]);
  });

  it('resolves a blog url and a .html-section url in one collection', async () => {
    setSections('blog');
    // The case a single page-level boolean cannot express.
    setFlag('true');
    const state = {
      ...defaultState,
      featuredCards: [{ contentId: `${BACOM}${BLOG}` }, { contentId: `${BACOM}${ARTICLE}` }],
    };
    expect((await getConfig(state)).featuredCards).to.eql([BLOG_ID, HTML_ID]);
  });

  it('exempts a blog url in excludedCards', async () => {
    setSections('blog');
    setFlag('true');
    expect(await excludeIds([{ contentId: `${BACOM}${BLOG}` }])).to.include(BLOG_ID);
  });

  it('resolves a blog url identically with the flag off', async () => {
    setSections('blog');
    // The blog never used `.html` ids, so the exemption must be a true no-op
    // rather than a second behaviour switched on by the flag.
    const off = await featuredIds(`${BACOM}${BLOG}`);
    setFlag('true');
    expect(await featuredIds(`${BACOM}${BLOG}`)).to.eql(off);
  });
});
