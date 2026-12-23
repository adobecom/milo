import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { readFile, setViewport } from '@web/test-runner-commands';
import { delay } from '../../../helpers/waitfor.js';
import init from '../../../../libs/c2/blocks/section-metadata/section-metadata.js';

describe('C2 section metadata sticky focus', () => {
  it('resets to the page top unless focus is in a block that keeps it in view', async () => {
    const section = document.createElement('div');
    section.className = 'section';
    section.innerHTML = `<div data-no-focus-scroll><button>Card</button></div><button>Other</button>
      <div class="section-metadata"><div><div>style</div><div>parallax-move-up-fast</div></div></div>`;
    document.body.append(section);
    const scrollTo = sinon.stub(window, 'scrollTo');
    const focus = async (element) => {
      element.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      await delay(5);
    };
    try {
      await init(section.querySelector('.section-metadata'));
      const [card, other] = section.querySelectorAll('button');
      await focus(card);
      expect(scrollTo.called).to.be.false;
      await focus(other);
      expect(scrollTo.calledOnceWith({ top: 0, behavior: 'smooth' })).to.be.true;
    } finally {
      scrollTo.restore();
      section.remove();
    }
  });
});

describe('C2 section metadata bento styles', () => {
  let stylesheet;
  let section;
  let viewport;

  before(async () => {
    viewport = { width: window.innerWidth, height: window.innerHeight };
    stylesheet = document.createElement('style');
    stylesheet.textContent = await readFile({ path: '../../../../libs/c2/blocks/section-metadata/section-metadata.css' });
    document.head.append(stylesheet);
  });

  after(async () => {
    stylesheet.remove();
    await setViewport(viewport);
  });

  beforeEach(() => {
    section = document.createElement('div');
    section.className = 'section bento masonry-layout';
    section.innerHTML = `
      <div class="explore-card grid-span-4">
        <div class="explore-card-content">
          <h2 class="heading-m">Heading</h2>
          <div class="content-aux"></div>
        </div>
      </div>
      <div class="explore-card grid-span-6">
        <div class="explore-card-content"><div class="content-aux"></div></div>
      </div>
      <div class="explore-card grid-full-width">
        <div class="explore-card-content"><div class="content-aux"></div></div>
      </div>`;
    document.body.append(section);
  });

  afterEach(() => {
    section.remove();
  });

  [768, 1280].forEach((width) => {
    it(`excludes only grid-span-4 cards from the selected ratio at ${width}px`, async () => {
      await setViewport({ width, height: 768 });
      const card = section.querySelector('.grid-span-4');
      const cardAux = card.querySelector('.content-aux');
      const siblingAux = section.querySelector('.grid-span-6 .content-aux');
      const fullWidthAux = section.querySelector('.grid-full-width .content-aux');

      expect(getComputedStyle(cardAux).aspectRatio).to.equal('1 / 1.1');
      expect(getComputedStyle(siblingAux).aspectRatio).to.equal('1 / 0.88');
      expect(getComputedStyle(fullWidthAux).aspectRatio).to.equal('4 / 1.65');
      expect(getComputedStyle(section.querySelector('.heading-m')).marginTop).to.equal('0px');

      card.classList.replace('grid-span-4', 'grid-span-6');
      expect(getComputedStyle(cardAux).aspectRatio).to.equal('1 / 0.88');
      expect(getComputedStyle(siblingAux).aspectRatio).to.equal('1 / 0.88');
      expect(getComputedStyle(fullWidthAux).aspectRatio).to.equal('4 / 1.65');

      card.classList.replace('grid-span-6', 'grid-span-4');
      expect(getComputedStyle(cardAux).aspectRatio).to.equal('1 / 1.1');
      expect(getComputedStyle(siblingAux).aspectRatio).to.equal('1 / 0.88');
    });
  });

  it('keeps the existing mobile ratio', async () => {
    await setViewport({ width: 767, height: 768 });
    expect(getComputedStyle(section.querySelector('.grid-span-4 .content-aux')).aspectRatio)
      .to.equal('1 / 1.1');
    expect(getComputedStyle(section.querySelector('.grid-span-6 .content-aux')).aspectRatio)
      .to.equal('1 / 1.1');
    expect(getComputedStyle(section.querySelector('.grid-full-width .content-aux')).aspectRatio)
      .to.equal('1 / 1.1');
  });
});

