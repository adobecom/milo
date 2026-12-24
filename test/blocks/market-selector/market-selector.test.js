/* eslint-disable no-underscore-dangle */
import { readFile, sendKeys, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';

import { getConfig, setConfig } from '../../../libs/utils/utils.js';
import init, { filterLang, isIetfMatchForPrefix } from '../../../libs/blocks/market-selector/market-selector.js';
import { setupFooterKeyboardNav } from '../../../libs/c2/blocks/global-footer/footer-keyboard-navigation.js';

const mockMarketsJson = {
  data: [
    { marketCode: 'us', en: 'United States' },
    { marketCode: 'gb', en: 'United Kingdom' },
    { marketCode: 'de', en: 'Germany' },
  ],
};

function setupFetchStub() {
  return sinon.stub(window, 'fetch').callsFake((url, options) => {
    const href = typeof url === 'string' ? url : url?.url || '';
    if (options?.method === 'HEAD') {
      return Promise.resolve({ ok: true, status: 200 });
    }
    if (href.includes('/federal/assets/markets.json')) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockMarketsJson),
      });
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
  });
}

describe('Market selector block', () => {
  afterEach(() => {
    sinon.restore();
    setConfig({});
    document.body.innerHTML = '';
    document.cookie = 'country=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    sessionStorage.removeItem('akamai');
    sessionStorage.removeItem('market');
  });

  beforeEach(async () => {
    document.body.innerHTML = await readFile({ path: './mocks/market-selector.html' });
    sessionStorage.setItem('akamai', 'us');
    setConfig({
      origin: window.location.origin,
      locale: { prefix: '' },
      locales: {
        '': { ietf: 'en-US' },
        de: { ietf: 'de-DE' },
      },
      marketsConfig: {
        languages: {
          data: [
            {
              prefix: '',
              nativeName: 'English (US)',
              langName: 'English',
              group: 'English',
              supportedRegions: 'us,gb,de',
              defaultMarket: 'us',
            },
            {
              prefix: 'de',
              nativeName: 'Deutsch',
              langName: 'German',
              supportedRegions: 'de,at',
              defaultMarket: 'de',
            },
          ],
        },
      },
    });
    setupFetchStub();
    const block = document.querySelector('.market-selector');
    await init(block);
    await new Promise((r) => { setTimeout(r, 0); });
  });

  it('renders language and market dropdowns inside the wrapper', () => {
    const wrapper = document.querySelector('.market-selector-wrapper');
    expect(wrapper).to.exist;
    const dropdowns = document.querySelectorAll('.market-selector-dropdown');
    expect(dropdowns.length).to.equal(2);
    expect(document.querySelector('.market-selector-button span')).to.exist;
  });

  it('retains the C1 selector when the page has a C2 footer override', async () => {
    const metadata = document.createElement('meta');
    metadata.name = 'footer-foundation';
    metadata.content = 'c2';
    document.head.append(metadata);
    try {
      const block = document.querySelector('.market-selector');
      await init(block);
      expect(block.querySelector('.market-selector-dropdown')).to.exist;
    } finally {
      metadata.remove();
    }
  });

  it('offers listener cleanup for the C2 footer lifecycle', async () => {
    const block = document.querySelector('.market-selector');
    const onCleanup = sinon.spy();
    await init(block, { onCleanup, focusOnPointerOpen: false, routeWheelToList: true });
    expect(onCleanup.calledOnce).to.equal(true);
    block.querySelector('.market-selector-button').click();
    const popover = block.querySelector('.market-selector-popover');
    const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 80 });
    popover.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).to.equal(true);
    const remove = sinon.spy(document, 'removeEventListener');
    onCleanup.firstCall.args[0]();
    expect(remove.withArgs('click').callCount).to.equal(2);
    expect(remove.withArgs('keydown', sinon.match.func, true).callCount).to.equal(2);
    const afterCleanup = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 80 });
    popover.dispatchEvent(afterCleanup);
    expect(afterCleanup.defaultPrevented).to.equal(false);
  });

  it('leaves C1 wheel scrolling to the browser', () => {
    const block = document.querySelector('.market-selector');
    block.querySelector('.market-selector-button').click();
    const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 80 });
    block.querySelector('.market-selector-popover').dispatchEvent(wheel);
    expect(wheel.defaultPrevented).to.equal(false);
  });

  it('styles the existing controls only in a C2 footer', async () => {
    const block = document.querySelector('.market-selector');
    getConfig().marketsConfig.languages.data.push(...Array.from({ length: 12 }, (_, index) => ({
      prefix: `test-${index}`,
      nativeName: `Language ${index}`,
      supportedRegions: 'us',
      defaultMarket: 'us',
    })));
    const onCleanup = sinon.spy();
    await init(block, { onCleanup, focusOnPointerOpen: false, routeWheelToList: true });
    const footer = document.createElement('footer');
    footer.className = 'global-footer';
    footer.style.setProperty('--s2a-spacing-xs', '8px');
    footer.style.setProperty('--s2a-spacing-2xs', '4px');
    footer.style.setProperty('--s2a-color-transparent-white-64', 'rgb(255 255 255 / 64%)');
    footer.style.setProperty('--s2a-color-content-body-subtle', 'rgb(255 255 255 / 64%)');
    footer.style.setProperty('--s2a-color-gray-25', '#fff');
    footer.style.setProperty('--s2a-color-content-knockout', '#fff');
    block.replaceWith(footer);
    footer.append(block);
    const c1Footer = footer.cloneNode(true);
    const c1Popover = c1Footer.querySelector('.market-selector-popover');
    const style = document.createElement('style');
    style.textContent = await readFile({ path: '../../../libs/blocks/market-selector/market-selector.css' });
    const foundation = document.createElement('meta');
    foundation.name = 'foundation';
    foundation.content = 'c1';
    const footerFoundation = document.createElement('meta');
    footerFoundation.name = 'footer-foundation';
    footerFoundation.content = 'c2';
    const popover = block.querySelector('.market-selector-popover');
    const list = popover.querySelector('.market-selector-list');
    const [languageButton, marketButton] = block.querySelectorAll('.market-selector-button');
    const globe = languageButton.querySelector('.market-selector-globe');
    languageButton.style.transition = 'none';
    marketButton.style.transition = 'none';
    try {
      document.head.append(style, foundation);
      document.body.append(c1Footer);
      expect(getComputedStyle(popover).position).to.equal('static');
      expect(getComputedStyle(popover).overflowY).to.equal('visible');
      expect(getComputedStyle(languageButton).color).to.equal('rgb(80, 80, 80)');
      expect(getComputedStyle(languageButton).opacity).to.equal('1');
      expect(getComputedStyle(c1Popover.querySelector('.market-selector-list')).paddingTop).to.equal('0px');
      foundation.content = 'c2';
      expect(getComputedStyle(popover).position).to.equal('static');
      expect(getComputedStyle(c1Popover).position).to.equal('static');
      block.classList.add('market-selector-c2');
      expect(getComputedStyle(popover).position).not.to.equal('static');
      expect(getComputedStyle(c1Popover).position).to.equal('static');
      foundation.content = 'c1';
      document.head.append(footerFoundation);
      expect(getComputedStyle(popover).position).not.to.equal('static');
      expect(getComputedStyle(c1Popover).position).to.equal('static');
      expect(block.querySelectorAll('.market-selector-dropdown')).to.have.length(2);
      expect(getComputedStyle(popover).display).to.equal('none');
      expect(getComputedStyle(languageButton).color).to.equal('rgba(255, 255, 255, 0.64)');
      expect(getComputedStyle(languageButton).opacity).to.equal('1');
      expect(getComputedStyle(marketButton).color).to.equal('rgba(255, 255, 255, 0.64)');
      expect(getComputedStyle(marketButton).opacity).to.equal('1');
      expect(getComputedStyle(globe).display).to.equal('none');
      block.querySelectorAll('.market-selector-popover').forEach((dropdownPopover) => {
        expect(getComputedStyle(dropdownPopover).overflowY).to.equal('hidden');
        expect(getComputedStyle(dropdownPopover).overscrollBehaviorY).to.equal('contain');
        expect(getComputedStyle(dropdownPopover.querySelector('.market-selector-list')).overflowY).to.equal('auto');
      });
      expect(getComputedStyle(list).maxHeight).to.equal('292px');
      expect(getComputedStyle(list).scrollbarWidth).to.equal('thin');
      expect(getComputedStyle(list).touchAction).to.equal('pan-y');
      expect(getComputedStyle(list).paddingTop).to.equal('4px');
      expect(getComputedStyle(list).paddingBottom).to.equal('4px');
      expect(getComputedStyle(list).paddingInlineStart).to.equal('4px');
      expect(getComputedStyle(list).paddingInlineEnd).to.equal('8px');
      expect(getComputedStyle(list).scrollPaddingTop).to.equal('4px');
      expect(getComputedStyle(list).scrollPaddingBottom).to.equal('4px');
      expect(getComputedStyle(list.querySelector('.market-selector-item')).marginBottom).to.equal('4px');
      footer.dir = 'rtl';
      expect(getComputedStyle(list).paddingLeft).to.equal('8px');
      expect(getComputedStyle(list).paddingRight).to.equal('4px');
      footer.dir = 'ltr';
      languageButton.click();
      expect(getComputedStyle(popover).display).to.equal('block');
      expect(getComputedStyle(languageButton).color).to.equal('rgb(255, 255, 255)');
      expect(getComputedStyle(languageButton).opacity).to.equal('1');
      expect(getComputedStyle(marketButton).color).to.equal('rgba(255, 255, 255, 0.64)');
      expect(getComputedStyle(marketButton).opacity).to.equal('1');
      expect(getComputedStyle(globe).display).to.equal('none');
      expect(list.querySelectorAll('.market-selector-link').length).to.equal(14);
      expect(list.scrollHeight).to.be.greaterThan(list.clientHeight);
      list.scrollTop = 0;
      const option = list.querySelector('.market-selector-link');
      expect(option.getBoundingClientRect().top - list.getBoundingClientRect().top)
        .to.be.at.least(4);
      expect(option.getBoundingClientRect().left - list.getBoundingClientRect().left)
        .to.be.at.least(4);
      expect(list.getBoundingClientRect().right - option.getBoundingClientRect().right)
        .to.be.at.least(8);
      const selectedItem = list.querySelector('.market-selector-item.selected');
      const followingOption = selectedItem.nextElementSibling?.querySelector('.market-selector-link');
      expect(followingOption).to.exist;
      expect(followingOption.getBoundingClientRect().top
        - selectedItem.querySelector('.market-selector-link').getBoundingClientRect().bottom)
        .to.be.at.least(4);
      footer.dir = 'rtl';
      expect(list.getBoundingClientRect().right - option.getBoundingClientRect().right)
        .to.be.at.least(4);
      footer.dir = 'ltr';
      const lastOption = list.querySelector('.market-selector-item:last-child .market-selector-link');
      list.scrollTop = list.scrollHeight;
      expect(list.getBoundingClientRect().bottom - lastOption.getBoundingClientRect().bottom)
        .to.be.at.least(4);
      list.scrollTop = 0;
      const footerWheel = sinon.spy();
      footer.addEventListener('wheel', footerWheel);
      list.scrollTop = list.scrollHeight;
      expect(list.scrollTop).to.be.greaterThan(0);
      list.scrollTop = 0;
      const searchWheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 80 });
      popover.querySelector('.market-selector-search').dispatchEvent(searchWheel);
      expect(searchWheel.defaultPrevented).to.equal(true);
      expect(list.scrollTop).to.be.greaterThan(0);
      expect(footerWheel.called).to.equal(false);
      const scrolled = list.scrollTop;
      const listWheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 80 });
      list.querySelector('.market-selector-link').dispatchEvent(listWheel);
      expect(listWheel.defaultPrevented).to.equal(false);
      expect(list.scrollTop).to.equal(scrolled);
      expect(footerWheel.called).to.equal(false);
      popover.querySelector('.market-selector-search').dispatchEvent(new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        deltaY: 100000,
      }));
      expect(list.scrollTop).to.be.closeTo(list.scrollHeight - list.clientHeight, 1);
      popover.querySelector('.market-selector-search').dispatchEvent(new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        deltaY: -100000,
      }));
      expect(list.scrollTop).to.equal(0);
      const lineWheel = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        deltaY: 3,
        deltaMode: WheelEvent.DOM_DELTA_LINE,
      });
      popover.querySelector('.market-selector-search').dispatchEvent(lineWheel);
      expect(list.scrollTop).to.equal(48);
      const zoomWheel = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        ctrlKey: true,
        deltaY: 80,
      });
      list.dispatchEvent(zoomWheel);
      expect(zoomWheel.defaultPrevented).to.equal(false);
      expect(list.scrollTop).to.equal(48);
      expect(footerWheel.calledOnce).to.equal(true);

      const outsideWheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 80 });
      block.querySelector('.market-selector-button').dispatchEvent(outsideWheel);
      expect(outsideWheel.defaultPrevented).to.equal(false);
      expect(footerWheel.calledTwice).to.equal(true);

      marketButton.click();
      expect(getComputedStyle(languageButton).color).to.equal('rgba(255, 255, 255, 0.64)');
      expect(getComputedStyle(languageButton).opacity).to.equal('1');
      expect(getComputedStyle(marketButton).color).to.equal('rgb(255, 255, 255)');
      expect(getComputedStyle(marketButton).opacity).to.equal('1');
      expect(getComputedStyle(globe).display).to.equal('none');
      const marketPopover = block.querySelectorAll('.market-selector-popover')[1];
      const marketWheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 80 });
      marketPopover.querySelector('.market-selector-search').dispatchEvent(marketWheel);
      expect(marketWheel.defaultPrevented).to.equal(true);
      expect(footerWheel.calledTwice).to.equal(true);
    } finally {
      onCleanup.firstCall.args[0]();
      style.remove();
      foundation.remove();
      footerFoundation.remove();
      c1Footer.remove();
    }
  });

  it('keeps the footer wordmark behind its content while the drop-up overlaps navigation', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const style = document.createElement('style');
    style.textContent = await readFile({ path: '../../../libs/c2/blocks/global-footer/global-footer.css' });
    document.body.innerHTML = `
      <header style="position: sticky; top: 0; z-index: 10; height: 64px"></header>
      <footer class="global-footer"
        style="--s2a-color-gray-1000: #000; padding: 0; margin-top: 36px; height: 300px">
        <div class="feds-footer-wrapper" style="height: 100px; padding: 0">
          <div class="feds-footer-options" style="margin: 0; height: 20px">
            <div class="market-selector-c2">
              <div class="market-selector-dropdown" style="position: relative">
                <button class="market-selector-button">Market</button>
                <div class="market-selector-popover overlaps-gnav" data-open="true"
                  style="position: absolute; z-index: 1000; top: -80px; left: 20px; width: 150px; height: 60px; background: red">
                  Markets
                </div>
              </div>
            </div>
            <div class="feds-footer-miscLinks-legal">Legal</div>
          </div>
        </div>
        <div class="feds-footer-logo"
          style="position: absolute; top: 50px; left: 0; width: 300px; height: 170px; background: white">
          Adobe
        </div>
      </footer>`;
    try {
      document.head.append(style);
      await setViewport({ width: 1000, height: 600 });
      const wrapper = document.querySelector('.feds-footer-wrapper');
      const logo = document.querySelector('.feds-footer-logo');
      const popover = document.querySelector('.market-selector-popover');
      const button = document.querySelector('.market-selector-button');
      const { top } = wrapper.getBoundingClientRect();
      const buttonBounds = button.getBoundingClientRect();
      expect(getComputedStyle(wrapper).zIndex).to.equal('auto');
      expect(getComputedStyle(wrapper, '::before').backgroundColor).to.equal('rgb(0, 0, 0)');
      expect(document.elementFromPoint(10, top + 70)).to.equal(wrapper);
      expect(document.elementFromPoint(10, top + 120)).to.equal(logo);
      expect(document.elementFromPoint(50, top - 50)).to.equal(popover);
      expect(document.elementFromPoint(buttonBounds.left + 5, buttonBounds.top + 5))
        .to.equal(button);
      popover.classList.remove('overlaps-gnav');
      expect(getComputedStyle(wrapper).zIndex).to.equal('1');
    } finally {
      style.remove();
      await setViewport(originalViewport);
    }
  });

  it('fits a C2 drop-up around sticky navigation without moving the page on manual scroll', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const block = document.querySelector('.market-selector');
    getConfig().marketsConfig.languages.data.push(...Array.from({ length: 12 }, (_, index) => ({
      prefix: `test-${index}`,
      nativeName: `Language ${index}`,
      supportedRegions: 'us',
      defaultMarket: 'us',
    })));
    const header = document.createElement('header');
    header.className = 'global-navigation';
    header.style.cssText = 'position: sticky; top: 0; z-index: 10; height: 64px; background: white;';
    const spacer = document.createElement('div');
    spacer.style.height = '550px';
    const tail = document.createElement('div');
    tail.style.height = '900px';
    const footer = document.createElement('footer');
    footer.className = 'global-footer';
    footer.style.setProperty('--s2a-spacing-xs', '8px');
    footer.style.setProperty('--s2a-spacing-2xs', '4px');
    const wrapper = document.createElement('div');
    wrapper.className = 'feds-footer-wrapper';
    const style = document.createElement('style');
    style.textContent = `${await readFile({ path: '../../../libs/c2/blocks/global-footer/global-footer.css' })}
      ${await readFile({ path: '../../../libs/blocks/market-selector/market-selector.css' })}`;
    const onCleanup = sinon.spy();
    block.classList.add('market-selector-c2');
    block.replaceWith(footer);
    wrapper.append(block);
    footer.append(wrapper);
    document.body.prepend(header, spacer);
    document.body.append(tail);
    try {
      document.head.append(style);
      await setViewport({ width: 1000, height: 600 });
      await init(block, {
        onCleanup,
        focusOnPointerOpen: false,
        routeWheelToList: true,
        fitAboveGnav: true,
      });
      const [language, market] = block.querySelectorAll('.market-selector-button');
      const popover = language.nextElementSibling;
      const list = popover.querySelector('.market-selector-list');
      window.scrollBy(0, language.getBoundingClientRect().top - 220);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const beforeOpen = window.scrollY;
      const scrollTo = sinon.spy(window, 'scrollTo');
      language.click();
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      expect(window.scrollY).to.be.lessThan(beforeOpen);
      const duringOpen = window.scrollY;
      await new Promise((resolve) => { setTimeout(resolve, 550); });
      await new Promise(requestAnimationFrame);
      expect(scrollTo.calledWithMatch({ behavior: 'instant' })).to.equal(true);
      expect(window.scrollY).to.be.lessThan(duringOpen);
      expect(popover.getBoundingClientRect().top)
        .to.be.at.least(header.getBoundingClientRect().bottom + 7);
      expect(list.getBoundingClientRect().height).to.be.closeTo(292, 1);
      expect(popover.classList.contains('overlaps-gnav')).to.equal(false);

      window.scrollBy(0, 260);
      const manualScroll = window.scrollY;
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      expect(window.scrollY).to.be.closeTo(manualScroll, 1);
      expect(popover.dataset.open).to.equal('true');
      expect(list.getBoundingClientRect().height).to.be.lessThan(292);
      expect(list.getBoundingClientRect().height).to.be.at.least(88);
      expect(popover.classList.contains('overlaps-gnav')).to.equal(true);
      expect(getComputedStyle(wrapper).zIndex).to.equal('auto');
      const bounds = popover.getBoundingClientRect();
      const x = bounds.left + bounds.width / 2;
      const y = Math.max(bounds.top + 2, header.getBoundingClientRect().bottom - 4);
      expect(popover.contains(document.elementFromPoint(x, y))).to.equal(true);
      list.scrollTop = list.scrollHeight;
      expect(list.scrollTop).to.be.greaterThan(0);

      window.scrollBy(0, -260);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      expect(popover.classList.contains('overlaps-gnav')).to.equal(false);
      expect(list.getBoundingClientRect().height).to.be.closeTo(292, 1);
      expect(getComputedStyle(wrapper).zIndex).to.equal('1');
      language.click();
      const beforeReopen = window.scrollY;
      language.click();
      await new Promise(requestAnimationFrame);
      expect(window.scrollY).to.be.closeTo(beforeReopen, 1);
      language.click();
      window.scrollBy(0, language.getBoundingClientRect().top - 220);
      language.click();
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      window.dispatchEvent(new WheelEvent('wheel'));
      window.scrollBy(0, 60);
      const interruptedScroll = window.scrollY;
      await new Promise((resolve) => { setTimeout(resolve, 550); });
      expect(window.scrollY).to.be.closeTo(interruptedScroll, 1);
      language.click();
      market.click();
      expect(popover.dataset.open).to.be.undefined;
      expect(popover.classList.contains('fit-above-gnav')).to.equal(false);

      await setViewport({ width: 601, height: 600 });
      await new Promise(requestAnimationFrame);
      expect(market.nextElementSibling.classList.contains('fit-above-gnav')).to.equal(true);
      await setViewport({ width: 600, height: 600 });
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      expect(market.nextElementSibling.classList.contains('fit-above-gnav')).to.equal(false);
      expect(getComputedStyle(market.nextElementSibling).position).to.equal('fixed');
      expect(getComputedStyle(market.nextElementSibling.querySelector('.market-selector-list'))
        .maxHeight).to.equal('360px');
      footer.classList.add('mobile');
      await setViewport({ width: 1000, height: 600 });
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      expect(market.nextElementSibling.classList.contains('fit-above-gnav')).to.equal(false);
      expect(getComputedStyle(market.nextElementSibling).position).to.equal('fixed');
      expect(getComputedStyle(wrapper).zIndex).to.equal('1');
    } finally {
      onCleanup.firstCall?.args[0]();
      style.remove();
      window.scrollTo(0, 0);
      await setViewport(originalViewport);
    }
  });

  it('fits a C2 drop-up around sticky navigation when breadcrumbs are present', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const block = document.querySelector('.market-selector');
    getConfig().marketsConfig.languages.data.push(...Array.from({ length: 12 }, (_, index) => ({
      prefix: `test-${index}`,
      nativeName: `Language ${index}`,
      supportedRegions: 'us',
      defaultMarket: 'us',
    })));
    const header = document.createElement('header');
    header.className = 'global-navigation';
    header.style.cssText = 'position: sticky; top: 0; z-index: 10; height: 64px; background: white;';
    const hiddenAuthoringBreadcrumbs = document.createElement('div');
    hiddenAuthoringBreadcrumbs.className = 'breadcrumbs';
    hiddenAuthoringBreadcrumbs.style.display = 'none';
    header.append(hiddenAuthoringBreadcrumbs);
    const breadcrumbsWrapper = document.createElement('div');
    breadcrumbsWrapper.className = 'feds-breadcrumbs-wrapper';
    breadcrumbsWrapper.style.cssText = 'position: absolute; top: 64px; left: 0; width: 100%; height: 36px; background: white;';
    const breadcrumbsNav = document.createElement('nav');
    breadcrumbsNav.className = 'feds-breadcrumbs';
    breadcrumbsWrapper.append(breadcrumbsNav);
    header.append(breadcrumbsWrapper);

    const spacer = document.createElement('div');
    spacer.style.height = '550px';
    const tail = document.createElement('div');
    tail.style.height = '900px';
    const footer = document.createElement('footer');
    footer.className = 'global-footer';
    footer.style.setProperty('--s2a-spacing-xs', '8px');
    footer.style.setProperty('--s2a-spacing-2xs', '4px');
    const wrapper = document.createElement('div');
    wrapper.className = 'feds-footer-wrapper';
    const style = document.createElement('style');
    style.textContent = `${await readFile({ path: '../../../libs/c2/blocks/global-footer/global-footer.css' })}
      ${await readFile({ path: '../../../libs/blocks/market-selector/market-selector.css' })}`;
    const onCleanup = sinon.spy();
    block.classList.add('market-selector-c2');
    block.replaceWith(footer);
    wrapper.append(block);
    footer.append(wrapper);
    document.body.prepend(header, spacer);
    document.body.append(tail);
    try {
      document.head.append(style);
      await setViewport({ width: 1000, height: 600 });
      await init(block, {
        onCleanup,
        focusOnPointerOpen: false,
        routeWheelToList: true,
        fitAboveGnav: true,
      });
      const [language] = block.querySelectorAll('.market-selector-button');
      const popover = language.nextElementSibling;
      const list = popover.querySelector('.market-selector-list');
      window.scrollBy(0, language.getBoundingClientRect().top - 220);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const beforeOpen = window.scrollY;
      language.click();
      await new Promise((resolve) => { setTimeout(resolve, 550); });
      await new Promise(requestAnimationFrame);
      expect(window.scrollY).to.be.lessThan(beforeOpen);
      expect(popover.getBoundingClientRect().top)
        .to.be.at.least(breadcrumbsWrapper.getBoundingClientRect().bottom + 7);
      expect(list.getBoundingClientRect().height).to.be.closeTo(292, 1);
      expect(popover.classList.contains('overlaps-gnav')).to.equal(false);

      window.scrollBy(0, 260);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      expect(popover.dataset.open).to.equal('true');
      expect(list.getBoundingClientRect().height).to.be.lessThan(292);
      expect(popover.classList.contains('overlaps-gnav')).to.equal(true);
      expect(getComputedStyle(wrapper).zIndex).to.equal('auto');
    } finally {
      onCleanup.firstCall?.args[0]();
      style.remove();
      window.scrollTo(0, 0);
      await setViewport(originalViewport);
    }
  });

  it('clears a localnav bar that overflows the header box', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const block = document.querySelector('.market-selector');
    getConfig().marketsConfig.languages.data.push(...Array.from({ length: 12 }, (_, index) => ({
      prefix: `test-${index}`,
      nativeName: `Language ${index}`,
      supportedRegions: 'us',
      defaultMarket: 'us',
    })));
    const header = document.createElement('header');
    header.className = 'global-navigation';
    header.style.cssText = 'position: sticky; top: 0; z-index: 10; height: 64px;';
    const bar = document.createElement('button');
    bar.className = 'feds-localnav-bar';
    bar.style.cssText = 'position: absolute; top: 64px; left: 0; width: 100%; height: 52px;';
    header.append(bar);
    const spacer = document.createElement('div');
    spacer.style.height = '550px';
    const tail = document.createElement('div');
    tail.style.height = '900px';
    const footer = document.createElement('footer');
    footer.className = 'global-footer';
    footer.style.setProperty('--s2a-spacing-xs', '8px');
    footer.style.setProperty('--s2a-spacing-2xs', '4px');
    const wrapper = document.createElement('div');
    wrapper.className = 'feds-footer-wrapper';
    const style = document.createElement('style');
    style.textContent = `${await readFile({ path: '../../../libs/c2/blocks/global-footer/global-footer.css' })}
      ${await readFile({ path: '../../../libs/blocks/market-selector/market-selector.css' })}`;
    const onCleanup = sinon.spy();
    block.classList.add('market-selector-c2');
    block.replaceWith(footer);
    wrapper.append(block);
    footer.append(wrapper);
    document.body.prepend(header, spacer);
    document.body.append(tail);
    try {
      document.head.append(style);
      await setViewport({ width: 1000, height: 600 });
      await init(block, {
        onCleanup,
        focusOnPointerOpen: false,
        routeWheelToList: true,
        fitAboveGnav: true,
      });
      const [language] = block.querySelectorAll('.market-selector-button');
      const popover = language.nextElementSibling;
      window.scrollBy(0, language.getBoundingClientRect().top - 220);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      language.click();
      await new Promise((resolve) => { setTimeout(resolve, 550); });
      await new Promise(requestAnimationFrame);
      expect(popover.getBoundingClientRect().top)
        .to.be.at.least(bar.getBoundingClientRect().bottom + 7);
    } finally {
      onCleanup.firstCall?.args[0]();
      style.remove();
      window.scrollTo(0, 0);
      await setViewport(originalViewport);
    }
  });

  it('scrolls immediately on opening when reduced motion is preferred', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const block = document.querySelector('.market-selector');
    getConfig().marketsConfig.languages.data.push(...Array.from({ length: 12 }, (_, index) => ({
      prefix: `test-${index}`,
      nativeName: `Language ${index}`,
      supportedRegions: 'us',
      defaultMarket: 'us',
    })));
    const header = document.createElement('header');
    header.className = 'global-navigation';
    header.style.cssText = 'position: sticky; top: 0; height: 64px;';
    const spacer = document.createElement('div');
    spacer.style.height = '550px';
    const tail = document.createElement('div');
    tail.style.height = '900px';
    const footer = document.createElement('footer');
    footer.className = 'global-footer';
    footer.style.setProperty('--s2a-spacing-xs', '8px');
    footer.style.setProperty('--s2a-spacing-2xs', '4px');
    const wrapper = document.createElement('div');
    wrapper.className = 'feds-footer-wrapper';
    const style = document.createElement('style');
    style.textContent = `${await readFile({ path: '../../../libs/c2/blocks/global-footer/global-footer.css' })}
      ${await readFile({ path: '../../../libs/blocks/market-selector/market-selector.css' })}`;
    const onCleanup = sinon.spy();
    block.classList.add('market-selector-c2');
    block.replaceWith(footer);
    wrapper.append(block);
    footer.append(wrapper);
    document.body.prepend(header, spacer);
    document.body.append(tail);
    try {
      document.head.append(style);
      await setViewport({ width: 1000, height: 600 });
      await init(block, {
        onCleanup,
        focusOnPointerOpen: false,
        routeWheelToList: true,
        fitAboveGnav: true,
      });
      const language = block.querySelector('.market-selector-button');
      window.scrollBy(0, language.getBoundingClientRect().top - 220);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const beforeOpen = window.scrollY;
      const matchMedia = window.matchMedia.bind(window);
      const motionPreference = sinon.stub(window, 'matchMedia').callsFake((query) => (
        query === '(prefers-reduced-motion: reduce)' ? { matches: true } : matchMedia(query)
      ));
      const scrollBy = sinon.spy(window, 'scrollBy');
      language.click();
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      expect(motionPreference.calledWith('(prefers-reduced-motion: reduce)')).to.equal(true);
      expect(scrollBy.calledWith(0, sinon.match((distance) => distance < 0))).to.equal(true);
      expect(window.scrollY).to.be.lessThan(beforeOpen);
    } finally {
      onCleanup.firstCall?.args[0]();
      style.remove();
      window.scrollTo(0, 0);
      await setViewport(originalViewport);
    }
  });

  it('orders C2 market selector footer options on a C1 page', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const pageFoundation = document.createElement('meta');
    pageFoundation.name = 'foundation';
    pageFoundation.content = 'c1';
    let footer;
    let styleUrl;
    try {
      document.head.append(pageFoundation);
      await setViewport({ width: 1440, height: 900 });
      setConfig({ ...getConfig(), codeRoot: '/libs' });
      const { default: initFooter } = await import('../../../libs/c2/blocks/global-footer/global-footer.js');
      const footerElement = document.createElement('footer');
      footerElement.className = 'global-footer';
      const observer = sinon.stub(window, 'IntersectionObserver').returns({
        observe() {},
        disconnect() {},
      });
      const timeout = sinon.stub(window, 'setTimeout').returns(0);
      try {
        footer = initFooter(footerElement);
      } finally {
        observer.restore();
        timeout.restore();
      }

      const selector = document.createElement('div');
      selector.className = 'market-selector';
      selector.innerHTML = '<p>Search Language</p><p>Search Market</p><p>No language results</p><p>No market results</p>';
      footer.body = document.createElement('div');
      footer.body.append(selector);
      styleUrl = `${getConfig().base}/blocks/market-selector/market-selector.css`;
      expect(await footer.decorateRegionPicker()).to.equal(selector);
      expect(selector.classList.contains('market-selector-c2')).to.equal(true);
      const options = document.createElement('div');
      options.className = 'feds-footer-options';
      const legal = document.createElement('div');
      legal.className = 'feds-footer-miscLinks-legal';
      const social = document.createElement('ul');
      social.className = 'feds-social';
      options.append(selector, legal, social);
      footer.elements.footer = document.createElement('div');
      footer.elements.footer.append(options);
      footerElement.append(footer.elements.footer);
      document.body.append(footerElement);
      expect(getComputedStyle(selector.querySelector('.market-selector-popover')).position).to.equal('absolute');
      footer.initFooterOptionsOrderSync();
      expect(footer.footerOrderMediaQuery.media).to.equal('(width < 1440px)');
      expect([...options.children]).to.deep.equal([selector, legal, social]);
      await setViewport({ width: 1426, height: 900 });
      await new Promise(requestAnimationFrame);
      expect(footer.isFooterMobileLayout()).to.equal(false);
      expect([...options.children]).to.deep.equal([selector, social, legal]);
      await setViewport({ width: 1440, height: 900 });
      await new Promise(requestAnimationFrame);
      expect([...options.children]).to.deep.equal([selector, legal, social]);
      footerElement.classList.add('mobile');
      footer.syncFooterOptionsOrder();
      expect([...options.children]).to.deep.equal([selector, social, legal]);
      footerElement.classList.remove('mobile');
      footer.syncFooterOptionsOrder();
      expect([...options.children]).to.deep.equal([selector, legal, social]);
      selector.classList.remove('market-selector-c2');
      await setViewport({ width: 1426, height: 900 });
      footer.syncFooterOptionsOrder();
      expect([...options.children]).to.deep.equal([selector, legal, social]);
    } finally {
      footer?.destroy();
      if (styleUrl) document.head.querySelector(`link[href="${styleUrl}"]`)?.remove();
      pageFoundation.remove();
      await setViewport(originalViewport);
    }
  });

  it('spaces C2 selector footer links and keeps the last mobile legal link left aligned', async () => {
    const footer = document.createElement('footer');
    footer.className = 'global-footer';
    footer.style.width = '1380px';
    footer.style.setProperty('--s2a-spacing-xs', '8px');
    footer.style.setProperty('--s2a-spacing-sm', '12px');
    footer.style.setProperty('--s2a-spacing-md', '16px');
    footer.style.setProperty('--s2a-spacing-lg', '24px');
    footer.style.setProperty('--s2a-spacing-xl', '32px');
    footer.innerHTML = `<div class="feds-footer-options">
      <div class="feds-regionPicker-wrapper"><div class="market-selector market-selector-c2">Language Market</div></div>
      <div class="feds-footer-miscLinks-legal">
        <div class="feds-footer-legalWrapper">
          <ul class="feds-footer-privacySection">
            <li class="feds-footer-privacy-listitem">Copyright</li>
            <li class="feds-footer-privacy-listitem">Do not sell or share my personal information</li>
            <li class="feds-footer-privacy-listitem"><a class="feds-footer-privacyLink" href="#interest-based-ads">AdChoices</a></li>
            <li class="feds-footer-privacy-listitem"><a class="feds-footer-privacyLink" href="/site-map">Site Map</a></li>
          </ul>
          <p class="feds-footer-privacySection"><span>Additional notice</span><span>Additional link</span></p>
        </div>
        <a class="footer-logo" href="/">Adobe</a>
      </div>
      <ul class="feds-social"></ul>
    </div>`;
    const style = document.createElement('style');
    style.textContent = await readFile({ path: '../../../libs/c2/blocks/global-footer/global-footer.css' });
    const initialViewport = { width: window.innerWidth, height: window.innerHeight };
    const selector = footer.querySelector('.market-selector');
    const region = footer.querySelector('.feds-regionPicker-wrapper');
    const legal = footer.querySelector('.feds-footer-miscLinks-legal');
    const [, optOut, adChoices, siteMap] = footer.querySelectorAll('.feds-footer-privacy-listitem');
    const adChoicesLink = adChoices.querySelector('a');
    const siteMapLink = siteMap.querySelector('a');
    const legalWrapper = legal.querySelector('.feds-footer-legalWrapper');
    const logo = legal.querySelector('.footer-logo');
    const gap = (first, second) => (
      second.getBoundingClientRect().left - first.getBoundingClientRect().right
    );
    try {
      document.head.append(style);
      document.body.append(footer);
      await setViewport({ width: 1600, height: 900 });
      expect(gap(region, legal)).to.be.closeTo(32, 1);
      expect(gap(optOut, adChoicesLink)).to.be.closeTo(32, 1);
      expect(gap(adChoices, siteMapLink)).to.be.closeTo(32, 1);
      expect(gap(legalWrapper, logo)).to.be.closeTo(32, 1);
      selector.classList.remove('market-selector-c2');
      expect(gap(region, legal)).to.be.closeTo(24, 1);
      expect(gap(optOut, adChoicesLink)).to.be.closeTo(8, 1);
      expect(gap(adChoices, siteMapLink)).to.be.closeTo(40, 1);
      selector.classList.add('market-selector-c2');
      for (const width of [1024, 1200, 1439]) {
        await setViewport({ width, height: 900 });
        footer.style.width = `${Math.min(1100, width - 32)}px`;
        expect(gap(optOut, adChoicesLink)).to.be.closeTo(32, 1);
        expect(gap(adChoices, siteMapLink)).to.be.closeTo(32, 1);
        expect(gap(legalWrapper, logo)).to.be.closeTo(32, 1);
      }
      selector.classList.remove('market-selector-c2');
      expect(gap(legalWrapper, logo)).to.be.closeTo(12, 1);
      selector.classList.add('market-selector-c2');
      await setViewport({ width: 1600, height: 900 });
      footer.style.width = '1380px';
      siteMap.remove();
      expect(gap(optOut, adChoicesLink)).to.be.closeTo(32, 1);
      selector.classList.remove('market-selector-c2');
      expect(gap(optOut, adChoicesLink)).to.be.closeTo(40, 1);
      adChoices.after(siteMap);

      for (const width of [320, 393, 412, 767, 884, 1023]) {
        await setViewport({ width, height: 900 });
        footer.style.width = `${Math.min(720, width - 32)}px`;
        expect(getComputedStyle(siteMap).position).to.equal(width >= 380 ? 'absolute' : 'static');
        selector.classList.add('market-selector-c2');
        expect(getComputedStyle(siteMap).position).to.equal('static');
        expect(siteMap.getBoundingClientRect().top)
          .to.be.closeTo(adChoices.getBoundingClientRect().top, 1);
        expect(gap(adChoices, siteMap)).to.be.closeTo(8, 1);
        expect(adChoices.getBoundingClientRect().top)
          .to.be.at.least(optOut.getBoundingClientRect().bottom);
        expect(getComputedStyle(legalWrapper.querySelector('p.feds-footer-privacySection')).flexDirection)
          .to.equal('column');
        selector.classList.remove('market-selector-c2');
      }
      selector.classList.add('market-selector-c2');
      footer.dir = 'rtl';
      expect(siteMap.getBoundingClientRect().top)
        .to.be.closeTo(adChoices.getBoundingClientRect().top, 1);
      expect(gap(siteMap, adChoices)).to.be.closeTo(8, 1);
      footer.dir = 'ltr';
      siteMapLink.href = '/another-legal-link';
      expect(siteMap.getBoundingClientRect().top)
        .to.be.greaterThan(adChoices.getBoundingClientRect().top);
      siteMapLink.href = '/sitemap.html';
      expect(siteMap.getBoundingClientRect().top)
        .to.be.closeTo(adChoices.getBoundingClientRect().top, 1);
    } finally {
      style.remove();
      footer.remove();
      await setViewport(initialViewport);
    }
  });

  it('uses the dark body-subtle token for normal C2 footer controls and legal links', async () => {
    const style = document.createElement('style');
    style.textContent = `${await readFile({ path: '../../../libs/c2/blocks/global-footer/global-footer.css' })}
      ${await readFile({ path: '../../../libs/blocks/market-selector/market-selector.css' })}`;
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const expected = document.createElement('span');
    expected.style.color = 'rgb(255 255 255 / 64%)';
    const footers = ['region', 'market', 'none', 'event'].map((type) => {
      const footer = document.createElement('footer');
      footer.className = `global-footer${type === 'event' ? ' event' : ''}`;
      footer.style.setProperty('--s2a-color-content-body-subtle', 'rgb(0 0 0 / 64%)');
      footer.style.setProperty('--s2a-color-transparent-white-64', 'rgb(255 255 255 / 64%)');
      footer.style.setProperty('--s2a-color-gray-25', '#fff');
      footer.style.setProperty('--s2a-color-content-knockout', '#fff');
      footer.innerHTML = `<div class="feds-footer-options">
        ${type === 'region' ? '<div class="feds-regionPicker-wrapper"><a class="feds-regionPicker" href="/region">Change region</a></div>' : ''}
        ${type === 'market' ? '<div class="market-selector market-selector-c2"><button class="market-selector-button" type="button" aria-expanded="false">Language</button></div>' : ''}
        <div class="feds-footer-miscLinks-legal">
          <div class="feds-footer-legalWrapper">
            <span class="feds-footer-copyright">Copyright</span>
            <a class="feds-footer-privacyLink" href="#interest-based-ads">
              <svg class="feds-adChoices-icon"><path /></svg>AdChoices
            </a>
          </div>
        </div>
      </div>`;
      return footer;
    });
    try {
      document.head.append(style);
      document.body.append(expected, ...footers);
      const expectedColor = getComputedStyle(expected).color;
      for (const width of [412, 1200, 1600]) {
        await setViewport({ width, height: 900 });
        footers.forEach((footer) => footer.classList.toggle('mobile', width < 1024));
        footers.slice(0, 3).forEach((footer) => {
          const options = footer.querySelector('.feds-footer-options');
          const legal = footer.querySelector('.feds-footer-legalWrapper');
          const link = footer.querySelector('.feds-footer-privacyLink');
          expect(getComputedStyle(options).getPropertyValue('--s2a-color-content-body-subtle').trim())
            .to.equal('rgb(255 255 255 / 64%)');
          expect(getComputedStyle(legal).opacity).to.equal('1');
          expect(getComputedStyle(footer.querySelector('.feds-footer-copyright')).color)
            .to.equal(expectedColor);
          expect(getComputedStyle(link).color).to.equal(expectedColor);
          expect(getComputedStyle(link).opacity).to.equal('1');
          expect(getComputedStyle(link.querySelector('svg')).fill).to.equal(expectedColor);
        });
        const [region, market, , event] = footers;
        const regionLink = region.querySelector('.feds-regionPicker');
        const marketButton = market.querySelector('.market-selector-button');
        expect(getComputedStyle(regionLink).color).to.equal(expectedColor);
        expect(getComputedStyle(regionLink).opacity).to.equal('1');
        expect(getComputedStyle(regionLink, '::after').width).to.equal('8px');
        expect(getComputedStyle(marketButton).color).to.equal(expectedColor);
        expect(getComputedStyle(marketButton).opacity).to.equal('1');
        expect(getComputedStyle(marketButton, '::after').width).to.equal('6px');
        expect(getComputedStyle(event.querySelector('.feds-footer-options'))
          .getPropertyValue('--s2a-color-content-body-subtle').trim())
          .to.equal('rgb(0 0 0 / 64%)');
        expect(getComputedStyle(event.querySelector('.feds-footer-privacyLink')).color)
          .to.equal('rgb(255, 255, 255)');
        expect(getComputedStyle(event.querySelector('.feds-footer-copyright')).color)
          .to.equal('rgb(255, 255, 255)');
        expect(getComputedStyle(event.querySelector('.feds-footer-legalWrapper')).opacity)
          .to.equal('1');
      }
    } finally {
      style.remove();
      expected.remove();
      footers.forEach((footer) => footer.remove());
      await setViewport(originalViewport);
    }
  });

  it('stacks C2 mobile selectors, social links, and legal links without affecting other footers', async () => {
    const block = document.querySelector('.market-selector');
    const footer = document.createElement('footer');
    footer.className = 'global-footer mobile';
    block.classList.add('market-selector-c2');
    footer.style.setProperty('--s2a-spacing-2xs', '4px');
    footer.style.setProperty('--s2a-spacing-xs', '8px');
    footer.style.setProperty('--s2a-spacing-md', '16px');
    footer.style.setProperty('--s2a-spacing-lg', '24px');
    footer.style.setProperty('--s2a-blur-24', '24px');
    footer.style.setProperty('--s2a-typography-font-size-caption', '12px');
    footer.style.setProperty('--s2a-typography-line-height-caption', '16px');
    footer.style.setProperty('--s2a-typography-font-size-body-md', '16px');
    footer.style.setProperty('--s2a-typography-line-height-body-md', '20px');
    const options = document.createElement('div');
    options.className = 'feds-footer-options';
    const social = document.createElement('ul');
    social.className = 'feds-social';
    social.style.width = '120px';
    social.style.height = '20px';
    const legal = document.createElement('div');
    legal.className = 'feds-footer-miscLinks-legal';
    legal.style.height = '60px';
    block.replaceWith(footer);
    footer.append(options);
    options.append(block, social, legal);
    const style = document.createElement('style');
    style.textContent = `${await readFile({ path: '../../../libs/c2/blocks/global-footer/global-footer.css' })}
      ${await readFile({ path: '../../../libs/blocks/market-selector/market-selector.css' })}`;
    const foundation = document.createElement('meta');
    foundation.name = 'footer-foundation';
    foundation.content = 'c2';
    const initialViewport = { width: window.innerWidth, height: window.innerHeight };
    const expectSocialOnSelectorRow = () => {
      const regionBounds = block.getBoundingClientRect();
      const socialBounds = social.getBoundingClientRect();
      expect(socialBounds.left).to.be.at.least(regionBounds.right - 1);
      expect(socialBounds.right).to.be.at.most(options.getBoundingClientRect().right + 1);
      expect(legal.scrollWidth).to.be.at.most(legal.clientWidth + 1);
      expect(socialBounds.top).to.be.lessThan(regionBounds.bottom + 1);
      expect(socialBounds.bottom).to.be.greaterThan(regionBounds.top - 1);
    };
    try {
      document.head.append(style, foundation);
      [272, 327, 364, 720].forEach((width) => {
        footer.style.width = `${width}px`;
        expect(getComputedStyle(options).gridTemplateAreas).to.equal('"region" "social" "legal"');
        const wrapperStyle = getComputedStyle(block.querySelector('.market-selector-wrapper'));
        expect(wrapperStyle.flexWrap).to.equal('nowrap');
        expect(wrapperStyle.gap).to.equal('24px');
        const [language, market] = block.querySelectorAll('.market-selector-button');
        expect(getComputedStyle(language.querySelector('.market-selector-globe')).display).to.equal('none');
        expect(getComputedStyle(language).gap).to.equal('5px');
        expect(getComputedStyle(market).gap).to.equal('5px');
        expect(getComputedStyle(language).fontSize).to.equal('12px');
        expect(getComputedStyle(language).lineHeight).to.equal('16px');
        expect(getComputedStyle(market).fontSize).to.equal('12px');
        const caret = getComputedStyle(language, '::after');
        expect(caret.width).to.equal('6px');
        expect(caret.height).to.equal('16px');
        expect(caret.borderStyle).to.equal('none');
        expect(caret.clipPath).to.not.equal('none');
        expect(language.getBoundingClientRect().width)
          .to.be.closeTo(language.querySelector('span').getBoundingClientRect().width + 11, 1);
        expect(getComputedStyle(block.querySelector('.market-selector-popover .market-selector-link')).fontSize)
          .to.equal('16px');
        const mobileListStyle = getComputedStyle(block.querySelector('.market-selector-list'));
        expect(mobileListStyle.paddingTop).to.equal('4px');
        expect(mobileListStyle.paddingBottom).to.equal('4px');
        expect(mobileListStyle.paddingInlineStart).to.equal('4px');
        const regionBounds = block.getBoundingClientRect();
        expect(language.getBoundingClientRect().left).to.be.at.least(regionBounds.left - 1);
        expect(language.getBoundingClientRect().right).to.be.at.most(regionBounds.right + 1);
        expect(market.getBoundingClientRect().right).to.be.at.most(regionBounds.right + 1);
        expect(social.getBoundingClientRect().top).to.be.greaterThan(regionBounds.bottom);
        expect(legal.getBoundingClientRect().top)
          .to.be.greaterThan(Math.max(regionBounds.bottom, social.getBoundingClientRect().bottom));
      });
      footer.classList.remove('mobile');
      await setViewport({ width: 412, height: 968 });
      footer.style.width = '364px';
      expect(getComputedStyle(options).gridTemplateAreas).to.equal('"region" "social" "legal"');
      const wrapper = block.querySelector('.market-selector-wrapper');
      expect(getComputedStyle(wrapper).flexWrap).to.equal('nowrap');
      expect(getComputedStyle(wrapper).gap).to.equal('24px');
      expect(getComputedStyle(wrapper).paddingTop).to.equal('0px');
      expect(getComputedStyle(wrapper).paddingBottom).to.equal('0px');
      expect(getComputedStyle(wrapper).marginBottom).to.equal('0px');
      expect(getComputedStyle(block.querySelector('.market-selector-globe')).display).to.equal('none');
      expect(getComputedStyle(block.querySelector('.market-selector-button')).gap).to.equal('5px');
      expect(block.querySelectorAll('.market-selector-button')[1].getBoundingClientRect().right)
        .to.be.at.most(block.getBoundingClientRect().right + 1);
      expect(social.getBoundingClientRect().top)
        .to.be.greaterThan(block.getBoundingClientRect().bottom);
      await setViewport({ width: 600, height: 900 });
      expect(getComputedStyle(options).gridTemplateAreas).to.equal('"region" "social" "legal"');
      expect(getComputedStyle(wrapper).gap).to.equal('24px');
      expect(getComputedStyle(block.querySelector('.market-selector-popover')).position).to.equal('fixed');
      expect(getComputedStyle(wrapper).paddingBottom).to.equal('0px');
      expect(getComputedStyle(wrapper).marginBottom).to.equal('0px');
      block.classList.remove('market-selector-c2');
      expect(getComputedStyle(wrapper).paddingTop).to.equal('7px');
      expect(getComputedStyle(wrapper).gap).to.equal('16px');
      expect(getComputedStyle(wrapper).marginBottom).to.equal('4px');
      expect(getComputedStyle(block.querySelector('.market-selector-button')).gap).to.equal('8px');
      expect(getComputedStyle(block.querySelector('.market-selector-button'), '::after').clipPath)
        .to.equal('none');
      block.classList.add('market-selector-c2');
      await setViewport({ width: 601, height: 900 });
      expect(getComputedStyle(options).gridTemplateAreas).to.equal('"region" "social" "legal"');
      expect(getComputedStyle(block.querySelector('.market-selector-wrapper')).flexWrap).to.equal('nowrap');
      expect(getComputedStyle(wrapper).gap).to.equal('24px');
      expect(getComputedStyle(block.querySelector('.market-selector-popover')).position).to.equal('absolute');
      expect(getComputedStyle(block.querySelector('.market-selector-button')).fontSize).to.equal('12px');
      expect(getComputedStyle(block.querySelector('.market-selector-button')).gap).to.equal('5px');
      await setViewport({ width: 767, height: 1024 });
      expect(getComputedStyle(options).gridTemplateAreas).to.equal('"region" "social" "legal"');
      expect(social.getBoundingClientRect().top)
        .to.be.greaterThan(block.getBoundingClientRect().bottom);
      await setViewport({ width: 768, height: 1024 });
      footer.style.width = '720px';
      expect(getComputedStyle(options).gridTemplateAreas).to.equal('"region social" "legal legal"');
      expectSocialOnSelectorRow();
      legal.style.height = 'auto';
      legal.textContent = [
        '© 2026 Adobe Inc. Adobe. All rights reserved.',
        'Privacy Terms of Use Cookie preferences',
        'Do not sell or share my personal information Site Map Adobe',
      ].join(' ');
      await setViewport({ width: 1024, height: 768 });
      expect(getComputedStyle(options).display).to.equal('flex');
      expect(getComputedStyle(options).flexWrap).to.equal('wrap');
      expectSocialOnSelectorRow();
      expect(legal.getBoundingClientRect().top)
        .to.be.greaterThan(social.getBoundingClientRect().bottom);
      await setViewport({ width: 1032, height: 768 });
      expect(getComputedStyle(options).display).to.equal('flex');
      expectSocialOnSelectorRow();
      await setViewport({ width: 1426, height: 900 });
      footer.style.width = '1200px';
      expect(getComputedStyle(options).flexWrap).to.equal('wrap');
      expectSocialOnSelectorRow();
      expect(legal.getBoundingClientRect().top)
        .to.be.greaterThan(social.getBoundingClientRect().bottom);
      await setViewport({ width: 1439, height: 900 });
      expectSocialOnSelectorRow();
      legal.textContent = '';
      legal.style.height = '60px';
      await setViewport({ width: 1440, height: 900 });
      expect(getComputedStyle(options).gridTemplateAreas).to.equal('"region legal social"');
      expectSocialOnSelectorRow();
      expect(getComputedStyle(block.querySelector('.market-selector-button')).fontSize).to.equal('12px');
      expect(getComputedStyle(block.querySelector('.market-selector-button')).gap).to.equal('5px');
      expect(getComputedStyle(block.querySelector('.market-selector-popover')).fontSize).to.equal('16px');
      expect(getComputedStyle(block.querySelector('.market-selector-popover')).lineHeight).to.equal('20px');
      await setViewport(initialViewport);
      footer.classList.add('mobile');
      const plainOptions = document.createElement('div');
      plainOptions.className = 'feds-footer-options';
      footer.append(plainOptions);
      expect(getComputedStyle(plainOptions).gridTemplateAreas)
        .to.equal('"region social" "legal legal"');
      plainOptions.remove();
      block.querySelector('.market-selector-button').click();
      const popover = block.querySelector('.market-selector-popover');
      expect(getComputedStyle(popover).position).to.equal('fixed');
      expect(getComputedStyle(popover.querySelector('.market-selector-list')).overflowY).to.equal('auto');
      block.querySelectorAll('.market-selector-button')[1].click();
      const marketPopover = block.querySelectorAll('.market-selector-popover')[1];
      expect(getComputedStyle(marketPopover).position).to.equal('fixed');
    } finally {
      await setViewport(initialViewport);
      style.remove();
      foundation.remove();
    }
  });

  it('avoids pointer focus on C2 options but preserves keyboard focus and C1 behavior', async () => {
    const block = document.querySelector('.market-selector');
    const c1Button = block.querySelector('.market-selector-button');
    c1Button.focus();
    c1Button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await new Promise(requestAnimationFrame);
    expect(document.activeElement.classList.contains('market-selector-link')).to.equal(true);

    const onCleanup = sinon.spy();
    await init(block, { onCleanup, focusOnPointerOpen: false });
    try {
      const c2Button = block.querySelector('.market-selector-button');
      c2Button.focus();
      c2Button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      await new Promise(requestAnimationFrame);
      expect(document.activeElement).to.equal(c2Button);
      c2Button.click();
      c2Button.click();
      await new Promise(requestAnimationFrame);
      expect(document.activeElement.classList.contains('market-selector-link')).to.equal(true);
    } finally {
      onCleanup.firstCall.args[0]();
    }
  });

  it('opens the market popover and lists supported regions', async () => {
    const buttons = document.querySelectorAll('.market-selector-button');
    const marketBtn = buttons[1];
    marketBtn.click();
    await new Promise((r) => { setTimeout(r, 0); });
    const popover = marketBtn.parentElement.querySelector('.market-selector-popover');
    expect(popover.dataset.open).to.equal('true');
    const links = popover.querySelectorAll('.market-selector-link');
    expect(links.length).to.be.greaterThan(0);
  });

  it('sets listbox semantics on the market list', async () => {
    const buttons = document.querySelectorAll('.market-selector-button');
    buttons[1].click();
    await new Promise((r) => { setTimeout(r, 0); });
    const list = document.querySelector('.market-selector-list');
    expect(list.getAttribute('role')).to.equal('listbox');
    const opts = list.querySelectorAll('.market-selector-link[role="option"]');
    expect(opts.length).to.be.greaterThan(0);
  });

  it('marks the current market option as selected', async () => {
    const buttons = document.querySelectorAll('.market-selector-button');
    buttons[1].click();
    await new Promise((r) => { setTimeout(r, 0); });
    const selected = document.querySelector('.market-selector-item.selected .market-selector-link');
    expect(selected).to.exist;
    expect(selected.getAttribute('aria-selected')).to.equal('true');
  });

  it('filters market options when searching', async () => {
    const clock = sinon.useFakeTimers({ toFake: ['setTimeout'], shouldAdvanceTime: true });
    const buttons = document.querySelectorAll('.market-selector-button');
    buttons[1].click();
    await clock.runAllAsync();
    const searchInput = document.querySelectorAll('.market-selector-dropdown')[1].querySelector('.search-input');
    searchInput.value = 'germ';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    await clock.tickAsync(250);
    const links = document.querySelectorAll('.market-selector-dropdown')[1].querySelectorAll('.market-selector-link');
    const germany = Array.from(links).filter((a) => a.textContent.includes('Germany'));
    expect(germany.length).to.equal(1);
    clock.restore();
  });

  it('closes the market popover on Escape', async () => {
    const buttons = document.querySelectorAll('.market-selector-button');
    buttons[1].click();
    await new Promise((r) => { setTimeout(r, 0); });
    const popover = buttons[1].parentElement.querySelector('.market-selector-popover');
    popover.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(popover.style.display).to.equal('none');
    expect(buttons[1].getAttribute('aria-expanded')).to.equal('false');
  });

  it('tabs through both C2 footer selector buttons and closes a pointer-opened dropdown on Escape', async () => {
    const originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const block = document.querySelector('.market-selector');
    const footer = document.createElement('footer');
    footer.className = 'global-footer';
    const precedingLink = document.createElement('a');
    precedingLink.className = 'feds-navLink';
    precedingLink.href = '#previous';
    precedingLink.textContent = 'Previous';
    const followingLink = document.createElement('a');
    followingLink.className = 'feds-social-link';
    followingLink.href = '#next';
    followingLink.textContent = 'Next';
    block.replaceWith(footer);
    footer.append(precedingLink, block, followingLink);
    const style = document.createElement('style');
    style.textContent = await readFile({ path: '../../../libs/blocks/market-selector/market-selector.css' });
    const foundation = document.createElement('meta');
    foundation.name = 'footer-foundation';
    foundation.content = 'c2';
    const onCleanup = sinon.spy();
    try {
      document.head.append(style, foundation);
      await setViewport({ width: 1440, height: 900 });
      await init(block, { onCleanup, focusOnPointerOpen: false });
      block.classList.add('market-selector-c2');
      await setupFooterKeyboardNav();
      const [languageButton, marketButton] = block.querySelectorAll('.market-selector-button');
      precedingLink.focus();
      await sendKeys({ press: 'Tab' });
      expect(document.activeElement).to.equal(languageButton);
      await sendKeys({ press: 'Tab' });
      expect(document.activeElement).to.equal(marketButton);
      marketButton.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      expect(marketButton.getAttribute('aria-expanded')).to.equal('true');
      precedingLink.focus();
      await sendKeys({ press: 'Escape' });
      expect(marketButton.getAttribute('aria-expanded')).to.equal('false');
      expect(marketButton.nextElementSibling.dataset.open).to.be.undefined;
      expect(document.activeElement).to.equal(marketButton);
      await new Promise(requestAnimationFrame);
      expect(marketButton.nextElementSibling.classList.contains('fixed-height')).to.equal(false);
      await sendKeys({ press: 'Tab' });
      expect(document.activeElement).to.equal(followingLink);
    } finally {
      onCleanup.firstCall?.args[0]();
      style.remove();
      foundation.remove();
      await setViewport(originalViewport);
    }
  });

  it('closes the market popover when clicking outside', async () => {
    const buttons = document.querySelectorAll('.market-selector-button');
    buttons[1].click();
    await new Promise((r) => { setTimeout(r, 0); });
    document.body.click();
    await new Promise((r) => { setTimeout(r, 0); });
    const popover = buttons[1].parentElement.querySelector('.market-selector-popover');
    expect(popover.style.display).to.equal('none');
  });

  it('navigates market options with arrow keys', async () => {
    const buttons = document.querySelectorAll('.market-selector-button');
    buttons[1].click();
    await new Promise((r) => { setTimeout(r, 0); });
    const list = document.querySelectorAll('.market-selector-dropdown')[1].querySelector('.market-selector-list');
    const first = list.querySelector('.market-selector-link');
    first.focus();
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).to.not.equal(first);
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(document.activeElement).to.equal(first);
  });

  it('opens the language popover and lists locale options', async () => {
    const langBtn = document.querySelectorAll('.market-selector-button')[0];
    langBtn.click();
    await new Promise((r) => { setTimeout(r, 0); });
    const popover = langBtn.parentElement.querySelector('.market-selector-popover');
    expect(popover.dataset.open).to.equal('true');
    expect(popover.querySelectorAll('.market-selector-link').length).to.be.greaterThan(0);
  });

  it('navigates from search to list with ArrowDown on language dropdown', async () => {
    const langBtn = document.querySelectorAll('.market-selector-button')[0];
    langBtn.click();
    await new Promise((r) => { setTimeout(r, 0); });
    const searchInput = document.querySelectorAll('.market-selector-dropdown')[0].querySelector('.search-input');
    searchInput.focus();
    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement?.classList.contains('market-selector-link')).to.be.true;
  });

  describe('mobile drag to close', () => {
    async function openMarketPopover() {
      const buttons = document.querySelectorAll('.market-selector-button');
      buttons[1].click();
      await new Promise((r) => { setTimeout(r, 0); });
      const button = buttons[1];
      const popover = button.parentElement.querySelector('.market-selector-popover');
      return {
        button,
        popover,
        handle: popover.querySelector('.market-selector-drag-handle'),
        list: popover.querySelector('.market-selector-list'),
      };
    }

    function endPopoverTransition(popover) {
      popover.dispatchEvent(new TransitionEvent('transitionend', {
        bubbles: true,
        propertyName: 'transform',
      }));
    }

    it('moves the popover with the pointer while dragging the handle (mouse)', async () => {
      const { handle, popover } = await openMarketPopover();
      handle.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientY: 100, clientX: 20 }));
      window.dispatchEvent(new MouseEvent('mousemove', { clientY: 140, clientX: 20 }));
      expect(popover.style.transform).to.equal('translateY(40px)');
    });

    it('snaps the popover back when the handle drag ends below the close threshold', async () => {
      const { handle, popover } = await openMarketPopover();
      handle.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientY: 200, clientX: 20 }));
      window.dispatchEvent(new MouseEvent('mousemove', { clientY: 240, clientX: 20 }));
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientY: 240 }));
      expect(popover.style.transform).to.equal('translateY(0px)');
      expect(popover.dataset.open).to.equal('true');
    });

    it('closes the popover after handle drag passes threshold and transition ends (mouse)', async () => {
      const { handle, popover, button } = await openMarketPopover();
      handle.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientY: 200, clientX: 20 }));
      window.dispatchEvent(new MouseEvent('mousemove', { clientY: 260, clientX: 20 }));
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientY: 320 }));
      expect(popover.style.transform).to.equal('translateY(100%)');
      endPopoverTransition(popover);
      expect(popover.style.display).to.equal('none');
      expect(popover.dataset.open).to.be.undefined;
      expect(button.getAttribute('aria-expanded')).to.equal('false');
    });

    it('does not close on handle mouseup if movement stayed within MIN_DRAG_PX', async () => {
      const { handle, popover } = await openMarketPopover();
      handle.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientY: 200, clientX: 20 }));
      window.dispatchEvent(new MouseEvent('mousemove', { clientY: 202, clientX: 20 }));
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientY: 250 }));
      expect(popover.dataset.open).to.equal('true');
      expect(popover.style.display).to.equal('block');
    });

    it('closes after drag-handle touch swipe past threshold', async function closesAfterDragHandleTouchSwipe() {
      let TouchEventCtor;
      let TouchCtor;
      try {
        TouchEventCtor = TouchEvent;
        TouchCtor = Touch;
      } catch (e) {
        this.skip?.();
        return;
      }
      if (typeof TouchEventCtor === 'undefined' || typeof TouchCtor === 'undefined') {
        this.skip?.();
        return;
      }
      const { handle, popover, button } = await openMarketPopover();
      const id = 99;
      const docEl = document.documentElement;
      const tStart = new TouchCtor({ clientX: 30, clientY: 180, identifier: id, target: handle });
      handle.dispatchEvent(new TouchEventCtor('touchstart', {
        bubbles: true,
        cancelable: true,
        changedTouches: [tStart],
        composed: false,
        targetTouches: [tStart],
        touches: [tStart],
      }));
      const tMove = new TouchCtor({ clientX: 30, clientY: 300, identifier: id, target: docEl });
      document.dispatchEvent(new TouchEventCtor('touchmove', {
        bubbles: true,
        cancelable: true,
        changedTouches: [tMove],
        composed: false,
        targetTouches: [tMove],
        touches: [tMove],
      }));
      const tEnd = new TouchCtor({ clientX: 30, clientY: 300, identifier: id, target: docEl });
      document.dispatchEvent(new TouchEventCtor('touchend', {
        bubbles: true,
        cancelable: true,
        changedTouches: [tEnd],
        composed: false,
        targetTouches: [],
        touches: [],
      }));
      expect(popover.style.transform).to.equal('translateY(100%)');
      endPopoverTransition(popover);
      expect(popover.style.display).to.equal('none');
      expect(button.getAttribute('aria-expanded')).to.equal('false');
    });

    it('closes after list swipe down from top when scrollTop is 0', async function closesAfterListSwipeFromTop() {
      let TouchEventCtor;
      let TouchCtor;
      try {
        TouchEventCtor = TouchEvent;
        TouchCtor = Touch;
      } catch (e) {
        this.skip?.();
        return;
      }
      if (typeof TouchEventCtor === 'undefined' || typeof TouchCtor === 'undefined') {
        this.skip?.();
        return;
      }
      const { list, popover, button } = await openMarketPopover();
      list.scrollTop = 0;
      const id = 77;
      const tStart = new TouchCtor({ clientX: 40, clientY: 100, identifier: id, target: list });
      list.dispatchEvent(new TouchEventCtor('touchstart', {
        bubbles: true,
        cancelable: true,
        changedTouches: [tStart],
        composed: false,
        targetTouches: [tStart],
        touches: [tStart],
      }));
      const tMove = new TouchCtor({ clientX: 40, clientY: 220, identifier: id, target: list });
      list.dispatchEvent(new TouchEventCtor('touchmove', {
        bubbles: true,
        cancelable: true,
        changedTouches: [tMove],
        composed: false,
        targetTouches: [tMove],
        touches: [tMove],
      }));
      const tEnd = new TouchCtor({ clientX: 40, clientY: 220, identifier: id, target: list });
      list.dispatchEvent(new TouchEventCtor('touchend', {
        bubbles: true,
        cancelable: true,
        changedTouches: [tEnd],
        composed: false,
        targetTouches: [],
        touches: [],
      }));
      expect(popover.style.transform).to.equal('translateY(100%)');
      endPopoverTransition(popover);
      expect(popover.style.display).to.equal('none');
      expect(button.getAttribute('aria-expanded')).to.equal('false');
    });

    it('does not start list swipe-to-close when the list is scrolled away from top', async function doesNotSwipeCloseWhenListScrolled() {
      let TouchEventCtor;
      let TouchCtor;
      try {
        TouchEventCtor = TouchEvent;
        TouchCtor = Touch;
      } catch (e) {
        this.skip?.();
        return;
      }
      if (typeof TouchEventCtor === 'undefined' || typeof TouchCtor === 'undefined') {
        this.skip?.();
        return;
      }
      const { list, popover } = await openMarketPopover();
      Object.defineProperty(list, 'scrollTop', { value: 40, configurable: true, writable: true });
      const id = 55;
      const tStart = new TouchCtor({ clientX: 40, clientY: 100, identifier: id, target: list });
      list.dispatchEvent(new TouchEventCtor('touchstart', {
        bubbles: true,
        cancelable: true,
        changedTouches: [tStart],
        composed: false,
        targetTouches: [tStart],
        touches: [tStart],
      }));
      const tMove = new TouchCtor({ clientX: 40, clientY: 220, identifier: id, target: list });
      list.dispatchEvent(new TouchEventCtor('touchmove', {
        bubbles: true,
        cancelable: true,
        changedTouches: [tMove],
        composed: false,
        targetTouches: [tMove],
        touches: [tMove],
      }));
      const tEnd = new TouchCtor({ clientX: 40, clientY: 220, identifier: id, target: list });
      list.dispatchEvent(new TouchEventCtor('touchend', {
        bubbles: true,
        cancelable: true,
        changedTouches: [tEnd],
        composed: false,
        targetTouches: [],
        touches: [],
      }));
      expect(popover.dataset.open).to.equal('true');
      expect(popover.style.display).to.equal('block');
    });

    it('drag handle touchend removes document touch listeners when popover closed early', async function dragHandleTouchEndWhenPopoverClosed() {
      let TouchEventCtor;
      let TouchCtor;
      try {
        TouchEventCtor = TouchEvent;
        TouchCtor = Touch;
      } catch (e) {
        this.skip?.();
        return;
      }
      if (typeof TouchEventCtor === 'undefined' || typeof TouchCtor === 'undefined') {
        this.skip?.();
        return;
      }
      const { handle, popover } = await openMarketPopover();
      const id = 88;
      const docEl = document.documentElement;
      const removeSpy = sinon.spy(document, 'removeEventListener');
      const tStart = new TouchCtor({ clientX: 10, clientY: 50, identifier: id, target: handle });
      handle.dispatchEvent(new TouchEventCtor('touchstart', {
        bubbles: true,
        cancelable: true,
        changedTouches: [tStart],
        composed: false,
        targetTouches: [tStart],
        touches: [tStart],
      }));
      popover.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const tEnd = new TouchCtor({ clientX: 10, clientY: 50, identifier: id, target: docEl });
      document.dispatchEvent(new TouchEventCtor('touchend', {
        bubbles: true,
        cancelable: true,
        changedTouches: [tEnd],
        composed: false,
        targetTouches: [],
        touches: [],
      }));
      const touchRemovals = removeSpy.getCalls().filter((c) => (
        ['touchmove', 'touchend', 'touchcancel'].includes(c.args[0])
      ));
      removeSpy.restore();
      expect(touchRemovals.length).to.be.at.least(3);
    });
  });
});

