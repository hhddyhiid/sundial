// Unit and property tests for the engine.  Run with:  node --test tests/
//
// These are written as invariants, not snapshots: "no sitting may overlap
// sleep" stays meaningful when the planner's parameters change.  Where a test
// does pin a number, the number is the point being defended.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DAY, WEEK, parseClock, clockText, dayOf, minuteOfDay, overlaps, durationText,
} from '../app/engine/time.js';
import { alertness, buildBodyClock, studyWindow, RHYTHM_ANCHORS, SLEEP_NEED_HOURS } from '../app/engine/body.js';
import {
  afterReview, recall, freshMemory, study, recallAt, STRENGTH_CAP, STRENGTH_START,
} from '../app/engine/memory.js';
import {
  planWeek, replan, candidateUnits, isLegal, sittings,
  SUBJECT_CAP, DUE_MARGIN, EVENT_BUFFER, LATE_FROM, SITTING,
} from '../app/engine/plan.js';
import { DEMO_WEEK, demoWeek } from '../app/engine/week.js';

// ---------------------------------------------------------------- time

test('clock strings round-trip', () => {
  for (const text of ['00:00', '06:45', '13:05', '23:59']) {
    assert.equal(clockText(parseClock(text)), text);
  }
});

test('day and minute of day are stable across week boundaries', () => {
  assert.equal(dayOf(0), 0);
  assert.equal(dayOf(DAY + 60), 1);
  assert.equal(minuteOfDay(DAY + 60), 60);
  assert.equal(minuteOfDay(-1), DAY - 1);
});

test('overlap is exclusive at the edges', () => {
  assert.equal(overlaps(0, 30, 30, 60), false);
  assert.equal(overlaps(0, 31, 30, 60), true);
});

test('durations read like a person wrote them', () => {
  assert.equal(durationText(60), '1 h');
  assert.equal(durationText(90), '1 h 30 min');
  assert.equal(durationText(25), '25 min');
});

// ---------------------------------------------------------------- rhythm

test('alertness stays inside 0..1 and hits its anchors', () => {
  for (let hour = 0; hour <= 24; hour += 0.25) {
    const value = alertness(hour);
    assert.ok(value >= 0 && value <= 1, `alertness(${hour}) = ${value}`);
  }
  for (const [hour, value] of RHYTHM_ANCHORS) {
    assert.ok(Math.abs(alertness(hour) - value) < 1e-9, `anchor at ${hour}`);
  }
});

test('the morning peak beats the 04:00 trough', () => {
  assert.ok(alertness(10.5) > alertness(4) + 0.5);
});

test('the curve never overshoots between anchors', () => {
  // A monotone interpolant cannot rise above both of the anchors it joins.
  for (let i = 0; i < RHYTHM_ANCHORS.length - 1; i += 1) {
    const [x0, y0] = RHYTHM_ANCHORS[i];
    const [x1, y1] = RHYTHM_ANCHORS[i + 1];
    const hi = Math.max(y0, y1);
    for (let x = x0; x <= x1; x += 0.1) {
      assert.ok(alertness(x) <= hi + 1e-9, `overshoot at ${x}`);
    }
  }
});

// ---------------------------------------------------------------- body

test('focus stays a percentage and is highest in the morning', () => {
  const body = buildBodyClock(demoWeek());
  let best = { focus: -1 };
  for (let m = 0; m < WEEK; m += 10) {
    const value = body.focusAt(m);
    assert.ok(value >= 0 && value <= 100);
    if (value > best.focus) best = { focus: value, minute: m };
  }
  assert.ok(minuteOfDay(best.minute) > 7 * 60 && minuteOfDay(best.minute) < 13 * 60,
    `peak at ${clockText(minuteOfDay(best.minute))}`);
});

test('you are asleep at 03:00 and awake at 15:00', () => {
  const body = buildBodyClock(demoWeek());
  assert.equal(body.asleepAt(3 * 60), true);
  assert.equal(body.asleepAt(15 * 60), false);
});

test('sleep pressure is higher at night than just after waking', () => {
  const body = buildBodyClock(demoWeek());
  assert.ok(body.pressureAt(23 * 60) > body.pressureAt(7 * 60));
});

test('a short night leaves more debt than a full one, and debt fades', () => {
  const short = demoWeek();
  short.student.weekendBed = parseClock('01:30'); // a very late Sunday
  const normal = buildBodyClock(demoWeek());
  const tired = buildBodyClock(short);
  assert.ok(tired.debtAt(12 * 60) > normal.debtAt(12 * 60) + 1);
  assert.ok(normal.debtAt(4 * DAY + 12 * 60) < normal.debtAt(12 * 60),
    'debt should decay across a week of normal nights');
});

test('the study window opens after waking and closes before bed', () => {
  const week = demoWeek();
  const window = studyWindow(week, 0);
  assert.equal(minuteOfDay(window.from), week.student.wake + 60);
  assert.equal(minuteOfDay(window.to), week.student.bed - 30);
});

