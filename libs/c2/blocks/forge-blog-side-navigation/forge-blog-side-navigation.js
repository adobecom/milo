import { createTag, getConfig, loadBlock, MILO_EVENTS, scrollToHashedElement } from '../../../utils/utils.js';
import { replaceKey } from '../../../features/placeholders.js';
import { getBlogSections } from '../forge-blog-header/forge-blog-utils.js';

const sectionTrackers = new WeakMap();
const authoredConfigs = new WeakMap();
const pendingInitializations = new WeakMap();
const ARTICLE_CLASSES = ['blog-article-section', 'blog-article-start', 'blog-article-end'];
// Space kept above a heading scrolled to, as its scroll-margin does (--s2a-spacing-lg).
const SCROLL_GAP = 24;
// Section headings: the article's own copy, and the copy blocks that hold article sections.
const SECTION_HEADINGS = ':scope > .content h2, :scope > .rich-content h2, :scope > .aside-c2 h2';

function getAuthoredConfig(block) {
  if (!authoredConfigs.has(block)) {
    const [firstRow, secondRow] = block.querySelectorAll(':scope > div:not(.forge-blog-related-content)');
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

// replaceKey returns the key with spaces for dashes when no placeholder sheet has the row.
async function getLabel(key, fallback) {
  const label = await replaceKey(key, getConfig());
  return label === key.replaceAll('-', ' ') ? fallback : label;
}

function isUniqueId(id, heading) {
  return document.getElementById(id) === heading
    && document.querySelectorAll(`#${CSS.escape(id)}`).length === 1;
}

// A section anchor (section-metadata) can repeat the id of a heading inside it. The first
// element keeps the id, so a link to it still lands there; a later heading gets a suffix.
function dedupeHeadingIds(sections) {
  sections.forEach((section) => {
    section.querySelectorAll('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]').forEach((heading) => {
      if (document.getElementById(heading.id) === heading) return;
      const baseId = heading.id;
      let suffix = 1;
      let id = `${baseId}-${suffix}`;
      while (document.getElementById(id)) {
        suffix += 1;
        id = `${baseId}-${suffix}`;
      }
      heading.id = id;
    });
  });
}

// The space the sticking navigation takes from the page: the bar's height while it floats,
// else the bar's least height, as the open section in flow becomes that bar once it sticks.
function getBarHeight(nav) {
  const style = getComputedStyle(nav);
  if (style.position !== 'sticky') return 0;
  const { height } = nav.getBoundingClientRect();
  return nav.classList.contains('is-floating') ? height : parseFloat(style.minBlockSize) || height;
}

function scrollToSection(heading, block) {
  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 'instant' : 'smooth';
  const offset = getBarHeight(block.querySelector('nav')) + SCROLL_GAP;
  // Kept author ids need not be valid selectors (e.g. "2024-trends"); escape before the lookup.
  const hash = `#${encodeURIComponent(CSS.escape(heading.id))}`;
  return scrollToHashedElement(hash, document, behavior, offset);
}

// A navigation authored in its own section is not part of the article.
function getArticleSections(headerSection, block) {
  return getBlogSections(headerSection).filter((section) => !section.contains(block));
}

// The article sections stay where they are in main, so section analytics (daa-lh) and
// MEP's positional section selectors keep counting them. Classes place them beside the nav.
function markArticle(main, sections) {
  main.querySelectorAll(`:scope > .${ARTICLE_CLASSES[0]}`)
    .forEach((section) => section.classList.remove(...ARTICLE_CLASSES));
  sections.forEach((section) => section.classList.add(ARTICLE_CLASSES[0]));
  sections[0]?.classList.add(ARTICLE_CLASSES[1]);
  sections.at(-1)?.classList.add(ARTICLE_CLASSES[2]);
}

function addHeadingClasses(sections) {
  sections.forEach((section) => {
    // A section still waiting to load has its default content unwrapped; decorateContent
    // later moves these same elements into .content, so the class carries over.
    section.querySelectorAll(':scope > h2, :scope > .content > h2').forEach((heading) => {
      if (![...heading.classList].some((name) => name.startsWith('heading-'))) {
        heading.classList.add('heading-3');
      }
    });
  });
}

function unmarkArticle(main, block) {
  markArticle(main, []);
  block.style.removeProperty('--forge-blog-side-navigation-track-size');
  ['--forge-blog-side-navigation-height', '--forge-blog-side-navigation-block-size', '--forge-blog-side-navigation-overflow-size',
    '--forge-blog-side-navigation-summary-offset', '--forge-blog-side-navigation-pending-rows'].forEach((name) => main.style.removeProperty(name));
}

// The rows the jump section opens with below 768px: one per section heading, or one when the
// block is authored collapsed.
function countPendingRows(block, sections) {
  if (block.classList.contains('collapsed')) return 1;
  const headings = sections.flatMap((section) => (
    [...section.querySelectorAll(`:scope > h2, ${SECTION_HEADINGS}`)]
  )).filter((heading) => (
    heading.textContent.trim() && !heading.closest('nav, .fragment, [hidden], [aria-hidden="true"]')
  ));
  return Math.max(1, headings.length);
}

function setSize(element, name, size) {
  const value = `${size}px`;
  if (element.style.getPropertyValue(name) !== value) element.style.setProperty(name, value);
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
      main.style.setProperty('--forge-blog-side-navigation-height', `${getBarHeight(jumpNavigation)}px`);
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
  // Below 768px the navigation is above the article but out of flow, so the article reserves
  // its height. Set it from the observer, before paint, so the article never shifts.
  // The track spans from the header section to the end of the article, so the panel can
  // stick for the whole article whether or not the header draws dividers. A panel taller than
  // the article extends it, as a grid row would. The article moves with the reserved sizes, so
  // set them before measuring the track.
  const navSection = block.closest('.section');
  const reserve = () => {
    const stacked = getComputedStyle(panel).display === 'contents';
    // Below 768px the related cards open and close with the jump links, inside the dropdown.
    const relatedParent = stacked && collapseControls ? jumpNavigation : panel;
    if (relatedContent && relatedContent.parentElement !== relatedParent) {
      relatedParent.append(relatedContent);
    }
    // The floating bar shows one row, but the jump section keeps its place in the article.
    const floating = stacked && jumpNavigation.classList.contains('is-floating');
    const measured = stacked && !floating ? [...panel.children].reduce((total, child) => {
      if (child.hidden || getComputedStyle(child).display === 'none') return total;
      const style = getComputedStyle(child);
      return total + child.offsetHeight
        + parseFloat(style.marginBlockStart) + parseFloat(style.marginBlockEnd);
    }, 0) : 0;
    const size = floating ? inFlowSize : measured;
    inFlowSize = size;
    setSize(main, '--forge-blog-side-navigation-block-size', size);
    // A key takeaways summary that opens the article stays first below 768px: the stacked
    // panel starts under it, and the summary reserves the panel's height below itself.
    const summary = stacked
      && main.querySelector(':scope > .blog-article-start > .forge-ai-summary:first-child');
    const summaryBottom = summary
      ? summary.getBoundingClientRect().bottom - block.getBoundingClientRect().top : 0;
    setSize(main, '--forge-blog-side-navigation-summary-offset', Math.max(0, summaryBottom));
    const end = main.querySelector(':scope > .blog-article-end') || navSection;
    const overflow = parseFloat(main.style.getPropertyValue('--forge-blog-side-navigation-overflow-size')) || 0;
    const navBottom = navSection.getBoundingClientRect().bottom;
    const articleHeight = end.getBoundingClientRect().bottom - overflow - navBottom;
    let panelBottom = 0;
    if (!stacked) {
      // Count the gap above the panel and its top margin, not just its height.
      const trackTop = block.getBoundingClientRect().top - navBottom;
      panelBottom = trackTop + panel.offsetTop + panel.offsetHeight;
    }
    const extra = Math.max(0, panelBottom - articleHeight);
    setSize(main, '--forge-blog-side-navigation-overflow-size', extra);
    setSize(block, '--forge-blog-side-navigation-track-size', Math.max(0, articleHeight + extra));
  };
  const resize = () => {
    reserve();
    invalidate();
  };
  // Resizing the page inside a ResizeObserver callback logs a "ResizeObserver loop" error,
  // so reserve space as soon as the panel's content changes, before the browser lays it out.
  const panelChangeObserver = new MutationObserver(reserve);
  // Only what can change the panel's size: the current-section state (aria-current,
  // aria-expanded) changes on every scroll past a heading and must not re-measure the page.
  panelChangeObserver.observe(panel, {
    attributes: true,
    attributeFilter: ['class', 'hidden', 'style'],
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
  // Not main: the reserved space resizes it, which would loop the observer. The article
  // sections' content boxes do not change with the space reserved above them.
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
    // No aria-controls: a collapsed list still shows the current section, so it would point at a
    // list that is showing while aria-expanded says closed. aria-expanded alone tells the truth.
    'aria-expanded': 'true',
  }, icon);
  const items = [...list.children];
  items[0].append(button);
  const tablet = window.matchMedia('(width >= 768px)');
  // Open on load. Below 768px the bar the links float in has its own state, closed each time
  // it starts floating; back in flow, the section is as it was.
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
    if (button.hidden !== !collapsible) button.hidden = !collapsible;
    if (visibleItem.hidden) visibleItem.hidden = false;
    if (button.parentElement !== visibleItem) {
      visibleItem.append(button);
      if (focusedElement === button && !button.hidden) button.focus({ preventScroll: true });
    }
    if (!open && items.some((item, index) => (
      index !== activeIndex && item.contains(focusedElement)
    ))) {
      button.focus({ preventScroll: true });
    } else if (button.hidden && focusedElement === button) {
      visibleItem.querySelector('a').focus({ preventScroll: true });
    }
    button.setAttribute('aria-expanded', String(open));
    items.forEach((item, index) => {
      const hidden = !open && index !== activeIndex;
      if (item.hidden !== hidden) item.hidden = hidden;
    });
  };
  button.addEventListener('click', () => {
    const state = getState();
    expanded[state] = !expanded[state];
    render();
  });
  // The related cards share the floating bar's open list, so Escape closes it from them too.
  nav.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || getState() !== 'floating' || !expanded.floating) return;
    expanded.floating = false;
    render();
    button.focus({ preventScroll: true });
  });
  tablet.addEventListener('change', render);
  render();
  return {
    // Closes the floating bar's list; the list in flow and from 768px stays as it is.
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
      if (index === activeIndex) return;
      activeIndex = index;
      render();
    },
    cleanup() {
      tablet.removeEventListener('change', render);
    },
  };
}

