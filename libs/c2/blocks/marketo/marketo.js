import {
  createTag, getConfig, getMetadata, localizeLinkAsync, MILO_EVENTS, parseEncodedConfig, SLD,
} from '../../../utils/utils.js';
import { replaceKeyArray } from '../../../features/placeholders.js';
import { setDataLayerObj } from '../../../blocks/marketo/marketo.js';

const FORM_MAP = {
  'form-id': 'form id',
  'success-type': 'form.success.type',
  'destination-type': 'form.success.type',
  'success-content': 'form.success.content',
  'destination-url': 'form.success.content',
  'success-section': 'form.success.section',
  'success-hide-section': 'form.success.hide.section',
  'co-partner-names': 'program.copartnernames',
  'sfdc-campaign-id': 'program.campaignids.sfdc',
  'poi-field': 'field_filters.products',
  'hardcoded-poi': 'program.poi',
  'cta-override': 'form.cta.override',
};
const NAMED_FORM_IDS = { stage: '1723', prod: '2277' };
const ERROR_MESSAGES = {
  load: ['marketo-load-error', 'The form could not be loaded. Please try again.'],
  submit: ['marketo-submit-error', 'We could not submit the form. Please try again.'],
  validation: ['marketo-validation-error', 'Please complete or correct the required fields.'],
};

async function createFormHeader(el) {
  const header = createTag('div', { class: 'marketo-form-header' });
  const heading = el.querySelector('h1, h2, h3, h4, h5, h6');
  if (heading?.textContent.trim()) {
    heading.classList.add('heading-6');
    header.append(heading);
  }
  const key = 'marketo-all-fields-required';
  const [text] = await replaceKeyArray([key], getConfig()).catch(() => []);
  const notice = createTag('p', { class: 'marketo-required body-md' });
  notice.textContent = text && text !== key.replaceAll('-', ' ') ? text : 'All fields are required.';
  header.append(notice);
  return header;
}

function createInlineError(el) {
  const message = createTag('p', { class: 'marketo-form-error-message' });
  const retry = createTag('button', { class: 'marketo-form-error-retry', type: 'button', hidden: '' }, 'Try again');
  const alert = createTag('div', { class: 'marketo-form-error', role: 'alert', 'aria-atomic': 'true', hidden: '' }, [message, retry]);
  retry.addEventListener('click', () => window.location.reload());
  let currentType = '';
  const reconcile = () => {
    const form = el.querySelector('form');
    const actions = form?.querySelector('.mktoButtonRow');
    if (actions) {
      if (actions.previousElementSibling !== alert) actions.before(alert);
    } else if (alert.parentElement !== (form || el)) {
      (form || el).append(alert);
    }
  };
  const clear = () => {
    currentType = '';
    alert.hidden = true;
    message.textContent = '';
  };
  const show = (type) => {
    currentType = type;
    const [key, fallback] = ERROR_MESSAGES[type];
    message.textContent = fallback;
    retry.hidden = type !== 'load';
    alert.hidden = false;
    reconcile();
    replaceKeyArray([key, 'marketo-try-again'], getConfig()).then(([text, retryText]) => {
      if (currentType !== type) return;
      if (text && text !== key.replaceAll('-', ' ')) message.textContent = text;
      if (retryText && retryText !== 'marketo try again') retry.textContent = retryText;
    }).catch(() => []);
  };
  return { show, clear, reconcile, isValidation: () => currentType === 'validation' };
}

function toggleSuccessSections(config) {
  const update = () => {
    const showClass = config['form.success.section']?.toLowerCase().replaceAll(' ', '-');
    const hideClass = config['form.success.hide.section']?.toLowerCase().replaceAll(' ', '-');
    const shown = showClass
      ? document.querySelectorAll(`.section.${CSS.escape(showClass)}`) : [];
    shown.forEach((section) => section.classList.remove('hide-block'));
    if (hideClass) {
      document.querySelectorAll(`.section.${CSS.escape(hideClass)}`)
        .forEach((section) => section.classList.add('hide-block'));
    }
    if (shown[0]) {
      requestAnimationFrame(() => {
        const pageTop = document.querySelector('header')?.offsetHeight ?? 0;
        window.scrollTo(0, shown[0].getBoundingClientRect().top + window.scrollY - pageTop);
      });
    }
  };
  update();
  document.addEventListener(MILO_EVENTS.DEFERRED, update);
}

