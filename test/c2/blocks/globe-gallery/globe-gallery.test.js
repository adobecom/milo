import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { readFile, sendKeys, setViewport } from '@web/test-runner-commands';
import * as THREE from '../../../../libs/deps/three.js';
import { setConfig } from '../../../../libs/utils/utils.js';
import init, {
  fetchFragmentCards,
  optimizeImgUrl,
  parseAuthoredContent,
  buildGlobeDom,
  renderModalContent,
  arcCamZ,
  arcRotationEase,
  buildArcCtx,
  cssToWorld,
  easeInOutQuint,
  getFanData,
  rotateArcPoint,
} from '../../../../libs/c2/blocks/globe-gallery/globe-gallery.js';
import * as TL from '../../../../libs/c2/blocks/globe-gallery/globe-gallery.js';
import { createGalleryA11y, createGlobeControls } from '../../../../libs/utils/globe/interaction.js';
import {
  createDisposer, camZAtT, tAtCamZ,
  capDpr, clamp01, coverFit, easeInOutCubic, easeOutCubic, pxPerWorldAt, FRAME_MS, DT_SCALE_MAX,
  scrollYAtTravelT,
} from '../../../../libs/utils/globe/core.js';

setConfig({ codeRoot: '/libs' });

function makeEl(innerHTML) {
  const el = document.createElement('div');
  el.innerHTML = innerHTML;
  return el;
}

function makeRow(content = '') {
  return `<div>${content}</div>`;
}

const LABELS = {
  pauseSpin: 'Pause',
  resumeSpin: 'Resume',
  rotateLeft: 'Left',
  rotateRight: 'Right',
  prevCard: 'Previous',
  nextCard: 'Next',
  closeBtn: 'Close',
  cardLabel: (i, n) => `${i} of ${n}`,
};

let disposer;

describe('globe-gallery: static-mode arc copy', () => {
  let stylesheet;
  let viewport;
  let block;

  beforeEach(async () => {
    viewport = { width: window.innerWidth, height: window.innerHeight };
    stylesheet = document.createElement('style');
    stylesheet.textContent = await readFile({ path: '../../../../libs/c2/blocks/globe-gallery/globe-gallery.css' });
    document.head.append(stylesheet);
  });

  afterEach(async () => {
    block?.globeRuntime?.destroy();
    block = null;
    document.body.innerHTML = '';
    sinon.restore();
    stylesheet.remove();
    document.documentElement.removeAttribute('dir');
    await setViewport(viewport);
  });

  [
    { label: 'reduced motion on mobile', width: 320, height: 640, reduced: true },
    { label: 'reduced motion on desktop', width: 1024, height: 768, reduced: true },
    { label: 'a small zoomed viewport', width: 320, height: 230, reduced: false },
  ].forEach(({ label, width, height, reduced }) => {
    it(`keeps authored copy visible and in flow for ${label}`, async () => {
      await setViewport({ width, height });
      const matchMedia = window.matchMedia.bind(window);
      sinon.stub(window, 'matchMedia').callsFake((query) => {
        const result = matchMedia(query);
        if (query === '(prefers-reduced-motion: reduce)') {
          return { ...result, matches: reduced, addEventListener() {}, removeEventListener() {} };
        }
        if (query === '(height <= 460px) and (resolution >= 1.5dppx)') {
          return { ...result, matches: !reduced };
        }
        return result;
      });
      const fetch = window.fetch.bind(window);
      sinon.stub(window, 'fetch').callsFake((url, options) => (
        url.endsWith('/arc-copy-test.plain.html')
          ? Promise.resolve(new Response(
            '<div><img src="/libs/img/favicons/favicon.ico"><h2>Test artist</h2></div>',
          ))
          : fetch(url, options)
      ));
      document.body.innerHTML = `
        <div class="globe-gallery" style="--s2a-spacing-md:16px;--s2a-spacing-lg:24px">
          <div><h2>Meet our creative community</h2>
            <p>Every image tells a story. <a href="#details">Explore the artwork</a>.</p>
          </div>
          <div><a href="/arc-copy-test">Cards</a></div>
          <div></div><div></div>
          <div><h2>Creativity connects us.</h2><p>Alex Rivera</p><p>Designer</p></div>
        </div>`;
      block = document.querySelector('.globe-gallery');
      await init(block);
      expect(block.globeRuntime).to.exist;
      expect(block.classList.contains('globe-reduced')).to.be.true;
      await new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });
      const copy = block.querySelector('.globe-arc-copy');
      ['ltr', 'rtl'].forEach((dir) => {
        document.documentElement.dir = dir;
        const style = getComputedStyle(copy);
        const rect = copy.getBoundingClientRect();
        expect(style.display).not.to.equal('none');
        expect(style.position).to.equal('static');
        expect(style.opacity).to.equal('1');
        expect(style.transform).to.equal('none');
        expect(style.pointerEvents).to.equal('auto');
        expect(copy.style.opacity).to.equal('');
        expect(copy.style.transform).to.equal('');
        expect(rect.height).to.be.greaterThan(0);
        expect(rect.width).to.be.at.most(block.clientWidth);
        const world = block.querySelector('.globe-world');
        expect(copy.nextElementSibling).to.equal(world);
        expect(world.getBoundingClientRect().top).to.be.at.least(rect.bottom);
        expect(block.querySelector('.globe-pullquote').getBoundingClientRect().top)
          .to.be.at.least(world.getBoundingClientRect().bottom);
        expect(copy.querySelector('h2').textContent).to.equal('Meet our creative community');
        expect(copy.querySelector('a').getClientRects()).to.have.length.greaterThan(0);
      });
    });
  });

  [false, true].forEach((modalOpen) => it(`frees each GPU object once on a rebuild with the modal ${modalOpen ? 'open' : 'closed'}`, async () => {
    const fetch = window.fetch.bind(window);
    sinon.stub(window, 'fetch').callsFake((url, options) => (
      url.endsWith('/rebuild-test.plain.html')
        ? Promise.resolve(new Response(
          '<div><img src="/libs/img/favicons/favicon.ico"><h2>Test artist</h2></div>',
        ))
        : fetch(url, options)
    ));
    document.body.innerHTML = `
      <div class="globe-gallery">
        <div><h2>Heading</h2></div>
        <div><a href="/rebuild-test">Cards</a></div>
        <div></div><div></div>
      </div>`;
    block = document.querySelector('.globe-gallery');
    await init(block);
    if (modalOpen) {
      const widget = block.querySelector('.globe-a11y');
      widget.focus();
      await new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });
      widget.click();
      await sendKeys({ press: 'Enter' });
      expect(block.querySelector('.globe-modal-chrome').open).to.be.true;
    }
    const gl = WebGL2RenderingContext.prototype;
    const deleteProgram = sinon.spy(gl, 'deleteProgram');
    const disposeMaterial = sinon.spy(THREE.ShaderMaterial.prototype, 'dispose');
    block.globeRuntime.destroy(false);
    expect(deleteProgram.callCount).to.be.greaterThan(0);
    const materials = disposeMaterial.getCalls().map((call) => call.thisValue);
    expect(new Set(materials).size).to.equal(materials.length);
    expect(block.globeRuntime.init()).to.be.true;
  }));
});

