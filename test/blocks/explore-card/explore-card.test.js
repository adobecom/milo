import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import { waitFor } from '../../helpers/waitfor.js';

import init from '../../../libs/c2/blocks/explore-card/explore-card.js';
import { applyAccessibilityEvents } from '../../../libs/utils/decorate.js';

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

  describe('foreground-right', () => {
    const styles = [];
    const loadStyle = (path) => new Promise((resolve) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = new URL(path, import.meta.url).href;
      link.onload = resolve;
      styles.push(link);
      document.head.append(link);
    });

    const loadCard = async (variant = true) => {
      document.body.innerHTML = await readFile({ path: './mocks/default.html' });
      const block = document.querySelector('.explore-card');
      if (variant) block.classList.add('foreground-right');
      block.querySelector(':scope > div:nth-child(2) > div').innerHTML = '<p><picture><img width="960" height="720" alt="Foreground artwork"></picture></p>';
      return block;
    };

    before(async () => {
      await Promise.all([
        loadStyle('../../../libs/c2/styles/styles.css'),
        loadStyle('../../../libs/c2/blocks/explore-card/explore-card.css'),
        loadStyle('../../../libs/c2/blocks/section-metadata/section-metadata.css'),
      ]);
    });

    beforeEach(async () => {
      await setViewport({ width: 1024, height: 800 });
    });

    after(async () => {
      styles.forEach((link) => link.remove());
      document.body.innerHTML = '';
      await setViewport({ width: 800, height: 600 });
    });

    it('separates copy and foreground while preserving the tracking link and show-link', async () => {
      const block = await loadCard();
      block.classList.add('show-link');
      init(block);
      const content = block.querySelector('.explore-card-content');
      expect(content.children[0].className).to.equal('explore-card-copy');
      expect(content.children[1].className).to.equal('content-aux');
      expect(content.querySelector('.explore-card-copy h3').textContent).to.equal('Card heading');
      expect(content.querySelector('.content-aux > .explore-card-foreground picture')).to.exist;
      expect(content.querySelector('.explore-card-copy .standalone-link').textContent).to.equal('Explore');
      expect(block.querySelector('.explore-card-link-container').getAttribute('data-tracking-label')).to.equal('Card heading');
      expect(block.querySelector('.explore-card-background')).to.exist;
    });

    it('keeps the default structure and foreground overlay without the variant', async () => {
      const block = await loadCard(false);
      init(block);
      expect(block.querySelector('.explore-card-copy')).to.be.null;
      expect(block.querySelector('.explore-card-content > h3')).to.exist;
      const foreground = block.querySelector('.explore-card-content > .explore-card-foreground');
      expect(foreground).to.exist;
      expect(getComputedStyle(foreground).position).to.equal('absolute');
    });

    it('keeps the default layout when the foreground is empty, including unlinked cards', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/no-link.html' });
      const block = document.querySelector('.explore-card');
      block.classList.add('foreground-right');
      init(block);
      expect(block.querySelector('.explore-card-copy')).to.be.null;
      expect(block.querySelector('.explore-card-link-container')).to.be.null;
      expect(block.querySelector('.explore-card-container > .explore-card-content')).to.exist;
      expect(getComputedStyle(block.querySelector('.explore-card-content')).display).to.equal('flex');
    });

    it('places media to the right above 768px and below on mobile, with top-aligned copy in Bento and standalone cards', async () => {
      const block = await loadCard();
      init(block);
      const content = block.querySelector('.explore-card-content');
      const copy = block.querySelector('.explore-card-copy');
      const media = block.querySelector('.content-aux');
      const foreground = media.firstElementChild;
      const section = block.closest('.section');
      for (const bento of [false, true]) {
        section.classList.toggle('bento', bento);
        section.classList.toggle('bento-hero', bento);
        block.classList.toggle('grid-full-width', bento);
        for (const width of [375, 767, 768, 1024, 1440]) {
          await setViewport({ width, height: 800 });
          const copyRect = copy.getBoundingClientRect();
          const mediaRect = media.getBoundingClientRect();
          expect(getComputedStyle(foreground).position)
            .to.equal(width >= 768 ? 'absolute' : 'relative');
          const image = foreground.querySelector('img');
          expect(image.getBoundingClientRect().height).to.be.closeTo(mediaRect.height, 1);
          expect(image.getBoundingClientRect().width).to.be.closeTo(mediaRect.width, 1);
          expect(getComputedStyle(image).objectFit).to.equal('cover');
          expect(getComputedStyle(copy.querySelector('h3')).marginTop).to.equal('0px');
          expect(getComputedStyle(copy.querySelector('.icon')).position).to.equal('static');
          const contentTop = content.getBoundingClientRect().top;
          const paddingTop = parseFloat(getComputedStyle(content).paddingTop);
          expect(copyRect.top).to.be.closeTo(contentTop + paddingTop, 1);
          if (width >= 768) {
            const paddingBottom = parseFloat(getComputedStyle(content).paddingBottom);
            const innerHeight = content.getBoundingClientRect().height - paddingTop - paddingBottom;
            expect(mediaRect.height).to.be.closeTo(innerHeight, 1);
            expect(mediaRect.left).to.be.at.least(copyRect.right);
            expect(mediaRect.top).to.be.closeTo(copyRect.top, 1);
          } else {
            expect(mediaRect.top).to.be.at.least(copyRect.bottom);
            expect(mediaRect.left).to.be.closeTo(copyRect.left, 1);
          }
          expect(mediaRect.right).to.be.at.most(content.getBoundingClientRect().right + 1);
        }
      }
    });

    it('fills the inner card height as card or content minimum heights change', async () => {
      const block = await loadCard();
      block.closest('.section').classList.add('bento', 'bento-hero');
      init(block);
      const content = block.querySelector('.explore-card-content');
      const media = block.querySelector('.content-aux');
      for (const target of [block, content]) {
        for (const minHeight of [480, 640]) {
          target.style.minHeight = `${minHeight}px`;
          for (const width of [1440, 1024, 768]) {
            await setViewport({ width, height: 800 });
            const rect = content.getBoundingClientRect();
            const style = getComputedStyle(content);
            const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
            expect(block.getBoundingClientRect().height).to.be.at.least(minHeight);
            expect(media.getBoundingClientRect().height).to.be.closeTo(rect.height - padding, 1);
            expect(media.querySelector('img').getBoundingClientRect().height)
              .to.be.closeTo(rect.height - padding, 1);
          }
        }
        target.style.removeProperty('min-height');
      }
    });

    it('keeps foreground videos in the media column of an unlinked card', async () => {
      const block = await loadCard();
      block.querySelector('a').remove();
      block.querySelector(':scope > div:nth-child(2) > div').innerHTML = '<p><span class="video-container video-holder"><video width="960" height="540" controls>Foreground video</video></span></p>';
      block.closest('.section').classList.add('bento', 'bento-hero');
      block.style.minHeight = '480px';
      init(block);
      expect(block.querySelector('.explore-card-link-container')).to.be.null;
      const video = block.querySelector('.content-aux video');
      expect(video.controls).to.be.true;
      expect(video.getBoundingClientRect().left).to.be.at.least(block.querySelector('.explore-card-copy').getBoundingClientRect().right);
      for (const width of [1440, 1024, 768, 375]) {
        await setViewport({ width, height: 800 });
        const foreground = video.closest('.explore-card-foreground');
        expect(video.getBoundingClientRect().height)
          .to.be.closeTo(foreground.getBoundingClientRect().height, 1);
        expect(video.getBoundingClientRect().width)
          .to.be.closeTo(foreground.getBoundingClientRect().width, 1);
        expect(getComputedStyle(video).objectFit).to.equal('cover');
        if (width >= 768) {
          const content = block.querySelector('.explore-card-content');
          const style = getComputedStyle(content);
          const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
          expect(foreground.getBoundingClientRect().height)
            .to.be.closeTo(content.getBoundingClientRect().height - padding, 1);
        }
      }
    });

    it('keeps video controls above the show-link overlay while leaving copy clickable', async () => {
      const block = await loadCard();
      block.classList.add('show-link');
      block.closest('.section').classList.add('bento', 'bento-hero');
      block.style.minHeight = '480px';
      block.querySelector(':scope > div:nth-child(2) > div').innerHTML = '<span class="video-container video-holder"><video width="960" height="540" controls>Foreground video</video><button type="button" class="play-pause-button" style="position: absolute; top: 8px; right: 8px"><span class="offset-filler"><span class="accessibility-control">Pause</span></span></button></span>';
      init(block);
      const video = block.querySelector('video');
      const control = block.querySelector('.play-pause-button');
      applyAccessibilityEvents(video);
      let cardClicks = 0;
      block.querySelector('.explore-card-link-container').addEventListener('click', (event) => {
        event.preventDefault();
        cardClicks += 1;
      });
      for (const width of [1024, 375]) {
        await setViewport({ width, height: 800 });
        const videoRect = video.getBoundingClientRect();
        expect(document.elementFromPoint(videoRect.left + 30, videoRect.bottom - 20))
          .to.equal(video);
        const controlRect = control.getBoundingClientRect();
        const hit = document.elementFromPoint(
          controlRect.left + controlRect.width / 2,
          controlRect.top + controlRect.height / 2,
        );
        expect(control.contains(hit)).to.be.true;
        const previousClicks = cardClicks;
        hit.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        expect(cardClicks).to.equal(previousClicks);
        for (const code of ['Enter', 'Space']) {
          const event = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true });
          control.dispatchEvent(event);
          expect(event.defaultPrevented).to.be.true;
          expect(cardClicks).to.equal(previousClicks);
        }
        const headingRect = block.querySelector('h3').getBoundingClientRect();
        const copyHit = document.elementFromPoint(
          headingRect.left + headingRect.width / 2,
          headingRect.top + headingRect.height / 2,
        );
        copyHit.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        expect(cardClicks).to.equal(previousClicks + 1);
      }
    });

    it('applies the variant only to opted-in viewport groups after resizing', async () => {
      const block = await loadCard(false);
      const rows = block.innerHTML;
      block.innerHTML = `<div><div>Mobile-viewport</div></div>${rows}<div><div>Desktop-viewport (foreground-right)</div></div>${rows}`;
      await setViewport({ width: 375, height: 800 });
      init(block);
      expect(block.querySelector('.explore-card-copy')).to.be.null;
      await setViewport({ width: 1440, height: 800 });
      await waitFor(() => block.classList.contains('foreground-right'));
      expect(block.querySelector('.content-aux .explore-card-foreground')).to.exist;
      expect(block.querySelector('.explore-card-copy h3')).to.exist;
      await setViewport({ width: 375, height: 800 });
      await waitFor(() => !block.classList.contains('foreground-right'));
      expect(block.querySelector('.explore-card-copy')).to.be.null;
      expect(block.querySelector('.explore-card-content > .explore-card-foreground')).to.exist;
    });
  });
});
