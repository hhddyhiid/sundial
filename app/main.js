// Entry point: state, routing, and the three things a user can do.
//
//   * read today (and why each sitting is where it is)
//   * look at the week
//   * say what happened — did it / did not do it — and get the rest replanned
//
// Everything else is derived. There is no backend and no network call.

import { planWeek, replan } from './engine/plan.js';
import { demoWeek } from './engine/week.js';
import { parseDate, mondayOf, dateText, addDays } from './engine/time.js';
import { clear } from './ui/dom.js';
import { todayView } from './views/today.js';
import { weekView } from './views/week.js';
import { planView } from './views/plan.js';
import { howView } from './views/how.js';

const params = new URLSearchParams(window.location.search);
const week = demoWeek();
if (params.get('week')) week.startDate = params.get('week');

function weekdayIndex(date) {
  return (date.getUTCDay() + 6) % 7;
}

function demoNow() {
  return 0 * 1440 + 16 * 60 + 5; // Monday 16:05 — fixed, so the screenshots hold still
}

function parseNow(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(text || '');
  if (!m) return null;
  const date = parseDate(`${m[1]}-${m[2]}-${m[3]}`);
  const start = mondayOf(parseDate(week.startDate));
  const days = Math.round((date.getTime() - start.getTime()) / 86400000);
  if (days < 0 || days > 6) return null;
  return days * 1440 + Number(m[4] || 0) * 60 + Number(m[5] || 0);
}

const state = {
  week,
  plan: planWeek(week),
  baseline: null,
  now: parseNow(params.get('now')) ?? demoNow(),
  missed: [],
  done: [],
  last: null,
  notice: null,
  settings: loadSettings(),
};
state.baseline = state.plan;

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem('sundial.settings') || '{}');
    return { large: Boolean(saved.large), contrast: Boolean(saved.contrast), spacing: Boolean(saved.spacing) };
  } catch {
    return { large: false, contrast: false, spacing: false };
  }
}

function saveSettings() {
  try { localStorage.setItem('sundial.settings', JSON.stringify(state.settings)); } catch { /* private mode */ }
  applySettings();
}

function applySettings() {
  const root = document.documentElement;
  root.classList.toggle('text-large', state.settings.large);
  root.classList.toggle('contrast', state.settings.contrast);
  root.classList.toggle('spacing', state.settings.spacing);
}

function recompute() {
  const missed = new Set(state.missed);
  const done = new Set(state.done);
  const fixed = [];
  // Sittings that are in the past and were not missed stay where they are;
  // the rest of the week is planned again around them.
  for (const block of state.baseline.blocks) {
    block.done = done.has(block.id);
    block.missed = missed.has(block.id);
    if (done.has(block.id)) fixed.push(block);
  }
  if (!state.missed.length) {
    state.plan = state.baseline;
    return state.plan;
  }
  const next = replan(state.baseline, state.now, state.missed);
  for (const block of next.blocks) {
    block.done = done.has(block.id);
    block.missed = missed.has(block.id);
    if (done.has(block.id)) fixed.push(block);
  }
  state.plan = next;
  return next;
}

const actions = {
  markMissed(id) {
    const before = state.plan.readiness;
    state.last = { missed: state.missed.slice(), done: state.done.slice() };
    if (!state.missed.includes(id)) state.missed.push(id);
    const next = recompute();
    const delta = next.readiness - before;
    const block = state.baseline.blocks.find((b) => b.id === id);
    state.notice = {
      worse: delta < -0.05,
      text: delta < -0.05
        ? `Marked "${block ? block.title : 'that sitting'}" as missed. Readiness for the week went from ${before.toFixed(0)}% to ${next.readiness.toFixed(0)}% — the ${block ? block.subject : 'subject'} still needs those minutes, and the week has less room for them now.`
        : `Marked "${block ? block.title : 'that sitting'}" as missed. Readiness stayed at ${next.readiness.toFixed(0)}%: the plan found another hour.`,
      undo: true,
    };
    render();
  },
  markDone(id) {
    state.last = { missed: state.missed.slice(), done: state.done.slice() };
    if (!state.done.includes(id)) state.done.push(id);
    state.notice = { worse: false, text: 'Marked as done. It stays in the week.', undo: true };
    recompute();
    render();
  },
  undo() {
    if (state.last) {
      state.missed = state.last.missed;
      state.done = state.last.done;
      state.last = null;
    }
    state.notice = null;
    recompute();
    render();
  },
  toggle(key) {
    state.settings[key] = !state.settings[key];
    saveSettings();
    render();
  },
};

const routes = {
  today: (ctx) => todayView(ctx),
  week: (ctx) => weekView(ctx),
  plan: (ctx) => planView(ctx),
  how: () => howView(),
};

function currentRoute() {
  const raw = (window.location.hash || '#/today').replace(/^#\/?/, '').split('?')[0];
  return routes[raw] ? raw : 'today';
}

function render() {
  const route = currentRoute();
  const app = document.getElementById('app');
  clear(app);
  app.append(routes[route]({ state, actions }));
  for (const link of document.querySelectorAll('[data-route]')) {
    const active = link.dataset.route === route;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.title = `Sundial — ${route === 'how' ? 'how it works' : route}`;
}

function wireChrome() {
  for (const button of document.querySelectorAll('[data-setting]')) {
    button.addEventListener('click', () => actions.toggle(button.dataset.setting));
  }
  window.addEventListener('hashchange', () => {
    render();
    window.scrollTo({ top: 0 });
  });
  applySettings();
  render();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireChrome);
else wireChrome();
