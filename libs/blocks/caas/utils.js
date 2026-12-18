/* eslint-disable compat/compat */
/* eslint-disable no-underscore-dangle */
import {
  getConfig as pageConfigHelper,
  getCountry,
  getMetadata,
  loadScript,
  loadStyle,
  localizeLinkAsync,
} from '../../utils/utils.js';
import { getLingoActive } from '../../utils/lingo-active.js';
import { fetchWithTimeout } from '../utils/utils.js';
import getUuid from '../../utils/getUuid.js';
import { isHtmlIdentityEnabled } from '../../utils/caasIdentity.js';
import { isCollectionIdentityPolicyMiss, toCollectionIdentityUrl } from './collectionIdentity.js';

// A site whose cards are published under forced-`.html` identities must resolve
// authored url references the same way, or a collection's lookups would hash
// the extensionless url and miss every card. This applies to every authored
// reference list -- featuredCards, excludedCards and hideCtaIds -- plus the
// current-page id, because all of them are matched against the published
// contentId. The three lists share getCardsString, so a url and a uuid are
// interchangeable in any of them and the lists cannot drift apart; the
// current-page id is hashed on its own and shares only toCollectionIdentityUrl.
// Only a url-shaped value is resolved; any other authored value keeps its
// long-standing verbatim passthrough (see resolvableUrl).
//
// Opt in via the `caas-identity-html` metadata property. This is the CONSUMER
// side only, and it is NOT a single site-wide switch: the publishers carry
// their own flag (the `htmlIdentity` column in /.milo/caas/config.json and the
// bulk-publisher preset column), and every site that renders these cards by url
// needs this metadata -- including a site that merely features another site's
// cards in a collection. Believing it is one switch is what causes the silent
// miss described below.
//
// The metadata turns the policy on for the PAGE; whether it applies to a given
// url is then decided per url, because a single collection legitimately mixes
// sections that are hashed differently. Which sections those are is configured
// per site via the `caas-identity-extensionless-sections` metadata, and must
// match what the publishing side was given (see collectionIdentity.js). Both
// call sites that hash a url go through toCollectionIdentityUrl, which reads
// that configuration itself, so neither can apply the flag without it.
const htmlIdentityEnabled = () => isHtmlIdentityEnabled(getMetadata('caas-identity-html'));

// A missing opt-in produces no error: the lookup just silently returns a card
// that is not in the collection, which authors experience as "my featured card
// vanished" with nothing to correlate it to. This runs on a real Milo page, so
// lana is loaded here. Logged once per page
// because a collection can reference many in-scope links and they would all
// report the same single root cause.
let identityPolicyMissLogged = false;
const cardResolveFailuresLogged = new Set();

// Test-only. Both latches above are module-level by design, matching
// resetIdentityNoticesForTesting in tools/send-to-caas/auto-publish.js: that
// makes the "reports once, then stays quiet" behaviour untestable from a known
// state, because the first test to trip a given notice trips it for the rest
// of the file. Without this the once-per-list assertions silently become
// order-dependent and start passing against zero logs.
export const resetIdentityNoticesForTesting = () => {
  identityPolicyMissLogged = false;
  cardResolveFailuresLogged.clear();
};

const warnOnIdentityPolicyMiss = (link) => {
  if (identityPolicyMissLogged) return;
  // isCollectionIdentityPolicyMiss is given the site's extensionless sections,
  // so a link in one of them -- extensionless by design rather than by
  // omission -- is not reported. Otherwise the warning would fire on every
  // correctly authored blog link and train readers to ignore it.
  if (!isCollectionIdentityPolicyMiss(link, htmlIdentityEnabled())) return;
  identityPolicyMissLogged = true;
  window.lana?.log(
    `CaaS: card link whose id depends on the .html identity policy resolved with the policy off; set the 'caas-identity-html' metadata to 'true' or these cards will not resolve. Example: ${link}`,
    // sampleRate is explicit because lana defaults to 1, i.e. it drops ~99% of
    // calls; this is a rare per-page diagnostic, not volume telemetry.
    { tags: 'caas,htmlIdentity', severity: 'warning', sampleRate: 100 },
  );
};

// CaaS deep-link URL per wrapper element, keyed off-DOM for MEP preview (URL too large for data-*).
export const mepCaasConfigUrls = new WeakMap();

export const LANGS = {
  en: 'en',
  de: 'de',
  fr: 'fr',
  'fr-ca': 'fr-ca',
  ja: 'ja',
  ar: 'ar',
  ara: 'ar',
  arabic: 'ar',
  bg: 'bg',
  cs: 'cs',
  da: 'da',
  es: 'es',
  et: 'et',
  fi: 'fi',
  he: 'he',
  hu: 'hu',
  it: 'it',
  ko: 'ko',
  lt: 'lt',
  lv: 'lv',
  nl: 'nl',
  no: 'no',
  pl: 'pl',
  pt: 'pt',
  ro: 'ro',
  ru: 'ru',
  sk: 'sk',
  sl: 'sl',
  sv: 'sv',
  tr: 'tr',
  uk: 'uk',
  'zh-hant': 'zh-hant',
  th: 'th',
  fil: 'fil',
  id: 'id',
  ms: 'ms',
  vi: 'vi',
  hi: 'hi',
  el: 'el',
  '': 'en',
};

export const LOCALES = {
  // Americas
  ar: { ietf: 'es-AR' },
  br: { ietf: 'pt-BR' },
  ca: { ietf: 'en-CA' },
  ca_fr: { ietf: 'fr-CA' },
  cl: { ietf: 'es-CL' },
  co: { ietf: 'es-CO' },
  cr: { ietf: 'es-CR' },
  ec: { ietf: 'es-EC' },
  el: { ietf: 'es-EL' },
  gt: { ietf: 'es-GT' },
  la: { ietf: 'es-LA' },
  mx: { ietf: 'es-MX' },
  pe: { ietf: 'es-PE' },
  pr: { ietf: 'es-PR' },
  '': { ietf: 'en-US' },
  langstore: { ietf: 'en-US' },
  // EMEA
  africa: { ietf: 'en-africa' },
  gb: { ietf: 'xx-gb' },
  be_fr: { ietf: 'fr-BE' },
  be_en: { ietf: 'en-BE' },
  be_nl: { ietf: 'nl-BE' },
  be: { ietf: 'xx-be' },
  cy_en: { ietf: 'en-CY' },
  cy: { ietf: 'xx-cy' },
  dk: { ietf: 'da-DK' },
  de: { ietf: 'de-DE' },
  ee: { ietf: 'et-EE' },
  eg_ar: { ietf: 'ar-EG' },
  eg_en: { ietf: 'en-GB' },
  eg: { ietf: 'xx-eg' },
  es: { ietf: 'es-ES' },
  fr: { ietf: 'fr-FR' },
  gr_en: { ietf: 'en-GR' },
  gr_el: { ietf: 'el-GR' },
  gr: { ietf: 'xx-gr' },
  ie: { ietf: 'en-IE' },
  il_en: { ietf: 'en-IL' },
  il_he: { ietf: 'he-il' },
  il: { ietf: 'xx-il' },
  it: { ietf: 'it-IT' },
  kw_ar: { ietf: 'ar-KW' },
  kw_en: { ietf: 'en-GB' },
  kw: { ietf: 'xx-kw' },
  lv: { ietf: 'lv-LV' },
  lt: { ietf: 'lt-LT' },
  lu_de: { ietf: 'de-LU' },
  lu_en: { ietf: 'en-LU' },
  lu_fr: { ietf: 'fr-LU' },
  lu: { ietf: 'xx-lu' },
  hu: { ietf: 'hu-HU' },
  mt: { ietf: 'en-MT' },
  mena_en: { ietf: 'en-mena' },
  mena_ar: { ietf: 'ar-mena' },
  mena: { ietf: 'xx-mena' },
  ng: { ietf: 'en-NG' },
  nl: { ietf: 'nl-NL' },
  no: { ietf: 'no-NO' },
  pl: { ietf: 'pl-PL' },
  pt: { ietf: 'pt-PT' },
  qa_ar: { ietf: 'ar-QA' },
  qa_en: { ietf: 'en-GB' },
  qa: { ietf: 'xx-qa' },
  ro: { ietf: 'ro-RO' },
  sa_en: { ietf: 'en-sa' },
  ch_fr: { ietf: 'fr-CH' },
  ch_de: { ietf: 'de-CH' },
  ch_it: { ietf: 'it-CH' },
  ch: { ietf: 'xx-ch' },
  si: { ietf: 'sl-SI' },
  sk: { ietf: 'sk-SK' },
  fi: { ietf: 'fi-FI' },
  se: { ietf: 'sv-SE' },
  tr: { ietf: 'tr-TR' },
  ae_en: { ietf: 'en-ae' },
  uk: { ietf: 'en-GB' },
  at: { ietf: 'de-AT' },
  cz: { ietf: 'cs-CZ' },
  bg: { ietf: 'bg-BG' },
  ru: { ietf: 'ru-RU' },
  cis: { ietf: 'xx-cis' },
  ua: { ietf: 'uk-UA' },
  ae_ar: { ietf: 'ar-ae' },
  ae: { ietf: 'xx-ae' },
  sa_ar: { ietf: 'ar-sa' },
  sa: { ietf: 'xx-sa' },
  za: { ietf: 'en-ZA' },
  // Asia Pacific
  apac: { ietf: 'xx-apac' },
  hk: { ietf: 'xx-hk' },
  au: { ietf: 'en-AU' },
  hk_en: { ietf: 'en-HK' },
  in: { ietf: 'en-in' },
  id_id: { ietf: 'id-id' },
  id_en: { ietf: 'en-id' },
  id: { ietf: 'xx-id' },
  my_ms: { ietf: 'ms-my' },
  my_en: { ietf: 'en-my' },
  my: { ietf: 'xx-my' },
  nz: { ietf: 'en-nz' },
  ph_en: { ietf: 'en-ph' },
  ph_fil: { ietf: 'fil-PH' },
  ph: { ietf: 'xx-ph' },
  sg: { ietf: 'en-SG' },
  th_en: { ietf: 'en-th' },
  in_hi: { ietf: 'hi-in' },
  th_th: { ietf: 'th-th' },
  th: { ietf: 'xx-th' },
  cn: { ietf: 'zh-CN' },
  hk_zh: { ietf: 'zh-HK' },
  tw: { ietf: 'zh-TW' },
  jp: { ietf: 'ja-JP' },
  kr: { ietf: 'ko-KR' },
  vn_en: { ietf: 'en-vn' },
  vn_vi: { ietf: 'vi-VN' },
  vn: { ietf: 'xx-vn' },
  sea: { ietf: 'xx-sea' },
};

