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

// English defaults until the federal placeholders resolve.
const DEFAULT_LABELS = {
  pause: 'Pause',
  play: 'Play',
  pauseIcon: 'Pause icon',
  playIcon: 'Play icon',
  srHint: 'Autoplay is on. Use the Pause button for a better experience with a screen reader.',
  reset: 'Back to first',
  next: 'Next card',
  slide: 'Slide',
};
const LABEL_KEYS = {
  pause: 'pause-motion',
  play: 'play-motion',
  pauseIcon: 'pause-icon',
  playIcon: 'play-icon',
  srHint: 'autoplay-screen-reader-hint',
  reset: 'back-to-first',
  next: 'next-card',
  slide: 'slide',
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
const slideLabel = (index) => `${labels.slide} ${index + 1}`;

const getViewport = (el) => el.closest('.rm-viewport')?.dataset.viewport;
const fireAnalytic = (card, index) => {
  if (!card) return;
  const section = card.parentNode.closest('.section');
  if (!section) return;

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
    }, { threshold: 0.1 });
    io.observe(slide);
  });
};

const cardDaaLl = (index, label, config) => `rm-nav-${index + 1}--${processTrackingLabels(label, config, 20)}`;

const setAnalytics = (slides, cards, container, el) => {
  const config = getConfig();
  const mepMartech = config?.mep?.martech || '';
  SLIDE_ANALYTICS[container.dataset.viewport] = {};

  el.setAttribute('data-block-daa-lh', true);
  slides.forEach((slide, index) => {
    SLIDE_ANALYTICS[container.dataset.viewport][index] = {
      visible: false,
      label: slide.querySelector('.rm-title')?.textContent.trim()
        || cards.querySelectorAll('.rm-card-label')[index]?.textContent.trim()
        || slideLabel(index),
    };
    slide.setAttribute('daa-lh', `b${index + 1}|rm-slide${mepMartech}`);
  });
  cards.querySelectorAll('.rm-card').forEach((card, index) => {
    const { label } = SLIDE_ANALYTICS[container.dataset.viewport][index];
    card.setAttribute('daa-ll', cardDaaLl(index, label, config));
  });
};

const CHEVRON_SVG = '<svg aria-hidden="true" width="5" height="8" viewBox="0 0 5 8" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M0.75 6.75L3.75 3.75L0.75 0.75" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const RESET_SVG = '<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 12 12" fill="currentColor"><rect x="0.333984" y="2" width="1" height="8" rx="0.5"/><path d="M7.10412 1.28574C7.36448 1.02559 7.78654 1.02546 8.04682 1.28574C8.30711 1.54602 8.30698 1.96808 8.04682 2.22845L4.94201 5.33327H11.3326C11.7008 5.33327 11.9993 5.63174 11.9993 5.99993C11.9993 6.36812 11.7008 6.6666 11.3326 6.6666H4.94201L8.04682 9.77142C8.30698 10.0318 8.30711 10.4538 8.04682 10.7141C7.78654 10.9744 7.36448 10.9743 7.10412 10.7141L2.86128 6.47129C2.60093 6.21094 2.60093 5.78893 2.86128 5.52858L7.10412 1.28574Z"/></svg>';
const BREAKPOINTS = ['mobile', 'tablet', 'desktop'];
const AUTOPLAY_MS = 5000;
const FIRST_FRAME_FALLBACK_MS = 8000;
const SLIDE_MS = 300;
const STAGGER_MS = 1000;
const STAGGER_BASE = 60;
const STAGGER_STEP = 20;
const EASE = 'cubic-bezier(0.42, 0, 0, 1)';
const SWIPE_THRESHOLD = 100;

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isRtl = () => document.documentElement.dir === 'rtl';
const reflow = (el) => el?.getBoundingClientRect();
const getCssPx = (el, prop) => parseFloat(getComputedStyle(el).getPropertyValue(prop)) || 0;

const clearInlineStyles = (el, props) => {
  if (!el) return;
  props.forEach((p) => { el.style[p] = ''; });
};

const STAGGER_CHILDREN = ['.rm-eyebrow', '.rm-title', '.rm-body', '.rm-ctas'];

// Screen coordinates distinguish pointer movement from movement of the document itself.
let lastMousePoint;
let documentEntry;
const movedMouseEvents = new WeakSet();
const isPointerEntry = ({ isTrusted, screenX, screenY }) => !isTrusted
  || (!!lastMousePoint && (lastMousePoint.x !== screenX || lastMousePoint.y !== screenY));
// Firefox and WebKit can report no movement for a first move into the document; its
// boundary events precede it in the same task. Hover updates without a move expire.
document.addEventListener('mouseover', (event) => {
  if (!event.isTrusted || event.relatedTarget || lastMousePoint) return;
  documentEntry = event;
  setTimeout(() => { if (documentEntry === event) documentEntry = undefined; });
}, true);
document.addEventListener('mousemove', (event) => {
  if (!event.isTrusted) return;
  const entered = !!documentEntry;
  documentEntry = undefined;
  if (lastMousePoint ? isPointerEntry(event) : event.movementX || event.movementY || entered) {
    movedMouseEvents.add(event);
  }
  lastMousePoint = { x: event.screenX, y: event.screenY };
}, true);
document.addEventListener('mouseout', ({ isTrusted, relatedTarget, screenX, screenY }) => {
  if (isTrusted && !relatedTarget) lastMousePoint = { x: screenX, y: screenY };
}, true);

