// The 24-hour dial.
//
// One circle holds the whole day: the night you sleep, the hours school already
// owns, the curve of what an hour is worth, and the evenings the plan uses.
// It is drawn as SVG so it scales, prints and recolours with the theme, and it
// always ships with a text table beside it — see textTable() — because a chart
// that cannot be read aloud is not finished.

import { svg, h } from './dom.js';
import { DAY, minuteOfDay, DAY_NAMES } from '../engine/time.js';

const SIZE = 360;
const C = SIZE / 2;
const R_OUT = 150; // outer edge of the night band
const R_NIGHT_IN = 134;
const R_EVENT_OUT = 130;
const R_EVENT_IN = 116;
const R_STUDY_OUT = 112;
const R_STUDY_IN = 88;
const R_CURVE_OUT = 80;
const R_CURVE_IN = 16;

function angle(minute) {
  // 00:00 at the top, clockwise.
  return (minute / DAY) * Math.PI * 2 - Math.PI / 2;
}

function polar(r, minute) {
  const a = angle(minute);
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
}

function arcPath(rOut, rIn, from, to) {
  const large = to - from > DAY / 2 ? 1 : 0;
  const [x1, y1] = polar(rOut, from);
  const [x2, y2] = polar(rOut, to);
  const [x3, y3] = polar(rIn, to);
  const [x4, y4] = polar(rIn, from);
  return [
    `M ${x1.toFixed(2)} ${y1.toFixed(2)}`,
    `A ${rOut} ${rOut} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`,
    `L ${x3.toFixed(2)} ${y3.toFixed(2)}`,
    `A ${rIn} ${rIn} 0 ${large} 0 ${x4.toFixed(2)} ${y4.toFixed(2)}`,
    'Z',
  ].join(' ');
}

/** Segments (from,to) of a day, merged, for one ring. */
function segments(ranges) {
  const out = [];
  for (const [from, to] of ranges.slice().sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else out.push([from, Math.max(to, from + 1)]);
  }
  return out;
}

export function dial({ plan, day, blocks, sleep, events, now }) {
  const el = svg('svg', {
    viewBox: `0 0 ${SIZE} ${SIZE}`,
    class: 'dial',
    role: 'img',
    'aria-label': `${DAY_NAMES[day]} at a glance: sleep, school and the study sittings the plan books.`,
  });

  // Hour ticks.
  for (let hour = 0; hour < 24; hour += 1) {
    const [x1, y1] = polar(R_OUT + 2, hour * 60);
    const [x2, y2] = polar(R_OUT + (hour % 6 === 0 ? 12 : 6), hour * 60);
    el.append(svg('line', {
      x1, y1, x2, y2, class: hour % 6 === 0 ? 'tick tick-major' : 'tick', 'stroke-width': 1,
    }));
    if (hour % 6 === 0) {
      const [tx, ty] = polar(R_OUT + 24, hour * 60);
      const label = svg('text', {
        x: tx, y: ty, class: 'tick-label', 'text-anchor': 'middle', 'dominant-baseline': 'middle',
      });
      label.textContent = String(hour).padStart(2, '0');
      el.append(label);
    }
  }

  // Night.
  for (const [from, to] of segments(sleep)) {
    el.append(svg('path', { d: arcPath(R_OUT, R_NIGHT_IN, from, to), class: 'ring ring-night' }));
  }
  // Commitments.
  const commitments = events.flatMap((event) => (event.days.includes(day)
    ? [[event.from, Math.min(event.to, DAY)]]
    : []));
  for (const [from, to] of segments(commitments)) {
    el.append(svg('path', { d: arcPath(R_EVENT_OUT, R_EVENT_IN, from, to), class: 'ring ring-event' }));
  }
  // Study sittings.
  for (const block of blocks) {
    const from = minuteOfDay(block.from);
    const to = minuteOfDay(block.to) || DAY;
    const target = block.late ? 'ring-late' : 'ring-study';
    el.append(svg('path', { d: arcPath(R_STUDY_OUT, R_STUDY_IN, from, to), class: `ring ${target}` }));
  }
  // Background circles.
  el.append(svg('circle', { cx: C, cy: C, r: R_STUDY_IN - 8, class: 'ring-bg' }));

  // The focus curve, filled inwards: the shape of the day's usable attention.
  const outer = [];
  const inner = [];
  for (let m = 0; m <= DAY; m += 5) {
    const value = plan.body.focusAt(day * DAY + (m % DAY));
    const r = R_CURVE_IN + (value / 100) * (R_CURVE_OUT - R_CURVE_IN);
    outer.push(polar(r, m));
    inner.push(polar(R_CURVE_IN, m));
  }
  el.append(svg('path', {
    d: `M ${outer.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L ')} L ${
      inner.reverse().map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L ')} Z`,
    class: 'focus-area',
  }));

  // Where the day actually is.
  if (typeof now === 'number') {
    const at = minuteOfDay(now);
    const [x, y] = polar(R_OUT + 2, at);
    const [x0, y0] = polar(R_CURVE_IN - 4, at);
    el.append(svg('line', { x1: x0, y1: y0, x2: x, y2: y, class: 'now-mark' }));
    const [lx, ly] = polar(R_OUT + 14, at);
    const label = svg('text', {
      x: lx, y: ly, class: 'now-label', 'text-anchor': 'middle', 'dominant-baseline': 'middle',
    });
    label.textContent = 'now';
    el.append(label);
  }

  return el;
}

/**
 * The dial as a table: one row per hour, in words.  Screen readers get the same
 * information, and a reader who prefers text can skip the picture entirely.
 */
export function textTable({ plan, day, blocks, sleep, events }) {
  const rows = [];
  for (let hour = 0; hour < 24; hour += 1) {
    const from = hour * 60;
    const to = from + 60;
    const asleep = sleep.some(([a, b]) => from < b && a < to);
    const busy = events.filter((e) => e.days.includes(day) && from < e.to && e.from < to).map((e) => e.title);
    const study = blocks.filter((b) => minuteOfDay(b.from) < to && minuteOfDay(b.to) > from);
    const focus = Math.round(plan.body.meanFocus(day * DAY + from, day * DAY + to));
    const parts = [];
    if (asleep) parts.push('asleep');
    for (const title of busy) parts.push(title);
    for (const block of study) parts.push(`${block.subject} (${block.focus}/100)`);
    rows.push(h('tr', {},
      h('th', { scope: 'row' }, `${String(hour).padStart(2, '0')}:00`),
      h('td', {}, parts.length ? parts.join(', ') : 'free'),
      h('td', { class: 'num' }, String(focus))));
  }
  return h('details', { class: 'text-alt' },
    h('summary', {}, 'The same day as a table'),
    h('table', {},
      h('caption', {}, `${DAY_NAMES[day]}, hour by hour (focus is that hour's average, 0–100)`),
      h('thead', {}, h('tr', {}, h('th', {}, 'Hour'), h('th', {}, 'What happens'), h('th', {}, 'Focus'))),
      h('tbody', {}, rows)));
}

export function legend() {
  const item = (cls, text) => h('li', {}, h('span', { class: `key ${cls}` }), text);
  return h('ul', { class: 'legend' },
    item('key-night', 'Sleep'),
    item('key-event', 'Committed'),
    item('key-study', 'Study'),
    item('key-late', 'Late (after 21:00)'));
}
