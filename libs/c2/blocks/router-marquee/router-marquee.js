import { sendAnalytics, processTrackingLabels } from '../../../martech/helpers.js';
import {
  createTag,
  getFederatedUrl,
  getFederatedContentRoot,
  getConfig,
  getFedsPlaceholderConfig,
  shouldBlockFreeTrialLinks,
} from '../../../utils/utils.js';
import { cloneWithPreviewMetadata } from '../../../utils/decorate.js';
import { getMetadata } from '../section-metadata/section-metadata.js';

let USER_ACTION = false;
const SLIDE_ANALYTICS = [];

const getViewport = (el) => el.closest('.rm-viewport')?.dataset.viewport;
const fireAnalytic = (card, index) => {
  const section = card.parentNode.closest('.section');

  const fireSendAnalytics = () => {
    const viewport = getViewport(card);
    const { label, seen, visible } = SLIDE_ANALYTICS[viewport][index] || {};

    if (seen || !visible) return;

    const analytic = `${USER_ACTION ? 'user' : 'auto'}-slideseen-${index + 1}--${processTrackingLabels(label, getConfig(), 20)}|${section?.getAttribute('daa-lh')}|b${index + 1}`;
    SLIDE_ANALYTICS[viewport][index].seen = true;

    sendAnalytics(analytic);
    USER_ACTION = false;
  };

  if (section?.getAttribute('daa-lh')) fireSendAnalytics();
  else {
    const observer = new MutationObserver(() => {
      if (section?.getAttribute('daa-lh')) {
        fireSendAnalytics();
        observer.disconnect();
      }
    });
    observer.observe(section, { attributes: true, attributeFilter: ['daa-lh'] });
  }
};

const setSlideObserver = (slides) => {
  slides.forEach((slide, index) => {
    const titleEl = slide.querySelector('.rm-title');
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const analytics = SLIDE_ANALYTICS[getViewport(entry.target)]?.[index];
        if (!analytics) return;
        analytics.visible = entry.isIntersecting;
        if (entry.isIntersecting && slide.classList.contains('is-active')) {
          const card = slide.closest('.rm-viewport').querySelector('.rm-card.is-active');
          fireAnalytic(card, index);
        }
      });
    }, { threshold: 1.0 });
    io.observe(titleEl);
  });
};

const cardDaaLl = (index, label, config) => `rm-nav-${index + 1}--${processTrackingLabels(label, config, 20)}`;

const setAnalytics = (slides, cards, container, el) => {
  const config = getConfig();
  const mepMartech = config?.mep?.martech || '';
  SLIDE_ANALYTICS[container.dataset.viewport] = {};

  el.setAttribute('data-block-daa-lh', true);
  slides.forEach((slide, index) => {
    const label = slide.querySelector('.rm-title')?.textContent;
    SLIDE_ANALYTICS[container.dataset.viewport][index] = { visible: false, label };
    slide.setAttribute('daa-lh', `b${index + 1}|rm-slide${mepMartech}`);
  });
  cards.querySelectorAll('.rm-card').forEach((card, index) => {
    const { label } = SLIDE_ANALYTICS[container.dataset.viewport][index];
    card.setAttribute('daa-ll', cardDaaLl(index, label, config));
  });
};