describe('globe-gallery: WebGL context loss', () => {
  let stylesheet;
  let viewport;
  let block;

  const frames = () => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
  const nextEvent = (target, type) => new Promise((resolve) => {
    target.addEventListener(type, resolve, { once: true });
  });
  const loseContext = (canvas) => canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
  // Chrome only allows a restore once the lost event's dispatch has finished.
  const afterTask = () => new Promise((resolve) => { setTimeout(resolve); });
  const isBarrel = () => block.classList.contains('globe-barrel');
  const webglRequests = (spy) => spy.getCalls().filter((c) => /webgl/.test(c.args[0]));

  async function mount(width) {
    await setViewport({ width, height: 800 });
    const fetch = window.fetch.bind(window);
    sinon.stub(window, 'fetch').callsFake((url, options) => (
      url.endsWith('/ctx-loss-test.plain.html')
        ? Promise.resolve(new Response(
          '<div><img src="/libs/img/favicons/favicon.ico"><h2>Test artist</h2></div>',
        ))
        : fetch(url, options)
    ));
    document.body.innerHTML = `
      <div class="globe-gallery">
        <div><h2>Heading</h2></div>
        <div><a href="/ctx-loss-test">Cards</a></div>
        <div></div><div></div>
      </div>`;
    block = document.querySelector('.globe-gallery');
    await init(block);
    expect(block.globeRuntime).to.exist;
  }

  beforeEach(async () => {
    viewport = { width: window.innerWidth, height: window.innerHeight };
    stylesheet = document.createElement('style');
    stylesheet.textContent = await readFile({ path: '../../../../libs/c2/blocks/globe-gallery/globe-gallery.css' });
    document.head.append(stylesheet);
  });

  afterEach(async () => {
    block?.globeRuntime?.destroy();
    block = null;
    document.body.innerHTML = '';
    sinon.restore();
    stylesheet.remove();
    await setViewport(viewport);
  });

  it('pauses on loss and resumes on restore with the same renderer and build', async () => {
    await mount(1024);
    const canvas = block.querySelector('.globe-canvas');
    const ext = loseContext(canvas);
    const getContext = sinon.spy(HTMLCanvasElement.prototype, 'getContext');
    const disposeMaterial = sinon.spy(THREE.ShaderMaterial.prototype, 'dispose');

    const lost = nextEvent(canvas, 'webglcontextlost');
    ext.loseContext();
    await lost;
    await afterTask();
    const restored = nextEvent(canvas, 'webglcontextrestored');
    ext.restoreContext();
    await restored;
    const renders = sinon.spy(WebGL2RenderingContext.prototype, 'clear');
    await frames();

    expect(webglRequests(getContext)).to.have.length(0);
    expect(disposeMaterial.callCount).to.equal(0);
    expect(renders.callCount).to.be.greaterThan(0);
  });

  it('defers a band-crossing rebuild until the context is restored', async () => {
    await mount(1024);
    expect(isBarrel()).to.be.false;
    const canvas = block.querySelector('.globe-canvas');
    const ext = loseContext(canvas);

    const lost = nextEvent(canvas, 'webglcontextlost');
    ext.loseContext();
    await lost;
    await setViewport({ width: 375, height: 800 });
    await frames();
    expect(isBarrel()).to.be.false;
    await afterTask();

    const restored = nextEvent(canvas, 'webglcontextrestored');
    const getContext = sinon.spy(HTMLCanvasElement.prototype, 'getContext');
    ext.restoreContext();
    await restored;
    await frames();
    expect(isBarrel()).to.be.true;
    expect(webglRequests(getContext)).to.have.length(0);
  });

  it('creates the modal renderer on restore when its context was lost before the first open', async () => {
    await mount(1024);
    const modalCanvas = document.querySelector('.globe-modal-canvas');
    const modalExt = loseContext(modalCanvas);
    const lost = nextEvent(modalCanvas, 'webglcontextlost');
    modalExt.loseContext();
    await lost;
    await afterTask();

    const widget = block.querySelector('.globe-a11y');
    widget.focus();
    await frames();
    widget.click();
    await sendKeys({ press: 'Enter' });
    expect(block.querySelector('.globe-modal-chrome').open).to.be.true;

    const restored = nextEvent(modalCanvas, 'webglcontextrestored');
    modalExt.restoreContext();
    await restored;
    const renders = sinon.spy(WebGL2RenderingContext.prototype, 'clear');
    await frames();
    expect(renders.callCount).to.be.greaterThan(0);
    expect(modalCanvas.width).to.be.greaterThan(300);
  });

  it('resumes when the modal canvas restores before the main one', async () => {
    await mount(1024);
    const widget = block.querySelector('.globe-a11y');
    widget.focus();
    await frames();
    widget.click();
    await sendKeys({ press: 'Enter' });
    expect(block.querySelector('.globe-modal-chrome').open).to.be.true;

    const main = block.querySelector('.globe-canvas');
    const modalCanvas = document.querySelector('.globe-modal-canvas');
    const [modalExt, mainExt] = [loseContext(modalCanvas), loseContext(main)];
    const lost = Promise.all([main, modalCanvas].map((c) => nextEvent(c, 'webglcontextlost')));
    modalExt.loseContext();
    mainExt.loseContext();
    await lost;
    await afterTask();

    let restored = nextEvent(modalCanvas, 'webglcontextrestored');
    modalExt.restoreContext();
    await restored;
    await frames();
    restored = nextEvent(main, 'webglcontextrestored');
    mainExt.restoreContext();
    await restored;
    const renders = sinon.spy(WebGL2RenderingContext.prototype, 'clear');
    await frames();
    expect(block.classList.contains('globe-empty')).to.be.false;
    expect(renders.callCount).to.be.greaterThan(0);
  });
});

