const STORAGE_KEY = 'ch-countdown:v2';
const LEGACY_KEY = 'ch-countdown:v1';   // the single timer of the first versions
const SIDEBAR_KEY = 'ch-countdown:sidebar';
const PIN_KEY = 'ch-countdown:pin';

// Empty in a plain browser, where the page also runs for layout checks.
const tauri = window.__TAURI__ ?? {};

// timers: [{ id, title, targetMs|null }], never empty; selectedId is one of them.
let timers = [];
let selectedId = null;
const pomo = new PomodoroPile(store);

function newTimer(title, targetMs = null) {
  const id = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  return { id, title, targetMs };
}

function selected() { return timers.find((t) => t.id === selectedId); }

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

// ---------- persistence ----------
let bridgeChanged;
function save() {
  store.set(STORAGE_KEY, { timers, selectedId });
  bridgeChanged?.();
}

function load() {
  const s = store.get(STORAGE_KEY);
  if (Array.isArray(s?.timers)) {
    timers = s.timers.filter((t) => typeof t?.id === 'string').map((t) => ({
      id: t.id,
      title: typeof t.title === 'string' ? t.title : '',
      targetMs: toTarget(t.targetMs),
    }));
  }
  if (!timers.length) {
    const old = store.get(LEGACY_KEY);
    timers = [newTimer(typeof old?.title === 'string' ? old.title : 'Meeting', toTarget(old?.target))];
  }
  selectedId = (timers.find((t) => t.id === s?.selectedId) ?? timers[0]).id;
  const now = Date.now();
  for (const timer of timers) watchArrival(timer, now);
}

// ---------- daily Pomodoro pile ----------
const POMO_MAX_GLYPHS = 5;   // keep the shelf on one row; show "+N" beyond it

