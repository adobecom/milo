import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import initExploreCard from '../../../libs/c2/blocks/explore-card/explore-card.js';

describe('C2 Section Metadata styles', () => {
  const styles = [];
  const loadStyle = (path) => new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL(path, import.meta.url).href;
    link.onload = resolve;
    styles.push(link);
    document.head.append(link);
  });

  before(async () => {
    await Promise.all([
      loadStyle('../../../libs/c2/styles/styles.css'),
      loadStyle('../../../libs/c2/blocks/explore-card/explore-card.css'),
      loadStyle('../../../libs/c2/blocks/section-metadata/section-metadata.css'),
    ]);
  });

  after(async () => {
    styles.forEach((link) => link.remove());
    document.body.innerHTML = '';
    await setViewport({ width: 800, height: 600 });
  });

  it('supports all twelve masonry spans while keeping cards within the mobile grid', async () => {
    document.body.innerHTML = '<div class="section masonry-layout"><div></div></div>';
    const card = document.querySelector('.masonry-layout > div');
    for (const width of [375, 767, 768, 1024, 1440, 1920]) {
      await setViewport({ width, height: 800 });
      for (let span = 1; span <= 12; span += 1) {
        card.className = `grid-span-${span}`;
        expect(getComputedStyle(card).gridColumnStart)
          .to.equal(`span ${width < 768 ? 6 : span}`);
      }
    }
  });

  it('limits the new list styling to bento-hero sections with or without foreground-right', async () => {
    await setViewport({ width: 1024, height: 800 });
    for (const variant of [false, true]) {
      document.body.innerHTML = await readFile({ path: '../explore-card/mocks/default.html' });
      const block = document.querySelector('.explore-card');
      block.classList.toggle('foreground-right', variant);
      block.querySelector('h3').insertAdjacentHTML('afterend', '<ul><li>Card feature</li></ul>');
      const section = block.closest('.section');
      section.classList.add('bento');
      initExploreCard(block);
      for (const hero of [false, true, false]) {
        section.classList.toggle('bento-hero', hero);
        const style = getComputedStyle(block.querySelector('li'));
        expect(style.display).to.equal(hero ? 'flex' : 'list-item');
        expect(style.listStyleType).to.equal(hero ? 'none' : 'disc');
      }
    }
  });
});
