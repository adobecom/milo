/*
 * tabs - consonant v6
 * https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Roles/Tab_Role
 */
import { createTag, MILO_EVENTS, getConfig, localizeLinkAsync } from '../../../utils/utils.js';
import { processTrackingLabels } from '../../../martech/attributes.js';

const tabColor = {};
const linkedTabs = {};
const tabChangeEvent = new Event('milo:tab:changed');

const getScrollContainer = (tab) => {
  const tabList = tab.closest('[role="tablist"], [role="radiogroup"]');
  return tabList.scrollWidth > tabList.clientWidth ? tabList : tabList.parentElement;
};

const isTabInTabListView = (tab) => {
  const container = getScrollContainer(tab);
  const tabRect = tab.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  return (
    Math.round(tabRect.left) >= Math.round(containerRect.left)
    && Math.round(tabRect.right) <= Math.round(containerRect.right)
  );
};

const scrollTabIntoView = (tab) => {
  if (isTabInTabListView(tab)) return;
  const container = getScrollContainer(tab);
  const tabRect = tab.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  const scrollLeft = container.scrollLeft + tabRect.left - containerRect.left
    - (containerRect.width - tabRect.width) / 2;
  container.scrollTo({ left: scrollLeft, behavior: 'smooth' });
};

export function getRedirectionUrl(linkedTabsList, targetId) {
  if (!targetId || !linkedTabsList[targetId] || window.location.pathname === linkedTabsList[targetId]) return '';
  const currentUrl = new URL(window.location.href);
  /* c8 ignore next 4 */
  const tabParam = currentUrl.searchParams.get('tab');
  if (tabParam) {
    currentUrl.searchParams.set('tab', `${tabParam.split('-')[0]}-${targetId.split('-')[2]}`);
  }
  currentUrl.pathname = linkedTabsList[targetId];
  return currentUrl;
}

const generateStorageName = (tabId) => {
  const { pathname } = window.location;
  return `${pathname}/${tabId}-tab-state`;
};

const loadActiveTab = (config) => {
  if (config.remember !== 'on') return 0;
  const tabId = config['tab-id'];
  return sessionStorage.getItem(generateStorageName(tabId));
};

const saveActiveTabInStorage = (targetId, config) => {
  if (config.remember !== 'on') return;
  const delimiterIndex = targetId.lastIndexOf('-');
  const activeTabIndex = targetId.substring(delimiterIndex + 1);
  const storageName = generateStorageName(config['tab-id']);
  sessionStorage.setItem(storageName, activeTabIndex);
};

export function triggerTabEnterAnimation(panel) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cards = [...panel.querySelectorAll('.section merch-card')]
    .filter((card) => card.getClientRects().length > 0);
  if (!cards.length) return;

  panel.classList.add('tab-entering');
  let remaining = cards.length;

  panel.addEventListener('animationend', function onAnimEnd(e) {
    if (!cards.includes(e.target)) return;
    remaining -= 1;
    if (remaining <= 0) {
      panel.classList.remove('tab-entering');
      panel.removeEventListener('animationend', onAnimEnd);
    }
  });
}

function moveIndicator(indicator, target, container) {
  const btnRect = target.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  indicator.style.width = `${btnRect.width}px`;
  indicator.style.transform = `translateX(${btnRect.left - containerRect.left + container.scrollLeft}px)`;
}

// Radio stays the source of truth; the dropdown mirrors it
function syncTabDropdown(radio) {
  const dropdown = radio.closest('.tabs-wrapper')?.querySelector('.tab-dropdown');
  if (!dropdown) return;
  const options = dropdown.querySelectorAll('[role="option"]');
  options.forEach((option) => {
    const isSelected = option.dataset.radioId === radio.id;
    option.setAttribute('aria-selected', isSelected ? 'true' : 'false');
    if (isSelected) dropdown.querySelector('.tab-dropdown-value').textContent = option.textContent;
  });
}

