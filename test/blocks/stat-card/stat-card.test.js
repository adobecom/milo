import { readFile } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';

describe('Stat Card', () => {
  let init;
  let foundationMeta;

  before(async () => {
    foundationMeta = document.createElement('meta');
    foundationMeta.name = 'foundation';
    foundationMeta.content = 'c2';
    document.head.appendChild(foundationMeta);
    ({ default: init } = await import('../../../libs/c2/blocks/stat-card/stat-card.js'));
  });

  after(() => {
    foundationMeta?.remove();
  });

  it('adds stat-card-section class and parses percent metric with byline, heading, detail, and standalone link', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/default.html' });
    const block = document.querySelector('.stat-card');
    await init(block);

    expect(block.closest('.section').classList.contains('stat-card-section')).to.be.true;

    const metric = block.querySelector('.stat-metric');
    expect(metric).to.exist;
    expect(metric.querySelector('h2.heading-2 .stat-number').textContent).to.equal('48');
    expect(metric.querySelector('.stat-unit.stat-unit-percent.heading-3').textContent).to.equal('%');
    expect(metric.querySelector('.stat-byline.eyebrow').textContent).to.equal('growth');

    const heading = block.querySelector('h3');
    expect(heading.classList.contains('heading-6')).to.be.true;

    const body = block.querySelector('p.body-md');
    expect(body).to.exist;
    expect(body.textContent).to.include('Body copy');

    const detail = block.querySelector('.stat-detail');
    expect(detail).to.exist;
    expect(detail.classList.contains('caption')).to.be.true;
    expect(detail.classList.contains('body-md')).to.be.false;

    const links = [...block.querySelectorAll('a')];
    const standalone = links.find((a) => a.textContent.trim() === 'Learn more');
    const inline = links.find((a) => a.textContent.trim() === 'inline link');
    expect(standalone.classList.contains('standalone-link')).to.be.true;
    expect(standalone.classList.contains('label')).to.be.true;
    expect(inline.classList.contains('standalone-link')).to.be.false;
  });

  it('decorates featured top slot with federated SVG media, eyebrow, and multiplier metric', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/featured.html' });
    const block = document.querySelector('.stat-card');
    await init(block);

    const topSlot = block.querySelector('.stat-top');
    expect(topSlot).to.exist;

    const media = topSlot.querySelector('p.stat-media');
    expect(media).to.exist;
    expect(media.querySelector('img').getAttribute('src')).to.include('/federal/icons/logo.svg');

    const eyebrow = topSlot.querySelector('p.eyebrow');
    expect(eyebrow).to.exist;
    expect(eyebrow.textContent.trim()).to.equal('Eyebrow dolor sit');

    const metric = block.querySelector('.stat-metric');
    expect(metric.querySelector('h2.heading-2 .stat-number').textContent).to.equal('4');
    expect(metric.querySelector('.stat-unit.stat-unit-multiplier').textContent).to.equal('x');
    expect(metric.querySelector('.stat-byline.eyebrow').textContent).to.equal('expansion');
  });

  it('handles plain numbers, bylines, buttons, linked headings, bare pictures, and edge cases', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/variants.html' });
    const [
      plainCard,
      emCard,
      buttonCard,
      barePicCard,
      headinglessCard,
      emptyCard,
    ] = document.querySelectorAll('.stat-card');

    await Promise.all([
      plainCard,
      emCard,
      buttonCard,
      barePicCard,
      headinglessCard,
      emptyCard,
    ].map((card) => init(card)));

    expect(plainCard.querySelector('.stat-number').textContent).to.equal('10');
    expect(plainCard.querySelector('.stat-unit')).to.be.null;
    expect(plainCard.querySelector('.stat-byline')).to.be.null;
    expect(plainCard.querySelector('p').textContent.trim()).to.equal('Plain number without unit or byline.');

    expect(emCard.querySelector('.stat-number').textContent).to.equal('$4.2M');
    expect(emCard.querySelector('.stat-byline').textContent).to.equal('annual savings');
    expect(emCard.querySelectorAll('p').length).to.equal(1);

    const headingLink = buttonCard.querySelector('h3 a');
    const ctaButton = buttonCard.querySelector('a.con-button');
    const standaloneLink = buttonCard.querySelector('a.standalone-link');
    expect(headingLink.classList.contains('standalone-link')).to.be.false;
    expect(headingLink.classList.contains('label')).to.be.false;
    expect(ctaButton).to.exist;
    expect(ctaButton.classList.contains('standalone-link')).to.be.false;
    expect(ctaButton.classList.contains('label')).to.be.false;
    expect(standaloneLink).to.exist;
    expect(standaloneLink.textContent.trim()).to.equal('Learn more');

    const bareMedia = barePicCard.querySelector('.stat-top picture.stat-media');
    expect(bareMedia).to.exist;
    expect(bareMedia.querySelector('img').getAttribute('src')).to.include('/federal/icons/icon.svg');

    expect(headinglessCard.querySelector('.stat-top')).to.be.null;
    expect(headinglessCard.querySelector('p.body-md')).to.exist;

    expect(emptyCard.querySelector('.stat-content')).to.be.null;
  });
});
