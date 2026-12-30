/* eslint-disable no-underscore-dangle */
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { setViewport } from '@web/test-runner-commands';
import {
  setBackgroundFocus, decorateBlockText, getButtonType, decorateButtons,
  decoratePictures, decorateViewportContent, normalizeMasFieldText, decorateMediaFocalpoints,
  handleFocalpoint,
} from '../../libs/utils/decorate.js';
import { createTag } from '../../libs/utils/utils.js';

describe('normalizeMasFieldText', () => {
  it('can normalize body fields without wrapping other MAS roles', () => {
    const cell = document.createElement('div');
    cell.innerHTML = '<mas-field field="description"></mas-field><mas-field field="prices"></mas-field><mas-field field="badge"></mas-field>';
    normalizeMasFieldText(cell, 'md', 'mas-field[field="description"]');
    expect(cell.querySelector('[field="description"]').parentElement.className).to.equal('body-md');
    expect(cell.querySelector('[field="prices"]').parentElement).to.equal(cell);
    expect(cell.querySelector('[field="badge"]').parentElement).to.equal(cell);
  });

  it('preserves paragraph attributes and siblings without duplicating field containers', () => {
    const cell = document.createElement('div');
    cell.innerHTML = '<p id="copy" class="body-lg" data-tracking="copy">Before <mas-field field="description"></mas-field> after</p>';
    const field = cell.querySelector('mas-field');
    normalizeMasFieldText(cell, 'lg');
    const body = cell.firstElementChild;
    expect(body.tagName).to.equal('DIV');
    expect(body.id).to.equal('copy');
    expect(body.dataset.tracking).to.equal('copy');
    expect(body.textContent).to.equal('Before  after');
    expect(field.parentElement).to.equal(body);
    normalizeMasFieldText(cell, 'lg');
    expect(cell.firstElementChild).to.equal(body);
    expect(cell.querySelectorAll('div').length).to.equal(1);
  });

  it('leaves headings, CTAs, and ordinary paragraphs untouched', () => {
    const cell = document.createElement('div');
    cell.innerHTML = '<h1><mas-field field="cardTitle"></mas-field></h1><mas-field field="description"><h2>Title</h2></mas-field><mas-field field="ctas[buy]"></mas-field><p class="body-lg">Ordinary copy</p>';
    const original = cell.innerHTML;
    normalizeMasFieldText(cell, 'lg');
    expect(cell.innerHTML).to.equal(original);
  });
});

describe('setBackgroundFocus', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('should set objectPosition from data-focal coordinates', () => {
    container.innerHTML = '<picture><img data-title="data-focal:25,75"></picture>';
    const pic = container.querySelector('picture');
    setBackgroundFocus(pic);
    const img = pic.querySelector('img');
    expect(img.style.objectPosition).to.equal('25% 75%');
    expect(img.dataset.title).to.be.undefined;
  });

  it('should handle 0,0 coordinates', () => {
    container.innerHTML = '<picture><img data-title="data-focal:0,0"></picture>';
    const pic = container.querySelector('picture');
    setBackgroundFocus(pic);
    const img = pic.querySelector('img');
    expect(img.style.objectPosition).to.equal('0% 0%');
  });

  it('should handle 100,100 coordinates', () => {
    container.innerHTML = '<picture><img data-title="data-focal:100,100"></picture>';
    const pic = container.querySelector('picture');
    setBackgroundFocus(pic);
    const img = pic.querySelector('img');
    expect(img.style.objectPosition).to.equal('100% 100%');
  });

  it('should do nothing if pic is null', () => {
    expect(() => setBackgroundFocus(null)).to.not.throw();
  });

  it('should do nothing if pic is undefined', () => {
    expect(() => setBackgroundFocus(undefined)).to.not.throw();
  });

  it('should do nothing if no img inside picture', () => {
    container.innerHTML = '<picture></picture>';
    const pic = container.querySelector('picture');
    setBackgroundFocus(pic);
    expect(pic.innerHTML).to.equal('');
  });

  it('should do nothing if img has no data-title', () => {
    container.innerHTML = '<picture><img></picture>';
    const pic = container.querySelector('picture');
    setBackgroundFocus(pic);
    const img = pic.querySelector('img');
    expect(img.style.objectPosition).to.equal('');
  });

  it('should do nothing if data-title does not include data-focal', () => {
    container.innerHTML = '<picture><img data-title="some-other-value"></picture>';
    const pic = container.querySelector('picture');
    setBackgroundFocus(pic);
    const img = pic.querySelector('img');
    expect(img.style.objectPosition).to.equal('');
    expect(img.dataset.title).to.equal('some-other-value');
  });

  it('should remove data-title after processing', () => {
    container.innerHTML = '<picture><img data-title="data-focal:50,50"></picture>';
    const pic = container.querySelector('picture');
    const img = pic.querySelector('img');
    expect(img.dataset.title).to.equal('data-focal:50,50');
    setBackgroundFocus(pic);
    expect(img.dataset.title).to.be.undefined;
  });
});

