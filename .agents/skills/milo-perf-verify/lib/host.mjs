// What makes two runs of the same code comparable: one measurement on the machine at a time, and a record of
// how busy the machine was and which copy of this skill measured.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const LOCK = join(tmpdir(), 'milo-perf-verify.lock');
const OWNER = join(LOCK, 'owner.json');
const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const ownerOf = () => { try { return JSON.parse(readFileSync(OWNER, 'utf8')); } catch { return null; } };

// CPU throttling is relative to the host: two runs at once (or one beside a build) slow each other's main
// thread unevenly, so before and after stop being comparable. Every perf run on this machine queues here.
export async function acquireLock({ log = () => {}, pollMs = 5000 } = {}) {
  const start = Date.now();
  let told = false;
  for (;;) {
    try {
      mkdirSync(LOCK);
      writeFileSync(OWNER, JSON.stringify({ pid: process.pid, cwd: process.cwd(), argv: process.argv.slice(2), at: new Date().toISOString() }));
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const owner = ownerOf();
      let stale = owner ? !alive(owner.pid) : false;
      // Created but never claimed: a run that died between mkdir and writing its owner.
      if (!owner) { try { stale = Date.now() - statSync(LOCK).mtimeMs > 30000; } catch { continue; } }
      if (stale) { rmSync(LOCK, { recursive: true, force: true }); continue; }
      if (!told) {
        log(`waiting: another perf run is measuring (pid ${owner?.pid ?? '?'}${owner?.cwd ? `, ${owner.cwd}` : ''}); runs on one machine never overlap`);
        told = true;
      }
      await new Promise((r) => { setTimeout(r, pollMs); });
    }
  }
  const release = () => { if (ownerOf()?.pid === process.pid) rmSync(LOCK, { recursive: true, force: true }); };
  process.on('exit', release);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(sig, () => { release(); process.exit(130); });
  return { waitedMs: Date.now() - start };
}

export const hostLoad = () => Number(loadavg()[0].toFixed(2));
export const cpuCount = () => cpus().length;

// A hash of the measuring code, so a report made by a stale or edited copy of the skill says so.
export function skillFingerprint() {
  const files = [];
  const walk = (d) => {
    for (const f of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, f.name);
      if (f.isDirectory()) walk(p); else if (f.name.endsWith('.mjs')) files.push(p);
    }
  };
  walk(SKILL_DIR);
  const h = createHash('sha256');
  for (const p of files.sort()) h.update(p.slice(SKILL_DIR.length)).update(readFileSync(p));
  let git = null;
  try {
    const sha = execFileSync('git', ['-C', SKILL_DIR, 'log', '-1', '--format=%h', '--', '.'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const dirty = execFileSync('git', ['-C', SKILL_DIR, 'status', '--porcelain', '--', '.'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    git = sha ? `${sha}${dirty ? '+local changes' : ''}` : 'untracked';
  } catch { /* not a git checkout */ }
  return { hash: h.digest('hex').slice(0, 12), git };
}
