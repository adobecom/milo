/* eslint-disable react-hooks/exhaustive-deps */
import { html, render, useContext, useState, useEffect } from '../../deps/htm-preact.js';
import { utf8ToB64, loadBlock, createTag, getConfig } from '../../utils/utils.js';
import { ConfiguratorContext, ConfiguratorProvider, saveStateToLocalStorage, loadStateFromLocalStorage } from './context.js';
import Accordion from '../../ui/controls/Accordion.js';
import CopyBtn from '../../ui/controls/CopyBtn.js';
import { Input, Select } from '../../ui/controls/formControls.js';
import LinkField from './link-field.js';
import FieldsPanel from './fields-panel.js';
import {
  STEP_PREF, VISIBILITY_PREFIX, FILTER_PREFIX, META_KEYS,
  parseOptions, createFieldMap, getTemplateRules,
} from './field-map.js';

const CONFIG_URL = 'https://milo.adobe.com/tools/marketo';
const MANAGED_PREFIXES = [VISIBILITY_PREFIX, FILTER_PREFIX];

async function fetchData(url) {
  const resp = await fetch(url.toLowerCase());

  if (!resp.ok) throw new Error('Network error');

  const json = await resp.json();
  return json;
}

export const getDefaultStates = (panels) => Object.values(panels).reduce((defaults, panel) => {
  panel.forEach(({ prop, default: defaultValue = '' }) => {
    if (prop) defaults[prop] = defaultValue;
  });
  return defaults;
}, {});

export const cleanPanelData = (data) => {
  data.forEach((field) => {
    if (field.prop) {
      field.prop = field.prop.toLowerCase();
    }
    if (field.required) {
      field.required = field.required.toLowerCase();
    }
  });
  return data;
};

export const getConfigOptions = (json) => {
  if (json[':names'].includes('metadata')) {
    return json.metadata.data.reduce((sheets, column) => {
      const sheetName = column.sheet ?? column.Sheet;
      const sheetTitle = column.title ?? column.Title;

      sheets[sheetTitle] = json[sheetName.replace('helix-', '')].data;
      return sheets;
    }, {});
  }
  /* c8 ignore next 4 */
  return json[':names'].sort().reduce((sheets, sheetName) => {
    if (!['form-fields', 'template-rules'].includes(sheetName)) {
      sheets[sheetName] = json[sheetName].data;
    }
    return sheets;
  }, {});
};

const SUCCESS_TYPE = 'form.success.type';
const SUCCESS_CONTENT = 'form.success.content';
const SUCCESS_URL = 'form.success.url';
const SUCCESS_URL_TEXT = 'form.success.url-text';
const SUCCESS_URL_FIELD = {
  prop: SUCCESS_URL,
  label: 'Success URL',
  description: 'Destination opened after a successful submission.',
};

const isHttpUrl = (value = '') => {
  try {
    return /^https?:\/\//i.test(value.trim()) && !!new URL(value.trim());
  } catch {
    return false;
  }
};

const getUrlWarning = (type, value) => {
  if (!isHttpUrl(value)) return 'Please provide a valid destination URL.';
  const { hostname } = new URL(value.trim());
  const { prodDomains = [], stageDomainsMap = {} } = getConfig();
  const internal = [window.location.hostname, 'localhost'].includes(hostname)
    || /\.aem\.(page|live)$/.test(hostname)
    || prodDomains.includes(hostname)
    || Object.keys(stageDomainsMap).some((domain) => new RegExp(domain).test(hostname));
  if (type === 'redirect' && !internal) return 'Please set type to new tab.';
  if (type === 'new-tab' && internal) return 'Please set type to redirect.';
  return '';
};

