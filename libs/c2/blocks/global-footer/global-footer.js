/* eslint-disable no-async-promise-executor */
import {
  loadBlock,
  decorateAutoBlock,
  decorateLinksAsync,
  getMetadata,
  getConfig,
  localizeLinkAsync,
  loadStyle,
  loadScript,
  getFederatedUrl,
  getFedsPlaceholderConfig,
  customFetch,
  createTag,
  decoratePlaceholders,
} from '../../../utils/utils.js';

import {
  getExperienceName,
  fetchAndProcessPlainHtml,
  loadBaseStyles,
  yieldToMain,
  lanaLog,
  logErrorFor,
  toFragment,
  federatePictureSources,
  isDarkMode,
  loadStyles,
} from '../../../blocks/global-navigation/utilities/utilities.js';
import {
  setupFooterKeyboardNav,
  KEYBOARD_DELAY,
} from './footer-keyboard-navigation.js';

import { replaceKey } from '../../../features/placeholders.js';
import { processTrackingLabels } from '../../../martech/attributes.js';

const FOOTER_LOGO_FULL_SRC = `${getConfig().miloLibs || getConfig().codeRoot}/c2/blocks/global-footer/adobe-logo-full.svg`;

const ADOBE_LOGO_DARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 179.35 46.86">
  <path fill="#AFAFAF" d="M76.93,30.93l-1.92,5.93c-0.08,0.2-0.2,0.32-0.44,0.32h-4.64c-0.28,0-0.36-0.16-0.32-0.4l8.01-23.1
    c0.16-0.44,0.32-0.92,0.4-2.44c0-0.16,0.12-0.28,0.24-0.28h6.41c0.2,0,0.28,0.04,0.32,0.24l9.09,25.62
    c0.08,0.2,0.04,0.36-0.2,0.36h-5.21c-0.24,0-0.36-0.08-0.44-0.28l-2.04-5.97H76.93z M84.7,25.92c-0.8-2.64-2.4-7.49-3.16-10.33
    H81.5c-0.64,2.68-2.08,7.09-3.12,10.33H84.7z
    M94.7,27.4c0-5.73,4.28-10.53,11.61-10.53c0.32,0,0.72,0.04,1.32,0.08V9.07c0-0.2,0.12-0.28,0.28-0.28h5.04
    c0.2,0,0.24,0.08,0.24,0.24v23.66c0,0.92,0.04,2.12,0.16,2.92c0,0.2-0.04,0.28-0.28,0.36c-2.76,1.16-5.41,1.6-7.89,1.6
    C99.27,37.57,94.7,34.21,94.7,27.4z M107.63,21.72c-0.4-0.16-0.92-0.2-1.48-0.2c-3.08,0-5.73,1.88-5.73,5.61
    c0,3.96,2.28,5.69,5.33,5.69c0.68,0,1.32-0.04,1.88-0.24V21.72z
    M136.13,27.12c0,6.29-4.08,10.45-9.85,10.45c-6.85,0-9.89-5.17-9.89-10.33c0-5.69,3.8-10.37,9.97-10.37
    C132.81,16.87,136.13,21.72,136.13,27.12z M122.04,27.16c0,3.52,1.64,5.77,4.32,5.77c2.32,0,4.08-2,4.08-5.69
    c0-3.12-1.28-5.73-4.32-5.73C123.8,21.52,122.04,23.6,122.04,27.16z
    M144.55,8.79c0.32,0,0.4,0.04,0.4,0.32v8.21c1.04-0.28,2.16-0.44,3.36-0.44c5.89,0,9.61,4.16,9.61,9.53
    c0,7.49-5.93,11.17-12.01,11.17c-2.12,0-4.24-0.28-6.29-0.92c-0.12-0.04-0.24-0.24-0.24-0.4V9.07c0-0.2,0.08-0.28,0.28-0.28
    H144.55z M147.31,21.6c-1.28,0-1.84,0.2-2.36,0.32v10.85c0.48,0.12,1,0.16,1.48,0.16c3.04,0,5.81-1.84,5.81-6.01
    C152.23,23.28,150.11,21.6,147.31,21.6z
    M165.75,28.68c0.2,2.28,1.8,4.16,5.73,4.16c1.8,0,3.4-0.28,4.92-0.92c0.12-0.08,0.24-0.04,0.24,0.2v3.8
    c0,0.28-0.08,0.4-0.28,0.48c-1.6,0.76-3.36,1.16-6.13,1.16c-7.53,0-10.17-5.17-10.17-10.13c0-5.53,3.4-10.57,9.69-10.57
    c6.05,0,8.45,4.68,8.45,8.65c0,1.24-0.08,2.24-0.2,2.68c-0.04,0.2-0.12,0.28-0.32,0.32c-0.52,0.08-2.04,0.16-4.12,0.16H165.75z
    M170.95,24.8c1.28,0,1.84-0.04,2-0.08c0-0.08,0-0.24,0-0.28c0-0.96-0.76-3.16-3.4-3.16c-2.52,0-3.6,1.88-3.84,3.52H170.95z
    M33.04,0 52.41,0 52.41,46.39
    M19.39,0 0,0 0,46.39
    M26.21,17.09 38.56,46.38 30.47,46.38 26.78,37.06 17.74,37.06"/>
