import { createTag, getConfig, loadBlock, MILO_EVENTS } from '../../../utils/utils.js';
import { getBlogSections, groupHeader, loadReplaceKey } from '../blog-header-c2/blog-utils.js';

const sectionTrackers = new WeakMap();
const authoredConfigs = new WeakMap();
const pendingInitializations = new WeakMap();
const deferredInitializations = new WeakSet();
const pendingMeasures = new WeakMap();
const ARTICLE_CLASSES = ['blog-article-section', 'blog-article-start', 'blog-article-end'];
// The headings' scroll-margin gap (--s2a-spacing-lg).
const SCROLL_GAP = 24;
const STILL_FRAMES = 10;
const LANDING_LIMIT = 3000;
const LANDING_SLACK = 2;
const HEADING_SLACK = 1;
let latestJump = 0;
const SECTION_HEADINGS = ':scope > .content h2, :scope > .rich-content h2, :scope > .aside-c2 h2';
// Authored labels name these H2s in order, as on C1 pages; copy blocks' headings keep their text.
// `:scope > h2` is a heading whose section has not wrapped its content yet.
const LABELLED_HEADINGS = ':scope > h2, :scope > .content h2';

function getAuthoredConfig(block) {
  if (!authoredConfigs.has(block)) {
    const [firstRow, secondRow] = block.querySelectorAll(':scope > div:not(.blog-related-content-c2)');
    const listFirst = firstRow && (
      firstRow.querySelector('ol, ul') || /^\s*1\.(?:\s|$)/.test(firstRow.textContent)
    );
    const [headingRow, labelsRow] = [undefined, firstRow, secondRow].slice(listFirst ? 0 : 1);
    const list = labelsRow?.querySelector('ol, ul');
    let labels = [];
    if (list) {
      labels = [...list.querySelectorAll(':scope > li')].map((item) => item.textContent);
    } else if (labelsRow) {
      const content = labelsRow.cloneNode(true);
      content.querySelectorAll('p, br').forEach((element) => element.after('\n'));
      labels = content.textContent.split(/\r?\n/)
        .filter((line) => line.trim())
        .map((line) => line.trim().replace(/^\d+\.\s*/, ''));
    }
    authoredConfigs.set(block, {
      heading: headingRow?.textContent.trim(),
      labels: labels.map((label) => {
        const text = label.trim();
        return text.toLowerCase() === 'no change' ? '' : text;
      }),
    });
  }
  return authoredConfigs.get(block);
}

function isUniqueId(id, heading) {
  return document.getElementById(id) === heading
    && document.querySelectorAll(`#${CSS.escape(id)}`).length === 1;
}

const closedBarHeights = new WeakMap();

// The space the sticky bar takes from the page: its least height in flow, its height while
// floating. An open floating list covers the page, so the bar keeps its closed height then.
function getBarHeight(nav) {
  const style = getComputedStyle(nav);
  if (style.position !== 'sticky') return 0;
  const { height } = nav.getBoundingClientRect();
  const least = parseFloat(style.minBlockSize) || height;
  if (!nav.classList.contains('is-floating')) return least;
  if (nav.querySelector('.blog-side-navigation-toggle')?.getAttribute('aria-expanded') !== 'true') {
    closedBarHeights.set(nav, height);
    return height;
  }
  return closedBarHeights.get(nav) ?? least;
}

// Lenis, milo's smooth scroll on C2 pages, takes every wheel; scrollers in the block keep theirs.
function keepWheelInScrollers(event) {
  if (event.ctrlKey || !event.deltaY) return;
  for (let node = event.target; node instanceof Element; node = node.parentElement) {
    const room = event.deltaY > 0
      ? node.scrollHeight - node.clientHeight - node.scrollTop >= 1
      : node.scrollTop >= 1;
    if (room && /auto|scroll/.test(getComputedStyle(node).overflowY)) {
      event.stopPropagation();
      return;
    }
    if (node === event.currentTarget) return;
  }
}