describe('globe-gallery: optimizeImgUrl', () => {
  it('optimizes Milo media URLs with a rounded dimension', () => {
    expect(optimizeImgUrl('https://example.com/media_abc123/image.png', 383.6))
      .to.equal('https://example.com/media_abc123/image.png?width=384&format=webply');
    expect(optimizeImgUrl('/media_deadbeef/photo.jpg', 512, 'height'))
      .to.equal(`${window.location.origin}/media_deadbeef/photo.jpg?height=512&format=webply`);
  });

  it('leaves non-media, empty, and malformed URLs unchanged', () => {
    expect(optimizeImgUrl('https://example.com/image.png', 300)).to.equal('https://example.com/image.png');
    expect(optimizeImgUrl('', 300)).to.equal('');
    expect(optimizeImgUrl('http://[', 300)).to.equal('http://[');
  });
});

describe('globe-gallery: parseAuthoredContent', () => {
  function makeBlock({
    arc = '<h2>Meet the artists</h2><p>Explore their work.</p>',
    cards = '<a href="/fragments/gallery#_dnb">Gallery cards</a>',
    touch = '<p>Swipe to explore.</p>',
    pointer = '<p>Drag me</p>',
    a11y = '',
    quote = '',
  } = {}) {
    return makeEl(`
      ${makeRow(arc)}
      ${makeRow(cards)}
      ${makeRow(`<div>${touch}</div><div>${pointer}</div>`)}
      ${makeRow(a11y)}
      ${quote ? makeRow(quote) : ''}
    `);
  }

  it('parses all positional rows and strips the fragment opt-out hash', () => {
    const content = parseAuthoredContent(makeBlock({ quote: '<blockquote>Make something.</blockquote><p>Ada</p><p>Designer</p>' }));

    expect(content.arcCopy.title).to.equal('Meet the artists');
    expect(content.arcCopy.body.map((p) => p.textContent)).to.deep.equal(['Explore their work.']);
    expect(content.fragmentHref).to.equal(`${window.location.origin}/fragments/gallery`);
    expect(content.touchHint.text).to.equal('Swipe to explore.');
    expect(content.touchHint.paras).to.have.length(1);
    expect(content.hintText).to.equal('Drag me');
    expect(content.pullQuote).to.deep.equal({
      quote: 'Make something.',
      name: 'Ada',
      role: 'Designer',
    });
  });

  it('falls back to the first paragraph as the arc title and excludes image paragraphs', () => {
    const content = parseAuthoredContent(makeBlock({ arc: '<p>Fallback title</p><p><img alt=""></p><p>Body copy</p>' }));

    expect(content.arcCopy.title).to.equal('Fallback title');
    expect(content.arcCopy.body.map((p) => p.textContent)).to.deep.equal(['Body copy']);
  });

  it('uses localized defaults when optional authoring is empty', () => {
    const content = parseAuthoredContent(makeBlock({
      cards: '',
      touch: '',
      pointer: '',
    }));

    expect(content.fragmentHref).to.be.null;
    expect(content.pullQuote).to.be.null;
    expect(content.touchHint.text)
      .to.equal('Click and drag to rotate. Tap to dive deep into the artwork.');
    expect(content.hintText).to.equal('Click & Drag');
    expect(content.instructions)
      .to.equal('Press Enter to enter the gallery, then Tab through the images.');
    expect(content.labels.cardLabel(2, 9)).to.equal('2 of 9');
  });

  it('parses custom accessibility labels and interpolates the card template', () => {
    const content = parseAuthoredContent(makeBlock({
      a11y: [
        'Enter', 'Turn left', 'Turn right', 'Stop', 'Start',
        'Back', 'Artwork {index} / {count}', 'Forward', 'Dismiss',
      ].join(' || '),
    }));

    expect(content.instructions).to.equal('Enter');
    expect(content.labels).to.include({
      rotateLeft: 'Turn left',
      rotateRight: 'Turn right',
      pauseSpin: 'Stop',
      resumeSpin: 'Start',
      prevCard: 'Back',
      nextCard: 'Forward',
      closeBtn: 'Dismiss',
    });
    expect(content.labels.cardLabel(3, 8)).to.equal('Artwork 3 / 8');
  });

  it('rejects an incomplete card label template but preserves other custom labels', () => {
    const content = parseAuthoredContent(makeBlock({ a11y: 'Enter || Left custom || || || || || Card {index}' }));

    expect(content.labels.rotateLeft).to.equal('Left custom');
    expect(content.labels.rotateRight).to.equal('Rotate right');
    expect(content.labels.cardLabel(1, 4)).to.equal('1 of 4');
  });

  it('parses a representative authored DA block fixture end to end', async () => {
    const content = parseAuthoredContent(makeEl(
      await readFile({ path: './mocks/authored.html' }),
    ));

    expect(content.arcCopy.title).to.equal('Creativity is everywhere');
    expect(content.arcCopy.body.map((p) => p.textContent)).to.deep.equal([
      'Discover how artists bring their ideas to life.',
      'Explore the tools behind their work.',
    ]);
    expect(content.fragmentHref)
      .to.equal(`${window.location.origin}/cc-shared/fragments/media/globe-cards`);
    expect(content.touchHint.paras.map((p) => p.textContent)).to.deep.equal([
      'Drag to explore the artwork.',
      'Tap an image to learn about its creator.',
    ]);
    expect(content.hintText).to.equal('Explore');
    expect(content.instructions).to.equal('Enter the gallery');
    expect(content.labels.cardLabel(2, 8)).to.equal('Artwork 2 of 8');
    expect(content.pullQuote).to.deep.equal({
      quote: 'Creativity takes courage.',
      name: 'Sample Artist',
      role: 'Designer and Illustrator',
    });
  });
});

