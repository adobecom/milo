import { readFile, sendKeys } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import { waitFor } from '../../helpers/waitfor.js';

import init from '../../../libs/c2/blocks/floating-cta/floating-cta.js';

// Observers are notified in creation order, so once a probe created now has fired,
// every observer the block created earlier has processed the same scroll position.
const observersSettled = () => new Promise((resolve) => {
  const probe = new IntersectionObserver(() => {
    probe.disconnect();
    resolve();
  });
  probe.observe(document.body);
});
const isActive = (el, active = true) => waitFor(() => el.classList.contains('active') === active, 1000, 20);

describe('Floating CTA', () => {
  afterEach(() => window.scrollTo(0, 0));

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

  it('reveals past the intro and hides again at the footer', async () => {
    document.body.innerHTML = `
      <main>
        <div class="section" style="height: 2000px"></div>
        <div class="section" style="height: 2000px"></div>
        <div class="section">
          <div class="floating-cta"><div><div>
            <p><img src="/federal/icons/cta.svg" alt="cta icon" /></p>
            <p><a href="https://www.adobe.com/buy">Buy now</a></p>
          </div></div></div>
        </div>
      </main>
      <footer style="height: 2000px"></footer>`;
    const block = document.querySelector('.floating-cta');
    await init(block);
    const cta = block.querySelector('a.promo-cta');

    await observersSettled();
    expect(cta.classList.contains('active')).to.be.false;

    window.scrollTo(0, 2000);
    await isActive(cta);

    window.scrollTo(0, document.querySelector('footer').offsetTop);
    await isActive(cta, false);
  });

  describe('floating-banner variant', () => {
    const setupBanner = async (cellHtml) => {
      document.body.innerHTML = await readFile({ path: './mocks/banner.html' });
      const block = document.querySelector('.floating-cta');
      if (cellHtml) block.querySelector(':scope > div > div').innerHTML = cellHtml;
      await init(block);
      return { block, banner: block.querySelector(':scope > .promo-cta') };
    };

    it('sorts icons, copy and CTAs into the banner structure', async () => {
      const { block, banner } = await setupBanner();

      expect(block.children.length).to.equal(1);
      expect(banner.tagName).to.equal('DIV');
      const lockup = banner.querySelector('.floating-cta-content > .floating-cta-lockup');
      const icon = lockup.querySelector('.floating-cta-icons img');
      expect(icon.getAttribute('src')).to.equal('https://main--federal--adobecom.aem.page/federal/icons/cta.svg');
      expect(icon.getAttribute('alt')).to.equal('');
      expect(lockup.querySelector('.floating-cta-copy h3.heading-6').textContent).to.equal('Explore Adobe Premiere plans.');
      expect(lockup.querySelector('.floating-cta-copy p.body-sm a').textContent).to.equal('students');

      const ctas = banner.querySelector('.floating-cta-actions > .floating-cta-ctas');
      const buttons = [...ctas.querySelectorAll('.con-button')];
      expect(buttons.map((b) => b.textContent)).to.deep.equal(['Free trial', 'See plans']);
      expect(buttons[0].classList.contains('blue')).to.be.true;
      expect(buttons[1].classList.contains('outline')).to.be.true;
      expect(ctas.nextElementSibling.matches('button.floating-cta-close')).to.be.true;
    });

    it('names the banner region after its heading and labels the close button', async () => {
      const { banner } = await setupBanner();

      expect(banner.getAttribute('role')).to.equal('region');
      const heading = document.getElementById(banner.getAttribute('aria-labelledby'));
      expect(heading.textContent).to.equal('Explore Adobe Premiere plans.');
      expect(banner.contains(heading)).to.be.true;
      expect(banner.querySelector('.floating-cta-close').getAttribute('aria-label')).to.equal('Close Promotional Banner');
    });

    it('falls back to a generic region name without a heading', async () => {
      const { banner } = await setupBanner(`
        <p>Browse plans for students.</p>
        <p><strong><a href="https://www.adobe.com/trial">Free trial</a></strong></p>`);

      expect(banner.getAttribute('aria-label')).to.equal('Promotional Banner');
      expect(banner.hasAttribute('aria-labelledby')).to.be.false;
    });

    it('dismisses the banner when the close button is clicked', async () => {
      const { banner } = await setupBanner();
      banner.classList.add('active');

      banner.querySelector('.floating-cta-close').click();

      expect(banner.classList.contains('dismissed')).to.be.true;
      expect(banner.classList.contains('active')).to.be.false;
      expect(banner.inert).to.be.true;
    });

    it('moves keyboard focus past the banner when it is dismissed with the keyboard', async () => {
      const { banner } = await setupBanner();
      document.body.insertAdjacentHTML('beforeend', '<footer><a href="https://www.adobe.com/footer">Footer link</a></footer>');
      const close = banner.querySelector('.floating-cta-close');
      close.focus();
      expect(close.matches(':focus-visible')).to.be.true;

      await sendKeys({ press: 'Enter' });

      expect(banner.classList.contains('dismissed')).to.be.true;
      expect(document.activeElement.matches('footer a')).to.be.true;
    });

    it('places a still-loading MAS CTA field in the CTA row, not the copy', async () => {
      const { banner } = await setupBanner(`
        <h3>Explore Adobe Premiere plans.</h3>
        <p><strong><a href="https://www.adobe.com/trial">Free trial</a></strong></p>
        <p><em><mas-field field="ctas[pending]"></mas-field></em></p>`);

      expect(banner.querySelector('.floating-cta-ctas mas-field[field="ctas[pending]"]')).to.exist;
      expect(banner.querySelector('.floating-cta-copy mas-field')).to.be.null;
    });

    it('reveals the banner once the second section passes the trigger line', async () => {
      const { banner } = await setupBanner();

      await isActive(banner);
    });

    it('reveals the banner via a later section when the second section is hidden', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/banner.html' });
      const [intro, second] = document.querySelectorAll('main > .section');
      intro.style.height = '2000px';
      second.style.display = 'none';
      second.insertAdjacentHTML('afterend', '<div class="section" style="height: 3000px"><p>Third</p></div>');
      const block = document.querySelector('.floating-cta');
      await init(block);
      const banner = block.querySelector(':scope > .promo-cta');

      await observersSettled();
      expect(banner.classList.contains('active')).to.be.false;

      window.scrollTo(0, 2000);
      await isActive(banner);
    });

    it('falls back to the first section when there is no second section', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/banner.html' });
      const [intro, second] = document.querySelectorAll('main > .section');
      second.remove();
      intro.style.height = '2000px';
      document.body.append(Object.assign(document.createElement('div'), { style: 'height: 3000px' }));
      const block = document.querySelector('.floating-cta');
      await init(block);
      const banner = block.querySelector(':scope > .promo-cta');

      await observersSettled();
      expect(banner.classList.contains('active')).to.be.false;

      window.scrollTo(0, 2000);
      await isActive(banner);
    });
  });
});
