import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';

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
  });

  it('sets --feds-promo-bar-height, offsets body/main with GNav, and rounds hero top corners when resolved in Section 0', async () => {
    await setViewport({ width: 1280, height: 720 });
    document.body.innerHTML = `
      <header class="global-navigation" style="position: sticky; top: 0; height: 80px;"></header>
      <main>
        <div class="section">
          <div class="rich-content promo-placeholder promo-resolved">
            <div class="foreground">
              <div class="content">
                <div class="heading-2"><p>Save 50% on Creative Cloud</p></div>
                <div class="action-area"><a class="con-button blue" href="#">Save today</a></div>
              </div>
            </div>
          </div>
          <div class="router-marquee" style="height: 600px;"></div>
        </div>
      </main>`;

    const root = getComputedStyle(document.documentElement);
    const body = getComputedStyle(document.body);
    const main = getComputedStyle(document.querySelector('main'));
    const promo = document.querySelector('.rich-content');
    const hero = document.querySelector('.router-marquee');

    expect(root.getPropertyValue('--feds-promo-bar-height').trim()).to.equal('72px');
    expect(root.getPropertyValue('--mas-promo-h').trim()).to.equal('');
    expect(body.paddingTop).to.equal('72px');
    expect(main.marginTop).to.equal('-152px');
    expect(getComputedStyle(promo).display).to.equal('flex');
    expect(getComputedStyle(promo).minHeight).to.equal('72px');
    expect(getComputedStyle(promo).maxHeight).to.equal('none');
    expect(getComputedStyle(promo).overflowX).to.equal('clip');
    expect(getComputedStyle(promo.querySelector('a.con-button')).minHeight).to.equal('32px');
    expect(getComputedStyle(hero).borderTopLeftRadius).to.equal('22px');
    expect(getComputedStyle(hero).borderTopRightRadius).to.equal('22px');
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

  it('uses 112px mobile min-height and 44px CTA touch target without clipping long copy', async () => {
    await setViewport({ width: 390, height: 760 });
    document.body.innerHTML = `
      <header class="global-navigation" style="position: sticky; top: 0; height: 80px;"></header>
      <main>
        <div class="section">
          <div class="rich-content promo-placeholder promo-resolved">
            <div class="foreground">
              <div class="content">
                <div class="heading-2"><p>Sparen Sie jetzt bis zu 50 % auf Creative Cloud Alle Applikationen — zeitlich begrenztes Sonderangebot.</p></div>
                <div class="action-area"><a class="con-button blue" href="#">Jetzt sparen</a></div>
              </div>
            </div>
          </div>
          <div class="router-marquee" style="height: 600px;"></div>
        </div>
      </main>`;

    const promo = document.querySelector('.rich-content');
    const cta = promo.querySelector('a.con-button');

    expect(getComputedStyle(document.documentElement).getPropertyValue('--feds-promo-bar-height').trim()).to.equal('112px');
    expect(promo.scrollHeight).to.equal(promo.clientHeight);
    expect(cta.getBoundingClientRect().height).to.be.at.least(44);
  });

  it('does not offset GNav or set --feds-promo-bar-height for mid-page or unresolved promo-placeholders', async () => {
    await setViewport({ width: 1280, height: 720 });
    document.body.innerHTML = `
      <header class="global-navigation" style="position: sticky; top: 0; height: 80px;"></header>
      <main>
        <div class="section">
          <div class="rich-content promo-placeholder"></div>
          <div class="router-marquee" style="height: 600px;"></div>
        </div>
        <div class="section">
          <div class="rich-content promo-placeholder promo-resolved">
            <div class="foreground"><div class="content"><p>Mid-page promo</p></div></div>
          </div>
        </div>
      </main>`;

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
});
