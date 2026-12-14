import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';

import init from '../../../libs/c2/blocks/elastic-carousel/elastic-carousel.js';

describe('Elastic Carousel', () => {
  let originalViewport;

  before(async () => {
    originalViewport = { width: window.innerWidth, height: window.innerHeight };
    await setViewport({ width: 1280, height: 720 });
  });

  afterEach(() => {
    document.documentElement.removeAttribute('dir');
    document.body.replaceChildren();
  });

  after(async () => {
    await setViewport(originalViewport);
  });

  it('wraps slides in a carousel container, adds prev/next arrow controls, and sets carousel dataset roles', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.elastic-carousel');
    await init(block);

    const container = block.querySelector('.elastic-carousel-container');
    expect(container).to.exist;
    expect(container.querySelectorAll('.elastic-carousel-item').length).to.equal(2);
    expect(block.querySelector('.elastic-carousel-dots')).to.not.exist;
    const controls = block.querySelector('.elastic-carousel-controls');
    expect(controls).to.exist;
    expect(controls.getAttribute('aria-label')).to.equal('My Carousel controls');
    expect(controls.querySelector('.elastic-carousel-prev')?.getAttribute('aria-label')).to.equal('Previous slide');
    expect(controls.querySelector('.elastic-carousel-next')?.getAttribute('aria-label')).to.equal('Next slide');

    expect(block.dataset.role).to.equal('group');
    expect(block.dataset.ariaRoledescription).to.equal('carousel');
    expect(block.dataset.ariaRole).to.equal('group');
    expect(block.dataset.ariaLabel).to.equal('My Carousel');
  });

  it('builds each slide as an anchor with link, index and accessibility attributes', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.elastic-carousel');
    await init(block);

    const slide = block.querySelector('.elastic-carousel-item');
    expect(slide.tagName).to.equal('A');
    expect(slide.getAttribute('href')).to.equal('https://www.adobe.com/one');
    expect(slide.getAttribute('role')).to.equal('link');
    expect(slide.getAttribute('data-index')).to.equal('1');
    expect(slide.getAttribute('aria-describedby')).to.equal('elastic-carousel-slide-1');
    expect(slide.getAttribute('daa-ll')).to.equal('Learn more-1--Slide one heading');
  });

  it('lays out the header, media and footer regions inside the slide', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.elastic-carousel');
    await init(block);

    const slide = block.querySelector('.elastic-carousel-item');
    const inner = slide.querySelector('.elastic-carousel-item-container');
    expect(inner.id).to.equal('elastic-carousel-slide-1');

    const header = slide.querySelector('.elastic-carousel-item-header');
    expect(header.querySelector('img')).to.exist;
    expect(header.querySelector('h3').textContent.trim()).to.equal('Slide one heading');

    expect(slide.querySelector('.elastic-carousel-item-media video')).to.exist;

    const footer = slide.querySelector('.elastic-carousel-item-footer');
    expect(footer.textContent).to.contain('Learn more');
  });

  it('rewrites federated svg icon sources to the federated content root', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.elastic-carousel');
    await init(block);

    const icon = block.querySelector('.elastic-carousel-item-header img');
    expect(icon.getAttribute('src')).to.equal('https://main--federal--adobecom.aem.page/federal/icons/icon-one.svg');
  });

  it('prepares a video asset with a source, muted playback and no controls', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.elastic-carousel');
    await init(block);

    const video = block.querySelector('.elastic-carousel-item-media video');
    expect(video.getAttribute('preload')).to.equal('none');
    expect(video.hasAttribute('muted')).to.be.true;
    expect(video.getAttribute('tabindex')).to.equal('-1');
    expect(video.hasAttribute('controls')).to.be.false;

    const source = video.querySelector('source');
    expect(source.getAttribute('src')).to.equal('/media/one.mp4');
    expect(source.getAttribute('type')).to.equal('video/mp4');
  });

  it('rewrites a federated svg media asset, omits controls for one slide, and falls back to the default carousel name', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/image-asset.html' });
    const block = document.querySelector('.elastic-carousel');
    await init(block);

    const media = block.querySelector('.elastic-carousel-item-media img');
    expect(media.getAttribute('src')).to.equal('https://main--federal--adobecom.aem.page/federal/media/hero.svg');
    expect(block.querySelector('.elastic-carousel-controls')).to.not.exist;
    // link text has no pipe, so the carousel name falls back to the default
    expect(block.dataset.ariaLabel).to.equal('Adobe slides');
  });

  it('reverses slide order in RTL', async () => {
    document.documentElement.setAttribute('dir', 'rtl');
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.elastic-carousel');
    await init(block);

    const firstSlide = block.querySelector('.elastic-carousel-item');
    // in RTL the authored last slide becomes the first rendered slide
    expect(firstSlide.querySelector('h3').textContent.trim()).to.equal('Slide two heading');
  });
});

