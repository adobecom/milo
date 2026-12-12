/*
 * Copyright 2022 Adobe. All rights reserved.
 * This file is licensed to you under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License. You may obtain a copy
 * of the License at http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software distributed under
 * the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
 * OF ANY KIND, either express or implied. See the License for the specific language
 * governing permissions and limitations under the License.
 */

/*
 * Marketo Form
 */
import {
  parseEncodedConfig,
  loadScript,
  loadStyle,
  loadLink,
  localizeLinkAsync,
  createTag,
  getConfig,
  getMetadata,
  createIntersectionObserver,
  SLD,
  MILO_EVENTS,
} from '../../utils/utils.js';
import { replaceKey, replaceKeyArray } from '../../features/placeholders.js';
import { sanitizeHtmlBody } from '../../utils/sanitizeHtml.js';

const sanitizeFormHtml = (value) => (typeof value === 'string' ? sanitizeHtmlBody(value).innerHTML : value);

const ROOT_MARGIN = 50;
const FAILURE_TIMEOUT = 10000;
export const LANA_MESSAGE = {
  RENDER_FAILED: 'Marketo form did not render',
  HANDSHAKE_FAILED: 'Marketo form handshake failed',
  RENDER_RECOVERED: 'Marketo form rendered after timeout',
  SUBMIT_FAILED: 'Marketo form submit failed',
  MARKETO_FORMS_JS: 'Marketo form failed to load forms2.min.js',
  HIDDEN_REQUIRED_FIELD: 'Marketo form has a hidden field marked as required',
};
const FORM_ID = 'form id';
const BASE_URL = 'marketo host';
const MUNCHKIN_ID = 'marketo munckin';
const FORM_STATUS = 'form.status';
const FORM_XDFRAME = 'form.xdframe';
const SUCCESS_TYPE = 'form.success.type';
const SUCCESS_CONTENT = 'form.success.content';
const SUCCESS_URL = 'form.success.url';
const SUCCESS_URL_TEXT = 'form.success.url-text';
const SUCCESS_SECTION = 'form.success.section';
const SUCCESS_HIDE_SECTION = 'form.success.hide.section';
const FORM_MAP = {
  'success-type': SUCCESS_TYPE,
  'destination-type': SUCCESS_TYPE,
  'success-content': SUCCESS_CONTENT,
  'destination-url': SUCCESS_URL,
  'destination-text': SUCCESS_URL_TEXT,
  'success-section': SUCCESS_SECTION,
  'success-hide-section': SUCCESS_HIDE_SECTION,
  'co-partner-names': 'program.copartnernames',
  'sfdc-campaign-id': 'program.campaignids.sfdc',
  'poi-field': 'field_filters.products',
  'hardcoded-poi': 'program.poi',
  'cta-override': 'form.cta.override',
};
export const UNGATED_PARAM = 'form';
export const FORM_ID_PARAM = 'marketoform';
export const NAMED_FORM_IDS = { stage: '1723', prod: '2277' };
export const MARKETO_LIBS_PARAM = 'marketolibs';
export const MARKETO_LIBS_META = 'marketo-libs';
export const MARKETO_LIBS_CLASS = 'da-marketo';
const MARKETO_LIBS_BRANCH_RE = /^[a-zA-Z0-9_-]+$/;

export function getMarketoLibsBase(el, location = window.location, getMeta = getMetadata) {
  const { hostname, search } = location;
  const param = new URLSearchParams(search).get(MARKETO_LIBS_PARAM);
  const meta = getMeta(MARKETO_LIBS_META);

  if ((param ?? meta) === 'off') return null;

  let branch;
  if (meta) branch = 'main';
  if (el?.classList?.contains(MARKETO_LIBS_CLASS)) branch = 'main';
  if (param != null) branch = param || 'main';
  if (!branch) return null;
  if (!MARKETO_LIBS_BRANCH_RE.test(branch)) throw new Error(`Invalid ${MARKETO_LIBS_PARAM} branch name: ${branch}`);
  if (!['.aem.', '.hlx.', '.stage.', 'local', '.da.'].some((i) => hostname.includes(i))) return '/mkto';
  if (branch === 'local') return 'http://localhost:6586/mkto';
  return branch.includes('--')
    ? `https://${branch}.aem.live/mkto`
    : `https://${branch}--da-marketo--adobecom.aem.live/mkto`;
}

