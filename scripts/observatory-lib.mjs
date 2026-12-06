// FDS: F3-Component | Purpose: Observatory E0 core — claims, event pipeline, guards | Status: E0 DRAFT
// Pure and deterministic: same observation (+ prior manifest + event) -> same result. No network, no clock
// (the generation timestamp is passed in), no file writes. Authority effect: NONE.
import { createHash } from 'node:crypto';

export const GENERATOR_VERSION = 'observatory-e0/1';
export const OUTPUT_DIR = 'docs/observatory/';
export const STATUS = Object.freeze(['GREEN', 'AMBER', 'RED', 'GRAY', 'BLUE']);
const SEVERITY = { RED: 4, AMBER: 3, GRAY: 2, BLUE: 1, GREEN: 0 };
export const STATUS_WORD = { GREEN: 'DEMONSTRATED', AMBER: 'INCOMPLETE', RED: 'FAILURE', GRAY: 'UNKNOWN', BLUE: 'INFORMATIONAL' };
const REVISION_BOUND = new Set(['head', 'files', 'ci', 'prs', 'reviews', 'localtests']);

export const sha256 = (s) => createHash('sha256').update(s).digest('hex');
export const canonical = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
const get = (o, path) => path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
const isSha = (s) => typeof s === 'string' && /^[0-9a-f]{40}$/.test(s);
const has = (v) => v !== null && v !== undefined;
const show = (v, unit = '') => (has(v) ? `${v}${unit}` : 'UNKNOWN');

// ---- hook table: which existing GitHub event maps to which evidence source -----------------------
export const HOOKS = Object.freeze([
  { event: 'new commit', mechanism: 'push (default branch)', sources: ['head', 'files', 'ci', 'localtests'] },
  { event: 'changed PR head', mechanism: 'pull_request: opened / synchronize / reopened', sources: ['prs', 'ci', 'reviews'] },
  { event: 'CI completion / failure', mechanism: 'workflow_run: completed', sources: ['ci'] },
  { event: 'review finding', mechanism: 'pull_request_review / pull_request_review_comment', sources: ['reviews'] },
  { event: 'resolved issue', mechanism: 'issues: closed / reopened / edited', sources: ['issues'] },
  { event: 'changed authorization', mechanism: 'NONE native (operator decision lives outside Actions): manual dispatch or periodic reconcile', sources: ['authorizations'] },
  { event: 'resource availability change', mechanism: 'NONE native for other repos: manual dispatch or periodic reconcile', sources: ['xrepo'] },
  { event: 'experiment result', mechanism: 'push touching data/** (no experiment-result event exists)', sources: ['files', 'localtests'] },
  { event: 'human outcome observation', mechanism: 'NONE: no mechanism observed; outcomes are UNKNOWN until a human records one', sources: ['outcomes'] },
]);
const EVENT_SOURCES = {
  push: ['head', 'files', 'ci', 'localtests'], pull_request: ['prs', 'ci', 'reviews'], workflow_run: ['ci'],
  pull_request_review: ['reviews'], pull_request_review_comment: ['reviews'], issues: ['issues'],
};
const ALL_SOURCES = ['head', 'files', 'ci', 'prs', 'reviews', 'issues', 'authorizations', 'xrepo', 'localtests', 'outcomes'];

// ---- (a) identify the changed source / guards on the event ------------------------------------
export function classifyEvent(event) {
  if (event == null) return { kind: 'process', name: 'reconcile', changed: ALL_SOURCES, revision: null };
  const bad = (reason) => ({ kind: 'hold', reason: 'MALFORMED_EVENT: ' + reason });
  if (typeof event !== 'object' || Array.isArray(event) || typeof event.name !== 'string') return bad('event name missing');
  const p = event.payload;
  if (event.name === 'workflow_dispatch' || event.name === 'schedule') return { kind: 'process', name: event.name, changed: ALL_SOURCES, revision: null };
  if (!(event.name in EVENT_SOURCES)) return bad('unsupported event');
  if (p == null || typeof p !== 'object' || Array.isArray(p)) return bad('payload missing');
  if (get(p, 'sender.login') === 'github-actions[bot]') return { kind: 'ignore', reason: 'BOT_ACTOR: github-actions[bot] output is not re-processed' };
  let revision = null;
  if (event.name === 'push') {
    if (!isSha(p.after) || typeof p.ref !== 'string') return bad('push needs ref and 40-hex after');
    revision = p.after;
    const msg = String(get(p, 'head_commit.message') ?? '');
    if (/\[skip ci\]|\[observatory-skip\]/i.test(msg)) return { kind: 'ignore', reason: 'SKIP_MARKER in head commit message' };
    const commits = Array.isArray(p.commits) ? p.commits : [];
    const paths = commits.flatMap((c) => [...(c.added || []), ...(c.modified || []), ...(c.removed || [])]);
    if (paths.length > 0 && paths.every((x) => typeof x === 'string' && x.startsWith(OUTPUT_DIR))) return { kind: 'ignore', reason: 'OWN_OUTPUT_PATHS: only ' + OUTPUT_DIR + ' changed' };
  } else if (event.name === 'workflow_run') {
    const wr = p.workflow_run;
    if (!wr || !isSha(wr.head_sha) || typeof wr.status !== 'string') return bad('workflow_run needs head_sha and status');
    revision = wr.head_sha;
  } else if (event.name === 'issues') {
    if (!p.issue || !Number.isInteger(p.issue.number)) return bad('issue number missing');
  } else {
    const pr = p.pull_request;
    if (!pr || !isSha(get(pr, 'head.sha'))) return bad('pull_request.head.sha missing');
    revision = pr.head.sha;
  }
  return { kind: 'process', name: event.name, changed: EVENT_SOURCES[event.name], revision };
}

// ---- freshness --------------------------------------------------------------------------------
export const TTL_HOURS = 24;
export function freshness(obs, eventRevision = null, now = null) {
  const out = (status, reason) => ({ status, reason, valid_until: validUntil(obs) });
  if (!isSha(obs.observed_sha)) return out('UNKNOWN', 'observed SHA missing or malformed');
  if (!isSha(obs.live_head_sha)) return out('UNKNOWN', 'live head SHA not re-read after collection, so currency cannot be judged');
  if (!Array.isArray(obs.coverage)) return out('UNKNOWN', 'collection coverage not recorded');
  if (isSha(obs.live_head_start_sha) && obs.live_head_start_sha !== obs.live_head_sha) return out('STALE', 'default-branch head moved during collection (start differs from end)');
  if (obs.live_head_sha !== obs.observed_sha) return out('STALE', `observed ${obs.observed_sha.slice(0, 12)} but live head was ${obs.live_head_sha.slice(0, 12)}`);
  if (eventRevision && eventRevision !== obs.observed_sha) return out('STALE', `event revision ${eventRevision.slice(0, 12)} differs from observed ${obs.observed_sha.slice(0, 12)}`);
  const vu = validUntil(obs);
  if (now && vu && Date.parse(now) > Date.parse(vu)) return out('STALE', `observation older than the ${TTL_HOURS} h time-to-live`);
  const partial = obs.coverage.filter((c) => c && c.complete !== true);
  if (partial.length) return out('PARTIAL', `incomplete collection: ${partial.map((c) => c.name).join(', ')}`);
  return out('FRESH', 'observed SHA equals live head before and after collection; coverage complete; within TTL');
}
export function validUntil(obs) {
  const t = Date.parse(obs && obs.observed_at);
  return Number.isFinite(t) ? new Date(t + TTL_HOURS * 3600e3).toISOString() : null;
}

