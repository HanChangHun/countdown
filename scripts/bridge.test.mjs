// Drive the desktop's own actions and notification clock. Only the native
// exchange, storage and the view are simulated. No running app is contacted.
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = file => readFileSync(new URL('../app/src/' + file, import.meta.url), 'utf8');
const helpers = runInNewContext(source('timer.js') + '\n({isoDate, toTarget, addMinutes, secondsUntil, fmtDuration})');
const id = 'b'.repeat(32);
const start = new Date(2027, 0, 1, 12).getTime();

function desktop(initial) {
  let now = start, pending, tick, edit, latest;
  const saved = new Map([['ch-countdown:v2', initial ?? {
    selectedId: 'a', timers: [{ id: 'a', title: 'Lunch', targetMs: null }],
  }]]);
  const arrivals = [];
  const element = () => ({
    classList: { add() {}, toggle() {} }, dataset: {}, setAttribute() {},
    addEventListener(type, listener) { this[type] = listener; },
    querySelector: element,
  });
  const list = () => ({ ...element(), children: Array.from({ length: 8 }, element) });
  const fields = { timerList: list(), extraTimers: list() };
  function invoke(name, args) {
    if (name === 'is_autostart_enabled') return Promise.reject();
    assert.equal(name, 'countdown_exchange');
    return new Promise((resolve, reject) => {
      const payload = structuredClone(args);
      if (payload.snapshot) latest = payload.snapshot;
      pending = { resolve, reject, payload };
    });
  }
  const notification = { isPermissionGranted: () => true, sendNotification: m => arrivals.push(m.title) };
  runInNewContext(['pomodoro.js', 'bridge.js', 'sharing.js', 'main.js'].map(source).join('\n'), {
    ...helpers, crypto: webcrypto, Date: { now: () => now }, setTimeout: fn => queueMicrotask(fn),
    store: saved, document: { body: element() }, $: key => fields[key] ??= element(),
    window: { __TAURI__: { core: { invoke }, notification } },
    fillPickers() {}, paintTimer() {}, writeMsToInputs() {},
    everySecond(fn) { tick = fn; tick(); }, connectControls(_, set, rename) { edit = rename; },
  });
  async function reply(value) {
    if (value instanceof Error) pending.reject(value);
    else pending.resolve(value);
    await new Promise(setImmediate);
    return pending.payload;
  }
  return {
    arrivals, saved, edit, reply, fields,
    get state() { return latest; },
    async advance(ms) { now += ms; tick(); return reply(null); },
    async send(action, error = null) {
      const request = { id, revision: latest.revision, expiresAt: now + 5000, ...action };
      const payload = await reply({ id, request });
      assert.deepEqual(payload.ack, { id, error });
      assert.ok(payload.snapshot);
      return payload;
    },
  };
}

test('heartbeat retains the revision. Restart and edits invalidate outstanding commands', async () => {
  const app = desktop();
  const original = app.state;
  assert.match(original.revision, /^[a-f0-9]{32}$/);
  assert.notEqual(desktop().state.revision, original.revision);
  assert.equal((await app.advance(0)).snapshot, null);
  assert.equal((await app.advance(3999)).snapshot, null);
  assert.deepEqual((await app.advance(1)).snapshot, original);
  app.edit('A local edit');
  await app.send({ op: 'reset', timerId: 'a' }, 'conflict');
  assert.notEqual(app.state.revision, original.revision);
  assert.equal(app.state.timers[0].title, 'A local edit');
  const fresh = app.state;
  await app.send({ op: 'shift', timerId: 'a', minutes: 5, expiresAt: start }, 'expired');
  await app.send({ op: 'shift', timerId: 'a', minutes: 3 }, 'invalid');
  await app.send({ op: 'add', targetMs: null, title: 'x'.repeat(121) }, 'invalid');
  await app.send({ op: 'set', timerId: 'a', targetMs: 8.65e15, title: '' }, 'invalid');
  await app.send({ op: 'reset', timerId: 'a', expiresAt: start + 50000 }, 'invalid');
  assert.deepEqual((await app.reply({ id, request: null })).ack, { id, error: 'invalid' });
  assert.deepEqual(app.state, fresh);
});

