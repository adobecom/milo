import { expect } from '@esm-bundle/chai';
import { setViewport } from '@web/test-runner-commands';
import { setConfig } from '../../../../libs/utils/utils.js';
import init from '../../../../libs/c2/blocks/bento-hero/bento-hero.js';

setConfig({});

const picture = (src = 'media.png') => `<picture><img src="${src}" alt=""></picture>`;
const text = (heading) => `<h3>${heading}</h3><p>Body copy.</p>`;

// Card rows: text + background (upper) / media (lower), as authored in DA.
const cardRows = (heading, bg = '#346beb') => `
  <div><div>${text(heading)}</div><div>${bg}</div></div>
  <div><div>${picture()}</div></div>`;

function makeBlock(innerHTML, classes = []) {
  const el = document.createElement('div');
  el.classList.add('bento-hero', ...classes);
  el.innerHTML = innerHTML;
  document.body.append(el);
  return el;
}

const headings = (el) => [...el.querySelectorAll('.card h3')].map((h) => h.textContent);

describe('bento-hero', () => {
  before(async () => { await setViewport({ width: 1200, height: 800 }); });
  afterEach(() => { document.body.innerHTML = ''; });

  it('builds two cards from rows 1-2 and 3+, with background and media', () => {
    const el = makeBlock(`${cardRows('First')}${cardRows('Second', '#42f5a7')}`);
    init(el);

    const cards = el.querySelectorAll(':scope > .card');
    expect(cards.length).to.equal(2);
    cards.forEach((card) => {
      expect(card.querySelector(':scope > .foreground h3.heading-5')).to.exist;
      expect(card.querySelector(':scope > .media picture')).to.exist;
      expect(card.classList.contains('has-background')).to.be.true;
      expect(card.querySelector(':scope > .background')).to.exist;
    });
    expect(headings(el)).to.deep.equal(['First', 'Second']);
  });

  it('starts a card at each row with a text cell (1-row card + 2-row card)', () => {
    const el = makeBlock(`
      <div><div>${text('First')}</div><div>${picture('first.png')}</div></div>
      ${cardRows('Second', '#42f5a7')}`);
    init(el);

    const [first, second] = el.querySelectorAll(':scope > .card');
    expect(headings(el)).to.deep.equal(['First', 'Second']);
    expect(first.querySelector('.media img[src="first.png"]')).to.exist;
    expect(first.querySelector('.background')).to.be.null;
    expect(second.querySelector('.media picture')).to.exist;
    expect(second.querySelector(':scope > .background').style.backgroundColor).to.equal('rgb(66, 245, 167)');
  });

  it('keeps a row with an empty, unmerged text cell in the card above', () => {
    const unmergedRows = (heading, bg) => `
      <div><div>${text(heading)}</div><div>${bg}</div></div>
      <div><div></div><div>${picture(`${heading}.png`)}</div></div>`;
    const el = makeBlock(`${unmergedRows('First', '#346beb')}${unmergedRows('Second', '#42f5a7')}`);
    init(el);

    const [first, second] = el.querySelectorAll(':scope > .card');
    expect(headings(el)).to.deep.equal(['First', 'Second']);
    expect(first.querySelector('.media img[src="First.png"]')).to.exist;
    expect(first.classList.contains('has-background')).to.be.true;
    expect(second.querySelector('.media img[src="Second.png"]')).to.exist;
    expect(second.classList.contains('has-background')).to.be.true;
  });

  it('shows at most two cards and logs a warning for the rest', () => {
    const log = [];
    const { lana } = window;
    window.lana = { log: (msg) => log.push(msg) };
    const el = makeBlock(`${cardRows('First')}${cardRows('Second')}${cardRows('Third')}`);
    init(el);
    window.lana = lana;

    expect(headings(el)).to.deep.equal(['First', 'Second']);
    expect(log.some((msg) => msg.includes('3 cards'))).to.be.true;
  });

  it('builds one card per row when there are only two rows', () => {
    const el = makeBlock(`
      <div><div>${text('First')}</div><div>${picture()}</div></div>
      <div><div>${text('Second')}</div><div>${picture()}</div></div>`);
    init(el);

    const cards = el.querySelectorAll(':scope > .card');
    expect(cards.length).to.equal(2);
    cards.forEach((card) => {
      expect(card.querySelector('.media picture')).to.exist;
      expect(card.classList.contains('has-background')).to.be.false;
    });
  });

  it('turns a colour-only cell into a coloured background and ignores invalid colours', () => {
    const el = makeBlock(`${cardRows('First', '#346beb')}${cardRows('Second', 'not-a-colour')}`);
    init(el);

    const [first, second] = el.querySelectorAll('.card');
    const bg = first.querySelector(':scope > .background');
    expect(bg.style.backgroundColor).to.equal('rgb(52, 107, 235)');
    expect(first.style.background).to.equal('');
    expect(second.querySelector('.background')).to.be.null;
    expect(second.classList.contains('has-background')).to.be.false;
  });

  it('keeps an image background cell as the card background', () => {
    const el = makeBlock(`${cardRows('First', picture('bg.png'))}${cardRows('Second')}`);
    init(el);

    const bg = el.querySelector('.card > .background');
    expect(bg.querySelector('img[src="bg.png"]')).to.exist;
  });

  it('decorates eyebrows, list icons and standalone links', () => {
    const el = makeBlock(`
      <div><div>
        <p>${picture('/federal/assets/svgs/app-icon.svg')} Product</p>
        <p>Eyebrow</p>
        <h3>Heading</h3>
        <ul>
          <li><p>${picture('/icons/checkmark.svg')}</p><p>With icon</p></li>
          <li><p>Without icon</p></li>
        </ul>
        <p><a href="https://www.adobe.com/">Learn more</a></p>
        <p>Inline <a href="https://www.adobe.com/">link</a> in text</p>
      </div><div>${picture()}</div></div>
      <div><div>${text('Second')}</div><div>${picture()}</div></div>`);
    init(el);

    const fg = el.querySelector('.card .foreground');
    const [lockup, eyebrow] = fg.querySelectorAll('.eyebrow');
    expect(lockup.classList.contains('eyebrow-lockup')).to.be.true;
    expect(lockup.querySelector('picture.eyebrow-icon')).to.exist;
    expect(eyebrow.classList.contains('eyebrow-lockup')).to.be.false;

    const items = fg.querySelectorAll('li');
    expect(items[0].classList.contains('icon-list-item')).to.be.true;
    expect(items[0].querySelector('p.list-icon')).to.exist;
    expect(items[1].classList.contains('icon-list-item')).to.be.false;

    const links = fg.querySelectorAll('a');
    expect(links[0].classList.contains('standalone-link')).to.be.true;
    expect(links[0].parentElement.classList.contains('label')).to.be.true;
    expect(links[1].classList.contains('standalone-link')).to.be.false;
  });

  it('applies position text to the media and removes it', () => {
    const el = makeBlock(`
      <div><div>${text('First')}</div><div><p>${picture()}</p><p>left top</p></div></div>
      <div><div>${text('Second')}</div><div><p>${picture()}</p><p>#ff0000</p></div></div>`);
    init(el);

    const [first, second] = el.querySelectorAll('.card .media');
    expect(first.querySelector('img').style.objectPosition).to.equal('left top');
    expect(first.textContent.trim()).to.equal('');
    expect(first.querySelector(':scope > picture')).to.exist;
    expect(second.querySelector('img').style.objectPosition).to.equal('');
    expect(second.textContent).to.contain('#ff0000');
  });

  it('adds first-card-* / second-card-* classes to that card only', () => {
    const el = makeBlock(`${cardRows('First')}${cardRows('Second')}`, ['first-card-overlay', 'second-card-dark']);
    init(el);

    const [first, second] = el.querySelectorAll('.card');
    expect(first.classList.contains('overlay')).to.be.true;
    expect(first.classList.contains('dark')).to.be.false;
    expect(second.classList.contains('dark')).to.be.true;
    expect(second.classList.contains('overlay')).to.be.false;
  });

  it('moves block dark to the cards and keeps a light card light', () => {
    const el = makeBlock(`${cardRows('First')}${cardRows('Second')}`, ['dark', 'second-card-light']);
    init(el);

    const [first, second] = el.querySelectorAll('.card');
    expect(el.classList.contains('dark')).to.be.false;
    expect(first.classList.contains('dark')).to.be.true;
    expect(second.classList.contains('dark')).to.be.false;
    expect(second.classList.contains('light')).to.be.false;
  });

  describe('viewport content', () => {
    const viewportBlock = (classes = []) => makeBlock(`
      <div><div>mobile-viewport</div></div>
      ${cardRows('Mobile 1')}${cardRows('Mobile 2')}
      <div><div>tablet-viewport (second-card-dark)</div></div>
      ${cardRows('Tablet 1')}${cardRows('Tablet 2')}`, classes);

    after(async () => { await setViewport({ width: 1200, height: 800 }); });

    [
      { width: 500, expected: 'Mobile', dark: false },
      { width: 900, expected: 'Mobile', dark: false },
      { width: 1100, expected: 'Tablet', dark: true },
    ].forEach(({ width, expected, dark }) => {
      it(`shows ${expected.toLowerCase()} content at ${width}px`, async () => {
        await setViewport({ width, height: 800 });
        const el = viewportBlock();
        init(el);

        expect(headings(el)).to.deep.equal([`${expected} 1`, `${expected} 2`]);
        expect(el.querySelectorAll(':scope > .card')[1].classList.contains('dark')).to.equal(dark);
      });
    });

    it('shows tablet content at 768-1023px with ignore-portrait', async () => {
      await setViewport({ width: 900, height: 800 });
      const el = viewportBlock(['ignore-portrait']);
      init(el);

      expect(headings(el)).to.deep.equal(['Tablet 1', 'Tablet 2']);
    });

    it('switches content when the viewport changes', async () => {
      await setViewport({ width: 900, height: 800 });
      const el = viewportBlock();
      init(el);
      expect(headings(el)).to.deep.equal(['Mobile 1', 'Mobile 2']);

      await setViewport({ width: 1100, height: 800 });
      await new Promise((resolve) => { setTimeout(resolve, 50); });
      expect(headings(el)).to.deep.equal(['Tablet 1', 'Tablet 2']);
    });
  });
});
