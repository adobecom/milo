import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { readFile } from '@web/test-runner-commands';
import * as TL from '../../../../libs/c2/blocks/firefly-globe/firefly-globe.js';
import { FRAME_MS, DT_SCALE_MIN, DT_SCALE_MAX, scrollYAtTravelT } from '../../../../libs/utils/globe/core.js';
import {
  DEFAULT_MACHINE_TAG,
  fireflyRenditionUrl,
  parseAuthoredContent,
  buildGlobeDom,
  fetchFireflyAssets,
  setFireflyUrls,
  prefillCtaModel,
} from '../../../../libs/c2/blocks/firefly-globe/firefly-globe.js';

// Helpers
function makeEl(innerHTML) {
  const el = document.createElement('div');
  el.innerHTML = innerHTML;
  return el;
}

function makeRow(content = '') {
  return `<div>${content}</div>`;
}

// ──────────────────────────────────────────────────────────────────
describe('firefly-globe: fireflyRenditionUrl', () => {
  const card = (over = {}) => ({
    renditionHref: 'https://cdn.cp.adobe.io/x/{format}/{dimension}/{size}',
    maxWidth: 600,
    maxHeight: 600,
    ...over,
  });

  it('fills the template as a jpg rendition at the requested width', () => {
    expect(fireflyRenditionUrl(card(), 512))
      .to.equal('https://cdn.cp.adobe.io/x/jpg/width/512');
  });

  it('measures by height when axis=height', () => {
    expect(fireflyRenditionUrl(card(), 256, 'height'))
      .to.equal('https://cdn.cp.adobe.io/x/jpg/height/256');
  });

  it('does not clamp the requested size — the CDN caps at native', () => {
    // The component's true resolution is unknown here (max* describe the preview), so we ask big
    // and let the CDN re-serve native for anything larger.
    expect(fireflyRenditionUrl(card(), 2048)).to.equal('https://cdn.cp.adobe.io/x/jpg/width/2048');
  });

  it('rounds a fractional px request', () => {
    expect(fireflyRenditionUrl(card(), 383.6)).to.equal('https://cdn.cp.adobe.io/x/jpg/width/384');
  });

  it('returns an empty string when there is no rendition template', () => {
    expect(fireflyRenditionUrl({ maxWidth: 600 }, 512)).to.equal('');
    expect(fireflyRenditionUrl(null, 512)).to.equal('');
  });
});

