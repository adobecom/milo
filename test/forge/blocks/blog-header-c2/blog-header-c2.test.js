import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import { stub, useFakeTimers } from 'sinon';
import { getConfig, setConfig, loadArea, loadBlock, MILO_EVENTS } from '../../../../libs/utils/utils.js';
import { closeModal } from '../../../../libs/c2/blocks/modal/modal.js';
import initAuthor from '../../../../libs/blocks/blog-author/blog-author.js';
import initSideNavigation from '../../../../libs/forge/blocks/blog-side-navigation-c2/blog-side-navigation-c2.js';
import { delay, waitFor } from '../../../helpers/waitfor.js';
import init from '../../../../libs/forge/blocks/blog-header-c2/blog-header-c2.js';
import { replaceKey } from '../../../../libs/features/placeholders.js';
import { getReadingTime } from '../../../../libs/forge/blocks/blog-header-c2/blog-utils.js';
import {
  openShareModal,
  getShareUrl,
  getShareData,
} from '../../../../libs/forge/blocks/blog-header-c2/blog-share.js';

const placeholders = {
  'blog-share': 'Share',
  'blog-share-post': 'Share post',
  'blog-share-close': 'Close share dialog',
  'blog-share-x': 'Share on X',
  'blog-share-email': 'Share via email',
  'blog-share-linkedin': 'Share on LinkedIn',
  'blog-share-copy-link': 'Copy link',
  'blog-share-link-copied': 'Link copied',
  'blog-share-copy-error': 'Copy failed',
  'blog-updated': 'Updated:',
  '1-min-read': '1 min read',
  '5-min-read': '5 min read',
  'jump-to-section': 'JUMP TO SECTION',
};

const suiteConfig = {
  locales: { '': { ietf: 'en-US', tk: 'hah7vzn.css' } },
  miloLibs: '/libs',
  codeRoot: '/libs',
  placeholders,
};
setConfig(suiteConfig);
window.lana = { log: stub() };

const foundationMetadata = document.createElement('meta');
foundationMetadata.name = 'foundation';
foundationMetadata.content = 'c2';
before(() => document.head.append(foundationMetadata));
after(() => foundationMetadata.remove());

const FEDERAL_ICON = /\/federal\/assets\/icons\/svgs\/([a-z]+)\.svg$/;
// The real LinkedIn icon file carries a <title>, so its mock does too.
const iconSvg = (name) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 18" data-icon="${name}">${name === 'linkedin' ? '<title>LinkedIn</title>' : ''}<path d="M0 0h18v18H0z"/></svg>`;
const FEDERAL_LOGO = /\/federal\/assets\/svgs\/adobe\.svg$/;
const blogHeaderCss = await readFile({ path: '../../../../libs/forge/blocks/blog-header-c2/blog-header-c2.css' });
const sideNavigationCss = await readFile({ path: '../../../../libs/forge/blocks/blog-side-navigation-c2/blog-side-navigation-c2.css' });
// C2 pages load the C2 styles.css (S2A tokens, grid margins, nav height) instead of core styles.
const c2StylesCss = await readFile({ path: '../../../../libs/c2/styles/styles.css' });
const modalCss = await readFile({ path: '../../../../libs/c2/blocks/modal/modal.css' });
const blogTemplateCss = await readFile({ path: '../../../../libs/forge/templates/blog-article/blog-article.css' });

function buildProfile({
  name = 'Profile Name',
  title = 'Profile Title',
  company = 'Profile Company',
  picture = true,
  social = true,
  background = '#f5f5f5',
} = {}) {
  const image = picture ? '<div><div><picture>'
    + '<source srcset="./media_rachel.png?width=200 200w">'
    + '<img src="./media_rachel.png" alt="Rachel"></picture></div></div>' : '';
  const socialLinks = social ? '<a href="https://linkedin.com/in/profile">LinkedIn</a>' : '';
  return `<div class="blog-author">${image}`
    + `<div><div><h1>${name}</h1></div></div>`
    + `<div><div>${title}</div></div>`
    + '<div><div>Profile biography, not job metadata.</div></div>'
    + `<div><div>${socialLinks}</div></div>`
    + `<div><div>${background}</div></div>`
    + `<div><div>${company}</div></div></div>`;
}

const profileHtml = buildProfile();

function isProfileRequest(url) {
  return /\/(?:authors\/[^/]+|author)\.plain\.html$/.test(new URL(url, window.location.href).pathname);
}

function mockFetch({
  profileStatus = 200,
  profileReject = false,
  profileBodyReject = false,
  profileMarkup = profileHtml,
  placeholderRows = null,
} = {}) {
  return stub(window, 'fetch').callsFake((url) => {
    const icon = typeof url === 'string' && url.match(FEDERAL_ICON);
    if (icon) return Promise.resolve({ ok: true, text: () => Promise.resolve(iconSvg(icon[1])) });
    // The rows, or a promise of them, so a test can hold the sheet back.
    if (placeholderRows && String(url).endsWith('/placeholders.json')) {
      return Promise.resolve(placeholderRows)
        .then((rows) => ({ ok: true, json: () => Promise.resolve({ data: rows }) }));
    }
    if (isProfileRequest(url)) {
      if (profileReject) return Promise.reject(new Error('network down'));
      return Promise.resolve({
        ok: profileStatus === 200,
        status: profileStatus,
        text: () => (profileBodyReject
          ? Promise.reject(new Error('response body failed'))
          : Promise.resolve(profileMarkup)),
      });
    }
    return Promise.resolve({ ok: false, status: 404, text: () => Promise.resolve('') });
  });
}

let nextProfileId = 0;

function buildBlock({
  authors = 1,
  picture = false,
  link = true,
  summary = true,
  name = 'Rachel Thornton',
  title = 'Author Title',
  company = 'Company',
  metadata = true,
} = {}) {
  const main = document.createElement('main');
  const section = document.createElement('div');
  section.className = 'section';
  const block = document.createElement('div');
  block.className = 'blog-header-c2';
  block.innerHTML = '<div><div><h1>Title of the article</h1></div></div>';
  if (summary) block.insertAdjacentHTML('beforeend', '<div><div>Summary of the article</div></div>');
  nextProfileId += 1;
  const profilePath = `/blog/authors/rachel-thornton-${nextProfileId}`;
  for (let i = 0; i < authors; i += 1) {
    const label = name ?? new URL(profilePath, window.location.origin).href;
    const authorName = link ? `<a href="${profilePath}">${label}</a>` : label;
    const pic = picture ? '<p><picture><img src="/authored.png" alt="Authored"></picture></p>' : '';
    const details = metadata ? `<p>${title}</p><p>${company}</p>` : '';
    const row = `<div><div>${pic}<p>${authorName}</p>${details}</div></div>`;
    block.insertAdjacentHTML('beforeend', row);
  }
  section.append(block);
  section.insertAdjacentHTML('beforeend', `<p>${'word '.repeat(400)}</p>`);
  main.append(section);
  document.body.append(main);
  return { main, block, profilePath };
}

function setMetadata(name, content) {
  const meta = document.createElement('meta');
  meta.setAttribute(name.includes(':') ? 'property' : 'name', name);
  meta.content = content;
  meta.className = 'blog-header-test-metadata';
  document.head.append(meta);
}

async function cleanup() {
  await Promise.all(
    [...document.querySelectorAll('.dialog-modal')].map((dialog) => closeModal(dialog, false)),
  );
  document.querySelectorAll('main, .blog-header-test-trigger, .blog-header-test-metadata, .blog-progress-bar')
    .forEach((el) => el.remove());
  document.head.querySelectorAll('script[data-blog-schema]').forEach((el) => el.remove());
  window.lana.log.resetHistory();
}

describe('blog-header-c2 schema', () => {
  const production = 'https://business.adobe.com';
  let fetchStub;
  let canonical;

  function posting() {
    const script = document.head.querySelector('script[data-blog-schema="posting"]');
    return script ? JSON.parse(script.textContent) : null;
  }

  beforeEach(() => {
    canonical = document.createElement('link');
    canonical.rel = 'canonical';
    canonical.href = `${production}/blog/article?milolibs=preview#section`;
    canonical.className = 'blog-header-test-metadata';
    document.head.append(canonical);
    fetchStub = mockFetch();
  });

  afterEach(async () => {
    await cleanup();
    fetchStub.restore();
  });

  [1, 2, 3].forEach((count) => {
    it(`outputs profile-sourced authors for ${count} byline rows, limited to two`, async () => {
      const { block, profilePath } = buildBlock({ authors: count, picture: true });
      [...block.querySelectorAll('a')].forEach((link, index) => {
        link.href = `${profilePath}-${index}`;
        fetchStub.withArgs(`${link.href}.plain.html`).resolves({
          ok: true,
          text: async () => buildProfile({ name: `Author ${index}` }),
        });
      });
      await init(block);
      await waitFor(() => posting()?.author.length === Math.min(count, 2));
      expect(posting()['@context']).to.equal('https://schema.org');
      expect(posting()['@type']).to.equal('BlogPosting');
      expect(posting().headline).to.equal('Title of the article');
      expect(posting().url).to.equal(`${production}/blog/article`);
      expect(posting().author[0]).to.deep.equal({
        '@type': 'Person',
        name: 'Author 0',
        url: `${production}${profilePath}-0`,
        '@id': `${production}${profilePath}-0#person`,
        worksFor: { '@type': 'Organization', name: 'Adobe' },
        jobTitle: 'Profile Title',
        image: `${production}/blog/authors/media_rachel.png`,
        sameAs: ['https://linkedin.com/in/profile'],
        description: 'Profile biography, not job metadata.',
      });
      if (count > 1) {
        expect(posting().author[1].name).to.equal('Author 1');
        expect(posting().author[1]['@id']).to.equal(`${production}${profilePath}-1#person`);
        expect(posting().author[1]).not.to.have.property('description');
      }
      expect(fetchStub.getCalls().filter((call) => isProfileRequest(call.args[0])).length)
        .to.equal(Math.min(count, 2));
      expect(block.querySelectorAll('.blog-header-author').length).to.equal(count);
    });
  });

  it('uses plain profile HTML and matches the author page production Person identity', async () => {
    const { main, block, profilePath } = buildBlock({ picture: true });
    const authorUrl = `${production}${profilePath}`;
    const requestUrl = `${window.location.origin}${profilePath}.plain.html`;
    fetchStub.withArgs(requestUrl).resolves({
      ok: true,
      text: async () => profileHtml,
    });
    await init(block);
    await waitFor(() => posting()?.author.length === 1);
    expect(fetchStub.calledWith(requestUrl)).to.equal(true);
    expect(posting().author[0].url).to.equal(authorUrl);
    canonical.href = `${authorUrl}?preview=true#bio`;
    const wrapper = document.createElement('div');
    wrapper.innerHTML = profileHtml;
    main.append(wrapper);
    await initAuthor(wrapper.firstElementChild);
    const person = JSON.parse(document.head.querySelector('script[data-blog-schema="person"]')
      .textContent);
    expect(person['@id']).to.equal(posting().author[0]['@id']);
  });

  ['page', 'live'].forEach((suffix) => {
    it(`uses production identities for two authors linked on another aem.${suffix} branch`, async () => {
      const { block, profilePath } = buildBlock({ authors: 2, picture: true });
      const origin = `https://main--da-bacom-blog--adobecom.aem.${suffix}`;
      const paths = [profilePath, `${profilePath}-second`];
      paths.forEach((path, index) => {
        block.children[index + 2].querySelector('a').href = `${origin}${path}?preview=true#bio`;
        fetchStub.withArgs(`${origin}${path}.plain.html`).resolves({
          ok: true,
          text: async () => buildProfile({ name: `Author ${index}` }),
        });
      });
      await init(block);
      await waitFor(() => posting()?.author.length === 2);
      expect(posting().author.map((author) => author.url))
        .to.deep.equal(paths.map((path) => `${production}${path}`));
      expect(posting().author.map((author) => author['@id']))
        .to.deep.equal(paths.map((path) => `${production}${path}#person`));
      const requests = fetchStub.getCalls().filter((call) => call.args[0].includes(profilePath));
      expect(requests.map((call) => call.args[0]))
        .to.deep.equal(paths.map((path) => `${origin}${path}.plain.html`));
    });
  });

  [
    { label: 'HTTP error', response: { ok: false, status: 404 } },
    { label: 'missing profile block', response: { ok: true, text: async () => '<p>No profile</p>' } },
    { label: 'combined profile', response: { ok: true, text: async () => buildProfile({ name: 'Kay Sin and Danial Kafeel' }) } },
    { label: 'multiple profile blocks', response: { ok: true, text: async () => profileHtml + profileHtml } },
    { label: 'network failure', error: new Error('Network unavailable') },
    { label: 'missing author page' },
  ].forEach(({ label, response, error }) => {
    it(`preserves the remaining author and the byline after ${label}`, async () => {
      const { block, profilePath } = buildBlock({ authors: 2, picture: true });
      const first = block.children[2].querySelector('a');
      if (error) fetchStub.withArgs(`${first.href}.plain.html`).rejects(error);
      else if (response) fetchStub.withArgs(`${first.href}.plain.html`).resolves(response);
      else first.replaceWith(first.textContent);
      block.children[3].querySelector('a').href = `${profilePath}-second`;
      await init(block);
      await waitFor(() => posting()?.author.length === 2);
      expect(posting().author[0]).to.deep.equal({ '@type': 'Person', name: 'Rachel Thornton' });
      expect(posting().author[1].url).to.equal(`${production}${profilePath}-second`);
      expect(block.querySelectorAll('.blog-header-author').length).to.equal(2);
      if (response || error) expect(window.lana.log.called).to.equal(true);
    });
  });

  it('omits unauthored optional fields instead of using byline values', async () => {
    const { block, profilePath } = buildBlock({ picture: true });
    fetchStub.withArgs(`${window.location.origin}${profilePath}.plain.html`).resolves({
      ok: true,
      text: async () => '<div class="blog-author"><div><div>Author</div></div></div>',
    });
    await init(block);
    await waitFor(() => posting()?.author.length === 1);
    expect(posting().author[0]).to.deep.equal({
      '@type': 'Person',
      name: 'Author',
      url: `${production}${profilePath}`,
      '@id': `${production}${profilePath}#person`,
      worksFor: { '@type': 'Organization', name: 'Adobe' },
    });
  });

  it('outputs no duplicate Person when both rows reference the same author page', async () => {
    const { block } = buildBlock({ authors: 2, picture: true });
    await init(block);
    await waitFor(() => posting()?.author.length === 1);
    expect(fetchStub.getCalls().filter((call) => isProfileRequest(call.args[0])).length)
      .to.equal(1);
  });

  it('names the byline author in the schema when no author has an individual page', async () => {
    const { block } = buildBlock({ link: false });
    await init(block);
    await waitFor(() => posting() !== null);
    expect(posting().author).to.deep.equal([{ '@type': 'Person', name: 'Rachel Thornton' }]);
    expect(block.querySelector('h1')).to.exist;
    expect(block.querySelector('.blog-header-share')).to.exist;
  });

  it('keeps the linked author when the other author is a one-line name without a page', async () => {
    const { block, profilePath } = buildBlock({ authors: 2, picture: true });
    block.children[3].firstElementChild.innerHTML = 'Kay Sin';
    await init(block);
    await waitFor(() => posting()?.author.length === 2);
    expect(posting().author[0].url).to.equal(`${production}${profilePath}`);
    expect(posting().author[1]).to.deep.equal({ '@type': 'Person', name: 'Kay Sin' });
    const names = block.querySelectorAll('.blog-header-author-name');
    expect([...names].map((name) => [name.tagName, name.textContent]))
      .to.deep.equal([['A', 'Rachel Thornton'], ['SPAN', 'Kay Sin']]);
  });

  it('names a combined author as the byline shows it, without splitting the names', async () => {
    const combined = 'Kay Sin and Danial Kafeel';
    const { block, profilePath } = buildBlock({ name: combined, picture: true });
    fetchStub.withArgs(`${window.location.origin}${profilePath}.plain.html`).resolves({
      ok: true,
      text: async () => buildProfile({ name: combined }),
    });
    await init(block);
    await waitFor(() => posting() !== null);
    expect(posting().author).to.deep.equal([{ '@type': 'Person', name: combined }]);
    expect(window.lana.log.calledWithMatch(/combined author profile/)).to.equal(true);
  });

  [
    { label: 'the name its profile fills in', status: 200, name: 'Old Profile' },
    { label: 'nobody while it still shows its link', status: 404, name: null },
  ].forEach(({ label, status, name }) => {
    it(`names a byline that shows only a link as ${label}`, async () => {
      const { block, profilePath } = buildBlock({ name: null, picture: true });
      const href = `${window.location.origin}${profilePath}`;
      fetchStub.withArgs(`${href}.plain.html`).resolves({
        ok: status === 200,
        status,
        text: async () => '<p><picture><img src="./old.png" alt=""></picture></p><h1>Old Profile</h1>',
      });
      await init(block);
      await waitFor(() => posting() !== null);
      expect(block.querySelector('.blog-header-author-name').textContent).to.equal(name ?? href);
      expect(posting().author).to.deep.equal(name ? [{ '@type': 'Person', name }] : []);
    });
  });
});