function initTabDropdown(dropdown) {
  const trigger = dropdown.querySelector('.tab-dropdown-trigger');
  const list = dropdown.querySelector('.tab-dropdown-list');
  const options = [...list.querySelectorAll('[role="option"]')];
  let highlightedIndex = 0;
  let outsideClickHandler = null;

  const isOpen = () => trigger.getAttribute('aria-expanded') === 'true';
  const getSelectedIndex = () => Math.max(options.findIndex((o) => o.getAttribute('aria-selected') === 'true'), 0);

  const highlight = (index) => {
    highlightedIndex = Math.min(Math.max(index, 0), options.length - 1);
    options.forEach((o, i) => o.classList.toggle('highlighted', i === highlightedIndex));
    const option = options[highlightedIndex];
    trigger.setAttribute('aria-activedescendant', option.id);
    if (option.offsetTop < list.scrollTop) {
      list.scrollTop = option.offsetTop;
    } else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
    }
  };

  const close = () => {
    if (!isOpen()) return;
    list.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    trigger.removeAttribute('aria-activedescendant');
    options.forEach((o) => o.classList.remove('highlighted'));
    // Stop listening for outside taps once closed
    document.removeEventListener('pointerdown', outsideClickHandler);
    outsideClickHandler = null;
  };

  const open = () => {
    list.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    dropdown.removeAttribute('data-placement');
    const listRect = list.getBoundingClientRect();
    const roomAbove = trigger.getBoundingClientRect().top;
    if (listRect.bottom > window.innerHeight && roomAbove > listRect.height) {
      dropdown.setAttribute('data-placement', 'top');
    }
    highlight(getSelectedIndex());
    // Only listen for outside taps while the list is open
    outsideClickHandler = (e) => {
      if (!dropdown.contains(e.target)) close();
    };
    document.addEventListener('pointerdown', outsideClickHandler);
  };

  const select = (index) => {
    const radio = document.getElementById(options[index].dataset.radioId);
    close();
    if (!radio || radio.checked) return;
    // Reuse changeTabs via the radio's change listener
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true }));
  };

  trigger.addEventListener('click', () => (isOpen() ? close() : open()));

  trigger.addEventListener('keydown', (e) => {
    const expanded = isOpen();
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (expanded) highlight(highlightedIndex + 1);
        else open();
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (expanded) highlight(highlightedIndex - 1);
        else open();
        break;
      case 'Enter':
      case ' ':
        // Prevent the native button click from toggling twice
        e.preventDefault();
        if (expanded) options[highlightedIndex].click();
        else open();
        break;
      case 'Escape':
        if (expanded) {
          e.preventDefault();
          close();
        }
        break;
      case 'Tab':
        if (expanded) options[highlightedIndex].click();
        break;
      default:
        break;
    }
  });
  // Firefox activates buttons on Space keyup
  trigger.addEventListener('keyup', (e) => {
    if (e.key === ' ') e.preventDefault();
  });

  options.forEach((option, i) => {
    // Keep focus on the trigger while clicking an option
    option.addEventListener('mousedown', (e) => e.preventDefault());
    option.addEventListener('mousemove', () => {
      if (i !== highlightedIndex) highlight(i);
    });
    option.addEventListener('click', () => {
      select(i);
      trigger.focus();
    });
  });

  dropdown.addEventListener('focusout', (e) => {
    if (!dropdown.contains(e.relatedTarget)) close();
  });
  window.matchMedia('(width >= 768px)').addEventListener('change', close);
}

function createTabDropdown(tabListContainer, tabId, labelEl, ariaLabel) {
  const listId = `tab-dropdown-list-${tabId}`;
  const dropdown = createTag('div', { class: 'tab-dropdown' });
  const triggerAttrs = {
    type: 'button',
    class: 'tab-dropdown-trigger label',
    role: 'combobox',
    'aria-haspopup': 'listbox',
    'aria-expanded': 'false',
    'aria-controls': listId,
  };
  if (labelEl) triggerAttrs['aria-labelledby'] = labelEl.id;
  else if (ariaLabel) triggerAttrs['aria-label'] = ariaLabel;
  const trigger = createTag('button', triggerAttrs);
  if (labelEl) trigger.append(createTag('span', { class: 'tab-dropdown-prefix', 'aria-hidden': 'true' }, labelEl.textContent.trim()));
  trigger.append(createTag('span', { class: 'tab-dropdown-value' }));

  const list = createTag('ul', { class: 'tab-dropdown-list', id: listId, role: 'listbox', hidden: '' });
  if (labelEl) list.setAttribute('aria-labelledby', labelEl.id);
  tabListContainer.querySelectorAll('input[type="radio"]').forEach((radio) => {
    const option = createTag('li', {
      id: `tab-dropdown-option-${radio.id}`,
      class: 'tab-dropdown-option',
      role: 'option',
      'aria-selected': 'false',
      'data-radio-id': radio.id,
      'daa-ll': radio.getAttribute('daa-ll'),
    }, radio.nextElementSibling?.textContent || '');
    list.append(option);
  });

  dropdown.append(trigger, list);
  return dropdown;
}

