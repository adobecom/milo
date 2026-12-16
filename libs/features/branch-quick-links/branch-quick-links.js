import { getMetadata, loadStyle, getConfig, createTag } from '../../utils/utils.js';

function addLoader(a) {
  const { base } = getConfig();
  loadStyle(`${base}/features/branch-quick-links/branch-quick-links.css`);
  const label = createTag('div', { class: 'pbar-label' });
  label.textContent = getMetadata('quick-link-loader-text') || '';
  const tr = createTag('div', { class: 'pbar-value' });
  tr.style.display = 'block';
  const progressBar = createTag('div', { class: 'pbar' }, tr);
  Object.assign(progressBar.style, {
    width: '100%',
    height: '10px',
    borderRadius: '5px',
    backgroundColor: '#D5D5D5',
    marginTop: '10px',
    overflow: 'hidden',
  });
  const container = createTag('div', { class: 'pbar-container' }, [label, progressBar]);
  a.replaceWith(container);
  return container;
}

function getLocale(loc) {
  const ietf = loc?.ietf?.toLowerCase();
  const region = loc?.region?.toLowerCase();
  if (ietf && ietf.includes('-')) return ietf;
  if (ietf && region) return `${ietf}-${region}`;
  return ietf;
}

async function decorateQuickLink(a, hasConsent, isNewTab) {
  const { locale } = getConfig();
  let ecid = null;
  const urlObj = new URL(a.href, window.location.origin);
  if (hasConsent) {
    try {
      const data = await window.alloy_getIdentity;
      ecid = data?.identity?.ECID;
    } catch (e) {
      window.lana.log(`Error fetching ECID: ${e}`, { tags: 'branch-quick-links', severity: 'error' });
    }
  }
  if (ecid && hasConsent && !a.href.includes('ecid')) {
    urlObj.searchParams.set('ecid', ecid);
  }
  const loc = getLocale(locale);
  if (loc) urlObj.searchParams.append('~sub_site_name', loc);
  const blockName = a.closest('[data-block-status="loaded"]')?.classList[0];
  if (blockName) urlObj.searchParams.append('~placement', blockName);
  a.href = urlObj.href;
  if (isNewTab) window.open(a.href, '_blank', 'noopener');
  else window.location.href = a.href;
}

export default function processQuickLink(a) {
  a.classList.add('quick-link');
  const getConsentStatus = () => {
    const cookieGrp = window.adobePrivacy?.activeCookieGroups();
    return cookieGrp?.includes('C0002') && cookieGrp?.includes('C0004');
  };

  function waitForConsent() {
    return new Promise((resolve) => {
      if (window.adobePrivacy) {
        resolve(getConsentStatus());
        return;
      }
      if (window.miloPrivacyFailed) {
        resolve(false);
        return;
      }
      const listeners = new Map();
      let fallbackTimeout;
      const finish = (consent) => {
        clearTimeout(fallbackTimeout);
        listeners.forEach((listener, event) => window.removeEventListener(event, listener));
        resolve(consent);
      };
      listeners.set('adobePrivacy:PrivacyConsent', () => finish(true));
      listeners.set('adobePrivacy:PrivacyReject', () => finish(false));
      listeners.set('adobePrivacy:PrivacyCustom', () => finish(getConsentStatus()));
      listeners.set('milo:privacy:failed', () => finish(false));
      fallbackTimeout = setTimeout(() => finish(false), 30000);
      listeners.forEach((listener, event) => window.addEventListener(event, listener));
    });
  }

  a.addEventListener('click', async (e) => {
    e.preventDefault();
    let loader;
    if (getMetadata('quick-link-loader') === 'on') loader = addLoader(a);
    const hasConsent = await waitForConsent();
    if (loader) loader.replaceWith(a);
    const isNewTab = (e.metaKey || e.ctrlKey || a.getAttribute('target') === '_blank');
    decorateQuickLink(a, hasConsent, isNewTab);
  });
}
