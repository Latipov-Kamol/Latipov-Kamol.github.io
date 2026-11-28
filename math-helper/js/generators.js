// Task generators: one per topic, each with three difficulty levels.
// A task is plain data: topic, level, subtype, integer params, the exact
// answer (Q) and a LaTeX/plain rendering of the question. Generators are
// pure functions of a seeded RNG, so the same seed gives the same tasks.

import { q, gcd } from './rational.js';
import { makeRng } from './rng.js';
import { predictAll } from './misconceptions.js';

export const TOPICS = ['fractions', 'integers', 'equations', 'percent'];
export const LEVELS = [1, 2, 3];

// ---------- LaTeX helpers ----------
const frac = (n, d) => `\\frac{${n}}{${d}}`;
/** Integer shown inside an expression: negatives in later positions get brackets. */
const num = (v, first) => (v < 0 && !first ? `(${v})` : `${v}`);
const plainNum = (v, first) => (v < 0 && !first ? `(${v})` : `${v}`);

/** "3x", "-x", "x" for a coefficient. */
function coefX(a) {
  if (a === 1) return 'x';
  if (a === -1) return '-x';
  return `${a}x`;
}
/** Linear side "ax + b" as LaTeX, skipping zero parts. */
function sideLatex(a, b) {
  if (a === 0) return `${b}`;
  let s = coefX(a);
  if (b > 0) s += ` + ${b}`;
  if (b < 0) s += ` - ${-b}`;
  return s;
}
function sidePlain(a, b) {
  if (a === 0) return `${b}`;
  let s = `${a}*x`;
  if (b !== 0) s += b > 0 ? `+${b}` : `-${-b}`;
  return s;
}

// ---------- fractions ----------
const L3_DENOM_PAIRS = [[4, 6], [6, 4], [6, 9], [9, 6], [8, 12], [12, 8], [6, 8], [8, 6], [10, 15], [15, 10], [9, 12], [12, 9], [10, 4], [4, 10], [6, 10], [10, 6], [14, 4], [4, 14], [12, 18], [18, 12]];

function genFractions(rng, level, opts = {}) {
  let d1, d2;
  const op = opts.op || (level === 1 ? (rng.chance(0.7) ? '+' : '-') : rng.pick(['+', '-']));
  if (level === 1) {
    d1 = d2 = rng.int(3, 12);
  } else if (level === 2) {
    if (rng.chance(0.5)) {
      // one denominator is a multiple of the other
      const base = rng.int(2, 6), k = rng.int(2, 4);
      [d1, d2] = rng.chance(0.5) ? [base, base * k] : [base * k, base];
    } else {
      // coprime denominators
      do { d1 = rng.int(2, 9); d2 = rng.int(2, 9); } while (d1 === d2 || gcd(d1, d2) !== 1);
    }
  } else {
    [d1, d2] = rng.pick(L3_DENOM_PAIRS);
  }
  const n1 = rng.int(1, d1 - 1), n2 = rng.int(1, d2 - 1);
  const answer = op === '+' ? q(n1, d1).add(q(n2, d2)) : q(n1, d1).sub(q(n2, d2));
  return {
    topic: 'fractions', level, subtype: op === '+' ? 'add' : 'sub',
    params: { n1, d1, n2, d2, op },
    answer, answerType: 'number',
    latex: `${frac(n1, d1)} ${op} ${frac(n2, d2)}`,
    plain: `${n1}/${d1}${op}${n2}/${d2}`,
    prompt: { key: 'prompt.calc' },
  };
}
function validFractions(t) {
  const { n1, d1, n2, d2, op } = t.params;
  if (t.level === 1 && op === '-' && n1 <= n2) return false; // keep level 1 positive
  if (t.level === 2 && op === '-' && t.answer.sign() <= 0) return false; // keep level 2 positive
  if (t.answer.isZero()) return false;
  if (t.level === 3 && op === '-' && n1 * d2 === n2 * d1) return false;
  return d1 > 1 && d2 > 1;
}

// ---------- integers ----------
function evalInt(nums, ops) {
  // precedence: * and / before + and -
  const apply = (a, o, b) => (o === '+' ? a + b : o === '-' ? a - b : o === '*' ? a * b : a / b);
  if (ops.length === 1) return apply(nums[0], ops[0], nums[1]);
  const [o1, o2] = ops;
  const hi = (o) => o === '*' || o === '/';
  if (hi(o2) && !hi(o1)) return apply(nums[0], o1, apply(nums[1], o2, nums[2]));
  return apply(apply(nums[0], o1, nums[1]), o2, nums[2]);
}
const opLatex = { '+': '+', '-': '-', '*': '\\cdot', '/': '\\div' };
const opPlain = { '+': '+', '-': '-', '*': '*', '/': '/' };

