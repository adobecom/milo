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

const setup = (cls = 'promo-bar', { bare = false } = {}) => {
  const cta = bare ? '<a href="#">Go</a>' : '<a href="#" class="con-button outline">Go</a>';
  document.body.innerHTML = `<header class="global-navigation" style="position:sticky"></header>
    <main><div class="section"><div class="${cls}"><div><div><p>Promo</p></div><div>${cta}</div></div></div><div class="router-marquee"></div></div></main>`;
  return document.querySelector('.promo-bar');
};

const channel = (v) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (css) => {
  const [r, g, b] = css.match(/[\d.]+/g).slice(0, 3).map(Number);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

let headBefore;

describe('promo-bar', () => {
  beforeEach(() => {
    headBefore = new Set(document.head.children);
  });

  afterEach(() => {
    document.body.innerHTML = '';
    [...document.head.children].forEach((n) => { if (!headBefore.has(n)) n.remove(); });
    document.documentElement.removeAttribute('dir');
  });

  it('wraps children once into an aside', () => {
    const el = setup();
    const a = el.querySelector('a');
    init(el);
    init(el);
    const asides = el.querySelectorAll(':scope > aside');
    expect(asides.length).to.equal(1);
    expect(asides[0].hasAttribute('role')).to.be.false;
    expect(asides[0].getAttribute('aria-label')).to.equal('Promotion');
    expect(asides[0].contains(a)).to.be.true;
    expect([...asides[0].children].some((c) => c.nodeName === 'DIV')).to.be.false;
  });

  it('lays out as a row on desktop and a column on mobile', async () => {
    const el = setup('promo-bar promo-resolved');
    init(el);
    const aside = el.querySelector('aside');
    await setViewport({ width: 1280, height: 800 });
    let cs = getComputedStyle(aside);
    expect(cs.flexDirection).to.equal('row');
    expect(cs.gap).to.equal('16px');
    const copy = aside.querySelector('p').getBoundingClientRect();
    const cta = aside.querySelector('a').getBoundingClientRect();
    expect(copy.top < cta.bottom && cta.top < copy.bottom).to.be.true;
    await setViewport({ width: 375, height: 800 });
    cs = getComputedStyle(aside);
    expect(cs.flexDirection).to.equal('column');
    expect(cs.gap).to.equal('8px');
  });

  it('keeps a readable CTA on a dark bar with the global stylesheet', async () => {
    await new Promise((resolve) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = new URL('../../../libs/c2/styles/styles.css', import.meta.url).href;
      link.onload = resolve;
      link.onerror = resolve;
      document.head.append(link);
    });
    const el = setup('promo-bar dark promo-placeholder promo-resolved');
    init(el);
    const cs = getComputedStyle(el.querySelector('a'));
    expect(cs.color).to.not.equal(cs.backgroundColor);
    expect(contrast(cs.color, cs.backgroundColor)).to.be.at.least(4.5);
  });

  it('localizes the aria-label from placeholders', async () => {
    setConfig({ codeRoot: '/libs', placeholders: { promotion: 'Promoción' } });
    const el = setup();
    init(el);
    const aside = el.querySelector('aside');
    const start = Date.now();
    while (aside.getAttribute('aria-label') !== 'Promoción' && Date.now() - start < 3000) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise((r) => { setTimeout(r, 25); });
    }
    expect(aside.getAttribute('aria-label')).to.equal('Promoción');
  });

  it('keeps the fallback aria-label without a placeholder', async () => {
    setConfig({ codeRoot: '/libs', placeholders: {} });
    const el = setup();
    init(el);
    await new Promise((r) => { setTimeout(r, 200); });
    expect(el.querySelector('aside').getAttribute('aria-label')).to.equal('Promotion');
  });

  it('rounds the hero corners and paints a dark section behind a dark bar', () => {
    const el = setup('promo-bar dark promo-resolved');
    init(el);
    const hero = document.querySelector('.router-marquee');
    const cs = getComputedStyle(hero);
    expect(cs.borderStartStartRadius).to.equal('16px');
    expect(cs.borderStartEndRadius).to.equal('16px');
    expect(getComputedStyle(document.querySelector('.section')).backgroundColor)
      .to.equal(getComputedStyle(el).backgroundColor);
  });

  it('tints the shimmer per theme and reverses it under rtl', () => {
    const el = setup('promo-bar promo-resolved');
    init(el);
    const light = getComputedStyle(el, '::after').backgroundImage;
    el.classList.add('dark');
    const dark = getComputedStyle(el, '::after').backgroundImage;
    expect(light).to.not.equal(dark);
    document.documentElement.setAttribute('dir', 'rtl');
    expect(getComputedStyle(el).getPropertyValue('--promo-bar-shimmer-dir').trim()).to.equal('-1');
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
