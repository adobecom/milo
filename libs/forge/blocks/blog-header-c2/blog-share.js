import { createTag, getConfig, getMetadata } from '../../../utils/utils.js';
import { decorateBlockText } from '../../../utils/decorate.js';
import { replaceKey } from '../../../features/placeholders.js';
import { setPlaceholderText } from './blog-utils.js';

// Dynamic so icons.js stays off the critical path; callers size span.icon in CSS.
async function loadIconSpans(spans) {
  const { default: loadIcons } = await import('../../../features/icons/icons.js');
  await loadIcons(spans);
  return spans.map((span) => {
    const svg = span.querySelector('svg');
    if (!svg) return null;
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    // Some icon files carry a <title>, which would win the hover over the control's own title.
    svg.querySelectorAll('title').forEach((title) => title.remove());
    return span;
  });
}

const iconSpan = (name) => createTag('span', { class: `icon icon-${name}` });

const SHARE_MODAL_ID = 'blog-share-modal';
const PREVIEW_PARAMS = ['milolibs', 'martech', 'mep', 'georouting'];

// trackingLabel stays English on every locale, so analytics counts one link as one link.
const SHARE_PLATFORMS = {
  x: {
    icon: 'twitter',
    trackingLabel: 'Share on X',
    href: (url, title) => `https://x.com/share?&url=${url}&text=${title}`,
    popup: true,
  },
  email: {
    icon: 'email',
    trackingLabel: 'Share via email',
    href: (url, title) => `mailto:?subject=${title}&body=${url}`,
  },
  linkedin: {
    icon: 'linkedin',
    trackingLabel: 'Share on LinkedIn',
    href: (url) => `https://www.linkedin.com/sharing/share-offsite/?url=${url}`,
    popup: true,
  },
  copy: { icon: 'link', trackingLabel: 'Copy link' },
};
const DEFAULT_PLATFORMS = Object.keys(SHARE_PLATFORMS);

const SHARE_LABEL_KEYS = {
  heading: 'blog-share-post',
  close: 'blog-share-close',
  x: 'blog-share-x',
  email: 'blog-share-email',
  linkedin: 'blog-share-linkedin',
  copy: 'blog-share-copy-link',
  copied: 'blog-share-link-copied',
  copyError: 'blog-share-copy-error',
};

function logError(message) {
  window.lana?.log(`Blog header: ${message}`, { tags: 'blog-header-c2', errorType: 'e' });
}

