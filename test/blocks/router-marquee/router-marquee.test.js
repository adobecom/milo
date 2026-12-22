import {
  readFile, sendMouse, sendKeys, resetMouse, setViewport, emulateMedia,
} from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { waitFor } from '../../helpers/waitfor.js';
import { getConfig, getFedsPlaceholderConfig } from '../../../libs/utils/utils.js';
import { mepMasStudioUrls } from '../../../libs/blocks/merch/mas-mep-utils.js';
import { watchForMasContent, unwatchForMasContent } from '../../../libs/features/mep/mep-next/mep-mas.js';

import init from '../../../libs/c2/blocks/router-marquee/router-marquee.js';

const AUTOPLAY_MS = 5000;
const FIRST_FRAME_FALLBACK_MS = 8000;

const mobileVp = (block) => block.querySelector('.rm-viewport[data-viewport="mobile"]');

// Serve an empty federal placeholder sheet so label lookups stay offline and keep the defaults.
const realFetch = window.fetch;
before(() => {
  window.fetch = (resource, options) => {
    if (String(resource).includes('/federal/globalnav/placeholders.json')) {
      return Promise.resolve(new Response('{"data":[]}', { headers: { 'Content-Type': 'application/json' } }));
    }
    return realFetch(resource, options);
  };
});
after(() => { window.fetch = realFetch; });

describe('Router Marquee', () => {
  describe('MEP inline MAS editing', () => {
    let originalMep;
    beforeEach(() => {
      originalMep = getConfig().mep;
      getConfig().mep = { ...originalMep, preview: true };
    });
    afterEach(() => {
      unwatchForMasContent();
      delete document.body.dataset.mepMasHighlight;
      getConfig().mep = originalMep;
      sinon.restore();
    });

    ['missing viewport', 'empty columns'].forEach((variant) => {
      it(`preserves Studio editing when inheriting ${variant}`, async () => {
        document.body.innerHTML = await readFile({ path: './mocks/nested-paragraphs.html' });
        const block = document.querySelector('.router-marquee');
        const original = block.querySelector('mas-field');
        const url = 'https://mas.adobe.com/studio.html#content-type=merch-card&query=router&field=prices';
        original.dataset.masBlock = 'inline';
        mepMasStudioUrls.set(original, url);
        if (variant === 'empty columns') {
          block.insertAdjacentHTML('beforeend', '<div><div>tablet-viewport</div></div><div><div></div><div></div></div>');
        }
        const openStub = sinon.stub(window, 'open');
        document.body.dataset.mepMasHighlight = 'true';
        watchForMasContent();
        init(block);

        ['mobile', 'tablet', 'desktop'].forEach((viewport) => {
          const field = block.querySelector(`.rm-viewport[data-viewport="${viewport}"] mas-field`);
          expect(field).to.exist;
          expect(mepMasStudioUrls.get(field)).to.equal(url);
          sinon.stub(field, 'getBoundingClientRect').returns({ top: 100, right: 400, height: 30 });
          field.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, clientX: 300, clientY: 90 }));
          expect(openStub.lastCall.args).to.deep.equal([url, '_blank', 'noopener,noreferrer']);
        });
        expect(openStub.callCount).to.equal(3);
      });
    });
  });

  it('separates adjacent inline MAS paragraphs with a space', async () => {
    const style = document.createElement('style');
    style.textContent = await readFile({ path: '../../../libs/c2/blocks/router-marquee/router-marquee.css' });
    document.head.append(style);
    try {
      document.body.innerHTML = '<div class="router-marquee"><mas-field><span data-role="mas-field-content"><p>A$9.99/mo</p><p>Terms apply.</p></span></mas-field></div>';
      const [first, second] = document.querySelectorAll('mas-field p');
      expect(getComputedStyle(first).display).to.equal('inline');
      expect(getComputedStyle(second).display).to.equal('inline');
      expect(getComputedStyle(first, '::before').content).to.equal('none');
      expect(getComputedStyle(second, '::before').content).to.equal('" "');
    } finally {
      style.remove();
    }
  });

  it('builds one viewport per breakpoint, cloning missing breakpoints', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.router-marquee');
    init(block);

    const viewports = block.querySelectorAll(':scope > .rm-viewport');
    expect(viewports.length).to.equal(3);
    const names = [...viewports].map((vp) => vp.dataset.viewport);
    expect(names).to.have.members(['mobile', 'tablet', 'desktop']);
    // each cloned viewport carries the same slide count
    viewports.forEach((vp) => {
      expect(vp.querySelectorAll('.rm-slide').length).to.equal(2);
    });
  });

  it('renders the controls region with sr hint, play/pause and a tablist of cards', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.router-marquee');
    init(block);

    const controls = mobileVp(block).querySelector('.rm-controls');
    expect(controls.querySelector('.rm-sr-hint')).to.exist;
    expect(controls.querySelector('.rm-pause-play')).to.exist;

    const cards = controls.querySelector('.rm-cards');
    expect(cards.getAttribute('role')).to.equal('tablist');
    expect(cards.querySelectorAll('.rm-card').length).to.equal(2);
    expect(cards.querySelector('.rm-card-reset')).to.exist;
  });

  it('decorates each slide with content, overlay and background regions', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.router-marquee');
    init(block);

    const slides = mobileVp(block).querySelectorAll('.rm-slide');
    expect(slides[0].classList.contains('is-active')).to.be.true;
    expect(slides[1].classList.contains('is-active')).to.be.false;

    slides.forEach((slide) => {
      expect(slide.getAttribute('role')).to.equal('tabpanel');
      expect(slide.getAttribute('aria-roledescription')).to.equal('slide');
      expect(slide.querySelector('.rm-overlay')).to.exist;
      expect(slide.querySelector('.rm-background')).to.exist;
      expect(slide.querySelector('.rm-content-wrapper > .rm-content')).to.exist;
    });
    // active slide exposed, inactive slide hidden/inert
    expect(slides[0].getAttribute('aria-hidden')).to.equal('false');
    expect(slides[1].getAttribute('aria-hidden')).to.equal('true');
    expect(slides[1].hasAttribute('inert')).to.be.true;
  });

  it('promotes the heading, eyebrow, body and ctas within the content', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.router-marquee');
    init(block);

    const content = mobileVp(block).querySelector('.rm-slide .rm-content');
    expect(content.querySelector('.rm-title').textContent.trim()).to.equal('Slide one title');
    expect(content.querySelector('.rm-eyebrow').textContent.trim()).to.equal('Eyebrow one');

    const body = content.querySelector('.rm-body');
    expect(body.textContent).to.contain('Body copy for slide one.');
    // the card icon/label paragraphs are lifted out of the body into the nav card
    expect(body.textContent).to.not.contain('Slide one');

    const ctas = content.querySelector('.rm-ctas');
    expect(ctas.classList.contains('action-area')).to.be.true;
    const primary = ctas.querySelector('.rm-cta-primary');
    expect(primary).to.exist;
    expect(primary.classList.contains('con-button')).to.be.true;
  });

  it('builds nav cards with federated icon, label, aria-label and href', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.router-marquee');
    init(block);

    const cards = mobileVp(block).querySelectorAll('.rm-card');
    const first = cards[0];
    expect(first.getAttribute('role')).to.equal('tab');
    expect(first.classList.contains('is-active')).to.be.true;
    expect(first.getAttribute('aria-selected')).to.equal('true');
    expect(first.getAttribute('href')).to.equal('https://www.adobe.com/slide-one');
    expect(first.getAttribute('aria-label')).to.equal('Eyebrow one, Slide one');

    expect(first.querySelector('.rm-card-icon').getAttribute('src')).to.equal('https://main--federal--adobecom.aem.page/federal/icons/card-one.svg');
    expect(first.querySelector('.rm-card-label').textContent.trim()).to.equal('Slide one');

    expect(cards[1].classList.contains('is-active')).to.be.false;
    expect(cards[1].getAttribute('aria-selected')).to.equal('false');
  });

  it('sets analytics attributes on the block, active slides and cards', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.router-marquee');
    init(block);

    expect(block.getAttribute('data-block-daa-lh')).to.equal('true');

    // analytics are wired for the active viewport; find the one that got them
    const analyticsVp = [...block.querySelectorAll('.rm-viewport')]
      .find((vp) => vp.querySelector('.rm-slide[daa-lh]'));
    expect(analyticsVp).to.exist;

    const slides = analyticsVp.querySelectorAll('.rm-slide');
    expect(slides[0].getAttribute('daa-lh')).to.equal('b1|rm-slide');
    expect(slides[1].getAttribute('daa-lh')).to.equal('b2|rm-slide');

    // the analytics label is derived from each slide's .rm-title text
    const cards = analyticsVp.querySelectorAll('.rm-card');
    expect(cards[0].getAttribute('daa-ll')).to.equal('rm-nav-1--Slide one title');
    expect(cards[1].getAttribute('daa-ll')).to.equal('rm-nav-2--Slide two title');
  });

  it('does not statically import late-loaded modules on the render path', async () => {
    const src = await (await fetch('/libs/c2/blocks/router-marquee/router-marquee.js')).text();
    expect(src).to.not.include('martech/attributes.js');
    expect(src).to.not.match(/^import .*utils\/action\.js/m);
  });

  it('renders before analytics is ready and fires the first slide impression once', async () => {
    /* eslint-disable no-underscore-dangle */
    const originalSatellite = window._satellite;
    delete window._satellite;
    const observers = new Map();
    sinon.stub(window, 'IntersectionObserver').callsFake((cb) => ({ observe: (t) => observers.set(t, cb) }));
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.router-marquee');
    try {
      init(block);
      const slide = block.querySelector('.rm-slide[daa-lh].is-active');
      expect(slide.querySelector('.rm-title').textContent).to.equal('Slide one title');

      // slide is seen before daa-lh and Launch exist; a repeat must not duplicate the event
      observers.get(slide)([{ target: slide, isIntersecting: true }]);
      block.closest('.section').setAttribute('daa-lh', 's1');
      await Promise.resolve();
      window._satellite = { track: sinon.spy() };
      window.dispatchEvent(new Event('alloy_sendEvent'));
      observers.get(slide)([{ target: slide, isIntersecting: true }]);

      const { track } = window._satellite;
      const { eventInfo } = track.firstCall.args[1].data._adobe_corpnew.digitalData.primaryEvent;
      expect(track.calledOnce).to.be.true;
      expect(eventInfo.eventName).to.equal('auto-slideseen-1--Slide one title|s1|b1');
    } finally {
      sinon.restore();
      window._satellite = originalSatellite;
    }
  });

  it('defers every slide video so none is eager-fetched', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/video.html' });
    const block = document.querySelector('.router-marquee');
    init(block);

    // Assert synchronously after init: the mock video URLs are non-loadable, so an
    // async `error` would kick autoplay and load slide[1]'s video. Do not add awaits
    // before these assertions without stubbing play()/requestVideoFrameCallback.
    // second slide is never the active slide, so its video stays fully deferred
    const slide = mobileVp(block).querySelectorAll('.rm-slide')[1];
    const video = slide.querySelector('video');
    expect(video).to.exist;
    // the .video-container wrapper (and its pause/play controls) is unwrapped
    expect(slide.querySelector('.video-container')).to.not.exist;
    expect(slide.querySelector('.pause-play-wrapper')).to.not.exist;
    expect(video.parentElement.classList.contains('rm-background')).to.be.true;

    // nothing that would trigger a network fetch is left on the element
    expect(video.preload).to.equal('none');
    expect(video.hasAttribute('autoplay')).to.be.false;
    expect(video.getAttribute('src')).to.equal(null);
    expect(video.querySelector('source')).to.not.exist;
    // the real source is stashed for loadVideo to restore later
    expect(video.dataset.lazySrc).to.equal('https://www.adobe.com/hero-two.mp4');
    // autoplay-safe attributes are still applied
    expect(video.muted).to.be.true;
    expect(video.hasAttribute('playsinline')).to.be.true;
    expect(video.hasAttribute('loop')).to.be.true;
  });

  it('loads exactly the active viewport hero video, restoring source and poster', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/video.html' });
    const block = document.querySelector('.router-marquee');
    init(block);

    // Assert synchronously (see note above): an awaited video `error` would kick
    // autoplay and preload a second video, making loaded.length 2.
    // loadViewportVideos promotes only the active viewport's active-slide video
    const loaded = [...block.querySelectorAll('video')].filter((v) => v.dataset.loaded === 'true');
    expect(loaded.length).to.equal(1);

    const video = loaded[0];
    expect(video.preload).to.equal('auto');
    // the stashed source is re-appended and the deferred poster is promoted
    const source = video.querySelector('source');
    expect(source).to.exist;
    expect(source.getAttribute('src')).to.equal('https://www.adobe.com/hero-one.mp4');
    expect(video.getAttribute('poster')).to.equal('https://www.adobe.com/hero-one-poster.jpg');
    // the poster is mirrored as a background to cover Firefox's poster-to-video gap
    expect(video.style.backgroundImage).to.equal('url("https://www.adobe.com/hero-one-poster.jpg")');
    // it belongs to the first (active) slide
    expect(video.closest('.rm-slide').classList.contains('is-active')).to.be.true;
  });

  it('leaves paragraphs rendered inside a mas-field where they are', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/nested-paragraphs.html' });
    const block = document.querySelector('.router-marquee');
    // mas-field resolves before the block decorates and writes its own paragraphs
    document.querySelector('mas-field [data-role="mas-field-content"]').innerHTML = '<p>A$9.99/mo</p><p>Terms apply.</p>';
    init(block);

    const body = mobileVp(block).querySelector('.rm-slide .rm-body');
    expect(body.querySelectorAll(':scope > p').length).to.equal(1);
    expect(body.querySelectorAll('mas-field p').length).to.equal(2);
    expect(body.textContent.match(/A\$9\.99\/mo/g).length).to.equal(1);
  });

  it('resets to the first slide via the reset button, and is a no-op once there', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.router-marquee');
    // Force a true desktop context: nav-card hover is only wired on the active
    // viewport, and on a narrow-but-hoverable window handleDesktopSmallVp swaps the
    // reset button out for the next arrow, so the reset path would never be reachable.
    const realMatchMedia = window.matchMedia.bind(window);
    const forced = {
      '(width >= 1280px)': true,
      '(min-width: 1280px)': true,
      '(hover: none)': false,
      '(prefers-reduced-motion: reduce)': false,
    };
    window.matchMedia = (q) => {
      if (!(q in forced)) return realMatchMedia(q);
      return { matches: forced[q], addEventListener() {}, removeEventListener() {} };
    };

    try {
      init(block);

      const vp = block.querySelector('.rm-viewport[data-viewport="desktop"]');
      const slides = vp.querySelectorAll('.rm-slide');
      const cards = vp.querySelectorAll('.rm-card');
      const resetBtn = vp.querySelector('.rm-card-reset');
      expect(resetBtn).to.exist;

      // hovering the second card is how nav-card navigation moves the active slide
      cards[1].dispatchEvent(new Event('mouseenter'));
      expect(slides[1].classList.contains('is-active')).to.be.true;

      resetBtn.click();
      expect(slides[0].classList.contains('is-active')).to.be.true;
      expect(cards[0].getAttribute('aria-selected')).to.equal('true');

      // clicking reset while already on the first slide is a no-op (early return)
      resetBtn.click();
      expect(slides[0].classList.contains('is-active')).to.be.true;
    } finally {
      window.matchMedia = realMatchMedia;
    }
  });

  it('re-runs dynamic layout updates when merch.js signals a promo slide resolved', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/promo.html' });
    const block = document.querySelector('.router-marquee');
    const rafSpy = sinon.spy(window, 'requestAnimationFrame');
    init(block);
    const callsAfterInit = rafSpy.callCount;

    block.dispatchEvent(new CustomEvent('mas:ready'));
    expect(rafSpy.callCount).to.equal(callsAfterInit + 1);

    rafSpy.restore();
  });

  it('ignores a slide observer firing after a smaller block re-initialized analytics', async () => {
    const callbacks = [];
    const RealIO = window.IntersectionObserver;
    window.IntersectionObserver = function StubIO(cb) {
      callbacks.push(cb);
      return { observe() {}, disconnect() {} };
    };
    try {
      document.body.innerHTML = await readFile({ path: './mocks/default.html' });
      const first = document.querySelector('.router-marquee');
      init(first);
      const [, secondSlideCb] = callbacks;
      const target = first.querySelectorAll('.rm-slide .rm-title')[1];
      // a later block with a single slide replaces the analytics for the same viewport
      document.body.innerHTML = await readFile({ path: './mocks/default.html' });
      const second = document.querySelector('.router-marquee');
      second.querySelectorAll(':scope > div')[2].remove();
      init(second);
      expect(() => secondSlideCb([{ target, isIntersecting: true }])).to.not.throw();
    } finally {
      window.IntersectionObserver = RealIO;
    }
  });

  it('reorders slides based on the starting-marquee section metadata', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/reorder.html' });
    const block = document.querySelector('.router-marquee');
    init(block);

    const slides = mobileVp(block).querySelectorAll('.rm-slide');
    // starting-marquee=2 promotes the second authored slide to the front
    expect(slides[0].querySelector('.rm-title').textContent.trim()).to.equal('Slide two title');
    expect(slides[1].querySelector('.rm-title').textContent.trim()).to.equal('Slide one title');
  });
});

/** Stands in for MAS rendering a late field into its content span and announcing it. */
const resolveLate = (masField, html) => {
  masField.querySelector('[data-role="mas-field-content"]').innerHTML = html;
  masField.dispatchEvent(new CustomEvent('mas:ready', { bubbles: true }));
};

/** Stands in for merch.js' watchMasFieldCtas hoisting a late CTA's link out of its field. */
const hoistLateCta = (masField, html) => {
  const template = document.createElement('template');
  template.innerHTML = html;
  masField.replaceWith(...template.content.childNodes);
};

const flushMutations = () => new Promise((resolve) => { setTimeout(resolve); });
const afterFrame = () => new Promise((resolve) => { requestAnimationFrame(() => resolve()); });
const RETRY_DELAY_MS = 5000;

describe('router-marquee with MAS fields still loading at decoration', () => {
  let block;

  beforeEach(async () => {
    document.body.innerHTML = await readFile({ path: './mocks/pending-fields.html' });
    block = document.querySelector('.router-marquee');
  });

  it('keeps a pending card label field connected inside the card, in every viewport', () => {
    init(block);
    block.querySelectorAll('.rm-viewport').forEach((vp) => {
      const [first, second] = vp.querySelectorAll('.rm-card');
      expect(first.querySelector('.rm-card-label > mas-field[field="callout"]')?.isConnected).to.be.true;
      expect(first.querySelector('.rm-card-label').textContent.trim()).to.equal('');
      // a plain-text label still takes the copy-the-text path
      expect(second.querySelector('.rm-card-label mas-field')).to.not.exist;
      expect(second.querySelector('.rm-card-label').textContent).to.equal('Adobe for Business');
      expect(second.getAttribute('href')).to.equal('https://business.adobe.com');
    });
  });

  it('fills the card label, aria-label and icon alt when its fields resolve late', async () => {
    init(block);
    const vp = mobileVp(block);
    const card = vp.querySelector('.rm-card');
    resolveLate(vp.querySelector('.rm-slide .rm-eyebrow mas-field'), 'Creative Cloud');
    resolveLate(card.querySelector('mas-field[field="callout"]'), 'Creativity and design');
    await afterFrame();

    expect(card.querySelector('.rm-card-label').textContent.trim()).to.equal('Creativity and design');
    expect(card.getAttribute('aria-label')).to.equal('Creative Cloud, Creativity and design');
    expect(card.querySelector('.rm-card-icon').getAttribute('alt')).to.equal('Creativity and design');
  });

  it('fills a card that falls back to the slide title once the title resolves late', async () => {
    // no authored card label: the icon paragraph is the slide's last
    block.querySelector('p:has(mas-field[field="callout"])').remove();
    init(block);
    const vp = mobileVp(block);
    const card = vp.querySelector('.rm-card');
    expect(card.querySelector('.rm-card-label').textContent).to.equal('Slide 1');

    resolveLate(vp.querySelector('.rm-slide .rm-title mas-field'), 'Create at the highest level.');
    await afterFrame();
    expect(card.querySelector('.rm-card-label').textContent).to.equal('Create at the highest level.');
    expect(card.getAttribute('aria-label')).to.equal('Create at the highest level.');
    expect(card.querySelector('.rm-card-icon').getAttribute('alt')).to.equal('Create at the highest level.');
  });

  it('takes the card link from a late label link, without nesting it', async () => {
    init(block);
    const card = mobileVp(block).querySelector('.rm-card');
    resolveLate(card.querySelector('mas-field[field="callout"]'), '<a href="/design">Creativity</a> and design');
    await afterFrame();

    expect(card.querySelector('a')).to.not.exist;
    expect(card.getAttribute('href')).to.equal('/design');
    expect(card.querySelector('.rm-card-label').textContent.trim()).to.equal('Creativity and design');
  });

  it('keeps both CTAs when a primary and a secondary field share one <em>', async () => {
    const field = (name) => `<mas-field field="${name}"><aem-fragment fragment="frag-one"></aem-fragment><span data-role="mas-field-content"></span></mas-field>`;
    block.querySelector('p:has(> em)').innerHTML = `<em><strong>${field('ctas[buy]')}</strong> ${field('ctas[learn]')}</em>`;
    init(block);
    const ctas = mobileVp(block).querySelector('.rm-slide .rm-ctas');

    hoistLateCta(ctas.querySelector('mas-field[field="ctas[learn]"]'), '<a href="https://www.adobe.com/learn">Learn more</a>');
    await flushMutations();
    hoistLateCta(ctas.querySelector('mas-field[field="ctas[buy]"]'), '<a href="https://www.adobe.com/buy">Buy now</a>');
    await flushMutations();

    // same as when both resolve before decoration: primary first, then secondary
    const [primary, secondary] = ctas.children;
    expect(ctas.children.length).to.equal(2);
    expect(primary.matches('a.con-button.rm-cta-primary.fill.outline')).to.be.true;
    expect(primary.textContent).to.equal('Buy now');
    expect(secondary.matches('a.con-button.outline:not(.rm-cta-primary)')).to.be.true;
    expect(secondary.textContent).to.equal('Learn more');
  });

  it('updates the analytics label once a pending title resolves', async () => {
    init(block);
    const vp = [...block.querySelectorAll('.rm-viewport')].find((v) => v.querySelector('.rm-slide[daa-lh]'));
    // the 20-char cut ends on a space; normalized like martech's block-analytics pass does
    resolveLate(vp.querySelector('.rm-slide .rm-title mas-field'), 'All the best models, all in one place.');
    await afterFrame();
    expect(vp.querySelector('.rm-card').getAttribute('daa-ll')).to.equal('rm-nav-1--All the best models');
  });

  it('re-measures the layout once per frame when fields resolve late', () => {
    const rafSpy = sinon.spy(window, 'requestAnimationFrame');
    try {
      init(block);
      const callsAfterInit = rafSpy.callCount;
      const vp = mobileVp(block);
      resolveLate(vp.querySelector('.rm-slide .rm-title mas-field'), 'Title');
      resolveLate(vp.querySelector('.rm-slide .rm-body mas-field'), 'Body');
      expect(rafSpy.callCount).to.equal(callsAfterInit + 1);
    } finally {
      rafSpy.restore();
    }
  });

  describe('retrying failed fields', () => {
    let clock;

    const failAll = (fragments) => fragments.forEach((f) => {
      f.dispatchEvent(new CustomEvent('aem:error', { bubbles: true }));
    });

    beforeEach(() => {
      clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      init(block);
    });

    afterEach(() => {
      clock.restore();
    });

    const fragmentsOf = (id, refresh) => [...block.querySelectorAll(`aem-fragment[fragment="${id}"]`)]
      .map((f) => { f.refresh = refresh(); return f; });

    it('refetches one field per fragment after a delay, then the rest from cache', async () => {
      let resolveRetry;
      const one = fragmentsOf('frag-one', () => sinon.stub().resolves(true));
      one[0].refresh = sinon.stub().returns(new Promise((r) => { resolveRetry = r; }));
      const two = fragmentsOf('frag-two', () => sinon.stub().resolves(true));
      failAll([...one, ...two]);

      expect(one[0].refresh.called).to.be.false;
      clock.tick(RETRY_DELAY_MS);
      expect(one[0].refresh.calledOnceWith(false)).to.be.true;
      expect(two[0].refresh.calledOnce).to.be.true;
      one.slice(1).forEach((f) => expect(f.refresh.called).to.be.false);

      resolveRetry(true);
      await Promise.resolve();
      await Promise.resolve();
      one.slice(1).forEach((f) => expect(f.refresh.calledOnceWith(false)).to.be.true);

      // a field of an already-recovered fragment that fails later refreshes from cache too
      one[1].refresh.resetHistory();
      failAll([one[1]]);
      await Promise.resolve();
      expect(one[1].refresh.calledOnce).to.be.true;
    });

    it('gives up on a fragment whose single retry fails', async () => {
      const one = fragmentsOf('frag-one', () => sinon.stub().resolves(false));
      failAll(one);
      clock.tick(RETRY_DELAY_MS);
      await Promise.resolve();
      await Promise.resolve();

      failAll(one);
      clock.tick(RETRY_DELAY_MS * 2);
      const calls = one.reduce((sum, f) => sum + f.refresh.callCount, 0);
      expect(calls).to.equal(1);
    });
  });
});

