// FDS: F3-Component | Purpose: Observatory observation-integrity, gate-independence and public-boundary tests | Status: E0 DRAFT
// Run: node --test tests/observatory-integrity.node.test.mjs   (offline; uses a fake `gh` shim for collector tests)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync, writeFileSync, mkdirSync, existsSync, readdirSync, chmodSync, statSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { runPipeline, main } from '../scripts/observatory-run.mjs';
import { computeStatus, FAILURE_TEXT } from '../scripts/observatory-status.mjs';
import { freshness } from '../scripts/observatory-lib.mjs';
import { projectPublic, scanText } from '../scripts/observatory-boundary.mjs';
import { gate, runLocal } from '../scripts/observatory-local.mjs';

const PUB = 'docs/observatory/inputs/observation.public.json';
const BASE = JSON.parse(readFileSync(PUB, 'utf8'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const T = '2026-12-07T01:00:00Z';
const SHA = BASE.observed_sha;
const OTHER = 'a'.repeat(40);
const gen = (obs, extra = {}) => runPipeline({ observation: obs, generatedAt: T, ...extra });
const claim = (res, id) => res.manifest.claims.find((c) => c.id === id);
const base = gen(BASE);
const quiet = (f) => { const q = [console.log, console.error]; console.log = () => {}; console.error = () => {}; try { return f(); } finally { [console.log, console.error] = q; } };
const scratch = () => mkdtempSync(join(process.cwd(), '.observatory-test-'));

// ---- workflow gate evaluator: a tiny interpreter for the `if:` expressions used in the workflow -------------
const wfText = readFileSync('.github/workflows/observatory-e0.yml', 'utf8');
const active = wfText.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
function jobIf(name) {
  const m = active.match(new RegExp(`\\n  ${name}:\\n(?:    (?!if:).*\\n)*    if: >-\\n((?:      .*\\n)+)`));
  assert.ok(m, `no if: for job ${name}`);
  return m[1].split('\n').map((l) => l.trim()).join(' ').trim();
}
function evalExpr(src, ctx) {
  const toks = src.match(/'[^']*'|&&|\|\||==|!=|[()!,]|[A-Za-z_][\w.\[\]-]*(?:\.[\w-]+)*/g);
  let i = 0;
  const peek = () => toks[i]; const next = () => toks[i++];
  const val = (name) => (name.split('.').reduce((a, k) => (a == null ? undefined : a[k]), ctx));
  function prim() {
    const t = next();
    if (t === '(') { const v = or(); next(); return v; }
    if (t === '!') return !prim();
    if (t.startsWith("'")) return t.slice(1, -1);
    if (t === 'always') { next(); next(); return true; }
    if (t === 'contains') { next(); const a = or(); next(); const b = or(); next(); return String(a ?? '').includes(String(b)); }
    return val(t);
  }
  function cmp() { let l = prim(); while (peek() === '==' || peek() === '!=') { const op = next(); const r = prim(); l = op === '==' ? l == r : l != r; } return l; }
  function and() { let l = cmp(); while (peek() === '&&') { next(); const r = cmp(); l = l && r; } return l; }
  function or() { let l = and(); while (peek() === '||') { next(); const r = and(); l = l || r; } return l; }
  return Boolean(or());
}
const runs = (jobName, { event, vars = {}, confirm, actor = 'someone', message = '' }) => evalExpr(jobIf(jobName), {
  github: { event_name: event, actor, event: { head_commit: { message } } }, vars, inputs: { confirm },
});
const VARS = ['OBSERVATORY_MANUAL_ENABLED', 'OBSERVATORY_EVENTS_ENABLED', 'OBSERVATORY_PUBLISH_ENABLED'];
const only = (...names) => Object.fromEntries(names.map((n) => [n, 'true']));
const EVENTS = ['push', 'pull_request_target', 'workflow_run', 'issues', 'pull_request_review', 'pull_request_review_comment', 'workflow_dispatch'];

test('gates: with every variable unset nothing runs for any event', () => {
  for (const e of EVENTS) for (const j of ['generate', 'status']) assert.equal(runs(j, { event: e, confirm: 'DRY-RUN' }), false, `${j}/${e}`);
});
test('gates: manual variable alone enables ONLY a confirmed manual dispatch', () => {
  const vars = only('OBSERVATORY_MANUAL_ENABLED');
  assert.equal(runs('generate', { event: 'workflow_dispatch', vars, confirm: 'DRY-RUN' }), true);
  assert.equal(runs('generate', { event: 'workflow_dispatch', vars, confirm: '' }), false, 'missing confirmation');
  assert.equal(runs('generate', { event: 'workflow_dispatch', vars, confirm: 'dry-run' }), false);
  for (const e of EVENTS.filter((x) => x !== 'workflow_dispatch')) assert.equal(runs('generate', { event: e, vars, confirm: 'DRY-RUN' }), false, 'manual var must not enable ' + e);
});
test('gates: events variable alone enables event refresh but never manual dispatch', () => {
  const vars = only('OBSERVATORY_EVENTS_ENABLED');
  for (const e of EVENTS.filter((x) => x !== 'workflow_dispatch')) assert.equal(runs('generate', { event: e, vars }), true, e);
  assert.equal(runs('generate', { event: 'workflow_dispatch', vars, confirm: 'DRY-RUN' }), false);
});
test('gates: publish variable alone enables nothing, and no active job references it or can write', () => {
  const vars = only('OBSERVATORY_PUBLISH_ENABLED');
  for (const e of EVENTS) for (const j of ['generate', 'status']) assert.equal(runs(j, { event: e, vars, confirm: 'DRY-RUN' }), false);
  assert.ok(!/OBSERVATORY_PUBLISH_ENABLED/.test(active), 'publish gate must exist only in the commented block');
  assert.ok(!/\n  publish:/.test(active));
  assert.ok(!/:\s*write/.test(active));
  assert.match(wfText, /#\s+publish:[\s\S]*vars\.OBSERVATORY_PUBLISH_ENABLED == 'true'[\s\S]*environment: observatory-publish/);
});
test('gates: own-output guards (bot actor, skip markers) still stop a refresh when enabled', () => {
  const vars = only('OBSERVATORY_EVENTS_ENABLED', 'OBSERVATORY_MANUAL_ENABLED');
  assert.equal(runs('generate', { event: 'push', vars, actor: 'github-actions[bot]' }), false);
  assert.equal(runs('generate', { event: 'push', vars, message: 'x [skip ci]' }), false);
  assert.equal(runs('generate', { event: 'push', vars, message: 'x [observatory-skip]' }), false);
  assert.equal(runs('status', { event: 'push', vars, actor: 'github-actions[bot]' }), false);
});
test('workflow: schedule is commented out and marked as requiring authorization; confirm input exists', () => {
  assert.ok(!/^\s*schedule:/m.test(active));
  assert.match(wfText, /requires explicit authorization[\s\S]*#\s+schedule:/);
  assert.match(active, /workflow_dispatch:\n\s+inputs:\n\s+confirm:/);
});
test('workflow: trusted code only — no pull_request trigger, no PR-head checkout, raw file never uploaded', () => {
  assert.ok(!/^  pull_request:/m.test(active), 'plain pull_request would run fork-controlled workflow code');
  assert.ok(!/github\.event\.pull_request\.head|github\.head_ref|head\.sha|head\.ref/.test(active), 'PR head reference in workflow');
  for (const m of active.matchAll(/uses: actions\/checkout@[^\n]*\n\s+with:\n((?:\s{10}.*\n)+)/g)) {
    const refLine = m[1].split('\n').find((l) => /^\s+ref:/.test(l));
    if (refLine) assert.match(refLine, /github\.event\.repository\.default_branch/);
    assert.match(m[1], /persist-credentials: false/);
  }
  assert.match(active, /--source-dir observed-source/);
  const uploads = [...active.matchAll(/upload-artifact@[\s\S]*?path: (\S+)/g)].map((m) => m[1]);
  assert.ok(uploads.length >= 1 && uploads.every((p) => !/raw/.test(p)), 'raw collector output must not be uploaded');
  assert.match(active, /RUNNER_TEMP\/raw/);
});
test('local runner: refuses without the matching variable; publish is never available locally', () => {
  assert.equal(gate('manual', {}), false);
  assert.equal(gate('events', { OBSERVATORY_MANUAL_ENABLED: 'true' }), false);
  assert.equal(gate('manual', { OBSERVATORY_EVENTS_ENABLED: 'true' }), false);
  assert.equal(gate('publish', { OBSERVATORY_PUBLISH_ENABLED: 'true' }), false);
  assert.equal(quiet(() => runLocal(['--level', 'manual'], {})), 3);
});

// ---- freshness bound to coverage / time / head movement ------------------------------------------------------
test('freshness: complete + matching + in TTL => FRESH; every other binding degrades it', () => {
  assert.equal(base.manifest.freshness.status, 'FRESH');
  const part = clone(BASE); part.coverage[1].complete = false; part.coverage[1].omitted = 5;
  assert.equal(freshness(part, null, T).status, 'PARTIAL');
  const moved = clone(BASE); moved.live_head_sha = OTHER;
  assert.equal(freshness(moved, null, T).status, 'STALE');
  const movedDuring = clone(BASE); movedDuring.live_head_start_sha = OTHER;
  assert.match(freshness(movedDuring, null, T).reason, /moved during collection/);
  assert.equal(freshness(movedDuring, null, T).status, 'STALE');
  assert.equal(freshness(BASE, null, '2027-01-02T00:00:00Z').status, 'STALE', 'TTL expiry');
  const nocov = clone(BASE); delete nocov.coverage;
  assert.equal(freshness(nocov, null, T).status, 'UNKNOWN');
  const nohead = clone(BASE); nohead.live_head_sha = null;
  assert.equal(freshness(nohead, null, T).status, 'UNKNOWN', 'head not re-read');
});
test('partial collection is labelled PARTIAL in svg, report and manifest, and never reads as FRESH', () => {
  const part = clone(BASE); part.coverage.find((c) => c.name === 'open_prs').complete = false; part.coverage.find((c) => c.name === 'open_prs').omitted = 10;
  const r = gen(part);
  assert.equal(r.manifest.freshness.status, 'PARTIAL');
  assert.match(r.outputs['lasting-light-ai-observatory.svg'], /FRESHNESS: PARTIAL/);
  assert.match(r.outputs['SYSTEMS_ANALYSIS.md'], /\*\*PARTIAL\*\*/);
  assert.equal(claim(r, 'coverage').label, 'PARTIAL');
  assert.ok(!/FRESHNESS: FRESH/.test(r.outputs['lasting-light-ai-observatory.svg']));
});
test('four revisions are distinct in svg, report and manifest; output revision is never self-referenced', () => {
  const m = base.manifest.revisions;
  assert.deepEqual(Object.keys(m).sort(), ['collector', 'current_repository_head', 'generated_output', 'live_head_at_collection_start', 'observed_source']);
  assert.equal(m.observed_source, SHA);
  assert.equal(m.collector, BASE.collector.revision);
  assert.match(m.generated_output, /ASSIGNED_BY_COMMIT/);
  const svg = base.outputs['lasting-light-ai-observatory.svg']; const md = base.outputs['SYSTEMS_ANALYSIS.md'];
  assert.match(svg, /Four revisions/);
  assert.ok(svg.includes(BASE.collector.revision.slice(0, 12)));
  assert.match(md, /Collector revision/);
  assert.match(md, /Generated output revision \| assigned by the commit/);
  assert.match(md, /Current repository head/);
});

// ---- CI bound to its own head_sha ---------------------------------------------------------------------------
test('PR check run whose own head_sha differs from its PR head is STALE, never counted, never green', () => {
  const o = clone(BASE); o.pr_checks[0].checks[0].head_sha = OTHER;
  const r = gen(o);
  const c = claim(r, 'ci-pr-heads');
  assert.equal(c.label, 'STALE'); assert.equal(c.status, 'GRAY'); assert.notEqual(c.status, 'GREEN');
  assert.ok(o.pr_checks[0].checks[0].head_sha !== o.pr_checks[0].head_sha);
});
test('combined status vs check-run contradiction is preserved, each check keeps its own head_sha', () => {
  const o = clone(BASE); o.pr_checks[0].combined_state = 'failure';
  const c = claim(gen(o), 'ci-pr-heads');
  assert.match(c.text, /Combined commit status differs from check results/);
  assert.ok(base.manifest.claims.length > 0);
});
test('failed check on a PR head is RED', () => {
  const o = clone(BASE); o.pr_checks[0].checks[0].conclusion = 'failure';
  assert.equal(claim(gen(o), 'ci-pr-heads').status, 'RED');
});

// ---- review threads: unresolved vs outdated are separate -------------------------------------------------
test('unresolved and outdated review threads are counted separately', () => {
  const o = clone(BASE); Object.assign(o.open_prs[0], { threads_total: 3, unresolved_threads: 2, outdated_threads: 2, unresolved_outdated_threads: 1 });
  const c = claim(gen(o), 'review-threads');
  assert.equal(c.status, 'AMBER');
  assert.match(c.text, /2 unresolved review thread\(s\) \(1 of them outdated\)/);
  assert.match(c.text, /2 outdated in total \(counted separately\)/);
});

// ---- source changes WITHOUT a new commit SHA: recompute only affected claims ----------------------------------
const diffIds = (a, b) => a.manifest.claims.filter((c) => JSON.stringify([c.text, c.status, c.label]) !== JSON.stringify([claim(b, c.id).text, claim(b, c.id).status, claim(b, c.id).label])).map((c) => c.id);
test('CI completion with no new SHA changes the key and only CI-derived claims', () => {
  const o = clone(BASE); o.ci.runs.find((r) => r.conclusion === 'success').conclusion = 'failure';
  const r = gen(o); assert.equal(r.action, 'WRITE'); assert.notEqual(r.key, base.key);
  assert.deepEqual(diffIds(base, r).sort(), ['ci-exact-head']);
});
test('review-thread resolution with no new SHA changes only review-derived claims', () => {
  const o = clone(BASE); Object.assign(o.open_prs[0], { threads_total: 1, unresolved_threads: 1, outdated_threads: 0, unresolved_outdated_threads: 0 });
  const r = gen(o); assert.notEqual(r.key, base.key);
  assert.deepEqual(diffIds(base, r).sort(), ['review-threads']);
});
test('issue closed with no new SHA changes the key and only issue-derived claims', () => {
  const o = clone(BASE); o.open_issues = o.open_issues.slice(1);
  const r = gen(o); assert.notEqual(r.key, base.key);
  assert.ok(diffIds(base, r).every((id) => id === 'open-issues'));
});

// ---- duplicate, concurrent and out-of-order observations -------------------------------------------------
test('duplicate observation (same inputs, later timestamp) is a no-op by idempotency key', () => {
  const later = clone(BASE); later.observed_at = '2026-12-07T02:00:00Z';
  assert.equal(runPipeline({ observation: later, generatedAt: T, prior: base.manifest }).action, 'NOOP_DUPLICATE');
});
test('concurrent observations: an older observation arriving after a newer one is HELD, not written', () => {
  const newer = clone(BASE); newer.observed_at = '2026-12-07T03:00:00Z'; newer.open_issues = newer.open_issues.slice(1);
  const stored = gen(newer);
  const r = runPipeline({ observation: BASE, generatedAt: '2026-12-07T03:05:00Z', prior: stored.manifest });
  assert.equal(r.action, 'HOLD'); assert.match(r.reason, /OUT_OF_ORDER/);
  const fwd = runPipeline({ observation: newer, generatedAt: T, prior: base.manifest });
  assert.equal(fwd.action, 'WRITE');
});

// ---- status indicator can never mislead ---------------------------------------------------------------------
const M = base.manifest; const NOW = '2026-12-07T02:00:00Z';
const st = (o) => computeStatus({ manifest: M, liveHead: SHA, now: NOW, result: 'success', failure: null, ...o });
test('status: CURRENT only for reported success + FRESH manifest + matching head + inside TTL', () => {
  assert.equal(st({}).state, 'CURRENT');
  assert.equal(st({ result: 'failure', failure: { failure_class: 'GENERATION' } }).state, 'STALE');
  assert.equal(st({ result: 'cancelled' }).state, 'STALE'); assert.equal(st({ result: 'cancelled' }).failure_class, 'CANCELLED');
  assert.equal(st({ result: 'skipped' }).state, 'STALE'); assert.equal(st({ result: 'skipped' }).failure_class, 'SKIPPED');
  assert.equal(st({ result: 'unreported' }).state, 'UNKNOWN');
  assert.equal(st({ manifest: null }).state, 'UNKNOWN');
  assert.equal(st({ liveHead: null }).state, 'UNKNOWN');
  assert.equal(st({ liveHead: OTHER }).state, 'STALE');
  assert.equal(st({ now: '2027-01-05T00:00:00Z' }).state, 'STALE', 'TTL expiry');
  const partial = clone(M); partial.freshness.status = 'PARTIAL'; assert.equal(st({ manifest: partial }).state, 'PARTIAL');
  const stale = clone(M); stale.freshness.status = 'STALE'; assert.equal(st({ manifest: stale }).state, 'STALE');
  const unknown = clone(M); unknown.freshness.status = 'UNKNOWN'; assert.equal(st({ manifest: unknown }).state, 'UNKNOWN');
  const noTtl = clone(M); delete noTtl.observed.valid_until; delete noTtl.freshness.valid_until; assert.notEqual(st({ manifest: noTtl }).state, 'CURRENT');
});
test('status: carries valid_until and the expiry warning; failure text is fixed per class and never echoes input', () => {
  const s = st({ result: 'failure', failure: { failure_class: 'GENERATION', reason: 'secret@example.com /root/private token ghp_' + 'A'.repeat(30) } });
  assert.ok(s.valid_until); assert.match(s.after_valid_until, /treat this indicator as STALE/);
  assert.equal(s.failure_reason, FAILURE_TEXT.GENERATION);
  assert.ok(!/secret@|\/root|ghp_/.test(JSON.stringify(s)));
  assert.equal(st({ failure: { failure_class: 'NOT_A_CLASS' }, result: 'failure' }).failure_class, 'GENERATION');
});
test('generator failure preserves the last snapshot byte-for-byte and the status says STALE with class only', () => {
  const dir = scratch();
  try {
    assert.equal(quiet(() => main(['--observation', join(dir, 'none.json'), '--out', dir, '--generated-at', T, '--prior', 'none'], {})), 1, 'missing observation file fails closed');
    const okObs = join(dir, 'o.json'); writeFileSync(okObs, JSON.stringify(BASE));
    assert.equal(quiet(() => main(['--observation', okObs, '--out', dir, '--generated-at', T, '--prior', 'none'], {})), 0);
    const before = Object.fromEntries(['lasting-light-ai-observatory.svg', 'SYSTEMS_ANALYSIS.md', 'evidence-manifest.json'].map((f) => [f, readFileSync(join(dir, f), 'utf8')]));
    const bad = clone(BASE); bad.cross_repo_mechanisms.mechanisms[0].maturity = 'contact leak@example.com'; bad.observed_at = '2026-12-07T05:00:00Z'; bad.open_issues = [];
    writeFileSync(okObs, JSON.stringify(bad));
    assert.equal(quiet(() => main(['--observation', okObs, '--out', dir, '--generated-at', '2026-12-07T05:01:00Z'], {})), 1);
    for (const [f, c] of Object.entries(before)) assert.equal(readFileSync(join(dir, f), 'utf8'), c, f + ' must be byte-identical');
    const status = JSON.parse(readFileSync(join(dir, 'observatory-status.json'), 'utf8'));
    assert.equal(status.state, 'STALE'); assert.equal(status.failure_class, 'BOUNDARY');
    assert.ok(!/leak@|example\.com/.test(readFileSync(join(dir, 'observatory-status.json'), 'utf8') + readFileSync(join(dir, 'observatory-status.svg'), 'utf8')));
    assert.match(readFileSync(join(dir, 'observatory-status.svg'), 'utf8'), /STALE/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- public / private boundary --------------------------------------------------------------------------------
test('projection is allowlist-based: unknown keys, bodies, emails, tokens and private repos never pass', () => {
  const raw = clone(BASE);
  raw.review_comment_body = 'do not publish'; raw.token = 'ghp_' + 'B'.repeat(30); raw.author_email = 'a@b.co';
  raw.open_prs[0].author = 'someone'; raw.open_prs[0].body = 'private text'; raw.open_prs[0].reviewThreads = [{ comments: [{ body: 'x' }] }];
  raw.xrepo.push({ repo: 'humanaios-ui/private-thing', path: 'a', sha: SHA });
  raw.cross_repo_mechanisms.repo = 'humanaios-ui/hidden';
  const p = projectPublic(raw); const text = JSON.stringify(p);
  for (const bad of ['do not publish', 'ghp_', 'a@b.co', 'someone', 'private text', 'comments', 'private-thing', 'hidden']) assert.ok(!text.includes(bad), bad);
  assert.equal(p.cross_repo_mechanisms.repo, null, 'non-allowlisted repo becomes UNKNOWN (null)');
  assert.equal(p.xrepo.at(-1).repo, null);
});
test('scanner reports violation classes only, never the matched text', () => {
  const hits = scanText('mail me@example.com tok ghp_' + 'C'.repeat(30) + ' see github.com/someone/secret-repo and humanaios-ui/secret-repo, @handle1, /root/x/y, 10.0.0.1');
  for (const c of ['EMAIL', 'TOKEN', 'NON_ALLOWLISTED_REPO_URL', 'NON_ALLOWLISTED_REPO', 'HANDLE', 'LOCAL_PATH', 'IP_ADDRESS']) assert.ok(hits.includes(c), c);
  assert.ok(hits.every((h) => /^[A-Z_]+$/.test(h)));
  assert.deepEqual(scanText('humanaios-ui/operations@cb46954c7b43 and humanaios-ui/lasting-light-ai#89'), []);
});
test('malformed source content is escaped and a restricted-looking PR title blocks publication (fail closed)', () => {
  const o = clone(BASE); o.cross_repo_mechanisms.mechanisms[0].maturity = '<script>alert(1)</script> & "q"'; o.open_prs[0].title = '<script>x</script>';
  const r = gen(o); const svg = r.outputs['lasting-light-ai-observatory.svg'];
  assert.ok(!/<script/i.test(svg) && !/<script/i.test(r.outputs['SYSTEMS_ANALYSIS.md']));
  const e = clone(BASE); e.cross_repo_mechanisms.mechanisms[0].maturity = 'ping dev@example.org';
  assert.throws(() => gen(e), (err) => err.failureClass === 'BOUNDARY' && !/dev@example\.org/.test(err.message + JSON.stringify(err.classes)));
});
const committedFiles = () => execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' }).split('\n').filter(Boolean);
test('every committed or generated observatory artifact passes the allowlist scan; raw input is not committed', () => {
  const files = committedFiles().filter((f) => /^(docs\/observatory\/|docs\/OBSERVATORY|\.github\/workflows\/observatory|scripts\/observatory|tests\/observatory)/.test(f) && existsSync(f));
  assert.ok(files.some((f) => f.endsWith('.svg')) && files.some((f) => f.endsWith('evidence-manifest.json')));
  const bodyClasses = ['EMAIL', 'TOKEN', 'PRIVATE_KEY', 'BEARER', 'COMMENT_BODY_KEY', 'NON_ALLOWLISTED_REPO_URL'];
  for (const f of files) {
    if (/^(scripts|tests)\//.test(f)) continue; // source code legitimately contains the patterns it detects
    const hits = scanText(readFileSync(f, 'utf8')).filter((h) => bodyClasses.includes(h) || !/\.md$/.test(f) && h !== 'NON_ALLOWLISTED_REPO');
    assert.deepEqual(hits, [], `${f}: ${hits.join(',')}`);
  }
  assert.ok(!committedFiles().some((f) => /observation(\.raw)?\.json$/.test(f) && !/observation\.public\.json$/.test(f)), 'raw observation must not be committed');
  assert.match(readFileSync('.gitignore', 'utf8'), /^\.observatory-raw\/$/m);
  const pub = JSON.parse(readFileSync(PUB, 'utf8'));
  assert.deepEqual(projectPublic(pub), pub, 'committed input must already be an allowlist projection');
});
test('no personal names or handles beyond the repository owner appear in committed outputs', () => {
  const owner = new Set(['humanaios-ui']);
  for (const f of committedFiles().filter((x) => /^docs\/observatory\/[^/]+\.(svg|md|json)$/.test(x))) {
    const t = readFileSync(f, 'utf8');
    for (const m of t.matchAll(/github\.com\/([A-Za-z0-9-]+)\//g)) assert.ok(owner.has(m[1]), `${f}: ${m[1]}`);
    assert.ok(!/@[A-Za-z][A-Za-z0-9-]{2,}\b(?<!@sha)/.test(t.replace(/[\w./-]+@[0-9a-f]{7,40}/g, '')), `${f}: handle-like text`);
  }
});

// ---- mechanism reconciliation, dataset and defect claims ---------------------------------------------------------
test('mechanisms: local absence is distinguished from cross-repo availability; nothing is called integrated', () => {
  const rm = claim(base, 'method-resource-miner'); const sr = claim(base, 'method-signal-router'); const bro = claim(base, 'method-resource-brokerage');
  assert.ok(!/private/i.test(rm.text), 'earlier "private repo" claim was wrong and must be gone');
  assert.match(rm.text, /CROSS-REPO \(humanaios-ui\/operations@cb46954c7b43\)/);
  assert.match(rm.text, /no local implementation|no consumer|not integrated/i);
  assert.match(sr.text, /planned|not implemented|no implementation/i);
  assert.ok(!/integrated here|wired/i.test(bro.text) || /not integrated|not wired/i.test(bro.text));
  assert.ok(base.manifest.claims.some((c) => c.id === 'xrepo-document-source-reflex') && base.manifest.claims.some((c) => c.id === 'xrepo-ai-context'));
  assert.ok(base.manifest.claims.every((c) => !/^operationally verified$/i.test(c.method)), 'no mechanism claimed operationally verified');
});
test('dataset totals are traced by source and not merged; protocol/formula are labelled unratified', () => {
  const d = claim(base, 'dataset-size');
  for (const s of ['475', '629', '630']) assert.ok(d.text.includes(s), s);
  assert.match(d.text, /not independent cohorts|never merged/);
  assert.equal(d.verification, 'CONFLICTING');
  assert.match(claim(base, 'protocol-version').label, /UNRATIFIED/);
  assert.match(claim(base, 'dimension-count').text, /14/);
  assert.match(claim(base, 'findings-registry').text, /F-21|F-H1-CONFIRMED/);
});
test('workflow-defect claim: multi-document workflow + zero-job failed run is RED; absence is not reported as a defect', () => {
  assert.equal(claim(base, 'workflow-defect').status, 'RED');
  const o = clone(BASE); o.files.workflows.forEach((w) => { w.yaml_documents = 1; });
  assert.equal(claim(gen(o), 'workflow-defect').status, 'BLUE');
  const u = clone(BASE); u.files.workflows = null;
  assert.equal(claim(gen(u), 'workflow-defect').status, 'GRAY');
});

// ---- collector: pagination caps, omitted counts, head movement (fake gh) --------------------------------------------
function fakeGh(dir, scenario) {
  mkdirSync(join(dir, 'bin'), { recursive: true });
  const f = join(dir, 'bin', 'gh');
  writeFileSync(join(dir, 'bin', 'package.json'), '{"type":"commonjs"}');
  writeFileSync(f, `#!${process.execPath}
const fs = require('fs'); const a = process.argv.slice(2); const S = ${JSON.stringify(scenario)};
const cf = ${JSON.stringify(join(dir, 'count'))}; let n = 0; try { n = Number(fs.readFileSync(cf, 'utf8')); } catch {}
const out = (x) => { process.stdout.write(JSON.stringify(x)); process.exit(0); };
const fail = () => { process.stderr.write('x'); process.exit(1); };
const q = a[0] === 'api' && a[1] === 'graphql' ? a[3].replace(/^query=/, '') : null;
const sha = (c) => c.repeat(40);
if (q) {
  if (q.includes('pullRequests(states:OPEN')) {
    const after = /after:"(\\d+)"/.exec(q); const start = after ? Number(after[1]) : 0; const size = 25; const total = S.pr_total;
    const nodes = []; for (let i = start; i < Math.min(total, start + size); i++) nodes.push({ number: i + 1, title: 't' + i, isDraft: false, headRefOid: sha('1'), baseRefOid: sha('2'), updatedAt: '2026-01-01T00:00:00Z', mergeable: 'MERGEABLE', reviewDecision: null,
      reviewThreads: i === 0 ? { totalCount: S.threads_first_total, pageInfo: { hasNextPage: S.threads_first_total > 3, endCursor: '3' }, nodes: S.first_threads } : { totalCount: 0, pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } });
    const next = start + size < total; out({ data: { repository: { pullRequests: { totalCount: total, pageInfo: { hasNextPage: next, endCursor: String(start + size) }, nodes } } } });
  }
  if (q.includes('reviewThreads(first:100,after:')) out({ data: { repository: { pullRequest: { reviewThreads: { pageInfo: { hasNextPage: true, endCursor: 'x' }, nodes: [{ isResolved: false, isOutdated: false }] } } } } });
  if (q.includes('issues(states:OPEN')) out({ data: { repository: { issues: { totalCount: 0, pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } } } });
  if (q.includes('MERGED')) out({ data: { repository: { pullRequests: { totalCount: 0, nodes: [] } } } });
  fail();
}
const p = a[1] || '';
if (/commits\\/HEAD$/.test(p) && p.startsWith('repos/humanaios-ui/lasting-light-ai')) { fs.writeFileSync(cf, String(n + 1)); out({ sha: S.head_moves && n >= 1 ? sha('9') : S.head }); }
if (/commits\\/HEAD$/.test(p)) out({ sha: sha('5') });
if (p.includes('actions/runs?')) out({ total_count: 0, workflow_runs: [] });
if (p.includes('/check-runs')) out({ total_count: 1, check_runs: [{ name: 'c', status: 'completed', conclusion: 'success', head_sha: sha('7') }] });
if (p.endsWith('/status')) out({ state: 'success', sha: sha('1') });
if (/^repos\\/humanaios-ui\\/[A-Za-z-]+$/.test(p)) out({ visibility: 'public' });
if (p.includes('/contents/')) out({ sha: sha('6') });
fail();
`);
  chmodSync(f, 0o755);
}
function collect(scenario) {
  const dir = scratch();
  const src = join(dir, 'src'); mkdirSync(src);
  for (const c of [['init', '-q'], ['-c', 'user.name=t', '-c', 'user.email=t@t.t', 'commit', '-q', '--allow-empty', '-m', 'x']]) execFileSync('git', c, { cwd: src });
  const headSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: src, encoding: 'utf8' }).trim();
  fakeGh(dir, { ...scenario, head: headSha });
  const out = join(dir, 'raw.json');
  const r = spawnSync(process.execPath, ['scripts/observatory-collect.mjs', '--source-dir', src, '--out', out], { env: { ...process.env, PATH: join(dir, 'bin') + ':' + process.env.PATH }, encoding: 'utf8' });
  const raw = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : null;
  return { dir, r, raw, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}
const FIRST = [{ isResolved: false, isOutdated: true }, { isResolved: false, isOutdated: false }, { isResolved: true, isOutdated: true }];
test('collector: PR cap is explicit, omitted count reported, collection marked incomplete', () => {
  const c = collect({ pr_total: 80, threads_first_total: 3, first_threads: FIRST, head_moves: false });
  try {
    assert.equal(c.r.status, 0, c.r.stderr);
    const cv = c.raw.coverage.find((x) => x.name === 'open_prs');
    assert.deepEqual([cv.total_available, cv.inspected, cv.omitted, cv.cap, cv.complete], [80, 50, 30, 50, false]);
    assert.equal(freshness(projectPublic(c.raw), null, c.raw.observed_at).status, 'PARTIAL');
  } finally { c.cleanup(); }
});
test('collector: unresolved and outdated threads counted separately; check keeps its own head_sha', () => {
  const c = collect({ pr_total: 2, threads_first_total: 3, first_threads: FIRST, head_moves: false });
  try {
    const p = c.raw.open_prs[0];
    assert.deepEqual([p.threads_total, p.unresolved_threads, p.outdated_threads, p.unresolved_outdated_threads], [3, 2, 2, 1]);
    const pc = c.raw.pr_checks[0];
    assert.equal(pc.head_sha, '1'.repeat(40)); assert.equal(pc.checks[0].head_sha, '7'.repeat(40));
    assert.notEqual(pc.checks[0].head_sha, pc.head_sha, 'PR head SHA must not be copied into a check record');
    assert.equal(c.raw.coverage.find((x) => x.name === 'open_prs').complete, true);
  } finally { c.cleanup(); }
});
test('collector: thread pagination hitting its cap leaves thread counts UNKNOWN (null), never zero', () => {
  const c = collect({ pr_total: 1, threads_first_total: 400, first_threads: FIRST, head_moves: false });
  try {
    const p = c.raw.open_prs[0];
    assert.equal(p.unresolved_threads, null); assert.equal(p.threads_total, null);
    const cv = c.raw.coverage.find((x) => x.name === 'review_threads');
    assert.equal(cv.complete, false); assert.ok(cv.omitted > 0 || cv.total_available === null);
  } finally { c.cleanup(); }
});
test('collector: head re-read after collection; a moved head is recorded and the snapshot is STALE', () => {
  const c = collect({ pr_total: 1, threads_first_total: 0, first_threads: [], head_moves: true });
  try {
    assert.equal(c.raw.live_head_start_sha, c.raw.observed_sha); assert.equal(c.raw.live_head_sha, '9'.repeat(40));
    assert.equal(freshness(projectPublic(c.raw), null, c.raw.observed_at).status, 'STALE');
    assert.ok(c.raw.collection_cost.api_requests > 5 && Number.isInteger(c.raw.collection_cost.ms));
  } finally { c.cleanup(); }
});
test('collector: raw output goes to a gitignored path by default and the repo ignores it', () => {
  const src = readFileSync('scripts/observatory-collect.mjs', 'utf8');
  assert.match(src, /\.observatory-raw\/observation\.raw\.json/);
  assert.ok(statSync('scripts/observatory-collect.mjs').size > 0 && readdirSync('scripts').includes('observatory-boundary.mjs'));
});
