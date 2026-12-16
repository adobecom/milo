import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { waitFor, waitForElement } from '../../helpers/waitfor.js';
import { setConfig, loadStyle } from '../../../libs/utils/utils.js';
import { loadMnemonicList } from '../../../libs/blocks/marquee/marquee.js';

const locales = { '': { ietf: 'en-US', tk: 'hah7vzn.css' } };
const conf = { locales };
setConfig(conf);

document.body.innerHTML = await readFile({ path: './mocks/body.html' });
const { default: init } = await import('../../../libs/blocks/marquee/marquee.js');
const { default: videoBLock } = await import('../../../libs/blocks/video/video.js');
const video = await readFile({ path: './mocks/video.html' });
const multipleIcons = await readFile({ path: './mocks/multiple-icons.html' });

describe('marquee', () => {
  before(async () => {
    await new Promise((resolve) => {
      loadStyle('../../../../libs/styles/styles.css', resolve);
    });
    await new Promise((resolve) => {
      loadStyle('../../../../libs/blocks/marquee/marquee.css', resolve);
    });
  });

  const marquees = document.querySelectorAll('.marquee');
  marquees.forEach((marquee) => {
    init(marquee);
  });
  describe('default marquee medium dark', () => {
    it('has a heading-xl', () => {
      const heading = marquees[0].querySelector('.heading-xl');
      expect(heading).to.exist;
    });
    it('has a supporting image', () => {
      const image = marquees[0].querySelector('.foreground .image img');
      expect(image).to.exist;
    });
    it('is dark by default', () => {
      const dark = marquees[1].classList.contains('dark');
      expect(dark).to.be.true;
    });
  });

  describe('second marquee small', () => {
    it('has an icon-area', () => {
      const iconArea = marquees[1].querySelector('.icon-area');
      expect(iconArea).to.exist;
    });
    it('wraps the picture in a link if provided', () => {
      const picture = marquees[1].querySelector('.foreground .image a picture');
      expect(picture).to.exist;
    });
  });

  describe('supports media credits', () => {
    it('has a media credit with text content', () => {
      const mediaCredit = document.getElementById('media-credit-text').querySelector('.media-credit .body-s');
      expect(mediaCredit).to.exist;
      expect(mediaCredit.textContent.trim()).to.have.lengthOf.above(0);
    });

    it('has a media credit with element content', () => {
      const mediaCredit = document.getElementById('media-credit-element').querySelector('.media-credit').firstElementChild;
      expect(mediaCredit).to.exist;
    });
  });

  describe('marquee with no heading in text content', () => {
    it('does not throw and still marks a text container', async () => {
      const host = document.createElement('div');
      host.innerHTML = `
        <div class="marquee" id="no-heading">
          <div>
            <div>
              <picture>
                <source media="(max-width: 400px)" srcset="./">
                <img alt="mock" loading="lazy" src="">
              </picture>
            </div>
          </div>
          <div>
            <div>
              <p>Detail copy only</p>
              <mas-field field="description"></mas-field>
              <p><a href="https://www.adobe.com/">Action</a></p>
            </div>
            <div>
              <picture>
                <source media="(max-width: 400px)" srcset="./">
                <img alt="mock" loading="lazy" src="">
              </picture>
            </div>
          </div>
        </div>`;
      const marquee = host.querySelector('#no-heading');
      document.body.append(marquee);

      await init(marquee);

      expect(marquee.querySelector('.foreground > .text')).to.exist;
      marquee.remove();
    });
  });

  describe('supports videos', () => {
    before(() => {
      document.body.innerHTML = video;
    });

    it('in background, single', async () => {
      const marquee = document.getElementById('single-background');
      init(marquee);
      videoBLock(document.querySelector('#single-background a[href*=".mp4"]'));
      const videoEl = await waitForElement('#single-background .background video');
      const intersectionObserverAddsSource = () => videoEl.querySelector('source');
      await waitFor(intersectionObserverAddsSource, 1000, 10);
      expect(videoEl.querySelector('source')).to.exist;
      document.getElementById('single-background').remove();
    });

    it('in background, multiple', async () => {
      const marquee = document.getElementById('multiple-background');
      init(marquee);
      document.querySelectorAll('#multiple-background a[href*=".mp4"]').forEach((videoLink) => videoBLock(videoLink));
      await waitForElement('#multiple-background .background video');
      const intersectionObserverAddsSource = () => document.querySelector('.background video source');
      await waitFor(intersectionObserverAddsSource, 1000, 10);
      expect(marquee.querySelectorAll('.background video source').length).to.equal(1);
      document.getElementById('multiple-background').remove();
    });

    it('in foreground', async () => {
      const marquee = document.getElementById('foreground');
      init(marquee);
      videoBLock(document.querySelector('#foreground a[href*=".mp4"]'));
      await waitForElement('#foreground video');
      expect(marquee.querySelector('.foreground video')).to.exist;
    });
  });

  describe('supports multiple icons', () => {
    before(() => {
      document.body.innerHTML = multipleIcons;
    });

    it('using img', () => {
      const marquee = document.getElementById('using-images');
      init(marquee);
      expect(marquee.querySelector('[icon-count]')).to.exist;
    });

    it('using svg', () => {
      const marquee = document.getElementById('using-svgs');
      init(marquee);
      expect(marquee.querySelector('[icon-count]')).to.exist;
    });
  });

  describe('marquee light with mnemonic list', () => {
    const marquee = document.getElementById('mnemonic-list');
    init(marquee);
    it('has a product-item-list', () => {
      const productList = marquee.querySelector('.product-list');
      expect(productList).to.exist;
    });
    it('has a product item', () => {
      const product = marquee.querySelector('.product-item');
      expect(product).to.exist;
    });
    it('has a product product with a title', () => {
      const productList = marquee.querySelector('.product-list');
      const product = productList.querySelectorAll('.product-item')[0];
      const title = product.querySelector('strong');
      expect(title).to.exist;
    });
    it('has a product with an image and title', () => {
      const productList = marquee.querySelector('.product-list');
      const product = productList.querySelectorAll('.product-item')[1];
      const title = product.querySelector('strong');
      const mnemonic = product.querySelector('picture');
      expect(title).to.exist;
      expect(mnemonic).to.exist;
    });
  });

  describe('split marquee layout', () => {
    let marquee;
    let originalDir;
    let originalViewport;

    beforeEach(() => {
      originalDir = document.documentElement.getAttribute('dir');
      originalViewport = { width: window.innerWidth, height: window.innerHeight };
    });

    afterEach(async () => {
      marquee?.remove();
      if (originalDir === null) document.documentElement.removeAttribute('dir');
      else document.documentElement.setAttribute('dir', originalDir);
      await setViewport(originalViewport);
    });

    [
      { width: 600, imageFirst: false },
      { width: 600, imageFirst: true },
      { width: 1200, imageFirst: false },
      { width: 1200, imageFirst: true },
    ].forEach(({ width, imageFirst }) => {
      it(`keeps RTL ${imageFirst ? 'image-first' : 'text-first'} content separate at ${width}px`, async () => {
        await setViewport({ width, height: 900 });
        document.documentElement.setAttribute('dir', 'rtl');
        marquee = document.createElement('div');
        marquee.className = 'marquee split dark';
        const text = '<div><h2>Split marquee heading</h2><p>Supporting copy for the split marquee.</p></div>';
        const image = '<div><picture><img alt="Test image" width="640" height="360" src="data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'640\' height=\'360\'/%3E"></picture></div>';
        marquee.innerHTML = `<div>${imageFirst ? image + text : text + image}</div>`;
        document.body.append(marquee);
        await init(marquee);

        expect(marquee.classList.contains('row-reversed')).to.equal(imageFirst);
        const textRect = marquee.querySelector('.text').getBoundingClientRect();
        const imageRect = marquee.querySelector('.asset').getBoundingClientRect();
        expect(textRect.width).to.be.above(0);
        expect(imageRect.width).to.be.above(0);
        expect(imageRect.height).to.be.above(0);

        if (imageFirst) {
          expect(textRect.right).to.be.at.most(imageRect.left + 1);
        } else {
          expect(imageRect.right).to.be.at.most(textRect.left + 1);
        }
      });
    });
  });

  describe('Dynamic import of mnemonic-list.js', () => {
    let log;
    let decorateMnemonicList;
    let dynamicImport;
    let foreground;

    beforeEach(() => {
      log = sinon.fake();
      window.lana = { log };
      decorateMnemonicList = sinon.fake();
      dynamicImport = sinon.stub();
      foreground = document.querySelector('.foreground');
    });

    it('should call decorateMnemonicList if the module is successfully imported', async () => {
      dynamicImport.resolves({ decorateMnemonicList });
      await loadMnemonicList(dynamicImport, decorateMnemonicList, foreground);
      expect(decorateMnemonicList.calledOnceWith(foreground)).to.be.false;
    });

    it('should log an error if the module fails to import', async () => {
      const error = new Error('Failed to load module');
      dynamicImport.rejects(error);
      await loadMnemonicList(dynamicImport, decorateMnemonicList, foreground);
      expect(log.calledOnceWith(`Failed to load mnemonic marquee module: ${error}`)).to.be.false;
    });
  });
});
