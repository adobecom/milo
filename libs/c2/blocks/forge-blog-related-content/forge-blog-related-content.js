import { createIntersectionObserver, createTag, getConfig, isBot } from '../../../utils/utils.js';
import { replaceKey } from '../../../features/placeholders.js';
import { decorateBlockText, decorateTextOverrides } from '../../../utils/decorate.js';
import { getHeadingLevel } from '../forge-blog-header/forge-blog-utils.js';

// The margin milo's CaaS block loads at.
const ROOT_MARGIN = 1000;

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
  if (!collection?.hash) {
    window.lana?.log('Blog related content requires a CaaS collection link.', {
      tags: 'forge-blog-related-content',
      severity: 'error',
    });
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
      const { loadCaas } = await import('../../../blocks/caas/caas.js');
      await loadCaas(collection);
      content.hidden = false;
    } catch (error) {
      el.hidden = true;
      window.lana?.log(`Blog related content failed to load: ${error.message}`, {
        tags: 'forge-blog-related-content',
        severity: 'error',
      });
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
