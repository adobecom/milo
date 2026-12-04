const INTERACTIVE = 'button, input, select, textarea, video, audio, summary, [contenteditable], [role="slider"], [role="spinbutton"]';
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const modulo = (value, length) => ((value % length) + length) % length;

/**
 * Original-node circular navigation. The caller owns authoring, layout and controls.
 * Returns navigation, responsive refresh and teardown functions.
 */
export default function createCarousel({ track, slides, onChange, onPause = () => {} }) {
  const controller = new AbortController();
  const { signal } = controller;
  let visible = 1;
  let page = false;
  let index = 0;
  let { length } = slides;
  let stride = 0;
  let gap = 0;
  let inset = 0;
  let peek = 0;
  let peekOrigin;
  let peekRevealed = false;
  let clipStart;
  let clipEnd;
  let clipped = false;
  let firstSlot;
  let looping = false;
  let isRtl = false;
  let motion;
  let frame;
  let resizeFrame;
  let queued = 0;
  let announcing = false;
  let timer;
  let drag;
  let suppressClickUntil = 0;
  let measuredWidth = 0;
  let measuredSlideWidth = 0;
  let lastPosition = 0;

  const step = () => (page ? visible : 1);
  const last = () => (looping ? Math.floor((slides.length - 1) / step()) * step() : 0);
  const position = () => (isRtl ? -1 : 1) * track.scrollLeft;
  const updatePeekClip = (offset = position()) => {
    let progress = 0;
    if (peekRevealed) progress = 1;
    else if (peekOrigin !== undefined && stride) {
      progress = Math.min(Math.abs(offset - peekOrigin) / stride, 1);
    }
    const start = inset - peek * progress;
    const end = inset - peek;
    if (start !== clipStart) {
      track.style.setProperty('--carousel-clip-start', `${start}px`);
      clipStart = start;
    }
    if (end !== clipEnd) {
      track.style.setProperty('--carousel-clip-end', `${end}px`);
      clipEnd = end;
    }
    const needsClip = Boolean(start || end);
    if (needsClip !== clipped) {
      track.classList.toggle('is-clipped', needsClip);
      clipped = needsClip;
    }
  };
  // Recycling grid columns can slightly change floating-point measurements.
  const resized = () => track.clientWidth !== measuredWidth
    || Math.abs(slides[0].getBoundingClientRect().width - measuredSlideWidth) > 0.01;
  const listen = (element, type, fn, options = {}) => {
    element.addEventListener(type, fn, { ...options, signal });
  };
  const pause = (slide) => {
    slide.querySelectorAll('video').forEach((video) => {
      const wasPlaying = !video.paused;
      if (wasPlaying) video.pause();
      onPause(video, wasPlaying);
    });
  };
  const publish = (announce) => {
    const end = looping && !page
      ? modulo(index + visible - 1, length) + 1 : Math.min(index + visible, slides.length);
    slides.forEach((slide, i) => {
      const hidden = modulo(i - index, length) >= visible;
      if (hidden && slide.contains(document.activeElement)) track.focus({ preventScroll: true });
      slide.inert = hidden;
      slide.setAttribute('aria-hidden', String(hidden));
    });
    onChange({ start: index, end, total: slides.length, navigable: looping, announce });
  };
  const placeSlide = (slot, recycling = false) => {
    const slide = slides[modulo(slot, length)];
    if (!slide) return;
    if (recycling && slide.contains(document.activeElement)) track.focus({ preventScroll: true });
    slide.style.gridColumn = slot + 1;
  };
  const place = (offset, reset = false) => {
    const first = looping && stride ? Math.floor((offset - peek + gap) / stride) : 0;
    if (reset || firstSlot === undefined || Math.abs(first - firstSlot) >= length) {
      slides.forEach((slide, i) => placeSlide(first + modulo(i - first, length)));
    } else {
      for (let slot = firstSlot; slot < first; slot += 1) placeSlide(slot + length, true);
      for (let slot = first; slot < firstSlot; slot += 1) placeSlide(slot, true);
    }
    firstSlot = first;
  };
  const scroll = (offset, reset = false) => {
    place(offset, reset);
    updatePeekClip(offset);
    track.scrollTo({ left: (isRtl ? -1 : 1) * offset, behavior: 'instant' });
  };
  const clearSettleTimer = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const cancelMotion = () => {
    cancelAnimationFrame(frame);
    motion = null;
    queued = 0;
    clearSettleTimer();
  };
  const rebase = () => {
    if (!looping) return;
    const offset = position();
    const shift = Math.round(offset / (length * stride) - 1) * length * stride;
    if (shift) {
      scroll(offset - shift, true);
      if (drag) {
        drag.scroll -= (isRtl ? -1 : 1) * shift;
        drag.start -= shift;
      }
    }
  };
  const complete = () => {
    motion = null;
    const next = looping ? modulo(Math.round(position() / stride), length) : 0;
    const changed = next !== index;
    index = next;
    if (changed) peekRevealed = true;
    peekOrigin = undefined;
    rebase();
    updatePeekClip();
    lastPosition = position();
    publish(changed || announcing);
    announcing = false;
    if (queued) {
      const direction = Math.sign(queued);
      queued -= direction;
      // eslint-disable-next-line no-use-before-define
      advance(direction);
    }
  };
  const animate = (target) => {
    cancelAnimationFrame(frame);
    clearSettleTimer();
    const from = position();
    if (!peekRevealed && peekOrigin === undefined) peekOrigin = from;
    if (reducedMotion() || Math.abs(target - from) < 0.5) {
      scroll(target);
      complete();
      return;
    }
    const animation = { from, target, started: performance.now() };
    motion = animation;
    const tick = () => {
      if (motion !== animation) return;
      const progress = Math.min((performance.now() - animation.started) / 360, 1);
      const eased = 1 - (1 - progress) ** 3;
      scroll(from + (target - from) * eased);
      if (progress < 1) frame = requestAnimationFrame(tick);
      else complete();
    };
    frame = requestAnimationFrame(tick);
  };
  const advance = (direction) => {
    if (!looping) return;
    if (motion) { queued += direction; return; }
    announcing = true;
    animate((Math.round(position() / (stride * step())) + direction) * stride * step());
  };
  const settle = () => {
    clearSettleTimer();
    // Resizing can emit scrollend before the new slide geometry is measured.
    if (motion || drag || !stride || resized()) return;
    animate(Math.round(position() / (stride * step())) * stride * step());
  };
  const goTo = (next) => {
    cancelMotion();
    announcing = true;
    const cycle = Math.round((position() / stride - next) / length);
    animate((cycle * length + next) * stride);
  };
  const refresh = (options = { visible, page }) => {
    cancelAnimationFrame(resizeFrame);
    cancelMotion();
    ({ visible, page } = options);
    looping = slides.length > visible;
    length = looping && page ? Math.ceil(slides.length / visible) * visible : slides.length;
    track.style.setProperty('--carousel-visible', visible);
    track.style.setProperty('--carousel-extent', looping ? length * 3 : slides.length);
    const style = getComputedStyle(track);
    isRtl = style.direction === 'rtl';
    gap = parseFloat(style.columnGap) || 0;
    measuredSlideWidth = slides[0].getBoundingClientRect().width;
    stride = measuredSlideWidth + gap;
    inset = parseFloat(style.paddingInlineStart) || 0;
    // A small ring cannot show the same original slide in both gutters at once.
    peek = looping ? Math.min(inset, ((length - visible) * stride) / 2) : 0;
    peekOrigin = undefined;
    measuredWidth = track.clientWidth;
    index = looping ? (Math.floor(Math.min(index, slides.length - 1) / step()) * step()) : 0;
    track.classList.toggle('is-rtl', isRtl);
    track.tabIndex = looping ? 0 : -1;
    const target = looping ? (length + index) * stride : 0;
    scroll(target, true);
    lastPosition = position();
    // Chrome can update scroll overflow one frame after revealing a hidden grid.
    if (measuredWidth && measuredSlideWidth && Math.abs(lastPosition - target) > 1) {
      frame = requestAnimationFrame(() => {
        scroll(target, true);
        lastPosition = position();
      });
    }
    publish(false);
  };
  const syncDirection = () => {
    if ((getComputedStyle(track).direction === 'rtl') === isRtl) return false;
    refresh();
    return true;
  };

  listen(track, 'scroll', () => {
    const offset = position();
    if (motion || drag) {
      lastPosition = offset;
      return;
    }
    if (!stride || offset === lastPosition || (timer === undefined && syncDirection())) return;
    if (!peekRevealed && peekOrigin === undefined) peekOrigin = lastPosition;
    place(offset);
    rebase();
    updatePeekClip();
    lastPosition = position();
    clearSettleTimer();
    timer = setTimeout(settle, 160);
  }, { passive: true });
  listen(track, 'scrollend', () => { if (timer !== undefined) settle(); });
  listen(track, 'keydown', (event) => {
    if (event.target !== track || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    syncDirection();
    if (event.key === 'Home') goTo(0);
    else if (event.key === 'End') goTo(last());
    else advance((event.key === 'ArrowRight') !== isRtl ? 1 : -1);
  });
  // Mouse, touch and pen share one drag path; CSS leaves vertical panning to the browser.
  listen(track, 'pointerdown', (event) => {
    if (drag || !event.isPrimary || event.button !== 0
      || event.target.closest(INTERACTIVE) || !looping) return;
    syncDirection();
    cancelMotion();
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      scroll: track.scrollLeft,
      start: position(),
      active: false,
    };
    if (!peekRevealed && peekOrigin === undefined) peekOrigin = position();
  });
  listen(track, 'pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    if (!drag.active) {
      if (Math.abs(dx) < 8) return;
      if (Math.abs(event.clientY - drag.y) > Math.abs(dx)) { drag = null; settle(); return; }
      drag.active = true;
      if (event.pointerType === 'mouse') window.getSelection()?.removeAllRanges();
      track.setPointerCapture(event.pointerId);
      track.classList.add('is-dragging');
    }
    event.preventDefault();
    const offset = (isRtl ? -1 : 1) * (drag.scroll - dx);
    scroll(offset);
    rebase();
  });
  const finishDrag = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const { active, start, x } = drag;
    drag = null;
    track.classList.remove('is-dragging');
    if (active) {
      suppressClickUntil = performance.now() + 300;
      announcing = true;
    }
    if (active && event.type === 'pointerup' && Math.abs(event.clientX - x) > 40) {
      const distance = (x - event.clientX) * (isRtl ? -1 : 1);
      const steps = Math.max(1, Math.round(Math.abs(distance) / (stride * step())));
      animate((Math.round(start / (stride * step())) + Math.sign(distance) * steps)
        * stride * step());
    } else settle();
    if (track.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
  };
  listen(track, 'pointerup', finishDrag);
  listen(track, 'pointercancel', finishDrag);
  // Touch pointers start captured by the touched child; ignore its capture handoff to the track.
  listen(track, 'lostpointercapture', (event) => { if (event.target === track) finishDrag(event); });
  listen(track, 'pointerleave', () => { if (drag && !drag.active) { drag = null; settle(); } });
  listen(track, 'click', (event) => {
    if (event.detail === 0 || performance.now() > suppressClickUntil) return;
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true });
  listen(track, 'dragstart', (event) => { if (drag) event.preventDefault(); });
  listen(track, 'wheel', () => {
    if (motion) cancelMotion();
    syncDirection();
  }, { passive: true });

  const visibility = new IntersectionObserver((entries) => {
    entries.forEach((entry) => { if (!entry.isIntersecting) pause(entry.target); });
  }, { root: track });
  slides.forEach((slide) => visibility.observe(slide));
  listen(track, 'play', (event) => {
    if (event.target.tagName !== 'VIDEO') return;
    const rect = event.target.getBoundingClientRect();
    const viewport = track.getBoundingClientRect();
    if (rect.right <= viewport.left || rect.left >= viewport.right) {
      pause(slides.find((slide) => slide.contains(event.target)));
    }
  }, { capture: true });
  const resize = new ResizeObserver(() => {
    if (!resized() && stride) return;
    cancelAnimationFrame(resizeFrame);
    // Let the browser update its scroll range after revealing or styling the track.
    resizeFrame = requestAnimationFrame(() => { if (resized() || !stride) refresh(); });
  });
  resize.observe(track);
  resize.observe(slides[0]);

  return {
    next: () => { syncDirection(); advance(1); },
    previous: () => { syncDirection(); advance(-1); },
    refresh,
    destroy: () => {
      controller.abort();
      resize.disconnect();
      visibility.disconnect();
      cancelMotion();
      cancelAnimationFrame(resizeFrame);
      slides.forEach((slide) => {
        slide.style.removeProperty('grid-column');
        slide.inert = false;
        slide.removeAttribute('aria-hidden');
      });
    },
  };
}
