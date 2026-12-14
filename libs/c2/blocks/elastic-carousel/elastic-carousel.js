import { decorateBlockText } from '../../../utils/decorate.js';
import { createTag, getFederatedUrl } from '../../../utils/utils.js';
import { sendAnalytics, processTrackingLabels } from '../../../martech/helpers.js';

const leaveTimeouts = new WeakMap();
let hoverTracked = false;
const rewindIntervals = new WeakMap();
const slideLeaveTimeouts = new WeakMap();

const CAROUSEL_MODE_QUERY = '(width < 1280px), (hover: none)';
const MOBILE_BREAKPOINT_QUERY = '(width < 768px)';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const CLONE_COUNT = 3;
const DRAG_THRESHOLD_PX = 40;
const DRAG_LOCK_PX = 8;
const SNAP_TIMEOUT_MS = 560;
const WHEEL_COOLDOWN_MS = 500;

const isSvgUrl = (url) => /\.svg(\?.*)?$/i.test(url || '');
const isRtl = () => document.documentElement.getAttribute('dir') === 'rtl';
const isCarouselMode = () => window.matchMedia(CAROUSEL_MODE_QUERY).matches;
const prefersReducedMotion = () => window.matchMedia(REDUCED_MOTION_QUERY).matches;

const getCarouselName = (link) => link?.innerText?.split('|')?.[1]?.trim() || 'Adobe slides';

const stopRewind = (video) => {
  clearInterval(rewindIntervals.get(video));
  rewindIntervals.delete(video);
};

const playVideo = (video) => {
  if (!video) return;
  stopRewind(video);
  video.muted = true;
  if (video.preload === 'none') video.preload = 'metadata';
  if (video.readyState === 0
    && (video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE
      || video.networkState === HTMLMediaElement.NETWORK_EMPTY)) {
    video.load();
  }
  if (video.ended) video.currentTime = 0;
  video.play().catch(() => { });
};

const rewindVideo = (video) => {
  if (!video) return;
  stopRewind(video);
  video.pause();
  if (video.currentTime <= 0) return;
  const startSystemTime = Date.now();
  const startVideoTime = video.currentTime;
  const intervalRewind = setInterval(() => {
    const elapsed = Date.now() - startSystemTime;
    const nextTime = Math.max(startVideoTime - elapsed / 1000, 0);
    video.currentTime = nextTime;
    if (nextTime === 0) stopRewind(video);
  }, 30);
  rewindIntervals.set(video, intervalRewind);
};

const disableHoverOnScroll = (carousel) => {
  let timer;
  const controller = new AbortController();
  window.addEventListener('wheel', () => {
    if (isCarouselMode()) return;
    clearTimeout(timer);
    carousel.classList.add('disable-hover');
    timer = setTimeout(() => {
      carousel.classList.remove('disable-hover');
    }, 100);
  }, { signal: controller.signal });
  return controller;
};

const onSlideLeave = (event) => {
  if (isCarouselMode()) return;
  const video = event?.target?.querySelector('video');
  if (!video) return;

  clearTimeout(slideLeaveTimeouts.get(video));
  slideLeaveTimeouts.set(video, setTimeout(() => {
    rewindVideo(video);
  }, 100));
};

const removeHovered = (carousel) => {
  const slides = carousel?.querySelectorAll('.elastic-carousel-item');
  [...slides]?.forEach((sld) => sld.classList.remove('hovered'));
};

const onCarouselLeave = (event) => {
  if (isCarouselMode()) return;
  const carouselContainer = event.target;
  clearTimeout(leaveTimeouts.get(carouselContainer));
  leaveTimeouts.set(carouselContainer, setTimeout(() => {
    carouselContainer.classList.remove('stick-left', 'stick-right');
    carouselContainer.style.minHeight = '';
    removeHovered(carouselContainer.closest('.elastic-carousel'));
  }, 10));
};

