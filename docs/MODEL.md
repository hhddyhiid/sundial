# The model, honestly

Every number the plan uses is in this file. Where a value comes from published
work it says so; where it is this project's own choice it says that too, because
the difference is what a reader is entitled to know.

## 1. Time

Every instant is an integer number of minutes since Monday 00:00 of the planned
week (`0 … 10079`). A day is 1440 minutes. No dates, no timezones, no
daylight-saving rules — which is why the tests can assert exact minute values.

Bedtimes written before noon (`00:30`) mean the next calendar day.

## 2. Process C: the circadian rhythm

`app/engine/body.js` holds twelve anchors — hour of day → relative alertness:

| Hour | 00 | 01.5 | 04 | 06.5 | 08.5 | 10.5 | 12 | 14.5 | 16 | 17.5 | 19.5 | 22 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Alertness | .40 | .30 | .22 | .46 | .78 | .94 | .78 | .56 | .68 | .88 | .74 | .54 |

Between anchors the curve is a **monotone cubic** (Fritsch–Carlson). A plain cubic
spline would overshoot and invent an alertness peak between two anchors; the
monotone variant cannot, and a test checks it.

The anchors are this project's approximation of a typical 15-year-old's
subjective alertness. They are the number to argue with first.

## 3. Process S: sleep pressure

```
awake :  dS/dt = (1 − S) / 18.2 h        (Borbély 1984, rising limb)
asleep:  dS/dt = −S / 4.2 h              (Borbély 1984, falling limb)
```

Simulated minute by minute from two nights before the week so the first morning
is not an artefact of the starting value. About 14,000 steps, ~5 ms.

## 4. Focus

```
sleepFactor(S) = clamp(1.06 − 0.75·S, 0.35, 1)
inertia        = 1 − 0.25·e^(−minutesSinceWake / 10)      (first 30 minutes only)
debtPenalty    = min(0.22, sleepDebtHours · 0.11)
focus(t)       = 100 · alertness(clock) · sleepFactor · inertia · (1 − debtPenalty)
```

Sleep debt is settled at each waking against **8.0 h** (AASM recommends 8–10 h
for teenagers), keeps 55 % of yesterday's debt, and never removes more than 22 %
of the rhythm. The constants `0.75`, `0.35`, `0.25` and `0.11` are this
project's choices.

## 5. Memory

```
recall(t) = e^(−(t − last) / S)
S′ = min(520, S · (1 + 0.75 · dose · (1 − e^(−gap / S))))
dose = min(2, 0.6 + minutes / 50)
```

* `S` — strength in hours; starts at 26 h for a topic just learned, capped at
  520 h (three weeks of retention).
* `gap` — hours since the last sitting. `dose` makes a 30-minute sitting a
  sitting and a 60-minute sitting slightly more.
* The brackets go to zero as `gap` goes to zero: **spacing is a consequence of
  the formula, not a rule bolted on.**

## 6. What a sitting is worth

```
value(task, sitting) = Δrecall(deadline) · (0.35 + 0.65·focus/100)
                       · urgency · weight · latePenalty · completionBonus
urgency          = 1 + 0.9·e^(−daysLeft / 2)
weight           = 0.6 + 0.8·(task.weight / maxWeight)
latePenalty      = 0.55 before 21:00, else 1
completionBonus  = 1.15 when the sitting finishes the task
```

## 7. How a week is planned

1. **Grid.** Enumerate every free half hour: inside `wake + 60 … bed − 30`, not
   within 10 minutes of a commitment.
2. **Sittings.** Cut each free stretch into sittings of 60 minutes (a tail under
   30 minutes is folded in).
3. **Backwards from each deadline.** Tasks are served in deadline order. For one
   task the latest legal sitting before its deadline is taken first, then the
   sitting before that, keeping at least 4 h between two sittings of one subject
   (90 min inside the last 1.2 days). Working backwards is what puts the last
   review close to the deadline, where it is worth most.
4. **Late hours.** If coverage is still under 90 %, the same pass is run again
   with the hours after 21:00 open at 55 % value; the late plan is kept only if
   it is actually better, and every late sitting is marked.
5. **Swaps.** Pairwise swaps of *which task* occupies a booked hour are tried and
   kept when readiness rises — the shape of the week never changes, only who
   sits where.
6. **Replan.** After "I did not do it": keep sittings that already happened, hand
   the missed minutes back to the task, and plan again from now.

The planner contains no random numbers. The same week always produces the same
plan, byte for byte, which is what makes the tests and the demo video repeatable.

## 8. Hard constraints (each has a test)

| Constraint | Value |
|---|---|
| Waking window | wake + 60 min … bed − 30 min |
| Commitment buffer | 10 min either side |
| Per subject per day | ≤ 100 min |
| Same subject, two sittings | ≥ 240 min (≥ 90 min within 1.2 days of the deadline) |
| Before the deadline | ends ≥ 20 min early |
| One sitting | 60 min, ≤ 90 |
| Late | only after 21:00, only when needed, always marked |
| No overlap | sleep, commitments, other sittings |

## 9. Readiness

```
per task:  readiness = 100 · recall(deadline) · min(1, booked / needed)
overall:   Σ weight·readiness / Σ weight
```

It is a weighted average of "how much you would remember at the moment it is
due", capped by how much of the work is actually booked. It is not a grade.

## 10. Known limits

* No personalisation: the anchors and constants are one model of a typical
  teenager, not a measurement of this one.
* Sleep debt only shrinks overnight; naps are not modelled.
* The planner optimises one week in isolation; a term's worth of material is
  outside it.
* Recall is not learning: the curve says whether the material is retrievable,
  not whether it was understood.