function genIntegers(rng, level, opts = {}) {
  let nums, ops, subtype;
  if (level === 1) {
    subtype = 'addsub';
    const a = rng.nonZero(-12, 12), b = rng.nonZero(-12, 12);
    ops = [rng.pick(['+', '-'])];
    nums = [a, b];
  } else if (level === 2) {
    subtype = opts.subtype || rng.pick(['muldiv', 'muldiv', 'subneg']);
    if (subtype === 'muldiv') {
      const a = rng.nonZero(-9, 9), b = rng.nonZero(-9, 9);
      if (rng.chance(0.5)) { nums = [a, b]; ops = ['*']; } else { nums = [a * b, b]; ops = ['/']; }
    } else {
      nums = [rng.nonZero(-15, 15), -rng.int(1, 15)];
      ops = ['-'];
    }
  } else {
    subtype = 'mixed';
    const o1 = rng.pick(['+', '-']);
    const o2 = rng.chance(0.7) ? '*' : '/';
    const a = rng.nonZero(-12, 12);
    let b = rng.nonZero(-9, 9);
    const c = rng.nonZero(-6, 6);
    if (o2 === '/') b = b * c;
    nums = [a, b, c];
    ops = [o1, o2];
  }
  const latex = nums.map((v, i) => num(v, i === 0)).reduce((s, v, i) => (i === 0 ? v : `${s} ${opLatex[ops[i - 1]]} ${v}`), '');
  const plain = nums.map((v, i) => plainNum(v, i === 0)).reduce((s, v, i) => (i === 0 ? v : `${s}${opPlain[ops[i - 1]]}${v}`), '');
  return {
    topic: 'integers', level, subtype,
    params: { nums, ops },
    answer: q(evalInt(nums, ops)), answerType: 'number',
    latex, plain, prompt: { key: 'prompt.calc' },
  };
}
function validIntegers(t) {
  const { nums, ops } = t.params;
  if (t.level === 1 && !nums.some((v) => v < 0)) return false; // must involve a negative
  if (t.level === 2 && ops[0] !== '-' && !nums.some((v) => v < 0)) return false;
  if (Math.abs(nums[0]) === 1 && ops[0] === '*') return false;
  if (ops.includes('/') && nums.some((v) => Math.abs(v) === 1)) return false;
  return !t.answer.isZero();
}

// ---------- linear equations: ax + b = cx + d ----------
function genEquations(rng, level) {
  let a, b, c = 0, d, x;
  if (level === 1) {
    a = rng.int(2, 9); x = q(rng.int(1, 10)); b = rng.int(1, 15);
    d = Number(x.mul(a).add(b).n);
  } else if (level === 2) {
    a = rng.sign() * rng.int(2, 9);
    b = rng.nonZero(-15, 15);
    if (rng.chance(0.6)) {
      x = q(rng.nonZero(-10, 10));
      d = Number(x.mul(a).add(b).n);
    } else {
      d = rng.int(-20, 20);
      x = q(d - b, a);
    }
  } else {
    do { a = rng.nonZero(-9, 9); c = rng.nonZero(-9, 9); } while (a === c);
    b = rng.nonZero(-15, 15);
    if (rng.chance(0.7)) {
      x = q(rng.nonZero(-8, 8));
      d = Number(x.mul(a - c).add(b).n);
    } else {
      d = rng.nonZero(-20, 20);
      x = q(d - b, a - c);
    }
  }
  const subtype = c === 0 ? 'oneside' : 'twosides';
  return {
    topic: 'equations', level, subtype,
    params: { a, b, c, d },
    answer: x, answerType: 'number', variable: 'x',
    latex: `${sideLatex(a, b)} = ${sideLatex(c, d)}`,
    plain: `${sidePlain(a, b)}=${sidePlain(c, d)}`,
    prompt: { key: 'prompt.solve' },
  };
}
function validEquations(t) {
  const { a, b, c, d } = t.params;
  if (t.answer.isZero() || b === 0 || d - b === 0) return false;
  if (Math.abs(Number(t.answer.d)) > 12) return false;
  if (t.level >= 2 && !t.answer.isInt() && Math.abs(a - c) === 1) return false;
  if (t.level === 2 && d === 0) return false;
  return Math.abs(d) <= 120;
}

