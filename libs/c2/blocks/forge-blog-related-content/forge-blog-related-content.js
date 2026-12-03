import { createTag, getConfig } from '../../../utils/utils.js';
import { replaceKey } from '../../../features/placeholders.js';
import { loadCaas } from '../../../blocks/caas/caas.js';
import { decorateBlockText, decorateTextOverrides } from '../../../utils/decorate.js';
import { getHeadingLevel } from '../forge-blog-header/forge-blog-utils.js';

export default async function init(el) {
  // The side navigation moves this block into its panel and loads it again; until then, and on
  // a page without one, it stays hidden.
  if (!el.closest('.forge-blog-side-navigation')) {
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
  // An h1-h6 variant sets the heading level (default h3); a heading-N variant sets its look.
  const heading = createTag(`h${getHeadingLevel(el)}`);
  heading.textContent = title;
  const content = createTag('div', { class: 'blog-related-content-collection' }, collection);
  el.replaceChildren(heading);
  decorateBlockText(el, { heading: '6' });
  decorateTextOverrides(el);
  el.append(content);
  el.dataset.relatedContentInitialized = 'true';
  try {
    await loadCaas(collection);
    el.hidden = false;
  } catch (error) {
    window.lana?.log(`Blog related content failed to load: ${error.message}`, {
      tags: 'forge-blog-related-content',
      severity: 'error',
    });
  }
}
