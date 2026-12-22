import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import { waitFor } from '../../helpers/waitfor.js';

import init from '../../../libs/c2/blocks/explore-card/explore-card.js';
import initSectionMetadata from '../../../libs/c2/blocks/section-metadata/section-metadata.js';

describe('Explore Card', () => {
  it('adds container, content and background classes to the first row', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.explore-card');
    init(block);

    const container = block.querySelector('.explore-card-container');
    expect(container).to.exist;
    expect(container.querySelector('.explore-card-content')).to.exist;
    expect(container.querySelector('.explore-card-background')).to.exist;
  });

  it('rewrites a federated svg product icon source', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.explore-card');
    init(block);

    const icon = block.querySelector('.explore-card-content img');
    expect(icon.getAttribute('src')).to.equal('https://main--federal--adobecom.aem.page/federal/icons/prod.svg');
  });

  it('decorates the heading at level 5', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.explore-card');
    init(block);

    const heading = block.querySelector('.explore-card-content h3');
    expect(heading.classList.contains('heading-5')).to.be.true;
  });

  it('moves foreground-row content into the content div with a foreground class', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.explore-card');
    init(block);

    const content = block.querySelector('.explore-card-content');
    const foreground = content.querySelector('.explore-card-foreground');
    expect(foreground).to.exist;
    expect(foreground.textContent.trim()).to.equal('New');
    // the original foreground row is removed
    expect(block.querySelectorAll(':scope > div').length).to.equal(1);
  });

  it('wraps the content in a tracking link when a link is present', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.explore-card');
    init(block);

    const container = block.querySelector('.explore-card-container');
    const linkContainer = container.querySelector(':scope > a.explore-card-link-container');
    expect(linkContainer).to.exist;
    expect(linkContainer.getAttribute('href')).to.equal('https://www.adobe.com/explore');
    expect(linkContainer.getAttribute('data-tracking-label')).to.equal('Card heading');
    // the content div now lives inside the link container
    expect(linkContainer.querySelector(':scope > .explore-card-content')).to.exist;
    // the original inline link is removed
    expect(block.querySelector('.explore-card-content p a')).to.be.null;
  });

  it('does not create a link container when there is no link, and removes an empty foreground row', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/no-link.html' });
    const block = document.querySelector('.explore-card');
    init(block);

    expect(block.querySelector('.explore-card-link-container')).to.be.null;
    // content stays a direct child of the container
    const container = block.querySelector('.explore-card-container');
    expect(container.querySelector(':scope > .explore-card-content')).to.exist;
    // empty foreground row removed, no foreground content added
    expect(block.querySelectorAll(':scope > div').length).to.equal(1);
    expect(block.querySelector('.explore-card-foreground')).to.be.null;
  });

  it('does nothing when the block has no rows', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/empty.html' });
    const block = document.querySelector('.explore-card');
    init(block);

    expect(block.querySelector('.explore-card-container')).to.be.null;
  });

  describe('Bento variants', () => {
    const styles = [];
    const loadStyle = (path) => new Promise((resolve) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = new URL(path, import.meta.url).href;
      link.onload = resolve;
      styles.push(link);
      document.head.append(link);
    });

    const loadCard = async () => {
      document.body.innerHTML = await readFile({ path: './mocks/default.html' });
      const block = document.querySelector('.explore-card');
      block.classList.add('simple-click');
      block.closest('.section').classList.add('bento');
      return block;
    };

    before(async () => {
      await Promise.all([
        loadStyle('../../../libs/c2/styles/styles.css'),
        loadStyle('../../../libs/c2/blocks/explore-card/explore-card.css'),
        loadStyle('../../../libs/c2/blocks/section-metadata/section-metadata.css'),
      ]);
    });

    after(async () => {
      styles.forEach((link) => link.remove());
      document.body.innerHTML = '';
      await setViewport({ width: 800, height: 600 });
    });

    it('preserves ordinary foreground sizing while hero media fills its slot', async () => {
      for (const width of [375, 768, 1440]) {
        await setViewport({ width, height: 800 });
        const block = await loadCard();
        block.style.width = '240px';
        init(block);
        const foreground = block.querySelector('.explore-card-foreground');
        const background = block.querySelector('.explore-card-background');
        foreground.style.height = '240px';
        background.style.height = '240px';
        const image = new Image();
        image.src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"/>';
        foreground.replaceChildren(image);
        const backgroundImage = image.cloneNode();
        background.replaceChildren(backgroundImage);
        await Promise.all([image.decode(), backgroundImage.decode()]);

        for (const hero of [false, true]) {
          block.closest('.section').classList.toggle('bento-hero', hero);
          expect(image.getBoundingClientRect().height)
            .to.equal(foreground.getBoundingClientRect().height);
          const expectedBackgroundHeight = hero
            ? background.getBoundingClientRect().height
            : backgroundImage.getBoundingClientRect().width
              * (backgroundImage.naturalHeight / backgroundImage.naturalWidth);
          expect(backgroundImage.getBoundingClientRect().height)
            .to.equal(expectedBackgroundHeight);
        }
      }
    });

    it('extends reversed light and dark scrims only for top-aligned Bento cards', async () => {
      for (const width of [375, 768, 1440]) {
        await setViewport({ width, height: 800 });
        for (const dark of [false, true]) {
          for (const simpleClick of [false, true]) {
            const block = await loadCard();
            block.classList.add('scrim');
            block.classList.toggle('dark', dark);
            block.classList.toggle('simple-click', simpleClick);
            init(block);
            const container = block.querySelector('.explore-card-container');
            const gradient = () => getComputedStyle(container, '::after').backgroundImage;
            const bottomGradient = gradient();
            expect(bottomGradient).to.match(/^linear-gradient\((?:180deg, )?rgba\(/);
            expect(bottomGradient).to.include(dark ? 'rgba(0, 0, 0, 0.59)' : 'rgba(255, 255, 255, 0.59)');

            block.classList.add('body-align-top');
            const topGradient = bottomGradient
              .replace(/^linear-gradient\((?:180deg, )?/, 'linear-gradient(0deg, ')
              .replace('60.93%', '40%');
            expect(gradient()).to.equal(topGradient);
            block.classList.remove('body-align-top');
            expect(gradient()).to.equal(bottomGradient);

            block.classList.add('body-align-top');
            block.classList.remove('scrim');
            expect(gradient()).to.equal('none');
            block.classList.add('scrim');
            block.closest('.section').classList.remove('bento');
            expect(gradient()).to.equal('none');
          }
        }
      }
    });

    it('keeps links and decorated buttons focusable without a card link, even with show-link', async () => {
      for (const showLink of [false, true]) {
        const block = await loadCard();
        block.classList.toggle('show-link', showLink);
        const link = block.querySelector('a');
        link.target = '_blank';
        link.rel = 'noopener';
        link.parentElement.insertAdjacentHTML('afterend', '<p><strong><a href="/primary">Primary CTA</a></strong> <em><a href="/secondary">Secondary CTA</a></em></p>');
        init(block);

        expect(block.querySelector('.explore-card-link-container') === null).to.be.true;
        expect(block.querySelector('.explore-card-container > .explore-card-content')).to.exist;
        expect(link.isConnected).to.be.true;
        expect(link.classList.contains('standalone-link')).to.be.false;
        expect(link.tabIndex).to.equal(0);
        expect(link.target).to.equal('_blank');
        expect(link.rel).to.equal('noopener');
        const buttons = block.querySelectorAll('.action-area .con-button');
        expect(buttons.length).to.equal(2);
        expect(buttons[0].classList.contains('blue')).to.be.true;
        expect(buttons[1].classList.contains('outline')).to.be.true;
        const buttonSpacing = getComputedStyle(block).getPropertyValue('--s2a-spacing-xs').trim();
        buttons.forEach((button) => {
          expect(button.tabIndex).to.equal(0);
          expect(getComputedStyle(button).marginTop).to.equal(buttonSpacing);
        });
      }
    });

    it('preserves shared filled-button colors with show-link in light and dark Bento cards', async () => {
      for (const dark of [false, true]) {
        const block = await loadCard();
        block.classList.remove('simple-click');
        block.classList.add('show-link');
        block.classList.toggle('dark', dark);
        block.style.setProperty('--s2a-color-content-label', 'rgb(12, 34, 56)');
        const link = block.querySelector('a');
        link.href += '#_button-fill';
        const strong = document.createElement('strong');
        link.replaceWith(strong);
        strong.append(link);
        init(block);

        expect(link.classList.contains('fill')).to.be.true;
        expect(link.classList.contains('standalone-link')).to.be.true;
        const reference = link.cloneNode(true);
        reference.classList.remove('standalone-link', 'label');
        link.parentElement.append(reference);
        const buttonStyle = getComputedStyle(link);
        const referenceStyle = getComputedStyle(reference);
        expect(buttonStyle.color).to.equal(referenceStyle.color);
        expect(buttonStyle.backgroundColor).to.equal(referenceStyle.backgroundColor);
        expect(buttonStyle.color).not.to.equal(buttonStyle.backgroundColor);

        const plainLink = document.createElement('a');
        plainLink.href = '/plain-cta';
        plainLink.className = 'standalone-link label';
        plainLink.textContent = 'Plain CTA';
        link.parentElement.append(plainLink);
        expect(getComputedStyle(plainLink).color).to.equal('rgb(12, 34, 56)');
      }
    });

    it('preserves whole-card links without the opt-in or outside Bento', async () => {
      for (const bento of [false, true]) {
        const block = await loadCard();
        block.closest('.section').classList.toggle('bento', bento);
        block.classList.toggle('simple-click', !bento);
        block.classList.add('show-link');
        init(block);
        expect(block.querySelector('.explore-card-link-container')).to.exist;
        expect(block.querySelector('.standalone-link').tabIndex).to.equal(-1);
      }
    });

    it('keeps predecorated links from stretching over the card', async () => {
      await setViewport({ width: 1024, height: 800 });
      const block = await loadCard();
      const link = block.querySelector('a');
      link.classList.add('standalone-link', 'label');
      init(block);
      expect(getComputedStyle(link, '::before').content).to.equal('none');
      const heading = block.querySelector('h3');
      heading.scrollIntoView({ block: 'center' });
      await waitFor(() => {
        const bounds = heading.getBoundingClientRect();
        return bounds.top >= 0 && bounds.bottom <= window.innerHeight;
      });
      const rect = heading.getBoundingClientRect();
      expect(document.elementFromPoint(rect.left + 5, rect.top + 5)?.closest('a') === null)
        .to.be.true;
      link.focus();
      expect(document.activeElement === link).to.be.true;
    });

    it('preserves CTAs when Bento metadata initializes after the card', async () => {
      const block = await loadCard();
      const section = block.closest('.section');
      section.classList.remove('bento');
      section.insertAdjacentHTML('beforeend', '<div class="section-metadata"><div><div>Style</div><div>container, fixed</div></div><div><div>Layout</div><div>bento, bento-hero</div></div></div>');
      const link = block.querySelector('a');
      const metadataReady = initSectionMetadata(section.querySelector('.section-metadata'));
      expect(section.classList.contains('bento')).to.be.false;
      init(block);
      await metadataReady;
      expect(section.classList.contains('bento')).to.be.true;
      expect(block.querySelector('.explore-card-link-container') === null).to.be.true;
      expect(link.isConnected).to.be.true;
      expect(link.tabIndex).to.equal(0);
    });

    it('applies the block-heading opt-in to every viewport group', async () => {
      const block = await loadCard();
      const rows = block.innerHTML;
      block.innerHTML = ['Mobile', 'Tablet', 'Desktop'].map((viewport) => (
        `<div><div>${viewport}-viewport</div></div>${rows.replace('Card heading', `${viewport} heading`)}`
      )).join('');
      await setViewport({ width: 375, height: 800 });
      init(block);
      for (const [width, heading] of [[375, 'Mobile'], [1024, 'Tablet'], [1440, 'Desktop'], [375, 'Mobile']]) {
        await setViewport({ width, height: 800 });
        await waitFor(() => block.querySelector('h3')?.textContent === `${heading} heading`);
        expect(block.querySelector('.explore-card-link-container') === null).to.be.true;
        expect(block.querySelector('.explore-card-content a').tabIndex).to.equal(0);
      }
    });

    it('does not opt into a Bento layout authored only for another viewport', async () => {
      for (const [width, layouts] of [
        [375, ['full-width', 'bento']],
        [1440, ['bento', 'full-width']],
        [1024, ['full-width', 'full-width', 'bento']],
      ]) {
        await setViewport({ width, height: 800 });
        const block = await loadCard();
        const section = block.closest('.section');
        section.classList.remove('bento');
        section.insertAdjacentHTML('beforeend', `<div class="section-metadata"><div><div>Layout</div>${layouts.map((layout) => `<div>${layout}</div>`).join('')}</div></div>`);
        init(block);
        expect(block.querySelector('.explore-card-link-container') !== null).to.be.true;
      }
    });
  });
});