// ──────────────────────────────────────────────────────────────────
describe('firefly-globe: parseAuthoredContent — positional rows', () => {
  // Row layout: [cardsRow, hintTextRow, a11yRow, pullQuoteRow]
  function makeBlock({ cards = 'cat-123', hintCell1 = '', hintCell2 = 'Drag', a11y = '' } = {}) {
    return makeEl(`
      ${makeRow(`<div><p>${cards}</p></div>`)}
      ${makeRow(`<div><p>${hintCell1}</p></div><div><p>${hintCell2}</p></div>`)}
      ${makeRow(a11y)}
    `);
  }

  it('parses hintText from cell 2 of hintTextRow', () => {
    const el = makeBlock({ hintCell2: 'Click & Drag' });
    const { hintText } = parseAuthoredContent(el);
    expect(hintText).to.equal('Click & Drag');
  });

  it('uses default hintText when cell is empty', () => {
    const el = makeBlock({ hintCell2: '' });
    const { hintText } = parseAuthoredContent(el);
    expect(hintText).to.equal('Click & Drag');
  });

  it('returns default instructions when a11yRow is empty', () => {
    const el = makeBlock({ a11y: '' });
    const { instructions } = parseAuthoredContent(el);
    expect(instructions).to.equal('Press Enter to enter the gallery, then Tab through the images.');
  });

  it('parses custom instructions from a11yRow', () => {
    const el = makeBlock({ a11y: 'Enter gallery || Rotate left' });
    const { instructions, labels } = parseAuthoredContent(el);
    expect(instructions).to.equal('Enter gallery');
    expect(labels.rotateLeft).to.equal('Rotate left');
  });

  it('parses "categoryId || machineTag || campaignId || ctaLabel" from the cards cell', () => {
    const el = makeEl(`
      ${makeRow('<div><p>cat-123 || custom_tag || promo-9 || Open in Firefly</p></div>')}
      ${makeRow('<div></div><div><p>Drag</p></div>')}
      ${makeRow('')}
    `);
    const { categoryId, machineTag, campaignId, ctaLabel } = parseAuthoredContent(el);
    expect(categoryId).to.equal('cat-123');
    expect(machineTag).to.equal('custom_tag');
    expect(campaignId).to.equal('promo-9');
    expect(ctaLabel).to.equal('Open in Firefly');
  });

  it('machineTag defaults to DEFAULT_MACHINE_TAG when omitted', () => {
    const el = makeEl(`
      ${makeRow('<div><p>cat-123</p></div>')}
      ${makeRow('<div></div><div><p>Drag</p></div>')}
      ${makeRow('')}
    `);
    expect(parseAuthoredContent(el).machineTag).to.equal(DEFAULT_MACHINE_TAG);
  });

  ['cat-123 || || || Open in Firefly', 'cat-123 || || NQCJQWSV || Open in Firefly', 'cat-123']
    .forEach((cards) => {
      it(`falls back to the marketing-page campaign: "${cards}"`, () => {
        const el = makeEl(`${makeRow(`<div><p>${cards}</p></div>`)}${makeRow('')}${makeRow('')}`);
        expect(parseAuthoredContent(el).campaignId).to.equal('marketing-page');
      });
    });

  // Authors can skip the machineTag slot with an empty field and keep the
  // later slots in place: "cat || || campaign || cta" or "cat |||| campaign || cta".
  ['cat-123 || || promo-9 || Open in Firefly', 'cat-123 |||| promo-9 || Open in Firefly']
    .forEach((cards) => {
      it(`treats an empty machineTag slot as the default: "${cards}"`, () => {
        const el = makeEl(`
          ${makeRow(`<div><p>${cards}</p></div>`)}
          ${makeRow('<div></div><div><p>Drag</p></div>')}
          ${makeRow('')}
        `);
        const { categoryId, machineTag, campaignId, ctaLabel } = parseAuthoredContent(el);
        expect(categoryId).to.equal('cat-123');
        expect(machineTag).to.equal(DEFAULT_MACHINE_TAG);
        expect(campaignId).to.equal('promo-9');
        expect(ctaLabel).to.equal('Open in Firefly');
      });
    });

  it('categoryId is null when the cards cell is empty', () => {
    const { categoryId } = parseAuthoredContent(makeBlock({ cards: '' }));
    expect(categoryId).to.be.null;
  });

  it('parses the optional pull-quote row', () => {
    const el = makeEl(`
      ${makeRow('<div><p>cat-123</p></div>')}
      ${makeRow('<div></div><div><p>Drag</p></div>')}
      ${makeRow('')}
      ${makeRow('<blockquote>A quote</blockquote><p>Name</p><p>Role</p>')}
    `);
    const { pullQuote } = parseAuthoredContent(el);
    expect(pullQuote).to.deep.equal({ quote: 'A quote', name: 'Name', role: 'Role' });
  });

  it('pullQuote is null without a fourth row', () => {
    expect(parseAuthoredContent(makeBlock()).pullQuote).to.be.null;
  });

  it('does not crash on a 5-row DOM (old authoring format)', () => {
    // Old format had arc-copy as row 1 and pullquote as row 5.
    // The new parser ignores extra rows gracefully.
    const el = makeEl(`
      ${makeRow('<h2>Arc Title</h2>')}
      ${makeRow('<div><p>cat-123</p></div>')}
      ${makeRow('<div></div><div><p>Drag</p></div>')}
      ${makeRow('')}
      ${makeRow('<blockquote>A quote</blockquote>')}
    `);
    expect(() => parseAuthoredContent(el)).not.to.throw();
  });

  it('parses a representative authored DA block fixture end to end', async () => {
    const content = parseAuthoredContent(makeEl(
      await readFile({ path: './mocks/authored.html' }),
    ));

    expect(content.categoryId).to.equal('featured-category');
    expect(content.machineTag).to.equal('acom_firefly_globe');
    expect(content.campaignId).to.equal('campaign-123');
    expect(content.ctaLabel).to.equal('Open in Firefly');
    expect(content.touchHint.paras.map((p) => p.textContent)).to.deep.equal([
      'Drag to explore Firefly creations.',
      'Select an image to see how it was made.',
    ]);
    expect(content.hintText).to.equal('Click and Drag');
    expect(content.instructions).to.equal('Enter Firefly gallery');
    expect(content.labels.cardLabel(3, 12)).to.equal('Creation 3 of 12');
    expect(content.pullQuote).to.deep.equal({
      quote: 'Imagine it, then create it.',
      name: 'Firefly Community',
      role: 'Creative AI artists',
    });
  });
});

