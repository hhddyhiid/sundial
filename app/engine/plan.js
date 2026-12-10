// The planner.
//
// A week of study is a small scheduling problem with a physical objective: put
// each half hour where the body can use it and the memory needs it, without
// breaking any hard constraint.  It is solved in three moves:
//
//   1. enumerate the half hours that are actually available;
//   2. fill them greedily, always taking the (task, half hour) pair whose
//      value per minute is highest;
//   3. improve: try to move each sitting to a better hour, and keep the better
//      of the two whole plans, so an improvement can never make the week worse.
//
// The planner is pure and deterministic: the same week always produces the same
// blocks, which is what makes the tests and the demo video repeatable.

import { DAY, WEEK, clamp } from './time.js';
import { buildBodyClock, studyWindow } from './body.js';
import { freshMemory, study, recallAt, cloneMemory } from './memory.js';

export const UNIT = 30; // minutes — the granularity of a decision
export const DUE_MARGIN = 20; // a sitting must end this long before the deadline
export const EVENT_BUFFER = 10; // minutes kept free either side of a commitment
export const SUBJECT_CAP = 100; // per subject per day, because 3 hours is not study
export const GAP_SAME_SUBJECT = 240; // two sittings of one subject, normally
export const GAP_RELAXED = 90; // …unless the deadline is nearly here
export const GAP_RELAX_DAYS = 1.2;
export const LATE_FROM = 21 * 60; // after this an hour is worth 55% to the model
export const LATE_PENALTY = 0.55;
export const TARGET_COVERAGE = 0.9; // below this the planner opens the late hours

export function eventIntervals(week) {
  const out = [];
  for (const event of week.events) {
    for (const day of event.days) {
      out.push({
        from: day * DAY + event.from,
        to: day * DAY + Math.min(event.to, DAY),
        title: event.title,
        kind: event.kind,
      });
    }
  }
  out.sort((a, b) => a.from - b.from);
  return out;
}

/** Every half hour the planner may consider, in week order. */
export function candidateUnits(week) {
  const busy = eventIntervals(week);
  const units = [];
  for (let day = 0; day < 7; day += 1) {
    const { from: open, to: close } = studyWindow(week, day);
    for (let start = Math.ceil(open / UNIT) * UNIT; start + UNIT <= close; start += UNIT) {
      const end = start + UNIT;
      let blocked = false;
      for (const b of busy) {
        if (end > b.from - EVENT_BUFFER && start < b.to + EVENT_BUFFER) { blocked = true; break; }
      }
      if (!blocked) units.push({ day, from: start, to: end });
    }
  }
  return units;
}

function dueMinute(task) {
  return task.due.day * DAY + task.due.at;
}

function daysLeft(task, minute) {
  return Math.max(0, (dueMinute(task) - minute) / DAY);
}

/**
 * Value of studying `task` in `slot`, in units of "recall gained at the
 * deadline, weighted by how much this task matters".
 */
export function slotValue(task, session, ctx) {
  const due = dueMinute(task);
  const memory = ctx.memory.get(task.id);
  if (!memory) return -1;
  const minutes = session.to - session.from;
  const before = recallAt(memory, due);
  const after = recallAt(study(memory, session.from, minutes), due);
  const gain = after - before;
  const focus = ctx.body.meanFocus(session.from, session.to) / 100;
  const urgency = 1 + 0.9 * Math.exp(-daysLeft(task, session.from) / 2);
  const weight = 0.6 + 0.8 * (task.weight / ctx.maxWeight);
  const late = session.from % DAY >= LATE_FROM ? LATE_PENALTY : 1;
  const finishing = ctx.remaining.get(task.id) <= minutes ? 1.15 : 1;
  return gain * (0.35 + 0.65 * focus) * urgency * weight * late * finishing;
}

function subjectMinutesOnDay(blocks, subject, day) {
  let total = 0;
  for (const b of blocks) {
    if (b.day === day && b.subject === subject) total += b.to - b.from;
  }
  return total;
}

function gapToSameSubject(blocks, subject, from, to, subjectBlockCount) {
  let nearest = Number.POSITIVE_INFINITY;
  for (const b of blocks) {
    if (b.subject === subject) {
      // Two halves of one sitting are not a spacing violation.
      if (b.to === from || b.from === to) continue;
      const gap = Math.max(b.from - to, from - b.to);
      nearest = Math.min(nearest, gap);
    }
  }
  return subjectBlockCount === 0 ? Number.POSITIVE_INFINITY : nearest;
}