const URL_ENCODED_COMMA = '%2C';
export const fgHeaderName = 'X-Adobe-Floodgate';

const pageConfig = pageConfigHelper();
const pageLocales = Object.keys(pageConfig.locales || {});
const requestHeaders = [];

export function getPageLocale(currentPath, locales = pageLocales) {
  const possibleLocale = currentPath.split('/')[1];
  if (locales.includes(possibleLocale)) {
    return possibleLocale;
  }
  // defaults to en_US
  return '';
}

export const isValidUuid = (id) => /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(id);

export const loadStrings = async (
  url,
  pathname = window.location.pathname,
  locales = pageLocales,
) => {
  if (!url) return {};
  try {
    const locale = getPageLocale(pathname, locales);
    const localizedURL = new URL(url);
    if (localizedURL.hostname.includes('.hlx.')) {
      localizedURL.hostname = localizedURL.hostname.replace('.hlx.', '.aem.');
    }
    if (localizedURL.hostname.endsWith('.page')) {
      localizedURL.hostname = localizedURL.hostname.replace(/.page$/, '.live');
    }
    if (locale) {
      localizedURL.pathname = `${locale}${localizedURL.pathname}`;
    }
    let resp = await fetch(`${localizedURL}.plain.html`);
    if (!resp.ok) {
      resp = await fetch(`${url}.plain.html`);
    }
    if (!resp.ok) {
      return {};
    }
    const html = await resp.text();
    const parser = new DOMParser();
    const document = parser.parseFromString(html, 'text/html');
    const nodes = document.querySelectorAll('.string-mappings > div');
    return [...nodes].reduce((ans, parent) => {
      const children = parent.querySelectorAll('div');
      const key = children[0]?.innerText;
      const val = children[1]?.innerHTML;
      if (key) {
        ans[key] = val || '';
      }
      return ans;
    }, {});
  } catch (err) {
    return {};
  }
};

export const decodeCompressedString = async (txt) => {
  if (!window.DecompressionStream) {
    await import('../../deps/compression-streams-pollyfill.js');
  }
  const b64decode = (str) => {
    const binaryStr = window.atob(str);
    const bytes = new Uint8Array(new ArrayBuffer(binaryStr.length));
    binaryStr?.split('')
      .forEach((c, i) => (bytes[i] = c.charCodeAt(0)));
    return bytes;
  };

  const b64toStream = (b64) => new Blob([b64decode(b64)], { type: 'text/plain' }).stream();

  const decompressStream = async (stream) => new Response(
    // eslint-disable-next-line no-undef
    stream.pipeThrough(new DecompressionStream('gzip')),
  );

  const responseToJSON = async (response) => {
    const blob = await response.blob();
    return JSON.parse(await blob.text());
  };

  const stream = b64toStream(txt);
  const resp = await decompressStream(stream);
  return responseToJSON(resp);
};

export const loadCaasFiles = async () => {
  const searchParams = new URLSearchParams(document.location.search);
  const version = searchParams?.get('caasver') || 'stable';
  let cssFile = `https://www.adobe.com/special/chimera/caas-libs/${version}/app.css`;
  let jsFile = `https://www.adobe.com/special/chimera/caas-libs/${version}/main.min.js`;

  // for caas local development
  const host = searchParams?.get('caashost');
  if (host) {
    cssFile = `http://${host}.corp.adobe.com:5000/dist/app.css`;
    jsFile = `http://${host}.corp.adobe.com:5000/dist/main.js`;
  }

  // for caas alpha releases
  if (version === 'alpha') {
    cssFile = 'https://adobecom.github.io/caas/dist/app.css';
    jsFile = 'https://adobecom.github.io/caas/dist/main.source.js';
  }

  loadStyle(cssFile);
  await loadScript(`https://www.adobe.com/special/chimera/caas-libs/${version}/react.umd.js`);
  await loadScript(`https://www.adobe.com/special/chimera/caas-libs/${version}/react.dom.umd.js`);
  await loadScript(jsFile);
};

export const loadCaasTags = async (tagsUrl) => {
  let errorMsg = '';
  if (tagsUrl) {
    const urlObj = new URL(tagsUrl.startsWith('https://') || tagsUrl.startsWith('http://') ? tagsUrl : `https://${tagsUrl}`);
    if (urlObj.hostname !== window.location.hostname && !urlObj.searchParams.has('s')) {
      urlObj.searchParams.set('s', window.location.host);
    }
    try {
      const resp = await fetchWithTimeout(urlObj.toString());
      if (resp.ok) {
        const json = await resp.json();
        return {
          tags: json.namespaces.caas.tags,
          error: '',
        };
      }
    } catch (e) {
      errorMsg = 'Unable to fetch tags, loading backup tags.  Please check tags url in the Advanced Panel';
    }
  } else {
    errorMsg = 'Tags url is not defined in the Advanced Panel';
  }

  const { default: caasTags } = await import('../caas-config/caas-tags.js');
  return {
    tags: caasTags.namespaces.caas.tags,
    errorMsg,
  };
};

const getTags = (() => {
  let tags;
  return (async (tagsUrl) => {
    if (tags) return tags;

    tags = await loadCaasTags(tagsUrl);
    return tags;
  });
})();

const wrapInParens = (s) => `(${s})`;

const buildComplexQuery = (andLogicTags, orLogicTags, notLogicTags) => {
  let andQuery = andLogicTags
    .filter((tag) => tag.intraTagLogic !== '' && tag.andTags.length)
    .map((tag) => wrapInParens(tag.andTags.map((val) => `"${val}"`).join(`+${tag.intraTagLogic}+`)))
    .join('+AND+');

  let orQuery = orLogicTags
    .filter((tag) => tag.orTags.length)
    .map((tag) => wrapInParens(tag.orTags.map((val) => `"${val}"`).join('+AND+')))
    .join('+OR+');

  let notQuery = notLogicTags
    .filter((tag) => tag.intraTagLogicExclude !== '' && tag.notTags.length)
    .map((tag) => wrapInParens(tag.notTags.map((val) => `"${val}"`).join(`+${tag.intraTagLogicExclude}+`)))
    .join('+AND+');

  andQuery = andQuery.length ? wrapInParens(andQuery) : '';
  orQuery = orQuery.length ? wrapInParens(orQuery) : '';
  notQuery = notQuery.length ? wrapInParens(notQuery) : '';

  return (andQuery || orQuery)
    ? encodeURIComponent(`${andQuery}${
      andQuery && orQuery ? '+AND+' : ''}${orQuery}${
      (andQuery || orQuery) && notQuery ? '+AND+NOT+' : ''}${notQuery}`)
    : '';
};

