import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import { waitFor } from '../../helpers/waitfor.js';
import init from '../../../libs/c2/blocks/side-by-side/side-by-side.js';

const DESKTOP = { width: 1280, height: 800 };
const MOBILE = { width: 375, height: 800 };

const loadStyle = (path) => new Promise((resolve) => {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL(path, import.meta.url).href;
  link.onload = resolve;
  document.head.append(link);
});

const rect = (el) => el.getBoundingClientRect();

describe('side-by-side (c2)', () => {
  describe('default (two rows, picture media)', () => {
    let block;
    beforeEach(async () => {
      document.body.innerHTML = await readFile({ path: './mocks/default.html' });
      block = document.querySelector('.side-by-side');
      init(block);
    });

    it('builds exactly two cards from the media and text rows', () => {
      const cards = block.querySelectorAll(':scope > .card');
      expect(cards.length).to.equal(2);
    });

    it('assigns the overlay and stacked card variants in order', () => {
      const [first, second] = block.children;
      expect(first.classList.contains('card-overlay')).to.be.true;
      expect(second.classList.contains('card-stacked')).to.be.true;
    });

    it('pairs each card with a .media then a .foreground child', () => {
      const [overlay, stacked] = block.children;
      // card-overlay gets an extra .content-aux layer before the media/foreground
      expect(overlay.querySelector(':scope > .content-aux')).to.exist;
      [overlay, stacked].forEach((card) => {
        const media = card.querySelector(':scope > .media');
        const foreground = card.querySelector(':scope > .foreground');
        expect(media).to.exist;
        expect(foreground).to.exist;
        expect(media.nextElementSibling).to.equal(foreground);
      });
    });

    it('keeps the picture inside the decorated media cell', () => {
      const media = block.querySelector('.card-overlay .media');
      expect(media.querySelector('picture img')).to.exist;
      expect(media.querySelector('img').getAttribute('src')).to.equal('/media/overlay.png');
    });

    it('decorates foreground text with heading, title and body styles', () => {
      const foreground = block.querySelector('.card-overlay .foreground');
      expect(foreground.querySelector('h3').classList.contains('heading-6')).to.be.true;
      expect(foreground.querySelector('p:has(strong)').classList.contains('title-6')).to.be.true;
      expect(foreground.querySelector('p:has(strong)').classList.contains('body-md')).to.be.false;
      const bodyP = [...foreground.querySelectorAll('p')].find((p) => p.textContent.startsWith('Overlay body'));
      expect(bodyP.classList.contains('body-md')).to.be.true;
    });

    it('promotes an inline (em > a) link into a con-button action area', () => {
      const foreground = block.querySelector('.card-overlay .foreground');
      const cta = foreground.querySelector('a[href="https://www.adobe.com/overlay"]');
      expect(cta.classList.contains('con-button')).to.be.true;
      expect(cta.closest('em')).to.be.null;
      expect(cta.closest('p').classList.contains('action-area')).to.be.true;
    });

    it('leaves a standalone (plain) link untouched', () => {
      const foreground = block.querySelector('.card-stacked .foreground');
      const link = foreground.querySelector('a[href="https://www.adobe.com/stacked"]');
      expect(link.classList.contains('con-button')).to.be.false;
      expect(link.closest('p').classList.contains('action-area')).to.be.false;
    });

    it('adds the dark class to the overlay card when the block is not dark', () => {
      expect(block.classList.contains('dark')).to.be.false;
      expect(block.querySelector('.card-overlay').classList.contains('dark')).to.be.true;
    });
  });

  describe('dark block variant', () => {
    it('does not add dark to the overlay card when the block is already dark', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/dark.html' });
      const block = document.querySelector('.side-by-side');
      init(block);
      expect(block.classList.contains('dark')).to.be.true;
      const overlay = block.querySelector('.card-overlay');
      expect(overlay.classList.contains('dark')).to.be.false;
    });
  });

  describe('equal reverse variant', () => {
    it('keeps both cards stacked when equal is combined with reverse', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/default.html' });
      const block = document.querySelector('.side-by-side');
      block.classList.add('equal', 'reverse');
      init(block);
      const [first, second] = block.children;
      expect(first.classList.contains('card-stacked')).to.be.true;
      expect(second.classList.contains('card-stacked')).to.be.true;
      expect(block.querySelector('.card-overlay')).to.be.null;
    });
  });

  describe('content-below and media-height-auto variants', () => {
    const initOverlay = async (...variants) => {
      document.body.innerHTML = await readFile({ path: './mocks/default.html' });
      const block = document.querySelector('.side-by-side');
      block.classList.add(...variants);
      init(block);
      return block.querySelector('.card-overlay');
    };

    it('keeps the block theme on a large card whose copy renders below the media', async () => {
      const overlay = await initOverlay('content-below');
      expect(overlay.classList.contains('dark')).to.be.false;
    });

    it('keeps the block theme when content-below is combined with media-height-auto', async () => {
      const overlay = await initOverlay('media-height-auto', 'content-below');
      expect(overlay.classList.contains('dark')).to.be.false;
    });

    it('still forces dark on the media-height-auto large card because its copy stays over the media', async () => {
      const overlay = await initOverlay('media-height-auto');
      expect(overlay.classList.contains('dark')).to.be.true;
    });

    it('applies a card-level theme to a content-below large card', async () => {
      const overlay = await initOverlay('content-below', 'first-card-dark');
      expect(overlay.classList.contains('dark')).to.be.true;
    });
  });

  describe('per-viewport content-below', () => {
    after(() => setViewport(DESKTOP));

    it('only drops the forced dark in the viewport that sets content-below', async () => {
      await setViewport(DESKTOP);
      document.body.innerHTML = await readFile({ path: './mocks/viewport-content-below.html' });
      const block = document.querySelector('.side-by-side');
      init(block);
      const overlay = () => block.querySelector('.card-overlay');
      expect(block.classList.contains('content-below')).to.be.true;
      expect(overlay().textContent).to.contain('Desktop overlay title');
      expect(overlay().classList.contains('dark')).to.be.false;

      await setViewport(MOBILE);
      await waitFor(() => !block.classList.contains('content-below'));
      expect(overlay().textContent).to.contain('Mobile overlay title');
      expect(overlay().classList.contains('dark')).to.be.true;
    });
  });

  describe('media-height-auto and content-below layout', () => {
    const overlayOf = (id) => document.querySelector(`#${id} .card-overlay`);

    before(async () => {
      await Promise.all([
        loadStyle('../../../libs/c2/styles/styles.css'),
        loadStyle('../../../libs/c2/blocks/side-by-side/side-by-side.css'),
      ]);
    });

    beforeEach(async () => {
      await setViewport(DESKTOP);
      document.body.innerHTML = await readFile({ path: './mocks/layout.html' });
      document.querySelectorAll('.side-by-side').forEach(init);
    });

    after(async () => {
      await setViewport(DESKTOP);
      document.head.querySelectorAll('link[rel="stylesheet"]').forEach((link) => link.remove());
      document.body.innerHTML = '';
    });

    it('sizes the large card and the small card media from the asset ratio', () => {
      const overlay = rect(overlayOf('media-height-auto'));
      const stackedMedia = rect(document.querySelector('#media-height-auto .card-stacked .media'));
      expect(overlay.height).to.be.closeTo((overlay.width * 2) / 3, 1);
      expect(stackedMedia.height).to.be.closeTo((stackedMedia.width * 2) / 3, 1);
    });

    it('grows the large card for long copy instead of clipping it, with the media still covering it', () => {
      const card = overlayOf('media-height-auto-long-copy');
      const cardRect = rect(card);
      expect(cardRect.height).to.be.above(cardRect.width / 4 + 1);
      expect(rect(card.querySelector('.foreground')).height).to.be.closeTo(cardRect.height, 1);
      expect(rect(card.querySelector('.media img')).height).to.be.closeTo(cardRect.height, 1);
    });

    it('overlays the large card copy on the bottom of the media on mobile', async () => {
      await setViewport(MOBILE);
      const card = overlayOf('media-height-auto');
      const cardRect = rect(card);
      const foregroundRect = rect(card.querySelector('.foreground'));
      expect(cardRect.height).to.be.closeTo((cardRect.width * 2) / 3, 1);
      expect(foregroundRect.bottom).to.be.closeTo(cardRect.bottom, 1);
      expect(foregroundRect.top).to.be.above(cardRect.top + 1);
    });

    describe('with video controls', () => {
      const TABLET = { width: 1024, height: 800 };
      let meta;

      before(async () => {
        meta = document.createElement('meta');
        meta.name = 'foundation';
        meta.content = 'c2';
        document.head.append(meta);
        await Promise.all([
          loadStyle('../../../libs/blocks/video/video.css'),
          loadStyle('../../../libs/features/video-transcript/video-transcript.css'),
        ]);
      });

      after(() => meta.remove());

      const addControls = (card) => {
        const media = card.querySelector('.media');
        const container = document.createElement('div');
        container.className = 'video-container';
        container.innerHTML = '<a class="transcript-button video-button label" href="#t">Transcript</a><button class="play-pause-button video-button" aria-label="Pause"></button>';
        container.prepend(media.querySelector('picture'));
        media.append(container);
        return container;
      };

      it('keeps play/pause clickable when the copy layer covers the media on mobile', async () => {
        await setViewport(MOBILE);
        const card = overlayOf('media-height-auto-long-copy');
        const button = addControls(card).querySelector('.play-pause-button');
        button.scrollIntoView({ block: 'center' });
        const buttonRect = rect(button);
        expect(rect(card.querySelector('.foreground')).top).to.be.at.most(buttonRect.top);
        const hit = document.elementFromPoint(
          buttonRect.left + buttonRect.width / 2,
          buttonRect.top + buttonRect.height / 2,
        );
        expect(hit?.closest('.play-pause-button, .foreground')?.className).to.equal(button.className);
        expect(rect(card.querySelector('.foreground h3')).top).to.be.at.least(buttonRect.bottom);
      });

      it('keeps long copy clear of the bottom controls from tablet up', async () => {
        await setViewport(TABLET);
        const card = overlayOf('media-height-auto-long-copy');
        const controls = addControls(card);
        const lastCopy = card.querySelector('.foreground').lastElementChild;
        ['.play-pause-button', '.transcript-button'].forEach((selector) => {
          expect(rect(lastCopy).bottom).to.be.at.most(rect(controls.querySelector(selector)).top);
        });
      });
    });

    it('renders the content-below copy under media sized by the asset ratio', () => {
      const card = overlayOf('media-height-auto-content-below');
      const mediaRect = rect(card.querySelector('.media'));
      expect(mediaRect.height).to.be.closeTo((mediaRect.width * 2) / 3, 1);
      expect(rect(card.querySelector('.foreground')).top).to.be.at.least(mediaRect.bottom - 1);
    });

    it('reserves a 16:9 box for a video before its metadata loads', () => {
      const media = overlayOf('media-height-auto-content-below').querySelector('.media');
      media.querySelector('picture').replaceWith(document.createElement('video'));
      const videoRect = rect(media.querySelector('video'));
      expect(videoRect.height).to.be.closeTo((videoRect.width * 9) / 16, 1);
      expect(rect(media).height).to.be.closeTo(videoRect.height, 1);
    });

    it('sizes a video from its poster before the video metadata loads', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/layout.html' });
      const block = document.querySelector('#media-height-auto-content-below');
      const video = document.createElement('video');
      video.setAttribute('poster', "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='500'/%3E");
      block.querySelector('picture').replaceWith(video);
      init(block);
      await waitFor(() => video.style.getPropertyValue('--video-aspect-ratio'));
      const videoRect = rect(video);
      expect(videoRect.height).to.be.closeTo((videoRect.width * 5) / 4, 1);
    });

    it('crops a taller asset to the default card ratio for content-below without media-height-auto', () => {
      const media = overlayOf('content-below-tall-asset').querySelector('.media');
      const mediaRect = rect(media);
      expect(mediaRect.height).to.be.below((mediaRect.width * 5) / 4 - 1);
      expect(rect(media.querySelector('img')).height).to.be.closeTo(mediaRect.height, 1);
    });
  });

  describe('video media', () => {
    it('decorates without throwing and keeps the video inside the media cell', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/video.html' });
      const block = document.querySelector('.side-by-side');
      expect(() => init(block)).to.not.throw();
      const media = block.querySelector('.card-overlay .media');
      expect(media.querySelector('video')).to.exist;
      expect(block.querySelectorAll(':scope > .card').length).to.equal(2);
    });

    const POSTER = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='500'/%3E";
    const posterLoaded = () => new Promise((resolve) => {
      const img = new Image();
      img.addEventListener('load', resolve, { once: true });
      img.src = POSTER;
    });

    it('does not size videos when media-height-auto is not used', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/video.html' });
      const block = document.querySelector('.side-by-side');
      const video = block.querySelector('video');
      video.setAttribute('poster', POSTER);
      init(block);
      await posterLoaded();
      await new Promise((resolve) => { setTimeout(resolve, 50); });
      expect(video.style.getPropertyValue('--video-aspect-ratio')).to.equal('');
    });

    it('only sizes videos in the viewport rows that set media-height-auto', async () => {
      const videoRows = (label) => `
        <div><div>${label}</div></div>
        <div>
          <div><video muted playsinline poster="${POSTER}"></video></div>
          <div><picture><img src="/media/stacked.png" alt="" width="800" height="600" /></picture></div>
        </div>
        <div><div><h3>Overlay</h3></div><div><h3>Stacked</h3></div></div>`;
      document.body.innerHTML = `<main><div class="section"><div class="side-by-side">
        ${videoRows('mobile')}${videoRows('desktop (media-height-auto)')}
      </div></div></main>`;
      const block = document.querySelector('.side-by-side');
      const [mobileVideo, desktopVideo] = block.querySelectorAll('video');
      init(block);
      await waitFor(() => desktopVideo.style.getPropertyValue('--video-aspect-ratio'));
      expect(desktopVideo.style.getPropertyValue('--video-aspect-ratio')).to.equal('400 / 500');
      expect(mobileVideo.style.getPropertyValue('--video-aspect-ratio')).to.equal('');
    });
  });

  describe('no-op branches', () => {
    it('does nothing when the block has only one row', async () => {
      document.body.innerHTML = await readFile({ path: './mocks/single-row.html' });
      const block = document.querySelector('.side-by-side');
      const before = block.innerHTML;
      init(block);
      expect(block.querySelector('.card')).to.be.null;
      expect(block.innerHTML).to.equal(before);
    });

    it('does nothing when the block is empty', () => {
      document.body.innerHTML = '<main><div class="section"><div class="side-by-side"></div></div></main>';
      const block = document.querySelector('.side-by-side');
      expect(() => init(block)).to.not.throw();
      expect(block.children.length).to.equal(0);
    });
  });
});
