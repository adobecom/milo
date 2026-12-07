import {
  createTag, getConfig, getFederatedContentRoot, getMetadata, getViewportContent, loadBlock,
  loadLink, loadTemplate, MILO_EVENTS, VIEWPORT_KEYWORDS,
} from '../../../utils/utils.js';
import { decorateBlockText, decorateViewportContent } from '../../../utils/decorate.js';
import { buildShareButton } from './blog-share.js';
import {
  copyMedia, getArticleBlocks, getBlogSections, getReadingTime, groupHeader, parseDate,
  readingTimePlaceholder, setPlaceholderText,
} from './blog-utils.js';

const SOCIAL_PLATFORMS = {
  'linkedin.com': { name: 'LinkedIn', icon: 'linkedin' },
  'twitter.com': { name: 'X', icon: 'twitter' },
  'x.com': { name: 'X', icon: 'twitter' },
  'facebook.com': { name: 'Facebook', icon: 'facebook' },
  'instagram.com': { name: 'Instagram', icon: 'instagram' },
};

function logError(message) {
  window.lana?.log(`Blog header: ${message}`, { tags: 'blog-header-c2', errorType: 'e' });
}

function logSchemaError(message) {
  window.lana?.log(`Blog schema: ${message}`, { tags: 'blog-schema', severity: 'warning' });
}

function httpUrl(value, base) {
  try {
    const url = new URL(value, base);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url;
  } catch (error) {
    logSchemaError(`invalid URL: ${value}`);
    return null;
  }
  logSchemaError(`unsupported URL protocol: ${value}`);
  return null;
}

function resolveSocialPlatform(value) {
  const url = httpUrl(value);
  if (!url) return undefined;
  const domain = Object.keys(SOCIAL_PLATFORMS).find((host) => (
    url.hostname === host || url.hostname.endsWith(`.${host}`)
  ));
  return SOCIAL_PLATFORMS[domain];
}

function getSchemaUrl(value, doc = document, base = window.location.href) {
  const canonical = doc.head.querySelector('link[rel="canonical"]')?.getAttribute('href')
    || doc.head.querySelector('meta[property="og:url"]')?.content;
  const canonicalUrl = httpUrl(canonical || base, base);
  if (!canonicalUrl) return null;
  const url = httpUrl(value || canonicalUrl.href, base);
  if (!url) return null;
  // Relative author links on previews must identify the production author.
  if (url.origin === new URL(base).origin) {
    url.protocol = canonicalUrl.protocol;
    url.host = canonicalUrl.host;
    url.port = canonicalUrl.port;
  }
  url.search = '';
  url.hash = '';
  return url.href;
}

function getPersonSchema(author, pageUrl) {
  if (!pageUrl) return null;
  const decorated = author.querySelector('.blog-author-name');
  const rows = [...author.querySelectorAll(':scope > div > div')].filter((row) => (
    !row.querySelector('picture, img')
    && !/^#[0-9a-fA-F]{3,6}(?:\s*,\s*#[0-9a-fA-F]{3,6})?$/.test(row.textContent.trim())
  ));
  const socialIndex = rows.findIndex((row) => [...row.querySelectorAll('a')]
    .some((link) => resolveSocialPlatform(link.href)));
  const textRows = socialIndex < 0 ? rows : rows.slice(0, socialIndex);
  const name = (decorated || textRows[0])?.textContent.trim();
  if (!name) {
    logSchemaError(`author profile has no name: ${pageUrl}`);
    return null;
  }
  if (/\s(?:and|&)\s/i.test(name) || /-and-/i.test(new URL(pageUrl).pathname)) {
    logSchemaError(`combined author profile requires individual author pages: ${pageUrl}`);
    return null;
  }
  const schema = {
    '@type': 'Person',
    name,
    url: pageUrl,
    '@id': `${pageUrl}#person`,
    worksFor: { '@type': 'Organization', name: 'Adobe' },
  };
  const title = (decorated ? author.querySelector('.blog-author-title') : textRows[1])
    ?.textContent.trim();
  if (title) schema.jobTitle = title;
  const description = (decorated ? [...author.querySelectorAll('.blog-author-description')]
    : textRows.slice(2)).map((row) => row.textContent.trim()).filter(Boolean).join(' ');
  if (description) schema.description = description;
  const image = author.querySelector('picture img, img')?.getAttribute('src');
  const imageUrl = image && httpUrl(image, pageUrl);
  if (imageUrl) schema.image = imageUrl.href;
  const socialLinks = decorated
    ? author.querySelectorAll('.blog-author-social a:not([hidden])')
    : rows.slice(Math.max(socialIndex, 0)).flatMap((row) => [...row.querySelectorAll('a')]);
  const sameAs = [...new Set([...socialLinks].filter((link) => resolveSocialPlatform(link.href))
    .map((link) => link.href))];
  if (sameAs.length) schema.sameAs = sameAs;
  return schema;
}