// Resolves when the page stops scrolling: true if a person scrolled, tapped or pressed a key.
function scrollSettled() {
  return new Promise((resolve) => {
    const inputs = ['wheel', 'touchstart', 'mousedown', 'keydown'];
    const started = performance.now();
    const start = window.scrollY;
    // Where scrollend fires, a page that moved has landed only at scrollend.
    const ends = 'onscrollend' in window;
    let moved = false;
    let last = start;
    let still = 0;
    let frame = 0;
    let interrupted = false;
    const interrupt = () => { interrupted = true; };
    const done = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scrollend', done);
      inputs.forEach((type) => window.removeEventListener(type, interrupt, true));
      resolve(interrupted);
    };
    const check = () => {
      if (window.scrollY !== start) moved = true;
      still = window.scrollY === last ? still + 1 : 0;
      last = window.scrollY;
      const landed = still >= STILL_FRAMES && !(ends && moved);
      if (landed || performance.now() - started > LANDING_LIMIT) done();
      else frame = requestAnimationFrame(check);
    };
    window.addEventListener('scrollend', done);
    inputs.forEach((type) => {
      window.addEventListener(type, interrupt, { capture: true, passive: true });
    });
    frame = requestAnimationFrame(check);
  });
}

// Resolves true once the heading is in place. Content growing above it, or another script's
// instant scroll (milo's focus helper), can stop a smooth scroll short, so an instant scroll
// finishes it unless a person scrolled or the page left the jump's path.
async function scrollToSection(heading, block) {
  latestJump += 1;
  const jump = latestJump;
  const nav = block.querySelector('nav');
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // As milo's scrollToHashedElement measures it.
  let navigationHeight = document.querySelector('.global-navigation')?.offsetHeight || 0;
  const federal = getConfig().federal?.fedsGlobalNavigation;
  if (federal) navigationHeight = (await federal)?.getGnavHeight?.() ?? navigationHeight;
  const pageTop = () => heading.getBoundingClientRect().top + window.scrollY;
  const target = () => pageTop() - navigationHeight - (getBarHeight(nav) + SCROLL_GAP);
  const reachable = () => {
    const { scrollHeight, clientHeight } = document.scrollingElement || document.documentElement;
    return Math.max(0, Math.min(target(), scrollHeight - clientHeight));
  };
  const from = window.scrollY;
  const headingTop = pageTop();
  const sent = reachable();
  window.scrollTo({ top: target(), behavior: smooth ? 'smooth' : 'instant' });
  if (!smooth) return true;
  const interrupted = await scrollSettled();
  if (interrupted || jump !== latestJump || !heading.isConnected) return false;
  // Scroll anchoring moves the page by what grew above the heading.
  const grown = pageTop() - headingTop;
  const low = Math.min(from, sent) + Math.min(0, grown) - LANDING_SLACK;
  const high = Math.max(from, sent) + Math.max(0, grown) + LANDING_SLACK;
  if (window.scrollY < low || window.scrollY > high) return false;
  if (Math.abs(reachable() - window.scrollY) > HEADING_SLACK) {
    window.scrollTo({ top: target(), behavior: 'instant' });
  }
  return true;
}

function getArticleSections(headerSection, block) {
  return getBlogSections(headerSection).filter((section) => !section.contains(block));
}

// The sections stay in place in main, where section analytics (daa-lh) and MEP's positional
// selectors count them; classes lay them out beside the nav.
function markArticle(main, sections) {
  main.querySelectorAll(`:scope > .${ARTICLE_CLASSES[0]}`)
    .forEach((section) => section.classList.remove(...ARTICLE_CLASSES));
  sections.forEach((section) => section.classList.add(ARTICLE_CLASSES[0]));
  sections[0]?.classList.add(ARTICLE_CLASSES[1]);
  sections.at(-1)?.classList.add(ARTICLE_CLASSES[2]);
}

function addHeadingClasses(sections) {
  sections.forEach((section) => {
    // A pending section's content isn't wrapped yet; decorateContent later moves these same
    // headings into .content, class and all.
    section.querySelectorAll(':scope > h2, :scope > .content > h2').forEach((heading) => {
      if (![...heading.classList].some((name) => name.startsWith('heading-'))) {
        heading.classList.add('heading-3');
      }
    });
  });
}

function unmarkArticle(main, block) {
  markArticle(main, []);
  block.style.removeProperty('--blog-c2-side-navigation-track-size');
  ['--blog-c2-side-navigation-height', '--blog-c2-side-navigation-block-size', '--blog-c2-side-navigation-overflow-size',
    '--blog-c2-side-navigation-summary-offset', '--blog-c2-side-navigation-pending-rows'].forEach((name) => main.style.removeProperty(name));
}