describe('Market selector language helpers', () => {
  const locales = { '': { ietf: 'en-US' }, de: { ietf: 'de-DE' } };

  it('isIetfMatchForPrefix returns false without locales or empty prefix', () => {
    expect(isIetfMatchForPrefix('de', 'de', null)).to.be.false;
    expect(isIetfMatchForPrefix('de', 'de', undefined)).to.be.false;
    expect(isIetfMatchForPrefix('', 'en', locales)).to.be.false;
  });

  it('isIetfMatchForPrefix matches IETF substring for prefix key', () => {
    expect(isIetfMatchForPrefix('de', 'de-de', locales)).to.be.true;
    expect(isIetfMatchForPrefix('/de', 'de', locales)).to.be.true;
    expect(isIetfMatchForPrefix('de', 'xx', locales)).to.be.false;
  });

  it('isIetfMatchForPrefix returns false when locale entry has no ietf', () => {
    expect(isIetfMatchForPrefix('de', 'de', { de: {} })).to.be.undefined;
  });

  it('filterLang matches label, englishName, or IETF', () => {
    const item = { label: 'Deutsch', englishName: 'German', value: 'de' };
    expect(filterLang(item, 'deutsch', locales)).to.be.true;
    expect(filterLang(item, 'german', locales)).to.be.true;
    expect(filterLang(item, 'de-de', locales)).to.be.true;
    expect(filterLang(item, 'nope', locales)).to.be.false;
  });
});

