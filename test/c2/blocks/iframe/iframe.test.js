import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { setViewport } from '@web/test-runner-commands';
import { waitFor } from '../../../helpers/waitfor.js';

const foundation = document.createElement('meta');
foundation.name = 'foundation';
foundation.content = 'c2';
document.head.append(foundation);

const { default: init } = await import('../../../../libs/c2/blocks/iframe/iframe.js');
const { inheritViewportContent, loadArea, loadBlock, setConfig } = await import('../../../../libs/utils/utils.js');

const experience = (name) => new URL(`./mocks/experience.html?${name}`, import.meta.url).href;
const source = (name) => `<p><a href="${experience(name)}" aria-label="${name} experience">${experience(name)}</a></p>`;
const row = (content) => `<div><div>${content}</div></div>`;
const viewport = (name, content) => `${row(`${name}-viewport`)}${row(content)}`;

function makeBlock(content) {
  const section = document.createElement('div');
  section.innerHTML = `<div class="iframe">${content}</div>`;
  document.body.append(section);
  inheritViewportContent(section);
  return section.firstElementChild;
}

async function resize(width, assertContent, height = 800) {
  await setViewport({ width, height });
  await waitFor(assertContent);
}

async function loadC2Styles(path = '/libs/c2/styles/styles.css', doc = document) {
  const stylesheet = doc.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = path;
  await new Promise((resolve) => {
    stylesheet.onload = resolve;
    doc.body.append(stylesheet);
  });
}

