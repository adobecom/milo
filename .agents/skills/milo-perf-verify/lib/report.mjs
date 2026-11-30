// Turns interleaved runs into a per-viewport before/after comparison and a verdict.
const median = (xs) => { const s = xs.filter((x) => x != null).sort((p, q) => p - q); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const quant = (xs, q) => { const s = xs.filter((x) => x != null).sort((p, r) => p - r); if (!s.length) return null; const i = (s.length - 1) * q; const lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); };
const iqr = (xs) => { const a = quant(xs, 0.75); const b = quant(xs, 0.25); return a == null ? 0 : a - b; };
const stat = (xs) => ({ median: median(xs), min: xs.length ? Math.min(...xs.filter((x) => x != null)) : null, max: xs.length ? Math.max(...xs.filter((x) => x != null)) : null, iqr: iqr(xs), n: xs.filter((x) => x != null).length });
const STABLE = 0.5;
export const BORDER_MS = 100;

const sigOf = (stack) => stack.slice(0, 3).map((f) => `${f.fn}@${f.url}`).join(' <- ') || '(parser)';
// The initiator as a person would say it: the JS stack, else what kind of load and from which file.
const initOf = (q) => (q.initiator.stack.length ? sigOf(q.initiator.stack)
  : `${q.initiator.type || 'parser'}${q.initiator.url ? ` from ${q.initiator.url}` : ''}`);

// Frequency of each key across runs; value = share of runs it appears in.
function freq(runs, keysOf) {
  const m = new Map();
  for (const r of runs) for (const k of new Set(keysOf(r))) m.set(k, (m.get(k) || 0) + 1);
  return new Map([...m].map(([k, c]) => [k, c / runs.length]));
}

function diffSets(fb, fa) {
  const added = []; const removed = [];
  for (const [k, f] of fa) if (f >= STABLE && (fb.get(k) || 0) < STABLE) added.push({ key: k, before: fb.get(k) || 0, after: f });
  for (const [k, f] of fb) if (f >= STABLE && (fa.get(k) || 0) < STABLE) removed.push({ key: k, before: f, after: fa.get(k) || 0 });
  return { added, removed };
}

function mostCommon(values) {
  const m = new Map(); for (const v of values) m.set(v, (m.get(v) || 0) + 1);
  return [...m].sort((p, q) => q[1] - p[1])[0]?.[0] ?? null;
}

