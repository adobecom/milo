import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyChanges, classifyPage, compareMetric, confirmVerdict, measurementEntries,
  measurementJobs, needsMartech, overallStatus, pageUrl, validateDemoUrl,
} from '../core.js';

const origin = 'https://www.adobe.com';
const changed = '/libs/utils/utils.js';
const page = { origin, changedPaths: [changed] };
const discovery = (...paths) => ({
  ok: true,
  libs: paths.map((path) => new URL(path, origin).href),
});
const pairs = (differences) => differences.map((delta) => ({
  a: { metrics: { lcp: 1000 } },
  b: { metrics: { lcp: 1000 + delta } },
}));
const metric = { gate: true, relative: 0.1, absolute: 0 };
const verdict = (status, regressed = [], clsComplete = true) => ({
  status,
  regressed,
  metrics: {
    lcp: { gate: true, complete: true },
    cls: { gate: true, complete: clsComplete },
  },
});
const plan = { status: 'measure', changed: [changed], pages: [], sources: { unsupported: [], deleted: [] } };
const measured = { status: 'pass', gate: true, served: [changed] };

test('classifyPage distinguishes failed discovery, absent Milo and unaffected pages', () => {
  assert.equal(classifyPage({ ...page }).status, 'error');
  const failed = classifyPage({ ...page, discovery: { ok: false, error: 'Navigation failed' } });
  assert.equal(failed.status, 'error');
  assert.match(failed.reason, /Navigation failed/);
  assert.equal(classifyPage({ ...page, discovery: discovery() }).status, 'error');
  assert.deepEqual(classifyPage({ ...page, discovery: discovery('/libs/utils/other.js') }), { status: 'unaffected', hits: [] });
});

test('classifyPage rejects Milo or changed files loaded from another origin', () => {
  [
    discovery(`https://other.adobe.com${changed}`),
    discovery('/libs/utils/other.js', `https://other.adobe.com${changed}`),
  ].forEach((found) => {
    const result = classifyPage({ ...page, discovery: found });
    assert.equal(result.status, 'error');
    assert.match(result.reason, /another host|not from/);
  });
});

test('classifyPage matches same-origin source paths independently of queries and duplicates', () => {
  assert.deepEqual(classifyPage({ ...page, discovery: discovery(`${changed}?cache=1`, `${changed}#duplicate`) }), { status: 'measure', hits: [changed] });
});

test('classifyPage reports unsupported-only hits but retains measurable mixed changes', () => {
  const image = '/libs/image.png';
  const found = discovery(changed, image);
  assert.equal(classifyPage({ ...page, changedPaths: [image], discovery: found, unsupported: [image] }).status, 'error');
  assert.deepEqual(classifyPage({ ...page, changedPaths: [changed, image], discovery: found, unsupported: [image] }), { status: 'measure', hits: [changed, image] });
});

test('classifyChanges excludes docs/tests while retaining renamed runtime sources', () => {
  const result = classifyChanges([
    { status: 'M', path: 'libs/README.md' },
    { status: 'M', path: 'libs/utils/example.spec.mjs' },
    { status: 'A', path: 'libs/__tests__/example.js' },
    { status: 'R100', path: 'docs/old.js', previousPath: 'libs/utils/old.js' },
    { status: 'M', path: 'libs/blocks/hero/hero.js' },
  ]);
  assert.deepEqual(result.files, ['libs/utils/old.js', 'libs/blocks/hero/hero.js']);
  assert.deepEqual(result.paths, ['/libs/utils/old.js', '/libs/blocks/hero/hero.js']);
});

test('measurement selection prioritizes demos, caps URLs and keeps both affected devices', () => {
  const pages = Array.from({ length: 5 }, (_, index) => ['mobile', 'desktop'].map((device) => ({
    id: `page-${index}-${device}`,
    label: `Page ${index}`,
    url: `${origin}/${index}`,
    device,
    kind: 'mvp',
    status: 'measure',
    hits: [changed],
  }))).flat();
  const demos = pages.filter(({ url }) => url === `${origin}/4`).map((entry) => ({ ...entry, id: `demo-${entry.device}`, kind: 'demo' }));
  const selected = measurementEntries([...pages, ...demos], [], 3);
  assert.deepEqual([...new Set(selected.map(({ url }) => url))], [
    `${origin}/4`, `${origin}/0`, `${origin}/1`,
  ]);
  assert.equal(selected.length, 6);
  assert.equal(new Set(selected.map(({ url, device }) => `${url}:${device}`)).size, 6);
  assert.equal(measurementJobs(selected, 3).length, 18);
});

test('Martech-related changes remove both suppression parameters from measured URLs', () => {
  [
    'libs/martech/martech.js', 'libs/mep/mep.js', 'libs/features/mep/target.js',
    'libs/features/personalization/pzn.js', 'libs/blocks/martech-metadata/martech-metadata.js',
    'libs/c2/blocks/martech-metadata/martech-metadata.js',
  ].forEach((path) => assert.equal(needsMartech([path]), true, path));
  assert.equal(needsMartech(['libs/blocks/hero/hero.js']), false);
  const { url } = validateDemoUrl(`${origin}/?martech=off&marketingtech=off&other=1`);
  assert.equal(pageUrl(url, { martechOff: false }), `${origin}/?other=1`);
  assert.equal(pageUrl(`${origin}/?martech=off&marketingtech=off`, { martechOff: false }), `${origin}/`);
  assert.equal(new URL(pageUrl(url)).searchParams.get('martech'), 'off');
});

