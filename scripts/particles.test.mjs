// Run the desktop background with a controllable window and clock.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../app/src/particles.js', import.meta.url), 'utf8');

function widget(shown = true, minimized = false) {
  const dots = [], intervals = new Set();
  let now = 0, visibility;
  const document = {
    hidden: false,
    createElement: () => ({ style: {} }),
    getElementById: () => ({ append: el => dots.push(el) }),
    addEventListener(name, fn) { this[name] = fn; },
  };
  const reduced = { matches: false, addEventListener(name, fn) { this[name] = fn; } };
  const api = {
    window: { getCurrentWindow: () => ({ isVisible: () => shown, isMinimized: () => minimized }) },
    event: { listen(name, fn) { assert.equal(name, 'widget-visibility'); visibility = fn; } },
  };
  const ready = runInNewContext(source, {
    window: { __TAURI__: api }, document, matchMedia: () => reduced,
    performance: { now: () => now }, Math: { min: Math.min, random: () => 0.5 },
    setInterval(fn, delay) {
      assert.ok(delay >= 50);
      const handle = { fn };
      intervals.add(handle);
      return handle;
    },
    clearInterval: handle => intervals.delete(handle),
  });
  return {
    ready, dots, intervals,
    show(value) { visibility({ payload: value }); },
    hidePage(value) { document.hidden = value; document.visibilitychange(); },
    reduce(value) { reduced.matches = value; reduced.change(); },
    advance(ms) { now += ms; for (const { fn } of intervals) fn(); },
  };
}

test('drift pauses in the tray and resumes once without jumping ahead', async () => {
  const w = widget();
  await w.ready;
  assert.equal(w.dots.length, 40);
  assert.equal(w.intervals.size, 1);
  const dot = w.dots[0].style;
  const y = () => parseFloat(dot.transform.split('(')[1]);
  const start = y();
  w.advance(50);
  assert.ok(y() < start);
  w.show(false);
  const paused = y();
  w.advance(60_000);
  assert.equal(w.intervals.size, 0);
  assert.equal(y(), paused);
  for (let i = 0; i < 10; i++) w.show(true);
  assert.equal(w.intervals.size, 1);
  w.advance(50);
  assert.ok(Math.abs((paused - y()) - (start - paused)) < 1e-6);
  assert.equal(w.dots.length, 40);
});

test('native and page visibility and reduced motion gate the same clock', async () => {
  for (const w of [widget(false), widget(true, true)]) {
    await w.ready;
    assert.equal(w.intervals.size, 0);
    w.hidePage(true);
    w.show(true);
    assert.equal(w.intervals.size, 0);
    w.hidePage(false);
    assert.equal(w.intervals.size, 1);
    w.reduce(true);
    assert.equal(w.intervals.size, 0);
    w.show(false);
    w.reduce(false);
    assert.equal(w.intervals.size, 0);
    w.show(true);
    assert.equal(w.intervals.size, 1);
  }
});

test('a tray event wins over a stale startup query', async () => {
  for (const shown of [true, false]) {
    let resolve;
    const w = widget(new Promise(done => { resolve = done; }));
    await new Promise(setImmediate);
    w.show(shown);
    resolve(!shown);
    await w.ready;
    assert.equal(w.intervals.size, Number(shown));
  }
});