const slideHtml = (title) => `
  <div>
    <div>
      <h1>${title}</h1>
      <p><a class="merch" href="https://mas.adobe.com/studio.html#field=promo">promo</a></p>
      <p><em><strong><a href="/cta">CTA</a></strong></em></p>
    </div>
    <div><p>background</p></div>
  </div>`;

const buildBlock = (rows, variant = '') => {
  const section = document.createElement('div');
  section.className = 'section';
  section.setAttribute('daa-lh', 'section');
  section.innerHTML = `<div class="router-marquee ${variant}">
    <div><div>mobile</div></div>
    ${rows}
  </div>`;
  document.body.append(section);
  return section.querySelector('.router-marquee');
};

/** Stands in for merch.js upgrading the authored `a.merch` into a resolved mas-field. */
const resolveField = (slide, { promo }) => {
  const link = slide.querySelector('a.merch');
  const masField = document.createElement('mas-field');
  const content = document.createElement('div');
  content.setAttribute('data-role', 'mas-field-content');
  if (promo) content.setAttribute('data-promotion-project', 'black-friday');
  masField.append(content);
  link.replaceWith(masField);
  masField.dispatchEvent(new CustomEvent('mas:ready', { bubbles: true }));
};

const viewports = (block) => [...block.querySelectorAll('.rm-viewport')];
const pendingSlide = (vp) => vp.querySelector('.rm-slide.promo-placeholder:not(.promo-resolved)');
const nextFrame = () => new Promise((resolve) => { requestAnimationFrame(resolve); });
const createResponsiveFrame = async (
  width,
  { height = 1000, c2Styles = false, beforeRouter } = {},
) => {
  const frame = document.createElement('iframe');
  frame.style.cssText = `width:${width}px;height:${height}px;border:0`;
  frame.srcdoc = '<!doctype html><html><head></head><body></body></html>';
  const loaded = new Promise((resolve) => {
    frame.addEventListener('load', resolve, { once: true });
  });
  document.body.append(frame);
  await loaded;
  const { contentDocument } = frame;
  contentDocument.documentElement.style.margin = '0';
  contentDocument.body.style.cssText = 'margin:0;width:100%;';
  if (c2Styles) {
    const c2Style = contentDocument.createElement('style');
    c2Style.textContent = await readFile({ path: '../../../libs/c2/styles/styles.css' });
    contentDocument.head.append(c2Style);
  }
  const style = contentDocument.createElement('style');
  style.textContent = await readFile({ path: '../../../libs/c2/blocks/router-marquee/router-marquee.css' });
  contentDocument.head.append(style);
  await beforeRouter?.(frame);
  const moduleScript = contentDocument.createElement('script');
  moduleScript.type = 'module';
  moduleScript.textContent = "import init from '/libs/c2/blocks/router-marquee/"
    + "router-marquee.js'; window.initRouterMarquee = init;";
  contentDocument.body.append(moduleScript);
  await waitFor(() => typeof frame.contentWindow.initRouterMarquee === 'function');
  return frame;
};
const responsiveSlides = (count, video = false) => Array.from({ length: count }, (_, index) => `
  <div>
    <div>
      <p>Product ${index + 1}</p>
      <h2>A long product headline that wraps inside the available viewport width ${index + 1}</h2>
      <p>Supporting body copy for a narrow screen.</p>
      <p><img src="/federal/icons/card-${index + 1}.svg" alt=""></p>
      <p><a href="/product-${index + 1}">Product ${index + 1}</a></p>
    </div>
    <div>
      ${video ? `<div class="foreground-media"><video controls style="width:280px;height:158px" src="/media/product-${index + 1}.mp4"></video></div>` : ''}
      <picture><img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" alt=""></picture>
    </div>
  </div>`).join('');
const responsiveBlock = (doc, count, { classes = '', video = false } = {}) => {
  const section = doc.createElement('div');
  section.className = 'section';
  const block = doc.createElement('div');
  block.className = `router-marquee ${classes}`;
  block.innerHTML = `<div><div>mobile-viewport</div></div>${responsiveSlides(count, video)}`;
  section.append(block);
  doc.body.append(section);
  return { section, block };
};
const initializedViewport = (block) => viewports(block).find((vp) => vp.querySelector('.rm-slide[daa-lh]'));
const fillRunning = (vp, index) => vp.querySelectorAll('.rm-card-progress-bar')[index]
  .style.transition.includes(`${AUTOPLAY_MS}ms`);

const withNativeRouter = async (options, run) => {
  const { direction = 'ltr', reducedMotion = true, beforeRouter, width = 1280 } = options;
  const originalViewport = { width: window.innerWidth, height: window.innerHeight };
  const originalMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let frame;
  try {
    await setViewport({ width, height: 720 });
    await emulateMedia({ reducedMotion: reducedMotion ? 'reduce' : 'no-preference' });
    await resetMouse();
    frame = await createResponsiveFrame(width, { height: 720, c2Styles: true, beforeRouter });
    frame.style.cssText += ';position:fixed;left:0;top:0';
    const { contentWindow: win, contentDocument: doc } = frame;
    doc.documentElement.dir = direction;
    const lead = doc.createElement('div');
    lead.style.height = '2000px';
    doc.body.append(lead);
    const { section, block } = responsiveBlock(doc, 5, { classes: 'show-cta' });
    block.querySelectorAll('p > img').forEach((icon, index) => {
      const cta = doc.createElement('p');
      cta.innerHTML = `<em><strong><a href="/buy-${index + 1}">Buy</a></strong></em>`;
      icon.parentElement.before(cta);
    });
    const tail = doc.createElement('div');
    tail.style.height = '3000px';
    doc.body.append(tail);
    win.initRouterMarquee(block);
    const settle = () => new Promise((resolve) => {
      win.requestAnimationFrame(() => win.requestAnimationFrame(resolve));
    });
    await settle();
    const viewport = initializedViewport(block);
    const strip = viewport.querySelector('.rm-cards');
    const cards = [...strip.querySelectorAll('.rm-card')];
    const next = viewport.querySelector('.rm-arrow-next');
    const center = (element) => {
      const rect = element.getBoundingClientRect();
      // Next moves the active card to the row start, so earlier cards may be partly visible.
      const bounds = element.closest('.rm-cards')?.getBoundingClientRect();
      const left = Math.max(rect.left, bounds?.left ?? rect.left, 0);
      const right = Math.min(rect.right, bounds?.right ?? rect.right, win.innerWidth);
      return [Math.round((left + right) / 2), Math.round(rect.top + rect.height / 2)];
    };
    const selected = () => cards.findIndex((card) => card.getAttribute('aria-selected') === 'true');
    const click = (element) => sendMouse({ type: 'click', position: center(element), button: 'left' });
    await run({
      frame,
      win,
      doc,
      section,
      block,
      viewport,
      strip,
      cards,
      next,
      settle,
      center,
      selected,
      click,
    });
  } finally {
    frame?.remove();
    await resetMouse();
    await emulateMedia({ reducedMotion: originalMotion ? 'reduce' : 'no-preference' });
    await setViewport(originalViewport);
  }
};

const recordNativeScroll = (doc, selected) => {
  const events = [];
  ['keydown', 'focusin', 'mousemove', 'mouseenter', 'mouseout', 'scroll', 'scrollend'].forEach((type) => {
    doc.addEventListener(type, (event) => {
      if (type === 'mouseenter' && !event.target.matches?.('.rm-card')) return;
      if (type === 'mouseout' && event.relatedTarget) return;
      events.push({
        type,
        key: event.key,
        trusted: event.isTrusted,
        target: event.target.nodeName,
        screenX: event.screenX,
        screenY: event.screenY,
        movementX: event.movementX,
        movementY: event.movementY,
        y: doc.defaultView.scrollY,
        selected: selected(),
      });
      if (type === 'keydown') {
        doc.defaultView.requestAnimationFrame(() => {
          events.push({ type: 'key-render', y: doc.defaultView.scrollY });
          doc.defaultView.requestAnimationFrame(() => {
            events.push({ type: 'after-key-render', y: doc.defaultView.scrollY });
          });
        });
      }
    }, true);
  });
  return events;
};

