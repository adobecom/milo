import { hodgesLehmann, median, wilcoxonGreater } from './stats.js';

export const REPORT_MARKER = '<!-- milo-performance-report -->';
export const COMMENT_MAX_BYTES = 60000;

const MILO_HOST = 'main--milo--adobecom.aem.live';

export function parseDemoUrls(body = '') {
  const label = /^\s*(?:[-*]\s*)?(?:\*\*)?(?:perf(?:ormance)?\s+)?demo(?:\s+(?:url|page))?\s*(?:\*\*)?\s*:/i;
  const urls = [];
  (body || '').split(/\r?\n/).forEach((line) => {
    // Lines still holding the template's <site>/<page> placeholders are ignored.
    if (!label.test(line) || /<[\w-]+>/.test(line)) return;
    const match = line.match(/https?:\/\/[^\s<>()[\]"'`]+/i);
    if (match) urls.push(match[0].replace(/[.,;:!?*]+$/, ''));
  });
  return [...new Set(urls)];
}

// perf-tools measures production pages and main--milo--adobecom.aem.live, whose /libs/ it can
// swap. Drafts and other aem.live sites load Milo from another host (or cannot be measured), and
// stage hosts run other code.
export function validateDemoUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return { error: 'not a valid URL' };
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || url.username || url.password || url.port) {
    return { error: 'use an https URL without credentials or a port' };
  }
  if (/\.(aem|hlx)\.page$/.test(host)) {
    return { error: 'drafts (.aem.page) cannot be measured; publish the page (Milo /drafts is fine) and use its https://main--milo--adobecom.aem.live URL, or use a production URL' };
  }
  if (host !== MILO_HOST && (/\.(aem|hlx)\.live$/.test(host) || /(^|\.)stage\.adobe\.com$/.test(host))) {
    return { error: 'this host loads Milo from another host, so the change cannot be swapped in; use the production URL of the page' };
  }
  if (host !== MILO_HOST && !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.adobe\.com$/.test(host)) {
    return { error: `use a production *.adobe.com page or a https://${MILO_HOST} page` };
  }
  ['milolibs', 'martech', 'marketingtech'].forEach((param) => url.searchParams.delete(param));
  url.hash = '';
  return { url: url.toString() };
}

export function pageUrl(url, { martechOff = true } = {}) {
  const page = new URL(url);
  if (martechOff) page.searchParams.set('martech', 'off');
  else ['martech', 'marketingtech'].forEach((param) => page.searchParams.delete(param));
  return page.toString();
}

export function isRuntimePath(path = '') {
  return path.startsWith('libs/')
    && !/\.md$/i.test(path)
    && !/(^|\/)(test|tests|__tests__)\//i.test(path)
    && !/\.(test|spec)\.[cm]?js$/i.test(path);
}

export function needsMartech(paths) {
  return paths.some((path) => /^\/?libs\/(?:martech\/|mep\/|features\/(?:mep|personalization)\/|(?:c2\/)?blocks\/martech-metadata\/)/.test(path));
}

// Parses `git diff --name-status -M` output.
export function parseNameStatus(output = '') {
  return output.split('\n').filter(Boolean).map((line) => {
    const [status, first, second] = line.split('\t');
    return second
      ? { status: status[0], path: second, previousPath: first }
      : { status: status[0], path: first };
  });
}

export function classifyChanges(entries, { blockExistedAtBase = () => true } = {}) {
  const runtime = entries.filter((entry) => isRuntimePath(entry.path)
    || (entry.previousPath && isRuntimePath(entry.previousPath)));
  const files = new Set();
  runtime.forEach((entry) => {
    [entry.path, entry.previousPath].filter((path) => path && isRuntimePath(path))
      .forEach((path) => files.add(path));
  });
  const paths = new Set([...files].map((path) => `/${path}`.toLowerCase()));
  const newBlocks = runtime
    .filter((entry) => entry.status === 'A')
    .map((entry) => entry.path.match(/^libs\/(?:c2\/)?blocks\/([^/]+)\/\1\.js$/))
    .filter((match) => match && !blockExistedAtBase(match[0].replace(/\/[^/]+$/, '')))
    .map((match) => match[1]);
  return { runtime, files: [...files], paths: [...paths], newBlocks: [...new Set(newBlocks)] };
}

export function libsPaths(urls = [], origin = null) {
  return [...new Set(urls.map((value) => {
    try {
      const url = new URL(value);
      if (origin && url.origin !== origin) return null;
      return url.pathname.startsWith('/libs/') ? url.pathname.toLowerCase() : null;
    } catch {
      return null;
    }
  }).filter(Boolean))];
}

// perf-ab swaps only text files (see TEXT_SOURCE in perf-tools lib/pagespeed/job.mjs).
export const TEXT_SOURCE = /\.(?:m?js|css|json|html|svg|txt)$/i;

