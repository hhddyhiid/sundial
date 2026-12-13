# Sundial

**Plan study around your body clock.**

Sundial shows what an hour of study is actually worth — from the shape of your
circadian rhythm and the sleep pressure you have built up — then books the hours
you can really use, and tells you the cost when a week does not fit.

It runs entirely in the browser: no account, no server, no network request after
the page loads, no dependencies, no build step.

## Try it

| | |
|---|---|
| Live demo | <https://check.amerb.com/sundial/> |
| Mirror (GitHub Pages) | <https://hhddyhiid.github.io/sundial/> |
| Demo video, 1:50 | <https://youtu.be/SaHCywDpxmg> |

Screenshots of every screen, including the phone layout, are in
[`docs/screenshots/`](docs/screenshots/).

| Today | Week |
|---|---|
| ![](docs/screenshots/01-today.png) | ![](docs/screenshots/02-week.png) |

| Plan | How it works |
|---|---|
| ![](docs/screenshots/04-plan.png) | ![](docs/screenshots/06-how-model.png) |

Built for **Ryze Hacks 2026** (Student Wellbeing and Productivity, Junior division).

```
python3 -m http.server 8080     # then open http://localhost:8080/
node --test tests/*.test.js     # 39 tests: engine, invariants, source promises
python3 tools/e2e.py            # 21 browser checks (needs Playwright; development only)
```

## The problem

A student who wants to revise is told the same thing by every planner: pick a
time, put a block in it. The advice ignores the two facts that decide whether
the hour works:

* **When** the hour falls. The same 40 minutes are worth roughly twice as much at
  10:00 as at 21:00, and on a school day the best hours are the ones you do not
  have.
* **What came before.** An hour the night before an exam does little; the same
  hour three days earlier, then again the night before, does much more.

Sundial makes both explicit. The number on every sitting is a real quantity:
expected recall at the deadline, multiplied by what that hour is worth to your
body, urgency and how much the task counts.

## What it does

| Screen | What it answers |
|---|---|
| **Today** | A 24-hour dial — sleep, school, and the sittings booked tonight — plus one sentence per sitting explaining why it is there |
| **Week** | All 168 hours coloured by focus, so you can see which hours school and sleep leave you, and what each task gets |
| **Plan** | The week in order, with *I did not do it*: say a sitting was missed and the rest of the week is planned again, with the cost in readiness shown |
| **How it works** | The model, the hard rules, what this is not, privacy, and the AI disclosure |

Everything is computed in the page from one demo student (Maya, 15, a normal
school week with football on Tuesday and Thursday).

## The model in one screen

Focus is the two-process model of sleep regulation (Borbély 1982; Daan,
Beersma & Borbély 1984):

```
awake :  dS/dt = (1 − S) / 18.2 h
asleep:  dS/dt = −S / 4.2 h
focus(t) = 100 · rhythm(clock) · clamp(1.06 − 0.75·S, 0.35, 1) · inertia · (1 − debtPenalty)
```

Memory is a forgetting curve with a spacing term:

```
recall(t) = e^(−(t − last) / S)      S starts at 26 h, capped at 520 h
S′ = S · (1 + 0.75 · (1 − e^(−gap / S)))
```

The spacing matters more than the arithmetic: because the gain saturates in
`gap`, two sittings an hour apart are worth much less than the same two sittings
two days apart, and the model says so without a special rule.

## The rules the plan may not break

* inside the waking window: after waking + 60 min, before bed − 30 min
* 10 minutes free either side of school, the bus, football and dinner
* at most 100 minutes per subject per day
* at least 4 hours between two sittings of one subject (relaxed to 90 minutes in
  the last 1.2 days before a deadline)
* every sitting ends 20 minutes before its deadline
* one sitting is 60 minutes, at most 90
* after 21:00 only when the week does not fit — and always marked

## Tests

`node --test tests/*.test.js` — 39 tests, no framework, no dependencies.

* engine: clock arithmetic, rhythm anchors, sleep pressure and debt, forgetting
  curve, spacing gain, monotone interpolation
* planner invariants: every sitting legal, deadlines met, per-subject cap,
  spacing, determinism, replan after a missed sitting
* 40 randomised weeks: no rule broken, readiness finite and in range
* source promises: no network calls, no `innerHTML`, no `eval`, no absolute
  URLs, no secrets, storage limited to display settings, CSP with
  `connect-src 'none'`, and the engine never touching the DOM

`python3 tools/e2e.py` drives a real Chromium: all four routes, no console
error, no external request, the dial's text table, marking a sitting missed and
undoing it, the reading settings, and no horizontal scroll at 390 px.

## What this is not

* Not a diagnosis or a medical device. If a student is exhausted every day, this
  is the wrong tool.
* Not a grade prediction. Recall at a deadline is a model output.
* The rhythm anchors describe a typical teenager; there is no wearable and no
  personalisation yet. That is the honest limit of a page with no backend.
* It cannot create hours. When a week does not fit, it says so and shows the
  shortfall instead of scheduling 1 a.m.

## AI disclosure

This project was built with substantial AI assistance. An AI coding agent wrote
most of the code, tests and copy, working from the author's specification, design
decisions and review; the author set the model, the constraints, the interface
and the standards the tests hold, ran the browser checks, and can explain every
formula above. The running app calls no AI model and no external service. No
generated images, audio or video are used — the dial is SVG drawn by this code.

## Sources

* Borbély, A. (1982). A two process model of sleep regulation. *Human
  Neurobiology* 1:195–204.
* Daan, S., Beersma, D. & Borbély, A. (1984). Timing of human sleep: recovery
  process gated by a circadian pacemaker. *American Journal of Physiology*
  246:R161–R178.

The published literature supplies the two-process *shape*. The rhythm anchors
(how alert a typical 15-year-old feels at each hour) and the memory constants are
this project's own approximations, stated as such in `app/engine/body.js` and
`app/engine/memory.js` — they are the first thing a reader should challenge.

MIT licensed. See [LICENSE](LICENSE).
