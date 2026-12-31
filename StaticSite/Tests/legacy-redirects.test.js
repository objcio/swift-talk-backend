import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../Assets/legacy-redirects.js', import.meta.url), 'utf8');

function redirect(pathname, search = '', hash = '') {
  let target = null;
  vm.runInNewContext(source, { location: { pathname, search, hash, replace: url => { target = url; } } });
  return target;
}

test('outdated episode titles go to the short URL and keep the timestamp', () => {
  assert.equal(redirect('/episodes/S01E12-old-title', '?t=65', '#t-65'), '/episodes/S01E12?t=65#t-65');
  assert.equal(redirect('/episodes/S01E012/'), '/episodes/S01E12');
  assert.equal(redirect('/episodes/S01E12-old-title/download'), '/episodes/S01E12');
});
test('missing episodes do not loop', () => {
  assert.equal(redirect('/episodes/S01E9999'), null);
  assert.equal(redirect('/episodes/S01E9999/'), null);
});
test('retired account pages go home, other pages stay', () => {
  for (const path of ['/promo/abc', '/gift/new/x', '/account/logout', '/subscription/new']) assert.equal(redirect(path), '/');
  assert.equal(redirect('/nope'), null);
  assert.equal(redirect('/accounting'), null);
});