</svg>`;

const ADOBE_LOGO_LIGHT = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 179.35 46.86">
  <path fill="#FFFFFF80" d="M76.93,30.93l-1.92,5.93c-0.08,0.2-0.2,0.32-0.44,0.32h-4.64c-0.28,0-0.36-0.16-0.32-0.4l8.01-23.1
    c0.16-0.44,0.32-0.92,0.4-2.44c0-0.16,0.12-0.28,0.24-0.28h6.41c0.2,0,0.28,0.04,0.32,0.24l9.09,25.62
    c0.08,0.2,0.04,0.36-0.2,0.36h-5.21c-0.24,0-0.36-0.08-0.44-0.28l-2.04-5.97H76.93z M84.7,25.92c-0.8-2.64-2.4-7.49-3.16-10.33
    H81.5c-0.64,2.68-2.08,7.09-3.12,10.33H84.7z
    M94.7,27.4c0-5.73,4.28-10.53,11.61-10.53c0.32,0,0.72,0.04,1.32,0.08V9.07c0-0.2,0.12-0.28,0.28-0.28h5.04
    c0.2,0,0.24,0.08,0.24,0.24v23.66c0,0.92,0.04,2.12,0.16,2.92c0,0.2-0.04,0.28-0.28,0.36c-2.76,1.16-5.41,1.6-7.89,1.6
    C99.27,37.57,94.7,34.21,94.7,27.4z M107.63,21.72c-0.4-0.16-0.92-0.2-1.48-0.2c-3.08,0-5.73,1.88-5.73,5.61
    c0,3.96,2.28,5.69,5.33,5.69c0.68,0,1.32-0.04,1.88-0.24V21.72z
    M136.13,27.12c0,6.29-4.08,10.45-9.85,10.45c-6.85,0-9.89-5.17-9.89-10.33c0-5.69,3.8-10.37,9.97-10.37
    C132.81,16.87,136.13,21.72,136.13,27.12z M122.04,27.16c0,3.52,1.64,5.77,4.32,5.77c2.32,0,4.08-2,4.08-5.69
    c0-3.12-1.28-5.73-4.32-5.73C123.8,21.52,122.04,23.6,122.04,27.16z
    M144.55,8.79c0.32,0,0.4,0.04,0.4,0.32v8.21c1.04-0.28,2.16-0.44,3.36-0.44c5.89,0,9.61,4.16,9.61,9.53
    c0,7.49-5.93,11.17-12.01,11.17c-2.12,0-4.24-0.28-6.29-0.92c-0.12-0.04-0.24-0.24-0.24-0.4V9.07c0-0.2,0.08-0.28,0.28-0.28
    H144.55z M147.31,21.6c-1.28,0-1.84,0.2-2.36,0.32v10.85c0.48,0.12,1,0.16,1.48,0.16c3.04,0,5.81-1.84,5.81-6.01
    C152.23,23.28,150.11,21.6,147.31,21.6z
    M165.75,28.68c0.2,2.28,1.8,4.16,5.73,4.16c1.8,0,3.4-0.28,4.92-0.92c0.12-0.08,0.24-0.04,0.24,0.2v3.8
    c0,0.28-0.08,0.4-0.28,0.48c-1.6,0.76-3.36,1.16-6.13,1.16c-7.53,0-10.17-5.17-10.17-10.13c0-5.53,3.4-10.57,9.69-10.57
    c6.05,0,8.45,4.68,8.45,8.65c0,1.24-0.08,2.24-0.2,2.68c-0.04,0.2-0.12,0.28-0.32,0.32c-0.52,0.08-2.04,0.16-4.12,0.16H165.75z
    M170.95,24.8c1.28,0,1.84-0.04,2-0.08c0-0.08,0-0.24,0-0.28c0-0.96-0.76-3.16-3.4-3.16c-2.52,0-3.6,1.88-3.84,3.52H170.95z
    M33.04,0 52.41,0 52.41,46.39
    M19.39,0 0,0 0,46.39
    M26.21,17.09 38.56,46.38 30.47,46.38 26.78,37.06 17.74,37.06"/>
</svg>`;

export function getAnalyticsValue(str, index) {
  if (typeof str !== 'string' || !str.length) return str;

  let analyticsValue = processTrackingLabels(str, getConfig(), 30);
  analyticsValue = typeof index === 'number' ? `${analyticsValue}-${index}` : analyticsValue;

  return analyticsValue;
}

const { miloLibs, codeRoot, locale, mep } = getConfig();
const base = miloLibs || codeRoot;

const CONFIG = {
  socialPlatforms: ['facebook', 'instagram', 'twitter', 'x', 'linkedin', 'pinterest', 'discord', 'behance', 'youtube', 'weibo', 'social-media'],
  delays: { decoration: 3000 },
  containerBreakpoint: 767,
};
const FOOTER_IN_VIEW_CLASS = 'feds-footer-in-view';
const FOOTER_MENU_STACKED_CLASS = 'feds-menu-content--stacked';
const MARKET_SELECTOR_OPTIONS_MEDIA = '(width < 1440px)';

let cachedDecorateMenu;
export async function loadDecorateMenu() {
  if (cachedDecorateMenu) return cachedDecorateMenu;

  let resolve;
  cachedDecorateMenu = new Promise((_resolve) => {
    resolve = _resolve;
  });
  const url = `${miloLibs || codeRoot}/c2/blocks/global-footer/menu/menu.css`;
  const [menu] = await Promise.all([
    import('./menu/menu.js'),
    loadStyles(url),
  ]);

  resolve(menu.default);
  return cachedDecorateMenu;
}

const [setEventVersion, getEventVersion] = (() => {
  let eventVersion = false;
  return [
    (url) => {
      const { isEvent } = getConfig();
      eventVersion = typeof isEvent === 'boolean' ? isEvent : url.includes('#event');
    },
    () => eventVersion,
  ];
})();
// Smooth scroll (Lenis) listens to wheel on window and blocks scrolling inside the drop-up
const routeDropdownWheelToList = (dropdown) => {
  const list = dropdown?.querySelector('.language-list');
  if (!list) return;
  dropdown.addEventListener('wheel', (e) => {
    if (e.ctrlKey || getComputedStyle(dropdown).display === 'none') return;
    e.stopPropagation();
    if (list.contains(e.target)) return;
    e.preventDefault();
    let delta = e.deltaY;
    if (e.deltaMode === WheelEvent.DOM_DELTA_LINE) delta *= 16;
    else if (e.deltaMode === WheelEvent.DOM_DELTA_PAGE) delta *= list.clientHeight;
    list.scrollTop += delta;
  }, { passive: false });
};

