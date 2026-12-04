import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { getConfig, loadBlock, setConfig } from '../../../../libs/utils/utils.js';

const locales = { '': { ietf: 'en-US', tk: 'hah7vzn.css' } };
setConfig({ locales, codeRoot: '/libs', miloLibs: '/libs' });
const config = getConfig();
// Resolve reading-time placeholders locally so tests never hit the network.
config.placeholders = { '1-min-read': '1 min read', '5-min-read': '5 min read', 'related-content': 'Related content' };

const { default: init } = await import('../../../../libs/c2/blocks/forge-related-content-card/forge-related-content-card.js');
const utilsPath = '../../../../libs/c2/blocks/forge-blog-header/forge-blog-utils.js';
const { copyMedia, getReadingTime, getReadingTimeText } = await import(utilsPath);

const WORD = 'lorem';

function words(count) {
  return new Array(count).fill(WORD).join(' ');
}

// Builds a minimal fetched-article document for the fetch stub.
function buildArticle({
  title = 'Card Metadata Title.',
  ogTitle = 'OG Title | Adobe Blog',
  cardDate = '2026-04-20',
  pubDate = '2026-04-20',
  tags = 'caas:content-type/blog, caas:topic/news, caas:topic/summit',
  bodyWords = 400,
  bodyText = words(bodyWords),
  cardImage = true,
  cardImageSrc = './media_abc.png?width=750&format=png',
  ogImage = '/mock/og-image.png',
} = {}) {
  const cardImageRow = cardImage ? `
    <div><div>cardImage</div><div>
      <picture>
        <source type="image/webp" srcset="./media_abc.png?width=2000&format=webply" media="(min-width: 600px)">
        <img loading="lazy" alt="" src="${cardImageSrc}" width="1512" height="852">
      </picture>
    </div></div>` : '';
  const cardDateRow = cardDate ? `<div><div>cardDate</div><div>${cardDate}</div></div>` : '';
  const tagsRow = tags ? `<div><div>Tags</div><div>${tags}</div></div>` : '';
  const titleRow = title ? `<div><div>Title</div><div>${title}</div></div>` : '';
  const ogTitleMeta = ogTitle ? `<meta property="og:title" content="${ogTitle}">` : '';
  const pubDateMeta = pubDate ? `<meta name="publication-date" content="${pubDate}">` : '';
  const ogImageMeta = ogImage ? `<meta property="og:image" content="${ogImage}">` : '';

  return `<!DOCTYPE html><html><head>
    <title>Document Title</title>
    ${ogTitleMeta}
    ${pubDateMeta}
    ${ogImageMeta}
  </head><body><main>
    <div class="article-header"><h1>${words(1000)}</h1></div>
    <div class="section">
      <div class="card-metadata">
        ${titleRow}
        ${cardDateRow}
        ${cardImageRow}
        <div><div>primaryTag</div><div>caas:content-type/blog</div></div>
        ${tagsRow}
      </div>
      <p>${bodyText}</p>
    </div>
  </main></body></html>`;
}

let fetchStub;
let originalLana;
let originalLocale;
let originalPlaceholders;

function stubFetch(routes) {
  fetchStub = sinon.stub(window, 'fetch').callsFake(async (url) => {
    const route = routes[url];
    if (!route) return { ok: false, status: 404, text: async () => '' };
    return { ok: true, status: 200, text: async () => route };
  });
}