describe('decorateMediaFocalpoints', () => {
  it('applies position text after an image or video and removes it', () => {
    const cell = createTag('div');
    cell.innerHTML = '<p><picture><img></picture></p><p>Left, Top</p><p><video></video></p><p>center bottom</p>';
    decorateMediaFocalpoints(cell);
    expect(cell.querySelector('img').style.objectPosition).to.equal('left top');
    expect(cell.querySelector('img').classList.contains('has-focalpoint')).to.be.true;
    expect(cell.querySelector('video').style.objectPosition).to.equal('center bottom');
    expect(cell.querySelectorAll('p').length).to.equal(2);
  });

  it('applies position text on the same line as the media', () => {
    const cell = createTag('div');
    cell.innerHTML = '<picture><img></picture>bottom right';
    const videoCell = createTag('div');
    videoCell.innerHTML = '<div class="video-container"><video></video></div> left';
    decorateMediaFocalpoints(cell);
    decorateMediaFocalpoints(videoCell);
    expect(cell.querySelector('img').style.objectPosition).to.equal('right bottom');
    expect(cell.textContent).to.equal('');
    expect(videoCell.querySelector('video').style.objectPosition).to.equal('left center');
    expect(videoCell.textContent.trim()).to.equal('');
  });

  it('keeps text that is not a valid position', () => {
    const cell = createTag('div');
    cell.innerHTML = '<p><picture><img></picture></p><p>#ff0000</p>';
    decorateMediaFocalpoints(cell);
    expect(cell.querySelector('img').style.objectPosition).to.equal('');
    expect(cell.querySelectorAll('p').length).to.equal(2);
  });

  it('keeps CSS-wide keywords such as inherit', () => {
    const cell = createTag('div');
    cell.innerHTML = '<p><picture><img></picture></p><p>inherit</p><p><video></video></p><p>unset</p>';
    decorateMediaFocalpoints(cell);
    cell.querySelectorAll('img, video').forEach((media) => {
      expect(media.style.objectPosition).to.equal('');
      expect(media.classList.contains('has-focalpoint')).to.be.false;
    });
    expect(cell.querySelectorAll('p').length).to.equal(4);
  });
});

describe('handleFocalpoint', () => {
  it('applies the position to a video', () => {
    const pic = createTag('div', {}, '<video></video>');
    const child = createTag('div', {}, '<p></p><p>right bottom</p>');
    expect(handleFocalpoint(pic, child, true)).to.be.true;
    expect(pic.querySelector('video').style.objectPosition).to.equal('right bottom');
    expect(child.querySelectorAll('p').length).to.equal(1);
  });

  it('rejects an invalid position and leaves the media untouched', () => {
    const pic = createTag('picture', {}, '<img>');
    const child = createTag('div', {}, '<p></p><p>#fff</p>');
    expect(handleFocalpoint(pic, child)).to.be.false;
    const img = pic.querySelector('img');
    expect(img.style.objectPosition).to.equal('');
    expect(img.classList.contains('has-focalpoint')).to.be.false;
  });
});

