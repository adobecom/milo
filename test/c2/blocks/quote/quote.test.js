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

  it('keeps an emphasised sentence and the links inside it', () => {
    const el = makeBlock('<em>Want a deeper look? Get the <a href="https://example.com/checker">checker</a>. Or <a href="#talk-to-our-team">talk to our team</a> for more.</em>');
    init(el);

    const quote = el.querySelector('blockquote.quote-copy > p');
    expect(quote.textContent).to.equal('Want a deeper look? Get the checker. Or talk to our team for more.');
    expect([...quote.querySelectorAll(':scope > em > a')].map((a) => a.getAttribute('href')))
      .to.deep.equal(['https://example.com/checker', '#talk-to-our-team']);
    expect(el.querySelector('.con-button')).to.not.exist;
  });

  it('keeps links that share an attribution line with text', () => {
    const el = makeBlock('<p>Quote.</p><p><strong>Ana Lee, <a href="https://example.com/co">Example Co</a></strong></p><p>Lead at <a href="https://example.com/team"><strong>Example</strong></a></p>');
    init(el);

    expect(el.querySelector('.quote-name').textContent).to.equal('Ana Lee, Example Co');
    expect(el.querySelector('.quote-role').textContent).to.equal('Lead at Example');
    expect(el.querySelector('.con-button')).to.not.exist;
  });

  it('still makes a button of a line that is only an emphasised link', () => {
    const el = makeBlock('<p>Quote.</p><p><em><a href="https://example.com/story">Read the story</a></em></p>');
    init(el);

    expect(el.querySelector('.quote-name > a.con-button').textContent).to.equal('Read the story');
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