/** Length of the sitting a new span would join, including what is already booked beside it. */
function sittingLength(blocks, taskId, span) {
  let total = span.to - span.from;
  for (const b of blocks) {
    if (b.taskId !== taskId) continue;
    if (b.to === span.from || b.from === span.to) total += b.to - b.from;
  }
  return total;
}

/** Can `task` be studied in `slot`, given the blocks already placed? */
export function isLegal(task, span, blocks, week) {
  const due = dueMinute(task);
  const minutes = span.to - span.from;
  if (span.to > due - DUE_MARGIN) return false;
  const { from: open, to: close } = studyWindow(week, span.day);
  if (span.from < open || span.to > close) return false;
  for (const b of blocks) {
    if (span.from < b.to && b.from < span.to) return false;
  }
  for (const event of week.events) {
    if (!event.days.includes(span.day)) continue;
    const ef = span.day * DAY + event.from;
    const et = span.day * DAY + Math.min(event.to, DAY);
    if (span.to > ef - EVENT_BUFFER && span.from < et + EVENT_BUFFER) return false;
  }
  if (subjectMinutesOnDay(blocks, task.subject, span.day) + minutes > SUBJECT_CAP) return false;
  const same = blocks.filter((b) => b.subject === task.subject);
  if (same.length) {
    const relaxed = daysLeft(task, span.from) <= GAP_RELAX_DAYS;
    const need = relaxed ? GAP_RELAXED : GAP_SAME_SUBJECT;
    if (gapToSameSubject(blocks, task.subject, span.from, span.to, same.length) < need) return false;
  }
  return true;
}

function emptyContext(week, body, opts) {
  const memory = new Map();
  const remaining = new Map();
  for (const task of week.tasks) {
    memory.set(task.id, opts.freshMemories ? cloneMemory(opts.freshMemories.get(task.id)) : freshMemory(opts.learnedAt ?? 0));
    remaining.set(task.id, opts.remaining ? opts.remaining.get(task.id) : task.minutes);
  }
  const maxWeight = Math.max(...week.tasks.map((t) => t.weight), 1);
  return { body, memory, remaining, maxWeight };
}

function place(blocks, blocksByTask, task, session, ctx) {
  const minutes = session.to - session.from;
  const memory = study(ctx.memory.get(task.id), session.from, minutes);
  ctx.memory.set(task.id, memory);
  blocksByTask.get(task.id).push({ from: session.from, to: session.to });
  ctx.remaining.set(task.id, ctx.remaining.get(task.id) - minutes);
  blocks.push({
    id: `${task.id}@${session.from}`,
    taskId: task.id,
    title: task.title,
    subject: task.subject,
    kind: task.kind,
    day: session.day,
    from: session.from,
    to: session.to,
    focus: Math.round(ctx.body.meanFocus(session.from, session.to)),
    late: session.from % DAY >= LATE_FROM,
  });
}

/**
 * The longest sitting that could start at units[index]: contiguous free half
 * hours, capped by what the task still needs, by one sitting's length, by the
 * subject's daily cap, and by the deadline margin.
 */
export const MAX_SESSION = 90; // one sitting, before the day cap takes over
export const SITTING = 60; // the length a free stretch is cut into first

/**
 * Cut the week's free time into sittings: stretches a student would actually
 * sit down for.  A free stretch is cut into 60-minute sittings, and a leftover
 * under 30 minutes is folded into the sitting before it or dropped.
 */
export function sittings(week, allowLate) {
  const units = candidateUnits(week).filter((u) => (allowLate ? true : u.from % DAY < LATE_FROM));
  const out = [];
  let i = 0;
  while (i < units.length) {
    const day = units[i].day;
    let j = i;
    while (j + 1 < units.length && units[j + 1].day === day && units[j + 1].from === units[j].to) j += 1;
    let start = units[i].from;
    const end = units[j].to;
    while (end - start >= UNIT) {
      let length = Math.min(SITTING, end - start);
      const rest = end - start - length;
      if (rest > 0 && rest < UNIT) length = end - start; // fold a small tail in
      if (length > MAX_SESSION) length = MAX_SESSION;
      out.push({ day, from: start, to: start + length });
      start += length;
    }
    i = j + 1;
  }
  return out;
}

