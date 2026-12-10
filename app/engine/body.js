// The body clock.
//
// Two-process model (Borbély 1982; Daan, Beersma & Borbély 1984):
//   Process S  — homeostatic sleep pressure.  It rises while you are awake and
//                falls while you sleep.
//   Process C  — the circadian rhythm.  A fixed 24-hour shape of alertness.
// Focus here is the product of the two, plus two smaller corrections a student
// actually feels: sleep inertia just after waking, and a chronic penalty when
// the week's sleep debt has grown.
//
// Every number below is a published parameter or an explicitly stated
// assumption, so a reader can disagree with one line instead of the whole box.
// See docs/MODEL.md.

import { DAY, clamp, minuteOfDay } from './time.js';

// ---------------------------------------------------------------------------
// Process C: the circadian shape.
// Alertness relative to the day's peak, sampled from the well-known teenage
// pattern: a slow climb through the morning, a peak mid-morning, the
// post-lunch dip, a second (lower) peak in the evening, and the deep trough
// between 03:00 and 05:00.
// ---------------------------------------------------------------------------
export const RHYTHM_ANCHORS = [
  [0.0, 0.40],
  [1.5, 0.30],
  [4.0, 0.22],
  [6.5, 0.46],
  [8.5, 0.78],
  [10.5, 0.94],
  [12.0, 0.78],
  [14.5, 0.56],
  [16.0, 0.68],
  [17.5, 0.88],
  [19.5, 0.74],
  [22.0, 0.54],
  [24.0, 0.40],
];

// Monotone cubic interpolation (Fritsch–Carlson).  It passes through every
// anchor and never overshoots between them, which a plain cubic spline does —
// an overshoot would invent an alertness peak that no anchor claims.
function pchipSlopes(xs, ys) {
  const n = xs.length;
  const h = new Array(n - 1);
  const delta = new Array(n - 1);
  for (let i = 0; i < n - 1; i += 1) {
    h[i] = xs[i + 1] - xs[i];
    delta[i] = (ys[i + 1] - ys[i]) / h[i];
  }
  const m = new Array(n).fill(0);
  for (let i = 1; i < n - 1; i += 1) {
    if (delta[i - 1] * delta[i] <= 0) {
      m[i] = 0;
    } else {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      m[i] = (w1 + w2) / (w1 / delta[i - 1] + w2 / delta[i]);
    }
  }
  m[0] = delta[0];
  m[n - 1] = delta[n - 2];
  return m;
}

const ANCHOR_X = RHYTHM_ANCHORS.map((a) => a[0]);
const ANCHOR_Y = RHYTHM_ANCHORS.map((a) => a[1]);
const ANCHOR_M = pchipSlopes(ANCHOR_X, ANCHOR_Y);

/** Circadian alertness (0..1) at a given hour of the day (0 .. 24). */
export function alertness(hourOfDay) {
  const x = clamp(hourOfDay, 0, 24);
  let i = 0;
  while (i < ANCHOR_X.length - 2 && x > ANCHOR_X[i + 1]) i += 1;
  const x0 = ANCHOR_X[i];
  const x1 = ANCHOR_X[i + 1];
  const t = (x - x0) / (x1 - x0);
  const y = (2 * t ** 3 - 3 * t ** 2 + 1) * ANCHOR_Y[i]
    + (t ** 3 - 2 * t ** 2 + t) * (x1 - x0) * ANCHOR_M[i]
    + (-2 * t ** 3 + 3 * t ** 2) * ANCHOR_Y[i + 1]
    + (t ** 3 - t ** 2) * (x1 - x0) * ANCHOR_M[i + 1];
  return clamp(y, 0, 1);
}

// ---------------------------------------------------------------------------
// Process S and the derived focus curve.
// ---------------------------------------------------------------------------

/** Hours of sleep this model holds a 13–17 year old to (AASM 8–10 h). */
export const SLEEP_NEED_HOURS = 8.0;
const RISE_PER_HOUR = 18.2; // Borbély 1984: time constant of the rising limb
const FALL_PER_HOUR = 4.2; // …and of the falling limb
const DEBT_KEEP = 0.55; // how much of yesterday's debt survives a night

/** A bedtime written as 00:30 or 01:15 is after midnight; a written 23:15 is not. */
function bedMinute(raw) {
  return raw < 12 * 60 ? raw + DAY : raw;
}

