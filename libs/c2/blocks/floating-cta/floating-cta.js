import { createTag, getFederatedUrl, MILO_EVENTS } from '../../../utils/utils.js';
import { decorateButtons } from '../../../utils/decorate.js';
import icons from '../../assets/icons.js';

const mobileQuery = window.matchMedia('(width < 768px)');

const getMerchSection = () => document.querySelector('main > .section:has(merch-card)');

const HEADING_SELECTOR = 'h1, h2, h3, h4, h5, h6';
const BANNER_CTA_SELECTOR = ':is(strong, em) :is(a, mas-field), a strong, .con-button';

function waitForCheckoutLink(linkPara, timeoutMs = 10000) {
  const existing = linkPara.querySelector('a');
  if (existing?.isCheckoutLink) return Promise.resolve(existing);

  return new Promise((resolve, reject) => {
    let timeoutId;
    const observer = new MutationObserver(() => {
      const link = linkPara.querySelector('a');
      if (link?.isCheckoutLink) {
        clearTimeout(timeoutId);
        observer.disconnect();
        resolve(link);
      }
    });
    observer.observe(linkPara, { childList: true, subtree: true });
    timeoutId = setTimeout(() => {
      observer.disconnect();
      reject(new Error('Timed out waiting for checkout link to upgrade'));
    }, timeoutMs);
  });
}

function decorateCta(container, lockupItems, action) {
  const lockup = createTag('span', { class: 'floating-cta-lockup' }, lockupItems);
  const arrow = createTag('span', { class: 'icon-button', 'aria-hidden': 'true' }, icons.arrowRightWhite);
  const actions = createTag('span', { class: 'floating-cta-actions' }, action || arrow);
  const content = createTag('span', { class: 'floating-cta-content' }, [lockup, actions]);
  container.replaceChildren(content);

  const measure = () => {
    if (mobileQuery.matches) return;
    container.classList.add('measuring');
    const actionOffset = container.clientWidth / 2 - (actions.offsetLeft + actions.offsetWidth / 2);
    container.style.setProperty('--cta-full-width', `${container.offsetWidth}px`);
    container.style.setProperty('--cta-action-offset', `${actionOffset}px`);
    container.style.setProperty('--cta-full-height', `${container.offsetHeight}px`);
    container.classList.remove('measuring');
  };
  requestAnimationFrame(() => measure());
  mobileQuery.addEventListener('change', measure);
}

function moveFloatingSection(el) {
  const section = el.closest('.section');
  if (!section) return;
  const main = document.querySelector('main');
  const hasMerchSection = getMerchSection();
  if (hasMerchSection) {
    hasMerchSection.before(section);
    return;
  }
  main?.append(section);
}

// The section after the intro, skipping the CTA's own (already moved) section.
function getIntroBoundary(ctaSection) {
  const [, ...rest] = document.querySelectorAll('main > .section');
  return rest.find((section) => section !== ctaSection);
}

function revealCta(ctaEl, ctaSection) {
  const revealTrigger = document.querySelector('main > .section');
  const introBoundary = getIntroBoundary(ctaSection);
  const initialMerchSection = getMerchSection();
  const hideTrigger = initialMerchSection || document.querySelector('footer');
  if (!revealTrigger && !hideTrigger) return;

  let isIntroGone = false;
  let isBoundaryPast = false;
  let isAtOutro = false;

  // Delegated, so it also covers multiple CTAs and mas-field CTAs that resolve after init.
  const hasKeyboardFocus = () => {
    const { activeElement } = document;
    return !!activeElement && ctaEl.contains(activeElement) && activeElement.matches(':focus-visible');
  };
  const update = () => {
    if (hasKeyboardFocus()) return;
    ctaEl.classList.remove('disable-animation');
    ctaEl.classList.toggle('active', (isIntroGone || isBoundaryPast) && !isAtOutro);
  };

  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.target === revealTrigger) isIntroGone = !entry.isIntersecting;
        else isAtOutro = entry.isIntersecting;
      });
      update();
    },
    { threshold: 0, rootMargin: '-25% 0px 25% 0px' },
  );
  [revealTrigger, hideTrigger].filter(Boolean).forEach((trigger) => {
    revealObserver.observe(trigger);
  });

  // Overlay intros (e.g. split-hero parallax-reveal) keep a tall layout box while the next
  // section slides over them, so also reveal once that section's top passes the same 25% line.
  if (introBoundary) {
    const boundaryObserver = new IntersectionObserver(
      ([entry]) => {
        const { top, height } = entry.boundingClientRect;
        const line = entry.rootBounds?.bottom ?? window.innerHeight * 0.25;
        isBoundaryPast = height > 0 && top < line;
        update();
      },
      { threshold: 0, rootMargin: '0px 0px -75% 0px' },
    );
    boundaryObserver.observe(introBoundary);
  }

  ctaEl.addEventListener('focusin', () => {
    if (!isAtOutro || !hasKeyboardFocus()) return;
    ctaEl.classList.add('disable-animation');
  });
  ctaEl.addEventListener('focusout', update);

  if (initialMerchSection) return;

  let retargeted = false;
  const retargetOutro = () => {
    if (retargeted) return;
    const merchSection = getMerchSection();
    if (!merchSection) return;
    retargeted = true;
    moveFloatingSection(ctaEl);
    if (hideTrigger) revealObserver.unobserve(hideTrigger);
    revealObserver.observe(merchSection);
  };

  document.addEventListener(MILO_EVENTS.DEFERRED, retargetOutro);
  window.milo?.deferredPromise?.then(retargetOutro);
}