test('commands reuse selection, seconds, persistence and notifications even after a failed acknowledgement', async () => {
  const app = desktop();
  const added = await app.send({ op: 'add', title: ' Meeting ', targetMs: start + 1234 });
  const timerId = app.state.selectedId;
  assert.equal(app.state.timers[1].targetMs, start + 1000);
  assert.deepEqual(await app.reply(new Error('temporarily locked')), added);
  assert.equal(app.state.timers.length, 2);
  await app.send({ op: 'reset', timerId: 'a' });
  assert.equal(app.state.selectedId, timerId);
  await app.send({ op: 'select', timerId: 'a' });
  await app.send({ op: 'shift', timerId: 'a', minutes: 5 });
  assert.equal(app.state.timers[0].targetMs, start + 300000);
  await app.send({ op: 'shift', timerId: 'a', minutes: -5 });
  assert.equal(app.state.timers[0].targetMs, start);
  await app.advance(1000);
  assert.deepEqual(app.arrivals, ['Meeting']);
  await app.send({ op: 'set', timerId: 'a', title: 'Next', targetMs: null });
  assert.equal(app.state.timers[0].targetMs, null);
  await app.send({ op: 'delete', timerId });
  assert.equal(app.state.timers.length, 1);
  assert.deepEqual(structuredClone(app.saved.get('ch-countdown:v2').timers), app.state.timers);
  await app.send({ op: 'delete', timerId: 'a' });
  assert.equal(app.state.timers.length, 1);
  assert.notEqual(app.state.selectedId, 'a');
});

test('the original Pomodoro pile grows once and can be decremented', async () => {
  const app = desktop();
  await app.send({ op: 'pomodoro', timerId: 'a' });
  const armed = app.state;
  assert.deepEqual(armed.timers[0], { id: 'a', title: 'Pomodoro', targetMs: start + 1500000 });
  await app.advance(1500000);
  assert.equal(app.state.pomodoroCount, 1);
  assert.notEqual(app.state.revision, armed.revision);
  await app.advance(1000);
  assert.equal(app.state.pomodoroCount, 1);
  await app.send({ op: 'removePomodoro' });
  assert.equal(app.state.pomodoroCount, 0);
  await app.send({ op: 'removePomodoro' }, 'conflict');
  await app.send({ op: 'reset', timerId: 'a' });
  assert.equal(app.state.timers[0].targetMs, null);
});

test('sharing, editing, unsharing and re-sharing retain the local timer while retiring old IDs', async () => {
  const app = desktop();
  assert.equal(app.state.syncVersion, 1);
  assert.deepEqual(app.state.removed, []);
  await app.send({ op: 'scope', timerId: 'a', shared: 1 }, 'invalid');
  await app.send({ op: 'add', title: '', targetMs: null, shared: null }, 'invalid');
  await app.send({ op: 'scope', timerId: 'a', shared: true });
  const { syncId, stamp } = app.state.timers[0];
  assert.match(syncId, /^[a-f0-9]{32}$/);
  assert.equal(stamp, start);
  await app.send({ op: 'scope', timerId: 'a', shared: true });
  assert.equal(app.state.timers[0].syncId, syncId);
  await app.send({ op: 'add', title: 'Break', targetMs: null, shared: true });
  const second = app.state.timers[1];
  assert.notEqual(second.syncId, syncId);
  for (const [i, action] of [
    { op: 'shift', minutes: 5 }, { op: 'set', title: 'Work', targetMs: start },
    { op: 'pomodoro' }, { op: 'reset' },
  ].entries()) {
    await app.send({ ...action, timerId: 'a' });
    assert.equal(app.state.selectedId, second.id);
    assert.deepEqual(app.state.timers[1], second);
    assert.equal(app.state.timers[0].stamp, stamp + i + 1);
  }
  await app.send({ op: 'scope', timerId: 'a', shared: false });
  const local = { id: 'a', title: 'Pomodoro', targetMs: null };
  assert.deepEqual(app.state.timers[0], local);
  assert.deepEqual(app.state.removed, [{ syncId, stamp: stamp + 5 }]);
  await app.send({ op: 'scope', timerId: 'a', shared: true });
  assert.notEqual(app.state.timers[0].syncId, syncId);
  await app.send({ op: 'delete', timerId: second.id });
  assert.deepEqual(app.state.removed[1], { syncId: second.syncId, stamp: second.stamp + 1 });
});