describe('router-marquee approved authoring options', () => {
  it('keeps touch controls working and pointing correctly when hover becomes available', async function touchControls() {
    this.timeout(15000);
    for (const width of [375, 768]) {
      for (const direction of ['ltr', 'rtl']) {
        let touch = true;
        const frame = await createResponsiveFrame(width, {
          c2Styles: true,
          beforeRouter: ({ contentWindow: win }) => {
            const matchMedia = win.matchMedia.bind(win);
            win.matchMedia = (query) => {
              if (query === '(hover: none)') return { matches: touch };
              if (query === '(prefers-reduced-motion: reduce)') return { matches: true };
              return matchMedia(query);
            };
          },
        });
        try {
          const { contentDocument: doc, contentWindow: win } = frame;
          doc.documentElement.dir = direction;
          const { block } = responsiveBlock(doc, 3);
          win.initRouterMarquee(block);
          const viewport = initializedViewport(block);
          const previous = viewport.querySelector('.rm-arrow-prev');
          const next = viewport.querySelector('.rm-arrow-next');
          const selected = () => viewport.querySelector('.rm-card[aria-selected="true"]').textContent;
          expect(win.getComputedStyle(previous).display).to.equal('flex');
          expect(win.getComputedStyle(next).display).to.equal('flex');
          expect(win.getComputedStyle(viewport.querySelector('.rm-card-reset')).display).to.equal('none');
          touch = false;
          expect(win.matchMedia('(hover: hover)').matches).to.be.true;
          const transform = (button) => new win.DOMMatrix(
            win.getComputedStyle(button.querySelector('svg')).transform,
          ).a;
          expect(transform(previous)).to.equal(direction === 'rtl' ? 1 : -1);
          expect(transform(next)).to.equal(direction === 'rtl' ? -1 : 1);
          next.click();
          expect(selected()).to.include('Product 2');
          previous.click();
          expect(selected()).to.include('Product 1');
        } finally {
          frame.remove();
        }
      }
    }
  });

  it('hides touch arrows for a single available slide and restores them when a promo resolves', async function singleSlideControls() {
    this.timeout(15000);
    for (const width of [375, 768]) {
      for (const pendingPromo of [false, true]) {
        const frame = await createResponsiveFrame(width, {
          c2Styles: true,
          beforeRouter: ({ contentWindow: win }) => {
            const matchMedia = win.matchMedia.bind(win);
            win.matchMedia = (query) => (['(hover: none)', '(prefers-reduced-motion: reduce)'].includes(query)
              ? { matches: true }
              : matchMedia(query));
          },
        });
        try {
          const { contentDocument: doc, contentWindow: win } = frame;
          const { block } = responsiveBlock(doc, pendingPromo ? 2 : 1, { classes: pendingPromo ? 'promo-placeholder-slide-2' : '' });
          win.initRouterMarquee(block);
          const viewport = initializedViewport(block);
          const arrows = [...viewport.querySelectorAll('.rm-arrow')];
          arrows.forEach((arrow) => expect(win.getComputedStyle(arrow).display).to.equal('none'));
          await new Promise((resolve) => {
            win.requestAnimationFrame(() => win.requestAnimationFrame(resolve));
          });
          arrows.forEach((arrow) => expect(win.getComputedStyle(arrow).display).to.equal('none'));
          if (pendingPromo) {
            block.querySelectorAll('.promo-placeholder').forEach((el) => el.classList.add('promo-resolved'));
            block.dispatchEvent(new win.CustomEvent('mas:ready', { bubbles: true }));
            await waitFor(() => arrows.every((arrow) => win.getComputedStyle(arrow).display === 'flex'));
            viewport.querySelector('.rm-arrow-next').click();
            expect(viewport.querySelector('.rm-card.is-active').textContent).to.include('Product 2');
            viewport.querySelector('.rm-arrow-prev').click();
            expect(viewport.querySelector('.rm-card.is-active').textContent).to.include('Product 1');
          }
        } finally {
          frame.remove();
        }
      }
    }
  });

  it('realigns the selected card after resizing within the same breakpoint', async () => {
    for (const direction of ['ltr', 'rtl']) {
      const frame = await createResponsiveFrame(1250, {
        c2Styles: true,
        beforeRouter: ({ contentWindow: win }) => {
          const matchMedia = win.matchMedia.bind(win);
          win.matchMedia = (query) => (query === '(prefers-reduced-motion: reduce)'
            ? { matches: true }
            : matchMedia(query));
        },
      });
      try {
        const { contentDocument: doc, contentWindow: win } = frame;
        doc.documentElement.dir = direction;
        const { block } = responsiveBlock(doc, 6);
        win.initRouterMarquee(block);
        const viewport = initializedViewport(block);
        const strip = viewport.querySelector('.rm-cards');
        const next = viewport.querySelector('.rm-arrow-next');
        for (let index = 0; index < 3; index += 1) next.click();
        expect(viewport.querySelector('.rm-card.is-active').textContent).to.include('Product 4');
        expect(strip.scrollLeft).to.equal(0);

        frame.style.width = '1000px';
        await waitFor(() => {
          const rect = viewport.querySelector('.rm-card.is-active').getBoundingClientRect();
          const bounds = strip.getBoundingClientRect();
          const style = win.getComputedStyle(strip);
          const edge = direction === 'rtl'
            ? bounds.left + parseFloat(style.paddingLeft)
            : bounds.right - parseFloat(style.paddingRight);
          return win.innerWidth === 1000
            && Math.abs((direction === 'rtl' ? rect.left : rect.right) - edge) <= 1;
        });
        expect(initializedViewport(block)).to.equal(viewport);
        expect(viewport.querySelector('.rm-card.is-active').textContent).to.include('Product 4');
        expect(Math.abs(strip.scrollLeft)).to.be.greaterThan(0);
      } finally {
        frame.remove();
      }
    }
  });

  it('keeps the active card visible when swiping on mobile and tablet', async function mobileSwipeCards() {
    this.timeout(15000);
    for (const width of [320, 375, 430, 1024]) {
      for (const direction of ['ltr', 'rtl']) {
        const frame = await createResponsiveFrame(width, { c2Styles: true });
        try {
          const { contentDocument: doc, contentWindow: win } = frame;
          doc.documentElement.dir = direction;
          const matchMedia = win.matchMedia.bind(win);
          win.matchMedia = (query) => (query === '(prefers-reduced-motion: reduce)'
            ? { matches: true, addEventListener() {}, removeEventListener() {} }
            : matchMedia(query));
          const { block } = responsiveBlock(doc, 4);
          win.initRouterMarquee(block);
          const viewport = initializedViewport(block);
          const strip = viewport.querySelector('.rm-cards');
          const cards = [...strip.querySelectorAll('.rm-card')];
          const settle = () => new Promise((resolve) => {
            win.requestAnimationFrame(() => win.requestAnimationFrame(resolve));
          });
          const assertActiveVisible = () => {
            const bounds = strip.getBoundingClientRect();
            const visible = (card) => {
              const { left, right } = card.getBoundingClientRect();
              return Math.max(0, Math.min(right, bounds.right) - Math.max(left, bounds.left));
            };
            const active = cards.findIndex((card) => card.classList.contains('is-active'));
            const label = `${width}px ${direction}`;
            expect(visible(cards[active]), label).to.be.at.least(cards[active].offsetWidth - 1);
            if (active > 0 && active === cards.length - 1) {
              const style = win.getComputedStyle(strip);
              const rect = cards[active].getBoundingClientRect();
              const edge = direction === 'rtl'
                ? bounds.left + parseFloat(style.paddingLeft)
                : bounds.right - parseFloat(style.paddingRight);
              expect(direction === 'rtl' ? rect.left : rect.right, label).to.be.closeTo(edge, 1);
            }
          };
          const swipe = (start, end, onStrip) => {
            ['touchstart', 'touchend'].forEach((type, i) => {
              const event = new win.Event(type, { bubbles: true });
              Object.defineProperty(event, 'changedTouches', { value: [{ clientX: i ? end : start, clientY: 100 }] });
              (onStrip ? strip : viewport.querySelector('.rm-slide.is-active')).dispatchEvent(event);
            });
          };
          await settle();
          if (width < 768) expect(win.getComputedStyle(strip).touchAction).to.equal('pan-y');
          const first = cards[0].getBoundingClientRect();
          const bounds = strip.getBoundingClientRect();
          const style = win.getComputedStyle(strip);
          const rowStart = direction === 'rtl'
            ? bounds.right - parseFloat(style.paddingRight)
            : bounds.left + parseFloat(style.paddingLeft);
          expect(direction === 'rtl' ? first.right : first.left).to.be.closeTo(rowStart, 1);
          if (width < 768) {
            const second = cards[1].getBoundingClientRect();
            const visible = Math.max(
              0,
              Math.min(second.right, bounds.right) - Math.max(second.left, bounds.left),
            );
            expect(visible).to.be.greaterThan(0).and.lessThan(cards[1].offsetWidth);
          }
          assertActiveVisible();
          for (const [start, end, selected, onStrip] of [
            [300, 100, 1, true], [300, 100, 2, true], [300, 100, 3, false],
            [100, 300, 2, true], [100, 300, 1, false],
          ]) {
            swipe(start, end, onStrip);
            await settle();
            expect(cards.findIndex((card) => card.classList.contains('is-active'))).to.equal(selected);
            assertActiveVisible();
          }
        } finally {
          frame.remove();
        }
      }
    }
  });

  it('reserves 80px above mobile content and 24px extra for top media', async () => {
    const frame = await createResponsiveFrame(375, { c2Styles: true });
    try {
      for (const classes of ['', 'media-bottom']) {
        const { block } = responsiveBlock(frame.contentDocument, 1, { classes, video: true });
        frame.contentWindow.initRouterMarquee(block);
        const slide = mobileVp(block).querySelector('.rm-slide.is-active');
        const wrapper = slide.querySelector('.rm-content-wrapper');
        const foreground = slide.querySelector('.rm-foreground');
        const media = foreground.getBoundingClientRect();
        const content = slide.querySelector('.rm-content').getBoundingClientRect();
        expect(frame.contentWindow.getComputedStyle(wrapper).paddingTop).to.equal('80px');
        expect(frame.contentWindow.getComputedStyle(foreground).marginTop).to.equal(classes ? '0px' : '24px');
        if (classes) expect(content.top).to.be.lessThan(media.top);
        else expect(media.top).to.be.lessThan(content.top);
        block.closest('.section').remove();
      }
    } finally {
      frame.remove();
    }
  });

  it('starts copy-only slides at the top padding on mobile and tablet', async () => {
    for (const width of [375, 900, 1100]) {
      const frame = await createResponsiveFrame(width, { c2Styles: true });
      try {
        const { contentDocument: doc, contentWindow: win } = frame;
        const { block } = responsiveBlock(doc, 1);
        win.initRouterMarquee(block);
        const vp = viewports(block).find((v) => win.getComputedStyle(v).display !== 'none');
        const wrapper = vp.querySelector('.rm-slide.is-active .rm-content-wrapper');
        const offset = wrapper.querySelector('.rm-content').getBoundingClientRect().top
          - wrapper.getBoundingClientRect().top;
        expect(offset, `${width}px`).to.be.closeTo(parseFloat(win.getComputedStyle(wrapper).paddingTop), 1);
      } finally {
        frame.remove();
      }
    }
  });

  it('clears two-row navigation with 24px above first-section top media', async () => {
    const frame = await createResponsiveFrame(375, { c2Styles: true });
    try {
      const { contentDocument: doc, contentWindow: win } = frame;
      const header = doc.createElement('header');
      header.className = 'global-navigation';
      header.innerHTML = '<div class="feds-localnav-bar"></div>';
      const main = doc.createElement('main');
      doc.body.append(header, main);
      const { section, block } = responsiveBlock(doc, 1, { video: true });
      main.append(section);
      win.initRouterMarquee(block);
      const slide = mobileVp(block).querySelector('.rm-slide.is-active');
      const wrapper = slide.querySelector('.rm-content-wrapper');
      const media = slide.querySelector('.rm-foreground');
      expect(win.getComputedStyle(wrapper).paddingTop).to.equal('124px');
      expect(win.getComputedStyle(media).marginTop).to.equal('24px');
      expect(media.getBoundingClientRect().top - wrapper.getBoundingClientRect().top)
        .to.be.at.least(148);
      expect(media.getBoundingClientRect().bottom)
        .to.be.at.most(slide.querySelector('.rm-content').getBoundingClientRect().top);
      block.classList.add('media-bottom');
      expect(win.getComputedStyle(wrapper).paddingTop).to.equal('80px');
    } finally {
      frame.remove();
    }
  });

  it('keeps the design margins on the shared C2 container', async () => {
    const expected = { 375: 24, 900: 24, 1100: 64, 1440: 64, 2560: 384 };
    for (const [width, margin] of Object.entries(expected)) {
      const frame = await createResponsiveFrame(Number(width), { c2Styles: true });
      try {
        const { contentDocument: doc, contentWindow: win } = frame;
        const { block } = responsiveBlock(doc, 3);
        win.initRouterMarquee(block);
        const vp = viewports(block).find((v) => win.getComputedStyle(v).display !== 'none');
        const wrapper = vp.querySelector('.rm-slide.is-active .rm-content-wrapper');
        const controls = vp.querySelector('.rm-controls');
        expect(wrapper.classList.contains('container') && controls.classList.contains('container')).to.be.true;
        expect(vp.querySelector('.rm-slide.is-active .rm-content').getBoundingClientRect().left, `${width}px`)
          .to.be.closeTo(margin, 1);
        expect(parseFloat(win.getComputedStyle(controls).paddingInlineStart), `${width}px controls`)
          .to.be.closeTo(margin, 1);
      } finally {
        frame.remove();
      }
    }
  });

  it('aligns the content to the start edge in both LTR and RTL media layouts', async () => {
    for (const direction of ['ltr', 'rtl']) {
      const frame = await createResponsiveFrame(1440, { c2Styles: true });
      try {
        const { contentDocument: doc, contentWindow: win } = frame;
        doc.documentElement.dir = direction;
        const { block } = responsiveBlock(doc, 1, { video: true });
        win.initRouterMarquee(block);
        const slide = block.querySelector('.rm-viewport[data-viewport="desktop"] .rm-slide.is-active');
        const wrapper = slide.querySelector('.rm-content-wrapper').getBoundingClientRect();
        const content = slide.querySelector('.rm-content').getBoundingClientRect();
        const media = slide.querySelector('.rm-foreground').getBoundingClientRect();
        if (direction === 'rtl') {
          expect(content.right).to.be.closeTo(wrapper.right - 64, 1);
          expect(media.right).to.be.lessThan(content.left);
        } else {
          expect(content.left).to.be.closeTo(wrapper.left + 64, 1);
          expect(media.left).to.be.greaterThan(content.right);
        }
      } finally {
        frame.remove();
      }
    }
  });

  it('top-aligns content and foreground by default and supports center and bottom alignment', async () => {
    const frame = await createResponsiveFrame(1440, { c2Styles: true });
    try {
      const { contentDocument: doc, contentWindow: win } = frame;
      const { block } = responsiveBlock(doc, 1, { video: true });
      win.initRouterMarquee(block);
      const slide = block.querySelector('.rm-viewport[data-viewport="desktop"] .rm-slide.is-active');
      const wrapper = slide.querySelector('.rm-content-wrapper');
      const content = slide.querySelector('.rm-content');
      const title = slide.querySelector('.rm-title');
      const foreground = slide.querySelector('.rm-foreground');
      const offsets = () => ({
        title: title.getBoundingClientRect().top - content.getBoundingClientRect().top,
        foreground: foreground.getBoundingClientRect().top - wrapper.getBoundingClientRect().top,
      });

      const top = offsets();
      block.classList.add('align-center');
      const center = offsets();
      block.classList.replace('align-center', 'align-bottom');
      const bottom = offsets();

      expect(top.title).to.be.lessThan(center.title);
      expect(center.title).to.be.lessThan(bottom.title);
      expect(top.foreground).to.be.lessThan(center.foreground);
      expect(center.foreground).to.be.lessThan(bottom.foreground);
    } finally {
      frame.remove();
    }
  });

  it('vertically centers text actions beside buttons without changing stacked mobile actions', async () => {
    for (const [width, stacked] of [[375, false], [375, true], [1024, false], [1280, false]]) {
      const frame = await createResponsiveFrame(width, { c2Styles: true });
      try {
        const { block } = responsiveBlock(frame.contentDocument, 1, { classes: `show-cta ${stacked ? 'actions-stacked' : ''}` });
        block.querySelector('h2').insertAdjacentHTML(
          'afterend',
          '<p><em><strong><a href="/buy">Buy</a></strong> <a href="/learn">Learn</a></em> <a href="/details">Details</a></p>',
        );
        frame.contentWindow.initRouterMarquee(block);
        let viewport = 'desktop';
        if (width < 768) viewport = 'mobile';
        else if (width < 1280) viewport = 'tablet';
        const ctas = block.querySelector(`.rm-viewport[data-viewport="${viewport}"] .rm-ctas`);
        const buttonRect = ctas.querySelector('.con-button').getBoundingClientRect();
        const textRect = ctas.querySelector('.rm-cta-text').getBoundingClientRect();
        if (stacked) {
          ctas.querySelectorAll('.con-button').forEach((button) => {
            expect(button.getBoundingClientRect().height, `${width}px stacked button`).to.equal(40);
          });
          expect(textRect.left, `${width}px stacked`).to.be.closeTo(buttonRect.left, 1);
          expect(textRect.top, `${width}px stacked`).to.be.greaterThan(buttonRect.bottom);
        } else {
          expect(textRect.top + textRect.height / 2, `${width}px inline`)
            .to.be.closeTo(buttonRect.top + buttonRect.height / 2, 1);
        }
      } finally {
        frame.remove();
      }
    }
  });

  it('keeps the authored heading, all three CTA types and foreground video while preserving background media', () => {
    const load = sinon.stub(HTMLMediaElement.prototype, 'load');
    const play = sinon.stub(HTMLMediaElement.prototype, 'play').resolves();
    const section = document.createElement('div');
    section.className = 'section';
    section.innerHTML = `<div class="router-marquee heading-size-lg heading-wrap-balance body-wrap-pretty layout-6-6 media-bottom align-bottom show-cta actions-stacked">
      <div><div>mobile-viewport</div></div>
      <div>
        <div><h2>Long localized headline</h2><p>Body copy</p><p><em><strong><a href="/primary">Buy</a></strong> <a href="/secondary">Learn</a></em> <a href="/details">Details</a></p></div>
        <div><div class="foreground-media"><video src="data:video/mp4;base64,"></video></div><picture><img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs="></picture></div>
      </div>
    </div>`;
    document.body.append(section);
    const block = section.querySelector('.router-marquee');
    try {
      init(block);

      viewports(block).forEach((vp) => {
        const slide = vp.querySelector('.rm-slide');
        expect(slide.querySelector('.rm-title').tagName).to.equal('H2');
        expect(slide.querySelectorAll('.rm-ctas > a').length).to.equal(3);
        expect(slide.querySelector('.rm-ctas .rm-cta-text').getAttribute('href')).to.equal('/details');
        expect(slide.querySelector('.rm-foreground video').controls).to.be.false;
        expect(slide.querySelector('.rm-background picture')).to.exist;
      });
      expect(block.classList.contains('layout-6-6')).to.be.true;
      expect(block.classList.contains('heading-size-lg')).to.be.true;
      expect(block.classList.contains('heading-wrap-balance')).to.be.true;
      expect(block.classList.contains('body-wrap-pretty')).to.be.true;
      expect(block.classList.contains('media-bottom')).to.be.true;
      expect(block.classList.contains('align-bottom')).to.be.true;
      expect(block.classList.contains('actions-stacked')).to.be.true;
    } finally {
      section.remove();
      load.restore();
      play.restore();
    }
  });

  it('keeps the page position only when its controls take focus in a parallax section', async () => {
    const { default: initSectionMetadata } = await import('../../../libs/c2/blocks/section-metadata/section-metadata.js');
    const { section, block } = responsiveBlock(document, 2);
    block.querySelector('p > img').parentElement.insertAdjacentHTML('beforebegin', '<p><em><strong><a href="/buy">Buy now</a></strong></em></p>');
    section.insertAdjacentHTML('beforeend', '<div class="section-metadata"><div><div>style</div><div>parallax-move-up-fast</div></div></div>');
    const scrollTo = sinon.stub(window, 'scrollTo');
    const scrollsOnFocus = async (target) => {
      scrollTo.resetHistory();
      target.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      await new Promise((resolve) => { setTimeout(resolve, 5); });
      return scrollTo.called;
    };
    try {
      init(block);
      await initSectionMetadata(section.querySelector('.section-metadata'));
      expect(section.classList.contains('parallax-move-up-fast')).to.be.true;
      expect(await scrollsOnFocus(block.querySelector('.rm-card'))).to.be.false;
      expect(await scrollsOnFocus(block.querySelector('.rm-pause-play'))).to.be.false;
      // A hero CTA can be under the nav in the sticky section; the section scrolls back to the top.
      expect(await scrollsOnFocus(block.querySelector('.rm-slide.is-active .rm-ctas a'))).to.be.true;
    } finally {
      scrollTo.restore();
      section.remove();
    }
  });

  it('uses fixed-width, wrapping navigation cards with a 50px minimum height', async () => {
    const style = document.createElement('style');
    style.textContent = await readFile({ path: '../../../libs/c2/blocks/router-marquee/router-marquee.css' });
    document.head.append(style);
    const card = document.createElement('a');
    card.className = 'rm-card';
    card.style.width = '244px';
    card.innerHTML = '<div class="rm-card-content"><span class="rm-card-label"></span><span class="rm-card-chevron"><svg width="5" height="8"></svg></span></div>';
    document.body.append(card);
    try {
      expect(getComputedStyle(card).flexBasis).to.equal('244px');
      expect(getComputedStyle(card).minHeight).to.equal('50px');
      expect(getComputedStyle(card.querySelector('.rm-card-label')).whiteSpace).to.equal('normal');
      ['ltr', 'rtl'].forEach((direction) => {
        card.dir = direction;
        ['Design', 'A long translated router label that wraps'].forEach((label) => {
          card.querySelector('.rm-card-label').textContent = label;
          const content = card.querySelector('.rm-card-content').getBoundingClientRect();
          const chevron = card.querySelector('.rm-card-chevron').getBoundingClientRect();
          expect(direction === 'ltr' ? chevron.right : chevron.left)
            .to.be.closeTo(direction === 'ltr' ? content.right : content.left, 0.5);
        });
      });
    } finally {
      card.remove();
      style.remove();
    }
  });

  it('keeps only the selected card white in light and dark contexts', async () => {
    await withNativeRouter({}, async ({
      win, section, block, viewport, cards, settle,
    }) => {
      section.style.setProperty('--s2a-color-gray-25', '#fff');
      section.style.setProperty('--s2a-color-gray-1000', '#000');
      const checkCards = () => {
        cards.forEach((card) => {
          const selected = card.getAttribute('aria-selected') === 'true';
          const style = win.getComputedStyle(card);
          expect(style.backgroundColor).to.equal(selected ? 'rgb(255, 255, 255)' : 'rgba(0, 0, 0, 0.64)');
          expect(style.color).to.equal(selected ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)');
        });
      };
      for (const darkSection of [false, true]) {
        section.style.setProperty('--s2a-color-background-default', darkSection ? '#131313' : '#fff');
        section.style.setProperty('--s2a-color-content-default', darkSection ? '#fff' : '#000');
        for (const lightBlock of [false, true]) {
          block.classList.toggle('light', lightBlock);
          checkCards();
          cards.find((card) => card.getAttribute('aria-selected') === 'true').focus();
          viewport.querySelector('.rm-arrow-next').click();
          await settle();
          checkCards();
        }
      }
    });
  });

  it('uses the shared heading classes and keeps body typography independent of the heading variant', async () => {
    for (const [width, viewportName, bodySize, bodyLineHeight] of [
      [375, 'mobile', '16px', '20px'],
      [768, 'tablet', '18px', '24px'],
      [1280, 'desktop', '20px', '24px'],
    ]) {
      const frame = await createResponsiveFrame(width, { c2Styles: true });
      try {
        const { contentDocument: doc, contentWindow: win } = frame;
        const defaultBody = win.getComputedStyle(doc.body);
        const referenceBody = doc.createElement('p');
        referenceBody.className = 'body-lg';
        referenceBody.innerHTML = '<strong>Emphasis</strong>';
        doc.body.append(referenceBody);
        const referenceEyebrow = doc.createElement('p');
        referenceEyebrow.className = 'eyebrow';
        doc.body.append(referenceEyebrow);
        const referenceLabel = doc.createElement('span');
        referenceLabel.className = 'label';
        doc.body.append(referenceLabel);
        const referenceTitle = doc.createElement('h2');
        doc.body.append(referenceTitle);
        for (const [classes, heading] of [['', 'heading-2'], ['heading-size-lg', 'heading-1']]) {
          const { block } = responsiveBlock(doc, 3, { classes });
          win.initRouterMarquee(block);
          const vp = block.querySelector(`.rm-viewport[data-viewport="${viewportName}"]`);
          const body = vp.querySelector('.rm-body p');
          const title = vp.querySelector('.rm-title');
          const eyebrow = vp.querySelector('.rm-eyebrow');
          const label = vp.querySelector('.rm-card-label');
          body.insertAdjacentHTML('beforeend', ' <strong>Emphasis</strong>');
          referenceTitle.className = heading;
          expect(title.classList.contains(heading)).to.be.true;
          const actualBody = win.getComputedStyle(body);
          expect(actualBody.fontFamily).to.equal(defaultBody.fontFamily);
          expect(actualBody.fontWeight).to.equal(defaultBody.fontWeight);
          expect(actualBody.letterSpacing).to.equal(defaultBody.letterSpacing);
          expect(actualBody.fontSize).to.equal(bodySize);
          expect(actualBody.lineHeight).to.equal(bodyLineHeight);
          const actualEyebrow = win.getComputedStyle(eyebrow);
          const sharedEyebrow = win.getComputedStyle(referenceEyebrow);
          ['fontWeight', 'fontSize', 'lineHeight', 'letterSpacing'].forEach((prop) => {
            expect(actualEyebrow[prop], `eyebrow ${prop}`).to.equal(sharedEyebrow[prop]);
          });
          expect(actualEyebrow.color).to.equal(win.getComputedStyle(eyebrow.parentElement).color);
          const actualLabel = win.getComputedStyle(label);
          const sharedLabel = win.getComputedStyle(referenceLabel);
          ['fontWeight', 'fontSize', 'lineHeight', 'letterSpacing'].forEach((prop) => {
            expect(actualLabel[prop], `label ${prop}`).to.equal(sharedLabel[prop]);
          });
          expect(actualLabel.fontFamily).to.equal(defaultBody.fontFamily);
          expect(win.getComputedStyle(body.querySelector('strong')).fontWeight)
            .to.equal(win.getComputedStyle(referenceBody.querySelector('strong')).fontWeight);
          const actualTitle = win.getComputedStyle(title);
          const sharedTitle = win.getComputedStyle(referenceTitle);
          ['fontFamily', 'fontWeight', 'fontSize', 'lineHeight', 'letterSpacing'].forEach((prop) => {
            expect(actualTitle[prop], `${heading} ${prop}`).to.equal(sharedTitle[prop]);
          });
        }
      } finally {
        frame.remove();
      }
    }
  });

  it('sizes the marquee to its active content and breakpoint minimum, not the viewport', async () => {
    for (const [width, viewportName, minimumHeight] of [
      [375, 'mobile', 640],
      [1024, 'tablet', 784],
      [1440, 'desktop', 784],
    ]) {
      for (const height of [600, 1000]) {
        const frame = await createResponsiveFrame(width, { height, c2Styles: true });
        const { contentDocument: doc, contentWindow: win } = frame;
        try {
          const { block } = responsiveBlock(doc, 3);
          win.initRouterMarquee(block);
          await new Promise((resolve) => {
            win.requestAnimationFrame(() => win.requestAnimationFrame(resolve));
          });
          const viewport = block.querySelector(`.rm-viewport[data-viewport="${viewportName}"]`);
          expect(viewport.getBoundingClientRect().height, `${width}x${height}`)
            .to.be.closeTo(minimumHeight, 0.02);

          if (height === 1000) {
            for (let index = 0; index < 2; index += 1) {
              const background = viewport.querySelector('.rm-slide.is-active .rm-background img');
              expect(background.getBoundingClientRect().height, `${width}px slide ${index + 1}`)
                .to.be.closeTo(minimumHeight, 0.02);
              viewport.querySelector('.rm-arrow-next').click();
            }
            const body = viewport.querySelector('.rm-slide.is-active .rm-body p');
            body.textContent = 'Long body copy for a localized marquee. '.repeat(300);
            const controls = viewport.querySelector('.rm-controls');
            const viewportRect = viewport.getBoundingClientRect();
            expect(viewportRect.height, `${width}px long content`).to.be.greaterThan(height);
            expect(body.getBoundingClientRect().bottom)
              .to.be.at.most(controls.getBoundingClientRect().top + 1);
            expect(controls.getBoundingClientRect().bottom).to.be.at.most(viewportRect.bottom + 1);
          }
          viewport.querySelector('.rm-pause-play[aria-label="Pause"]')?.click();
        } finally {
          frame.remove();
        }
      }
    }
  });

  it('keeps next and reset buttons mutually exclusive when resizing', async () => {
    const frame = await createResponsiveFrame(1440, { c2Styles: true });
    try {
      const { contentDocument: doc, contentWindow: win } = frame;
      const { block } = responsiveBlock(doc, 6);
      win.initRouterMarquee(block);
      const canHover = win.matchMedia('(hover: hover)').matches;
      for (const width of [1440, 1024, 768, 375, 1279, 1280, 1024]) {
        frame.style.width = `${width}px`;
        await new Promise((resolve) => {
          win.requestAnimationFrame(() => win.requestAnimationFrame(resolve));
        });
        const viewport = [...block.querySelectorAll('.rm-viewport')]
          .find((element) => win.getComputedStyle(element).display !== 'none');
        const next = viewport.querySelector('.rm-arrow-next');
        const reset = viewport.querySelector('.rm-card-reset');
        const overflow = viewport.querySelector('.rm-controls').classList.contains('rm-cards-clipped');
        expect(win.getComputedStyle(next).display, `${width}px next button`)
          .to.equal(overflow && canHover ? 'flex' : 'none');
        expect(win.getComputedStyle(reset).display, `${width}px reset button`)
          .to.equal(width < 1280 && !canHover ? 'flex' : 'none');
      }
    } finally {
      frame.remove();
    }
  });

  it('selects a hovered clipped card without moving the card row', async function hoverKeepsRow() {
    this.timeout(10000);
    for (const width of [1024, 1440]) {
      const frame = await createResponsiveFrame(width, { c2Styles: true });
      try {
        const { contentDocument: doc, contentWindow: win } = frame;
        const { block } = responsiveBlock(doc, 12);
        win.initRouterMarquee(block);
        await new Promise((resolve) => {
          win.requestAnimationFrame(() => win.requestAnimationFrame(resolve));
        });
        const viewport = initializedViewport(block);
        const strip = viewport.querySelector('.rm-cards');
        const next = viewport.querySelector('.rm-arrow-next');
        expect(viewport.querySelector('.rm-controls').classList.contains('rm-cards-clipped'), `${width}px clipped`).to.be.true;
        if (win.matchMedia('(hover: hover)').matches) {
          expect(win.getComputedStyle(next).display, `${width}px next button`).to.equal('flex');
        }
        const stripRight = strip.getBoundingClientRect().right;
        const cards = [...strip.querySelectorAll('.rm-card')];
        const clipped = cards.find((card) => card.getBoundingClientRect().right > stripRight + 1);
        const before = strip.scrollLeft;
        clipped.dispatchEvent(new win.MouseEvent('mouseenter'));
        await new Promise((resolve) => { setTimeout(resolve, 600); });
        expect(clipped.getAttribute('aria-selected'), `${width}px hover selects`).to.equal('true');
        expect(strip.scrollLeft, `${width}px hover keeps row still`).to.equal(before);
        next.click();
        let last;
        do {
          last = strip.scrollLeft;
          await new Promise((resolve) => { setTimeout(resolve, 200); });
        } while (strip.scrollLeft !== last);
        expect(strip.scrollLeft, `${width}px next moves row`).to.not.equal(before);
        const activeRight = strip.querySelector('.rm-card.is-active').getBoundingClientRect().right;
        const rowEnd = strip.getBoundingClientRect().right
          - parseFloat(win.getComputedStyle(strip).paddingRight);
        expect(activeRight, `${width}px next aligns card to row end`).to.be.closeTo(rowEnd, 1);
      } finally {
        frame.remove();
      }
    }
  });

  it('reveals selected cards and keeps the last card at the end of the row at 1250px', async () => {
    const frame = await createResponsiveFrame(1250, {
      c2Styles: true,
      beforeRouter: ({ contentWindow: win }) => {
        const matchMedia = win.matchMedia.bind(win);
        win.matchMedia = (query) => (['(hover: hover)', '(prefers-reduced-motion: reduce)'].includes(query)
          ? { matches: true }
          : matchMedia(query));
      },
    });
    try {
      const { contentDocument: doc, contentWindow: win } = frame;
      const { block } = responsiveBlock(doc, 6);
      win.initRouterMarquee(block);
      await new Promise((resolve) => {
        win.requestAnimationFrame(() => win.requestAnimationFrame(resolve));
      });
      const viewport = initializedViewport(block);
      const strip = viewport.querySelector('.rm-cards');
      const cards = [...strip.querySelectorAll('.rm-card')];
      const rowStart = strip.getBoundingClientRect().left
        + parseFloat(win.getComputedStyle(strip).paddingLeft);
      const rowEnd = strip.getBoundingClientRect().right
        - parseFloat(win.getComputedStyle(strip).paddingRight);
      const next = viewport.querySelector('.rm-arrow-next');
      expect(cards.at(-1).getBoundingClientRect().right).to.be.greaterThan(rowEnd);
      for (let i = 1; i < cards.length; i += 1) {
        next.click();
        const rect = cards[i].getBoundingClientRect();
        expect(cards[i].getAttribute('aria-selected')).to.equal('true');
        expect(rect.left).to.be.at.least(rowStart - 1);
        expect(rect.right).to.be.at.most(rowEnd + 1);
      }
      expect(cards.at(-1).getBoundingClientRect().right).to.be.closeTo(rowEnd, 1);
      next.click();
      expect(cards[0].getBoundingClientRect().left).to.be.closeTo(rowStart, 1);
    } finally {
      frame.remove();
    }
  });

  it('hides next below 1280px when every card is visible', async () => {
    const frame = await createResponsiveFrame(1024, { c2Styles: true });
    try {
      const { contentDocument: doc, contentWindow: win } = frame;
      const { block } = responsiveBlock(doc, 3);
      win.initRouterMarquee(block);
      await new Promise((resolve) => {
        win.requestAnimationFrame(() => win.requestAnimationFrame(resolve));
      });
      const viewport = initializedViewport(block);
      expect(viewport.querySelector('.rm-controls').classList.contains('rm-cards-clipped')).to.be.false;
      expect(win.getComputedStyle(viewport.querySelector('.rm-arrow-next')).display).to.equal('none');
    } finally {
      frame.remove();
    }
  });

  it('hides desktop next when the last card fits in the bleed padding', async () => {
    const frame = await createResponsiveFrame(1440, { c2Styles: true });
    try {
      const { contentDocument: doc, contentWindow: win } = frame;
      const { block } = responsiveBlock(doc, 6);
      win.initRouterMarquee(block);
      const settle = () => new Promise((resolve) => {
        win.requestAnimationFrame(() => win.requestAnimationFrame(resolve));
      });
      const viewport = block.querySelector('.rm-viewport[data-viewport="desktop"]');
      const controls = viewport.querySelector('.rm-controls');
      const strip = viewport.querySelector('.rm-cards');
      const cards = [...strip.querySelectorAll('.rm-card')];
      for (let i = 0; i < 3; i += 1) {
        await settle();
        const styles = win.getComputedStyle(controls);
        const padStart = parseFloat(styles.paddingInlineStart);
        const padEnd = parseFloat(styles.paddingInlineEnd);
        const cardsWidth = cards.at(-1).getBoundingClientRect().right
          - cards[0].getBoundingClientRect().left;
        const fitsAt = controls.clientWidth - padStart - padEnd / 2;
        frame.style.width = `${parseFloat(frame.style.width) + cardsWidth - fitsAt}px`;
      }
      await settle();
      expect(controls.classList.contains('rm-cards-overflow')).to.be.true;
      expect(cards.at(-1).getBoundingClientRect().right)
        .to.be.at.most(strip.getBoundingClientRect().right);
      expect(win.getComputedStyle(viewport.querySelector('.rm-arrow-next')).display).to.equal('none');
    } finally {
      frame.remove();
    }
  });

  it('keeps 50px playback controls and card overflow inside narrow viewport tracks', async () => {
    for (const { width, inlineCards } of [
      { width: 375, inlineCards: 0 },
      { width: 768, inlineCards: 2 },
      { width: 1024, inlineCards: 3 },
      { width: 1280, inlineCards: 4 },
      { width: 1440, inlineCards: 5 },
    ]) {
      const frame = await createResponsiveFrame(width, { c2Styles: true });
      try {
        for (const count of [3, 4, 5, 6]) {
          const { section, block } = responsiveBlock(frame.contentDocument, count);
          if (width === 1440) {
            const scrollbar = frame.contentDocument.createElement('div');
            scrollbar.style.height = '2000px';
            frame.contentDocument.body.append(scrollbar);
          }
          frame.contentWindow.initRouterMarquee(block);
          await new Promise((resolve) => { setTimeout(resolve, 60); });
          let viewportName = 'tablet';
          if (width < 768) viewportName = 'mobile';
          if (width >= 1280) viewportName = 'desktop';
          const viewport = block.querySelector(`.rm-viewport[data-viewport="${viewportName}"]`);
          const controls = viewport.querySelector('.rm-controls');
          const activeContent = viewport.querySelector('.rm-slide.is-active .rm-content');
          const shouldStack = count > inlineCards;
          expect(viewport.querySelector('.rm-arrow-prev')).to.equal(null);
          expect(controls.classList.contains('rm-controls-column')).to.equal(shouldStack);
          expect(frame.contentWindow.getComputedStyle(controls).flexDirection)
            .to.equal(shouldStack ? 'column' : 'row');
          if (width === 1440) {
            const content = viewport.querySelector('.rm-slide.is-active .rm-content');
            const body = content.querySelector('.rm-body');
            expect(frame.contentWindow.getComputedStyle(content).maxWidth).to.equal('758px');
            expect(frame.contentWindow.getComputedStyle(body).maxWidth).to.equal('540px');
          }
          expect(frame.contentWindow.getComputedStyle(viewport.querySelector('.rm-arrow-next')).display)
            .to.equal(controls.classList.contains('rm-cards-clipped') ? 'flex' : 'none');
          expect(controls.clientWidth).to.be.at.most(width);
          expect(activeContent.scrollWidth).to.be.at.most(activeContent.clientWidth);
          expect(frame.contentDocument.documentElement.scrollWidth).to.be.at.most(width);
          expect(viewport.querySelectorAll('.rm-cards .rm-card').length).to.equal(count);
          const layoutContext = `${width}px viewport, ${count} cards`;
          expect(frame.contentWindow.getComputedStyle(viewport).gridTemplateColumns.split(' '), `${layoutContext} grid columns`)
            .to.have.length(1);
          const viewportRect = viewport.getBoundingClientRect();
          const backgroundRect = viewport.querySelector('.rm-slide.is-active .rm-background').getBoundingClientRect();
          expect(backgroundRect.top, `${layoutContext} background top`).to.equal(viewportRect.top);
          expect(backgroundRect.bottom, `${layoutContext} background bottom`).to.equal(viewportRect.bottom);
          expect(controls.getBoundingClientRect().bottom).to.be.at.most(backgroundRect.bottom);
          if (controls.classList.contains('rm-cards-overflow')) {
            const cardsRect = viewport.querySelector('.rm-cards').getBoundingClientRect();
            const controlsRect = controls.getBoundingClientRect();
            expect(cardsRect.left, `${layoutContext} cards bleed start`).to.be.closeTo(controlsRect.left, 1);
            expect(cardsRect.right, `${layoutContext} cards bleed end`).to.be.closeTo(controlsRect.right, 1);
            const firstCard = viewport.querySelector('.rm-card').getBoundingClientRect();
            expect(firstCard.left, `${layoutContext} first card aligned`)
              .to.be.closeTo(viewport.querySelector('.rm-pause-play').getBoundingClientRect().left, 1);
          }
          expect(frame.contentWindow.getComputedStyle(viewport.querySelector('.rm-arrow-next')).backgroundColor)
            .to.equal('rgba(0, 0, 0, 0.48)');
          const playback = viewport.querySelector('.rm-pause-play');
          const filler = playback.querySelector('.offset-filler');
          [playback, filler].forEach((element) => {
            const rect = element.getBoundingClientRect();
            const context = `${width}px viewport, ${count} cards, ${element.className}`;
            expect(rect.width, `${context} outer width`).to.equal(50);
            expect(rect.height, `${context} outer height`).to.equal(50);
          });
          const fillerStyle = frame.contentWindow.getComputedStyle(filler);
          expect(fillerStyle.borderTopWidth).to.equal('1px');
          expect(fillerStyle.borderRightWidth).to.equal('1px');
          viewport.querySelector('.rm-pause-play[aria-label="Pause"]')?.click();
          section.remove();
        }
      } finally {
        frame.remove();
      }
    }
  });

  for (const direction of ['ltr', 'rtl']) {
    for (const reducedMotion of [true, false]) {
      it(`reveals and selects ${direction} cards on keyboard focus with reduced motion ${reducedMotion}`, async function revealFocusedCards() {
        this.timeout(15000);
        for (const width of [1280, 375, 768, 1024]) {
          const frame = await createResponsiveFrame(width, { height: 720, c2Styles: true });
          const { contentWindow: win, contentDocument: doc } = frame;
          const settle = () => new Promise((resolve) => {
            win.requestAnimationFrame(() => win.requestAnimationFrame(resolve));
          });
          try {
            doc.documentElement.dir = direction;
            const matchMedia = win.matchMedia.bind(win);
            win.matchMedia = (query) => (query === '(prefers-reduced-motion: reduce)'
              ? { matches: reducedMotion, addEventListener() {}, removeEventListener() {} }
              : matchMedia(query));
            const focusStyle = doc.createElement('style');
            focusStyle.textContent = `.rm-card:focus {
              outline: var(--s2a-border-width-2) solid var(--s2a-color-border-knockout);
              outline-offset: var(--s2a-border-width-2);
            }`;
            doc.head.append(focusStyle);
            const lead = doc.createElement('div');
            lead.style.height = '400px';
            doc.body.append(lead);
            const { section, block } = responsiveBlock(doc, 5);
            const ancestor = doc.createElement('div');
            ancestor.style.cssText = 'height:600px;overflow:auto';
            section.before(ancestor);
            ancestor.append(section);
            const spacer = doc.createElement('div');
            spacer.style.height = '3000px';
            ancestor.append(spacer);
            doc.body.append(spacer.cloneNode());
            win.initRouterMarquee(block);
            await settle();
            const viewport = initializedViewport(block);
            const strip = viewport.querySelector('.rm-cards');
            const cards = [...strip.querySelectorAll('.rm-card')];
            const next = viewport.querySelector('.rm-arrow-next');
            const playback = viewport.querySelector('.rm-pause-play');
            next.focus({ preventScroll: true });
            next.click();
            await settle();
            strip.scrollTo({ left: 0, behavior: 'instant' });
            await settle();
            const selected = viewport.querySelector('.rm-card.is-active');
            expect(selected).to.equal(cards[1]);
            expect(strip.scrollWidth).to.be.greaterThan(strip.clientWidth);
            ancestor.scrollTop = Math.max(
              50,
              strip.getBoundingClientRect().top - ancestor.getBoundingClientRect().top - 300,
            );
            win.scrollTo(0, ancestor.getBoundingClientRect().top + win.scrollY - 100);
            await settle();
            expect(ancestor.scrollTop).to.be.greaterThan(0);
            expect(win.scrollY).to.be.greaterThan(0);
            const before = { x: win.scrollX, y: win.scrollY, href: win.location.href };
            const ancestors = [];
            for (let node = strip.parentElement; node; node = node.parentElement) {
              ancestors.push([node, node.scrollLeft, node.scrollTop]);
            }
            const isClipped = (card) => {
              const rect = card.getBoundingClientRect();
              const bounds = strip.getBoundingClientRect();
              return rect.left - 4 < bounds.left - 1 || rect.right + 4 > bounds.right + 1;
            };
            expect(cards.some(isClipped)).to.be.true;
            playback.click();
            expect(playback.getAttribute('aria-label')).to.equal('Pause');
            const scrollIntoView = sinon.spy(win.Element.prototype, 'scrollIntoView');
            try {
              const focusCard = async (card) => {
                card.focus({ preventScroll: true });
                await settle();
                expect(doc.activeElement).to.equal(card);
                const rect = card.getBoundingClientRect();
                const styles = win.getComputedStyle(card);
                const clearance = Number.parseFloat(styles.outlineWidth)
                  + Number.parseFloat(styles.outlineOffset);
                const clips = [strip, viewport, block, ancestor]
                  .map((el) => el.getBoundingClientRect());
                const left = Math.max(0, ...clips.map((r) => r.left));
                const right = Math.min(win.innerWidth, ...clips.map((r) => r.right));
                const top = Math.max(0, ...clips.map((r) => r.top));
                const bottom = Math.min(win.innerHeight, ...clips.map((r) => r.bottom));
                expect(clearance).to.equal(4);
                expect(rect.left - clearance).to.be.at.least(left - 1);
                expect(rect.right + clearance).to.be.at.most(right + 1);
                expect(rect.top - clearance).to.be.at.least(top - 1);
                expect(rect.bottom + clearance).to.be.at.most(bottom + 1);
                const slides = [...viewport.querySelectorAll('.rm-slide')];
                expect([...viewport.querySelectorAll('.rm-card.is-active')])
                  .to.deep.equal([card]);
                expect([...viewport.querySelectorAll('.rm-card[aria-selected="true"]')])
                  .to.deep.equal([card]);
                expect([...viewport.querySelectorAll('.rm-slide.is-active')])
                  .to.deep.equal([slides[cards.indexOf(card)]]);
                expect(playback.getAttribute('aria-label')).to.equal('Play');
                expect(playback.getBoundingClientRect().width).to.equal(50);
                expect(playback.getBoundingClientRect().height).to.equal(50);
                expect(win.location.href).to.equal(before.href);
                expect(win.scrollX).to.equal(before.x);
                expect(win.scrollY).to.equal(before.y);
                ancestors.forEach(([node, scrollLeft, scrollTop]) => {
                  expect(node.scrollLeft).to.equal(scrollLeft);
                  expect(node.scrollTop).to.equal(scrollTop);
                });
                expect(scrollIntoView.called).to.be.false;
              };
              for (const card of cards) await focusCard(card);
              expect(Math.abs(strip.scrollLeft)).to.be.greaterThan(0);
              expect(isClipped(cards[0])).to.be.true;
              for (const card of [...cards].reverse()) await focusCard(card);
            } finally {
              scrollIntoView.restore();
            }
          } finally {
            frame.remove();
          }
        }
      });
    }
  }

  for (const direction of ['ltr', 'rtl']) {
    for (const reducedMotion of [true, false]) {
      it(`keeps trusted keyboard-scroll selection stable in ${direction}, reduced motion ${reducedMotion}`, async function nativeKeyboardHover() {
        this.timeout(30000);
        await withNativeRouter({ direction, reducedMotion, width: 1279 }, async ({
          win, doc, viewport, strip, cards, next, settle, center, selected, click,
        }) => {
          win.scrollTo(0, next.getBoundingClientRect().top + win.scrollY + 24 - 680);
          await settle();
          const events = [];
          ['click', 'keydown', 'mouseenter'].forEach((type) => {
            doc.addEventListener(type, (event) => events.push(event), true);
          });
          await click(next);
          await settle();
          expect(doc.activeElement).to.equal(next);
          expect(selected()).to.equal(1);
          const slide = viewport.querySelector('.rm-slide.is-active');
          const ctas = [...slide.querySelectorAll('.rm-ctas a')].map((link) => link.href);
          expect(ctas).to.have.length(1);
          const rootY = win.scrollY;
          await sendKeys({ press: 'Tab' });
          await waitFor(() => cards[0].matches(':hover'));
          await settle();
          expect(win.scrollY).not.to.equal(rootY);
          expect(doc.activeElement).to.equal(cards[0]);
          expect(events.some((event) => event.type === 'click' && event.isTrusted)).to.be.true;
          expect(events.some((event) => event.key === 'Tab' && event.isTrusted)).to.be.true;
          expect(events.some((event) => event.type === 'mouseenter'
            && event.target === cards[0] && event.isTrusted)).to.be.true;
          expect(selected(), 'keyboard focus selects the card').to.equal(0);
          const left = strip.scrollLeft;
          next.click();
          strip.scrollTo({ left, behavior: 'instant' });
          await settle();
          expect(selected(), 'stationary pointer after Next').to.equal(1);
          const focusStyle = win.getComputedStyle(cards[0]);
          expect(parseFloat(focusStyle.outlineWidth) + parseFloat(focusStyle.outlineOffset))
            .to.equal(4);
          expect(viewport.querySelector('.rm-slide.is-active')).to.equal(slide);
          expect([...slide.querySelectorAll('.rm-ctas a')].map((link) => link.href)).to.deep.equal(ctas);

          await sendMouse({ type: 'move', position: [center(next)[0] + 3, 680] });
          await settle();
          expect(cards[0].matches(':hover')).to.be.true;
          expect(selected(), 'movement within the already-hovered card').to.equal(0);
          await sendMouse({ type: 'move', position: center(cards[2]) });
          await settle();
          expect(selected(), 'deliberate entry into another card').to.equal(2);
          const focusRootY = win.scrollY;
          const expectFocus = async (card) => {
            await settle();
            expect(doc.activeElement).to.equal(card);
            const index = cards.indexOf(card);
            expect(selected()).to.equal(index);
            expect(viewport.querySelector('.rm-slide.is-active'))
              .to.equal(viewport.querySelectorAll('.rm-slide')[index]);
            const rect = card.getBoundingClientRect();
            const bounds = strip.getBoundingClientRect();
            expect(rect.left - 4).to.be.at.least(bounds.left - 1);
            expect(rect.right + 4).to.be.at.most(bounds.right + 1);
            expect(rect.top).to.be.at.least(0);
            expect(rect.bottom).to.be.at.most(win.innerHeight);
            expect(win.scrollY).to.equal(focusRootY);
          };
          for (const card of cards.slice(1)) {
            await sendKeys({ press: 'Tab' });
            await expectFocus(card);
          }
          expect(Math.abs(strip.scrollLeft)).to.be.greaterThan(0);
          for (const card of cards.slice(0, -1).reverse()) {
            await sendKeys({ press: 'Shift+Tab' });
            await expectFocus(card);
          }
          expect(Math.abs(strip.scrollLeft)).to.be.lessThan(1);
          const playback = viewport.querySelector('.rm-pause-play');
          expect(playback.getAttribute('aria-label')).to.equal('Play');
          expect(playback.getBoundingClientRect().width).to.equal(50);
          expect(playback.getBoundingClientRect().height).to.equal(50);
          next.click();
          expect(selected()).to.equal(1);
          const cta = viewport.querySelector('.rm-slide.is-active .rm-ctas a');
          expect(cta.href).to.equal(ctas[0]);
          await waitFor(() => [cta.closest('.rm-slide'), cta.closest('.rm-ctas')].every((element) => {
            const { transform } = win.getComputedStyle(element);
            return transform === 'none' || new win.DOMMatrix(transform).isIdentity;
          }), 2000);
          let ctaClick;
          cta.addEventListener('click', (event) => {
            ctaClick = event;
            event.preventDefault();
          }, { once: true });
          await click(cta);
          expect(ctaClick?.isTrusted).to.be.true;
          expect(selected()).to.equal(1);
        });
      });
    }
  }

  for (const { key, checkbox } of [
    { key: 'ArrowDown' }, { key: 'PageDown' }, { key: 'a' }, { key: 'ArrowDown', checkbox: true },
  ]) {
    it(`defers stationary entry after outside-router ${key}, checkbox ${!!checkbox}`, async function outsideKeyboardHover() {
      this.timeout(15000);
      await withNativeRouter({}, async ({
        win, doc, cards, next, settle, center, selected,
      }) => {
        next.click();
        const outside = doc.createElement(checkbox ? 'input' : 'button');
        if (checkbox) outside.type = 'checkbox';
        outside.textContent = 'Outside the router';
        outside.style.cssText = 'position:fixed;top:10px;left:10px;z-index:10';
        doc.body.append(outside);
        const pointerY = key === 'PageDown' ? Math.round(win.innerHeight / 2) : 680;
        let cardTop = 690;
        if (key === 'PageDown') {
          await sendMouse({ type: 'click', position: center(outside), button: 'left' });
          const before = win.scrollY;
          const scrollEnd = new Promise((resolve) => {
            doc.addEventListener('scrollend', resolve, { once: true });
          });
          await sendKeys({ press: key });
          await scrollEnd;
          const distance = win.scrollY - before;
          expect(distance, 'PageDown scroll distance').to.be.greaterThan(cards[0].offsetHeight);
          cardTop = pointerY + distance - cards[0].offsetHeight / 2;
        }
        win.scrollTo(0, cards[0].getBoundingClientRect().top + win.scrollY - cardTop);
        await settle();
        await sendMouse({ type: 'click', position: center(outside), button: 'left' });
        const point = [center(cards[0])[0], pointerY];
        await sendMouse({ type: 'move', position: point });
        expect(doc.activeElement).to.equal(outside);
        expect(selected()).to.equal(1);
        const rootY = win.scrollY;
        const scrollEnd = key === 'PageDown' && new Promise((resolve) => {
          doc.addEventListener('scrollend', resolve, { once: true });
        });
        await sendKeys({ press: key });
        if (scrollEnd) await scrollEnd;
        if (key === 'a') {
          expect(win.scrollY).to.equal(rootY);
          win.scrollBy(0, 40);
        }
        await waitFor(() => cards[0].matches(':hover'), 3000);
        await settle();
        expect(win.scrollY).to.be.greaterThan(rootY);
        expect(doc.activeElement).to.equal(outside);
        expect(selected()).to.equal(1);
        if (key === 'PageDown') {
          cards[0].addEventListener('click', (event) => event.preventDefault(), { once: true });
          await sendMouse({ type: 'down', position: point, button: 'left' });
          expect(selected(), 'explicit press in the already-hovered card').to.equal(0);
          await sendMouse({ type: 'up', button: 'left' });
        } else {
          await sendMouse({ type: 'move', position: [point[0] + 3, point[1]] });
        }
        await settle();
        expect(selected()).to.equal(0);
      });
    });
  }

  it('defers wheel/script retargeting until the pointer moves', async function wheelHoverIntent() {
    this.timeout(15000);
    await withNativeRouter({}, async ({
      doc, win, cards, next, settle, center, selected,
    }) => {
      next.click();
      const outside = doc.createElement('button');
      outside.textContent = 'Outside the router';
      outside.style.cssText = 'position:fixed;top:10px;left:10px';
      doc.body.append(outside);
      win.scrollTo(0, cards[0].getBoundingClientRect().top + win.scrollY - 690);
      await settle();
      await sendMouse({ type: 'click', position: center(outside), button: 'left' });
      await sendMouse({ type: 'move', position: [center(cards[0])[0], 680] });
      await sendKeys({ press: 'ArrowDown' });
      await waitFor(() => cards[0].matches(':hover'));
      await settle();
      expect(selected()).to.equal(1);
      // The runner has no native wheel command; scrolling still generates native mouse entry.
      cards[0].dispatchEvent(new win.WheelEvent('wheel', { bubbles: true }));
      win.scrollBy(0, 100);
      await waitFor(() => !cards[0].matches(':hover'));
      win.scrollBy(0, -100);
      await waitFor(() => cards[0].matches(':hover'));
      await settle();
      expect(selected()).to.equal(1);
      await sendMouse({ type: 'move', position: [center(cards[0])[0] + 3, 680] });
      await settle();
      expect(selected()).to.equal(0);
    });
  });

  it('keeps deferred hover inactive on a no-hover device', async function deferredNoHover() {
    this.timeout(15000);
    await withNativeRouter({ width: 1279 }, async ({
      win, cards, strip, next, settle, center, selected, click,
    }) => {
      win.scrollTo(0, next.getBoundingClientRect().top + win.scrollY + 24 - 680);
      await settle();
      await click(next);
      await sendKeys({ press: 'Tab' });
      await waitFor(() => cards[0].matches(':hover'));
      expect(selected(), 'keyboard focus selects the card').to.equal(0);
      const left = strip.scrollLeft;
      next.click();
      strip.scrollTo({ left, behavior: 'instant' });
      await settle();
      expect(selected()).to.equal(1);
      const matchMedia = win.matchMedia.bind(win);
      win.matchMedia = (query) => (query === '(hover: none)' ? { matches: true } : matchMedia(query));
      await sendMouse({ type: 'move', position: [center(next)[0] + 3, 680] });
      await settle();
      expect(selected()).to.equal(1);
      await sendMouse({ type: 'move', position: center(cards[2]) });
      await settle();
      expect(selected()).to.equal(1);
      win.matchMedia = matchMedia;
      await sendMouse({ type: 'move', position: center(cards[0]) });
      await settle();
      expect(selected()).to.equal(0);
    });
  });

  it('shows the narrow-layout next button for a hover-capable coarse pointer', async () => {
    await withNativeRouter({
      width: 1279,
      beforeRouter: (frame) => {
        const { contentWindow: win } = frame;
        const matchMedia = win.matchMedia.bind(win);
        win.matchMedia = (query) => {
          if (query === '(hover: hover)') return { matches: true };
          if (query.includes('pointer: fine')) return { matches: false };
          return matchMedia(query);
        };
      },
    }, async ({ next }) => {
      expect(next).to.exist;
    });
  });

  it('resumes deliberate hover when the mouse leaves and re-enters the document', async function reenterDocument() {
    this.timeout(15000);
    await withNativeRouter({ width: 1279 }, async ({
      win, cards, strip, next, settle, center, selected, click,
    }) => {
      win.scrollTo(0, next.getBoundingClientRect().top + win.scrollY + 24 - 680);
      await settle();
      const position = center(next);
      await click(next);
      await sendKeys({ press: 'Tab' });
      await waitFor(() => cards[0].matches(':hover'));
      expect(selected(), 'keyboard focus selects the card').to.equal(0);
      const left = strip.scrollLeft;
      next.click();
      strip.scrollTo({ left, behavior: 'instant' });
      await settle();
      expect(selected()).to.equal(1);
      await sendMouse({ type: 'move', position: [-10, -10] });
      await sendMouse({ type: 'move', position });
      await settle();
      expect(cards[0].matches(':hover')).to.be.true;
      expect(selected()).to.equal(0);
    });
  });

  it('guards keyboard scrolling before the first tracked mousemove', async function coldKeyboardScroll() {
    this.timeout(15000);
    const position = [146, 680];
    let trackedMoves = 0;
    await withNativeRouter({
      width: 1279,
      beforeRouter: async (frame) => {
        frame.style.cssText += ';position:fixed;left:0;top:0';
        await sendMouse({ type: 'move', position });
        frame.contentDocument.addEventListener('mousemove', () => { trackedMoves += 1; }, true);
      },
    }, async ({
      doc, win, cards, strip, next, settle, center, selected,
    }) => {
      const events = recordNativeScroll(doc, selected);
      win.scrollTo(0, next.getBoundingClientRect().top + win.scrollY + 24 - position[1]);
      await settle();
      expect(center(next)).to.deep.equal(position);
      next.focus({ preventScroll: true });
      expect(document.activeElement.contentDocument).to.equal(doc);
      await sendKeys({ press: 'Enter' });
      expect(selected()).to.equal(1);
      const rootY = win.scrollY;
      await sendKeys({ press: 'Tab' });
      await waitFor(() => cards[0].matches(':hover'));
      await settle();
      expect(events.filter((event) => event.type === 'mousemove')).to.have.length(0);
      expect(trackedMoves).to.equal(0);
      expect(events.some((event) => event.key === 'Tab' && event.trusted)).to.be.true;
      expect(win.scrollY).not.to.equal(rootY);
      expect(doc.activeElement).to.equal(cards[0]);
      expect(selected(), JSON.stringify(events)).to.equal(0);
      const left = strip.scrollLeft;
      next.click();
      strip.scrollTo({ left, behavior: 'instant' });
      await settle();
      expect(selected()).to.equal(1);
      await sendMouse({ type: 'move', position: [position[0] + 3, position[1]] });
      await settle();
      expect(selected()).to.equal(0);
    });
  });

  for (const crossing of [false, true]) {
    it(`handles cold ${crossing ? 'deliberate boundary entry' : 'stationary script entry'} on the first move`, async function coldPointerEntry() {
      this.timeout(15000);
      const position = [202, 680];
      let trackedMoves = 0;
      await withNativeRouter({
        beforeRouter: async (frame) => {
          frame.style.cssText += ';position:fixed;left:0;top:0';
          await sendMouse({ type: 'move', position });
          frame.contentDocument.addEventListener('mousemove', () => { trackedMoves += 1; }, true);
        },
      }, async ({
        doc, win, cards, strip, next, settle, selected,
      }) => {
        next.click();
        strip.scrollLeft = 0;
        const events = recordNativeScroll(doc, selected);
        const top = crossing ? 681 : 650;
        win.scrollTo(0, cards[0].getBoundingClientRect().top + win.scrollY - top);
        await settle();
        expect(events.filter((event) => event.type === 'mousemove')).to.have.length(0);
        expect(trackedMoves).to.equal(0);
        if (!crossing) {
          await waitFor(() => cards[0].matches(':hover'));
          expect(selected(), JSON.stringify(events)).to.equal(1);
          await sendMouse({ type: 'move', position });
          await settle();
          expect(selected(), JSON.stringify(events)).to.equal(1);
          const samePoint = events.find((event) => event.type === 'mousemove');
          expect([samePoint.movementX, samePoint.movementY]).to.deep.equal([0, 0]);
        }
        await sendMouse({
          type: 'move',
          position: crossing ? [position[0], position[1] + 2] : [position[0] + 1, position[1]],
        });
        expect(selected(), JSON.stringify(events)).to.equal(0);
        await settle();
        expect(events.some((event) => event.type === 'mouseenter' && event.trusted)).to.be.true;
        const moves = events.filter((event) => event.type === 'mousemove');
        expect(moves).to.have.length(crossing ? 1 : 2);
        expect(moves[moves.length - 1].movementX || moves[moves.length - 1].movementY)
          .not.to.equal(0);
      });
    });
  }

  it('selects on the first deliberate move into a cold document', async function coldDocumentEntry() {
    this.timeout(15000);
    let trackedMoves = 0;
    await withNativeRouter({
      beforeRouter: (frame) => {
        frame.contentDocument.addEventListener('mousemove', () => { trackedMoves += 1; }, true);
      },
    }, async ({
      doc, win, cards, next, settle, center, selected,
    }) => {
      next.click();
      win.scrollTo(0, cards[0].getBoundingClientRect().top + win.scrollY - 500);
      await settle();
      const events = recordNativeScroll(doc, selected);
      expect(trackedMoves).to.equal(0);
      await sendMouse({ type: 'move', position: center(cards[0]) });
      expect(selected(), JSON.stringify(events)).to.equal(0);
      await settle();
      expect(events.filter((event) => event.type === 'mousemove')).to.have.length(1);
      const move = events.find((event) => event.type === 'mousemove');
      expect(move.movementX || move.movementY, JSON.stringify(events)).not.to.equal(0);
    });
  });

  for (const stationary of [false, true]) {
    it(`${stationary ? 'defers stationary' : 'selects deliberate'} cold document entry without movement deltas`, async function zeroMovementEntry() {
      this.timeout(15000);
      await withNativeRouter({
        beforeRouter: async (frame) => {
          // Firefox and WebKit can report no movement for the first move into a document.
          const { prototype } = frame.contentWindow.MouseEvent;
          ['movementX', 'movementY'].forEach((property) => {
            Object.defineProperty(prototype, property, { get: () => 0 });
          });
          await sendMouse({ type: 'move', position: [-10, -10] });
        },
      }, async ({
        doc, win, cards, next, settle, center, selected,
      }) => {
        next.click();
        win.scrollTo(0, cards[0].getBoundingClientRect().top + win.scrollY - 500);
        await settle();
        const position = center(cards[0]);
        const events = recordNativeScroll(doc, selected);
        if (stationary) {
          // Uncover the frame under a still pointer; moving it offscreen makes hover timing flaky.
          const cover = document.createElement('div');
          cover.style.cssText = 'position:fixed;inset:0;z-index:2147483647';
          document.body.append(cover);
          await sendMouse({ type: 'move', position });
          cover.remove();
          await waitFor(() => cards[0].matches(':hover'), 3000);
          await settle();
          expect(events.filter((event) => event.type === 'mousemove')).to.have.length(0);
        }
        await sendMouse({ type: 'move', position });
        expect(selected(), JSON.stringify(events)).to.equal(stationary ? 1 : 0);
        expect(events.filter((event) => event.type === 'mousemove')).to.have.length(1);
      });
    });
  }

  it('defers a layout shift under a stationary pointer without scrolling', async function layoutRetarget() {
    this.timeout(15000);
    await withNativeRouter({}, async ({
      doc, win, section, cards, next, settle, center, selected,
    }) => {
      doc.documentElement.style.overflowAnchor = 'none';
      next.click();
      win.scrollTo(0, cards[0].getBoundingClientRect().top + win.scrollY - 690);
      await settle();
      const point = [center(cards[0])[0], 680];
      await sendMouse({ type: 'move', position: point });
      const rootY = win.scrollY;
      const events = recordNativeScroll(doc, selected);
      section.previousElementSibling.style.height = '1960px';
      await waitFor(() => cards[0].matches(':hover'));
      await settle();
      expect(win.scrollY).to.equal(rootY);
      expect(events.filter((event) => event.type === 'mousemove')).to.have.length(0);
      expect(selected(), JSON.stringify(events)).to.equal(1);
      await sendMouse({ type: 'move', position: [point[0] + 1, point[1]] });
      await settle();
      expect(selected()).to.equal(0);
    });
  });

  it('distinguishes stationary document re-entry from deliberate re-entry', async function stationaryDocumentReentry() {
    this.timeout(15000);
    await withNativeRouter({}, async ({
      doc, win, frame, cards, strip, next, settle, center, selected,
    }) => {
      win.scrollTo(0, cards[0].getBoundingClientRect().top + win.scrollY - 500);
      await settle();
      const point = center(cards[0]);
      await sendMouse({ type: 'move', position: [point[0] - 3, point[1]] });
      await sendMouse({ type: 'move', position: point });
      next.click();
      // Keep card 1 under the pointer; this test is about hover intent, not row position.
      strip.scrollLeft = 0;
      expect(selected()).to.equal(1);
      const events = recordNativeScroll(doc, selected);
      frame.style.left = '2000px';
      await waitFor(() => events.some((event) => event.type === 'mouseout' && event.trusted));
      frame.style.left = '0';
      await waitFor(() => cards[0].matches(':hover'));
      await settle();
      const exit = events.find((event) => event.type === 'mouseout');
      const entry = events.find((event) => event.type === 'mouseenter');
      expect([entry.screenX, entry.screenY]).to.deep.equal([exit.screenX, exit.screenY]);
      expect(events.filter((event) => event.type === 'mousemove')).to.have.length(0);
      expect(selected(), JSON.stringify(events)).to.equal(1);
      await sendMouse({ type: 'move', position: [point[0] + 1, point[1]] });
      await settle();
      expect(selected()).to.equal(0);
    });
  });

  for (const tab of [false, true]) {
    it(`defers unrelated retargeting after ${tab ? 'visible in-flow Tab' : 'no key'}`, async function stationaryRetarget() {
      this.timeout(15000);
      await withNativeRouter({}, async ({
        doc, win, cards, next, settle, center, selected,
      }) => {
        next.click();
        const first = doc.createElement('button');
        const following = doc.createElement('button');
        first.textContent = 'First in-flow target';
        following.textContent = 'Next in-flow target';
        doc.body.prepend(first, following);
        win.scrollTo(0, 0);
        await settle();
        const position = [center(cards[0])[0], 680];
        await sendMouse({ type: 'click', position, button: 'left' });
        first.focus({ preventScroll: true });
        expect(doc.scrollingElement.scrollHeight).to.be.greaterThan(win.innerHeight);
        expect(following.getBoundingClientRect().bottom).to.be.lessThan(win.innerHeight);
        const events = recordNativeScroll(doc, selected);
        if (tab) await sendKeys({ press: 'Tab' });
        await settle();
        if (tab) {
          expect(events.some((event) => event.key === 'Tab' && event.trusted)).to.be.true;
          expect(doc.activeElement).to.equal(following);
        }
        expect(win.scrollY).to.equal(0);
        expect(selected()).to.equal(1);
        win.scrollTo(0, cards[0].getBoundingClientRect().top + win.scrollY - 650);
        await waitFor(() => cards[0].matches(':hover'));
        await settle();
        expect(events.filter((event) => event.type === 'mousemove')).to.have.length(0);
        expect(selected(), JSON.stringify(events)).to.equal(1);
        await sendMouse({ type: 'move', position: [position[0] + 3, position[1]] });
        await settle();
        expect(selected()).to.equal(0);
        await sendMouse({ type: 'move', position: center(cards[2]) });
        await settle();
        expect(selected()).to.equal(2);
      });
    });
  }

  for (const direction of ['ltr', 'rtl']) {
    it(`keeps the overflowing card row from native keyboard scrolling in ${direction}`, async function horizontalKeyboardScroll() {
      this.timeout(15000);
      await withNativeRouter({ direction }, async ({
        doc, win, cards, strip, settle, selected,
      }) => {
        win.scrollTo(0, cards[0].getBoundingClientRect().top + win.scrollY - 500);
        await settle();
        cards[0].focus({ preventScroll: true });
        expect(strip.scrollWidth).to.be.greaterThan(strip.clientWidth);
        const events = recordNativeScroll(doc, selected);
        const rootY = win.scrollY;
        await sendKeys({ press: direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight' });
        await waitFor(() => events.some((event) => event.type === 'after-key-render'));
        await new Promise((resolve) => { setTimeout(resolve, 300); });
        expect(strip.scrollLeft, JSON.stringify(events)).to.equal(0);
        expect(win.scrollY).to.equal(rootY);
        expect(selected()).to.equal(0);
      });
    });
  }

  it('keeps stationary entry deferred even after keyboard scrolling finishes', async function completedKeyboardScroll() {
    this.timeout(15000);
    await withNativeRouter({}, async ({
      doc, win, cards, next, settle, center, selected,
    }) => {
      next.click();
      const outside = doc.createElement('button');
      outside.textContent = 'Outside the router';
      outside.style.cssText = 'position:fixed;top:10px;left:10px';
      doc.body.append(outside);
      win.scrollTo(0, cards[0].getBoundingClientRect().top + win.scrollY - 690);
      await settle();
      await sendMouse({ type: 'click', position: center(outside), button: 'left' });
      await sendMouse({ type: 'move', position: [center(cards[0])[0], 680] });
      const events = recordNativeScroll(doc, selected);
      await sendKeys({ press: 'ArrowDown' });
      await waitFor(() => cards[0].matches(':hover'));
      await settle();
      expect(selected(), JSON.stringify(events)).to.equal(1);
      await waitFor(() => events.some((event) => event.type === 'scrollend'));
      win.scrollBy(0, 100);
      await waitFor(() => !cards[0].matches(':hover'));
      win.scrollBy(0, -100);
      await waitFor(() => cards[0].matches(':hover'));
      await settle();
      expect(selected(), JSON.stringify(events)).to.equal(1);
      await sendMouse({ type: 'move', position: [center(cards[0])[0] + 3, 680] });
      await settle();
      expect(selected()).to.equal(0);
    });
  });

  for (const direction of ['ltr', 'rtl']) {
    it(`tabs to every router card in ${direction}`, async function tabThroughCards() {
      this.timeout(15000);
      await withNativeRouter(
        { direction, width: 1279 },
        async ({ doc, win, cards, next, settle }) => {
          win.scrollTo(0, cards[0].getBoundingClientRect().top + win.scrollY - 500);
          await settle();
          next.focus({ preventScroll: true });
          for (const card of cards) {
            await sendKeys({ press: 'Tab' });
            await settle();
            expect(doc.activeElement).to.equal(card);
            expect(card.getAttribute('tabindex')).to.equal('0');
          }
        },
      );
    });

    it(`captures incoming strip focus from outside its owner in ${direction}`, async function incomingStripFocus() {
      this.timeout(15000);
      await withNativeRouter({ direction }, async ({
        doc, win, section, block, cards, strip, settle, selected,
      }) => {
        win.initRouterMarquee(responsiveBlock(doc, 5).block);
        block.querySelectorAll('.rm-ctas a').forEach((link) => { link.tabIndex = -1; });
        const outside = doc.createElement('button');
        outside.style.cssText = 'position:fixed;top:10px;left:10px';
        section.after(outside);
        win.scrollTo(0, cards[0].getBoundingClientRect().top + win.scrollY - 500);
        await settle();
        const rect = cards[4].getBoundingClientRect();
        const position = [
          Math.round(direction === 'rtl' ? rect.right + 2 : rect.left - 2),
          Math.round(rect.top + rect.height / 2),
        ];
        await sendMouse({ type: 'move', position });
        outside.focus({ preventScroll: true });
        const y = win.scrollY;
        await sendKeys({ press: 'Shift+Tab' });
        await settle();
        expect(doc.activeElement, doc.activeElement.outerHTML).to.equal(cards[4]);
        expect(cards[4].matches(':hover'), JSON.stringify({ position, rect: cards[4].getBoundingClientRect(), left: strip.scrollLeft })).to.be.true;
        expect(Math.abs(strip.scrollLeft)).to.be.greaterThan(0);
        expect(win.scrollY).to.equal(y);
        expect(selected(), 'keyboard focus selects the card').to.equal(4);
        await sendMouse({ type: 'move', position: [position[0] + (direction === 'rtl' ? -3 : 3), position[1]] });
        await settle();
        expect(selected()).to.equal(4);
      });
    });
  }

  it('does not add document input listeners per router or breakpoint', async function nativeHoverLifetime() {
    this.timeout(15000);
    await withNativeRouter({}, async ({
      doc, win, frame, section, block, settle,
    }) => {
      const registration = sinon.spy(doc, 'addEventListener');
      try {
        const second = responsiveBlock(doc, 5);
        win.initRouterMarquee(second.block);
        frame.style.width = '375px';
        await settle();
        frame.style.width = '1280px';
        await settle();
        section.remove();
        const viewport = viewports(second.block).find((vp) => vp.offsetWidth > 0);
        const cards = [...viewport.querySelectorAll('.rm-card')];
        viewport.querySelector('.rm-arrow-next').click();
        const rect = cards[0].getBoundingClientRect();
        win.scrollTo(0, rect.top + win.scrollY - 500);
        await settle();
        const target = cards[0].getBoundingClientRect();
        await sendMouse({
          type: 'move',
          position: [Math.round(Math.max(target.left, 0) + 20), Math.round(target.top + 20)],
        });
        await settle();
        expect(cards[0].getAttribute('aria-selected')).to.equal('true');
        expect(block.isConnected).to.be.false;
        const input = [
          'keydown', 'keyup', 'focusin', 'scroll', 'mousemove', 'mouseout',
          'pointermove', 'wheel', 'pointerdown', 'scrollend',
        ];
        expect(registration.getCalls().filter((call) => input.includes(call.args[0])))
          .to.have.length(0);
      } finally {
        registration.restore();
      }
    });
  });

  it('reveals cards within the stationary strip without moving the page or its ancestors', async function revealCardsWithoutPageScroll() {
    this.timeout(30000);
    const settle = async (win) => new Promise((resolve) => {
      win.requestAnimationFrame(() => win.requestAnimationFrame(resolve));
    });
    const expectTallContent = (block) => {
      expect(initializedViewport(block).querySelector('.rm-slide.is-active .rm-content')
        .getBoundingClientRect().height).to.be.at.least(1200);
    };
    const mount = async (width, direction, count = 6) => {
      const frame = await createResponsiveFrame(width, {
        height: 720,
        c2Styles: true,
      });
      const { contentWindow: win, contentDocument: doc } = frame;
      doc.documentElement.dir = direction;
      const matchMedia = win.matchMedia.bind(win);
      win.matchMedia = (query) => (query === '(prefers-reduced-motion: reduce)'
        ? {
          matches: true,
          addEventListener() {},
          removeEventListener() {},
        }
        : matchMedia(query));
      const { section, block } = responsiveBlock(doc, count);
      const tallContentStyle = doc.createElement('style');
      tallContentStyle.textContent = '.rm-content { min-height: 1200px !important; }';
      doc.head.append(tallContentStyle);
      const spacer = doc.createElement('div');
      spacer.style.height = '3000px';
      section.after(spacer);
      win.initRouterMarquee(block);
      await settle(win);
      expectTallContent(block);
      return {
        frame,
        win,
        doc,
        section,
        block,
        tallContentStyle,
        spacer,
        settle,
      };
    };
    const snapshot = ({ win, doc, block }) => {
      const cards = initializedViewport(block).querySelector('.rm-cards');
      const ancestors = [];
      for (let node = cards.parentElement; node; node = node.parentElement) {
        ancestors.push([node, node.scrollLeft, node.scrollTop]);
      }
      return {
        scrollX: win.scrollX,
        scrollY: win.scrollY,
        rootScrollTop: doc.scrollingElement.scrollTop,
        ancestors,
        stripLeft: cards.getBoundingClientRect().left,
      };
    };
    const expectInvariants = ({ win, doc, block }, before) => {
      const viewport = initializedViewport(block);
      const cards = viewport.querySelector('.rm-cards');
      const card = viewport.querySelector('.rm-card.is-active');
      const rect = card.getBoundingClientRect();
      const strip = cards.getBoundingClientRect();
      const viewportRect = viewport.getBoundingClientRect();
      const blockRect = block.getBoundingClientRect();
      const left = Math.max(strip.left, viewportRect.left, blockRect.left, 0);
      const right = Math.min(strip.right, viewportRect.right, blockRect.right, win.innerWidth);
      expect(win.scrollX).to.equal(before.scrollX);
      expect(win.scrollY).to.equal(before.scrollY);
      expect(doc.scrollingElement.scrollTop).to.equal(before.rootScrollTop);
      before.ancestors.forEach(([node, scrollLeft, scrollTop]) => {
        expect(node.scrollLeft).to.equal(scrollLeft);
        expect(node.scrollTop).to.equal(scrollTop);
      });
      expect(viewport.scrollLeft).to.equal(0);
      expect(block.scrollLeft).to.equal(0);
      expect(cards.getBoundingClientRect().left).to.equal(before.stripLeft);
      expect(cards.style.transform).to.equal('');
      expect(rect.left).to.be.at.least(left - 1);
      expect(rect.right).to.be.at.most(right + 1);
      expect(doc.documentElement.scrollWidth).to.be.at.most(win.innerWidth);
    };
    const activeCard = (block) => initializedViewport(block).querySelector('.rm-card.is-active');

    for (const width of [375, 1280]) {
      for (const direction of ['ltr', 'rtl']) {
        for (const count of [3, 4, 5, 6]) {
          const test = await mount(width, direction, count);
          const { frame, win, doc, section, block } = test;
          try {
            const viewport = initializedViewport(block);
            const next = viewport.querySelector('.rm-arrow-next');
            const reset = viewport.querySelector('.rm-card-reset');
            const spy = sinon.spy(win.Element.prototype, 'scrollIntoView');
            try {
              await settle(win);
              const before = snapshot(test);
              for (let index = 1; index < count; index += 1) {
                next.click();
                await settle(win);
                expect(activeCard(block).textContent).to.include(`Product ${index + 1}`);
                expectInvariants(test, before);
              }
              reset.click();
              await settle(win);
              expect(activeCard(block).textContent).to.include('Product 1');
              expectInvariants(test, before);
              expect(spy.called).to.be.false;
            } finally {
              spy.restore();
            }

            if (width === 1280 && count === 6) {
              const strip = viewport.querySelector('.rm-cards');
              expect(strip.clientWidth).to.be.at.most(viewport.querySelector('.rm-controls').clientWidth);
              expect(strip.scrollWidth).to.be.greaterThan(strip.clientWidth);
              expect(win.getComputedStyle(viewport.querySelector('.rm-arrow-next')).display)
                .to.equal(win.matchMedia('(hover: hover)').matches ? 'flex' : 'none');
            }

            if (width === 1280 && direction === 'ltr' && count === 6) {
              const strip = viewport.querySelector('.rm-cards');
              for (let index = 0; index < 5; index += 1) {
                next.click();
                await settle(win);
              }
              const visibleCards = viewport.querySelectorAll('.rm-card');
              visibleCards[4].dispatchEvent(new win.MouseEvent('mouseenter'));
              expect(activeCard(block)).to.equal(visibleCards[4]);
              const beforeHover = snapshot(test);
              const hovered = visibleCards[5];
              hovered.dispatchEvent(new win.MouseEvent('mouseenter'));
              await settle(win);
              expect(activeCard(block)).to.equal(hovered);
              expectInvariants(test, beforeHover);

              doc.scrollingElement.scrollTop = Math.max(0, strip.getBoundingClientRect().top - 200);
              await settle(win);
              expect(win.scrollY).to.be.greaterThan(0);
              const hitBaseline = snapshot(test);
              next.click();
              await settle(win);
              expectInvariants(test, hitBaseline);
              const hitCard = activeCard(block);
              const hitRect = hitCard.getBoundingClientRect();
              const hit = doc.elementFromPoint(
                hitRect.left + hitRect.width / 2,
                hitRect.top + hitRect.height / 2,
              );
              expect(hitCard.contains(hit)).to.be.true;
            }

            if (count === 6) {
              frame.style.height = '1600px';
              await settle(win);
              const strip = viewport.querySelector('.rm-cards');
              const focusStyle = doc.createElement('style');
              focusStyle.textContent = `.rm-card:focus {
                outline: var(--s2a-border-width-2) solid var(--s2a-color-border-knockout);
                outline-offset: var(--s2a-border-width-2);
              }`;
              doc.head.append(focusStyle);
              const focusCard = async (index) => {
                const card = viewport.querySelectorAll('.rm-card')[index];
                card.focus({ preventScroll: true });
                await settle(win);
                expect(card.matches(':focus')).to.be.true;
                const rect = card.getBoundingClientRect();
                const stripRect = strip.getBoundingClientRect();
                const viewportRect = viewport.getBoundingClientRect();
                const blockRect = block.getBoundingClientRect();
                const styles = win.getComputedStyle(card);
                const clearance = Number.parseFloat(styles.outlineWidth)
                  + Number.parseFloat(styles.outlineOffset);
                const left = Math.max(
                  stripRect.left,
                  viewportRect.left,
                  blockRect.left,
                  0,
                );
                const right = Math.min(
                  stripRect.right,
                  viewportRect.right,
                  blockRect.right,
                  win.innerWidth,
                );
                const top = Math.max(
                  stripRect.top,
                  viewportRect.top,
                  blockRect.top,
                  0,
                );
                const bottom = Math.min(
                  stripRect.bottom,
                  viewportRect.bottom,
                  blockRect.bottom,
                  win.innerHeight,
                );
                expect(clearance).to.be.greaterThan(0);
                expect(rect.left - clearance).to.be.at.least(left - 1);
                expect(rect.right + clearance).to.be.at.most(right + 1);
                expect(rect.top - clearance).to.be.at.least(top - 1);
                expect(rect.bottom + clearance).to.be.at.most(bottom + 1);
              };
              reset.click();
              await settle(win);
              await focusCard(0);
              for (let index = 0; index < 5; index += 1) {
                next.click();
                await settle(win);
              }
              await focusCard(5);
              focusStyle.remove();
            }
          } finally {
            section.remove();
            test.tallContentStyle.remove();
            frame.remove();
          }
        }
      }
    }

    for (const width of [375, 1280]) {
      for (const direction of ['ltr', 'rtl']) {
        const test = await mount(width, direction);
        const { frame, win, doc, section, block } = test;
        try {
          const viewport = initializedViewport(block);
          const controls = viewport.querySelector('.rm-controls');
          const next = viewport.querySelector('.rm-arrow-next');
          const reset = viewport.querySelector('.rm-card-reset');
          for (const position of ['below-fold', 'partially-visible', 'below-hero']) {
            reset.click();
            await settle(win);
            const controlsTop = controls.getBoundingClientRect().top;
            let scrollY = 0;
            if (position === 'below-hero') scrollY = 2100;
            if (position === 'partially-visible') {
              scrollY = Math.max(0, controlsTop - win.innerHeight + 30);
            }
            doc.scrollingElement.scrollTop = scrollY;
            await settle(win);
            const before = snapshot(test);
            expect(before.scrollY).to.equal(scrollY);
            next.click();
            await settle(win);
            expect(activeCard(block).textContent).to.include('Product 2');
            expectInvariants(test, before);
          }
        } finally {
          section.remove();
          frame.remove();
        }
      }
    }

    const resize = await mount(375, 'ltr');
    try {
      const { frame, win, section, block } = resize;
      const narrow = initializedViewport(block);
      for (let index = 0; index < 3; index += 1) {
        narrow.querySelector('.rm-arrow-next').click();
        await settle(win);
      }
      const beforeResize = snapshot(resize);
      frame.style.width = '1280px';
      await resize.settle(win);
      const wide = initializedViewport(block);
      expect(wide.querySelector('.rm-card.is-active').textContent).to.include('Product 4');
      expect(win.scrollX).to.equal(beforeResize.scrollX);
      expect(win.scrollY).to.equal(beforeResize.scrollY);
      expect(resize.doc.scrollingElement.scrollTop).to.equal(beforeResize.rootScrollTop);
      expect(wide.scrollLeft).to.equal(0);
      expect(block.scrollLeft).to.equal(0);
      const carriedRect = wide.querySelector('.rm-card.is-active').getBoundingClientRect();
      const stripRect = wide.querySelector('.rm-cards').getBoundingClientRect();
      expect(carriedRect.left).to.be.at.least(Math.max(stripRect.left, 0) - 1);
      expect(carriedRect.right).to.be.at.most(Math.min(stripRect.right, win.innerWidth) + 1);
      expect(resize.doc.documentElement.scrollWidth).to.be.at.most(win.innerWidth);
      section.remove();
    } finally {
      resize.frame.remove();
    }

    const promo = await mount(375, 'ltr');
    try {
      const { win, section, block } = promo;
      const viewport = initializedViewport(block);
      for (let index = 0; index < 5; index += 1) {
        viewport.querySelector('.rm-arrow-next').click();
        await settle(win);
      }
      viewport.querySelector('.rm-slide').classList.add('promo-placeholder', 'promo-resolved');
      viewport.querySelector('.rm-card').classList.add('promo-placeholder', 'promo-resolved');
      const before = snapshot(promo);
      block.dispatchEvent(new win.CustomEvent('mas:ready', { bubbles: true }));
      await settle(win);
      expect(activeCard(block).textContent).to.include('Product 1');
      expectInvariants(promo, before);
      section.remove();
    } finally {
      promo.frame.remove();
    }

    const touch = await mount(375, 'ltr');
    try {
      const { win, section, block } = touch;
      const viewport = initializedViewport(block);
      const cards = viewport.querySelector('.rm-cards');
      const dispatchTouch = (type, x) => {
        const event = new win.Event(type, { bubbles: true });
        Object.defineProperty(event, 'changedTouches', { value: [{ clientX: x, clientY: 100 }] });
        cards.dispatchEvent(event);
      };
      const before = snapshot(touch);
      dispatchTouch('touchstart', 220);
      dispatchTouch('touchend', 40);
      await settle(win);
      expect(activeCard(block).textContent).to.include('Product 2');
      expectInvariants(touch, before);
      section.remove();
    } finally {
      touch.frame.remove();
    }

    const autoplay = await createResponsiveFrame(375, { height: 720, c2Styles: true });
    const { contentWindow: win, contentDocument: doc } = autoplay;
    const clock = sinon.useFakeTimers({ global: win, toFake: ['setTimeout', 'clearTimeout'] });
    const { section, block } = responsiveBlock(doc, 6);
    const tallContentStyle = doc.createElement('style');
    tallContentStyle.textContent = '.rm-content { min-height: 1200px !important; }';
    doc.head.append(tallContentStyle);
    const spacer = doc.createElement('div');
    spacer.style.height = '3000px';
    section.after(spacer);
    try {
      win.initRouterMarquee(block);
      await new Promise((resolve) => {
        win.requestAnimationFrame(() => win.requestAnimationFrame(() => resolve()));
      });
      expectTallContent(block);
      const test = { frame: autoplay, win, doc, section, block };
      const before = snapshot(test);
      clock.tick(AUTOPLAY_MS);
      await waitFor(() => activeCard(block).textContent.includes('Product 2'));
      await waitFor(() => {
        const cardRect = activeCard(block).getBoundingClientRect();
        const cards = initializedViewport(block).querySelector('.rm-cards');
        const stripRect = cards.getBoundingClientRect();
        return cardRect.left >= stripRect.left - 1 && cardRect.right <= stripRect.right + 1;
      });
      await new Promise((resolve) => {
        win.requestAnimationFrame(() => win.requestAnimationFrame(() => resolve()));
      });
      expectInvariants(test, before);
    } finally {
      clock.restore();
      section.remove();
      tallContentStyle.remove();
      autoplay.remove();
    }
  });

  it('keeps outgoing foreground media in place throughout a slide transition', async function foregroundTransition() {
    this.timeout(10000);
    for (const [width, count] of [[1440, 2], [1440, 6], [1024, 2], [375, 2]]) {
      const frame = await createResponsiveFrame(width, { c2Styles: true });
      const { contentWindow: win, contentDocument: doc } = frame;
      const matchMedia = win.matchMedia.bind(win);
      win.matchMedia = (query) => (query === '(prefers-reduced-motion: reduce)'
        ? { matches: false, addEventListener() {}, removeEventListener() {} }
        : matchMedia(query));
      const { block } = responsiveBlock(doc, count, { video: true });
      try {
        win.initRouterMarquee(block);
        await new Promise((resolve) => { win.requestAnimationFrame(resolve); });
        const viewport = initializedViewport(block);
        const pause = viewport.querySelector('.rm-pause-play');
        if (pause.getAttribute('aria-label') === 'Pause') pause.click();
        const outgoing = viewport.querySelector('.rm-slide.is-active');
        const wrapper = outgoing.querySelector('.rm-content-wrapper');
        const foreground = outgoing.querySelector('.rm-foreground');
        const before = foreground.getBoundingClientRect();
        const wrapperHeight = wrapper.getBoundingClientRect().height;
        viewport.querySelector('.rm-arrow-next').click();
        expect(outgoing.classList.contains('is-active')).to.be.false;
        expect(wrapper.getBoundingClientRect().height).to.be.closeTo(wrapperHeight, 1);
        expect(foreground.getBoundingClientRect().top).to.be.closeTo(before.top, 1);
        expect(foreground.getBoundingClientRect().height).to.be.closeTo(before.height, 1);

        // Interrupt the animation; the former outgoing slide must size itself normally again.
        viewport.querySelector('.rm-card-reset').click();
        expect(outgoing.classList.contains('is-active')).to.be.true;
        expect(wrapper.style.height).to.equal('');
        expect(foreground.getBoundingClientRect().top).to.be.closeTo(before.top, 1);
        await waitFor(() => [...viewport.querySelectorAll('.rm-content-wrapper')]
          .every((element) => element.style.height === ''), 2000);
      } finally {
        frame.remove();
      }
    }
  });

  it('keeps foreground video clickable and pauses it when its slide or viewport is hidden', async () => {
    const frame = await createResponsiveFrame(1280);
    const { contentWindow: win, contentDocument: doc } = frame;
    const pause = sinon.stub(win.HTMLMediaElement.prototype, 'pause');
    const play = sinon.stub(win.HTMLMediaElement.prototype, 'play').resolves();
    const { block } = responsiveBlock(frame.contentDocument, 2, { video: true });
    try {
      win.initRouterMarquee(block);
      await new Promise((resolve) => { setTimeout(resolve, 60); });
      const testHitTarget = (viewportName) => {
        const viewport = block.querySelector(`.rm-viewport[data-viewport="${viewportName}"]`);
        const video = viewport.querySelector('.rm-slide.is-active .rm-foreground video');
        expect(video.controls).to.be.false;
        expect(video.parentElement.querySelector('.play-pause-button')).to.not.exist;
        const rect = video.getBoundingClientRect();
        expect(doc.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2))
          .to.equal(video);
      };

      testHitTarget('desktop');
      const desktop = block.querySelector('.rm-viewport[data-viewport="desktop"]');
      const firstForeground = desktop.querySelector('.rm-slide.is-active .rm-foreground video');
      pause.resetHistory();
      desktop.querySelector('.rm-arrow-next').click();
      expect(pause.thisValues).to.include(firstForeground);

      const activeForeground = desktop.querySelector('.rm-slide.is-active .rm-foreground video');
      activeForeground.play();
      pause.resetHistory();
      frame.style.width = '768px';
      await new Promise((resolve) => { setTimeout(resolve, 80); });
      expect(pause.thisValues).to.include(activeForeground);
      testHitTarget('tablet');

      block.querySelector('.rm-viewport[data-viewport="tablet"] .rm-pause-play')?.click();
    } finally {
      pause.restore();
      play.restore();
      frame.remove();
    }
  });

  it('keeps a selected slide video playing across breakpoints until Pause is pressed', async () => {
    const frame = await createResponsiveFrame(1280);
    const { contentWindow: win } = frame;
    const pause = sinon.stub(win.HTMLMediaElement.prototype, 'pause');
    const play = sinon.stub(win.HTMLMediaElement.prototype, 'play').resolves();
    const { block } = responsiveBlock(frame.contentDocument, 3, { video: true });
    const vp = (name) => block.querySelector(`.rm-viewport[data-viewport="${name}"]`);
    const isPlaying = (name) => vp(name).querySelector('.offset-filler').classList.contains('is-playing');
    const lastCallId = (stub, video) => Math.max(-1, ...stub.getCalls()
      .filter((call) => call.thisValue === video).map((call) => call.callId));
    const crossTo = async (width) => {
      frame.style.width = `${width}px`;
      await new Promise((resolve) => { setTimeout(resolve, 80); });
    };
    try {
      win.initRouterMarquee(block);
      await new Promise((resolve) => { setTimeout(resolve, 60); });
      vp('desktop').querySelector('.rm-arrow-next').click();
      expect(isPlaying('desktop')).to.be.true;

      await crossTo(768);
      const tabletSlide = vp('tablet').querySelectorAll('.rm-slide')[1];
      const tabletVideo = tabletSlide.querySelector('.rm-foreground video');
      expect(tabletSlide.classList.contains('is-active')).to.be.true;
      expect(lastCallId(play, tabletVideo)).to.be.greaterThan(lastCallId(pause, tabletVideo));
      expect(isPlaying('tablet')).to.be.true;
      expect(fillRunning(vp('tablet'), 1)).to.be.false;

      vp('tablet').querySelector('.rm-pause-play').click();
      expect(isPlaying('tablet')).to.be.false;
      play.resetHistory();
      await crossTo(1280);
      expect(play.thisValues).to.not.include(vp('desktop').querySelector('.rm-slide.is-active .rm-foreground video'));
      expect(isPlaying('desktop')).to.be.false;
    } finally {
      pause.restore();
      play.restore();
      frame.remove();
    }
  });

  it('stacks foreground media 32px from copy that hugs its content below desktop', async () => {
    for (const [width, classes] of [[393, ''], [768, ''], [393, 'media-bottom'], [768, 'media-bottom']]) {
      const frame = await createResponsiveFrame(width, { c2Styles: true });
      const { contentWindow: win } = frame;
      const pause = sinon.stub(win.HTMLMediaElement.prototype, 'pause');
      const play = sinon.stub(win.HTMLMediaElement.prototype, 'play').resolves();
      const withMedia = responsiveBlock(frame.contentDocument, 2, { video: true, classes }).block;
      const withoutMedia = responsiveBlock(frame.contentDocument, 2).block;
      try {
        win.initRouterMarquee(withMedia);
        win.initRouterMarquee(withoutMedia);
        await new Promise((resolve) => { setTimeout(resolve, 60); });
        const slide = initializedViewport(withMedia).querySelector('.rm-slide.is-active');
        const content = slide.querySelector('.rm-content');
        const media = slide.querySelector('.rm-foreground').getBoundingClientRect();
        const gap = classes
          ? media.top - content.lastElementChild.getBoundingClientRect().bottom
          : content.firstElementChild.getBoundingClientRect().top - media.bottom;
        expect(Math.round(gap), `${width}px ${classes} gap`).to.equal(32);
        if (classes) {
          const controls = initializedViewport(withMedia).querySelector('.rm-controls');
          expect(Math.round(controls.getBoundingClientRect().top - media.bottom), `${width}px media to controls`)
            .to.equal(0);
        }
        const plain = initializedViewport(withoutMedia).querySelector('.rm-slide.is-active .rm-content');
        expect(win.getComputedStyle(plain).minHeight, `${width}px plain copy`).to.not.equal('0px');
      } finally {
        pause.restore();
        play.restore();
        frame.remove();
      }
    }
  });

  it('keeps card colors independent of the parent theme', async () => {
    const style = document.createElement('style');
    style.textContent = `.section.dark { --s2a-color-gray-1000:#111; --s2a-color-gray-50:#eee; --s2a-color-gray-25:#fff; --s2a-color-content-default:#fff; --s2a-color-background-default:#222; }
      .section.light { --s2a-color-gray-1000:#111; --s2a-color-gray-50:#eee; --s2a-color-gray-25:#fff; --s2a-color-content-default:#111; --s2a-color-background-default:#fff; }`;
    style.textContent += await readFile({ path: '../../../libs/c2/blocks/router-marquee/router-marquee.css' });
    document.head.append(style);
    const sections = [];
    try {
      [['dark', 'light'], ['dark', ''], ['light', 'light'], ['light', '']]
        .forEach(([parentTheme, blockTheme]) => {
          const { section, block } = responsiveBlock(document, 2, { classes: blockTheme });
          section.classList.add(parentTheme);
          sections.push(section);
          init(block);
          const activeCard = initializedViewport(block).querySelector('.rm-card.is-active');
          expect(getComputedStyle(activeCard).color).to.equal('rgb(17, 17, 17)');
          expect(getComputedStyle(activeCard).backgroundColor).to.equal('rgb(255, 255, 255)');
        });
    } finally {
      sections.forEach((section) => {
        section.querySelectorAll('.rm-pause-play[aria-label="Pause"]').forEach((button) => button.click());
        section.remove();
      });
      style.remove();
    }
  });

  it('keeps heading-first body copy separate from the eyebrow and body options', async () => {
    const style = document.createElement('style');
    style.textContent = await readFile({ path: '../../../libs/c2/blocks/router-marquee/router-marquee.css' });
    document.head.append(style);
    const section = document.createElement('div');
    section.className = 'section';
    section.innerHTML = `<div class="router-marquee body-wrap-pretty">
      <div><div>mobile-viewport</div></div>
      <div>
        <div>
          <h2>Heading-first title</h2>
          <p>Body copy without an eyebrow.</p>
          <p><em><strong><a href="/action">Action</a></strong></em></p>
          <p><img src="/icons/card.svg" alt=""></p>
          <p><a href="/product">Product</a></p>
        </div>
        <div><picture><img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" alt=""></picture></div>
      </div>
    </div>`;
    document.body.append(section);
    try {
      const block = section.querySelector('.router-marquee');
      init(block);
      const slide = initializedViewport(block).querySelector('.rm-slide.is-active');
      const body = slide.querySelector('.rm-body');
      expect(slide.querySelector('.rm-eyebrow')).to.not.exist;
      expect(body.textContent.trim()).to.equal('Body copy without an eyebrow.');
      expect(getComputedStyle(body).display).to.not.equal('none');
      expect(block.classList.contains('body-wrap-pretty')).to.be.true;
      const title = slide.querySelector('.rm-title');
      const wraps = [['body-wrap-pretty', body, 'pretty'], ['body-wrap-balance', body, 'balance'],
        ['heading-wrap-balance', title, 'balance'], ['heading-wrap-pretty', title, 'pretty']];
      wraps.filter(([, , wrap]) => CSS.supports('text-wrap', wrap)).forEach(([variant, el, wrap]) => {
        block.classList.add(variant);
        expect(getComputedStyle(el).textWrap, variant).to.equal(wrap);
        block.classList.remove(variant);
      });
      expect(slide.querySelector('.rm-ctas')).to.exist;
      const viewport = initializedViewport(block);
      expect(viewport.querySelector('.rm-card-icon')).to.exist;
      expect(viewport.querySelector('.rm-card-label').textContent.trim()).to.equal('Product');
    } finally {
      section.querySelector('.rm-pause-play[aria-label="Pause"]')?.click();
      section.remove();
      style.remove();
    }
  });

  it('keeps all copy as body on heading-less slides', () => {
    const section = document.createElement('div');
    section.className = 'section';
    section.innerHTML = `<div class="router-marquee">
      <div><div>mobile-viewport</div></div>
      <div>
        <div>
          <p>First paragraph.</p>
          <p>Second paragraph.</p>
        </div>
        <div><picture><img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" alt=""></picture></div>
      </div>
    </div>`;
    document.body.append(section);
    try {
      const block = section.querySelector('.router-marquee');
      init(block);
      const slide = initializedViewport(block).querySelector('.rm-slide.is-active');
      expect(slide.querySelector('.rm-eyebrow')).to.not.exist;
      expect(slide.querySelectorAll('.rm-body p').length).to.equal(2);
    } finally {
      section.querySelector('.rm-pause-play[aria-label="Pause"]')?.click();
      section.remove();
    }
  });

  it('fires visible-slide analytics once for slides with and without headings', async () => {
    const frame = await createResponsiveFrame(1280);
    frame.style.position = 'fixed';
    frame.style.inset = '0 auto auto 0';
    const { contentWindow: win, contentDocument: doc } = frame;
    const track = sinon.spy();
    Object.defineProperty(win, '_satellite', { configurable: true, value: { track } });
    const sizeStyle = doc.createElement('style');
    sizeStyle.textContent = '.rm-viewport { height: 1600px; }';
    doc.head.append(sizeStyle);
    try {
      for (const mode of ['normal', 'missing']) {
        track.resetHistory();
        const { section, block } = responsiveBlock(doc, 1);
        section.setAttribute('daa-lh', 'analytics-test');
        block.querySelector(':scope > div + div > div').innerHTML = mode === 'missing'
          ? '<p>Eyebrow</p><p>Visible body copy.</p>'
          : '<p>Eyebrow</p><h2>Visible heading</h2><p>Visible body copy.</p>';
        const trailing = doc.createElement('div');
        trailing.style.height = '1200px';
        doc.body.append(trailing);
        try {
          win.scrollTo(0, 0);
          win.initRouterMarquee(block);
          const slide = block.querySelector(
            '.rm-viewport[data-viewport="desktop"] .rm-slide.is-active',
          );
          expect(slide.getBoundingClientRect().height).to.be.greaterThan(win.innerHeight);
          await waitFor(() => track.calledOnce, 2000, 50);
          win.scrollTo(0, 1800);
          await new Promise((resolve) => { setTimeout(resolve, 100); });
          win.scrollTo(0, 0);
          await new Promise((resolve) => { setTimeout(resolve, 150); });
          expect(track.calledOnce, mode).to.be.true;
          expect(track.firstCall.args[1].data._adobe_corpnew.digitalData
            .primaryEvent.eventInfo.eventName)
            .to.include('slideseen-1');
        } finally {
          section.querySelector('.rm-pause-play[aria-label="Pause"]')?.click();
          section.remove();
          trailing.remove();
          await new Promise((resolve) => {
            win.requestAnimationFrame(() => win.requestAnimationFrame(resolve));
          });
        }
      }
    } finally {
      frame.remove();
    }
  });

  it('updates native parallax ranges after surrounding and hero geometry changes', async () => {
    const preceding = document.createElement('div');
    preceding.className = 'section';
    preceding.style.height = '100px';
    document.body.prepend(preceding);
    const { section, block } = responsiveBlock(document, 2);
    section.classList.add('parallax-move-up-fast');
    section.style.height = '800px';
    const following = document.createElement('div');
    following.className = 'section';
    following.style.height = '500px';
    document.body.append(following);
    const measure = () => {
      let top = section.offsetTop;
      let { offsetParent } = section;
      while (offsetParent) {
        top += offsetParent.offsetTop;
        offsetParent = offsetParent.offsetParent;
      }
      const viewportHeight = window.innerHeight;
      const start = Math.max(0, top + section.offsetHeight - viewportHeight);
      return [`${start}px`, `${start + viewportHeight * 0.8}px`];
    };
    Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: window.innerHeight });
    try {
      init(block);
      await new Promise((resolve) => { setTimeout(resolve, 80); });
      const [initialStart] = measure();
      expect(section.style.getPropertyValue('--parallax-scroll-start')).to.equal(initialStart);

      preceding.style.height = '300px';
      following.style.height = '1400px';
      section.style.height = '900px';
      const expected = measure();
      await new Promise((resolve) => { setTimeout(resolve, 80); });
      expect(section.style.getPropertyValue('--parallax-scroll-start')).to.equal(expected[0]);
      expect(section.style.getPropertyValue('--parallax-scroll-end')).to.equal(expected[1]);
      expect(section.style.getPropertyValue('--parallax-scroll-start')).to.not.equal(initialStart);
    } finally {
      delete document.documentElement.clientHeight;
      section.querySelector('.rm-pause-play[aria-label="Pause"]')?.click();
      preceding.remove();
      section.remove();
      following.remove();
    }
  });

  it('keeps a full parallax range on short pages and follows late body padding', async () => {
    const { section, block } = responsiveBlock(document, 2);
    section.style.height = `${window.innerHeight}px`;
    const originalPadding = document.body.style.paddingTop;
    const innerHeight = Object.getOwnPropertyDescriptor(window, 'innerHeight');
    const px = (name) => parseFloat(section.style.getPropertyValue(name));
    Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: window.innerHeight });
    try {
      init(block);
      // Section metadata decorates after the block, so the parallax class arrives late.
      section.classList.add('parallax-move-up-fast');
      window.dispatchEvent(new Event('resize'));
      await new Promise((resolve) => { setTimeout(resolve, 80); });
      const initialStart = px('--parallax-scroll-start');
      // Even when the page cannot scroll that far yet, the range must not collapse into a jump.
      expect(px('--parallax-scroll-end') - initialStart)
        .to.be.closeTo(window.innerHeight * 0.8, 1);

      // The gnav promo bar offsets the page with body padding after the hero has rendered.
      document.body.style.paddingTop = '72px';
      await new Promise((resolve) => { setTimeout(resolve, 80); });
      expect(px('--parallax-scroll-start')).to.equal(initialStart + 72);

      const end = px('--parallax-scroll-end');
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: window.innerHeight + 100 });
      window.dispatchEvent(new Event('resize'));
      await new Promise((resolve) => { setTimeout(resolve, 80); });
      expect(px('--parallax-scroll-start')).to.equal(initialStart + 72);
      expect(px('--parallax-scroll-end')).to.equal(end);
    } finally {
      Object.defineProperty(window, 'innerHeight', innerHeight);
      delete document.documentElement.clientHeight;
      section.querySelector('.rm-pause-play[aria-label="Pause"]')?.click();
      document.body.style.paddingTop = originalPadding;
      section.remove();
    }
  });

  it('leaves the parallax range to scroll-animations.js without animation-timeline support', async () => {
    const { supports } = CSS;
    const stub = sinon.stub(CSS, 'supports')
      .callsFake((...args) => args[0] !== 'animation-timeline: view()' && supports.apply(CSS, args));
    const { section, block } = responsiveBlock(document, 2);
    section.classList.add('parallax-move-up-fast');
    try {
      init(block);
      await new Promise((resolve) => { setTimeout(resolve, 80); });
      expect(section.style.getPropertyValue('--parallax-scroll-start')).to.equal('');
      expect(section.style.getPropertyValue('--parallax-sticky-top')).to.equal('');
    } finally {
      stub.restore();
      section.querySelector('.rm-pause-play[aria-label="Pause"]')?.click();
      section.remove();
    }
  });

  it('keeps the real router fallback active after resize and refreshes its section origin', async () => {
    const frame = await createResponsiveFrame(1280);
    const { contentDocument: doc, contentWindow: win } = frame;
    const source = await readFile({ path: '../../../libs/c2/scroll-animations.js' });
    const script = doc.createElement('script');
    script.textContent = source
      .replace(
        'const persistentScrollTasks = [];',
        'const persistentScrollTasks = []; window.persistentScrollTasks = persistentScrollTasks;',
      )
      .replace('function getStaticDocTop(section) {', 'function getStaticDocTop(section) { window.getRouterFallbackDocTop = getStaticDocTop;')
      .replace(
        'docTop = getStaticDocTop(section);\n        update',
        'docTop = getStaticDocTop(section); window.lastRouterTop = docTop;\n        update',
      )
      .replace(
        'const t = Math.max(0, Math.min(1, (\n          scroll - Math.max(0, docTop',
        'window.lastRouterStart = Math.max(0, docTop + section.offsetHeight - window.innerHeight); window.lastRouterScroll = scroll; const t = Math.max(0, Math.min(1, (\n          scroll - Math.max(0, docTop',
      )
      .replace('export default function init()', 'window.initRouterFallback = function init()');
    doc.body.append(script);
    try {
      expect(win.initRouterFallback).to.be.a('function');
      const preceding = doc.createElement('div');
      preceding.className = 'section';
      preceding.style.height = '400px';
      const section = doc.createElement('div');
      section.className = 'section parallax-move-up-fast';
      section.style.height = '1200px';
      section.style.setProperty('--parallax-dim-max', '0.5');
      section.dataset.parallaxStart = 'bottom';
      const following = doc.createElement('div');
      following.className = 'section';
      following.style.height = '2000px';
      doc.body.append(preceding, section, following);
      let initialTop = section.offsetTop;
      let { offsetParent } = section;
      while (offsetParent) {
        initialTop += offsetParent.offsetTop;
        offsetParent = offsetParent.offsetParent;
      }
      const initialStart = initialTop + section.offsetHeight - win.innerHeight;
      win.lenis = null;
      win.initRouterFallback();
      win.scrollTo(0, initialStart + 100);
      win.persistentScrollTasks[0](initialStart + 100);
      await new Promise((resolve) => { setTimeout(resolve, 60); });
      const overlay = section.lastElementChild;
      const overlays = () => [...section.children].filter((child) => child.style.pointerEvents === 'none');
      expect(section.style.position).to.equal('sticky');
      expect(overlay.style.pointerEvents).to.equal('none');
      expect(Number(win.getComputedStyle(overlay).opacity), `scrollY=${win.scrollY}, start=${initialStart}, top=${section.style.top}`)
        .to.be.greaterThan(0);

      frame.style.width = '1281px';
      win.dispatchEvent(new win.Event('resize'));
      expect(win.persistentScrollTasks.length).to.equal(1);
      win.persistentScrollTasks[0](initialStart + 100);
      await new Promise((resolve) => { setTimeout(resolve, 60); });
      expect(section.style.position).to.equal('sticky');
      expect(overlays().length).to.equal(1);
      expect(Number(win.getComputedStyle(overlay).opacity)).to.be.greaterThan(0);

      const previousTop = win.getRouterFallbackDocTop(section);
      preceding.style.height = '2000px';
      const currentTop = win.getRouterFallbackDocTop(section);
      expect(currentTop).to.be.greaterThan(previousTop);
      await waitFor(() => win.lastRouterTop === currentTop, 2000, 20);
      await new Promise((resolve) => { setTimeout(resolve, 80); });
      const expectedStart = Math.max(0, currentTop + section.offsetHeight - win.innerHeight);
      const expectedProgress = Math.max(
        0,
        Math.min(1, (win.scrollY - expectedStart) / (win.innerHeight * 0.8)),
      );
      expect(win.lastRouterStart).to.equal(expectedStart);
      expect(win.lastRouterScroll).to.equal(win.scrollY);
      expect(
        Number(win.getComputedStyle(overlay).opacity),
      ).to.be.closeTo(0.5 * expectedProgress, 0.001);
      const expectedTravel = Math.round(win.innerHeight * 0.35 * expectedProgress);
      expect(section.style.top).to.equal(
        `${Math.min(0, win.innerHeight - section.offsetHeight) - expectedTravel}px`,
      );

      const { top } = section.style;
      Object.defineProperty(win, 'innerHeight', { configurable: true, value: win.innerHeight + 100 });
      win.persistentScrollTasks[0](win.scrollY);
      expect(section.style.top).to.equal(top);
    } finally {
      frame.remove();
    }
  });

  it('preserves rounded scroll timing for non-router parallax sections', async () => {
    const frame = await createResponsiveFrame(1280);
    const { contentDocument: doc, contentWindow: win } = frame;
    try {
      Object.defineProperty(win, 'innerHeight', { configurable: true, value: 907 });
      const section = doc.createElement('div');
      section.className = 'section parallax-move-up-fast';
      section.style.height = '1000px';
      section.style.setProperty('--parallax-dim-max', '0.75');
      doc.body.append(section);
      const source = await readFile({ path: '../../../libs/c2/scroll-animations.js' });
      const script = doc.createElement('script');
      script.textContent = source
        .replace('const scrollTasks = [];', 'const scrollTasks = []; window.scrollTasks = scrollTasks;')
        .replace('export default function init()', 'window.initScrollFallback = function init()');
      doc.body.append(script);
      win.lenis = null;
      win.initScrollFallback();
      win.scrollTasks[0](section.offsetTop + 100);
      expect(Number(win.getComputedStyle(section.lastElementChild).opacity))
        .to.be.closeTo((0.75 * 100) / Math.round(907 * 0.8), 0.000001);
    } finally {
      frame.remove();
    }
  });
});

