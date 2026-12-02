import { expect } from '@esm-bundle/chai';
import { createTag } from '../../libs/utils/utils.js';

const foundation = createTag('meta', { name: 'foundation', content: 'c2' });
document.head.append(foundation);
const { decorateTextOverrides } = await import('../../libs/utils/decorate.js');

describe('decorateTextOverrides (C2)', () => {
  after(() => foundation.remove());

  it('ignores block classes that only start with a text prefix', () => {
    const el = document.createElement('div');
    el.className = 'block heading-length-md body-color-solid';
    el.innerHTML = '<h2 class="heading-2">Title</h2><p class="body-md">Copy</p>';

    decorateTextOverrides(el);

    expect(el.className).to.equal('block heading-length-md body-color-solid');
    expect(el.querySelector('h2').className).to.equal('heading-2');
    expect(el.querySelector('p').className).to.equal('body-md');
  });

  it('replaces only typography classes when applying an override', () => {
    const el = document.createElement('div');
    el.className = 'block heading-3 body-lg';
    el.innerHTML = `
      <h2 class="heading-2">Title</h2>
      <span class="heading-length-md char-heading-16">Meta</span>
      <p class="body-md">Copy</p>
      <div class="body-color-solid">Wrapper</div>`;

    decorateTextOverrides(el);

    expect(el.className).to.equal('block');
    expect(el.querySelector('h2').className).to.equal('heading-3');
    expect(el.querySelector('span').className).to.equal('heading-length-md char-heading-16');
    expect(el.querySelector('p').className).to.equal('body-lg');
    expect(el.querySelector('div').className).to.equal('body-color-solid');
  });
});
