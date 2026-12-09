/* eslint-disable no-underscore-dangle */
/* eslint-disable import/no-cycle */
import {
  createTag, getMetadata, localizeLinkAsync, loadStyle, getConfig, whenTargetReady, isTrustedUrl,
} from '../../../utils/utils.js';
import { decorateSectionAnalytics } from '../../../martech/attributes.js';
import { sendAnalytics } from '../../../martech/helpers.js';

const LOCALE_MODAL_ID = 'locale-modal-v2';
const FOCUSABLES = 'a:not(.hide-video, .faas), button:not([disabled], .locale-modal-v2 .paddle), input, textarea, select, details, [tabindex]:not([tabindex="-1"])';
const CLOSE_ICON = `<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">
  <g transform="translate(-10500 3403)">
    <circle cx="10" cy="10" r="10" transform="translate(10500 -3403)"/>
    <line y1="8" x2="8" transform="translate(10506 -3397)" fill="none" stroke-width="2"/>
    <line x1="8" y1="8" transform="translate(10506 -3397)" fill="none" stroke-width="2"/>
  </g>
</svg>`;

let delayedModalId = null;
let prevHash = '';
let isDeepLink = false;
let clickedTrigger = null;
const dialogLoadingSet = new Set();

function isUnsafeHash(id) {
  let decoded = id;
  try { decoded = decodeURIComponent(id); } catch (e) { /* keep raw */ }
  return /[<>"'`\s]/.test(decoded);
}

export async function findDetails(hash, el) {
  const id = hash.replace('#', '');
  if (isUnsafeHash(id)) return { id: '', path: undefined, isHash: hash === window.location.hash, title: null };
  const a = el || document.querySelector(`a[data-modal-hash="${hash}"]`);
  const path = a?.dataset.modalPath || await localizeLinkAsync(getMetadata(`-${id}`));
  const ariaLabel = a?.getAttribute('aria-label') || document.querySelector(`a[data-modal-id="${id}"]`)?.getAttribute('aria-label');
  return {
    id,
    path,
    isHash: hash === window.location.hash,
    title: ariaLabel ? `Modal: ${ariaLabel}` : null,
  };
}

function focusAfterModalClose(modal) {
  const isGeoPopup = modal?.id === LOCALE_MODAL_ID;
  const onetrustBanner = (isDeepLink || isGeoPopup) && document.querySelector('#onetrust-banner-sdk');
  const geoPopupFocus = !isGeoPopup && document.querySelector(`.dialog-modal#${LOCALE_MODAL_ID} a.con-button`);
  const toFocus = geoPopupFocus || onetrustBanner || null;
  toFocus?.focus();
  isDeepLink = false;

  return toFocus;
}

function focusTriggerElement(modalId, shouldFocus) {
  const triggerElement = document.querySelector(
    `[data-modal-hash="#${modalId}"][data-is-modal-trigger="true"], `
    + `[data-modal-id="${modalId}"][data-is-modal-trigger="true"]`,
  );

  if (triggerElement) {
    if (shouldFocus) triggerElement.focus({ preventScroll: true });
    triggerElement.removeAttribute('data-is-modal-trigger');
    return;
  }

  // Fallback focus options for deep links
  if (!isDeepLink || !shouldFocus) return;
  const fallbackSelectors = [
    `[data-modal-hash="#${modalId}"]`,
    `a[data-modal-id="${modalId}"].con-button`,
  ];

  for (const selector of fallbackSelectors) {
    const element = document.querySelector(selector);
    if (element) {
      element.focus();
      break;
    }
  }
}

export async function closeModal(modal, shouldFocusTriggerEl = true) {
  if (modal.dataset.closing) return;
  modal.dataset.closing = 'true';
  const hash = modal.dataset.modalHash ?? window.location.hash;
  const triggerId = modal.dataset.modalHash?.slice(1) || modal.id;
  let closeError;
  try {
    if (typeof modal.closeCallback === 'function') await modal.closeCallback(modal);
  } catch (error) {
    closeError = error;
  }
  const { id } = modal;
  const closeEvent = new CustomEvent(
    'milo:modal:closed',
    { detail: { id, hash } },
  );
  window.dispatchEvent(closeEvent);

  modal._iframeObserver?.disconnect();
  delete modal._iframeObserver;
  const iframe = modal.querySelector('iframe');
  if (iframe?._iframeKeydownListener) {
    try {
      const iframeDoc = iframe.contentDocument || iframe.contentWindow.document;
      iframeDoc.removeEventListener('keydown', iframe._iframeKeydownListener);
    } catch (e) {
      // Cross-origin iframe, can't access content
    }
    delete iframe._iframeKeydownListener;
  }

  if (modal._documentKeydownListener) {
    modal.removeEventListener('keydown', modal._documentKeydownListener);
    delete modal._documentKeydownListener;
  }

  document.querySelectorAll(`#${id}`).forEach((mod) => {
    if (mod.classList.contains('dialog-modal')) {
      const modalCurtain = !mod.matches('.dialog-modal.curtain-off') && document.querySelector(`#${id}~.modal-curtain`);
      if (modalCurtain) {
        modalCurtain.remove();
      }
      mod.remove();
    }
    focusTriggerElement(triggerId, shouldFocusTriggerEl);
  });

  if (!document.querySelectorAll('.modal-curtain').length) {
    document.documentElement.classList.remove('disable-scroll');
    /** Restore lenis behaviour on modal close */
    window.lenis?.start();
  }

  if (!document.querySelector('.modal-curtain')) {
    [...document.querySelectorAll('header, main, footer')]
      .forEach((element) => element.removeAttribute('aria-disabled'));
  }

  const hashId = window.location.hash.replace('#', '');
  if (hashId === modal.id || modal.id === 'checkout-link-modal') {
    window.history.pushState(window.history.state, document.title, `${window.location.pathname}${window.location.search}${prevHash ? `${prevHash}` : ''}`);
  }
  if (prevHash) prevHash = '';

  const focused = focusAfterModalClose(modal);
  if (closeError) throw closeError;
  if (focused) return;

  if (document.querySelector('.notification-curtain')) {
    window.dispatchEvent(new Event('milo:modal:closed:notification'));
    return;
  }

  focusTriggerElement(triggerId, shouldFocusTriggerEl);
}

function isElementInView(element) {
  const rect = element.getBoundingClientRect();
  return (
    rect.top >= 0
    && rect.left >= 0
    && rect.bottom <= (window.innerHeight || document.documentElement.clientHeight)
    && rect.right <= (window.innerWidth || document.documentElement.clientWidth)
  );
}

function getCustomModal(custom, dialog) {
  const { miloLibs, codeRoot } = getConfig();
  loadStyle(`${miloLibs || codeRoot}/c2/blocks/modal/modal.css`);
  if (custom.id) dialog.id = custom.id;
  if (custom.title) dialog.setAttribute('aria-label', custom.title);
  if (custom.hash) dialog.dataset.modalHash = custom.hash;
  if (custom.class) dialog.classList.add(custom.class);
  if (custom.closeEvent) dialog.addEventListener(custom.closeEvent, () => closeModal(dialog));
  if (custom.closeCallback) dialog.closeCallback = custom.closeCallback;
  dialog.append(custom.content);
}

async function getPathModal(path, dialog) {
  let href = path;
  if (path.includes('/federal/')) {
    const { getFederatedUrl } = await import('../../../utils/utils.js');
    href = getFederatedUrl(path);
  }
  if (!isTrustedUrl(href)) {
    window.lana?.log(`Modal path blocked, untrusted URL: ${href}`, { tags: 'modal' });
    return;
  }
  const block = createTag('a', { href });
  dialog.append(block);

  // eslint-disable-next-line import/no-cycle
  const { default: getFragment } = await import('../../../blocks/fragment/fragment.js');
  await getFragment(block);
}

const isSameOrigin = (iframe) => new URL(iframe.src || window.location.href).origin
  === window.location.origin;

function addIframeKeydownListener(iframe, dialog) {
  try {
    const iframeDoc = iframe.contentDocument || iframe.contentWindow.document;
    if (iframe._iframeKeydownListener) {
      iframeDoc.removeEventListener('keydown', iframe._iframeKeydownListener);
    }
    const iframeKeydownListener = (event) => (event.key === 'Escape') && closeModal(dialog);
    iframeDoc.addEventListener('keydown', iframeKeydownListener);
    iframe._iframeKeydownListener = iframeKeydownListener;
  } catch (e) {
    // Cross-origin iframe, can't access content
  }
}

export async function getModal(details, custom) {
  if (custom?.signal?.aborted) return null;
  if (!(custom || (details?.path && details?.id && isTrustedUrl(details.path)))) return null;
  const { id, deepLink } = details || custom;
  if (id !== LOCALE_MODAL_ID) isDeepLink = deepLink;
  const triggerId = custom?.hash?.slice(1) || id;
  const isTrigger = (node) => node?.isConnected
    && (node.dataset?.modalHash === `#${triggerId}` || node.dataset?.modalId === triggerId);
  const trigger = isDeepLink ? null : [document.activeElement, clickedTrigger].find(isTrigger);
  clickedTrigger = null;
  if (trigger) {
    trigger.dataset.isModalTrigger = 'true';
  }
  let openedViaKeyboard = true;
  if (trigger) {
    try {
      openedViaKeyboard = trigger.matches(':focus-visible');
    } catch (e) {
      openedViaKeyboard = true;
    }
  }

  dialogLoadingSet.add(id);
  const dialog = createTag('div', { class: 'dialog-modal', role: 'dialog', 'aria-modal': true });
  const loadedEvent = new CustomEvent(
    'milo:modal:loaded',
    { detail: { id, hash: window.location.hash } },
  );

  if (custom && !custom?.title) {
    custom.title = (await findDetails(window.location.hash, null))?.title;
  }
  if (custom) getCustomModal(custom, dialog);
  if (details) {
    // Load inside a hidden, connected wrapper: aem-fragment / mas-field only fetch once
    // connected, and blocks resolve their modal via el.closest('.dialog-modal') at init.
    // The id is set on attach, so #id lookups (hashchange, dedupe, close) skip it until then.
    const staging = createTag('div', { hidden: '' }, dialog);
    document.body.append(staging);
    try {
      await getPathModal(details.path, dialog);
    } catch (e) {
      window.lana?.log(`Modal fragment failed to load: ${e?.message}`, { tags: 'modal' });
      dialogLoadingSet.delete(id);
      return null;
    } finally {
      staging.remove();
    }
  }
  if (custom?.signal?.aborted) {
    dialogLoadingSet.delete(id);
    return null;
  }
  if (delayedModalId === id) {
    dialog.classList.add('delayed-modal');
    const mediaBlock = dialog.querySelector('div.media');
    if (mediaBlock) {
      mediaBlock.classList.add('in-modal');
      const { miloLibs, codeRoot } = getConfig();
      const base = miloLibs || codeRoot;
      loadStyle(`${base}/styles/rounded-corners.css`);
    }
    delayedModalId = null;
  }

  const localeModal = id?.includes('locale-modal') ? 'localeModal' : 'milo';
  const analyticsEventName = window.location.hash ? window.location.hash.replace('#', '') : localeModal;
  const close = createTag('button', {
    class: 'dialog-close',
    'aria-label': 'Close',
    'daa-ll': `${analyticsEventName}:modalClose:buttonClose`,
  }, CLOSE_ICON);
  const focusPlaceholder = createTag('div', { class: 'dialog-focus-placeholder', tabindex: 0 });

  const focusVisible = { focusVisible: true };
  const focusablesOnLoad = [...dialog.querySelectorAll(FOCUSABLES)];
  const titleOnLoad = dialog.querySelector('h1, h2, h3, h4, h5');
  let firstFocusable;

  if (focusablesOnLoad.length && isElementInView(focusablesOnLoad[0])) {
    firstFocusable = focusablesOnLoad[0]; // eslint-disable-line prefer-destructuring
  } else if (titleOnLoad) {
    titleOnLoad.setAttribute('tabIndex', 0);
    firstFocusable = titleOnLoad;
  } else {
    firstFocusable = close;
  }

  let shiftTabOnClose = false;

  close.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab' || !event.shiftKey) return;
    shiftTabOnClose = true;
    focusPlaceholder.focus(focusVisible);
  });

  focusPlaceholder.addEventListener('focus', () => {
    if (!shiftTabOnClose) close.focus(focusVisible);
    shiftTabOnClose = false;
  });

  close.addEventListener('click', (e) => {
    closeModal(dialog);
    e.preventDefault();
  });

  const documentKeydownListener = (event) => {
    if (event.key !== 'Escape') return;
    close.setAttribute('daa-ll', `${analyticsEventName}:modalClose:escapeClose`);
    close.click();
  };
  dialog.addEventListener('keydown', documentKeydownListener);
  dialog._documentKeydownListener = documentKeydownListener;

  decorateSectionAnalytics(dialog, `${id}-modal`, getConfig());
  dialog.prepend(close);
  dialog.append(focusPlaceholder);
  dialog.id = id;
  document.body.append(dialog);
  dialogLoadingSet.delete(id);
  firstFocusable?.focus({ preventScroll: true, focusVisible: openedViaKeyboard });
  if (!dialog.classList.contains('curtain-off')) {
    document.documentElement.classList.add('disable-scroll');
    /** Stop lenis behaviour on modal open */
    window.lenis?.stop();
    const curtain = createTag('div', {
      class: 'modal-curtain is-open',
      'data-modal-id': id,
      'daa-ll': `${analyticsEventName}:modalClose:curtainClose`,
    });
    curtain.addEventListener('click', (e) => {
      if (e.target === curtain) closeModal(dialog);
    });
    dialog.insertAdjacentElement('afterend', curtain);
    [...document.querySelectorAll('header, main, footer')]
      .forEach((element) => element.setAttribute('aria-disabled', 'true'));
  }
  window.dispatchEvent(loadedEvent);
  if (!dialog.isConnected || custom?.signal?.aborted) return dialog;

  if (!custom?.closeEvent) dialog.addEventListener('iframe:modal:closed', () => closeModal(dialog));
  const commerce = dialog.classList.contains('commerce-frame')
    || dialog.classList.contains('dynamic-height');
  const enableCommerceFrameFeatures = commerce
    ? (await import('./modal.merch.js')).default : null;
  if (enableCommerceFrameFeatures) await enableCommerceFrameFeatures({ dialog });
  const initialized = new WeakSet();
  const initializeIframe = async (iframe) => {
    if (!iframe || !dialog.isConnected || dialog.dataset.closing
      || iframe.parentElement.hidden || initialized.has(iframe)) return;
    initialized.add(iframe);
    const title = custom?.title || details?.title;
    if (title) {
      iframe.setAttribute('title', title);
      dialog.setAttribute('aria-label', title);
    }

    const deriveTitle = !iframe.title;
    const onLoad = () => {
      if (!dialog.isConnected || dialog.dataset.closing || !iframe.isConnected
        || iframe.parentElement.hidden) return;
      try {
        let label = iframe.title;
        if (deriveTitle && isSameOrigin(iframe)) {
          const iframeDoc = iframe.contentDocument || iframe.contentWindow.document;
          const iframeHeading = iframeDoc.querySelector('h1, h2, h3, h4, h5, h6')?.textContent.trim();
          if (iframeHeading) label = iframeHeading;
          if (!iframe.title && iframeHeading) iframe.title = iframeHeading;
        }
        if (label) dialog.setAttribute('aria-label', label);
        if (isSameOrigin(iframe)) addIframeKeydownListener(iframe, dialog);
      } catch (e) {
        // Cross-origin iframe, can't access content
      }
    };
    iframe.addEventListener('load', onLoad);
    if (iframe.title) dialog.setAttribute('aria-label', iframe.title);
    if (isSameOrigin(iframe) && iframe.contentDocument?.readyState === 'complete') onLoad();

    if (enableCommerceFrameFeatures) {
      await enableCommerceFrameFeatures({ dialog, iframe });
    } else {
      /* Initially iframe height is set to 0% in CSS for the height auto adjustment feature.
      The height auto adjustment feature is applicable only to dialogs
      with the `commerce-frame` or `dynamic-height` classes */
      iframe.style.height = '100%';
    }
  };
  const iframeObserver = new MutationObserver(() => initializeIframe(dialog.querySelector('iframe')));
  iframeObserver.observe(dialog, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  dialog._iframeObserver = iframeObserver;
  const iframe = dialog.querySelector('iframe');
  await initializeIframe(iframe);
  if (!iframe || iframe.parentElement.hidden) {
    const firstHeading = dialog.querySelector('h1, h2, h3, h4, h5, h6');
    if (firstHeading) dialog.setAttribute('aria-label', firstHeading.textContent.trim());
  }

  return dialog;
}

