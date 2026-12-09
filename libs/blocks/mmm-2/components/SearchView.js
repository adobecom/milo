import { html, useState, useEffect } from '../../../deps/htm-preact.js';
import useLocalStorageState from '../../../hooks/useLocalStorageState.js';
import { API_URLS } from '../../../features/mep/mep-next/mep-next.js';
import DropdownFilter from './DropdownFilter.js';
import CheckboxFilterGroup from './CheckboxFilterGroup.js';
import SearchTextarea from './SearchTextarea.js';
import TextFilter from './TextFilter.js';
import PageListItem from './PageListItem.js';
import Pagination from './Pagination.js';
import HowToAccordion from './HowToAccordion.js';
import {
  TARGETSETTING_OPTIONS,
  MANIFESTSRC_OPTIONS,
  LOCAL_STORAGE_KEYS,
  toFilterParam,
  menuOptions,
  normalizeAuthoredFilters,
  isMenuVisible,
} from '../utils.js';

// Varied so the skeleton reads as organic placeholder text, not a robotic repeat.
const PAGE_ROW_SKELETON_WIDTHS = ['55%', '70%', '40%', '62%', '48%', '35%'];

function PageListSkeleton() {
  return html`
    ${PAGE_ROW_SKELETON_WIDTHS.map((width, i) => html`
      <div class="mmm2-page-item" key=${i}>
        <div class="mmm2-page-trigger">
          <span class="mmm2-skeleton mmm2-skeleton-circle"></span>
          <span class="mmm2-skeleton mmm2-skeleton-text mmm2-page-heading" style=${{ width }}></span>
          <span class="mmm2-skeleton mmm2-skeleton-text" style=${{ width: '110px' }}></span>
        </div>
      </div>
    `)}
  `;
}

const DEFAULT_FILTERS = {
  pageNum: 1,
  perPage: 25,
  targetSetting: 'on, off, postLCP',
  manifestSrc: 'pzn, promo, target, ajo, placeholders',
  manifestCountryRestriction: '',
  filterText: '',
};

const SEARCH_PLACEHOLDER = 'https://www.adobe.com/creativecloud.html\n/test_campaign4/test-campaign4-business.json\nDC1031';
const SEARCH_MENU_KEYS = {
  pages: 'pages',
  geos: 'geos',
  subdomain: 'subdomain',
  lastseenmanifest: 'lastSeenManifest',
  manifestconsenttype: 'manifestConsentType',
  targetsetting: 'targetSetting',
  manifestsrc: 'manifestSrc',
  promostatus: 'promoStatus',
};
const getSearchMenus = (authoredConfig) => Object.entries(authoredConfig)
  .filter(([, group]) => group?.options)
  .map(([key, group]) => ({
    ...group,
    configKey: key,
    key: SEARCH_MENU_KEYS[key] ?? group.key ?? key,
  }));
const normalizeSearchFilters = (savedFilters, authoredConfig) => {
  const menus = getSearchMenus(authoredConfig);
  const menuKeys = Object.fromEntries(menus.map(({ key, configKey }) => [key, configKey]));
  const normalized = normalizeAuthoredFilters(
    savedFilters,
    authoredConfig,
    menuKeys,
    DEFAULT_FILTERS,
  );
  const defaults = normalizeAuthoredFilters({}, authoredConfig, menuKeys, {}).filters;
  menus.forEach((group) => {
    if (!isMenuVisible(group, normalized.filters, menus)) {
      normalized.filters[group.key] = defaults[group.key];
    }
  });
  return normalized;
};

/**
 * Manifest Manager reads its instructions and dropdowns from the local authored table.
 */
