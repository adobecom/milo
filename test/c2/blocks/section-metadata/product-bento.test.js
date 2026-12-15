import { expect } from '@esm-bundle/chai';
import { readFile, setViewport } from '@web/test-runner-commands';
import { loadBlock, loadStyle, setConfig } from '../../../../libs/utils/utils.js';
import { waitFor } from '../../../helpers/waitfor.js';

describe('C2 product bento composition', () => {
  const stylesheets = [];
  let foundation;
  let originalViewport;

  before(async () => {
    originalViewport = { width: window.innerWidth, height: window.innerHeight };
    foundation = document.createElement('meta');
    foundation.name = 'foundation';
    foundation.content = 'c2';
    document.head.append(foundation);
    setConfig({ codeRoot: '/libs' });
    const paths = [
      '/libs/c2/styles/styles.css',
      '/libs/c2/blocks/section-metadata/section-metadata.css',
      '/libs/c2/blocks/base-card/base-card.css',
      '/libs/c2/blocks/rich-content/rich-content.css',
    ];
    await Promise.all(paths.map((path) => new Promise((resolve, reject) => {
      stylesheets.push(loadStyle(path, (type) => {
        if (type === 'error') reject(new Error(`Unable to load ${path}`));
        else resolve();
      }));
    })));
  });

  beforeEach(async () => {
    await setViewport({ width: 1920, height: 1080 });
    document.body.innerHTML = await readFile({ path: './mocks/product-bento.html' });
    const metadata = document.querySelector('.section-metadata');
    await loadBlock(metadata);
    await Promise.all([...document.querySelectorAll('.rich-content, .base-card')]
      .map((block) => loadBlock(block)));
  });

  afterEach(() => document.body.replaceChildren());

  after(async () => {
    stylesheets.forEach((stylesheet) => stylesheet.remove());
    foundation.remove();
    await setViewport(originalViewport);
  });

  it('uses the shared responsive masonry layout and lets long copy grow', async () => {
    const section = document.querySelector('.section');
    const [primary, secondary] = section.querySelectorAll('.base-card');
    expect(section.matches('.bento.product-bento.masonry-layout')).to.be.true;
    expect(primary.querySelector('.foreground > p picture')).to.exist;
    expect(primary.querySelector('.media picture.icon')).not.to.exist;

    const assertLayout = async (width) => {
      await waitFor(() => primary.classList.contains(width >= 1280 ? 'grid-span-8' : 'grid-full-width'));
      const first = primary.getBoundingClientRect();
      const second = secondary.getBoundingClientRect();
      expect(document.documentElement.scrollWidth).to.be.at.most(width);
      if (width >= 1280) {
        expect(first.top).to.equal(second.top);
        expect(first.height).to.be.at.least(600);
        expect(second.left - first.right).to.be.closeTo(16, 0.1);
        expect(first.width / second.width).to.be.within(1.99, 2.08);
      } else {
        expect(second.top).to.be.at.least(first.bottom + 15);
        expect(first.width).to.be.closeTo(second.width, 0.1);
      }
    };

    await assertLayout(1920);
    await setViewport({ width: 768, height: 1080 });
    await assertLayout(768);
    await setViewport({ width: 375, height: 1080 });
    await assertLayout(375);
    await setViewport({ width: 1280, height: 1080 });
    await assertLayout(1280);
    const paragraph = primary.querySelector('h3 + p');
    paragraph.textContent = 'Longer localized product description. '.repeat(100);
    expect(primary.getBoundingClientRect().height).to.be.greaterThan(600);
    expect(primary.scrollHeight).to.equal(primary.clientHeight);
  });

  it('keeps explicit CTA targets and static artwork without altering other cards', () => {
    const section = document.querySelector('.section');
    const link = section.querySelector('.bento-primary a');
    const button = section.querySelector('.dark .con-button');
    expect(getComputedStyle(link, '::before').content).to.equal('none');
    expect(getComputedStyle(button, '::after').content).to.equal('none');
    expect(getComputedStyle(button).backgroundColor).to.equal('rgb(255, 255, 255)');
    expect(getComputedStyle(section.querySelector('.media picture')).animationName).to.equal('none');
    const control = section.cloneNode(true);
    control.classList.remove('product-bento');
    document.querySelector('main').append(control);
    expect(getComputedStyle(control.querySelector('.bento-primary a'), '::before').content)
      .to.equal('""');
    expect(getComputedStyle(control.querySelector('.media')).position).to.equal('relative');
    expect(getComputedStyle(section.querySelector('.media')).position).to.equal('absolute');
  });
});