const getSortOptions = (state, strs) => {
  const sortVals = {
    featured: 'Featured',
    dateDesc: 'Date: (Newest to Oldest)',
    dateAsc: 'Date: (Oldest to Newest)',
    modifiedDesc: 'Modified Date: (Newest to Oldest)',
    modifiedAsc: 'Modified Date: (Oldest to Newest)',
    eventSort: 'Events: (Live, Upcoming, OnDemand)',
    titleAsc: 'Title A-Z',
    titleDesc: 'Title Z-A',
    localFirst: 'Local Region First',
    localLast: 'Local Region Last',
    random: 'Random',
  };

  return Object.entries(sortVals).reduce((options, [key, defaultValue]) => {
    const fullKey = `sort${key.charAt(0).toUpperCase() + key.slice(1)}`;
    if (state[fullKey]) {
      options.push({
        label: strs[fullKey] || defaultValue,
        sort: key,
      });
    }
    return options;
  }, []);
};

const findTagById = (id, tags) => {
  let tagObj = Object.values(tags).find((tag) => tag.tagID === id);
  if (tagObj) return tagObj;

  Object.values(tags).some((tag) => {
    tagObj = findTagById(id, tag.tags);
    return tagObj;
  });

  return tagObj;
};

const alphaSort = (a, b) => {
  const itemA = a.label.toUpperCase();
  const itemB = b.label.toUpperCase();
  if (itemA < itemB) return -1;
  if (itemA > itemB) return 1;
  /* c8 ignore next */
  return 0;
};

const getLocalTitle = (tag, country, lang) => {
  const searchKey = `${lang}_${country}`.toLowerCase();
  return tag[`title.${searchKey}`]
  || tag[`title.${lang}`]
  || tag.title;
};

const getFilterObj = (
  { excludeTags, filterTag, icon, openedOnLoad },
  tags,
  state,
  country,
  lang,
) => {
  if (!filterTag?.[0]) return null;
  const tagId = filterTag[0];
  const tag = findTagById(tagId, tags);
  if (!tag) return null;
  const items = Object.values(tag.tags)
    .map((itemTag) => {
      if (excludeTags?.includes(itemTag.tagID)) return null;
      const titleLabel = getLocalTitle(itemTag, country, lang);
      return {
        id: itemTag.tagID,
        label: titleLabel.replace('&amp;', '&'),
      };
    })
    .filter((i) => i !== null)
    .sort(alphaSort);

  const filterObj = {
    id: tagId,
    openedOnLoad: !!openedOnLoad,
    items,
    group: getLocalTitle(tag, country, lang),
  };

  if (icon) {
    filterObj.icon = icon;
  }

  return filterObj;
};

const getCustomFilterObj = ({ group, filtersCustomItems, openedOnLoad }, strs = {}) => {
  if (!group) return null;

  const IN_BRACKETS_RE = /^{.*}$/;

  const items = filtersCustomItems.map((item) => ({
    id: item.customFilterTag[0],
    label: item.filtersCustomLabel?.match(IN_BRACKETS_RE)
      ? strs[item.filtersCustomLabel.replace(/{|}/g, '')]
      : item.filtersCustomLabel || '',
  }));

  const filterObj = {
    id: group,
    openedOnLoad: !!openedOnLoad,
    items,
    group: group?.match(IN_BRACKETS_RE)
      ? strs[group.replace(/{|}/g, '')]
      : group || '',
  };

  return filterObj;
};

const getCategoryArray = async (state, country, lang) => {
  const { tags } = await getTags(state.tagsUrl);
  const categories = Object.values(tags)
    .filter((tag) => tag.tagID === 'caas:product-categories')
    .map((tag) => tag.tags);

  const categoryItems = Object.entries(categories[0])
    .map(([key, value]) => ({
      group: key,
      id: value.tagID,
      title: value.title,
      icon: value.icon || '',
      items: Object.entries(value.tags)
        .map((tag) => getFilterObj({ excludeTags: [], filterTag: [tag[1].tagID], icon: '', openedOnLoad: false }, tags, state, country, lang))
        .filter((tag) => tag !== null),
    }));

  return [{ group: 'All Topics', title: 'All Topics', id: '', items: [] }, ...categoryItems];
};

const getFilterArray = async (state, country, lang, strs) => {
  if ((!state.showFilters || state.filters.length === 0) && state.filtersCustom?.length === 0) {
    return [];
  }

  const { tags } = await getTags(state.tagsUrl);
  const useCustomFilters = state.filterBuildPanel === 'custom';

  let filters = [];
  if (!useCustomFilters) {
    filters = state.filters
      .map((filter) => getFilterObj(filter, tags, state, country, lang))
      .filter((filter) => filter !== null);
  } else {
    filters = state.filtersCustom.length > 0
      ? state.filtersCustom.map((filter) => getCustomFilterObj(filter, strs))
      : [];
  }

  return filters;
};

const getCategoryMappings = async (state) => {
  if (!state.categoriesMappingFile) return {};
  const mappings = await fetch(state.categoriesMappingFile);
  if (mappings.ok) {
    const json = await mappings.json();
    const data = json.data || [];
    // Convert array to object keyed by id
    return data.reduce((entries, entry) => {
      entries[entry.id] = {
        label: entry.label,
        items: entry.items ? entry.items.split(',').map((item) => item.trim()) : [],
      };
      return entries;
    }, {});
  }
  return {};
};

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

// A page with no locale prefix (e.g. bacom's base English pages, which live
// directly at /products/... with no /en/) still has its first path segment
// extracted positionally by callers below — but that segment is real content,
// not a locale, and must not be mistaken for one just because it occupies
// that position in the URL. Trust it as a locale when either:
//  - it's one of this site's own known codes (a family's own base code, or
//    any family's regionalSites codes), or
//  - it's a real locale code in Milo's classic locale table (LOCALES) — e.g.
//    bacom's /uk/ pages: 'uk' isn't onboarded to bacom's Lingo mapping, but
//    it IS a real locale prefix, so it must fall through to the classic
//    non-LFL lookup rather than being swept into the unprefixed root family.
// Otherwise the path is unprefixed and belongs to the site's root ('/') family.
const resolveSiteLocaleStr = (siteLocalesData, uniqueSiteId, rawLocaleStr) => {
  if (!rawLocaleStr) return '';
  if (rawLocaleStr in LOCALES) return rawLocaleStr;
  const knownCodes = new Set();
  siteLocalesData
    .filter((entry) => entry.uniqueSiteId === uniqueSiteId)
    .forEach(({ baseSite, regionalSites }) => {
      const baseLocale = baseSite?.split('/')[1];
      if (baseLocale) knownCodes.add(baseLocale);
      (regionalSites || '')
        .split(',')
        .map((site) => site.trim().replace(/^\//, ''))
        .filter(Boolean)
        .forEach((code) => knownCodes.add(code));
    });
  return knownCodes.has(rawLocaleStr) ? rawLocaleStr : '';
};

let lingoSiteMappingPromise;
function fetchLingoSiteMapping(fqdn = 'www.adobe.com') {
  if (!lingoSiteMappingPromise) {
    lingoSiteMappingPromise = fetch(`https://www.adobe.com/federal/assets/data/lingo-site-mapping.json?${fqdn}`)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      });
  }
  return lingoSiteMappingPromise;
}

export function initBulkPublisherLingoMapping() {
  lingoSiteMappingPromise = fetch(
    'https://milo.adobe.com/federal/assets/data/lingo-site-mapping.json?bulkpublisher',
  ).then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  });
}

/**
 * Returns true when the path's locale is known to require Language First Localization,
 * false when it is known NOT to (e.g. English regional sites like gb, au, in, jp, kr),
 * null when the origin is not present in the lingo-site-mapping at all (unboarded data
 * stream — caller should default to non-LFL), or throws when the mapping fetch fails
 * (caller should surface the error rather than silently misclassifying the page).
 */