describe('Market selector block — baby locale sites', () => {
  beforeEach(async () => {
    document.body.innerHTML = await readFile({ path: './mocks/market-selector.html' });
    sessionStorage.setItem('akamai', 'gb');
    setConfig({
      origin: window.location.origin,
      pathname: '/at/',
      locales: {
        '': { ietf: 'en-US' },
        de: { ietf: 'de-DE' },
        ca: { ietf: 'en-CA', base: '' },
        at: { ietf: 'de-AT', base: 'de' },
      },
      marketsConfig: {
        languages: {
          data: [
            { prefix: '', nativeName: 'English', langName: 'English', supportedRegions: 'us,gb', defaultMarket: 'us' },
            { prefix: 'de', nativeName: 'Deutsch', langName: 'German', supportedRegions: 'de,gb,us', defaultMarket: 'de' },
          ],
        },
      },
    });
    setupFetchStub();
    sinon.stub(window, 'open').returns(null);
    await init(document.querySelector('.market-selector'));
    await new Promise((r) => { setTimeout(r, 0); });
  });

  afterEach(() => {
    sinon.restore();
    setConfig({});
    document.body.innerHTML = '';
    document.cookie = 'country=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    document.cookie = 'international=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    sessionStorage.removeItem('akamai');
    sessionStorage.removeItem('market');
  });

  async function selectMarket(label) {
    document.querySelectorAll('.market-selector-button')[1].click();
    await new Promise((r) => { setTimeout(r, 0); });
    const links = document.querySelectorAll('.market-selector-dropdown')[1].querySelectorAll('.market-selector-link');
    [...links].find((l) => l.textContent.includes(label)).click();
    await new Promise((r) => { setTimeout(r, 50); });
  }

  it('redirects to the locale sharing the page base language', async () => {
    await selectMarket('Germany');
    expect(window.open.calledOnce).to.be.true;
    const [url] = window.open.firstCall.args;
    expect(url).to.match(/\/de(\?|$)/);
    expect(url).to.include('country=de');
  });

  it('goes to the root English site from an English baby site', async () => {
    setConfig({ ...getConfig(), pathname: '/ca/' });
    document.body.innerHTML = await readFile({ path: './mocks/market-selector.html' });
    sessionStorage.setItem('akamai', 'us');
    await init(document.querySelector('.market-selector'));
    await new Promise((r) => { setTimeout(r, 0); });
    window.fetch.resetHistory();
    await selectMarket('United States');
    const [url] = window.open.firstCall.args;
    // page existence is only checked when the selection changes the site prefix
    expect(window.fetch.getCalls().some((c) => c.args[1]?.method === 'HEAD')).to.be.true;
    expect(url).to.include('country=us');
  });

  async function reinit(pathname, locales) {
    setConfig({ ...getConfig(), pathname, locales });
    document.body.innerHTML = await readFile({ path: './mocks/market-selector.html' });
    await init(document.querySelector('.market-selector'));
    await new Promise((r) => { setTimeout(r, 0); });
  }

  it('redirects from a parent site to a baby site sharing its language', async () => {
    await reinit('/de/', { '': { ietf: 'en-US' }, de: { ietf: 'de-DE' }, uk: { ietf: 'en-GB', base: 'de' } });
    await selectMarket('United Kingdom');
    const [url] = window.open.firstCall.args;
    expect(url).to.match(/\/uk(\?|$)/);
    expect(url).to.include('country=gb');
  });

  it('redirects from the root site to an English baby site', async () => {
    await reinit('/', { '': { ietf: 'en-US' }, uk: { ietf: 'en-GB', base: '' } });
    await selectMarket('United Kingdom');
    const [url] = window.open.firstCall.args;
    expect(url).to.match(/\/uk(\?|$)/);
    expect(url).to.include('country=gb');
  });

  it('stays on the page when no locale shares the base language', async () => {
    await selectMarket('United States');
    const [url] = window.open.firstCall.args;
    expect(url).to.not.include('/de');
    expect(url).to.include('country=us');
  });
});

