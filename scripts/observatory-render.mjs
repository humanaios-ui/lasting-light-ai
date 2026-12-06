// FDS: F3-Component | Purpose: Observatory E0 renderers — SVG dashboard + Markdown report | Status: E0 DRAFT
// Pure string builders. Every source-derived string goes through esc() / mdEsc(). No scripts, links,
// remote resources, foreignObject or event attributes are ever emitted.
import { STATUS_WORD, HOOKS, worstStatus, sectionDecisions } from './observatory-lib.mjs';

// Strip control characters / lone surrogates / noncharacters, bound the length, then XML-escape.
export const clean = (v, max = 600) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ud800-\udfff\ufffe\uffff]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
export const esc = (v, max) => clean(v, max).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
export const mdEsc = (v, max) => clean(v, max).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/[\\`*_{}[\]|#]/g, (c) => '\\' + c);

const COLOR = { GREEN: '#1a7f37', AMBER: '#9a6700', RED: '#cf222e', GRAY: '#57606a', BLUE: '#0969da' };
const TINT = { GREEN: '#dafbe1', AMBER: '#fff8c5', RED: '#ffebe9', GRAY: '#eaeef2', BLUE: '#ddf4ff' };
const FONT = "font-family=\"'Segoe UI', Helvetica, Arial, sans-serif\"";
const LH = 17;

function wrap(text, max) {
  const words = clean(text, 2000).split(' ');
  const lines = []; let cur = '';
  for (let w of words) {
    while (w.length > max) { if (cur) { lines.push(cur); cur = ''; } lines.push(w.slice(0, max)); w = w.slice(max); }
    if ((cur + ' ' + w).trim().length > max) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}
const cpl = (w, size) => Math.max(8, Math.floor(w / (size * 0.56)));

const t = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.size ?? 13}" ${o.weight ? `font-weight="${o.weight}" ` : ''}fill="${o.fill ?? '#1f2328'}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''} ${FONT}>${esc(s, o.max ?? 600)}</text>`;

// Shape-coded status icon: GREEN circle+check, AMBER triangle+!, RED square+x, GRAY dashed circle+?, BLUE diamond+i.
export function icon(status, cx, cy, r = 8) {
  const c = COLOR[status] ?? COLOR.GRAY;
  const g = (inner) => `<g role="img" aria-label="${STATUS_WORD[status] ?? 'UNKNOWN'}">${inner}</g>`;
  if (status === 'GREEN') return g(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c}"/><path d="M${cx - 4} ${cy} l3 3 l5 -6" stroke="#fff" stroke-width="2" fill="none"/>`);
  if (status === 'AMBER') return g(`<path d="M${cx} ${cy - r} L${cx + r} ${cy + r - 1} L${cx - r} ${cy + r - 1} Z" fill="${c}"/><rect x="${cx - 1}" y="${cy - 3}" width="2" height="6" fill="#fff"/><rect x="${cx - 1}" y="${cy + 4}" width="2" height="2" fill="#fff"/>`);
  if (status === 'RED') return g(`<rect x="${cx - r}" y="${cy - r}" width="${2 * r}" height="${2 * r}" rx="2" fill="${c}"/><path d="M${cx - 4} ${cy - 4} l8 8 M${cx + 4} ${cy - 4} l-8 8" stroke="#fff" stroke-width="2"/>`);
  if (status === 'BLUE') return g(`<path d="M${cx} ${cy - r} L${cx + r} ${cy} L${cx} ${cy + r} L${cx - r} ${cy} Z" fill="${c}"/><rect x="${cx - 1}" y="${cy - 1}" width="2" height="5" fill="#fff"/><rect x="${cx - 1}" y="${cy - 4}" width="2" height="2" fill="#fff"/>`);
  return g(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff" stroke="${c}" stroke-width="2" stroke-dasharray="3 2"/><text x="${cx}" y="${cy + 4}" font-size="11" font-weight="700" text-anchor="middle" fill="${c}" ${FONT}>?</text>`);
}

// ---- card layout ------------------------------------------------------------------------------
function measureItems(items, w) {
  const inner = w - 32; let h = 0;
  for (const it of items) {
    if (it.k === 'gap') h += it.h ?? 8;
    else if (it.k === 'p') h += wrap(it.t, cpl(inner, it.size ?? 13)).length * (it.size ? it.size + 4 : LH);
    else if (it.k === 's') h += LH + wrap(it.t, cpl(inner - 24, 13)).length * LH + 6;
    else if (it.k === 'li') h += wrap(it.t, cpl(inner - 18, 13)).length * LH + 2;
    else if (it.k === 'row') { const n = Math.max(...it.cols.map((c) => wrap(c.t, cpl(c.w - 8, 12)).length)); h += n * 15 + 7; }
    else if (it.k === 'run') h += wrap(it.t, cpl(inner - 26, 12)).length * 15 + 5;
    else if (it.k === 'bar') h += 22;
    else if (it.k === 'custom') h += it.h;
  }
  return h + 52;
}
function paintItems(items, x, y, w) {
  const inner = w - 32; let cy = y + 44; let out = '';
  for (const it of items) {
    if (it.k === 'gap') cy += it.h ?? 8;
    else if (it.k === 'p') { const size = it.size ?? 13; for (const l of wrap(it.t, cpl(inner, size))) { cy += it.size ? size + 4 : LH; out += t(x + 16, cy - 4, l, { size, weight: it.bold ? 700 : undefined, fill: it.fill }); } }
    else if (it.k === 's') {
      out += icon(it.status, x + 24, cy + 9, 7) + t(x + 38, cy + 13, `${it.label}`, { size: 12, weight: 700, fill: COLOR[it.status] }); cy += LH;
      for (const l of wrap(it.t, cpl(inner - 24, 13))) { cy += LH; out += t(x + 38, cy - 4, l, {}); } cy += 6;
    } else if (it.k === 'li') { const ls = wrap(it.t, cpl(inner - 18, 13)); out += `<circle cx="${x + 22}" cy="${cy + 9}" r="2.5" fill="#57606a"/>`; for (const l of ls) { cy += LH; out += t(x + 34, cy - 4, l, {}); } cy += 2; }
    else if (it.k === 'row') {
      const cols = it.cols.map((c) => wrap(c.t, cpl(c.w - 8, 12))); const n = Math.max(...cols.map((c) => c.length)); let cx = x + 16;
      if (it.head) out += `<rect x="${x + 12}" y="${cy - 1}" width="${w - 24}" height="${n * 15 + 5}" fill="#eaeef2"/>`;
      it.cols.forEach((c, i) => { cols[i].forEach((l, j) => { out += t(cx, cy + 12 + j * 15, l, { size: 12, weight: it.head ? 700 : undefined, fill: c.fill }); }); cx += c.w; });
      out += `<line x1="${x + 12}" y1="${cy + n * 15 + 5}" x2="${x + w - 12}" y2="${cy + n * 15 + 5}" stroke="#d8dee4"/>`; cy += n * 15 + 7;
    } else if (it.k === 'run') {
      out += icon(it.status, x + 24, cy + 8, 6); const ls = wrap(it.t, cpl(inner - 26, 12));
      ls.forEach((l, j) => { out += t(x + 38, cy + 12 + j * 15, l, { size: 12 }); }); cy += ls.length * 15 + 5;
    } else if (it.k === 'bar') {
      const lw = Math.min(330, Math.floor(inner * 0.5)); const bw = inner - lw - 70; const v = it.v;
      out += t(x + 16, cy + 13, it.label, { size: 12, max: 60 });
      if (v == null) out += `<rect x="${x + 16 + lw}" y="${cy + 3}" width="${bw}" height="12" fill="none" stroke="#57606a" stroke-dasharray="4 3"/>` + t(x + 16 + lw + bw + 6, cy + 13, 'UNKNOWN', { size: 12, weight: 700 });
      else out += `<rect x="${x + 16 + lw}" y="${cy + 3}" width="${Math.max(2, Math.round(bw * v / it.max))}" height="12" fill="${it.hatch ? 'url(#hatch)' : COLOR.BLUE}" stroke="${COLOR.BLUE}"/>` + t(x + 16 + lw + bw + 6, cy + 13, String(v), { size: 12, weight: 700 });
      cy += 22;
    } else if (it.k === 'custom') { out += it.paint(x, cy, w); cy += it.h; }
  }
  return out;
}
function card(letter, title, items, status) {
  return {
    letter,
    measure: (w) => measureItems(items, w),
    paint: (x, y, w, h) => `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="#fff" stroke="#d0d7de"/>` +
      `<rect x="${x}" y="${y}" width="${w}" height="34" rx="8" fill="#f6f8fa"/><line x1="${x}" y1="${y + 34}" x2="${x + w}" y2="${y + 34}" stroke="#d0d7de"/>` +
      `<circle cx="${x + 20}" cy="${y + 17}" r="11" fill="#0d1b2a"/>${t(x + 20, y + 21, letter, { size: 12, weight: 700, fill: '#fff', anchor: 'middle' })}` +
      t(x + 40, y + 22, title, { size: 15, weight: 700 }) + (status ? icon(status, x + w - 20, y + 17, 8) : '') + paintItems(items, x, y, w) + '</g>',
  };
}

const sItem = (c) => ({ k: 's', status: c.status, label: `${STATUS_WORD[c.status]} · ${c.label ?? ''} · ${c.verification}`, t: c.short ?? c.text });

// ---- main SVG ---------------------------------------------------------------------------------
export function renderSvg(ctx) {
  const { obs, claims, fresh, generatedAt } = ctx;
  const sh12 = (v) => (typeof v === 'string' && v ? esc(v.slice(0, 12)) : 'UNKNOWN');
  const C = Object.fromEntries(claims.map((c) => [c.id, c]));
  const W = 2400, M = 24, G = 20, CW = (W - 2 * M - 2 * G) / 3;
  const f = obs.files || {};
  let y = 0; let body = '';

  // A header
  const fr = { FRESH: 'GREEN', STALE: 'GRAY', PARTIAL: 'AMBER', UNKNOWN: 'GRAY' }[fresh.status];
  body += `<rect x="0" y="0" width="${W}" height="126" fill="#0d1b2a"/>` +
    t(M, 40, 'Lasting Light AI — Research Observatory', { size: 28, weight: 700, fill: '#fff' }) +
    t(M, 66, 'HumanAIOS Repository Systems Observatory · E0 · evidence-grounded projection of the ACTUAL current state · Authority effect: NONE', { size: 14, fill: '#c9d1d9' }) +
    t(M, 92, `A · Source ${esc(obs.repo)} @ ${esc(String(obs.observed_sha).slice(0, 12))} · observed ${esc(obs.observed_at)} · generated ${esc(generatedAt)}`, { size: 13, fill: '#c9d1d9' }) +
    t(M, 112, `Four revisions · observed source ${sh12(obs.observed_sha)} · collector ${sh12(obs.collector && obs.collector.revision)} · generated output: assigned by the commit that stores it · current repository head ${sh12(obs.live_head_sha)} (re-read after collection)`, { size: 13, fill: '#8fb8de' }) +
    `<rect x="${W - 520}" y="18" width="496" height="76" rx="8" fill="#fff"/>` + icon(fr, W - 492, 42, 10) +
    t(W - 474, 47, `FRESHNESS: ${fresh.status}`, { size: 18, weight: 700, fill: COLOR[fr] }) + t(W - 504, 70, fresh.reason, { size: 12, max: 90 }) + t(W - 504, 86, 'Not colour alone: shape + word on every status.', { size: 11, fill: '#57606a' });
  y = 146;

  // B indicators
  const runs = (obs.ci && obs.ci.runs) || [];
  const exact = runs.filter((r) => r.head_sha === obs.observed_sha);
  const conflicts = claims.filter((c) => c.verification === 'CONFLICTING');
  const mclaims = claims.filter((c) => c.id.startsWith('method-'));
  const cnt = (m) => mclaims.filter((c) => c.method === m).length;
  const openPrs = obs.open_prs;
  const tiles = [
    { s: C['ci-exact-head'].status, l: C['ci-exact-head'].label, h: 'Hosted CI at exact head', v: exact.length ? `${exact.filter((r) => r.conclusion === 'success').length} of ${exact.length} passed` : 'UNKNOWN', c: C['ci-exact-head'].status === 'RED' ? '1+ observed failure' : 'checks on observed SHA only' },
    { s: conflicts.length ? 'AMBER' : 'GRAY', l: 'OPEN CONFLICTS', h: 'Preserved contradictions', v: String(conflicts.length), c: 'dimensions, protocol, N, LI, findings' },
    { s: 'GRAY', l: 'UNKNOWN', h: 'Independent verification', v: 'UNKNOWN', c: 'no independent replication found' },
    { s: C['review-threads'].status, l: C['review-threads'].label, h: 'Open review threads', v: Array.isArray(openPrs) ? `${openPrs.reduce((n, p) => n + (p.unresolved_threads || 0), 0)} on ${openPrs.length} open PR` : 'UNKNOWN', c: 'review decision not approved' },
    { s: 'BLUE', l: 'INFORMATIONAL', h: 'Named methods implemented here', v: `${cnt('native implementation')} of ${mclaims.length}`, c: `${cnt('synthetic demonstration')} synthetic · ${cnt('proposed integration')} proposed · ${cnt('none found')} none found` },
    { s: fr, l: fresh.status, h: 'Snapshot freshness', v: fresh.status, c: 'SHA, coverage, TTL (not SHA alone)' },
  ];
  const tw = (W - 2 * M - 5 * 12) / 6;
  body += t(M, y - 8, 'B · Executive summary (counts of observed items; no progress percentages are invented)', { size: 13, weight: 700, fill: '#57606a' });
  tiles.forEach((tl, i) => {
    const x = M + i * (tw + 12);
    body += `<rect x="${x}" y="${y}" width="${tw}" height="118" rx="8" fill="${TINT[tl.s]}" stroke="${COLOR[tl.s]}"/>` + icon(tl.s, x + 20, y + 22, 9) + t(x + 36, y + 26, tl.l, { size: 11, weight: 700, fill: COLOR[tl.s], max: 28 }) +
      t(x + 12, y + 50, tl.h, { size: 12, max: 34 }) + t(x + 12, y + 80, tl.v, { size: 24, weight: 700, max: 16 }) + t(x + 12, y + 104, tl.c, { size: 10.5, fill: '#424a53', max: 44 });
  });
  y += 118 + G;

  const placeRow = (...cs) => { const h = Math.max(...cs.map((c) => c.measure(CW))); cs.forEach((c, i) => { body += c.paint(M + i * (CW + G), y, CW, h); }); y += h + G; };
  const placeFull = (c) => { const w = W - 2 * M; const h = c.measure(w); body += c.paint(M, y, w, h); y += h + G; };

  const cards = [];
  // C progression
  const merged = (obs.merged_prs || []).slice(0, 8);
  cards.push(card('C', 'Development / research progression', [
    sItem(C.progress), { k: 'gap' },
    ...merged.map((p) => ({ k: 'row', cols: [{ t: '#' + p.number, w: 52 }, { t: String(p.merged_at || 'UNKNOWN').slice(0, 10), w: 92 }, { t: p.title, w: CW - 32 - 144 }] })),
    { k: 'p', t: 'Merged = implemented. Research maturity (self-declared): TRL 2-3, observational R&D; not production-validated. Percent complete: not computed.', size: 12, fill: '#424a53' },
  ]), card('D', 'Architecture and dependency map (observed vs proposed)', [
    { k: 'custom', h: 330, paint: (x, yy, w) => graph(x, yy, w, obs) },
  ]));

  // E repo & CI
  cards.push(card('E', 'Repository and CI status (exact head)', [
    sItem(C['ci-exact-head']), ...exact.map((r) => ({ k: 'run', status: r.conclusion === 'success' ? 'GREEN' : r.conclusion === 'failure' ? 'RED' : 'AMBER', t: `${r.workflow} — ${r.conclusion ?? r.status}${r.jobs_count === 0 ? ' (0 jobs started)' : ''}` })),
    { k: 'gap' }, sItem(C['review-threads']), sItem(C['local-tests']),
    { k: 'p', t: `Existing workflows: ${(f.workflows || []).length}; one existing workflow already has a schedule (framework-audit.yml). The observatory workflow added here is DISABLED by default and adds no trigger that runs without an explicit repository variable.`, size: 12, fill: '#424a53' },
  ], C['ci-exact-head'].status), card('F', 'Measured progress and experimental results (reported, not reproduced)', [
    sItem(C['dataset-size']),
    ...[['README total', f.readme && f.readme.total], ['aggregate file total (v5.3)', f.aggregate && f.aggregate.total], ['observatory page total', f.observatory_page && f.observatory_page.assessments], ['baseline file total (v5.0)', f.baseline && f.baseline.total], ['Phase 1 n (README)', f.readme && f.readme.phase1], ['LI records n (README)', f.readme && f.readme.li_records], ['paired (aggregate file)', f.aggregate && f.aggregate.paired], ['paired (baseline file)', f.baseline && f.baseline.paired]].map(([label, v]) => ({ k: 'bar', label, v: v ?? null, max: 700, hatch: true })),
    { k: 'gap' }, sItem(C['learning-index']), sItem(C['dimension-count']),
    ...[['README (6 core + 5 extended)', f.readme && f.readme.core_dimensions != null ? f.readme.core_dimensions + f.readme.extended_dimensions : null], ['assess.html questionnaire', f.assess && f.assess.dimension_count], ['operator selection (list only)', 12], ['measured data (core only)', f.aggregate ? 6 : null], ['ACAT-X (different instrument)', 14]].map(([label, v]) => ({ k: 'bar', label, v, max: 14, hatch: true })),
    { k: 'p', t: 'Hatched bars = reported or conflicting values; nothing here is independently demonstrated.', size: 11, fill: '#57606a' },
    sItem(C['protocol-version']), sItem(C['self-vs-behavior']), sItem(C['findings-registry']), sItem(C.prereg),
  ], 'AMBER'));

  // G resources vs missing, H findings
  const mrows = claims.filter((c) => c.id.startsWith('method-'));
  cards.push(card('G', 'Existing resources vs missing requirements', [
    sItem(C['existing-mechanisms']), { k: 'p', t: 'Method applicability (labelled only as far as the repo implements it):', bold: true, size: 12 },
    ...mrows.map((c) => ({ k: 'row', cols: [{ t: c.title.replace(' applicability', ''), w: 140 }, { t: c.label, w: 190 }, { t: STATUS_WORD[c.status], w: CW - 32 - 330, fill: COLOR[c.status] }] })),
    { k: 'gap' }, { k: 'p', t: 'Missing requirements (UNKNOWN, not zero): ratified ACAT formula/tier/prompt set; independent replication; behavioral-measure join to self-report; extended-dimension validation and BARS v2.0 anchors; raw dataset inspection; recorded human outcome.', size: 12 },
  ]), card('H', 'Open findings and corrective priorities', [
    sItem(C['ci-exact-head']), sItem(C['protocol-version']),
    { k: 'p', t: 'Priorities (ordered by dependency, not by effort):', bold: true, size: 12 },
    { k: 'li', t: 'P1 Triage failing framework-audit.yml run (no jobs started; workflow-file problem suspected). Agent-actionable.' },
    { k: 'li', t: 'P2 Operator decision on ACAT formula / tier / prompt set (operations#750). Human-required.' },
    { k: 'li', t: 'P3 Reconcile README (6+5), public methods pages and data files to the decision; open PR #72 is conflicting and based on an older commit. Human boundary review.' },
    { k: 'li', t: 'P4 Re-qualify or withdraw F-H1 where still shown "Confirmed" (README, aggregate file) given the merged withdrawal on website pages.' },
    { k: 'li', t: 'P5 Resolve open issue #57 (historical credential-exposure provenance; trust status UNKNOWN).' },
    sItem(C['open-issues']),
    { k: 'p', t: 'Priorities, critical path and work split are analyst-authored as of the observed SHA; they are not auto-updated.', size: 11, fill: '#57606a' },
  ], 'AMBER'));

  // Loop + I
  cards.push(card('★', 'Loop: observe → gap → resource → work → verify → update → reconsider', [{ k: 'custom', h: 250, paint: (x, yy, w) => loop(x, yy, w, C) }]),
    card('I', 'Human-required vs agent-actionable work', [
      { k: 'p', t: 'HUMAN-REQUIRED', bold: true, size: 12 },
      { k: 'li', t: 'Ratify ACAT version / formula / tier (operator Z2).' }, { k: 'li', t: 'Public/private boundary review before any README use of this SVG.' },
      { k: 'li', t: 'Authorize enabling the update workflow (variable, schedule, publish) — not done here.' }, { k: 'li', t: 'Decide fate of conflicting PR #72; record human acceptance.' },
      { k: 'li', t: 'Independent replication / raters; record any human outcome observation.' },
      { k: 'gap' }, { k: 'p', t: 'AGENT-ACTIONABLE (after authorization)', bold: true, size: 12 },
      { k: 'li', t: 'Investigate and propose a fix for the failing workflow file.' }, { k: 'li', t: `Explain the ${obs.local_tests ? obs.local_tests.suites.reduce((n, q) => n + q.fail, 0) : 'UNKNOWN'} local-only test failures (environment suspected).` },
      { k: 'li', t: 'Re-collect, regenerate and diff this dashboard on a new head (dry-run).' }, { k: 'li', t: 'Draft doc reconciliation once the ACAT decision is recorded.' },
    ]));

  // hook table (full width)
  const hw = W - 2 * M - 32; const cw = [230, 560, hw - 230 - 560 - 520, 520];
  cards.push(card('⚑', 'Hook table: stale-claim events → affected claims (reuses existing GitHub events; nothing is activated)', [
    { k: 'row', head: true, cols: [{ t: 'Event', w: cw[0] }, { t: 'Existing mechanism', w: cw[1] }, { t: 'Affected claims', w: cw[2] }, { t: 'Rule', w: cw[3] }] },
    ...HOOKS.map((hk) => {
      const aff = claims.filter((c) => c.sources.some((s) => hk.sources.includes(s))).map((c) => c.id);
      const none = hk.mechanism.startsWith('NONE');
      return { k: 'row', cols: [{ t: hk.event, w: cw[0] }, { t: hk.mechanism, w: cw[1], fill: none ? COLOR.GRAY : undefined }, { t: aff.length ? `${aff.length} claims: ${aff.slice(0, 5).join(', ')}${aff.length > 5 ? ' …' : ''}` : 'none mapped (claims stay UNKNOWN)', w: cw[2] }, { t: none ? 'No automatic detection: HOLD until reconcile/manual refresh' : 'Dependents RECOMPUTE; unchanged inputs REUSE; conflicts HOLD', w: cw[3] }] };
    }),
  ]));

  // J, K
  const ladder = [['Implemented', 'BLUE', 'OBSERVED (merged code)'], ['Locally tested', C['local-tests'].status, C['local-tests'].label], ['Hosted CI tested', C['ci-exact-head'].status, C['ci-exact-head'].label],
    ['Independently verified', 'GRAY', 'UNKNOWN'], ['Human accepted', 'GRAY', 'UNKNOWN'], ['Authorized for deployment', C.authorization.status, C.authorization.label], ['Actual human benefit', 'GRAY', 'UNKNOWN'], ['Net resource benefit', 'GRAY', 'UNKNOWN']];
  cards.push(card('J', 'Critical path to the next verified outcome', [
    { k: 'p', t: 'Next verified outcome: ONE reconciled ACAT description, hosted-CI green on its exact head, with a recorded human acceptance.', bold: true, size: 12 },
    { k: 'li', t: '1 [Human] Record ACAT version / formula decision → unblocks protocol, LI and finding claims.' }, { k: 'li', t: '2 [Agent] Fix or retire the failing workflow file → unblocks exact-head CI claim.' },
    { k: 'li', t: '3 [Agent→Human] Rebase or supersede PR #72 and reconcile README/data/pages → human boundary review.' }, { k: 'li', t: '4 [Human/External] Independent replication on a matched cohort.' },
    { k: 'li', t: '5 [Human] Record acceptance and, later, an outcome observation. Until then every outcome stays UNKNOWN.' },
  ]), card('K', 'Evidence limitations, truth ladder and disposition', [
    ...ladder.map(([a, s, l]) => ({ k: 'run', status: s, t: `${a}: ${l}` })), { k: 'gap' },
    { k: 'p', t: 'Limits: point-in-time read; ACAT data are self-reports; dataset (Hugging Face) and private repos not inspected; method presence by text search only; human usefulness UNKNOWN.', size: 12 },
    sItem(C['public-readiness']),
    { k: 'p', t: `OVERALL DISPOSITION: ${worstStatus(claims.filter((c) => c.id === 'public-readiness')) === 'RED' ? 'HOLD — observed failure present' : 'HOLD — informational snapshot'}; visualization confers no authority.`, bold: true, size: 13 },
  ], C['public-readiness'].status));

  // recompute table + L
  const sd = sectionDecisions(claims);
  cards.push(card('R', 'Recompute / reuse / HOLD by section (this generation)', [
    { k: 'row', head: true, cols: [{ t: 'Section', w: 90 }, { t: 'Decision', w: 130 }, { t: 'RECOMPUTE', w: 100 }, { t: 'REUSE', w: 80 }, { t: 'HOLD', w: 80 }] },
    ...Object.entries(sd).map(([k, v]) => ({ k: 'row', cols: [{ t: k, w: 90 }, { t: v.decision, w: 130, fill: v.decision === 'HOLD' ? COLOR.AMBER : undefined }, { t: String(v.RECOMPUTE), w: 100 }, { t: String(v.REUSE), w: 80 }, { t: String(v.HOLD), w: 80 }] })),
    { k: 'p', t: 'First generation: no prior snapshot, so nothing can be REUSED. HOLD = conflicting or unsupported evidence kept visible. Full regeneration is cheap; selective reuse is recorded, not cached.', size: 11, fill: '#57606a' },
  ]), card('L', 'Primary recommendation', [
    { k: 'p', t: 'Hold public use of research findings as "confirmed" until the operator ratifies the ACAT version and formula; fix the failing workflow file first; keep this observatory disabled until a human authorizes it.', bold: true },
    { k: 'p', t: 'This SVG is a CANDIDATE README graphic. A public/private boundary review is required before any display; it was designed to contain no restricted evidence. Authority effect: NONE.' },
    { k: 'p', t: `Snapshot identity: source ${esc(String(obs.observed_sha).slice(0, 12))} · freshness ${fresh.status} · idempotency key ${esc(ctx.idempotencyKey.slice(0, 20))}…`, size: 11, fill: '#57606a' },
  ], 'BLUE'));

  const by = (l) => cards.find((c) => c.letter === l);
  placeRow(by('C'), by('D'), by('E')); placeRow(by('F'), by('G'), by('H')); placeRow(by('★'), by('I'), by('J'));
  { const w = W - 2 * M; const hc = by('⚑'); const h = hc.measure(w); body += hc.paint(M, y, w, h); y += h + G; }
  placeRow(by('K'), by('R'), by('L'));

  // footer legend
  const lg = ['GREEN', 'AMBER', 'RED', 'GRAY', 'BLUE'];
  const meaning = { GREEN: 'demonstrated within scope', AMBER: 'incomplete / conditional', RED: 'observed failure / blocker', GRAY: 'UNKNOWN / not run', BLUE: 'informational / proposed' };
  body += lg.map((s, i) => icon(s, M + 12 + i * 300, y + 10, 8) + t(M + 28 + i * 300, y + 15, `${STATUS_WORD[s]}: ${meaning[s]}`, { size: 12 })).join('');
  y += 34;
  body += t(M, y, 'Evidence classes: file-at-revision · hosted-ci-result · github-api-state · cross-repo-file · operator-decision-record · absence-search · local-test-run. Methods labelled: native implementation / synthetic demonstration / proposed integration / operational verification.', { size: 12, fill: '#57606a' });
  body += t(M, y + 18, `Generated by ${esc(ctx.generator)}; reproduce with docs/observatory/SYSTEMS_ANALYSIS.md. Candidate README graphic only: public/private boundary review required.`, { size: 12, fill: '#57606a' });
  y += 44;

  const summary = `Freshness ${fresh.status} (${fresh.reason}). Hosted CI at exact head: ${C['ci-exact-head'].text} Open conflicts preserved: ${conflicts.length}. Independent verification: UNKNOWN. Disposition: HOLD; authority effect NONE.`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${y}" width="100%" preserveAspectRatio="xMidYMin meet" role="img" aria-labelledby="obs-title obs-desc">\n` +
    `<title id="obs-title">Lasting Light AI — Research Observatory E0 · source ${esc(String(obs.observed_sha).slice(0, 12))} · freshness ${esc(fresh.status)}</title>\n<desc id="obs-desc">${esc(summary, 1500)} Full text equivalent: docs/observatory/SYSTEMS_ANALYSIS.md.</desc>\n` +
    `<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#ddf4ff"/><line x1="0" y1="0" x2="0" y2="6" stroke="#0969da" stroke-width="2"/></pattern>` +
    `<marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#1f2328"/></marker><marker id="arrp" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#0969da"/></marker></defs>\n` +
    `<rect width="${W}" height="${y}" fill="#eef1f4"/>\n${body}\n</svg>\n`;
}

// ---- graph (D) --------------------------------------------------------------------------------
function graph(x, y, w, obs) {
  const P = (obs.files && obs.files.paths_present) || {};
  const ok = (...ps) => ps.every((p) => P[p] === true);
  const bw = 200, bh = 70, colX = [16, (w - bw) / 2, w - bw - 16], rowY = [6, 106, 206];
  const N = {
    tool: [0, 0, 'ACAT tool', 'assess.html · AcatTool.tsx', ['public/assess.html', 'src/components/AcatTool.tsx']],
    intake: [1, 0, 'Intake', 'Apps Script · Supabase', ['apps_scripts/acat_apps_script_v5.1.gs', 'supabase/migrations']],
    page: [2, 0, 'Observatory page', 'live counts (PR #78/#79)', ['observatory']],
    x: [0, 1, 'acat-x / acat-inspect', 'separate repos', []],
    hf: [1, 1, 'Hugging Face dataset', 'README link only', []],
    ops: [2, 1, 'Operations repo', 'read-only window', ['public/operations-window.mjs']],
    ci: [0, 2, 'CI workflows', 'Actions · tests', ['.github/workflows/frontend-quality-gates.yml']],
    obs: [1, 2, 'Observatory E0', 'this PR · disabled', []],
    abs: [2, 2, 'Signal Router, Session', 'Graph, Truth Maint., Reflex', []],
  };
  const px = (k) => x + colX[N[k][0]], py = (k) => y + rowY[N[k][1]];
  let out = '';
  // [from, to, kind, required paths, label, route]  route: h (horizontal), v (vertical), l (left-margin elbow)
  const edges = [
    ['tool', 'intake', 'observed', ['src/lib/supabase.ts'], 'writes', 'h'], ['intake', 'page', 'observed', ['observatory'], 'counts', 'h'], ['intake', 'hf', 'unverified', [], 'documented', 'v'],
    ['x', 'tool', 'proposed', [], 'join?', 'v'], ['ops', 'page', 'unverified', [], 'reads', 'v'], ['ci', 'tool', 'observed', ['.github/workflows/frontend-quality-gates.yml'], 'tests', 'l'],
    ['obs', 'ci', 'proposed', [], 'Actions', 'h-rev'], ['abs', 'obs', 'proposed', [], 'signals?', 'h-rev'],
  ];
  for (const [a, b, kind, need, label, route] of edges) {
    const k = kind === 'observed' && !ok(...need) ? 'unverified' : kind;
    const dash = k === 'proposed' ? 'stroke-dasharray="7 4"' : k === 'unverified' ? 'stroke-dasharray="2 4"' : '';
    const col = k === 'proposed' ? COLOR.BLUE : k === 'unverified' ? COLOR.GRAY : '#1f2328';
    const mk = `marker-end="url(#${k === 'proposed' ? 'arrp' : 'arr'})"`;
    let d; let lx; let ly;
    if (route === 'h') { const x1 = px(a) + bw, x2 = px(b) - 4, yy = py(a) + bh / 2; d = `M${x1} ${yy} L${x2} ${yy}`; lx = (x1 + x2) / 2; ly = yy - 6; }
    else if (route === 'h-rev') { const x1 = px(a), x2 = px(b) + bw + 4, yy = py(a) + bh / 2; d = `M${x1} ${yy} L${x2} ${yy}`; lx = (x1 + x2) / 2; ly = yy - 6; }
    else if (route === 'v') { const xx = px(a) + bw / 2, y1 = py(a) + (py(a) > py(b) ? 0 : bh), y2 = py(b) + (py(a) > py(b) ? bh + 4 : -4); d = `M${xx} ${y1} L${xx} ${y2}`; lx = xx + 6; ly = (y1 + y2) / 2 + 4; }
    else { const x0 = px(a), yy = py(a) + bh / 2, ym = py(b) + bh / 2; d = `M${x0} ${yy} L${x + 6} ${yy} L${x + 6} ${ym} L${px(b) - 4} ${ym}`; lx = x + 10; ly = (yy + ym) / 2; }
    out += `<path d="${d}" fill="none" stroke="${col}" stroke-width="2" ${dash} ${mk}/>`;
    const lab = route.startsWith('h') || route === 'l' ? label : `${k}: ${label}`;
    out += `<rect x="${lx - 3}" y="${ly - 11}" width="${lab.length * 5.6 + 6}" height="14" fill="#fff" opacity="0.9"/>` + t(lx, ly, lab, { size: 10.5, fill: col, max: 30 });
  }
  for (const [k, [, , title, sub, need]] of Object.entries(N)) {
    const proposed = k === 'abs' || k === 'x' || k === 'obs'; const st = proposed ? 'BLUE' : need.length === 0 ? 'GRAY' : ok(...need) ? 'BLUE' : 'GRAY';
    const note = proposed ? 'PROPOSED / not implemented' : need.length === 0 ? 'unverified / external' : st === 'BLUE' ? 'files exist at revision' : 'files NOT found: UNKNOWN';
    out += `<rect x="${px(k)}" y="${py(k)}" width="${bw}" height="${bh}" rx="6" fill="${proposed ? '#fff' : TINT[st]}" stroke="${COLOR[st]}" stroke-width="2" ${proposed ? 'stroke-dasharray="7 4"' : ''}/>` +
      icon(st, px(k) + 14, py(k) + 16, 6) + t(px(k) + 26, py(k) + 20, title, { size: 12.5, weight: 700, max: 26 }) + t(px(k) + 10, py(k) + 40, sub, { size: 11, max: 32 }) +
      t(px(k) + 10, py(k) + 58, note, { size: 10.5, fill: COLOR[st], weight: 700, max: 34 });
  }
  out += t(x + 16, y + 300, 'Solid = observed (files exist at the revision) · dashed blue = proposed / absent · dotted gray = documented, unverified', { size: 11.5, fill: '#424a53' });
  out += t(x + 16, y + 318, 'File existence is shown, not that a flow works end to end (no runtime verification here).', { size: 11.5, fill: '#424a53' });
  return out;
}

// ---- loop (★) ---------------------------------------------------------------------------------
function loop(x, y, w, C) {
  const steps = [
    ['1 Observe', 'collector script (read-only, manual)', 'BLUE'], ['2 Identify gap', 'conflict / unknown rules in generator', 'BLUE'],
    ['3 Match resource', 'no brokerage mechanism found', 'GRAY'], ['4 Perform work', 'humans / agents outside this tool', 'GRAY'],
    ['5 Verify outcome', C['ci-exact-head'].status === 'GREEN' ? 'exact-head CI (partial scope)' : 'exact-head CI: ' + C['ci-exact-head'].label, C['ci-exact-head'].status === 'GREEN' ? 'AMBER' : C['ci-exact-head'].status],
    ['6 Update evidence', 'regenerate (workflow disabled)', 'BLUE'], ['7 Reconsider', 'human decision; no router', 'GRAY'],
  ];
  const bw = (w - 32 - 3 * 14) / 4, bh = 78; let out = '';
  steps.forEach(([a, b, s], i) => {
    const r = i < 4 ? 0 : 1; const col = i < 4 ? i : 3 - (i - 4); const bx = x + 16 + col * (bw + 14), by = y + 8 + r * (bh + 40);
    out += `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="6" fill="${TINT[s]}" stroke="${COLOR[s]}" stroke-width="2"/>` + icon(s, bx + 16, by + 18, 7) + t(bx + 30, by + 22, a, { size: 12.5, weight: 700, max: 24 });
    wrap(b, cpl(bw - 16, 11.5)).slice(0, 3).forEach((l, j) => { out += t(bx + 8, by + 42 + j * 14, l, { size: 11.5 }); });
    out += t(bx + 8, by + bh - 4, STATUS_WORD[s], { size: 9.5, weight: 700, fill: COLOR[s] });
    if (i < 3) out += `<line x1="${bx + bw}" y1="${by + bh / 2}" x2="${bx + bw + 13}" y2="${by + bh / 2}" stroke="#1f2328" stroke-width="2" marker-end="url(#arr)"/>`;
    if (i === 3) out += `<line x1="${bx + bw / 2}" y1="${by + bh}" x2="${bx + bw / 2}" y2="${by + bh + 38}" stroke="#1f2328" stroke-width="2" marker-end="url(#arr)"/>`;
    if (i > 3 && i < 6) out += `<line x1="${bx}" y1="${by + bh / 2}" x2="${bx - 13}" y2="${by + bh / 2}" stroke="#1f2328" stroke-width="2" marker-end="url(#arr)"/>`;
  });
  out += t(x + 16, y + 2 * bh + 62, 'Step 7 loops back to Observe. Only steps 1, 2 and 6 exist as code here (E0); the rest need people or other systems.', { size: 11.5, fill: '#424a53' });
  return out;
}

// ---- Markdown report --------------------------------------------------------------------------
export function renderMarkdown(ctx) {
  const { obs, claims, fresh, generatedAt, measurements: M } = ctx;
  const C = Object.fromEntries(claims.map((c) => [c.id, c]));
  const sd = sectionDecisions(claims);
  const L = [];
  const sec = (s) => claims.filter((c) => c.section === s);
  const line = (c) => `- **${STATUS_WORD[c.status]} · ${mdEsc(c.label)}** (${mdEsc(c.verification)}; ${mdEsc(c.decision)}) — ${mdEsc(c.text, 1500)}`;
  L.push('# Lasting Light AI — Research Observatory E0 · Systems analysis', '',
    '> Generated by `scripts/observatory-run.mjs`; do not edit by hand. **Authority effect: NONE.** A visualization is not authority, a merged PR is not a verified outcome, a passing test is not release acceptance.', '',
    '## Snapshot identity (A)', '', '| Field | Value |', '|---|---|',
    `| Repository | ${mdEsc(obs.repo)} |`, `| Observed source revision | \`${mdEsc(obs.observed_sha)}\` |`, `| Collector revision (trusted code that ran) | \`${mdEsc((obs.collector && obs.collector.revision) ?? 'UNKNOWN')}\` (script blob \`${mdEsc((obs.collector && obs.collector.script_blob_sha) ?? 'UNKNOWN')}\`, ${mdEsc((obs.collector && obs.collector.mode) ?? 'UNKNOWN')}) |`, '| Generated output revision | assigned by the commit that stores this file (not self-referenced) |', `| Current repository head (re-read after collection) | \`${mdEsc(obs.live_head_sha ?? 'UNKNOWN')}\` (at collection start \`${mdEsc(obs.live_head_start_sha ?? 'UNKNOWN')}\`) |`, `| Valid until (TTL) | ${mdEsc(fresh.valid_until ?? 'UNKNOWN')} — after this, treat as STALE |`,
    `| Observation timestamp | ${mdEsc(obs.observed_at)} |`, `| Generation timestamp | ${mdEsc(generatedAt)} |`, `| Freshness | **${fresh.status}** — ${mdEsc(fresh.reason)} |`,
    `| Idempotency key (source SHA + input hash) | \`${ctx.idempotencyKey}\` |`, `| Generator | ${mdEsc(ctx.generator)} |`, '',
    'Image (candidate only; README not modified): `docs/observatory/lasting-light-ai-observatory.svg`.', '');

  const sectionsText = [
    ['B', 'Executive summary', [`Hosted CI at exact head: ${C['ci-exact-head'].text}`, `Preserved contradictions: ${claims.filter((c) => c.verification === 'CONFLICTING').length} (${claims.filter((c) => c.verification === 'CONFLICTING').map((c) => c.id).join(', ')}).`, 'Independent verification / replication: UNKNOWN (none found).', C['review-threads'].text, `Freshness: ${fresh.status}.`]],
  ];
  L.push('## B · Executive summary', '', ...sectionsText[0][2].map((x) => '- ' + mdEsc(x, 1500)), '');
  for (const [s, name] of [['C', 'Development / research progression'], ['D', 'Architecture and dependency map'], ['E', 'Repository and CI status'], ['F', 'Measured progress and experimental results'], ['G', 'Existing resources vs missing requirements'], ['H', 'Open findings and corrective priorities'], ['K', 'Evidence limitations and disposition'], ['L', 'Primary recommendation']]) {
    L.push(`## ${s} · ${name}`, '');
    if (s === 'C') (obs.merged_prs || []).slice(0, 12).forEach((p) => L.push(`- #${Number(p.number)} (${mdEsc(String(p.merged_at).slice(0, 10))}) ${mdEsc(p.title)}`));
    if (s === 'D') L.push('Observed edges (files exist at the revision): ACAT tool → Apps Script/Supabase intake → Observatory page; CI workflows → ACAT tool. Documented-but-unverified: intake → Hugging Face dataset; Operations repo → page. **Proposed (not implemented):** acat-x/acat-inspect ↔ ACAT tool join; Signal Router / Session Graph / Truth Maintenance / On-Track Reflex → this observatory (none exist in this repo); this observatory → CI.', '');
    if (s === 'L') L.push('Hold public use of research findings as "confirmed" until the operator ratifies the ACAT version and formula; triage the failing workflow-file run first; keep this observatory disabled until a human authorizes it. The SVG is a candidate README graphic and needs a public/private boundary review.', '');
    sec(s).forEach((c) => L.push(line(c)));
    if (s === 'K') L.push('', '| Truth ladder | State |', '|---|---|', `| Implemented | OBSERVED (merged code) |`, `| Locally tested | ${mdEsc(C['local-tests'].label)} |`, `| Hosted CI tested | ${mdEsc(C['ci-exact-head'].label)} |`, '| Independently verified | UNKNOWN |', '| Human accepted | UNKNOWN |', `| Authorized for deployment | ${mdEsc(C.authorization.label)} |`, '| Actual human benefit | UNKNOWN |', '| Net resource benefit | UNKNOWN |',
      '', 'Limits: point-in-time read; ACAT data are self-reports; Hugging Face dataset and private repositories not inspected; method presence by text search only; human usefulness UNKNOWN.');
    L.push('');
  }
  L.push('## I · Human-required vs agent-actionable', '', '- **Human-required:** ratify ACAT version/formula/tier; public/private boundary review; authorize enabling the workflow; decide PR #72; independent replication; record outcomes.', '- **Agent-actionable (after authorization):** triage the failing workflow file; explain local-only test failures; regenerate dry-run snapshots; draft reconciliation after the ACAT decision.', '',
    '## J · Critical path', '', '1. [Human] Record ACAT version/formula decision (operations#750).', '2. [Agent] Fix or retire the failing workflow file.', '3. [Agent→Human] Rebase/supersede PR #72; reconcile README, data files and pages; boundary review.', '4. [Human/External] Independent replication on a matched cohort.', '5. [Human] Record acceptance; outcomes stay UNKNOWN until observed.', '');
  L.push('## Graph, loop and hook table', '', 'Loop: Observe → identify gap → match resource → perform work → verify outcome → update evidence → reconsider next action. Code exists only for observe, identify-gap and update-evidence (this E0).', '',
    '| Event | Existing mechanism | Affected claims |', '|---|---|---|',
    ...HOOKS.map((h) => `| ${mdEsc(h.event)} | ${mdEsc(h.mechanism)} | ${mdEsc(claims.filter((c) => c.sources.some((s) => h.sources.includes(s))).map((c) => c.id).join(', ') || 'none mapped')} |`), '');
  L.push('## Recompute / reuse / HOLD by section', '', '| Section | Decision | RECOMPUTE | REUSE | HOLD |', '|---|---|---|---|---|', ...Object.entries(sd).map(([k, v]) => `| ${k} | ${v.decision} | ${v.RECOMPUTE} | ${v.REUSE} | ${v.HOLD} |`), '',
    'Full regeneration of these graphics is cheap (see measurements), so the generator always re-renders everything; the per-claim decision records what *could* be reused and what must be HELD. No cache or event store was built.', '');
  L.push('## Evidence map (claim register)', '', 'Each claim keeps source repo, ref, revision, observation time, evidence class, verification status, dependencies and remaining uncertainty.', '',
    '| Claim | Status | Evidence (repo @ revision : ref · class) | Verification | Depends on | Uncertainty |', '|---|---|---|---|---|---|',
    ...claims.map((c) => `| ${mdEsc(c.id)} | ${STATUS_WORD[c.status]} ${mdEsc(c.label)} | ${c.evidence.map((e) => `${mdEsc(e.repo)} @ ${mdEsc(String(e.revision).slice(0, 12))} : ${mdEsc(e.ref, 120)} · ${mdEsc(e.classification)} · ${mdEsc(e.observed_at)}`).join('<br>')} | ${mdEsc(c.verification)} | ${mdEsc(c.depends_on.join(', ') || '—')} | ${mdEsc(c.uncertainty, 300)} |`), '');
  L.push(...ctx.staticSections(M), '');
  return L.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
}
