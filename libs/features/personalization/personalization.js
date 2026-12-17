/* eslint-disable default-param-last */
/* eslint-disable no-underscore-dangle */
/* eslint-disable no-console */

import {
  createTag,
  getConfig,
  getMetadata,
  loadLink,
  loadScript,
  localizeLinkAsync,
  getFederatedUrl,
  isSignedOut,
  isTrustedUrl,
  isSameOriginManifestPath,
  isBot,
  computeDetectedMarketCountry,
  getCookie,
  isMasImsLoginEnabled,
  normCountryCode,
} from '../../utils/utils.js';
import { getMepConsentConfig, sendAnalytics } from '../../martech/helpers.js';
import { sanitizeHtmlBody } from '../../utils/sanitizeHtml.js';

/* c8 ignore start */
const getUA = () => navigator.userAgent;
const PHONE_SIZE = window.screen.width < 550 || window.screen.height < 550;
const safariIpad = getUA().includes('Macintosh') && navigator.maxTouchPoints > 1;
const isGalaxyTab = getUA().includes('Linux') && navigator.maxTouchPoints > 1;
const isChromeIOS = getUA().includes('CriOS');
const isEdgeIOS = getUA().includes('EdgiOS');
const isFirefoxIOS = getUA().includes('FxiOS');

export const US_GEO = 'en-us';
export const PERSONALIZATION_TAGS = {
  all: () => true,
  chrome: () => (getUA().includes('Chrome') && !getUA().includes('Edg')) || isChromeIOS,
  firefox: () => getUA().includes('Firefox') || isFirefoxIOS,
  safari: () => getUA().includes('Safari') && !getUA().includes('Chrome') && !isChromeIOS && !isEdgeIOS && !isFirefoxIOS,
  edge: () => getUA().includes('Edg'),
  android: () => getUA().includes('Android') || isGalaxyTab,
  ios: () => /iPad|iPhone|iPod/.test(getUA()) || safariIpad,
  windows: () => getUA().includes('Windows'),
  mac: () => getUA().includes('Macintosh') && !safariIpad,
  'mobile-device': () => safariIpad
    || /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Touch/i
      .test(getUA()) || isGalaxyTab,
  phone: () => PERSONALIZATION_TAGS['mobile-device']() && PHONE_SIZE,
  tablet: () => PERSONALIZATION_TAGS['mobile-device']() && !PHONE_SIZE,
  desktop: () => !PERSONALIZATION_TAGS['mobile-device'](),
  loggedout: () => isSignedOut(),
  loggedin: () => !isSignedOut(),
};
const PERSONALIZATION_KEYS = Object.keys(PERSONALIZATION_TAGS);
/* c8 ignore stop */

const CLASS_EL_DELETE = 'p13n-deleted';
const CLASS_EL_REPLACE = 'p13n-replaced';
const COLUMN_NOT_OPERATOR = 'not ';
const TARGET_EXP_PREFIX = 'target-';
const INLINE_HASH = '_inline';
const MARTECH_RETURNED_EVENT = 'martechReturned';
const PAGE_URL = new URL(window.location.href);
export const FLAGS = {
  all: 'all',
  includeFragments: 'include-fragments',
  includeGnav: 'include-gnav',
};
let isPostLCP = false;
const SELECTOR_TYPES = {
  fragment: 'fragment',
  twpButtons: 'twp-buttons',
  other: 'other',
};

export const PROMO_OR_NO_OFFER_CHANGES = 'promo or no offer changes';
export const NON_PERSONALIZED_OFFER_TEST = 'non-personalized offer test';
export const PERSONALIZED_OFFER = 'personalized offer';

export const TRACKED_MANIFEST_TYPE = 'personalization';

// Replace any non-alpha chars except comma, space, ampersand, colon, and hyphen
const RE_KEY_REPLACE = /[^a-z0-9\- _,&=:]/g;

const MANIFEST_KEYS = [
  'action',
  'selector',
  'pagefilter',
  'page filter',
  'page filter optional',
  'country filter',
  'country filter optional',
];

export const DATA_TYPE = {
  JSON: 'json',
  TEXT: 'text',
};

const IN_BLOCK_SELECTOR_PREFIX = 'in-block:';

const isDamContent = (path) => path?.includes('/content/dam/');

export const normalizePath = (p, localize = true) => {
  let path = p;

  if (path?.includes('#_dnn')) return path.replace('#_dnn', '');

  if (isDamContent(path) || !path?.includes('/')) return path;

  const isFederal = path.includes('/federal/');

  const config = getConfig();
  if (!path.startsWith(config.codeRoot) && !path.startsWith('http') && !path.startsWith('/')) {
    path = `/${path}`;
  }

  try {
    const url = new URL(path);
    const { hash, pathname, search } = url;
    const firstFolder = pathname.split('/')[1];
    const mepHash = '#_dnt';

    const isKnownOrigin = path.startsWith(config.codeRoot)
      || path.includes('.hlx.')
      || path.includes('.aem.')
      || path.includes('.adobe.')
      || path.includes('localhost:');

    if (isKnownOrigin) {
      if (!localize
        || config.locale?.ietf === 'en-US'
        || hash?.includes(mepHash)
        || firstFolder in config.locales
        || path?.includes('.json')) {
        path = pathname;
      } else {
        path = isFederal
          ? `${config.locale.prefix}${pathname}`
          : `${config.locale.prefix}${normalizePath(pathname)}`;
      }
    }
    path = isFederal ? getFederatedUrl(path) : path;
    if (isKnownOrigin) {
      return `${path}${search}${hash.replace(mepHash, '')}`;
    }
    const normalizedUrl = new URL(path);
    normalizedUrl.hash = normalizedUrl.hash.replace(mepHash, '');
    return normalizedUrl.toString();
  } catch (e) {
    path = isFederal ? getFederatedUrl(path) : path;
    return path;
  }
};

export const getFileName = (path) => path?.split('/').pop();

const isInLcpSection = (el) => {
  const lcpSection = document.querySelector('body > main > div');
  return lcpSection === el || lcpSection?.contains(el);
};

const GLOBAL_CMDS = [
  'insertscript',
  'replacepage',
  'updateframework',
  'updatemetadata',
  'useblockcode',
];

const CREATE_CMDS = {
  insertafter: 'afterend',
  insertbefore: 'beforebegin',
  prepend: 'afterbegin',
  append: 'beforeend',
};

const COMMANDS_KEYS = {
  remove: 'remove',
  replace: 'replace',
  analyticIfSeen: 'analyticifseen',
  updateAttribute: 'updateattribute',
};

function addIds(el, manifestId, targetManifestId) {
  if (manifestId) {
    el.dataset.manifestId = manifestId;
    const { path } = el.dataset;
    el.dataset.manifestDisplay = path ? `${manifestId}: ${path}` : `${manifestId}: html`;
  }
  if (targetManifestId) el.dataset.adobeTargetTestid = targetManifestId;
}

function getSelectorType(selector) {
  const sel = selector.toLowerCase().trim();
  if (sel.startsWith('/') || sel.startsWith('http')) return SELECTOR_TYPES.fragment;
  if (sel === 'twp buttons') return SELECTOR_TYPES.twpButtons;
  return SELECTOR_TYPES.other;
}

export function replacePlaceholders(value, ph) {
  const placeholders = ph || getConfig().placeholders;
  if (!placeholders) return value;
  let val = value;
  const matches = val.match(/{{(.*?)}}/g);
  if (!matches) return val;
  matches.forEach((match) => {
    const key = match.replace(/{{|}}/g, '').trim();
    if (placeholders[key]) val = val.replace(match, placeholders[key]);
  });
  return val;
}

const getUpdatedHref = (el, content, action) => {
  const href = el.getAttribute('href');
  const newContent = replacePlaceholders(content);
  if (action === 'insertafter' || action === 'append') return `${href}${newContent}`;
  if (action === 'insertbefore' || action === 'prepend') return `${newContent}${href}`;
  return newContent;
};

const MEDIA_SEL = 'img[src*="media_"], source[srcset*="media_"]';

const isBrokenImage = (el) => {
  const img = el.tagName === 'IMG' ? el : el.parentElement?.querySelector('img');
  return !!img?.complete && !img.naturalWidth;
};

const recordRemovedMedia = (el) => {
  const { mep } = getConfig();
  if (!mep) return;
  [el, ...el.querySelectorAll(MEDIA_SEL)]
    .filter((m) => m.matches(MEDIA_SEL) && !isBrokenImage(m))
    .forEach((m) => {
      mep.removedMedia ??= new Set();
      mep.removedMedia.add(m.getAttribute(m.tagName === 'IMG' ? 'src' : 'srcset'));
    });
};