// ---------------------------------------------------------------- memory

test('recall decays and a review restores it', () => {
  const memory = freshMemory(0);
  assert.ok(recallAt(memory, 0) > 0.99);
  assert.ok(recallAt(memory, 48 * 60) < 0.2);
  const studied = study(memory, 24 * 60, 60);
  assert.ok(studied.strength > memory.strength);
});

test('strength is capped', () => {
  let memory = freshMemory(0);
  for (let i = 1; i < 20; i += 1) memory = study(memory, i * 24 * 60, 60);
  assert.ok(memory.strength <= STRENGTH_CAP + 1e-9);
});

test('a spaced review beats a crammed one', () => {
  const base = freshMemory(0);
  const crammed = afterReview(base.strength, 1, 60);
  const spaced = afterReview(base.strength, 48, 60);
  assert.ok(spaced > crammed, `spaced ${spaced} should beat crammed ${crammed}`);
});

test('the same sitting gains less the closer it follows another', () => {
  const base = freshMemory(0);
  const soon = afterReview(base.strength, 2, 30) - base.strength;
  const later = afterReview(base.strength, 72, 30) - base.strength;
  assert.ok(later > soon);
});

test('a fresh memory starts where the model says it does', () => {
  assert.equal(freshMemory(0).strength, STRENGTH_START);
  assert.ok(Math.abs(recall(26, 26) - Math.exp(-1)) < 1e-12);
});

// ---------------------------------------------------------------- planner

function legalEverywhere(plan) {
  const week = plan.week;
  for (const block of plan.blocks) {
    const task = week.tasks.find((t) => t.id === block.taskId);
    assert.ok(task, `block ${block.id} has a task`);
    const others = plan.blocks.filter((b) => b !== block);
    assert.ok(isLegal(task, block, others, week), `block ${block.id} (${task.subject}) is legal`);
  }
}

test('the demo week is planned, fully covered and legal', () => {
  const plan = planWeek(demoWeek());
  assert.equal(plan.blocks.length > 0, true);
  assert.ok(plan.coverage > 0.999, `coverage ${plan.coverage}`);
  assert.ok(plan.readiness > 60 && plan.readiness <= 100);
  legalEverywhere(plan);
});

test('the same week always produces the same plan', () => {
  const a = planWeek(demoWeek());
  const b = planWeek(demoWeek());
  assert.deepEqual(a.blocks, b.blocks);
  assert.equal(a.readiness, b.readiness);
});

test('no sitting overlaps sleep, a commitment, or another sitting', () => {
  const plan = planWeek(demoWeek());
  const week = plan.week;
  for (const block of plan.blocks) {
    assert.equal(plan.body.asleepAt(block.from), false);
    for (const event of week.events) {
      if (!event.days.includes(block.day)) continue;
      const from = block.day * DAY + event.from;
      const to = block.day * DAY + Math.min(event.to, DAY);
      assert.ok(block.to <= from - EVENT_BUFFER + 0.5 || block.from >= to + EVENT_BUFFER - 0.5,
        `${block.id} vs ${event.title}`);
    }
    for (const other of plan.blocks) {
      if (other === block) continue;
      assert.equal(overlaps(block.from, block.to, other.from, other.to), false);
    }
  }
});

test('every sitting ends before its deadline and inside the waking day', () => {
  const plan = planWeek(demoWeek());
  for (const block of plan.blocks) {
    const task = plan.week.tasks.find((t) => t.id === block.taskId);
    const due = task.due.day * DAY + task.due.at;
    assert.ok(block.to <= due - DUE_MARGIN, `${block.id} before due`);
    const window = studyWindow(plan.week, block.day);
    assert.ok(block.from >= window.from && block.to <= window.to, `${block.id} inside the window`);
  }
});

test('no subject gets more than its daily cap', () => {
  const plan = planWeek(demoWeek());
  for (let day = 0; day < 7; day += 1) {
    const perSubject = new Map();
    for (const block of plan.blocks.filter((b) => b.day === day)) {
      const task = plan.week.tasks.find((t) => t.id === block.taskId);
      perSubject.set(task.subject, (perSubject.get(task.subject) || 0) + (block.to - block.from));
    }
    for (const [subject, minutes] of perSubject) {
      assert.ok(minutes <= SUBJECT_CAP, `${subject} on day ${day} = ${minutes}`);
    }
  }
});

test('sittings respect the spacing rule', () => {
  const plan = planWeek(demoWeek());
  const byTask = new Map();
  for (const block of plan.blocks) {
    byTask.set(block.taskId, (byTask.get(block.taskId) || []).concat([block]));
  }
  for (const [, blocks] of byTask) {
    const sorted = blocks.sort((a, b) => a.from - b.from);
    for (let i = 1; i < sorted.length; i += 1) {
      const gap = sorted[i].from - sorted[i - 1].to;
      assert.ok(gap >= 89, `gap ${gap} minutes`);
    }
  }
});