function injectBlogSchema(type, schema) {
  let script = document.head.querySelector(`script[data-blog-schema="${type}"]`);
  if (!script) {
    script = document.createElement('script');
    script.type = 'application/ld+json';
    script.dataset.blogSchema = type;
    document.head.append(script);
  }
  script.textContent = JSON.stringify({ '@context': 'https://schema.org', ...schema });
}

/* Author profile resolution */

const profileCache = new Map();

function resolveUrl(value, base) {
  try {
    return new URL(value, base).href;
  } catch (e) {
    return value;
  }
}

function getProfileData(doc, profileUrl) {
  const author = doc.querySelector('.blog-author');
  if (!author) {
    // Older profile pages have no blog-author block, just a photo and an h1 (as C1 reads them).
    const picture = doc.querySelector('picture') || doc.querySelector('img');
    if (!picture) return null;
    return {
      picture,
      name: doc.querySelector('h1')?.textContent.trim() || '',
      title: '',
      company: '',
      schema: null,
    };
  }
  const rows = [...author.querySelectorAll(':scope > div > div')].filter((row) => (
    !row.querySelector('picture, img')
    && !/^#[0-9a-fA-F]{3,6}(?:\s*,\s*#[0-9a-fA-F]{3,6})?$/.test(row.textContent.trim())
  ));
  const socialIndex = rows.findIndex((row) => [...row.querySelectorAll('a')]
    .some((link) => resolveSocialPlatform(link.href)));
  const [nameRow, titleRow] = socialIndex < 0 ? rows : rows.slice(0, socialIndex);
  const companyRow = socialIndex < 0
    ? rows[5] || rows[4]
    : rows.slice(socialIndex + 1).at(-1);
  let schema = null;
  if (doc.querySelectorAll('.blog-author').length === 1) {
    schema = getPersonSchema(author, getSchemaUrl(new URL(profileUrl).pathname));
  } else {
    logError(`author profile must describe a single author: ${profileUrl}`);
  }
  return {
    picture: author.querySelector('picture') || author.querySelector('img'),
    name: nameRow?.textContent.trim() || '',
    title: titleRow?.textContent.trim() || '',
    company: companyRow?.textContent.trim() || '',
    schema,
  };
}

function fetchAuthorProfile(profileUrl) {
  if (!profileCache.has(profileUrl)) {
    profileCache.set(profileUrl, (async () => {
      try {
        const url = new URL(profileUrl);
        url.search = '';
        url.hash = '';
        // Pages publish lowercase; fetch an authored "/authors/Jane-Doe" as C1 does.
        url.pathname = `${url.pathname.toLowerCase()}.plain.html`;
        const resp = await fetch(url.href);
        if (!resp.ok) {
          logError(`author profile responded ${resp.status} for ${profileUrl}`);
          return null;
        }
        const doc = new DOMParser().parseFromString(await resp.text(), 'text/html');
        const profile = getProfileData(doc, profileUrl);
        if (!profile) logError(`author profile has no blog-author block or photo: ${profileUrl}`);
        return profile;
      } catch (e) {
        logError(`author profile request failed for ${profileUrl}: ${e.message}`);
        return null;
      }
    })());
  }
  return profileCache.get(profileUrl);
}

function defaultAvatar() {
  return createTag('img', {
    class: 'blog-header-avatar',
    src: `${getFederatedContentRoot()}/federal/assets/svgs/adobe.svg`,
    alt: '',
    loading: 'lazy',
  });
}