function activateTab(target, config) {
  const isRadio = target.matches('input[type="radio"]');
  if (!isRadio && target.getAttribute('aria-selected') === 'true') return;
  if (isRadio) target.checked = true;
  const targetId = target.getAttribute('id');
  const redirectionUrl = getRedirectionUrl(linkedTabs, targetId);
  /* c8 ignore next 4 */
  if (redirectionUrl) {
    window.location.assign(redirectionUrl);
    return;
  }
  const parent = target.closest('.tab-list-container');
  const tabsBlock = target.closest('.tabs');
  const content = tabsBlock.lastElementChild;
  const blockId = tabsBlock.id;

  const targetContent = isRadio
    ? content.querySelector(`#${target.getAttribute('data-control-id')}`)
    : content.querySelector(`#${target.getAttribute('aria-controls')}`);

  if (isRadio) {
    if (Object.keys(tabColor).length) {
      parent.querySelectorAll('input[type="radio"]').forEach((t) => {
        if (t !== target) t.style.backgroundColor = '';
      });
    }
    syncTabDropdown(target);
  } else {
    parent.querySelectorAll(`[aria-selected="true"][data-block-id="${blockId}"]`).forEach((t) => {
      t.setAttribute('aria-selected', 'false');
      t.setAttribute('tabindex', '-1');
      if (Object.keys(tabColor).length) t.style.backgroundColor = '';
    });
    target.setAttribute('aria-selected', 'true');
    target.setAttribute('tabindex', '0');
  }
  if (tabColor[targetId]) target.style.backgroundColor = tabColor[targetId];

  const indicator = parent.querySelector('.tab-indicator');
  if (indicator) moveIndicator(indicator, target, parent);
  scrollTabIntoView(target);
  content.querySelectorAll(`.tabpanel[data-block-id="${blockId}"]`).forEach((p) => {
    p.setAttribute('hidden', true);
    p.classList.remove('tab-entering');
  });
  targetContent?.removeAttribute('hidden');
  if (tabsBlock.classList.contains('staggered-intro-merch-cards') && targetContent) triggerTabEnterAnimation(targetContent);
  window.dispatchEvent(tabChangeEvent);
  saveActiveTabInStorage(targetId, config);
}

function changeTabs(e, config) {
  activateTab(e.target, config);
}

function getStringKeyName(str) {
  // The \p{L} and \p{N} Unicode props are used to match any letter or digit character in any lang.
  const regex = /[^\p{L}\p{N}_-]/gu;
  return str.trim().toLowerCase().replace(/\s+/g, '-').replace(regex, '');
}

function getUniqueId(el, rootElem) {
  const tabs = rootElem.querySelectorAll('.tabs');
  return [...tabs].indexOf(el) + 1;
}

function configTabs(config, rootElem) {
  const params = new URLSearchParams(window.location.search);
  // Deeplink with a custom id parameter, e.g. ?plans=edu
  const deeplinkParam = params.get(config.id);
  if (deeplinkParam) {
    const tabBtn = rootElem.querySelector(`[data-deeplink="${deeplinkParam}"]`);
    if (tabBtn) {
      activateTab(tabBtn, config);
      if (config.remember === 'on') {
        const deeplinkUrl = new URL(window.location.href);
        deeplinkUrl.searchParams.delete(config.id);
        window.history.replaceState({}, null, deeplinkUrl);
      }
      return;
    }
  }
  // Deeplink with tab parameter, e.g. ?tab=plans-2
  const tabParam = params.get('tab');
  if (tabParam) {
    const dashIndex = tabParam.lastIndexOf('-');
    const [tabsId, tabIdx] = [tabParam.substring(0, dashIndex), tabParam.substring(dashIndex + 1)];
    if (tabsId === config.id) {
      const tabBtn = rootElem.querySelector(`#tab-${config.id}-${tabIdx}`);
      if (tabBtn) {
        activateTab(tabBtn, config);
        return;
      }
    }
  }

  if (!config['active-tab']) return;
  const id = `#tab-${CSS.escape(config['tab-id'])}-${CSS.escape(getStringKeyName(config['active-tab']))}`;
  const sel = rootElem.querySelector(id);
  if (!sel) return;
  activateTab(sel, config);
}