describe('globe-gallery: fetchFragmentCards', () => {
  let fetchStub;
  let originalLana;

  beforeEach(() => {
    originalLana = window.lana;
  });

  afterEach(() => {
    fetchStub?.restore();
    window.lana = originalLana;
  });

  it('fetches plain HTML and maps segmented card content', async () => {
    fetchStub = sinon.stub(window, 'fetch').resolves({
      ok: true,
      text: async () => `
        <div>
          <div>
            <picture><img src="/media_abc/photo.jpg" alt="Portrait"></picture>
            <h3>Ada Lovelace</h3>
            <p><em>Mathematician</em></p>
            <p>First description.</p>
            <p>Second description.</p>
            <ul>
              <li>
                <a href="/icons/star.svg">/icons/star.svg</a>
                <a href="/features/engine">Engine</a>
                <ul><li>Featured</li></ul>
              </li>
            </ul>
            <hr>
            <p><img src="/media_def/work.jpg" alt=""></p>
            <p><strong>Grace Hopper</strong></p>
            <p><em>Computer scientist</em></p>
          </div>
        </div>`,
    });

    const cards = await fetchFragmentCards('/fragments/gallery');

    expect(fetchStub.calledOnceWith('/fragments/gallery.plain.html')).to.be.true;
    expect(cards).to.have.length(2);
    expect(cards[0]).to.include({
      img: '/media_abc/photo.jpg',
      alt: 'Portrait',
      name: 'Ada Lovelace',
      role: 'Mathematician',
    });
    expect(cards[0].description.map((p) => p.textContent))
      .to.deep.equal(['First description.', 'Second description.']);
    expect(cards[0].badges).to.have.length(1);
    expect(cards[0].badges[0]).to.include({
      name: 'Engine',
      role: 'Featured',
      href: '/features/engine',
    });
    expect(cards[0].badges[0].icon).to.include('/icons/star.svg');
    expect(cards[1]).to.include({
      img: '/media_def/work.jpg',
      alt: '',
      name: 'Grace Hopper',
      role: 'Computer scientist',
    });
  });

  it('parses a compact fixture modeled on the published DA fragment', async () => {
    const html = await readFile({ path: './mocks/fragment.html' });
    fetchStub = sinon.stub(window, 'fetch').resolves({
      ok: true,
      text: async () => html,
    });

    const cards = await fetchFragmentCards('/cc-shared/fragments/media/globe-cards');

    expect(cards).to.have.length(2);
    expect(cards.map(({ name }) => name)).to.deep.equal([
      'Forrest Mankins',
      'Max Drekker',
    ]);
    expect(cards.map(({ role }) => role)).to.deep.equal([
      'Photographer, Director',
      'Illustrator and Motion Designer',
    ]);
    expect(cards[0].img).to.include('media_1680f0997c3e6d06799cc1379d0ade4eb0d787b9e.png');
    expect(cards[0].alt)
      .to.equal('A silhouetted figure standing atop a desert dune at dusk.');
    expect(cards[0].description.map((p) => p.textContent)).to.deep.equal([
      'A five-day road trip through the desert Southwest captured remnants of Route 66.',
    ]);
    expect(cards[0].badges.map(({ name }) => name)).to.deep.equal(['Lightroom Classic']);
    expect(cards[1].badges.map(({ name }) => name))
      .to.deep.equal(['Illustrator', 'Photoshop']);
    expect(cards[1].badges.map(({ href }) => href)).to.deep.equal([
      'https://www.adobe.com/products/illustrator.html',
      'https://www.adobe.com/products/photoshop.html',
    ]);
    cards.flatMap(({ badges }) => badges).forEach(({ icon }) => {
      expect(icon).to.be.a('string').that.includes('.svg');
    });
  });

  it('supports direct card markup without a wrapping div', async () => {
    fetchStub = sinon.stub(window, 'fetch').resolves({
      ok: true,
      text: async () => '<div><img src="/media_abc/card.jpg"><h2>Direct card</h2></div>',
    });

    expect((await fetchFragmentCards('/fragment'))[0]).to.deep.include({
      img: '/media_abc/card.jpg',
      name: 'Direct card',
    });
  });

  it('skips image-less segments and reports them through lana', async () => {
    const log = sinon.spy();
    window.lana = { log };
    fetchStub = sinon.stub(window, 'fetch').resolves({
      ok: true,
      text: async () => '<div><div><h2>Missing artwork</h2><p>Description</p></div></div>',
    });

    expect(await fetchFragmentCards('/fragment')).to.be.null;
    expect(log.calledTwice).to.be.true;
    expect(log.firstCall.args[0]).to.include('Missing artwork');
    expect(log.firstCall.args[1]).to.deep.equal({
      tags: 'globe-gallery',
      severity: 'info',
    });
  });

  it('logs and returns null for HTTP errors, empty fragments, and network errors', async () => {
    const log = sinon.spy();
    window.lana = { log };
    fetchStub = sinon.stub(window, 'fetch');
    fetchStub.onFirstCall().resolves({ ok: false, status: 404 });
    fetchStub.onSecondCall().resolves({ ok: true, text: async () => '<div></div>' });
    fetchStub.onThirdCall().rejects(new Error('offline'));

    expect(await fetchFragmentCards('/missing')).to.be.null;
    expect(log.lastCall.args[0]).to.include('404').and.include('/missing.plain.html');
    expect(log.lastCall.args[1]).to.deep.equal({ tags: 'globe-gallery', severity: 'error' });

    expect(await fetchFragmentCards('/empty')).to.be.null;
    expect(log.lastCall.args[0]).to.include('no usable cards').and.include('/empty.plain.html');
    expect(log.lastCall.args[1]).to.deep.equal({ tags: 'globe-gallery', severity: 'warning' });

    expect(await fetchFragmentCards('/offline')).to.be.null;
    expect(log.lastCall.args[0]).to.include('offline').and.include('/offline.plain.html');
    expect(log.lastCall.args[1]).to.deep.equal({ tags: 'globe-gallery', severity: 'error' });
    expect(log.callCount).to.equal(3);
  });
});

