// Memory.
//
// One number per task: its memory *strength* in hours, meaning the time
// constant of the forgetting curve.  Recall at time t is exp(-(t - last)/S).
//
// Studying does not "add points"; it multiplies the strength, and the
// multiplier grows with the time since the last review and saturates:
//
//   S' = min(520 h, S · (1 + 0.75 · (1 - e^(-gap / S))))
//
// Two consequences fall out of the formula rather than being special-cased:
//   * cramming twice in a row barely helps, because gap is small and the
//     bracket goes to zero — spacing is enforced by the model, not by a rule;
//   * the *same* forty minutes can be worth twice as much in the morning as at
//     night, because the deadline-recall gain depends on where S was.
//
// docs/MODEL.md cites the shape; the constants are this project's own choice and
// are listed as such.

export const STRENGTH_START = 26; // hours — a freshly learned topic
export const STRENGTH_CAP = 520; // hours — three weeks of retention, ceiled
export const GAIN = 0.75;

/** Strength after studying for `minutes` `gapHours` after the last review. */
export function afterReview(strength, gapHours, minutes = 30) {
  const gap = Math.max(0, gapHours);
  // A sitting of 30 minutes is one "review"; 60 minutes counts as slightly more.
  const dose = Math.min(2, 0.6 + minutes / 50);
  const gain = GAIN * dose * (1 - Math.exp(-gap / strength));
  return Math.min(STRENGTH_CAP, strength * (1 + gain));
}

/** Recall probability (0..1) `hours` after the last review. */
export function recall(strength, hours) {
  if (hours <= 0) return 1;
  return Math.exp(-hours / strength);
}

/** A fresh memory state for a task that has not been studied yet. */
export function freshMemory(learnedAt = 0) {
  return { strength: STRENGTH_START, at: learnedAt, reviews: [] };
}

export function cloneMemory(memory) {
  return { strength: memory.strength, at: memory.at, reviews: memory.reviews.slice() };
}

/** Apply one study sitting to a memory state (returns a new state). */
export function study(memory, fromMinute, minutes) {
  const gapHours = (fromMinute - memory.at) / 60;
  const strength = afterReview(memory.strength, gapHours, minutes);
  return {
    strength,
    at: fromMinute + minutes,
    reviews: memory.reviews.concat([{ from: fromMinute, to: fromMinute + minutes }]),
  };
}

export function recallAt(memory, minute) {
  return recall(memory.strength, (minute - memory.at) / 60);
}