function parseShareUrl(value, base) {
  try {
    const url = new URL(value, base);
    return ['https:', 'http:'].includes(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

export function getShareUrl() {
  const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href');
  if (canonical?.trim()) {
    const url = parseShareUrl(canonical, document.baseURI);
    if (url) return url.href;
    logError('Rejected invalid or non-HTTP(S) canonical share URL');
  }
  const url = parseShareUrl(window.location.href);
  if (!url) throw new Error('Cannot share a non-HTTP(S) page URL');
  PREVIEW_PARAMS.forEach((param) => url.searchParams.delete(param));
  url.hash = '';
  return url.href;
}

export function getShareData() {
  let image = '';
  const authoredImage = getMetadata('og:image');
  if (authoredImage) {
    try {
      const imageUrl = new URL(authoredImage, window.location.href);
      image = `${window.location.origin}${imageUrl.pathname}${imageUrl.search}${imageUrl.hash}`;
    } catch (e) {
      logError(`Invalid share image URL: ${authoredImage}`);
    }
  }
  return {
    url: getShareUrl(),
    title: getMetadata('og:title') || document.title,
    description: getMetadata('og:description') || getMetadata('description') || '',
    image,
    imageAlt: getMetadata('og:image:alt') || '',
  };
}

function getPlatforms() {
  const authored = getMetadata('blog-share-platforms');
  if (!authored) return DEFAULT_PLATFORMS;
  const requested = authored.split(',').map((p) => p.trim().toLowerCase()).filter(Boolean);
  const platforms = [...new Set(requested.filter((p) => DEFAULT_PLATFORMS.includes(p)))];
  return platforms.length ? platforms : DEFAULT_PLATFORMS;
}

function buildShareCard(data) {
  const card = createTag('div', { class: 'blog-share-card' });
  if (data.image) {
    card.append(createTag('img', {
      class: 'blog-share-card-image',
      src: data.image,
      alt: data.imageAlt,
      loading: 'lazy',
    }));
  }
  const text = createTag('div', { class: 'blog-share-card-text' });
  const title = createTag('strong');
  title.textContent = data.title;
  text.append(createTag('p', { class: 'blog-share-card-title' }, title));
  if (data.description) {
    const description = createTag('p', { class: 'blog-share-card-desc' });
    description.textContent = data.description;
    text.append(description);
  }
  card.append(text);
  return card;
}

function buildActionLink(platform, icon, label, data) {
  const { href, popup } = SHARE_PLATFORMS[platform];
  const link = createTag('a', {
    class: 'blog-share-action',
    ...(popup ? { rel: 'noopener noreferrer' } : {}),
  });
  link.setAttribute('aria-label', label);
  // The icon has no visible text, so its label shows on hover too.
  link.title = label;
  link.setAttribute('href', href(encodeURIComponent(data.url), encodeURIComponent(data.title)));
  link.append(icon);
  if (popup) {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      window.open(link.href, '_blank', 'popup,noopener,noreferrer,width=600,height=500');
    });
  }
  return link;
}

function buildCopyButton(icon, labels, data) {
  const button = createTag('button', {
    type: 'button',
    class: 'blog-share-action blog-share-copy',
    'aria-label': labels.copy,
    title: labels.copy,
  }, icon);
  // The badge is decorative; the persistent sr-only region owns the announcement.
  const feedback = createTag('span', { class: 'blog-share-feedback', 'aria-hidden': 'true' });
  const status = createTag('span', {
    class: 'blog-share-status sr-only',
    role: 'status',
    'aria-live': 'polite',
  });
  let timeout;
  const clearFeedback = () => {
    clearTimeout(timeout);
    button.classList.remove('blog-share-copied');
    feedback.textContent = '';
  };
  button.addEventListener('click', async () => {
    clearFeedback();
    status.textContent = '';
    let message;
    try {
      await navigator.clipboard.writeText(data.url);
      button.classList.add('blog-share-copied');
      message = labels.copied;
    } catch (e) {
      message = labels.copyError;
    }
    feedback.textContent = message;
    status.textContent = message;
    timeout = setTimeout(clearFeedback, 3000);
  });
  return createTag('li', null, [button, feedback, status]);
}

async function buildShareActions(platforms, data, labels, getTrackingLabel) {
  const available = platforms.filter((p) => p !== 'copy' || navigator.clipboard);
  const list = createTag('ul', { class: 'blog-share-actions' });
  if (!available.length) return list;
  const iconNames = available.map((p) => SHARE_PLATFORMS[p].icon);
  const icons = await loadIconSpans(iconNames.map(iconSpan));
  available.forEach((platform, index) => {
    const icon = icons[index];
    if (!icon) return;
    const item = platform === 'copy'
      ? buildCopyButton(icon, labels, data)
      : createTag('li', null, buildActionLink(platform, icon, labels[platform], data));
    item.querySelector('.blog-share-action')
      .setAttribute('daa-ll', getTrackingLabel(platform, list.children.length + 1));
    list.append(item);
  });
  return list;
}

async function getShareLabels(config) {
  const labels = {};
  await Promise.all(
    Object.entries(SHARE_LABEL_KEYS).map(async ([name, key]) => {
      labels[name] = await replaceKey(key, config);
    }),
  );
  return labels;
}

async function createShareModal(trigger) {
  const config = getConfig();
  const [labels, { processTrackingLabels }] = await Promise.all([
    getShareLabels(config),
    import('../../../martech/attributes.js'),
  ]);
  const data = getShareData();
  // The dialog sits outside main, where milo's link pass never reaches, so it gets the label
  // that pass gives C1's share links: name, position, then the article title, 20 characters each.
  const title = document.querySelector('.blog-header-c2 h1')?.textContent || data.title;
  const header = processTrackingLabels(title, config, 20);
  const getTrackingLabel = (platform, position) => {
    const name = processTrackingLabels(SHARE_PLATFORMS[platform].trackingLabel, config, 20);
    return `${name}-${position}--${header}`;
  };

  const content = createTag('div', { class: 'blog-share' });
  const heading = createTag('h2', { class: 'blog-share-heading' });
  heading.textContent = labels.heading;
  content.append(heading);
  decorateBlockText(content, { heading: '5' });
  content.append(buildShareCard(data));
  content.append(await buildShareActions(getPlatforms(), data, labels, getTrackingLabel));

  if (trigger) {
    trigger.dataset.modalHash = `#${SHARE_MODAL_ID}`;
    trigger.dataset.isModalTrigger = 'true';
  }
  const { getModal } = await import('../../../c2/blocks/modal/modal.js');
  const dialog = await getModal(null, {
    id: SHARE_MODAL_ID,
    class: 'blog-share-modal',
    title: labels.heading,
    content,
  });
  if (!dialog) return null;
  dialog.querySelector('.dialog-close')?.setAttribute('aria-label', labels.close);
  return dialog;
}

let shareModalRequest;

export async function openShareModal(trigger) {
  const existing = document.getElementById(SHARE_MODAL_ID);
  if (existing) return existing;
  if (!shareModalRequest) {
    shareModalRequest = createShareModal(trigger).finally(() => {
      shareModalRequest = null;
    });
  }
  return shareModalRequest;
}

export function buildShareButton(config) {
  const button = createTag('button', {
    type: 'button',
    class: 'blog-header-share',
    'aria-haspopup': 'dialog',
    'data-modal-hash': `#${SHARE_MODAL_ID}`,
  });
  // The label is its own text node, so the localized text swaps in beside the icon.
  const label = document.createTextNode('');
  const icon = iconSpan('share');
  button.append(label, icon);
  setPlaceholderText(label, { key: 'blog-share', english: 'Share' }, config)
    .catch((e) => logError(`share label failed: ${e.message}`));
  loadIconSpans([icon])
    .then(([loaded]) => { if (!loaded) icon.remove(); })
    .catch((e) => {
      icon.remove();
      logError(`share icon failed to load: ${e.message}`);
    });
  button.addEventListener('click', () => {
    openShareModal(button).catch((e) => logError(`share dialog failed to open: ${e.message}`));
  });
  return button;
}
