import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { readFile, setViewport } from '@web/test-runner-commands';
import { delay } from '../../../helpers/waitfor.js';
import init from '../../../../libs/c2/blocks/section-metadata/section-metadata.js';
import initAside from '../../../../libs/c2/blocks/aside-c2/aside-c2.js';
import initExplore from '../../../../libs/c2/blocks/explore-card/explore-card.js';
import initRichContent from '../../../../libs/c2/blocks/rich-content/rich-content.js';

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

describe('C2 product marquee composition', () => {
  let section;
  let viewport;
  let styles;
  let foundation;

  before(async () => {
    viewport = { width: window.innerWidth, height: window.innerHeight };
    foundation = document.createElement('meta');
    foundation.name = 'foundation';
    foundation.content = 'c2';
    document.head.append(foundation);
    styles = await Promise.all([
      '../../../../libs/c2/styles/styles.css',
      '../../../../libs/c2/blocks/section-metadata/section-metadata.css',
      '../../../../libs/c2/blocks/aside-c2/aside-c2.css',
      '../../../../libs/c2/blocks/explore-card/explore-card.css',
      '../../../../libs/c2/blocks/rich-content/rich-content.css',
    ].map(async (path) => {
      const style = document.createElement('link');
      style.rel = 'stylesheet';
      style.href = new URL(path, import.meta.url).href;
      await new Promise((resolve, reject) => {
        style.onload = resolve;
        style.onerror = () => reject(new Error(`Unable to load ${style.href}`));
        document.head.append(style);
      });
      return style;
    }));
  });

  after(async () => {
    styles.forEach((style) => style.remove());
    foundation.remove();
    await setViewport(viewport);
  });

  beforeEach(async () => {
    const fixture = document.createElement('div');
    fixture.innerHTML = await readFile({ path: './mocks/product-marquee.html' });
    section = fixture.firstElementChild;
    document.body.append(section);
    await initAside(section.querySelector('.aside-c2'));
    await initExplore(section.querySelector('.explore-card'));
    await init(section.querySelector('.section-metadata'));
  });

  afterEach(() => section.remove());

  [375, 767, 768, 1023, 1024, 1279, 1280, 1920].forEach((width) => {
    it(`uses native spans and the composed media visibility at ${width}px`, async () => {
      await setViewport({ width, height: 1000 });
      await delay(50);
      const aside = section.querySelector('.aside-c2');
      const explore = section.querySelector('.explore-card');
      const media = aside.querySelector('.media');
      const artwork = explore.querySelector('.explore-card-foreground');
      const asideBox = aside.getBoundingClientRect();
      const exploreBox = explore.getBoundingClientRect();

      expect(getComputedStyle(media).display === 'none').to.equal(width < 1024);
      expect(getComputedStyle(artwork).display === 'none').to.equal(width < 768);
      if (width < 1024) {
        expect(exploreBox.top).to.be.at.least(asideBox.bottom);
      } else {
        expect(Math.abs(exploreBox.top - asideBox.top)).to.be.lessThan(1);
        expect(exploreBox.left).to.be.at.least(asideBox.right);
        expect(asideBox.width).to.be.greaterThan(exploreBox.width * 1.8);
        expect(Math.abs(asideBox.height - 480)).to.be.lessThan(2);
      }

      section.classList.remove('product-marquee');
      expect(getComputedStyle(media).display).not.to.equal('none');
    });
  });

  ['background', 'foreground'].forEach((placement) => {
    it(`bounds an authored ${placement} focal point to the Explore Card media frame`, async () => {
      await setViewport({ width: 1920, height: 1000 });
      const source = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="400"/>')}`;
      const media = `<p><picture><img alt="" src="${source}"></picture></p><p>75%, 25%</p>`;
      const card = document.createElement('div');
      card.className = 'explore-card dark';
      card.innerHTML = `<div><div><h2>Heading</h2></div>
        <div>${placement === 'background' ? media : '#131313'}</div></div>
        ${placement === 'foreground' ? `<div><div>${media}</div></div>` : ''}`;
      section.querySelector('.explore-card').replaceWith(card);
      initExplore(card);
      const frame = card.querySelector(`.explore-card-${placement}`);
      const image = frame.querySelector('img');
      await image.decode();
      const style = getComputedStyle(image);
      expect(style.objectPosition).to.equal('75% 25%');
      expect(style.objectFit).to.equal('cover');
      expect(frame.getBoundingClientRect().height).to.be.greaterThan(100);
      expect(Math.abs(image.getBoundingClientRect().height - frame.getBoundingClientRect().height))
        .to.be.lessThan(1);
    });
  });

  it('grows for longer copy and does not overflow a 320px viewport', async () => {
    await setViewport({ width: 320, height: 1000 });
    await delay(50);
    const foreground = section.querySelector('.foreground');
    const copy = document.createElement('p');
    copy.textContent = 'Longer translated copy needs space without clipping. '.repeat(24);
    foreground.append(copy);
    const inner = section.querySelector('.inner');
    expect(inner.getBoundingClientRect().height).to.be.at.least(foreground.scrollHeight);
    expect(section.scrollWidth).to.be.at.most(window.innerWidth);
    expect(section.querySelector('.explore-card').getBoundingClientRect().top)
      .to.be.at.least(inner.getBoundingClientRect().bottom);
  });

  it('renders the authored pill with native button styling and one card action', () => {
    const card = section.querySelector('.explore-card');
    const link = card.querySelector('.explore-card-link-container');
    const pill = link.querySelector('span.con-button');
    const style = getComputedStyle(pill);
    expect(link.querySelector('a, button, [tabindex]')).to.be.null;
    expect(pill.textContent).to.equal('Try free');
    expect(style.backgroundColor).to.equal('rgb(255, 255, 255)');
    expect(parseFloat(style.borderRadius)).to.be.greaterThan(0);
    expect(pill.getBoundingClientRect().height).to.be.at.least(24);
  });

  it('keeps section backgrounds behind the cards and fills the composed intro', async () => {
    await setViewport({ width: 1920, height: 1000 });
    const intro = document.createElement('div');
    intro.className = 'section spacing-lg-static-top spacing-xs-static-bottom';
    intro.innerHTML = `<div class="rich-content center container merch-moment">
      <div><div><p>Adobe Photoshop</p><h1>There is only one Photoshop.</h1>
      <p>Creative tools for everyone.</p></div></div></div>
      <div class="section-metadata"><div><div>background</div><div>#f4f4f4</div></div></div>`;
    section.before(intro);
    try {
      await initRichContent(intro.querySelector('.rich-content'));
      await init(intro.querySelector('.section-metadata'));
      await delay(50);
      const background = intro.querySelector('.section-background > div');
      expect(background.getBoundingClientRect().height)
        .to.equal(intro.getBoundingClientRect().height);
      const aside = section.querySelector('.aside-c2');
      const { left, top } = aside.getBoundingClientRect();
      expect(aside.contains(document.elementFromPoint(left + 8, top + 8))).to.be.true;
      await setViewport({ width: 320, height: 1000 });
      intro.querySelector('h1').style.fontSize = '64px';
      expect(intro.scrollWidth).to.be.at.most(window.innerWidth);
    } finally {
      intro.remove();
    }
  });
});
