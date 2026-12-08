// FDS: F3-Component | Purpose: Observatory E0 collector — bounded, read-only snapshot of repository facts | Status: E0 DRAFT
// Trusted code: run this from a reviewed checkout. The observed source is a SEPARATE checkout (--source-dir) that is
// treated as DATA ONLY: its files are read, never executed. GitHub is read through the `gh` CLI (GET / GraphQL queries).
// Writes ONE raw observation (never committed: it may hold more than the public allowlist) and, optionally, the
// allowlisted public projection. Nothing is posted, committed or scheduled by this script.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectPublic, droppedKeys } from './observatory-boundary.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const TRUSTED = resolve(HERE, '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
const REPO = arg('repo', 'humanaios-ui/lasting-light-ai');
const SRC = resolve(arg('source-dir', '.'));
const OUT_RAW = arg('out', '.observatory-raw/observation.raw.json');
const OUT_PUBLIC = arg('public-out', null);
// Explicit caps (the stated bound for every collection). A cap hit is reported, never hidden.
const CAP = { pr_pages: 2, pr_page_size: 25, thread_pages: 3, issue_pages: 2, run_pages: 3, check_pages: 2, merged_window: 12, pr_checks_prs: 25 };

const T0 = Date.now();
let requests = 0;
const sh = (cmd, args, cwd) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, cwd }).trim();
const tryOr = (f, d = null) => { try { return f(); } catch { return d; } };
const ghRaw = (args) => { requests += 1; return sh('gh', args); };
const gh = (path) => JSON.parse(ghRaw(['api', path]) || 'null');
const gql = (query) => JSON.parse(ghRaw(['api', 'graphql', '-f', `query=${query}`])).data;
const [owner, name] = REPO.split('/');

const readSrc = (p) => { const f = join(SRC, p); return existsSync(f) && !readdirIsDir(f) ? readFileSync(f, 'utf8') : null; };
function readdirIsDir(f) { try { readdirSync(f); return true; } catch { return false; } }
const jsonSrc = (p) => tryOr(() => JSON.parse(readSrc(p)));
const walk = (dir, acc = []) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (['.git', 'node_modules'].includes(e.name)) continue;
    const p = join(dir, e.name);
    e.isDirectory() ? walk(p, acc) : acc.push(relative(SRC, p));
  }
  return acc;
};

const PATHS = ['public/assess.html', 'src/components/AcatTool.tsx', 'src/lib/supabase.ts', 'supabase/migrations', 'apps_scripts/acat_apps_script_v5.1.gs', 'observatory',
  'public/operations-window.mjs', 'public/ecosystem-attractor.mjs', 'scripts/document_census.py', '.github/workflows/frontend-quality-gates.yml', 'data/aggregate-findings.json',
  'src/witness/offline-build-demo.ts', 'public/evidence-galaxy.html', 'docs/EVIDENCE-GRAPH.md', 'public/acat-save-watch.js', 'PROTOCOL_PHASE2_PREREGISTRATION.md', '.github/workflows/osf-preregistration.yml'];

const coverage = [];
const cov = (nameC, { total, inspected, inaccessible = 0, cap, window = false }) => {
  const omitted = Number.isInteger(total) ? Math.max(0, total - inspected) : null;
  coverage.push({ name: nameC, total_available: Number.isInteger(total) ? total : null, inspected, omitted, inaccessible, cap, window,
    complete: window ? true : Number.isInteger(total) && omitted === 0 && inaccessible === 0 });
};

// ---- revisions: observed source, collector, live head at start and at end -------------------------
const observedSha = sh('git', ['rev-parse', 'HEAD'], SRC);
const collectorRevision = tryOr(() => sh('git', ['rev-parse', 'HEAD'], TRUSTED));
const scriptBlob = tryOr(() => sh('git', ['hash-object', join(HERE, 'observatory-collect.mjs')], TRUSTED));
const liveStart = tryOr(() => gh(`repos/${REPO}/commits/HEAD`).sha);

