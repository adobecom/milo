import { expect } from '@esm-bundle/chai';
import { setConfig } from '../../../../libs/utils/utils.js';
import init from '../../../../libs/c2/blocks/quote/quote.js';

setConfig({});

const OPEN = '\u201C';
const CLOSE = '\u201D';

function makeBlock(cellHTML) {
  const el = document.createElement('div');
  el.className = 'quote';
  el.innerHTML = `<div><div>${cellHTML}</div></div>`;
  document.body.append(el);
  return el;
}

describe('quote', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('decorates a cell whose one paragraph arrives as bare text', () => {
    const el = makeBlock(`${OPEN}Bare text quote.${CLOSE}`);
    init(el);

    const quote = el.querySelector(':scope > figure.foreground > blockquote.quote-copy > p');
    expect(quote).to.exist;
    expect(quote.getAttribute('role')).to.equal('paragraph');
    expect(quote.querySelector(':scope > .hang-opening-quote').textContent).to.equal(OPEN);
    expect(quote.textContent).to.equal(`${OPEN}Bare text quote.${CLOSE}`);
    expect(el.querySelector(':scope > figure > .quote-frame')).to.exist;
    expect(el.querySelector('figcaption')).to.not.exist;
  });

  it('keeps the inline markup of a bare text cell', () => {
    const el = makeBlock('A <strong>bold</strong> claim.');
    init(el);

    const quote = el.querySelector('blockquote.quote-copy > p');
    expect(quote.querySelector(':scope > strong').textContent).to.equal('bold');
    expect(quote.textContent).to.equal('A bold claim.');
  });

  it('decorates a wrapped quote and its attribution as before', () => {
    const el = makeBlock('<p>Wrapped quote.</p><p>Name</p><p>Role</p>');
    init(el);

    expect(el.querySelector('blockquote.quote-copy > p').textContent).to.equal('Wrapped quote.');
    expect(el.querySelectorAll('blockquote.quote-copy > *')).to.have.length(1);
    const caption = el.querySelector(':scope > figure > figcaption.quote-attribution');
    expect(caption.querySelector(':scope > .quote-name').textContent).to.equal('Name');
    expect(caption.querySelector(':scope > .quote-role').textContent).to.equal('Role');
  });

  it('leaves an empty cell alone', () => {
    const el = makeBlock('  ');
    init(el);

    expect(el.querySelector('figure')).to.not.exist;
    expect(el.querySelector(':scope > div > div p')).to.not.exist;
  });
});
