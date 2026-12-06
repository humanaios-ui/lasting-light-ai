// FDS: F3-Component | Purpose: Observatory E0 pipeline + CLI (dry-run by default; never commits or pushes) | Status: E0 DRAFT
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GENERATOR_VERSION, HOOKS, STATUS_WORD, canonical, classifyEvent, decide, deriveClaims, finalizeClaims, freshness, sectionDecisions, sha256, validateClaims } from './observatory-lib.mjs';
import { renderMarkdown, renderSvg, mdEsc } from './observatory-render.mjs';
import { writeStatus } from './observatory-status.mjs';
import { projectPublic, assertPublicSafe, BoundaryError } from './observatory-boundary.mjs';

export const FILES = Object.freeze({ svg: 'lasting-light-ai-observatory.svg', md: 'SYSTEMS_ANALYSIS.md', manifest: 'evidence-manifest.json' });

function staticSections(ctx) {
  const M = ctx.measurements; const obs = ctx.obs; const claims = ctx.claims;
  const u = (v, unit = '') => (v === null || v === undefined ? 'UNKNOWN' : `${v}${unit}`);
  const supported = claims.filter((c) => c.verification === 'VERIFIED_AT_REVISION' && !c.hold).length;
  const stale = claims.filter((c) => c.verification === 'STALE' || c.stale_from).length;
  const records = (obs.ci && obs.ci.runs ? obs.ci.runs.length : 0) + (obs.open_prs || []).length + (obs.merged_prs || []).length + (obs.open_issues || []).length + (obs.xrepo || []).length + ((obs.files && obs.files.inspected_file_count) || 0);
  const rv = M && M.review_burden;
  return [
    '## Update mechanism (proposal; DISABLED by default)', '',
    '**Determination — reuse before build.** Locally this repo has no Signal Router, Session Graph, Truth Maintenance or On-Track Reflex implementation (text search found none). **Cross-repository they are not all absent:** humanaios-ui/operations contains Resource Miner, INTENT-OS, a claim state machine, a document-source reflex (stale-receipt detection), On-Track progress, SCVC and a chat-graph builder (see section G for repo-qualified paths and SHAs); none is wired to this repo, and Signal Router exists there only as planned work. This repo reuses GitHub Actions events as the signal source, the `tests/*.node.test.mjs` + `docs/*_E0.md` conventions, and the `gh` CLI as observer. A deterministic content-hash guard is sufficient at this scale (full regeneration costs milliseconds), so **no new event system, database, cache or monitoring service is added**. Importing operations mechanisms is a proposed integration needing a human decision (and a sibling observatory exists on an operations draft PR; which is canonical is also a human decision).', '',
    'Workflow: `.github/workflows/observatory-e0.yml` (reviewable, inactive).', '',
    '- **Three independent authorization levels** (each its own gate; setting one never enables another — proven by tests that parse the workflow and evaluate its `if:` expressions over a truth table):',
    '  1. *Manual dry run:* `workflow_dispatch` AND `vars.OBSERVATORY_MANUAL_ENABLED == \'true\'` AND input `confirm == \'DRY-RUN\'`.',
    '  2. *Event-driven refresh (dry-run artifact only):* non-dispatch events AND `vars.OBSERVATORY_EVENTS_ENABLED == \'true\'`.',
    '  3. *Publication:* a commented-out job needing `vars.OBSERVATORY_PUBLISH_ENABLED == \'true\'` AND the `observatory-publish` environment with required human reviewers. It is not active; no job holds `contents: write`.',
    '  The `schedule:` trigger is commented out and marked "requires explicit authorization".',
    '- **Trusted code:** the collector runs from the reviewed checkout (default branch; `pull_request_target` runs the default-branch file). The observed content is a separate default-branch checkout without credentials, read as DATA ONLY. The pull-request head is never checked out. Events handled when enabled: push to the default branch, PR head changes, `workflow_run` completion, `issues`, `pull_request_review`, `pull_request_review_comment` (no review-thread-resolved event exists: resolution and CI/issue changes without a new commit are caught by the next refresh or reconcile).',
    '- **Pipeline per event:** (a) classify the event and the changed source; (b) find affected claims and transitive dependents; (c) RECOMPUTE / validated REUSE / HOLD per claim; (d) validate evidence; (e) regenerate SVG, report and manifest through the allowlist projection; (f) scan outputs against the public boundary and fail closed.',
    '- **Observation integrity:** bounded pagination with explicit caps and a coverage record per collection (total available / inspected / omitted / inaccessible); unresolved and outdated review threads counted separately; each check run keeps its own `head_sha` (a mismatch is STALE/UNKNOWN, never copied from the PR head); the default-branch head is re-read after collection and a move marks the snapshot STALE; incomplete coverage marks it PARTIAL. Freshness is bound to SHA, coverage, observation time and a 24 h TTL, not the commit SHA alone.',
    '- **Four revisions** are distinguished: observed source, collector (the trusted code that ran), generated output (assigned by the commit that stores it; never self-referenced) and current repository head.',
    '- **Guards:** `paths-ignore: docs/observatory/**`; bot-actor guard and `[skip ci]` / `[observatory-skip]` markers; read-only token; concurrency group with `cancel-in-progress` and an idempotency key (source SHA + input hash, observation timestamp excluded); no write when the content hash (generation timestamp excluded) is unchanged; out-of-order observations older than the stored snapshot are HELD.',
    '- **Failure handling:** output is staged and replaced only after validation and the boundary scan; on failure the last valid snapshot stays byte-identical. A separate script/job (`observatory-status.mjs`, independent of the generator) writes `observatory-status.json/.svg`. CURRENT needs a reported success, a FRESH manifest, a matching head and an unexpired TTL; failure, cancellation, skip, missing result or missing manifest can only give STALE or UNKNOWN. Failure text is fixed per class code and never echoes source content.',
    '- **Stable image path:** `docs/observatory/lasting-light-ai-observatory.svg` (latest approved snapshot).',
    '- **Proposed README snippet (NOT applied; README untouched):**', '',
    '```md', '![Lasting Light AI research observatory (candidate snapshot)](docs/observatory/lasting-light-ai-observatory.svg)', '', 'Snapshot status: docs/observatory/observatory-status.svg', '```', '',
    '## Candidate-branch execution (before merge)', '',
    'GitHub only offers `workflow_dispatch` for a workflow file that exists on the default branch, so the complete workflow cannot be dispatched on this PR branch before merge. Options, none performed on hosted runners: (1) **local runner** — `OBSERVATORY_MANUAL_ENABLED=true npm run observatory:local -- --level manual --source-dir <checkout of main>` mirrors the gates and steps (collect, generate, status) and writes only to `.observatory-raw/` (gitignored); (2) `act` (not installed here; not run); (3) after a human merges while all variables are unset, `gh workflow run observatory-e0.yml --ref <branch> -f confirm=DRY-RUN` still needs the Level 1 variable. No variable was set.', '',
    '## How a human enables it (NOT performed here)', '',
    '1. Review the workflow, scripts and tests in this PR independently; complete the public/private boundary review of every committed output.',
    '2. Merge only by your own decision. *Level 1:* set repository variable `OBSERVATORY_MANUAL_ENABLED=true`; then run the workflow manually with `confirm=DRY-RUN` and inspect the artifact.',
    '3. *Level 2 (separate decision):* set `OBSERVATORY_EVENTS_ENABLED=true` for event-driven dry-run refresh. To add periodic reconciliation, uncomment the `schedule:` block in a reviewed commit (requires explicit authorization).',
    '4. *Level 3 (separate decision):* create environment `observatory-publish` with required reviewers, uncomment the `publish` job in a reviewed commit, set `OBSERVATORY_PUBLISH_ENABLED=true`, and confirm branch protection allows the bot commit. Until each step is taken, the level stays off; nothing is committed, deployed or scheduled.', '',
    '## Reproduction', '',
    '```sh', 'git worktree add ../source-main <observed SHA>   # observed source, read as data',
    'node scripts/observatory-collect.mjs --source-dir ../source-main      # needs `gh` auth; read-only; writes .observatory-raw/observation.raw.json (NOT committed)',
    'node scripts/observatory-run.mjs --observation .observatory-raw/observation.raw.json --out docs/observatory --generated-at <ISO time> --prior none --write-public-input docs/observatory/inputs/observation.public.json',
    'node --test tests/observatory.node.test.mjs   # and: npm run observatory:mutate', '```', '',
    'Generation is offline and deterministic given the observation, prior manifest and `--generated-at`. Only the allowlisted public projection (`inputs/observation.public.json`) is committed.', '',
    '## Measurements (recorded, not estimated)', '',
    '| Measure | Value |', '|---|---|',
    `| Source records inspected (runs, PRs, issues, repos, files) | ${records} |`, `| Claims in register | ${claims.length} |`, `| Claims supported by directly observed state at the revision (not self-report) | ${supported} |`,
    `| Stale claims detected in this snapshot | ${stale} |`, `| Contradictions preserved | ${claims.filter((c) => c.verification === 'CONFLICTING').length} |`,
    `| Claims on HOLD | ${claims.filter((c) => c.decision === 'HOLD').length} |`,
    `| Collection time / API requests (live collection) | ${u(M && M.collection_ms, ' ms')} / ${u(M && M.api_requests)} |`, `| Validation time (derive + decide + validate, median) | ${u(M && M.validation_ms, ' ms')} |`, `| Rendering time (SVG + report, estimate = full − validation) | ${u(M && M.render_ms_estimate, ' ms')} |`, `| Runner overhead | ${u(M && M.runner_overhead)} |`,
    `| Generation time, full regeneration (median of ${u(M && M.runs)} runs) | ${u(M && M.full_ms, ' ms')} |`, `| Regeneration with prior snapshot + decisions (median) | ${u(M && M.with_prior_ms, ' ms')} |`,
    `| Full vs selective | Selective only changes decision labels; derivation and render are re-run either way, so no saving was measured. Full regeneration preferred. |`,
    `| Fixture verification (tests at measurement time) | ${u(M && M.tests_pass)} passed / ${u(M && M.tests_fail)} failed |`, `| Stale-detection correctness | ${M && M.tests_fail === 0 ? 'all stale/mismatch negative fixtures behaved as specified (fixture-level only)' : 'UNKNOWN'} |`,
    `| Human review burden | ${rv ? `${rv.handwritten_files} hand-written files / ${rv.handwritten_lines} lines + ${rv.generated_files} generated files; 3 decisions (boundary review, enablement, ACAT ratification dependency)` : 'UNKNOWN'} |`,
    `| Runtime dependencies introduced | ${u(M && M.dependencies_introduced)} (node built-ins only) |`, `| Unresolved requirements | ${claims.filter((c) => c.hold || c.status === 'GRAY').length} claims GRAY or on HOLD |`,
    '| Human usefulness | UNKNOWN (not measured) |', '| Actual human benefit / net resource benefit | UNKNOWN |', '',
    `Measurements recorded: ${u(M && M.recorded_at)}.`,
  ];
}

