import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import init from '../../../../libs/forge/blocks/blog-ai-summary/blog-ai-summary.js';
import { loadBlock, setConfig } from '../../../../libs/utils/utils.js';

describe('AI Summary', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('preserves the optional image and authored heading, paragraphs, and bullets', () => {
    document.body.innerHTML = `
      <div class="blog-ai-summary">
        <div><div><picture><img src="data:," alt="Article overview"></picture></div></div>
        <div><div>
          <h2>Key takeaways</h2>
          <p>An introduction to the summary.</p>
          <ul><li>First takeaway</li><li><a href="/blog/example">Second takeaway</a></li></ul>
        </div></div>
      </div>`;
    const block = document.querySelector('.blog-ai-summary');
    const picture = block.querySelector('picture');
    const heading = block.querySelector('h2');
    init(block);

    expect(block.querySelector('.ai-summary-image picture')).to.equal(picture);
    expect(picture.querySelector('img').alt).to.equal('Article overview');
    expect(block.querySelector('.ai-summary-content h2')).to.equal(heading);
    expect(heading.classList.contains('heading-5')).to.equal(true);
    expect(block.querySelector('.ai-summary-image .body-lg')).to.not.exist;
    expect(block.querySelector('.ai-summary-content p').classList.contains('body-lg')).to.equal(true);
    expect(block.querySelector('.ai-summary-content p').textContent).to.equal('An introduction to the summary.');
    expect(block.querySelectorAll('.ai-summary-content li').length).to.equal(2);
    expect(block.querySelector('a').getAttribute('href')).to.equal('/blog/example');
  });

  it('decorates each authored viewport and swaps them on resize', async () => {
    const { innerWidth: width, innerHeight: height } = window;
    document.body.innerHTML = `
      <div class="blog-ai-summary">
        <div><div>mobile-viewport</div></div>
        <div><div><h2>Mobile takeaways</h2><p>Short.</p></div></div>
        <div><div>desktop-viewport</div></div>
        <div><div><picture><img src="data:," alt=""></picture></div></div>
        <div><div><h2>Desktop takeaways</h2><p>Long.</p></div></div>
      </div>`;
    const block = document.querySelector('.blog-ai-summary');
    await setViewport({ width: 600, height });
    try {
      init(block);
      expect(block.querySelector('.ai-summary-content h2').textContent).to.equal('Mobile takeaways');
      expect(block.querySelector('.ai-summary-image')).to.not.exist;
      await setViewport({ width: 1300, height });
      await new Promise((resolve) => { requestAnimationFrame(resolve); });
      expect(block.querySelector('.ai-summary-image picture')).to.exist;
      expect(block.querySelector('.ai-summary-content h2').classList.contains('heading-5')).to.be.true;
      expect(block.querySelector('.ai-summary-content p').classList.contains('body-lg')).to.be.true;
    } finally {
      await setViewport({ width, height });
    }
  });

  [
    [1023, ['0px', 'none', 'rgb(0, 0, 0)', '0px', 'rgba(0, 0, 0, 0)'], null],
    [1024, ['1px', 'solid', 'rgb(218, 218, 218)', '16px', 'rgb(248, 248, 248)'],
      ['1px', 'solid', 'rgb(218, 218, 218)', '16px', 'rgb(80, 80, 80)']],
  ].forEach(([width, light, dark]) => {
    it(`${dark ? 'draws the subtle fill inside a 1px subtle border with 16px corners, light and dark' : 'sits on the page with no card'} at ${width}px`, async () => {
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      const style = document.createElement('style');
      style.textContent = (await Promise.all([
        '../../../../libs/c2/styles/styles.css',
        '../../../../libs/forge/blocks/blog-ai-summary/blog-ai-summary.css',
      ].map((path) => readFile({ path })))).join('\n');
      document.head.append(style);
      try {
        await setViewport({ width, height: 900 });
        document.body.innerHTML = `
          <main><div class="blog-ai-summary"><div><div><h2>Key takeaways</h2></div></div></div></main>`;
        const block = document.querySelector('.blog-ai-summary');
        init(block);
        const look = () => {
          const box = getComputedStyle(block);
          return [box.borderTopWidth, box.borderTopStyle, box.borderTopColor,
            box.borderTopLeftRadius, box.backgroundColor];
        };
        expect(look()).to.deep.equal(light);
        if (dark) {
          document.querySelector('main').classList.add('dark');
          expect(look()).to.deep.equal(dark);
        }
      } finally {
        style.remove();
        await setViewport(viewport);
      }
    });
  });

  describe('authoring shapes', () => {
    const picture = '<picture><img src="data:," alt="Article overview"></picture>';
    const text = '<h2>Key takeaways</h2><p>An introduction.</p><ul><li>First takeaway</li></ul>';
    const decorated = (rows) => {
      document.body.innerHTML = `<div class="blog-ai-summary">${rows}</div>`;
      const block = document.querySelector('.blog-ai-summary');
      init(block);
      return block.innerHTML;
    };
    const oneColumn = () => decorated(`<div><div>${picture}</div></div><div><div>${text}</div></div>`);
    const oneColumnText = () => decorated(`<div><div>${text}</div></div>`);

    it('decorates the one-column shape as before', () => {
      expect(oneColumn()).to.equal('<div class="ai-summary-image"><div><picture><img src="data:," alt="Article overview"></picture></div></div>'
        + '<div class="ai-summary-content"><div class="body-lg"><h2 class="heading-5">Key takeaways</h2>'
        + '<p class="body-lg">An introduction.</p><ul class="body-lg"><li>First takeaway</li></ul></div></div>');
    });

    it('renders the C2 shape, text then picture in one row, as the one-column shape', () => {
      expect(decorated(`<div><div>${text}</div><div>${picture}</div></div>`)).to.equal(oneColumn());
    });

    it('renders a C2 row with an empty or no media cell as text only', () => {
      expect(decorated(`<div><div>${text}</div><div></div></div>`)).to.equal(oneColumnText());
      expect(decorated(`<div><div>${text}</div></div>`)).to.equal(oneColumnText());
    });

    it('ignores a media cell without a picture, such as a colour', () => {
      expect(decorated(`<div><div>${text}</div><div>#1a1a1a</div></div>`)).to.equal(oneColumnText());
    });

    it('decorates C2 viewport rows and swaps them on resize', async () => {
      const { innerWidth: width, innerHeight: height } = window;
      document.body.innerHTML = `
        <div class="blog-ai-summary">
          <div><div>mobile-viewport</div></div>
          <div><div><h2>Mobile takeaways</h2><p>Short.</p></div><div></div></div>
          <div><div>desktop-viewport</div></div>
          <div><div><h2>Desktop takeaways</h2><p>Long.</p></div><div>${picture}</div></div>
        </div>`;
      const block = document.querySelector('.blog-ai-summary');
      await setViewport({ width: 600, height });
      try {
        init(block);
        expect(block.querySelector('.ai-summary-content h2').textContent).to.equal('Mobile takeaways');
        expect(block.querySelector('.ai-summary-image')).to.not.exist;
        await setViewport({ width: 1300, height });
        await new Promise((resolve) => { requestAnimationFrame(resolve); });
        expect([...block.children].map((row) => row.className))
          .to.deep.equal(['ai-summary-image', 'ai-summary-content']);
        expect(block.querySelector('.ai-summary-image picture')).to.exist;
        expect(block.querySelector('.ai-summary-content h2').textContent).to.equal('Desktop takeaways');
        expect(block.querySelector('.ai-summary-content h2').classList.contains('heading-5')).to.be.true;
        expect(block.querySelector('.ai-summary-content p').classList.contains('body-lg')).to.be.true;
      } finally {
        await setViewport({ width, height });
      }
    });
  });

  it('supports authored content without an image', () => {
    document.body.innerHTML = `
      <div class="blog-ai-summary">
        <div><div><h2>Key takeaways</h2><p>A paragraph-only summary.</p></div></div>
      </div>`;
    const block = document.querySelector('.blog-ai-summary');
    init(block);

    expect(block.querySelector('.ai-summary-image')).to.not.exist;
    expect(block.querySelector('.ai-summary-content h2').textContent).to.equal('Key takeaways');
    expect(block.querySelector('.ai-summary-content p').textContent).to.equal('A paragraph-only summary.');
  });

  it('loads the shared block from the Milo C2 directory on a foundation=c2 page', async () => {
    setConfig({
      codeRoot: '/consumer-site',
      miloLibs: '/libs',
      locales: { '': { ietf: 'en-US', tk: 'hah7vzn.css' } },
    });
    const foundation = document.createElement('meta');
    foundation.name = 'foundation';
    foundation.content = 'c2';
    document.head.append(foundation);
    document.body.innerHTML = `
      <div class="blog-ai-summary"><div><div><h2>Key takeaways</h2><p>Summary content.</p></div></div></div>`;
    const block = document.querySelector('.blog-ai-summary');
    try {
      await loadBlock(block);

      expect(block.dataset.reason).to.be.undefined;
      expect(block.dataset.blockStatus).to.equal('loaded');
      expect(block.querySelector('.ai-summary-content h2')).to.exist;
      expect(document.querySelector('link[href="/libs/forge/blocks/blog-ai-summary/blog-ai-summary.css"]')).to.exist;
    } finally {
      foundation.remove();
    }
  });
});