// What the fix suggestions rest on, per new pre-LCP request: when it ends relative to LCP, which block
// code started it (outermost block frame), and whether it needs its own connection.
const GATE_MS = 120;
const blockOf = (q) => {
  const frames = [...q.initiator.stack].reverse().filter((f) => /\/blocks\/[^/]+\//.test(f.url || ''));
  const f = frames[0] || (/\/blocks\/[^/]+\//.test(q.initiator.url || '') ? { fn: null, url: q.initiator.url } : null);
  return f ? { block: f.url.match(/\/blocks\/([^/]+)\//)[1], fn: f.fn && f.fn !== '(anonymous)' ? f.fn : null } : null;
};
function evidenceOf(runs, key) {
  const hits = runs.map((r) => ({ r, q: r.requests.find((q) => q.norm === key && q.preLcp) })).filter((h) => h.q && h.r.lcp?.t != null);
  const gaps = hits.map(({ r, q }) => r.lcp.t - q.endMs);
  const q0 = hits[0]?.q;
  const host = /^https?:\/\//.test(key) ? new URL(key).host : null;
  const federal = key.startsWith('{federal}') || (!!host && /^main--federal--adobecom\.aem\.(page|live)$/.test(host));
  return {
    endMs: median(hits.map((h) => h.q.endMs)),
    lcpGapMs: median(gaps),
    // Only code can await a request; a parser-loaded image that happens to end near LCP is not a gate.
    gates: !!q0?.initiator.stack.length && gaps.filter((g) => g >= 0 && g <= GATE_MS).length >= STABLE * runs.length,
    from: q0 ? blockOf(q0) : null,
    host,
    federal,
  };
}

function compareViewport(B, A, readyBlocks = []) {
  const metric = (fn) => ({ before: stat(B.map(fn)), after: stat(A.map(fn)) });
  const pre = (r) => r.requests.filter((q) => q.preLcp);
  const m = {
    lcp: metric((r) => r.lcp?.t ?? null),
    fcp: metric((r) => r.fcp),
    clsLoad: metric((r) => r.cls.load),
    clsScroll: metric((r) => r.cls.withScroll),
    tbt: metric((r) => r.tbt),
    preLcpRequests: metric((r) => pre(r).length),
    preLcpKB: metric((r) => Math.round(pre(r).reduce((s, q) => s + q.bytes, 0) / 1024)),
    requests: metric((r) => r.requests.length),
    totalKB: metric((r) => Math.round(r.requests.reduce((s, q) => s + q.bytes, 0) / 1024)),
    longTasks: metric((r) => r.longTasks.length),
    // The changed blocks are ready when the last of them has a loaded instance; null when one never loaded.
    blockReady: metric((r) => {
      if (!readyBlocks.length || !r.blockReady) return null;
      const ts = readyBlocks.map((n) => r.blockReady[n]);
      return ts.every((t) => t != null) ? Math.max(...ts) : null;
    }),
  };
  const preDiff = diffSets(freq(B, (r) => pre(r).map((q) => q.norm)), freq(A, (r) => pre(r).map((q) => q.norm)));
  const allDiff = diffSets(freq(B, (r) => r.requests.map((q) => q.norm)), freq(A, (r) => r.requests.map((q) => q.norm)));
  const fbAll = freq(B, (r) => r.requests.map((q) => q.norm)); const faAll = freq(A, (r) => r.requests.map((q) => q.norm));
  // How each new pre-LCP request was started, so the writeup can name the code path.
  const firstWith = (runs, key) => runs.flatMap((r) => r.requests).find((q) => q.norm === key);
  const bytesOf = (runs, key) => median(runs.flatMap((r) => r.requests.filter((q) => q.norm === key).map((q) => q.bytes)));
  const describe = (x, runs) => {
    const q = firstWith(runs, x.key);
    x.initiator = q ? initOf(q) : null; x.type = q?.type; x.bytes = bytesOf(runs, x.key);
  };
  preDiff.added.forEach((x) => describe(x, A)); preDiff.removed.forEach((x) => describe(x, B));
  preDiff.added.forEach((x) => Object.assign(x, evidenceOf(A, x.key)));
  // A gate only matters where LCP actually got later; elsewhere a near miss is a coincidence.
  const lcpRose = metricDelta({ metrics: m }, 'lcp') > noiseLimit({ metrics: m }, 'lcp');
  preDiff.added.forEach((x) => { x.gates = x.gates && lcpRose; });
  // A renamed or moved file is not a new request: pair an added with a removed one of the same type that has
  // the same file name, or the same (non-parser) initiator and about the same size.
  const base = (k) => k.split('?')[0].split('/').pop();
  preDiff.moved = [];
  for (const x of [...preDiff.added]) {
    const y = preDiff.removed.find((r) => r.type === x.type && (base(r.key) === base(x.key)
      || (/@/.test(x.initiator || '') && r.initiator === x.initiator && Math.abs((r.bytes || 0) - (x.bytes || 0)) <= Math.max(200, 0.05 * (r.bytes || 0)))));
    if (!y) continue;
    preDiff.moved.push({ from: y.key, to: x.key, type: x.type, bytesBefore: y.bytes, bytesAfter: x.bytes, initiator: x.initiator });
    preDiff.added.splice(preDiff.added.indexOf(x), 1); preDiff.removed.splice(preDiff.removed.indexOf(y), 1);
  }
  // Moved across the LCP line: requested in both, but pre-LCP on one side only.
  for (const list of [preDiff.added, preDiff.removed]) for (const x of list) x.alsoLater = (fbAll.get(x.key) || 0) >= STABLE && (faAll.get(x.key) || 0) >= STABLE;
  // A request that starts right at LCP lands on either side of it by chance, so the half-the-loads rule flips
  // between runs of the same code. Where its median start is within BORDER_MS of LCP on both sides it is jitter:
  // listed, never counted. A real deferral moves it well past LCP on one side.
  const offsetOf = (runs, key) => median(runs.map((r) => {
    const q = r.requests.find((y) => y.norm === key);
    return q && r.lcp?.t != null ? q.startMs - r.lcp.t : null;
  }));
  for (const list of [preDiff.added, preDiff.removed]) {
    for (const x of list.filter((y) => y.alsoLater)) {
      x.offsetBefore = offsetOf(B, x.key); x.offsetAfter = offsetOf(A, x.key);
      x.borderline = [x.offsetBefore, x.offsetAfter].every((o) => o != null && Math.abs(o) <= BORDER_MS);
    }
  }
  preDiff.borderline = [...preDiff.added, ...preDiff.removed].filter((x) => x.borderline);
  preDiff.added = preDiff.added.filter((x) => !x.borderline);
  preDiff.removed = preDiff.removed.filter((x) => !x.borderline);

  // Initiator stacks of requests both sides make: did the code path that starts them change?
  const stacks = [];
  for (const [k, f] of fbAll) {
    if (f < STABLE || (faAll.get(k) || 0) < STABLE) continue;
    const sb = mostCommon(B.flatMap((r) => r.requests.filter((q) => q.norm === k).map((q) => sigOf(q.initiator.stack))));
    const sa = mostCommon(A.flatMap((r) => r.requests.filter((q) => q.norm === k).map((q) => sigOf(q.initiator.stack))));
    if (sb !== sa) stacks.push({ key: k, before: sb, after: sa });
  }
  const commonCount = [...fbAll].filter(([k, f]) => f >= STABLE && (faAll.get(k) || 0) >= STABLE).length;

  // Long-task work per script/step, averaged per run.
  const work = (runs) => { const m2 = new Map(); for (const r of runs) for (const t of r.longTasks) for (const w of t.top) m2.set(w.key, (m2.get(w.key) || 0) + w.ms / runs.length); return m2; };
  const wb = work(B); const wa = work(A);
  const tasks = [...new Set([...wb.keys(), ...wa.keys()])]
    .map((k) => ({ key: k, before: Math.round(wb.get(k) || 0), after: Math.round(wa.get(k) || 0) }))
    .map((x) => ({ ...x, delta: x.after - x.before }))
    .filter((x) => Math.abs(x.delta) >= 15)
    .sort((p, q) => Math.abs(q.delta) - Math.abs(p.delta)).slice(0, 8);

  // Layout-shift sources, averaged score per run.
  const src = (runs) => { const m2 = new Map(); for (const r of runs) for (const s of r.shifts) for (const so of s.sources.length ? s.sources : [{ el: '(unknown)' }]) { const k = `${so.el} [${s.phase}]`; m2.set(k, (m2.get(k) || 0) + s.value / Math.max(1, s.sources.length) / runs.length); } return m2; };
  const sb = src(B); const sa = src(A);
  const shiftSources = [...new Set([...sb.keys(), ...sa.keys()])]
    .map((k) => ({ key: k, before: Number((sb.get(k) || 0).toFixed(4)), after: Number((sa.get(k) || 0).toFixed(4)) }))
    .filter((x) => x.before >= 0.001 || x.after >= 0.001)
    .sort((p, q) => q.after - p.after);

  const lcpEl = { before: mostCommon(B.map((r) => r.lcp?.el)), after: mostCommon(A.map((r) => r.lcp?.el)) };
  const lcpRect = { before: B.find((r) => r.lcp?.el === lcpEl.before)?.lcp?.rect || null, after: A.find((r) => r.lcp?.el === lcpEl.after)?.lcp?.rect || null };
  const errors = [...B, ...A].filter((r) => r.navError || r.traceError).map((r) => `${r.side} #${r.run + 1}: ${r.navError || r.traceError}`);
  return { metrics: m, preLcp: preDiff, requests: allDiff, stacks, commonCount, tasks, shiftSources, lcpEl, lcpRect, errors };
}

// The smallest median delta that counts as a change, per metric: a floor, a share of the base, or the spread.
// judge() and the fix check (fixcheck.mjs) both use it, so "resolved" means the same as "not flagged".
export const metricDelta = (v, k) => (v.metrics[k].after.median ?? 0) - (v.metrics[k].before.median ?? 0);
export function noiseLimit(v, k) {
  const noise = Math.max(v.metrics[k].before.iqr, v.metrics[k].after.iqr);
  const base = v.metrics[k].before.median || 0;
  if (k === 'clsLoad' || k === 'clsScroll') return Math.max(0.01, noise);
  if (k === 'tbt') return Math.max(30, 0.1 * base, noise);
  if (k === 'preLcpRequests') return Math.max(1, noise);
  if (k === 'preLcpKB') return Math.max(5, noise);
  return Math.max(100, 0.05 * base, noise); // lcp, fcp, blockReady
}

// +1 worse, -1 better, 0 within jitter. Timings and CLS: the median moved by more than the noise limit. Counts
// and KB are near-deterministic, so they also need the two sides' min-max ranges not to overlap.
const COUNTS = new Set(['preLcpRequests', 'preLcpKB']);
export function direction(v, k) {
  const m = v.metrics[k];
  if (!m || m.before.median == null || m.after.median == null) return 0;
  const d = metricDelta(v, k);
  if (Math.abs(d) <= noiseLimit(v, k)) return 0;
  if (COUNTS.has(k) && !(m.after.min > m.before.max || m.after.max < m.before.min)) return 0;
  return d > 0 ? 1 : -1;
}

const TABLE = [
  ['lcp', 'LCP'], ['cls', 'CLS'], ['tbt', 'TBT'], ['preLcpRequests', 'Requests before LCP'], ['preLcpKB', 'KB before LCP'], ['blockReady', 'Block ready'],
];
// CLS is one row: the score with scroll (which includes load) when the scroll pass ran; worse if either got worse.
const clsDir = (v) => { const ds = [direction(v, 'clsLoad'), direction(v, 'clsScroll')]; return ds.includes(1) ? 1 : ds.includes(-1) ? -1 : 0; };
export const rowDirection = (v, k) => (k === 'cls' ? clsDir(v) : direction(v, k));

function judge(v) {
  const findings = [];
  for (const [k, label] of TABLE) {
    const dir = rowDirection(v, k);
    if (!dir) continue;
    const mk = k === 'cls' ? (direction(v, 'clsScroll') ? 'clsScroll' : 'clsLoad') : k;
    findings.push({ level: dir > 0 ? 'regression' : 'improvement', metric: k, what: `${label} ${fmtDelta(mk, metricDelta(v, mk))}` });
  }
  // A request both sides make, that only crossed the LCP boundary because LCP moved, is an effect, not a cause
  // (the writeup says so too) — it must not escalate the verdict.
  const newBeforeLcp = v.preLcp.added.filter((x) => !x.alsoLater);
  const crossedBeforeLcp = v.preLcp.added.filter((x) => x.alsoLater);
  if (newBeforeLcp.length) findings.push({ level: 'regression', what: `${newBeforeLcp.length} new request(s) before LCP` });
  if (crossedBeforeLcp.length) findings.push({ level: 'info', what: `${crossedBeforeLcp.length} request(s) both sides make crossed LCP earlier` });
  if (v.preLcp.removed.length) findings.push({ level: 'improvement', what: `${v.preLcp.removed.length} fewer request(s) before LCP` });
  if (v.preLcp.borderline?.length) findings.push({ level: 'info', what: `${v.preLcp.borderline.length} request(s) at the LCP line (±${BORDER_MS} ms), not counted` });
  if (v.preLcp.moved.length) findings.push({ level: 'info', what: `${v.preLcp.moved.length} renamed/moved` });
  if (v.lcpEl.before !== v.lcpEl.after) findings.push({ level: 'watch', what: 'LCP element changed' });
  if (v.errors.length) findings.push({ level: 'watch', what: `${v.errors.length} run error(s)` });
  return findings;
}

// Better and worse together is a trade-off; worse alone a regression; anything to look at a watch.
export function levelOf(findings) {
  const has = (l) => findings.some((f) => f.level === l);
  if (has('regression')) return has('improvement') ? 'trade-off' : 'regression';
  if (has('watch')) return 'watch';
  return has('improvement') ? 'improved' : 'neutral';
}

// Quick runs (n = 2) leave some cells near the jitter floor. Only the ones that decide the verdict are worth
// more loads: a cell whose dot, flipped (red/green → ⚪, or a near-floor ⚪ → its sign), changes the PR's verdict.
// Everything else stays at n = 2 and is the agent's call to explain.
const ROW_KEYS = { lcp: ['lcp'], cls: ['clsLoad', 'clsScroll'], tbt: ['tbt'], preLcpRequests: ['preLcpRequests'], preLcpKB: ['preLcpKB'], blockReady: ['blockReady'] };
const borderline = (v, k) => {
  const m = v.metrics[k];
  if (!m || m.before.median == null || m.after.median == null) return false;
  const d = Math.abs(metricDelta(v, k)); const lim = noiseLimit(v, k);
  const overlap = !(m.after.min > m.before.max || m.after.max < m.before.min);
  return direction(v, k) ? (d < 2 * lim || overlap) : d > 0.5 * lim;
};
// Fragile: a metric dot near the floor, or a request-set finding (new / fewer before LCP) from under 3 loads a
// side, where "in at least half the loads" is one load. A cell decides the verdict when dropping its fragile
// findings, or turning one near-floor ⚪ into its sign, changes the PR's verdict or its scenario's verdict.
export function decidingCells(r) {
  const all = r.scenarios.flatMap((sc, si) => r.meta.viewports.map((vp) => ({ si, vp, v: sc.viewports[vp] })));
  const swap = (cell, findings, cells) => levelOf(cells.flatMap((c) => (c === cell ? findings : c.v.findings)));
  // Both the PR's verdict and the cell's scenario verdict are what a reader sees, so either flipping counts.
  const changes = (cell, findings) => swap(cell, findings, all) !== r.verdict
    || swap(cell, findings, all.filter((c) => c.si === cell.si)) !== r.scenarios[cell.si].verdict;
  const out = [];
  for (const cell of all) {
    const { v } = cell;
    const few = Math.min(v.metrics.lcp.before.n, v.metrics.lcp.after.n) < 3;
    const fragileRow = (row) => ROW_KEYS[row].some((k) => borderline(v, k));
    const fragile = (f) => (f.metric ? rowDirection(v, f.metric) && fragileRow(f.metric) : few && /before LCP$/.test(f.what) && f.level !== 'info');
    const why = [];
    const robust = v.findings.filter((f) => !fragile(f));
    if (robust.length !== v.findings.length && changes(cell, robust)) why.push(...v.findings.filter(fragile).map((f) => f.what));
    for (const row of Object.keys(ROW_KEYS)) {
      if (rowDirection(v, row) || !fragileRow(row)) continue;
      const k = ROW_KEYS[row].find((x) => borderline(v, x));
      if (changes(cell, [...v.findings, { level: metricDelta(v, k) > 0 ? 'regression' : 'improvement', metric: row }])) why.push(`${row} near the floor`);
    }
    if (why.length) out.push({ scenario: cell.si, viewport: cell.vp, metric: why.join('; '), verdict: r.verdict });
  }
  return out;
}

export function buildReport(all) {
  const readyBlocks = all.meta.readyBlocks || [];
  // Reports from before scenarios had one page: the meta's before/after.
  const specs = all.meta.scenarios || [{ name: 'Test page', before: all.meta.before, after: all.meta.after, blocks: all.meta.blocks }];
  const scenarios = specs.map((sc, si) => {
    const viewports = {};
    for (const vp of all.meta.viewports) {
      const mine = all.runs.filter((r) => (r.scenario ?? 0) === si && r.profile === vp);
      const v = compareViewport(mine.filter((r) => r.side === 'before'), mine.filter((r) => r.side === 'after'), readyBlocks);
      v.findings = judge(v);
      viewports[vp] = v;
    }
    return { ...sc, viewports, verdict: levelOf(Object.values(viewports).flatMap((v) => v.findings)) };
  });
  const verdict = levelOf(scenarios.flatMap((sc) => Object.values(sc.viewports).flatMap((v) => v.findings)));
  const summary = scenarios.map((sc) => `${sc.name}: ${sc.verdict}`).join('; ');
  // viewports: the first scenario's, for readers of single-scenario reports (fixcheck, perf-short).
  return { meta: all.meta, verdict, summary, scenarios, viewports: scenarios[0].viewports };
}

const fmt = (s, unit = '', dp = 0) => (s.median == null ? '–' : `${s.median.toFixed(dp)}${unit}`);
const rng = (s, dp = 0) => (s.median == null ? '' : ` <sub>${s.min.toFixed(dp)}–${s.max.toFixed(dp)}</sub>`);
const delta = (b, a, unit = '', dp = 0) => {
  if (b.median == null || a.median == null) return '–';
  const x = a.median - b.median; if (Math.abs(x) < 10 ** -dp / 2) return '±0';
  return `${x > 0 ? '+' : ''}${x.toFixed(dp)}${unit}`;
};
const code = (s) => `\`${String(s).replace(/`/g, "'")}\``;
export const ICON = { improved: '🟢', neutral: '⚪', watch: '🟡', regression: '🔴', 'trade-off': '⚠️' };
const DOT = { 1: '🔴', '-1': '🟢', 0: '⚪' };
const Cap = (x) => `${x[0].toUpperCase()}${x.slice(1)}`;

// Values as a person reads them: seconds for page timings, ms for TBT and small timing deltas.
const secs = (ms) => `${(ms / 1000).toFixed(ms >= 10000 ? 1 : 2)} s`;
const sign = (x) => (x > 0 ? '+' : '−');
function fmtValue(k, x) {
  if (x == null) return '–';
  if (k === 'lcp' || k === 'fcp' || k === 'blockReady') return secs(x);
  if (k === 'tbt') return `${Math.round(x)} ms`;
  if (k === 'clsLoad' || k === 'clsScroll') return x.toFixed(2);
  return `${Math.round(x)}`;
}
function fmtDelta(k, d) {
  if (k === 'lcp' || k === 'fcp' || k === 'blockReady') return Math.abs(d) < 1000 ? `${sign(d)}${Math.round(Math.abs(d))} ms` : `${sign(d)}${(Math.abs(d) / 1000).toFixed(1)} s`;
  if (k === 'tbt') return `${sign(d)}${Math.round(Math.abs(d))} ms`;
  if (k === 'clsLoad' || k === 'clsScroll') return `${sign(d)}${Math.abs(d).toFixed(2)}`;
  return `${sign(d)}${Math.round(Math.abs(d))}`;
}

// One table per scenario: metrics as rows, viewports as columns. A cell is the after value with a dot: 🟢 better,
// 🔴 worse (both beyond jitter, with the change), ⚪ within jitter (≈). The before value is in the details.
export function scenarioTable(meta, sc) {
  const ready = meta.readyBlocks || [];
  const rows = TABLE.filter(([k]) => k !== 'blockReady' || (ready.length && meta.viewports.some((vp) => sc.viewports[vp].metrics.blockReady.after.median != null)));
  const L = [`| |${meta.viewports.map((vp) => ` ${Cap(vp)} |`).join('')}`, `|---|${meta.viewports.map(() => '---').join('|')}|`];
  for (const [k, label] of rows) {
    const name = k === 'blockReady' ? `Block ready (${ready.map((n) => `\`${n}\``).join(', ')})` : label;
    L.push(`| ${name} |${meta.viewports.map((vp) => {
      const v = sc.viewports[vp];
      const mk = k === 'cls' ? (meta.scroll === false ? 'clsLoad' : 'clsScroll') : k;
      const m = v.metrics[mk];
      if (m.after.median == null) return ' – |';
      const dir = rowDirection(v, k);
      return ` ${DOT[dir]} ${fmtValue(mk, m.after.median)} ${dir ? `(${fmtDelta(mk, metricDelta(v, mk))})` : '≈'} |`;
    }).join('')}`);
  }
  return L;
}

// Every scenario's heading and table, shared by report.md and the perf short's PR comment.
export function verdictTable(r) {
  const L = [];
  for (const sc of r.scenarios || [{ name: 'Test page', viewports: r.viewports, verdict: r.verdict }]) {
    L.push(`**${sc.name}** ${ICON[sc.verdict] || ''} ${sc.verdict}`, '', ...scenarioTable(r.meta, sc), '');
  }
  return L.slice(0, -1);
}

// Fix suggestions from the evidence only: a request LCP lands right after, the block code that started it,
// a cross-origin host, a shift source, a script whose long-task time grew. Advice, not a finding.
export function suggestFixes(r) {
  const vps = r.meta.viewports.map((vp) => [vp, r.viewports[vp]]);
  const out = [];
  const byKey = new Map();
  // alsoLater: requested on both sides, only now before LCP; a consequence of a later LCP, not a cause.
  for (const [vp, v] of vps) for (const x of v.preLcp.added.filter((y) => !y.alsoLater)) {
    const e = byKey.get(x.key) || { x, vps: [], gated: [] };
    e.vps.push(vp); if (x.gates) e.gated.push(`${vp} ${Math.round(x.lcpGapMs)} ms`);
    byKey.set(x.key, e);
  }
  const where = (x) => (x.from ? ` started by the ${code(x.from.block)} block${x.from.fn ? ` in ${code(x.from.fn)}` : ''}` : '');
  const gating = [...byKey.values()].filter((e) => e.gated.length);
  for (const { x, gated } of gating) {
    out.push(`- **LCP waits on ${code(x.key)}**${where(x)}: LCP lands within ${GATE_MS} ms of it finishing (${gated.join(', ')} after). `
      + 'If it is not part of the LCP element, don\'t await it before the block renders: render the markup first and let it fill in afterwards (no `await` on it in `init`), reserving its box so nothing shifts.');
  }
  const blocks = new Map();
  for (const e of byKey.values()) if (!e.gated.length && e.x.from) blocks.set(e.x.from.block, [...(blocks.get(e.x.from.block) || []), e.x]);
  for (const [block, xs] of blocks) {
    out.push(`- **${code(block)} adds ${xs.length} request(s) before LCP** that LCP does not wait on (${xs.map((x) => code(x.key)).join(', ')}). `
      + 'If they are not needed for the first paint, start them later: `await import()` on demand, after LCP, or from `delayed.js`; lazy-load images below the fold.');
  }
  // A later LCP with a new LCP element is usually the new element, not slower loading: it paints after the old one.
  const newLcp = new Map();
  for (const [vp, v] of vps) if (direction(v, 'lcp') > 0 && v.lcpEl.before !== v.lcpEl.after) newLcp.set(v.lcpEl.after, [...(newLcp.get(v.lcpEl.after) || []), vp]);
  for (const [el, on] of newLcp) {
    out.push(`- **The LCP element is now ${code(el)}** (${on.join(', ')}), larger than the old one and painted later. If it is new content, render it with the block's first paint (before any awaited data or library), or keep it smaller than the existing LCP.`);
  }
  const fedAsIs = r.meta.federal !== 'same-origin';
  const fed = fedAsIs && [...byKey.values()].some((e) => e.x.federal);
  const cross = [...new Set([...byKey.values()].filter((e) => !e.x.federal).map((e) => e.x.host).filter(Boolean))];
  if (cross.length) out.push(`- **Preconnect** helps only for new cross-origin hosts: ${cross.map(code).join(', ')}. Same-origin requests already reuse the connection.`);
  if (fed) out.push(`- Federal (\`main--federal--adobecom.aem.*\`) is cross-origin only off production: there federal content comes from the page's own origin, so a preconnect won't help. Re-run with \`--federal same-origin\` to measure that.`);
  for (const [vp, v] of vps) {
    for (const k of ['clsLoad', 'clsScroll']) {
      if (metricDelta(v, k) <= noiseLimit(v, k)) continue;
      const s = v.shiftSources.find((y) => y.after > y.before);
      out.push(`- **CLS on ${vp}**${s ? `: ${code(s.key)} moves` : ''}. Reserve its space (\`aspect-ratio\`, \`min-height\`, a fixed icon box) or insert the content below the fold.`);
    }
    if (direction(v, 'blockReady') > 0) {
      out.push(`- **${(r.meta.readyBlocks || []).map(code).join(', ')} ready later on ${vp}** (${fmtDelta('blockReady', metricDelta(v, 'blockReady'))}). Check what \`init\` now awaits before it returns, and what loads ahead of the block's section; render first and fill in afterwards.`);
    }
    if (metricDelta(v, 'tbt') > noiseLimit(v, 'tbt')) {
      const t = v.tasks.find((y) => y.delta > 0);
      out.push(`- **TBT on ${vp}**${t ? `: ${code(t.key)} +${t.delta} ms in long tasks` : ''}. Split the work (yield between steps) or defer it past LCP.`);
    }
  }
  return out;
}