const createFrag = async (el, action, content, manifestId, targetManifestId) => {
  if (action === 'replace') el.classList.add(CLASS_EL_DELETE, CLASS_EL_REPLACE);
  let href = content;
  try {
    const { pathname, search, hash } = new URL(content);
    href = `${pathname}${search}${hash}`;
  } catch {
    // ignore
  }
  const a = createTag('a', { href });
  a.textContent = content;
  addIds(a, manifestId, targetManifestId);
  let containerType = 'other';
  const parent = el.parentElement;
  const grandParent = el.parentElement?.parentElement;
  if (parent?.nodeName === 'MAIN') containerType = 'section';
  else if (parent?.nodeName === 'DIV' && parent?.classList.length && !parent?.classList.contains('section')) containerType = 'row';
  else if (grandParent?.nodeName === 'DIV' && grandParent?.classList.length && !grandParent?.classList.contains('section')) containerType = 'cell';

  const noParagraphWrap = !!el?.parentElement?.closest('p') // parent el is already inside a paragraph
    || (el.nodeName === 'P' && action.includes('pend')) // parent el IS a p tag, AND you're prepending/appending
    || containerType === 'row'
    || containerType === 'cell';
  let frag = a;

  if (!noParagraphWrap) frag = createTag('p', undefined, frag);
  const hideTarget = frag; // inner p/anchor survives loadArea's top-level section-class reset
  if (containerType === 'row' || containerType === 'section') frag = createTag('div', undefined, frag);
  if (containerType === 'row' || containerType === 'cell') frag = createTag('div', { 'data-mep-replace-type': containerType }, frag);
  const isDelayedModalAnchor = /#.*delay=/.test(href);
  if (isDelayedModalAnchor) hideTarget.classList.add('hide-block');
  if (isInLcpSection(el)) {
    loadLink(`${await localizeLinkAsync(a.href)}.plain.html`, { as: 'fetch', crossorigin: 'anonymous', rel: 'preload' });
  }
  return frag;
};

export const createContent = async (
  el,
  { content, manifestId, targetManifestId, action, modifiers },
) => {
  if (action === 'replace') {
    addIds(el, manifestId, targetManifestId);
  }
  if (el?.nodeName === 'A' && modifiers?.includes('href')) {
    el.setAttribute('href', getUpdatedHref(el, content, action));
    addIds(el, manifestId, targetManifestId);
    return el;
  }
  if (getSelectorType(content) !== SELECTOR_TYPES.fragment) {
    // without <body>, DOMParser hoists leading <style>/<link> into <head> and they'd be dropped
    const newContent = [...sanitizeHtmlBody(`<body>${replacePlaceholders(content)}</body>`).childNodes];

    if (action === 'replace') {
      el.replaceChildren(...newContent);

      return el;
    }

    const container = createTag('div', {}, newContent);
    addIds(container, manifestId, targetManifestId);
    return container;
  }

  const frag = await createFrag(el, action, content, manifestId, targetManifestId);
  addIds(frag, manifestId, targetManifestId);
  return frag;
};

export const handleTwpButtons = (el, selector) => {
  if (getSelectorType(selector) === SELECTOR_TYPES.twpButtons) {
    const secondaryButton = el.closest('p')?.querySelector('em') || el.closest('div')?.querySelector('em');
    if (secondaryButton) {
      secondaryButton.parentElement.querySelectorAll('em').forEach((em) => {
        const strong = createTag('strong');
        [...em.attributes].forEach(({ name, value }) => strong.setAttribute(name, value));
        strong.append(...em.childNodes);
        em.replaceWith(strong);
      });
    }
  }
};

const COMMANDS = {
  [COMMANDS_KEYS.remove]: (el, { content, selector }) => {
    if (content !== 'false') el.classList.add(CLASS_EL_DELETE);
    handleTwpButtons(el, selector);
  },
  [COMMANDS_KEYS.replace]: async (el, cmd) => {
    if (!el || el.classList.contains(CLASS_EL_REPLACE)) return;
    el.insertAdjacentElement(
      'beforebegin',
      await createContent(el, cmd),
    );
  },
  [COMMANDS_KEYS.analyticIfSeen]: (el, cmd) => {
    if (!el || !cmd.content) return;

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        sendAnalytics(`${cmd.content} was seen`);
        observer.unobserve(el);
      }
    });
    observer.observe(el);
  },
  [COMMANDS_KEYS.updateAttribute]: (el, cmd) => {
    const { manifestId, targetManifestId } = cmd;
    if (!cmd.attribute || !cmd.content) return;
    const [attribute, parameter] = cmd.attribute.split('_');
    cmd.content = replacePlaceholders(cmd.content);

    let value;
    if (attribute === 'href' && parameter) {
      const href = el.getAttribute('href');
      switch (parameter) {
        case '#': el.href += el.href.includes(cmd.content) ? '' : cmd.content; break;
        default:
          try {
            const url = new URL(href);
            const parameters = new URLSearchParams(url.search);
            parameters.set(parameter, cmd.content);
            url.search = parameters.toString();
            value = url.toString();
          } catch (error) {
            /* c8 ignore next 2 */
            console.log(`Invalid updateAttribute URL: ${href}`, error.message || error);
          }
      }
    } else {
      value = cmd.content;
      if (attribute === 'href'
        && (!value.startsWith('http') || /\.(hlx|aem)\.|localhost:/.test(value))) {
        value = normalizePath(value);
      }
    }

    if (value) {
      if (attribute === 'href' && /^(javascript|data):/i.test(value.trim())) {
        return;
      }
      el.setAttribute(attribute, value);
      addIds(el, manifestId, targetManifestId);
    }
  },
};

const log = (...msg) => {
  const config = getConfig();
  if (config.mep?.preview) console.log(...msg);
};

export const fetchData = async (url, type = DATA_TYPE.JSON, config) => {
  try {
    const resp = await fetch(normalizePath(url), config);
    if (!resp.ok) {
      /* c8 ignore next 5 */
      if (resp.status === 404) {
        throw new Error('File not found');
      }
      throw new Error(`Invalid response: ${resp.status} ${resp.statusText}`);
    }
    return await resp[type]();
  } catch (e) {
    /* c8 ignore next 3 */
    log(`Error loading content: ${url}`, e.message || e);
  }
  return null;
};

const getBlockProps = (fVal, config, origin) => {
  let val = fVal;
  if (val?.includes('\\')) val = val?.split('\\').join('/');
  if (!val?.startsWith('/')) val = `/${val}`;
  const blockSelector = val?.split('/').pop();

  if (val.startsWith('/libs/')) {
    /* c8 ignore next 1 */
    val = `${config.miloLibs || config.codeRoot}${val.replace('/libs', '')}`;
  } else {
    val = `${origin}${val}`;
  }

  return { blockSelector, blockTarget: val };
};

const consolidateArray = (arr, prop, existing = []) => arr
  .reduce((results, i) => [...results, ...i[prop] || []], existing);

const consolidateObjects = (arr, prop, existing = {}) => arr.reduce((propMap, item) => {
  item[prop]?.forEach((i) => {
    const { selector, val } = i;
    if (prop === 'blocks') {
      propMap[selector] = val;
      return;
    }

    if (selector in propMap) return;
    const action = {
      action: i.action,
      fragment: val,
      selector,
      manifestPath: item.manifestPath,
      manifestId: i.manifestId,
      targetManifestId: i.targetManifestId,
    };
    // eslint-disable-next-line no-restricted-syntax
    for (const key in propMap) {
      if (propMap[key].fragment === selector) propMap[key] = action;
    }
    propMap[selector] = action;
  });
  return { ...existing, ...propMap };
}, {});

export const matchGlob = (searchStr, inputStr) => {
  const pattern = searchStr.replace(/\*\*/g, '.*');
  const reg = new RegExp(`^${pattern}(\\.html)?$`, 'i'); // devtool bug needs this backtick: `
  return reg.test(inputStr);
};

export async function replaceInner(path, element) {
  if (!path || !element) return false;
  let plainPath = path.endsWith('/') ? `${path}index` : path;
  plainPath = plainPath.endsWith('.plain.html') ? plainPath : `${plainPath}.plain.html`;
  const html = await fetchData(plainPath, DATA_TYPE.TEXT, { redirect: 'error' });
  if (!html) return false;

  recordRemovedMedia(element);
  element.replaceChildren(...Array.from(sanitizeHtmlBody(html).childNodes));
  const { decorateArea } = getConfig();
  if (decorateArea) decorateArea(element);
  return true;
}
/* c8 ignore stop */

const setMetadata = (metadata) => {
  const { selector, val } = metadata;
  if (!selector || !val) return;
  const propName = selector.startsWith('og:') ? 'property' : 'name';
  let metaEl = document.querySelector(`meta[${propName}="${selector}"]`);
  if (!metaEl) {
    metaEl = createTag('meta', { [propName]: selector });
    document.head.append(metaEl);
  }
  metaEl.setAttribute('content', val);
};

function updateFramework(updateFrameworkList) {
  if (!updateFrameworkList?.length) return;
  const fwVal = updateFrameworkList[0].val?.trim().toLowerCase();
  if (!/^c\d+$/.test(fwVal)) return;
  const currentFoundation = getMetadata('foundation') || 'c1';
  if (currentFoundation === fwVal) return;
  const { miloLibs, codeRoot } = getConfig();
  const libsPath = miloLibs || codeRoot;
  const existing = document.head.querySelector(
    `link[href^="${libsPath}"][href$="/styles/styles.css"]`,
  );
  setMetadata({ selector: 'foundation', val: fwVal });
  const stylesPrefix = fwVal === 'c1' ? '' : `/${fwVal}`;
  loadLink(`${libsPath}${stylesPrefix}/styles/styles.css`, {
    rel: 'stylesheet',
    callback: (status) => {
      if (status === 'load') existing?.remove();
    },
  });
}

function toLowerAlpha(str) {
  const modifiedStr = str.toLowerCase();
  if (!modifiedStr.includes('countryip') && !modifiedStr.includes('previouspage')) {
    return modifiedStr.replace(RE_KEY_REPLACE, '');
  }
  return modifiedStr.replace(RE_KEY_REPLACE, (char) => (['(', ')', '/', '*'].includes(char) ? char : ''));
}

function normalizeKeys(obj) {
  return Object.keys(obj).reduce((newObj, key) => {
    newObj[toLowerAlpha(key)] = obj[key];
    return newObj;
  }, {});
}

