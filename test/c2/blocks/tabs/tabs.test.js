import { expect } from 'chai';

const {
  default: init,
  triggerTabEnterAnimation,
  getTabRumAudience,
} = await import('../../../../libs/c2/blocks/tabs/tabs.js');

const buildPanel = (html) => {
  const panel = document.createElement('div');
  panel.className = 'tabpanel';
  panel.innerHTML = `<div class="section">${html}</div>`;
  document.body.append(panel);
  return panel;
};

describe('c2 tabs triggerTabEnterAnimation', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('removes tab-entering once rendered cards fire animationend, ignoring hidden cards', () => {
    const panel = buildPanel(`
      <merch-card style="display:block">Visible</merch-card>
      <div style="display:none"><merch-card style="display:block">Hidden</merch-card></div>`);
    triggerTabEnterAnimation(panel);
    expect(panel.classList.contains('tab-entering')).to.be.true;
    panel.querySelector('merch-card').dispatchEvent(new Event('animationend', { bubbles: true }));
    expect(panel.classList.contains('tab-entering')).to.be.false;
  });

  it('does not add tab-entering when no cards are rendered', () => {
    const panel = buildPanel('<div style="display:none"><merch-card style="display:block">Hidden</merch-card></div>');
    triggerTabEnterAnimation(panel);
    expect(panel.classList.contains('tab-entering')).to.be.false;
  });
});

describe('c2 tabs OpTel deep-link and audience tracking', () => {
  const originalUrl = window.location.href;

  afterEach(() => {
    document.body.innerHTML = '';
    delete window.hlx;
    window.history.replaceState({}, '', originalUrl);
  });

  it('activates ?tab= deep link without synthetic click and emits initial tab audience once', async () => {
    window.history.replaceState({}, '', `${window.location.pathname}?tab=compare-plans-2`);
    const rumCalls = [];
    window.hlx = { rum: { isSelected: true, sampleRUM: (...args) => rumCalls.push(args) } };
    let docClicks = 0;
    const onClick = () => { docClicks += 1; };
    document.addEventListener('click', onClick);

    const frag = document.createElement('div');
    frag.className = 'fragment';
    frag.innerHTML = `
      <div class="section">
        <div class="tabs">
          <div><div><ol><li>Individuals</li><li>Business</li><li>Students</li></ol></div></div>
          <div><div>id</div><div>compare-plans</div></div>
        </div>
      </div>
      <div class="section"><p>Ind</p><div class="section-metadata"><div><div>tab</div><div>compare-plans, 1</div></div></div></div>
      <div class="section"><p>Biz</p><div class="section-metadata"><div><div>tab</div><div>compare-plans, 2</div></div></div></div>
      <div class="section"><p>Stu</p><div class="section-metadata"><div><div>tab</div><div>compare-plans, 3</div></div></div></div>
    `;
    document.body.append(frag);

    try {
      const tabsEl = frag.querySelector('.tabs');
      await init(tabsEl);
      expect(frag.querySelector('#tab-compare-plans-2').getAttribute('aria-selected')).to.equal('true');
      expect(frag.querySelector('#tab-panel-compare-plans-2').hasAttribute('hidden')).to.be.false;
      expect(docClicks).to.equal(0);
      expect(rumCalls).to.deep.equal([[
        'audience',
        {
          source: 'tab-compare-plans-2',
          target: 'tab-compare-plans:tab-compare-plans-1:tab-compare-plans-2:tab-compare-plans-3',
        },
      ]]);
      frag.setAttribute('hidden', '');
      expect(getTabRumAudience(tabsEl, { 'tab-id': 'compare-plans' })).to.be.null;
    } finally {
      document.removeEventListener('click', onClick);
    }
  });

  it('falls back to 1-based tab position for non-Latin labels without authored id', async () => {
    const rumCalls = [];
    window.hlx = { rum: { isSelected: true, sampleRUM: (...args) => rumCalls.push(args) } };
    const frag = document.createElement('div');
    frag.className = 'fragment';
    frag.innerHTML = `
      <div class="section">
        <div class="tabs">
          <div><div><ol><li>個人向け</li><li>法人向け</li></ol></div></div>
        </div>
      </div>
      <div class="section"><p>Ind</p><div class="section-metadata"><div><div>tab</div><div>1, 1</div></div></div></div>
      <div class="section"><p>Biz</p><div class="section-metadata"><div><div>tab</div><div>1, 2</div></div></div></div>
    `;
    document.body.append(frag);
    await init(frag.querySelector('.tabs'));
    expect(rumCalls).to.have.lengthOf(1);
    const { source, target } = rumCalls[0][1];
    const parts = target.split(':');
    expect(parts).to.have.lengthOf(3);
    expect(parts[1]).to.not.equal(parts[2]);
    expect(parts.slice(1)).to.include(source);
  });
});