test('merge compares Unicode values, preserves incoming stamps and cannot resurrect a retired ID', async () => {
  let app = desktop();
  const local = app.state.timers[0];
  const record = { syncId: id, title: '\uE000', targetMs: start, stamp: 12 };
  const merge = changes => app.send({ op: 'merge', record: { ...record, ...changes } });
  await merge({});
  const remoteId = app.state.timers[1].id;
  assert.notEqual(remoteId, 'a');
  assert.equal(app.state.selectedId, 'a');
  await merge({ title: '🍉', targetMs: null });
  await merge({ title: '🍉', targetMs: -390 });
  await merge({ title: '🍉', targetMs: null });
  await merge({ title: '\uFFFF', targetMs: start });
  await merge({ title: '🍎', stamp: 11 });
  assert.deepEqual(app.state.timers[1], { ...record, id: remoteId, title: '🍉', targetMs: -390 });
  const restart = () => desktop(structuredClone(app.saved.get('ch-countdown:v2')));
  app = restart();
  assert.equal(app.state.timers[1].targetMs, -390);
  await merge({ stamp: 13 });
  assert.deepEqual(app.state.timers[1], { ...record, id: remoteId, stamp: 13 });
  await app.send({ op: 'merge', record: { syncId: id, stamp: 7, deleted: true } });
  app = restart();
  await merge({ stamp: 999 });
  await app.send({ op: 'merge', record: { syncId: id, stamp: 5, deleted: true } });
  assert.deepEqual(app.state.removed, [{ syncId: id, stamp: 7 }]);
  assert.deepEqual(app.state.timers, [local]);
  assert.equal(app.state.selectedId, 'a');
});

test('malformed merges fail without touching any local timer', async () => {
  const app = desktop(), original = app.state;
  const base = { syncId: id, stamp: 1, title: 'Shared', targetMs: null };
  for (const record of [
    null, {}, { ...base, id: 'a' }, { ...base, syncId: 'a' }, { ...base, syncId: id.toUpperCase() },
    { ...base, stamp: 0 }, { ...base, stamp: Number.MAX_SAFE_INTEGER + 1 }, { ...base, stamp: 1.5 },
    { ...base, title: '🍉'.repeat(121) }, { ...base, title: '\uD800' }, { ...base, title: '\n' },
    { ...base, targetMs: 8.65e15 }, { ...base, targetMs: '1' }, { ...base, targetMs: undefined },
    { ...base, deleted: true }, { syncId: id, stamp: 1, deleted: false }, { syncId: id, deleted: true },
  ]) {
    await app.send({ op: 'merge', record }, 'invalid');
    assert.deepEqual(app.state, original);
  }
});

test('closing the main card promotes another, then hides all without deleting or sharing visibility', async () => {
  const app = desktop({
    selectedId: 'a', openIds: ['a', 'b'],
    timers: [{ id: 'a', title: 'Local', targetMs: null }, { id: 'b', title: 'Other', targetMs: start + 1000 }],
  });
  const timers = app.state.timers;
  assert.equal(app.fields.extraTimers.hidden, false);
  app.fields.focusClose.click();
  await app.advance(0);
  assert.equal(app.state.selectedId, 'b');
  assert.equal(app.fields.extraTimers.hidden, true);
  app.fields.focusClose.click();
  await app.advance(1000);
  assert.deepEqual(app.arrivals, ['Other']);
  assert.deepEqual(app.state.timers, timers);
  assert.equal('openIds' in app.state, false);
  const restarted = desktop(structuredClone(app.saved.get('ch-countdown:v2')));
  assert.equal(restarted.fields.primaryTimer.hidden, true);
  assert.equal(restarted.fields.emptyTimers.hidden, false);
  await restarted.send({ op: 'select', timerId: 'a' });
  assert.equal(restarted.fields.primaryTimer.hidden, false);
});