export async function loadDaMarketoBlock(el, marketoBase) {
  try {
    loadStyle(`${marketoBase}/blocks/da-marketo/da-marketo.css`);
    const { default: daInit } = await import(`${marketoBase}/blocks/da-marketo/da-marketo.js`);
    await daInit(el);
    return true;
  } catch (e) {
    window.lana?.log(`da-marketo block load failed: ${e.message}`, { tags: 'marketo', severity: 'w' });
    return false;
  }
}

const isHttpUrl = (value = '') => /^https?:\/\//i.test(value.trim()) && URL.canParse(value.trim());

const isVisible = (el) => !!el && (typeof el.checkVisibility === 'function'
  ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
  : !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length));

export const setDataLayer = (key = '', value = '') => {
  window.mcz_marketoForm_pref = window.mcz_marketoForm_pref || {};
  if (!value || !key.includes('.')) return;
  const keyParts = key.split('.');
  const lastKey = keyParts.pop();
  const formDataObject = keyParts.reduce((obj, part) => {
    obj[part] = obj[part] || {};
    return obj[part];
  }, window.mcz_marketoForm_pref);
  formDataObject[lastKey] = value;
};

export const setDataLayerObj = (formData) => {
  Object.entries(formData).forEach(([key, value]) => setDataLayer(key, value));
};

export const getDataLayer = (key = '') => key
  .split('.')
  .reduce((obj, part) => obj?.[part], window.mcz_marketoForm_pref);

export const formValidate = (formEl) => {
  formEl.classList.remove('hide-errors');
  formEl.classList.add('show-warnings');
  if (formEl.querySelectorAll('.mktoHidden:has(.mktoRequired)').length) {
    window.lana?.log(LANA_MESSAGE.HIDDEN_REQUIRED_FIELD, { tags: 'marketo', severity: 'w', sampleRate: 100 });
  }
};

const isInternalHost = (url) => {
  if (!isHttpUrl(url)) return false;
  const { hostname } = new URL(url.trim());
  const { prodDomains = [], stageDomainsMap = {} } = getConfig();
  return [window.location.hostname, 'localhost'].includes(hostname)
    || /\.aem\.(page|live)$/.test(hostname)
    || prodDomains.includes(hostname)
    || Object.keys(stageDomainsMap).some((domain) => new RegExp(domain).test(hostname));
};

export const decorateURL = async (destination, baseURL = window.location) => {
  if (!(destination.startsWith('http') || destination.startsWith('/'))) return null;

  try {
    let destinationUrl = new URL(destination, baseURL.origin);
    const { hostname, pathname, search, hash } = destinationUrl;

    const { htmlExclude } = getConfig();
    const exclude = htmlExclude?.some((excludeRe) => excludeRe.test(destinationUrl));

    /* c8 ignore next 3 */
    if (!hostname) {
      throw new Error('URL does not have a valid host');
    }

    if (destinationUrl.hostname.includes(`.${SLD}.`)) {
      destinationUrl = new URL(`${pathname}${search}${hash}`, baseURL.origin);
    }

    const hasFileExtension = /\.[^/.]+$/.test(pathname);
    if (baseURL.pathname.endsWith('.html') && !hasFileExtension && !pathname.endsWith('/') && !exclude) {
      destinationUrl.pathname = `${pathname}.html`;
    }

    const localized = await localizeLinkAsync(destinationUrl.href, null, true);
    destinationUrl.pathname = new URL(localized, baseURL.origin).pathname;

    return destinationUrl.href;
  } catch (e) {
    /* c8 ignore next 4 */
    window.lana?.log(`Error with Marketo destination URL: ${destination} ${e.message}`, { tags: 'marketo', severity: 'e' });
  }

  return null;
};

