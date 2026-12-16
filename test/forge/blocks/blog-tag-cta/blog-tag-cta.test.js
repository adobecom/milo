import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import init from '../../../../libs/forge/blocks/blog-tag-cta/blog-tag-cta.js';
import { getConfig, loadBlock, loadStyle, setConfig } from '../../../../libs/utils/utils.js';

const body = await readFile({ path: './mocks/body.html' });
const mapping = JSON.parse(await readFile({ path: './mocks/tag-mapping.json' }));

describe('Tag CTA', () => {
  let config;
  let language;
  let fetchStub;
  let lana;

  const setMetadata = (ids) => {
    document.querySelector('.card-metadata > div:last-child > div:last-child').textContent = ids;
  };

  before(async () => {
    await Promise.all([
      new Promise((resolve) => { loadStyle('/libs/c2/styles/styles.css', resolve); }),
      new Promise((resolve) => { loadStyle('/libs/forge/blocks/blog-tag-cta/blog-tag-cta.css', resolve); }),
    ]);
  });

  beforeEach(() => {
    document.body.innerHTML = body;
    config = getConfig();
    language = document.documentElement.lang;
    lana = window.lana;
    setConfig({
      placeholders: {
        blog: 'Blog',
        genstudio: 'GenStudio',
        b2b: 'Business-to-Business',
        personalization: 'Personalization',
        'generative-ai': 'Generative AI',
      },
    });
    document.documentElement.lang = 'en';
    window.lana = { log: sinon.spy() };
    fetchStub = sinon.stub(window, 'fetch')
      .callsFake(async () => new Response(JSON.stringify(mapping)));
  });

  afterEach(() => {
    setConfig(config);
    document.documentElement.lang = language;
    window.lana = lana;
    sinon.restore();
    document.body.innerHTML = '';
  });

  it('preserves the authored heading, links and order', async () => {
    const block = document.querySelector('.blog-tag-cta');
    const heading = block.querySelector('h2');
    const links = [...block.querySelectorAll('a')];
    await init(block);

    expect(block.firstElementChild === heading).to.be.true;
    expect(heading.id).to.equal('related-resources');
    expect(heading.textContent).to.equal('Explore related resources');
    expect(heading.classList.contains('tag-cta-heading')).to.be.true;
    expect(heading.classList.contains('heading-3')).to.be.true;
    const rendered = [...block.querySelectorAll('li > a')];
    expect(rendered.length).to.equal(links.length);
    expect(rendered.every((link, index) => link === links[index])).to.be.true;
    expect(block.querySelector('ul').getAttribute('role')).to.equal('list');
    expect(links[0].getAttribute('href')).to.equal('/resources/marketing');
    expect(fetchStub.called).to.be.false;
  });

  // Viewport width, heading size and tracking: the heading scale of the article's section titles.
  const headingScale = [
    [375, 24, -0.48], [1023, 24, -0.48], [1024, 32, -0.48], [1280, 48, -1.44], [1440, 48, -1.44],
  ];
  headingScale.forEach(([width, headingSize, tracking]) => {
    it(`aligns with the article column without adding an inset at ${width}px`, async () => {
      const originalViewport = { width: window.innerWidth, height: window.innerHeight };
      try {
        await setViewport({ width, height: 900 });
        const block = document.querySelector('.blog-tag-cta');
        const article = block.parentElement;
        article.classList.add('blog-article-section');
        article.style.cssText = 'width: 70%; margin-inline: auto';
        await init(block);
        const column = article.getBoundingClientRect();
        const tags = block.getBoundingClientRect();
        expect(tags.left).to.be.closeTo(column.left, 0.01);
        expect(tags.right).to.be.closeTo(column.right, 0.01);
        expect(block.querySelector('h2').getBoundingClientRect().left).to.equal(tags.left);
        const headingStyle = getComputedStyle(block.querySelector('h2'));
        expect(headingStyle.fontSize).to.equal(`${headingSize}px`);
        expect(headingStyle.lineHeight).to.equal(`${headingSize}px`);
        expect(headingStyle.letterSpacing).to.equal(`${tracking}px`);
        expect(headingStyle.fontWeight).to.equal('900');
        expect(headingStyle.fontFamily).to.contain('Adobe Clean Display');
        expect(headingStyle.marginBottom).to.equal('24px');
        expect(getComputedStyle(document.querySelector('.blog-tag-cta.multiple-rows')).maxWidth)
          .to.equal('800px');
      } finally {
        await setViewport(originalViewport);
      }
    });
  });

  it('keeps tag pills 40px tall with 16/20 medium text', async () => {
    const block = document.querySelector('.blog-tag-cta');
    await init(block);
    const pill = block.querySelector('.tag-cta-list a');
    const style = getComputedStyle(pill);
    expect(pill.getBoundingClientRect().height).to.equal(40);
    expect(style.fontSize).to.equal('16px');
    expect(style.lineHeight).to.equal('20px');
    expect(style.fontWeight).to.equal('500');
  });

  it('handles missing headings, links, and metadata', async () => {
    document.querySelector('.card-metadata').remove();
    const headingOnly = document.querySelector('.heading-only');
    await init(headingOnly);
    expect(headingOnly.children.length).to.equal(1);
    expect(headingOnly.querySelectorAll('ul').length).to.equal(0);
    expect(fetchStub.called).to.be.false;

    const linksOnly = document.querySelector('.links-only');
    await init(linksOnly);
    expect(linksOnly.querySelector('li > a').textContent).to.equal('AI');

    const empty = document.createElement('div');
    await init(empty);
    expect(empty.children.length).to.equal(0);
    expect(fetchStub.called).to.be.false;
  });

  it('fetches no tag mapping when the page has no tags', async () => {
    setMetadata(' , ');
    const block = document.querySelector('.include-caas');
    await init(block);

    expect(fetchStub.called).to.be.false;
    expect([...block.querySelectorAll('li')].map((item) => item.textContent)).to.deep.equal(['Marketing']);
  });

  it('decodes every &amp; in a tag label', async () => {
    setMetadata('caas:products/genstudio');
    getConfig().placeholders.genstudio = 'Ads &amp; content &amp; data';
    const block = document.querySelector('.heading-only');
    await init(block);

    expect(block.querySelector('.tag-cta-tag').textContent).to.equal('Ads & content & data');
  });

  it('does not move heading links into the tag list', async () => {
    const block = document.querySelector('.blog-tag-cta');
    const heading = block.querySelector('h2');
    heading.innerHTML = '<a href="/resources">Explore related resources</a>';
    const headingLink = heading.firstElementChild;
    await init(block);

    expect(heading.firstElementChild === headingLink).to.be.true;
    expect(block.querySelectorAll('li').length).to.equal(5);
  });

  it('renders mapped links in metadata order and omits unmapped taxonomy tags', async () => {
    setMetadata('caas:content-type/blog, caas:products/genstudio, caas:events/business-type/b2b, caas:topic/personalization');
    const metadata = document.querySelector('.card-metadata').innerHTML;
    const block = document.querySelector('.heading-only');
    await init(block);

    const pills = [...block.querySelectorAll('.tag-cta-tag')];
    expect(pills.map((pill) => pill.textContent)).to.deep.equal([
      'GenStudio', 'Business-to-Business', 'Personalization',
    ]);
    expect(pills.map((pill) => pill.dataset.caasTag)).to.deep.equal([
      'caas:products/genstudio', 'caas:events/business-type/b2b', 'caas:topic/personalization',
    ]);
    expect(pills.map((pill) => pill.getAttribute('href'))).to.deep.equal([
      '/products/genstudio', '/resources/b2b', 'https://business.adobe.com/blog/personalization',
    ]);
    expect(document.querySelector('.card-metadata').innerHTML).to.equal(metadata);
    expect(fetchStub.calledOnce).to.be.true;
  });

  it('omits blank-link and unmapped tags and preserves linked tag order', async () => {
    setMetadata('caas:products/genstudio, caas:topic/3d-ar, caas:content-type/blog, caas:topic/personalization');
    const block = document.querySelector('.heading-only');
    await init(block);

    const pills = [...block.querySelectorAll('.tag-cta-tag')];
    expect(pills.map((pill) => pill.textContent)).to.deep.equal([
      'GenStudio', 'Personalization',
    ]);
    expect(pills.map((pill) => pill.tagName)).to.deep.equal(['A', 'A']);
    expect(pills.map((pill) => pill.getAttribute('href'))).to.deep.equal([
      '/products/genstudio', 'https://business.adobe.com/blog/personalization',
    ]);
    expect(pills[1].hasAttribute('tabindex')).to.be.false;
  });

  it('uses placeholder labels independently of authored mapping titles', async () => {
    setMetadata('caas:products/genstudio, caas:topic/personalization');
    fetchStub.callsFake(async () => new Response(JSON.stringify({
      data: mapping.data.map((tag) => (
        tag.Tag === 'caas:topic/personalization' ? { ...tag, Title: '' } : tag
      )),
    })));
    const block = document.querySelector('.heading-only');
    await init(block);

    expect([...block.querySelectorAll('.tag-cta-tag')].map((pill) => pill.textContent))
      .to.deep.equal(['GenStudio', 'Personalization']);
  });

  it('appends automatic tags after authored links with include-caas on repeated decoration', async () => {
    setMetadata('caas:products/genstudio, caas:topic/personalization');
    const block = document.querySelector('.include-caas');
    const link = block.querySelector('a');
    await init(block);
    await init(block);

    expect(block.querySelector('li > a') === link).to.be.true;
    expect([...block.querySelectorAll('li')].map((item) => item.textContent))
      .to.deep.equal(['Marketing', 'GenStudio', 'Personalization']);
    expect(block.querySelectorAll('ul').length).to.equal(1);
  });

  it('decorates each authored viewport and swaps them on resize', async () => {
    const { innerWidth: width, innerHeight: height } = window;
    const block = document.querySelector('.blog-tag-cta');
    block.innerHTML = `
      <div><div>mobile-viewport</div></div>
      <div><div><h2>Mobile topics</h2><p><a href="/m">Mobile</a></p></div></div>
      <div><div>desktop-viewport</div></div>
      <div><div><h2>Desktop topics</h2><p><a href="/d1">One</a> <a href="/d2">Two</a></p></div></div>`;
    await setViewport({ width: 600, height });
    try {
      await init(block);
      expect(block.querySelector('.tag-cta-heading').textContent).to.equal('Mobile topics');
      expect([...block.querySelectorAll('.tag-cta-list a')].map((a) => a.textContent)).to.deep.equal(['Mobile']);
      expect(block.textContent).to.not.include('viewport');
      await setViewport({ width: 1300, height });
      await new Promise((resolve) => { requestAnimationFrame(resolve); });
      expect(block.querySelector('.tag-cta-heading').textContent).to.equal('Desktop topics');
      expect([...block.querySelectorAll('.tag-cta-list a')].map((a) => a.textContent)).to.deep.equal(['One', 'Two']);
    } finally {
      await setViewport({ width, height });
    }
  });

  it('loads from the C2 directory on a foundation=c2 page', async () => {
    setConfig({
      ...getConfig(),
      codeRoot: '/libs',
      miloLibs: '/libs',
      locales: { '': { ietf: 'en-US', tk: 'hah7vzn.css' } },
    });
    const foundation = document.createElement('meta');
    foundation.name = 'foundation';
    foundation.content = 'c2';
    document.head.append(foundation);
    const block = document.querySelector('.blog-tag-cta');
    // Drop the suite's preloaded stylesheet so the assertion proves loadBlock fetched it.
    document.head.querySelector('link[href$="/forge/blocks/blog-tag-cta/blog-tag-cta.css"]')?.remove();
    try {
      await loadBlock(block);

      expect(block.dataset.reason).to.be.undefined;
      expect(block.dataset.blockStatus).to.equal('loaded');
      expect(document.head.querySelector('link[href$="/forge/blocks/blog-tag-cta/blog-tag-cta.css"]')).to.exist;
    } finally {
      foundation.remove();
    }
  });
});