export function getHashParams(hashStr) {
  if (!hashStr) return {};
  return hashStr.split(':').reduce((params, part) => {
    if (part.startsWith('#')) {
      params.hash = part;
    } else {
      const [key, val] = part.split('=');
      if (key === 'delay') {
        params.delay = parseInt(val, 10) * 1000;
      }
    }
    return params;
  }, {});
}

export function delayedModal(el) {
  const { hash, delay } = getHashParams(el?.dataset.modalHash);
  const isDesktop = window.matchMedia('(min-width: 1200px)').matches;
  if (delay === undefined || !hash || !isDesktop) return false;
  delayedModalId = hash.replace('#', '');
  const modalOpenEvent = new Event(`${hash}:modalOpen`);
  const pagesModalWasShownOn = window.sessionStorage.getItem(`shown:${hash}`);
  el.dataset.modalHash = hash;
  el.href = hash;
  if (!pagesModalWasShownOn?.includes(window.location.pathname)) {
    setTimeout(() => {
      window.location.replace(hash);
      sendAnalytics(modalOpenEvent);
      window.sessionStorage.setItem(`shown:${hash}`, `${pagesModalWasShownOn || ''} ${window.location.pathname}`);
    }, delay);
  }
  return true;
}

// Deep link-based
export default async function init(el) {
  const { modalHash, modalPath } = el.dataset;
  // Personalization may change the modal content or aup-select, so wait before opening.
  if (window.location.hash === modalHash) await whenTargetReady();
  if (getConfig().mep?.fragments?.[modalPath]?.action === 'remove') return null;
  if (delayedModal(el) || window.location.hash !== modalHash || document.querySelector(`div.dialog-modal${modalHash}`)) return null;
  if (dialogLoadingSet.has(modalHash?.replace('#', ''))) return null; // prevent duplicate modal loading
  const details = await findDetails(window.location.hash, el);
  details.deepLink = true;
  return details ? getModal(details) : null;
}

