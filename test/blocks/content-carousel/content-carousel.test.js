import { readFile, setViewport, sendMouse, sendKeys } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import init from '../../../libs/c2/blocks/content-carousel/content-carousel.js';
import initCard from '../../../libs/c2/blocks/base-card/base-card.js';
import { applyAccessibilityEvents } from '../../../libs/utils/decorate.js';

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
async function until(predicate, message = () => 'carousel did not reach its expected settled position') {
  const deadline = performance.now() + 1500;
  while (!predicate() && performance.now() < deadline) await wait(20);
  expect(predicate(), message()).to.be.true;
}
const slots = (block) => [...block.querySelectorAll('.content-carousel-slide')];
const track = (block) => block.querySelector('.content-carousel-track');
async function movement(slide, action) {
  const frames = [];
  const sample = () => frames.push({
    time: performance.now(),
    x: slide.getBoundingClientRect().left,
  });
  sample();
  const running = (async () => {
    const deadline = performance.now() + 450;
    while (performance.now() < deadline) {
      await new Promise(requestAnimationFrame);
      sample();
    }
  })();
  await action();
  await running;
  return frames;
}

function expectSmooth(frames, distance) {
  expect(frames.length).to.be.above(5);
  expect(Math.abs(frames.at(-1).x - frames[0].x)).to.be.closeTo(Math.abs(distance), 2);
  frames.slice(1).forEach((frame, i) => {
    const dx = frame.x - frames[i].x;
    const elapsed = frame.time - frames[i].time;
    expect(dx * Math.sign(distance)).to.be.at.least(-1);
    expect(Math.abs(dx)).to.be.at.most((Math.abs(distance) * 3 * (elapsed + 20)) / 360 + 2);
  });
}

async function at(block, start) {
  const state = () => {
    const slides = slots(block);
    const viewport = track(block);
    const style = getComputedStyle(viewport);
    const rect = viewport.getBoundingClientRect();
    const slide = slides[start].getBoundingClientRect();
    const inset = parseFloat(style.paddingInlineStart);
    const visible = Number(style.getPropertyValue('--carousel-visible'));
    const end = block.classList.contains('advance-page')
      ? Math.min(start + visible, slides.length) : start + visible;
    const expected = new Set(Array.from({ length: end - start }, (_, i) => (
      (start + i) % slides.length
    )));
    return {
      visible: slides.every((slot, i) => slot.inert !== expected.has(i)),
      offset: style.direction === 'rtl'
        ? rect.right - inset - slide.right : slide.left - rect.left - inset,
    };
  };
  await until(() => {
    const current = state();
    return current.visible && Math.abs(current.offset) < 2;
  }, () => `Expected slide ${start}; received ${JSON.stringify(state())}`);
}