export async function isLingoLangFirstPath(origin, path, fqdn = 'www.adobe.com') {
  const configJson = await fetchLingoSiteMapping(fqdn);
  const siteQueryIndexMap = configJson['site-query-index-map']?.data ?? [];
  const siteLocalesData = configJson['site-locales']?.data ?? [];

  const matched = siteQueryIndexMap.find(
    ({ caasOrigin }) => caasOrigin?.toLowerCase() === origin.toLowerCase(),
  );
  if (!matched) return null;

  const { uniqueSiteId } = matched;

  let pathname = path;
  if (!path.startsWith('/')) {
    try {
      pathname = new URL(path.startsWith('http') ? path : `https://${path}`).pathname;
    } catch {
      pathname = `/${path.split('/').slice(1).join('/')}`;
    }
  }
  const rawLocaleStr = pathname.split('/')[1] || '';
  const localeStr = resolveSiteLocaleStr(siteLocalesData, uniqueSiteId, rawLocaleStr);

  let foundInMapping = false;
  let isEnglishRegional = false;

  for (const { uniqueSiteId: sid, baseSite, regionalSites } of siteLocalesData) {
    if (sid === uniqueSiteId) {
      const baseLocale = baseSite.split('/')[1] || '';
      if (localeStr === baseLocale) {
        foundInMapping = true;
        break;
      }
      if (isLocaleInRegionalSites(regionalSites, localeStr)) {
        foundInMapping = true;
        if (baseSite === '/') isEnglishRegional = true;
        break;
      }
    }
  }

  return foundInMapping && !isEnglishRegional;
}

// Some lingo-site-mapping base-site path segments don't match an existing
// caas:language tag id (e.g. the '/ara' base-site resolves to the 3-letter
// path segment 'ara', but the CaaS language taxonomy only has 'ar'). This maps
// those base-site segments to the tag id they should resolve to everywhere
// a base-site segment is compared against, or returned as, a language value.
const BASE_SITE_LANG_TAG_ALIASES = { ara: 'ar' };
const normalizeBaseSiteLang = (lang) => (
  Object.prototype.hasOwnProperty.call(BASE_SITE_LANG_TAG_ALIASES, lang)
    ? BASE_SITE_LANG_TAG_ALIASES[lang]
    : lang
);

async function getIsLingoLocale(origin, country, language, fqdn = 'www.adobe.com') {
  if (origin === 'news') return true;
  const configJson = await fetchLingoSiteMapping(fqdn);

  let siteId;
  let isKnownLingoSiteLocale = false;
  let isPermittedLingoSiteLocale = false;

  const siteQueryIndexMap = configJson['site-query-index-map']?.data ?? [];
  const siteLocalesData = configJson['site-locales']?.data ?? [];
  try {
    const matchedByOrigin = siteQueryIndexMap.find(({ caasOrigin }) => origin === caasOrigin);
    if (matchedByOrigin) {
      siteId = matchedByOrigin.uniqueSiteId;
    }
    isKnownLingoSiteLocale = siteLocalesData.some(({ uniqueSiteId, baseSite, regionalSites }) => {
      if (uniqueSiteId !== siteId) return false;
      // Compare country against the raw (un-normalized) base-site segment, not its
      // language-tag alias, so a normalized alias (e.g. 'ara' -> 'ar') can never
      // collide with an unrelated country code (e.g. 'ar' = Argentina).
      const rawBaseSegment = baseSite?.split('/')[1];
      const normalizedBaseLang = normalizeBaseSiteLang(rawBaseSegment);
      const matchesBase = country === rawBaseSegment;
      const langMatchesBase = normalizeBaseSiteLang(language) === normalizedBaseLang;
      const matchesRegional = isLocaleInRegionalSites(regionalSites, country, language);
      return matchesBase || matchesRegional || langMatchesBase;
    });

    if (isKnownLingoSiteLocale) {
      // determine if the country is allowed to be used for the langauge
      const baseSiteLocale = language === 'en' ? '' : normalizeBaseSiteLang(language);
      siteLocalesData
        .filter(({ uniqueSiteId }) => uniqueSiteId === siteId)
        .forEach(({ baseSite, regionalSites }) => {
          if (baseSiteLocale === baseSite || baseSiteLocale === normalizeBaseSiteLang(baseSite.split('/')[1])) {
            if (country === 'xx' || isLocaleInRegionalSites(regionalSites, country, language)) {
              isPermittedLingoSiteLocale = true;
            }
          }
        });
    }
  } catch (e) {
    window.lana?.log('Failed to load lingo-site-mapping.json:', e);
  }
  return isPermittedLingoSiteLocale;
}

async function getLangFirstParam(origin, country, language) {
  const fqdn = window.location.hostname;
  const isLingoLocale = await getIsLingoLocale(origin, country, language, fqdn);
  // if it's not a lingo locale, check if you're on a base site.
  if (!isLingoLocale && country !== 'xx') {
    return false;
  }
  return true;
}

async function getLingoSiteLocale(origin, path, fqdn = 'www.adobe.com') {
  const host = origin.toLowerCase();
  let lingoSiteMapping = {
    country: 'xx',
    language: 'en',
  };

  // Extract pathname from URL if path includes domain
  let pathname = path;
  if (path.includes('://') || !path.startsWith('/')) {
    try {
      const url = new URL(path.startsWith('http') ? path : `https://${path}`);
      pathname = url.pathname;
    } catch (e) {
      // If it doesn't start with /, try to extract pathname manually
      if (!path.startsWith('/')) {
        const pathParts = path.split('/');
        // Remove domain part (first element)
        pathname = `/${pathParts.slice(1).join('/')}`;
      }
    }
  }
  const rawLocaleStr = pathname.split('/')[1] || '';

  try {
    let siteId;
    const configJson = await fetchLingoSiteMapping(fqdn);

    const siteQueryIndexMap = configJson['site-query-index-map']?.data ?? [];
    const siteLocalesData = configJson['site-locales']?.data ?? [];

    // Map origin (caasOrigin) to uniqueSiteId for locale lookup
    const matchedByOrigin = siteQueryIndexMap.find(({ caasOrigin }) => host === caasOrigin);
    if (matchedByOrigin) {
      siteId = matchedByOrigin.uniqueSiteId;
    }
    const localeStr = resolveSiteLocaleStr(siteLocalesData, siteId, rawLocaleStr);
    // check if the localeStr is in the baseSite or regionalSites.
    // if not, use the og country/language logic
    if (!siteLocalesData.some(({ uniqueSiteId, baseSite, regionalSites }) => uniqueSiteId === siteId && (localeStr === baseSite.split('/')[1] || isLocaleInRegionalSites(regionalSites, localeStr)))) {
      // Not part of this site's Lingo mapping — fall back to the classic
      // Milo locale lookup using the raw (unresolved) path segment, since it
      // may still be a valid geo-locale prefix even though it isn't one of
      // this site's own Lingo codes.
      const locale = LOCALES[rawLocaleStr]?.ietf || 'en-US';
      /* eslint-disable-next-line prefer-const */
      let [currLang, currCountry] = locale.split('-');
      return {
        country: currCountry,
        language: currLang,
      };
    }

    siteLocalesData
      .filter(({ uniqueSiteId }) => uniqueSiteId === siteId)
      .forEach(({ baseSite, regionalSites }) => {
        const baseLocale = baseSite.split('/')[1];
        // baseLocale is '' for the root ('/') family, which has no code of its
        // own — skip it here and let the pre-initialized {xx, en} default
        // (above) stand, rather than overwriting it with a blank language.
        if (baseLocale && localeStr === baseLocale) {
          lingoSiteMapping = {
            country: 'xx',
            language: normalizeBaseSiteLang(baseLocale),
          };
          return;
        }
        if (isLocaleInRegionalSites(regionalSites, localeStr)) {
          if (baseSite === '/') {
            lingoSiteMapping = {
              country: localeStr,
              language: 'en',
            };
            return;
          }
          lingoSiteMapping = {
            country: localeStr,
            language: normalizeBaseSiteLang(baseLocale),
          };
        }
      });
    return lingoSiteMapping;
  } catch (e) {
    window.lana?.log(`Failed to load lingo-site-mapping.json: ${e}`, {
      tags: 'caas',
      severity: 'error',
    });
    lingoSiteMapping.fromFallback = true;
  }
  return lingoSiteMapping;
}