// ---------- percentages ----------
function genPercent(rng, level, opts = {}) {
  let subtype = opts.subtype;
  if (!subtype) subtype = level === 1 ? 'of' : level === 2 ? rng.pick(['of', 'what']) : rng.pick(['change', 'whole']);
  let params, answer, answerType = 'number';
  if (subtype === 'of') {
    const p = level === 1 ? rng.pick([10, 20, 25, 50, 75]) : rng.pick([5, 15, 30, 35, 40, 45, 60, 12, 8, 70]);
    const step = 100 / gcd(p, 100);
    const N = step * rng.int(1, Math.max(1, Math.floor((level === 1 ? 200 : 400) / step)));
    params = { p, N };
    answer = q(p * N, 100);
  } else if (subtype === 'what') {
    const B = rng.pick([20, 25, 40, 50, 80, 200, 250, 400, 60, 120]);
    const pcts = [];
    for (let p = 5; p < 100; p += 5) if ((p * B) % 100 === 0) pcts.push(p);
    const p = rng.pick(pcts);
    params = { A: (p * B) / 100, B };
    answer = q(p); answerType = 'percent';
  } else if (subtype === 'change') {
    const dir = rng.pick(['up', 'down']);
    const p = rng.pick([10, 20, 25, 15, 5, 30, 40]);
    const step = 100 / gcd(p, 100);
    const N = step * rng.int(Math.ceil(40 / step), Math.floor(500 / step));
    params = { p, N, dir };
    answer = q(N).mul(q(dir === 'up' ? 100 + p : 100 - p, 100));
  } else {
    const p = rng.pick([10, 20, 25, 40, 50, 5, 15, 30, 75]);
    const step = 100 / gcd(p, 100);
    const W = step * rng.int(1, Math.floor(400 / step));
    params = { p, A: (p * W) / 100 };
    answer = q(W);
  }
  return {
    topic: 'percent', level, subtype, params, answer, answerType,
    latex: null, plain: null,
    prompt: { key: `prompt.pct.${subtype}${subtype === 'change' ? '.' + params.dir : ''}`, params },
  };
}
function validPercent(t) {
  const P = t.params;
  if (t.subtype === 'what' && (P.A === P.B || P.A === 0)) return false;
  if (t.subtype === 'whole' && P.A === P.p) return false;
  if (t.subtype === 'of' && P.N === P.p) return false;
  return !t.answer.isZero();
}

const GEN = {
  fractions: [genFractions, validFractions],
  integers: [genIntegers, validIntegers],
  equations: [genEquations, validEquations],
  percent: [genPercent, validPercent],
};

/**
 * True when every misconception prediction is different from the correct
 * answer and different misconceptions never predict the same value. This
 * guarantees a matched wrong answer has exactly one explanation.
 */
export function isUnambiguous(task) {
  const preds = predictAll(task);
  const seen = new Map();
  for (const { id, value } of preds) {
    if (value.eq(task.answer)) return false;
    const k = value.toString();
    if (seen.has(k) && seen.get(k) !== id) return false;
    seen.set(k, id);
  }
  return true;
}

/** Generate one task from an RNG. Re-rolls until the task is valid and unambiguous. */
export function generateTask(topic, level, rng, opts = {}) {
  const [gen, valid] = GEN[topic];
  if (!gen) throw new Error(`Unknown topic ${topic}`);
  for (let i = 0; i < 500; i++) {
    const t = gen(rng, level, opts);
    if (!valid(t) || !isUnambiguous(t)) continue;
    if (opts.require && !predictAll(t).some((p) => p.id === opts.require)) continue;
    return t;
  }
  throw new Error(`Could not generate ${topic} L${level}`);
}

/** Deterministic task for (seed, topic, level, index). `salt` re-rolls a duplicate. */
export function taskFromSeed(topic, level, seed, index = 0, salt = 0) {
  const key = `${seed}|${topic}|${level}|${index}` + (salt ? `|${salt}` : '');
  const t = generateTask(topic, level, makeRng(key));
  t.seed = String(seed);
  t.index = index;
  return t;
}

/** Stable identity of a task, used to avoid duplicates inside a set. */
export const taskKey = (t) => `${t.topic}|${t.plain || JSON.stringify(t.params)}`;

/** A worksheet / share-link set: n tasks, no duplicates, fully determined by the seed. */
export function generateSet(topic, level, n, seed) {
  const out = [], seen = new Set();
  for (let i = 0; i < n; i++) {
    let t;
    for (let salt = 0; salt < 50; salt++) {
      t = taskFromSeed(topic, level, seed, i, salt);
      if (!seen.has(taskKey(t))) break;
    }
    seen.add(taskKey(t));
    out.push(t);
  }
  return out;
}

/**
 * A similar task after a mistake: same topic, level and subtype, and, when a
 * misconception was diagnosed, chosen so that the same misconception could
 * happen again (so the student can show they have fixed it).
 */
export function similarTask(task, misconceptionId, seed) {
  const opts = {};
  if (task.topic === 'fractions') opts.op = task.params.op;
  if (task.topic === 'integers' && task.level === 2) opts.subtype = task.subtype;
  if (task.topic === 'percent') opts.subtype = task.subtype;
  const base = `${seed}|similar|${task.topic}|${task.level}`;
  const rng = makeRng(base);
  if (misconceptionId) {
    try { return { ...generateTask(task.topic, task.level, rng, { ...opts, require: misconceptionId }), seed: base, index: 0 }; } catch { /* fall through */ }
  }
  return { ...generateTask(task.topic, task.level, rng, opts), seed: base, index: 0 };
}
