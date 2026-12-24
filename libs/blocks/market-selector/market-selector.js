/* eslint-disable no-underscore-dangle */
import { debounce } from '../../utils/action.js';
import {
  createTag,
  getConfig,
  getCookie,
  getMetadata,
  setInternational,
  setMarket,
  pageExist,
  getMarketConfig,
  getValidatedMarket,
  marketsLangForLocale,
  norm,
} from '../../utils/utils.js';
import loadMarketsData, { appendCountryParam, getMarketLabel } from '../../utils/marketHelper.js';

// reload the page to avoid bfcache issues.
window.addEventListener('pageshow', (event) => {
  if (event.persisted && document.querySelector('.market-selector-dropdown')) {
    window.location.reload();
  }
});

function sendAnalyticsEvent(eventName, type = 'click') {
  if (window._satellite?.track) {
    window._satellite.track('event', {
      xdm: {},
      data: {
        eventType: 'web.webinteraction.linkClicks',
        web: {
          webInteraction: {
            name: eventName,
            linkClicks: { value: 1 },
            type,
          },
        },
      },
    });
  }
}

const FOCUS_KEYS = ['Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
const fitCleanups = new WeakMap();

let miloLangIsKeyboard = false;
document.addEventListener('keydown', (e) => {
  if (FOCUS_KEYS.includes(e.key)) miloLangIsKeyboard = true;
});
document.addEventListener('mousedown', () => {
  miloLangIsKeyboard = false;
});

function getTargetUrl(targetPrefix, currentPath) {
  const { locale } = getConfig();
  const currentPrefix = locale?.prefix || '';
  const pathWithoutPrefix = currentPrefix && currentPath.startsWith(currentPrefix)
    ? currentPath.substring(currentPrefix.length)
    : currentPath;

  const newPath = targetPrefix ? `/${targetPrefix}${pathWithoutPrefix}` : pathWithoutPrefix;
  const url = `${window.location.origin}${newPath.replace(/\/+$/, '') || '/'}`;
  return `${url}${window.location.search}${window.location.hash}`;
}

const queriedPages = [];

function handleEvent({ prefix, link, callback, fallbackUrl } = {}) {
  if (typeof callback !== 'function') return;
  const { baseSitePath } = getConfig();
  const defaultFallback = `${window.location.origin}${prefix ? `/${prefix}` : ''}${getMetadata('base-site-path') || baseSitePath || ''}/`;
  const resolvedFallback = fallbackUrl || defaultFallback;
  const urlForCheck = link.href;
  const existingPage = queriedPages.find((page) => page.href === urlForCheck);
  if (existingPage) {
    callback(existingPage.ok ? link.href : resolvedFallback);
    return;
  }

  pageExist(urlForCheck).then((ok) => {
    queriedPages.push({ href: urlForCheck, ok });
    callback(ok ? link.href : resolvedFallback);
  });
}

function normalizeText(text) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function isNameMatch(name, searchNormalized) {
  return name && normalizeText(name).includes(searchNormalized);
}

export function isIetfMatchForPrefix(prefix, searchTerm, locales) {
  if (!locales || !prefix) return false;
  const localeKey = prefix.replace(/^\//, '');
  const fullIetf = locales[localeKey]?.ietf?.toLowerCase();
  const ietfLang = fullIetf?.split('-')[0];
  return ietfLang && fullIetf?.includes(searchTerm);
}

function filterMarket(item, searchTerm) {
  return isNameMatch(item.label, searchTerm);
}

export function filterLang(item, searchTerm, locales) {
  const labelMatch = isNameMatch(item.label, searchTerm);
  const englishMatch = isNameMatch(item.englishName, searchTerm);
  const ietfMatch = isIetfMatchForPrefix(item.value, searchTerm, locales);
  return labelMatch || englishMatch || ietfMatch;
}

function getLangKeyForMarket(currentLang) {
  if (!currentLang) return 'en';
  const langKey = currentLang.marketLangKey || currentLang.lang;
  return (typeof langKey === 'string' && langKey.trim()) ? langKey.trim().toLowerCase() : 'en';
}

function getCurrentMarket(markets, currentMarketCode, currentLang) {
  const supportedRegions = currentLang.supportedRegions?.split(',').map((r) => r.trim().toLowerCase()) || [];
  return markets.find((market) => (market.marketCode?.toLowerCase() || '') === (currentMarketCode || '').toLowerCase())
    || markets.find((market) => (market.marketCode?.toLowerCase() || '') === (currentLang.defaultMarket || '').toLowerCase())
    || markets.find((market) => supportedRegions.includes(market.marketCode?.toLowerCase()))
    || markets.find((market) => market.marketCode?.toLowerCase() === 'us')
    || markets[0];
}

function getLanguageOptions(languages, currentLang) {
  const languageOptions = [];
  const addedKeys = new Set();
  languages.forEach((lang) => {
    const groupKey = lang.group || lang.prefix || 'us';
    if (addedKeys.has(groupKey)) return;
    addedKeys.add(groupKey);

    const isCurrentGroup = currentLang.group
      ? lang.group === currentLang.group
      : lang.prefix === currentLang.prefix;
    const targetPrefix = isCurrentGroup ? (currentLang.prefix || '') : (lang.prefix || '');

    languageOptions.push({
      label: lang.group || lang.nativeName,
      englishName: lang.group || lang.langName,
      value: targetPrefix,
      url: getTargetUrl(targetPrefix, window.location.pathname),
    });
  });
  return languageOptions;
}

function handleLanguageSelect(langOption, config, currentMarketCode, opts = {}) {
  const { openInNewTab = false } = opts;
  const selectedLang = config.languages.find((lang) => (lang.prefix || '') === (langOption.value || ''));
  if (!selectedLang?.supportedRegions) return;

  setInternational(selectedLang.prefix || 'us');

  // When existing country cookie conflicts with selected language, override to language's default
  const supported = selectedLang.supportedRegions?.split(',').map((r) => r.trim().toLowerCase()) || [];
  const defaultMarket = selectedLang.defaultMarket || 'us';
  let href = langOption.url;
  if (getCookie('country') && !supported.includes(norm(currentMarketCode))) {
    setMarket(defaultMarket);
    href = appendCountryParam(langOption.url, defaultMarket);
  } else {
    href = new URL(langOption.url).toString();
  }

  handleEvent({
    prefix: selectedLang.prefix,
    link: { href },
    callback: (url) => { window.open(url, openInNewTab ? '_blank' : '_self'); },
  });
}

function handleMarketSelect(marketItem, config, currentLang, currentPrefix, opts = {}) {
  const { openInNewTab = false } = opts;
  const { locales } = getConfig();
  const currentLangPrefix = currentLang.prefix || 'en';
  const regionalPrefix = `${marketItem.value}_${currentLangPrefix.replace('/', '')}`;

  let marketPrefix;

  if (currentLang.group) {
    const sameGroupLang = config.languages.find((lang) => (
      lang.group === currentLang.group && lang.defaultMarket === marketItem.value
    ));
    if (sameGroupLang) marketPrefix = sameGroupLang.prefix;
  }

  if (marketPrefix === undefined && locales?.[regionalPrefix]) {
    marketPrefix = regionalPrefix;
  }

  // 1. Find the page's base language (its own prefix, or `base` for baby sites).
  // 2. Redirect to the site for the picked market that shares that base (/de -> /at).
  // 3. On a baby site, picking the base's own market goes back to the parent (/at -> /de).
  const { locale: pageLocale } = getConfig();
  if (marketPrefix === undefined && locales && pageLocale) {
    const pageBase = pageLocale.base ?? currentPrefix.replace('/', '');
    const market = marketItem.value === 'gb' ? 'uk' : marketItem.value;
    marketPrefix = Object.keys(locales).find((key) => (
      key && locales[key].base === pageBase && key.split('_')[0] === market
    ));
    const baseLang = config.languages.find((lang) => (lang.prefix || '') === pageBase);
    const baseExists = pageBase === '' || locales[pageBase];
    if (
      marketPrefix === undefined
      && pageLocale.base !== undefined
      && baseExists
      && baseLang?.defaultMarket === marketItem.value
    ) {
      marketPrefix = pageBase;
    }
  }

  setMarket(marketItem.value);
  const commerceService = document.head.querySelector('mas-commerce-service');
  commerceService?.setAttribute('country', marketItem.value.toUpperCase());

  let targetPrefix = currentPrefix;
  if (marketPrefix !== undefined) {
    targetPrefix = marketPrefix ? `/${marketPrefix}` : '';
  }
  const isRedirect = targetPrefix !== currentPrefix;
  const targetUrl = isRedirect
    ? getTargetUrl(marketPrefix, window.location.pathname)
    : window.location.href;

  const finalHref = appendCountryParam(targetUrl, marketItem.value);

  if (isRedirect) {
    const fallbackHref = appendCountryParam(window.location.href, marketItem.value);
    handleEvent({
      prefix: marketPrefix,
      link: { href: finalHref },
      callback: (url) => { window.open(url, openInNewTab ? '_blank' : '_self'); },
      fallbackUrl: fallbackHref,
    });
  } else {
    window.open(finalHref, openInNewTab ? '_blank' : '_self');
  }
}

function getMarketOptions(markets, currentLang) {
  const supportedRegions = currentLang.supportedRegions?.split(',').map((r) => r.trim().toLowerCase()) || [];
  const langKey = getLangKeyForMarket(currentLang);
  return markets
    .filter((market) => supportedRegions.includes(market.marketCode?.toLowerCase()))
    .map((market) => ({
      label: getMarketLabel(market, langKey, currentLang.prefix),
      value: market.marketCode,
      marketCode: market.marketCode,
      prefix: market.prefix,
      url: '#',
    }))
    .sort((a, b) => a.label.localeCompare(b.label, langKey));
}

function createDropdown(
  label,
  placeholder,
  items,
  onSelect,
  noResultLabel,
  isSelected,
  filterOptions,
  showGlobe,
  analyticsLabel,
  getAnalyticsSelectEventName,
  { focusOnPointerOpen = true, routeWheelToList = false, fitAboveGnav = false } = {},
) {
  const { miloLibs, codeRoot } = getConfig();
  const base = miloLibs || codeRoot;
  const createIcon = (cls, file, alt) => createTag('img', { class: cls, src: `${base}/ui/img/${file}`, alt });

  const container = createTag('div', { class: 'market-selector-dropdown' });
  const button = createTag('button', {
    class: 'market-selector-button',
    'aria-haspopup': 'listbox',
    'aria-expanded': 'false',
    type: 'button',
    tabindex: '0',
  });
  if (showGlobe) button.append(createIcon('market-selector-globe', 'globe.svg', 'globe'));
  const labelSpan = createTag('span');
  labelSpan.textContent = label;
  button.append(labelSpan);

  const popover = createTag('div', {
    class: 'market-selector-popover',
    ...(analyticsLabel ? { 'data-analytics-label': analyticsLabel } : {}),
  });
  const dragHandle = createTag('div', { class: 'market-selector-drag-handle' });
  const dragHandleBar = createTag('div', { class: 'market-selector-drag-handle-bar' });
  dragHandle.append(dragHandleBar);
  const searchContainer = createTag('div', { class: 'market-selector-search' });
  const searchInputWrapper = createTag('div', { class: 'search-input-wrapper' });

  const searchIcon = createTag('img', {
    class: 'search-icon',
    src: `${base}/ui/img/search.svg`,
    alt: 'search',
  });

  const listboxId = `${analyticsLabel}-listbox`;

  const list = createTag('ul', {
    class: 'market-selector-list',
    role: 'listbox',
    id: listboxId,
    tabindex: '0',
  });
  const searchInput = createTag('input', {
    type: 'text',
    placeholder,
    class: 'search-input',
    'aria-autocomplete': 'list',
    'aria-controls': listboxId,
    autocomplete: 'off',
  });

  searchInputWrapper.append(searchIcon, searchInput);
  searchContainer.append(searchInputWrapper);

  popover.append(dragHandle, searchContainer, list);
  container.append(button, popover);

  function onPopoverWheel(e) {
    if (e.ctrlKey || popover.dataset.open !== 'true') return;
    e.stopPropagation();
    if (list.contains(e.target)) return;
    e.preventDefault();
    let delta = e.deltaY;
    if (e.deltaMode === WheelEvent.DOM_DELTA_LINE) delta *= 16;
    else if (e.deltaMode === WheelEvent.DOM_DELTA_PAGE) delta *= list.clientHeight;
    list.scrollTop += delta;
  }

  if (routeWheelToList) popover.addEventListener('wheel', onPopoverWheel, { passive: false });

  let fitFrame;
  let footerObserver;
  let scrollOnOpen = false;
  let openingScrollFrame;
  const desktopViewport = fitAboveGnav ? window.matchMedia('(min-width: 601px)') : null;
  const isDesktopFit = () => fitAboveGnav && container.closest('.market-selector-c2')
    && container.closest('.global-footer:not(.mobile)')
    && desktopViewport?.matches;
  const clearFitStyles = () => {
    popover.style.removeProperty('--market-selector-height');
    popover.style.removeProperty('--market-selector-list-height');
    popover.classList.remove('fit-above-gnav', 'overlaps-gnav');
  };
  const cancelOpeningScroll = () => {
    if (openingScrollFrame) cancelAnimationFrame(openingScrollFrame);
    openingScrollFrame = undefined;
    window.removeEventListener('wheel', cancelOpeningScroll);
    window.removeEventListener('touchstart', cancelOpeningScroll);
  };
  const animateOpeningScroll = (distance) => {
    const start = window.scrollY;
    const started = performance.now();
    let expected = start;
    const step = (now) => {
      if (Math.abs(window.scrollY - expected) > 2) {
        cancelOpeningScroll();
        return;
      }
      const progress = Math.min((now - started) / 480, 1);
      expected = start - distance * (1 - (1 - progress) ** 3);
      window.scrollTo({ top: expected, behavior: 'instant' });
      if (progress < 1) openingScrollFrame = requestAnimationFrame(step);
      else cancelOpeningScroll();
    };
    window.addEventListener('wheel', cancelOpeningScroll, { passive: true });
    window.addEventListener('touchstart', cancelOpeningScroll, { passive: true });
    openingScrollFrame = requestAnimationFrame(step);
  };
  const updateFit = () => {
    fitFrame = undefined;
    if (popover.dataset.open !== 'true') return;
    if (!isDesktopFit()) {
      cancelOpeningScroll();
      clearFitStyles();
      scrollOnOpen = false;
      return;
    }

    popover.classList.add('fit-above-gnav');
    popover.style.removeProperty('--market-selector-height');
    popover.style.removeProperty('--market-selector-list-height');
    const normalListHeight = list.getBoundingClientRect().height;
    const normalHeight = popover.getBoundingClientRect().height;
    const chromeHeight = normalHeight - normalListHeight;
    const header = document.querySelector('header');
    const nav = header?.getBoundingClientRect();
    const visibleNav = nav && nav.bottom > 0 && nav.top < window.innerHeight
      && getComputedStyle(header).visibility !== 'hidden';
    const subnavCandidates = document.querySelectorAll(
      'header .feds-breadcrumbs-wrapper, header .feds-breadcrumbs,'
      + ' header .feds-localnav-bar, .feds-localnav',
    );
    let navBottom = visibleNav ? nav.bottom : 0;
    subnavCandidates.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.bottom > 0 && rect.top < window.innerHeight && rect.height > 0
        && getComputedStyle(el).visibility !== 'hidden'
        && getComputedStyle(el).display !== 'none') {
        navBottom = Math.max(navBottom, rect.bottom);
      }
    });
    const boundary = visibleNav ? navBottom + 8 : 8;

    if (scrollOnOpen) {
      scrollOnOpen = false;
      const needed = Math.max(0, boundary - popover.getBoundingClientRect().top);
      const buttonRoom = Math.max(
        0,
        window.innerHeight - button.getBoundingClientRect().bottom - 8,
      );
      const distance = Math.min(needed, window.scrollY, buttonRoom);
      if (distance > 0) {
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reducedMotion) window.scrollBy(0, -distance);
        else animateOpeningScroll(distance);
      }
    }

    // Keep room for any two adjacent options, including translated labels that wrap.
    const rows = [...list.children].map((item) => item.getBoundingClientRect().height
      + parseFloat(getComputedStyle(item).marginBottom));
    const pairHeight = rows.reduce((max, row, index) => (
      Math.max(max, row + (rows[index + 1] || 0))
    ), 0);
    const listStyle = getComputedStyle(list);
    const minimumListHeight = Math.min(normalListHeight, pairHeight
      + parseFloat(listStyle.paddingTop) + parseFloat(listStyle.paddingBottom));
    const available = popover.getBoundingClientRect().bottom - boundary - chromeHeight;
    const height = Math.max(minimumListHeight, Math.min(normalListHeight, available));
    if (height < normalListHeight) {
      popover.style.setProperty('--market-selector-list-height', `${height}px`);
      popover.style.setProperty('--market-selector-height', `${height + chromeHeight}px`);
    }
    const bounds = popover.getBoundingClientRect();
    popover.classList.toggle('overlaps-gnav', !!visibleNav
      && bounds.top < navBottom && bounds.bottom > nav.top
      && bounds.left < nav.right && bounds.right > nav.left);
  };
  const scheduleFit = () => {
    if (!fitFrame) fitFrame = requestAnimationFrame(updateFit);
  };
  const stopFit = () => {
    cancelOpeningScroll();
    window.removeEventListener('scroll', scheduleFit);
    window.removeEventListener('resize', scheduleFit);
    desktopViewport?.removeEventListener('change', scheduleFit);
    footerObserver?.disconnect();
    footerObserver = undefined;
    if (fitFrame) cancelAnimationFrame(fitFrame);
    fitFrame = undefined;
    scrollOnOpen = false;
    clearFitStyles();
  };
  if (fitAboveGnav) fitCleanups.set(popover, stopFit);

  const closePopoverElement = (popoverEl) => {
    if (popoverEl.dataset.open !== 'true') return;
    fitCleanups.get(popoverEl)?.();
    popoverEl.style.display = 'none';
    delete popoverEl.dataset.open;
    popoverEl.classList.remove('fixed-height');
    popoverEl.style.removeProperty('--dropdown-initial-height');
    popoverEl.style.removeProperty('transform');
    popoverEl.style.removeProperty('transition');
    const containerEl = popoverEl.parentElement;
    const btn = containerEl?.querySelector('.market-selector-button');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    const listEl = popoverEl.querySelector('.market-selector-list');
    if (listEl) listEl.removeAttribute('aria-activedescendant');
    const eventLabel = popoverEl.dataset.analyticsLabel || analyticsLabel;
    if (eventLabel) sendAnalyticsEvent(`${eventLabel}:dismissed`, 'dismissal');
  };

  const renderItems = (filteredItems) => {
    list.innerHTML = '';
    if (filteredItems.length === 0) {
      const noResult = createTag('li', { class: 'market-selector-item no-search-result-text' }, noResultLabel);
      list.append(noResult);
      if (fitAboveGnav && popover.dataset.open === 'true') scheduleFit();
      return;
    }
    filteredItems.forEach((item, idx) => {
      const selected = isSelected(item);
      const li = createTag('li', {
        class: `market-selector-item${selected ? ' selected' : ''}`,
        role: 'none',
        id: `${analyticsLabel}-option-${idx}`,
      });
      const a = createTag('a', {
        class: 'market-selector-link',
        role: 'option',
        'aria-selected': selected ? 'true' : 'false',
        href: item.url || '#',
        'data-market': item.marketCode || '',
        tabindex: '-1',
      });

      const span = createTag('span', { class: 'market-selector-item-text' });
      span.textContent = item.label;
      a.append(span);
      if (selected) a.append(createIcon('check-icon', 'checkmark.svg', 'selected'));

      a.addEventListener('mouseenter', () => {
        if (item.url && item.url !== '#' && item.value) {
          handleEvent({
            prefix: item.value,
            link: { href: item.url },
            callback: (url) => {
              if (a.href !== url) a.href = url;
            },
          });
        }
      });

      a.addEventListener('click', (e) => {
        e.preventDefault();
        const openInNewTab = e.ctrlKey || e.metaKey;
        if (getAnalyticsSelectEventName) {
          const eventName = getAnalyticsSelectEventName(item);
          if (eventName) sendAnalyticsEvent(eventName);
        }
        onSelect(item, { openInNewTab });
        if (!openInNewTab) {
          button.querySelector('span').textContent = item.label;
          closePopoverElement(popover);
        }
      });

      li.append(a);
      list.append(li);
    });
    if (fitAboveGnav && popover.dataset.open === 'true') scheduleFit();
  };

  renderItems(items);

  button.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = popover.dataset.open === 'true';
    if (isOpen) {
      closePopoverElement(popover);
    } else {
      if (analyticsLabel) sendAnalyticsEvent(`${analyticsLabel}:opened`);
      document.querySelectorAll('.market-selector-popover[data-open="true"]').forEach(closePopoverElement);
      popover.style.display = 'block';
      popover.style.transform = '';
      popover.style.transition = '';
      popover.dataset.open = 'true';
      button.setAttribute('aria-expanded', 'true');
      searchInput.value = '';
      const footer = container.closest('.global-footer');
      if (fitAboveGnav && footer && container.closest('.market-selector-c2')) {
        scrollOnOpen = true;
        window.addEventListener('scroll', scheduleFit, { passive: true });
        window.addEventListener('resize', scheduleFit);
        desktopViewport.addEventListener('change', scheduleFit);
        footerObserver = new MutationObserver(scheduleFit);
        footerObserver.observe(footer, {
          attributes: true,
          attributeFilter: ['class'],
        });
      }
      renderItems(items);
      const focusActiveLink = focusOnPointerOpen || e.detail === 0;
      requestAnimationFrame(() => {
        if (popover.dataset.open !== 'true') return;
        const popoverHeight = popover.offsetHeight;
        popover.style.setProperty('--dropdown-initial-height', `${popoverHeight}px`);
        popover.classList.add('fixed-height');
        popover.setAttribute('tabindex', '-1');
        const selectedLi = list.querySelector('.market-selector-item.selected');
        const firstLi = list.querySelector('.market-selector-item');
        const activeLi = selectedLi || firstLi;
        const activeLink = activeLi?.querySelector('.market-selector-link');
        list.setAttribute('aria-activedescendant', activeLi?.id || '');
        if (activeLink && focusActiveLink) {
          if (isDesktopFit()) {
            activeLink.focus({ preventScroll: true });
            const bounds = activeLink.getBoundingClientRect();
            const listBounds = list.getBoundingClientRect();
            if (bounds.top < listBounds.top) list.scrollTop += bounds.top - listBounds.top;
            if (bounds.bottom > listBounds.bottom) {
              list.scrollTop += bounds.bottom - listBounds.bottom;
            }
          } else {
            activeLink.focus();
          }
        }
      });
    }
  });

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === ' ') e.stopPropagation();
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const selected = list.querySelector('.market-selector-item.selected .market-selector-link');
      const first = list.querySelector('.market-selector-link');
      const toFocus = selected || first;
      if (toFocus) {
        toFocus.focus();
        list.setAttribute('aria-activedescendant', toFocus.parentElement.id);
      }
    }
  });

  searchInput.addEventListener('focus', () => {
    if (miloLangIsKeyboard) {
      searchInputWrapper?.classList.add('focus-visible');
    } else {
      searchInputWrapper?.classList.remove('focus-visible');
    }
  });
  searchInput.addEventListener('blur', () => {
    searchInputWrapper?.classList.remove('focus-visible');
  });

  searchInput.addEventListener('input', debounce((e) => {
    const searchTerm = normalizeText(e.target.value.trim());
    const filtered = items.filter((item) => filterOptions(item, searchTerm));
    renderItems(filtered);
  }, 200));

  list.addEventListener('keydown', (e) => {
    const focused = document.activeElement;
    if (!focused.classList.contains('market-selector-link')) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = focused.parentElement.nextElementSibling?.querySelector('.market-selector-link');
      if (next) {
        next.focus();
        list.setAttribute('aria-activedescendant', next.parentElement.id);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = focused.parentElement.previousElementSibling?.querySelector('.market-selector-link');
      if (prev) {
        prev.focus();
        list.setAttribute('aria-activedescendant', prev.parentElement.id);
      } else {
        searchInput.focus();
        list.setAttribute('aria-activedescendant', '');
      }
    }
  });

  const onOutsideClick = (e) => {
    if (popover.dataset.open === 'true' && !e.target.closest('.market-selector-dropdown')) {
      closePopoverElement(popover);
    }
  };
  document.addEventListener('click', onOutsideClick);

  popover.addEventListener('focusout', (e) => {
    const nextFocused = e.relatedTarget;
    if (!popover.contains(nextFocused) && nextFocused !== button) {
      closePopoverElement(popover);
    }
  });

  popover.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closePopoverElement(popover);
      button.focus();
    }
  });
  const onEscapeFromButton = (e) => {
    if (e.key !== 'Escape' || popover.dataset.open !== 'true') return;
    e.preventDefault();
    e.stopPropagation();
    closePopoverElement(popover);
    button.focus();
  };
  const onEscapeOutside = (e) => {
    if (!container.contains(e.target)) onEscapeFromButton(e);
  };
  if (!focusOnPointerOpen) {
    button.addEventListener('keydown', onEscapeFromButton);
    document.addEventListener('keydown', onEscapeOutside, true);
  }
  // Mobile: drag handle or list-at-top swipe down to close; popover follows finger, then animates
  const MIN_DRAG_PX = 5;
  const SWIPE_DOWN_THRESHOLD = 100;
  const CLOSE_ANIMATION_MS = 300;
  let dragStartY = 0;
  let dragTouchId = null;
  let isDraggingHandle = false;
  let hasDraggedHandle = false;
  let listDragStartY = 0;
  let listTouchId = null;
  let listDragActive = false;
  let hasDraggedList = false;
  const dragListeners = {};

  function removeDragListeners() {
    document.removeEventListener('touchmove', dragListeners.move);
    document.removeEventListener('touchend', dragListeners.end);
    document.removeEventListener('touchcancel', dragListeners.end);
  }

  function onTouchMove(e) {
    if (!isDraggingHandle || dragTouchId == null) return;
    const touch = Array.from(e.touches).find((t) => t.identifier === dragTouchId);
    if (!touch) return;
    const deltaY = Math.max(0, touch.clientY - dragStartY);
    if (deltaY > MIN_DRAG_PX) hasDraggedHandle = true;
    popover.style.transition = 'none';
    popover.style.transform = `translateY(${deltaY}px)`;
  }

  function finishDragGesture(clientY, startY, fromHandle) {
    const deltaY = Math.max(0, clientY - startY);
    const hasDragged = fromHandle ? hasDraggedHandle : hasDraggedList;
    isDraggingHandle = false;
    dragTouchId = null;
    listDragActive = false;
    hasDraggedHandle = false;
    hasDraggedList = false;
    if (fromHandle) removeDragListeners();

    popover.style.transition = `transform ${CLOSE_ANIMATION_MS}ms ease`;

    if (hasDragged && deltaY >= SWIPE_DOWN_THRESHOLD) {
      popover.style.transform = 'translateY(100%)';
      popover.addEventListener('transitionend', function onClosed() {
        popover.removeEventListener('transitionend', onClosed);
        closePopoverElement(popover);
        button.focus();
      }, { once: true });
    } else {
      popover.style.transform = 'translateY(0)';
    }
  }

  function onDragEnd(clientY) {
    if (!isDraggingHandle) return;
    finishDragGesture(clientY, dragStartY, true);
  }

  function onTouchEnd(e) {
    if (!e.changedTouches?.length || e.changedTouches[0].identifier !== dragTouchId) return;
    if (popover.dataset.open !== 'true') {
      isDraggingHandle = false;
      dragTouchId = null;
      removeDragListeners();
      return;
    }
    onDragEnd(e.changedTouches[0].clientY);
  }

  dragListeners.move = onTouchMove;
  dragListeners.end = onTouchEnd;

  dragHandle.addEventListener('touchstart', (e) => {
    if (e.touches.length === 0) return;
    isDraggingHandle = true;
    hasDraggedHandle = false;
    dragStartY = e.touches[0].clientY;
    dragTouchId = e.touches[0].identifier;
    document.addEventListener('touchmove', dragListeners.move, { passive: true });
    document.addEventListener('touchend', dragListeners.end, { passive: true });
    document.addEventListener('touchcancel', dragListeners.end, { passive: true });
  }, { passive: true });

  dragHandle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    isDraggingHandle = true;
    hasDraggedHandle = false;
    dragStartY = e.clientY;

    const onMouseMove = (moveEvent) => {
      if (!isDraggingHandle) return;
      const deltaY = Math.max(0, moveEvent.clientY - dragStartY);
      if (deltaY > MIN_DRAG_PX) hasDraggedHandle = true;
      popover.style.transition = 'none';
      popover.style.transform = `translateY(${deltaY}px)`;
    };

    const onMouseUp = (upEvent) => {
      finishDragGesture(upEvent.clientY, dragStartY, true);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  });

  // List: when scrolled to top, swipe down to close (same animation as handle)
  function onListTouchMove(e) {
    if (listTouchId == null) return;
    const touch = Array.from(e.touches).find((t) => t.identifier === listTouchId);
    if (!touch) return;
    const deltaY = touch.clientY - listDragStartY;
    if (listDragActive) {
      if (deltaY > MIN_DRAG_PX) hasDraggedList = true;
      e.preventDefault();
      popover.style.transition = 'none';
      popover.style.transform = `translateY(${Math.max(0, deltaY)}px)`;
    } else if (list.scrollTop === 0 && deltaY > 0) {
      listDragActive = true;
      if (deltaY > MIN_DRAG_PX) hasDraggedList = true;
      e.preventDefault();
      popover.style.transition = 'none';
      popover.style.transform = `translateY(${deltaY}px)`;
    }
  }

  // List: when scrolled to top, swipe down to close
  function onListTouchEnd(e) {
    if (!e.changedTouches?.length || e.changedTouches[0].identifier !== listTouchId) return;
    const { clientY } = e.changedTouches[0];
    listTouchId = null;
    if (popover.dataset.open !== 'true') return;
    if (!listDragActive) return;
    finishDragGesture(clientY, listDragStartY, false);
  }

  list.addEventListener('touchstart', (e) => {
    if (e.touches.length === 0) return;
    listDragStartY = e.touches[0].clientY;
    listTouchId = e.touches[0].identifier;
    listDragActive = false;
    hasDraggedList = false;
  }, { passive: true });

  list.addEventListener('touchmove', onListTouchMove, { passive: false });

  list.addEventListener('touchend', onListTouchEnd, { passive: true });
  list.addEventListener('touchcancel', onListTouchEnd, { passive: true });

  return {
    container,
    updateItems: renderItems,
    button,
    cleanup: () => {
      if (fitAboveGnav) {
        stopFit();
        fitCleanups.delete(popover);
      }
      document.removeEventListener('click', onOutsideClick);
      if (!focusOnPointerOpen) {
        button.removeEventListener('keydown', onEscapeFromButton);
        document.removeEventListener('keydown', onEscapeOutside, true);
      }
      removeDragListeners();
      if (routeWheelToList) popover.removeEventListener('wheel', onPopoverWheel);
    },
  };
}

