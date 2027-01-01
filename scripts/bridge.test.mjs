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

function desktop() {
  let now = start, pending, tick, edit, latest;
  const saved = new Map([['ch-countdown:v2', {
    selectedId: 'a', timers: [{ id: 'a', title: 'Lunch', targetMs: null }],
  }]]);
  const arrivals = [];
  const element = () => ({
    classList: { add() {}, toggle() {} }, dataset: {}, setAttribute() {}, addEventListener() {},
    querySelector: element,
  });
  const fields = { timerList: { ...element(), children: Array.from({ length: 8 }, element) } };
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
  runInNewContext(['pomodoro.js', 'bridge.js', 'main.js'].map(source).join('\n'), {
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
    arrivals, saved, edit, reply,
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
  await app.send({ op: 'reset', timerId: 'a' }, 'conflict');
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