function getPendingHeadings(sections) {
  return sections.flatMap((section) => (
    [...section.querySelectorAll(`:scope > h2, ${SECTION_HEADINGS}`)]
  )).filter((heading) => (
    heading.textContent.trim() && !heading.closest('nav, .fragment, [hidden], [aria-hidden="true"]')
  ));
}

function countPendingRows(block, headings) {
  if (block.classList.contains('collapsed')) return 1;
  return Math.max(1, headings.length);
}

function getLabelledHeadings(headings, sections) {
  const labelled = new Set(sections.flatMap((section) => (
    [...section.querySelectorAll(LABELLED_HEADINGS)]
  )));
  return headings.filter((heading) => labelled.has(heading));
}

function getTitles(headings, labelledHeadings, labels) {
  return headings.map((heading) => {
    const labelIndex = labelledHeadings.indexOf(heading);
    return (labelIndex >= 0 && labels[labelIndex]) || heading.textContent.trim();
  });
}

function setSize(element, name, size) {
  const value = `${size}px`;
  if (element.style.getPropertyValue(name) !== value) element.style.setProperty(name, value);
}

function getStackedSize(panel) {
  return [...panel.children].reduce((total, child) => {
    if (child.hidden || getComputedStyle(child).display === 'none') return total;
    const style = getComputedStyle(child);
    return total + child.offsetHeight
      + parseFloat(style.marginBlockStart) + parseFloat(style.marginBlockEnd);
  }, 0);
}

// A stand-in for the panel init builds, measured while the sections load: keep the two in step.
function buildPendingPanel(block, label, titles) {
  const collapsed = block.classList.contains('collapsed');
  const items = titles.map((title, index) => {
    const text = createTag('span', { class: 'blog-side-navigation-label' });
    text.textContent = title;
    const link = createTag('a', index ? null : { 'aria-current': 'location' }, text);
    const item = createTag('li', null, link);
    item.hidden = collapsed && index > 0;
    return item;
  });
  if (items.length > 1) {
    const icon = createTag('span', { class: 'blog-side-navigation-toggle-icon' });
    items[0].append(createTag('button', {
      class: 'blog-side-navigation-toggle',
      type: 'button',
      'aria-expanded': String(!collapsed),
    }, icon));
  }
  const title = createTag('strong');
  title.textContent = label;
  return createTag('div', { class: 'blog-side-navigation-panel' }, [
    createTag('p', null, title),
    createTag('nav', null, createTag('ul', null, items)),
  ]);
}

function reservePending(block, headings, sections) {
  if (!headings.length) return;
  const main = block.closest('main');
  const { heading, labels } = getAuthoredConfig(block);
  const titles = getTitles(headings, getLabelledHeadings(headings, sections), labels);
  const measure = () => {
    pendingMeasures.delete(block);
    if (!block.isConnected) return;
    // The label placeholder isn't loaded yet; its fallback takes the same one line.
    const panel = buildPendingPanel(block, heading || 'jump to section', titles);
    const { hidden } = block;
    // Shown and removed in the same task, so never painted.
    block.hidden = false;
    block.append(panel);
    if (getComputedStyle(panel).display === 'contents' && block.getClientRects().length) {
      setSize(main, '--blog-c2-side-navigation-block-size', getStackedSize(panel));
    }
    panel.remove();
    block.hidden = hidden;
  };
  const section = block.closest('.section');
  if (!section?.dataset.status) {
    measure();
    return;
  }
  // The header's section is hidden while it loads; measure as it shows, before the article.
  const observer = new MutationObserver(() => {
    if (section.dataset.status) return;
    observer.disconnect();
    measure();
  });
  observer.observe(section, { attributes: true, attributeFilter: ['data-status'] });
  pendingMeasures.set(block, () => observer.disconnect());
}

// blog-related-content-c2 stays hidden until this places it.
function placeRelatedContent(related, panel, stacked) {
  const main = panel.closest('main');
  const end = stacked && main.querySelector(':scope > .blog-article-end');
  const placement = end ? 'end' : 'rail';
  if (!end) {
    if (related.parentElement !== panel) panel.append(related);
  } else {
    const tags = [...main.querySelectorAll(':scope > .blog-article-section .blog-tag-cta')].at(-1);
    if (tags) {
      if (tags.nextElementSibling !== related) tags.after(related);
    } else if (related.parentElement !== end) {
      end.append(related);
    }
  }
  // Only on a change: the panel's observer sees every attribute write, even of the same value.
  if (related.dataset.placement !== placement) related.dataset.placement = placement;
}

