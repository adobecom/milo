import {
  getEnv,
  getConfig,
  getMetadata,
  getGnavSource,
  localizeLink,
  localizeLinkAsync,
  appendHtmlToLink,
  convertStageLinks,
  lingoActive,
  getLingoRegion,
  getFederatedUrl,
  getFederatedContentRoot,
  loadIms,
  isAcomAssistantEnabled,
  isAupEnabled,
  getValidatedMarket,
  isTrustedAutoBlock,
  loadBlock,
  isC2GnavOnC1Host,
  shouldBlockFreeTrialLinks,
} from '../../../utils/utils.js';
import { isDesktop, lanaLog, loadStyles } from '../../../blocks/global-navigation/utilities/utilities.js';

const loadAcomAssistantGnavModule = () => import('../../../features/acom-assistant-gnav.js');

const MOBILE_UA_REGEX = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Touch/i;

const DEFAULT_FEDERAL_URL = 'https://main--federal--adobecom.aem.page';

const DEFAULT_C2_GNAV_HEIGHT = 80;

let federalGetGnavHeight = null;

export function getGnavHeight() {
  if (federalGetGnavHeight) return federalGetGnavHeight();
  const styles = getComputedStyle(document.documentElement);
  // --c2-gnav-offset adds the pinned promo; 0px is valid (no header).
  const cssHeight = ['--c2-gnav-offset', '--c2-global-height-nav']
    .map((prop) => parseFloat(styles.getPropertyValue(prop)))
    .find((height) => !Number.isNaN(height));
  return cssHeight ?? DEFAULT_C2_GNAV_HEIGHT;
}

// Watching starts once Federal initializes or something subscribes via onGnavHeightChange.
export const GNAV_HEIGHT_CHANGE_EVENT = 'c2:gnav-height-change';

const PROMO_PINNED_CLASS = 'feds-promo-pinned';
const gnavHeightListeners = new Set();
const stickyPromoBreakpoint = window.matchMedia('(min-width: 1024px)');
let gnavHeightWatching = false;
let gnavHeightFrame = null;
let lastGnavHeight;

// Production Federal lets the promo scroll away, while its sticky prototype offsets
// the sticky header by the promo height. Use that until Federal flags it explicitly.
function isPromoPinned() {
  const promo = document.querySelector('.feds-promo-aside-wrapper.feds-promo-bar--reveal');
  if (!promo) return false;
  if (promo.classList.contains('feds-promo-bar--sticky')) return true;
  const header = document.querySelector('header');
  return !!header && parseFloat(getComputedStyle(header).top) > 0;
}

function checkGnavHeight() {
  gnavHeightFrame = null;
  document.documentElement.classList.toggle(PROMO_PINNED_CLASS, isPromoPinned());
  const height = getGnavHeight();
  if (height === lastGnavHeight) return;
  lastGnavHeight = height;
  gnavHeightListeners.forEach((listener) => {
    try {
      listener(height);
    } catch (e) {
      lanaLog({ message: 'Failed to run gnav height listener', e, tags: 'global-navigation', errorType: 'e' });
    }
  });
  window.dispatchEvent(new CustomEvent(GNAV_HEIGHT_CHANGE_EVENT, { detail: { height } }));
}

function scheduleGnavHeightCheck() {
  if (!gnavHeightWatching || gnavHeightFrame) return;
  gnavHeightFrame = requestAnimationFrame(checkGnavHeight);
}

// The nav height changes after load when header rows change (breadcrumbs,
// localnav, compact), when the sticky promo is revealed, resized or hidden by an
// open menu, and across the 1024px breakpoint where the promo stops pinning.
function watchGnavHeight() {
  if (gnavHeightWatching) return;
  gnavHeightWatching = true;
  lastGnavHeight = getGnavHeight();
  const resizeObserver = new ResizeObserver(scheduleGnavHeightCheck);
  const classObserver = new MutationObserver(scheduleGnavHeightCheck);
  const watched = new WeakSet();
  const watch = (el) => {
    if (!el || watched.has(el)) return;
    watched.add(el);
    resizeObserver.observe(el);
    classObserver.observe(el, { attributes: true, attributeFilter: ['class'], subtree: true });
  };
  const watchNavElements = () => {
    watch(document.querySelector('header'));
    watch(document.querySelector('.feds-promo-aside-wrapper'));
  };
  watchNavElements();
  // The promo wrapper (and a re-rendered header) are direct children of <body>.
  new MutationObserver(() => {
    watchNavElements();
    scheduleGnavHeightCheck();
  }).observe(document.body, { childList: true });
  stickyPromoBreakpoint.addEventListener('change', scheduleGnavHeightCheck);
}