// A navigation authored in its own section (the C1 layout) moves next to the header, where the
// header places the one it builds and draws the rule beside it. Related content authored beside
// it moves too. Both stay hidden until the navigation is built, as their loading section hid them.
function moveToHeaderSection(block, header) {
  const section = block.closest('.section');
  if (section === header.closest('.section')) return;
  const related = section?.querySelector(':scope > .forge-blog-related-content');
  if (related) related.hidden = true;
  block.hidden = true;
  header.after(block, ...(related ? [related] : []));
}

export default async function init(el) {
  sectionTrackers.get(el)?.();
  const main = el.closest('main');
  const header = main?.querySelector('.forge-blog-header');
  if (!header) {
    window.lana?.log('Blog side navigation requires a blog header.', {
      tags: 'forge-blog-side-navigation',
      severity: 'warning',
    });
    el.hidden = true;
    return;
  }

  moveToHeaderSection(el, header);
  const headerSection = header.closest('.section');
  if (main.querySelector(':scope > .section[data-status="pending"]')) {
    // Place the article sections now, while they are still hidden, so they reveal in their
    // final column instead of jumping once the navigation is ready.
    el.classList.add('is-pending');
    const pendingSections = getArticleSections(headerSection, el);
    markArticle(main, pendingSections);
    // Size the headings before the sections reveal, not after the navigation initializes.
    addHeadingClasses(pendingSections);
    // Reserve the open jump section, so the article stays put when the navigation renders.
    main.style.setProperty('--forge-blog-side-navigation-pending-rows', countPendingRows(el, pendingSections));
    if (pendingInitializations.has(el)) return;
    const retry = () => {
      pendingInitializations.delete(el);
      if (!el.isConnected) return;
      init(el).catch((error) => {
        window.lana?.log(`Blog side navigation failed to initialize: ${error.message}`, {
          tags: 'forge-blog-side-navigation',
          severity: 'error',
        });
      });
    };
    pendingInitializations.set(el, retry);
    document.addEventListener(MILO_EVENTS.DEFERRED, retry, { once: true });
    return;
  }

  const pendingRetry = pendingInitializations.get(el);
  if (pendingRetry) {
    document.removeEventListener(MILO_EVENTS.DEFERRED, pendingRetry);
    pendingInitializations.delete(el);
  }

  const articleSections = getArticleSections(headerSection, el);
  addHeadingClasses(articleSections);
  dedupeHeadingIds(articleSections);
  const headings = articleSections.flatMap((section) => (
    [...section.querySelectorAll(SECTION_HEADINGS)]
  )).filter((heading) => (
    heading.textContent.trim()
    && !heading.closest('.forge-blog-header, nav, .fragment, [hidden], [aria-hidden="true"]')
    && el.compareDocumentPosition(heading) === Node.DOCUMENT_POSITION_FOLLOWING
  ));
  const { heading: authoredHeading, labels } = getAuthoredConfig(el);
  delete el.dataset.failed;
  delete el.dataset.reason;
  if (labels.some(Boolean) && labels.length > headings.length) {
    const message = `Blog side navigation: ${labels.length} list items for ${headings.length} headings. `
      + 'Extra items have no destination heading and are ignored. Remove the extra items.';
    window.lana?.log(message, { tags: 'forge-blog-side-navigation', severity: 'warning' });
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

  const label = authoredHeading || await replaceKey('jump-to-section', getConfig());
  const nav = createTag('nav', { 'aria-label': label });
  const list = createTag('ul');

  headings.forEach((heading, index) => {
    const title = labels[index] || heading.textContent.trim();
    let { id } = heading;
    // Keep an existing anchor so deep links survive, even when the author chose a jump label.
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

  // The toggle names what it opens; aria-expanded says whether it is open.
  const toggleLabel = await getLabel('blog-all-sections', 'All sections');
  const collapseControls = addCollapseControl(list, toggleLabel, el.classList.contains('collapsed'), nav);
  // Related content authored beside the navigation (the C1 layout) moved with it into this section.
  const relatedContent = el.querySelector('.forge-blog-related-content')
    || el.closest('.section')?.querySelector(':scope > .forge-blog-related-content')
    || articleSections.map((section) => section.querySelector('.forge-blog-related-content')).find(Boolean);
  nav.append(list);
  const title = createTag('strong');
  title.textContent = label;
  const panel = createTag('div', { class: 'blog-side-navigation-panel' }, [createTag('p', null, title), nav]);
  el.replaceChildren(panel);
  el.hidden = false;
  el.classList.remove('is-pending');
  markArticle(main, articleSections);
  if (relatedContent) panel.append(relatedContent);
  const sectionTracker = trackActiveSection(el, headings, collapseControls, relatedContent);
  // Below 768px the related cards sit inside the nav; their links are not in this list, so
  // they keep their own navigation.
  const links = [...list.querySelectorAll(':scope > li > a')];
  nav.addEventListener('click', (event) => {
    const link = event.target.closest('a');
    const index = links.indexOf(link);
    if (index < 0 || event.button !== 0 || event.metaKey || event.ctrlKey
      || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const heading = headings[index];
    if (collapseControls && !window.matchMedia('(width >= 768px)').matches) {
      sectionTracker.setActiveIndex(index);
      collapseControls.collapse();
      // Settle the space the jump section reserves before measuring the scroll target.
      sectionTracker.reserve();
    }
    if (window.location.hash !== link.hash) window.history.pushState(null, '', link.hash);
    scrollToSection(heading, el).then(() => {
      if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }).catch((error) => {
      window.lana?.log(`Blog section scroll failed: ${error.message}`, {
        tags: 'forge-blog-side-navigation',
        severity: 'error',
      });
    });
  });
  if (relatedContent) {
    loadBlock(relatedContent).catch((error) => {
      window.lana?.log(`Blog related content failed to initialize: ${error.message}`, {
        tags: 'forge-blog-related-content',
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
  if (linkedHeading) await scrollToSection(linkedHeading, el);
}
