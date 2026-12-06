// FDS: F3-Component | Purpose: Observatory E0 pipeline + CLI (dry-run by default; never commits or pushes) | Status: E0 DRAFT
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GENERATOR_VERSION, HOOKS, STATUS_WORD, canonical, classifyEvent, decide, deriveClaims, finalizeClaims, freshness, sectionDecisions, sha256, validateClaims } from './observatory-lib.mjs';
import { renderMarkdown, renderSvg, mdEsc } from './observatory-render.mjs';
import { writeStatus } from './observatory-status.mjs';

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
    '**Determination — reuse before build.** The repo has no Signal Router, Session Graph, Truth Maintenance or On-Track Reflex implementation (text search found none). GitHub Actions events are the existing signal source, the `tests/*.node.test.mjs` + `docs/*_E0.md` conventions the existing review path, and the `gh` CLI the existing observer (as in `scripts/document_census.py`). A deterministic content-hash guard is sufficient at this scale (full regeneration costs milliseconds), so **no new event system, database or monitoring service is added**. Revisit only if regeneration cost or event volume is measured to be a problem.', '',
    'Workflow: `.github/workflows/observatory-e0.yml` (reviewable, inactive).', '',
    '- **Gating:** every job requires repository variable `OBSERVATORY_ENABLED == \'true\'` (unset by default). `workflow_dispatch` is dry-run only. The `schedule:` trigger is commented out and marked "requires explicit authorization". There is no commit-back job in the active file; the publish job is a commented block that also needs `OBSERVATORY_PUBLISH == \'true\'`.',
    '- **Events handled (when enabled):** push to default branch, `pull_request` head changes, `workflow_run` completion of existing workflows, `issues`, `pull_request_review`, `pull_request_review_comment` (GitHub Actions has no review-thread-resolved event; resolution is caught by reconcile).',
    '- **Pipeline per event:** (a) classify the event and the changed source; (b) find affected claims and transitive dependents; (c) choose RECOMPUTE / validated REUSE / HOLD per claim; (d) validate evidence (no GREEN without verified fresh evidence; complete evidence records); (e) regenerate SVG, report and manifest; (f) publish only public-visibility claims (restricted claims are counted, never rendered).',
    '- **Guards:** `paths-ignore: docs/observatory/**`; actor guard (`github-actions[bot]`) and `[skip ci]` / `[observatory-skip]` markers; read-only token (`contents: read`) so the workflow cannot re-trigger itself with `GITHUB_TOKEN` pushes; concurrency group with `cancel-in-progress` and an idempotency key (source SHA + input hash, observation timestamp excluded); no write when the content hash (generation timestamp excluded) is unchanged; a CI claim is valid only when the check run `head_sha` equals the observed SHA, otherwise STALE / UNKNOWN, never green.',
    '- **Failure handling:** the generator stages output and replaces files only after validation; on any failure the last valid snapshot stays byte-identical. A separate script/job (`observatory-status.mjs`, independent of the generator) writes `observatory-status.json` and `observatory-status.svg` showing state, last valid source SHA/time and failure class. Not colour alone.',
    '- **Stable image path:** `docs/observatory/lasting-light-ai-observatory.svg` (latest approved snapshot).',
    '- **Proposed README snippet (NOT applied; README untouched):**', '',
    '```md', '![Lasting Light AI research observatory (candidate snapshot)](docs/observatory/lasting-light-ai-observatory.svg)', '', 'Snapshot status: docs/observatory/observatory-status.svg', '```', '',
    '## How a human enables it (NOT performed here)', '',
    '1. Review the workflow, scripts and tests in this PR independently; complete the public/private boundary review of the SVG.',
    '2. Merge only by your own decision. Then set repository variable `OBSERVATORY_ENABLED=true` (Settings → Variables). Manual dispatch then produces a dry-run artifact only.',
    '3. To add periodic reconciliation: uncomment the `schedule:` block in the workflow in a reviewed commit (requires explicit authorization).',
    '4. To allow publication: grant `contents: write` to the publish job by uncommenting it, set `OBSERVATORY_PUBLISH=true`, and confirm branch protection allows the bot commit. Until all steps are taken, nothing is committed, deployed or scheduled.', '',
    '## Reproduction', '',
    '```sh', 'git checkout <observed SHA>            # the collector refuses nothing; it records git HEAD', 'node scripts/observatory-collect.mjs      # needs `gh` auth; read-only; writes docs/observatory/inputs/observation.json',
    'node scripts/observatory-run.mjs --observation docs/observatory/inputs/observation.json --out docs/observatory --generated-at <ISO time>', 'node --test tests/observatory.node.test.mjs', '```', '',
    'Generation is offline and deterministic given the observation file, prior manifest and `--generated-at`. Local-test evidence comes from `docs/observatory/inputs/local-tests.json` (recorded by hand from a real run).', '',
    '## Measurements (recorded, not estimated)', '',
    '| Measure | Value |', '|---|---|',
    `| Source records inspected (runs, PRs, issues, repos, files) | ${records} |`, `| Claims in register | ${claims.length} |`, `| Claims supported by directly observed state at the revision (not self-report) | ${supported} |`,
    `| Stale claims detected in this snapshot | ${stale} |`, `| Contradictions preserved | ${claims.filter((c) => c.verification === 'CONFLICTING').length} |`,
    `| Claims on HOLD | ${claims.filter((c) => c.decision === 'HOLD').length} |`,
    `| Generation time, full regeneration (median of ${u(M && M.runs)} runs) | ${u(M && M.full_ms, ' ms')} |`, `| Regeneration with prior snapshot + decisions (median) | ${u(M && M.with_prior_ms, ' ms')} |`,
    `| Full vs selective | Selective only changes decision labels; derivation and render are re-run either way, so no saving was measured. Full regeneration preferred. |`,
    `| Fixture verification (tests at measurement time) | ${u(M && M.tests_pass)} passed / ${u(M && M.tests_fail)} failed |`, `| Stale-detection correctness | ${M && M.tests_fail === 0 ? 'all stale/mismatch negative fixtures behaved as specified (fixture-level only)' : 'UNKNOWN'} |`,
    `| Human review burden | ${rv ? `${rv.handwritten_files} hand-written files / ${rv.handwritten_lines} lines + ${rv.generated_files} generated files; 3 decisions (boundary review, enablement, ACAT ratification dependency)` : 'UNKNOWN'} |`,
    `| Runtime dependencies introduced | ${u(M && M.dependencies_introduced)} (node built-ins only) |`, `| Unresolved requirements | ${claims.filter((c) => c.hold || c.status === 'GRAY').length} claims GRAY or on HOLD |`,
    '| Human usefulness | UNKNOWN (not measured) |', '| Actual human benefit / net resource benefit | UNKNOWN |', '',
    `Measurements recorded: ${u(M && M.recorded_at)}.`,
  ];
}

