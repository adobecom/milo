#!/usr/bin/env node
// Before/after performance check for a Milo change. Interleaves cold loads of the same page on both sides
// under each device profile, then writes runs.json, report.json and report.md.
//
//   node .agents/skills/milo-perf-verify/perf.mjs \
//     --page https://main--da-bacom--adobecom.aem.live/some/page [--name "Default tab"] \
//     --milolibs-before stage --milolibs-after my-branch \
//     [--before <url> --after <url>]            # full URLs instead of --page + --milolibs-*
//     [--scenarios scenarios.json]              # several pages: [{ name, page } | { name, before, after }]
//     [--ready-blocks chart,tabs]               # blocks timed as "Block ready" (default: blocks the diff changes)
//     [--local-before-port 6457 --local-after-port 6458]   # both sides ?milolibs=local, each on its own aem up
//     [--runs 5] [--warmup 1] [--viewports mobile,tablet,desktop] [--no-scroll] [--martech off]
//     [--changed origin/stage...HEAD --repo ../milo-after]  # prove the changed libs/ files ran on the after side
//     [--allow-unloaded <block>,...] [--allow-unexercised <path>,...]
//     [--block geo2.adobe.com]                  # abort a host on both sides (one that hangs from this network)
//     [--federal same-origin|as-is]             # federal served like production's same origin (default), or as is
//     [--out tmp/perf/<slug>] [--label-before stage --label-after PR]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PROFILES, withMilolibs, describeProfile } from './lib/profiles.mjs';
import { blocksInMain, measureRun } from './lib/measure.mjs';
import { buildReport, renderMarkdown } from './lib/report.mjs';
import { acquireLock, cpuCount, hostLoad, skillFingerprint } from './lib/host.mjs';

function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    if (k.startsWith('no-')) { o[k.slice(3)] = false; continue; }
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) o[k] = true; else { o[k] = v; i += 1; }
  }
  return o;
}

const a = args(process.argv.slice(2));
if (a.rerender) {
  const { readFileSync } = await import('node:fs');
  const dir = resolve(a.rerender);
  const report = buildReport(JSON.parse(readFileSync(`${dir}/runs.json`, 'utf8')));
  writeFileSync(`${dir}/report.json`, JSON.stringify(report, null, 1));
  // --why <file>: the agent's Why paragraph, placed in the template's one prose slot.
  const why = typeof a.why === 'string' ? readFileSync(resolve(a.why), 'utf8') : undefined;
  writeFileSync(`${dir}/report.md`, renderMarkdown(report, { why }));
  process.stdout.write(`verdict: ${report.verdict.toUpperCase()}  ${report.summary}\n`);
  process.exit(0);
}
const martech = typeof a.martech === 'string' ? a.martech : null;
// A scenario is one before/after pair of URLs. --scenarios <file.json> lists several (each { name, page } or
// { name, before, after }; the --milolibs-* and --local-*-port flags apply to every `page`); otherwise the
// command line describes one.
const sideUrl = (page, side) => withMilolibs(page, a[`milolibs-${side}`] || (a[`local-${side}-port`] ? 'local' : null), martech);
let scenarioSpecs;
if (a.scenarios) {
  const { readFileSync } = await import('node:fs');
  scenarioSpecs = JSON.parse(readFileSync(resolve(a.scenarios), 'utf8'));
} else scenarioSpecs = [{ name: a.name || 'Test page', before: a.before, after: a.after, page: a.page }];
const scenarios = scenarioSpecs.map((s, i) => ({
  name: s.name || `Scenario ${i + 1}`,
  before: s.before || (s.page && sideUrl(s.page, 'before')),
  after: s.after || (s.page && sideUrl(s.page, 'after')),
}));
for (const s of scenarios) {
  if (!s.before || !s.after) {
    process.stderr.write(`${s.name}: need --before and --after, or --page with --milolibs-before/--milolibs-after (or --local-*-port)\n`);
    process.exit(2);
  }
  if (s.before === s.after && !a['local-before-port']) {
    process.stderr.write(`${s.name}: before and after are the same URL; nothing would be compared\n`);
    process.exit(2);
  }
}
const runs = Number(a.runs ?? 5);
const warmup = Number(a.warmup ?? 1);
const viewports = String(a.viewports || 'mobile,tablet,desktop').split(',').map((v) => v.trim()).filter(Boolean);
const badArgs = [
  ...viewports.filter((v) => !PROFILES[v]).map((v) => `unknown viewport "${v}" (known: ${Object.keys(PROFILES).join(', ')})`),
  ...(viewports.length ? [] : ['no viewport to measure']),
  ...(Number.isInteger(runs) && runs >= 1 ? [] : [`--runs must be a whole number of at least 1 (got ${a.runs})`]),
  ...(Number.isInteger(warmup) && warmup >= 0 ? [] : [`--warmup must be a whole number of at least 0 (got ${a.warmup})`]),
];
if (badArgs.length) { process.stderr.write(`${badArgs.join('\n')}\n`); process.exit(2); }
const out = resolve(a.out || `tmp/perf/${Date.now()}`);
mkdirSync(out, { recursive: true });
const port = (side) => (a[`local-${side}-port`] ? Number(a[`local-${side}-port`]) : null);
const label = { before: a['label-before'] || 'before', after: a['label-after'] || 'after' };
for (const s of scenarios) {
  s.sides = Object.fromEntries(['before', 'after'].map((side) => [side, { url: s[side], port: port(side), label: label[side] }]));
}

