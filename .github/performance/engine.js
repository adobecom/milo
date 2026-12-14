// Measures one page with adobecom/perf-tools (perf-ab): paired cold Lighthouse loads of the real
// page, with the Milo files of each side swapped in by perf-ab's proxy. The files are served from
// a local HTTPS server because perf-ab only accepts https source URLs.
import { execFileSync, spawn } from 'node:child_process';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { libsPaths, pageUrl, selectPairs, selectRuns } from './core.js';

const WORKER = fileURLToPath(new URL('./engine-worker.js', import.meta.url));
const METRIC_KEYS = { lcp: 'LCP', cls: 'CLS', tbt: 'TBT', fcp: 'FCP' };
// local-results-not-comparable: always present in local perf-ab runs (not comparable with
// perf-ab's own US runners). environment-variability: the CPU benchmark spread, which
// evaluateResult already handles by discarding pairs from unusually slow runs.
const IGNORED_WARNINGS = ['local-results-not-comparable', 'environment-variability'];
const FAILURE = /^perf-tools failed: (.*)$/m;
// Lighthouse explains its error codes at length, as in "SI (Chrome didn't collect any
// screenshots ... (SPEEDINDEX_OF_ZERO))": the code is enough.
const LIGHTHOUSE_EXPLANATION = /\s*\([^()]*\(([A-Z][A-Z0-9_]+)\)\)/g;

export function conciseError(error) {
  return String(error || 'unknown error')
    .replace(/^pair job failed:\s*/, '')
    .replace(LIGHTHOUSE_EXPLANATION, ' ($1)')
    .slice(0, 200);
}

export const inShard = (index, { shard = 0, shards = 1 } = {}) => (index - 1) % shards === shard;

/** Why perf-tools measured nothing: each distinct pair error once, most frequent first. */
export function failureReason(results, job) {
  const pairs = (results?.pairs || []).filter((pair) => inShard(pair.index, job));
  const counts = new Map();
  pairs.filter((pair) => pair.error).forEach((pair) => {
    const message = conciseError(pair.error);
    counts.set(message, (counts.get(message) || 0) + 1);
  });
  if (!counts.size) return conciseError(results?.error || results?.errorKind);
  return [...counts]
    .sort((x, y) => y[1] - x[1])
    .map(([message, count]) => `${count} of ${pairs.length} pairs: ${message}`)
    .join('; ');
}

export function createCertificate(dir) {
  const keyFile = join(dir, 'key.pem');
  const certFile = join(dir, 'cert.pem');
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=127.0.0.1',
    '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', keyFile, '-out', certFile,
  ], { stdio: 'ignore' });
  return { keyFile, certFile, key: readFileSync(keyFile), cert: readFileSync(certFile) };
}

// Serves GET /<hash> without a content-type, so perf-ab derives it from the file extension.
export function startSourceServer({ files, key, cert }) {
  const server = createServer({ key, cert }, (req, res) => {
    const body = req.method === 'GET' ? files.get(req.url.slice(1)) : undefined;
    if (!body) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { 'content-length': body.length });
    res.end(body);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({
      origin: `https://127.0.0.1:${server.address().port}`,
      close: () => new Promise((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
    }));
  });
}

export function buildSpec({
  url, manifest, origin, afterOnly = false, runs, device = 'mobile',
}) {
  const sources = (side) => Object.fromEntries(Object.entries(manifest[side] || {})
    .map(([path, hash]) => [path, `${origin}/${hash}`]));
  const variants = { after: { url, sources: sources('after') } };
  if (!afterOnly) variants.before = { url, sources: sources('before') };
  return { version: 1, runs, device, names: afterOnly ? ['after'] : ['before', 'after'], variants };
}

function metricsFrom(values) {
  return Object.fromEntries(Object.entries(METRIC_KEYS)
    .map(([key, name]) => [key, values?.[name] ?? null]));
}

// perf-ab pairs (1-based, "before"/"after") become runs of variants a/b, as evaluateResult expects.
export function runsFromResults(results, { afterOnly = false, shard = 0, shards = 1 } = {}) {
  const sides = afterOnly ? [['b', 'after']] : [['a', 'before'], ['b', 'after']];
  const pairs = (results?.pairs || []).filter((pair) => inShard(pair.index, { shard, shards }));
  return pairs.flatMap((pair) => sides.map(([variant, name]) => {
    const ok = Boolean(pair[name] && !pair.error);
    return {
      variant,
      pair: pair.index - 1,
      shard,
      ok,
      error: ok ? undefined : conciseError(pair.error || `no ${name} metrics`),
      metrics: ok ? metricsFrom(pair[name]) : undefined,
      benchmarkIndex: pair.job?.benchmarkIndexes?.[name] ?? null,
    };
  }));
}