const showSuccessSection = (formData) => {
  const show = async (sections) => {
    sections.forEach((section) => section.classList.remove('hide-block'));
    await new Promise((resolve) => { setTimeout(resolve, 300); });
    const pageTop = document.querySelector('header')?.offsetHeight ?? 0;
    const targetPosition = sections[0]?.getBoundingClientRect().top ?? 0;
    const offsetPosition = targetPosition + window.scrollY - pageTop;
    window.scrollTo(0, offsetPosition);
  };

  const showClass = formData[SUCCESS_SECTION]?.toLowerCase().replaceAll(' ', '-');
  if (!showClass) {
    window.lana?.log('Error showing Marketo success section', { tags: 'marketo', severity: 'w' });
    return;
  }

  let successSections = document.querySelectorAll(`.section.${showClass}`);
  show(successSections);
  document.addEventListener(
    MILO_EVENTS.DEFERRED,
    () => {
      successSections = document.querySelectorAll(`.section.${showClass}`);
      show(successSections);
      /* c8 ignore next 3 */
      if (!document.querySelector(`.section.${showClass}`)) {
        window.lana?.log(`Error showing Marketo success section ${showClass}`, { tags: 'marketo', severity: 'w' });
      }
    },
    false,
  );
};

const hideSuccessSection = (formData) => {
  const hide = (sections) => {
    sections.forEach((section) => section.classList.add('hide-block'));
  };

  const hideClass = formData[SUCCESS_HIDE_SECTION]?.toLowerCase().replaceAll(' ', '-');
  if (!hideClass) {
    window.lana?.log('Error hiding Marketo success section', { tags: 'marketo', severity: 'w' });
    return;
  }

  let hideSections = document.querySelectorAll(`.section.${hideClass}`);
  hide(hideSections);
  document.addEventListener(
    MILO_EVENTS.DEFERRED,
    () => {
      hideSections = document.querySelectorAll(`.section.${hideClass}`);
      hide(hideSections);
      /* c8 ignore next 3 */
      if (!document.querySelector(`.section.${hideClass}`)) {
        window.lana?.log(`Error hiding Marketo success section ${hideClass}`, { tags: 'marketo', severity: 'w' });
      }
    },
    false,
  );
};

export const debugTags = () => {
  const len = document.cookie.length;
  const tags = ['marketo'];
  const signedIn = window.adobeIMS?.isSignedInUser();
  const frameStatus = getDataLayer(FORM_XDFRAME);
  if (getDataLayer('form.id')) tags.push(`form-${getDataLayer('form.id')}`);
  if (getDataLayer('program.id')) tags.push(`program-${getDataLayer('program.id')}`);
  if (getDataLayer(FORM_STATUS)) tags.push(`status-${getDataLayer(FORM_STATUS)}`);
  if (len >= 8192) tags.push('cookie-8k');
  else if (len >= 6144) tags.push('cookie-6k');
  else if (len >= 4096) tags.push('cookie-4k');
  tags.push(`ims-${signedIn ? 'signed-in' : 'signed-out'}`);
  tags.push(frameStatus === 'ready' ? 'sync-ok' : 'sync-error');
  if (getDataLayer('form.progressive')) tags.push('progressive');
  if (getDataLayer('profile.known_visitor') === true) tags.push('known-visitor');
  tags.push(`pref-lang-${getDataLayer('profile.prefLanguage') ?? ''}`);
  return tags;
};

const decorateOverlay = async (el, message, callback) => {
  if (el.querySelector('.marketo-overlay')) return;
  const [errorRefresh, tryAgain] = await replaceKeyArray(['marketo-load-error', 'marketo-try-again'], getConfig());
  const formEl = el.querySelector('form');
  if (formEl) formEl.inert = true;
  const searchParams = new URLSearchParams(window.location.search);
  const debugMsg = searchParams.get('preview') === '1' ? message : '';
  const errorMessage = createTag('p', { class: 'error', id: 'marketo-error-message' }, errorRefresh);
  const formError = createTag('div', { class: 'error-container' }, errorMessage);
  if (debugMsg) {
    const debugInfo = createTag('p', { class: 'debug-info' });
    debugInfo.textContent = debugMsg;
    formError.appendChild(debugInfo);
  }
  const retryButton = createTag('button', { class: 'retry-button' }, tryAgain);
  formError.appendChild(retryButton);
  const errorOverlay = createTag(
    'div',
    {
      class: 'marketo-overlay',
      role: 'alertdialog',
      'aria-modal': 'true',
      'aria-labelledby': 'marketo-error-message',
    },
    formError,
  );

  retryButton.addEventListener('click', () => {
    /* c8 ignore next 3 */
    if (formEl) formEl.inert = false;
    errorOverlay.remove();
    if (callback) callback();
  });

  el.appendChild(errorOverlay);
};

