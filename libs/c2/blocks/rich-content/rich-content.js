import { decorateBlockText, decorateViewportContent, normalizeMasFieldText } from '../../../utils/decorate.js';
import { createTag, getFederatedUrl } from '../../../utils/utils.js';

const HERO_OVERLAY_PROP = '--rc-hero-overlay';
const NAV_HEIGHT_PROP = '--rc-nav-height';
const PROMO_BAR_HEIGHT_PROP = '--feds-promo-bar-height';

// Keeps --feds-promo-bar-height, promo landmark semantics, and header's
// .feds-promo-showing state synced to the resolved Section 0 promo bar so
// sticky GNav and fixed popups sit flush at every breakpoint and copy length.
function syncPromoBarHeight(el) {
  if (!el.matches('main > .section:first-child > .rich-content.promo-placeholder')) return;
  const root = document.documentElement;
  const setPromoShowing = (showing) => {
    document.querySelector('header.global-navigation')
      ?.classList.toggle('feds-promo-showing', showing);
  };
  const syncSemantics = (resolved) => {
    if (resolved) {
      if (!el.hasAttribute('role')) el.setAttribute('role', 'region');
      if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', 'Promotion');
      if (!el.hasAttribute('daa-lh')) el.setAttribute('daa-lh', 'promo-bar');
    } else {
      el.removeAttribute('role');
      el.removeAttribute('aria-label');
    }
  };
  const update = () => {
    const resolved = el.classList.contains('promo-resolved');
    syncSemantics(resolved);
    if (!resolved) {
      root.style.removeProperty(PROMO_BAR_HEIGHT_PROP);
      setPromoShowing(false);
      return;
    }
    const height = Math.round(el.getBoundingClientRect().height);
    if (height > 0) root.style.setProperty(PROMO_BAR_HEIGHT_PROP, `${height}px`);
  };
  const io = new IntersectionObserver(([entry]) => {
    setPromoShowing(entry.isIntersecting && el.classList.contains('promo-resolved'));
  });
  const ro = new ResizeObserver(() => {
    if (!el.isConnected) {
      root.style.removeProperty(PROMO_BAR_HEIGHT_PROP);
      setPromoShowing(false);
      ro.disconnect();
      io.disconnect();
      return;
    }
    update();
  });
  update();
  ro.observe(el);
  io.observe(el);
}

// Lets focused links clear the sticky header when tabbing back into the section.
async function initNavHeight(el) {
  const section = el.closest('.section');
  const header = document.querySelector('header');
  if (!section || !header) return;
  const { getGnavHeight } = await import('../../../blocks/global-navigation/utilities/utilities.js');
  const observer = new ResizeObserver(() => {
    if (!section.isConnected) {
      observer.disconnect();
      return;
    }
    try {
      section.style.setProperty(NAV_HEIGHT_PROP, `${getGnavHeight()}px`);
    } catch {
      // Local nav not in the DOM yet; the header resize will retry.
    }
  });
  observer.observe(header);
  // getGnavHeight() also counts the promo, which sits outside the header.
  const promo = document.querySelector('.feds-promo-aside-wrapper');
  if (promo) observer.observe(promo);
}

