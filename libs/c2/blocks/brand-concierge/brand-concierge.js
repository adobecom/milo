import { createTag, isAcomAssistantEnabled, isAcomAssistantPanelEnabled } from '../../../utils/utils.js';
import { initAnalytics } from './bc-analytics.js';
import {
  decorateBackground,
  decorateMarqueeBackground,
  decorateHeader,
  decorateInput,
  decorateCards,
  decorateLegal,
  decorateFloatingButton,
  decorateFloatingInput,
  updateReplicatedValue,
  handleConsent,
  hasChatCookie,
  isC2,
} from './bc-utils.js';
import {
  loadWebclient,
  bcBootstrap,
  openModal,
  openSideModal,
  sideOverlayTop,
  setAuthoredContent,
  mountId,
  isMobile,
} from './bc-bootstrap.js';
import initChatPanel, {
  openChatPanel,
  closeChatPanel,
  isChatPanelOpen,
} from '../../../features/chat-panel/chat-panel.js';

const variants = {};
let useAcomAssistant = false;
let useAcomAssistantPanel = false;

async function routeAcomAssistantInput(options) {
  const { default: acomAssistantRouteInput } = await import('./acom-assistant-bootstrap.js');
  return acomAssistantRouteInput(options);
}

function checkGlobal() {
  const params = new URLSearchParams(window.location.search);
  if (window?.milo?.brandConcierge?.brandConciergeGlobal) {
    return window.milo.brandConcierge.brandConciergeGlobal;
  }
  if (params.get('side-overlay') === 'true') {
    return true;
  }
  return false;
}

function routeInput({ text, cards, source = 'input' }) {
  if (useAcomAssistant) {
    routeAcomAssistantInput({ text, cards, source }).catch((error) => {
      window.lana?.log?.(`AcomAssistant: failed to open chat (${error.message})`, { tags: 'acom-assistant', severity: 'error' });
    });
    return;
  }
  if (useAcomAssistantPanel) {
    openChatPanel(text);
    return;
  }
  if (checkGlobal()) {
    const isOpen = document.body.classList.contains('bc-side-open');
    if (isOpen) bcBootstrap(text, mountId);
    else {
      sideOverlayTop();
      openSideModal(text, bcBootstrap);
    }
  } else {
    openModal(text, bcBootstrap);
  }
}

function handleInput(text, input, cards) {
  const textWrapper = input.querySelector('.bc-textarea-grow-wrap');
  const textArea = input.querySelector('textarea');
  const submitButton = input.querySelector('.input-field-button');
  textArea.value = '';
  updateReplicatedValue(textWrapper, textArea);
  submitButton.disabled = true;
  textArea.blur();

  routeInput({ text, cards });
}

function handleSuggestedPrompt(text, event, cards) {
  event.target.blur();
  routeInput({ text, cards, source: 'prompt' });
}

function handleFloatingButton(cards) {
  routeInput({ cards });
}

