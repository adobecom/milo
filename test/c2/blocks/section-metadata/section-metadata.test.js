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

describe('C2 section option show-more', () => {
  let handleShowMore;
  let stylesheet;
  let section;

  before(async () => {
    ({ handleShowMore } = await import('../../../../libs/c2/blocks/section-metadata/section-metadata.js'));
    stylesheet = document.createElement('style');
    stylesheet.textContent = await readFile({ path: '../../../../libs/c2/blocks/section-metadata/section-metadata.css' });
    document.head.append(stylesheet);
  });

  after(() => stylesheet.remove());

  const meta = (count, label) => ({
    'show-more': { text: [String(count)] },
    ...(label ? { 'show-more-label': { content: [Object.assign(document.createElement('div'), { textContent: label })] } } : {}),
  });
  const card = (i) => Object.assign(document.createElement('div'), {
    className: 'base-card',
    innerHTML: `<h3><a href="#speaker-${i}">Speaker ${i}</a></h3>`,
  });
  const visible = () => [...section.querySelectorAll(':scope > .base-card')]
    .filter((el) => getComputedStyle(el).display !== 'none');

  beforeEach(() => {
    section = document.createElement('div');
    section.className = 'section four-up';
    for (let i = 1; i <= 10; i += 1) section.append(card(i));
    section.append(Object.assign(document.createElement('div'), { className: 'section-metadata' }));
    document.body.append(section);
  });

  afterEach(() => section.remove());

  it('shows the first N blocks and a button with the authored label', () => {
    handleShowMore(meta(4, 'View more speakers'), section);
    expect(visible()).to.have.length(4);
    const button = section.querySelector('.show-more button');
    expect(button.textContent).to.equal('View more speakers');
    expect(section.querySelector('.show-more').hidden).to.be.false;
    expect(section.lastElementChild.classList.contains('show-more')).to.be.true;
  });

  it('also hides blocks added later (inline fragments) until the button is used', async () => {
    handleShowMore(meta(4), section);
    section.insertBefore(card(11), section.querySelector('.show-more'));
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    expect(visible()).to.have.length(4);
    expect(section.querySelector('.show-more button').textContent).to.equal('Show more');
  });

  it('reveals every block, removes the button and moves focus to the first revealed card', () => {
    handleShowMore(meta(4), section);
    section.querySelector('.show-more button').click();
    expect(visible()).to.have.length(10);
    expect(section.querySelector('.show-more button')).to.equal(null);
    expect(section.querySelector('.show-more-status').textContent).to.equal('Showing all 10');
    expect(document.activeElement.textContent).to.equal('Speaker 5');
  });

  it('hides the button when there are no more blocks than the count', () => {
    handleShowMore(meta(12), section);
    expect(visible()).to.have.length(10);
    expect(section.querySelector('.show-more').hidden).to.be.true;
  });

  it('ignores a missing or invalid count', () => {
    handleShowMore({ 'show-more': { text: ['many'] } }, section);
    expect(section.querySelector('.show-more')).to.equal(null);
    expect(visible()).to.have.length(10);
  });

  it('show-more-step: each click shows the next blocks until the list ends', () => {
    handleShowMore({ ...meta(4), 'show-more-step': { text: ['3'] } }, section);
    const button = section.querySelector('.show-more button');
    button.click();
    expect(visible()).to.have.length(7);
    expect(document.activeElement.textContent).to.equal('Speaker 5');
    expect(section.querySelector('.show-more-status').textContent).to.equal('Showing 7 of 10');
    button.click();
    expect(visible()).to.have.length(10);
    expect(section.querySelector('.show-more button')).to.equal(null);
    expect(document.activeElement.textContent).to.equal('Speaker 8');
  });

  it('uses a medium outline button that controls the section', () => {
    handleShowMore(meta(4), section);
    const button = section.querySelector('.show-more button');
    expect(button.className).to.equal('con-button outline button-md');
    expect(button.getAttribute('aria-controls')).to.equal(section.id);
    expect(section.id).to.match(/^show-more-section-\d+$/);
  });

  it('gives the section the same id on every load (its position on the page)', () => {
    handleShowMore(meta(4), section);
    const { id } = section;
    section.removeAttribute('id');
    section.querySelector('.show-more').remove();
    handleShowMore(meta(4), section);
    expect(section.id).to.equal(id);
  });

  it('counts only the repeated blocks, not a heading block before the cards', () => {
    const heading = Object.assign(document.createElement('div'), { className: 'rich-content', innerHTML: '<h2>Speakers</h2>' });
    section.prepend(heading);
    handleShowMore(meta(4), section);
    expect(getComputedStyle(heading).display).to.not.equal('none');
    expect(visible()).to.have.length(4);
  });

  it('show-more-step also hides blocks added later, and reveals them step by step', async () => {
    handleShowMore({ ...meta(4), 'show-more-step': { text: ['4'] } }, section);
    const wrap = section.querySelector('.show-more');
    [11, 12, 13].forEach((i) => section.insertBefore(card(i), wrap));
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    expect(visible()).to.have.length(4);
    section.querySelector('.show-more button').click();
    expect(visible()).to.have.length(8);
    expect(section.querySelector('.show-more-status').textContent).to.equal('Showing 8 of 13');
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
