import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../cli.js', import.meta.url));
const changed = '/libs/utils/utils.js';
const entry = {
  id: 'homepage-mobile',
  label: 'Homepage (mobile)',
  url: 'https://www.adobe.com/',
  device: 'mobile',
  kind: 'compare',
  gate: true,
  round: 1,
};
const plan = {
  repository: 'adobecom/milo',
  pullRequest: 7363,
  headSha: 'a'.repeat(40),
  status: 'measure',
  changed: [changed],
  pages: [],
  entries: [entry],
  sources: { unsupported: [], deleted: [] },
};
const result = ({ round = 1, delta = 0, missingCls = false, ...overrides } = {}) => ({
  ...entry,
  round,
  shard: 0,
  shards: 1,
  served: [changed],
  runs: Array.from({ length: 10 }, (_, pair) => ['a', 'b'].map((variant) => ({
    pair,
    variant,
    ok: true,
    benchmarkIndex: 1000,
    metrics: {
      lcp: 1000 + (variant === 'b' ? delta : 0),
      cls: missingCls ? undefined : 0.01,
      tbt: 20,
      fcp: 500,
    },
  }))).flat(),
  ...overrides,
});
const write = (file, value) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, value);
};
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'milo-performance-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = { ...process.env };
  Object.keys(env).filter((key) => /^(?:GITHUB_|GH_|GIT_|PERF_)/.test(key))
    .forEach((key) => delete env[key]);
  Object.assign(env, {
    GITHUB_EVENT_PATH: join(dir, 'event.json'),
    GITHUB_REPOSITORY: plan.repository,
    GITHUB_OUTPUT: join(dir, 'outputs'),
    GITHUB_STEP_SUMMARY: join(dir, 'summary.md'),
    PERF_OUT_DIR: join(dir, 'out'),
    PERF_PLAN: join(dir, 'plan.json'),
    PERF_RESULTS_DIR: join(dir, 'results'),
    PERF_REPO_DIR: dir,
    GIT_CONFIG_GLOBAL: join(dir, 'empty-gitconfig'),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Milo test',
    GIT_AUTHOR_EMAIL: 'milo-test@example.invalid',
    GIT_COMMITTER_NAME: 'Milo test',
    GIT_COMMITTER_EMAIL: 'milo-test@example.invalid',
  });
  write(env.GITHUB_EVENT_PATH, JSON.stringify({
    repository: { full_name: plan.repository },
    pull_request: { number: plan.pullRequest, head: { sha: plan.headSha } },
  }));
  write(env.PERF_PLAN, JSON.stringify(plan));
  return {
    dir,
    env,
    saveResult(value) {
      write(join(env.PERF_RESULTS_DIR, `result-${value.id}-r${value.round}-s0.json`), JSON.stringify(value));
    },
    run(command) {
      const execution = spawnSync(process.execPath, [cli, command], { cwd: dir, env, encoding: 'utf8', timeout: 30000 });
      assert.ifError(execution.error);
      return execution;
    },
  };
}

[
  { name: 'measured pass', status: 'pass', results: [result()] },
  { name: 'confirmed regression', status: 'fail', results: [result({ delta: 200 }), result({ round: 2, delta: 200 })] },
  { name: 'cleared confirmation', status: 'pass', results: [result({ delta: 200 }), result({ round: 2 })] },
  { name: 'missing confirmation', status: 'inconclusive', results: [result({ delta: 200 })] },
  { name: 'missing gated metrics', status: 'inconclusive', results: [result({ missingCls: true })] },
  { name: 'skipped changes', status: 'skipped', results: [], changes: { status: 'skip', changed: [], entries: [] } },
  { name: 'missing demo', status: 'demo-needed', results: [], changes: { policy: 'Add a Demo URL', entries: [] } },
].forEach(({ name, status, results, changes = {} }) => {
  test(`CLI report: ${name}`, (t) => {
    const state = fixture(t);
    write(state.env.PERF_PLAN, JSON.stringify({ ...plan, ...changes }));
    results.forEach(state.saveResult);
    const execution = state.run('report');
    assert.equal(execution.status, status === 'fail' ? 1 : 0, execution.stderr);
    const report = json(join(state.dir, 'out/report.json'));
    assert.equal(report.status, status);
    assert.equal(report.repository, plan.repository);
    assert.equal(report.pullRequest, plan.pullRequest);
    assert.equal(report.headSha, plan.headSha);
    assert.equal(Boolean(report.comment), ['fail', 'demo-needed'].includes(status));
    assert.equal(report.body.trim(), readFileSync(state.env.GITHUB_STEP_SUMMARY, 'utf8').trim());
    if (status === 'inconclusive') assert.match(execution.stdout, /not a confirmed regression/);
  });
});