const onCarouselFocusOut = (event) => {
  if (isCarouselMode()) return;
  const carouselContainer = event.currentTarget;
  if (!carouselContainer.contains(event.relatedTarget)) {
    carouselContainer.style.minHeight = '';
  }
};

const onHover = (event) => {
  if (isCarouselMode()) return;
  const slideEl = event.target;
  const video = slideEl.querySelector('video');
  clearTimeout(slideLeaveTimeouts.get(video));
  slideLeaveTimeouts.delete(video);
  if (video) playVideo(video);
  const carouselContainer = slideEl.closest('.elastic-carousel-container');
  if (!carouselContainer) return;
  clearTimeout(leaveTimeouts.get(carouselContainer));

  const slideIndex = slideEl.dataset.index * 1;
  const container = slideEl.parentElement;
  if (!container) return;

  if (!container.style.minHeight) {
    container.style.minHeight = `${container.getBoundingClientRect().height}px`;
  }

  removeHovered(slideEl.closest('.elastic-carousel'));
  slideEl.classList.add('hovered');

  if (isRtl()) {
    container.classList.toggle('stick-right', slideIndex <= 3);
    container.classList.toggle('stick-left', slideIndex === 5);
  } else {
    container.classList.toggle('stick-left', slideIndex <= 3);
    container.classList.toggle('stick-right', slideIndex === 5);
  }

  if (!hoverTracked) {
    hoverTracked = true;
    const block = slideEl.closest('[daa-lh]');
    const blockName = block?.getAttribute('daa-lh');
    const section = block?.parentElement?.closest('[daa-lh]');
    const sectionName = section?.getAttribute('daa-lh');
    sendAnalytics(`user-hover|${sectionName}|${blockName}`);
  }
};

const buildSlide = ({ slide, index }) => {
  const children = [...slide.children];
  const left = children[0];
  const right = children[1];

  const [iconContainer, heading, linkName, description] = left.children;
  const icon = iconContainer?.querySelector('img');
  const asset = right.children[0];
  const link = left.lastElementChild?.querySelector('a');

  if (asset?.dataset.videoSource) {
    asset.setAttribute('preload', 'none');
    asset.appendChild(createTag('source', { src: asset?.dataset.videoSource, type: 'video/mp4' }));
    asset.setAttribute('muted', true);
    asset.setAttribute('tabindex', '-1');
    asset.removeAttribute('controls');
  }

  if (isSvgUrl(asset?.src)) asset.src = getFederatedUrl(asset.src);
  if (isSvgUrl(icon?.src)) icon.src = getFederatedUrl(icon.src);

  // TODO: update to ensure classes are mapped to C2 variables
  // TODO: see if eyebrow class can be applied directly to footer headline
  decorateBlockText(left);

  const content = `
    <div class='elastic-carousel-item-container' id='elastic-carousel-slide-${index + 1}'>
      <div class='elastic-carousel-item-header'>
        ${icon.outerHTML}
        ${heading?.outerHTML}
      </div>
      <div class='elastic-carousel-item-media'>
        ${asset.outerHTML}
      </div>
      <div class='elastic-carousel-item-footer'>
        ${linkName?.outerHTML}
        ${description?.outerHTML}
      </div>
    </div>
  `;

  const slideEl = createTag('a', {
    class: 'elastic-carousel-item',
    tabindex: 0,
    href: link?.href,
    'data-index': index + 1,
    'data-real-index': index,
    role: 'link',
    'aria-describedby': `elastic-carousel-slide-${index + 1}`,
    'daa-ll': `${processTrackingLabels(linkName?.textContent)}-${index + 1}--${processTrackingLabels(heading?.textContent)}`,
  }, content);

  slideEl.addEventListener('mouseleave', onSlideLeave);
  slideEl.addEventListener('mouseenter', onHover);
  slideEl.addEventListener('focus', onHover);
  return slideEl;
};