// The pile shows only for a timer literally titled "Pomodoro". justGrew pops the
// newest 🍅. A signature guard skips redundant re-renders on the 1 Hz tick.
function renderPomoPile(justGrew = false) {
  const shelf = $('pomoShelf');
  const pile = $('pomoPile');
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
function miniRemaining(t, now) {
  if (t.targetMs == null) return 'not set';
  const left = secondsUntil(t.targetMs, now);
  return left > 0 ? fmtDuration(left, 2) : 'started';
}

function renderSidebar(now = Date.now()) {
  $('timerList').innerHTML = timers.map((t) => `
    <li class="timer-item${t.id === selectedId ? ' active' : ''}" data-id="${escapeHtml(t.id)}">
      <span class="ti-title">${escapeHtml(t.title || 'Untitled')}</span>
      <span class="ti-rem"></span>
      <button class="ti-del" type="button" title="Remove" aria-label="Remove timer">×</button>
    </li>`).join('');
  updateSidebarTimes(now);
}

function updateSidebarTimes(now) {
  timers.forEach((t, i) => {
    const li = $('timerList').children[i];
    const text = miniRemaining(t, now);
    li.querySelector('.ti-rem').textContent = text;
    li.classList.toggle('expired', text === 'started');
  });
}

// ---------- arrival notification (desktop / Tauri only) ----------
// Arm on load and on Set, even if the target will pass before the next tick.
// A reset or a target already in the past stays silent. Removed timers can go
// out of scope without leaving an entry behind.
const pendingArrivals = new WeakSet();

function watchArrival(timer, now) {
  if (timer.targetMs != null && timer.targetMs > now) pendingArrivals.add(timer);
  else pendingArrivals.delete(timer);
}

function notifyArrivals(now) {
  for (const timer of timers) {
    if (timer.targetMs != null && timer.targetMs <= now && pendingArrivals.delete(timer)) {
      sendArrivalNotification(timer);
    }
  }
}

async function sendArrivalNotification(t) {
  const api = tauri.notification;
  if (!api) return;
  try {
    const ok = await api.isPermissionGranted() || await api.requestPermission() === 'granted';
    if (ok) api.sendNotification({ title: t.title || 'Countdown', body: 'Time\'s up!' });
  } catch { /* ignore */ }
}

function tick() {
  const now = Date.now();
  const before = pomo.count;
  const grew = pomo.harvest(timers, now);
  if (before !== pomo.count) bridgeChanged?.();
  notifyArrivals(now);
  paintTimer(selected().targetMs, now);
  renderPomoPile(grew);
  updateSidebarTimes(now);
}

// ---------- timer actions ----------
// Each action changes the state and ends with saveAndShow().
function saveAndShow() { save(); show(); }

function show() {
  const { title, targetMs } = selected();
  const now = Date.now();
  $('title').textContent = title;
  writeMsToInputs(targetMs ?? now);
  paintTimer(targetMs, now);
  renderSidebar(now);
  renderPomoPile();
}

function selectTimer(id) { selectedId = id; saveAndShow(); }

function setTarget(ms) {
  const timer = selected();
  timer.targetMs = toTarget(ms);
  watchArrival(timer, Date.now());
  saveAndShow();
}

// Without show(): the title and the pickers can be in the middle of an edit.
function setTitle(text) {
  selected().title = text;
  save();
  renderSidebar();
  renderPomoPile();   // typing "Pomodoro" reveals the pile; editing it away hides it
}

function deleteTimer(id) {
  const i = timers.findIndex((t) => t.id === id);
  timers = timers.filter((t) => t.id !== id);
  if (!timers.length) timers = [newTimer('Meeting')];
  if (id === selectedId) selectedId = timers[Math.min(i, timers.length - 1)].id;
  saveAndShow();
}

// The 🍅 button enters Pomodoro mode: name the timer so the daily pile shows,
// run a 25-minute session, and watch its target to grow a 🍅 when it lands.
function startPomodoro() {
  const sel = selected();
  if (!isPomodoroTimer(sel)) sel.title = 'Pomodoro';
  setTarget(Date.now() + 25 * 60000);
  pomo.arm(sel);
}

function removePomodoro(date) {
  pomo.remove(date);
  renderPomoPile();
  bridgeChanged?.();
}

function addTimer(title, targetMs = null) {
  const timer = newTimer(title, toTarget(targetMs));
  watchArrival(timer, Date.now());
  timers.push(timer);
  selectTimer(timer.id);
}

function applyTimerRequest({ op, timerId, title, targetMs, minutes }) {
  if (op === 'set' || op === 'add') {
    if (typeof title !== 'string' || [...title].length > 120 || /\p{Cc}/u.test(title)) return 'invalid';
    if (targetMs !== null && (!Number.isSafeInteger(targetMs) || toTarget(targetMs) == null)) return 'invalid';
    title = title.trim();
  }
  if (op === 'select' || op === 'delete') {
    if (!timers.some(t => t.id === timerId)) return 'conflict';
  } else if (op !== 'add' && op !== 'removePomodoro' && timerId !== selectedId) {
    return 'conflict';
  }
  switch (op) {
    case 'select': selectTimer(timerId); break;
    case 'delete': deleteTimer(timerId); break;
    case 'add': addTimer(title, targetMs); break;
    case 'set':
      selected().title = title;
      setTarget(targetMs);
      break;
    case 'reset': setTarget(null); break;
    case 'shift': {
      if (minutes !== 5 && minutes !== -5) return 'invalid';
      const target = addMinutes(selected().targetMs ?? Date.now(), minutes);
      if (toTarget(target) == null) return 'invalid';
      setTarget(target);
      break;
    }
    case 'pomodoro': startPomodoro(); break;
    case 'removePomodoro':
      if (!pomo.count) return 'conflict';
      removePomodoro();
      break;
    default: return 'invalid';
  }
  return null;
}

// ---------- event wiring ----------
connectControls(() => selected().targetMs, setTarget, setTitle);
$('pomodoroBtn').addEventListener('click', startPomodoro);

// Click a 🍅 to drop it from today's pile — a quick fade, then the count falls.
$('pomoPile').addEventListener('click', (e) => {
  const t = e.target.closest('.pomo-t');
  if (!t || t.classList.contains('leaving')) return;
  t.classList.add('leaving');
  const date = pomo.date;
  setTimeout(() => removePomodoro(date), 200);
});

$('addTimer').addEventListener('click', () => addTimer(`Timer ${timers.length + 1}`));

$('timerList').addEventListener('click', (e) => {
  const li = e.target.closest('.timer-item');
  if (!li) return;
  if (e.target.closest('.ti-del')) deleteTimer(li.dataset.id);
  else selectTimer(li.dataset.id);
});

// Sidebar drawer toggle — closed by default, remembers your choice.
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

// ---------- auto-update (desktop / Tauri only) ----------
function flashCheckLabel(text) {
  const btn = $('checkUpdates');
  btn.dataset.orig ??= btn.textContent;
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
    $('updateDismiss').hidden = true;   // nothing stops the installation now
    try {
      await update.downloadAndInstall();   // the installer closes and reopens the app
    } catch (e) {
      $('updateMsg').textContent = 'Update failed — try again later';
      b.disabled = false;
      b.textContent = 'Install & restart';
      $('updateDismiss').hidden = false;
    }
  };
}