describe('Content Carousel', () => {
  let carousel;
  let styles;
  let source;
  before(async () => {
    source = await readFile({ path: './mocks/default.html' });
    styles = document.createElement('style');
    styles.textContent = `
      @import url('/libs/c2/blocks/content-carousel/content-carousel.css');
      @import url('/libs/c2/blocks/base-card/base-card.css');
      body { margin: 0; font: 16px/1.5 sans-serif; }
      .content-carousel { --grid-margin-width: 24px; --grid-gutter: 16px; }
      .section { position: relative; }
      .section-metadata, .sr-only { display: none; }
    `;
    document.head.append(styles);
    await until(() => styles.sheet?.cssRules.length > 2
      && [...styles.sheet.cssRules].slice(0, 2).every((rule) => rule.styleSheet?.cssRules.length));
  });
  beforeEach(async () => {
    document.body.innerHTML = source;
    await setViewport({ width: 1200, height: 900 });
  });
  afterEach(() => {
    carousel?.destroy();
    carousel = null;
    document.documentElement.removeAttribute('dir');
  });
  after(() => styles.remove());

  function build(variants = '') {
    const block = document.querySelector('.content-carousel');
    block.className = `content-carousel ${variants}`.trim();
    document.querySelectorAll('.base-card').forEach(initCard);
    carousel = init(block);
    return block;
  }

  it('preserves original blocks, IDs, event handlers, and normal child presentation', async () => {
    const original = document.querySelector('#story-1');
    const link = original.querySelector('a');
    let clicks = 0;
    link.addEventListener('click', (event) => { event.preventDefault(); clicks += 1; });
    const block = build();
    expect(block.getAttribute('aria-label')).to.equal('Customer stories');
    expect(block.querySelector('#story-1')).to.equal(original);
    expect(slots(block)).to.have.length(8);
    expect(slots(block).filter((slide) => !slide.inert)).to.have.length(1);
    link.click();
    expect(clicks).to.equal(1);
    block.querySelector('.content-carousel-previous').click();
    await at(block, 7);
    block.querySelector('.content-carousel-next').click();
    await at(block, 0);
    expect(block.querySelector('#story-1')).to.equal(original);
    expect(document.querySelectorAll('#story-1')).to.have.length(1);
  });

  [1, 2, 3, 4, 5, 6].forEach((visible) => {
    it(`shows exactly ${visible} full slides, advances one at a time and wraps`, async () => {
      const block = build(`show-${visible}`);
      const slides = slots(block);
      const { width } = slides[0].getBoundingClientRect();
      expect(width * visible + 16 * (visible - 1)).to.be.closeTo(1200 - 48, 1);
      expect(slides.filter((slide) => !slide.inert)).to.have.length(visible);
      block.querySelector('.content-carousel-next').click();
      await at(block, 1);
      expect(slides.filter((slide) => !slide.inert)).to.have.length(visible);
      track(block).focus();
      await sendKeys({ press: 'End' });
      await at(block, 7);
      block.querySelector('.content-carousel-next').click();
      await at(block, 0);
    });

    it(`advances ${visible} at a time and leaves a partial final page unfilled`, async () => {
      const block = build(`show-${visible} advance-page no-peek`);
      block.querySelector('.content-carousel-next').click();
      await at(block, visible);
      const last = Math.floor(7 / visible) * visible;
      track(block).focus();
      await sendKeys({ press: 'End' });
      await at(block, last);
      expect(slots(block).filter((slide) => !slide.inert)).to.have.length(8 - last);
      block.querySelector('.content-carousel-next').click();
      await at(block, 0);
      block.querySelector('.content-carousel-previous').click();
      await at(block, last);
    });
  });

  it('equalizes sections without clipping late-growing content or enforcing CTA alignment', async () => {
    const block = build('show-3');
    const heights = () => slots(block)
      .map((slide) => slide.firstElementChild.getBoundingClientRect().height);
    expect(new Set(heights()).size).to.equal(1);
    const previousHeight = heights()[0];
    const content = block.querySelector('#story-8 .foreground');
    const extra = document.createElement('div');
    extra.style.height = `${previousHeight + 300}px`;
    content.append(extra);
    await until(() => heights()[0] > previousHeight + 300);
    expect(new Set(heights()).size).to.equal(1);
    expect(block.scrollWidth).to.be.at.most(document.documentElement.clientWidth);
  });

  it('peeks into the gutter and clips to the grid when no-peek is enabled', () => {
    const block = build('show-3');
    const before = slots(block)[0].getBoundingClientRect().width;
    const fourth = slots(block)[3].getBoundingClientRect();
    expect(fourth.left).to.be.below(window.innerWidth);
    expect(fourth.right).to.be.above(window.innerWidth);
    expect(getComputedStyle(track(block)).clipPath).to.match(/inset\(/);
    carousel.next();
    return at(block, 1).then(() => {
      expect(getComputedStyle(track(block)).clipPath).to.equal('none');
      block.classList.add('no-peek');
      carousel.refresh({ visible: 3, page: false });
      expect(slots(block)[0].getBoundingClientRect().width).to.be.closeTo(before, 1);
      expect(track(block).getBoundingClientRect().right).to.equal(window.innerWidth - 24);
      expect(document.documentElement.scrollWidth).to.equal(window.innerWidth);
    });
  });

  it('reveals the start-side peek during the first advance and keeps it across refreshes', async () => {
    const block = build('show-3');
    const readStartClip = () => {
      const clip = getComputedStyle(track(block)).clipPath.match(/inset\(([^)]+)\)/);
      return clip ? Number(clip[1].split(/\s+/)[3].replace('px', '')) : 0;
    };
    const values = [readStartClip()];
    const running = (async () => {
      const deadline = performance.now() + 500;
      while (performance.now() < deadline) {
        await new Promise(requestAnimationFrame);
        values.push(readStartClip());
      }
    })();
    carousel.next();
    await running;
    await at(block, 1);
    expect(values[0]).to.equal(24);
    expect(values.some((value) => value > 0 && value < 24)).to.be.true;
    values.slice(1).forEach((value, i) => expect(value).to.be.at.most(values[i] + 0.1));
    expect(readStartClip()).to.equal(0);
    carousel.refresh({ visible: 2, page: false });
    await at(block, 1);
    expect(readStartClip()).to.equal(0);
  });

  it('keeps controls above an authored section background', async () => {
    const block = build('show-3');
    const background = document.createElement('div');
    background.style.cssText = 'position: absolute; inset: 0; background: white; z-index: 0';
    block.parentElement.prepend(background);
    const next = block.querySelector('.content-carousel-next');
    const rect = next.getBoundingClientRect();
    const point = [rect.x + rect.width / 2, rect.y + rect.height / 2].map(Math.round);
    expect(document.elementFromPoint(...point).closest('button')).to.equal(next);
    await sendMouse({ type: 'click', position: point });
    await at(block, 1);
  });

  it('changes viewport options without cloning or losing card state', async function responsive() {
    this.timeout(5000);
    const block = document.querySelector('.content-carousel');
    block.innerHTML = `
      <div><div>Mobile-viewport (show-6)</div></div>
      <div><div>stories</div><div>Stories</div></div>
      <div><div>Tablet-viewport (show-2)</div></div>
      <div><div>stories</div><div>Stories</div></div>
      <div><div>Desktop-viewport (show-3, advance-page, no-peek)</div></div>
      <div><div>stories</div><div>Stories</div></div>`;
    const original = document.querySelector('#story-1');
    await setViewport({ width: 390, height: 900 });
    carousel = init(block);
    expect(slots(block).filter((slide) => !slide.inert)).to.have.length(1);
    await setViewport({ width: 800, height: 900 });
    await until(() => slots(block).filter((slide) => !slide.inert).length === 2);
    await setViewport({ width: 1440, height: 900 });
    await until(() => slots(block).filter((slide) => !slide.inert).length === 3);
    block.querySelector('.content-carousel-next').click();
    await at(block, 3);
    await setViewport({ width: 390, height: 900 });
    await until(() => slots(block).filter((slide) => !slide.inert).length === 1);
    await at(block, 3);
    expect(block.classList.contains('no-peek')).to.be.false;
    expect(block.querySelector('#story-1')).to.equal(original);
    expect(slots(block)).to.have.length(8);
  });

  [false, true].forEach((page) => {
    it(`shows one full slide on mobile regardless of count (${page ? 'page' : 'single'} advancement)`, async () => {
      await setViewport({ width: 390, height: 900 });
      const block = build(`show-6 ${page ? 'advance-page' : ''}`);
      const original = slots(block)[0];
      expect(original.getBoundingClientRect().width).to.be.closeTo(390 - 48, 1);
      expect(slots(block).filter((slide) => !slide.inert)).to.have.length(1);
      carousel.next();
      await at(block, 1);
      carousel.previous();
      await at(block, 0);
      await setViewport({ width: 768, height: 900 });
      await until(() => slots(block).filter((slide) => !slide.inert).length === 6);
      expect(original.getBoundingClientRect().width * 6 + 16 * 5).to.be.closeTo(768 - 48, 1);
      await setViewport({ width: 767, height: 900 });
      await until(() => slots(block).filter((slide) => !slide.inert).length === 1);
      expect(original.getBoundingClientRect().width).to.be.closeTo(767 - 48, 1);
      expect(slots(block)[0]).to.equal(original);
    });
  });

  it('positions mobile slides when layout styles arrive after initialization', async () => {
    await setViewport({ width: 390, height: 900 });
    const pendingStyles = document.createElement('style');
    pendingStyles.textContent = `
      .content-carousel-track {
        display: block !important;
        padding-inline: 0 !important;
        column-gap: normal !important;
        overflow-x: visible !important;
      }
    `;
    document.head.append(pendingStyles);
    let block;
    try {
      block = build('show-3');
      await wait(50);
    } finally {
      pendingStyles.remove();
    }
    await at(block, 0);
    expect(slots(block)[0].getBoundingClientRect().width).to.be.closeTo(390 - 48, 1);
    carousel.next();
    await at(block, 1);
  });

  [390, 1440].forEach((width) => {
    it(`recovers when the initial scroll range is not ready at ${width}px`, async () => {
      await setViewport({ width, height: 900 });
      const pendingStyles = document.createElement('style');
      pendingStyles.textContent = '.content-carousel-track { overflow: clip !important; }';
      document.head.append(pendingStyles);
      let block;
      try {
        block = build('show-3');
      } finally {
        pendingStyles.remove();
      }
      await at(block, 0);
      carousel.next();
      await at(block, 1);
    });
  });

  it('restores authored tablet counts inside a Mobile/Desktop-only authoring group', async () => {
    const block = document.querySelector('.content-carousel');
    block.innerHTML = `
      <div><div>Mobile-viewport (show-4)</div></div>
      <div><div>stories</div><div>Stories</div></div>
      <div><div>Desktop-viewport (show-6)</div></div>
      <div><div>stories</div><div>Stories</div></div>`;
    await setViewport({ width: 767, height: 900 });
    carousel = init(block);
    expect(slots(block).filter((slide) => !slide.inert)).to.have.length(1);
    await setViewport({ width: 768, height: 900 });
    await until(() => slots(block).filter((slide) => !slide.inert).length === 4);
    await setViewport({ width: 1280, height: 900 });
    await until(() => slots(block).filter((slide) => !slide.inert).length === 6);
  });

  it('hides the RTL start-side peek until the first navigation', async () => {
    document.documentElement.dir = 'rtl';
    const block = build('show-3');
    const clip = getComputedStyle(track(block)).clipPath;
    expect(clip).to.match(/^inset\(0px 24px 0px 0px\)$/);
    carousel.next();
    await at(block, 1);
    expect(getComputedStyle(track(block)).clipPath).to.equal('none');
    carousel.previous();
    await at(block, 0);
    expect(getComputedStyle(track(block)).clipPath).to.equal('none');
  });

  it('updates inherited direction before keyboard navigation without losing position', async () => {
    const block = build('show-3');
    block.style.direction = 'rtl';
    track(block).focus();
    await sendKeys({ press: 'Home' });
    await at(block, 0);
    expect(getComputedStyle(track(block)).clipPath).to.match(/^inset\(0px 24px 0px 0px\)$/);
    await sendKeys({ press: 'ArrowLeft' });
    await at(block, 1);
    expect(track(block).scrollLeft).to.be.below(0);

    block.style.direction = 'ltr';
    await sendKeys({ press: 'ArrowRight' });
    await at(block, 2);
    expect(track(block).scrollLeft).to.be.above(0);
  });

  it('mirrors RTL navigation and page wrapping', async () => {
    document.documentElement.dir = 'rtl';
    const block = build('show-3 advance-page');
    const fourth = slots(block)[3].getBoundingClientRect();
    expect(fourth.right).to.be.above(0);
    expect(fourth.left).to.be.below(0);
    track(block).focus();
    await sendKeys({ press: 'ArrowLeft' });
    await at(block, 3);
    expect(track(block).scrollLeft).to.be.below(0);
    block.querySelector('.content-carousel-next').click();
    await at(block, 6);
    expect(slots(block).filter((slide) => !slide.inert)).to.have.length(2);
    block.querySelector('.content-carousel-next').click();
    await at(block, 0);
  });

  it('aligns the final full window and wraps backward in RTL single-step mode', async () => {
    document.documentElement.dir = 'rtl';
    const block = build('show-3');
    block.querySelector('.content-carousel-previous').click();
    await at(block, 7);
    block.querySelector('.content-carousel-next').click();
    await at(block, 0);
  });

  [false, true].forEach((rtl) => {
    [false, true].forEach((page) => {
      it(`animates across both loop boundaries without a visible reset (${rtl ? 'RTL' : 'LTR'}, ${page ? 'page' : 'single'})`, async () => {
        if (rtl) document.documentElement.dir = 'rtl';
        const block = build(`show-3 ${page ? 'advance-page' : ''}`);
        const slides = slots(block);
        const stride = slides[0].getBoundingClientRect().width + 16;
        const distance = stride * (page ? 3 : 1) * (rtl ? -1 : 1);
        const backward = await movement(slides[0], carousel.previous);
        expectSmooth(backward, distance);
        await at(block, page ? 6 : 7);
        const forward = await movement(slides[0], carousel.next);
        expectSmooth(forward, -distance);
        await at(block, 0);
        expect(slots(block)).to.deep.equal(slides);
      });
    });
  });

  it('keeps every single-step window full while it straddles the logical end', async () => {
    const block = build('show-3');
    carousel.previous();
    await at(block, 7);
    expect(slots(block).filter((slide) => !slide.inert).map((slide) => slide.getAttribute('aria-label')))
      .to.deep.equal(['Slide 1 of 8', 'Slide 2 of 8', 'Slide 8 of 8']);
    carousel.previous();
    await at(block, 6);
    expect(slots(block).filter((slide) => !slide.inert)).to.have.length(3);
  });

  it('queues rapid controls and can reverse direction without losing the requested steps', async function rapidControls() {
    this.timeout(5000);
    const block = build('show-3');
    carousel.next();
    carousel.next();
    carousel.next();
    carousel.previous();
    await at(block, 2);
    carousel.previous();
    carousel.previous();
    carousel.previous();
    await at(block, 7);
  });

  it('recycles a small ring only outside its clipped viewport', async () => {
    [...document.querySelectorAll('main > .section')].slice(8).forEach((section) => section.remove());
    document.querySelector('.content-carousel').style.setProperty('--grid-margin-width', '300px');
    const block = build('show-6');
    const slides = slots(block);
    const rects = slides.map((slide) => slide.getBoundingClientRect());
    const stride = rects[0].width + 16;
    const bounds = track(block).getBoundingClientRect();
    expect(track(block).contains(document.elementFromPoint(bounds.left + 200, bounds.top + 50)))
      .to.be.false;
    expect(track(block).contains(document.elementFromPoint(bounds.left + 260, bounds.top + 50)))
      .to.be.false;
    expect(track(block).contains(document.elementFromPoint(bounds.left + 320, bounds.top + 50)))
      .to.be.true;
    const frames = await movement(slides[0], carousel.previous);
    expectSmooth(frames, stride);
    await at(block, 6);
    expect(slides.filter((slide) => !slide.inert)).to.have.length(6);
    expect(document.documentElement.scrollWidth).to.equal(window.innerWidth);
  });

  it('keeps form keys intact and moves child focus safely before hiding its slide', async () => {
    const input = document.createElement('input');
    document.querySelector('#story-1').append(input);
    const block = build('show-3');
    input.focus();
    await sendKeys({ press: 'ArrowRight' });
    expect(document.activeElement).to.equal(input);
    await at(block, 0);
    carousel.next();
    await at(block, 1);
    expect(document.activeElement).to.equal(track(block));
    expect(input.closest('.content-carousel-slide').inert).to.be.true;
  });

  it('preserves clicks but advances only one slide after a genuine mouse drag', async () => {
    const block = build('show-3');
    let clicks = 0;
    block.querySelector('a').addEventListener('click', (event) => {
      event.preventDefault();
      clicks += 1;
    });
    const rect = slots(block)[0].getBoundingClientRect();
    await sendMouse({ type: 'move', position: [rect.left + 180, rect.top + 20].map(Math.round) });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'up' });
    expect(clicks).to.equal(1);
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [rect.left + 30, rect.top + 20].map(Math.round) });
    await sendMouse({ type: 'up' });
    await at(block, 1);
    expect(clicks).to.equal(1);
  });

  it('keeps mouse clicks and only clears text selection when a drag starts', async () => {
    const block = build('show-3');
    const link = block.querySelector('a');
    let clicks = 0;
    let pointerDownPrevented;
    link.addEventListener('click', (event) => event.preventDefault());
    link.addEventListener('click', () => { clicks += 1; });
    track(block).addEventListener('pointerdown', (event) => {
      pointerDownPrevented = event.defaultPrevented;
    }, { once: true });
    const rect = link.getBoundingClientRect();
    const point = [rect.left + rect.width / 2, rect.top + rect.height / 2].map(Math.round);
    await sendMouse({ type: 'move', position: point });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'up' });
    expect(clicks).to.equal(1);
    expect(pointerDownPrevented).to.equal(false);

    const text = block.querySelector('h3').firstChild;
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(text);
    selection.removeAllRanges();
    selection.addRange(range);
    const heading = block.querySelector('h3').getBoundingClientRect();
    const origin = [heading.left + 100, heading.top + 10].map(Math.round);
    await sendMouse({ type: 'move', position: origin });
    await sendMouse({ type: 'down' });
    expect(selection.toString()).not.to.equal('');
    await sendMouse({ type: 'move', position: [origin[0] - 12, origin[1]] });
    expect(selection.toString()).to.equal('');
    await sendMouse({ type: 'up' });
  });

  [20, 150].forEach((distance) => {
    it(`animates mouse release from a ${distance}px drag without a snap jump`, async () => {
      const block = build('show-3');
      const slides = slots(block);
      const rect = slides[0].getBoundingClientRect();
      const stride = rect.width + 16;
      const origin = [rect.left + 200, rect.top + 30].map(Math.round);
      await sendMouse({ type: 'move', position: origin });
      await sendMouse({ type: 'down' });
      await sendMouse({ type: 'move', position: [origin[0] - distance, origin[1]] });
      const frames = await movement(slides[1], () => sendMouse({ type: 'up' }));
      expectSmooth(frames, distance > 40 ? distance - stride : distance);
      await at(block, distance > 40 ? 1 : 0);
    });
  });

  it('drags with a mouse even when the first movement is slightly vertical', async () => {
    const block = build('show-3');
    const rect = slots(block)[0].getBoundingClientRect();
    const origin = [rect.left + 200, rect.top + 30].map(Math.round);
    await sendMouse({ type: 'move', position: origin });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [origin[0] - 1, origin[1] + 3] });
    await sendMouse({ type: 'move', position: [origin[0] - 150, origin[1] + 6] });
    await sendMouse({ type: 'up' });
    await at(block, 1);
    expect(window.getSelection().toString()).to.equal('');
  });

  it('continues a mouse drag through the loop boundary', async () => {
    const block = build('show-3');
    carousel.previous();
    await at(block, 7);
    const rect = slots(block)[7].getBoundingClientRect();
    const origin = [rect.left + 200, rect.top + 30].map(Math.round);
    await sendMouse({ type: 'move', position: origin });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [origin[0] - 150, origin[1]] });
    await sendMouse({ type: 'up' });
    await at(block, 0);
  });

  it('keeps a paused drag in place until the pointer is released', async () => {
    const block = build('show-3');
    const rect = slots(block)[0].getBoundingClientRect();
    const origin = [rect.left + 200, rect.top + 30].map(Math.round);
    await sendMouse({ type: 'move', position: origin });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [origin[0] - 150, origin[1]] });
    const position = track(block).scrollLeft;
    await wait(250);
    expect(track(block).scrollLeft).to.be.closeTo(position, 1);
    await sendMouse({ type: 'up' });
    await at(block, 1);
  });

  it('settles an interrupted button animation from the drag position', async () => {
    const block = build('show-3');
    const viewport = track(block);
    const stride = slots(block)[0].getBoundingClientRect().width + 16;
    carousel.next();
    await wait(80);
    const rect = viewport.getBoundingClientRect();
    const origin = [rect.left + 200, rect.top + 30].map(Math.round);
    await sendMouse({ type: 'move', position: origin });
    await sendMouse({ type: 'down' });
    const destination = (Math.round(viewport.scrollLeft / stride) + 1) % slots(block).length;
    await sendMouse({ type: 'move', position: [origin[0] - 150, origin[1]] });
    await sendMouse({ type: 'up' });
    await at(block, destination);
    await wait(200);
    await at(block, destination);
  });

  [false, true].forEach((rtl) => {
    it(`settles native scrolling and wraps in ${rtl ? 'RTL' : 'LTR'}`, async () => {
      if (rtl) document.documentElement.dir = 'rtl';
      const block = build('show-3');
      const viewport = track(block);
      const stride = slots(block)[0].getBoundingClientRect().width + 16;
      const direction = rtl ? -1 : 1;
      viewport.scrollBy({ left: direction * stride * 0.7, behavior: 'instant' });
      await at(block, 1);
      viewport.scrollBy({ left: direction * stride * -2, behavior: 'instant' });
      await at(block, 7);
    });
  });

  it('keeps wrapped slides in visual reading and keyboard order without moving their nodes', async () => {
    const block = build('show-3');
    const slides = slots(block);
    carousel.previous();
    await at(block, 7);
    expect(track(block).getAttribute('aria-owns').split(' '))
      .to.deep.equal([slides[7].id, slides[0].id, slides[1].id]);
    const focused = () => document.activeElement;
    const order = [slides[7], slides[0], slides[1]].map((slide) => slide.querySelector('a'));
    track(block).focus();
    for (const link of order) {
      await sendKeys({ press: 'Tab' });
      expect(focused() === link).to.be.true;
    }
    await sendKeys({ press: 'Tab' });
    expect(focused() === block.querySelector('.content-carousel-previous')).to.be.true;
    for (const link of [...order].reverse()) {
      await sendKeys({ press: 'Shift+Tab' });
      expect(focused() === link).to.be.true;
    }
    await sendKeys({ press: 'Shift+Tab' });
    expect(focused() === track(block)).to.be.true;
    expect(slots(block)).to.deep.equal(slides);
  });
  it('allows localized controls and meaningful settled position announcements', async () => {
    document.querySelector('.content-carousel').insertAdjacentHTML('beforeend', `
      <div><div>previous label</div><div>Zurück</div></div>
      <div><div>next label</div><div>Weiter</div></div>
      <div><div>slide label</div><div>Karte {index} von {total}</div></div>
      <div><div>position label</div><div>Karten {start} bis {end} von {total}</div></div>`);
    const block = build('show-3');
    expect(block.querySelector('.content-carousel-next').getAttribute('aria-label')).to.equal('Weiter');
    expect(slots(block)[0].getAttribute('aria-label')).to.equal('Karte 1 von 8');
    block.querySelector('.content-carousel-next').click();
    await at(block, 1);
    await until(() => block.querySelector('[aria-live]').textContent === 'Karten 2 bis 4 von 8');
    carousel.previous();
    await at(block, 0);
    carousel.previous();
    await at(block, 7);
    expect(block.querySelector('[aria-live]').textContent)
      .to.equal('Karte 8 von 8, Karte 1 von 8, Karte 2 von 8');
  });

  it('pauses every native video in an offscreen slide, including late-starting media', async () => {
    const block = build('show-3');
    const videos = [document.createElement('video'), document.createElement('video')];
    let pauses = 0;
    videos.forEach((video) => {
      Object.defineProperty(video, 'paused', { get: () => false });
      video.pause = () => { pauses += 1; };
      block.querySelector('#story-1').append(video);
    });
    await wait(50);
    carousel.next();
    carousel.next();
    await at(block, 2);
    await until(() => pauses >= 2);
    pauses = 0;
    videos[0].dispatchEvent(new Event('play'));
    expect(pauses).to.equal(2);
  });

  it('blocks shared autoplay even when another observer already paused the video', async () => {
    const block = build('show-3');
    const video = document.createElement('video');
    video.autoplay = true;
    Object.defineProperty(video, 'readyState', { get: () => 4 });
    Object.defineProperty(video, 'paused', { get: () => true });
    let plays = 0;
    let pauses = 0;
    video.play = () => { plays += 1; };
    video.pause = () => { pauses += 1; };
    block.querySelector('#story-1').append(video);
    applyAccessibilityEvents(video);
    carousel.next();
    carousel.next();
    await at(block, 2);
    await until(() => video.hasAttribute('data-user-paused'));
    video.dispatchEvent(new Event('canplay'));
    expect(plays).to.equal(0);
    expect(pauses).to.equal(0);
  });

  [1, 2, 3].forEach((total) => {
    it(`renders ${total} slide(s) without navigation when all fit`, () => {
      [...document.querySelectorAll('main > .section')].slice(total + 1).forEach((section) => section.remove());
      const block = build('show-3');
      expect(slots(block)).to.have.length(total);
      expect(block.querySelector('.content-carousel-controls').hidden).to.be.true;
      expect(slots(block).some((slide) => slide.inert)).to.be.false;
    });
  });

  it('reports invalid authoring rather than silently displaying broken configuration', () => {
    document.querySelector('.content-carousel').firstElementChild.children[1].textContent = '';
    expect(() => init(document.querySelector('.content-carousel'))).to.throw('accessible label');
  });

  it('rejects unsupported counts before moving any authored slide', () => {
    const block = document.querySelector('.content-carousel');
    block.classList.add('show-7');
    expect(() => init(block)).to.throw('show-1 through show-6');
    expect(document.querySelectorAll('main > .section')).to.have.length(9);
  });

  it('reports missing matching slides and leaves unrelated sections untouched', () => {
    const block = document.querySelector('.content-carousel');
    block.firstElementChild.firstElementChild.textContent = 'missing-key';
    expect(() => init(block)).to.throw('separate matching slide sections');
    expect(document.querySelectorAll('main > .section')).to.have.length(9);
  });
});
