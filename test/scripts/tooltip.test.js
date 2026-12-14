import { expect } from '@esm-bundle/chai';
import { setViewport } from '@web/test-runner-commands';

describe('Tooltip position', () => {
  let trigger;

  before(async () => {
    await setViewport({ width: 402, height: 800 });
    const style = document.createElement('style');
    style.textContent = `
      .milo-tooltip { position: relative; display: inline-block; }
      .milo-tooltip::before { content: attr(data-tooltip); position: absolute; width: 180px; padding: 10px; }`;
    document.head.append(style);
    const { default: addTooltipListeners } = await import('../../libs/scripts/tooltip.js');
    addTooltipListeners();
  });

  beforeEach(() => {
    document.body.innerHTML = `
      <p style="margin-top: 300px; text-align: center;">
        <a href="#" class="milo-tooltip right" data-tooltip="Tooltip text">Centered trigger</a>
      </p>`;
    trigger = document.querySelector('.milo-tooltip');
  });

  it('stacks below the trigger when neither side fits', () => {
    trigger.dispatchEvent(new Event('mouseenter'));
    expect(trigger.classList.contains('bottom')).to.be.true;
    expect(trigger.classList.contains('right')).to.be.false;
  });

  it('stacks above the trigger when it would also be cut off at the bottom', () => {
    trigger.parentElement.style.marginTop = '790px';
    trigger.dispatchEvent(new Event('mouseenter'));
    expect(trigger.classList.contains('top')).to.be.true;
  });
});