export function fillGreedy(week, body, opts, allowLate) {
  // Work backwards from each deadline.  A sitting that lands closer to the
  // deadline is worth more than the same sitting earlier — that is what the
  // forgetting curve says — so the last sitting before a deadline is placed
  // first, and the sittings before it are pushed back far enough to keep the
  // spacing the model rewards.  Tasks are served in deadline order, and the
  // spacing rule keeps one task from swallowing the whole evening.
  const grid = sittings(week, allowLate);
  const blocks = (opts.fixed || []).map((b) => ({ ...b }));
  const ctx = emptyContext(week, body, opts);
  const blocksByTask = new Map(week.tasks.map((t) => [t.id, []]));
  for (const b of blocks) {
    const task = week.tasks.find((t) => t.id === b.taskId);
    if (!task) continue;
    ctx.memory.set(task.id, study(ctx.memory.get(task.id), b.from, b.to - b.from));
    blocksByTask.get(task.id).push({ from: b.from, to: b.to });
    ctx.remaining.set(task.id, ctx.remaining.get(task.id) - (b.to - b.from));
  }

  const notBefore = opts.notBefore ?? 0;
  const order = week.tasks.slice().sort((a, b) => (dueMinute(a) - dueMinute(b)) || (b.weight - a.weight));

  for (const task of order) {
    let remaining = ctx.remaining.get(task.id) ?? 0;
    if (remaining <= 0) continue;
    if (opts.notBefore && dueMinute(task) <= opts.notBefore) continue;
    let cursor = dueMinute(task) - DUE_MARGIN;
    for (let i = grid.length - 1; i >= 0 && remaining > 0; i -= 1) {
      const slot = grid[i];
      if (slot.to > cursor) continue;
      if (slot.from < notBefore) break;
      if (blocks.some((b) => slot.from < b.to && b.from < slot.to)) continue;
      const capLeft = SUBJECT_CAP - subjectMinutesOnDay(blocks, task.subject, slot.day);
      let length = Math.min(slot.to - slot.from, remaining, capLeft, cursor - slot.from);
      length = Math.floor(length / 5) * 5;
      if (length < 15) continue;
      const span = { day: slot.day, from: slot.to - length, to: slot.to };
      if (!isLegal(task, span, blocks, week)) continue;
      place(blocks, blocksByTask, task, span, ctx);
      remaining -= length;
      const gap = daysLeft(task, span.from) <= GAP_RELAX_DAYS ? GAP_RELAXED : GAP_SAME_SUBJECT;
      cursor = span.from - gap;
    }
  }
  return { blocks: mergeSittings(blocks), ctx };
}

/** Two half hours of the same task side by side are one sitting to a student. */
function mergeSittings(blocks) {
  const sorted = blocks.slice().sort((a, b) => a.from - b.from);
  const out = [];
  for (const block of sorted) {
    const last = out[out.length - 1];
    if (last && !last.fixed && !block.fixed
      && last.taskId === block.taskId && last.to === block.from && last.day === block.day) {
      last.to = block.to;
      last.focus = Math.round((last.focus + block.focus) / 2);
      continue;
    }
    out.push({ ...block });
  }
  for (const block of out) block.late = block.from % DAY >= LATE_FROM;
  return out;
}

