import { readFile, setViewport } from '@web/test-runner-commands';
import { expect } from '@esm-bundle/chai';
import { setConfig } from '../../../libs/utils/utils.js';
import { waitFor } from '../../helpers/waitfor.js';

document.head.append(Object.assign(document.createElement('meta'), { name: 'gnav-foundation', content: 'c2' }));
document.documentElement.style.setProperty('--c2-global-height-nav', '124px');
document.body.innerHTML = `<header class="global-navigation c2-gnav-c1-host"></header>${await readFile({ path: './mocks/body.html' })}`;
setConfig({ locales: { '': { ietf: 'en-US', tk: 'hah7vzn.css' } }, contentRoot: '/test/blocks/table/mocks' });
const { default: init } = await import('../../../libs/blocks/table/table.js');

describe('sticky table under the C2 nav', () => {
  it('pins the highlight row below the nav and follows nav height changes', async () => {
    await setViewport({ width: 1280, height: 800 });
    const table = document.querySelector('.table.highlight.sticky');
    init(table);
    const rowTop = () => table.querySelector('.row-highlight')?.style.top;
    await waitFor(() => rowTop() === '124px');
    document.documentElement.style.setProperty('--c2-global-height-nav', '196px');
    document.querySelector('header').classList.add('promo-pinned');
    await waitFor(() => rowTop() === '196px');
    expect(rowTop()).to.equal('196px');
  });

  it('stops following nav height changes once the table is removed', async () => {
    const { onGnavHeightChange } = await import('../../../libs/c2/blocks/global-navigation/global-navigation.js');
    const table = document.querySelector('.table.highlight.sticky');
    const row = table.querySelector('.row-highlight');
    table.remove();
    const heights = [];
    const unsubscribe = onGnavHeightChange((height) => heights.push(height));
    try {
      document.documentElement.style.setProperty('--c2-global-height-nav', '300px');
      document.querySelector('header').classList.remove('promo-pinned');
      await waitFor(() => heights.includes(300));
      expect(row.style.top).to.equal('196px');
    } finally {
      unsubscribe();
    }
  });
});
