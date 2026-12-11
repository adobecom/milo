import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import { setConfig, loadTemplate } from '../../../../libs/utils/utils.js';

const NAME = 'blog-article';

// On a page the blocks' stylesheets load after the template; the template must beat them. Forge's
// blocks load from libs/forge, C2's from libs/c2.
const FORGE_BLOCKS = ['blog-ai-summary', 'blog-header-c2', 'blog-related-content-c2',
  'blog-related-content-card', 'blog-side-navigation-c2', 'blog-tag-cta'];
const loadBlockStyle = (block) => new Promise((resolve, reject) => {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `/libs/${FORGE_BLOCKS.includes(block) ? 'forge' : 'c2'}/blocks/${block}/${block}.css`;
  link.onload = resolve;
  link.onerror = reject;
  document.head.append(link);
});

const css = (el) => getComputedStyle(el);
const box = (el) => el.getBoundingClientRect();
const type = (el) => {
  const s = css(el);
  return [s.fontFamily, s.fontWeight, s.fontSize, s.lineHeight, s.letterSpacing, s.textAlign];
};

describe('blog-article template: blocks in the article', () => {
  let table;
  let wide;
  let narrow;

  before(async () => {
    setConfig({ miloLibs: '/libs', codeRoot: '/test/forge/templates/blog-article/mocks' });
    document.head.innerHTML = `<meta name="foundation" content="c2"><meta name="template" content="${NAME}">`;
    document.body.innerHTML = await readFile({ path: './mocks/content-blocks.html' });
    await loadTemplate();
    await Promise.all(['comparison-table-c2', 'quote', 'blog-tag-cta', 'rich-content', 'faq'].map(loadBlockStyle));
    [table, wide, narrow] = document.querySelectorAll('main .comparison-table-c2');
    // The block decorates the authored 4- and 2-column tables after the template has loaded.
    const { default: initTable } = await import('../../../../libs/c2/blocks/comparison-table-c2/comparison-table-c2.js');
    [wide, narrow].forEach(initTable);
  });

  afterEach(async () => {
    await setViewport({ width: 1024, height: 600 });
  });

  it('draws the comparison table as one card of hairline cells with a tinted label column', async () => {
    await setViewport({ width: 1440, height: 900 });
    const s = css(table);
    expect([s.borderTopWidth, s.borderTopStyle, s.borderTopColor]).to.deep.equal(['1px', 'solid', 'rgba(0, 0, 0, 0.04)']);
    expect(s.borderTopLeftRadius).to.equal('12px');
    expect(s.overflow).to.equal('clip');
    expect(s.columnGap).to.equal('0px');

    const head = table.querySelector('.header-content');
    const [card] = table.querySelectorAll('.ct-header-item-card');
    const label = table.querySelector('.table-row-header');
    const [cell] = table.querySelectorAll('.table-cell');
    expect(css(head).backgroundColor).to.equal('rgb(248, 248, 248)');
    expect(css(label).backgroundColor).to.equal('rgb(248, 248, 248)');
    expect(css(card).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    expect(css(cell).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    [head, card, label, cell].forEach((el) => {
      expect(css(el).boxShadow).to.equal('rgba(0, 0, 0, 0.04) 0px 0px 0px 1px inset');
      expect(css(el).borderTopLeftRadius).to.equal('0px');
    });
    expect(css(card).borderTopWidth).to.equal('0px');
    expect(css(table.querySelector('.table-row')).borderBottomWidth).to.equal('0px');

    // The header cells sit over their columns, and the header row does not stick.
    expect(css(table.querySelector('.header-cards-container')).position).to.equal('static');
    expect(box(card).left).to.be.closeTo(box(cell).left, 0.5);
    expect(box(card).width).to.be.closeTo(box(cell).width, 0.5);
    expect(box(head).width).to.be.closeTo(box(label).width, 0.5);
    expect(box(card).height).to.equal(box(head).height);
  });

  it('sets the table type: Display 900 header cells, regular body cells, the label column at the start', async () => {
    await setViewport({ width: 1440, height: 900 });
    const head = table.querySelector('.header-content strong');
    const heading = table.querySelector('.ct-header-item-card h3');
    const label = table.querySelector('.table-row-header');
    const [cell] = table.querySelectorAll('.table-cell');
    expect(type(head)).to.deep.equal(['Verdana', '900', '18px', '18px', '-0.2px', 'center']);
    expect(type(heading)).to.deep.equal(['Verdana', '900', '18px', '18px', '-0.2px', 'center']);
    expect(css(table.querySelector('.ct-header-item-card')).padding).to.equal('24px');
    expect(css(table.querySelector('.header-content')).padding).to.equal('24px');

    expect(css(label).padding).to.equal('16px');
    expect(css(cell).padding).to.equal('16px');
    expect(type(label.querySelector('strong'))).to.deep.equal(['Georgia', '400', '16px', '20px', 'normal', 'start']);
    expect(type(cell.querySelector('p'))).to.deep.equal(['Georgia', '400', '16px', '20px', 'normal', 'center']);
    expect(css(cell.querySelector('p')).color).to.equal('rgb(0, 0, 0)');
    expect(css(heading).color).to.equal('rgb(0, 0, 0)');

    await setViewport({ width: 1024, height: 600 });
    expect(type(heading).slice(2, 4)).to.deep.equal(['16px', '18px']);
    await setViewport({ width: 1023, height: 600 });
    expect(type(heading).slice(2, 4)).to.deep.equal(['16px', '16px']);
    await setViewport({ width: 375, height: 800 });
    expect(type(heading).slice(2, 4)).to.deep.equal(['16px', '16px']);
    expect(css(heading).textAlign).to.equal('center');
  });

  it('keeps every column on phones, each at least 140 wide, scrolling inside the table only when they do not fit', async () => {
    const frames = () => new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
    const columns = (el) => [el.querySelector('.header-content'), ...el.querySelectorAll('.ct-header-item-card')];
    const widths = (el) => columns(el).map((cell) => box(cell).width);
    const scroller = (el) => ['tabindex', 'role', 'aria-label'].map((name) => el.getAttribute(name));

    await setViewport({ width: 375, height: 800 });
    await frames();
    // Every table spans the article column (the mock's is 359 wide; a page's is 327).
    const column = box(table.closest('.section')).width;
    expect([table, wide, narrow].map((el) => box(el).width)).to.deep.equal(Array(3).fill(column));
    // Two columns fit the column: they share it, and nothing scrolls.
    expect(widths(narrow)).to.deep.equal([(column - 2) / 2, (column - 2) / 2]);
    expect(narrow.scrollWidth).to.equal(narrow.clientWidth);
    expect(scroller(narrow)).to.deep.equal([null, null, null]);
    // Three and four do not: each keeps 140, and the table scrolls in its own box, never the page.
    expect(widths(table)).to.deep.equal([140, 140, 140]);
    expect(widths(wide)).to.deep.equal([140, 140, 140, 140]);
    expect([table.scrollWidth, wide.scrollWidth]).to.deep.equal([420, 560]);
    expect(css(wide).overflowX).to.equal('auto');
    expect(document.documentElement.scrollWidth).to.equal(375);
    // A table that scrolls takes focus, named by the heading before it when there is one.
    expect(scroller(wide)).to.deep.equal(['0', 'region', 'CDP vs. CRM vs. DMP']);
    expect(scroller(table)).to.deep.equal(['0', null, null]);
    // Each row reads across: the label in the first column, each value under its header.
    const row = [...wide.querySelector('.table-row:not(.accessibility-header-row)').children];
    expect(row.map((cell) => box(cell).top)).to.deep.equal(Array(4).fill(box(row[0]).top));
    columns(wide).forEach((head, index) => {
      expect(box(row[index]).left).to.be.closeTo(box(head).left, 0.5);
      expect(box(row[index]).width).to.be.closeTo(box(head).width, 0.5);
    });
    expect(css(row[0]).textAlign).to.equal('start');
    // The block hides columns past the second on phones and adds pickers; the blog shows them all.
    expect(wide.querySelectorAll('.hidden').length).to.be.above(0);
    [...wide.querySelectorAll('.ct-header-item-card, .table-cell')].forEach((cell) => expect(css(cell).display).to.not.equal('none'));
    expect(wide.querySelectorAll('.accessibility-header-cell[role="columnheader"]').length).to.equal(3);
    [...wide.querySelectorAll('.accessibility-header-cell')].forEach((cell) => expect(css(cell).display).to.equal('block'));
    [...wide.querySelectorAll('.mobile-filter-select')].forEach((select) => expect(css(select).display).to.equal('none'));
    expect(getComputedStyle(wide.querySelector('.mobile-title-row'), '::after').display).to.equal('none');

    // Wider windows fit every column, so nothing scrolls and no table is a stop for the keyboard.
    for (const width of [899, 900, 1023, 1024]) {
      await setViewport({ width, height: 800 });
      await frames();
      [table, wide, narrow].forEach((el) => {
        const [first, ...rest] = widths(el);
        rest.forEach((w) => expect(w, `at ${width}px`).to.be.closeTo(first, 0.5));
        expect(first * (rest.length + 1), `at ${width}px`).to.be.closeTo(box(el).width - 2, 0.5);
        expect(el.scrollWidth, `at ${width}px`).to.equal(el.clientWidth);
        expect(scroller(el), `at ${width}px`).to.deep.equal([null, null, null]);
      });
    }
  });

  it('fills the article column from 900, even when its columns would fit in less', async () => {
    // On pages the article section is a grid (section metadata's grid-width-10), where the block's
    // auto margins would shrink a table to its content and centre it.
    const sections = [...new Set([table, wide, narrow].map((el) => el.parentElement))];
    sections.forEach((section) => { section.style.display = 'grid'; });
    for (const width of [900, 1023, 1024, 1440, 1920, 2560]) {
      await setViewport({ width, height: 800 });
      [table, wide, narrow].forEach((el) => {
        expect(box(el).width, `at ${width}px`).to.equal(parseFloat(css(el.parentElement).width));
        expect(box(el).left, `at ${width}px`).to.equal(box(el.parentElement).left);
      });
    }
    sections.forEach((section) => section.style.removeProperty('display'));
  });

  it('keeps a link inside a table cell in its sentence, without breaking words', async () => {
    const link = narrow.querySelector('.table-cell a');
    const text = link.parentElement.firstChild;
    const words = (node) => [...node.textContent.matchAll(/\S+/g)].map((match) => {
      const range = document.createRange();
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      return range;
    });
    const lineHeight = parseFloat(css(link.parentElement).lineHeight);
    for (const width of [375, 1440]) {
      await setViewport({ width, height: 800 });
      // The block lays a cell's paragraph out as a flex row; the link became a column of its own.
      expect(css(link).display, `at ${width}px`).to.equal('inline');
      // The link carries on from the text before it: right after it on its line, or on the next
      // line. Where the line breaks depends on the fonts installed, which differ between systems.
      const last = [...words(text).at(-1).getClientRects()].at(-1);
      const first = link.getClientRects()[0];
      const lines = Math.round((first.top - last.top) / lineHeight);
      expect(lines, `at ${width}px`).to.be.oneOf([0, 1]);
      expect(first.top - last.top, `at ${width}px`).to.be.closeTo(lines * lineHeight, 1);
      if (!lines) expect(first.left, `at ${width}px`).to.be.at.least(last.right);
      [...words(text), ...words(link.firstChild)].forEach((range) => {
        expect(range.getClientRects().length, `"${range}" at ${width}px`).to.equal(1);
      });
    }
  });

  it('shows a single group without its toggle row, even when it is authored closed', () => {
    expect(css(table.querySelector('.table-column-header')).display).to.equal('none');
    expect(css(table.querySelector('.table-body')).display).to.equal('block');
  });

  it('keeps the toggle rows when the table has several groups', () => {
    const group = table.querySelector('.table-container');
    const second = group.cloneNode(true);
    table.append(second);
    try {
      expect(css(group.querySelector('.table-column-header')).display).to.not.equal('none');
      expect(css(second.querySelector('.table-body')).display).to.equal('none');
    } finally {
      second.remove();
    }
  });

  it('keeps the table text and hairlines visible in a dark section', () => {
    const section = table.closest('.section');
    section.classList.add('dark');
    section.style.setProperty('--s2a-color-content-default', 'rgb(255, 255, 255)');
    try {
      expect(css(table.querySelector('.table-cell p')).color).to.equal('rgb(255, 255, 255)');
      expect(css(table.querySelector('.table-row-header strong')).color).to.equal('rgb(255, 255, 255)');
      expect(css(table.querySelector('.table-cell')).boxShadow).to.equal('rgba(255, 255, 255, 0.04) 0px 0px 0px 1px inset');
      expect(css(table).borderTopColor).to.equal('rgba(255, 255, 255, 0.04)');
    } finally {
      section.classList.remove('dark');
      section.style.removeProperty('--s2a-color-content-default');
    }
  });

  it('gives the quote and the table one section space above and below', () => {
    [table, document.querySelector('main .quote')].forEach((block) => {
      expect(css(block).marginTop).to.equal('48px');
      expect(css(block).marginBottom).to.equal('48px');
    });
  });

  it('sets the quote as a pull quote in the section heading type, without its frame', async () => {
    await setViewport({ width: 1440, height: 900 });
    const quote = document.querySelector('main .quote');
    // A site stylesheet may cap quotes at a reading width; the pull quote takes the whole column.
    const cap = document.createElement('style');
    cap.textContent = '.quote { max-width: 600px; }';
    document.head.append(cap);
    try {
      expect(box(quote).width).to.be.closeTo(box(quote.closest('.section')).width, 0.5);
    } finally {
      cap.remove();
    }
    expect(css(quote).padding).to.equal('0px');
    expect(css(quote.querySelector('.quote-frame')).display).to.equal('none');
    expect(getComputedStyle(quote.querySelector('.foreground'), '::before').display).to.equal('none');
    expect(type(quote.querySelector('.quote-copy p'))).to.deep.equal(['Verdana', '900', '48px', '48px', '-1.44px', 'start']);
    expect(css(quote.querySelector('.quote-copy p')).fontStyle).to.equal('normal');
    expect(type(quote.querySelector('.quote-name')).slice(0, 4)).to.deep.equal(['Georgia', '400', '20px', '24px']);
    expect(type(quote.querySelector('.quote-role')).slice(0, 4)).to.deep.equal(['Georgia', '400', '16px', '20px']);
    expect(css(quote.querySelector('.quote-role')).color).to.equal('rgb(80, 80, 80)');

    await setViewport({ width: 375, height: 800 });
    expect(type(quote.querySelector('.quote-copy p')).slice(2, 5)).to.deep.equal(['24px', '24px', '-0.48px']);
  });

  it('draws a rule under the tags, a section space below them, across the article column', async () => {
    const tags = document.querySelector('main .blog-tag-cta');
    const rule = () => getComputedStyle(tags, '::after');
    // The values sit on the tags themselves, so nothing the page sets on main reaches the rule.
    const setVars = (vars) => Object.entries(vars)
      .forEach(([name, value]) => tags.style.setProperty(name, value));
    const vars = {
      '--blog-c2-column-pad': 'initial',
      '--blog-c2-header-divider-rule-image': 'initial',
      '--blog-c2-frame-space': '56px',
    };
    // The article's navigation gives the tags their own margins; the template's space wins.
    const nav = document.createElement('style');
    nav.textContent = 'main > .blog-article-section > .blog-tag-cta { margin-block: 40px; }';
    document.head.append(nav);
    try {
      await setViewport({ width: 1440, height: 900 });
      expect([css(tags).marginTop, css(tags).marginBottom, css(tags).paddingBottom]).to.deep.equal(['48px', '0px', '50px']);
      expect([rule().position, rule().bottom, rule().height]).to.deep.equal(['absolute', '0px', '2px']);
      // Without the column's values, it reaches the guides a frame space out, in the guides' dots.
      setVars(vars);
      expect([rule().left, rule().right]).to.deep.equal(['-56px', '-56px']);
      expect(rule().backgroundImage).to.contain('repeating-linear-gradient').and.contain('rgb(218, 218, 218)');

      setVars({
        '--blog-c2-column-pad': '48px',
        '--blog-c2-header-divider-rule-image': 'linear-gradient(rgb(182, 182, 182), rgb(182, 182, 182))',
      });
      expect([rule().left, rule().right]).to.deep.equal(['-48px', '-48px']);
      expect(rule().backgroundImage).to.equal('linear-gradient(rgb(182, 182, 182), rgb(182, 182, 182))');

      await setViewport({ width: 375, height: 800 });
      expect([rule().left, rule().right, rule().backgroundImage]).to.deep.equal(['0px', '0px', 'none']);
      expect(rule().borderImageSource).to.contain('rgb(218, 218, 218)');
      expect(rule().borderImageOutset).to.equal(`0 ${window.innerWidth}px`);
    } finally {
      nav.remove();
      Object.keys(vars).forEach((name) => tags.style.removeProperty(name));
    }
  });

  it('sets the FAQ with a hairline over the list, a subtle one under every item but the last, and answers in the default colour', async () => {
    const faq = document.querySelector('main .faq');
    const items = [...faq.querySelectorAll('.faq-item')];
    const edge = (item) => ['Width', 'Style', 'Color'].map((part) => css(item)[`borderBottom${part}`]);
    expect(items.length).to.be.at.least(2);
    for (const width of [375, 1023, 1024, 1440]) {
      await setViewport({ width, height: 800 });
      expect([css(faq).borderTopWidth, css(faq).borderTopStyle, css(faq).borderTopColor]).to.deep.equal(['1px', 'solid', 'rgba(0, 0, 0, 0.12)']);
      // The first item gets the line too, open or closed; the list ends without one.
      items.slice(0, -1).forEach((item) => expect(edge(item), `at ${width}px`).to.deep.equal(['1px', 'solid', 'rgb(218, 218, 218)']));
      expect(edge(items.at(-1)).slice(0, 2), `at ${width}px`).to.deep.equal(['0px', 'none']);
    }
    expect(css(faq.querySelector('.faq-panel')).color).to.equal('rgb(0, 0, 0)');

    const section = faq.closest('.section');
    section.classList.add('dark');
    try {
      expect(css(faq).borderTopColor).to.equal('rgba(255, 255, 255, 0.12)');
      items.slice(0, -1).forEach((item) => expect(css(item).borderBottomColor).to.equal('rgba(255, 255, 255, 0.12)'));
      expect(css(items.at(-1)).borderBottomStyle).to.equal('none');
    } finally {
      section.classList.remove('dark');
    }
  });

  it('sets the FAQ questions in the heading type, 24 from 1280 and 20 below', async () => {
    const question = document.querySelector('main .faq-question');
    await setViewport({ width: 1440, height: 900 });
    expect(type(question).slice(0, 5)).to.deep.equal(['Verdana', '900', '24px', '24px', '-0.48px']);
    await setViewport({ width: 1024, height: 800 });
    expect(type(question).slice(2, 5)).to.deep.equal(['20px', '20px', '-0.48px']);
  });

  it('sets the FAQ title on the list\'s edge in the section title type, 12 above the list', async () => {
    const faq = document.querySelector('main .faq');
    const title = document.querySelector('main .rich-content h2');
    // The site's stylesheet caps content at a reading width; the title spans the list.
    const cap = document.createElement('style');
    cap.textContent = 'main .section .content { max-width: 600px; }';
    document.head.append(cap);
    try {
      await setViewport({ width: 1440, height: 900 });
      expect(box(title).left).to.be.closeTo(box(faq).left, 0.5);
      expect(box(title).width).to.be.closeTo(box(faq).width, 0.5);
      expect(type(title)).to.deep.equal(['Verdana', '900', '56px', '56px', '-1.68px', 'start']);
      expect(box(faq).top - box(title).bottom).to.be.closeTo(12, 0.5);
      await setViewport({ width: 375, height: 800 });
      expect(type(title).slice(2, 6)).to.deep.equal(['48px', '48px', '-1.44px', 'start']);
      expect(box(title).left).to.be.closeTo(box(faq).left, 0.5);
    } finally {
      cap.remove();
    }
  });

  it('keeps the FAQ answer in the question\'s column on phones, up to the block\'s 548px', async () => {
    const item = document.querySelector('main .faq-item');
    const panel = item.querySelector('.faq-panel');
    await setViewport({ width: 375, height: 800 });
    expect(box(panel).width).to.be.closeTo(box(item).width - 52, 0.5);
    // 768 to 1023 is the phone layout on a wider column: the answer stops at 548, as from 1024.
    await setViewport({ width: 1023, height: 800 });
    expect(box(item).width - 52).to.be.above(548);
    expect(box(panel).width).to.be.closeTo(548, 0.5);
    await setViewport({ width: 1440, height: 900 });
    expect(css(panel).maxInlineSize).to.equal('548px');
  });

  it('keeps the text, the takeaways and the quote to 708px on the phone layout\'s wider column', async () => {
    const line = 'Body copy long enough to fill the widest phone column, at 1023px, and wrap. '.repeat(3);
    const section = document.createElement('div');
    section.className = 'section blog-article-section';
    section.innerHTML = `<div class="blog-ai-summary"><div class="ai-summary-content"><div><ul><li>${line}</li></ul></div></div></div>
      <div class="content"><h2>A heading runs the column</h2><p>${line}</p><ul><li>${line}</li></ul><ol><li>${line}</li></ol></div>`;
    document.querySelector('main > .blog-divider-frame').after(section);
    const quote = document.querySelector('main .quote');
    const copy = quote.querySelector('.quote-copy p');
    const said = copy.textContent;
    copy.textContent = line;
    const prose = [...section.querySelectorAll('.content > :not(h2)')];
    const text = [section.querySelector('.ai-summary-content ul'), ...prose, quote.querySelector('.quote-copy')];
    const widths = (els = text) => els.map((el) => Math.round(box(el).width));
    const heading = () => Math.round(box(section.querySelector('h2')).width);
    try {
      await setViewport({ width: 375, height: 800 });
      expect(widths()).to.deep.equal(text.map(heading));
      await setViewport({ width: 1023, height: 800 });
      expect(heading()).to.be.above(708);
      expect(box(quote).width).to.be.above(708);
      expect(widths()).to.deep.equal(text.map(() => 708));
      // From 1024 the column's slack caps the column, headings too (the frame test measures it).
      await setViewport({ width: 1024, height: 800 });
      expect(widths(prose)).to.deep.equal(prose.map(heading));
    } finally {
      section.remove();
      copy.textContent = said;
    }
  });

  it('adds no space above whatever opens the article, and keeps the section space for later headings', async () => {
    const start = document.createElement('div');
    start.className = 'section blog-article-section blog-article-start';
    start.innerHTML = '<div class="content"><h2>The article opens on a heading</h2><p>Its text.</p></div>';
    const later = document.createElement('div');
    later.className = 'section blog-article-section';
    later.innerHTML = '<div class="content"><h2>A later section</h2><p>Its text.</p></div>';
    document.querySelector('main > .blog-divider-frame').after(start, later);
    const space = () => [start, later].map((section) => css(section.querySelector('h2')).marginBlockStart);
    try {
      await setViewport({ width: 1440, height: 900 });
      expect(space()).to.deep.equal(['0px', '48px']);
      // Under the takeaways, the heading that opens the text keeps the section space.
      start.prepend(Object.assign(document.createElement('div'), { className: 'blog-ai-summary' }));
      expect(space()).to.deep.equal(['48px', '48px']);
    } finally {
      start.remove();
      later.remove();
    }
  });
});