// ──────────────────────────────────────────────────────────────────
describe('firefly-globe: buildGlobeDom', () => {
  const LABELS = {
    pauseSpin: 'Pause',
    resumeSpin: 'Resume',
    rotateLeft: 'Left',
    rotateRight: 'Right',
    prevCard: 'Prev',
    nextCard: 'Next',
    closeBtn: 'Close',
    cardLabel: (i, n) => `${i} of ${n}`,
  };
  const TOUCH_HINT = { paras: [], text: 'Drag to rotate' };

  let el;
  beforeEach(() => {
    el = document.createElement('div');
    buildGlobeDom(el, { labels: LABELS, touchHint: TOUCH_HINT });
  });

  it('creates .globe-world', () => {
    expect(el.querySelector('.globe-world')).to.exist;
  });

  it('creates the WebGL canvas', () => {
    expect(el.querySelector('.globe-canvas')).to.exist;
  });

  it('creates the controls container', () => {
    expect(el.querySelector('.globe-controls')).to.exist;
  });

  it('creates the modal backdrop', () => {
    expect(el.querySelector('.globe-modal')).to.exist;
  });

  it('creates the modal chrome dialog', () => {
    expect(el.querySelector('.globe-modal-chrome')).to.exist;
  });

  it('does NOT create arc-copy element', () => {
    expect(el.querySelector('.globe-arc-copy')).to.be.null;
  });

  it('drops the pullquote-pin when no pull quote is authored', () => {
    expect(el.querySelector('.globe-pullquote-pin')).to.be.null;
  });

  it('renders the pull quote when authored', () => {
    const other = document.createElement('div');
    buildGlobeDom(other, {
      labels: LABELS,
      touchHint: TOUCH_HINT,
      pullQuote: { quote: 'Q', name: 'N', role: 'R' },
    });
    expect(other.querySelector('.globe-pullquote-quote').textContent).to.equal('Q');
    expect(other.querySelector('.globe-pullquote-name').textContent).to.equal('N');
    expect(other.querySelector('.globe-pullquote-role').textContent).to.equal('R');
  });

  it('renders the CTA label into the modal CTA', () => {
    const other = document.createElement('div');
    buildGlobeDom(other, { labels: LABELS, touchHint: TOUCH_HINT, ctaLabel: 'Open <it>' });
    const cta = other.querySelector('.globe-modal-cta');
    expect(cta.textContent).to.equal('Open <it>');
    expect(cta.hidden).to.be.true;
  });

  it('sets hint text content', () => {
    const hintEl = el.querySelector('.globe-hint-text');
    expect(hintEl).to.exist;
    expect(hintEl.textContent).to.equal('Drag to rotate');
  });

  it('returns a unique numeric gid on each call', () => {
    const el2 = document.createElement('div');
    const gid1 = buildGlobeDom(el, { labels: LABELS, touchHint: TOUCH_HINT });
    const gid2 = buildGlobeDom(el2, { labels: LABELS, touchHint: TOUCH_HINT });
    expect(gid1).to.be.a('number');
    expect(gid2).to.be.a('number');
    expect(gid2).to.be.greaterThan(gid1);
  });
});

