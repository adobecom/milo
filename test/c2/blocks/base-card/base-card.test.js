import { expect } from '@esm-bundle/chai';
import { setViewport } from '@web/test-runner-commands';
import { waitFor } from '../../../helpers/waitfor.js';
import { loadStyle } from '../../../../libs/utils/utils.js';
import init from '../../../../libs/c2/blocks/base-card/base-card.js';

const card = (cls, text = '<h3>Day one</h3><ul><li>Keynote</li></ul>') => {
  const section = document.createElement('div');
  section.className = 'section';
  section.innerHTML = `<div class="base-card ${cls}"><div><div>${text}</div><div><picture><img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" alt=""></picture></div></div></div>`;
  document.body.append(section);
  return section.querySelector('.base-card');
};

describe('C2 base-card', () => {
  const styles = [];
  const viewport = { width: window.innerWidth, height: window.innerHeight };

  before(async () => {
    const urls = ['styles/styles.css', 'blocks/base-card/base-card.css'];
    await Promise.all(urls.map((path) => new Promise((resolve) => {
      const url = new URL(`../../../../libs/c2/${path}`, import.meta.url);
      styles.push(loadStyle(url.href, resolve));
    })));
  });

  after(async () => {
    styles.forEach((style) => style.remove());
    await setViewport(viewport);
  });

  afterEach(() => { document.body.innerHTML = ''; });

  it('photo-tile without a link takes keyboard focus, so its list can be revealed', () => {
    const el = card('photo-tile');
    init(el);
    expect(el.getAttribute('tabindex')).to.equal('0');
  });

  it('photo-tile without a link is a group named by its heading', () => {
    const el = card('photo-tile', '<h3 id="day-one">Day one</h3><ul><li>Keynote</li></ul>');
    init(el);
    expect(el.getAttribute('role')).to.equal('group');
    expect(el.getAttribute('aria-labelledby')).to.equal('day-one');
  });

  it('photo-tile with a link is reached through the link', () => {
    const el = card('photo-tile', '<h3>Day one</h3><p><a href="/agenda">Agenda</a></p>');
    init(el);
    expect(el.hasAttribute('tabindex')).to.be.false;
  });

  it('featured-stacked keeps the photo still; other cards zoom it out on scroll', () => {
    const stacked = card('featured featured-stacked');
    init(stacked);
    expect(stacked.querySelector('picture').classList.contains('parallax-scale-down')).to.be.false;
    expect(stacked.querySelector('.media').classList.contains('parallax-featured-card-media')).to.be.true;
    const plain = card('');
    init(plain);
    expect(plain.querySelector('picture').classList.contains('parallax-scale-down')).to.be.true;
  });

  it('labels repeated and non-Latin headings with their own unique IDs', () => {
    ['東京', '大阪', '東京'].forEach((name) => {
      const el = card('photo-tile', `<h3>${name}</h3>`);
      init(el);
      const label = document.getElementById(el.getAttribute('aria-labelledby'));
      expect(label.closest('.base-card') === el).to.be.true;
    });
  });

  it('keeps a tile without a heading focusable without a dangling label', () => {
    const el = card('photo-tile', '<ul><li>Keynote</li></ul>');
    init(el);
    expect(el.tabIndex).to.equal(0);
    expect(el.hasAttribute('aria-labelledby')).to.be.false;
  });

  it('updates the focus target when viewport rows change', async () => {
    await setViewport({ width: 375, height: 800 });
    const el = card('photo-tile');
    const desktop = el.innerHTML;
    el.innerHTML = `<div><div>mobile-viewport</div></div>
      <div><div><a href="/agenda">Agenda</a></div></div>
      <div><div>desktop-viewport</div></div>${desktop}`;
    init(el);
    expect(el.hasAttribute('tabindex')).to.be.false;
    await setViewport({ width: 1440, height: 800 });
    await waitFor(() => el.querySelector('h3'));
    expect(el.tabIndex).to.equal(0);
    el.focus();
    expect(document.activeElement).to.equal(el);
    expect(el.getAttribute('aria-labelledby')).to.equal(el.querySelector('h3').id);
    await setViewport({ width: 375, height: 800 });
    await waitFor(() => el.querySelector('a'));
    ['role', 'tabindex', 'aria-labelledby'].forEach((attr) => expect(el.hasAttribute(attr)).to.be.false);
  });

  it('applies featured-stacked for the active viewport', async () => {
    await setViewport({ width: 375, height: 800 });
    const el = card('featured');
    const row = el.innerHTML;
    el.innerHTML = `<div><div>mobile-viewport</div></div>${row}
      <div><div>desktop-viewport (featured-stacked)</div></div>${row}`;
    init(el);
    expect(el.querySelector('.parallax-scale-down')).to.exist;
    await setViewport({ width: 1440, height: 800 });
    await waitFor(() => el.classList.contains('featured-stacked'));
    expect(el.querySelectorAll('.parallax-scale-down')).to.have.length(0);
  });

  it('keeps text light over the dark scrim in both color themes', () => {
    const el = card('photo-tile', '<p class="eyebrow">Day one</p><h3>Agenda</h3><ul><li>Keynote</li></ul>');
    init(el);
    const colors = () => [...el.querySelectorAll('.eyebrow, h3, li')].map((item) => getComputedStyle(item).color);
    const light = colors();
    el.parentElement.classList.add('dark');
    expect(colors()).to.deep.equal(light);
    expect(light).to.deep.equal(Array(3).fill('rgb(255, 255, 255)'));
  });

  it('grows the tile to fit enlarged text at mobile width', async () => {
    await setViewport({ width: 320, height: 800 });
    const el = card('photo-tile', `<h3>Conference and workshops</h3><ul>${'<li>Opening keynote and networking</li>'.repeat(6)}</ul>`);
    el.parentElement.classList.add('container', 'two-up');
    init(el);
    const root = document.documentElement;
    const original = root.style.fontSize;
    try {
      root.style.fontSize = '200%';
      el.focus();
      const { bottom } = el.querySelector('li:last-child').getBoundingClientRect();
      expect(bottom).to.be.at.most(el.getBoundingClientRect().bottom);
    } finally {
      root.style.fontSize = original;
    }
  });

  it('keeps the inline destination and the rest of the card independently clickable', () => {
    const el = card('', '<h3>Bring your team</h3><p>Save. <a href="/pricing">View pricing.</a> More.</p><p><a href="/letter">Download the letter</a></p>');
    el.parentElement.style.width = '320px';
    init(el);
    const hit = (selector) => {
      const rect = el.querySelector(selector).getBoundingClientRect();
      return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2).closest('a');
    };
    expect(hit('a[href="/pricing"]')).to.equal(el.querySelector('a[href="/pricing"]'));
    expect(hit('h3')).to.equal(el.querySelector('a[href="/letter"]'));
  });
});
