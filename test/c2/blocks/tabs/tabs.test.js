import { expect } from 'chai';
import { readFile, setViewport } from '@web/test-runner-commands';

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

  describe('c2 tabs fit variant', () => {
    let stylesheet;
    let block;
    let viewport;

    before(async () => {
      viewport = { width: window.innerWidth, height: window.innerHeight };
      stylesheet = document.createElement('style');
      stylesheet.textContent = await readFile({ path: '../../../../libs/c2/blocks/tabs/tabs.css' });
      document.head.append(stylesheet);
    });

    after(async () => {
      stylesheet.remove();
      await setViewport(viewport);
    });

    beforeEach(() => {
      block = document.createElement('div');
      block.className = 'tabs fit';
      block.style.width = '280px';
      block.innerHTML = `
        <div class="tabs-wrapper">
          <div role="tablist">
            <div class="tab-list-container">
              <div class="btn-wrapper"><button class="tab-button">Design and creative workflows</button></div>
              <div class="btn-wrapper"><button class="tab-button">Labs</button></div>
              <div class="btn-wrapper"><button class="tab-button">News</button></div>
            </div>
          </div>
        </div>`;
      document.body.append(block);
    });

    afterEach(() => {
      block.remove();
    });

    it('fits evenly spaced tabs with wrapping labels inside their container on mobile only when opted in', async () => {
      await setViewport({ width: 767, height: 768 });
      const wrapper = block.querySelector('.tabs-wrapper');
      const tabList = block.querySelector('[role="tablist"]');
      const buttons = [...block.querySelectorAll('button')];
      const width = (element) => element.getBoundingClientRect().width;

      expect(width(wrapper)).to.equal(width(block));
      expect(tabList.scrollWidth).to.equal(tabList.clientWidth);
      buttons.forEach((button) => expect(width(button)).to.be.closeTo(width(block) / 3, 1));
      expect(getComputedStyle(buttons[0]).whiteSpace).to.equal('normal');
      expect(buttons[0].getBoundingClientRect().height).to.be.at.least(40);

      block.classList.remove('fit');
      expect(width(wrapper)).to.equal(window.innerWidth);
      expect(getComputedStyle(buttons[0]).whiteSpace).to.equal('nowrap');
    });

    it('uses the default tab sizing at the desktop breakpoint even with fit', async () => {
      await setViewport({ width: 768, height: 768 });
      const [longLabel, shortLabel] = block.querySelectorAll('button');
      expect(longLabel.offsetWidth).to.be.greaterThan(shortLabel.offsetWidth);
      expect(getComputedStyle(longLabel).whiteSpace).to.equal('nowrap');
    });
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