describe('C2 section metadata tablet-split', () => {
  let stylesheet;
  let viewport;
  let section;

  before(async () => {
    viewport = { width: window.innerWidth, height: window.innerHeight };
    stylesheet = document.createElement('style');
    stylesheet.textContent = await readFile({ path: '../../../../libs/c2/blocks/section-metadata/section-metadata.css' });
    document.head.append(stylesheet);
  });

  after(async () => {
    stylesheet.remove();
    await setViewport(viewport);
  });

  afterEach(() => section.remove());

  const setup = async (variant, count = 4) => {
    await setViewport({ width: 1400, height: 800 });
    const cells = (values) => values.slice(0, count).map((v) => `<div>${v}</div>`).join('');
    section = document.createElement('div');
    section.className = 'section';
    section.innerHTML = `<div class="card"></div>
      <div class="section-metadata ${variant}">
        <div><div>style</div>${cells(['vp-0', 'vp-1', 'vp-2', 'vp-3'])}</div>
        <div><div>masonry</div>${cells(['span 12', 'span 8', 'span 6', 'span 4'])}</div>
        <div><div>background</div>${cells(['#000', '#111', '#222', '#333'])}</div>
      </div>`;
    document.body.append(section);
    await init(section.querySelector('.section-metadata'));
  };

  const state = () => ({
    style: [...section.classList].find((cls) => cls.startsWith('vp-')),
    span: [...section.querySelector('.card').classList].find((cls) => cls.startsWith('grid-')),
    backgrounds: [...section.querySelectorAll('.section-background > div')]
      .map((div, i) => (getComputedStyle(div).display === 'none' ? null : i))
      .filter((i) => i !== null),
  });

  const SPANS = ['grid-span-12', 'grid-span-8', 'grid-span-6', 'grid-span-4'];

  it('applies a separate column for tablet portrait and tablet landscape', async () => {
    await setup('tablet-split');
    for (const [width, index] of [[600, 0], [900, 1], [1100, 2], [1400, 3]]) {
      await setViewport({ width, height: 800 });
      await delay(50);
      expect(state(), `${width}px`).to.deep.equal({ style: `vp-${index}`, span: SPANS[index], backgrounds: [index] });
    }
  });

  [
    // [columns, width, active column, visible backgrounds]
    [4, [[600, 0, [0]], [900, 1, [1]], [1100, 1, [1]], [1400, 2, [2]]]],
    [2, [[600, 0, [0]], [900, 1, [1]], [1400, 1, [1]]]],
    [1, [[600, 0, [0]], [1400, 0, [0]]]],
  ].forEach(([count, cases]) => {
    it(`keeps the existing ${count}-column mapping without the variant`, async () => {
      await setup('', count);
      expect(section.querySelector('[class*="tablet-portrait"], [class*="tablet-landscape"]')).to.be.null;
      for (const [width, index, backgrounds] of cases) {
        await setViewport({ width, height: 800 });
        await delay(50);
        expect(state(), `${width}px`).to.deep.equal({ style: `vp-${index}`, span: SPANS[index], backgrounds });
      }
    });
  });

  [
    ['', 'x-a | container | x-a', 'container | container', 900, 1400],
    ['tablet-split', 'x-a | container | x-a | x-a', 'x-b | container', 900, 1100],
    ['', 'dark | container | dark', 'container', 900, 1400],
    ['tablet-split', 'dark | container | light | dark', 'container', 900, 1100],
  ].forEach(([variant, style, layout, from, to]) => {
    it(`keeps a class shared by style and layout when resizing (${variant || 'no variant'}, layout: ${layout})`, async () => {
      await setViewport({ width: from, height: 800 });
      const cells = (values) => values.split(' | ').map((v) => `<div>${v}</div>`).join('');
      section = document.createElement('div');
      section.className = 'section';
      section.innerHTML = `<div class="section-metadata ${variant}">
        <div><div>style</div>${cells(style)}</div><div><div>layout</div>${cells(layout)}</div></div>`;
      document.body.append(section);
      await init(section.querySelector('.section-metadata'));
      expect(section.classList.contains('container'), `${from}px`).to.be.true;
      await setViewport({ width: to, height: 800 });
      await delay(50);
      expect(section.classList.contains('container'), `${to}px`).to.be.true;
    });
  });
});