// ──────────────────────────────────────────────────────────────────
describe('firefly-globe: fetchFireflyAssets', () => {
  let fetchStub;

  afterEach(() => {
    fetchStub?.restore();
    delete window.lana;
  });

  const asset = (over = {}) => ({
    id: 'asset-1',
    urn: 'urn:aaid:sc:1',
    _links: {
      rendition: {
        href: 'https://cdn.cp.adobe.io/content/2/rendition/asset-1/version/0/format/{format}/dimension/{dimension}/size/{size}',
        max_width: 600,
        max_height: 600,
      },
    },
    custom: { input: { 'firefly#prompts': { 'en-US': 'English', 'fr-FR': 'Français', 'de-DE': 'Deutsch' } } },
    machine_tags: ['modelId:firefly', 'modelVersionName:Firefly Image 4'],
    ...over,
  });

  function stubAssets(assets) {
    fetchStub = sinon.stub(window, 'fetch').resolves({
      ok: true,
      json: async () => ({ _embedded: { assets } }),
    });
  }

  it('logs the status and request URL and returns null when the request fails', async () => {
    fetchStub = sinon.stub(window, 'fetch').resolves({ ok: false, status: 503 });
    const log = sinon.spy();
    window.lana = { log };
    expect(await fetchFireflyAssets('cat', 'en-US', 'custom_tag')).to.be.null;
    expect(log.calledOnce).to.be.true;
    const [msg, opts] = log.firstCall.args;
    expect(msg).to.include('503');
    expect(msg).to.include('category_id=cat');
    expect(msg).to.include('machine_tag=custom_tag');
    expect(opts).to.deep.equal({ tags: 'firefly-globe', severity: 'error' });
  });

  it('logs and returns null on a network or JSON error', async () => {
    fetchStub = sinon.stub(window, 'fetch').rejects(new Error('boom'));
    const log = sinon.spy();
    window.lana = { log };
    expect(await fetchFireflyAssets('cat')).to.be.null;
    expect(log.calledOnce).to.be.true;
    expect(log.firstCall.args[0]).to.include('boom');
  });

  it('keeps usable assets and logs how many it skipped', async () => {
    stubAssets([asset(), asset({ id: 'no-rendition', _links: {} })]);
    const log = sinon.spy();
    window.lana = { log };
    expect(await fetchFireflyAssets('cat')).to.have.length(1);
    expect(log.calledOnce).to.be.true;
    expect(log.firstCall.args[0]).to.include('1 of 2 assets skipped');
    expect(log.firstCall.args[1]).to.deep.equal({ tags: 'firefly-globe', severity: 'info' });
  });

  it('warns with the request URL and returns null when no assets come back', async () => {
    stubAssets([]);
    const log = sinon.spy();
    window.lana = { log };
    expect(await fetchFireflyAssets('cat', 'en-US', 'custom_tag')).to.be.null;
    expect(log.calledOnce).to.be.true;
    const [msg, opts] = log.firstCall.args;
    expect(msg).to.include('0 returned');
    expect(msg).to.include('category_id=cat');
    expect(opts).to.deep.equal({ tags: 'firefly-globe', severity: 'warning' });
  });

  it('warns and returns null when every asset is unusable', async () => {
    stubAssets([asset({ _links: {} })]);
    const log = sinon.spy();
    window.lana = { log };
    expect(await fetchFireflyAssets('cat')).to.be.null;
    expect(log.calledOnce).to.be.true;
    expect(log.firstCall.args[0]).to.include('1 returned');
  });

  it('maps an asset to a card with the high-res component-rendition template and model tags', async () => {
    stubAssets([asset()]);
    const [card] = await fetchFireflyAssets('cat', 'en-US');
    // Built from the asset id, targeting the full-res output/resource component — not the preview.
    expect(card.renditionHref).to.equal(
      'https://cdn.cp.adobe.io/content/2/dcx/asset-1/rendition/output/resource/version/0/format/{format}/dimension/{dimension}/size/{size}',
    );
    expect(card.maxWidth).to.equal(600);
    expect(card.modelId).to.equal('firefly');
    expect(card.modelVersionName).to.equal('Firefly Image 4');
    expect(card.fireflyArg).to.deep.equal({ handle: 'asset-1', origin: 'community' });
    expect(card.crossOrigin).to.equal('anonymous');
  });

  it('skips an asset that has no id even if it has a rendition', async () => {
    stubAssets([asset({ id: undefined }), asset()]);
    expect(await fetchFireflyAssets('cat')).to.have.length(1);
  });

  it('derives the CDN base from the preview href rather than hardcoding it', async () => {
    stubAssets([asset({
      _links: {
        rendition: {
          href: 'https://example-cdn.test/content/9/rendition/asset-1/version/0/format/{format}/dimension/{dimension}/size/{size}',
          max_width: 600,
          max_height: 600,
        },
      },
    })]);
    const [card] = await fetchFireflyAssets('cat');
    expect(card.renditionHref).to.equal(
      'https://example-cdn.test/content/9/dcx/asset-1/rendition/output/resource/version/0/format/{format}/dimension/{dimension}/size/{size}',
    );
  });

  it('localizes the prompt: exact, language-only, then en-US', async () => {
    stubAssets([asset()]);
    expect((await fetchFireflyAssets('cat', 'fr-FR'))[0].prompt).to.equal('Français');
    fetchStub.restore(); stubAssets([asset()]);
    expect((await fetchFireflyAssets('cat', 'de-AT'))[0].prompt).to.equal('Deutsch');
    fetchStub.restore(); stubAssets([asset()]);
    expect((await fetchFireflyAssets('cat', 'ja-JP'))[0].prompt).to.equal('English');
    fetchStub.restore(); stubAssets([asset()]);
    expect((await fetchFireflyAssets('cat'))[0].prompt).to.equal('English');
  });

  const promptFor = async (prompts, loc) => {
    fetchStub?.restore();
    stubAssets([asset({ custom: { input: { 'firefly#prompts': prompts } } })]);
    return (await fetchFireflyAssets('cat', loc))[0].prompt;
  };

  it('matches Chinese prompts by script, not just language', async () => {
    const zh = { 'en-US': 'English', 'zh-Hans-CN': '简体', 'zh-Hant-TW': '繁體' };
    expect(await promptFor(zh, 'zh-CN')).to.equal('简体');
    expect(await promptFor(zh, 'zh-TW')).to.equal('繁體');
    expect(await promptFor(zh, 'zh-HK')).to.equal('繁體');
    expect(await promptFor(zh, 'zh_TW')).to.equal('繁體');
    expect(await promptFor({ 'en-US': 'English', 'zh-Hant-TW': '繁體' }, 'zh-CN')).to.equal('English');
  });

  it('prefers a same-region key among same language and script', async () => {
    const zh = { 'zh-Hant-TW': 'TW', 'zh-Hant-HK': 'HK' };
    expect(await promptFor(zh, 'zh-HK')).to.equal('HK');
    expect(await promptFor({ 'es-ES': 'España', 'en-US': 'English' }, 'es-MX')).to.equal('España');
  });

  it('maps Milo no-NO to the API nb-NO key', async () => {
    expect(await promptFor({ 'en-US': 'English', 'nb-NO': 'Norsk' }, 'no-NO')).to.equal('Norsk');
  });

  it('skips blank localized prompts and ignores invalid page locales', async () => {
    expect(await promptFor({ 'fr-FR': '  ', 'en-US': 'English' }, 'fr-FR')).to.equal('English');
    expect(await promptFor({ 'fr-FR': 'Français', 'en-US': 'English' }, 'not a locale')).to.equal('English');
  });

  it('falls back to originalPrompt, then title, when localized prompts are missing', async () => {
    stubAssets([
      asset({ title: 'Title', custom: { input: { 'firefly#originalPrompt': 'Original' } } }),
      asset({ title: 'Prompt: Title only', custom: { input: {} } }),
      asset({ title: 'Title', custom: { input: { 'firefly#prompts': { 'en-US': ' ' }, 'firefly#originalPrompt': '' } } }),
      asset({ title: undefined, custom: undefined }),
    ]);
    const cards = await fetchFireflyAssets('cat', 'es-MX');
    expect(cards.map((c) => c.prompt)).to.deep.equal(['Original', 'Prompt: Title only', 'Title', '']);
    expect(cards.map((c) => c.alt)).to.deep.equal(['Original', 'Prompt: Title only', 'Title', '']);
  });

  it('tags the prompt with its source locale, or none when unknown', async () => {
    stubAssets([
      asset(),
      asset({ custom: { input: { 'firefly#prompts': { zh_TW: '繁體' } } } }),
      asset({ title: 'T', custom: { input: { 'firefly#originalPrompt': 'O', 'firefly#locale': 'pt-BR' } } }),
      asset({ title: 'T', custom: { input: { 'firefly#originalPrompt': 'O', 'firefly#locale': 'fr_CA' } } }),
      asset({ title: 'T', custom: { input: { 'firefly#originalPrompt': 'O', 'firefly#locale': 'not a locale' } } }),
      asset({ title: 'T', custom: { input: { 'firefly#prompts': { bogus_key_x: 'B' } } } }),
      asset({ title: 'T', custom: { input: { 'firefly#originalPrompt': 'O' } } }),
      asset({ title: 'T', custom: { input: {} } }),
    ]);
    const cards = await fetchFireflyAssets('cat', 'ja-JP');
    expect(cards.map((c) => c.lang)).to.deep.equal(['en-US', 'zh-TW', 'pt-BR', 'fr-CA', '', '', '', '']);
    expect(cards[5].prompt).to.equal('B');
  });

  it('uses the prompt as the alt fallback', async () => {
    stubAssets([asset()]);
    expect((await fetchFireflyAssets('cat', 'en-US'))[0].alt).to.equal('English');
  });

  it('skips assets without a rendition', async () => {
    stubAssets([asset({ _links: {} }), asset()]);
    expect(await fetchFireflyAssets('cat')).to.have.length(1);
  });

  it('adds machine_tag to the query when authored', async () => {
    stubAssets([asset()]);
    await fetchFireflyAssets('cat', 'en-US', 'custom_tag');
    const url = new URL(fetchStub.firstCall.args[0]);
    expect(url.searchParams.get('category_id')).to.equal('cat');
    expect(url.searchParams.get('machine_tag')).to.equal('custom_tag');
  });

  it('omits machine_tag when not authored', async () => {
    stubAssets([asset()]);
    await fetchFireflyAssets('cat', 'en-US');
    const url = new URL(fetchStub.firstCall.args[0]);
    expect(url.searchParams.has('machine_tag')).to.be.false;
  });
});

