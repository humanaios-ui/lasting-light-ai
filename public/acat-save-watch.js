// ACAT save watch: tells Sentry when an ACAT save to the database fails on this page.
// Off unless the deploy step puts the site's Sentry key in place of the placeholder below.
// Sends one small error report per failed save: which save (auto, manual, patch), the HTTP code,
// and the page path. Never sends scores, agent names, the address bar's query, or the payload.
// No Sentry library is loaded; the report is one direct request to Sentry's intake.
(function (root) {
  var DSN = '__ACAT_SENTRY_DSN__';
  var RELEASE = '__ACAT_SENTRY_RELEASE__';

  function parseDsn(dsn) {
    var m = /^https:\/\/([0-9a-f]+)@([^/]+)\/(\d+)$/i.exec(String(dsn || '').trim());
    if (!m) return null;
    return { key: m[1], host: m[2], project: m[3] };
  }

  function eventId() {
    var hex = '';
    for (var i = 0; i < 32; i++) hex += Math.floor(Math.random() * 16).toString(16);
    return hex;
  }

  // Build the report. Exported for tests.
  function buildEnvelope(where, status, path, release, id, nowSec) {
    var label = String(status === undefined || status === null || status === '' ? 'network' : status);
    var event = {
      event_id: id,
      timestamp: nowSec,
      platform: 'javascript',
      level: 'error',
      environment: 'production',
      logger: 'acat-save-watch',
      // Tell Sentry not to store the visitor's IP address.
      sdk: { name: 'acat-save-watch', version: '1.0.0', settings: { infer_ip: 'never' } },
      message: { formatted: 'ACAT save failed (' + where + ', ' + label + ')' },
      fingerprint: ['acat-save-failed', where, label],
      tags: { acat_write: 'failed', acat_save: where, http_status: label },
      request: { url: path }
    };
    if (release && release.indexOf('__') !== 0) event.release = release;
    return JSON.stringify({ event_id: id }) + '\n' +
      JSON.stringify({ type: 'event' }) + '\n' +
      JSON.stringify(event) + '\n';
  }

  // where: 'auto' | 'manual' | 'patch'. status: HTTP code, or empty for a network error.
  function acatSaveFailed(where, status) {
    try {
      var d = parseDsn(DSN);
      if (!d || !root.fetch) return false;
      var loc = root.location || {};
      // Origin and path only: the deep-link query holds agent names and scores.
      var path = (loc.origin || '') + (loc.pathname || '');
      var url = 'https://' + d.host + '/api/' + d.project + '/envelope/?sentry_key=' + d.key + '&sentry_version=7';
      var body = buildEnvelope(where, status, path, RELEASE, eventId(), Date.now() / 1000);
      root.fetch(url, { method: 'POST', body: body, keepalive: true, referrerPolicy: 'no-referrer', credentials: 'omit', headers: { 'Content-Type': 'text/plain;charset=UTF-8' } })
        .catch(function () {});
      return true;
    } catch (e) {
      return false; // Reporting must never break the page.
    }
  }

  root.acatSaveFailed = acatSaveFailed;
  root.__acatSaveWatch = { parseDsn: parseDsn, buildEnvelope: buildEnvelope };
})(typeof window !== 'undefined' ? window : globalThis);
