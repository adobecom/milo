import { createTag, getConfig } from '../../../utils/utils.js';

// Helpers shared by the blog blocks, which export only init.

// placeholders.js loads on first use: as a static import it was one more fetch, after the
// header's own files, before the title could show. Once loaded, callers get it in a microtask.
let replaceKeyLoaded;
export const loadReplaceKey = () => {
  replaceKeyLoaded ??= import('../../../features/placeholders.js')
    .then(({ replaceKey }) => replaceKey);
  return replaceKeyLoaded;
};

// Fetched media is copied, not cloned: only these attributes reach the page, so no inline
// handler, style or unexpected element comes along.
const MEDIA_ATTRIBUTES = {
  PICTURE: [],
  SOURCE: ['type', 'media', 'srcset', 'sizes'],
  IMG: ['src', 'srcset', 'sizes', 'alt', 'width', 'height', 'loading'],
};

function resolveMediaUrl(name, value, baseUrl) {
  if (name === 'src') return new URL(value, baseUrl).href;
  if (name !== 'srcset') return value;
  return value.split(',').map((part) => {
    const [url, descriptor] = part.trim().split(/\s+/);
    if (!url) return part.trim();
    return `${new URL(url, baseUrl).href}${descriptor ? ` ${descriptor}` : ''}`;
  }).join(', ');
}

// Throws on a URL that cannot be resolved.
export function copyMedia(media, baseUrl) {
  const names = MEDIA_ATTRIBUTES[media.tagName];
  if (!names) return null;
  const copy = createTag(media.tagName.toLowerCase());
  names.forEach((name) => {
    const value = media.getAttribute(name);
    if (value !== null) copy.setAttribute(name, resolveMediaUrl(name, value, baseUrl));
  });
  if (media.tagName === 'PICTURE') {
    copy.append(...[...media.querySelectorAll(':scope > source, :scope > img')]
      .map((child) => copyMedia(child, baseUrl)));
  }
  return copy;
}

// YYYY-MM-DD or MM-DD-YYYY (the blog's two authored shapes) as a UTC day, so the time zone can't
// move it; anything else is null.
export function parseDate(value) {
  const text = value?.trim() || '';
  const iso = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  const us = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (!iso && !us) return null;
  const [year, month, day] = (iso ? [iso[1], iso[2], iso[3]] : [us[3], us[1], us[2]]).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  // Date.UTC rolls 13-01-2024 over into 2025; refuse a day that is not on the calendar.
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
}

const UNSPACED_LANGUAGES = /^(?:ja|th|zh)(?:-|$)/i;

function getWordCounter(locale) {
  if (!UNSPACED_LANGUAGES.test(locale || '')) return (text) => (text.match(/\S+/g) || []).length;
  const segmenter = new Intl.Segmenter(locale, { granularity: 'word' });
  return (text) => [...segmenter.segment(text)].filter((segment) => segment.isWordLike).length;
}

const NOT_THE_ARTICLE = [
  '.blog-header-c2', '.blog-side-navigation-c2', '.blog-related-content-c2',
  '.blog-related-content-card', '.blog-tag-cta',
  '.section-metadata', '.card-metadata', '.reading-time',
  'script', 'style', 'template', 'nav', '[hidden]', '[aria-hidden="true"]',
].join(', ');

// Reads the section-metadata style row too, as it may not be decorated into a class yet.
function isArticleEnd(section) {
  const styleRow = [...(section.querySelector(':scope > .section-metadata')?.children || [])]
    .find((row) => row.firstElementChild?.textContent.trim().toLowerCase() === 'style');
  const styles = styleRow?.lastElementChild?.textContent.toLowerCase()
    .split(',').map((style) => style.trim().replace(/\s+/g, '-'));
  return section.matches('footer, [data-footer-promo], .footer-promo, .blog-layout-end')
    || !!styles?.includes('blog-layout-end');
}

export function getReadingTime(main) {
  const content = main.cloneNode(true);

  const end = [...content.children].find(isArticleEnd);
  while (end?.nextElementSibling) end.nextElementSibling.remove();
  end?.remove();
  content.querySelectorAll(NOT_THE_ARTICLE).forEach((element) => element.remove());
  content.querySelectorAll('div, p, h1, h2, h3, h4, h5, h6, li, td, th, br')
    .forEach((element) => element.after(' '));

  const wordCount = getWordCounter(getConfig().locale?.ietf)(content.textContent);

  // Match Milo's reading-time block: 200 words/minute
  return Math.ceil(wordCount / 200);
}

// milo's 1-min-read or 5-min-read placeholder with its number replaced, e.g. "6 min read".
export function readingTimePlaceholder(minutes) {
  return {
    key: minutes > 1 ? '5-min-read' : '1-min-read',
    format: (label) => label.replace(/\d+/, minutes),
  };
}

export async function getReadingTimeText(minutes, config) {
  const { key, format } = readingTimePlaceholder(minutes);
  const replaceKey = await loadReplaceKey();
  return format(await replaceKey(key, config));
}

// Writes the English text now and the sheet's value when placeholders.json answers, so nothing
// waits on it. replaceKey returns the key with spaces for dashes when no sheet has the row.
export function setPlaceholderText(node, placeholder, config) {
  const { key, english = key.replaceAll('-', ' '), format = (label) => label } = placeholder;
  node.textContent = format(english);
  return loadReplaceKey().then((replaceKey) => replaceKey(key, config).then((label) => {
    const text = format(label === key.replaceAll('-', ' ') ? english : label);
    if (node.textContent !== text) node.textContent = text;
  }));
}

// milo's preflight asks for one block in the first section, so the header shares this element
// with the navigation and related content placed beside it.
export function groupHeader(header) {
  const section = header.parentElement;
  if (!section?.matches('.section')) return;
  const group = createTag('div', { class: 'blog-header-group' });
  section.insertBefore(group, header);
  group.append(header);
}

export function getBlogSections(headerSection) {
  const sections = [];
  let section = headerSection?.nextElementSibling;
  while (section) {
    if (isArticleEnd(section)) break;
    if (section.matches('.section:not([hidden])') && [...section.children].some((child) => (
      !child.matches('.metadata, .section-metadata, .card-metadata')
    ))) sections.push(section);
    section = section.nextElementSibling;
  }
  return sections;
}

// Copy not decorated yet has no class and joins once it does.
export function getArticleBlocks(headerSection) {
  return getBlogSections(headerSection).flatMap((section) => [...section.children]
    .filter((child) => child.classList.length && !child.matches(NOT_THE_ARTICLE)));
}

// The heading level an (h1)-(h6) block variant sets, else the block's default level.
export function getHeadingLevel(block, fallback = '3') {
  return [...block.classList].map((name) => name.match(/^h([1-6])$/)?.[1]).find(Boolean) || fallback;
}