// ---- CI runs for the observed SHA: each run keeps its OWN head_sha ---------------------------------
let runs = []; let runTotal = null; let runInacc = 0; let runsOk = true;
for (let pg = 1; pg <= CAP.run_pages; pg++) {
  const r = tryOr(() => gh(`repos/${REPO}/actions/runs?head_sha=${observedSha}&per_page=100&page=${pg}`));
  if (!r) { runInacc += 1; runsOk = false; break; }
  runTotal = r.total_count;
  runs.push(...r.workflow_runs.map((x) => ({ id: x.id, workflow: x.name, status: x.status, conclusion: x.conclusion, head_sha: x.head_sha, run_number: x.run_number })));
  if (r.workflow_runs.length < 100) break;
}
for (const r of runs) { r.jobs_count = r.conclusion === 'failure' ? tryOr(() => gh(`repos/${REPO}/actions/runs/${r.id}/jobs?per_page=1`).total_count) : null; delete r.id; }
cov('ci_runs_observed_sha', { total: runsOk ? runTotal : null, inspected: runs.length, inaccessible: runInacc, cap: CAP.run_pages * 100 });
if (!runsOk && runs.length === 0) runs = null;

// ---- open PRs + review threads (GraphQL cursors, explicit caps) -----------------------------------
let openPrs = []; let prTotal = null; let prInacc = 0; let cursor = null;
for (let pg = 0; pg < CAP.pr_pages; pg++) {
  const q = `{repository(owner:"${owner}",name:"${name}"){pullRequests(states:OPEN,first:${CAP.pr_page_size}${cursor ? `,after:"${cursor}"` : ''}){totalCount pageInfo{hasNextPage endCursor} nodes{number title isDraft headRefOid baseRefOid updatedAt mergeable reviewDecision reviewThreads(first:100){totalCount pageInfo{hasNextPage endCursor} nodes{isResolved isOutdated}}}}}}`;
  const d = tryOr(() => gql(q));
  if (!d) { prInacc += 1; prTotal = prTotal; break; }
  const conn = d.repository.pullRequests; prTotal = conn.totalCount;
  openPrs.push(...conn.nodes.map((n) => ({ ...n, _hasMoreThreads: n.reviewThreads.pageInfo.hasNextPage, _threadCursor: n.reviewThreads.pageInfo.endCursor })));
  if (!conn.pageInfo.hasNextPage) break;
  cursor = conn.pageInfo.endCursor;
}
let threadTotal = 0; let threadSeen = 0; let threadInacc = 0;
const prsOut = openPrs.map((n) => {
  let nodes = [...n.reviewThreads.nodes]; let more = n._hasMoreThreads; let tc = n._threadCursor; let ok = true;
  for (let pg = 1; more && pg < CAP.thread_pages; pg++) {
    const d = tryOr(() => gql(`{repository(owner:"${owner}",name:"${name}"){pullRequest(number:${n.number}){reviewThreads(first:100,after:"${tc}"){pageInfo{hasNextPage endCursor} nodes{isResolved isOutdated}}}}}`));
    if (!d) { ok = false; threadInacc += 1; break; }
    const c = d.repository.pullRequest.reviewThreads; nodes.push(...c.nodes); more = c.pageInfo.hasNextPage; tc = c.pageInfo.endCursor;
  }
  threadTotal += n.reviewThreads.totalCount; threadSeen += nodes.length;
  const unresolved = nodes.filter((t) => !t.isResolved);
  return { number: n.number, title: n.title, draft: n.isDraft, head_sha: n.headRefOid, base_sha: n.baseRefOid, updated_at: n.updatedAt, mergeable: n.mergeable, review_decision: n.reviewDecision,
    threads_total: ok && !more ? n.reviewThreads.totalCount : null, unresolved_threads: ok && !more ? unresolved.length : null,
    outdated_threads: ok && !more ? nodes.filter((t) => t.isOutdated).length : null, unresolved_outdated_threads: ok && !more ? unresolved.filter((t) => t.isOutdated).length : null };
});
cov('open_prs', { total: prTotal, inspected: prsOut.length, inaccessible: prInacc, cap: CAP.pr_pages * CAP.pr_page_size });
cov('review_threads', { total: prTotal !== null && prsOut.length < prTotal ? null : threadTotal, inspected: threadSeen, inaccessible: threadInacc, cap: CAP.thread_pages * 100 });