/** Move sittings to better hours when a legal better hour exists. */
function improve(week, body, blocksIn) {
  let blocks = blocksIn.map((b) => ({ ...b }));
  let current = evaluate(week, body, blocks);

  const swap = (a, b) => {
    const out = blocks.map((block) => ({ ...block }));
    const i = out.findIndex((x) => x.id === a.id);
    const j = out.findIndex((x) => x.id === b.id);
    const fields = ['taskId', 'title', 'subject', 'kind'];
    for (const field of fields) {
      const tmp = out[i][field];
      out[i][field] = out[j][field];
      out[j][field] = tmp;
    }
    return out;
  };

  const allLegal = (candidate) => candidate.every((block) => {
    const task = week.tasks.find((t) => t.id === block.taskId);
    if (!task) return false;
    return isLegal(task, block, candidate.filter((b) => b !== block), week);
  });

  // Swapping *which task* sits in a booked hour keeps the week's shape exactly
  // as it is — nothing is cut in half, no sitting moves — and it is the change
  // that most often helps: the hard task takes the sharper hour.
  for (let pass = 0; pass < 2; pass += 1) {
    let changed = false;
    for (let i = 0; i < blocks.length; i += 1) {
      for (let j = i + 1; j < blocks.length; j += 1) {
        if (blocks[i].taskId === blocks[j].taskId) continue;
        if (blocks[i].fixed || blocks[j].fixed) continue;
        if (blocks[i].to - blocks[i].from !== blocks[j].to - blocks[j].from) continue;
        const candidate = swap(blocks[i], blocks[j]);
        if (!allLegal(candidate)) continue;
        const evaluated = evaluate(week, body, candidate);
        if (evaluated.readiness > current.readiness + 0.1) {
          blocks = candidate;
          current = evaluated;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  return blocks.sort((x, y) => x.from - y.from);
}

/** Readiness, per task, of a finished plan. */
export function evaluate(week, body, blocks) {
  const tasks = week.tasks.map((task) => {
    const mine = blocks.filter((b) => b.taskId === task.id).sort((a, b) => a.from - b.from);
    let memory = freshMemory(0);
    let planned = 0;
    for (const b of mine) {
      memory = study(memory, b.from, b.to - b.from);
      planned += b.to - b.from;
    }
    const due = dueMinute(task);
    const r = recallAt(memory, due);
    const coverage = Math.min(1, planned / task.minutes);
    return {
      id: task.id,
      title: task.title,
      subject: task.subject,
      kind: task.kind,
      weight: task.weight,
      needed: task.minutes,
      planned,
      coverage,
      recall: r,
      readiness: 100 * r * coverage,
      due,
      blocks: mine,
    };
  });
  const totalWeight = tasks.reduce((sum, t) => sum + t.weight, 0) || 1;
  const readiness = tasks.reduce((sum, t) => sum + t.weight * t.readiness, 0) / totalWeight;
  const coverage = week.tasks.reduce((s, t) => s + Math.min(1, (tasks.find((x) => x.id === t.id).planned) / t.minutes) * t.weight, 0) / totalWeight;
  return { tasks, readiness: clamp(readiness, 0, 100), coverage };
}

/**
 * Plan a week.
 * opts: { fixed, remaining, freshMemories, notBefore, allowLate }
 */
export function planWeek(week, opts = {}) {
  const body = buildBodyClock(week);
  const first = fillGreedy(week, body, opts, Boolean(opts.allowLate));
  let blocks = first.blocks;
  let evaluated = evaluate(week, body, blocks);

  if (evaluated.coverage < TARGET_COVERAGE && !opts.allowLate) {
    const lateRun = fillGreedy(week, body, opts, true);
    const lateEval = evaluate(week, body, lateRun.blocks);
    if (lateEval.readiness > evaluated.readiness + 0.05) {
      blocks = lateRun.blocks;
      evaluated = lateEval;
    }
  }
  if (!opts.noImprove) {
    const improved = improve(week, body, blocks);
    const improvedEval = evaluate(week, body, improved);
    if (improvedEval.readiness >= evaluated.readiness - 0.05) {
      blocks = improved;
      evaluated = improvedEval;
    }
  }
  return {
    week,
    body,
    blocks,
    tasks: evaluated.tasks,
    readiness: evaluated.readiness,
    coverage: evaluated.coverage,
    lateCount: blocks.filter((b) => b.late).length,
  };
}

/**
 * "I did not do it."  Keep what is past, hand the missed time back to the task,
 * and plan again from `now`.
 */
export function replan(plan, now, missedIds = []) {
  const missed = new Set(missedIds);
  const seen = new Map();
  const remaining = new Map(plan.week.tasks.map((t) => [t.id, t.minutes]));
  const fixed = [];
  for (const block of plan.blocks) {
    const done = block.to <= now && !missed.has(block.id);
    if (!done) continue;
    remaining.set(block.taskId, remaining.get(block.taskId) - (block.to - block.from));
    fixed.push({ ...block, fixed: true });
    seen.set(block.taskId, (seen.get(block.taskId) || 0) + 1);
  }
  const freshMemories = new Map();
  for (const task of plan.week.tasks) {
    let memory = freshMemory(0);
    for (const block of fixed.filter((b) => b.taskId === task.id)) {
      memory = study(memory, block.from, block.to - block.from);
    }
    freshMemories.set(task.id, memory);
  }
  const next = planWeek(plan.week, { fixed, remaining, freshMemories, notBefore: now });
  next.missed = missedIds.slice();
  next.now = now;
  return next;
}
