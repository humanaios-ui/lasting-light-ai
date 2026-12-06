// FDS: F3-Component | Purpose: Observatory E0 collector — read-only snapshot of repository facts | Status: E0 DRAFT
// Reads the working tree (must be checked out at the observed SHA) and GitHub through the `gh` CLI
// (read-only GET/GraphQL query calls). Writes ONE observation file; generation is a separate, offline step.
// Nothing is posted, committed or scheduled by this script.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
const REPO = arg('repo', 'humanaios-ui/lasting-light-ai');
const OUT = arg('out', 'docs/observatory/inputs/observation.json');
const sh = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const gh = (path, jq) => JSON.parse(sh('gh', ['api', path, ...(jq ? ['--jq', jq] : [])]) || 'null');
const ghText = (path, jq) => sh('gh', ['api', path, '--jq', jq]);
const tryOr = (f, d = null) => { try { return f(); } catch { return d; } };
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null);
const json = (p) => tryOr(() => JSON.parse(read(p)));
const walk = (dir, acc = []) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (['.git', 'node_modules'].includes(e.name)) continue;
    const p = join(dir, e.name);
    e.isDirectory() ? walk(p, acc) : acc.push(p);
  }
  return acc;
};

const PATHS = ['public/assess.html', 'src/components/AcatTool.tsx', 'src/lib/supabase.ts', 'supabase/migrations', 'apps_scripts/acat_apps_script_v5.1.gs', 'observatory',
  'public/operations-window.mjs', 'public/ecosystem-attractor.mjs', 'scripts/document_census.py', '.github/workflows/frontend-quality-gates.yml', 'data/aggregate-findings.json',
  'src/witness/offline-build-demo.ts', 'public/evidence-galaxy.html', 'docs/EVIDENCE-GRAPH.md', 'public/acat-save-watch.js', 'PROTOCOL_PHASE2_PREREGISTRATION.md', '.github/workflows/osf-preregistration.yml'];

const observedSha = sh('git', ['rev-parse', 'HEAD']);
const liveHead = tryOr(() => ghText(`repos/${REPO}/commits/HEAD`, '.sha'));
const [owner, name] = REPO.split('/');

const runs = tryOr(() => gh(`repos/${REPO}/actions/runs?head_sha=${observedSha}&per_page=100`, '[.workflow_runs[]|{id,workflow:.name,status,conclusion,head_sha,run_number}]'), null);
for (const r of runs || []) { r.jobs_count = tryOr(() => gh(`repos/${REPO}/actions/runs/${r.id}/jobs`, '.total_count')); delete r.id; }

const openPrs = (tryOr(() => gh(`repos/${REPO}/pulls?state=open&per_page=50`, '[.[]|{number,title,draft,head_sha:.head.sha,base_sha:.base.sha,updated_at}]'), [])).map((p) => {
  const detail = tryOr(() => gh(`repos/${REPO}/pulls/${p.number}`, '{mergeable_state,mergeable}'), {});
  const q = `{repository(owner:"${owner}",name:"${name}"){pullRequest(number:${p.number}){reviewDecision reviewThreads(first:100){nodes{isResolved}}}}}`;
  const g = tryOr(() => JSON.parse(sh('gh', ['api', 'graphql', '-f', `query=${q}`])).data.repository.pullRequest, null);
  const threads = g ? g.reviewThreads.nodes : null;
  return { ...p, mergeable: detail.mergeable_state ?? null, review_decision: g ? g.reviewDecision : null,
    threads_total: threads ? threads.length : null, unresolved_threads: threads ? threads.filter((t) => !t.isResolved).length : null };
});
const mergedPrs = tryOr(() => JSON.parse(sh('gh', ['pr', 'list', '-R', REPO, '--state', 'merged', '--limit', '12', '--json', 'number,title,mergedAt'])).map((p) => ({ number: p.number, title: p.title, merged_at: p.mergedAt })), []);
const issues = tryOr(() => gh(`repos/${REPO}/issues?state=open&per_page=100`, '[.[]|select(.pull_request==null)|{number,title,labels:[.labels[].name]}]'), null);

