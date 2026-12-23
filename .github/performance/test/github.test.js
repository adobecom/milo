import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cancelPerformanceRequest, finishPerformanceCheck, readMeasurementRun,
  resolvePerformanceReport, startPerformanceCheck,
} from '../github.js';

const repository = 'example/milo';
const number = '42';
const headSha = 'a'.repeat(40);
const root = `/repos/${repository}`;

function fixture() {
  const state = { checks: [], runs: new Map(), dispatches: 0 };
  state.jobs = [
    { name: 'Find affected pages', status: 'completed', conclusion: 'success' },
    { name: 'Report', status: 'completed', conclusion: 'success' },
    { name: 'Notify the performance publisher', status: 'in_progress', conclusion: null },
  ];
  const response = (value, status = 200) => {
    const json = async () => structuredClone(value);
    return { ok: status < 400, status, json };
  };
  const fetchImpl = async (target, options) => {
    const url = new URL(target);
    const { pathname: path } = url;
    const { method } = options;
    const body = options.body && JSON.parse(options.body);
    if (method === 'GET' && path === `${root}/pulls/${number}`) {
      return response({
        state: 'open',
        draft: false,
        changed_files: 1,
        base: { ref: 'stage' },
        head: { sha: headSha, repo: { full_name: repository } },
      });
    }
    if (method === 'GET' && path === `${root}/pulls/${number}/files`) {
      return response([{ filename: 'libs/utils/utils.js' }]);
    }
    if (method === 'GET' && path === `${root}/commits/${headSha}/check-runs`) {
      return response({ check_runs: state.checks });
    }
    if (method === 'POST' && path === `${root}/check-runs`) {
      const check = { ...body, id: 700 + state.checks.length, conclusion: null, app: { slug: 'github-actions' } };
      check.details_url = `https://github.com/${repository}/runs/${check.id}`;
      state.checks.push(check);
      return response(check, 201);
    }
    const checkMatch = /\/check-runs\/(\d+)$/.exec(path);
    if (checkMatch) {
      const check = state.checks.find((candidate) => candidate.id === Number(checkMatch[1]));
      assert.ok(check, `Unknown check: ${path}`);
      if (method === 'PATCH') {
        Object.assign(check, body);
        if (check.conclusion) check.status = 'completed';
        check.details_url = `https://github.com/${repository}/runs/${check.id}`;
      } else assert.equal(method, 'GET');
      return response(check);
    }
    if (method === 'GET' && path === `${root}/contents/.github/workflows/performance-measure.yaml`) {
      return response({ type: 'file' });
    }
    if (method === 'POST' && path === `${root}/actions/workflows/performance-measure.yaml/dispatches`) {
      const id = 2000 + state.dispatches;
      state.dispatches += 1;
      state.runs.set(id, {
        id,
        event: 'workflow_dispatch',
        path: '.github/workflows/performance-measure.yaml',
        head_branch: 'stage',
        repository: { full_name: repository },
        head_repository: { full_name: repository },
        status: 'queued',
        conclusion: null,
        display_title: `Performance PR #${number} [check ${body.inputs.check_id}; request ${body.inputs.request_id}]`,
      });
      return response({ workflow_run_id: id }, 200);
    }
    if (method === 'GET' && /\/actions\/runs\/\d+\/jobs$/.test(path)) {
      assert.equal(url.searchParams.get('filter'), 'latest');
      const start = (Number(url.searchParams.get('page')) - 1) * 100;
      const jobs = state.jobs.slice(start, start + 100);
      return response({ total_count: state.jobs.length, jobs });
    }
    const run = /^\/repos\/example\/milo\/actions\/runs\/(\d+)(\/cancel)?$/.exec(path);
    if (run) {
      const value = state.runs.get(Number(run[1]));
      assert.ok(value, `Unknown measurement: ${path}`);
      if (run[2]) {
        assert.equal(method, 'POST');
        Object.assign(value, { status: 'completed', conclusion: 'cancelled' });
        return response(null, 202);
      }
      assert.equal(method, 'GET');
      return response(value);
    }
    if (method === 'GET' && path === `${root}/issues/${number}/comments`) return response([]);
    throw new Error(`Unexpected API request: ${method} ${path}`);
  };
  state.options = {
    repository, number, headSha, requestId: '1000:1', token: 'test-token', fetchImpl, log: () => {},
  };
  state.complete = (id = 2000) => {
    const value = state.runs.get(id);
    Object.assign(value, { status: 'completed', conclusion: 'success' });
    return structuredClone(value);
  };
  state.report = {
    repository, pullRequest: Number(number), headSha, status: 'pass', body: 'No regression', comment: null,
  };
  return state;
}

test('dispatch and publication retain run identity when Actions rewrites details_url', async () => {
  const state = fixture();
  await startPerformanceCheck(state.options);
  assert.equal(state.checks[0].details_url, `https://github.com/${repository}/runs/700`);
  assert.equal(state.checks[0].external_id, `milo-performance:${number}:1000:1:2000`);
  await startPerformanceCheck(state.options);
  assert.equal(state.dispatches, 1, 'The same request must not dispatch another measurement');
  const completedRun = state.complete();
  const context = await resolvePerformanceReport({ ...state.options, completedRun });
  assert.equal(context.runId, '2000');
  await finishPerformanceCheck({ ...state.options, context, report: state.report });
  assert.equal(state.checks[0].conclusion, 'success');
  assert.equal(state.checks[0].status, 'completed');
});