export function runPipeline({ observation: observationIn, event = null, prior = null, generatedAt, measurements = null, restricted = [] }) {
  let observation = observationIn;
  const cls = classifyEvent(event);
  if (cls.kind === 'ignore') return { action: 'IGNORE', reason: cls.reason };
  if (cls.kind === 'hold') return { action: 'HOLD', reason: cls.reason };
  if (!observation || typeof observation !== 'object' || observation.schema !== 'observatory-observation/2') return { action: 'HOLD', reason: 'MALFORMED_OBSERVATION: schema mismatch' };
  observation = projectPublic(observation); // allowlist projection: only permitted fields reach the generator
  const priorAt = prior && prior.observed ? Date.parse(prior.observed.observed_at) : NaN;
  const thisAt = Date.parse(observation.observed_at);
  if (!Number.isFinite(thisAt)) return { action: 'HOLD', reason: 'MALFORMED_OBSERVATION: observation timestamp invalid' };
  if (Number.isFinite(priorAt) && thisAt < priorAt) return { action: 'HOLD', reason: 'OUT_OF_ORDER: observation older than the stored snapshot' };
  const { observed_at, ...inputs } = observation;
  const inputHash = sha256(canonical(inputs));
  const key = `${observation.observed_sha}:${inputHash}`;
  if (prior && prior.idempotency_key === key) return { action: 'NOOP_DUPLICATE', reason: 'idempotency key already processed', key };

  const fresh = freshness(observation, cls.revision, generatedAt);
  let claims = deriveClaims(observation);
  claims.push(...restricted); // visibility boundary is enforced below
  claims = finalizeClaims(claims, observation, fresh, prior);
  claims = decide(claims, cls.changed, prior);
  validateClaims(claims, fresh);
  const publicClaims = claims.filter((c) => c.visibility === 'public');
  const withheld = claims.length - publicClaims.length;

  const ctx = { obs: observation, claims: publicClaims, fresh, generatedAt, measurements, idempotencyKey: key, generator: GENERATOR_VERSION, staticSections: () => [] };
  ctx.staticSections = () => staticSections(ctx);
  const svg = renderSvg(ctx);
  const md = renderMarkdown(ctx);
  const norm = (s) => s.split(generatedAt).join('GENERATED_AT');
  const contentHash = sha256(norm(svg) + '\u0000' + norm(md));
  if (prior && prior.content_hash === contentHash) return { action: 'NOOP_UNCHANGED', reason: 'regenerated content identical (generation timestamp excluded)', key, contentHash };
  const manifest = {
    schema: 'observatory-manifest/1', generator: GENERATOR_VERSION, authority_effect: 'NONE',
    revisions: { observed_source: observation.observed_sha, collector: (observation.collector && observation.collector.revision) || null, generated_output: 'ASSIGNED_BY_COMMIT_THAT_STORES_IT',
      current_repository_head: observation.live_head_sha ?? null, live_head_at_collection_start: observation.live_head_start_sha ?? null },
    observed: { repo: observation.repo, source_sha: observation.observed_sha, live_head_sha: observation.live_head_sha ?? null, observed_at, valid_until: fresh.valid_until },
    coverage: observation.coverage ?? 'UNKNOWN', collection_cost: observation.collection_cost ?? 'UNKNOWN',
    generation: { generated_at: generatedAt, trigger: cls.name }, freshness: fresh, idempotency_key: key, input_hash: inputHash, content_hash: contentHash,
    visibility: { public_claims: publicClaims.length, withheld_restricted_claims: withheld },
    sections: sectionDecisions(publicClaims), hooks: HOOKS,
    claims: publicClaims.map(({ requires, ...c }) => c),
    truth_ladder: { implemented: 'OBSERVED', locally_tested: publicClaims.find((c) => c.id === 'local-tests').label, hosted_ci_tested: publicClaims.find((c) => c.id === 'ci-exact-head').label,
      independently_verified: 'UNKNOWN', human_accepted: 'UNKNOWN', authorized_for_deployment: publicClaims.find((c) => c.id === 'authorization').label, actual_human_benefit: 'UNKNOWN', net_resource_benefit: 'UNKNOWN' },
    measurements: measurements ?? 'UNKNOWN',
  };
  const outputs = { [FILES.svg]: svg, [FILES.md]: md, [FILES.manifest]: JSON.stringify(manifest, null, 2) + '\n' };
  assertPublicSafe(outputs);
  return { action: 'WRITE', key, contentHash, outputs, manifest, claims: publicClaims };
}

