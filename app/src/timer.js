// Time functions, controls and timer face, shared by the desktop app (main.js) and
// the web page (../../index.html). A plain script: modules do not load from file://.
// example usage: paintTimer(Date.now() + 90000)   // null shows the "not set" state

const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MINUTE_STEP = 5;

const $ = (id) => document.getElementById(id);

// localStorage can be blocked, full or hold broken JSON. The page then runs without it.
const store = {
  get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ } },
};

// ---------- time ----------
function pad(n) { return String(n).padStart(2, '0'); }

function splitSeconds(total) {
  return [Math.floor(total / 86400), Math.floor(total / 3600) % 24, Math.floor(total / 60) % 60, total % 60];
}

// Targets are whole seconds. With the ticks right after each full second the count
// then never stalls or skips, and Now plus the countdown gives the target. Numbers
// that a Date cannot hold give null.
function toTarget(ms) {
  return Number.isFinite(ms) && Math.abs(ms) <= 8.64e15 ? Math.floor(ms / 1000) * 1000 : null;
}

function secondsUntil(target, now) { return Math.ceil((target - now) / 1000); }

// The largest units of a duration, from the first that is not zero: 3 gives
// "2d 0h 5m", 2 gives "2d 0h".
function fmtDuration(total, units) {
  const [d, h, m, s] = splitSeconds(total);
  const parts = [`${d}d`, `${h}h`, `${m}m`, `${total < 60 ? s : pad(s)}s`];
  const first = [d, h, m, 1].findIndex((n) => n > 0);
  return parts.slice(first, first + units).join(' ');
}

// Whole days keep the clock time when daylight saving changes; minutes are exact.
function addMinutes(ms, minutes) {
  if (minutes % 1440) return ms + minutes * 60000;
  const d = new Date(ms);
  return d.setDate(d.getDate() + minutes / 1440);
}

function isoDate(ms) {
  const d = new Date(ms);
  const year = d.getFullYear();
  const y = year > 0 ? String(year).padStart(4, '0') : year;
  return `${y}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function fmtDay(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} (${DAYS_EN[d.getDay()]})`;
}

