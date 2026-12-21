import { decorateBlockText, decorateViewportContent, normalizeMasFieldText } from '../../../utils/decorate.js';
import { createTag, getFederatedUrl, getMetadata } from '../../../utils/utils.js';

const HERO_OVERLAY_PROP = '--rc-hero-overlay';
const NAV_HEIGHT_PROP = '--rc-nav-height';
const PROMO_BAR_HEIGHT_PROP = '--feds-promo-bar-height';
const PROMO_BG_PROP = '--rc-promo-bg';
const TOP_PROMO_SELECTOR = [
  'main > .section:first-child > .rich-content.promo-placeholder',
  'main > .section:first-child > div > .fragment > .section > .rich-content.promo-placeholder',
].join(', ');

function isValidCssColor(value) {
  if (!value || /[\n;{}]/.test(value)) return false;
  if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function') {
    return CSS.supports('background-color', value);
  }
  return /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value);
}

function getPromoVariant(root) {
  if (root.classList.contains('maximized-release')) return 'maximized-release';
  if (root.classList.contains('maximized')) return 'maximized';
  return 'minimized';
}

function getTopPromoSection(el) {
  return el.closest('main > .section:first-child');
}

function extractPromoBgColor(block, root) {
  const rows = [...block.children];
  // Support gnav-promo 2-row authoring: Row 0 = single cell with bg color hex, Row 1 = content.
  if (rows.length >= 2 && rows[0].children.length === 1 && !rows[0].querySelector('picture, img, a, mas-field')) {
    const colorText = rows[0].textContent.trim();
    if (!colorText || isValidCssColor(colorText)) {
      if (colorText) root.dataset.promoBg = colorText;
      rows[0].remove();
      return;
    }
  }
  const secondCell = block.children[0]?.children[1];
  if (secondCell && !secondCell.querySelector('picture, img, a, mas-field')) {
    const colorText = secondCell.textContent.trim();
    if (isValidCssColor(colorText)) {
      root.dataset.promoBg = colorText;
      secondCell.remove();
    }
  }
}

function hoistPromoMnemonics(container, targetRow) {
  if (!container) return;
  const mnemonics = [...container.querySelectorAll('mas-mnemonic')].filter(
    (m) => !m.closest('.promo-bar-icon, .promo-bar-icons, .promo-icon-cdt'),
  );
  if (!mnemonics.length) return;

  const destination = targetRow ?? container;
  const existing = destination.querySelector(':scope > .promo-bar-icon, :scope > .promo-bar-icons');
  existing?.remove();

  if (mnemonics.length === 1) {
    const [mnemonic] = mnemonics;
    mnemonic.classList.add('promo-bar-icon');
    destination.prepend(mnemonic);
    return;
  }

  const group = createTag('div', { class: 'promo-bar-icons' });
  mnemonics.forEach((m) => {
    m.classList.add('promo-bar-icon');
    group.append(m);
  });
  destination.prepend(group);
}

function isIconOnlyElement(node) {
  if (node.matches('mas-mnemonic, .promo-bar-icon, .promo-bar-icons')) return true;
  if (node.tagName !== 'P') return false;
  if (node.textContent.trim()) return false;
  return !!node.querySelector('picture, img, svg');
}

