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
    const unset = await at([375, 1023], () => [read('--forge-blog-column-pad'), read('--forge-blog-text-slack')]);
    expect(unset).to.deep.equal([['', ''], ['', '']]);
    expect(await at([1024, 1440, 1441, 1920], () => size('--forge-blog-column-pad'))).to.deep.equal([48, 48, 80, 80]);
  });

  it('caps the text at 708px and gives the rest of a wider article column to the slack', async () => {
    const slack = await at([1024, 1440, 1441, 1600, 1920, 2560], () => Math.round(size('--forge-blog-text-slack')));
    expect(slack).to.deep.equal([0, 0, 0, 25, 204, 418]);
  });
});