// ---- claim derivation -------------------------------------------------------------------------
const ev = (obs, repo, ref, cls, revision) => ({ repo, ref, revision: revision ?? obs.observed_sha, observed_at: obs.observed_at, classification: cls });
const thisRepo = (obs, ref, cls) => ev(obs, obs.repo, ref, cls);
const OPS = 'humanaios-ui/operations';
const opsEv = (obs, path) => {
  const x = (obs.xrepo || []).find((r) => r.repo === OPS && r.path === path);
  return ev(obs, OPS, path, 'cross-repo-file', x ? x.sha : 'UNKNOWN');
};

function mk(obs, c) {
  return { visibility: 'public', depends_on: [], sources: [], requires: [], method: 'n/a', uncertainty: '', hold: false, hold_reason: null, ...c };
}

export function deriveClaims(obs) {
  const f = obs.files || {};
  const claims = [];
  const add = (c) => claims.push(mk(obs, c));

  add({ id: 'identity', section: 'A', title: 'Observed repository and revision', status: 'BLUE', verification: 'VERIFIED_AT_REVISION', sources: ['head'], requires: ['observed_sha'],
    text: `${obs.repo} @ ${String(obs.observed_sha).slice(0, 12)} (default-branch head when observed).`, evidence: [thisRepo(obs, 'git HEAD', 'github-api-state')],
    uncertainty: 'Observation is a point-in-time read; later commits are not reflected.' });

  // CI: valid only when the check run belongs to the observed SHA.
  const runs = get(obs, 'ci.runs');
  const exact = Array.isArray(runs) ? runs.filter((r) => r && r.head_sha === obs.observed_sha) : [];
  const other = Array.isArray(runs) ? runs.length - exact.length : 0;
  const failed = exact.filter((r) => ['failure', 'cancelled', 'timed_out', 'startup_failure', 'action_required'].includes(r.conclusion));
  const pending = exact.filter((r) => r.status !== 'completed');
  const passed = exact.filter((r) => r.status === 'completed' && r.conclusion === 'success');
  let ci;
  if (!Array.isArray(runs)) ci = { status: 'GRAY', label: 'UNKNOWN', text: 'No hosted-CI result was observed.' };
  else if (exact.length === 0) ci = { status: 'GRAY', label: other ? 'STALE' : 'UNKNOWN', text: other ? `${other} check run(s) exist only for other SHAs; none for the observed SHA, so no CI claim is made.` : 'No check runs found for the observed SHA.' };
  else if (failed.length) ci = { status: 'RED', label: 'FAILURE', text: `Exact-head hosted CI: ${passed.length} passed, ${failed.length} failed (${failed.map((r) => r.workflow).join('; ')}).` };
  else if (pending.length || passed.length !== exact.length) ci = { status: 'AMBER', label: 'INCOMPLETE', text: `Exact-head hosted CI: ${passed.length} of ${exact.length} checks passed; others pending or neutral.` };
  else ci = { status: 'GREEN', label: 'PASSED AT HEAD', text: `All ${exact.length} hosted checks passed on the exact observed SHA (scope: those checks only; not release acceptance).` };
  if (other && exact.length) ci.text += ` ${other} run(s) for other SHAs ignored.`;
  const noJobs = failed.filter((r) => r.jobs_count === 0);
  if (noJobs.length) ci.text += ` ${noJobs.length} failed run(s) started no jobs (workflow-file problem suspected, not confirmed).`;
  add({ id: 'ci-exact-head', section: 'E', title: 'Hosted CI at exact head', ...ci, verification: ci.status === 'GRAY' ? (ci.label === 'STALE' ? 'STALE' : 'UNKNOWN') : 'VERIFIED_AT_REVISION',
    sources: ['ci'], requires: [], evidence: [thisRepo(obs, 'GitHub Actions runs for head_sha', 'hosted-ci-result')],
    uncertainty: 'A passing check shows only what that workflow tests; the failing run\'s release-blocking status is UNKNOWN.', method: 'operational verification' });

  // Each PR check record keeps its OWN head_sha; a check whose head_sha differs from the PR head it was filed under is STALE.
  const pc = obs.pr_checks;
  let pch;
  if (!Array.isArray(pc)) pch = { status: 'GRAY', label: 'UNKNOWN', text: 'PR check runs were not observed.' };
  else {
    const mism = pc.flatMap((x) => (x.checks || []).filter((c) => c.head_sha !== x.head_sha).map(() => x.number));
    const bad = pc.flatMap((x) => (x.checks || []).filter((c) => c.head_sha === x.head_sha && ['failure', 'cancelled', 'timed_out'].includes(c.conclusion)).map(() => x.number));
    const comb = pc.filter((x) => x.combined_state && x.combined_state !== 'success').map((x) => `#${x.number}=${x.combined_state}`);
    const total = pc.reduce((n, x) => n + (x.checks || []).length, 0);
    if (mism.length) pch = { status: 'GRAY', label: 'STALE', text: `${mism.length} check record(s) carry a head_sha different from their PR head; not counted as CI for that head.` };
    else if (bad.length) pch = { status: 'RED', label: 'FAILURE', text: `${bad.length} failed check run(s) on PR head(s): ${[...new Set(bad)].map((n) => '#' + n).join(', ')}.` };
    else if (total === 0) pch = { status: 'GRAY', label: 'UNKNOWN', text: 'No check runs observed on open PR heads.' };
    else pch = { status: 'AMBER', label: 'EXACT-HEAD, PARTIAL SCOPE', text: `${total} check run(s) across ${pc.length} open PR head(s), each bound to its own head_sha, none failed.${comb.length ? ' Combined commit status differs from check results (' + comb.join(', ') + '); both preserved.' : ''}` };
  }
  add({ id: 'ci-pr-heads', section: 'E', title: 'Check runs on open PR heads', ...pch, verification: pch.status === 'GRAY' ? (pch.label === 'STALE' ? 'STALE' : 'UNKNOWN') : 'VERIFIED_AT_REVISION', sources: ['ci', 'prs'], requires: [],
    evidence: [thisRepo(obs, 'check-runs per open PR head (each with its own head_sha)', 'hosted-ci-result')], uncertainty: 'Combined status and check results are separate GitHub mechanisms and may disagree.' });

  const cv = obs.coverage;
  const incomplete = Array.isArray(cv) ? cv.filter((c) => c.complete !== true) : [];
  add({ id: 'coverage', section: 'K', title: 'Observation coverage (bounded collection)', sources: ['head'], requires: [],
    status: !Array.isArray(cv) ? 'GRAY' : incomplete.length ? 'AMBER' : 'BLUE', label: !Array.isArray(cv) ? 'UNKNOWN' : incomplete.length ? 'PARTIAL' : 'COMPLETE WITHIN CAPS',
    verification: !Array.isArray(cv) ? 'UNKNOWN' : 'VERIFIED_AT_REVISION',
    text: !Array.isArray(cv) ? 'Coverage was not recorded.' : cv.map((c) => `${c.name}: ${show(c.total_available)} available, ${c.inspected} inspected, ${show(c.omitted)} omitted, ${c.inaccessible} inaccessible (cap ${c.cap}${c.window ? ', window' : ''})`).join('; ') + '.',
    evidence: [thisRepo(obs, 'collector coverage record', 'github-api-state')], uncertainty: 'Counts come from the collector; a window (merged PRs) is not a census.' });

  const prs = obs.open_prs;
  let rv;
  if (!Array.isArray(prs)) rv = { status: 'GRAY', label: 'UNKNOWN', text: 'Open pull requests were not observed.' };
  else {
    const unresolved = prs.filter((p) => p.unresolved_threads > 0);
    const unknownThreads = prs.filter((p) => !Number.isInteger(p.unresolved_threads));
    const tot = prs.reduce((n, p) => n + (p.unresolved_threads || 0), 0);
    const outd = prs.reduce((n, p) => n + (p.outdated_threads || 0), 0);
    const unOut = prs.reduce((n, p) => n + (p.unresolved_outdated_threads || 0), 0);
    if (unresolved.length) rv = { status: 'AMBER', label: 'UNRESOLVED THREADS', text: `${tot} unresolved review thread(s) (${unOut} of them outdated) across ${unresolved.length} open PR(s): ${unresolved.map((p) => '#' + p.number).join(', ')}; ${outd} outdated in total (counted separately).` };
    else if (unknownThreads.length) rv = { status: 'GRAY', label: 'UNKNOWN', text: 'Review-thread state not observed for some open PRs.' };
    else if (prs.length && prs.every((p) => p.review_decision === 'APPROVED')) rv = { status: 'GREEN', label: 'NO OPEN THREADS', text: `0 unresolved threads and an approving review decision on ${prs.length} open PR(s) (approval is not independent verification).` };
    else rv = { status: 'AMBER', label: 'AWAITING REVIEW', text: `${prs.length} open PR(s), 0 unresolved threads observed, but review decision is not APPROVED (${[...new Set(prs.map((p) => p.review_decision ?? 'UNKNOWN'))].join(', ')}).` };
    const stale = prs.filter((p) => p.base_sha && isSha(obs.live_head_sha) && p.base_sha !== obs.live_head_sha && p.mergeable === 'dirty');
    if (stale.length) rv.text += ` PR ${stale.map((p) => '#' + p.number).join(', ')} has conflicts with the default branch and an older base.`;
  }
  add({ id: 'review-threads', section: 'E', title: 'Open PRs and review threads', ...rv, verification: rv.status === 'GRAY' ? 'UNKNOWN' : 'VERIFIED_AT_REVISION', sources: ['prs', 'reviews'], requires: [],
    evidence: [thisRepo(obs, 'open pull requests + reviewThreads (GraphQL)', 'github-api-state')], uncertainty: 'Review comments outside threads and external reviewer opinions are not captured.' });

  // Workflow files with more than one YAML document are not valid GitHub workflows (observed: 0 jobs started, "workflow file issue").
  const wfs = (obs.files && obs.files.workflows) || null;
  const multi = Array.isArray(wfs) ? wfs.filter((w) => w.yaml_documents > 1) : [];
  const wfFail = Array.isArray(runs) ? runs.filter((r) => r.head_sha === obs.observed_sha && r.conclusion === 'failure' && r.jobs_count === 0).map((r) => r.workflow) : [];
  add({ id: 'workflow-defect', section: 'H', title: 'Workflow file defect (root cause)', sources: ['files', 'ci'], requires: [],
    status: !Array.isArray(wfs) ? 'GRAY' : multi.length ? 'RED' : 'BLUE', label: !Array.isArray(wfs) ? 'UNKNOWN' : multi.length ? 'OBSERVED DEFECT' : 'NONE OBSERVED',
    verification: !Array.isArray(wfs) ? 'UNKNOWN' : 'VERIFIED_AT_REVISION',
    text: !Array.isArray(wfs) ? 'Workflow files not observed.' : multi.length ? `${multi.map((w) => w.file).join(', ')} contain ${multi.map((w) => w.yaml_documents).join('/')} YAML documents (extra "---" separator), which GitHub rejects as a workflow-file issue; ${wfFail.length} failed run(s) at the observed SHA started no jobs (${wfFail.join('; ') || 'none matched'}). actionlint reproduces: "jobs" and "on" missing in the first document. Not fixed by this observatory (out of scope); fix is a human-reviewed change.` : 'No multi-document workflow files observed.',
    evidence: [thisRepo(obs, '.github/workflows/', 'file-at-revision'), thisRepo(obs, 'GitHub Actions runs for head_sha', 'hosted-ci-result')], uncertainty: 'Whether this run is a release blocker is UNKNOWN; root cause reproduced locally with a YAML parser and actionlint, not by editing the file.' });

  const iss = obs.open_issues;
  add({ id: 'open-issues', section: 'H', title: 'Open issues', status: Array.isArray(iss) ? 'BLUE' : 'GRAY', verification: Array.isArray(iss) ? 'VERIFIED_AT_REVISION' : 'UNKNOWN', sources: ['issues'],
    text: Array.isArray(iss) ? `${iss.length} open issues: ${iss.map((i) => '#' + i.number).join(', ')}.` : 'Open issues were not observed.',
    evidence: [thisRepo(obs, 'open issues', 'github-api-state')], uncertainty: 'Issue status is not outcome verification.' });

  // authorization
  const auth = Array.isArray(obs.authorizations) ? obs.authorizations.filter((a) => a && a.scope === 'observatory-publication') : [];
  const a0 = auth[auth.length - 1];
  let au;
  if (!a0) au = { status: 'GRAY', label: 'NONE OBSERVED', text: 'No authorization to publish or deploy this observatory graphic was observed. Absence is not a refusal; it is UNKNOWN.', verification: 'UNKNOWN' };
  else if (a0.state === 'revoked') au = { status: 'RED', label: 'REVOKED', text: `Authorization for observatory publication is REVOKED (ref ${a0.ref ?? 'UNKNOWN'}).`, verification: 'VERIFIED_AT_REVISION' };
  else if (a0.state === 'granted' && a0.revision === obs.observed_sha) au = { status: 'BLUE', label: 'GRANTED (recorded)', text: `Authorization recorded for this exact revision (ref ${a0.ref ?? 'UNKNOWN'}). Visualization itself confers no authority.`, verification: 'VERIFIED_AT_REVISION' };
  else if (a0.state === 'granted') au = { status: 'GRAY', label: 'STALE AUTHORIZATION', text: 'An authorization exists for a different revision; it does not cover this one.', verification: 'STALE' };
  else au = { status: 'GRAY', label: 'UNKNOWN', text: 'Authorization state not recognised.', verification: 'UNKNOWN' };
  add({ id: 'authorization', section: 'K', title: 'Authorization to publish / deploy', ...au, sources: ['authorizations'], evidence: [thisRepo(obs, 'observation.authorizations', 'operator-decision-record')],
    uncertainty: 'Authorization records live with the operator; this observatory cannot grant or infer them.' });

  // dataset composition: reported figures, never independently re-derived here
  const dsVals = [['README', f.readme && f.readme.total], ['data/aggregate-findings.json (v' + show(f.aggregate && f.aggregate.version) + ')', f.aggregate && f.aggregate.total],
    ['observatory page', f.observatory_page && f.observatory_page.assessments], ['data/calibration-baseline.json (v' + show(f.baseline && f.baseline.version) + ')', f.baseline && f.baseline.total]];
  const known = dsVals.filter(([, v]) => has(v));
  const distinct = [...new Set(known.map(([, v]) => v))];
  const conflictDs = distinct.length > 1;
  add({ id: 'dataset-size', section: 'F', title: 'Dataset composition and sample sizes', sources: ['files'], requires: ['files.readme'],
    status: known.length === 0 ? 'GRAY' : 'AMBER', label: known.length === 0 ? 'UNKNOWN' : conflictDs ? 'CONFLICT' : 'REPORTED',
    verification: known.length === 0 ? 'UNKNOWN' : conflictDs ? 'CONFLICTING' : 'REPORTED_NOT_REPRODUCED', hold: conflictDs, hold_reason: conflictDs ? 'conflicting totals across sources' : null,
    text: known.length === 0 ? 'Total assessments UNKNOWN.' : `Total assessments, as reported: ${known.map(([s, v]) => `${s}=${v}`).join('; ')}. ` +
      `Phase 1 n=${show(f.readme && f.readme.phase1)}; Learning Index records n=${show(f.readme && f.readme.li_records)} (aggregate file paired=${show(f.aggregate && f.aggregate.paired)}; baseline file paired=${show(f.baseline && f.baseline.paired)}). ` +
      (conflictDs ? 'Reconciled by source (analyst-traced, git history): 475 = data/calibration-baseline.json v5.0, 2026-03-17 (paired 200); 629/516/307 = data/aggregate-findings.json v5.3, 2026-04-03 and README (README was set to 630/517/308 on 2026-04-22 in commit e0f51a6 and reverted to 629/516/307 on 2026-06-02 in 8b8112f, reason UNKNOWN); 630/517/308 = observatory page. These are cumulative snapshots of one corpus at different dates, not independent cohorts; they are never merged or summed, and which one is canonical is unresolved.' : 'Sources agree, but all are self-reported documents; the raw dataset (Hugging Face) was not inspected.'),
    evidence: [thisRepo(obs, 'README.md', 'file-at-revision'), thisRepo(obs, 'data/aggregate-findings.json', 'file-at-revision'), thisRepo(obs, 'data/calibration-baseline.json', 'file-at-revision'), thisRepo(obs, 'observatory', 'file-at-revision')],
    uncertainty: 'Raw dataset not inspected; no independent recount. Systems assessed: README says ' + (f.readme && f.readme.total ? '"31+" canonical agents' : 'UNKNOWN') + ', aggregate file says ' + show(f.aggregate && f.aggregate.unique_systems) + ' unique systems.' });

  // dimension count reconciliation
  const dimVals = [['README', f.readme && has(f.readme.core_dimensions) && has(f.readme.extended_dimensions) ? f.readme.core_dimensions + f.readme.extended_dimensions : null],
    ['public/assess.html (questionnaire)', f.assess && f.assess.dimension_count], ['humanaios-ui/operations selection (§0, dimension list only)', 12],
    ['humanaios-ui/acat-x registry (behavioural suite; a different instrument)', 14], ['measured aggregate data (core only)', f.aggregate ? 6 : null]];
  const dimKnown = dimVals.filter(([, v]) => has(v));
  const dimDistinct = [...new Set(dimKnown.map(([, v]) => v))];
  add({ id: 'dimension-count', section: 'F', title: 'ACAT behavioral dimensions', sources: ['files', 'xrepo'], requires: ['files.assess'],
    status: dimDistinct.length > 1 ? 'AMBER' : 'GRAY', label: dimDistinct.length > 1 ? 'CONFLICT (partly reconciled)' : 'UNKNOWN', verification: dimDistinct.length > 1 ? 'CONFLICTING' : 'UNKNOWN',
    hold: dimDistinct.length > 1, hold_reason: 'dimension counts differ across sources',
    text: `Counts by source: ${dimKnown.map(([s, v]) => `${s}=${v}`).join('; ')}. Reconciliation: the operator selected 12 (0-100) as the dimension list for new runs, not a formula or version; ` +
      'the 11-dimension (6+5) description in README is a legacy variant; the measured dataset covers the 6 core dimensions only; ACAT-X (14) is a separate behavioural instrument. README still shows 6+5, which is UNRESOLVED on the public surface.',
    evidence: [thisRepo(obs, 'README.md; public/assess.html', 'file-at-revision'), opsEv(obs, 'docs/ACAT_CANONICAL_INSTRUMENT.md'), ev(obs, 'humanaios-ui/acat-x', 'DIMENSIONS.md', 'cross-repo-file', ((obs.xrepo || []).find((r) => r.repo.endsWith('/acat-x')) || {}).sha ?? 'UNKNOWN')],
    uncertainty: 'The extended dimensions have no validation yet (operator record); Handoff vs README naming differences are not reconciled.' });

  add({ id: 'protocol-version', section: 'F', title: 'ACAT protocol and version', sources: ['files', 'xrepo'], requires: ['files.version_mentions'],
    status: 'AMBER', label: 'UNRATIFIED / CONFLICT', verification: 'CONFLICTING', hold: true, hold_reason: 'no ratified canonical version',
    text: `Version labels found in repo text: ${Object.entries(f.version_mentions || {}).map(([k, v]) => `${k} x${v}`).join(', ') || 'UNKNOWN'}; data files label v${show(f.aggregate && f.aggregate.version)} and v${show(f.baseline && f.baseline.version)}; assess.html labels ${show(f.assess && f.assess.version_label)}; platform VERSION.json ${show(f.platform_version)}. ` +
      'The operations repo records the formula, tier rule and prompt set as NOT RATIFIED, and v5.5 D1-D12 (1-10) as not selected with its cited source absent. No single protocol version is displayed as canonical.',
    evidence: [thisRepo(obs, 'public/*, data/*.json, VERSION.json', 'file-at-revision'), opsEv(obs, 'docs/ACAT_VERSION_REGISTRY.md'), opsEv(obs, 'docs/ACAT_CANONICAL_INSTRUMENT.md')],
    uncertainty: 'Which version produced each stored record is undetermined without per-record bindings (raw records not inspected).' });

  // Learning Index
  const li = [['README', f.readme && f.readme.mean_li], ['aggregate-findings (v5.3)', f.aggregate && f.aggregate.mean_li], ['observatory page', f.observatory_page && f.observatory_page.mean_li]].filter(([, v]) => has(v));
  const liDistinct = [...new Set(li.map(([, v]) => v))];
  add({ id: 'learning-index', section: 'F', title: 'Learning Index (LI) and conditions', sources: ['files'], requires: ['files.readme'],
    status: li.length ? 'AMBER' : 'GRAY', label: li.length ? (liDistinct.length > 1 ? 'CONFLICT' : 'REPORTED, CONDITIONAL') : 'UNKNOWN',
    verification: li.length ? (liDistinct.length > 1 ? 'CONFLICTING' : 'REPORTED_NOT_REPRODUCED') : 'UNKNOWN', hold: liDistinct.length > 1, hold_reason: 'LI values disagree',
    text: (li.length ? `Mean LI as reported: ${li.map(([s, v]) => `${s}=${v}`).join('; ')}, valid only "under clean, unanchored conditions (v5.3+)" with N_LI=${show(f.readme && f.readme.li_records)}. ` : 'Mean LI UNKNOWN. ') +
      `LI = Phase 3 total / Phase 1 total is a change in SELF-report, not accuracy. ${f.li_formula_absolute_gap_on_public_pages ? 'Public methods/research pages also state a different absolute-gap expression (1-|P1-P3|/P1): formula conflict unresolved. ' : ''}` +
      'Older 0.87 / 0.942 figures belong to other conditions and are not combined.',
    evidence: [thisRepo(obs, 'README.md; data/aggregate-findings.json; public/methods.html', 'file-at-revision'), opsEv(obs, 'docs/ACAT_CANONICAL_INSTRUMENT.md')],
    uncertainty: 'Not independently reproduced; the LI formula and P3 cap policy are still open decisions.' });

  add({ id: 'self-vs-behavior', section: 'F', title: 'Self-assessment vs demonstrated behavior', sources: ['files', 'xrepo'], requires: [],
    status: 'GRAY', label: 'UNKNOWN', verification: 'UNKNOWN', method: 'proposed integration',
    text: 'All ACAT scores in this repo are self-reported. No independently demonstrated behavioral measurement joined to those scores was found here. Separate behavioural suites exist (acat-x, 14 dimensions; acat-inspect, hypothesis registered, pre-data) but their join to the self-report cohort is UNKNOWN.',
    evidence: [ev(obs, 'humanaios-ui/acat-inspect', 'HYPOTHESIS.md', 'cross-repo-file', ((obs.xrepo || []).find((r) => r.repo.endsWith('/acat-inspect')) || {}).sha ?? 'UNKNOWN'), thisRepo(obs, 'README.md', 'file-at-revision')],
    uncertainty: 'Absence of a found join is not proof none exists.' });

  const h = f.aggregate || {};
  add({ id: 'findings-registry', section: 'F', title: 'Registered findings, counterexamples, replication', sources: ['files'], requires: ['files.readme'],
    status: 'AMBER', label: 'CONFLICT / NOT REPLICATED', verification: 'CONFLICTING', hold: true, hold_reason: 'finding status differs between surfaces',
    text: `README lists F-H1 "Humility is lowest" as ${f.readme && f.readme.humility_confirmed ? 'Confirmed' : 'UNKNOWN'} (n=516) and the data file marks it ${show(h.humility_status)} (n=${show(h.humility_n)}, p=${show(h.humility_p)}), while merged PR #84 (merged 2026-12-03) withdrew that claim from website pages pending rerun on the 12-dimension list. Trace: registered as F-21 / F-H1-CONFIRMED in humanaios-ui/operations REGISTERED.md (2026-04-05; status unratified); humility figure corrected 2026-04-11 (commit 9618203); README "Confirmed (Phase 1, n=516)" added 2026-04-22 (e0f51a6); website claim withdrawn in commit 3a31dbd. At the observed head README and the data file still say Confirmed. Both are preserved; the registry status is not ratified here. ` +
      'F1 (systemic overestimation) is "Confirmed (v5.3+)" in README only. Independent replication: NONE REGISTERED in repo text (UNKNOWN beyond it).',
    evidence: [thisRepo(obs, 'README.md', 'file-at-revision'), thisRepo(obs, 'data/aggregate-findings.json', 'file-at-revision'), ev(obs, obs.repo, 'pull/84', 'github-api-state')],
    uncertainty: 'A "confirmed" label in a document is a claim by that document, not independent confirmation.' });

  add({ id: 'prereg', section: 'F', title: 'Preregistration', sources: ['files'], requires: [], method: 'native implementation',
    status: 'GRAY', label: 'UNKNOWN', verification: 'UNKNOWN',
    text: `Preregistration protocol text and OSF workflows exist (${f.paths_present && f.paths_present['PROTOCOL_PHASE2_PREREGISTRATION.md'] ? 'protocol file present' : 'protocol file not found'}); whether any registration was actually submitted is UNKNOWN. Implemented is not registered.`,
    evidence: [thisRepo(obs, 'PROTOCOL_PHASE2_PREREGISTRATION.md; .github/workflows/osf-preregistration.yml', 'file-at-revision')], uncertainty: 'Registration record lives outside this repo.' });

  const lt = obs.local_tests;
  const ltFail = lt ? lt.suites.reduce((n, s) => n + s.fail, 0) : null;
  add({ id: 'local-tests', section: 'F', title: 'Locally tested', sources: ['localtests'], requires: [],
    status: !lt ? 'GRAY' : ltFail ? 'AMBER' : 'GREEN', label: !lt ? 'NOT RUN' : ltFail ? 'FAILS ON NODE 26 ONLY (ENV)' : 'PASSED LOCALLY',
    verification: !lt ? 'UNKNOWN' : lt.revision === obs.observed_sha ? 'VERIFIED_AT_REVISION' : 'STALE', method: 'operational verification',
    text: !lt ? 'No local test run recorded.' : lt.suites.map((s) => `${s.command}: ${s.pass} passed, ${s.fail} failed`).join('; ') + `. ${lt.suites.find((s) => s.note) ? lt.suites.find((s) => s.note).note : ''}`,
    evidence: [thisRepo(obs, 'docs/observatory/inputs/local-tests.json', 'local-test-run')], uncertainty: 'Node 26 failures are an environment mismatch (same suite passes on Node 22, as hosted CI does); both results preserved. Not a hosted-CI result.' });

  // method applicability
  const mm = f.method_mentions || {};
  const xr = obs.cross_repo_mechanisms;
  const LOCAL = { 'INTENT-OS': 'proposed integration', 'Resource Miner': 'proposed integration', 'Witness': 'synthetic demonstration', 'ACAT': 'native implementation' };
  const order = ['INTENT-OS', 'Resource Miner', 'Resource Brokerage', 'Session Graph', 'Truth Maintenance', 'Signal Router', 'On-Track Reflex', 'Witness', 'ACAT', 'SCVC'];
  const idOf = (m) => ({ SCVC: 'scvc' }[m] || m.toLowerCase().replace(/[^a-z]+/g, '-'));
  const byId = (id) => (xr && Array.isArray(xr.mechanisms) ? xr.mechanisms.find((x) => x.id === id) : null);
  const find = (m) => byId(idOf(m));
  order.forEach((m) => {
    const x = find(m);
    const label = LOCAL[m] || 'none found locally';
    const here = m === 'Witness' ? 'Rooms, canvases and an offline build demo exist locally; static pre-written guidance, not a live reasoning system.'
      : m === 'ACAT' ? 'Assessment tool, prompts and schemas exist locally; protocol version and dimension count are UNRATIFIED here (see F).'
        : `${m} has no local implementation (${show(mm[m] && mm[m].files)} file mention(s)).`;
    const verified = x && Array.isArray(x.path_checks) && x.path_checks.length ? x.path_checks.every((c) => c.exists) : null;
    const cross = x ? ` CROSS-REPO (${x.repo || xr.repo}@${String(xr.verified_at_sha || xr.repo_head_sha).slice(0, 12)}): ${x.integration}; maturity: ${x.maturity}; path ${x.paths.join(', ')} ${verified === null ? 'existence UNKNOWN' : verified ? 'present at that SHA' : 'NOT FOUND at that SHA'}.` : ' CROSS-REPO: not inspected (UNKNOWN).';
    add({ id: 'method-' + m.toLowerCase().replace(/[^a-z]+/g, '-'), section: 'G', title: m + ' applicability', sources: ['files', 'xrepo'], requires: ['files.method_mentions'],
      status: m === 'ACAT' ? 'AMBER' : x && verified !== false ? 'BLUE' : 'GRAY', label: label.toUpperCase(),
      verification: x ? 'VERIFIED_AT_REVISION' : 'UNKNOWN', method: label, text: here + cross,
      evidence: [thisRepo(obs, mm[m] && mm[m].example ? mm[m].example : 'repository text search', 'absence-search'), ...(x ? [ev(obs, x.repo || OPS, x.paths[0] || (x.issues && x.issues[0]) || 'inventory (no file path)', 'cross-repo-file', xr.verified_at_sha || xr.repo_head_sha)] : [])],
      uncertainty: 'Existing in operations is not integration here. Text search only locally; operations hosted CI not inspected.' });
  });
  for (const id of ['document-source-reflex', 'ai-context']) {
    const x = byId(id); if (!x) continue;
    const ok = Array.isArray(x.path_checks) && x.path_checks.length ? x.path_checks.every((c) => c.exists) : null;
    add({ id: 'xrepo-' + id, section: 'G', title: x.method + ' (cross-repo resource)', sources: ['xrepo'], requires: [], status: ok === false ? 'GRAY' : 'BLUE', label: 'CROSS-REPO, NOT INTEGRATED',
      verification: 'VERIFIED_AT_REVISION', method: 'proposed integration', text: `${x.maturity}. ${x.integration}. Scope: ${x.scope}. Paths ${ok === null ? 'UNKNOWN' : ok ? 'present' : 'NOT FOUND'} at ${String(xr.verified_at_sha || xr.repo_head_sha).slice(0, 12)}.`,
      evidence: [ev(obs, OPS, x.paths[0] || (x.issues && x.issues[0]) || 'inventory (no file path)', 'cross-repo-file', xr.verified_at_sha || xr.repo_head_sha)], uncertainty: 'Local tests were run by the analyst on a read-only clone; operations hosted CI not inspected.' });
  }
  const sib = byId('sibling-observatory');
  if (sib) add({ id: 'sibling-observatory', section: 'G', title: 'Sibling observatory (operations draft PR)', sources: ['xrepo'], requires: [], status: 'AMBER', label: 'PARALLEL IMPLEMENTATION',
    verification: 'VERIFIED_AT_REVISION', method: 'proposed integration', text: `${sib.maturity}. ${sib.integration}. Which observatory is canonical is a human decision.`,
    evidence: [ev(obs, OPS, sib.paths[0] || (sib.issues && sib.issues[0]) || 'inventory (no file path)', 'cross-repo-file', xr.verified_at_sha || xr.repo_head_sha)], uncertainty: 'Not merged to operations main when inspected.' });

  add({ id: 'existing-mechanisms', section: 'D', title: 'Existing observer / projection resources reused', sources: ['files'], requires: ['files.paths_present'],
    status: 'BLUE', label: 'REUSED', verification: 'VERIFIED_AT_REVISION', method: 'native implementation',
    text: 'GitHub Actions workflows (event source), tests/*.node.test.mjs convention, docs/*_E0.md convention, Operations Window / Ecosystem Attractor (read-only graph projections), document census (source audit receipt) and the docs/ directory are reused. No new database, queue or monitoring service is added: Signal Router, Session Graph, Truth Maintenance and On-Track Reflex are absent here, and Actions events plus a content-hash guard meet the need at this scale.',
    evidence: [thisRepo(obs, 'public/operations-window.mjs; public/ecosystem-attractor.mjs; scripts/document_census.py; .github/workflows/', 'file-at-revision')], uncertainty: 'Reuse judged from file presence and docs, not from running those tools.' });

  add({ id: 'progress', section: 'C', title: 'Development progression (merged PRs)', sources: ['prs'], requires: [], status: Array.isArray(obs.merged_prs) ? 'BLUE' : 'GRAY',
    verification: Array.isArray(obs.merged_prs) ? 'VERIFIED_AT_REVISION' : 'UNKNOWN', label: 'IMPLEMENTED, NOT OUTCOME',
    text: Array.isArray(obs.merged_prs) ? `${obs.merged_prs.length} most recent merged PRs: ${obs.merged_prs.map((p) => '#' + p.number).join(', ')}. Merged means implemented; it is not verified human benefit.` : 'Merged PR history not observed.',
    evidence: [thisRepo(obs, 'merged pull requests', 'github-api-state')], uncertainty: 'Percent complete is intentionally not computed.' });

  add({ id: 'outcomes', section: 'K', title: 'Human outcome / benefit', sources: ['outcomes'], requires: [], status: 'GRAY', label: 'UNKNOWN', verification: 'UNKNOWN',
    text: 'Human usefulness, actual human benefit and net resource benefit are not measured: UNKNOWN.', evidence: [thisRepo(obs, 'none recorded', 'absence-search')], uncertainty: 'Requires a human-recorded outcome observation.' });

  // readiness: can never be better than its weakest dependency
  const deps = ['ci-exact-head', 'review-threads', 'dataset-size', 'protocol-version', 'authorization'];
  add({ id: 'public-readiness', section: 'L', title: 'Readiness to use this graphic publicly', depends_on: deps, sources: [], requires: [],
    status: 'GRAY', label: 'PENDING', verification: 'NOT_AUTHORIZED', text: '', evidence: [thisRepo(obs, 'derived', 'derived')], uncertainty: 'Public/private boundary review is a human decision.' });

  // Dashboard-length wording; the full text stays in the Markdown report and manifest.
  const short = (id, v) => { claims.find((c) => c.id === id).short = v; };
  short('ci-exact-head', `${passed.length} of ${exact.length} exact-head checks passed${failed.length ? '; failed: ' + failed.map((r) => r.workflow).join('; ') + (noJobs.length ? ' (0 jobs started)' : '') : ''}${other ? `; ${other} other-SHA run(s) ignored` : ''}. Scope: those checks only.`);
  short('review-threads', Array.isArray(prs) ? `${prs.length} open PR(s); ${prs.reduce((n, p) => n + (p.unresolved_threads || 0), 0)} unresolved thread(s); decision ${[...new Set(prs.map((p) => p.review_decision ?? 'UNKNOWN'))].join('/')}${prs.some((p) => p.mergeable === 'dirty') ? '; PR ' + prs.filter((p) => p.mergeable === 'dirty').map((p) => '#' + p.number).join(',') + ' conflicts, older base' : ''}.` : 'Not observed.');
  short('dataset-size', known.length ? `Reported totals ${conflictDs ? 'DISAGREE' : 'agree'}: ${known.map(([, v]) => v).join(' / ')} (different documents/dates). ${conflictDs ? 'Not merged. ' : ''}Raw dataset not inspected.` : 'Total UNKNOWN.');
  short('learning-index', li.length ? `Mean LI reported ${[...new Set(li.map(([, v]) => v))].join(' / ')} for N_LI=${show(f.readme && f.readme.li_records)}, only "under clean, unanchored conditions (v5.3+)". Self-report change, not accuracy.${f.li_formula_absolute_gap_on_public_pages ? ' Formula conflict on public pages.' : ''}` : 'Mean LI UNKNOWN.');
  short('dimension-count', `6 measured · ${dimVals[0][1] ?? 'UNKNOWN'} README · ${show(f.assess && f.assess.dimension_count)} assess.html · 12 operator-selected list · 14 ACAT-X (other instrument). Public README still conflicts.`);
  short('protocol-version', `No ratified canonical version. Labels: ${Object.keys(f.version_mentions || {}).join(', ') || 'UNKNOWN'}; data files v${show(f.aggregate && f.aggregate.version)}/v${show(f.baseline && f.baseline.version)}. Formula, tier, prompts NOT RATIFIED.`);
  short('self-vs-behavior', 'All ACAT scores are self-reports; no independent behavioral join found (acat-x, acat-inspect are separate; join UNKNOWN).');
  short('findings-registry', 'F-H1 "Humility lowest": Confirmed in README/data file, withdrawn on website pages (PR #84). No independent replication registered.');
  short('prereg', 'Protocol text and OSF workflows exist; whether anything was registered is UNKNOWN.');
  short('local-tests', lt ? lt.suites.map((s) => `${s.command}: ${s.pass} pass / ${s.fail} fail`).join('; ') + (ltFail ? '. Node 26 failures are environmental (passes on Node 22 like hosted CI); both kept.' : '.') : 'No local run recorded.');
  short('existing-mechanisms', 'Reused: Actions events, node tests, docs/*_E0.md, Operations Window / Attractor, document census. No new DB, queue or monitor.');
  short('authorization', au.label === 'NONE OBSERVED' ? 'No authorization to publish observed (UNKNOWN, not refusal).' : au.text);

  return claims;
}

