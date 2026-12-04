import { expect } from '@esm-bundle/chai';
import { readFile, setViewport } from '@web/test-runner-commands';

describe('C2 localized heading leading', () => {
  let stylesheet;
  let originalViewport;
  let originalLanguage;
  let originalDirection;

  const contentHeadings = 'main h1, main h2, main .heading-super, main .rcc-item';

  const leading = (element) => {
    const style = getComputedStyle(element);
    return {
      fontSize: parseFloat(style.fontSize),
      lineHeight: parseFloat(style.lineHeight),
      letterSpacing: style.letterSpacing,
    };
  };

  const expectRatio = (element, ratio, language) => {
    const { fontSize, lineHeight } = leading(element);
    expect(lineHeight, `${language}: ${element.className || element.tagName}`)
      .to.be.closeTo(fontSize * ratio, 0.01);
  };

  before(async () => {
    originalViewport = { width: window.innerWidth, height: window.innerHeight };
    originalLanguage = document.documentElement.getAttribute('lang');
    originalDirection = document.documentElement.getAttribute('dir');
    const paths = [
      '../../libs/c2/styles/styles.css',
      '../../libs/c2/blocks/router-marquee/router-marquee.css',
      '../../libs/c2/blocks/hub-hero/hub-hero.css',
      '../../libs/c2/blocks/quick-actions/quick-actions.css',
      '../../libs/c2/blocks/roller-carousel/roller-carousel.css',
    ];
    stylesheet = document.createElement('style');
    stylesheet.textContent = (await Promise.all(paths.map((path) => readFile({ path })))).join('\n');
    stylesheet.textContent += '\n.heading-decoration { line-height: 2; }';
    document.head.append(stylesheet);
  });

  beforeEach(async () => {
    await setViewport({ width: 1440, height: 900 });
    document.documentElement.lang = 'en-US';
    document.body.innerHTML = `
      <header>
        <h1>Navigation heading</h1>
        <h2 class="rm-title">Promotional heading</h2>
      </header>
      <main>
        <div class="hub-hero-header"><h1>First line<br>Second line</h1></div>
        <section class="dark"><h2>Section heading</h2></section>
        <div class="heading-super">Display heading</div>
        <div class="roller-carousel">
          <div class="rcc-list-wrapper">
            <ul class="rcc-list"><li class="rcc-item heading-2">Carousel heading</li></ul>
          </div>
        </div>
        <span class="heading-decoration">Not a heading</span>
        <div class="router-marquee"><h2 class="rm-title">First line<br>Second line</h2></div>
        <div class="quick-actions-chevron"><svg viewBox="0 0 5 8"></svg></div>
        <p class="body-md">Body copy</p>
      </main>`;
  });

  afterEach(() => {
    document.body.replaceChildren();
    if (originalLanguage === null) document.documentElement.removeAttribute('lang');
    else document.documentElement.setAttribute('lang', originalLanguage);
    if (originalDirection === null) document.documentElement.removeAttribute('dir');
    else document.documentElement.setAttribute('dir', originalDirection);
  });

  after(async () => {
    stylesheet.remove();
    await setViewport(originalViewport);
  });

  [
    { languages: ['ko', 'ko-KR', 'zh-CN', 'zh-TW', 'zh-HK', 'ja-JP', 'vi-VN', 'ar', 'ar-AE'], ratio: 1.15 },
    { languages: ['th', 'th-TH', 'hi', 'hi-IN'], ratio: 1.5 },
  ].forEach(({ languages, ratio }) => {
    it(`applies ${ratio} leading to content headings across base and regional language tags`, () => {
      languages.forEach((language) => {
        document.documentElement.lang = language;
        if (language.startsWith('ar')) document.documentElement.dir = 'rtl';
        document.querySelectorAll(contentHeadings)
          .forEach((heading) => expectRatio(heading, ratio, language));
        expectRatio(document.querySelector('.heading-decoration'), 2, language);
        const title = leading(document.querySelector('main .rm-title'));
        const control = leading(document.querySelector('header .rm-title'));
        expect(title.fontSize, language).to.equal(control.fontSize);
        expect(title.letterSpacing, language).to.equal(control.letterSpacing);
      });
    });
  });

  [
    { width: 767, size: 40, lineHeight: 40 },
    { width: 768, size: 56, lineHeight: 56 },
    { width: 1023, size: 56, lineHeight: 56 },
    { width: 1024, size: 56, lineHeight: 56 },
    { width: 1279, size: 56, lineHeight: 56 },
    { width: 1280, size: 80, lineHeight: 76 },
    { width: 1440, size: 80, lineHeight: 76 },
  ].forEach(({ width, size, lineHeight }) => {
    it(`overrides the marquee's component leading at ${width}px without changing its size or tracking`, async () => {
      await setViewport({ width, height: 900 });
      const title = document.querySelector('main .rm-title');
      const baseline = leading(title);
      expect(baseline.fontSize).to.equal(size);
      expect(baseline.lineHeight).to.equal(lineHeight);
      [['ko-KR', 1.15], ['th-TH', 1.5]].forEach(([language, ratio]) => {
        document.documentElement.lang = language;
        expectRatio(title, ratio, language);
        expect(leading(title).fontSize).to.equal(baseline.fontSize);
        expect(leading(title).letterSpacing).to.equal(baseline.letterSpacing);
      });
    });
  });

  it('preserves leading for locales outside the requested script groups', () => {
    const headings = [...document.querySelectorAll(contentHeadings)];
    const baseline = headings.map(leading);
    ['en-US', 'id', 'ms', 'fil', 'el', 'he', 'ru', 'tr'].forEach((language) => {
      document.documentElement.lang = language;
      expect(headings.map(leading), language).to.deep.equal(baseline);
    });
    document.documentElement.removeAttribute('lang');
    expect(headings.map(leading)).to.deep.equal(baseline);
  });

  it('selects delivered Adobe script fonts only for main-content headings', () => {
    [
      { languages: ['hi', 'hi-IN'], family: 'adobe-clean-devanagari' },
      { languages: ['he', 'he-IL'], family: 'adobe-clean-hebrew' },
      { languages: ['ar', 'ar-AE'], family: 'adobe-clean-arabic' },
      { languages: ['el', 'el-GR'], family: 'adobe-clean' },
    ].forEach(({ languages, family }) => {
      languages.forEach((language) => {
        document.documentElement.lang = language;
        const firstFamily = (element) => getComputedStyle(element).fontFamily.split(',')[0];
        document.querySelectorAll(contentHeadings)
          .forEach((heading) => expect(firstFamily(heading), language).to.equal(family));
        document.querySelectorAll('header h1, header h2, main p')
          .forEach((control) => expect(firstFamily(control), language).not.to.equal(family));
      });
    });
  });

  it('leaves navigation, body leading and token-backed layout sizing unchanged', () => {
    const controls = [...document.querySelectorAll('header h1, header h2, main p')];
    const baseline = controls.map((element) => leading(element).lineHeight);
    const chevron = document.querySelector('.quick-actions-chevron');
    const height = getComputedStyle(chevron).blockSize;
    expect(parseFloat(height)).to.be.greaterThan(0);
    ['ko-KR', 'th-TH', 'hi-IN', 'ar-AE'].forEach((language) => {
      document.documentElement.lang = language;
      expect(controls.map((element) => leading(element).lineHeight), language)
        .to.deep.equal(baseline);
      expect(getComputedStyle(chevron).blockSize, language).to.equal(height);
    });
  });
});
