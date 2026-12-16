import { expect } from '@esm-bundle/chai';
import { uniqueIds } from '../../../libs/blocks/fragment/fragment.js';

describe('Inline fragment ids', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('suffixes ids already on the page and keeps the others', () => {
    document.body.innerHTML = '<h3 id="jane-doe">Jane Doe</h3><h3 id="jane-doe-2">Jane Doe (2)</h3>';
    const frag = document.createElement('div');
    frag.innerHTML = '<div class="base-card"><h3 id="jane-doe">Jane Doe</h3></div><div><h3 id="john-roe">John Roe</h3></div>';
    const nodes = [...frag.children];
    uniqueIds(nodes);
    document.body.append(...nodes);
    expect(document.querySelectorAll('#jane-doe')).to.have.length(1);
    expect(document.getElementById('jane-doe-3').textContent).to.equal('Jane Doe');
    expect(document.getElementById('john-roe')).to.exist;
  });
});