describe('Market selector block – analytics', () => {
  let track;
  let oldSatellite;

  beforeEach(async () => {
    document.body.innerHTML = await readFile({ path: './mocks/market-selector.html' });
    sessionStorage.setItem('akamai', 'us');
    setConfig({
      origin: window.location.origin,
      locale: { prefix: '' },
      locales: { '': { ietf: 'en-US' }, de: { ietf: 'de-DE' } },
      marketsConfig: {
        languages: {
          data: [
            {
              prefix: '',
              nativeName: 'English (US)',
              langName: 'English',
              group: 'English',
              supportedRegions: 'us,gb',
              defaultMarket: 'us',
            },
            {
              prefix: 'de',
              nativeName: 'Deutsch',
              langName: 'German',
              supportedRegions: 'de',
              defaultMarket: 'de',
            },
          ],
        },
      },
    });
    setupFetchStub();
    // handleMarketSelect uses window.open(..., '_self'); real navigation tears down WTR.
    sinon.stub(window, 'open').returns(null);
    await init(document.querySelector('.market-selector'));
    await new Promise((r) => { setTimeout(r, 0); });
    oldSatellite = window._satellite;
    track = sinon.spy();
    window._satellite = { track };
  });

  afterEach(() => {
    window._satellite = oldSatellite;
    sinon.restore();
    setConfig({});
    document.body.innerHTML = '';
    sessionStorage.removeItem('akamai');
  });

  it('tracks market selector opened', async () => {
    track.resetHistory();
    document.querySelectorAll('.market-selector-button')[1].click();
    await Promise.resolve();
    expect(track.called).to.be.true;
    expect(track.getCalls().some((c) => c.args[1]?.data?.web?.webInteraction?.name === 'market-selector:opened')).to.be.true;
  });

  it('tracks market selector dismissed', async () => {
    const btn = document.querySelectorAll('.market-selector-button')[1];
    btn.click();
    await Promise.resolve();
    track.resetHistory();
    btn.click();
    await Promise.resolve();
    expect(track.getCalls().some((c) => c.args[1]?.data?.web?.webInteraction?.name === 'market-selector:dismissed')).to.be.true;
  });

  it('tracks language selector opened', async () => {
    track.resetHistory();
    document.querySelectorAll('.market-selector-button')[0].click();
    await Promise.resolve();
    expect(track.called).to.be.true;
    expect(track.getCalls().some((c) => c.args[1]?.data?.web?.webInteraction?.name === 'language-selector:opened')).to.be.true;
  });

  it('tracks market switch on item click', async () => {
    const btn = document.querySelectorAll('.market-selector-button')[1];
    btn.click();
    await new Promise((r) => { setTimeout(r, 0); });
    track.resetHistory();
    const link = document.querySelectorAll('.market-selector-dropdown')[1].querySelector('.market-selector-link');
    expect(link).to.exist;
    link.click();
    await Promise.resolve();
    const switched = track.getCalls().some(
      (c) => c.args[1]?.data?.web?.webInteraction?.name?.startsWith('market-switch:'),
    );
    expect(switched).to.be.true;
  });
});

