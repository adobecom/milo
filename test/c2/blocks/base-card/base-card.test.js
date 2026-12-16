import { expect } from '@esm-bundle/chai';
import init from '../../../../libs/c2/blocks/base-card/base-card.js';

const card = (cls, text = '<h3>Day one</h3><ul><li>Keynote</li></ul>') => {
  const section = document.createElement('div');
  section.className = 'section';
  section.innerHTML = `<div class="base-card ${cls}"><div><div>${text}</div><div><picture><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt=""></picture></div></div></div>`;
  document.body.append(section);
  return section.querySelector('.base-card');
};

describe('C2 base-card (Milo summit-na variants)', () => {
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

  it('keeps a link in the card text clickable above the card-wide link', async () => {
    const { readFile } = await import('@web/test-runner-commands');
    const style = document.createElement('style');
    style.textContent = await readFile({ path: '../../../../libs/c2/blocks/base-card/base-card.css' });
    document.head.append(style);
    const el = card('', '<h3>Bring your team</h3><p>Save. <a href="/pricing">View pricing.</a> More.</p><p><a href="/letter">Download the letter</a></p>');
    init(el);
    const inline = el.querySelector('a[href="/pricing"]');
    const standalone = el.querySelector('a[href="/letter"]');
    expect(standalone.classList.contains('standalone-link')).to.be.true;
    expect(inline.classList.contains('standalone-link')).to.be.false;
    expect(getComputedStyle(inline).zIndex).to.equal('2');
    style.remove();
  });
});