/**
 * Decides which file versions perf-ab serves on each side. Production runs adobecom/milo main, so
 * files that differ between main and the merge base ("drift") are served at their merge-base
 * version on both sides; the files the pull request changes are served at the merge base (before)
 * and at the head (after). Paths are repository paths.
 */
export function planSources({ changed, drift = [], existsAtBase, existsAtHead }) {
  const before = {};
  const after = {};
  const unsupported = [];
  const deleted = [];
  const key = (path) => `/${path}`;
  drift.filter((path) => existsAtBase.has(path) && TEXT_SOURCE.test(path)).forEach((path) => {
    before[key(path)] = { rev: 'base', path };
    after[key(path)] = { rev: 'base', path };
  });
  const swapped = changed.filter((path) => {
    if (TEXT_SOURCE.test(path)) return true;
    unsupported.push(path);
    return false;
  });
  swapped.forEach((path) => {
    if (existsAtBase.has(path)) before[key(path)] = { rev: 'base', path };
    else delete before[key(path)];
    if (existsAtHead.has(path)) {
      after[key(path)] = { rev: 'head', path };
    } else {
      delete after[key(path)];
      deleted.push(path);
    }
  });
  return { before, after, changed: swapped.map(key), unsupported, deleted };
}

function originOf(value) {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/**
 * Decides whether a page needs measuring, from an unthrottled discovery load of the production
 * page. perf-ab can swap files only on the page's own host, so Milo must load from there.
 */
export function classifyPage({ discovery, origin, changedPaths, unsupported = [] }) {
  if (!discovery?.ok) return { status: 'error', reason: discovery?.error || 'the page could not be loaded', hits: [] };
  const libs = discovery.libs || [];
  const own = libsPaths(libs, origin);
  if (!own.length) {
    const other = libs.map(originOf).find((value) => value && value !== origin);
    return { status: 'error', reason: other ? `loads Milo from ${other}, not from ${origin}` : 'did not load Milo', hits: [] };
  }
  const anywhere = libsPaths(libs);
  const elsewhere = changedPaths.filter((path) => !own.includes(path) && anywhere.includes(path));
  if (elsewhere.length) return { status: 'error', reason: `loads ${elsewhere[0]} from another host`, hits: [] };
  const hits = changedPaths.filter((path) => own.includes(path));
  if (!hits.length) return { status: 'unaffected', hits };
  if (hits.every((path) => unsupported.includes(path))) {
    return { status: 'error', reason: `only loads changed files that cannot be swapped in (${hits.slice(0, 3).join(', ')})`, hits };
  }
  return { status: 'measure', hits };
}

export function measurementEntries(pages, newBlocks = [], maxPages = Infinity) {
  const blocks = newBlocks.map((name) => name.toLowerCase());
  const affected = pages.filter((page) => page.status === 'measure');
  // Keep the affected devices of a page together. Demos take priority over the catalog order.
  const prioritized = [
    ...affected.filter((page) => page.kind === 'demo'),
    ...affected.filter((page) => page.kind !== 'demo'),
  ];
  const urls = new Set(prioritized.map((page) => page.url));
  const selected = new Set([...urls].slice(0, maxPages));
  const used = new Set();
  return prioritized.filter(({ url, device }) => {
    const key = `${url}\n${device}`;
    if (!selected.has(url) || used.has(key)) return false;
    used.add(key);
    return true;
  }).map((page) => {
    const afterOnly = page.kind === 'demo' && page.hits.some((path) => blocks
      .some((name) => path.startsWith(`/libs/blocks/${name}/`) || path.startsWith(`/libs/c2/blocks/${name}/`)));
    return {
      id: page.id,
      label: page.label,
      kind: afterOnly ? 'after-only' : 'compare',
      gate: true,
      round: 1,
      url: page.url,
      device: page.device,
    };
  });
}

// The pairs of a page are split between parallel jobs (pair n runs in job (n - 1) % jobs).
export function measurementJobs(entries, jobs = 1) {
  return entries.flatMap((entry) => Array.from({ length: jobs }, (_, shard) => ({ ...entry, shard, shards: jobs, part: `${shard + 1}/${jobs}` })));
}

// Combines the parallel jobs of one page. The pairs of a job that failed or uploaded nothing
// count as failed pairs, so the page can still be evaluated when enough pairs remain.
export function combineJobs(entry, parts, config) {
  if (!parts?.length) return undefined;
  const shards = parts[0].shards || 1;
  const result = {
    id: entry.id,
    round: parts[0].round,
    kind: entry.kind,
    gate: entry.gate,
    url: entry.url,
    runs: [],
    served: [],
    diagnostics: [],
    warnings: [],
  };
  const errors = [];
  for (let shard = 0; shard < shards; shard += 1) {
    const part = parts.find((item) => (item.shard || 0) === shard);
    if (part && !part.error) {
      result.runs.push(...(part.runs || []));
      result.served = [...new Set([...result.served, ...(part.served || [])])];
      result.diagnostics.push(...(part.diagnostics || []));
      (part.warnings || [])
        .filter((warning) => !result.warnings.some((item) => item.kind === warning.kind))
        .forEach((warning) => result.warnings.push(warning));
    } else {
      const error = part?.error || 'no measurement was uploaded';
      errors.push(error);
      const variants = entry.kind === 'after-only' ? ['b'] : ['a', 'b'];
      for (let pair = shard; pair < config.pairs; pair += shards) {
        variants.forEach((variant) => result.runs.push({ variant, pair, shard, ok: false, error }));
      }
    }
  }
  if (errors.length === shards) result.error = [...new Set(errors)].join('; ');
  return result;
}

function benchmarkFloor(indexes, { benchmarkIndexRatio = 0, minBenchmarkIndex = 0 }) {
  const known = indexes.filter((value) => Number.isFinite(value) && value > 0);
  const reference = known.length ? median(known) : NaN;
  const relative = Number.isFinite(reference) ? reference * benchmarkIndexRatio : 0;
  return { reference, floor: Math.max(minBenchmarkIndex || 0, relative) };
}

// Runners differ in speed, so each job's loads are compared with that job's own median.
function jobFloors(runs, config) {
  const indexes = new Map();
  runs.forEach((run) => {
    const shard = run.shard || 0;
    indexes.set(shard, [...(indexes.get(shard) || []), run.benchmarkIndex]);
  });
  return new Map([...indexes]
    .map(([shard, values]) => [shard, benchmarkFloor(values, config).floor]));
}

function isSlow(run, floors) {
  return Number.isFinite(run.benchmarkIndex) && run.benchmarkIndex < floors.get(run.shard || 0);
}

// The most frequent reason among failed pairs or runs, appended to an inconclusive reason.
function failedReason(reasons) {
  if (!reasons.length) return '';
  const counts = new Map();
  reasons.forEach((reason) => counts.set(reason, (counts.get(reason) || 0) + 1));
  const [reason, count] = [...counts].sort((x, y) => y[1] - x[1])[0];
  return `; ${count} failed: ${reason}`;
}

// Pairs before/after runs and drops pairs measured while the runner was unusually slow.
export function selectPairs(runs, config = {}) {
  const pairs = new Map();
  runs.forEach((run) => pairs.set(run.pair, { ...pairs.get(run.pair), [run.variant]: run }));
  const complete = [];
  const incomplete = [];
  [...pairs.entries()].sort(([x], [y]) => x - y).forEach(([index, pair]) => {
    if (pair.a?.ok && pair.b?.ok) complete.push({ index, a: pair.a, b: pair.b });
    else incomplete.push({ index, reason: pair.a?.error || pair.b?.error || 'missing run' });
  });
  const { reference } = benchmarkFloor(
    complete.flatMap((pair) => [pair.a.benchmarkIndex, pair.b.benchmarkIndex]),
    config,
  );
  const floors = jobFloors(complete.flatMap((pair) => [pair.a, pair.b]), config);
  const valid = complete.filter((pair) => !isSlow(pair.a, floors) && !isSlow(pair.b, floors));
  const slow = complete.filter((pair) => !valid.includes(pair));
  return { valid, slow, incomplete, reference };
}

export function selectRuns(runs, config = {}) {
  const complete = runs.filter((run) => run.ok);
  const { reference } = benchmarkFloor(complete.map((run) => run.benchmarkIndex), config);
  const floors = jobFloors(complete, config);
  return {
    valid: complete.filter((run) => !isSlow(run, floors)),
    slow: complete.filter((run) => isSlow(run, floors)),
    incomplete: runs.filter((run) => !run.ok),
    reference,
  };
}

export function compareMetric(pairs, key, metric, alpha, minPairs = 1) {
  const usable = pairs.filter((pair) => Number.isFinite(pair.a.metrics?.[key])
    && Number.isFinite(pair.b.metrics?.[key]));
  const differences = usable.map((pair) => pair.b.metrics[key] - pair.a.metrics[key]);
  // Medians and the Hodges–Lehmann shift, so that one outlier load cannot hide or fake a change.
  const before = median(usable.map((pair) => pair.a.metrics[key]));
  const after = median(usable.map((pair) => pair.b.metrics[key]));
  const delta = hodgesLehmann(differences);
  const { p, n } = wilcoxonGreater(differences);
  const limit = Math.max((metric.relative || 0) * before, metric.absolute || 0);
  const exceeds = usable.length > 0 && delta > limit;
  const significant = p < alpha;
  const complete = usable.length >= minPairs;
  return {
    pairs: usable.length,
    complete,
    n,
    before,
    after,
    delta,
    relative: before > 0 ? delta / before : null,
    limit,
    p,
    exceeds,
    significant,
    regression: complete && exceeds && significant,
    gate: Boolean(metric.gate),
  };
}

function incompleteMetricReason(metrics, config, samples) {
  return Object.entries(metrics)
    .filter(([, metric]) => metric.gate && !metric.complete)
    .map(([key, metric]) => `${config.metrics[key]?.label || key.toUpperCase()}: only ${metric[samples]} usable ${samples} (need ${config.minPairs})`)
    .join('; ');
}

function evaluateAfterOnly(result, config) {
  const { valid, slow, incomplete, reference } = selectRuns(result.runs, config);
  const base = {
    id: result.id,
    kind: result.kind,
    gate: result.gate,
    warnings: result.warnings || [],
    served: result.served || [],
    diagnostics: result.diagnostics || [],
    discarded: slow.length,
    failedRuns: incomplete.length,
    benchmarkIndex: reference,
  };
  if (valid.length < config.minPairs) {
    const reason = `only ${valid.length} usable runs (need ${config.minPairs})${failedReason(incomplete.map((run) => run.error || 'missing run'))}`;
    return { ...base, status: 'inconclusive', reason, regressed: [] };
  }
  const metrics = {};
  Object.entries(config.greenBands).forEach(([key, band]) => {
    const values = valid.map((run) => run.metrics?.[key]).filter(Number.isFinite);
    const value = median(values);
    metrics[key] = {
      value,
      band: band.value,
      gate: Boolean(band.gate),
      exceeds: value > band.value,
      runs: values.length,
      complete: values.length >= config.minPairs,
    };
  });
  const regressed = Object.keys(metrics)
    .filter((key) => metrics[key].complete && metrics[key].exceeds && metrics[key].gate);
  const informational = Object.keys(metrics)
    .filter((key) => metrics[key].complete && metrics[key].exceeds && !metrics[key].gate);
  const reason = incompleteMetricReason(metrics, config, 'runs');
  let status = reason ? 'inconclusive' : 'pass';
  if (regressed.length) status = result.gate ? 'fail' : 'warn';
  return {
    ...base,
    status,
    reason: reason || undefined,
    regressed,
    informational,
    metrics,
    runs: valid.length,
  };
}

export function evaluateResult(result, config) {
  if (!result) return { status: 'inconclusive', reason: 'no measurement was uploaded', regressed: [] };
  const { id, kind, gate } = result;
  const base = {
    id,
    kind,
    gate,
    warnings: result.warnings || [],
    served: result.served || [],
    diagnostics: result.diagnostics || [],
  };
  if (result.error) return { ...base, status: 'inconclusive', reason: result.error, regressed: [] };
  if (result.kind === 'after-only') return evaluateAfterOnly(result, config);
  const { valid, slow, incomplete, reference } = selectPairs(result.runs, config);
  Object.assign(base, {
    discarded: slow.length,
    failedPairs: incomplete.length,
    benchmarkIndex: reference,
  });
  if (valid.length < config.minPairs) {
    const reason = `only ${valid.length} usable pairs (need ${config.minPairs})${failedReason(incomplete.map((pair) => pair.reason))}`;
    return { ...base, status: 'inconclusive', reason, regressed: [] };
  }
  const metrics = {};
  Object.entries(config.metrics).forEach(([key, metric]) => {
    metrics[key] = compareMetric(valid, key, metric, config.alpha, config.minPairs);
  });
  const regressed = Object.keys(metrics)
    .filter((key) => metrics[key].regression && metrics[key].gate);
  const informational = Object.keys(metrics)
    .filter((key) => metrics[key].regression && !metrics[key].gate);
  const reason = incompleteMetricReason(metrics, config, 'pairs');
  let status = reason ? 'inconclusive' : 'pass';
  if (regressed.length) status = result.gate ? 'fail' : 'warn';
  return {
    ...base,
    status,
    reason: reason || undefined,
    regressed,
    informational,
    metrics,
    pairs: valid.length,
  };
}

// A page fails only when the same metric regresses in the first run and in the re-run.
export function confirmVerdict(first, second) {
  if (first.status !== 'fail') return { ...first, first };
  if (!second) return { ...first, status: 'inconclusive', reason: 'the confirmation run did not finish', first };
  const confirmed = first.regressed.filter((key) => second.regressed?.includes(key));
  if (confirmed.length) return { ...second, status: 'fail', regressed: confirmed, first, second };
  if (second.status === 'inconclusive') {
    return { ...second, status: 'inconclusive', reason: `confirmation run: ${second.reason}`, first, second };
  }
  const missingMetrics = ({ metrics }) => Object.entries(metrics || {})
    .filter(([, metric]) => metric.gate && !metric.complete)
    .map(([key]) => key);
  const incomplete = [...new Set([first, second].flatMap(missingMetrics))];
  if (incomplete.length) {
    return {
      ...second,
      status: 'inconclusive',
      reason: `${incomplete.join(', ').toUpperCase()} could not be compared in both rounds`,
      first,
      second,
    };
  }
  return {
    ...second, status: 'pass', unconfirmed: first.regressed, regressed: [], first, second,
  };
}

export function measurementCoverage(plan, verdicts) {
  const normalize = (path) => `/${path.replace(/^\/+/, '')}`.toLowerCase();
  const unmeasurable = [...new Set([
    ...(plan.sources?.unsupported || []), ...(plan.sources?.deleted || []),
  ].map(normalize))];
  const requested = new Set(verdicts.filter((verdict) => verdict.gate !== false)
    .flatMap((verdict) => verdict.served || []).map(normalize));
  const uncovered = (plan.changed || [])
    .filter((path) => !unmeasurable.includes(path) && !requested.has(path));
  return { uncovered, unmeasurable };
}

export function overallStatus(plan, verdicts) {
  if (plan.status === 'error') return 'inconclusive';
  if (verdicts.some((verdict) => verdict.status === 'fail')) return 'fail';
  if (plan.policy) return 'demo-needed';
  const { uncovered, unmeasurable } = measurementCoverage(plan, verdicts);
  if (verdicts.some((verdict) => verdict.status === 'inconclusive')
    || plan.pages?.some((page) => page.status === 'error')
    || uncovered.length || unmeasurable.length) return 'inconclusive';
  if (plan.status === 'skip') return 'skipped';
  return 'pass';
}

const HEADLINES = {
  fail: '❌ Performance regression confirmed',
  pass: '✅ No performance regression detected on measured pages',
  'demo-needed': '⚠️ Demo URL needed for performance checks',
  inconclusive: '⚠️ Performance check inconclusive',
  skipped: '⏭️ Performance check skipped',
};

function formatValue(key, value) {
  if (!Number.isFinite(value)) return 'n/a';
  return key === 'cls' ? value.toFixed(4) : `${Math.round(value).toLocaleString('en-US')} ms`;
}

function formatDelta(key, metric) {
  if (!metric || !Number.isFinite(metric.delta)) return 'n/a';
  const sign = metric.delta >= 0 ? '+' : '−';
  if (key === 'cls') return `${sign}${Math.abs(metric.delta).toFixed(4)}`;
  const relative = Number.isFinite(metric.relative) ? ` (${sign}${Math.abs(metric.relative * 100).toFixed(2)}%)` : '';
  return `${sign}${Math.round(Math.abs(metric.delta)).toLocaleString('en-US')} ms${relative}`;
}

function formatP(p) {
  if (!Number.isFinite(p)) return 'n/a';
  return p < 0.001 ? '<0.001' : p.toFixed(3);
}

function describeVerdict(verdict, config) {
  const labels = (keys) => keys.map((key) => config.metrics[key]?.label || key.toUpperCase()).join(', ');
  const afterOnly = verdict.kind === 'after-only';
  const problem = afterOnly ? 'above the green band' : 'slower';
  if (verdict.status === 'fail') {
    return `❌ ${labels(verdict.regressed)} ${afterOnly ? 'above the green band' : 'regression'}, confirmed by re-run`;
  }
  if (verdict.status === 'inconclusive') return `⚠️ inconclusive: ${verdict.reason}`;
  if (verdict.unconfirmed?.length) return `✅ ${labels(verdict.unconfirmed)} ${problem}, but not reproduced on re-run`;
  if (verdict.status === 'warn') return `⚠️ ${labels(verdict.regressed)} ${problem} (reference only)`;
  if (verdict.informational?.length) return `✅ (${labels(verdict.informational)} ${problem}, informational)`;
  return '✅';
}

function pageLink(page) {
  return `[${page.label}](${page.url})`;
}

function compareRows(rows, config) {
  const lines = [
    '| Page | LCP before → after | LCP Δ | LCP p | CLS before → after | CLS Δ | TBT Δ | Result |',
    '|:--|--:|--:|--:|--:|--:|--:|:--|',
  ];
  let tbtMissing = false;
  rows.forEach(({ page, verdict }) => {
    const m = (verdict.first?.metrics ? verdict.first : verdict).metrics || {};
    const lcp = m.lcp ? `${formatValue('lcp', m.lcp.before)} → ${formatValue('lcp', m.lcp.after)}` : 'n/a';
    const cls = m.cls ? `${formatValue('cls', m.cls.before)} → ${formatValue('cls', m.cls.after)}` : 'n/a';
    const p = m.lcp ? formatP(m.lcp.p) : 'n/a';
    const tbt = formatDelta('tbt', m.tbt);
    tbtMissing ||= Boolean(m.lcp) && tbt === 'n/a';
    lines.push(`| ${pageLink(page)} | ${lcp} | ${formatDelta('lcp', m.lcp)} | ${p} | ${cls} | ${formatDelta('cls', m.cls)} | ${tbt} | ${describeVerdict(verdict, config)} |`);
  });
  if (tbtMissing) {
    lines.push('', 'ℹ️ TBT n/a: Lighthouse measures TBT up to Time to Interactive, which it could not find because the page was still busy when the load ended.');
  }
  return lines;
}

function afterOnlyRows(rows, config) {
  const keys = Object.keys(config.greenBands);
  const lines = [
    `| Page | ${keys.map((key) => `${config.metrics[key]?.label || key} median / band`).join(' | ')} | Result |`,
    `|:--|${keys.map(() => '--:').join('|')}|:--|`,
  ];
  rows.forEach(({ page, verdict }) => {
    const shown = verdict.first?.metrics ? verdict.first : verdict;
    const cells = keys.map((key) => {
      const metric = shown.metrics?.[key];
      return metric ? `${formatValue(key, metric.value)} / ${formatValue(key, metric.band)}` : 'n/a';
    });
    lines.push(`| ${pageLink(page)} | ${cells.join(' | ')} | ${describeVerdict(verdict, config)} |`);
  });
  return lines;
}

function methodLine(plan, config) {
  const { lcp, cls } = config.metrics;
  const sha = (value) => String(value || '').slice(0, 7) || 'n/a';
  return `<sub>[perf-tools](https://github.com/adobecom/perf-tools) on the live pages, ${config.devices.join(' and ')}, `
    + `${config.pairs} interleaved before/after pairs per page and device, split between ${config.jobsPerPage} parallel jobs. Before: merge base \`${sha(plan.mergeBase)}\` · `
    + `After: \`${sha(plan.headSha)}\` (Milo files that differ from production are swapped in on both sides). `
    + `A page fails when ${lcp.label} is more than ${Math.round(lcp.relative * 100)}% slower `
    + `(or CLS rises by more than ${cls.absolute}) and a one-sided Wilcoxon signed-rank test gives p < ${config.alpha}, `
    + 'both in the first run and in a re-run. Values are medians; Δ is the Hodges–Lehmann estimate '
    + 'of the paired differences, reducing the influence of isolated outlier loads. '
    + 'Limits use unrounded estimates. The p-value tests a positive shift, not whether the true '
    + 'shift exceeds the practical limit.</sub>';
}

const fileList = (paths, max = 5) => `${paths.slice(0, max).map((path) => `\`${path}\``).join(', ')}${paths.length > max ? ` and ${paths.length - max} more` : ''}`;

function codeSpan(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '|': '&#124;', '\\': '&#92;' };
  const text = value.replace(/[\r\n]/g, ' ').replace(/[&<>|\\]/g, (char) => entities[char]);
  return `<code>${text}</code>`;
}

export function renderSourceSizes(sizes = []) {
  if (!sizes.length) return '';
  const delta = ({ before, after }) => (after ?? 0) - (before ?? 0);
  const bytes = (value) => (value === null ? 'absent' : `${value.toLocaleString('en-US')} B`);
  const change = (value) => `${value < 0 ? '−' : '+'}${Math.abs(value).toLocaleString('en-US')} B`;
  const sorted = [...sizes].sort((a, b) => Math.abs(delta(b)) - Math.abs(delta(a))
    || a.path.localeCompare(b.path));
  const totals = sizes.reduce((sum, item) => ({
    before: sum.before + (item.before ?? 0),
    after: sum.after + (item.after ?? 0),
  }), { before: 0, after: 0 });
  const lines = [
    '<details><summary>Changed Milo source size (informational)</summary>', '',
    '| Path | Before | After | Change |',
    '|:--|--:|--:|--:|',
    ...sorted.slice(0, 10).map((item) => `| ${codeSpan(item.path)} | ${bytes(item.before)} | ${bytes(item.after)} | ${change(delta(item))} |`),
    `| **Total (${sizes.length} files)** | ${bytes(totals.before)} | ${bytes(totals.after)} | ${change(delta(totals))} |`,
    '',
    'Exact uncompressed Git source bytes for changed swappable text files only; unchanged production-drift files are excluded. These are not transfer/used bytes, page totals, pre-LCP attribution, execution coverage or a CWV verdict. No size budget is enforced.',
  ];
  if (sizes.length > 10) {
    lines.push(`Showing the 10 largest absolute changes of ${sizes.length} files. Totals include all files; full sizes are in the \`perf-plan\` artifact.`);
  }
  lines.push('', '</details>', '');
  return lines.join('\n');
}