const TAB_RUM_SLUG_MAX_LEN = 64;
const TAB_RUM_TARGET_MAX_LEN = 256;
const TAB_RUM_MAX_OPTIONS = 15;
const TAB_RUM_SLUG_RE = /^[\w-]+$/;

function toTabRumSlug(value) {
  if (typeof value !== 'string') return '';
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, TAB_RUM_SLUG_MAX_LEN)
    .replace(/-+$/g, '');
  return TAB_RUM_SLUG_RE.test(slug) ? slug : '';
}

export function getTabRumAudience(elm, config) {
  if (!elm || !config || elm.closest('[hidden]')) return null;
  const tabBtns = [...elm.querySelectorAll(':scope > .tabs-wrapper [role="tab"], :scope > .tabs-wrapper input[type="radio"]')];
  if (tabBtns.length < 2) return null;
  const activeBtn = tabBtns.find(
    (b) => b.getAttribute('aria-selected') === 'true' || b.checked === true,
  );
  if (!activeBtn) return null;

  const tabId = String(config['tab-id'] ?? '');
  const groupSlug = toTabRumSlug(`tab-${tabId}`);
  if (!groupSlug) return null;

  const prefix = `tab-${tabId}-`;
  const btnSlug = (btn) => {
    const key = btn.dataset.deeplink
      || (btn.id?.startsWith(prefix) ? btn.id.slice(prefix.length) : btn.id);
    return toTabRumSlug(`${groupSlug}-${key}`);
  };

  const source = btnSlug(activeBtn);
  if (!source) return null;

  const allSlugs = [...new Set(tabBtns.map(btnSlug).filter(Boolean))];
  if (!allSlugs.includes(source)) allSlugs.push(source);
  const fullTarget = [groupSlug, ...allSlugs].join(':');
  const fitsLimit = allSlugs.length <= TAB_RUM_MAX_OPTIONS
    && fullTarget.length <= TAB_RUM_TARGET_MAX_LEN;
  const target = fitsLimit ? fullTarget : `${groupSlug}:${source}`;
  return { source, target };
}

function trackInitialTabRumAudience(elm, config) {
  const audience = getTabRumAudience(elm, config);
  if (!audience) return;
  const emit = (sampleRUMFn) => {
    if (!window.hlx?.rum?.isSelected) return;
    if (!window.hlx.rumTrackedTabs) window.hlx.rumTrackedTabs = new Set();
    const key = `${audience.source}:${audience.target}`;
    if (window.hlx.rumTrackedTabs.has(key)) return;
    window.hlx.rumTrackedTabs.add(key);
    sampleRUMFn('audience', audience);
  };
  if (window.hlx?.rum) {
    emit(window.hlx.rum.sampleRUM);
  } else if (window.hlx?.rumInit) {
    window.hlx.rumInit.then((sampleRUMFn) => emit(sampleRUMFn));
  }
}

function initTabs(elm, config, rootElem) {
  const tabs = [...elm.querySelectorAll(':scope > .tabs-wrapper [role="tab"], :scope > .tabs-wrapper input[type="radio"]')];
  const tabLists = elm.querySelectorAll(':scope > .tabs-wrapper [role="tablist"], :scope > .tabs-wrapper [role="radiogroup"]');
  let tabFocus = 0;
  tabLists.forEach((tabList) => {
    const isRadioGroup = tabList.getAttribute('role') === 'radiogroup';
    tabList.addEventListener('keydown', (e) => {
      // Left/Right are native (Chrome/Firefox flip for RTL) - only Up/Down need manual handling.
      if (isRadioGroup) {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        const forward = e.key === 'ArrowDown';
        const currentFocus = tabs.indexOf(e.target);
        const nextFocus = (currentFocus + (forward ? 1 : -1) + tabs.length) % tabs.length;
        tabs[nextFocus].focus();
        tabs[nextFocus].click();
        return;
      }
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const isRtl = document.dir === 'rtl';
      const forward = e.key === (isRtl ? 'ArrowLeft' : 'ArrowRight');
      tabFocus = (tabFocus + (forward ? 1 : -1) + tabs.length) % tabs.length;
      tabs.forEach((t) => t.setAttribute('tabindex', '-1'));
      tabs[tabFocus].setAttribute('tabindex', '0');
      tabs[tabFocus].focus();
    });
  });
  tabs.forEach((tab) => {
    const isRadio = tab.matches('input[type="radio"]');
    tab.addEventListener(isRadio ? 'change' : 'click', (e) => changeTabs(e, config));
    tab.addEventListener('focus', () => scrollTabIntoView(tab));
  });
  configTabs(config, rootElem);
  trackInitialTabRumAudience(elm, config);
}