export function onGnavHeightChange(listener) {
  watchGnavHeight();
  gnavHeightListeners.add(listener);
  return () => gnavHeightListeners.delete(listener);
}

// Resolve hrefs only; decorateLinksAsync would also run decorateSVG and turn
// federal's authored .svg icon anchors into <picture> (MWPW-198294).
// #_dnt links are left intact so federal can honor the marker itself.
export async function localizeGnavLinks(body) {
  await Promise.all([...body.querySelectorAll('a')].map(async (a) => {
    if (a.href.includes('#_dnt')) return;
    a.href = await localizeLinkAsync(a.href, window.location.hostname, false, a);
  }));
}

function getModalUrl(a) {
  let url;
  try {
    url = new URL(a.href);
  } catch (e) {
    window.lana?.log(`Cannot make URL from C2 Gnav modal link - ${a.href}: ${e.toString()}`, {
      tags: 'global-navigation',
      severity: 'error',
    });
    return null;
  }
  const isFragment = getConfig().autoBlocks.some(
    (candidate) => candidate.fragment && isTrustedAutoBlock(candidate.fragment, url),
  );
  if (!isFragment
    || a.hasAttribute('data-wcs-osi')
    || a.href === window.location.href
    || a.href.split('/').pop().includes('.')
    || a.textContent.match('media_.*.mp4')
    || a.dataset.mepLingoSectionSwap
    || a.dataset.mepLingoBlockSwap
    || !url.hash
    || url.hash.includes('#_inline')
    || url.hash.includes('#_replacecell')
    || url.hash.includes('#_dnb')) return null;
  return url;
}

function decorateModalLink(a) {
  const url = getModalUrl(a);
  if (!url) return false;

  a.dataset.modalPath = url.pathname;
  a.dataset.modalHash = url.hash;
  a.href = url.hash;
  a.className = `modal link-block ${[...a.classList].join(' ')}`;
  if (url.hash.startsWith('#transcript')) {
    a.classList.add('video-transcript-source');
    import('../../../features/video-transcript/video-transcript.js');
  }
  return true;
}

export async function decorateModalLinks(root) {
  const modals = [...root.querySelectorAll('a[href]:not([data-modal-path])')]
    .filter((link) => decorateModalLink(link));
  await Promise.all(modals.map((link) => loadBlock(link)));
}

export function shouldBlockGnavLink(el) {
  if (shouldBlockFreeTrialLinks(el)) return true;
  const modalUrl = el instanceof HTMLAnchorElement ? getModalUrl(el) : null;
  if (!modalUrl) return false;
  const modal = el.cloneNode(true);
  modal.dataset.modalPath = modalUrl.pathname;
  return shouldBlockFreeTrialLinks(modal);
}

export function getFederalDomain(config) {
  const env = getEnv(config);

  if (env.name !== 'prod') {
    const queryParams = new URLSearchParams(window.location.search);
    const federalBranch = queryParams.get('fedsbranch')?.trim().toLowerCase();
    // Branch names are [a-z0-9-] only; reject other characters so the value
    // cannot break out of the host position of the import URL built below.
    if (federalBranch && /^[a-z0-9-]+$/.test(federalBranch)) {
      if (federalBranch === 'local') return 'http://localhost:3000/federal';
      return `https://${federalBranch}--federal--adobecom.aem.page/federal`;
    }
  }

  const { hostname } = window.location;
  let extension;
  if (hostname.endsWith('.aem.page')) extension = 'page';
  if (hostname.endsWith('.aem.live') || hostname.endsWith('.aem.reviews')) extension = 'live';

  if (extension) return `${DEFAULT_FEDERAL_URL.replace('aem.page', `aem.${extension}`)}/federal`;

  return `${getFederatedContentRoot()}/federal`;
}

async function decorateAppPrompt(el) {
  const state = getMetadata('app-prompt')?.toLowerCase();
  const entName = getMetadata('app-prompt-entitlement')?.toLowerCase();
  const promptPath = getMetadata('app-prompt-path')?.toLowerCase();
  const hasMobileUA = MOBILE_UA_REGEX.test(navigator.userAgent);

  if (state === 'off'
    || !window.adobeIMS?.isSignedInUser()
    || !isDesktop.matches
    || hasMobileUA
    || !entName?.length
    || !promptPath?.length) return;

  const parent = el.querySelector('.feds-utilities');
  if (!parent) return;

  const { base } = getConfig();
  const [webappPrompt] = await Promise.all([
    import('../../../features/webapp-prompt/webapp-prompt.js'),
    loadStyles(`${base}/features/webapp-prompt/webapp-prompt.css`),
  ]);

  await webappPrompt.default({
    promptPath,
    entName,
    parent,
    getAnchorState: () => window.UniversalNav?.getComponent?.('app-switcher'),
  });
}

