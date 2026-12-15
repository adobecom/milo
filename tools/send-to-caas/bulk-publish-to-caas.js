/* eslint-disable no-continue */
import { loadScript, loadStyle } from '../../libs/utils/utils.js';
import { getImsToken } from '../utils/utils.js';
import {
  loadTingleModalFiles,
  showAlert,
  showConfirm,
} from './send-to-caas.js';
import {
  getCardMetadata,
  getCaasProps,
  createIdentityLogger,
  getFloodgateColorFromHost,
  initBulkPublisherLingoMapping,
  loadCaasTags,
  postDataToCaaS,
  getConfig,
  setConfig,
  validateCaasPayload,
} from './send-utils.js';
import { getGrayboxExperienceId } from '../../libs/blocks/caas/utils.js';
import {
  isFlagEnabled,
  isFlagUnrecognized,
  isHtmlIdentityEnabled,
  isLegacyHtmlExtEnabled,
  normalizeSections,
  findUnrecognizedSections,
} from '../../libs/utils/caasIdentity.js';
import comEnterpriseToCaasTagMap from './comEnterpriseToCaasTagMap.js';

const logIdentity = createIdentityLogger('caas-bulk-publish');

const BODY = document.body;
const STATUS_EL = BODY.querySelector('.status');
const SIGNEDIN_EL = BODY.querySelector('.status-signed-in');
const SIGNEDOUT_EL = BODY.querySelector('.status-signed-out');

// Stores caasProps payloads from the most recent dry run, keyed by entity ID
const dryRunPayloads = new Map();

STATUS_EL.addEventListener('click', (e) => {
  const link = e.target.closest('.dry-run-payload');
  if (!link) return;
  e.preventDefault();
  const entityId = link.dataset.entityid;
  const payload = dryRunPayloads.get(entityId);
  if (!payload) return;
  const json = JSON.stringify(payload, null, 2);
  showAlert(`<h3>Dry Run Payload</h3><pre style="white-space:pre-wrap;font-size:13px;max-height:60vh;overflow-y:auto">${json}</pre>`);
});

const LS_KEY = 'bulk-publish-caas';
const FIELDS = ['presetSelector', 'host', 'repo', 'owner', 'caasEnv', 'urls', 'contentType', 'publishToFloodgate', 'htmlIdentitySections'];
const FIELDS_CB = ['draftOnly', 'dryRun', 'useHtml', 'htmlIdentity', 'usePreview', 'languageFirst'];
const DEFAULT_VALUES = {
  preset: 'default',
  caasEnv: 'prod',
  contentType: '',
  excelFile: '',
  host: 'business.adobe.com',
  owner: 'adobecom',
  repo: 'bacom',
  urls: '',
  publishToFloodgate: 'default',
  htmlIdentitySections: '',
};
const DEFAULT_VALUES_CB = {
  draftOnly: false,
  dryRun: false,
  usePreview: false,
  useHtml: false,
  htmlIdentity: false,
  languageFirst: false,
};

// Hold the selected preset data
let selectedPreset = {};

// Throws rather than returning [] on a non-ok response. An empty array is
// indistinguishable from "the sheet has no rows", and the identity policy is
// reconciled against this fetch -- so a 403/404/503 read as an empty sheet is a
// failure the operator is never told about, while they keep publishing under a
// policy that could not be checked. The caller's .catch surfaces it and leaves
// the stored policy alone.
//
// Exported for tests: that ok/non-ok boundary is the whole fix, and the only
// other seam is getPresetsData, which is DOM-bound.
export const fetchExcelJson = async (url) => {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const json = await resp.json();
  return json.data;
};

const checkIms = async (prompt = true) => {
  const accessToken = await getImsToken(loadScript);
  if (!accessToken && prompt) {
    const shouldLogIn = await showConfirm(
      'You must be logged in with an Adobe ID in order to publish to CaaS.\nDo you want to log in?',
    );
    if (shouldLogIn) {
      const { signInContext } = getConfig();
      window.adobeIMS.signIn(signInContext);
    }
    return false;
  }
  return accessToken;
};

const getPageDom = async (url, now) => {
  try {
    const resp = await fetch(`${url}?timestamp=${now.getTime()}`);
    if (!resp.ok) return { error: `${resp.status}: ${resp.statusText}` };
    const html = await resp.text();
    const dp = new DOMParser();
    const dom = dp.parseFromString(html, 'text/html');
    return { dom, lastModified: resp.headers.get('last-modified') };
  } catch (err) {
    return { error: err.message };
  }
};

const updateTagsFromSheetData = (tags, sheetTagsStr) => {
  const sheetTags = sheetTagsStr.split(',');
  const tagSet = new Set(tags.map((t) => t.id));

  sheetTags.forEach((sheetTag) => {
    if (sheetTag.startsWith('caas:')) {
      tagSet.add(sheetTag);
      return;
    }
    const newTag = comEnterpriseToCaasTagMap[sheetTag];
    if (newTag) {
      tagSet.add(newTag);
    }
  });

  return [...tagSet].map((t) => ({ id: t }));
};

const showResultsOptions = () => {
  STATUS_EL.classList.add('show-options');
};

