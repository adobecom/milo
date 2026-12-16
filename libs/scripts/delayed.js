/*
 * Copyright 2024 Adobe. All rights reserved.
 * This file is licensed to you under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License. You may obtain a copy
 * of the License at http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software distributed under
 * the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
 * OF ANY KIND, either express or implied. See the License for the specific language
 * governing permissions and limitations under the License.
 */

import { isAcomAssistantEnabled } from '../utils/utils.js';

export const loadJarvisChat = async (getConfig, getMetadata, loadScript, loadStyle) => {
  const config = getConfig();
  const jarvis = getMetadata('jarvis-chat')?.toLowerCase();
  if (!jarvis || !['mobile', 'desktop', 'on'].includes(jarvis)
    || !config.jarvis?.id || !config.jarvis?.version) return;

  const desktopViewport = window.matchMedia('(min-width: 900px)').matches;
  if (jarvis === 'mobile' && desktopViewport) return;
  if (jarvis === 'desktop' && !desktopViewport) return;

  const hasBrandConcierge = getMetadata('gnav-brand-concierge')?.toLowerCase() === 'on'
    || !!document.querySelector('.brand-concierge');
  if (isAcomAssistantEnabled() && hasBrandConcierge) {
    const { default: initChatLinks } = await import('../features/acom-assistant-gnav-link.js');
    await initChatLinks(config, loadScript, loadStyle, getMetadata);
    return;
  }

  const { initJarvisChat } = await import('../features/jarvis-chat.js');
  initJarvisChat(config, loadScript, loadStyle, getMetadata);
};

export const loadBlockNotifications = async (getConfig, loadStyle) => {
  const { env, miloLibs, codeRoot } = getConfig();

  if (env.name === 'local' || window.location.host.includes('.page')) {
    const base = miloLibs || codeRoot;
    loadStyle(`${base}/styles/block-notifications.css`);

    const { default: blockNotifications } = await import('../utils/block-notifications.js');
    blockNotifications(base);
  }
};

export const loadPrivacy = async (getConfig, loadScript) => {
  const { privacyId, env, holdPrivacyBanner, locale } = getConfig();
  const acom = '7a5eb705-95ed-4cc4-a11d-0cc5760e93db';
  const ids = {
    'hlx.page': 'f5b9e81a-54b5-40cb-afc3-84ca26e7dbaf-test',
    'hlx.live': '01958a9e-818e-7213-8d4a-8b3b7a4ec33e-test',
    'aem.page': '01954847-62a4-7afc-bdc7-f110c4e35b5d-test',
    'aem.live': '01954848-3f9e-7267-ac5d-d4076841aeb1-test',
    'aem.reviews': '019928fc-0bcd-7c53-9cde-ea06b4fc7294-test',
  };

  const otDomainId = ids?.[Object.keys(ids)
    .find((domainId) => window.location.host.includes(domainId))]
      ?? privacyId ?? acom;
  window.fedsConfig = {
    privacy: { otDomainId, locale: locale?.prefix ?? '' },
    documentLanguage: true,
  };
  if (holdPrivacyBanner === true) {
    window.fedsConfig.privacy.holdBanner = 'hold-banner';
  }
  // Load the privacy script
  let privacyEnv = '';
  if (env?.name !== 'prod') {
    const param = new URLSearchParams(window.location.search).get('privacyEnv') || '';
    if (['dev01', 'dev02', 'qa01', 'stage'].includes(param)) {
      privacyEnv = param;
    }
  }
  loadScript(`https://www.${privacyEnv && `${privacyEnv}.`}adobe.com/etc.clientlibs/globalnav/clientlibs/base/privacy-standalone.js`);

  // Privacy triggers can exist anywhere on the page and can be added at any time
  document.addEventListener('click', (event) => {
    if (event.target.closest('a[href*="#openPrivacy"]')) {
      event.preventDefault();
      window.adobePrivacy?.showPreferenceCenter({
        modalLaunchMethod: 'Footer link',
        triggerElement: event.target,
      });
    }
  });
};

export const loadGoogleLogin = async (getMetadata, loadIms, loadScript, getConfig) => {
  const googleLogin = getMetadata('google-login')?.toLowerCase();
  if (window.adobeIMS?.isSignedInUser() || !['mobile', 'desktop', 'on'].includes(googleLogin)) return;
  const desktopViewport = window.matchMedia('(min-width: 900px)').matches;
  if (googleLogin === 'mobile' && desktopViewport) return;
  if (googleLogin === 'desktop' && !desktopViewport) return;

  const { default: initGoogleLogin } = await import('../features/google-login.js');
  initGoogleLogin(loadIms, getMetadata, loadScript, getConfig);
};