test('stale completions cannot relink or publish a newer request; cancellation uses owned metadata', async () => {
  const state = fixture();
  await startPerformanceCheck(state.options);
  const completedRun = state.complete();
  const context = await resolvePerformanceReport({ ...state.options, completedRun });
  const newer = { ...state.options, requestId: '1001:1' };
  await startPerformanceCheck(newer);
  assert.equal(state.dispatches, 2);
  assert.equal(state.checks[0].external_id, `milo-performance:${number}:1001:1:2001`);
  await finishPerformanceCheck({ ...state.options, context, report: state.report });
  assert.equal(state.checks[0].status, 'in_progress');
  assert.equal(await resolvePerformanceReport({ ...newer, completedRun }), null);
  assert.equal(state.checks[0].external_id, `milo-performance:${number}:1001:1:2001`);
  await cancelPerformanceRequest(newer);
  assert.equal(state.checks[0].conclusion, 'cancelled');
  assert.equal(state.runs.get(2001).conclusion, 'cancelled');
});

test('retrying a completed result creates a fresh pending check', async () => {
  for (const conclusion of ['success', 'neutral', 'cancelled']) {
    const state = fixture();
    await startPerformanceCheck(state.options);
    const completedRun = state.complete();
    const obsolete = await resolvePerformanceReport({ ...state.options, completedRun });
    Object.assign(state.checks[0], { status: 'completed', conclusion });
    const previous = structuredClone(state.checks[0]);
    const options = { ...state.options, requestId: '1001:1' };
    await startPerformanceCheck(options);
    await startPerformanceCheck(options);
    assert.equal(state.dispatches, 2);
    assert.equal(state.checks.length, 2);
    assert.deepEqual(state.checks[0], previous);
    assert.equal(state.checks[1].status, 'in_progress');
    assert.equal(state.checks[1].conclusion, null);
    assert.equal(state.checks[1].external_id, `milo-performance:${number}:1001:1:2001`);
    await finishPerformanceCheck({ ...state.options, context: obsolete, report: state.report });
    assert.deepEqual(state.checks[0], previous);
    assert.equal(await resolvePerformanceReport({ ...options, completedRun }), null);
    const completed = state.complete(2001);
    const context = await resolvePerformanceReport({ ...options, completedRun: completed });
    await finishPerformanceCheck({ ...options, context, report: state.report });
    assert.equal(state.checks[1].conclusion, 'success');
  }
});

test('a completed measurement repairs older ownership metadata without a usable details_url', async () => {
  const state = fixture();
  await startPerformanceCheck(state.options);
  state.checks[0].external_id = `milo-performance:${number}:1000:1`;
  const completedRun = state.complete();
  const context = await resolvePerformanceReport({ ...state.options, completedRun });
  assert.equal(context.runId, '2000');
  assert.equal(state.checks[0].external_id, `milo-performance:${number}:1000:1:2000`);
});

test('a queued run may lack its rendered title, but a completed run must identify its request', async () => {
  const state = fixture();
  await startPerformanceCheck(state.options);
  state.runs.get(2000).display_title = 'Performance measurement';
  assert.equal(await resolvePerformanceReport(state.options), null);
  state.complete();
  await assert.rejects(resolvePerformanceReport(state.options), /does not match/);
});

test('a completion dispatch publishes finished measurements without waiting for its notification job', async () => {
  const state = fixture();
  await startPerformanceCheck(state.options);
  const completedRun = await readMeasurementRun({ ...state.options, runId: '2000' });
  const options = { ...state.options, completedRun, reportReady: true };
  const context = await resolvePerformanceReport(options);
  assert.equal(context.conclusion, 'success');
  assert.equal(state.runs.get(2000).status, 'queued', 'The source workflow need not have closed yet');
  await finishPerformanceCheck({ ...state.options, context, report: state.report });
  assert.equal(state.checks[0].conclusion, 'success');
});

test('notification cannot publish while another job is unfinished or without a finished report job', async () => {
  for (const change of [
    (state) => { state.jobs[1].status = 'in_progress'; },
    (state) => { state.jobs.splice(1, 1); },
    (state) => { state.jobs.pop(); },
    (state) => { state.jobs.push({ name: 'Measure page', status: 'in_progress' }); },
  ]) {
    const state = fixture();
    await startPerformanceCheck(state.options);
    change(state);
    const completedRun = state.runs.get(2000);
    await assert.rejects(
      resolvePerformanceReport({ ...state.options, completedRun, reportReady: true }),
      /before the measurement jobs finished/,
    );
    assert.equal(state.checks[0].status, 'in_progress');
  }
});

test('early completion notifications preserve cancelled and timed-out measurement outcomes', async () => {
  for (const outcome of ['cancelled', 'timed_out']) {
    const state = fixture();
    await startPerformanceCheck(state.options);
    state.jobs[0].conclusion = outcome;
    state.jobs[1].conclusion = 'skipped';
    const completedRun = state.runs.get(2000);
    const options = { ...state.options, completedRun, reportReady: true };
    const context = await resolvePerformanceReport(options);
    await finishPerformanceCheck({ ...state.options, context, reportError: 'Report not produced' });
    assert.equal(state.checks[0].conclusion, outcome);
  }
});
