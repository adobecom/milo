import { readFile, sendKeys, setViewport } from '@web/test-runner-commands';
import { expect } from 'chai';
import { delay } from '../../helpers/waitfor.js';
import { loadStyle, setConfig } from '../../../libs/utils/utils.js';

const DESKTOP_WIDTH = 1200;
const MOBILE_WIDTH = 375;
const HEIGHT = 1500;

document.body.innerHTML = await readFile({ path: './mocks/body.html' });
const {
  default: init,
  getRedirectionUrl,
  assignLinkedTabs,
  getTabRumAudience,
} = await import('../../../libs/blocks/tabs/tabs.js');
loadStyle('../../../libs/blocks/tabs/tabs.css');

describe('tabs', () => {
  sessionStorage.setItem('//demo3-tab-state', '2');
  const allTabs = document.querySelectorAll('.tabs');
  allTabs.forEach((tabs) => {
    init(tabs);
  });
  describe('default tabs', () => {
    it('has a tabList', () => {
      const tablist = allTabs[0].querySelector('div[role="tablist"]');
      expect(tablist).to.exist;
    });
  });

  it('clicks on a tabList button', async () => {
    const selectedButton = allTabs[0].querySelector('div[role="tablist"] button[aria-selected="true"]');
    const unselectedButton = allTabs[0].querySelectorAll('div[role="tablist"] button[aria-selected="false"]');
    unselectedButton[0].click();
    expect(unselectedButton[0].ariaSelected).to.equal('true');
    expect(selectedButton.ariaSelected).to.equal('false');
    expect(unselectedButton[1].ariaSelected).to.equal('false');
  });

  it('Focus on previously active tab with index saved in sessionStorage', async () => {
    let lsActiveTab = JSON.parse(sessionStorage.getItem('//demo3-tab-state'));
    expect(lsActiveTab).to.equal(2);
    expect(allTabs[6].querySelector('#tab-demo3-1').ariaSelected).to.equal('false');
    expect(allTabs[6].querySelector('#tab-demo3-2').ariaSelected).to.equal('true');
    allTabs[6].querySelector('#tab-demo3-1').click();
    expect(allTabs[6].querySelector('#tab-demo3-1').ariaSelected).to.equal('true');
    expect(allTabs[6].querySelector('#tab-demo3-2').ariaSelected).to.equal('false');
    lsActiveTab = JSON.parse(sessionStorage.getItem('//demo3-tab-state'));
    expect(lsActiveTab).to.equal(1);
  });

  it('focus on tabList button, ArrowRight key to next tab and Enter key to select aria', async () => {
    const unSelectedBtn1 = allTabs[1].querySelector('div[role="tablist"] button[aria-selected="false"]');
    const unSelectedBtn2 = allTabs[2].querySelector('div[role="tablist"] button[aria-selected="false"]');
    unSelectedBtn1.focus();
    await sendKeys({ down: 'ArrowRight' });
    await sendKeys({ press: 'Enter' });
    expect(unSelectedBtn1.ariaSelected).to.equal('true');

    unSelectedBtn2.focus();
    await sendKeys({ down: 'ArrowLeft' });
    await sendKeys({ press: 'Space' });
    expect(unSelectedBtn2.ariaSelected).to.equal('false');
  });

  it('disables paddles when tabList is not scrollable', async () => {
    setViewport({ width: DESKTOP_WIDTH, height: HEIGHT });
    window.dispatchEvent(new Event('resize'));
    await delay(200);
    const leftPaddle = allTabs[0].querySelector('.paddle-left');
    const rightPaddle = allTabs[0].querySelector('.paddle-right');

    expect(leftPaddle.getAttribute('disabled')).to.equal('');
    expect(rightPaddle.getAttribute('disabled')).to.equal('');
  });

  it('right paddle is visible when tabList is scrollable', async () => {
    setViewport({ width: MOBILE_WIDTH, height: HEIGHT });
    window.dispatchEvent(new Event('resize'));
    const rightPaddle = allTabs[0].querySelector('.paddle-right');

    expect(rightPaddle.getAttribute('disabled')).to.equal('');
  });

  it('right paddle scrolls tabList', async () => {
    setViewport({ width: MOBILE_WIDTH, height: HEIGHT });
    window.innerWidth = MOBILE_WIDTH;
    window.dispatchEvent(new Event('resize'));
    const tabList = allTabs[3].querySelector('[role="tablist"]');
    const rightPaddle = allTabs[3].querySelector('.paddle-right');
    tabList.scrollLeft = 0;
    await delay(200);

    expect(tabList.scrollLeft).to.equal(0);
    expect(rightPaddle.getAttribute('disabled')).to.equal(null);
    rightPaddle.click();
    await delay(300);

    expect(tabList.scrollLeft).to.not.equal(0);
  });

  it('left paddle scrolls tabList', async () => {
    setViewport({ width: MOBILE_WIDTH, height: HEIGHT });
    window.innerWidth = MOBILE_WIDTH;
    window.dispatchEvent(new Event('resize'));
    const tabList = allTabs[3].querySelector('[role="tablist"]');
    const leftPaddle = allTabs[3].querySelector('.paddle-left');
    await delay(200);

    expect(tabList.scrollLeft).to.not.equal(0);
    expect(leftPaddle.getAttribute('disabled')).to.equal(null);
    leftPaddle.click();
    await delay(300);

    expect(tabList.scrollLeft).to.equal(0);
  });

  describe('stacked mobile variant', () => {
    it('scrolls the window to the selected tab content', async () => {
      setViewport({ width: MOBILE_WIDTH, height: HEIGHT });
      window.dispatchEvent(new Event('resize'));
      const oldPosition = window.scrollY;
      document.querySelector('#stacked-mobile .tabList button').click();
      await delay(50);
      const newPosition = window.scrollY;
      expect(newPosition).to.be.above(oldPosition);
    });
  });

  describe('tabs with background color', () => {
    it('sets the background color of the active tab', async () => {
      const coloredTabs = document.querySelector('#colored');
      const tabs = coloredTabs.querySelectorAll('button[role="tab"]');
      expect(coloredTabs).to.exist;
      expect(tabs[0].style.backgroundColor).to.equal('rgb(255, 0, 0)');
      expect(tabs[1].style.backgroundColor).to.equal('');
      expect(tabs[2].style.backgroundColor).to.equal('');
      tabs[1].click();
      expect(tabs[0].style.backgroundColor).to.equal('');
      expect(tabs[1].style.backgroundColor).to.equal('rgb(255, 255, 0)');
      expect(tabs[2].style.backgroundColor).to.equal('');
      tabs[2].click();
      expect(tabs[0].style.backgroundColor).to.equal('');
      expect(tabs[1].style.backgroundColor).to.equal('');
      expect(tabs[2].style.backgroundColor).to.equal('rgb(255, 165, 0)');
    });

    it('sets tab panel IDs and data-nested-lh attributes', () => {
      const tabPanels = document.querySelectorAll('#colored div[role="tabpanel"]');
      tabPanels.forEach((panel, index) => {
        expect(panel.id).to.equal(`tab-panel-colored-${index + 1}`);
      });
      expect(tabPanels[0].getAttribute('data-nested-lh')).to.equal('t1Ind');
      expect(tabPanels[1].getAttribute('data-nested-lh')).to.equal('t2Bus');
      expect(tabPanels[2].getAttribute('data-nested-lh')).to.equal('t3Stu');
    });
  });

  describe('Tabs linked to pages', () => {
    it('returns an empty string when targetId or linked page are not valid', () => {
      expect(getRedirectionUrl({ 'tab-1': '/testpage-1' }, '')).to.equal('');
      expect(getRedirectionUrl({ 'tab-1': '/testpage-1' }, 'id-without-linked-page')).to.equal('');
    });

    it('replaces window.location.pathname with the linked page url', () => {
      const url = getRedirectionUrl({ 'tab-1': '/testpage-1' }, 'tab-1');
      expect(url.pathname).to.equal('/testpage-1');
    });

    it('does not save any data to linkedTabs object if invalid input', async () => {
      const linkedTabsList = {};
      await assignLinkedTabs(linkedTabsList, {}, '', '');
      expect(linkedTabsList).to.deep.equal({});
      await assignLinkedTabs(linkedTabsList, { link: '/testpage' }, '', '');
      expect(linkedTabsList).to.deep.equal({});
      await assignLinkedTabs(linkedTabsList, { link: '/testpage' }, 'id', '');
      expect(linkedTabsList).to.deep.equal({});
      await assignLinkedTabs(linkedTabsList, { link: 'invalid link' }, 'id', 'val');
      expect(linkedTabsList).to.deep.equal({});
    });

    it('saves tab id and tab link into linkedTabs object with relative links', async () => {
      const linkedTabsList = {};
      const metaSettings = { link: '/testpage-1' };
      const id = '1';
      const val = 'demo';
      await assignLinkedTabs(linkedTabsList, metaSettings, id, val);
      expect(linkedTabsList).to.deep.equal({ 'tab-1-demo': '/testpage-1' });
    });

    it('saves tab id and tab link into linkedTabs object with fully qualified URLs', async () => {
      const linkedTabsList = {};
      await assignLinkedTabs(linkedTabsList, { link: 'https://example.com/testpage-1' }, '1', 'demo');
      expect(linkedTabsList['tab-1-demo']).to.exist;
      expect(linkedTabsList['tab-1-demo']).to.be.a('string');
      expect(linkedTabsList['tab-1-demo']).to.include('/testpage-1');

      setConfig({
        locales: { uk: { ietf: 'en-GB', tk: 'hah7vzn.css' } },
        pathname: '/uk/',
      });

      const linkedTabsListUK = {};
      await assignLinkedTabs(linkedTabsListUK, { link: 'https://example.com/testpage-uk' }, '2', 'uk-demo');
      expect(linkedTabsListUK['tab-2-uk-demo']).to.exist;
      expect(linkedTabsListUK['tab-2-uk-demo']).to.be.a('string');
      expect(linkedTabsListUK['tab-2-uk-demo']).to.equal('/uk/testpage-uk');
    });

    it('tab buttons should have the attribute daa-state="true" and a daa-ll attribute', () => {
      const tablist = allTabs[0].querySelector('div[role="tablist"]');
      const buttonList = tablist.querySelectorAll('button');
      buttonList.forEach((button) => {
        expect(button.getAttribute('daa-state')).to.equal('true');
        expect(button.getAttribute('daa-ll')).to.exist;
      });
      expect(document.querySelector('#tab-2-tab-b').getAttribute('daa-ll')).to.equal('tab-2-tab-b');
    });
  });

  describe('Tabs with custom deeplink', () => {
    it('sets deeplink attribute to tab buttons', () => {
      const tabs = document.querySelector('#tabs-demo');
      expect(tabs.querySelector('button[id="tab-demo-1"]')?.dataset.deeplink).to.equal('custom-deeplink-1');
      expect(tabs.querySelector('button[id="tab-demo-2"]')?.dataset.deeplink).to.equal('custom-deeplink-2');
    });
  });

  describe('Accessibility: tabindex management', () => {
    it('sets tabindex="0" only on the active tab', () => {
      const buttons = allTabs[1].querySelectorAll('button[role="tab"]');
      const activeTab = Array.from(buttons).find((btn) => btn.getAttribute('aria-selected') === 'true');
      const inactiveTabs = Array.from(buttons).filter((btn) => btn.getAttribute('aria-selected') === 'false');

      expect(activeTab.getAttribute('tabindex')).to.equal('0');
      inactiveTabs.forEach((tab) => {
        expect(tab.getAttribute('tabindex')).to.equal('-1');
      });
    });

    it('moves tabindex="0" to clicked tab', async () => {
      const buttons = allTabs[1].querySelectorAll('button[role="tab"]');
      const initialActiveIndex = Array.from(buttons).findIndex((btn) => btn.getAttribute('aria-selected') === 'true');
      const targetIndex = (initialActiveIndex + 1) % buttons.length;

      buttons[targetIndex].click();
      await delay(50);

      buttons.forEach((btn, index) => {
        if (index === targetIndex) {
          expect(btn.getAttribute('tabindex')).to.equal('0');
        } else {
          expect(btn.getAttribute('tabindex')).to.equal('-1');
        }
      });
    });

    it('arrow key navigation updates tabindex correctly', async () => {
      const tabsContainer = allTabs[3];
      const buttons = tabsContainer.querySelectorAll('button[role="tab"]');

      buttons[0].focus();
      await delay(50);
      await sendKeys({ down: 'ArrowRight' });
      await delay(100);

      const hasOnlyOneTabindex0 = Array.from(buttons).filter((btn) => btn.getAttribute('tabindex') === '0').length === 1;
      expect(hasOnlyOneTabindex0).to.be.true;
    });

    it('only one tab has tabindex="0" at any time', async () => {
      const buttons = allTabs[2].querySelectorAll('button[role="tab"]');
      const targetIndex = buttons.length > 2 ? 2 : 1;

      buttons[targetIndex].click();
      await delay(50);
      const tabsWithTabindex0 = Array.from(buttons).filter((btn) => btn.getAttribute('tabindex') === '0');
      expect(tabsWithTabindex0.length).to.equal(1);
      expect(tabsWithTabindex0[0]).to.equal(buttons[targetIndex]);
    });
  });

  describe('badge', () => {
    it('renders badges on the specified tabs', () => {
      const section = document.querySelector('#badge-tabs');
      const tabs = section.querySelector('.tabs');
      const buttons = tabs.querySelectorAll('button[role="tab"]');

      expect(buttons[0].querySelector('.tab-badge')).to.not.exist;
      expect(buttons[1].querySelector('.tab-badge')).to.exist;
      expect(buttons[2].querySelector('.tab-badge')).to.exist;
    });

    it('adds invisible placeholders to non-badged tabs for height consistency', () => {
      const section = document.querySelector('#badge-tabs');
      const tabs = section.querySelector('.tabs');
      const buttons = tabs.querySelectorAll('button[role="tab"]');

      expect(buttons[0].querySelector('.tab-badge-placeholder')).to.exist;
      expect(buttons[1].querySelector('.tab-badge-placeholder')).to.not.exist;
      expect(buttons[2].querySelector('.tab-badge-placeholder')).to.not.exist;
    });

    it('badge has correct labels and colors', () => {
      const section = document.querySelector('#badge-tabs');
      const tabs = section.querySelector('.tabs');
      const buttons = tabs.querySelectorAll('button[role="tab"]');
      const badge2 = buttons[1].querySelector('.tab-badge');
      const badge3 = buttons[2].querySelector('.tab-badge');

      expect(badge2.textContent).to.equal('Limited Time Offer');
      expect(badge2.style.backgroundColor).to.equal('rgb(255, 204, 0)');
      expect(badge2.style.color).to.equal('rgb(0, 0, 0)');

      expect(badge3.textContent).to.equal('Best value');
      expect(badge3.style.backgroundColor).to.equal('rgb(5, 131, 78)');
      expect(badge3.style.color).to.equal('rgb(255, 255, 255)');
    });

    it('clicking a badge label activates its tab', () => {
      const section = document.querySelector('#badge-tabs');
      const tabs = section.querySelector('.tabs');
      const buttons = tabs.querySelectorAll('button[role="tab"]');
      const badge = buttons[2].querySelector('.tab-badge');

      badge.click();

      expect(buttons[2].getAttribute('aria-selected')).to.equal('true');
      expect(buttons[0].getAttribute('aria-selected')).to.equal('false');
    });
  });

  describe('Deep-linked tab initialization without synthetic click', () => {
    const originalUrl = window.location.href;
    let fragment;

    const buildDeepLinkFixture = (extraConfig = '') => {
      fragment = document.createElement('div');
      fragment.className = 'fragment';
      fragment.innerHTML = `
        <div class="section">
          <div class="tabs">
            <div><div><ol><li>Individuals</li><li>Business</li></ol></div></div>
            <div><div>id</div><div>dl</div></div>
            ${extraConfig}
          </div>
        </div>
        <div class="section">
          <p>Tab 1 content</p>
          <div class="section-metadata">
            <div><div>tab</div><div>dl, 1</div></div>
            <div><div>deeplink</div><div>ind</div></div>
          </div>
        </div>
        <div class="section">
          <p>Tab 2 content</p>
          <div class="section-metadata">
            <div><div>tab</div><div>dl, 2</div></div>
            <div><div>deeplink</div><div>biz</div></div>
          </div>
        </div>
      `;
      document.body.appendChild(fragment);
      return fragment.querySelector('.tabs');
    };

    afterEach(() => {
      fragment?.remove();
      fragment = null;
      delete window.hlx;
      window.history.replaceState({}, '', originalUrl);
    });

    it('emits initial tab audience checkpoint once on load and skips hidden tabs or later clicks', async () => {
      const rumCalls = [];
      window.hlx = { rum: { isSelected: true, sampleRUM: (...args) => rumCalls.push(args) } };
      window.history.replaceState({}, '', `${window.location.pathname}?tab=dl-2`);
      const tabsEl = buildDeepLinkFixture();

      await init(tabsEl);

      expect(rumCalls).to.have.lengthOf(1);
      expect(rumCalls[0]).to.deep.equal([
        'audience',
        { source: 'tab-dl-biz', target: 'tab-dl:tab-dl-ind:tab-dl-biz' },
      ]);
      expect(rumCalls[0][1].source).to.match(/^[\w-]+$/);
      expect(rumCalls[0][1].target).to.match(/^[\w-:]+$/);
      expect(rumCalls[0][1].target.split(':')).to.include(rumCalls[0][1].source);

      // User click does not emit a second audience beacon
      fragment.querySelector('#tab-dl-1').click();
      expect(rumCalls).to.have.lengthOf(1);

      // Hidden tab container does not emit audience
      fragment.setAttribute('hidden', '');
      expect(getTabRumAudience(tabsEl, { 'tab-id': 'dl' })).to.be.null;
    });

    it('falls back to 1-based tab position for non-Latin tab labels without authored id', async () => {
      const rumCalls = [];
      window.hlx = { rum: { isSelected: true, sampleRUM: (...args) => rumCalls.push(args) } };
      fragment = document.createElement('div');
      fragment.className = 'fragment';
      fragment.innerHTML = `
        <div class="section">
          <div class="tabs">
            <div><div><ol><li>個人向け</li><li>法人向け</li></ol></div></div>
          </div>
        </div>
        <div class="section"><p>Tab 1</p><div class="section-metadata"><div><div>tab</div><div>1, 1</div></div></div></div>
        <div class="section"><p>Tab 2</p><div class="section-metadata"><div><div>tab</div><div>1, 2</div></div></div></div>
      `;
      document.body.appendChild(fragment);
      const tabsEl = fragment.querySelector('.tabs');
      await init(tabsEl);
      expect(rumCalls).to.have.lengthOf(1);
      const { source, target } = rumCalls[0][1];
      const parts = target.split(':');
      expect(parts).to.have.lengthOf(3);
      expect(parts[1]).to.not.equal(parts[2]);
      expect(parts.slice(1)).to.include(source);
    });

    it('uses tab index slugs without bogus undefined when id is authored without deeplink rows', async () => {
      const rumCalls = [];
      window.hlx = { rum: { isSelected: true, sampleRUM: (...args) => rumCalls.push(args) } };
      fragment = document.createElement('div');
      fragment.className = 'fragment';
      fragment.innerHTML = `
        <div class="section">
          <div class="tabs">
            <div><div><ol><li>Individuals</li><li>Business</li></ol></div></div>
            <div><div>id</div><div>plans</div></div>
          </div>
        </div>
        <div class="section"><p>Tab 1</p><div class="section-metadata"><div><div>tab</div><div>plans, 1</div></div></div></div>
        <div class="section"><p>Tab 2</p><div class="section-metadata"><div><div>tab</div><div>plans, 2</div></div></div></div>
      `;
      document.body.appendChild(fragment);
      const tabsEl = fragment.querySelector('.tabs');
      await init(tabsEl);
      expect(fragment.querySelector('#tab-plans-1').hasAttribute('data-deeplink')).to.be.false;
      expect(rumCalls).to.deep.equal([[
        'audience',
        { source: 'tab-plans-1', target: 'tab-plans:tab-plans-1:tab-plans-2' },
      ]]);
    });

    it('activates ?tab= deep link without dispatching a synthetic DOM click event', async () => {
      window.history.replaceState({}, '', `${window.location.pathname}?tab=dl-2`);
      const tabsEl = buildDeepLinkFixture();
      let docClicks = 0;
      let tabChanged = 0;
      const onClick = () => { docClicks += 1; };
      const onChange = () => { tabChanged += 1; };
      document.addEventListener('click', onClick);
      window.addEventListener('milo:tab:changed', onChange);
      try {
        await init(tabsEl);
        expect(fragment.querySelector('#tab-dl-2').getAttribute('aria-selected')).to.equal('true');
        expect(fragment.querySelector('#tab-dl-1').getAttribute('aria-selected')).to.equal('false');
        expect(fragment.querySelector('#tab-panel-dl-2').hasAttribute('hidden')).to.be.false;
        expect(fragment.querySelector('#tab-panel-dl-1').hasAttribute('hidden')).to.be.true;
        expect(tabChanged).to.equal(1);
        expect(docClicks).to.equal(0);
      } finally {
        document.removeEventListener('click', onClick);
        window.removeEventListener('milo:tab:changed', onChange);
      }
    });

    it('activates custom ?<id>= deep link without dispatching a synthetic DOM click event', async () => {
      window.history.replaceState({}, '', `${window.location.pathname}?dl=biz`);
      const tabsEl = buildDeepLinkFixture();
      let docClicks = 0;
      const onClick = () => { docClicks += 1; };
      document.addEventListener('click', onClick);
      try {
        await init(tabsEl);
        expect(fragment.querySelector('#tab-dl-2').getAttribute('aria-selected')).to.equal('true');
        expect(fragment.querySelector('#tab-panel-dl-2').hasAttribute('hidden')).to.be.false;
        expect(docClicks).to.equal(0);
      } finally {
        document.removeEventListener('click', onClick);
      }
    });

    it('activates configured active-tab without dispatching a synthetic DOM click event', async () => {
      const tabsEl = buildDeepLinkFixture('<div><div>active-tab</div><div>2</div></div>');
      let docClicks = 0;
      const onClick = () => { docClicks += 1; };
      document.addEventListener('click', onClick);
      try {
        await init(tabsEl);
        expect(fragment.querySelector('#tab-dl-2').getAttribute('aria-selected')).to.equal('true');
        expect(fragment.querySelector('#tab-panel-dl-2').hasAttribute('hidden')).to.be.false;
        expect(docClicks).to.equal(0);
      } finally {
        document.removeEventListener('click', onClick);
      }
    });
  });
});