function registerInBlockActions(command) {
  const blockAndSelector = command.selector.substring(IN_BLOCK_SELECTOR_PREFIX.length)
    .trim().split(/\s+/);
  const [blockName] = blockAndSelector;

  const config = getConfig();
  config.mep.inBlock ??= {};
  config.mep.inBlock[blockName] ??= {};

  let blockSelector;
  if (blockAndSelector.length === 1) delete command.selector;
  if (blockAndSelector.length > 1) {
    blockSelector = blockAndSelector.slice(1).join(' ');
    command.selector = blockSelector;
    if (blockSelector.startsWith('https://mas.adobe.com/')) {
      const getFragmentParams = (masUrl) => {
        const { hash } = new URL(masUrl);
        const hashValue = hash.startsWith('#') ? hash.substring(1) : hash;
        const searchParams = new URLSearchParams(hashValue);
        return {
          fragment: searchParams.get('fragment') || searchParams.get('query'),
          field: searchParams.get('field') || '',
          ...(searchParams.get('pzn') && { pzn: searchParams.get('pzn') }),
        };
      };
      const { fragment: sourceFragment, field } = getFragmentParams(blockSelector);
      blockSelector = sourceFragment;
      if (blockSelector) {
        config.mep.inBlock[blockName].fragments ??= {};
        const { fragments } = config.mep.inBlock[blockName];
        const { fragment: targetFragment, pzn } = getFragmentParams(command.content);
        command.content = targetFragment;
        if (pzn) command.pzn = pzn;
        fragments[blockSelector] ??= {};
        fragments[blockSelector][field] = command;
        let overridesParent = document.querySelector('div.mas-overrides');
        if (!overridesParent) {
          overridesParent = createTag('div', { style: 'display: none;', class: 'mas-overrides' });
          document.body.appendChild(overridesParent);
        }
        const preloadSelector = command.pzn
          ? `aem-fragment[fragment="${command.content}"][pzn="${command.pzn}"]`
          : `aem-fragment[fragment="${command.content}"]:not([pzn])`;
        if (!overridesParent.querySelector(preloadSelector)) {
          overridesParent.appendChild(createTag('aem-fragment', {
            fragment: command.content,
            ...(command.pzn && { pzn: command.pzn }),
          }));
        }
      }
      return;
    }
    if (getSelectorType(blockSelector) === SELECTOR_TYPES.fragment) {
      if (blockSelector.includes('/federal/')) blockSelector = getFederatedUrl(blockSelector);
      if (command.content.includes('/federal/')) command.content = getFederatedUrl(command.content);
      config.mep.inBlock[blockName].fragments ??= {};
      const { fragments } = config.mep.inBlock[blockName];
      delete command.selector;
      if (blockSelector in fragments) return;

      // eslint-disable-next-line no-restricted-syntax
      for (const key in fragments) {
        if (fragments[key].content === blockSelector) fragments[key] = command;
      }
      fragments[blockSelector] = command;

      blockSelector = normalizePath(blockSelector);
      // eslint-disable-next-line no-restricted-syntax
      for (const key in fragments) {
        if (fragments[key].content === blockSelector) fragments[key] = command;
      }
      fragments[blockSelector] = command;
      return;
    }
  }
  config.mep.inBlock[blockName].commands ??= [];
  config.mep.inBlock[blockName].commands.push(command);
}

const updateEndNumber = (endNumber, term) => (endNumber
  ? term.replace(endNumber, `:nth-child(${endNumber})`)
  : term);