// Mirrors c1 gnav's decorateBrandConciergeGlobal
export async function loadBrandConcierge(block) {
  if (isAcomAssistantEnabled()) {
    const { decorateAcomAssistantGnavBlock } = await loadAcomAssistantGnavModule();
    decorateAcomAssistantGnavBlock(block);
    return;
  }
  const { base } = getConfig();
  const [{ default: initBrandConcierge }] = await Promise.all([
    import('../brand-concierge-global/brand-concierge-global.js'),
    loadStyles(`${base}/c2/blocks/brand-concierge-global/brand-concierge-global.css`),
  ]);
  await initBrandConcierge(block);
}

// Mirrors c1 gnav's AUP SDK lifecycle: eager preload once IMS is ready (or after a
// late IMS load), lazy init via fetchAUPSDKInstance, and retry after a failed preload.
export function initAupSdk({ imsReady, unavEnabled }) {
  let instancePromise = null;
  const fetchAUPSDKInstance = () => {
    if (!instancePromise) {
      instancePromise = import('../../../blocks/global-navigation/utilities/aup-sdk.js')
        .then(({ preloadAupSdk }) => preloadAupSdk());
      instancePromise.catch(() => { instancePromise = null; });
    }
    return instancePromise;
  };
  const preload = () => {
    if (!isAupEnabled(unavEnabled)) return;
    fetchAUPSDKInstance().catch((e) => lanaLog({
      message: 'GNAV: eager AUP SDK preload failed; falling back to lazy init',
      e,
      tags: 'universalnav',
      errorType: 'i',
      severity: 'info',
    }));
  };
  imsReady.then(preload, (error) => {
    if (error?.message === 'IMS timeout') {
      window.addEventListener('onImsLibInstance', preload, { once: true });
    }
  });
  return fetchAUPSDKInstance;
}