export default async function init(el) {
  // Reset variant flags so each block decorates independently of any prior init.
  Object.keys(variants).forEach((key) => delete variants[key]);
  useAcomAssistant = isAcomAssistantEnabled();
  useAcomAssistantPanel = isAcomAssistantPanelEnabled();

  handleConsent(el);
  window.addEventListener('adobePrivacy:PrivacyReject', () => handleConsent(el));
  window.addEventListener('adobePrivacy:PrivacyCustom', () => handleConsent(el));

  window.addEventListener('bc:side-modal-open', () => {
    document.body.classList.add('bc-side-open');
    localStorage.setItem('bc-side-overlay', 'open');
  });
  window.addEventListener('bc:side-modal-close', () => {
    document.body.classList.remove('bc-side-open');
    localStorage.setItem('bc-side-overlay', 'closed');
  });

  if (!useAcomAssistant) {
    window.addEventListener('feds:signOut', () => {
      if (useAcomAssistantPanel) {
        closeChatPanel();
        return;
      }
      if (!window.adobe?.concierge?.clearHistory) {
        loadWebclient();
      }
      if (window.adobe?.concierge?.clearHistory) {
        if (document.body.classList.contains('bc-side-open')) {
          const closeButton = document.querySelector('#brand-concierge-side button.dialog-close');
          closeButton.click();
        }
        window.adobe.concierge.clearHistory();
      }
    });
  }

  sideOverlayTop();
  initAnalytics('BC-Inline-shown');

  const rows = [...el.querySelectorAll(':scope > div')];
  let customGradient = null;
  let gradientRow = null;
  if (el.classList.contains('marquee')
    && rows[0]
    && !rows[0].querySelector('picture')
    && rows[1]?.querySelector('picture')) {
    const rowText = rows[0].textContent.trim();
    if (!rowText || /^linear-gradient\(/.test(rowText)) {
      gradientRow = rows.shift();
      customGradient = rowText || null;
    }
  }
  const [background, header, cards, input, legal] = rows;
  // Bind handlers to this block's cards so multiple BC blocks don't share prompts.
  const onInput = (text, inputEl) => handleInput(text, inputEl, cards);
  const onPrompt = (text, cardSection, event) => handleSuggestedPrompt(text, event, cards);
  const onFloatingButton = () => handleFloatingButton(cards);

  setAuthoredContent(header, cards, input);

  // set variant
  if (el.classList.contains('marquee')) {
    variants.isMarquee = true;
  } else if (!el.classList.contains('hero')
    && !el.classList.contains('floating-button-only')
    && !el.classList.contains('floating-input-only')) {
    el.classList.add('inline');
    variants.isDefault = true;
  } else if (el.classList.contains('hero')) {
    el.classList.add('hero');
    variants.isHero = true;
  }
  if (el.classList.contains('input-first')) {
    variants.inputFirst = true;
  }
  if (el.classList.contains('floating-button')) {
    variants.isFloatingButton = true;
  }
  if (el.classList.contains('floating-button-only')) {
    variants.isFloatingButtonOnly = true;
    variants.isFloatingButton = false;
  }

  if (el.classList.contains('floating-anchor-hide')) {
    variants.isFloatingAnchorHide = true;
  }

  el.classList.forEach((classItem) => {
    if (classItem.includes('floating-delay')) {
      variants.floatingDelay = true;
      variants.floatingDelayAmount = parseFloat(classItem.match(/\w+/g)[2]);
    }
    if (classItem.includes('floating-anchor-delay')) {
      variants.floatingAnchorDelay = true;
      variants.floatingAnchorDelayAmount = parseFloat(classItem.match(/\w+/g)[3]);
    }
  });

  if (el.classList.contains('floating-input')) {
    variants.isFloatingInput = true;
  }
  if (el.classList.contains('floating-input-only')) {
    variants.isFloatingInputOnly = true;
    variants.isFloatingInput = false;
  }

  if (variants.isFloatingButton || variants.isFloatingButtonOnly) {
    decorateFloatingButton(el, input, onFloatingButton, variants);
  }

  if (variants.isDefault) {
    decorateBackground(el, background);
    decorateHeader(el, header);
    if (variants.inputFirst) {
      decorateInput(el, input, { handle: onInput });
      decorateCards(el, cards, { handle: onPrompt });
    } else {
      decorateCards(el, cards, { handle: onPrompt });
      decorateInput(el, input, { handle: onInput });
    }
    decorateLegal(el, legal);
  }

  if (variants.isHero) {
    decorateBackground(el, background);
    decorateHeader(el, header);
    decorateInput(el, input, { handle: onInput });
    decorateCards(el, cards, { handle: onPrompt });
    decorateLegal(el, legal);
  }

  if (variants.isMarquee) {
    decorateMarqueeBackground(el, background, customGradient);
    decorateHeader(el, header, { eyebrow: true });
    decorateInput(el, input, { handle: useAcomAssistantPanel ? onInput : handleInput });
    decorateCards(el, cards, { handle: useAcomAssistantPanel ? onPrompt : handleSuggestedPrompt });
    decorateLegal(el, legal);

    const foreground = createTag('div', { class: 'foreground container' });
    foreground.append(
      el.querySelector('.bc-header'),
      el.querySelector('.bc-input-field'),
      el.querySelector('.bc-prompt-cards'),
      el.querySelector('.bc-legal'),
    );
    el.append(foreground);
  }

  if (variants.isFloatingInput || variants.isFloatingInputOnly) {
    const floatingInputEvents = { inputHandle: onInput, cardHandle: onPrompt };
    decorateFloatingInput(el, cards, input, floatingInputEvents, variants);
  }

  if (isC2()) el.classList.add('is-c2');

  rows.forEach((row) => {
    el.removeChild(row);
  });
  if (gradientRow) el.removeChild(gradientRow);

  window.dispatchEvent(new CustomEvent('bc:ready', { detail: 'brand-concierge' }));

  if (useAcomAssistant) {
    import('./acom-assistant-bootstrap.js')
      .then(({ ensureAcomAssistant }) => ensureAcomAssistant(cards))
      .catch((error) => {
        window.lana?.log?.(`AcomAssistant: failed to preload client (${error.message})`, { tags: 'acom-assistant', severity: 'error' });
      });
    return;
  }

  if (useAcomAssistantPanel) {
    await initChatPanel();
    if (!hasChatCookie()) localStorage.setItem('bc-side-overlay', 'closed');
    if (localStorage.getItem('bc-side-overlay') === 'open' && !isChatPanelOpen()) {
      openChatPanel();
    }
    return;
  }
  if (!hasChatCookie()) localStorage.setItem('bc-side-overlay', 'closed');
  if (localStorage.getItem('bc-side-overlay') === 'open' && !document.body.classList.contains('bc-side-open') && !isMobile()) {
    sideOverlayTop();
    openSideModal(null, bcBootstrap);
  }
}
