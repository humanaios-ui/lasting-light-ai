// FDS: F3-Component | Purpose: public/private boundary for the observatory (allowlist projection + output scan) | Status: E0 DRAFT
// Everything pushed to a PR is public. Only explicitly allowlisted fields leave the collector; anything else is dropped.
// Diagnostics never echo matched content: they report a violation CLASS only.

export const PUBLIC_REPOS = Object.freeze(['humanaios-ui/lasting-light-ai', 'humanaios-ui/operations', 'humanaios-ui/research', 'humanaios-ui/acat-x', 'humanaios-ui/acat-inspect', 'humanaios-ui/ACAT-Observatory']);

const CTRL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ud800-\udfff\ufffe\uffff]/g;
const SHA_RE = /^[0-9a-f]{40}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

// ---- tiny spec language: S(n) string, I int, N number, B bool, SHA, ISO, obj, arr(spec, cap), map(spec, cap) ----
const S = (n) => ({ t: 'str', n });
const I = { t: 'int' }; const N = { t: 'num' }; const B = { t: 'bool' }; const SHA = { t: 'sha' }; const ISO = { t: 'iso' };
const obj = (fields) => ({ t: 'obj', fields });
const arr = (item, cap) => ({ t: 'arr', item, cap });
const map = (item, cap) => ({ t: 'map', item, cap });
const REPO = { t: 'repo' };

export const PUBLIC_SPEC = obj({
  schema: S(40), repo: REPO, observed_sha: SHA, live_head_sha: SHA, live_head_start_sha: SHA, observed_at: ISO,
  collector: obj({ revision: SHA, script_blob_sha: SHA, mode: S(40) }),
  collection_cost: obj({ ms: I, api_requests: I }),
  coverage: arr(obj({ name: S(40), total_available: I, inspected: I, omitted: I, inaccessible: I, cap: I, window: B, complete: B }), 24),
  ci: obj({ runs: arr(obj({ workflow: S(100), status: S(30), conclusion: S(30), head_sha: SHA, run_number: I, jobs_count: I }), 100) }),
  pr_checks: arr(obj({ number: I, head_sha: SHA, combined_state: S(20), combined_sha: SHA, checks: arr(obj({ name: S(100), status: S(30), conclusion: S(30), head_sha: SHA }), 60) }), 25),
  open_prs: arr(obj({ number: I, title: S(160), draft: B, head_sha: SHA, base_sha: SHA, updated_at: ISO, mergeable: S(20), review_decision: S(30), threads_total: I, unresolved_threads: I, outdated_threads: I, unresolved_outdated_threads: I }), 50),
  merged_prs: arr(obj({ number: I, title: S(160), merged_at: ISO }), 20),
  open_issues: arr(obj({ number: I, title: S(160), labels: arr(S(40), 10) }), 200),
  xrepo: arr(obj({ repo: REPO, path: S(200), sha: SHA, blob_sha: SHA, visibility: S(12) }), 20),
  cross_repo_mechanisms: obj({
    schema: S(60), recorded_by: S(200), recorded_at: ISO, repo: REPO, repo_head_sha: SHA, note: S(700), verified_at_sha: SHA,
    mechanisms: arr(obj({ id: S(40), method: S(80), paths: arr(S(200), 10), maturity: S(500), scope: S(500), integration: S(500), issues: arr(S(60), 10), local_tests: S(300),
      path_checks: arr(obj({ path: S(200), exists: B, blob_sha: SHA }), 10) }), 20),
    issues_inspected: arr(obj({ ref: S(60), title: S(200), state: S(12), updated_at: ISO }), 20),
  }),
  authorizations: arr(obj({ scope: S(40), state: S(20), ref: S(80), revision: SHA }), 20),
  local_tests: obj({ revision: SHA, ran_at: ISO, environment: S(200), suites: arr(obj({ command: S(120), pass: I, fail: I, failing_files: I, note: S(500) }), 10) }),
  files: obj({
    readme: obj({ total: I, phase1: I, li_records: I, mean_li: N, core_dimensions: I, extended_dimensions: I, humility_confirmed: B }),
    aggregate: obj({ version: S(20), total: I, unique_systems: I, paired: I, mean_li: N, humility_n: I, humility_p: N, humility_status: S(40), coverage_current: I, coverage_target: I }),
    baseline: obj({ version: S(20), total: I, paired: I }),
    observatory_page: obj({ assessments: I, mean_li: N }),
    assess: obj({ dimension_count: I, core: I, extended: I, version_label: S(20) }),
    li_formula_absolute_gap_on_public_pages: B,
    version_mentions: map(I, 40),
    method_mentions: map(obj({ files: I, example: S(200) }), 20),
    workflows: arr(obj({ file: S(100), name: S(120), triggers: arr(S(40), 12), yaml_documents: I }), 60),
    inspected_file_count: I,
    paths_present: map(B, 40),
    platform_version: S(40),
  }),
});