describe('blog-header-c2 reading time', () => {
  let main;
  let originalLocale;

  beforeEach(() => {
    main = document.createElement('main');
    originalLocale = getConfig().locale;
  });

  afterEach(() => {
    getConfig().locale = originalLocale;
  });

  it('returns zero for empty or whitespace-only content', () => {
    expect(getReadingTime(main)).to.equal(0);
    main.textContent = ' \n\t ';
    expect(getReadingTime(main)).to.equal(0);
  });

  it('rounds up at the 200-word boundary', () => {
    main.textContent = 'word '.repeat(199);
    expect(getReadingTime(main)).to.equal(1);
    main.textContent = 'word '.repeat(200);
    expect(getReadingTime(main)).to.equal(1);
    main.textContent = 'word '.repeat(201);
    expect(getReadingTime(main)).to.equal(2);
  });

  it('counts headings, lists, and authored table cells without requiring whitespace', () => {
    main.innerHTML = '<h2>Heading</h2><p>Paragraph</p><ul><li>List</li></ul>'
      + '<div class="table"><div><div>Cell</div><div>Cell</div></div></div>'
      + `<p>${'word '.repeat(196)}</p>`;
    expect(getReadingTime(main)).to.equal(2);
  });

  it('preserves words split across inline markup and separates line breaks', () => {
    main.innerHTML = '<p>auto<strong>mation</strong> <a href="/">link</a><br>next '
      + `${'word '.repeat(197)}</p>`;
    expect(getReadingTime(main)).to.equal(1);
  });

  it('excludes header details, authoring metadata, and non-readable content', () => {
    const excluded = 'word '.repeat(200);
    main.innerHTML = `<div class="blog-header-c2">${excluded}</div>`
      + `<div class="section-metadata">${excluded}</div>`
      + `<div class="card-metadata">${excluded}</div>`
      + `<div class="reading-time">${excluded}</div>`
      + `<script type="application/json">${excluded}</script><style>${excluded}</style>`
      + `<template>${excluded}</template><nav>${excluded}</nav>`
      + `<p hidden>${excluded}</p><p aria-hidden="true">${excluded}</p><p>Article</p>`;
    const original = main.innerHTML;
    expect(getReadingTime(main)).to.equal(1);
    expect(main.innerHTML).to.equal(original);
  });

  it('counts the article only, not the jump list, related content, cards or tag CTA beside it', () => {
    const article = `<div><h2>Article</h2><p>${'word '.repeat(150)}</p></div>`;
    main.innerHTML = article;
    expect(getReadingTime(main)).to.equal(1);
    const block = (name) => `<div class="${name}"><div><div>${'beside '.repeat(300)}</div></div></div>`;
    main.innerHTML = `<div>${block('blog-header-c2')}${block('blog-side-navigation-c2')}`
      + `${block('blog-related-content-c2')}</div>${article}`
      + `<div><p>More</p>${block('blog-related-content-card')}${block('blog-tag-cta')}</div>`;
    expect(getReadingTime(main)).to.equal(1);
  });

  [
    ['a blog-layout-end section', '<div class="section blog-layout-end"><p>{after}</p></div>'],
    ['an undecorated "Blog layout end" style row', '<div><div class="section-metadata"><div>'
      + '<div>Style</div><div>Blog layout end</div></div></div><p>{after}</p></div>'],
    ['the footer promo', '<div class="section" data-footer-promo><p>{after}</p></div>'],
  ].forEach(([name, end]) => {
    it(`stops counting at ${name}`, () => {
      const after = 'after '.repeat(300);
      main.innerHTML = `<div><p>${'word '.repeat(150)}</p></div>${end.replace('{after}', after)}`
        + `<div><p>${after}</p></div>`;
      expect(getReadingTime(main)).to.equal(1);
    });
  });

  [
    ['ja-JP', '\u732b\u3002'],
    ['zh-CN', '\u732b\u3002'],
    ['zh-TW', '\u8c93\u3002'],
    ['th', '\u0e41\u0e21\u0e27'],
  ].forEach(([ietf, word]) => {
    it(`counts ${ietf} words, which have no spaces between them`, () => {
      getConfig().locale = { ...originalLocale, ietf };
      main.innerHTML = `<p>${word.repeat(200)}</p>`;
      expect(getReadingTime(main)).to.equal(1);
      main.innerHTML = `<p>${word.repeat(201)}</p>`;
      expect(getReadingTime(main)).to.equal(2);
    });
  });

  it('counts English words on a Japanese page by spaces', () => {
    getConfig().locale = { ...originalLocale, ietf: 'ja-JP' };
    main.textContent = 'word '.repeat(201);
    expect(getReadingTime(main)).to.equal(2);
  });
});