const log = (m) => process.stdout.write(`${m}\n`);
const { waitedMs } = await acquireLock({ log });
const browser = await chromium.launch({ args: ['--disable-features=HttpsUpgrades', '--no-default-browser-check'] });
const block = String(a.block || '').split(',').map((s) => s.trim()).filter(Boolean);
const federal = a.federal === 'as-is' ? 'as-is' : 'same-origin';
const all = {
  meta: {
    // before/after/blocks are the first scenario's, for readers of single-scenario reports (fixcheck, perf-short).
    before: scenarios[0].sides.before, after: scenarios[0].sides.after,
    runs, warmup, viewports, block, federal, scroll: a.scroll !== false, startedAt: new Date().toISOString(),
    profiles: Object.fromEntries(viewports.map((v) => [v, describeProfile(v)])),
    host: { cpus: cpuCount(), loadBefore: hostLoad(), waitedMs }, skill: skillFingerprint(),
  },
  runs: [],
};

// The blocks the page authors (blocksInMain). A block that was refused or never loaded changes the page's height,
// requests and shifts: not measurable.
const authoredOf = async (url) => {
  let res;
  try { res = await fetch(url); } catch (e) { return { error: `cannot fetch ${url}: ${e.message}` }; }
  if (!res.ok) return { error: `${url} answers HTTP ${res.status}${res.status === 401 ? ' (needs sign-in; perf.mjs cannot sign in: use a milo draft or a published page)' : ''}` };
  return { blocks: blocksInMain(await res.text()) };
};
const allowUnloaded = String(a['allow-unloaded'] || '').split(',').filter(Boolean);
// --changed <git range> (run in --repo, the after side's checkout): every changed libs/ JS or CSS file must be
// requested by the after side of at least one scenario, or the change's logic never ran and the numbers say
// nothing about it.
let changedFiles = [];
if (a.changed) {
  const { execFileSync } = await import('node:child_process');
  changedFiles = execFileSync('git', ['-C', resolve(a.repo || '.'), 'diff', '--name-only', '--diff-filter=AMR', a.changed], { encoding: 'utf8' })
    .split('\n').filter((f) => /^libs\/.*\.(m?js|css)$/.test(f) && !/\.test\.|\/test\//.test(f));
}
const allowUnexercised = String(a['allow-unexercised'] || '').split(',').map((s) => s.trim().replace(/^\/+/, '')).filter(Boolean);
const expectRequests = String(a['expect-request'] || '').split(',').map((s) => s.trim()).filter(Boolean);
all.meta.expectRequests = expectRequests;
const requested = (r, p) => r.requests.some((q) => {
  try {
    const u = new URL(q.url);
    return !!r.miloOrigin && u.pathname === p && u.origin === r.miloOrigin
      && !q.failed && q.endMs != null && q.status != null && q.status >= 200 && q.status < 400;
  } catch { return false; }
});
// A verdict is only about this PR if the code under test actually ran. Prove it from the diff (--changed, needs
// the after side checked out) or from explicit URLs (--expect-request, which also works in remote mode), or say
// out loud that nothing was asserted (--no-changed) and let the report carry that warning. args() reads any
// --no-<x> as x: false, so --no-changed arrives as `changed === false`.
if (!changedFiles.length && !expectRequests.length && a.changed !== false) {
  process.stderr.write('not measurable: nothing proves the code under test ran. Pass --changed <git range> --repo <after checkout>, or --expect-request /libs/.../x.js,/libs/.../x.css (remote mode), or --no-changed to skip the proof (the report will say the change was not asserted).\n');
  await browser.close();
  process.exit(2);
}
if (warmup < 1 && (changedFiles.length || expectRequests.length)) {
  process.stderr.write('--warmup 0 skips the warm-up load that proves the changed code ran; use --warmup 1 or more.\n');
  await browser.close();
  process.exit(2);
}
const mustRun = [...changedFiles.filter((f) => !allowUnexercised.some((x) => f.includes(x))).map((f) => `/${f}`), ...expectRequests];
// The commit the after side measured, when its checkout is known: a perf short binds its video to it.
if (a.repo) {
  const { execFileSync } = await import('node:child_process');
  try { all.meta.afterHead = execFileSync('git', ['-C', resolve(a.repo), 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { /* not a checkout */ }
}
all.meta.changed = { range: a.changed || null, files: changedFiles, allowed: allowUnexercised, asserted: !!(a.changed || expectRequests.length), expectedRequests: expectRequests };
// "Block ready": the blocks whose code the PR changes (libs/blocks/<x>/, libs/c2/blocks/<x>/), or --ready-blocks.
const blockOfPath = (p) => p.match(/(?:^|\/)libs\/(?:c2\/)?blocks\/([^/]+)\//)?.[1];
all.meta.readyBlocks = a['ready-blocks']
  ? String(a['ready-blocks']).split(',').map((s) => s.trim()).filter(Boolean)
  : [...new Set([...changedFiles, ...expectRequests].map(blockOfPath).filter(Boolean))];
for (const s of scenarios) {
  s.blocks = {};
  for (const side of ['before', 'after']) {
    const got = await authoredOf(s.sides[side].url);
    if (got.error) { process.stderr.write(`not measurable: ${s.name}, ${side}: ${got.error}\n`); await browser.close(); process.exit(2); }
    s.blocks[side] = got.blocks;
  }
}
all.meta.blocks = scenarios[0].blocks;
all.meta.scenarios = scenarios.map((s) => ({ name: s.name, before: s.sides.before, after: s.sides.after, blocks: s.blocks }));
const blockProblems = (s, side, r) => {
  if (!r.blocks) return [];
  const failed = r.blocks.failed.map((b) => `${b.name} refused (${b.reason})`);
  const missing = s.blocks[side].filter((n) => !r.blocks.loaded.includes(n) && !r.blocks.failed.some((b) => b.name === n)).map((n) => `${n} did not load`);
  return [...failed, ...missing].filter((m) => !allowUnloaded.some((n) => m.startsWith(`${n} `)));
};
// The window waits for the authored blocks to decorate; one excused with --allow-unloaded never will.
const waitFor = (s, side) => s.blocks[side].filter((n) => !allowUnloaded.includes(n));
const measurePair = async (s, si, vp, i) => {
  const order = i % 2 ? ['after', 'before'] : ['before', 'after'];
  for (const side of order) {
    const r = await measureRun(browser, { url: s.sides[side].url, profile: vp, localPort: s.sides[side].port, scroll: a.scroll !== false, block, federal, blocks: waitFor(s, side) });
    r.side = side; r.run = i; r.scenario = si;
    const bad = blockProblems(s, side, r);
    if (side === 'after') for (const p of s.exercised) if (!requested(r, p)) bad.push(`${p} (changed) was never requested`);
    if (bad.length) r.blockProblems = bad;
    all.runs.push(r);
    const pre = r.requests.filter((q) => q.preLcp).length;
    log(`${vp} ${s.name} ${side} #${i + 1}: LCP ${r.lcp?.t ?? '-'} ms  CLS ${r.cls.load}/${r.cls.withScroll}  TBT ${r.tbt ?? '-'} ms  pre-LCP req ${pre}/${r.requests.length}${r.navError ? `  ERROR ${r.navError}` : ''}${r.traceError ? `  (${r.traceError})` : ''}`);
  }
};
const stop = async (m) => { process.stderr.write(`not measurable: ${m}\n`); await browser.close(); process.exit(2); };

for (const [vi, vp] of viewports.entries()) {
  // Warm up every scenario first, so the first viewport can prove the changed code ran before any measured load.
  for (const s of scenarios) {
    s.exercised ??= new Set();
    for (let w = 0; w < warmup; w += 1) {
      for (const side of ['before', 'after']) {
        log(`warm-up ${vp} ${s.name} ${side}`);
        const wr = await measureRun(browser, { url: s.sides[side].url, profile: vp, localPort: s.sides[side].port, scroll: false, trace: false, block, federal, blocks: waitFor(s, side) });
        const bad = blockProblems(s, side, wr);
        if (bad.length) await stop(`${s.name}, ${side} (${vp}): ${bad.join('; ')}. Author the test page with the changed blocks on its foundation (milo-local-testpage checks that) or pass --allow-unloaded <block> with the reason it is not part of the change.`);
        if (side === 'after') mustRun.filter((p) => requested(wr, p)).forEach((p) => s.exercised.add(p));
      }
    }
  }
  if (vi === 0 && mustRun.length) {
    // A scenario that runs none of the changed code measures nothing about the PR.
    const idle = scenarios.find((s) => !s.exercised.size);
    if (idle) await stop(`${idle.name} never requests the changed code (${mustRun.join(', ')}). Drop it, or build a page that runs it (milo-local-testpage).`);
    // Together the scenarios must run every changed file; one that only loads on interaction needs --allow-unexercised.
    const missed = mustRun.filter((p) => !scenarios.some((s) => s.exercised.has(p)));
    if (missed.length) await stop(`no scenario requests ${missed.join(', ')}. Add a scenario that runs it (milo-local-testpage), or pass --allow-unexercised ${missed.map((p) => p.replace(/^\//, '')).join(',')} once you've checked it is off the load path.`);
  }
  for (const [si, s] of scenarios.entries()) {
    for (let i = 0; i < runs; i += 1) await measurePair(s, si, vp, i);
  }
}
all.meta.exercised = scenarios.map((s) => [...s.exercised]);
await browser.close();
all.meta.host.loadAfter = hostLoad();

writeFileSync(`${out}/runs.json`, JSON.stringify(all, null, 1));
const report = buildReport(all);
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
writeFileSync(`${out}/report.md`, renderMarkdown(report));
log(`\nverdict: ${report.verdict.toUpperCase()}  ${report.summary}`);
log(`wrote ${out}/report.md, report.json, runs.json`);