function clean(v, n) { return String(v).replace(CTRL, '').replace(/\s+/g, ' ').trim().slice(0, n); }

function proj(spec, v) {
  switch (spec.t) {
    case 'str': return typeof v === 'string' ? clean(v, spec.n) : null;
    case 'int': return Number.isInteger(v) ? v : null;
    case 'num': return typeof v === 'number' && Number.isFinite(v) ? v : null;
    case 'bool': return typeof v === 'boolean' ? v : null;
    case 'sha': return typeof v === 'string' && SHA_RE.test(v) ? v : null;
    case 'iso': return typeof v === 'string' && ISO_RE.test(v) ? v : null;
    case 'repo': return typeof v === 'string' && PUBLIC_REPOS.includes(v) ? v : null;
    case 'obj': {
      if (v == null || typeof v !== 'object' || Array.isArray(v)) return null;
      const o = {};
      for (const [k, s] of Object.entries(spec.fields)) if (k in v) o[k] = proj(s, v[k]);
      return o;
    }
    case 'arr': return Array.isArray(v) ? v.slice(0, spec.cap).map((x) => proj(spec.item, x)) : null;
    case 'map': {
      if (v == null || typeof v !== 'object' || Array.isArray(v)) return null;
      return Object.fromEntries(Object.entries(v).slice(0, spec.cap).map(([k, x]) => [clean(k, 120), proj(spec.item, x)]));
    }
    default: return null;
  }
}

// Allowlist projection: unknown keys are dropped (never copied); invalid values become null (UNKNOWN).
export function projectPublic(raw) { return proj(PUBLIC_SPEC, raw); }

// Fields that exist in `raw` but are not allowlisted (names only, for the "dropped" count).
export function droppedKeys(raw, spec = PUBLIC_SPEC, path = '') {
  const out = [];
  if (!raw || typeof raw !== 'object' || spec.t !== 'obj') return out;
  for (const k of Object.keys(raw)) {
    if (!(k in spec.fields)) out.push(path + k);
    else if (spec.fields[k].t === 'obj') out.push(...droppedKeys(raw[k], spec.fields[k], path + k + '.'));
  }
  return out;
}

const RULES = [
  ['EMAIL', /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+/],
  ['TOKEN', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{12,}|xox[abp]-[A-Za-z0-9-]{10,}|sk-[A-Za-z0-9]{20,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,})\b/],
  ['PRIVATE_KEY', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['BEARER', /\bBearer\s+[A-Za-z0-9._~+/-]{16,}/i],
  ['HANDLE', /(?<![\w./-])@[A-Za-z][A-Za-z0-9-]{2,38}\b/],
  ['LOCAL_PATH', /(?:^|[\s"'(])\/(?:root|home|Users|var\/folders)\/[^\s"')]+/],
  ['IP_ADDRESS', /\b(?:\d{1,3}\.){3}\d{1,3}\b(?!\.\d)/],
  ['COMMENT_BODY_KEY', /"(?:comment_body|review_body|body_text|bodyText)"\s*:/],
];

// Returns violation classes only (never the matched text). Repo references must be on the public allowlist.
export function scanText(text) {
  const hits = new Set();
  for (const [name, re] of RULES) if (re.test(text)) hits.add(name);
  for (const m of text.matchAll(/github\.com\/([A-Za-z0-9._-]+\/[A-Za-z0-9._-]+)/g)) if (!PUBLIC_REPOS.includes(m[1])) hits.add('NON_ALLOWLISTED_REPO_URL');
  for (const m of text.matchAll(/\bhumanaios-ui\/([A-Za-z0-9._-]+)/g)) if (!PUBLIC_REPOS.includes('humanaios-ui/' + m[1].replace(/[.#]+$/, ''))) hits.add('NON_ALLOWLISTED_REPO');
  return [...hits].sort();
}

export class BoundaryError extends Error {
  constructor(classes) { super('BOUNDARY: restricted content class detected in output'); this.failureClass = 'BOUNDARY'; this.classes = classes; }
}

export function assertPublicSafe(outputs) {
  const bad = [];
  for (const [name, text] of Object.entries(outputs)) { const c = scanText(String(text)); if (c.length) bad.push(`${name}:${c.join('+')}`); }
  if (bad.length) throw new BoundaryError(bad);
}
