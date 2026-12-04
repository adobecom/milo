import { createTag, getConfig, loadBlock, MILO_EVENTS } from '../../../utils/utils.js';
import { replaceKey } from '../../../features/placeholders.js';
import { getBlogSections, groupHeader } from '../forge-blog-header/forge-blog-utils.js';

const sectionTrackers = new WeakMap();
const authoredConfigs = new WeakMap();
const pendingInitializations = new WeakMap();
const deferredInitializations = new WeakSet();
const pendingMeasures = new WeakMap();
const ARTICLE_CLASSES = ['blog-article-section', 'blog-article-start', 'blog-article-end'];
// Space kept above a heading scrolled to, as its scroll-margin does (--s2a-spacing-lg).
const SCROLL_GAP = 24;
// A jump has landed once the page holds still this many frames (where there is no scrollend, or
// the page never moved), or after this many milliseconds at most.
const STILL_FRAMES = 10;
const LANDING_LIMIT = 3000;
// Pixels the page may sit off a jump's path and still count as on it, and a heading from its place.
const LANDING_SLACK = 2;
const HEADING_SLACK = 1;
let latestJump = 0;
// Section headings: the article's own copy, and the copy blocks that hold article sections.
const SECTION_HEADINGS = ':scope > .content h2, :scope > .rich-content h2, :scope > .aside-c2 h2';
// Authored jump labels name the article text's H2s in order, as on C1 pages, so a list written
// there lands on the same headings. Headings in the copy blocks keep their own text. A section
// still waiting to load has its text unwrapped.
const LABELLED_HEADINGS = ':scope > h2, :scope > .content h2';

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

function isUniqueId(id, heading) {
  return document.getElementById(id) === heading
    && document.querySelectorAll(`#${CSS.escape(id)}`).length === 1;
}

const closedBarHeights = new WeakMap();

// The space the sticking navigation takes from the page: the bar's height while it floats,
// else the bar's least height, as the open section in flow becomes that bar once it sticks.
// The floating list opens over the page, so while it is open the bar keeps its closed height:
// opening it moves no heading's margin and keeps the current section.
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

// Lenis, milo's smooth scroll on C2 pages, takes every wheel on the window and scrolls the page,
// so a rail or an open list taller than the viewport never scrolled with the wheel. A wheel that
// a scroller in the block can still take stays with it; at the scroller's end it reaches the page.
function keepWheelInScrollers(block) {
  block.addEventListener('wheel', (event) => {
    if (event.ctrlKey || !event.deltaY) return;
    for (let node = event.target; node instanceof Element; node = node.parentElement) {
      const room = event.deltaY > 0
        ? node.scrollHeight - node.clientHeight - node.scrollTop >= 1
        : node.scrollTop >= 1;
      if (room && /auto|scroll/.test(getComputedStyle(node).overflowY)) {
        event.stopPropagation();
        return;
      }
      if (node === block) return;
    }
  }, { passive: true });
}

