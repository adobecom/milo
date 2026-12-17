// code from https://github.com/adobe/helix-rum-js/blob/main/src/index.js
// eslint-disable-next-line import/prefer-default-export
export function sampleRUM(checkpoint, data) {
  // eslint-disable-next-line max-len
  const timeShift = () => (window.performance ? window.performance.now() : Date.now() - window.hlx.rum.firstReadTime);
  try {
    window.hlx = window.hlx || {};
    if (!window.hlx.rum || !window.hlx.rum.collector) {
      sampleRUM.enhance = () => {};
      const params = new URLSearchParams(window.location.search);
      const { currentScript } = document;
      const rate = params.get('rum') || params.get('optel')
        || window.SAMPLE_PAGEVIEWS_AT_RATE || (currentScript && currentScript.dataset.rate);
      const rateValue = {
        on: 1,
        off: 0,
        high: 10,
        20: 20,
        default: 20,
        medium: 100,
        low: 1000,
      }[rate];
      const weight = rateValue !== undefined ? rateValue : 20;
      const id = (window.hlx.rum && window.hlx.rum.id)
        || crypto.randomUUID().slice(-9);
      const isSelected = (window.hlx.rum && window.hlx.rum.isSelected)
        || (weight > 0 && Math.random() * weight < 1);
      // eslint-disable-next-line object-curly-newline, max-len
      window.hlx.rum = { weight, id, isSelected, firstReadTime: window.performance ? window.performance.timeOrigin : Date.now(), sampleRUM, queue: [], collector: (...args) => window.hlx.rum.queue.push(args) };
      if (isSelected) {
        const dataFromErrorObj = (error) => {
          const errData = { source: 'undefined error' };
          try {
            errData.target = error.toString();
            if (error.stack) {
              errData.source = error.stack.split('\n')
                .filter((line) => line.match(/https?:\/\//)).shift()
                .replace(/at ([^ ]+) \((.+)\)/, '$1@$2')
                .replace(/ at /, '@')
                .trim();
            }
          } catch (err) { /* error structure was not as expected */ }
          return errData;
        };

        // rejections coming from `el.onerror = reject` (e.g. loadScript/loadCSS) carry a
        // DOM Event as reason, which serializes to nothing useful. Report a locator for
        // the failing element instead - tag name plus resource URL, rather than the
        // outerHTML, which would put attribute values and inline script or style content
        // into the beacon. Only string parts are kept, since `href` on an SVG element is
        // an SVGAnimatedString rather than a URL. Falls back to the event type, and is
        // capped so that a long (e.g. data:) URL cannot bloat the payload.
        const dataFromEventObj = (event) => {
          const errData = { source: 'Unhandled Rejection', target: 'Unknown' };
          try {
            const el = event.target;
            const locator = el && el.tagName
              ? [el.tagName.toLowerCase(), el.src, el.href]
                .filter((part) => part && typeof part === 'string').join('@')
              : el && el.toString();
            errData.target = (locator || event.type).slice(0, 200);
          } catch (err) { /* event structure was not as expected */ }
          return errData;
        };

        window.addEventListener('error', ({ error }) => {
          const errData = dataFromErrorObj(error);
          sampleRUM('error', errData);
        });

        window.addEventListener('unhandledrejection', ({ reason }) => {
          let errData = {
            source: 'Unhandled Rejection',
            target: reason || 'Unknown',
          };
          if (reason instanceof Error) {
            errData = dataFromErrorObj(reason);
          } else if (reason instanceof Event) {
            errData = dataFromEventObj(reason);
          }
          sampleRUM('error', errData);
        });

        window.addEventListener('securitypolicyviolation', (e) => {
          if (e.blockedURI.includes('helix-rum-enhancer') && e.disposition === 'enforce') {
            const errData = {
              source: 'csp',
              target: e.blockedURI,
            };
            sampleRUM.sendPing('error', timeShift(), errData);
          }
        });

        // A configured base is a string or a URL object (from any realm, e.g. an iframe).
        // Anything else, in particular an element from DOM clobbering
        // (<a id="RUM_BASE" href="...">), is ignored.
        const configuredBase = window.RUM_BASE;
        const rumBase = typeof configuredBase === 'string'
          || Object.prototype.toString.call(configuredBase) === '[object URL]'
          ? configuredBase : '/';
        sampleRUM.baseURL = sampleRUM.baseURL || new URL(rumBase, new URL('https://rum.hlx.page'));
        sampleRUM.collectBaseURL = sampleRUM.collectBaseURL || sampleRUM.baseURL;
        sampleRUM.sendPing = (ck, time, pingData = {}) => {
          const uaExtra = navigator.webdriver && !navigator.userAgent.includes('+http')
            ? { ua: `${navigator.userAgent} +http://navigator.webdriver` }
            : {};
          // eslint-disable-next-line max-len, object-curly-newline
          const rumData = JSON.stringify({ weight, id, referer: window.location.origin + window.location.pathname, checkpoint: ck, t: time, ...pingData, ...uaExtra });
          const urlParams = window.RUM_PARAMS ? (new URLSearchParams(window.RUM_PARAMS).toString() || '') : '';
          const { href: url, origin } = new URL(`.rum/${weight}${urlParams ? `?${urlParams}` : ''}`, sampleRUM.collectBaseURL);
          const body = origin === window.location.origin ? new Blob([rumData], { type: 'application/json' }) : rumData;
          navigator.sendBeacon(url, body);
          // eslint-disable-next-line no-console
          console.debug(`ping:${ck}`, pingData);
        };
        sampleRUM.sendPing('top', timeShift());

        sampleRUM.enhance = () => {
          // only enhance once
          if (document.querySelector('script[src*="rum-enhancer"]')) {
            return;
          }
          const { enhancerVersion, enhancerHash } = sampleRUM.enhancerContext || {};
          const script = document.createElement('script');
          if (enhancerHash) {
            script.integrity = enhancerHash;
            script.setAttribute('crossorigin', 'anonymous');
          }
          script.src = new URL(`.rum/@adobe/helix-rum-enhancer@${enhancerVersion || '^2'}/src/index.js`, sampleRUM.baseURL).href;
          document.head.appendChild(script);
        };
        if (!window.hlx.RUM_MANUAL_ENHANCE) {
          sampleRUM.enhance();
        }
      }
    }
    if (window.hlx.rum && window.hlx.rum.isSelected && checkpoint && checkpoint !== 'loadresource') {
      window.hlx.rum.collector(checkpoint, data, timeShift());
    }
    document.dispatchEvent(new CustomEvent('rum', { detail: { checkpoint, data } }));
  } catch (error) {
    // something went awry
  }
}
