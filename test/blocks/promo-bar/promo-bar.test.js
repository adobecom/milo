import { setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';

const foundation = document.createElement('meta');
foundation.name = 'foundation';
foundation.content = 'c2';
document.head.append(foundation);
const { default: init } = await import('../../../libs/c2/blocks/promo-bar/promo-bar.js');
const { loadBlock, setConfig } = await import('../../../libs/utils/utils.js');

await new Promise((resolve) => {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('../../../libs/c2/blocks/promo-bar/promo-bar.css', import.meta.url).href;
  link.onload = resolve;
  document.head.append(link);
});

const setup = (cls = 'promo-bar') => {
  document.body.innerHTML = `<header class="global-navigation" style="position:sticky"></header>
    <main><div class="section"><div class="${cls}"><p>Promo</p><a href="#">Go</a></div><div class="router-marquee"></div></div></main>`;
  return document.querySelector('.promo-bar');
};

describe('promo-bar', () => {
  it('wraps children once into an aside', () => {
    const el = setup();
    const a = el.querySelector('a');
    init(el);
    init(el);
    const asides = el.querySelectorAll(':scope > aside[role="region"]');
    expect(asides.length).to.equal(1);
    expect(asides[0].getAttribute('aria-label')).to.equal('Promotion');
    expect(asides[0].contains(a)).to.be.true;
  });

  it('is hidden while an unresolved placeholder', () => {
    const el = setup('promo-bar promo-placeholder');
    init(el);
    const cs = getComputedStyle(el);
    expect(cs.display).to.equal('none');
    expect(el.querySelector('aside').getClientRects().length).to.equal(0);
  });

  it('is 112px on mobile and 72px on desktop when active', async () => {
    const el = setup('promo-bar promo-placeholder promo-resolved');
    init(el);
    await setViewport({ width: 375, height: 800 });
    expect(getComputedStyle(el).height).to.equal('112px');
    await setViewport({ width: 1280, height: 800 });
    expect(getComputedStyle(el).height).to.equal('72px');
  });

  it('is registered in C2_BLOCKS and loads from the c2 folder', async () => {
    setConfig({ codeRoot: '/libs' });
    const el = setup();
    await loadBlock(el);
    expect(el.dataset.blockStatus).to.equal('loaded');
    expect(el.querySelector('aside')).to.exist;
    expect([...document.head.querySelectorAll('link')].some((l) => l.href.includes('/c2/blocks/promo-bar/promo-bar.css'))).to.be.true;
  });
});