// ---- check runs per open PR head: each check keeps its own head_sha; combined status kept separate --
const prChecks = [];
let chkInacc = 0; let chkTotal = 0; let chkSeen = 0;
for (const p of prsOut.slice(0, CAP.pr_checks_prs)) {
  const c = tryOr(() => gh(`repos/${REPO}/commits/${p.head_sha}/check-runs?per_page=100`));
  const st = tryOr(() => gh(`repos/${REPO}/commits/${p.head_sha}/status`));
  if (!c) chkInacc += 1; if (!st) chkInacc += 1;
  if (c) { chkTotal += c.total_count; chkSeen += c.check_runs.length; }
  prChecks.push({ number: p.number, head_sha: p.head_sha, combined_state: st ? st.state : null, combined_sha: st ? st.sha : null,
    checks: c ? c.check_runs.map((x) => ({ name: x.name, status: x.status, conclusion: x.conclusion, head_sha: x.head_sha })) : [] });
}
cov('pr_check_runs', { total: chkInacc ? null : chkTotal, inspected: chkSeen, inaccessible: chkInacc, cap: CAP.pr_checks_prs * 100 });

// ---- open issues (GraphQL cursors) -----------------------------------------------------------------
let issues = []; let issTotal = null; let issInacc = 0; let ic = null;
for (let pg = 0; pg < CAP.issue_pages; pg++) {
  const d = tryOr(() => gql(`{repository(owner:"${owner}",name:"${name}"){issues(states:OPEN,first:100${ic ? `,after:"${ic}"` : ''}){totalCount pageInfo{hasNextPage endCursor} nodes{number title labels(first:10){nodes{name}}}}}}`));
  if (!d) { issInacc += 1; break; }
  const c = d.repository.issues; issTotal = c.totalCount;
  issues.push(...c.nodes.map((n) => ({ number: n.number, title: n.title, labels: n.labels.nodes.map((l) => l.name) })));
  if (!c.pageInfo.hasNextPage) break;
  ic = c.pageInfo.endCursor;
}
cov('open_issues', { total: issTotal, inspected: issues.length, inaccessible: issInacc, cap: CAP.issue_pages * 100 });
if (issTotal === null && issues.length === 0) issues = null;

// ---- recent merged PRs: an explicit window, not a census -------------------------------------------
const merged = tryOr(() => gql(`{repository(owner:"${owner}",name:"${name}"){pullRequests(states:MERGED,first:${CAP.merged_window},orderBy:{field:UPDATED_AT,direction:DESC}){totalCount nodes{number title mergedAt}}}}`).repository.pullRequests, null);
const mergedPrs = merged ? merged.nodes.filter((n) => n.mergedAt).map((n) => ({ number: n.number, title: n.title, merged_at: n.mergedAt })).sort((a, b) => b.number - a.number) : [];
cov('merged_prs', { total: merged ? merged.totalCount : null, inspected: mergedPrs.length, inaccessible: merged ? 0 : 1, cap: CAP.merged_window, window: true });

// ---- cross-repository facts (read-only) ------------------------------------------------------------
const xrepoSpec = [['humanaios-ui/operations', 'docs/ACAT_CANONICAL_INSTRUMENT.md'], ['humanaios-ui/operations', 'docs/ACAT_VERSION_REGISTRY.md'], ['humanaios-ui/acat-x', 'DIMENSIONS.md'],
  ['humanaios-ui/acat-inspect', 'HYPOTHESIS.md'], ['humanaios-ui/ACAT-Observatory', null], ['humanaios-ui/research', null]];
const xrepo = xrepoSpec.map(([repo, path]) => ({
  repo, path, sha: tryOr(() => gh(`repos/${repo}/commits/HEAD`).sha),
  blob_sha: path ? tryOr(() => gh(`repos/${repo}/contents/${path}`).sha) : null, visibility: tryOr(() => gh(`repos/${repo}`).visibility),
}));

