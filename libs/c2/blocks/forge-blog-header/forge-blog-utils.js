import { createTag, getConfig } from '../../../utils/utils.js';
import { replaceKey } from '../../../features/placeholders.js';

// Helpers shared by the forge-* blog blocks. Blocks only export init.

// Resolve relative image URLs against the fetched article URL.
// Media from a fetched document is copied rather than cloned: only these attributes reach the
// page, so no inline handler, style or unexpected element from that document comes along.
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

// Authored blog dates are YYYY-MM-DD or MM-DD-YYYY (any separator). Read as a UTC day, so the
// day shown does not move with the reader's time zone; Date() reads MM-DD-YYYY as local time,
// and WebKit not at all.
export function parseDate(value) {
  const parts = value?.trim().match(/^(\d{1,4})\D(\d{1,2})\D(\d{1,4})/);
  if (!parts) return null;
  const nums = parts.slice(1).map(Number);
  const [year, month, day] = parts[1].length === 4
    ? [nums[0], nums[1], nums[2]]
    : [nums[2], nums[0], nums[1]];
  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCDate() === day ? date : null;
}

// Japanese, Chinese and Thai are written without spaces between words.
const UNSPACED_LANGUAGES = /^(?:ja|th|zh)(?:-|$)/i;

// One word counter for every blog reading time (the header's and the card's).
function getWordCounter(locale) {
  if (!UNSPACED_LANGUAGES.test(locale || '')) return (text) => (text.match(/\S+/g) || []).length;
  // Count word-like segments only, so punctuation is not a word.
  const segmenter = new Intl.Segmenter(locale, { granularity: 'word' });
  return (text) => [...segmenter.segment(text)].filter((segment) => segment.isWordLike).length;
}

const READING_TIME_EXCLUDE = '.forge-blog-header, .section-metadata, .card-metadata, .reading-time, '
  + 'script, style, template, nav, [hidden], [aria-hidden="true"]';
const WORD_BREAKS = new Set(['DIV', 'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'TD', 'TH', 'BR']);

// Walks the text in place: cloning a whole article to count it costs a second DOM.
export function getReadingTime(main, exclude) {
  const skip = exclude ? `${READING_TIME_EXCLUDE}, ${exclude}` : READING_TIME_EXCLUDE;
  const walker = main.ownerDocument.createTreeWalker(
    main,
    NodeFilter.SHOW_ELEMENT + NodeFilter.SHOW_TEXT,
    {
      acceptNode: (node) => (node.nodeType === Node.ELEMENT_NODE && node.matches(skip)
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    },
  );
  const parts = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    // A block element ends a word where it starts and where it ends.
    if (WORD_BREAKS.has(node.tagName) || WORD_BREAKS.has(node.previousSibling?.tagName)) {
      parts.push(' ');
    }
    if (node.nodeType === Node.TEXT_NODE) parts.push(node.data);
  }

  const wordCount = getWordCounter(getConfig().locale?.ietf)(parts.join(''));

  // Match Milo's reading-time block: 200 words/minute
  return Math.ceil(wordCount / 200);
}

// The 1-min-read or 5-min-read placeholder with its number replaced, e.g. "6 min read".
export async function getReadingTimeText(minutes, config) {
  const key = minutes > 1 ? '5-min-read' : '1-min-read';
  return (await replaceKey(key, config)).replace(/\d+/, minutes);
}

export function getBlogSections(headerSection) {
  const sections = [];
  let section = headerSection?.nextElementSibling;
  while (section) {
    // Header initialization can precede section-metadata decoration.
    const styleRow = [...(section.querySelector(':scope > .section-metadata')?.children || [])]
      .find((row) => row.firstElementChild?.textContent.trim().toLowerCase() === 'style');
    const styles = styleRow?.lastElementChild?.textContent.toLowerCase()
      .split(',').map((style) => style.trim().replace(/\s+/g, '-'));
    if (section.matches('footer, [data-footer-promo], .footer-promo, .blog-layout-end')
      || styles?.includes('blog-layout-end')) break;
    if (section.matches('.section:not([hidden])') && [...section.children].some((child) => (
      !child.matches('.metadata, .section-metadata, .card-metadata')
    ))) sections.push(section);
    section = section.nextElementSibling;
  }
  return sections;
}

// The heading level an (h1)-(h6) block variant sets, else the block's default level.
export function getHeadingLevel(block, fallback = '3') {
  return [...block.classList].map((name) => name.match(/^h([1-6])$/)?.[1]).find(Boolean) || fallback;
}