function setAuthorMeta(info, details) {
  const text = details.filter(Boolean).join(' | ');
  if (!text) return;
  let meta = info.querySelector('.blog-header-author-meta');
  if (!meta) {
    meta = createTag('span', { class: 'blog-header-author-meta body-md' });
    info.append(meta);
  }
  meta.textContent = text;
}

/* An interactive link is only rendered once a usable accessible name exists. */
function createNameEl(name, href) {
  const el = (href && name)
    ? createTag('a', { class: 'blog-header-author-name label', href })
    : createTag('span', { class: 'blog-header-author-name label' });
  el.textContent = name ?? '';
  return el;
}

function getAuthorHref(href) {
  if (!href) return null;
  try {
    const { protocol } = new URL(href, window.location.href);
    if (protocol === 'https:' || protocol === 'http:') return href;
  } catch (e) {
    logError(`invalid author profile URL: ${e.message}`);
    return null;
  }
  logError('unsupported author profile URL protocol');
  return null;
}

async function loadAuthorProfile(profileUrl, data, avatar, info, linkEnabled) {
  const profile = await fetchAuthorProfile(profileUrl);
  if (!profile) return;
  if (!data.picture && profile.picture) {
    let clone = null;
    try {
      clone = copyMedia(profile.picture, profileUrl);
    } catch {
      // Reported below as an invalid image.
    }
    const img = clone?.tagName === 'IMG' ? clone : clone?.querySelector('img');
    if (!clone || img?.getAttribute('src') === 'about:error') {
      logError(`author profile image is invalid for ${profileUrl}`);
    } else {
      img?.classList.add('blog-header-avatar');
      avatar.replaceChildren(clone);
    }
  }
  if (data.needsName && profile.name) {
    info.querySelector('.blog-header-author-name')
      .replaceWith(createNameEl(profile.name, linkEnabled ? data.href : null));
  }
  // With author links off the byline keeps its authored details;
  // only the photo and a missing name are filled.
  if (!linkEnabled) return;
  setAuthorMeta(info, [
    data.details[0] || profile.title,
    data.details[1] || profile.company,
    ...data.details.slice(2),
  ]);
}

function getAuthorData(row) {
  const inner = row.querySelector(':scope > div') || row;
  const paragraphs = [...inner.querySelectorAll('p')]
    .filter((p) => !p.querySelector('picture'));
  const directLink = inner.querySelector(':scope > a');
  const nameIndex = directLink ? -1 : paragraphs.findIndex((p) => (
    p.querySelector('a') || p.textContent.trim()
  ));
  // A one-line cell has no paragraph: its text sits directly in the cell.
  const nameEl = paragraphs[nameIndex] || (paragraphs.length ? null : inner);
  const link = directLink || nameEl?.querySelector('a');
  const name = (link || nameEl)?.textContent.trim() || '';
  const href = getAuthorHref(link?.getAttribute('href'));
  const details = directLink ? paragraphs : paragraphs.slice(nameIndex + 1);
  const needsName = !!href
    && (!name || name === href || name === resolveUrl(href, window.location.href));

  return {
    picture: inner.querySelector('picture'),
    name,
    href,
    needsName,
    details: details.map((p) => p.textContent.trim()),
  };
}

function decorateAuthor(data, authorLinkEnabled) {
  const { picture, name, href, details, needsName } = data;
  const author = createTag('div', { class: 'blog-header-author' });
  const avatar = createTag('div', { class: 'blog-header-author-avatar' });
  const info = createTag('div', { class: 'blog-header-author-info' });

  info.append(createNameEl(name, authorLinkEnabled ? href : null));

  setAuthorMeta(info, details);

  avatar.append(picture || defaultAvatar());
  const enrichDetails = authorLinkEnabled && (!details[0] || !details[1]);
  if (href && (!picture || needsName || enrichDetails)) {
    const profileUrl = resolveUrl(href, window.location.href);
    loadAuthorProfile(profileUrl, data, avatar, info, authorLinkEnabled);
  }

  author.append(avatar, info);
  return author;
}