// The draft verdict sentences: what got better and worse, per scenario. Rewrite them in plain words (the cause,
// the trade-off) before posting; the numbers come from here.
function draftSentences(r) {
  const out = [];
  for (const sc of r.scenarios) {
    const by = (level) => {
      const m = new Map();
      for (const vp of r.meta.viewports) for (const f of sc.viewports[vp].findings.filter((x) => x.level === level)) m.set(f.what, [...(m.get(f.what) || []), vp]);
      return [...m].map(([what, vps]) => `${what} (${vps.join(', ')})`);
    };
    const good = by('improvement'); const bad = by('regression'); const watch = by('watch');
    if (!good.length && !bad.length && !watch.length) continue;
    out.push(`${sc.name}: ${[good.length && `better: ${good.join('; ')}`, bad.length && `worse: ${bad.join('; ')}`, watch.length && `look at: ${watch.join('; ')}`].filter(Boolean).join('. ')}.`);
  }
  out.push(out.length ? 'Everything else is within jitter.' : 'Every metric is within jitter on every scenario and viewport.');
  return out;
}

export function renderMarkdown(r) {
  const L = [];
  const { meta } = r;
  L.push(`## ${ICON[r.verdict]} Performance: ${r.verdict.toUpperCase()}`, '');
  L.push(draftSentences(r).join(' '), '');
  L.push(...verdictTable(r), '');
  L.push('🟢 better, 🔴 worse, ⚪ within jitter (≈). Each cell is the PR\'s median; the change is against the base.', '');
  const fixes = r.scenarios.flatMap((sc) => suggestFixes({ meta, viewports: sc.viewports }).map((f) => (r.scenarios.length > 1 ? f.replace(/^- /, `- ${sc.name}: `) : f)));
  if (fixes.length) L.push('**To make it neutral or better** (from the evidence; check against the code):', '', ...[...new Set(fixes)], '');
  L.push('<details><summary>Setup, before/after values, requests and stacks</summary>', '');
  L.push(meta.mode === 'quick'
    ? `Quick run: ${meta.runs} cold loads per side per viewport, interleaved, after one warm-up per side per scenario; medians with min–max. ${meta.extra?.length ? `Re-measured to ${meta.maxRuns} loads because they decide the verdict: ${meta.extra.map((x) => `${r.scenarios[x.scenario].name} ${x.viewport} ${x.metric}`).join(', ')}.` : 'No cell was close enough to the jitter floor to change the verdict, so none was re-measured.'}`
    : `${meta.runs} cold loads per side per viewport, interleaved, after ${meta.warmup} warm-up load${meta.warmup === 1 ? '' : 's'}; medians with min–max.`);
  if (meta.changed?.range) {
    const ran = meta.changed.files.filter((f) => !meta.changed.allowed.some((x) => f.includes(x)));
    const skipped = meta.changed.files.filter((f) => meta.changed.allowed.some((x) => f.includes(x)));
    L.push(`Changed code exercised (\`${meta.changed.range}\`): all ${ran.length} changed libs/ file(s) requested on the after side of at least one scenario${skipped.length ? `; not on the load path: ${skipped.map(code).join(', ')}` : ''}.`);
  } else if (meta.changed && !meta.changed.asserted) L.push('⚠️ Changed code not asserted (`--no-changed`): this says nothing about whether the PR\'s code ran.');
  if (meta.readyBlocks?.length) L.push(`Block ready: when the last of ${meta.readyBlocks.map(code).join(', ')} has a loaded instance (\`data-block-status="loaded"\`, set after its \`init\`).`);
  L.push('');
  for (const sc of r.scenarios) {
    L.push(`### ${sc.name}`, '');
    L.push(`Before: ${sc.before.label} (${code(sc.before.url)})  `);
    L.push(`After: ${sc.after.label} (${code(sc.after.url)})  `);
    if (sc.blocks?.after) L.push(`Blocks on the page (all loaded on both sides): ${sc.blocks.after.map(code).join(', ')}.`);
    L.push('');
    L.push(...detailOf(meta, sc));
  }
  L.push(...methodOf(meta));
  L.push('</details>');
  return `${L.join('\n')}\n`;
}