export const loadAriaAutomation = async () => {
  const { default: addAriaLabels } = await import('../utils/automated-aria.js');
  addAriaLabels();
};

export const observeCustomElementBlocksForRUM = () => {
  if (!window.hlx?.rum?.isSelected) return;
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
};

export const addRUMCampaignTrackingParameters = ({ sampleRUM }) => {
  const usp = new URLSearchParams(window.location.search);
  [
    { key: 'sdid', utmKey: 'utm_campaign' },
    { key: 'mv', utmKey: 'utm_source' },
    { key: 'mv2', utmKey: 'utm_medium' },
  ].forEach(({ key, utmKey }) => {
    const val = usp.get(key);
    if (!val || (key === 'sdid' && val.length > 8)) return;
    sampleRUM('utm', { source: utmKey, target: val });
  });
};

const isLocalHost = (hostname) => hostname === 'localhost' || hostname === '127.0.0.1';

const hasDaPreviewParam = (params) => ['dapreview', 'quick-edit'].some((name) => params.get(name));

export const isDaPreview = ({ hostname, search }) => {
  const isDaHost = isLocalHost(hostname) || hostname.endsWith('.aem.page')
    || /\.(stage-)?preview\.da\.live$/.test(hostname);
  return isDaHost && hasDaPreviewParam(new URLSearchParams(search));
};

export const shouldAutoHighlight = ({ isLocal, isPreview, params }) => {
  const mode = params.get('autoHighlight');
  return !hasDaPreviewParam(params) && ((isPreview && mode !== 'off') || (isLocal && mode === 'on'));
};

export const isPreflightAutoDisabled = (getMetadata, getConfig) => (
  getMetadata('preflight')?.toLowerCase() === 'off'
  || String(getConfig().preflight || '').toLowerCase() === 'off'
);

export const loadPreflightResults = async (getConfig, getMetadata) => {
  if (isDaPreview(window.location)) {
    const { default: showDraftStatus } = await import('../features/preflight/draft-status.js');
    showDraftStatus();
    return;
  }
  if (isPreflightAutoDisabled(getMetadata, getConfig)) return;
  const { hostname, search } = window.location;
  const isLocal = isLocalHost(hostname);
  const isPreview = hostname.endsWith('.aem.page');
  if (!isLocal && !isPreview) return;
  const params = new URLSearchParams(search);

  const run = async () => {
    const tasks = [];
    if (shouldAutoHighlight({ isLocal, isPreview, params })) {
      tasks.push(
        import('../blocks/preflight/checks/diff/autoHighlight.js')
          .then(({ default: autoHighlightUnpublished }) => (
            autoHighlightUnpublished(params.get('autoHighlight') === 'on')
          )),
      );
    }
    if (isPreview) {
      tasks.push(
        import('../utils/preflight-notification.js')
          .then(({ default: showPreflightNotification }) => showPreflightNotification()),
      );
    }
    await Promise.allSettled(tasks);
  };

  const sk = document.querySelector('aem-sidekick, helix-sidekick');
  if (sk || isLocal) {
    await run();
  } else {
    document.addEventListener('sidekick-ready', run, { once: true });
  }
};

/**
 * Executes everything that happens a lot later, without impacting the user experience.
 */
const loadDelayed = ([
  getConfig,
  getMetadata,
  loadScript,
  loadStyle,
  loadIms,
], DELAY = 3000) => new Promise((resolve) => {
  setTimeout(() => {
    if (!window.adobePrivacy) loadPrivacy(getConfig, loadScript);
    loadAriaAutomation();
    loadJarvisChat(getConfig, getMetadata, loadScript, loadStyle);
    loadGoogleLogin(getMetadata, loadIms, loadScript, getConfig);
    loadBlockNotifications(getConfig, loadStyle);
    if (getMetadata('interlinks') === 'on') {
      const { locale } = getConfig();
      const path = `${locale.contentRoot}/keywords.json`;
      const language = locale.ietf?.split('-')[0];
      import('../features/interlinks.js').then((mod) => { mod.default(path, language); resolve(mod); });
    } else {
      resolve(null);
    }
    loadPreflightResults(getConfig, getMetadata);
    import('../utils/samplerum.js').then(({ sampleRUM }) => {
      sampleRUM();
      addRUMCampaignTrackingParameters({ sampleRUM });
      sampleRUM.enhance();
      observeCustomElementBlocksForRUM();
    });
  }, DELAY);
});

export default loadDelayed;