const CHEVRON_SVG = '<svg aria-hidden="true" width="5" height="8" viewBox="0 0 5 8" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M0.75 6.75L3.75 3.75L0.75 0.75" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const RESET_SVG = '<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 12 12" fill="none"><g clip-path="url(#clip0_3399_7947)"><rect x="0.333984" y="2" width="1" height="8" rx="0.5" fill="white"/><path d="M7.10412 1.28574C7.36448 1.02559 7.78654 1.02546 8.04682 1.28574C8.30711 1.54602 8.30698 1.96808 8.04682 2.22845L4.94201 5.33327H11.3326C11.7008 5.33327 11.9993 5.63174 11.9993 5.99993C11.9993 6.36812 11.7008 6.6666 11.3326 6.6666H4.94201L8.04682 9.77142C8.30698 10.0318 8.30711 10.4538 8.04682 10.7141C7.78654 10.9744 7.36448 10.9743 7.10412 10.7141L2.86128 6.47129C2.60093 6.21094 2.60093 5.78893 2.86128 5.52858L7.10412 1.28574Z" fill="white"/></g><defs><clipPath id="clip0_3399_7947"><rect width="12" height="12" fill="white"/></clipPath></defs></svg>';
const BREAKPOINTS = ['mobile', 'tablet', 'desktop'];
const AUTOPLAY_MS = 5000;
const FIRST_FRAME_FALLBACK_MS = 8000;
const SLIDE_MS = 300;
const STAGGER_MS = 1000;
const STAGGER_BASE = 60;
const STAGGER_STEP = 20;
const EASE = 'cubic-bezier(0.42, 0, 0, 1)';
const SWIPE_THRESHOLD = 100;

// English defaults until the federal placeholders resolve.
const DEFAULT_LABELS = {
  pause: 'Pause',
  play: 'Play',
  pauseIcon: 'Pause icon',
  playIcon: 'Play icon',
  srHint: 'Autoplay is on. Use the Pause button for a better experience with a screen reader.',
  reset: 'Back to first',
  next: 'Next card',
};
const LABEL_KEYS = {
  pause: 'pause-motion',
  play: 'play-motion',
  pauseIcon: 'pause-icon',
  playIcon: 'play-icon',
  srHint: 'autoplay-screen-reader-hint',
  reset: 'back-to-first',
  next: 'next-card',
};
let labels = DEFAULT_LABELS;

const loadLabels = async () => {
  const { replaceKeyArray } = await import('../../../features/placeholders.js');
  const names = Object.keys(LABEL_KEYS);
  const keys = Object.values(LABEL_KEYS);
  const values = await replaceKeyArray(keys, getFedsPlaceholderConfig());
  const resolved = { ...DEFAULT_LABELS };
  values.forEach((value, i) => {
    // A missing key resolves to the key with dashes replaced by spaces; keep the default then.
    if (value && value !== keys[i].replaceAll('-', ' ')) resolved[names[i]] = value;
  });
  labels = resolved;
};

const applyLabels = (el) => {
  el.querySelectorAll('.rm-pause-play').forEach((btn) => {
    const isPlaying = btn.querySelector('.offset-filler')?.classList.contains('is-playing');
    btn.setAttribute('aria-label', isPlaying ? labels.pause : labels.play);
    btn.querySelector('.pause-icon')?.setAttribute('alt', labels.pauseIcon);
    btn.querySelector('.play-icon')?.setAttribute('alt', labels.playIcon);
  });
  el.querySelectorAll('.rm-sr-hint').forEach((hint) => { hint.textContent = labels.srHint; });
  el.querySelectorAll('.rm-card-reset').forEach((btn) => btn.setAttribute('aria-label', labels.reset));
  el.querySelectorAll('.rm-arrow-next').forEach((btn) => btn.setAttribute('aria-label', labels.next));
};
const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isRtl = () => document.documentElement.dir === 'rtl';
const reflow = (el) => el?.getBoundingClientRect();
const getCssPx = (el, prop) => parseFloat(getComputedStyle(el).getPropertyValue(prop)) || 0;

const clearInlineStyles = (el, props) => {
  if (!el) return;
  props.forEach((p) => { el.style[p] = ''; });
};

const STAGGER_CHILDREN = ['.rm-eyebrow', '.rm-title', '.rm-body', '.rm-ctas'];

// A field merch.js gave up waiting on still renders in place later, so keep it connected.
// mas-field hides itself once it resolves empty.
const isPendingField = (mf) => !mf.hidden
  && !mf.querySelector(':scope > [data-role="mas-field-content"]')?.hasChildNodes();

// A slide can be authored as a promotion placeholder through a block variant class,
// `promo-placeholder-slide-<n>` (1-based, e.g. "router-marquee (promo placeholder slide 3)").
// The block only tags that slide, and its nav card, with merch.js' shared `.promo-placeholder`
// plus a common `data-promo-group`: styles.css hides them and watchPromoPlaceholders reveals
// the group once the slide's mas-field resolves to a promotion. The slide keeps its index
// throughout, so all the block has to do is step over it while it is still hidden.
const PROMO_PLACEHOLDER = 'promo-placeholder';
const PROMO_SLIDE_CLASS = /^promo-placeholder-slide-(\d+)$/;

const isPromoPending = (el) => !!el?.matches('.promo-placeholder:not(.promo-resolved)');
const hasResolvedPromo = (el) => !!el?.querySelector(
  'mas-field[data-promotion-project], mas-field [data-promotion-project]',
);

const markPromoSlides = (el, viewports) => {
  const indexes = [...el.classList]
    .map((name) => name.match(PROMO_SLIDE_CLASS)?.[1])
    .filter(Boolean)
    .map((n) => Number(n) - 1);
  Object.entries(viewports).forEach(([viewport, slides]) => {
    indexes.forEach((i) => {
      if (!slides[i]) return;
      slides[i].classList.add(PROMO_PLACEHOLDER);
      slides[i].dataset.promoGroup = `rm-${viewport}-${i}`;
      if (hasResolvedPromo(slides[i])) slides[i].classList.add('promo-resolved');
    });
  });
};

const resetSlide = (slide) => {
  clearInlineStyles(slide, ['zIndex', 'pointerEvents', 'transform', 'transition']);
  const content = slide.querySelector('.rm-content');
  clearInlineStyles(content, ['transform', 'transition']);
  STAGGER_CHILDREN.forEach((sel) => {
    clearInlineStyles(content?.querySelector(sel), ['transform', 'transition']);
  });
};

const groupByViewport = (el) => {
  const viewports = {};
  let current = null;
  [...el.children].forEach((row) => {
    const firstCol = row.querySelector(':scope > div');
    const text = firstCol?.textContent.trim().toLowerCase();
    const breakpoint = BREAKPOINTS.find((b) => text === b || text === `${b}-viewport`);
    if (breakpoint) {
      current = breakpoint;
      viewports[current] = [];
    } else if (current) {
      viewports[current].push(row);
    }
  });

  // if breakpoints are missing slides, we clone from the lower breakpoint
  BREAKPOINTS.slice(1).forEach((breakpoint, idx) => {
    const lower = BREAKPOINTS[idx];
    if (!viewports[breakpoint]) {
      viewports[breakpoint] = viewports[lower].map(cloneWithPreviewMetadata);
      return;
    }
    viewports[breakpoint].forEach((slide, j) => {
      const lowerSlide = viewports[lower][j];
      if (!lowerSlide) return;
      const [textCol, imageCol] = slide.querySelectorAll(':scope > div');
      const lowerCols = lowerSlide.querySelectorAll(':scope > div');
      [textCol, imageCol].forEach((col, k) => {
        if (col && !col.children.length && lowerCols[k]) {
          col.replaceWith(cloneWithPreviewMetadata(lowerCols[k]));
        }
      });
    });
  });

  return viewports;
};

const decorateText = (textCol) => {
  const heading = textCol.querySelector('h1, h2');
  heading?.classList.add('rm-title');
  heading?.previousElementSibling?.classList.add('rm-eyebrow');

  const eyebrow = textCol.querySelector('.rm-eyebrow');
  const icon = textCol.querySelector('p a[href*=".svg"]');
  const label = textCol.querySelector(':scope > p:has(a[href*=".svg"]) + p');
  const cta = textCol.querySelector(':scope > p:has(> em)');
  // Direct children only: skip <p>s a mas-field renders inside itself.
  const body = [...textCol.querySelectorAll(':scope > p')]
    .filter((p) => [eyebrow, icon?.closest('p'), label, cta].every((x) => x !== p));

  if (!body.length) return;
  const bodyEl = createTag('div', { class: 'rm-body' });
  body[0].before(bodyEl);
  body.forEach((p) => bodyEl.append(p));
};

// mas-field merch.js timed out on. [hidden] ones resolved empty, and ones whose
// aem-fragment failed (class "error", mas-field sets no attribute) will never resolve.
const PENDING_FIELDS = 'em mas-field:not([hidden], :has(> aem-fragment.error))';

// A late link replaces its mas-field, or the field hides or fails. Each changes the pending count.
const onPendingChange = (cta, count, callback) => {
  const observer = new MutationObserver(() => {
    if (cta.querySelectorAll(PENDING_FIELDS).length === count) return;
    observer.disconnect();
    callback();
  });
  observer.observe(cta, { childList: true, subtree: true, attributeFilter: ['hidden', 'class'] });
};

const decorateCtas = (textCol, isLight) => {
  const cta = textCol.querySelector(':scope > p:has(> em)');
  if (!cta) return;
  cta.classList.add('rm-ctas', 'action-area');
  cta.classList.toggle('dark', !isLight);
  const primary = cta.querySelector('em > strong a');
  const secondary = cta.querySelector('em > a');
  primary?.classList.add('con-button', 'rm-cta-primary', 'fill', 'outline');
  secondary?.classList.add('con-button', 'outline');
  const buttons = [primary, secondary].filter((btn) => btn && !shouldBlockFreeTrialLinks(btn));
  // Keep pending fields so their late link can arrive, then decorate again.
  const pending = cta.querySelectorAll(PENDING_FIELDS).length;
  if (pending) {
    onPendingChange(cta, pending, () => decorateCtas(textCol, isLight));
    return;
  }
  cta.replaceChildren(...buttons);
};

const prepareVideo = (imageCol) => {
  const videoContainer = imageCol?.querySelector('.video-container');
  const video = videoContainer?.querySelector('video');
  if (!video) return;
  // data-hoverplay is used as an opt out from the decoration logic in decorate.js
  ['playsinline', 'muted', 'loop', 'data-hoverplay'].forEach((attr) => {
    video.setAttribute(attr, '');
  });
  video.muted = true;
  video.removeAttribute('autoplay');
  // Lazy by default so no slide video is eager-fetched (decorate.js re-appends a
  // <source> via a 1000px-rootMargin observer, which would otherwise starve the
  // hero poster's download). loadVideo opts a video back in when its slide loads.
  video.preload = 'none';
  const src = video.dataset.videoSource || video.src;
  video.removeAttribute('src');
  video.querySelectorAll('source').forEach((s) => s.remove());
  video.dataset.lazySrc = src;
  videoContainer.querySelector('.pause-play-wrapper')?.remove();
  videoContainer.replaceWith(video);
};

const getActiveViewport = () => {
  if (window.matchMedia('(width >= 1280px)').matches) return 'desktop';
  if (window.matchMedia('(width > 767px)').matches) return 'tablet';
  return 'mobile';
};

// Posters are deferred to data-rm-poster during decoration in decorateAnchorVideo, so
// hidden viewports/slides never fetch them; promote to a real poster when the video loads.
const promotePoster = (video) => {
  if (!video) return;
  if (video.dataset.rmPoster && !video.getAttribute('poster')) {
    video.setAttribute('poster', video.dataset.rmPoster);
  }
  const poster = video.getAttribute('poster');
  // Firefox drops the poster a frame before the first video frame paints;
  // the background keeps the poster visible through that gap.
  if (poster && !video.style.backgroundImage) video.style.backgroundImage = `url("${poster}")`;
};

const loadVideo = (video) => {
  if (!video || video.dataset.loaded) return;
  promotePoster(video);

  const src = video.dataset.lazySrc;
  if (src && !video.querySelector('source')) {
    video.appendChild(createTag('source', { src, type: 'video/mp4' }));
  }
  video.preload = 'auto';
  video.load();
  video.dataset.loaded = 'true';
};

// Slides are stacked at inset:0, so loading="lazy" never defers the off-screen
// ones. Stash the picture sources and restore them only when the slide is needed.
const stashSlideImage = (slide) => {
  slide?.querySelectorAll('.rm-background picture, .rm-foreground picture').forEach((pic) => {
    pic.querySelectorAll('source[srcset]').forEach((s) => {
      s.dataset.lazySrcset = s.getAttribute('srcset');
      s.removeAttribute('srcset');
    });
    const img = pic.querySelector('img');
    if (img?.getAttribute('src')) {
      img.dataset.lazySrc = img.getAttribute('src');
      img.removeAttribute('src');
    }
  });
};

const loadSlideImage = (slide, lowPriority = false) => {
  slide?.querySelectorAll('.rm-background picture, .rm-foreground picture').forEach((pic) => {
    if (pic.dataset.loaded) return;
    pic.querySelectorAll('source[data-lazy-srcset]').forEach((s) => {
      s.setAttribute('srcset', s.dataset.lazySrcset);
      delete s.dataset.lazySrcset;
    });
    const img = pic.querySelector('img');
    if (img?.dataset.lazySrc) {
      if (lowPriority) img.setAttribute('fetchpriority', 'low');
      img.setAttribute('src', img.dataset.lazySrc);
      delete img.dataset.lazySrc;
    }
    pic.dataset.loaded = 'true';
  });
};

// Load a slide's picture and video together (slide change / preload).
const loadSlideMedia = (slide) => {
  loadSlideImage(slide);
  loadVideo(slide?.querySelector('video'));
};

const schedule = (fn) => {
  if ('requestIdleCallback' in window) return requestIdleCallback(fn, { timeout: 5000 });
  return setTimeout(fn, 300);
};

// Calls loadSlideImage/promotePoster directly instead of loadSlideMedia - that also
// triggers the video body's full fetch, which this warm-up must not do.
const preloadRemainingSlides = (slides) => {
  const queue = [...slides].filter((slide) => !slide.classList.contains('is-active'));
  let handle = null;
  let cancelled = false;

  const loadNext = () => {
    if (cancelled) return;
    const slide = queue.shift();
    if (!slide) return;
    loadSlideImage(slide, true);
    promotePoster(slide.querySelector('video'));
    if (queue.length) handle = schedule(loadNext);
  };

  handle = schedule(loadNext);
  return {
    cancel: () => {
      cancelled = true;
      if ('cancelIdleCallback' in window) cancelIdleCallback(handle);
      else clearTimeout(handle);
    },
  };
};

const playActiveVideo = (video) => {
  loadVideo(video);
  if (!prefersReducedMotion()) video.play().catch(() => {});
};

const loadViewportVideos = (el) => {
  const vp = el.querySelector(`.rm-viewport[data-viewport="${getActiveViewport()}"]`);
  const activeSlide = vp?.querySelector('.rm-slide.is-active');
  loadSlideImage(activeSlide);
  const video = activeSlide?.querySelector('video');
  if (!video) return;
  playActiveVideo(video);
};

// The media column may author each image/video inside its own empty <p>
// (Word/AEM authoring). The background styles size the picture against
// .rm-background via height:100%, which only works when the media is a direct
// child, so flatten those wrappers before decorating.
const unwrapMedia = (container) => {
  container?.querySelectorAll(':scope > p').forEach((p) => {
    if (p.textContent.trim() || !p.querySelector(':scope > picture, :scope > video, :scope > img')) return;
    p.replaceWith(...p.childNodes);
  });
};

const splitForegroundMedia = (imageCol) => {
  const pictures = [...(imageCol?.querySelectorAll('picture') ?? [])];
  if (pictures.length < 2) return null;
  const [first] = pictures;
  const foreground = createTag('div', { class: 'rm-foreground' }, first);
  return foreground;
};

const decorateSlide = (slide, isLight) => {
  const [textCol, imageCol] = slide.querySelectorAll(':scope > div');
  slide.classList.add('rm-slide');
  imageCol?.classList.add('rm-background');
  unwrapMedia(imageCol);
  textCol.classList.add('rm-content');
  const contentWrapper = createTag('div', { class: 'rm-content-wrapper' });
  slide.insertBefore(contentWrapper, textCol);
  const foreground = splitForegroundMedia(imageCol);
  if (foreground) contentWrapper.append(foreground);
  contentWrapper.append(textCol);
  slide.insertBefore(createTag('div', { class: 'rm-overlay' }), contentWrapper);

  prepareVideo(imageCol);

  if (!textCol) return;
  decorateText(textCol);
  decorateCtas(textCol, isLight);
};

// Cards without an authored label use the slide title.
const titleLabelCards = new WeakSet();

// The card's name, derived from its slide; re-run when MAS content lands late.
const syncCard = (card, slide) => {
  const labelEl = card.querySelector('.rm-card-label');
  if (titleLabelCards.has(card)) {
    labelEl.textContent = slide.querySelector('.rm-title')?.textContent.trim() ?? '';
  }
  const labelLink = labelEl.querySelector('a');
  if (labelLink && !card.getAttribute('href')) card.setAttribute('href', labelLink.getAttribute('href'));
  labelEl.querySelectorAll('a').forEach((a) => a.replaceWith(...a.childNodes));
  const labelText = labelEl.textContent.trim();
  const eyebrowText = slide.querySelector('.rm-eyebrow')?.textContent.trim();
  card.setAttribute('aria-label', [eyebrowText, labelText].filter(Boolean).join(', '));
  card.querySelector('.rm-card-icon')?.setAttribute('alt', labelText);
};

const buildCard = (slide) => {
  const icon = [...slide.querySelectorAll('p')]
    .find((p) => p.querySelector('img[src*=".svg"]'));
  const label = icon?.nextElementSibling;
  const iconSrc = icon && getFederatedUrl(icon.querySelector('img[src*=".svg"]')?.getAttribute('src'));
  const labelText = (label?.textContent ?? slide.querySelector('.rm-title')?.textContent ?? '').trim();
  const href = label?.querySelector('a')?.getAttribute('href') || '';
  const labelField = label?.querySelector('mas-field');
  const pendingLabel = labelField && isPendingField(labelField) ? labelField : null;

  icon?.remove();
  label?.remove();

  const card = createTag('a', {
    class: 'rm-card',
    href,
    role: 'tab',
    'aria-selected': 'false',
  });
  if (!label) titleLabelCards.add(card);
  card.replaceChildren(
    ...(iconSrc ? [createTag('img', { class: 'rm-card-icon', src: iconSrc, loading: 'lazy' })] : []),
    createTag('div', { class: 'rm-card-content' }, [
      createTag('span', { class: 'rm-card-label' }, pendingLabel ?? labelText),
      createTag('span', { class: 'rm-card-chevron', 'aria-hidden': 'true' }, CHEVRON_SVG),
    ]),
    createTag('div', { class: 'rm-card-progress' }, [
      createTag('div', { class: 'rm-card-progress-bar' }),
    ]),
  );
  syncCard(card, slide);
  return card;
};

// setAnalytics captured the title on init; martech trims on-time labels before this runs.
const syncCardAnalytics = (card, slide, index) => {
  const analytics = SLIDE_ANALYTICS[getViewport(slide)]?.[index];
  const title = slide.querySelector('.rm-title')?.textContent;
  if (!analytics || analytics.label === title) return;
  analytics.label = title;
  card.setAttribute('daa-ll', cardDaaLl(index, title, getConfig()).trim());
};

const buildReset = () => createTag('button', {
  class: 'rm-card-reset',
  type: 'button',
  'aria-label': labels.reset,
}, RESET_SVG);

const buildCards = (slides) => {
  const cards = createTag('div', { class: 'rm-cards', role: 'tablist' });
  slides.forEach((slide) => {
    const card = buildCard(slide);
    const { promoGroup } = slide.dataset;
    if (promoGroup) {
      card.classList.add(PROMO_PLACEHOLDER);
      card.dataset.promoGroup = promoGroup;
      if (slide.classList.contains('promo-resolved')) card.classList.add('promo-resolved');
    }
    cards.append(card);
  });
  cards.append(buildReset());
  return cards;
};

const buildPlayPause = () => {
  const root = getFederatedContentRoot();
  return createTag('button', {
    class: 'rm-pause-play',
    type: 'button',
    'aria-label': labels.pause,
  }, createTag('div', { class: 'offset-filler is-playing' }, [
    createTag('img', {
      class: 'accessibility-control pause-icon',
      alt: labels.pauseIcon,
      src: `${root}/federal/assets/svgs/accessibility-pause.svg`,
    }),
    createTag('img', {
      class: 'accessibility-control play-icon',
      alt: labels.playIcon,
      src: `${root}/federal/assets/svgs/accessibility-play.svg`,
    }),
  ]));
};

const animateContentEnter = (content, direction) => {
  if (!content || prefersReducedMotion()) return;
  const targets = STAGGER_CHILDREN
    .map((sel) => content.querySelector(sel))
    .filter(Boolean);
  targets.forEach((el, i) => {
    el.style.transition = 'none';
    el.style.transform = `translateX(${direction * (STAGGER_BASE + i * STAGGER_STEP)}px)`;
  });
  reflow(content);
  targets.forEach((el) => {
    el.style.transition = `transform ${STAGGER_MS}ms ${EASE}`;
    el.style.transform = 'translateX(0)';
  });
};

const setAriaHiddenAndTabIndex = (slides) => {
  slides.forEach((slide) => {
    const isActive = slide.classList.contains('is-active');
    slide.setAttribute('aria-hidden', String(!isActive));
    slide.toggleAttribute('inert', !isActive);
  });
};

const updateControlsLayout = (el) => {
  const activeSlides = el.querySelectorAll('.rm-slide.is-active');
  const activeSlide = [...activeSlides].find((s) => s.offsetParent !== null);
  if (!activeSlide) return;
  const vp = activeSlide.closest('.rm-viewport');
  const controls = vp?.querySelector('.rm-controls');
  const playPause = vp?.querySelector('.rm-pause-play');
  if (!controls || !playPause) return;
  const cardsWrapper = vp.querySelector('.rm-cards');
  const cards = [...vp.querySelectorAll('.rm-card')].filter((c) => !isPromoPending(c));
  // the best thing I could find to determine when the play button is running out of space
  // is this formula of: (side paddings) + (cards max width) + (cards gaps) + (play button width)
  // which gives the min total width of the controls section.
  // If the viewport gets smaller than this min width, I move the play button
  const needed = (2 * getCssPx(controls, 'padding-left')) + (cards.length * getCssPx(cards[0], 'max-width')) + (cards.length * getCssPx(cardsWrapper, 'gap')) + getCssPx(playPause, 'width');
  const stacked = needed > window.innerWidth;
  controls.classList.toggle('rm-controls-column', stacked);
  playPause.classList.toggle('rm-pause-play-column', stacked);
};

const updateContentSpacing = (el) => {
  const activeSlides = el.querySelectorAll('.rm-slide.is-active');
  const activeSlide = [...activeSlides].find((s) => s.offsetParent !== null);
  if (!activeSlide) return;
  const vp = activeSlide.closest('.rm-viewport');
  const wrapper = activeSlide.querySelector('.rm-content-wrapper');
  const content = activeSlide.querySelector('.rm-content');
  const controls = vp?.querySelector('.rm-controls');
  if (!wrapper || !content || !controls || !vp) return;

  // Read all layout up front, then write, so a minHeight write doesn't invalidate
  // layout and force the subsequent getBoundingClientRect reads to reflow again.
  const wrapperPadTop = getCssPx(wrapper, 'padding-top');
  const contentH = content.offsetHeight;
  const foreground = activeSlide.querySelector('.rm-foreground');
  const foregroundH = foreground
    ? foreground.offsetHeight + getCssPx(foreground, 'margin-bottom')
    : 0;
  const controlsH = controls.offsetHeight;
  const controlsTop = controls.getBoundingClientRect().top - 24;
  const contentBottom = content.getBoundingClientRect().bottom;

  // Expose controls height so the foreground mobile layout can reserve space for
  // the absolutely-positioned controls below the copy.
  vp.style.setProperty('--rm-controls-h', `${controlsH}px`);
  // Set min-height so the viewport never shrinks below what the content needs
  const needed = wrapperPadTop + foregroundH + contentH + 24 + controlsH;
  const minHeight = `max(calc(${window.innerHeight}px - var(--rm-lcp-height-offset)), ${needed}px)`;
  if (vp.style.minHeight !== minHeight) vp.style.minHeight = minHeight;
  // Compact padding-top when content overlaps controls
  // Applied to all wrappers to handle slide changes
  const allWrappers = vp.querySelectorAll('.rm-content-wrapper');
  const isCompact = wrapper.classList.contains('rm-compact');
  if (!isCompact && contentBottom >= controlsTop) {
    allWrappers.forEach((w) => w.classList.add('rm-compact'));
  } else if (isCompact && contentBottom + 80 < controlsTop) {
    allWrappers.forEach((w) => w.classList.remove('rm-compact'));
  }
};

const dynamicLayoutUpdates = (el) => {
  updateControlsLayout(el);
  updateContentSpacing(el);
};

const startAutoplay = (slides, cards, container, block, gateOnFirstFrame = true) => {
  const cardEls = [...cards.querySelectorAll('.rm-card')];
  const bars = cardEls.map((c) => c.querySelector('.rm-card-progress-bar'));
  const playPauseBtn = container.querySelector('.rm-pause-play');
  const filler = playPauseBtn?.querySelector('.offset-filler');
  const srHint = container.querySelector('.rm-sr-hint');
  // Slides keep their authored index; a still-pending promo slide is simply stepped over.
  const step = (from, dir) => {
    for (let n = 1; n <= slides.length; n += 1) {
      const i = (from + (dir * n) + (slides.length * n)) % slides.length;
      if (!isPromoPending(slides[i])) return i;
    }
    return from;
  };
  let active = Math.max([...slides].findIndex((s) => s.classList.contains('is-active')), 0);
  let timer = null; // timer for the autoplay
  let paused = false; // whether the autoplay is paused
  let userPaused = false; // paused via explicit user action - survives breakpoint/scroll resume
  let cleanupTimer = null; // cleanup timer that resets temp inline styles
  let pendingSlide = null; // the slide that is currently transitioning in
  let autoplayStarted = false;

  const isMobile = () => !window.matchMedia('(min-width: 1280px)').matches;
  const isDesktopSmallVp = isMobile()
    && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const trackXForCard = (i) => {
    if (i <= 0) return 0;
    const card = cardEls[i];
    return -(card.offsetLeft - cardEls[0].offsetLeft);
  };

  const setTrackX = (x, animated) => {
    if (!isMobile()) {
      cards.style.transition = '';
      cards.style.transform = '';
      return;
    }
    cards.style.transition = animated ? `transform ${SLIDE_MS}ms ${EASE}` : 'none';
    cards.style.transform = `translateX(${x}px)`;
  };

  const setPlayingState = (isPlaying) => {
    filler?.classList.toggle('is-playing', isPlaying);
    playPauseBtn?.setAttribute('aria-label', isPlaying ? labels.pause : labels.play);
    if (srHint) srHint.hidden = !isPlaying;
  };

  const fillOrigin = () => `translateX(${isRtl() ? '101%' : '-101%'})`;

  const clearFill = (i) => {
    const bar = bars[i];
    bar.style.transition = 'none';
    bar.style.transform = fillOrigin();
  };

  const startFill = (i) => {
    const bar = bars[i];
    bar.style.transition = 'none';
    bar.style.transform = fillOrigin();
    reflow(bar);
    bar.style.transition = `transform ${AUTOPLAY_MS}ms linear`;
    bar.style.transform = 'translateX(0%)';
  };

  const finishSlideTransition = () => {
    clearTimeout(cleanupTimer);
    cleanupTimer = null;
    [...slides].forEach(resetSlide);
    if (pendingSlide) {
      pendingSlide.classList.add('is-active');
      pendingSlide = null;
    }
  };

  const activate = (index, direction = 1, { skipTrack = false, instant = false } = {}) => {
    finishSlideTransition();

    const oldSlide = slides[active];
    const newSlide = slides[index];
    const vid = newSlide.querySelector('video');
    loadSlideMedia(newSlide);
    // instant skips the slide-transition animation - used when a resolved promo slide takes
    // over, or when a hidden viewport is synced to another viewport's slide.
    const reducedMotion = prefersReducedMotion() || instant;

    oldSlide.classList.remove('is-active');
    newSlide.classList.add('is-active');
    pendingSlide = null;
    setAriaHiddenAndTabIndex([oldSlide, newSlide]);

    if (reducedMotion) {
      resetSlide(oldSlide);
      resetSlide(newSlide);
    } else {
      oldSlide.style.transition = 'none';
      oldSlide.style.transform = 'translateX(0%)';
      newSlide.style.transition = 'none';
      newSlide.style.transform = `translateX(${direction * 100}%)`;

      reflow(newSlide);

      oldSlide.style.transition = `transform ${SLIDE_MS}ms ${EASE}`;
      oldSlide.style.transform = `translateX(${-direction * 100}%)`;
      newSlide.style.transition = `transform ${SLIDE_MS}ms ${EASE}`;
      newSlide.style.transform = 'translateX(0%)';

      animateContentEnter(newSlide.querySelector('.rm-content'), direction);

      const transitionMs = Math.max(SLIDE_MS, STAGGER_MS);
      cleanupTimer = setTimeout(finishSlideTransition, transitionMs + 50);
    }

    oldSlide.querySelector('video')?.pause();
    if (vid) vid.currentTime = 0;
    if (!paused) {
      vid?.play().catch(() => {});
    } else {
      vid?.pause();
    }

    cardEls[active]?.classList.remove('is-active');
    cardEls[active]?.setAttribute('aria-selected', 'false');
    active = index;
    cardEls[active]?.classList.add('is-active');
    cardEls[active]?.setAttribute('aria-selected', 'true');
    if (isMobile() && !skipTrack) {
      setTrackX(trackXForCard(active), !reducedMotion);
    }

    requestAnimationFrame(() => updateContentSpacing(block));
  };

  const preloadNextVideo = () => {
    loadSlideMedia(slides[step(active, 1)]);
  };

  const advance = () => {
    if (paused) return;
    clearTimeout(timer);
    clearFill(active);
    activate(step(active, 1), 1);
    startFill(active);
    timer = setTimeout(advance, AUTOPLAY_MS);
    preloadNextVideo();
  };

  const pause = (manual = false) => {
    if (manual) userPaused = true;
    if (paused) return;
    clearTimeout(timer);
    finishSlideTransition();
    clearFill(active);
    paused = true;
    setPlayingState(false);
    slides[active]?.querySelector('video')?.pause();
  };

  // manual=true is the explicit Play-button click: it always takes effect (clearing a
  // sticky user-pause) and still updates playback/UI under reduced motion, just without
  // scheduling auto-advance. manual=false is a system resume (breakpoint switch, scroll
  // back into view) and defers to a standing user pause or a reduced-motion preference.
  const resume = (manual = false) => {
    if (!paused) return;
    if (!manual && (userPaused || prefersReducedMotion())) return;
    if (manual) userPaused = false;
    paused = false;
    setPlayingState(true);
    slides[active]?.querySelector('video')?.play().catch(() => {});
    if (prefersReducedMotion()) return;
    clearTimeout(timer);
    startFill(active);
    timer = setTimeout(advance, AUTOPLAY_MS);
  };

  const pauseOnInteraction = (e) => {
    const target = e.target.closest('a, button');
    if (target && !target.closest('.rm-pause-play')) {
      if (!paused) pause(true);
    }
  };

  const noHover = () => window.matchMedia('(hover: none)').matches;

  cardEls.forEach((card, i) => {
    card.addEventListener('mouseenter', () => {
      if (noHover()) return;
      if (i === active) { pause(true); return; }
      clearTimeout(timer);
      clearFill(active);
      paused = true;
      userPaused = true;
      const dir = i > active ? 1 : -1;
      activate(i, dir, { skipTrack: isDesktopSmallVp });
      USER_ACTION = true;
    });
  });

  const resetBtn = cards.querySelector('.rm-card-reset');
  resetBtn?.addEventListener('click', () => {
    const firstIdx = [...slides].findIndex((s) => !isPromoPending(s));
    if (active === firstIdx) return;
    clearTimeout(timer);
    clearFill(active);
    paused = true;
    userPaused = true;
    activate(firstIdx, -1);
  });

  // this is to handle the use case where the user is on desktop, but shrinks
  // the viewport to tablet/mobile size. This was causing the next card to be
  // tracked incorrectly.
  const handleDesktopSmallVp = () => {
    if (!isDesktopSmallVp) return;
    resetBtn?.remove();
    const playPause = container.querySelector('.rm-pause-play');
    const nextBtn = createTag('button', {
      class: 'rm-arrow-next',
      type: 'button',
      'aria-label': labels.next,
    }, RESET_SVG);
    const controlsTop = createTag('div', { class: 'rm-controls-top' });
    playPause.before(controlsTop);
    controlsTop.append(playPause, nextBtn);
    nextBtn.addEventListener('click', () => {
      const next = step(active, 1);
      clearTimeout(timer);
      clearFill(active);
      paused = true;
      userPaused = true;
      setPlayingState(false);
      activate(next, 1);
    });
  };

  handleDesktopSmallVp();

  container.addEventListener('mouseover', pauseOnInteraction);
  container.addEventListener('focusin', (e) => {
    if (!e.target.closest('.rm-pause-play') && !paused) pause(true);
  });

  playPauseBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    if (paused) {
      resume(true);
    } else {
      pause(true);
    }
  });

  // mobile swipe
  let touchStartX = 0;
  let touchStartY = 0;

  container.addEventListener('touchstart', (e) => {
    touchStartX = e.changedTouches[0].clientX;
    touchStartY = e.changedTouches[0].clientY;
  }, { passive: true });

  container.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) < SWIPE_THRESHOLD || Math.abs(dy) > Math.abs(dx)) return;

    clearTimeout(timer);
    clearFill(active);
    const dir = dx < 0 ? 1 : -1;
    const next = step(active, dir);
    activate(next, dir);
    paused = true;
    userPaused = true;
    USER_ACTION = true;
    setPlayingState(false);
  }, { passive: true });

  const beginAutoplay = () => {
    if (prefersReducedMotion()) {
      paused = true;
      setPlayingState(false);
      return;
    }
    if (paused) return;
    autoplayStarted = true;
    clearTimeout(timer);
    startFill(active);
    timer = setTimeout(advance, AUTOPLAY_MS);
    preloadNextVideo();
  };
  // Start the progress bar, advance timer, and next-slide preload only once the
  // hero video presents its first frame. This keeps the first transition (and the
  // next slide's media) out of the hero's poster->first-frame window, so LCP stays
  // on the heading instead of being dragged to the late video paint. It also keeps
  // the progress bar honest: it begins when the video is actually playing.
  let resolveHeroReady;
  const heroReady = new Promise((resolve) => { resolveHeroReady = resolve; });
  const heroVideo = slides[active]?.querySelector('video');
  if (gateOnFirstFrame && heroVideo && typeof heroVideo.requestVideoFrameCallback === 'function' && !prefersReducedMotion()) {
    let started = false;
    let fallbackTimer = null;
    const kick = () => {
      if (started) return;
      started = true;
      clearTimeout(fallbackTimer);
      beginAutoplay();
      resolveHeroReady();
    };
    heroVideo.requestVideoFrameCallback(kick);
    // Capture phase so a failing <source> child (its error doesn't bubble) also kicks
    // autoplay immediately instead of waiting for the fallback.
    ['error', 'loadeddata'].forEach((ev) => {
      heroVideo.addEventListener(ev, kick, { once: true, capture: true });
    });
    fallbackTimer = setTimeout(kick, FIRST_FRAME_FALLBACK_MS);
  } else {
    requestAnimationFrame(() => {
      beginAutoplay();
      resolveHeroReady();
    });
  }

  const getActive = () => active;
  // Jump straight to a slide with no transition, so a hidden viewport can be lined up
  // with the one the user is leaving. clearFill resets the outgoing card's progress bar.
  // Clamped in case the incoming viewport has fewer authored slides than the outgoing one.
  const syncTo = (index) => {
    const target = Math.min(index, slides.length - 1);
    if (target === active || isPromoPending(slides[target])) return;
    clearFill(active);
    activate(target, 1, { instant: true });
  };

  const activateResolvedFirstPromo = () => {
    if (active === 0 || !slides[0]?.matches('.promo-placeholder.promo-resolved')) return;
    clearTimeout(timer);
    clearFill(active);
    activate(0, -1, { instant: true });
    if (autoplayStarted && !paused) beginAutoplay();
  };

  // Load the active slide's media and play its video unless autoplay is paused - used when a
  // viewport becomes visible on a breakpoint change, after it has been synced to the carried slide.
  const playActive = () => {
    const slide = slides[active];
    loadSlideMedia(slide);
    if (!paused && !prefersReducedMotion()) slide?.querySelector('video')?.play().catch(() => {});
  };

  const isUserPaused = () => userPaused;

  return {
    pause,
    resume,
    heroReady,
    getActive,
    syncTo,
    activateResolvedFirstPromo,
    playActive,
    isUserPaused,
  };
};

