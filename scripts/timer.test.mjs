// Checks the shared time functions, the timer face and the Pomodoro pile without a
// browser.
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
  getElementById(id) {
    if (!(id in page)) page[id] = { dataset: {}, querySelector: () => null, querySelectorAll: () => numbers };
    return page[id];
  },
};

// Runs both scripts as the page does. A class stays inside its script, so it is
// the value of the last line.
const source = (name) => readFileSync(new URL(`../app/src/${name}`, import.meta.url), 'utf8');
runInThisContext(source('timer.js'), 'timer.js');
const PomodoroPile = runInThisContext(`${source('pomodoro.js')}\nPomodoroPile;`, 'pomodoro.js');

const at = (...parts) => new Date(...parts).getTime();   // the month counts from 0
const MIN = 60_000, HOUR = 60 * MIN;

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

test('the count changes by one with every tick, however late the tick comes', () => {
  const late = [0, 7, 0, 15, 1, 0];
  const noon = toTarget(at(2026, 11, 25, 12) + 437);
  const shown = (start) => late.map((ms, i) => face(noon, start + i * 1000 + ms).at(-1));
  assert.deepEqual(shown(noon - 9000), ['09', '08', '07', '06', '05', '04'].map((s) => `00 00 00 ${s}`));
  assert.deepEqual(shown(noon), ['0s', '1s', '2s', '3s', '4s', '5s']);
});

test('+5 min in the middle of a second starts at 5:00', () => {
  const now = at(2026, 11, 25, 10, 7, 13) + 437;
  assert.deepEqual(face(toTarget(now + 5 * MIN), now), ['UPCOMING', '2026.12.25 (Fri) 10:12:13', '10:07:13', '00 00 05 00']);
});

test('+1 day keeps the clock time when daylight saving changes, minutes stay exact', () => {
  assert.equal(addMinutes(at(2027, 2, 13, 18), 1440), at(2027, 2, 14, 18));   // 23 hours
  assert.equal(addMinutes(at(2027, 10, 6, 18), 1440), at(2027, 10, 7, 18));   // 25 hours
  assert.equal(addMinutes(at(2027, 11, 31, 9), 1440), at(2028, 0, 1, 9));
  assert.equal(addMinutes(at(2027, 2, 14, 1, 30), 60), at(2027, 2, 14, 1, 30) + HOUR);
});

test('a link gives back the same second, and no target for a date that does not exist', () => {
  for (const [target, text] of [
    [at(2027, 0, 1), '2027-01-01T00:00'],
    [at(2026, 11, 25, 18, 33, 42), '2026-12-25T18:33:42'],
    [at(12026, 11, 25, 18, 5), '12026-12-25T18:05'],
  ]) {
    assert.equal(fmtIsoLocal(target), text);
    assert.equal(parseIsoLocal(text), target);
  }
  for (const text of ['', 'soon', '2027-01-01', '2026-02-30T10:00', '2026-13-01T10:00', '2026-12-25T24:00', '2026-12-25T10:75', '999999-01-01T00:00']) {
    assert.equal(parseIsoLocal(text), null, text);
  }
});

test('a link describes the whole countdown, also without a usable target', () => {
  const read = (search) => parseLink(search, 'Countdown');
  const target = at(2027, 0, 1);
  assert.deepEqual(read('?at=2027-01-01T00:00&title=New+Year'), { target, title: 'New Year' });
  assert.deepEqual(read(`?t=${target + 437}`), { target, title: null });
  assert.deepEqual(read('?title=Party'), { target: null, title: 'Party' });
  assert.deepEqual(read('?at=2027-01-01&title=Countdown'), { target: null, title: 'Countdown' });
  for (const none of ['', '?title=', '?title=Countdown', '?from=mail']) assert.equal(read(none), null, none);
});

test('numbers that are no point in time give no target', () => {
  for (const ms of [1e300, NaN, Infinity, null, undefined, '5', {}]) assert.equal(toTarget(ms), null);
});

