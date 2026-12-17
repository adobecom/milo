import { expect } from '@esm-bundle/chai';
import init from '../../../libs/c2/blocks/simple-marquee/simple-marquee.js';

const CTAS = '<p><strong><a href="https://www.adobe.com/free-trial">Free trial</a></strong> <em><a href="https://www.adobe.com/plans">See plans</a></em></p>';
const PRICING = `<p><span is="inline-price" data-wcs-osi="osi-1">US$19.99/mo</span> for Acrobat Pro</p>
  <p>Both annual, billed monthly plans.</p>
  <p>Fee applies up to half your remaining annual commitment.</p>`;

const buildBlock = (content, widget, bg) => {
  const bgCell = bg === undefined ? '' : `<div>${bg}</div>`;
  const widgetRow = widget === undefined ? '' : `<div><div>${widget}</div></div>`;
  document.body.innerHTML = `<main><div class="section"><div class="simple-marquee"><div><div>${content}</div>${bgCell}</div>${widgetRow}</div></div></main>`;
  return document.querySelector('.simple-marquee');
};

describe('Simple Marquee', () => {
  it('decorates eyebrow, title, body and groups pricing into the widget', async () => {
    const block = buildBlock('<p>Eyebrow</p><h1>Title</h1><p>Body copy</p>', `${PRICING}${CTAS}`);
    await init(block);

    const copy = block.querySelector('.simple-marquee-foreground > .simple-marquee-copy');
    expect(copy.querySelector('p.eyebrow').textContent).to.equal('Eyebrow');
    expect(copy.querySelector('h1').classList.contains('simple-marquee-title')).to.be.true;
    expect(copy.querySelectorAll('.simple-marquee-body')).to.have.length(1);

    const widget = block.querySelector('.simple-marquee-foreground > .simple-marquee-widget');
    const [price, commitment, fee, actions] = widget.children;
    expect(price.matches('p.simple-marquee-price')).to.be.true;
    expect(price.textContent).to.contain('US$19.99');
    expect(commitment.matches('.simple-marquee-widget-text')).to.be.true;
    expect(fee.matches('.simple-marquee-widget-text:not(.body-md)')).to.be.true;
    expect(actions.classList.contains('action-area')).to.be.true;
    expect(actions.querySelectorAll('a.con-button')).to.have.length(2);
  });

  it('ignores empty lines at the start of the widget row', async () => {
    const block = buildBlock('<p>Eyebrow</p><h1>Title</h1><p>Body copy</p>', `<p></p><p><br></p>${PRICING}${CTAS}`);
    await init(block);

    const widget = block.querySelector('.simple-marquee-widget');
    expect(widget.firstElementChild.classList.contains('simple-marquee-price')).to.be.true;
    expect(widget.querySelectorAll('p:empty')).to.have.length(0);
  });

  it('styles every OST/MAS price line in authored order', async () => {
    const block = buildBlock('<h1>Title</h1>', `<p>Plain intro line</p>
      <mas-field field="prices"><span>US$9.99/mo</span></mas-field>
      <p>Annual, billed monthly</p>
      <p>Then <span is="inline-price">US$4.99/mo</span></p>${CTAS}`);
    await init(block);

    const [intro, mas, text, inline, actions] = block.querySelector('.simple-marquee-widget').children;
    expect(intro.matches('p.simple-marquee-widget-text')).to.be.true;
    expect(mas.matches('mas-field.simple-marquee-price')).to.be.true;
    expect(text.matches('.simple-marquee-widget-text')).to.be.true;
    expect(inline.matches('p.simple-marquee-price')).to.be.true;
    expect(actions.classList.contains('action-area')).to.be.true;
  });

  it('keeps unresolved OST/MAS price lines', async () => {
    const block = buildBlock('<h1>Title</h1>', `<p><span is="inline-price" data-wcs-osi="osi-1"></span></p>
      <p><mas-field field="prices"></mas-field></p>${CTAS}`);
    await init(block);

    const [inline, mas] = block.querySelector('.simple-marquee-widget').children;
    expect(inline.matches('p.simple-marquee-price')).to.be.true;
    expect(mas.matches('p.simple-marquee-price')).to.be.true;
  });

  it('keeps plain-text lines as details when no OST/MAS price is authored', async () => {
    const block = buildBlock('<h1>Title</h1>', `<p>US$19.99/mo</p><p>Annual</p>${CTAS}`);
    await init(block);

    expect(block.querySelector('.simple-marquee-price')).to.not.exist;
    expect(block.querySelectorAll('.simple-marquee-widget > .simple-marquee-widget-text')).to.have.length(2);
  });

  it('renders a product lockup and an eyebrow above the title as eyebrows', async () => {
    const icon = '<picture><img src="/test/blocks/split-hero/mocks/wide-media.svg" alt=""></picture>';
    const block = buildBlock(`<p>${icon} Acrobat Pro</p><p>Eyebrow</p><h1>Title</h1><p>Body ${icon}</p>`);
    await init(block);

    const [product, eyebrow] = block.querySelectorAll('.simple-marquee-copy > .eyebrow');
    expect(product.textContent.trim()).to.equal('Acrobat Pro');
    expect(product.querySelector('img')).to.exist;
    expect(product.className).to.not.contain('body-');
    expect(eyebrow.textContent).to.equal('Eyebrow');
    expect(block.querySelector('.simple-marquee-body').classList.contains('eyebrow')).to.be.false;
  });

  it('uses the first heading as the eyebrow when two headings are authored', async () => {
    const block = buildBlock('<h2>Eyebrow</h2><h1>Title</h1>', CTAS);
    await init(block);

    const eyebrow = block.querySelector('h2');
    expect(eyebrow.classList.contains('eyebrow')).to.be.true;
    expect(eyebrow.classList.contains('heading-1')).to.be.false;
    expect(block.querySelector('h1.simple-marquee-title.heading-1')).to.exist;
  });

  it('keeps only the CTAs in the widget when no price is authored', async () => {
    const block = buildBlock('<h1>Title</h1><p>Body copy</p>', CTAS);
    await init(block);

    const widget = block.querySelector('.simple-marquee-widget');
    expect(widget.children).to.have.length(1);
    expect(widget.firstElementChild.classList.contains('action-area')).to.be.true;
    expect(block.querySelector('.simple-marquee-price')).to.not.exist;
    expect(block.querySelector('.simple-marquee-body').textContent).to.equal('Body copy');
  });

  it('renders a color in the right column as a full-bleed background layer', async () => {
    const block = buildBlock('<h1>Title</h1>', CTAS, 'linear-gradient(180deg, #ede4ff 0%, #ffffff 100%)');
    await init(block);

    const bg = block.querySelector(':scope > .simple-marquee-background');
    expect(bg.style.background).to.contain('linear-gradient');
    expect(block.style.background).to.equal('');
    expect(block.firstElementChild).to.equal(bg);
  });

  it('renders an image in the right column as the background', async () => {
    const block = buildBlock('<h1>Title</h1>', CTAS, '<picture><img src="/test/blocks/split-hero/mocks/wide-media.svg" alt=""></picture>');
    await init(block);

    expect(block.querySelector(':scope > .simple-marquee-background picture img')).to.exist;
    expect(block.querySelector('.simple-marquee-foreground picture')).to.not.exist;
  });

  it('ignores an empty background cell', async () => {
    const block = buildBlock('<h1>Title</h1>', CTAS, '');
    await init(block);

    expect(block.querySelector('.simple-marquee-background')).to.not.exist;
    expect(block.children).to.have.length(1);
    expect(block.querySelector('.simple-marquee-copy h1')).to.exist;
    expect(block.querySelector('.simple-marquee-widget .action-area')).to.exist;
  });

  it('renders copy only when no widget row is authored', async () => {
    const block = buildBlock('<p>Eyebrow</p><h1>Title</h1><p>Body copy</p>');
    await init(block);

    expect(block.querySelector('.simple-marquee-widget')).to.not.exist;
    expect(block.querySelector('.simple-marquee-body').textContent).to.equal('Body copy');
  });
});