const resetResultsTables = () => {
  STATUS_EL.classList.remove('show-options');
  const successTable = document.querySelector('.success-table');
  const successTBody = successTable.querySelector('tbody');
  successTBody.innerHTML = '';
  successTable.style.display = 'none';
  const errorTable = document.querySelector('.error-table');
  const errorTBody = errorTable.querySelector('tbody');
  errorTBody.innerHTML = '';
  errorTable.style.display = 'none';
};

const showSuccessTable = (successArr, dryRun = false) => {
  showResultsOptions();
  const env = getConfig().caasEnv === 'prod' ? '' : `-${getConfig().caasEnv}`;
  const chimeraEndpoint = `https://14257-chimera${env}.adobeioruntime.net/api/v1/web/chimera-0.0.1/collection?debug=1&featuredCards=`;
  const successTable = document.querySelector('.success-table');
  const tableBody = successTable.querySelector('tbody');
  successTable.style.display = 'block';
  let index = 0;
  /* eslint-disable no-plusplus */
  successArr.forEach(([pageUrl, response, langFirst, langValue]) => {
    const statusLabel = dryRun ? '<td class="dry-run">Dry Run</td>' : '<td class="ok">OK</td>';
    const langClass = dryRun ? 'dry-run' : '';
    const langFirstCell = `<td class="${langClass}">${langFirst ? 'true' : 'false'}</td>`;
    const langValueCell = `<td class="${langClass}">${langValue || ''}</td>`;
    const entityCell = dryRun
      ? `<td class="entityid"><a href="#" class="dry-run-payload" data-entityid="${response}" title="View payload that would be sent to CaaS">${response}</a></td>`
      : `<td class="entityid"><a target="_blank" href="${chimeraEndpoint}${response}" title="View Card JSON">${response}</a></td>`;
    tableBody.innerHTML += `<tr>
      <td>${++index}</td>
      ${statusLabel}
      <td><a href="${pageUrl}" target="_blank" title="View page">${pageUrl}</a></td>
      ${langFirstCell}
      ${langValueCell}
      ${entityCell}
    </tr>`;
  });
  /* eslint-enable no-plusplus */
};

const showErrorTable = (errorArr) => {
  showResultsOptions();
  const errorTable = document.querySelector('.error-table');
  const tableBody = errorTable.querySelector('tbody');
  errorTable.style.display = 'block';
  let index = 0;
  /* eslint-disable no-plusplus */
  errorArr.forEach(([pageUrl, response]) => {
    index += 1;
    const message = response.message ? response.message : response;
    tableBody.innerHTML += `<tr>
      <td>${index}</td>
      <td class="error">Failed</td>
      <td><a href="${pageUrl}" target="_blank">${pageUrl}</a></td>
      <td>${message}</td>
    </tr>`;
  });
  /* eslint-enable no-plusplus */
};

export const processData = async (data, accessToken) => {
  const errorArr = [];
  const successArr = [];
  let index = 0;
  let keepGoing = true;
  const now = new Date();
  dryRunPayloads.clear();

  const statusModal = showAlert('', { btnText: 'Cancel', onClose: () => { keepGoing = false; } });
  try {
    await loadCaasTags();
  } catch (e) {
    statusModal.close();
    showAlert(e.message, { error: true });
    return;
  }
  const {
    caasEnv,
    draftOnly,
    dryRun,
    host,
    owner,
    repo,
    useHtml,
    usePreview,
    previewHost,
    publishToFloodgate,
    languageFirst,
    autoDetectLingo,
    htmlIdentity,
    htmlIdentitySections,
  } = getConfig();

  if (!repo) {
    showAlert('You must select a Preset, or use the Advanced option to enter the necessary information.', { error: true });
    if (statusModal.modal) statusModal.close();
    return;
  }

  const hostFgColor = getFloodgateColorFromHost(host);
  const floodgateColor = hostFgColor || publishToFloodgate;
  // Authored per preset in the bulk publisher presets sheet, so teams can turn
  // the forced-`.html` identity policy on per site without a code change.
  const htmlIdentityEnabled = isHtmlIdentityEnabled(htmlIdentity);

  let domain = `https://${host}`;

  if (usePreview) {
    domain = `https://${previewHost}`;
  } else if (floodgateColor !== 'default' && !hostFgColor) {
    domain = `https://main--${repo}--${owner}.aem.live`;
  }

  initBulkPublisherLingoMapping();

  for (const page of data) {
    if (!keepGoing) break;

    try {
      const rawUrl = page.Path || page.path || page.url || page.URL || page.Url || page;
      const { pathname } = new URL(rawUrl);
      const pathnameNoHtml = pathname.replace('.html', '');
      const prodUrl = `${host}${pathnameNoHtml}${useHtml ? '.html' : ''}`;
      const pageUrl = `${domain}${pathname}`;

      index += 1;
      statusModal.setContent(`Publishing ${index} of ${data.length}:<br>${pageUrl}`);

      const { dom, error, lastModified } = await getPageDom(pageUrl, now);
      if (error) {
        errorArr.push([pageUrl, error]);
        continue;
      }

      setConfig({ bulkPublish: true, doc: dom, pageUrl, lastModified });
      const { caasMetadata, errors } = await getCardMetadata({
        prodUrl,
        htmlIdentity: htmlIdentityEnabled,
        htmlIdentitySections,
        host,
        repo,
        floodgatecolor: floodgateColor,
        languageFirst,
        autoDetectLingo,
      });

      if (errors.length) {
        errorArr.push([pageUrl, errors]);
        continue;
      }

      const tagField = page['cq:tags'] || page.tags;
      if (tagField) {
        const updatedTags = updateTagsFromSheetData(caasMetadata.tags, tagField);
        caasMetadata.tags = updatedTags;
      }

      if (!caasMetadata.tags.length) {
        errorArr.push([pageUrl, 'No tags on page']);
        continue;
      }

      // Extract graybox experience ID from the host
      const grayboxExperienceId = getGrayboxExperienceId(host, '');

      const caasProps = getCaasProps(caasMetadata, pageUrl);
      validateCaasPayload(caasProps);

      // Add graybox experience ID to caasProps if found
      if (grayboxExperienceId) {
        caasProps.gbExperienceID = grayboxExperienceId;
      }

      const langValue = `${caasMetadata.lang}_${caasMetadata.country}`;
      const actualLangFirst = caasMetadata.country === 'xx';

      if (dryRun) {
        dryRunPayloads.set(caasMetadata.entityid, caasProps);
        successArr.push([pageUrl, caasMetadata.entityid, actualLangFirst, langValue]);
        continue;
      }

      const response = await postDataToCaaS({
        accessToken,
        caasEnv: caasEnv?.toLowerCase(),
        caasProps,
        draftOnly,
      });

      if (response.success) {
        successArr.push([pageUrl, caasMetadata.entityid, actualLangFirst, langValue]);
      } else {
        errorArr.push([pageUrl, response]);
      }
    } catch (e) {
      errorArr.push(['Error:', e.message]);
    }
  }

  if (statusModal.modal) statusModal.close();

  SIGNEDIN_EL.style.display = 'none';
  SIGNEDOUT_EL.style.display = 'none';

  resetResultsTables();
  if (successArr.length) {
    showSuccessTable(successArr, dryRun);
  }
  if (errorArr.length) {
    showErrorTable(errorArr);
  }

  if (dryRun) {
    showAlert(`Dry run complete. ${successArr.length} pages validated. ${errorArr.length} pages failed validation.`);
  } else {
    showAlert(`Successfully published ${successArr.length} pages. \n\n Failed to publish ${errorArr.length} pages.`);
  }
};

