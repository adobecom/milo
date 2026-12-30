import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import { spy, stub } from 'sinon';
import { getConfig, loadBlock, MILO_EVENTS, setConfig } from '../../../../libs/utils/utils.js';
import init from '../../../../libs/forge/blocks/blog-side-navigation-c2/blog-side-navigation-c2.js';
import { groupHeader } from '../../../../libs/forge/blocks/blog-header-c2/blog-utils.js';
import { decorateSectionAnalytics } from '../../../../libs/martech/attributes.js';
import { checkSingleBlock } from '../../../../libs/blocks/preflight/checks/performance.js';
import { STATUS } from '../../../../libs/blocks/preflight/checks/constants.js';
import { waitFor } from '../../../helpers/waitfor.js';

// C2 pages load the C2 core stylesheet, which defines the S2A tokens and grid margins.
const SIDE_NAV_CSS = (await Promise.all([
  readFile({ path: '../../../../libs/c2/styles/styles.css' }),
  readFile({ path: '../../../../libs/forge/blocks/blog-side-navigation-c2/blog-side-navigation-c2.css' }),
])).join('\n');
// A page with the article template loads its stylesheet before the blocks' own.
const ARTICLE_CSS = (await Promise.all([
  readFile({ path: '../../../../libs/c2/styles/styles.css' }),
  readFile({ path: '../../../../libs/forge/templates/blog-article/blog-article.css' }),
  readFile({ path: '../../../../libs/forge/blocks/blog-side-navigation-c2/blog-side-navigation-c2.css' }),
])).join('\n');

setConfig({
  locales: { '': { ietf: 'en-US', tk: 'hah7vzn.css' } },
  miloLibs: '/libs',
  codeRoot: '/libs',
  placeholders: { 'jump-to-section': 'JUMP TO SECTION' },
});

function buildArticle(content, header = true) {
  const main = document.createElement('main');
  main.innerHTML = '<div class="section">'
    + `${header ? '<div class="blog-header-c2"><h1>Article title</h1></div>' : ''}`
    + '<div class="blog-side-navigation-c2"></div></div>'
    + `<div class="section"><div class="content">${content}</div></div>`;
  document.body.append(main);
  return { main, block: main.querySelector('.blog-side-navigation-c2') };
}