function decoratePromoMaximized(foreground, content, decorateCell) {
  const secondCell = foreground.children[1];
  const hasTwoColumns = !!secondCell && secondCell !== content;
  const left = createTag('div', { class: 'promo-bar-left' });
  const right = createTag('div', { class: 'promo-bar-right' });
  const productRow = createTag('div', { class: 'promo-product-row' });

  if (hasTwoColumns) {
    decorateCell(secondCell);
    const leftNodes = [...content.children];
    const iconNode = leftNodes.find(isIconOnlyElement);
    const productNode = leftNodes.find((n) => n !== iconNode && n.matches('h5, .eyebrow'));
    const headlineNode = leftNodes.find(
      (n) => n !== iconNode && n !== productNode && n.matches('h1, h2, h3, h4, p, div[class*="heading-"], div[class*="body-"]'),
    );
    if (iconNode) {
      iconNode.classList.add('promo-bar-icon');
      productRow.append(iconNode);
    }
    if (productNode) {
      productNode.classList.add('promo-bar-product');
      productRow.append(productNode);
    }
    if (productRow.children.length || content.querySelector('mas-field')) left.append(productRow);
    if (headlineNode) {
      headlineNode.classList.add('promo-bar-headline');
      left.append(headlineNode);
    }
    leftNodes.filter((n) => n !== iconNode && n !== productNode && n !== headlineNode)
      .forEach((n) => left.append(n));

    [...secondCell.children].forEach((n) => {
      if (n.matches('.action-area')) right.append(n);
      else if (n.querySelector('a.con-button, a.accent')) {
        n.classList.add('action-area');
        right.append(n);
      } else {
        n.classList.add('promo-bar-body');
        right.append(n);
      }
    });
    secondCell.remove();
  } else {
    const nodes = [...content.children];
    const iconNode = nodes.find(isIconOnlyElement);
    const productNode = nodes.find((n) => n !== iconNode && n.matches('h5, .eyebrow'));
    const ctaNodes = nodes.filter(
      (n) => n.matches('.action-area') || (n.querySelector('a.con-button, a.accent') && !n.matches('h1, h2, h3, h4, h5, h6')),
    );
    const textNodes = nodes.filter(
      (n) => n !== iconNode && n !== productNode && !ctaNodes.includes(n),
    );
    const headlineNode = textNodes.find((n) => n.matches('h1, h2, h3, h4, h6, [class*="heading-"]'))
      ?? textNodes.find((n) => n.querySelector('strong'))
      ?? textNodes[0];
    const bodyNodes = textNodes.filter((n) => n !== headlineNode);

    if (iconNode) {
      iconNode.classList.add('promo-bar-icon');
      productRow.append(iconNode);
    }
    if (productNode) {
      productNode.classList.add('promo-bar-product');
      productRow.append(productNode);
    }
    if (productRow.children.length || content.querySelector('mas-field')) left.append(productRow);
    if (headlineNode) {
      headlineNode.classList.add('promo-bar-headline');
      left.append(headlineNode);
    }
    bodyNodes.forEach((n) => {
      n.classList.add('promo-bar-body');
      right.append(n);
    });
    ctaNodes.forEach((n) => {
      n.classList.add('action-area');
      right.append(n);
    });
  }

  content.replaceChildren(left, right);
  hoistPromoMnemonics(left, productRow);
}

function decoratePromoMaximizedRelease(foreground, content) {
  const secondCell = foreground.children[1];
  let bgPicture = secondCell?.querySelector('picture') ?? null;
  if (secondCell && bgPicture) {
    secondCell.remove();
  } else {
    const pictures = [...content.querySelectorAll('picture')];
    if (pictures.length >= 2) {
      bgPicture = pictures[pictures.length - 1];
      const picParent = bgPicture.parentElement;
      if (picParent?.tagName === 'P' && !picParent.textContent.trim()) picParent.remove();
    } else if (pictures.length === 1 && !content.querySelector(':scope > p:first-child picture')) {
      [bgPicture] = pictures;
      const picParent = bgPicture.parentElement;
      if (picParent?.tagName === 'P' && !picParent.textContent.trim()) picParent.remove();
    }
  }

  const column = createTag('div', { class: 'promo-bar-column' });
  const productRow = createTag('div', { class: 'promo-product-row' });
  const nodes = [...content.children];
  const iconNode = nodes.find(isIconOnlyElement);
  const productNode = nodes.find((n) => n !== iconNode && n.matches('h5, .eyebrow'));
  const ctaNodes = nodes.filter(
    (n) => n.matches('.action-area') || (n.querySelector('a.con-button, a.accent') && !n.matches('h1, h2, h3, h4, h5, h6')),
  );
  const textNodes = nodes.filter(
    (n) => n !== iconNode && n !== productNode && !ctaNodes.includes(n),
  );
  const headlineNode = textNodes.find((n) => n.matches('h1, h2, h3, h4, h6, [class*="heading-"]'))
    ?? textNodes.find((n) => n.querySelector('strong'))
    ?? textNodes[0];
  const bodyNodes = textNodes.filter((n) => n !== headlineNode);

  if (iconNode) {
    iconNode.classList.add('promo-bar-icon');
    productRow.append(iconNode);
  }
  if (productNode) {
    productNode.classList.add('promo-bar-product');
    productRow.append(productNode);
  }
  if (productRow.children.length || content.querySelector('mas-field')) column.append(productRow);
  if (headlineNode) {
    headlineNode.classList.add('promo-bar-headline');
    column.append(headlineNode);
  }
  bodyNodes.forEach((n) => {
    n.classList.add('promo-bar-body');
    column.append(n);
  });
  ctaNodes.forEach((n) => {
    n.classList.add('action-area');
    column.append(n);
  });

  hoistPromoMnemonics(column, productRow);
  content.remove();
  foreground.append(column);
  if (bgPicture) {
    bgPicture.classList.add('promo-bar-bg');
    foreground.append(bgPicture);
  }
}