function modifySelectorTerm(termParam) {
  let term = termParam;
  const specificSelectors = {
    section: 'main > div',
    'primary-cta': 'strong a',
    'secondary-cta': 'em a',
    'action-area': '*:has(> em a, > strong a)',
    'any-marquee-section': 'main > div:has([class*="marquee"])',
    'any-marquee': '[class*="marquee"]',
    'any-header': ':is(h1, h2, h3, h4, h5, h6)',
  };
  const otherSelectors = ['row', 'col'];
  const htmlEls = [
    'html', 'body', 'header', 'footer', 'main',
    'div', 'a', 'p', 'strong', 'em', 'picture', 'source', 'img', 'h',
    'ul', 'ol', 'li',
  ];
  const startTextMatch = term.match(/^[a-zA-Z/./-]*/);
  const startText = startTextMatch ? startTextMatch[0].toLowerCase() : '';
  const startTextPart1 = startText.split(/\.|:/)[0];
  const endNumberMatch = term.match(/[0-9]*$/);
  const endNumber = endNumberMatch && startText.match(/^[a-zA-Z]/) ? endNumberMatch[0] : '';
  if (!startText || htmlEls.includes(startText)) return term;
  if (otherSelectors.includes(startText)) {
    term = term.replace(startText, '> div');
    term = updateEndNumber(endNumber, term);
    return term;
  }
  if (Object.keys(specificSelectors).includes(startTextPart1)) {
    term = term.replace(startTextPart1, specificSelectors[startTextPart1]);
    term = updateEndNumber(endNumber, term);
    return term;
  }

  if (!startText.startsWith('.')) term = `.${term}`;
  if (endNumber) {
    term = term.replace(endNumber, '');
    term = `${term}:nth-child(${endNumber} of ${term})`;
  }
  return term;
}
function getModifiers(selector) {
  let sel = selector;
  const modifiers = [];
  const flags = sel.split(/\s+#_/);
  if (flags.length) {
    sel = flags.shift();
    flags.forEach((flag) => {
      flag.split(/_|#_/).forEach((mod) => modifiers.push(mod.toLowerCase().trim()));
    });
  }
  if (getSelectorType(sel) === SELECTOR_TYPES.twpButtons) {
    modifiers.push(FLAGS.includeFragments);
    modifiers.push(FLAGS.all);
    modifiers.push(FLAGS.includeGnav);
  }

  return { sel, modifiers };
}
export function modifyNonFragmentSelector(selector, action) {
  const { sel, modifiers } = getModifiers(selector);

  let modifiedSelector = sel
    .split('>').join(' > ')
    .split(',').join(' , ')
    .replaceAll(/main\s*>?\s*(section\d*)/gi, '$1')
    .split(/\s+/)
    .map(modifySelectorTerm)
    .join(' ')
    .trim();

  let attribute;

  if (action === COMMANDS_KEYS.updateAttribute) {
    const string = modifiedSelector.split(' ').pop();
    attribute = string.replace('.', '');
    modifiedSelector = modifiedSelector.replace(string, '').trim();
  }

  if (action === COMMANDS_KEYS.remove && getSelectorType(selector) === SELECTOR_TYPES.twpButtons) {
    modifiedSelector = 'a:not([data-remove="false"])';
  }

  return {
    modifiedSelector,
    modifiers,
    attribute,
  };
}

function getSelectedElements(sel, rootEl, forceRootEl, action) {
  const root = forceRootEl ? rootEl : document;
  const selector = sel.trim();
  if (!selector) return {};

  if (getSelectorType(selector) === SELECTOR_TYPES.fragment) {
    try {
      const fragments = root.querySelectorAll(
        `a[href*="${normalizePath(selector, false)}"], a[href*="${normalizePath(selector, true)}"]`,
      );
      return { els: fragments, modifiers: [FLAGS.all, FLAGS.includeFragments] };
    } catch (e) {
      /* c8 ignore next 2 */
      return { els: [], modifiers: [] };
    }
  }
  const {
    modifiedSelector,
    modifiers,
    attribute,
  } = modifyNonFragmentSelector(selector, action);

  let els;
  try {
    els = root.querySelectorAll(modifiedSelector);
    if (getSelectorType(selector) === SELECTOR_TYPES.twpButtons) {
      const regex = /free.trial|essai gratuit|kostenlos testen|testversion|無料で始める|détails de la version d’essai gratuite|details zur kostenlosen testversion/g;
      els = [...els]
        .filter((el) => el.outerHTML.toLowerCase().match(regex))
        .map((el) => (['strong', 'em'].includes(el.parentElement.tagName.toLowerCase())
          ? el.parentElement
          : el));
    }
  } catch (e) {
    /* eslint-disable-next-line no-console */
    log('Invalid selector: ', selector);
    return {};
  }
  if (modifiers.includes(FLAGS.all) || !els.length) return { els, modifiers, attribute };
  els = [els[0]];
  return { els, modifiers, attribute };
}

const addHash = (url, newHash) => {
  if (!newHash) return url;
  try {
    const { origin, pathname, search } = new URL(url);
    return `${origin}${pathname}${search}#${newHash}`;
  } catch (e) {
    return `${url}#${newHash}`;
  }
};

const setDataIdOnChildren = (sections, id, value) => {
  [...sections[0].children].forEach(
    (child) => (child.dataset[id] = value),
  );
};

export const updateFragDataProps = (a, inline, sections, fragment) => {
  const { manifestId, adobeTargetTestid } = a.dataset;
  if (inline) {
    if (manifestId) {
      setDataIdOnChildren(sections, 'manifestId', manifestId);
      const { path } = fragment.dataset;
      const display = path ? `${manifestId}: ${path}` : `${manifestId}: html`;
      setDataIdOnChildren(sections, 'manifestDisplay', display);
    }
    if (adobeTargetTestid) setDataIdOnChildren(sections, 'adobeTargetTestid', adobeTargetTestid);
    if (fragment.dataset.mepLingoRoc) setDataIdOnChildren(sections, 'mepLingoRoc', fragment.dataset.mepLingoRoc);
    if (fragment.dataset.mepLingoFallback) {
      setDataIdOnChildren(sections, 'mepLingoFallback', fragment.dataset.mepLingoFallback);
    }
  } else {
    addIds(fragment, manifestId, adobeTargetTestid);
  }
};

export const deleteMarkedEls = (rootEl = document) => {
  [...rootEl.querySelectorAll(`.${CLASS_EL_DELETE}`)]
    .forEach((el) => {
      recordRemovedMedia(el);
      el.remove();
    });
};

export function addSectionAnchors(rootEl = document) {
  rootEl.querySelectorAll('.section-metadata').forEach((block) => {
    [...block.children].forEach((row) => {
      const col1 = row.children[0]?.textContent.toLowerCase().trim();
      const col2 = row.children[1]?.textContent.toLowerCase().trim().replaceAll(/\s+/g, '-');
      if (!col1 || !col2 || col1 !== 'anchor') return;
      block.parentElement.setAttribute('id', col2);
    });
  });
}

export async function handleCommands(
  commands,
  rootEl = document,
  forceInline = false,
  forceRootEl = false,
) {
  const section1 = document.querySelector('main > div');
  addSectionAnchors(rootEl);
  for (const cmd of commands) {
    const { action, selector } = cmd;
    if (forceInline
      && action !== 'updateattribute'
      && getSelectorType(cmd.content) === SELECTOR_TYPES.fragment
      && !cmd.content.includes(INLINE_HASH)) {
      cmd.content = addHash(cmd.content, INLINE_HASH);
    }
    if (selector.startsWith(IN_BLOCK_SELECTOR_PREFIX)) {
      registerInBlockActions(cmd);
      cmd.selectorType = IN_BLOCK_SELECTOR_PREFIX;
    } else {
      const {
        els,
        modifiers,
        attribute,
      } = getSelectedElements(selector, rootEl, forceRootEl, action);

      Object.assign(cmd, { modifiers, attribute });

      for (const el of els || []) {
        if (el
          && (action in COMMANDS || action in CREATE_CMDS)
          && (!rootEl || rootEl.contains(el))
          && (!isPostLCP || !section1?.contains(el))) {
          if (action in COMMANDS) {
            await COMMANDS[action](el, cmd);
          } else {
            const insertAnchor = getSelectorType(selector) === SELECTOR_TYPES.fragment
              ? el.parentElement
              : el;
            insertAnchor?.insertAdjacentElement(
              CREATE_CMDS[action],
              await createContent(insertAnchor, cmd),
            );
          }
        }
      }
      if ((els?.length && !cmd.modifiers?.includes(FLAGS.all))
        || !cmd.modifiers?.includes(FLAGS.includeFragments)) {
        cmd.completed = true;
      }
    }
  }
  deleteMarkedEls(rootEl);
  return commands.filter((cmd) => !cmd.completed
    && cmd.selectorType !== IN_BLOCK_SELECTOR_PREFIX);
}

const getCountryList = (countryValues) => countryValues.split(',')
  .map((country) => normCountryCode(country.trim()))
  .filter(Boolean);

const matchesCountryList = (countryList, config) => {
  if (!countryList.length) return false;
  const countryIP = normCountryCode(config.mep?.countryIP);
  return !!countryIP && countryList.includes(countryIP);
};

export const matchesCountryFilter = (filterValue, config = getConfig()) => {
  if (!filterValue.trim()) return true;
  const countryList = getCountryList(filterValue);
  if (!countryList.length) {
    log('Country filter contains no country codes:', filterValue);
    return false;
  }
  return matchesCountryList(countryList, config);
};

const matchesCountryIP = (name, config) => {
  const countryValues = name.match(/countryip\(([^)]+)\)/)?.[1];
  if (!countryValues) return false;
  return matchesCountryList(getCountryList(countryValues), config);
};

function hasCountryMatch(str, config) {
  return str.includes('countryip') && matchesCountryIP(str, config);
}

const getVariantInfo = (line, variantNames, variants, manifestPath, fTargetId) => {
  const config = getConfig();
  let manifestId = getFileName(manifestPath);
  let targetId = manifestId.replace('.json', '');
  if (fTargetId) targetId = fTargetId;
  if (!config.mep?.preview) manifestId = false;
  // retro support
  const action = line.action?.toLowerCase()
    .replace('content', '').replace('fragment', '').replace('tosection', '');
  if (!action) {
    log('Row found with empty action field: ', line);
    return;
  }
  const pageFilter = line['page filter'] || line['page filter optional'];
  const countryFilter = line['country filter'] || line['country filter optional'];
  const { selector } = line;

  if (pageFilter && !matchGlob(pageFilter, new URL(window.location).pathname)) return;
  if (countryFilter && !matchesCountryFilter(countryFilter, config)) return;

  if (!config.mep?.preview) manifestId = false;
  const { origin } = PAGE_URL;
  variantNames.forEach((vn) => {
    const targetManifestId = vn.includes(TARGET_EXP_PREFIX) ? targetId : false;
    if (!line[vn] || line[vn].toLowerCase() === 'false') return;

    const variantInfo = {
      action,
      selector,
      pageFilter,
      content: line[vn],
      selectorType: getSelectorType(selector),
      manifestId,
      targetManifestId,
    };

    if (action in COMMANDS && variantInfo.selectorType === SELECTOR_TYPES.fragment) {
      variants[vn].fragments.push({
        selector: normalizePath(variantInfo.selector.split(' #_')[0]),
        val: normalizePath(line[vn]),
        action,
        manifestId,
        targetManifestId,
      });
    } else if (GLOBAL_CMDS.includes(action)) {
      variants[vn][action] = variants[vn][action] || [];

      if (action === 'useblockcode') {
        const { blockSelector, blockTarget } = getBlockProps(line[vn], config, origin);
        variants[vn][action].push({
          selector: blockSelector,
          val: blockTarget,
          pageFilter,
          manifestId,
          targetManifestId,
        });
      } else {
        variants[vn][action].push({
          selector: normalizePath(selector),
          val: normalizePath(line[vn]),
          pageFilter,
          manifestId,
          targetManifestId,
        });
      }
    } else if (action in COMMANDS || action in CREATE_CMDS) {
      variants[vn].commands.push(variantInfo);
    }
  });
};

export function parseManifestVariants(data, manifestPath, targetId) {
  if (!data?.length) return null;

  const manifestConfig = {};
  const experiences = data.map((d) => normalizeKeys(d));

  try {
    const variants = {};
    const variantNames = Object.keys(experiences[0])
      .filter((vn) => !MANIFEST_KEYS.includes(vn));

    variantNames.forEach((vn) => {
      variants[vn] = { commands: [], fragments: [] };
    });

    experiences.forEach((line) => {
      getVariantInfo(line, variantNames, variants, manifestPath, targetId);
    });

    manifestConfig.variants = variants;
    manifestConfig.variantNames = variantNames;
    const config = getConfig();
    if (!config.mep?.preview) manifestConfig.manifestId = false;

    return manifestConfig;
  } catch (e) {
    /* c8 ignore next 3 */
    log('error parsing personalization manifestConfig:', e, experiences);
  }
  return null;
}

export async function createMartechMetadata(placeholders, config, column) {
  if (config.locale.ietf === 'en-US') return;

  await import('../../martech/attributes.js').then(({ processTrackingLabels }) => {
    config.mep.analyticLocalization ??= {};

    placeholders.forEach((item, i) => {
      const firstRow = placeholders[i];
      let usValue = firstRow[US_GEO] || firstRow.us || firstRow.en || firstRow.key;

      if (!usValue) return;

      usValue = processTrackingLabels(usValue);
      const translatedValue = processTrackingLabels(item[column]);
      config.mep.analyticLocalization[translatedValue] = usValue;
    });
  });
}
export function parsePlaceholders(placeholders, config, selectedVariantName = '', pathname = new URL(window.location).pathname) {
  if (!placeholders?.length || selectedVariantName === 'default') return config;
  const { countryIP } = config.mep || {};
  const valueNames = [
    selectedVariantName.toLowerCase(),
    config.mep?.prefix,
    config.locale.region.toLowerCase(),
    ...(countryIP ? [`countryip(${countryIP})`] : []),
    config.locale.ietf.toLowerCase(),
    ...config.locale.ietf.toLowerCase().split('-'),
    'value',
    'other',
  ];
  const keys = placeholders?.length ? Object.entries(placeholders[0]) : [];
  const keyVal = keys.find(([key]) => {
    const modifiedStr = key.toLowerCase();
    return valueNames.includes(modifiedStr) || hasCountryMatch(modifiedStr, config);
  });
  const key = keyVal?.[0];

  const seenKeys = new Set();
  const filteredPlaceholders = placeholders.filter((item) => {
    const pageFilter = item['page filter'] || item['page filter (optional)'];
    if (seenKeys.has(item.key) || (pageFilter && !matchGlob(pageFilter, pathname))) return false;
    seenKeys.add(item.key);
    return true;
  });

  if (key) {
    const results = filteredPlaceholders.reduce((res, item) => {
      res[item.key] = item[key];
      return res;
    }, {});
    config.placeholders = { ...(config.placeholders || {}), ...results };
  }

  createMartechMetadata(filteredPlaceholders, config, key);

  return config;
}

const checkForParamMatch = (paramStr) => {
  const [name, val] = paramStr.split('param-')[1].split('=');
  if (!name) return false;
  const params = new URLSearchParams(
    Array.from(PAGE_URL.searchParams, ([key, value]) => [key.toLowerCase(), value?.toLowerCase()]),
  );
  const searchParamVal = params.get(name.toLowerCase());
  if (searchParamVal !== null) {
    if (val) return val === searchParamVal;
    return true; // if no val is set, just check for existence of param
  }
  return false;
};

export const checkForPreviousPageMatch = (previousPageStr, lastVisitedPage = document.referrer) => {
  if (!lastVisitedPage) return false;
  const previousPageString = previousPageStr.toLowerCase().split('previouspage-')[1];
  return matchGlob(previousPageString, new URL(lastVisitedPage).pathname);
};

function trimNames(arr) {
  return arr.map((v) => v.trim()).filter(Boolean);
}
export function buildVariantInfo(variantNames) {
  return variantNames.reduce((acc, name) => {
    let nameArr = [name];
    if (!name.startsWith(TARGET_EXP_PREFIX)) nameArr = name.split(/,(?![^(]*\))/);
    acc[name] = trimNames(nameArr);
    acc.allNames = [...acc.allNames, ...trimNames(name.split(/(?:\([^)]*\))?,|&|\bnot\b/))];
    return acc;
  }, { allNames: [] });
}