/** Same as slideHtml, but with a background video poster. */
const slideWithVideo = (title) => `
  <div>
    <div>
      <h1>${title}</h1>
      <p><a class="merch" href="https://mas.adobe.com/studio.html#field=promo">promo</a></p>
      <p><em><strong><a href="/cta">CTA</a></strong></em></p>
    </div>
    <div><video poster="/media/${title}.png"></video></div>
  </div>`;

describe('router-marquee promo placeholder slide', () => {
  let block;

  before(async () => {
    const { setConfig } = await import('../../../libs/utils/utils.js');
    setConfig({ codeRoot: '/libs', miloLibs: '/libs' });
    // registers the shared watchPromoPlaceholders listener that performs the reveal
    const { initMasField } = await import('../../../libs/blocks/merch/merch.js');
    const probe = document.createElement('a');
    probe.href = 'https://mas.adobe.com/studio.html#';
    await initMasField(probe);
  });

  afterEach(() => {
    block?.closest('.section')?.remove();
    block = null;
  });

  it('marks the variant-designated slide and its nav card as one placeholder group', () => {
    block = buildBlock(`${slideHtml('One')}${slideHtml('Promo')}`, 'promo-placeholder-slide-2');
    init(block);

    viewports(block).forEach((vp) => {
      const slides = [...vp.querySelectorAll('.rm-slide')];
      const cards = [...vp.querySelectorAll('.rm-card')];
      expect(slides.length).to.equal(2);
      expect(cards.length).to.equal(2);
      expect(slides[1].classList.contains('promo-placeholder')).to.be.true;
      expect(cards[1].classList.contains('promo-placeholder')).to.be.true;
      expect(cards[1].dataset.promoGroup).to.equal(slides[1].dataset.promoGroup);
      // the first visible slide is the active one
      expect(slides[0].classList.contains('is-active')).to.be.true;
      expect(slides[1].classList.contains('is-active')).to.be.false;
      expect(cards[0].classList.contains('is-active')).to.be.true;
    });
  });

  it('lets merch.js reveal the slide and its card on a resolved promotion', () => {
    block = buildBlock(`${slideHtml('One')}${slideHtml('Promo')}`, 'promo-placeholder-slide-2');
    init(block);

    viewports(block).forEach((vp) => {
      const slide = pendingSlide(vp);
      resolveField(slide, { promo: true });

      const cards = [...vp.querySelectorAll('.rm-card')];
      expect(slide.classList.contains('promo-resolved')).to.be.true;
      expect(cards[1].classList.contains('promo-resolved')).to.be.true;
      // revealing must not steal the active slide
      expect(slide.classList.contains('is-active')).to.be.false;
      expect(cards[0].classList.contains('is-active')).to.be.true;
    });
  });

  it('activates the first slide when its promotion resolves', async () => {
    block = buildBlock(`${slideHtml('Promo')}${slideHtml('Two')}`, 'promo-placeholder-slide-1');
    init(block);

    const activeVp = initializedViewport(block);
    const slides = [...activeVp.querySelectorAll('.rm-slide')];
    const cards = [...activeVp.querySelectorAll('.rm-card')];
    expect(slides[1].classList.contains('is-active')).to.be.true;

    resolveField(slides[0], { promo: true });
    await nextFrame();

    expect(slides[0].classList.contains('promo-resolved')).to.be.true;
    expect(slides[0].classList.contains('is-active')).to.be.true;
    expect(slides[1].classList.contains('is-active')).to.be.false;
    expect(cards[0].classList.contains('is-active')).to.be.true;
    expect(cards[0].getAttribute('aria-selected')).to.equal('true');
  });

  it('starts on the first promo slide when it resolved before initialization', () => {
    block = buildBlock(`${slideHtml('Promo')}${slideHtml('Two')}`, 'promo-placeholder-slide-1');
    const authoredPromoSlide = block.querySelectorAll(':scope > div')[1];
    resolveField(authoredPromoSlide, { promo: true });

    init(block);

    viewports(block).forEach((vp) => {
      const slides = [...vp.querySelectorAll('.rm-slide')];
      const cards = [...vp.querySelectorAll('.rm-card')];
      expect(slides[0].classList.contains('promo-resolved')).to.be.true;
      expect(slides[0].classList.contains('is-active')).to.be.true;
      expect(slides[1].classList.contains('is-active')).to.be.false;
      expect(cards[0].classList.contains('promo-resolved')).to.be.true;
      expect(cards[0].getAttribute('aria-selected')).to.equal('true');
    });
  });

  it('restarts autoplay from the first slide after its promotion resolves', async () => {
    block = buildBlock(`${slideHtml('Promo')}${slideHtml('Two')}`, 'promo-placeholder-slide-1');
    init(block);

    const activeVp = initializedViewport(block);
    const slides = [...activeVp.querySelectorAll('.rm-slide')];
    await nextFrame();
    expect(fillRunning(activeVp, 1)).to.be.true;

    resolveField(slides[0], { promo: true });
    await nextFrame();

    expect(fillRunning(activeVp, 0)).to.be.true;
    expect(fillRunning(activeVp, 1)).to.be.false;
  });

  it('keeps autoplay paused when the first promotion resolves', async () => {
    block = buildBlock(`${slideHtml('Promo')}${slideHtml('Two')}`, 'promo-placeholder-slide-1');
    init(block);

    const activeVp = initializedViewport(block);
    const slides = [...activeVp.querySelectorAll('.rm-slide')];
    await nextFrame();
    activeVp.querySelector('.rm-pause-play').click();

    resolveField(slides[0], { promo: true });
    await nextFrame();

    expect(slides[0].classList.contains('is-active')).to.be.true;
    expect(fillRunning(activeVp, 0)).to.be.false;
    expect(activeVp.querySelector('.rm-pause-play').getAttribute('aria-label')).to.equal('Play');
  });

  it('does not start autoplay under reduced motion when the first promotion resolves', async () => {
    const realMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query) => {
      if (query === '(prefers-reduced-motion: reduce)') {
        return { matches: true, addEventListener() {}, removeEventListener() {} };
      }
      return realMatchMedia(query);
    };

    try {
      block = buildBlock(`${slideHtml('Promo')}${slideHtml('Two')}`, 'promo-placeholder-slide-1');
      init(block);

      const activeVp = initializedViewport(block);
      const slides = [...activeVp.querySelectorAll('.rm-slide')];
      await nextFrame();
      resolveField(slides[0], { promo: true });
      await nextFrame();

      expect(slides[0].classList.contains('is-active')).to.be.true;
      expect(fillRunning(activeVp, 0)).to.be.false;
      expect(activeVp.querySelector('.rm-pause-play').getAttribute('aria-label')).to.equal('Play');
    } finally {
      window.matchMedia = realMatchMedia;
    }
  });

  it('carries the resolved first promo slide across breakpoints', async () => {
    const realMatchMedia = window.matchMedia.bind(window);
    let viewport = 'mobile';
    const media = (matches) => ({ matches, addEventListener() {}, removeEventListener() {} });
    window.matchMedia = (query) => {
      if (query === '(width >= 1280px)' || query === '(min-width: 1280px)') {
        return media(viewport === 'desktop');
      }
      if (query === '(width >= 768px)') return media(viewport !== 'mobile');
      return realMatchMedia(query);
    };

    try {
      block = buildBlock(`${slideHtml('Promo')}${slideHtml('Two')}`, 'promo-placeholder-slide-1');
      init(block);

      viewports(block).forEach((vp) => resolveField(pendingSlide(vp), { promo: true }));
      await nextFrame();
      const mobile = block.querySelector('.rm-viewport[data-viewport="mobile"]');
      expect(mobile.querySelectorAll('.rm-slide')[0].classList.contains('is-active')).to.be.true;

      viewport = 'desktop';
      window.dispatchEvent(new Event('resize'));
      await nextFrame();

      const desktop = block.querySelector('.rm-viewport[data-viewport="desktop"]');
      expect(desktop.querySelectorAll('.rm-slide')[0].classList.contains('is-active')).to.be.true;
      expect(desktop.querySelectorAll('.rm-card')[0].getAttribute('aria-selected')).to.equal('true');
    } finally {
      window.matchMedia = realMatchMedia;
    }
  });

  it('keeps the slide hidden when the field resolves without a promotion', () => {
    block = buildBlock(`${slideHtml('One')}${slideHtml('Promo')}`, 'promo-placeholder-slide-2');
    init(block);

    viewports(block).forEach((vp) => {
      resolveField(pendingSlide(vp), { promo: false });
      expect(vp.querySelectorAll('.promo-resolved').length).to.equal(0);
      expect(pendingSlide(vp)).to.exist;
    });
  });

  it('leaves a block without the variant untouched', () => {
    block = buildBlock(`${slideHtml('One')}${slideHtml('Two')}`);
    init(block);

    viewports(block).forEach((vp) => {
      expect(vp.querySelectorAll('.promo-placeholder').length).to.equal(0);
      expect(vp.querySelectorAll('.rm-slide').length).to.equal(2);
    });
  });

  it('keeps the video poster on the first visible slide when the promo slide is first', () => {
    block = buildBlock(`${slideWithVideo('One')}${slideWithVideo('Two')}`, 'promo-placeholder-slide-1');
    init(block);

    viewports(block).forEach((vp) => {
      const slides = [...vp.querySelectorAll('.rm-slide')];
      expect(slides[0].classList.contains('promo-placeholder')).to.be.true;
      expect(slides[1].classList.contains('is-active')).to.be.true;
      // a display:none promo slide must not hold the only poster
      expect(slides[0].querySelector('video').hasAttribute('poster')).to.be.false;
      expect(slides[1].querySelector('video').hasAttribute('poster')).to.be.true;
    });
  });

  it('mirrors an existing poster attribute as the video background on load', () => {
    block = buildBlock(`${slideWithVideo('One')}${slideWithVideo('Two')}`);
    init(block);

    const video = initializedViewport(block).querySelector('.rm-slide.is-active video');
    expect(video.dataset.rmPoster).to.be.undefined;
    expect(video.dataset.loaded).to.equal('true');
    expect(video.style.backgroundImage).to.include('/media/One.png');
  });

  it('keeps analytics slide indexes stable before and after the reveal', () => {
    block = buildBlock(`${slideHtml('One')}${slideHtml('Promo')}${slideHtml('Three')}`, 'promo-placeholder-slide-2');
    init(block);

    // only the viewport matching the current breakpoint is analytics-initialized
    const initialized = viewports(block).find((vp) => vp.querySelector('.rm-slide[daa-lh]'));
    const labels = [...initialized.querySelectorAll('.rm-slide')].map((s) => s.getAttribute('daa-lh'));
    expect(labels).to.deep.equal(['b1|rm-slide', 'b2|rm-slide', 'b3|rm-slide']);

    resolveField(pendingSlide(initialized), { promo: true });
    const after = [...initialized.querySelectorAll('.rm-slide')].map((s) => s.getAttribute('daa-lh'));
    expect(after).to.deep.equal(labels);
  });
});