async function decorateDestination(destination) {
  if (typeof destination !== 'string' || !/^(https?:\/\/|\/)/i.test(destination)) return null;
  try {
    let url = new URL(destination, window.location.origin);
    if (url.hostname.includes(`.${SLD}.`)) {
      url = new URL(`${url.pathname}${url.search}${url.hash}`, window.location.origin);
    }
    const { htmlExclude } = getConfig();
    if (window.location.pathname.endsWith('.html') && !/\.[^/.]+$/.test(url.pathname)
      && !url.pathname.endsWith('/') && !htmlExclude?.some((exclude) => exclude.test(url.href))) {
      url.pathname += '.html';
    }
    const localized = await localizeLinkAsync(url.href, null, true);
    url.pathname = new URL(localized, window.location.origin).pathname;
    return url.href;
  } catch (error) {
    window.lana?.log(`Error with Marketo destination URL: ${destination} ${error.message}`, { tags: 'marketo', severity: 'e' });
    return null;
  }
}

function configureDateFields(formEl) {
  formEl.querySelectorAll('input[type="date"]').forEach((field) => {
    if (!field.hasAttribute('max')) field.max = '9999-12-31';
    const wrapper = field.closest('.mktoFieldWrap') ?? field.parentElement;
    if (wrapper.querySelector(':scope > .mktoDatePlaceholder')) return;
    wrapper.classList.add('mktoDateFieldWrap');
    const locale = field.lang || formEl.lang || document.documentElement.lang || undefined;
    const parts = new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(new Date(2006, 10, 22));
    const text = parts.map(({ type, value }) => ({ day: 'DD', month: 'MM', year: 'YYYY' }[type] || value)).join('');
    wrapper.append(createTag('span', { class: 'mktoDatePlaceholder', 'aria-hidden': 'true' }, text));
    const update = () => wrapper.classList.toggle('mktoDateFieldEmpty', !field.value);
    field.addEventListener('input', update);
    field.addEventListener('change', update);
    update();
  });
}

function readyForm(el, form, config) {
  const formEl = form.getFormElem()[0];
  const errors = createInlineError(el);
  let submittedHeight = 0;
  const onSubmit = () => {
    errors.clear();
    submittedHeight = el.getBoundingClientRect().height;
  };
  form.onValidate?.((valid) => {
    formEl.dataset.mktoValidation = valid === false ? 'invalid' : 'valid';
    if (valid === false) errors.show('validation');
    else if (valid && errors.isValidation()) errors.clear();
  });
  form.onSubmit?.(onSubmit);
  formEl.addEventListener('mkto:submit-error', (event) => {
    if (event.target === formEl) errors.show('submit');
  });
  formEl.addEventListener('mkto:submit', onSubmit);
  formEl.addEventListener('mkto:success', errors.clear);
  configureDateFields(formEl);
  const observer = new MutationObserver(() => {
    configureDateFields(formEl);
    errors.reconcile();
  });
  observer.observe(formEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['type'] });
  formEl.addEventListener('focus', ({ target }) => {
    const firstInvalid = formEl.querySelector('.mktoRequired[aria-invalid="true"]');
    if (!['text', 'email', 'tel', 'textarea'].includes(target.type)
      || (matchMedia('(min-width: 900px)').matches && target !== firstInvalid)) return;
    const pageTop = document.querySelector('header')?.offsetHeight ?? 0;
    const position = target.getBoundingClientRect().top + window.scrollY - pageTop;
    window.scrollTo(0, position - window.innerHeight / 2);
  }, true);
  form.onSuccess(() => {
    const height = submittedHeight || el.getBoundingClientRect().height;
    if (height > 0) el.style.setProperty('--marketo-success-height', `${height}px`);
    errors.clear();
    el.classList.add('success');
    window.dispatchEvent(new Event('mktoSubmit'));
    window.mktoSubmitted = true;
    observer.disconnect();
    if (config['form.success.type'] === 'ims') {
      const redirect = getMetadata('marketo-ims-redirect');
      const param = getMetadata('marketo-ims');
      const email = formEl.querySelector('input[name="Email"]')?.value;
      if (redirect?.startsWith('https://') && param && email) {
        window.location.href = `${redirect}?${param}=${encodeURIComponent(email)}`;
      } else {
        window.lana?.log('Marketo IMS failure, missing or invalid redirect data', { tags: 'marketo', severity: 'e' });
      }
      return false;
    }
    const modal = el.closest('.dialog-modal');
    if (modal) {
      modal.querySelector('.dialog-close')?.click();
      return false;
    }
    if (config['form.success.type'] === 'section') {
      el.classList.add('hide-block');
      toggleSuccessSections(config);
      return false;
    }
    if (config['form.success.type'] === 'redirect' && config['form.success.content']) {
      window.location.href = config['form.success.content'];
      return false;
    }
    return true;
  });
}