function diagnosticLines(verdicts, labels) {
  const rows = [];
  const target = (records) => {
    const counts = new Map();
    records.filter((record) => record.lcpElement).forEach(({ lcpElement: node }) => {
      const key = `${node.path || ''}:${node.selector}`;
      const previous = counts.get(key);
      counts.set(key, { selector: node.selector, count: (previous?.count || 0) + 1 });
    });
    if (!counts.size) return 'n/a';
    const main = [...counts.values()].sort((a, b) => b.count - a.count)[0];
    return `${codeSpan(main.selector.slice(0, 120))} (${main.count}/${records.length}${counts.size > 1 ? `; ${counts.size} targets` : ''})`;
  };
  const requests = (records) => {
    const values = records.map((record) => record.requestsBeforeLcp).filter(Number.isFinite);
    return values.length ? `${median(values)} (${values.length}/${records.length})` : 'n/a';
  };
  const paths = (records, key) => {
    const values = records.map((record) => record[key]).filter(Array.isArray);
    return values.length ? new Set(values.flat()).size : 'n/a';
  };
  verdicts.forEach((verdict) => {
    [verdict.first || verdict, verdict.second].forEach((round, index) => {
      if (!round?.diagnostics?.length) return;
      const before = round.diagnostics.filter((record) => record.variant === 'before');
      const after = round.diagnostics.filter((record) => record.variant === 'after');
      rows.push(`| ${labels.get(verdict.id) || verdict.id} r${index + 1} | ${target(before)} → ${target(after)} | ${requests(before)} → ${requests(after)} | ${paths(after, 'newMiloPaths')} / ${paths(after, 'boundaryCrossings')} |`);
    });
  });
  if (!rows.length) return [];
  return [
    '', '<details><summary>LCP elements and network diagnostics</summary>', '',
    '| Page / round | Most frequent LCP element before → after | Requests started before observed LCP (median) | Milo paths new / crossing LCP |',
    '|:--|:--|:--|:--|',
    ...rows, '',
    'Counts in parentheses are available loads / usable loads; element counts show the most frequent target. Milo path counts are unique across pairs. A path crossing the LCP boundary was already requested before the change. These diagnostics are informational, not changed-function coverage or proof that extra requests caused the slowdown. Exact selectors, paths and profiles are in the measurement JSON.',
    '', '</details>', '',
  ];
}