const getXLGListURL = (config) => {
  const sheet = config.env?.name === 'prod' ? 'prod' : 'stage';
  return `https://www.adobe.com/federal/assets/data/mep-xlg-tags.json?sheet=${sheet}`;
};

export const getEntitlementMap = async () => {
  const config = getConfig();
  if (config.mep?.entitlementMap) return config.mep.entitlementMap;
  config.mep ??= {};
  if (config.mep.entitlementMapFetch) return config.mep.entitlementMapFetch;
  config.mep.entitlementMapFetch = (async () => {
    const entitlementUrl = getXLGListURL(config);
    const fetchedData = await fetchData(entitlementUrl, DATA_TYPE.JSON, { redirect: 'error' });
    if (!fetchedData) return config.consumerEntitlements || {};
    const entitlements = {};
    fetchedData?.data?.forEach((ent) => {
      const { id, tagname } = ent;
      entitlements[id] = tagname;
    });
    config.mep.entitlementMap = { ...config.consumerEntitlements, ...entitlements };
    config.mep.entitlementMapFetch = null;
    return config.mep.entitlementMap;
  })();
  return config.mep.entitlementMapFetch;
};

export const getEntitlements = async (data) => {
  const entitlementMap = await getEntitlementMap();

  return data.flatMap((destination) => {
    const ents = destination.segments?.flatMap((segment) => {
      const entMatch = entitlementMap[segment.id];
      return entMatch ? [entMatch] : [];
    });

    return ents || [];
  });
};

async function getPersonalizationVariant(
  manifestPath,
  variantNames = [],
  variantLabel = null,
  manifestConfig,
  source,
) {
  const config = getConfig();
  if (config.mep?.variantOverride?.[manifestPath]) {
    return config.mep.variantOverride[manifestPath];
  }

  const variantInfo = buildVariantInfo(variantNames);

  const entitlementKeys = Object.values(await getEntitlementMap());
  const hasEntitlementTag = entitlementKeys.some((tag) => variantInfo.allNames.includes(tag));

  let userEntitlements = [];
  if (hasEntitlementTag) {
    if (config?.mep?.enablePersV2) {
      userEntitlements = [];
    } else {
      userEntitlements = await config.entitlements();
    }
  }

  const hasMatch = (name) => {
    if (!name) return true;
    if (name === variantLabel?.toLowerCase()) return true;
    if (name.startsWith('param-')) return checkForParamMatch(name);
    if (name.toLowerCase().startsWith('previouspage-')) return checkForPreviousPageMatch(name);
    if (hasCountryMatch(name, config)) return true;
    if (userEntitlements?.includes(name)) return true;
    const { lob } = config.mep.promises;
    if (lob && lob === name.split('lob-')[1]?.toLowerCase()) return true;
    return PERSONALIZATION_KEYS.includes(name) && PERSONALIZATION_TAGS[name]();
  };

  const matchVariant = (n) => {
    // split before checks
    const name = n.includes(':') ? n.split(':')[1] : n;
    if (name.startsWith(TARGET_EXP_PREFIX)) return hasMatch(name);
    const processedList = name.split('&').map((condition) => {
      const reverse = condition.trim().startsWith(COLUMN_NOT_OPERATOR);
      const match = hasMatch(condition.replace(COLUMN_NOT_OPERATOR, '').trim());
      return reverse ? !match : match;
    });
    return !processedList.includes(false);
  };

  const matchingVariant = variantNames.find((variant) => variantInfo[variant].some(matchVariant));
  const { consentType } = manifestConfig;
  if (consentType === NON_PERSONALIZED_OFFER_TEST && source?.includes('target')) {
    try {
      localStorage.setItem(`mep-${manifestPath}`, matchingVariant ?? 'Default');
    } catch { /* do nothing */ }
  }
  return matchingVariant;
}

const createDefaultExperiment = (manifest) => ({
  disabled: manifest.disabled,
  disabledPromo: true,
  event: manifest.event,
  manifest: manifest.manifestPath,
  executionOrder: '1-1',
  selectedVariant: { commands: [], fragments: [] },
  selectedVariantName: 'default',
  variantNames: ['all'],
  variants: {},
  source: ['promo'],
});

export const addMepAnalytics = (config, header) => {
  config.mep?.experiments?.forEach((experiment) => {
    experiment?.selectedVariant?.useblockcode?.forEach(({ selector, targetManifestId }) => {
      if (selector && targetManifestId) {
        document.querySelectorAll(`.${selector}`)
          .forEach((el) => (el.dataset.adobeTargetTestid = targetManifestId));
      }
    });
    if (header) {
      experiment?.selectedVariant?.updatemetadata?.forEach((updateMetaData) => {
        if (updateMetaData?.selector === 'gnav-source' && updateMetaData.targetManifestId) {
          header.dataset.adobeTargetTestid = updateMetaData.targetManifestId;
        }
      });
    }
  });
};

export const overrideVariant = (manifestPath, variantName) => {
  const config = getConfig();
  if (!config.mep.variantOverride) config.mep.variantOverride = {};
  if (!config.mep.variantOverride[manifestPath]) {
    config.mep.variantOverride[manifestPath] = variantName;
  }
};

export function setCountryEnabled(manifestConfig) {
  manifestConfig.countryEnabled = true;
  const { countryRestriction, manifestPath } = manifestConfig;
  if (!countryRestriction) return;
  const countryArray = countryRestriction.split(',').map((item) => normCountryCode(item.trim()));
  manifestConfig.countryEnabled = countryArray.includes(getConfig().mep.countryIP);
  if (!manifestConfig.countryEnabled) overrideVariant(manifestPath, 'Default');
}

export function normalizeConsentType(consentType, manifestConfig, source) {
  if (!consentType) manifestConfig.consentNotSpecified = true;
  const normalized = consentType?.toLowerCase();
  const promoAliases = [
    PROMO_OR_NO_OFFER_CHANGES,
    'core services',
    'core services/non-marketing',
    'non-marketing',
  ];
  const nonPznAliases = [NON_PERSONALIZED_OFFER_TEST, 'marketing decrease', 'marketing increase'];
  if (promoAliases.includes(normalized)) return PROMO_OR_NO_OFFER_CHANGES;
  if (nonPznAliases.includes(normalized)) return NON_PERSONALIZED_OFFER_TEST;
  if (normalized === PERSONALIZED_OFFER) return PERSONALIZED_OFFER;
  if (source?.includes('promo')) return PROMO_OR_NO_OFFER_CHANGES;
  return PERSONALIZED_OFFER;
}

function pickNonPznVariant(manifestPath, variantNames) {
  const storageKey = `mep-${manifestPath}`;
  let saved;
  try {
    saved = localStorage.getItem(storageKey);
  } catch { /* do nothing */ }
  if (saved) return saved;

  const options = [...variantNames, 'Default'];
  const choice = options[Math.floor(Math.random() * options.length)];
  try {
    localStorage.setItem(storageKey, choice);
  } catch { /* do nothing */ }
  return choice;
}

export function setConsentEnabled(manifestConfig) {
  const { consentType, variantNames, manifestPath } = manifestConfig;
  manifestConfig.consentEnabled = true;
  if (consentType === PROMO_OR_NO_OFFER_CHANGES) return;

  const { performance, advertising } = getConfig().mep.consentState;
  if (consentType === NON_PERSONALIZED_OFFER_TEST) {
    if (performance) return;
    manifestConfig.consentEnabled = false;
    // geo-ineligible users are already restricted to 'Default'; never allocate a real variant
    if (manifestConfig.countryEnabled === false) return;
    overrideVariant(manifestPath, pickNonPznVariant(manifestPath, variantNames));
    return;
  }

  if (performance && advertising) return;
  manifestConfig.consentEnabled = false;
  overrideVariant(manifestPath, 'Default');
}

function recordManifestError(name, manifestPath, error, source) {
  const config = getConfig();
  config.mep.manifestErrors ??= [];
  config.mep.manifestErrors.push({
    name: name || getFileName(manifestPath),
    manifestPath,
    error,
    source,
  });
}