class Footer {
  constructor({ block } = {}) {
    this.block = block;
    this.elements = {};
    this.resizeObserver = null;
    this.resizeTimeout = null;
    this.footerOrderMediaQuery = null;
    this.footerOrderMediaQueryHandler = null;
    this.footerVisibilityObserver = null;
    this.footerMenuResizeObserver = null;
    this.footerMenuResizeRaf = null;
    this.logoScrollHandler = null;
    this.logoResizeHandler = null;
    this.logoResizeRaf = null;
    this.init();
    this.initFooterInViewBackground();
  }

  init = () => logErrorFor(async () => {
    // We initialize the footer decoration logic when either 3s have passed
    // OR when the footer element is close to coming into view
    let decorationTimeout;

    // Set up intersection observer
    const intersectionOptions = { rootMargin: '300px 0px' };

    const observer = new window.IntersectionObserver((entries) => {
      const isIntersecting = entries.find((entry) => entry.isIntersecting === true);

      if (isIntersecting) {
        clearTimeout(decorationTimeout);
        observer.disconnect();
        this.decorateContent();
      }
    }, intersectionOptions);

    observer.observe(this.block);

    // Set timeout after which we load the footer automatically
    decorationTimeout = setTimeout(() => {
      observer.disconnect();
      this.decorateContent();
    }, CONFIG.delays.decoration);
    if (this.block.classList.contains('responsive-container')) {
      this.initContainerResponsiveness();
    }
  }, 'Error in global footer init', 'global-footer', 'e');

  animateLogo = (logo) => {
    if (!logo) return;
    if (this.logoScrollHandler) {
      window.removeEventListener('scroll', this.logoScrollHandler);
    }
    if (this.logoResizeHandler) {
      window.removeEventListener('resize', this.logoResizeHandler);
    }
    let scrollPending = false;
    const updateLogoProgress = () => {
      const prevElement = logo?.previousElementSibling;
      if (!prevElement) return;
      const bottom = prevElement.getBoundingClientRect().bottom ?? 0;
      let progress = ((window.innerHeight - bottom) / logo.offsetHeight) * 100;
      progress = Math.max(0, Math.min(100, progress));
      logo.style.setProperty('--footer-logo-entry-progress', progress);
    };
    this.logoScrollHandler = () => {
      if (scrollPending) return;
      scrollPending = true;
      requestAnimationFrame(() => {
        updateLogoProgress();
        scrollPending = false;
      });
    };
    this.logoResizeHandler = () => {
      if (this.logoResizeRaf) return;
      this.logoResizeRaf = requestAnimationFrame(() => {
        this.logoResizeRaf = null;
        updateLogoProgress();
      });
    };
    window.addEventListener('scroll', this.logoScrollHandler, { passive: true });
    window.addEventListener('resize', this.logoResizeHandler);
    updateLogoProgress();
  };

  initContainerResponsiveness = () => {
    this.destroy();
    const parent = this.block?.parentElement;
    if (!parent || !this.block.classList.contains('responsive-container')) return;

    const update = (w) => {
      const isMobile = w < CONFIG.containerBreakpoint;
      if (isMobile === this.isMobile) return;
      this.isMobile = isMobile;
      this.block.classList.toggle('mobile', isMobile);
      this.syncFooterOptionsOrder();
    };
    this.resizeObserver = new ResizeObserver(([entry]) => requestAnimationFrame(
      () => update(Math.round(entry.contentRect.width)),
    ));
    this.resizeObserver.observe(parent);
    update(Math.round(parent.offsetWidth));
  };