describe('globe-gallery: buildGlobeDom', () => {
  let el;

  beforeEach(() => {
    el = document.createElement('div');
  });

  function build(options = {}) {
    const arcBody = makeEl('<p>Body one</p><p>Body two</p>');
    const touchHint = makeEl('<p>Swipe</p>');
    return buildGlobeDom(el, {
      labels: LABELS,
      arcCopy: { title: 'Arc title', body: [...arcBody.children] },
      pullQuote: { quote: 'Quote', name: 'Name', role: 'Role' },
      touchHint: { paras: [...touchHint.children], text: 'Fallback' },
      ...options,
    });
  }

  it('builds the canvas, controls, modal, and unique labelled dialog', () => {
    const firstId = build();
    const heading = el.querySelector('.globe-modal-name');
    const second = document.createElement('div');
    const secondId = buildGlobeDom(second, {
      labels: LABELS,
      arcCopy: { title: '', body: [] },
      pullQuote: null,
      touchHint: { paras: [], text: '' },
    });

    expect(el.querySelector('.globe-canvas')).to.exist;
    expect(el.querySelector('.globe-controls')).to.exist;
    expect(el.querySelector('.globe-modal')).to.exist;
    expect(el.querySelector('.globe-modal-chrome')).to.exist;
    expect(heading.id).to.equal(`globe-modal-name-${firstId}`);
    expect(heading.getAttribute('aria-describedby'))
      .to.include(`globe-modal-role-${firstId}`);
    expect(secondId).to.be.greaterThan(firstId);
  });

  it('renders authored copy, pull quote, touch hint, and localized labels as text', () => {
    build();

    expect(el.querySelector('.globe-arc-copy-title').textContent).to.equal('Arc title');
    expect([...el.querySelectorAll('.globe-arc-copy-body p')]
      .map((p) => p.textContent)).to.deep.equal(['Body one', 'Body two']);
    expect(el.querySelector('.globe-hint-text').textContent).to.equal('Swipe');
    expect(el.querySelector('.globe-pullquote-quote').textContent).to.equal('Quote');
    expect(el.querySelector('.globe-pullquote-name').textContent).to.equal('Name');
    expect(el.querySelector('.globe-pullquote-role').textContent).to.equal('Role');
    expect(el.querySelector('.globe-spin-toggle').getAttribute('aria-label')).to.equal('Pause');
    expect(el.querySelector('.globe-modal-close').getAttribute('aria-label')).to.equal('Close');
  });

  it('removes the pull-quote section when one is not authored', () => {
    build({ pullQuote: null });
    expect(el.querySelector('.globe-pullquote-pin')).to.be.null;
  });

  it('uses plain hint text when no authored paragraphs exist', () => {
    build({ touchHint: { paras: [], text: '<Swipe safely>' } });
    const hint = el.querySelector('.globe-hint-text');
    expect(hint.textContent).to.equal('<Swipe safely>');
    expect(hint.querySelector('*')).to.be.null;
  });
});

describe('globe-gallery: renderModalContent', () => {
  it('renders badge icons as decorative images hidden from assistive technology', () => {
    const el = document.createElement('div');
    buildGlobeDom(el, {
      labels: LABELS,
      arcCopy: { title: '', body: [] },
      pullQuote: null,
      touchHint: { paras: [], text: '' },
    });

    renderModalContent(el, {
      name: 'Ada Lovelace',
      role: 'Mathematician',
      description: [],
      badges: [{
        name: 'Engine',
        role: 'Featured',
        href: '/features/engine',
        icon: '/icons/star.svg',
      }],
    });

    const picture = el.querySelector('.globe-modal-badges picture');
    expect(picture.classList.contains('globe-modal-badge-icon')).to.be.true;
    expect(picture.getAttribute('aria-hidden')).to.equal('true');
    expect(picture.querySelector('img').getAttribute('src')).to.equal('/icons/star.svg');
    expect(picture.querySelector('img').getAttribute('alt')).to.equal('');
  });
});

