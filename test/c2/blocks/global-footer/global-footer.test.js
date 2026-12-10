import { expect } from '@esm-bundle/chai';
import { readFile, setViewport } from '@web/test-runner-commands';
import sinon from 'sinon';
import { notifyTargetReady, setConfig } from '../../../../libs/utils/utils.js';

const copyright = `<p><em>Adobe. All rights reserved.</em> /
  <a href="https://www.adobe.com/privacy.html">Privacy</a> /
  <a href="https://www.adobe.com/privacy/opt-out.html#interest-based-ads">AdChoices</a></p>`;
const disclosure = `<div class="footer-disclosure">
  <div><div>Business details / Email: <a href="mailto:cskr@adobe.com">cskr@adobe.com</a></div></div>
  <div><div>Domestic representative information</div></div>
</div>`;

describe('C2 footer disclosure', () => {
  let initFooter;
  let footer;
  let fragment;
  let stylesheet;
  let viewport;

  before(async () => {
    notifyTargetReady();
    setConfig({ codeRoot: '/libs', locales: { '': { ietf: 'en-US' } } });
    ({ default: initFooter } = await import('../../../../libs/c2/blocks/global-footer/global-footer.js'));
    viewport = { width: window.innerWidth, height: window.innerHeight };
    stylesheet = document.createElement('style');
    stylesheet.textContent = await readFile({ path: '../../../../libs/c2/blocks/global-footer/global-footer.css' });
    document.head.append(stylesheet);
  });

  after(async () => {
    stylesheet.remove();
    await setViewport(viewport);
  });

  beforeEach(() => {
    fragment = `<div>${copyright}</div>`;
    sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    sinon.stub(window, 'IntersectionObserver').returns({ observe() {}, disconnect() {} });
    sinon.stub(window, 'fetch').callsFake(async (url) => {
      if (url.endsWith('/footer.plain.html')) {
        return new Response('<div><p><a href="/fragments/footer-copyright#_inline">Copyright fragment</a></p></div>');
      }
      if (url.includes('/fragments/footer-copyright.plain.html')) return new Response(fragment);
      if (url.includes('/placeholders')) {
        return new Response(JSON.stringify({ data: [] }), { headers: { 'Content-Type': 'application/json' } });
      }
      if (url.endsWith('/icons.svg')) return new Response('<svg></svg>');
      throw new Error(`Unexpected fetch: ${url}`);
    });
    document.body.innerHTML = '<footer class="global-footer"></footer>';
    footer = initFooter(document.querySelector('footer'));
  });

  afterEach(() => {
    footer.destroy();
    sinon.restore();
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('dir');
  });

  it('leaves the English copyright and controls structure unchanged without a disclosure block', async () => {
    await footer.decorateContent();

    expect(document.querySelector('.feds-footer-disclosure')).to.not.exist;
    const wrapper = document.querySelector('.feds-footer-wrapper');
    expect([...wrapper.children].map((element) => element.className))
      .to.deep.equal(['feds-footer-options caption']);
    const legal = wrapper.querySelector('.feds-footer-legalWrapper');
    expect(legal.children.length).to.equal(1);
    expect(legal.firstElementChild.tagName).to.equal('UL');
    expect(legal.querySelectorAll('.feds-footer-privacy-listitem').length).to.equal(3);
    expect(legal.querySelector('.feds-footer-copyright').textContent)
      .to.equal(`© ${new Date().getFullYear()} Adobe Inc. Adobe. All rights reserved.`);
  });

  it('does not migrate existing disclosure paragraphs unless authors opt in', async () => {
    fragment = `<div>${copyright}
      <p><em>Legacy business details / Email: <a href="mailto:cskr@adobe.com">cskr@adobe.com</a></em><br>
      <em>Legacy representative information</em></p></div>`;
    await footer.decorateContent();

    expect(document.querySelector('.feds-footer-disclosure')).to.not.exist;
    const legacy = document.querySelector('p.feds-footer-privacySection');
    expect(legacy.closest('.feds-footer-legalWrapper')).to.exist;
    expect(legacy.querySelectorAll('em').length).to.equal(2);
    expect(legacy.querySelector('li > a[href="mailto:cskr@adobe.com"]')).to.exist;
  });

  it('extracts the opted-in block from an inline copyright fragment before legal decoration', async () => {
    fragment = `<div>${copyright}${disclosure}</div>`;
    await footer.decorateContent();

    const result = document.querySelector('.feds-footer-disclosure');
    expect(result.previousElementSibling.className).to.equal('feds-footer-options caption');
    expect(result.parentElement.classList.contains('feds-footer-wrapper')).to.equal(true);
    expect(result.querySelectorAll(':scope > p').length).to.equal(2);
    expect(result.lastElementChild.textContent).to.equal('Domestic representative information');
    expect(result.querySelector('a').getAttribute('href')).to.equal('mailto:cskr@adobe.com');
    expect(result.querySelector('li, .feds-footer-privacySection, .feds-footer-privacyLink')).to.not.exist;
    expect(document.querySelector('.feds-footer-legalWrapper').children.length).to.equal(1);
    expect(document.querySelector('.footer-disclosure')).to.not.exist;
  });

  it('keeps authored paragraphs and inline formatting without treating emphasis as copyright', async () => {
    fragment = `<div>${disclosure.replace(
      '<div><div>Domestic representative information</div></div>',
      '<div><div><p><em>Representative</em> information</p><p>Another paragraph</p></div></div>',
    )}${copyright}</div>`;
    await footer.decorateContent();

    const result = document.querySelector('.feds-footer-disclosure');
    expect(result.querySelectorAll(':scope > p').length).to.equal(3);
    expect(result.querySelector('em').textContent).to.equal('Representative');
    expect(result.querySelector('p p')).to.not.exist;
    expect(document.querySelector('.feds-footer-copyright').textContent)
      .to.include('Adobe. All rights reserved.');
  });

  it('uses the mobile disclosure gap for container-controlled mobile layouts on wide screens', async () => {
    await setViewport({ width: 1280, height: 900 });
    fragment = `<div>${copyright}${disclosure}</div>`;
    const block = document.querySelector('footer');
    block.classList.add('mobile');
    block.style.setProperty('--s2a-spacing-sm', '12px');
    await footer.decorateContent();

    const result = document.querySelector('.feds-footer-disclosure');
    const options = document.querySelector('.feds-footer-options');
    expect(getComputedStyle(result).marginTop).to.equal('12px');
    expect(result.getBoundingClientRect().top - options.getBoundingClientRect().bottom)
      .to.be.closeTo(12, 1);
    expect(result.getBoundingClientRect().width)
      .to.be.closeTo(result.parentElement.getBoundingClientRect().width, 1);
  });

  it('keeps the desktop disclosure within a container narrower than 925px', async () => {
    await setViewport({ width: 1280, height: 900 });
    fragment = `<div>${copyright}${disclosure}</div>`;
    await footer.decorateContent();

    const result = document.querySelector('.feds-footer-disclosure');
    result.parentElement.style.width = '800px';
    expect(result.getBoundingClientRect().width).to.be.closeTo(800, 1);
    expect(result.scrollWidth).to.be.at.most(result.clientWidth);
  });

  ['ltr', 'rtl'].forEach((direction) => {
    [375, 767, 768, 1023, 1024, 1280, 1920].forEach((width) => {
      it(`keeps disclosure flow and wrapping correct in ${direction} at ${width}px`, async () => {
        await setViewport({ width, height: 900 });
        document.documentElement.dir = direction;
        const representative = direction === 'rtl'
          ? '\u0645\u0639\u0644\u0648\u0645\u0627\u062a \u0627\u0644\u0634\u0631\u0643\u0629'
          : 'Domestic representative information';
        const content = disclosure
          .replace('Business details', 'Business'.repeat(100))
          .replace('Domestic representative information', representative);
        fragment = `<div>${copyright}${content}</div>`;
        const block = document.querySelector('footer');
        block.style.cssText = '--s2a-spacing-lg: 24px; --s2a-color-transparent-white-64: #aaa; --s2a-color-gray-25: #fff';
        block.style.setProperty('--s2a-spacing-sm', '12px');
        block.style.setProperty('--s2a-spacing-md', '16px');
        block.style.setProperty('--s2a-spacing-2xl', '48px');
        block.classList.toggle('mobile', width < 767);
        await footer.decorateContent();

        const result = document.querySelector('.feds-footer-disclosure');
        const options = document.querySelector('.feds-footer-options');
        const paragraph = result.querySelector('p');
        expect(getComputedStyle(paragraph).display).to.equal('block');
        expect(getComputedStyle(result).direction).to.equal(direction);
        expect(getComputedStyle(result).textAlign).to.equal('start');
        expect(getComputedStyle(result).overflowWrap).to.equal('anywhere');
        const { rowGap } = getComputedStyle(result.parentElement);
        const expectedMargin = width < 1024 ? 12 : 0;
        const expectedGap = (rowGap === 'normal' ? 0 : Number.parseFloat(rowGap)) + expectedMargin;
        expect(getComputedStyle(result).marginTop).to.equal(`${expectedMargin}px`);
        expect(result.getBoundingClientRect().top - options.getBoundingClientRect().bottom)
          .to.be.closeTo(expectedGap, 1);
        const containerWidth = result.parentElement.getBoundingClientRect().width;
        const expectedWidth = width < 1024 ? containerWidth : Math.min(925, containerWidth);
        expect(result.getBoundingClientRect().width).to.be.closeTo(expectedWidth, 1);
        expect(result.scrollWidth).to.be.at.most(result.clientWidth);

        const lastParagraph = result.lastElementChild;
        const text = document.createRange();
        text.selectNodeContents(lastParagraph);
        const edge = direction === 'rtl' ? 'right' : 'left';
        expect(result.getBoundingClientRect()[edge])
          .to.be.closeTo(result.parentElement.getBoundingClientRect()[edge], 1);
        expect(text.getBoundingClientRect()[edge])
          .to.be.closeTo(lastParagraph.getBoundingClientRect()[edge], 1);
        expect(result.querySelector('a').textContent).to.equal('cskr@adobe.com');
        expect(result.querySelector('a').tabIndex).to.equal(0);
      });
    });
  });
});