export const logFailure = (el, msg) => {
  if (el.dataset.mktoFailed) return;
  const tags = debugTags();
  el.dataset.mktoFailed = 'true';
  window.lana?.log(msg, { tags: tags.join(','), severity: 'e', sampleRate: 100 });
  decorateOverlay(el, `${msg}: ${tags.join(', ')}`, () => { window.location.reload(); });
};

export const formTimeout = (el, condition, message, timeout = FAILURE_TIMEOUT) => setTimeout(() => {
  if (condition()) {
    logFailure(el, message);
  }
}, timeout);

const toggleSuccessSection = (formData) => {
  showSuccessSection(formData);
  hideSuccessSection(formData);
};

const openPendingTab = (el, formData) => {
  if (formData?.[SUCCESS_TYPE] !== 'new-tab' || !isHttpUrl(formData[SUCCESS_URL])) return;
  const tab = window.open('', '_blank');
  if (!tab) return;
  tab.opener = null;
  tab.document.title = '...';
  el.pendingTab = tab;
};

export const formSubmit = (formEl, formData) => {
  const el = formEl.closest('.marketo');
  openPendingTab(el, formData);
  const testRecord = window.mkto_isTestRecord?.();
  if (testRecord && testRecord !== 'not_test') return;
  el.dataset.submitTimeoutId = formTimeout(el, () => {
    const failed = !el.classList.contains('success');
    if (failed) el.pendingTab?.close();
    return failed;
  }, LANA_MESSAGE.SUBMIT_FAILED);
};

const OPEN_LINK_KEY = 'marketo-open-link';
const OPEN_LINK_FALLBACK = 'Open link';

const renderSuccessLink = (formEl, formData) => {
  const customText = formData[SUCCESS_URL_TEXT]?.trim();
  const link = createTag('a', { class: 'con-button blue', href: formData[SUCCESS_URL], target: '_blank', rel: 'noopener noreferrer' });
  link.textContent = customText || OPEN_LINK_FALLBACK;
  formEl.after(createTag('div', { class: 'marketo-success-link' }, link));
  if (customText) return;
  replaceKey(OPEN_LINK_KEY, getConfig()).then((label) => {
    if (label && label !== OPEN_LINK_KEY.replaceAll('-', ' ')) link.textContent = label;
  });
};

export const formSuccess = (formEl, formData) => {
  const el = formEl.closest('.marketo');
  const parentModal = formEl?.closest('.dialog-modal');
  const mktoSubmit = new Event('mktoSubmit');

  clearTimeout(el.dataset.submitTimeoutId);
  clearTimeout(el.dataset.renderTimeoutId);
  el.classList.add('success');
  window.dispatchEvent(mktoSubmit);
  window.mktoSubmitted = true;

  if (formData?.[SUCCESS_TYPE] === 'ims') {
    const redirect = getMetadata('marketo-ims-redirect');

    if (!redirect?.startsWith('https://')) {
      window?.lana.log('Marketo IMS failure, full url needed for redirect', { tags: 'marketo', severity: 'i' });
      return false;
    }

    const emailInput = formEl.querySelector('input[name="Email"]');
    const email = emailInput?.value;
    const param = getMetadata('marketo-ims');

    if (param && email) {
      window.location.href = `${redirect}?${param}=${encodeURIComponent(email)}`;
    } else {
      window?.lana.log('Marketo IMS failure, missing data', { tags: 'marketo', severity: 'e' });
    }
    return false;
  }

  if (formData?.[SUCCESS_TYPE] === 'new-tab' && isHttpUrl(formData[SUCCESS_URL])) {
    const url = formData[SUCCESS_URL];
    renderSuccessLink(formEl, formData);
    if (el.pendingTab && !el.pendingTab.closed) {
      el.pendingTab.location.href = url;
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    el.pendingTab = null;
  }

  /* c8 ignore next 5 */
  if (parentModal) {
    const closeButton = parentModal.querySelector('.dialog-close');
    closeButton.click();
    return false;
  }

  if (formData?.[SUCCESS_TYPE] !== 'section') return true;
  toggleSuccessSection(formData);
  setDataLayer(SUCCESS_TYPE, 'message');
  return false;
};

export const addDatePlaceholders = (formEl) => {
  formEl.querySelectorAll('input[type="date"]').forEach((dateField) => {
    const fieldWrap = dateField.closest('.mktoFieldWrap') ?? dateField.parentElement;
    if (fieldWrap.querySelector(':scope > .mktoDatePlaceholder')) return;
    fieldWrap.classList.add('mktoDateFieldWrap');

    const placeholder = document.createElement('span');
    const locale = dateField.lang || formEl.lang || document.documentElement.lang || undefined;
    const dateParts = new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).formatToParts(new Date(2006, 10, 22));
    placeholder.className = 'mktoDatePlaceholder';
    placeholder.setAttribute('aria-hidden', 'true');
    placeholder.textContent = dateParts.map(({ type, value }) => ({
      day: 'DD',
      month: 'MM',
      year: 'YYYY',
    }[type] || value)).join('');
    fieldWrap.append(placeholder);

    const updatePlaceholder = () => {
      fieldWrap.classList.toggle('mktoDateFieldEmpty', !dateField.value);
    };

    ['input', 'change'].forEach((eventName) => dateField.addEventListener(eventName, updatePlaceholder));
    updatePlaceholder();
  });
};

