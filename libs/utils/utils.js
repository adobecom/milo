/* eslint-disable no-console */
const BOT_REGEX = /GoogleBot|Google-InspectionTool|BingBot|PerplexityBot|Perplexity-User|ClaudeBot|Claude-User|Claude-SearchBot|Tokowaka-AI|ChatGPT-User|GPTBot|OAI-SearchBot|AdobeEdgeOptimize-AI/i;
export const isBot = () => BOT_REGEX.test(navigator.userAgent);

const MILO_TEMPLATES = [
  '404',
  'featured-story',
];
// Forge's blocks and templates, in libs/forge. Forge owns them; they load on C2 pages.
const FORGE_BLOCKS = [
  'blog-ai-summary',
  'blog-header-c2',
  'blog-related-content-c2',
  'blog-related-content-card',
  'blog-side-navigation-c2',
  'blog-tag-cta',
];
const FORGE_TEMPLATES = [
  'blog-article',
];
const C1_BLOCKS = [
  'accordion',
  'action-item',
  'action-scroller',
  'adobetv',
  'ai-summary',
  'article-feed',
  'article-header',
  'aside',
  'author-header',
  'blog-author',
  'blog-related-content',
  'blog-side-navigation',
  'blog-header',
  'brand-concierge',
  'brand-concierge-global',
  'brick',
  'bulk-publish',
  'bulk-publish-v2',
  'caas',
  'caas-config',
  'caas-marquee',
  'caas-marquee-metadata',
  'card',
  'card-horizontal',
  'card-metadata',
  'carousel',
  'chart',
  'columns',
  'comparison-table',
  'editorial-card',
  'email-collection',
  'faas',
  'featured-article',
  'figure',
  'form',
  'fragment',
  'featured-article',
  'gist',
  'global-footer',
  'global-navigation',
  'graybox',
  'footer',
  'gnav',
  'hero-marquee',
  'how-to',
  'icon-block',
  'iframe',
  'instagram',
  'language-selector',
  'language-banner',
  'market-selector',
  'mas-compare-chart-autoblock',
  'locui',
  'locui-create',
  'm7',
  'marketo',
  'marketo-config',
  'marquee',
  'marquee-anchors',
  'martech-metadata',
  'media',
  'merch',
  'merch-card',
  'merch-card-autoblock',
  'merch-card-collection-autoblock',
  'merch-offers',
  'mmm',
  'mnemonic-list',
  'mobile-app-banner',
  'modal',
  'modal-metadata',
  'notification',
  'nps-csat-form',
  'pdf-viewer',
  'project-tracking',
  'quote',
  'read-more',
  'recommended-articles',
  'region-nav',
  'related-content-card',
  'review',
  'section-metadata',
  'slideshare',
  'preflight',
  'promo',
  'quick-facts',
  'quiz',
  'quiz-entry',
  'quiz-marquee',
  'quiz-results',
  'tabs',
  'table-of-contents',
  'text',
  'timeline',
  'walls-io',
  'table',
  'table-metadata',
  'tags',
  'tag-cta',
  'tag-selector',
  'tiktok',
  'twitter',
  'video',
  'vimeo',
  'youtube',
  'z-pattern',
  'share',
  'susi-light-login',
  'reading-time',
];

const C2_BLOCKS = [
  'aside-c2',
  'base-card',
  'brand-concierge',
  'brand-concierge-global',
  'card-metadata',
  'carousel-c2',
  'comparison-table-c2',
  'elastic-carousel',
  'email-collection-c2',
  'explore-card',
  'faq',
  'figure-c2',
  'firefly-globe',
  'floating-cta',
  'global-footer',
  'global-navigation',
  'globe-gallery',
  'hover-list',
  'hub-hero',
  'iframe',
  'logo-ticker',
  'martech-metadata',
  'modal-metadata',
  'modal',
  'news',
  'offer-hero',
  'pdf-space',
  'pill-group',
  'plans-hero',
  'product-marquee-grid',
  'quick-actions',
  'quote',
  'region-nav',
  'rich-content',
  'roller-carousel',
  'router-marquee',
  'section-metadata',
  'side-by-side',
  'social-proof',
  'split-aside-grid',
  'split-hero',
  'tabs',
  'tour',
  'visually-hidden',
];
const C2_PAGE_BLOCKS = [...C2_BLOCKS, ...FORGE_BLOCKS];

const AUTO_BLOCKS = [
  { adobetv: 'tv.adobe.com' },
  { gist: 'gist.github.com' },
  { caas: '/tools/caas' },
  { faas: '/tools/faas' },
  { fragment: '/fragments/', styles: false },
  { instagram: 'instagram.com' },
  { slideshare: 'slideshare.net', styles: false },
  { tiktok: 'tiktok.com', styles: false },
  { twitter: 'twitter.com' },
  { vimeo: 'vimeo.com' },
  { vimeo: 'player.vimeo.com' },
  { youtube: 'youtube.com' },
  { youtube: 'youtu.be' },
  { 'pdf-viewer': '.pdf', styles: false },
  { video: '.mp4' },
  { merch: '/tools/ost?' },
  { merch: '/miniplans' },
  { 'mas-compare-chart-autoblock': 'mas.adobe.com/studio.html#content-type=mas-compare-chart' },
  { 'merch-card-collection-autoblock': 'mas.adobe.com/studio.html#content-type=merch-card-collection', styles: false },
  { 'merch-card-autoblock': 'mas.adobe.com/studio.html', styles: false },
  { m7: '/creativecloud/business-plans', styles: false },
  { m7: '/creativecloud/education-plans', styles: false },
];
const DO_NOT_INLINE = [
  'accordion',
  'columns',
  'z-pattern',
  'hub-hero',
];

const ENVS = {
  stage: {
    name: 'stage',
    ims: 'stg1',
    adobeIO: 'pps-stage.adobe.io',
    adminconsole: 'stage.adminconsole.adobe.com',
    account: 'stage.account.adobe.com',
    edgeConfigId: '8d2805dd-85bf-4748-82eb-f99fdad117a6',
    pdfViewerClientId: 'a76f1668fd3244d98b3838e189900a5e',
  },
  prod: {
    name: 'prod',
    ims: 'prod',
    adobeIO: 'pps.adobe.io',
    adminconsole: 'adminconsole.adobe.com',
    account: 'account.adobe.com',
    edgeConfigId: '2cba807b-7430-41ae-9aac-db2b0da742d5',
    pdfViewerClientId: '3c0a5ddf2cc04d3198d9e48efc390fa9',
  },
};
ENVS.local = {
  ...ENVS.stage,
  name: 'local',
};

export const MILO_EVENTS = {
  DEFERRED: 'milo:deferred',
  QUERY_INDEX_PRIMARY_LOADED: 'milo:query-index:primary-loaded',
  QUERY_INDEX_ALL_LOADED: 'milo:query-index:all-loaded',
};
const TARGET_TIMEOUT_MS = 4000;

const LANGSTORE = 'langstore';
const PREVIEW = 'target-preview';
const PAGE_URL = new URL(window.location.href);
// TODO remove LANGUAGE_BASED_PATHS once news.adobe.com is using new langFirst site structure
const LANGUAGE_BASED_PATHS = [
  // don't add milo too. It's a special case because of tools, merch, etc.
  'news.adobe.com',
];
const DEFAULT_LANG = 'en';
export const SLD = 'aem';

const PROMO_PARAM = 'promo';
let isMartechLoaded = false;

let langConfig;
const queryIndexes = {};
let baseQueryIndex;
let lingoSiteMapping;
let lingoSiteMappingLoaded;
let isLoadingQueryIndexes = false;
let queryIndexesAllLoaded = false;
let siteQueryIndexMapLingo = [];
let lingoModule = null;
let langRoutingConfig = null;
let langBannerPromise;
export const getLangRoutingConfig = () => langRoutingConfig;
export const setLangRoutingConfig = (config) => { langRoutingConfig = config; };

const parseList = (str) => str.split(/[\n,]+/).map((t) => t.trim()).filter(Boolean);

export function getEnv(conf) {
  const { host } = window.location;
  const query = PAGE_URL.searchParams.get('env');

  if (query) return { ...ENVS[query], consumer: conf[query] };

  const { clientEnv } = conf;
  if (clientEnv) return { ...ENVS[clientEnv], consumer: conf[clientEnv] };

  if (host.includes('localhost')) return { ...ENVS.local, consumer: conf.local };
  /* c8 ignore start */
  if (host.includes(`${SLD}.page`)
    || host.includes(`${SLD}.live`)
    || host.includes('stage.adobe')
    || host.includes('corp.adobe')
    || host.includes('graybox.adobe')
    || host.includes('aem.reviews')) {
    return { ...ENVS.stage, consumer: conf.stage };
  }
  return { ...ENVS.prod, consumer: conf.prod };
  /* c8 ignore stop */
}

function hydrateLocale(locales, key) {
  const locale = locales[key];

  const buildExpandedLocale = (localeData, localeKey) => ({
    ...localeData,
    prefix: localeKey ? `/${localeKey}` : '',
    region: localeData.region || localeKey.split('_')[0] || 'us',
  });

  const isBaseLocale = !('base' in locale);
  if (isBaseLocale) {
    const hydratedChildren = Object.entries(locales)
      .filter(([, childLocale]) => childLocale.base === key)
      .reduce((acc, [childKey, childLocale]) => {
        const mergedLocale = { ...locale, ...childLocale, base: childLocale.base };
        acc[childKey] = buildExpandedLocale(mergedLocale, childKey);
        return acc;
      }, {});

    const hydratedBase = buildExpandedLocale(locale, key);
    if (!Object.keys(hydratedChildren).length) return hydratedBase;
    return { ...hydratedBase, regions: hydratedChildren };
  }

  const hasValidBase = 'base' in locale && locales[locale.base] !== undefined;
  if (hasValidBase) {
    const baseLocale = locales[locale.base];
    const mergedLocale = { ...baseLocale, ...locale };
    return buildExpandedLocale(mergedLocale, key);
  }

  return { ...locale };
}

function hasLingoRegions(locale) {
  return !!Object.keys(locale?.regions ?? {}).length;
}

export function getLocale(locales, pathname = window.location.pathname) {
  if (!locales) return { ietf: 'en-US', tk: 'hah7vzn.css', prefix: '' };

  const split = pathname.split('/');
  const localeString = split[1];
  const specialPrefix = [LANGSTORE, PREVIEW].includes(localeString) ? localeString : '';
  const ietfSegment = split[2];

  let matchedKey = '';
  if (specialPrefix) {
    matchedKey = Object.keys(locales).find((key) => locales[key]?.ietf?.startsWith(ietfSegment)) ?? '';
  } else if (localeString in locales) {
    matchedKey = localeString;
  }

  if (!(matchedKey in locales)) return { ietf: 'en-US', tk: 'hah7vzn.css', prefix: '' };

  const locale = hydrateLocale(locales, matchedKey);
  if (specialPrefix) locale.prefix = `/${specialPrefix}${ietfSegment ? `/${ietfSegment}` : ''}`;
  return locale;
}

export function getLanguage(languages, locales, pathname = window.location.pathname) {
  const split = pathname.split('/');
  const locOffset = [LANGSTORE, PREVIEW].includes(split[1]) ? 1 : 0;
  const languageString = split[locOffset + 1];
  const region = split[locOffset + 2];
  let regionPath = '';

  const language = languages?.[languageString];
  if (language && region && language.regions) {
    const [matchingRegion] = language.regions.filter((r) => r.region === region);
    if (matchingRegion?.region) language.region = matchingRegion.region;
    if (matchingRegion?.ietf) language.ietf = matchingRegion.ietf;
    if (matchingRegion?.tk) language.tk = matchingRegion.tk;
    regionPath = matchingRegion ? `/${region}` : '';
  }

  const isLegacyLocaleRoutingMode = !language
    || (language.languageBased === false && !language.region);
  if (isLegacyLocaleRoutingMode) {
    const locale = getLocale(locales, pathname);
    const englishLang = languages?.en;
    if (locale.prefix === '' && englishLang) {
      locale.language = DEFAULT_LANG;
      if (englishLang.region) locale.region = englishLang.region;
      if (englishLang.ietf) locale.ietf = englishLang.ietf;
      if (englishLang.tk) locale.tk = englishLang.tk;
    }
    return locale;
  }

  if (!language.ietf) language.ietf = `${languageString}${language.region ? `_${language.region.toUpperCase()}` : ''}`;
  language.language = languageString;
  language.prefix = `${languageString === DEFAULT_LANG && !regionPath ? '' : '/'}${languageString}${regionPath}`;
  return language;
}

export function setInternational(prefix) {
  const domain = window.location.host.endsWith('.adobe.com') ? 'domain=adobe.com' : '';
  const maxAge = 365 * 24 * 60 * 60; // max-age in seconds for 365 days
  document.cookie = `international=${prefix};max-age=${maxAge};path=/;${domain}`;
  sessionStorage.setItem('international', prefix);
}

export function setMarket(marketCode) {
  const domain = window.location.host.endsWith('.adobe.com') ? 'domain=adobe.com' : '';
  const maxAge = 365 * 24 * 60 * 60;
  document.cookie = `country=${marketCode};max-age=${maxAge};path=/;${domain}`;
  sessionStorage.setItem('market', marketCode);
}

export function getMetadata(name, doc = document) {
  const attr = name && name.includes(':') ? 'property' : 'name';
  const meta = doc.head.querySelector(`meta[${attr}="${name}"]`);
  return meta && meta.content;
}

const AUP_SELECT_DISABLED_VALUES = ['off', 'false'];

// Single source of truth for aup-select: URL param, then page metadata (which Target can change).
export function getAupSelectValue() {
  const value = new URLSearchParams(window.location.search).get('aup-select')
    ?? getMetadata('aup-select');
  const normalized = value?.trim().toLowerCase();
  return normalized && !AUP_SELECT_DISABLED_VALUES.includes(normalized) ? normalized : null;
}

export function isAupSelectOn() {
  return getAupSelectValue() === 'on';
}

const getTargetTimeout = () => parseInt(new URLSearchParams(window.location.search).get('target-timeout'), 10)
  || parseInt(getMetadata('target-timeout'), 10)
  || TARGET_TIMEOUT_MS;

let targetReady;
export function resetTargetReady() {
  targetReady = {};
  targetReady.promise = new Promise((resolve) => { targetReady.resolve = resolve; });
}
resetTargetReady();

export function notifyTargetReady() {
  targetReady.resolve();
}

// Never rejects and never waits forever, so awaiting it can't break the calling flow.
export function whenTargetReady() {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(resolve, getTargetTimeout());
  });
  return Promise.race([targetReady.promise, timeout])
    .catch(() => {})
    .finally(() => clearTimeout(timer));
}

export function isAupEnabled(useUniversalNav = false) {
  return !!((useUniversalNav && window.adobeIMS?.isSignedInUser()) || getAupSelectValue());
}

(() => { if (getMetadata('mweb') === 'on') document.body.classList.add('mweb-enabled'); })();

const handleEntitlements = (() => {
  const { martech } = Object.fromEntries(PAGE_URL.searchParams);
  if (martech === 'off') return () => { };
  let entResolve;
  const entPromise = new Promise((resolve) => {
    entResolve = resolve;
  });

  return (resolveVal) => {
    if (resolveVal !== undefined) {
      entResolve(resolveVal);
    }
    return entPromise;
  };
})();

function setupMiloObj(config) {
  window.milo ||= {};
  window.milo.deferredPromise = new Promise((resolve) => {
    config.resolveDeferred = resolve;
  });
}

export const [setConfig, updateConfig, getConfig] = (() => {
  let config = {};
  return [
    (conf) => {
      const origin = conf.origin || window.location.origin;
      const pathname = conf.pathname || window.location.pathname;
      config = { env: getEnv(conf), ...conf };
      config.codeRoot = conf.codeRoot ? `${origin}${conf.codeRoot}` : origin;
      config.base = config.miloLibs || config.codeRoot;
      config.locale = conf.languages
        ? getLanguage(conf.languages, conf.locales, pathname) : getLocale(conf.locales, pathname);
      config.pathname = pathname;
      config.autoBlocks = conf.autoBlocks ? [...AUTO_BLOCKS, ...conf.autoBlocks] : AUTO_BLOCKS;
      config.signInContext = conf.signInContext || {};
      config.doNotInline = conf.doNotInline
        ? [...DO_NOT_INLINE, ...conf.doNotInline]
        : DO_NOT_INLINE;
      const lang = getMetadata('content-language') || config.locale.ietf;
      document.documentElement.setAttribute('lang', lang);
      try {
        const dir = getMetadata('content-direction')
          || config.locale.dir
          || (config.locale.ietf && (new Intl.Locale(config.locale.ietf)?.textInfo?.direction))
          || 'ltr';
        document.documentElement.setAttribute('dir', dir);
      } catch (e) {
        console.log('Invalid or missing locale:', e);
      }
      config.locale.contentRoot = `${origin}${config.locale.prefix}${config.contentRoot ?? ''}`;
      config.useDotHtml = !PAGE_URL.origin.includes(`.${SLD}.`)
        && (conf.useDotHtml ?? PAGE_URL.pathname.endsWith('.html'));
      config.entitlements = handleEntitlements;
      config.consumerEntitlements = conf.entitlements || [];
      setupMiloObj(config);

      return config;
    },
    (conf) => (config = conf),
    () => config,
  ];
})();

// TODO: ?acom-assistant=off on stage is a temporary QE override; remove after rollout.
export function isAcomAssistantEnabled() {
  const isStage = getConfig().env?.name === 'stage';
  if (isStage && PAGE_URL.searchParams.get('acom-assistant') === 'off') return false;
  return getMetadata('acom-assistant') === 'on';
}

