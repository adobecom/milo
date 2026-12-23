import { isRuntimePath, REPORT_MARKER } from './core.js';

const API = 'https://api.github.com';
const BOT_LOGIN = 'github-actions[bot]';
const CHECK_NAME = 'Performance check';
const MEASUREMENT_WORKFLOW = '.github/workflows/performance-measure.yaml';
const NOTIFICATION_JOB = 'Notify the performance publisher';
const CHECK_OWNER = 'milo-performance:';

async function request(path, { token, method = 'GET', body, fetchImpl = fetch }) {
  const response = await fetchImpl(`${API}${path}`, {
    method,
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      'user-agent': 'milo-performance-check',
      'x-github-api-version': '2022-11-28',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) {
    const error = new Error(`GitHub API ${method} ${path.split('?')[0]} failed with HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}

// An empty body removes this check's own stale comment without posting a success message.
export async function upsertComment({
  repository, number, body, token, create = true, fetchImpl,
}) {
  for (let page = 1; page <= 30; page += 1) {
    const comments = await request(`/repos/${repository}/issues/${number}/comments?per_page=100&page=${page}`, { token, fetchImpl });
    const own = comments.find((comment) => comment.user?.login === BOT_LOGIN
      && comment.body?.includes(REPORT_MARKER));
    if (own) {
      return request(`/repos/${repository}/issues/comments/${own.id}`, { token, method: body ? 'PATCH' : 'DELETE', body: body ? { body } : undefined, fetchImpl });
    }
    if (comments.length < 100) break;
  }
  if (!create || !body) return null;
  return request(`/repos/${repository}/issues/${number}/comments`, { token, method: 'POST', body: { body }, fetchImpl });
}

export async function pullRequest({ repository, number, token, fetchImpl }) {
  return request(`/repos/${repository}/pulls/${number}`, { token, fetchImpl });
}

function positiveId(value) {
  const id = String(value ?? '');
  if (!/^[1-9]\d*$/.test(id)) throw new Error('Invalid performance request identifier');
  return id;
}

function ownerId(number, requestId) {
  if (!/^[1-9]\d*:[1-9]\d*$/.test(requestId)) throw new Error('Invalid performance request generation');
  return `${CHECK_OWNER}${positiveId(number)}:${requestId}`;
}

function checkOwner(check, number) {
  if (check?.name !== CHECK_NAME || check.app?.slug !== 'github-actions') return null;
  const match = new RegExp(`^${CHECK_OWNER}${positiveId(number)}:([1-9]\\d*:[1-9]\\d*)(?::([1-9]\\d*))?$`)
    .exec(check.external_id || '');
  return match ? { requestId: match[1], runId: match[2] || null } : null;
}

function eligible(pr, repository) {
  return pr.state === 'open' && !pr.draft && pr.base.ref === 'stage'
    && pr.head.repo?.full_name === repository;
}

const runUrl = (repository, id) => `https://github.com/${repository}/actions/runs/${positiveId(id)}`;

function measurementRunId(repository, check, number) {
  const owner = checkOwner(check, number);
  if (!owner) return null;
  // Actions can replace details_url with its own check URL.
  if (owner.runId) return owner.runId;
  const url = check.details_url;
  const prefix = `https://github.com/${repository}/actions/runs/`;
  const id = url?.startsWith(prefix) ? url.slice(prefix.length) : '';
  return /^[1-9]\d*$/.test(id) ? id : null;
}

export function measurementRequest(run, repository) {
  if (run.event !== 'workflow_dispatch' || run.path?.split('@')[0] !== MEASUREMENT_WORKFLOW
    || run.head_branch !== 'stage'
    || run.repository?.full_name !== repository || run.head_repository?.full_name !== repository) {
    throw new Error('Untrusted performance measurement run');
  }
  const match = /^Performance PR #([1-9]\d*) \[check ([1-9]\d*); request ([1-9]\d*:[1-9]\d*)\]$/.exec(run.display_title);
  return match ? { number: match[1], checkId: match[2], requestId: match[3] } : null;
}

export async function readMeasurementRun({ repository, runId, ...options }) {
  const run = await request(`/repos/${repository}/actions/runs/${positiveId(runId)}`, options);
  if (!measurementRequest(run, repository)) throw new Error('Missing owned performance completion metadata');
  return run;
}

async function finishedMeasurementConclusion({ repository, runId, ...options }) {
  const jobs = [];
  for (let page = 1; ; page += 1) {
    const batch = await request(`/repos/${repository}/actions/runs/${positiveId(runId)}/jobs?filter=latest&per_page=100&page=${page}`, options);
    jobs.push(...batch.jobs);
    if (batch.jobs.length < 100) {
      if (batch.total_count > jobs.length) throw new Error('Could not inspect every performance job');
      break;
    }
  }
  const notifications = jobs.filter((job) => job.name === NOTIFICATION_JOB);
  const measured = jobs.filter((job) => job.name !== NOTIFICATION_JOB);
  if (notifications.length !== 1
    || !measured.some((job) => job.name === 'Find affected pages')
    || !measured.some((job) => job.name === 'Report')
    || measured.some((job) => job.status !== 'completed')) {
    throw new Error('Performance publication was requested before the measurement jobs finished');
  }
  const outcomes = measured.map((job) => job.conclusion);
  if (outcomes.includes('timed_out')) return 'timed_out';
  if (outcomes.includes('cancelled')) return 'cancelled';
  return outcomes.every((outcome) => ['success', 'neutral', 'skipped'].includes(outcome))
    ? 'success' : 'failure';
}

async function latestCheck({ repository, number, headSha, ...options }) {
  const checks = [];
  for (let page = 1; ; page += 1) {
    const data = await request(`/repos/${repository}/commits/${headSha}/check-runs?check_name=${encodeURIComponent(CHECK_NAME)}&filter=all&per_page=100&page=${page}`, options);
    checks.push(...data.check_runs.filter((check) => checkOwner(check, number)));
    if (data.check_runs.length < 100) break;
  }
  return checks.sort((a, b) => b.id - a.id)[0];
}

async function updateCheck({ repository, checkId, body, ...options }) {
  return request(`/repos/${repository}/check-runs/${positiveId(checkId)}`, { ...options, method: 'PATCH', body });
}

async function completeCheck(options, { conclusion, title, summary }) {
  return updateCheck({
    ...options,
    body: {
      status: 'completed',
      conclusion,
      completed_at: new Date().toISOString(),
      output: { title, summary: summary.slice(0, 60000) },
    },
  });
}

async function changedFiles({ repository, number, ...options }) {
  const files = [];
  for (let page = 1; ; page += 1) {
    const batch = await request(`/repos/${repository}/pulls/${positiveId(number)}/files?per_page=100&page=${page}`, options);
    files.push(...batch);
    if (batch.length < 100) break;
  }
  return files;
}

export async function latestPerformanceRequest({ repository, number, defaultBranch, ...options }) {
  const title = new RegExp(`^Performance request for PR #${positiveId(number)} at ([a-f0-9]{40})$`);
  for (let page = 1; ; page += 1) {
    const data = await request(`/repos/${repository}/actions/workflows/performance-check.yaml/runs?event=workflow_dispatch&branch=${encodeURIComponent(defaultBranch)}&per_page=100&page=${page}`, options);
    const run = data.workflow_runs.find((candidate) => title.test(candidate.display_title)
      && candidate.head_branch === defaultBranch
      && candidate.head_repository?.full_name === repository);
    if (run) {
      return {
        headSha: title.exec(run.display_title)[1],
        requestId: `${positiveId(run.id)}:${positiveId(run.run_attempt)}`,
      };
    }
    if (data.workflow_runs.length < 100) return null;
  }
}

export async function startPerformanceCheck({
  repository, number, headSha, requestId, log = console.log, ...options
}) {
  positiveId(number);
  const externalId = ownerId(number, requestId);
  if (!/^[a-f0-9]{40}$/.test(headSha)) throw new Error('Invalid performance commit');
  const pr = await pullRequest({ repository, number, ...options });
  if (!eligible(pr, repository) || pr.head.sha !== headSha) {
    log('Not starting performance measurement: the request is no longer current or eligible.');
    return;
  }
  const files = await changedFiles({ repository, number, ...options });
  if (pr.changed_files > files.length) throw new Error('Could not inspect every changed file for performance eligibility');
  const paths = files.flatMap((file) => [file.filename, file.previous_filename].filter(Boolean));
  if (!paths.some((path) => path.startsWith('libs/'))) {
    log('No libs/ changes; no performance measurement requested.');
    return;
  }
  const previous = await latestCheck({ repository, number, headSha, ...options });
  if (previous) {
    const previousOwner = checkOwner(previous, number);
    const prior = previousOwner.requestId.split(':').map(BigInt);
    const next = requestId.split(':').map(BigInt);
    if (prior[0] > next[0] || (prior[0] === next[0] && prior[1] > next[1])) {
      log('Not restarting performance measurement for an older request.');
      return;
    }
    if (previousOwner.requestId === requestId
      && (previous.status === 'completed' || measurementRunId(repository, previous, number))) {
      log('This performance request was already handled.');
      return;
    }
  }
  const body = {
    name: CHECK_NAME,
    external_id: externalId,
    details_url: `https://github.com/${repository}/pull/${positiveId(number)}`,
    status: 'in_progress',
    started_at: new Date().toISOString(),
    output: { title: 'Performance measurement requested', summary: 'Preparing the affected-page comparison.' },
  };
  // GitHub retains a completed run's conclusion when it is marked in progress again.
  const check = previous && previous.status !== 'completed'
    ? await updateCheck({ repository, checkId: previous.id, body, ...options })
    : await request(`/repos/${repository}/check-runs`, { ...options, method: 'POST', body: { ...body, head_sha: headSha } });
  const current = { repository, checkId: check.id, ...options };
  try {
    if (!paths.some(isRuntimePath)) {
      await completeCheck(current, {
        conclusion: 'skipped',
        title: 'No runtime changes to measure',
        summary: 'Only documentation or test files changed under libs/.',
      });
      await upsertComment({ repository, number, body: null, ...options });
      log('Performance skipped before browser discovery: no runtime changes.');
      return;
    }
    try {
      await request(`/repos/${repository}/contents/${MEASUREMENT_WORKFLOW}?ref=${encodeURIComponent(pr.base.ref)}`, options);
    } catch (error) {
      if (error.status !== 404) throw error;
      await completeCheck(current, {
        conclusion: 'skipped',
        title: 'Performance measurement is not installed yet',
        summary: `${MEASUREMENT_WORKFLOW} is not available on ${pr.base.ref}; no measurement was made.`,
      });
      await upsertComment({ repository, number, body: null, ...options });
      log('Performance measurement is not installed on the base branch yet.');
      return;
    }
    const dispatched = await request(`/repos/${repository}/actions/workflows/performance-measure.yaml/dispatches`, {
      ...options,
      method: 'POST',
      body: {
        ref: pr.base.ref,
        inputs: {
          pr: String(number),
          head_sha: headSha,
          check_id: String(check.id),
          request_id: requestId,
        },
        return_run_details: true,
      },
    });
    const url = runUrl(repository, dispatched.workflow_run_id);
    await updateCheck({
      ...current,
      body: { details_url: url, external_id: `${externalId}:${positiveId(dispatched.workflow_run_id)}` },
    });
    log(`Measurement requested: ${url}`);
  } catch (error) {
    try {
      await completeCheck(current, {
        conclusion: 'failure',
        title: 'Performance check could not be prepared',
        summary: error.message,
      });
    } catch (publicationError) {
      throw new AggregateError([error, publicationError], 'Performance dispatch and error publication failed');
    }
    throw error;
  }
}

export async function resolvePerformanceReport(parameters) {
  const {
    repository, number, completedRun, reportReady = false, log = console.log, ...options
  } = parameters;
  const pr = await pullRequest({ repository, number, ...options });
  if (completedRun) {
    const origin = measurementRequest(completedRun, repository);
    if (!origin || origin.number !== String(number)) throw new Error('Invalid performance completion request');
    const check = await request(`/repos/${repository}/check-runs/${origin.checkId}`, options);
    const checkIdentity = checkOwner(check, number);
    if (!checkIdentity) throw new Error('The performance run does not own this check');
    if (!eligible(pr, repository) || check.head_sha !== pr.head.sha) {
      await completeCheck({ repository, checkId: check.id, ...options }, {
        conclusion: 'cancelled',
        title: 'Performance request superseded',
        summary: 'The pull request changed or is no longer eligible. This result was not published.',
      });
    } else {
      const linked = measurementRunId(repository, check, number);
      if (checkIdentity.requestId === origin.requestId
        && (!linked || BigInt(completedRun.id) > BigInt(linked))) {
        // Recover a dispatch whose HTTP response was lost after GitHub accepted it.
        await updateCheck({
          repository,
          checkId: check.id,
          ...options,
          body: {
            details_url: runUrl(repository, completedRun.id),
            external_id: `${ownerId(number, origin.requestId)}:${positiveId(completedRun.id)}`,
          },
        });
      }
    }
  }
  if (!eligible(pr, repository)) return null;
  const check = await latestCheck({ repository, number, headSha: pr.head.sha, ...options });
  const runId = measurementRunId(repository, check, number);
  if (!runId) return null;
  const run = await request(`/repos/${repository}/actions/runs/${runId}`, options);
  if (run.status !== 'completed' && !(reportReady && String(completedRun?.id) === runId)) {
    log('The latest performance measurement is still running.');
    return null;
  }
  const owner = measurementRequest(run, repository);
  if (!owner || owner.number !== String(number) || owner.checkId !== String(check.id)
    || checkOwner(check, number).requestId !== owner.requestId) {
    throw new Error('The measurement run does not match the current performance request');
  }
  const conclusion = run.status === 'completed' ? run.conclusion
    : await finishedMeasurementConclusion({ repository, runId, ...options });
  return {
    repository,
    number: String(number),
    headSha: check.head_sha,
    checkId: String(check.id),
    requestId: owner.requestId,
    runId,
    runUrl: runUrl(repository, runId),
    conclusion,
  };
}

const CONCLUSIONS = {
  pass: ['success', 'No performance regression detected on measured pages'],
  skipped: ['skipped', 'No runtime changes to measure'],
  'demo-needed': ['neutral', 'Demo URL needed for performance checks'],
  inconclusive: ['neutral', 'Performance check inconclusive'],
  fail: ['failure', 'Performance regression confirmed'],
};

export async function finishPerformanceCheck(parameters) {
  const { context, report, reportError, log = console.log, ...options } = parameters;
  const {
    repository, number, headSha, checkId, requestId, runUrl: url,
  } = context;
  const check = await latestCheck({ ...options, repository, number, headSha });
  if (String(check?.id) !== String(checkId) || checkOwner(check, number)?.requestId !== requestId
    || measurementRunId(repository, check, number) !== context.runId) {
    log('Not publishing an obsolete performance request.');
    return;
  }
  const pr = await pullRequest({ repository, number, ...options });
  if (!eligible(pr, repository) || pr.head.sha !== headSha) {
    await completeCheck({ repository, checkId, ...options }, {
      conclusion: 'cancelled',
      title: 'Performance request superseded',
      summary: 'The pull request changed or is no longer eligible. This result was not published.',
    });
    return;
  }
  const validReport = report && report.repository === repository
    && String(report.pullRequest) === String(number) && report.headSha === headSha
    && Object.hasOwn(CONCLUSIONS, report.status) && typeof report.body === 'string'
    && (['fail', 'demo-needed'].includes(report.status)
      ? typeof report.comment === 'string' && report.comment.includes(REPORT_MARKER)
      : report.comment === null);
  let result;
  if (context.conclusion === 'cancelled' || context.conclusion === 'timed_out') {
    result = {
      conclusion: context.conclusion,
      title: 'Performance measurement did not finish',
      summary: `The measurement was ${context.conclusion}. No performance verdict is available.`,
    };
  } else if (reportError || !validReport) {
    result = {
      conclusion: 'failure',
      title: 'Performance report unavailable',
      summary: reportError || 'The measurement did not produce a valid report for this pull request and commit.',
    };
  } else {
    const [conclusion, title] = CONCLUSIONS[report.status];
    result = { conclusion, title, summary: report.body };
  }
  await completeCheck({ repository, checkId, ...options }, { ...result, summary: `${result.summary}\n\n[Measurement run](${url})` });
  const body = validReport && !reportError
    && !['cancelled', 'timed_out'].includes(context.conclusion) ? report.comment : null;
  try {
    await upsertComment({ repository, number, body, ...options });
  } catch (error) {
    try {
      await completeCheck({ repository, checkId, ...options }, {
        ...result,
        summary: `${result.summary}\n\nPR feedback could not be updated: ${error.message}`,
      });
    } catch (publicationError) {
      throw new AggregateError([error, publicationError], 'PR feedback and error publication failed');
    }
    throw error;
  }
  log(`${result.title}: ${url}`);
}

export async function cancelPerformanceRequest({
  repository, number, headSha, requestId, checkId, ...options
}) {
  const check = checkId
    ? await request(`/repos/${repository}/check-runs/${positiveId(checkId)}`, options)
    : await latestCheck({ repository, number, headSha, ...options });
  if (!check || check.status === 'completed'
    || checkOwner(check, number)?.requestId !== requestId) return;
  const runId = measurementRunId(repository, check, number);
  if (runId) {
    const run = await request(`/repos/${repository}/actions/runs/${runId}`, options);
    if (run.status !== 'completed') {
      try {
        await request(`/repos/${repository}/actions/runs/${runId}/cancel`, { ...options, method: 'POST' });
      } catch (error) {
        if (error.status !== 409) throw error;
        const current = await request(`/repos/${repository}/actions/runs/${runId}`, options);
        if (current.status !== 'completed') throw error;
      }
    }
  }
  await completeCheck({ repository, checkId: check.id, ...options }, {
    conclusion: 'cancelled',
    title: 'Performance publication cancelled',
    summary: 'The performance request was cancelled before publication finished.',
  });
}