// ──────────────────────────────────────────────────────────────────
describe('firefly-globe: frame state', () => {
  it('createFrame initialises dtScale=1 with a monomorphic shape', () => {
    const frame = TL.createFrame();
    const expected = {
      scrollY: 0,
      scrollVel: 0,
      dtScale: 1,
      sphereFormT: 0,
      scrollT: 0,
      interactive: false,
      orientReset: true,
      hintEntryT: 0,
      hintRetirable: true,
      beforeEntry: false,
      activeCamera: null,
      sphereRotActive: false,
      sphGroupZ: 0,
    };
    expect(frame).to.deep.equal(expected);
  });

  const derive = (scrollY, extra = {}) => TL.deriveFrame(TL.createFrame(), {
    ...TL.createFrameInput(),
    scrollY,
    blockDocTop: 1000,
    blockHeight: 2000,
    viewportH: 800,
    ...extra,
  });

  it('sphereFormT runs over the viewport before the block top and reaches 1 at the pin', () => {
    expect(derive(200).sphereFormT).to.equal(0);
    expect(derive(600).sphereFormT).to.be.closeTo(0.5, 1e-9);
    expect(derive(1000).sphereFormT).to.equal(1);
    expect(derive(999).hintRetirable).to.equal(false);
    expect(derive(1000).hintRetirable).to.equal(true);
  });

  it('interactive opens at SPHERE_INTERACTIVE_T of the entry, before the pin', () => {
    const at = (sphereFormT) => derive(1000 - 800 * (1 - sphereFormT));
    expect(at(0).interactive).to.equal(false);
    expect(at(TL.SPHERE_INTERACTIVE_T).interactive).to.equal(true);
    expect(at(0.5).interactive).to.equal(true);
    expect(at(0.5).hintRetirable).to.equal(false);
  });

  it('scrollT is 0 at the pin and 1 when the block bottom passes the viewport top', () => {
    expect(derive(600).scrollT).to.equal(0);
    expect(derive(1000).scrollT).to.equal(0);
    expect(derive(2000).scrollT).to.be.closeTo(0.5, 1e-9);
    expect(derive(3000).scrollT).to.equal(1);
    expect(derive(4000).scrollT).to.equal(1);
  });

  it('paces scrollT by its own travel span when given one, and inverts that mapping', () => {
    const span = { blockDocTop: 1000, blockHeight: 2000, travelPx: 1600 };
    expect(derive(1800, { travelPx: 1600 }).scrollT).to.be.closeTo(0.5, 1e-9);
    expect(derive(2600, { travelPx: 1600 }).scrollT).to.equal(1);
    expect(scrollYAtTravelT(0.5, span)).to.equal(1800);
    expect(scrollYAtTravelT(1, { ...span, travelPx: 0 })).to.equal(3000);
    expect(derive(scrollYAtTravelT(0.3, span), { travelPx: 1600 }).scrollT)
      .to.be.closeTo(0.3, 1e-9);
  });

  it('scrollVel is the per-frame delta scaled by dtScale', () => {
    const f = derive(1300, { prevScrollY: 1240, now: 33.333, prevNow: 0 });
    expect(f.dtScale).to.equal(1);
    expect(f.scrollVel).to.equal(60);
    const g = derive(1300, { prevScrollY: 1240, now: 33.333, prevNow: 0.0001 });
    expect(g.dtScale).to.be.closeTo(2, 1e-3);
    expect(g.scrollVel).to.be.closeTo(30, 1e-1);
  });

  it('reduced motion pins the input to the formed position', () => {
    const f = derive(200, { reducedMotion: true, prevScrollY: 5000 });
    expect(f.scrollY).to.equal(1000);
    expect(f.sphereFormT).to.equal(1);
    expect(f.scrollT).to.equal(0);
    expect(f.hintRetirable).to.equal(true);
    expect(f.scrollVel).to.equal(0);
  });

  it('dtScale clamps are sane', () => {
    expect(DT_SCALE_MIN).to.be.below(1);
    expect(DT_SCALE_MAX).to.be.above(1);
  });

  it('FRAME_MS is ~16.67ms (60fps target)', () => {
    expect(FRAME_MS).to.be.closeTo(16.667, 0.001);
  });
});