async function checkForUpdates(manual) {
  if (manual) flashCheckLabel('Checking…');
  try {
    const update = await tauri.updater.check();
    if (update) showUpdate(update);
    else if (manual) flashCheckLabel('You’re up to date');
  } catch (e) {
    if (manual) flashCheckLabel('Check failed');
  }
}

$('checkUpdates').hidden = !tauri.updater;   // plain browser: no updater
if (tauri.updater) {
  $('checkUpdates').addEventListener('click', () => checkForUpdates(true));
  $('updateDismiss').addEventListener('click', () => { $('updateBanner').hidden = true; });
  checkForUpdates(false);   // silent check on startup
  // The widget tends to stay open for days — re-check daily so updates land.
  setInterval(() => checkForUpdates(false), 24 * 60 * 60 * 1000);
}

// ---------- start with Windows (desktop / Tauri only) ----------
// Backed by Rust commands so the tray menu's check item and this checkbox
// stay in sync whichever side toggles; the row stays hidden in a browser.
(async function initAutostart() {
  if (!tauri.core) return;
  const box = $('autostartToggle');
  try { box.checked = await tauri.core.invoke('is_autostart_enabled'); } catch (e) { return; }
  $('autostartRow').hidden = false;
  box.addEventListener('change', async () => {
    try {
      // The command returns what Windows actually recorded.
      box.checked = await tauri.core.invoke('set_autostart_cmd', { enable: box.checked });
    } catch (e) {
      box.checked = !box.checked;
    }
  });
  // Toggled from the tray menu.
  tauri.event.listen('autostart-changed', (e) => { box.checked = e.payload; });
})();

// ---------- init ----------
fillPickers();
load();
show();
setSidebar(store.get(SIDEBAR_KEY) === 1);
everySecond(tick);
if (tauri.core) {
  bridgeChanged = startCountdownBridge(tauri.core.invoke,
    () => ({ selectedId, timers, pomodoroCount: pomo.count }), applyTimerRequest);
}

// ---------- custom titlebar (frameless Tauri window) ----------
if (tauri.window) {
  const appWindow = tauri.window.getCurrentWindow();
  $('winMinBtn').addEventListener('click', () => appWindow.minimize());
  $('winCloseBtn').addEventListener('click', () => appWindow.close());

  // 📌 always-on-top pin — remembered across launches.
  const pinBtn = $('winPinBtn');
  const applyPin = (on) => {
    pinBtn.classList.toggle('on', on);
    pinBtn.setAttribute('aria-pressed', String(on));
    pinBtn.title = on ? 'Unpin from top' : 'Keep on top';
    appWindow.setAlwaysOnTop(on);
    store.set(PIN_KEY, on ? 1 : 0);
  };
  pinBtn.addEventListener('click', () => applyPin(!pinBtn.classList.contains('on')));
  if (store.get(PIN_KEY) === 1) applyPin(true);
} else {
  document.body.classList.add('no-titlebar');   // a browser has its own
}
