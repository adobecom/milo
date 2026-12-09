import { createTag, getConfig, loadStyle } from '../../utils/utils.js';

function getDetails(el, formData) {
  const formID = formData['form id'];
  const { template, subtype } = window.mcz_marketoForm_pref.form;
  const successType = window.mcz_marketoForm_pref.form.success.type;
  const { content: successContent, url: successUrl } = window.mcz_marketoForm_pref.form.success;
  const authoredType = formData['form.success.type'];
  const showMessage = authoredType !== 'redirect';
  const showUrl = ['redirect', 'new-tab'].includes(authoredType);
  const successUrlElement = successUrl
    ? `<a href="${successUrl}" target="_blank">${successUrl}</a>`
    : successUrl;
  let multiStep = null;

  if (el.classList.contains('multi-step')) {
    multiStep = el.classList.contains('multi-3') ? '3-step' : '2-step';
  }

  return `
    <button class="miw-close" aria-label="Close"></button>
    <p>Marketo Form Info</p>
    <p>Form ID: <span>${formID || '(not set)'}</span></p>
    <p>Template: <span>${template || '(not set)'}</span></p>
    <p>Subtype: <span>${subtype || '(not set)'}</span></p>
    <p>Multi-step: <span>${multiStep || '(not set)'}</span></p>
    <p>Success type: <span>${authoredType || successType || '(not set)'}</span></p>
    ${showMessage ? `<p>Success message: <span>${successContent || '(not set)'}</span></p>` : ''}
    ${showUrl ? `<p>Success URL: <span>${successUrlElement || '(not set)'}</span></p>` : ''}
    <p>Marketo libs: <span>(not set)</span></p>
  `;
}

function createWidget(el, formData) {
  const icon = createTag('svg', { class: 'miw-icon' });
  const badge = createTag('span', { class: 'miw-badge' }, [icon, 'Marketo']);
  const details = createTag('div', { class: 'miw-details hidden' });
  const widget = createTag('div', { class: 'marketo-info-widget' }, [badge, details]);

  widget.addEventListener('click', (e) => {
    if (e.target.closest('.miw-close')) {
      e.stopPropagation();
      widget.remove();
      return;
    }
    if (e.target.closest('.miw-badge')) {
      if (details.classList.contains('hidden')) details.innerHTML = getDetails(el, formData);
      details.classList.toggle('hidden');
      widget.classList.toggle('miw-open');
    }
  });

  return widget;
}

export default function main(el, formData) {
  const { miloLibs, codeRoot } = getConfig();
  const base = miloLibs || codeRoot;
  loadStyle(`${base}/blocks/marketo/status.css`, () => {
    el.appendChild(createWidget(el, formData));
  });
}
