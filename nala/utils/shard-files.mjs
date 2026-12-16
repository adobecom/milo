#!/usr/bin/env node
// Per-project Nala shards. Playwright's --shard splits the combined test list, so one shard
// can end up with most of the MAS/MEP files, which run under their own small worker caps
// (iter47: firefox 145s vs 88s). This lists the tests Playwright would run for the given
// arguments and spreads each project's (milo-live, mas, mep) files over the shards on its
// own, weighing a file by its test count, largest first.
// Prints the anchored file filters for shard i of n, one per line.
// Usage: node nala/utils/shard-files.mjs i/n [playwright test args...]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const [shardSpec, ...args] = process.argv.slice(2);
const [index, total] = (shardSpec || '').split('/').map(Number);
if (!(index >= 1 && total >= index)) {
  process.stderr.write(`shard-files: bad shard "${shardSpec}"\n`);
  process.exit(2);
}

const root = process.cwd();

// The list goes to a file: playwright.config.js logs to stdout (e.g. NALA_BROWSER_SKIP).
const out = join(mkdtempSync(join(tmpdir(), 'nala-shard-')), 'list.json');
execFileSync(
  'npx',
  ['playwright', 'test', '--config=./playwright.config.js', '--list', '--reporter=json', ...args],
  { env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: out }, stdio: ['ignore', 'ignore', 'inherit'] },
);
const listed = JSON.parse(readFileSync(out, 'utf8'));

// file -> { tests: test count, groups: { project group -> test count } }
const files = new Map();
const walk = (suite) => {
  (suite.specs || []).forEach((spec) => {
    const file = relative(root, join(listed.config.rootDir, spec.file));
    const entry = files.get(file) || { tests: 0, groups: {} };
    spec.tests.forEach(({ projectName }) => {
      const group = projectName.slice(0, projectName.lastIndexOf('-'));
      entry.tests += 1;
      entry.groups[group] = (entry.groups[group] || 0) + 1;
    });
    files.set(file, entry);
  });
  (suite.suites || []).forEach(walk);
};
(listed.suites || []).forEach(walk);

const groupOf = ({ groups }) => Object.entries(groups).sort((a, b) => b[1] - a[1])[0][0];
const byGroup = new Map();
[...files].forEach(([file, entry]) => {
  const group = groupOf(entry);
  byGroup.set(group, [...(byGroup.get(group) || []), [file, entry.tests]]);
});

const shards = Array.from({ length: total }, () => ({ load: 0, files: [], groups: {} }));
[...byGroup].sort((a, b) => a[0].localeCompare(b[0])).forEach(([group, list]) => {
  list.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).forEach(([file, w]) => {
    const groupLoad = (s) => s.groups[group] || 0;
    const target = shards.reduce((min, s) => (groupLoad(s) < groupLoad(min)
      || (groupLoad(s) === groupLoad(min) && s.load < min.load) ? s : min));
    target.groups[group] = groupLoad(target) + w;
    target.load += w;
    target.files.push(file);
  });
});

const mine = shards[index - 1];
process.stderr.write(`shard-files: ${index}/${total} ${mine.files.length} files, ${mine.load} tests (${shards.map((s) => s.load).join('/')}; ${Object.entries(mine.groups).map(([g, l]) => `${g} ${l}`).join(', ')})\n`);
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
mine.files.forEach((file) => process.stdout.write(`${escape(file)}$\n`));