function trackActiveSection(block, headings, collapseControls, relatedContent) {
  const links = [...block.querySelectorAll('nav > ul > li > a')];
  const navigation = document.querySelector('.global-navigation');
  const jumpNavigation = block.querySelector('nav');
  const panel = block.querySelector('.blog-side-navigation-panel');
  const main = block.closest('main');
  let currentIndex = -1;
  let frame = 0;
  let measure = true;
  let headingTops = [];
  let scrollMargin = 0;
  let stickyTop;
  let inFlowSize = 0;
  const setActiveIndex = (index) => {
    if (index === currentIndex) return;
    links[currentIndex]?.removeAttribute('aria-current');
    links[index].setAttribute('aria-current', 'location');
    currentIndex = index;
    collapseControls?.setActiveIndex(index);
  };
  const update = () => {
    frame = 0;
    if (!block.isConnected) {
      sectionTrackers.get(block)?.();
      return;
    }
    const scrollTop = window.scrollY;
    if (measure) {
      const style = getComputedStyle(jumpNavigation);
      stickyTop = style.position === 'sticky' ? parseFloat(style.top) || 0 : undefined;
      main.style.setProperty('--blog-c2-side-navigation-height', `${getBarHeight(jumpNavigation)}px`);
      headingTops = headings.map((heading) => heading.getBoundingClientRect().top + scrollTop);
      scrollMargin = parseFloat(getComputedStyle(headings[0]).scrollMarginTop) || 0;
      measure = false;
    }
    const navigationBottom = navigation?.getBoundingClientRect().bottom || 0;
    const bounds = stickyTop === undefined ? undefined : jumpNavigation.getBoundingClientRect();
    const floating = !!bounds && bounds.top <= stickyTop + 1 && bounds.bottom > stickyTop;
    jumpNavigation.classList.toggle('is-floating', floating);
    collapseControls?.setFloating(floating);
    const offset = scrollTop + Math.max(navigationBottom, scrollMargin) + 1;
    let activeIndex = 0;
    headingTops.forEach((top, index) => {
      if (top <= offset) activeIndex = index;
    });
    setActiveIndex(activeIndex);
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  const invalidate = () => {
    measure = true;
    schedule();
  };
  // The article moves with the reserved sizes, so set them before measuring the track.
  const navSection = block.closest('.section');
  const reserve = () => {
    const stacked = getComputedStyle(panel).display === 'contents';
    if (relatedContent) placeRelatedContent(relatedContent, panel, stacked);
    // The floating bar shows one row, but the jump section keeps its place in the article.
    const floating = stacked && jumpNavigation.classList.contains('is-floating');
    const measured = stacked && !floating ? getStackedSize(panel) : 0;
    const size = floating ? inFlowSize : measured;
    inFlowSize = size;
    setSize(main, '--blog-c2-side-navigation-block-size', size);
    const summary = stacked
      && main.querySelector(':scope > .blog-article-start > .blog-ai-summary:first-child');
    const summaryBottom = summary
      ? summary.getBoundingClientRect().bottom - block.getBoundingClientRect().top : 0;
    setSize(main, '--blog-c2-side-navigation-summary-offset', Math.max(0, summaryBottom));
    const end = main.querySelector(':scope > .blog-article-end') || navSection;
    const overflow = parseFloat(main.style.getPropertyValue('--blog-c2-side-navigation-overflow-size')) || 0;
    const navBottom = navSection.getBoundingClientRect().bottom;
    const articleHeight = end.getBoundingClientRect().bottom - overflow - navBottom;
    let panelBottom = 0;
    if (!stacked) {
      const trackTop = block.getBoundingClientRect().top - navBottom;
      panelBottom = trackTop + panel.offsetTop + panel.offsetHeight
        + parseFloat(getComputedStyle(block).paddingBlockEnd);
    }
    const extra = Math.max(0, panelBottom - articleHeight);
    setSize(main, '--blog-c2-side-navigation-overflow-size', extra);
    setSize(block, '--blog-c2-side-navigation-track-size', Math.max(0, articleHeight + extra));
  };
  const resize = () => {
    reserve();
    invalidate();
  };
  // Reserve as soon as the panel's content changes, before layout: resizing the page inside a
  // ResizeObserver callback logs a "ResizeObserver loop" error.
  const panelChangeObserver = new MutationObserver(reserve);
  panelChangeObserver.observe(panel, {
    attributes: true,
    characterData: true,
    childList: true,
    subtree: true,
  });
  const observer = new ResizeObserver(resize);
  sectionTrackers.set(block, () => {
    window.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', resize);
    observer.disconnect();
    panelChangeObserver.disconnect();
    cancelAnimationFrame(frame);
    collapseControls?.cleanup();
    sectionTrackers.delete(block);
  });
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', resize);
  // Not main: the reserved space resizes it, which would loop the observer.
  [navSection, ...main.querySelectorAll(':scope > .blog-article-section')]
    .forEach((section) => observer.observe(section));
  [...panel.children].forEach((child) => observer.observe(child));
  if (navigation) observer.observe(navigation);
  reserve();
  update();
  return { setActiveIndex, reserve };
}

function addCollapseControl(list, label, collapsed, nav) {
  if (list.children.length <= 1) return undefined;

  list.id = 'blog-side-navigation-sections';
  while (document.getElementById(list.id)) list.id += '-1';
  const icon = createTag('span', { class: 'blog-side-navigation-toggle-icon', 'aria-hidden': 'true' });
  const button = createTag('button', {
    class: 'blog-side-navigation-toggle',
    type: 'button',
    'aria-label': label,
    // No aria-controls: a collapsed list still shows its current item.
    'aria-expanded': 'true',
  }, icon);
  const items = [...list.children];
  items[0].append(button);
  const tablet = window.matchMedia('(width >= 1024px)');
  const expanded = { tablet: !collapsed, mobile: !collapsed, floating: false };
  let floating = false;
  let activeIndex = 0;
  const getState = () => {
    if (tablet.matches) return 'tablet';
    return floating ? 'floating' : 'mobile';
  };
  const render = () => {
    const collapsible = !tablet.matches || items.length > 3;
    const open = !collapsible || expanded[getState()];
    const focusedElement = document.activeElement;
    const visibleItem = open ? items[0] : items[activeIndex];
    visibleItem.hidden = false;
    // Removed, not hidden: a hidden button would still be focusable.
    if (!collapsible) {
      button.remove();
    } else if (button.parentElement !== visibleItem) {
      visibleItem.append(button);
      if (focusedElement === button) button.focus({ preventScroll: true });
    }
    if (!open && items.some((item, index) => (
      index !== activeIndex && item.contains(focusedElement)
    ))) {
      button.focus({ preventScroll: true });
    } else if (!button.isConnected && focusedElement === button) {
      visibleItem.querySelector('a').focus({ preventScroll: true });
    }
    button.setAttribute('aria-expanded', String(open));
    items.forEach((item, index) => { item.hidden = !open && index !== activeIndex; });
  };
  button.addEventListener('click', () => {
    const state = getState();
    expanded[state] = !expanded[state];
    render();
  });
  nav.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || getState() !== 'floating' || !expanded.floating) return;
    expanded.floating = false;
    render();
    button.focus({ preventScroll: true });
  });
  tablet.addEventListener('change', render);
  render();
  return {
    collapse() {
      if (getState() !== 'floating') return;
      expanded.floating = false;
      render();
    },
    setFloating(value) {
      if (value === floating) return;
      floating = value;
      expanded.floating = false;
      render();
    },
    setActiveIndex(index) {
      activeIndex = index;
      render();
    },
    cleanup() {
      tablet.removeEventListener('change', render);
    },
  };
}

