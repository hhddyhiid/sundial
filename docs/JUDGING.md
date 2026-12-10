# Judging sheet → evidence (self-assessment)

Written before submission so a judge does not have to reconstruct the argument.
Scores are this project's own estimate and deliberately conservative.

| Criterion (marks) | What to look at | This build's estimate |
|---|---|---|
| **Innovation and Creativity** (20) | The unit of the product is *what an hour is worth*, not *a slot in a calendar*: the dial shows the day's usable attention, and every sitting carries the recall it buys at the deadline. The "what it costs when you miss it" loop is the part no study planner does. | 15–17 |
| **Impact and Relevance** (25) | On a school day the sharpest hour (10:15, focus 74) belongs to school; by the time the evening comes, the best free hour is worth about 54. A student cannot study at their best hour — the plan says which hours are left and what they are worth. Quantified in the demo week; no claim beyond it. | 17–20 |
| **Technical Execution** (25) | Two published formulas, a deterministic planner (same week → identical plan), eight hard constraints each checked by a test, 39 tests with no dependencies, 40 random weeks, and source-level tests for the privacy claims. Replanning keeps what happened and hands the missed minutes back. | 18–21 |
| **Design and User Experience** (15) | One screen per question, a dial with a full text alternative, four one-click reading settings, AA-ish contrast, keyboard-first, 390 px with no horizontal scroll, no console errors. | 11–13 |
| **Presentation and Demo** (15) | Repo, README, `docs/MODEL.md`, this sheet, a 2-minute video walking Today → Week → miss → replan → How. Depends on the video, which is not cut yet. | 10–12 |

## Claims a judge can check in a browser

1. `node --test tests/*.test.js` — 39 tests, 0 failures, no install.
2. `python3 tools/e2e.py` — 21 browser checks, including "no request leaves the
   page" and "no console errors".
3. `docs/MODEL.md` — every constant, with the published ones marked.
4. The *How it works* page lists the hard rules and what the tool is not.
5. Try to break it: delete a task from `app/engine/week.js`, or set a deadline
   on day 0 — the tests still hold the constraints.

## Known weak points (stated, not hidden)

* **No personalisation.** The rhythm anchors are one model of a typical
  15-year-old. A real product would ask three questions at most and adjust.
* **Recall is not learning.** The curve predicts retrievability, not
  understanding; the app says so on the How page.
* **One week at a time.** Long-term spacing across a term is out of scope.
* **The demo has a single student.** A second profile, or importing a school
  timetable, would show more of the model's edge cases.
* **Accessibility is good, not audited.** Contrast was checked by hand; no
  screen-reader session with a real user has been run yet.

## Numbers in this build (2026-12-10)

| | |
|---|---|
| Tests | 39 node tests, 0 failures (engine 30, source promises 9) |
| Browser checks | 21 Playwright checks, 0 failures |
| Plan time | ~25 ms for a 6-task week (Node 22) |
| Demo week | 12 sittings, 100 % of the minutes booked, readiness 85 % |
| Page weight | ~130 KB uncompressed, no dependencies, no network requests |
