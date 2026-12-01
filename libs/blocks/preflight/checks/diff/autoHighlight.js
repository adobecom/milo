import { loadStyle, getConfig } from '../../../../utils/utils.js';
import loadC2Tokens from '../../c2-tokens.js';
import fetchVersions from './fetchVersions.js';
import computeDiff from './computeDiff.js';
import collectFragmentChanges from './fragments.js';
import collectDependencyChanges from './dependencies.js';
import { highlightOnPage } from '../../panels/diff-onpage.js';

const mergeChanges = (list) => ({
  added: list.flatMap((change) => change?.added || []),
  modified: list.flatMap((change) => change?.modified || []),
});

const hasChanges = ({ added, modified }) => Boolean(added.length || modified.length);

export default async function autoHighlightUnpublished(forceHighlights) {
  const root = document.querySelector('main');
  if (!root) return;
  let cleanup = null;
  let cancelled = false;
  const onPopState = () => {
    cancelled = true;
    cleanup?.();
  };
  window.addEventListener('popstate', onPopState, { once: true });
  try {
    const url = new URL(window.location.href);
    const page = computeDiff(await fetchVersions(url)).content;
    if (cancelled) return;
    const dependenciesPromise = collectDependencyChanges(root, url);
    const fragments = await collectFragmentChanges(root, url);
    if (cancelled) return;
    const immediate = mergeChanges([page, fragments]);
    let stylesLoaded = false;

    const paint = async (content) => {
      if (!stylesLoaded) {
        const { miloLibs, codeRoot } = getConfig();
        const base = miloLibs || codeRoot;
        await Promise.all([
          new Promise((res) => { loadStyle(`${base}/blocks/preflight/panels/diff-onpage.css`, res); }),
          loadC2Tokens(base),
        ]);
        stylesLoaded = true;
      }
      if (cancelled) return;
      cleanup = highlightOnPage(content, root, forceHighlights);
    };

    if (hasChanges(immediate)) await paint(immediate);
    const dependencies = await dependenciesPromise;
    if (hasChanges(dependencies)) await paint(mergeChanges([immediate, dependencies]));
  } catch (e) {
    window.lana?.log?.(`[preflight][diff] auto-highlight failed: ${e.message}`, { tags: 'preflight', errorType: 'i' });
  } finally {
    if (!cleanup) window.removeEventListener('popstate', onPopState);
  }
}