const bulkPublish = async () => {
  const accessToken = await checkIms();
  if (!accessToken) return;

  const { urls } = getConfig();

  if (!urls) {
    await showAlert('Enter a URL or list of URLs, each on a separate line, to be sent to CaaS.', { error: true });
  }

  const data = urls ? urls.split('\n') : '';

  await processData(data, accessToken);
};

const loadFromLS = () => {
  BODY.classList = '';
  const ls = localStorage.getItem(LS_KEY);
  if (!ls || !ls.includes('presetSelector') || !ls.includes('previewHost')) return;
  try {
    setConfig(JSON.parse(ls));
    const config = getConfig();
    FIELDS.forEach((field) => {
      document.getElementById(field).value = config[field] ?? DEFAULT_VALUES[field];
      if (field === 'presetSelector' && config[field] === 'advanced') {
        BODY.classList = 'advanced';
      } else if (field === 'presetSelector' && config[field] !== 'default') {
        BODY.classList = 'preset';
      }
    });
    FIELDS_CB.forEach((field) => {
      document.getElementById(field).checked = config[field] ?? DEFAULT_VALUES_CB[field];
    });

    /* c8 ignore next */
  } catch (e) { /* do nothing */ }
};

const publishWarning = document.querySelector('.publish-warning');
const checkCaasEnv = () => {
  // eslint-disable-next-line no-undef
  if (!caasEnv.value) caasEnv.value = 'prod';
  // eslint-disable-next-line no-undef
  if (caasEnv.value === 'prod' && !draftOnly.checked && !dryRun.checked) {
    publishWarning.style.height = '30px';
  } else {
    publishWarning.style.height = '0';
  }
};

// presets options
const presetsJsonPath = 'https://milo.adobe.com/drafts/caas/bppresets.json';
// Seeded as an ARRAY, not `{}`: the change handler below calls .find on it,
// so a preset change dispatched before getPresetsData() resolves threw a
// TypeError and left the form half-applied. Pre-existing, surfaced by the
// preset-policy test.
let presetsData = [];