function noteLines(plan, verdicts, config) {
  const lines = [];
  const unaffected = (plan.pages || []).filter((page) => page.status === 'unaffected');
  if (unaffected.length) {
    lines.push(`Not measured, because they do not load the changed files: ${unaffected.map((page) => page.label).join(', ')}.`, '');
  }
  (plan.pages || []).filter((page) => page.status === 'error').forEach((page) => {
    lines.push(`⚠️ ${page.label}: could not be checked (${page.reason}).`);
  });
  (plan.demo?.rejected || []).forEach((item) => lines.push(`⚠️ Demo URL ${item.url} was ignored: ${item.reason}.`));
  const { unsupported = [], deleted = [] } = plan.sources || {};
  if (unsupported.length) lines.push(`⚠️ Only text files can be swapped in, so these changes were not measured: ${fileList(unsupported)}.`);
  if (deleted.length) lines.push(`⚠️ Deleting files cannot be emulated (production still serves them): ${fileList(deleted)}.`);
  const { uncovered } = measurementCoverage(plan, verdicts);
  if (uncovered.length) {
    lines.push(`⚠️ Changed files not requested in any usable measurement: ${fileList(uncovered)}. Add a demo that exercises the missing scenario; verification is incomplete.`);
  }
  if (plan.unreleased?.length) {
    lines.push(`ℹ️ ${fileList(plan.unreleased)} ${plan.unreleased.length > 1 ? 'are' : 'is'} not on production yet, so pages that load ${plan.unreleased.length > 1 ? 'them' : 'it'} cannot be detected; demo pages were measured regardless.`);
  }
  (plan.notes || []).forEach((note) => lines.push(`ℹ️ ${note}`));
  const labels = new Map((plan.entries || []).map((entry) => [entry.id, entry.label]));
  lines.push(...diagnosticLines(verdicts, labels));
  verdicts.forEach((verdict) => {
    const seen = new Set();
    [verdict.first, verdict.second, verdict].filter(Boolean).flatMap((item) => item.warnings || [])
      .filter((warning) => !seen.has(warning.kind) && seen.add(warning.kind))
      .forEach((warning) => lines.push(`ℹ️ ${labels.get(verdict.id) || verdict.id}: perf-tools warned \`${warning.kind}\`${warning.message ? `: ${warning.message}` : ''}`));
    if (verdict.reason && verdict.status !== 'inconclusive') {
      lines.push(`⚠️ ${labels.get(verdict.id) || verdict.id}: ${verdict.reason}.`);
    }
  });
  const discarded = verdicts
    .reduce((sum, verdict) => sum + ((verdict.first || verdict).discarded || 0)
      + (verdict.second?.discarded || 0), 0);
  if (discarded) {
    lines.push(`ℹ️ ${discarded} pair(s) were discarded because the runner was unusually slow (Lighthouse benchmarkIndex below ${Math.round(config.benchmarkIndexRatio * 100)}% of the job median).`);
  }
  if (verdicts.some((verdict) => verdict.status !== 'pass')) {
    lines.push('ℹ️ Lighthouse reports and traces of pages that did not pass are attached to the workflow run (`perf-traces-*` artifacts).');
  }
  return lines;
}

