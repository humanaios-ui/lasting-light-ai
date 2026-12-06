// Mutation check: disables one control at a time in a scratch copy and records whether the test suite notices.
// Usage: node scripts/observatory-mutate.mjs   (writes docs/observatory/inputs/mutation-results.json; scratch dir is removed)
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const W = '.mutation-work';
const L = 'scripts/observatory-lib.mjs', R = 'scripts/observatory-run.mjs', S = 'scripts/observatory-status.mjs', B = 'scripts/observatory-boundary.mjs', X = 'scripts/observatory-render.mjs', Y = '.github/workflows/observatory-e0.yml';
const MUTATIONS = [
  { id: 'M01-check-head-sha-binding', control: 'per-check head_sha mismatch => STALE', file: L, from: 'filter((c) => c.head_sha !== x.head_sha)', to: 'filter(() => false)' },
  { id: 'M02-bot-actor-ignore', control: 'bot-actor event is ignored', file: L, from: "=== 'github-actions[bot]') return { kind: 'ignore'", to: "=== 'nobody') return { kind: 'ignore'" },
  { id: 'M03-idempotency', control: 'duplicate observation is a no-op', file: R, from: 'prior.idempotency_key === key', to: 'false' },
  { id: 'M04-unchanged-content', control: 'unchanged content is not rewritten', file: R, from: 'prior.content_hash === contentHash', to: 'false' },
  { id: 'M05-out-of-order', control: 'older observation than stored snapshot => HOLD', file: R, from: 'thisAt < priorAt', to: 'false' },
  { id: 'M06-status-skipped', control: 'skipped refresh never shows CURRENT', file: S, from: "else if (result === 'skipped')", to: "else if (false)" },
  { id: 'M07-status-cancelled', control: 'cancelled refresh never shows CURRENT', file: S, from: "else if (result === 'cancelled')", to: "else if (false)" },
  { id: 'M08-ttl', control: 'TTL expiry => STALE', file: L, from: 'Date.parse(now) > Date.parse(vu)', to: 'false' },
  { id: 'M09-head-moved-during-collection', control: 'head moved during collection => STALE', file: L, from: 'obs.live_head_start_sha !== obs.live_head_sha)', to: 'false)' },
  { id: 'M10-live-head-mismatch', control: 'live head != observed => STALE', file: L, from: 'if (obs.live_head_sha !== obs.observed_sha)', to: 'if (false)' },
  { id: 'M11-xml-escape', control: 'source text is XML-escaped', file: X, from: ".replace(/</g, '&lt;')", to: '' },
  { id: 'M12-boundary-scan', control: 'output scan runs before write', file: R, from: '  assertPublicSafe(outputs);', to: '' },
  { id: 'M13-schedule-uncommented', control: 'schedule trigger stays commented out', file: Y, from: '  # schedule:', to: '  schedule:' },
  { id: 'M14-events-gate-widened', control: 'manual variable must not enable events', file: Y, from: "vars.OBSERVATORY_EVENTS_ENABLED == 'true')\n      ) &&\n      github.actor", to: "vars.OBSERVATORY_MANUAL_ENABLED == 'true')\n      ) &&\n      github.actor" },
  { id: 'M15-bot-guard-removed', control: 'workflow bot-actor guard', file: Y, from: "      github.actor != 'github-actions[bot]' &&\n", to: '' },
  { id: 'M16-paths-ignore-removed', control: 'own-output paths-ignore', file: Y, from: '      - "docs/observatory/**"', to: '      - "nothing/**"' },
  { id: 'M17-write-permission', control: 'least-privilege permissions', file: Y, from: '    permissions:\n      contents: read', to: '    permissions:\n      contents: write' },
  { id: 'M18-confirm-input', control: 'manual dry-run needs confirm input', file: Y, from: " && inputs.confirm == 'DRY-RUN') ||", to: ') ||' },
  { id: 'M19-projection-allowlist', control: 'allowlist projection drops unknown fields', file: B, from: 'export function projectPublic(raw) { return proj(PUBLIC_SPEC, raw); }', to: 'export function projectPublic(raw) { return raw; }' },
  { id: 'M20-pr-head-checkout', control: 'default-branch ref for observed source checkout', file: Y, from: 'ref: ${{ github.event.repository.default_branch }}', to: 'ref: ${{ github.event.pull_request.head.sha }}' },
];

rmSync(W, { recursive: true, force: true });
mkdirSync(W, { recursive: true });
for (const p of ['scripts', 'tests', 'docs', '.github', 'package.json']) cpSync(p, join(W, p), { recursive: true });
try { cpSync('node_modules', join(W, 'node_modules'), { recursive: true }); } catch { /* optional */ }
const run = () => spawnSync(process.execPath, ['--test', 'tests/observatory.node.test.mjs', 'tests/observatory-integrity.node.test.mjs'], { cwd: W, encoding: 'utf8' });
const count = (o, k) => Number((new RegExp(`ℹ ${k} (\\d+)`).exec(o) || [])[1]);
const base = run();
const results = [{ id: 'BASELINE', pass: count(base.stdout, 'pass'), fail: count(base.stdout, 'fail') }];
for (const m of MUTATIONS) {
  const path = join(W, m.file);
  const orig = readFileSync(path, 'utf8');
  if (!orig.includes(m.from)) { results.push({ id: m.id, control: m.control, outcome: 'ANCHOR_NOT_FOUND' }); continue; }
  writeFileSync(path, orig.replace(m.from, m.to));
  const r = run();
  const failing = [...r.stdout.matchAll(/^✖ (.+?) \(/gm)].map((x) => x[1]).filter((n, i, a) => a.indexOf(n) === i && !/^failing tests/.test(n));
  results.push({ id: m.id, control: m.control, outcome: count(r.stdout, 'fail') > 0 ? 'KILLED' : 'SURVIVED', failing_tests: failing.slice(0, 3), failed: count(r.stdout, 'fail') });
  writeFileSync(path, orig);
}
rmSync(W, { recursive: true, force: true });
const summary = { killed: results.filter((r) => r.outcome === 'KILLED').length, survived: results.filter((r) => r.outcome === 'SURVIVED').length, anchor_missing: results.filter((r) => r.outcome === 'ANCHOR_NOT_FOUND').length };
writeFileSync('docs/observatory/inputs/mutation-results.json', JSON.stringify({ schema: 'observatory-mutation/1', node: process.version, summary, results }, null, 2) + '\n');
console.log(JSON.stringify(summary), results.filter((r) => r.outcome !== 'KILLED').map((r) => `${r.id}:${r.outcome}`).join(' '));