export default async function init(el) {
  const config = getConfig();
  const isLingo = lingoActive();
  const federalDomain = getFederalDomain(config);
  const federalGnavUrl = new URL('libs/global-navigation/dist/main.js', `${federalDomain}/`).href;

  if (isC2GnavOnC1Host()) el.classList.add('c2-gnav-c1-host');

  // Unlike the c1 gnav block, nothing else on a standalone c2 page bootstraps
  // IMS. Without this, window.adobeIMS never initializes and UNAV's internal
  // isSignedInUser() check times out (uncaught) after 5s, leaving the unav
  // slot empty. Skip if adobeIMS is already initialized (e.g. a host that
  // bootstraps IMS itself outside of milo's loadIms) to avoid clobbering it.
  const imsReady = window.adobeIMS?.initialized ? Promise.resolve() : loadIms();
  // Handle early rejection while Federal is still fetching/rendering. Keep the
  // original promise so UNAV can wait for readiness and recover from a timeout.
  imsReady.catch((error) => {
    if (error?.message === 'IMS timeout') return;
    lanaLog({
      message: 'Failed to initialize IMS for federal global navigation',
      e: error,
      tags: 'global-navigation',
      errorType: 'i',
    });
  });

  const universalNavMeta = getMetadata('universal-nav')?.toLowerCase();
  const unavEnabled = universalNavMeta === 'on'
    || !!universalNavMeta?.split(',').map((option) => option.trim()).filter(Boolean).length;
  const fetchAUPSDKInstance = initAupSdk({ imsReady, unavEnabled });

  const placeholdersPromise = (async () => {
    const { fetchPlaceholders, getGeoIpPlaceholders } = await import('../../../features/placeholders.js');
    // Federal does a flat token swap with no geo decoration, so merge geo-IP overrides
    // here or {{…-geo-ip}} tokens resolve to the base value. The sheet is federal-owned
    // (parallel to federal's placeholders.json), authored once for every site.
    const geoIpSource = `${federalDomain}/globalnav/placeholders-geo-ip.json`;
    const [placeholders, geoIp] = await Promise.all([
      fetchPlaceholders({ config }),
      isLingo ? getGeoIpPlaceholders(config, geoIpSource) : null,
    ]);
    const map = new Map(Object.entries(placeholders));
    geoIp?.forEach((value, key) => map.set(key, value));
    // MEP manifest "placeholders" sheet overrides win last, matching getPlaceholder
    // precedence (config.placeholders beats geo-IP in placeholders.js).
    Object.entries(config.placeholders ?? {}).forEach(([key, value]) => map.set(key, value));
    return map;
  })();
  // for now we only support inBlock commands.
  // Since MEP on gnav is relatively rare we'll
  // keep it at this and see if any problems crop up.
  const mepGnav = config.mep?.inBlock?.['global-navigation'];
  const commands = mepGnav?.commands ?? [];
  const gnavMepCommands = config?.mep?.commands?.filter(
    (command) => command?.modifiers?.includes('include-gnav'),
  ) || [];

  const personalizationHandler = async (cs, root) => {
    const { handleCommands } = await import('../../../features/personalization/personalization.js');
    return handleCommands(cs, root, true, true);
  };

  // Mirrors fragment.js's mep.fragments lookup + handleFragmentCommand: swaps
  // a nested `#_inline` product-card (or other) fragment href for whatever
  // MEP's page-wide fragment-replace manifest points it at.
  const resolveFragmentHref = async (href) => {
    const isFederalHref = href.includes('/federal/');
    const path = isFederalHref
      ? getFederatedUrl(href).replace('#_inline', '')
      : new URL(href).pathname;
    const mepFrag = config.mep?.fragments?.[path]
      ?? config.mep?.fragments?.[path.replace(config.locale?.prefix ?? '', '')];
    if (!mepFrag) return href;
    const { handleFragmentCommand } = await import('../../../features/personalization/personalization.js');
    const tempAnchor = document.createElement('a');
    tempAnchor.href = href;
    const resolved = handleFragmentCommand(mepFrag, tempAnchor);
    return resolved ? tempAnchor.href : href;
  };

  const { main } = await import(federalGnavUrl);
  const gnavUrl = new URL(await getGnavSource(), window.location.href);
  const lingoRegion = isLingo ? await getLingoRegion({ useGeoLocation: true }) : null;

  const countryCodePromise = (async () => {
    const { isMasGeoDetectionEnabled } = await import('../../../blocks/merch/merch.js');
    if (!isMasGeoDetectionEnabled()) return undefined;
    return (await getValidatedMarket())?.toUpperCase();
  })().catch(() => undefined);

  const gnavPromise = main({
    localizeLink,
    // Lingo href transformation only; skip when lingo is off.
    ...(isLingo && { decorateBody: localizeGnavLinks }),
    gnavSource: gnavUrl,
    asideSource: null,
    isLocalNav: false,
    mountpoint: el,
    unavEnabled,
    imsReady,
    fetchAUPSDKInstance,
    placeholders: placeholdersPromise,
    miloConfig: config,
    countryCode: countryCodePromise,
    mepMartech: config.mep?.martech || '',
    lingoRegion,
    personalization: {
      commands: [...commands, ...gnavMepCommands],
      handleCommands: personalizationHandler,
      resolveFragmentHref,
    },
    merchDecorators: {
      merch: async (link) => (await import('../../../blocks/merch/merch.js')).default(link),
      masCard: async (link) => (await import('../../../blocks/merch-card-autoblock/merch-card-autoblock.js')).default(link),
    },
    decorateModalLinks,
    shouldBlockLink: shouldBlockGnavLink,
    loadBrandConcierge,
    appendHtmlToLink,
    convertStageLinks: ({ anchors, hostname, href }) => {
      convertStageLinks({ anchors, config, hostname, href });
    },
  }).catch((error) => {
    lanaLog({
      message: 'Failed to initialize federal global navigation',
      e: error,
      tags: 'global-navigation',
      errorType: 'e',
    });
    return {};
  });
  gnavPromise.then(async (nav) => {
    if (typeof nav?.getGnavHeight === 'function') {
      federalGetGnavHeight = nav.getGnavHeight.bind(nav);
    }
    // CSS consumers rely on the pinned-promo class even when no JS block subscribes.
    watchGnavHeight();
    scheduleGnavHeightCheck();
    if (typeof nav?.reloadUnav === 'function') {
      // Preserve the legacy host-auth refresh entry point for C2 navigation.
      window.feds = window.feds || {};
      window.feds.nav = window.feds.nav || {};
      window.feds.nav.reloadUnav = nav.reloadUnav.bind(nav);
    }
    requestAnimationFrame(() => window.lenis?.resize());
    decorateAppPrompt(el);
    if (isAcomAssistantEnabled()) {
      try {
        const { decorateAcomAssistantGnav } = await loadAcomAssistantGnavModule();
        decorateAcomAssistantGnav(el);
      } catch (error) {
        lanaLog({
          message: 'AcomAssistant: failed to load GNav module',
          e: error,
          tags: 'acom-assistant',
          severity: 'error',
        });
      }
    }
  });
  config.federal = { fedsGlobalNavigation: gnavPromise };
}