function isCountdownRangeActiveOrUpcoming(raw) {
  const parts = raw?.split(',');
  if (parts?.length !== 2) return false;
  const endTrim = parts[1].trim();
  const normalizedEnd = endTrim.length === 10 ? `${endTrim}T00:00:00` : endTrim;
  const endMs = Date.parse(normalizedEnd);
  return !Number.isNaN(endMs) && Date.now() <= endMs;
}

function reservePromoCountdownSlot(el, range) {
  if (!isCountdownRangeActiveOrUpcoming(range)) return;
  el.classList.add('has-promo-cdt');
  const isMaximized = el.classList.contains('maximized') || el.classList.contains('maximized-release');
  if (isMaximized) return;
  const content = el.querySelector('.foreground .content');
  if (!content || content.querySelector(':scope > .promo-cdt-slot, :scope > .promo-icon-cdt')) return;
  const hasIcon = !!content.querySelector(
    ':scope > .promo-bar-icon, :scope > .promo-bar-icons, :scope > mas-mnemonic, :scope > p:is(.eyebrow, :has(> picture:only-child, > img:only-child))',
  );
  if (hasIcon) return;
  const slot = createTag('div', { class: 'promo-cdt-slot', 'aria-hidden': 'true' });
  content.prepend(slot);
}

function mountPromoCountdown(el, stopRef) {
  const range = el.dataset.promoCountdown || getMetadata('gnav-promo-countdown');
  if (!range || el.querySelector('.promo-cdt') || stopRef.pending) return;
  reservePromoCountdownSlot(el, range);
  stopRef.pending = true;
  import('./promo-countdown.js')
    .then(({ default: initPromoCountdown }) => {
      stopRef.pending = false;
      if (!el.isConnected || !el.classList.contains('promo-resolved')) return;
      stopRef.stop = initPromoCountdown(el, range);
    })
    .catch(() => { stopRef.pending = false; });
}

