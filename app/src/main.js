const STORAGE_KEY = 'ch-countdown:v2';
const LEGACY_KEY = 'ch-countdown:v1';

// timers: [{ id, title, targetMs|null }]
let timers = [];
let selectedId = null;

// Daily Pomodoro pile — completed 25-min sessions, counted per calendar day.
const POMO_KEY = 'ch-countdown:pomo';
let pomo = { date: '', count: 0, armId: null, armTarget: null };

function uid() {
  return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function selected() {
  return timers.find((t) => t.id === selectedId) || null;
}

function miniRemaining(t) {
  if (t.targetMs == null) return 'not set';
  const diff = t.targetMs - Date.now();
  return diff <= 0 ? 'started' : fmtDuration(Math.floor(diff / 1000), 2);
}

// ---------- persistence ----------
function save() { store.set(STORAGE_KEY, { timers, selectedId }); }

function load() {
  const s = store.get(STORAGE_KEY);
  if (Array.isArray(s?.timers)) {
    timers = s.timers
      .filter((t) => t && typeof t.id === 'string')
      .map((t) => ({
        id: t.id,
        title: typeof t.title === 'string' ? t.title : '',
        targetMs: Number.isFinite(t.targetMs) ? t.targetMs : null,
      }));
    selectedId = s.selectedId;
  }

  // Migrate the old single-timer state.
  const old = timers.length ? null : store.get(LEGACY_KEY);
  if (old) {
    timers = [{
      id: uid(),
      title: typeof old.title === 'string' ? old.title : 'Meeting',
      targetMs: Number.isFinite(old.target) ? old.target : null,
    }];
  }

  if (!timers.length) timers = [{ id: uid(), title: 'Meeting', targetMs: null }];
  if (!selected()) selectedId = timers[0].id;
}

// ---------- daily Pomodoro pile ----------
function loadPomo() {
  const s = store.get(POMO_KEY);
  if (s) {
    pomo = {
      date: typeof s.date === 'string' ? s.date : '',
      count: Number.isFinite(s.count) ? s.count : 0,
      armId: typeof s.armId === 'string' ? s.armId : null,
      armTarget: Number.isFinite(s.armTarget) ? s.armTarget : null,
    };
  }
  ensurePomoToday();
}

function savePomo() { store.set(POMO_KEY, pomo); }

// Roll the pile over at midnight: a new calendar day starts the count fresh.
function ensurePomoToday() {
  const t = isoDate(Date.now());
  if (pomo.date !== t) { pomo.date = t; pomo.count = 0; savePomo(); }
}

function isPomodoroTimer(t) {
  return !!t && t.title.trim().toLowerCase() === 'pomodoro';
}

// Watch one timer's exact target; when it lands, a 🍅 joins today's pile.
function armPomodoro(id, target) {
  pomo.armId = id;
  pomo.armTarget = target;
  savePomo();
}

// Called each tick. Grows a 🍅 when the armed Pomodoro finishes; disarms quietly
// if the watched timer was retargeted, renamed out of Pomodoro, or removed.
function harvestPomodoro() {
  if (pomo.armId == null) return false;
  const t = timers.find((x) => x.id === pomo.armId);
  if (!t || t.targetMs !== pomo.armTarget || !isPomodoroTimer(t)) {
    pomo.armId = null; pomo.armTarget = null; savePomo();
    return false;
  }
  if (Date.now() < pomo.armTarget) return false;
  ensurePomoToday();
  pomo.count += 1;
  pomo.armId = null; pomo.armTarget = null;
  savePomo();
  return true;
}

const POMO_MAX_GLYPHS = 5;   // keep the shelf on one row; show "+N" beyond it

// The pile shows only for a timer literally titled "Pomodoro". justGrew pops the
// newest 🍅. A signature guard skips redundant re-renders on the 1 Hz tick.
function renderPomoPile(justGrew) {
  const shelf = $('pomoShelf');
  const pile = $('pomoPile');
  if (!shelf || !pile) return;
  ensurePomoToday();
  const show = isPomodoroTimer(selected());
  shelf.hidden = !show;
  if (!show) { pile.dataset.sig = ''; return; }

  const sig = `${pomo.date}:${pomo.count}`;
  if (!justGrew && pile.dataset.sig === sig) return;
  pile.dataset.sig = sig;
  shelf.setAttribute('aria-label', `${pomo.count} completed Pomodoros today`);

  const n = Math.min(pomo.count, POMO_MAX_GLYPHS);
  let html = '';
  for (let i = 0; i < n; i++) {
    const pop = justGrew && i === n - 1 ? ' pop' : '';
    html += `<button class="pomo-t${pop}" type="button" title="Remove one completed session" aria-label="Remove one completed Pomodoro">🍅</button>`;
  }
  if (pomo.count > POMO_MAX_GLYPHS) {
    html += `<span class="pomo-more">+${pomo.count - POMO_MAX_GLYPHS}</span>`;
  }
  pile.innerHTML = html;
}

// ---------- sidebar ----------
function renderSidebar() {
  $('timerList').innerHTML = timers.map((t) => {
    const expired = t.targetMs != null && t.targetMs - Date.now() <= 0;
    const cls = `timer-item${t.id === selectedId ? ' active' : ''}${expired ? ' expired' : ''}`;
    return `
    <li class="${cls}" data-id="${t.id}">
      <span class="ti-title">${escapeHtml(t.title || 'Untitled')}</span>
      <span class="ti-rem" data-rem>${miniRemaining(t)}</span>
      <button class="ti-del" type="button" title="Remove" aria-label="Remove timer">×</button>
    </li>`;
  }).join('');
}

function updateSidebarTimes() {
  for (const li of $('timerList').children) {
    const t = timers.find((x) => x.id === li.dataset.id);
    if (!t) continue;
    const rem = li.querySelector('[data-rem]');
    if (rem) rem.textContent = miniRemaining(t);
    li.classList.toggle('expired', t.targetMs != null && t.targetMs - Date.now() <= 0);
  }
}

// ---------- arrival notification (desktop / Tauri only) ----------
// Notify once when a timer's target passes while the app is running. Only
// targets first observed in the future can fire, so timers that are already
// expired at launch (or set directly into the past) stay silent.
let pendingArrivals = new Set();

function notifyArrivals() {
  const next = new Set();
  const now = Date.now();
  for (const t of timers) {
    if (t.targetMs == null) continue;
    const key = `${t.id}:${t.targetMs}`;
    if (t.targetMs > now) next.add(key);
    else if (pendingArrivals.has(key)) sendArrivalNotification(t);
  }
  pendingArrivals = next;
}

function sendArrivalNotification(t) {
  const api = window.__TAURI__ && window.__TAURI__.notification;
  if (!api) return;
  Promise.resolve(api.isPermissionGranted())
    .then((ok) => ok || api.requestPermission().then((p) => p === 'granted'))
    .then((ok) => {
      if (ok) api.sendNotification({ title: t.title || 'Countdown', body: 'Time\'s up!' });
    })
    .catch(() => { /* ignore */ });
}

function tick() {
  const grew = harvestPomodoro();
  notifyArrivals();
  paintTimer(selected().targetMs);
  renderPomoPile(grew);
  updateSidebarTimes();
}

// ---------- timer actions ----------
function selectTimer(id) {
  selectedId = id;
  const sel = selected();
  if (!sel) return;
  $('title').textContent = sel.title || '';
  writeMsToInputs(sel.targetMs ?? Date.now());
  save();
  paintTimer(sel.targetMs);
  renderSidebar();
  renderPomoPile(false);
}

// Keep full precision so a preset adds its exact delta (e.g. +5 min off "now"
// stays a full 5:00 instead of losing the current seconds).
function setTarget(ms) {
  selected().targetMs = ms;
  writeMsToInputs(ms ?? Date.now());
  save();
  paintTimer(ms);
  renderSidebar();
}

function setTitle(text) {
  selected().title = text;
  save();
  renderSidebar();
  renderPomoPile(false);   // typing "Pomodoro" reveals the pile; editing it away hides it
}

function addTimer() {
  const t = { id: uid(), title: `Timer ${timers.length + 1}`, targetMs: null };
  timers.push(t);
  selectTimer(t.id);
}

function deleteTimer(id) {
  const i = timers.findIndex((t) => t.id === id);
  if (i < 0) return;
  timers.splice(i, 1);
  if (!timers.length) timers.push({ id: uid(), title: 'Meeting', targetMs: null });
  if (selectedId === id) selectedId = timers[Math.min(i, timers.length - 1)].id;
  const sel = selected();
  $('title').textContent = sel.title || '';
  writeMsToInputs(sel.targetMs ?? Date.now());
  save();
  paintTimer(sel.targetMs);
  renderSidebar();
  renderPomoPile(false);
}

// ---------- event wiring ----------
connectControls(() => selected().targetMs, setTarget, setTitle);

$('pomodoroBtn').addEventListener('click', () => {
  const sel = selected();
  if (!sel) return;
  // The 🍅 button enters Pomodoro mode: name the timer so the daily pile shows,
  // run a 25-minute session, and watch its target to grow a 🍅 when it lands.
  if (!isPomodoroTimer(sel)) {
    sel.title = 'Pomodoro';
    $('title').textContent = 'Pomodoro';
  }
  const target = Date.now() + 25 * 60000;
  setTarget(target);
  armPomodoro(sel.id, target);
  renderPomoPile(false);
});

// Click a 🍅 to drop it from today's pile — a quick fade, then the count falls.
$('pomoPile').addEventListener('click', (e) => {
  const t = e.target.closest('.pomo-t');
  if (!t || t.classList.contains('leaving')) return;
  t.classList.add('leaving');
  setTimeout(() => {
    if (pomo.count > 0) pomo.count -= 1;
    savePomo();
    renderPomoPile(false);
  }, 200);
});

$('addTimer').addEventListener('click', addTimer);

$('timerList').addEventListener('click', (e) => {
  const li = e.target.closest('.timer-item');
  if (!li) return;
  if (e.target.closest('.ti-del')) deleteTimer(li.dataset.id);
  else selectTimer(li.dataset.id);
});

// Sidebar drawer toggle — closed by default, remembers your choice.
const SIDEBAR_KEY = 'ch-countdown:sidebar';
function setSidebar(open) {
  document.body.classList.toggle('sidebar-open', open);
  const btn = $('sidebarToggle');
  btn.textContent = open ? '✕' : '☰';
  btn.title = open ? 'Close timer list' : 'Timers';
  store.set(SIDEBAR_KEY, open ? 1 : 0);
}
$('sidebarToggle').addEventListener('click', () => {
  setSidebar(!document.body.classList.contains('sidebar-open'));
});

// Desktop (Tauri): open the credit link in the system browser. A plain browser
// has no window.__TAURI__, so it falls through to the normal <a target="_blank">.
const creditLink = document.querySelector('.credit a');
if (creditLink && window.__TAURI__ && window.__TAURI__.opener) {
  creditLink.addEventListener('click', (e) => {
    e.preventDefault();
    window.__TAURI__.opener.openUrl(creditLink.href);
  });
}

// ---------- auto-update (desktop / Tauri only) ----------
function flashCheckLabel(text) {
  const btn = $('checkUpdates');
  if (!btn) return;
  if (!btn.dataset.orig) btn.dataset.orig = btn.textContent;
  btn.textContent = text;
  clearTimeout(flashCheckLabel._t);
  flashCheckLabel._t = setTimeout(() => { btn.textContent = btn.dataset.orig; }, 2500);
}

function showUpdate(update) {
  $('updateMsg').textContent = `Update ${update.version} available`;
  $('updateBanner').hidden = false;
  $('updateInstall').onclick = async () => {
    const b = $('updateInstall');
    b.disabled = true;
    b.textContent = 'Installing…';
    try {
      await update.downloadAndInstall();   // the installer closes and reopens the app
    } catch (e) {
      $('updateMsg').textContent = 'Update failed — try again later';
      b.disabled = false;
      b.textContent = 'Install & restart';
    }
  };
}

async function checkForUpdates(manual) {
  const api = window.__TAURI__ && window.__TAURI__.updater;
  if (!api) return;
  if (manual) flashCheckLabel('Checking…');
  try {
    const update = await api.check();
    if (update) showUpdate(update);
    else if (manual) flashCheckLabel('You’re up to date');
  } catch (e) {
    if (manual) flashCheckLabel('Check failed');
  }
}

(function initUpdates() {
  const btn = $('checkUpdates');
  if (!btn) return;
  if (window.__TAURI__ && window.__TAURI__.updater) {
    btn.addEventListener('click', () => checkForUpdates(true));
    checkForUpdates(false);   // silent check on startup
    // The widget tends to stay open for days — re-check daily so updates land.
    setInterval(() => checkForUpdates(false), 24 * 60 * 60 * 1000);
  } else {
    btn.hidden = true;        // plain browser (web build): no updater
  }
})();

// ---------- start with Windows (desktop / Tauri only) ----------
// Backed by Rust commands so the tray menu's check item and this checkbox
// stay in sync whichever side toggles; the row stays hidden in the web build.
(async function initAutostart() {
  const row = $('autostartRow');
  const core = window.__TAURI__ && window.__TAURI__.core;
  if (!row || !core) return;
  const box = $('autostartToggle');
  try { box.checked = !!(await core.invoke('is_autostart_enabled')); } catch (e) { return; }
  row.hidden = false;
  box.addEventListener('change', async () => {
    try {
      // The command returns what Windows actually recorded.
      box.checked = !!(await core.invoke('set_autostart_cmd', { enable: box.checked }));
    } catch (e) {
      box.checked = !box.checked;
    }
  });
  // Toggled from the tray menu.
  window.__TAURI__.event.listen('autostart-changed', (e) => { box.checked = !!e.payload; });
})();

// ---------- init ----------
fillPickers();
scatterDots();
load();
loadPomo();
const initSel = selected();
$('title').textContent = initSel.title || '';
writeMsToInputs(initSel.targetMs ?? Date.now());
renderSidebar();

setSidebar(store.get(SIDEBAR_KEY) === 1);

everySecond(tick);

// ---- Custom titlebar (frameless Tauri window) -------------------------
(() => {
  const bar = document.getElementById('titlebar');
  if (!bar) return;
  if (!window.__TAURI__?.window) {
    document.body.classList.add('no-titlebar'); // 웹으로 열면 숨김
    return;
  }
  const appWindow = window.__TAURI__.window.getCurrentWindow();
  document.getElementById('winMinBtn').addEventListener('click', () => appWindow.minimize());
  document.getElementById('winCloseBtn').addEventListener('click', () => appWindow.close());

  // 📌 always-on-top pin — remembered across launches.
  const PIN_KEY = 'ch-countdown:pin';
  const pinBtn = document.getElementById('winPinBtn');
  function applyPin(on) {
    pinBtn.classList.toggle('on', on);
    pinBtn.setAttribute('aria-pressed', String(on));
    pinBtn.title = on ? 'Unpin from top' : 'Keep on top';
    appWindow.setAlwaysOnTop(on);
    store.set(PIN_KEY, on ? 1 : 0);
  }
  pinBtn.addEventListener('click', () => applyPin(!pinBtn.classList.contains('on')));
  if (store.get(PIN_KEY) === 1) applyPin(true);
})();