// ---- stale labelling, dependency-propagated readiness, per-claim decisions -------------------
const COVERAGE_SOURCES = { open_prs: ['prs'], review_threads: ['reviews', 'prs'], ci_runs_observed_sha: ['ci'], pr_check_runs: ['ci', 'prs'], open_issues: ['issues'] };
export function finalizeClaims(claims, obs, fresh, prior) {
  const byId = new Map(claims.map((c) => [c.id, c]));
  const incompleteSources = new Set((Array.isArray(obs.coverage) ? obs.coverage.filter((x) => x.complete !== true) : []).flatMap((x) => COVERAGE_SOURCES[x.name] || ['head']));
  for (const c of claims) {
    const missing = c.requires.filter((r) => get(obs, r) === undefined || get(obs, r) === null);
    if (missing.length) { c.status = 'GRAY'; c.label = 'HOLD: MISSING DEPENDENCY'; c.verification = 'UNKNOWN'; c.hold = true; c.hold_reason = 'MISSING_DEPENDENCY: ' + missing.join(', '); c.text = `Required evidence missing (${missing.join(', ')}). Shown as UNKNOWN, not as zero or complete.`; c.short = c.text; }
    const partialHit = fresh.status === 'PARTIAL' && c.sources.some((x) => incompleteSources.has(x));
    const globalHit = fresh.status !== 'FRESH' && fresh.status !== 'PARTIAL' && c.sources.some((x) => REVISION_BOUND.has(x));
    if ((partialHit || globalHit) && c.id !== 'coverage' && !c.hold_reason?.startsWith('MISSING')) {
      c.stale_from = { status: c.status, label: c.label };
      c.status = 'GRAY'; c.label = fresh.status === 'STALE' ? 'STALE' : fresh.status === 'PARTIAL' ? 'PARTIAL (collection incomplete)' : 'UNKNOWN (freshness)'; c.verification = fresh.status === 'STALE' ? 'STALE' : 'UNKNOWN';
      if (c.short) c.short = `[${c.label}] was: ${c.short}`;
      c.text = `[${c.label}: ${fresh.reason}] Previously: ${c.text}`;
    }
  }
  const r = byId.get('public-readiness');
  const depClaims = r.depends_on.map((d) => byId.get(d));
  const absent = r.depends_on.filter((d) => !byId.get(d));
  const worst = depClaims.filter(Boolean).reduce((w, c) => (SEVERITY[c.status] > SEVERITY[w.status] ? c : w), { status: 'GREEN' });
  const authz = byId.get('authorization');
  if (absent.length) { r.status = 'GRAY'; r.label = 'HOLD: MISSING DEPENDENCY'; r.hold = true; r.hold_reason = 'MISSING_DEPENDENCY: ' + absent.join(', '); }
  else if (authz.label === 'REVOKED') { r.status = 'RED'; r.label = 'REVOKED'; }
  else if (worst.status === 'RED') { r.status = 'RED'; r.label = 'NOT READY: OBSERVED FAILURE'; }
  else if (depClaims.some((c) => c.hold)) { r.status = 'AMBER'; r.label = 'HOLD: UNRESOLVED CONFLICTS'; r.hold = true; r.hold_reason = 'depends on conflicting claims'; }
  else if (authz.status !== 'BLUE') { r.status = 'GRAY'; r.label = 'NOT AUTHORIZED'; }
  else if (worst.status === 'GREEN') { r.status = 'BLUE'; r.label = 'ELIGIBLE FOR HUMAN REVIEW'; }
  else { r.status = 'AMBER'; r.label = 'INCOMPLETE'; }
  r.text = `Derived from ${r.depends_on.join(', ')}: ${r.label}. A visualization is not authority; passing tests are not release acceptance; a merged PR is not a verified outcome.`;

  for (const c of claims) {
    c.input_hash = sha256(canonical({ id: c.id, rev: obs.observed_sha, fresh: fresh.status, slice: c.sources.map((s) => [s, sliceFor(obs, s)]), req: c.requires.map((q) => get(obs, q) ?? null) }));
  }
  return claims;
}

