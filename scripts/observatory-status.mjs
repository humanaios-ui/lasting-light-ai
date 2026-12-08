// FDS: F3-Component | Purpose: independent freshness/status indicator for the observatory | Status: E0 DRAFT
// Deliberately self-contained: it does not import the generator, so a generator crash cannot stop the
// status from being written. It reads only the last valid manifest (or nothing) and states the limitation.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const esc = (v, n = 200) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ud800-\udfff\ufffe\uffff]/g, '').replace(/\s+/g, ' ').trim().slice(0, n)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// Fixed texts per failure class: diagnostics never echo source or error content (public/private boundary).
export const FAILURE_TEXT = Object.freeze({
  GENERATION: 'regeneration did not succeed', CANCELLED: 'refresh was cancelled', SKIPPED: 'refresh was skipped and did not run', HOLD: 'event or observation held as malformed',
  VALIDATION: 'evidence validation failed', BOUNDARY: 'public-boundary check blocked output', RESULT_UNKNOWN: 'refresh outcome not reported', NONE: 'none',
});
const CLASSES = Object.keys(FAILURE_TEXT);

// CURRENT only when: refresh reported success, a manifest exists and says FRESH, head matches, and age is within TTL.
// Anything else (failure, cancelled, skipped, missing result, missing manifest, expired) can never show CURRENT.
export function computeStatus({ manifest, liveHead, now, failure, result = 'success' }) {
  const last = manifest && manifest.observed ? manifest : null;
  const lastSha = last ? last.observed.source_sha : null;
  const fr = last && last.freshness ? last.freshness : null;
  const validUntil = last ? (last.observed.valid_until || (fr && fr.valid_until) || null) : null;
  let state; let reason; let cls = failure ? failure.failure_class : 'NONE';
  if (!CLASSES.includes(cls)) cls = 'GENERATION';
  if (!last) { state = 'UNKNOWN'; reason = 'no valid snapshot exists'; }
  else if (failure || result === 'failure') { state = 'STALE'; reason = 'latest regeneration did not succeed; showing last valid snapshot'; if (cls === 'NONE') cls = 'GENERATION'; }
  else if (result === 'cancelled') { state = 'STALE'; reason = 'latest refresh was cancelled; showing last valid snapshot'; cls = 'CANCELLED'; }
  else if (result === 'skipped') { state = 'STALE'; reason = 'latest refresh was skipped; nothing re-verified'; cls = 'SKIPPED'; }
  else if (result !== 'success') { state = 'UNKNOWN'; reason = 'refresh outcome not reported'; cls = 'RESULT_UNKNOWN'; }
  else if (!liveHead) { state = 'UNKNOWN'; reason = 'live head not observed'; }
  else if (liveHead !== lastSha) { state = 'STALE'; reason = 'repository head has moved past the last valid snapshot'; }
  else if (!validUntil || !Number.isFinite(Date.parse(validUntil)) || !Number.isFinite(Date.parse(now))) { state = 'UNKNOWN'; reason = 'time-to-live cannot be evaluated'; }
  else if (Date.parse(now) > Date.parse(validUntil)) { state = 'STALE'; reason = 'time-to-live expired'; }
  else if (!fr || fr.status === 'UNKNOWN') { state = 'UNKNOWN'; reason = 'snapshot freshness unknown'; }
  else if (fr.status === 'STALE') { state = 'STALE'; reason = 'snapshot itself was stale when generated'; }
  else if (fr.status === 'PARTIAL') { state = 'PARTIAL'; reason = 'snapshot built from incomplete collection'; }
  else { state = 'CURRENT'; reason = 'last valid snapshot matches live head, coverage complete, within time-to-live'; }
  return {
    schema: 'observatory-status/2', state, reason, failure_class: cls, failure_reason: FAILURE_TEXT[cls], checked_at: now, live_head_sha: liveHead ?? null,
    last_valid_source_sha: lastSha, last_valid_generated_at: last ? last.generation.generated_at : null, valid_until: validUntil,
    after_valid_until: 'consumers must treat this indicator as STALE (an SVG cannot expire itself)', authority_effect: 'NONE',
  };
}