describe('blog-side-navigation-c2 section list', () => {
  const originalUrl = window.location.href;
  let scrollStub;
  let mediaStub;

  function mockTablet(matches = true) {
    const query = new EventTarget();
    query.matches = matches;
    mediaStub = stub(window, 'matchMedia').callsFake((mediaQuery) => (
      mediaQuery === '(width >= 1024px)' ? query : { matches: false }
    ));
    return query;
  }

  beforeEach(() => {
    scrollStub = stub(window, 'scrollTo');
  });

  afterEach(async () => {
    scrollStub.restore();
    mediaStub?.restore();
    mediaStub = undefined;
    document.documentElement.style.removeProperty('--c2-gnav-offset');
    window.history.replaceState(null, '', originalUrl);
    document.querySelector('main')?.remove();
    await new Promise(requestAnimationFrame);
  });

  it('uses H2 labels and heading-based targets without replacing inline content', async () => {
    const { main, block } = buildArticle(
      '<h2 id="original">Key <em>takeaways</em></h2><p>Article</p><h2>Next section</h2>',
    );
    await init(block);
    expect(block.querySelector('nav').getAttribute('aria-label')).to.equal('JUMP TO SECTION');
    const links = [...block.querySelectorAll('a')];
    expect(links.map((link) => link.textContent)).to.deep.equal(['Key takeaways', 'Next section']);
    expect(links.map((link) => link.getAttribute('href')))
      .to.deep.equal(['#original', '#next-section']);
    expect([...main.querySelectorAll('h2')].map((heading) => heading.id))
      .to.deep.equal(['original', 'next-section']);
    expect(main.querySelector('h2 em')).to.exist;
  });

  it('keeps existing ids that need CSS escaping and scrolls to them', async () => {
    mockTablet();
    const { main, block } = buildArticle('<h2 id="2026-trends">2026 trends</h2><h2 id="faq.v2">FAQ</h2>');
    await init(block);
    expect([...block.querySelectorAll('nav a')].map((link) => link.getAttribute('href')))
      .to.deep.equal(['#2026-trends', '#faq.v2']);
    expect([...main.querySelectorAll('h2')].map((heading) => heading.id))
      .to.deep.equal(['2026-trends', 'faq.v2']);
    block.querySelectorAll('nav a')[1].click();
    await waitFor(() => scrollStub.called);
    expect(scrollStub.calledOnce).to.equal(true);
  });

  it('replaces a duplicated existing id', async () => {
    const { main, block } = buildArticle('<h2 id="dup">First</h2><p id="dup">Copy</p>');
    await init(block);
    expect(block.querySelector('nav a').getAttribute('href')).to.equal('#first');
    expect(main.querySelector('h2').id).to.equal('first');
  });

  it('uses translated headings and unique targets for repeated titles', async () => {
    const { block } = buildArticle('<h2>はじめに</h2><h2>はじめに</h2>');
    await init(block);
    expect([...block.querySelectorAll('a')].map((link) => link.getAttribute('href')))
      .to.deep.equal(['#はじめに', '#はじめに-1']);
    expect([...block.querySelectorAll('a')].map((link) => link.textContent))
      .to.deep.equal(['はじめに', 'はじめに']);
  });

  ['हिन्दी', 'เรียนรู้', 'مَرْحَبًا'].forEach((label) => {
    it(`preserves combining marks and deep links for ${label}`, async () => {
      mockTablet();
      window.history.replaceState(null, '', `#${encodeURIComponent(label)}`);
      const { main, block } = buildArticle(`<h2>${label}</h2><h2>${label}</h2>`);
      await init(block);
      expect([...block.querySelectorAll('nav a')].map((link) => link.getAttribute('href')))
        .to.deep.equal([`#${label}`, `#${label}-1`]);
      expect([...main.querySelectorAll('h2')].map((heading) => heading.id))
        .to.deep.equal([label, `${label}-1`]);
      expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
        .to.deep.equal([label, label]);
      expect(scrollStub.calledOnce).to.equal(true);
    });
  });

  it('lists section headings inside rich-content and aside-c2, in page order', async () => {
    const { main, block } = buildArticle('<h2>First</h2>');
    main.querySelector(':scope > .section:last-child').insertAdjacentHTML(
      'beforeend',
      '<div class="rich-content"><nav class="jump-links"><h2>Not a section</h2></nav><h2>Rich</h2></div>'
        + '<div class="aside-c2"><h2>Aside</h2></div><div class="content"><h2>Last</h2></div>',
    );
    await init(block);
    expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
      .to.deep.equal(['First', 'Rich', 'Aside', 'Last']);
  });

  describe('authored jump labels', () => {
    let previousLana;

    function authoredBlock(labels, content = '<h2>First</h2><h2>Second</h2><h2>Third</h2><h2>Fourth</h2>') {
      const article = buildArticle(content);
      article.block.classList.add('collapsed');
      article.block.innerHTML = '<div><div>Explore this article</div></div>'
        + `<div><div><ol>${labels.map((label) => `<li>${label}</li>`).join('')}</ol></div></div>`;
      return article;
    }

    beforeEach(() => {
      previousLana = window.lana;
      window.lana = { log: stub() };
    });

    afterEach(() => {
      window.lana = previousLana;
    });

    it('uses custom labels for anchors while preserving blank slots and the heading', async () => {
      mockTablet();
      const { main, block } = authoredBlock(['Overview', '', '<p>&nbsp;</p>', 'Next steps']);
      await init(block);
      const expectedLabels = ['Overview', 'Second', 'Third', 'Next steps'];
      const expectedTargets = ['#overview', '#second', '#third', '#next-steps'];
      expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
        .to.deep.equal(expectedLabels);
      expect([...block.querySelectorAll('nav a')].map((link) => link.getAttribute('href')))
        .to.deep.equal(expectedTargets);
      expect([...main.querySelectorAll('h2')].map((heading) => heading.textContent))
        .to.deep.equal(['First', 'Second', 'Third', 'Fourth']);
      expect(block.querySelector('.blog-side-navigation-panel > p').textContent).to.equal('Explore this article');
      expect(block.querySelector('button').getAttribute('aria-expanded')).to.equal('false');
      expect(window.lana.log.called).to.equal(false);
      await init(block);
      expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
        .to.deep.equal(expectedLabels);
      expect([...block.querySelectorAll('nav a')].map((link) => link.getAttribute('href')))
        .to.deep.equal(expectedTargets);
      expect(block.querySelector('.blog-side-navigation-panel > p').textContent).to.equal('Explore this article');
      expect(block.querySelector('button').getAttribute('aria-expanded')).to.equal('false');
    });

    it('keeps existing heading ids when an authored label is set', async () => {
      const { main, block } = authoredBlock(
        ['Overview', ''],
        '<h2 id="first">First</h2><h2 id="second-deep-link">Second</h2>',
      );
      await init(block);
      expect([...block.querySelectorAll('nav a')].map((link) => link.getAttribute('href')))
        .to.deep.equal(['#first', '#second-deep-link']);
      expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
        .to.deep.equal(['Overview', 'Second']);
      expect([...main.querySelectorAll('h2')].map((heading) => heading.id))
        .to.deep.equal(['first', 'second-deep-link']);
    });

    it('treats former setting names as labels and renders labels as plain text', async () => {
      const { block } = authoredBlock(['heading', 'collapsed', '&lt;em&gt;Text&lt;/em&gt;', '']);
      await init(block);
      expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
        .to.deep.equal(['heading', 'collapsed', '<em>Text</em>', 'Fourth']);
      expect(block.querySelector('nav em')).not.to.exist;
      expect(window.lana.log.called).to.equal(false);
    });

    [
      { format: 'editor list', render: (items) => `<ol>${items.map((item) => `<li>${item}</li>`).join('')}</ol>` },
      { format: 'editor bullet list', render: (items) => `<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>` },
      { format: 'typed lines', render: (items) => items.map((item, index) => `${index + 1}. ${item}`).join('\n') },
      { format: 'typed paragraphs', render: (items) => items.map((item, index) => `<p>${index + 1}. ${item}</p>`).join('') },
      { format: 'typed line breaks', render: (items) => items.map((item, index) => `${index + 1}. ${item}`).join('<br>') },
    ].forEach(({ format, render }) => {
      ['no change', ' No Change ', '&nbsp;'].forEach((unchanged) => {
        it(`preserves automatic labels and URLs for "${unchanged}" in ${format}`, async () => {
          const { main, block } = authoredBlock([]);
          block.children[1].firstElementChild.innerHTML = render([
            'Overview', 'Details', unchanged, 'Next steps',
          ]);
          await init(block);
          const labels = ['Overview', 'Details', 'Third', 'Next steps'];
          const targets = ['#overview', '#details', '#third', '#next-steps'];
          expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
            .to.deep.equal(labels);
          expect([...block.querySelectorAll('nav a')].map((link) => link.getAttribute('href')))
            .to.deep.equal(targets);
          expect([...main.querySelectorAll('h2')].map((heading) => heading.textContent))
            .to.deep.equal(['First', 'Second', 'Third', 'Fourth']);
          expect(window.lana.log.called).to.equal(false);
          await init(block);
          expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
            .to.deep.equal(labels);
          expect([...block.querySelectorAll('nav a')].map((link) => link.getAttribute('href')))
            .to.deep.equal(targets);
        });
      });
    });

    [
      '<ol><li>Overview</li><li>no change</li><li></li><li>Next steps</li></ol>',
      '<ul><li>Overview</li><li>no change</li><li></li><li>Next steps</li></ul>',
      '1. Overview\n2. no change\n3.   \n4. Next steps',
      '<p>1. Overview</p><p>2. no change</p><p>3.   </p><p>4. Next steps</p>',
      '1. Overview<br>2. no change<br>3.   <br>4. Next steps',
    ].forEach((list, index) => {
      ['empty', 'omitted'].forEach((heading) => {
        it(`handles list format ${index + 1} with an ${heading} heading row`, async () => {
          const { block } = authoredBlock([]);
          if (heading === 'empty') {
            block.firstElementChild.firstElementChild.innerHTML = '<p>&nbsp;</p>';
          } else {
            block.firstElementChild.remove();
          }
          block.lastElementChild.firstElementChild.innerHTML = list;
          await init(block);
          const labels = ['Overview', 'Second', 'Third', 'Next steps'];
          const targets = ['#overview', '#second', '#third', '#next-steps'];
          expect(block.querySelector('.blog-side-navigation-panel > p > strong').textContent).to.equal('JUMP TO SECTION');
          expect(block.querySelector('nav').getAttribute('aria-label')).to.equal('JUMP TO SECTION');
          expect(block.querySelector('button').getAttribute('aria-label')).to.equal('JUMP TO SECTION');
          expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
            .to.deep.equal(labels);
          expect([...block.querySelectorAll('nav a')].map((link) => link.getAttribute('href')))
            .to.deep.equal(targets);
          expect(window.lana.log.called).to.equal(false);
          await init(block);
          expect(block.querySelector('.blog-side-navigation-panel > p > strong').textContent).to.equal('JUMP TO SECTION');
          expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
            .to.deep.equal(labels);
        });
      });
    });

    it('recognizes a single typed list item without a heading row', async () => {
      const { block } = authoredBlock([]);
      block.firstElementChild.remove();
      block.firstElementChild.firstElementChild.textContent = '1. Overview';
      await init(block);
      expect(block.querySelector('.blog-side-navigation-panel > p > strong').textContent).to.equal('JUMP TO SECTION');
      expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
        .to.deep.equal(['Overview', 'Second', 'Third', 'Fourth']);
    });

    it('keeps an unnumbered heading when no list is authored', async () => {
      const { block } = authoredBlock([]);
      block.lastElementChild.remove();
      await init(block);
      expect(block.querySelector('.blog-side-navigation-panel > p > strong').textContent).to.equal('Explore this article');
      expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
        .to.deep.equal(['First', 'Second', 'Third', 'Fourth']);
    });

    it('keeps an empty trailing numbered item without shifting earlier labels', async () => {
      const { block } = authoredBlock([]);
      block.children[1].firstElementChild.textContent = '1. Overview\n2.   \n3. Details\n4.   ';
      await init(block);
      expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
        .to.deep.equal(['Overview', 'Second', 'Details', 'Fourth']);
      expect([...block.querySelectorAll('nav a')].map((link) => link.getAttribute('href')))
        .to.deep.equal(['#overview', '#second', '#details', '#fourth']);
    });

    it('only treats the complete phrase "no change" as a placeholder', async () => {
      const { block } = authoredBlock(['No change needed', '2026. Outlook', 'no change', '']);
      await init(block);
      expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
        .to.deep.equal(['No change needed', '2026. Outlook', 'Third', 'Fourth']);
    });

    it('renders the first-row heading as text rather than HTML', async () => {
      const { block } = authoredBlock(['Overview']);
      const heading = '<em>Explore</em> & learn';
      block.firstElementChild.firstElementChild.textContent = heading;
      await init(block);
      const title = block.querySelector('.blog-side-navigation-panel > p > strong');
      expect(title.textContent).to.equal(heading);
      expect(title.children.length).to.equal(0);
      expect(block.querySelector('nav').getAttribute('aria-label')).to.equal(heading);
    });

    [[], ['', '', '', ''], ['<p>&nbsp;</p>']].forEach((labels) => {
      it(`keeps automatic labels without a warning for ${labels.length} empty list items`, async () => {
        const { block } = authoredBlock(labels);
        await init(block);
        expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
          .to.deep.equal(['First', 'Second', 'Third', 'Fourth']);
        expect(block.dataset.failed).to.be.undefined;
        expect(window.lana.log.called).to.equal(false);
      });
    });

    [['Overview'], ['Overview', 'Details']].forEach((labels) => {
      it(`allows ${labels.length} custom labels without requiring trailing blank items`, async () => {
        const { block } = authoredBlock(labels);
        await init(block);
        expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
          .to.deep.equal([...labels, ...['First', 'Second', 'Third', 'Fourth'].slice(labels.length)]);
        expect(block.dataset.failed).to.be.undefined;
        expect(block.dataset.reason).to.be.undefined;
        expect(window.lana.log.called).to.equal(false);
        expect(block.hidden).to.equal(false);
      });
    });

    it('preserves intermediate blank items and automatically labels remaining headings', async () => {
      const { block } = authoredBlock(
        ['Overview', '', 'Details', 'Next steps'],
        '<h2>First</h2><h2>Second</h2><h2>Third</h2><h2>Fourth</h2><h2>Fifth</h2><h2>Sixth</h2>',
      );
      await init(block);
      expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
        .to.deep.equal(['Overview', 'Second', 'Details', 'Next steps', 'Fifth', 'Sixth']);
      expect([...block.querySelectorAll('nav a')].map((link) => link.getAttribute('href')))
        .to.deep.equal(['#overview', '#second', '#details', '#next-steps', '#fifth', '#sixth']);
      expect(block.dataset.failed).to.be.undefined;
      expect(window.lana.log.called).to.equal(false);
    });

    // A list authored for a C1 page names the article text's H2s in order. Headings inside the
    // copy blocks join the list in page order, keep their own text and never take a label.
    it('pairs authored labels with the article text headings, never with a copy block heading', async () => {
      const { main, block } = authoredBlock(['One', 'no change', 'Three'], '<h2>First</h2>');
      main.querySelector(':scope > .section:last-child').insertAdjacentHTML(
        'beforeend',
        '<div class="rich-content"><div class="content"><h2>Rich</h2></div></div>'
          + '<div class="aside-c2"><h2>Aside</h2></div>'
          + '<div class="content"><h2>Second</h2><h2>Third</h2></div>',
      );
      await init(block);
      const links = [...block.querySelectorAll('nav a')];
      expect(links.map((link) => link.textContent))
        .to.deep.equal(['One', 'Rich', 'Aside', 'Second', 'Three']);
      expect(links.map((link) => document.getElementById(link.hash.slice(1)).textContent))
        .to.deep.equal(['First', 'Rich', 'Aside', 'Second', 'Third']);
      expect(links.map((link) => link.getAttribute('href')))
        .to.deep.equal(['#one', '#rich', '#aside', '#second', '#three']);
      expect(block.dataset.failed).to.be.undefined;
      expect(window.lana.log.called).to.equal(false);
    });

    it('counts only the article text headings for extra list items', async () => {
      const { main, block } = authoredBlock(['One', 'Two'], '<h2>First</h2>');
      main.querySelector(':scope > .section:last-child').insertAdjacentHTML(
        'beforeend',
        '<div class="rich-content"><h2>Rich</h2></div>',
      );
      await init(block);
      expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
        .to.deep.equal(['One', 'Rich']);
      expect(block.dataset.reason).to.contain('2 list items for 1 headings');
      expect(window.lana.log.calledOnce).to.equal(true);
    });

    it('reports extra list items without breaking navigation', async () => {
      const { block } = authoredBlock(['One', 'Two', '', 'Four', 'Extra']);
      await init(block);
      expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
        .to.deep.equal(['One', 'Two', 'Third', 'Four']);
      expect(block.dataset.failed).to.equal('true');
      expect(block.dataset.reason).to.contain('5 list items for 4 headings');
      expect(block.dataset.reason).to.contain('Extra items have no destination heading');
      expect(window.lana.log.calledOnce).to.equal(true);
      expect(window.lana.log.firstCall.args[1])
        .to.deep.equal({ tags: 'blog-side-navigation-c2', severity: 'warning' });
      expect(block.hidden).to.equal(false);
    });

    it('logs extra list items but never displays an authoring error in production', async () => {
      const environment = stub(getConfig().env, 'name').value('prod');
      try {
        const { block } = authoredBlock(['Overview', '', '', '', 'Extra']);
        await init(block);
        expect(block.dataset.failed).to.be.undefined;
        expect(block.dataset.reason).to.be.undefined;
        expect(window.lana.log.calledOnce).to.equal(true);
        expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
          .to.deep.equal(['Overview', 'Second', 'Third', 'Fourth']);
      } finally {
        environment.restore();
      }
    });

    it('shows a preview error when labels have no eligible destination headings', async () => {
      const { block } = authoredBlock(['Overview'], '<p>No headings yet.</p>');
      await init(block);
      expect(block.hidden).to.equal(false);
      expect(block.dataset.reason).to.contain('1 list items for 0 headings');
      expect(block.querySelector('nav')).not.to.exist;
      expect(window.lana.log.calledOnce).to.equal(true);
    });

    it('clears a mismatch warning when the heading count becomes aligned', async () => {
      const { main, block } = authoredBlock(['Overview', '', '', '', 'Extra']);
      await init(block);
      expect(block.dataset.failed).to.equal('true');
      main.querySelector('.blog-article-section .content')
        .insertAdjacentHTML('beforeend', '<h2>Fifth</h2>');
      await init(block);
      expect(block.dataset.failed).to.be.undefined;
      expect(block.dataset.reason).to.be.undefined;
      expect(block.querySelectorAll('nav a').length).to.equal(5);
    });

    it('uses custom labels for mobile navigation URLs while retaining heading focus', async () => {
      mockTablet(false);
      const { main, block } = authoredBlock(['Overview', '', '', 'Next steps']);
      await init(block);
      const links = [...block.querySelectorAll('nav a')];
      const button = block.querySelector('button');
      expect(links[0].textContent).to.equal('Overview');
      expect(button.getAttribute('aria-expanded')).to.equal('false');
      button.click();
      links[3].focus();
      links[3].click();
      await Promise.resolve();
      expect(window.location.hash).to.equal('#next-steps');
      expect(document.activeElement === main.querySelectorAll('h2')[3]).to.equal(true);
      // In flow an opened list stays open; only the floating bar closes on a selection.
      expect(button.getAttribute('aria-expanded')).to.equal('true');
      expect(button.parentElement === links[0].parentElement).to.equal(true);
      expect(links[3].textContent).to.equal('Next steps');
      expect(links[3].getAttribute('aria-current')).to.equal('location');
    });

    it('deduplicates custom-label anchors and supports opening a custom fragment directly', async () => {
      mockTablet();
      window.history.replaceState(null, '', '#overview-1');
      const { main, block } = authoredBlock(['Overview', 'Overview', '', '2026 outlook']);
      await init(block);
      expect([...block.querySelectorAll('nav a')].map((link) => link.getAttribute('href')))
        .to.deep.equal(['#overview', '#overview-1', '#third', '#section-2026-outlook']);
      expect([...main.querySelectorAll('h2')].map((heading) => heading.id))
        .to.deep.equal(['overview', 'overview-1', 'third', 'section-2026-outlook']);
      expect(scrollStub.calledOnce).to.equal(true);
      await init(block);
      expect([...block.querySelectorAll('nav a')].map((link) => link.getAttribute('href')))
        .to.deep.equal(['#overview', '#overview-1', '#third', '#section-2026-outlook']);
    });
  });

  it('normalizes punctuation and spaces while keeping accented and numeric titles navigable', async () => {
    mockTablet();
    const { main, block } = buildArticle(
      '<h2> When to use <em>API automation</em>. </h2>'
      + '<h2>API &amp; no-code: Next steps?</h2>'
      + '<h2>Cafe\u0301</h2><h2>2026 trends</h2><h2>!!!</h2>',
    );
    await init(block);
    const links = [...block.querySelectorAll('nav a')];
    expect(links.map((link) => link.getAttribute('href'))).to.deep.equal([
      '#when-to-use-api-automation', '#api-no-code-next-steps',
      '#café', '#section-2026-trends', '#section-5',
    ]);
    const headings = [...main.querySelectorAll('h2')];
    for (const [index, link] of links.entries()) {
      link.click();
      await Promise.resolve();
      expect(document.activeElement).to.equal(headings[index]);
      expect(window.location.hash).to.equal(link.hash);
    }
  });

  it('keeps existing section URLs stable when another heading is inserted above them', async () => {
    const { main, block } = buildArticle('<h2>First section</h2><h2>Next section</h2>');
    await init(block);
    main.querySelector('.blog-article-section .content')
      .insertAdjacentHTML('afterbegin', '<h2>New introduction</h2>');
    await init(block);
    expect([...block.querySelectorAll('nav a')].map((link) => link.getAttribute('href')))
      .to.deep.equal(['#new-introduction', '#first-section', '#next-section']);
  });

  it('keeps a wheel in its scrolling list with one listener, however often it inits', async () => {
    const { block } = buildArticle('<h2>First</h2><h2>Next</h2><h2>Last</h2>');
    await init(block);
    await init(block);
    await init(block);
    const list = block.querySelector('nav > ul');
    list.style.cssText = 'display: block; overflow-y: auto; max-block-size: 10px';
    const wheel = new WheelEvent('wheel', { deltaY: 10, bubbles: true });
    const stopped = spy(wheel, 'stopPropagation');
    list.querySelector('a').dispatchEvent(wheel);
    expect(stopped.callCount).to.equal(1);
  });

  it('scrolls to an encoded translated heading fragment on initial load', async () => {
    mediaStub = stub(window, 'matchMedia').returns({ matches: true });
    window.history.replaceState(null, '', `#${encodeURIComponent('はじめに')}`);
    const { block } = buildArticle('<h2>はじめに</h2>');
    await init(block);
    expect(scrollStub.calledOnce).to.equal(true);
    expect(scrollStub.firstCall.args[0].behavior).to.equal('instant');
  });

  it('cuts a long jump label to two lines only while the list is collapsed', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    style.textContent = SIDE_NAV_CSS;
    document.head.append(style);
    const longTitle = 'A long section title that must remain fully accessible. '.repeat(12).trim();
    try {
      for (const width of [390, 1023, 1024, 1440]) {
        await setViewport({ width, height: 1000 });
        for (const direction of ['ltr', 'rtl']) {
          const { main, block } = buildArticle(
            `<h2>${longTitle}</h2><h2>${longTitle}</h2><h2>Short</h2><h2>Last</h2>`,
          );
          main.dir = direction;
          await init(block);
          const button = block.querySelector('button');
          const links = [...block.querySelectorAll('nav > ul > li > a')];
          for (const expanded of [true, false]) {
            if (button.getAttribute('aria-expanded') !== String(expanded)) button.click();
            for (const link of links.filter((item) => !item.parentElement.hidden)) {
              const text = link.querySelector('.blog-side-navigation-label');
              const textStyle = getComputedStyle(text);
              const lineHeight = parseFloat(textStyle.lineHeight);
              expect(textStyle.webkitLineClamp).to.equal(expanded ? 'none' : '2');
              expect(textStyle.overflow).to.equal(expanded ? 'visible' : 'hidden');
              const height = text.getBoundingClientRect().height + 24;
              expect(link.getBoundingClientRect().height)
                .to.be.closeTo(width < 1024 ? Math.max(66, height) : height, 1);
              if (text.textContent === longTitle && expanded) {
                expect(text.getBoundingClientRect().height).to.be.greaterThan(lineHeight * 3);
                expect(text.scrollHeight).to.be.at.most(text.clientHeight);
              } else if (text.textContent === longTitle) {
                expect(text.getBoundingClientRect().height).to.be.closeTo(lineHeight * 2, 1);
                expect(text.scrollHeight).to.be.greaterThan(text.clientHeight);
              } else {
                expect(text.getBoundingClientRect().height).to.be.closeTo(lineHeight, 1);
              }
            }
            expect(links[0].textContent).to.equal(longTitle);
            expect(links[1].textContent).to.equal(longTitle);
            expect(links[0].getAttribute('href')).to.equal(`#${main.querySelector('h2').id}`);
          }
          main.remove();
        }
      }
    } finally {
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('uses plus and minus controls without link dividers at every viewport', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    style.textContent = SIDE_NAV_CSS;
    document.head.append(style);
    try {
      for (const width of [390, 1023, 1024, 1279, 1280, 1440]) {
        await setViewport({ width, height: 1000 });
        const { main, block } = buildArticle('<h2>First</h2><h2>Second</h2><h2>Third</h2><h2>Fourth</h2>');
        await init(block);
        const button = block.querySelector('button');
        const icon = button.querySelector('span');
        const list = block.querySelector('ul');
        const mobile = width < 1024;
        expect(getComputedStyle(block.querySelector('.blog-side-navigation-panel > p > strong')).fontWeight)
          .to.equal(mobile ? '400' : '700');
        if (button.getAttribute('aria-expanded') !== 'false') button.click();
        expect(getComputedStyle(button).marginInlineEnd).to.equal('8px');
        expect(getComputedStyle(list.querySelector('[aria-current="location"]')).fontWeight)
          .to.equal(mobile ? '700' : '800');
        expect(list.querySelector('[aria-current="location"]').getBoundingClientRect().height)
          .to.equal(mobile ? 66 : 48);
        expect(getComputedStyle(list.querySelector('[aria-current="location"]').parentElement)
          .backgroundColor).to.equal('rgba(0, 0, 0, 0)');
        if (mobile) {
          expect(getComputedStyle(block.querySelector('.blog-side-navigation-panel > p')).fontSize).to.equal('16px');
          expect(getComputedStyle(list).borderRadius).to.equal('0px');
          expect(getComputedStyle(list).boxShadow).to.equal('none');
          expect(getComputedStyle(button).borderWidth).to.equal('1px');
          expect(getComputedStyle(button).borderStyle).to.equal('solid');
          expect(getComputedStyle(button).borderColor).to.equal('rgb(218, 218, 218)');
          expect(getComputedStyle(button).borderRadius).to.equal('4px');
          expect(getComputedStyle(button).backgroundColor).to.equal('rgb(248, 248, 248)');
          expect(getComputedStyle(button.parentElement).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
          expect(getComputedStyle(button.parentElement.querySelector('a')).fontWeight).to.equal('700');
        }
        expect(getComputedStyle(icon, '::before').width).to.equal('12px');
        expect(getComputedStyle(icon, '::before').height).to.equal('2px');
        expect(getComputedStyle(icon, '::after').width).to.equal('2px');
        expect(getComputedStyle(icon, '::after').height).to.equal('12px');
        expect(getComputedStyle(icon, '::after').display).not.to.equal('none');
        expect(getComputedStyle(list).borderTopWidth).to.equal(width < 1024 ? '0px' : '2px');
        expect(getComputedStyle(list).borderBottomWidth).to.equal(mobile ? '0px' : '2px');
        button.click();
        expect(getComputedStyle(button).marginInlineEnd).to.equal('8px');
        if (mobile) {
          expect(getComputedStyle(button).borderWidth).to.equal('1px');
          expect(getComputedStyle(button).borderRadius).to.equal('4px');
        }
        expect(getComputedStyle(button).backgroundColor).to.equal('rgb(248, 248, 248)');
        expect(getComputedStyle(button).color).to.equal('rgb(0, 0, 0)');
        expect(getComputedStyle(button).borderColor).to.equal('rgb(218, 218, 218)');
        expect(getComputedStyle(icon, '::before').width).to.equal('6px');
        expect(getComputedStyle(icon, '::before').height).to.equal('2px');
        expect(getComputedStyle(icon, '::after').display).to.equal('none');
        expect(getComputedStyle(icon).borderStyle).to.equal('solid');
        expect(getComputedStyle(icon).borderColor).to.equal('rgb(0, 0, 0)');
        expect(getComputedStyle(icon).borderRadius).to.equal('50%');
        expect(getComputedStyle(list).borderTopWidth).to.equal(width < 1024 ? '0px' : '2px');
        expect(getComputedStyle(list).borderBottomWidth).to.equal(mobile ? '0px' : '2px');
        expect(getComputedStyle(list.querySelector('[aria-current="location"]')).fontWeight)
          .to.equal(mobile ? '700' : '800');
        if (!mobile) {
          expect(getComputedStyle(list.querySelector('[aria-current="location"]').parentElement)
            .backgroundColor).to.equal('rgba(0, 0, 0, 0)');
        }
        for (const item of list.children) {
          expect(item.hidden).to.equal(false);
          expect(getComputedStyle(item).borderWidth).to.equal('0px');
          expect(getComputedStyle(item.querySelector('a')).paddingInlineStart).to.equal('8px');
          expect(getComputedStyle(item.querySelector('a')).paddingInlineEnd).to.equal('8px');
          expect(item.querySelector('a').getBoundingClientRect().height).to.equal(mobile ? 66 : 48);
          if (width < 1024) {
            expect(item.getBoundingClientRect().width).to.be.closeTo(list.clientWidth, 1);
          }
        }
        main.remove();
      }
    } finally {
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('shows mobile links once in order with the active link highlighted when open', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    // A real header keeps the article's headings below the reading line at the top of the page.
    style.textContent = `.blog-header-c2 { min-height: 400px; }${SIDE_NAV_CSS}`;
    document.head.append(style);
    try {
      for (const width of [390, 1023]) {
        await setViewport({ width, height: 1000 });
        for (const count of [3, 4]) {
          const titles = ['First', 'Second', 'Third', 'Fourth'].slice(0, count);
          const { main, block } = buildArticle(titles.map((title) => `<h2>${title}</h2>`).join(''));
          await init(block);
          const button = block.querySelector('button');
          const list = block.querySelector('ul');
          const links = [...list.querySelectorAll('a')];
          expect(block.querySelector('nav').children.length).to.equal(1);
          expect(block.querySelector('.blog-side-navigation-current')).not.to.exist;
          // Open on load: the jump section lists every section in flow.
          expect(button.getAttribute('aria-expanded')).to.equal('true');
          button.focus();
          expect(button.parentElement === links[0].parentElement).to.equal(true);
          expect(links.map((link) => link.textContent)).to.deep.equal(titles);
          expect(links.every((link) => !link.parentElement.hidden)).to.equal(true);
          // The current row is bold only: no fill and no bar.
          expect(getComputedStyle(links[0]).fontWeight).to.equal('700');
          expect(getComputedStyle(links[0].parentElement).backgroundColor)
            .to.equal('rgba(0, 0, 0, 0)');
          expect(getComputedStyle(links[0].parentElement).boxShadow).to.equal('none');
          expect(getComputedStyle(links[1].parentElement).boxShadow).to.equal('none');
          expect(getComputedStyle(links[1]).fontWeight).to.equal('400');
          expect(document.activeElement === button).to.equal(true);
          await setViewport({ width: 1024, height: 1000 });
          await new Promise(requestAnimationFrame);
          // From 1024px three links can't collapse: the toggle leaves the page and focus stays
          // in the list.
          expect(button.isConnected).to.equal(count > 3);
          if (count > 3) expect(button.parentElement).to.equal(links[0].parentElement);
          else expect(document.activeElement === links[0]).to.equal(true);
          expect(getComputedStyle(links[0].parentElement).boxShadow).to.equal('none');
          await setViewport({ width, height: 1000 });
          await new Promise(requestAnimationFrame);
          expect(button.parentElement).to.equal(links[0].parentElement);
          expect(links.every((link) => !link.parentElement.hidden)).to.equal(true);
          expect(block.querySelector('nav').children.length).to.equal(1);
          button.click();
          expect(button.getAttribute('aria-expanded')).to.equal('false');
          expect(button.parentElement).to.equal(links[0].parentElement);
          expect(getComputedStyle(links[0].parentElement).boxShadow).to.equal('none');
          main.remove();
        }
      }
    } finally {
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('stacks the jump bar under a summary that opens the article on mobile and moves its related cards to the end', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    style.textContent = `.blog-header-c2 { min-height: 400px; }${SIDE_NAV_CSS}`;
    document.head.append(style);
    const frame = () => new Promise(requestAnimationFrame);
    const top = (el) => el.getBoundingClientRect().top;
    const bottom = (el) => el.getBoundingClientRect().bottom;
    try {
      await setViewport({ width: 390, height: 1000 });
      for (const count of [3, 1]) {
        const titles = ['First', 'Second', 'Third'].slice(0, count);
        const { main, block } = buildArticle(titles.map((title) => `<h2>${title}</h2><p>Copy</p>`).join(''));
        const article = main.lastElementChild;
        article.insertAdjacentHTML('afterbegin', '<div class="blog-ai-summary" style="height: 300px"></div>');
        block.insertAdjacentHTML('afterend', '<div class="blog-related-content-c2" style="height: 200px"></div>');
        const related = main.querySelector('.blog-related-content-c2');
        await init(block);
        await frame();
        const summary = article.querySelector('.blog-ai-summary');
        const panel = block.querySelector('.blog-side-navigation-panel');
        const label = panel.querySelector(':scope > p');
        const nav = block.querySelector('nav');
        const button = block.querySelector('button');
        expect(getComputedStyle(article, '::before').content).to.equal('none');
        expect(getComputedStyle(nav).borderBottom).to.equal('2px dotted rgb(218, 218, 218)');
        // Below 1024px the cards wait at the article's end, whether the jump list is open or not,
        // and the jump section ends with its list.
        for (const expanded of count > 1 ? ['false', 'true', 'false'] : [null]) {
          if (expanded && button.getAttribute('aria-expanded') !== expanded) button.click();
          await frame();
          expect(article.lastElementChild === related).to.equal(true);
          expect(related.dataset.placement).to.equal('end');
          expect(panel.lastElementChild === nav).to.equal(true);
          expect(top(label)).to.be.closeTo(bottom(summary) + 48, 1);
          const panelEnd = bottom(nav) + parseFloat(getComputedStyle(nav).marginBlockEnd);
          expect(top(article.querySelector('.content'))).to.be.closeTo(panelEnd + 24, 1);
        }
        await setViewport({ width: 1024, height: 1000 });
        await frame();
        expect(related.parentElement === panel).to.equal(true);
        expect(related.dataset.placement).to.equal('rail');
        expect(getComputedStyle(related).display).to.equal('block');
        expect(top(summary)).to.be.closeTo(top(label), 1);
        await setViewport({ width: 390, height: 1000 });
        await frame();
        expect(article.lastElementChild === related).to.equal(true);
        expect(related.dataset.placement).to.equal('end');
        main.remove();
      }
    } finally {
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('opens a summary-less article with the jump label a page margin under the sheet on mobile, with no rule above it', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    style.textContent = `.blog-header-c2 { min-height: 400px; }${SIDE_NAV_CSS}`;
    document.head.append(style);
    const frame = () => new Promise(requestAnimationFrame);
    const top = (el) => el.getBoundingClientRect().top;
    const bottom = (el) => el.getBoundingClientRect().bottom;
    try {
      await setViewport({ width: 390, height: 1000 });
      const { main, block } = buildArticle('<h2>First</h2><p>Copy</p><h2>Second</h2><p>Copy</p>');
      const header = main.firstElementChild;
      const article = main.lastElementChild;
      header.classList.add('blog-divider-frame');
      await init(block);
      await frame();
      const panel = block.querySelector('.blog-side-navigation-panel');
      const label = panel.querySelector(':scope > p');
      // The sheet's top edge is the default overlap above the header section's end.
      expect(top(label) - (bottom(header) - 32)).to.be.closeTo(24, 1);
      expect([getComputedStyle(label).borderTopStyle, getComputedStyle(label).paddingTop]).to.deep.equal(['none', '0px']);
      const last = panel.lastElementChild;
      expect(top(article.querySelector('.content')))
        .to.be.closeTo(bottom(last) + parseFloat(getComputedStyle(last).marginBlockEnd) + 24, 1);
      // Before the panel measures itself, the reserve drops what the label drops: its rule, its
      // top padding and the 8px it moves up.
      const textTop = () => {
        const { borderTopWidth, paddingTop } = getComputedStyle(label);
        return top(label) + parseFloat(borderTopWidth) + parseFloat(paddingTop);
      };
      const measured = main.style.getPropertyValue('--blog-c2-side-navigation-block-size');
      main.style.removeProperty('--blog-c2-side-navigation-block-size');
      const pending = parseFloat(getComputedStyle(article).marginBlockStart);
      const framedText = textTop();
      header.classList.remove('blog-divider-frame');
      expect(getComputedStyle(label).borderTopStyle).to.equal('dotted');
      expect(parseFloat(getComputedStyle(article).marginBlockStart) - pending)
        .to.be.closeTo(textTop() - framedText, 0.5);
      header.classList.add('blog-divider-frame');
      main.style.setProperty('--blog-c2-side-navigation-block-size', measured);
      // A summary that opens the article keeps the label's rule.
      article.insertAdjacentHTML('afterbegin', '<div class="blog-ai-summary" style="height: 300px"></div>');
      expect(getComputedStyle(label).borderTopStyle).to.equal('dotted');
      main.remove();
    } finally {
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('keeps a summary first on mobile while related content authored before it waits', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    style.textContent = SIDE_NAV_CSS;
    document.head.append(style);
    const { main, block } = buildArticle('<h2>First</h2><p>Copy</p><h2>Second</h2><p>Copy</p>');
    try {
      await setViewport({ width: 390, height: 1000 });
      const article = main.querySelector(':scope > .section:last-child');
      article.insertAdjacentHTML('afterbegin', '<div class="blog-related-content-c2" hidden></div>'
        + '<div class="blog-ai-summary" style="height: 300px"></div>');
      main.insertAdjacentHTML('beforeend', '<div class="section" data-status="pending"></div>');
      const pending = main.lastElementChild;
      await init(block);
      await new Promise(requestAnimationFrame);
      expect(article.classList.contains('blog-article-start')).to.equal(true);
      const summary = article.querySelector('.blog-ai-summary');
      const waiting = [article, summary].map((el) => el.getBoundingClientRect().top);
      expect(getComputedStyle(article, '::before').content).to.equal('none');

      delete pending.dataset.status;
      document.dispatchEvent(new Event(MILO_EVENTS.DEFERRED));
      await waitFor(() => block.querySelectorAll('nav a').length === 2);
      await new Promise(requestAnimationFrame);
      // The cards wait at the article's end below 1024px, so the summary stays first.
      expect(article.lastElementChild.classList.contains('blog-related-content-c2')).to.equal(true);
      expect(article.firstElementChild).to.equal(summary);
      expect([article, summary].map((el) => el.getBoundingClientRect().top)).to.deep.equal(waiting);
    } finally {
      main.remove();
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('moves the related cards right after the tags that close the article below 1024px, and back to the rail from 1024px', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    style.textContent = SIDE_NAV_CSS;
    document.head.append(style);
    const frame = () => new Promise(requestAnimationFrame);
    try {
      await setViewport({ width: 390, height: 1000 });
      const { main, block } = buildArticle('<h2>First</h2><p>Copy</p><h2>Second</h2><p>Copy</p>');
      main.insertAdjacentHTML('beforeend', '<div class="section"><div class="blog-tag-cta">Explore related resources</div>'
        + '<div class="faq">Questions</div><div class="card-metadata"></div></div>'
        + '<div class="section"><div class="metadata"></div></div>');
      block.insertAdjacentHTML('afterend', '<div class="blog-related-content-c2"></div>');
      const related = main.querySelector('.blog-related-content-c2');
      const tags = main.querySelector('.blog-tag-cta');
      await init(block);
      await frame();
      expect(tags.nextElementSibling).to.equal(related);
      expect(related.dataset.placement).to.equal('end');
      await setViewport({ width: 1024, height: 1000 });
      await frame();
      expect(related.parentElement).to.equal(block.querySelector('.blog-side-navigation-panel'));
      expect(related.dataset.placement).to.equal('rail');
      await setViewport({ width: 1023, height: 1000 });
      await frame();
      expect(tags.nextElementSibling).to.equal(related);
      expect(related.dataset.placement).to.equal('end');
      expect(block.contains(related)).to.equal(false);
    } finally {
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('ignores header, recommendation, footer, hidden and non-H2 headings', async () => {
    const { main, block } = buildArticle(
      '<h3>Subheading</h3><h2 hidden>Hidden heading</h2><h2> </h2><h2>Article section</h2>',
    );
    main.querySelector('.blog-header-c2').insertAdjacentHTML('beforeend', '<h2>Header heading</h2>');
    main.insertAdjacentHTML('beforeend', '<div class="section"><div class="text">'
      + '<h2>Recommended for you</h2></div><div class="fragment"><div class="section">'
      + '<div class="content"><h2>Footer promotion</h2></div></div></div></div>');
    await init(block);
    expect([...block.querySelectorAll('a')].map((link) => link.textContent))
      .to.deep.equal(['Article section']);
  });

  it('hides the block when there are no article H2s', async () => {
    const { block } = buildArticle('<p>A short article.</p>');
    await init(block);
    expect(block.hidden).to.equal(true);
    expect(block.querySelector('nav')).not.to.exist;
    expect(document.querySelector('.blog-article-section')).not.to.exist;
  });

  it('includes authored recommendations without moving the footer promo into the rail layout', async () => {
    const { main, block } = buildArticle('<h2>Article section</h2><p>Final paragraph.</p>');
    const section = main.querySelector('.content').parentElement;
    section.id = 'article-body';
    section.insertAdjacentHTML('beforebegin', '<div class="section"><div class="content">'
      + '<p>Introduction.</p></div></div><div class="section"><div class="table">Table</div></div>');
    section.insertAdjacentHTML('beforeend', '<div class="text"><h2>Recommended for you</h2></div>'
      + '<div class="card-metadata"></div>');
    main.insertAdjacentHTML('beforeend', '<div class="section" data-footer-promo><div class="fragment">Footer</div></div>');
    const recommended = main.querySelector('.text');
    const footer = main.lastElementChild;
    await init(block);
    const article = [...main.querySelectorAll(':scope > .blog-article-section')];
    expect(block.closest('.section')).to.equal(main.firstElementChild);
    expect(article.length).to.equal(3);
    expect(article[0].classList.contains('blog-article-start')).to.equal(true);
    expect(article.at(-1)).to.equal(section);
    expect(section.classList.contains('blog-article-end')).to.equal(true);
    expect(section.parentElement).to.equal(main);
    expect(section.id).to.equal('article-body');
    expect(recommended.parentElement).to.equal(section);
    expect(section.querySelector('.content > h2').classList.contains('heading-3')).to.equal(true);
    expect(recommended.querySelector('h2').classList.contains('heading-3')).to.equal(false);
    expect(main.lastElementChild).to.equal(footer);
    expect(footer.classList.contains('blog-article-section')).to.equal(false);
    expect(main.querySelectorAll('#article-body').length).to.equal(1);
  });

  it('includes block-only sections after the last copy and skips metadata-only and hidden sections', async () => {
    const { main, block } = buildArticle('<h2>Article section</h2><p>Final copy.</p>');
    main.insertAdjacentHTML('beforeend', '<div class="section"><div class="card-metadata"></div></div>'
      + '<div class="section"><div class="blog-tag-cta">Explore related resources</div></div>'
      + '<div class="section"><div class="blog-related-content-card">Related article</div></div>'
      + '<div class="section"><div class="blog-author">Author biography</div>'
      + '<div class="section-metadata"></div></div>'
      + '<div class="section"><div class="metadata"></div><div class="section-metadata"></div></div>'
      + '<div class="section" hidden><div class="content"><h2>Hidden section</h2></div></div>'
      + '<div class="section" data-footer-promo><div class="content">Footer promo</div></div>');
    const metadata = main.querySelector('.card-metadata').parentElement;
    const pageMetadata = main.querySelector('.metadata').parentElement;
    const hiddenSection = main.querySelector('.section[hidden]');
    const footerPromo = main.lastElementChild;
    await init(block);
    const article = [...main.querySelectorAll(':scope > .blog-article-section')];
    expect(article.map((section) => section.firstElementChild.className))
      .to.deep.equal(['content', 'blog-tag-cta', 'blog-related-content-card', 'blog-author']);
    expect(main.querySelector('.blog-article-end > .blog-author + .section-metadata')).to.exist;
    [metadata, pageMetadata, hiddenSection, footerPromo].forEach((section) => {
      expect(section.parentElement).to.equal(main);
      expect(section.classList.contains('blog-article-section')).to.equal(false);
    });
    expect(block.querySelectorAll('nav a').length).to.equal(1);
  });

  it('discovers related content hidden while waiting to move into the sidenav', async () => {
    const { main, block } = buildArticle('<h2>Article section</h2><p>Article copy.</p>');
    main.querySelector('.content').parentElement.insertAdjacentHTML(
      'beforebegin',
      '<div class="section"><div class="blog-related-content-c2" hidden '
      + 'data-related-content-initialized="true">Related articles</div></div>',
    );
    const related = main.querySelector('.blog-related-content-c2');
    await init(block);
    expect(related.parentElement).to.equal(block.querySelector('.blog-side-navigation-panel'));
    await init(block);
    expect(related.parentElement).to.equal(block.querySelector('.blog-side-navigation-panel'));
    expect(main.querySelectorAll('.blog-article-start').length).to.equal(1);
    expect(block.querySelectorAll('nav a').length).to.equal(1);
  });

  it('moves related content placed beside it in its own section into the sidenav', async () => {
    const { main, block } = buildArticle('<h2>Article section</h2><p>Article copy.</p>');
    block.insertAdjacentHTML(
      'afterend',
      '<div class="blog-related-content-c2" hidden data-related-content-initialized="true">Related articles</div>',
    );
    const related = main.querySelector('.blog-related-content-c2');
    await init(block);
    expect(related.parentElement).to.equal(block.querySelector('.blog-side-navigation-panel'));
    expect(block.querySelectorAll('nav a').length).to.equal(1);
  });

  describe('authored in its own section', () => {
    function buildOwnSection(header = true) {
      const main = document.createElement('main');
      main.innerHTML = `<div class="section">${header ? '<div class="blog-header-c2"><h1>Article title</h1></div>'
        : '<div class="content"><h1>Article title</h1></div>'}</div>`
        + '<div class="section"><div class="blog-side-navigation-c2"><div><div>On this page</div></div></div>'
        + '<div class="blog-related-content-c2" hidden data-related-content-initialized="true">Related articles</div>'
        + '</div><div class="section"><div class="content"><h2>Article section</h2><p>Article copy.</p></div></div>';
      document.body.append(main);
      const [headerSection, navigationSection, articleSection] = main.children;
      return { main, block: main.querySelector('.blog-side-navigation-c2'), headerSection, navigationSection, articleSection };
    }

    it('moves next to the header with the related content beside it', async () => {
      const { main, block, headerSection, navigationSection, articleSection } = buildOwnSection();
      const related = main.querySelector('.blog-related-content-c2');
      await init(block);
      expect(block.closest('.section')).to.equal(headerSection);
      expect(block.previousElementSibling).to.equal(main.querySelector('.blog-header-c2'));
      expect(block.hidden).to.equal(false);
      expect(block.querySelector('.blog-side-navigation-panel > p').textContent).to.equal('On this page');
      expect(related.parentElement).to.equal(block.querySelector('.blog-side-navigation-panel'));
      expect(navigationSection.children.length).to.equal(0);
      expect(navigationSection.classList.contains('blog-article-section')).to.equal(false);
      expect(articleSection.classList.contains('blog-article-start')).to.equal(true);
      expect(block.querySelectorAll('nav a').length).to.equal(1);
    });

    it('keeps one block in the header section, as milo\'s preflight asks, with analytics unchanged', async () => {
      const { main, block, headerSection } = buildOwnSection();
      const header = main.querySelector('.blog-header-c2');
      header.dataset.block = '';
      block.dataset.block = '';
      await init(block);
      expect(headerSection.children.length).to.equal(1);
      expect([...headerSection.firstElementChild.children]).to.deep.equal([header, block]);
      expect(checkSingleBlock(document).status).to.equal(STATUS.PASS);
      decorateSectionAnalytics(headerSection, 0, getConfig());
      expect(header.getAttribute('daa-lh')).to.equal('b1|blog-header-c2');
      expect(block.getAttribute('daa-lh')).to.equal('b2|blog-side-navig');
    });

    it('stays where it is in the header section', async () => {
      const { main, block } = buildArticle('<h2>Article section</h2><p>Article copy.</p>');
      const header = main.querySelector('.blog-header-c2');
      header.before(block);
      await init(block);
      expect(block.nextElementSibling).to.equal(header);
      expect(block.querySelectorAll('nav a').length).to.equal(1);
    });

    [
      ['after it', false, false],
      ['before it', true, false],
      ['after it, the header grouped first', false, true],
    ].forEach(([where, before, headerFirst]) => {
      it(`keeps one block when authored beside the header in its section, ${where}`, async () => {
        const { main, block } = buildArticle('<h2>Article section</h2><p>Article copy.</p>');
        const header = main.querySelector('.blog-header-c2');
        if (before) header.before(block);
        // The header's own init groups it first when it loads before the navigation.
        if (headerFirst) groupHeader(header);
        await init(block);
        const [headerSection] = main.children;
        expect(headerSection.children.length).to.equal(1);
        expect([...headerSection.firstElementChild.children])
          .to.deep.equal(before ? [block, header] : [header, block]);
        expect(checkSingleBlock(document).status).to.equal(STATUS.PASS);
      });
    });

    it('stays in its own section without a header', async () => {
      const { block, navigationSection } = buildOwnSection(false);
      await init(block);
      expect(block.parentElement).to.equal(navigationSection);
      expect(block.hidden).to.equal(true);
    });
  });

  [
    '<div class="section blog-layout-end"><div class="section-metadata"></div></div>',
    '<div class="section"><div class="section-metadata"><div><div>Style</div>'
      + '<div>blog-layout-end</div></div></div></div>',
  ].forEach((boundary, index) => {
    it(`stops layout and jump links at the boundary from ${index ? 'authored metadata' : 'a decorated class'}`, async () => {
      const { main, block } = buildArticle('<h2>Article section</h2><p>Final copy.</p>');
      main.insertAdjacentHTML('beforeend', `${boundary}<div class="section">`
        + '<div class="content"><h2>Outside the blog layout</h2></div>'
        + '<div class="blog-related-content-c2">Outside related content</div></div>');
      const outside = main.lastElementChild;
      await init(block);
      expect(main.querySelectorAll('.blog-article-section').length).to.equal(1);
      expect(outside.parentElement).to.equal(main);
      expect(outside.classList.contains('blog-article-section')).to.equal(false);
      expect(outside.querySelector('.blog-related-content-c2')).to.exist;
      expect(block.querySelector('.blog-related-content-c2')).not.to.exist;
      expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
        .to.deep.equal(['Article section']);
    });
  });

  it('stops at the site footer even when it is placed inside main', async () => {
    const { main, block } = buildArticle('<h2>Article section</h2>');
    main.insertAdjacentHTML('beforeend', '<footer><div class="content"><h2>Footer heading</h2></div></footer>');
    const footer = main.lastElementChild;
    await init(block);
    expect(footer.parentElement).to.equal(main);
    expect(footer.classList.contains('blog-article-section')).to.equal(false);
    expect(block.querySelectorAll('nav a').length).to.equal(1);
  });

  it('contains the final paragraph margin so the layout reaches the footer at every size', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    const footer = document.createElement('footer');
    style.textContent = `${SIDE_NAV_CSS}
      body { margin: 0; } .content p { margin: 0 0 18px; }`;
    document.head.append(style);
    const { main, block } = buildArticle('<h2>Article section</h2><p>Final paragraph.</p>');
    footer.style.height = '20px';
    main.after(footer);
    try {
      await init(block);
      const articleEnd = main.querySelector('.blog-article-end');
      for (const width of [375, 1023, 1024, 1440]) {
        await setViewport({ width, height: 900 });
        expect(articleEnd.getBoundingClientRect().bottom)
          .to.be.closeTo(footer.getBoundingClientRect().top, 0.01);
      }
    } finally {
      footer.remove();
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('uses a compact sticky rail on tablet, a wider desktop layout, and a full-width jump bar on mobile', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    style.textContent = `body { margin: 0; }
      .blog-header-c2 { min-height: 200px; }
      ${SIDE_NAV_CSS}`;
    document.head.append(style);
    const frame = () => new Promise(requestAnimationFrame);
    try {
      await setViewport({ width: 1440, height: 1000 });
      const { main, block } = buildArticle(
        '<h2>Article section</h2><p>Article content.</p><h2>Second</h2><h2>Third</h2><h2>Fourth</h2>',
      );
      await init(block);
      const panel = block.querySelector('.blog-side-navigation-panel');
      const article = main.querySelector('.blog-article-start');
      const headerSection = main.firstElementChild;
      const listStyle = getComputedStyle(block.querySelector('nav > ul'));
      expect(listStyle.borderRadius).to.equal('12px');
      expect(listStyle.border).to.equal('2px dotted rgb(218, 218, 218)');
      const links = [...block.querySelectorAll('nav a')];
      expect(links.map((link) => getComputedStyle(link).color)).to.deep.equal(links.map((link) => (
        link.getAttribute('aria-current') === 'location' ? 'rgb(0, 0, 0)' : 'rgba(0, 0, 0, 0.64)'
      )));
      expect(links.filter((link) => link.hasAttribute('aria-current'))).to.have.length(1);
      expect(listStyle.backgroundColor).to.equal('rgb(255, 255, 255)');
      expect(listStyle.boxShadow).to.equal('rgba(0, 0, 0, 0.08) 1px 1px 4px 0px');
      // The navigation stays in the header section and the article stays in main.
      expect(block.closest('.section')).to.equal(headerSection);
      expect(article.parentElement).to.equal(main);
      expect(getComputedStyle(block).position).to.equal('absolute');
      expect(getComputedStyle(panel).position).to.equal('sticky');
      expect(getComputedStyle(panel).overflowY).to.equal('auto');
      expect(getComputedStyle(block.querySelector('[aria-current="location"]'))
        .borderInlineStartWidth).to.equal('0px');
      expect(getComputedStyle(block.querySelector('[aria-current="location"]').parentElement)
        .backgroundColor).to.equal('rgba(0, 0, 0, 0)');
      expect(block.getBoundingClientRect().width).to.be.at.most(280);
      expect(article.getBoundingClientRect().left)
        .to.be.closeTo(block.getBoundingClientRect().right + 56, 1);
      expect(article.getBoundingClientRect().top)
        .to.be.closeTo(panel.getBoundingClientRect().top, 1);
      expect(panel.getBoundingClientRect().top)
        .to.be.at.least(main.querySelector('.blog-header-c2').getBoundingClientRect().bottom);
      expect(main.querySelector('.content').getBoundingClientRect().width)
        .to.equal(article.getBoundingClientRect().width);
      for (const width of [1440, 1600, 2000]) {
        await setViewport({ width, height: 1000 });
        // C2 spans the viewport and insets the rail and article by the grid margin.
        const gutter = parseFloat(getComputedStyle(article).marginInlineEnd);
        expect(gutter).to.be.greaterThan(0);
        expect(block.getBoundingClientRect().left).to.be.closeTo(gutter, 1);
        expect(article.getBoundingClientRect().left)
          .to.be.closeTo(block.getBoundingClientRect().right + 56, 1);
        expect(article.getBoundingClientRect().right)
          .to.be.closeTo(document.documentElement.clientWidth - gutter, 1);
      }
      panel.insertAdjacentHTML('beforeend', '<div class="blog-related-content-c2" style="height: 80px"></div>');
      article.style.minHeight = '1800px';
      main.insertAdjacentHTML('beforeend', '<div class="section" style="height: 1000px"></div>');
      await frame();
      await frame();
      scrollStub.callThrough();
      window.scrollTo({ top: 400, behavior: 'instant' });
      await frame();
      const stickyTop = parseFloat(getComputedStyle(panel).top);
      expect(panel.getBoundingClientRect().top).to.be.closeTo(stickyTop, 1);
      // The track spans the article, so the rail stops at the end of the article.
      const contentEnd = article.getBoundingClientRect().bottom;
      expect(block.getBoundingClientRect().bottom).to.be.closeTo(contentEnd, 1);
      window.scrollTo({ top: contentEnd + window.scrollY - 60, behavior: 'instant' });
      await frame();
      // The panel stops the article's end spacing above the end of the track.
      expect(panel.getBoundingClientRect().bottom).to.be.closeTo(
        block.getBoundingClientRect().bottom - parseFloat(getComputedStyle(block).paddingBlockEnd),
        1,
      );
      expect(parseFloat(getComputedStyle(block).paddingBlockEnd)).to.be.greaterThan(0);
      window.scrollTo({ top: 0, behavior: 'instant' });
      await frame();
      for (const width of [1279, 1024, 1023, 390, 458, 1440, 390]) {
        await setViewport({ width, height: 1000 });
        await frame();
        const nav = block.querySelector('nav');
        if (width < 1024) {
          expect(getComputedStyle(panel).display).to.equal('contents');
          expect(getComputedStyle(nav).position).to.equal('sticky');
          expect(article.getBoundingClientRect().top)
            .to.be.greaterThan(nav.getBoundingClientRect().bottom);
          expect(nav.classList.contains('is-floating')).to.equal(false);
          expect(nav.getBoundingClientRect().width).to.be.closeTo(width, 1);
          expect(nav.getBoundingClientRect().left).to.be.closeTo(0, 1);
          expect(nav.getBoundingClientRect().right).to.be.closeTo(width, 1);
          // The label, the rows and the article share the page margin: C2's 24px on phones,
          // which the template holds to 1023px (this test loads no template).
          const label = block.querySelector('.blog-side-navigation-panel > p');
          const margin = parseFloat(getComputedStyle(label).paddingInlineStart);
          if (width < 1023) expect(margin).to.equal(24);
          // With the 8px link padding, the rows' text lines up with the label's.
          expect(nav.querySelector('ul').getBoundingClientRect().width)
            .to.be.closeTo(nav.getBoundingClientRect().width - 2 * (margin - 8), 1);
          expect(main.querySelector('.content').getBoundingClientRect().left).to.be.closeTo(margin, 1);
          expect(main.querySelector('.content').getBoundingClientRect().width)
            .to.be.closeTo(width - 2 * margin, 1);
          const button = block.querySelector('button');
          for (const expanded of [false, true]) {
            if (button.getAttribute('aria-expanded') !== String(expanded)) button.click();
            expect(button.hidden).to.equal(false);
            expect(button.getBoundingClientRect().width).to.equal(32);
            expect(button.getBoundingClientRect().left).to.be.at.least(0);
            expect(button.getBoundingClientRect().right).to.be.at.most(width);
            const link = button.parentElement.querySelector('a')
              || button.parentElement.querySelector('.blog-side-navigation-label');
            const text = link.querySelector('span') || link;
            const textLeft = link.getBoundingClientRect().left
              + parseFloat(getComputedStyle(link).paddingInlineStart);
            const title = block.querySelector('.blog-side-navigation-panel > p');
            expect(textLeft).to.be.closeTo(title.getBoundingClientRect().left
              + parseFloat(getComputedStyle(title).paddingInlineStart), 1);
            expect(text.getBoundingClientRect().right)
              .to.be.at.most(button.getBoundingClientRect().left);
            expect(button.getBoundingClientRect().right).to.be.closeTo(width - margin, 1);
          }
        } else {
          const gap = width < 1280 ? 32 : 56;
          expect(getComputedStyle(block.querySelector('.blog-side-navigation-panel > p')).marginBlockEnd)
            .to.equal('24px');
          expect(getComputedStyle(panel).position).to.equal('sticky');
          expect(getComputedStyle(nav).position).to.equal('relative');
          expect(nav.classList.contains('is-floating')).to.equal(false);
          expect(getComputedStyle(nav).backdropFilter).to.equal('none');
          expect(article.getBoundingClientRect().left)
            .to.be.closeTo(block.getBoundingClientRect().right + gap, 1);
          expect(article.getBoundingClientRect().top)
            .to.be.closeTo(panel.getBoundingClientRect().top, 1);
          expect(block.getBoundingClientRect().width).to.be.at.most(280);
          const related = block.querySelector('.blog-related-content-c2');
          expect(related.getBoundingClientRect().left).to.equal(block.getBoundingClientRect().left);
          expect(related.getBoundingClientRect().width)
            .to.equal(block.getBoundingClientRect().width);
          window.scrollTo({ top: 400, behavior: 'instant' });
          await frame();
          expect(panel.getBoundingClientRect().top).to.be.closeTo(stickyTop, 1);
          window.scrollTo({ top: 0, behavior: 'instant' });
          await frame();
        }
        expect(document.documentElement.scrollWidth).to.be.at.most(width);
      }
    } finally {
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('keeps the article in place on mobile while a 2, 3 or 4 link list waits for its sections', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const long = 'A detailed heading about choosing the right automation approach for your business and customers';
    // Titles too long for one line wrap in the open list, or take two lines when it is closed.
    // A label replaces its heading's text; without a list the headings' own text shows.
    const cases = [
      ...[2, 3, 4].map((count) => ({
        name: `${count} short titles`,
        titles: ['One', 'Two', 'Three', 'Four'].slice(0, count),
      })),
      { name: 'a long title', titles: [long, 'Second section'] },
      {
        name: 'a long label on a short heading, before milo wraps the text',
        titles: ['Overview', 'Second section'],
        labels: [long, 'Second section'],
        unwrapped: true,
      },
      { name: 'a short label on a long heading', titles: [long, 'Second section'], labels: ['Overview', 'Second section'] },
      { name: 'a long heading and no list', titles: [long, 'Second section'], labels: [] },
      { name: 'a long title, closed', titles: [long, 'Second section', 'Third'], collapsed: true },
      { name: 'a long title, measured as the header shows', titles: [long, 'Two'], headerLoads: true },
      { name: 'a long title, authored in its own section', titles: [long, 'Two'], ownSection: true },
    ];
    // The article's move once the navigation is built, for each case that moved it.
    const moves = {};
    let style;
    try {
      await setViewport({ width: 390, height: 800 });
      for (const [look, css] of [['', SIDE_NAV_CSS], [' with the template', ARTICLE_CSS]]) {
        style = document.createElement('style');
        style.textContent = css;
        document.head.append(style);
        for (const item of cases) {
          const {
            name, titles, labels = titles, unwrapped, collapsed = false, headerLoads, ownSection,
          } = item;
          // Starts like a real article (no heading margin collapsing through the article column).
          const content = `<div>Intro</div>${titles.map((title) => `<h2>${title}</h2>`).join('')}`;
          const { main, block } = buildArticle(content);
          block.classList.toggle('collapsed', collapsed);
          if (labels.length) {
            block.innerHTML = '<div><div>On this page</div></div>'
              + `<div><div><ol>${labels.map((label) => `<li>${label}</li>`).join('')}</ol></div></div>`;
          }
          const [headerSection, articleSection] = main.children;
          // Milo loads a navigation authored in its own section after the header's section.
          const navigationSection = ownSection && document.createElement('div');
          if (navigationSection) {
            navigationSection.className = 'section';
            navigationSection.dataset.status = 'decorated';
            headerSection.after(navigationSection);
            navigationSection.append(block);
          }
          const text = articleSection.querySelector('.content');
          // Milo wraps a section's text in .content as the section loads.
          if (unwrapped) text.replaceWith(...text.childNodes);
          articleSection.dataset.status = 'pending';
          // A navigation in the header's section initializes while milo hides that section.
          if (headerLoads) headerSection.dataset.status = 'decorated';
          await init(block);
          const article = main.querySelector('.blog-article-start');
          expect(article.classList.contains('blog-article-section')).to.equal(true);
          if (unwrapped) {
            text.append(...articleSection.childNodes);
            articleSection.append(text);
          }
          if (headerLoads) {
            // Milo shows the header's section, then loads the next one.
            delete headerSection.dataset.status;
            await Promise.resolve();
          }
          if (navigationSection) delete navigationSection.dataset.status;
          // The section is shown once loaded, before the deferred navigation initializes.
          delete articleSection.dataset.status;
          const pendingTop = article.getBoundingClientRect().top;
          expect(pendingTop).to.be.greaterThan(0);
          document.dispatchEvent(new Event(MILO_EVENTS.DEFERRED));
          await waitFor(() => block.querySelectorAll('nav a').length === titles.length);
          expect(block.querySelector('button').getAttribute('aria-expanded'))
            .to.equal(String(!collapsed));
          const move = article.getBoundingClientRect().top - pendingTop;
          if (Math.abs(move) > 1) moves[`${name}${look}`] = `${pendingTop} to ${pendingTop + move}`;
          main.remove();
        }
        style.remove();
      }
      expect(moves).to.deep.equal({});
    } finally {
      style?.remove();
      await setViewport(originalViewport);
    }
  });

  it('keeps the article in place on mobile while milo loads the first sections in parallel', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const frame = () => new Promise(requestAnimationFrame);
    const style = document.createElement('style');
    style.textContent = ARTICLE_CSS;
    document.head.append(style);
    // Where the article and its text moved once the navigation was built, for each case that moved.
    const moves = {};
    try {
      await setViewport({ width: 412, height: 823 });
      for (const ownSection of [false, true]) {
        for (const summary of [false, true]) {
          const name = `${ownSection ? 'in its own section' : 'in the header section'}`
            + `${summary ? ', after a summary' : ''}`;
          const { main, block } = buildArticle('<p>Intro</p><h2>First section</h2><p>Copy</p>'
            + '<h2>Second section</h2><p>Copy</p>');
          const [headerSection, articleSection] = main.children;
          if (summary) {
            articleSection.insertAdjacentHTML('afterbegin', '<div class="blog-ai-summary" style="height: 300px"></div>');
          }
          const sections = [...main.children];
          if (ownSection) {
            const navigationSection = document.createElement('div');
            navigationSection.className = 'section';
            navigationSection.append(block);
            headerSection.after(navigationSection);
            sections.splice(1, 0, navigationSection);
          }
          // Milo decorates the first sections at once, so none is pending, and shows each once it
          // and the ones before it have loaded.
          sections.forEach((section) => { section.dataset.status = 'decorated'; });
          await init(block);
          for (const section of sections) {
            delete section.dataset.status;
            await Promise.resolve();
          }
          const text = articleSection.querySelector('.content');
          const tops = () => [articleSection, text].map((item) => item.getBoundingClientRect().top);
          const shown = tops();
          await frame();
          await frame();
          document.dispatchEvent(new Event(MILO_EVENTS.DEFERRED));
          await waitFor(() => block.querySelectorAll('nav a').length === 2);
          await frame();
          await frame();
          const built = tops();
          if (built.some((top, index) => Math.abs(top - shown[index]) > 1)) {
            moves[name] = `${shown.join(', ')} to ${built.join(', ')}`;
          }
          main.remove();
        }
      }
      expect(moves).to.deep.equal({});
    } finally {
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('builds the navigation once milo has loaded, even when a section loaded in parallel failed', async () => {
    const { main, block } = buildArticle('<h2>First section</h2><p>Copy</p><h2>Second section</h2>');
    const [headerSection, articleSection] = main.children;
    // Milo keeps a section that failed to load hidden, with its status, and loads the rest.
    main.insertAdjacentHTML('beforeend', '<div class="section" data-status="decorated">'
      + '<div class="text">Failed</div></div>');
    headerSection.dataset.status = 'decorated';
    articleSection.dataset.status = 'decorated';
    await init(block);
    expect(block.classList.contains('is-pending')).to.equal(true);
    delete headerSection.dataset.status;
    delete articleSection.dataset.status;
    document.dispatchEvent(new Event(MILO_EVENTS.DEFERRED));
    await waitFor(() => block.querySelectorAll('nav a').length === 2);
    expect(block.classList.contains('is-pending')).to.equal(false);
  });

  it('builds a navigation that loads after milo has loaded, even when a section failed', async () => {
    const { main, block } = buildArticle('<h2>First section</h2><p>Copy</p><h2>Second section</h2>');
    main.insertAdjacentHTML('beforeend', '<div class="section" data-status="decorated">'
      + '<div class="text">Failed</div></div>');
    // The header builds its navigation on milo's deferred event when it didn't need one sooner.
    const { deferredPromise } = window.milo;
    window.milo.deferredPromise = Promise.resolve(true);
    try {
      await init(block);
      await waitFor(() => block.querySelectorAll('nav a').length === 2);
      expect(block.classList.contains('is-pending')).to.equal(false);
    } finally {
      window.milo.deferredPromise = deferredPromise;
    }
  });

  it('builds the navigation once when milo sends its deferred event and then resolves its promise', async () => {
    const { main, block } = buildArticle('<h2>First section</h2><p>Copy</p><h2>Second section</h2>');
    block.innerHTML = '<div><div>On this page</div></div>';
    const [headerSection, articleSection] = main.children;
    const { deferredPromise } = window.milo;
    let resolveDeferred;
    window.milo.deferredPromise = new Promise((resolve) => { resolveDeferred = resolve; });
    try {
      headerSection.dataset.status = 'decorated';
      articleSection.dataset.status = 'decorated';
      await init(block);
      delete headerSection.dataset.status;
      delete articleSection.dataset.status;
      document.dispatchEvent(new Event(MILO_EVENTS.DEFERRED));
      const panel = block.firstElementChild;
      expect(block.querySelectorAll('nav a').length).to.equal(2);
      resolveDeferred(true);
      await window.milo.deferredPromise;
      expect(block.firstElementChild).to.equal(panel);
    } finally {
      window.milo.deferredPromise = deferredPromise;
    }
  });

  it('hides internal scrollbars without clipping long navigation or keyboard focus', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    style.textContent = SIDE_NAV_CSS;
    document.head.append(style);
    try {
      for (const width of [390, 1023, 1024, 1440]) {
        await setViewport({ width, height: 400 });
        const content = Array.from({ length: 12 }, (_, index) => `<h2>Section ${index}</h2>`)
          .join('');
        const { main, block } = buildArticle(content);
        await init(block);
        main.querySelector('.blog-article-start').style.minHeight = '2000px';
        const button = block.querySelector('button');
        if (button.getAttribute('aria-expanded') === 'false') button.click();
        await new Promise(requestAnimationFrame);
        const scroller = width < 1024
          ? block.querySelector('nav') : block.querySelector('.blog-side-navigation-panel');
        expect(getComputedStyle(scroller).overflowY).to.equal('auto');
        expect(getComputedStyle(scroller).scrollbarWidth).to.equal('none');
        expect(getComputedStyle(scroller, '::-webkit-scrollbar').display).to.equal('none');
        expect(scroller.scrollHeight).to.be.greaterThan(scroller.clientHeight);
        expect(scroller.offsetWidth).to.equal(scroller.clientWidth);
        scroller.scrollTop = 40;
        expect(scroller.scrollTop).to.equal(40);
        const lastLink = block.querySelector('nav > ul > li:last-child > a');
        lastLink.focus();
        expect(document.activeElement).to.equal(lastLink);
        expect(lastLink.getBoundingClientRect().top)
          .to.be.at.least(scroller.getBoundingClientRect().top);
        expect(lastLink.getBoundingClientRect().bottom)
          .to.be.at.most(scroller.getBoundingClientRect().bottom + 1);
        main.remove();
      }
    } finally {
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('keeps article and related-card layers beneath sticky navigation and the global header', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    style.textContent = `.blog-header-c2 { min-height: 200px; }
      .overlapping-content { position: fixed; inset: 0; z-index: 2147483647; background: red; }
      ${SIDE_NAV_CSS}`;
    document.head.append(style);
    scrollStub.callThrough();
    try {
      for (const width of [390, 1023, 1024, 1440]) {
        await setViewport({ width, height: 800 });
        window.scrollTo({ top: 0, behavior: 'instant' });
        const { main, block } = buildArticle('<h2>First</h2><h2>Second</h2><h2>Third</h2><h2>Fourth</h2>');
        main.insertAdjacentHTML('afterbegin', '<header class="global-navigation" style="position: fixed; inset: 0 0 auto; height: 80px; z-index: 10; background: white"></header>');
        await init(block);
        const article = main.querySelector('.blog-article-start');
        article.style.minHeight = '2400px';
        article.insertAdjacentHTML('beforeend', '<div class="overlapping-content"></div>');
        block.querySelector('.blog-side-navigation-panel').insertAdjacentHTML('beforeend', '<div class="blog-related-content-c2"><div class="overlapping-content"></div></div>');
        await new Promise(requestAnimationFrame);
        window.scrollTo({ top: 400, behavior: 'instant' });
        await new Promise(requestAnimationFrame);
        const nav = block.querySelector('nav');
        const bounds = nav.getBoundingClientRect();
        const x = bounds.left + bounds.width / 2;
        const y = bounds.top + 20;
        const topElement = document.elementFromPoint(x, y);
        expect(topElement.closest('nav') === nav, JSON.stringify({
          width,
          x,
          y,
          actual: topElement.className,
          articleIsolation: getComputedStyle(article).isolation,
          relatedIsolation: getComputedStyle(block.querySelector('.blog-related-content-c2')).isolation,
          navZIndex: getComputedStyle(nav).zIndex,
        })).to.equal(true);
        expect(document.elementFromPoint(width / 2, 32).closest('.global-navigation')
          === main.querySelector('.global-navigation')).to.equal(true);
        main.insertAdjacentHTML('beforeend', '<aside class="page-dialog" style="position: fixed; inset: 0; z-index: 100; background: white"></aside>');
        expect(document.elementFromPoint(x, y)
          === main.querySelector('.page-dialog')).to.equal(true);
        main.remove();
      }
    } finally {
      window.scrollTo({ top: 0, behavior: 'instant' });
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('floats mobile jump links below the global header only through the article and clears section targets', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    style.textContent = `.blog-header-c2 { min-height: 200px; }${SIDE_NAV_CSS}`;
    document.head.append(style);
    scrollStub.callThrough();
    try {
      for (const width of [375, 1023]) {
        await setViewport({ width, height: 800 });
        window.scrollTo({ top: 0, behavior: 'instant' });
        const { main, block } = buildArticle('<h2>First</h2><h2>Second</h2><h2>Third</h2><h2>Fourth</h2>');
        main.insertAdjacentHTML('afterbegin', '<header class="global-navigation" style="position: fixed; top: 0; height: 80px"></header>');
        await init(block);
        const nav = block.querySelector('nav');
        const related = document.createElement('div');
        related.className = 'blog-related-content-c2';
        related.style.height = '240px';
        related.style.marginBlockStart = '40px';
        block.querySelector('.blog-side-navigation-panel').append(related);
        const article = main.querySelector('.blog-article-start');
        article.style.minHeight = '2400px';
        main.insertAdjacentHTML('beforeend', '<div class="section" style="height: 1000px"></div>');
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        // Page positions: the scroll may not be exactly at the top.
        const pageTop = (element) => element.getBoundingClientRect().top + window.scrollY;
        const relatedTop = pageTop(related);
        const title = block.querySelector('.blog-side-navigation-panel > p');
        const titleTop = pageTop(title);
        const articleTop = pageTop(article);
        expect(title.textContent).to.equal('JUMP TO SECTION');
        expect(nav.getBoundingClientRect().top).to.be.greaterThan(80);
        expect(nav.classList.contains('is-floating')).to.equal(false);
        expect(getComputedStyle(nav).borderRadius).to.equal('0px');
        expect(getComputedStyle(nav).borderBottom).to.equal('2px dotted rgb(218, 218, 218)');
        const button = block.querySelector('button');
        expect(button.getAttribute('aria-expanded')).to.equal('true');
        const openHeight = nav.getBoundingClientRect().height;
        for (const top of [600, 900]) {
          window.scrollTo({ top, behavior: 'instant' });
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
          expect(nav.getBoundingClientRect().top).to.be.closeTo(80, 1);
          // The bar shows the current section alone, inside its padding.
          expect(button.getAttribute('aria-expanded')).to.equal('false');
          expect(nav.querySelectorAll('nav > ul > li:not([hidden])').length).to.equal(1);
          expect(nav.querySelector('ul').getBoundingClientRect().top).to.be.closeTo(92, 1);
          expect(nav.classList.contains('is-floating')).to.equal(true);
          // A glass card under the global nav, 8px in from the sides, its row inside 12px.
          expect(nav.getBoundingClientRect().left).to.be.closeTo(8, 1);
          expect(nav.getBoundingClientRect().right).to.be.closeTo(width - 8, 1);
          expect(nav.getBoundingClientRect().height)
            .to.equal(nav.querySelector('ul').getBoundingClientRect().height + 24);
          expect(nav.getBoundingClientRect().height).to.be.at.least(66);
          expect(getComputedStyle(nav).borderRadius).to.equal('16px');
          expect(getComputedStyle(nav).backgroundColor).to.equal('rgba(255, 255, 255, 0.64)');
          expect(getComputedStyle(nav).backdropFilter).to.equal('blur(128px)');
          expect(getComputedStyle(nav).boxShadow).to.match(/^rgba\(0, 0, 0, 0\.08\) 0px 3px 6px 0px, /);
          expect(getComputedStyle(nav).borderBottomStyle).to.equal('none');
          // The bar shrinking moves no content and does not move the scroll.
          expect(window.scrollY).to.equal(top);
          expect(pageTop(article)).to.be.closeTo(articleTop, 1);
          expect(pageTop(title)).to.be.closeTo(titleTop, 1);
          expect(title.getBoundingClientRect().bottom).to.be.at.most(80);
          // The jump section's box shrinks to the bar, so what follows it in flow moves up.
          expect(pageTop(related))
            .to.be.closeTo(relatedTop - (openHeight - nav.getBoundingClientRect().height), 1);
          expect(getComputedStyle(related).position).to.equal('static');
          expect(nav.getBoundingClientRect().height).to.be.at.most(736);
          expect(document.documentElement.scrollWidth).to.be.at.most(width);
        }
        const closedHeight = nav.getBoundingClientRect().height;
        if (button.getAttribute('aria-expanded') === 'false') button.click();
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        const heading = main.querySelectorAll('h2')[1];
        const margin = parseFloat(getComputedStyle(heading).scrollMarginTop);
        // The open list covers the page; the headings keep the closed bar's margin.
        expect(nav.getBoundingClientRect().height).to.be.greaterThan(closedHeight);
        expect(margin).to.be.closeTo(80 + closedHeight + 24, 1);
        scrollStub.resetHistory();
        scrollStub.callsFake(() => {});
        block.querySelector('nav > ul > li:nth-child(2) > a').click();
        await Promise.resolve();
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        const collapsedMargin = parseFloat(getComputedStyle(heading).scrollMarginTop);
        const expectedTop = heading.getBoundingClientRect().top + window.scrollY - collapsedMargin;
        expect(button.getAttribute('aria-expanded')).to.equal('false');
        expect(scrollStub.firstCall.args[0].top).to.be.closeTo(expectedTop, 1);
        expect(document.activeElement === heading).to.equal(true);
        scrollStub.resetBehavior();
        scrollStub.callThrough();
        const articleEnd = article.getBoundingClientRect().bottom + window.scrollY;
        window.scrollTo({ top: articleEnd, behavior: 'instant' });
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        expect(nav.getBoundingClientRect().bottom).to.be.at.most(80);
        expect(nav.classList.contains('is-floating')).to.equal(false);
        expect(button.getAttribute('aria-expanded')).to.equal('true');
        window.scrollTo({ top: 600, behavior: 'instant' });
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        expect(nav.classList.contains('is-floating')).to.equal(true);
        expect(button.getAttribute('aria-expanded')).to.equal('false');
        // Escape closes the bar's open list and returns focus to its toggle.
        button.click();
        expect(button.getAttribute('aria-expanded')).to.equal('true');
        const third = block.querySelector('nav > ul > li:nth-child(3) > a');
        third.focus({ preventScroll: true });
        third.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(button.getAttribute('aria-expanded')).to.equal('false');
        expect(document.activeElement === button).to.equal(true);
        await setViewport({ width: 1024, height: 800 });
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        expect(nav.classList.contains('is-floating')).to.equal(false);
        expect(getComputedStyle(nav).position).to.equal('relative');
        expect(getComputedStyle(nav).backdropFilter).to.equal('none');
        await setViewport({ width, height: 800 });
        window.scrollTo({ top: 0, behavior: 'instant' });
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        expect(nav.classList.contains('is-floating')).to.equal(false);
        expect(button.getAttribute('aria-expanded')).to.equal('true');
        main.remove();
      }
    } finally {
      scrollStub.resetBehavior();
      scrollStub.callThrough();
      window.scrollTo({ top: 0, behavior: 'instant' });
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('keeps the current section bold and the bar height when the floating list opens', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    style.textContent = `.blog-header-c2 { min-height: 200px; } main .content h2 { margin-block-end: 600px; }${SIDE_NAV_CSS}`;
    document.head.append(style);
    scrollStub.callThrough();
    try {
      for (const width of [375, 1023]) {
        await setViewport({ width, height: 800 });
        window.scrollTo({ top: 0, behavior: 'instant' });
        const { main, block } = buildArticle('<h2>First</h2><h2>Second</h2><h2>Third</h2><h2>Fourth</h2>');
        main.insertAdjacentHTML('afterbegin', '<header class="global-navigation" style="position: fixed; top: 0; height: 80px"></header>');
        main.insertAdjacentHTML('beforeend', '<div class="section" style="height: 1000px"></div>');
        await init(block);
        await new Promise(requestAnimationFrame);
        const nav = block.querySelector('nav');
        const button = block.querySelector('button');
        const second = main.querySelectorAll('h2')[1];
        const links = [...block.querySelectorAll('nav > ul > li > a')];
        const current = () => links.findIndex((link) => link.getAttribute('aria-current') === 'location');
        // The second heading sits 230px down: under the closed bar's line (80 + 66 + 24), above
        // the line the open list would draw.
        window.scrollTo({ top: second.getBoundingClientRect().top + window.scrollY - 230, behavior: 'instant' });
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        expect(nav.classList.contains('is-floating')).to.equal(true);
        expect(button.getAttribute('aria-expanded')).to.equal('false');
        expect(current()).to.equal(0);
        const closedHeight = nav.getBoundingClientRect().height;
        const margin = getComputedStyle(second).scrollMarginTop;
        expect(parseFloat(margin)).to.be.closeTo(80 + closedHeight + 24, 1);
        button.click();
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        expect(button.getAttribute('aria-expanded')).to.equal('true');
        expect(nav.getBoundingClientRect().height).to.be.greaterThan(closedHeight + 100);
        expect(current()).to.equal(0);
        expect(links.map((link) => getComputedStyle(link).fontWeight)).to.deep.equal(['700', '400', '400', '400']);
        expect(getComputedStyle(second).scrollMarginTop).to.equal(margin);
        expect(main.style.getPropertyValue('--blog-c2-side-navigation-height')).to.equal(`${closedHeight}px`);
        button.click();
        main.remove();
      }
    } finally {
      window.scrollTo({ top: 0, behavior: 'instant' });
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('keeps a wheel the rail can still scroll away from the page smooth scroll, and passes it on at the end', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    await setViewport({ width: 1440, height: 800 });
    const { main, block } = buildArticle('<h2>First</h2><h2>Second</h2><h2>Third</h2><h2>Fourth</h2>');
    await init(block);
    const panel = block.querySelector('.blog-side-navigation-panel');
    panel.style.cssText = 'display: block; overflow-y: auto; max-height: 40px;';
    // Stands in for Lenis, which listens on the window and scrolls the page itself.
    const reached = [];
    const onWindowWheel = (event) => reached.push(event.deltaY);
    window.addEventListener('wheel', onWindowWheel);
    const wheel = (deltaY) => block.querySelector('nav a').dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }));
    try {
      expect(panel.scrollHeight).to.be.greaterThan(panel.clientHeight + 20);
      wheel(100);
      wheel(-100);
      panel.scrollTop = panel.scrollHeight;
      wheel(100);
      wheel(-100);
      panel.style.maxHeight = 'none';
      panel.scrollTop = 0;
      wheel(100);
      expect(reached).to.deep.equal([-100, 100, 100]);
    } finally {
      window.removeEventListener('wheel', onWindowWheel);
      main.remove();
      await setViewport(originalViewport);
    }
  });

  it('smoothly scrolls on every click, including repeated clicks on the same fragment', async () => {
    mediaStub = stub(window, 'matchMedia').returns({ matches: false });
    const { main, block } = buildArticle('<h2>Section</h2>');
    main.insertAdjacentHTML('afterbegin', '<div class="global-navigation" style="height: 64px"></div>');
    document.documentElement.style.setProperty('--c2-gnav-offset', '64px');
    await init(block);
    const link = block.querySelector('a');
    const heading = main.querySelector('h2');
    // 24px clears the heading from the global navigation, as on mobile.
    const expectedTop = heading.getBoundingClientRect().top + window.scrollY - 64 - 24;
    link.click();
    await Promise.resolve();
    expect(scrollStub.calledOnce).to.equal(true);
    expect(scrollStub.firstCall.args[0].behavior).to.equal('smooth');
    expect(scrollStub.firstCall.args[0].top).to.equal(expectedTop);
    expect(window.location.hash).to.equal('#section');
    expect(heading.getAttribute('tabindex')).to.equal('-1');
    expect(document.activeElement).to.equal(heading);
    link.click();
    await Promise.resolve();
    expect(scrollStub.callCount).to.equal(2);
  });

  it('respects reduced motion and preference changes while preserving heading focus', async () => {
    const preference = { matches: true };
    mediaStub = stub(window, 'matchMedia').returns(preference);
    const { main, block } = buildArticle('<h2>Section</h2>');
    main.insertAdjacentHTML('afterbegin', '<div class="global-navigation" style="height: 64px"></div>');
    document.documentElement.style.setProperty('--c2-gnav-offset', '64px');
    await init(block);
    const heading = main.querySelector('h2');
    // 24px clears the heading from the global navigation, as on mobile.
    const expectedTop = heading.getBoundingClientRect().top + window.scrollY - 64 - 24;
    block.querySelector('a').click();
    await Promise.resolve();
    expect(mediaStub.firstCall.args[0]).to.equal('(prefers-reduced-motion: reduce)');
    expect(scrollStub.firstCall.args[0]).to.deep.equal({ top: expectedTop, behavior: 'instant' });
    expect(window.location.hash).to.equal('#section');
    expect(document.activeElement).to.equal(heading);
    preference.matches = false;
    block.querySelector('a').click();
    expect(scrollStub.secondCall.args[0].behavior).to.equal('smooth');
  });

  describe('a jump that something stops short', function stoppedJump() {
    // A smooth scroll down the long article below takes about 800ms.
    this.timeout(6000);
    let target;
    let link;
    let grows;

    // A long article under a fixed 64px global navigation, so a jump scrolls far. With scroll
    // anchoring off, content that grows above the heading moves it, as content ahead of the
    // viewport does.
    beforeEach(async () => {
      mockTablet();
      scrollStub.callThrough();
      document.documentElement.style.overflowAnchor = 'none';
      const heading = (text) => `<h2 style="scroll-margin-top: 88px">${text}</h2>`;
      const { main, block } = buildArticle(`${heading('First')}<div style="height: 1500px"></div>`
        + `<div class="grows"></div><div style="height: 600px"></div>${heading('Target')}`
        + '<div style="height: 2000px"></div>');
      main.insertAdjacentHTML('afterbegin', '<div class="global-navigation" style="position: fixed; top: 0; height: 64px"></div>');
      document.documentElement.style.setProperty('--c2-gnav-offset', '64px');
      await init(block);
      [, target] = main.querySelectorAll('h2');
      [, link] = block.querySelectorAll('nav a');
      grows = main.querySelector('.grows');
    });

    afterEach(() => {
      document.documentElement.style.removeProperty('overflow-anchor');
      window.scrollTo({ top: 0, behavior: 'instant' });
    });

    const landed = () => Math.abs(target.getBoundingClientRect().top - 88) <= 1
      && link.getAttribute('aria-current') === 'location';

    it('lands the heading when content above it grows during the scroll', async () => {
      window.addEventListener('scroll', () => { grows.style.height = '300px'; }, { once: true });
      link.click();
      await waitFor(landed, 4000);
      await new Promise(requestAnimationFrame);
      expect(target.getBoundingClientRect().top).to.be.closeTo(88, 1);
      expect(scrollStub.callCount).to.equal(2);
      expect(scrollStub.lastCall.args[0].behavior).to.equal('instant');
    });

    it('lands the heading when another script centers it during the scroll', async () => {
      // milo's keyboard focus helper centers a focused heading that is still off screen.
      window.addEventListener('scroll', () => {
        target.scrollIntoView({ behavior: 'instant', block: 'center' });
      }, { once: true });
      link.click();
      await waitFor(landed, 4000);
      await new Promise(requestAnimationFrame);
      expect(target.getBoundingClientRect().top).to.be.closeTo(88, 1);
      expect(document.activeElement).to.equal(target);
    });

    it('leaves the page where it stopped when a person scrolls during the jump', async () => {
      window.addEventListener('scroll', () => {
        grows.style.height = '300px';
        window.dispatchEvent(new WheelEvent('wheel'));
      }, { once: true });
      const ended = new Promise((resolve) => {
        window.addEventListener('scrollend', resolve, { once: true });
      });
      link.click();
      await ended;
      await new Promise(requestAnimationFrame);
      expect(scrollStub.calledOnce).to.equal(true);
      expect(target.getBoundingClientRect().top).to.be.closeTo(388, 1);
    });
  });

  it('scrolls immediately when loading an existing section fragment with reduced motion', async () => {
    mediaStub = stub(window, 'matchMedia').returns({ matches: true });
    window.history.replaceState(null, '', '#section');
    const { block } = buildArticle('<h2>Section</h2>');
    await init(block);
    expect(scrollStub.calledOnce).to.equal(true);
    expect(scrollStub.firstCall.args[0].behavior).to.equal('instant');
  });

  it('scrolls smoothly when loading an existing section fragment without reduced motion', async () => {
    mediaStub = stub(window, 'matchMedia').returns({ matches: false });
    window.history.replaceState(null, '', '#section');
    const { block } = buildArticle('<h2>Section</h2>');
    await init(block);
    expect(scrollStub.calledOnce).to.equal(true);
    expect(scrollStub.firstCall.args[0].behavior).to.equal('smooth');
  });

  it('scrolls to an authored id that is not a valid selector', async () => {
    mediaStub = stub(window, 'matchMedia').returns({ matches: true });
    window.history.replaceState(null, '', '#2024-trends');
    const { block } = buildArticle('<h2 id="2024-trends">Trends</h2>');
    await init(block);
    expect(block.querySelector('a').getAttribute('href')).to.equal('#2024-trends');
    expect(scrollStub.calledOnce).to.equal(true);
  });

  it('keeps every section in main, so section analytics and positional selectors count them', async () => {
    const { main, block } = buildArticle('<h2>First</h2>');
    main.insertAdjacentHTML('beforeend', '<div class="section"><div class="content"><h2>Second</h2></div></div>'
      + '<div class="section"><div class="footer-promo"></div></div>');
    const sections = [...main.children];
    await init(block);
    expect([...main.children]).to.deep.equal(sections);
    expect(main.querySelector(':scope > div:nth-child(3)')).to.equal(sections[2]);
    const config = getConfig();
    main.querySelectorAll(':scope > div')
      .forEach((section, idx) => decorateSectionAnalytics(section, idx, config));
    expect(sections.map((section) => section.getAttribute('daa-lh')))
      .to.deep.equal(['s1', 's2', 's3', 's4']);
  });

  it('labels every jump link for analytics, though the section pass skips the block once it holds related content', async () => {
    const { main, block } = buildArticle('<h2>Key <em>takeaways</em></h2><h2>Pros &amp; cons</h2><h2>Next-gen CRM</h2>');
    main.querySelectorAll('.blog-header-c2, .blog-side-navigation-c2')
      .forEach((element) => { element.dataset.block = ''; });
    block.insertAdjacentHTML('beforeend', '<div class="blog-related-content-c2" data-block=""></div>');
    await init(block);
    const links = [...block.querySelectorAll('nav > ul > li > a')];
    await waitFor(() => links.every((link) => link.hasAttribute('daa-ll')));
    main.querySelectorAll(':scope > div')
      .forEach((section, idx) => decorateSectionAnalytics(section, idx, getConfig()));
    // Why milo's pass misses them: the block holding the related content block loses its own.
    expect(block.hasAttribute('data-block')).to.equal(false);
    expect(block.hasAttribute('daa-lh')).to.equal(false);
    expect(links.map((link) => link.getAttribute('daa-ll')))
      .to.deep.equal(['Key_takeaways-1', 'Pros_and_cons-2', 'Next_gen_CRM-3']);
  });

  it('ends the track at the article whether or not the header draws dividers', async () => {
    const style = document.createElement('style');
    style.textContent = SIDE_NAV_CSS;
    document.head.append(style);
    try {
      const { main, block } = buildArticle('<h2>First</h2><p style="height: 600px"></p>');
      main.firstElementChild.querySelector('.blog-header-c2').classList.add('no-dividers');
      await init(block);
      await new Promise(requestAnimationFrame);
      const end = main.querySelector('.blog-article-end');
      const contentEnd = end.getBoundingClientRect().bottom;
      expect(main.style.getPropertyValue('--blog-c2-header-divider-height')).to.equal('');
      expect(block.getBoundingClientRect().bottom).to.be.closeTo(contentEnd, 1);
    } finally {
      style.remove();
    }
  });

  it('ends the mobile track at the article after the list expands and collapses again', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    style.textContent = SIDE_NAV_CSS;
    document.head.append(style);
    try {
      await setViewport({ width: 375, height: 800 });
      const { main, block } = buildArticle('<h2>One</h2><h2>Two</h2><h2>Three</h2><h2>Four</h2>'
        + '<p style="height: 900px"></p>');
      await init(block);
      const button = block.querySelector('button');
      const end = main.querySelector('.blog-article-end');
      const settle = () => new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });
      for (const expanded of ['false', 'true']) {
        button.click();
        expect(button.getAttribute('aria-expanded')).to.equal(expanded);
        await settle();
        expect(block.getBoundingClientRect().bottom)
          .to.be.closeTo(end.getBoundingClientRect().bottom, 1);
      }
    } finally {
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('reserves panel changes before layout, so observers of main see no ResizeObserver loop', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    style.textContent = SIDE_NAV_CSS;
    document.head.append(style);
    const loopErrors = [];
    const onError = (event) => {
      if (/ResizeObserver loop/.test(event.message)) loopErrors.push(event.message);
    };
    // Like the blog header on a real page, something watches main's size.
    const mainObserver = new ResizeObserver(() => {});
    window.addEventListener('error', onError);
    try {
      await setViewport({ width: 375, height: 800 });
      const { main, block } = buildArticle('<h2>One</h2><h2>Two</h2><h2>Three</h2><h2>Four</h2>'
        + '<p style="height: 900px"></p>');
      mainObserver.observe(main);
      await init(block);
      const settle = () => new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });
      await settle();
      const reserved = () => parseFloat(main.style.getPropertyValue('--blog-c2-side-navigation-block-size'));
      const before = reserved();
      block.querySelector('.blog-side-navigation-panel')
        .append(Object.assign(document.createElement('div'), { style: 'height: 300px' }));
      await Promise.resolve();
      expect(reserved()).to.equal(before + 300);
      await settle();
      const button = block.querySelector('button');
      for (const expanded of ['false', 'true']) {
        button.click();
        expect(button.getAttribute('aria-expanded')).to.equal(expanded);
        await settle();
      }
      expect(loopErrors).to.deep.equal([]);
    } finally {
      mainObserver.disconnect();
      window.removeEventListener('error', onError);
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('extends a short article so the desktop panel never runs past it', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    style.textContent = SIDE_NAV_CSS;
    document.head.append(style);
    try {
      await setViewport({ width: 1280, height: 900 });
      const { main, block } = buildArticle('<h2>One</h2><h2>Two</h2>');
      await init(block);
      const panel = block.querySelector('.blog-side-navigation-panel');
      panel.append(Object.assign(document.createElement('div'), { style: 'height: 500px' }));
      await waitFor(() => main.style.getPropertyValue('--blog-c2-side-navigation-overflow-size') !== '');
      await new Promise(requestAnimationFrame);
      const end = main.querySelector('.blog-article-end');
      expect(panel.getBoundingClientRect().bottom)
        .to.be.at.most(end.getBoundingClientRect().bottom + 1);
      expect(block.getBoundingClientRect().bottom)
        .to.be.closeTo(end.getBoundingClientRect().bottom, 1);
      panel.lastElementChild.remove();
      await waitFor(() => main.style.getPropertyValue('--blog-c2-side-navigation-overflow-size') === '0px');
    } finally {
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('counts the divider gap and the panel margin where a short article ends', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    const headerCss = await readFile({ path: '../../../../libs/forge/blocks/blog-header-c2/blog-header-c2.css' });
    // The panel's own top margin, so the count does not depend on what the header sets.
    const panelMargin = '.blog-divider-frame .blog-side-navigation-c2 > .blog-side-navigation-panel { margin-block-start: 40px; }';
    style.textContent = `${SIDE_NAV_CSS}\n${headerCss}\n${panelMargin}`;
    document.head.append(style);
    try {
      await setViewport({ width: 1280, height: 900 });
      const { main, block } = buildArticle('<h2>One</h2><h2>Two</h2>');
      main.firstElementChild.classList.add('blog-divider-frame');
      await init(block);
      const panel = block.querySelector('.blog-side-navigation-panel');
      expect(panel.getBoundingClientRect().top - block.getBoundingClientRect().top).to.be.above(0);
      const headerBottom = main.firstElementChild.getBoundingClientRect().bottom;
      expect(block.getBoundingClientRect().top - headerBottom).to.be.above(0);
      panel.append(Object.assign(document.createElement('div'), { style: 'height: 500px' }));
      await new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });
      const end = main.querySelector('.blog-article-end');
      expect(panel.getBoundingClientRect().bottom)
        .to.be.at.most(end.getBoundingClientRect().bottom + 1);
      expect(block.getBoundingClientRect().bottom)
        .to.be.closeTo(end.getBoundingClientRect().bottom, 1);
    } finally {
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('keeps the mobile list in flow open on Escape', async () => {
    mockTablet(false);
    const { block } = buildArticle('<h2>One</h2><h2>Two</h2><h2>Three</h2><h2>Four</h2>');
    await init(block);
    const button = block.querySelector('button');
    const link = block.querySelectorAll('a')[2];
    link.focus();
    link.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(button.getAttribute('aria-expanded')).to.equal('true');
    expect(document.activeElement === link).to.equal(true);
  });

  it('scrolls to an existing id with reserved characters on initial load', async () => {
    window.history.replaceState(null, '', '#q&a:v3');
    const { block } = buildArticle('<h2 id="q&amp;a:v3">Questions</h2>');
    await init(block);
    expect(scrollStub.calledOnce).to.equal(true);
  });

  it('preserves native behavior for modified clicks', async () => {
    mockTablet(false);
    const { block } = buildArticle('<h2>First</h2><h2>Second</h2><h2>Third</h2><h2>Fourth</h2>');
    await init(block);
    const button = block.querySelector('button');
    const link = block.querySelectorAll('a')[1];
    link.addEventListener('click', (event) => event.preventDefault());
    link.dispatchEvent(new MouseEvent('click', { ctrlKey: true, cancelable: true }));
    expect(scrollStub.called).to.equal(false);
    expect(window.location.href).to.equal(originalUrl);
    expect(button.getAttribute('aria-expanded')).to.equal('true');
    expect(block.querySelectorAll('li[hidden]').length).to.equal(0);
  });

  it('keeps lists in flow open on selection and scrolls below the bar the jump section becomes', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    style.textContent = `${SIDE_NAV_CSS}`;
    document.head.append(style);
    try {
      for (const width of [390, 1023, 1024, 1279, 1280, 1440]) {
        await setViewport({ width, height: 1000 });
        const longTitle = 'A selected section title that wraps onto more than one line. '.repeat(8);
        const { main, block } = buildArticle(
          `<h2>First</h2><h2>Second</h2><h2>Third</h2><h2>${longTitle}</h2>`,
        );
        main.insertAdjacentHTML('afterbegin', '<header class="global-navigation" style="height: 80px"></header>');
        await init(block);
        const button = block.querySelector('button');
        if (button.getAttribute('aria-expanded') === 'false') button.click();
        const links = [...block.querySelectorAll('nav > ul > li > a')];
        const heading = main.querySelectorAll('h2')[3];
        links[3].focus({ preventScroll: true });
        scrollStub.resetHistory();
        links[3].click();
        await Promise.resolve();
        const desktop = width >= 1024;
        expect(button.getAttribute('aria-expanded')).to.equal('true');
        expect(block.querySelectorAll('li[hidden]').length).to.equal(0);
        expect(document.activeElement === heading).to.equal(true);
        expect(window.location.hash).to.equal(links[3].hash);
        if (!desktop) expect(links[3].getAttribute('aria-current')).to.equal('location');
        // Below 1024px the section sticks as a one-row bar once the page scrolls.
        const nav = block.querySelector('nav');
        const bar = parseFloat(getComputedStyle(nav).minBlockSize);
        if (!desktop) expect(bar).to.be.above(0);
        const extra = (desktop ? 0 : bar) + 24;
        const expectedTop = heading.getBoundingClientRect().top + window.scrollY - 80 - extra;
        expect(scrollStub.firstCall.args[0].top).to.be.closeTo(expectedTop, 1);
        button.click();
        expect(button.getAttribute('aria-expanded')).to.equal('false');
        main.remove();
        window.history.replaceState(null, '', originalUrl);
      }
    } finally {
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('clears a promo pinned above the global navigation when sticking and jumping on desktop', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    style.textContent = SIDE_NAV_CSS;
    document.head.append(style);
    const root = document.documentElement;
    const promo = document.createElement('div');
    promo.className = 'feds-promo-aside-wrapper feds-promo-bar--reveal';
    promo.innerHTML = '<div class="feds-promo-bar--minimized"></div>';
    try {
      await setViewport({ width: 1280, height: 1000 });
      const { main, block } = buildArticle('<h2>First</h2><h2>Second</h2>');
      main.insertAdjacentHTML('afterbegin', '<header class="global-navigation" style="height: 80px"></header>');
      await init(block);
      const panel = block.querySelector('.blog-side-navigation-panel');
      const heading = main.querySelectorAll('h2')[1];
      const offsets = () => [panel, heading].map((element) => {
        const { top, scrollMarginTop } = getComputedStyle(element);
        return parseFloat(element === panel ? top : scrollMarginTop);
      });
      const [panelTop, headingMargin] = offsets();
      root.style.setProperty('--feds-promo-bar-height', '40px');
      root.classList.add('feds-promo-pinned');
      document.body.append(promo);
      expect(offsets()).to.deep.equal([panelTop + 40, headingMargin + 40]);
      block.querySelectorAll('nav > ul > li > a')[1].click();
      await Promise.resolve();
      const expectedTop = heading.getBoundingClientRect().top + window.scrollY - 80 - 40 - 24;
      expect(scrollStub.firstCall.args[0].top).to.be.closeTo(expectedTop, 1);
    } finally {
      promo.remove();
      root.classList.remove('feds-promo-pinned');
      root.style.removeProperty('--feds-promo-bar-height');
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('starts expanded and only offers collapse for more than three links on tablet', async () => {
    const media = mockTablet();
    for (const count of [1, 2, 3, 4]) {
      const content = Array.from({ length: count }, (_, index) => `<h2>Section ${index}</h2>`)
        .join('');
      const { main, block } = buildArticle(content);
      await init(block);
      const button = block.querySelector('button');
      const items = [...block.querySelectorAll('li')];
      if (count === 1) {
        expect(button).not.to.exist;
        expect(items.every((item) => !item.hidden)).to.equal(true);
      } else if (count <= 3) {
        // A list that can't collapse has no toggle to tab to; below 1024px it gets one.
        expect(button).not.to.exist;
        expect(items.every((item) => !item.hidden)).to.equal(true);
        media.matches = false;
        media.dispatchEvent(new Event('change'));
        const toggle = block.querySelector('button');
        expect(toggle.parentElement).to.equal(items[0]);
        expect(toggle.getAttribute('aria-expanded')).to.equal('true');
        media.matches = true;
        media.dispatchEvent(new Event('change'));
        expect(toggle.isConnected).to.equal(false);
        expect(items.every((item) => !item.hidden)).to.equal(true);
      } else {
        expect(mediaStub.firstCall.args[0]).to.equal('(width >= 1024px)');
        expect(button.isConnected).to.equal(true);
        expect(button.getAttribute('aria-expanded')).to.equal('true');
        expect(button.querySelector('.blog-side-navigation-toggle-icon')
          .getAttribute('aria-hidden')).to.equal('true');
        expect(items.every((item) => !item.hidden)).to.equal(true);
        expect(button.hasAttribute('aria-controls')).to.equal(false);
        expect(button.getAttribute('aria-label')).to.equal('JUMP TO SECTION');
        media.matches = false;
        media.dispatchEvent(new Event('change'));
        expect(button.isConnected).to.equal(true);
        expect(button.getAttribute('aria-expanded')).to.equal('true');
        expect(items.every((item) => !item.hidden)).to.equal(true);
      }
      main.remove();
    }
  });

  it('defaults navigation open at every width', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    try {
      for (const width of [390, 1023, 1024, 1279, 1280, 1440]) {
        await setViewport({ width, height: 1000 });
        for (const count of [3, 4]) {
          const content = Array.from({ length: count }, (_, index) => `<h2>Section ${index}</h2>`)
            .join('');
          const { main, block } = buildArticle(content);
          await init(block);
          const button = block.querySelector('button');
          const items = [...block.querySelectorAll('li')];
          const collapsible = width < 1024 || count > 3;
          const open = true;
          expect(Boolean(button), `${count} links at ${width}px`).to.equal(collapsible);
          expect(items.filter((item) => !item.hidden).length).to.equal(open ? count : 1);
          if (collapsible) {
            expect(button.getAttribute('aria-expanded')).to.equal(String(open));
            button.click();
            expect(button.getAttribute('aria-expanded')).to.equal(String(!open));
            expect(items.filter((item) => !item.hidden).length).to.equal(open ? 1 : count);
            button.click();
            expect(button.getAttribute('aria-expanded')).to.equal(String(open));
          }
          main.remove();
        }
      }
    } finally {
      await setViewport(originalViewport);
    }
  });

  ['On this page', '  Explore this article  ', '', '   '].forEach((heading) => {
    it(`uses the authored heading "${heading}" or the default for navigation labels`, async () => {
      mockTablet();
      const { block } = buildArticle('<h2>First</h2><h2>Second</h2><h2>Third</h2><h2>Fourth</h2>');
      block.classList.add('collapsed');
      block.innerHTML = `<div><div><p>${heading}</p></div></div>`;
      await init(block);
      const label = heading.trim() || 'JUMP TO SECTION';
      expect(block.querySelector('.blog-side-navigation-panel > p > strong').textContent).to.equal(label);
      expect(block.querySelector('nav').getAttribute('aria-label')).to.equal(label);
      const button = block.querySelector('button');
      expect(button.getAttribute('aria-label')).to.equal(label);
      expect(button.getAttribute('aria-expanded')).to.equal('false');
      expect([...block.querySelectorAll('nav a')].map((link) => link.textContent))
        .to.deep.equal(['First', 'Second', 'Third', 'Fourth']);
      button.click();
      expect(button.getAttribute('aria-expanded')).to.equal('true');
      expect(block.querySelectorAll('li[hidden]').length).to.equal(0);
    });
  });

  [true, false].forEach((collapsed) => {
    it(`supports the collapsed variant ${collapsed} without changing short lists`, async () => {
      const originalViewport = { width: window.innerWidth, height: window.innerHeight };
      try {
        for (const width of [390, 1023, 1024, 1440]) {
          await setViewport({ width, height: 1000 });
          for (const count of [3, 4]) {
            const { main, block } = buildArticle(
              Array.from({ length: count }, (_, index) => `<h2>Section ${index}</h2>`).join(''),
            );
            block.classList.toggle('collapsed', collapsed);
            await init(block);
            const button = block.querySelector('button');
            const items = [...block.querySelectorAll('li')];
            const collapsible = width < 1024 || count > 3;
            const open = !collapsible || !collapsed;
            expect(Boolean(button), `${count} links at ${width}px`).to.equal(collapsible);
            if (button) expect(button.getAttribute('aria-expanded')).to.equal(String(open));
            expect(items.filter((item) => !item.hidden).length).to.equal(open ? count : 1);
            expect(block.querySelectorAll('nav a').length).to.equal(count);
            expect(block.textContent).not.to.contain('Collapsed');
            if (collapsible) {
              button.focus();
              button.click();
              expect(button.getAttribute('aria-expanded')).to.equal(String(!open));
              expect(items.filter((item) => !item.hidden).length).to.equal(open ? 1 : count);
              expect(document.activeElement === button).to.equal(true);
            }
            main.remove();
          }
        }
      } finally {
        await setViewport(originalViewport);
      }
    });
  });

  it('waits for later sections to be decorated before initializing an authored navigation block', async () => {
    mockTablet();
    const { main, block } = buildArticle(
      '<h2>First</h2><h2>Second</h2><h2>Third</h2><h2>Fourth</h2>',
    );
    const navigationSection = document.createElement('div');
    navigationSection.className = 'section';
    main.firstElementChild.after(navigationSection);
    navigationSection.append(block);
    block.classList.add('collapsed');
    block.innerHTML = '<div><div>On this page</div></div>';
    const articleSection = main.lastElementChild;
    const content = articleSection.querySelector('.content');
    content.replaceWith(...content.childNodes);
    articleSection.dataset.status = 'pending';
    await init(block);
    // It moved next to the header, in a section already showing, so it stays hidden until built.
    expect(block.closest('.section')).to.equal(main.firstElementChild);
    expect(block.hidden).to.equal(true);
    expect(block.classList.contains('is-pending')).to.equal(true);
    expect(block.querySelector('nav')).not.to.exist;
    expect(navigationSection.classList.contains('blog-article-section')).to.equal(false);
    expect(articleSection.classList.contains('blog-article-start')).to.equal(true);

    content.append(...articleSection.childNodes);
    articleSection.append(content);
    articleSection.insertAdjacentHTML('beforeend', '<div class="blog-ai-summary">'
      + '<div class="ai-summary-content"><h2 class="heading-5">Key takeaways</h2></div></div>');
    delete articleSection.dataset.status;
    document.dispatchEvent(new Event(MILO_EVENTS.DEFERRED));
    await waitFor(() => block.querySelectorAll('nav a').length === 4);
    expect(block.hidden).to.equal(false);
    expect(block.classList.contains('is-pending')).to.equal(false);
    expect(block.querySelector('button').getAttribute('aria-expanded')).to.equal('false');
    expect(block.querySelectorAll('li[hidden]').length).to.equal(3);
    expect(block.querySelector('.blog-side-navigation-panel > p > strong').textContent).to.equal('On this page');
    expect(block.querySelector('nav').getAttribute('aria-label')).to.equal('On this page');
    expect(navigationSection.classList.contains('blog-article-section')).to.equal(false);
    expect(articleSection.classList.contains('blog-article-end')).to.equal(true);
    expect(block.querySelector('nav').textContent).not.to.contain('collapsed');
    expect([...content.querySelectorAll('h2')].every((heading) => heading.classList.contains('heading-3')))
      .to.equal(true);
    expect(articleSection.querySelector('.blog-ai-summary h2').className).to.equal('heading-5');
  });

  it('registers only one deferred retry and scroll tracker after repeated pending initialization', async () => {
    mockTablet();
    const { main, block } = buildArticle('<h2>First</h2><h2>Second</h2>');
    const articleSection = main.lastElementChild;
    articleSection.dataset.status = 'pending';
    const documentEvents = spy(document, 'addEventListener');
    const windowEvents = spy(window, 'addEventListener');
    try {
      await init(block);
      await init(block);
      expect(documentEvents.withArgs(MILO_EVENTS.DEFERRED).callCount).to.equal(1);
      delete articleSection.dataset.status;
      document.dispatchEvent(new Event(MILO_EVENTS.DEFERRED));
      await waitFor(() => block.querySelectorAll('nav a').length === 2);
      expect(windowEvents.withArgs('scroll').callCount).to.equal(1);
      expect(block.querySelectorAll('nav').length).to.equal(1);
      expect(block.hidden).to.equal(false);
    } finally {
      documentEvents.restore();
      windowEvents.restore();
    }
  });

  it('sizes article headings before the sections reveal', async () => {
    mockTablet();
    const { main, block } = buildArticle('<h2>First</h2><h2 class="heading-5">Second</h2>');
    const articleSection = main.lastElementChild;
    const content = articleSection.querySelector('.content');
    content.replaceWith(...content.childNodes);
    articleSection.dataset.status = 'pending';
    await init(block);
    expect(block.querySelector('nav')).not.to.exist;
    const [first, second] = articleSection.querySelectorAll(':scope > h2');
    expect(first.className).to.equal('heading-3');
    expect(second.className).to.equal('heading-5');
    content.append(...articleSection.childNodes);
    articleSection.append(content);
    delete articleSection.dataset.status;
    document.dispatchEvent(new Event(MILO_EVENTS.DEFERRED));
    await waitFor(() => block.querySelectorAll('nav a').length === 2);
  });

  it('removes the early layout when the loaded article has no headings', async () => {
    mockTablet();
    const { main, block } = buildArticle('<p>No sections here.</p>');
    const articleSection = main.lastElementChild;
    articleSection.dataset.status = 'pending';
    await init(block);
    expect(articleSection.classList.contains('blog-article-section')).to.equal(true);
    delete articleSection.dataset.status;
    document.dispatchEvent(new Event(MILO_EVENTS.DEFERRED));
    await waitFor(() => !main.querySelector('.blog-article-section'));
    expect(articleSection.parentElement).to.equal(main);
    expect(block.isConnected).to.equal(true);
    expect(block.closest('.section')).to.equal(main.firstElementChild);
    expect(block.hidden).to.equal(true);
    expect(block.classList.contains('is-pending')).to.equal(false);
  });

  it('keeps an authored label mismatch visible after removing the early layout', async () => {
    mockTablet();
    const previousLana = window.lana;
    window.lana = { log: stub() };
    try {
      const { main, block } = buildArticle('<p>No sections here.</p>');
      block.innerHTML = '<div><div><ol><li>Overview</li></ol></div></div>';
      const articleSection = main.lastElementChild;
      articleSection.dataset.status = 'pending';
      await init(block);
      delete articleSection.dataset.status;
      document.dispatchEvent(new Event(MILO_EVENTS.DEFERRED));
      await waitFor(() => !main.querySelector('.blog-article-section'));
      expect(block.closest('.section')).to.equal(main.firstElementChild);
      expect(block.nextElementSibling).to.equal(null);
      expect(block.dataset.failed).to.equal('true');
      expect(block.dataset.reason).to.contain('1 list items for 0 headings');
      expect(block.hidden).to.equal(false);
    } finally {
      window.lana = previousLana;
    }
  });

  it('hides the early layout until the header section above it has loaded', async () => {
    const style = document.createElement('style');
    style.textContent = SIDE_NAV_CSS;
    document.head.append(style);
    try {
      const { main, block } = buildArticle('<h2>First</h2><h2>Second</h2>');
      main.insertAdjacentHTML('beforeend', '<div class="section" data-status="pending"></div>');
      const [headerSection, articleSection] = main.children;
      headerSection.dataset.status = 'pending';
      await init(block);
      expect(articleSection.previousElementSibling).to.equal(headerSection);
      expect(articleSection.classList.contains('blog-article-start')).to.equal(true);
      expect(getComputedStyle(articleSection).display).to.equal('none');
      headerSection.dataset.status = 'decorated';
      expect(getComputedStyle(articleSection).display).to.equal('none');
      delete headerSection.dataset.status;
      expect(getComputedStyle(articleSection).display).to.not.equal('none');
    } finally {
      style.remove();
    }
  });

  it('cancels a pending retry when the block is initialized before the deferred event', async () => {
    mockTablet();
    const { main, block } = buildArticle('<h2>First</h2><h2>Second</h2>');
    const articleSection = main.lastElementChild;
    articleSection.dataset.status = 'pending';
    await init(block);
    delete articleSection.dataset.status;
    await init(block);
    const navigation = block.querySelector('nav');
    document.dispatchEvent(new Event(MILO_EVENTS.DEFERRED));
    await new Promise(requestAnimationFrame);
    expect(block.querySelector('nav')).to.equal(navigation);
    expect(block.querySelectorAll('nav a').length).to.equal(2);
  });

  it('starts mobile lists with two or more links open', async () => {
    mockTablet(false);
    for (const count of [1, 2, 3, 4, 5]) {
      const content = Array.from({ length: count }, (_, index) => `<h2>Section ${index}</h2>`)
        .join('');
      const { main, block } = buildArticle(content);
      await init(block);
      const button = block.querySelector('button');
      const items = [...block.querySelectorAll('li')];
      if (count === 1) {
        expect(button).not.to.exist;
        expect(items[0].hidden).to.equal(false);
      } else {
        expect(button.hidden).to.equal(false);
        expect(button.getAttribute('aria-expanded')).to.equal('true');
        expect(items.every((item) => !item.hidden)).to.equal(true);
        items[1].querySelector('a').focus({ preventScroll: true });
        button.click();
        expect(button.getAttribute('aria-expanded')).to.equal('false');
        expect(items.filter((item) => !item.hidden).length).to.equal(1);
        expect(document.activeElement === button).to.equal(true);
        button.click();
        expect(button.getAttribute('aria-expanded')).to.equal('true');
        expect(items.every((item) => !item.hidden)).to.equal(true);
      }
      main.remove();
    }
    expect(window.location.href).to.equal(originalUrl);
    expect(scrollStub.called).to.equal(false);
  });

  it('toggles the full list without navigating and preserves valid keyboard focus on collapse', async () => {
    mockTablet();
    const { block } = buildArticle('<h2>First</h2><h2>Second</h2><h2>Third</h2><h2>Fourth</h2>');
    await init(block);
    const button = block.querySelector('button');
    const links = [...block.querySelectorAll('a')];
    const url = window.location.href;
    expect(button.getAttribute('aria-expanded')).to.equal('true');
    expect([...block.querySelectorAll('li')].every((item) => !item.hidden)).to.equal(true);
    links[1].focus({ preventScroll: true });
    button.click();
    expect(button.getAttribute('aria-expanded')).to.equal('false');
    expect(block.querySelectorAll('li[hidden]').length).to.equal(3);
    expect(document.activeElement === button).to.equal(true);
    button.click();
    expect(button.getAttribute('aria-expanded')).to.equal('true');
    expect([...block.querySelectorAll('li')].every((item) => !item.hidden)).to.equal(true);
    expect(document.activeElement === button).to.equal(true);
    expect(window.location.href).to.equal(url);
    expect(scrollStub.called).to.equal(false);
  });

  it('centers the plus and minus strokes inside the toggle independently of the font', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    await setViewport({ width: 1440, height: 1000 });
    mockTablet();
    const style = document.createElement('style');
    style.textContent = SIDE_NAV_CSS;
    document.head.append(style);
    try {
      const { block } = buildArticle('<h2>First</h2><h2>Second</h2><h2>Third</h2><h2>Fourth</h2>');
      await init(block);
      const button = block.querySelector('button');
      const icon = button.querySelector('.blog-side-navigation-toggle-icon');
      for (const font of ['Arial', 'serif']) {
        button.style.fontFamily = font;
        for (const expanded of [true, false]) {
          if (button.getAttribute('aria-expanded') !== String(expanded)) button.click();
          const bounds = button.getBoundingClientRect();
          const iconBounds = icon.getBoundingClientRect();
          const iconStyle = getComputedStyle(icon);
          expect(bounds.width).to.equal(32);
          expect(bounds.height).to.equal(32);
          const vertical = getComputedStyle(icon, '::after');
          expect(vertical.display === 'none').to.equal(expanded);
          const strokes = expanded
            ? [['::before', 6, 2]]
            : [['::before', 12, 2], ['::after', 2, 12]];
          for (const [pseudo, expectedWidth, expectedHeight] of strokes) {
            const stroke = getComputedStyle(icon, pseudo);
            const width = parseFloat(stroke.width);
            const height = parseFloat(stroke.height);
            expect(width).to.equal(expectedWidth);
            expect(height).to.equal(expectedHeight);
            const centerX = iconBounds.left + parseFloat(stroke.left)
              + parseFloat(iconStyle.borderLeftWidth) + parseFloat(stroke.marginLeft) + width / 2;
            const centerY = iconBounds.top + parseFloat(stroke.top)
              + parseFloat(iconStyle.borderTopWidth) + parseFloat(stroke.marginTop) + height / 2;
            expect(centerX).to.be.closeTo(bounds.left + bounds.width / 2, 0.1);
            expect(centerY).to.be.closeTo(bounds.top + bounds.height / 2, 0.1);
          }
        }
      }
    } finally {
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('preserves separate mobile and desktop expansion states and moves focus before hiding links', async () => {
    const media = mockTablet();
    const { block } = buildArticle('<h2>First</h2><h2>Second</h2><h2>Third</h2><h2>Fourth</h2>');
    await init(block);
    const button = block.querySelector('button');
    const links = [...block.querySelectorAll('a')];
    links[1].focus({ preventScroll: true });
    button.click();
    expect(button.getAttribute('aria-expanded')).to.equal('false');
    expect(block.querySelectorAll('li[hidden]').length).to.equal(3);
    expect(document.activeElement === button).to.equal(true);
    media.matches = false;
    media.dispatchEvent(new Event('change'));
    expect(button.hidden).to.equal(false);
    expect(button.getAttribute('aria-expanded')).to.equal('true');
    expect(block.querySelectorAll('li[hidden]').length).to.equal(0);
    links[1].focus({ preventScroll: true });
    button.click();
    expect(block.querySelectorAll('li[hidden]').length).to.equal(3);
    expect(document.activeElement === button).to.equal(true);
    media.matches = true;
    media.dispatchEvent(new Event('change'));
    expect(button.getAttribute('aria-expanded')).to.equal('false');
    expect(block.querySelectorAll('li[hidden]').length).to.equal(3);
    button.click();
    links[1].focus({ preventScroll: true });
    media.matches = false;
    media.dispatchEvent(new Event('change'));
    expect(button.getAttribute('aria-expanded')).to.equal('false');
    expect(block.querySelectorAll('li[hidden]').length).to.equal(3);
    expect(document.activeElement === button).to.equal(true);
  });

  it('keeps short lists open at every width, lets them close on mobile and keeps focus in the list', async () => {
    const media = mockTablet();
    for (const count of [2, 3]) {
      const { main, block } = buildArticle(
        Array.from({ length: count }, (_, index) => `<h2>Section ${index}</h2>`).join(''),
      );
      await init(block);
      const links = [...block.querySelectorAll('a')];
      expect(block.querySelector('button')).not.to.exist;
      expect(block.querySelectorAll('li[hidden]').length).to.equal(0);
      links[1].focus({ preventScroll: true });
      media.matches = false;
      media.dispatchEvent(new Event('change'));
      const button = block.querySelector('button');
      expect(button.parentElement).to.equal(links[0].parentElement);
      expect(button.getAttribute('aria-expanded')).to.equal('true');
      expect(block.querySelectorAll('li[hidden]').length).to.equal(0);
      expect(document.activeElement === links[1]).to.equal(true);
      button.click();
      expect(block.querySelectorAll('li[hidden]').length).to.equal(count - 1);
      expect(document.activeElement === button).to.equal(true);
      media.matches = true;
      media.dispatchEvent(new Event('change'));
      // The toggle leaves the page with focus on it, so focus moves to the first link.
      expect(button.isConnected).to.equal(false);
      expect(block.querySelectorAll('li[hidden]').length).to.equal(0);
      expect(document.activeElement === links[0]).to.equal(true);
      links[1].click();
      await Promise.resolve();
      expect(button.isConnected).to.equal(false);
      expect(block.querySelectorAll('li[hidden]').length).to.equal(0);
      expect(document.activeElement === main.querySelectorAll('h2')[1]).to.equal(true);
      main.remove();
    }
  });

  it('tracks sections in both scroll directions without moving focus, scrolling, or changing the URL', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    await setViewport({ width: 1440, height: 1000 });
    const style = document.createElement('style');
    style.textContent = SIDE_NAV_CSS;
    document.head.append(style);
    const { main, block } = buildArticle('<h2>First</h2><h2>Second</h2><h2>Third</h2>');
    let positions = [20, 1000, 2000];
    let scrollTop = 0;
    const scrollPosition = stub(window, 'scrollY').get(() => scrollTop);
    const rectangles = [...main.querySelectorAll('h2')].map((heading, index) => (
      stub(heading, 'getBoundingClientRect').callsFake(() => ({ top: positions[index] - scrollTop }))
    ));
    try {
      await init(block);
      const links = [...block.querySelectorAll('a')];
      const current = () => [...block.querySelectorAll('[aria-current="location"]')];
      expect(current()).to.deep.equal([links[0]]);
      links[0].focus({ preventScroll: true });
      const url = window.location.href;
      for (const [position, activeIndex] of [
        [1020, 1],
        [2020, 2],
        [0, 0],
      ]) {
        scrollTop = position;
        window.dispatchEvent(new Event('scroll'));
        await new Promise(requestAnimationFrame);
        expect(current()).to.deep.equal([links[activeIndex]]);
        links.forEach((link, index) => {
          expect(getComputedStyle(link.parentElement).backgroundColor)
            .to.equal('rgba(0, 0, 0, 0)');
          expect(getComputedStyle(link).borderInlineStartWidth).to.equal('0px');
          expect(getComputedStyle(link).paddingInlineStart).to.equal('8px');
          expect(getComputedStyle(link).fontWeight).to.equal(index === activeIndex ? '800' : '400');
        });
        expect(document.activeElement).to.equal(links[0]);
        expect(window.location.href).to.equal(url);
        expect(scrollStub.called).to.equal(false);
      }
      positions = [20, 500, 2000];
      scrollTop = 750;
      window.dispatchEvent(new Event('resize'));
      await new Promise(requestAnimationFrame);
      expect(current()).to.deep.equal([links[1]]);
    } finally {
      style.remove();
      rectangles.forEach((rectangle) => rectangle.restore());
      scrollPosition.restore();
      await setViewport(originalViewport);
    }
  });

  [[true, 4], [false, 4]].forEach(([tablet, count]) => {
    it(`shows the active section while collapsed with ${count} links on ${tablet ? 'desktop' : 'mobile'}`, async () => {
      const originalViewport = { width: window.innerWidth, height: window.innerHeight };
      await setViewport({ width: tablet ? 1440 : 390, height: 1000 });
      mockTablet(tablet);
      const titles = ['First', 'Second', 'Third', 'Fourth'].slice(0, count);
      const { main, block } = buildArticle(titles.map((title) => `<h2>${title}</h2>`).join(''));
      const positions = titles.map((_, index) => 20 + index * 1000);
      let scrollTop = 0;
      const scrollPosition = stub(window, 'scrollY').get(() => scrollTop);
      const rectangles = [...main.querySelectorAll('h2')].map((heading, index) => (
        stub(heading, 'getBoundingClientRect').callsFake(() => ({ top: positions[index] - scrollTop }))
      ));
      const style = document.createElement('style');
      style.textContent = SIDE_NAV_CSS;
      document.head.append(style);
      try {
        await init(block);
        const button = block.querySelector('button');
        const items = [...block.querySelectorAll('nav > ul > li')];
        const links = items.map((item) => item.querySelector('a'));
        button.click();
        button.focus({ preventScroll: true });
        const url = window.location.href;
        for (const activeIndex of [count - 1, 0, 1]) {
          scrollTop = activeIndex ? positions[activeIndex] + 10 : 0;
          window.dispatchEvent(new Event('scroll'));
          await new Promise(requestAnimationFrame);
          const visible = items.filter((item) => !item.hidden);
          expect(visible.length).to.equal(1);
          expect(visible[0] === items[activeIndex]).to.equal(true);
          expect(visible[0].querySelector('a').textContent).to.equal(titles[activeIndex]);
          expect(visible[0].querySelector('a').getAttribute('href'))
            .to.equal(`#${titles[activeIndex].toLowerCase()}`);
          expect(links[activeIndex].getAttribute('aria-current')).to.equal('location');
          expect(getComputedStyle(links[activeIndex]).fontWeight).to.equal(tablet ? '800' : '700');
          expect(button.parentElement === visible[0]).to.equal(true);
          expect(button.getAttribute('aria-expanded')).to.equal('false');
          expect(getComputedStyle(visible[0]).display).to.equal('flex');
          expect(getComputedStyle(visible[0]).borderTopWidth).to.equal('0px');
          expect(getComputedStyle(visible[0]).backgroundColor)
            .to.equal('rgba(0, 0, 0, 0)');
          expect(items.filter((item) => getComputedStyle(item).display !== 'none').length).to.equal(1);
          expect(document.activeElement === button).to.equal(true);
          expect(window.location.href).to.equal(url);
          expect(scrollStub.called).to.equal(false);
        }
        button.click();
        expect(items.every((item) => !item.hidden)).to.equal(true);
        expect(links.map((link) => link.textContent)).to.deep.equal(titles);
        const expandedControl = items[0];
        expect(button.parentElement === expandedControl).to.equal(true);
        expect(document.activeElement === button).to.equal(true);
        if (!tablet) {
          expect(expandedControl.querySelector('.blog-side-navigation-label').textContent)
            .to.equal(titles[0]);
          scrollTop = positions[2] + 10;
          window.dispatchEvent(new Event('scroll'));
          await new Promise(requestAnimationFrame);
          expect(expandedControl.querySelector('.blog-side-navigation-label').textContent)
            .to.equal(titles[0]);
          expect(links[2].getAttribute('aria-current')).to.equal('location');
          expect(getComputedStyle(links[2]).fontWeight).to.equal('700');
          expect(getComputedStyle(items[2]).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
          expect(getComputedStyle(links[1]).fontWeight).to.equal('400');
          scrollTop = positions[1] + 10;
          window.dispatchEvent(new Event('scroll'));
          await new Promise(requestAnimationFrame);
        }
        links[0].focus({ preventScroll: true });
        button.click();
        expect(items[1].hidden).to.equal(false);
        expect(items[0].hidden).to.equal(true);
        expect(document.activeElement === button).to.equal(true);
      } finally {
        style.remove();
        rectangles.forEach((rectangle) => rectangle.restore());
        scrollPosition.restore();
        await setViewport(originalViewport);
      }
    });
  });

  it('caches heading geometry during scrolling and refreshes it after layout changes', async () => {
    const { main, block } = buildArticle(
      Array.from({ length: 100 }, (_, index) => `<h2>Section ${index}</h2>`).join(''),
    );
    const navigation = document.createElement('div');
    navigation.className = 'global-navigation';
    main.prepend(navigation);
    let navigationBottom = 64;
    let scrollTop = 0;
    let onResize;
    const positions = Array.from({ length: 100 }, (_, index) => (index + 1) * 100);
    const headings = [...main.querySelectorAll('h2')];
    const rectangles = headings.map((heading, index) => (
      stub(heading, 'getBoundingClientRect').callsFake(() => ({ top: positions[index] - scrollTop }))
    ));
    const scrollPosition = stub(window, 'scrollY').get(() => scrollTop);
    const navigationRectangle = stub(navigation, 'getBoundingClientRect')
      .callsFake(() => ({ bottom: navigationBottom }));
    const computedStyle = stub(window, 'getComputedStyle').callThrough();
    const observer = { observe: stub(), disconnect: stub() };
    const resizeObserver = stub(window, 'ResizeObserver').callsFake((callback) => {
      onResize = callback;
      return observer;
    });
    try {
      await init(block);
      const links = [...block.querySelectorAll('a')];
      for (const [position, activeIndex] of [[180, 1], [9800, 97], [0, 0]]) {
        scrollTop = position;
        window.dispatchEvent(new Event('scroll'));
        await new Promise(requestAnimationFrame);
        expect(links[activeIndex].getAttribute('aria-current')).to.equal('location');
      }
      scrollTop = 110;
      for (const [bottom, activeIndex] of [[100, 1], [0, 0]]) {
        navigationBottom = bottom;
        window.dispatchEvent(new Event('scroll'));
        await new Promise(requestAnimationFrame);
        expect(links[activeIndex].getAttribute('aria-current')).to.equal('location');
      }
      expect(rectangles.every((rectangle) => rectangle.calledOnce)).to.equal(true);
      // Not withArgs: sinon checks element arguments by appending a child to them.
      const headingStyleCalls = () => computedStyle.getCalls()
        .filter((call) => call.args[0] === headings[0]).length;
      expect(headingStyleCalls()).to.equal(1);
      positions[1] = 150;
      headings[0].style.scrollMarginTop = '100px';
      onResize();
      await new Promise(requestAnimationFrame);
      expect(links[1].getAttribute('aria-current')).to.equal('location');
      expect(rectangles.every((rectangle) => rectangle.calledTwice)).to.equal(true);
      expect(headingStyleCalls()).to.equal(2);
      expect(observer.observe.calledWith(main)).to.equal(false);
      expect(observer.observe.calledWith(main.querySelector('.blog-article-start'))).to.equal(true);
      block.remove();
      window.dispatchEvent(new Event('scroll'));
      await new Promise(requestAnimationFrame);
      expect(observer.disconnect.calledOnce).to.equal(true);
    } finally {
      rectangles.forEach((rectangle) => rectangle.restore());
      scrollPosition.restore();
      navigationRectangle.restore();
      computedStyle.restore();
      resizeObserver.restore();
    }
  });

  it('replaces section tracking when the navigation is reinitialized', async () => {
    const { main, block } = buildArticle('<h2>First</h2><h2>Second</h2>');
    let scrollTop = 0;
    const scrollPosition = stub(window, 'scrollY').get(() => scrollTop);
    const positions = [20, 200];
    const rectangles = [...main.querySelectorAll('h2')].map((heading, index) => (
      stub(heading, 'getBoundingClientRect').callsFake(() => ({ top: positions[index] - scrollTop }))
    ));
    try {
      await init(block);
      const oldLinks = [...block.querySelectorAll('a')];
      await init(block);
      const links = [...block.querySelectorAll('a')];
      scrollTop = 220;
      window.dispatchEvent(new Event('scroll'));
      await new Promise(requestAnimationFrame);
      expect(links[1].getAttribute('aria-current')).to.equal('location');
      expect(links[0].hasAttribute('aria-current')).to.equal(false);
      expect(oldLinks[1].hasAttribute('aria-current')).to.equal(false);
    } finally {
      rectangles.forEach((rectangle) => rectangle.restore());
      scrollPosition.restore();
    }
  });

  it('avoids duplicate IDs and does not duplicate the list on reinitialization', async () => {
    const { main, block } = buildArticle('<h2>Section</h2>');
    main.insertAdjacentHTML('beforeend', '<div id="section"></div>');
    await init(block);
    expect(block.querySelector('a').getAttribute('href')).to.equal('#section-1');
    await init(block);
    expect(block.querySelectorAll('nav').length).to.equal(1);
    expect(block.querySelectorAll('a').length).to.equal(1);
    expect(main.querySelectorAll('.blog-article-start').length).to.equal(1);
    expect(block.querySelector('a').getAttribute('href')).to.equal('#section-1');
  });

  it('requires the new blog header and reports an invalid standalone placement', async () => {
    const previousLana = window.lana;
    const log = stub();
    window.lana = { log };
    try {
      const { block } = buildArticle('<h2>Section</h2>', false);
      await init(block);
      expect(block.hidden).to.equal(true);
      expect(log.calledOnce).to.equal(true);
    } finally {
      window.lana = previousLana;
    }
  });
});

describe('blog-side-navigation-c2 C2 routing', () => {
  it('loads from the C2 directory on a foundation=c2 page', async () => {
    const foundation = document.createElement('meta');
    foundation.name = 'foundation';
    foundation.content = 'c2';
    document.head.append(foundation);
    const block = document.createElement('div');
    block.className = 'blog-side-navigation-c2';
    document.body.append(block);
    try {
      await loadBlock(block);

      expect(block.dataset.reason).to.be.undefined;
      expect(block.dataset.blockStatus).to.equal('loaded');
      expect(document.head.querySelector('link[href$="/forge/blocks/blog-side-navigation-c2/blog-side-navigation-c2.css"]')).to.exist;
    } finally {
      block.remove();
      foundation.remove();
    }
  });
});
