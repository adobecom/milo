import { readFile } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';

import init from '../../../libs/c2/blocks/explore-card/explore-card.js';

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

  [
    ['75%, 25%'],
    ['0%, 0%', '100%, 100%'],
  ].forEach((positions) => {
    it(`consumes background focal points before counting ${positions.length} viewport assets`, () => {
      document.body.innerHTML = `<div class="explore-card"><div>
        <div><h3>Heading</h3></div><div>${positions.map((position) => `
          <p><picture><img alt="" data-title="data-focal:10,90"></picture></p><p>${position}</p>`).join('')}
        </div></div></div>`;
      const block = document.querySelector('.explore-card');
      init(block);
      const background = block.querySelector('.explore-card-background');
      expect(background.children).to.have.lengthOf(positions.length);
      expect(background.querySelector('.expand-background')).to.be.null;
      [...background.querySelectorAll('img')].forEach((image, index) => {
        expect(image.style.objectPosition).to.equal(positions[index].replace(', ', ' '));
        expect(image.dataset.title).to.be.undefined;
      });
      if (positions.length === 1) {
        expect(background.querySelector('.mobile-only, .desktop-only')).to.be.null;
      } else {
        expect(background.firstElementChild.classList.contains('mobile-only')).to.be.true;
        expect(background.lastElementChild.classList.contains('desktop-only')).to.be.true;
      }
    });
  });

  [
    '<p><picture><img alt=""></picture></p>',
    '<video muted playsinline></video>',
  ].forEach((media) => {
    it(`consumes a foreground focal point beneath ${media.startsWith('<p>') ? 'an image' : 'a video'}`, () => {
      document.body.innerHTML = `<div class="explore-card"><div>
        <div><h3>Heading</h3></div><div>#131313</div></div>
        <div><div>${media}<p>75%, 25%</p></div></div></div>`;
      const block = document.querySelector('.explore-card');
      init(block);
      const foreground = block.querySelector('.explore-card-foreground');
      expect(foreground.querySelector('img, video').style.objectPosition).to.equal('75% 25%');
      expect(foreground.textContent.trim()).to.equal('');
    });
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

  it('keeps show-link behavior unchanged', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.explore-card');
    block.classList.add('show-link');
    const link = block.querySelector('a');
    init(block);

    expect(block.querySelector('.explore-card-link-container a')).to.equal(link);
    expect(link.classList.contains('standalone-link')).to.be.true;
    expect(link.getAttribute('tabindex')).to.equal('-1');
    expect(link.textContent).to.equal('Explore');
  });

  ['plain', 'emphasized'].forEach((style) => {
    it(`shows a noninteractive ${style} CTA pill inside a single whole-card link`, async () => {
      document.body.innerHTML = await readFile({ path: './mocks/default.html' });
      const block = document.querySelector('.explore-card');
      block.classList.add('show-button');
      const link = block.querySelector('a');
      const copy = document.createElement('span');
      copy.textContent = 'Explore our products';
      link.replaceChildren(copy, document.createTextNode(' today'));
      if (style === 'emphasized') {
        const emphasis = document.createElement('strong');
        link.replaceWith(emphasis);
        emphasis.append(link);
      }
      const text = block.textContent.replace(/\s+/g, ' ').trim();
      init(block);

      const outerLink = block.querySelector('.explore-card-link-container');
      expect(block.querySelectorAll('a')).to.have.lengthOf(1);
      expect(outerLink.getAttribute('href')).to.equal('https://www.adobe.com/explore');
      expect(outerLink.getAttribute('data-tracking-label')).to.equal('Card heading');
      outerLink.focus();
      expect(document.activeElement).to.equal(outerLink);
      const pill = outerLink.querySelector('span.con-button');
      expect(pill).to.exist;
      expect(pill.classList.contains(style === 'emphasized' ? 'blue' : 'outline')).to.be.true;
      expect(pill.querySelector('span')).to.equal(copy);
      expect(pill.textContent).to.equal('Explore our products today');
      expect(pill.matches('[tabindex], [role], [href]')).to.be.false;
      expect(outerLink.querySelector('a, button')).to.be.null;
      expect(block.textContent.replace(/\s+/g, ' ').trim()).to.equal(text);
    });
  });

  it('preserves native fill styling and consumes its marker before setting the card destination', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.explore-card');
    block.classList.add('show-button', 'dark');
    const link = block.querySelector('a');
    link.setAttribute('href', '/creativecloud.html#_button-fill');
    const emphasis = document.createElement('strong');
    link.replaceWith(emphasis);
    emphasis.append(link);
    init(block);

    const outerLink = block.querySelector('.explore-card-link-container');
    expect(outerLink.querySelector('span.con-button.fill')).to.exist;
    expect(outerLink.href).to.equal(new URL('/creativecloud.html', window.location.href).href);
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
});
