// Self-contained CaaS card -> XDM payload logic.
//
// This is a LEAF module: it intentionally does NOT import libs/utils/utils.js or
// libs/blocks/caas/utils.js, so it can be bundled into a single self-contained
// file (those two files drag in Milo's entire bootstrap + lazy chunks, which
// breaks bundling). The only libs/ imports allowed here are getUuid.js and
// caasIdentity.js, which are themselves leaf-safe (getUuid only uses
// crypto.subtle / TextEncoder; caasIdentity is pure string logic).
//
// The functions inlined below (getMetadata, lingoActive, getLocale, LOCALES,
// LANGS, getPageLocale, getGrayboxExperienceId and the lang-first subsystem) are
// verbatim copies of their counterparts in libs/utils/utils.js and
// libs/blocks/caas/utils.js. Keep them in sync if the originals change.
//
// window / document references are intentionally kept as-is: a vm context is
// expected to provide them when this runs outside the browser.

/* eslint-disable compat/compat */
/* eslint-disable no-underscore-dangle */
import getUuid from '../../libs/utils/getUuid.js';
import {
  toIdentityUrl,
  policyAltersIdentity,
  isForcedHtmlIdentityUrl,
  isHtmlIdentityEnabled,
  isLegacyHtmlExtEnabled,
} from '../../libs/utils/caasIdentity.js';