test('Set without a change keeps the seconds that the web page cannot show', () => {
  const target = at(2026, 11, 25, 18, 35, 42);
  page.secondInput = null;
  writeMsToInputs(target);
  assert.equal(pickedMs(target), target);
  page.hourInput.value = 19;
  assert.equal(pickedMs(target), at(2026, 11, 25, 19, 35));
  delete page.secondInput;   // the desktop has it
  writeMsToInputs(target);
  assert.equal(pickedMs(null), target);
  page.dateInput.value = '';
  assert.equal(pickedMs(target), null);
});

test('the pickers of an unset timer move on to the new day, but keep a date picked by hand', () => {
  writeMsToInputs(at(2026, 11, 21, 9, 10));
  paintTimer(null, at(2026, 11, 21, 9, 10));
  paintTimer(null, at(2026, 11, 25, 11, 15));
  assert.deepEqual([page.dateInput.value, page.hourInput.value, page.minuteInput.value], ['2026-12-25', 11, 15]);
  page.dateInput.value = '2026-12-31';
  paintTimer(null, at(2026, 11, 26));
  assert.equal(page.dateInput.value, '2026-12-31');
});

test('durations start at their first unit that is not zero', () => {
  assert.deepEqual([59, 61, 3600, 2 * 86400 + 5].map((s) => fmtDuration(s, 3)), ['59s', '1m 01s', '1h 0m 00s', '2d 0h 0m']);
  assert.deepEqual([59, 61, 3600, 2 * 86400 + 5].map((s) => fmtDuration(s, 2)), ['59s', '1m 01s', '1h 0m', '2d 0h']);
  assert.deepEqual(splitSeconds(12059 * 86400 + 3661), [12059, 1, 1, 1]);
});

const memory = (saved = null) => ({ get: () => saved, set(_, value) { saved = value; } });
const session = (target) => ({ id: 'a', title: 'Pomodoro', targetMs: target });

test('a finished session joins the pile once, and a new day starts an empty pile', () => {
  let now = at(2026, 11, 25, 10);
  const storage = memory();
  const pile = new PomodoroPile(storage, () => now);
  const timer = session(now + 25 * MIN);
  pile.arm(timer);
  assert.equal(pile.harvest([timer]), false);
  now = timer.targetMs + 5;
  assert.equal(pile.harvest([timer]), true);
  assert.equal(pile.harvest([timer]), false);
  assert.equal(new PomodoroPile(storage, () => now).count, 1);
  now = at(2026, 11, 26, 0, 0, 1);
  pile.harvest([timer]);
  assert.equal(pile.count, 0);
});

test('a session that ended yesterday while the app was closed does not count for today', () => {
  const timer = session(at(2026, 11, 24, 18));
  const storage = memory({ date: '2026-12-24', count: 3, armId: 'a', armTarget: timer.targetMs });
  const pile = new PomodoroPile(storage, () => at(2026, 11, 25, 9));
  assert.equal(pile.harvest([timer]), false);
  assert.deepEqual([pile.count, pile.armId], [0, null]);
});

test('a session is dropped when its timer gets another target or name, or is removed', () => {
  const now = at(2026, 11, 25, 10);
  const timer = session(now - 1000);
  for (const timers of [[{ ...timer, targetMs: now + HOUR }], [{ ...timer, title: 'Lunch' }], []]) {
    const pile = new PomodoroPile(memory({ date: '2026-12-25', count: 2, armId: 'a', armTarget: timer.targetMs }), () => now);
    assert.equal(pile.harvest(timers), false);
    assert.equal(pile.harvest([timer]), false);
    assert.equal(pile.count, 2);
  }
});

test('a session that was stored with milliseconds still counts', () => {
  const end = at(2026, 11, 25, 10) + 437;   // up to version 0.2.10
  const pile = new PomodoroPile(memory({ date: '2026-12-25', count: 2, armId: 'a', armTarget: end }), () => end);
  assert.equal(pile.harvest([session(toTarget(end))]), true);
  assert.equal(pile.count, 3);
});

test('a pile that cannot be read starts empty', () => {
  for (const saved of [null, [], 5, { date: 1, count: 'x', armId: {}, armTarget: '9' }]) {
    const { count, armId, armTarget } = new PomodoroPile(memory(saved), () => at(2026, 11, 25));
    assert.deepEqual([count, armId, armTarget], [0, null, null]);
  }
});
