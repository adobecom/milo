import { createTag, getFederatedUrl, MILO_EVENTS } from '../../../utils/utils.js';
import { decorateBlockText, decorateButtons, normalizeMasFieldText } from '../../../utils/decorate.js';
import icons from '../../assets/icons.js';

const mobileQuery = window.matchMedia('(width < 768px)');
const CLOSE_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false">
  <path d="M11.0606 10L16.2671 4.79395C16.5601 4.50098 16.5601 4.02637 16.2671 3.7334C15.9741 3.44043 15.4995 3.44043 15.2065 3.7334L10 8.93945L4.79346 3.7334C4.50049 3.44043 4.02588 3.44043 3.73291 3.7334C3.43994 4.02637 3.43994 4.50098 3.73291 4.79395L8.93939 10L3.73291 15.206C3.43994 15.499 3.43994 15.9736 3.73291 16.2666C3.87939 16.4131 4.07129 16.4863 4.26318 16.4863C4.45507 16.4863 4.64697 16.4131 4.79345 16.2666L9.99999 11.0605L15.2065 16.2666C15.353 16.4131 15.5449 16.4863 15.7368 16.4863C15.9287 16.4863 16.1206 16.4131 16.2671 16.2666C16.56 15.9736 16.56 15.499 16.2671 15.206L11.0606 10Z" fill="currentColor"/>
