// FDS: F3-Component | Purpose: local runner that simulates the observatory workflow steps (candidate-branch dry run) | Status: E0 DRAFT
// Usage: OBSERVATORY_MANUAL_ENABLED=true node scripts/observatory-local.mjs --level manual --source-dir <checkout> [--observation raw.json] [--out dir]
// It mirrors the workflow gates, so with the variables unset it refuses to run. It never commits, pushes or publishes.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

export function gate(level, env) {
  if (level === 'manual') return env.OBSERVATORY_MANUAL_ENABLED === 'true';
  if (level === 'events') return env.OBSERVATORY_EVENTS_ENABLED === 'true';
  return false; // 'publish' is never available locally
}

export function runLocal(argv, env = process.env) {
  const a = (n, d) => { const i = argv.indexOf('--' + n); return i > -1 ? argv[i + 1] : d; };
  const level = a('level', 'manual');
  if (!gate(level, env)) { console.log(`observatory-local: level '${level}' is not enabled (variable unset); nothing was run`); return 3; }
  const out = resolve(a('out', '.observatory-raw/local-out'));
  const raw = resolve(a('observation', '.observatory-raw/observation.raw.json'));
  const node = (args) => execFileSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit', env });
  let result = 'success';
  try {
    mkdirSync(out, { recursive: true });
    if (!a('observation', null)) node([join(HERE, 'observatory-collect.mjs'), '--source-dir', a('source-dir', '.'), '--out', raw]);
    cpSync(join(ROOT, 'docs/observatory'), out, { recursive: true });
    node([join(HERE, 'observatory-run.mjs'), '--observation', raw, '--out', out, '--event-name', a('event-name', 'workflow_dispatch')]);
  } catch { result = 'failure'; }
  const args = [join(HERE, 'observatory-status.mjs'), '--dir', out, '--manifest', join(ROOT, 'docs/observatory/evidence-manifest.json'), '--generator-result', result];
  const liveHead = a('live-head', '');
  if (liveHead) args.push('--live-head', liveHead);
  node(args);
  return result === 'success' ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = runLocal(process.argv.slice(2));
