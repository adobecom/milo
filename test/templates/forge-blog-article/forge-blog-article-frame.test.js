import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import { setConfig, loadTemplate } from '../../../libs/utils/utils.js';

const NAME = 'forge-blog-article';

// Blocks in the article column read the frame's properties from inside an article section.
describe('forge-blog-article template frame', () => {
  let probe;

  before(async () => {
    setConfig({ miloLibs: '/libs', codeRoot: '/test/templates/forge-blog-article/mocks' });
    document.head.innerHTML = `<meta name="foundation" content="c2"><meta name="template" content="${NAME}">`;
    document.body.innerHTML = await readFile({ path: './mocks/body.html' });
    await loadTemplate();
    document.querySelector('main').style.setProperty('--s2a-spacing-3xl', '48px');
    probe = document.createElement('div');
    probe.style.position = 'absolute';
    document.querySelector('main > .blog-article-section').append(probe);
  });

  after(async () => {
    probe.remove();
    document.querySelector('main').style.removeProperty('--s2a-spacing-3xl');
    await setViewport({ width: 800, height: 600 });
  });

  const read = (name) => getComputedStyle(probe).getPropertyValue(name).trim();
  const size = (name) => {
    probe.style.inlineSize = `var(${name})`;
    return parseFloat(getComputedStyle(probe).inlineSize);
  };
  const at = async (widths, measure) => {
    const values = [];
    for (const width of widths) {
      await setViewport({ width, height: 600 });
      values.push(measure());
    }
    return values;
  };

  it('reaches the article with the dots and the dotted rule, the subtle border colour below 1024px and the disabled one from 1024px', async () => {
    const rule = (color) => `repeating-linear-gradient(to right, ${color} 0 2px, transparent 2px 5px)`;
    const values = await at([375, 1023, 1024], () => [
      read('--forge-blog-header-divider-dots'),
      read('--forge-blog-header-divider-rule-image'),
    ]);
    expect(values).to.deep.equal([
      ['#dadada 0 2px, transparent 2px 5px', rule('#dadada')],
      ['#dadada 0 2px, transparent 2px 5px', rule('#dadada')],
      ['#c6c6c6 0 2px, transparent 2px 5px', rule('#c6c6c6')],
    ]);
  });

  it('pads the columns 48px from 1024px and 80px from 1441px, and leaves them unset below 1024px', async () => {
    expect(await at([375, 1023], () => read('--forge-blog-column-pad'))).to.deep.equal(['', '']);
    expect(await at([1024, 1440, 1441, 1920], () => size('--forge-blog-column-pad'))).to.deep.equal([48, 48, 80, 80]);
  });

  it('spans the article column, and from 1441px stops only the body copy and the takeaways text at 708px, not a paragraph that holds an image', async () => {
    const main = document.querySelector('main');
    const section = main.querySelector('main > .blog-article-start');
    const [paragraph] = section.querySelectorAll('.content > p');
    const heading = section.querySelector('.content > h2');
    const summary = section.querySelector('.forge-ai-summary');
    summary.insertAdjacentHTML('beforeend', '<div class="ai-summary-content"><p>A takeaway.</p></div>');
    const takeaway = summary.querySelector('.ai-summary-content > p');
    heading.insertAdjacentHTML('beforebegin', '<ul><li>A list item.</li></ul><p class="media"><picture><img alt=""></picture></p>');
    const list = section.querySelector('.content > ul');
    const media = section.querySelector('.content > p.media');
    section.insertAdjacentHTML('beforeend', '<div class="comparison-table-c2"></div>');
    const table = section.querySelector('.comparison-table-c2');
    // C2's grid, and the navigation's start for the article: after the rail and its gap.
    main.style.setProperty('--grid-gutter', '8px');
    main.style.setProperty('--grid-columns', '12');
    section.style.marginInlineStart = 'calc(var(--grid-margin-width) + var(--forge-blog-side-navigation-column) + var(--forge-blog-side-navigation-column-gap))';
    // The end guide's margin and the column pad, resolved against main as the section's are.
    const end = document.createElement('div');
    end.style.inlineSize = 'calc(var(--grid-margin-width) + var(--forge-blog-column-pad))';
    main.append(end);
    const width = (el) => el.getBoundingClientRect().width;
    const measure = () => ({
      column: width(section),
      end: main.getBoundingClientRect().right - section.getBoundingClientRect().right - width(end),
      spans: [heading, summary, table, media].map(width),
      text: [paragraph, list, takeaway].map(width),
    });
    try {
      // 912px at 1920px and 1126.4px at 2560px, less any scrollbar's share.
      for (const [viewport, column] of [[1920, 912], [2560, 1126.4]]) {
        await setViewport({ width: viewport, height: 600 });
        const box = measure();
        expect(box.column, `at ${viewport}px`).to.be.closeTo(column, 12);
        expect(box.end, `at ${viewport}px`).to.be.closeTo(0, 0.05);
        expect(box.spans, `at ${viewport}px`).to.deep.equal(Array(4).fill(box.column));
        expect(box.text, `at ${viewport}px`).to.deep.equal([708, 708, 708]);
      }
      // Up to 1441px the column is never wider than the text, so everything runs it.
      for (const viewport of [1024, 1279, 1280, 1440, 1441]) {
        await setViewport({ width: viewport, height: 600 });
        const box = measure();
        expect(box.column, `at ${viewport}px`).to.be.at.most(708.1);
        expect(box.end, `at ${viewport}px`).to.be.closeTo(0, 0.05);
        expect([...box.spans, ...box.text], `at ${viewport}px`).to.deep.equal(Array(7).fill(box.column));
      }
      // Below 1024px the column runs the page's width and every paragraph stops at 708px, as now.
      await setViewport({ width: 1023, height: 600 });
      expect([paragraph, media, list].map(width)).to.deep.equal([708, 708, 708]);
    } finally {
      [end, list, media, table, summary.querySelector('.ai-summary-content')].forEach((el) => el.remove());
      section.style.removeProperty('margin-inline-start');
      main.style.removeProperty('--grid-gutter');
      main.style.removeProperty('--grid-columns');
      await setViewport({ width: 800, height: 600 });
    }
  });
});