describe('Get button type', () => {
  it('Should return outline for <em><strong> CTA', async () => {
    const ctaParent = document.createElement('em');
    const cta = document.createElement('strong');
    cta.innerHTML = '<a href="https://test.com">CTA</a>';
    ctaParent.appendChild(cta);
    const type = getButtonType(cta);
    expect(type).to.equal('outline');
  });
  it('Should return outline for <strong><em> CTA', async () => {
    const ctaParent = document.createElement('strong');
    const cta = document.createElement('em');
    cta.innerHTML = '<a href="https://test.com">CTA</a>';
    ctaParent.appendChild(cta);
    const type = getButtonType(cta);
    expect(type).to.equal('outline');
  });
  it('Should return blue for <strong> CTA', async () => {
    const cta = document.createElement('strong');
    cta.innerHTML = '<a href="https://test.com">CTA</a>';
    const type = getButtonType(cta);
    expect(type).to.equal('blue');
  });
  it('Should return outline for <em> CTA', async () => {
    const cta = document.createElement('em');
    cta.innerHTML = '<a href="https://test.com">CTA</a>';
    const type = getButtonType(cta);
    expect(type).to.equal('outline');
  });
  it('Should return blue for <a> CTA', async () => {
    const cta = document.createElement('a');
    cta.innerHTML = '<strong>CTA</strong>';
    const type = getButtonType(cta);
    expect(type).to.equal('blue');
  });
});

describe('decorateBlockText — elContainsText with custom elements', () => {
  if (!customElements.get('mas-field')) {
    customElements.define('mas-field', class extends HTMLElement {});
  }

  it('adds body class to p containing a non-hidden custom element (mas-field)', () => {
    const el = document.createElement('div');
    el.innerHTML = '<h2>Heading</h2><p><mas-field field="ctas"></mas-field></p>';
    decorateBlockText(el, ['m', 'm', 'm']);
    expect(el.querySelector('p').classList.contains('body-m')).to.be.true;
  });

  it('does not add body class to p containing only a hidden custom element', () => {
    const el = document.createElement('div');
    el.innerHTML = '<h2>Heading</h2><p><aem-fragment hidden></aem-fragment></p>';
    decorateBlockText(el, ['m', 'm', 'm']);
    expect(el.querySelector('p').classList.contains('body-m')).to.be.false;
  });

  it('still adds body class to p with plain text', () => {
    const el = document.createElement('div');
    el.innerHTML = '<h2>Heading</h2><p>Some description text</p>';
    decorateBlockText(el, ['m', 'm', 'm']);
    expect(el.querySelector('p').classList.contains('body-m')).to.be.true;
  });
});