describe('blog-header-c2 decoration', () => {
  let fetchStub;

  afterEach(async () => {
    await cleanup();
    fetchStub?.restore();
  });

  it('builds the eyebrow, title, summary, authors, and share button', async () => {
    fetchStub = mockFetch();
    const { main, block } = buildBlock();
    const readingTime = await init(block);
    expect(readingTime).to.equal(getReadingTime(main));
    expect(block.querySelector('.blog-header-eyebrow-end').textContent).to.equal('2 min read');
    expect(block.querySelector('.blog-header-title h1')).to.exist;
    expect(block.querySelector('.blog-header-title h1').classList.contains('heading-2')).to.equal(true);
    expect(block.querySelector('.blog-header-summary')).to.exist;
    expect(block.querySelector('.blog-header-summary p').classList.contains('body-lg')).to.equal(true);
    const share = block.querySelector('.blog-header-share');
    expect(share.getAttribute('aria-haspopup')).to.equal('dialog');
    expect(share.textContent).to.contain('Share');
    await waitFor(() => share.querySelector('svg'));
    expect(share.querySelector('svg').dataset.icon).to.equal('share');
    expect(share.querySelector('svg').getAttribute('aria-hidden')).to.equal('true');
    expect(share.querySelector('svg').getAttribute('focusable')).to.equal('false');
    expect(block.querySelectorAll('.blog-header-author').length).to.equal(1);
  });

  [
    { metadata: 'eyebrow-start', selector: '.blog-header-eyebrow-start' },
    { metadata: 'eyebrow-end', selector: '.blog-header-eyebrow-end' },
    { metadata: 'publication-date', selector: '.blog-header-eyebrow-start' },
  ].forEach(({ metadata, selector }) => {
    it(`renders ${metadata} as text rather than HTML`, async () => {
      fetchStub = mockFetch();
      const value = '<img src=x onerror="void 0"> & Article';
      setMetadata(metadata, value);
      const { block } = buildBlock();
      await init(block);
      const text = block.querySelector(selector);
      expect(text.textContent).to.equal(value);
      // Only the element that isolates the text's direction, never an element from the value.
      expect([...text.querySelectorAll('*')].map((el) => el.localName)).to.deep.equal(['bdi']);
    });
  });

  it('prints an authored eyebrow start exactly as authored', async () => {
    fetchStub = mockFetch();
    setMetadata('eyebrow-start', 'October 28, 2026');
    setMetadata('updated-date', '2026-10-30');
    const { block } = buildBlock();
    await init(block);
    expect(block.querySelector('.blog-header-eyebrow-start').textContent)
      .to.equal('October 28, 2026');
  });

  it('prints only the publication date when there is no updated date', async () => {
    fetchStub = mockFetch();
    setMetadata('publication-date', '2026-10-01');
    const { block } = buildBlock();
    await init(block);
    expect(block.querySelector('.blog-header-eyebrow-start').textContent)
      .to.equal('10/01/2026');
  });

  [['07-17-2023', '07/17/2023'], ['2023/07/17', '07/17/2023'], ['July 17, 2023', 'July 17, 2023'],
    ['7/22/2022', '07/22/2022'], ['2026', '2026'], ['13-01-2024', '13-01-2024'],
    ['someday', 'someday']].forEach(([authored, shown]) => {
    it(`reads the authored date ${authored} as that calendar day`, async () => {
      fetchStub = mockFetch();
      setMetadata('publication-date', authored);
      const { block } = buildBlock();
      await init(block);
      expect(block.querySelector('.blog-header-eyebrow-start').textContent).to.equal(shown);
    });
  });

  it('labels the updated date in brackets after the publication date', async () => {
    fetchStub = mockFetch();
    setMetadata('publication-date', '2026-10-01');
    setMetadata('updated-date', '2026-10-28');
    const { block } = buildBlock();
    await init(block);
    expect(block.querySelector('.blog-header-eyebrow-start').textContent)
      .to.equal('10/01/2026 [Updated: 10/28/2026]');
  });

  it('puts each date in a time element that carries the ISO day', async () => {
    fetchStub = mockFetch();
    setMetadata('publication-date', '07-17-2023');
    setMetadata('updated-date', '2026-11-02');
    const { block } = buildBlock();
    await init(block);
    const start = block.querySelector('.blog-header-eyebrow-start');
    const times = [...start.querySelectorAll('time')];
    expect(times.map((time) => [time.getAttribute('datetime'), time.textContent]))
      .to.deep.equal([['2023-07-17', '07/17/2023'], ['2026-11-02', '11/02/2026']]);
    expect(start.textContent).to.equal('07/17/2023 [Updated: 11/02/2026]');
  });

  it('shows the dates month first on a page in another locale', async () => {
    fetchStub = mockFetch();
    const ietf = stub(getConfig().locale, 'ietf').value('de-DE');
    try {
      setMetadata('publication-date', '07-17-2023');
      setMetadata('updated-date', '2026-11-02');
      const { block } = buildBlock();
      await init(block);
      expect(block.querySelector('.blog-header-eyebrow-start').textContent)
        .to.equal('07/17/2023 [Updated: 11/02/2026]');
    } finally {
      ietf.restore();
    }
  });

  it('replaces only the number in a multi-digit reading time placeholder', async () => {
    fetchStub = mockFetch();
    const label = stub(getConfig().placeholders, '5-min-read').value('15 Min. Lesezeit');
    try {
      const { block } = buildBlock();
      await init(block);
      const end = block.querySelector('.blog-header-eyebrow-end');
      await waitFor(() => end.textContent === '2 Min. Lesezeit');
    } finally {
      label.restore();
    }
  });

  it('uses the localized updated label', async () => {
    fetchStub = mockFetch();
    const updatedLabel = stub(getConfig().placeholders, 'blog-updated').value('Mis a jour :');
    try {
      setMetadata('publication-date', '2026-10-01');
      setMetadata('updated-date', '2026-10-28');
      const { block } = buildBlock();
      await init(block);
      const start = block.querySelector('.blog-header-eyebrow-start');
      await waitFor(() => start.textContent === '10/01/2026 [Mis a jour : 10/28/2026]');
    } finally {
      updatedLabel.restore();
    }
  });

  // A fresh content root per test, so the placeholders cache never serves an earlier sheet.
  async function initWithPlaceholderSheet(rows, id) {
    fetchStub = mockFetch({ placeholderRows: rows });
    const { locale, placeholders: configured } = getConfig();
    const stubs = [
      stub(configured, 'blog-updated').value(undefined),
      stub(locale, 'contentRoot').value(`${window.location.origin}/updated-label-${id}`),
    ];
    try {
      setMetadata('publication-date', '2026-10-01');
      setMetadata('updated-date', '2026-10-28');
      const { block } = buildBlock();
      await init(block);
      // The header asked first, so its swap has run by the time this answer arrives.
      const raw = await replaceKey('blog-updated', getConfig());
      return {
        text: block.querySelector('.blog-header-eyebrow-start').textContent,
        raw,
        sheetFetched: fetchStub.getCalls()
          .some(({ args }) => String(args[0]).endsWith(`/updated-label-${id}/placeholders.json`)),
      };
    } finally {
      stubs.forEach((s) => s.restore());
    }
  }

  it('labels the updated date "Updated:" when no placeholder sheet has the row', async () => {
    const rows = [{ key: 'blog-share', value: 'Share' }];
    const { text, raw, sheetFetched } = await initWithPlaceholderSheet(rows, 'missing');
    expect(sheetFetched).to.be.true;
    expect(raw).to.equal('blog updated');
    expect(text).to.equal('10/01/2026 [Updated: 10/28/2026]');
  });

  it('uses the placeholder sheet value for the updated label once the row exists', async () => {
    const rows = [{ key: 'blog-updated', value: 'Last updated:' }];
    const { text, sheetFetched } = await initWithPlaceholderSheet(rows, 'present');
    expect(sheetFetched).to.be.true;
    expect(text).to.equal('10/01/2026 [Last updated: 10/28/2026]');
  });

  it('paints in English before the placeholder sheet answers, then swaps its text into the same nodes', async () => {
    let answer;
    fetchStub = mockFetch({ placeholderRows: new Promise((resolve) => { answer = resolve; }) });
    const { locale, placeholders: configured } = getConfig();
    const stubs = [
      ...['blog-updated', '5-min-read', 'blog-share'].map((key) => stub(configured, key).value(undefined)),
      stub(locale, 'contentRoot').value(`${window.location.origin}/first-paint`),
    ];
    try {
      setMetadata('publication-date', '2026-10-01');
      setMetadata('updated-date', '2026-10-28');
      const { block } = buildBlock();
      // The sheet stays pending until answer() runs: init resolving proves it does not wait.
      await Promise.race([init(block), new Promise((resolve, reject) => {
        setTimeout(() => reject(new Error('init waited for placeholders.json')), 1000);
      })]);
      const sheetUrls = fetchStub.getCalls().map(({ args }) => String(args[0]));
      expect(sheetUrls.some((url) => url.endsWith('/first-paint/placeholders.json'))).to.be.true;
      const eyebrow = block.querySelector('.blog-header-eyebrow');
      const byline = block.querySelector('.blog-header-byline');
      const [start, end] = eyebrow.children;
      const share = byline.querySelector('.blog-header-share');
      const label = share.firstChild;
      expect([start.textContent, end.textContent, label.textContent])
        .to.deep.equal(['10/01/2026 [Updated: 10/28/2026]', '2 min read', 'Share']);
      expect(share.querySelector('.icon')).to.exist;
      const startNodes = [...start.childNodes];

      answer([
        { key: 'blog-updated', value: 'Aktualisiert:' },
        { key: '5-min-read', value: '5 Min. Lesezeit' },
        { key: 'blog-share', value: 'Teilen' },
      ]);
      await waitFor(() => label.textContent === 'Teilen' && end.textContent === '2 Min. Lesezeit'
        && start.textContent === '10/01/2026 [Aktualisiert: 10/28/2026]');
      expect(block.querySelector('.blog-header-eyebrow')).to.equal(eyebrow);
      expect([...eyebrow.children]).to.deep.equal([start, end]);
      expect([...start.childNodes]).to.deep.equal(startNodes);
      expect(block.querySelector('.blog-header-byline')).to.equal(byline);
      expect(share.firstChild).to.equal(label);
      expect(share.querySelector('.icon')).to.exist;
    } finally {
      stubs.forEach((s) => s.restore());
    }
  });

  it('keeps the English text when the placeholder sheet has no row for it', async () => {
    fetchStub = mockFetch({ placeholderRows: [{ key: 'blog-share-post', value: 'Share post' }] });
    const { locale, placeholders: configured } = getConfig();
    const stubs = [
      ...['blog-updated', '5-min-read', 'blog-share'].map((key) => stub(configured, key).value(undefined)),
      stub(locale, 'contentRoot').value(`${window.location.origin}/no-rows`),
    ];
    try {
      setMetadata('updated-date', '2026-10-28');
      const { block } = buildBlock();
      await init(block);
      expect(await replaceKey('blog-share', getConfig())).to.equal('blog share');
      expect(block.querySelector('.blog-header-eyebrow').textContent)
        .to.equal('[Updated: 10/28/2026]2 min read');
      expect(block.querySelector('.blog-header-share').textContent).to.equal('Share');
    } finally {
      stubs.forEach((s) => s.restore());
    }
  });

  it('does not render the eyebrow start without eyebrow start text or dates', async () => {
    fetchStub = mockFetch();
    const { block } = buildBlock();
    await init(block);
    expect(block.querySelector('.blog-header-eyebrow-start')).not.to.exist;
  });

  it('renders share labels as text rather than HTML', async () => {
    fetchStub = mockFetch();
    const value = '<img src=x onerror="void 0"> & Share';
    const buttonLabel = stub(getConfig().placeholders, 'blog-share').value(value);
    const headingLabel = stub(getConfig().placeholders, 'blog-share-post').value(value);
    try {
      const { block } = buildBlock();
      await init(block);
      const button = block.querySelector('.blog-header-share');
      await waitFor(() => button.firstChild.textContent === value);
      expect(button.querySelector('img')).not.to.exist;
      await waitFor(() => button.querySelector('svg'));
      const dialog = await openShareModal(button);
      const heading = dialog.querySelector('.blog-share-heading');
      expect(heading.textContent).to.equal(value);
      expect(heading.children.length).to.equal(0);
    } finally {
      buttonLabel.restore();
      headingLabel.restore();
    }
  });

  it('automatically loads section navigation after article decoration without duplicating it', async () => {
    fetchStub = mockFetch();
    const { main, block } = buildBlock();
    await init(block);
    expect(main.querySelector('.blog-side-navigation-c2')).not.to.exist;
    main.insertAdjacentHTML('beforeend', '<div class="section"><div class="content">'
      + '<h2>First section</h2><h2>Second section</h2></div></div>');
    document.dispatchEvent(new Event(MILO_EVENTS.DEFERRED));
    await waitFor(() => main.querySelector('.blog-side-navigation-c2 a'));
    const navigation = main.querySelector('.blog-side-navigation-c2');
    expect([...navigation.querySelectorAll('a')].map((link) => link.getAttribute('href')))
      .to.deep.equal(['#first-section', '#second-section']);
    expect(navigation.querySelector('nav').getAttribute('aria-label')).to.equal('JUMP TO SECTION');
    document.dispatchEvent(new Event(MILO_EVENTS.DEFERRED));
    expect(main.querySelectorAll('.blog-side-navigation-c2').length).to.equal(1);
  });

  it('builds the article layout before pending sections reveal', async () => {
    fetchStub = mockFetch();
    setMetadata('foundation', 'c2');
    const { main, block } = buildBlock();
    main.insertAdjacentHTML('beforeend', '<div class="section" data-status="pending">'
      + '<h2>First section</h2><h2>Second section</h2></div>');
    const articleSection = main.lastElementChild;
    await init(block);
    await waitFor(() => articleSection.classList.contains('blog-article-start'));
    const navigation = main.querySelector('.blog-side-navigation-c2');
    expect(navigation.classList.contains('is-pending')).to.equal(true);
    articleSection.innerHTML = '<div class="content"><h2>First section</h2><h2>Second section</h2></div>';
    delete articleSection.dataset.status;
    document.dispatchEvent(new Event(MILO_EVENTS.DEFERRED));
    await waitFor(() => navigation.querySelector('nav a'));
    expect(main.querySelectorAll('.blog-side-navigation-c2').length).to.equal(1);
    expect(navigation.classList.contains('is-pending')).to.equal(false);
    expect(navigation.closest('.section')).to.equal(main.firstElementChild);
    expect(navigation.previousElementSibling).to.equal(block);
    expect(articleSection.parentElement).to.equal(main);
    expect(articleSection.classList.contains('blog-article-end')).to.equal(true);
  });

  describe('template stylesheet', () => {
    const templates = '/test/forge/blocks/blog-header-c2/mocks/slow-template';
    const templateCss = 'templates/blog-article/blog-article.css';
    const stylesheet = () => document.head.querySelector(`link[href$="/${templateCss}"]`);

    function buildPendingArticle() {
      setMetadata('template', 'blog-article');
      const { main, block } = buildBlock();
      block.classList.add('no-side-nav');
      main.insertAdjacentHTML('beforeend', '<div class="section" data-status="pending"><h2>First section</h2></div>');
      return block;
    }

    let miloLibs;
    let style;
    let originalViewport;

    beforeEach(() => {
      ({ miloLibs } = getConfig());
      originalViewport = { width: window.innerWidth, height: window.innerHeight };
    });

    afterEach(async () => {
      window.slowTemplate?.release();
      getConfig().miloLibs = miloLibs;
      stylesheet()?.remove();
      style?.remove();
      style = undefined;
      document.body.classList.remove('blog-article');
      delete window.slowTemplate;
      await setViewport(originalViewport);
    });

    it('shows the header at once and holds the article for the template with parallel sections', async () => {
      fetchStub = mockFetch();
      setMetadata('parallel-sections', '3');
      await setViewport({ width: 1440, height: 900 });
      style = document.createElement('style');
      style.textContent = blogHeaderCss;
      document.head.append(style);
      let started;
      let release;
      const moduleStarted = new Promise((resolve) => { started = resolve; });
      const loaded = new Promise((resolve) => { release = resolve; });
      window.slowTemplate = { started, loaded, release };
      getConfig().miloLibs = templates;
      const block = buildPendingArticle();
      const headerSection = block.closest('.section');
      const article = block.closest('main').lastElementChild;
      // The header doesn't wait for the template, which stays held until release().
      await init(block);
      await moduleStarted;
      expect(stylesheet().getAttribute('href')).to.equal(`${templates}/forge/${templateCss}`);
      delete article.dataset.status;
      expect(getComputedStyle(headerSection).display).to.not.equal('none');
      expect(getComputedStyle(article).display).to.equal('none');
      release();
      await waitFor(() => getComputedStyle(article).display !== 'none');
      expect(document.body.classList.contains('blog-article')).to.equal(true);
    });

    it('leaves the template to milo when sections load one at a time', async () => {
      fetchStub = mockFetch();
      await init(buildPendingArticle());
      expect(stylesheet()).to.equal(null);
      expect(document.body.classList.contains('blog-article')).to.equal(false);
    });

    it('leaves the template to milo below 1024px, where the article has no rail to wait for', async () => {
      fetchStub = mockFetch();
      setMetadata('parallel-sections', '3');
      await setViewport({ width: 1023, height: 900 });
      getConfig().miloLibs = templates;
      const block = buildPendingArticle();
      await init(block);
      expect(stylesheet()?.getAttribute('href') ?? 'not loaded').to.equal('not loaded');
      expect(block.closest('main').classList.contains('blog-template-pending')).to.equal(false);
    });
  });

  describe('article start preload', () => {
    let linksBefore;
    let mep;
    let externalLibs;
    let resourceEntries;
    const preloads = () => [...document.head.querySelectorAll('link')]
      .filter((link) => !linksBefore.includes(link) && link.rel.endsWith('preload'));
    const described = () => preloads()
      .map((link) => `${link.rel} ${link.as || link.crossOrigin} ${link.getAttribute('href')}`);
    const fromMilo = (...blocks) => blocks.flatMap(([folder, name]) => [
      `modulepreload anonymous /libs/${folder}/blocks/${name}/${name}.js`,
      `preload style /libs/${folder}/blocks/${name}/${name}.css`,
    ]);

    // The header with the sections milo hasn't shown yet, one string of blocks per section.
    function buildArticle(...sections) {
      const { main, block } = buildBlock();
      block.classList.add('no-side-nav');
      sections.forEach((blocks) => main.insertAdjacentHTML('beforeend', `<div class="section" data-status="pending">${blocks}</div>`));
      return block;
    }

    beforeEach(() => {
      linksBefore = [...document.head.querySelectorAll('link')];
      ({ mep, externalLibs } = getConfig());
      // Milo skips a module the page already fetched, and these tests fetch the same blocks.
      resourceEntries = stub(performance, 'getEntriesByName').returns([]);
    });

    afterEach(() => {
      resourceEntries.restore();
      Object.assign(getConfig(), { mep, externalLibs });
      preloads().forEach((link) => link.remove());
    });

    it('fetches the C2 and Forge blocks down to the AI summary while the header loads', async () => {
      fetchStub = mockFetch();
      await init(buildArticle(
        '<div class="quote"></div>',
        '<div class="blog-ai-summary"></div><div class="blog-related-content-c2"></div>'
          + '<div class="figure-c2 hide-block"></div><div class="dx-blog-article-feed"></div>',
        '<div class="faq"></div>',
      ));
      expect(described()).to.have.members([['c2', 'quote'], ['forge', 'blog-ai-summary'], ['forge', 'blog-related-content-c2']]
        .flatMap(([folder, name]) => [
          `modulepreload anonymous /libs/${folder}/blocks/${name}/${name}.js`,
          `preload style /libs/${folder}/blocks/${name}/${name}.css`,
        ]));
    });

    it('fetches any C2 block milo knows, never a C1 block it refuses on C2 pages', async () => {
      fetchStub = mockFetch();
      await init(buildArticle('<div class="aside-c2"></div><div class="marketo"></div><div class="blog-ai-summary"></div>'));
      expect(described()).to.have.members(fromMilo(['c2', 'aside-c2'], ['forge', 'blog-ai-summary']));
    });

    it('fetches a block from the externalLibs base milo loads it from', async () => {
      fetchStub = mockFetch();
      getConfig().externalLibs = [{ base: '/ext', blocks: ['ext-feed'] }];
      await init(buildArticle('<div class="ext-feed"></div><div class="blog-ai-summary"></div>'));
      expect(described()).to.have.members([
        'modulepreload anonymous /ext/blocks/ext-feed/ext-feed.js',
        'preload style /ext/blocks/ext-feed/ext-feed.css',
        ...fromMilo(['forge', 'blog-ai-summary']),
      ]);
    });

    it('fetches a block from the path MEP swaps in', async () => {
      fetchStub = mockFetch();
      const swapped = `${window.location.origin}/libs/forge/blocks/blog-ai-summary`;
      getConfig().mep = { ...mep, blocks: { 'blog-ai-summary': swapped } };
      await init(buildArticle('<div class="blog-ai-summary"></div>'));
      expect(described()).to.have.members([
        `modulepreload anonymous ${swapped}/blog-ai-summary.js`,
        `preload style ${swapped}/blog-ai-summary.css`,
      ]);
    });

    it('fetches nothing early when the AI summary is further down the article', async () => {
      fetchStub = mockFetch();
      await init(buildArticle('<div class="quote"></div>', '<div class="faq"></div>', '<div class="blog-ai-summary"></div>'));
      expect(described()).to.deep.equal([]);
    });
  });

  it('adds no side navigation when no-side-nav is authored', async () => {
    fetchStub = mockFetch();
    setMetadata('foundation', 'c2');
    const { main, block } = buildBlock();
    block.classList.add('no-side-nav');
    main.insertAdjacentHTML('beforeend', '<div class="section" data-status="pending">'
      + '<h2>First section</h2><h2>Second section</h2></div>');
    const articleSection = main.lastElementChild;
    await init(block);
    expect(main.querySelectorAll('.blog-side-navigation-c2').length).to.equal(0);
    articleSection.innerHTML = '<div class="content"><h2>First section</h2><h2>Second section</h2></div>';
    delete articleSection.dataset.status;
    document.dispatchEvent(new Event(MILO_EVENTS.DEFERRED));
    await new Promise((resolve) => { setTimeout(resolve, 50); });
    expect(main.querySelectorAll('.blog-side-navigation-c2').length).to.equal(0);
    expect(articleSection.classList.contains('blog-article-section')).to.equal(false);
  });

  it('does not duplicate an existing side navigation or initialize a removed header', async () => {
    fetchStub = mockFetch();
    const { main, block } = buildBlock();
    await init(block);
    main.insertAdjacentHTML('beforeend', '<div class="blog-side-navigation-c2"></div>');
    document.dispatchEvent(new Event(MILO_EVENTS.DEFERRED));
    expect(main.querySelectorAll('.blog-side-navigation-c2').length).to.equal(1);
    const detached = buildBlock();
    await init(detached.block);
    detached.main.remove();
    document.dispatchEvent(new Event(MILO_EVENTS.DEFERRED));
    expect(detached.main.querySelector('.blog-side-navigation-c2')).not.to.exist;
  });

  it('preserves inline summary nodes without cloning them', async () => {
    fetchStub = mockFetch();
    const { block } = buildBlock({ link: false });
    const cell = block.children[1].firstElementChild;
    cell.innerHTML = 'Summary with <strong>emphasis</strong> and <a href="/details">a link</a>.';
    const link = cell.querySelector('a');
    const strong = cell.querySelector('strong');
    await init(block);
    const summary = block.querySelector('.blog-header-summary p');
    expect(summary.querySelector('a')).to.equal(link);
    expect(summary.querySelector('strong')).to.equal(strong);
  });

  it('keeps an authored summary paragraph without nesting paragraphs', async () => {
    fetchStub = mockFetch();
    const { block } = buildBlock({ link: false });
    const cell = block.children[1].firstElementChild;
    cell.innerHTML = '<p>Summary with <strong>emphasis</strong>.</p>';
    const paragraph = cell.firstElementChild;
    await init(block);
    expect(block.querySelector('.blog-header-summary p')).to.equal(paragraph);
    expect(block.querySelectorAll('.blog-header-summary p p').length).to.equal(0);
  });

  it('handles a title-only block without a summary row', async () => {
    fetchStub = mockFetch();
    const { block } = buildBlock({ authors: 0, summary: false });
    await init(block);
    expect(block.querySelector('.blog-header-title h1')).to.exist;
    expect(block.querySelectorAll('.blog-header-summary').length).to.equal(0);
    expect(block.querySelector('.blog-header-share')).to.exist;
  });

  it('drops an empty summary row and keeps the authors', async () => {
    fetchStub = mockFetch();
    const { block } = buildBlock({ link: false });
    block.children[1].firstElementChild.innerHTML = '<p> </p>';
    await init(block);
    expect(block.querySelectorAll('.blog-header-summary').length).to.equal(0);
    const content = block.querySelector('.blog-header-content');
    expect([...content.children].map((row) => row.classList.contains('blog-header-title')))
      .to.deep.equal([true]);
    expect(content.nextElementSibling.classList.contains('blog-header-byline')).to.equal(true);
    expect(block.querySelector('.blog-header-author-name').textContent).to.equal('Rachel Thornton');
  });

  it('fetches the author profile picture and resolves relative urls', async () => {
    fetchStub = mockFetch();
    const { block } = buildBlock();
    await init(block);
    await waitFor(() => block.querySelector('.blog-header-author-avatar img[src*="media_rachel"]'));
    const img = block.querySelector('.blog-header-author-avatar img');
    expect(img.getAttribute('src')).to.contain(`${window.location.origin}/blog/authors/media_rachel.png`);
    const source = block.querySelector('.blog-header-author-avatar source');
    expect(source.getAttribute('srcset')).to.contain(`${window.location.origin}/blog/authors/media_rachel.png`);
    expect(block.querySelector('.blog-header-author-name').textContent).to.equal('Rachel Thornton');
    expect(block.querySelector('.blog-header-author-meta').textContent).to.equal('Author Title | Company');
    expect(block.querySelector('.blog-header-author-name').classList.contains('label')).to.be.true;
    expect(block.querySelector('.blog-header-author-meta').classList.contains('body-md')).to.be.true;
  });

  it('keeps an authored picture while fetching the profile for schema', async () => {
    fetchStub = mockFetch();
    const { block } = buildBlock({ picture: true });
    await init(block);
    expect(block.querySelector('.blog-header-author-avatar img').getAttribute('src')).to.equal('/authored.png');
    expect(fetchStub.getCalls().some((c) => isProfileRequest(c.args[0]))).to.equal(true);
  });

  [
    { link: true, enabled: true, tag: 'A' },
    { link: true, enabled: false, tag: 'SPAN' },
    { link: false, enabled: true, tag: 'SPAN' },
  ].forEach(({ link, enabled, tag }) => {
    it(`renders authored names as text with link=${link} and enabled=${enabled}`, async () => {
      fetchStub = mockFetch();
      if (!enabled) setMetadata('article-author-link', 'off');
      const { block } = buildBlock({ link, picture: true });
      const name = '<img src=x onerror="void 0"> & Author';
      const cell = block.children[2].firstElementChild;
      (cell.querySelector('a') || cell.querySelector('p:not(:has(picture))')).textContent = name;
      await init(block);
      const authorName = block.querySelector('.blog-header-author-name');
      expect(authorName.tagName).to.equal(tag);
      expect(authorName.textContent).to.equal(name);
      expect(authorName.children.length).to.equal(0);
    });
  });

  [
    { markup: 'Rachel Thornton', avatar: FEDERAL_LOGO },
    { markup: '<strong>Rachel</strong> Thornton', avatar: FEDERAL_LOGO },
    { markup: '<picture><img src="/authored.png" alt=""></picture>Rachel Thornton', avatar: /^\/authored\.png$/ },
  ].forEach(({ markup, avatar }) => {
    it(`renders a one-line author name as plain text from ${markup}`, async () => {
      fetchStub = mockFetch();
      const { block } = buildBlock({ link: false, metadata: false });
      block.children[2].firstElementChild.innerHTML = markup;
      await init(block);
      const authorName = block.querySelector('.blog-header-author-name');
      expect(authorName.tagName).to.equal('SPAN');
      expect(authorName.textContent).to.equal('Rachel Thornton');
      expect(block.querySelector('.blog-header-author-avatar img').getAttribute('src')).to.match(avatar);
      expect(block.querySelectorAll('.blog-header-authors a, .blog-header-authors [tabindex]').length)
        .to.equal(0);
      expect(fetchStub.getCalls().some((c) => isProfileRequest(c.args[0]))).to.equal(false);
    });
  });

  it('renders names fetched from author profiles as text', async () => {
    fetchStub = mockFetch({ profileMarkup: buildProfile({ name: '&lt;img src=x onerror="void 0"&gt; &amp; Author' }) });
    const { block } = buildBlock({ name: null });
    await init(block);
    await waitFor(() => block.querySelector('.blog-header-author-name').textContent
      === '<img src=x onerror="void 0"> & Author');
    const authorName = block.querySelector('.blog-header-author-name');
    expect(authorName.tagName).to.equal('A');
    expect(authorName.children.length).to.equal(0);
  });

  [
    // eslint-disable-next-line no-script-url -- payload must prove script URLs are rejected
    'javascript:void(0)',
    ' \tJaVa\nScRiPt:void(0)',
    'data:text/html,test',
    'vbscript:msgbox(1)',
    'file:///author.html',
    'https://[invalid',
  ].forEach((href) => {
    it(`rejects an unsafe or invalid author URL ${JSON.stringify(href)}`, async () => {
      fetchStub = mockFetch();
      const { block } = buildBlock({ metadata: false });
      block.querySelector('a').setAttribute('href', href);
      await init(block);
      const authorName = block.querySelector('.blog-header-author-name');
      expect(authorName.tagName).to.equal('SPAN');
      expect(authorName.textContent).to.equal('Rachel Thornton');
      expect(authorName.hasAttribute('href')).to.equal(false);
      expect(fetchStub.getCalls().some((c) => isProfileRequest(c.args[0]))).to.equal(false);
      expect(window.lana.log.calledOnce).to.equal(true);
      expect(window.lana.log.firstCall.args[0]).to.contain('author profile URL');
    });
  });

  ['https://example.com/author', 'http://example.com/author', '//example.com/author']
    .forEach((href) => {
      it(`preserves an HTTP(S) author URL ${href}`, async () => {
        fetchStub = mockFetch();
        const { block } = buildBlock({ picture: true });
        block.querySelector('a').setAttribute('href', href);
        await init(block);
        expect(block.querySelector('a.blog-header-author-name').getAttribute('href')).to.equal(href);
        expect(window.lana.log.called).to.equal(false);
      });
    });

  it('fills title and company for a linked name without replacing the authored name', async () => {
    fetchStub = mockFetch();
    const { block } = buildBlock({ metadata: false });
    await init(block);
    await waitFor(() => block.querySelector('.blog-header-author-meta'));
    expect(block.querySelector('.blog-header-author-name').textContent).to.equal('Rachel Thornton');
    expect(block.querySelector('.blog-header-author-meta').textContent)
      .to.equal('Profile Title | Profile Company');
  });

  it('resolves a direct-link author beside a fully authored author, matching DA markup', async () => {
    fetchStub = mockFetch({
      profileMarkup: buildProfile({
        name: 'Rachel Thornton',
        title: '',
        company: '',
        social: false,
      }),
    });
    const { block } = buildBlock({ authors: 2 });
    const secondCell = block.children[3].firstElementChild;
    secondCell.replaceChildren(secondCell.querySelector('a'));
    await init(block);
    await waitFor(() => block.querySelectorAll('.blog-header-author-avatar picture').length === 2);
    const authors = block.querySelectorAll('.blog-header-author');
    expect(authors[1].querySelector('.blog-header-author-name').textContent)
      .to.equal('Rachel Thornton');
    expect(authors[1].querySelectorAll('.blog-header-author-meta').length).to.equal(0);
    expect(authors[0].querySelector('.blog-header-author-meta').textContent)
      .to.equal('Author Title | Company');
    expect(fetchStub.getCalls().filter((c) => isProfileRequest(c.args[0])).length).to.equal(1);
  });

  it('resolves a direct URL link and preserves following authored metadata', async () => {
    fetchStub = mockFetch();
    const { block } = buildBlock({ name: null, company: '' });
    const cell = block.children[2].firstElementChild;
    const nameParagraph = cell.querySelector('p');
    nameParagraph.replaceWith(nameParagraph.querySelector('a'));
    await init(block);
    await waitFor(() => block.querySelector('.blog-header-author-name').textContent === 'Profile Name');
    expect(block.querySelector('.blog-header-author-meta').textContent)
      .to.equal('Author Title | Profile Company');
    expect(block.querySelector('.blog-header-author-avatar picture')).to.exist;
  });

  it('fills the name when a direct author link has no label', async () => {
    fetchStub = mockFetch();
    const { block } = buildBlock({ metadata: false });
    const cell = block.children[2].firstElementChild;
    const link = cell.querySelector('a');
    link.textContent = '';
    cell.replaceChildren(link);
    await init(block);
    await waitFor(() => block.querySelector('.blog-header-author-name').textContent === 'Profile Name');
    expect(block.querySelector('a.blog-header-author-name')).to.exist;
    expect(block.querySelector('.blog-header-author-avatar picture')).to.exist;
  });

  it('defers the interactive link until the profile name arrives', async () => {
    let release;
    const pending = new Promise((resolve) => { release = resolve; });
    fetchStub = stub(window, 'fetch').callsFake((url) => {
      const icon = typeof url === 'string' && url.match(FEDERAL_ICON);
      if (icon) return Promise.resolve({ ok: true, text: () => Promise.resolve(iconSvg(icon[1])) });
      if (isProfileRequest(url)) {
        return pending.then(() => ({
          ok: true,
          status: 200,
          text: () => Promise.resolve(profileHtml),
        }));
      }
      return Promise.resolve({ ok: false, status: 404, text: () => Promise.resolve('') });
    });
    const { block } = buildBlock({ metadata: false });
    const cell = block.children[2].firstElementChild;
    const link = cell.querySelector('a');
    link.textContent = '';
    cell.replaceChildren(link);
    await init(block);
    expect(block.querySelectorAll('a.blog-header-author-name').length).to.equal(0);
    expect(block.querySelector('span.blog-header-author-name').textContent).to.equal('');
    release();
    await waitFor(() => !!block.querySelector('a.blog-header-author-name'));
    expect(block.querySelector('.blog-header-author-name').textContent).to.equal('Profile Name');
  });

  it('never exposes an unnamed author link when the profile is unavailable', async () => {
    fetchStub = mockFetch({ profileStatus: 404 });
    const { block } = buildBlock({ metadata: false });
    const cell = block.children[2].firstElementChild;
    const link = cell.querySelector('a');
    link.textContent = '';
    cell.replaceChildren(link);
    await init(block);
    await waitFor(() => window.lana.log.called);
    expect(block.querySelectorAll('a.blog-header-author-name').length).to.equal(0);
    expect(block.querySelector('span.blog-header-author-name').textContent).to.equal('');
  });

  it('fills the profile name when the authored link label is its URL', async () => {
    fetchStub = mockFetch();
    const { block, profilePath } = buildBlock({ name: null, metadata: false });
    await init(block);
    await waitFor(() => block.querySelector('.blog-header-author-name').textContent === 'Profile Name');
    expect(block.querySelector('.blog-header-author-name').getAttribute('href')).to.equal(profilePath);
    expect(block.querySelector('.blog-header-author-meta').textContent)
      .to.equal('Profile Title | Profile Company');
  });

  it('fills only a missing company while preserving an authored title', async () => {
    fetchStub = mockFetch();
    const { block } = buildBlock({ company: '' });
    await init(block);
    await waitFor(() => block.querySelector('.blog-header-author-meta').textContent
      === 'Author Title | Profile Company');
  });

  it('preserves an empty title slot and fills only the missing title', async () => {
    fetchStub = mockFetch();
    const { block } = buildBlock({ title: '' });
    await init(block);
    await waitFor(() => block.querySelector('.blog-header-author-meta').textContent
      === 'Profile Title | Company');
  });

  it('fetches missing metadata while keeping an authored picture', async () => {
    fetchStub = mockFetch();
    const { block } = buildBlock({ picture: true, metadata: false });
    await init(block);
    await waitFor(() => block.querySelector('.blog-header-author-meta'));
    expect(block.querySelector('.blog-header-author-avatar img').getAttribute('src'))
      .to.equal('/authored.png');
    expect(block.querySelector('.blog-header-author-meta').textContent)
      .to.equal('Profile Title | Profile Company');
    expect(fetchStub.getCalls().filter((c) => isProfileRequest(c.args[0])).length).to.equal(1);
  });

  it('fills metadata even when the profile has no picture', async () => {
    fetchStub = mockFetch({ profileMarkup: buildProfile({ picture: false }) });
    const { block } = buildBlock({ metadata: false });
    await init(block);
    await waitFor(() => block.querySelector('.blog-header-author-meta'));
    expect(block.querySelector('.blog-header-avatar').getAttribute('src'))
      .to.match(FEDERAL_LOGO);
    expect(block.querySelector('.blog-header-author-meta').textContent)
      .to.equal('Profile Title | Profile Company');
    expect(window.lana.log.called).to.equal(false);
  });

  it('fills company with empty social and background rows', async () => {
    fetchStub = mockFetch({ profileMarkup: buildProfile({ social: false, background: '' }) });
    const { block } = buildBlock({ metadata: false });
    await init(block);
    await waitFor(() => block.querySelector('.blog-header-author-meta'));
    expect(block.querySelector('.blog-header-author-meta').textContent)
      .to.equal('Profile Title | Profile Company');
  });

  it('reads company after social links in a shortened profile', async () => {
    const profileMarkup = '<div class="blog-author">'
      + '<div><div>Profile Name</div></div>'
      + '<div><div><a href="https://linkedin.com/in/profile">LinkedIn</a></div></div>'
      + '<div><div>Profile Company</div></div></div>';
    fetchStub = mockFetch({ profileMarkup });
    const { block } = buildBlock({ metadata: false });
    await init(block);
    await waitFor(() => block.querySelector('.blog-header-author-meta'));
    expect(block.querySelector('.blog-header-author-meta').textContent).to.equal('Profile Company');
  });

  it('reads a title linked to a non-social site such as dropbox.com', async () => {
    const profileMarkup = '<div class="blog-author">'
      + '<div><div>Profile Name</div></div>'
      + '<div><div><a href="https://www.dropbox.com/">Profile Title</a></div></div></div>';
    fetchStub = mockFetch({ profileMarkup });
    const { block } = buildBlock({ metadata: false });
    await init(block);
    await waitFor(() => block.querySelector('.blog-header-author-meta'));
    expect(block.querySelector('.blog-header-author-meta').textContent).to.equal('Profile Title');
  });

  it('does not use biography or background colors as missing title/company', async () => {
    fetchStub = mockFetch({ profileMarkup: buildProfile({ title: '', company: '', social: false }) });
    const { block } = buildBlock({ metadata: false });
    await init(block);
    await waitFor(() => block.querySelector('.blog-header-author-avatar picture'));
    expect(block.querySelectorAll('.blog-header-author-meta').length).to.equal(0);
    expect(window.lana.log.called).to.equal(false);
  });

  ['#f5f5f5', '#ffffff, #000000'].forEach((background) => {
    it(`never reads the profile background ${background} as the company`, async () => {
      const profileMarkup = '<div class="blog-author">'
        + '<div><div>Profile Name</div></div>'
        + '<div><div>Profile Title</div></div>'
        + '<div><div>Profile biography.</div></div>'
        + '<div><div></div></div>'
        + `<div><div>${background}</div></div></div>`;
      fetchStub = mockFetch({ profileMarkup });
      const { block } = buildBlock({ metadata: false });
      await init(block);
      await waitFor(() => block.querySelector('.blog-header-author-meta'));
      expect(block.querySelector('.blog-header-author-meta').textContent).to.equal('Profile Title');
    });
  });

  it('fetches schema without enriching the byline when author links are disabled', async () => {
    setMetadata('article-author-link', 'off');
    fetchStub = mockFetch();
    const { block } = buildBlock({ picture: true, metadata: false });
    await init(block);
    expect(block.querySelector('.blog-header-author-name').tagName).to.equal('SPAN');
    expect(block.querySelectorAll('.blog-header-author-meta').length).to.equal(0);
    expect(fetchStub.getCalls().some((c) => isProfileRequest(c.args[0]))).to.equal(true);
  });

  it('does not fetch missing metadata without a profile link', async () => {
    fetchStub = mockFetch();
    const { block } = buildBlock({ link: false, metadata: false });
    await init(block);
    expect(block.querySelectorAll('.blog-header-author-meta').length).to.equal(0);
    const avatar = block.querySelector('.blog-header-avatar');
    expect(avatar.getAttribute('src')).to.match(FEDERAL_LOGO);
    expect(avatar.alt).to.equal('');
    expect(fetchStub.getCalls().some((c) => isProfileRequest(c.args[0]))).to.equal(false);
  });

  it('uses the default avatar on a failed profile request and logs it', async () => {
    fetchStub = mockFetch({ profileStatus: 400 });
    const { block } = buildBlock();
    await init(block);
    await waitFor(() => window.lana.log.called);
    const img = block.querySelector('.blog-header-author-avatar img.blog-header-avatar');
    expect(img.getAttribute('src')).to.match(FEDERAL_LOGO);
    expect(window.lana.log.called).to.equal(true);
  });

  it('keeps a URL-only label and omits missing metadata when the profile request fails', async () => {
    fetchStub = mockFetch({ profileReject: true });
    const { block, profilePath } = buildBlock({ name: null, metadata: false });
    await init(block);
    await waitFor(() => window.lana.log.called);
    expect(block.querySelector('.blog-header-author-name').textContent)
      .to.equal(new URL(profilePath, window.location.origin).href);
    expect(block.querySelectorAll('.blog-header-author-meta').length).to.equal(0);
    expect(block.querySelector('.blog-header-avatar').getAttribute('src'))
      .to.match(FEDERAL_LOGO);
  });

  it('uses the default avatar and logs a rejected profile request', async () => {
    fetchStub = mockFetch({ profileReject: true });
    const { block } = buildBlock();
    await init(block);
    await waitFor(() => window.lana.log.called);
    expect(block.querySelector('.blog-header-avatar').getAttribute('src'))
      .to.match(FEDERAL_LOGO);
    expect(window.lana.log.firstCall.args[0]).to.contain('network down');
  });

  it('uses the default avatar and logs a rejected response body', async () => {
    fetchStub = mockFetch({ profileBodyReject: true });
    const { block } = buildBlock();
    await init(block);
    await waitFor(() => window.lana.log.called);
    expect(block.querySelector('.blog-header-avatar').getAttribute('src'))
      .to.match(FEDERAL_LOGO);
    expect(window.lana.log.firstCall.args[0]).to.contain('response body failed');
  });

  it('keeps the default avatar without logging when the profile has no picture', async () => {
    fetchStub = mockFetch({ profileMarkup: '<div class="blog-author"><div><div>Author</div></div></div>' });
    const { block } = buildBlock();
    await init(block);
    expect(block.querySelector('.blog-header-avatar').getAttribute('src'))
      .to.match(FEDERAL_LOGO);
    expect(window.lana.log.called).to.equal(false);
  });

  [
    ['img', '<img src="about:error" alt="">'],
    ['picture', '<picture><img src="about:error" alt=""></picture>'],
  ].forEach(([type, image]) => {
    it(`keeps the Adobe logo for an about:error profile ${type} while resolving author details`, async () => {
      const profileMarkup = buildProfile({ picture: false }).replace(
        '<div class="blog-author">',
        `<div class="blog-author"><div><div>${image}</div></div>`,
      );
      fetchStub = mockFetch({ profileMarkup });
      const { block, profilePath } = buildBlock({ name: null, metadata: false });
      await init(block);
      await waitFor(() => block.querySelector('.blog-header-author-meta'));
      expect(block.querySelector('.blog-header-avatar').getAttribute('src'))
        .to.match(FEDERAL_LOGO);
      expect(block.querySelector('.blog-header-author-name').textContent).to.equal('Profile Name');
      expect(block.querySelector('.blog-header-author-name').getAttribute('href')).to.equal(profilePath);
      expect(block.querySelector('.blog-header-author-meta').textContent)
        .to.equal('Profile Title | Profile Company');
      expect(window.lana.log.getCalls().some((call) => (
        call.args[0].includes('author profile image is invalid')
      ))).to.equal(true);
    });
  });

  it('deduplicates repeated profile requests for the same author', async () => {
    fetchStub = mockFetch();
    const { block, profilePath } = buildBlock({ authors: 2, metadata: false });
    await init(block);
    await waitFor(() => block.querySelectorAll('.blog-header-author-avatar picture').length === 2);
    const calls = fetchStub.getCalls()
      .filter((c) => c.args[0] === `${window.location.origin}${profilePath}.plain.html`);
    expect(calls.length).to.equal(1);
    const pictures = block.querySelectorAll('.blog-header-author-avatar picture');
    expect(pictures[0]).not.to.equal(pictures[1]);
    const metadata = block.querySelectorAll('.blog-header-author-meta');
    expect([...metadata].map((meta) => meta.textContent))
      .to.deep.equal(['Profile Title | Profile Company', 'Profile Title | Profile Company']);
  });

  it('disables the author link but still fetches schema when article-author-link is off', async () => {
    setMetadata('article-author-link', 'off');
    fetchStub = mockFetch();
    const { block } = buildBlock();
    await init(block);
    expect(block.querySelectorAll('a.blog-header-author-name').length).to.equal(0);
    expect(block.querySelector('span.blog-header-author-name').textContent).to.equal('Rachel Thornton');
    expect(fetchStub.getCalls().some((c) => isProfileRequest(c.args[0]))).to.equal(true);
  });

  it('still shows the profile photo when article-author-link is off', async () => {
    setMetadata('article-author-link', 'off');
    fetchStub = mockFetch();
    const { block } = buildBlock();
    await init(block);
    await waitFor(() => block.querySelector('.blog-header-author-avatar picture'));
    expect(block.querySelector('.blog-header-author-avatar img').getAttribute('src')).to.not.match(FEDERAL_LOGO);
    expect(block.querySelectorAll('a.blog-header-author-name').length).to.equal(0);
    expect([...block.querySelectorAll('.blog-header-author-meta')].map((meta) => meta.textContent))
      .to.deep.equal(['Author Title | Company']);
  });

  it('reads the photo from an older profile page without a blog-author block', async () => {
    fetchStub = mockFetch({
      profileMarkup: '<div><p><picture><img src="./media_legacy.png" alt=""></picture></p>'
        + '<h1 id="legacy">Legacy Author</h1></div>',
    });
    const { block } = buildBlock();
    await init(block);
    await waitFor(() => block.querySelector('.blog-header-author-avatar picture'));
    expect(block.querySelector('.blog-header-author-avatar img').getAttribute('src'))
      .to.include('media_legacy.png');
  });

  it('fetches a mixed-case author profile at its lowercase path, as C1 does', async () => {
    fetchStub = mockFetch();
    const { block } = buildBlock();
    const link = block.querySelector('a');
    link.setAttribute('href', link.getAttribute('href').replace('rachel-thornton', 'Rachel-Thornton'));
    await init(block);
    await waitFor(() => fetchStub.getCalls().some((c) => isProfileRequest(c.args[0])));
    const profileCall = fetchStub.getCalls().find((c) => isProfileRequest(c.args[0]));
    expect(String(profileCall.args[0])).to.match(/\/rachel-thornton-\d+\.plain\.html$/);
    expect(block.querySelector('a.blog-header-author-name').getAttribute('href')).to.include('Rachel-Thornton');
  });
});