// Dates show month first, MM/DD/YYYY, on every page locale. The parts are the UTC day parseDate
// read, so neither the browser's locale nor its time zone moves them. A value parseDate can't read
// shows as authored, as text.
function buildDate(value) {
  const date = parseDate(value);
  if (!date) return document.createTextNode(value);
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const [month, day] = [date.getUTCMonth() + 1, date.getUTCDate()]
    .map((part) => String(part).padStart(2, '0'));
  const time = createTag('time', { datetime: `${year}-${month}-${day}` });
  time.textContent = `${month}/${day}/${year}`;
  return time;
}

function buildEyebrow(config, readingTime) {
  const eyebrow = createTag('p', { class: 'blog-header-eyebrow eyebrow' });
  // Each part keeps the page's direction, so the bar drawn before the read time stays between
  // the parts on an RTL page. Only its text is isolated, so English copy such as "7 min read"
  // keeps its order.
  const addPart = (name) => eyebrow
    .appendChild(createTag('span', { class: `blog-header-eyebrow-${name}` }))
    .appendChild(createTag('bdi'));
  const localize = (node, placeholder) => setPlaceholderText(node, placeholder, config)
    .catch((error) => logError(`placeholder ${placeholder.key} failed: ${error.message}`));

  const authoredStart = getMetadata('eyebrow-start');
  const published = getMetadata('publication-date');
  const updated = getMetadata('updated-date');
  if (authoredStart) {
    addPart('start').textContent = authoredStart;
  } else if (published || updated) {
    const start = addPart('start');
    if (published) start.append(buildDate(published));
    if (updated) {
      // Only an updated date carries a label. The placeholder value carries its own punctuation
      // (for example "Updated:"), so each locale places its colon.
      const label = document.createTextNode('');
      start.append(published ? ' [' : '[', label, ' ', buildDate(updated), ']');
      localize(label, { key: 'blog-updated', english: 'Updated:' });
    }
  }

  const authoredEnd = getMetadata('eyebrow-end');
  if (authoredEnd) addPart('end').textContent = authoredEnd;
  else if (readingTime > 0) localize(addPart('end'), readingTimePlaceholder(readingTime));
  return eyebrow;
}

// Returns the summary row, or null when it is empty and dropped.
function decorateSummary(row) {
  const cell = row?.querySelector(':scope > div');
  if (!cell) return row;
  if (!cell.textContent.trim() && !cell.querySelector('img, picture')) {
    row.remove();
    return null;
  }
  if (cell.querySelector(':scope > p')) {
    cell.replaceWith(...cell.childNodes);
  } else {
    cell.replaceWith(createTag('p', null, [...cell.childNodes]));
  }
  return row;
}

/* Authored shapes
 * C2: a content row (text: the <h1> and summary; media: optional hero), then one row per
 *     author. Viewport rows may precede each content row.
 * One column, as Forge writes today: the <h1> row, the summary row, then one row per author.
 * A second cell in any row means the C2 shape. */
const isViewportRow = (row) => VIEWPORT_KEYWORDS
  .some((keyword, index) => getViewportContent([row], keyword, index).delimiterIdx === 0);
const isContentRow = (row) => row.children.length > 1;

// Authors build the byline once, outside the viewport content. In the C2 shape only the rows
// after the first content row count; authors don't vary by viewport.
function takeAuthorRows(el) {
  const rows = [...el.children];
  const firstContent = rows.findIndex(isContentRow);
  const authorRows = firstContent < 0
    ? rows.slice(2)
    : rows.filter((row) => !isContentRow(row) && !isViewportRow(row));
  authorRows.forEach((row) => row.remove());
  if (firstContent < 0) return authorRows;
  const groupEnd = rows.findIndex((row, i) => i > firstContent
    && (isContentRow(row) || isViewportRow(row)));
  return groupEnd < 0 ? authorRows : authorRows.filter((row) => rows.indexOf(row) < groupEnd);
}

