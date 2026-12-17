import { readFile } from '@web/test-runner-commands';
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

  it('keeps the second picture above the copy as a logo while moving the first picture to the media corner', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/foreground-logo.html' });
    const block = document.querySelector('.base-card');
    const [authoredIcon, authoredLogo] = block.querySelectorAll('picture');
    await init(block);

    const foreground = block.querySelector('.foreground');
    const media = block.querySelector('.media');

    const logo = foreground.querySelector('picture.logo');
    expect(logo).to.equal(authoredLogo);
    expect(logo.querySelector('img').getAttribute('src')).to.equal('https://main--federal--adobecom.aem.page/federal/icons/logo.svg');
    expect(foreground.firstElementChild.firstElementChild).to.equal(logo);
    expect(foreground.children[1].textContent.trim()).to.equal('Eyebrow text');

    const icon = media.querySelector('picture.icon');
    expect(icon).to.equal(authoredIcon);
    expect(icon.querySelector('img').getAttribute('src')).to.equal('https://main--federal--adobecom.aem.page/federal/icons/icon.svg');
    expect(icon.classList.contains('logo')).to.be.false;
  });

  it('does not decorate a logo when only a corner icon is authored', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/icon.html' });
    const block = document.querySelector('.base-card');
    const authoredIcon = block.querySelector('picture');
    await init(block);

    expect(block.querySelector('.media picture.icon')).to.equal(authoredIcon);
    expect(block.querySelector('picture.logo')).to.be.null;
    expect(block.querySelector('.foreground').firstElementChild.tagName).to.equal('H3');
  });

  it('decorates the separately authored logo when there is no media cell', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/foreground-logo.html' });
    const block = document.querySelector('.base-card');
    block.firstElementChild.children[1].remove();
    const [authoredIcon, authoredLogo] = block.querySelectorAll('picture');
    await init(block);

    expect(block.querySelector('.foreground picture.logo')).to.equal(authoredLogo);
    expect(authoredIcon.classList.contains('logo')).to.be.false;
    expect(block.querySelector('.media')).to.be.null;
  });

  it('excludes con-button CTAs from standalone-link classes and preserves body-color-solid', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/buttons.html' });
    const block = document.querySelector('.base-card');
    await init(block);

    const foreground = block.querySelector('.foreground');
    const buttons = foreground.querySelectorAll('a.con-button');
    const standalone = [...foreground.querySelectorAll('a')].find((a) => a.textContent.trim() === 'Learn more');

    expect(buttons.length).to.equal(2);
    expect(buttons[0].classList.contains('fill')).to.be.true;
    expect(buttons[0].classList.contains('blue')).to.be.false;
    expect(buttons[1].classList.contains('outline')).to.be.true;
    buttons.forEach((btn) => {
      expect(btn.classList.contains('standalone-link')).to.be.false;
      expect(btn.classList.contains('label')).to.be.false;
    });

    expect(standalone.classList.contains('standalone-link')).to.be.true;
    expect(standalone.classList.contains('label')).to.be.true;
    expect(block.classList.contains('body-color-solid')).to.be.true;
  });

  it('decorates a hex color background row as a .background child', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/background.html' });
    const block = document.querySelector('.base-card');
    await init(block);

    const bg = block.querySelector(':scope > .background');
    expect(bg).to.exist;
    expect(block.firstElementChild).to.equal(bg);
    expect(bg.style.background).to.include('rgb(248, 248, 248)');
    expect(block.style.background).to.equal('');
    expect(block.querySelector('.foreground')).to.exist;
    expect(block.querySelector('.media')).to.exist;
  });

  it('decorates a multi-viewport background row via decorateBlockBg', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/background.html' });
    const block = document.querySelector('.base-card');
    block.children[1].innerHTML = '<div>#F8F8F8</div><div><picture><img src="" alt="bg" /></picture></div>';
    await init(block);

    const bg = block.querySelector(':scope > .background');
    expect(bg).to.exist;
    expect(block.firstElementChild).to.equal(bg);
    expect(bg.children[0].classList.contains('mobile-only')).to.be.true;
    expect(bg.children[0].classList.contains('expand-background')).to.be.true;
    expect(bg.children[0].style.background).to.include('rgb(248, 248, 248)');
    expect(bg.children[1].classList.contains('tablet-only')).to.be.true;
    expect(bg.children[1].classList.contains('desktop-only')).to.be.true;
    expect(bg.children[1].querySelector('picture')).to.exist;
  });

  it('removes an empty background row without adding .background', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/background.html' });
    const block = document.querySelector('.base-card');
    block.children[1].innerHTML = '<div>   </div>';
    await init(block);

    expect(block.querySelector(':scope > .background')).to.be.null;
    expect(block.children.length).to.equal(1);
  });

  it('does not throw when the block has no foreground cell', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/empty.html' });
    const block = document.querySelector('.base-card');
    await init(block);

    expect(block.closest('.section').classList.contains('base-card-section')).to.be.true;
  });
});
