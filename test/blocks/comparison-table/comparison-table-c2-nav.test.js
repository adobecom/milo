import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import { setConfig } from '../../../libs/utils/utils.js';
import { waitFor } from '../../helpers/waitfor.js';
import init from '../../../libs/blocks/comparison-table/comparison-table.js';

setConfig({});

describe('Comparison table on a C1 page with the C2 nav', () => {
  let originalError;
  before(() => {
    originalError = window.onerror;
    // The block's equal-height ResizeObserver can trip this benign browser error.
    window.onerror = (msg) => msg.includes('ResizeObserver loop completed') || originalError?.(msg);
  });
  after(() => { window.onerror = originalError; });

  it('sticks the header below the C2 nav stack and follows its height changes', async () => {
    await setViewport({ width: 1200, height: 1500 });
    const root = document.documentElement.style;
    const meta = Object.assign(document.createElement('meta'), { name: 'gnav-foundation', content: 'c2' });
    document.head.append(meta);
    // Nav, local nav and pinned promo together.
    root.setProperty('--c2-gnav-offset', '196px');
    document.body.innerHTML = await readFile({ path: './mocks/body.html' });
    document.body.prepend(Object.assign(document.createElement('header'), { className: 'global-navigation c2-gnav-c1-host' }));
    document.body.append(Object.assign(document.createElement('div'), { style: 'height: 4000px' }));
    const style = document.createElement('style');
    style.textContent = await readFile({ path: '../../../libs/blocks/comparison-table/comparison-table.css' });
    document.head.append(style);
    try {
      const el = document.querySelector('.comparison-table');
      init(el);
      const headerContent = el.querySelector('.header-content');
      const dummy = el.querySelector('.header-content-dummy');
      window.scrollTo(0, dummy.getBoundingClientRect().top + window.scrollY - 100);
      await waitFor(() => headerContent.classList.contains('sticky'));
      await waitFor(() => headerContent.style.top === '196px');

      root.setProperty('--c2-gnav-offset', '124px');
      // Any <body> child change makes the nav re-check its height.
      document.body.append(document.createElement('div'));
      await waitFor(() => headerContent.style.top === '124px');
      expect(headerContent.style.top).to.equal('124px');
    } finally {
      window.scrollTo(0, 0);
      meta.remove();
      style.remove();
      root.removeProperty('--c2-gnav-offset');
      document.body.innerHTML = '';
    }
  });
});