function nightFor(week, day) {
  // Sleep that leads into `day`.  Day -1 is the night before the week starts.
  const student = week.student;
  const weekend = day >= 5; // Saturday/Sunday mornings are later
  const prevWeekend = day - 1 >= 5 || day === 0;
  const wake = (weekend ? student.weekendWake : student.wake);
  const prevBed = bedMinute(prevWeekend ? student.weekendBed : student.bed);
  return { from: day * DAY + prevBed - DAY, to: day * DAY + wake };
}

export function studyWindow(week, day) {
  // You do not start work in the minute you wake up, and you are not at your
  // best in the half hour before bed.
  const wake = (day >= 5 ? week.student.weekendWake : week.student.wake);
  const bed = bedMinute(day >= 5 ? week.student.weekendBed : week.student.bed);
  const close = Math.min(day * DAY + bed - 30, (day + 1) * DAY);
  return { from: day * DAY + wake + 60, to: close };
}

class BodyClock {
  constructor(week) {
    this.week = week;
    this.nights = [];
    for (let d = -1; d <= 7; d += 1) this.nights.push(nightFor(week, d));
    this.nights.sort((a, b) => a.from - b.from);

    const origin = -2 * DAY; // two nights of warm-up before the week
    const end = 8 * DAY;
    this.origin = origin;
    const n = end - origin;
    this.s = new Float64Array(n);
    this.focus = new Float64Array(n);
    this.debt = new Float64Array(n).fill(Number.NaN);
    this._simulate(origin, end);
  }

  _asleepAt(minute) {
    for (const night of this.nights) {
      if (minute >= night.from && minute < night.to) return night;
    }
    return null;
  }

  _wakeBefore(minute) {
    let best = null;
    for (const night of this.nights) {
      if (night.to <= minute) best = night.to;
    }
    return best;
  }

  _simulate(origin, end) {
    let s = 0.55;
    let debt = 0;
    for (let t = origin; t < end; t += 1) {
      const night = this._asleepAt(t);
      if (night) {
        s -= s / (FALL_PER_HOUR * 60);
      } else {
        s += (1 - s) / (RISE_PER_HOUR * 60);
      }
      s = clamp(s, 0, 1);
      this.s[t - origin] = s;

      // A night is settled at the moment of waking.
      if (night === null) {
        const wokeAt = this._wakeBefore(t);
        if (wokeAt === t) {
          const nightThatEnded = this.nights.find((n) => n.to === t);
          if (nightThatEnded) {
            const slept = (nightThatEnded.to - nightThatEnded.from) / 60;
            debt = Math.max(0, debt * DEBT_KEEP + (SLEEP_NEED_HOURS - slept));
          }
        }
      }
      this.debt[t - origin] = debt;

      const hod = minuteOfDay(t);
      const sleepFactor = clamp(1.06 - 0.75 * s, 0.35, 1);
      const chronic = Math.min(0.22, debt * 0.11);
      let inertia = 1;
      const wokeAt = this._wakeBefore(t);
      if (wokeAt !== null && t - wokeAt < 30) {
        inertia = 1 - 0.25 * Math.exp(-(t - wokeAt) / 10);
      }
      this.focus[t - origin] = 100 * alertness(hod / 60) * sleepFactor * inertia * (1 - chronic);
    }
  }

  pressureAt(minute) {
    const i = clamp(Math.round(minute) - this.origin, 0, this.s.length - 1);
    return this.s[i];
  }

  debtAt(minute) {
    const i = clamp(Math.round(minute) - this.origin, 0, this.debt.length - 1);
    return this.debt[i];
  }

  focusAt(minute) {
    const i = clamp(Math.round(minute) - this.origin, 0, this.focus.length - 1);
    return this.focus[i];
  }

  /** Average focus over [from, to). */
  meanFocus(from, to) {
    if (to <= from) return 0;
    let sum = 0;
    for (let t = from; t < to; t += 1) sum += this.focusAt(t);
    return sum / (to - from);
  }

  asleepAt(minute) {
    return this._asleepAt(minute) !== null;
  }

  /** Peak focus hour for a day, as { minuteOfDay, focus }. */
  bestHour(day) {
    let best = { minuteOfDay: 0, focus: -1 };
    for (let m = 0; m < DAY; m += 5) {
      const f = this.focusAt(day * DAY + m);
      if (f > best.focus) best = { minuteOfDay: m, focus: f };
    }
    return best;
  }
}

export function buildBodyClock(week) {
  return new BodyClock(week);
}