export function pageDiagnostics(lhr, origin) {
  const nodes = [];
  const visit = (value) => {
    if (!value || typeof value !== 'object') return;
    if (value.type === 'node') {
      nodes.push(value);
      return;
    }
    Object.values(value).forEach(visit);
  };
  visit(lhr.audits?.['lcp-breakdown-insight']?.details);
  const node = nodes.find((item) => typeof item.selector === 'string' && item.selector);
  const network = lhr.audits?.['network-requests']?.details;
  const items = Array.isArray(network?.items) ? network.items : null;
  const lcpTs = lhr.audits?.metrics?.details?.items?.[0]?.observedLargestContentfulPaintTs;
  const startTs = network?.debugData?.networkStartTimeTs;
  const cutoff = (lcpTs - startTs) / 1000;
  const timed = items && Number.isFinite(lcpTs) && Number.isFinite(startTs) && cutoff >= 0
    && items.every((item) => Number.isFinite(item.networkRequestTime)
      && item.networkRequestTime >= 0);
  const before = timed ? items.filter((item) => item.networkRequestTime <= cutoff) : null;
  const settings = lhr.configSettings;
  return {
    lcpElement: node ? { selector: node.selector, path: node.path, snippet: node.snippet } : null,
    requestsBeforeLcp: before ? before.length : null,
    libsBeforeLcp: before ? libsPaths(before.map((item) => item.url), origin) : null,
    libsRequested: items ? libsPaths(items.map((item) => item.url), origin) : null,
    profile: settings ? {
      formFactor: settings.formFactor,
      width: settings.screenEmulation?.width,
      height: settings.screenEmulation?.height,
      deviceScaleFactor: settings.screenEmulation?.deviceScaleFactor,
      cpuSlowdownMultiplier: settings.throttling?.cpuSlowdownMultiplier,
      throttlingMethod: settings.throttlingMethod,
    } : null,
  };
}

/** Read after all timed loads finish, so diagnostics do not instrument the measured page. */
export function readRunArtifacts(results, out, origin) {
  const records = (results?.runs || []).map((run) => {
    const record = {
      pair: run.pair,
      variant: run.variant,
      sourcesServed: [],
      lcpElement: null,
      requestsBeforeLcp: null,
      libsBeforeLcp: null,
      libsRequested: null,
      newMiloPaths: null,
      boundaryCrossings: null,
    };
    if (!run.dir) {
      record.sourceError = 'perf-tools did not record the run directory';
      return record;
    }
    try {
      const meta = JSON.parse(readFileSync(join(out, run.dir, 'run.json'), 'utf8'));
      if (!Array.isArray(meta.sourcesServed)
        || meta.sourcesServed.some((path) => typeof path !== 'string')) {
        throw new Error('run.json has no valid sourcesServed list');
      }
      record.sourcesServed = meta.sourcesServed;
      record.documentGeo = meta.documentGeo?.status || null;
    } catch (error) {
      record.sourceError = conciseError(error.message);
    }
    try {
      const lhr = JSON.parse(readFileSync(join(out, run.dir, 'report.json'), 'utf8'));
      Object.assign(record, pageDiagnostics(lhr, origin));
    } catch (error) {
      record.diagnosticsError = conciseError(error.message);
    }
    return record;
  });
  records.filter((record) => record.variant === 'after').forEach((after) => {
    const before = records.find((record) => record.pair === after.pair
      && record.variant === 'before');
    if (before?.libsRequested && after.libsRequested) {
      after.newMiloPaths = after.libsRequested
        .filter((path) => !before.libsRequested.includes(path));
    }
    if (before?.libsBeforeLcp && after.libsBeforeLcp && before.libsRequested) {
      after.boundaryCrossings = after.libsBeforeLcp
        .filter((path) => !before.libsBeforeLcp.includes(path)
          && before.libsRequested.includes(path));
    }
  });
  records.forEach((record) => {
    delete record.libsBeforeLcp;
    delete record.libsRequested;
  });
  return records;
}

export function engineWarnings(results) {
  const seen = new Set();
  return [...(results?.warnings || []), ...(results?.sourceWarnings || [])]
    .filter((warning) => warning?.kind && !IGNORED_WARNINGS.includes(warning.kind))
    .filter((warning) => !seen.has(warning.kind) && seen.add(warning.kind))
    .map((warning) => ({ kind: warning.kind, message: String(warning.message || '').slice(0, 300) }));
}

// NODE_EXTRA_CA_CERTS holds one file and is read only at startup, so a set bundle is extended.
function trustBundle(dir, certFile) {
  const existing = process.env.NODE_EXTRA_CA_CERTS;
  if (!existing || !existsSync(existing)) return certFile;
  const bundle = join(dir, 'bundle.pem');
  writeFileSync(bundle, `${readFileSync(existing, 'utf8')}\n${readFileSync(certFile, 'utf8')}`);
  return bundle;
}

export function runWorker({
  specFile, out, toolsDir, caFile, timeoutMs, shard = 0, shards = 1,
}) {
  return new Promise((resolve) => {
    const args = [WORKER, specFile, out, toolsDir, String(shard), String(shards)];
    const child = spawn(process.execPath, args, {
      cwd: toolsDir,
      env: { ...process.env, NODE_EXTRA_CA_CERTS: caFile },
      stdio: ['ignore', 'inherit', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      process.stderr.write(chunk);
      stderr = `${stderr}${chunk}`.slice(-8000);
    });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
    }, timeoutMs);
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ code: null, error: error.message });
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, timedOut, failure: stderr.match(FAILURE)?.[1] });
    });
  });
}