describe('Router Marquee — autoplay first-frame gating', () => {
  let clock;
  let capturedFrameCb;
  let origRvfc;
  let origPlay;
  let origLoad;
  let origAdd;

  const activeVpName = () => {
    if (window.matchMedia('(width >= 1280px)').matches) return 'desktop';
    if (window.matchMedia('(width >= 768px)').matches) return 'tablet';
    return 'mobile';
  };
  const activeVp = (block) => block.querySelector(`.rm-viewport[data-viewport="${activeVpName()}"]`);
  const bars = (block) => [...activeVp(block).querySelectorAll('.rm-card-progress-bar')];
  // startFill sets a `transform <AUTOPLAY_MS>ms linear` transition; use that as the signal
  // that autoplay actually began for a given slide index.
  const isFillRunning = (block, i) => (bars(block)[i]?.style.transition || '').includes(`${AUTOPLAY_MS}ms`);
  const activeIndex = (block) => [...activeVp(block).querySelectorAll('.rm-slide')]
    .findIndex((s) => s.classList.contains('is-active'));

  beforeEach(() => {
    clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    capturedFrameCb = null;
    // Capture the first-frame callback instead of firing it, so the test decides when
    // (if ever) the hero video presents its first frame.
    origRvfc = window.HTMLVideoElement.prototype.requestVideoFrameCallback;
    window.HTMLVideoElement.prototype.requestVideoFrameCallback = function reqFrame(cb) {
      capturedFrameCb = cb;
      return 1;
    };
    origPlay = window.HTMLMediaElement.prototype.play;
    window.HTMLMediaElement.prototype.play = () => Promise.resolve();
    origLoad = window.HTMLMediaElement.prototype.load;
    window.HTMLMediaElement.prototype.load = () => {};
    // The block's only media error/loadeddata listeners are the first-frame kick; drop them
    // so the captured rVFC callback and the fallback timer are the sole ways autoplay starts.
    origAdd = window.HTMLMediaElement.prototype.addEventListener;
    window.HTMLMediaElement.prototype.addEventListener = function add(type, cb, opts) {
      if (['error', 'loadeddata', 'stalled'].includes(type)) return undefined;
      return origAdd.call(this, type, cb, opts);
    };
  });

  afterEach(() => {
    window.HTMLVideoElement.prototype.requestVideoFrameCallback = origRvfc;
    window.HTMLMediaElement.prototype.play = origPlay;
    window.HTMLMediaElement.prototype.load = origLoad;
    window.HTMLMediaElement.prototype.addEventListener = origAdd;
    clock.restore();
  });

  const setup = async (prepare) => {
    // Let IntersectionObserver entries queued by earlier tests' blocks deliver before this
    // init replaces the module-level SLIDE_ANALYTICS they index into.
    await new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
    document.body.innerHTML = await readFile({ path: './mocks/video.html' });
    prepare?.(document.body);
    const block = document.querySelector('.router-marquee');
    init(block);
    return block;
  };

  it('gates on a foreground hero video when the slide has no background video', async () => {
    const block = await setup((root) => root.querySelectorAll('.video-container').forEach((media) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'foreground-media';
      media.before(wrapper);
      wrapper.append(media);
    }));
    const slide = activeVp(block).querySelector('.rm-slide.is-active');
    expect(slide.querySelector('.rm-background video')).to.not.exist;
    expect(slide.querySelector('.rm-foreground video')).to.exist;
    expect(capturedFrameCb).to.be.a('function');
    clock.tick(AUTOPLAY_MS + 100);
    expect(isFillRunning(block, 0)).to.be.false;
    capturedFrameCb();
    expect(isFillRunning(block, 0)).to.be.true;
  });

  it('does not start autoplay before the hero video presents its first frame', async () => {
    const block = await setup();
    expect(capturedFrameCb).to.be.a('function');
    // Past a full autoplay cycle but under the fallback: with the frame withheld, nothing runs.
    clock.tick(AUTOPLAY_MS + 100);
    expect(isFillRunning(block, 0)).to.be.false;
    expect(activeIndex(block)).to.equal(0);
  });

  it('starts the fill and advance timer once the first frame fires', async () => {
    const block = await setup();
    expect(isFillRunning(block, 0)).to.be.false;
    capturedFrameCb();
    expect(isFillRunning(block, 0)).to.be.true;
    clock.tick(AUTOPLAY_MS);
    expect(activeIndex(block)).to.equal(1);
  });

  it('falls back to starting autoplay after the timeout when no frame fires', async () => {
    const block = await setup();
    clock.tick(FIRST_FRAME_FALLBACK_MS - 1);
    expect(isFillRunning(block, 0)).to.be.false;
    clock.tick(1);
    expect(isFillRunning(block, 0)).to.be.true;
  });

  it('lets the first frame govern advance timing when resumed during the gate', async () => {
    const block = await setup();
    const btn = activeVp(block).querySelector('.rm-pause-play');
    btn.click(); // pause
    btn.click(); // resume -> schedules an advance at t+AUTOPLAY_MS
    clock.tick(2000);
    capturedFrameCb(); // first frame at t=2000 -> advance timer should re-anchor to t=7000
    // At t=AUTOPLAY_MS the stray resume-timer must NOT have advanced the slide.
    clock.tick(AUTOPLAY_MS - 2000);
    expect(activeIndex(block)).to.equal(0);
    // The frame-anchored timer advances at t=2000+AUTOPLAY_MS.
    clock.tick(2000);
    expect(activeIndex(block)).to.equal(1);
  });
});