const THANK_YOU_TYPES = ['new-tab', 'msg', 'message'];

const previewThankYou = (el, formEl, formData, attempts = 50) => {
  if (typeof window.MktoForms_tyMsg !== 'function') {
    if (attempts) setTimeout(() => previewThankYou(el, formEl, formData, attempts - 1), 100);
    return;
  }
  clearTimeout(el.dataset.renderTimeoutId);
  el.classList.add('success');
  window.MktoForms_tyMsg(formData[SUCCESS_CONTENT]);
  if (formData[SUCCESS_TYPE] === 'new-tab' && isHttpUrl(formData[SUCCESS_URL])) {
    renderSuccessLink(formEl, formData);
  }
};

const readyForm = (form, formData) => {
  const formEl = form.getFormElem().get(0);
  const el = formEl.closest('.marketo');
  const isDesktop = matchMedia('(min-width: 900px)');
  el.classList.remove('loading');
  addDatePlaceholders(formEl);

  const thankYou = new URLSearchParams(window.location.search).get(UNGATED_PARAM) === 'thank-you';
  if (thankYou && THANK_YOU_TYPES.includes(formData[SUCCESS_TYPE])) {
    previewThankYou(el, formEl, formData);
    return;
  }

  // MCZ can convert a text field to date after Forms2 is ready.
  if (!formEl.querySelector('input[type="date"]')) {
    const observer = new MutationObserver(() => {
      if (!formEl.querySelector('input[type="date"]')) return;
      addDatePlaceholders(formEl);
      observer.disconnect();
    });
    observer.observe(formEl, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['type'],
    });
  }

  const handleIframeReady = (event) => {
    if (event.origin !== 'https://engage.adobe.com') return;
    const message = JSON.parse(event.data);
    if (!message.mktoReady) return;
    const hadFailed = el.dataset.mktoFailed === 'true';
    setDataLayer(FORM_XDFRAME, 'ready');
    const formVisible = isVisible(formEl);
    if (hadFailed && formVisible) {
      window.lana?.log(LANA_MESSAGE.RENDER_RECOVERED, { tags: 'marketo,render-recovered', severity: 'i', sampleRate: 100 });
      delete el.dataset.mktoFailed;
      el.querySelector('.marketo-overlay')?.remove();
      formEl.inert = false;
    }
    window.removeEventListener('message', handleIframeReady);
  };
  window.addEventListener('message', handleIframeReady);
  formTimeout(el, () => getDataLayer(FORM_XDFRAME) !== 'ready', LANA_MESSAGE.HANDSHAKE_FAILED);

  function handleDateMax() {
    const dateField = formEl.querySelector('input[type="date"]');
    const maxIsNotSet = !dateField.getAttribute('max');
    if (maxIsNotSet) dateField.setAttribute('max', '9999-12-31');
    formEl.removeEventListener('focus', handleDateMax, true);
  }

  formEl.addEventListener('focus', handleDateMax, true);

  formEl.addEventListener('focus', ({ target }) => {
    /* c8 ignore next 9 */
    const hasError = formEl.classList.contains('show-warnings');
    const firstInvalidField = formEl.querySelector('.mktoRequired[aria-invalid=true]');
    if (!['text', 'email', 'tel', 'textarea'].includes(target.type)
      || (isDesktop.matches && !(hasError && target === firstInvalidField))) return;

    const pageTop = document.querySelector('header')?.offsetHeight ?? 0;
    const targetPosition = target?.getBoundingClientRect().top ?? 0;
    const offsetPosition = targetPosition + window.pageYOffset - pageTop - window.innerHeight / 2;
    window.scrollTo(0, offsetPosition);
  }, true);
  form.onValidate(() => formValidate(formEl));
  form.onSubmit(() => formSubmit(formEl, formData));
  form.onSuccess(() => formSuccess(formEl, formData));
};