const CHEVRON_LEFT_SVG = '<svg aria-hidden="true" focusable="false" width="6" height="10" viewBox="0 0 6 10" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5 1L1 5L5 9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CHEVRON_RIGHT_SVG = '<svg aria-hidden="true" focusable="false" width="6" height="10" viewBox="0 0 6 10" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M1 1L5 5L1 9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const buildControls = (carouselName) => {
  const controlsContainer = createTag('div', {
    class: 'elastic-carousel-controls',
    role: 'group',
    'aria-label': `${carouselName} controls`,
  });

  const prevButton = createTag('button', {
    type: 'button',
    class: 'elastic-carousel-control elastic-carousel-prev',
    'aria-label': 'Previous slide',
  }, CHEVRON_LEFT_SVG);

  const nextButton = createTag('button', {
    type: 'button',
    class: 'elastic-carousel-control elastic-carousel-next',
    'aria-label': 'Next slide',
  }, CHEVRON_RIGHT_SVG);

  controlsContainer.append(prevButton, nextButton);
  return controlsContainer;
};

const decorateCarousel = (carousel) => {
  const slides = [...carousel.children];
  if (isRtl()) slides.reverse();
  const carouselName = getCarouselName(slides[0]?.querySelector('a'));
  const decoratedSlides = slides.map((slide, index) => buildSlide({ slide, index }));
  const carouselContainer = createTag('div', { class: 'elastic-carousel-container' });
  carouselContainer.append(...decoratedSlides);
  carousel.replaceChildren();
  carousel.append(carouselContainer);
  if (decoratedSlides.length > 1) {
    carousel.append(buildControls(carouselName));
  }
  carousel.dataset.role = 'group';
  carousel.dataset.ariaRoledescription = 'carousel';
  carousel.dataset.ariaLabel = carouselName;
  carousel.dataset.ariaRole = 'group';
  return carousel;
};

const upgradeVideoPreload = (carousel) => {
  const videos = [...carousel.querySelectorAll('video')];
  if (!videos.length) return;
  const controller = new AbortController();
  const upgrade = () => {
    videos.forEach((video) => { video.preload = 'metadata'; });
    controller.abort();
  };
  ['scroll', 'mousemove', 'touchstart', 'keydown'].forEach((event) => {
    window.addEventListener(event, upgrade, { signal: controller.signal, once: true });
  });
};

const createSlideClone = (slide, realIndex) => {
  const clone = slide.cloneNode(true);
  clone.dataset.clone = 'true';
  clone.dataset.realIndex = String(realIndex);
  clone.setAttribute('aria-hidden', 'true');
  clone.setAttribute('tabindex', '-1');
  clone.removeAttribute('aria-describedby');
  clone.classList.remove('active', 'hovered');
  const inner = clone.querySelector('.elastic-carousel-item-container');
  if (inner) inner.removeAttribute('id');
  const video = clone.querySelector('video');
  if (video) {
    video.pause();
    video.removeAttribute('autoplay');
    video.preload = 'none';
    video.setAttribute('preload', 'none');
    if (video.poster) {
      video.querySelectorAll('source').forEach((source) => source.remove());
    }
  }
  return clone;
};