function detailOf(meta, sc) {
  const L = [];
  const rows = [
    ['CLS (load)', 'clsLoad', '', 3], ['CLS (with scroll)', 'clsScroll', '', 3], ['TBT', 'tbt', ' ms', 0],
    ['LCP', 'lcp', ' ms', 0], ['FCP', 'fcp', ' ms', 0], ['Requests before LCP', 'preLcpRequests', '', 0],
    ['KB before LCP', 'preLcpKB', '', 0], ['Requests total', 'requests', '', 0], ['KB total', 'totalKB', '', 0], ['Long tasks', 'longTasks', '', 0],
    ...(meta.readyBlocks?.length ? [['Block ready', 'blockReady', ' ms', 0]] : []),
  ];
  for (const vp of meta.viewports) {
    const v = sc.viewports[vp];
    L.push(`#### ${Cap(vp)} <sub>${meta.profiles[vp]}</sub>`);
    L.push('');
    L.push('| Metric | Before | After | Δ |');
    L.push('|---|---|---|---|');
    for (const [label, k, unit, dp] of rows) {
      const m = v.metrics[k];
      L.push(`| ${label} | ${fmt(m.before, unit, dp)}${rng(m.before, dp)} | ${fmt(m.after, unit, dp)}${rng(m.after, dp)} | ${delta(m.before, m.after, unit, dp)} |`);
    }
    L.push('');
    L.push(`LCP element: ${code(v.lcpEl.before)}${v.lcpEl.before === v.lcpEl.after ? ' (unchanged)' : ` → ${code(v.lcpEl.after)}`}`);
    L.push('');
    const reqList = (title, list, note) => {
      if (!list.length) return;
      L.push(`**${title}**`);
      L.push('');
      for (const x of list) L.push(`- ${code(x.key)}${x.type ? ` (${x.type})` : ''}${x.alsoLater ? ` — ${note}` : ''}${x.initiator ? `  \n  started by ${code(x.initiator)}` : ''}`);
      L.push('');
    };
    reqList('New before LCP', v.preLcp.added, 'already requested, but before LCP now');
    reqList('No longer before LCP', v.preLcp.removed, 'still requested, but after LCP now');
    if (v.preLcp.moved.length) {
      L.push('**Renamed or moved** (same request, new URL; not counted as new):');
      L.push('');
      for (const x of v.preLcp.moved) L.push(`- ${code(x.from)} → ${code(x.to)} (${x.type}, ${x.bytesBefore} → ${x.bytesAfter} B)`);
      L.push('');
    }
    const seen = new Set([...v.preLcp.added, ...v.preLcp.removed].map((x) => x.key).concat(v.preLcp.moved.flatMap((x) => [x.from, x.to])));
    const later = (list) => list.filter((x) => !seen.has(x.key));
    reqList('New requests (any time)', later(v.requests.added).map((x) => ({ key: x.key })));
    reqList('Requests no longer made (any time)', later(v.requests.removed).map((x) => ({ key: x.key })));
    if (v.preLcp.borderline?.length) {
      L.push(`**At the LCP line** (both sides make it; median start within ±${BORDER_MS} ms of LCP on both, so which side of LCP it lands on is chance — not counted):\n`);
      const ms = (o) => `${o > 0 ? '+' : ''}${Math.round(o)} ms`;
      for (const x of v.preLcp.borderline) L.push(`- ${code(x.key)}${x.type ? ` (${x.type})` : ''}: starts at LCP ${ms(x.offsetBefore)} on before, LCP ${ms(x.offsetAfter)} on after (median)`);
      L.push('');
    }
    if (!v.preLcp.added.length && !v.preLcp.removed.length) L.push(`No request was added or removed before LCP${v.preLcp.moved.length ? ' (renames aside)' : ''}.\n`);
    L.push(v.stacks.length
      ? `**Initiator stacks changed** for ${v.stacks.length} of ${v.commonCount} requests both sides make:\n\n${v.stacks.slice(0, 10).map((s) => `- ${code(s.key)}  \n  before ${code(s.before)}  \n  after ${code(s.after)}`).join('\n')}\n`
      : `Initiator stacks: identical for all ${v.commonCount} requests both sides make.\n`);
    L.push(v.tasks.length
      ? `**Long-task work that changed** (ms per load):\n\n| Work | Before | After | Δ |\n|---|---|---|---|\n${v.tasks.map((t) => `| ${code(t.key)} | ${t.before} | ${t.after} | ${t.delta > 0 ? '+' : ''}${t.delta} |`).join('\n')}\n`
      : 'Long-task attribution: no script or rendering step changed by 15 ms or more.\n');
    if (v.shiftSources.length) {
      L.push('**Layout-shift sources** (score per load):\n');
      L.push('| Element [phase] | Before | After |');
      L.push('|---|---|---|');
      for (const s of v.shiftSources.slice(0, 8)) L.push(`| ${code(s.key)} | ${s.before} | ${s.after} |`);
      L.push('');
    } else L.push('Layout shifts: none above 0.001 on either side.\n');
    if (v.errors.length) L.push(`Run errors: ${v.errors.map(code).join(', ')}\n`);
  }
  return L;
}