function splitContentRow(row) {
  const [text, mediaCell] = row.children;
  const heading = text.querySelector('h1, h2, h3, h4, h5, h6');
  const titleRow = createTag('div', null, createTag('div', null, heading || ''));
  const rest = [...text.childNodes].filter((node) => node.nodeType === Node.ELEMENT_NODE
    || node.textContent.trim());
  const summaryRow = rest.length ? createTag('div', null, createTag('div', null, rest)) : null;
  // Only media makes a hero; a colour or other text in the cell is ignored.
  const hasMedia = mediaCell?.querySelector('picture, img, video, a[href]');
  const media = hasMedia ? createTag('div', { class: 'blog-header-media' }, [...mediaCell.childNodes]) : null;
  return [titleRow, summaryRow, media];
}

function decorateContent(container) {
  const [first, second] = container.children;
  const [titleRow, authoredSummary, media] = first && isContentRow(first)
    ? splitContentRow(first) : [first, second, null];
  titleRow?.classList.add('blog-header-title');
  if (titleRow) decorateBlockText(titleRow, { heading: '2' });
  authoredSummary?.classList.add('blog-header-summary');
  const summaryRow = decorateSummary(authoredSummary);
  if (summaryRow) decorateBlockText(summaryRow, { body: 'lg' });
  container.replaceChildren(...[titleRow, summaryRow, media].filter(Boolean));
}

function buildByline(authorsData, config) {
  const authorLinkEnabled = getMetadata('article-author-link') !== 'off';
  const authors = createTag('div', { class: 'blog-header-authors' });
  authorsData.forEach((data) => authors.append(decorateAuthor(data, authorLinkEnabled)));
  return createTag('div', { class: 'blog-header-byline' }, [authors, buildShareButton(config)]);
}

async function decorateArticleSchema(el, authorsData) {
  const url = getSchemaUrl();
  if (!url) return;
  const bylineAuthors = authorsData.slice(0, 2);
  const profiles = await Promise.all(bylineAuthors.map(({ href }) => (
    href ? fetchAuthorProfile(resolveUrl(href, window.location.href)) : null
  )));
  if (!el.isConnected) return;
  const authors = [];
  profiles.forEach((profile, index) => {
    if (!profile?.schema) {
      // No page, or one that can't describe one person (a combined page): name them as the
      // byline shows them, unsplit. A byline still showing its link's URL names nobody.
      const { name, needsName } = bylineAuthors[index];
      const shown = needsName ? profile?.name : name;
      if (shown && !authors.some((person) => person.name === shown)) {
        authors.push({ '@type': 'Person', name: shown });
      }
      return;
    }
    if (authors.some((person) => person['@id'] === profile.schema['@id'])) {
      logError(`duplicate author profile omitted from schema: ${profile.schema.url}`);
      return;
    }
    authors.push({ ...profile.schema });
  });
  if (authors[1]) delete authors[1].description;
  injectBlogSchema('posting', {
    '@type': 'BlogPosting',
    headline: el.querySelector('h1')?.textContent.trim() || getMetadata('og:title') || document.title,
    url,
    author: authors,
  });
}

const dividerObservers = new WeakMap();

function decorateDividers(el) {
  if (el.classList.contains('no-dividers')) return;
  const headerSection = el.closest('.section');
  if (!headerSection) return;

  headerSection.classList.add('blog-divider-frame');
  const sections = [headerSection, ...getBlogSections(headerSection)];

  const findEndpoint = () => getBlogSections(headerSection).at(-1) || headerSection;

  let endpoint;
  const disconnectAll = () => {
    dividerObservers.get(headerSection)?.forEach((o) => o.disconnect());
    dividerObservers.delete(headerSection);
  };
  const updateFrame = (entries, observer) => {
    if (!el.isConnected || !headerSection.isConnected) {
      disconnectAll();
      return;
    }
    const nextEndpoint = findEndpoint();
    if (nextEndpoint !== endpoint) {
      if (endpoint && !sections.includes(endpoint)) observer.unobserve(endpoint);
      endpoint = nextEndpoint;
      observer.observe(endpoint);
    }
    const height = endpoint.getBoundingClientRect().bottom
      - headerSection.getBoundingClientRect().top;
    headerSection.style.setProperty('--blog-c2-header-divider-height', `${height}px`);
  };

  disconnectAll();
  const observer = new ResizeObserver(updateFrame);
  // Sections can be added or removed after load (e.g. personalization), which the
  // ResizeObserver can miss. Watch direct children of main (childList only, so no
  // attribute/style churn) and recompute on load so the dividers span the full article.
  const refresh = () => updateFrame([], observer);
  const mutationObserver = new MutationObserver(refresh);
  dividerObservers.set(headerSection, [observer, mutationObserver]);
  [...sections, headerSection.parentElement]
    .forEach((target) => observer.observe(target));
  updateFrame([], observer);
  mutationObserver.observe(headerSection.parentElement, { childList: true });
  window.addEventListener('load', refresh, { once: true });
}