test('CLI report preserves metadata and returns inconclusive for a missing or invalid plan', (t) => {
  const state = fixture(t);
  [null, '{invalid JSON'].forEach((contents) => {
    if (contents === null) rmSync(state.env.PERF_PLAN);
    else write(state.env.PERF_PLAN, contents);
    const execution = state.run('report');
    assert.equal(execution.status, 0, execution.stderr);
    const report = json(join(state.dir, 'out/report.json'));
    assert.equal(report.status, 'inconclusive');
    assert.equal(report.headSha, plan.headSha);
    assert.equal(report.comment, null);
    assert.match(report.body, /planning job did not finish/);
  });
});

test('CLI report diagnoses malformed measurement artifacts rather than passing them', (t) => {
  const state = fixture(t);
  write(join(state.env.PERF_RESULTS_DIR, 'result-broken.json'), '{invalid JSON');
  const execution = state.run('report');
  assert.equal(execution.status, 0, execution.stderr);
  assert.match(execution.stdout, /Ignoring result-broken.json/);
  assert.equal(json(join(state.dir, 'out/report.json')).status, 'inconclusive');
});

test('CLI triage confirms only failing page/devices and emits their second-round shards', (t) => {
  const state = fixture(t);
  const desktop = { ...entry, id: 'homepage-desktop', device: 'desktop' };
  write(state.env.PERF_PLAN, JSON.stringify({ ...plan, entries: [entry, desktop] }));
  state.saveResult(result({ delta: 200 }));
  state.saveResult(result({ ...desktop }));
  const execution = state.run('triage');
  assert.equal(execution.status, 0, execution.stderr);
  const outputs = Object.fromEntries(readFileSync(state.env.GITHUB_OUTPUT, 'utf8').trim()
    .split('\n').map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
  assert.equal(outputs.confirm, 'true');
  const { include } = JSON.parse(outputs.matrix);
  assert.equal(include.length, 3);
  assert.ok(include.every((job) => job.id === entry.id && job.round === 2));
  assert.deepEqual(include.map(({ shard }) => shard), [0, 1, 2]);
});

test('CLI planning skips docs/tests before production fetch or browser discovery', (t) => {
  const state = fixture(t);
  const git = (...args) => execFileSync('git', [
    '-c', `core.hooksPath=${join(state.dir, 'no-hooks')}`,
    '-c', 'commit.gpgsign=false', ...args,
  ], { cwd: state.dir, env: state.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '--quiet');
  git('config', 'protocol.allow', 'never');
  write(join(state.dir, 'libs/README.md'), 'Before\n');
  git('add', '--', 'libs');
  git('commit', '--quiet', '-m', 'Initial fixture');
  const base = git('rev-parse', 'HEAD');
  write(join(state.dir, 'libs/README.md'), 'After\n');
  write(join(state.dir, 'libs/utils/example.spec.mjs'), 'export {};\n');
  git('add', '--', 'libs');
  git('commit', '--quiet', '-m', 'Docs and tests only');
  write(state.env.GITHUB_EVENT_PATH, JSON.stringify({
    repository: { full_name: plan.repository },
    pull_request: {
      number: plan.pullRequest,
      base: { ref: 'stage', sha: base },
      head: { ref: 'fixture', sha: git('rev-parse', 'HEAD'), repo: { full_name: plan.repository } },
    },
  }));
  const execution = state.run('plan');
  assert.equal(execution.status, 0, execution.stderr);
  const value = json(join(state.dir, 'out/plan.json'));
  assert.equal(value.status, 'skip', value.reason);
  assert.deepEqual(value.entries, []);
  assert.equal(value.productionSha, null);
  assert.equal(value.policy, '');
  assert.equal(existsSync(join(state.dir, 'out/sources')), false);
  assert.match(readFileSync(state.env.GITHUB_OUTPUT, 'utf8'), /measure=false/);
});