function safeQuerySelector(selector) {
  try {
    return document.querySelector(selector);
  } catch (e) {
    return null;
  }
}

// Safari doesn't focus clicked links, so remember the clicked modal link
document.addEventListener('click', (e) => {
  clickedTrigger = e.target.closest?.('[data-modal-hash], [data-modal-id]') ?? null;
}, true);

// Click-based modal
window.addEventListener('hashchange', async (e) => {
  if (!window.location.hash) {
    try {
      const url = new URL(e.oldURL);
      const dialog = safeQuerySelector(`.dialog-modal${url.hash}`);
      if (dialog) closeModal(dialog);
    } catch (error) {
      /* do nothing */
    }
  } else {
    const details = await findDetails(window.location.hash, null);
    const oldUrl = new URL(e.oldURL);
    const { hash } = oldUrl;
    const isFromIms = hash.includes(`old_hash=${details.id}`) && hash.includes('from_ims=true');

    const { path: oldDialogPath } = await findDetails(oldUrl.hash, null);
    const oldDialog = !isFromIms && oldDialogPath ? safeQuerySelector(`.dialog-modal${oldUrl.hash}`) : null;
    if (oldDialog) {
      const potentialScrollTarget = !!safeQuerySelector(window.location.hash);
      const persistPrevHash = prevHash;
      closeModal(oldDialog, !potentialScrollTarget);
      prevHash = potentialScrollTarget ? '' : persistPrevHash;
    }

    if (isDeepLink) return;
    if (details) getModal(details);
    isDeepLink = details?.path && details?.id && isFromIms;
    if (!hash || isFromIms || oldDialog) return;

    const hashElement = safeQuerySelector(`${hash}:not(.dialog-modal)`);
    if (hash.includes('=') || !hashElement) {
      prevHash = hash;
    }
  }
});