describe('blog-header-c2 author layout', () => {
  let css;
  let stylesheet;
  let fetchStub;
  let originalViewport;
  let originalLang;

  before(async () => {
    css = `${c2StylesCss}\n${blogHeaderCss}`;
  });

  beforeEach(() => {
    originalViewport = { width: window.innerWidth, height: window.innerHeight };
    originalLang = document.documentElement.getAttribute('lang');
    stylesheet = document.createElement('style');
    stylesheet.textContent = css;
    document.head.append(stylesheet);
    fetchStub = mockFetch();
  });

  afterEach(async () => {
    await cleanup();
    stylesheet.remove();
    fetchStub.restore();
    if (originalLang === null) document.documentElement.removeAttribute('lang');
    else document.documentElement.setAttribute('lang', originalLang);
    await setViewport(originalViewport);
  });

  const longTitles = {
    English: 'Adobe Product Marketing Director with a very long job title | Adobe',
    Japanese: '\u30a2\u30c9\u30d3 '
      + '\u30d7\u30ed\u30c0\u30af\u30c8\u30de\u30fc\u30b1\u30c6\u30a3\u30f3\u30b0 '
      + '\u30c7\u30a3\u30ec\u30af\u30bf\u30fc | Adobe',
  };

  Object.entries(longTitles).forEach(([language, title]) => {
    [1024, 1279, 1280, 1440].forEach((width) => {
      it(`uses the responsive author layout with a long ${language} title at ${width}px`, async () => {
        await setViewport({ width, height: 900 });
        document.documentElement.lang = language === 'Japanese' ? 'ja' : 'en';
        const { block } = buildBlock({ authors: 2, link: false });
        await init(block);
        const authors = block.querySelectorAll('.blog-header-author');
        // The row is narrowest at 1024px. Tests fall back to the machine's sans serif instead of
        // Adobe Clean, so the short name has to fit that in the widest fallback too.
        authors[0].querySelector('.blog-header-author-name').textContent = 'Ana Ruiz';
        authors[1].querySelector('.blog-header-author-name').textContent = 'Alex Erickson';
        authors[1].querySelector('.blog-header-author-meta').textContent = title;
        const first = authors[0].getBoundingClientRect();
        const second = authors[1].getBoundingClientRect();
        const authorGroup = block.querySelector('.blog-header-authors');
        const group = authorGroup.getBoundingClientRect();
        const share = block.querySelector('.blog-header-share').getBoundingClientRect();
        const byline = block.querySelector('.blog-header-byline');
        const firstInfo = authors[0].querySelector('.blog-header-author-info').getBoundingClientRect();
        const columnGap = parseFloat(getComputedStyle(authorGroup).columnGap);

        // Authors sit in a row from tablet up, 16px apart until 1280 and 80px from there.
        // Share sits at the row's end.
        expect(columnGap).to.equal(width < 1280 ? 16 : 80);
        expect(first.top).to.be.closeTo(second.top, 0.5);
        // The short name keeps its one line beside the long title, which wraps instead.
        expect(authors[0].querySelector('.blog-header-author-name').getBoundingClientRect().height).to.equal(20);
        expect(first.right).to.be.closeTo(firstInfo.right, 0.5);
        expect(second.left - first.right).to.be.closeTo(columnGap, 0.5);
        expect(group.right).to.be.lessThan(share.left);
        expect(share.right).to.be.closeTo(byline.getBoundingClientRect().right, 0.5);
        expect(second.right).to.be.closeTo(group.right, 0.5);
        expect(byline.scrollWidth).to.be.at.most(byline.clientWidth);
        authors.forEach((author) => {
          expect(getComputedStyle(author).maxWidth).to.equal('none');
          expect(author.querySelector('.blog-header-author-avatar').getBoundingClientRect().width)
            .to.equal(64);
          expect(author.scrollWidth).to.be.at.most(author.clientWidth);
        });
        // The span reserves the icon's box before the svg arrives (no layout shift).
        expect(block.querySelector('.blog-header-share .icon').getBoundingClientRect().width)
          .to.equal(20);
      });
    });
  });

  it('sets the title in the heading stack, falling back to the web font', async () => {
    const { block } = buildBlock();
    await init(block);
    expect(getComputedStyle(block.querySelector('h1')).fontFamily).to.include('adobe-clean-display');
  });

  it('allows author widths to exceed 340px on a wide desktop with long content', async () => {
    await setViewport({ width: 1440, height: 900 });
    const { block } = buildBlock({ authors: 2, link: false });
    await init(block);
    const authors = block.querySelectorAll('.blog-header-author');
    authors.forEach((author) => {
      author.querySelector('.blog-header-author-meta').textContent = longTitles.English.repeat(4);
    });
    authors.forEach((author) => {
      expect(getComputedStyle(author).maxWidth).to.equal('none');
      expect(author.getBoundingClientRect().width).to.be.greaterThan(340);
      expect(author.scrollWidth).to.be.at.most(author.clientWidth);
    });
    const share = block.querySelector('.blog-header-share').getBoundingClientRect();
    expect(authors[1].getBoundingClientRect().right).to.be.lessThan(share.left);
  });

  it('uses a single column when there is only one author on tablet', async () => {
    await setViewport({ width: 1024, height: 900 });
    const { block } = buildBlock({ link: false });
    await init(block);
    const author = block.querySelector('.blog-header-author').getBoundingClientRect();
    const group = block.querySelector('.blog-header-authors').getBoundingClientRect();
    expect(author.width).to.be.closeTo(group.width, 0.5);
  });

  [375, 768, 1023, 1024, 1279].forEach((width) => {
    it(`puts Share under the stacked authors on phones and at the row's end from 1024px at ${width}px`, async () => {
      await setViewport({ width, height: 900 });
      const { block } = buildBlock({ authors: 2, link: false });
      await init(block);
      const authors = block.querySelectorAll('.blog-header-author');
      const first = authors[0].getBoundingClientRect();
      const second = authors[1].getBoundingClientRect();
      const group = block.querySelector('.blog-header-authors').getBoundingClientRect();
      const byline = block.querySelector('.blog-header-byline').getBoundingClientRect();
      const share = block.querySelector('.blog-header-share').getBoundingClientRect();
      if (width < 1024) {
        // Stacked 64px author rows, 8px apart, and Share 24px under them at the start.
        expect(second.top - first.bottom).to.be.closeTo(8, 0.5);
        expect(first.height).to.be.closeTo(64, 0.5);
        expect(first.left).to.be.closeTo(second.left, 0.5);
        expect(share.top - group.bottom).to.be.closeTo(24, 0.5);
        expect(share.left).to.be.closeTo(byline.left, 0.5);
      } else {
        expect(share.right).to.be.closeTo(byline.right, 0.5);
        expect(share.left).to.be.greaterThan(group.right);
        expect(first.top).to.be.closeTo(second.top, 0.5);
        expect(second.left - first.right).to.be.closeTo(width < 1280 ? 16 : 80, 0.5);
        expect(share.top + share.height / 2).to.be.closeTo(byline.top + byline.height / 2, 0.5);
      }
      expect(authors[0].querySelector('.blog-header-author-avatar').getBoundingClientRect().width)
        .to.equal(width < 1024 ? 40 : 64);
    });
  });

  [375, 1023, 1024, 1280].forEach((width) => {
    it(`sizes the share button to the design at ${width}px`, async () => {
      await setViewport({ width, height: 900 });
      const { block } = buildBlock({ link: false });
      await init(block);
      const share = block.querySelector('.blog-header-share');
      const icon = share.querySelector('.icon').getBoundingClientRect();
      // One 48px button with a 20px icon and a #292929 stroke at every width.
      expect([icon.width, icon.height]).to.deep.equal([20, 20]);
      expect(share.getBoundingClientRect().height).to.be.closeTo(48, 0.5);
      expect(getComputedStyle(share).borderTopWidth).to.equal('2px');
      expect(getComputedStyle(share).borderTopColor).to.equal('rgb(41, 41, 41)');
    });
  });

  [375, 768, 1279, 1280].forEach((width) => {
    it(`sizes the author name and title over the C2 type classes at ${width}px`, async () => {
      await setViewport({ width, height: 900 });
      const { block } = buildBlock({ link: false });
      await init(block);
      const name = block.querySelector('.blog-header-author-name');
      const meta = block.querySelector('.blog-header-author-meta');
      expect(name.classList.contains('label')).to.be.true;
      expect(meta.classList.contains('body-md')).to.be.true;
      const nameStyle = getComputedStyle(name);
      const metaStyle = getComputedStyle(meta);
      expect([nameStyle.fontSize, nameStyle.lineHeight]).to.deep.equal(['16px', '20px']);
      expect([metaStyle.fontSize, metaStyle.lineHeight]).to.deep.equal(['16px', '20px']);
      expect(metaStyle.color).to.equal('rgba(0, 0, 0, 0.64)');
      expect(Number(nameStyle.fontWeight)).to.be.greaterThan(Number(metaStyle.fontWeight));
    });
  });

  [
    [375, 32],
    [768, 32],
    [1440, 64],
  ].forEach(([width, aboveAuthors]) => {
    it(`keeps ${aboveAuthors}px above the authors with or without a summary at ${width}px`, async () => {
      await setViewport({ width, height: 900 });
      const withSummary = buildBlock({ link: false }).block;
      await init(withSummary);
      const summary = withSummary.querySelector('.blog-header-summary');
      const title = withSummary.querySelector('.blog-header-title');
      const top = (block, selector) => block.querySelector(selector).getBoundingClientRect().top;
      const bylineTop = (block) => top(block, '.blog-header-byline');
      const titleBottom = title.getBoundingClientRect().bottom;
      expect(summary.getBoundingClientRect().top - titleBottom).to.equal(16);
      const summaryBottom = summary.getBoundingClientRect().bottom;
      expect(bylineTop(withSummary) - summaryBottom).to.equal(aboveAuthors);
      const withoutSummary = buildBlock({ link: false }).block;
      withoutSummary.children[1].firstElementChild.textContent = '';
      await init(withoutSummary);
      const bare = withoutSummary.querySelector('.blog-header-title').getBoundingClientRect();
      expect(bylineTop(withoutSummary) - bare.bottom).to.equal(aboveAuthors);
    });
  });

  [
    [375, ['16px', '20px']],
    [768, ['16px', '20px']],
  ].forEach(([width, eyebrowType]) => {
    it(`colours the meta row and sizes it over the C2 eyebrow class at ${width}px`, async () => {
      await setViewport({ width, height: 900 });
      setMetadata('eyebrow-start', 'October 28, 2026');
      setMetadata('eyebrow-end', '5 min read');
      const { block } = buildBlock({ link: false });
      await init(block);
      const start = block.querySelector('.blog-header-eyebrow-start');
      const end = block.querySelector('.blog-header-eyebrow-end');
      const startStyle = getComputedStyle(start);
      const endStyle = getComputedStyle(end);
      // The whole line is 64% black, the bar between the parts included.
      expect(startStyle.color).to.equal('rgba(0, 0, 0, 0.64)');
      expect(getComputedStyle(end, '::before').color).to.equal('rgba(0, 0, 0, 0.64)');
      expect(endStyle.color).to.equal('rgba(0, 0, 0, 0.64)');
      expect([startStyle.fontSize, startStyle.lineHeight]).to.deep.equal(eyebrowType);
      expect([endStyle.fontSize, endStyle.lineHeight]).to.deep.equal(eyebrowType);
    });
  });

  const dates = { 'publication-date': '2026-10-28', 'updated-date': '2026-11-03' };
  const longStart = { 'eyebrow-start': 'Published October 28, 2026 by the Adobe for Business editorial team' };
  [
    ['dates', 375, dates, 'either'],
    ['a long authored start', 375, longStart, 'next line'],
    ['a long authored start', 320, longStart, 'next line'],
    ['dates', 1440, dates, 'same line'],
  ].forEach(([name, width, metadata, readTimeLine]) => {
    it(`never splits the read time with ${name} at ${width}px`, async () => {
      await setViewport({ width, height: 900 });
      Object.entries(metadata).forEach(([key, value]) => setMetadata(key, value));
      setMetadata('eyebrow-end', '9 min read');
      const { block } = buildBlock({ link: false });
      await init(block);
      const eyebrow = block.querySelector('.blog-header-eyebrow');
      const start = block.querySelector('.blog-header-eyebrow-start').getBoundingClientRect();
      const endPart = block.querySelector('.blog-header-eyebrow-end');
      const end = endPart.getBoundingClientRect();
      expect(end.height).to.equal(parseFloat(getComputedStyle(endPart).lineHeight));
      expect(eyebrow.scrollWidth).to.be.at.most(eyebrow.clientWidth);
      if (readTimeLine === 'next line') {
        // The read time wraps whole to the start of the next line, with no gap between lines.
        expect(end.left).to.equal(start.left);
        expect(end.top).to.equal(start.bottom);
      }
      if (readTimeLine === 'same line') expect(end.top).to.equal(start.top);
    });
  });

  it('keeps an English reading time in reading order on a right-to-left page', async () => {
    await setViewport({ width: 1440, height: 900 });
    setMetadata('publication-date', '2026-10-01');
    const { main, block } = buildBlock({ link: false });
    main.dir = 'rtl';
    await init(block);
    const end = block.querySelector('.blog-header-eyebrow-end');
    const words = end.querySelector('bdi');
    expect(end.textContent).to.equal('2 min read');
    const [number, word] = [0, 2].map((offset) => {
      const range = document.createRange();
      range.setStart(words.firstChild, offset);
      range.setEnd(words.firstChild, offset + 1);
      return range.getBoundingClientRect();
    });
    expect(number.left).to.be.below(word.left);
    // The bar before the read time stays between the parts: right of the words, left of the date.
    const part = end.getBoundingClientRect();
    const text = words.getBoundingClientRect();
    expect(part.right - text.right).to.be.above(4);
    expect(text.left).to.be.closeTo(part.left, 0.5);
    expect(block.querySelector('.blog-header-eyebrow-start').getBoundingClientRect().left)
      .to.be.at.least(part.right);
  });

  // milo loads the template's stylesheet after the first section shows.
  [767, 768, 820, 1023, 1024, 1440].forEach((width) => {
    it(`keeps the header text in place at ${width}px when the template's stylesheet lands`, async () => {
      await setViewport({ width, height: 900 });
      const { main, block } = buildBlock({ link: false });
      await init(block);
      const title = block.querySelector('h1');
      const before = title.getBoundingClientRect();
      const template = document.createElement('style');
      template.textContent = blogTemplateCss;
      document.head.append(template);
      const after = title.getBoundingClientRect();
      const margin = getComputedStyle(main).getPropertyValue('--grid-margin-width');
      template.remove();
      if (width < 1024) expect(margin).to.equal('24px');
      expect(after.left).to.equal(before.left);
      expect(after.width).to.equal(before.width);
    });
  });
});

