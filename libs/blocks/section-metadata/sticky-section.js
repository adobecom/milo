import { createTag } from '../../utils/utils.js';
import { getMetadata, getDelayTime } from './section-metadata.js';
import { loadNavHeight } from '../global-navigation/utilities/nav-height.js';

function promoIntersectObserve(el, stickySectionEl, options = {}) {
  return new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (el.classList.contains('close-sticky-section')) {
        observer.unobserve(entry.target);
        return;
      }

      const { target, isIntersecting } = entry;

      const abovePromoStart = (target === stickySectionEl && isIntersecting)
        || stickySectionEl?.getBoundingClientRect().y > 0;

      if (target === document.querySelector('footer')) {
        el.classList.toggle('fill-sticky-section', isIntersecting);
      } else if (target?.classList?.contains('hide-at-intersection-start')) {
        el.classList.toggle('hide-sticky-section', isIntersecting || entry.boundingClientRect.top <= 0);
      } else if (target?.classList?.contains('hide-at-intersection-end')) {
        el.classList.toggle(
          'hide-sticky-section',
          isIntersecting || entry.boundingClientRect.top >= 0,
        );
      } else {
        el.classList.toggle('hide-sticky-section', abovePromoStart);
      }
    });
  }, options);
}

function handleStickyPromobar(section, delay) {
  const main = document.querySelector('main');
  section.classList.add('promo-sticky-section', 'hide-sticky-section');
  if (section.querySelector('.popup:is(.promobar)')) section.classList.add('popup');
  let stickySectionEl = null;
  let hasScrollControl;
  if (
    section.querySelector(':is(.promobar, .notification)')?.classList.contains('no-delay')
    || (delay && section.classList.contains('popup'))
  ) {
    hasScrollControl = true;
    section.classList.remove('hide-sticky-section');
  }
  const metadata = getMetadata(section.querySelector('.section-metadata'));

  if (!hasScrollControl && main.children[0] !== section) {
    const isStickyAfterCTA = metadata?.style?.text.includes('sticky-after-cta');

    if (isStickyAfterCTA) {
      stickySectionEl = main.children[0].querySelector('.action-area');
      stickySectionEl?.classList.add('show-sticky-section');
    } else {
      stickySectionEl = createTag('div', { class: 'section show-sticky-section' });
      section.parentElement?.insertBefore(stickySectionEl, section);
    }
  }
  const io = promoIntersectObserve(section, stickySectionEl);
  if (stickySectionEl) io.observe(stickySectionEl);
  if (section.querySelector(':is(.promobar, .notification)')) {
    io.observe(document.querySelector('footer'));
  }

  const selector = metadata?.['custom-hide']?.text?.trim();
  const targetElement = selector ? document.querySelector(selector) : null;
  let intersectionElements = {};
  if (targetElement && targetElement.parentElement) {
    const hideAtStart = createTag('div', { class: 'hide-at-intersection-start' });
    const hideAtEnd = createTag('div', { class: 'hide-at-intersection-end' });
    const parent = targetElement.parentElement;
    parent.insertBefore(hideAtStart, targetElement);
    parent.insertBefore(hideAtEnd, targetElement.nextSibling);

    io.observe(hideAtStart);
    io.observe(hideAtEnd);
    intersectionElements = { start: hideAtStart, end: hideAtEnd };
  }
  return intersectionElements;
}

export default async function handleStickySection(sticky, section) {
  const main = document.querySelector('main');
  switch (sticky) {
    case 'sticky-top': {
      const { debounce } = await import('../../utils/action.js');
      const { getGnavHeight, onGnavHeightChange } = await loadNavHeight();
      section.style.top = `${getGnavHeight()}px`;
      main.prepend(section);

      let cleanup;
      const updateTop = (height) => {
        // Closing only hides the section, so it stays connected.
        if (!section.isConnected || section.classList.contains('close-sticky-section')) {
          cleanup();
          return;
        }
        section.style.top = `${height}px`;
      };
      const onResize = debounce(() => updateTop(getGnavHeight()));
      window.addEventListener('resize', onResize);
      const unsubscribe = onGnavHeightChange(updateTop);
      cleanup = () => {
        unsubscribe();
        window.removeEventListener('resize', onResize);
      };
      break;
    }
    case 'sticky-bottom': {
      if (section.querySelector(':is(.promobar, .notification)')) {
        const metadata = getMetadata(section.querySelector('.section-metadata'));
        const delay = getDelayTime(metadata.delay?.text);
        if (delay) setTimeout(() => { handleStickyPromobar(section, delay); }, delay);
        else handleStickyPromobar(section, delay);
      }
      main.append(section);
      break;
    }
    default:
      break;
  }
}