describe('router-marquee light variant, ctas and foreground media', () => {
  // Let IntersectionObserver entries queued by earlier tests' blocks deliver before this
  // init replaces the module-level SLIDE_ANALYTICS they index into.
  const loadMock = async (path, { light = false } = {}) => {
    await new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
    document.body.innerHTML = await readFile({ path });
    const block = document.querySelector('.router-marquee');
    if (light) block.classList.add('light');
    init(block);
    return block;
  };

  it('marks ctas dark by default', async () => {
    const block = await loadMock('./mocks/foreground.html');

    expect(mobileVp(block).querySelector('.rm-ctas').classList.contains('dark')).to.be.true;
  });

  it('drops the dark cta styling for the light variant', async () => {
    const block = await loadMock('./mocks/foreground.html', { light: true });

    expect(mobileVp(block).querySelector('.rm-ctas').classList.contains('dark')).to.be.false;
  });

  it('splits the first of two authored images into a foreground layer above the copy', async () => {
    const block = await loadMock('./mocks/foreground.html');

    const slide = mobileVp(block).querySelector('.rm-slide');
    const foreground = slide.querySelector('.rm-content-wrapper > .rm-foreground');
    expect(foreground).to.exist;
    // the foreground sits before the copy within the wrapper
    expect(foreground.nextElementSibling.classList.contains('rm-content')).to.be.true;
    // first authored image becomes the foreground, the second stays as the background
    expect(foreground.querySelector(':scope > picture img').getAttribute('alt')).to.equal('foreground');
    expect(slide.querySelector('.rm-background > picture img').getAttribute('alt')).to.equal('background');
  });

  it('does not add a foreground layer when a slide authors a single image', async () => {
    const block = await loadMock('./mocks/default.html');

    mobileVp(block).querySelectorAll('.rm-slide').forEach((slide) => {
      expect(slide.querySelector('.rm-foreground')).to.not.exist;
    });
  });
});

