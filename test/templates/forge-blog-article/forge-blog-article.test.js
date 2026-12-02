import { readFile } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { setConfig, loadTemplate } from '../../../libs/utils/utils.js';

const NAME = 'forge-blog-article';

describe('forge-blog-article template', () => {
  before(async () => {
    setConfig({ miloLibs: '/libs', codeRoot: '/test/templates/forge-blog-article/mocks' });
    document.head.innerHTML = `<meta name="foundation" content="c2"><meta name="template" content="${NAME}">`;
    document.body.innerHTML = await readFile({ path: './mocks/body.html' });
    sinon.spy(console, 'log');
    await loadTemplate();
  });

  after(() => {
    // eslint-disable-next-line no-console
    console.log.restore();
  });

  it('loads its stylesheet and module from milo, not from the site', () => {
    const link = document.head.querySelector(`link[href$="${NAME}.css"]`);
    expect(link.getAttribute('href')).to.equal(`/libs/templates/${NAME}/${NAME}.css`);
    expect(document.body.classList.contains(NAME)).to.be.true;
    // eslint-disable-next-line no-console
    expect(console.log.calledWithMatch(`failed to load module for ${NAME}`)).to.be.false;
  });

  it('spaces the article text after the header, and not the closing promo', () => {
    const [first, second] = document.querySelectorAll('main > .section:nth-child(2) .content > p');
    const promo = document.querySelector('main > [data-footer-promo] .content > p');
    expect(getComputedStyle(first).marginBlockEnd).to.equal('24px');
    expect(getComputedStyle(second).marginBlockEnd).to.equal('24px');
    expect(getComputedStyle(promo).marginBlockEnd).to.not.equal('24px');
  });

  it('styles the forge-* blog blocks', () => {
    const summary = document.querySelector('.forge-ai-summary');
    expect(getComputedStyle(summary).borderTopLeftRadius).to.equal('16px');
  });
});