describe('decoratePictures', () => {
  function createPicture(imgWidth = 4096) {
    const pic = document.createElement('picture');
    pic.innerHTML = `
      <source type="image/webp" srcset="./original.webp?width=600&format=webply" media="(min-width: 600px)">
      <source type="image/webp" srcset="./original.webp?width=750&format=webply">
      <img loading="lazy" alt="" src="./image.jpg?width=750&format=jpg" width="${imgWidth}" height="100">
    `.trim();
    return pic;
  }

  function srcsetParams(source) {
    const srcset = source.getAttribute('srcset') || '';
    try {
      return new URL(srcset).searchParams;
    } catch {
      const qi = srcset.indexOf('?');
      return new URLSearchParams(qi >= 0 ? srcset.slice(qi + 1) : '');
    }
  }

  let area;

  beforeEach(() => {
    area = document.createElement('div');
    document.body.appendChild(area);
  });

  afterEach(() => {
    area.remove();
  });

  it('does nothing for missing/invalid options', () => {
    expect(() => decoratePictures(null, 'product')).to.not.throw();

    const pic = createPicture();
    area.appendChild(pic);

    [null, '', ',  ,', '1x, product, off', 'unknown'].forEach((opts) => {
      decoratePictures(area, opts);
      expect(pic.classList.contains('large-image-decorated'), `should be inert for options: ${JSON.stringify(opts)}`).to.be.false;
    });
  });

  it('product option: adds webp classes, creates webply sources prepended largest-first', () => {
    const pic = createPicture(4096);
    area.appendChild(pic);
    const originalSources = [...pic.querySelectorAll('source')];
    decoratePictures(area, 'product');

    expect(pic.classList.contains('large-image-decorated')).to.be.true;
    expect(pic.classList.contains('webp-1')).to.be.true;

    const newSources = [...pic.querySelectorAll('source')].filter((s) => !originalSources.includes(s));
    expect(newSources.length).to.equal(5);
    newSources.forEach((s) => {
      expect(s.getAttribute('type')).to.equal('image/webp');
      expect(srcsetParams(s).get('format')).to.equal('webply');
    });

    // Largest rendition first, mobile last among new sources, then originals
    expect(srcsetParams(newSources[0]).get('width')).to.equal('1920');
    const mobileSrc = newSources.at(-1);
    expect(mobileSrc.getAttribute('media')).to.be.null;
    expect(srcsetParams(mobileSrc).get('width')).to.equal('500');

    // Media attributes on intermediate breakpoints
    expect(newSources.find((s) => srcsetParams(s).get('width') === '768').getAttribute('media')).to.equal('(min-width: 768px)');
    expect(newSources.find((s) => srcsetParams(s).get('width') === '1280').getAttribute('media')).to.equal('(min-width: 1280px)');

    // New sources come before the original ones in the DOM
    const allSources = [...pic.querySelectorAll('source')];
    expect(allSources.indexOf(originalSources[0])).to.equal(5);
  });

  it('photography option: adds avif classes and creates avif sources', () => {
    const pic = createPicture();
    area.appendChild(pic);
    const originalSources = [...pic.querySelectorAll('source')];
    decoratePictures(area, 'photography');

    expect(pic.classList.contains('large-image-decorated')).to.be.true;
    expect(pic.classList.contains('avif-1')).to.be.true;

    const newSources = [...pic.querySelectorAll('source')].filter((s) => !originalSources.includes(s));
    expect(newSources.length).to.be.greaterThan(0);
    newSources.forEach((s) => {
      expect(s.getAttribute('type')).to.equal('image/avif');
      expect(srcsetParams(s).get('format')).to.equal('avif');
    });
  });

  it('size multipliers: 2x and 3x scale rendition widths and set the correct class', () => {
    const getNewSources = (pic, originalSources) => [...pic.querySelectorAll('source')]
      .filter((s) => !originalSources.includes(s));

    const pic2x = createPicture(4096);
    area.appendChild(pic2x);
    const orig2x = [...pic2x.querySelectorAll('source')];
    decoratePictures(area, '2x, product');
    expect(pic2x.classList.contains('webp-2')).to.be.true;
    const mobile2x = getNewSources(pic2x, orig2x).find((s) => !s.getAttribute('media'));
    expect(srcsetParams(mobile2x).get('width')).to.equal('1000');

    const pic3x = createPicture(4096);
    area.appendChild(pic3x);
    const orig3x = [...pic3x.querySelectorAll('source')];
    decoratePictures(area, '3x, product');
    expect(pic3x.classList.contains('webp-3')).to.be.true;
    const mobile3x = getNewSources(pic3x, orig3x).find((s) => !s.getAttribute('media'));
    expect(srcsetParams(mobile3x).get('width')).to.equal('1500');
  });

  it('rendition count matches image width: 1 for 600px, 2 for 1000px, 5 for 4096px', () => {
    [[600, 1, ['500']], [1000, 2, ['500', '768']], [4096, 5, null]].forEach(([imgWidth, count, widths]) => {
      const pic = createPicture(imgWidth);
      area.appendChild(pic);
      const originalSources = [...pic.querySelectorAll('source')];
      decoratePictures(area, 'product');
      const newSources = [...pic.querySelectorAll('source')].filter((s) => !originalSources.includes(s));
      expect(newSources.length, `expected ${count} renditions for ${imgWidth}px`).to.equal(count);
      if (widths) {
        expect(newSources.map((s) => srcsetParams(s).get('width')).sort()).to.deep.equal(widths);
      }
      pic.remove();
    });
  });

  it('skips ineligible pictures: already decorated, no sources, no img, non-numeric width', () => {
    // Already decorated
    const decorated = createPicture(4096);
    decorated.classList.add('large-image-decorated');
    area.appendChild(decorated);
    const countBefore = decorated.querySelectorAll('source').length;

    // No sources
    const noSources = document.createElement('picture');
    noSources.innerHTML = '<img loading="lazy" alt="" src="./image.jpg" width="4096" height="100">';
    area.appendChild(noSources);

    // No img
    const noImg = document.createElement('picture');
    noImg.innerHTML = '<source type="image/webp" srcset="./image.webp?format=webply">';
    area.appendChild(noImg);

    // Non-numeric width
    const nanWidth = createPicture('not-a-number');
    area.appendChild(nanWidth);

    decoratePictures(area, 'product');

    expect(decorated.querySelectorAll('source').length).to.equal(countBefore);
    expect(noSources.classList.contains('large-image-decorated')).to.be.false;
    expect(noImg.classList.contains('large-image-decorated')).to.be.false;
    expect(nanWidth.classList.contains('large-image-decorated')).to.be.false;
  });
});