function methodOf(meta) {
  const L = ['**Method and caveats**', ''];
  L.push('- Playwright Chromium, fresh context per load, service workers blocked, CPU and network throttled through CDP (Lighthouse lab presets).');
  L.push('- CLS is the web-vitals session-window score of shifts without recent input; "with scroll" adds a scroll to the bottom after load.');
  L.push('- TBT is computed from the Chrome trace: main-thread tasks ≥ 50 ms between FCP and the end of the load window (network quiet for 2 s and at least 4.5 s, past Milo\'s delayed phase).');
  L.push('- A request counts as new/removed only if it appears in at least half the loads on one side and fewer than half on the other. URLs are compared with the Milo origin as `{milo}` and the page origin as `{site}`.');
  L.push(`- A request both sides make whose median start is within ±${BORDER_MS} ms of LCP on both sides is listed "at the LCP line" and never counted: which side of LCP it lands on is chance.`);
  L.push('- Initiator stacks compare the top three frames (function @ file, no line numbers) of the most common stack per request.');
  L.push('- Jitter (⚪): a median change within max(100 ms, 5 %, IQR) for LCP, FCP and block ready; max(30 ms, 10 %, IQR) for TBT; max(0.01, IQR) for CLS. Requests and KB before LCP also need the two sides\' min–max ranges not to overlap.');
  L.push('- Lab numbers on a shared laptop: read the deltas against the min–max ranges, not as field data.');
  if (meta.host) {
    const busy = meta.host.loadBefore > meta.host.cpus / 2 || meta.host.loadAfter > meta.host.cpus / 2;
    L.push(`- Host: ${meta.host.cpus} CPUs, 1-min load average ${meta.host.loadBefore} at start, ${meta.host.loadAfter} at end${meta.host.waitedMs ? `; queued ${Math.round(meta.host.waitedMs / 1000)} s behind another perf run` : ''}.${busy ? ' ⚠️ Above half the CPUs: other work competed with the CPU throttle, so timings are less comparable.' : ''}`);
  }
  if (meta.skill) L.push(`- Measured by milo-perf-verify \`${meta.skill.hash}\`${meta.skill.git ? ` (${meta.skill.git})` : ''}.`);
  if (meta.federal === 'same-origin') L.push('- Federal content (`{federal}` = `main--federal--adobecom.aem.*`) is served the way production serves it, from the page\'s own origin: each URL is fetched once and replayed under the same throttle, with no extra connection. On localhost and `*.aem.*` Milo loads it cross-origin, which production never does. Pass `--federal as-is` to measure the preview hosts.');
  else if (meta.federal === 'as-is') L.push('- Federal content is measured as is, cross-origin from `main--federal--adobecom.aem.*`; on production it comes from the page\'s own origin, so its cost here is an upper bound.');
  if (meta.block?.length) L.push(`- Blocked on both sides (environment, not the change): ${meta.block.map(code).join(', ')}.`);
  L.push('');
  return L;
}
