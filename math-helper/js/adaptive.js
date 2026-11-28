// Adaptive difficulty with an Elo-style ability estimate per topic.
//
// Each level has a fixed difficulty rating. The expected chance of a correct
// answer is the Elo logistic curve. After each answer the ability moves by
// K * (result - expected). The next level is the one whose expected success
// is closest to TARGET, a "challenging but doable" rate.

export const LEVEL_RATING = { 1: 800, 2: 1000, 3: 1200 };
export const START_RATING = 900;
export const K = 80;
export const SCALE = 400;
export const TARGET = 0.65;
export const MIN_RATING = 500;
export const MAX_RATING = 1500;

/** Probability that a student with `ability` answers a task of `level` correctly. */
export function expected(ability, level) {
  return 1 / (1 + 10 ** ((LEVEL_RATING[level] - ability) / SCALE));
}

/** New ability after one answer. `correct` is true or false. */
export function update(ability, level, correct) {
  const next = ability + K * ((correct ? 1 : 0) - expected(ability, level));
  return Math.min(MAX_RATING, Math.max(MIN_RATING, next));
}

/** The level whose expected success is closest to TARGET (ties go to the easier level). */
export function pickLevel(ability) {
  let best = 1, bestGap = Infinity;
  for (const level of [1, 2, 3]) {
    const gap = Math.abs(expected(ability, level) - TARGET);
    if (gap < bestGap - 1e-12) { best = level; bestGap = gap; }
  }
  return best;
}