describe('router-marquee delivered media and explicit text actions', () => {
  const videoUrl = 'https://www.adobe.com/assets/media_tour.mp4?quality=hd#autoplay';
  const posterUrl = 'https://www.adobe.com/assets/tour-poster.webp';
  const picture = (alt) => `<picture><img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" alt="${alt}"></picture>`;
  const posterAnchor = `<p><a href="${videoUrl}"><picture><img src="${posterUrl}" alt="Tour"></picture></a></p>`;
  const row = (media, foreground, copy = '<h2>Tour</h2><p>Body copy.</p>') => `<div>
    <div>${copy}</div><div>${media}</div>${foreground === undefined ? '' : `<div>${foreground}</div>`}
  </div>`;
  let block;

  const mount = async (rows, classes = '') => {
    await nextFrame();
    await nextFrame();
    block = buildBlock(rows);
    block.classList.add(...classes.split(' ').filter(Boolean));
    init(block);
    return initializedViewport(block);
  };

  beforeEach(() => {
    sinon.stub(HTMLMediaElement.prototype, 'load');
    sinon.stub(HTMLMediaElement.prototype, 'play').resolves();
    sinon.stub(HTMLMediaElement.prototype, 'pause');
  });
  afterEach(() => {
    block?.closest('.section')?.remove();
    sinon.restore();
  });

  it('normalizes the delivered poster anchor without separating its poster from the MP4', async () => {
    const viewport = await mount(
      row(`${posterAnchor}<p>${picture('background')}</p>`)
        + row(`${posterAnchor}<p>${picture('next background')}</p>`),
    );
    const slide = viewport.querySelector('.rm-slide.is-active');
    const video = slide.querySelector('.rm-foreground > video');
    expect(video).to.exist;
    expect(video.querySelector('source').getAttribute('src')).to.equal(videoUrl);
    expect(video.getAttribute('poster')).to.equal(posterUrl);
    expect(video.controls).to.be.false;
    expect(video.getAttribute('tabindex')).to.equal('-1');
    expect(slide.querySelector('.rm-background > picture img').alt).to.equal('background');
    expect(slide.querySelector(`a[href="${videoUrl}"]`)).to.not.exist;
    expect(slide.querySelectorAll('video').length).to.equal(1);
    block.querySelectorAll('.rm-slide:not(.is-active) video, .rm-viewport:not([data-viewport="'
      + `${viewport.dataset.viewport}"]) video`).forEach((inactive) => {
      expect(inactive.querySelector('source')).to.not.exist;
      expect(inactive.getAttribute('src')).to.be.null;
      expect(inactive.getAttribute('poster')).to.be.null;
      expect(inactive.dataset.lazySrc).to.equal(videoUrl);
    });
    block.dispatchEvent(new CustomEvent('mas:ready', { bubbles: true }));
    await nextFrame();
    expect(slide.querySelectorAll('video').length).to.equal(1);
    expect(slide.querySelectorAll('.pause-play-wrapper')).to.have.length(0);
  });

  it('keeps a background video out of native controls and the tab order', async () => {
    const viewport = await mount(row(`<video controls src="${videoUrl}"></video>`)
      + row(`<p>${picture('next background')}</p>`));
    const video = viewport.querySelector('.rm-slide .rm-background video');
    expect(video.controls).to.be.false;
    expect(video.getAttribute('tabindex')).to.equal('-1');
  });

  it('autoplays foreground video and pauses/resumes it with the router control', async () => {
    const viewport = await mount(
      row(`${posterAnchor}<p>${picture('background')}</p>`)
        + row(`${posterAnchor}<p>${picture('next background')}</p>`),
    );
    const video = viewport.querySelector('.rm-slide.is-active .rm-foreground video');
    expect(HTMLMediaElement.prototype.play.calledOn(video)).to.be.true;
    const routerButton = viewport.querySelector('.rm-pause-play');
    HTMLMediaElement.prototype.pause.resetHistory();
    routerButton.click();
    expect(HTMLMediaElement.prototype.pause.calledOn(video)).to.be.true;
    HTMLMediaElement.prototype.play.resetHistory();
    routerButton.click();
    expect(HTMLMediaElement.prototype.play.calledOn(video)).to.be.true;
  });

  it('toggles the router control from its state, not its aria-label text', async () => {
    const viewport = await mount(
      row(`${posterAnchor}<p>${picture('background')}</p>`)
        + row(`${posterAnchor}<p>${picture('next background')}</p>`),
    );
    const routerButton = viewport.querySelector('.rm-pause-play');
    const filler = routerButton.querySelector('.offset-filler');
    routerButton.click();
    expect(filler.classList.contains('is-playing')).to.be.false;
    routerButton.setAttribute('aria-label', 'Abspielen');
    routerButton.click();
    expect(filler.classList.contains('is-playing')).to.be.true;
  });

  it('plays a user-selected slide video unless the router control stopped playback', async () => {
    const viewport = await mount(
      row(`<p>${picture('first background')}</p>`)
        + row(`${posterAnchor}<p>${picture('background')}</p>`)
        + row(`<p>${picture('third background')}</p>`),
    );
    const { play, pause } = HTMLMediaElement.prototype;
    const routerButton = viewport.querySelector('.rm-pause-play');
    const next = viewport.querySelector('.rm-arrow-next');
    const video = viewport.querySelectorAll('.rm-slide')[1].querySelector('.rm-foreground video');

    play.resetHistory();
    next.click();
    expect(play.calledOn(video)).to.be.true;
    expect(routerButton.getAttribute('aria-label')).to.equal('Pause');

    pause.resetHistory();
    routerButton.click();
    expect(pause.calledOn(video)).to.be.true;
    expect(routerButton.getAttribute('aria-label')).to.equal('Play');

    next.click();
    next.click();
    play.resetHistory();
    next.click();
    expect(play.calledOn(video)).to.be.false;
    expect(routerButton.getAttribute('aria-label')).to.equal('Play');
  });

  it('primes every foreground video metadata so a slide arrives at its final size', async () => {
    const css = await readFile({ path: '../../../libs/c2/blocks/router-marquee/router-marquee.css' });
    const viewport = await mount(
      row(`<p>${picture('first background')}</p>`)
        + row(`<p>${picture('second background')}</p>`)
        + row(`${posterAnchor}<p>${picture('far background')}</p>`),
    );
    await new Promise((resolve) => { setTimeout(resolve, 60); });
    const slides = viewport.querySelectorAll('.rm-slide');
    const far = slides[2].querySelector('.rm-foreground video');
    expect(far.querySelector('source')?.getAttribute('src')).to.equal(videoUrl);
    expect(far.preload).to.equal('metadata');
    expect(far.dataset.loaded).to.be.undefined;
    expect(far.style.aspectRatio).to.equal('');
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);
    try {
      expect(getComputedStyle(far).aspectRatio).to.equal('16 / 9');
      Object.defineProperty(far, 'videoWidth', { value: 984 });
      Object.defineProperty(far, 'videoHeight', { value: 1200 });
      far.dispatchEvent(new Event('loadedmetadata'));
      expect(far.style.aspectRatio).to.equal('984 / 1200');
      expect(getComputedStyle(far).aspectRatio).to.equal('984 / 1200');
      expect(getComputedStyle(far).objectFit).to.equal('cover');
    } finally {
      style.remove();
    }

    viewport.querySelector('.rm-arrow-next').click();
    viewport.querySelector('.rm-arrow-next').click();
    expect(far.preload).to.equal('auto');
    expect(far.querySelectorAll('source')).to.have.length(1);
  });

  it('splits mixed logical media in authored order and keeps source-only raw video lazy', async () => {
    await mount(row(`${picture('foreground')}<video><source src="${videoUrl}"></video>`)
      + row(`<video src="${videoUrl}"></video>${picture('background')}`));
    viewports(block).forEach((viewport) => {
      const [imageFirst, videoFirst] = viewport.querySelectorAll('.rm-slide');
      expect(imageFirst.querySelector('.rm-foreground picture img').alt).to.equal('foreground');
      expect(imageFirst.querySelector('.rm-background video').dataset.lazySrc).to.equal(videoUrl);
      expect(videoFirst.querySelector('.rm-foreground > video').dataset.lazySrc).to.equal(videoUrl);
      expect(videoFirst.querySelector('.rm-background picture img').alt).to.equal('background');
    });
  });

  it('does not inherit unused third cells', async () => {
    await mount(`${row(picture('mobile background'), picture('unused third cell'))}
      <div><div>tablet-viewport</div></div>${row('', '', '')}`);
    const tablet = block.querySelector('.rm-viewport[data-viewport="tablet"]');
    expect(tablet.querySelector('.rm-background picture img').alt).to.equal('mobile background');
    expect(tablet.querySelector('.rm-foreground')).to.not.exist;
    expect(tablet.querySelector('img[alt="unused third cell"]')).to.not.exist;
  });

  it('classifies marked text-only actions without promoting ordinary body links', async () => {
    const slide = (await mount(row(picture('background'), undefined, `<h2>Links</h2>
      <p>Body <a href="/inline">inline link</a>.</p>
      <p><a href="/ordinary">Ordinary link</a></p>
      <p><em><a href="/creativecloud.html?test=1#_button-text"
        daa-ll="learn">Learn more</a></em></p>`))).querySelector('.rm-slide');
    const text = slide.querySelector('.rm-ctas > .rm-cta-text');
    expect(text).to.exist;
    expect(text.matches('.con-button, .rm-cta-primary')).to.be.false;
    expect(text.getAttribute('href')).to.equal('/creativecloud.html?test=1');
    expect(text.getAttribute('daa-ll')).to.equal('learn');
    expect(slide.querySelector('.rm-body a[href="/inline"]')).to.exist;
    expect(slide.querySelector('.rm-body a[href="/ordinary"]')).to.exist;
    expect(slide.querySelectorAll('.rm-ctas a')).to.have.length(1);
  });

  it('keeps all three action roles and strips only the text marker from modal identity', async () => {
    const ctas = (await mount(
      row('', undefined, `<h2>Actions</h2><p><em>
      <a href="/details?test=1#modal-tour#_button-text" data-modal-hash="#modal-tour#_button-text"
        data-modal-path="/modals/tour">Details</a>
      <strong><a href="/buy">Buy</a></strong><a href="/learn">Learn</a></em></p>`),
      'light show-cta actions-stacked',
    )).querySelector('.rm-ctas');
    expect(ctas.classList.contains('dark')).to.be.false;
    expect([...ctas.children].map((link) => link.textContent)).to.deep.equal([
      'Buy', 'Learn', 'Details',
    ]);
    expect(ctas.children[0].matches('.rm-cta-primary.con-button')).to.be.true;
    expect(ctas.children[1].matches('.con-button.outline:not(.rm-cta-primary)')).to.be.true;
    const text = ctas.children[2];
    expect(text.matches('.rm-cta-text:not(.con-button)')).to.be.true;
    expect(text.getAttribute('href')).to.equal('/details?test=1#modal-tour');
    expect(text.dataset.modalHash).to.equal('#modal-tour');
    expect(text.dataset.modalPath).to.equal('/modals/tour');
  });

  it('collapses split MAS CTA segments without removing explicit or different actions', async () => {
    const ctas = (await mount(row('', undefined, `<h2>Actions</h2><p>
      <strong><a data-key="offer" href="/offer">Save</a></strong>
      <em><strong><a data-key="offer" href="/offer">Save</a></strong></em>
      <strong><a data-key="offer" href="/offer">Save</a></strong>
      <strong><a data-key="offer" href="/other">Other</a></strong>
      <a href="/offer">Save</a>
      <a data-key="offer" href="/offer#_button-text">Save</a>
      </p>`))).querySelector('.rm-ctas');
    expect([...ctas.querySelectorAll('a')].map((link) => link.textContent)).to.deep.equal([
      'Save', 'Other', 'Save', 'Save',
    ]);
    expect(ctas.querySelector('.rm-cta-primary').getAttribute('href')).to.equal('/offer');
    expect(ctas.querySelectorAll('.rm-cta-text')).to.have.length(3);
  });

  it('preserves an adjacent explicitly authored text CTA with the same MAS key', async () => {
    const links = [...(await mount(row('', undefined, `<h2>Actions</h2><p>
      <em><strong><a data-key="offer" href="/offer">Save</a></strong></em>
      <strong><a data-key="offer" href="/offer#_button-text">Save</a></strong>
      </p>`))).querySelectorAll('.rm-ctas a')];
    expect(links).to.have.length(2);
    expect(links[0].matches('.rm-cta-primary')).to.be.true;
    expect(links[1].matches('.rm-cta-text:not(.con-button)')).to.be.true;
    expect(links[1].getAttribute('href')).to.equal('/offer');
  });
});