export function getMarketoLibsBase(location = window.location) {
  const { hostname, search } = location;
  const branch = new URLSearchParams(search).get('marketolibs') || 'main';
  if (!/^[a-zA-Z0-9_-]+$/.test(branch)) throw new Error('Invalid marketolibs branch name.');
  if (!['.aem.', '.hlx.', '.stage.', 'local', '.da.'].some((host) => hostname.includes(host))) return '/mkto';
  if (branch === 'local') return 'http://localhost:6586/mkto';
  return branch.includes('--')
    ? `https://${branch}.aem.live/mkto`
    : `https://${branch}--da-marketo--adobecom.aem.live/mkto`;
}

const RENDER_TIMEOUT = 10000;
const DONE_STATES = ['ready', 'success'];
const ERROR_STATES = ['error', 'load-error'];

function reserveFormRows(el, config) {
  const visible = (name, fallback = 'hidden') => ['visible', 'show', 'all', 'required']
    .includes(String(config[`field_visibility.${name}`] ?? fallback).toLowerCase());
  const count = (names) => names.filter((name) => visible(name)).length;
  const nameRows = visible('name', 'visible') ? 2 : 0;
  const filters = ['job_role', 'industry', 'functional_area', 'products'].filter((name) => {
    const value = config[`field_filters.${name}`];
    return value && String(value).toLowerCase() !== 'hidden';
  }).length;
  // Email and Country are always present; State appears only after Country is chosen.
  const fields = 2 + filters + count(['phone', 'company', 'company_size', 'website', 'postcode']);
  const fullWidth = count(['comments', 'demo']);
  const trailing = count(['date_of_incorporation', 'total_funding_raised']);
  const rows = fullWidth
    ? Math.ceil(fields / 2) + fullWidth + Math.ceil(trailing / 2)
    : Math.ceil((fields + trailing) / 2);
  // Keep the fallback on the block: legacy cleanup removes the form's inline styles.
  el.style.setProperty('--marketo-rows-1col', nameRows + fields + fullWidth + trailing);
  el.style.setProperty('--marketo-rows-2col', (nameRows ? 1 : 0) + rows);
}

// Prefer SDK signals; older loaders settle after field preferences and the legacy reveal.
function watchFormState(el, form, onError) {
  const signals = !!form.style.getPropertyValue('--mkto-rows-1col');
  let timedOut = false;
  let preferencesApplied = false;
  let preferencesTimer;
  const release = () => {
    form.setAttribute('aria-busy', 'false');
    form.inert = false;
  };
  const timer = setTimeout(() => {
    timedOut = true;
    release();
    onError(new Error(`Marketo form not ready after ${RENDER_TIMEOUT}ms`));
  }, RENDER_TIMEOUT);
  const check = () => {
    const state = form.dataset.mktoState;
    if (ERROR_STATES.includes(state)) {
      clearTimeout(timer);
      release();
      onError(new Error(`Marketo form state: ${state}`));
      return true;
    }
    const legacyReady = !signals && preferencesApplied && form.classList.contains('mktoVisible');
    if (!DONE_STATES.includes(state) && !legacyReady) return false;
    clearTimeout(timer);
    release();
    if (timedOut) {
      el.querySelector('.marketo-form-error')?.setAttribute('hidden', '');
      window.lana?.log('Marketo form rendered after timeout', { tags: 'marketo', severity: 'i' });
    }
    return true;
  };
  if (check()) return;
  const listeners = new AbortController();
  const observer = new MutationObserver(() => {
    if (!check()) return;
    observer.disconnect();
    listeners.abort();
    clearTimeout(preferencesTimer);
  });
  if (!signals) {
    form.addEventListener('change', ({ target }) => {
      if (target.name !== '__mktoFieldPreferences') return;
      clearTimeout(preferencesTimer);
      // Visibility rules run in the event; cleanup observers finish before the next task.
      preferencesTimer = setTimeout(() => {
        preferencesApplied = true;
        if (!check()) return;
        observer.disconnect();
        listeners.abort();
      });
    }, { signal: listeners.signal });
  }
  observer.observe(form, { attributes: true, attributeFilter: ['data-mkto-state', 'class'] });
}

