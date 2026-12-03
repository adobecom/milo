import { createTag, getConfig, getMetadata } from '../../../utils/utils.js';
import { decorateViewportContent } from '../../../utils/decorate.js';
import { replaceKey } from '../../../features/placeholders.js';
import { copyMedia, getHeadingLevel, getReadingTime, getReadingTimeText } from '../forge-blog-header/forge-blog-utils.js';

// Parts of a fetched article that are not its copy, beyond what the header's count skips.
const LINKED_READING_TIME_EXCLUDE = [
  '.article-header', '.recommended-articles',
  '.related-content-card', '.forge-related-content-card',
  'header', 'footer', '.article-feed', '.featured-article',
].join(', ');

function logError(message) {
  window.lana?.log(`forge-related-content-card: ${message}`, { tags: 'forge-related-content-card', severity: 'info' });
}

function trimTitle(title) {
  if (!title) return '';
  return title.split('|')[0].trim();
}

function parseDate(value) {
  const parts = value?.trim().match(/(\d{1,4})\D(\d{1,2})\D(\d{1,4})/);
  if (!parts) return null;
  const nums = parts.slice(1).map(Number);
  const [year, month, day] = parts[1].length === 4
    ? [nums[0], nums[1], nums[2]]
    : [nums[2], nums[0], nums[1]];
  const date = new Date(Date.UTC(year, month - 1, day));
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value, config) {
  const date = parseDate(value);
  if (!date) return '';
  return date.toLocaleDateString(config.locale?.ietf, { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function formatCategory(tag) {
  const slug = tag.split('/').pop().replace(/-/g, ' ').trim();
  return slug ? slug.charAt(0).toUpperCase() + slug.slice(1) : '';
}

function getCardMetadata(doc) {
  const rows = {};
  doc.querySelectorAll('.card-metadata > div').forEach((row) => {
    const [key, value] = row.querySelectorAll(':scope > div');
    if (key && value) rows[key.textContent.trim().toLowerCase()] = value;
  });
  return rows;
}

function getLinkedCategory(meta) {
  const tags = meta.tags?.textContent.split(',').map((tag) => tag.trim()) || [];
  const topic = tags.find((tag) => tag.startsWith('caas:topic/'));
  return topic ? formatCategory(topic) : '';
}

function getLinkedPicture(meta, doc, articleUrl) {
  try {
    const picture = meta.cardimage?.querySelector('picture');
    if (picture) return copyMedia(picture, articleUrl.href);
    const ogImage = getMetadata('og:image', doc);
    return ogImage
      ? createTag('picture', null, createTag('img', { src: ogImage, alt: '', loading: 'lazy' }))
      : null;
  } catch (err) {
    logError(`failed to resolve linked image for ${articleUrl.href}: ${err.message}`);
    return null;
  }
}

// Counted as the linked article's own header counts it, so the two agree; at least one minute.
async function getLinkedReadingTime(doc, config) {
  const main = (doc.querySelector('main') || doc.body).cloneNode(true);
  main.querySelectorAll(LINKED_READING_TIME_EXCLUDE).forEach((el) => el.remove());
  return getReadingTimeText(Math.max(getReadingTime(main), 1), config);
}

async function fetchLinkedData(link, config) {
  let articleUrl;
  try {
    articleUrl = new URL(link.href);
    articleUrl.hash = '';
  } catch (err) {
    logError(`invalid linked article URL ${link.href}: ${err.message}`);
    return null;
  }
  try {
    const fetchUrl = articleUrl.origin === window.location.origin
      ? `${articleUrl.pathname}${articleUrl.search}` : articleUrl.href;
    const resp = await fetch(fetchUrl);
    if (!resp.ok) throw new Error(`status ${resp.status}`);
    const doc = new DOMParser().parseFromString(await resp.text(), 'text/html');
    const meta = getCardMetadata(doc);

    const title = trimTitle(meta.title?.textContent.trim())
      || trimTitle(getMetadata('og:title', doc)) || trimTitle(doc.title);

    return {
      title,
      picture: getLinkedPicture(meta, doc, articleUrl),
      date: meta.carddate?.textContent.trim() || getMetadata('publication-date', doc) || '',
      category: getLinkedCategory(meta),
      readingTime: await getLinkedReadingTime(doc, config),
    };
  } catch (err) {
    logError(`failed to fetch linked article ${articleUrl.href}: ${err.message}`);
    return null;
  }
}

function getAuthoredData(block) {
  const link = block.querySelector('a[href]');
  const heading = block.querySelector('h1, h2, h3, h4, h5, h6');
  const headingLink = heading?.querySelector('a[href]');
  const textCell = heading?.closest('div')
    || [...block.querySelectorAll(':scope > div > div')].find((cell) => (
      [...cell.querySelectorAll(':scope > p')].some((p) => !p.querySelector('a[href], picture'))
    ));
  const picture = block.querySelector('picture');

  const dateStrong = textCell?.querySelector('p > strong');
  const paragraphs = textCell
    ? [...textCell.querySelectorAll(':scope > p')].filter((p) => !p.querySelector('strong'))
    : [];

  return {
    link,
    navHref: headingLink?.href || link?.href || '',
    picture,
    title: heading?.textContent.trim() || '',
    date: dateStrong?.textContent.trim() || '',
    readingTime: paragraphs[0]?.textContent.trim() || '',
    category: paragraphs[1]?.textContent.trim() || '',
  };
}

// createTag parses string content as HTML; authored and fetched copy must stay literal text.
function textTag(tag, attrs, text) {
  const el = createTag(tag, attrs);
  el.textContent = text;
  return el;
}

function buildCard({
  navHref, picture, title, date, readingTime, category, level,
}) {
  const copy = createTag('div', { class: 'related-content-card-copy' });
  if (date) copy.append(textTag('p', { class: 'related-content-card-eyebrow eyebrow' }, date));
  copy.append(textTag(`h${level}`, { class: 'related-content-card-title heading-6' }, title));

  if (readingTime || category) {
    const meta = createTag('p', { class: 'related-content-card-meta' });
    if (readingTime) meta.append(textTag('span', { class: 'related-content-card-readtime' }, readingTime));
    if (readingTime && category) {
      meta.append(createTag('span', { class: 'related-content-card-separator', 'aria-hidden': 'true' }, '|'));
    }
    if (category) meta.append(textTag('span', { class: 'related-content-card-category' }, category));
    copy.append(meta);
  }

  const children = [];
  if (picture) {
    picture.querySelector('img')?.setAttribute('alt', '');
    children.push(createTag('div', { class: 'related-content-card-image' }, picture));
  }
  children.push(copy);

  const attrs = { class: 'related-content-card-link' };
  if (navHref) attrs.href = navHref;
  return createTag('a', attrs, children);
}

// replaceKey returns the key with spaces for dashes when no placeholder sheet has the row.
async function getLabel(config) {
  const key = 'related-content';
  const label = await replaceKey(key, config).catch(() => '');
  return !label || label === key.replaceAll('-', ' ') ? 'Related content' : label;
}

function decorate(container, root, config, linkedData, label) {
  const authored = getAuthoredData(container);
  const linked = linkedData.get(authored.link?.href) || null;
  const title = authored.title || linked?.title || '';

  if (!title) {
    if (!authored.link) logError('no title and no link could be resolved');
    root.classList.add('related-content-card-unresolved');
    return;
  }

  const card = buildCard({
    navHref: authored.navHref,
    picture: authored.picture || linked?.picture?.cloneNode(true) || null,
    title,
    date: formatDate(authored.date || linked?.date || '', config),
    readingTime: authored.readingTime || linked?.readingTime || '',
    category: authored.category || linked?.category || '',
    // An h1-h6 variant sets the title level (default h3); a heading-N variant sets its look.
    level: getHeadingLevel(root),
  });

  container.replaceChildren(textTag('p', { class: 'related-content-card-label' }, label), card);
}

export default async function init(el) {
  const config = getConfig();
  el.classList.add('container');
  // Viewport content is decorated synchronously, so fetch the linked articles up front: the
  // first link of each row, which is the link a viewport container's card resolves.
  const links = [...new Map([...el.children]
    .map((row) => getAuthoredData(row).link).filter(Boolean)
    .map((link) => [link.href, link])).values()];
  const [linkedData, label] = await Promise.all([
    Promise.all(links.map(async (link) => [link.href, await fetchLinkedData(link, config)]))
      .then((entries) => new Map(entries)),
    getLabel(config),
  ]);
  decorateViewportContent(el, (container, root) => decorate(
    container,
    root,
    config,
    linkedData,
    label,
  ));
}