// loadFromLS restores the WHOLE saved config object, htmlIdentity and its
// section list included, so
// the stored value outlived the sheet it came from: un-authoring the column --
// the only rollback available to a publishing team -- left anyone who had
// already selected that preset still publishing with the policy on, silently
// and indefinitely. The sheet is the source of truth, so the stored value is
// reconciled against it as soon as the presets arrive.
export const reconcileHtmlIdentity = (presets) => {
  // A failed/unusable presets fetch is NOT evidence that the column was
  // un-authored. Treating it as such would silently turn the policy off on a
  // transient network error -- rehashing every card the operator then publishes.
  //
  // An EMPTY list is the same non-answer: a sheet that returns zero rows (a
  // renamed tab, a filtered view) cannot tell us the column was un-authored.
  // Reconciling against it would find no matching preset, read that as "the
  // column is off", and persist the rollback to localStorage -- so the policy
  // would stay off after the sheet recovered. No preset rows means no evidence.
  // Non-ok responses now throw in fetchExcelJson and arrive here as `null`.
  if (!Array.isArray(presets) || !presets.length) return;
  const stored = getConfig();
  const selected = stored?.presetSelector;
  if (!selected || selected === 'advanced' || selected === 'default') return;
  const live = presets.find((preset) => preset.id === selected);
  const liveValue = isHtmlIdentityEnabled(live?.htmlIdentity);
  // The section list is reconciled for the same reason and in the same pass:
  // it qualifies the policy, so a stale list is as wrong as a stale flag --
  // it re-forces `.html` onto a section's ids, or stops forcing it where the
  // sheet still says to. Normalized before comparing so a whitespace-only
  // edit in the sheet does not look like a change.
  const normalize = (value) => normalizeSections(value).join(',');
  const liveSections = normalize(live?.htmlIdentitySections);
  const flagStale = liveValue !== isHtmlIdentityEnabled(stored.htmlIdentity);
  const sectionsStale = liveSections !== normalize(stored.htmlIdentitySections);
  if (!flagStale && !sectionsStale) return;
  setConfig({ htmlIdentity: liveValue, htmlIdentitySections: liveSections });
  const el = document.getElementById('htmlIdentity');
  if (el) el.checked = liveValue;
  const sectionsEl = document.getElementById('htmlIdentitySections');
  if (sectionsEl) sectionsEl.value = liveSections;
  window.localStorage.setItem(LS_KEY, JSON.stringify(getConfig()));
};

// Returns the presets so callers can order work after they land. This used to
// drop the promise, which made `await getPresetsData()` resolve immediately and
// let reconcileHtmlIdentity race loadFromLS() -- it usually ran first, saw an
// empty config, and returned without reconciling anything.
const getPresetsData = async () => fetchExcelJson(presetsJsonPath)
  .then((presets) => {
    const separator = document.querySelector('.separator');
    const parent = separator.parentElement;
    presetsData = presets;
    presets.forEach((preset) => {
      const option = document.createElement('option');
      option.value = preset.id;
      option.text = `${preset.name} (${preset.id})`;
      parent.insertBefore(option, separator);
    });
    return presets;
  })
  .catch((e) => {
    // The rollback path depends on this fetch, so a failure must not look like
    // "nothing to reconcile" -- it means the stored policy could not be checked.
    logIdentity(`could not load presets (${e?.message || e}); htmlIdentity could not be reconciled against the sheet`, 'warning');
    // console alone is the wrong channel here: un-authoring the preset column is
    // the only rollback a publishing team has, and if this fetch failed that
    // rollback silently did not take effect. The operator is looking at this
    // page, so tell them here, before they publish a batch under a stale policy.
    showAlert(
      '<p><b>Presets could not be loaded.</b></p>'
      + '<p>The <b>Keep .html card identity</b> setting could not be checked '
      + 'against the sheet and may be stale. Verify the checkbox before publishing.</p>',
    );
    return null;
  });

const resetAdvancedOptions = () => {
  /* eslint-disable no-undef */
  caasEnv.value = 'prod';
  contentType.value = '';
  draftOnly.checked = false;
  dryRun.checked = false;
  useHtml.checked = false;
  htmlIdentity.checked = false;
  htmlIdentitySections.value = '';
  usePreview.checked = false;
  languageFirst.checked = false;
  autoDetectLingo.checked = false;
  publishToFloodgate.value = 'default';
  /* eslint-enable no-undef */
};

