import { isC2GnavOnC1Host } from '../../../utils/utils.js';

const noChanges = () => () => {};

// eslint-disable-next-line import/prefer-default-export
export async function loadNavHeight() {
  try {
    if (!isC2GnavOnC1Host()) {
      const { getGnavHeight } = await import('./utilities.js');
      return { getGnavHeight, onGnavHeightChange: noChanges };
    }
    const { getGnavHeight, onGnavHeightChange } = await import('../../../c2/blocks/global-navigation/global-navigation.js');
    return { getGnavHeight, onGnavHeightChange };
  } catch (e) {
    window.lana?.log(`Failed to load the nav height: ${e}`, { tags: 'nav-height', severity: 'error' });
    return {
      getGnavHeight: () => document.querySelector('header')?.offsetHeight ?? 0,
      onGnavHeightChange: noChanges,
    };
  }
}