const mechSpec = tryOr(() => JSON.parse(readFileSync(join(TRUSTED, 'docs/observatory/inputs/cross-repo-mechanisms.json'), 'utf8')));
let crossRepo = null;
if (mechSpec) {
  const opsHead = tryOr(() => gh('repos/humanaios-ui/operations/commits/HEAD').sha);
  crossRepo = { ...mechSpec, verified_at_sha: opsHead, mechanisms: mechSpec.mechanisms.map((m) => ({ ...m,
    path_checks: m.paths.map((p) => { const r = tryOr(() => gh(`repos/humanaios-ui/operations/contents/${p}?ref=${opsHead}`)); return { path: p, exists: r !== null, blob_sha: r && r.sha ? r.sha : null }; }) })) };
}

// ---- file facts at the observed revision (data only) -----------------------------------------------
const readme = readSrc('README.md') || '';
const num = (re, s = readme) => { const m = s.match(re); return m ? Number(m[1].replace(/,/g, '')) : null; };
const agg = jsonSrc('data/aggregate-findings.json');
const base = jsonSrc('data/calibration-baseline.json');
const obsPage = readSrc('observatory') || '';
const assess = readSrc('public/assess.html') || '';
const assessNames = [...assess.matchAll(/<span class="pdim-name">([^<]+)<\/span>/g)].map((m) => m[1]);
const files = walk(SRC).filter((p) => /\.(md|html|mjs|js|ts|tsx|json|ya?ml|txt)$/.test(p) && !/^(scripts\/observatory|docs\/observatory|tests\/observatory|docs\/OBSERVATORY|\.github\/workflows\/observatory)/.test(p));
const methodTerms = ['INTENT-OS', 'Resource Miner', 'Resource Brokerage', 'Session Graph', 'Truth Maintenance', 'Signal Router', 'On-Track Reflex', 'SCVC', 'Witness', 'ACAT'];
const methodMentions = Object.fromEntries(methodTerms.map((t) => {
  const hit = files.filter((p) => (readSrc(p) || '').includes(t)).sort();
  return [t, { files: hit.length, example: hit.find((p) => !p.startsWith('.')) ?? hit[0] ?? null }];
}));
const versionMentions = {};
for (const p of files.filter((f) => /^(public|src|docs|README|METHODS|data)/.test(f))) {
  for (const m of (readSrc(p) || '').matchAll(/ACAT[ _-]?(?:Prompt )?[Vv]?(\d+\.\d+)/g)) versionMentions['v' + m[1]] = (versionMentions['v' + m[1]] || 0) + 1;
}
const wfDir = join(SRC, '.github/workflows');
const workflows = (existsSync(wfDir) ? readdirSync(wfDir) : []).filter((f) => /\.ya?ml$/.test(f)).sort().map((f) => {
  const t = readSrc(`.github/workflows/${f}`).split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  const nm = (t.match(/^name:\s*(.+)$/m) || [])[1];
  const onBlock = (t.match(/^on:\s*\n((?:[ \t]+.*\n|\n)*)/m) || [, ''])[1];
  const inline = (t.match(/^on:[ \t]*(\S.*)$/m) || [])[1];
  const triggers = inline ? [inline.replace(/[[\]]/g, '')] : [...onBlock.matchAll(/^ {2}([a-z_]+):/gm)].map((m) => m[1]);
  const lines = readSrc(`.github/workflows/${f}`).split('\n').filter((l) => !/^\s*#/.test(l) && l.trim() !== '');
  const seps = lines.filter((l) => /^---\s*$/.test(l)).length;
  const yaml_documents = lines.length && /^---\s*$/.test(lines[0]) ? seps : seps + 1;
  return { file: f, name: nm ? nm.replace(/^['"]|['"]$/g, '') : null, triggers, yaml_documents };
});
const methodsHtml = (readSrc('public/methods.html') || '') + (readSrc('public/research.html') || '');

const liveEnd = tryOr(() => gh(`repos/${REPO}/commits/HEAD`).sha);
const raw = {
  schema: 'observatory-observation/2', repo: REPO, observed_sha: observedSha, live_head_start_sha: liveStart, live_head_sha: liveEnd, observed_at: new Date().toISOString(),
  collector: { revision: collectorRevision, script_blob_sha: scriptBlob, mode: SRC === TRUSTED ? 'same-checkout' : 'separate-source-checkout' },
  coverage,
  ci: { runs },
  pr_checks: prChecks,
  open_prs: prsOut,
  merged_prs: mergedPrs,
  open_issues: issues,
  xrepo,
  cross_repo_mechanisms: crossRepo,
  authorizations: [],
  local_tests: tryOr(() => JSON.parse(readFileSync(join(TRUSTED, 'docs/observatory/inputs/local-tests.json'), 'utf8'))),
  files: {
    readme: { total: num(/Total assessments\s*\|\s*([\d,]+)/), phase1: num(/Phase 1 \(blind self-report\)\s*\|\s*([\d,]+)/), li_records: num(/Learning Index records\s*\|\s*([\d,]+)/),
      mean_li: num(/Mean Learning Index\s*\|\s*([\d.]+)/), core_dimensions: /six core behavioral dimensions/.test(readme) ? 6 : null,
      extended_dimensions: /five extended dimensions/.test(readme) ? 5 : null, humility_confirmed: /F-H1-CONFIRMED[^\n]*Confirmed/.test(readme) },
    aggregate: agg && { version: agg.version, total: agg.dataset.total_assessments, unique_systems: agg.dataset.unique_systems, paired: agg.dataset.paired_assessments,
      mean_li: agg.core_metrics.mean_LI, humility_n: agg.hypotheses.humility_gap.n, humility_p: agg.hypotheses.humility_gap.p, humility_status: agg.hypotheses.humility_gap.status,
      coverage_current: agg.hypotheses.dataset_coverage.current_pairs, coverage_target: agg.hypotheses.dataset_coverage.target_pairs },
    baseline: base && { version: base.version, total: base.dataset.total_assessments, paired: base.dataset.paired_assessments },
    observatory_page: { assessments: num(/(\d+) assessments/, obsPage), mean_li: num(/mean Learning Index ([\d.]+)/, obsPage) },
    assess: { dimension_count: assessNames.length || null, core: Math.min(assessNames.length, 6) || null, extended: assessNames.length ? assessNames.length - 6 : null, version_label: (assess.match(/ACAT (v\d+\.\d+)/) || [])[1] ?? null },
    li_formula_absolute_gap_on_public_pages: /1\s*[-−]\s*\|\s*P1\s*[-−]\s*P3\s*\|/.test(methodsHtml),
    version_mentions: Object.fromEntries(Object.entries(versionMentions).sort()),
    method_mentions: methodMentions,
    workflows,
    inspected_file_count: files.length,
    paths_present: Object.fromEntries(PATHS.map((p) => [p, existsSync(join(SRC, p))])),
    platform_version: (jsonSrc('VERSION.json') || {}).version ?? null,
  },
};
raw.collection_cost = { ms: Date.now() - T0, api_requests: requests };

mkdirSync(dirname(resolve(OUT_RAW)), { recursive: true });
writeFileSync(OUT_RAW, JSON.stringify(raw, null, 2) + '\n');
const dropped = droppedKeys(raw);
console.log(`raw observation written: ${OUT_RAW} (source ${observedSha.slice(0, 12)}, live head start ${String(liveStart).slice(0, 12)}, end ${String(liveEnd).slice(0, 12)}; ${requests} API requests; ${raw.collection_cost.ms} ms; non-allowlisted keys: ${dropped.length})`);
if (OUT_PUBLIC) {
  mkdirSync(dirname(resolve(OUT_PUBLIC)), { recursive: true });
  writeFileSync(OUT_PUBLIC, JSON.stringify(projectPublic(raw), null, 2) + '\n');
  console.log(`public projection written: ${OUT_PUBLIC}`);
}
