import { createTag, getConfig, loadStyle } from '../../../utils/utils.js';

export default function init(el, config, blockBase) {
  const { miloLibs, codeRoot } = getConfig();
  loadStyle(`${miloLibs || codeRoot}/blocks/marketo/status.css`);
  const badge = createTag('button', { class: 'miw-badge', type: 'button', 'aria-expanded': 'false' }, [
    createTag('span', { class: 'miw-icon', 'aria-hidden': 'true' }), 'Marketo',
  ]);
  const details = createTag('div', { class: 'miw-details hidden' });
  const widget = createTag('div', { class: 'marketo-info-widget' }, [badge, details]);
  badge.addEventListener('click', () => {
    const open = details.classList.contains('hidden');
    if (open) {
      const form = window.mcz_marketoForm_pref?.form || {};
      const close = createTag('button', { class: 'miw-close', type: 'button', 'aria-label': 'Close' });
      close.addEventListener('click', () => { widget.remove(); });
      details.replaceChildren(close, createTag('p', {}, 'Marketo Form Info'));
      const { hostname } = new URL(blockBase, window.location.href);
      const branch = hostname === 'localhost' ? 'local' : hostname.split('--')[0];
      const values = [
        ['Form ID', config['form id']],
        ['Template', form.template],
        ['Subtype', form.subtype],
        ['Multi-step', 'Not supported'],
        ['Success type', form.success?.type || config['form.success.type']],
        ['Success content', form.success?.content || config['form.success.content']],
        ['Marketo libs', hostname.includes('--') || hostname === 'localhost' ? branch : 'main'],
      ];
      values.forEach(([label, value]) => {
        const content = createTag('span');
        if (label === 'Success content' && /^https?:\/\//i.test(value)) {
          const link = createTag('a', { href: value, target: '_blank', rel: 'noopener noreferrer' });
          link.textContent = value;
          content.append(link);
        } else {
          content.textContent = value || '(not set)';
        }
        details.append(createTag('p', {}, [`${label}: `, content]));
      });
    }
    details.classList.toggle('hidden', !open);
    widget.classList.toggle('miw-open', open);
    badge.setAttribute('aria-expanded', String(open));
  });
  el.append(widget);
}
