import { h } from '../ui/dom.js';
import { clockText, durationText } from '../engine/time.js';
import { RHYTHM_ANCHORS, SLEEP_NEED_HOURS } from '../engine/body.js';
import { STRENGTH_START, STRENGTH_CAP } from '../engine/memory.js';
import {
  SUBJECT_CAP, GAP_SAME_SUBJECT, DUE_MARGIN, EVENT_BUFFER, SITTING, LATE_FROM, UNIT,
} from '../engine/plan.js';

const row = (a, b) => h('tr', {}, h('th', { scope: 'row' }, a), h('td', {}, b));

export function howView() {
  return h('section', { class: 'view view-how' },
    h('header', { class: 'page-head' },
      h('p', { class: 'eyebrow' }, 'How it works'),
      h('h1', {}, 'The model, the rules, and what this is not'),
      h('p', { class: 'lede' }, 'Everything the plan decides comes from two formulas and a short list of hard rules. Nothing is learned from you, nothing is sent anywhere, and every number below is either published or stated as this project’s own assumption.')),

    h('div', { class: 'card' },
      h('h2', {}, '1 · What an hour is worth'),
      h('p', {}, 'Focus is the product of the circadian rhythm and sleep pressure — the two-process model of sleep regulation (Borbély 1982; Daan, Beersma & Borbély 1984).'),
      h('pre', { class: 'formula' }, [
        'awake :  dS/dt = (1 − S) / 18.2 h',
        'asleep:  dS/dt = −S / 4.2 h',
        'focus(t) = 100 · rhythm(clock) · sleepFactor(S) · inertia · (1 − debtPenalty)',
        'sleepFactor(S) = clamp(1.06 − 0.75·S, 0.35, 1)',
      ].join('\n')),
      h('p', {}, `The rhythm is a curve through ${RHYTHM_ANCHORS.length} anchors — a slow climb, a mid-morning peak, the after-lunch dip and a second peak in the evening — interpolated with a monotone cubic so it never invents a peak between two anchors.`),
      h('p', {}, `Sleep debt is settled every morning against ${SLEEP_NEED_HOURS} hours, keeps 55% of yesterday’s, and costs up to 22% of the rhythm when it builds up.`)),

    h('div', { class: 'card' },
      h('h2', {}, '2 · What a sitting does to memory'),
      h('p', {}, 'Each task carries one number: memory strength, in hours. Recall is a forgetting curve over it, and a sitting multiplies the strength by an amount that grows with the time since the last review — and saturates.'),
      h('pre', { class: 'formula' }, [
        `recall(t) = e^(−(t − last) / S)        S starts at ${STRENGTH_START} h, capped at ${STRENGTH_CAP} h`,
        'S′ = S · (1 + 0.75 · (1 − e^(−gap / S)))',
      ].join('\n')),
      h('p', {}, 'This is why the plan spaces subjects out instead of recommending three hours on Wednesday night: the second hour in a row is worth less than the first, and the same hour two days later is worth more.')),

    h('div', { class: 'card' },
      h('h2', {}, '3 · The hard rules'),
      h('p', {}, 'These are not preferences. The tests in tests/ check each of them against randomised weeks.'),
      h('table', { class: 'rules' },
        h('tbody', {},
          row('Never during sleep', 'a sitting must sit inside the waking window'),
          row('Never during a commitment', `${EVENT_BUFFER} minutes kept free either side of school, the bus, football, dinner`),
          row('Per subject per day', `at most ${SUBJECT_CAP} minutes — three hours on one subject is not study`),
          row('Between two sittings of one subject', `${GAP_SAME_SUBJECT} minutes, relaxed to 90 in the last 1.2 days before a deadline`),
          row('Before a deadline', `ends at least ${DUE_MARGIN} minutes early`),
          row('One sitting', `${SITTING} minutes, at most 90`),
          row('After 21:00', `only when the week does not fit otherwise, and always marked`),
          row('Granularity', `${UNIT}-minute decisions, whole minutes, no rounding drift`)))),

    h('div', { class: 'card' },
      h('h2', {}, '4 · How the plan is built'),
      h('ol', { class: 'steps' },
        h('li', {}, 'Enumerate every half hour that is not sleep or a commitment.'),
        h('li', {}, 'Cut those stretches into sittings of about an hour.'),
        h('li', {}, 'Walk the week forward. Each sitting goes to the task that gains most from it: a rise in recall at the deadline, multiplied by what the hour is worth, how close the deadline is and how much the task counts.'),
        h('li', {}, 'If less than 90% of the work fits, allow the hours after 21:00 at 55% value, and keep them only if the week really is better.'),
        h('li', {}, 'Try moving each sitting to a better hour, and keep the better of the two whole plans — an improvement can never make the week worse.'),
        h('li', {}, 'When you miss a sitting, keep what is past, hand the missed minutes back to the task, and plan again from now.'))),

    h('div', { class: 'card warn' },
      h('h2', {}, '5 · What this is not'),
      h('ul', {},
        h('li', {}, 'Not a diagnosis, a medical device, or advice about a sleep disorder. If a student is exhausted every day, the app is the wrong tool and a doctor is the right one.'),
        h('li', {}, 'Not a prediction of grades. Recall at a deadline is a model output, not a mark.'),
        h('li', {}, 'The rhythm anchors describe a typical teenager, not one particular person. There is no wearable, no questionnaire, and no personalisation yet — that is the honest limit of a browser-only app.'),
        h('li', {}, 'It cannot create hours. When a week does not fit, it says so and shows the shortfall instead of quietly scheduling 1 a.m.'))),

    h('div', { class: 'card' },
      h('h2', {}, '6 · Privacy'),
      h('ul', {},
        h('li', {}, 'No account, no server, no analytics, no cookies. The page makes no network request after it loads, and a Content-Security-Policy with connect-src ’none’ enforces that.'),
        h('li', {}, 'Only display settings (text size, contrast) are stored, in localStorage on this device. The timetable is never saved.'),
        h('li', {}, 'No secrets, no keys: the project has nothing to leak.'))),

    h('div', { class: 'card' },
      h('h2', {}, '7 · How this was made'),
      h('p', {}, 'An AI coding agent wrote most of the code, tests and copy, working from the author’s specification, design decisions and review. The author set the model, the constraints, the interface and the standards the tests hold, ran the browser checks, and can explain every formula above. No generated images, audio or video are used: the dial is SVG drawn by this code.'),
      h('p', {}, 'Sources: Borbély, A. (1982) A two process model of sleep regulation. Human Neurobiology 1:195–204. Daan, S., Beersma, D. & Borbély, A. (1984) Timing of human sleep: recovery process gated by a circadian pacemaker. American Journal of Physiology 246:R161–R178.')),

    h('div', { class: 'card quiet' },
      h('h2', {}, 'Run it yourself'),
      h('pre', { class: 'formula' }, 'python3 -m http.server 8080\n# open http://localhost:8080/\nnode --test tests/*.test.js'),
      h('p', { class: 'muted' }, `Sittings are whole minutes; the week starts Monday 00:00. Today's demo runs on a fixed week (${clockText(8 * 60)} on the first Monday) so screenshots and the video are reproducible — add ?week=YYYY-MM-DD&now=ISO to move it.`)));
}