export const loadMarketo = (el, formData) => {
  setDataLayer(FORM_STATUS, 'loading');
  const baseURL = formData[BASE_URL];
  const munchkinID = formData[MUNCHKIN_ID];
  const formID = formData[FORM_ID];
  const { base } = getConfig();

  return loadScript(`${base}/deps/forms2.min.js`)
    .then(() => {
      const { MktoForms2 } = window;
      if (!MktoForms2) throw new Error('Marketo forms not loaded');

      el.dataset.renderTimeoutId = formTimeout(el, () => !isVisible(el.querySelector('form')), LANA_MESSAGE.RENDER_FAILED);
      MktoForms2.loadForm(`//${baseURL}`, munchkinID, formID, () => { setDataLayer(FORM_STATUS, 'loaded'); });
      MktoForms2.whenReady((form) => { readyForm(form, formData); });

      /* c8 ignore next 3 */
      if (el.classList.contains('multi-step')) {
        import('./marketo-multi.js').then(({ default: multiStep }) => multiStep(el));
      }
    })
    .catch(() => {
      /* c8 ignore next 2 */
      el.style.display = 'none';
      logFailure(el, LANA_MESSAGE.MARKETO_FORMS_JS);
    });
};

function decorateForm(el, formData) {
  const formID = formData[FORM_ID];
  const fragment = new DocumentFragment();
  const formWrapper = createTag('section', { class: 'marketo-form-wrapper' });

  if (formData.title) {
    const title = createTag('h3', { class: 'marketo-title' }, sanitizeFormHtml(formData.title));
    formWrapper.append(title);
  }

  if (formData.description) {
    const description = createTag('p', { class: 'marketo-description' }, sanitizeFormHtml(formData.description));
    formWrapper.append(description);
  }

  const marketoForm = createTag('form', { ID: `mktoForm_${formID}`, class: 'hide-errors', style: 'opacity:0;visibility:hidden;' });
  const span1 = createTag('span', { id: 'mktoForms2BaseStyle', style: 'display:none;' });
  const span2 = createTag('span', { id: 'mktoForms2ThemeStyle', style: 'display:none;' });
  formWrapper.append(span1, span2, marketoForm);

  fragment.append(formWrapper);
  el.replaceChildren(fragment);
  el.classList.add('loading');

  const stepPreferences = formData['form.fldStepPref'] || {};
  const count = Object.values(stepPreferences).findLastIndex((fields) => fields?.length) + 1 || 1;

  /* c8 ignore next 6 */
  if (count > 1) {
    el.classList.add(`multi-${count}`);
  }
  if (el.classList.contains('multi-2') || el.classList.contains('multi-3')) {
    el.classList.add('multi-step');
  }
}

