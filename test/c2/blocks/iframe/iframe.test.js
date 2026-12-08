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

function makeBlock(content, classes = '') {
  const section = document.createElement('div');
  section.innerHTML = `<div class="iframe ${classes}">${content}</div>`;
  document.body.append(section);
  inheritViewportContent(section);
  return section.firstElementChild;
}

async function resize(width, assertContent, height = 800) {
  await setViewport({ width, height });
  await waitFor(assertContent);
}

async function loadC2Styles(path = '/libs/c2/styles/styles.css') {
  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = path;
  await new Promise((resolve) => {
    stylesheet.onload = resolve;
    document.body.append(stylesheet);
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

  it('renders a named source ahead of fallback text while preserving the root, title, and sizing class', () => {
    const block = makeBlock(row(`<a href="${experience('desktop')}" aria-label="Desktop experience">Start tour</a><p>Ignored fallback</p>`), 'iframe-calendar');
    init(block);

    expect(block.isConnected).to.be.true;
    expect(block.querySelector(':scope > .milo-iframe.iframe-calendar > iframe').src)
      .to.equal(experience('desktop'));
    expect(block.querySelector('iframe').title).to.equal('Desktop experience');
    expect(block.querySelectorAll('iframe')).to.have.lengthOf(1);
    expect(block.textContent.trim()).to.equal('');
  });

  it('renders rich fallback text and preserves its links without creating an iframe', () => {
    const block = makeBlock(row('<h2>View on desktop</h2><p>This experience works best on desktop.</p><p><a href="/learn-more">Learn more</a></p>'));
    init(block);

    expect(block.querySelector('iframe')).to.be.null;
    expect(block.querySelector(':scope > .iframe-fallback > h2.heading-2')).to.exist;
    expect(block.querySelector('h2.heading-2').textContent).to.equal('View on desktop');
    expect(block.querySelector('p.body-md').textContent).to.equal('This experience works best on desktop.');
    expect(block.querySelector('a').getAttribute('href')).to.equal('/learn-more');
    expect(block.querySelector('[aria-hidden="true"]')).to.be.null;
  });

  it('does not interpret a fallback CTA or an inline URL as an iframe source', () => {
    const block = makeBlock(row(`<p><strong><a href="/learn-more">Learn more</a></strong></p><p>Read about <a href="${experience('link')}">${experience('link')}</a> instead.</p>`));
    init(block);

    expect(block.querySelector('iframe')).to.be.null;
    expect(block.querySelectorAll('a')).to.have.lengthOf(2);
  });

  it('preserves image and SVG fallbacks without interpreting linked media as sources', () => {
    [
      '<picture><img alt="Tour overview"></picture>',
      '<a href="/learn-more"><img alt="Tour overview"></a>',
      '<svg aria-label="Tour overview"><rect width="20" height="20"></rect></svg>',
      '<p><svg aria-label="Tour overview"><rect width="20" height="20"></rect></svg>Tour overview</p>',
    ].forEach((media) => {
      const block = makeBlock(row(media));
      const graphic = block.querySelector('picture, img, svg');
      init(block);
      expect(block.querySelector('.iframe-fallback picture, .iframe-fallback img, .iframe-fallback svg')).to.exist;
      expect(block.querySelector('.iframe-fallback').contains(graphic)).to.be.true;
      if (block.querySelector('p')) expect(block.querySelector('p.body-md')).to.exist;
      expect(block.querySelector('iframe')).to.be.null;
    });
  });

  it('renders no iframe without a source or fallback content', () => {
    const block = makeBlock(row(''));
    init(block);

    expect(block.querySelector('iframe')).to.be.null;
    expect(block.textContent.trim()).to.equal('');
    expect(block.querySelector('.iframe-fallback')).to.be.null;
  });

  it('switches among three sources at C2 breakpoints and when rotating back', async () => {
    const block = makeBlock(
      viewport('mobile', source('mobile'))
      + viewport('tablet', source('tablet'))
      + viewport('desktop', source('desktop')),
    );
    init(block);
    const shows = (name) => block.querySelector('iframe')?.src === experience(name)
      && block.querySelectorAll('iframe').length === 1;

    expect(shows('desktop')).to.be.true;
    await resize(767, () => shows('mobile'));
    await resize(768, () => shows('tablet'));
    await resize(1279, () => shows('tablet'));
    await resize(1280, () => shows('desktop'));
    await resize(390, () => shows('mobile'), 844);
    await resize(844, () => shows('tablet'), 390);
    expect(document.querySelectorAll('iframe')).to.have.lengthOf(1);
  });

  it('uses mobile rather than desktop on tablet when tablet is omitted', async () => {
    const block = makeBlock(
      viewport('mobile', source('B')) + viewport('desktop', source('A')),
    );
    init(block);
    expect(block.querySelector('iframe').src).to.equal(experience('A'));
    await resize(1024, () => block.querySelector('iframe')?.src === experience('B'));
  });

  it('inherits a mobile fallback message on an omitted tablet viewport', async () => {
    const block = makeBlock(
      viewport('mobile', '<p>View on desktop</p>') + viewport('desktop', source('desktop')),
    );
    init(block);

    await resize(1024, () => block.textContent.trim() === 'View on desktop');
    expect(block.querySelector('iframe')).to.be.null;
    await resize(375, () => block.textContent.trim() === 'View on desktop');
    expect(block.querySelector('iframe')).to.be.null;
    await resize(1440, () => block.querySelector('iframe')?.src === experience('desktop'));
    expect(block.textContent.trim()).to.equal('');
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
    expect(style.paddingInlineStart).to.equal(style.paddingInlineEnd);
    expect(parseFloat(style.paddingBlockStart)).to.be.greaterThan(0);
    expect(parseFloat(style.gap)).to.be.greaterThan(0);
    expect(document.documentElement.scrollWidth).to.equal(window.innerWidth);

    await resize(1440, () => !!block.querySelector('iframe'));
    expect(block.querySelector('.iframe-fallback')).to.be.null;
    const frame = block.querySelector('iframe');
    expect(frame.getBoundingClientRect().width)
      .to.equal(block.parentElement.getBoundingClientRect().width);
    expect(getComputedStyle(block).paddingInlineStart).to.equal('0px');

    await resize(375, () => !!block.querySelector('.iframe-fallback'));
    expect(block.querySelector('.iframe-fallback')).to.equal(fallback);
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

    header.remove();
    expect(padding(first)).to.equal(padding(second));
  });

  it('inherits empty viewport cells through normal C2 preprocessing', async () => {
    const block = makeBlock(
      viewport('mobile', '<p>View on desktop</p>')
      + viewport('tablet', '')
      + viewport('desktop', ''),
    );
    init(block);

    expect(block.textContent.trim()).to.equal('View on desktop');
    expect(block.querySelector('iframe')).to.be.null;
    await resize(768, () => block.textContent.trim() === 'View on desktop');
    expect(block.querySelector('iframe')).to.be.null;
  });

  it('shows an authored tablet message instead of inheriting the mobile iframe', async () => {
    const block = makeBlock(
      viewport('mobile', source('mobile'))
      + viewport('tablet', '<p>View on desktop</p>')
      + viewport('desktop', source('desktop')),
    );
    init(block);
    await resize(1024, () => block.textContent.trim() === 'View on desktop');
    expect(block.querySelector('iframe')).to.be.null;
    await resize(375, () => block.querySelector('iframe')?.src === experience('mobile'));
  });

  it('uses a lone desktop source at every viewport', async () => {
    const block = makeBlock(viewport('desktop', source('desktop')));
    init(block);
    await resize(375, () => block.querySelector('iframe')?.src === experience('desktop'));
    await resize(1024, () => block.querySelector('iframe')?.src === experience('desktop'));
    expect(block.querySelectorAll('iframe')).to.have.lengthOf(1);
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
      <div class="iframe">${row(source('ceros'))}</div>
    </section>`;
    const style = doc.createElement('style');
    style.textContent = '.ceros-iframe .milo-iframe { height: 100%; padding: 0; }';
    doc.head.append(style);
    const stylesheet = doc.createElement('link');
    stylesheet.rel = 'stylesheet';
    stylesheet.href = '/libs/c2/blocks/iframe/iframe.css';
    await new Promise((resolve) => {
      stylesheet.onload = resolve;
      doc.head.append(stylesheet);
    });
    const block = doc.querySelector('.iframe');
    init(block);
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
  });

  it('keeps existing iframe autoblocks working', () => {
    const link = document.createElement('a');
    link.className = 'iframe link-block';
    link.href = experience('autoblock');
    link.textContent = 'Interactive experience';
    document.body.append(link);
    init(link);

    expect(document.querySelector('.milo-iframe > iframe').src).to.equal(experience('autoblock'));
  });

  it('keeps embeds that were already decorated by an autoblock', () => {
    const block = makeBlock(row(`<div class="milo-iframe"><iframe src="${experience('autoblock')}"></iframe></div>`));
    const embed = block.querySelector('.milo-iframe');
    init(block);

    expect(block.firstElementChild).to.equal(embed);
    expect(block.querySelectorAll('iframe')).to.have.lengthOf(1);
  });

  it('updates iframe and modal titles on load across viewport changes', async () => {
    const block = makeBlock(
      viewport('mobile', `<a href="${experience('mobile')}">Tour</a>`)
      + viewport('desktop', source('desktop')),
    );
    const dialog = document.createElement('div');
    dialog.className = 'dialog-modal';
    block.replaceWith(dialog);
    dialog.append(block);
    init(block);
    await waitFor(() => dialog.getAttribute('aria-label') === 'desktop experience');
    expect(block.querySelector('iframe').title).to.equal('desktop experience');

    await resize(375, () => block.querySelector('iframe')?.title === 'Interactive experience');
    expect(dialog.getAttribute('aria-label')).to.equal('Interactive experience');
  });

  it('handles ManagePlan messages only from an active allowed iframe', async () => {
    const block = makeBlock(viewport('mobile', source('mobile')) + viewport('desktop', source('desktop')));
    const dialog = document.createElement('div');
    dialog.className = 'dialog-modal';
    block.replaceWith(dialog);
    dialog.append(block);
    init(block);
    const iframe = block.querySelector('iframe');
    const frameWindow = iframe.contentWindow;
    sinon.stub(iframe, 'src').get(() => 'https://plan.adobe.com/');
    const open = sinon.stub(window, 'open');
    const close = sinon.spy();
    dialog.addEventListener('iframe:modal:closed', close);
    const message = (subType, origin = 'https://plan.adobe.com', sender = frameWindow) => (
      new MessageEvent('message', {
        origin,
        source: sender,
        data: JSON.stringify({ app: 'ManagePlan', subType, data: { externalUrl: '/account', target: '_blank' } }),
      })
    );
    const send = (...args) => window.dispatchEvent(message(...args));
    send('EXTERNAL', 'https://example.com');
    send('EXTERNAL', 'https://plan.adobe.com', window);
    expect(open.called).to.be.false;
    send('EXTERNAL');
    send('SWITCH');
    expect(open.callCount).to.equal(2);
    expect(open.alwaysCalledWith('/account', '_blank')).to.be.true;
    send('Close');
    expect(close.calledOnce).to.be.true;
    const staleMessage = message('EXTERNAL');
    await resize(375, () => block.querySelector('iframe') !== iframe);
    window.dispatchEvent(staleMessage);
    expect(open.callCount).to.equal(2);
  });

  it('inherits and switches content through normal section loading without MEP', async () => {
    const area = document.createElement('main');
    area.innerHTML = `<div><div class="iframe">${
      viewport('mobile', '<p>View on desktop</p>')
      + viewport('tablet', '')
      + viewport('desktop', `<a href="${experience('desktop')}">Desktop | Desktop interactive tour</a>`)
    }</div></div>`;
    document.body.append(area);
    await loadArea(area);

    const block = area.querySelector('.iframe');
    expect(block.dataset.blockStatus).to.equal('loaded');
    expect(block.querySelector('iframe').src).to.equal(experience('desktop'));
    expect(block.querySelector('iframe').title).to.equal('Desktop interactive tour');
    await resize(1024, () => block.textContent.trim() === 'View on desktop');
    expect(block.querySelector('iframe')).to.be.null;
  });
});