// Seconds appear when they are not zero, or always.
function fmtClock(ms, always = false) {
  const d = new Date(ms);
  const s = d.getSeconds();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}${s || always ? `:${pad(s)}` : ''}`;
}

// Local time as in a link: YYYY-MM-DDTHH:MM with :SS when needed.
function fmtIsoLocal(ms) { return `${isoDate(ms)}T${fmtClock(ms)}`; }

function parseIsoLocal(text) {
  const parts = /^(\d{4,6}-\d\d-\d\d)T(\d\d):([0-5]\d)(?::([0-5]\d))?$/.exec(text);
  if (!parts) return null;
  const [, day, h, min, s = '00'] = parts;
  const [y, m, d] = day.split('-');
  if (Number(y) === 0) return null;
  // The multi-argument Date constructor treats years 0–99 as 1900–1999.
  const date = new Date(0);
  date.setFullYear(y, m - 1, d);
  const ms = date.setHours(h, min, s, 0);
  // Date normalizes both impossible days and times skipped by daylight saving.
  return isoDate(ms) === day && fmtClock(ms, true) === `${h}:${min}:${s}` ? ms : null;
}

// A bookmark of just the default or saved title opens the stored countdown.
// A supplied target belongs to the link, even when it fails to parse.
function parseLink(search, defaultTitle, savedTitle) {
  const query = new URLSearchParams(search);
  const [at, t, title] = ['at', 't', 'title'].map((key) => query.get(key));
  if (at == null && t == null && (!title || title === defaultTitle || title === savedTitle)) return null;
  return { target: at ? parseIsoLocal(at) : toTarget(Number(t || NaN)), title };
}

// ---------- controls ----------
function fillPickers() {
  const fill = (id, end, step) => {
    for (let n = 0; n < end; n += step) $(id)?.append(new Option(pad(n), n));
  };
  fill('hourInput', 24, 1);
  fill('minuteInput', 60, MINUTE_STEP);
  fill('secondInput', 60, 1);   // the web page has none
}

function writeMsToInputs(ms) {
  const d = new Date(ms);
  $('dateInput').value = isoDate(ms);
  $('hourInput').value = d.getHours();
  setMinuteValue(d.getMinutes());
  if ($('secondInput')) $('secondInput').value = d.getSeconds();
}

// Select the given minute, injecting a one-off <option> when the target is off
// the 5-minute grid so the control always reflects the real target.
function setMinuteValue(min) {
  const sel = $('minuteInput');
  sel.querySelector('option[data-extra]')?.remove();
  if (min % MINUTE_STEP !== 0) {
    const opt = new Option(pad(min), min);
    opt.dataset.extra = '1';
    sel.insertBefore(opt, [...sel.options].find((o) => Number(o.value) > min) ?? null);
  }
  sel.value = min;
}

// Keep an unchanged target, including the web page's hidden seconds and the
// exact occurrence of a repeated hour when daylight saving ends.
function pickedMs(current) {
  const day = $('dateInput').value;
  const clock = ['hourInput', 'minuteInput', 'secondInput'].map($).filter(Boolean)
    .map((input) => pad(input.value)).join(':');
  if (current != null && isoDate(current) === day && fmtClock(current, true).startsWith(clock)) return current;
  return parseIsoLocal(`${day}T${clock}`);
}

// Connect the buttons and the title to the state of the page. setTitle gets the
// trimmed text on every keystroke.
function connectControls(getTarget, setTarget, setTitle) {
  $('setBtn').addEventListener('click', () => {
    const ms = pickedMs(getTarget());
    if (ms != null) setTarget(ms);
  });
  $('resetBtn').addEventListener('click', () => setTarget(null));   // the title stays
  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setTarget(addMinutes(getTarget() ?? Date.now(), Number(btn.dataset.preset)));
    });
  });
  $('title').addEventListener('input', () => {
    const text = $('title').textContent.trim();
    if (!text) $('title').textContent = '';   // only an empty title shows the placeholder
    setTitle(text);
  });
  $('title').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); $('title').blur(); }
  });
}

// ---------- timer face ----------
const STATES = {
  unset: { badge: 'NOT SET', html: '<div class="unset-prompt">Pick a target below to start</div>' },
  upcoming: {
    badge: 'UPCOMING',
    html: ['Days', 'Hours', 'Min', 'Sec']
      .map((label) => `<div class="unit"><div class="number"></div><div class="label">${label}</div></div>`).join(''),
  },
  started: { badge: 'STARTED', html: '<div class="elapsed"><div class="number"></div><div class="label">Started ago</div></div>' },
};

function showState(name) {
  const face = $('countdown');
  if (face.dataset.state === name) return;
  face.dataset.state = $('badge').dataset.state = name;
  face.innerHTML = STATES[name].html;
  $('badge').textContent = STATES[name].badge;
}

let lastDay = null;   // of the last call without a target

// Does not touch the title, so typing is never disturbed.
function paintTimer(target, now = Date.now()) {
  const today = isoDate(now);
  const clock = fmtClock(now, true);
  if (target == null) {
    showState('unset');
    $('metaTarget').textContent = 'Not set';
    $('metaNow').textContent = `${fmtDay(now)} ${clock}`;
    // The page stays open for days: pickers that still show the old day move on.
    if (today !== lastDay && $('dateInput').value === lastDay) writeMsToInputs(now);
    lastDay = today;
    return;
  }

  $('metaTarget').textContent = `${fmtDay(target)} ${fmtClock(target)}`;
  $('metaNow').textContent = isoDate(target) === today ? clock : `${fmtDay(now)} ${clock}`;
  const left = secondsUntil(target, now);
  showState(left > 0 ? 'upcoming' : 'started');
  const texts = left > 0 ? splitSeconds(left).map(pad) : [fmtDuration(-left, 3)];
  $('countdown').querySelectorAll('.number').forEach((el, i) => { el.textContent = texts[i]; });
}

// Call fn now and right after every full second, even if one call fails.
function everySecond(fn) {
  setTimeout(everySecond, 1000 - (Date.now() % 1000), fn);
  fn();
}

// ---------- background ----------
// The dots stand still. Moving ones made the GPU process draw the window 60 times a
// second, even while it was hidden in the tray.
function scatterDots() {
  for (let i = 0; i < 40; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    p.style.left = Math.random() * 100 + '%';
    p.style.top = Math.random() * 100 + '%';
    p.style.width = p.style.height = (1 + Math.random() * 2) + 'px';
    $('particles').append(p);
  }
}
