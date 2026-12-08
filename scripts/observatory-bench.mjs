// FDS: F3-Component | Purpose: record REAL observatory measurements (nothing estimated) | Status: E0 DRAFT
// node scripts/observatory-bench.mjs   -> writes docs/observatory/inputs/measurements.json
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { runPipeline } from './observatory-run.mjs';
import { decide, deriveClaims, finalizeClaims, freshness, validateClaims } from './observatory-lib.mjs';

const obs = JSON.parse(readFileSync('docs/observatory/inputs/observation.public.json', 'utf8'));
const RUNS = 21;
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const time = (f) => { const t = performance.now(); f(); return performance.now() - t; };
const gat = '2026-12-06T22:30:00Z';

const full = Array.from({ length: RUNS }, () => time(() => runPipeline({ observation: obs, generatedAt: gat })));
const validation = Array.from({ length: RUNS }, () => time(() => {
  const fr = freshness(obs, null, gat); validateClaims(decide(finalizeClaims(deriveClaims(obs), obs, fr, null), ['head'], null), fr);
}));
const prior = runPipeline({ observation: obs, generatedAt: gat }).manifest;
const changed = JSON.parse(JSON.stringify(obs)); changed.open_prs[0].unresolved_threads = 1;
const withPrior = Array.from({ length: RUNS }, () => time(() => runPipeline({ observation: changed, generatedAt: gat, prior })));

let pass = null; let fail = null;
const parse = (out) => { const p = /^ℹ pass (\d+)/m.exec(out); const f = /^ℹ fail (\d+)/m.exec(out); pass = p ? Number(p[1]) : null; fail = f ? Number(f[1]) : null; };
try { parse(execFileSync('node', ['--test', 'tests/observatory.node.test.mjs', 'tests/observatory-integrity.node.test.mjs'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch (e) { parse(String(e.stdout || '')); }

const lines = (p) => readFileSync(p, 'utf8').split('\n').length;
const hand = ['scripts/observatory-collect.mjs', 'scripts/observatory-lib.mjs', 'scripts/observatory-render.mjs', 'scripts/observatory-run.mjs', 'scripts/observatory-status.mjs',
  'scripts/observatory-png.mjs', 'scripts/observatory-boundary.mjs', 'scripts/observatory-local.mjs', 'scripts/observatory-mutate.mjs', 'scripts/observatory-bench.mjs', 'tests/observatory.node.test.mjs', 'tests/observatory-integrity.node.test.mjs', '.github/workflows/observatory-e0.yml'];
const generated = readdirSync('docs/observatory').filter((f) => /\.(svg|md|json)$/.test(f));
const m = {
  schema: 'observatory-measurements/1', recorded_at: new Date().toISOString(), runs: RUNS,
  full_ms: Number(median(full).toFixed(2)), validation_ms: Number(median(validation).toFixed(2)),
  render_ms_estimate: Number((median(full) - median(validation)).toFixed(2)),
  collection_ms: obs.collection_cost ? obs.collection_cost.ms : null, api_requests: obs.collection_cost ? obs.collection_cost.api_requests : null,
  runner_overhead: 'UNKNOWN (hosted runner not executed; workflow is gated off)', with_prior_ms: Number(median(withPrior).toFixed(2)),
  tests_pass: pass, tests_fail: fail, dependencies_introduced: 0,
  review_burden: { handwritten_files: hand.length, handwritten_lines: hand.reduce((n, p) => n + lines(p), 0), generated_files: generated.length },
  environment: process.version,
};
writeFileSync('docs/observatory/inputs/measurements.json', JSON.stringify(m, null, 2) + '\n');
console.log(JSON.stringify(m));
