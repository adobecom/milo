import { readFile } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';

describe('C2 base text styles', () => {
  let style;
  before(async () => {
    style = document.createElement('style');
    style.textContent = await readFile({ path: '../../../libs/c2/styles/styles.css' });
    document.head.append(style);
  });
  after(() => style.remove());
  afterEach(() => document.body.replaceChildren());

  const render = (className) => {
    document.body.innerHTML = `<div class="${className}" style="color: rgb(1, 2, 3)"><a href="#">Link</a></div>`;
    return document.body.firstElementChild;
  };

  it('applies heading styles to heading sizes but not to length variants', () => {
    const plain = getComputedStyle(render('plain')).fontFamily;
    const heading = getComputedStyle(render('heading-2')).fontFamily;
    const variant = getComputedStyle(render('heading-length-md')).fontFamily;

    expect(heading).to.not.equal(plain);
    expect(variant).to.equal(plain);
  });

  it('makes links inherit color in body sizes but not in length variants', () => {
    ['body-xs', 'body-sm', 'body-md', 'body-lg', 'body-xl', 'body-color-solid'].forEach((size) => {
      expect(getComputedStyle(render(size).querySelector('a')).color, size).to.equal('rgb(1, 2, 3)');
    });
    expect(getComputedStyle(render('body-length-xl').querySelector('a')).color).to.not.equal('rgb(1, 2, 3)');
  });
});