// The article ends at its last block that takes up space: one not laid out yet, or hidden at this
// width, has no height and would end the article above where the reader is.
function measureArticleEnd(blocks) {
  for (let i = blocks.length - 1; i > 0; i -= 1) {
    const rect = blocks[i].getBoundingClientRect();
    if (rect.height) return rect;
  }
  return blocks[0].getBoundingClientRect();
}

let stopProgressBar;

function decorateProgressBar(el, main) {
  const headerSection = el.closest('.section');
  if (el.classList.contains('no-progress-bar') || !main || !headerSection) return;

  // One bar per page, in the body: a stacking context around the header would otherwise
  // let the article's images and videos paint over it.
  stopProgressBar?.();
  const bar = createTag('div', { class: 'blog-progress-bar', 'aria-hidden': 'true' });
  document.body.append(bar);
  let frame = 0;
  let discover = true;
  let articleBlocks = [];
  let lastProgress;

  const update = () => {
    frame = 0;
    if (!el.isConnected) {
      cleanup(); // eslint-disable-line no-use-before-define
      return;
    }
    if (discover) {
      articleBlocks = getArticleBlocks(headerSection);
      discover = false;
    }
    if (!articleBlocks.length) {
      if (!bar.hidden) bar.hidden = true;
      return;
    }
    const first = articleBlocks[0].getBoundingClientRect();
    const last = measureArticleEnd(articleBlocks);

    const globalNav = document.querySelector('.global-navigation')?.getBoundingClientRect().bottom || 0;
    // Preserve the reading range: copy starts below global navigation and ends in the viewport.
    const start = window.scrollY + first.top - globalNav;

    const distance = last.bottom + window.scrollY - window.innerHeight - start;
    const hidden = distance <= 0;
    if (bar.hidden !== hidden) bar.hidden = hidden;
    if (hidden) return;
    const progress = Math.min(1, Math.max(0, (window.scrollY - start) / distance));
    if (progress !== lastProgress) {
      bar.style.transform = `scaleX(${progress})`;
      lastProgress = progress;
    }
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  const invalidate = () => {
    discover = true;
    schedule();
  };
  const mutations = new MutationObserver(invalidate);
  const observer = new ResizeObserver(schedule);
  const cleanup = () => {
    window.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
    observer.disconnect();
    mutations.disconnect();
    cancelAnimationFrame(frame);
    bar.remove();
    if (stopProgressBar === cleanup) stopProgressBar = undefined;
  };
  stopProgressBar = cleanup;
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  observer.observe(main);
  mutations.observe(main, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'hidden'],
  });
  update();
}

// The same reading as milo's getParallelSectionCount, which utils doesn't export.
function loadsSectionsInParallel() {
  const value = new URL(window.location.href).searchParams.get('parallel-sections')
    ?? getMetadata('parallel-sections');
  return /^\d+$/.test(value?.trim() ?? '') && Number(value) > 0;
}

// With parallel sections, milo shows the first sections before it loads the template, whose CSS
// sets the rail and article widths from 1024px. On those widths, load it now and hide the
// sections after the header until it lands (blog-header-c2.css), so the header shows at once
// and the article never moves. Narrower pages have no rail, and holding them only delays their
// first paint. loadTemplate settles even when a file fails, so the article always shows. Milo's
// own call finds it loaded.
function holdsArticleForTemplate() {
  return loadsSectionsInParallel() && window.matchMedia('(width >= 1024px)').matches;
}

function holdArticleForTemplate(main) {
  main.classList.add('blog-template-pending');
  loadTemplate().finally(() => main.classList.remove('blog-template-pending'));
}