// Runs merch.js' real late-CTA hoist, so a change to it that would strand a late CTA fails here.
describe('router-marquee with merch.js hoisting a late CTA', () => {
  before(async () => {
    const { setConfig } = await import('../../../libs/utils/utils.js');
    setConfig({ codeRoot: '/libs', miloLibs: '/libs' });
    const { initMasField } = await import('../../../libs/blocks/merch/merch.js');
    const probe = document.createElement('a');
    probe.href = 'https://mas.adobe.com/studio.html#';
    await initMasField(probe);
  });

  it('decorates both late CTAs once merch.js hoists them', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/pending-fields.html' });
    const block = document.querySelector('.router-marquee');
    init(block);
    const ctas = mobileVp(block).querySelector('.rm-slide .rm-ctas');
    resolveLate(ctas.querySelector('mas-field[field="ctas[primary]"]'), '<a href="https://www.adobe.com/trial">Free trial</a>');
    resolveLate(ctas.querySelector('mas-field[field="ctas[secondary]"]'), '<a href="https://www.adobe.com/buy">Buy now</a>');

    await waitFor(() => !ctas.querySelector('mas-field'), 2000, 20);
    const [primary, secondary] = ctas.children;
    expect(ctas.children.length).to.equal(2);
    expect(primary.matches('a.rm-cta-primary')).to.be.true;
    expect(primary.textContent).to.equal('Free trial');
    expect(secondary.matches('a.con-button.outline:not(.rm-cta-primary)')).to.be.true;
    expect(secondary.textContent).to.equal('Buy now');
  });
});

describe('router-marquee ctas whose mas-field resolves after decoration', () => {
  let block;

  const ctaSlide = (cta) => `
  <div>
    <div>
      <h1>Title</h1>
      <p>${cta}</p>
    </div>
    <div><p>background</p></div>
  </div>`;
  const lateField = '<em><strong><mas-field field="cta"><aem-fragment></aem-fragment></mas-field></strong></em>';
  const hiddenField = '<em><strong><mas-field field="ctas[none]" hidden></mas-field></strong></em>';
  const secondary = '<em><a href="/learn">Learn more</a></em>';
  const desktop = () => block.querySelector('.rm-viewport[data-viewport="desktop"]');

  /** Stands in for mas-field rendering its content, then announcing mas:ready. */
  const resolveLateField = (field, text, href = '/buy', key = '') => {
    const content = document.createElement('div');
    content.setAttribute('data-role', 'mas-field-content');
    content.innerHTML = `<a href="${href}">${text}</a>`;
    if (key) content.querySelector('a').dataset.key = key;
    field.append(content);
    field.dispatchEvent(new CustomEvent('mas:ready', { bubbles: true }));
  };
  // Flush IntersectionObserver entries from earlier blocks before init replaces SLIDE_ANALYTICS.
  const mount = async (cta) => {
    await nextFrame();
    await nextFrame();
    block = buildBlock(ctaSlide(cta));
    init(block);
  };
  const until = async (check) => {
    for (let i = 0; i < 50 && !check(); i += 1) await new Promise((r) => { setTimeout(r, 20); });
  };

  before(async () => {
    const { setConfig } = await import('../../../libs/utils/utils.js');
    setConfig({ codeRoot: '/libs', miloLibs: '/libs' });
    // registers the watchMasFieldCtas listener that hoists a late CTA
    const { initMasField } = await import('../../../libs/blocks/merch/merch.js');
    const probe = document.createElement('a');
    probe.href = 'https://mas.adobe.com/studio.html#';
    await initMasField(probe);
  });

  afterEach(() => {
    block?.closest('.section')?.remove();
    block = null;
  });

  it('keeps an unresolved mas-field, then styles its link once content arrives', async () => {
    await mount(`${lateField} ${secondary}`);

    const ctas = desktop().querySelector('.rm-ctas');
    const field = ctas.querySelector('mas-field');
    expect(field).to.exist;
    expect(ctas.querySelector('.rm-cta-primary')).to.not.exist;

    resolveLateField(field, 'Buy now');
    await until(() => ctas.querySelector('.rm-cta-primary'));

    const primary = ctas.querySelector('.rm-cta-primary');
    expect(primary.textContent).to.equal('Buy now');
    expect(primary.classList.contains('con-button')).to.be.true;
    expect(ctas.querySelector('mas-field')).to.not.exist;
    // flattened like an on-time button
    expect(ctas.querySelector('em, strong')).to.not.exist;
    expect([...ctas.children].map((c) => c.textContent)).to.deep.equal(['Buy now', 'Learn more']);
  });

  it('waits for all split MAS segments and keeps only the primary action', async () => {
    const field = '<mas-field field="ctas[offer]"><aem-fragment></aem-fragment></mas-field>';
    await mount(`<strong>${field}</strong><em><strong>${field}</strong></em><strong>${field}</strong>`);
    const ctas = desktop().querySelector('.rm-ctas');
    const fields = [...ctas.querySelectorAll('mas-field')];
    expect(fields).to.have.length(3);
    resolveLateField(fields[0], 'Save', '/offer', 'offer');
    await until(() => !fields[0].isConnected);
    expect(ctas.querySelectorAll('mas-field')).to.have.length(2);
    resolveLateField(fields[1], 'Save', '/offer', 'offer');
    await until(() => !fields[1].isConnected);
    expect(ctas.querySelectorAll('mas-field')).to.have.length(1);
    resolveLateField(fields[2], 'Save', '/offer', 'offer');
    await until(() => !ctas.querySelector('mas-field'));
    expect(ctas.querySelectorAll('a')).to.have.length(1);
    expect(ctas.querySelector('.rm-cta-primary').textContent).to.equal('Save');
  });

  it('styles the resolved sibling while another field is still pending', async () => {
    await mount(`${lateField} ${secondary}`);

    const ctas = desktop().querySelector('.rm-ctas');
    expect(ctas.querySelector('em > a').classList.contains('con-button')).to.be.true;
  });

  it('retains explicit text intent through repeated late-field decoration', async () => {
    await mount(`<em><a href="/details#_button-text#modal-tour"
      data-modal-hash="#_button-text#modal-tour">Details</a></em> ${lateField}
      <em><mas-field field="secondary"><aem-fragment></aem-fragment></mas-field></em>`);
    const ctas = desktop().querySelector('.rm-ctas');
    const text = ctas.querySelector('.rm-cta-text');
    expect(text).to.exist;
    expect(text.getAttribute('href')).to.equal('/details#modal-tour');
    resolveLateField(ctas.querySelector('mas-field[field="cta"]'), 'Buy now');
    await until(() => ctas.querySelector('.rm-cta-primary'));
    expect(ctas.querySelector('em > .rm-cta-text:not(.con-button)')).to.equal(text);
    resolveLateField(ctas.querySelector('mas-field[field="secondary"]'), 'Learn more');
    await until(() => !ctas.querySelector('mas-field'));
    expect([...ctas.children].map((link) => link.textContent)).to.deep.equal([
      'Buy now', 'Learn more', 'Details',
    ]);
    expect(ctas.querySelector('.rm-cta-text:not(.con-button)')).to.equal(text);
    expect(text.dataset.modalHash).to.equal('#modal-tour');
  });

  it('classifies an explicit text action arriving from a late primary-slot field', async () => {
    await mount(lateField);
    const ctas = desktop().querySelector('.rm-ctas');
    resolveLateField(ctas.querySelector('mas-field'), 'Details', '/details?test=1#_button-text');
    await until(() => !ctas.querySelector('mas-field'));
    const text = ctas.querySelector('.rm-cta-text');
    expect(text).to.exist;
    expect(text.matches('.con-button, .rm-cta-primary')).to.be.false;
    expect(text.getAttribute('href')).to.equal('/details?test=1');
    expect(ctas.children).to.have.length(1);
  });

  it('decorates a CTA that resolved in time exactly as before', async () => {
    await mount('<em><strong><a href="/buy">Buy now</a></strong></em>');

    const ctas = desktop().querySelector('.rm-ctas');
    expect(ctas.querySelector(':scope > a.rm-cta-primary.con-button')).to.exist;
    expect(ctas.querySelector('em, strong')).to.not.exist;
  });

  it('drops an initially hidden empty field and flattens the row around the valid button', async () => {
    await mount(`<em><strong><a href="/buy">Buy now</a></strong></em> ${hiddenField} ${hiddenField}`);

    const ctas = desktop().querySelector('.rm-ctas');
    expect(ctas.querySelector('mas-field')).to.not.exist;
    expect([...ctas.children].map((c) => c.tagName)).to.deep.equal(['A']);
    expect(ctas.firstElementChild.classList.contains('rm-cta-primary')).to.be.true;
  });

  it('flattens once a pending field resolves empty, keeping the valid button', async () => {
    await mount(`<em><strong><a href="/buy">Buy now</a></strong></em> ${lateField}`);

    const ctas = desktop().querySelector('.rm-ctas');
    const field = ctas.querySelector('mas-field');
    expect(field).to.exist;
    expect(ctas.querySelector('.rm-cta-primary').parentElement.tagName).to.equal('STRONG');

    // mas-field with no such CTA hides itself, then fires mas:ready
    field.hidden = true;
    field.dispatchEvent(new CustomEvent('mas:ready', { bubbles: true }));
    await until(() => !ctas.querySelector('mas-field'));

    expect([...ctas.children].map((c) => c.tagName)).to.deep.equal(['A']);
    expect(ctas.firstElementChild.textContent).to.equal('Buy now');
  });

  it('flattens once a pending field fails to load, keeping the valid button', async () => {
    await mount(`<em><strong><a href="/buy">Buy now</a></strong></em> ${lateField}`);

    const ctas = desktop().querySelector('.rm-ctas');
    expect(ctas.querySelector('mas-field')).to.exist;

    // aem-fragment marks itself with class "error" before it fires aem:error
    ctas.querySelector('aem-fragment').classList.add('error');
    await until(() => !ctas.querySelector('mas-field'));

    expect([...ctas.children].map((c) => c.tagName)).to.deep.equal(['A']);
    expect(ctas.firstElementChild.textContent).to.equal('Buy now');
  });

  it('keeps a pending field while a sibling field is hidden', async () => {
    await mount(`${hiddenField} ${lateField}`);

    const ctas = desktop().querySelector('.rm-ctas');
    expect(ctas.querySelectorAll('mas-field:not([hidden])').length).to.equal(1);
  });

  describe('on /kr', () => {
    let config;
    before(() => {
      config = getConfig();
      config.locale = { ...config.locale, prefix: '/kr' };
    });
    after(() => { config.locale = { ...config.locale, prefix: '' }; });

    it('removes a late free-trial CTA, keeping the other button', async () => {
      await mount(`${lateField} ${secondary}`);

      const ctas = desktop().querySelector('.rm-ctas');
      resolveLateField(ctas.querySelector('mas-field'), 'Free trial');
      await until(() => !ctas.querySelector('mas-field'));

      expect([...ctas.children].map((c) => c.textContent)).to.deep.equal(['Learn more']);
    });

    it('removes an already-loaded free-trial CTA while another field is still pending', async () => {
      const trial = '<em><strong><a href="/kr/cc-shared/fragments/trial-modals/x" data-modal-path="/kr/cc-shared/fragments/trial-modals/x">Free trial</a></strong></em>';
      await mount(`${trial} ${lateField}`);

      const ctas = desktop().querySelector('.rm-ctas');
      expect(ctas.querySelector('mas-field')).to.exist;
      expect(ctas.textContent).to.not.include('Free trial');
      expect(ctas.querySelector('a')).to.not.exist;
    });

    it('keeps a late CTA that is not a free trial', async () => {
      await mount(lateField);

      const ctas = desktop().querySelector('.rm-ctas');
      resolveLateField(ctas.querySelector('mas-field'), 'Buy now');
      await until(() => ctas.querySelector('.rm-cta-primary'));

      expect(ctas.querySelector('.rm-cta-primary').textContent).to.equal('Buy now');
    });

    it('filters a marked free-trial text action without removing a valid text action', async () => {
      await mount(`<em><a href="/kr/cc-shared/fragments/trial-modals/x#_button-text"
        data-modal-path="/kr/cc-shared/fragments/trial-modals/x">Free trial</a>
        <a href="/details#_button-text">Details</a></em> ${lateField}`);
      const ctas = desktop().querySelector('.rm-ctas');
      expect(ctas.textContent).to.not.include('Free trial');
      ctas.querySelector('mas-field').hidden = true;
      await until(() => !ctas.querySelector('mas-field'));
      expect(ctas.querySelector('.rm-cta-text:not(.con-button)').textContent).to.equal('Details');
      expect(ctas.querySelectorAll('a')).to.have.length(1);
    });
  });
});

describe('router-marquee localized control labels', () => {
  const localized = {
    'pause-motion': 'Mettre en pause',
    'play-motion': 'Lire',
    'pause-icon': 'Icône Pause',
    'play-icon': 'Icône Lecture',
    'autoplay-screen-reader-hint': 'La lecture automatique est activée.',
    'back-to-first': 'Revenir au début',
    'previous-card': 'Carte précédente',
    'next-card': 'Carte suivante',
    slide: 'Diapositive',
  };
  let config;
  let original;
  let realMatchMedia;

  before(() => {
    config = getConfig();
    original = { locale: config.locale, placeholders: config.placeholders };
    config.locale = { ...config.locale, prefix: '', ietf: 'fr-FR', contentRoot: '' };
    config.placeholders = { ...localized };
    getFedsPlaceholderConfig({ useCache: false });
    realMatchMedia = window.matchMedia.bind(window);
    // Make mobile the active viewport, so its controls get the click handlers.
    window.matchMedia = (query) => {
      const media = (matches) => ({ matches, addEventListener() {}, removeEventListener() {} });
      if (query === '(width >= 1280px)' || query === '(width >= 768px)') return media(false);
      if (query === '(hover: none)') return media(true);
      return realMatchMedia(query);
    };
  });

  after(() => {
    window.matchMedia = realMatchMedia;
    Object.assign(config, original);
  });

  const mount = async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.router-marquee');
    init(block);
    return block;
  };

  // Runs first: the labels are module state, still English from the earlier suites.
  it('renders English first, then localizes the "Slide N" label of a card without a label or title', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/pending-fields.html' });
    const block = document.querySelector('.router-marquee');
    // no authored card label, and the title is still loading
    block.querySelector('p:has(mas-field[field="callout"])').remove();
    init(block);
    const card = mobileVp(block).querySelector('.rm-card');
    expect(card.querySelector('.rm-card-label').textContent).to.equal('Slide 1');
    expect(mobileVp(block).querySelector('.rm-pause-play').getAttribute('aria-label')).to.equal('Pause');

    await waitFor(() => card.querySelector('.rm-card-label').textContent === 'Diapositive 1');
    expect(card.getAttribute('aria-label')).to.equal('Diapositive 1');
  });

  it('localizes the play/pause, icon alt, screen reader hint and control button labels', async () => {
    const block = await mount();
    const vp = mobileVp(block);
    await waitFor(() => vp.querySelector('.rm-sr-hint').textContent === localized['autoplay-screen-reader-hint']);

    const playPause = vp.querySelector('.rm-pause-play');
    expect(playPause.getAttribute('aria-label')).to.equal('Mettre en pause');
    expect(playPause.querySelector('.pause-icon').alt).to.equal('Icône Pause');
    expect(playPause.querySelector('.play-icon').alt).to.equal('Icône Lecture');
    expect(vp.querySelector('.rm-arrow-prev').getAttribute('aria-label')).to.equal('Carte précédente');
    expect(vp.querySelector('.rm-arrow-next').getAttribute('aria-label')).to.equal('Carte suivante');
    block.querySelectorAll('.rm-card-reset').forEach((btn) => {
      expect(btn.getAttribute('aria-label')).to.equal('Revenir au début');
    });

    playPause.click();
    expect(playPause.getAttribute('aria-label')).to.equal('Lire');
  });

  it('keeps the English default when a placeholder is missing from the sheet', async () => {
    // A missing key resolves to the key itself with dashes replaced by spaces.
    config.placeholders['autoplay-screen-reader-hint'] = 'autoplay screen reader hint';
    try {
      const block = await mount();
      const hint = mobileVp(block).querySelector('.rm-sr-hint');
      await waitFor(() => hint.textContent === 'Autoplay is on. Use the Pause button for a better experience with a screen reader.');
      expect(mobileVp(block).querySelector('.rm-pause-play').getAttribute('aria-label')).to.equal('Mettre en pause');
    } finally {
      config.placeholders['autoplay-screen-reader-hint'] = localized['autoplay-screen-reader-hint'];
    }
  });
});