describe('Elastic Carousel responsive geometry', () => {
  const longLabel = 'Uczniowie, studenci, nauczyciele i wykładowcy';
  let styles;
  let originalViewport;

  const settleLayout = async () => {
    for (let frame = 0; frame < 4; frame += 1) {
      await new Promise((resolve) => { requestAnimationFrame(resolve); });
    }
  };

  const finishTransitions = (block) => {
    block.getAnimations({ subtree: true })
      .filter((animation) => animation instanceof window.CSSTransition)
      .forEach((animation) => animation.finish());
  };

  const dispatchSwipe = (container, { startX = 300, deltaX = -120, pointerId = 1 } = {}) => {
    container.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true,
      clientX: startX,
      clientY: 200,
      pointerId,
      pointerType: 'touch',
      button: 0,
    }));
    window.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true,
      clientX: startX + deltaX / 2,
      clientY: 200,
      pointerId,
      pointerType: 'touch',
    }));
    window.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true,
      clientX: startX + deltaX,
      clientY: 200,
      pointerId,
      pointerType: 'touch',
    }));
    window.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true,
      clientX: startX + deltaX,
      clientY: 200,
      pointerId,
      pointerType: 'touch',
    }));
  };

  const applyTextSpacing = () => {
    const spacing = document.createElement('style');
    spacing.id = 'text-spacing';
    spacing.textContent = '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }';
    document.head.append(spacing);
  };

  const expectFullText = (card) => {
    const bounds = card.getBoundingClientRect();
    card.querySelectorAll('.elastic-carousel-item-header p, .elastic-carousel-item-footer > :is(h1, h2, h3, h4, h5, h6, p)')
      .forEach((text) => {
        const rect = text.getBoundingClientRect();
        expect(getComputedStyle(text).webkitLineClamp).to.equal('none');
        expect(text.scrollHeight, text.textContent).to.be.at.most(text.clientHeight + 1);
        expect(rect.left).to.be.at.least(bounds.left - 1);
        expect(rect.right).to.be.at.most(bounds.right + 1);
        expect(rect.bottom).to.be.at.most(bounds.bottom + 1);
      });
    const block = card.closest('.elastic-carousel').getBoundingClientRect();
    expect(bounds.bottom, 'card stays within carousel flow').to.be.at.most(block.bottom + 1);
  };

  const expectSpacing = (paragraph) => {
    const style = getComputedStyle(paragraph);
    const size = parseFloat(style.fontSize);
    expect(parseFloat(style.lineHeight)).to.be.at.least(size * 1.5);
    expect(parseFloat(style.letterSpacing)).to.be.at.least(size * 0.12);
    expect(parseFloat(style.wordSpacing)).to.be.at.least(size * 0.16);
    expect(parseFloat(style.marginBottom)).to.be.at.least(size * 2);
  };

  const expectFinalLineVisible = async (card) => {
    const paragraph = card.querySelector('.elastic-carousel-item-footer > p');
    paragraph.scrollIntoView({ block: 'end', inline: 'nearest', behavior: 'instant' });
    await settleLayout();
    window.scrollBy({
      top: paragraph.getBoundingClientRect().bottom - window.innerHeight + 24,
      behavior: 'instant',
    });
    await settleLayout();
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    const rects = [...range.getClientRects()];
    const rect = rects[rects.length - 1];
    expect(rect.top).to.be.at.least(0);
    expect(rect.bottom).to.be.at.most(window.innerHeight + 1);
    expect(paragraph.contains(document.elementFromPoint(rect.left + Math.min(rect.width / 2, 5), (rect.top + rect.bottom) / 2)), 'last line is not clipped or covered by another card').to.be.true;
  };

  const expectMediaFourByThree = (card) => {
    const media = card.querySelector('.elastic-carousel-item-media :is(video, img)');
    const rect = media.getBoundingClientRect();
    expect(rect.width).to.be.above(0);
    expect(rect.height).to.be.above(0);
    expect(rect.width / rect.height, 'expanded/active media is 4:3').to.be.closeTo(4 / 3, 0.02);
  };

  const loadCarousel = async (slideCount = 5) => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.elastic-carousel');
    const template = block.firstElementChild.cloneNode(true);
    while (block.children.length < slideCount) block.append(template.cloneNode(true));
    const image = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"/>')}`;
    [...block.children].forEach((slide, idx) => {
      const heading = slide.querySelector('h3');
      const label = document.createElement('p');
      label.className = 'eyebrow';
      label.textContent = longLabel;
      heading.replaceWith(label);
      const title = document.createElement('h3');
      title.textContent = `Generate stunning content easily ${idx + 1}.`;
      slide.firstElementChild.children[2].replaceWith(title);
      const description = document.createElement('p');
      description.textContent = 'Do it all with industry-leading apps for design, photo, video, and creative AI.';
      slide.firstElementChild.insertBefore(description, slide.firstElementChild.lastElementChild);
      slide.querySelector('img').src = image;
      slide.querySelector('video').removeAttribute('data-video-source');
      slide.querySelector('video').removeAttribute('controls');
    });
    const spacer = document.createElement('div');
    spacer.style.height = '1000px';
    document.body.prepend(spacer);
    document.body.append(spacer.cloneNode());
    await init(block);
    window.scrollTo(0, block.getBoundingClientRect().top + window.scrollY);
    await settleLayout();
    return block;
  };

  before(async () => {
    originalViewport = { width: window.innerWidth, height: window.innerHeight };
    styles = document.createElement('style');
    styles.textContent = await readFile({ path: '../../../libs/c2/styles/styles.css' })
      + (await readFile({ path: '../../../libs/c2/blocks/elastic-carousel/elastic-carousel.css' }))
        .replaceAll('../../assets/', '/libs/c2/assets/');
    document.head.append(styles);
  });

  afterEach(async () => {
    sinon.restore();
    document.getElementById('text-spacing')?.remove();
    document.body.style.paddingInlineEnd = '';
    document.body.replaceChildren();
    document.documentElement.removeAttribute('dir');
    window.scrollTo(0, 0);
    await settleLayout();
  });

  after(async () => {
    styles.remove();
    await setViewport(originalViewport);
  });

  it('applies 4:3 media sizing to image assets as well as videos', async () => {
    await setViewport({ width: 1280, height: 720 });
    document.body.innerHTML = await readFile({ path: './mocks/image-asset.html' });
    const block = document.querySelector('.elastic-carousel');
    const svg = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"/>')}`;
    block.querySelectorAll('img').forEach((img) => { img.src = svg; });
    await init(block);
    await settleLayout();
    const card = block.querySelector('.elastic-carousel-item');
    card.dispatchEvent(new MouseEvent('mouseenter'));
    await settleLayout();
    finishTransitions(block);
    await settleLayout();
    expectMediaFourByThree(card);
  });

  ['ltr', 'rtl'].forEach((direction) => {
    it(`centers the ${direction} desktop row and keeps edge cards visible with a reserved inline gutter`, async () => {
      await setViewport({ width: 1280, height: 720 });
      document.documentElement.setAttribute('dir', direction);
      document.body.style.paddingInlineEnd = '15px';
      const block = await loadCarousel();
      const row = block.querySelector('.elastic-carousel-container');
      const bounds = block.getBoundingClientRect();
      expect(bounds.width, 'gutter reduces the available carousel width')
        .to.be.closeTo(window.innerWidth - 15, 1);
      const rowBounds = row.getBoundingClientRect();
      expect((rowBounds.left + rowBounds.right) / 2)
        .to.be.closeTo((bounds.left + bounds.right) / 2, 1);
      const cards = [...row.querySelectorAll('.elastic-carousel-item')];
      for (const card of [cards[0], cards.at(-1)]) {
        card.focus();
        await settleLayout();
        finishTransitions(block);
        await settleLayout();
        const rect = card.getBoundingClientRect();
        expect(rect.left).to.be.at.least(bounds.left - 1);
        expect(rect.right).to.be.at.most(bounds.right + 1);
        expectMediaFourByThree(card);
        expectFullText(card);
        card.blur();
        card.classList.remove('hovered');
      }
    });

    it(`mirrors the CSS entrance animation in ${direction}`, async () => {
      await setViewport({ width: 1280, height: 720 });
      document.documentElement.setAttribute('dir', direction);
      const block = await loadCarousel();
      const row = block.querySelector('.elastic-carousel-container');
      row.querySelectorAll('.elastic-carousel-item').forEach((card) => {
        card.style.animation = 'none';
      });
      row.style.animation = 'elasticCarouselSlideIn 1s linear both';
      row.style.animationTimeline = 'auto';
      row.style.animationRange = 'normal';
      await settleLayout();
      const animation = row.getAnimations().find((entry) => entry.animationName === 'elasticCarouselSlideIn');
      expect(animation).to.exist;
      animation.pause();
      animation.currentTime = 0;
      await settleLayout();
      const start = row.getBoundingClientRect().left;
      animation.currentTime = 1000;
      await settleLayout();
      const end = row.getBoundingClientRect().left;
      expect(start - end).to.be.closeTo(direction === 'rtl' ? -200 : 200, 1);
    });

    it(`mirrors the JS entrance fallback in ${direction} on desktop only`, async () => {
      await setViewport({ width: 1280, height: 720 });
      const frame = document.createElement('iframe');
      frame.style.cssText = 'width: 100%; height: 720px; border: 0';
      const loaded = new Promise((resolve) => { frame.onload = resolve; });
      frame.srcdoc = `<!doctype html><html dir="${direction}"><head><style>
        ${styles.textContent}
        html { overflow-y: scroll; } body { margin: 0; } .spacer { height: 1400px; }
      </style></head><body><div class="spacer"></div>
        <div class="elastic-carousel"><div class="elastic-carousel-container">
          ${'<div class="elastic-carousel-item" style="height: 560px; --start-gap: .25rem; --end-gap: .25rem"></div>'.repeat(5)}
        </div></div><div class="spacer"></div>
        <script type="module">
          import init from '/libs/c2/scroll-animations.js';
          window.initScrollAnimations = init;
        </script>
      </body></html>`;
      document.body.append(frame);
      await loaded;
      await settleLayout();
      const row = frame.contentDocument.querySelector('.elastic-carousel-container');
      row.style.transition = 'none';
      frame.contentWindow.initScrollAnimations();
      await settleLayout();
      const top = row.getBoundingClientRect().top + frame.contentWindow.scrollY;
      frame.contentWindow.scrollTo(0, top - frame.contentWindow.innerHeight);
      await settleLayout();
      expect(row.style.marginInlineStart).to.equal('200px');
      const start = row.getBoundingClientRect().left;
      frame.contentWindow.scrollTo(0, top);
      await settleLayout();
      expect(row.style.marginInlineStart).to.equal('0px');
      const end = row.getBoundingClientRect().left;
      expect(start - end).to.be.closeTo(direction === 'rtl' ? -200 : 200, 1);
    });

    [1280, 1366, 1920].forEach((width) => {
      [false, true].forEach((textSpacing) => {
        it(`keeps expanded ${direction} desktop edge cards 4:3 and visible at ${width}px with text spacing ${textSpacing}`, async () => {
          await setViewport({ width, height: 720 });
          document.documentElement.setAttribute('dir', direction);
          const block = await loadCarousel();
          expect(window.matchMedia('(hover: hover)').matches).to.be.true;
          expect(getComputedStyle(block.querySelector('.elastic-carousel-controls')).display).to.equal('none');
          if (textSpacing) applyTextSpacing();
          await settleLayout();
          const cards = [...block.querySelectorAll('.elastic-carousel-item')];
          cards.forEach(expectFullText);
          const restingHeight = block.getBoundingClientRect().height;
          const restingMediaHeight = cards[0].querySelector('video').getBoundingClientRect().height;
          const following = document.body.lastElementChild;
          const followingTop = following.getBoundingClientRect().top + window.scrollY;
          for (const card of [cards.at(-1), cards[0]]) {
            for (const interaction of ['focus', 'hover']) {
              if (interaction === 'focus') card.focus();
              else card.dispatchEvent(new MouseEvent('mouseenter'));
              await settleLayout();
              expect(block.getBoundingClientRect().height, `${interaction}: stable transition height`)
                .to.be.closeTo(restingHeight, 1);
              finishTransitions(block);
              await settleLayout();
              const bounds = block.getBoundingClientRect();
              const rect = card.getBoundingClientRect();
              expect(rect.left, `${interaction}: left edge stays visible`)
                .to.be.at.least(bounds.left - 1);
              expect(rect.right, `${interaction}: right edge stays visible`)
                .to.be.at.most(bounds.right + 1);
              expectMediaFourByThree(card);
              expect(card.querySelector('video').getBoundingClientRect().height)
                .to.be.closeTo(restingMediaHeight, 1);
              expectFullText(card);
              expect(block.getBoundingClientRect().height, `${interaction}: stable settled height`)
                .to.be.closeTo(restingHeight, 1);
              expect(following.getBoundingClientRect().top + window.scrollY)
                .to.be.closeTo(followingTop, 1);
              card.blur();
              card.classList.remove('hovered');
            }
          }
          expect(document.documentElement.scrollWidth).to.be.at.most(window.innerWidth);
        });
      });
    });

    [false, true].forEach((textSpacing) => {
      it(`shows complete ${direction} desktop text at rest without hover shifts with text spacing ${textSpacing}`, async () => {
        await setViewport({ width: 1366, height: 768 });
        document.documentElement.setAttribute('dir', direction);
        const block = await loadCarousel();
        const cards = [...block.querySelectorAll('.elastic-carousel-item')];
        cards[0].querySelector('.elastic-carousel-item-footer p').textContent = 'Create something new.';
        cards[4].querySelector('.elastic-carousel-item-footer p').textContent = 'Explore creative tools for students, teachers, and teams. Create and share photos, videos, designs, and presentations with industry-leading apps and creative AI.';
        const card = block.querySelector('[data-index="3"]');
        const title = card.querySelector('.elastic-carousel-item-footer h3');
        const description = card.querySelector('.elastic-carousel-item-footer p');
        if (textSpacing) applyTextSpacing();
        await settleLayout();
        expect(getComputedStyle(title).webkitLineClamp).to.equal('none');
        expect(getComputedStyle(description).webkitLineClamp).to.equal('none');
        cards.forEach(expectFullText);
        const following = document.body.lastElementChild;
        const restingHeight = block.getBoundingClientRect().height;
        const followingTop = following.getBoundingClientRect().top + window.scrollY;
        if (textSpacing) expectSpacing(description);
        for (const interaction of ['hover', 'focus']) {
          if (interaction === 'hover') card.dispatchEvent(new MouseEvent('mouseenter'));
          else card.focus();
          await settleLayout();
          finishTransitions(block);
          await settleLayout();
          expectMediaFourByThree(card);
          expectFullText(card);
          expect(block.getBoundingClientRect().height, 'hover/focus does not change carousel height')
            .to.be.closeTo(restingHeight, 1);
          expect(following.getBoundingClientRect().top + window.scrollY, 'following content does not move')
            .to.be.closeTo(followingTop, 1);
          const footer = card.querySelector('.elastic-carousel-item-footer');
          const footerBounds = footer.getBoundingClientRect();
          expect(footerBounds.width, 'footer fills expanded desktop card width')
            .to.be.closeTo(card.getBoundingClientRect().width, 1);
          const textBounds = description.getBoundingClientRect();
          const arrow = getComputedStyle(footer, '::after');
          const inset = direction === 'rtl'
            ? textBounds.left - footerBounds.left : footerBounds.right - textBounds.right;
          expect(inset, 'full text reserves arrow space')
            .to.be.at.least(parseFloat(arrow.width) + parseFloat(arrow.marginRight) - 1);
          expect(footerBounds.bottom).to.be.at.most(block.getBoundingClientRect().bottom + 1);
          await expectFinalLineVisible(card);
          card.classList.remove('hovered');
        }
      });
    });

    [375, 768, 1024].forEach((width) => {
      it(`renders a centered ${direction} infinite 4:3 carousel with peeking neighbors and control arrows at ${width}px`, async () => {
        await setViewport({ width, height: 800 });
        document.documentElement.setAttribute('dir', direction);
        const block = await loadCarousel();
        const bounds = block.getBoundingClientRect();
        const active = block.querySelector('.elastic-carousel-item.active');
        expect(active).to.exist;
        expect(active.hasAttribute('data-clone')).to.be.false;
        expect(active.dataset.realIndex).to.equal('0');

        const activeRect = active.getBoundingClientRect();
        expect((activeRect.left + activeRect.right) / 2, 'active card is centered')
          .to.be.closeTo((bounds.left + bounds.right) / 2, 2);
        expectMediaFourByThree(active);

        const activeMediaHeight = active.querySelector('video').getBoundingClientRect().height;
        const inactive = block.querySelector('.elastic-carousel-item:not(.active)');
        expect(inactive.querySelector('video').getBoundingClientRect().height, 'inactive media shares active height')
          .to.be.closeTo(activeMediaHeight, 1);
        expect(activeRect.width, 'all carousel cards use full width without scaling')
          .to.be.closeTo(inactive.getBoundingClientRect().width, 1);
        expect(getComputedStyle(active.querySelector('.elastic-carousel-item-header')).paddingTop)
          .to.equal('24px');
        expect(getComputedStyle(active.querySelector('.elastic-carousel-item-footer')).paddingBottom)
          .to.equal('24px');

        // Peeking cards exist on both the left and right edges even on slide 1
        const allRects = [...block.querySelectorAll('.elastic-carousel-item')]
          .map((item) => item.getBoundingClientRect());
        expect(allRects.some((r) => r.right > bounds.left && r.left < activeRect.left), 'peeking card on left').to.be.true;
        expect(allRects.some((r) => r.left < bounds.right && r.right > activeRect.right), 'peeking card on right').to.be.true;

        // Left and right control arrows are visible with 32x32 buttons and 4px gap
        const controlsWrap = block.querySelector('.elastic-carousel-controls');
        expect(getComputedStyle(controlsWrap).display).to.equal('flex');
        const prevBtn = controlsWrap.querySelector('.elastic-carousel-prev');
        const nextBtn = controlsWrap.querySelector('.elastic-carousel-next');
        expect(prevBtn).to.exist;
        expect(nextBtn).to.exist;
        const prevRect = prevBtn.getBoundingClientRect();
        const nextRect = nextBtn.getBoundingClientRect();
        expect(prevRect.width).to.be.closeTo(32, 0.5);
        expect(prevRect.height).to.be.closeTo(32, 0.5);
        expect(nextRect.width).to.be.closeTo(32, 0.5);
        expect(nextRect.height).to.be.closeTo(32, 0.5);
        const buttonGap = direction === 'rtl'
          ? prevRect.left - nextRect.right
          : nextRect.left - prevRect.right;
        expect(buttonGap).to.be.closeTo(4, 0.5);

        // Clones are excluded from assistive tech and unique IDs are preserved
        const clones = [...block.querySelectorAll('[data-clone="true"]')];
        expect(clones.length).to.equal(6);
        clones.forEach((clone) => {
          expect(clone.getAttribute('aria-hidden')).to.equal('true');
          expect(clone.getAttribute('tabindex')).to.equal('-1');
          expect(clone.querySelector('[id]')).to.not.exist;
        });
        expect(document.documentElement.scrollWidth).to.be.at.most(window.innerWidth);
      });

      it(`supports ${direction} swipe wrap-around, inactive-card tap, active-card link, and arrow control clicks at ${width}px`, async () => {
        await setViewport({ width, height: 800 });
        document.documentElement.setAttribute('dir', direction);
        const block = await loadCarousel();
        const container = block.querySelector('.elastic-carousel-container');
        const bounds = block.getBoundingClientRect();
        const initialHeight = block.getBoundingClientRect().height;

        // Swipe toward previous from slide 0 wraps infinitely to slide 4
        const prevDeltaX = direction === 'rtl' ? -120 : 120;
        dispatchSwipe(container, { startX: width / 2, deltaX: prevDeltaX });
        await settleLayout();
        finishTransitions(block);
        container.dispatchEvent(new TransitionEvent('transitionend', { propertyName: 'transform' }));
        await settleLayout();

        let active = block.querySelector('.elastic-carousel-item.active');
        expect(active.hasAttribute('data-clone'), 'snapped back from clone to real slide').to.be.false;
        expect(active.dataset.realIndex).to.equal('4');
        expect((active.getBoundingClientRect().left + active.getBoundingClientRect().right) / 2)
          .to.be.closeTo((bounds.left + bounds.right) / 2, 2);
        expect(block.getBoundingClientRect().height, 'height stays stable across slides')
          .to.be.closeTo(initialHeight, 1);

        // Tap inactive card activates it without navigating
        const targetInactive = block.querySelector('.elastic-carousel-item[data-real-index="3"]:not([data-clone])');
        const inactiveClick = new MouseEvent('click', { bubbles: true, cancelable: true });
        targetInactive.dispatchEvent(inactiveClick);
        expect(inactiveClick.defaultPrevented, 'tapping inactive card prevents navigation').to.be.true;
        await settleLayout();
        finishTransitions(block);
        await settleLayout();
        active = block.querySelector('.elastic-carousel-item.active');
        expect(active.dataset.realIndex).to.equal('3');

        // Tap active card allows normal navigation
        let navAllowed = false;
        const guard = (e) => { navAllowed = !e.defaultPrevented; e.preventDefault(); };
        window.addEventListener('click', guard, { once: true });
        active.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        expect(navAllowed, 'tapping active card follows link').to.be.true;

        // Clicking next and prev control arrows advances and wraps smoothly one card at a time
        const prevBtn = block.querySelector('.elastic-carousel-prev');
        const nextBtn = block.querySelector('.elastic-carousel-next');
        nextBtn.click();
        await settleLayout();
        finishTransitions(block);
        await settleLayout();
        active = block.querySelector('.elastic-carousel-item.active');
        expect(active.dataset.realIndex).to.equal('4');

        nextBtn.click();
        await settleLayout();
        finishTransitions(block);
        container.dispatchEvent(new TransitionEvent('transitionend', { propertyName: 'transform' }));
        await settleLayout();
        active = block.querySelector('.elastic-carousel-item.active');
        expect(active.hasAttribute('data-clone'), 'next wrap snaps back to real slide').to.be.false;
        expect(active.dataset.realIndex).to.equal('0');

        prevBtn.click();
        await settleLayout();
        finishTransitions(block);
        container.dispatchEvent(new TransitionEvent('transitionend', { propertyName: 'transform' }));
        await settleLayout();
        active = block.querySelector('.elastic-carousel-item.active');
        expect(active.hasAttribute('data-clone'), 'prev wrap snaps back to real slide').to.be.false;
        expect(active.dataset.realIndex).to.equal('4');
      });
    });

    [375, 768].forEach((width) => {
      it(`animates one card smoothly on large swipes without mid-drag overshoot in ${direction} at ${width}px`, async () => {
        await setViewport({ width, height: 800 });
        document.documentElement.setAttribute('dir', direction);
        const block = await loadCarousel();
        const container = block.querySelector('.elastic-carousel-container');
        const initialTransform = container.style.transform;
        const nextDeltaX = direction === 'rtl' ? 600 : -600;

        container.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true,
          clientX: width / 2,
          clientY: 200,
          pointerId: 9,
          pointerType: 'touch',
          button: 0,
        }));
        window.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true,
          clientX: width / 2 + nextDeltaX,
          clientY: 200,
          pointerId: 9,
          pointerType: 'touch',
        }));

        expect(container.classList.contains('dragging')).to.be.true;
        expect(container.style.transform, 'track does not overshoot during pointermove')
          .to.equal(initialTransform);

        window.dispatchEvent(new PointerEvent('pointerup', {
          bubbles: true,
          clientX: width / 2 + nextDeltaX,
          clientY: 200,
          pointerId: 9,
          pointerType: 'touch',
        }));
        await settleLayout();
        finishTransitions(block);
        await settleLayout();

        expect(container.classList.contains('dragging')).to.be.false;
        expect(block.querySelector('.elastic-carousel-item.active').dataset.realIndex)
          .to.equal('1');
      });
    });

    [320, 375, 768, 1024].forEach((width) => {
      it(`exposes complete ${direction} carousel text with WCAG spacing at ${width}px`, async () => {
        await setViewport({ width, height: 800 });
        document.documentElement.setAttribute('dir', direction);
        const block = await loadCarousel();
        applyTextSpacing();
        await settleLayout();
        const realCards = [...block.querySelectorAll('.elastic-carousel-item:not([data-clone])')];
        realCards.forEach((card) => {
          expectFullText(card);
          expectSpacing(card.querySelector('.elastic-carousel-item-footer > p'));
        });
        expect(document.documentElement.scrollWidth).to.be.at.most(window.innerWidth);
      });
    });
  });

  it('centers next/previous card on pointer click before allowing navigation on second click', async () => {
    await setViewport({ width: 768, height: 800 });
    const block = await loadCarousel();
    const container = block.querySelector('.elastic-carousel-container');

    const pointerClick = (el) => {
      const rect = el.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      el.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
        pointerId: 7,
        pointerType: 'mouse',
        button: 0,
        clientX: x,
        clientY: y,
      }));
      // Real browsers focus <a tabindex="0"> on mousedown before click fires
      if (el.getAttribute('tabindex') !== '-1') el.focus();
      window.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true,
        pointerId: 7,
        pointerType: 'mouse',
        clientX: x,
        clientY: y,
      }));
      let navAllowed = false;
      const guard = (e) => { navAllowed = !e.defaultPrevented; e.preventDefault(); };
      window.addEventListener('click', guard, { once: true });
      const clickEv = new MouseEvent('click', { bubbles: true, cancelable: true });
      el.dispatchEvent(clickEv);
      window.removeEventListener('click', guard);
      return { defaultPrevented: clickEv.defaultPrevented, navAllowed };
    };

    // 1. Clicking the next peeking card (real slide 2) centers it without navigating
    const nextCard = block.querySelector('.elastic-carousel-item[data-real-index="1"]:not([data-clone])');
    const firstNextClick = pointerClick(nextCard);
    expect(firstNextClick.defaultPrevented, 'first click on next card prevents navigation').to.be.true;
    await settleLayout();
    finishTransitions(block);
    await settleLayout();
    expect(block.querySelector('.elastic-carousel-item.active').dataset.realIndex).to.equal('1');

    // 2. Clicking the now-centered slide 2 allows navigation
    const secondNextClick = pointerClick(nextCard);
    expect(secondNextClick.navAllowed, 'second click on centered card allows navigation').to.be.true;

    // 3. Clicking the previous peeking card (real slide 1) centers it without navigating
    const prevCard = block.querySelector('.elastic-carousel-item[data-real-index="0"]:not([data-clone])');
    const firstPrevClick = pointerClick(prevCard);
    expect(firstPrevClick.defaultPrevented, 'first click on previous card prevents navigation').to.be.true;
    await settleLayout();
    finishTransitions(block);
    await settleLayout();
    expect(block.querySelector('.elastic-carousel-item.active').dataset.realIndex).to.equal('0');

    // 4. Clicking the previous peeking clone (slide 5 clone on left) centers it without navigating
    const items = [...container.children];
    const activeIdx = items.findIndex((item) => item.classList.contains('active'));
    const leftClone = items[activeIdx - 1];
    expect(leftClone.dataset.clone).to.equal('true');
    const cloneClick = pointerClick(leftClone);
    expect(cloneClick.defaultPrevented, 'first click on previous clone prevents navigation').to.be.true;
    await settleLayout();
    finishTransitions(block);
    container.dispatchEvent(new TransitionEvent('transitionend', { propertyName: 'transform' }));
    await settleLayout();
    const centeredSlide5 = block.querySelector('.elastic-carousel-item.active');
    expect(centeredSlide5.dataset.realIndex).to.equal('4');

    // 5. Clicking centered slide 5 now allows navigation
    const activeSlide5Click = pointerClick(centeredSlide5);
    expect(activeSlide5Click.navAllowed, 'click on centered slide 5 allows navigation').to.be.true;

    // 6. Keyboard focus still centers slides
    block.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    const slide3 = block.querySelector('.elastic-carousel-item[data-real-index="2"]:not([data-clone])');
    slide3.focus();
    await settleLayout();
    finishTransitions(block);
    await settleLayout();
    expect(block.querySelector('.elastic-carousel-item.active').dataset.realIndex).to.equal('2');
  });

  it('autoplays the active slide video and rewinds the previous video in carousel mode', async () => {
    await setViewport({ width: 1024, height: 800 });
    const block = await loadCarousel();
    const realSlides = [...block.querySelectorAll('.elastic-carousel-item:not([data-clone])')];
    const firstVideo = realSlides[0].querySelector('video');
    const secondVideo = realSlides[1].querySelector('video');
    const firstPause = sinon.spy(firstVideo, 'pause');
    const firstLoad = sinon.spy(firstVideo, 'load');
    const secondLoad = sinon.spy(secondVideo, 'load');
    const secondPlay = sinon.stub(secondVideo, 'play').resolves();
    Object.defineProperty(secondVideo, 'readyState', { configurable: true, value: 0 });
    Object.defineProperty(secondVideo, 'networkState', {
      configurable: true,
      value: HTMLMediaElement.NETWORK_NO_SOURCE,
    });

    block.querySelector('.elastic-carousel-next').click();
    await settleLayout();
    finishTransitions(block);
    await settleLayout();

    expect(firstPause.calledOnce).to.be.true;
    expect(firstLoad.called).to.be.false;
    expect(secondLoad.calledOnce, 'reloads a video stuck in NETWORK_NO_SOURCE before playing').to.be.true;
    expect(secondPlay.calledOnce).to.be.true;
    expect(secondVideo.muted).to.be.true;
  });

  it('rewinds desktop hover video back to frame 0 without calling video.load()', async () => {
    await setViewport({ width: 1440, height: 900 });
    const block = await loadCarousel();
    const clock = sinon.useFakeTimers({ shouldAdvanceTime: false });
    try {
      const firstSlide = block.querySelector('.elastic-carousel-item');
      const video = firstSlide.querySelector('video');
      sinon.stub(video, 'play').resolves();
      const pauseSpy = sinon.spy(video, 'pause');
      let currentTime = 0.05;
      Object.defineProperty(video, 'currentTime', {
        configurable: true,
        get: () => currentTime,
        set: (value) => { currentTime = value; },
      });

      firstSlide.dispatchEvent(new MouseEvent('mouseenter'));
      const loadSpy = sinon.spy(video, 'load');
      firstSlide.dispatchEvent(new MouseEvent('mouseleave'));
      clock.tick(250);

      expect(pauseSpy.calledOnce).to.be.true;
      expect(currentTime).to.equal(0);
      expect(loadSpy.called).to.be.false;
    } finally {
      clock.restore();
    }
  });

  it('switches cleanly between tablet carousel mode, desktop hover mode, and mobile carousel mode', async () => {
    await setViewport({ width: 1024, height: 800 });
    const block = await loadCarousel();
    expect(block.querySelectorAll('[data-clone="true"]').length).to.equal(6);
    expect(block.querySelector('.elastic-carousel-item.active')).to.exist;

    await setViewport({ width: 1280, height: 800 });
    await settleLayout();
    expect(block.querySelectorAll('[data-clone="true"]').length).to.equal(0);
    expect(block.querySelector('.elastic-carousel-item.active')).to.not.exist;
    expect(block.querySelector('.elastic-carousel-container').style.transform).to.equal('');

    await setViewport({ width: 375, height: 800 });
    await settleLayout();
    expect(block.querySelectorAll('[data-clone="true"]').length).to.equal(6);
    const active = block.querySelector('.elastic-carousel-item.active');
    expect(active).to.exist;
    expectMediaFourByThree(active);

    block.remove();
    await settleLayout();
  });

  describe('large touch device carousel mode', () => {
    let originalStyles;

    before(() => {
      originalStyles = styles.textContent;
      styles.textContent = originalStyles.replaceAll('(hover: none)', '(min-width: 0px)');
    });

    beforeEach(() => {
      const nativeMatchMedia = window.matchMedia.bind(window);
      sinon.stub(window, 'matchMedia').callsFake((query) => nativeMatchMedia(
        query === '(width < 1280px), (hover: none)' ? '(min-width: 0px)' : query,
      ));
    });

    after(() => {
      styles.textContent = originalStyles;
    });

    ['ltr', 'rtl'].forEach((direction) => {
      [1280, 1366].forEach((width) => {
        it(`uses the centered ${direction} 4:3 infinite carousel on large touch devices at ${width}px`, async () => {
          await setViewport({ width, height: 900 });
          document.documentElement.setAttribute('dir', direction);
          const block = await loadCarousel();
          const bounds = block.getBoundingClientRect();
          const active = block.querySelector('.elastic-carousel-item.active');
          expect(active).to.exist;
          expect((active.getBoundingClientRect().left + active.getBoundingClientRect().right) / 2)
            .to.be.closeTo((bounds.left + bounds.right) / 2, 2);
          expectMediaFourByThree(active);
          expect(getComputedStyle(block.querySelector('.elastic-carousel-controls')).display).to.equal('flex');
          window.dispatchEvent(new WheelEvent('wheel', { deltaY: 100 }));
          expect(block.classList.contains('disable-hover')).to.be.false;
          expect(document.documentElement.scrollWidth).to.be.at.most(window.innerWidth);
        });
      });
    });
  });
});