describe('blog-header-c2 section dividers', () => {
  let fetchStub;

  /* Builds top-level authored sections and an optional metadata-only section. */
  function buildSections({ noDividers = false, articleSections = 2, relatedContent = true } = {}) {
    const main = document.createElement('main');
    const headerSection = document.createElement('div');
    headerSection.className = 'section';
    const block = document.createElement('div');
    block.className = noDividers ? 'blog-header-c2 no-dividers' : 'blog-header-c2';
    block.innerHTML = '<div><div><h1>Title of the article</h1></div></div>'
      + '<div><div>Summary of the article</div></div>';
    headerSection.append(block);
    main.append(headerSection);

    for (let i = 0; i < articleSections; i += 1) {
      const section = document.createElement('div');
      section.className = 'section';
      section.innerHTML = `<div><p>Article paragraph ${i}</p></div>`;
      main.append(section);
    }

    if (relatedContent) {
      const section = document.createElement('div');
      section.className = 'section';
      section.innerHTML = '<div class="card-metadata" hidden></div>';
      main.append(section);
    }

    document.body.append(main);
    return { main, headerSection, block };
  }

  const frameHeight = (headerSection) => parseFloat(
    headerSection.style.getPropertyValue('--blog-c2-header-divider-height'),
  );
  const distance = (from, to) => to.getBoundingClientRect().bottom
    - from.getBoundingClientRect().top;

  async function addSideNavigation({ headerSection, main }) {
    [...main.children].slice(1).forEach((section) => {
      if (section.querySelector('.card-metadata')) return;
      section.firstElementChild.classList.add('content');
    });
    main.querySelector('.content').insertAdjacentHTML('afterbegin', '<h2>Article section</h2>');
    const navigation = document.createElement('div');
    navigation.className = 'blog-side-navigation-c2';
    headerSection.append(navigation);
    await initSideNavigation(navigation);
    return {
      navigation,
      panel: navigation.querySelector('.blog-side-navigation-panel'),
      article: main.querySelector('.blog-article-start'),
      end: main.querySelector('.blog-article-end'),
    };
  }

  afterEach(async () => {
    await cleanup();
    fetchStub?.restore();
  });

  it('marks only the header section and ignores the metadata-only section', async () => {
    fetchStub = mockFetch();
    const { main, headerSection, block } = buildSections();
    await init(block);
    const sections = [...main.children];
    expect(headerSection.classList.contains('blog-divider-frame')).to.equal(true);
    expect(sections.slice(1).some((section) => section.classList.contains('blog-divider-frame')))
      .to.equal(false);
    expect(frameHeight(headerSection)).to.be.closeTo(distance(headerSection, sections[2]), 0.01);
  });

  it('ends the frame at the last section when related content is absent', async () => {
    fetchStub = mockFetch();
    const { main, headerSection, block } = buildSections({ relatedContent: false });
    await init(block);
    expect(frameHeight(headerSection))
      .to.be.closeTo(distance(headerSection, main.lastElementChild), 0.01);
  });

  it('spans collapsed margins without changing article geometry', async () => {
    fetchStub = mockFetch();
    const { main, headerSection, block } = buildSections();
    const sections = [...main.children];
    sections[1].firstElementChild.firstElementChild.style.marginBlock = '24px';
    sections[2].firstElementChild.firstElementChild.style.marginBlock = '32px';
    const original = sections.map((section) => section.getBoundingClientRect());
    await init(block);
    // Header decoration changes its height, so compare the divider with the final layout.
    expect(frameHeight(headerSection)).to.be.closeTo(distance(headerSection, sections[2]), 0.01);
    expect(sections[2].getBoundingClientRect().top - sections[1].getBoundingClientRect().bottom)
      .to.equal(original[2].top - original[1].bottom);
    expect(sections[1].getBoundingClientRect().height).to.equal(original[1].height);
    expect(sections[2].getBoundingClientRect().height).to.equal(original[2].height);
  });

  it('updates the continuous frame when article content resizes', async () => {
    fetchStub = mockFetch();
    const { main, headerSection, block } = buildSections();
    await init(block);
    const height = frameHeight(headerSection);
    const lastArticle = main.children[2];
    lastArticle.insertAdjacentHTML('beforeend', '<div style="height: 100px"></div>');
    await waitFor(() => frameHeight(headerSection) > height);
    expect(frameHeight(headerSection)).to.be.closeTo(distance(headerSection, lastArticle), 0.01);
  });

  it('includes the full final section and refreshes when authored cards grow', async () => {
    fetchStub = mockFetch();
    const { main, headerSection, block } = buildSections();
    const relatedSection = main.lastElementChild;
    relatedSection.insertAdjacentHTML('afterbegin', '<div class="content"><p>Final article paragraph.</p></div>'
      + '<div class="text"><h2>Recommended for you</h2></div>'
      + '<div class="blog-related-content-card" style="height: 100px"></div>');
    const articleEnd = relatedSection.firstElementChild;
    await init(block);
    const expectedHeight = distance(headerSection, relatedSection);
    expect(frameHeight(headerSection)).to.be.closeTo(expectedHeight, 0.01);

    relatedSection.querySelector('.blog-related-content-card').style.height = '300px';
    await waitFor(() => frameHeight(headerSection) > expectedHeight);
    expect(frameHeight(headerSection)).to.be.closeTo(distance(headerSection, relatedSection), 0.01);

    const afterCards = frameHeight(headerSection);
    articleEnd.insertAdjacentHTML('beforeend', '<div style="height: 100px"></div>');
    await waitFor(() => frameHeight(headerSection) > afterCards);
    expect(frameHeight(headerSection)).to.be.closeTo(distance(headerSection, relatedSection), 0.01);
  });

  it('detects the final article wrapper created after header initialization', async () => {
    fetchStub = mockFetch();
    const { main, headerSection, block } = buildSections();
    await init(block);
    const height = frameHeight(headerSection);
    const relatedSection = main.lastElementChild;
    relatedSection.insertAdjacentHTML('afterbegin', '<div class="content"><p>Later decorated article text.</p></div>'
      + '<div class="text"><h2>Recommended for you</h2></div>');
    await waitFor(() => frameHeight(headerSection) > height);
    expect(frameHeight(headerSection))
      .to.be.closeTo(distance(headerSection, relatedSection), 0.01);
  });

  it('frames trailing blocks without a sidenav and excludes the footer promo', async () => {
    fetchStub = mockFetch();
    const { main, headerSection, block } = buildSections();
    main.insertAdjacentHTML('beforeend', '<div class="section"><div class="blog-tag-cta" style="height: 100px">'
      + 'Explore related resources</div></div>'
      + '<div class="section" data-footer-promo><div style="height: 200px">Footer promo</div></div>');
    const lastSection = main.querySelector('.blog-tag-cta').parentElement;
    await init(block);
    expect(frameHeight(headerSection)).to.be.closeTo(distance(headerSection, lastSection), 0.01);
  });

  it('recognizes an undecorated authorable layout boundary without a sidenav', async () => {
    fetchStub = mockFetch();
    const { main, headerSection, block } = buildSections({ relatedContent: false });
    const lastSection = main.lastElementChild;
    main.insertAdjacentHTML('beforeend', '<div class="section"><div class="section-metadata" hidden>'
      + '<div><div>Style</div><div>blog-layout-end</div></div></div></div>'
      + '<div class="section"><div style="height: 200px">Outside the layout</div></div>');
    await init(block);
    expect(frameHeight(headerSection)).to.be.closeTo(distance(headerSection, lastSection), 0.01);
  });

  it('ends the frame with the article once the side navigation marks it', async () => {
    fetchStub = mockFetch();
    const fixture = buildSections();
    await init(fixture.block);
    const { end } = await addSideNavigation(fixture);
    expect(end.parentElement).to.equal(fixture.main);
    end.insertAdjacentHTML('beforeend', '<div style="height: 150px"></div>');
    await waitFor(() => (
      Math.abs(frameHeight(fixture.headerSection) - distance(fixture.headerSection, end)) < 0.01
    ));
    expect(frameHeight(fixture.headerSection))
      .to.be.closeTo(distance(fixture.headerSection, end), 0.01);
  });

  it('disables every divider when no-dividers is set', async () => {
    fetchStub = mockFetch();
    const { main, headerSection, block } = buildSections({ noDividers: true });
    await init(block);
    expect(main.querySelector('.blog-divider-frame')).to.not.exist;
    expect(headerSection.style.getPropertyValue('--blog-c2-header-divider-height')).to.equal('');
  });

  describe('divider styling', () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    let style;

    beforeEach(() => {
      fetchStub = mockFetch();
      style = document.createElement('style');
      // C2 styles.css supplies the S2A tokens and grid margins and positions every section.
      style.textContent = `${c2StylesCss}\n${blogHeaderCss}\n${sideNavigationCss}`;
      document.head.append(style);
    });

    afterEach(async () => {
      style.remove();
      await setViewport(originalViewport);
    });

    const rects = (elements) => elements.map((element) => element.getBoundingClientRect().toJSON());

    function disableRule(selector) {
      style.sheet.insertRule(`${selector} { content: none !important; }`, style.sheet.cssRules.length);
    }

    const gridMargin = (section) => {
      const probe = document.createElement('div');
      probe.style.cssText = 'position: absolute; inline-size: var(--grid-margin-width);';
      section.append(probe);
      const size = probe.getBoundingClientRect().width;
      probe.remove();
      return size;
    };

    [
      [375, 24, 56], [1023, 24, 56], [1024, 48, 80], [1440, 48, 80],
    ].forEach(([width, above, below]) => {
      it(`sets the header on a grey band ${above}px under the nav, with the sheet's lip ${below}px under the byline at ${width}px`, async () => {
        await setViewport({ width, height: 900 });
        const { headerSection, block } = buildSections();
        await init(block);
        const nav = parseFloat(getComputedStyle(block).getPropertyValue('--global-height-nav'));
        const header = block.getBoundingClientRect();
        const content = block.querySelector('.blog-header-eyebrow').getBoundingClientRect();
        const byline = block.querySelector('.blog-header-byline').getBoundingClientRect();
        const section = headerSection.getBoundingClientRect();
        expect(content.top - header.top - nav).to.be.closeTo(above, 0.5);
        expect(section.bottom - byline.bottom).to.be.closeTo(below, 0.5);
        expect(getComputedStyle(headerSection).backgroundColor).to.equal('rgb(248, 248, 248)');
        const lip = getComputedStyle(headerSection, '::after');
        expect(lip.content).to.equal('""');
        expect(lip.pointerEvents).to.equal('none');
        expect(lip.backgroundColor).to.equal('rgb(255, 255, 255)');
        expect([lip.borderStartStartRadius, lip.borderStartEndRadius]).to.deep.equal(['32px', '32px']);
        expect([lip.borderEndStartRadius, lip.borderEndEndRadius]).to.deep.equal(['0px', '0px']);
        expect(lip.height).to.equal('32px');
        expect(parseFloat(lip.top) + 32).to.be.closeTo(section.height, 0.5);
        expect(parseFloat(lip.width)).to.be.closeTo(section.width, 0.5);
      });
    });

    it('reserves the header gap before the sidenav loads and starts the rail with the article', async () => {
      await setViewport({ width: 1440, height: 900 });
      const fixture = buildSections();
      const { main, headerSection, block } = fixture;
      await init(block);
      const firstArticle = main.children[1];
      const headerBottom = () => headerSection.getBoundingClientRect().bottom;
      // Without the template, the gap falls back to 16px (the md space).
      expect(firstArticle.getBoundingClientRect().top - headerBottom()).to.equal(16);
      const articleTop = firstArticle.getBoundingClientRect().top;

      const { article, navigation, panel } = await addSideNavigation(fixture);
      expect(article).to.equal(firstArticle);
      expect(article.getBoundingClientRect().top).to.equal(articleTop);
      expect(navigation.getBoundingClientRect().top).to.equal(articleTop);
      expect(panel.getBoundingClientRect().top).to.equal(articleTop);
    });

    it('draws the rail line a column pad past the navigation, from the sheet top to the article end', async () => {
      await setViewport({ width: 1440, height: 900 });
      const fixture = buildSections();
      await init(fixture.block);
      const { end, navigation } = await addSideNavigation(fixture);
      const line = getComputedStyle(navigation, '::before');
      const navRect = navigation.getBoundingClientRect();
      const lineTop = navRect.top + parseFloat(line.top);
      expect(line.content).to.equal('""');
      expect(line.pointerEvents).to.equal('none');
      expect(line.width).to.equal('2px');
      expect(line.backgroundImage).to.include('radial-gradient');
      expect(line.backgroundImage).to.include('rgb(218, 218, 218)');
      // The line's centre sits 48px (the column pad's fallback) past the navigation.
      expect(navRect.left + parseFloat(line.left) + 1 - navRect.right).to.be.closeTo(48, 0.5);
      expect(lineTop).to.be.closeTo(fixture.headerSection.getBoundingClientRect().bottom - 32, 0.5);
      const lineEnd = lineTop + parseFloat(line.height);
      expect(lineEnd).to.be.closeTo(end.getBoundingClientRect().bottom, 0.5);

      const elements = [navigation, ...fixture.main.children];
      const before = rects(elements);
      disableRule('.blog-divider-frame > .blog-side-navigation-c2::before');
      expect(rects(elements)).to.deep.equal(before);
    });

    it('mirrors the rail line in right-to-left layouts', async () => {
      await setViewport({ width: 1440, height: 900 });
      const fixture = buildSections();
      fixture.main.dir = 'rtl';
      await init(fixture.block);
      const { navigation } = await addSideNavigation(fixture);
      const line = getComputedStyle(navigation, '::before');
      const navRect = navigation.getBoundingClientRect();
      const lineCentre = navRect.right - parseFloat(line.right) - 1;
      expect(navRect.left - lineCentre).to.be.closeTo(48, 0.5);
    });

    it('drops the guides and the rail line, and keeps the band and its lip, when no-dividers is set', async () => {
      await setViewport({ width: 1440, height: 900 });
      const fixture = buildSections({ noDividers: true });
      await init(fixture.block);
      const { article, navigation, panel } = await addSideNavigation(fixture);
      const top = fixture.headerSection.getBoundingClientRect().bottom + 16;
      expect(article.getBoundingClientRect().top).to.equal(top);
      expect(navigation.getBoundingClientRect().top).to.equal(top);
      expect(panel.getBoundingClientRect().top).to.equal(top);
      expect(getComputedStyle(navigation, '::before').content).to.equal('none');
      expect(getComputedStyle(fixture.headerSection, '::before').content).to.equal('none');
      expect(getComputedStyle(fixture.headerSection, '::after').content).to.equal('""');
      expect(getComputedStyle(fixture.headerSection).backgroundColor).to.equal('rgb(248, 248, 248)');
    });

    [1023, 768, 375].forEach((width) => {
      it(`draws no guides or rules on phones, only the band and its lip, at ${width}px`, async () => {
        await setViewport({ width, height: 900 });
        const fixture = buildSections();
        await init(fixture.block);
        const { article, navigation } = await addSideNavigation(fixture);
        expect(getComputedStyle(fixture.headerSection, '::before').content).to.equal('none');
        expect(getComputedStyle(navigation, '::before').content).to.equal('none');
        expect(getComputedStyle(article, '::before').borderImageSource).to.equal('none');
        expect(getComputedStyle(fixture.headerSection).marginBlockEnd).to.equal('0px');
        expect(getComputedStyle(fixture.headerSection, '::after').content).to.equal('""');
      });
    });

    [1024, 1440].forEach((width) => {
      it(`centres the guides on the grid margins from the sheet top, without changing layout, at ${width}px`, async () => {
        await setViewport({ width, height: 900 });
        const { main, headerSection, block } = buildSections();
        const tableSection = main.children[1];
        tableSection.style.cssText = 'position: relative; display: grid; background: white';
        await init(block);
        const guides = getComputedStyle(headerSection, '::before');
        const margin = gridMargin(headerSection);
        expect(guides.content).to.equal('""');
        expect(guides.zIndex).to.equal('1');
        expect(guides.pointerEvents).to.equal('none');
        expect(parseFloat(guides.insetInlineStart)).to.be.closeTo(margin - 1, 0.1);
        expect(parseFloat(guides.insetInlineEnd)).to.be.closeTo(margin - 1, 0.1);
        expect(guides.backgroundPosition).to.equal('0% 0%, 100% 0%');
        // They start at the sheet's top edge, 32px up the band, and end with the frame.
        const headerHeight = headerSection.getBoundingClientRect().height;
        expect(parseFloat(guides.insetBlockStart)).to.be.closeTo(headerHeight - 32, 0.01);
        expect(parseFloat(guides.blockSize))
          .to.be.closeTo(frameHeight(headerSection) - headerHeight + 32, 0.01);
        expect(getComputedStyle(tableSection).display).to.equal('grid');

        const before = rects([...main.children]);
        disableRule('.blog-divider-frame::before');
        expect(rects([...main.children])).to.deep.equal(before);
      });
    });

    it('draws the guides and the rail line with one pattern of 2px round dots every 5px', async () => {
      await setViewport({ width: 1440, height: 900 });
      const fixture = buildSections();
      await init(fixture.block);
      const { navigation } = await addSideNavigation(fixture);
      const guides = getComputedStyle(fixture.headerSection, '::before');
      const line = getComputedStyle(navigation, '::before');
      [guides, line].forEach((rule) => {
        expect(rule.backgroundImage).to.include('radial-gradient(circle at 1px 1px, rgb(218, 218, 218) 1px');
        expect(rule.backgroundRepeat).to.include('repeat-y');
        expect(rule.backgroundSize.split(', ').every((size) => size === '2px 5px')).to.equal(true);
      });
    });
  });
});

