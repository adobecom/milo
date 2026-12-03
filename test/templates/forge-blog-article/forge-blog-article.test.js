import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { setConfig, loadTemplate } from '../../../libs/utils/utils.js';

const NAME = 'forge-blog-article';

describe('forge-blog-article template', () => {
  before(async () => {
    setConfig({ miloLibs: '/libs', codeRoot: '/test/templates/forge-blog-article/mocks' });
    document.head.innerHTML = `<meta name="foundation" content="c2"><meta name="template" content="${NAME}">`;
    document.body.innerHTML = await readFile({ path: './mocks/body.html' });
    sinon.spy(console, 'log');
    await loadTemplate();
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
      .blog-divider-frame { --forge-blog-header-divider-gap: 48px; --forge-blog-header-divider-dots: block-dots; }
      .forge-ai-summary { margin: 24px auto; }
      @media (width >= 768px) { .blog-divider-frame { margin-block-end: var(--forge-blog-header-divider-gap); } }
      .forge-blog-related-content > [class*="heading-"] { font-weight: 700; }
      .heading-6 { font: 700 14px/14px serif; }
      .forge-blog-related-content .consonant-CardsGrid .consonant-Card.horizontal-card { height: 80px; }
      .forge-blog-related-content .consonant-CardsGrid .consonant-Card.horizontal-card .consonant-Card-title {
        -webkit-line-clamp: 3;
      }
    `;
    document.head.append(blockRules);
  });

  after(() => {
    // eslint-disable-next-line no-console
    console.log.restore();
  });

  it('loads its stylesheet and module from milo, not from the site', () => {
    const link = document.head.querySelector(`link[href$="${NAME}.css"]`);
    expect(link.getAttribute('href')).to.equal(`/libs/templates/${NAME}/${NAME}.css`);
    expect(document.body.classList.contains(NAME)).to.be.true;
    // eslint-disable-next-line no-console
    expect(console.log.calledWithMatch(`failed to load module for ${NAME}`)).to.be.false;
  });

  it('spaces the article text after the header, and not the closing promo', () => {
    const [first, second] = document.querySelectorAll('main > .section:nth-child(2) .content > p');
    const promo = document.querySelector('main > [data-footer-promo] .content > p');
    expect(getComputedStyle(first).marginBlockEnd).to.equal('24px');
    expect(getComputedStyle(second).marginBlockEnd).to.equal('24px');
    expect(getComputedStyle(promo).marginBlockEnd).to.not.equal('24px');
  });

  it('opens each later section with the section space and the first section closer', () => {
    const [first, later] = document.querySelectorAll('.blog-article-start .content > h2');
    const alone = document.querySelector('.blog-article-section:not(.blog-article-start) .content > h2');
    expect(getComputedStyle(first).marginBlockStart).to.equal('40px');
    expect(getComputedStyle(later).marginBlockStart).to.equal('56px');
    expect(getComputedStyle(alone).marginBlockStart).to.equal('56px');
  });

  it('gives the first section the closer space when its heading sits alone in its section', () => {
    const intro = document.querySelector('.blog-article-start .content');
    const moved = [...intro.querySelectorAll(':scope > h2')].map((heading) => [heading, heading.nextSibling]);
    moved.forEach(([heading]) => heading.remove());
    const alone = document.querySelector('.blog-article-section:not(.blog-article-start) .content > h2');
    expect(getComputedStyle(alone).marginBlockStart).to.equal('40px');
    moved.forEach(([heading, next]) => intro.insertBefore(heading, next));
  });

  it('sets the article and takeaways headings in the body font at the blog sizes', async () => {
    const type = (el) => {
      const style = getComputedStyle(el);
      return [style.fontFamily, style.fontWeight, style.fontSize, style.lineHeight];
    };
    const heading = document.querySelector('.blog-article-start .content > h2');
    const takeaways = document.querySelector('.forge-ai-summary h2');
    expect(type(heading)).to.deep.equal(['Georgia', '800', '36px', '45px']);
    expect(type(takeaways)).to.deep.equal(['Georgia', '800', '20px', '25px']);
    await setViewport({ width: 375, height: 600 });
    expect(type(heading)).to.deep.equal(['Georgia', '800', '24px', '30px']);
    expect(type(takeaways)).to.deep.equal(['Georgia', '800', '20px', '25px']);
    await setViewport({ width: 800, height: 600 });
  });

  it('sets the article title in the body font at 64/80, and at 28/32 on phones', async () => {
    const title = document.querySelector('.blog-header-title h1');
    const keys = ['fontFamily', 'fontWeight', 'fontSize', 'lineHeight', 'letterSpacing'];
    const type = () => keys.map((key) => getComputedStyle(title)[key]);
    expect(type()).to.deep.equal(['Georgia', '800', '64px', '80px', 'normal']);
    await setViewport({ width: 375, height: 600 });
    expect(type()).to.deep.equal(['Georgia', '800', '28px', '32px', 'normal']);
    await setViewport({ width: 800, height: 600 });
  });

  it('spaces the article 40px below the header rule on tablets and 56px from 1280', async () => {
    const frame = document.querySelector('.blog-divider-frame');
    const summary = document.querySelector('.blog-article-start > .forge-ai-summary');
    expect(getComputedStyle(summary).marginBlockStart).to.equal('0px');
    expect(getComputedStyle(frame).marginBlockEnd).to.equal('40px');
    await setViewport({ width: 1280, height: 600 });
    expect(getComputedStyle(frame).marginBlockEnd).to.equal('56px');
    await setViewport({ width: 800, height: 600 });
  });

  it('draws the frame rules as 2px dots every 5px', () => {
    const frame = document.querySelector('.blog-divider-frame');
    const dots = getComputedStyle(frame).getPropertyValue('--forge-blog-header-divider-dots').trim();
    expect(dots).to.equal('#dadada 0 2px, transparent 2px 5px');
  });

  it('keeps the desktop body size on tablets and steps it down on phones', async () => {
    const text = document.querySelector('.blog-article-start .content > p');
    const size = () => [getComputedStyle(text).fontSize, getComputedStyle(text).lineHeight];
    expect(size()).to.deep.equal(['20px', '30px']);
    await setViewport({ width: 375, height: 600 });
    expect(size()).to.deep.equal(['16px', '24px']);
    await setViewport({ width: 800, height: 600 });
  });

  it('centres the page grid in the container on wide screens and keeps the C2 margins below it', async () => {
    const main = document.querySelector('main');
    const probe = document.createElement('div');
    probe.style.width = 'var(--grid-margin-width)';
    main.append(probe);
    const margin = () => parseFloat(getComputedStyle(probe).width);
    await setViewport({ width: 1920, height: 800 });
    expect(main.clientWidth - 2 * margin()).to.equal(1200);
    await setViewport({ width: 1200, height: 800 });
    expect(margin()).to.be.closeTo(main.clientWidth * 0.08333, 0.1);
    probe.remove();
    await setViewport({ width: 800, height: 600 });
  });

  it('opens a 44px gap beside the rail on tablets, so the article starts at x 300 at 768', () => {
    const probe = document.createElement('div');
    probe.style.width = 'var(--forge-blog-side-navigation-column-gap)';
    document.querySelector('main > .blog-article-section').append(probe);
    expect(getComputedStyle(probe).width).to.equal('44px');
    probe.remove();
  });

  it('sets both rail labels in the body font at the rail label size', async () => {
    const labels = [
      document.querySelector('.blog-side-navigation-panel > p'),
      document.querySelector('.forge-blog-related-content > h3'),
    ];
    const type = () => labels.map((label) => {
      const style = getComputedStyle(label);
      return [style.fontFamily, style.fontWeight, style.fontSize, style.lineHeight, style.textTransform].join(' ');
    });
    expect(type()).to.deep.equal(Array(2).fill('Georgia 800 16px 20px uppercase'));
    await setViewport({ width: 1280, height: 600 });
    expect(type()).to.deep.equal(Array(2).fill('Georgia 800 18px 22.5px uppercase'));
    await setViewport({ width: 800, height: 600 });
  });

  it('packs the jump links 8px apart beside the article and keeps the roomy rows on phones', async () => {
    const list = document.querySelector('.forge-blog-side-navigation nav > ul');
    const link = list.querySelector('a');
    expect(getComputedStyle(link).padding).to.equal('4px 16px');
    expect(getComputedStyle(list).paddingBlock).to.equal('8px');
    await setViewport({ width: 375, height: 600 });
    expect(getComputedStyle(link).padding).to.equal('12px');
    expect(getComputedStyle(list).paddingBlock).to.equal('0px');
    await setViewport({ width: 800, height: 600 });
  });

  it('leaves the collapsed jump link to the side navigation block clamp', async () => {
    await setViewport({ width: 375, height: 600 });
    const label = document.querySelector('.forge-blog-side-navigation .blog-side-navigation-label');
    expect(getComputedStyle(label).webkitLineClamp).to.equal('2');
    expect(getComputedStyle(label).overflow).to.equal('hidden');
    await setViewport({ width: 800, height: 600 });
  });

  it('keeps the related cards at the block height and three title lines, with roomier copy', () => {
    const card = document.querySelector('.forge-blog-related-content .consonant-Card');
    expect(getComputedStyle(card).height).to.equal('80px');
    expect(getComputedStyle(card.querySelector('.consonant-Card-title')).webkitLineClamp).to.equal('3');
    expect(getComputedStyle(card.querySelector('.consonant-Card-content')).padding).to.equal('8px 16px');
  });

  it('styles the forge-* blog blocks', () => {
    const summary = document.querySelector('.forge-ai-summary');
    expect(getComputedStyle(summary).borderTopLeftRadius).to.equal('16px');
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
    await setViewport({ width: 800, height: 600 });
  });
});