export default async function init(el) {
  const hash = el.firstElementChild?.querySelector('a')?.hash.slice(1);
  const config = hash ? parseEncodedConfig(hash) : null;
  if (config) {
    Object.entries(config).forEach(([key, value]) => {
      const normalized = key.replace(/^field (visibility|filters)\./, 'field_$1.');
      if (normalized !== key) {
        if (!(normalized in config)) config[normalized] = value;
        delete config[key];
      }
    });
    [...el.children].slice(1).forEach((row) => {
      const key = row.children[0]?.textContent.trim().toLowerCase().replaceAll(' ', '-');
      const value = row.children[1]?.querySelector('a')?.href ?? row.children[1]?.textContent;
      if (key && value) {
        const mapped = (FORM_MAP[key] || key).replace(/^field (visibility|filters)\./, 'field_$1.');
        config[mapped] = value;
      }
    });
    const override = new URLSearchParams(window.location.search).get('marketoform');
    const id = NAMED_FORM_IDS[override] || override;
    if (/^\d{4}$/.test(id)
      && (getConfig().env?.name !== 'prod' || Object.values(NAMED_FORM_IDS).includes(id))) {
      config['form id'] = id;
    }
  }
  const host = config?.['marketo host'];
  const munchkinID = config?.['marketo munckin'];
  const formID = config?.['form id'];
  if (!host || !munchkinID || !/^[1-9]\d*$/.test(formID)) {
    throw new Error('C2 Marketo requires a host, Munchkin ID, and numeric form ID.');
  }

  const url = new URL(host.includes('://') ? host : `https://${host}`);
  const searchParams = new URLSearchParams(window.location.search);
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Invalid Marketo host.');
  const baseURL = url.host;
  if (config['form.success.type'] === 'section'
    && new URLSearchParams(window.location.search).get('form') === 'off') {
    el.classList.add('hide-block');
    toggleSuccessSections(config);
    return;
  }
  if (getMetadata('marketo-ims')) config['form.success.type'] = 'ims';
  if (config['form.success.type'] === 'redirect') {
    config['form.success.content'] = await decorateDestination(config['form.success.content']);
  }
  config['form.status'] = 'decorated';
  setDataLayerObj(config);
  reserveFormRows(el, config);
  const blockBase = getMarketoLibsBase();
  let failed = false;
  const showLoadError = (error) => {
    if (failed) return;
    failed = true;
    createInlineError(el).show('load');
    window.lana?.log(`Marketo form failed to load: ${error.message}`, { tags: 'marketo', severity: 'e' });
  };
  const onLoadError = (error) => {
    const form = el.querySelector('form');
    if (form) {
      if (!ERROR_STATES.includes(form.dataset.mktoState)) form.dataset.mktoState = 'error';
      form.setAttribute('aria-busy', 'false');
      form.inert = false;
    } else {
      el.replaceChildren();
    }
    showLoadError(error);
  };
  try {
    const newForm = searchParams.get('new') === '1';
    const { default: loadMkto } = await import(`${blockBase}${newForm ? '/c2' : ''}/mkto.js`);
    const form = createTag('form', { id: `mktoForm_${formID}`, 'data-mkto-state': 'loading', 'aria-busy': 'true', inert: '' });
    const header = await createFormHeader(el);
    el.replaceChildren(header, form);
    // Let Milo reveal the reserved panel without waiting for the SDK.
    loadMkto(baseURL, munchkinID, formID).then(() => {
      watchFormState(el, form, showLoadError);
      window.MktoForms2.whenReady((loadedForm) => {
        if (loadedForm.getFormElem()[0] !== form) return;
        readyForm(el, loadedForm, config);
      });
    }).catch(onLoadError);
  } catch (error) {
    onLoadError(error);
    throw error;
  }
}
