import {
  createIntersectionObserver,
  createTag,
  customFetch,
  getConfig,
  isBot,
  isTrustedUrl,
  parseEncodedConfig,
  utf8ToB64,
} from '../../../utils/utils.js';
import { replaceKey } from '../../../features/placeholders.js';
import { decorateBlockText, decorateTextOverrides } from '../../../utils/decorate.js';
import { getHeadingLevel } from '../forge-blog-header/forge-blog-utils.js';

// The margin milo's CaaS block loads at.
const ROOT_MARGIN = 1000;

const log = (message, severity = 'error') => window.lana?.log(message, { tags: 'forge-blog-related-content', severity });
// Each way the fragment read can fail carries its own message, so the logs tell them apart.
const failure = (message, severity = 'error') => Object.assign(new Error(message), { severity });

// A shared fragment holds the collection, so one edit to it reaches every page that links it.
// The rail shows it as horizontal cards without the container the fragment sets for C1.
async function readFragment(link) {
  // An MEP swap of the fragment applies first, as in milo's fragment block.
  const { mep, locale } = getConfig();
  const { pathname } = link;
  const mepFrag = mep?.fragments?.[pathname] || mep?.fragments?.[pathname.replace(locale?.prefix ?? '', '')];
  if (mepFrag) {
    const { handleFragmentCommand } = await import('../../../features/personalization/personalization.js');
    if (!handleFragmentCommand(mepFrag, link)) {
      throw mepFrag.action === 'remove'
        ? failure(`Blog related content: MEP removed fragment ${pathname}`, 'info')
        : failure(`Blog related content: MEP ${mepFrag.action} of fragment ${pathname} gave no trusted fragment`);
    }
  }
  const resource = `${link.origin}${link.pathname}.plain.html`;
  const resp = await customFetch({ resource, withCacheRules: true }).catch((error) => {
    throw failure(`Blog related content: fragment ${resource} could not be fetched (${error.message})`);
  });
  if (!resp.ok) throw failure(`Blog related content: fragment ${resource} returned ${resp.status}`);
  const doc = new DOMParser().parseFromString(await resp.text(), 'text/html');
  const config = doc.querySelector('a[href*="/tools/caas#"]')?.getAttribute('href').split('#')[1];
  if (!config) throw failure(`Blog related content: fragment ${resource} has no CaaS collection link`);
  let state;
  if (config.startsWith('~~')) {
    const { decodeCompressedString } = await import('../../../blocks/caas/utils.js');
    state = await decodeCompressedString(config.substring(2)).catch(() => null);
  } else {
    state = parseEncodedConfig(config);
  }
  if (!state) throw failure(`Blog related content: fragment ${resource} has a CaaS config that does not decode`);
  state.cardStyle = 'horizontal-card';
  delete state.container;
  link.href = `/tools/caas#${utf8ToB64(JSON.stringify(state))}`;
}

export default async function init(el) {
  // The side navigation places this block, in its rail from 1024px and at the article's end
  // below it, and loads it again; until then, and on a page without one, it stays hidden.
  if (!el.dataset.placement) {
    el.hidden = true;
    return;
  }
  if (el.dataset.relatedContentInitialized) return;
  el.hidden = true;

  const rows = [...el.children].map((row) => [...row.children]);
  const collection = rows.find(([key]) => key?.textContent.trim().toLowerCase() === 'caas-collection')
    ?.[1]?.querySelector('a');
  // The row links a CaaS collection, or a shared fragment that holds one (authored with #_dnb,
  // so milo leaves it to this block), which is read when the block loads. Like milo's fragment
  // block, the page's own origin is trusted first: isTrustedUrl refuses any absolute http URL.
  const fragment = collection?.pathname.includes('/fragments/');
  const trusted = collection?.origin === window.location.origin || isTrustedUrl(collection?.href);
  if (fragment ? !trusted : !collection?.hash) {
    log(fragment ? `Blog related content: untrusted fragment link ${collection.href}`
      : 'Blog related content: the caas-collection row has neither a CaaS collection link nor a fragment link');
    return;
  }
  const title = rows.find(([key]) => key?.textContent.trim().toLowerCase() === 'caas-heading')
    ?.[1]?.textContent.trim() || await replaceKey('related-content', getConfig());
  // An h1-h6 variant sets the heading level (default h2: it follows the article's h1); a heading-N
  // variant sets its look.
  const heading = createTag(`h${getHeadingLevel(el, '2')}`);
  heading.textContent = title;
  const content = createTag('div', { class: 'blog-related-content-collection' }, collection);
  // The collection shows once CaaS has drawn it; until then only the heading shows.
  content.hidden = true;
  el.replaceChildren(heading);
  decorateBlockText(el, { heading: '6' });
  decorateTextOverrides(el);
  el.append(content);
  el.dataset.relatedContentInitialized = 'true';
  el.hidden = false;
  // CaaS is imported only to load: the first pass (the hide above) must not wait on its modules,
  // since milo holds this block's section, the AI summary's on most articles, until it returns.
  const load = async () => {
    try {
      const [{ loadCaas }] = await Promise.all([
        import('../../../blocks/caas/caas.js'),
        fragment && readFragment(collection),
      ]);
      await loadCaas(collection);
      content.hidden = false;
    } catch (error) {
      el.hidden = true;
      log(error.severity ? error.message : `Blog related content failed to load: ${error.message}`, error.severity);
    }
  };
  // Like milo's CaaS block: a crawler or a no-lazy link loads at once, anything else when the
  // block nears the viewport. A hidden element never intersects, so the block shows while it
  // waits; below 1024px it waits at the article's end, so CaaS loads as the reader nears it.
  if (collection.textContent.includes('no-lazy') || isBot()) {
    await load();
    return;
  }
  createIntersectionObserver({ el, options: { rootMargin: `${ROOT_MARGIN}px` }, callback: load });
}
