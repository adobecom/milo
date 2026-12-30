import { readFile } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import { delay, waitFor } from '../../helpers/waitfor.js';

document.body.innerHTML = await readFile({ path: './mocks/body.html' });
const { default: init, getMetadata } = await import('../../../libs/blocks/section-metadata/section-metadata.js');

describe('Section Metdata', () => {
  it('Gracefully dies', () => {
    const sec = document.querySelector('div');
    const sm = sec.querySelector('.section-metadata');
    init(sm);
    expect(sec.classList.length).to.equal(0);
  });

  it('Handles background image', async () => {
    const sec = document.querySelector('.section.image');
    const sm = sec.querySelector('.section-metadata');
    await init(sm);
    expect(sec.classList.contains('has-background')).to.be.true;
  });

  it('Handles background image focal point', async () => {
    const sec = document.querySelector('.section.image-focalpoint');
    const sm = sec.querySelector('.section-metadata');
    await init(sm);
    const image = sec.querySelector('img');
    expect(image.style.objectPosition).to.equal('center bottom');
  });

  it('Handles background color', async () => {
    const sec = document.querySelector('.section.color');
    const sm = sec.querySelector('.section-metadata');
    await init(sm);
    expect(sec.style.background).to.equal('rgb(239, 239, 239)');
  });

  it('Handles background gradient', async () => {
    const sec = document.querySelector('.section.gradient.color');
    const sm = sec.querySelector('.section-metadata');
    await init(sm);
    expect(sec.style.background).to.equal('linear-gradient(red, yellow)');
  });

  it('Adds class based on layout input', async () => {
    const sec = document.querySelector('.section.layout');
    const sm = sec.querySelector('.section-metadata');
    await init(sm);
    expect(sec.classList.contains('grid-template-columns-1-2')).to.be.true;
  });

  it('Adds class based on masonry input', async () => {
    const sec = document.querySelector('.section.masonrysec');
    const sm = sec.querySelector('.section-metadata');
    await init(sm);
    expect(sec.classList.contains('masonry-layout')).to.be.true;
  });

  it('gets section metadata', () => {
    const metadata = getMetadata(document.querySelector('.section.color .section-metadata'));
    expect(metadata.background.text).to.equal('rgb(239, 239, 239)');
  });

  describe('image renditions', () => {
    let container;
    let section;
    let metadata;

    beforeEach(() => {
      const picture = `<picture>
        <source type="image/webp" srcset="./image.jpg?width=750&format=webply">
        <img src="./image.jpg?width=750&format=jpg" width="4096" height="2160" alt="">
      </picture>`;
      container = document.createElement('div');
      container.innerHTML = `<div class="section">
        <div class="marquee">${picture}</div>
        <div class="section-metadata">
          <div><div>Background</div><div>${picture}</div></div>
        </div>
      </div>
      <div class="section">${picture}</div>`;
      section = container.firstElementChild;
      metadata = section.querySelector('.section-metadata');
    });

    [
      ['product', 'webp', 'webply', 500],
      ['2x, product', 'webp', 'webply', 1000],
      ['3x, photography', 'avif', 'avif', 1500],
    ].forEach(([options, type, format, mobileWidth]) => {
      it(`applies ${options} to block and background images within the section`, async () => {
        metadata.insertAdjacentHTML('beforeend', `<div><div>Images</div><div>${options}</div></div>`);
        await init(metadata);

        expect(section.querySelector(':scope > picture.section-background')).to.exist;
        const pictures = section.querySelectorAll('picture');
        expect(pictures.length).to.equal(2);
        pictures.forEach((picture) => {
          expect(picture.classList.contains('large-image-decorated')).to.be.true;
          const sources = [...picture.querySelectorAll('source')];
          const mobile = sources.find((source) => !source.hasAttribute('media'));
          expect(mobile.type).to.equal(`image/${type}`);
          const params = new URL(mobile.srcset).searchParams;
          expect(params.get('width')).to.equal(String(mobileWidth));
          expect(params.get('format')).to.equal(format);
          const desktop = sources.find((source) => source.media === '(min-width: 1280px)');
          expect(new URL(desktop.srcset).searchParams.get('width')).to.equal(String(1280 * (mobileWidth / 500)));
          expect(sources.at(-1).getAttribute('srcset')).to.equal('./image.jpg?width=750&format=webply');
        });
        const outsidePicture = container.lastElementChild.querySelector('picture');
        expect(outsidePicture.classList.contains('large-image-decorated')).to.be.false;
        expect(outsidePicture.querySelectorAll('source').length).to.equal(1);
      });
    });

    [undefined, '', '2x, product, off', 'unknown'].forEach((options) => {
      it(`preserves original sources with images metadata ${JSON.stringify(options)}`, async () => {
        if (options !== undefined) {
          metadata.insertAdjacentHTML('beforeend', `<div><div>Images</div><div>${options}</div></div>`);
        }
        await init(metadata);

        section.querySelectorAll('picture').forEach((picture) => {
          expect(picture.classList.contains('large-image-decorated')).to.be.false;
          expect(picture.querySelectorAll('source').length).to.equal(1);
          expect(picture.querySelector('source').getAttribute('srcset')).to.equal('./image.jpg?width=750&format=webply');
        });
      });
    });
  });

  it('gets section metadata', async () => {
    const sec = document.querySelector('.section.sticky-bottom');
    const sm = sec.querySelector('.section-metadata');
    const main = document.querySelector('main');
    await init(sm);
    expect(main.lastElementChild).to.be.eql(sec);
  });

  it('add section to top', async () => {
    const sec = document.querySelector('.section.sticky-top');
    const sm = sec.querySelector('.section-metadata');
    const main = document.querySelector('main');
    await init(sm);
    expect(main.firstElementChild).to.be.eql(sec);
  });

  it('add promobar behaviour to section', async () => {
    const main = document.querySelector('main');
    const sec = document.querySelector('.section.sticky-bottom .promobar').closest('.section');
    const sm = sec.querySelector('.section-metadata');
    await init(sm);
    expect(main.lastElementChild.classList.contains('hide-sticky-section')).to.be.true;
    window.scrollTo(0, document.body.scrollHeight);
    await delay(500);
    expect(main.lastElementChild.classList.contains('fill-sticky-section')).to.be.true;
  });

  it('Handles delay in loading the promobar', async () => {
    const sec = document.querySelector('.section.delay');
    const sm = sec.querySelector('.section-metadata');
    await init(sm);
    expect(sec.classList.contains('hide-sticky-section')).to.be.true;
    await delay(1000);
    expect(sec.classList.contains('hide-sticky-section')).not.to.be.true;
  });

  it('add promobar behaviour to be visible when no-delay', async () => {
    const main = document.querySelector('main');
    const sec = document.querySelector('.section.sticky-bottom-no-delay .promobar').closest('.section');
    const sm = sec.querySelector('.section-metadata');
    await init(sm);
    expect(main.lastElementChild.classList.contains('hide-sticky-section')).to.be.false;
  });

  it('should calculate the top position based on header height', async () => {
    const sec = document.querySelector('.section.sticky-top');
    const header = document.createElement('header');
    header.style.height = '44px';
    document.body.prepend(header);
    sec.style.top = `${header.offsetHeight}px`;

    window.dispatchEvent(new Event('resize'));
    header.style.height = '77px';

    await delay(700);
    expect(sec.style.top).to.be.eql('77px');
  });

  it('pins sticky-top sections below the C2 nav and follows its height changes', async () => {
    const root = document.documentElement;
    const meta = Object.assign(document.createElement('meta'), { name: 'gnav-foundation', content: 'c2' });
    const header = Object.assign(document.createElement('header'), { className: 'global-navigation c2-gnav-c1-host' });
    const sec = document.createElement('div');
    sec.className = 'section sticky-top';
    sec.innerHTML = '<div class="section-metadata"><div><div>style</div><div>sticky top</div></div></div>';
    document.head.append(meta);
    document.body.prepend(header);
    document.querySelector('main').append(sec);
    root.style.setProperty('--c2-global-height-nav', '124px');
    try {
      await init(sec.querySelector('.section-metadata'));
      expect(sec.style.top).to.equal('124px');
      root.style.setProperty('--c2-global-height-nav', '196px');
      header.classList.add('promo-pinned');
      await waitFor(() => sec.style.top === '196px');
    } finally {
      meta.remove();
      header.remove();
      root.style.removeProperty('--c2-global-height-nav');
    }
  });

  [
    ['closed', (sec) => sec.classList.add('close-sticky-section'), (sec) => sec.classList.remove('close-sticky-section')],
    ['removed', (sec) => sec.remove(), (sec) => document.querySelector('main').prepend(sec)],
  ].forEach(([state, stop, restore]) => {
    it(`stops following the C2 nav height once a sticky-top section is ${state}`, async () => {
      const root = document.documentElement;
      const meta = Object.assign(document.createElement('meta'), { name: 'gnav-foundation', content: 'c2' });
      const header = Object.assign(document.createElement('header'), { className: 'global-navigation c2-gnav-c1-host' });
      const [sec, control] = [0, 1].map(() => {
        const section = Object.assign(document.createElement('div'), { className: 'section sticky-top' });
        section.innerHTML = '<div class="section-metadata"><div><div>style</div><div>sticky top</div></div></div>';
        document.querySelector('main').append(section);
        return section;
      });
      const changeHeight = async (height) => {
        root.style.setProperty('--c2-global-height-nav', `${height}px`);
        header.classList.toggle('height-changed');
        await waitFor(() => control.style.top === `${height}px`);
      };
      document.head.append(meta);
      document.body.prepend(header);
      root.style.setProperty('--c2-global-height-nav', '124px');
      try {
        await init(sec.querySelector('.section-metadata'));
        await init(control.querySelector('.section-metadata'));
        stop(sec);
        await changeHeight(196);
        restore(sec);
        await changeHeight(152);
        window.dispatchEvent(new Event('resize'));
        await delay(400);
        expect(sec.style.top).to.equal('124px');
      } finally {
        meta.remove();
        header.remove();
        sec.remove();
        control.remove();
        root.style.removeProperty('--c2-global-height-nav');
      }
    });
  });

  it('adds an anchor', async () => {
    const sec = document.querySelector('.section.anchor');
    const sm = sec.querySelector('.section-metadata');
    await init(sm);
    expect(sec.id).to.be.eql('anchor-test');
    expect(sec.classList.contains('section-anchor')).to.be.true;
  });

  it('turns section-up to a list if it contains icon-block or action-item', async () => {
    const sec = document.querySelector('.section.to-list');
    const sm = sec.querySelector('.section-metadata');
    await init(sm);
    expect(sec.getAttribute('role')).to.be.equal('list');
    [...sec.children].forEach((child) => {
      if (child.classList.contains('section-metadata')) {
        expect(child.getAttribute('role')).to.be.null;
      } else {
        expect(child.getAttribute('role')).to.be.equal('listitem');
      }
    });
  });

  it('doesn\'n turns section-up to a list if it contains non icon-block and action-item blocks', async () => {
    const sec = document.querySelector('.section.no-list');
    const sm = sec.querySelector('.section-metadata');
    await init(sm);
    expect(sec.getAttribute('role')).to.be.null;
    [...sec.children].forEach((child) => {
      expect(child.getAttribute('role')).to.be.null;
    });
  });

  it('doesn\'n turns section-up to a list if it contains header', async () => {
    const sec = document.querySelector('.section.no-list-header');
    const sm = sec.querySelector('.section-metadata');
    await init(sm);
    expect(sec.getAttribute('role')).to.be.null;
    [...sec.children].forEach((child) => {
      expect(child.getAttribute('role')).to.be.null;
    });
  });
});
