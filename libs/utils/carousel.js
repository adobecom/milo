const INTERACTIVE = 'button, input, select, textarea, video, audio, summary, [contenteditable], [role="slider"], [role="spinbutton"]';
const modulo = (value, length) => ((value % length) + length) % length;

/**
 * Circular navigation over original slide nodes. Slides keep their natural grid layout;
 * JS only assigns grid columns and a slot offset that CSS turns into a transform.
 * The caller owns authoring, sizing and controls.
 */
export default function createCarousel({ track, slides, onChange, onPause = () => {} }) {
  const controller = new AbortController();
  const { signal } = controller;
  const total = slides.length;
  let visible = 1;
  let page = false;
  let looping = false;
  let ring = total;
  let index = 0;
  let revealed = false;
  let layout = { anchor: 0, before: 0 };
  let motion;
  let queued = 0;
  let drag;
  let wheel;
  let suppressClickUntil = 0;

  const step = () => (page ? visible : 1);
  const isRtl = () => getComputedStyle(track).direction === 'rtl';
  const transitioning = () => track.getAnimations()
    .some((animation) => animation.transitionProperty === 'transform' && animation.playState === 'running');
  const listen = (element, type, fn, options = {}) => {
    element.addEventListener(type, fn, { ...options, signal });
  };
  const setOffset = (slots, shift = 0) => {
    track.style.setProperty('--carousel-offset', slots);
    track.style.setProperty('--carousel-shift', `${shift}px`);
  };
  // Puts `anchor` in column `before + 1`. `lo`/`hi` reserve slots needed by a move.
  const place = (anchor, lo = 0, hi = 0, moved = false) => {
    const spare = ring - visible - (hi - lo);
    // The start-side peek stays empty until the carousel first moves.
    const leading = revealed || moved || lo < 0;
    const before = -lo + (leading && spare >= 1 && (spare >= 2 || lo < 0) ? 1 : 0);
    if (anchor !== layout.anchor || before !== layout.before) {
      slides.forEach((slide, i) => {
        slide.style.gridColumn = modulo(i - anchor + before, ring) + 1;
      });
      layout = { anchor, before };
    }
    return before;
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
      ? modulo(index + visible - 1, ring) + 1 : Math.min(index + visible, total);
    slides.forEach((slide, i) => {
      const hidden = modulo(i - index, ring) >= visible;
      if (hidden) {
        if (slide.contains(document.activeElement)) track.focus({ preventScroll: true });
        pause(slide);
      }
      slide.inert = hidden;
      slide.setAttribute('aria-hidden', String(hidden));
    });
    onChange({ start: index, end, total, navigable: looping, announce });
  };
  const rest = () => {
    track.classList.remove('is-animating');
    setOffset(place(index));
  };
  const complete = () => {
    if (!motion || transitioning()) return;
    const { target, announce } = motion;
    motion = null;
    const changed = target !== index;
    if (changed) revealed = true;
    index = target;
    rest();
    publish(changed || announce);
    if (queued) {
      const direction = Math.sign(queued);
      queued -= direction;
      // eslint-disable-next-line no-use-before-define
      advance(direction);
    }
  };
  // Moves `d` slots from `anchor`, starting `shift` px past it; CSS runs the transition.
  const animate = (anchor, d, { shift = 0, moved = false, announce = true } = {}) => {
    const lo = Math.min(d, shift < 0 ? -1 : 0);
    const hi = Math.max(d, shift > 0 ? 1 : 0);
    motion = { target: modulo(anchor + d, ring), announce };
    track.classList.remove('is-animating');
    if (hi - lo <= ring - visible) {
      const before = place(anchor, lo, hi, moved);
      setOffset(before, shift);
      track.getBoundingClientRect();
      track.classList.add('is-animating');
      setOffset(before + d);
    }
    // No running transition means reduced motion, a hidden track or no distance.
    complete();
  };
  const advance = (direction) => {
    if (!looping || drag?.active) return;
    if (motion) { queued += direction; return; }
    animate(index, direction * step());
  };
  const goTo = (target) => {
    if (!looping || motion || drag) return;
    let d = modulo(target - index, ring);
    if (d > ring / 2) d -= ring;
    animate(index, d);
  };
  const refresh = (options = { visible, page }) => {
    ({ visible, page } = options);
    if (motion) {
      if (motion.target !== index) revealed = true;
      index = motion.target;
      motion = null;
    }
    queued = 0;
    drag = null;
    track.classList.remove('is-dragging');
    looping = total > visible;
    ring = looping && page ? Math.ceil(total / visible) * visible : total;
    index = looping ? Math.floor(Math.min(index, total - 1) / step()) * step() : 0;
    layout = {};
    track.style.setProperty('--carousel-visible', visible);
    track.tabIndex = looping ? 0 : -1;
    rest();
    publish(false);
  };

  listen(track, 'transitionend', complete);
  listen(track, 'transitioncancel', complete);
  listen(track, 'keydown', (event) => {
    if (event.target !== track || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Home') goTo(0);
    else if (event.key === 'End') goTo(looping ? Math.floor((total - 1) / step()) * step() : 0);
    else advance((event.key === 'ArrowRight') !== isRtl() ? 1 : -1);
  });

  // Drag positions are logical pixels from slide 0, unwrapped across loops.
  const follow = (position) => {
    const { stride } = drag;
    const k = Math.round(position / stride);
    const shift = position - k * stride;
    const before = place(modulo(k, ring), shift < 0 ? -1 : 0, shift > 0 ? 1 : 0, k !== 0);
    setOffset(before, shift);
  };
  const settle = (position, stride, target = Math.round(position / (stride * step())) * step()) => {
    const k = Math.round(position / stride);
    animate(modulo(k, ring), target - k, { shift: position - k * stride, moved: k !== 0 });
  };
  // Mouse, touch and pen share one drag path; CSS leaves vertical panning to the browser.
  listen(track, 'pointerdown', (event) => {
    if (drag || !event.isPrimary || event.button !== 0
      || event.target.closest(INTERACTIVE) || !looping) return;
    const rtl = isRtl();
    const stride = slides[0].getBoundingClientRect().width
      + (parseFloat(getComputedStyle(track).columnGap) || 0);
    if (!stride) return;
    let origin = index * stride;
    const frozen = Boolean(motion);
    if (frozen) {
      // Continue from the visible point of an interrupted animation.
      const { m41 } = new DOMMatrixReadOnly(getComputedStyle(track).transform);
      origin = (layout.anchor - layout.before) * stride + m41 * (rtl ? 1 : -1);
      motion = null;
      queued = 0;
      track.classList.remove('is-animating');
    }
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      rtl,
      stride,
      origin,
      frozen,
      position: origin,
      active: false,
    };
    if (frozen) follow(origin);
  });
  const abort = () => {
    const { frozen, position, stride } = drag;
    drag = null;
    if (frozen) settle(position, stride);
  };
  listen(track, 'pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    if (!drag.active) {
      if (Math.abs(dx) < 8) return;
      if (Math.abs(event.clientY - drag.y) > Math.abs(dx)) { abort(); return; }
      drag.active = true;
      if (event.pointerType === 'mouse') window.getSelection()?.removeAllRanges();
      track.setPointerCapture(event.pointerId);
      track.classList.add('is-dragging');
    }
    event.preventDefault();
    drag.position = drag.origin + dx * (drag.rtl ? 1 : -1);
    follow(drag.position);
  });
  const finish = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const {
      active, frozen, origin, position, stride, x,
    } = drag;
    drag = null;
    track.classList.remove('is-dragging');
    if (track.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
    if (!active && !frozen) return;
    if (active) suppressClickUntil = performance.now() + 300;
    const size = stride * step();
    const travel = position - origin;
    if (active && event.type === 'pointerup' && Math.abs(event.clientX - x) > 40) {
      // A deliberate swipe always moves at least one step in its direction.
      const steps = Math.max(1, Math.round(Math.abs(travel) / size));
      settle(position, stride, (Math.round(origin / size) + Math.sign(travel) * steps) * step());
    } else settle(position, stride);
  };
  listen(track, 'pointerup', finish);
  listen(track, 'pointercancel', finish);
  // Touch pointers start captured by the touched child; ignore its capture handoff to the track.
  listen(track, 'lostpointercapture', (event) => { if (event.target === track) finish(event); });
  listen(track, 'pointerleave', () => { if (drag && !drag.active) abort(); });
  listen(track, 'click', (event) => {
    if (event.detail === 0 || performance.now() > suppressClickUntil) return;
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true });
  listen(track, 'dragstart', (event) => { if (drag) event.preventDefault(); });
  // One horizontal wheel or trackpad gesture advances one step.
  listen(track, 'wheel', (event) => {
    if (!looping || drag || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
    event.preventDefault();
    clearTimeout(wheel?.timer);
    wheel ??= { sum: 0, done: false };
    wheel.timer = setTimeout(() => { wheel = null; }, 200);
    if (wheel.done) return;
    wheel.sum += event.deltaX;
    if (Math.abs(wheel.sum) < 30) return;
    wheel.done = true;
    advance(Math.sign(wheel.sum) * (isRtl() ? -1 : 1));
  }, { passive: false });
  listen(track, 'play', (event) => {
    const slide = event.target.tagName === 'VIDEO'
      && slides.find((item) => item.contains(event.target));
    if (slide?.inert) pause(slide);
  }, { capture: true });

  return {
    next: () => advance(1),
    previous: () => advance(-1),
    refresh,
    destroy: () => {
      controller.abort();
      clearTimeout(wheel?.timer);
      ['--carousel-offset', '--carousel-shift', '--carousel-visible'].forEach((name) => track.style.removeProperty(name));
      track.classList.remove('is-animating', 'is-dragging');
      slides.forEach((slide) => {
        slide.style.removeProperty('grid-column');
        slide.inert = false;
        slide.removeAttribute('aria-hidden');
      });
    },
  };
}
