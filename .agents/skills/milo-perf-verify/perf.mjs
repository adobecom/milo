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
//     [--thorough]                              # 5 runs + a warm-up per viewport (default: quick, 2 runs, see below)
//     [--runs 2] [--max-runs 5] [--warmup 1] [--viewports mobile,tablet,desktop] [--no-scroll] [--martech off]
//     [--changed origin/stage...HEAD --repo ../milo-after]  # prove the changed libs/ files ran on the after side
//     [--allow-unloaded <block>,...] [--allow-unexercised <path>,...]
//     [--block geo2.adobe.com]                  # abort a host on both sides (one that hangs from this network)
//     [--federal same-origin|as-is]             # federal served like production's same origin (default), or as is
//     [--out tmp/perf/<slug>] [--label-before stage --label-after PR]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PROFILES, withMilolibs, describeProfile } from './lib/profiles.mjs';
import { measureRun } from './lib/measure.mjs';
import { buildReport, renderMarkdown, decidingCells } from './lib/report.mjs';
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
  writeFileSync(`${dir}/report.md`, renderMarkdown(report));
  process.stdout.write(`verdict: ${report.verdict.toUpperCase()}  ${report.summary}\n`);
  process.exit(0);
}
const martech = a.martech ?? 'off';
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
// Quick (default): 2 loads per side, one warm-up per side per scenario, a faster scroll pass, and more loads only
// for a cell that decides the verdict. --thorough: 5 loads and a warm-up per viewport, nothing adaptive.
const mode = a.thorough ? 'thorough' : 'quick';
const runs = Number(a.runs || (mode === 'quick' ? 2 : 5));
const maxRuns = mode === 'quick' ? Math.max(runs, Number(a['max-runs'] || 5)) : runs;
const warmup = Number(a.warmup ?? 1);
const scrollOpts = mode === 'quick' ? { scrollPauseMs: 150, scrollCapMs: 5000 } : {};
const viewports = String(a.viewports || 'mobile,tablet,desktop').split(',').filter((v) => PROFILES[v]);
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
    mode, runs, maxRuns, warmup, viewports, block, federal, scroll: a.scroll !== false, startedAt: new Date().toISOString(),
    profiles: Object.fromEntries(viewports.map((v) => [v, describeProfile(v)])),
    host: { cpus: cpuCount(), loadBefore: hostLoad(), waitedMs }, skill: skillFingerprint(),
  },
  runs: [],
};

// The blocks the page authors (first class of each div with a class in <main>; EDS markup has no other).
// A block that was refused or never loaded changes the page's height, requests and shifts: not measurable.
const authoredOf = async (url) => {
  const html = await (await fetch(url)).text();
  const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  return [...new Set([...main.matchAll(/<div class="([a-z0-9-]+)/g)].map((x) => x[1]))].filter((n) => !n.endsWith('-metadata'));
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
const allowUnexercised = String(a['allow-unexercised'] || '').split(',').filter(Boolean);
const expectRequests = String(a['expect-request'] || '').split(',').map((s) => s.trim()).filter(Boolean);
all.meta.expectRequests = expectRequests;
const requested = (r, p) => r.requests.some((q) => { try { return new URL(q.url).pathname === p; } catch { return false; } });
// A verdict is only about this PR if the code under test actually ran. Prove it from the diff (--changed, needs
// the after side checked out) or from explicit URLs (--expect-request, which also works in remote mode), or say
// out loud that nothing was asserted (--no-changed) and let the report carry that warning.
if (!changedFiles.length && !expectRequests.length && !a['no-changed']) {
  process.stderr.write('not measurable: nothing proves the code under test ran. Pass --changed <git range> --repo <after checkout>, or --expect-request /libs/.../x.js,/libs/.../x.css (remote mode), or --no-changed to skip the proof (the report will say the change was not asserted).\n');
  await browser.close();
  process.exit(2);
}
const mustRun = [...changedFiles.filter((f) => !allowUnexercised.some((x) => f.includes(x))).map((f) => `/${f}`), ...expectRequests];
all.meta.changed = { range: a.changed || null, files: changedFiles, allowed: allowUnexercised, asserted: !!(a.changed || expectRequests.length), expectedRequests: expectRequests };
// "Block ready": the blocks whose code the PR changes (libs/blocks/<x>/, libs/c2/blocks/<x>/), or --ready-blocks.
const blockOfPath = (p) => p.match(/(?:^|\/)libs\/(?:c2\/)?blocks\/([^/]+)\//)?.[1];
all.meta.readyBlocks = a['ready-blocks']
  ? String(a['ready-blocks']).split(',').map((s) => s.trim()).filter(Boolean)
  : [...new Set([...changedFiles, ...expectRequests].map(blockOfPath).filter(Boolean))];
for (const s of scenarios) {
  s.blocks = {};
  for (const side of ['before', 'after']) s.blocks[side] = await authoredOf(s.sides[side].url);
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
    const r = await measureRun(browser, { url: s.sides[side].url, profile: vp, localPort: s.sides[side].port, scroll: a.scroll !== false, block, federal, blocks: waitFor(s, side), ...scrollOpts });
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
  for (const [si, s] of scenarios.entries()) {
    s.exercised ??= new Set();
    for (let w = 0; w < (mode === 'quick' && vi > 0 ? 0 : warmup); w += 1) {
      for (const side of ['before', 'after']) {
        log(`warm-up ${vp} ${s.name} ${side}`);
        const wr = await measureRun(browser, { url: s.sides[side].url, profile: vp, localPort: s.sides[side].port, scroll: false, trace: false, block, federal, blocks: waitFor(s, side) });
        const bad = blockProblems(s, side, wr);
        if (bad.length) await stop(`${s.name}, ${side} (${vp}): ${bad.join('; ')}. Author the test page with the changed blocks on its foundation (milo-local-testpage checks that) or pass --allow-unloaded <block> with the reason it is not part of the change.`);
        if (side === 'after') mustRun.filter((p) => requested(wr, p)).forEach((p) => s.exercised.add(p));
      }
    }
    // A scenario that runs none of the changed code measures nothing about the PR.
    if (vi === 0 && mustRun.length && !s.exercised.size) await stop(`${s.name} never requests the changed code (${mustRun.join(', ')}). Drop it, or build a page that runs it (milo-local-testpage).`);
    for (let i = 0; i < runs; i += 1) await measurePair(s, si, vp, i);
  }
  // Together the scenarios must run every changed file; one that only loads on interaction needs --allow-unexercised.
  if (vi === 0) {
    const missed = mustRun.filter((p) => !scenarios.some((s) => s.exercised.has(p)));
    if (missed.length) await stop(`no scenario requests ${missed.join(', ')}. Add a scenario that runs it (milo-local-testpage), or pass --allow-unexercised <path> once you've checked it is off the load path.`);
  }
}
// One escalation round: more loads only where a near-floor cell would change the verdict.
all.meta.extra = [];
if (maxRuns > runs) {
  const cells = decidingCells(buildReport(all));
  for (const c of cells) {
    log(`re-measuring ${c.viewport} ${scenarios[c.scenario].name}: ${c.metric} could change ${c.verdict.toUpperCase()}`);
    for (let i = runs; i < maxRuns; i += 1) await measurePair(scenarios[c.scenario], c.scenario, c.viewport, i);
  }
  all.meta.extra = cells;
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
