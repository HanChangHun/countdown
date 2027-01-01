// Shared records cross the desktop bridge by syncId. Local IDs, open cards
// and window preferences never come from the companion.
function validSharedKey(value) {
  return typeof value?.syncId === 'string' && /^[a-f0-9]{32}$/.test(value.syncId) &&
    Number.isSafeInteger(value.stamp) && value.stamp > 0;
}

function validTimerTitle(title) {
  return typeof title === 'string' && [...title].length <= 120 && !/[\p{Cc}\p{Cs}]/u.test(title);
}

function validTimerValue(title, targetMs) {
  return validTimerTitle(title) && (targetMs === null || (Number.isSafeInteger(targetMs) && toTarget(targetMs) != null));
}

function validRecord(record) {
  if (!validSharedKey(record)) return false;
  if (record.deleted === true) return Object.keys(record).length === 3;
  return Object.keys(record).length === 4 && validTimerValue(record.title, record.targetMs);
}

// Same-millisecond edits must resolve in the same order on both PCs. JS
// string comparison uses UTF-16 code units instead of Unicode code points.
function newerTimer(record, timer) {
  if (record.stamp !== timer.stamp) return record.stamp > timer.stamp;
  const a = [...record.title], b = [...timer.title];
  for (let i = 0; i < Math.min(a.length, b.length); ++i) {
    if (a[i] !== b[i]) return a[i].codePointAt(0) > b[i].codePointAt(0);
  }
  if (a.length !== b.length) return a.length > b.length;
  return (record.targetMs ?? -Infinity) > (timer.targetMs ?? -Infinity);
}

function touchShared(timer) {
  if (timer.syncId) timer.stamp = Math.min(Number.MAX_SAFE_INTEGER, Math.max(Date.now(), timer.stamp + 1));
}

// Retired IDs contain no titles or times. Deletion always wins, even against
// a later edit from an offline PC. Sharing again creates an unrelated ID.
const removed = new Map();

function retire({ syncId, stamp }) {
  removed.set(syncId, Math.max(removed.get(syncId) || 0, stamp));
}

function setShared(timer, shared) {
  if (!!timer.syncId === shared) return;
  if (shared) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    timer.syncId = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    timer.stamp = Date.now();
  } else {
    touchShared(timer);
    retire(timer);
    delete timer.syncId;
    delete timer.stamp;
  }
}

function sharedState() {
  return { syncVersion: 1, removed: Array.from(removed, ([syncId, stamp]) => ({ syncId, stamp })) };
}