describe('C2 iframe', () => {
  beforeEach(async () => {
    setConfig({ codeRoot: '/libs' });
    await setViewport({ width: 1440, height: 800 });
  });

  afterEach(() => {
    sinon.restore();
    document.body.innerHTML = '';
  });

  after(async () => {
    foundation.remove();
    await setViewport({ width: 1280, height: 800 });
  });

  it('renders a named source ahead of fallback text with an accessible title', () => {
    const block = makeBlock(row(`<a href="${experience('desktop')}" aria-label="Desktop experience">Start tour</a><p>Ignored fallback</p>`));
    init(block);
    expect(block.querySelector('iframe').src).to.equal(experience('desktop'));
    expect(block.querySelector('iframe').title).to.equal('Desktop experience');
    expect(block.textContent.trim()).to.equal('');
  });

  it('preserves fallback prose and inline links while decorating standalone CTAs', async () => {
    await setViewport({ width: 390, height: 800 });
    const prose = 'This tour requires a desktop. Read about the product on your mobile device.';
    const cases = [
      ['<p><strong><a href="/learn-more">Learn more</a></strong></p>', 'Learn more', true],
      ['<p>Read about <a href="/products">this experience</a> instead.</p>',
        'Read about this experience instead.', false],
      ...['strong', 'em'].map((tag) => [
        `<p><${tag}>This tour requires a desktop. <a href="/products">Read about the product</a> on your mobile device.</${tag}></p>`,
        prose, false,
      ]),
      ['<p><strong>This tour requires a desktop. <em><a href="/products">Read about the product</a></em> on your mobile device.</strong></p>',
        prose, false],
    ];
    const area = document.createElement('main');
    area.innerHTML = `<div>${cases.map(([content]) => `<div class="iframe">${
      viewport('mobile', `${content}<h2>View on desktop</h2>`)
      + viewport('desktop', source('desktop'))
    }</div>`).join('')}</div>`;
    document.body.append(area);
    await loadArea(area);
    const blocks = [...area.querySelectorAll('.iframe')];
    const check = () => blocks.forEach((block, index) => {
      expect(block.querySelector('iframe')).to.be.null;
      expect(block.querySelector('p').textContent).to.equal(cases[index][1]);
      expect(block.querySelector('a').classList.contains('con-button')).to.equal(cases[index][2]);
      expect(block.querySelector('h2').textContent).to.equal('View on desktop');
      expect(block.querySelector('[aria-hidden="true"]')).to.be.null;
    });
    check();
    await resize(1440, () => blocks.every((block) => !!block.querySelector('iframe')));
    await resize(390, () => blocks.every((block) => !!block.querySelector('.iframe-fallback')));
    blocks.forEach((block, index) => {
      expect(block.querySelector('p').textContent).to.equal(cases[index][1]);
    });
  });

  it('preserves image and icon fallbacks without interpreting linked media as sources', () => {
    [
      '<picture><img alt="Tour overview"></picture>',
      '<a href="/learn-more"><img alt="Tour overview"></a>',
      '<span class="icon"><svg aria-label="Tour overview"><rect width="20" height="20"></rect></svg></span>',
    ].forEach((media) => {
      const block = makeBlock(row(media));
      const graphic = block.querySelector('picture, img, svg');
      init(block);
      expect(block.querySelector('.iframe-fallback').contains(graphic)).to.be.true;
      expect(block.querySelector('iframe')).to.be.null;
    });
  });

  it('renders no iframe without a source or fallback content', () => {
    const block = makeBlock(row(''));
    init(block);
    expect(block.querySelector('iframe')).to.be.null;
    expect(block.querySelector('.iframe-fallback')).to.be.null;
  });

  it('switches among three sources on resize and rotation, keeping only the active iframe', async () => {
    await loadC2Styles('/libs/c2/blocks/iframe/iframe.css');
    const block = makeBlock(
      viewport('mobile', source('mobile'))
      + viewport('tablet', source('tablet'))
      + row('desktop-viewport (iframe-calendar)') + row(source('desktop')),
    );
    init(block);
    const shows = (name) => block.querySelector('iframe')?.src === experience(name)
      && block.querySelectorAll('iframe').length === 1;

    expect(shows('desktop')).to.be.true;
    expect(block.querySelector('iframe').getBoundingClientRect().height).to.equal(1500);
    const desktop = block.querySelector('iframe');
    await resize(390, () => shows('mobile'), 844);
    expect(desktop.isConnected).to.be.false;
    expect(desktop.contentWindow).to.be.null;
    const mobile = block.querySelector('iframe');
    const { width, height } = block.querySelector('iframe').getBoundingClientRect();
    expect(height).to.be.closeTo(width * (9 / 16), 1);
    await resize(844, () => shows('tablet'), 390);
    expect(mobile.contentWindow).to.be.null;
    await resize(1440, () => shows('desktop'));
    expect(block.querySelector('iframe').getBoundingClientRect().height).to.equal(1500);
    expect(document.querySelectorAll('iframe')).to.have.lengthOf(1);
  });

  it('preserves identical sources across viewports and unloads the experience for fallback', async () => {
    await setViewport({ width: 375, height: 800 });
    const block = makeBlock(
      row('mobile-viewport (mobile-active)') + row('<p>View on desktop</p>')
      + row('tablet-viewport (tablet-active)')
      + row(`<a href="${experience('shared')}">Tour</a>`)
      + row('desktop-viewport (desktop-active)') + row(source('shared')),
    );
    const loaded = () => new Promise((resolve) => {
      block.addEventListener('load', resolve, { capture: true, once: true });
    });
    await loadBlock(block);
    expect(block.querySelector('iframe')).to.be.null;
    const ready = loaded();
    await resize(1024, () => block.classList.contains('tablet-active'));
    await ready;
    const iframe = block.querySelector('iframe');
    const frameDocument = iframe.contentDocument;
    expect(iframe.title).to.equal('Interactive experience');
    frameDocument.querySelector('button').textContent = 'Tour in progress';
    const load = sinon.spy();
    block.addEventListener('load', load, true);
    for (const [width, variant, title] of [
      [1440, 'desktop-active', 'shared experience'],
      [1024, 'tablet-active', 'Interactive experience'],
      [1440, 'desktop-active', 'shared experience'],
    ]) {
      await resize(width, () => block.classList.contains(variant));
      expect(block.querySelector('iframe')).to.equal(iframe);
      expect(iframe.contentDocument).to.equal(frameDocument);
      expect(iframe.title).to.equal(title);
      expect(frameDocument.querySelector('button').textContent).to.equal('Tour in progress');
      expect(block.querySelectorAll('iframe')).to.have.lengthOf(1);
      expect(load.called).to.be.false;
    }
    await resize(375, () => !!block.querySelector('.iframe-fallback'));
    expect(block.querySelector('iframe')).to.be.null;
    expect(iframe.isConnected).to.be.false;
    expect(iframe.contentWindow).to.be.null;
    const reloaded = loaded();
    await resize(1440, () => !!block.querySelector('iframe'));
    await reloaded;
    expect(load.calledOnce).to.be.true;
    expect(block.querySelector('iframe').contentDocument.querySelector('button').textContent)
      .to.equal('Explore');
  });

  it('keeps one live iframe for three identical sources while updating titles and variants', async () => {
    const block = makeBlock(
      row('mobile-viewport (mobile-active)') + row(source('shared'))
      + row('tablet-viewport (tablet-active)') + row(source('shared'))
      + row('desktop-viewport (desktop-active)') + row(source('shared')),
    );
    const dialog = block.parentElement;
    dialog.className = 'dialog-modal';
    const links = block.querySelectorAll('a');
    links.forEach((link, index) => link.setAttribute('aria-label', `Viewport ${index}`));
    const loaded = new Promise((resolve) => {
      block.addEventListener('load', resolve, { capture: true, once: true });
    });
    init(block);
    await loaded;
    const iframe = block.querySelector('iframe');
    const frameDocument = iframe.contentDocument;
    const load = sinon.spy();
    block.addEventListener('load', load, true);
    for (const [width, variant, title] of [
      [390, 'mobile-active', 'Viewport 0'],
      [1024, 'tablet-active', 'Viewport 1'],
      [1440, 'desktop-active', 'Viewport 2'],
      [390, 'mobile-active', 'Viewport 0'],
    ]) {
      await resize(width, () => block.classList.contains(variant));
      expect(block.querySelector('iframe')).to.equal(iframe);
      expect(iframe.contentDocument).to.equal(frameDocument);
      expect(iframe.title).to.equal(title);
      expect(dialog.getAttribute('aria-label')).to.equal(title);
      expect(block.querySelectorAll('iframe')).to.have.lengthOf(1);
      expect(load.called).to.be.false;
    }
  });

  it('pads and centers only the fallback while keeping the iframe full width', async () => {
    await loadC2Styles();
    await setViewport({ width: 375, height: 800 });
    const block = makeBlock(
      viewport('mobile', '<h2>Best viewed on desktop</h2><p>Please use a larger screen.</p>')
      + viewport('desktop', source('desktop')),
    );
    await loadBlock(block);

    const fallback = block.querySelector(':scope > .iframe-fallback');
    const style = getComputedStyle(fallback);
    expect(style.textAlign).to.equal('center');
    expect(parseFloat(style.paddingInlineStart)).to.be.greaterThan(0);
    expect(document.documentElement.scrollWidth).to.equal(window.innerWidth);

    await resize(1024, () => block.textContent.includes('Best viewed on desktop'));
    expect(block.querySelector('iframe')).to.be.null;
    await resize(1440, () => !!block.querySelector('iframe'));
    expect(block.querySelector('.iframe-fallback')).to.be.null;
    const frame = block.querySelector('iframe');
    expect(frame.getBoundingClientRect().width)
      .to.equal(block.parentElement.getBoundingClientRect().width);
    await resize(375, () => !!block.querySelector('.iframe-fallback'));
    expect(block.querySelector('iframe')).to.be.null;
  });

  it('clears navigation only for first content, including a Section Metadata background', async () => {
    await loadC2Styles();
    await setViewport({ width: 375, height: 800 });
    const header = document.createElement('header');
    header.className = 'global-navigation';
    document.body.prepend(header);
    const area = document.createElement('main');
    const fallback = `<div class="iframe">${row('<h2>View on desktop</h2><p>Please use a larger screen.</p>')}</div>`;
    area.innerHTML = `<div><div class="section-metadata"><div><div>Background</div><div>#eee</div></div></div>${fallback}${fallback}</div><div>${fallback}</div>`;
    document.body.append(area);
    await loadArea(area);
    await waitFor(() => area.querySelectorAll('.iframe-fallback').length === 3);

    const [first, second, third] = area.querySelectorAll('.iframe-fallback');
    expect(area.querySelector('.section-background')).to.exist;
    const padding = (el) => parseFloat(getComputedStyle(el).paddingBlockStart);
    const navHeight = parseFloat(getComputedStyle(header).height);
    expect(first.querySelector('h2').getBoundingClientRect().top)
      .to.be.at.least(header.getBoundingClientRect().bottom);
    expect(padding(first)).to.equal(padding(second) + navHeight);
    expect(padding(second)).to.equal(padding(third));

    const wrapper = document.createElement('div');
    header.replaceWith(wrapper);
    wrapper.append(header);
    expect(padding(first)).to.equal(padding(second) + navHeight);
    wrapper.remove();
    expect(padding(first)).to.equal(padding(second));
  });

  it('fills an authored Ceros section height through the stable viewport root', async () => {
    const host = document.createElement('iframe');
    const loaded = new Promise((resolve) => { host.onload = resolve; });
    host.src = new URL('./mocks/experience.html', import.meta.url).href;
    document.body.append(host);
    await loaded;
    const doc = host.contentDocument;
    expect(doc.compatMode).to.equal('CSS1Compat');
    doc.body.innerHTML = `<section class="ceros-iframe" style="height: 756px">
      <div class="iframe">${
  viewport('mobile', '<h2>View on desktop</h2>') + viewport('desktop', source('ceros'))
}</div>
    </section>`;
    const style = doc.createElement('style');
    style.textContent = '.ceros-iframe .milo-iframe { height: 100%; padding: 0; }';
    doc.head.append(style);
    await loadC2Styles('/libs/c2/blocks/iframe/iframe.css', doc);
    const block = doc.querySelector('.iframe');
    init(block);
    const iframe = block.querySelector('iframe');
    expect(iframe.getBoundingClientRect().height).to.equal(756);
    await resize(375, () => !!block.querySelector('.iframe-fallback'));
    expect(block.getBoundingClientRect().height)
      .to.equal(block.querySelector('.iframe-fallback').getBoundingClientRect().height);
    await resize(1440, () => !!block.querySelector('iframe'));
    expect(iframe.contentWindow).to.be.null;
    expect(block.querySelector('iframe').getBoundingClientRect().height).to.equal(756);
  });

  it('preserves the default widescreen ratio and C2 commerce modal sizing', async () => {
    const block = makeBlock(row(source('desktop')));
    await loadBlock(block);

    const { width, height } = block.querySelector('iframe').getBoundingClientRect();
    expect(height).to.be.closeTo(width * (9 / 16), 1);

    await loadC2Styles('/libs/c2/blocks/modal/modal.css');
    await setViewport({ width: 375, height: 800 });
    block.parentElement.className = 'dialog-modal commerce-frame';
    expect(block.querySelector('iframe').getBoundingClientRect().height)
      .to.be.closeTo(window.innerHeight, 1);
    block.parentElement.classList.add('xl-size');
    for (const viewportWidth of [375, 1024]) {
      await setViewport({ width: viewportWidth, height: 800 });
      expect(parseFloat(getComputedStyle(block.querySelector('.milo-iframe')).paddingBottom))
        .to.be.closeTo(window.innerHeight, 1);
    }
  });

  it('renders autoblocks and preserves their embeds during subsequent block decoration', () => {
    const link = document.createElement('a');
    link.className = 'iframe link-block';
    link.href = experience('autoblock');
    link.textContent = 'Interactive experience';
    document.body.append(link);
    init(link);
    const embed = document.querySelector('.milo-iframe');
    expect(embed.querySelector('iframe').src).to.equal(experience('autoblock'));
    const block = makeBlock(row(''));
    block.firstElementChild.firstElementChild.append(embed);
    init(block);
    expect(block.firstElementChild).to.equal(embed);
    expect(block.querySelectorAll('iframe')).to.have.lengthOf(1);
  });

  it('updates iframe and modal titles on load across viewport changes', async () => {
    const block = makeBlock(
      viewport('mobile', `<a href="${experience('mobile')}">Tour</a>`)
      + viewport('tablet', '<p>View on desktop</p>')
      + viewport('desktop', source('desktop')),
    );
    const dialog = block.parentElement;
    dialog.className = 'dialog-modal';
    init(block);
    await waitFor(() => dialog.getAttribute('aria-label') === 'desktop experience');
    const desktop = block.querySelector('iframe');
    expect(desktop.title).to.equal('desktop experience');

    await resize(1024, () => !!block.querySelector('.iframe-fallback'));
    dialog.setAttribute('aria-label', 'View on desktop');
    desktop.dispatchEvent(new Event('load'));
    expect(dialog.getAttribute('aria-label')).to.equal('View on desktop');

    await resize(375, () => block.querySelector('iframe')?.title === 'Interactive experience');
    expect(dialog.getAttribute('aria-label')).to.equal('Interactive experience');
  });

  it('validates ManagePlan senders and destinations while preserving modal actions', async () => {
    const block = makeBlock(
      viewport('mobile', '<p>View on desktop</p>')
      + viewport('tablet', source('tablet'))
      + viewport('desktop', source('desktop')),
    );
    const dialog = block.parentElement;
    dialog.className = 'dialog-modal';
    init(block);
    const iframe = block.querySelector('iframe');
    const frameWindow = iframe.contentWindow;
    sinon.stub(iframe, 'src').get(() => 'https://plan.adobe.com/');
    const open = sinon.stub(window, 'open');
    const close = sinon.spy();
    dialog.addEventListener('iframe:modal:closed', close);
    const message = (
      subType,
      origin = 'https://plan.adobe.com',
      sender = frameWindow,
      externalUrl = '/account',
    ) => (
      new MessageEvent('message', {
        origin,
        source: sender,
        data: JSON.stringify({ app: 'ManagePlan', subType, data: { externalUrl, target: '_blank' } }),
      })
    );
    const send = (...args) => window.dispatchEvent(message(...args));
    send('EXTERNAL', 'https://example.com');
    send('EXTERNAL', 'https://plan.adobe.com', window);
    expect(open.called).to.be.false;
    send('EXTERNAL');
    send('SWITCH');
    expect(open.callCount).to.equal(2);
    expect(open.alwaysCalledWith(new URL('/account', document.baseURI).href, '_blank')).to.be.true;
    [
      ['java', 'script:void(0)'].join(''), ' \tJaVa\nScRiPt:void(0)', 'data:text/html,test',
      'mailto:test@example.com', 'https://[invalid', { url: '/account' }, ['/account'], 42,
    ].forEach((url) => {
      ['EXTERNAL', 'SWITCH'].forEach((subType) => {
        send(subType, 'https://plan.adobe.com', frameWindow, url);
      });
    });
    expect(open.callCount).to.equal(2);
    ['https://www.example.com/account?return=%2Fhome', 'http://www.example.com/account']
      .forEach((url) => {
        send('EXTERNAL', 'https://plan.adobe.com', frameWindow, url);
        expect(open.lastCall.args).to.deep.equal([url, '_blank']);
      });
    expect(open.callCount).to.equal(4);
    send('Close');
    expect(close.calledOnce).to.be.true;
    const staleMessage = message('EXTERNAL');
    const staleClose = message('Close');
    await resize(375, () => !block.querySelector('iframe'));
    window.dispatchEvent(staleMessage);
    window.dispatchEvent(staleClose);
    expect(open.callCount).to.equal(4);
    expect(close.calledOnce).to.be.true;
    await resize(1024, () => block.querySelector('iframe') !== iframe);
    window.dispatchEvent(staleMessage);
    expect(open.callCount).to.equal(4);
  });

  it('inherits sources and text for omitted and empty viewports through normal C2 loading', async () => {
    await setViewport({ width: 1024, height: 800 });
    const area = document.createElement('main');
    area.innerHTML = `<div><div class="iframe">${
      viewport('mobile', '<p>View on desktop</p>')
      + viewport('tablet', '')
      + viewport('desktop', source('desktop'))
    }</div><div class="iframe">${
      viewport('mobile', source('mobile')) + viewport('desktop', source('desktop'))
    }</div></div>`;
    document.body.append(area);
    await loadArea(area);

    const [textBlock, sourceBlock] = area.querySelectorAll('.iframe');
    expect(textBlock.textContent.trim()).to.equal('View on desktop');
    expect(textBlock.querySelector('iframe')).to.be.null;
    expect(sourceBlock.querySelector('iframe').src).to.equal(experience('mobile'));
  });
});