const setTheme = () => {
  const theme = localStorage.getItem('bp-theme');
  const useDarkTheme = theme === 'dark'
    || (theme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  if (useDarkTheme) {
    document.querySelector('.bulk-publisher').classList.add('dark');
    document.querySelector('#option-dark').checked = true;
  } else {
    document.querySelector('#option-light').checked = true;
  }
};

// Extracted so the identity policy a preset resolves to is assertable without
// dispatching a change event through the DOM. The pin below is precisely the
// kind of fix that reads as correct and silently stops working, so it needs a
// test that fails when it is removed -- which the inline handler could not have.
export const resolvePresetIdentityConfig = (preset = {}) => {
  // htmlIdentity is NEW, so no live cell can already mean something else: it
  // goes through the canonical parser, and a 'TRUE' or ' true ' cell is honored
  // rather than silently failing a strict === 'true'.
  //
  // useHtml is NOT new. It shipped reading `=== 'true'`, so a live preset
  // authored 'TRUE' or 'on' resolves to false today, and useHtml feeds prodUrl,
  // which is the uuid v5 hash input -- widening it would flip those presets'
  // public urls and silently rehash every card they publish, at merge, with no
  // rollback. It keeps the legacy parser for the same reason resolveHtmlExt
  // does, and is reported rather than quietly honored.
  if (typeof preset.useHtml === 'string'
    && !isLegacyHtmlExtEnabled(preset.useHtml)
    && isFlagEnabled(preset.useHtml)) {
    logIdentity(
      `useHtml '${preset.useHtml}' on preset '${preset.id}' was read as false `
      + 'before the parser was widened; keeping it false to avoid rehashing live cards. '
      + 'Author it as lowercase \'true\' to enable.',
      'error',
    );
  }
  // A cell that means neither true nor false resolves to OFF, which on the
  // identity path mints a second set of card ids. auto-publish already reports
  // this; the three publishers must not disagree on whether a typo is worth
  // mentioning, or the one that stays quiet becomes the one that drifts.
  ['useHtml', 'htmlIdentity'].forEach((flag) => {
    if (isFlagUnrecognized(preset[flag])) {
      logIdentity(
        `unrecognized ${flag} value '${preset[flag]}' on preset `
        + `'${preset.id}', treating as OFF`,
        'warning',
      );
    }
  });
  const badSections = findUnrecognizedSections(preset.htmlIdentitySections);
  if (badSections.length) {
    logIdentity(
      `unrecognized htmlIdentitySections entries '${badSections.join(', ')}' on preset `
      + `'${preset.id}': these name a path, host or glob rather than a path `
      + 'segment, so they match nothing and the section keeps forced-`.html` ids',
      'warning',
    );
  }
  return {
    useHtml: isLegacyHtmlExtEnabled(preset.useHtml),
    htmlIdentity: isHtmlIdentityEnabled(preset.htmlIdentity),
    // Taken from the preset in the same pass as the flag. `config` is seeded
    // from localStorage, so leaving this out carried the PREVIOUSLY selected
    // preset's list into this one -- and left a first-time operator, who has no
    // stored config at all, publishing flag-ON with no carve-out.
    htmlIdentitySections: normalizeSections(preset.htmlIdentitySections).join(','),
  };
};

// eslint-disable-next-line no-undef
presetSelector.addEventListener('change', () => {
  // eslint-disable-next-line no-undef
  const { value } = presetSelector;
  selectedPreset = presetsData.find((item) => item.id === value) || {};
  BODY.classList = '';

  if (value === 'advanced') {
    BODY.classList.add('advanced');
    // Advanced mode now exposes an htmlIdentity checkbox, so whatever is
    // currently set stays set and visible rather than being silently cleared.
    return;
  }
  if (value === 'default') {
    BODY.classList = '';
  } else {
    BODY.classList.add('preset');
  }

  resetAdvancedOptions();
  const ls = localStorage.getItem(LS_KEY);
  const config = ls ? JSON.parse(ls) : {};
  config.presetSelector = selectedPreset.id || 'default';
  // eslint-disable-next-line no-undef
  config.caasEnv = caasEnv.value;
  config.host = selectedPreset.host || '';
  config.owner = selectedPreset.owner || '';
  config.repo = selectedPreset.repo || '';
  Object.assign(config, resolvePresetIdentityConfig(selectedPreset));
  // Deliberately NOT converted to isFlagDisabled with the identity flags
  // resolved above in resolvePresetIdentityConfig. This cell has inverted
  // semantics and does not feed the identity hash, so switching it
  // would change language/country resolution for every existing preset -- a
  // behaviour change unrelated to card identity, and not one this ticket should
  // smuggle in.
  //
  // KNOWN LATENT DEFECT, pre-existing and unchanged here: this is a strict
  // `=== 'false'` compare, so the authored cells 'FALSE', 'False' and ' false '
  // all resolve to `languageFirst = false` -- the opposite of what the author
  // wrote. It is the same bug class the identity flags fix, left in place only
  // because the blast radius is language resolution rather than identity. Fixing
  // it needs an audit of which presets currently author a non-exact 'false',
  // since those sites are silently getting the wrong resolution today and the
  // fix would flip them.
  config.languageFirst = selectedPreset.languageFirst === 'false';
  if (selectedPreset.contentType === '' || selectedPreset.contentType?.toLowerCase() === 'auto') {
    config.contentType = '';
  } else {
    config.contentType = selectedPreset.contentType;
  }
  config.previewHost = selectedPreset.previewHost || 'www.stage.adobe.com';

  setConfig(config);
  window.localStorage.setItem(LS_KEY, JSON.stringify(getConfig()));

  loadFromLS();
  checkCaasEnv();

  const langFirstEl = document.querySelector('.language-first-label');
  const autoDetectLingoEl = document.getElementById('autoDetectLingo');
  langFirstEl.classList.toggle('lingo-auto', autoDetectLingoEl.checked);
});

const clearResultsButton = document.querySelector('.clear-results');
clearResultsButton.addEventListener('click', () => {
  resetResultsTables();
  STATUS_EL.classList.remove('results');
  SIGNEDIN_EL.style.display = 'block';
});

const exportResultsToCSV = () => {
  const table = document.querySelector('.success-table tbody');
  let csvContent = 'STATUS,URL,LANG_FIRST,LANG_VALUE,ENTITY_ID\n';

  for (const row of table.rows) {
    const rowData = [];
    for (const cell of row.cells) {
      if (cell.cellIndex === 0) continue; // Skip the first column
      let cellText = cell.innerText;
      if (cellText.includes(',')) { // Wrap text with quotes if it contains commas
        cellText = `"${cellText}"`;
      }
      rowData.push(cellText);
    }
    csvContent += `${rowData.join(',')}\n`;
  }

  const errorsTable = document.querySelector('.error-table tbody');
  for (const row of errorsTable.rows) {
    const rowData = [];
    for (const cell of row.cells) {
      if (cell.cellIndex === 0) continue; // Skip the first column
      let cellText = cell.innerText;
      if (cellText.includes(',')) { // Wrap text with quotes if it contains commas
        cellText = `"${cellText}"`;
      }
      rowData.push(cellText);
    }
    csvContent += `${rowData.join(',')}\n`;
  }

  // eslint-disable-next-line no-alert
  const fileName = prompt('Enter filename (without extension):', 'CaaSBulkPublisher_Output');
  if (!fileName) return; // If user cancels, do nothing

  // Create a Blob with the CSV content and download it
  const blob = new Blob([csvContent], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${fileName}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a); // Cleanup
};

const exportResultsButton = document.querySelector('.export-results');
exportResultsButton.addEventListener('click', () => {
  exportResultsToCSV();
});

// eslint-disable-next-line no-undef
caasEnv.addEventListener('change', () => {
  checkCaasEnv();
});

// eslint-disable-next-line no-undef
draftOnly.addEventListener('change', () => {
  checkCaasEnv();
});

// eslint-disable-next-line no-undef
dryRun.addEventListener('change', () => {
  checkCaasEnv();
});

document.getElementById('autoDetectLingo').addEventListener('change', (e) => {
  document.querySelector('.language-first-label').classList.toggle('lingo-auto', e.target.checked);
  setConfig({ autoDetectLingo: e.target.checked });
  window.localStorage.setItem(LS_KEY, JSON.stringify(getConfig()));
});

const checkUserStatus = async () => {
  const accessToken = await checkIms(false);
  if (accessToken) {
    document.querySelector('.status-checking').style.display = 'none';
    SIGNEDIN_EL.style.display = 'block';
  } else {
    document.querySelector('.status-checking').style.display = 'none';
    SIGNEDOUT_EL.style.display = 'block';
  }
  return true;
};

const feecbackButton = document.querySelector('.feedback');
feecbackButton.addEventListener('click', () => {
  showAlert(`<p><b>Feedback and Comments</b></p>
    <p>Feedback for this tool is always welcome.</p>
    <p>For reporting issues or sharing comments, please use the <b>#javelin-friends</b> channel on Slack</p>
    <p><i>The Javelin Team</i></p>`);
});

const helpButtons = document.querySelectorAll('.help');
helpButtons.forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    const el = e.target.classList[1];
    switch (el) {
      case 'host':
        showAlert(`<p><b>Host</b><p>Enter the host of the site you are publishing content to.</p>
          <p>
           <tt>&nbsp; milo.adobe.com</tt> <br>
           <tt>&nbsp; blog.adobe.com</tt> <br>
           <tt>&nbsp; business.adobe.com</tt>.</p>`);
        break;

      case 'repo':
        showAlert(`<p><b>Repo</b></p>
          <p>The <b>Repo</b> is the name of the repository where the content will be published.</p>
          <p>For example:</p>
          <p><tt>https://main--<b>{repo}</b>--{owner}.aem.live</tt>`);
        break;

      case 'owner':
        showAlert(`<p><b>Repo Owner</b></p>
          <p>The <b>Repo Owner</b> is the owner of the repository where the content will be published. For example:</p>
          <p><tt>https://main--{repo}--<b>{owner}</b>.aem.live</tt>`);
        break;

      case 'content-type-fallback':
        showAlert(`<p><b>ContentType Fallback</b></p>
          <p>This is the <b>content-type</b> tag that will be applied to all cards that do not have
          a specific <b>content-type</b> tag included in their metadata.</p>`);
        break;

      case 'caas-env':
        showAlert(`<p><b>CaaS Enviroment</b></p>
          <p>This is the CaaS environment where the content will be published.</p>`);
        break;

      case 'floodgate':
        showAlert(`<p><b>FloodGate</b></p>
          <p>Use this option to select the <b>FloodGate</b> color for the content.</p>`);
        break;

      case 'dry-run':
        showAlert(`<p><b>Dry Run</b></p>
          <p>When this option is checked, the tool will validate all URLs through the full metadata extraction pipeline but will <b>not</b> publish anything to CaaS.</p>
          <p>Use this to check which pages are ready to publish before committing to a real publish run.</p>`);
        break;

      case 'publish-to-draft':
        showAlert(`<p><b>Publish to CaaS DRAFT only</b></p>
          <p>When this is option checked, the content will be sent to the CaaS <b>DRAFT</b> container <i>only</i>. </p>
          <p>With this option unchecked, the content is sent to both, the CaaS <b>LIVE</b> and <b>DRAFT</b> containers.</p>`);
        break;

      case 'use-html':
        showAlert(`<p><b>Use .html extension on the published URL</b></p>
          <p>When this option is checked, the bulkpublisher adds the <b>.html</b> extension to the page URL
            it publishes. That URL becomes the card's link and is what the card's <b>ID</b> is derived from,
            so changing this option changes the IDs of the cards you publish. It is also used for CTA 1 only
            when the page does not author its own <b>CTA1Url</b>.</p>
          <p>Sites that serve extensionless URLs but need their existing card IDs to stay valid should leave
            this unchecked and turn on <b>Keep .html card identity</b> instead, which keeps
            the <b>.html</b> form for ID purposes only.</p>
          <p><b>Authoring the preset column.</b> This column is read strictly: only a lowercase
            <tt>true</tt> turns it on. <b>TRUE</b>, <b>On</b> and <b>yes</b> are all read as
            <i>off</i>, and the checkbox above will show unchecked. That is deliberate &mdash; this
            column has always been read that way, and widening it would change the published URL,
            and therefore the <b>ID</b>, of every card the preset publishes. If the checkbox does not
            match your sheet, re-author the cell as lowercase <tt>true</tt>.</p>`);
        break;

      case 'html-identity':
        showAlert(`<p><b>Keep .html card identity (contentId/entityId)</b></p>
          <p>A card's <b>contentId</b> and <b>entityId</b> are a hash of its published URL. When a site drops
            the <b>.html</b> extension from its public URLs, that hash changes, so every card gets a new ID and
            any collection referencing the old ID is orphaned &mdash; there is no migration path.</p>
          <p>With this option checked, the public URL still goes out extensionless (per <b>Use .html extension</b>),
            but the ID is hashed from the <b>.html</b> form, so existing card IDs survive the change.</p>
          <p><b>This currently applies to business.adobe.com only</b> &mdash; it is a no-op on any other host, and
            a no-op anywhere <b>.html</b> is still served.</p>
          <p>It must be enabled together with the <b>caas-identity-html</b> page metadata on
            <b>every</b> site that renders these cards by URL &mdash; the publishing site and any other
            site featuring them in a collection &mdash; and, where the site also auto-publishes, with the
            <b>htmlIdentity</b> column in its <b>/.milo/caas/config.json</b>.
            Enabling only some of these silently breaks featured-card lookups: the card simply
            vanishes from the collection, with no error.</p>
          <p><b>Ordering matters.</b> On a site that both publishes and consumes these cards
            (business.adobe.com itself), setting the <b>caas-identity-html</b> metadata is read by
            the sidekick publisher too, so it mints IDs on its own. Do not set it there until the
            poller's pinned payload-builder build includes this change &mdash; otherwise the sidekick
            and the poller disagree and the page gets two IDs. Consumer-only sites can be set up
            at any time.</p>
          <p><b>Poller prerequisites.</b> Updating the pinned payload-builder build is necessary
            but <b>not sufficient</b>. The <b>milo-caas</b> integration that drives the poller must
            also forward <b>htmlIdentity</b> and <b>htmlIdentitySections</b> on both the publish and
            the <b>removal</b> paths; the bundle defaults them to off when they are not passed.
            Without that wiring the poller and this tool disagree on a page's ID, and a removal
            through the poller computes the wrong ID and leaves the real card behind. Confirm both
            the build and the argument wiring are deployed before enabling the policy for a site.</p>`);
        break;

      case 'html-identity-sections':
        showAlert(`<p><b>Extensionless sections</b></p>
          <p><b>Consumer prerequisite &mdash; read this before configuring any section.</b>
            Collection card resolution reads <b>caas-identity-extensionless-sections</b> in Milo
            builds that include MWPW-213847. Confirm that every consuming site uses such a build
            before configuring sections. Then configure the same list in the publishers and on
            every consuming page, including localized paths such as <tt>/de/blog/x</tt>.
            Otherwise publishers and collection lookups hash different URLs, and cards in those
            sections disappear from collections. Leave this field empty until consumer support
            is deployed everywhere that references the cards.</p>
          <p>A comma separated list of URL path segments that this site publishes <b>without</b>
            the <b>.html</b> extension &mdash; typically <b>blog</b>, which is served by a different
            repository. <b>Keep .html card identity</b> leaves these alone, so their cards keep the
            extensionless IDs they already have.</p>
          <p>Matched as a path <b>segment</b>, anywhere in the path: <b>blog</b> covers
            <tt>/blog/x</tt>, <tt>/de/blog/x</tt> and <tt>/products/blog/x</tt>, but not
            <tt>/products/blogging-tool</tt>. A page <i>named</i> for the section matches too
            &mdash; <tt>/products/blog.html</tt> is treated as extensionless.</p>
          <p>Write bare segments: <b>blog</b>, not <tt>/blog</tt> or <tt>blog/*</tt>. Surrounding
            slashes are tidied up, but anything that still looks like a path, glob or hostname
            matches nothing and is reported in the log.</p>
          <p>Leave it empty and there is no exception at all &mdash; every in-scope URL has
            <b>.html</b> forced onto its ID.</p>
          <p>This must MATCH everywhere the same cards are published or rendered: the
            <b>htmlIdentitySections</b> column in <b>/.milo/caas/config.json</b> where the site also
            auto-publishes, and the <b>caas-identity-extensionless-sections</b> page metadata on
            every site that renders these cards in a collection. A site that sets it in one place
            but not another hashes the same page two ways, and every card in the section silently
            stops resolving.</p>`);
        break;

      case 'use-preview':
        showAlert(`<p><b>Use Preview Content</b>
          <p>When this option is checked, the tool will publish CaaS Metadata content from the stage environments:</p>
          <p>For example:<br>
            <tt> - https://www.stage.adobe.com</tt><br>
            <tt> - https://business.stage.adobe.com</tt><br>
            <tt> - https://blog.stage.adobe.com</tt><br>
            <tt> - https://milo.stage.adobe.com</tt><br>
            <tt> - https://news.stage.adobe.com</tt>
          </p>
          <p>This can be useful for testing before publishing content to production.</p>`);
        break;
      case 'auto-detect-lingo':
        showAlert(`<p><b>Auto-detect Lingo</b></p>
          <p>When checked, the tool queries the <b>lingo-site-mapping</b> to automatically determine
          whether each URL should use Language First Localization — no manual configuration needed.</p>
          <p>Origins confirmed in the mapping use the mapping result. Origins <b>not</b> in the
          mapping are treated as non-LFL.</p>
          <p><tt>news</tt> is not affected by this setting and always uses the <b>Language First</b> checkbox.</p>
          <p>When unchecked, the <b>Language First</b> checkbox in Advanced Options is used for all URLs.</p>`);
        break;
      case 'language-first':
        showAlert(`<p><b>Language First</b></p>
          <p>When this option is checked, the tool will publish the content using language-first localization:</p>
          <p>For example:<br>
            <tt> - https://www.adobe.com/en/news/2025/05/08/adobe-announces-new-features-for-adobe-stock.html will be published as en-xx</tt><br>
            <tt> - https://www.adobe.com/en/apac/news/2025/05/08/adobe-announces-new-features-for-adobe-stock.html will be published as en-apac</tt><br>
            <tt> - https://www.adobe.com/fr/news/2025/05/08/adobe-announces-new-features-for-adobe-stock.html will be published as fr-xx  </tt><br>
            <tt> - https://www.adobe.com/de/news/2025/05/08/adobe-announces-new-features-for-adobe-stock.html will be published as de-xx</tt><br>
          </p>`);
        break;
      default:
        showAlert(`<p><b>Help</b><p>Help for "${el}" is on its way! Stay tuned.</p>`);
        break;
    }
  });
});