export default async function init(el) {
  const marketoBase = getMarketoLibsBase(el);
  if (marketoBase && await loadDaMarketoBlock(el, marketoBase)) return;

  setDataLayer(FORM_STATUS, 'init');
  const children = Array.from(el.querySelectorAll(':scope > div'));
  const encodedConfigDiv = children.shift();
  const link = encodedConfigDiv.querySelector('a');

  if (!link?.href) {
    el.style.display = 'none';
    return;
  }

  const encodedConfig = link.href.split('#')[1];
  const formData = parseEncodedConfig(encodedConfig);

  let linkText;
  let explicitText = false;
  children.forEach((element) => {
    const key = element.children[0]?.textContent.trim().toLowerCase().replaceAll(' ', '-');
    const anchor = element.children[1]?.querySelector('a');
    const value = (key === 'destination-url' && anchor?.href)
      || (element.children[1]?.href ?? element.children[1]?.textContent);
    if (!key || !value) return;
    if (key in FORM_MAP) {
      formData[FORM_MAP[key]] = value;
    } else {
      formData[key] = value;
    }
    if (key === 'destination-text') explicitText = true;
    if (key === 'destination-url') {
      const anchorText = anchor?.textContent.trim();
      if (anchorText && !isHttpUrl(anchorText)) linkText = anchorText;
    }
  });
  if (linkText && !explicitText) formData[SUCCESS_URL_TEXT] = linkText;

  const isProd = getConfig().env?.name === 'prod';
  const searchParams = new URLSearchParams(window.location.search);
  const formIdParam = searchParams.get(FORM_ID_PARAM);
  const setFormId = formIdParam in NAMED_FORM_IDS ? NAMED_FORM_IDS[formIdParam] : formIdParam;

  if (/^\d{4}$/.test(setFormId)) {
    if (!isProd || Object.values(NAMED_FORM_IDS).includes(setFormId)) {
      formData[FORM_ID] = setFormId;
    }
  }

  const formID = formData[FORM_ID];
  const baseURL = formData[BASE_URL];
  const munchkinID = formData[MUNCHKIN_ID];

  /* c8 ignore next 4 */
  if (!formID || !baseURL || !munchkinID) {
    el.style.display = 'none';
    return;
  }

  const ungated = searchParams.get(UNGATED_PARAM) === 'off';

  if (formData[SUCCESS_TYPE] === 'section' && ungated) {
    el.classList.add('hide-block');
    toggleSuccessSection(formData);
    return;
  }

  const imsSuccessType = getMetadata('marketo-ims');

  if (imsSuccessType) {
    formData[SUCCESS_TYPE] = 'ims';
  }

  const authoredType = formData[SUCCESS_TYPE];
  const authoredContent = formData[SUCCESS_CONTENT];

  if (isHttpUrl(authoredContent) && !['ims', 'section', 'adobe_connect'].includes(authoredType)) {
    const legacy = !formData[SUCCESS_URL];
    if (legacy) formData[SUCCESS_URL] = authoredContent.trim();
    if (authoredType !== 'redirect') delete formData[SUCCESS_CONTENT];

    if (legacy && authoredType && !['redirect', 'new-tab'].includes(authoredType)) {
      formData[SUCCESS_TYPE] = isInternalHost(formData[SUCCESS_URL]) ? 'redirect' : 'new-tab';
    }
  }

  formData[SUCCESS_TYPE] = formData[SUCCESS_TYPE] || 'redirect';

  if (formData[SUCCESS_TYPE] === 'redirect') {
    const target = (formData[SUCCESS_URL] || formData[SUCCESS_CONTENT] || '').trim();
    if (isHttpUrl(target) && !isInternalHost(target)) {
      formData[SUCCESS_TYPE] = 'new-tab';
      formData[SUCCESS_URL] = target;
      if (formData[SUCCESS_CONTENT]?.trim() === target) delete formData[SUCCESS_CONTENT];
    }
  }

  const externalTab = formData[SUCCESS_TYPE] === 'new-tab' && !isInternalHost(formData[SUCCESS_URL]);
  if (['redirect', 'new-tab'].includes(formData[SUCCESS_TYPE]) && !externalTab) {
    const destinationUrl = await decorateURL(formData[SUCCESS_URL] || (formData[SUCCESS_TYPE] === 'redirect' && formData[SUCCESS_CONTENT]) || '');

    if (destinationUrl) {
      formData[SUCCESS_URL] = destinationUrl;
      if (formData[SUCCESS_TYPE] === 'redirect') formData[SUCCESS_CONTENT] = destinationUrl;
    }
  }

  formData[FORM_STATUS] = 'decorated';
  setDataLayerObj(formData);
  decorateForm(el, formData);

  loadLink(`https://${baseURL}`, { rel: 'dns-prefetch' });

  createIntersectionObserver({
    el,
    callback: (target) => {
      loadMarketo(target, formData);
    },
    options: { rootMargin: `${ROOT_MARGIN}px` },
  });

  /* c8 ignore next 3 */
  if (getConfig().env?.name !== 'prod') {
    import('./status.js').then(({ default: main }) => main(el, formData));
  }
}