// Stage, then replace: a failure before the rename step leaves the previous snapshot untouched.
export function publishAtomically(dir, outputs) {
  const stage = join(dir, '.staging');
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  try {
    for (const [n, c] of Object.entries(outputs)) writeFileSync(join(stage, n), c);
    for (const n of Object.keys(outputs)) renameSync(join(stage, n), join(dir, n));
  } finally { rmSync(stage, { recursive: true, force: true }); }
}

const readJson = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };

export function main(argv, env = process.env) {
  const a = (n, d) => { const i = argv.indexOf('--' + n); return i > -1 ? argv[i + 1] : d; };
  const out = a('out', 'docs/observatory');
  const prior = readJson(a('prior', join(out, FILES.manifest)));
  const generatedAt = a('generated-at', new Date().toISOString());
  const now = generatedAt;
  const obsPath = a('observation', '.observatory-raw/observation.raw.json');
  const evPath = a('event', env.GITHUB_EVENT_PATH);
  const evName = a('event-name', env.GITHUB_EVENT_NAME);
  let event = null; let observation = null;
  mkdirSync(out, { recursive: true });
  try {
    observation = JSON.parse(readFileSync(obsPath, 'utf8'));
    if (evName) event = { name: evName, payload: evPath && existsSync(evPath) ? readJson(evPath) : null };
    const res = runPipeline({ observation, event, prior, generatedAt, measurements: readJson(a('measurements', 'docs/observatory/inputs/measurements.json')) });
    console.log(`observatory: ${res.action}${res.reason ? ' — ' + res.reason : ''}`);
    if (res.action === 'WRITE') publishAtomically(out, res.outputs);
    const stateManifest = res.action === 'WRITE' ? res.manifest : prior;
    const pi = a('write-public-input', null);
    if (pi && res.action === 'WRITE') writeFileSync(pi, JSON.stringify(projectPublic(observation), null, 2) + '\n');
    writeStatus({ dir: out, manifest: stateManifest, liveHead: observation.live_head_sha ?? null, now, result: 'success', failure: res.action === 'HOLD' ? { failure_class: 'HOLD' } : null });
    return res.action === 'HOLD' ? 2 : 0;
  } catch (e) {
    const fc = e instanceof BoundaryError ? 'BOUNDARY' : e.failureClass || 'GENERATION';
    console.error('observatory: FAILED — last valid snapshot preserved. class=' + fc);
    writeStatus({ dir: out, manifest: prior, liveHead: observation && observation.live_head_sha ? observation.live_head_sha : null, now, result: 'failure', failure: { failure_class: fc } });
    return 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