function federateImg(img) {
  const relativeSrc = img.getAttribute('src');
  if (relativeSrc?.startsWith('/')) img.src = getFederatedUrl(relativeSrc);
  return img;
}

function decorateBanner(el, cell) {
  el.classList.add('banner');
  const iconList = createTag('div', { class: 'floating-cta-icons' });
  const copy = createTag('div', { class: 'floating-cta-copy' });
  const actions = createTag('div', { class: 'floating-cta-actions' });

  [...cell.children].forEach((child) => {
    if (child.matches(HEADING_SELECTOR)) {
      copy.append(createTag('p', { class: 'floating-cta-title heading-6' }, [...child.childNodes]));
    } else if (child.querySelector(BANNER_CTA_SELECTOR)) {
      actions.append(child);
      // Unresolved mas-field CTAs are decorated by merch once they resolve.
      if (!child.querySelector('mas-field')) decorateButtons(child);
    } else if (child.querySelector('img') && !child.textContent.trim()) {
      child.querySelectorAll('img').forEach((img) => iconList.append(federateImg(img)));
    } else if (child.textContent.trim()) {
      child.classList.add('floating-cta-body', 'body-sm');
      copy.append(child);
    }
  });

  const lockupItems = [iconList, copy].filter((item) => item.children.length);
  const lockup = createTag('div', { class: 'floating-cta-lockup' }, lockupItems);
  if (iconList.children.length > 1) lockup.classList.add('multi-icon');
  const content = createTag('div', { class: 'floating-cta-content' }, [lockup, actions]);
  const container = createTag('div', { class: 'promo-cta' }, content);

  moveFloatingSection(el);
  revealCta(container, el.closest('.section'));
  el.replaceChildren(container);
}

export default async function init(el) {
  const contentDiv = el.querySelector('div > div');
  if (!contentDiv) return;

  // Legacy authoring is exactly an image/prefix paragraph plus one link paragraph;
  // a heading, the banner variant or more than one CTA opts into the banner layout.
  const cell = el.querySelector(':scope > div > div') || contentDiv;
  const ctaCount = [...cell.children]
    .filter((child) => child.querySelector(BANNER_CTA_SELECTOR)).length;
  if (el.classList.contains('banner') || cell.querySelector(HEADING_SELECTOR) || ctaCount > 1) {
    decorateBanner(el, cell);
    return;
  }

  const [prefixPara, linkPara] = contentDiv.querySelectorAll('p');
  if (!linkPara) return;

  const lockup = [];

  const img = prefixPara?.querySelector('img');
  if (img) {
    federateImg(img);
    lockup.push(img);
  }
  const isNonMneumonic = !img;
  if (isNonMneumonic) {
    decorateButtons(contentDiv);
    el.classList.add('non-mneumonic');
  }

  const linkEl = linkPara.querySelector('a');
  const sourceText = (linkEl ? linkEl.textContent : linkPara.textContent).trim();
  const [linkText, ariaLabel = linkText] = sourceText.split('|').map((s) => s.trim());
  const ctaHref = linkEl?.getAttribute('href') || '#';

  let ctaText = isNonMneumonic ? prefixPara.textContent.trim() : linkText;
  let ctaContainer = !isNonMneumonic
    ? createTag('a', { href: ctaHref, 'aria-label': ariaLabel }) : createTag('div');
  let action = isNonMneumonic && linkEl;

  const isMerchLink = linkEl?.classList.contains('merch') || linkEl?.isCheckoutLink;
  if (isMerchLink) {
    try {
      const checkoutLink = await waitForCheckoutLink(linkPara);
      await checkoutLink.onceSettled();
      ctaText = isNonMneumonic
        ? prefixPara.textContent.trim() : checkoutLink.textContent.trim();
      ctaContainer = !isNonMneumonic ? checkoutLink : createTag('div');
      checkoutLink.classList.toggle('con-button', isNonMneumonic);
      action = isNonMneumonic && checkoutLink;
    } catch (e) {
      window.lana?.log?.(
        `floating-cta: merch link failed: ${e?.message || e}`,
        { tags: 'floating-cta', severity: 'error' },
      );
      el.remove();
      return;
    }
  }

  ctaContainer.classList.add('promo-cta');
  lockup.push(ctaText);
  moveFloatingSection(el);
  decorateCta(ctaContainer, lockup, action);
  revealCta(ctaContainer, el.closest('.section'));
  el.replaceChildren(ctaContainer);
}