const buildViewport = (viewport, slides, isActiveViewport, isLight) => {
  const container = createTag('div', { class: 'rm-viewport', 'data-viewport': viewport });
  // A pending promo slide is display:none and commonly stays that way for the whole visit
  // (no promotion for this user), so the first *visible* slide - not index 0 - starts active.
  const firstIdx = Math.max(slides.findIndex((s) => !isPromoPending(s)), 0);
  slides.forEach((slide, i) => {
    decorateSlide(slide, isLight);
    slide.setAttribute('role', 'tabpanel');
    slide.setAttribute('aria-roledescription', 'slide');
    // Keep only the active viewport's first visible slide image eager; every other slide
    // image is lazy-loaded when it becomes active. (Videos default to lazy in
    // prepareVideo, so only the image needs this active-slide exception.)
    if (!(isActiveViewport && i === firstIdx)) stashSlideImage(slide);
    // A display:none promo slide must not hold the only eager poster; defer any poster
    // that wasn't already deferred in decorateAnchorVideo so promotePoster restores it later.
    const video = slide.querySelector('video');
    if (i !== firstIdx && video?.hasAttribute('poster')) {
      video.dataset.rmPoster = video.getAttribute('poster');
      video.removeAttribute('poster');
    }
  });
  slides[firstIdx]?.classList.add('is-active');
  setAriaHiddenAndTabIndex(slides);
  const cards = buildCards(slides);
  const firstCard = cards.children[firstIdx];
  firstCard?.classList.add('is-active');
  firstCard?.setAttribute('aria-selected', 'true');
  const controls = createTag('div', { class: 'rm-controls' });
  const srHint = createTag('p', { class: 'rm-sr-hint' }, labels.srHint);
  controls.append(srHint, buildPlayPause(), cards);
  container.append(controls, ...slides);
  return container;
};