const setupCarouselMode = (carousel) => {
  const container = carousel.querySelector('.elastic-carousel-container');
  const realSlides = [...container.querySelectorAll('.elastic-carousel-item')];
  const prevButton = carousel.querySelector('.elastic-carousel-prev');
  const nextButton = carousel.querySelector('.elastic-carousel-next');
  const controller = new AbortController();
  const { signal } = controller;

  let enabled = false;
  let clonesActive = false;
  let activeRealIndex = 0;
  let trackIndex = 0;
  let activeVideo = null;
  let isVisible = true;
  let snapTimer = null;
  let snapHandler = null;
  let metrics = { carouselWidth: 0, activeWidth: 0, inactiveWidth: 0, gap: 0 };

  let pointerId = null;
  let pointerDownSlide = null;
  let pointerDownWasActive = null;
  let startX = 0;
  let startY = 0;
  let dragStartTime = 0;
  let dragDeltaX = 0;
  let axisLocked = null;
  let isDragging = false;
  let didDrag = false;
  let lastWheelTime = 0;

  const getItems = () => [...container.children];
  const isCloneIndex = (idx) => clonesActive
    && (idx < CLONE_COUNT || idx >= CLONE_COUNT + realSlides.length);

  const clearPendingSnap = () => {
    if (snapTimer) {
      clearTimeout(snapTimer);
      snapTimer = null;
    }
    if (snapHandler) {
      container.removeEventListener('transitionend', snapHandler);
      snapHandler = null;
    }
  };

  const syncActiveVideo = () => {
    const nextVideo = realSlides[activeRealIndex]?.querySelector('video') || null;
    if (activeVideo && activeVideo !== nextVideo) {
      rewindVideo(activeVideo);
      activeVideo = null;
    }
    if (enabled && isVisible && nextVideo
      && (activeVideo !== nextVideo || (nextVideo.paused && !nextVideo.ended))) {
      playVideo(nextVideo);
      activeVideo = nextVideo;
    }
  };

  const getTrackTranslateX = (idx) => {
    const step = metrics.inactiveWidth + metrics.gap;
    const centerFromStart = idx * step + metrics.activeWidth / 2;
    const offset = metrics.carouselWidth / 2 - centerFromStart;
    return isRtl() ? -offset : offset;
  };

  const applyActiveClass = (targetIdx) => {
    const items = getItems();
    items.forEach((item, idx) => {
      item.classList.toggle('active', idx === targetIdx);
    });
  };

  const measureAndPosition = () => {
    if (!enabled || !realSlides.length) return;
    const items = getItems();
    const activeItem = items[trackIndex];
    if (!activeItem) return;

    container.classList.add('no-transition');
    container.style.transition = 'none';
    items.forEach((item) => { item.style.transition = 'none'; });
    applyActiveClass(trackIndex);
    // Force layout so measured widths reflect the active/inactive CSS values immediately.
    container.getBoundingClientRect();

    const carouselWidth = carousel.getBoundingClientRect().width;
    const activeWidth = activeItem.getBoundingClientRect().width;
    const sampleInactive = items.find((item, idx) => idx !== trackIndex) || activeItem;
    const inactiveWidth = sampleInactive.getBoundingClientRect().width;
    const gap = parseFloat(getComputedStyle(container).columnGap) || 0;
    metrics = { carouselWidth, activeWidth, inactiveWidth, gap };

    container.style.transform = `translateX(${getTrackTranslateX(trackIndex)}px)`;
    container.getBoundingClientRect();
    container.style.transition = '';
    items.forEach((item) => { item.style.transition = ''; });
    container.classList.remove('no-transition');
  };

  const snapFromClone = () => {
    clearPendingSnap();
    if (!enabled || !isCloneIndex(trackIndex)) return;
    const items = getItems();
    const oldClone = items[trackIndex];
    const targetIdx = CLONE_COUNT + activeRealIndex;
    const targetReal = items[targetIdx];

    container.classList.add('no-transition');
    container.style.transition = 'none';
    if (oldClone) oldClone.style.transition = 'none';
    if (targetReal) targetReal.style.transition = 'none';
    trackIndex = targetIdx;
    applyActiveClass(trackIndex);
    container.style.transform = `translateX(${getTrackTranslateX(trackIndex)}px)`;
    container.getBoundingClientRect();

    container.style.transition = '';
    if (oldClone) oldClone.style.transition = '';
    if (targetReal) targetReal.style.transition = '';
    container.classList.remove('no-transition');
    syncActiveVideo();
  };

  const goToTrackIndex = (nextIdx, { animate = true } = {}) => {
    if (!enabled || !realSlides.length) return;
    clearPendingSnap();
    const items = getItems();
    const clampedIdx = Math.max(0, Math.min(items.length - 1, nextIdx));
    const targetItem = items[clampedIdx];
    if (!targetItem) return;

    const currentWidth = carousel.getBoundingClientRect().width;
    if (Math.abs(currentWidth - metrics.carouselWidth) > 0.5 || !metrics.activeWidth) {
      measureAndPosition();
    }

    activeRealIndex = Number(targetItem.dataset.realIndex);
    trackIndex = clampedIdx;

    if (!animate || prefersReducedMotion()) {
      if (isCloneIndex(trackIndex)) {
        trackIndex = CLONE_COUNT + activeRealIndex;
      }
      container.style.transition = 'none';
      applyActiveClass(trackIndex);
      container.style.transform = `translateX(${getTrackTranslateX(trackIndex)}px)`;
      container.getBoundingClientRect();
      container.style.transition = '';
      syncActiveVideo();
      return;
    }

    container.style.transition = '';
    applyActiveClass(trackIndex);
    container.style.transform = `translateX(${getTrackTranslateX(trackIndex)}px)`;

    if (isCloneIndex(trackIndex)) {
      snapHandler = (event) => {
        if (event.target === container && event.propertyName === 'transform') {
          snapFromClone();
        }
      };
      container.addEventListener('transitionend', snapHandler);
      snapTimer = setTimeout(snapFromClone, SNAP_TIMEOUT_MS);
    } else {
      syncActiveVideo();
    }
  };

  const goToRealIndex = (targetRealIndex, { animate = true } = {}) => {
    if (!enabled || !realSlides.length) return;
    snapFromClone();
    const n = realSlides.length;
    const normalized = ((targetRealIndex % n) + n) % n;
    if (normalized === activeRealIndex) return;

    let delta = normalized - activeRealIndex;
    if (clonesActive) {
      if (delta > n / 2) delta -= n;
      else if (delta < -n / 2) delta += n;
    }

    const items = getItems();
    const candidateIdx = trackIndex + delta;
    const fallbackIdx = clonesActive ? CLONE_COUNT + normalized : normalized;
    const nextIdx = (candidateIdx >= 0 && candidateIdx < items.length)
      ? candidateIdx
      : fallbackIdx;
    goToTrackIndex(nextIdx, { animate });
  };

  const mountClones = () => {
    if (clonesActive || realSlides.length <= 1) return;
    const n = realSlides.length;
    const leading = [];
    const trailing = [];
    for (let k = CLONE_COUNT; k >= 1; k -= 1) {
      const realIdx = (n - (k % n)) % n;
      leading.push(createSlideClone(realSlides[realIdx], realIdx));
    }
    for (let k = 0; k < CLONE_COUNT; k += 1) {
      const realIdx = k % n;
      trailing.push(createSlideClone(realSlides[realIdx], realIdx));
    }
    container.prepend(...leading);
    container.append(...trailing);
    clonesActive = true;
  };

  const unmountClones = () => {
    if (!clonesActive) return;
    container.querySelectorAll('[data-clone="true"]').forEach((clone) => clone.remove());
    clonesActive = false;
  };

  const enterCarouselMode = () => {
    if (enabled || !realSlides.length) return;
    enabled = true;
    carousel.classList.remove('disable-hover');
    container.classList.remove('stick-left', 'stick-right');
    container.style.minHeight = '';
    removeHovered(carousel);

    mountClones();
    trackIndex = clonesActive ? CLONE_COUNT + activeRealIndex : activeRealIndex;
    measureAndPosition();
    requestAnimationFrame(() => {
      if (enabled && !isDragging) measureAndPosition();
    });
    syncActiveVideo();
  };

  const exitCarouselMode = () => {
    if (!enabled) return;
    clearPendingSnap();
    enabled = false;
    pointerId = null;
    pointerDownSlide = null;
    pointerDownWasActive = null;
    isDragging = false;
    didDrag = false;
    container.classList.remove('dragging', 'no-transition');
    unmountClones();
    realSlides.forEach((slide) => {
      slide.classList.remove('active');
      slide.style.transition = '';
    });
    container.style.transform = '';
    container.style.transition = '';
    if (activeVideo) {
      rewindVideo(activeVideo);
      activeVideo = null;
    }
  };

  const syncMode = () => {
    if (isCarouselMode()) {
      if (!enabled) enterCarouselMode();
      else measureAndPosition();
    } else {
      exitCarouselMode();
    }
  };

  const stepSlide = (dir) => {
    if (!enabled || realSlides.length <= 1 || !dir) return;
    const items = getItems();
    const nextIdx = trackIndex + dir;
    if (nextIdx < 0 || nextIdx >= items.length) {
      snapFromClone();
      goToTrackIndex(trackIndex + dir, { animate: true });
    } else {
      goToTrackIndex(nextIdx, { animate: true });
    }
  };

  // Pointer drag / touch swipe (single-card transition without overshoot)
  container.addEventListener('dragstart', (event) => {
    if (enabled) event.preventDefault();
  }, { signal });

  container.addEventListener('pointerdown', (event) => {
    if (!enabled || realSlides.length <= 1) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    pointerDownSlide = event.target.closest('.elastic-carousel-item');
    pointerDownWasActive = Boolean(pointerDownSlide?.classList.contains('active'));
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    dragStartTime = Date.now();
    dragDeltaX = 0;
    axisLocked = null;
    isDragging = false;
    didDrag = false;
  }, { signal });

  window.addEventListener('pointermove', (event) => {
    if (!enabled || event.pointerId !== pointerId) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;

    if (!axisLocked) {
      if (Math.abs(dx) < DRAG_LOCK_PX && Math.abs(dy) < DRAG_LOCK_PX) return;
      axisLocked = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      if (axisLocked === 'y') {
        pointerId = null;
        return;
      }
      isDragging = true;
      didDrag = true;
      container.classList.add('dragging');
    }

    dragDeltaX = dx;
  }, { signal });

  const endPointerDrag = (event) => {
    if (event.pointerId !== pointerId) return;
    pointerId = null;
    const wasDragging = isDragging;
    isDragging = false;
    container.classList.remove('dragging');

    if (event.type === 'pointercancel') {
      didDrag = false;
      return;
    }

    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    const horizontal = axisLocked === 'x' || (!axisLocked && Math.abs(dx) >= Math.abs(dy));
    const effectiveDeltaX = wasDragging ? (dragDeltaX || dx) : dx;

    if (horizontal && Math.abs(effectiveDeltaX) >= DRAG_LOCK_PX) {
      const elapsed = Math.max(Date.now() - dragStartTime, 1);
      const velocity = Math.abs(effectiveDeltaX) / elapsed;
      const shouldAdvance = Math.abs(effectiveDeltaX) >= DRAG_THRESHOLD_PX || velocity >= 0.35;

      if (shouldAdvance) {
        didDrag = true;
        const dir = (effectiveDeltaX < 0 ? 1 : -1) * (isRtl() ? -1 : 1);
        stepSlide(dir);
      }
    }

    if (didDrag) setTimeout(() => { didDrag = false; }, 0);
  };

  window.addEventListener('pointerup', endPointerDrag, { signal });
  window.addEventListener('pointercancel', endPointerDrag, { signal });

  // Horizontal trackpad wheel navigation
  carousel.addEventListener('wheel', (event) => {
    if (!enabled || realSlides.length <= 1) return;
    if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) || Math.abs(event.deltaX) < 10) return;
    event.preventDefault();
    const now = Date.now();
    if (now - lastWheelTime < WHEEL_COOLDOWN_MS) return;
    lastWheelTime = now;
    const dir = (event.deltaX > 0 ? 1 : -1) * (isRtl() ? -1 : 1);
    stepSlide(dir);
  }, { signal, passive: false });

  // Tap/click: inactive card centers & activates; active card navigates
  container.addEventListener('click', (event) => {
    if (!enabled) return;
    const clickedSlideOnDown = pointerDownSlide;
    const wasActiveOnDown = pointerDownWasActive;
    pointerDownSlide = null;
    pointerDownWasActive = null;

    if (didDrag) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const slide = event.target.closest('.elastic-carousel-item');
    if (!slide) return;
    const isCenteredActive = slide.classList.contains('active')
      && (slide !== clickedSlideOnDown || wasActiveOnDown !== false);
    if (!isCenteredActive) {
      event.preventDefault();
      event.stopPropagation();
      const clickedIdx = getItems().indexOf(slide);
      if (clickedIdx !== -1 && clickedIdx !== trackIndex) {
        goToTrackIndex(clickedIdx, { animate: true });
      }
    }
  }, { signal });

  // Clear pointer state on keyboard navigation so Tab focus still centers slides
  carousel.addEventListener('keydown', () => {
    pointerDownSlide = null;
    pointerDownWasActive = null;
  }, { signal });

  // Focus on a real slide in carousel mode centers & activates it (keyboard only)
  container.addEventListener('focusin', (event) => {
    if (!enabled) return;
    const slide = event.target.closest('.elastic-carousel-item');
    if (!slide || slide.dataset.clone === 'true') return;
    if (slide === pointerDownSlide) return;
    const targetRealIdx = Number(slide.dataset.realIndex);
    if (targetRealIdx !== activeRealIndex) {
      goToRealIndex(targetRealIdx, { animate: true });
    }
  }, { signal });

  // Previous / next arrow controls
  prevButton?.addEventListener('click', () => {
    stepSlide(-1);
  }, { signal });

  nextButton?.addEventListener('click', () => {
    stepSlide(1);
  }, { signal });

  const mediaQuery = window.matchMedia(CAROUSEL_MODE_QUERY);
  mediaQuery.addEventListener('change', syncMode, { signal });
  const mobileMediaQuery = window.matchMedia(MOBILE_BREAKPOINT_QUERY);
  mobileMediaQuery.addEventListener('change', () => {
    if (enabled && !isDragging) measureAndPosition();
  }, { signal });

  const resizeObserver = new ResizeObserver(() => {
    if (!isDragging) syncMode();
  });
  resizeObserver.observe(carousel);

  const visibilityObserver = new IntersectionObserver(([entry]) => {
    isVisible = entry.isIntersecting;
    if (!enabled) return;
    if (isVisible) {
      syncActiveVideo();
    } else if (activeVideo) {
      rewindVideo(activeVideo);
      activeVideo = null;
    }
  }, { threshold: 0.25 });
  visibilityObserver.observe(carousel);

  syncMode();

  return () => {
    clearPendingSnap();
    controller.abort();
    resizeObserver.disconnect();
    visibilityObserver.disconnect();
    if (activeVideo) {
      stopRewind(activeVideo);
      activeVideo = null;
    }
  };
};

export default async function init(el) {
  const decoratedCarousel = decorateCarousel(el);
  upgradeVideoPreload(decoratedCarousel);
  const scrollController = disableHoverOnScroll(decoratedCarousel);
  const carouselContainer = decoratedCarousel.querySelector('.elastic-carousel-container');
  carouselContainer?.addEventListener('mouseleave', onCarouselLeave);
  carouselContainer?.addEventListener('focusout', onCarouselFocusOut);
  const teardownCarousel = setupCarouselMode(decoratedCarousel);

  new MutationObserver((_, observer) => {
    if (!document.contains(el)) {
      scrollController.abort();
      teardownCarousel();
      observer.disconnect();
    }
  }).observe(document.body, { childList: true, subtree: true });
}
