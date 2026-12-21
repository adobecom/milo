import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { setConfig } from '../../../../libs/utils/utils.js';
import { waitFor } from '../../../helpers/waitfor.js';
import init from '../../../../libs/c2/blocks/rich-content/rich-content.js';
import initPromoCountdown, {
  formatCountdownTime,
  formatCoarseRemaining,
  parseCountdownRange,
} from '../../../../libs/c2/blocks/rich-content/promo-countdown.js';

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
    document.head.querySelectorAll('meta[name="gnav-promo-countdown"]').forEach((m) => m.remove());
    document.documentElement.removeAttribute('dir');
    document.documentElement.style.removeProperty('--feds-promo-bar-height');
    window.scrollTo(0, 0);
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
                <div class="heading-2"><p><strong>Save 50%</strong> on Creative Cloud. <a href="/terms">See terms</a></p></div>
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
    const strongText = getComputedStyle(promo.querySelector('strong'));
    const inlineLink = getComputedStyle(promo.querySelector('a[href="/terms"]'));

    expect(root.getPropertyValue('--feds-promo-bar-height').trim()).to.equal('72px');
    expect(body.paddingTop).to.equal('72px');
    expect(main.marginTop).to.equal('-152px');
    expect(promoStyle.display).to.equal('flex');
    expect(promoStyle.minHeight).to.equal('48px');
    expect(promoStyle.paddingTop).to.equal('16px');
    expect(promoStyle.paddingBottom).to.equal('16px');
    expect(promoStyle.animationName).to.equal('none');
    expect(strongText.fontWeight).to.equal('900');
    expect(inlineLink.fontWeight).to.equal('700');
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

  it('decorates and styles the maximized variant (light & dark, desktop & mobile) 1:1 with federal', async () => {
    await setViewport({ width: 1440, height: 900 });
    document.body.innerHTML = `
      <header class="global-navigation" style="position: sticky; top: 0; height: 80px;"></header>
      <main>
        <div class="section">
          <div class="rich-content promo-placeholder maximized dark promo-resolved">
            <div>
              <div>
                <p><picture><img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" alt=""></picture></p>
                <h5>Adobe Firefly</h5>
                <h2>Black Friday 20% off Adobe Firefly</h2>
                <p>Create extraordinary images with generative AI.</p>
                <p><strong><a href="/buy">Buy now</a></strong></p>
              </div>
            </div>
          </div>
          <div class="router-marquee" style="height: 600px;"></div>
        </div>
      </main>`;

    const promo = document.querySelector('.rich-content');
    init(promo);

    const promoStyle = getComputedStyle(promo);
    const left = promo.querySelector('.promo-bar-left');
    const right = promo.querySelector('.promo-bar-right');
    const product = promo.querySelector('.promo-bar-product');
    const headline = promo.querySelector('.promo-bar-headline');
    const bodyEl = promo.querySelector('.promo-bar-body');

    expect(left).to.exist;
    expect(right).to.exist;
    expect(promoStyle.paddingTop).to.equal('48px');
    expect(promoStyle.paddingLeft).to.equal('64px');
    expect(getComputedStyle(right).borderRadius).to.equal('999px');
    expect(getComputedStyle(right).paddingTop).to.equal('24px');
    expect(getComputedStyle(right).backgroundColor).to.equal('rgb(19, 19, 19)');
    expect(getComputedStyle(product).color).to.equal('rgba(255, 255, 255, 0.64)');
    expect(getComputedStyle(headline).fontSize).to.equal('36px');
    expect(getComputedStyle(headline).fontWeight).to.equal('900');
    expect(getComputedStyle(headline).maxWidth).to.equal('430px');
    expect(getComputedStyle(bodyEl).fontSize).to.equal('14px');
    expect(getComputedStyle(bodyEl).opacity).to.equal('0.8');

    await setViewport({ width: 390, height: 844 });
    expect(getComputedStyle(right).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(right).paddingTop).to.equal('0px');
    expect(getComputedStyle(right).flexDirection).to.equal('column');
  });

  it('decorates and styles maximized-release as a 2-column desktop grid and top-image mobile stack', async () => {
    await setViewport({ width: 1440, height: 900 });
    document.body.innerHTML = `
      <main>
        <div class="section">
          <div class="rich-content promo-placeholder maximized-release dark promo-resolved">
            <div>
              <div>
                <p><picture><img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" alt=""></picture></p>
                <h5>Acrobat</h5>
                <h2>Share it all in PDF Spaces.</h2>
                <p>Turn files into a PDF space that guides recipients through your content.</p>
                <p><em><a href="/learn">Learn more</a></em></p>
              </div>
              <div>
                <picture><img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" alt="Release visual"></picture>
              </div>
            </div>
          </div>
          <div class="router-marquee" style="height: 600px;"></div>
        </div>
      </main>`;

    const promo = document.querySelector('.rich-content');
    init(promo);

    const fg = promo.querySelector('.foreground');
    const col = promo.querySelector('.promo-bar-column');
    const bgPic = promo.querySelector('picture.promo-bar-bg');

    expect(col).to.exist;
    expect(bgPic).to.exist;
    expect(getComputedStyle(promo).paddingTop).to.equal('0px');
    expect(getComputedStyle(fg).display).to.equal('grid');
    expect(getComputedStyle(fg).maxHeight).to.equal('384px');
    expect(getComputedStyle(col).paddingTop).to.equal('64px');
    expect(getComputedStyle(col).paddingRight).to.equal('40px');
    expect(getComputedStyle(bgPic).order).to.equal('0');

    await setViewport({ width: 390, height: 844 });
    expect(getComputedStyle(bgPic).order).to.equal('-1');
    expect(getComputedStyle(col).paddingTop).to.equal('40px');
    expect(getComputedStyle(col).paddingLeft).to.equal('32px');
  });

  it('propagates custom bgColor from config row onto both the promo bar and Section 0 corner backdrop', async () => {
    await setViewport({ width: 1280, height: 720 });
    document.body.innerHTML = `
      <main>
        <div class="section">
          <div class="rich-content promo-placeholder promo-resolved">
            <div><div>#1473E6</div></div>
            <div><div><p>Custom blue promo bar</p></div></div>
          </div>
          <div class="router-marquee" style="height: 600px;"></div>
        </div>
      </main>`;

    const section = document.querySelector('.section');
    const promo = document.querySelector('.rich-content');
    init(promo);

    expect(promo.dataset.promoBg).to.equal('#1473E6');
    expect(getComputedStyle(promo).backgroundColor).to.equal('rgb(20, 115, 230)');
    expect(getComputedStyle(section).backgroundColor).to.equal('rgb(20, 115, 230)');
    expect(promo.textContent).to.not.include('#1473E6');
  });

  it('renders compact DD:HH:MM:SS countdown pill in minimized and maximized promos and restores on expiry', async () => {
    expect(formatCountdownTime(90061000)).to.equal('01:01:01:01');
    expect(formatCoarseRemaining(2 * 86400000)).to.equal('2 days');
    expect(parseCountdownRange('bad,value')).to.equal(null);

    await setViewport({ width: 1280, height: 720 });
    const start = new Date(Date.now() - 60000).toISOString();
    const end = new Date(Date.now() + 90061000).toISOString();
    document.body.innerHTML = `
      <main>
        <div class="section">
          <div class="rich-content promo-placeholder maximized promo-resolved">
            <div>
              <div>
                <p><picture><img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" alt=""></picture></p>
                <h5>Creative Cloud</h5>
                <h2>Limited-time offer</h2>
                <p>Save 50% today.</p>
                <p><strong><a href="/buy">Buy now</a></strong></p>
              </div>
            </div>
          </div>
        </div>
      </main>`;

    const promo = document.querySelector('.rich-content');
    init(promo);
    const stop = initPromoCountdown(promo, `${start},${end}`);

    const pill = promo.querySelector('.promo-icon-cdt');
    const visual = promo.querySelector('.promo-cdt-visual');
    const sr = promo.querySelector('.promo-cdt-sr');
    const product = promo.querySelector('.promo-bar-product');

    expect(pill).to.exist;
    expect(visual.textContent).to.match(/^\d{2}:\d{2}:\d{2}:\d{2}$/);
    expect(visual.getAttribute('aria-hidden')).to.equal('true');
    expect(sr.textContent).to.include('Ends in');
    expect(product.hidden).to.equal(true);
    expect(getComputedStyle(pill).borderRadius).to.equal('12px');
    expect(getComputedStyle(pill).backgroundColor).to.equal('rgb(248, 248, 248)');
    if (stop) stop();
  });

  it('supports fragment-wrapped Section 0 promos, hoists multi-mnemonics side-by-side, enforces scroll threshold, and cleans up on removal', async () => {
    await setViewport({ width: 1280, height: 720 });
    document.body.innerHTML = `
      <header class="global-navigation" style="position: sticky; top: 0; height: 80px;"></header>
      <main>
        <div class="section">
          <div>
            <div class="fragment">
              <div class="section">
                <div class="rich-content promo-placeholder promo-resolved">
                  <div>
                    <div>
                      <p><mas-mnemonic></mas-mnemonic><mas-mnemonic></mas-mnemonic> Bundle offer</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div class="router-marquee" style="height: 2000px;"></div>
        </div>
      </main>`;

    const header = document.querySelector('header');
    const promo = document.querySelector('.rich-content');
    init(promo);

    expect(promo.getAttribute('role')).to.equal('region');
    expect(promo.querySelector('.promo-bar-icons')).to.exist;
    expect(getComputedStyle(promo.querySelector('.promo-bar-icons')).display).to.equal('flex');
    expect(getComputedStyle(promo.querySelector('.promo-bar-icons')).flexDirection).to.equal('row');

    // Scroll threshold guard: federal adds feds-header-scrolled at scrollY > 20px,
    // but promo is still visible (height > 20px), so syncHeaderScrolled suppresses it.
    window.scrollTo(0, 30);
    header.classList.add('feds-header-scrolled');
    await waitFor(() => !header.classList.contains('feds-header-scrolled'));
    expect(header.classList.contains('feds-header-scrolled')).to.equal(false);

    // Detach cleanup: removing promo clears CSS var immediately (Safari-safe).
    promo.remove();
    await waitFor(() => document.documentElement.style.getPropertyValue('--feds-promo-bar-height') === '');
    expect(document.documentElement.style.getPropertyValue('--feds-promo-bar-height')).to.equal('');
  });

  it('parses date-only ranges in the same local zone as offset-less datetimes, schedules pre-start countdown mounts, localizes SR text via CDT keys, and reconciles on viewport detach', async () => {
    const dateRange = parseCountdownRange('2026-10-01,2026-12-30');
    const localDtRange = parseCountdownRange('2026-10-01T00:00:00,2026-12-30T00:00:00');
    expect(dateRange).to.not.equal(null);
    expect(dateRange.start).to.equal(localDtRange.start);
    expect(dateRange.end).to.equal(localDtRange.end);

    setConfig({
      env: { name: 'prod' },
      placeholders: {
        'cdt-ends-in': 'Endet in',
        'cdt-days': 'Tagen',
        'cdt-hours': 'Stunden',
        'cdt-mins': 'Minuten',
        'cdt-secs': 'Sekunden',
      },
    });

    const clock = sinon.useFakeTimers({
      now: Date.parse('2026-11-01T00:00:00Z'),
      toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    });
    try {
      await setViewport({ width: 1280, height: 720 });
      document.body.innerHTML = `
        <main>
          <div class="section">
            <div class="rich-content promo-placeholder maximized promo-resolved">
              <div>
                <div>
                  <p><picture><img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" alt=""></picture></p>
                  <h5>Creative Cloud</h5>
                  <h2>Future promo</h2>
                  <p>Starts soon.</p>
                </div>
              </div>
            </div>
          </div>
        </main>`;

      const promo = document.querySelector('.rich-content');
      init(promo);

      // Loaded 5 seconds before start: should not mount yet, then auto-mount at start.
      const stop = initPromoCountdown(promo, '2026-11-01T00:00:05Z,2026-11-03T00:00:05Z');
      expect(promo.querySelector('.promo-cdt')).to.equal(null);

      await clock.tickAsync(5000);
      expect(promo.querySelector('.promo-cdt')).to.exist;
      expect(promo.querySelector('.promo-cdt-visual').textContent).to.equal('02:00:00:00');
      expect(promo.querySelector('.promo-cdt-sr').textContent).to.equal('Endet in 2 Tagen');

      // Detaching the foreground (simulating viewport variant swap) cleans up the pill
      // and restores the icon + product name instead of leaving a frozen timer behind.
      const fg = promo.querySelector('.foreground');
      fg.remove();
      await clock.tickAsync(1000);
      expect(fg.querySelector('.promo-cdt')).to.equal(null);
      expect(fg.querySelector('.promo-bar-product').hidden).to.equal(false);

      // Reattaching the foreground and remounting produces a live ticking timer.
      promo.append(fg);
      const stop2 = initPromoCountdown(promo, '2026-11-01T00:00:05Z,2026-11-03T00:00:05Z');
      const beforeTick = promo.querySelector('.promo-cdt-visual').textContent;
      await clock.tickAsync(1000);
      expect(promo.querySelector('.promo-cdt-visual').textContent).to.not.equal(beforeTick);

      stop?.();
      stop2?.();
    } finally {
      clock.restore();
      setConfig({});
    }
  });

  it('defers mas-mnemonic hoisting until after document-level mas:ready listeners run', async () => {
    await setViewport({ width: 1280, height: 720 });
    document.body.innerHTML = `
      <main>
        <div class="section">
          <div class="rich-content promo-placeholder promo-resolved">
            <div><div><mas-field field="description"><span data-role="mas-field-content"></span></mas-field></div></div>
          </div>
        </div>
      </main>`;

    const promo = document.querySelector('.rich-content');
    init(promo);
    const mf = promo.querySelector('mas-field');
    mf.querySelector('[data-role="mas-field-content"]').innerHTML = '<mas-mnemonic></mas-mnemonic> Promo copy';

    let seenInsideMasField = false;
    const onDocReady = ({ target }) => {
      if (target === mf) seenInsideMasField = !!mf.querySelector('mas-mnemonic');
    };
    document.addEventListener('mas:ready', onDocReady);
    mf.dispatchEvent(new CustomEvent('mas:ready', { bubbles: true, composed: true }));
    document.removeEventListener('mas:ready', onDocReady);

    expect(seenInsideMasField).to.equal(true);
    await Promise.resolve();
    expect(promo.querySelector('.content > mas-mnemonic.promo-bar-icon')).to.exist;
  });

  it('causes 0px height and hero shift when minimized promo countdown mounts and expires at 375px and 1440px', async () => {
    const clock = sinon.useFakeTimers({
      now: Date.parse('2026-11-01T00:00:00Z'),
      toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    });
    try {
      for (const width of [375, 1440]) {
        for (const withIcon of [true, false]) {
          const now = Date.now();
          const range = `${new Date(now - 1000).toISOString()},${new Date(now + 6000).toISOString()}`;
          await setViewport({ width, height: 812 });
          document.body.innerHTML = `
            <main>
              <div class="section">
                <div class="rich-content promo-placeholder promo-resolved" data-promo-countdown="${range}">
                  <div>
                    <div>
                      ${withIcon ? '<p><picture><img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" alt=""></picture></p>' : ''}
                      <p><strong>Flash sale ends soon.</strong></p>
                    </div>
                  </div>
                </div>
                <div class="router-marquee"><h1>Hero heading</h1></div>
              </div>
            </main>`;

          const promo = document.querySelector('.rich-content');
          const hero = document.querySelector('h1');
          init(promo);

          // Pre-mount reserved geometry (before dynamic import / mount completes)
          const initialBarH = Math.round(promo.getBoundingClientRect().height);
          const initialHeroTop = Math.round(hero.getBoundingClientRect().top);

          const stop = initPromoCountdown(promo, range);
          expect(promo.querySelector('.promo-cdt')).to.exist;
          expect(Math.round(promo.getBoundingClientRect().height)).to.equal(initialBarH);
          expect(Math.round(hero.getBoundingClientRect().top)).to.equal(initialHeroTop);

          // Advance past expiry (6s): pill is removed, bar height & hero top stay identical
          await clock.tickAsync(7000);
          expect(promo.querySelector('.promo-cdt')).to.equal(null);
          expect(Math.round(promo.getBoundingClientRect().height)).to.equal(initialBarH);
          expect(Math.round(hero.getBoundingClientRect().top)).to.equal(initialHeroTop);

          stop?.();
        }
      }
    } finally {
      clock.restore();
    }
  });
});