export function loadSources(dir, manifest) {
  const hashes = new Set([
    ...Object.values(manifest.before || {}),
    ...Object.values(manifest.after || {}),
  ]);
  return new Map([...hashes].map((hash) => [hash, readFileSync(join(dir, hash))]));
}

export async function measurePage({
  entry, manifest, files, config, toolsDir, workDir, log = () => {},
}) {
  const afterOnly = entry.kind === 'after-only';
  const job = { shard: entry.shard || 0, shards: entry.shards || 1 };
  const result = {
    id: entry.id,
    round: entry.round,
    shard: job.shard,
    shards: job.shards,
    kind: entry.kind,
    gate: entry.gate,
    url: entry.url,
    runs: [],
    served: [],
    diagnostics: [],
    warnings: [],
  };
  mkdirSync(workDir, { recursive: true });
  const certDir = mkdtempSync(join(tmpdir(), 'perf-sources-'));
  let server;
  try {
    const { key, cert, certFile } = createCertificate(certDir);
    server = await startSourceServer({ files, key, cert });
    const spec = buildSpec({
      url: pageUrl(entry.url, config),
      manifest,
      origin: server.origin,
      afterOnly,
      runs: config.pairs,
      device: entry.device,
    });
    const specFile = join(workDir, 'spec.json');
    writeFileSync(specFile, `${JSON.stringify(spec, null, 2)}\n`);
    const out = join(workDir, 'perf-ab');
    const count = Array.from({ length: config.pairs }, (_, i) => i + 1)
      .filter((index) => inShard(index, job)).length;
    log(`${entry.id}: measuring ${spec.variants.after.url} on ${entry.device} with perf-tools (${count} of ${config.pairs} ${afterOnly ? 'runs' : 'pairs'})`);
    const exit = await runWorker({
      specFile,
      out,
      toolsDir,
      caFile: trustBundle(certDir, certFile),
      timeoutMs: config.engineTimeoutMinutes * 60000,
      ...job,
    });
    const resultsFile = join(out, 'results.json');
    if (!existsSync(resultsFile)) {
      let reason = exit.failure || exit.error || `exit code ${exit.code}`;
      if (exit.timedOut) reason = `no result after ${config.engineTimeoutMinutes} minutes`;
      result.error = `perf-tools did not finish (${reason})`;
      return result;
    }
    const results = JSON.parse(readFileSync(resultsFile, 'utf8'));
    result.runs = runsFromResults(results, { afterOnly, ...job });
    // perf-tools reports the pairs of the other jobs as missing; only this job's pairs count.
    const failed = (results.pairs || []).some((pair) => inShard(pair.index, job) && pair.error);
    let status = failed ? 'partial' : 'ok';
    if (results.status === 'failed') status = 'failed';
    result.engine = {
      status,
      error: failed ? failureReason(results, job).slice(0, 500) : undefined,
      rejected: results.rejected?.length || 0,
      lighthouseVersion: results.lighthouseVersion,
      chromeVersion: results.chromeVersion,
    };
    const usable = afterOnly ? selectRuns(result.runs, config).valid
      : selectPairs(result.runs, config).valid.flatMap((pair) => [pair.a, pair.b]);
    const keys = new Set(usable.map((run) => `${run.pair + 1}:${run.variant === 'a' ? 'before' : 'after'}`));
    const artifacts = readRunArtifacts(results, out, new URL(entry.url).origin)
      .filter((record) => keys.has(`${record.pair}:${record.variant}`));
    result.diagnostics = artifacts;
    const diagnosticWarnings = artifacts
      .filter((record) => record.diagnosticsError || !record.lcpElement
        || record.requestsBeforeLcp === null)
      .map((record) => ({
        kind: 'diagnostics-unavailable',
        message: `${record.variant} pair ${record.pair}: ${record.diagnosticsError || 'LCP element or request timing unavailable'}`,
      }));
    const warnings = [...(results.warnings || []), ...diagnosticWarnings];
    result.warnings = engineWarnings({ ...results, warnings });
    const served = new Set(artifacts.filter((record) => record.variant === 'after')
      .flatMap((record) => record.sourcesServed));
    result.served = (manifest.changed || []).filter((path) => served.has(path));
    if (results.status === 'failed') {
      result.error = `perf-tools could not measure the page: ${failureReason(results, job).slice(0, 300)}`;
    } else if (artifacts.length !== keys.size || artifacts.some((record) => record.sourceError)) {
      const reason = artifacts.find((record) => record.sourceError)?.sourceError || 'missing accepted run';
      result.error = `source request metadata is unavailable: ${reason}`;
    } else if (usable.length && !result.served.length) {
      result.error = 'the changed files were not requested during usable after loads';
    }
    return result;
  } catch (error) {
    result.error = `measurement crashed: ${String(error.message).slice(0, 300)}`;
    return result;
  } finally {
    await server?.close();
    rmSync(certDir, { recursive: true, force: true });
  }
}