const CAAS_TAG_URL = 'https://www.adobe.com/chimera-api/tags';
const CAAS_TAG_TIMEOUT_MS = 15000;
const VALID_URL_RE = /(http(s)?:\/\/.)?(www\.)?[-a-zA-Z0-9@:%._+~#=]{2,256}\.[a-z]{2,6}\b([-a-zA-Z0-9@:%_+.~#?&//=]*)/;
const VALID_MODAL_RE = /fragments(.*)#[a-zA-Z0-9_-]+$/;

export const LANG_FIRST_SOURCE_MAPPINGS = { cc: 'hawks', dc: 'doccloud' };

const isKeyValPair = /(\s*\S+\s*:\s*\S+\s*)/;
const isValidUrl = (u) => VALID_URL_RE.test(u);
const isValidModal = (u) => VALID_MODAL_RE.test(u);

// ---------------------------------------------------------------------------
// Inlined leaf-safe copies of libs/utils/utils.js helpers
// ---------------------------------------------------------------------------

const LANGSTORE = 'langstore';
const PREVIEW = 'target-preview';
// Computed lazily (not at module-import time): a vm sandbox may not have
// shimmed window.location yet when this module is first evaluated.
const getPageUrl = () => new URL(window.location.href);

// `document` is referenced lazily (inside getConfig, not at module-eval time)
// for the same reason as getPageUrl above: every real caller sets doc via
// setConfig before reading it back, but a vm sandbox may not have shimmed a
// global `document` at all, so touching it eagerly would throw on import.
// Defined this early (rather than alongside the rest of the payload logic
// further down) so getMetadata/getPageLocale below can read it too.
const [setConfig, getConfig] = (() => {
  let config = {};
  return [
    (c) => {
      config = { ...config, ...c };
      return config;
    },
    () => ({
      isInjectedDoc: () => config.doc !== document,
      ...config,
      doc: 'doc' in config ? config.doc : document,
    }),
  ];
})();

// Adapted from libs/utils/utils.js (getMetadata): defaults to getConfig().doc
// (like getMetaContent right below it in this file) instead of the ambient
// `document` global, since a vm sandbox's injected page document is never the
// ambient `document` and the browser bulk-publish/auto-publish flow processes
// a page other than the one `document` refers to.
function getMetadata(name, doc) {
  const attr = name && name.includes(':') ? 'property' : 'name';
  const targetDoc = doc || getConfig().doc;
  const meta = targetDoc.head.querySelector(`meta[${attr}="${name}"]`);
  return meta && meta.content;
}

// Copied verbatim from libs/utils/utils.js (lingoActive).
function lingoActive() {
  const langFirst = (getPageUrl().searchParams.get('langfirst') || getMetadata('langfirst'))?.toLowerCase();
  return ['true', 'on'].includes(langFirst);
}

// Copied verbatim from libs/utils/utils.js (hydrateLocale).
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

// Copied verbatim from libs/utils/utils.js (getLocale).
function getLocale(locales, pathname = window.location.pathname) {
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

  const locale = hydrateLocale(locales, matchedKey);
  if (specialPrefix) locale.prefix = `/${specialPrefix}${ietfSegment ? `/${ietfSegment}` : ''}`;
  return locale;
}

// ---------------------------------------------------------------------------
// Inlined leaf-safe copies of libs/blocks/caas/utils.js helpers
// ---------------------------------------------------------------------------

// Copied verbatim from libs/blocks/caas/utils.js (LANGS).
const LANGS = {
  en: 'en',
  de: 'de',
  fr: 'fr',
  'fr-ca': 'fr-ca',
  ja: 'ja',
  ar: 'ar',
  arabic: 'ar',
  ara: 'ar',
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

// Copied verbatim from libs/blocks/caas/utils.js (LOCALES).
const LOCALES = {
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

// In libs/blocks/caas/utils.js, pageLocales derives from the page-level config
// (pageConfigHelper().locales) — the per-site subset of locale prefixes that
// site actually supports. The leaf itself must not import utils.js, so it falls
// back to the full classic LOCALES table (already inlined above, and already
// used as the source of truth elsewhere in this file, e.g. getBulkPublishLangAttr's
// getLocale(LOCALES, path) call) whenever a real site config isn't available — a
// hardcoded [] here made localizeCtaUrl's caaslocaleinject feature a permanent
// no-op, since getPageLocale never had anything to match against. Browser callers
// (send-utils.js) inject the real per-site subset via setConfig({ locales }), so
// only the milo-caas vm/backend context (which has no live page config to inject)
// falls all the way back to the full table.
const pageLocales = Object.keys(LOCALES);

// Copied verbatim from libs/blocks/caas/utils.js (getPageLocale).
function getPageLocale(currentPath, locales = (getConfig().locales
  ? Object.keys(getConfig().locales) : pageLocales)) {
  const possibleLocale = currentPath.split('/')[1];
  if (locales.includes(possibleLocale)) {
    return possibleLocale;
  }
  // defaults to en_US
  return '';
}

// Copied verbatim from libs/blocks/caas/utils.js (getGrayboxExperienceId).
const getGrayboxExperienceId = (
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

// ---- Lang-first subsystem (copied from libs/blocks/caas/utils.js) ----

// Copied verbatim from libs/blocks/caas/utils.js (BASE_SITE_LANG_TAG_ALIASES /
// normalizeBaseSiteLang). Some lingo-site-mapping base-site path segments don't
// match an existing caas:language tag id (e.g. the '/ara' base-site resolves to
// the 3-letter path segment 'ara', but the CaaS language taxonomy only has
// 'ar'). This maps those base-site segments to the tag id they should resolve
// to wherever a base-site segment is returned as a language value.
const BASE_SITE_LANG_TAG_ALIASES = { ara: 'ar' };
const normalizeBaseSiteLang = (lang) => (
  Object.prototype.hasOwnProperty.call(BASE_SITE_LANG_TAG_ALIASES, lang)
    ? BASE_SITE_LANG_TAG_ALIASES[lang]
    : lang
);

// Copied verbatim from libs/blocks/caas/utils.js (isLocaleInRegionalSites).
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

// Copied verbatim from libs/blocks/caas/utils.js (resolveSiteLocaleStr).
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

// Copied verbatim from libs/blocks/caas/utils.js (fetchLingoSiteMapping).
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

// Analogue of libs/blocks/caas/utils.js's initBulkPublisherLingoMapping. The leaf
// keeps its own independent lingoSiteMappingPromise (it can't import that module),
// so pre-warming/resetting THAT module's promise has no effect on the leaf's copy —
// this is the version the bulk publisher must call to actually affect
// isLingoLangFirstPath/getBulkPublishLangAttr, which both run through the leaf.
//
// Fetches from milo.adobe.com (not www.adobe.com) to bypass CDN caching on reset.
const initBulkPublisherLingoMapping = () => {
  lingoSiteMappingPromise = fetch(
    'https://milo.adobe.com/federal/assets/data/lingo-site-mapping.json?bulkpublisher',
  ).then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  });
};

// Copied verbatim from libs/blocks/caas/utils.js (isLingoLangFirstPath).
// Returns true when the path's locale is known to require Language First Localization,
// false when it is known NOT to (e.g. English regional sites like gb, au, in, jp, kr),
// null when the origin is not present in the lingo-site-mapping at all (unboarded data
// stream — caller should default to non-LFL), or throws when the mapping fetch fails
// (caller should surface the error rather than silently misclassifying the page).
async function isLingoLangFirstPath(origin, path, fqdn = 'www.adobe.com') {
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

// Copied verbatim from libs/blocks/caas/utils.js (getLingoSiteLocale).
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

// Copied verbatim from libs/blocks/caas/utils.js (getLanguageFirstCountryAndLang).
const getLanguageFirstCountryAndLang = async (path, origin, fqdn) => {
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

// ---------------------------------------------------------------------------
// CaaS card -> XDM payload logic (moved verbatim from send-utils.js)
// ---------------------------------------------------------------------------

const getKeyValPairs = (s) => {
  if (!s) return [];
  return s
    .split(',')
    .filter((v) => v.length)
    .filter((v) => isKeyValPair.test(v))
    .map((v) => {
      const [key, ...value] = v.split(':');
      return { [key.trim()]: value.join(':').trim() };
    });
};

const addHost = (url) => {
  if (url.startsWith('http')) return url;
  const { host } = getConfig();
  return `https://${host}${url.startsWith('/') ? '' : '/'}${url}`;
};

const getMetaContent = (propType, propName) => {
  const metaEl = getConfig().doc.querySelector(`meta[${propType}='${propName}']`);
  if (!metaEl) return undefined;
  return metaEl.content;
};

const prefixHttps = (url) => {
  if (!(url?.startsWith('https://') || url?.startsWith('http://'))) {
    return `https://${url}`;
  }
  return url;
};

const flattenLink = (link) => {
  const htmlElement = document.createElement('div');
  htmlElement.innerHTML = link;
  return htmlElement.querySelector('a').getAttribute('href');
};

const checkUrl = (url, errorMsg) => {
  if (url === undefined || isValidModal(url)) return url;
  const flatUrl = url.includes('href=') ? flattenLink(url) : url;
  if (isValidModal(flatUrl)) {
    return flatUrl;
  }
  return isValidUrl(flatUrl) ? prefixHttps(flatUrl) : { error: errorMsg };
};

// Case-insensitive search through tag name, path, id and title for the searchStr
const findTag = (tags, searchStr, ignore = []) => {
  if (!tags) return undefined;
  const childTags = [];
  let matchingTag = Object.values(tags).find((tag) => {
    if (
      ignore.includes(tag.title)
      || ignore.includes(tag.name)
      || ignore.includes(tag.path)
      || ignore.includes(tag.tagID)
    ) return false;

    if (tag.tags && Object.keys(tag.tags).length) {
      childTags.push(tag.tags);
    }

    const tagMatches = [
      tag.title.toLowerCase(),
      tag.name,
      tag.path,
      tag.path.replace('/content/cq:tags/', ''),
      /* c8 ignore next */
      tag.tagID.toLowerCase(),
    ];

    if (tagMatches.includes(searchStr.toLowerCase())) return true;

    return false;
  });

  if (!matchingTag) {
    childTags.some((childTag) => {
      matchingTag = findTag(childTag, searchStr, ignore);
      return matchingTag;
    });
  }

  return matchingTag;
};

const isTagTree = (tree) => tree !== null && typeof tree === 'object'
  && !Array.isArray(tree) && Object.values(tree).every((tag) => (
  tag !== null && typeof tag === 'object'
    && ['title', 'name', 'path', 'tagID'].every((key) => typeof tag[key] === 'string')
    && (tag.tags === undefined || isTagTree(tag.tags))
));

const [getCaasTags, loadCaasTags] = (() => {
  let tags;
  const loads = new Map();
  return [
    () => tags,
    async () => {
      const { taxonomyRequestOrigin = typeof window !== 'undefined' ? window.location?.origin : null } = getConfig();
      const url = new URL(CAAS_TAG_URL);
      if (taxonomyRequestOrigin && taxonomyRequestOrigin !== url.origin) {
        url.searchParams.set('s', new URL(taxonomyRequestOrigin).host);
      }
      const requestUrl = url.href;
      if (!loads.has(requestUrl)) {
        const load = (async () => {
          const controller = new globalThis.AbortController();
          let timeout;
          const deadline = new Promise((resolve, reject) => {
            timeout = globalThis.setTimeout(() => {
              reject(new Error('Taxonomy request timed out after 15 seconds'));
              controller.abort();
            }, CAAS_TAG_TIMEOUT_MS);
          });
          try {
            const fetchTags = async () => {
              const resp = await fetch(requestUrl, { signal: controller.signal });
              if (!resp.ok) throw new Error(`HTTP ${resp.status} ${resp.statusText || ''}`.trim());
              const json = await resp.json();
              const liveTags = json?.namespaces?.caas?.tags;
              if (!isTagTree(liveTags) || !Object.keys(liveTags).length) {
                throw new Error('Invalid taxonomy: expected a non-empty namespaces.caas.tags tree');
              }
              return liveTags;
            };
            return await Promise.race([fetchTags(), deadline]);
          } finally {
            globalThis.clearTimeout(timeout);
          }
        })();
        loads.set(requestUrl, load);
      }
      const load = loads.get(requestUrl);
      try {
        tags = await load;
      } catch (e) {
        if (loads.get(requestUrl) === load) loads.delete(requestUrl);
        throw new Error(`Unable to load CaaS taxonomy from ${requestUrl}: ${e.message}. Check network access and retry publishing.`);
      }
    }];
})();

const getTag = (tagName, errors) => {
  if (!tagName) return undefined;
  const caasTags = getCaasTags();
  // Skip the Events namespace root by tagID (not by title "Events", which would also
  // exclude unrelated tags like caas:newsroom/article/events). Falls back to a search
  // inside the Events subtree only if no non-Events match is found, preserving the
  // historical "prefer non-Events" resolution.
  const tag = findTag(caasTags, tagName, ['caas:events'])
    || findTag(caasTags?.events?.tags, tagName, []);

  if (!tag) {
    errors.push(tagName);
  }

  return tag;
};

const getTags = (s) => {
  let rawTags = [];
  if (s) {
    rawTags = s.toLowerCase().split(/,|(\s+)|(\\n)|;/g).filter((t) => t && t.trim() && t !== '\n');
  }

  const errors = [];

  const tagIds = rawTags.map((tag) => getTag(tag, errors))
    .filter((tag) => tag !== undefined)
    .map((tag) => tag.tagID);

  const tags = [...new Set(tagIds)]
    .map((tagID) => ({ id: tagID }));

  return {
    tagErrors: errors,
    tags,
  };
};

const getDateProp = (dateStr, errorMsg) => {
  if (!dateStr) return undefined;
  try {
    const date = new Date(dateStr);
    if (date.getFullYear() < 2000) return { error: `${errorMsg} - Date is before the year 2000` };
    return date.toISOString();
  } catch (e) {
    return { error: errorMsg };
  }
};

const processRepoForFloodgate = (repo, fgColor) => {
  if (repo && fgColor && fgColor !== 'default') {
    const fgInfix = `-fg-${fgColor}`;
    if (repo.endsWith(fgInfix)) {
      return repo.slice(0, repo.lastIndexOf(fgInfix));
    }
  }
  return repo;
};

export const getFloodgateColorFromHost = (host) => {
  const parts = host?.split('.')[0].split('--') || [];
  const repo = parts.length >= 3 ? parts.slice(1, -1).join('--') : '';
  const match = repo.match(/-fg-(\w+)$/);
  return match ? match[1] : '';
};

export const getOrigin = (fgColor) => {
  const { project, repo } = getConfig();
  const origin = project || processRepoForFloodgate(repo, fgColor);

  const originLC = LANG_FIRST_SOURCE_MAPPINGS[origin.toLowerCase()] || origin;
  if (originLC) {
    return originLC;
  }

  if (typeof window !== 'undefined' && window.location?.hostname.endsWith('.page')) {
    const [, singlePageRepo] = window.location.hostname.split('.')[0].split('--');
    return processRepoForFloodgate(singlePageRepo, fgColor);
  }

  throw new Error('No Project or Repo defined in config');
};

const getUrlWithoutFile = (url) => `${url.split('/').slice(0, -1).join('/')}/`;

const getImagePathMd = (keyName) => {
  const mdEl = getConfig().doc.querySelector('.card-metadata');
  if (!mdEl) return null;

  let url = '';
  [...mdEl.children].some((n) => {
    const key = n.firstElementChild.textContent?.trim().toLowerCase();
    if (key !== keyName) return false;

    const img = n.lastElementChild.querySelector('img');

    if (img) {
      let imgSrc = img.src;
      if (getConfig().bulkPublish) {
        const rawImgSrc = img.attributes.src.value;
        if (rawImgSrc.startsWith('./')) {
          const urlWithoutFile = getUrlWithoutFile(getConfig().pageUrl);
          imgSrc = `${urlWithoutFile}${rawImgSrc}`;
        } else if (rawImgSrc.startsWith('/')) {
          const { origin } = new URL(prefixHttps(getConfig().pageUrl));
          imgSrc = `${origin}${rawImgSrc}`;
        } else {
          imgSrc = rawImgSrc;
        }
      }
      url = new URL(imgSrc)?.pathname;
    } else { // url string to img
      url = n.lastElementChild.textContent?.trim();
    }
    return true;
  });
  return url;
};

const getCardImageUrl = () => {
  const { doc } = getConfig();
  const imageUrl = getImagePathMd('image')
    || getImagePathMd('cardimage')
    || getImagePathMd('cardimagepath')
    || doc.querySelector('main')?.querySelector('img')?.src.replace(/\?.*/, '')
    || doc.querySelector('meta[property="og:image"]')?.content;

  if (!imageUrl) return null;
  return addHost(imageUrl);
};

const getCardImageAltText = () => {
  // eslint-disable-next-line no-use-before-define
  const pageMd = parseCardMetadata();
  if (pageMd.cardimage) return '';
  const cardImageUrl = getCardImageUrl();
  const cardImagePath = new URL(cardImageUrl).pathname.split('/').pop();
  const imgTagForCardImage = getConfig().doc.querySelector(`img[src*="${cardImagePath}"]`);
  return imgTagForCardImage?.alt;
};

const getBadges = (p) => {
  const badges = [];
  if (p.badgeimage) {
    badges.push({ type: 'image', value: addHost(p.badgeimage) });
  }
  if (p.badgetext) {
    badges.push({ type: 'text', value: p.badgetext });
  }
  return badges;
};

const MAX_LANG_FIRST_RETRIES = 3;
const RETRY_DELAY_MS = 1000;

const delay = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * Runs the language-first retry loop. Only retries when the resolver returns the
 * default (en/xx) because of an error (fromFallback: true), e.g. mapping fetch failed.
 * When the result is a real success (or default without error), returns immediately.
 * Used by getBulkPublishLangAttr; exported for tests.
 * @param {object} options - prodUrl, repo, host
 * @param {Function} getLangFirst - async (prodUrl, repo, host) => { country, lang, fromFallback? }
 * @param {{ retryDelayMs?: number }} [retryOpts] - optional; use in tests to avoid delay
 * @returns {Promise<string>} lang-country e.g. 'de-xx'
 */
export async function runLanguageFirstRetry(options, getLangFirst, retryOpts = {}) {
  const { retryDelayMs = RETRY_DELAY_MS } = retryOpts;

  let lastResult;
  for (let attempt = 0; attempt <= MAX_LANG_FIRST_RETRIES; attempt += 1) {
    if (attempt > 0) await delay(retryDelayMs);

    const result = await getLangFirst(
      options.prodUrl,
      options.repo,
      options.host,
    );
    const { country, lang, fromFallback } = result;
    lastResult = `${lang}-${country}`;

    const gotDefault = lang === 'en' && country === 'xx';
    if (!gotDefault || !fromFallback) return lastResult;
  }

  return lastResult;
}

// options.prodUrl may be a full URL (auto-publish-hook.js passes job.origin + path,
// which includes the scheme) or a bare "host/path" string (the legacy bulk-publish-
// to-caas.js tool constructs it without one). getLocale() and the news-origin branch
// of getLanguageFirstCountryAndLang() both expect a plain pathname, so normalize once.
const prodUrlToPathname = (prodUrl) => {
  try {
    return new URL(prodUrl).pathname;
  } catch {
    return `/${prodUrl.split('/').slice(1).join('/')}`;
  }
};

const getBulkPublishLangAttr = async (options) => {
  let { getLocale: configGetLocale } = getConfig();
  const path = prodUrlToPathname(options.prodUrl);
  const repo = (options.repo || '').toLowerCase();
  const origin = LANG_FIRST_SOURCE_MAPPINGS[repo] || repo;

  // news operates separately from the lingo mapping and always uses the manual checkbox.
  // auto-detect on (non-news): mapping wins; origin not in mapping → non-LFL
  // auto-detect off or news: use manual languageFirst checkbox
  const lflDetected = options.autoDetectLingo && origin !== 'news'
    ? await isLingoLangFirstPath(origin, options.prodUrl, 'bulkpublisher')
    : null;
  const useLanguageFirst = !options.autoDetectLingo || origin === 'news'
    ? options.languageFirst
    : (lflDetected ?? false);

  if (useLanguageFirst) {
    const mappedGetLangFirst = (p, r, fqdn) => getLanguageFirstCountryAndLang(
      p,
      LANG_FIRST_SOURCE_MAPPINGS[r.toLowerCase()] || r,
      fqdn,
    );
    return runLanguageFirstRetry({ ...options, prodUrl: path }, mappedGetLangFirst);
  }
  if (!configGetLocale) {
    // Use the leaf-local getLocale (an inlined copy of libs/utils/utils.js).
    configGetLocale = getLocale;
    setConfig({ getLocale: configGetLocale });
  }
  const { ietf } = configGetLocale(LOCALES, path);
  // LOCALES uses country codes (jp, kr) but some sites (e.g. news) use language codes (/ja/, /ko/)
  // as URL locale prefixes. When getLocale falls back to the default en-US, try a reverse lookup.
  if (ietf === 'en-US') {
    const [, localeStr = ''] = path.split('/');
    const lang = LANGS[localeStr];
    if (lang && lang !== 'en') {
      const entry = Object.entries(LOCALES).find(
        ([key, val]) => !key.includes('_') && key !== '' && typeof val === 'object'
          && val.ietf?.toLowerCase().startsWith(`${lang}-`),
      );
      if (entry) return `${lang}-${entry[0]}`;
    }
  }
  return ietf;
};

// buildCaasXdmPayload (used by both the legacy bulk-publish-to-caas.js tool and the
// bulk-publish-v2 auto-publish hook) always sets bulkPublish: true and supplies an
// explicit per-page options.prodUrl. window.location in that context is wherever the
// *tool* happens to be hosted, not the page being published, so locale must come from
// options.prodUrl instead of the ambient window/document — which is only correct for
// the true single live-page contexts (send-to-caas.js, da-live) that never set it.
const getCountryAndLang = async (options, origin) => {
  const { bulkPublish } = getConfig();
  if (bulkPublish) {
    const langStr = await getBulkPublishLangAttr(options);
    const [lang = 'en', country = 'us'] = langStr?.toLowerCase().split('-') || [];
    return { country, lang };
  }

  const langFirst = lingoActive();
  if (langFirst) {
    return getLanguageFirstCountryAndLang(
      window.location.pathname,
      LANG_FIRST_SOURCE_MAPPINGS[origin.toLowerCase()] || origin,
      window.location.hostname,
    );
  }
  const [lang = 'en', country = 'us'] = (LOCALES[window.location.pathname.split('/')[1]] || LOCALES['']).ietf?.toLowerCase().split('-') || [];
  return { country, lang };
};

const parseCardMetadata = () => {
  const pageMd = {};
  const marqueeMetadata = getConfig().doc.querySelector('.caas-marquee-metadata');
  const cardMetadata = getConfig().doc.querySelector('.card-metadata');
  const mdEl = cardMetadata || marqueeMetadata;
  const allowHtml = ['description'];
  if (mdEl) {
    mdEl.childNodes.forEach((n) => {
      const key = n.children?.[0]?.textContent?.toLowerCase();
      let val = n.children?.[1]?.textContent;
      if (marqueeMetadata && allowHtml.includes(key)) {
        val = n.children?.[1]?.innerHTML;
      }
      if (!key) return;

      pageMd[key] = val;
    });
  }
  return pageMd;
};

function checkCtaUrl(s, options, i) {
  if ((s?.trim() === '' || s === undefined) && i > 1) return '';
  const url = (s?.trim() !== '' && s !== undefined) ? s : (options.prodUrl || window.location.origin + window.location.pathname);
  return checkUrl(url, `Invalid Cta${i}Url: ${url}`);
}

/**
 * Optionally injects the page locale into a CTA URL if configured via the metadata field.
 * @param {string|object} val - The result from checkCtaUrl (either URL string or error object).
 * @returns {string|object} - Possibly modified URL string or original value.
 */
function localizeCtaUrl(val, options = {}) {
  if (typeof val !== 'string' || val.trim() === '') return val;
  try {
    const injectFlag = (getMetadata('caaslocaleinject') || '').toLowerCase() === 'true';
    // options.prodUrl is the page actually being processed in bulk-publish/
    // auto-publish contexts; window.location is only correct for true single
    // live-page contexts (send-to-caas.js, da-live) that never set it — same
    // rule getCountryAndLang documents above for the same reason.
    const currentPath = options.prodUrl
      ? prodUrlToPathname(options.prodUrl) : window.location.pathname;
    const pageLocale = getPageLocale(currentPath);
    if (!injectFlag || !pageLocale) return val;
    const base = options.prodUrl ? prefixHttps(options.prodUrl) : window.location.origin;
    const urlObj = new URL(val, base);
    if (!getPageLocale(urlObj.pathname)) {
      // prepend locale segment to the URL path (pathname always starts with '/')
      urlObj.pathname = `/${pageLocale}${urlObj.pathname}`;
      return urlObj.toString();
    }
  } catch {
    // ignore and return original value
  }
  return val;
}

/** card metadata props - either a func that computes the value or
 * 0 to use the string as is
 * funcs that return an object with { error: string } will report the error
 */
// The hash input for contentId/entityId. Deliberately separate from
// options.prodUrl, which continues to drive the public url, uci and CTA urls:
// BACOM publishes extensionless public urls while keeping its existing
// `.html`-derived card identities, so the two must not be coupled.
const getIdentityUrl = (options = {}) => (
  toIdentityUrl(options.prodUrl, options.htmlIdentity, options.htmlIdentitySections)
);

const props = {
  arbitrary: (s) => getKeyValPairs(s).map((pair) => (pair)),
  badgeimage: () => getImagePathMd('badgeimage'),
  badgetext: 0,
  bookmarkaction: 0,
  bookmarkenabled: (s = '') => {
    if (s) {
      const lcs = s.toLowerCase();
      if (lcs === 'true' || lcs === 'on' || lcs === 'yes') {
        return true;
      }
    }
    return undefined;
  },
  bookmarkicon: 0,
  carddescription: 0,
  cardtitle: 0,
  cardimage: () => getCardImageUrl(),
  cardimagealttext: (s) => s || getCardImageAltText(),
  contentid: (_, options) => getUuid(getIdentityUrl(options)),
  contenttype: (s) => s || getMetaContent('property', 'og:type') || getConfig().contentType,
  country: async (s, options) => {
    if (s) return s;
    const fgColor = options.floodgatecolor || getMetadata('floodgatecolor');
    const origin = getOrigin(fgColor);
    const { country } = await getCountryAndLang(options, origin);
    return country;
  },
  created: (s) => {
    if (s) {
      return getDateProp(s, `Invalid Created Date: ${s}`);
    }
    const cardDate = parseCardMetadata()?.carddate;
    if (cardDate) {
      return getDateProp(cardDate, `Invalid Date: ${cardDate}`);
    }

    const pubDate = getMetaContent('name', 'publishdate') || getMetaContent('name', 'publication-date');
    const { doc, lastModified } = getConfig();
    return pubDate
      ? getDateProp(pubDate, `publication-date metadata is not a valid date: ${pubDate}`)
      : getDateProp(lastModified || doc.lastModified, `document.lastModified is not a valid date: ${doc.lastModified}`);
  },
  cta1icon: (s) => checkUrl(s, `Invalid Cta1Icon url: ${s}`),
  cta1style: 0,
  cta1target: 0,
  cta1text: 0,
  cta1url: (s, options) => localizeCtaUrl(checkCtaUrl(s, options, 1), options),
  cta2icon: (s) => checkUrl(s, `Invalid Cta2Icon url: ${s}`),
  cta2style: 0,
  cta2target: 0,
  cta2text: 0,
  cta2url: (s, options) => localizeCtaUrl(checkCtaUrl(s, {}, 2), options),
  description: (s) => s || getMetaContent('name', 'description') || '',
  details: 0,
  entityid: (_, options) => {
    const floodGateColor = options.floodgatecolor || getMetadata('floodgatecolor') || '';
    const salt = floodGateColor === 'default' || floodGateColor === '' ? '' : floodGateColor;
    return getUuid(`${getIdentityUrl(options)}${salt}`);
  },
  env: (s) => s || '',
  eventduration: 0,
  eventend: (s) => getDateProp(s, `Invalid Event End Date: ${s}`),
  eventstart: (s) => getDateProp(s, `Invalid Event Start Date: ${s}`),
  floodgatecolor: (s, options) => s || options.floodgatecolor || getMetadata('floodgatecolor') || 'default',
  lang: async (s, options) => {
    if (s) return s;
    const fgColor = options.floodgatecolor || getMetadata('floodgatecolor');
    const origin = getOrigin(fgColor);
    const { lang } = await getCountryAndLang(options, origin);
    return lang;
  },
  modified: (s) => {
    const { doc, lastModified } = getConfig();
    return s
      ? getDateProp(s, `Invalid Modified Date: ${s}`)
      : getDateProp(lastModified || doc.lastModified, `document.lastModified is not a valid date: ${doc.lastModified}`);
  },
  origin: (s, options) => {
    if (s) return s;
    const fgColor = options.floodgatecolor || getMetadata('floodgatecolor');
    return getOrigin(fgColor);
  },

  playurl: (s) => checkUrl(s, `Invalid PlayURL: ${s}`),
  primarytag: (s) => {
    const tag = getTag(s, []);
    return tag ? { id: tag.tagID } : {};
  },
  style: (s) => s || 'default',
  tags: (s) => getTags(s),
  title: (s) => s || getMetaContent('property', 'og:title') || '',
  uci: (s, options) => s || options.prodUrl || window.location.pathname,
  url: (s, options) => {
    const url = s || options.prodUrl || window.location.origin + window.location.pathname;
    return checkUrl(url, `Invalid URL: ${url}`);
  },
};

// Map the flat props into the structure needed by CaaS
const getCaasProps = (p, pageUrl = null) => {
  // Get graybox experience ID if on graybox domain
  let grayboxExperienceId = null;

  if (pageUrl) {
    // Extract hostname and pathname from the provided URL
    try {
      const url = new URL(pageUrl);
      grayboxExperienceId = getGrayboxExperienceId(url.hostname, url.pathname);
    } catch (e) {
      // If URL parsing fails, fall back to window.location
      grayboxExperienceId = getGrayboxExperienceId();
    }
  } else {
    // Fall back to window.location if no URL provided
    grayboxExperienceId = getGrayboxExperienceId();
  }

  const caasProps = {
    entityId: p.entityid,
    contentId: p.contentid,
    contentType: p.contenttype,
    environment: p.env,
    url: p.url,
    floodGateColor: p.floodgatecolor,
    universalContentIdentifier: p.uci,
    title: p.cardtitle || p.title,
    description: p.carddescription || p.description,
    createdDate: p.created,
    modifiedDate: p.modified,
    tags: p.tags,
    primaryTag: p.primarytag,
    ...(p.cardimage && {
      thumbnail: {
        altText: p.cardimagealttext,
        url: p.cardimage,
      },
    }),
    country: p.country,
    language: p.lang,
    cardData: {
      style: p.style,
      headline: p.cardtitle || p.title,
      ...(p.details && { details: p.details }),
      ...((p.bookmarkenabled || p.bookmarkicon || p.bookmarkaction) && {
        bookmark: {
          enabled: p.bookmarkenabled,
          bookmarkIcon: p.bookmarkicon,
          action: p.bookmarkaction,
        },
      }),
      badges: getBadges(p),
      ...(p.playurl && { playUrl: p.playurl }),
      ...((p.cta1url || p.cta2url) && {
        cta: {
          ...(p.cta1url && {
            primaryCta: {
              text: p.cta1text,
              url: p.cta1url,
              style: p.cta1style,
              icon: p.cta1icon,
              target: p.cta1target,
            },
          }),
          ...((p.cta2url || (p.cta2style === 'button' && p.cta2text)) && {
            secondaryCta: {
              text: p.cta2text,
              url: p.cta2style === 'button' ? p.cta1url : p.cta2url,
              style: p.cta2style,
              icon: p.cta2icon,
              target: p.cta2target,
            },
          }),
        },
      }),
      ...((p.eventduration || p.eventstart || p.eventend) && {
        event: {
          duration: p.eventduration,
          startDate: p.eventstart,
          endDate: p.eventend,
        },
      }),
    },
    origin: p.origin,
    ...(p.arbitrary?.length && { arbitrary: p.arbitrary }),
    ...(grayboxExperienceId && { gbExperienceID: grayboxExperienceId }),
  };
  return caasProps;
};

const getContentTypeError = (contentType) => (
  typeof contentType === 'string' && contentType.trim()
    ? undefined
    : 'Missing required contentType. Add a valid caas:content-type tag or ContentType to Card Metadata.'
);

const validateCaasPayload = (caasProps) => {
  const error = getContentTypeError(caasProps?.contentType);
  if (error) throw new Error(error);
};

const getCaaSMetadata = async (pageMd, options) => {
  const md = {};
  const errors = [];
  let tagErrors = [];
  let tags = [];
  // for-of required to await any async computeVal's
  for (const [key, computeFn] of Object.entries(props)) {
    const val = computeFn ? await computeFn(pageMd[key], options) : pageMd[key];
    if (val?.error) {
      errors.push(val.error);
    } else if (val?.tagErrors !== undefined) {
      tagErrors = val.tagErrors;
      md[key] = val.tags;
      tags = val.tags.map((t) => t.id);
    } else if (val !== undefined) {
      md[key] = val;
    }
  }
  if (!md.contenttype && tags.length) {
    md.contenttype = tags.find((tag) => tag.startsWith('caas:content-type'));
  }
  const contentTypeError = getContentTypeError(md.contenttype);
  if (contentTypeError) errors.push(contentTypeError);

  return { caasMetadata: md, errors, tags, tagErrors };
};

const getCardMetadata = async (options) => {
  const pageMd = parseCardMetadata();
  return getCaaSMetadata(pageMd, options);
};

// A page only participates in CaaS auto-publish if it has a .card-metadata block.
const hasCardMetadata = (dom) => !!dom?.querySelector?.('.card-metadata');

// Per-page explicit override: a row inside .card-metadata of the form
// "auto-publish | false" lets an author opt a single page out without
// touching the site config.
const isDisabledOnPage = (dom) => {
  if (!dom?.querySelector) return false;
  const md = dom.querySelector('.card-metadata');
  if (!md) return false;
  const rows = [...md.querySelectorAll(':scope > div')];
  return rows.some((row) => {
    const cells = row.querySelectorAll(':scope > div');
    if (cells.length < 2) return false;
    const key = cells[0].textContent.trim().toLowerCase();
    const val = cells[1].textContent.trim().toLowerCase();
    return key === 'auto-publish' && val === 'false';
  });
};

// Tagged `caas,htmlIdentity` to match the consumer-side diagnostics in
// libs/blocks/caas/utils.js and send-to-caas.js. These must share a tag: the
// whole point of this path is that one lana query retrieves every identity
// diagnostic, and `caas` alone buries them under unrelated CaaS logging.
//
// `tags` is overridable because this is also the only diagnostic channel the
// auto-publish module has, and some of its messages are not about identity at
// all (an unrecognized `enabled` value, the rule-disabled kill switch, an
// unknown caasEnv). Shipping those under `htmlIdentity` means that when the
// rollout finishes and someone mutes or retires that tag, they silence the
// message telling them a site has stopped publishing. Those call sites pass
// `caas,autoPublish` instead.
export const createIdentityLogger = (prefix, tags = 'caas,htmlIdentity') => (message, severity = 'error') => {
  const msg = `${prefix}: ${message}`;
  if (typeof window !== 'undefined' && window.lana?.log) {
    window.lana.log(msg, { tags, severity, sampleRate: 100 });
    return;
  }
  // `console` is not guaranteed: the poller runs this bundle in a Node `vm`
  // whose sandbox is an explicit allowlist, so a future context that omits it
  // would turn a diagnostic into a ReferenceError on the removal path.
  // eslint-disable-next-line no-console
  if (typeof console !== 'undefined') console[severity === 'warning' ? 'warn' : 'error'](msg);
};

const logIdentity = createIdentityLogger('caas-identity');

// Companion sentinel to HTML_IDENTITY_UNSET below, for the qualifier rather
// than the flag. An omitted section list is NOT the same fact as an explicitly
// empty one: empty means "this site publishes nothing extensionless", while
// omitted means "this caller does not know". Collapsing the two is what lets a
// caller supply half the policy and get silence -- it forces `.html` onto a
// section the site publishes bare, orphaning every card in it.
//
// This matters across the repo boundary: the bundled payload builder is called
// by the external milo-caas service, which resolves its own config. Until that
// service learns to read htmlIdentitySections it passes the flag alone, and
// nothing in-process can detect the divergence -- the convergence guard in
// auto-publish.js compares variants within one runtime, not across runtimes.
const SECTIONS_UNSET = Symbol('htmlIdentitySections-unset');

// Warns on the one combination that silently orphans a section: the policy ON,
// the url in scope, and the qualifier never supplied (SECTIONS_UNSET). An
// explicit '' is left alone -- that is a site declaring it has no
// extensionless sections, which is both legitimate and the common case.
const resolveSections = (sections, htmlIdentity, prodUrl, caller) => {
  if (sections !== SECTIONS_UNSET) return sections;
  if (isHtmlIdentityEnabled(htmlIdentity) && isForcedHtmlIdentityUrl(prodUrl)) {
    logIdentity(
      `${caller} called with htmlIdentity on but no htmlIdentitySections for in-scope url `
      + `'${prodUrl}'. If this site publishes any section without the extension (e.g. `
      + '/blog), those cards are being minted under ids no card holds. Callers (notably '
      + 'the milo-caas poller) should pass the resolved htmlIdentitySections explicitly.',
      'warning',
    );
  }
  return '';
};

// Public payload builder: runs the full card -> XDM transform but stops before
// posting, so non-browser hosts (e.g. the milo-caas scheduled service) can reuse
// the exact business logic. The caller supplies the parsed DOM and decides what
// to do with the result (post, skip on errors, skip when there are no tags, etc.).
//
// PRECONDITION -- NOT REENTRANT. This mutates module-global state (notably the
// resolved `tags` accumulator and getConfig()-backed values), so concurrent
// invocations interleave and can attribute one page's tags to another. This
// matters because the function is bundled and handed to batch callers, for whom
// `await Promise.all(pages.map(buildCaasXdmPayload))` is the obvious shape and
// fails silently -- wrong tags on a valid-looking payload, not an exception.
// Await each call in sequence; see the `for`-loop in auto-publish.js.
const buildCaasXdmPayload = async ({
  dom,
  pageUrl,
  lastModified,
  host,
  repo,
  floodgatecolor = 'default',
  languageFirst,
  autoDetectLingo,
  htmlIdentity = false,
  htmlIdentitySections = SECTIONS_UNSET,
} = {}) => {
  setConfig({
    bulkPublish: true,
    doc: dom,
    pageUrl,
    lastModified,
    host,
    repo,
  });
  await loadCaasTags();
  // Card identity (contentId/entityId) is derived from this prodUrl via
  // getIdentityUrl(), which applies the htmlIdentity policy before hashing --
  // it is no longer hashed from prodUrl directly. prodUrl must still be
  // scheme-less to match the untouched legacy bulk-publish-to-caas.js tool's
  // own prodUrl convention, or the same page hashes to two different uuids
  // depending on which publisher touched it. `pageUrl` itself stays schemed
  // above (config.pageUrl) since getCaasProps' graybox lookup and the image
  // resolution in getImagePathMd both need to parse it as a real URL.
  const prodUrl = pageUrl?.replace(/^https?:\/\//, '') ?? pageUrl;
  const sections = resolveSections(
    htmlIdentitySections,
    htmlIdentity,
    prodUrl,
    'buildCaasXdmPayload',
  );
  const { caasMetadata, errors, tags, tagErrors } = await getCardMetadata({
    prodUrl,
    htmlIdentity,
    htmlIdentitySections: sections,
    host,
    repo,
    floodgatecolor,
    languageFirst,
    autoDetectLingo,
  });
  const caasProps = caasMetadata && !errors?.length
    ? getCaasProps(caasMetadata, pageUrl)
    : null;
  return { caasProps, caasMetadata, errors, tags, tagErrors };
};

// A page only auto-publishes to CaaS when it carries a caas:content-type tag
// (mirrors the original AEM behavior). Other card-metadata pages without a
// content-type tag — e.g. product/solution/index pages — are intentionally
// excluded. `tags` is the array of resolved tag ids from buildCaasXdmPayload.
const hasContentTypeTag = (tags) => Array.isArray(tags)
  && tags.some((id) => typeof id === 'string' && id.startsWith('caas:content-type'));

// Canonical production-URL builder — the single source of how a card's PUBLIC
// URL is formed, shared by every publisher (the browser bulk-publish hook, the
// milo-caas poller, and the manual send-to-caas tool). Returns a scheme-qualified
// URL (needed so callers can also use it as a real, parseable/fetchable URL —
// e.g. buildCaasXdmPayload's graybox-experience-ID lookup via getCaasProps, or
// getConfig().pageUrl-based image resolution). buildCaasXdmPayload strips the
// scheme before hashing, to match the (untouched) legacy tool's own scheme-less
// `${prodHost}${pathname}${useHtml ? '.html' : ''}` exactly.
// NOTE: this is no longer necessarily the string that gets hashed. When the
// htmlIdentity policy is on, libs/utils/caasIdentity.js derives the identity URL
// from this one so the public URL can go extensionless without changing ids.
// `htmlExt` accepts a boolean or an authored string. It deliberately does NOT
// use the canonical isFlagEnabled: this is a pre-existing live config column,
// and both runtimes that read it -- resolveHtmlExt in the browser publisher and
// this function in the poller bundle -- must parse it identically, or the two
// publishers mint two contentIds for one page. See isLegacyHtmlExtEnabled.
const getProdUrl = ({ host, path, htmlExt = false } = {}) => {
  if (!host || !path) return '';
  const bareHost = host.replace(/^https?:\/\//, '').replace(/\/$/, '');
  let cleanPath = path.startsWith('/') ? path : `/${path}`;
  const wantHtml = isLegacyHtmlExtEnabled(htmlExt);
  if (wantHtml && !cleanPath.endsWith('.html')) cleanPath = `${cleanPath}.html`;
  if (!wantHtml && cleanPath.endsWith('.html')) cleanPath = cleanPath.slice(0, -'.html'.length);
  return `https://${bareHost}${cleanPath}`;
};

// `window.lana` only exists on pages that ran the Milo bootstrap (loadLana()).
// The runtimes on this path differ, so this falls back to console rather than
// assuming either way: the standalone bulk publisher page loads a single module
// and no Milo scripts, da-live is not a Milo page, and the poller has no
// `window` at all. bulk-publish-v2, by contrast, IS a Milo block -- it only
// renders inside a Milo page, where scripts.js:103 ran loadLana -- so on that
// host these messages DO reach lana. That is why the site-wide notice in
// auto-publish.js is deduped: on the one runtime with lana, an unsuppressed
// per-url notice is thousands of real warnings. Console remains the poller's
// only channel, and the poller is where removal mismatches happen.
// sampleRate is explicit because lana defaults to 1, i.e. it drops ~99% of
// calls; these are rare per-page diagnostics, not volume telemetry.

// Sentinel so an omitted htmlIdentity stays distinguishable from an explicit
// `false` while keeping the parameter positional and last (eslint
// default-param-last). An explicitly passed `undefined` resolves to the
// sentinel too, which is what we want: a caller forwarding an unset variable
// has also, in effect, omitted it.
const HTML_IDENTITY_UNSET = Symbol('htmlIdentity-unset');

// Compute the CaaS identifiers for a page from its prodUrl alone (no DOM needed).
// Used for removal: a deactivated/deleted page's HTML is gone, but its card
// identity is fully determined by the prodUrl, exactly as on publish:
//   identityUrl = toIdentityUrl(prodUrl, htmlIdentity, sections)
//   contentId   = uuid(identityUrl); entityId = uuid(identityUrl + floodgate salt)
// IMPORTANT: callers MUST pass the same `htmlIdentity` AND the same
// `htmlIdentitySections` the page was published under. Removal is matched by
// id, so a mismatch does not error — it computes ids that match no card and
// leaves the real one live in CaaS forever.

const getCaasIds = async (
  prodUrl,
  floodgatecolor = 'default',
  htmlIdentity = HTML_IDENTITY_UNSET,
  htmlIdentitySections = SECTIONS_UNSET,
) => {
  const omitted = htmlIdentity === HTML_IDENTITY_UNSET;
  const sections = resolveSections(htmlIdentitySections, htmlIdentity, prodUrl, 'getCaasIds');
  // Removal has to reproduce the identity the page was published under, so it
  // applies the same forced-`.html` policy as publish, including the site's
  // extensionless sections. toIdentityUrl also strips the
  // scheme the way buildCaasXdmPayload does before hashing, so a schemed
  // prodUrl (e.g. straight from getProdUrl()) hashes to the same ids.
  const identityUrl = toIdentityUrl(
    prodUrl,
    omitted ? false : htmlIdentity,
    sections,
  );
  // A caller that omits htmlIdentity gets no error, just ids that match no
  // card -- so the only symptom is a card nobody can delete. Warn only where
  // the omission actually changes the answer: an out-of-scope url, an already
  // `.html` url and an exempt section all hash the same either way, and a
  // warning on those would be noise on the one signal that catches an
  // undeletable card. policyAltersIdentity accepts schemed input (it splits
  // the url itself), so this needs no separate scheme strip.
  if (omitted && policyAltersIdentity(prodUrl, sections)) {
    logIdentity(
      `getCaasIds called without htmlIdentity for in-scope url '${identityUrl}'. `
      + 'If the page was published with htmlIdentity on, these ids will not match '
      + 'its card and removal will silently leave it live. Callers (notably the '
      + 'milo-caas poller) should pass the rule\'s htmlIdentity explicitly.',
      // 'warning', not the default 'error': the poller omits this argument by
      // construction, so until it is updated EVERY in-scope removal trips this,
      // including the majority where the policy is legitimately off and the ids
      // are correct. Logged at error level it would be alarm fatigue on exactly
      // the signal meant to catch an undeletable card.
      'warning',
    );
  }
  const salt = floodgatecolor === 'default' || !floodgatecolor ? '' : floodgatecolor;
  const [contentId, entityId] = await Promise.all([
    getUuid(identityUrl),
    getUuid(`${identityUrl}${salt}`),
  ]);
  return { contentId, entityId };
};

export {
  buildCaasXdmPayload,
  checkUrl,
  getBulkPublishLangAttr,
  getCaasIds,
  getCardMetadata,
  getCaasProps,
  getConfig,
  getKeyValPairs,
  getProdUrl,
  hasCardMetadata,
  hasContentTypeTag,
  initBulkPublisherLingoMapping,
  isDisabledOnPage,
  loadCaasTags,
  setConfig,
  validateCaasPayload,
};
