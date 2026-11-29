import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fill } from '../scripts/fill-acat-save-watch.mjs';

const SRC = readFileSync(new URL('../public/acat-save-watch.js', import.meta.url), 'utf8');
const DSN = 'https://abc123def4567890abc123def4567890@o1.ingest.us.sentry.io/4512515112042496';

function load(text, fetchImpl) {
  const calls = [];
  const win = {
    location: { origin: 'https://humanaios.ai', pathname: '/assess', search: '?agent=Secret-Agent&p1_truth=70' },
    fetch: (url, opts) => { calls.push({ url, opts }); return (fetchImpl || (() => Promise.resolve({})))(url, opts); },
  };
  vm.runInNewContext(text, { window: win, Math, Date, JSON, String, Promise });
  return { win, calls };
}

test('off when no key is filled in', () => {
  const { win, calls } = load(SRC);
  assert.equal(win.acatSaveFailed('auto', 401), false);
  assert.equal(calls.length, 0);
});

test('sends one report with path only, no query or scores', () => {
  const { win, calls } = load(fill(SRC, DSN, 'abc1234'));
  assert.equal(win.acatSaveFailed('manual', 401), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://o1.ingest.us.sentry.io/api/4512515112042496/envelope/?sentry_key=abc123def4567890abc123def4567890&sentry_version=7');
  const body = calls[0].opts.body;
  assert.ok(!body.includes('Secret-Agent'));
  assert.ok(!body.includes('p1_truth'));
  const event = JSON.parse(body.trim().split('\n')[2]);
  assert.equal(event.request.url, 'https://humanaios.ai/assess');
  assert.deepEqual(event.tags, { acat_write: 'failed', acat_save: 'manual', http_status: '401' });
  assert.equal(event.release, 'abc1234');
  assert.equal(event.sdk.settings.infer_ip, 'never');
  assert.equal(calls[0].opts.referrerPolicy, 'no-referrer');
});

test('network error is labeled network', () => {
  const { win, calls } = load(fill(SRC, DSN, ''));
  win.acatSaveFailed('auto', '');
  const event = JSON.parse(calls[0].opts.body.trim().split('\n')[2]);
  assert.equal(event.tags.http_status, 'network');
  assert.equal(event.release, undefined);
});

test('a failing report never throws', () => {
  const { win } = load(fill(SRC, DSN, 'x'), () => Promise.reject(new Error('offline')));
  assert.equal(win.acatSaveFailed('patch', 500), true);
});

test('fill refuses a value that is not a Sentry key', () => {
  assert.throws(() => fill(SRC, "https://evil'/x", 'r'));
  assert.equal(fill(SRC, '', 'r'), SRC);
});

test('assess.html loads the watch before its main script and reports all three saves', () => {
  const html = readFileSync(new URL('../public/assess.html', import.meta.url), 'utf8');
  const watch = html.indexOf('<script src="acat-save-watch.js"></script>');
  assert.ok(watch > 0 && watch < html.indexOf('var SB_URL'));
  for (const where of ['auto', 'manual', 'patch']) {
    assert.ok(html.includes(`reportSaveFailed('${where}'`), where);
  }
});