function renderComment({ rows, status, config, runUrl }) {
  if (status === 'demo-needed') {
    return `${REPORT_MARKER}\n### ⚠️ Demo URL needed for performance checks\n\nPerformance could not be checked, please provide a live page url that is using the code you're about to change. Add \`Demo: <page URL>\` to the PR description.`;
  }
  if (status !== 'fail') return null;
  const lines = [
    REPORT_MARKER, '### ❌ Performance regression', '',
    '| Page | CWV | Before / limit | After | Change |', '|:--|:--|--:|--:|--:|',
  ];
  rows.filter(({ verdict }) => verdict.status === 'fail').forEach(({ page, verdict }) => {
    verdict.regressed.filter((key) => ['lcp', 'cls'].includes(key)).forEach((key) => {
      const metric = verdict.metrics[key];
      lines.push(`| ${page.label} | ${config.metrics[key].label} | ${formatValue(key, metric.before ?? metric.band)} | ${formatValue(key, metric.after ?? metric.value)} | ${formatDelta(key, metric)} |`);
    });
  });
  const urls = [...new Set(rows
    .filter(({ verdict }) => (verdict.first || verdict).metrics
      || (verdict.first || verdict).served?.length)
    .map(({ page }) => page.url).filter(Boolean))];
  if (urls.length) lines.push('', '**Tested URLs**', ...urls.map((url) => `- ${url}`));
  if (runUrl) lines.push('', `[Workflow run](${runUrl})`);
  return lines.join('\n');
}

