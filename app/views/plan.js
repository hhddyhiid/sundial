import { h } from '../ui/dom.js';
import { DAY_NAMES, clockText, durationText, dayOf } from '../engine/time.js';
import { blockReason } from '../engine/explain.js';

export function planView(ctx) {
  const { state, actions } = ctx;
  const { plan } = state;
  const today = dayOf(state.now);

  const banner = state.notice ? h('div', { class: `banner ${state.notice.worse ? 'banner-worse' : ''}`, role: 'status' },
    h('p', {}, state.notice.text),
    state.notice.undo ? h('button', { type: 'button', class: 'link', onclick: actions.undo }, 'Undo') : null) : null;

  const days = Array.from({ length: 7 }, (_, day) => {
    const blocks = plan.blocks.filter((b) => b.day === day).sort((a, b) => a.from - b.from);
    return h('section', { class: `day ${day === today ? 'day-today' : ''}` },
      h('h2', {}, DAY_NAMES[day], day === today ? h('span', { class: 'pill' }, 'today') : null),
      blocks.length
        ? h('ul', { class: 'blocks' }, blocks.map((block) => {
          const past = block.to <= state.now;
          return h('li', { class: `block ${block.done ? 'is-done' : ''} ${block.missed ? 'is-missed' : ''}` },
            h('div', { class: 'block-head' },
              h('span', { class: 'block-time' }, `${clockText(block.from)}–${clockText(block.to)}`),
              h('span', { class: 'block-title' }, block.title),
              h('span', { class: 'muted small' }, durationText(block.to - block.from)),
              h('span', { class: `pill ${block.late ? 'pill-late' : ''}` }, `focus ${block.focus}`)),
            h('p', { class: 'block-why' }, blockReason(block, plan)),
            past && !block.done && !block.missed
              ? h('div', { class: 'block-actions' },
                h('button', { type: 'button', class: 'ghost', onclick: () => actions.markDone(block.id) }, 'Did it'),
                h('button', { type: 'button', class: 'ghost danger', onclick: () => actions.markMissed(block.id) }, 'I did not do it'))
              : null);
        }))
        : h('p', { class: 'muted' }, 'No sittings this day.'));
  });

  return h('section', { class: 'view view-plan' },
    h('header', { class: 'page-head' },
      h('p', { class: 'eyebrow' }, 'The plan'),
      h('h1', {}, 'Seven days, in order'),
      h('p', { class: 'lede' }, 'Each sitting says why it is where it is. If you miss one, say so: the rest of the week is planned again, and the plan tells you what it cost.')),
    banner,
    h('div', { class: 'days' }, days));
}
