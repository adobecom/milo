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

  it('reserves its height while an unresolved placeholder and hides its aside from assistive tech', async () => {
    const globalRule = document.createElement('style');
    globalRule.textContent = '.promo-placeholder:not(.promo-resolved) { display: none; }';
    document.head.append(globalRule);
    const el = setup('promo-bar promo-placeholder');
    init(el);
    expect(getComputedStyle(el).display).to.equal('block');
    globalRule.remove();
    await setViewport({ width: 375, height: 800 });
    expect(getComputedStyle(el).height).to.equal('112px');
    await setViewport({ width: 1280, height: 800 });
    expect(getComputedStyle(el).height).to.equal('72px');
    expect(getComputedStyle(el.querySelector('aside')).visibility).to.equal('hidden');
  });

  it('keeps --feds-promo-bar-height and header top when promo-resolved is added', async () => {
    const el = setup('promo-bar promo-placeholder');
    init(el);
    const header = document.querySelector('header.global-navigation');
    const snapshot = () => [
      getComputedStyle(document.documentElement).getPropertyValue('--feds-promo-bar-height'),
      getComputedStyle(header).top,
    ];
    const check = async (width, height) => {
      el.classList.remove('promo-resolved');
      await setViewport({ width, height: 800 });
      const before = snapshot();
      el.classList.add('promo-resolved');
      expect(snapshot()).to.deep.equal(before);
      expect(before[0].trim()).to.equal(height);
    };
    await check(375, '112px');
    await check(1280, '72px');
  });

  it('collapses when a mas-field settles without a promotion', async () => {
    const el = setup('promo-bar promo-placeholder');
    el.append(document.createElement('mas-field'));
    init(el);
    el.querySelector('mas-field').dispatchEvent(new CustomEvent('mas:ready', { bubbles: true }));
    await new Promise((r) => { setTimeout(r, 0); });
    expect(el.classList.contains('promo-collapsed')).to.be.true;
    expect(getComputedStyle(el).display).to.equal('none');
    expect(getComputedStyle(document.documentElement).getPropertyValue('--feds-promo-bar-height').trim()).to.equal('');
  });

  it('does not collapse when promo-resolved is added before the deferred check', async () => {
    const el = setup('promo-bar promo-placeholder');
    el.append(document.createElement('mas-field'));
    init(el);
    el.querySelector('mas-field').dispatchEvent(new CustomEvent('mas:ready', { bubbles: true }));
    el.classList.add('promo-resolved');
    await new Promise((r) => { setTimeout(r, 0); });
    expect(el.classList.contains('promo-collapsed')).to.be.false;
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