export const getLanguageFirstCountryAndLang = async (path, origin, fqdn) => {
  const localeArr = path.split('/');
  let langStr = 'en';
  let countryStr = 'xx';
  let fromFallback = false;
  if (origin.toLowerCase() === 'news') {
    langStr = LANGS[localeArr[1]] ?? LANGS[''] ?? 'en';
    countryStr = LOCALES[localeArr[2]] ?? 'xx';
    if (typeof countryStr === 'object') {
      countryStr = countryStr.ietf?.split('-')[1] ?? 'xx';
    }
  } else {
    const mapping = await getLingoSiteLocale(origin, path, fqdn);
    fromFallback = mapping.fromFallback === true;
    countryStr = LOCALES[mapping.country.toLowerCase()] ?? 'xx';
    if (typeof countryStr === 'object') {
      countryStr = countryStr.ietf?.split('-')[1] ?? 'xx';
    }
    langStr = mapping.language ?? 'en';
  }
  return {
    country: countryStr.toLowerCase(),
    lang: langStr.toLowerCase(),
    ...(fromFallback && { fromFallback: true }),
  };
};

export async function getCountryAndLang({ autoCountryLang, country, language, source }) {
  const locales = getMetadata('caas-locales') || '';
  const langFirst = await getLingoActive();
  let geoCountry = null;
  /* if it is a language first localized page don't use the milo locales.
    This can be changed after lang-first localization is supported from the milo utils */
  if (langFirst && autoCountryLang) {
    const pathArr = pageConfigHelper()?.pathname?.split('/') || [];
    let langStr = LANGS[pathArr[1]] ?? LANGS[''] ?? 'en';
    let countryStr = LOCALES[pathArr[2]] ?? 'xx';

    let fallbackCountry = countryStr;
    const fallbackLang = langStr;
    if (typeof fallbackCountry === 'object') {
      fallbackCountry = fallbackCountry.ietf?.split('-')[1] ?? 'xx';
    }

    const isNewsSource = Array.from([source].flat()).some((s) => s?.toLowerCase().includes('news'));

    if (!isNewsSource) {
      const primeSource = Array.from([source].flat())[0];
      const pathname = pageConfigHelper()?.pathname || window.location.pathname;
      const fqdn = window.location.hostname;
      const mapping = await getLanguageFirstCountryAndLang(pathname, primeSource, fqdn);

      countryStr = mapping.country || fallbackCountry;
      langStr = mapping.lang || fallbackLang;

      if (countryStr === 'xx') {
        try {
          geoCountry = await getCountry(true)
            || pageConfigHelper().mep?.countryIP;

          if (!geoCountry) {
            geoCountry = await getCountry();
          }

          if (geoCountry) {
            const isLingoLocale = await getIsLingoLocale(primeSource, geoCountry, langStr, fqdn);
            if (isLingoLocale) countryStr = geoCountry.toLowerCase();
          }
        } catch (error) {
          window?.lana?.log(`GEO IP lookup failed, fallback to URL path. ${error}`, { tags: 'caas,geo-ip' });
        }
      }
    }

    if (isNewsSource && typeof countryStr === 'object') {
      countryStr = countryStr.ietf?.split('-')[1] ?? 'xx';
    }

    return {
      country: countryStr,
      language: langStr,
      geoCountry,
      locales,
    };
  }
  if (autoCountryLang) {
    const prefix = pageConfigHelper()?.locale?.prefix?.replace('/', '') || '';
    const locale = LOCALES[prefix]?.ietf || 'en-US';
    /* eslint-disable-next-line prefer-const */
    let [currLang, currCountry] = locale.split('-');

    return {
      country: currCountry,
      language: currLang,
      geoCountry,
      locales,
    };
  }
  return {
    country: country ? country.split('/').pop() : 'US',
    language: language ? language.split('/').pop() : 'en',
    geoCountry,
    locales,
  };
}

/**
 * Finds the matching tuple and returns its index.
 * Looks for 'X-Adobe-Floodgate' in [['X-Adobe-Floodgate', 'pink'], ['a','b']]
 * @param {*} fgHeader fgHeader
 * @returns tupleIndex
 */
const findTupleIndex = (fgHeader) => {
  const matchingTupleIndex = requestHeaders.findIndex((element) => element[0] === fgHeader);
  return matchingTupleIndex;
};

/**
 * Adds the floodgate header to the Config of ConsonantCardCollection
 * headers: [['X-Adobe-Floodgate', 'pink'], ['OtherHeader', 'Value']]
 * @param {*} state state
 * @returns requestHeaders
 */
const addFloodgateHeader = (state) => {
  requestHeaders.splice(findTupleIndex(fgHeaderName, 1));
  if (state.fetchCardsFromFloodgateTree) {
    requestHeaders.push([fgHeaderName, state.floodgateColor]);
  }
  return requestHeaders;
};

export function arrayToObj(input = []) {
  const obj = {};
  if (!Array.isArray(input)) {
    // eslint-disable-next-line no-param-reassign
    input = [];
  }
  input.forEach((item) => {
    if (item.key && item.value) {
      obj[item.key] = item.value;
    }
  });
  return obj;
}

const addMissingStateProps = (state) => {
  // eslint-disable-next-line no-use-before-define
  Object.entries(defaultState).forEach(([key, val]) => {
    if (state[key] === undefined) {
      state[key] = val;
    }
  });
  return state;
};