export function statusSvg(s) {
  const shape = { CURRENT: '<circle cx="22" cy="28" r="10" fill="#1a7f37"/><path d="M17 28 l4 4 l7 -8" stroke="#fff" stroke-width="2.5" fill="none"/>',
    STALE: '<path d="M22 17 L33 38 L11 38 Z" fill="#9a6700"/><rect x="21" y="23" width="2" height="8" fill="#fff"/><rect x="21" y="33" width="2" height="2" fill="#fff"/>',
    PARTIAL: '<rect x="12" y="18" width="20" height="20" fill="#fff" stroke="#0969da" stroke-width="2"/><rect x="12" y="28" width="20" height="10" fill="#0969da"/>',
    UNKNOWN: '<circle cx="22" cy="28" r="10" fill="#fff" stroke="#57606a" stroke-width="2" stroke-dasharray="3 2"/><text x="22" y="33" font-size="14" font-weight="700" text-anchor="middle" fill="#57606a">?</text>' }[s.state];
  const f = "font-family=\"'Segoe UI', Helvetica, Arial, sans-serif\"";
  const line2 = `last valid source ${esc((s.last_valid_source_sha || 'NONE').slice(0, 12))} · generated ${esc(s.last_valid_generated_at || 'UNKNOWN')}`;
  const line3 = `failure class: ${esc(s.failure_class)} · ${esc(s.reason, 90)} · valid until ${esc(s.valid_until || 'UNKNOWN')}`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 84" width="100%" role="img" aria-labelledby="st-t st-d">\n<title id="st-t">Observatory snapshot status: ${esc(s.state)}</title>\n` +
    `<desc id="st-d">${esc(s.state)}. ${esc(s.reason)}. Last valid source ${esc(s.last_valid_source_sha || 'none')}. Failure class ${esc(s.failure_class)}.</desc>\n<rect width="760" height="84" rx="8" fill="#f6f8fa" stroke="#d0d7de"/>\n${shape}\n` +
    `<text x="44" y="26" font-size="16" font-weight="700" fill="#1f2328" ${f}>OBSERVATORY SNAPSHOT: ${esc(s.state)}</text>\n<text x="44" y="50" font-size="12" fill="#1f2328" ${f}>${line2}</text>\n<text x="44" y="70" font-size="11" fill="#424a53" ${f}>${line3}</text>\n</svg>\n`;
}

export function writeStatus({ dir, manifest, liveHead, now, failure, result }) {
  mkdirSync(dir, { recursive: true });
  const s = computeStatus({ manifest, liveHead, now, failure, result });
  writeFileSync(join(dir, 'observatory-status.json'), JSON.stringify(s, null, 2) + '\n');
  writeFileSync(join(dir, 'observatory-status.svg'), statusSvg(s));
  return s;
}

// CLI for the independent workflow job: node scripts/observatory-status.mjs --dir out --manifest docs/observatory/evidence-manifest.json --generator-result failure --live-head <sha>
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
  let manifest = null; const mp = a('manifest', 'docs/observatory/evidence-manifest.json');
  try { if (existsSync(mp)) manifest = JSON.parse(readFileSync(mp, 'utf8')); } catch { manifest = null; }
  const result = a('generator-result', 'unreported');
  const s = writeStatus({ dir: a('dir', 'docs/observatory'), manifest, liveHead: a('live-head', null) || null, now: a('now', new Date().toISOString()), result,
    failure: result === 'success' ? null : { failure_class: result === 'cancelled' ? 'CANCELLED' : result === 'skipped' ? 'SKIPPED' : result === 'failure' ? 'GENERATION' : 'RESULT_UNKNOWN' } });
  console.log(`observatory status: ${s.state} (${s.failure_class})`);
}
