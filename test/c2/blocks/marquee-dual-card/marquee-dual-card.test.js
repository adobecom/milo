import { expect } from '@esm-bundle/chai';
import { readFile } from '@web/test-runner-commands';
import { decorateSVG, loadBlock, setConfig } from '../../../../libs/utils/utils.js';

const row = (content, background = '') => `<div><div>${content}</div><div>${background}</div></div>`;
const icon = '<p><picture><img src="/libs/img/favicons/favicon.ico" alt=""></picture></p>';
const picture = '<picture><source srcset="/libs/img/favicons/favicon.ico"><img src="/libs/img/favicons/favicon.ico" alt="" width="759" height="951"></picture>';

describe('Marquee dual card', () => {
  let init;

  before(async () => {
    const meta = document.createElement('meta');
    meta.name = 'foundation';
    meta.content = 'c2';
    document.head.append(meta);
    setConfig({ codeRoot: '/libs' });
    ({ default: init } = await import('../../../../libs/c2/blocks/marquee-dual-card/marquee-dual-card.js'));
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  function makeBlock(withMedia = true, withFooter = true) {
    document.body.innerHTML = `<main><div class="marquee-dual-card">
      ${row('<p>Product</p><h2>Offer heading</h2><p>Offer body</p><p><strong><a href="/buy">Buy</a></strong> <em><a href="/trial">Try</a></em></p>', '#ffffff')}
      ${row(`${icon}<p>Photoshop</p><h3>Primary card</h3><p>Card body</p><p><a href="/features">Features</a></p><p><strong>Included</strong></p><ul><li>Feature one</li></ul>`, '#e4d4c9')}
      ${withMedia ? `<div><div>${picture}</div></div>` : ''}
      ${row(`${icon}<p>Creative Cloud</p><h3>Secondary card</h3><p>Other body</p><p><strong><a href="/plans">Plans</a></strong></p>`, '#131313')}
      ${withMedia ? `<div><div>${picture}</div></div>` : ''}
      ${withFooter ? row('<a href="/business">Business</a>') : ''}
    </div></main>`;
    return document.querySelector('.marquee-dual-card');
  }

  it('loads through the C2 registry and preserves authored media, semantic headings and links', async () => {
    const block = makeBlock();
    const pictures = [...block.querySelectorAll('picture')];
    await loadBlock(block);

    expect(block.dataset.blockStatus).to.equal('loaded');
    expect(document.querySelector('link[href$="/libs/c2/blocks/marquee-dual-card/marquee-dual-card.css"]')).to.exist;
    expect(block.querySelectorAll('.marquee-dual-card-card')).to.have.length(2);
    expect(block.querySelectorAll('.marquee-dual-card-artwork picture')).to.have.length(2);
    expect([...block.querySelectorAll('picture')]).to.have.members(pictures);
    expect(block.querySelectorAll('source')).to.have.length(2);
    expect(block.querySelector('.marquee-dual-card-intro h2.heading-2')).to.exist;
    expect(block.querySelectorAll('.marquee-dual-card-card h3.heading-6')).to.have.length(2);
    expect(block.querySelectorAll('.marquee-dual-card-lockup')).to.have.length(2);
    expect(block.querySelector('.con-button.blue').getAttribute('href')).to.equal('/buy');
    expect(block.querySelector('.con-button.outline').getAttribute('href')).to.equal('/trial');
    expect(block.querySelector('.dark .con-button.fill').getAttribute('href')).to.equal('/plans');
    expect(block.querySelector('.marquee-dual-card-features.body-sm li').textContent).to.equal('Feature one');
    expect(block.querySelector('.marquee-dual-card-footer a').getAttribute('href')).to.equal('/business');
    expect(block.style.backgroundColor).to.equal('rgb(255, 255, 255)');
    expect(block.querySelector('.dark').style.backgroundColor).to.equal('rgb(19, 19, 19)');
  });

  it('supports cards without artwork and an omitted footer without stealing the next card', () => {
    const block = makeBlock(false, false);
    init(block);
    expect(block.querySelectorAll('.marquee-dual-card-card')).to.have.length(2);
    expect(block.querySelector('.marquee-dual-card-artwork')).not.to.exist;
    expect(block.querySelector('.marquee-dual-card-footer')).not.to.exist;
    expect(block.querySelector('.dark h3').textContent).to.equal('Secondary card');
  });

  it('decorates the actual EDS rowspan output without dropping copy or pictures', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/eds.html' });
    document.querySelectorAll('a[href$=".svg"]').forEach(decorateSVG);
    const block = document.querySelector('.marquee-dual-card');
    const text = block.textContent.replace(/#[\da-f]{6}/gi, '').replace(/\s+/g, ' ').trim();
    const pictures = [...block.querySelectorAll('picture')];
    init(block);
    expect(block.textContent.replace(/\s+/g, ' ').trim()).to.equal(text);
    expect([...block.querySelectorAll('picture')]).to.have.members(pictures);
    expect(block.querySelectorAll('.marquee-dual-card-features img')).to.have.length(3);
    expect(block.querySelector('.marquee-dual-card-footer').textContent).to.include('students and teachers');
  });
});
