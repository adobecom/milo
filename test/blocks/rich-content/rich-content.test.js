import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { createTag, getConfig, inheritViewportContent, loadStyle } from '../../../libs/utils/utils.js';
import { mepMasStudioUrls } from '../../../libs/blocks/merch/mas-mep-utils.js';
import { watchForMasContent, unwatchForMasContent } from '../../../libs/features/mep/mep-next/mep-mas.js';

import init from '../../../libs/c2/blocks/rich-content/rich-content.js';

describe('Rich Content', () => {
  describe('MAS fields', () => {
    let stylesheet;
    let originalViewport;
    let originalMep;
    before(async () => {
      await new Promise((resolve, reject) => {
        loadStyle('/libs/c2/blocks/rich-content/rich-content.css', (status) => {
          if (status === 'error') reject(new Error('Failed to load Rich Content styles'));
          else resolve();
        });
      });
      stylesheet = document.head.querySelector('link[href="/libs/c2/blocks/rich-content/rich-content.css"]');
    });
    after(() => stylesheet.remove());
    beforeEach(() => {
      originalViewport = { width: window.innerWidth, height: window.innerHeight };
      originalMep = getConfig().mep;
      getConfig().mep = { ...originalMep, preview: true };
    });
    afterEach(async () => {
      unwatchForMasContent();
      delete document.body.dataset.mepMasHighlight;
      sinon.restore();
      getConfig().mep = originalMep;
      await setViewport(originalViewport);
    });

    it('preserves inherited MAS fields and Studio URLs across viewports', async () => {
      document.body.innerHTML = `<div class="rich-content">
        <div><div>mobile-viewport</div></div>
        <div><div><h2><mas-field field="cardTitle" data-mas-block="inline"><span data-role="mas-field-content">"Creative apps</span></mas-field></h2>
        <p><mas-field field="shortDescription" data-mas-block="inline"><span data-role="mas-field-content">Body copy</span></mas-field></p></div></div>
        <div><div>tablet-viewport</div></div><div><div></div></div>
        <div><div>desktop-viewport</div></div><div><div></div></div>
        </div>`;
      const block = document.querySelector('.rich-content');
      const meta = createTag('meta', { name: 'foundation', content: 'c2' });
      document.head.append(meta);
      inheritViewportContent(block.parentElement);
      meta.remove();
      // Each inherited copy is hydrated on its own and gets the same Studio URL
      const fields = [...block.querySelectorAll('mas-field')];
      fields.forEach((field, index) => {
        mepMasStudioUrls.set(field, `https://mas.adobe.com/studio.html#query=rich-content-${index % 2}`);
      });
      const open = sinon.stub(window, 'open');
      document.body.dataset.mepMasHighlight = 'true';
      watchForMasContent();
      init(block);

      for (const width of [375, 1000, 1440]) {
        await setViewport({ width, height: 900 });
        await new Promise((resolve) => { requestAnimationFrame(resolve); });
        const renderedFields = [...block.querySelectorAll('mas-field')];
        expect(renderedFields.length).to.equal(2);
        expect(block.querySelector('.content h2 mas-field')).to.equal(renderedFields[0]);
        expect(renderedFields[1].parentElement.tagName).to.equal('DIV');
        renderedFields.forEach((field, index) => {
          const url = `https://mas.adobe.com/studio.html#query=rich-content-${index}`;
          expect(mepMasStudioUrls.get(field)).to.equal(url);
          const rect = sinon.stub(field, 'getBoundingClientRect')
            .returns({ top: 100, right: 400, height: 30 });
          field.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, clientX: 300, clientY: 90 }));
          expect(open.lastCall.args).to.deep.equal([url, '_blank', 'noopener,noreferrer']);
          rect.restore();
        });
      }
    });

    it('preserves quoted MAS headings, events and Studio editing', () => {
      document.body.innerHTML = `<div class="rich-content"><div><div>
        <h2><mas-field field="cardTitle" data-mas-block="inline"><span data-role="mas-field-content">"Creative apps</span></mas-field></h2>
        <p>Body copy.</p></div></div></div>`;
      const block = document.querySelector('.rich-content');
      const field = block.querySelector('mas-field');
      const content = field.firstElementChild;
      const ready = sinon.spy();
      field.addEventListener('mas:ready', ready);
      const url = 'https://mas.adobe.com/studio.html#query=rich-content&field=cardTitle';
      mepMasStudioUrls.set(field, url);
      const open = sinon.stub(window, 'open');
      document.body.dataset.mepMasHighlight = 'true';
      watchForMasContent();
      init(block);

      expect(block.querySelector('.content h2 mas-field')).to.equal(field);
      expect(field.firstElementChild).to.equal(content);
      expect(block.querySelector('.opening-quote')).to.be.null;
      field.dispatchEvent(new Event('mas:ready'));
      expect(ready.calledOnce).to.be.true;
      sinon.stub(field, 'getBoundingClientRect').returns({ top: 100, right: 400, height: 30 });
      field.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, clientX: 300, clientY: 90 }));
      expect(open.lastCall.args).to.deep.equal([url, '_blank', 'noopener,noreferrer']);
      content.textContent = '"Updated title';
      expect(block.querySelector('h2').textContent).to.equal('"Updated title');
    });

    ['regular', 'media'].forEach((variant) => {
      ['before decoration', 'after decoration', 'already unwrapped'].forEach((timing) => {
        it(`normalizes ${variant} body fields resolved ${timing}`, () => {
          document.body.innerHTML = `<div class="rich-content ${variant === 'media' ? 'media' : ''}"><div><div>
            <h2>Creative apps</h2>
            <p><mas-field field="shortDescription"><span data-role="mas-field-content"></span></mas-field></p>
            <p><strong><mas-field field="ctas"><span data-role="mas-field-content"></span></mas-field></strong></p>
            </div><div><picture><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E" alt=""></picture></div></div></div>`;
          const block = document.querySelector('.rich-content');
          const field = block.querySelector('mas-field[field="shortDescription"]');
          const cta = block.querySelector('mas-field[field="ctas"]');
          const ctaParent = cta.parentElement;
          const resolve = () => {
            field.firstElementChild.innerHTML = '<p>Apps with <span is="inline-price">US$9.99/mo</span>.</p><p><em>Terms apply.</em> <a href="/terms">See terms</a></p>';
          };
          if (timing !== 'after decoration') resolve();
          if (timing === 'already unwrapped') field.parentElement.replaceWith(field);
          init(block);
          if (timing === 'after decoration') resolve();

          const body = field.parentElement;
          expect(body.tagName).to.equal('DIV');
          expect([...body.classList].some((cls) => cls.startsWith('body-'))).to.be.true;
          expect(body.closest(variant === 'media' ? '.cta-area' : '.content')).to.exist;
          expect(block.querySelectorAll('mas-field').length).to.equal(2);
          expect(cta.parentElement).to.equal(ctaParent);
          expect(field.querySelector('[is="inline-price"]').textContent).to.equal('US$9.99/mo');
          expect(field.querySelector('a').getAttribute('href')).to.equal('/terms');
          body.style.fontSize = '22px';
          body.style.lineHeight = '30px';
          field.querySelectorAll('p').forEach((paragraph) => {
            const style = getComputedStyle(paragraph);
            expect(style.display).to.equal('inline');
            expect(style.fontSize).to.equal('22px');
            expect(style.lineHeight).to.equal('30px');
          });
          expect(getComputedStyle(field.querySelector('p + p'), '::before').content).to.equal('" "');
        });
      });
    });

    it('promotes the MAS body wrapper rather than a resolved inner paragraph', () => {
      document.body.innerHTML = `<div class="rich-content"><div><div>
        <p><mas-field field="shortDescription"><span data-role="mas-field-content"></span></mas-field></p>
        <p>Other copy.</p></div></div></div>`;
      const block = document.querySelector('.rich-content');
      const field = block.querySelector('mas-field');
      field.firstElementChild.innerHTML = '<p>Title</p><p>Copy</p>';
      init(block);
      expect(field.parentElement.classList.contains('heading-2')).to.be.true;
      expect(field.querySelector('[class*="heading-"]')).to.be.null;
    });
  });

  it('adds foreground and content classes to the first row and cell', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.rich-content');
    init(block);

    const foreground = block.children[0];
    expect(foreground.classList.contains('foreground')).to.be.true;
    expect(foreground.children[0].classList.contains('content')).to.be.true;
  });

  it('hangs an opening quote into its own span', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.rich-content');
    init(block);

    const heading = block.querySelector('.content h2');
    const quote = heading.querySelector('.opening-quote');
    expect(quote).to.exist;
    expect(quote.textContent).to.equal('“');
    // the quote character is removed from the heading text itself
    expect(heading.textContent).to.equal('“Great things ahead');
    expect(heading.firstElementChild).to.equal(quote);
  });

  // hangOpeningQuote matches \p{Pi} (curly quotes “ ‘, guillemets « ‹) plus a whitelist of
  // opening quotes Unicode files under Ps/Po: straight " (U+0022), German/CE-European low-9
  // „ ‚ (U+201E, U+201A), CJK corner brackets 「 『 ｢ ﹁ ﹃, full-width ＂, reversed low-9 ⹂.
  // An explicit whitelist (not \p{Ps}) keeps ( [ { from hanging; straight ' is excluded so
  // headings like "'90s nostalgia" stay intact. The cases below lock in that behaviour.
  ['"', '„', '‚', '「', '『'].forEach((mark) => {
    it(`hangs a non-Pi opening quote (${mark}) into its own span`, () => {
      document.body.innerHTML = `<main><div class="section"><div class="rich-content"><div><div>
        <h2>${mark}Localized heading</h2><p>Copy.</p></div></div></div></div></main>`;
      const block = document.querySelector('.rich-content');
      init(block);

      const quote = block.querySelector('.content h2 .opening-quote');
      expect(quote).to.exist;
      expect(quote.textContent).to.equal(mark);
      expect(block.querySelector('.content h2').firstElementChild).to.equal(quote);
    });
  });

  it("does not hang a straight single quote (') so headings like '90s stay intact", () => {
    document.body.innerHTML = `<main><div class="section"><div class="rich-content"><div><div>
      <h2>'90s nostalgia</h2><p>Copy.</p></div></div></div></div></main>`;
    const block = document.querySelector('.rich-content');
    init(block);

    expect(block.querySelector('.opening-quote')).to.be.null;
  });

  it('does not add an opening-quote span when the heading has no opening quote', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/no-quote.html' });
    const block = document.querySelector('.rich-content');
    init(block);

    expect(block.querySelector('.opening-quote')).to.be.null;
  });

  it('marks a text-only second cell as the hero overlay source and sets the section variable', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.rich-content');
    init(block);

    const bgCell = block.children[0].children[1];
    expect(bgCell.classList.contains('hero-overlay-source')).to.be.true;

    const section = block.closest('.section');
    expect(section.style.getPropertyValue('--rc-hero-overlay').trim()).to.equal('rgba(0, 0, 0, 0.5)');
  });

  it('does not treat a second cell containing an image as an overlay source', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/bg-image.html' });
    const block = document.querySelector('.rich-content');
    init(block);

    const bgCell = block.children[0].children[1];
    expect(bgCell.classList.contains('hero-overlay-source')).to.be.false;

    const section = block.closest('.section');
    expect(section.style.getPropertyValue('--rc-hero-overlay')).to.equal('');
  });

  it('promotes the first paragraph to a heading when the content has no heading', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/promote-heading.html' });
    const block = document.querySelector('.rich-content');
    init(block);

    const paragraphs = block.querySelectorAll('.content p');
    expect([...paragraphs[0].classList].some((c) => c.startsWith('heading-'))).to.be.true;
    expect([...paragraphs[0].classList].some((c) => c.startsWith('body-'))).to.be.false;
    // subsequent paragraphs stay body copy
    expect([...paragraphs[1].classList].some((c) => c.startsWith('body-'))).to.be.true;
  });

  it('leaves paragraphs alone when the content already has a heading', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/no-quote.html' });
    const block = document.querySelector('.rich-content');
    init(block);

    const paragraph = block.querySelector('.content p');
    expect([...paragraph.classList].some((c) => c.startsWith('heading-'))).to.be.false;
  });

  const hasPrefix = (el, prefix) => [...el.classList].some((c) => c.startsWith(prefix));

  it('merges long-form subsection rows into the content and marks later headings as subheadings', () => {
    document.body.innerHTML = `<div class="section"><div class="rich-content long-form">
      <div><div><p>Eyebrow</p><h2>Title</h2></div></div>
      <div><div><p>Sub eyebrow</p><h3>Sub one</h3><p>Body</p><ul><li>Item</li></ul></div></div>
      <div><div><h3>Sub two</h3><p>More</p></div></div>
      </div></div>`;
    const block = document.querySelector('.rich-content');
    init(block);

    expect(block.children.length).to.equal(1);
    const content = block.querySelector('.foreground > .content');
    const [title, subOne, subTwo] = content.querySelectorAll('h2, h3');
    expect(hasPrefix(title, 'heading-')).to.be.true;
    [subOne, subTwo].forEach((heading) => {
      expect(heading.classList.contains('subheading')).to.be.true;
      expect(hasPrefix(heading, 'heading-')).to.be.false;
    });
    expect(hasPrefix(subOne.previousElementSibling, 'body-')).to.be.false;
    expect(content.querySelector('ul')).to.exist;
  });

  it('turns the second jump-link row into items and splits stat headings', () => {
    document.body.innerHTML = `<div class="section"><div class="rich-content jump-link hero stats">
      <div><div><h2>Heading</h2></div></div>
      <div><div><h3>48% Byline</h3><p>Copy</p></div><div><h3>12x</h3><p>Copy</p></div><div></div></div>
      </div></div>`;
    const block = document.querySelector('.rich-content');
    init(block);

    expect(block.children.length).to.equal(1);
    const items = block.querySelectorAll('.foreground > .rc-items > .rc-item');
    expect(items.length).to.equal(2);
    const [first, second] = [...items].map((item) => item.querySelector('h3'));
    expect(first.querySelector('.stat-value').textContent).to.equal('48');
    expect(first.querySelector('.stat-suffix').textContent).to.equal('%');
    expect(first.querySelector('.stat-byline').textContent).to.equal('Byline');
    expect(second.querySelector('.stat-suffix').textContent).to.equal('x');
    expect(second.querySelector('.stat-byline')).to.be.null;
  });

  it('marks the text paragraph above a product lockup as an eyebrow', () => {
    document.body.innerHTML = `<div class="section"><div class="rich-content hero center"><div><div>
      <p>Eyebrow</p><p><picture><img src="/test/blocks/merch-card/mocks/photoshop.svg" alt=""></picture>Product label</p><h2>Heading</h2><p>Body</p>
      </div></div></div></div>`;
    const block = document.querySelector('.rich-content');
    init(block);

    const [eyebrow, lockup, , body] = block.querySelector('.content').children;
    expect(eyebrow.classList.contains('eyebrow')).to.be.true;
    expect(lockup.classList.contains('eyebrow')).to.be.true;
    expect(body.classList.contains('eyebrow')).to.be.false;
  });

  describe('jump links', () => {
    beforeEach(() => {
      document.body.innerHTML = `<div class="section"><div class="rich-content jump-link"><div><div>
        <h2>Heading</h2>
        <p><a href="#get-insights">Get Insights</a> | <a href="#share">Share</a> | <a href="#missing">Missing</a></p>
        </div></div></div></div>
        <div class="section" id="get-insights"><a href="/x">First link</a></div>
        <div class="section" id="share" tabindex="0"></div>
        <div class="section" id="titled"><h2 style="display:none">Hidden title</h2><h3>Visible title</h3></div>
        <div class="section" id="2024-plans"><h2 style="visibility:hidden">Invisible</h2><h3>Plans</h3></div>`;
      init(document.querySelector('.rich-content'));
    });
    afterEach(() => {
      sinon.restore();
      delete window.lenis;
    });

    const click = (index) => document.querySelectorAll('.jump-link-anchor')[index].click();

    it('moves focus to the target section and cleans up the temporary tabindex on blur', () => {
      const target = document.getElementById('get-insights');
      click(0);
      expect(document.activeElement === target).to.be.true;
      expect(target.getAttribute('tabindex')).to.equal('-1');
      target.blur();
      expect(target.hasAttribute('tabindex')).to.be.false;
    });

    it('keeps an authored tabindex on the target', () => {
      const target = document.getElementById('share');
      click(1);
      expect(document.activeElement === target).to.be.true;
      target.blur();
      expect(target.getAttribute('tabindex')).to.equal('0');
    });

    it('focuses the first visible heading in the target section', () => {
      document.querySelector('.jump-link-anchor').href = '#titled';
      const heading = document.querySelector('#titled h3');
      click(0);
      expect(document.activeElement === heading).to.be.true;
      heading.blur();
      expect(heading.hasAttribute('tabindex')).to.be.false;
    });

    it('moves focus when scrolling with Lenis', () => {
      window.lenis = { scrollTo: sinon.spy() };
      const target = document.getElementById('get-insights');
      click(0);
      expect(window.lenis.scrollTo.calledOnceWith(target)).to.be.true;
      expect(document.activeElement === target).to.be.true;
    });

    it('scrolls to non-selector ids and skips visibility:hidden headings', async () => {
      const scrollTo = sinon.stub(window, 'scrollTo');
      document.querySelector('.jump-link-anchor').href = '#2024-plans';
      const target = document.getElementById('2024-plans');
      const top = target.getBoundingClientRect().top + window.scrollY;
      click(0);
      // The gnav height helper is imported lazily, so the scroll lands asynchronously.
      const isScrolled = () => scrollTo.calledWithMatch({ top });
      const start = performance.now();
      while (!isScrolled() && performance.now() - start < 1500) {
        await new Promise((resolve) => { setTimeout(resolve, 20); });
      }
      expect(isScrolled()).to.be.true;
      expect(document.activeElement === target.querySelector('h3')).to.be.true;
    });

    it('leaves focus on the link when the target does not exist', () => {
      const anchor = document.querySelectorAll('.jump-link-anchor')[2];
      anchor.focus();
      anchor.click();
      expect(document.activeElement === anchor).to.be.true;
    });
  });

  describe('lazily loaded dependencies', () => {
    const waitFor = async (check, timeout = 1500) => {
      const start = performance.now();
      while (!check() && performance.now() - start < timeout) {
        await new Promise((resolve) => { setTimeout(resolve, 20); });
      }
      return check();
    };

    it('keeps focused links clear of the sticky header on merch-moment sections', async () => {
      await new Promise((resolve) => { loadStyle('/libs/c2/blocks/rich-content/rich-content.css', resolve); });
      document.body.innerHTML = `<header style="display:block;height:64px"></header>
        <div class="section" style="--s2a-spacing-lg: 16px"><div class="rich-content merch-moment">
          <div><div><h2>Heading</h2><p>Body <a href="#x">Link</a></p></div></div>
        </div></div>`;
      const block = document.querySelector('.rich-content');
      init(block);

      const section = block.closest('.section');
      const isSet = await waitFor(() => section.style.getPropertyValue('--rc-nav-height') === '64px');
      expect(isSet).to.be.true;
      // The CSS consumer of the variable: focused links scroll to below the header.
      expect(getComputedStyle(block.querySelector('.foreground a')).scrollMarginTop).to.equal('80px');
    });

    it('re-applies media spacing on resize', async () => {
      document.body.innerHTML = `<div class="section"><div class="rich-content media spacing-xl">
          <div><div><picture><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt=""></picture></div>
          <div><h2>Heading</h2><p>Body</p></div></div>
        </div></div>`;
      const block = document.querySelector('.rich-content');
      init(block);
      expect(block.style.getPropertyValue('--rc-media-spacing-top')).to.not.equal('');

      block.style.removeProperty('--rc-media-spacing-top');
      // Same module instance the block imports lazily; once resolved, its resize listener is set.
      await import('../../../libs/utils/action.js');
      await new Promise((resolve) => { setTimeout(resolve, 0); });
      window.dispatchEvent(new Event('resize'));
      const isReapplied = await waitFor(() => block.style.getPropertyValue('--rc-media-spacing-top') !== '', 1500);
      expect(isReapplied).to.be.true;
    });
  });
});
