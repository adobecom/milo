const LANA_CLIENT_ID = 'pageperf';
const DEFAULT_DELAY = 1000;
const DEFAULT_SAMPLE_RATE = 50;

function parseOption(value, fallback) {
  const parsed = parseInt(value, 10);
  return Number.isNaN(parsed) || parsed < 0 ? fallback : parsed;
}

function getActivationStart() {
  const navEntry = window.performance?.getEntriesByType?.('navigation')?.[0];
  return Math.max(navEntry?.activationStart || 0, 0);
}

function getInitialFirstHiddenTime(activationStart) {
  const entries = window.performance?.getEntriesByType?.('visibility-state') || [];
  for (const entry of entries) {
    if (entry.name === 'hidden' && entry.startTime >= activationStart) {
      return entry.startTime;
    }
  }
  return document.visibilityState === 'hidden' ? 0 : Infinity;
}

function sendToLana(lanaData) {
  const ua = window.navigator.userAgent;

  Object.assign(lanaData, {
    chromeVer: ua.match(/Chrome\/(\d+\.\d+\.\d+\.\d+)/)?.[1] || '',
    country: sessionStorage.getItem('akamai') || sessionStorage.getItem('feds_location') || '',
    // eslint-disable-next-line compat/compat
    downlink: window.navigator?.connection?.downlink || '',
    loggedIn: window.adobeIMS?.isSignedInUser() || false,
    os: (ua.match(/Windows/) && 'win')
      || (ua.match(/CriOS/) && 'iOS')
      || (ua.match(/Mac/) && 'mac')
      || (ua.match(/Android/) && 'android')
      || (ua.match(/Linux/) && 'linux')
      || '',
    tablet: (ua.match(/(ipad|iPad|tablet|(android(?!.*mobile))|(windows(?!.*phone).*touch))/) && 'yes')
      || 'no',
    windowHeight: window.innerHeight,
    windowWidth: window.innerWidth,
    url: `${window.location.host}${window.location.pathname}`,
  });

  lanaData.cls ||= 0;
  const lanaDataStr = Object.entries(lanaData)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join(',');

  window.lana.log(lanaDataStr, {
    clientId: LANA_CLIENT_ID,
    sampleRate: 100,
  });
}

function observeCLS(lanaData) {
  let cls = 0;
  const observer = new PerformanceObserver((entryList) => {
    /* c8 ignore start */
    for (const entry of entryList.getEntries()) {
      if (!entry.hadRecentInput) cls += entry.value;
    }
    lanaData.cls = cls.toPrecision(4);
    /* c8 ignore stop */
  });
  observer.observe({ type: 'layout-shift', buffered: true });
  return observer;
}

/* c8 ignore start */
function getElementInfo(el) {
  const elSrc = el.src || el.currentSrc || el.href || el.poster;
  if (elSrc) {
    try {
      const srcUrl = new URL(elSrc);
      return srcUrl.origin === window.location.origin ? srcUrl.pathname : srcUrl.href;
    } catch {
      // fall through
    }
  }
  const elHtml = el.outerHTML.replaceAll(',', '');
  if (elHtml.length <= 100) return elHtml;
  return `${el.outerHTML.substring(0, 100)}...`;
}

function isFragmentFromMep(fragPath, mep) {
  return mep?.experiments?.some(({ selectedVariant }) => {
    const { commands = [], fragments = [] } = selectedVariant || {};

    return commands.some((cmd) => {
      try {
        return new URL(cmd.target).pathname === fragPath;
      } catch {
        return false;
      }
    }) || fragments.some((cmd) => cmd?.val === fragPath);
  });
}
/* c8 ignore stop */

const boolStr = (val) => `${!!val}`;

function updateLcpElement(lanaData, lcpEl, sectionOne, mep) {
  const lcpElType = lcpEl?.nodeName?.toLowerCase();
  if (lcpElType) {
    lanaData.lcpElType = lcpElType;
    lanaData.lcpEl = getElementInfo(lcpEl);
    lanaData.lcpSectionOne = boolStr(sectionOne?.contains(lcpEl));
    const closestFrag = lcpEl.closest('.fragment');
    lanaData.isFrag = boolStr(closestFrag);
    lanaData.isMep = closestFrag
      ? boolStr(isFragmentFromMep(closestFrag.dataset.path, mep))
      : 'false';
  } else {
    lanaData.lcpElType = 'Element Was Replaced';
    delete lanaData.lcpEl;
    delete lanaData.lcpSectionOne;
    delete lanaData.isFrag;
    delete lanaData.isMep;
  }
}

