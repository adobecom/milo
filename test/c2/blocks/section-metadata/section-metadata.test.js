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

describe('C2 section style speaker-bio', () => {
  let stylesheet;
  let section;

  before(async () => {
    stylesheet = document.createElement('style');
    stylesheet.textContent = `
      .rich-content .content { display: flex; flex-direction: column; gap: 8px; }
      .section p, .section h2, .section h3, .section ul { margin: 0; }
      ${await readFile({ path: '../../../../libs/c2/blocks/section-metadata/section-metadata.css' })}`;
    document.head.append(stylesheet);
  });

  after(() => stylesheet.remove());

  beforeEach(() => {
    section = document.createElement('div');
    section.className = 'section speaker-bio';
    section.innerHTML = `
      <div class="content"><p class="photo"><picture>
        <img alt="" style="display:block;width:100px;height:100px">
      </picture></p></div>
      <div class="rich-content heading-3"><div class="foreground"><div class="content">
        <h2>Name</h2><p class="role">Title, Company</p><p class="bio1">Bio one</p><p class="bio2">Bio two</p>
      </div></div></div>
      <div class="rich-content heading-5"><div class="foreground"><div class="content">
        <h3>Sessions</h3><ul><li>Session</li></ul>
      </div></div></div>`;
    document.body.append(section);
  });

  afterEach(() => section.remove());

  const gap = (a, b) => Math.round(
    b.getBoundingClientRect().top - a.getBoundingClientRect().bottom,
  );

  it('spaces the photo, name, title, bio and sessions like the speaker-modal design', () => {
    const q = (s) => section.querySelector(s);
    expect(gap(q('.photo'), q('h2'))).to.equal(24);
    expect(gap(q('h2'), q('.role'))).to.equal(8);
    expect(gap(q('.role'), q('.bio1'))).to.equal(16);
    expect(gap(q('.bio1'), q('.bio2'))).to.equal(16);
    expect(gap(q('.bio2'), q('h3'))).to.equal(32);
    expect(gap(q('h3'), q('ul'))).to.equal(16);
  });

  it('leaves sections without the style unchanged', () => {
    section.className = 'section';
    const q = (s) => section.querySelector(s);
    expect(gap(q('.photo'), q('h2'))).to.equal(0);
    expect(gap(q('.bio1'), q('.bio2'))).to.equal(8);
  });
});