const Fields = ({ fieldsData }) => {
  const { state, dispatch } = useContext(ConfiguratorContext);

  const onChange = (prop, value) => {
    dispatch({
      type: 'SET_VALUE',
      prop,
      value,
    });
  };

  const type = state?.[SUCCESS_TYPE];
  const isRedirect = !type || type === 'redirect';
  const showUrl = isRedirect || type === 'new-tab';
  const fields = fieldsData.some((field) => field.prop === SUCCESS_URL)
    ? fieldsData
    : fieldsData.flatMap((field) => (
      field.prop === SUCCESS_CONTENT ? [field, SUCCESS_URL_FIELD] : [field]
    ));

  return fields.map((field) => {
    const { prop } = field;
    const value = state?.[prop];
    const required = field.required === 'yes';

    if (prop === SUCCESS_CONTENT && isRedirect) return null;
    if (prop === SUCCESS_URL && !showUrl) return null;
    if (prop === SUCCESS_URL_TEXT) return null;

    if (prop === SUCCESS_URL) {
      const destination = value ?? (isRedirect ? state?.[SUCCESS_CONTENT] : undefined);
      const warning = getUrlWarning(type, destination);
      return html`
        ${type === 'new-tab'
    ? html`<${LinkField} name=${prop} label=${field.label} tooltip=${field.description} url=${value} text=${state?.[SUCCESS_URL_TEXT]}
      onChange=${({ url, text }) => {
    onChange(SUCCESS_URL, url);
    onChange(SUCCESS_URL_TEXT, text);
  }} />`
    : html`<${Input} label=${field.label} name=${prop} tooltip=${field.description} type="text"
          value=${destination} onChange=${(newValue) => onChange(prop, newValue)} />`}
        ${warning && html`<p class="field-warning" role="status">${warning}</p>`}
      `;
    }

    if (prop === SUCCESS_CONTENT) {
      return html`
        <${Input} label=${field.label} name=${prop} tooltip=${field.description} type="text" value=${value}
          onValidate=${(val) => !isHttpUrl(val)} onChange=${(newValue) => onChange(prop, newValue)} isRequired=${required} />
        ${isHttpUrl(value) && html`<p class="field-warning" role="status">${type === 'new-tab'
    ? 'Please enter the link in Success URL field below.'
    : 'Please set type to redirect / new tab.'}</p>`}
      `;
    }

    if (!field.options) {
      return html`
        <${Input} label=${field.label} name=${prop} tooltip=${field.description} type="text" value=${value} onChange=${(newValue) => onChange(prop, newValue)} isRequired=${required} />
      `;
    }

    const options = parseOptions(field.options);
    if (prop === SUCCESS_TYPE && !('new-tab' in options)) options['new-tab'] = 'new tab';

    return html`
      <${Select} label=${field.label} name=${prop} options=${options} tooltip=${field.description} value=${value} onChange=${(newValue) => onChange(prop, newValue)} isRequired=${required} />
    `;
  });
};

const validateState = (state, panelsData) => {
  const validatedState = {};

  Object.values(panelsData).forEach((panelConfig) => {
    panelConfig.forEach((field) => {
      const key = field?.prop;
      if (key && key !== STEP_PREF && key in state) {
        validatedState[key] = state[key];
      }
    });
  });

  Object.keys(state).forEach((key) => {
    if (MANAGED_PREFIXES.some((p) => key.startsWith(p))
      || META_KEYS.includes(key) || key === SUCCESS_URL || key === SUCCESS_URL_TEXT) {
      validatedState[key] = state[key];
    }
  });

  const stepPreferences = state[STEP_PREF] || {};
  const count = Object.values(stepPreferences).findLastIndex((fields) => fields?.length) + 1 || 1;
  if (count > 1) validatedState[STEP_PREF] = stepPreferences;
  if (validatedState['form id']) {
    validatedState['form.id'] = validatedState['form id'];
  } else if (validatedState['form.id']) {
    validatedState['form id'] = validatedState['form.id'];
  }

  return validatedState;
};

