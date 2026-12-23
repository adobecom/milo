import { getConfig } from '../../../utils/utils.js';
import { findFragments } from './content.js';
import { SEVERITY, STATUS } from './constants.js';

const CHECKS = {
  naming: { id: 'taxonomy-naming', title: 'Page naming' },
  temporary: { id: 'taxonomy-temporary-folder', title: 'Test or temporary folders' },
  fragments: { id: 'taxonomy-fragment-placement', title: 'Fragment placement' },
};

// Match leading test/tmp/temp only when standalone, followed by a number, or paired with a
// scratch suffix (-page/-copy/-draft/-sandbox), plus trailing -test/-tmp/-temp, embedded
// test+digit, or form-test. Dropping bare "test-"/"testing-" avoids flagging real pages such
// as "test-optimize-forms" and "testing-ai-models-for-hallucinations-and-bias".
const TEMP_WORDS = /^(test|tmp|temp)(\d+(-|$)|-\d|$)|-(test|tmp|temp)\d*$|(^|-)test(\d+(-|$)|\d*-\d)|(^|-)(test|tmp|temp)-(page|copy|draft|sandbox)(-|$)|(^|-)form-test(-|$)/;
const isTempSegment = (segment) => TEMP_WORDS.test(segment.toLowerCase());
const isTempFragmentSegment = (segment) => segment.toLowerCase() === 'drafts' || isTempSegment(segment);
const VALID_SEGMENT = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const count = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;

const result = (key, status, description, details = {}) => (
  { ...CHECKS[key], status, severity: SEVERITY.WARNING, description, details });

const safeDecode = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const SPECIAL_PREFIXES = ['langstore', 'target-preview'];
const FOLDER_PATH = /(?:\/|\/index(?:\.(?:plain\.)?html)?)$/;

// Pages and fragments can come from any locale (MEP, lingo), so drop a leading locale key.
export function toSegments(pathname = '', localeKeys = []) {
  const segments = safeDecode(pathname).replace(/\.(plain\.)?html$/, '').split('/').filter(Boolean);
  if (SPECIAL_PREFIXES.includes(segments[0])) {
    segments.splice(0, 2);
  } else if (localeKeys.includes(segments[0])) {
    segments.shift();
  }
  if (segments[segments.length - 1] === 'index') segments.pop();
  return segments;
}

const slugify = (value) => value
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '');

const getSegmentIssues = (segment) => {
  const issues = [
    /[A-Z]/.test(segment) && 'uppercase letters',
    /\s/.test(segment) && 'spaces',
    segment.includes('_') && 'underscores',
    /[^A-Za-z0-9\s_-]/.test(segment) && 'special characters',
  ].filter(Boolean);
  if (!issues.length && !VALID_SEGMENT.test(segment)) issues.push('extra hyphens');
  return issues;
};

const getNamingIssues = (segments = []) => segments
  .map((segment) => ({ segment, reasons: getSegmentIssues(segment) }))
  .filter(({ reasons }) => reasons.length)
  .map((item) => ({ ...item, suggestion: slugify(item.segment) }));

export function checkNaming(segments = []) {
  const items = getNamingIssues(segments);
  if (!items.length) {
    return result('naming', STATUS.PASS, 'Path uses lowercase words separated by hyphens.', { items });
  }
  return result('naming', STATUS.FAIL, `${count(items.length, 'path segment')} not following the naming rules.`, { items });
}

export function checkTemporaryFolders(segments = [], fragments = [], localeKeys = []) {
  const pageItems = segments.filter(isTempSegment);
  const fragmentItems = fragments
    .map(({ path, pathname }) => ({
      path,
      reasons: toSegments(pathname, localeKeys).filter(isTempFragmentSegment),
    }))
    .filter(({ reasons }) => reasons.length);
  const items = [...pageItems, ...fragmentItems];
  if (!items.length) {
    return result('temporary', STATUS.PASS, 'No test or temporary folders in the page or fragments.', { items });
  }
  const description = pageItems.length && !fragmentItems.length
    ? 'Path looks like a test or temporary page.'
    : 'Test or temporary folder found in page or fragment path.';
  return result('temporary', STATUS.FAIL, description, { items });
}

// `path` is what the panel shows (it keeps another site's origin), `pathname` is what gets checked.
export function checkFragmentPlacement(fragments = [], localeKeys = []) {
  const items = fragments
    .map(({ path, pathname }) => {
      const segments = toSegments(pathname, localeKeys);
      // A trailing slash or index page means every remaining segment is a folder.
      const folders = FOLDER_PATH.test(pathname) ? segments : segments.slice(0, -1);
      const reasons = [!folders.includes('fragments') && 'not in a fragments folder'].filter(Boolean);
      const naming = getNamingIssues(segments);
      return naming.length ? { path, reasons, naming } : { path, reasons };
    })
    .filter(({ reasons, naming }) => reasons.length || naming?.length);
  if (!items.length) {
    const description = fragments.length
      ? 'Fragments are stored in a fragments folder.'
      : 'No fragments on this page.';
    return result('fragments', STATUS.PASS, description, { items });
  }
  return result('fragments', STATUS.FAIL, `${count(items.length, 'fragment')} outside a fragments folder or not following the naming rules.`, { items });
}

export function runChecks({ area = document, pathname = window.location.pathname } = {}) {
  const { locales, languages } = getConfig();
  const localeKeys = [
    ...Object.keys(locales ?? {}),
    ...Object.keys(languages ?? {}),
  ].filter(Boolean);
  const segments = toSegments(pathname, localeKeys);
  // Drafts are scratch space by design, so warnings there are noise.
  if (segments.includes('drafts')) {
    return Object.keys(CHECKS).map((key) => result(key, STATUS.EMPTY, 'Draft page, taxonomy checks skipped.'));
  }
  const fragments = findFragments(area).map(({ path, url }) => ({ path, pathname: url.pathname }));
  return [
    checkNaming(segments),
    checkTemporaryFolders(segments, fragments, localeKeys),
    checkFragmentPlacement(fragments, localeKeys),
  ];
}
