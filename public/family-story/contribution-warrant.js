/* LDER contribution-warrant E0. Pure local decisions; NOT identity checks, factual verification, or publication authority. */
(function (root, make) {
  'use strict';
  const api = make();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.HeritageContributionWarrant = api;
})(typeof globalThis === 'object' ? globalThis : null, function () {
  'use strict';
  const AUDIENCES = new Set(['private', 'family-review', 'global-proposal']);
  const KINDS = new Set(['personal-memory', 'historical-claim']);
  const CONSENT = new Set(['not-applicable', 'confirmed', 'unknown']);

  function sourceLink(url) {
    if (!url) return '';
    if (typeof url !== 'string' || url.length > 2000) return '';
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) return '';
      return parsed.toString();
    } catch { return ''; }
  }

  function assess(input) {
    if (!input || typeof input !== 'object') throw new TypeError('Contribution required');
    const audience = AUDIENCES.has(input.audience) ? input.audience : 'private';
    const kind = KINDS.has(input.claimKind) ? input.claimKind : 'personal-memory';
    const consent = CONSENT.has(input.livingPersonConsent) ? input.livingPersonConsent : 'unknown';
    const url = sourceLink(input.sourceUrl);
    const codes = [];
    if (input.sourceUrl && !url) codes.push('UNSAFE_OR_INVALID_SOURCE_LINK');
    if (audience !== 'private' && !input.rightsConfirmed) codes.push('PERMISSION_REQUIRED');
    if (audience !== 'private' && consent === 'unknown') codes.push('LIVING_PERSON_CONSENT_UNRESOLVED');
    if (audience === 'global-proposal' && kind === 'historical-claim' && !url) codes.push('EVIDENCE_LINK_MISSING');
    const status = audience === 'private' ? 'LOCAL_DRAFT' : codes.length ? 'REVIEW_GAPS' : 'READY_FOR_HUMAN_REVIEW';
    return Object.freeze({
      schema_version: 'heritage-contribution-e0.1',
      audience, claim_kind: kind, source_url: url,
      contribution_status: status,
      testimony_status: kind === 'personal-memory' ? 'HUMAN_ATTESTED' : 'UNVERIFIED',
      historical_fact_verified: false,
      selected_historical_fact: null,
      publication_authorized: false,
      authority_effect: 'NONE',
      gaps: Object.freeze(codes)
    });
  }

  // Photos can support a depiction; they do not independently authenticate a time, origin, or kinship.
  function imageClaimTest(claim) {
    if (claim === 'person-depicted') return {state: 'POTENTIAL_VISUAL_EVIDENCE', independently_verified: false};
    if (['birth-date', 'parentage', 'birth-attendance', 'official-event-result'].includes(claim))
      return {state: 'UNVERIFIED_BY_PHOTO_ALONE', independently_verified: false};
    return {state: 'UNKNOWN', independently_verified: false};
  }

  return Object.freeze({assess, sourceLink, imageClaimTest});
});