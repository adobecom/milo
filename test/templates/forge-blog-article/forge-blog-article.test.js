import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { setConfig, loadTemplate } from '../../../libs/utils/utils.js';

const NAME = 'forge-blog-article';
// The article's desktop layout starts at 1024px; the suite rests there.
const REST = { width: 1024, height: 600 };

describe('forge-blog-article template', () => {
  before(async () => {
    setConfig({ miloLibs: '/libs', codeRoot: '/test/templates/forge-blog-article/mocks' });
    document.head.innerHTML = `<meta name="foundation" content="c2"><meta name="template" content="${NAME}">`;
    document.body.innerHTML = await readFile({ path: './mocks/body.html' });
    sinon.spy(console, 'log');
    await loadTemplate();
    await setViewport(REST);
    // On a page the blocks' stylesheets load after the template; the template must beat these.
    const blockRules = document.createElement('style');
    blockRules.textContent = `
      main .forge-blog-side-navigation nav > ul { padding: 0; }
      .forge-blog-side-navigation .blog-side-navigation-label {
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        overflow: hidden;
      }
      :where(main) { --forge-blog-header-divider-gap: 16px; }
      .forge-ai-summary { margin: 24px auto; }
      @media (width >= 1024px) {
        main > .section:has(> .forge-blog-header) { margin-block-end: var(--forge-blog-header-divider-gap); }
      }
      .forge-blog-related-content > [class*="heading-"] { font-weight: 700; }
      .heading-6 { font: 700 14px/14px serif; }
      .forge-blog-related-content .consonant-CardsGrid .consonant-Card.horizontal-card { height: 80px; }
      .forge-blog-related-content .consonant-CardsGrid .consonant-Card.horizontal-card .consonant-Card-title {
        -webkit-line-clamp: 3;
      }
    `;
    document.head.append(blockRules);
  });

  after(async () => {
    // eslint-disable-next-line no-console
    console.log.restore();
    await setViewport(REST);
  });

  it('loads its stylesheet and module from milo, not from the site', () => {
    const link = document.head.querySelector(`link[href$="${NAME}.css"]`);
    expect(link.getAttribute('href')).to.equal(`/libs/templates/${NAME}/${NAME}.css`);
    expect(document.body.classList.contains(NAME)).to.be.true;
    // eslint-disable-next-line no-console
    expect(console.log.calledWithMatch(`failed to load module for ${NAME}`)).to.be.false;
  });

  it('spaces the article text 16px apart after the header, and not the closing promo', () => {
    const main = document.querySelector('main');
    const [first, second] = document.querySelectorAll('main > .section:nth-child(2) .content > p');
    const promo = document.querySelector('main > [data-footer-promo] .content > p');
    expect(getComputedStyle(first).marginBlockEnd).to.equal('16px');
    expect(getComputedStyle(second).marginBlockEnd).to.equal('16px');
    main.style.setProperty('--s2a-spacing-md', '17px');
    try {
      expect(getComputedStyle(first).marginBlockEnd).to.equal('17px');
      expect(getComputedStyle(promo).marginBlockEnd).to.not.equal('17px');
    } finally {
      main.style.setProperty('--s2a-spacing-md', '16px');
    }
  });

  it('opens every section with the 48px section space, and 80px from 1441', async () => {
    const main = document.querySelector('main');
    main.style.setProperty('--s2a-spacing-3xl', '48px');
    const headings = [
      ...document.querySelectorAll('.blog-article-start .content > h2'),
      document.querySelector('.blog-article-section:not(.blog-article-start) .content > h2'),
    ];
    const space = () => headings.map((heading) => getComputedStyle(heading).marginBlockStart);
    try {
      expect(space()).to.deep.equal(Array(3).fill('48px'));
      await setViewport({ width: 1440, height: 600 });
      expect(space()).to.deep.equal(Array(3).fill('48px'));
      await setViewport({ width: 1441, height: 600 });
      expect(space()).to.deep.equal(Array(3).fill('80px'));
    } finally {
      main.style.removeProperty('--s2a-spacing-3xl');
      await setViewport(REST);
    }
  });

  it('gives the first section heading the same space when it sits alone in its section', () => {
    const main = document.querySelector('main');
    main.style.setProperty('--s2a-spacing-3xl', '48px');
    const intro = document.querySelector('.blog-article-start .content');
    const moved = [...intro.querySelectorAll(':scope > h2')].map((heading) => [heading, heading.nextSibling]);
    moved.forEach(([heading]) => heading.remove());
    try {
      const alone = document.querySelector('.blog-article-section:not(.blog-article-start) .content > h2');
      expect(getComputedStyle(alone).marginBlockStart).to.equal('48px');
    } finally {
      moved.forEach(([heading, next]) => intro.insertBefore(heading, next));
      main.style.removeProperty('--s2a-spacing-3xl');
    }
  });

  it('sets the article and takeaways headings in the display face at the Figma sizes', async () => {
    const main = document.querySelector('main');
    const tokens = {
      '--heading-font-family': 'Verdana',
      '--s2a-font-weight-heading': '900',
      '--s2a-font-size-3xl': '32px',
      '--s2a-font-size-6xl': '48px',
      '--s2a-font-letter-spacing-4xl': '-0.48px',
      '--s2a-font-letter-spacing-xl': '-1.44px',
      '--s2a-font-line-height-20': '20px',
      '--s2a-font-line-height-24': '24px',
    };
    Object.entries(tokens).forEach(([name, value]) => main.style.setProperty(name, value));
    const keys = ['fontFamily', 'fontWeight', 'fontSize', 'lineHeight', 'letterSpacing'];
    const type = (el) => keys.map((key) => getComputedStyle(el)[key]);
    const heading = document.querySelector('.blog-article-start .content > h2');
    const takeaways = document.querySelector('.forge-ai-summary h2');
    const phone = [['Verdana', '900', '24px', '24px', '-0.48px'], ['Verdana', '900', '18px', '20px', '-0.48px']];
    const sizes = [
      [375, phone],
      [1023, phone],
      [1024, [['Verdana', '900', '32px', '32px', '-0.48px'], ['Verdana', '900', '20px', '20px', '-0.48px']]],
      [1440, [['Verdana', '900', '48px', '48px', '-1.44px'], ['Verdana', '900', '24px', '24px', '-0.48px']]],
    ];
    try {
      for (const [width, expected] of sizes) {
        await setViewport({ width, height: 600 });
        expect([type(heading), type(takeaways)], `at ${width}px`).to.deep.equal(expected);
      }
    } finally {
      Object.keys(tokens).forEach((name) => main.style.removeProperty(name));
      await setViewport(REST);
    }
  });

  it('sets the article title in the display face at 32/32 below 1024, 48/48 from 1024 and 56/56 from 1280', async () => {
    const main = document.querySelector('main');
    const tokens = {
      '--heading-font-family': 'Courier',
      '--s2a-font-weight-heading': '900',
      '--s2a-font-size-3xl': '32px',
      '--s2a-font-size-6xl': '48px',
      '--s2a-font-size-7xl': '56px',
      '--s2a-font-line-height-48': '48px',
      '--s2a-font-line-height-56': '56px',
      '--s2a-font-letter-spacing-3xl': '-0.96px',
      '--s2a-font-letter-spacing-xl': '-1.44px',
      '--s2a-font-letter-spacing-lg': '-1.68px',
    };
    Object.entries(tokens).forEach(([name, value]) => main.style.setProperty(name, value));
    const title = document.querySelector('.blog-header-title h1');
    const keys = ['fontFamily', 'fontWeight', 'fontSize', 'lineHeight', 'letterSpacing'];
    const type = () => keys.map((key) => getComputedStyle(title)[key]);
    try {
      expect(type()).to.deep.equal(['Courier', '900', '48px', '48px', '-1.44px']);
      await setViewport({ width: 1280, height: 600 });
      expect(type()).to.deep.equal(['Courier', '900', '56px', '56px', '-1.68px']);
      await setViewport({ width: 1023, height: 600 });
      expect(type()).to.deep.equal(['Courier', '900', '32px', '32px', '-0.96px']);
      await setViewport({ width: 375, height: 600 });
      expect(type()).to.deep.equal(['Courier', '900', '32px', '32px', '-0.96px']);
    } finally {
      Object.keys(tokens).forEach((name) => main.style.removeProperty(name));
      await setViewport(REST);
    }
  });

  it('starts the article a frame space under the sheet top: 16px under the band from 1024, 48px from 1441', async () => {
    const main = document.querySelector('main');
    main.style.setProperty('--s2a-spacing-3xl', '48px');
    main.style.setProperty('--s2a-spacing-xl', '32px');
    const summary = document.querySelector('.blog-article-start > .forge-ai-summary');
    const probe = document.createElement('div');
    probe.style.inlineSize = 'var(--forge-blog-header-divider-gap)';
    main.append(probe);
    const gap = () => getComputedStyle(probe).inlineSize;
    try {
      expect(getComputedStyle(summary).marginBlockStart).to.equal('0px');
      expect(gap()).to.equal('16px');
      await setViewport({ width: 1440, height: 600 });
      expect(gap()).to.equal('16px');
      await setViewport({ width: 1441, height: 600 });
      expect(gap()).to.equal('48px');
    } finally {
      probe.remove();
      main.style.removeProperty('--s2a-spacing-3xl');
      main.style.removeProperty('--s2a-spacing-xl');
      await setViewport(REST);
    }
  });

  it('draws the frame in 2px dots every 5px, in the disabled border colour from 1024px and the subtle one below', async () => {
    const main = document.querySelector('main');
    const dots = () => getComputedStyle(main).getPropertyValue('--forge-blog-header-divider-dots').trim();
    const seen = [];
    for (const width of [375, 1023, 1024, 1920]) {
      await setViewport({ width, height: 600 });
      seen.push(dots());
    }
    await setViewport(REST);
    expect(seen).to.deep.equal([
      '#dadada 0 2px, transparent 2px 5px',
      '#dadada 0 2px, transparent 2px 5px',
      '#c6c6c6 0 2px, transparent 2px 5px',
      '#c6c6c6 0 2px, transparent 2px 5px',
    ]);
  });

  it('sets the body at 16/20, 18/24 from 1024 and 20/24 from 1280, in the subtle colour', async () => {
    const main = document.querySelector('main');
    const tokens = {
      '--s2a-font-line-height-20': '20px',
      '--s2a-font-line-height-24': '24px',
      '--s2a-color-content-subtle': 'rgb(1, 2, 3)',
    };
    Object.entries(tokens).forEach(([name, value]) => main.style.setProperty(name, value));
    const text = document.querySelector('.blog-article-start .content > p');
    const size = () => [getComputedStyle(text).fontSize, getComputedStyle(text).lineHeight];
    try {
      expect(size()).to.deep.equal(['18px', '24px']);
      expect(getComputedStyle(text).color).to.equal('rgb(1, 2, 3)');
      await setViewport({ width: 1023, height: 600 });
      expect(size()).to.deep.equal(['16px', '20px']);
      await setViewport({ width: 375, height: 600 });
      expect(size()).to.deep.equal(['16px', '20px']);
      await setViewport({ width: 1440, height: 600 });
      expect(size()).to.deep.equal(['20px', '24px']);
    } finally {
      Object.keys(tokens).forEach((name) => main.style.removeProperty(name));
      await setViewport(REST);
    }
  });

  it('centres a 1600px frame at 1920 and a 1920px frame at 2560, and keeps the C2 margins below', async () => {
    const main = document.querySelector('main');
    const probe = document.createElement('div');
    probe.style.width = 'var(--grid-margin-width)';
    main.append(probe);
    const margin = () => parseFloat(getComputedStyle(probe).width);
    try {
      await setViewport({ width: 2560, height: 800 });
      expect(main.clientWidth - 2 * margin()).to.be.closeTo(1920, 0.1);
      await setViewport({ width: 1920, height: 800 });
      expect(margin()).to.be.closeTo(main.clientWidth * 0.08333, 0.1);
      await setViewport({ width: 1200, height: 800 });
      expect(margin()).to.be.closeTo(main.clientWidth * 0.08333, 0.1);
    } finally {
      probe.remove();
      await setViewport(REST);
    }
  });

  it('gives the rail 4 of the 12 columns below 1280px and a third of the frame from 1280px, three column pads of gap and a centred line', async () => {
    const main = document.querySelector('main');
    // C2's grid: 12 columns 8px apart from 768px.
    const grid = { '--s2a-spacing-3xl': '48px', '--s2a-border-width-sm': '1px', '--grid-gutter': '8px', '--grid-columns': '12' };
    Object.entries(grid).forEach(([name, value]) => main.style.setProperty(name, value));
    // Fixed, so the percentages resolve against the viewport, as they do against main on the page.
    const probes = ['column', 'column-gap'].map((name) => `--forge-blog-side-navigation-${name}`)
      .concat('--forge-blog-header-divider-inline-space')
      .map((name) => {
        const probe = document.createElement('div');
        probe.style.cssText = `position: fixed; inline-size: var(${name});`;
        document.querySelector('main > .blog-article-section').append(probe);
        return probe;
      });
    const sizes = () => probes.map((probe) => parseFloat(getComputedStyle(probe).inlineSize));
    // 4 columns and the 3 gutters between them (a third of the frame less 2 gutters), less a
    // column pad each side.
    const columns = (width) => (width - 2 * width * 0.08333 - 2 * 8) / 3 - 2 * 48;
    try {
      for (const width of [1024, 1279]) {
        await setViewport({ width, height: 800 });
        const [column, ...rest] = sizes();
        expect(column, `at ${width}px`).to.be.closeTo(columns(width), 0.02);
        expect(rest, `at ${width}px`).to.deep.equal([144, 47]);
      }
      expect(columns(1024)).to.be.closeTo(183.11, 0.01);
      // From 1280px a third of the frame, as before.
      const thirds = [[1280, [256, 144, 47]], [1440, [300, 144, 47]], [1920, [368, 240, 79]]];
      for (const [width, values] of thirds) {
        await setViewport({ width, height: 800 });
        expect(sizes(), `at ${width}px`).to.deep.equal(values);
      }
      // Below 1024px there is no rail column: the properties are unset.
      await setViewport({ width: 1023, height: 800 });
      expect(sizes()).to.deep.equal([0, 0, 0]);
    } finally {
      probes.forEach((probe) => probe.remove());
      Object.keys(grid).forEach((name) => main.style.removeProperty(name));
      await setViewport(REST);
    }
  });

  it('sets both rail labels in the heading face, 16/16 below 1024, 16/18 from 1024 and 18/18 from 1280', async () => {
    const tokens = document.createElement('link');
    tokens.rel = 'stylesheet';
    // The C2 stylesheet defines the heading stack, with the web font behind the local names.
    tokens.href = '/libs/c2/styles/styles.css';
    await new Promise((resolve) => {
      tokens.onload = resolve;
      document.head.append(tokens);
    });
    const labels = [
      document.querySelector('.blog-side-navigation-panel > p'),
      document.querySelector('.forge-blog-related-content > h3'),
    ];
    const type = () => labels.map((label) => {
      const style = getComputedStyle(label);
      return [style.fontFamily, style.fontWeight, style.fontSize, style.lineHeight, style.letterSpacing, style.textTransform].join(' ');
    });
    try {
      for (const [width, size] of [[375, '16px 16px'], [1023, '16px 16px'], [1024, '16px 18px'], [1280, '18px 18px']]) {
        await setViewport({ width, height: 600 });
        expect(type(), `at ${width}px`).to.deep.equal(Array(2).fill(`"Adobe Clean Display Black", "Adobe Clean Display", adobe-clean-display, "Arial Bold Adjusted", sans-serif 900 ${size} -0.2px none`));
      }
    } finally {
      tokens.remove();
      await setViewport(REST);
    }
  });

  it('sets the jump links flush in a 16px box at every width', async () => {
    const list = document.querySelector('.forge-blog-side-navigation nav > ul');
    const link = list.querySelector('a');
    expect([getComputedStyle(link).padding, getComputedStyle(list).padding]).to.deep.equal(['0px', '16px']);
    await setViewport({ width: 375, height: 600 });
    expect([getComputedStyle(link).padding, getComputedStyle(list).padding]).to.deep.equal(['0px', '16px']);
    await setViewport(REST);
  });

  it('leaves the collapsed jump link to the side navigation block clamp', async () => {
    await setViewport({ width: 375, height: 600 });
    const label = document.querySelector('.forge-blog-side-navigation .blog-side-navigation-label');
    expect(getComputedStyle(label).webkitLineClamp).to.equal('2');
    expect(getComputedStyle(label).overflow).to.equal('hidden');
    await setViewport(REST);
  });

  it('leaves the related cards to the block: their height, title lines, frame and copy', () => {
    const card = document.querySelector('.forge-blog-related-content .consonant-Card');
    expect(getComputedStyle(card).height).to.equal('80px');
    expect(getComputedStyle(card.querySelector('.consonant-Card-title')).webkitLineClamp).to.equal('3');
    // The block draws Figma's rail card; the template adds no edge, fill or copy padding.
    const box = getComputedStyle(card);
    const content = getComputedStyle(card.querySelector('.consonant-Card-content'));
    expect([box.borderTopStyle, box.backgroundColor, content.padding])
      .to.deep.equal(['none', 'rgba(0, 0, 0, 0)', '0px']);
  });

  it('draws the takeaways as a card from 1024 only', async () => {
    const summary = document.querySelector('.forge-ai-summary');
    expect(getComputedStyle(summary).borderTopLeftRadius).to.equal('16px');
    try {
      for (const width of [1023, 375]) {
        await setViewport({ width, height: 600 });
        const { borderTopLeftRadius, borderTopStyle } = getComputedStyle(summary);
        expect([borderTopLeftRadius, borderTopStyle], `at ${width}px`).to.deep.equal(['0px', 'none']);
      }
    } finally {
      await setViewport(REST);
    }
  });

  it('lets an authored heading-N class size a block heading and the title', () => {
    // Stand-in for milo's C2 `.heading-4` rule, at its specificity.
    const style = document.createElement('style');
    style.textContent = '.heading-4 { font-size: 40px; }';
    document.head.append(style);
    const summaryHeading = document.querySelector('.forge-ai-summary h2');
    const title = document.querySelector('.blog-header-title h1');
    const related = document.createElement('div');
    related.className = 'forge-blog-related-content';
    related.innerHTML = '<h3>Related content</h3>';
    document.querySelector('main > .section:nth-child(2)').append(related);
    const relatedHeading = related.querySelector('h3');
    const headings = [summaryHeading, relatedHeading, title];
    headings.forEach((heading) => heading.classList.add('heading-4'));

    expect(headings.map((heading) => getComputedStyle(heading).fontSize)).to.deep.equal(Array(3).fill('40px'));
    related.remove();
    style.remove();
    [summaryHeading, title].forEach((heading) => heading.classList.remove('heading-4'));
  });

  it('fits the takeaways to the text column on phones', async () => {
    await setViewport({ width: 375, height: 600 });
    const summary = document.querySelector('.forge-ai-summary');
    expect(summary.getBoundingClientRect().width).to.equal(summary.parentElement.clientWidth);
    await setViewport(REST);
  });

  it('ends the article on its last visible block when a block that hid itself comes last', () => {
    const end = document.querySelector('main > .blog-article-end');
    const text = end.querySelector('.content > p');
    // The related cards hide themselves when they cannot load and stay the section's last child.
    end.insertAdjacentHTML('beforeend', '<div class="forge-blog-related-content" data-placement="end" hidden></div>');
    const related = end.lastElementChild;
    try {
      expect(getComputedStyle(text).marginBlockEnd).to.equal('0px');
      related.hidden = false;
      expect(getComputedStyle(text).marginBlockEnd).to.equal('16px');
    } finally {
      related.remove();
    }
  });

  it('rounds the sheet into the footer black at 32 when no dark Aside follows the article, moving nothing', async () => {
    const root = document.documentElement.style;
    const main = document.querySelector('main');
    const end = main.querySelector('.blog-article-end');
    const footer = document.querySelector('footer');
    const corners = () => getComputedStyle(main, '::after');
    // The article's end, the page's last section and the footer's top edge.
    const edges = () => [
      end.getBoundingClientRect().bottom,
      main.lastElementChild.getBoundingClientRect().bottom,
      footer.getBoundingClientRect().top,
    ];
    const footerStyle = document.createElement('link');
    footerStyle.rel = 'stylesheet';
    footerStyle.href = '/libs/c2/blocks/global-footer/global-footer.css';
    await new Promise((resolve) => {
      footerStyle.onload = resolve;
      document.head.append(footerStyle);
    });
    root.setProperty('--s2a-color-gray-1000', '#000');
    root.setProperty('--s2a-border-radius-xl', '32px');
    const aside = (html) => {
      end.insertAdjacentHTML('afterend', html);
      return end.nextElementSibling;
    };
    try {
      // Until the C2 footer has loaded there is no black to round into.
      expect(corners().content).to.equal('none');
      const before = edges();
      footer.className = 'global-footer';
      const ground = getComputedStyle(footer).backgroundColor;
      expect(ground).to.equal('rgb(0, 0, 0)');
      for (const width of [375, 1024, 1440]) {
        await setViewport({ width, height: 600 });
        const s = corners();
        expect([s.content, s.position, s.zIndex, s.blockSize, s.marginBlockStart, s.pointerEvents], `at ${width}px`)
          .to.deep.equal(['""', 'relative', '1', '32px', '-32px', 'none']);
        // Each 32px tile, left then right, is clear inside its arc and the footer's ground outside.
        const arc = (at) => `radial-gradient(32px at ${at}, rgba(0, 0, 0, 0) 31px, ${ground} 32px)`;
        expect([s.backgroundImage, s.backgroundPosition, s.backgroundSize, s.backgroundRepeat], `at ${width}px`)
          .to.deep.equal([`${arc('100% 0px')}, ${arc('0px 0px')}`, '0% 100%, 100% 100%', '32px 100%, 32px 100%',
            'no-repeat, no-repeat']);
      }
      await setViewport(REST);
      expect(edges()).to.deep.equal(before);

      // A dark Aside after the article rounds the sheet itself, authored or as the footer promo.
      const authored = aside('<div class="section"><div class="aside-c2 dark content-boxed"><div class="inner"></div></div></div>');
      expect(corners().content).to.equal('none');
      authored.remove();
      const promo = aside('<div class="section" data-footer-promo><div><div class="fragment"><div class="section"><div class="aside-c2 dark"></div></div></div></div></div>');
      expect(corners().content).to.equal('none');
      promo.remove();
      const light = aside('<div class="section"><div class="aside-c2 content-boxed"><div class="inner"></div></div></div>');
      expect(corners().content).to.equal('""');
      light.remove();
    } finally {
      footer.className = '';
      footerStyle.remove();
      root.removeProperty('--s2a-color-gray-1000');
      root.removeProperty('--s2a-border-radius-xl');
      await setViewport(REST);
    }
  });

  it('keeps the dark Aside 160 in from 1441 and its columns in the centred 1920 frame at 2560', async () => {
    const tokens = document.createElement('link');
    tokens.rel = 'stylesheet';
    tokens.href = '/libs/c2/styles/styles.css';
    await new Promise((resolve) => {
      tokens.onload = resolve;
      document.head.append(tokens);
    });
    const end = document.querySelector('main > .blog-article-end');
    end.insertAdjacentHTML('afterend', '<div class="section"><div class="aside-c2 dark content-boxed"><div class="inner"></div></div></div>');
    const section = end.nextElementSibling;
    const inner = section.querySelector('.inner');
    const pads = () => {
      const style = getComputedStyle(inner);
      return [style.paddingInlineStart, style.paddingInlineEnd];
    };
    try {
      const measured = {};
      for (const width of [1441, 1920]) {
        await setViewport({ width, height: 600 });
        measured[width] = pads();
      }
      await setViewport({ width: 2560, height: 600 });
      const [start, endPad] = pads().map(parseFloat);
      // At 2560 the Figma's Aside grid is the centred 1920 container (SPEC B), with or
      // without a scrollbar.
      measured[2560] = [Math.round(inner.clientWidth - start - endPad), start === endPad];
      expect(measured).to.deep.equal({ 1441: ['160px', '160px'], 1920: ['160px', '160px'], 2560: [1920, true] });
    } finally {
      section.remove();
      tokens.remove();
      await setViewport(REST);
    }
  });
});
