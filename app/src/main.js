const STORAGE_KEY = 'ch-countdown:v2';
const LEGACY_KEY = 'ch-countdown:v1';   // the single timer of the first versions
const SIDEBAR_KEY = 'ch-countdown:sidebar';
const PIN_KEY = 'ch-countdown:pin';

// Empty in a plain browser, where the page also runs for layout checks.
const tauri = window.__TAURI__ ?? {};

// timers: [{ id, title, targetMs|null }], never empty; selectedId is one of them.
let timers = [];
let selectedId = null;
// Presentation is local. Even a hidden timer stays in the list and still alerts.
const openIds = new Set();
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
  store.set(STORAGE_KEY, { timers, selectedId, openIds: [...openIds], ...sharedState() });
  bridgeChanged?.();
}

function load() {
  const s = store.get(STORAGE_KEY);
  if (s?.syncVersion === 1 && Array.isArray(s.removed)) {
    for (const record of s.removed) if (validSharedKey(record)) retire(record);
  }
  if (Array.isArray(s?.timers)) {
    const ids = new Set(), sharedIds = new Set();
    for (const t of s.timers) {
      if (typeof t?.id !== 'string' || !t.id || ids.has(t.id)) continue;
      const timer = {
        id: t.id, title: typeof t.title === 'string' ? t.title : '', targetMs: toTarget(t.targetMs),
      };
      if (s.syncVersion === 1 && validSharedKey(t) && validTimerValue(t.title, t.targetMs)) {
        if (removed.has(t.syncId) || sharedIds.has(t.syncId)) continue;
        sharedIds.add(t.syncId);
        Object.assign(timer, { syncId: t.syncId, stamp: t.stamp, targetMs: t.targetMs });
      }
      ids.add(t.id);
      timers.push(timer);
    }
  }
  if (!timers.length) {
    const old = store.get(LEGACY_KEY);
    timers = [newTimer(typeof old?.title === 'string' ? old.title : 'Meeting', toTarget(old?.target))];
  }
  selectedId = (timers.find((t) => t.id === s?.selectedId) ?? timers[0]).id;
  const visible = Array.isArray(s?.openIds) ? s.openIds : [selectedId];
  for (const id of visible) if (timers.some(t => t.id === id)) openIds.add(id);
  if (openIds.size && !openIds.has(selectedId)) selectedId = openIds.values().next().value;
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
  const show = openIds.has(selectedId) && isPomodoroTimer(selected());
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
function miniRemaining(t, now, units = 2) {
  if (t.targetMs == null) return 'not set';
  const left = secondsUntil(t.targetMs, now);
  return left > 0 ? fmtDuration(left, units) : 'started';
}

function renderSidebar(now = Date.now()) {
  $('timerList').innerHTML = timers.map(t => {
    const visible = openIds.has(t.id);
    const name = escapeHtml(t.title || 'Untitled');
    return `
      <li class="timer-item${visible && t.id === selectedId ? ' active' : ''}" data-id="${escapeHtml(t.id)}">
        <button class="ti-open" type="button" title="Focus ${name}">
          <span class="ti-title">${name}</span>
          <span class="ti-rem"></span>
        </button>
        <div class="ti-actions">
          <button type="button" class="ti-show" aria-pressed="${visible}">${visible ? 'Hide' : 'Show'}</button>
          <button type="button" class="ti-scope" data-shared="${!!t.syncId}" title="Change sharing">${t.syncId ? 'Shared' : 'Local'}</button>
          <button type="button" class="ti-edit">Edit</button>
          <button type="button" class="ti-del">Delete</button>
        </div>
      </li>`;
  }).join('');
  $('syncNote').hidden = !timers.some(t => t.syncId);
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

function renderCards(now) {
  $('primaryTimer').hidden = !openIds.size;
  $('emptyTimers').hidden = !!openIds.size;
  const scope = $('focusScope');
  scope.dataset.shared = String(!!selected().syncId);
  scope.textContent = selected().syncId ? 'Shared' : 'Local';
  scope.title = selected().syncId ? 'Change sharing. Sync requires a companion and is unverified here.' : 'Share this timer';
  const extra = $('extraTimers');
  extra.hidden = openIds.size <= 1;
  extra.innerHTML = timers.filter(t => t.id !== selectedId && openIds.has(t.id)).map(t => {
    const name = escapeHtml(t.title || 'Untitled');
    return `
      <div class="extra-card" data-id="${escapeHtml(t.id)}">
        <button type="button" class="ti-open" title="Focus ${name}">
          <span class="ti-title">${name}</span>
          <span class="ti-rem"></span>
        </button>
        <button type="button" class="ti-hide" title="Hide timer" aria-label="Hide ${name}">×</button>
      </div>`;
  }).join('');
  updateCards(now);
}

function updateCards(now) {
  if (openIds.size <= 1) return;
  let i = 0;
  for (const t of timers) {
    if (t.id === selectedId || !openIds.has(t.id)) continue;
    const span = $('extraTimers').children[i++].querySelector('.ti-rem');
    span.textContent = miniRemaining(t, now, 4);
  }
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
  updateCards(now);
}

// ---------- timer actions ----------
function saveAndShow(refreshSelected = true) { save(); show(refreshSelected); }

function show(refreshSelected = true) {
  const { title, targetMs } = selected();
  const now = Date.now();
  if (refreshSelected) {
    $('title').textContent = title;
    writeMsToInputs(targetMs ?? now);
    paintTimer(targetMs, now);
  }
  renderSidebar(now);
  renderCards(now);
  renderPomoPile();
}

function selectTimer(id, keepCurrent = false) {
  if (!keepCurrent && !openIds.has(id)) openIds.delete(selectedId);
  openIds.add(id);
  selectedId = id;
  saveAndShow();
}

function toggleCard(id) {
  const previous = selectedId;
  if (openIds.has(id)) {
    openIds.delete(id);
    if (id === selectedId && openIds.size) selectedId = openIds.values().next().value;
  } else {
    if (!openIds.size) selectedId = id;
    openIds.add(id);
  }
  saveAndShow(selectedId !== previous);
}

function setTarget(ms, timer = selected()) {
  if (timer.targetMs !== ms) timer.targetMs = toTarget(ms);
  touchShared(timer);
  watchArrival(timer, Date.now());
  saveAndShow(timer === selected());
}

// The title and pickers can be in the middle of an edit.
function setTitle(text) {
  const timer = selected();
  if (timer.syncId && !validTimerTitle(text)) {
    text = [...text.replace(/[\p{Cc}\p{Cs}]/gu, '')].slice(0, 120).join('');
    $('title').textContent = text;
  }
  if (timer.title === text) return;
  timer.title = text;
  touchShared(timer);
  save();
  renderSidebar();
  renderPomoPile();
}

function deleteTimer(timer, incoming = false) {
  if (!incoming) setShared(timer, false);
  const i = timers.indexOf(timer);
  timers.splice(i, 1);
  const wasSelected = timer.id === selectedId;
  const visible = openIds.delete(timer.id);
  if (!timers.length) timers = [newTimer('Meeting')];
  if (wasSelected) {
    selectedId = openIds.values().next().value ?? timers[Math.min(i, timers.length - 1)].id;
    if (visible) openIds.add(selectedId);
  }
  saveAndShow(wasSelected);
}

// The 🍅 button enters Pomodoro mode: name the timer so the daily pile shows,
// run a 25-minute session, and watch its target to grow a 🍅 when it lands.
function startPomodoro(timer = selected()) {
  if (!isPomodoroTimer(timer)) timer.title = 'Pomodoro';
  setTarget(Date.now() + 25 * 60000, timer);
  pomo.arm(timer);
}

function removePomodoro(date) {
  pomo.remove(date);
  renderPomoPile();
  bridgeChanged?.();
}

function addTimer(title, targetMs = null, shared = false, keepCurrent = false) {
  const timer = newTimer(title, toTarget(targetMs));
  setShared(timer, shared);
  watchArrival(timer, Date.now());
  timers.push(timer);
  selectTimer(timer.id, keepCurrent);
}

// Merge only by shared ID. A companion cannot choose local IDs, presentation
// or freshness stamps for unrelated local timers.
function mergeRecord(record) {
  if (!validRecord(record)) return 'invalid';
  const { syncId, stamp, title, targetMs } = record;
  let timer = timers.find(t => t.syncId === syncId);
  if (record.deleted) {
    if (removed.get(syncId) >= stamp) return null;
    retire(record);
    if (timer) deleteTimer(timer, true);
    else save();
    return null;
  }
  if (removed.has(syncId) || (timer && !newerTimer(record, timer))) return null;
  if (!timer) {
    timer = newTimer(title);
    timers.push(timer);
  }
  Object.assign(timer, { syncId, stamp, title, targetMs });
  watchArrival(timer, Date.now());
  saveAndShow(timer === selected());
  return null;
}

function applyTimerRequest({ op, timerId, title, targetMs, minutes, shared, record }) {
  if (op === 'merge') return mergeRecord(record);
  if (op === 'set' || op === 'add') {
    if (!validTimerValue(title, targetMs)) return 'invalid';
    title = title.trim();
  }
  const timer = timers.find(t => t.id === timerId);
  if (op !== 'add' && op !== 'removePomodoro' && !timer) return 'conflict';
  switch (op) {
    case 'select': selectTimer(timerId); break;
    case 'delete': deleteTimer(timer); break;
    case 'scope':
      if (typeof shared !== 'boolean' || (shared && !validTimerValue(timer.title, timer.targetMs))) return 'invalid';
      setShared(timer, shared);
      saveAndShow(false);
      break;
    case 'add':
      if (shared !== undefined && typeof shared !== 'boolean') return 'invalid';
      addTimer(title, targetMs, shared);
      break;
    case 'set':
      timer.title = title;
      setTarget(targetMs, timer);
      break;
    case 'reset': setTarget(null, timer); break;
    case 'shift': {
      if (minutes !== 5 && minutes !== -5) return 'invalid';
      const target = addMinutes(timer.targetMs ?? Date.now(), minutes);
      if (toTarget(target) == null) return 'invalid';
      setTarget(target, timer);
      break;
    }
    case 'pomodoro': startPomodoro(timer); break;
    case 'removePomodoro':
      if (!pomo.count) return 'conflict';
      removePomodoro();
      break;
    default: return 'invalid';
  }
  return null;
}

// ---------- add, edit and confirmation dialogs ----------
const shareNote = 'A compatible companion must run on each PC to sync the name and target.';
function openDialog(action, timer) {
  const dialog = $('timerDialog');
  const adding = action === 'add';
  const editing = adding || action === 'edit';
  const deleting = action === 'delete';
  const before = JSON.stringify(timer);
  const name = timer?.title || 'Untitled';
  const isShared = !!timer?.syncId;
  const scopeLabel = isShared ? 'Make local' : 'Share';
  $('dialogTitle').textContent = editing ? (adding ? 'New timer' : 'Edit timer')
    : deleting ? 'Delete timer?' : isShared ? 'Keep only on this PC?' : 'Share this timer?';
  $('timerFields').hidden = !editing;
  $('timerName').value = timer?.title ?? '';
  $('timerTarget').value = timer?.targetMs == null ? '' : fmtIsoLocal(timer.targetMs);
  const previousTarget = $('timerTarget').value;
  $('shareField').hidden = !adding;
  $('timerShared').checked = false;
  const message = $('dialogMessage');
  if (deleting) {
    message.textContent = isShared ? `“${name}” will be deleted from all synced PCs when they connect.`
      : `“${name}” will be deleted from this PC. Choose Hide in the list to keep it.`;
  } else if (!editing) {
    message.textContent = isShared ? `“${name}” will stay here and be removed from other PCs when they sync.`
      : `“${name}” will be available to other PCs. ${shareNote}`;
  } else {
    message.textContent = adding || isShared ? shareNote : '';
  }
  const error = $('dialogError');
  error.textContent = '';
  const submit = $('dialogSubmit');
  submit.textContent = editing ? (adding ? 'Add & show' : 'Save') : deleting ? 'Delete' : scopeLabel;
  submit.classList.toggle('danger', deleting);
  $('timerForm').onsubmit = e => {
    e.preventDefault();
    if (timer && (!timers.includes(timer) || JSON.stringify(timer) !== before)) {
      error.textContent = 'This timer changed. Close and try again.';
      return;
    }
    if (deleting) {
      deleteTimer(timer);
    } else if (!editing) {
      if (!isShared && !validTimerTitle(timer.title)) {
        error.textContent = 'Edit the name to fit on one line with up to 120 characters.';
        return;
      }
      setShared(timer, !isShared);
      saveAndShow(false);
    } else {
      const title = $('timerName').value.trim();
      const value = $('timerTarget').value;
      const targetMs = value === previousTarget ? timer?.targetMs ?? null : value ? parseIsoLocal(value) : null;
      if ((value && targetMs == null) || !validTimerTitle(title)) {
        error.textContent = value && targetMs == null ? 'Choose a valid local time.' : 'Use up to 120 characters on one line.';
        return;
      }
      if (adding) {
        addTimer(title, targetMs, $('timerShared').checked, true);
        setSidebar(false);
      } else {
        timer.title = title;
        setTarget(targetMs, timer);
      }
    }
    dialog.close();
  };
  dialog.showModal();
  if (editing) $('timerName').select();
  else $('dialogCancel').focus();
  dialog.scrollTop = 0;
}

$('dialogCancel').addEventListener('click', () => $('timerDialog').close());

// ---------- event wiring ----------
connectControls(() => selected().targetMs, setTarget, setTitle);
$('pomodoroBtn').addEventListener('click', () => startPomodoro());

// Click a 🍅 to drop it from today's pile — a quick fade, then the count falls.
$('pomoPile').addEventListener('click', (e) => {
  const t = e.target.closest('.pomo-t');
  if (!t || t.classList.contains('leaving')) return;
  t.classList.add('leaving');
  const date = pomo.date;
  setTimeout(() => removePomodoro(date), 200);
});

$('addTimer').addEventListener('click', () => openDialog('add'));
$('focusScope').addEventListener('click', () => openDialog('scope', selected()));
$('focusClose').addEventListener('click', () => toggleCard(selectedId));
$('emptyTimers').addEventListener('click', () => setSidebar(true));

$('extraTimers').addEventListener('click', (e) => {
  const row = e.target.closest('.extra-card');
  if (!row) return;
  if (e.target.closest('.ti-hide')) toggleCard(row.dataset.id);
  else selectTimer(row.dataset.id);
});

$('timerList').addEventListener('click', (e) => {
  const item = e.target.closest('.timer-item');
  if (!item) return;
  const timer = timers.find(t => t.id === item.dataset.id);
  if (e.target.closest('.ti-del')) openDialog('delete', timer);
  else if (e.target.closest('.ti-scope')) openDialog('scope', timer);
  else if (e.target.closest('.ti-edit')) openDialog('edit', timer);
  else if (e.target.closest('.ti-show')) toggleCard(timer.id);
  else if (e.target.closest('.ti-open')) {
    selectTimer(timer.id);
    setSidebar(false);
  }
});

// Sidebar drawer toggle — closed by default, remembers your choice.
function setSidebar(open) {
  document.body.classList.toggle('sidebar-open', open);
  const btn = $('sidebarToggle');
  $('sidebar').inert = !open;
  btn.setAttribute('aria-expanded', String(open));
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
    () => ({ selectedId, timers, pomodoroCount: pomo.count, ...sharedState() }), applyTimerRequest);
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