describe('blog-header-c2 reading progress', () => {
  const originalViewport = { width: window.innerWidth, height: window.innerHeight };
  let fetchStub;
  let scrollStub;
  let heightStub;
  let style;
  let styleObserver;
  let scrollTop;
  let viewportHeight;

  const nextFrame = () => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
  const progress = (bar) => new DOMMatrix(getComputedStyle(bar).transform).a;

  function mockRect(element, top, bottom) {
    stub(element, 'getBoundingClientRect').callsFake(
      () => new DOMRect(0, top - scrollTop, 600, bottom - top),
    );
  }

  function buildArticle() {
    const { main, block } = buildBlock({ authors: 0 });
    block.classList.add('no-dividers');
    const headerSection = block.closest('.section');
    mockRect(headerSection, 0, 400);
    main.insertAdjacentHTML('beforeend', '<div class="section"><div class="content">'
      + '<h2>Article section</h2><p>First copy.</p></div></div>'
      + '<div class="section"><div class="content"><p>Final copy.</p></div></div>'
      + '<div class="section"><div class="blog-related-content-card">Related articles</div>'
      + '<div class="card-metadata"></div></div>');
    const [first, last] = main.querySelectorAll('.content');
    mockRect(first, 600, 1800);
    mockRect(last, 1800, 2600);
    const globalNav = document.createElement('header');
    globalNav.className = 'global-navigation';
    stub(globalNav, 'getBoundingClientRect').returns(new DOMRect(0, 0, 600, 64));
    main.prepend(globalNav);
    return {
      main, block, headerSection, first, last, related: main.lastElementChild,
    };
  }

  async function scrollTo(top) {
    scrollTop = top;
    window.dispatchEvent(new Event('scroll'));
    await nextFrame();
  }

  beforeEach(() => {
    fetchStub = mockFetch();
    scrollTop = 1000;
    viewportHeight = 800;
    scrollStub = stub(window, 'scrollY').get(() => scrollTop);
    heightStub = stub(window, 'innerHeight').get(() => viewportHeight);
    style = document.createElement('style');
    style.textContent = `${c2StylesCss}\n${blogHeaderCss}`;
    document.head.append(style);
  });

  afterEach(async () => {
    styleObserver?.disconnect();
    styleObserver = undefined;
    await cleanup();
    window.dispatchEvent(new Event('scroll'));
    await nextFrame();
    style.remove();
    scrollStub.restore();
    heightStub.restore();
    fetchStub.restore();
    await setViewport(originalViewport);
  });

  it('fills between the article boundaries, clamps, and reverses without counting related cards', async () => {
    const { block } = buildArticle();
    await init(block);
    const bar = document.querySelector('.blog-progress-bar');
    expect(bar.hidden).to.equal(false);
    expect(bar.getAttribute('aria-hidden')).to.equal('true');
    expect(block.closest('.section').classList.contains('blog-divider-frame')).to.equal(false);
    expect(progress(bar)).to.be.closeTo((1000 - 536) / (1800 - 536), 0.000001);
    await scrollTo(1800);
    expect(progress(bar)).to.equal(1);
    await scrollTo(2200);
    expect(progress(bar)).to.equal(1);
    await scrollTo(536);
    expect(progress(bar)).to.equal(0);
    await scrollTo(400);
    expect(progress(bar)).to.equal(0);
    await scrollTo(1000);
    expect(progress(bar)).to.be.closeTo((1000 - 536) / (1800 - 536), 0.000001);
  });

  it('counts final copy sharing the related-cards section without requiring side navigation', async () => {
    const { block, last, related } = buildArticle();
    const lastSection = last.parentElement;
    related.prepend(last);
    lastSection.remove();
    await init(block);
    const bar = document.querySelector('.blog-progress-bar');
    expect(progress(bar)).to.be.closeTo((1000 - 536) / (1800 - 536), 0.000001);
    await scrollTo(1800);
    expect(progress(bar)).to.equal(1);
  });

  it('ends at the final copy when the whole article is one section with figures in it', async () => {
    const { block, first, last, related } = buildArticle();
    const lastSection = last.parentElement;
    const figure = document.createElement('div');
    figure.className = 'figure-c2';
    mockRect(figure, 1800, 2000);
    last.getBoundingClientRect.callsFake(() => new DOMRect(0, 2000 - scrollTop, 600, 600));
    first.after(figure, last, ...related.children);
    lastSection.remove();
    related.remove();
    await init(block);
    const bar = document.querySelector('.blog-progress-bar');
    expect(progress(bar)).to.be.closeTo((1000 - 536) / (2600 - 800 - 536), 0.000001);
    await scrollTo(1800);
    expect(progress(bar)).to.equal(1);
  });

  it('ends at any block that closes the article, skipping one with no height', async () => {
    const { block, related } = buildArticle();
    const faq = document.createElement('div');
    faq.className = 'faq';
    mockRect(faq, 2600, 3000);
    const hiddenAtThisWidth = document.createElement('div');
    hiddenAtThisWidth.className = 'figure-c2';
    hiddenAtThisWidth.style.display = 'none';
    related.prepend(faq, hiddenAtThisWidth);
    await init(block);
    const bar = document.querySelector('.blog-progress-bar');
    expect(progress(bar)).to.be.closeTo((1000 - 536) / (3000 - 800 - 536), 0.000001);
    await scrollTo(2200);
    expect(progress(bar)).to.equal(1);
  });

  ['same section', 'separate section', 'mixed related-cards section'].forEach((layout) => {
    it(`starts at a leading AI summary in the ${layout}, including after reparenting`, async () => {
      const { block, headerSection, first, last, related } = buildArticle();
      if (layout === 'mixed related-cards section') {
        const lastSection = last.parentElement;
        first.parentElement.append(last, ...related.children);
        lastSection.remove();
        related.remove();
      }
      await init(block);
      const bar = document.querySelector('.blog-progress-bar');
      expect(progress(bar)).to.be.closeTo((1000 - 536) / (1800 - 536), 0.000001);
      const summary = document.createElement('div');
      summary.className = 'blog-ai-summary';
      summary.innerHTML = '<div><div><h2>Key takeaways</h2><p>Summary copy.</p></div></div>';
      mockRect(summary, 400, 600);
      if (layout === 'separate section') {
        const section = document.createElement('div');
        section.className = 'section';
        section.append(summary);
        first.parentElement.before(section);
      } else {
        first.before(summary);
      }
      await nextFrame();
      expect(progress(bar)).to.be.closeTo((1000 - 336) / (1800 - 336), 0.000001);
      await scrollTo(336);
      expect(progress(bar)).to.equal(0);
      await scrollTo(400);
      expect(progress(bar)).to.be.closeTo((400 - 336) / (1800 - 336), 0.000001);
      const navigation = document.createElement('div');
      navigation.className = 'blog-side-navigation-c2';
      headerSection.append(navigation);
      await initSideNavigation(navigation);
      await nextFrame();
      expect(progress(bar)).to.be.closeTo((400 - 336) / (1800 - 336), 0.000001);
      await scrollTo(1800);
      expect(progress(bar)).to.equal(1);
    });
  });

  it('omits the bar for short articles and restores it when the viewport gets smaller', async () => {
    const { block } = buildArticle();
    viewportHeight = 2200;
    await init(block);
    const bar = document.querySelector('.blog-progress-bar');
    expect(bar.hidden).to.equal(true);
    viewportHeight = 2064;
    window.dispatchEvent(new Event('resize'));
    await nextFrame();
    expect(bar.hidden).to.equal(true);
    viewportHeight = 800;
    window.dispatchEvent(new Event('resize'));
    await nextFrame();
    expect(bar.hidden).to.equal(false);
    expect(progress(bar)).to.be.closeTo((1000 - 536) / (1800 - 536), 0.000001);
    viewportHeight = 2200;
    window.dispatchEvent(new Event('resize'));
    await nextFrame();
    expect(bar.hidden).to.equal(true);
  });

  it('does not create a bar when no-progress-bar is authored', async () => {
    const { block } = buildArticle();
    block.classList.add('no-progress-bar');
    await init(block);
    expect(document.querySelector('.blog-progress-bar')).not.to.exist;
  });

  it('paints above the global navigation and its menus, and under the modal curtain', async () => {
    await setViewport({ width: 1440, height: 900 });
    const { block } = buildArticle();
    await init(block);
    const bar = document.querySelector('.blog-progress-bar');
    // The bar ignores the pointer; hit testing stands in for what paints on top here.
    bar.style.pointerEvents = 'auto';
    const onTop = () => {
      const { left, right, top, bottom } = bar.getBoundingClientRect();
      return document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
    };
    // The global navigation is sticky at z-index 10, with its menus and backdrop fixed inside it.
    const navigation = document.createElement('header');
    navigation.style.cssText = 'position: sticky; top: 0; z-index: 10;';
    const menu = document.createElement('div');
    menu.style.cssText = 'position: fixed; inset: 0;';
    navigation.append(menu);
    const curtain = document.createElement('div');
    curtain.className = 'modal-curtain is-open';
    try {
      document.body.append(navigation);
      expect(onTop()).to.equal(bar);
      style.textContent += modalCss;
      expect(onTop()).to.equal(bar);
      document.body.append(curtain);
      expect(onTop()).to.equal(curtain);
      document.body.classList.add('branch-banner-is-active');
      expect(onTop()).to.equal(curtain);
      curtain.remove();
      expect(onTop()).to.equal(bar);
    } finally {
      document.body.classList.remove('branch-banner-is-active');
      navigation.remove();
      curtain.remove();
    }
  });

  it('stays above the article media when the header or its section is a stacking context', async () => {
    await setViewport({ width: 1440, height: 900 });
    const { block, headerSection, first } = buildArticle();
    // Milo's preflight outline isolates the block it marks; article sections isolate themselves.
    block.style.isolation = 'isolate';
    headerSection.style.isolation = 'isolate';
    first.parentElement.style.isolation = 'isolate';
    first.insertAdjacentHTML('beforeend', '<div style="position: fixed; inset: auto 0 0; height: 100px; z-index: 1;"></div>');
    await init(block);
    const bar = document.querySelector('.blog-progress-bar');
    expect(bar.parentElement).to.equal(document.body);
    // The bar ignores the pointer; hit testing stands in for what paints on top here.
    bar.style.pointerEvents = 'auto';
    const { left, right, bottom } = bar.getBoundingClientRect();
    expect(document.elementsFromPoint((left + right) / 2, bottom - 2)[0]).to.equal(bar);
  });

  it('keeps one bar on the page and removes it with the header', async () => {
    const { block } = buildArticle();
    await init(block);
    const { main, block: again } = buildArticle();
    await init(again);
    const bars = document.querySelectorAll('.blog-progress-bar');
    expect(bars.length).to.equal(1);
    expect(bars[0].parentElement).to.equal(document.body);
    main.remove();
    await scrollTo(1200);
    expect(bars[0].isConnected).to.equal(false);
  });

  it('discovers article copy added after initialization', async () => {
    const { main, block, first, last, related } = buildArticle();
    const sections = [first.parentElement, last.parentElement];
    sections.forEach((section) => section.remove());
    await init(block);
    const bar = document.querySelector('.blog-progress-bar');
    expect(bar.hidden).to.equal(true);
    related.before(...sections);
    await nextFrame();
    expect(bar.hidden).to.equal(false);
    expect(progress(bar)).to.be.closeTo((1000 - 536) / (1800 - 536), 0.000001);
    expect(main.querySelector('.blog-article-section')).not.to.exist;
  });

  it('refreshes cached boundaries when copy is replaced or decorated through a class change', async () => {
    const { block, last } = buildArticle();
    last.classList.remove('content');
    await init(block);
    const bar = document.querySelector('.blog-progress-bar');
    expect(progress(bar)).to.equal(1);
    last.classList.add('content');
    await nextFrame();
    expect(progress(bar)).to.be.closeTo((1000 - 536) / (1800 - 536), 0.000001);
    const replacement = last.cloneNode(true);
    mockRect(replacement, 1800, 3400);
    last.replaceWith(replacement);
    await nextFrame();
    expect(progress(bar)).to.be.closeTo((1000 - 536) / (2600 - 536), 0.000001);
  });

  it('remeasures cached copy when its height changes without replacing the element', async () => {
    const { block, last } = buildArticle();
    await init(block);
    const bar = document.querySelector('.blog-progress-bar');
    last.getBoundingClientRect.callsFake(
      () => new DOMRect(0, 1800 - scrollTop, 600, 1600),
    );
    last.style.height = '1600px';
    await waitFor(() => Math.abs(progress(bar) - (1000 - 536) / (2600 - 536)) < 0.000001);
    expect(bar.hidden).to.equal(false);
  });

  it('preserves progress after deferred side navigation marks the article', async () => {
    const { main, block, headerSection } = buildArticle();
    await init(block);
    const bar = document.querySelector('.blog-progress-bar');
    const before = progress(bar);
    const navigation = document.createElement('div');
    navigation.className = 'blog-side-navigation-c2';
    headerSection.append(navigation);
    await initSideNavigation(navigation);
    await nextFrame();
    expect(main.querySelector(':scope > .blog-article-start')).to.exist;
    expect(progress(bar)).to.equal(before);
    await scrollTo(1800);
    expect(progress(bar)).to.equal(1);
  });

  [false, true].forEach((noDividers) => {
    it(`keeps progress 8px tall at the viewport bottom at every width with no-dividers=${noDividers}`, async () => {
      scrollTop = 0;
      style.textContent += sideNavigationCss;
      const { block, headerSection } = buildArticle();
      block.classList.toggle('no-dividers', noDividers);
      await init(block);
      const navigation = document.createElement('div');
      navigation.className = 'blog-side-navigation-c2';
      headerSection.append(navigation);
      await initSideNavigation(navigation);
      await nextFrame();
      const bar = document.querySelector('.blog-progress-bar');
      for (const width of [375, 1023, 1024, 1279, 1280, 1440]) {
        const viewport = { width, height: 900 };
        await setViewport(viewport);
        for (const top of [0, 1000, 1800]) {
          await scrollTo(top);
          const bounds = bar.getBoundingClientRect();
          expect(getComputedStyle(bar).position).to.equal('fixed');
          expect(getComputedStyle(bar).bottom).to.equal('0px');
          expect(bounds.height).to.equal(8);
          expect(bounds.bottom).to.be.closeTo(viewport.height, 1);
          expect(bar.style.top).to.equal('');
          const expected = Math.min(1, Math.max(0, (top - 536) / (1800 - 536)));
          expect(progress(bar)).to.be.closeTo(expected, 0.000001);
        }
      }
    });
  });

  [
    ['blog-layout-end', '<div class="section blog-layout-end"></div>'],
    ['footer promo', '<div class="section" data-footer-promo></div>'],
    ['undecorated section metadata', '<div class="section"><div class="section-metadata" hidden>'
      + '<div><div>Style</div><div>blog-layout-end</div></div></div></div>'],
  ].forEach(([name, boundary]) => {
    it(`respects hidden sections and ${name} before and after reparenting`, async () => {
      const { main, block, headerSection, first, related } = buildArticle();
      related.remove();
      first.parentElement.insertAdjacentHTML(
        'beforebegin',
        '<div class="section" hidden><div class="content">Hidden copy</div></div>',
      );
      mockRect(main.querySelector('[hidden] > .content'), 100, 900);
      main.insertAdjacentHTML(
        'beforeend',
        `${boundary}<div class="section"><div class="content">Footer copy</div></div>`,
      );
      mockRect(main.lastElementChild.firstElementChild, 3000, 5000);
      await init(block);
      const bar = document.querySelector('.blog-progress-bar');
      const expected = (1000 - 536) / (1800 - 536);
      expect(progress(bar)).to.be.closeTo(expected, 0.000001);
      const navigation = document.createElement('div');
      navigation.className = 'blog-side-navigation-c2';
      headerSection.append(navigation);
      await initSideNavigation(navigation);
      await nextFrame();
      expect(progress(bar)).to.be.closeTo(expected, 0.000001);
      await scrollTo(1800);
      expect(progress(bar)).to.equal(1);
    });
  });

  it('reuses article discovery and avoids unchanged style writes after completion', async () => {
    const { block, last } = buildArticle();
    await init(block);
    const bar = document.querySelector('.blog-progress-bar');
    await scrollTo(2000);
    const queries = stub(last.parentElement, 'querySelectorAll').callThrough();
    const changes = [];
    styleObserver = new MutationObserver((records) => changes.push(...records));
    styleObserver.observe(bar, { attributes: true, attributeFilter: ['style', 'hidden'] });
    await scrollTo(2100);
    await scrollTo(2200);
    expect(queries.called).to.equal(false);
    expect(changes).to.have.length(0);
    expect(progress(bar)).to.equal(1);
  });
});

