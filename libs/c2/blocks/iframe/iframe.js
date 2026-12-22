import { decorateBlockText, decorateViewportContent } from '../../../utils/decorate.js';
import { createTag } from '../../../utils/utils.js';

const PLAN_ORIGINS = ['https://stage.plan.adobe.com', 'https://plan.adobe.com'];

function handleMessage({ origin, source, data }) {
  if (!PLAN_ORIGINS.includes(origin)) return;
  const iframe = [...document.querySelectorAll('.iframe iframe')]
    .find((frame) => !frame.parentElement.hidden && frame.contentWindow === source
      && PLAN_ORIGINS.includes(new URL(frame.src, window.location.href).origin));
  if (!iframe) return;

  try {
    const message = JSON.parse(data);
    if (message.app !== 'ManagePlan') return;
    if (['EXTERNAL', 'SWITCH'].includes(message.subType)
      && message.data?.externalUrl && message.data?.target) {
      if (typeof message.data.externalUrl !== 'string') return;
      const url = new URL(message.data.externalUrl, document.baseURI);
      if (!['http:', 'https:'].includes(url.protocol)) return;
      window.open(url.href, message.data.target);
    } else if (message.subType === 'Close') {
      iframe.closest('.dialog-modal')?.dispatchEvent(new Event('iframe:modal:closed'));
    }
  } catch (error) {
    window.lana?.log(`Error while attempting to parse JSON from an iframe message: ${error}`, {
      tags: 'iframe',
      severity: 'error',
    });
  }
}

function handleLoad({ target: iframe }) {
  if (iframe.tagName !== 'IFRAME' || iframe.parentElement?.hidden) return;
  let title = iframe.dataset.authoredTitle || iframe.title;
  if (!iframe.dataset.authoredTitle) {
    try {
      title = iframe.contentDocument?.querySelector('h1, h2, h3, h4, h5, h6')?.textContent || title;
    } catch (error) {
      // Cross-origin content may not expose its document.
    }
  }
  if (title) {
    iframe.title = title;
    iframe.closest('.dialog-modal')?.setAttribute('aria-label', title);
  }
}

function createEmbed(source, root) {
  const iframe = createTag('iframe', { src: source.href, allowfullscreen: true });
  const title = source.getAttribute('aria-label');
  if (title) {
    iframe.title = title;
    iframe.dataset.authoredTitle = title;
  }
  const classes = [...root.classList].filter((name) => name !== 'iframe');
  return createTag('div', { class: ['milo-iframe', ...classes].join(' ') }, iframe);
}

function getSource(block) {
  const cell = block.firstElementChild?.firstElementChild;
  const first = [...(cell?.childNodes ?? [])]
    .find((node) => node.nodeType === Node.ELEMENT_NODE || node.textContent.trim());
  if (first?.nodeType !== Node.ELEMENT_NODE) return null;
  const link = first.matches('a') ? first : first.querySelector(':scope > a:only-child');
  return link && ['http:', 'https:'].includes(link.protocol)
    && first.textContent.trim() === link.textContent.trim()
    && !link.querySelector('picture, img, svg')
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
    if (!block.textContent.trim() && !block.querySelector('picture, img, svg')) return;
    const content = [...block.querySelectorAll(':scope > div > div')]
      .flatMap((cell) => [...cell.childNodes]);
    const fallback = createTag('div', null, content);
    const proseLinks = [...fallback.querySelectorAll('strong, em')].flatMap((emphasis) => (
      [...emphasis.querySelectorAll('a')].filter((link) => (
        emphasis.textContent.trim() !== link.textContent.trim()
      ))
    ));
    // Preserve emphasized prose without changing the shared text/button decorator.
    const preserved = [...new Set(proseLinks)].map((node) => {
      const marker = document.createComment('iframe-content');
      node.replaceWith(marker);
      return [marker, node];
    });
    decorateBlockText(fallback);
    preserved.forEach(([marker, node]) => marker.replaceWith(node));
    fallback.classList.add('iframe-fallback');
    block.replaceChildren(fallback);
    return;
  }

  block.replaceChildren(createEmbed(source, root));
}

function updateViewportContent(root, children) {
  const embed = children.length === 1 && children[0].matches('.milo-iframe')
    ? children[0] : null;
  const next = embed?.querySelector('iframe');
  const current = root.querySelector(':scope > .milo-iframe > iframe');
  if (next && current?.src === next.src) {
    current.parentElement.className = embed.className;
    if (next.dataset.authoredTitle) current.dataset.authoredTitle = next.dataset.authoredTitle;
    else delete current.dataset.authoredTitle;
    current.title = next.title;
    handleLoad({ target: current });
    return;
  }

  // Keep iframe templates unchanged so each viewport retains its authored title.
  root.replaceChildren(...(embed ? [embed.cloneNode(true)] : children));
}

export default function init(el) {
  let root = el;
  if (el.matches('a')) {
    root = createTag('div', { class: el.className });
    root.classList.add('iframe');
    root.append(createEmbed(el, root));
    el.replaceWith(root);
  } else {
    decorateViewportContent(root, decorate, updateViewportContent);
  }
  root.addEventListener('load', handleLoad, true);
  window.addEventListener('message', handleMessage);
}
