import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';

import init from '../../../libs/c2/blocks/base-card/base-card.js';

describe('Base Card', () => {
  it('adds base-card-section class to the closest section', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.base-card');
    await init(block);

    expect(block.closest('.section').classList.contains('base-card-section')).to.be.true;
  });

  it('decorates foreground and media, and marks only standalone links', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.base-card');
    await init(block);

    const foreground = block.querySelector('.foreground');
    expect(foreground).to.exist;

    const media = block.querySelector('.media');
    expect(media).to.exist;
    expect(media.classList.contains('parallax-featured-card-media')).to.be.false;
    expect(media.querySelector('picture').classList.contains('parallax-scale-down')).to.be.true;

    const links = foreground.querySelectorAll('a');
    const standalone = [...links].find((a) => a.textContent.trim() === 'Learn more');
    const inline = [...links].find((a) => a.textContent.trim() === 'terms');

    expect(standalone.classList.contains('standalone-link')).to.be.true;
    expect(standalone.classList.contains('label')).to.be.true;
    expect(inline.classList.contains('standalone-link')).to.be.false;
    expect(inline.classList.contains('label')).to.be.false;
  });

  it('adds parallax-featured-card-media class when the block is featured', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/featured.html' });
    const block = document.querySelector('.base-card');
    await init(block);

    const media = block.querySelector('.media');
    expect(media.classList.contains('parallax-featured-card-media')).to.be.true;
  });

  it('moves a single-picture first cell into media as the icon and rewrites its federated svg src', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/icon.html' });
    const block = document.querySelector('.base-card');
    await init(block);

    const foreground = block.querySelector('.foreground');
    const media = block.querySelector('.media');

    const icon = media.querySelector('picture.icon');
    expect(icon).to.exist;
    expect(icon.querySelector('img').getAttribute('src')).to.equal('https://main--federal--adobecom.aem.page/federal/icons/icon.svg');

    // original icon cell removed, heading is now the first child of foreground
    expect(foreground.children[0].tagName).to.equal('H3');
  });

  it('leaves a non-icon first cell in place', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/non-icon-first-cell.html' });
    const block = document.querySelector('.base-card');
    await init(block);

    const foreground = block.querySelector('.foreground');
    const media = block.querySelector('.media');

    expect(foreground.children[0].textContent.trim()).to.equal('Plain text first cell, not an icon.');
    expect(media.querySelector('picture.icon')).to.be.null;
  });

  it('decorates foreground without throwing when there is no media cell', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/no-media.html' });
    const block = document.querySelector('.base-card');
    await init(block);

    expect(block.querySelector('.foreground')).to.exist;
    expect(block.querySelector('.media')).to.be.null;
  });

  it('does not throw when the block has no foreground cell', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/empty.html' });
    const block = document.querySelector('.base-card');
    await init(block);

    expect(block.closest('.section').classList.contains('base-card-section')).to.be.true;
  });
});

describe('Base Card (featured, list-aside) layout', () => {
  let stylesheet;

  before(async () => {
    stylesheet = document.createElement('style');
    // browser default heading/paragraph margins stand in for Milo's global type styles here
    stylesheet.textContent = `.foreground h3, .foreground p { margin: 0; }
      ${await readFile({ path: '../../../libs/c2/blocks/base-card/base-card.css' })}`;
    document.head.append(stylesheet);
  });

  after(async () => {
    stylesheet.remove();
    await setViewport({ width: 800, height: 600 });
  });

  it('puts a topics list (no link) in the right half, in two columns, from 1024px', async () => {
    await setViewport({ width: 1440, height: 900 });
    document.body.innerHTML = await readFile({ path: './mocks/featured-list.html' });
    const block = document.querySelector('.base-card');
    await init(block);

    const heading = block.querySelector('.foreground h3');
    const list = block.querySelector('.foreground ul');
    const foreground = block.querySelector('.foreground');
    const style = getComputedStyle(list);
    const listBox = list.getBoundingClientRect();
    const headingBox = heading.getBoundingClientRect();
    expect(style.columnCount).to.equal('2');
    expect(listBox.left).to.be.above(headingBox.right);
    expect(listBox.width).to.be.above(foreground.getBoundingClientRect().width / 3);
    expect(Math.abs(listBox.top - headingBox.top)).to.be.below(2);
    // the text keeps its normal place under the heading (the list's height doesn't push it down)
    const text = block.querySelector('.foreground p').getBoundingClientRect();
    expect(text.top - headingBox.bottom).to.be.below(12);
  });

  it('without list-aside, a featured card keeps the list in the normal flow', async () => {
    await setViewport({ width: 1440, height: 900 });
    document.body.innerHTML = await readFile({ path: './mocks/featured-list.html' });
    const block = document.querySelector('.base-card');
    block.classList.remove('list-aside');
    await init(block);

    expect(getComputedStyle(block.querySelector('.foreground ul')).columnCount).to.equal('auto');
  });

  it('keeps the list in the normal flow below 1024px', async () => {
    await setViewport({ width: 800, height: 900 });
    document.body.innerHTML = await readFile({ path: './mocks/featured-list.html' });
    const block = document.querySelector('.base-card');
    await init(block);

    expect(getComputedStyle(block.querySelector('.foreground ul')).columnCount).to.equal('auto');
  });
});