function SearchView({ authoredConfig }) {
  const [savedFilters, setFilters] = useLocalStorageState(
    LOCAL_STORAGE_KEYS.search,
    () => normalizeSearchFilters({}, authoredConfig).filters,
  );
  const [result, setResult] = useState({ result: [], totalRecords: 0 });
  const [loading, setLoading] = useState(false);
  const { filters, resetFilters } = normalizeSearchFilters(savedFilters, authoredConfig);
  const menus = getSearchMenus(authoredConfig);
  const menuFilters = Object.fromEntries(menus
    .filter((group) => isMenuVisible(group, filters, menus))
    .map(({ key }) => [key, filters[key]]));
  const manifestFilters = {
    lastSeen: filters.lastSeenManifest,
    manifestSrc: filters.manifestSrc,
    manifestConsentType: filters.manifestConsentType,
    manifestCountryRestriction: filters.manifestCountryRestriction,
    filter: toFilterParam(filters.filterText),
    ...(menuFilters.promoStatus !== undefined ? { promoStatus: menuFilters.promoStatus } : {}),
  };

  const updateFilters = (changes) => setFilters((prev) => {
    const previous = normalizeSearchFilters(prev, authoredConfig).filters;
    const next = normalizeSearchFilters({ ...previous, ...changes }, authoredConfig).filters;
    menus.forEach((group) => {
      if (!isMenuVisible(group, next, menus)) delete next[group.key];
    });
    return next;
  });
  const setFilter = (key, value) => {
    updateFilters({ [key]: value, pageNum: 1 });
  };

  useEffect(() => {
    if (authoredConfig.error) return undefined;
    let cancelled = false;
    setLoading(true);
    const body = {
      pageNum: filters.pageNum,
      perPage: filters.perPage,
      ...Object.fromEntries(['targetSetting', 'manifestSrc']
        .filter((key) => !menus.some((group) => group.key === key))
        .map((key) => [key, filters[key]])),
      ...menuFilters,
      manifestCountryRestriction: filters.manifestCountryRestriction,
      filter: toFilterParam(filters.filterText),
    };
    fetch(API_URLS.pageList, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((res) => res.json())
      .then((data) => { if (!cancelled) setResult(data); })
      .catch(() => { if (!cancelled) setResult({ result: [], totalRecords: 0 }); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(filters)]);

  if (authoredConfig.error) {
    return html`<div class="mmm2-search-view" role="alert">${authoredConfig.error}</div>`;
  }

  const checkboxMenus = menus.filter(({ control }) => control === 'checkboxes');
  const legacyMenus = [
    { key: 'targetSetting', label: "Page's Target Setting", options: TARGETSETTING_OPTIONS },
    { key: 'manifestSrc', label: 'Manifest Source', options: MANIFESTSRC_OPTIONS },
  ].filter(({ key }) => !menus.some((group) => group.key === key))
    .map((group) => ({
      ...group,
      options: Object.fromEntries(Object.values(group.options)
        .map(({ value, label }) => [value, label])),
    }));
  const primaryKeys = ['targetSetting', 'manifestSrc'];
  const groups = [
    ...primaryKeys.map((key) => checkboxMenus.find((group) => group.key === key)
      ?? legacyMenus.find((group) => group.key === key)).filter(Boolean),
    ...checkboxMenus.filter(({ key }) => !primaryKeys.includes(key)),
  ];
  const nestedParent = (group) => groups.find((parent) => (
    group.showWhen?.field.toLowerCase() === parent.key.toLowerCase()
    && menuOptions(parent).some(({ value }) => group.showWhen.values.includes(value))
  ));
  const renderGroup = (group, ancestors = []) => {
    if (ancestors.includes(group.key)) return null;
    const authored = group.control === 'checkboxes';
    return html`<${CheckboxFilterGroup}
      key=${group.key}
      id=${`mmm2-filter-${group.key.toLowerCase()}`}
      legend=${group.label}
      options=${menuOptions(group)}
      value=${filters[group.key]}
      hidden=${!isMenuVisible(group, filters, menus)}
      requiredSelection=${authored}
      onChange=${(value) => setFilter(group.key, value)}
      renderNested=${(option) => checkboxMenus
    .filter((child) => nestedParent(child)?.key === group.key
      && child.showWhen.values.find((value) => Object.prototype.hasOwnProperty
        .call(group.options, value)) === option)
    .map((child) => html`<div class="mmm2-conditional-group" hidden=${!isMenuVisible(child, filters, menus)}>
      ${renderGroup(child, [...ancestors, group.key])}
    </div>`)}
    />`;
  };

  return html`
    <div class="mmm2-search-view">
      <${HowToAccordion} title=${authoredConfig.howTo.title} content=${authoredConfig.howTo.html} />
      ${resetFilters.length ? html`<p role="status">Unavailable filter selections were reset: ${resetFilters.join(', ')}.</p>` : null}
      <div class="mmm2-filters">
        <div class="mmm2-filter-fields">
          ${menus.filter(({ control }) => control !== 'checkboxes').map((group) => html`<${DropdownFilter}
            key=${group.key}
            id=${`mmm2-filter-${group.key === 'lastSeenManifest' ? 'lastseen' : group.key.toLowerCase()}`}
            label=${group.label}
            options=${menuOptions(group)}
            value=${filters[group.key]}
            hidden=${!isMenuVisible(group, filters, menus)}
            onChange=${(v) => setFilter(group.key, v)}
          />`)}
          <${TextFilter}
            id="mmm2-filter-manifestcountryrestriction"
            label="Manifest Country Restriction"
            placeholder="e.g. US, CA"
            value=${filters.manifestCountryRestriction}
            onChange=${(v) => setFilter('manifestCountryRestriction', v)}
          />
        </div>
        <div class="mmm2-filter-checkboxes">
          ${groups.filter((group) => !nestedParent(group)).map((group) => renderGroup(group))}
        </div>
        <${SearchTextarea}
          id="mmm2-filter-search"
          label="Filter: search for a full or partial page URL (production only), manifest URL, manifest experience name or Target activity name:"
          placeholder=${SEARCH_PLACEHOLDER}
          value=${filters.filterText}
          onChange=${(v) => setFilter('filterText', v)}
        />
      </div>
      ${result.totalRecords > 0 ? html`<${Pagination}
        id="mmm2-pagination-dropdown-top"
        pageNum=${filters.pageNum}
        perPage=${filters.perPage}
        totalRecords=${result.totalRecords}
        loading=${loading}
        onPageChange=${(p) => updateFilters({ pageNum: p })}
        onPerPageChange=${(p) => updateFilters({ perPage: p })}
      />` : null}
      <div class="mmm2-page-list">
        ${loading
    ? html`<${PageListSkeleton} />`
    : (result.result ?? []).map((page) => html`
          <${PageListItem}
            key=${JSON.stringify([page.pageId, manifestFilters])}
            page=${page}
            manifestFilters=${manifestFilters}
          />
        `)}
      </div>
      <${Pagination}
        pageNum=${filters.pageNum}
        perPage=${filters.perPage}
        totalRecords=${result.totalRecords}
        loading=${loading}
        onPageChange=${(p) => updateFilters({ pageNum: p })}
        onPerPageChange=${(p) => updateFilters({ perPage: p })}
      />
    </div>
  `;
}

export default SearchView;