async function getManifestConfig(info, variantOverride) {
  const {
    name,
    manifestData,
    manifestPath,
    manifestUrl,
    manifestPlaceholders,
    manifestInfo,
    variantLabel,
    disabled,
    event,
    source,
  } = info;
  if (disabled && !variantOverride?.[normalizePath(manifestPath)]) {
    return createDefaultExperiment(info);
  }
  let data = manifestData;
  if (!data) {
    data = await fetchData(manifestPath, DATA_TYPE.JSON, { redirect: 'error' });
    if (!data) {
      recordManifestError(name, manifestPath, 'Manifest', source);
      return null;
    }
  }

  const persData = data.experiences?.data || data.data || (Array.isArray(data) ? data : null);
  if (!persData) {
    recordManifestError(name, manifestPath, 'Experiences tab', source);
    return null;
  }
  const infoTab = manifestInfo || data.info?.data;

  const infoObj = infoTab?.reduce((acc, item) => {
    acc[item.key] = item.value;
    return acc;
  }, {});
  const manifestOverrideName = infoObj?.['manifest-override-name']?.toLowerCase();
  const targetId = name || manifestOverrideName;
  const manifestConfig = parseManifestVariants(persData, manifestPath, targetId);

  if (!manifestConfig) {
    log('Error loading personalization manifestConfig: ', name || manifestPath);
    recordManifestError(name, manifestPath, 'Experience columns', source);
    return null;
  }
  const infoKeyMap = {
    'manifest-type': ['Personalization', 'Promo', 'Test'],
    'manifest-execution-order': ['First', 'Normal', 'Last'],
  };
  const fileName = getFileName(manifestPath).replace('.json', '');
  if (infoTab) {
    manifestConfig.manifestType = infoObj?.['manifest-type']?.toLowerCase();
    if (manifestConfig.manifestType === TRACKED_MANIFEST_TYPE) {
      manifestConfig.manifestOverrideName = manifestOverrideName;
      const analytics = manifestOverrideName || fileName;
      manifestConfig.analyticsTitle = analytics.trim().slice(0, 15);
    }
    const executionOrder = {
      'manifest-type': 1,
      'manifest-execution-order': 1,
    };
    Object.keys(infoObj).forEach((key) => {
      if (!infoKeyMap[key]) return;
      const index = infoKeyMap[key].indexOf(infoObj[key]);
      executionOrder[key] = index > -1 ? index : 1;
    });
    manifestConfig.executionOrder = `${executionOrder['manifest-execution-order']}-${executionOrder['manifest-type']}`;
    manifestConfig.consentType = normalizeConsentType(infoObj['manifest-consent-type']
      || infoObj['manifest-marketing-action'], manifestConfig, source);
    manifestConfig.countryRestriction = infoObj['manifest-country-restriction']?.toLowerCase()
      || infoObj['manifest-geo-restriction']?.toLowerCase();
  } else {
    // eslint-disable-next-line prefer-destructuring
    manifestConfig.manifestType = infoKeyMap['manifest-type'][1];
    manifestConfig.executionOrder = '1-1';
    manifestConfig.consentNotSpecified = true;
    manifestConfig.consentType = PERSONALIZED_OFFER;
  }

  manifestConfig.manifestPath = normalizePath(manifestPath);
  setCountryEnabled(manifestConfig);
  setConsentEnabled(manifestConfig, source);
  if (manifestConfig.consentType !== PROMO_OR_NO_OFFER_CHANGES
    && manifestConfig.consentEnabled && manifestConfig.countryEnabled) {
    sendAnalytics(`${fileName} was served`);
  }

  manifestConfig.selectedVariantName = await getPersonalizationVariant(
    manifestConfig.manifestPath,
    manifestConfig.variantNames,
    variantLabel,
    manifestConfig,
    source,
  );

  manifestConfig.placeholderData = manifestPlaceholders || data?.placeholders?.data;
  manifestConfig.name = name;
  manifestConfig.manifest = manifestPath;
  manifestConfig.manifestUrl = manifestUrl;
  manifestConfig.disabled = disabled;
  manifestConfig.event = event;
  if (source?.length) manifestConfig.source = source;
  return manifestConfig;
}

const normalizeFragPaths = ({ selector, val, action, manifestId, targetManifestId }) => {
  const normalizedVal = normalizePath(val);
  if (val && !isTrustedUrl(normalizedVal)) {
    return null;
  }
  return {
    selector: normalizePath(selector),
    val: normalizedVal,
    action,
    manifestId,
    targetManifestId,
  };
};
export async function categorizeActions(experiment, config) {
  if (!experiment) return null;
  const { manifestPath, selectedVariant } = experiment;
  if (!selectedVariant || selectedVariant === 'default') return { experiment };

  // only one replacepage can be defined
  const { replacepage } = selectedVariant;
  // eslint-disable-next-line prefer-destructuring
  if (selectedVariant.replacepage?.length) config.mep.replacepage = replacepage[0];

  selectedVariant.insertscript?.forEach((script) => {
    if (isTrustedUrl(script.val)) {
      loadScript(script.val);
    }
  });
  selectedVariant.updatemetadata?.map((metadata) => setMetadata(metadata));

  if (selectedVariant.updateframework?.length) {
    [config.mep.updateframework] = selectedVariant.updateframework;
  }

  selectedVariant.fragments &&= selectedVariant.fragments.map(normalizeFragPaths).filter(Boolean);

  return {
    manifestPath,
    experiment,
    blocks: selectedVariant.useblockcode,
    fragments: selectedVariant.fragments,
    commands: selectedVariant.commands,
  };
}

function parseMepParam(mepParam) {
  if (!mepParam) return false;
  const mepObject = Object.create(null);
  const decodedParam = decodeURIComponent(mepParam);
  decodedParam.split('---').forEach((item) => {
    const pair = item.trim().split('--');
    if (pair.length > 1) {
      const [manifestPath, selectedVariant] = pair;
      mepObject[manifestPath] = selectedVariant;
    }
  });

  return mepObject;
}

function compareExecutionOrder(a, b) {
  if (a.executionOrder === b.executionOrder) return 0;
  return a.executionOrder > b.executionOrder ? 1 : -1;
}

export function cleanAndSortManifestList(manifests, config = getConfig()) {
  const manifestObj = {};
  let allManifests = manifests;
  let targetManifestWinsOverServerManifest = false;
  if (config.mep?.experiments) allManifests = [...manifests, ...config.mep.experiments];
  allManifests.forEach((manifest) => {
    try {
      if (!manifest?.manifest) return;
      if (!manifest.manifestPath) manifest.manifestPath = normalizePath(manifest.manifest);
      if (manifest.source && !manifest.source.includes('target')) manifest.manifest = normalizePath(manifest.manifest);
      if (manifest.manifestPath in manifestObj) {
        let fullManifest = manifestObj[manifest.manifestPath];
        let freshManifest = manifest;
        if (manifest.name) {
          fullManifest = manifest;
          freshManifest = manifestObj[manifest.manifestPath];
        }
        freshManifest.source = freshManifest.source.concat(fullManifest.source);
        freshManifest.name = fullManifest.name;
        freshManifest.selectedVariantName = fullManifest.selectedVariantName;
        targetManifestWinsOverServerManifest = config?.env?.name === 'prod' && fullManifest.selectedVariantName.startsWith('target-');

        if (targetManifestWinsOverServerManifest) {
          freshManifest.variants = fullManifest.variants;
          freshManifest.variantNames = fullManifest.variantNames;
          freshManifest.placeholderData = fullManifest.placeholderData;
        }

        freshManifest.selectedVariant = freshManifest.variants[freshManifest.selectedVariantName];
        manifestObj[manifest.manifestPath] = freshManifest;
      } else {
        manifestObj[manifest.manifestPath] = manifest;
      }

      const manifestConfig = manifestObj[manifest.manifestPath];
      const { selectedVariantName, variantNames, placeholderData } = manifestConfig;

      if (selectedVariantName && variantNames.includes(selectedVariantName)) {
        manifestConfig.selectedVariant = manifestConfig.variants[selectedVariantName];
      } else {
        /* c8 ignore next 2 */
        manifestConfig.selectedVariantName = 'default';
        manifestConfig.selectedVariant = 'default';
      }
      parsePlaceholders(placeholderData, getConfig(), manifestConfig.selectedVariantName);
    } catch (e) {
      log(`MEP Error parsing manifests: ${e.toString()}`);
      window.lana?.log(`MEP Error parsing manifests: ${e.toString()}`);
    }
  });
  Object.keys(manifestObj).forEach((key) => {
    delete manifestObj[key].variants;
  });
  return Object.values(manifestObj).sort(compareExecutionOrder);
}

export function handleFragmentCommand(command, a) {
  const { action, fragment, manifestId, targetManifestId } = command;
  if (!isTrustedUrl(fragment)) return false;
  const addInline = (a.href.includes(INLINE_HASH) && !fragment.includes(INLINE_HASH));
  if (action === COMMANDS_KEYS.replace) {
    a.href = fragment;
    if (addInline) a.href += `#${INLINE_HASH}`;
    addIds(a, manifestId, targetManifestId);
    return fragment;
  }
  if (action === COMMANDS_KEYS.remove) {
    a.parentElement.remove();
  }
  return false;
}

export function parseNestedPlaceholders({ placeholders }) {
  if (!placeholders) return;
  Object.entries(placeholders).forEach(([key, value]) => {
    placeholders[key] = replacePlaceholders(value, placeholders);
  });
}

const RUM_SLUG_MAX_LEN = 64;
const RUM_TARGET_MAX_LEN = 256;
const RUM_MAX_AUDIENCE_SEGMENTS = 15;
const RUM_SLUG_REGEX = /^[\w-]+$/;
const UUID_REGEX = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

export function toRumExperimentSlug(value, maxLen = RUM_SLUG_MAX_LEN) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes('@') || trimmed.startsWith('AT:') || UUID_REGEX.test(trimmed)) {
    return '';
  }
  const slug = trimmed
    .toLowerCase()
    .replace(/[^\w-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, maxLen)
    .replace(/[-_]+$/g, '');
  return RUM_SLUG_REGEX.test(slug) ? slug : '';
}

