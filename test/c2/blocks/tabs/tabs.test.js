import { expect } from 'chai';

const { triggerTabEnterAnimation } = await import('../../../../libs/c2/blocks/tabs/tabs.js');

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