// The blocks blog articles put in the sections down to the AI summary, and the milo folder each
// loads from: libs/c2 for C2's blocks, libs/forge for Forge's. Any other block there loads with its
// section as before, so a block from the site's own code never gets a preload at an address that
// doesn't exist.
const ARTICLE_START_BLOCKS = new Map([
  ['card-metadata', 'c2'], ['comparison-table-c2', 'c2'], ['faq', 'c2'], ['figure-c2', 'c2'],
  ['martech-metadata', 'c2'], ['quote', 'c2'], ['rich-content', 'c2'],
  ['blog-ai-summary', 'forge'], ['blog-related-content-c2', 'forge'],
  ['blog-side-navigation-c2', 'forge'],
]);

// Milo shows one section at a time and the AI summary sits a section or two under the header, so
// its blocks only start loading once the sections above it have shown. On phones the summary is
// often the biggest text on the first screen (the LCP), so fetch those blocks' files while the
// header loads. These are the URLs milo's getBlockData builds for C2 and Forge blocks, so milo's
// own loads reuse them, and loadLink skips any milo already preloads for parallel sections.
function preloadArticleStart(sections) {
  const end = sections.slice(0, 2)
    .findIndex((section) => section.querySelector(':scope > .blog-ai-summary'));
  if (end < 0) return;
  const { miloLibs, codeRoot, mep } = getConfig();
  const blocks = ':scope > div[class]:not(.content, .hide-block)';
  const names = new Set(sections.slice(0, end + 1)
    .flatMap((section) => [...section.querySelectorAll(blocks)])
    .map((block) => block.classList[0])
    .filter((name) => ARTICLE_START_BLOCKS.has(name)));
  names.forEach((name) => {
    const path = `${mep?.blocks?.[name] ?? `${miloLibs ?? codeRoot}/${ARTICLE_START_BLOCKS.get(name)}/blocks/${name}`}/${name}`;
    loadLink(`${path}.js`, { rel: 'modulepreload', crossorigin: 'anonymous' });
    loadLink(`${path}.css`, { rel: 'preload', as: 'style' });
  });
}

export default async function init(el) {
  groupHeader(el);
  const main = el.closest('main');
  const readingTime = main ? getReadingTime(main) : 0;
  window.sessionStorage.setItem('blog-reading-time', readingTime);

  const config = getConfig();

  const authorsData = takeAuthorRows(el).map(getAuthorData);
  // Viewport content swaps inside this container; the eyebrow, byline and their listeners stay
  // on the block root. Authored text variants on the block apply to the swapped content.
  const content = createTag('div', { class: 'blog-header-content' }, [...el.children]);
  const overrides = [...el.classList].filter((name) => /^(heading|body|button)-/.test(name));
  content.classList.add(...overrides);
  el.classList.remove(...overrides);
  el.append(content);
  decorateViewportContent(content, decorateContent);

  // Placeholder text swaps in when the sheet answers, so the header paints without waiting for it.
  el.prepend(buildEyebrow(config, readingTime));
  el.append(buildByline(authorsData, config));
  decorateDividers(el);
  decorateProgressBar(el, main);
  decorateArticleSchema(el, authorsData).catch((error) => logError(`schema failed: ${error.message}`));

  const loadNavigation = () => {
    if (el.classList.contains('no-side-nav')) return undefined;
    if (!el.isConnected || main?.querySelector('.blog-side-navigation-c2')) return undefined;
    const navigation = createTag('div', { class: 'blog-side-navigation-c2' });
    el.after(navigation);
    return loadBlock(navigation)
      .catch((error) => logError(`side navigation failed: ${error.message}`));
  };

  document.addEventListener(MILO_EVENTS.DEFERRED, loadNavigation, { once: true });
  const blogSections = getBlogSections(el.closest('.section'));
  if (blogSections.some((section) => section.dataset.status)) {
    preloadArticleStart(blogSections);
    if (main && holdsArticleForTemplate()) holdArticleForTemplate(main);
    // Milo reveals the article once this section has loaded. Wait for the navigation's CSS and
    // its first pass, which place the article and reserve the jump section, so it never moves.
    await loadNavigation();
  }

  return readingTime;
}
