import { isC2GnavOnC1Host } from '../../../utils/utils.js';
import { getGnavHeight as getC1GnavHeight } from './utilities.js';

const noChanges = () => () => {};

// C1 blocks on pages that use the C2 nav read its height API (which includes the
// sticky promo); C1-nav pages keep the C1 measurement.
// eslint-disable-next-line import/prefer-default-export
export async function loadNavHeight() {
  if (!isC2GnavOnC1Host()) return { getGnavHeight: getC1GnavHeight, onGnavHeightChange: noChanges };
  const { getGnavHeight, onGnavHeightChange } = await import('../../../c2/blocks/global-navigation/global-navigation.js');
  return { getGnavHeight, onGnavHeightChange };
}
