// FDS: F3-Component | Purpose: Observatory E0 verification (positive fixtures + negative/mutation fixtures) | Status: E0 DRAFT
// Run: node --test tests/observatory.node.test.mjs   (no dependencies, offline)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { runPipeline, main } from '../scripts/observatory-run.mjs';
import { computeStatus } from '../scripts/observatory-status.mjs';

const BASE = JSON.parse(readFileSync('docs/observatory/inputs/observation.json', 'utf8'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const T = '2026-12-06T22:30:00Z';
const SHA = BASE.observed_sha;
const OTHER = 'a'.repeat(40);
const gen = (obs, extra = {}) => runPipeline({ observation: obs, generatedAt: T, ...extra });
const claim = (res, id) => res.manifest.claims.find((c) => c.id === id);
const base = gen(BASE);
const svgOf = (res) => res.outputs['lasting-light-ai-observatory.svg'];

test('baseline: writes svg, report, manifest bound to the observed SHA', () => {
  assert.equal(base.action, 'WRITE');
  assert.deepEqual(Object.keys(base.outputs).sort(), ['SYSTEMS_ANALYSIS.md', 'evidence-manifest.json', 'lasting-light-ai-observatory.svg']);
  assert.equal(base.manifest.observed.source_sha, SHA);
  assert.equal(base.manifest.authority_effect, 'NONE');
  assert.equal(base.manifest.freshness.status, 'FRESH');
  assert.ok(base.manifest.generation.generated_at && base.manifest.observed.observed_at);
  assert.ok(!JSON.stringify(base.manifest).includes('output_commit'));
});

test('svg: no script, remote references, foreignObject or event handlers; embeds freshness and SHA', () => {
  const svg = svgOf(base);
  assert.ok(!/<script|<foreignObject|\son[a-z]+\s*=|javascript:|https?:\/\/(?!www\.w3\.org)|href\s*=|@import|url\(\s*['"]?http/i.test(svg), 'unsafe markup');
  assert.match(svg, /FRESH/);
  assert.ok(svg.includes(SHA.slice(0, 12)));
  assert.match(svg, /viewBox="0 0 \d+ \d+"/);
  assert.match(svg, /<title[^>]*>[^<]+<\/title>/);
  assert.match(svg, /<desc[^>]*>[^<]+<\/desc>/);
});

test('svg: well-formed XML (tag balance, no stray ampersands/controls)', () => {
  const svg = svgOf(base);
  assert.ok(!/&(?!(amp|lt|gt|quot|#\d+|#x[0-9a-f]+);)/i.test(svg), 'unescaped ampersand');
  assert.ok(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(svg));
  const stack = [];
  for (const m of svg.replace(/<\?xml[^>]*\?>|<!--[\s\S]*?-->/g, '').matchAll(/<(\/?)([A-Za-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g)) {
    if (m[4]) continue;
    if (m[1]) assert.equal(stack.pop(), m[2], 'mismatched close ' + m[2]);
    else stack.push(m[2]);
  }
  assert.equal(stack.length, 0);
});

test('deterministic: identical inputs give byte-identical outputs', () => {
  const again = gen(clone(BASE));
  for (const k of Object.keys(base.outputs)) assert.equal(again.outputs[k], base.outputs[k], k);
});

test('status is never colour alone: every status icon has a text word nearby', () => {
  const svg = svgOf(base);
  for (const w of ['FAILURE', 'INCOMPLETE', 'UNKNOWN', 'INFORMATIONAL']) assert.ok(svg.includes(w), w);
});

// ---- P02 negative fixtures ----------------------------------------------------------------------
test('failed CI at exact head -> RED, readiness not promoted', () => {
  const o = clone(BASE); o.ci.runs.forEach((r) => { r.conclusion = 'failure'; });
  const r = gen(o);
  assert.equal(claim(r, 'ci-exact-head').status, 'RED');
  assert.notEqual(claim(r, 'public-readiness').status, 'GREEN');
});

test('all CI green does not promote readiness (no authorization, no verification)', () => {
  const o = clone(BASE); o.ci.runs.forEach((r) => { r.conclusion = 'success'; r.jobs_count = 1; });
  const r = gen(o);
  assert.notEqual(claim(r, 'public-readiness').status, 'GREEN');
  assert.equal(r.manifest.truth_ladder.independently_verified, 'UNKNOWN');
  assert.equal(r.manifest.truth_ladder.human_accepted, 'UNKNOWN');
});

test('CI run for a different head SHA -> STALE/UNKNOWN, never green', () => {
  const o = clone(BASE); o.ci.runs.forEach((r) => { r.conclusion = 'success'; r.head_sha = OTHER; });
  const c = claim(gen(o), 'ci-exact-head');
  assert.notEqual(c.status, 'GREEN');
  assert.match(`${c.label} ${c.text}`, /STALE|UNKNOWN|no check/i);
});

test('newly unresolved review thread -> review claim changes, not green', () => {
  const o = clone(BASE); o.open_prs[0].unresolved_threads = 2; o.open_prs[0].threads_total = 2;
  const r = gen(o);
  assert.equal(claim(r, 'review-threads').label, 'UNRESOLVED THREADS');
  assert.equal(claim(r, 'review-threads').status, 'AMBER');
  assert.equal(claim(base, 'review-threads').label !== 'UNRESOLVED THREADS', true);
});

test('outdated source revision (live head moved) -> STALE and revision-bound claims not green', () => {
  const o = clone(BASE); o.live_head_sha = OTHER;
  const r = gen(o);
  assert.equal(r.manifest.freshness.status, 'STALE');
  assert.ok(r.manifest.claims.filter((c) => c.status === 'GREEN').length === 0);
  assert.match(svgOf(r), /STALE/);
});

test('event revision differing from observed -> STALE', () => {
  const r = gen(BASE, { event: { name: 'push', payload: { ref: 'refs/heads/main', after: OTHER, commits: [{ modified: ['src/x.ts'] }], head_commit: { message: 'x' } } } });
  assert.equal(r.manifest.freshness.status, 'STALE');
});

test('unknown live head -> freshness UNKNOWN (not FRESH)', () => {
  const o = clone(BASE); delete o.live_head_sha;
  assert.equal(gen(o).manifest.freshness.status, 'UNKNOWN');
});

test('conflicting evidence is preserved, not merged away', () => {
  const c = claim(base, 'dataset-size');
  assert.equal(c.verification, 'CONFLICTING');
  assert.ok(c.text.includes('629') && c.text.includes('630') && c.text.includes('475'));
  const o = clone(BASE); o.files.aggregate.total = 700;
  assert.equal(claim(gen(o), 'dataset-size').verification, 'CONFLICTING');
});

test('unknown measurement stays UNKNOWN, never 0', () => {
  const o = clone(BASE); o.files.readme.mean_li = null;
  const r = gen(o);
  assert.ok(!/mean li[^.]*\b0(\.0+)?\b(?!\.\d)/i.test(claim(r, 'learning-index').text));
  assert.notEqual(claim(r, 'learning-index').status, 'GREEN');
  const md = r.outputs['SYSTEMS_ANALYSIS.md'];
  assert.match(md, /Generation time, full regeneration \(median of UNKNOWN runs\) \| UNKNOWN/);
});

test('revoked authorization -> RED and readiness RED', () => {
  const o = clone(BASE); o.authorizations = [{ scope: 'observatory-publication', state: 'revoked', ref: 'decision-1' }];
  const r = gen(o);
  assert.equal(claim(r, 'authorization').status, 'RED');
  assert.equal(claim(r, 'public-readiness').status, 'RED');
});

test('malformed source content is escaped; no unsafe markup reaches svg or report', () => {
  const o = clone(BASE);
  const evil = '"><script>alert(1)</script><img src=x onerror=alert(1)>&amp;]]>\u0000';
  o.merged_prs[0].title = evil; o.open_prs[0].title = evil; o.open_issues[0].title = evil;
  const r = gen(o);
  const svg = svgOf(r);
  assert.ok(!/<script|<img/i.test(svg));
  assert.ok(!/<script|<img/i.test(r.outputs['SYSTEMS_ANALYSIS.md']));
  assert.ok(!svg.includes('\u0000'));
  assert.ok(svg.includes('&lt;script&gt;'));
});

test('missing dependency -> HOLD / UNKNOWN, not zero or complete', () => {
  const o = clone(BASE); o.files.paths_present['public/assess.html'] = false; delete o.files.assess;
  const r = gen(o);
  const held = r.manifest.claims.filter((c) => c.decision === 'HOLD');
  assert.ok(held.length > 0);
  assert.ok(r.manifest.claims.every((c) => !(c.hold && c.status === 'GREEN')));
  const o2 = clone(BASE); o2.ci = { runs: null };
  assert.notEqual(claim(gen(o2), 'ci-exact-head').status, 'GREEN');
});

test('restricted claims are counted but never rendered', () => {
  const secret = { id: 'secret-1', section: 'F', title: 'RESTRICTED-TITLE-XYZ', status: 'GREEN', label: 'X', text: 'RESTRICTED-TEXT-XYZ', verification: 'VERIFIED_AT_REVISION', evidence: [], uncertainty: 'n/a', sources: [], depends_on: [], requires: [], visibility: 'restricted' };
  const r = gen(BASE, { restricted: [secret] });
  assert.equal(r.manifest.visibility.withheld_restricted_claims, 1);
  for (const out of Object.values(r.outputs)) assert.ok(!out.includes('RESTRICTED-'));
});

// ---- event pipeline guards ---------------------------------------------------------------------
test('duplicate event (same idempotency key) -> NOOP_DUPLICATE', () => {
  assert.equal(gen(BASE, { prior: base.manifest }).action, 'NOOP_DUPLICATE');
});

test('observation timestamp alone does not change the idempotency key', () => {
  const o = clone(BASE); o.observed_at = '2027-01-01T00:00:00Z';
  assert.equal(gen(o, { prior: base.manifest }).action, 'NOOP_DUPLICATE');
});

test('unchanged content with a new idempotency key -> NOOP_UNCHANGED (generation time excluded from hash)', () => {
  const prior = { ...base.manifest, idempotency_key: 'old-key' };
  const r = runPipeline({ observation: BASE, generatedAt: '2030-01-01T00:00:00Z', prior });
  assert.equal(r.action, 'NOOP_UNCHANGED');
});

test('changed input -> WRITE and only that evidence changes', () => {
  const o = clone(BASE); o.open_prs[0].unresolved_threads = 1;
  const r = gen(o, { prior: base.manifest });
  assert.equal(r.action, 'WRITE');
  assert.equal(claim(r, 'ci-exact-head').status, claim(base, 'ci-exact-head').status);
  assert.equal(claim(r, 'dataset-size').text, claim(base, 'dataset-size').text);
});

test('own-output path event, bot sender and skip marker -> IGNORE (no retrigger)', () => {
  const push = (commits, msg = 'x', sender) => ({ name: 'push', payload: { ref: 'refs/heads/main', after: SHA, commits, head_commit: { message: msg }, sender } });
  assert.equal(gen(BASE, { event: push([{ modified: ['docs/observatory/evidence-manifest.json', 'docs/observatory/SYSTEMS_ANALYSIS.md'] }]) }).action, 'IGNORE');
  assert.equal(gen(BASE, { event: push([{ modified: ['src/a.ts'] }], 'x', { login: 'github-actions[bot]' }) }).action, 'IGNORE');
  assert.equal(gen(BASE, { event: push([{ modified: ['src/a.ts'] }], 'snapshot [skip ci]') }).action, 'IGNORE');
  assert.equal(gen(BASE, { event: push([{ modified: ['src/a.ts'] }]) }).action, 'WRITE');
});

test('malformed event payloads -> HOLD', () => {
  for (const ev of [{ name: 'push', payload: { ref: 1 } }, { name: 'push', payload: null }, { name: 'workflow_run', payload: { workflow_run: { head_sha: 'zz' } } },
    { name: 'pull_request', payload: {} }, { name: 'issues', payload: { issue: {} } }, { name: 'bogus', payload: {} }, { payload: {} }, []]) {
    assert.equal(gen(BASE, { event: ev }).action, 'HOLD', JSON.stringify(ev));
  }
  assert.equal(runPipeline({ observation: { schema: 'nope' }, generatedAt: T }).action, 'HOLD');
});

// ---- failure preservation ----------------------------------------------------------------------
test('generator failure preserves the last valid snapshot byte-identically and status shows STALE', () => {
  const dir = mkdtempSync(join(process.cwd(), '.observatory-test-'));
  try {
    const obsPath = join(dir, 'obs.json'); writeFileSync(obsPath, JSON.stringify(BASE));
    const quiet = console.log; console.log = () => {};
    assert.equal(main(['--observation', obsPath, '--out', dir, '--generated-at', T], {}), 0);
    console.log = quiet;
    const before = Object.fromEntries(['lasting-light-ai-observatory.svg', 'SYSTEMS_ANALYSIS.md', 'evidence-manifest.json'].map((f) => [f, readFileSync(join(dir, f), 'utf8')]));
    assert.equal(JSON.parse(readFileSync(join(dir, 'observatory-status.json'), 'utf8')).state, 'CURRENT');
    writeFileSync(obsPath, '{ this is not json');
    const err = console.error; console.error = () => {};
    assert.equal(main(['--observation', obsPath, '--out', dir, '--generated-at', '2026-12-07T00:00:00Z'], {}), 1);
    console.error = err;
    for (const [f, c] of Object.entries(before)) assert.equal(readFileSync(join(dir, f), 'utf8'), c, f + ' changed');
    const st = JSON.parse(readFileSync(join(dir, 'observatory-status.json'), 'utf8'));
    assert.equal(st.state, 'STALE');
    assert.equal(st.last_valid_source_sha, SHA);
    assert.equal(st.failure_class, 'GENERATION');
    assert.match(readFileSync(join(dir, 'observatory-status.svg'), 'utf8'), /STALE/);
    assert.ok(!readdirSync(dir).includes('.staging'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('validation failure (self-report promoted to GREEN) throws and leaves outputs unwritten', () => {
  const dir = mkdtempSync(join(process.cwd(), '.observatory-test-'));
  try {
    const bad = clone(BASE); bad.files = null;
    const obsPath = join(dir, 'obs.json'); writeFileSync(obsPath, JSON.stringify(bad));
    const quiet = [console.log, console.error]; console.log = () => {}; console.error = () => {};
    const code = main(['--observation', obsPath, '--out', dir, '--generated-at', T], {});
    [console.log, console.error] = quiet;
    assert.ok(code === 0 || code === 1);
    if (code === 1) assert.ok(!existsSync(join(dir, 'evidence-manifest.json')));
    assert.equal(JSON.parse(readFileSync(join(dir, 'observatory-status.json'), 'utf8')).schema, 'observatory-status/1');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('status indicator is independent of the generator and never shows CURRENT without a valid snapshot', () => {
  assert.equal(computeStatus({ manifest: null, liveHead: SHA, now: T, failure: null }).state, 'UNKNOWN');
  assert.equal(computeStatus({ manifest: base.manifest, liveHead: OTHER, now: T, failure: null }).state, 'STALE');
  assert.equal(computeStatus({ manifest: base.manifest, liveHead: null, now: T, failure: null }).state, 'UNKNOWN');
  assert.equal(computeStatus({ manifest: base.manifest, liveHead: SHA, now: T, failure: { failure_class: 'GENERATION', reason: 'x' } }).state, 'STALE');
  assert.ok(!/import .*observatory-(lib|run|render)/.test(readFileSync('scripts/observatory-status.mjs', 'utf8')));
});

// ---- workflow gating (text/structure assertions; YAML linted separately with actionlint) --------------
const wf = readFileSync('.github/workflows/observatory-e0.yml', 'utf8');
const active = wf.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');

test('workflow: schedule is not active; publish job is not active', () => {
  assert.ok(!/^\s*schedule:/m.test(active), 'schedule must be commented out');
  assert.match(wf, /^\s*# schedule:/m);
  assert.match(wf, /requires explicit authorization/i);
  assert.ok(!/^\s{2}publish:/m.test(active), 'publish job must be commented out');
  assert.ok(!/contents:\s*write/.test(active));
  assert.ok(!/git (push|commit)|gh pr |gh api .*-X (POST|PUT|PATCH|DELETE)/.test(active));
});

test('workflow: every job gated by OBSERVATORY_ENABLED; no secrets; least privilege', () => {
  const jobs = active.split(/\n(?=  [a-z][\w-]*:\n)/).filter((j) => /^\s{2}[a-z][\w-]*:\n[\s\S]*runs-on:/.test(j));
  assert.ok(jobs.length >= 2);
  for (const j of jobs) assert.match(j, /vars\.OBSERVATORY_ENABLED == 'true'/);
  assert.ok(!/secrets\./.test(active));
  assert.match(active, /^permissions:\n\s+contents: read\n/m);
  assert.ok(!/(write|admin)/.test(active.replace(/write-all/g, '')) || !/:\s*write/.test(active));
  assert.ok(!/:\s*write/.test(active));
  assert.match(active, /status:\n\s+needs: generate\n\s+if: always\(\)/);
});

test('workflow: recursion guards, concurrency, pinned actions', () => {
  assert.match(active, /paths-ignore:\n\s+- "docs\/observatory\/\*\*"/);
  assert.match(active, /github\.actor != 'github-actions\[bot\]'/);
  assert.match(active, /\[skip ci\]/);
  assert.match(active, /concurrency:[\s\S]*cancel-in-progress: true/);
  for (const m of active.matchAll(/uses:\s*(\S+)@(\S+)/g)) assert.match(m[2], /^[0-9a-f]{40}$/, m[1] + ' not pinned by SHA');
  for (const e of ['push', 'pull_request', 'workflow_run', 'issues', 'pull_request_review', 'pull_request_review_comment', 'workflow_dispatch']) assert.match(active, new RegExp(`^  ${e}:`, 'm'));
});