</svg>`;

const getMerchSection = () => document.querySelector('main > .section:has(merch-card)');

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

function decorateCta(container, lockupItems, action, { roundUp = false } = {}) {
  const lockup = createTag('div', { class: 'floating-cta-lockup' }, lockupItems);
  const arrow = createTag('span', { class: 'icon-button', 'aria-hidden': 'true' }, icons.arrowRightWhite);
  const actions = createTag('div', { class: 'floating-cta-actions' }, action || arrow);
  const content = createTag('div', { class: 'floating-cta-content' }, [lockup, actions]);
  container.replaceChildren(content);

  const measure = () => {
    if (mobileQuery.matches) return;
    container.classList.add('measuring');
    const actionOffset = container.clientWidth / 2 - (actions.offsetLeft + actions.offsetWidth / 2);
    // offsetWidth/Height round; rounding down can make the copy wrap or get clipped by a fraction
    const { width, height } = container.getBoundingClientRect();
    const fullWidth = roundUp ? Math.ceil(width) : container.offsetWidth;
    const fullHeight = roundUp ? Math.ceil(height) : container.offsetHeight;
    container.style.setProperty('--cta-full-width', `${fullWidth}px`);
    container.style.setProperty('--cta-action-offset', `${actionOffset}px`);
    container.style.setProperty('--cta-full-height', `${fullHeight}px`);
    container.classList.remove('measuring');
  };
  requestAnimationFrame(() => measure());
  mobileQuery.addEventListener('change', measure);
  return measure;
}

// Sizes measured once can go stale (late web fonts, CTA labels settling, window resize):
// re-measure whenever the content's intrinsic size or the viewport changes.
function remeasureOnResize(measure, elements) {
  let frame;
  const schedule = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(measure);
  };
  const observer = new ResizeObserver(schedule);
  elements.forEach((element) => observer.observe(element));
  window.addEventListener('resize', schedule);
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

function revealCta(ctaEl) {
  const [, revealTrigger] = document.querySelectorAll('main > .section:not(:has(.floating-cta))');
  if (!revealTrigger) return;
  const initialMerchSection = getMerchSection();
  const hideTrigger = initialMerchSection || document.querySelector('footer');

  let isPastIntro = false;
  let isAtOutro = false;

  const hasKeyboardFocus = () => {
    const { activeElement } = document;
    return ctaEl.contains(activeElement) && activeElement.matches(':focus-visible');
  };
  const update = () => {
    if (hasKeyboardFocus()) return;
    ctaEl.classList.remove('disable-animation');
    ctaEl.classList.toggle('active', !ctaEl.classList.contains('dismissed') && isPastIntro && !isAtOutro);
  };

  // Root spans everything above the viewport's top edge, so the trigger intersects
  // once its top scrolls past y=0. Robust to an overlaid/pinned first section.
  const introObserver = new IntersectionObserver(
    ([entry]) => {
      isPastIntro = entry.isIntersecting;
      update();
    },
    { threshold: 0, rootMargin: '10000% 0px -75% 0px' },
  );
  introObserver.observe(revealTrigger);

  const outroObserver = new IntersectionObserver(
    ([entry]) => {
      isAtOutro = entry.isIntersecting;
      update();
    },
    { threshold: 0, rootMargin: '-25% 0px 25% 0px' },
  );
  if (hideTrigger) outroObserver.observe(hideTrigger);

  ctaEl.addEventListener('focusin', () => {
    if (!isAtOutro || !hasKeyboardFocus()) return;
    ctaEl.classList.add('disable-animation');
  });
  ctaEl.addEventListener('focusout', ({ relatedTarget }) => {
    if (!ctaEl.contains(relatedTarget)) update();
  });

  if (initialMerchSection) return;

  let retargeted = false;
  const retargetOutro = () => {
    if (retargeted) return;
    const merchSection = getMerchSection();
    if (!merchSection) return;
    retargeted = true;
    moveFloatingSection(ctaEl);
    if (hideTrigger) outroObserver.unobserve(hideTrigger);
    outroObserver.observe(merchSection);
  };

  document.addEventListener(MILO_EVENTS.DEFERRED, retargetOutro);
  window.milo?.deferredPromise?.then(retargetOutro);
}

function federateIcon(img) {
  if (!img) return;
  const relativeSrc = img.getAttribute('src');
  if (relativeSrc?.startsWith('/')) img.src = getFederatedUrl(relativeSrc);
}

function decorateBanner(cell) {
  decorateBlockText(cell, { heading: '6', body: 'sm' });
  normalizeMasFieldText(cell, 'sm');

  const ctaRows = cell.querySelectorAll(':scope > :is(.action-area, :has(mas-field[field^="ctas"]))');
  const ctas = createTag('div', { class: 'floating-cta-ctas' }, [...ctaRows]);

  const iconRows = [...cell.querySelectorAll(':scope > p:not([class]):has(img)')];
  const iconImgs = iconRows.flatMap((row) => [...row.querySelectorAll('img')]);
  iconImgs.forEach((img) => {
    federateIcon(img);
    img.alt = '';
  });
  iconRows.forEach((row) => row.remove());

  const copy = createTag('div', { class: 'floating-cta-copy' }, [...cell.children]);

  const lockup = [copy];
  if (iconImgs.length) {
    const iconsEl = createTag('div', { class: 'floating-cta-icons' });
    iconsEl.append(...iconImgs.map((img) => img.closest('picture') || img));
    lockup.unshift(iconsEl);
  }

  const label = copy.querySelector('h1, h2, h3, h4, h5, h6, strong')?.textContent.trim();
  const close = createTag('button', { type: 'button', class: 'floating-cta-close', 'aria-label': 'Close Promotional Banner' }, CLOSE_ICON);
  return { lockup, actions: [ctas, close], close, label, sizedElements: [copy, ctas] };
}

function addDismiss(close, ctaContainer) {
  close.addEventListener('click', () => {
    ctaContainer.classList.add('dismissed');
    ctaContainer.classList.remove('active', 'disable-animation');
    ctaContainer.inert = true;
  });
}

function decorateFloatingBanner(el) {
  const cell = el.querySelector(':scope > div > div');
  if (!cell) return;
  const { lockup, actions, close, label, sizedElements } = decorateBanner(cell);
  const ctaContainer = createTag('div', { class: 'promo-cta', role: 'region', 'aria-label': label || 'Promotional Banner' });
  addDismiss(close, ctaContainer);
  moveFloatingSection(el);
  const measure = decorateCta(ctaContainer, lockup, actions, { roundUp: true });
  remeasureOnResize(measure, sizedElements);
  revealCta(ctaContainer);
  el.replaceChildren(ctaContainer);
}

export default async function init(el) {
  const contentDiv = el.querySelector('div > div');
  if (!contentDiv) return;

  if (el.classList.contains('floating-banner')) {
    decorateFloatingBanner(el);
    return;
  }

  const [prefixPara, linkPara] = contentDiv.querySelectorAll('p');
  if (!linkPara) return;

  const lockup = [];

  const img = prefixPara?.querySelector('img');
  federateIcon(img);
  if (img) lockup.push(img);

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
  revealCta(ctaContainer);
  el.replaceChildren(ctaContainer);
}
