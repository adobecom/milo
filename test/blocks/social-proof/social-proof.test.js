import { readFile } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';

import init from '../../../libs/c2/blocks/social-proof/social-proof.js';

describe('Social Proof', () => {
  it('decorates the standard variant: foreground, heading level 3 and content wrapper', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.social-proof');
    init(block);

    const foreground = block.querySelector('.foreground');
    expect(foreground).to.exist;

    const heading = foreground.querySelector('h3');
    expect(heading.classList.contains('heading-3')).to.be.true;

    // non-heading children are wrapped in a .content div; the heading stays outside it
    const content = foreground.querySelector(':scope > .content');
    expect(content).to.exist;
    expect(content.querySelectorAll('p').length).to.equal(2);
    expect(content.querySelector('h3')).to.be.null;
  });

  it('hangs the opening quote of the heading into its own span', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.social-proof');
    init(block);

    const quote = block.querySelector('.foreground h3 .hang-opening-quote');
    expect(quote).to.exist;
    expect(quote.textContent).to.equal('“');
  });

  it('applies the background color from the second cell and removes that cell', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.social-proof');
    init(block);

    const firstRow = block.children[0];
    expect(firstRow.style.backgroundColor).to.equal('rgb(245, 245, 245)');
    // the color cell is consumed, not left in the DOM
    expect([...firstRow.children].some((c) => c.textContent.trim() === '#f5f5f5')).to.be.false;
  });

  it('moves the media cell into the first row and removes the media row', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.social-proof');
    init(block);

    const media = block.querySelector('.media');
    expect(media).to.exist;
    expect(media.querySelector('picture')).to.exist;
    expect(media.parentElement).to.equal(block.children[0]);
    // media row consumed → only the first row remains
    expect(block.children.length).to.equal(1);
  });

  it('decorates a blockquote into a figure with heading and figcaption', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/quote.html' });
    const block = document.querySelector('.social-proof');
    init(block);

    const figure = block.querySelector('.foreground figure');
    expect(figure).to.exist;

    const blockquote = figure.querySelector('blockquote');
    expect(blockquote).to.exist;
    const quote = blockquote.querySelector('p');
    expect(quote.classList.contains('heading-3')).to.be.true;
    expect(quote.querySelector('.hang-opening-quote')).to.exist;

    const caption = figure.querySelector('figcaption.body-lg');
    expect(caption).to.exist;
    const spans = caption.querySelectorAll('span');
    expect(spans.length).to.equal(2);
    expect(spans[0].textContent).to.equal('Jane Doe');
    expect(spans[1].textContent).to.equal('CEO, Acme');

    // caption paragraphs are moved out of the blockquote
    expect(blockquote.querySelectorAll('p').length).to.equal(1);
  });

  it('does nothing when the block has no rows', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/empty.html' });
    const block = document.querySelector('.social-proof');
    init(block);

    expect(block.querySelector('.foreground')).to.be.null;
    expect(block.querySelector('.media')).to.be.null;
  });

  it('groups the CTA with the quote and keeps the attribution unstyled', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/cta-logo.html' });
    const block = document.querySelector('.social-proof');
    init(block);

    const group = block.querySelector('.foreground > .quote-action');
    expect(group).to.exist;
    expect(group.children[0].tagName).to.equal('H3');
    const cta = group.querySelector('.action-area .con-button.outline.button-md');
    expect(cta).to.exist;

    const content = block.querySelector('.foreground > .content');
    expect(content.querySelector('.con-button')).to.be.null;
    expect(content.querySelectorAll('p').length).to.equal(2);
    expect(block.querySelector('.supplemental-text')).to.be.null;
  });

  it('moves the logo row picture into an overlay on the media', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/cta-logo.html' });
    const block = document.querySelector('.social-proof');
    init(block);

    const media = block.querySelector('.media');
    const logo = media.querySelector(':scope > .logo');
    expect(logo.querySelector('img').alt).to.equal('Acme');
    expect(media.querySelector(':scope > picture img').alt).to.equal('customer story');
    expect(block.children.length).to.equal(1);
  });

  it('resolves a federal SVG logo against the federated content root', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/federal-logo.html' });
    const block = document.querySelector('.social-proof');
    init(block);

    expect(block.querySelector('.logo img').getAttribute('src'))
      .to.equal('https://main--federal--adobecom.aem.page/federal/assets/svgs/illustrator.svg');
  });

  it('does not create a logo without a logo row', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.social-proof');
    init(block);

    expect(block.querySelector('.logo')).to.be.null;
  });

  it('places a CTA authored after a blockquote between the quote and the caption', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/quote-cta.html' });
    const block = document.querySelector('.social-proof');
    init(block);

    const foreground = block.querySelector('.foreground');
    expect(foreground.children.length).to.equal(1);
    const figure = foreground.querySelector(':scope > figure');
    const [group, caption] = figure.children;
    expect(group.classList.contains('quote-action')).to.be.true;
    expect(group.querySelector(':scope > blockquote')).to.exist;
    expect(group.querySelector(':scope > .action-area .con-button.outline')).to.exist;
    expect(caption.tagName).to.equal('FIGCAPTION');
    expect(caption.querySelectorAll('span').length).to.equal(2);
  });

  it('does not turn emphasized links inside the blockquote into CTAs', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/quote-cta.html' });
    const block = document.querySelector('.social-proof');
    const name = block.querySelector('blockquote p:nth-child(2)');
    name.innerHTML = '<strong><a href="https://www.adobe.com/">Jane Doe</a></strong>';
    init(block);

    expect(block.querySelectorAll('.con-button').length).to.equal(1);
    const spans = block.querySelectorAll('figcaption span');
    expect([...spans].map((s) => s.textContent)).to.deep.equal(['Jane Doe', 'CEO, Acme']);
  });

  it('keeps the CTA when the content has no heading', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/cta-logo.html' });
    const block = document.querySelector('.social-proof');
    const heading = block.querySelector('h3');
    heading.replaceWith(Object.assign(document.createElement('p'), { textContent: heading.textContent }));
    init(block);

    expect(block.querySelector('.foreground .action-area .con-button')).to.exist;
  });

  it('keeps the link around a linked logo', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/cta-logo.html' });
    const block = document.querySelector('.social-proof');
    const logoPic = block.children[2].querySelector('picture');
    const link = Object.assign(document.createElement('a'), { href: 'https://www.adobe.com/acme' });
    logoPic.replaceWith(link);
    link.append(logoPic);
    init(block);

    expect(block.querySelector('.media > .logo > a > picture img').alt).to.equal('Acme');
  });
});