describe('globe-gallery: math', () => {
  it('keeps easing endpoints and midpoint symmetry stable', () => {
    expect(easeOutCubic(0)).to.equal(0);
    expect(easeOutCubic(1)).to.equal(1);
    expect(easeInOutCubic(0.5)).to.equal(0.5);
    expect(easeInOutQuint(0.5)).to.equal(0.5);
  });

  it('clamps values to the unit interval', () => {
    expect(clamp01(-2)).to.equal(0);
    expect(clamp01(0.25)).to.equal(0.25);
    expect(clamp01(3)).to.equal(1);
  });

  it('computes centered cover crops in both orientations and reuses the output object', () => {
    expect(coverFit(2, 1)).to.deep.equal({ rx: 0.5, ry: 1, ox: 0.25, oy: 0 });
    expect(coverFit(1, 2)).to.deep.equal({ rx: 1, ry: 0.5, ox: 0, oy: 0.25 });
    expect(coverFit(1, 1)).to.deep.equal({ rx: 1, ry: 1, ox: 0, oy: 0 });
    expect(coverFit(0, 1)).to.deep.equal({ rx: 1, ry: 1, ox: 0, oy: 0 });
    const out = {};
    expect(coverFit(2, 1, out)).to.equal(out);
  });

  it('keeps the arc rotation ramp continuous at its seam', () => {
    const k = 0.2;
    expect(arcRotationEase(k - 1e-7, k))
      .to.be.closeTo(arcRotationEase(k + 1e-7, k), 1e-6);
    expect(arcRotationEase(0, k)).to.equal(0);
    expect(arcRotationEase(1, k)).to.be.closeTo(1, 1e-12);
  });

  it('maps CSS coordinates to centered world coordinates', () => {
    expect(cssToWorld(0, 0, 800, 600)).to.deep.equal({ x: -400, y: 300 });
    const center = cssToWorld(400, 300, 800, 600);
    expect(center.x).to.equal(0);
    expect(center.y).to.equal(0);
  });

  it('returns fan points on the configured circle with a matching tangent rotation', () => {
    const ctx = buildArcCtx(0.4, 800, 600, 4.5, 0.1);
    const point = getFanData(0.3, ctx);
    const distance = Math.hypot(point.px - ctx.fanCX, point.py - ctx.fanCY);

    expect(distance).to.be.closeTo(ctx.R, 1e-9);
    expect(Math.hypot(point.rx, point.ry)).to.be.closeTo(1, 1e-12);
    expect(point.cssRot).to.be.a('number');
  });

  it('rotates arc points around the fan center before converting to world coordinates', () => {
    const ctx = {
      fanCX: 100,
      fanCY: 100,
    };
    expect(rotateArcPoint(110, 100, Math.PI / 2, ctx, 200, 200))
      .to.deep.include({ x: 0, y: -10 });
  });

  it('caps DPR and keeps camera projection helpers inverse-compatible', () => {
    const original = window.devicePixelRatio;
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 3 });
    expect(capDpr()).to.equal(2);
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: original });

    const height = 900;
    const cameraZ = arcCamZ(height);
    expect(pxPerWorldAt(cameraZ, height)).to.be.closeTo(1, 1e-12);
  });
});