test('a regression requires an effect strictly above the larger relative/absolute limit', () => {
  const atLimit = compareMetric(pairs(Array(7).fill(100)), 'lcp', metric, 0.05, 7);
  assert.equal(atLimit.significant, true);
  assert.equal(atLimit.exceeds, false);
  assert.equal(atLimit.regression, false);
  const above = compareMetric(pairs(Array(7).fill(200)), 'lcp', metric, 0.05, 7);
  assert.equal(above.delta, 200);
  assert.equal(above.limit, 100);
  assert.equal(above.regression, true);
  const absolute = compareMetric(pairs(Array(7).fill(400)), 'lcp', { ...metric, absolute: 500 }, 0.05, 7);
  assert.equal(absolute.limit, 500);
  assert.equal(absolute.regression, false);
});

test('a large robust shift is not a regression without statistical significance', () => {
  const result = compareMetric(pairs([200, 200, 200, 200, 200, 200, -200]), 'lcp', metric, 0.05, 7);
  assert.equal(result.delta, 200);
  assert.equal(result.p, 1 / 16);
  assert.equal(result.exceeds, true);
  assert.equal(result.complete, true);
  assert.equal(result.regression, false);
});

test('sample completeness counts finite pairs, while zero differences remain usable', () => {
  const incomplete = compareMetric(pairs([200, 200, 200, 200, 200, 200, NaN, Infinity]), 'lcp', metric, 0.05, 7);
  assert.equal(incomplete.pairs, 6);
  assert.equal(incomplete.significant, true);
  assert.equal(incomplete.complete, false);
  assert.equal(incomplete.regression, false);
  const unchanged = compareMetric(pairs(Array(7).fill(0)), 'lcp', metric, 0.05, 7);
  assert.equal(unchanged.pairs, 7);
  assert.equal(unchanged.n, 0);
  assert.equal(unchanged.complete, true);
  assert.equal(unchanged.regression, false);
});

test('confirmation fails only for the same metric in both independent rounds', () => {
  const first = verdict('fail', ['lcp']);
  const confirmed = confirmVerdict(first, verdict('fail', ['lcp', 'cls']));
  assert.equal(confirmed.status, 'fail');
  assert.deepEqual(confirmed.regressed, ['lcp']);
  const cleared = confirmVerdict(first, verdict('fail', ['cls']));
  assert.equal(cleared.status, 'pass');
  assert.deepEqual(cleared.unconfirmed, ['lcp']);
  assert.deepEqual(cleared.regressed, []);
});

test('missing confirmation or an inconclusive second round cannot become a pass', () => {
  const first = verdict('fail', ['lcp']);
  assert.equal(confirmVerdict(first).status, 'inconclusive');
  const result = confirmVerdict(first, { ...verdict('inconclusive'), reason: 'Missing usable CLS pairs' });
  assert.equal(result.status, 'inconclusive');
  assert.match(result.reason, /confirmation run/);
});

test('incomplete CLS in either round stays inconclusive when LCP clears', () => {
  [
    [verdict('fail', ['lcp'], false), verdict('pass')],
    [verdict('fail', ['lcp']), verdict('pass', [], false)],
  ].forEach(([first, second]) => {
    const result = confirmVerdict(first, second);
    assert.equal(result.status, 'inconclusive');
    assert.match(result.reason, /CLS/);
  });
});

test('an independently confirmed regression still fails when another metric is incomplete', () => {
  assert.equal(confirmVerdict(
    verdict('fail', ['lcp'], false),
    verdict('fail', ['lcp'], false),
  ).status, 'fail');
});

test('overallStatus separates measured passes, skipped work and missing demos', () => {
  assert.equal(overallStatus(plan, [measured]), 'pass');
  assert.equal(overallStatus({ ...plan, status: 'skip', changed: [] }, []), 'skipped');
  assert.equal(overallStatus({ ...plan, policy: 'Add a Demo URL' }, []), 'demo-needed');
});

test('overallStatus keeps discovery errors, unmeasurable files and uncovered changes inconclusive', () => {
  [
    { ...plan, status: 'error' },
    { ...plan, pages: [{ status: 'error' }] },
    { ...plan, sources: { ...plan.sources, unsupported: ['libs/utils/utils.js'] } },
    { ...plan, sources: { ...plan.sources, deleted: ['libs/utils/utils.js'] } },
  ].forEach((value) => assert.equal(overallStatus(value, [measured]), 'inconclusive'));
  assert.equal(overallStatus(plan, []), 'inconclusive');
  assert.equal(overallStatus(plan, [{ ...measured, gate: false }]), 'inconclusive');
  assert.equal(overallStatus(plan, [{ ...measured, status: 'inconclusive' }]), 'inconclusive');
});

test('a confirmed regression takes precedence over other incomplete coverage and demo requests', () => {
  assert.equal(overallStatus({ ...plan, policy: 'Add a Demo URL', pages: [{ status: 'error' }] }, [{ ...measured, status: 'fail' }]), 'fail');
});
