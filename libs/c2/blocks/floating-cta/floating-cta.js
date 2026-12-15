import { createTag, getFederatedUrl, MILO_EVENTS } from '../../../utils/utils.js';
import { decorateBlockText, decorateButtons, normalizeMasFieldText } from '../../../utils/decorate.js';
import icons from '../../assets/icons.js';

const mobileQuery = window.matchMedia('(width < 768px)');
const ABOVE_TRIGGER_LINE = '10000% 0px -75% 0px';
const BELOW_TRIGGER_LINE = '-25% 0px 25% 0px';
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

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

function decorateCta(container, lockupItems, action) {
  const lockup = createTag('div', { class: 'floating-cta-lockup' }, lockupItems);
  const arrow = createTag('span', { class: 'icon-button', 'aria-hidden': 'true' }, icons.arrowRightWhite);
  const actions = createTag('div', { class: 'floating-cta-actions' }, action || arrow);
  const content = createTag('div', { class: 'floating-cta-content' }, [lockup, actions]);
  container.replaceChildren(content);

  const measure = () => {
    if (mobileQuery.matches) return;
    container.classList.add('measuring');
    const actionOffset = container.clientWidth / 2 - (actions.offsetLeft + actions.offsetWidth / 2);
    // Round up: being a fraction of a pixel short can wrap or clip the copy
    const { width, height } = container.getBoundingClientRect();
    container.style.setProperty('--cta-full-width', `${Math.ceil(width)}px`);
    container.style.setProperty('--cta-action-offset', `${actionOffset}px`);
    container.style.setProperty('--cta-full-height', `${Math.ceil(height)}px`);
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
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    window.removeEventListener('resize', schedule);
    mobileQuery.removeEventListener('change', measure);
  };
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
  const [firstSection, ...laterSections] = document.querySelectorAll('main > .section:not(:has(.floating-cta))');
  if (!firstSection) return;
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

  // Past the intro once any later section's top has crossed the 25% line (robust to a pinned or
  // overlaid first section; hidden sections never intersect, so they simply never count).
  // Without later sections, fall back to the original rule: the first section has scrolled out.
  const useFallback = !laterSections.length;
  const passedSections = new Set();
  const introObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach(({ target, isIntersecting }) => {
        if (useFallback ? !isIntersecting : isIntersecting) passedSections.add(target);
        else passedSections.delete(target);
      });
      isPastIntro = passedSections.size > 0;
      update();
    },
    { threshold: 0, rootMargin: useFallback ? BELOW_TRIGGER_LINE : ABOVE_TRIGGER_LINE },
  );
  const introTargets = useFallback ? [firstSection] : laterSections;
  introTargets.forEach((section) => introObserver.observe(section));

  const outroObserver = new IntersectionObserver(
    (entries) => {
      isAtOutro = entries.at(-1).isIntersecting;
      update();
    },
    { threshold: 0, rootMargin: BELOW_TRIGGER_LINE },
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

  const heading = copy.querySelector('h1, h2, h3, h4, h5, h6');
  const close = createTag('button', { type: 'button', class: 'floating-cta-close', 'aria-label': 'Close Promotional Banner' }, icons.close);
  return { lockup, actions: [ctas, close], close, heading, sizedElements: [copy, ctas] };
}

// Named by its heading via aria-labelledby, so the name follows a M@S heading that resolves late.
function regionLabel(heading) {
  if (!heading) return { 'aria-label': 'Promotional Banner' };
  heading.id ||= `floating-cta-heading-${Math.random().toString(36).slice(2, 9)}`;
  return { 'aria-labelledby': heading.id };
}

// Keyboard users would otherwise land on <body> once the banner becomes inert.
function focusNextAfter(el) {
  const range = document.createRange();
  range.setStartAfter(el);
  const next = [...document.querySelectorAll(FOCUSABLE)].find((candidate) => !el.contains(candidate)
    && range.comparePoint(candidate, 0) >= 0
    && candidate.checkVisibility?.() !== false);
  next?.focus({ preventScroll: true });
}

function addDismiss(close, ctaContainer, onDismiss) {
  close.addEventListener('click', () => {
    const byKeyboard = close.matches(':focus-visible');
    ctaContainer.classList.add('dismissed');
    ctaContainer.classList.remove('active', 'disable-animation');
    if (byKeyboard) focusNextAfter(ctaContainer);
    ctaContainer.inert = true;
    onDismiss();
  });
}

function decorateFloatingBanner(el) {
  const cell = el.querySelector(':scope > div > div');
  if (!cell) return;
  const { lockup, actions, close, heading, sizedElements } = decorateBanner(cell);
  const ctaContainer = createTag('div', { class: 'promo-cta', role: 'region', ...regionLabel(heading) });
  moveFloatingSection(el);
  const measure = decorateCta(ctaContainer, lockup, actions);
  const stopRemeasuring = remeasureOnResize(measure, sizedElements);
  addDismiss(close, ctaContainer, stopRemeasuring);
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
