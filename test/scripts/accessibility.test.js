import { expect } from '@esm-bundle/chai';
import { setViewport } from '@web/test-runner-commands';

describe('Focus after a Tab that left the page', () => {
  let main;
  let card;
  let below;
  let link;

  before(async () => {
    await setViewport({ width: 800, height: 600 });
    const { default: init } = await import('../../libs/scripts/accessibility.js');
    init();
  });

  beforeEach(async () => {
    main = document.createElement('main');
    main.innerHTML = `
      <div class="section parallax-move-up-fast" style="height: 1000px;">
        <div style="height: 300px;"></div><button>Card</button>
        <div style="height: 600px;"></div><button>Below</button>
      </div>
      <div class="section" style="height: 3000px;"><a href="#">Link</a></div>`;
    document.body.append(main);
    [card, below, link] = main.querySelectorAll('button, a');
    window.scrollTo({ top: 60, behavior: 'instant' });
    await new Promise((resolve) => { window.addEventListener('scroll', resolve, { once: true }); });
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    await new Promise((resolve) => { setTimeout(resolve); });
  });

  afterEach(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    main.remove();
  });

  it('undoes the padded focus scroll in a parallax section', () => {
    expect(document.documentElement.style.getPropertyValue('--scroll-padding-block')).to.equal('25vh');
    window.scrollTo({ top: 400, behavior: 'instant' });
    card.focus({ preventScroll: true });
    expect(document.documentElement.style.getPropertyValue('--scroll-padding-block')).to.equal('');
    expect(window.scrollY).to.equal(60);
  });

  it('keeps the focused element in view when undoing the scroll', () => {
    window.scrollTo({ top: 400, behavior: 'instant' });
    below.focus({ preventScroll: true });
    const { top, bottom } = below.getBoundingClientRect();
    expect(window.scrollY).to.be.below(400);
    expect(top).to.be.at.least(0);
    expect(bottom).to.be.at.most(window.innerHeight);
  });

  it('keeps the focus scroll outside parallax sections', () => {
    window.scrollTo({ top: 400, behavior: 'instant' });
    link.focus({ preventScroll: true });
    expect(window.scrollY).to.equal(400);
  });
});
