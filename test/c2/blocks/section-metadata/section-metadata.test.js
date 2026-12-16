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

describe('C2 section option row-gap-xl (cards)', () => {
  let stylesheet;
  let section;

  before(async () => {
    stylesheet = document.createElement('style');
    stylesheet.textContent = `${await readFile({ path: '../../../../libs/c2/styles/styles.css' })}
      ${await readFile({ path: '../../../../libs/c2/blocks/section-metadata/section-metadata.css' })}
      ${await readFile({ path: '../../../../libs/c2/blocks/base-card/base-card.css' })}`;
    document.head.append(stylesheet);
  });

  after(async () => {
    stylesheet.remove();
    await setViewport({ width: 800, height: 600 });
  });

  beforeEach(() => {
    section = document.createElement('div');
    section.className = 'section container two-up grid-width-6 base-card-section';
    section.innerHTML = '<div class="base-card">A</div><div class="base-card">B</div><div class="base-card">C</div>';
    document.body.append(section);
  });

  afterEach(() => section.remove());

  it('without the option nothing changes: block below 768px, the 8px gutter from 1280px', async () => {
    await setViewport({ width: 375, height: 800 });
    expect(getComputedStyle(section).display).to.equal('block');
    await setViewport({ width: 1440, height: 800 });
    expect(getComputedStyle(section).rowGap).to.equal('8px');
  });

  it('with row-gap-xl: stacked cards stay a grid below 768px and rows are 40px apart from 1280px', async () => {
    section.classList.add('row-gap-xl');
    await setViewport({ width: 375, height: 800 });
    expect(getComputedStyle(section).display).to.equal('grid');
    await setViewport({ width: 1440, height: 800 });
    expect(getComputedStyle(section).rowGap).to.equal('40px');
  });
});

describe('C2 section option nav-offset', () => {
  let stylesheet;
  before(async () => {
    stylesheet = document.createElement('style');
    stylesheet.textContent = `:root { --global-height-nav: 80px; }
      ${await readFile({ path: '../../../../libs/c2/blocks/section-metadata/section-metadata.css' })}`;
    document.head.append(stylesheet);
  });
  after(() => stylesheet.remove());

  it('puts the nav height above the section content; other sections are unchanged', () => {
    const plain = Object.assign(document.createElement('div'), { className: 'section', innerHTML: '<p>Text</p>' });
    const offset = Object.assign(document.createElement('div'), { className: 'section nav-offset', innerHTML: '<p>Text</p>' });
    document.body.append(plain, offset);
    expect(getComputedStyle(offset, '::before').height).to.equal('80px');
    expect(getComputedStyle(plain, '::before').content).to.equal('none');
    plain.remove();
    offset.remove();
  });
});