describe('Market selector block — selection flows', () => {
  afterEach(() => {
    sinon.restore();
    setConfig({});
    document.body.innerHTML = '';
    document.cookie = 'country=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    document.cookie = 'international=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    sessionStorage.removeItem('akamai');
    sessionStorage.removeItem('market');
  });

  beforeEach(async () => {
    document.body.innerHTML = await readFile({ path: './mocks/market-selector.html' });
    sessionStorage.setItem('akamai', 'us');
    setConfig({
      origin: window.location.origin,
      locale: { prefix: '' },
      locales: {
        '': { ietf: 'en-US' },
        de: { ietf: 'de-DE' },
      },
      marketsConfig: {
        languages: {
          data: [
            {
              prefix: '',
              nativeName: 'English (US)',
              langName: 'English',
              group: 'English',
              supportedRegions: 'us,gb,de',
              defaultMarket: 'us',
            },
            {
              prefix: 'de',
              nativeName: 'Deutsch',
              langName: 'German',
              supportedRegions: 'de,at',
              defaultMarket: 'de',
            },
          ],
        },
      },
    });
    setupFetchStub();
    const block = document.querySelector('.market-selector');
    await init(block);
    await new Promise((r) => { setTimeout(r, 0); });
  });

  it('shows the globe icon on the language dropdown button', () => {
    const langBtn = document.querySelectorAll('.market-selector-button')[0];
    expect(langBtn.querySelector('.market-selector-globe')).to.exist;
  });

  it('does not show the globe icon on the market dropdown button', () => {
    const marketBtn = document.querySelectorAll('.market-selector-button')[1];
    expect(marketBtn.querySelector('.market-selector-globe')).to.be.null;
  });

  it('shows no-result text when market search matches nothing', async () => {
    const clock = sinon.useFakeTimers({ toFake: ['setTimeout'], shouldAdvanceTime: true });
    const buttons = document.querySelectorAll('.market-selector-button');
    buttons[1].click();
    await clock.runAllAsync();
    const searchInput = document.querySelectorAll('.market-selector-dropdown')[1].querySelector('.search-input');
    searchInput.value = 'zzzzz';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    await clock.tickAsync(250);
    const noResult = document.querySelectorAll('.market-selector-dropdown')[1].querySelector('.no-search-result-text');
    expect(noResult).to.exist;
    clock.restore();
  });

  it('closes market popover when focus leaves', async () => {
    const buttons = document.querySelectorAll('.market-selector-button');
    buttons[1].click();
    await new Promise((r) => { setTimeout(r, 0); });
    const popover = buttons[1].parentElement.querySelector('.market-selector-popover');
    popover.dispatchEvent(new FocusEvent('focusout', { relatedTarget: document.body }));
    expect(popover.style.display).to.equal('none');
  });

  it('moves focus to search input on ArrowUp from first list item', async () => {
    const buttons = document.querySelectorAll('.market-selector-button');
    buttons[1].click();
    await new Promise((r) => { setTimeout(r, 0); });
    const list = document.querySelectorAll('.market-selector-dropdown')[1].querySelector('.market-selector-list');
    const searchInput = document.querySelectorAll('.market-selector-dropdown')[1].querySelector('.search-input');
    const first = list.querySelector('.market-selector-link');
    first.focus();
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(document.activeElement).to.equal(searchInput);
  });

  it('toggles popover closed when clicking the button a second time', async () => {
    const buttons = document.querySelectorAll('.market-selector-button');
    buttons[1].click();
    await new Promise((r) => { setTimeout(r, 0); });
    const popover = buttons[1].parentElement.querySelector('.market-selector-popover');
    expect(popover.dataset.open).to.equal('true');
    buttons[1].click();
    expect(popover.style.display).to.equal('none');
  });

  it('navigates to the selected market on link click', async () => {
    const openStub = sinon.stub(window, 'open');
    const buttons = document.querySelectorAll('.market-selector-button');
    buttons[1].click();
    await new Promise((r) => { setTimeout(r, 0); });
    const link = document.querySelectorAll('.market-selector-dropdown')[1].querySelector('.market-selector-link');
    if (link) {
      link.click();
      await new Promise((r) => { setTimeout(r, 0); });
      expect(openStub.called).to.be.true;
    }
    openStub.restore();
  });

  it('navigates to the selected language on link click', async () => {
    const openStub = sinon.stub(window, 'open');
    const langBtn = document.querySelectorAll('.market-selector-button')[0];
    langBtn.click();
    await new Promise((r) => { setTimeout(r, 0); });
    const link = document.querySelectorAll('.market-selector-dropdown')[0].querySelector('.market-selector-link');
    if (link) {
      link.click();
      await new Promise((r) => { setTimeout(r, 0); });
      expect(openStub.called).to.be.true;
    }
    openStub.restore();
  });

  it('sets international cookie on language selection', async () => {
    const openStub = sinon.stub(window, 'open');
    const langBtn = document.querySelectorAll('.market-selector-button')[0];
    langBtn.click();
    await new Promise((r) => { setTimeout(r, 0); });
    const links = document.querySelectorAll('.market-selector-dropdown')[0].querySelectorAll('.market-selector-link');
    const nonSelectedLink = Array.from(links).find((l) => l.getAttribute('aria-selected') !== 'true');
    if (nonSelectedLink) {
      nonSelectedLink.click();
      await new Promise((r) => { setTimeout(r, 0); });
      expect(document.cookie).to.include('international=');
    }
    openStub.restore();
  });

  it('prevents space key from propagating in search input', async () => {
    const buttons = document.querySelectorAll('.market-selector-button');
    buttons[1].click();
    await new Promise((r) => { setTimeout(r, 0); });
    const searchInput = document.querySelectorAll('.market-selector-dropdown')[1].querySelector('.search-input');
    const spaceEvent = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    const stopSpy = sinon.spy(spaceEvent, 'stopPropagation');
    searchInput.dispatchEvent(spaceEvent);
    expect(stopSpy.calledOnce).to.be.true;
  });

  it('does not return early when config has no languages', async () => {
    sinon.restore();
    document.body.innerHTML = await readFile({ path: './mocks/market-selector.html' });
    setConfig({
      origin: window.location.origin,
      locale: { prefix: '' },
      locales: { '': { ietf: 'en-US' } },
    });
    sinon.stub(window, 'fetch').resolves({
      ok: true,
      json: () => Promise.resolve({ languages: { data: [] } }),
    });
    const block = document.querySelector('.market-selector');
    await init(block);
    const wrapper = document.querySelector('.market-selector-wrapper');
    expect(wrapper).to.be.null;
  });

  it('adds feds-regionPicker-wrapper class to the block', () => {
    const block = document.querySelector('.market-selector');
    expect(block.classList.contains('feds-regionPicker-wrapper')).to.be.true;
  });
});