export function renderReport({ plan, verdicts = [], config, runUrl = '' }) {
  const status = overallStatus(plan, verdicts);
  const entries = new Map((plan.entries || []).map((entry) => [entry.id, entry]));
  const rows = verdicts.map((verdict) => ({
    verdict,
    page: entries.get(verdict.id) || { label: verdict.id },
  }));
  const lines = [
    REPORT_MARKER,
    `### ${HEADLINES[status]}`,
    '',
    methodLine(plan, config),
    '',
  ];
  if (plan.reason) lines.push(`${plan.status === 'error' ? '⚠️ ' : ''}${plan.reason}`, '');
  if (plan.policy) lines.push(`⚠️ ${plan.policy}`, '');
  const compare = rows.filter((row) => row.page.kind !== 'after-only');
  const afterOnly = rows.filter((row) => row.page.kind === 'after-only');
  if (compare.length) lines.push(...compareRows(compare, config), '');
  if (afterOnly.length) {
    lines.push('**New blocks** (after only, medians against lab reference bands)', '', ...afterOnlyRows(afterOnly, config), '');
  }
  if (rows.length) {
    lines.push(
      '**Scope:** Navigation-only lab comparison. INP is not measured; CLS does not cover later scroll/interaction shifts. TBT is informational, not an INP measurement. A pass does not certify Core Web Vitals: real-user p75 LCP, INP and CLS still need field monitoring by device and region.',
      `Lab references: LCP <= ${formatValue('lcp', config.greenBands.lcp.value)}; CLS <= ${config.greenBands.cls.value}. These are context, not a field-compliance verdict.`,
      '',
    );
  }
  if (plan.sources?.sizes?.length) lines.push(renderSourceSizes(plan.sources.sizes));
  lines.push(...noteLines(plan, verdicts, config));
  if (rows.length) {
    lines.push('', '<details><summary>Tested URLs</summary>', '');
    rows.forEach(({ page }) => lines.push(`- ${page.label}: ${page.url}${page.kind === 'after-only' ? ' (after only)' : ''}`));
    lines.push('', '</details>');
  }
  if (runUrl) lines.push('', `[Workflow run](${runUrl})`);
  let body = lines.join('\n');
  if (Buffer.byteLength(body, 'utf8') > COMMENT_MAX_BYTES) {
    body = `${body.slice(0, COMMENT_MAX_BYTES / 2)}\n\n…truncated; see the workflow summary.`;
  }
  return { status, body, comment: renderComment({ rows, status, config, runUrl }) };
}
