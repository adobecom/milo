import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';

const STYLES = [
  '/libs/c2/styles/s2a-tokens.css',
  '/libs/templates/forge-blog-article/forge-blog-article.css',
  // On a page the blocks' stylesheets load after the template; the template must beat them.
  '/libs/c2/blocks/forge-blog-side-navigation/forge-blog-side-navigation.css',
  '/libs/c2/blocks/forge-blog-related-content/forge-blog-related-content.css',
  '/libs/c2/blocks/aside-c2/aside-c2.css',
];

const loadStyle = (href) => new Promise((resolve, reject) => {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  link.onload = resolve;
  link.onerror = () => reject(new Error(`${href} did not load`));
  document.head.append(link);
});

// A token's resolved color, so the checks follow the tokens rather than copy their values.
const tokenColor = (name) => {
  const probe = document.createElement('div');
  probe.style.color = `var(${name})`;
  document.querySelector('main').append(probe);
  const { color } = getComputedStyle(probe);
  probe.remove();
  return color;
};

const pick = (element, props, pseudo) => {
  const style = getComputedStyle(element, pseudo);
  return props.map((prop) => style[prop]);
};

describe('forge-blog-article rail and page end', () => {
  let viewport;

  before(async () => {
    viewport = { width: window.innerWidth, height: window.innerHeight };
    document.body.innerHTML = await readFile({ path: './mocks/rail-body.html' });
    for (const href of STYLES) await loadStyle(href);
  });

  afterEach(async () => {
    document.body.classList.remove('dark');
    await setViewport(viewport);
  });

  it('draws the jump box 16px under its label as a subtle card with a hairline edge and rows 12px apart', async () => {
    await setViewport({ width: 1440, height: 800 });
    const list = document.querySelector('.forge-blog-side-navigation nav > ul');
    expect(getComputedStyle(document.querySelector('.blog-side-navigation-panel > p')).marginBlockEnd).to.equal('16px');
    expect(pick(list, ['display', 'rowGap', 'padding', 'borderTopWidth', 'borderTopStyle', 'borderTopColor', 'borderTopLeftRadius', 'backgroundColor', 'boxShadow']))
      .to.deep.equal(['flex', '12px', '16px', '1px', 'solid', 'rgba(0, 0, 0, 0.08)', '12px', tokenColor('--s2a-color-background-subtle'), 'none']);
    document.body.classList.add('dark');
    expect(getComputedStyle(list).borderTopColor).to.equal('rgba(255, 255, 255, 0.08)');
  });

  it('sets the rows 14/18 in the content color, the current one bold with no fill or bar', async () => {
    await setViewport({ width: 1440, height: 800 });
    const [current, other] = document.querySelectorAll('.forge-blog-side-navigation nav > ul > li');
    const row = (item) => pick(item.querySelector('a'), ['fontWeight', 'fontSize', 'lineHeight', 'minHeight', 'paddingLeft', 'color']);
    const ink = tokenColor('--s2a-color-content-default');
    expect(row(current)).to.deep.equal(['700', '14px', '18px', '32px', '0px', ink]);
    expect(row(other)).to.deep.equal(['400', '14px', '18px', '32px', '0px', ink]);
    expect(pick(current, ['backgroundColor', 'boxShadow'])).to.deep.equal(['rgba(0, 0, 0, 0)', 'none']);
    // Rows without the toggle keep its column free, so every title wraps at one measure.
    expect(getComputedStyle(other.querySelector('a')).paddingRight).to.equal('32px');
    await setViewport({ width: 375, height: 800 });
    expect(pick(current, ['backgroundColor', 'boxShadow'])).to.deep.equal(['rgba(0, 0, 0, 0)', 'none']);
  });

  it('fills the open toggle with the inverse color and keeps the closed one light', async () => {
    await setViewport({ width: 1440, height: 800 });
    const toggle = document.querySelector('.blog-side-navigation-toggle');
    const look = () => pick(toggle, ['borderTopLeftRadius', 'backgroundColor', 'borderTopColor', 'color']);
    expect(look()).to.deep.equal(['6px', tokenColor('--s2a-color-background-inverse'), 'rgba(255, 255, 255, 0.24)', tokenColor('--s2a-color-content-inverse')]);
    toggle.setAttribute('aria-expanded', 'false');
    try {
      expect(look()).to.deep.equal(['6px', 'rgba(0, 0, 0, 0.04)', 'rgba(0, 0, 0, 0.08)', tokenColor('--s2a-color-content-default')]);
    } finally {
      toggle.setAttribute('aria-expanded', 'true');
    }
  });

  it('floats the phone bar as a glass card 8px in from the sides, 66px tall closed, its rows 8px apart open', async () => {
    const block = document.querySelector('.forge-blog-side-navigation');
    const nav = block.querySelector('nav');
    const toggle = nav.querySelector('.blog-side-navigation-toggle');
    const rows = [...nav.querySelectorAll(':scope > ul > li')];
    const offset = (element) => element.getBoundingClientRect().top
      - nav.getBoundingClientRect().top;
    const height = (element) => element.getBoundingClientRect().height;
    const weights = () => rows.filter((row) => !row.hidden)
      .map((row) => getComputedStyle(row.querySelector('a')).fontWeight);
    const shadow = 'rgba(0, 0, 0, 0.08) 0px 3px 6px 0px, rgba(0, 0, 0, 0.07) 0px 11px 11px 0px, '
      + 'rgba(0, 0, 0, 0.04) 0px 24px 14px 0px, rgba(0, 0, 0, 0.01) 0px 43px 17px 0px, rgba(0, 0, 0, 0) 0px 67px 19px 0px';
    const actual = {};
    const expected = {};
    nav.classList.add('is-floating');
    try {
      for (const width of [375, 1023]) {
        await setViewport({ width, height: 800 });
        const track = block.getBoundingClientRect();
        const card = nav.getBoundingClientRect();
        toggle.setAttribute('aria-expanded', 'false');
        rows.slice(1).forEach((row) => { row.hidden = true; });
        const closed = [height(nav), offset(toggle), ...weights()];
        toggle.setAttribute('aria-expanded', 'true');
        rows.forEach((row) => { row.hidden = false; });
        actual[width] = {
          inset: [card.left - track.left, track.right - card.right],
          look: pick(nav, ['padding', 'borderTopLeftRadius', 'borderBottomRightRadius', 'backgroundColor', 'backdropFilter', 'boxShadow', 'borderBottomStyle']),
          closed,
          open: [height(nav), getComputedStyle(nav.querySelector('ul')).rowGap, ...rows.map(height),
            offset(toggle) - offset(rows[0]), ...weights()],
        };
        // Open: 12 + 48 + 2 x (8 + 32) + 12.
        expected[width] = {
          inset: [8, 8],
          look: ['12px', '16px', '16px', tokenColor('--s2a-color-transparent-white-64'), 'blur(128px)', shadow, 'none'],
          closed: [66, 17, '700'],
          open: [152, '8px', 48, 32, 32, 8, '700', '400', '400'],
        };
      }
    } finally {
      nav.classList.remove('is-floating');
      toggle.setAttribute('aria-expanded', 'true');
      rows.forEach((row) => { row.hidden = false; });
    }
    expect(actual).to.deep.equal(expected);
  });

  it('sets the related cards 68px tall with a 60px image, an inside hairline and two 14/18 title lines, 40px below the jump box', async () => {
    await setViewport({ width: 1440, height: 800 });
    const related = document.querySelector('.forge-blog-related-content');
    const card = related.querySelector('.consonant-Card');
    const title = card.querySelector('.consonant-Card-title');
    expect([
      card.getBoundingClientRect().height,
      card.querySelector('.consonant-Card-header').getBoundingClientRect().width,
      ...pick(card, ['borderTopWidth', 'borderTopLeftRadius', 'backgroundColor', 'padding', 'columnGap']),
      ...pick(card, ['borderTopWidth', 'borderTopStyle', 'borderTopColor'], '::after'),
      getComputedStyle(card.querySelector('.consonant-Card-content')).padding,
      ...pick(title, ['fontWeight', 'fontSize', 'lineHeight', 'webkitLineClamp']),
      getComputedStyle(related).marginBlockStart,
    ]).to.deep.equal([68, 60, '0px', '12px', tokenColor('--s2a-color-background-subtle'), '0px 16px 0px 0px', '16px',
      '1px', 'solid', 'rgba(0, 0, 0, 0.08)', '0px', '400', '14px', '18px', '2', '40px']);
  });

  it('rounds the sheet into the dark Aside that follows the article, and only that one', async () => {
    const promo = document.querySelector('[data-footer-promo]');
    const aside = promo.querySelector('.aside-c2');
    for (const width of [375, 1440]) {
      await setViewport({ width, height: 800 });
      const [content, position, height, left, right, bottom, events] = pick(promo, ['content', 'position', 'height', 'left', 'right', 'bottom', 'pointerEvents'], '::before');
      expect([content, position, height, left, right, events], `at ${width}px`).to.deep.equal(['""', 'absolute', '32px', '0px', '0px', 'none']);
      // It sits on the promo's top edge, over the sheet's last 32px.
      expect(parseFloat(bottom)).to.be.closeTo(promo.getBoundingClientRect().height, 0.5);
      expect(getComputedStyle(promo, '::before').backgroundImage).to.match(/^radial-gradient\(.*radial-gradient\(/);
    }
    aside.classList.remove('dark');
    try {
      expect(getComputedStyle(promo, '::before').content).to.equal('none');
    } finally {
      aside.classList.add('dark');
    }
  });

  it('runs the closing Aside edge to edge in black on the page grid', async () => {
    const inner = document.querySelector('[data-footer-promo] .aside-c2 .inner');
    const black = 'rgb(0, 0, 0)';
    const actual = {};
    const expected = {};
    for (const [width, padding, start, end] of [
      [375, '64px 24px 0px', 'auto', 'auto'],
      [1023, '64px 24px 0px', 'auto', 'auto'],
      [1024, '80px 106px 0px', '1', 'span 5'],
      [1440, '128px 128px 0px', '2', 'span 4'],
      [1441, '128px 160px 0px', '2', 'span 4'],
      [1920, '128px 160px 0px', '2', 'span 4'],
    ]) {
      await setViewport({ width, height: 800 });
      actual[width] = [
        ...pick(inner, ['padding', 'borderTopLeftRadius', 'backgroundColor']),
        getComputedStyle(inner.querySelector('.background')).borderTopLeftRadius,
        ...(width < 1024 ? ['auto', 'auto'] : pick(inner.querySelector('.foreground'), ['gridColumnStart', 'gridColumnEnd'])),
      ];
      expected[width] = [padding, '0px', black, '0px', start, end];
    }
    expect(actual).to.deep.equal(expected);
  });

  it('leaves 24px under the last block on phones, 48px from 1024 and 80px from 1441', async () => {
    const end = document.querySelector('main > .blog-article-end');
    const [text, last] = end.querySelectorAll('.content > p');
    for (const [width, space] of [[375, '24px'], [1023, '24px'], [1024, '48px'], [1440, '48px'], [1441, '80px'], [1920, '80px']]) {
      await setViewport({ width, height: 800 });
      expect(getComputedStyle(end).paddingBottom, `at ${width}px`).to.equal(space);
      expect(end.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom, `at ${width}px`).to.equal(parseFloat(space));
    }
    expect(getComputedStyle(text).marginBlockEnd).to.not.equal('0px');
  });
});