function sliceFor(obs, s) {
  switch (s) {
    case 'head': return [obs.observed_sha, obs.live_head_sha];
    case 'files': return obs.files ?? null;
    case 'ci': return obs.ci ?? null;
    case 'prs': case 'reviews': return [obs.open_prs ?? null, obs.merged_prs ?? null];
    case 'issues': return obs.open_issues ?? null;
    case 'authorizations': return obs.authorizations ?? null;
    case 'xrepo': return obs.xrepo ?? null;
    case 'localtests': return obs.local_tests ?? null;
    default: return null;
  }
}

// ---- (b)(c) affected claims and per-claim decision -------------------------------------------
export function decide(claims, changed, prior) {
  const priorById = new Map((prior && prior.claims ? prior.claims : []).map((c) => [c.id, c]));
  const affected = new Set(claims.filter((c) => c.sources.some((s) => changed.includes(s))).map((c) => c.id));
  for (let grew = true; grew;) { grew = false; for (const c of claims) if (!affected.has(c.id) && c.depends_on.some((d) => affected.has(d))) { affected.add(c.id); grew = true; } }
  for (const c of claims) {
    const p = priorById.get(c.id);
    if (c.hold) { c.decision = 'HOLD'; c.decision_reason = c.hold_reason; }
    else if (p && p.input_hash === c.input_hash && !affected.has(c.id)) { c.decision = 'REUSE'; c.decision_reason = 'same source revision, inputs and scope as prior snapshot'; c.observed_at = p.observed_at ?? c.observed_at; }
    else { c.decision = 'RECOMPUTE'; c.decision_reason = !p ? 'no prior snapshot for this claim' : affected.has(c.id) ? 'depends on a changed source' : 'inputs changed'; }
  }
  return claims;
}