describe('decorateViewportContent — delimiter detection', () => {
  let el;

  beforeEach(() => {
    el = document.createElement('div');
    document.body.appendChild(el);
  });

  afterEach(() => el.remove());

  it('ignores multi-cell rows that hold a viewport keyword', () => {
    el.innerHTML = `
      <div><div>Header</div><div></div></div>
      <div><div>mobile-viewport</div><div>tile 1</div></div>
      <div><div>desktop-viewport</div><div>tile 2</div></div>`;

    const { hasViewportVariations } = decorateViewportContent(el, () => {});

    expect(hasViewportVariations).to.be.false;
    expect(el.children.length).to.equal(3);
    expect(el.children[0].textContent).to.equal('Header');
  });

  it('treats only a keyword with optional -viewport and (variants) as a delimiter', () => {
    el.innerHTML = `
      <div><div>Mobile</div></div>
      <div><div>m0</div></div>
      <div><div>Desktop benefits</div></div>
      <div><div>Tablet (variant-a, variant-b)</div></div>
      <div><div>t0</div></div>
      <div><div>desktop-viewport(variant-c)</div></div>
      <div><div>d0</div></div>`;

    const { content } = decorateViewportContent(el, () => {});

    expect(Object.keys(content)).to.deep.equal(['mobile', 'tablet', 'desktop']);
    expect(content.mobile.container.textContent).to.equal('m0Desktop benefits');
    expect(content.tablet.variants).to.deep.equal(['variant-a', 'variant-b']);
    expect(content.desktop.variants).to.deep.equal(['variant-c']);
  });

  it('treats a delimiter whose variants wrap onto a second line as a delimiter', () => {
    el.innerHTML = `
      <div><div>mobile-viewport</div></div>
      <div><div>m0</div></div>
      <div><div><p>desktop-viewport (variant-a,</p>
        <p>variant-b)</p></div></div>
      <div><div>d0</div></div>`;

    const { content } = decorateViewportContent(el, () => {});

    expect(Object.keys(content)).to.deep.equal(['mobile', 'desktop']);
    expect(el.textContent).to.not.include('viewport');
    expect(content.desktop.variants).to.deep.equal(['variant-a', 'variant-b']);
  });

  it('does not throw on rows without cells', () => {
    el.innerHTML = '<div><div>mobile-viewport</div></div><div></div><div>text only</div>';

    expect(() => decorateViewportContent(el, () => {})).to.not.throw();
  });

  it('removes the delimiter of an empty viewport and keeps the 3-viewport layout', async () => {
    const { innerWidth: width, innerHeight: height } = window;
    await setViewport({ width: 1000, height });
    el.innerHTML = `
      <div><div>mobile-viewport</div></div>
      <div><div>tablet-viewport</div></div>
      <div><div>t0</div></div>
      <div><div>desktop-viewport</div></div>
      <div><div>d0</div></div>`;

    try {
      const { content } = decorateViewportContent(el, () => {});

      expect(Object.keys(content)).to.deep.equal(['mobile', 'tablet', 'desktop']);
      expect(content.mobile.container.children.length).to.equal(0);
      expect(el.textContent).to.equal('t0');
    } finally {
      await setViewport({ width, height });
    }
  });

  it('leaves empty cells empty (inheritance runs earlier, in decorateSection)', () => {
    el.innerHTML = `
      <div><div>mobile-viewport</div></div>
      <div><div>m0</div><div>m1</div></div>
      <div><div>tablet-viewport</div></div>
      <div><div></div><div>t1</div></div>`;

    const { content } = decorateViewportContent(el, () => {});
    const text = [el, ...Object.values(content).map((vp) => vp.container)]
      .map((node) => node.textContent).join('|');

    expect(text.match(/m0/g)).to.have.length(1);
  });
});