export function runPipeline({ observation, event = null, prior = null, generatedAt, measurements = null, restricted = [] }) {
  const cls = classifyEvent(event);
  if (cls.kind === 'ignore') return { action: 'IGNORE', reason: cls.reason };
  if (cls.kind === 'hold') return { action: 'HOLD', reason: cls.reason };
  if (!observation || typeof observation !== 'object' || observation.schema !== 'observatory-observation/1') return { action: 'HOLD', reason: 'MALFORMED_OBSERVATION: schema mismatch' };
  const { observed_at, ...inputs } = observation;
  const inputHash = sha256(canonical(inputs));
  const key = `${observation.observed_sha}:${inputHash}`;
  if (prior && prior.idempotency_key === key) return { action: 'NOOP_DUPLICATE', reason: 'idempotency key already processed', key };

  const fresh = freshness(observation, cls.revision);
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
    observed: { repo: observation.repo, source_sha: observation.observed_sha, live_head_sha: observation.live_head_sha ?? null, observed_at },
    generation: { generated_at: generatedAt, trigger: cls.name }, freshness: fresh, idempotency_key: key, input_hash: inputHash, content_hash: contentHash,
    visibility: { public_claims: publicClaims.length, withheld_restricted_claims: withheld },
    sections: sectionDecisions(publicClaims), hooks: HOOKS,
    claims: publicClaims.map(({ requires, ...c }) => c),
    truth_ladder: { implemented: 'OBSERVED', locally_tested: publicClaims.find((c) => c.id === 'local-tests').label, hosted_ci_tested: publicClaims.find((c) => c.id === 'ci-exact-head').label,
      independently_verified: 'UNKNOWN', human_accepted: 'UNKNOWN', authorized_for_deployment: publicClaims.find((c) => c.id === 'authorization').label, actual_human_benefit: 'UNKNOWN', net_resource_benefit: 'UNKNOWN' },
    measurements: measurements ?? 'UNKNOWN',
  };
  return { action: 'WRITE', key, contentHash, outputs: { [FILES.svg]: svg, [FILES.md]: md, [FILES.manifest]: JSON.stringify(manifest, null, 2) + '\n' }, manifest, claims: publicClaims };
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
  const obsPath = a('observation', 'docs/observatory/inputs/observation.json');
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
    writeStatus({ dir: out, manifest: stateManifest, liveHead: observation.live_head_sha ?? null, now, failure: res.action === 'HOLD' ? { failure_class: 'HOLD', reason: res.reason } : null });
    return res.action === 'HOLD' ? 2 : 0;
  } catch (e) {
    console.error('observatory: FAILED — last valid snapshot preserved. ' + (e.failureClass || 'GENERATION'));
    writeStatus({ dir: out, manifest: prior, liveHead: observation && observation.live_head_sha ? observation.live_head_sha : null, now, failure: { failure_class: e.failureClass || 'GENERATION', reason: e.message } });
    return 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