function prefixRumSlug(prefix, slug) {
  if (!slug) return '';
  if (slug === prefix || slug.startsWith(`${prefix}-`)) return slug;
  return toRumExperimentSlug(`${prefix}-${slug}`);
}

function normalizeVariantSlug(rawVariant, stripTargetPrefix = false) {
  if (typeof rawVariant !== 'string') return '';
  const trimmed = rawVariant.trim();
  const beforeColon = trimmed.includes(':') && !trimmed.startsWith(':')
    ? trimmed.split(':', 2)[0]
    : trimmed;
  // Strip query param values (e.g. "param-foo=bar" -> "param-foo") so URL values are never emitted
  const withoutParamValues = beforeColon.replace(/=[^,\s]*/g, '');
  const stripped = stripTargetPrefix
    ? withoutParamValues.replace(/^target-/i, '')
    : withoutParamValues;
  return toRumExperimentSlug(stripped || withoutParamValues);
}

function getManifestPathSlug(manifestPath) {
  if (typeof manifestPath !== 'string' || !manifestPath) return '';
  const cleaned = manifestPath.split(/[?#]/)[0].replace(/\.json$/i, '');
  const segments = cleaned.split('/').filter(Boolean);
  if (!segments.length) return '';
  const last = segments[segments.length - 1];
  const candidate = last.toLowerCase() === 'manifest' && segments.length > 1
    ? segments[segments.length - 2]
    : last;
  return toRumExperimentSlug(candidate);
}

function getExperimentBaseSlug(experiment) {
  const {
    manifestOverrideName,
    event,
    name,
    manifestPath,
  } = experiment;
  return toRumExperimentSlug(manifestOverrideName)
    || toRumExperimentSlug(event?.name)
    || toRumExperimentSlug(name)
    || getManifestPathSlug(manifestPath);
}

export function getRumExperimentData(experiment) {
  if (!experiment || experiment.disabled) return null;
  const {
    selectedVariantName,
    selectedVariant,
    manifestType,
    variantNames = [],
    source: expSources = [],
  } = experiment;
  const baseSlug = getExperimentBaseSlug(experiment);
  if (!baseSlug) return null;

  const sources = (Array.isArray(expSources) ? expSources : [expSources])
    .filter((s) => typeof s === 'string')
    .map((s) => s.toLowerCase());
  const isTarget = sources.includes('target')
    || (typeof selectedVariantName === 'string' && selectedVariantName.toLowerCase().startsWith(TARGET_EXP_PREFIX));
  const isAjo = !isTarget && sources.includes('ajo');
  const isPromo = !isTarget && !isAjo && (manifestType === 'promo' || sources.includes('promo'));
  const isPzn = !isTarget && !isAjo && !isPromo
    && (manifestType === TRACKED_MANIFEST_TYPE || sources.includes('pzn') || sources.includes('pzn-roc'));

  const isDefault = !selectedVariantName
    || selectedVariantName.toLowerCase() === 'default'
    || !selectedVariant
    || selectedVariant === 'default';

  if (isPzn) {
    const manifestSlug = prefixRumSlug('mep', baseSlug);
    const segmentSlugs = [...new Set(
      variantNames
        .map((vn) => normalizeVariantSlug(vn))
        .filter((s) => s && s !== 'default')
        .map((s) => prefixRumSlug('mep', s))
        .filter(Boolean),
    )];
    const segSlug = isDefault ? '' : prefixRumSlug('mep', normalizeVariantSlug(selectedVariantName));
    if (!isDefault && !segSlug) return null;
    if (isDefault && !segmentSlugs.length) return null;
    const rumSource = isDefault ? 'default' : segSlug;
    if (segSlug && !segmentSlugs.includes(segSlug)) segmentSlugs.push(segSlug);
    const fullTarget = [manifestSlug, ...segmentSlugs].join(':');
    const fallbackTarget = rumSource === 'default' ? manifestSlug : `${manifestSlug}:${rumSource}`;
    const rumTarget = segmentSlugs.length <= RUM_MAX_AUDIENCE_SEGMENTS
      && fullTarget.length <= RUM_TARGET_MAX_LEN
      ? fullTarget
      : fallbackTarget;
    return { checkpoint: 'audience', data: { source: rumSource, target: rumTarget } };
  }

  if (isDefault) return null;

  const target = normalizeVariantSlug(selectedVariantName, isTarget || isAjo);
  if (!target || target === 'default') return null;

  let prefix = 'mep';
  if (isTarget) prefix = 'tgt';
  else if (isAjo) prefix = 'ajo';
  else if (isPromo) prefix = 'promo';

  const source = prefixRumSlug(prefix, baseSlug);
  if (!source) return null;

  return { checkpoint: 'experiment', data: { source, target } };
}

export function emitRumExperiments(experiments, config, sampleRUMFn) {
  if (!experiments?.length || typeof sampleRUMFn !== 'function') return;
  const mep = config?.mep;
  if (mep && !mep.rumTrackedExperiments) mep.rumTrackedExperiments = new Set();
  const tracked = mep?.rumTrackedExperiments || new Set();
  experiments.forEach((exp) => {
    const rumPayload = getRumExperimentData(exp);
    if (!rumPayload) return;
    const { checkpoint, data } = rumPayload;
    const key = `${checkpoint}:${data.source}:${data.target}`;
    if (tracked.has(key)) return;
    tracked.add(key);
    sampleRUMFn(checkpoint, data);
  });
}

function trackRumExperiments(experiments, config) {
  if (!experiments?.length) return;
  if (window.hlx?.rum) {
    if (window.hlx.rum.isSelected) {
      emitRumExperiments(experiments, config, window.hlx.rum.sampleRUM);
    }
    return;
  }
  if (window.hlx?.rumInit) {
    window.hlx.rumInit.then((sampleRUM) => {
      if (window.hlx?.rum?.isSelected) {
        emitRumExperiments(experiments, config, sampleRUM);
      }
    });
  }
}

export async function applyPers({ manifests }) {
  if (!manifests?.length) return;
  let experiments = manifests;
  const config = getConfig();

  if (!config.mep.countryIP && !isBot()) {
    config.mep.countryIP = computeDetectedMarketCountry(
      window.location.search,
      getCookie('country'),
      config.mep.akamaiCode,
      getCookie('ims_country_code'),
      isMasImsLoginEnabled(),
    );
  }

  experiments = await Promise.all(
    experiments.map((exp) => getManifestConfig(exp, config.mep?.variantOverride)),
  );
  if (config.mep.lcpCheck) config.mep.lcpExperiments = experiments.map((exp) => exp && { ...exp });
  experiments = cleanAndSortManifestList(experiments, config);
  parseNestedPlaceholders(config);

  let results = [];

  // Safe to parallelize only because categorizeActions has no internal awaits —
  // adding one would break last-write-wins order for replacepage/updateframework.
  results = (await Promise.all(
    experiments.map((exp) => categorizeActions(exp, config)),
  )).filter(Boolean);

  config.mep.experiments = [...config.mep.experiments, ...experiments];
  trackRumExperiments(experiments, config);
  config.mep.blocks = consolidateObjects(results, 'blocks', config.mep.blocks);
  config.mep.fragments = consolidateObjects(results, 'fragments', config.mep.fragments);
  config.mep.commands = consolidateArray(results, 'commands', config.mep.commands);

  if (config.mep.updateframework) {
    updateFramework([config.mep.updateframework]);
  }

  const main = document.querySelector('main');
  if (config.mep.replacepage && !isPostLCP && main) {
    if (isTrustedUrl(config.mep.replacepage.val)) {
      await replaceInner(config.mep.replacepage.val, main);
      const { manifestId, targetManifestId } = config.mep.replacepage;
      addIds(main, manifestId, targetManifestId);
    }
  }

  config.mep.commands = await handleCommands(config.mep.commands);

  const pznList = results.filter((r) => (r.experiment?.manifestType === TRACKED_MANIFEST_TYPE));
  if (!pznList.length) return;

  const pznVariants = pznList.map((r) => {
    const val = r.experiment.selectedVariantName.replace(TARGET_EXP_PREFIX, '').trim().slice(0, 15);
    // Handle cases without colons or starting with colon (no nickname)
    if (!val.includes(':') || val.startsWith(':')) return val === 'default' ? 'nopzn' : val;
    // Validate nickname syntax: "nickname: audience"
    const arr = val.split(':', 2);
    if (arr[0]?.trim() === '' || arr[1]?.trim() === '') {
      log('MEP Error: When using (optional) column nicknames, please use the following syntax: "<nickname>: <original audience>"');
    }
    return arr[0].trim();
  });
  const pznManifests = pznList.map((r) => r.experiment.analyticsTitle);
  config.mep.martech = `|${pznVariants.join('--')}|${pznManifests.join('--')}`;
}

function parseManifestUrlAndAddSource(manifestString, source) {
  if (!manifestString) return [];
  return manifestString.toLowerCase()
    .split(/,|(\s+)|(\\n)/g)
    .map((path) => path?.trim())
    .filter((path) => {
      if (!path) return false;
      if (isTrustedUrl(path)) return true;
      return false;
    })
    .map((manifestPath) => ({ manifestPath, source: [source] }));
}

export const combineMepSources = async (
  persEnabled,
  rocPersEnabled,
  promoEnabled,
  mepParam,
  nonPznOffer,
) => {
  let persManifests = [];

  const sources = {
    pzn: persEnabled,
    'pzn-roc': rocPersEnabled,
    'non-pzn-offer': nonPznOffer,
  };
  Object.entries(sources).forEach(([source, value]) => {
    if (!value) return;
    persManifests = persManifests.concat(parseManifestUrlAndAddSource(value, source));
  });

  if (promoEnabled) {
    const { default: getPromoManifests } = await import('./promo-utils.js');
    persManifests = persManifests.concat(getPromoManifests(promoEnabled, PAGE_URL.searchParams));
  }

  if (mepParam && mepParam !== 'off') {
    const persManifestPaths = persManifests.map((manifest) => {
      const { manifestPath } = manifest;
      if (manifestPath?.startsWith('/')) return manifestPath;
      try {
        const url = new URL(manifestPath);
        return url.pathname;
      } catch (e) {
        return manifestPath;
      }
    });

    mepParam.split('---').forEach((manifestPair) => {
      const manifestPath = manifestPair.trim().toLowerCase().split('--')[0];
      if (!isSameOriginManifestPath(manifestPath)) {
        return;
      }
      if (!persManifestPaths.includes(manifestPath)) {
        persManifests.push({ manifestPath, source: ['mep param'] });
      }
    });
  }

  return persManifests;
};

async function updateManifestsAndPropositions(
  { config, targetAjoManifests, targetAjoPropositions },
) {
  targetAjoManifests.forEach((manifest) => {
    manifest.source = [config.mep.ajoEnabled ? 'ajo' : 'target'];
  });
  config.mep.targetAjoManifests = targetAjoManifests;
  if (config.mep.enablePersV2) {
    window.addEventListener('alloy_sendEvent', () => {
      if (targetAjoPropositions?.length && window._satellite) {
        window._satellite.track('propositionDisplay', targetAjoPropositions);
      }
    }, { once: true });
  } else if (targetAjoPropositions?.length && window._satellite) {
    window._satellite.track('propositionDisplay', targetAjoPropositions);
  }
  if (config.mep.targetEnabled === 'postlcp') {
    const event = new CustomEvent(MARTECH_RETURNED_EVENT, { detail: 'Martech returned' });
    window.dispatchEvent(event);
  }
  return targetAjoManifests;
}

function roundToQuarter(num) {
  return Math.ceil(num / 250) / 4;
}

function calculateResponseTime(responseStart) {
  const responseTime = Date.now() - responseStart;
  return roundToQuarter(responseTime);
}

function sendTargetResponseAnalytics(failure, responseStart, timeoutLocal, message) {
  // temporary solution until we can decide on a better timeout value
  const responseTime = calculateResponseTime(responseStart);
  const timeoutTime = roundToQuarter(timeoutLocal);
  let val = `target response time ${responseTime}:timed out ${failure}:timeout ${timeoutTime}`;
  if (message) val += `:${message}`;
  sendAnalytics(val);
}

const handleAlloyResponse = (response) => ((response.propositions || response.decisions))
  ?.map((i) => {
    const { id } = i;
    return i.items.map((item) => ({ ...item, id }));
  })
  ?.flat()
  ?.map((item) => {
    const content = item?.data?.content;
    if (!content || !(content.manifestLocation || content.manifestContent)) return null;
    if (content.manifestLocation && !isTrustedUrl(content.manifestLocation)) {
      return null;
    }
    return {
      manifestPath: content.manifestLocation || content.manifestPath,
      manifestUrl: content.manifestLocation,
      manifestData: content.manifestContent?.experiences?.data || content.manifestContent?.data,
      manifestPlaceholders: content.manifestContent?.placeholders?.data,
      manifestInfo: content.manifestContent?.info.data,
      name: item.meta?.['activity.name'] || item.id,
      variantLabel: (item.meta?.['experience.name'] && `target-${item.meta['experience.name']}`)
        || content.experienceName,
      meta: item.meta,
    };
  })
  ?.filter(Boolean) ?? [];

async function handleMartechTargetInteraction(
  { config, targetInteractionPromise, calculatedTimeout },
) {
  const targetAjo = config.mep.ajoEnabled ? 'ajo' : 'target';
  let targetAjoManifests = [];
  let targetAjoPropositions = [];
  if (config?.mep?.enablePersV2 && targetInteractionPromise) {
    const { targetInteractionData, respTime, respStartTime } = await targetInteractionPromise;
    sendTargetResponseAnalytics(!!targetInteractionData.timedOut, respStartTime, calculatedTimeout);
    if (targetInteractionData.result) {
      const roundedResponseTime = roundToQuarter(respTime?.duration ?? respTime);
      performance.clearMarks();
      performance.clearMeasures();
      try {
        window.lana.log(`${targetAjo} response time: ${roundedResponseTime} | pzn=v2`, {
          tags: 'martech',
          errorType: 'e',
          sampleRate: 0.5,
        });
      } catch (e) {
        // eslint-disable-next-line no-console
        console.error(`Error logging ${targetAjo} response time:`, e);
      }
      targetAjoManifests = handleAlloyResponse(targetInteractionData.result);
      targetAjoPropositions = targetInteractionData.result?.propositions || [];
    }
  }

  return updateManifestsAndPropositions(
    { config, targetAjoManifests, targetAjoPropositions },
  );
}

async function callMartech(config) {
  const { getTargetAjoPersonalization } = await import('../../martech/martech.js');
  const {
    targetAjoManifests,
    targetAjoPropositions,
  } = await getTargetAjoPersonalization(
    { handleAlloyResponse, config, sendTargetResponseAnalytics },
  );
  return updateManifestsAndPropositions(
    { config, targetAjoManifests, targetAjoPropositions },
  );
}

const awaitMartech = () => new Promise((resolve) => {
  const listener = (event) => resolve(event.detail);
  window.addEventListener(MARTECH_RETURNED_EVENT, listener, { once: true });
});

export async function init(enablements = {}) {
  let manifests = [];
  const {
    mepParam, mepHighlight, mepButton, pzn, pznroc, promo, enablePersV2,
    target, ajo, targetInteractionPromise, calculatedTimeout,
    postLCP, promises, nonPznOffer, akamaiCode,
  } = enablements;
  const config = getConfig();

  if (postLCP) {
    isPostLCP = true;
  } else {
    for (const [key, promise] of Object.entries(promises)) promises[key] = await promise;
    const preview = mepButton !== 'off'
      && (config.env?.name !== 'prod' || mepParam || mepParam === '' || mepButton);
    config.mep = {
      updateFragDataProps,
      preview,
      lcpCheck: preview && new URLSearchParams(window.location.search.toLowerCase()).has('meplcp'),
      variantOverride: parseMepParam(mepParam),
      highlight: (mepHighlight !== undefined && mepHighlight !== 'false'),
      targetEnabled: target,
      ajoEnabled: ajo,
      experiments: [],
      prefix: config.locale?.prefix.split('/')[1]?.toLowerCase() || US_GEO,
      enablePersV2,
      targetInteractionPromise,
      promises,
      akamaiCode: akamaiCode?.toLowerCase(),
      consentState: getMepConsentConfig(),
    };
    const lcpEl = config.mep.lcpCheck && document.querySelector('body > main > div');
    if (lcpEl) config.mep.lcpSection = { clone: lcpEl.cloneNode(true) };

    manifests = manifests.concat(await combineMepSources(
      pzn,
      pznroc,
      promo,
      mepParam,
      nonPznOffer,
    ));
    manifests?.forEach((manifest) => {
      if (manifest.disabled) return;
      const normalizedURL = normalizePath(manifest.manifestPath);
      loadLink(normalizedURL, { as: 'fetch', crossorigin: 'anonymous', rel: 'preload' });
    });
    if (pzn || pznroc) loadLink(normalizePath(getXLGListURL(config)), { as: 'fetch', crossorigin: 'anonymous', rel: 'preload' });
  }
  if (enablePersV2 && target === true) {
    manifests = manifests.concat(await handleMartechTargetInteraction(
      { config, targetInteractionPromise, calculatedTimeout },
    ));
  } else {
    if (target === true || ajo === true) manifests = manifests.concat(await callMartech(config));
    if (target === 'postlcp' || ajo === 'postlcp') callMartech(config);
  }
  if (postLCP) {
    if (!config.mep.targetAjoManifests) await awaitMartech();
    manifests = config.mep.targetAjoManifests;
  }
  try {
    if (manifests?.length) await applyPers({ manifests });
    if (config.mep?.preview) {
      // Flatten mep-next → caas/utils.js → {lingo-active, getUuid,
      // caasIdentity, collectionIdentity} discovery chain
      loadLink(`${config.base}/utils/lingo-active.js`, { rel: 'modulepreload', crossorigin: 'anonymous' });
      loadLink(`${config.base}/utils/getUuid.js`, { rel: 'modulepreload', crossorigin: 'anonymous' });
      loadLink(`${config.base}/utils/caasIdentity.js`, { rel: 'modulepreload', crossorigin: 'anonymous' });
      loadLink(`${config.base}/blocks/caas/collectionIdentity.js`, { rel: 'modulepreload', crossorigin: 'anonymous' });
      import('../mep/mep-next/mep-next.js').then(({ saveToMmm }) => saveToMmm()).catch((e) => {
        log(`MEP save error: ${e.toString()}`);
        window.lana?.log(`MEP save error: ${e.toString()}`);
      });
      if (config.mep.lcpCheck) {
        import('../mep/mep-next/mep-lcp-check.js')
          .then(({ default: checkLcpImages }) => checkLcpImages())
          .catch((e) => log(`MEP LCP check error: ${e.toString()}`));
      }
    }
  } catch (e) {
    log(`MEP Error: ${e.toString()}`);
    window.lana?.log(`MEP Error: ${e.toString()}`);
  }
}