const reorderSlidesMaybe = (el, viewports) => {
  const sectionMeta = el.parentElement?.querySelector('.section-metadata');
  if (!sectionMeta) return;
  const metadata = getMetadata(sectionMeta);
  const cell = metadata['starting-marquee']?.content?.[0]?.cloneNode(true);
  cell?.querySelectorAll('br').forEach((br) => br.replaceWith(','));
  cell?.querySelectorAll('p').forEach((p) => p.append(','));
  const order = (cell?.textContent || '')
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  Object.keys(viewports).forEach((vp) => {
    const slides = viewports[vp];
    const picked = [...new Set(order.map((n) => (n < 0 ? slides.length + n : n - 1)))]
      .filter((i) => Number.isInteger(i) && i >= 0 && i < slides.length);
    if (!picked.length) return;
    viewports[vp] = [
      ...picked.map((i) => slides[i]),
      ...slides.filter((_, i) => !picked.includes(i)),
    ];
  });
};

const RETRY_DELAY_MS = 5000;

// Retries each failed fragment once, through one field; its other fields then load from MAS' cache.
const retryFailedFields = (el) => {
  const waiting = new Map();
  const retries = new Map();
  let timer = null;

  const retry = () => {
    timer = null;
    waiting.forEach((fragments, key) => {
      const [first, ...rest] = [...fragments].filter((f) => f.isConnected);
      if (!first) return;
      const loaded = first.refresh(false).catch(() => false);
      retries.set(key, loaded);
      loaded.then((ok) => ok && rest.forEach((f) => f.refresh(false)));
    });
    waiting.clear();
  };

  el.addEventListener('aem:error', ({ target }) => {
    if (target?.tagName !== 'AEM-FRAGMENT') return;
    const key = ['fragment', 'pzn', 'mask'].map((attr) => target.getAttribute(attr) ?? '').join('|');
    if (retries.has(key)) {
      retries.get(key).then((ok) => ok && target.refresh(false));
      return;
    }
    if (!waiting.has(key)) waiting.set(key, new Set());
    waiting.get(key).add(target);
    if (!timer) timer = setTimeout(retry, RETRY_DELAY_MS);
  });
};