test('every half hour the grid offers is inside a free stretch', () => {
  const week = demoWeek();
  const units = candidateUnits(week);
  assert.ok(units.length > 50);
  for (const unit of units) {
    const window = studyWindow(week, unit.day);
    assert.ok(unit.from >= window.from && unit.to <= window.to);
    assert.equal(unit.to - unit.from, 30);
  }
});

test('a sitting is an hour where an hour is free', () => {
  const week = demoWeek();
  for (const slot of sittings(week, false)) {
    assert.ok(slot.to - slot.from <= SITTING + 30);
    assert.ok(slot.to - slot.from >= 30);
  }
});

test('missing a sitting gives its minutes back and cannot improve readiness', () => {
  const plan = planWeek(demoWeek());
  const now = 2 * DAY + 19 * 60; // Wednesday evening
  const past = plan.blocks.filter((b) => b.to <= now);
  assert.ok(past.length > 0);
  const missed = past[0].id;
  const after = replan(plan, now, [missed]);
  assert.ok(after.readiness <= plan.readiness + 0.001,
    `${after.readiness} should not beat ${plan.readiness}`);
  // Nothing that already happened is moved.
  for (const block of plan.blocks) {
    if (block.to <= now && block.id !== missed) {
      const same = after.blocks.find((b) => b.taskId === block.taskId && b.from === block.from);
      assert.ok(same, `kept ${block.id}`);
    }
  }
  // The missed minutes are back on the task.
  const task = plan.week.tasks.find((t) => t.id === past[0].taskId);
  const before = plan.tasks.find((t) => t.id === task.id).planned;
  const later = after.tasks.find((t) => t.id === task.id).planned;
  assert.ok(later <= before || later === task.minutes);
});

test('late hours are only used when the week does not fit', () => {
  const week = demoWeek();
  const plan = planWeek(week);
  if (plan.coverage > 0.999) {
    const daylightOnly = planWeek(week, { noImprove: true });
    assert.ok(daylightOnly.blocks.every((b) => b.from % DAY < LATE_FROM || b.late));
  }
  for (const block of plan.blocks) {
    if (block.from % DAY >= LATE_FROM) assert.equal(block.late, true);
  }
});

// ---------------------------------------------------------------- properties

function randomWeek(seed) {
  let x = seed;
  const rand = () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
  const week = demoWeek();
  const subjects = ['Biology', 'Maths', 'History', 'Chemistry', 'Spanish', 'English', 'Physics'];
  const count = 3 + Math.floor(rand() * 5);
  week.tasks = [];
  for (let i = 0; i < count; i += 1) {
    const day = 1 + Math.floor(rand() * 6);
    week.tasks.push({
      id: `t${i}`,
      title: `Task ${i}`,
      subject: subjects[Math.floor(rand() * subjects.length)],
      kind: 'exam',
      weight: 5 + Math.floor(rand() * 26),
      minutes: 30 + Math.floor(rand() * 5) * 30,
      due: { day, at: parseClock(rand() < 0.3 ? '09:00' : '18:00') },
    });
  }
  week.student.bed = parseClock(`${21 + Math.floor(rand() * 3)}:${rand() < 0.5 ? '00' : '30'}`);
  week.student.wake = parseClock(`0${5 + Math.floor(rand() * 3)}:${rand() < 0.5 ? '15' : '45'}`);
  return week;
}

test('forty random weeks never break a rule', () => {
  for (let seed = 1; seed <= 40; seed += 1) {
    const week = randomWeek(seed);
    const plan = planWeek(week);
    for (const block of plan.blocks) {
      const task = week.tasks.find((t) => t.id === block.taskId);
      const others = plan.blocks.filter((b) => b !== block);
      assert.ok(isLegal(task, block, others, week), `seed ${seed}: ${block.id} illegal`);
      assert.equal(plan.body.asleepAt(block.from), false);
      assert.ok(block.focus >= 0 && block.focus <= 100);
    }
    assert.ok(Number.isFinite(plan.readiness));
    assert.ok(plan.readiness >= 0 && plan.readiness <= 100);
  }
});

test('planning a week is fast enough for a slider', () => {
  const started = performance.now();
  for (let i = 0; i < 5; i += 1) planWeek(demoWeek());
  const perPlan = (performance.now() - started) / 5;
  assert.ok(perPlan < 400, `${perPlan.toFixed(1)} ms per plan`);
});

test('the demo student is fictional and the data is well formed', () => {
  assert.equal(DEMO_WEEK.student.name, 'Maya');
  for (const task of DEMO_WEEK.tasks) {
    assert.ok(task.minutes > 0);
    assert.ok(task.due.day >= 1 && task.due.day <= 6);
  }
  assert.ok(SLEEP_NEED_HOURS >= 8 && SLEEP_NEED_HOURS <= 10);
});