export default async function init(block, {
  onCleanup,
  focusOnPointerOpen = true,
  routeWheelToList = false,
  fitAboveGnav = false,
} = {}) {
  const config = await getMarketConfig();
  if (!config || !config.languages?.length) {
    if (onCleanup) throw new Error('Market selector configuration is missing languages');
    block.innerHTML = '';
    return;
  }

  const markets = await loadMarketsData();
  if (!markets?.length) {
    if (onCleanup) throw new Error('Market selector configuration is missing markets');
    block.innerHTML = '';
    return;
  }

  const placeholders = block.querySelectorAll('p');
  const labels = {
    searchLanguage: placeholders[0]?.textContent.trim() || 'Search Language',
    searchMarket: placeholders[1]?.textContent.trim() || 'Search Market',
    noResultLanguage: placeholders[2]?.textContent.trim() || 'No results for language',
    noResultMarket: placeholders[3]?.textContent.trim() || 'No results for market',
  };

  const { locale, locales } = getConfig();
  const currentPrefix = locale?.prefix || '';
  const currentLang = marketsLangForLocale(config, locale) || config.languages[0];

  const visitorMarketCode = await getValidatedMarket();
  let currentMarketCode = visitorMarketCode;
  const commerceService = document.head.querySelector('mas-commerce-service');

  // Baby sites with geo detection off: MAS prices from the page locale; keep the selector in sync.
  if (commerceService && locale?.base !== undefined) {
    const { isMasGeoDetectionEnabled, getMiloLocaleSettings } = await import('../merch/merch.js');
    const pageCountry = !isMasGeoDetectionEnabled() && getMiloLocaleSettings(locale).country;
    if (pageCountry) currentMarketCode = pageCountry.toLowerCase();
  }

  commerceService?.setAttribute('country', currentMarketCode.toUpperCase());
  const currentMarket = getCurrentMarket(markets, currentMarketCode, currentLang);

  const onLanguageSelect = (langOption, opts) => (
    handleLanguageSelect(langOption, config, visitorMarketCode, opts)
  );
  const onMarketSelect = (marketItem, opts) => (
    handleMarketSelect(marketItem, config, currentLang, currentPrefix, opts)
  );

  const languageOptions = getLanguageOptions(config.languages, currentLang);
  const marketOptions = getMarketOptions(markets, currentLang);
  const marketLangKey = getLangKeyForMarket(currentLang);
  const currentMarketLabel = getMarketLabel(currentMarket, marketLangKey, currentLang.prefix);

  const languageFilter = (item, searchTerm) => filterLang(item, searchTerm, locales);

  const langDropdown = createDropdown(
    currentLang.group || currentLang.nativeName || currentLang.langName,
    labels.searchLanguage,
    languageOptions,
    onLanguageSelect,
    labels.noResultLanguage,
    (item) => (item.value || '') === (currentLang.prefix || ''),
    languageFilter,
    true,
    'language-selector',
    (item) => `language-switch:${item.value || 'us'}`,
    { focusOnPointerOpen, routeWheelToList, fitAboveGnav },
  );

  const marketDropdown = createDropdown(
    currentMarketLabel,
    labels.searchMarket,
    marketOptions,
    onMarketSelect,
    labels.noResultMarket,
    (item) => (item.value?.toLowerCase() || '') === (currentMarket.marketCode?.toLowerCase() || ''),
    filterMarket,
    false,
    'market-selector',
    (item) => `market-switch:${item.value}`,
    { focusOnPointerOpen, routeWheelToList, fitAboveGnav },
  );

  const wrapper = createTag('div', { class: 'market-selector-wrapper' });
  wrapper.append(langDropdown.container, marketDropdown.container);
  block.innerHTML = '';
  block.classList.add('feds-regionPicker-wrapper');
  block.append(wrapper);
  onCleanup?.(() => {
    langDropdown.cleanup();
    marketDropdown.cleanup();
  });
}
