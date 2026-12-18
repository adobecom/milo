import { expect } from '@esm-bundle/chai';
import { setViewport } from '@web/test-runner-commands';

document.head.innerHTML = '<meta name="foundation" content="c2">';
const { setConfig } = await import('../../../../libs/utils/utils.js');
const { default: init } = await import('../../../../libs/c2/blocks/quote/quote.js');

setConfig({});

const LOGO = '<p><picture><img src="" alt="Nestlé"></picture></p>';
const CTA = '<p><em><a href="https://www.adobe.com/">Read the story</a></em></p>';

function makeBlock(classes, extra = '') {
  const el = document.createElement('div');
  el.className = `quote ${classes}`.trim();
  el.innerHTML = `<div><div>
    ${extra.includes('logo') ? LOGO : ''}
    <h2>“Quote text”</h2>
    <p>Bart Simpson</p>
    <p>Creative Director</p>
    ${extra.includes('cta') ? CTA : ''}
  </div></div>`;
  document.body.append(el);
  init(el);
  return el;
}

describe('C2 quote', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('keeps the default structure', () => {
    const el = makeBlock('');
    const figure = el.querySelector(':scope > figure.foreground');
    expect(el.children.length).to.equal(1);
    expect(figure.querySelector('.quote-copy').textContent).to.include('Quote text');
    expect(figure.querySelector('.quote-name').textContent).to.equal('Bart Simpson');
    expect(figure.querySelector('.quote-role').textContent).to.equal('Creative Director');
    expect(figure.lastElementChild.classList.contains('quote-frame')).to.be.true;
  });

  it('drops a logo and CTA outside the condensed variant', () => {
    const el = makeBlock('', 'logo cta');
    expect(el.querySelector('.quote-logo, .quote-cta, picture, a')).to.be.null;
    expect(el.querySelector('.quote-name').textContent).to.equal('Bart Simpson');
  });

  it('places the logo before the figure and the CTA in the attribution when condensed', () => {
    const el = makeBlock('condensed', 'logo cta');
    expect(el.firstElementChild.classList.contains('quote-logo')).to.be.true;
    expect(el.querySelector('.quote-logo img').alt).to.equal('Nestlé');
    expect(el.querySelector('.quote-attribution > .quote-cta .con-button')).to.exist;
  });

  it('keeps the CTA when there is no attribution', () => {
    const el = document.createElement('div');
    el.className = 'quote condensed';
    el.innerHTML = `<div><div><h2>“Quote text”</h2>${CTA}</div></div>`;
    document.body.append(el);
    init(el);
    expect(el.querySelector('.quote-attribution > .quote-cta .con-button')).to.exist;
    expect(el.querySelector('.quote-name')).to.be.null;
  });

  describe('positions', () => {
    // [attribution column, CTA column]
    const columns = (el) => ['.quote-name', '.quote-cta']
      .map((sel) => getComputedStyle(el.querySelector(sel)).gridColumnStart);

    before(async () => {
      await setViewport({ width: 1440, height: 900 });
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = '/libs/c2/blocks/quote/quote.css';
      const loaded = new Promise((resolve) => { link.onload = resolve; });
      document.head.append(link);
      await loaded;
    });

    [
      ['condensed', ['3', '1']],
      ['condensed footer-left cta-center', ['1', '2']],
      ['condensed footer-center cta-right', ['2', '3']],
      ['condensed center-footer cta-right', ['2', '3']],
      ['condensed footer-right cta-right', ['3', '1']],
      ['condensed footer-center cta-center', ['3', '1']],
    ].forEach(([classes, expected]) => {
      it(`resolves ${classes}`, () => {
        expect(columns(makeBlock(classes, 'cta'))).to.deep.equal(expected);
      });
    });

    it('applies per-viewport position classes', () => {
      const content = `<h2>“Quote text”</h2><p>Bart Simpson</p>${CTA}`;
      const el = document.createElement('div');
      el.className = 'quote condensed';
      el.innerHTML = `
        <div><div>mobile-viewport</div></div>
        <div><div>${content}</div></div>
        <div><div>desktop-viewport (footer-left, cta-right)</div></div>
        <div><div>${content}</div></div>`;
      document.body.append(el);
      init(el);
      expect(columns(el)).to.deep.equal(['1', '3']);
    });

    it('positions the stacked attribution and CTA independently on mobile', async () => {
      await setViewport({ width: 375, height: 812 });
      const el = makeBlock('condensed footer-right cta-center', 'cta');
      expect(getComputedStyle(el.querySelector('.quote-name')).textAlign).to.equal('end');
      expect(getComputedStyle(el.querySelector('.quote-cta')).justifyContent).to.equal('center');
      await setViewport({ width: 1440, height: 900 });
    });
  });

  describe('inline content', () => {
    const render = (classes, html) => {
      const el = document.createElement('div');
      el.className = `quote ${classes}`.trim();
      el.innerHTML = `<div><div>${html}</div></div>`;
      document.body.append(el);
      init(el);
      return el;
    };

    it('keeps an inline link in a curly-quoted quote', () => {
      const el = render('', '<h2>“We use <a href="https://www.adobe.com/">AEM</a> daily.”</h2><p>Ana</p>');
      const link = el.querySelector('.quote-copy a');
      expect(link.textContent).to.equal('AEM');
      expect(link.classList.contains('con-button')).to.be.false;
    });

    it('keeps the quote, role and CTA apart when they contain links', () => {
      const el = render('condensed', `
        <h2><em>“Text <strong><a href="https://www.adobe.com/">link</a></strong>.”</em></h2>
        <p>Ana</p>
        <p>Lead at <a href="https://www.adobe.com/">Example</a></p>
        <p><strong><a href="https://www.adobe.com/">Read</a></strong></p>`);
      expect(el.querySelector('.quote-copy em > .hang-opening-quote')).to.exist;
      expect(el.querySelector('.quote-copy em strong > a:not(.con-button)')).to.exist;
      expect(el.querySelector('.quote-name').textContent).to.equal('Ana');
      expect(el.querySelector('.quote-role a:not(.con-button)').textContent).to.equal('Example');
      expect(el.querySelector('.quote-cta .con-button').textContent).to.equal('Read');
    });

    it('applies the authored heading size to a quote with links', () => {
      const el = render('heading-3', '<h2>“Text <strong><a href="https://www.adobe.com/">link</a></strong>.”</h2><p>Ana</p>');
      expect(el.querySelector('.quote-copy h2').className).to.equal('heading-3');
      expect(el.querySelector('.quote-copy a.con-button')).to.be.null;
    });
  });
});
