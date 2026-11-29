// Deploy step: puts the site's Sentry key and release into dist/acat-save-watch.js.
// No key set: the file is left alone and the save watch stays off.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function fill(text, dsn, release) {
  const key = (dsn || '').trim();
  if (!key) return text;
  if (!/^https:\/\/[0-9a-f]+@[^/\s'"\\]+\/\d+$/i.test(key)) {
    throw new Error('ACAT_SENTRY_DSN does not look like a Sentry key; left unset.');
  }
  const rel = (release || '').replace(/[^0-9a-zA-Z._-]/g, '');
  // Function replacements: no $-pattern surprises in the key.
  return text.replace('__ACAT_SENTRY_DSN__', () => key).replace('__ACAT_SENTRY_RELEASE__', () => rel || '__ACAT_SENTRY_RELEASE__');
}

const runAsScript = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
const file = process.argv[2];
if (runAsScript && file) {
  const before = readFileSync(file, 'utf8');
  let after = before;
  try {
    after = fill(before, process.env.ACAT_SENTRY_DSN, process.env.ACAT_SENTRY_RELEASE);
  } catch (e) {
    console.log(String(e.message));
  }
  writeFileSync(file, after);
  console.log(after === before ? 'ACAT save watch: off (no key).' : 'ACAT save watch: on.');
}
