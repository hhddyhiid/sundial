import { h } from '../ui/dom.js';
import { DAY_NAMES, DAY_SHORT, clockText, minuteOfDay, durationText } from '../engine/time.js';

function bandClass(focus) {
  if (focus >= 75) return 'f4';
  if (focus >= 60) return 'f3';
  if (focus >= 45) return 'f2';
  return 'f1';
}

export function weekView(ctx) {
  const { state } = ctx;
  const { plan } = state;
  const hours = Array.from({ length: 24 }, (_, i) => i);

  const grid = h('table', { class: 'heat' },
    h('caption', {}, 'The week as 168 hours. Colour is the focus score; the dark outline is a booked sitting.'),
    h('thead', {}, h('tr', {},
      h('th', { scope: 'col' }, 'Day'),
      hours.map((hour) => h('th', { scope: 'col', class: hour % 6 === 0 ? 'hour major' : 'hour' },
        hour % 3 === 0 ? String(hour).padStart(2, '0') : '')))),
    h('tbody', {}, Array.from({ length: 7 }, (_, day) => h('tr', {},
      h('th', { scope: 'row' }, DAY_SHORT[day]),
      hours.map((hour) => {
        const focus = Math.round(plan.body.meanFocus(day * 1440 + hour * 60, day * 1440 + hour * 60 + 60));
        const block = plan.blocks.find((b) => b.day === day
          && minuteOfDay(b.from) < (hour + 1) * 60 && minuteOfDay(b.to) > hour * 60);
        const event = plan.week.events.find((e) => e.days.includes(day) && e.from < (hour + 1) * 60 && e.to > hour * 60);
        const classes = ['cell', bandClass(focus)];
        if (block) classes.push('booked');
        if (block && block.late) classes.push('late');
        if (event && event.kind === 'class') classes.push('school');
        const label = `${DAY_NAMES[day]} ${String(hour).padStart(2, '0')}:00 — focus ${focus}`
          + (block ? `, ${block.title}` : '')
          + (event ? `, ${event.title}` : '');
        return h('td', { class: classes.join(' '), title: label, 'aria-label': label });
      })))));

  return h('section', { class: 'view view-week' },
    h('header', { class: 'page-head' },
      h('p', { class: 'eyebrow' }, 'The week'),
      h('h1', {}, 'Where the hours go'),
      h('p', { class: 'lede' }, 'Every hour of the week is coloured by what it is worth to your body clock. The book plan only has the unclaimed hours to work with.')),

    h('div', { class: 'card' }, grid,
      h('ul', { class: 'legend' },
        h('li', {}, h('span', { class: 'key f4' }), '75+ focus'),
        h('li', {}, h('span', { class: 'key f3' }), '60–74'),
        h('li', {}, h('span', { class: 'key f2' }), '45–59'),
        h('li', {}, h('span', { class: 'key f1' }), 'under 45'),
        h('li', {}, h('span', { class: 'key school' }), 'school'),
        h('li', {}, h('span', { class: 'key booked' }), 'booked sitting'))),

    h('div', { class: 'card' },
      h('h2', {}, 'What each task gets'),
      h('table', { class: 'task-table' },
        h('thead', {}, h('tr', {},
          h('th', {}, 'Task'), h('th', {}, 'Needs'), h('th', {}, 'Booked'),
          h('th', {}, 'Sittings'), h('th', {}, 'Recall at deadline'))),
        h('tbody', {}, plan.tasks.map((task) => h('tr', {},
          h('th', { scope: 'row' }, task.title),
          h('td', {}, durationText(task.needed)),
          h('td', {}, durationText(task.planned)),
          h('td', {}, String(task.blocks.length)),
          h('td', {}, `${Math.round(task.recall * 100)}%`))))),
      h('p', { class: 'muted' }, 'Recall is the model’s estimate at the moment the work is due — not a grade, and not a promise.')),
  );
}