describe('blog-header-c2 share modal', () => {
  const originalUrl = window.location.href;
  let fetchStub;
  let clipboardStub;
  let writeText;
  let clock;

  beforeEach(() => {
    fetchStub = mockFetch();
    writeText = stub().resolves();
    clipboardStub = stub(navigator, 'clipboard').value({ writeText });
  });

  afterEach(async () => {
    await cleanup();
    window.history.replaceState(null, '', originalUrl);
    clock?.restore();
    clock = null;
    clipboardStub.restore();
    fetchStub.restore();
  });

  it('derives the share url from the canonical link', () => {
    const link = document.createElement('link');
    link.rel = 'canonical';
    link.href = 'https://business.adobe.com/blog/post';
    link.className = 'blog-header-test-metadata';
    document.head.append(link);
    expect(getShareUrl()).to.equal('https://business.adobe.com/blog/post');
    expect(getShareData().url).to.equal('https://business.adobe.com/blog/post');
  });

  [
    'https://business.adobe.com/blog/post?ref=article&lang=en#details',
    'http://example.test/blog/post?ref=article#details',
    '/blog/post?ref=article#details',
    './post?ref=article#details',
  ].forEach((canonical) => {
    it(`preserves the valid canonical share URL ${canonical}`, () => {
      const link = document.createElement('link');
      link.rel = 'canonical';
      link.setAttribute('href', canonical);
      link.className = 'blog-header-test-metadata';
      document.head.append(link);
      expect(getShareUrl()).to.equal(new URL(canonical, document.baseURI).href);
      expect(window.lana.log.called).to.equal(false);
    });
  });

  // eslint-disable-next-line no-script-url -- Verify rejection of executable URL schemes.
  ['javascript:void(0)', 'data:text/html,example', 'https://[invalid'].forEach((canonical) => {
    it(`logs and rejects the invalid canonical share URL ${canonical}`, () => {
      const link = document.createElement('link');
      link.rel = 'canonical';
      link.setAttribute('href', canonical);
      link.className = 'blog-header-test-metadata';
      document.head.append(link);
      expect(getShareUrl()).to.equal(originalUrl);
      expect(window.lana.log.calledOnce).to.equal(true);
      expect(window.lana.log.firstCall.args[0]).to.contain('canonical share URL');
    });
  });

  it('keeps location-derived share URLs out of HTML parsing', async () => {
    const marker = 'blog-share-location-probe';
    const payload = `"><img src=x data-probe="${marker}" onerror="void 0">`;
    const url = new URL(originalUrl);
    url.searchParams.set('article', payload);
    const previewParams = ['milolibs', 'martech', 'mep', 'georouting'];
    previewParams.forEach((param) => url.searchParams.set(param, 'preview'));
    url.hash = payload;
    window.history.replaceState(null, '', url.href);
    previewParams.forEach((param) => url.searchParams.delete(param));
    url.hash = '';
    const shareUrl = url.href;
    const { insertAdjacentHTML } = Element.prototype;
    const htmlStub = stub(Element.prototype, 'insertAdjacentHTML').callsFake(function insert(position, html) {
      return insertAdjacentHTML.call(this, position, html);
    });
    try {
      const dialog = await openShareModal();
      expect(getShareUrl()).to.equal(shareUrl);
      expect(htmlStub.getCalls().some((call) => call.args[1].includes(marker))).to.equal(false);
      expect(dialog.querySelector('[data-probe]')).not.to.exist;
      const x = dialog.querySelector('a[aria-label="Share on X"]');
      expect(new URL(x.href).searchParams.get('url')).to.equal(shareUrl);
      const linkedin = dialog.querySelector('a[aria-label="Share on LinkedIn"]');
      expect(new URL(linkedin.href).searchParams.get('url')).to.equal(shareUrl);
      const email = dialog.querySelector('a[aria-label="Share via email"]');
      expect(new URL(email.href).searchParams.get('body')).to.equal(shareUrl);
      dialog.querySelector('.blog-share-copy').click();
      await waitFor(() => writeText.calledOnce);
      expect(writeText.firstCall.args[0]).to.equal(shareUrl);
    } finally {
      htmlStub.restore();
    }
  });

  [
    'https://business.adobe.com/blog/media_share.png?width=1200&format=webp#preview',
    '//business.adobe.com/blog/media_share.png?width=1200&format=webp#preview',
    '/blog/media_share.png?width=1200&format=webp#preview',
  ].forEach((image) => {
    it(`uses the current page origin for the share image ${image}`, () => {
      setMetadata('og:image', image);
      expect(getShareData().image)
        .to.equal(`${window.location.origin}/blog/media_share.png?width=1200&format=webp#preview`);
    });
  });

  it('resolves page-relative share images against the current page', () => {
    setMetadata('og:image', './media_share.png?width=1200');
    expect(getShareData().image)
      .to.equal(new URL('./media_share.png?width=1200', window.location.href).href);
  });

  it('omits the share image when no image metadata is authored', () => {
    expect(getShareData().image).to.equal('');
  });

  it('logs invalid share image URLs without preventing sharing', () => {
    setMetadata('og:image', 'https://[invalid');
    const data = getShareData();
    expect(data.image).to.equal('');
    expect(window.lana.log.calledOnce).to.equal(true);
    expect(window.lana.log.firstCall.args[0]).to.contain('Invalid share image URL');
    expect(data.url).to.equal(getShareUrl());
  });

  it('opens a modal with the preview card and share actions', async () => {
    setMetadata('og:image', 'https://business.adobe.com/blog/media_share.png?width=1200');
    setMetadata('og:image:alt', 'Article preview');
    const trigger = document.createElement('button');
    trigger.className = 'blog-header-test-trigger';
    document.body.append(trigger);
    const dialog = await openShareModal(trigger);
    expect(dialog).to.exist;
    expect(dialog.classList.contains('blog-share-modal')).to.equal(true);
    const image = dialog.querySelector('.blog-share-card-image');
    expect(image.src).to.equal(`${window.location.origin}/blog/media_share.png?width=1200`);
    expect(image.alt).to.equal('Article preview');
    expect(dialog.querySelector('.blog-share-heading').textContent).to.equal('Share post');
    expect(dialog.querySelector('.blog-share-heading').classList.contains('heading-5')).to.equal(true);
    expect(dialog.querySelector('.dialog-close').getAttribute('aria-label')).to.equal('Close share dialog');
    const actions = dialog.querySelectorAll('.blog-share-action');
    expect(actions.length).to.equal(4);
    expect([...actions].map((action) => action.getAttribute('aria-label')))
      .to.deep.equal(['Share on X', 'Share via email', 'Share on LinkedIn', 'Copy link']);
    expect([...actions].map((action) => action.getAttribute('title')))
      .to.deep.equal(['Share on X', 'Share via email', 'Share on LinkedIn', 'Copy link']);
    expect(dialog.querySelector('.blog-share-action [data-icon="linkedin"]')).to.exist;
    expect(dialog.querySelectorAll('.blog-share-action title').length).to.equal(0);
  });

  // W15 measured C1's article header sending "X X Logo-1--Project Fizzion what" for its X link.
  it('labels each share action for analytics in milo\'s link format, under the article title', async () => {
    const { block } = buildBlock();
    block.querySelector('h1').textContent = 'Project Fizzion: what happens when designers get to shape AI?';
    const dialog = await openShareModal();
    expect([...dialog.querySelectorAll('.blog-share-action')].map((a) => a.getAttribute('daa-ll')))
      .to.deep.equal([
        'Share on X-1--Project Fizzion what',
        'Share via email-2--Project Fizzion what',
        'Share on LinkedIn-3--Project Fizzion what',
        'Copy link-4--Project Fizzion what',
      ]);
  });

  it('keeps the analytics labels English when the share labels are localized', async () => {
    const { placeholders: configured } = getConfig();
    const german = {
      'blog-share-x': 'Auf X teilen',
      'blog-share-email': 'Per E-Mail teilen',
      'blog-share-linkedin': 'Auf LinkedIn teilen',
      'blog-share-copy-link': 'Link kopieren',
    };
    const stubs = Object.entries(german).map(([key, value]) => stub(configured, key).value(value));
    try {
      setMetadata('blog-share-platforms', 'linkedin, copy');
      buildBlock();
      const dialog = await openShareModal();
      const actions = [...dialog.querySelectorAll('.blog-share-action')];
      expect(actions.map((a) => [a.getAttribute('aria-label'), a.getAttribute('title'), a.getAttribute('daa-ll')]))
        .to.deep.equal([
          ['Auf LinkedIn teilen', 'Auf LinkedIn teilen', 'Share on LinkedIn-1--Title of the article'],
          ['Link kopieren', 'Link kopieren', 'Copy link-2--Title of the article'],
        ]);
    } finally {
      stubs.forEach((s) => s.restore());
    }
  });

  it('lightens the curtain behind the share dialog and leaves other modal curtains alone', async () => {
    const style = document.createElement('style');
    style.textContent = `${c2StylesCss}\n${modalCss}\n${blogHeaderCss}`;
    document.head.append(style);
    const other = document.createElement('div');
    other.className = 'dialog-modal';
    const otherCurtain = document.createElement('div');
    otherCurtain.className = 'modal-curtain is-open';
    try {
      const dialog = await openShareModal();
      const curtain = dialog.nextElementSibling;
      expect(curtain.matches('.modal-curtain.is-open')).to.equal(true);
      expect(getComputedStyle(curtain).backgroundColor).to.equal('rgba(0, 0, 0, 0.48)');
      document.body.append(other, otherCurtain);
      expect(getComputedStyle(otherCurtain).backgroundColor).to.equal('rgba(50, 50, 50, 0.8)');
    } finally {
      other.remove();
      otherCurtain.remove();
      style.remove();
    }
  });

  [
    [375, 'ltr', { top: '8px', right: '8px' }],
    [1023, 'ltr', { top: '8px', right: '8px' }],
    [1024, 'ltr', { top: '16px', right: '16px' }],
    [1440, 'rtl', { top: '16px', left: '16px' }],
  ].forEach(([width, dir, inset]) => {
    it(`draws the share dialog's close button to the design at ${width}px (${dir})`, async () => {
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      const originalDir = document.documentElement.getAttribute('dir');
      const style = document.createElement('style');
      style.textContent = `${c2StylesCss}\n${modalCss}\n${blogHeaderCss}`;
      document.head.append(style);
      try {
        document.documentElement.setAttribute('dir', dir);
        await setViewport({ width, height: 900 });
        const dialog = await openShareModal();
        const close = dialog.querySelector('button.dialog-close');
        const s = getComputedStyle(close);
        const { width: w, height: h } = close.getBoundingClientRect();
        expect([w, h]).to.deep.equal([32, 32]);
        expect(s.backgroundColor).to.equal('rgba(0, 0, 0, 0.04)');
        expect(`${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor}`)
          .to.equal('1px solid rgba(0, 0, 0, 0.08)');
        expect(s.borderTopLeftRadius).to.equal('6px');
        expect(getComputedStyle(close, '::before').width).to.equal('16px');
        Object.entries(inset).forEach(([side, value]) => expect(s[side]).to.equal(value));
      } finally {
        style.remove();
        if (originalDir === null) document.documentElement.removeAttribute('dir');
        else document.documentElement.setAttribute('dir', originalDir);
        await setViewport(viewport);
      }
    });
  });

  [
    [375, ['18px', '20px', '-0.2px'], 16, ['14px', '18px', 'rgba(0, 0, 0, 0.64)']],
    [1023, ['18px', '20px', '-0.2px'], 16, ['14px', '18px', 'rgba(0, 0, 0, 0.64)']],
    [1024, ['24px', '24px', '-0.48px'], 24, ['16px', '20px', 'rgb(0, 0, 0)']],
  ].forEach(([width, headingType, cardToIcons, cardType]) => {
    it(`sets the share dialog's heading and spacing to the design at ${width}px`, async () => {
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      const style = document.createElement('style');
      style.textContent = `${c2StylesCss}\n${modalCss}\n${blogHeaderCss}`;
      document.head.append(style);
      try {
        await setViewport({ width, height: 900 });
        const dialog = await openShareModal();
        const heading = dialog.querySelector('.blog-share-heading');
        const s = getComputedStyle(heading);
        // The heading is set in the display face at its heaviest weight.
        expect([s.fontSize, s.lineHeight, s.letterSpacing]).to.deep.equal(headingType);
        expect(s.fontWeight).to.equal('900');
        expect(s.fontFamily).to.contain('Adobe Clean Display');
        const text = getComputedStyle(dialog.querySelector('.blog-share-card-text'));
        expect([text.fontSize, text.lineHeight, text.color]).to.deep.equal(cardType);
        const card = dialog.querySelector('.blog-share-card').getBoundingClientRect();
        const actions = dialog.querySelector('.blog-share-actions').getBoundingClientRect();
        expect(card.top - heading.getBoundingClientRect().bottom).to.equal(16);
        expect(actions.top - card.bottom).to.equal(cardToIcons);
      } finally {
        style.remove();
        await setViewport(viewport);
      }
    });
  });

  it('shadows the share dialog to the design', async () => {
    const style = document.createElement('style');
    style.textContent = `${c2StylesCss}\n${modalCss}\n${blogHeaderCss}`;
    document.head.append(style);
    try {
      const dialog = await openShareModal();
      expect(getComputedStyle(dialog).boxShadow).to.equal('rgba(0, 0, 0, 0.08) 8px 8px 8px 0px');
    } finally {
      style.remove();
    }
  });

  // Figma SM (24 by 20) is the phone dialog up to 1023; modal.css alone switches to 40 at 768.
  [
    [375, '24px 20px'],
    [768, '24px 20px'],
    [1023, '24px 20px'],
    [1024, '40px'],
  ].forEach(([width, padding]) => {
    it(`pads the share dialog to the design at ${width}px`, async () => {
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      const style = document.createElement('style');
      // On the page modal.css loads when the dialog first opens, after the header's stylesheet.
      style.textContent = `${c2StylesCss}\n${blogHeaderCss}\n${modalCss}`;
      document.head.append(style);
      try {
        await setViewport({ width, height: 900 });
        const dialog = await openShareModal();
        expect(getComputedStyle(dialog).padding).to.equal(padding);
      } finally {
        style.remove();
        await setViewport(viewport);
      }
    });
  });

  [
    [375, '32px'],
    [1023, '32px'],
    [1024, '48px'],
  ].forEach(([width, iconSize]) => {
    it(`sizes the share tile icons to the design at ${width}px`, async () => {
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      const style = document.createElement('style');
      style.textContent = `${c2StylesCss}\n${modalCss}\n${blogHeaderCss}`;
      document.head.append(style);
      try {
        await setViewport({ width, height: 900 });
        const dialog = await openShareModal();
        const icons = [...dialog.querySelectorAll('.blog-share-action svg')];
        expect(icons.length).to.equal(4);
        icons.forEach((icon) => {
          const { width: w, height: h } = getComputedStyle(icon);
          expect([w, h]).to.deep.equal([iconSize, iconSize]);
        });
      } finally {
        style.remove();
        await setViewport(viewport);
      }
    });
  });

  [
    { metadata: 'og:title', selector: '.blog-share-card-title strong' },
    { metadata: 'og:description', selector: '.blog-share-card-desc' },
    { metadata: 'description', selector: '.blog-share-card-desc' },
  ].forEach(({ metadata, selector }) => {
    it(`renders ${metadata} as text rather than HTML in the share card`, async () => {
      const value = '<img src=x onerror="void 0"> & Article';
      setMetadata(metadata, value);
      const dialog = await openShareModal();
      const element = dialog.querySelector(selector);
      expect(element).to.exist;
      expect(element.textContent).to.equal(value);
      expect(element.children.length).to.equal(0);
    });
  });

  it('renders the document title fallback as text rather than HTML in the share card', async () => {
    const originalTitle = document.title;
    const value = '<img src=x onerror="void 0"> & Article';
    try {
      document.title = value;
      const dialog = await openShareModal();
      const title = dialog.querySelector('.blog-share-card-title strong');
      expect(title.textContent).to.equal(value);
      expect(title.children.length).to.equal(0);
    } finally {
      document.title = originalTitle;
    }
  });

  it('honors authored share order without duplicate actions', async () => {
    setMetadata('blog-share-platforms', 'copy, email, copy, unsupported, x');
    const dialog = await openShareModal();
    const actions = dialog.querySelectorAll('.blog-share-action');
    expect([...actions].map((action) => action.getAttribute('aria-label')))
      .to.deep.equal(['Copy link', 'Share via email', 'Share on X']);
    expect([...actions].every((action) => action.querySelector('svg').childElementCount > 0))
      .to.equal(true);
  });

  it('omits copy when the Clipboard API is unavailable', async () => {
    clipboardStub.value(undefined);
    const dialog = await openShareModal();
    expect(dialog.querySelectorAll('.blog-share-action').length).to.equal(3);
    expect(dialog.querySelectorAll('.blog-share-copy').length).to.equal(0);
  });

  it('reuses the same dialog for concurrent and repeated opens', async () => {
    const [first, second] = await Promise.all([openShareModal(), openShareModal()]);
    expect(first === second).to.equal(true);
    expect(await openShareModal() === first).to.equal(true);
    expect(document.querySelectorAll('#blog-share-modal').length).to.equal(1);
  });

  it('restores trigger focus through the shared modal lifecycle, not a global event', async () => {
    const trigger = document.createElement('button');
    trigger.className = 'blog-header-test-trigger';
    document.body.append(trigger);
    trigger.focus();
    const dialog = await openShareModal(trigger);
    const focused = document.activeElement;
    window.dispatchEvent(new Event('milo:modal:closed'));
    expect(document.activeElement === focused).to.equal(true);
    await closeModal(dialog);
    expect(document.activeElement === trigger).to.equal(true);
    expect(trigger.hasAttribute('data-is-modal-trigger')).to.equal(false);
    const reopened = await openShareModal(trigger);
    expect(reopened === dialog).to.equal(false);
  });

  it('copies the share URL and clears localized success feedback', async () => {
    const dialog = await openShareModal();
    clock = useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const button = dialog.querySelector('.blog-share-copy');
    const feedback = dialog.querySelector('.blog-share-feedback');
    const status = dialog.querySelector('.blog-share-status');
    button.click();
    await clock.tickAsync(0);
    expect(writeText.calledOnceWithExactly(getShareUrl())).to.equal(true);
    expect(feedback.textContent).to.equal('Link copied');
    expect(status.textContent).to.equal('Link copied');
    expect(button.classList.contains('blog-share-copied')).to.equal(true);
    await clock.tickAsync(3000);
    expect(feedback.textContent).to.equal('');
    expect(button.classList.contains('blog-share-copied')).to.equal(false);
    expect(status.textContent).to.equal('Link copied');
  });

  it('keeps a persistent status region separate from the decorative badge', async () => {
    const dialog = await openShareModal();
    const feedback = dialog.querySelector('.blog-share-feedback');
    const status = dialog.querySelector('.blog-share-status');
    expect(feedback.getAttribute('aria-hidden')).to.equal('true');
    expect(feedback.hasAttribute('role')).to.equal(false);
    expect(status.getAttribute('role')).to.equal('status');
    expect(status.getAttribute('aria-live')).to.equal('polite');
    expect(status.classList.contains('sr-only')).to.equal(true);
    expect(getComputedStyle(status).display).not.to.equal('none');
  });

  it('loads the share icons from federal', async () => {
    const dialog = await openShareModal();
    const names = [...dialog.querySelectorAll('.blog-share-action svg')].map((svg) => svg.dataset.icon);
    expect(names).to.deep.equal(['twitter', 'email', 'linkedin', 'link']);
  });

  it('marks decorative share icons as hidden from assistive technology', async () => {
    const dialog = await openShareModal();
    const icons = dialog.querySelectorAll('.blog-share-action svg');
    expect(icons.length).to.equal(4);
    expect([...icons].every((svg) => svg.getAttribute('aria-hidden') === 'true'
      && svg.getAttribute('focusable') === 'false')).to.equal(true);
  });

  it('clears previous copy feedback and announces a clipboard failure', async () => {
    const dialog = await openShareModal();
    clock = useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const button = dialog.querySelector('.blog-share-copy');
    const feedback = dialog.querySelector('.blog-share-feedback');
    const status = dialog.querySelector('.blog-share-status');
    button.click();
    await clock.tickAsync(0);
    writeText.rejects(new Error('permission denied'));
    button.click();
    expect(feedback.textContent).to.equal('');
    expect(status.textContent).to.equal('');
    await clock.tickAsync(0);
    expect(feedback.textContent).to.equal('Copy failed');
    expect(status.textContent).to.equal('Copy failed');
    expect(button.classList.contains('blog-share-copied')).to.equal(false);
    await clock.tickAsync(3000);
    expect(feedback.textContent).to.equal('');
  });
});