// A field merch.js gave up waiting on still renders in place later, so keep it connected.
// mas-field hides itself once it resolves empty.
const isPendingField = (mf) => !mf.hidden
  && !mf.querySelector(':scope > [data-role="mas-field-content"]')?.hasChildNodes();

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
  clearInlineStyles(slide.querySelector('.rm-content-wrapper'), ['height']);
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
      const lowerCols = lowerSlide.querySelectorAll(':scope > div');
      const [textCol, imageCol] = slide.querySelectorAll(':scope > div');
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
  const icon = textCol.querySelector('p a[href*=".svg"]');
  const label = textCol.querySelector(':scope > p:has(a[href*=".svg"]) + p');
  const cta = textCol.querySelector(':scope > p:has(> em)');
  const iconParagraph = textCol.querySelector(':scope > p:has(img[src*=".svg"])');
  const labelParagraph = iconParagraph?.nextElementSibling;
  const excludedMetadata = [icon?.closest('p'), label, iconParagraph, labelParagraph, cta];
  const eyebrow = heading?.previousElementSibling;
  if (eyebrow?.matches('p') && !excludedMetadata.includes(eyebrow)) {
    eyebrow.classList.add('rm-eyebrow', 'eyebrow');
  }
  const actualEyebrow = textCol.querySelector('.rm-eyebrow');
  // Direct children only: skip <p>s a mas-field renders inside itself.
  const body = [...textCol.querySelectorAll(':scope > p')]
    .filter((p) => [actualEyebrow, icon?.closest('p'), label, iconParagraph, labelParagraph, cta]
      .every((x) => x !== p));

  if (!body.length) return;
  const bodyEl = createTag('div', { class: 'rm-body' });
  body[0].before(bodyEl);
  body.forEach((p) => bodyEl.append(p));
};

// mas-field merch.js timed out on. [hidden] ones resolved empty, and ones whose
// aem-fragment failed (class "error", mas-field sets no attribute) will never resolve.
const PENDING_FIELDS = ':is(em, strong) mas-field:not([hidden], :has(> aem-fragment.error))';

// A late link replaces its mas-field, or the field hides or fails. Each changes the pending count.
const onPendingChange = (cta, count, callback) => {
  const observer = new MutationObserver(() => {
    if (cta.querySelectorAll(PENDING_FIELDS).length === count) return;
    observer.disconnect();
    callback();
  });
  observer.observe(cta, { childList: true, subtree: true, attributeFilter: ['hidden', 'class'] });
};