let federatedContentRoot;
export const getFederatedContentRoot = () => {
  if (federatedContentRoot) return federatedContentRoot;

  const cdnWhitelistedOrigins = [
    'https://www.adobe.com',
    'https://business.adobe.com',
    'https://blog.adobe.com',
    'https://milo.adobe.com',
    'https://news.adobe.com',
    'graybox.adobe.com',
  ];
  const { allowedOrigins = [], origin: configOrigin, fedContentPrefix } = getConfig();
  if (federatedContentRoot) return federatedContentRoot;
  // Non milo consumers will have its origin from config
  const origin = configOrigin || window.location.origin;

  const isAllowedOrigin = [...allowedOrigins, ...cdnWhitelistedOrigins].some((o) => {
    const originNoStage = origin.replace('.stage', '');
    return o.startsWith('https://')
      ? originNoStage === o
      : originNoStage.endsWith(o);
  });
  federatedContentRoot = isAllowedOrigin ? origin : 'https://www.adobe.com';

  if (origin.includes('localhost') || origin.includes(`.${SLD}.`)) {
    federatedContentRoot = `https://main--federal--adobecom.aem.${origin.endsWith('.live') ? 'live' : 'page'}`;
  }

  if (fedContentPrefix) {
    federatedContentRoot = `${federatedContentRoot}${fedContentPrefix}`;
  }

  return federatedContentRoot;
};

export const getFederatedUrl = (url = '') => {
  if (typeof url !== 'string' || !url.includes('/federal/')) return url;
  if (url.startsWith('/')) return `${getFederatedContentRoot()}${url}`;
  try {
    const { fedContentPrefix, locale } = getConfig();
    const { pathname, search, hash } = new URL(url);
    const hasPrefix = fedContentPrefix && (pathname.startsWith(fedContentPrefix)
      || pathname.startsWith(`${locale.prefix}${fedContentPrefix}`));
    return `${getFederatedContentRoot()}${hasPrefix
      ? pathname.replace(fedContentPrefix, '') : pathname}${search}${hash}`;
  } catch (e) {
    window.lana?.log(`getFederatedUrl errored parsing the URL: ${url}: ${e.toString()}`, {
      tags: 'utils',
      severity: 'error',
    });
  }
  return url;
};

const TRUSTED_DOMAINS = ['.adobe.com'];
const TRUSTED_AEM_PATTERN = /--adobecom\.(hlx|aem)\.(page|live)$/;

