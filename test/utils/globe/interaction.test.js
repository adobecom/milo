import { expect } from '@esm-bundle/chai';
import { createDisposer } from '../../../libs/utils/globe/core.js';
import { createGlobeControls } from '../../../libs/utils/globe/interaction.js';

const nextFrame = () => new Promise((resolve) => { requestAnimationFrame(resolve); });

describe('createGlobeControls spin toggle', () => {
  let root;
  let disposer;
  let controls;
  let visible;

  beforeEach(() => {
    root = document.createElement('div');
    root.innerHTML = `<div class="globe-controls">
      <button class="globe-spin-toggle" aria-label="Pause"></button>
      <div class="globe-hint"></div>
    </div>`;
    document.body.append(root);
    visible = false;
    disposer = createDisposer();
    controls = createGlobeControls({ q: (selector) => root.querySelector(selector), disposer }, {
      name: 'globe-test',
      labels: { pauseSpin: 'Pause', resumeSpin: 'Resume' },
      getVisible: () => visible,
      getHintDismissed: () => false,
      rotate: () => {},
    });
    controls.setup();
  });

  afterEach(() => {
    disposer.dispose();
    root.remove();
    document.querySelectorAll('[role="status"]').forEach((region) => region.remove());
  });

  it('announces the new label after a click, but not on other state updates', async () => {
    const button = root.querySelector('.globe-spin-toggle');
    const region = document.querySelector('[role="status"]');
    expect(region, 'status region exists before the first click').to.exist;
    visible = true;
    controls.update();
    await nextFrame();
    expect(region.textContent).to.equal('');

    button.click();
    await nextFrame();
    expect(region.textContent.trim()).to.equal('Resume');
    button.click();
    await nextFrame();
    expect(region.textContent.trim()).to.equal('Pause');
  });
});