const collapseSplitMasCtas = (cta) => {
  const primary = cta.querySelector(':scope > em > strong > a[data-key]');
  const wrapper = primary?.parentElement?.parentElement;
  if (!primary || wrapper.children.length !== 1
    || primary.parentElement.children.length !== 1) return;
  const identity = [
    'href', 'data-key', 'target', 'rel', 'is', 'data-modal-hash', 'data-modal-path',
  ];
  const isMatchingSegment = (segment) => {
    if (!segment?.matches('strong') || segment.children.length !== 1) return false;
    const link = segment.firstElementChild;
    if (!link.matches('a[data-key]') || !link.dataset.key || !primary.dataset.key) return false;
    if (link.classList.contains('rm-cta-text')
      || [link.getAttribute('href'), link.dataset.modalHash]
        .some((value) => /#_button-text(?=#|$)/.test(value ?? ''))) return false;
    return link.textContent.trim() === primary.textContent.trim()
      && identity.every((attr) => link.getAttribute(attr) === primary.getAttribute(attr));
  };
  ['previousElementSibling', 'nextElementSibling'].forEach((side) => {
    let segment = wrapper[side];
    while (isMatchingSegment(segment)) {
      const next = segment[side];
      segment.remove();
      segment = next;
    }
  });
};

const decorateCtas = (textCol, isLight) => {
  const cta = textCol.querySelector(':scope > p:has(> em)');
  if (!cta) return;
  cta.classList.add('rm-ctas', 'action-area');
  cta.classList.toggle('dark', !isLight);
  [...cta.querySelectorAll('a')].filter(shouldBlockFreeTrialLinks).forEach((link) => link.remove());
  const pending = cta.querySelectorAll(PENDING_FIELDS).length;
  if (!pending) collapseSplitMasCtas(cta);
  cta.querySelectorAll('a').forEach((link) => {
    const marker = /#_button-text(?=#|$)/g;
    if (!link.classList.contains('rm-cta-text')
      && ![link.getAttribute('href'), link.dataset.modalHash]
        .some((value) => value?.match(marker))) return;
    ['href', 'data-modal-hash'].forEach((attr) => {
      const value = link.getAttribute(attr);
      if (value) link.setAttribute(attr, value.replace(marker, ''));
    });
    link.classList.remove('con-button', 'rm-cta-primary', 'fill', 'outline');
    link.classList.add('rm-cta-text');
  });
  const primary = cta.querySelector('em > strong a:not(.rm-cta-text)');
  const secondary = cta.querySelector('em > a:not(.rm-cta-text)');
  primary?.classList.add('con-button', 'rm-cta-primary', 'fill', 'outline');
  secondary?.classList.add('con-button', 'outline');
  const textLinks = [...cta.querySelectorAll('a')]
    .filter((link) => link !== primary && link !== secondary && !shouldBlockFreeTrialLinks(link));
  // Keep pending fields so their late link can arrive, then decorate again.
  if (pending) {
    onPendingChange(cta, pending, () => decorateCtas(textCol, isLight));
    return;
  }
  textLinks.forEach((link) => link.classList.add('rm-cta-text'));
  cta.replaceChildren(...[primary, secondary, ...textLinks].filter(Boolean)
    .filter((link) => !shouldBlockFreeTrialLinks(link)));
};

const prepareVideo = (container) => {
  const videoContainer = container?.matches('.video-container')
    ? container
    : container?.querySelector('.video-container');
  const video = videoContainer?.querySelector('video')
    ?? (container?.matches('video') ? container : container?.querySelector('video'));
  if (!video) return;
  // data-hoverplay is used as an opt out from the decoration logic in decorate.js
  ['playsinline', 'muted', 'loop', 'data-hoverplay'].forEach((attr) => {
    video.setAttribute(attr, '');
  });
  video.muted = true;
  // The router's play/pause control drives playback; never show native controls.
  video.controls = false;
  video.tabIndex = -1;
  video.removeAttribute('autoplay');
  // Lazy by default so no slide video is eager-fetched (decorate.js re-appends a
  // <source> via a 1000px-rootMargin observer, which would otherwise starve the
  // hero poster's download). loadVideo opts a video back in when its slide loads.
  video.preload = 'none';
  const src = video.dataset.videoSource || video.dataset.lazySrc
    || video.getAttribute('src') || video.querySelector('source')?.getAttribute('src');
  video.removeAttribute('src');
  video.querySelectorAll('source').forEach((s) => s.remove());
  if (src) video.dataset.lazySrc = src;
  if (videoContainer) {
    videoContainer.querySelector('.pause-play-wrapper')?.remove();
    videoContainer.replaceWith(video);
  }
};

const getActiveViewport = () => {
  if (window.matchMedia('(width >= 1280px)').matches) return 'desktop';
  if (window.matchMedia('(width >= 768px)').matches) return 'tablet';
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

// Chrome sizes a <video> to its poster until a frame plays, so a poster whose ratio differs
// from the video shifts the layout. Lock the box to the video's ratio once metadata arrives.
const lockForegroundRatio = (video) => {
  if (!video.hasAttribute('data-rm-foreground')) return;
  const lock = () => {
    if (video.videoWidth) video.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
  };
  if (video.readyState >= HTMLMediaElement.HAVE_METADATA) lock();
  else video.addEventListener('loadedmetadata', lock, { once: true });
};

const loadVideo = (video) => {
  if (!video || video.dataset.loaded) return;
  promotePoster(video);
  lockForegroundRatio(video);

  const src = video.dataset.lazySrc;
  const primed = video.preload === 'metadata' && video.querySelector('source');
  if (src && !video.querySelector('source')) {
    video.appendChild(createTag('source', { src, type: 'video/mp4' }));
  }
  video.preload = 'auto';
  // A primed video already has its source; reloading would discard the fetched metadata.
  if (!primed) video.load();
  video.dataset.loaded = 'true';
};

// Fetch only the metadata of an off-screen foreground video so its box is locked to the
// video's ratio before the slide arrives.
const primeVideoSize = (video) => {
  if (!video || video.dataset.loaded || video.querySelector('source')) return;
  const src = video.dataset.lazySrc;
  if (!src) return;
  promotePoster(video);
  lockForegroundRatio(video);
  video.appendChild(createTag('source', { src, type: 'video/mp4' }));
  video.preload = 'metadata';
  video.load();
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
  slide?.querySelectorAll('video').forEach(loadVideo);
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
    slide.querySelectorAll('video').forEach(promotePoster);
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

const getBackgroundVideo = (slide) => slide?.querySelector('.rm-background video');
const getForegroundVideo = (slide) => slide?.querySelector('.rm-foreground video');
// The router's play/pause control drives both background and foreground video (WCAG 2.2.2).
const getSlideVideos = (slide) => [getBackgroundVideo(slide), getForegroundVideo(slide)]
  .filter(Boolean);
const playSlideVideos = (slide) => getSlideVideos(slide)
  .forEach((video) => video.play().catch(() => {}));
const pauseSlideVideos = (slide) => getSlideVideos(slide).forEach((video) => video.pause());

const loadViewportVideos = (el) => {
  const vp = el.querySelector(`.rm-viewport[data-viewport="${getActiveViewport()}"]`);
  const activeSlide = vp?.querySelector('.rm-slide.is-active');
  loadSlideImage(activeSlide);
  getSlideVideos(activeSlide).forEach(playActiveVideo);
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

const normalizeMediaVideos = (container) => {
  container?.querySelectorAll('a[href]').forEach((anchor) => {
    if (!/\.mp4$/i.test(anchor.pathname)) return;
    const posterTemplate = createTag('template');
    // Keep serialized poster images inert until the router promotes the poster.
    posterTemplate.innerHTML = anchor.dataset.videoPoster ?? '';
    const poster = anchor.querySelector('picture img, img')
      ?? posterTemplate.content.querySelector('img');
    const attrs = { 'data-video-source': anchor.href };
    const posterSrc = poster?.getAttribute('src') || poster?.dataset.lazySrc;
    if (posterSrc) attrs['data-rm-poster'] = posterSrc;
    const label = anchor.getAttribute('aria-label') || poster?.alt;
    if (label) attrs['aria-label'] = label;
    anchor.replaceWith(createTag('video', attrs));
  });
  unwrapMedia(container);
};

const logicalMedia = (container) => {
  const selector = 'picture, video, .video-container, img';
  return [...(container?.querySelectorAll(selector) ?? [])]
    .filter((media) => !media.parentElement.closest(selector));
};

const splitForegroundMedia = (imageCol) => {
  const authored = imageCol?.querySelector('.foreground-media');
  if (authored) {
    const media = authored.matches('picture, video, .video-container, img')
      ? authored
      : authored.querySelector('picture, video, .video-container, img');
    if (!media) return null;
    return createTag('div', { class: 'rm-foreground' }, media);
  }
  const items = logicalMedia(imageCol);
  if (items.length < 2) return null;
  return createTag('div', { class: 'rm-foreground' }, items[0]);
};

const decorateSlide = (slide, isLight) => {
  const [textCol, imageCol] = slide.querySelectorAll(':scope > div');
  slide.classList.add('rm-slide');
  imageCol?.classList.add('rm-background');
  normalizeMediaVideos(imageCol);
  textCol.classList.add('rm-content');
  const contentWrapper = createTag('div', { class: 'rm-content-wrapper container' });
  slide.insertBefore(contentWrapper, textCol);
  const foreground = splitForegroundMedia(imageCol);
  if (foreground) {
    contentWrapper.append(foreground);
    prepareVideo(foreground);
    const video = foreground.querySelector('video');
    if (video) {
      video.dataset.rmForeground = 'true';
    }
  }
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
const syncCard = (card, slide, index) => {
  const labelEl = card.querySelector('.rm-card-label');
  if (titleLabelCards.has(card)) {
    labelEl.textContent = slide.querySelector('.rm-title')?.textContent.trim()
      || slideLabel(index);
  }
  const labelLink = labelEl.querySelector('a');
  if (labelLink && !card.getAttribute('href')) card.setAttribute('href', labelLink.getAttribute('href'));
  labelEl.querySelectorAll('a').forEach((a) => a.replaceWith(...a.childNodes));
  const labelText = labelEl.textContent.trim();
  const eyebrowText = slide.querySelector('.rm-eyebrow')?.textContent.trim();
  card.setAttribute('aria-label', [eyebrowText, labelText].filter(Boolean).join(', '));
  card.querySelector('.rm-card-icon')?.setAttribute('alt', labelText);
};

const buildCard = (slide, index) => {
  const icon = [...slide.querySelectorAll('p')]
    .find((p) => p.querySelector('img[src*=".svg"]'));
  const label = icon?.nextElementSibling;
  const iconSrc = icon && getFederatedUrl(icon.querySelector('img[src*=".svg"]')?.getAttribute('src'));
  const labelText = (label?.textContent ?? slide.querySelector('.rm-title')?.textContent ?? '').trim()
    || slideLabel(index);
  const href = label?.querySelector('a')?.getAttribute('href') || '';
  const labelField = label?.querySelector('mas-field');
  const pendingLabel = labelField && isPendingField(labelField) ? labelField : null;

  icon?.remove();
  label?.remove();

  const card = createTag('a', {
    class: 'rm-card',
    href,
    role: 'tab',
    tabindex: '0',
    'aria-selected': 'false',
  });
  if (!label) titleLabelCards.add(card);
  card.replaceChildren(
    ...(iconSrc ? [createTag('img', { class: 'rm-card-icon', src: iconSrc, loading: 'lazy' })] : []),
    createTag('div', { class: 'rm-card-content' }, [
      createTag('span', { class: 'rm-card-label label' }, pendingLabel ?? labelText),
      createTag('span', { class: 'rm-card-chevron', 'aria-hidden': 'true' }, CHEVRON_SVG),
    ]),
    createTag('div', { class: 'rm-card-progress' }, [
      createTag('div', { class: 'rm-card-progress-bar' }),
    ]),
  );
  syncCard(card, slide, index);
  return card;
};

// setAnalytics captured the title on init; martech trims on-time labels before this runs.
const syncCardAnalytics = (card, slide, index) => {
  const analytics = SLIDE_ANALYTICS[getViewport(slide)]?.[index];
  const label = slide.querySelector('.rm-title')?.textContent.trim()
    || card.querySelector('.rm-card-label')?.textContent.trim()
    || slideLabel(index);
  if (!analytics || analytics.label === label) return;
  analytics.label = label;
  card.setAttribute('daa-ll', cardDaaLl(index, label, getConfig()).trim());
};

const buildReset = () => createTag('button', {
  class: 'rm-card-reset',
  type: 'button',
  'aria-label': labels.reset,
}, RESET_SVG);

const buildCards = (slides) => {
  const cards = createTag('div', { class: 'rm-cards', role: 'tablist' });
  slides.forEach((slide, index) => {
    const card = buildCard(slide, index);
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

const buildArrow = () => createTag('button', {
  class: 'rm-arrow rm-arrow-next',
  type: 'button',
  'aria-label': labels.next,
}, RESET_SVG);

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

// Rewriting an unchanged custom property still invalidates style for the whole subtree.
const setStyleVar = (el, name, value) => {
  if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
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
  const styles = getComputedStyle(controls);
  const availableWidth = controls.clientWidth
    - parseFloat(styles.paddingInlineStart)
    - parseFloat(styles.paddingInlineEnd);
  const cardWidth = cards.reduce((sum, card) => sum + card.getBoundingClientRect().width, 0)
    + Math.max(0, cards.length - 1) * getCssPx(cardsWrapper, 'column-gap');
  const resetWidth = cardsWrapper.querySelector('.rm-card-reset')?.getBoundingClientRect().width ?? 0;
  controls.classList.toggle('rm-controls-column', cardWidth + resetWidth
    + playPause.getBoundingClientRect().width + getCssPx(controls, 'column-gap') > availableWidth);
  controls.classList.toggle('rm-cards-overflow', cardWidth + resetWidth > availableWidth + 1);
  // The overflowing strip bleeds into the end padding, so cards are only clipped past it.
  controls.classList.toggle('rm-cards-clipped', cardWidth + resetWidth
    > availableWidth + parseFloat(styles.paddingInlineEnd) + 1);
  // Overflowing cards bleed through the inline padding to the viewport edges.
  setStyleVar(controls, '--rm-controls-pad-start', styles.paddingInlineStart);
  setStyleVar(controls, '--rm-controls-pad-end', styles.paddingInlineEnd);
};

const getDocumentTop = (el) => {
  const originalStyles = ['position', 'top', 'transform'].map((property) => ({
    property,
    value: el.style.getPropertyValue(property),
    priority: el.style.getPropertyPriority(property),
  }));
  el.style.setProperty('position', 'static');
  el.style.setProperty('top', 'auto');
  el.style.setProperty('transform', 'none');
  let top;
  try {
    top = el.offsetTop;
    let { offsetParent } = el;
    while (offsetParent) {
      top += offsetParent.offsetTop;
      offsetParent = offsetParent.offsetParent;
    }
  } finally {
    originalStyles.forEach(({ property, value, priority }) => {
      el.style.setProperty(property, value, priority);
    });
  }
  return top;
};

const parallaxKeys = new WeakMap();

const updateRouterParallax = (el) => {
  // Only the @supports (animation-timeline) styles read these vars; scroll-animations.js
  // handles browsers without it.
  if (!CSS.supports('animation-timeline: view()')) return;
  const section = el.closest('.section.parallax-move-up-fast');
  if (!section) return;
  const { clientHeight: viewportHeight, clientWidth } = document.documentElement;
  const sectionHeight = section.offsetHeight;
  // getDocumentTop un-sticks the section to measure it, forcing two layouts. The body
  // ResizeObserver also fires for growth below the section, so only re-measure when the
  // viewport, the section, or the content above it (previous sibling's bottom) changed.
  const prev = section.previousElementSibling;
  const anchor = prev ? prev.offsetTop + prev.offsetHeight : section.parentElement?.offsetTop;
  const key = `${viewportHeight}|${clientWidth}|${sectionHeight}|${anchor}`;
  if (parallaxKeys.get(section) === key) return;
  parallaxKeys.set(section, key);
  const start = Math.max(0, getDocumentTop(section) + sectionHeight - viewportHeight);
  setStyleVar(section, '--parallax-sticky-top', `${Math.min(0, viewportHeight - sectionHeight)}px`);
  setStyleVar(section, '--parallax-scroll-start', `${start}px`);
  setStyleVar(section, '--parallax-scroll-end', `${start + viewportHeight * 0.8}px`);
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
  let timer = null;
  let paused = false;
  let userPaused = false; // paused via explicit user action - survives breakpoint/scroll resume
  // Selecting a slide only stops rotation; slide video stays stopped only after the
  // router's Pause control (WCAG 2.2.2) or under reduced motion.
  let mediaStopped = false;
  let cleanupTimer = null; // cleanup timer that resets temp inline styles
  let pendingSlide = null; // the slide that is currently transitioning in
  let autoplayStarted = false;

  // Temporary trailing space that lets the last cards scroll to the start of the row.
  const getTail = () => Number.parseFloat(cards.style.getPropertyValue('--rm-cards-tail')) || 0;
  const setTail = (px) => {
    if (px >= 1) cards.style.setProperty('--rm-cards-tail', `${Math.ceil(px)}px`);
    else cards.style.removeProperty('--rm-cards-tail');
  };
  const baseMaxScroll = () => cards.scrollWidth - cards.clientWidth - getTail();
  // Once scrolling settles, keep only the space the current position still needs.
  let tailTimer = null;
  const settleTail = () => {
    clearTimeout(tailTimer);
    if (getTail()) setTail(Math.abs(cards.scrollLeft) - baseMaxScroll());
  };
  cards.addEventListener('scrollend', settleTail);
  cards.addEventListener('scroll', () => {
    if (!getTail()) return;
    clearTimeout(tailTimer);
    tailTimer = setTimeout(settleTail, 200);
  }, { passive: true });

  // toStart moves the card to the start of the row; otherwise it is only scrolled into view.
  const revealCard = (index, animated, { toStart = true } = {}) => {
    const card = cardEls[index];
    const strip = cards.getBoundingClientRect();
    if (!card || !strip.width) return;
    const rect = card.getBoundingClientRect();
    const styles = window.getComputedStyle(cards);
    const tail = getTail();
    const left = strip.left + Number.parseFloat(styles.paddingLeft) - (isRtl() ? tail : 0);
    const right = strip.right - Number.parseFloat(styles.paddingRight) + (isRtl() ? 0 : tail);
    if (!toStart && rect.left >= left - 1 && rect.right <= right + 1) return;
    const startDelta = isRtl() ? rect.right - right : rect.left - left;
    const endDelta = isRtl() ? rect.left - left : rect.right - right;
    const clippedAtStart = isRtl() ? rect.right > right + 1 : rect.left < left - 1;
    const delta = toStart || clippedAtStart ? startDelta : endDelta;
    if (Math.abs(delta) < 1) return;
    const target = cards.scrollLeft + delta;
    if (toStart) {
      const extra = Math.abs(target) - baseMaxScroll();
      if (extra > tail) setTail(extra);
      clearTimeout(tailTimer);
    }
    cards.scrollTo({ left: target, behavior: animated ? 'smooth' : 'auto' });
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

  const activate = (index, direction = 1, opts = {}) => {
    const { skipTrack = false, instant = false, userSelect = false } = opts;
    finishSlideTransition();

    const oldSlide = slides[active];
    const newSlide = slides[index];
    const videos = getSlideVideos(newSlide);
    loadSlideMedia(newSlide);
    // instant skips the slide-transition animation - used when a resolved promo slide takes
    // over, or when a hidden viewport is synced to another viewport's slide.
    const reducedMotion = prefersReducedMotion() || instant;

    if (!reducedMotion) {
      // Leaving the subgrid must not stretch the outgoing content over the controls row.
      const wrapper = oldSlide.querySelector('.rm-content-wrapper');
      wrapper.style.height = `${wrapper.getBoundingClientRect().height}px`;
    }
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

    pauseSlideVideos(oldSlide);
    videos.forEach((video) => { video.currentTime = 0; });
    const playMedia = !paused || (userSelect && !mediaStopped && !prefersReducedMotion());
    if (playMedia) {
      playSlideVideos(newSlide);
    } else {
      pauseSlideVideos(newSlide);
    }
    if (userSelect) setPlayingState(playMedia && videos.length > 0);

    cardEls[active]?.classList.remove('is-active');
    cardEls[active]?.setAttribute('aria-selected', 'false');
    active = index;
    cardEls[active]?.classList.add('is-active');
    cardEls[active]?.setAttribute('aria-selected', 'true');
    if (!skipTrack) revealCard(active, !reducedMotion);

    requestAnimationFrame(() => updateControlsLayout(block));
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
    pauseSlideVideos(slides[active]);
  };
  let resumeMediaOnShow = false; // a user-selected slide video was playing when hidden
  const pauseForHidden = () => {
    pause();
    if (userPaused && getSlideVideos(slides[active]).some((video) => !video.paused)) {
      resumeMediaOnShow = true;
    }
    pauseSlideVideos(slides[active]);
  };

  // manual=true is the explicit Play-button click: it always takes effect (clearing a
  // sticky user-pause) and still updates playback/UI under reduced motion, just without
  // scheduling auto-advance. manual=false is a system resume (breakpoint switch, scroll
  // back into view) and defers to a standing user pause or a reduced-motion preference.
  const resume = (manual = false) => {
    if (resumeMediaOnShow) {
      resumeMediaOnShow = false;
      if (!manual && !mediaStopped && !prefersReducedMotion()) playSlideVideos(slides[active]);
    }
    if (!paused) return;
    if (!manual && (userPaused || prefersReducedMotion())) return;
    if (manual) {
      userPaused = false;
      mediaStopped = false;
    }
    paused = false;
    setPlayingState(true);
    playSlideVideos(slides[active]);
    if (prefersReducedMotion()) return;
    clearTimeout(timer);
    startFill(active);
    timer = setTimeout(advance, AUTOPLAY_MS);
  };

  // Explicit Pause: stops rotation and every slide video until the user presses Play.
  const stopMedia = () => {
    mediaStopped = true;
    pause(true);
    setPlayingState(false);
    pauseSlideVideos(slides[active]);
  };

  const pauseOnInteraction = (e) => {
    const target = e.target.closest('a, button');
    if (target && !target.closest('.rm-pause-play')) {
      if (!paused) pause(true);
    }
  };

  const noHover = () => window.matchMedia('(hover: none)').matches;

  const selectCard = (i, opts = {}) => {
    if (i === active) { pause(true); return; }
    clearTimeout(timer);
    clearFill(active);
    paused = true;
    userPaused = true;
    const dir = i > active ? 1 : -1;
    activate(i, dir, { skipTrack: true, userSelect: true, ...opts });
    USER_ACTION = true;
  };

  cardEls.forEach((card, i) => {
    // Hover never moves the card row: moving it under a resting pointer would hover the
    // next card and cascade. Next (and keyboard focus) scrolls the row instead.
    const hover = () => {
      if (noHover()) return;
      selectCard(i);
    };
    let resting = false;
    card.addEventListener('mouseenter', (e) => {
      resting = !isPointerEntry(e);
      if (!resting) hover();
    });
    card.addEventListener('mousemove', (e) => {
      if (!resting || (e.isTrusted && !movedMouseEvents.has(e))) return;
      resting = false;
      hover();
    });
    ['pointerdown', 'mousedown'].forEach((type) => {
      card.addEventListener(type, () => {
        if (!resting) return;
        resting = false;
        hover();
      });
    });
    card.addEventListener('mouseleave', () => { resting = false; });
  });

  const resetBtn = cards.querySelector('.rm-card-reset');
  resetBtn?.addEventListener('click', () => {
    const firstIdx = [...slides].findIndex((s) => !isPromoPending(s));
    if (active === firstIdx) return;
    clearTimeout(timer);
    clearFill(active);
    paused = true;
    userPaused = true;
    activate(firstIdx, -1, { userSelect: true });
  });

  container.querySelector('.rm-arrow-next')?.addEventListener('click', () => {
    const next = step(active, 1);
    clearTimeout(timer);
    clearFill(active);
    paused = true;
    userPaused = true;
    activate(next, 1, { userSelect: true });
  });

  container.addEventListener('mouseover', pauseOnInteraction);
  container.addEventListener('focusin', (e) => {
    if (!e.target.closest('.rm-pause-play') && !paused) pause(true);
    const card = e.target.closest('.rm-card');
    if (!card) return;
    const index = cardEls.indexOf(card);
    revealCard(index, false, { toStart: false });
    // Keyboard focus selects like hover; mouse/touch focus is left to hover and click.
    if (card.matches(':focus-visible')) selectCard(index);
  });

  playPauseBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    if (filler?.classList.contains('is-playing')) stopMedia();
    else resume(true);
  });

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
    paused = true;
    userPaused = true;
    activate(next, dir, { userSelect: true });
    USER_ACTION = true;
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
  // Any slide can be swiped to next; fetch every foreground video's metadata (not its body)
  // so the box has its final size before the slide arrives.
  heroReady.then(() => slides.forEach((slide) => primeVideoSize(getForegroundVideo(slide))));
  const heroVideo = getBackgroundVideo(slides[active]) ?? getForegroundVideo(slides[active]);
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

  // Load the active slide's media and play its video unless media is stopped - used when a
  // viewport becomes visible on a breakpoint change, after it has been synced to the carried slide.
  const playActive = () => {
    const slide = slides[active];
    loadSlideMedia(slide);
    const playMedia = !prefersReducedMotion() && (!paused || (userPaused && !mediaStopped));
    if (playMedia) playSlideVideos(slide);
    if (paused) setPlayingState(playMedia && getSlideVideos(slide).length > 0);
  };

  const stopRotation = () => {
    mediaStopped = false;
    pause(true);
  };

  const isUserPaused = () => userPaused;
  const isMediaStopped = () => mediaStopped;

  return {
    pause,
    pauseForHidden,
    stopRotation,
    resume,
    heroReady,
    getActive,
    syncTo,
    activateResolvedFirstPromo,
    playActive,
    isUserPaused,
    isMediaStopped,
    stopMedia,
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
    if (i !== firstIdx) {
      slide.querySelectorAll('video[poster]').forEach((video) => {
        video.dataset.rmPoster = video.getAttribute('poster');
        video.removeAttribute('poster');
      });
    }
  });
  slides[firstIdx]?.classList.add('is-active');
  setAriaHiddenAndTabIndex(slides);
  const cards = buildCards(slides);
  const firstCard = cards.children[firstIdx];
  firstCard?.classList.add('is-active');
  firstCard?.setAttribute('aria-selected', 'true');
  // Focus reveals its own control; a parallax section's scroll to the page top would hide it.
  const controls = createTag('div', { class: 'rm-controls container', 'data-no-focus-scroll': '' });
  const srHint = createTag('p', { class: 'rm-sr-hint' }, labels.srHint);
  controls.append(srHint, createTag('div', { class: 'rm-controls-top' }, [
    buildPlayPause(), buildArrow(),
  ]), cards);
  container.append(controls, ...slides);
  return container;
};

const reorderSlidesMaybe = (el, viewports) => {
  const sectionMeta = el.parentElement?.querySelector('.section-metadata');
  if (!sectionMeta) return;
  const metadata = getMetadata(sectionMeta);
  const startIdx = Number(metadata['starting-marquee']?.text?.[0]) - 1;
  if (startIdx > 0) {
    Object.keys(viewports).forEach((vp) => {
      const slides = viewports[vp];
      if (startIdx >= slides.length) return;
      viewports[vp] = [slides[startIdx], ...slides.filter((_, i) => i !== startIdx)];
    });
  }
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
  // scroll-animations.js starts this section's parallax once its bottom reaches the viewport.
  el.closest('.section')?.setAttribute('data-parallax-start', 'bottom');
  const viewports = groupByViewport(el);
  markPromoSlides(el, viewports);
  reorderSlidesMaybe(el, viewports);
  const initialVp = getActiveViewport();
  const isLight = el.classList.contains('light');
  const containers = Object.entries(viewports)
    .map(([vp, slides]) => buildViewport(vp, slides, vp === initialVp, isLight));
  el.replaceChildren(...containers);
  const headingClass = el.classList.contains('heading-size-lg') ? 'heading-1' : 'heading-2';
  el.querySelectorAll('.rm-title').forEach((title) => title.classList.add(headingClass));
  let layoutFrame = null;
  const updateLayout = () => {
    if (layoutFrame) return;
    layoutFrame = requestAnimationFrame(() => {
      layoutFrame = null;
      updateControlsLayout(el);
      updateRouterParallax(el);
    });
  };
  const layoutObserver = new ResizeObserver(updateLayout);
  containers.forEach((container) => layoutObserver.observe(container));
  // Section metadata adds the parallax class after this block decorates, so always track page
  // geometry. border-box also catches the gnav promo bar's late body padding.
  layoutObserver.observe(document.body, { box: 'border-box' });
  window.addEventListener('resize', updateLayout);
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
    outgoing?.pauseForHidden();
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
    // Carry the user's rotation and media state across breakpoints separately: a selected
    // card stops rotation only, the Pause control also stops media.
    if (outgoing?.isMediaStopped()) controller.stopMedia();
    else if (outgoing?.isUserPaused()) controller.stopRotation();
    else if (outgoing && controller.isUserPaused()) controller.resume(true);
    controller.resume();
    controller.playActive();
  };

  loadViewportVideos(el);
  syncViewportAutoplay();

  let lateContentFrame = null;
  const onLateContent = () => {
    if (lateContentFrame) return;
    lateContentFrame = requestAnimationFrame(() => {
      lateContentFrame = null;
      containers.forEach((container) => {
        const cards = container.querySelectorAll('.rm-card');
        container.querySelectorAll('.rm-slide').forEach((slide, i) => {
          syncCard(cards[i], slide, i);
          syncCardAnalytics(cards[i], slide, i);
        });
      });
      // merch.js reveals a resolved promo slide and its nav card. If the authored first slide
      // was skipped while pending, make it active once the promotion resolves.
      controllersByVp.forEach((ctrl) => ctrl.activateResolvedFirstPromo());
      updateLayout();
    });
  };
  el.addEventListener('mas:ready', onLateContent);
  loadLabels()
    .then(() => {
      applyLabels(el);
      // re-derive the "Slide N" card fallbacks
      onLateContent();
    })
    .catch((e) => window.lana?.log(`router-marquee: failed to load labels: ${e}`, { tags: 'router-marquee', severity: 'info' }));
  retryFailedFields(el);

  requestAnimationFrame(updateLayout);
  // syncViewportAutoplay stays un-debounced: getActiveViewport() is a cheap matchMedia check,
  // and delaying the outgoing viewport's pause until resize settles would let its hidden
  // video/timer keep running for the whole drag. It no-ops within a breakpoint, so resizes
  // (e.g. the mobile address bar showing/hiding) never restart a paused video.
  window.addEventListener('resize', syncViewportAutoplay);

  const nextSection = el.closest('.section')?.nextElementSibling;
  if (nextSection) {
    new IntersectionObserver(([entry]) => {
      const action = entry.isIntersecting ? 'pauseForHidden' : 'resume';
      if (entry.isIntersecting || entry.boundingClientRect.top > 0) {
        controllersByVp.get(activeVpName)?.[action]();
      }
    }, { rootMargin: '0px 0px -30% 0px' }).observe(nextSection);
  }
}