// Keeps --feds-promo-bar-height, custom --rc-promo-bg, landmark semantics,
// header's .feds-promo-showing state, and header's scroll threshold synced to
// the resolved Section 0 promo bar across all variants and breakpoints.
function syncPromoBarHeight(el) {
  if (!el.matches(TOP_PROMO_SELECTOR)) return;
  const root = document.documentElement;
  const section = getTopPromoSection(el);
  const cdtState = { stop: null, pending: false };
  let scrollRafId = null;

  const getHeader = () => document.querySelector('header.global-navigation');
  const setPromoShowing = (showing) => {
    getHeader()?.classList.toggle('feds-promo-showing', showing);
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
  const syncBgColor = (resolved) => {
    const bg = el.dataset.promoBg;
    if (resolved && bg) {
      el.style.setProperty(PROMO_BG_PROP, bg);
      section?.style.setProperty(PROMO_BG_PROP, bg);
    } else {
      el.style.removeProperty(PROMO_BG_PROP);
      section?.style.removeProperty(PROMO_BG_PROP);
    }
  };
  // Mirrors federal/Main.ts:757-781 so header.feds-header-scrolled engages
  // once window.scrollY passes the actual promo height instead of 20px.
  const syncHeaderScrolled = () => {
    if (!el.classList.contains('promo-resolved')) return;
    const header = getHeader();
    if (!header || header.querySelector('#feds-menu-wrapper.is-open')) return;
    const threshold = el.getBoundingClientRect().height;
    if (threshold <= 0) return;
    const shouldBeScrolled = window.scrollY > threshold;
    if (header.classList.contains('feds-header-scrolled') !== shouldBeScrolled) {
      header.classList.toggle('feds-header-scrolled', shouldBeScrolled);
    }
  };
  const update = () => {
    const resolved = el.classList.contains('promo-resolved');
    syncSemantics(resolved);
    syncBgColor(resolved);
    if (!resolved) {
      root.style.removeProperty(PROMO_BAR_HEIGHT_PROP);
      setPromoShowing(false);
      return;
    }
    mountPromoCountdown(el, cdtState);
    const height = Math.round(el.getBoundingClientRect().height);
    if (height > 0) root.style.setProperty(PROMO_BAR_HEIGHT_PROP, `${height}px`);
    syncHeaderScrolled();
  };

  const onScroll = () => {
    if (scrollRafId !== null) return;
    scrollRafId = requestAnimationFrame(() => {
      scrollRafId = null;
      syncHeaderScrolled();
    });
  };
  const onMasReady = () => {
    // Defer hoisting until after document-level mas:ready listeners (such as
    // watchMasFieldMnemonics in merch.js) have inspected the resolved mas-field.
    queueMicrotask(() => {
      const variant = getPromoVariant(el);
      if (variant === 'minimized') {
        hoistPromoMnemonics(el.querySelector('.foreground .content'));
      } else {
        hoistPromoMnemonics(
          el.querySelector('.promo-bar-left, .promo-bar-column'),
          el.querySelector('.promo-product-row'),
        );
      }
      update();
    });
  };
  const reconcileCountdown = () => {
    cdtState.stop?.();
    cdtState.stop = null;
    if (el.isConnected && el.classList.contains('promo-resolved')) {
      mountPromoCountdown(el, cdtState);
    }
  };

  const io = new IntersectionObserver(([entry]) => {
    setPromoShowing(entry.isIntersecting && el.classList.contains('promo-resolved'));
  });
  let ro = null;
  let headerObserver = null;
  let disconnectObserver = null;
  let viewportObserver = null;

  const cleanup = () => {
    cdtState.stop?.();
    cdtState.stop = null;
    root.style.removeProperty(PROMO_BAR_HEIGHT_PROP);
    el.style.removeProperty(PROMO_BG_PROP);
    section?.style.removeProperty(PROMO_BG_PROP);
    setPromoShowing(false);
    window.removeEventListener('scroll', onScroll);
    el.removeEventListener('mas:ready', onMasReady);
    if (scrollRafId !== null) cancelAnimationFrame(scrollRafId);
    ro?.disconnect();
    io.disconnect();
    headerObserver?.disconnect();
    disconnectObserver?.disconnect();
    viewportObserver?.disconnect();
  };

  ro = new ResizeObserver(() => {
    if (!el.isConnected) {
      cleanup();
      return;
    }
    update();
  });

  const header = getHeader();
  if (header) {
    headerObserver = new MutationObserver(syncHeaderScrolled);
    headerObserver.observe(header, { attributes: true, attributeFilter: ['class'] });
  }
  if (el.parentElement) {
    disconnectObserver = new MutationObserver(() => {
      if (!el.isConnected) cleanup();
    });
    disconnectObserver.observe(section ?? el.parentElement, { childList: true, subtree: true });
  }
  viewportObserver = new MutationObserver((mutations) => {
    const swapped = mutations.some((m) => [...m.addedNodes, ...m.removedNodes]
      .some((n) => n.nodeType === 1 && n.classList.contains('foreground')));
    if (swapped) reconcileCountdown();
  });
  viewportObserver.observe(el, { childList: true });

  window.addEventListener('scroll', onScroll, { passive: true });
  el.addEventListener('mas:ready', onMasReady);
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

  const isTopPromo = root.matches(TOP_PROMO_SELECTOR);
  if (isTopPromo) extractPromoBgColor(block, root);

  const foreground = block.children[0];
  const content = foreground?.children[0];
  content?.classList.add('content');
  foreground?.classList.add('foreground');
  decorateText(content);

  if (isTopPromo && foreground && content) {
    const firstP = content.querySelector('p:has(picture, img)');
    const iconImg = firstP?.querySelector('img[src]');
    if (iconImg) iconImg.src = getFederatedUrl(iconImg.getAttribute('src'));

    const variant = getPromoVariant(root);
    if (variant === 'maximized') {
      decoratePromoMaximized(foreground, content, decorateText);
      return;
    }
    if (variant === 'maximized-release') {
      decoratePromoMaximizedRelease(foreground, content);
      return;
    }
    promoteParagraphHeading(content, '2', false);
    const bodyClass = firstP && [...firstP.classList].find((c) => c.startsWith('body-'));
    if (bodyClass) firstP.classList.replace(bodyClass, 'eyebrow');
    hoistPromoMnemonics(content);
    return;
  }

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