const AdvancedPanel = ({ lsKey }) => {
  const { state, dispatch } = useContext(ConfiguratorContext);
  const [supportedLanguages, setSupportedLanguages] = useState([]);
  const windowUrl = new URL(window.location.href);
  const isPreview = windowUrl.searchParams.get('preview') === '1';
  const currentLocale = windowUrl.searchParams.get('lang');
  const localeIndex = supportedLanguages.findIndex((lang) => lang === currentLocale);

  useEffect(() => {
    const handleMessage = (event) => {
      if (event.origin !== window.location.origin) return;
      if (event.data.type === 'supportedLanguages' && event.data.data) {
        setSupportedLanguages(event.data.data);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const onClick = () => {
    const firstPanel = document.querySelector('.accordion-item button[aria-label=Expand]');

    localStorage.removeItem(lsKey);
    dispatch({ type: 'RESET_STATE' });
    saveStateToLocalStorage(state, lsKey);
    firstPanel.click();
  };

  const debugState = () => {
    // eslint-disable-next-line no-console
    console.log('Configuration:', JSON.stringify(state, null, 2));
  };

  const togglePreview = () => {
    if (isPreview) {
      windowUrl.searchParams.delete('preview');
    } else {
      windowUrl.searchParams.set('preview', '1');
    }
    window.location.href = windowUrl.toString();
  };

  const changeLocale = (locale) => {
    if (supportedLanguages[locale] === 'en_us') {
      windowUrl.searchParams.delete('lang');
    } else {
      windowUrl.searchParams.set('lang', supportedLanguages[locale]);
    }
    window.location.href = windowUrl.toString();
  };

  return html`
    <button class="resetToDefaultState" onClick=${onClick}>Reset to default state</button>
    <div class="debug-settings">
      <button class="debug" onClick=${debugState}>Debug State</button>
      <button role="switch" aria-checked=${isPreview} class="preview ${isPreview ? ' active' : ''}" onClick=${togglePreview}>Toggle Console Preview</button>
    </div>
    <${Select} label="Test Language" name="lang" options=${supportedLanguages} value=${localeIndex > -1 ? localeIndex : 0} onChange=${changeLocale} />
  `;
};

const getPanels = (panelsData, lsKey, templateRules, fieldMap) => {
  const hasFormFields = Object.keys(templateRules).length > 0
    && fieldMap.fields.some((field) => field.prop);
  const managedProps = new Set(hasFormFields
    ? ['form.template', ...fieldMap.fields.map((field) => field.prop).filter(Boolean)] : []);
  const panels = [];

  Object.entries(panelsData).forEach(([panelName, panelConfig]) => {
    const fieldsData = panelConfig.filter((field) => !managedProps.has(field.prop));
    if (!fieldsData.length) return;
    panels.push({
      title: panelName.substring(0, 1).toUpperCase() + panelName.substring(1),
      content: html`<${Fields} fieldsData=${fieldsData} />`,
    });
  });

  if (hasFormFields) {
    const coreIndex = panels.findIndex((panel) => panel.title === 'Core Preferences');
    panels.splice(coreIndex + 1, 0, {
      title: 'Form Fields',
      content: html`<${FieldsPanel} templateRules=${templateRules} fieldMap=${fieldMap} />`,
    });
  }

  panels.push({
    title: 'Advanced',
    content: html`<${AdvancedPanel} lsKey=${lsKey}/>`,
  });

  return panels;
};

const getDataUrl = (state) => `${CONFIG_URL}#${utf8ToB64(JSON.stringify(state))}`;

const Configurator = ({ title, panelsData, lsKey, templateRules, fieldMap }) => {
  const { state } = useContext(ConfiguratorContext);
  const panels = getPanels(panelsData, lsKey, templateRules, fieldMap);

  const configFormValidation = () => {
    const invalidInputs = document.querySelectorAll('.input-invalid');
    const hasInputsValid = invalidInputs.length === 0;

    invalidInputs.forEach((input) => {
      const requiredPanel = input.closest('.accordion-item');
      const requiredPanelExpandButton = requiredPanel.querySelector('button[aria-label=Expand]');
      /* c8 ignore next 3 */
      if (requiredPanelExpandButton) {
        requiredPanelExpandButton.click();
      }
      input.focus();
    });

    return hasInputsValid;
  };

  const getContent = () => {
    const validatedState = validateState(state, panelsData);
    const url = getDataUrl(validatedState);
    const dateStr = new Date().toLocaleString('us-EN', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hour12: false,
    });

    return {
      content: url,
      contentHtml: `<a href=${url}>${title} Configurator ${dateStr}</a>`,
    };
  };

  useEffect(() => {
    const contentEl = document.querySelector('.content-panel');
    const validatedState = validateState(state, panelsData);
    const windowUrl = new URL(window.location.href);
    const iframeUrl = new URL(windowUrl.origin + windowUrl.pathname);
    const allowedParams = ['preview', 'milolibs', 'marketolibs', 'lang', 'marketoform'];
    const { searchParams } = windowUrl;
    allowedParams.forEach((param) => {
      if (searchParams.has(param)) {
        iframeUrl.searchParams.set(param, searchParams.get(param));
      }
    });
    const iframe = createTag('iframe', { class: 'preview', src: iframeUrl.toString(), title: 'Form preview' });
    const previews = [iframe];
    if (['new-tab', 'msg', 'message'].includes(validatedState[SUCCESS_TYPE])) {
      iframeUrl.searchParams.set('form', 'thank-you');
      previews.push(createTag('iframe', { class: 'thank-you', src: iframeUrl.toString(), title: 'Thank you preview' }));
    }
    saveStateToLocalStorage(validatedState, lsKey);
    contentEl.replaceChildren(...previews);
  }, [state]);

  return html`
    <div class="tool-header">
      <div class="tool-title">
        <h1>${title} Configurator</h1>
      </div>
      <${CopyBtn} getContent=${getContent} configFormValidation=${configFormValidation} />
    </div>
    <div class="tool-content">
      <div class="config-panel">
        <${Accordion} lskey=${lsKey} items=${panels} alwaysOpen=${false} />
      </div>
      <div class="content-panel">
      </div>
    </div>
  `;
};

const ConfiguratorWrapper = ({ title, link }) => {
  const lsKey = `${title.toLowerCase().replace(' ', '-')}-ConfiguratorState`;
  const [data, setData] = useState(null);
  const [templateRules, setTemplateRules] = useState({});
  const [fieldMap, setFieldMap] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState(null);

  useEffect(() => {
    fetchData(link)
      .then((json) => {
        const config = getConfigOptions(json);
        Object.values(config).forEach((panelData) => {
          cleanPanelData(panelData);
        });
        const preferences = Object.values(config).flat();
        setFieldMap(createFieldMap(preferences));
        setData(config);
        setTemplateRules(getTemplateRules(json['template-rules']?.data, preferences));
      })
      .catch((error) => {
        setErrorMessage(error);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [link]);

  if (loading) {
    return html`
      <div class="tool-header">
        <div class="tool-title">
          <h1>${title} Configurator</h1>
        </div>
      </div>
      <div class="tool-content">
        <div class="loading">Loading Configurator...</div>
      </div>
    `;
  }

  if (errorMessage) {
    return html`
      <div class="tool-header">
        <div class="tool-title">
          <h1>${title}</h1>
        </div>
      </div>
      <div class="tool-content">
        <div class="error">Error: ${errorMessage.message}</div>
      </div>
    `;
  }

  const defaults = getDefaultStates(data);
  Object.assign(defaults, fieldMap.applyTemplate(defaults['form.template'], templateRules));

  return html`
  <${ConfiguratorProvider} defaultState=${defaults} lsKey=${lsKey}>
    <${Configurator} title=${title} panelsData=${data} lsKey=${lsKey} templateRules=${templateRules} fieldMap=${fieldMap} />
  </${ConfiguratorProvider}>
  `;
};

function createDataBlock(blockClass, data) {
  const url = getDataUrl(data);
  const link = createTag('a', { href: url }, url);
  const row = createTag('div', null, link);
  const block = createTag('div', { class: blockClass }, row);

  return block;
}

export default async function init(el) {
  const children = Array.from(el.querySelectorAll(':scope > div'));
  const title = children[0].textContent.trim();
  const linkElement = children[1].querySelector('a[href$="json"]');
  const link = linkElement?.href;
  // If the block is loaded in an iframe, replace it with the block itself
  if (window.self !== window.top) {
    const lsKey = `${title.toLowerCase().replace(' ', '-')}-ConfiguratorState`;
    const state = loadStateFromLocalStorage(lsKey);
    const marketoBlock = createDataBlock('marketo', state);
    const thankYou = window.location.search.includes('form=thank-you');
    const previewHeader = createTag('div', null, thankYou ? 'Success Preview' : 'Form Preview');

    el.replaceWith(previewHeader, marketoBlock);
    await loadBlock(marketoBlock);

    const postMarketoRules = () => {
      if (window?.MktoForms2) {
        window.MktoForms2.whenReady(() => {
          window.parent.postMessage({ type: 'supportedLanguages', data: window.SUPPORTED_LANGUAGES }, '*');
        });
      } else {
        setTimeout(postMarketoRules, 100);
      }
    };
    postMarketoRules();
    return;
  }
  el.innerHTML = '';

  const app = html`
    <${ConfiguratorWrapper} title=${title} link=${link} />
  `;

  render(app, el);
}
