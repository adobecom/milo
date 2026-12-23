import { getPageStatus, isCrossRepo } from '../adminStatus.js';
import { getXPath } from './nodePath.js';

const ASSET_SELECTOR = 'img[src*=".svg" i], a[href*=".pdf" i], [data-pdf-src]';
const ASSET_EXT = { IMG: /\.svg$/i, A: /\.pdf$/i };

const crossRepoFragments = (root) => [...root.querySelectorAll('.fragment[data-path]')]
  .filter((fragment) => isCrossRepo(fragment.dataset.path));

function urlOf(el, pageUrl) {
  const raw = el.dataset.path || el.dataset.pdfSrc || el.getAttribute('src') || el.getAttribute('href');
  try {
    const url = new URL(raw, pageUrl);
    const federalFragment = el.dataset.path && isCrossRepo(url.pathname);
    if (url.origin !== pageUrl.origin && !federalFragment) return null;
    const ext = !el.dataset.path && !el.dataset.pdfSrc && ASSET_EXT[el.tagName];
    if (ext && !ext.test(url.pathname)) return null;
    return url;
  } catch {
    return null;
  }
}

function publishChange({ preview, live }) {
  if (!preview.lastModified) return null;
  if (!live.lastModified) return 'added';
  return Date.parse(preview.lastModified) > Date.parse(live.lastModified) ? 'modified' : null;
}

export default async function collectDependencyChanges(root, pageUrl) {
  const statuses = new Map();
  const statusOf = (url) => {
    if (!statuses.has(url.pathname)) {
      statuses.set(url.pathname, getPageStatus(url).catch((e) => {
        window.lana?.log?.(`[preflight][diff] dependency ${url.pathname}: ${e.message}`, { tags: 'preflight', errorType: 'i' });
        return null;
      }));
    }
    return statuses.get(url.pathname);
  };

  const changes = { added: [], modified: [] };
  const dependencies = [...crossRepoFragments(root), ...root.querySelectorAll(ASSET_SELECTOR)];
  await Promise.all(dependencies.map(async (el) => {
    const url = urlOf(el, pageUrl);
    if (!url) return;
    const status = await statusOf(url);
    const type = status && publishChange(status);
    if (type) changes[type].push({ type, kind: 'leaf', tag: el.tagName, path: getXPath(el, root) });
  }));
  return changes;
}