function logMepExperiments(lanaData, mep) {
  mep?.experiments?.forEach((exp, idx) => {
    // only log manifests that affect the page
    if (exp.selectedVariantName === 'default') return;
    lanaData[`manifest${idx + 1}path`] = exp.manifestPath;
    lanaData[`manifest${idx + 1}selected`] = exp.selectedVariantName;
  });
}

export default function webVitals(mep, {
  delay = DEFAULT_DELAY,
  sampleRate = DEFAULT_SAMPLE_RATE,
} = {}) {
  const isChrome = () => {
    const nav = window.navigator;
    const desktopChrome = nav.userAgent.includes('Chrome') && nav.vendor.includes('Google');
    const iOSChrome = nav.userAgent.includes('CriOS') && nav.vendor.includes('Google');
    return desktopChrome || iOSChrome;
  };

  const resolvedDelay = parseOption(delay, DEFAULT_DELAY);
  const resolvedSampleRate = parseOption(sampleRate, DEFAULT_SAMPLE_RATE);

  if (!isChrome() || Math.random() * 100 >= resolvedSampleRate) return () => {};

  const getConsent = () => window.adobePrivacy?.activeCookieGroups().indexOf('C0002') !== -1;

  let firstHiddenTime = Infinity;
  let activationStart = 0;
  let lcpObserver;
  let clsObserver;
  let timeoutId;
  let started = false;
  let sent = false;
  let hasValidLcp = false;
  let lanaData;
  let sectionOne;
  const removers = [];

  const listen = (target, type, handler, options) => {
    target.addEventListener(type, handler, options);
    const remove = () => target.removeEventListener(type, handler, options);
    removers.push(remove);
    return remove;
  };

  const cleanup = () => {
    clearTimeout(timeoutId);
    timeoutId = undefined;
    lcpObserver?.disconnect();
    clsObserver?.disconnect();
    lcpObserver = undefined;
    clsObserver = undefined;
    while (removers.length) removers.pop()();
  };

  const flush = () => {
    if (sent || !hasValidLcp) return;
    sent = true;
    cleanup();
    sendToLana(lanaData);
  };

  const processLcpEntries = (entries) => {
    if (sent) return;
    let sawHiddenEntry = false;
    for (const entry of entries) {
      if (entry.startTime >= firstHiddenTime) {
        sawHiddenEntry = true;
      } else {
        lanaData.lcp = Math.floor(Math.max(entry.startTime - activationStart, 0));
        updateLcpElement(lanaData, entry.element, sectionOne, mep);
        hasValidLcp = true;
      }
    }

    if (sawHiddenEntry) {
      if (hasValidLcp) {
        flush();
      } else {
        cleanup();
      }
      return;
    }

    if (hasValidLcp && timeoutId === undefined) {
      timeoutId = setTimeout(flush, resolvedDelay);
    }
  };

  const start = () => {
    activationStart = getActivationStart();
    firstHiddenTime = getInitialFirstHiddenTime(activationStart);
    if (firstHiddenTime === 0) return;

    const removeVisibilityListeners = [];
    const onHidden = (event) => {
      if (event.type === 'visibilitychange' && document.visibilityState !== 'hidden') return;
      firstHiddenTime = Math.min(firstHiddenTime, event.timeStamp);
      while (removeVisibilityListeners.length) removeVisibilityListeners.pop()();

      if (lcpObserver) {
        const pending = lcpObserver.takeRecords?.() || [];
        if (pending.length) processLcpEntries(pending);
        if (hasValidLcp) {
          flush();
        } else {
          cleanup();
        }
      }
    };

    if (firstHiddenTime === Infinity) {
      removeVisibilityListeners.push(
        listen(document, 'visibilitychange', onHidden),
        listen(window, 'pagehide', onHidden),
      );
    }

    const removeConsentListeners = [];
    const handleConsent = () => {
      if (started || !getConsent()) return;
      started = true;
      while (removeConsentListeners.length) removeConsentListeners.pop()();
      lanaData = {};
      logMepExperiments(lanaData, mep);
      clsObserver = observeCLS(lanaData);
      sectionOne = document.querySelector('main > div');
      lcpObserver = new PerformanceObserver((list) => {
        processLcpEntries(list.getEntries());
      });
      lcpObserver.observe({ type: 'largest-contentful-paint', buffered: true });
    };

    if (getConsent()) {
      handleConsent();
      return;
    }

    removeConsentListeners.push(
      listen(window, 'adobePrivacy:PrivacyConsent', handleConsent, { once: true }),
      listen(window, 'adobePrivacy:PrivacyCustom', handleConsent, { once: true }),
    );
  };

  if (document.prerendering) {
    listen(document, 'prerenderingchange', start, { once: true });
  } else {
    start();
  }

  return cleanup;
}
