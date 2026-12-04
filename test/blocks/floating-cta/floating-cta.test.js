import { readFile } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';

import init from '../../../libs/c2/blocks/floating-cta/floating-cta.js';

describe('Floating CTA', () => {
  it('builds a promo-cta anchor from the image and link, replacing the block content', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.floating-cta');
    await init(block);

    expect(block.children.length).to.equal(1);
    const cta = block.querySelector(':scope > a.promo-cta');
    expect(cta).to.exist;
    expect(cta.getAttribute('href')).to.equal('https://www.adobe.com/buy');
    expect(cta.querySelector('img')).to.exist;
    expect(cta.querySelector('span.icon-button[aria-hidden="true"]')).to.exist;
    expect(cta.textContent).to.contain('Buy now');
  });

  it('splits the label on "|" into cta text and aria-label', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.floating-cta');
    await init(block);

    const cta = block.querySelector('a.promo-cta');
    expect(cta.getAttribute('aria-label')).to.equal('Purchase Photoshop');
    expect(cta.textContent).to.contain('Buy now');
    expect(cta.textContent).to.not.contain('Purchase Photoshop');
  });

  it('uses the cta text as the aria-label when there is no "|"', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/no-pipe.html' });
    const block = document.querySelector('.floating-cta');
    await init(block);

    const cta = block.querySelector('a.promo-cta');
    expect(cta.getAttribute('aria-label')).to.equal('Learn more');
    expect(cta.getAttribute('href')).to.equal('https://www.adobe.com/learn');
  });

  it('rewrites a federated svg image source', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.floating-cta');
    await init(block);

    const img = block.querySelector('a.promo-cta img');
    expect(img.getAttribute('src')).to.equal('https://main--federal--adobecom.aem.page/federal/icons/cta.svg');
  });

  it('falls back to text content and "#" href when there is no anchor', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/text-only.html' });
    const block = document.querySelector('.floating-cta');
    await init(block);

    const cta = block.querySelector('a.promo-cta');
    expect(cta).to.exist;
    expect(cta.getAttribute('href')).to.equal('#');
    expect(cta.getAttribute('aria-label')).to.equal('Text aria label');
    expect(cta.textContent).to.contain('Just text');
  });

  it('places the section before the top-level merch section when cards are nested in tabs', async () => {
    document.body.innerHTML = `
      <main>
        <div class="section"></div>
        <div class="section tabs-section">
          <div class="tabpanel"><div class="section"><merch-card></merch-card></div></div>
        </div>
        <div class="section">
          <div class="floating-cta"><div><div>
            <p><img src="/federal/icons/cta.svg" alt="cta icon" /></p>
            <p><a href="https://www.adobe.com/buy">Buy now</a></p>
          </div></div></div>
        </div>
      </main>`;
    const block = document.querySelector('.floating-cta');
    await init(block);

    const ctaSection = block.closest('.section');
    expect(ctaSection.parentElement.tagName).to.equal('MAIN');
    expect(ctaSection.nextElementSibling.classList.contains('tabs-section')).to.be.true;
  });

  it('does nothing when the link paragraph is missing', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/invalid.html' });
    const block = document.querySelector('.floating-cta');
    await init(block);

    expect(block.querySelector('a.promo-cta')).to.be.null;
    // original content is left untouched
    expect(block.querySelector('div > div > p img')).to.exist;
  });

  it('keeps the legacy single-link layout when there is no heading or second CTA', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.floating-cta');
    await init(block);

    expect(block.classList.contains('banner')).to.be.false;
    expect(block.querySelector(':scope > a.promo-cta')).to.exist;
  });

  it('reveals once the next section covers an overlay intro', async () => {
    const vh = window.innerHeight;
    document.body.innerHTML = `
      <main>
        <div class="section" style="height: ${vh * 4}px"></div>
        <div class="section" style="height: ${vh * 2}px; margin-top: -${vh * 3}px"></div>
        <div class="section">
          <div class="floating-cta"><div><div>
            <p><img src="/federal/icons/cta.svg" alt="cta icon" /></p>
            <p><a href="https://www.adobe.com/buy">Buy now</a></p>
          </div></div></div>
        </div>
      </main>`;
    const block = document.querySelector('.floating-cta');
    await init(block);
    const cta = block.querySelector('.promo-cta');
    const settle = () => new Promise((resolve) => { setTimeout(resolve, 100); });

    await settle();
    expect(cta.classList.contains('active')).to.be.false;

    // Next section's top is above the 25% line while the intro's layout box still fills the view.
    window.scrollTo(0, vh * 1.5);
    await settle();
    expect(cta.classList.contains('active')).to.be.true;

    window.scrollTo(0, 0);
    await settle();
    expect(cta.classList.contains('active')).to.be.false;
  });

  describe('banner layout', () => {
    it('builds icons, title, body and two CTAs', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/banner.html' });
      const block = document.querySelector('.floating-cta');
      await init(block);

      expect(block.classList.contains('banner')).to.be.true;
      const container = block.querySelector(':scope > div.promo-cta');
      expect(container).to.exist;

      const icons = container.querySelectorAll('.floating-cta-icons img');
      expect(icons.length).to.equal(2);
      expect(icons[0].getAttribute('src')).to.equal('https://main--federal--adobecom.aem.page/federal/assets/svgs/premiere.svg');
      expect(container.querySelector('.floating-cta-lockup.multi-icon')).to.exist;

      const title = container.querySelector('.floating-cta-copy .floating-cta-title');
      expect(title.tagName).to.equal('P');
      expect(title.textContent).to.equal('Explore Adobe Premiere plans.');
      expect(container.querySelectorAll('.floating-cta-body a').length).to.equal(2);

      const buttons = container.querySelectorAll('.floating-cta-actions .con-button');
      expect(buttons.length).to.equal(2);
      expect(buttons[0].classList.contains('blue')).to.be.true;
      expect(buttons[1].classList.contains('outline')).to.be.true;
    });

    it('leaves unresolved mas-field CTAs in place for merch to decorate', async () => {
      document.body.innerHTML = `
        <main><div class="section"><div class="floating-cta"><div><div>
          <h3>Title</h3>
          <p><strong><mas-field field="ctas[a]"></mas-field></strong></p>
          <p><em><mas-field field="ctas[b]"></mas-field></em></p>
        </div></div></div></div></main>`;
      const block = document.querySelector('.floating-cta');
      await init(block);

      const actions = block.querySelector('.floating-cta-actions');
      expect(actions.querySelectorAll('strong > mas-field, em > mas-field').length).to.equal(2);
      expect(actions.querySelector('.con-button')).to.be.null;
    });

    it('uses the banner layout for two CTAs without a heading', async () => {
      document.body.innerHTML = `
        <main><div class="section"><div class="floating-cta"><div><div>
          <p><strong><a href="https://www.adobe.com/trial">Free trial</a></strong></p>
          <p><em><a href="https://www.adobe.com/plans">See plans</a></em></p>
        </div></div></div></div></main>`;
      const block = document.querySelector('.floating-cta');
      await init(block);

      expect(block.classList.contains('banner')).to.be.true;
      expect(block.querySelectorAll('.floating-cta-actions .con-button').length).to.equal(2);
    });
  });
});