// A nav in its own section (the C1 layout) moves next to the header, with its related content.
function moveToHeaderSection(block, header) {
  const section = block.closest('.section');
  if (section === header.closest('.section')) {
    if (block.parentElement !== section) return;
    const first = [...section.children].find((child) => child === block || child.contains(header));
    groupHeader(header);
    if (first === block) header.before(block);
    else header.after(block);
    return;
  }
  const related = section?.querySelector(':scope > .blog-related-content-c2');
  if (related) related.hidden = true;
  block.hidden = true;
  groupHeader(header);
  header.after(block, ...(related ? [related] : []));
}

// Loaded one at a time, sections wait as pending. Loaded in parallel, milo keeps each hidden,
// with a status, until it shows. The nav's own section counts once the nav has moved out of it:
// emptied, it isn't an article section; beside the AI summary, it still is, and still hidden.
function isArticleLoading(main, headerSection, block) {
  return !!main.querySelector(':scope > .section[data-status="pending"]')
    || getArticleSections(headerSection, block).some((section) => section.dataset.status);
}

export default async function init(el) {
  // By milo's deferred event every section has loaded, or failed and keeps its status for good.
  const deferred = deferredInitializations.delete(el);
  sectionTrackers.get(el)?.();
  pendingMeasures.get(el)?.();
  const main = el.closest('main');
  const header = main?.querySelector('.blog-header-c2');
  if (!header) {
    window.lana?.log('Blog side navigation requires a blog header.', {
      tags: 'blog-side-navigation-c2',
      severity: 'warning',
    });
    el.hidden = true;
    return;
  }

  moveToHeaderSection(el, header);
  const headerSection = header.closest('.section');
  if (!deferred && isArticleLoading(main, headerSection, el)) {
    // Place and size the sections while still hidden, so they reveal in their final column.
    el.classList.add('is-pending');
    const pendingSections = getArticleSections(headerSection, el);
    markArticle(main, pendingSections);
    addHeadingClasses(pendingSections);
    const pendingHeadings = getPendingHeadings(pendingSections);
    main.style.setProperty('--blog-c2-side-navigation-pending-rows', countPendingRows(el, pendingHeadings));
    reservePending(el, pendingHeadings, pendingSections);
    if (pendingInitializations.has(el)) return;
    const retry = () => {
      if (pendingInitializations.get(el) !== retry) return;
      pendingInitializations.delete(el);
      if (!el.isConnected) return;
      deferredInitializations.add(el);
      init(el).catch((error) => {
        window.lana?.log(`Blog side navigation failed to initialize: ${error.message}`, {
          tags: 'blog-side-navigation-c2',
          severity: 'error',
        });
      });
    };
    pendingInitializations.set(el, retry);
    document.addEventListener(MILO_EVENTS.DEFERRED, retry, { once: true });
    // A navigation built after milo's deferred event has already missed it.
    window.milo?.deferredPromise?.then(retry);
    return;
  }

  const pendingRetry = pendingInitializations.get(el);
  if (pendingRetry) {
    document.removeEventListener(MILO_EVENTS.DEFERRED, pendingRetry);
    pendingInitializations.delete(el);
  }

  const articleSections = getArticleSections(headerSection, el);
  addHeadingClasses(articleSections);
  const headings = articleSections.flatMap((section) => (
    [...section.querySelectorAll(SECTION_HEADINGS)]
  )).filter((heading) => (
    heading.textContent.trim()
    && !heading.closest('.blog-header-c2, nav, .fragment, [hidden], [aria-hidden="true"]')
    && el.compareDocumentPosition(heading) === Node.DOCUMENT_POSITION_FOLLOWING
  ));
  const labelledHeadings = getLabelledHeadings(headings, articleSections);
  const { heading: authoredHeading, labels } = getAuthoredConfig(el);
  delete el.dataset.failed;
  delete el.dataset.reason;
  if (labels.some(Boolean) && labels.length > labelledHeadings.length) {
    const message = `Blog side navigation: ${labels.length} list items for ${labelledHeadings.length} headings. `
      + 'Extra items have no destination heading and are ignored. Remove the extra items.';
    window.lana?.log(message, { tags: 'blog-side-navigation-c2', severity: 'warning' });
    if (getConfig().env?.name !== 'prod') {
      el.dataset.failed = 'true';
      el.dataset.reason = message;
    }
  }

  if (!headings.length) {
    el.classList.remove('is-pending');
    unmarkArticle(main, el);
    el.hidden = el.dataset.failed !== 'true';
    if (!el.hidden) el.replaceChildren();
    return;
  }

  const label = authoredHeading
    || await loadReplaceKey().then((replaceKey) => replaceKey('jump-to-section', getConfig()));
  const nav = createTag('nav', { 'aria-label': label });
  const list = createTag('ul');

  const titles = getTitles(headings, labelledHeadings, labels);
  headings.forEach((heading, index) => {
    const title = titles[index];
    let { id } = heading;
    // Keep an existing anchor so deep links survive, even under an authored jump label.
    if (!id || !isUniqueId(id, heading)) {
      const slug = title.normalize('NFC').toLowerCase()
        .replace(/[^\p{L}\p{N}\p{M}]+/gu, '-').replace(/^-|-$/g, '');
      const baseId = /^\d/.test(slug) ? `section-${slug}` : slug || `section-${index + 1}`;
      id = baseId;
      let suffix = 1;
      while (document.getElementById(id) && document.getElementById(id) !== heading) {
        id = `${baseId}-${suffix}`;
        suffix += 1;
      }
      heading.id = id;
    }
    const text = createTag('span', { class: 'blog-side-navigation-label' });
    text.textContent = title;
    const link = createTag('a', { href: `#${id}` }, text);
    list.append(createTag('li', null, link));
  });

  const collapseControls = addCollapseControl(list, label, el.classList.contains('collapsed'), nav);
  // Section analytics skips a block that holds another block (the related content), so the
  // links get their own labels, in milo's list format.
  import('../../../martech/attributes.js')
    .then(({ analyticsDecorateList }) => [...list.children].forEach(analyticsDecorateList))
    .catch((error) => {
      window.lana?.log(`Blog side navigation analytics failed: ${error.message}`, {
        tags: 'blog-side-navigation-c2',
        severity: 'error',
      });
    });
  const relatedContent = el.querySelector('.blog-related-content-c2')
    || el.closest('.section')?.querySelector(':scope > .blog-related-content-c2, :scope > .blog-header-group > .blog-related-content-c2')
    || articleSections.map((section) => section.querySelector('.blog-related-content-c2')).find(Boolean);
  nav.append(list);
  const title = createTag('strong');
  title.textContent = label;
  const panel = createTag('div', { class: 'blog-side-navigation-panel' }, [createTag('p', null, title), nav]);
  el.replaceChildren(panel);
  // One shared handler, so a re-init adds no second listener.
  el.addEventListener('wheel', keepWheelInScrollers, { passive: true });
  el.hidden = false;
  el.classList.remove('is-pending');
  markArticle(main, articleSections);
  if (relatedContent) panel.append(relatedContent);
  const sectionTracker = trackActiveSection(el, headings, collapseControls, relatedContent);
  const links = [...list.querySelectorAll(':scope > li > a')];
  nav.addEventListener('click', (event) => {
    const link = event.target.closest('a');
    const index = links.indexOf(link);
    if (index < 0 || event.button !== 0 || event.metaKey || event.ctrlKey
      || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const heading = headings[index];
    if (collapseControls && !window.matchMedia('(width >= 1024px)').matches) {
      sectionTracker.setActiveIndex(index);
      collapseControls.collapse();
      // Settle the reserved space before measuring the scroll target.
      sectionTracker.reserve();
    }
    if (window.location.hash !== link.hash) window.history.pushState(null, '', link.hash);
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    scrollToSection(heading, el).then((landed) => {
      // The section jumped to is current, whatever the scroll position suggests.
      if (landed) sectionTracker.setActiveIndex(index);
    }).catch((error) => {
      window.lana?.log(`Blog section scroll failed: ${error.message}`, {
        tags: 'blog-side-navigation-c2',
        severity: 'error',
      });
    });
  });
  if (relatedContent) {
    loadBlock(relatedContent).catch((error) => {
      window.lana?.log(`Blog related content failed to initialize: ${error.message}`, {
        tags: 'blog-related-content-c2',
        severity: 'error',
      });
    });
  }
  let linkedId = '';
  try {
    linkedId = decodeURIComponent(window.location.hash.slice(1));
  } catch {
    // A malformed fragment links to no heading.
  }
  const linkedHeading = linkedId && headings.find((heading) => heading.id === linkedId);
  if (linkedHeading) {
    scrollToSection(linkedHeading, el).catch((error) => {
      window.lana?.log(`Blog section scroll failed: ${error.message}`, {
        tags: 'blog-side-navigation-c2',
        severity: 'error',
      });
    });
  }
}