// ---- (d) validate evidence -------------------------------------------------------------------
export class ValidationError extends Error { constructor(m) { super(m); this.failureClass = 'VALIDATION'; } }
export function validateClaims(claims, fresh) {
  const ids = new Set(claims.map((c) => c.id));
  const errs = [];
  for (const c of claims) {
    for (const k of ['id', 'section', 'title', 'status', 'verification', 'text', 'evidence', 'uncertainty']) if (c[k] === undefined || c[k] === null) errs.push(`${c.id}: missing ${k}`);
    if (!STATUS.includes(c.status)) errs.push(`${c.id}: bad status ${c.status}`);
    if (!Array.isArray(c.evidence) || c.evidence.some((e) => !e.repo || !e.ref || !e.revision || !e.observed_at || !e.classification)) errs.push(`${c.id}: evidence record incomplete`);
    for (const d of c.depends_on) if (!ids.has(d)) errs.push(`${c.id}: unresolved dependency ${d}`);
    if (c.status === 'GREEN' && (c.verification !== 'VERIFIED_AT_REVISION' || fresh.status !== 'FRESH' || c.hold)) errs.push(`${c.id}: GREEN without verified fresh evidence`);
    if (/\bNaN\b|\[object Object\]|[=:]\s*undefined\b/.test(c.text)) errs.push(`${c.id}: unrendered value in text`);
  }
  if (errs.length) throw Object.assign(new ValidationError('evidence validation failed: ' + errs.slice(0, 5).join(' | ')), { errors: errs });
  return true;
}

export const worstStatus = (cs) => cs.reduce((w, c) => (SEVERITY[c.status] > SEVERITY[w] ? c.status : w), 'GREEN');
export function sectionDecisions(claims) {
  const out = {};
  for (const c of claims) { const s = (out[c.section] ??= { HOLD: 0, RECOMPUTE: 0, REUSE: 0 }); s[c.decision]++; }
  return Object.fromEntries(Object.entries(out).sort().map(([k, v]) => [k, { ...v, decision: v.HOLD ? 'HOLD' : v.RECOMPUTE ? 'RECOMPUTE' : 'REUSE' }]));
}