const themeOptions = document.querySelectorAll('.theme-options');
themeOptions.forEach((btn) => {
  btn.addEventListener('click', (e) => {
    if (e.target.value === 'dark') {
      document.querySelector('.bulk-publisher').classList.add('dark');
      localStorage.setItem('bp-theme', 'dark');
    } else {
      document.querySelector('.bulk-publisher').classList.remove('dark');
      localStorage.setItem('bp-theme', 'light');
    }
  });
});

// Exported so the Publish snapshot is reachable without running init(),
// which binds a dozen handlers and talks to IMS. This snapshot is where
// a missing field silently publishes a half-applied identity policy, so
// it needs to be assertable on its own.
export const snapshotPublishConfig = () => {
  const authoredSections = document.getElementById('htmlIdentitySections').value;
  // The advanced panel is free text, so it is the one channel where an
  // operator can invent a value. The preset path, the poller and the
  // sidekick all warn on an entry that cannot name a segment; without this
  // the typed-in box would be the only way to get the silent orphaning
  // those warnings exist to surface.
  const badSections = findUnrecognizedSections(authoredSections);
  if (badSections.length) {
    logIdentity(
      `unrecognized extensionless sections '${badSections.join(', ')}': these name a path, `
      + 'host or glob rather than a bare path segment, so they match nothing and the '
      + 'section keeps forced-`.html` ids. Author bare segments, e.g. `blog`.',
      'warning',
    );
  }
  setConfig({
    host: document.getElementById('host').value,
    project: '',
    branch: 'main',
    caasEnv: document.getElementById('caasEnv').value || 'prod',
    contentType: document.getElementById('contentType').value,
    repo: document.getElementById('repo').value,
    owner: document.getElementById('owner').value,
    urls: document.getElementById('urls').value,
    publishToFloodgate: document.getElementById('publishToFloodgate').value,
    draftOnly: document.getElementById('draftOnly').checked,
    dryRun: document.getElementById('dryRun').checked,
    useHtml: document.getElementById('useHtml').checked,
    htmlIdentity: document.getElementById('htmlIdentity').checked,
    // Read live alongside the checkbox it qualifies. Omitting it published
    // the flag ON with whatever list the last page load happened to leave in
    // config -- usually none -- so an operator who typed `blog` in the box
    // and clicked Publish in the same session forced `.html` onto the whole
    // section anyway.
    htmlIdentitySections: authoredSections,
    usePreview: document.getElementById('usePreview').checked,
    languageFirst: document.getElementById('languageFirst').checked,
    autoDetectLingo: document.getElementById('autoDetectLingo').checked,
  });
};

const init = async () => {
  setTheme();
  // Before getPresetsData(): its failure path calls showAlert(), which needs the
  // `tingle` global. Loading presets first made that alert throw a ReferenceError
  // inside the .catch, rejecting init() and leaving the whole page unwired.
  await loadTingleModalFiles(loadScript, loadStyle);
  const presets = await getPresetsData();
  loadFromLS();
  // After loadFromLS, so the stored htmlIdentity exists to be reconciled.
  reconcileHtmlIdentity(presets);
  checkCaasEnv();
  checkUserStatus();

  window.addEventListener('beforeunload', () => {
    FIELDS.forEach((field) => {
      setConfig({ [field]: document.getElementById(field).value });
    });
    FIELDS_CB.forEach((field) => {
      setConfig({ [field]: document.getElementById(field).checked });
    });
    window.localStorage.setItem(LS_KEY, JSON.stringify(getConfig()));
  });

  const bulkPublishBtn = document.querySelector('#bulkpublish');
  bulkPublishBtn.addEventListener('click', () => {
    snapshotPublishConfig();
    bulkPublish();
  });
};

export default init;
