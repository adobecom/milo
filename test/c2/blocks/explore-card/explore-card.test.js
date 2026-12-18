import { expect } from 'chai';
import sinon from 'sinon';

const { default: init } = await import('../../../../libs/c2/blocks/explore-card/explore-card.js');

const MAS_CTA = '<p><mas-field><a is="checkout-link" class="con-button blue button-md" href="/checkout">Buy now</a></mas-field></p>';

const buildCard = (cta) => {
  const el = document.createElement('div');
  el.className = 'explore-card dark show-button';
  el.innerHTML = `
    <div>
      <div><h2>Looking for more?</h2><p>Copy</p>${cta}</div>
      <div></div>
    </div>`;
  document.body.append(el);
  init(el);
  return el;
};

describe('c2 explore-card CTA', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('keeps a mas-field checkout CTA as the real anchor inside a non-link container', () => {
    const el = buildCard(MAS_CTA);
    const container = el.querySelector('.explore-card-link-container');
    const cta = container.querySelector('a.con-button');
    expect(container.tagName).to.equal('DIV');
    expect(cta.getAttribute('is')).to.equal('checkout-link');
    expect(container.querySelector('a a')).to.be.null;
    expect(container.querySelector('span.con-button')).to.be.null;
  });

  it('forwards card clicks to the CTA once and does not double-fire on a direct CTA click', () => {
    const el = buildCard(MAS_CTA);
    const cta = el.querySelector('a.con-button');
    const onClick = sinon.spy((e) => e.preventDefault());
    cta.addEventListener('click', onClick);
    el.querySelector('h2').click();
    expect(onClick.callCount).to.equal(1);
    cta.click();
    expect(onClick.callCount).to.equal(2);
  });

  it('keeps the anchor container and span pill for a plain link', () => {
    const el = buildCard('<p><strong><a href="/plans">Buy now</a></strong></p>');
    const container = el.querySelector('.explore-card-link-container');
    expect(container.tagName).to.equal('A');
    expect(container.getAttribute('href')).to.contain('/plans');
    expect(container.querySelector('span.con-button')).to.exist;
  });
});
