// Today's pile of finished 25-minute sessions and the one session being watched.
// example usage: pile.arm(timer); if (pile.harvest(timers)) console.log(pile.count);

const POMO_KEY = 'ch-countdown:pomo';

function isPomodoroTimer(t) { return t.title.trim().toLowerCase() === 'pomodoro'; }

class PomodoroPile {
  constructor(storage, now = Date.now) {
    this.storage = storage;
    this.now = now;
    const s = storage.get(POMO_KEY);
    this.date = typeof s?.date === 'string' ? s.date : '';
    this.count = Number.isSafeInteger(s?.count) && s.count >= 0 ? s.count : 0;
    this.armId = typeof s?.armId === 'string' ? s.armId : null;
    this.armTarget = toTarget(s?.armTarget);
    this.rollOver();
  }

  save() {
    const { date, count, armId, armTarget } = this;
    this.storage.set(POMO_KEY, { date, count, armId, armTarget });
  }

  // A new calendar day starts the count fresh.
  rollOver(now = this.now()) {
    const today = isoDate(now);
    if (this.date === today) return;
    this.date = today;
    this.count = 0;
    this.save();
  }

  // Watch one timer's exact target; when it lands, a 🍅 joins today's pile.
  arm(timer) {
    this.armId = timer.id;
    this.armTarget = timer.targetMs;
    this.save();
  }

  // Called each tick. True when the watched session just finished. Stops watching
  // quietly if the timer was retargeted, renamed out of Pomodoro, or removed.
  harvest(timers, now = this.now()) {
    this.rollOver(now);
    if (this.armId == null) return false;
    const t = timers.find((x) => x.id === this.armId);
    const intact = !!t && t.targetMs === this.armTarget && isPomodoroTimer(t);
    if (intact && now < this.armTarget) return false;
    // With the app closed it can have ended on an earlier day.
    const grew = intact && isoDate(this.armTarget) === this.date;
    if (grew) this.count += 1;
    this.armId = this.armTarget = null;
    this.save();
    return grew;
  }

  remove(date = this.date) {
    if (date !== this.date) return;   // yesterday's fade finished after midnight
    if (this.count > 0) this.count -= 1;
    this.save();
  }
}