const xrepoSpec = [
  ['humanaios-ui/operations', 'docs/ACAT_CANONICAL_INSTRUMENT.md'],
  ['humanaios-ui/operations', 'docs/ACAT_VERSION_REGISTRY.md'],
  ['humanaios-ui/acat-x', 'DIMENSIONS.md'],
  ['humanaios-ui/acat-inspect', 'HYPOTHESIS.md'],
  ['humanaios-ui/ACAT-Observatory', null],
  ['humanaios-ui/research', null],
];
const xrepo = xrepoSpec.map(([repo, path]) => ({
  repo, path,
  sha: tryOr(() => ghText(`repos/${repo}/commits/HEAD`, '.sha')),
  blob_sha: path ? tryOr(() => ghText(`repos/${repo}/contents/${path}`, '.sha')) : null,
  visibility: tryOr(() => ghText(`repos/${repo}`, '.visibility')),
}));

// --- file facts at the observed revision ------------------------------------------------------
const readme = read('README.md') || '';
const num = (re, s = readme) => { const m = s.match(re); return m ? Number(m[1].replace(/,/g, '')) : null; };
const agg = json('data/aggregate-findings.json');
const base = json('data/calibration-baseline.json');
const obsPage = read('observatory') || '';
const assess = read('public/assess.html') || '';
const assessNames = [...assess.matchAll(/<span class="pdim-name">([^<]+)<\/span>/g)].map((m) => m[1]);
// Observatory's own files are excluded so the collector does not count itself as evidence.
const files = walk('.').filter((p) => /\.(md|html|mjs|js|ts|tsx|json|ya?ml|txt)$/.test(p) && !/^(scripts\/observatory|docs\/observatory|tests\/observatory|docs\/OBSERVATORY|\.github\/workflows\/observatory)/.test(p));
const methodTerms = ['INTENT-OS', 'Resource Miner', 'Resource Brokerage', 'Session Graph', 'Truth Maintenance', 'Signal Router', 'On-Track Reflex', 'SCVC', 'Witness', 'ACAT'];
const methodMentions = Object.fromEntries(methodTerms.map((t) => {
  const hit = files.filter((p) => (read(p) || '').includes(t)).sort();
  return [t, { files: hit.length, example: hit.find((p) => !p.startsWith('.')) ?? hit[0] ?? null }];
}));
const versionMentions = {};
for (const p of files.filter((f) => /^(public|src|docs|README|METHODS|data)/.test(f))) {
  for (const m of (read(p) || '').matchAll(/ACAT[ _-]?(?:Prompt )?[Vv]?(\d+\.\d+)/g)) versionMentions['v' + m[1]] = (versionMentions['v' + m[1]] || 0) + 1;
}
const workflows = readdirSync('.github/workflows').filter((f) => /\.ya?ml$/.test(f)).sort().map((f) => {
  const t = read(`.github/workflows/${f}`).split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  const nm = (t.match(/^name:\s*(.+)$/m) || [])[1];
  const onBlock = (t.match(/^on:\s*\n((?:[ \t]+.*\n|\n)*)/m) || [, ''])[1];
  const inline = (t.match(/^on:[ \t]*(\S.*)$/m) || [])[1];
  const triggers = inline ? [inline.replace(/[[\]]/g, '')] : [...onBlock.matchAll(/^ {2}([a-z_]+):/gm)].map((m) => m[1]);
  return { file: f, name: nm ? nm.replace(/^['"]|['"]$/g, '') : null, triggers };
});
const methodsHtml = (read('public/methods.html') || '') + (read('public/research.html') || '');

const observation = {
  schema: 'observatory-observation/1',
  repo: REPO,
  observed_sha: observedSha,
  live_head_sha: liveHead,
  observed_at: new Date().toISOString(),
  ci: { runs },
  open_prs: openPrs,
  merged_prs: mergedPrs,
  open_issues: issues,
  xrepo,
  authorizations: [],
  local_tests: json('docs/observatory/inputs/local-tests.json'),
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
    paths_present: Object.fromEntries(PATHS.map((p) => [p, existsSync(p)])),
    platform_version: (json('VERSION.json') || {}).version ?? null,
  },
};
writeFileSync(OUT, JSON.stringify(observation, null, 2) + '\n');
console.log(`observation written: ${OUT} (sha ${observedSha.slice(0, 12)}, live head ${String(liveHead).slice(0, 12)})`);