describe('forge-related-content-card', () => {
  beforeEach(async () => {
    originalLana = window.lana;
    originalLocale = config.locale;
    originalPlaceholders = config.placeholders;
    window.lana = { log: sinon.spy() };
    document.body.innerHTML = await readFile({ path: './mocks/body.html' });
    stubFetch({
      '/mock/full-article': buildArticle(),
      '/mock/sparse-article': buildArticle({
        title: 'Sparse Title.', cardDate: '', pubDate: '', tags: '', cardImage: false, bodyWords: 100,
      }),
    });
  });

  afterEach(() => {
    fetchStub.restore();
    window.lana = originalLana;
    config.locale = originalLocale;
    config.placeholders = originalPlaceholders;
  });

  it('renders a card from authored data only (no link)', async () => {
    const block = document.querySelector('#card-data');
    await init(block);
    // Card is always a link element; absent an href it carries no destination.
    const anchor = block.querySelector('a.related-content-card-link');
    expect(anchor).to.exist;
    expect(anchor.hasAttribute('href')).to.be.false;
    expect(block.querySelector('h3').textContent).to.equal('Introducing Adobe Brand Intelligence.');
    // Authored date formatted to localized month + year.
    expect(block.querySelector('.related-content-card-eyebrow').textContent).to.equal('April 2026');
    // Authored reading time preserved verbatim; authored category wins.
    expect(block.querySelector('.related-content-card-readtime').textContent).to.equal('5 mins');
    expect(block.querySelector('.related-content-card-category').textContent).to.equal('news');
    expect(fetchStub.called).to.be.false;
  });

  it('renders titles and metadata with angle brackets as literal text', async () => {
    const block = document.querySelector('#card-data');
    block.querySelector('h2').textContent = 'Comparing <models> & tools';
    await init(block);
    expect(block.querySelector('h3').textContent).to.equal('Comparing <models> & tools');
    expect(block.querySelector('h3 models')).to.not.exist;
  });

  it('labels the card "Related content" when no placeholder sheet has the row', async () => {
    const { 'related-content': omitted, ...rest } = config.placeholders;
    config.placeholders = rest;
    const block = document.querySelector('#card-data');
    await init(block);
    expect(omitted).to.equal('Related content');
    const label = block.querySelector(':scope > p.related-content-card-label');
    expect(label.textContent).to.equal('Related content');
    expect(label.nextElementSibling.matches('a.related-content-card-link')).to.be.true;
  });

  it('labels the card with the localised placeholder', async () => {
    config.placeholders = { ...config.placeholders, 'related-content': 'Contenu similaire' };
    const block = document.querySelector('#card-data');
    await init(block);
    expect(block.querySelector('.related-content-card-label').textContent).to.equal('Contenu similaire');
  });

  it('builds a whole-card link from a linked article', async () => {
    const block = document.querySelector('#card-link');
    await init(block);
    const anchor = block.querySelector('a.related-content-card-link');
    expect(anchor).to.exist;
    expect(block.querySelectorAll('a').length).to.equal(1);
    expect(anchor.getAttribute('href')).to.contain('/mock/full-article');
    expect(block.querySelector('h3').textContent).to.equal('Card Metadata Title.');
    expect(block.querySelector('.related-content-card-eyebrow').textContent).to.equal('April 2026');
    // First caas:topic tag -> category label.
    expect(block.querySelector('.related-content-card-category').textContent).to.equal('News');
  });

  describe('styles', () => {
    let stylesheet;

    before(async () => {
      stylesheet = document.createElement('style');
      const paths = ['../../../../libs/c2/styles/styles.css', '../../../../libs/c2/blocks/forge-related-content-card/forge-related-content-card.css'];
      stylesheet.textContent = (await Promise.all(paths.map((path) => readFile({ path })))).join('\n');
      document.head.append(stylesheet);
    });

    after(() => {
      stylesheet.remove();
    });

    ['#card-data', '#card-link', '#card-mix'].forEach((selector) => {
      it(`hides the date without hiding the title or metadata (${selector})`, async () => {
        const block = document.querySelector(selector);
        block.classList.add('no-date');
        await init(block);
        const date = block.querySelector('.related-content-card-eyebrow');
        expect(date.textContent).to.equal('April 2026');
        expect(getComputedStyle(date).display).to.equal('none');
        expect(getComputedStyle(block.querySelector('h3')).display).not.to.equal('none');
        expect(getComputedStyle(block.querySelector('.related-content-card-meta')).display)
          .not.to.equal('none');
        block.classList.remove('no-date');
        expect(getComputedStyle(date).display).not.to.equal('none');
      });
    });

    it('draws the card on the subtle fill with a 1px disabled-border stroke inside its 12px corners', async () => {
      const block = document.querySelector('#card-link');
      await init(block);
      const link = block.querySelector('.related-content-card-link');
      const card = getComputedStyle(link);
      expect([card.borderTopWidth, card.borderTopLeftRadius, card.backgroundColor])
        .to.deep.equal(['0px', '12px', 'rgb(248, 248, 248)']);
      const stroke = getComputedStyle(link, '::after');
      const looks = ['borderTopWidth', 'borderTopStyle', 'borderTopColor', 'borderTopLeftRadius', 'position', 'top', 'left', 'pointerEvents'];
      expect(looks.map((prop) => stroke[prop]))
        .to.deep.equal(['1px', 'solid', 'rgb(198, 198, 198)', '12px', 'absolute', '0px', '0px', 'none']);
      expect(card.maxWidth).to.equal('none');
    });

    it('lays the card out at the Figma sizes below 1024px and from 1024px', async () => {
      const { innerWidth: width, innerHeight: height } = window;
      const block = document.querySelector('#card-link');
      block.style.width = '327px';
      await init(block);
      const card = block.querySelector('.related-content-card-link');
      const image = block.querySelector('.related-content-card-image');
      const copy = block.querySelector('.related-content-card-copy');
      try {
        await setViewport({ width: 375, height });
        expect(card.getBoundingClientRect().height).to.be.at.least(132);
        expect(copy.getBoundingClientRect().width).to.equal(202);
        const cardWidth = card.getBoundingClientRect().width;
        expect(image.getBoundingClientRect().width).to.equal(cardWidth - 202);
        expect(getComputedStyle(copy).padding).to.equal('16px');
        await setViewport({ width: 1023, height });
        expect(copy.getBoundingClientRect().width).to.equal(202);
        expect(getComputedStyle(copy).padding).to.equal('16px');
        await setViewport({ width: 1024, height });
        block.style.width = '621px';
        expect(image.getBoundingClientRect().width).to.equal(116);
        const cardHeight = card.getBoundingClientRect().height;
        expect(image.getBoundingClientRect().height).to.equal(cardHeight);
        expect(getComputedStyle(copy).padding).to.equal('24px 16px');
        // A two-line title fills Figma's 132 exactly; the stroke adds nothing around it.
        block.querySelector('.related-content-card-title').textContent = new Array(20).fill('Typography gyp').join(' ');
        expect(copy.getBoundingClientRect().height).to.equal(132);
        expect(card.getBoundingClientRect().height).to.equal(132);
        expect(image.getBoundingClientRect().height).to.equal(132);
        await setViewport({ width: 1440, height });
        expect(getComputedStyle(copy).padding).to.equal('24px');
      } finally {
        await setViewport({ width, height });
      }
    });

    it('labels the card in the body face, 24px above it', async () => {
      const { innerWidth: width, innerHeight: height } = window;
      const block = document.querySelector('#card-link');
      await init(block);
      const label = getComputedStyle(block.querySelector('.related-content-card-label'));
      try {
        await setViewport({ width: 375, height });
        expect([label.fontSize, label.lineHeight, label.marginBottom])
          .to.deep.equal(['16px', '20px', '24px']);
        await setViewport({ width: 1023, height });
        expect([label.fontSize, label.lineHeight]).to.deep.equal(['16px', '20px']);
        await setViewport({ width: 1024, height });
        expect([label.fontSize, label.lineHeight]).to.deep.equal(['18px', '24px']);
        await setViewport({ width: 1440, height });
        expect([label.fontSize, label.lineHeight]).to.deep.equal(['20px', '24px']);
      } finally {
        await setViewport({ width, height });
      }
    });

    it('gives the meta and the pipe one colour, and flips the fixed greys in dark', async () => {
      const block = document.querySelector('#card-link');
      await init(block);
      const meta = block.querySelector('.related-content-card-meta');
      const pipe = block.querySelector('.related-content-card-separator');
      expect(getComputedStyle(meta).color).to.equal('rgb(41, 41, 41)');
      expect(getComputedStyle(pipe).color).to.equal(getComputedStyle(meta).color);
      document.body.classList.add('dark');
      try {
        expect(getComputedStyle(meta).color).to.not.equal('rgb(41, 41, 41)');
        expect(getComputedStyle(block.querySelector('.related-content-card-link'), '::after').borderTopColor)
          .to.not.equal('rgb(198, 198, 198)');
      } finally {
        document.body.classList.remove('dark');
      }
    });

    ['ja', 'ja-JP', 'ko', 'ko-KR', 'ar', 'en-US'].forEach((language) => {
      it(`uses the card title type and a two-line title clamp (${language})`, async () => {
        const { innerWidth: width, innerHeight: height } = window;
        await setViewport({ width: 1024, height });
        const block = document.querySelector('#card-data');
        block.lang = language;
        block.style.width = '320px';
        const titleText = new Array(50).fill('Typography gyp').join(' ');
        block.querySelector('h2').textContent = titleText;
        await init(block);
        const title = block.querySelector('h3');
        const style = getComputedStyle(title);
        expect(title.classList.contains('heading-6')).to.be.true;
        expect(block.querySelector('.related-content-card-eyebrow').classList.contains('eyebrow')).to.be.true;
        expect(style.fontWeight).to.equal('900');
        expect(style.letterSpacing).to.equal('-0.2px');
        expect(style.fontSize).to.equal('16px');
        expect(style.lineHeight).to.equal('18px');
        expect(style.webkitLineClamp).to.equal('2');
        expect(style.overflow).to.equal('hidden');
        expect(title.getBoundingClientRect().height)
          .to.be.closeTo(parseFloat(style.lineHeight) * 2, 0.05);
        expect(title.scrollHeight).to.be.greaterThan(title.clientHeight);
        expect(title.textContent).to.equal(titleText);
        await setViewport({ width: 1023, height });
        expect([getComputedStyle(title).fontSize, getComputedStyle(title).lineHeight]).to.deep.equal(['16px', '16px']);
        await setViewport({ width, height });
      });
    });
  });

  it('decorates each authored viewport and swaps them on resize', async () => {
    const { innerWidth: width, innerHeight: height } = window;
    const block = document.querySelector('#card-data');
    block.innerHTML = `
      <div><div>mobile-viewport</div></div>
      <div><div><h2><a href="https://business.adobe.com/m">Mobile title</a></h2></div></div>
      <div><div>desktop-viewport</div></div>
      <div><div><h2><a href="https://business.adobe.com/d">Desktop title</a></h2></div></div>`;
    await setViewport({ width: 600, height });
    try {
      await init(block);
      expect(block.classList.contains('container')).to.be.true;
      expect(block.querySelector('.related-content-card-title').textContent).to.equal('Mobile title');
      expect(block.querySelector('.related-content-card-link').href).to.equal('https://business.adobe.com/m');
      await setViewport({ width: 1300, height });
      await new Promise((resolve) => { requestAnimationFrame(resolve); });
      expect(block.querySelector('.related-content-card-title').textContent).to.equal('Desktop title');
      expect(block.querySelectorAll('.related-content-card-link').length).to.equal(1);
      expect(block.firstElementChild.matches('p.related-content-card-label')).to.be.true;
      expect(block.querySelectorAll('.related-content-card-label').length).to.equal(1);
    } finally {
      await setViewport({ width, height });
    }
  });

  it('preserves the query when fetching a same-origin article', async () => {
    fetchStub.restore();
    stubFetch({ '/mock/full-article?version=2': buildArticle({ title: 'Version two.' }) });
    const block = document.querySelector('#card-link');
    block.querySelector('a').href = '/mock/full-article?version=2#section';
    await init(block);
    expect(fetchStub.calledOnceWithExactly('/mock/full-article?version=2')).to.be.true;
    expect(block.querySelector('h3').textContent).to.equal('Version two.');
    expect(block.querySelector('.related-content-card-link').hash).to.equal('#section');
  });

  it('preserves the origin when fetching a cross-origin article', async () => {
    const articleUrl = 'https://example.com/mock/full-article?version=2';
    fetchStub.restore();
    stubFetch({ [articleUrl]: buildArticle({ title: 'Other origin.', cardImage: false, ogImage: '' }) });
    const block = document.querySelector('#card-link');
    block.querySelector('a').href = `${articleUrl}#section`;
    await init(block);
    expect(fetchStub.calledOnceWithExactly(articleUrl)).to.be.true;
    expect(block.querySelector('h3').textContent).to.equal('Other origin.');
    expect(block.querySelector('.related-content-card-link').href).to.equal(`${articleUrl}#section`);
  });

  it('resolves relative linked image URLs against the article URL', async () => {
    const block = document.querySelector('#card-link');
    await init(block);
    const img = block.querySelector('.related-content-card-image img');
    expect(img.getAttribute('src')).to.contain('/mock/media_abc.png');
    expect(img.getAttribute('src').startsWith('http')).to.be.true;
    const source = block.querySelector('.related-content-card-image source');
    expect(source.getAttribute('srcset')).to.contain('/mock/media_abc.png');
    expect(img.getAttribute('alt')).to.equal('');
  });

  it('prefers authored title and image, filling gaps from the link', async () => {
    const block = document.querySelector('#card-mix');
    await init(block);
    expect(block.querySelector('h3').textContent).to.equal('A different title than what is in the card metadata.');
    // Authored image retained (not the linked image).
    expect(block.querySelector('.related-content-card-image img').getAttribute('src')).to.equal('/authored-mix.png');
    // Gaps filled from link.
    expect(block.querySelector('.related-content-card-eyebrow').textContent).to.equal('April 2026');
    expect(block.querySelector('.related-content-card-category').textContent).to.equal('News');
    expect(block.querySelector('a.related-content-card-link')).to.exist;
  });

  it('honors empty authored slots and partial overrides', async () => {
    const block = document.querySelector('#card-partial');
    await init(block);
    expect(block.querySelector('h3').textContent).to.equal('Authored heading D.');
    // Empty reading-time slot falls back to the computed linked value.
    expect(block.querySelector('.related-content-card-readtime').textContent).to.equal('2 min read');
    // Authored category wins over linked.
    expect(block.querySelector('.related-content-card-category').textContent)
      .to.equal('My Custom Category');
  });

  ['', '<h2></h2>'].forEach((heading) => {
    it(`preserves authored fields with an ${heading ? 'empty' : 'omitted'} title`, async () => {
      const block = document.querySelector('#card-partial');
      const textCell = block.querySelector('h2').parentElement;
      block.querySelector('a').parentElement.innerHTML = '<p><a href="/mock/full-article">Article</a></p>';
      textCell.innerHTML = `
        <p><strong>2026-06-15</strong></p>
        ${heading}
        <p>7 mins</p>
        <p>My Custom Category</p>`;
      await init(block);
      expect(block.querySelector('h3').textContent).to.equal('Card Metadata Title.');
      expect(block.querySelector('.related-content-card-eyebrow').textContent).to.equal('June 2026');
      expect(block.querySelector('.related-content-card-readtime').textContent).to.equal('7 mins');
      expect(block.querySelector('.related-content-card-category').textContent).to.equal('My Custom Category');
    });
  });

  ['#card-link', '#card-mix'].forEach((selector) => {
    it(`preserves linked metadata when the optional image is malformed (${selector})`, async () => {
      fetchStub.restore();
      stubFetch({ '/mock/full-article': buildArticle({ cardImageSrc: 'http://' }) });
      const block = document.querySelector(selector);
      const authoredTitle = block.querySelector('h2')?.textContent;
      await init(block);
      expect(block.querySelector('h3').textContent).to.equal(authoredTitle || 'Card Metadata Title.');
      expect(block.classList.contains('related-content-card-unresolved')).to.be.false;
      expect(block.querySelector('.related-content-card-eyebrow').textContent).to.equal('April 2026');
      expect(block.querySelector('.related-content-card-readtime').textContent).to.equal('2 min read');
      expect(block.querySelector('.related-content-card-category').textContent).to.equal('News');
      const img = block.querySelector('.related-content-card-image img');
      if (selector === '#card-mix') {
        expect(img.getAttribute('src')).to.equal('/authored-mix.png');
      } else {
        expect(img === null).to.be.true;
      }
      expect(window.lana.log.calledOnce).to.be.true;
      expect(window.lana.log.firstCall.args[0]).to.contain('failed to resolve linked image');
    });
  });

  it('omits absent optional fields without dangling separators', async () => {
    const block = document.querySelector('#card-sparse');
    await init(block);
    expect(block.querySelector('h3').textContent).to.equal('Sparse Title.');
    expect(block.querySelector('.related-content-card-eyebrow')).to.be.null;
    expect(block.querySelector('.related-content-card-category')).to.be.null;
    expect(block.querySelector('.related-content-card-separator')).to.be.null;
    // Reading time still present and localized.
    expect(block.querySelector('.related-content-card-readtime').textContent).to.equal('1 min read');
  });

  it('counts reading time from main text only, excluding header and card-metadata', async () => {
    const block = document.querySelector('#card-link');
    await init(block);
    // 400 body words / 200 wpm = 2 min; excluded header (1000 words) is ignored.
    expect(block.querySelector('.related-content-card-readtime').textContent).to.equal('2 min read');
  });

  it('keeps an English reading time in reading order on a right-to-left page', async () => {
    const block = document.querySelector('#card-link');
    block.dir = 'rtl';
    await init(block);
    const time = block.querySelector('.related-content-card-readtime');
    expect(time.textContent).to.equal('2 min read');
    const [number, word] = [0, 2].map((offset) => {
      const range = document.createRange();
      range.setStart(time.firstChild, offset);
      range.setEnd(time.firstChild, offset + 1);
      return range.getBoundingClientRect();
    });
    expect(number.left).to.be.below(word.left);
  });

  ['related-content-card', 'forge-related-content-card'].forEach((className) => {
    it(`excludes ${className} blocks from linked article reading time`, async () => {
      fetchStub.restore();
      const article = buildArticle().replace(
        '</main>',
        `<div class="${className}">${words(1000)}</div></main>`,
      );
      stubFetch({ '/mock/full-article': article });
      const block = document.querySelector('#card-link');
      await init(block);
      expect(block.querySelector('.related-content-card-readtime').textContent).to.equal('2 min read');
    });
  });

  [[200, 1], [201, 2], [400, 2]].forEach(([wordCount, minutes]) => {
    it(`segments ${wordCount} Japanese words without spaces into ${minutes} minute(s)`, async () => {
      config.locale = { ...config.locale, ietf: 'ja-JP' };
      config.placeholders = {
        '1-min-read': '1\u5206\u3067\u8aad\u3081\u307e\u3059',
        '5-min-read': '5\u5206\u3067\u8aad\u3081\u307e\u3059',
      };
      fetchStub.restore();
      const article = buildArticle({ bodyText: '\u732b\u3002'.repeat(wordCount) });
      stubFetch({ '/mock/full-article': article });
      const block = document.querySelector('#card-link');
      await init(block);
      expect(block.querySelector('.related-content-card-readtime').textContent)
        .to.equal(`${minutes}\u5206\u3067\u8aad\u3081\u307e\u3059`);
      expect(fetchStub.calledOnceWithExactly('/mock/full-article')).to.be.true;
    });
  });

  [['zh-CN', '\u732b\u3002'], ['th', '\u0e41\u0e21\u0e27']].forEach(([ietf, word]) => {
    it(`segments ${ietf} words without spaces`, async () => {
      config.locale = { ...config.locale, ietf };
      fetchStub.restore();
      stubFetch({ '/mock/full-article': buildArticle({ bodyText: word.repeat(201) }) });
      const block = document.querySelector('#card-link');
      await init(block);
      expect(block.querySelector('.related-content-card-readtime').textContent).to.equal('2 min read');
    });
  });

  it('counts English article words on a Japanese page', async () => {
    config.locale = { ...config.locale, ietf: 'ja-JP' };
    const block = document.querySelector('#card-link');
    await init(block);
    expect(block.querySelector('.related-content-card-readtime').textContent).to.equal('2 min read');
  });

  it('preserves authored reading time on a Japanese page', async () => {
    config.locale = { ...config.locale, ietf: 'ja-JP' };
    const block = document.querySelector('#card-data');
    await init(block);
    expect(block.querySelector('.related-content-card-readtime').textContent).to.equal('5 mins');
    expect(fetchStub.called).to.be.false;
  });

  // A C2 article: its own header block, section metadata and card metadata are not copy, and
  // neither is the blog-layout-end section, the first one past the article.
  [[200, 1], [201, 2]].forEach(([copyWords, minutes]) => {
    it(`agrees with the header on a Japanese article of ${copyWords} words`, async () => {
      config.locale = { ...config.locale, ietf: 'ja-JP' };
      config.placeholders = {
        '1-min-read': '1\u5206\u3067\u8aad\u3081\u307e\u3059',
        '5-min-read': '5\u5206\u3067\u8aad\u3081\u307e\u3059',
      };
      const word = '\u732b\u3002';
      const article = '<html><body><main><div class="section"><div class="forge-blog-header">'
        + '<div><div><h1>\u732b\u306e\u8a18\u4e8b</h1></div></div>'
        + '<div><div>\u732b\u306b\u3064\u3044\u3066\u3002</div></div></div></div>'
        + `<div class="section"><p>${word.repeat(copyWords - 80)}</p><ul><li>${word.repeat(80)}</li></ul>`
        + '<div class="section-metadata"><div><div>style</div><div>xl spacing</div></div></div></div>'
        + '<div class="section"><div class="card-metadata"><div><div>Title</div>'
        + '<div>\u732b\u306e\u8a18\u4e8b</div></div></div></div>'
        + `<div class="section"><p>${word.repeat(50)}</p>`
        + '<div class="section-metadata"><div><div>style</div><div>blog-layout-end</div></div></div></div>'
        + '</main></body></html>';
      fetchStub.restore();
      stubFetch({ '/mock/full-article': article });
      const block = document.querySelector('#card-link');
      await init(block);
      const headerMinutes = getReadingTime(new DOMParser().parseFromString(article, 'text/html').querySelector('main'));
      expect(headerMinutes).to.equal(minutes);
      expect(block.querySelector('.related-content-card-readtime').textContent)
        .to.equal(await getReadingTimeText(headerMinutes, config));
    });
  });

  it('falls back to og:title when no card-metadata Title exists', async () => {
    fetchStub.restore();
    stubFetch({ '/mock/full-article': buildArticle({ title: '' }) });
    const block = document.querySelector('#card-link');
    await init(block);
    // og:title trimmed of the "| Adobe Blog" ending.
    expect(block.querySelector('h3').textContent).to.equal('OG Title');
  });

  it('copies linked media without attributes outside the allowlist', () => {
    // A parsed document is inert, as a fetched article is: its handlers never run.
    const html = '<picture onclick="x()"><source srcset="./a.webp 1x, ./b.webp 2x" type="image/webp" style="x">'
      + '<img src="./a.png" alt="A" onerror="x()" style="display:none" data-x="1"><script></script></picture>';
    const picture = new DOMParser().parseFromString(html, 'text/html').querySelector('picture');
    const copy = copyMedia(picture, 'https://example.com/blog/post');
    expect(copy.outerHTML).to.equal('<picture><source type="image/webp" '
      + 'srcset="https://example.com/blog/a.webp 1x, https://example.com/blog/b.webp 2x">'
      + '<img src="https://example.com/blog/a.png" alt="A"></picture>');
  });

  it('fetches only the authored link of each card row', async () => {
    const block = document.querySelector('#card-link');
    block.firstElementChild.firstElementChild.insertAdjacentHTML('beforeend', '<p><a href="/mock/other">Other</a></p>');
    await init(block);
    expect(fetchStub.calledOnceWithExactly('/mock/full-article')).to.be.true;
  });

  it('replaces only the number in a multi-digit reading time placeholder', async () => {
    config.placeholders = { '1-min-read': '1 min read', '5-min-read': '15 min read' };
    const block = document.querySelector('#card-link');
    await init(block);
    expect(block.querySelector('.related-content-card-readtime').textContent).to.equal('2 min read');
  });

  it('keeps the original link visible when the fetch fails', async () => {
    const block = document.querySelector('#card-fail');
    await init(block);
    expect(block.classList.contains('related-content-card-unresolved')).to.be.true;
    const anchor = block.querySelector('a');
    expect(anchor).to.exist;
    expect(anchor.getAttribute('href')).to.contain('/mock/missing');
    expect(block.querySelector('h3')).to.be.null;
  });
});

describe('forge-related-content-card C2 routing', () => {
  it('loads from the C2 directory on a foundation=c2 page', async () => {
    const foundation = document.createElement('meta');
    foundation.name = 'foundation';
    foundation.content = 'c2';
    document.head.append(foundation);
    const block = document.createElement('div');
    block.className = 'forge-related-content-card';
    document.body.append(block);
    try {
      await loadBlock(block);

      expect(block.dataset.reason).to.be.undefined;
      expect(block.dataset.blockStatus).to.equal('loaded');
      expect(document.head.querySelector('link[href$="/c2/blocks/forge-related-content-card/forge-related-content-card.css"]')).to.exist;
    } finally {
      block.remove();
      foundation.remove();
    }
  });
});