function hangOpeningQuote(header) {
  if (!header || header.querySelector('mas-field')) return;
  const openingQuotes = /^(\p{Pi}|["„‚「『｢﹁﹃＂⹂])/u;
  const match = header.textContent.match(openingQuotes);
  if (!match) return;
  const quote = match[1];
  header.textContent = header.textContent.slice(1);
  const span = createTag('span', { class: 'opening-quote' }, quote);
  header.prepend(span);
}

function decorateMasText(el) {
  decorateBlockText(el);
  const bodyClass = [...(el.querySelector(':scope > [class*="body-"]')?.classList ?? [])]
    .find((cls) => cls.startsWith('body-'));
  normalizeMasFieldText(el, bodyClass?.slice(5) ?? 'md');
}

function decorateText(el) {
  decorateMasText(el);
  const firstText = el?.querySelector('h1, h2, h3, h4, h5, h6, p');
  hangOpeningQuote(firstText);
}

function promoteParagraphHeading(content, headingSize = '2', skipFirst = false) {
  if (!content || content.querySelector('h1, h2, h3, h4, h5, h6')) return;
  const ps = [...content.querySelectorAll('p, div[class*="body-"]')]
    .filter((paragraph) => !paragraph.closest('mas-field'));
  const target = skipFirst ? ps[1] : ps[0];
  if (!target) return;
  const bodyClass = [...target.classList].find((c) => c.startsWith('body-'));
  if (bodyClass) target.classList.replace(bodyClass, `heading-${headingSize}`);
}

function isJumpLinkRow(el) {
  return [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent.includes('|'));
}

function getSectionHash(anchor) {
  const id = anchor.hash?.split('#')[1];
  return id ? `#${id}` : '';
}

function getJumpTarget(hash) {
  if (!hash) return null;
  let id;
  try {
    id = decodeURIComponent(hash.slice(1));
  } catch {
    return null;
  }
  const target = document.getElementById(id);
  return target?.classList.contains('dialog-modal') ? null : target;
}

// Scroll to the resolved element, not the hash: scrollToHashedElement skips
// IDs with `=` or ones that aren't valid selectors (e.g. `#2024-plans`).
async function scrollToJumpTarget(target) {
  let navHeight;
  try {
    const { getGnavHeight } = await import('../../../blocks/global-navigation/utilities/utilities.js');
    navHeight = getGnavHeight();
  } catch {
    navHeight = document.querySelector('header')?.offsetHeight || 0;
  }
  const top = target.getBoundingClientRect().top + window.scrollY - navHeight;
  window.scrollTo({ top, behavior: 'smooth' });
}

const isVisible = (el) => (el.checkVisibility
  ? el.checkVisibility({ visibilityProperty: true })
  : el.getClientRects().length > 0);

// Focus the first visible heading so screen readers announce only the title;
// hidden headings (viewport variants, visibility:hidden) can't take focus.
function focusJumpTarget(target) {
  const el = [...target.querySelectorAll('h1, h2, h3, h4, h5, h6')].find(isVisible) ?? target;
  if (!el.hasAttribute('tabindex')) {
    el.setAttribute('tabindex', '-1');
    el.addEventListener('blur', () => el.removeAttribute('tabindex'), { once: true });
  }
  el.focus({ preventScroll: true });
}

function decorateJumpLinks(content, foreground) {
  const jumpRow = [...content?.querySelectorAll(':is(p, div):has(a)') ?? []].find(isJumpLinkRow);
  if (!jumpRow) return;

  const anchors = [...jumpRow.querySelectorAll('a')];
  const nav = createTag('nav', { class: 'jump-links', 'aria-label': 'Jump to section' });
  const list = createTag('ul');

  anchors.forEach((anchor) => {
    const badge = createTag('span', { class: 'jump-link-badge' });
    const label = createTag('span', { class: 'jump-link-label heading-5' }, anchor.textContent.trim());
    anchor.textContent = '';
    anchor.classList.add('jump-link-anchor');
    anchor.append(badge, label);
    anchor.addEventListener('click', (e) => {
      e.preventDefault();
      const hash = getSectionHash(anchor);
      const target = getJumpTarget(hash);
      if (!target) return;
      if (window.lenis?.scrollTo) {
        const offset = -(document.querySelector('.global-navigation')?.offsetHeight || 0);
        window.lenis.scrollTo(target, { offset, force: true });
      } else {
        scrollToJumpTarget(target);
      }
      focusJumpTarget(target);
    });
    list.append(createTag('li', {}, anchor));
  });

  nav.append(list);

  jumpRow.remove();
  foreground.append(nav);
}

const SPACING_CLASS_RE = /^spacing-[a-z0-9]+(-static)?(-top|-bottom)?$/;

function applyMediaSpacing(root) {
  const spacingClasses = [...root.classList].filter((cls) => SPACING_CLASS_RE.test(cls));
  if (!spacingClasses.length) return;

  const authorsTop = spacingClasses.some((cls) => !cls.endsWith('-bottom'));
  const authorsBottom = spacingClasses.some((cls) => !cls.endsWith('-top'));

  const probe = createTag('div', { class: spacingClasses.join(' '), style: 'position:absolute;visibility:hidden' });
  root.append(probe);
  const { paddingTop, paddingBottom } = getComputedStyle(probe);
  probe.remove();

  if (authorsTop) root.style.setProperty('--rc-media-spacing-top', paddingTop);
  if (authorsBottom) root.style.setProperty('--rc-media-spacing-bottom', paddingBottom);
}

const MEDIA_SELECTOR = 'picture, video, .video-container, a[href*=".mp4"]';

function isMediaCell(cell) {
  if (!cell) return false;
  if (cell.querySelector(MEDIA_SELECTOR)) return true;
  return !!cell.querySelector('img')
    && !cell.querySelector('.action-area, a.con-button, .con-button');
}

function hasCellContent(cell) {
  return !!(cell?.textContent?.trim() || cell?.children.length);
}

function decorateMediaVariant(container) {
  const rows = [...container.children];
  if (!rows.length) return;

  const cells = rows.flatMap((row) => [...row.children]);
  let mediaCell = cells.find(isMediaCell);
  let ctaCell = cells.find((cell) => cell !== mediaCell && hasCellContent(cell)) || null;

  if (!mediaCell) {
    const [firstCell, secondCell] = [...(rows[0]?.children ?? [])];
    ctaCell = firstCell ?? null;
    mediaCell = secondCell ?? null;
  }

  if (hasCellContent(mediaCell)) {
    mediaCell.classList.add('media-cell');
    container.append(mediaCell);
  } else {
    mediaCell?.remove();
  }

  if (ctaCell && ctaCell !== mediaCell && hasCellContent(ctaCell)) {
    decorateMasText(ctaCell);
    ctaCell.classList.add('cta-area');
    container.append(ctaCell);
  }

  rows.forEach((row) => row.remove());
  container.querySelector('.action-area')?.classList.add('dark');
  container.querySelector('.con-button.blue')?.classList.replace('blue', 'fill');
}

function decorate(block, root = block) {
  if (root.classList.contains('media')) {
    applyMediaSpacing(root);
    decorateMediaVariant(block);
    return;
  }

  const foreground = block.children[0];
  const content = foreground?.children[0];
  content?.classList.add('content');
  foreground?.classList.add('foreground');
  decorateText(content);

  const bgCell = foreground?.children[1];
  if (bgCell && !bgCell.querySelector('picture, img') && bgCell.textContent.trim()) {
    bgCell.classList.add('hero-overlay-source');
  }

  const isJumpLink = root.classList.contains('jump-link');
  promoteParagraphHeading(content, '2', isJumpLink);
  const firstP = content?.querySelector('p:has(picture, img)');
  const iconImg = firstP?.querySelector('img[src]');

  if (iconImg) iconImg.src = getFederatedUrl(iconImg.getAttribute('src'));

  const bodyClass = firstP && [...firstP.classList].find((c) => c.startsWith('body-'));
  if (bodyClass) firstP.classList.replace(bodyClass, 'eyebrow');
  if (!isJumpLink) return;
  decorateJumpLinks(content, foreground);
}

function applyHeroOverlay(el) {
  const section = el.closest('.section');
  if (!section) return;
  const source = el.querySelector('.hero-overlay-source');
  if (source) section.style.setProperty(HERO_OVERLAY_PROP, source.textContent.trim());
  else section.style.removeProperty(HERO_OVERLAY_PROP);
}

export default function init(el) {
  const viewports = decorateViewportContent(el, decorate);

  if (el.classList.contains('media') && [...el.classList].some((cls) => SPACING_CLASS_RE.test(cls))) {
    import('../../../utils/action.js').then(({ debounce }) => {
      window.addEventListener('resize', debounce(() => applyMediaSpacing(el)));
    });
  }

  applyHeroOverlay(el);
  if (el.classList.contains('promo-placeholder')) syncPromoBarHeight(el);
  if (el.classList.contains('merch-moment')) initNavHeight(el);
  if (viewports.hasViewportVariations) {
    const observer = new MutationObserver(() => applyHeroOverlay(el));
    observer.observe(el, { childList: true });
  }
}