export default function init(el) {
  const viewports = groupByViewport(el);
  markPromoSlides(el, viewports);
  reorderSlidesMaybe(el, viewports);
  const initialVp = getActiveViewport();
  const isLight = el.classList.contains('light');
  const containers = Object.entries(viewports)
    .map(([vp, slides]) => buildViewport(vp, slides, vp === initialVp, isLight));
  el.replaceChildren(...containers);
  const controllersByVp = new Map();
  let activeVpName = null;
  let pendingPreload = null;
  // Only the currently visible viewport's controller should ever run. Switching breakpoints
  // (mobile/tablet/desktop) pauses the outgoing viewport - so its autoplay timer and hero
  // video don't keep running inside a display:none container - and resumes (or lazily creates)
  // the incoming one, carrying the outgoing viewport's active slide across so the breakpoints
  // stay in sync instead of each tracking its own index.
  const syncViewportAutoplay = () => {
    const activeVp = getActiveViewport();
    if (activeVp === activeVpName) return;
    const outgoing = activeVpName ? controllersByVp.get(activeVpName) : null;
    const carryIndex = outgoing?.getActive();
    outgoing?.pause();
    activeVpName = activeVp;

    let controller = controllersByVp.get(activeVp);
    if (!controller) {
      const container = containers.find((c) => c.dataset.viewport === activeVp);
      if (!container) return;
      const slides = container.querySelectorAll('.rm-slide');
      const cards = container.querySelector('.rm-cards');
      setSlideObserver(slides);
      setAnalytics(slides, cards, container, el);
      // Gate autoplay on the hero's first frame only for the initial viewport (LCP);
      // viewports created later on resize don't affect LCP, so start them right away.
      controller = startAutoplay(slides, cards, container, el, controllersByVp.size === 0);
      controllersByVp.set(activeVp, controller);
      // the promo may have resolved while this viewport was hidden and not yet initialized
      controller.activateResolvedFirstPromo();
      // Warm the remaining slides only on desktop (>= 1280px), where cards are hovered
      // and an unloaded slide would flash white; smaller viewports load slides on demand.
      controller.heroReady.then(() => {
        if (activeVp !== 'desktop' || getActiveViewport() !== activeVp) return;
        pendingPreload?.cancel();
        pendingPreload = preloadRemainingSlides(slides);
      });
    }
    if (carryIndex != null) controller.syncTo(carryIndex);
    // Carry an explicit user pause/play across breakpoints so each viewport doesn't keep its own.
    if (outgoing?.isUserPaused()) controller.pause(true);
    else if (outgoing && controller.isUserPaused()) controller.resume(true);
    controller.resume();
    controller.playActive();
  };

  loadViewportVideos(el);
  syncViewportAutoplay();
  loadLabels()
    .then(() => applyLabels(el))
    .catch((e) => window.lana?.log(`router-marquee: failed to load labels: ${e}`, { tags: 'router-marquee', severity: 'info' }));

  let lateContentFrame = null;
  const onLateContent = () => {
    if (lateContentFrame) return;
    lateContentFrame = requestAnimationFrame(() => {
      lateContentFrame = null;
      containers.forEach((container) => {
        const cards = container.querySelectorAll('.rm-card');
        container.querySelectorAll('.rm-slide').forEach((slide, i) => {
          syncCard(cards[i], slide);
          syncCardAnalytics(cards[i], slide, i);
        });
      });
      // merch.js reveals a resolved promo slide and its nav card. If the authored first slide
      // was skipped while pending, make it active once the promotion resolves.
      controllersByVp.forEach((ctrl) => ctrl.activateResolvedFirstPromo());
      dynamicLayoutUpdates(el);
    });
  };
  el.addEventListener('mas:ready', onLateContent);
  retryFailedFields(el);

  requestAnimationFrame(() => dynamicLayoutUpdates(el));
  // syncViewportAutoplay stays un-debounced: getActiveViewport() is a cheap matchMedia check,
  // and delaying the outgoing viewport's pause until resize settles would let its hidden
  // video/timer keep running for the whole drag. It no-ops within a breakpoint, so resizes
  // (e.g. the mobile address bar showing/hiding) never restart a paused video.
  window.addEventListener('resize', syncViewportAutoplay);
  import('../../../utils/action.js').then(({ debounce }) => {
    window.addEventListener('resize', debounce(() => dynamicLayoutUpdates(el), 100));
  }).catch((e) => window.lana?.log(`router-marquee: failed to load debounce: ${e}`, { tags: 'router-marquee', severity: 'info' }));

  const nextSection = el.closest('.section')?.nextElementSibling;
  if (nextSection) {
    new IntersectionObserver(([entry]) => {
      const action = entry.isIntersecting ? 'pause' : 'resume';
      if (entry.isIntersecting || entry.boundingClientRect.top > 0) {
        controllersByVp.get(activeVpName)?.[action]();
      }
    }, { rootMargin: '0px 0px -30% 0px' }).observe(nextSection);
  }
}
