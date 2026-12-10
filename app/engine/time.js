// Time helpers.
//
// Every instant in this engine is an integer number of minutes counted from
// Monday 00:00 of the week being planned.  Absolute minutes keep the planner
// free of dates, timezones and daylight-saving rules: a week is just the
// integers 0 .. 10079, and a day is a block of 1440 of them.

export const DAY = 1440;
export const WEEK = 7 * DAY;

/** '06:45' -> 405 */
export function parseClock(text) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(text).trim());
  if (!m) throw new Error(`bad clock string: ${text}`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59) throw new Error(`bad clock string: ${text}`);
  return h * 60 + min;
}

/** 405 -> '06:45' (wraps past 24 h so a 25:10 bedtime still reads sensibly) */
export function clockText(minutes) {
  const m = ((Math.round(minutes) % DAY) + DAY) % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Day index 0..6 of an absolute minute. */
export function dayOf(minute) {
  return Math.floor(minute / DAY);
}

/** Minute of the day (0..1439) of an absolute minute. */
export function minuteOfDay(minute) {
  return ((minute % DAY) + DAY) % DAY;
}

/** Absolute minute for (day, minute-of-day). */
export function at(day, minuteOfDayValue) {
  return day * DAY + minuteOfDayValue;
}

export function clamp(value, lo, hi) {
  return value < lo ? lo : value > hi ? hi : value;
}

/** Round an instant to the nearest step, flooring to the step boundary. */
export function floorTo(minute, step) {
  return Math.floor(minute / step) * step;
}

export function overlaps(aFrom, aTo, bFrom, bTo) {
  return aFrom < bTo && bFrom < aTo;
}

export function durationText(minutes) {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h && m) return `${h} h ${m} min`;
  if (h) return `${h} h`;
  return `${m} min`;
}

/** 2026-12-14 -> Date (UTC noon, so no local-midnight surprises) */
export function parseDate(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text).trim());
  if (!m) throw new Error(`bad date: ${text}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
}

export function mondayOf(date) {
  const d = new Date(date.getTime());
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return d;
}

export function dateText(date) {
  const d = new Date(date.getTime());
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function addDays(date, n) {
  const d = new Date(date.getTime());
  d.setUTCDate(d.getUTCDate() + n);
  return d;
}
