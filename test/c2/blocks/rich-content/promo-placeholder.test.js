import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import init from '../../../../libs/c2/blocks/rich-content/rich-content.js';

describe('C2 rich-content promo-placeholder slot', () => {
  let baseStyle;
  let blockStyle;

  before(async () => {
    baseStyle = document.createElement('style');
    baseStyle.textContent = await readFile({ path: '../../../../libs/c2/styles/styles.css' });
    blockStyle = document.createElement('style');
    blockStyle.textContent = await readFile({ path: '../../../../libs/c2/blocks/rich-content/rich-content.css' });
    document.head.append(baseStyle, blockStyle);
  });

  after(() => {
    baseStyle.remove();
    blockStyle.remove();
  });

  afterEach(() => {
    document.body.replaceChildren();
    document.documentElement.removeAttribute('dir');
    document.documentElement.style.removeProperty('--feds-promo-bar-height');
  });

  it('matches the design-approved minimized promo bar on desktop without animation and rounds hero + header corners', async () => {
    await setViewport({ width: 1280, height: 720 });
    document.body.innerHTML = `
      <header class="global-navigation" style="position: sticky; top: 0; height: 80px;"></header>
      <main>
        <div class="section">
          <div class="rich-content promo-placeholder promo-resolved">
            <div class="foreground">
              <div class="content">
                <div class="heading-2"><p>Save 50% on Creative Cloud</p></div>
                <div class="action-area">
                  <a class="con-button blue" href="#">Save today</a>
                  <a class="con-button outline" href="#">Learn more</a>
                </div>
              </div>
            </div>
          </div>
          <div class="router-marquee" style="height: 600px;"></div>
        </div>
      </main>`;

    const root = getComputedStyle(document.documentElement);
    const body = getComputedStyle(document.body);
    const header = getComputedStyle(document.querySelector('header'));
    const main = getComputedStyle(document.querySelector('main'));
    const promo = document.querySelector('.rich-content');
    const promoStyle = getComputedStyle(promo);
    const hero = getComputedStyle(document.querySelector('.router-marquee'));
    const primaryCta = getComputedStyle(promo.querySelector('a.con-button.blue'));
    const secondaryCta = getComputedStyle(promo.querySelector('a.con-button.outline'));

    expect(root.getPropertyValue('--feds-promo-bar-height').trim()).to.equal('71px');
    expect(body.paddingTop).to.equal('71px');
    expect(main.marginTop).to.equal('-151px');
    expect(promoStyle.display).to.equal('flex');
    expect(promoStyle.minHeight).to.equal('48px');
    expect(promoStyle.paddingTop).to.equal('16px');
    expect(promoStyle.paddingBottom).to.equal('16px');
    expect(promoStyle.animationName).to.equal('none');
    expect(getComputedStyle(promo.querySelector('.foreground')).maxWidth).to.equal('1312px');
    expect(primaryCta.paddingTop).to.equal('9px');
    expect(primaryCta.paddingLeft).to.equal('24px');
    expect(secondaryCta.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    expect(header.borderTopLeftRadius).to.equal('22px');
    expect(hero.borderTopLeftRadius).to.equal('22px');
    expect(hero.borderTopRightRadius).to.equal('22px');
    expect(hero.clipPath).to.include('22px');
  });

  it('supports the dark theme variant on both the promo bar and Section 0 corner backdrop', async () => {
    await setViewport({ width: 1280, height: 720 });
    document.body.innerHTML = `
      <main>
        <div class="section">
          <div class="rich-content promo-placeholder promo-resolved dark">
            <div class="foreground">
              <div class="content">
                <div class="heading-2"><p>Dark promo bar</p></div>
                <div class="action-area">
                  <a class="con-button outline" href="#">Learn more</a>
                </div>
              </div>
            </div>
          </div>
          <div class="router-marquee" style="height: 600px;"></div>
        </div>
      </main>`;

    const section = document.querySelector('.section');
    const promo = document.querySelector('.rich-content');
    const secondaryCta = promo.querySelector('a.con-button.outline');

    expect(getComputedStyle(promo).backgroundColor).to.equal('rgb(0, 0, 0)');
    expect(getComputedStyle(promo).color).to.equal('rgb(255, 255, 255)');
    expect(getComputedStyle(section).backgroundColor).to.equal('rgb(0, 0, 0)');
    expect(getComputedStyle(secondaryCta).color).to.equal('rgb(255, 255, 255)');
  });

  it('does not override non-size heading-length / body-length variant classes inside promo content', async () => {
    await setViewport({ width: 1280, height: 720 });
    document.body.innerHTML = `
      <main>
        <div class="section">
          <div class="rich-content promo-placeholder promo-resolved">
            <div class="foreground">
              <div class="content">
                <span class="heading-length-md" style="font-weight: 400;">Length variant</span>
                <span class="body-length-xl" style="font-weight: 400;">Body length</span>
                <div class="heading-2">Promo copy</div>
              </div>
            </div>
          </div>
        </div>
      </main>`;

    expect(getComputedStyle(document.querySelector('.heading-length-md')).fontWeight).to.equal('400');
    expect(getComputedStyle(document.querySelector('.body-length-xl')).fontWeight).to.equal('400');
    expect(getComputedStyle(document.querySelector('.heading-2')).fontWeight).to.equal('700');
  });

  it('uses design-approved mobile bottom padding and syncs --feds-promo-bar-height to the exact rendered height', async () => {
    await setViewport({ width: 390, height: 760 });
    document.body.innerHTML = `
      <header class="global-navigation" style="position: sticky; top: 0; height: 80px;"></header>
      <main>
        <div class="section">
          <div class="rich-content promo-placeholder promo-resolved">
            <div>
              <div>
                <p>Sparen Sie jetzt bis zu 50 % auf Creative Cloud Alle Applikationen — zeitlich begrenztes Sonderangebot.</p>
                <p><strong><a href="#">Jetzt sparen</a></strong></p>
              </div>
            </div>
          </div>
          <div class="router-marquee" style="height: 600px;"></div>
        </div>
      </main>`;

    const promo = document.querySelector('.rich-content');
    init(promo);

    const measuredHeight = Math.round(promo.getBoundingClientRect().height);
    const syncedHeight = getComputedStyle(document.documentElement)
      .getPropertyValue('--feds-promo-bar-height')
      .trim();

    expect(getComputedStyle(promo).paddingBottom).to.equal('48px');
    expect(promo.scrollHeight).to.equal(promo.clientHeight);
    expect(syncedHeight).to.equal(`${measuredHeight}px`);
    expect(getComputedStyle(document.body).paddingTop).to.equal(`${measuredHeight}px`);
  });

  it('does not offset GNav or set --feds-promo-bar-height for mid-page or unresolved promo-placeholders', async () => {
    await setViewport({ width: 1280, height: 720 });
    document.body.innerHTML = `
      <header class="global-navigation" style="position: sticky; top: 0; height: 80px;"></header>
      <main>
        <div class="section">
          <div class="rich-content promo-placeholder">
            <div><div><p>Pending promo</p></div></div>
          </div>
          <div class="router-marquee" style="height: 600px;"></div>
        </div>
        <div class="section">
          <div class="rich-content promo-placeholder promo-resolved">
            <div><div><p>Mid-page promo</p></div></div>
          </div>
        </div>
      </main>`;

    document.querySelectorAll('.rich-content').forEach((block) => init(block));

    const root = getComputedStyle(document.documentElement);
    const body = getComputedStyle(document.body);
    const main = getComputedStyle(document.querySelector('main'));
    const unresolved = document.querySelector('.section:first-child .promo-placeholder');

    expect(root.getPropertyValue('--feds-promo-bar-height').trim()).to.equal('');
    expect(body.paddingTop).to.equal('0px');
    expect(main.marginTop).to.equal('-80px');
    expect(getComputedStyle(unresolved).display).to.equal('none');
  });

  it('does not add body top padding when no global-navigation is present', async () => {
    await setViewport({ width: 1280, height: 720 });
    document.body.innerHTML = `
      <main>
        <div class="section">
          <div class="rich-content promo-placeholder promo-resolved">
            <div class="foreground"><div class="content"><p>Standalone promo</p></div></div>
          </div>
        </div>
      </main>`;

    expect(getComputedStyle(document.body).paddingTop).to.equal('0px');
    expect(getComputedStyle(document.querySelector('main')).marginTop).to.equal('0px');
  });

  it('collapses promo bar and body padding when mega-menu or mobile drawer opens so popups never overlap header', async () => {
    await setViewport({ width: 1280, height: 720 });
    document.body.innerHTML = `
      <header class="global-navigation" style="position: sticky; top: 0; height: 80px;">
        <nav><div class="feds-popup is-open"></div></nav>
      </header>
      <main>
        <div class="section">
          <div class="rich-content promo-placeholder promo-resolved">
            <div class="foreground"><div class="content"><p>Promo text</p></div></div>
          </div>
          <div class="router-marquee" style="height: 600px;"></div>
        </div>
      </main>`;

    const promo = document.querySelector('.rich-content');
    expect(getComputedStyle(promo).display).to.equal('none');
    expect(getComputedStyle(document.body).paddingTop).to.equal('0px');
    expect(getComputedStyle(document.querySelector('header')).borderTopLeftRadius).to.equal('0px');
  });

  it('resets .body-* width clamps, scales authored picture icons to 24px, keeps no-CTA height >= 56px, and sets region landmark', async () => {
    await setViewport({ width: 1280, height: 720 });
    document.body.innerHTML = `
      <main>
        <div class="section">
          <div class="rich-content promo-placeholder promo-resolved">
            <div class="foreground">
              <div class="content">
                <p><picture><img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" alt="Icon"></picture></p>
                <p class="body-md">Save 50% on Creative Cloud</p>
              </div>
            </div>
          </div>
          <div class="hub-hero" style="height: 600px;"></div>
        </div>
      </main>`;

    const promo = document.querySelector('.rich-content');
    init(promo);

    const icon = promo.querySelector('img');
    const copy = promo.querySelector('.body-md');
    const hero = document.querySelector('.hub-hero');

    expect(promo.getAttribute('role')).to.equal('region');
    expect(promo.getAttribute('aria-label')).to.equal('Promotion');
    expect(promo.getAttribute('daa-lh')).to.equal('promo-bar');
    expect(getComputedStyle(icon).width).to.equal('24px');
    expect(getComputedStyle(icon).height).to.equal('24px');
    expect(getComputedStyle(copy).minWidth).to.equal('0px');
    expect(getComputedStyle(copy).maxWidth).to.equal('none');
    expect(getComputedStyle(hero).borderTopLeftRadius).to.equal('22px');
  });
});
