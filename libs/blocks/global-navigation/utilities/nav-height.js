import { isC2GnavOnC1Host } from '../../../utils/utils.js';
import { getGnavHeight as getC1GnavHeight } from './utilities.js';

const noChanges = () => () => {};

// eslint-disable-next-line import/prefer-default-export
export async function loadNavHeight() {
  if (!isC2GnavOnC1Host()) return { getGnavHeight: getC1GnavHeight, onGnavHeightChange: noChanges };
  const { getGnavHeight, onGnavHeightChange } = await import('../../../c2/blocks/global-navigation/global-navigation.js');
  return { getGnavHeight, onGnavHeightChange };
}