  destroy = () => {
    this.marketSelectorCleanup?.();
    this.marketSelectorCleanup = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.footerOrderMediaQuery && this.footerOrderMediaQueryHandler) {
      this.footerOrderMediaQuery.removeEventListener('change', this.footerOrderMediaQueryHandler);
    }
    this.footerOrderMediaQuery = null;
    this.footerOrderMediaQueryHandler = null;
    this.isMobile = null;
    this.footerVisibilityObserver?.disconnect();
    this.footerVisibilityObserver = null;
    this.footerMenuResizeObserver?.disconnect();
    this.footerMenuResizeObserver = null;
    if (this.footerMenuResizeRaf) {
      window.cancelAnimationFrame(this.footerMenuResizeRaf);
      this.footerMenuResizeRaf = null;
    }
    if (this.logoScrollHandler) {
      window.removeEventListener('scroll', this.logoScrollHandler);
      this.logoScrollHandler = null;
    }
    if (this.logoResizeHandler) {
      window.removeEventListener('resize', this.logoResizeHandler);
      this.logoResizeHandler = null;
    }
    if (this.logoResizeRaf) {
      window.cancelAnimationFrame(this.logoResizeRaf);
      this.logoResizeRaf = null;
    }
    document.documentElement.classList.remove(FOOTER_IN_VIEW_CLASS);
  };

  initFooterInViewBackground = () => {
    this.footerVisibilityObserver = new window.IntersectionObserver((entries) => {
      const footerVisible = entries.some((entry) => entry.isIntersecting);
      document.documentElement.classList.toggle(FOOTER_IN_VIEW_CLASS, footerVisible);
    });
    this.footerVisibilityObserver.observe(this.block);
  };

  syncFooterMenuLayout = () => {
    if (this.isFooterMobileLayout()) {
      this.elements.footer?.querySelectorAll('.feds-menu-content').forEach((menuContent) => {
        menuContent.classList.remove(FOOTER_MENU_STACKED_CLASS);
      });
      return;
    }

    const menuContents = [...(this.elements.footer?.querySelectorAll('.feds-menu-content') ?? [])];
    if (!menuContents.length) return;

    const candidates = menuContents.filter((menuContent) => {
      const columnCount = menuContent.querySelectorAll(':scope > .feds-menu-column').length;
      if (columnCount <= 3) {
        menuContent.classList.remove(FOOTER_MENU_STACKED_CLASS);
        return false;
      }
      return true;
    });

    // Batch write: remove stacked class so natural widths are measurable
    candidates.forEach((menuContent) => menuContent.classList.remove(FOOTER_MENU_STACKED_CLASS));

    // Batch read: one layout flush for all items
    const overflows = candidates.map(
      (menuContent) => menuContent.scrollWidth > menuContent.clientWidth,
    );

    // Batch write: apply stacked class based on measurements
    candidates.forEach(
      (menuContent, i) => menuContent.classList.toggle(FOOTER_MENU_STACKED_CLASS, overflows[i]),
    );
  };

  initFooterMenuLayoutSync = () => {
    this.syncFooterMenuLayout();

    if (this.footerMenuResizeObserver) return;
    this.footerMenuResizeObserver = new ResizeObserver((entries) => {
      const width = entries[entries.length - 1]?.contentBoxSize?.[0]?.inlineSize;
      if (width === this.cachedFooterWidth) return;
      this.cachedFooterWidth = width;
      if (this.footerMenuResizeRaf) return;
      this.footerMenuResizeRaf = window.requestAnimationFrame(() => {
        this.footerMenuResizeRaf = null;
        this.syncFooterMenuLayout();
      });
    });

    // Observe the actual footer wrapper so container-size changes trigger relayout,
    // even when they are not caused by viewport resizes.
    this.footerMenuResizeObserver.observe(this.elements.footer);
  };

  decorateContent = () => logErrorFor(async () => {
    // Fetch footer content
    const source = getMetadata('footer-source') || `${locale.contentRoot}/footer`;
    const [url] = source.split('#');
    setEventVersion(source);
    this.block.classList.toggle('event', getEventVersion());
    this.body = await fetchAndProcessPlainHtml({
      url,
      shouldDecorateLinks: false,
    });

    if (!this.body) {
      const error = new Error('Could not create global footer. Content not found!');
      error.tags = 'global-footer';
      error.url = url;
      error.errorType = 'e';
      lanaLog({ message: error.message, ...error });
      const { onFooterError } = getConfig();
      onFooterError?.(error);
      return;
    }
    const region = this.body.querySelector('.market-selector')
      || this.body.querySelector('.region-selector');
    const [social, brand, mailingList, contactSupport] = [
      '.social', '.brand',
      '.mailing-list',
      '.contact-support',
    ].map((selector) => this.body.querySelector(selector));
    const [regionParent, socialParent, brandParent, mailingListParent, contactSupportParent] = [
      region?.parentElement,
      social?.parentElement,
      brand?.parentElement,
      mailingList?.parentElement,
      contactSupport?.parentElement,
    ];
    // We remove and add again the region, social and brand elements from the body to make sure
    // they don't get decorated twice
    [regionParent, socialParent, brandParent, mailingListParent, contactSupportParent]
      .forEach((parent) => parent?.replaceChildren());

    await decorateLinksAsync(this.body);

    regionParent?.appendChild(region);
    socialParent?.appendChild(social);
    brandParent?.appendChild(brand);
    mailingListParent?.appendChild(mailingList);
    contactSupportParent?.appendChild(contactSupport);

    // Support auto populated modal
    await Promise.all([...this.body.querySelectorAll('.modal')].map(loadBlock));

    // Process Jarvis chat footer link
    await this.processJarvisLink();

    const path = getFederatedUrl(url);
    federatePictureSources({ section: this.body, forceFederate: path.includes('/federal/') });

    // Order is important, decorateFooter makes use of elements
    // which have already been created in previous steps
    const tasks = [
      loadBaseStyles,
      this.decorateDisclosure,
      this.decorateGrid,
      this.decorateProducts,
      this.loadIcons,
      this.decorateRegionPicker,
      this.decorateMailingList,
      this.decorateContactSupport,
      this.decorateSocial,
      this.decoratePrivacy,
      this.decorateFooter,
    ];

    for await (const task of tasks) {
      await yieldToMain();
      await task();
    }
    const fetchKeyboardNav = () => {
      setupFooterKeyboardNav();
    };
    const mepMartech = mep?.martech || '';
    this.block.setAttribute('daa-lh', `gnav|${getExperienceName()}|footer${mepMartech}`);
    this.block.append(this.elements.footer, this.elements.footerLogo);
    this.initFooterOptionsOrderSync();
    this.initFooterMenuLayoutSync();
    setTimeout(fetchKeyboardNav, KEYBOARD_DELAY);
    this.animateLogo(this.elements.footerLogo);
    const { onFooterReady } = getConfig();
    onFooterReady?.();
  }, 'Failed to decorate footer content', 'global-footer', 'e');

  loadMenuLogic = async () => {
    this.menuLogic = this.menuLogic || new Promise(async (resolve) => {
      const menuLogic = await loadDecorateMenu();
      this.decorateMenu = menuLogic.decorateMenu;
      this.decorateLinkGroup = menuLogic.decorateLinkGroup;
      this.decorateHeadline = menuLogic.decorateHeadline;
      resolve();
    });

    return this.menuLogic;
  };

  decorateGrid = async () => {
    this.elements.footerMenu = '';
    const columns = this.body.querySelectorAll(':scope > div > h2:first-child');

    if (!columns || !columns.length) return this.elements.footerMenu;

    this.elements.footerMenu = toFragment`<div class="feds-menu-content"></div>`;
    columns.forEach((column) => this.elements.footerMenu.appendChild(column.parentElement));

    await this.loadMenuLogic();

    await this.decorateMenu({
      item: this.elements.footerMenu,
      type: 'footerMenu',
    });

    this.elements.headlines = this.elements.footerMenu.querySelectorAll('.feds-menu-headline');

    return this.elements.footerMenu;
  };

  loadIcons = async () => {
    const file = await fetch(`${base}/c2/blocks/global-footer/icons.svg`);
    if (!file.ok) {
      lanaLog({
        message: 'Issue with loadIcons',
        e: `${file.statusText} url: ${file.url}`,
        tags: 'global-footer',
        errorType: 'i',
      });
    }
    const content = await file.text();
    const elem = toFragment`<div class="feds-footer-icons">${content}</div>`;
    this.block.append(elem);
  };

  decorateProducts = async () => {
    this.elements.featuredProducts = '';

    // Get the featured products wrapper by looking for a link group's parent
    const featuredProductElem = this.body.querySelector('.link-group');
    if (!featuredProductElem) return this.elements.featuredProducts;

    const featuredProductsContent = featuredProductElem.parentElement;
    this.elements.featuredProducts = toFragment`<div class="feds-featuredProducts"></div>`;
    const featureProductsSection = toFragment`<div class="feds-menu-section"></div>`;
    this.elements.featuredProducts.append(featureProductsSection);

    const [placeholder] = await Promise.all([
      replaceKey('featured-products', getFedsPlaceholderConfig()),
      this.loadMenuLogic(),
    ]);

    if (placeholder && placeholder.length) {
      const headline = toFragment`<div class="feds-menu-headline">${placeholder}</div>`;
      featureProductsSection.append(this.decorateHeadline(headline, 0, 'footer'));
    }

    const featuredProductsList = toFragment`<ul class="caption"></ul>`;
    featuredProductsContent.querySelectorAll('.link-group').forEach((linkGroup) => {
      featuredProductsList.append(toFragment`<li>${this.decorateLinkGroup(linkGroup)}</li>`);
    });
    const featuredProductsContainer = toFragment`<div class="feds-menu-items">${featuredProductsList}</div>`;
    featureProductsSection.append(featuredProductsContainer);
    return this.elements.featuredProducts;
  };

  initLanguageSelector = async (link) => {
    let replaced = false;
    try {
      const config = getConfig();
      const { decorateArea } = config;
      const resp = await customFetch({ resource: `${link.href.split('#')[0]}.plain.html`, withCacheRules: true });
      if (!resp?.ok) return false;
      const doc = new DOMParser().parseFromString(await resp.text(), 'text/html');
      if (!doc.querySelector('body > div > .language-selector')) return false;
      if (decorateArea) decorateArea(doc, { fragmentLink: link });
      const fragment = createTag('div', { class: 'fragment' });
      fragment.append(...doc.querySelectorAll('body > div'));
      await decoratePlaceholders(fragment, config);
      const block = fragment.querySelector('.language-selector');
      const styleUrl = `${base}/blocks/language-selector/language-selector.css`;
      const [{ default: initLanguageSelector }] = await Promise.all([
        import('../../../blocks/language-selector/language-selector.js'),
        new Promise((resolve, reject) => {
          loadStyle(styleUrl, (event) => {
            if (event === 'error') reject(new Error(`Could not load ${styleUrl}`));
            else resolve();
          });
        }),
      ]);
      link.replaceWith(fragment);
      replaced = true;
      await initLanguageSelector(block, { focusOnPointerOpen: false });
      routeDropdownWheelToList(this.elements.regionPicker.querySelector('.language-dropdown'));
      this.elements.regionPicker.classList.add('language-selector-c2');
      return true;
    } catch (error) {
      lanaLog({ message: 'Could not initialize language selector', error, tags: 'global-footer', errorType: 'e' });
      return replaced;
    }
  };

  decorateRegionPicker = async () => {
    this.elements.regionPicker = '';
    const selector = this.body.querySelector('.market-selector');
    if (selector) {
      try {
        const styleUrl = `${base}/blocks/market-selector/market-selector.css`;
        const [{ default: initMarketSelector }] = await Promise.all([
          import('../../../blocks/market-selector/market-selector.js'),
          new Promise((resolve, reject) => {
            loadStyle(styleUrl, (event) => {
              if (event === 'error') reject(new Error(`Could not load ${styleUrl}`));
              else resolve();
            });
          }),
        ]);
        this.marketSelectorCleanup?.();
        const onCleanup = (cleanup) => { this.marketSelectorCleanup = cleanup; };
        await initMarketSelector(selector, {
          onCleanup,
          focusOnPointerOpen: false,
          routeWheelToList: true,
          fitAboveGnav: true,
        });
        selector.classList.add('market-selector-c2');
        this.elements.regionPicker = selector;
        return this.elements.regionPicker;
      } catch (error) {
        lanaLog({ message: 'Could not initialize market selector', error, tags: 'global-footer', errorType: 'e' });
        selector.remove();
      }
    }
    const regionSelector = this.body.querySelector('.region-selector a');
    if (!regionSelector) return this.elements.regionPicker;

    let url;

    try {
      url = new URL(regionSelector.href);
    } catch (e) {
      lanaLog({ message: `Could not create URL for region picker; href: ${regionSelector.href}`, tags: 'global-footer', errorType: 'e' });
      return this.elements.regionPicker;
    }

    const regionPickerClass = 'feds-regionPicker';
    const regionPickerTextElem = toFragment`<span class="feds-regionPicker-text">${regionSelector.textContent}</span>`;
    const regionPickerElem = toFragment`
      <a
        href="${regionSelector.href}"
        class="${regionPickerClass}"
        role="button">
        ${regionPickerTextElem}
      </a>`;
    regionPickerElem.dataset.modalPath = `${url.pathname}#_inline`;
    regionPickerElem.dataset.modalHash = url.hash;
    const regionPickerWrapperClass = 'feds-regionPicker-wrapper';
    this.elements.regionPicker = toFragment`<div class="${regionPickerWrapperClass}">
        ${regionPickerElem}
      </div>`;

    const isRegionPickerExpanded = () => regionPickerElem.getAttribute('aria-expanded') === 'true';

    // Note: the region picker currently works only with Milo modals/fragments;
    // in the future we'll need to update this for non-Milo consumers
    if (url.hash !== '' && url.hash !== '#_dnt') {
      // Hash -> region selector opens a modal
      decorateAutoBlock(regionPickerElem); // add modal-specific attributes
      regionPickerElem.href = url.hash;
      loadStyle(`${base}/c2/blocks/modal/modal.css`);
      const { default: initModal } = await import('../modal/modal.js');
      const modal = await initModal(regionPickerElem);

      const loadRegionNav = async () => {
        const block = document.querySelector('.region-nav');
        if (block && getConfig().standaloneGnav) {
          // on standalone the region-nav will fail to load automatically through
          // the modal calling fragment.js. In that case we will have data-failed=true
          // and we should manually load region nav
          // If that's not the case then we're not a standalone gnav
          // and we mustn't load region-nav twice.
          if (block.getAttribute('data-failed') !== 'true') return;
          block.classList.add('hide');
          loadStyle(`${base}/blocks/region-nav/region-nav.css`);
          const { default: initRegionNav } = await import('../../../blocks/region-nav/region-nav.js');
          initRegionNav(block);
          // decoratePlaceholders(block, getConfig());
          block.classList.remove('hide');
        }
      };

      if (modal) await loadRegionNav(); // just in case the modal is already open

      regionPickerElem.addEventListener('click', () => {
        if (!isRegionPickerExpanded()) {
          regionPickerElem.setAttribute('aria-expanded', 'true');
          window.addEventListener('milo:modal:loaded', loadRegionNav, { once: true });
        }
      });
      // Set aria-expanded to false when region modal is closed
      window.addEventListener('milo:modal:closed', () => {
        if (isRegionPickerExpanded()) {
          regionPickerElem.setAttribute('aria-expanded', 'false');
        }
      });
    } else {
      // No hash -> region selector expands a dropdown
      regionPickerElem.setAttribute('aria-haspopup', 'true');
      regionPickerElem.href = '#'; // reset href value to not get treated as a fragment
      regionSelector.href = await localizeLinkAsync(regionSelector.href);
      decorateAutoBlock(regionSelector); // add fragment-specific class(es)
      this.elements.regionPicker.append(regionSelector); // add fragment after regionPickerElem
      const { default: initFragment } = await import('../../../blocks/fragment/fragment.js');
      const hasLanguageSelector = await this.initLanguageSelector(regionSelector);
      if (!hasLanguageSelector) await initFragment(regionSelector);
      // Update aria-expanded on click
      regionPickerElem.addEventListener('click', (e) => {
        e.preventDefault();
        // The language selector manages aria-expanded itself
        if (hasLanguageSelector) return;
        const isDialogActive = regionPickerElem.getAttribute('aria-expanded') === 'true';
        regionPickerElem.setAttribute('aria-expanded', !isDialogActive);
      });
      // Close region picker dropdown on outside click
      document.addEventListener('click', (e) => {
        if (isRegionPickerExpanded()
          && !e.target.closest(`.${regionPickerWrapperClass}`)) {
          regionPickerElem.setAttribute('aria-expanded', false);
        }
      });
    }

    return this.elements.regionPicker;
  };

  decorateSocial = () => {
    this.elements.social = '';
    const socialBlock = this.body.querySelector('.social');
    if (!socialBlock) return this.elements.social;

    const socialElem = toFragment`<ul class="feds-social" daa-lh="Social"></ul>`;

    const sanitizeLink = (link) => link.replace('#_blank', '').replace('#_dnb', '');

    CONFIG.socialPlatforms.forEach((platform, index) => {
      const link = socialBlock.querySelector(`a[href*="${platform}"]`);
      if (!link) return;

      const iconElem = toFragment`<li class="feds-social-item">
          <a
            href="${sanitizeLink(link.href)}"
            class="feds-social-link"
            aria-label="${platform}"
            daa-ll="${getAnalyticsValue(platform, index + 1)}"
            target="_blank">
            <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" class="feds-social-icon">
              <use href="#footer-icon-${platform}" />
            </svg>
          </a>
        </li>`;

      socialElem.append(iconElem);
    });

    this.elements.social = socialElem.childElementCount !== 0 ? socialElem : '';

    return this.elements.social;
  };

  decorateDisclosure = () => {
    this.elements.disclosure = '';
    const block = this.body.querySelector('.footer-disclosure');
    if (!block) return this.elements.disclosure;

    this.elements.disclosure = createTag('div', { class: 'feds-footer-disclosure caption' });
    block.querySelectorAll(':scope > div > div').forEach((cell) => {
      if (cell.querySelector(':scope > p')) {
        this.elements.disclosure.append(...cell.childNodes);
      } else {
        const paragraph = createTag('p');
        paragraph.append(...cell.childNodes);
        this.elements.disclosure.append(paragraph);
      }
    });
    block.remove();
    return this.elements.disclosure;
  };

  decoratePrivacy = () => {
    this.elements.legal = '';
    // Get the legal links wrapper by looking for the copyright text's parent
    const copyrightElem = this.body.querySelector('div > p > em');
    if (!copyrightElem) return this.elements.legal;

    const privacyContent = copyrightElem.closest('div');

    // Decorate copyright element
    const currentYear = new Date().getFullYear();
    copyrightElem.remove();

    // Add Ad Choices icon
    const adChoicesElem = privacyContent.querySelector('a[href*="#interest-based-ads"]');
    adChoicesElem?.prepend(toFragment`<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" class="feds-adChoices-icon" focusable="false">
        <use href="#footer-icon-adchoices" />
      </svg>`);

    this.elements.legal = toFragment`<div class="feds-footer-legalWrapper" daa-lh="Legal"></div>`;

    let privacyContentIndex = 0;
    while (privacyContent.children.length) {
      const privacySection = privacyContent.firstElementChild;
      privacySection.classList.add('feds-footer-privacySection');
      privacySection.querySelectorAll('a').forEach((link, index) => {
        link.classList.add('feds-footer-privacyLink');
        link.setAttribute('daa-ll', getAnalyticsValue(link.textContent, index + 1));
        const privacySectionListItem = document.createElement('li');
        privacySectionListItem.classList.add('feds-footer-privacy-listitem');
        link.parentNode.insertBefore(privacySectionListItem, link);
        privacySectionListItem.appendChild(link);
        if (index !== privacySection.querySelectorAll('a').length - 1) {
          privacySectionListItem.innerHTML += ' ';
        }
      });
      this.elements.legal.append(privacySection);

      if (privacyContentIndex === 0) {
        const privacySectionList = document.createElement('ul');
        [...privacySection.attributes].forEach((attr) => {
          privacySectionList.setAttribute(attr.name, attr.value);
        });
        const copyrightListItem = document.createElement('li');
        copyrightListItem.classList.add('feds-footer-privacy-listitem');
        copyrightListItem.innerHTML = '';
        copyrightListItem.prepend(copyrightElem);
        copyrightElem.replaceWith(toFragment`<span class="feds-footer-copyright">© ${currentYear} Adobe Inc. ${copyrightElem.textContent}</span>`);
        privacySectionList.prepend(copyrightListItem);
        privacySectionList.innerHTML += privacySection.innerHTML.replace(/( \/ )/g, '');
        privacySection.parentNode.replaceChild(privacySectionList, privacySection);
      }
      privacyContentIndex += 1;
    }

    return this.elements.legal;
  };

  // eslint-disable-next-line class-methods-use-this
  decorateLogo = () => {
    const logoSvg = isDarkMode() ? ADOBE_LOGO_DARK : ADOBE_LOGO_LIGHT;
    return toFragment`
      <span class="footer-logo" role="img" aria-label="Adobe">
        <span class="footer-logo-image">${logoSvg}</span>
      </span>`;
  };

  // eslint-disable-next-line class-methods-use-this
  decorateModalLink = async (link) => {
    if (!link) return;

    let url;
    const rawHref = link.getAttribute('href') || '';

    try {
      url = new URL(rawHref, locale.contentRoot || window.location.href);
    } catch (e) {
      lanaLog({ message: `Could not create URL for Footer modal link; href : ${rawHref}`, tags: 'global-footer', errorType: 'e' });
      return;
    }
    if (!url.hash || url.hash.includes('#_inline')) return;

    const isSameOrigin = url.origin === window.location.origin;
    link.dataset.modalPath = isSameOrigin ? url.pathname : `${url.origin}${url.pathname}`;
    link.dataset.modalHash = url.hash;
    link.href = url.hash;
    decorateAutoBlock(link);

    loadStyle(`${base}/c2/blocks/modal/modal.css`);
    const { default: initModal } = await import('../modal/modal.js');
    await initModal(link);
  };

  decorateMailingList = async () => {
    this.elements.mailingList = '';
    const mailingListBlock = this.body.querySelector('.mailing-list');
    if (!mailingListBlock) return this.elements.mailingList;
    const mailingListElem = toFragment`<div class="feds-footer-mailingList" daa-lh="MailingList"></div>`;
    const text = mailingListBlock.textContent.replace(/\s+/g, ' ').trim();
    const link = mailingListBlock.querySelector('a');
    if (link) {
      const [linkText, ariaLabel] = link.textContent.trim().split('|').map((part) => part.trim());
      const description = text.replace(link.textContent.trim(), '').trim();
      mailingListElem.append(toFragment`<p class="feds-footer-mailingList-text body-md">${description}</p>`);
      link.classList.add('feds-footer-mailingList-cta', 'body-md');
      link.textContent = linkText;
      if (ariaLabel) link.setAttribute('aria-label', ariaLabel);
      link.setAttribute('daa-ll', getAnalyticsValue(linkText, 1));
      const linkWrapper = link.closest('em, strong') || link;
      linkWrapper.replaceWith(link);
      mailingListElem.append(link);

      await this.decorateModalLink(link);
    } else {
      mailingListElem.append(toFragment`<p class="feds-footer-mailingList-text body-md">${text}</p>`);
    }

    this.elements.mailingList = mailingListElem;

    return this.elements.mailingList;
  };

  decorateContactSupport = () => {
    this.elements.contactSupport = '';
    const contactSupportBlock = this.body.querySelector('.contact-support');
    if (!contactSupportBlock) return this.elements.contactSupport;

    const contactSupportElem = toFragment`<div class="feds-footer-contactSupport" daa-lh="ContactSupport"></div>`;

    contactSupportBlock.querySelectorAll('p').forEach((p) => p.classList.add('body-md'));

    contactSupportBlock.querySelectorAll('a').forEach((link, index) => {
      link.classList.add('feds-footer-contactSupport-link');
      link.setAttribute('daa-ll', getAnalyticsValue(link.textContent, index + 1));
    });

    contactSupportElem.append(...contactSupportBlock.children);

    this.elements.contactSupport = contactSupportElem.childElementCount !== 0 ? contactSupportElem : '';
    return this.elements.contactSupport;
  };

  decorateAuthoredLogo = () => {
    const brandBlock = this.body.querySelector('.brand');
    if (!brandBlock) return null;

    const link = brandBlock.querySelector('a');
    if (!link) return null;

    const [srcText, alt = ''] = link.textContent.split('|').map((s) => s.trim());
    const src = srcText?.endsWith('.svg') ? srcText : null;
    if (!src) return null;

    return { src, alt };
  };

  decorateAuthoredBackground = () => {
    if (!getEventVersion()) return null;
    const bgImageExtensions = /\.(svg|jpeg|png)(\?|$)/i;
    const brandBlock = this.body.querySelector('.brand');
    if (!brandBlock) return null;

    const backgroundRow = brandBlock.querySelectorAll(':scope > div')[1];
    if (!backgroundRow) return null;

    const sources = [...backgroundRow.querySelectorAll(':scope > div')]
      .map((cell) => (cell).querySelector('a')?.textContent.split('|')[0].trim())
      .filter((src) => bgImageExtensions.test(src))
      .map((src) => getFederatedUrl(src));

    if (!sources.length) return null;

    const [mobile, tablet = mobile, desktop = tablet] = sources;
    return { mobile, tablet, desktop };
  };

  decorateFooter = () => {
    const isEventVersion = getEventVersion();
    this.elements.footer = toFragment`<div class="feds-footer-wrapper container">
    ${this.elements.footerMenu}
    ${this.elements.featuredProducts}
    <div class="feds-footer-options caption">
      ${isEventVersion ? this.elements.mailingList : ''}
      ${isEventVersion ? '' : this.elements.regionPicker}
      ${isEventVersion ? this.elements.social : ''}
      ${isEventVersion ? this.elements.contactSupport : ''}
      <div class="feds-footer-miscLinks-legal">
        ${this.elements.legal}
        ${this.decorateLogo()}
      </div>
      ${!isEventVersion ? this.elements.social : ''}
      </div>
    </div>`;
    if (this.elements.disclosure) this.elements.footer.append(this.elements.disclosure);
    const authoredBackround = this.decorateAuthoredBackground();
    if (authoredBackround) {
      const { mobile, tablet, desktop } = authoredBackround;
      this.elements.footer.style.setProperty('--footer-background-mobile', `url("${mobile}")`);
      this.elements.footer.style.setProperty('--footer-background-tablet', `url("${tablet}")`);
      this.elements.footer.style.setProperty('--footer-background-desktop', `url("${desktop}")`);
      this.elements.footer.classList.add('has-authored-background');
    }
    const authoredLogo = this.decorateAuthoredLogo();
    const logoSrc = authoredLogo?.src || FOOTER_LOGO_FULL_SRC;
    const logoAlt = authoredLogo?.alt || 'Adobe';
    const footerLogo = toFragment`<div class="feds-footer-logo">
        <img src="${logoSrc}" alt="${logoAlt}" />
      </div>`;
    this.elements.footerLogo = footerLogo;
    return this.elements.footer;
  };

  isFooterMobileLayout = () => this.block.classList.contains('mobile')
    || window.matchMedia('(max-width: 1023px)').matches;

  syncFooterOptionsOrder = () => {
    const options = this.elements.footer?.querySelector('.feds-footer-options');
    if (!options) return;

    if (getEventVersion()) {
      this.syncFooterMenuLayout();
      return;
    }

    const region = options.querySelector('.feds-regionPicker-wrapper');
    const legal = options.querySelector('.feds-footer-miscLinks-legal');
    const social = options.querySelector('.feds-social');

    if (!region || !legal || !social) return;

    if (this.isFooterMobileLayout()
      || ((region.classList.contains('market-selector-c2')
        || region.classList.contains('language-selector-c2'))
        && window.matchMedia(MARKET_SELECTOR_OPTIONS_MEDIA).matches)) {
      options.append(region, social, legal);
    } else {
      options.append(region, legal, social);
    }
    this.syncFooterMenuLayout();
  };

  initFooterOptionsOrderSync = () => {
    if (!this.footerOrderMediaQuery) {
      const isC2Selector = this.elements.regionPicker?.classList?.contains('market-selector-c2')
        || this.elements.regionPicker?.classList?.contains('language-selector-c2');
      const breakpoint = isC2Selector ? MARKET_SELECTOR_OPTIONS_MEDIA : '(max-width: 899px)';
      this.footerOrderMediaQuery = window.matchMedia(breakpoint);
    }
    if (!this.footerOrderMediaQueryHandler) {
      this.footerOrderMediaQueryHandler = () => this.syncFooterOptionsOrder();
      this.footerOrderMediaQuery.addEventListener('change', this.footerOrderMediaQueryHandler);
    }
    this.syncFooterOptionsOrder();
  };

  processJarvisLink = async () => {
    const sectionMeta = this.body.querySelector('.section-metadata');
    if (!sectionMeta) return;

    const jarvisLinks = this.body.querySelectorAll('[href*="#open-jarvis-chat"]');
    if (!jarvisLinks.length) return;

    const { getMetadata: sectionMetadata } = await import('../../../blocks/section-metadata/section-metadata.js');

    const jarvisMeta = {};
    Object.entries(sectionMetadata(sectionMeta)).forEach(([key, value]) => {
      if (['jarvis-surface-id', 'jarvis-surface-version'].includes(key)) jarvisMeta[key] = value.text;
    });

    if (Object.keys(jarvisMeta).length) {
      jarvisLinks.forEach((jarvisLink) => {
        jarvisLink.setAttribute('data-jarvis-config', JSON.stringify(jarvisMeta));
      });

      const { default: initChatLinks } = await import('../../../features/acom-assistant-gnav-link.js');
      const config = { ...getConfig(), jarvis: { ...getConfig().jarvis, onDemand: true } };
      initChatLinks(config, loadScript, loadStyle, getMetadata);
    }
  };
}

export default function init(block) {
  try {
    const footer = new Footer({ block });
    if (isDarkMode()) block.classList.add('feds--dark');
    return footer;
  } catch (e) {
    lanaLog({ message: 'Could not create footer', e });
    return null;
  }
}
