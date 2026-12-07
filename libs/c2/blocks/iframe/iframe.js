import initIframe from '../../../blocks/iframe/iframe.js';
import { decorateBlockText, decorateViewportContent } from '../../../utils/decorate.js';
import { createTag } from '../../../utils/utils.js';

function getSource(block) {
  const cell = block.firstElementChild?.firstElementChild;
  const first = [...(cell?.childNodes ?? [])]
    .find((node) => node.nodeType === Node.ELEMENT_NODE || node.textContent.trim());
  if (first?.nodeType !== Node.ELEMENT_NODE) return null;
  const link = first.matches('a') ? first : first.querySelector(':scope > a:only-child');
  return link && ['http:', 'https:'].includes(link.protocol)
    && first.textContent.trim() === link.textContent.trim()
    && !link.closest('strong, em, .con-button') ? link : null;
}

function decorate(block, root) {
  const existingEmbed = block.querySelector('.milo-iframe');
  if (existingEmbed) {
    block.replaceChildren(existingEmbed);
    return;
  }

  const source = getSource(block);
  if (!source) {
    decorateBlockText(block);
    return;
  }

  // Keep the viewport root stable: the shared initializer replaces its input.
  const holder = createTag('div', { class: [...root.classList].filter((name) => name !== 'iframe').join(' ') }, source);
  block.replaceChildren(holder);
  initIframe(holder);
  const title = source.getAttribute('aria-label');
  if (title) block.querySelector('iframe').title = title;
}

export default function init(el) {
  if (el.matches('a')) {
    initIframe(el);
    return;
  }
  decorateViewportContent(el, decorate);
}