// Resolves when the page stops scrolling: at scrollend, or once it holds still for a few frames.
// Resolves true if a person scrolled, tapped or pressed a key meanwhile.
function scrollSettled() {
  return new Promise((resolve) => {
    const inputs = ['wheel', 'touchstart', 'mousedown', 'keydown'];
    const started = performance.now();
    const start = window.scrollY;
    // Where the browser fires scrollend, a page that moved has landed only at scrollend.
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

// Scrolls a heading to its place under the global navigation, the floating bar below 1024px and
// the gap, and resolves true once it is there. Two things can stop a smooth scroll short of that
// place: content above the heading that grows on the way (images and videos as they load), and
// another script's instant scroll (milo's keyboard focus helper centres a focused heading that is
// still off screen). So once the page stops, one instant scroll covers what is left, unless a
// person scrolled meanwhile or the page went somewhere off the jump's path.
async function scrollToSection(heading, block) {
  latestJump += 1;
  const jump = latestJump;
  const nav = block.querySelector('nav');
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The global navigation's height, measured as milo's scrollToHashedElement measures it.
  let navigationHeight = document.querySelector('.global-navigation')?.offsetHeight || 0;
  const federal = getConfig().federal?.fedsGlobalNavigation;
  if (federal) navigationHeight = (await federal)?.getGnavHeight?.() ?? navigationHeight;
  const pageTop = () => heading.getBoundingClientRect().top + window.scrollY;
  const target = () => pageTop() - navigationHeight - (getBarHeight(nav) + SCROLL_GAP);
  // Where the page can go: no higher than its top, no lower than its end.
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
  // Scroll anchoring moves the page by what grew above it, so the path stretches by that much.
  const grown = pageTop() - headingTop;
  const low = Math.min(from, sent) + Math.min(0, grown) - LANDING_SLACK;
  const high = Math.max(from, sent) + Math.max(0, grown) + LANDING_SLACK;
  if (window.scrollY < low || window.scrollY > high) return false;
  if (Math.abs(reachable() - window.scrollY) > HEADING_SLACK) {
    window.scrollTo({ top: target(), behavior: 'instant' });
  }
  return true;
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

// The section headings of sections still loading, whose text may not be wrapped yet.
function getPendingHeadings(sections) {
  return sections.flatMap((section) => (
    [...section.querySelectorAll(`:scope > h2, ${SECTION_HEADINGS}`)]
  )).filter((heading) => (
    heading.textContent.trim() && !heading.closest('nav, .fragment, [hidden], [aria-hidden="true"]')
  ));
}

// The rows the jump section opens with below 1024px: one per section heading, or one when the
// block is authored collapsed.
function countPendingRows(block, headings) {
  if (block.classList.contains('collapsed')) return 1;
  return Math.max(1, headings.length);
}

// The headings the authored labels name, in order.
function getLabelledHeadings(headings, sections) {
  const labelled = new Set(sections.flatMap((section) => (
    [...section.querySelectorAll(LABELLED_HEADINGS)]
  )));
  return headings.filter((heading) => labelled.has(heading));
}

// Each heading's title in the list: its authored label, else its own text.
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

// The height the panel takes above the article below 1024px, where its parts stack in flow.
function getStackedSize(panel) {
  return [...panel.children].reduce((total, child) => {
    if (child.hidden || getComputedStyle(child).display === 'none') return total;
    const style = getComputedStyle(child);
    return total + child.offsetHeight
      + parseFloat(style.marginBlockStart) + parseFloat(style.marginBlockEnd);
  }, 0);
}

// The jump section the list opens with, to measure while its sections load: the same label,
// titles and toggle, without links or ids. At the top of the page the first section is current.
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

// Below 1024px the article keeps the jump section's measured height while its sections load,
// so titles that wrap and authored labels do not move it. Until then it keeps the pending rows.
function reservePending(block, headings, sections) {
  if (!headings.length) return;
  const main = block.closest('main');
  const { heading, labels } = getAuthoredConfig(block);
  const titles = getTitles(headings, getLabelledHeadings(headings, sections), labels);
  const measure = () => {
    pendingMeasures.delete(block);
    if (!block.isConnected) return;
    // The label placeholder loads with the list; its fallback takes the same one line.
    const panel = buildPendingPanel(block, heading || 'jump to section', titles);
    const { hidden } = block;
    // Shown and removed in the same task, so the panel is never painted.
    block.hidden = false;
    block.append(panel);
    if (getComputedStyle(panel).display === 'contents' && block.getClientRects().length) {
      setSize(main, '--forge-blog-side-navigation-block-size', getStackedSize(panel));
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

// The related cards sit in the rail from 1024px. Below it they leave the jump section for the
// article's end: right after the tags ("Explore related resources") where the article has them,
// else after its last block. The block shows only once placed (see forge-blog-related-content).
function placeRelatedContent(related, panel, stacked) {
  const main = panel.closest('main');
  const end = stacked && main.querySelector(':scope > .blog-article-end');
  const placement = end ? 'end' : 'rail';
  if (!end) {
    if (related.parentElement !== panel) panel.append(related);
  } else {
    const tags = [...main.querySelectorAll(':scope > .blog-article-section .forge-tag-cta')].at(-1);
    if (tags) {
      if (tags.nextElementSibling !== related) tags.after(related);
    } else if (related.parentElement !== end) {
      end.append(related);
    }
  }
  // Set only on a change: the panel's observer sees every attribute write, even of the same value.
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
  // Below 1024px the navigation is above the article but out of flow, so the article reserves
  // its height. Set it from the observer, before paint, so the article never shifts.
  // The track spans from the header section to the end of the article, so the panel can
  // stick for the whole article whether or not the header draws dividers. A panel taller than
  // the article extends it, as a grid row would. The article moves with the reserved sizes, so
  // set them before measuring the track.
  const navSection = block.closest('.section');
  const reserve = () => {
    const stacked = getComputedStyle(panel).display === 'contents';
    if (relatedContent) placeRelatedContent(relatedContent, panel, stacked);
    // The floating bar shows one row, but the jump section keeps its place in the article.
    const floating = stacked && jumpNavigation.classList.contains('is-floating');
    const measured = stacked && !floating ? getStackedSize(panel) : 0;
    const size = floating ? inFlowSize : measured;
    inFlowSize = size;
    setSize(main, '--forge-blog-side-navigation-block-size', size);
    // A key takeaways summary that opens the article stays first below 1024px: the stacked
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
      panelBottom = trackTop + panel.offsetTop + panel.offsetHeight
        + parseFloat(getComputedStyle(block).paddingBlockEnd);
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
  const tablet = window.matchMedia('(width >= 1024px)');
  // Open on load. Below 1024px the bar the links float in has its own state, closed each time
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
    visibleItem.hidden = false;
    // A list that can't collapse has no toggle at all: a hidden button would still be a focusable
    // element that never shows.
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
  // Escape closes the floating bar's open list from the toggle or any of its links.
  nav.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || getState() !== 'floating' || !expanded.floating) return;
    expanded.floating = false;
    render();
    button.focus({ preventScroll: true });
  });
  tablet.addEventListener('change', render);
  render();
  return {
    // Closes the floating bar's list; the list in flow and from 1024px stays as it is.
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

// A navigation authored in its own section (the C1 layout) moves next to the header, where the
// header places the one it builds and draws the rule beside it. Related content authored beside
// it moves too. Both stay hidden until the navigation is built, as their loading section hid them.
// One authored in the header's section stays where it stands, inside the header's element.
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
  const related = section?.querySelector(':scope > .forge-blog-related-content');
  if (related) related.hidden = true;
  block.hidden = true;
  groupHeader(header);
  header.after(block, ...(related ? [related] : []));
}

// Whether the article's sections are still loading, so the navigation can't measure them yet.
// One at a time, they wait as pending. With parallel sections, milo decorates them alongside the
// navigation and keeps each hidden, with its status, until it shows. The navigation's own
// section is the one loading it.
function isArticleLoading(main, headerSection, block, ownSection) {
  return !!main.querySelector(':scope > .section[data-status="pending"]')
    || getArticleSections(headerSection, block)
      .some((section) => section !== ownSection && section.dataset.status);
}

export default async function init(el) {
  // By milo's deferred event every section has loaded, or failed and keeps its status for good.
  const deferred = deferredInitializations.delete(el);
  sectionTrackers.get(el)?.();
  pendingMeasures.get(el)?.();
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

  const ownSection = el.closest('.section');
  moveToHeaderSection(el, header);
  const headerSection = header.closest('.section');
  if (!deferred && isArticleLoading(main, headerSection, el, ownSection)) {
    // Place the article sections now, while they are still hidden, so they reveal in their
    // final column instead of jumping once the navigation is ready.
    el.classList.add('is-pending');
    const pendingSections = getArticleSections(headerSection, el);
    markArticle(main, pendingSections);
    // Size the headings before the sections reveal, not after the navigation initializes.
    addHeadingClasses(pendingSections);
    // Reserve the open jump section, so the article stays put when the navigation renders.
    const pendingHeadings = getPendingHeadings(pendingSections);
    main.style.setProperty('--forge-blog-side-navigation-pending-rows', countPendingRows(el, pendingHeadings));
    reservePending(el, pendingHeadings, pendingSections);
    if (pendingInitializations.has(el)) return;
    const retry = () => {
      if (pendingInitializations.get(el) !== retry) return;
      pendingInitializations.delete(el);
      if (!el.isConnected) return;
      deferredInitializations.add(el);
      init(el).catch((error) => {
        window.lana?.log(`Blog side navigation failed to initialize: ${error.message}`, {
          tags: 'forge-blog-side-navigation',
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
    && !heading.closest('.forge-blog-header, nav, .fragment, [hidden], [aria-hidden="true"]')
    && el.compareDocumentPosition(heading) === Node.DOCUMENT_POSITION_FOLLOWING
  ));
  const labelledHeadings = getLabelledHeadings(headings, articleSections);
  const { heading: authoredHeading, labels } = getAuthoredConfig(el);
  delete el.dataset.failed;
  delete el.dataset.reason;
  if (labels.some(Boolean) && labels.length > labelledHeadings.length) {
    const message = `Blog side navigation: ${labels.length} list items for ${labelledHeadings.length} headings. `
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

  const titles = getTitles(headings, labelledHeadings, labels);
  headings.forEach((heading, index) => {
    const title = titles[index];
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

  const collapseControls = addCollapseControl(list, label, el.classList.contains('collapsed'), nav);
  // Section analytics skips a block that holds another block, as this one holds the related
  // content, so the jump links carry their own labels, in the format milo's lists use.
  import('../../../martech/attributes.js')
    .then(({ analyticsDecorateList }) => [...list.children].forEach(analyticsDecorateList))
    .catch((error) => {
      window.lana?.log(`Blog side navigation analytics failed: ${error.message}`, {
        tags: 'forge-blog-side-navigation',
        severity: 'error',
      });
    });
  // Related content authored beside the navigation (the C1 layout) moved with it into this section.
  const relatedContent = el.querySelector('.forge-blog-related-content')
    || el.closest('.section')?.querySelector(':scope > .forge-blog-related-content, :scope > .blog-header-group > .forge-blog-related-content')
    || articleSections.map((section) => section.querySelector('.forge-blog-related-content')).find(Boolean);
  nav.append(list);
  const title = createTag('strong');
  title.textContent = label;
  const panel = createTag('div', { class: 'blog-side-navigation-panel' }, [createTag('p', null, title), nav]);
  el.replaceChildren(panel);
  keepWheelInScrollers(el);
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
      // Settle the space the jump section reserves before measuring the scroll target.
      sectionTracker.reserve();
    }
    if (window.location.hash !== link.hash) window.history.pushState(null, '', link.hash);
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    scrollToSection(heading, el).then((landed) => {
      // The section scrolled to is the current one, whatever the scroll position suggests.
      if (landed) sectionTracker.setActiveIndex(index);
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
  if (linkedHeading) {
    scrollToSection(linkedHeading, el).catch((error) => {
      window.lana?.log(`Blog section scroll failed: ${error.message}`, {
        tags: 'forge-blog-side-navigation',
        severity: 'error',
      });
    });
  }
}