const handleDeferredImages = (block) => {
  /* c8 ignore next 6 */
  const loadLazyImages = () => {
    const images = block.querySelectorAll('img[loading="lazy"]');
    images.forEach((img) => {
      img.removeAttribute('loading');
    });
  };
  document.addEventListener(MILO_EVENTS.DEFERRED, loadLazyImages, { once: true, capture: true });
};

export async function assignLinkedTabs(linkedTabsList, metaSettings, id, val) {
  if (!metaSettings.link || !id || !val || !linkedTabsList) return;
  const { link } = metaSettings;

  try {
    const url = new URL(link);
    linkedTabsList[`tab-${id}-${val}`] = await localizeLinkAsync(link, url.hostname);
  } catch {
    // @see https://jira.corp.adobe.com/browse/MWPW-170787
    // TODO support for relative links to be removed after authoring makes full switch
    if (!/^\/(?:[a-zA-Z0-9-_]+(?:\/[a-zA-Z0-9-_]+)*)?$/.test(link)) return;
    linkedTabsList[`tab-${id}-${val}`] = link;
  }
}

const init = async (block) => {
  const rootElem = block.closest('.fragment') || document;
  const rows = block.querySelectorAll(':scope > div');
  const parentSection = block.closest('.section');
  /* c8 ignore next */
  if (!rows.length) return;

  // Tab Config
  const config = {};
  const configRows = [...rows];
  configRows.splice(0, 1);
  configRows.forEach((row) => {
    const rowKey = getStringKeyName(row.children[0].textContent);
    const rowVal = row.children[1].textContent.trim();
    config[rowKey] = rowVal;
    row.remove();
  });
  const tabId = config.id || getUniqueId(block, rootElem);
  config['tab-id'] = tabId;

  const activeTabIndex = loadActiveTab(config);
  if (activeTabIndex) config['active-tab'] = activeTabIndex;

  block.id = `tabs-${tabId}`;
  parentSection?.classList.add(`tablist-${tabId}-section`);

  const isRadio = block.classList.contains('radio');
  const isQuiet = block.classList.contains('quiet');
  block.classList.toggle('pill', !isRadio && !isQuiet);

  // Tab Content
  const tabContentContainer = createTag('div', { class: 'tab-content-container' });
  const tabContent = createTag('div', { class: 'tab-content' }, tabContentContainer);
  block.append(tabContent);

  // Tab List
  const tabList = rows[0];
  tabList.classList.add('tab-list');
  tabList.setAttribute('role', isRadio ? 'radiogroup' : 'tablist');
  const tabListContainer = tabList.querySelector(':scope > div');
  tabListContainer.classList.add('tab-list-container');

  const tabListLabelEl = tabListContainer.querySelector(':scope > p');
  if (tabListLabelEl && isRadio) {
    tabListLabelEl.classList.add('tab-list-label', 'label');
    tabListLabelEl.id = `tab-list-label-${tabId}`;
    tabList.setAttribute('aria-labelledby', tabListLabelEl.id);
  } else {
    tabListLabelEl?.remove();
    const tabListLabel = config.pretext;
    if (tabListLabel) tabList.setAttribute('aria-label', tabListLabel);
  }

  const radioGroupName = `tabs-radio-${tabId}`;
  const tabListItems = rows[0].querySelectorAll(':scope li');
  if (tabListItems.length) {
    tabListItems.forEach((item, i) => {
      const tabName = config.id ? i + 1 : getStringKeyName(item.textContent);
      const controlId = `tab-panel-${tabId}-${tabName}`;
      const btnId = `tab-${tabId}-${tabName}`;
      const btnWrapper = createTag('div', { class: 'btn-wrapper' });

      const sharedAttrs = { id: btnId, 'data-block-id': `tabs-${tabId}`, 'daa-state': 'true', 'daa-ll': btnId };
      if (isRadio) {
        const radioAttributes = {
          ...sharedAttrs,
          type: 'radio',
          class: 'tab-button',
          name: radioGroupName,
          'data-control-id': controlId,
          ...(i === 0 ? { checked: '' } : {}),
        };
        const radioInput = createTag('input', radioAttributes);
        const radioLabel = createTag('label', { for: btnId, class: 'tab-button-label label' }, item.textContent);
        btnWrapper.append(radioInput, radioLabel);
      } else {
        const tabBtnAttributes = {
          ...sharedAttrs,
          role: 'tab',
          class: isQuiet ? 'tab-button heading-5' : 'tab-button label',
          tabindex: (i === 0) ? '0' : '-1',
          'aria-selected': (i === 0) ? 'true' : 'false',
          'aria-controls': controlId,
        };
        const tabBtn = createTag('button', tabBtnAttributes, item.textContent);
        btnWrapper.append(tabBtn);
      }
      tabListContainer.append(btnWrapper);

      const tabContentAttributes = {
        id: controlId,
        ...(isRadio ? {} : { role: 'tabpanel' }),
        class: 'tabpanel',
        'aria-labelledby': btnId,
        'data-block-id': `tabs-${tabId}`,
      };
      const tabListContent = createTag('div', tabContentAttributes);
      if (i > 0) tabListContent.setAttribute('hidden', '');
      tabContentContainer.append(tabListContent);
    });
    tabListItems[0].parentElement.remove();
  }

  const tabsWrapper = createTag('div', { class: 'tabs-wrapper' });
  tabList.insertAdjacentElement('beforebegin', tabsWrapper);
  tabsWrapper.append(tabList);

  // SM dropdown for radio (WCAG 1.4.10 reflow)
  let tabDropdown;
  if (isRadio) {
    const labelEl = tabListLabelEl?.isConnected ? tabListLabelEl : null;
    tabDropdown = createTabDropdown(tabListContainer, tabId, labelEl, config.pretext);
    tabsWrapper.append(tabDropdown);
  }

  let indicator;
  if (!isRadio && !isQuiet) {
    indicator = createTag('div', { class: 'tab-indicator' });
    tabListContainer.prepend(indicator);
  }

  // Tab Sections
  const allSections = Array.from(rootElem.querySelectorAll('div.section'));
  await Promise.all(allSections.map(async (e) => {
    const sectionMetadata = e.querySelector(':scope > .section-metadata');
    if (!sectionMetadata) return;
    const metaSettings = {};
    sectionMetadata.querySelectorAll(':scope > div').forEach((row) => {
      const key = getStringKeyName(row.children[0].textContent);
      if (!['tab', 'tab-background', 'link', 'deeplink'].includes(key)) return;
      const val = row.children[1].textContent;
      if (!val) return;
      metaSettings[key] = val;
    });
    if (!metaSettings.tab) return;
    let id = tabId;
    let val = getStringKeyName(metaSettings.tab);
    if (config.id) {
      const values = metaSettings.tab.split(',');
      [id] = values;
      val = getStringKeyName(String(values[1]));
    }
    const associatedTabButton = rootElem.querySelector(`#tab-${id}-${val}`);
    if (associatedTabButton && metaSettings.deeplink) associatedTabButton.setAttribute('data-deeplink', metaSettings.deeplink);
    const assocTabItem = rootElem.querySelector(`#tab-panel-${id}-${val}`);
    if (assocTabItem) {
      if (metaSettings['tab-background']) tabColor[`tab-${id}-${val}`] = metaSettings['tab-background'];
      await assignLinkedTabs(linkedTabs, metaSettings, id, val);
      const tabLabel = tabListItems[val - 1]?.innerText;
      if (tabLabel) assocTabItem.setAttribute('data-nested-lh', `t${val}${processTrackingLabels(tabLabel, getConfig(), 3)}`);
      const section = sectionMetadata.closest('.section');
      assocTabItem.append(section);
    }
  }));
  handleDeferredImages(block);
  initTabs(block, config, rootElem);

  if (tabDropdown) {
    initTabDropdown(tabDropdown);
    const checkedRadio = tabListContainer.querySelector('input[type="radio"]:checked');
    if (checkedRadio) syncTabDropdown(checkedRadio);
  }

  requestAnimationFrame(() => {
    const activeTab = tabListContainer.querySelector('[aria-selected="true"], input[type="radio"]:checked');
    if (activeTab) {
      if (indicator) {
        indicator.style.transition = 'none';
        moveIndicator(indicator, activeTab, tabListContainer);
        requestAnimationFrame(() => { indicator.style.transition = ''; });
      }
      scrollTabIntoView(activeTab);
    }
    if (block.classList.contains('staggered-intro-merch-cards')) {
      const activePanel = tabContentContainer.querySelector('.tabpanel:not([hidden])');
      if (activePanel) triggerTabEnterAnimation(activePanel);
    }
  });
};

export default init;
