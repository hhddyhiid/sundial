import { h, clear } from '../ui/dom.js';
import { dial, textTable, legend } from '../ui/dial.js';
import { DAY_NAMES, clockText, minuteOfDay, dateText, addDays, parseDate, dayOf } from '../engine/time.js';
import { blockReason, headline, peakLine, sleepLine, focusBand, taskLine } from '../engine/explain.js';

export function todayView(ctx) {
  const { state } = ctx;
  const { plan } = state;
  const day = plan.body ? Math.min(6, Math.max(0, dayOf(state.now))) : 0;
  const blocks = plan.blocks.filter((b) => b.day === day);
  const sleep = sleepRanges(plan.week, day);
  const head = headline(plan);

  const root = h('section', { class: 'view view-today' },
    h('header', { class: 'page-head' },
      h('p', { class: 'eyebrow' }, 'Today'),
      h('h1', {}, `${DAY_NAMES[day]}, ${dayNumber(plan.week.startDate, day)}`),
      h('p', { class: 'lede' }, head.body)),

    h('div', { class: 'card headline' },
      h('p', { class: 'big-number' }, head.title),
      h('p', { class: 'muted' },
        `${plan.blocks.length} sittings over the week · ${Math.round(plan.coverage * 100)}% of the work booked`
        + (plan.lateCount ? ` · ${plan.lateCount} after 21:00` : ''))),

    h('div', { class: 'dial-block' },
      h('div', { class: 'dial-wrap' },
        dial({ plan, day, blocks, sleep, events: plan.week.events, now: state.now }),
        h('p', { class: 'dial-caption' },
          `Best hour today ${clockText(plan.body.bestHour(day).minuteOfDay)} · focus ${Math.round(plan.body.bestHour(day).focus)}/100 · `
          + `${blocks.length} ${blocks.length === 1 ? 'sitting' : 'sittings'} booked`)),
      h('div', {},
        legend(),
        textTable({ plan, day, blocks, sleep, events: plan.week.events }))),

    h('div', { class: 'card' },
      h('h2', {}, 'What the clock says'),
      h('p', {}, peakLine(plan, day)),
      h('p', {}, sleepLine(plan, day)),
      inSchoolPeak(plan, day) ? h('p', { class: 'callout' },
        `Your sharpest hour today is ${clockText(plan.body.bestHour(day).minuteOfDay)} — and school owns it. `
        + 'That is the problem this plan is built around: you cannot study at your best hour on a school day, '
        + 'so the question is which hours are left and what they are worth.') : null),

    h('div', { class: 'card' },
      h('h2', {}, blocks.length ? `Today's sittings (${blocks.length})` : 'Nothing booked today'),
      blocks.length
        ? h('ul', { class: 'blocks' }, blocks.map((block) => h('li', { class: 'block' },
          h('div', { class: 'block-head' },
            h('span', { class: 'block-time' }, `${clockText(block.from)}–${clockText(block.to)}`),
            h('span', { class: 'block-title' }, block.title),
            h('span', { class: `pill ${block.late ? 'pill-late' : ''}` }, `focus ${block.focus}`)),
          h('p', { class: 'block-why' }, blockReason(block, plan)))))
        : h('p', { class: 'muted' }, 'This day has no free hour the constraints allow. The week plan shows what moved.')),

    h('div', { class: 'card quiet' },
      h('h2', {}, 'The week, by task'),
      h('ul', { class: 'tasks' }, plan.tasks.map((task) => h('li', {},
        h('span', { class: 'task-title' }, task.title),
        h('span', { class: 'task-meta' }, taskLine(task)))))));

  return root;
}

function dayNumber(startDate, day) {
  const d = addDays(parseDate(startDate), day);
  return dateText(d).slice(5).replace('-', '/');
}

function inSchoolPeak(plan, day) {
  const best = plan.body.bestHour(day).minuteOfDay;
  return plan.week.events.some((e) => e.days.includes(day) && e.kind === 'class' && best >= e.from && best < e.to);
}

export function sleepRanges(week, day) {
  const weekend = day >= 5;
  const wake = weekend ? week.student.weekendWake : week.student.wake;
  const bed = weekend ? week.student.weekendBed : week.student.bed;
  const ranges = [[0, wake]];
  if (bed < 1440) ranges.push([bed, 1440]);
  else ranges.push([bed, 1440]);
  return ranges;
}

export { clear };