// Only a url is resolved to an id. Anything else is passed through verbatim,
// which is what getContentIdStr did for every value before url support
// existed. This matters beyond tidiness: the collection bundle matches
// hideCtaIds against both the authored value and its rolling hash
// (`hideCtaIds.concat(hideCtaIds.map((id) => rollingHash(id, ...)))`), so an
// authored short id works there today. Hashing it would turn it into a
// different string that matches neither form, silently un-hiding a CTA on
// every tenant -- a change this per-url work has no reason to make.
//
// A scheme is NOT required of the author. Card identity is a hash of the
// SCHEME-LESS url, so `business.adobe.com/resources/x` is a perfectly ordinary
// authored value; requiring `https://` would stop resolving it and regress
// featured cards. A host-shaped first segment is the discriminator, which no
// legacy short id has.
//
// The value is TRIMMED before anything else, because the trimmed value is also
// what must be hashed: deciding on one string and hashing another leaves stray
// whitespace in the hash input, which matches nothing.
// A SCHEME is always returned, even though the authored value need not carry
// one. localizeLinkCore opens with `new URL(href)` and has a blanket
// `catch { return href; }`, so a scheme-less value throws there and comes back
// UNLOCALIZED while a schemed one gets the page prefix prepended -- on a /de
// page the two shapes of one authored link resolve different cards. This file
// routes excludedCards and hideCtaIds through here, where a miss fails open and
// the content the author removed comes back. The scheme is
// stripped again in toCollectionIdentityUrl before hashing.
const resolvableUrl = (value) => {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  // The host test runs on the post-scheme remainder rather than being
  // short-circuited by it: `https://` alone would otherwise be classified
  // resolvable, hash the empty string and inject a deterministic garbage id.
  const bare = trimmed.replace(/^https?:\/\//i, '');
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+(?::\d+)?([/?#]|$)/i.test(bare)) return null;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${bare}`;
};

// The authoring contract for the three reference lists, exported so the
// configurator validates against the resolver itself rather than restating it.
// featuredCards, excludedCards and hideCtaIds all resolve through the same
// getCardsString helper, so a url and a uuid are interchangeable in each.
//
// Deliberately narrower than what the block TOLERATES. A legacy short id is
// passed through verbatim and does work in hideCtaIds, which the collection
// bundle matches against both the authored value and its rolling hash -- but
// it does nothing in featuredCards or excludedCards, because Chimera ignores a
// non-uuid id. One validator serves all three, so it marks the value that only
// works in one of them. Advisory only: FormInput styles an invalid value, it
// does not reject it, and the hideCtaIds subTitle says so.
export const isResolvableCardReference = (value) => {
  const trimmed = typeof value === 'string' ? value.trim() : value;
  return isValidUuid(trimmed) || !!resolvableUrl(trimmed);
};

const fetchUuidForCard = async (card, listName = 'cards') => {
  // Trimmed up front so that every branch agrees. resolvableUrl trims, but the
  // uuid test and the verbatim passthrough did not: a pasted uuid with stray
  // whitespace failed the anchored uuid regex, failed the host test, and was
  // then returned RAW into excludeIds, where it matches nothing -- so the
  // exclusion silently does not apply and the removed card comes back.
  const contentId = typeof card.contentId === 'string' ? card.contentId.trim() : card.contentId;
  if (!contentId) {
    return null;
  }
  const url = resolvableUrl(contentId);
  if (isValidUuid(contentId) || !url) {
    return contentId;
  }
  try {
    const localizedLink = await localizeLinkAsync(url, null, true);
    const localizedUrl = new URL(String(localizedLink));
    // Publishers identify pages by origin and pathname, not tracking or anchor suffixes.
    const link = `${localizedUrl.origin}${localizedUrl.pathname}`;
    warnOnIdentityPolicyMiss(link);
    // toCollectionIdentityUrl strips the scheme the same way the publishers do.
    // The old split('https://') missed http:// entirely, leaving the scheme on
    // the hash input so the id could never match the published card.
    return await getUuid(toCollectionIdentityUrl(link, htmlIdentityEnabled()));
  } catch (error) {
    // A dropped reference is otherwise invisible: the id simply never reaches
    // Chimera, so an excluded card reappears or a featured card does not
    // surface, with nothing for an author or an operator to correlate against.
    //
    // The list is named because the consequences are not comparable: a dropped
    // featuredCards id is cosmetic, while a dropped excludedCards or hideCtaIds
    // id FAILS OPEN -- content the author deliberately removed comes back. The
    // cause is included because an unavailable crypto.subtle (insecure context)
    // and a localization failure are otherwise indistinguishable here, and the
    // first fails every reference on the page rather than one.
    //
    // Logged once per LIST, not once per page: these failures are systemic
    // rather than per-card, so sampling every reference would report one root
    // cause many times -- but a single page-wide latch is worse. The lists
    // resolve in a fixed order with featuredCards first, so a page-wide latch
    // lets the cosmetic failure permanently suppress the fail-open one, which
    // is the signal that actually matters.
    if (!cardResolveFailuresLogged.has(listName)) {
      cardResolveFailuresLogged.add(listName);
      window.lana?.log(
        `CaaS: could not resolve an authored ${listName} reference to an id: ${card.contentId} | ${error?.message || error}`,
        {
          tags: 'caas,card-resolve',
          severity: listName === 'featuredCards' ? 'warning' : 'error',
          sampleRate: 100,
        },
      );
    }
    return null;
  }
};

const getCardsString = async (cards = [], listName = 'cards') => {
  const uuids = await Promise.all(cards.map(async (card) => {
    const uuid = await fetchUuidForCard(card, listName);
    return uuid !== null ? uuid : undefined;
  }));
  return uuids.filter(Boolean).join('%2C');
};

export const stageMapToCaasTransforms = (config) => {
  if (config.env?.name === 'prod' || !config.stageDomainsMap) return {};
  const { href, hostname } = window.location;
  const matchedRules = Object.entries(config.stageDomainsMap)
    .find(([domain]) => new RegExp(domain).test(href));
  if (!matchedRules) return {};
  const [, domainsMap] = matchedRules;
  return {
    enabled: true,
    hostnameTransforms: Object.keys(domainsMap).map((d) => ({
      from: d,
      to: domainsMap[d] === 'origin' ? `${d.includes('https') ? 'https://' : ''}${hostname}` : domainsMap[d],
    })),
  };
};

/**
 * Extracts the graybox experience ID from the current URL
 * Supports formats:
 * - https://[exn].[pn]-graybox.adobe.com/[path].html
 * - https://stage--[pn]-graybox–adobecom.aem.page/[exn]/[path]
 * @param {string} [hostname] - Optional hostname, defaults to window.location.hostname
 * @param {string} [pathname] - Optional pathname, defaults to window.location.pathname
 * @returns {string|null} The experience ID or null if not found
 */
export const getGrayboxExperienceId = (
  hostname = window.location?.hostname || '',
  pathname = window.location?.pathname || '',
) => {
  // Only allow trusted Adobe graybox domains
  const isAdobeGraybox = /^[^.]+\.([a-z-]+-)?graybox\.adobe\.com$/.test(hostname);
  const isStageGraybox = (
    (hostname.endsWith('.aem.page') || hostname.endsWith('.aem.live'))
    && hostname.includes('graybox')
  );

  // Check for graybox.adobe.com format: https://[exn].[pn]-graybox.adobe.com/[path].html
  if (isAdobeGraybox) {
    const parts = hostname.split('.');
    if (parts.length >= 3 && (parts[1] === 'graybox' || parts[1].includes('-graybox'))) {
      return parts[0]; // Return the experience ID (first part)
    }
  }

  // Check for stage format: https://stage--[pn]-graybox–adobecom.aem.page/[exn]/[path]
  if (isStageGraybox) {
    const pathParts = pathname.split('/').filter(Boolean);
    if (pathParts.length > 0) {
      return pathParts[0]; // Return the experience ID (first path segment)
    }
  }

  return null;
};

export const getProducts = async (state) => {
  try {
    const { tags } = await getTags(state.tagsUrl);
    return tags?.mnemonics?.tags || {};
  } catch (e) {
    window.lana?.log(`Failed to fetch CaaS products: ${e.message}`, { tags: 'caas' });
    return {};
  }
};

/**
 * Chimera returns cards in order, with featured cards first. With the default `featured` sort
 * the card library keeps that order, so when users can't filter, search or re-sort, only the
 * first `totalCardsToShow` cards are ever shown and the rest of `collectionSize` is unused.
 * Other sorts (and event filters) need the full set, including to backfill slots left by
 * featured cards that are unavailable.
 */
export const getRequestSize = (state) => {
  const collectionSize = parseInt(state.collectionSize, 10);
  if (!collectionSize) return state.totalCardsToShow;
  if (state.sortDefault !== 'featured' || state.filterEvent?.length) return state.collectionSize;

  const shownLimit = parseInt(state.totalCardsToShow, 10);
  if (!(shownLimit > 0) || collectionSize <= shownLimit) return state.collectionSize;

  const hasUserControls = state.sortEnablePopup
    || state.showFilters
    || state.showSearch
    || state.showBookmarksFilter
    || state.onlyShowBookmarkedCards
    || state.partialLoadEnabled
    || state.container === 'categories';
  return hasUserControls ? state.collectionSize : shownLimit;
};

export const getConfig = async (originalState, strs = {}) => {
  const state = addMissingStateProps(originalState);
  const originSelection = Array.isArray(state.source) ? state.source.join(',') : state.source;
  const { country, language, locales, geoCountry } = await getCountryAndLang(state);
  const featuredCards = state.featuredCards ? await getCardsString(state.featuredCards, 'featuredCards') : '';
  const excludedCards = state.excludedCards ? await getCardsString(state.excludedCards, 'excludedCards') : '';
  const hideCtaIds = state.hideCtaIds ? await getCardsString(state.hideCtaIds, 'hideCtaIds') : '';
  const hideCtaTags = state.hideCtaTags ? state.hideCtaTags : [];
  const targetActivity = state.targetEnabled
  && state.targetActivity ? `/${encodeURIComponent(state.targetActivity)}.json` : '';
  const flatFile = targetActivity ? '&flatFile=false' : '';
  const localesQueryParam = locales ? `&locales=${locales}` : '';
  const debug = (state.showIds && document.location.pathname.includes('/tools/caas'))
    || state.container === 'categories'
    ? '&debug=true' : '';
  const collectionTags = state.includeTags ? state.includeTags.join(',') : '';
  const excludeContentWithTags = state.excludeTags ? state.excludeTags.join(',') : '';

  const complexQuery = buildComplexQuery(state.andLogicTags, state.orLogicTags, state.notLogicTags);

  const caasRequestHeaders = addFloodgateHeader(state);

  const grayboxExperienceId = getGrayboxExperienceId();
  const grayboxExperienceParam = grayboxExperienceId ? `&gbExperienceID=${grayboxExperienceId}` : '';
  const geoCountryParam = geoCountry ? `&geoCountry=${geoCountry}` : '';

  const isLingoActive = await getLingoActive();
  let isLingoSite = false;
  if (isLingoActive) {
    isLingoSite = await getLangFirstParam(originSelection.split(',')[0], country, language);
  }
  // handle news source separately as it is not a lingo site
  if (originSelection?.toLowerCase().includes('news') && isLingoActive) {
    isLingoSite = 'true';
  }
  const getLingoResults = (isLingoActive && isLingoSite) ? 'true' : 'false';
  const langFirst = state.langFirst ? `&langFirst=${getLingoResults}` : '';

  const navigationStyle = state.container === 'carousel'
    && state.paginationAnimationStyle.includes('Modern')
    && state.useLightControls
    ? `${state.paginationAnimationStyle}-light`
    : state.paginationAnimationStyle;

  const currentPage = `${window.location.hostname}${window.location.pathname}`;
  let currentPageUuid = null;
  try {
    const identityUrl = toCollectionIdentityUrl(currentPage, htmlIdentityEnabled());
    currentPageUuid = await getUuid(identityUrl);
  } catch (error) {
    // The cause and the options are separate arguments: passing the Error as
    // the second argument gave lana an options object with no sampleRate, and
    // its default of 1 drops ~99% of calls -- so this almost never arrived.
    window.lana?.log(
      `Could not get UUID for current page: ${currentPage} | ${error?.message || error}`,
      // A distinct tag from the authored-reference failures: this is the
      // page's OWN identity, so it fails alone rather than per reference.
      { tags: 'caas,page-identity', severity: 'error', sampleRate: 100 },
    );
  }

  let excludedCardsWithCurrent;
  if (currentPageUuid) {
    if (excludedCards) {
      excludedCardsWithCurrent = `${excludedCards}%2C${currentPageUuid}`;
    } else {
      excludedCardsWithCurrent = currentPageUuid;
    }
  } else {
    excludedCardsWithCurrent = excludedCards;
  }

  const products = state.detailsTextOption.startsWith('product') ? await getProducts(state) : {};

  const config = {
    style: state.cardStyle.startsWith('c2-') ? 'consonant-2' : '',
    collection: {
      mode: state.theme,
      layout: {
        type: state.layoutType,
        gutter: state.gutter,
        container: state.container,
      },
      button: { style: state.collectionBtnStyle },
      resultsPerPage: state.resultsPerPage,
      endpoint: `https://${state.endpoint
      }${targetActivity
      }?originSelection=${originSelection
      }&contentTypeTags=${state.contentTypeTags.join().toLowerCase()
      }&secondSource=${state.showSecondarySource ? state.secondarySource.join(',') : []
      }&secondaryTags=${state.showSecondarySource ? state.secondaryTags.join(',').toLowerCase() : []
      }&collectionTags=${collectionTags.toLowerCase()
      }&excludeContentWithTags=${excludeContentWithTags.toLowerCase()
      }&language=${language
      }&country=${country
      }&complexQuery=${complexQuery
      }&excludeIds=${excludedCardsWithCurrent
      }&currentEntityId=&featuredCards=${featuredCards
      }&environment=&draft=${state.draftDb
      }&size=${getRequestSize(state)
      }${geoCountryParam
      }${localesQueryParam
      }${debug
      }${flatFile
      }${grayboxExperienceParam
      }${langFirst}`,
      fallbackEndpoint: state.fallbackEndpoint,
      totalCardsToShow: state.totalCardsToShow,
      showCardBadges: state.showCardBadges,
      cardStyle: state.cardStyle,
      showTotalResults: state.showTotalResults,
      i18n: {
        prettyDateIntervalFormat:
          strs.prettyDateIntervalFormat || '{ddd}, {LLL} {dd} | {timeRange} {timeZone}',
        totalResultsText: strs.totalResults || '{total} results',
        title: state.collectionTitle?.match(/^{.*}$/) ? strs[state.collectionTitle.replace(/{|}/g, '')] : state.collectionTitle || '',
        titleHeadingLevel: state.titleHeadingLevel,
        cardTitleAccessibilityLevel: state.cardTitleAccessibilityLevel,
        onErrorTitle: strs.onErrorTitle || 'Sorry there was a system error.',
        onErrorDescription: strs.onErrorDesc
          || 'Please try reloading the page or try coming back to the page another time.',
        lastModified: strs.lastModified || 'Last modified {date}',
        playVideo: strs.playVideo || 'Play, {cardTitle}',
        nextCards: strs.nextCards || 'Next Cards',
        prevCards: strs.prevCards || 'Previous Cards',
        sortBy: strs.sortBy || 'Sort by',
      },
      detailsTextOption: state.detailsTextOption,
      hideDateInterval: state.hideDateInterval,
      dynamicCTAForLiveEvents: state.dynamicCTAForLiveEvents,
      setCardBorders: state.setCardBorders,
      showFooterDivider: state.showFooterDivider,
      useOverlayLinks: state.useOverlayLinks,
      useCenterVideoPlay: state.useCenterVideoPlay,
      partialLoadWithBackgroundFetch: {
        enabled: state.partialLoadEnabled,
        partialLoadCount: state.partialLoadCount,
      },
      collectionButtonStyle: state.collectionBtnStyle,
      banner: {
        register: {
          description: strs.registrationText || 'Sign Up',
          url: strs.registrationUrl || '#registration',
        },
        upcoming: { description: strs.upComingText || 'Upcoming' },
        live: { description: strs.liveText || 'Live' },
        onDemand: { description: strs.onDemandText || 'On Demand' },
      },
      useLightText: state.useLightText,
      disableBanners: state.disableBanners,
      reservoir: {
        sample: state.sortReservoirSample,
        pool: state.sortReservoirPool,
      },
      ctaAction: state.ctaAction,
      cardHoverEffect: state.cardHoverEffect || 'default',
      additionalRequestParams: arrayToObj(state.additionalRequestParams),
      ...(state.useRoundedCorners
          && { useRoundedCorners: !!state.useRoundedCorners }),
      // Only include bladeCard when explicitly configured
      ...((state.bladeCardReverse || state.bladeCardLightText || state.bladeCardTransparent)
      && {
        bladeCard: {
          reverse: !!state.bladeCardReverse,
          lightText: !!state.bladeCardLightText,
          transparent: !!state.bladeCardTransparent,
        },
      }),
      // Include editorialOpenVariant if necessary
      ...((state.cardStyle === 'editorial-card' && state.editorialCardOpenVariant)
        && { editorialOpenVariant: !!state.editorialCardOpenVariant }),

      // Include flexCardOptions when configured
      ...((state.cardStyle === 'flex-card'
        && (state.flexCardImageOptions !== 'default'
          || state.flexCardTextAlign !== 'text-left'
          || state.flexCardTextSize !== 'default'
          || state.flexCardHideDetails
          || state.flexCardHideTitle
          || state.flexCardHideDescription
          || state.flexCardShowDateOnFooter))
        && {
          flexCard: {
            imageOption: state.flexCardImageOptions,
            textAlign: state.flexCardTextAlign,
            textSize: state.flexCardTextSize,
            hideDetails: !!state.flexCardHideDetails,
            hideTitle: !!state.flexCardHideTitle,
            hideDescription: !!state.flexCardHideDescription,
            showDateOnFooter: !!state.flexCardShowDateOnFooter,
          },
        }
      ),
      // Include c2SmallCardOptions when configured
      ...((state.cardStyle === 'c2-small-card'
        && (state.c2SmallHideImage
          || state.c2SmallHideLogo
          || state.c2SmallHideIcon
          || state.c2SmallHideDetailsText
          || state.c2SmallHideTitle
          || state.c2SmallHideCTAs))
        && {
          c2SmallCard: {
            hideImage: !!state.c2SmallHideImage,
            hideLogo: !!state.c2SmallHideLogo,
            hideIcon: !!state.c2SmallHideIcon,
            hideDetailsText: !!state.c2SmallHideDetailsText,
            hideTitle: !!state.c2SmallHideTitle,
            hideCTAs: !!state.c2SmallHideCTAs,
          },
        }
      ),
      // Include c2HorizontalCardOptions when configured
      ...((state.cardStyle === 'c2-horizontal-card'
        && (state.c2HorizontallHideDescription))
        && {
          c2HorizontalCard:
          { hideDescription: !!state.c2HorizontallHideDescription },
        }
      ),
      c2CardBackground: state.c2CardBackground || 'default',
    },
    hideCtaIds: hideCtaIds.split(URL_ENCODED_COMMA),
    hideCtaTags,
    featuredCards: featuredCards.split(URL_ENCODED_COMMA),
    filterPanel: {
      enabled: state.showFilters,
      eventFilter: state.filterEvent || [],
      type: state.showFilters ? state.filterLocation : 'left',
      showEmptyFilters: state.filtersShowEmpty,
      filters: await getFilterArray(state, country, language, strs),
      categories: await getCategoryArray(state, country, language),
      filterLogic: state.filterLogic,
      categoryMappings: await getCategoryMappings(state) || {},
      i18n: {
        leftPanel: {
          header: strs.filterLeftPanel || 'Refine Your Results',
          c2header: strs.filterLeftPanel || 'Results',
          clearAllFiltersText: strs.filterClearAll || 'Clear All',
          clearAllFiltersAriaLabel: strs.filterClearAllAriaLabel || 'Clear all filters',
          mobile: {
            filtersBtnLabel: strs.filterMobileButton || 'Filters',
            panel: {
              header: strs.filterMobilePanel || 'Filter by',
              totalResultsText: strs.totalResults || '{total} results',
              applyBtnText: strs.filterApply || 'Apply',
              clearFilterText: strs.filterClear || 'Clear',
              doneBtnText: strs.filterDone || 'Done',
            },
            group: {
              totalResultsText: strs.totalResults || '{total} results',
              applyBtnText: strs.filterApply || 'Apply',
              clearFilterText: strs.filterClear || 'Clear',
              doneBtnText: strs.filterDone || 'Done',
            },
          },
        },
        topPanel: {
          groupLabel: strs.filterGroupLabel || 'Filters:',
          clearAllFiltersText: strs.filterClearAll || 'Clear All',
          clearAllFiltersAriaLabel: strs.filterClearAllAriaLabel || 'Clear all filters',
          moreFiltersBtnText: strs.filtermore || 'More Filters +',
          mobile: {
            group: {
              totalResultsText: strs.totalResults || '{total} results',
              applyBtnText: strs.filterApply || 'Apply',
              clearFilterText: strs.filterClear || 'Clear',
              doneBtnText: strs.filterDone || 'Done',
            },
          },
        },
      },
    },
    sort: {
      enabled: state.sortEnablePopup,
      defaultSort: state.sortDefault,
      options: getSortOptions(state, strs),
      ...((state.sortDefault === 'localFirst' || state.sortLocalFirst)
        && state.sortLocalFirstRecencyThreshold !== null
        ? { localFirstRecencyThreshold: state.sortLocalFirstRecencyThreshold }
        : {}),
    },
    pagination: {
      animationStyle: navigationStyle,
      enabled: state.paginationEnabled,
      resultsQuantityShown: state.paginationQuantityShown,
      loadMoreButton: {
        style: state.loadMoreBtnStyle,
        useThemeThree: state.paginationUseTheme3,
      },
      type: state.paginationType,
      i18n: {
        loadMore: {
          btnText: strs.pgLoadMore || 'Load more',
          resultsQuantityText: strs.pgLoadMoreResultsQty || '{start} of {end} displayed',
        },
        paginator: {
          resultsQuantityText: strs.pgResultsQuantity || '{start} - {end} of {total} results',
          prevLabel: strs.pgPrevious || 'Prev',
          nextLabel: strs.pgNext || 'Next',
        },
      },
    },
    bookmarks: {
      showOnCards: state.showBookmarksOnCards,
      leftFilterPanel: {
        bookmarkOnlyCollection: state.onlyShowBookmarkedCards,
        showBookmarksFilter: state.showBookmarksFilter,
        selectBookmarksIcon: state.bookmarkIconSelect,
        unselectBookmarksIcon: state.bookmarkIconUnselect,
      },
      i18n: {
        leftFilterPanel: { filterTitle: strs.bmFilterTitle || 'My favorites' },
        card: {
          saveText: strs.bmSaveCard || 'Save Card',
          unsaveText: strs.bmUnsaveCard || 'Unsave Card',
        },
      },
    },
    search: {
      enabled: state.showSearch,
      searchFields: state.searchFields,
      i18n: {
        noResultsTitle: strs.searchNoResults || 'No Results Found',
        noResultsDescription:
          strs.searchNoResultsDesc || 'Try checking your spelling or broadening your search.',
        leftFilterPanel: {
          searchTitle: strs.searchTitle || 'Search',
          searchPlaceholderText: strs.searchPlaceholder || 'Search Here',
        },
        topFilterPanel: { searchPlaceholderText: strs.searchPlaceholder || 'Search Here' },
        filterInfo: { searchPlaceholderText: strs.searchPlaceholder || 'Search Here' },
      },
    },
    language,
    country,
    analytics: {
      trackImpressions: state.analyticsTrackImpression || '',
      collectionIdentifier: state.analyticsCollectionName,
    },
    target: {
      enabled: state.targetEnabled || '',
      lastViewedSession: state.lastViewedSession || '',
    },
    customCard: ['card', `return \`${state.customCard}\``],
    linkTransformer: pageConfig.caasLinkTransformer || stageMapToCaasTransforms(pageConfig),
    headers: caasRequestHeaders,
    products,
  };
  return config;
};

export const initCaas = async (state, caasStrs, el) => {
  window.dexter = window.dexter || {}; // required for caas modals

  const caasEl = el || document.getElementById('caas');
  if (!caasEl) return;

  const appEl = caasEl.parentElement;
  const preservedConfigUrl = mepCaasConfigUrls.get(caasEl);
  caasEl.remove();

  const newEl = document.createElement('div');
  newEl.id = 'caas';
  newEl.className = 'caas-preview';
  if (preservedConfigUrl) {
    newEl.dataset.caasBlock = '';
    mepCaasConfigUrls.set(newEl, preservedConfigUrl);
  }
  appEl.append(newEl);

  const config = await getConfig(state, caasStrs);

  // eslint-disable-next-line no-new, no-undef
  new ConsonantCardCollection(config, newEl);
};

export const defaultState = {
  additionalRequestParams: [],
  dynamicCTAForLiveEvents: false,
  analyticsCollectionName: '',
  analyticsTrackImpression: false,
  andLogicTags: [],
  autoCountryLang: false,
  fetchCardsFromFloodgateTree: false,
  floodgateColor: '',
  bookmarkIconSelect: '',
  bookmarkIconUnselect: '',
  cardStyle: 'half-height',
  cardTitleAccessibilityLevel: 6,
  collectionBtnStyle: 'primary',
  collectionName: '',
  collectionTitle: '',
  collectionSize: '',
  container: '1200MaxWidth',
  contentTypeTags: [],
  country: 'caas:country/us',
  customCard: '',
  ctaAction: '_self',
  doNotLazyLoad: false,
  disableBanners: false,
  draftDb: false,
  editorialCardOpenVariant: false,
  endpoint: 'www.adobe.com/chimera-api/collection',
  environment: '',
  excludedCards: [],
  excludeTags: [],
  fallbackEndpoint: '',
  featuredCards: [],
  filterEvent: [],
  filterBuildPanel: 'automatic',
  filterLocation: 'left',
  filterLogic: 'or',
  categoriesMappingFile: '',
  filters: [],
  filtersCustom: [],
  filtersShowEmpty: false,
  gutter: '4x',
  headers: [],
  hideCtaIds: [],
  hideCtaTags: [],
  hideDateInterval: false,
  includeTags: [],
  language: 'caas:language/en',
  layoutType: '4up',
  loadMoreBtnStyle: 'primary',
  notLogicTags: [],
  onlyShowBookmarkedCards: false,
  orLogicTags: [],
  paginationAnimationStyle: 'paged',
  paginationEnabled: false,
  paginationQuantityShown: false,
  paginationType: 'paginator',
  paginationUseTheme3: false,
  partialLoadEnabled: false,
  partialLoadCount: 100,
  placeholderUrl: '',
  resultsPerPage: 5,
  searchFields: [],
  secondaryTags: [],
  secondarySource: [],
  setCardBorders: false,
  showCardBadges: false,
  showFooterDivider: false,
  showBookmarksFilter: false,
  showBookmarksOnCards: false,
  showFilters: false,
  showIds: false,
  showSearch: false,
  showTotalResults: false,
  sortDateAsc: false,
  sortDateDesc: false,
  sortDateModified: false,
  sortDefault: 'dateDesc',
  sortEnablePopup: false,
  sortEnableRandomSampling: false,
  sortEventSort: false,
  sortFeatured: false,
  sortLocalFirst: false,
  sortLocalFirstRecencyThreshold: null,
  sortLocalLast: false,
  sortModifiedAsc: false,
  sortModifiedDesc: false,
  sortRandom: false,
  sortReservoirPool: 1000,
  sortReservoirSample: 3,
  sortTitleAsc: false,
  sortTitleDesc: false,
  source: ['hawks'],
  style: 'default',
  tagsUrl: 'www.adobe.com/chimera-api/tags',
  targetActivity: '',
  targetEnabled: false,
  theme: 'lightest',
  flexCardTextSize: 'default',
  flexCardImageOptions: 'default',
  flexCardTextAlign: 'default',
  flexCardHideDetails: false,
  flexCardHideTitle: false,
  flexCardHideDescription: false,
  flexCardShowDateOnFooter: false,
  detailsTextOption: 'default',
  titleHeadingLevel: 'h3',
  totalCardsToShow: 10,
  useCenterVideoPlay: false,
  useLightText: false,
  useOverlayLinks: false,
  useRoundedCorners: false,
  collectionButtonStyle: 'primary',
  userInfo: [],
};