export function isTrustedUrl(url) {
  if (typeof url !== 'string' || !url) return false;
  if (/^[^/]*:/.test(url) && !/^https:\/\//i.test(url)) return false;
  let parsed;
  try {
    parsed = new URL(url, window.location.origin);
  } catch {
    return false;
  }
  if (parsed.origin === window.location.origin) return true;
  if (parsed.protocol !== 'https:') return false;
  return TRUSTED_DOMAINS.some(
    (domain) => parsed.hostname === domain.slice(1) || parsed.hostname.endsWith(domain),
  ) || TRUSTED_AEM_PATTERN.test(parsed.hostname);
}

export function isSameOriginManifestPath(manifestPath) {
  if (typeof manifestPath !== 'string' || !manifestPath) return false;
  if (!manifestPath.startsWith('/') || manifestPath.startsWith('//')) return false;
  try {
    return new URL(manifestPath, window.location.origin).origin === window.location.origin;
  } catch {
    return false;
  }
}

function isPathMatch(path, href) {
  if (path.includes('*')) {
    const regex = new RegExp(path.replace(/\*/g, '[a-zA-Z]{1}'));
    return regex.test(href);
  }
  return href.includes(path);
}

export function hasLanguageLinks(area, paths = LANGUAGE_BASED_PATHS) {
  if (!area) return false;
  const links = area.querySelectorAll('a');
  return Array.from(links).some((link) => {
    const { href } = link;
    if (!href) return false;
    return paths.some((path) => isPathMatch(path, href));
  });
}

export async function loadLanguageConfig() {
  if (langConfig) return langConfig;

  try {
    const response = await fetch(`${getFederatedContentRoot()}/federal/assets/data/languages-config.json`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const configJson = await response.json();

    langConfig = {
      localeToLanguageMap: configJson['locale-to-language-map']?.data,
      siteLanguages: configJson['site-languages']?.data?.map((site) => ({
        ...site,
        pathMatches: parseList(site.pathMatches),
        languages: parseList(site.languages),
      })),
      nativeToEnglishMapping: configJson['langmap-native-to-en']?.data || [],
    };

    return langConfig;
  } catch (e) {
    window.lana?.log(`Failed to load language-config.json: ${e}`, {
      tags: 'utils',
      severity: 'error',
    });
  }

  return {};
}

let fedsPlaceholderConfig;
export const getFedsPlaceholderConfig = ({ useCache = true } = {}) => {
  if (useCache && fedsPlaceholderConfig) return fedsPlaceholderConfig;

  const { locale, placeholders } = getConfig();
  const libOrigin = getFederatedContentRoot();

  fedsPlaceholderConfig = {
    locale: {
      ...locale,
      contentRoot: `${libOrigin}${locale.prefix}/federal/globalnav`,
    },
    placeholders,
  };

  return fedsPlaceholderConfig;
};

/**
 * TODO: This method will be deprecated and removed in a future version.
 * @see https://jira.corp.adobe.com/browse/MWPW-173470
 * @see https://jira.corp.adobe.com/browse/MWPW-174411
*/
export const shouldAllowKrTrial = (link, localePrefix) => {
  const allowKrTrialHash = '#_allow-kr-trial';
  const hasAllowKrTrial = link.href?.includes(allowKrTrialHash);
  if (hasAllowKrTrial) {
    link.setAttribute('data-allow-kr-free-trial', 'true');
    link.href = link.href.replace(allowKrTrialHash, '');
    const modalHash = link.getAttribute('data-modal-hash');
    if (modalHash) link.setAttribute('data-modal-hash', modalHash.replace(allowKrTrialHash, ''));
  }
  return localePrefix === '/kr' && hasAllowKrTrial;
};

const KR_CTA_ALLOWLIST = ['무료 앱 다운로드'];
const KR_CTA_BLOCKLIST = ['free-trial', 'free trial', '무료 체험판', '무료 체험하기', '{{try-for-free}}', '무료', 'free'];

const matchesKrTrialCopy = (link) => {
  const text = link.textContent?.toLowerCase().replace(/\s+/g, ' ').trim() ?? '';
  if (KR_CTA_ALLOWLIST.some((pattern) => text.includes(pattern.toLowerCase()))) return false;
  return KR_CTA_BLOCKLIST.some((pattern) => text.includes(pattern.toLowerCase()));
};

/**
 * TODO: This method will be deprecated and removed in a future version.
 * @see https://jira.corp.adobe.com/browse/MWPW-173470
 * @see https://jira.corp.adobe.com/browse/MWPW-174411
*/
export const shouldBlockFreeTrialLinks = (link) => {
  const localePrefix = getConfig()?.locale?.prefix;
  const hasAllowKrTrialMeta = getMetadata('allow-kr-free-trial') === 'on';
  const hasAllowAttribute = link.getAttribute('data-allow-kr-free-trial') === 'true';
  if (hasAllowKrTrialMeta
    || hasAllowAttribute
    || shouldAllowKrTrial(link, localePrefix)
    || localePrefix !== '/kr'
    || (!link.dataset?.modalPath?.includes('/kr/cc-shared/fragments/trial-modals')
      && !matchesKrTrialCopy(link))) {
    return false;
  }

  const parent = link.parentElement;
  const elementToRemove = (parent?.tagName === 'STRONG' || parent?.tagName === 'EM') && parent?.children?.length === 1 ? parent : link;
  elementToRemove.remove();
  return true;
};

export function isInTextNode(node) {
  return (node.parentElement.childNodes.length > 1 && node.parentElement.firstChild.tagName === 'A') || node.parentElement.firstChild.nodeType === Node.TEXT_NODE;
}

export function lingoActive() {
  const langFirst = (PAGE_URL.searchParams.get('langfirst') || getMetadata('langfirst'))?.toLowerCase();
  return ['true', 'on'].includes(langFirst);
}

export function mepLingoSkipQI() {
  const skip = (PAGE_URL.searchParams.get('mep-lingo-skip-qi') || getMetadata('mep-lingo-skip-qi'))?.toLowerCase();
  return lingoActive() && ['true', 'on'].includes(skip);
}

export function createTag(tag, attributes, html, options = {}) {
  const el = document.createElement(tag);
  if (html) {
    if (html.nodeType === Node.ELEMENT_NODE
      || html instanceof SVGElement
      || html instanceof DocumentFragment) {
      el.append(html);
    } else if (Array.isArray(html)) {
      el.append(...html);
    } else {
      el.insertAdjacentHTML('beforeend', html);
    }
  }
  if (attributes) {
    Object.entries(attributes).forEach(([key, val]) => {
      el.setAttribute(key, val);
    });
  }
  options.parent?.append(el);
  return el;
}

function getExtension(path) {
  const pageName = path.split('/').pop();
  return pageName.includes('.') ? pageName.split('.').pop() : '';
}

function getPrefixBySite(locale, url, relative) {
  let { prefix } = locale;
  // eslint-disable-next-line max-len
  const site = langConfig?.siteLanguages?.find((s) => s.pathMatches.some((d) => isPathMatch(d, url.href)));
  const localeSiteWithLanguageTarget = !locale.language && site && langConfig?.localeToLanguageMap;
  const languageSiteWithLocaleTarget = locale.language && !relative && !site?.languages.some((l) => (l === DEFAULT_LANG ? '' : `/${l}`) === prefix);
  if (localeSiteWithLanguageTarget) {
    const mappedLanguageFromPrefix = langConfig?.localeToLanguageMap?.find((m) => `${m.locale === '' ? '' : '/'}${m.locale}` === prefix);
    const languageInUseBySite = site.languages.find((l) => `${l}` === mappedLanguageFromPrefix.languagePath);
    if (languageInUseBySite) {
      prefix = languageInUseBySite === DEFAULT_LANG ? '' : `/${languageInUseBySite}`;
    }
  }
  if (languageSiteWithLocaleTarget) {
    const mappedLocaleFromLanguage = langConfig?.localeToLanguageMap?.find((m) => `/${m.languagePath}` === prefix);
    prefix = mappedLocaleFromLanguage ? `${mappedLocaleFromLanguage.locale === '' ? '' : '/'}${mappedLocaleFromLanguage.locale}` : prefix;
  }

  return prefix;
}

function isLocalizedPath(path, locales) {
  const langstorePath = path.startsWith(`/${LANGSTORE}`);
  const isMerchLink = path === '/tools/ost';
  const previewPath = path.startsWith(`/${PREVIEW}`);
  const anyTypeOfLocaleOrLanguagePath = langConfig?.localeToLanguageMap
    && (langConfig.localeToLanguageMap.some((l) => l.locale !== '' && (path.startsWith(`/${l.locale}/`) || path === `/${l.locale}`))
      || (langConfig.localeToLanguageMap.some((l) => path.startsWith(`/${l.languagePath}/`) || path === `/${l.languagePath}`)));
  const legacyLocalePath = locales && Object.keys(locales).some((loc) => loc !== '' && (path.startsWith(`/${loc}/`)
    || path.endsWith(`/${loc}`)));
  return langstorePath
    || isMerchLink
    || previewPath
    || anyTypeOfLocaleOrLanguagePath
    || legacyLocalePath;
}

function processQueryIndexMap(link, domain, fetchOptions = {}) {
  const result = {
    pathsRequest: null,
    requestResolved: false,
    domains: [domain],
  };

  result.pathsRequest = fetch(`${link}?limit=30000`, fetchOptions)
    .then((response) => {
      if (!response.ok) {
        window.lana?.log(`Query index not available (${response.status}): ${link}`, {
          tags: 'utils',
          severity: response.status === 404 ? 'info' : 'error',
        });
        return { data: [] };
      }
      return response.json();
    })
    .then((json) => json.data?.map((d) => (d.path ?? d.Path)?.replace(/\.html$/, '')) ?? [])
    .catch((error) => {
      window.lana?.log(`Failed to load query index: ${link} | ${error}`, {
        tags: 'utils',
        severity: 'error',
      });
      return [];
    })
    .finally(() => {
      result.requestResolved = true;
    });

  return result;
}
const getDomainLingo = (path) => path?.split('/*')[0];

export function resolveCrossSiteIndex(
  { queryIndexWebPath, stageHost },
  prefix,
  suffix,
  currentHost,
) {
  const prodHost = getDomainLingo(queryIndexWebPath);
  let host = prodHost;
  let sfx = '';

  if (/\.stage\.adobe\.com$/.test(currentHost) && stageHost) {
    host = stageHost;
    sfx = suffix;
  }

  const path = queryIndexWebPath.slice(prodHost.length)
    .replace('/*', prefix)
    .replace(/\/query-index\.json$/, `/query-index${sfx}.json`);
  return { url: `https://${host}${path}`, host };
}

async function loadQueryIndexes(prefix, links = []) {
  const config = getConfig();
  const suffix = config.env?.name === 'prod' || window.location.host.includes(`${SLD}.live`) ? '' : '-preview';

  if (links.length && links.some((l) => l.includes('/federal/')) && !queryIndexes.federal) {
    const fedRoot = getFederatedContentRoot();
    queryIndexes.federal = processQueryIndexMap(
      `${fedRoot}${prefix}/federal/assets/lingo/query-index${suffix}.json`,
      fedRoot.replace('https://', ''),
    );
    queryIndexes.federal.domains.push(window.location.hostname);
  }
  if (lingoSiteMapping || isLoadingQueryIndexes) return;
  isLoadingQueryIndexes = true;

  const origin = config.origin || window.location.origin;
  const contentRoot = config.contentRoot ?? '';
  const siteId = config.uniqueSiteId ?? '';
  const host = window.location.hostname;
  const indexUrl = (pfx, sfx = suffix) => `${origin}${pfx}${contentRoot}/assets/lingo/query-index${sfx}.json`;

  const primaryUrl = indexUrl(prefix);
  queryIndexes[siteId] = processQueryIndexMap(primaryUrl, host);

  const { base: localeBase, prefix: localePrefix } = config.locale;
  let basePfx = localePrefix ?? '';
  if (localeBase !== undefined) basePfx = localeBase ? `/${localeBase}` : '';
  const baseUrl = indexUrl(basePfx, '');
  baseQueryIndex = primaryUrl === baseUrl
    ? queryIndexes[siteId]
    : processQueryIndexMap(baseUrl, host);

  Promise.all([queryIndexes[siteId]?.pathsRequest, baseQueryIndex?.pathsRequest].filter(Boolean))
    .then(() => window.dispatchEvent(new CustomEvent(MILO_EVENTS.QUERY_INDEX_PRIMARY_LOADED)));

  lingoSiteMapping = (async () => {
    try {
      const resp = await fetch(`${getFederatedContentRoot()}/federal/assets/data/lingo-site-mapping.json`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = await resp.json();
      siteQueryIndexMapLingo = json['site-query-index-map']?.data ?? [];
      const localesData = json['site-locales']?.data ?? [];

      const existingDomain = getDomainLingo(
        siteQueryIndexMapLingo.find((d) => d.uniqueSiteId === siteId)?.queryIndexWebPath,
      );
      if (existingDomain) {
        [queryIndexes[siteId], baseQueryIndex].forEach((qi) => {
          if (qi && !qi.domains.includes(existingDomain)) qi.domains.push(existingDomain);
        });
      }

      const crossSiteEntries = siteQueryIndexMapLingo
        .filter((d) => d.uniqueSiteId !== siteId
          && config.prodDomains?.includes(getDomainLingo(d.queryIndexWebPath)))
        .filter(({ uniqueSiteId: uid }) => localesData
          .some((s) => s.uniqueSiteId === uid && parseList(s.regionalSites).includes(prefix)));

      const startCrossSiteIndex = (entry, fetchOptions = {}) => {
        const { uniqueSiteId: uid, queryIndexWebPath, stageHost } = entry;
        const prodDomain = getDomainLingo(queryIndexWebPath);
        const { url, host: envHost } = resolveCrossSiteIndex(
          { queryIndexWebPath, stageHost },
          prefix,
          suffix,
          window.location.hostname,
        );
        queryIndexes[uid] = processQueryIndexMap(url, prodDomain, fetchOptions);
        if (envHost !== prodDomain) queryIndexes[uid].domains.push(envHost);
      };

      const priorityEntries = crossSiteEntries.filter((d) => d.fetchPriority === 'yes');
      priorityEntries.forEach((d) => startCrossSiteIndex(d));

      await Promise.all([
        queryIndexes[siteId]?.pathsRequest,
        baseQueryIndex?.pathsRequest,
        ...priorityEntries.map((d) => queryIndexes[d.uniqueSiteId]?.pathsRequest),
      ].filter(Boolean));

      crossSiteEntries
        .filter((d) => d.fetchPriority !== 'yes')
        .forEach((d) => startCrossSiteIndex(d, { priority: 'low' }));
    } catch (e) {
      window.lana?.log(`Failed to load lingo-site-mapping.json: ${e}`, { tags: 'utils', severity: 'error' });
    } finally {
      lingoSiteMappingLoaded = true;
    }
  })();

  const lingoImport = import('./lingo.js').then((mod) => { lingoModule = mod; });

  lingoSiteMapping.then(() => Promise.all([
    ...Object.values(queryIndexes).map((q) => q.pathsRequest).filter(Boolean),
    lingoImport,
  ])).then(() => {
    queryIndexesAllLoaded = true;
    window.dispatchEvent(new CustomEvent(MILO_EVENTS.QUERY_INDEX_ALL_LOADED));
  });
}

function attachLingoPendingListener(a, hostname, rawPath, basePrefix, regionalPrefix, isBasePage) {
  let primaryHandler;
  let allHandler;
  let cleaned = false;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    window.removeEventListener(MILO_EVENTS.QUERY_INDEX_PRIMARY_LOADED, primaryHandler);
    window.removeEventListener(MILO_EVENTS.QUERY_INDEX_ALL_LOADED, allHandler);
  };

  const handle = (isFinal) => {
    if (!a.isConnected) { cleanup(); return; }
    (lingoModule ? Promise.resolve(lingoModule) : import('./lingo.js'))
      .then((mod) => mod.tryLocalizeLink(
        a,
        hostname,
        rawPath,
        basePrefix,
        regionalPrefix,
        isBasePage,
        Object.values(queryIndexes),
        baseQueryIndex,
        isFinal,
      ))
      .then((done) => { if (done) cleanup(); })
      .catch(() => { if (isFinal) cleanup(); });
  };

  primaryHandler = () => handle(false);
  allHandler = () => handle(true);

  if (queryIndexesAllLoaded) {
    handle(true);
  } else {
    window.addEventListener(MILO_EVENTS.QUERY_INDEX_PRIMARY_LOADED, primaryHandler);
    window.addEventListener(MILO_EVENTS.QUERY_INDEX_ALL_LOADED, allHandler);
    if (lingoSiteMapping) {
      lingoSiteMapping.then(() => {
        if (cleaned || !a.isConnected) return;
        const hasIndex = Object.values(queryIndexes)
          .some((q) => q.domains.includes(hostname));
        if (!hasIndex) {
          if (!isBasePage && regionalPrefix !== basePrefix) {
            const { origin, search, hash } = new URL(a.href);
            a.href = `${origin}${regionalPrefix}${rawPath}${search}${hash}`;
          }
          cleanup();
        }
      });
    }
  }
}

function localizeLinkCore(
  href,
  originHostName,
  overrideDomain,
  useAsync,
  { overridePrefix = null, overrideBase = null, aTag = null } = {},
) {
  try {
    const url = new URL(href);
    const relative = url.hostname === originHostName;
    const processedHref = relative ? href.replace(url.origin, '') : href;
    if (url.hash.includes('#_dnt')) return processedHref.replace('#_dnt', '');
    const path = url.pathname;
    const extension = getExtension(path);
    if (!['', 'html', 'json'].includes(extension)) return processedHref;
    const { locale, locales, languages, prodDomains, uniqueSiteId } = getConfig();
    if (!locale || !(locales || languages)) return processedHref;
    const isLocalizable = relative
      || (url.hostname && prodDomains?.includes(url.hostname))
      || overrideDomain
      || (url.hostname && getFederatedContentRoot().includes(url.hostname));
    if (!isLocalizable || isLocalizedPath(path, locales)) return processedHref;

    const isFragment = path.includes('/fragments/');
    const isMepLingoFragment = isFragment && aTag?.dataset.mepLingo === 'true';
    const prefix = overridePrefix ?? getPrefixBySite(locale, url, relative);
    const buildUrl = (pfx) => {
      const urlPath = `${pfx}${path}${url.search}${url.hash}`;
      return relative ? urlPath : `${url.origin}${urlPath}`;
    };

    const isLingoPage = locale.base !== undefined || hasLingoRegions(locale);
    const isLcpSection = aTag?.closest('.section')?.dataset.idx === '0';
    const siteId = uniqueSiteId ?? '';
    const qiResolved = queryIndexes[siteId]?.requestResolved;
    const skipQueryIndex = isMepLingoFragment
        && (mepLingoSkipQI() || (isLcpSection && !qiResolved));
    const enterAsync = useAsync && aTag && extension !== 'json' && !skipQueryIndex
      && lingoActive() && isLingoPage
      && (!isFragment || (isMepLingoFragment && hasLingoRegions(locale)));

    if (enterAsync) {
      return (async () => {
        loadQueryIndexes(prefix, [href]);
        const base = overrideBase ?? locale.base;
        const basePrefix = base === '' ? '' : `/${base}`;

        if (isMepLingoFragment) {
          if (!(queryIndexes[siteId]?.requestResolved || lingoSiteMappingLoaded)) {
            await Promise.all([
              queryIndexes[siteId]?.pathsRequest,
              lingoSiteMapping,
            ].filter(Boolean));
          }
          if (!lingoModule) lingoModule = await import('./lingo.js');
        }

        const matchingIndexes = Object.values(queryIndexes)
          .filter((q) => q.domains.includes(url.hostname)
            && (isMepLingoFragment || q.requestResolved));
        const needsListener = !isMepLingoFragment && !queryIndexesAllLoaded;

        const domainInSiteMap = !lingoSiteMappingLoaded
          || Object.values(queryIndexes).some((q) => q.domains.includes(url.hostname));
        const isBasePage = hasLingoRegions(locale);

        let resolvedPrefix = basePrefix;
        if (lingoModule) {
          resolvedPrefix = await lingoModule.resolveLingoPrefix(
            path,
            prefix,
            basePrefix,
            url.hostname,
            matchingIndexes,
            baseQueryIndex,
            aTag,
            { isMepLingo: isMepLingoFragment, domainInSiteMap, isBasePage },
          );
        }

        if (needsListener && resolvedPrefix === basePrefix) {
          attachLingoPendingListener(aTag, url.hostname, path, basePrefix, prefix, isBasePage);
        }

        return buildUrl(resolvedPrefix);
      })();
    }

    if (skipQueryIndex && aTag) aTag.dataset.mepLingoSkippedQI = 'true';
    return buildUrl(prefix);
  } catch (error) {
    return href;
  }
}

function setCountry() {
  const country = window.performance?.getEntriesByType('navigation')?.[0]?.serverTiming
    ?.find((timing) => timing?.name === 'geo')?.description?.toLowerCase();
  if (!country) return;
  sessionStorage.setItem('akamai', country);
  sessionStorage.setItem('feds_location', JSON.stringify({ country: country.toUpperCase() }));
}

export async function getCountry(skipFallback = false, searchParams = PAGE_URL.searchParams) {
  if (isBot()) return null;

  const validate = (v) => (typeof v === 'string' && /^[a-zA-Z]{2,6}$/.test(v) ? v : null);
  const country = validate(searchParams.get('country'))
    || validate(searchParams.get('akamaiLocale'))
    || sessionStorage.getItem('akamai');
  if (country || skipFallback) return country?.toLowerCase();

  try {
    const { getAkamaiCode } = await import('./geo.js');
    return await getAkamaiCode();
  } catch (error) {
    window.lana?.log(`Error getting Akamai code: ${error}`, { severity: 'error' });
    return null;
  }
}

export const getCookie = (name) => document.cookie
  .split('; ')
  .find((row) => row.startsWith(`${name}=`))
  ?.split('=')[1];

export function normCountryCode(country) {
  if (country == null || typeof country !== 'string') return undefined;
  const lower = country.toLowerCase();
  return lower === 'uk' ? 'gb' : lower.split('_')[0];
}

export function isMasImsLoginEnabled() {
  const queryParam = new URLSearchParams(window.location.search).get('mas-ims-login');
  const metaValue = getMetadata('mas-ims-login');
  const imsLogin = queryParam ?? metaValue;
  return imsLogin?.toLowerCase() === 'on';
}

export function computeDetectedMarketCountry(
  search,
  cookieCountry,
  countryFromGeo,
  coFromIMS,
  imsLoginEnabled,
) {
  const params = new URLSearchParams(search);
  const countryParam = normCountryCode(params.get('country'));
  const akamaiParam = normCountryCode(params.get('akamaiLocale'));
  const geoCountry = normCountryCode(countryFromGeo);
  const imsCountry = imsLoginEnabled ? normCountryCode(coFromIMS) : undefined;
  return countryParam || akamaiParam || cookieCountry || imsCountry || geoCountry;
}

export async function resolveDetectedMarketCountry() {
  if (isBot()) return null;
  const cookieMarket = getCookie('country');
  const coFromIMS = getCookie('ims_country_code');
  const countryFromGeo = await getCountry();
  return computeDetectedMarketCountry(
    window.location.search,
    cookieMarket,
    countryFromGeo,
    coFromIMS,
    isMasImsLoginEnabled(),
  );
}

export async function getLingoRegion({ useGeoLocation = false } = {}) {
  if (!lingoActive()) return null;
  const config = getConfig();
  const { locale } = config || {};
  const { regions } = locale || {};

  if (!hasLingoRegions(locale)) return null;

  const country = useGeoLocation
    ? normCountryCode(await getCountry())
    : (await resolveDetectedMarketCountry())?.toLowerCase();
  if (!country) return null;

  const localeKey = locale.prefix === '' ? 'en' : locale.prefix.replace('/', '');

  let regionKey = Object.keys(regions).find(
    (key) => key === country || key === `${country}_${localeKey}`,
  ) ?? Object.keys(regions).find((key) => regions[key].region === country);

  if (!regionKey && config.mepLingoCountryToRegion) {
    regionKey = Object.entries(config.mepLingoCountryToRegion).find(
      ([key, countries]) => Array.isArray(countries) && countries.includes(country) && regions[key],
    )?.[0];
  }

  return regionKey ? regions[regionKey] : null;
}

export async function getGeoLocalePrefix() {
  const region = await getLingoRegion();
  return region?.prefix ?? null;
}

let mepLingoModulePreloaded = false;

function preloadMepLingoModule() {
  if (mepLingoModulePreloaded) return;
  mepLingoModulePreloaded = true;
  import('../features/mep/lingo.js');
}

function detectMepLingoSwap(a) {
  if (!a) return;
  const isInsertHash = a.href.includes('#_mep-lingo-insert');
  const isRemoveHash = !isInsertHash && a.href.includes('#_mep-lingo-remove');
  const isRegularHash = !isInsertHash && !isRemoveHash && a.href.includes('#_mep-lingo');

  if (isInsertHash || isRemoveHash || isRegularHash) {
    let hashToRemove = '#_mep-lingo';
    if (isInsertHash) hashToRemove = '#_mep-lingo-insert';
    if (isRemoveHash) hashToRemove = '#_mep-lingo-remove';

    a.dataset.mepLingo = 'true';
    if (isInsertHash) a.dataset.mepLingoInsert = 'true';
    if (isRemoveHash) a.dataset.mepLingoRemove = 'true';
    a.dataset.originalHref = a.href.replace(hashToRemove, '');
    a.href = a.href.replace(hashToRemove, '');
    if (lingoActive()) preloadMepLingoModule();
    if (isInsertHash || isRemoveHash) return;
  }
  const row = a.closest('.section > div > div');
  const firstCellText = row?.children[0]?.textContent?.toLowerCase().trim();

  if (firstCellText === 'mep-lingo') {
    a.dataset.mepLingo = 'true';
    a.dataset.originalHref = a.href;
    if (lingoActive()) preloadMepLingoModule();
    const swapBlock = a.closest('.section > div[class]');
    if (a.closest('.section-metadata')) {
      a.dataset.mepLingoSectionSwap = 'true';
    } else if (swapBlock) {
      const [blockName] = swapBlock.classList;
      a.dataset.mepLingoBlockSwap = blockName;

      if (blockName === 'mep-lingo') {
        if (swapBlock.classList.contains('insert')) {
          a.dataset.mepLingoInsert = 'true';
        } else if (swapBlock.classList.contains('remove')) {
          a.dataset.mepLingoRemove = 'true';
        }
      }
    }
  }
}

export async function localizeLinkAsync(
  href,
  originHostName = window.location.hostname,
  overrideDomain = false,
  aTag = null,
) {
  if (!href) return href;

  detectMepLingoSwap(aTag);
  const effectiveHref = href.replace(/#_mep-lingo(-insert|-remove)?/g, '');
  const isMepLingoLink = aTag?.dataset?.mepLingo
    || aTag?.dataset?.mepLingoSectionSwap
    || aTag?.dataset?.mepLingoBlockSwap;

  const { locale } = getConfig() || {};
  const isBasePage = hasLingoRegions(locale);
  const needsOverride = lingoActive()
    && (isMepLingoLink || isBasePage || locale?.base !== undefined);

  let prefix = null;
  let base = null;
  if (needsOverride) {
    const isFragment = effectiveHref.includes('/fragments/');
    if (isBasePage) {
      const isRegularFragment = isFragment && !isMepLingoLink;
      prefix = (aTag && !isRegularFragment) ? await getGeoLocalePrefix() : (locale?.prefix ?? '');
      base = locale?.prefix?.replace('/', '') ?? '';
    } else {
      const basePrefix = locale?.base === '' ? '' : `/${locale?.base}`;
      prefix = (isFragment || aTag) ? (locale?.prefix || null) : basePrefix;
      base = locale?.base ?? '';
    }
  }

  return localizeLinkCore(
    effectiveHref,
    originHostName,
    overrideDomain,
    true,
    { overridePrefix: prefix, overrideBase: base, aTag },
  );
}

// this method is deprecated - use localizeLinkAsync instead
export function localizeLink(
  href,
  originHostName = window.location.hostname,
  overrideDomain = false,
) {
  return localizeLinkCore(href, originHostName, overrideDomain, false, {});
}

export function loadLink(href, {
  id, as, callback, crossorigin, rel, fetchpriority,
} = {}) {
  const selector = rel === 'stylesheet'
    ? `link[href="${href}"][rel="stylesheet"]`
    : `link[href="${href}"]`;
  let link = document.head.querySelector(selector);
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', rel);
    if (id) link.setAttribute('id', id);
    if (as) link.setAttribute('as', as);
    if (crossorigin) link.setAttribute('crossorigin', crossorigin);
    if (fetchpriority) link.setAttribute('fetchpriority', fetchpriority);
    link.setAttribute('href', href);
    if (callback) {
      link.onload = (e) => callback(e.type);
      link.onerror = (e) => callback(e.type);
    }
    document.head.appendChild(link);
  } else if (callback) {
    callback('noop');
  }
  return link;
}

export function loadStyle(href, callback) {
  return loadLink(href, { rel: 'stylesheet', callback });
}

export function appendHtmlToCanonicalUrl() {
  const { useDotHtml } = getConfig();
  if (!useDotHtml) return;
  const canonEl = document.head.querySelector('link[rel="canonical"]');
  if (!canonEl) return;
  const canonUrl = new URL(canonEl.href);
  if (canonUrl.pathname.endsWith('/') || canonUrl.pathname.endsWith('.html')) return;
  const pagePath = PAGE_URL.pathname.replace('.html', '');
  if (pagePath !== canonUrl.pathname) return;
  canonEl.setAttribute('href', `${canonEl.href}.html`);
}

export function appendSuffixToTitles() {
  const appendage = getMetadata('title-append');
  if (!appendage) return;
  document.title = `${document.title} ${appendage}`;
  const ogTitleEl = document.querySelector('meta[property="og:title"]');
  if (ogTitleEl) ogTitleEl.setAttribute('content', document.title);
  const twitterTitleEl = document.querySelector('meta[name="twitter:title"]');
  if (twitterTitleEl) twitterTitleEl.setAttribute('content', document.title);
}

export function appendHtmlToLink(link) {
  const { useDotHtml } = getConfig();
  if (!useDotHtml) return;
  const href = link.getAttribute('href');
  if (!href?.length || href.includes('#_nohtml')) return;

  const { autoBlocks = [], htmlExclude = [] } = getConfig();

  const HAS_EXTENSION = /\..*$/;
  let url = { pathname: href };

  try { url = new URL(href, PAGE_URL); } catch (e) { /* do nothing */ }

  if (!(href.startsWith('/') || href.startsWith(PAGE_URL.origin))
    || url.pathname?.endsWith('/')
    || href === PAGE_URL.origin
    || HAS_EXTENSION.test(href.split('/').pop())
    || htmlExclude?.some((excludeRe) => excludeRe.test(href))) {
    return;
  }

  const relativeAutoBlocks = autoBlocks
    .map((b) => Object.values(b)[0])
    .filter((b) => b.startsWith('/'));
  const isAutoblockLink = relativeAutoBlocks.some((block) => href.includes(block));
  if (isAutoblockLink) return;

  try {
    const linkUrl = new URL(href.startsWith('http') ? href : `${PAGE_URL.origin}${href}`);
    if (linkUrl.pathname && !linkUrl.pathname.endsWith('.html')) {
      linkUrl.pathname = `${linkUrl.pathname}.html`;
      link.setAttribute('href', href.startsWith('/')
        ? `${linkUrl.pathname}${linkUrl.search}${linkUrl.hash}`
        : linkUrl.href);
    }
  } catch (e) {
    window.lana?.log(`Error while attempting to append '.html' to ${link}: ${e}`, {
      tags: 'utils',
      severity: 'error',
    });
  }
}

export const loadScript = (url, type, { mode, id } = {}) => new Promise((resolve, reject) => {
  let script = document.querySelector(`head > script[src="${url}"]`);
  if (!script) {
    const { head } = document;
    script = document.createElement('script');
    script.setAttribute('src', url);
    if (id) script.setAttribute('id', id);
    if (type) {
      script.setAttribute('type', type);
    }
    if (['async', 'defer'].includes(mode)) script.setAttribute(mode, true);
    head.append(script);
  }

  if (script.dataset.loaded) {
    resolve(script);
    return;
  }

  const onScript = (event) => {
    script.removeEventListener('load', onScript);
    script.removeEventListener('error', onScript);

    if (event.type === 'error') {
      reject(new Error(`error loading script: ${script.src}`));
    } else if (event.type === 'load') {
      script.dataset.loaded = true;
      resolve(script);
    }
  };

  script.addEventListener('load', onScript);
  script.addEventListener('error', onScript);
});

export async function loadTemplate() {
  const template = getMetadata('template');
  if (!template) return;
  const name = template.toLowerCase().replace(/[^0-9a-z]/gi, '-');
  document.body.classList.add(name);
  const { miloLibs, codeRoot } = getConfig();
  let base = miloLibs && MILO_TEMPLATES.includes(name) ? miloLibs : codeRoot;
  if (getMetadata('foundation') === 'c2' && FORGE_TEMPLATES.includes(name)) base = `${miloLibs ?? codeRoot}/forge`;
  const styleLoaded = new Promise((resolve) => {
    loadStyle(`${base}/templates/${name}/${name}.css`, resolve);
  });
  const scriptLoaded = new Promise((resolve) => {
    (async () => {
      try {
        await import(`${base}/templates/${name}/${name}.js`);
      } catch (err) {
        console.log(`failed to load module for ${name}`, err);
      }
      resolve();
    })();
  });
  await Promise.all([styleLoaded, scriptLoaded]);
}

function getBlockData(block) {
  const name = block.classList[0];
  const { miloLibs, codeRoot, mep, externalLibs } = getConfig();
  const isC2Page = getMetadata('foundation') === 'c2';
  // Standalone block used outside foundation c2 pages, but still needs to be loaded from c2 folder
  const isC2GnavOverride = name === 'global-navigation' && getMetadata('gnav-foundation') === 'c2';
  const isC2FooterOverride = name === 'global-footer' && getMetadata('footer-foundation') === 'c2';
  const isC2OverrideBlock = isC2GnavOverride || isC2FooterOverride || name === 'email-collection-c2';
  const isC1Block = C1_BLOCKS.includes(name);
  const isC2Block = C2_BLOCKS.includes(name);
  const isForgeBlock = FORGE_BLOCKS.includes(name);
  const isAutoBlock = AUTO_BLOCKS.some((autoBlock) => autoBlock[name]);

  const PAGE_AGNOSTIC_BLOCKS = ['preflight', 'merch-offers'];
  const isPageAgnostic = PAGE_AGNOSTIC_BLOCKS.includes(name);
  if (isC2Page && isC1Block && !isC2Block && !isAutoBlock && !isPageAgnostic) {
    return { name, isInvalid: true };
  }

  let base = codeRoot;
  if (externalLibs) {
    try {
      const list = Array.isArray(externalLibs) ? externalLibs : [externalLibs];
      const match = list.find((lib) => {
        if (!lib || typeof lib !== 'object') return false;
        if (!Array.isArray(lib.blocks)) return false;
        if (!lib.base || typeof lib.base !== 'string') return false;

        return lib.blocks.includes(name);
      });
      if (match?.base) base = match.base;
    } catch (error) {
      window.lana?.log(`Invalid externalLibs configuration: ${error.message || error}`, {
        tags: 'utils',
        severity: 'error',
      });
    }
  }

  if (miloLibs && isC1Block && (!isC2Page || isAutoBlock || isPageAgnostic)) base = miloLibs;
  if ((isC2Page || isC2OverrideBlock) && isC2Block) base = `${miloLibs ?? base}/c2`;
  if (isC2Page && isForgeBlock) base = `${miloLibs ?? base}/forge`;

  let path = `${base}/blocks/${name}`;
  if (mep?.blocks?.[name]) path = mep.blocks[name];
  const blockPath = `${path}/${name}`;
  const hasStyles = AUTO_BLOCKS.find((ab) => Object.keys(ab).includes(name))?.styles ?? true;

  return { blockPath, name, hasStyles };
}

export async function loadBlock(block) {
  if (block.classList.contains('hide-block')) {
    block.remove();
    return null;
  }
  const { name, blockPath, hasStyles, isInvalid } = getBlockData(block);
  if (isInvalid) {
    block.dataset.failed = 'true';
    block.dataset.reason = `${name} is a C1 block and cannot be used on C2 pages`;
    return block;
  }
  const styleLoaded = hasStyles && new Promise((resolve) => {
    loadStyle(`${blockPath}.css`, resolve);
  });
  const scriptLoaded = new Promise((resolve) => {
    (async () => {
      try {
        const { default: init } = await import(`${blockPath}.js`);
        await init(block);
        block.dataset.blockStatus = 'loaded';
      } catch (err) {
        console.log(`Failed loading ${name}`, err);
        const config = getConfig();
        if (config.env.name !== 'prod') {
          const { showError } = await import('../blocks/fallback/fallback.js');
          showError(block, name);
        }
      }
      resolve();
    })();
  });

  await Promise.all([styleLoaded, scriptLoaded]);
  return block;
}

export function decorateSVG(a) {
  const { textContent, href } = a;
  if (!(textContent.includes('.svg') || href.includes('.svg'))) return a;
  try {
    // Mine for URL and alt text
    const splitText = textContent.split('|');
    const authoredUrl = new URL(splitText.shift().trim());
    const altText = splitText.join('|').trim();

    // Relative link checking
    const hrefUrl = a.href.startsWith('/')
      ? new URL(`${window.location.origin}${a.href}`)
      : new URL(a.href);

    const src = (authoredUrl.hostname.includes('.hlx.') || authoredUrl.hostname.includes('.aem.'))
      ? authoredUrl.pathname
      : authoredUrl;

    const img = createTag('img', { loading: 'lazy', src, alt: altText || '' });
    const pic = createTag('picture', null, img);

    if (altText) {
      const parentHeading = a.parentElement.closest('h1, h2, h3, h4, h5, h6');
      parentHeading?.appendChild(createTag('span', { class: 'hidden' }, altText));
    }

    if (authoredUrl.pathname === hrefUrl.pathname) {
      a.parentElement.replaceChild(pic, a);
      return pic;
    }
    a.textContent = '';
    a.append(pic);
    return a;
  } catch (e) {
    console.log('Failed to create SVG.', e.message);
    return a;
  }
}

export const isValidHtmlUrl = (url) => {
  const regex = /^https:\/\/[^\s]+$/;
  return regex.test(url);
};

export function decorateImageLinks(el) {
  const images = el.querySelectorAll('img[alt*="|"]');
  if (!images.length) return [];
  const imageVideoLinkPromises = [];
  [...images].forEach((img) => {
    const [source, alt, icon] = img.alt.split('|');
    try {
      if (!isValidHtmlUrl(source.trim())) return;
      const url = new URL(source.trim());
      const href = (url.hostname.includes('.aem.') || url.hostname.includes('.hlx.')) ? `${url.pathname}${url.search}${url.hash}` : url.href;
      img.alt = alt?.trim() || '';
      const pic = img.closest('picture');
      const picParent = pic.parentElement;
      if (href.includes('.mp4')) {
        const a = createTag('a', { href: url, 'data-video-poster': pic.outerHTML });
        a.innerHTML = url;
        pic.replaceWith(a);
      } else {
        const aTag = createTag('a', { href, class: 'image-link' });
        picParent.insertBefore(aTag, pic);
        if (icon) {
          imageVideoLinkPromises.push(
            import('./image-video-link.js')
              .then((mod) => mod.default(picParent, aTag, icon))
              .catch((e) => {
                window.lana?.log(`Failed to decorate image video link '${source.trim()}': ${e.message}`, { tags: 'utils', severity: 'error' });
              }),
          );
        } else {
          aTag.append(pic);
        }
      }
    } catch (e) {
      window.lana?.log(`Failed to decorate image link '${source.trim()}': ${e.message}`, { tags: 'utils', severity: 'error' });
    }
  });
  return imageVideoLinkPromises;
}

export function isTrustedAutoBlock(autoBlock, url) {
  if (!url.href.includes(autoBlock)) return false;
  const urlHostname = url.hostname.replace('www.', '');
  const locationHostname = window.location.hostname.replace('www.', '');
  return urlHostname === locationHostname
    || urlHostname.endsWith('.adobe.com')
    || urlHostname === 'adobe.com'
    || urlHostname === autoBlock
    || !!urlHostname.match(/\.(hlx|aem)\.(page|live)$/)
    || (autoBlock === '.pdf' && url.pathname.endsWith(autoBlock));
}

export function decorateAutoBlock(a) {
  const config = getConfig();
  let url;
  try {
    url = new URL(a.href);
  } catch (e) {
    window.lana?.log(`Cannot make URL from decorateAutoBlock - ${a?.href}: ${e.toString()}`, {
      tags: 'utils',
      severity: 'error',
    });
    return false;
  }

  if (a.hasAttribute('data-wcs-osi')) return false;

  return config.autoBlocks.find((candidate) => {
    const key = Object.keys(candidate)[0];
    if (!isTrustedAutoBlock(candidate[key], url)) return false;

    if (key === 'pdf-viewer' && !a.textContent.includes('.pdf')) {
      a.target = '_blank';
      return false;
    }

    const hasExtension = a.href.split('/').pop().includes('.');
    const mp4Match = a.textContent.match('media_.*.mp4');
    if (key === 'fragment' && (!hasExtension || mp4Match)) {
      if (a.href === window.location.href) {
        return false;
      }

      if (a.dataset.mepLingoSectionSwap || a.dataset.mepLingoBlockSwap) {
        a.dataset.mepLingo = 'true';
        a.className = `${key} link-block`;
        return true;
      }

      const isInlineFrag = url.hash.includes('#_inline');
      if (url.hash === '' || isInlineFrag) {
        const { parentElement } = a;
        const { nodeName, innerHTML } = parentElement;
        const noText = innerHTML === a.outerHTML;
        if (noText && nodeName === 'P') {
          const div = createTag('div', null, a);
          parentElement.parentElement.replaceChild(div, parentElement);
        }
      }

      // previewing a fragment page with mp4 video
      if (mp4Match) {
        a.className = 'video link-block';
        return false;
      }

      // Modals (exclude special fragment hashes)
      if (url.hash !== '' && !isInlineFrag && !url.hash.includes('#_replacecell')) {
        a.dataset.modalPath = url.pathname;
        a.dataset.modalHash = url.hash;
        a.href = url.hash;
        a.className = `modal link-block ${[...a.classList].join(' ')}`;
        if (url.hash.startsWith('#transcript')) {
          a.classList.add('video-transcript-source');
          import('../features/video-transcript/video-transcript.js');
        }
        return true;
      }
    }

    // slack uploaded mp4s
    if (key === 'video' && !a.textContent.match('media_.*.mp4')) {
      return false;
    }

    // Inline field links (mas.adobe.com/studio.html#...&field=...) render through the
    // lightweight merch block instead of merch-card-autoblock, keeping merch-card and its
    // dependencies out of the critical path when only a field is authored (e.g. in marquee).
    if (key === 'merch-card-autoblock' && url.hash.includes('field=')) {
      a.className = 'merch link-block';
      return true;
    }

    a.className = `${key} link-block`;
    return true;
  });
}

const decorateCopyLink = (a, evt) => {
  const userAgent = navigator.userAgent.toLowerCase();
  const isMobile = /android|iphone|mobile/.test(userAgent) && !/ipad/.test(userAgent);
  if (!isMobile || !navigator.share) {
    a.remove();
    return;
  }
  const link = a.href.replace(evt, '');
  const isConButton = ['EM', 'STRONG'].includes(a.parentElement.nodeName)
    || a.classList.contains('con-button');
  if (!isConButton) a.classList.add('static', 'copy-link');
  a.href = '';
  a.addEventListener('click', async (e) => {
    e.preventDefault();
    if (navigator.share) await navigator.share({ title: link, url: link });
  });
};

export function convertStageLinks({ anchors, config, hostname, href }) {
  const { env, stageDomainsMap, locale } = config;
  if (env?.name === 'prod' || !stageDomainsMap) return;
  const matchedRules = Object.entries(stageDomainsMap)
    .find(([domain]) => (new RegExp(domain)).test(href));
  if (!matchedRules) return;
  const [, domainsMap] = matchedRules;
  [...anchors].forEach((a) => {
    const hasLocalePrefix = a.pathname.startsWith(`${locale.prefix}/`);
    const noLocaleLink = hasLocalePrefix ? a.href.replace(`/${locale.prefix.replace(/^\//, '')}/`, '/') : a.href;
    const matchedDomain = Object.keys(domainsMap)
      .find((domain) => (new RegExp(domain)).test(noLocaleLink));
    if (!matchedDomain) return;
    const convertedLink = noLocaleLink.replace(
      new RegExp(matchedDomain),
      domainsMap[matchedDomain] === 'origin'
        ? `${matchedDomain.includes('https') ? 'https://' : ''}${hostname}`
        : domainsMap[matchedDomain],
    );
    const convertedUrl = new URL(convertedLink);
    convertedUrl.pathname = `${hasLocalePrefix ? locale.prefix : ''}${convertedUrl.pathname}`;
    a.href = convertedUrl.toString();
    if (/(\.page|\.live).*\.html(?=[?#]|$)/.test(a.href)) a.href = a.href.replace(/\.html(?=[?#]|$)/, '');
  });
}

function decorateLinkElement(a, config, hasDnt) {
  if (hasDnt) a.dataset.hasDnt = true;
  if (a.href.includes('http:')) a.setAttribute('data-http-link', 'true');
  decorateSVG(a);
  if (a.href.includes('#_blank')) {
    a.setAttribute('target', '_blank');
    a.href = a.href.replace('#_blank', '');
  }
  if (a.href.includes('#_alloy')) {
    import('../martech/alloy-links.js').then(({ default: processAlloyLink }) => {
      processAlloyLink(a);
    });
  }
  if (a.href.includes('#_nofollow')) {
    a.setAttribute('rel', 'nofollow');
    a.href = a.href.replace('#_nofollow', '');
  }
  if (a.href.includes('#_nohtml')) {
    a.href = a.href.replace('#_nohtml', '');
  }
  // Custom action links
  const loginEvent = '#_evt-login';
  if (a.href.includes(loginEvent)) {
    a.href = a.href.replace(loginEvent, '');
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const { signInContext } = config;
      window.adobeIMS?.signIn(signInContext);
    });
  }
  const copyEvent = '#_evt-copy';
  if (a.href.includes(copyEvent)) {
    decorateCopyLink(a, copyEvent);
  }
  const branchQuickLink = 'app.link';
  if (a.href.includes(branchQuickLink)) {
    (async () => {
      const { default: processQuickLink } = await import('../features/branch-quick-links/branch-quick-links.js');
      processQuickLink(a);
    })();
  }
  // Append aria-label
  const pipeRegex = /\s?\|([^|]*)$/;
  if (pipeRegex.test(a.textContent) && !/\.[a-z]+/i.test(a.textContent)) {
    const node = [...a.childNodes].reverse()[0];
    const ariaLabel = node.textContent.match(pipeRegex)?.[1];
    node.textContent = node.textContent.replace(pipeRegex, '');
    a.setAttribute('aria-label', (ariaLabel || '').trim());
  }
}

function processLinkDecoration(a, config, hasDnt) {
  decorateLinkElement(a, config, hasDnt);
  if (a.href.includes('#_dnb')) {
    a.href = a.href.replace('#_dnb', '');
    return null;
  }
  const autoBlock = decorateAutoBlock(a);
  return autoBlock ? a : null;
}

function setupLinksDecoration(el) {
  const config = getConfig();
  const imageVideoLinkPromises = decorateImageLinks(el);
  const anchors = el.getElementsByTagName('a');
  const { hostname, href } = window.location;
  return { config, anchors, hostname, href, imageVideoLinkPromises };
}

const decoratedLinks = new WeakSet();

export async function decorateLinksAsync(el) {
  const { config, anchors, hostname, href, imageVideoLinkPromises } = setupLinksDecoration(el);

  const linksPromises = [...anchors].map(async (a) => {
    if (decoratedLinks.has(a)) {
      return a.classList.contains('link-block') ? a : null;
    }
    if (a.href.startsWith('https://#')) a.href = a.href.replace('https://', '');
    appendHtmlToLink(a);
    const hasDnt = a.href.includes('#_dnt');
    if (!a.dataset.hasDnt) {
      a.href = await localizeLinkAsync(
        a.href,
        window.location.hostname,
        false,
        a,
      );
    }
    decoratedLinks.add(a);
    return processLinkDecoration(a, config, hasDnt);
  });

  const links = (await Promise.all(linksPromises)).filter(Boolean);
  if (imageVideoLinkPromises?.length) await Promise.all(imageVideoLinkPromises);
  convertStageLinks({ anchors, config, hostname, href });
  return links;
}

// this method is deprecated - use decorateLinksAsync instead
export function decorateLinks(el) {
  const { config, anchors, hostname, href } = setupLinksDecoration(el);

  const links = [...anchors].reduce((rdx, a) => {
    if (a.href.startsWith('https://#')) a.href = a.href.replace('https://', '');
    appendHtmlToLink(a);
    const hasDnt = a.href.includes('#_dnt');
    if (!a.dataset?.hasDnt) a.href = localizeLink(a.href);
    const result = processLinkDecoration(a, config, hasDnt);
    if (result) rdx.push(result);
    return rdx;
  }, []);

  convertStageLinks({ anchors, config, hostname, href });
  return links;
}

function decorateContent(el) {
  const children = [el];
  let child = el;
  while (child) {
    child = child.nextElementSibling;
    if (child && child.nodeName !== 'DIV') {
      children.push(child);
    } else {
      break;
    }
  }
  const block = document.createElement('div');
  block.className = 'content';
  block.append(...children);
  block.dataset.block = '';
  return block;
}

function decorateDefaults(el) {
  const firstChild = ':scope > *:not(div):first-child';
  const afterBlock = ':scope > div + *:not(div)';
  const children = el.querySelectorAll(`${firstChild}, ${afterBlock}`);
  children.forEach((child) => {
    const prev = child.previousElementSibling;
    const content = decorateContent(child);
    if (prev) {
      prev.insertAdjacentElement('afterend', content);
    } else {
      el.insertAdjacentElement('afterbegin', content);
    }
  });
}

export async function getGnavSource() {
  const { locale } = getConfig();
  let url = getMetadata('gnav-source') || `${locale?.contentRoot ?? window.location.origin}/gnav`;
  if (getMetadata('dynamic-nav')) {
    const { default: dynamicNav } = await import('../features/dynamic-navigation/dynamic-navigation.js');
    url = dynamicNav(url);
  }
  return url;
}

export function isLocalNav() {
  const { locale = {} } = getConfig();
  const gnavSource = getMetadata('gnav-source') || `${locale?.contentRoot ?? window.location.origin}/gnav`;
  let newNavEnabled = new URLSearchParams(window.location.search).get('newNav');
  newNavEnabled = newNavEnabled ? newNavEnabled !== 'false' : getMetadata('mobile-gnav-v2') !== 'off';
  return gnavSource.split('/').pop().startsWith('localnav-') && newNavEnabled;
}

export function isC2GnavOnC1Host() {
  return getMetadata('foundation') !== 'c2' && getMetadata('gnav-foundation') === 'c2';
}

const DEFAULT_COMPACT_OVERFLOW_MAX = 1315;

export function reserveCompactOverflow(header) {
  const meta = getMetadata('gnav-compact-overflow');
  if (!meta || meta === 'off') return;
  const parsed = Number.parseInt(meta, 10);
  const maxWidth = Number.isFinite(parsed) ? parsed : DEFAULT_COMPACT_OVERFLOW_MAX;
  const mq = window.matchMedia(`(min-width: 1024px) and (max-width: ${maxWidth}px)`);
  header.classList.toggle('c2-reserve-compact', mq.matches);
  if (header.dataset.compactOverflowBound) return;
  header.dataset.compactOverflowBound = 'true';
  mq.addEventListener('change', () => header.classList.toggle('c2-reserve-compact', mq.matches));
}

function syncC2GnavHost(header) {
  const isHost = header.classList[0] === 'global-navigation' && isC2GnavOnC1Host();
  header.classList.toggle('c2-gnav-c1-host', isHost);
  if (isHost) reserveCompactOverflow(header);
}

async function decorateHeader() {
  const breadcrumbs = document.querySelector('.breadcrumbs');
  breadcrumbs?.remove();
  const header = document.querySelector('header');
  if (!header) return;
  const headerMeta = getMetadata('header');
  if (headerMeta === 'off') {
    document.body.classList.add('nav-off');
    header.remove();
    return;
  }
  header.className = headerMeta || 'global-navigation';
  syncC2GnavHost(header);
  const metadataConfig = getMetadata('breadcrumbs')?.toLowerCase()
    || getConfig().breadcrumbs;
  if (metadataConfig === 'off') return;
  const baseBreadcrumbs = getMetadata('breadcrumbs-base')?.length;

  const autoBreadcrumbs = getMetadata('breadcrumbs-from-url') === 'on';
  const wantsBreadcrumbs = baseBreadcrumbs || breadcrumbs || autoBreadcrumbs;
  let dynamicNavActive = false;
  if (wantsBreadcrumbs && getMetadata('dynamic-nav') === 'on') {
    const { getDynamicNavState } = await import('../features/dynamic-navigation/dynamic-navigation.js');
    dynamicNavActive = getDynamicNavState().active;
  }
  if (!dynamicNavActive && wantsBreadcrumbs) header.classList.add('has-breadcrumbs');
  if (isLocalNav()) {
    // Preserving space to avoid CLS issue
    const localNavWrapper = createTag('div', { class: 'feds-localnav' });
    header.after(localNavWrapper);
  }
  if (breadcrumbs) header.append(breadcrumbs);
  const promo = getMetadata('gnav-promo-source');
  if (promo?.length) {
    const fedsPromoWrapper = createTag('div', { class: 'feds-promo-aside-wrapper' });
    header.before(fedsPromoWrapper);
    header.classList.add('has-promo');
  }
}

async function decorateIcons(area, config) {
  let icons = area.querySelectorAll('span.icon');
  if (icons.length === 0) return;
  const { base, iconsExcludeBlocks } = config;
  if (iconsExcludeBlocks) {
    if (['doodlebug', 'max25'].includes(getMetadata('theme'))) {
      // TODO: Remove after correcting core logic
      const includeIcons = [...icons].filter((icon) => !iconsExcludeBlocks.some((block) => icon.closest(`div.${block}`)));
      if (!includeIcons.length) return;
      icons = includeIcons;
    } else {
      const excludedIconsCount = [...icons].filter((icon) => iconsExcludeBlocks.some((block) => icon.closest(`div.${block}`))).length;
      if (excludedIconsCount === icons.length) return;
    }
  }
  loadStyle(`${base}/features/icons/icons.css`);
  const { default: loadIcons } = await import('../features/icons/icons.js');
  await loadIcons(icons, config);
}

export async function customFetch({ resource, withCacheRules }) {
  const options = {};
  if (withCacheRules) {
    const params = new URLSearchParams(window.location.search);
    options.cache = params.get('cache') === 'off' ? 'reload' : 'default';
  }
  return fetch(resource, options);
}

const findReplaceableNodes = (area) => {
  const regex = /{{(.*?)}}|%7B%7B(.*?)%7D%7D/g;
  const walker = document.createTreeWalker(area, NodeFilter.SHOW_ALL);
  const nodes = [];
  let node = walker.nextNode();
  while (node !== null) {
    let matchFound = false;
    if (node.nodeType === Node.TEXT_NODE) {
      matchFound = regex.test(node.nodeValue);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const { attributes } = node;
      for (let i = 0; i < attributes.length; i += 1) {
        const { value: attrValue } = attributes[i];
        if (regex.test(attrValue)) {
          matchFound = true;
        }
      }
    }
    if (matchFound) {
      nodes.push(node);
      regex.lastIndex = 0;
    }
    node = walker.nextNode();
  }
  return nodes;
};

export function getPlaceholderPaths(config) {
  const root = `${config.locale?.contentRoot}/placeholders`;
  const paths = [`${root}.json`];
  if (config.env.name !== 'prod'
    && getMetadata('placeholders-stage') === 'on') paths.push(`${root}-stage.json`);
  return paths;
}

let placeholderRequest;
export async function decoratePlaceholders(area, config) {
  if (!area) return;
  const nodes = findReplaceableNodes(area);
  if (!nodes.length) return;
  area.dataset.hasPlaceholders = 'true';
  const phPaths = getPlaceholderPaths(config);
  placeholderRequest ||= Promise.all(
    phPaths.map((path) => customFetch({ resource: path, withCacheRules: true })),
  ).catch(() => ({}));
  const { decoratePlaceholderArea } = await import('../features/placeholders.js');
  await decoratePlaceholderArea({
    placeholderPath: phPaths[0],
    placeholderRequest,
    nodes,
  });
}

async function loadFooter() {
  const footer = document.querySelector('footer');
  if (!footer) return;
  const footerMeta = getMetadata('footer');
  if (footerMeta === 'off') {
    footer.remove();
    return;
  }
  footer.className = footerMeta || 'global-footer';
  await loadBlock(footer);
}

export function filterDuplicatedLinkBlocks(blocks) {
  if (!blocks?.length) return [];
  const uniqueModalKeys = new Set();
  const uniqueBlocks = [];
  for (const obj of blocks) {
    if (obj.className.includes('modal')) {
      const key = `${obj.dataset.modalHash}-${obj.dataset.modalPath}`;
      if (!uniqueModalKeys.has(key)) {
        uniqueModalKeys.add(key);
        uniqueBlocks.push(obj);
      }
    } else {
      uniqueBlocks.push(obj);
    }
  }
  return uniqueBlocks;
}

export const VIEWPORT_KEYWORDS = ['mobile', 'tablet', 'desktop'];
// TODO: make `-viewport` required post-rollout (drop the bare-keyword fallback)
const VIEWPORT_DELIMITER = /^(mobile|tablet|desktop)(-viewport)?\s*(\(.*\))?$/s;

function isEmptyCell(cell) {
  return !cell || (!cell.children.length && !cell.textContent.trim());
}

function isEmptyRow(row) {
  return !row.textContent.trim() && [...row.children].every(isEmptyCell);
}

function getDelimiterKeyword(row) {
  return row.children.length === 1
    && VIEWPORT_DELIMITER.exec(row.children[0].textContent.trim().toLowerCase())?.[1];
}

export function getViewportContent(allRows, viewport, index) {
  const delimiterIdx = allRows.findIndex((row) => getDelimiterKeyword(row) === viewport);
  if (delimiterIdx < 0) return { delimiterIdx, viewportRows: [] };

  const nextIdx = allRows
    .findIndex((row, i) => i > delimiterIdx && VIEWPORT_KEYWORDS
      .indexOf(getDelimiterKeyword(row)) > index);
  const viewportRows = allRows.slice(delimiterIdx + 1, nextIdx < 0 ? allRows.length : nextIdx);
  return { delimiterIdx, viewportRows };
}

function inheritRowCells(row, prevRow) {
  if (!prevRow) return;
  // Copied MEP placeholders expand like the source, keeping later rows/cells aligned
  if (prevRow.dataset.mepReplaceType === 'row') {
    if (!isEmptyRow(row)) return;
    row.dataset.mepReplaceType = 'row';
    row.replaceChildren(...prevRow.cloneNode(true).childNodes);
    return;
  }

  [...row.children].forEach((col, i) => {
    const prevCol = prevRow.children[i];
    if (!isEmptyCell(col) || isEmptyCell(prevCol)) return;
    if (prevCol.dataset.mepReplaceType === 'cell') col.dataset.mepReplaceType = 'cell';
    col.replaceChildren(...prevCol.cloneNode(true).childNodes);
  });
}

export function inheritViewportContent(section) {
  if (getMetadata('foundation') !== 'c2') return;
  section.querySelectorAll(':scope > div[class]').forEach((block) => {
    const rows = [...block.children]
      .filter((row) => row.children[0]?.textContent.trim().toLowerCase() !== 'mep-lingo');
    if (!rows.length || getDelimiterKeyword(rows[0]) !== 'mobile') return;
    let prevRows = [];
    VIEWPORT_KEYWORDS.forEach((viewport, index) => {
      const { viewportRows, delimiterIdx } = getViewportContent(rows, viewport, index);
      if (delimiterIdx < 0) return;
      viewportRows.forEach((row, i) => inheritRowCells(row, prevRows[i]));
      prevRows = viewportRows;
    });
  });
}

async function decorateSection(section, idx) {
  section.dataset.status = 'pending';
  section.dataset.idx = idx;
  inheritViewportContent(section);
  let links = await decorateLinksAsync(section);
  decorateDefaults(section);
  const blocks = section.querySelectorAll(':scope > div[class]:not(.content)');

  const { doNotInline } = getConfig();
  const blocksList = getMetadata('foundation') === 'c2' ? C2_PAGE_BLOCKS : C1_BLOCKS;
  const blockLinks = [...blocks].reduce((blkLinks, block) => {
    const blockName = block.classList[0];
    links.filter((link) => block.contains(link))
      .forEach((link) => {
        if (link.classList.contains('fragment') && link.href.includes('#_replacecell')) {
          link.href = link.href.replace('#_replacecell', '');
        } else if (link.classList.contains('fragment')
          && blocksList.includes(blockName) // do not inline consumer blocks (for now)
          && !doNotInline.includes(blockName)
          && link.dataset.mepLingo !== 'true') {
          if (!link.href.includes('#_inline')) {
            link.href = `${link.href}#_inline`;
          }
          blkLinks.inlineFrags.push(link);
        } else if (link.classList.contains('link-block')) {
          blkLinks.autoBlocks.push(link);
        }
      });
    return blkLinks;
  }, { inlineFrags: [], autoBlocks: [] });

  const embeddedLinks = [...blockLinks.inlineFrags, ...blockLinks.autoBlocks];
  if (embeddedLinks.length) {
    links = links.filter((link) => !embeddedLinks.includes(link));
  }

  section.className = `${section.classList.contains('section') ? section.className : 'section'}`;
  section.dataset.status = 'decorated';
  return {
    blocks: [...links, ...blocks],
    el: section,
    idx,
    preloadLinks: filterDuplicatedLinkBlocks(blockLinks.autoBlocks),
  };
}

export async function decorateFooterPromo(doc = document) {
  const footerPromoTag = getMetadata('footer-promo-tag', doc);
  const footerPromoType = getMetadata('footer-promo-type', doc);
  if (!footerPromoTag && footerPromoType !== 'taxonomy') return;

  const { default: initFooterPromo } = await import('../features/footer-promo.js');
  await initFooterPromo(footerPromoTag, footerPromoType, doc);
}

const getMepValue = (val) => {
  const valMap = { on: true, off: false, postLCP: 'postlcp' };
  const finalVal = val?.toLowerCase().trim();
  if (finalVal in valMap) return valMap[finalVal];
  return finalVal;
};

const getMdValue = (key) => {
  const value = getMetadata(key);
  if (value) {
    return getMepValue(value);
  }
  return false;
};

export const getPromoMepEnablement = () => {
  const mds = [
    'apac_manifestnames',
    'emea_manifestnames',
    'americas_manifestnames',
    'jp_manifestnames',
    'manifestnames',
  ];
  const mdObject = mds.reduce((obj, key) => {
    const val = getMdValue(key);
    if (val) {
      obj[key] = val;
    }
    return obj;
  }, {});
  if (Object.keys(mdObject).length) {
    return mdObject;
  }
  return false;
};

export const getMepEnablement = (mdKey, paramKey = false) => {
  const paramValue = PAGE_URL.searchParams.get(paramKey || mdKey);
  if (paramValue) return getMepValue(paramValue);
  if (PROMO_PARAM === paramKey) return getPromoMepEnablement();
  return getMdValue(mdKey);
};

let imsLoaded;
export async function loadIms() {
  imsLoaded = imsLoaded || (async () => {
    const lingoRegion = lingoActive() ? await getLingoRegion({ useGeoLocation: true }) : null;
    return new Promise((resolve, reject) => {
      const {
        locale, imsClientId, imsScope, imsAdditionalScopes, env, base, adobeid, imsTimeout,
      } = getConfig();
      if (!imsClientId) {
        reject(new Error('Missing IMS Client ID'));
        return;
      }
      const [unavMeta, ahomeMeta, imsGuest] = [getMetadata('universal-nav')?.trim(), getMetadata('adobe-home-redirect'), getMetadata('ims-guest-token')];
      const defaultScope = `AdobeID,openid,gnav,pps.read,read_organizations${unavMeta && unavMeta !== 'off' ? ',firefly_api,additional_info.roles,account_cluster.read' : ''}`;
      const timeout = setTimeout(() => reject(new Error('IMS timeout')), imsTimeout || 5000);
      window.adobeid = {
        client_id: imsClientId,
        scope: imsScope || (imsAdditionalScopes?.length ? `${defaultScope},${imsAdditionalScopes.join(',')}` : defaultScope),
        locale: (lingoRegion?.ietf || locale?.ietf)?.replace('-', '_') || 'en_US',
        redirect_uri: ahomeMeta === 'on'
          ? (() => {
            const baseUrl = `https://www${env.name !== 'prod' ? '.stage' : ''}.adobe.com`;
            const acomPrefix = (lingoRegion?.prefix || locale.prefix).slice(1);
            if (acomPrefix === 'cn' || acomPrefix === 'sea') return `${baseUrl}${locale.prefix}`;
            return `${baseUrl}/home${acomPrefix ? `?acomLocale=${acomPrefix}` : ''}`;
          })() : undefined,
        autoValidateToken: true,
        environment: env.ims,
        useLocalStorage: false,
        onReady: () => {
          resolve();
          clearTimeout(timeout);
        },
        onError: reject,
        ...adobeid,
        ...(imsGuest === 'on' && {
          api_parameters: { check_token: { guest_allowed: true } },
          enableGuestAccounts: true,
          enableGuestTokenForceRefresh: true,
        }),
      };
      const path = PAGE_URL.searchParams.get('useAlternateImsDomain')
        ? 'https://auth.services.adobe.com/imslib/imslib.min.js'
        : `${base}/deps/imslib.min.js`;
      loadScript(path);
    });
  })().then(() => {
    if (getMepEnablement('xlg') === 'loggedout') {
      /* c8 ignore next */
      getConfig().entitlements();
    } else if (!window.adobeIMS?.isSignedInUser()) {
      getConfig().entitlements([]);
    }
  }).catch((e) => {
    getConfig().entitlements([]);
    throw e;
  });

  return imsLoaded;
}

export async function loadMartech({
  persEnabled = false,
  persManifests = [],
  postLCP = false,
} = {}) {
  // eslint-disable-next-line no-underscore-dangle
  if (window.marketingtech?.adobe?.launch && window._satellite) {
    return true;
  }

  if (PAGE_URL.searchParams.get('martech') === 'off'
    || PAGE_URL.searchParams.get('marketingtech') === 'off'
    || getMetadata('martech') === 'off') {
    return false;
  }

  window.targetGlobalSettings = { bodyHidingEnabled: false };
  loadIms().catch(() => { });

  const { default: initMartech } = await import('../martech/martech.js');
  await initMartech({ persEnabled, persManifests, postLCP });
  isMartechLoaded = true;

  return true;
}

/**
 * Checks if the user is signed out based on the server timing and navigation performance.
 *
 * @returns {boolean} True if the user is signed out, otherwise false.
 */
export function isSignedOut() {
  const serverTiming = window.performance?.getEntriesByType('navigation')?.[0]?.serverTiming?.reduce(
    (acc, { name, description }) => ({ ...acc, [name]: description }),
    {},
  );

  return !Object.keys(serverTiming || {}).length || serverTiming?.sis === '0';
}

/**
 * Enables personalization (V2) for the page.
 *
 * @returns {boolean} True if personalization is enabled, otherwise false.
 */
export function enablePersonalizationV2() {
  const enablePersV2 = getMepEnablement('personalization-v2');
  return !!enablePersV2 && isSignedOut();
}

export function loadMepAddons() {
  const mepAddons = ['lob'];
  const promises = {};
  mepAddons.forEach((addon) => {
    const enablement = getMepEnablement(addon);
    if (enablement === false) return;
    const addonName = addon.split('-')[0];
    promises[addonName] = (async () => {
      const { default: init } = await import(`../features/mep/addons/${addonName}.js`);
      return init(enablement);
    })();
  });
  return promises;
}

function initMepOverlay() {
  if (!getConfig().mep?.preview) return;
  import('../features/mep/mep-next/mep-overlay/mep-overlay.js')
    .then(({ default: init }) => init());
}

const MASLIBS_PATTERN = /^([a-z0-9]+(-[a-z0-9]+)*)(--([a-z0-9]+(-[a-z0-9]+)*)){0,2}$/;
const MASLIBS_MAX_LENGTH = 100;

export function getValidatedMasLibsUrl(masLibs) {
  if (!masLibs || masLibs.trim() === '') return null;
  const value = masLibs.trim().toLowerCase();
  if (value === 'local') return 'http://localhost:3000';
  if (value === 'main') return 'https://main--mas--adobecom.aem.live';
  if (value.length > MASLIBS_MAX_LENGTH || !MASLIBS_PATTERN.test(value)) return null;
  const branch = value.includes('--') ? value : `${value}--mas--adobecom`;
  let url;
  try {
    url = new URL(`https://${branch}.aem.live`);
  } catch {
    // stricter URL parsers (e.g. Node) reject invalid punycode labels
    return null;
  }
  if (!url.hostname.endsWith('.aem.live')) return null;
  return url.origin;
}

function getMasDepUrl(component) {
  const { hostname } = window.location;
  if (hostname === 'www.adobe.com') return `https://www.adobe.com/mas/libs/${component}`;

  const masLibs = new URLSearchParams(window.location.search).get('maslibs');
  const baseUrl = getValidatedMasLibsUrl(masLibs) ?? 'https://main--mas--adobecom.aem.live';
  return `${baseUrl}/web-components/dist/${component}`;
}

const STATIC_BLOCK_DEPS = {
  'merch-card-autoblock': [
    getMasDepUrl('lit-all.min.js'),
    getMasDepUrl('merch-card.js'),
    getMasDepUrl('merch-quantity-select.js'),
  ],
  'merch-card-collection-autoblock': [
    getMasDepUrl('merch-card.js'),
    getMasDepUrl('merch-quantity-select.js'),
    getMasDepUrl('merch-card-collection.js'),
  ],
  merch: [
    getMasDepUrl('commerce.js'),
    (blockPath) => `${blockPath.slice(0, blockPath.lastIndexOf('/'))}/autoblock.js`,
  ],
  'router-marquee': [
    () => `${getConfig().base}/martech/helpers.js`,
    () => `${getConfig().base}/utils/decorate.js`,
    () => `${getConfig().base}/c2/blocks/section-metadata/section-metadata.js`,
  ],
  tabs: [() => `${getConfig().base}/martech/attributes.js`],
};

const blockDeps = new Map(Object.entries(STATIC_BLOCK_DEPS));

export function registerBlockDeps(blockName, ...deps) {
  blockDeps.set(blockName, deps);
}

function preloadModule(href) {
  // WebKit can refetch a module when modulepreload is added after its import.
  const url = new URL(href, document.baseURI).href;
  if (performance.getEntriesByName(url).some(({ initiatorType }) => initiatorType === 'script')) return;
  loadLink(href, { rel: 'modulepreload', crossorigin: 'anonymous' });
}

const preloadBlockResources = (blocks = [], { warmStyles = false } = {}) => blocks.map((block) => {
  if (block.classList.contains('hide-block')) return null;
  const { blockPath, hasStyles, name } = getBlockData(block);
  if (['marquee', 'hero-marquee'].includes(name)) {
    const { base } = getConfig();
    preloadModule(`${base}/utils/decorate.js`);
    loadLink(`${base}/styles/iconography.css`, { rel: 'preload', as: 'style' });
    loadLink(`${base}/styles/breakpoint-theme.css`, { rel: 'preload', as: 'style' });
  }
  preloadModule(`${blockPath}.js`);
  (blockDeps.get(name) ?? []).forEach((dep) => {
    const url = typeof dep === 'function' ? dep(blockPath) : dep;
    if (typeof url === 'string') preloadModule(url);
  });
  if (!hasStyles) return null;
  if (warmStyles) { loadLink(`${blockPath}.css`, { rel: 'preload', as: 'style' }); return null; }
  return new Promise((resolve) => { loadStyle(`${blockPath}.css`, resolve); });
}).filter(Boolean);

export const geoIpSiteKey = ({ base, prefix } = {}) => (base ?? (prefix ?? '').replace('/', '')) || 'en';

const geoIpWarm = {};
export const getGeoIpWarmSheet = (url) => geoIpWarm[url];
const warmGeoIpSheet = (config, section, isDoc = true) => {
  if (!lingoActive()) return;
  const tokenInLcp = /-geo-ip(}}|%7D%7D)/.test(section?.innerHTML ?? '');
  if (!tokenInLcp && !(isDoc && getMepEnablement('geo-ip-lcp'))) return;
  const url = `${config.locale?.contentRoot}/placeholders-geo-ip.json?sheet=${geoIpSiteKey(config.locale)}`;
  geoIpWarm[url] ??= customFetch({ resource: url, withCacheRules: true })
    .then((r) => (r?.ok ? r.json() : null))
    .catch(() => null);
};

const MAX_PARALLEL_SECTIONS = 5;

const getParallelSectionCount = () => {
  const value = (PAGE_URL.searchParams.get('parallel-sections')
    ?? getMetadata('parallel-sections'))?.trim() ?? '';
  if (!/^\d+$/.test(value)) return 0;
  return Math.min(Number(value), MAX_PARALLEL_SECTIONS);
};

export function preloadLcpCodeFiles(area = document) {
  if (getMetadata('disable-mep-perf-optimization') === 'on') return;
  const sections = [...area.querySelectorAll('body > main > div')]
    .slice(0, Math.max(1, getParallelSectionCount()));
  if (!sections.length) return;
  const queryAll = (selector) => sections
    .flatMap((section) => [...section.querySelectorAll(selector)]);
  const config = getConfig();
  const { base, iconsExcludeBlocks, autoBlocks = AUTO_BLOCKS, externalLibs } = config;
  const isMediaVideo = (str) => /media_.*\.mp4/.test(str);
  const getAutoNames = (section) => {
    const names = new Set();
    section.querySelectorAll('a[href]').forEach((a) => {
      let url;
      try { url = new URL(a.href); } catch { return; }
      const match = autoBlocks.find((c) => isTrustedAutoBlock(c[Object.keys(c)[0]], url));
      if (!match) return;
      const name = Object.keys(match)[0];
      if (name === 'video' && !isMediaVideo(a.textContent)) return;
      names.add(name);
    });
    if ([...section.querySelectorAll('img[alt]')].some((img) => isMediaVideo(img.alt))) {
      names.add('video');
    }
    return names;
  };
  const sectionData = sections.map((section) => ({
    blockEls: [...section.querySelectorAll(':scope > div[class]:not(.content)')],
    autoNames: getAutoNames(section),
    hasOst: !!section.querySelector(':scope > .ost'),
  }));
  const autoNames = new Set(sectionData.flatMap((data) => [...data.autoNames]));
  const isCommerceBlock = (name) => /^merch|^mas-/.test(name);
  const knownBlocks = new Set(getMetadata('foundation') === 'c2' ? C2_PAGE_BLOCKS : C1_BLOCKS);
  [].concat(externalLibs ?? []).forEach((lib) => {
    if (Array.isArray(lib?.blocks)) lib.blocks.forEach((name) => knownBlocks.add(name));
  });
  const sectionBlockEls = sectionData.flatMap((data) => data.blockEls);
  const blocks = sectionBlockEls
    .filter((el) => knownBlocks.has(el.classList[0]) && !isCommerceBlock(el.classList[0]));
  const autoBlockEls = [...autoNames].filter((name) => !isCommerceBlock(name)).map((name) => createTag('div', { class: name }));
  const allBlocks = [...blocks, ...autoBlockEls];
  if (allBlocks.length) preloadBlockResources(allBlocks, { warmStyles: true });

  const hasCommerce = (data) => !data.hasOst
    && (data.blockEls.some((el) => isCommerceBlock(el.classList[0]))
      || [...data.autoNames].some(isCommerceBlock));
  if (hasCommerce(sectionData[0])) {
    loadLink(getMasDepUrl('commerce.js'), { rel: 'modulepreload', crossorigin: 'anonymous' });
    ['utils/decorate.js', 'features/placeholders.js', 'blocks/merch/autoblock.js']
      .forEach((path) => loadLink(`${base}/${path}`, { rel: 'modulepreload', crossorigin: 'anonymous' }));
  }
  if (sectionData.some(hasCommerce)) {
    // Target previews must apply their AUP config before the service initializes.
    const skipInit = new URLSearchParams(window.location.search).has('at_preview_token');
    import(`${base}/blocks/merch/merch.js`)
      .then((mod) => {
        if (skipInit) return undefined;
        return mod.initService().catch((e) => {
          mod.initService.promise = undefined;
          window.lana?.log(
            `MAS: eager initService failed, falling back to lazy init - ${e}`,
            { severity: 'info', tags: 'mas-lcp' },
          );
        });
      })
      .catch(() => {});
  }

  if (sections.some((section) => /{{|%7B%7B/.test(section.innerHTML)) && config.locale?.contentRoot) {
    loadLink(`${base}/features/placeholders.js`, { rel: 'modulepreload', crossorigin: 'anonymous' });
    getPlaceholderPaths(config).forEach((path) => loadLink(path, { rel: 'preload', as: 'fetch', crossorigin: 'anonymous' }));
  }

  sections.forEach((section) => warmGeoIpSheet(config, section));

  const icons = queryAll('span.icon');
  const willDecorateIcons = icons.length && (!iconsExcludeBlocks
    || icons.some((icon) => !iconsExcludeBlocks.some((b) => icon.closest(`div.${b}`))));
  if (willDecorateIcons) {
    loadLink(`${base}/features/icons/icons.js`, { rel: 'modulepreload', crossorigin: 'anonymous' });
    loadLink(`${base}/features/icons/icons.css`, { rel: 'preload', as: 'style' });
  }
}

async function checkForPageMods() {
  const {
    mep: mepParam,
    mepHighlight,
    mepButton,
    martech,
  } = Object.fromEntries(PAGE_URL.searchParams);
  let targetInteractionPromise = null;
  let calculatedTimeout = null;

  if (mepParam === 'off') return;
  preloadLcpCodeFiles();
  const pzn = getMepEnablement('personalization');
  const pznroc = getMepEnablement('personalization-roc');
  const promo = getMepEnablement('manifestnames', PROMO_PARAM);
  const target = martech === 'off' ? false : getMepEnablement('target');
  const xlg = martech === 'off' ? false : getMepEnablement('xlg');
  const ajo = martech === 'off' ? false : getMepEnablement('ajo');
  const nonPznOffer = getMepEnablement('mep-non-personalized-offer-test');

  if (!(pzn || pznroc || target || promo || mepParam
    || mepHighlight || mepButton || mepParam === '' || xlg || ajo || nonPznOffer)) return;

  const { base } = getConfig();
  loadLink(`${base}/martech/helpers.js`, { rel: 'preload', as: 'script', crossorigin: 'anonymous' });
  loadLink(`${base}/features/personalization/personalization.js`, { rel: 'modulepreload', crossorigin: 'anonymous' });
  loadLink(`${base}/utils/sanitizeHtml.js`, { rel: 'modulepreload', crossorigin: 'anonymous' });
  if (promo) loadLink(`${base}/features/personalization/promo-utils.js`, { rel: 'modulepreload', crossorigin: 'anonymous' });

  const promises = loadMepAddons();
  const akamaiCode = getMepEnablement('akamaiLocale') || await getCountry(true);
  const enablePersV2 = enablePersonalizationV2();
  if ((target || xlg) && enablePersV2) {
    calculatedTimeout = getTargetTimeout();

    const { locale } = getConfig();
    targetInteractionPromise = (async () => {
      const { loadAnalyticsAndInteractionData } = await import('../martech/helpers.js');
      const now = performance.now();
      performance.mark('interaction-start');
      const data = await loadAnalyticsAndInteractionData(
        { locale, env: getEnv({})?.name, calculatedTimeout },
      );
      performance.mark('interaction-end');
      performance.measure('total-time', 'interaction-start', 'interaction-end');
      const respTime = performance.getEntriesByName('total-time')[0];

      return { targetInteractionData: data, respTime, respStartTime: now };
    })();
  } else if ((target || xlg || ajo) && !isMartechLoaded) loadMartech();
  else if ((pzn || pznroc) && martech !== 'off') {
    loadIms()
      .then(() => {
        /* c8 ignore next */
        if (window.adobeIMS?.isSignedInUser() && !isMartechLoaded) loadMartech();
      })
      .catch((e) => { console.log('Unable to load IMS:', e); });
  }

  const { init } = await import('../features/personalization/personalization.js');
  await init({
    mepParam,
    mepHighlight,
    mepButton,
    pzn,
    pznroc,
    promo,
    target,
    ajo,
    targetInteractionPromise,
    calculatedTimeout,
    enablePersV2,
    promises,
    nonPznOffer,
    akamaiCode,
  });
}

async function decorateMeta() {
  const { origin } = window.location;
  const contents = document.head.querySelectorAll('[content*=".hlx."]:not([data-localized]), [content*=".aem."]:not([data-localized]), [content*="/federal/"]:not([data-localized])');
  await Promise.all(Array.from(contents).map(async (meta) => {
    const name = meta.getAttribute('name') || meta.getAttribute('property');
    if (name === 'hlx:proxyUrl' || name?.endsWith('schedule') || meta.getAttribute('http-equiv') === 'Content-Security-Policy') return;
    try {
      const url = new URL(meta.content);
      const localizedLink = await localizeLinkAsync(`${origin}${url.pathname}`);
      const localizedURL = localizedLink.includes(origin) ? localizedLink : `${origin}${localizedLink}`;
      meta.setAttribute('content', `${localizedURL}${url.search}${url.hash}`);
      meta.dataset.localized = 'true';
    } catch (e) {
      window.lana?.log(`Cannot make URL from metadata - ${meta.content}: ${e.toString()}`, {
        tags: 'utils',
        severity: 'error',
      });
    }
  }));
}

function initModalEventListener() {
  window.addEventListener('modal:open', async (e) => {
    const { miloLibs } = getConfig();
    const { findDetails, getModal } = await import('../blocks/modal/modal.js');
    loadStyle(`${miloLibs}/blocks/modal/modal.css`);
    const details = await findDetails(e.detail.hash);
    if (details) getModal(details);
  });
}

function shouldSkipLenis() {
  if (navigator.connection?.saveData
    || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  if (window.matchMedia('(width < 768px) and (pointer: coarse) and (hover: none)').matches) return true;
  const { deviceMemory, hardwareConcurrency: cores, userAgentData, userAgent } = navigator;
  const isWindows = (userAgentData?.platform || userAgent).includes('Windows');
  return isWindows
    ? deviceMemory <= 4 || cores <= 4
    : deviceMemory <= 4 && cores <= 4;
}

let fontsPromise;
function importFonts(locale = getConfig().locale) {
  fontsPromise ??= import('./fonts.js')
    .then(({ default: loadFonts }) => loadFonts(locale))
    .catch((e) => window.lana?.log(`Failed to load fonts: ${e}`, { tags: 'fonts', severity: 'error' }));
  return fontsPromise;
}

const RUM_RATE_ALIASES = {
  high: 'high',
  10: 'high',
  default: '20',
  20: '20',
  medium: 'medium',
  100: 'medium',
  low: 'low',
  1000: 'low',
  off: 'off',
  0: 'off',
};

export function resolveRumRate(raw) {
  const normalized = raw?.trim().toLowerCase();
  if (!normalized) return null;
  return RUM_RATE_ALIASES[normalized] || null;
}

export function configureRumRate(doc = document) {
  if (!window.SAMPLE_PAGEVIEWS_AT_RATE) {
    const rumRate = resolveRumRate(getMetadata('rum-rate', doc))
      || resolveRumRate(getMetadata('pageperf-rate', doc));
    if (rumRate) {
      window.SAMPLE_PAGEVIEWS_AT_RATE = rumRate;
    } else if (getMetadata('template', doc) === '404') {
      window.SAMPLE_PAGEVIEWS_AT_RATE = 'high';
    }
  }
  window.hlx = window.hlx || {};
  if (window.hlx.RUM_MANUAL_ENHANCE === undefined) {
    window.hlx.RUM_MANUAL_ENHANCE = true;
  }
}

export function observeCustomElementBlocksForRUM() {
  if (!window.hlx?.rum?.isSelected || window.hlx.rumCustomBlocksObserved) return;
  window.hlx.rumCustomBlocksObserved = true;
  const notify = () => {
    document.querySelectorAll('[data-block-status="loaded"]:not(div)').forEach((el) => {
      el.setAttribute('data-block-status', 'loaded');
    });
  };
  if (window.hlx.rum.collector?.name === 'trackCheckpoint') {
    notify();
    return;
  }
  const script = document.querySelector('script[src*="rum-enhancer"]');
  if (script) {
    script.addEventListener('load', notify, { once: true });
  }
}

const RUM_SLUG_MAX_LEN = 64;
const TAB_RUM_MAX_OPTIONS = 15;
const TAB_RUM_TARGET_MAX_LEN = 256;

export function toRumSlug(value, maxLen = RUM_SLUG_MAX_LEN) {
  if (typeof value !== 'string') return '';
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen)
    .replace(/-+$/g, '');
}

export function trackRumCheckpoint(
  checkpoint,
  data,
  dedupeKey = `${checkpoint}:${data?.source}:${data?.target}`,
) {
  if (!checkpoint || !data) return;
  const emit = (sampleRUMFn) => {
    if (typeof sampleRUMFn !== 'function' || !window.hlx?.rum?.isSelected) return;
    if (!window.hlx.rumTrackedCheckpoints) window.hlx.rumTrackedCheckpoints = new Set();
    if (window.hlx.rumTrackedCheckpoints.has(dedupeKey)) return;
    window.hlx.rumTrackedCheckpoints.add(dedupeKey);
    sampleRUMFn(checkpoint, data);
  };
  if (window.hlx?.rum) {
    emit(window.hlx.rum.sampleRUM);
  } else if (window.hlx?.rumInit) {
    window.hlx.rumInit.then(emit);
  }
}

export function buildTabRumAudience(elm, tabBtns, activeBtn, config) {
  if (!elm || !config || elm.closest('[hidden]') || tabBtns.length < 2 || !activeBtn) return null;
  const tabId = String(config['tab-id'] ?? '');
  const groupSlug = toRumSlug(`tab-${tabId}`);
  if (!groupSlug) return null;

  const prefix = `tab-${tabId}-`;
  const rawSlugs = tabBtns.map((btn) => {
    const { deeplink } = btn.dataset;
    const key = (deeplink && deeplink !== 'undefined' ? deeplink : '')
      || (btn.id?.startsWith(prefix) ? btn.id.slice(prefix.length) : btn.id);
    return toRumSlug(`${groupSlug}-${key}`);
  });
  const slugCounts = rawSlugs.reduce((acc, s) => {
    if (s) acc.set(s, (acc.get(s) || 0) + 1);
    return acc;
  }, new Map());
  const resolvedSlugs = rawSlugs.map((slug, idx) => (
    slug && slug !== groupSlug && slugCounts.get(slug) === 1
      ? slug
      : toRumSlug(`${groupSlug}-${idx + 1}`)
  ));

  const source = resolvedSlugs[tabBtns.indexOf(activeBtn)];
  if (!source) return null;

  const allSlugs = [...new Set(resolvedSlugs.filter(Boolean))];
  if (!allSlugs.includes(source)) allSlugs.push(source);
  const fullTarget = [groupSlug, ...allSlugs].join(':');
  const fitsLimit = allSlugs.length <= TAB_RUM_MAX_OPTIONS
    && fullTarget.length <= TAB_RUM_TARGET_MAX_LEN;
  return { source, target: fitsLimit ? fullTarget : `${groupSlug}:${source}` };
}

export function enhanceRum() {
  if (!window.hlx?.rumInit) return null;
  return window.hlx.rumInit.then((sampleRUM) => {
    if (!sampleRUM) return;
    sampleRUM.enhance?.();
    observeCustomElementBlocksForRUM();
  });
}

export function initRum(doc = document) {
  configureRumRate(doc);
  window.hlx.rumInit = import('./samplerum.js').then(({ sampleRUM }) => {
    sampleRUM();
    return sampleRUM;
  }).catch((err) => {
    window.lana?.log(`OpTel init failed: ${err?.message || err}`, { severity: 'w', tags: 'optel' });
    return null;
  });
  return window.hlx.rumInit;
}

async function loadPostLCP(config) {
  import('./favicon.js').then(({ default: loadFavIcon }) => loadFavIcon(createTag, getConfig(), getMetadata));

  await decoratePlaceholders(document.body.querySelector('header'), config);
  const sk = document.querySelector('aem-sidekick, helix-sidekick');
  if (sk) import('./sidekick-decorate.js').then((mod) => { mod.default(sk); });
  if (config.mep?.targetEnabled === 'postlcp') {
    /* c8 ignore next 2 */
    const { init } = await import('../features/personalization/personalization.js');
    await init({ postLCP: true });
    notifyTargetReady();
    if (enablePersonalizationV2() && !isMartechLoaded) loadMartech();
  } else if (!isMartechLoaded) loadMartech();

  const languageBanner = PAGE_URL.searchParams.get('languageBanner') ?? (getMetadata('languagebanner') || config.languageBanner);
  const georouting = getMetadata('georouting') || config.geoRouting;
  config.georouting = { loadedPromise: Promise.resolve(), enabled: config.geoRouting };

  if (languageBanner === 'on') {
    const routingConfig = getLangRoutingConfig();
    if (routingConfig?.showBanner && routingConfig.markets?.length) {
      const { default: init } = await import('../features/language-banner/language-banner.js');
      await init();
    } else if (routingConfig?.showModal && routingConfig.markets?.length) {
      const { default: showRegionModal } = await import('../features/region-modal/region-modal.js');
      await showRegionModal(routingConfig, config, createTag, loadStyle, loadBlock);
    }
  } else if (georouting === 'on') {
    const jsonPromise = fetch(`${config.contentRoot ?? ''}/georoutingv2.json`);
    config.georouting.loadedPromise = (async () => {
      const { default: loadGeoRouting } = await import('../features/georoutingv2/georoutingv2.js');
      await loadGeoRouting(config, createTag, getMetadata, loadBlock, loadStyle, jsonPromise);
    })();
    // This is used only in webapp-prompt.js
  }
  const header = document.querySelector('header');
  if (header) {
    syncC2GnavHost(header);
    header.classList.add('gnav-hide');
    performance.mark('Gnav-Start');

    loadBlock(header);
    header.classList.remove('gnav-hide');
  }
  loadTemplate();
  importFonts(config.locale);

  if (config?.mep) {
    import('../features/personalization/personalization.js')
      .then(({ addMepAnalytics }) => addMepAnalytics(config, header));
  }
  enhanceRum();
  if (getMetadata('foundation') === 'c2') {
    if (!shouldSkipLenis()) {
      await Promise.all([
        new Promise((resolve) => { loadStyle(`${config.base}/deps/lenis.min.css`, resolve); }),
        loadScript(`${config.base}/deps/lenis.min.js`),
      ]);
      const lerp = 0.06;
      const fsThreshold = 110;
      const fsFactor = 0.11;
      const fsDelay = 700;
      const lenisPreventSelectors = [
        '.dialog-modal',
        '.ot-sdk-container',
        'div[data-testid="main-content-area"]',
      ];
      // Drive rAF manually so it pauses when idle and saves CPU
      window.lenis = new window.Lenis({
        autoRaf: false,
        lerp,
        wheelMultiplier: 0.7,
        prevent: (node) => node.matches?.(lenisPreventSelectors.join(', ')),
      });
      let lenisRaf = null;
      const runLenisFrame = (time) => {
        window.lenis.raf(time);
        lenisRaf = window.lenis.isScrolling ? requestAnimationFrame(runLenisFrame) : null;
      };
      const startLenisRaf = () => {
        if (lenisRaf !== null) return;
        // Lenis keeps the last frame's timestamp, so after idling the first delta would span the
        // whole idle gap and finish the animation in one frame. Rebase its clock (delta = 0).
        window.lenis.time = 0;
        lenisRaf = requestAnimationFrame(runLenisFrame);
      };

      const scrollKeys = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Spacebar'];
      const onScrollKey = (e) => {
        if (!scrollKeys.includes(e.key)) return;
        if (document.activeElement?.matches?.('input, textarea, select, [contenteditable="true"]')) return;
        startLenisRaf();
      };
      window.addEventListener('keydown', onScrollKey, { passive: true });

      ['wheel', 'touchstart', 'touchmove', 'scroll'].forEach((evt) => {
        window.addEventListener(evt, startLenisRaf, { passive: true });
      });

      const lenisScrollTo = window.lenis.scrollTo.bind(window.lenis);
      window.lenis.scrollTo = (...args) => { startLenisRaf(); return lenisScrollTo(...args); };

      if (document.querySelector('.modal-curtain.is-open')) {
        window.lenis.stop();
      }
      // Reduce inertia during fast scrolling to avoid sustained RAF CPU usage
      let fsScrollTimer;
      window.addEventListener('wheel', (e) => {
        if (Math.abs(e.deltaY) > fsThreshold) {
          window.lenis.options.lerp = fsFactor;
          clearTimeout(fsScrollTimer);
          fsScrollTimer = setTimeout(() => { window.lenis.options.lerp = lerp; }, fsDelay);
        }
      }, { passive: true });
    }

    if (!CSS.supports('animation-timeline: view()')
      && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      import('../c2/scroll-animations.js').then(({ default: initScrollAnimations }) => initScrollAnimations());
    }
  }
  // load privacy here if quick-link is present in first section
  const quickLink = document.querySelector('div.section')?.querySelector('.quick-link');
  if (!quickLink || window.adobePrivacy) return;
  import('../scripts/delayed.js').then(({ loadPrivacy }) => {
    loadPrivacy(getConfig, loadScript);
  });
}

export async function scrollToHashedElement(hash, area = document, behavior = 'smooth', extraOffset = 0) {
  if (!hash || /=/.test(hash)) return; // skip if hash is used for deeplinking.
  const elementId = decodeURIComponent(hash).slice(1);
  let targetElement;
  try {
    targetElement = document.querySelector(`#${elementId}:not(.dialog-modal)`);
  } catch (e) {
    window.lana?.log(`Could not query element because of invalid hash - ${elementId}: ${e.toString()}`, {
      tags: 'utils',
      severity: 'error',
    });
  }
  if (!targetElement || !area.contains(targetElement)) return;

  let bufferHeight = document.querySelector('.global-navigation')?.offsetHeight || 0;
  const isC2Gnav = getMetadata('foundation') === 'c2' || getMetadata('gnav-foundation') === 'c2';
  if (isC2Gnav) {
    const globalNavigation = await getConfig().federal?.fedsGlobalNavigation;
    bufferHeight = globalNavigation?.getGnavHeight?.() ?? bufferHeight;
  }

  const topOffset = targetElement.getBoundingClientRect().top + window.scrollY;
  window.scrollTo({
    top: topOffset - bufferHeight - extraOffset,
    behavior,
  });
}

const PAGEPERF_NAMED_RATES = {
  high: 10,
  default: 5,
  medium: 1,
  low: 0.1,
  off: 0,
};

const RUM_RATE_TO_PAGEPERF = {
  high: 10,
  20: 5,
  medium: 1,
  low: 0.1,
  off: 0,
};

export function parsePageperfRate(raw, rumRateFallback) {
  const normalized = raw?.trim().toLowerCase();
  if (normalized) {
    if (normalized in PAGEPERF_NAMED_RATES) return PAGEPERF_NAMED_RATES[normalized];
    const parsed = parseInt(normalized, 10);
    if (!Number.isNaN(parsed)) return parsed;
  }
  const resolvedRum = resolveRumRate(rumRateFallback);
  return resolvedRum ? RUM_RATE_TO_PAGEPERF[resolvedRum] : undefined;
}

export async function loadDeferred(area, blocks, config) {
  area.dispatchEvent(new Event(MILO_EVENTS.DEFERRED));

  if (area !== document) {
    return;
  }

  config.resolveDeferred?.(true);

  if (config.links === 'on') {
    const path = `${config.contentRoot || ''}${getMetadata('links-path') || '/seo/links.json'}`;
    import('../features/links.js').then((mod) => mod.default(path, area));
  }

  if (config.locale?.ietf === 'ja-JP') {
    // Japanese word-wrap
    import('../features/japanese-word-wrap.js').then(({ default: controlJapaneseLineBreaks }) => {
      controlJapaneseLineBreaks(config, area);
    });
  }

  if (getMetadata('pageperf') === 'on') {
    import('./logWebVitals.js')
      .then((mod) => mod.default(getConfig().mep, {
        delay: getMetadata('pageperf-delay'),
        sampleRate: parsePageperfRate(getMetadata('pageperf-rate'), getMetadata('rum-rate')),
      }));
  }
  if (config.mep?.preview) {
    // The overlay itself is initialized once via initMepOverlay() in loadArea.
    import('../features/mep/mep-next/mep-overlay/mep-overlay-highlight.js')
      .then(({ default: init }) => init());
  }
  if (config?.env?.name !== 'prod' && (getMetadata('dynamic-nav') || config?.dynamicNavKey)) {
    const { miloLibs } = config;
    loadStyle(`${miloLibs}/features/dynamic-navigation/status.css`);
    const { default: loadDNStatus } = await import('../features/dynamic-navigation/status.js');
    loadDNStatus();
  }
}

function initSidekick() {
  const initPlugins = async () => {
    const { default: init } = await import('./sidekick.js');
    init({ createTag, loadBlock, loadScript, loadStyle });
  };

  if (document.querySelector('aem-sidekick, helix-sidekick')) {
    initPlugins();
  } else {
    document.addEventListener('sidekick-ready', () => {
      initPlugins();
    });
  }
}

export function getMarketsSourceKey() {
  const { env, marketsSource } = getConfig();
  const sourceFromUrl = PAGE_URL.searchParams.get('marketsSource');
  const allowedMarkets = ['express']; // TODO: remove allowedMarkets once feature is stable
  return (/^[a-zA-Z0-9-]+$/.test(sourceFromUrl) && (env?.name !== 'prod' || allowedMarkets.includes(sourceFromUrl)) && sourceFromUrl)
    || getMetadata('marketssource')
    || marketsSource
    || null;
}

export function usesBannerFlow() {
  const onlyBanner = PAGE_URL.searchParams.get('onlybanner') ?? getMetadata('onlybanner') ?? getConfig().onlybanner ?? false;
  return onlyBanner === true || ['true', 'on'].includes(String(onlyBanner).toLowerCase());
}
export function getMarketsUrl() {
  const { contentRoot } = getConfig();
  const marketsSourceKey = getMarketsSourceKey();
  if (marketsSourceKey) return `${contentRoot ?? ''}/assets/supported-markets/supported-markets-${marketsSourceKey}.json`;
  return `${getFederatedContentRoot()}/federal/assets/supported-markets/supported-markets.json`;
}

const DEFAULT_MARKET = 'us';

export const norm = normCountryCode;

export async function getMarketConfig() {
  try {
    const config = getConfig();
    let { marketsConfig } = config;
    if (!marketsConfig) {
      config.marketsConfigPromise ||= fetch(getMarketsUrl())
        .then((resp) => {
          if (!resp.ok) throw new Error('Failed to load market config');
          return resp.json();
        });
      const request = config.marketsConfigPromise;
      try {
        marketsConfig = await request;
        if (config.marketsConfigPromise === request && !config.marketsConfig) {
          config.marketsConfig = marketsConfig;
        }
      } finally {
        if (config.marketsConfigPromise === request) delete config.marketsConfigPromise;
      }
    }
    const languages = marketsConfig.languages?.data ?? marketsConfig.data ?? [];
    return { languages };
  } catch (e) {
    window.lana?.log(`Market Utils Error: ${e.message}`);
    return null;
  }
}

export function marketsLangForLocale(marketsConfig, locale) {
  if (!marketsConfig?.languages?.length) return undefined;
  const { languages } = marketsConfig;
  const pagePrefix = locale?.prefix?.replace(/^\//, '') || '';
  let languageEntry = languages.find((lang) => (lang.prefix || '') === pagePrefix);
  if (!languageEntry && locale?.base !== undefined) {
    languageEntry = languages.find((lang) => (lang.prefix || '') === locale.base);
  }
  return languageEntry || languages[0];
}

export async function isSupportedMarket(country) {
  if (!country) return false;
  const config = await getMarketConfig();
  if (!config) return false;
  const { locale } = getConfig();
  const currLang = marketsLangForLocale(config, locale);
  if (!currLang) return false;
  const supported = currLang.supportedRegions?.split(',').map((m) => m.trim().toLowerCase()) || [];
  return supported.includes(country.toLowerCase());
}

export async function getValidatedMarket() {
  if (isBot()) return null;
  const config = await getMarketConfig();
  const detectedMarket = await resolveDetectedMarketCountry();
  if (!config) return detectedMarket || DEFAULT_MARKET;
  const { locale } = getConfig();
  const currLang = marketsLangForLocale(config, locale);
  if (!currLang) return detectedMarket || DEFAULT_MARKET;
  const market = detectedMarket || currLang.defaultMarket || DEFAULT_MARKET;
  const supported = currLang.supportedRegions?.split(',').map((m) => m.trim().toLowerCase()) || [];
  const validated = supported.includes(market.toLowerCase()) ? market : currLang.defaultMarket;
  return validated || DEFAULT_MARKET;
}

const isUsEntry = ({ prefix = '' } = {}) => prefix === '' || prefix === 'us';
function excludeUsUnlessExplicit(markets, geoIp) {
  if (markets.length <= 1) return markets;
  const usEntry = markets.find(isUsEntry);
  if (!usEntry) return markets;
  const usListsGeo = usEntry.regionPriorities?.split(',').some((pair) => pair.trim().split(':')[0].toLowerCase() === geoIp);
  return usListsGeo ? markets : markets.filter((market) => !isUsEntry(market));
}

function getMarketsByRegionPriority(markets, geoIp) {
  const marketsWithPriority = [];
  markets.forEach((market) => {
    if (!market.regionPriorities) return;
    const match = market.regionPriorities.split(',')
      .find((e) => e.trim().split(':')[0].toLowerCase() === geoIp);
    if (match) marketsWithPriority.push({ market, priority: parseInt(match.trim().split(':')[1], 10) });
  });
  if (!marketsWithPriority.length) return null;
  marketsWithPriority.sort((a, b) => a.priority - b.priority);
  return marketsWithPriority.map(({ market }) => market);
}

function pickPreferredMarket(markets, prefLang, geoIp) {
  const candidates = markets.filter((m) => m.lang === prefLang);
  if (!candidates.length) return null;
  // regionPriorities -> site whose market matches the user's geo -> first-by-order
  return getMarketsByRegionPriority(candidates, geoIp)?.[0]
    ?? candidates.find((m) => (m.defaultMarket || '').toLowerCase() === geoIp)
    ?? candidates[0];
}

function reserveBannerSpace() {
  document.body.prepend(createTag('div', { class: 'language-banner', 'daa-lh': 'language-banner' }));
  const existingWrapper = document.querySelector('.feds-promo-aside-wrapper');
  if (existingWrapper) {
    existingWrapper.remove();
    document.querySelector('.global-navigation')?.classList.remove('has-promo');
  }
}

export async function pageExist(url) {
  const headResp = await fetch(url, { method: 'HEAD', cache: 'no-store' }).catch(() => null);
  if (headResp?.status !== 401) return headResp?.ok ?? false;
  if (!(url.includes('.aem.page') || url.includes('.aem.live'))) return false;
  return (await fetch(url, { method: 'GET', cache: 'no-store' }).catch(() => null))?.ok ?? false;
}

export async function decorateLanguageBanner() {
  const { locale, locales, languageBanner } = getConfig();
  const languageBannerEnabled = PAGE_URL.searchParams.get('languageBanner') ?? (getMetadata('languagebanner') || languageBanner);
  if (languageBannerEnabled !== 'on') return;
  const internationalCookie = getCookie('international');
  let showBanner = false;
  if (internationalCookie === (locale.prefix?.replace('/', '') || 'us')) return;
  const pageLang = locale.ietf.split('-')[0];
  const prefLang = internationalCookie
    ? (locales[internationalCookie === 'us' ? '' : internationalCookie]?.ietf?.split('-')[0] || internationalCookie.split('_').pop())
    : navigator.language?.split('-')[0] || null;

  const [geoIpCode, marketsConfig] = await Promise.all([
    getCountry(),
    getMarketConfig(),
  ]);

  if (!geoIpCode || !marketsConfig) return;
  const rawEntries = marketsConfig.languages;
  if (!rawEntries?.length) return;
  const geoIp = geoIpCode.toLowerCase();
  const languageEntries = rawEntries.map((entry) => ({
    ...entry,
    supportedRegions: entry.supportedRegions.split(',').map((r) => r.trim().toLowerCase()),
    dir: locales?.[entry.prefix || '']?.dir || 'ltr',
  }));
  const pagePrefix = locale.prefix?.replace('/', '') || '';
  const pageMarket = languageEntries.find((m) => m.prefix === pagePrefix)
    ?? languageEntries.find((m) => m.prefix === locale.base);
  const isGeoSupported = pageMarket?.supportedRegions.includes(geoIp);

  const candidateMarkets = [];
  const addAndShow = (...ms) => {
    showBanner = true;
    candidateMarkets.push(...ms);
  };

  const useBannerFlow = usesBannerFlow();
  // Supported Market Path
  if (isGeoSupported) {
    if (!prefLang || pageLang === prefLang) return;
    const geoMarkets = languageEntries.filter((market) => market.supportedRegions.includes(geoIp));
    const prefMarket = pickPreferredMarket(geoMarkets, prefLang, geoIp);
    if (prefMarket) addAndShow(prefMarket);
    else return;
  } else {
    // Unsupported Market Path
    const marketsForGeo = languageEntries.filter((market) => (
      market.supportedRegions.includes(geoIp)));
    if (!marketsForGeo.length) return;
    if (useBannerFlow) {
      // Exclude en-US unless it explicitly lists the geo
      const marketsForGeoFiltered = excludeUsUnlessExplicit(marketsForGeo, geoIp);
      let prefMarketForGeo;
      if (prefLang) {
        prefMarketForGeo = pickPreferredMarket(marketsForGeoFiltered, prefLang, geoIp);
        if (prefMarketForGeo) addAndShow(prefMarketForGeo);
      }
      if (!prefMarketForGeo) {
        const marketsSortedByPriority = getMarketsByRegionPriority(marketsForGeoFiltered, geoIp);
        addAndShow(...(marketsSortedByPriority ?? [marketsForGeoFiltered[0]]));
      }
    } else {
      // ACOM flow: US exclusion + regionPriorities filter, multi-option modal
      const marketsForGeoFiltered = excludeUsUnlessExplicit(marketsForGeo, geoIp);
      if (prefLang) {
        const marketsWithPrefLang = marketsForGeoFiltered.filter((m) => m.lang === prefLang);
        if (marketsWithPrefLang.length === 1) {
          addAndShow(marketsWithPrefLang[0]);
        } else if (marketsWithPrefLang.length > 1) {
          const marketsSortedByPriority = getMarketsByRegionPriority(marketsWithPrefLang, geoIp);
          addAndShow(...(marketsSortedByPriority ?? marketsWithPrefLang));
        }
      }
      if (!showBanner) {
        const marketsSortedByPriority = getMarketsByRegionPriority(marketsForGeoFiltered, geoIp);
        addAndShow(...(marketsSortedByPriority ?? marketsForGeoFiltered));
      }
    }
  }

  if (!showBanner) return;

  if (!useBannerFlow && !isGeoSupported) {
    setLangRoutingConfig({
      showBanner: false,
      showModal: true,
      markets: candidateMarkets,
      geoMarketCode: geoIp,
    });
    return;
  }

  const { pathname, origin } = window.location;
  const pagePath = locale.prefix ? pathname.replace(locale.prefix, '') : pathname;

  const fetchPromises = candidateMarkets.map((market) => {
    const url = `${origin}${market.prefix ? `/${market.prefix}` : ''}${pagePath}`;
    return pageExist(url).then((ok) => ({ market, ok }));
  });

  if (useBannerFlow) {
    let targetMarket = null;
    for (const promise of fetchPromises) {
      const { market, ok } = await promise;
      if (ok) { targetMarket = market; break; }
    }
    if (!targetMarket) return;
    setLangRoutingConfig({ showBanner: true, showModal: false, markets: [targetMarket] });
    reserveBannerSpace();
  } else {
    // ACOM : supported market, show banner
    const results = await Promise.all(fetchPromises);
    const validatedMarkets = results.filter((r) => r.ok).map((r) => r.market);
    if (!validatedMarkets.length) return;
    setLangRoutingConfig({ showBanner: true, showModal: false, markets: validatedMarkets });
    reserveBannerSpace();
  }
}

export function preloadMarketsConfig(callback) {
  const config = getConfig();
  if (config.marketsConfig) return;
  const languageBannerEnabled = PAGE_URL.searchParams.get('languageBanner') ?? (getMetadata('languagebanner') || config.languageBanner);
  const masGeoDetect = PAGE_URL.searchParams.get('mas-geo-detection') ?? getMetadata('mas-geo-detection');
  const isMasGeoDetectionEnabled = ['on', 'true'].includes(masGeoDetect?.toLowerCase());
  if (languageBannerEnabled !== 'on' && !isMasGeoDetectionEnabled) return;
  const marketsUrl = getMarketsUrl();
  loadLink(marketsUrl, { as: 'fetch', crossorigin: 'anonymous', rel: 'preload', callback });
}

async function decorateDocumentExtras() {
  await decorateMeta();
  await decorateHeader();
  langBannerPromise = decorateLanguageBanner();
}

async function documentPostSectionLoading(config) {
  const injectBlock = getMetadata('injectblock');
  if (injectBlock) {
    import('./injectblock.js').then((module) => module.default(injectBlock));
  }

  decorateFooterPromo();
  import('../scripts/accessibility.js').then((accessibility) => {
    accessibility.default();
  });
  if (getMetadata('seotech-structured-data') === 'on' || getMetadata('seotech-video-url')) {
    import('../features/seotech/seotech.js').then((module) => module.default(
      { locationUrl: window.location.href, getMetadata, createTag, getConfig },
    ));
  }
  const richResults = getMetadata('richresults');
  if (richResults) {
    const { default: addRichResults } = await import('../features/richresults.js');
    addRichResults(richResults, { createTag, getMetadata });
  }
  loadFooter();
  if (config.experiment?.selectedVariant?.scripts?.length) {
    config.experiment.selectedVariant.scripts.forEach((script) => loadScript(script));
  }
  initSidekick();
  enhanceRum();

  const { default: delayed } = await import('../scripts/delayed.js');
  delayed([getConfig, getMetadata, loadScript, loadStyle, loadIms]);

  import('../martech/attributes.js').then((analytics) => {
    document.querySelectorAll('main > div').forEach((section, idx) => analytics.decorateSectionAnalytics(section, idx, config));
  });

  document.body.appendChild(createTag('div', { id: 'page-load-ok-milo', style: 'display: none;' }));
}

export function partition(arr, fn) {
  return arr.reduce(
    (acc, val, i, ar) => {
      acc[fn(val, i, ar) ? 0 : 1].push(val);
      return acc;
    },
    [[], []],
  );
}

const AEM_HOST_SEGMENT_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const AEM_HOST_SEGMENT_MAX_LENGTH = 63;

/**
 * Validates a repo/owner pair intended for use in an *.aem.live host and
 * returns the resulting origin, or null if either value is missing or does
 * not look like a safe AEM repo/owner segment. Guards against arbitrary host
 * injection via the `repo`/`owner` query params (VULN-38270).
 * @param {string} repo raw repo query parameter value
 * @param {string} owner raw owner query parameter value
 * @returns {string|null} origin, or null if repo/owner are missing or invalid
 */
export function getValidatedRepoOwnerOrigin(repo, owner) {
  if (!repo || !owner) return null;
  const cleanRepo = repo.trim().toLowerCase();
  const cleanOwner = owner.trim().toLowerCase();
  if (
    cleanRepo.length > AEM_HOST_SEGMENT_MAX_LENGTH
    || cleanOwner.length > AEM_HOST_SEGMENT_MAX_LENGTH
    || !AEM_HOST_SEGMENT_PATTERN.test(cleanRepo)
    || !AEM_HOST_SEGMENT_PATTERN.test(cleanOwner)
  ) return null;
  let url;
  try {
    url = new URL(`https://main--${cleanRepo}--${cleanOwner}.${SLD}.live`);
  } catch {
    // stricter URL parsers (e.g. Node) reject invalid punycode labels
    return null;
  }
  if (!url.hostname.endsWith(`.${SLD}.live`)) return null;
  return url.origin;
}

export const ADOBE_SHAREPOINT_HOSTNAME = 'adobe.sharepoint.com';
const ESCAPED_SHAREPOINT_HOSTNAME = ADOBE_SHAREPOINT_HOSTNAME.replace(/\./g, '\\.');
const GUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const GRAPH_SHAREPOINT_SITE_PATTERN = new RegExp(`^https://graph\\.microsoft\\.com/v1\\.0/sites/${ESCAPED_SHAREPOINT_HOSTNAME},${GUID_PATTERN},${GUID_PATTERN}$`);

/**
 * Pins `sharepoint.site` to Adobe's real Graph/SharePoint host, since
 * repo/owner validation alone can't guarantee a config isn't attacker-owned (VULN-38270).
 * @param {string} site raw `sharepoint.site` config value
 * @returns {string|null} the validated site value, or null if unsafe
 */
export function getValidatedSharePointSite(site) {
  if (typeof site !== 'string') return null;
  return GRAPH_SHAREPOINT_SITE_PATTERN.test(site) ? site : null;
}

async function loadFragments(section, selector) {
  const anchors = [...section.querySelectorAll(selector)];
  if (!anchors.length) return false;

  const { default: loadFragment } = await import('../blocks/fragment/fragment.js');
  await Promise.all(anchors.map((anchor) => loadFragment(anchor)));
  return true;
}

async function resolveHighPriorityFragments(section) {
  section.el.querySelectorAll('a[data-mep-lingo-block-swap], a[href*="#_inline"][data-mep-lingo]').forEach((a) => {
    const bName = a.dataset.mepLingoBlockSwap;
    const block = bName ? a.closest(`.${bName}`) : a.closest('.section > div[class]');
    if (block?.classList.contains('hide-block')) block.remove();
  });

  // Load in cascading order: section swaps → block swaps → inline fragments
  const hadSectionSwaps = await loadFragments(section.el, 'a[data-mep-lingo-section-swap]');
  const hadBlockSwaps = await loadFragments(section.el, 'a[data-mep-lingo-block-swap]');
  const hadInlineFrags = await loadFragments(section.el, 'a[href*="#_inline"]');

  if (hadSectionSwaps || hadBlockSwaps || hadInlineFrags) {
    const redecorated = await decorateSection(section.el, section.idx);
    section.blocks = redecorated.blocks;
    section.preloadLinks = redecorated.preloadLinks;
  }
}

async function processSection(section, config, {
  isLcpSection = false,
  loadsPostLCP = false,
  revealAfter,
} = {}) {
  await resolveHighPriorityFragments(section);
  const stylePromises = isLcpSection ? preloadBlockResources(section.blocks) : [];
  preloadBlockResources(section.preloadLinks);
  await Promise.all([
    decoratePlaceholders(section.el, config),
    decorateIcons(section.el, config),
  ]);
  const loadBlocks = [...stylePromises];
  if (section.preloadLinks.length) {
    const [modals, blocks] = partition(section.preloadLinks, (block) => block.classList.contains('modal'));
    await Promise.all(blocks.map((block) => loadBlock(block)));
    modals.forEach((block) => loadBlock(block));
  }

  section.blocks.forEach((block) => loadBlocks.push(loadBlock(block)));

  if (isLcpSection && langBannerPromise) await langBannerPromise;

  // Only move on to the next section when all blocks are loaded.
  await Promise.all(loadBlocks);

  await revealAfter;
  delete section.el.dataset.status;
  if (loadsPostLCP) await loadPostLCP(config);
  delete section.el.dataset.idx;
  return section.blocks;
}

function loadLingoIndexes(area = document) {
  const config = getConfig();
  const { locale } = config || {};
  if (locale?.base || locale?.base === '') {
    loadQueryIndexes(config.locale.prefix, [...area.querySelectorAll('.section a')].map((a) => a.href).filter(Boolean));
    return;
  }
  getGeoLocalePrefix().then((prefix) => {
    if (prefix) {
      loadQueryIndexes(prefix, [...area.querySelectorAll('.section a')].map((a) => a.href).filter(Boolean));
    }
  }).catch((e) => window.lana?.log(`Failed to get mep lingo prefix: ${e}`, { tags: 'lingo', severity: 'error' }));
}

function warmTypekit() {
  ['https://use.typekit.net', 'https://p.typekit.net']
    .forEach((href) => loadLink(href, { rel: 'preconnect', crossorigin: 'anonymous' }));
}

export async function loadArea(area = document) {
  const isDoc = area === document;
  let jsonLdOptions;
  let jsonLdInitScheduled = false;
  const scheduleJsonLdInit = () => {
    if (!jsonLdOptions || jsonLdInitScheduled) return;
    jsonLdInitScheduled = true;
    window.setTimeout(() => {
      import('../features/jsonld-graph-manager/jsonld-graph-manager.js')
        .then(({ default: initJsonLd }) => initJsonLd(jsonLdOptions))
        .catch((e) => window.lana?.log(`Failed to initialize JSON-LD graph manager: ${e}`, {
          tags: 'jsonld-graph-manager',
          severity: 'error',
        }));
    }, 0);
  };
  if (isDoc) {
    if (document.getElementById('page-load-ok-milo')) return;
    initRum();
    if (getMetadata('foundation') === 'c2') {
      warmTypekit();
      importFonts();
    }
    setCountry();
    preloadMarketsConfig();
    try {
      await checkForPageMods();
    } finally {
      // Post-LCP target changes are applied by loadPostLCP, which notifies once they land.
      if (getConfig().mep?.targetEnabled !== 'postlcp') notifyTargetReady();
    }
    initMepOverlay();
    appendHtmlToCanonicalUrl();
    appendSuffixToTitles();
    const jsonLdFlag = (PAGE_URL.searchParams.get('jsonld-graph-manager') || getMetadata('jsonld-graph-manager') || '').toLowerCase();
    if (jsonLdFlag === 'true') {
      jsonLdOptions = {
        bootScripts: [...document.querySelectorAll('script[type="application/ld+json"]')]
          .map((scriptEl) => ({ scriptEl, textContent: scriptEl.textContent })),
      };
    }
  }
  const config = getConfig();
  const isLingoActive = lingoActive();

  if (!langConfig && (config.languages || hasLanguageLinks(area))) {
    await loadLanguageConfig();
  }

  const htmlSections = [...area.querySelectorAll(isDoc ? 'body > main > div' : ':scope > div')];
  htmlSections.forEach((section) => { section.className = 'section'; section.dataset.status = 'pending'; });

  if (area.querySelector('a[href*="/fragments/"], a[data-mep-lingo-section-swap], a[data-mep-lingo-block-swap], a[href*="#_inline"]')) {
    loadLink(`${config.base}/blocks/fragment/fragment.js`, { rel: 'modulepreload', crossorigin: 'anonymous' });
  }

  if (isLingoActive) loadLingoIndexes(area);

  warmGeoIpSheet(config, htmlSections[0], isDoc);

  if (isDoc) {
    await decorateDocumentExtras();
    initModalEventListener();
  }

  const areaBlocks = [];
  const parallelCount = isDoc ? getParallelSectionCount() : 0;
  let lcpSectionId = parallelCount > 0 ? Math.min(parallelCount, htmlSections.length) - 1 : null;
  const parallelSections = [];
  htmlSections.slice(0, parallelCount).forEach((el, idx) => {
    const revealAfter = parallelSections[idx - 1];
    parallelSections[idx] = decorateSection(el, idx)
      .then((section) => processSection(section, config, { isLcpSection: true, revealAfter }))
      .catch(async (e) => {
        window.lana?.log(`Failed to load parallel section ${idx}: ${e}`, { tags: 'parallel-sections', severity: 'error' });
        await revealAfter;
        return [];
      })
      .then(async (sectionBlocks) => {
        if (idx === lcpSectionId) await loadPostLCP(config);
        return sectionBlocks;
      });
  });

  for (const [idx, htmlSection] of htmlSections.entries()) {
    let sectionBlocks = await parallelSections[idx];
    if (!sectionBlocks) {
      const section = await decorateSection(htmlSection, idx);
      const isLastSection = section.idx === htmlSections.length - 1;
      if (lcpSectionId === null && (section.blocks.length !== 0 || isLastSection)) {
        lcpSectionId = section.idx;
      }
      const isLcpSection = section.idx === lcpSectionId;
      sectionBlocks = await processSection(section, config, {
        isLcpSection,
        loadsPostLCP: isDoc && isLcpSection,
      });
    }
    areaBlocks.push(...sectionBlocks);
    if (isDoc && idx === lcpSectionId) scheduleJsonLdInit();

    areaBlocks.forEach((block) => {
      if (!block.className.includes('metadata')) block.dataset.block = '';
    });
  }

  if (isDoc) scheduleJsonLdInit();
  const currentHash = window.location.hash;
  if (currentHash) {
    scrollToHashedElement(currentHash, area);
  }

  if (isDoc) await documentPostSectionLoading(config);

  await loadDeferred(area, areaBlocks, config);
}

export const utf8ToB64 = (str) => window.btoa(unescape(encodeURIComponent(str)));
export const b64ToUtf8 = (str) => decodeURIComponent(escape(window.atob(str)));

export function parseEncodedConfig(encodedConfig) {
  try {
    return JSON.parse(b64ToUtf8(decodeURIComponent(encodedConfig)));
  } catch (e) {
    console.log(e);
  }
  return null;
}

export function createIntersectionObserver({ el, callback, once = true, options = {} }) {
  const io = new IntersectionObserver((entries, observer) => {
    entries.forEach(async (entry) => {
      if (entry.isIntersecting) {
        if (once) observer.unobserve(entry.target);
        callback(entry.target, entry);
      }
    });
  }, options);
  io.observe(el);
  return io;
}

export function loadLana(options = {}) {
  if (window.lana) return;

  const lanaError = (e) => {
    window.lana?.log(e.reason || e.error || e.message, { errorType: 'i', severity: 'error' });
  };

  window.lana = {
    log: async (...args) => {
      window.removeEventListener('error', lanaError);
      window.removeEventListener('unhandledrejection', lanaError);
      await import('./lana.js');
      return window.lana.log(...args);
    },
    debug: false,
    options,
  };

  window.addEventListener('error', lanaError);
  window.addEventListener('unhandledrejection', lanaError);
}

export const reloadPage = () => window.location.reload();
