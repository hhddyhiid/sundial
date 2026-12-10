// Plain language for the numbers.
//
// The rule for every string in this file: a student should be able to read it
// out loud and a teacher should not be able to call it marketing.

import { DAY_NAMES, clockText, durationText, minuteOfDay } from './time.js';

export function focusBand(focus) {
  if (focus >= 78) return 'one of your best hours';
  if (focus >= 60) return 'a good hour';
  if (focus >= 45) return 'a slow hour';
  return 'a tired hour';
}

function ordinal(n) {
  const suffix = ['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n] || 'th';
  return `${n}${suffix}`;
}

export function blockReason(block, plan) {
  const day = DAY_NAMES[block.day];
  const when = `${day} ${clockText(block.from)}–${clockText(block.to)}`;
  const peers = plan.blocks.filter((b) => b.day === block.day).sort((a, b) => b.focus - a.focus);
  const rank = peers.indexOf(block) + 1;
  const bestHour = plan.body.bestHour(block.day);
  const task = plan.tasks.find((t) => t.id === block.taskId);
  if (block.late) {
    return `${when} is after 21:00. The week does not fit in daylight, so this hour is booked and marked — it is worth about half of ${clockText(
      bestHour.minuteOfDay,
    )} (focus ${Math.round(bestHour.focus)}).`;
  }
  if (peers.length === 1) {
    return `${when} is the only free stretch ${day} leaves you (focus ${block.focus}/100; the day peaks at ${Math.round(
      bestHour.focus,
    )}).`;
  }
  if (rank === 1) {
    return `${when} is the best free hour of ${day} (focus ${block.focus}/100, against a day that peaks at ${Math.round(
      bestHour.focus,
    )}).`;
  }
  if (block.focus < 45) {
    return `${when} is a tired hour (focus ${block.focus}/100) — it is booked for ${
      task ? task.subject : 'this subject'
    } because the sharper hours went to what is due sooner or counts more.`;
  }
  return `${when} is the ${ordinal(rank)} best of the day's ${peers.length} sittings (focus ${block.focus}/100); the sharper hours went to what is due sooner or counts more.`;
}

export function taskLine(task) {
  const coverage = Math.round(task.coverage * 100);
  const recall = Math.round(task.recall * 100);
  if (coverage < 100) {
    return `${Math.round(task.planned / 60 * 10) / 10} h booked of ${durationText(task.needed)} — ${100 - coverage}% short`;
  }
  return `${durationText(task.planned)} booked · recall at the deadline ${recall}%`;
}

export function headline(plan) {
  const readiness = Math.round(plan.readiness);
  if (plan.coverage < 0.999) {
    return {
      title: `${readiness}% ready — and ${Math.round((1 - plan.coverage) * 100)}% of the work does not fit`,
      body: 'The constraint is hours, not effort: the week has no more usable time. Cutting something is cheaper than pretending.',
    };
  }
  if (plan.lateCount > 0) {
    return {
      title: `${readiness}% ready, with ${plan.lateCount} late ${plan.lateCount === 1 ? 'sitting' : 'sittings'}`,
      body: 'Everything is booked, but part of it is after 21:00 — worth about half an hour at your peak. Moving a deadline is the cheaper trade.',
    };
  }
  return {
    title: `${readiness}% ready`,
    body: 'Every task has the minutes it needs, in the hours your body can use them.',
  };
}

export function peakLine(plan, day) {
  const best = plan.body.bestHour(day);
  const value = Math.round(best.focus);
  const dip = (() => {
    let worst = { minuteOfDay: 0, focus: 999 };
    for (let m = 8 * 60; m < 22 * 60; m += 15) {
      const f = plan.body.focusAt(day * 1440 + m);
      if (f < worst.focus) worst = { minuteOfDay: m, focus: f };
    }
    return worst;
  })();
  return `Your best hour today starts around ${clockText(best.minuteOfDay)} (focus ${value}); the slowest is ${clockText(
    dip.minuteOfDay,
  )} (focus ${Math.round(dip.focus)}). ${
    value - dip.focus >= 20 ? 'That gap is the whole point of the plan.' : 'A flat day — plan by subject, not by clock.'
  }`;
}

export function sleepLine(plan, day) {
  const debt = plan.body.debtAt(day * 1440 + 12 * 60);
  const hours = Math.floor(debt);
  const minutes = Math.round((debt - hours) * 60);
  if (debt < 0.5) return 'Sleep debt is clear — the model gives you the full rhythm today.';
  return `Sleep debt ${hours ? `${hours} h ` : ''}${minutes} min: it is already costing you up to ${Math.round(
    Math.min(22, debt * 11),
  )}% of the rhythm below.`;
}

export function minuteLabel(minute) {
  return clockText(minuteOfDay(minute));
}
