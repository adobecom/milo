import { readFile } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';

import init from '../../../libs/c2/blocks/stat-card/stat-card.js';

describe('Stat Card', () => {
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

  it('handles plain numbers with regular body copy and italicized next-line bylines', async () => {
    document.body.innerHTML = await readFile({ path: './mocks/variants.html' });
    const [plainCard, emCard] = document.querySelectorAll('.stat-card');
    await init(plainCard);
    await init(emCard);

    expect(plainCard.querySelector('.stat-number').textContent).to.equal('10');
    expect(plainCard.querySelector('.stat-unit')).to.be.null;
    expect(plainCard.querySelector('.stat-byline')).to.be.null;
    expect(plainCard.querySelector('p').textContent.trim()).to.equal('Plain number without unit or byline.');

    expect(emCard.querySelector('.stat-number').textContent).to.equal('$4.2M');
    expect(emCard.querySelector('.stat-byline').textContent).to.equal('annual savings');
    expect(emCard.querySelectorAll('p').length).to.equal(1);
  });
});