describe('firefly-globe: setFireflyUrls', () => {
  const go = 'https://firefly.adobe.com/go?action=%7B%22version%22%3A%221.0%22%2C%22svc%22%3A%22imageEditor%22%2C%22fn%22%3A%22openImage%22%2C%22arg%22%3A%7B%22handle%22%3A%22a1%22%7D%7D';
  const run = (campaignId, locale) => {
    const cards = [{ fireflyArg: { handle: 'a1' } }];
    setFireflyUrls(cards, campaignId, locale);
    return cards;
  };

  it('adds ff_source and the authored ff_campaign, without promoid/mv', () => {
    const [card] = run('spring-promo');
    expect(card.fireflyUrl).to.equal(`${go}&ff_source=adobe-com&ff_campaign=spring-promo`);
    expect(card.fireflyUrl).to.not.match(/promoid|mv=/);
  });

  it('adds the page locale', () => {
    const [card] = run('spring-promo', 'ja-JP');
    expect(card.fireflyParams).to.equal('ff_source=adobe-com&ff_campaign=spring-promo&locale=ja-JP');
    expect(card.fireflyUrl).to.equal(`${go}&${card.fireflyParams}`);
  });
});

describe('firefly-globe: model prefill on modal open', () => {
  let fetchStub;
  const baseUrl = 'https://firefly.adobe.com/go?action=%7B%22version%22%3A%221.0%22%2C%22svc%22%3A%22imageEditor%22%2C%22fn%22%3A%22openImage%22%2C%22arg%22%3A%7B%22handle%22%3A%22a1%22%2C%22origin%22%3A%22community%22%7D%7D&locale=ja-JP';
  const meta = (id) => ({
    fireflyArg: { handle: 'a1', origin: 'community' },
    fireflyParams: 'locale=ja-JP',
    fireflyUrl: baseUrl,
    renditionHref: `https://cdn.cp.adobe.io/content/2/dcx/${id}/rendition/output/resource/version/0/x`,
  });
  const manifest = (generationModel) => ({ ok: true, json: async () => ({ 'firefly#model': { generationModel } }) });
  const gpt = manifest({ name: 'gpt-image', version: '2' });
  const action = (url) => JSON.parse(new URL(url).searchParams.get('action'));
  const cta = (href = baseUrl) => {
    const el = document.createElement('a');
    el.href = href;
    return el;
  };

  afterEach(() => {
    fetchStub?.restore();
    delete window.lana;
  });

  it('switches the CTA to externalOpenImageWithInstruct with the manifest model, fetching once per asset', async () => {
    fetchStub = sinon.stub(window, 'fetch').resolves(gpt);
    const el = cta();
    await prefillCtaModel(el, meta('m1'));
    expect(action(el.href)).to.deep.equal({
      version: '1.0',
      svc: 'imageEditor',
      fn: 'externalOpenImageWithInstruct',
      arg: { handle: 'a1', origin: 'community', modelId: 'gpt-image', modelVersion: '2' },
    });
    expect(el.href.endsWith('&locale=ja-JP')).to.be.true;
    expect(el.href).to.not.include('+');
    await prefillCtaModel(cta(), meta('m1'));
    expect(fetchStub.calledOnceWith('https://cdn.cp.adobe.io/content/2/dcx/m1/content/manifest/version/0')).to.be.true;
  });

  it('keeps the openImage link when the manifest has no model, or the CTA moved to another card', async () => {
    fetchStub = sinon.stub(window, 'fetch').resolves(manifest({ name: 'flux' }));
    const noModel = cta();
    await prefillCtaModel(noModel, meta('m2'));
    expect(noModel.getAttribute('href')).to.equal(baseUrl);

    fetchStub.resolves(gpt);
    const moved = cta();
    const pending = prefillCtaModel(moved, meta('m3'));
    moved.href = '/other';
    await pending;
    expect(moved.getAttribute('href')).to.equal('/other');
  });

  it('logs to lana and retries on the next open when the request fails', async () => {
    window.lana = { log: sinon.spy() };
    fetchStub = sinon.stub(window, 'fetch');
    fetchStub.onCall(0).rejects(new Error('offline'));
    fetchStub.onCall(1).resolves({ ok: false, status: 500 });
    fetchStub.onCall(2).resolves(gpt);
    const el = cta();
    await prefillCtaModel(el, meta('m4'));
    await prefillCtaModel(el, meta('m4'));
    expect(el.getAttribute('href')).to.equal(baseUrl);
    expect(window.lana.log.firstCall.args[0]).to.include('model prefill failed (offline)');
    expect(window.lana.log.secondCall.args[0]).to.include('status 500');
    await prefillCtaModel(el, meta('m4'));
    expect(action(el.href).fn).to.equal('externalOpenImageWithInstruct');
  });
});
