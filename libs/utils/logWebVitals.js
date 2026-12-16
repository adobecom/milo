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
  const hiddenEntry = entries.find((e) => e.name === 'hidden' && e.startTime >= activationStart);
  if (hiddenEntry) return hiddenEntry.startTime;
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

function observeLCP(lanaData, delay, mep, { activationStart, getFirstHiddenTime, onDone }) {
  const sectionOne = document.querySelector('main > div');
  let timerId;

  const handleEntries = (entries) => {
    const firstHiddenTime = getFirstHiddenTime();
    const validEntries = entries.filter((entry) => entry.startTime < firstHiddenTime);

    if (!validEntries.length) {
      if (entries.some((entry) => entry.startTime >= firstHiddenTime)) onDone();
      return;
    }

    const lastEntry = validEntries[validEntries.length - 1];
    lanaData.lcp = Math.floor(Math.max(lastEntry.startTime - activationStart, 0));
    const lcpEl = lastEntry.element;
    lanaData.lcpElType = lcpEl?.nodeName?.toLowerCase();
    if (lanaData.lcpElType) {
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

    if (timerId === undefined) {
      timerId = setTimeout(() => {
        onDone();
        sendToLana(lanaData);
      }, delay);
    }
  };

  const observer = new PerformanceObserver((list) => {
    handleEntries(list.getEntries());
  });

  observer.observe({ type: 'largest-contentful-paint', buffered: true });
  return {
    observer,
    flush: () => handleEntries(observer.takeRecords()),
    hasLcp: () => timerId !== undefined,
  };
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
  const rateParam = new URLSearchParams(window.location.search).get('pageperf-rate');
  const resolvedSampleRate = parseOption(
    rateParam,
    parseOption(sampleRate, DEFAULT_SAMPLE_RATE),
  );

  if (!isChrome() || Math.random() * 100 >= resolvedSampleRate) return;

  const getConsent = () => window.adobePrivacy?.activeCookieGroups().indexOf('C0002') !== -1;

  const start = () => {
    const activationStart = getActivationStart();
    let firstHiddenTime = getInitialFirstHiddenTime(activationStart);
    if (firstHiddenTime === 0) return;

    let clsObserver;
    let lcp;

    const disconnectObservers = () => {
      lcp?.observer.disconnect();
      clsObserver?.disconnect();
    };

    function onHidden(event) {
      if (event.type === 'visibilitychange' && document.visibilityState !== 'hidden') return;
      firstHiddenTime = Math.min(firstHiddenTime, event.timeStamp);
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', onHidden);
      lcp?.flush();
      if (!lcp?.hasLcp()) disconnectObservers();
    }

    const onDone = () => {
      disconnectObservers();
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', onHidden);
    };

    if (firstHiddenTime === Infinity) {
      document.addEventListener('visibilitychange', onHidden);
      window.addEventListener('pagehide', onHidden);
    }

    const handleConsent = () => {
      if (lcp || !getConsent()) return;
      window.removeEventListener('adobePrivacy:PrivacyConsent', handleConsent);
      window.removeEventListener('adobePrivacy:PrivacyCustom', handleConsent);
      const lanaData = {};
      logMepExperiments(lanaData, mep);
      clsObserver = observeCLS(lanaData);
      lcp = observeLCP(lanaData, resolvedDelay, mep, {
        activationStart,
        getFirstHiddenTime: () => firstHiddenTime,
        onDone,
      });
    };

    if (getConsent()) {
      handleConsent();
      return;
    }

    window.addEventListener('adobePrivacy:PrivacyConsent', handleConsent);
    window.addEventListener('adobePrivacy:PrivacyCustom', handleConsent);
  };

  if (document.prerendering) {
    document.addEventListener('prerenderingchange', start, { once: true });
  } else {
    start();
  }
}
