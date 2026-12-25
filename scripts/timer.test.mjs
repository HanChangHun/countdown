// Checks the shared time functions and the timer face without a browser.
// example usage: node --test scripts/timer.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInThisContext } from 'node:vm';

// New York has a skipped and a repeated hour, so the tests run in its time zone.
process.env.TZ = 'America/New_York';

// Plain objects in place of the page: enough for paintTimer() and the pickers.
const page = {};
const numbers = [{}, {}, {}, {}];
globalThis.document = {
  getElementById: (id) => (page[id] ??= { dataset: {}, querySelector: () => null, querySelectorAll: () => numbers }),
};

const load = (name) => {
  const file = new URL(`../app/src/${name}`, import.meta.url);
  runInThisContext(readFileSync(file, 'utf8'), name);
};
load('timer.js');

const at = (...parts) => new Date(...parts).getTime();   // the month counts from 0
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

// What the page shows: badge, target, now, numbers.
function face(target, now) {
  numbers.forEach((n) => { n.textContent = undefined; });
  paintTimer(target, now);
  return [page.badge.textContent, page.metaTarget.textContent, page.metaNow.textContent,
    numbers.map((n) => n.textContent).filter(Boolean).join(' ')];
}

test('the face of a timer that is not set, ahead or past', () => {
  const now = at(2026, 11, 25, 10, 7, 13);
  assert.deepEqual(face(null, now), ['NOT SET', 'Not set', '2026.12.25 (Fri) 10:07:13', '']);
  assert.deepEqual(face(at(2026, 11, 25, 18, 30), now), ['UPCOMING', '2026.12.25 (Fri) 18:30', '10:07:13', '00 08 22 47']);
  assert.deepEqual(face(at(2027, 0, 1, 0, 0, 5), now), ['UPCOMING', '2027.1.1 (Fri) 00:00:05', '2026.12.25 (Fri) 10:07:13', '06 13 52 52']);
  assert.deepEqual(face(now, now), ['STARTED', '2026.12.25 (Fri) 10:07:13', '10:07:13', '0s']);
  assert.deepEqual(face(now - HOUR - 5000, now), ['STARTED', '2026.12.25 (Fri) 09:07:08', '10:07:13', '1h 0m 05s']);
});

test('durations start at their first unit that is not zero', () => {
  assert.deepEqual([59, 61, 3600, 2 * 86400 + 5].map((s) => fmtDuration(s, 3)), ['59s', '1m 01s', '1h 0m 00s', '2d 0h 0m']);
  assert.deepEqual([59, 61, 3600, 2 * 86400 + 5].map((s) => fmtDuration(s, 2)), ['59s', '1m 01s', '1h 0m', '2d 0h']);
  assert.deepEqual(splitSeconds(12059 * 86400 + 3661), [12059, 1, 1, 1]);
});
