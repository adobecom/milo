// Runs one perf-ab measurement (see measurePage in engine.js). It is a separate process because
// Node reads NODE_EXTRA_CA_CERTS, which makes perf-ab trust the local source server, only at
// startup.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [specFile, out, toolsDir, shard = '0', shards = '1'] = process.argv.slice(2);
const lib = (name) => import(pathToFileURL(join(toolsDir, 'lib', 'pagespeed', name)).href);

function fail(error) {
  console.error(error);
  // measurePage reports this line as the reason.
  console.error(`perf-tools failed: ${String(error?.message || error).split('\n')[0].slice(0, 300)}`);
}

// Lighthouse polls for CPU idle from a timer without handling the promise, so a page that
// navigates or closes during the poll rejects outside the run and would end this process, losing
// the finished pairs. The load itself still ends: the load timeout stops the wait, or perf-tools
// rejects and retries the load.
process.on('unhandledRejection', (reason) => {
  const message = String(reason?.message || reason);
  if (/^Protocol error\b/.test(message)) {
    console.warn(`perf-tools: ignored a Lighthouse error outside the run: ${message}`);
    return;
  }
  fail(reason);
  process.exit(1);
});

// The first load on a fresh runner is slower (cold disk and DNS caches), which would penalize
// the variant that the first pair loads first. One discarded load of the page absorbs that.
async function warmUp(runJob, options) {
  const dir = mkdtempSync(join(tmpdir(), 'perf-warmup-'));
  try {
    const { after } = options.spec.variants;
    const spec = { ...options.spec, runs: 1, names: ['after'], variants: { after } };
    console.log('perf-tools: warm-up load (not measured)');
    await runJob({ ...options, spec, pair: 1, out: dir, attempts: 1 });
  } catch (error) {
    console.warn(`perf-tools: warm-up load failed: ${error?.message || error}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

try {
  const [{ runLocal }, { runJob }] = await Promise.all([lib('local.mjs'), lib('job.mjs')]);
  const spec = JSON.parse(readFileSync(specFile, 'utf8'));
  const assigned = (pair) => (pair - 1) % Number(shards) === Number(shard);
  let warm = false;
  const results = await runLocal({
    spec,
    out,
    root: toolsDir,
    warn: (message) => {
      // Assigned pair errors are logged below; the upstream summary includes other jobs' pairs.
      const pairSummary = /^perf-ab local aggregate (?:partial|failed): pair\d+: /.test(message);
      if (Number(shards) === 1 || !pairSummary) {
        console.warn(message);
      }
    },
    measurePair: async (options) => {
      // The pairs of a page are split between parallel jobs; each keeps its pair numbers, so the
      // before/after order still alternates across all pairs. Other jobs' pairs are not warnings.
      if (!assigned(options.pair)) return { status: 'ok' };
      if (!warm) {
        warm = true;
        await warmUp(runJob, options);
      }
      // A rejected load (for example a warm first document) is retried once with a fresh browser.
      return runJob({ ...options, attempts: 2 });
    },
  });
  const pairs = results.pairs.filter(({ index }) => assigned(index));
  const failed = pairs.filter(({ error }) => error);
  failed.forEach(({ index, error }) => console.warn(`perf-tools: pair${index}: ${error}`));
  console.log(`perf-tools: ${pairs.length - failed.length}/${pairs.length} assigned pairs completed`);
} catch (error) {
  fail(error);
  process.exitCode = 1;
}