describe('decorateViewportContent — tablet portrait / landscape', () => {
  const { innerWidth, innerHeight } = window;
  let el;

  const row = (text) => `<div><div>${text}</div></div>`;
  const render = (...delimiters) => {
    el.innerHTML = delimiters.map((d, i) => row(d) + row(`c${i}`)).join('');
    return decorateViewportContent(el, () => {});
  };
  const textAt = async (width) => {
    await setViewport({ width, height: innerHeight });
    await new Promise((resolve) => { setTimeout(resolve, 50); });
    return el.textContent;
  };

  beforeEach(() => {
    el = document.createElement('div');
    document.body.appendChild(el);
  });

  afterEach(async () => {
    el.remove();
    await setViewport({ width: innerWidth, height: innerHeight });
  });

  it('applies tablet portrait from 768 and tablet landscape from 1024', async () => {
    const { content } = render('mobile-viewport', 'tablet-portrait-viewport (vp-p)', 'tablet-landscape-viewport', 'desktop-viewport');

    expect(Object.keys(content)).to.deep.equal(['mobile', 'tablet-portrait', 'tablet-landscape', 'desktop']);
    expect([await textAt(767), await textAt(768), await textAt(1023), await textAt(1024),
      await textAt(1279), await textAt(1280)]).to.deep.equal(['c0', 'c1', 'c1', 'c2', 'c2', 'c3']);
    await textAt(900);
    expect(el.classList.contains('vp-p')).to.be.true;
    await textAt(1100);
    expect(el.classList.contains('vp-p')).to.be.false;
  });

  it('extends each viewport up to the next authored one', async () => {
    render('mobile-viewport', 'tablet-landscape-viewport', 'desktop-viewport');
    expect([await textAt(900), await textAt(1100)]).to.deep.equal(['c0', 'c1']);

    render('mobile-viewport', 'tablet-portrait-viewport', 'desktop-viewport');
    expect([await textAt(767), await textAt(1100), await textAt(1280)]).to.deep.equal(['c0', 'c1', 'c2']);
  });

  it('applies combinations without mobile, e.g. tablet and desktop', async () => {
    render('tablet-viewport', 'desktop-viewport');
    expect([await textAt(375), await textAt(1279), await textAt(1280)]).to.deep.equal(['c0', 'c0', 'c1']);
  });

  it('logs to LANA when tablet is combined with the split; the split takes over tablet', async () => {
    const { lana } = window;
    window.lana = { log: sinon.spy() };
    try {
      el.innerHTML = [
        'mobile-viewport', 'm', 'tablet-viewport', 't', 'tablet-portrait-viewport', 'p',
        'tablet-landscape-viewport', 'l', 'desktop-viewport', 'd',
      ].map(row).join('');
      decorateViewportContent(el, () => {});

      expect(window.lana.log.calledOnceWith(sinon.match(/tablet-viewport combined/), sinon.match({ severity: 'warning' }))).to.be.true;
      expect([await textAt(375), await textAt(900), await textAt(1100), await textAt(1280)])
        .to.deep.equal(['m', 'p', 'l', 'd']);
    } finally {
      window.lana = lana;
    }
  });
});