describe('globe-gallery: timeline', () => {
  function derive(scrollY, overrides = {}) {
    const frame = TL.createFrame();
    const input = {
      ...TL.createFrameInput(),
      scrollY,
      prevScrollY: 0,
      now: FRAME_MS,
      blockDocTop: 1000,
      blockHeight: 3000,
      formPx: 1000,
      viewportH: 800,
      entryLeadVh: 0.5,
      ...overrides,
    };
    return TL.deriveFrame(frame, input);
  }

  it('initializes frame and input with complete stable defaults', () => {
    expect(TL.createFrame()).to.deep.equal({
      scrollY: 0,
      scrollVel: 0,
      dtScale: 1,
      progress: 0,
      arcCopyEntryT: 0,
      arcPanT: 0,
      gridFormT: 0,
      sphereFormT: 0,
      scrollT: 0,
      interactive: false,
      orientReset: true,
      hintEntryT: 0,
      hintRetirable: true,
      beforeEntry: false,
      activeCamera: null,
      sphereRotActive: false,
      sphGroupZ: 0,
      foldSphDist: 0,
    });
    expect(TL.createFrameInput()).to.have.keys(
      'scrollY',
      'prevScrollY',
      'now',
      'prevNow',
      'reducedMotion',
      'blockDocTop',
      'blockHeight',
      'formPx',
      'travelPx',
      'viewportH',
      'entryLeadVh',
    );
  });

  it('maps the form and tail scroll ranges onto their phase boundaries', () => {
    expect(derive(1000).progress).to.equal(0);
    expect(derive(2000).progress).to.equal(TL.SPHERE_FORMED_PROGRESS);
    expect(derive(3000).progress).to.be.closeTo(
      TL.SPHERE_FORMED_PROGRESS + (1 - TL.SPHERE_FORMED_PROGRESS) / 2,
      1e-12,
    );
    expect(derive(4000).progress).to.equal(1);
    expect(derive(2000).sphereFormT).to.equal(1);
    expect(derive(2000).scrollT).to.equal(0);
    expect(derive(3000).scrollT).to.be.closeTo(0.5, 1e-12);
    expect(derive(4000).scrollT).to.equal(1);
  });

  it('paces the zoom by its own span when given one, and inverts that mapping', () => {
    const span = { blockDocTop: 1000, blockHeight: 3000, formPx: 1000, travelPx: 1200 };
    expect(derive(2600, { travelPx: 1200 }).scrollT).to.be.closeTo(0.5, 1e-12);
    expect(derive(3200, { travelPx: 1200 }).scrollT).to.equal(1);
    expect(derive(4000, { travelPx: 1200 }).scrollT).to.equal(1);
    expect(scrollYAtTravelT(0, span)).to.equal(2000);
    expect(scrollYAtTravelT(0.5, span)).to.equal(2600);
    expect(scrollYAtTravelT(1, { ...span, travelPx: 0 })).to.equal(4000);
    expect(derive(scrollYAtTravelT(0.3, span), { travelPx: 1200 }).scrollT)
      .to.be.closeTo(0.3, 1e-12);
  });

  it('derives entry progress before the block reaches its pin', () => {
    expect(derive(600).arcCopyEntryT).to.equal(0);
    expect(derive(1020).arcCopyEntryT).to.be.closeTo(0.5, 1e-12);
    expect(derive(1440).arcCopyEntryT).to.equal(1);
  });

  it('scales scroll velocity by elapsed frames and clamps extreme frame gaps', () => {
    const normal = derive(1100, { prevScrollY: 1000, prevNow: 10, now: 10 + FRAME_MS });
    const slow = derive(1100, { prevScrollY: 1000, prevNow: 10, now: 10 + 2 * FRAME_MS });
    const stalled = derive(1100, { prevScrollY: 1000, prevNow: 10, now: 1010 });

    expect(normal.scrollVel).to.be.closeTo(100, 1e-9);
    expect(slow.scrollVel).to.be.closeTo(50, 1e-9);
    expect(stalled.dtScale).to.equal(DT_SCALE_MAX);
  });

  it('pins reduced motion to the fully formed globe and removes scroll velocity', () => {
    const frame = derive(0, { reducedMotion: true, prevScrollY: 200 });
    expect(frame.scrollY).to.equal(2000);
    expect(frame.progress).to.equal(TL.SPHERE_FORMED_PROGRESS);
    expect(frame.sphereFormT).to.equal(1);
    expect(frame.scrollT).to.equal(0);
    expect(frame.scrollVel).to.equal(0);
  });

  it('keeps camera zoom conversion functions inverse and clamped', () => {
    [0, 0.1, 0.5, 0.9, 1].forEach((t) => {
      const z = camZAtT(t, 70, -60, TL.TRAVEL_EASE_POW);
      expect(tAtCamZ(z, 70, -60, TL.TRAVEL_EASE_POW)).to.be.closeTo(t, 1e-9);
    });
    expect(tAtCamZ(100, 70, -60, TL.TRAVEL_EASE_POW)).to.equal(0);
    expect(tAtCamZ(-100, 70, -60, TL.TRAVEL_EASE_POW)).to.equal(1);
    expect(tAtCamZ(0, 10, 10, TL.TRAVEL_EASE_POW)).to.equal(0);
  });

  it('stagers card folding monotonically and within the form phase', () => {
    const starts = [0, 0.1, 0.2].map(TL.cardFoldStartProgress);
    expect(starts[1]).to.be.greaterThan(starts[0]);
    expect(starts[2]).to.be.greaterThan(starts[1]);
    starts.forEach((start) => {
      expect(start).to.be.at.least(0);
      expect(start).to.be.below(TL.SPHERE_FORMED_PROGRESS);
    });
  });
});

describe('globe-gallery: controls', () => {
  let root;
  let visible;
  let dismissed;
  let rotate;
  let controls;

  beforeEach(() => {
    root = makeEl(`
      <div class="globe-world">
        <span class="after-controls"></span>
        <div class="globe-controls">
          <button class="globe-spin-toggle" aria-label="Pause"></button>
          <div class="globe-hint">
            <button class="globe-rotate" data-dir="-1"></button>
            <button class="globe-rotate" data-dir="1"></button>
          </div>
        </div>
      </div>
    `);
    visible = false;
    dismissed = false;
    rotate = sinon.spy();
    disposer = createDisposer();
    controls = createGlobeControls({ q: (selector) => root.querySelector(selector), disposer }, {
      name: 'globe-gallery',
      labels: LABELS,
      getVisible: () => visible,
      getHintDismissed: () => dismissed,
      rotate,
    });
    controls.setup();
  });

  afterEach(() => {
    disposer.dispose();
  });

  it('moves controls to the end of the world for tab order', () => {
    expect(root.querySelector('.globe-world').lastElementChild.className)
      .to.equal('globe-controls');
  });

  it('announces the spin label after a click, but not on other state updates', async () => {
    const nextFrame = () => new Promise((resolve) => { requestAnimationFrame(resolve); });
    const button = root.querySelector('.globe-spin-toggle');
    const region = document.querySelector('[role="status"]');
    expect(region, 'status region exists before the first click').to.exist;
    visible = true;
    controls.update();
    await nextFrame();
    expect(region.textContent).to.equal('');

    button.click();
    await nextFrame();
    expect(region.textContent.trim()).to.equal('Resume');
    button.click();
    await nextFrame();
    expect(region.textContent.trim()).to.equal('Pause');
  });

  it('toggles spin state, label, class, and analytics value', () => {
    const button = root.querySelector('.globe-spin-toggle');
    expect(controls.isSpinPaused()).to.be.false;

    button.click();
    expect(controls.isSpinPaused()).to.be.true;
    expect(button.classList.contains('is-paused')).to.be.true;
    expect(button.getAttribute('aria-label')).to.equal('Resume');
    expect(button.getAttribute('daa-ll')).to.equal('resume_spin--globe_gallery');

    button.click();
    expect(controls.isSpinPaused()).to.be.false;
    expect(button.getAttribute('aria-label')).to.equal('Pause');
    expect(button.getAttribute('daa-ll')).to.equal('pause_spin--globe_gallery');
  });

  it('passes numeric directions from both rotate buttons', () => {
    root.querySelector('[data-dir="-1"]').click();
    root.querySelector('[data-dir="1"]').click();
    expect(rotate.args).to.deep.equal([[-1], [1]]);
  });

  it('updates visibility and hint dismissal from runtime state', () => {
    const layer = root.querySelector('.globe-controls');
    const hint = root.querySelector('.globe-hint');
    controls.update();
    expect(layer.classList.contains('is-visible')).to.be.false;
    expect(hint.classList.contains('is-dismissed')).to.be.false;

    visible = true;
    dismissed = true;
    controls.update();
    expect(layer.classList.contains('is-visible')).to.be.true;
    expect(hint.classList.contains('is-dismissed')).to.be.true;
  });

  it('removes listeners and state classes during teardown', () => {
    const layer = root.querySelector('.globe-controls');
    const spin = root.querySelector('.globe-spin-toggle');
    visible = true;
    dismissed = true;
    controls.update();
    disposer.dispose();
    spin.click();

    expect(controls.isSpinPaused()).to.be.false;
    expect(layer.classList.contains('is-visible')).to.be.false;
    expect(root.querySelector('.globe-hint').classList.contains('is-dismissed')).to.be.false;
  });
});