describe('blog-header-c2 C2 routing', () => {
  let fetchStub;

  beforeEach(() => {
    fetchStub = mockFetch();
  });

  afterEach(async () => {
    await cleanup();
    fetchStub.restore();
    setConfig(suiteConfig);
  });

  it('loads the block from the Milo C2 directory on a foundation=c2 page', async () => {
    setConfig({
      codeRoot: '/libs',
      miloLibs: '/libs',
      locales: { '': { ietf: 'en-US', tk: 'hah7vzn.css' } },
    });
    const foundation = document.createElement('meta');
    foundation.name = 'foundation';
    foundation.content = 'c2';
    document.head.append(foundation);
    const { block } = buildBlock();
    const cssHref = '/libs/forge/blocks/blog-header-c2/blog-header-c2.css';
    try {
      await loadBlock(block);

      expect(block.dataset.reason).to.be.undefined;
      expect(block.dataset.blockStatus).to.equal('loaded');
      expect(document.querySelector(`link[href="${cssHref}"]`)).to.exist;
    } finally {
      foundation.remove();
      document.querySelector(`link[href="${cssHref}"]`)?.remove();
    }
  });
});

describe('blog-header-c2 generated navigation on a slow network', () => {
  const fixtures = '/test/forge/blocks/blog-header-c2/mocks/slow-navigation';
  const headerCssHref = '/libs/forge/blocks/blog-header-c2/blog-header-c2.css';
  let fetchStub;
  let stylesheet;
  let originalMep;
  let originalViewport;

  beforeEach(() => {
    originalViewport = { width: window.innerWidth, height: window.innerHeight };
    originalMep = getConfig().mep;
    stylesheet = document.createElement('style');
    stylesheet.textContent = c2StylesCss;
    document.head.append(stylesheet);
    fetchStub = mockFetch();
  });

  afterEach(async () => {
    await cleanup();
    getConfig().mep = originalMep;
    delete window.slowNavigation;
    document.head.querySelectorAll(`link[href^="${fixtures}/"], link[href="${headerCssHref}"]`)
      .forEach((link) => link.remove());
    stylesheet.remove();
    fetchStub.restore();
    await setViewport(originalViewport);
  });

  // A page as milo loads it: the header alone in its section, then the article, no navigation.
  function buildPage() {
    const main = document.createElement('main');
    const words = `<p>${'word '.repeat(80)}</p>`;
    main.innerHTML = '<div><div class="blog-header-c2">'
      + '<div><div><h1>Title of the article</h1></div></div>'
      + '<div><div>Summary of the article</div></div></div></div>'
      + `<div>${words}<h2>First section</h2>${words}<h2>Second section</h2>${words}</div>`;
    document.body.append(main);
    return main;
  }

  [
    { device: 'phone', width: 390 },
    { device: 'desktop', width: 1280 },
  ].forEach(({ device, width }) => {
    it(`reveals the article in its place while the navigation module loads at ${width}px`, async () => {
      await setViewport({ width, height: 800 });
      let started;
      let release;
      const moduleStarted = new Promise((resolve) => { started = resolve; });
      window.slowNavigation = { started, loaded: new Promise((resolve) => { release = resolve; }) };
      getConfig().mep = {
        ...originalMep,
        blocks: { 'blog-side-navigation-c2': `${fixtures}/${device}` },
      };
      const main = buildPage();
      const [headerSection, article] = main.children;
      const place = () => {
        const { top, left, width: articleWidth } = article.getBoundingClientRect();
        const gap = top - headerSection.getBoundingClientRect().bottom;
        return { left, width: articleWidth, gap };
      };
      let atReveal;
      let revealed;
      const articleRevealed = new Promise((resolve) => { revealed = resolve; });
      // What the reader first sees: the article the moment milo removes its loading status.
      const observer = new MutationObserver(() => {
        if (atReveal || article.hasAttribute('data-status')) return;
        const navigation = main.querySelector('.blog-side-navigation-c2');
        atReveal = {
          ...place(),
          classes: [...article.classList],
          rows: main.style.getPropertyValue('--blog-c2-side-navigation-pending-rows'),
          position: navigation && getComputedStyle(navigation).position,
        };
        revealed();
      });
      observer.observe(article, { attributes: true, attributeFilter: ['data-status'] });

      const loading = loadArea(main);
      await moduleStarted;
      // The navigation module only finishes once released, so what the article shows when it
      // reveals does not depend on this wait. The wait only gives an article that does not wait
      // for the navigation the time to reveal first.
      await Promise.race([articleRevealed, delay(500)]);
      release();
      await loading;
      observer.disconnect();
      document.dispatchEvent(new Event(MILO_EVENTS.DEFERRED));
      await waitFor(() => main.querySelector('.blog-side-navigation-c2 nav a'));
      const built = place();

      if (width < 1024) {
        expect(atReveal.gap).to.be.closeTo(built.gap, 1);
      } else {
        expect(atReveal.left).to.be.closeTo(built.left, 1);
        expect(atReveal.width).to.be.closeTo(built.width, 1);
      }
      expect(atReveal.classes).to.include.members(['blog-article-section', 'blog-article-start']);
      expect(atReveal.rows).to.equal('2');
      expect(atReveal.position).to.equal('absolute');
    });
  });
});

describe('blog-header-c2 authoring shapes', () => {
  const hero = '<picture><img src="/hero.png" alt="Hero" width="800" height="450"></picture>';
  const authorRow = '<div><div><p><a href="/blog/authors/rachel">Rachel Thornton</a></p><p>Author Title</p></div></div>';
  const contentRow = (title, media = '') => `<div><div><h1>${title}</h1><p>Summary of the article</p></div><div>${media}</div></div>`;
  const viewportRow = (keyword) => `<div><div>${keyword}</div></div>`;
  let stylesheet;
  let fetchStub;
  let originalViewport;

  function buildC2Block(rows) {
    const main = document.createElement('main');
    const section = document.createElement('div');
    section.className = 'section';
    const block = document.createElement('div');
    block.className = 'blog-header-c2';
    block.innerHTML = rows.join('');
    section.append(block);
    main.append(section);
    document.body.append(main);
    return block;
  }

  const isBeside = (block) => {
    const title = block.querySelector('.blog-header-title').getBoundingClientRect();
    const media = block.querySelector('.blog-header-media').getBoundingClientRect();
    return media.left >= title.right;
  };

  beforeEach(() => {
    originalViewport = { width: window.innerWidth, height: window.innerHeight };
    stylesheet = document.createElement('style');
    stylesheet.textContent = `${c2StylesCss}\n${blogHeaderCss}`;
    document.head.append(stylesheet);
    fetchStub = mockFetch();
  });

  afterEach(async () => {
    await cleanup();
    stylesheet.remove();
    fetchStub.restore();
    await setViewport(originalViewport);
  });

  it('renders the one-column shape Forge writes as before, with no media and no grid', async () => {
    await setViewport({ width: 1440, height: 900 });
    const { block } = buildBlock();
    await init(block);
    const parts = [...block.querySelectorAll('.blog-header-eyebrow, .blog-header-title, .blog-header-summary, .blog-header-byline')];
    expect(parts.map((part) => part.className.split(' ')[0])).to.deep.equal([
      'blog-header-eyebrow', 'blog-header-title', 'blog-header-summary', 'blog-header-byline',
    ]);
    expect(block.querySelector('.blog-header-title h1').classList.contains('heading-2')).to.be.true;
    expect(block.querySelector('.blog-header-media')).to.not.exist;
    expect(getComputedStyle(block).display).to.equal('flex');
  });

  [375, 900, 1023, 1024, 1440].forEach((width) => {
    it(`renders the C2 shape without media like the one-column shape at ${width}px`, async () => {
      await setViewport({ width, height: 900 });
      const block = buildC2Block([contentRow('Title of the article'), authorRow]);
      await init(block);
      expect(block.querySelector('.blog-header-title h1').textContent).to.equal('Title of the article');
      expect(block.querySelector('.blog-header-summary p').textContent).to.equal('Summary of the article');
      expect(block.querySelectorAll('.blog-header-author').length).to.equal(1);
      expect(block.querySelector('.blog-header-media')).to.not.exist;
      expect(getComputedStyle(block).display).to.equal('flex');
    });

    it(`places authored media ${width < 1024 ? 'after the byline' : 'beside the text'} at ${width}px`, async () => {
      await setViewport({ width, height: 900 });
      const block = buildC2Block([contentRow('Title of the article', hero), authorRow]);
      await init(block);
      const media = block.querySelector('.blog-header-media');
      expect(media.querySelector('picture img').getAttribute('src')).to.equal('/hero.png');
      if (width < 1024) {
        const byline = block.querySelector('.blog-header-byline').getBoundingClientRect();
        expect(media.getBoundingClientRect().top).to.be.at.least(byline.bottom);
      } else {
        expect(isBeside(block)).to.be.true;
      }
    });
  });

  it('ignores a right cell without media, such as a colour', async () => {
    await setViewport({ width: 1440, height: 900 });
    const block = buildC2Block([contentRow('Title of the article', '#1a1a1a'), authorRow]);
    await init(block);
    expect(!!block.querySelector('.blog-header-media')).to.be.false;
    expect(block.textContent).to.not.contain('#1a1a1a');
    expect(getComputedStyle(block).display).to.equal('flex');
  });

  it('stacks the byline beside a hero at 1440px so author names do not break', async () => {
    await setViewport({ width: 1440, height: 900 });
    const block = buildC2Block([contentRow('Title of the article', hero), authorRow, authorRow]);
    await init(block);
    const [first, second] = [...block.querySelectorAll('.blog-header-author')]
      .map((author) => author.getBoundingClientRect());
    expect(second.top).to.be.at.least(first.bottom);
    expect(getComputedStyle(block.querySelector('.blog-header-byline')).flexDirection).to.equal('column');
  });

  it('swaps to the desktop-viewport content at 1280px and keeps one byline', async () => {
    await setViewport({ width: 1279, height: 900 });
    const block = buildC2Block([
      viewportRow('mobile-viewport'), contentRow('Mobile title'), authorRow,
      viewportRow('desktop-viewport'), contentRow('Desktop title', hero),
    ]);
    await init(block);
    expect(block.querySelector('.blog-header-title h1').textContent).to.equal('Mobile title');
    expect(block.querySelector('.blog-header-media')).to.not.exist;

    await setViewport({ width: 1280, height: 900 });
    await waitFor(() => block.querySelector('.blog-header-media'));
    expect(block.querySelector('.blog-header-title h1').textContent).to.equal('Desktop title');
    expect(block.querySelectorAll('.blog-header-title h1').length).to.equal(1);
    expect(block.querySelectorAll('.blog-header-byline').length).to.equal(1);
    expect(block.querySelectorAll('.blog-header-author').length).to.equal(1);
  });
});
