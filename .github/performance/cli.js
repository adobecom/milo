#!/usr/bin/env node
import { appendFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  classifyChanges, classifyPage, combineJobs, confirmVerdict, evaluateResult, isRuntimePath,
  measurementCoverage, measurementEntries, measurementJobs, needsMartech, pageUrl, parseDemoUrls,
  parseNameStatus, planSources, renderReport, renderSourceSizes, validateDemoUrl,
} from './core.js';
import config from './config.js';
import { pullRequest } from './github.js';
import { createGit, existingPaths, fetchProduction, materializeSources } from './sources.js';

const { env } = process;
const outDir = env.PERF_OUT_DIR || 'perf-output';
const token = env.GITHUB_TOKEN;
// Chrome and git inherit the environment; they never need the token.
delete env.GITHUB_TOKEN;
const log = (message) => console.log(message);
const git = createGit(env.PERF_REPO_DIR || '.');

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function writeJson(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

// The measuring workflow is dispatched, so the pull request comes from the API, not the event.
function readEvent() {
  if (!env.PERF_PULL_REQUEST) return readJson(env.GITHUB_EVENT_PATH);
  return {
    repository: { full_name: env.GITHUB_REPOSITORY },
    pull_request: readJson(env.PERF_PULL_REQUEST),
  };
}

function setOutput(name, value) {
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

async function currentBody(event) {
  if (token) {
    try {
      const pr = await pullRequest({
        repository: event.repository.full_name,
        number: event.pull_request.number,
        token,
      });
      return pr.body || '';
    } catch (error) {
      log(`Using the PR description from the event: ${error.message}`);
    }
  }
  return event.pull_request.body || '';
}

async function buildPlan(result, event) {
  const pr = event.pull_request;
  if (!pr.head.repo) throw new Error('the head repository is no longer available');
  result.mergeBase = git(['merge-base', result.baseSha, pr.head.sha]).trim();
  const changes = classifyChanges(
    parseNameStatus(git(['diff', '--name-status', '--no-renames', result.mergeBase, pr.head.sha])),
    { blockExistedAtBase: (dir) => existingPaths(git, result.mergeBase, [dir]).size > 0 },
  );
  result.changed = changes.paths;
  result.newBlocks = changes.newBlocks;
  if (!changes.runtime.length) {
    result.reason = 'No Milo runtime files under libs/ changed.';
    return;
  }

  const { repository, branch } = config.production;
  result.productionSha = fetchProduction(git, { url: `https://github.com/${repository}.git`, branch });
  const drift = git(['diff', '--name-only', '--no-renames', result.productionSha, result.mergeBase])
    .split('\n').filter(isRuntimePath);
  const inspected = [...new Set([...drift, ...changes.files])];
  const existsAtBase = existingPaths(git, result.mergeBase, inspected);
  const sources = planSources({
    changed: changes.files,
    drift,
    existsAtBase,
    existsAtHead: existingPaths(git, pr.head.sha, changes.files),
  });
  const swapped = new Set([...Object.keys(sources.before), ...Object.keys(sources.after)]).size;
  const { unsupported, deleted } = sources;
  result.sources = { drift: drift.length, swapped, unsupported, deleted };
  if (swapped > config.maxSourceFiles) {
    result.status = 'error';
    result.reason = `${swapped} Milo files would have to be swapped into production pages (at most ${config.maxSourceFiles}). Update the branch from ${pr.base.ref} and re-run the check.`;
    return;
  }
  const atProduction = existingPaths(git, result.productionSha, changes.files);
  result.unreleased = changes.files
    .filter((path) => existsAtBase.has(path) && !atProduction.has(path));
  const { files, sizes } = materializeSources(git, {
    sources,
    revisions: { base: result.mergeBase, head: pr.head.sha },
    dir: join(outDir, 'sources'),
    log,
  });
  result.sources.sizes = sizes;
  log(`Swapping ${swapped} files (${files} versions): ${drift.length} differ between production and the merge base.`);
  if (env.GITHUB_STEP_SUMMARY) {
    appendFileSync(env.GITHUB_STEP_SUMMARY, `${renderSourceSizes(sizes)}\n`);
  }

  parseDemoUrls(await currentBody(event)).forEach((value) => {
    const { url, error } = validateDemoUrl(value);
    if (error) result.demo.rejected.push({ url: value, reason: error });
    else if (result.demo.urls.length >= config.maxDemoUrls) {
      result.demo.rejected.push({ url: value, reason: `only ${config.maxDemoUrls} demo pages are measured` });
    } else if (!result.demo.urls.includes(url)) result.demo.urls.push(url);
  });

  const martechChanged = needsMartech(changes.files);
  const martechOff = config.martechOff && !martechChanged;
  if (!martechOff) result.notes.push('Martech was left enabled for both discovery and measurement.');
  const pages = [
    ...config.pages.map((page) => ({ ...page, kind: 'mvp' })),
    ...result.demo.urls.map((url, index) => ({ id: `demo-${index + 1}`, label: `Demo ${index + 1}`, url, kind: 'demo' })),
  ].flatMap((page) => config.devices.map((device) => ({
    ...page,
    url: pageUrl(page.url, { martechOff }),
    id: `${page.id}-${device}`,
    label: `${page.label} (${device})`,
    device,
  })));
  const { discover, ensureChrome } = await import('./runner.js');
  env.CHROME_PATH = await ensureChrome({ cacheDir: join(env.RUNNER_TEMP || outDir, 'chrome') });
  const found = await discover(
    pages.map((page) => ({ key: page.id, url: page.url, device: page.device })),
    { config, log },
  );
  const unswappable = unsupported.map((path) => `/${path}`.toLowerCase());
  result.pages = pages.map((page) => {
    let verdict = classifyPage({
      discovery: found[page.id],
      origin: new URL(page.url).origin,
      changedPaths: result.changed,
      unsupported: unswappable,
    });
    // Production cannot reveal which pages load files that are not released yet.
    if (page.kind === 'demo' && verdict.status === 'unaffected' && result.unreleased.length) {
      verdict = { status: 'measure', hits: [] };
    }
    return {
      id: page.id,
      label: page.label,
      kind: page.kind,
      url: page.url,
      device: page.device,
      ...verdict,
    };
  });

  const mvp = result.pages.filter((page) => page.kind === 'mvp');
  const mvpAffected = mvp.some((page) => page.status === 'measure');
  const needsDemo = sources.changed.some((path) => sources.after[path] && !needsMartech([path]));
  if (needsDemo && !mvpAffected
    && !mvp.some((page) => page.status === 'error') && !result.demo.urls.length) {
    result.policy = 'None of the MVP pages load the changed code. Add a page that uses it to the pull request description, for example `Demo: https://www.adobe.com/<page>.html` or a published `Demo: https://main--milo--adobecom.aem.live/drafts/<page>`. Editing the description re-runs the check.';
  }
  result.entries = measurementEntries(result.pages, result.newBlocks, config.maxPages);
  const selectedIds = new Set(result.entries.map(({ id }) => id));
  const selectedUrls = new Set(result.entries.map(({ url }) => url));
  const omitted = result.pages.filter((page) => page.status === 'measure' && !selectedIds.has(page.id));
  omitted.forEach((page) => { page.status = selectedUrls.has(page.url) ? 'duplicate' : 'capped'; });
  const capped = omitted.filter(({ status }) => status === 'capped');
  if (capped.length) {
    result.notes.push(`Measurement is limited to ${config.maxPages} URLs per PR, with demos first. Affected but not measured: ${capped.map((page) => page.label).join(', ')}.`);
  }
  if (result.entries.some((entry) => entry.id.startsWith('demo-'))) {
    result.notes.push('Distinct demo URLs gate as separate scenarios even when they request the same files as an MVP page. Identical URL/device entries are measured once.');
  }
  result.status = result.entries.length ? 'measure' : 'skip';
  if (!result.entries.length && !result.policy) {
    result.reason = result.pages.some((page) => page.status === 'error')
      ? 'No page was measured. The pages marked ⚠️ below could not be checked.'
      : 'None of the tested pages load the changed files.';
  }
}

async function createPlan() {
  const event = readEvent();
  const pr = event.pull_request;
  const result = {
    repository: event.repository.full_name,
    pullRequest: pr.number,
    baseRef: pr.base.ref,
    headRef: pr.head.ref,
    // The event's base.sha is from when the PR was opened; the workflow passes the current tip.
    baseSha: env.PERF_BASE_SHA || pr.base.sha,
    headSha: pr.head.sha,
    mergeBase: null,
    productionSha: null,
    status: 'skip',
    reason: '',
    policy: '',
    changed: [],
    newBlocks: [],
    unreleased: [],
    sources: null,
    demo: { urls: [], rejected: [] },
    pages: [],
    entries: [],
    notes: [],
  };
  try {
    await buildPlan(result, event);
  } catch (error) {
    Object.assign(result, { status: 'error', reason: `The check could not be prepared: ${String(error.message).slice(0, 300)}`, entries: [] });
  }
  writeJson(join(outDir, 'plan.json'), result);
  setOutput('measure', result.entries.length ? 'true' : 'false');
  setOutput('matrix', JSON.stringify({ include: measurementJobs(result.entries, config.jobsPerPage) }));
  log(`Plan: ${result.status}${result.reason ? ` - ${result.reason}` : ''}`);
  result.pages.forEach((page) => log(`  ${page.id}: ${page.status}${page.hits?.length ? ` (${page.hits.slice(0, 3).join(', ')})` : ''}${page.reason ? ` - ${page.reason}` : ''}`));
}

async function measure() {
  const entry = JSON.parse(env.PERF_PAGE);
  let result;
  try {
    const sourcesDir = env.PERF_SOURCES_DIR;
    const manifest = readJson(join(sourcesDir, 'manifest.json'));
    const { loadSources, measurePage } = await import('./engine.js');
    result = await measurePage({
      entry,
      manifest,
      files: loadSources(sourcesDir, manifest),
      config,
      toolsDir: env.PERF_TOOLS_DIR,
      workDir: join(outDir, 'engine', `${entry.id}-r${entry.round}`),
      log,
    });
  } catch (error) {
    result = {
      id: entry.id,
      round: entry.round,
      shard: entry.shard,
      shards: entry.shards,
      kind: entry.kind,
      gate: entry.gate,
      runs: [],
      error: `measurement crashed: ${error.message}`,
    };
  }
  writeJson(join(outDir, `result-${entry.id}-r${entry.round}-s${entry.shard}.json`), result);
  log(`${entry.id} round ${entry.round} job ${entry.part}: ${result.error || `${result.runs.filter((run) => run.ok).length} usable loads`}`);
  // Lighthouse reports and traces are kept for pages that need a closer look. One job has too few
  // pairs for the test, so its reports are kept when a gated estimate is over the limit.
  const verdict = evaluateResult(result, { ...config, minPairs: 1, alpha: Infinity });
  setOutput('traces', verdict.status === 'pass' ? 'false' : 'true');
}

function loadResults(dir) {
  const results = new Map();
  let files = [];
  try {
    files = readdirSync(dir, { recursive: true }).filter((name) => /(^|\/)result-[^/]+\.json$/.test(name));
  } catch {
    return results;
  }
  files.forEach((name) => {
    try {
      const result = readJson(join(dir, name));
      const key = `${result.id}:${result.round}`;
      results.set(key, [...(results.get(key) || []), result]);
    } catch (error) {
      log(`Ignoring ${name}: ${error.message}`);
    }
  });
  return results;
}

function triage() {
  const { entries = [] } = readJson(env.PERF_PLAN);
  const results = loadResults(env.PERF_RESULTS_DIR || outDir);
  const confirm = entries
    .filter((entry) => evaluateResult(combineJobs(entry, results.get(`${entry.id}:1`), config), config).status === 'fail')
    .map((entry) => ({ ...entry, round: 2 }));
  setOutput('confirm', confirm.length ? 'true' : 'false');
  setOutput('matrix', JSON.stringify({ include: measurementJobs(confirm, config.jobsPerPage) }));
  log(confirm.length ? `Re-running: ${confirm.map((entry) => entry.id).join(', ')}` : 'Nothing to re-run.');
}

async function report() {
  const event = readEvent();
  let plan;
  try {
    plan = readJson(env.PERF_PLAN);
  } catch {
    plan = {
      repository: event.repository.full_name,
      pullRequest: event.pull_request.number,
      headSha: event.pull_request.head.sha,
      status: 'error',
      reason: 'The planning job did not finish; see the workflow logs.',
      changed: [],
      pages: [],
      entries: [],
    };
  }
  const results = loadResults(env.PERF_RESULTS_DIR || outDir);
  const verdicts = (plan.entries || []).map((entry) => {
    const first = evaluateResult(combineJobs(entry, results.get(`${entry.id}:1`), config), config);
    const second = combineJobs(entry, results.get(`${entry.id}:2`), config);
    const verdict = confirmVerdict(first, second && evaluateResult(second, config));
    return { ...verdict, id: entry.id, kind: entry.kind };
  });
  const runUrl = env.GITHUB_RUN_ID
    ? `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` : '';
  const { status, body, comment } = renderReport({ plan, verdicts, config, runUrl });
  log(body);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${body}\n`);
  writeJson(join(outDir, 'report.json'), {
    repository: plan.repository,
    pullRequest: plan.pullRequest,
    headSha: plan.headSha,
    status,
    body,
    comment,
    coverage: measurementCoverage(plan, verdicts),
    verdicts,
  });
  if (status === 'inconclusive') {
    log('Performance verification is incomplete; this is not a confirmed regression.');
  } else if (status === 'fail') {
    log('Failing: confirmed performance regression.');
    process.exitCode = 1;
  }
}

async function chrome() {
  const { ensureChrome } = await import('./runner.js');
  const path = await ensureChrome({ cacheDir: join(env.RUNNER_TEMP || outDir, 'chrome') });
  log(`Using Chrome at ${path}`);
  if (env.GITHUB_ENV) appendFileSync(env.GITHUB_ENV, `CHROME_PATH=${path}\n`);
}

const commands = { chrome, plan: createPlan, measure, triage, report };
const command = commands[process.argv[2]];
if (!command) {
  console.error(`Usage: node cli.js <${Object.keys(commands).join('|')}>`);
  process.exit(2);
}
await command();