describe('globe-gallery: accessibility gallery', () => {
  let root;
  let modalIdx;
  let formed;
  let centered;
  let opened;
  let focused;
  let a11y;

  beforeEach(() => {
    root = makeEl('<div class="globe-world"><canvas class="globe-canvas"></canvas></div>');
    document.body.appendChild(root);
    modalIdx = -1;
    formed = true;
    centered = sinon.spy();
    opened = sinon.spy();
    focused = sinon.spy();
    disposer = createDisposer();
    a11y = createGalleryA11y({
      q: (selector) => root.querySelector(selector),
      disposer,
      count: 3,
      cardOrder: [2, 0, 1],
      cardMeta: (i) => ({ alt: `Card ${i + 1}` }),
      authoredNo: (i) => i + 1,
    }, {
      name: 'globe-gallery',
      getModalIdx: () => modalIdx,
      isGlobeFormed: () => formed,
      centerCard: centered,
      openCard: opened,
      onFocus: focused,
      galleryInstructions: 'Enter the gallery',
      gid: 42,
    });
    a11y.setup();
  });

  afterEach(() => {
    disposer.dispose();
    root.remove();
  });

  it('creates one entry control and ordered card controls with accessible labels', () => {
    const entry = root.querySelector('.globe-a11y');
    const buttons = [...root.querySelectorAll('.globe-a11y-card')];

    expect(entry.getAttribute('aria-labelledby')).to.equal('globe-a11y-desc-42');
    expect(entry.textContent).to.equal('Enter the gallery');
    expect(buttons.map((button) => button.dataset.idx)).to.deep.equal(['2', '0', '1']);
    expect(buttons.map((button) => button.getAttribute('aria-label')))
      .to.deep.equal(['Card 3', 'Card 1', 'Card 2']);
    expect(root.querySelector('.globe-a11y-cards').inert).to.be.true;
  });

  it('enters browse mode only after the globe is formed and focuses the first ordered card', () => {
    const entry = root.querySelector('.globe-a11y');
    formed = false;
    entry.click();
    expect(a11y.isBrowsing()).to.be.false;

    formed = true;
    entry.click();
    expect(a11y.isBrowsing()).to.be.true;
    expect(document.activeElement.dataset.idx).to.equal('2');
    expect(centered.calledWith(2)).to.be.true;
    expect(focused.called).to.be.true;
  });

  it('collapses browse mode on Escape and returns focus to the entry button', () => {
    const entry = root.querySelector('.globe-a11y');
    entry.click();
    const event = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    document.activeElement.dispatchEvent(event);

    expect(event.defaultPrevented).to.be.true;
    expect(a11y.isBrowsing()).to.be.false;
    expect(document.activeElement).to.equal(entry);
    expect(root.querySelector('.globe-a11y-cards').inert).to.be.true;
  });

  it('updates tab stops while a modal is open and restores browse state afterward', () => {
    const entry = root.querySelector('.globe-a11y');
    const cards = root.querySelector('.globe-a11y-cards');
    entry.click();

    modalIdx = 2;
    a11y.updateTabStops();
    expect(entry.tabIndex).to.equal(-1);
    expect(cards.inert).to.be.true;

    modalIdx = -1;
    a11y.updateTabStops();
    expect(entry.tabIndex).to.equal(-1);
    expect(cards.inert).to.be.false;
  });

  it('focuses requested cards and exposes the focused card index', () => {
    root.querySelector('.globe-a11y').click();
    a11y.focusCard(1);

    expect(document.activeElement.dataset.idx).to.equal('1');
    expect(a11y.getFocusedIdx()).to.equal(1);
    expect(centered.lastCall.args).to.deep.equal([1]);

    document.activeElement.blur();
    expect(a11y.getFocusedIdx()).to.equal(-1);
  });

  it('positions the focus ring over the active card', () => {
    root.querySelector('.globe-a11y').click();
    a11y.focusCard(0);
    a11y.setFocusRect(10, 20, 300, 200);
    const card = root.querySelector('[data-idx="0"]');

    expect(card.style.left).to.equal('10px');
    expect(card.style.top).to.equal('20px');
    expect(card.style.width).to.equal('300px');
    expect(card.style.height).to.equal('200px');
    expect(card.style.borderRadius).to.equal('7px');
  });

  it('does not open cards for synthetic analytics clicks', () => {
    root.querySelector('.globe-a11y').click();
    a11y.trackCardOpen(1);
    expect(opened.called).to.be.false;
  });

  it('removes generated controls during teardown', () => {
    disposer.dispose();
    expect(root.querySelector('.globe-a11y')).to.be.null;
    expect(root.querySelector('.globe-a11y-cards')).to.be.null;
    expect(a11y.isBrowsing()).to.be.false;
    expect(a11y.getFocusedIdx()).to.equal(-1);
  });
});
