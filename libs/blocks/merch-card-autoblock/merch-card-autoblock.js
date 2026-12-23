import { createTag, getConfig } from '../../utils/utils.js';
import { postProcessAutoblock } from '../merch/autoblock.js';
import {
  initService,
  createAemFragment,
  getOptions,
  overrideOptions,
  loadMasComponent,
  createFragmentErrorEl,
  isMasErrorEnv,
  COMMERCE_LIBRARY,
  MAS_MERCH_CARD,
  MAS_MERCH_QUANTITY_SELECT,
  raceForegroundTimeout,
} from '../merch/merch.js';

const CARD_AUTOBLOCK_TIMEOUT = 5000;
const seenFragments = new Set();
let log;
loadMasComponent(MAS_MERCH_CARD);
loadMasComponent(MAS_MERCH_QUANTITY_SELECT);

function getTimeoutPromise() {
  return new Promise((resolve) => {
    setTimeout(() => resolve('timeout'), CARD_AUTOBLOCK_TIMEOUT);
  });
}

async function loadCoreDependencies() {
  const servicePromise = initService();
  const success = await Promise.race([servicePromise, getTimeoutPromise()]);
  if (!success) {
    throw new Error('Failed to initialize mas commerce service');
  }
  const service = await servicePromise;
  log = service.Log.module('merch-card-autoblock');

  await Promise.all([
    loadMasComponent(MAS_MERCH_CARD),
    loadMasComponent(MAS_MERCH_QUANTITY_SELECT),
  ]);
}

export async function checkReady(masElement, fragment) {
  if (isMasErrorEnv()) {
    const uuid = fragment ?? masElement.querySelector('aem-fragment')?.getAttribute('fragment');
    if (masElement.hasAttribute('failed')) {
      createFragmentErrorEl(uuid, 'Card').then((el) => masElement.insertAdjacentElement('beforebegin', el));
    } else {
      masElement.addEventListener('aem:error', async (e) => {
        masElement.insertAdjacentElement('beforebegin', await createFragmentErrorEl(uuid, 'Card', e.detail?.status));
      }, { once: true });
    }
  }

  // Foreground-time budget: a frozen webview must not burn the deadline while suspended
  // and report a timeout the moment it resumes.
  const success = await raceForegroundTimeout(masElement.checkReady(), CARD_AUTOBLOCK_TIMEOUT);
  if (success === 'timeout') {
    log.error(`${masElement.tagName} did not initialize within given timeout`);
  } else if (!success) {
    log.error(`${masElement.tagName} failed to initialize`);
  }
}

async function createJsonLd(el, options) {
  const aemFragment = createAemFragment(options, seenFragments);
  const merchCard = createTag('merch-card', { consonant: '', hidden: '' }, aemFragment);
  document.body.appendChild(merchCard);
  // JSON-LD failures must not expose the authored Studio link.
  try {
    await checkReady(merchCard, options.fragment);
    const fragmentEl = merchCard.querySelector('aem-fragment');
    const fields = fragmentEl?.data?.fields;
    const priceEl = merchCard.querySelector('[is="inline-price"][data-template="price"]')
      ?? merchCard.querySelector('[is="inline-price"]:not([data-template="strikethrough"]):not([data-template="legal"])');
    const strikethroughEl = merchCard.querySelector('[is="inline-price"][data-template="strikethrough"]');
    const offer = priceEl?.value?.[0];
    const regularOffer = strikethroughEl?.value?.[0];
    const { injectJsonLd } = await loadMasComponent(COMMERCE_LIBRARY);
    injectJsonLd(fields, offer, regularOffer, document.location.href);
  } catch (e) {
    log.error('Failed to inject JSON-LD', e);
  } finally {
    merchCard.remove();
    el.remove();
  }
}

export async function createCard(el, options) {
  const aemFragment = createAemFragment(options, seenFragments);
  const merchCard = createTag('merch-card', { consonant: '' }, aemFragment);
  // For the "Edit Card" mep preview badge.
  if (getConfig()?.mep?.preview) {
    const { mepMasStudioUrls } = await import('../merch/mas-mep-utils.js');
    mepMasStudioUrls.set(merchCard, el.href);
    merchCard.dataset.masBlock = 'card';
  }
  const parent = el.parentElement;
  if (parent && parent.tagName === 'P' && parent.children.length === 1) {
    parent.replaceWith(merchCard);
  } else {
    el.replaceWith(merchCard);
  }
  await checkReady(merchCard, options.fragment);
  await postProcessAutoblock(merchCard, true);
  merchCard.dataset.blockName = 'merch-card';
  merchCard.dataset.blockStatus = 'loaded';
}

export default async function init(el) {
  let options = getOptions(el);
  const { fragment } = options;
  if (!fragment) return;
  options = overrideOptions(fragment, options);
  await loadCoreDependencies();
  if (options.jsonld) {
    await createJsonLd(el, options);
  } else {
    await createCard(el, options);
  }
}