describe('decorateTextOverrides (C2)', () => {
  let foundation;
  let decorateTextOverrides;

  before(async () => {
    foundation = createTag('meta', { name: 'foundation', content: 'c2' });
    document.head.append(foundation);
    // isC2 is read at module load, so import a separate C2 instance.
    ({ decorateTextOverrides } = await import('../../libs/utils/decorate.js?c2')); // eslint-disable-line import/no-unresolved
  });

  after(() => foundation.remove());

  it('keeps length variants on the block', () => {
    const el = createTag('div', { class: 'block heading-length-md body-length-xl' });
    el.innerHTML = '<h2 class="heading-2">Title</h2><p class="body-md">Copy</p>';

    decorateTextOverrides(el);

    expect(el.className).to.equal('block heading-length-md body-length-xl');
    expect(el.querySelector('h2').className).to.equal('heading-2');
    expect(el.querySelector('p').className).to.equal('body-md');
  });

  it('applies size overrides alongside length variants', () => {
    const el = createTag('div', { class: 'block heading-3 heading-length-md body-lg body-length-xl' });
    el.innerHTML = `
      <h2 class="heading-2">Title</h2>
      <span class="heading-length-sm">Meta</span>
      <p class="body-md">Copy</p>`;

    decorateTextOverrides(el);

    expect(el.className).to.equal('block heading-length-md body-length-xl');
    expect(el.querySelector('h2').className).to.equal('heading-3');
    expect(el.querySelector('span').className).to.equal('heading-length-sm');
    expect(el.querySelector('p').className).to.equal('body-lg');
  });

  it('keeps button overrides unchanged', () => {
    const el = createTag('div', { class: 'block button-text-icon' });
    el.innerHTML = '<a class="con-button button-md">CTA</a>';
    decorateTextOverrides(el);
    expect(el.className).to.equal('block');
    expect(el.querySelector('a').className).to.equal('con-button button-text');

    const nested = createTag('div', { class: 'block button-lg' });
    nested.innerHTML = '<a class="button-text-icon button-md">CTA</a>';
    decorateTextOverrides(nested);
    expect(nested.querySelector('a').className).to.equal('button-lg button-md');
  });

  it('keeps applying other single-token size overrides', () => {
    const el = createTag('div', { class: 'block body-xl' });
    el.innerHTML = '<p class="body-md">Copy</p>';

    decorateTextOverrides(el);

    expect(el.className).to.equal('block');
    expect(el.querySelector('p').className).to.equal('body-xl');
  });
});

describe('decorateButtons', () => {
  it('Add outline if EM is parent', () => {
    const div = document.createElement('div');
    const em = document.createElement('em');
    const button = document.createElement('a');
    em.appendChild(button);
    div.appendChild(em);

    decorateButtons(div, 'button-l');
    expect(button.className).to.equal('con-button outline button-l');
  });

  it('but not if its already decorated with blue', () => {
    const div = document.createElement('div');
    const em = document.createElement('em');
    const button = document.createElement('a');
    button.setAttribute('class', 'blue');
    em.appendChild(button);
    div.appendChild(em);

    decorateButtons(div, 'button-l');
    expect(button.className).to.equal('blue con-button button-l');
  });

  it('Add blue if STRONG is parent', () => {
    const div = document.createElement('div');
    const strong = document.createElement('strong');
    const button = document.createElement('a');
    strong.appendChild(button);
    div.appendChild(strong);

    decorateButtons(div, 'button-l');
    expect(button.className).to.equal('con-button blue button-l');
  });

  it('but not if its already decorated with outline', () => {
    const div = document.createElement('div');
    const strong = document.createElement('strong');
    const button = document.createElement('a');
    button.setAttribute('class', 'outline');
    strong.appendChild(button);
    div.appendChild(strong);

    decorateButtons(div, 'button-l');
    expect(button.className).to.equal('outline con-button button-l');
  });
});
