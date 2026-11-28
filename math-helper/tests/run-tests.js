// Test runner for Math Mistake Coach. Plain Node, no dependencies:
//   node tests/run-tests.js
// Covers exact arithmetic, the answer checker, every generator (valid,
// solvable, seeded), every misconception (a simulated wrong answer is matched
// to the right label), worked solutions, the adaptive model and i18n.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

import { Q, q } from '../js/rational.js';
import { makeRng, hashSeed } from '../js/rng.js';
import { parseAnswer, isEquivalent, ParseError, previewLatex } from '../js/checker.js';
import { TOPICS, LEVELS, generateTask, taskFromSeed, generateSet, similarTask, isUnambiguous, taskKey } from '../js/generators.js';
import { CATALOG, ALL_MISCONCEPTIONS, predictAll, diagnose } from '../js/misconceptions.js';
import { solve, answerLatex, answerPlain } from '../js/solutions.js';
import { expected, update, pickLevel, START_RATING, MIN_RATING, MAX_RATING } from '../js/adaptive.js';
import { STRINGS, LANGS, t } from '../js/i18n.js';
import { buildSummary, topMistakes } from '../js/results.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// ---------- tiny harness ----------
let passed = 0, failed = 0;
const failures = [];
const groups = {};
let group = 'misc';
function section(name) { group = name; groups[name] = groups[name] || 0; }
function ok(cond, msg) {
  groups[group]++;
  if (cond) passed++;
  else { failed++; failures.push(`[${group}] ${msg}`); }
}
function eqQ(a, b, msg) { ok(a instanceof Q && a.eq(b), `${msg}: got ${a}, expected ${b}`); }
function throwsCode(fn, code, msg) {
  try { fn(); ok(false, `${msg}: no error`); } catch (e) { ok(e instanceof ParseError && (!code || e.code === code), `${msg}: got ${e.code || e.message}`); }
}

// ---------- KaTeX (vendored copy) to prove every LaTeX string renders ----------
const katexSrc = readFileSync(join(root, 'vendor/katex/katex.min.js'), 'utf8');
const sandbox = { module: { exports: {} }, console };
sandbox.exports = sandbox.module.exports;
vm.runInNewContext(katexSrc, sandbox);
const katex = sandbox.module.exports.default || sandbox.module.exports;
function renders(latex) {
  try { katex.renderToString(latex, { throwOnError: true, strict: 'ignore' }); return true; } catch { return false; }
}
/** Render every $...$ segment of a translated string. */
function rendersInline(text) {
  const parts = text.split('$');
  if (parts.length % 2 === 0) return false; // unbalanced $
  return parts.every((p, i) => i % 2 === 0 || renders(p));
}

// ---------- rational ----------
section('rational');
eqQ(q(6, 8), q(3, 4), '6/8 reduces');
eqQ(q(3, -4), q(-3, 4), 'sign moves to numerator');
eqQ(q(1, 2).add(q(1, 3)), q(5, 6), '1/2+1/3');
eqQ(q(1, 2).sub(q(3, 4)), q(-1, 4), '1/2-3/4');
eqQ(q(2, 3).mul(q(9, 4)), q(3, 2), '2/3*9/4');
eqQ(q(2, 3).div(q(4, 9)), q(3, 2), '2/3 / 4/9');
eqQ(q(9, 4).sqrt(), q(3, 2), 'sqrt 9/4');
ok(q(2).sqrt() === null, 'sqrt 2 is not exact');
ok(q(3, 8).toDecimal() === '0.375', '3/8 = 0.375');
ok(q(-1, 4).toDecimal() === '-0.25', '-1/4 = -0.25');
ok(q(1, 3).toDecimal() === null, '1/3 has no terminating decimal');
ok(q(-7, 3).toMixedLatex() === '-2\\tfrac{1}{3}', 'mixed -7/3');
ok(q(10n ** 30n, 3).add(q(1, 3)).eq(new Q(10n ** 30n + 1n, 3n)), 'BigInt keeps huge values exact');
ok((() => { try { q(1, 0); return false; } catch { return true; } })(), 'zero denominator throws');

// ---------- rng ----------
section('rng');
{
  const a = makeRng('class-7b'), b = makeRng('class-7b'), c = makeRng('class-7c');
  const sa = Array.from({ length: 20 }, () => a.int(1, 1000));
  const sb = Array.from({ length: 20 }, () => b.int(1, 1000));
  const sc = Array.from({ length: 20 }, () => c.int(1, 1000));
  ok(JSON.stringify(sa) === JSON.stringify(sb), 'same seed, same sequence');
  ok(JSON.stringify(sa) !== JSON.stringify(sc), 'different seed, different sequence');
  ok(hashSeed('abc') === hashSeed('abc') && hashSeed('abc') !== hashSeed('abd'), 'hash is stable and sensitive');
  const r = makeRng(1);
  let inRange = true;
  for (let i = 0; i < 2000; i++) { const v = r.int(-3, 3); if (v < -3 || v > 3 || !Number.isInteger(v)) inRange = false; }
  ok(inRange, 'int() stays in range');
}

// ---------- checker: equivalent forms ----------
section('checker');
const N = { answerType: 'number' }, P = { answerType: 'percent' }, X = { answerType: 'number', variable: 'x' };
const accepted = [
  ['3/4', q(3, 4), N], ['6/8', q(3, 4), N], ['  3 / 4 ', q(3, 4), N], ['0.75', q(3, 4), N], ['0,75', q(3, 4), N],
  ['75%', q(3, 4), N], ['.75', q(3, 4), N], ['-3/4', q(-3, 4), N], ['3/-4', q(-3, 4), N], ['−3/4', q(-3, 4), N],
  ['- 0,75', q(-3, 4), N], ['(-3)/4', q(-3, 4), N], ['-(3/4)', q(-3, 4), N], ['1 1/2', q(3, 2), N], ['-2 1/3', q(-7, 3), N],
  ['3/2', q(3, 2), N], ['1.5', q(3, 2), N], ['1,50', q(3, 2), N], ['150%', q(3, 2), N], ['12/8', q(3, 2), N],
  ['-5', q(-5), N], ['–5', q(-5), N], ['+5', q(5), N], ['--5', q(5), N], ['(-5)', q(-5), N],
  ['0', q(0), N], ['-0', q(0), N], ['007', q(7), N], ['7.000', q(7), N], ['14/2', q(7), N],
  ['2^3', q(8), N], ['(-2)^3', q(-8), N], ['2^-1', q(1, 2), N], ['√16', q(4), N], ['sqrt(9/4)', q(3, 2), N],
  ['√(0,25)', q(1, 2), N], ['x = 3', q(3), X], ['x=-2/3', q(-2, 3), X], ['X = 0,5', q(1, 2), X], ['3', q(3), X],
  ['25', q(25), P], ['25%', q(25), P], ['12,5%', q(25, 2), P], ['12.5', q(25, 2), P], ['0.25', q(1, 4), P],
  ['1/8', q(1, 8), N], ['0.125', q(1, 8), N], ['12.5%', q(1, 8), N], ['2/16', q(1, 8), N], ['1 0/3', q(1), N],
  ['10/4', q(5, 2), N], ['2 1/2', q(5, 2), N], ['2,5', q(5, 2), N], ['250%', q(5, 2), N], ['5 / 2', q(5, 2), N],
  ['4÷2', q(2), N], ['1000000000000000000001/1000000000000000000000', new Q(1000000000000000000001n, 1000000000000000000000n), N],
];
for (const [raw, want, opts] of accepted) {
  let got;
  try { got = parseAnswer(raw, opts).value; } catch (e) { got = `ParseError(${e.code})`; }
  eqQ(got, want, `parse "${raw}"`);
}
{
  // the live preview shows the input as typed, and it always renders
  const cases = [['8/14', '\\frac{8}{14}'], ['1 1/2', '1\\tfrac{1}{2}'], ['-3/4', '-\\frac{3}{4}'], ['0,75', '0{,}75'], ['75%', '75\\%'], ['√16', '\\sqrt{16}'], ['x=-2/3', 'x = -\\frac{2}{3}']];
  for (const [raw, want] of cases) ok(previewLatex(raw, X) === want, `preview "${raw}" -> ${want}`);
  let all = true;
  for (const [raw, , opts] of accepted) { const p = previewLatex(raw, opts); if (!p || !renders(p)) { all = false; console.log('preview fails', raw, p); } }
  ok(all, `preview renders for all ${accepted.length} accepted inputs`);
  ok(previewLatex('1/2+', N) === null, 'no preview for unfinished input');
}
ok(isEquivalent('6/8', q(3, 4)) && isEquivalent('0,75', q(3, 4)) && !isEquivalent('0.7', q(3, 4)), 'isEquivalent helper');
ok(!isEquivalent('0.3333', q(1, 3)), 'a rounded decimal is not equal to 1/3 (exact compare)');
ok(!isEquivalent('0.1+0.2', q(3, 10)), 'expressions are not accepted');
const rejected = [
  ['', 'empty'], ['   ', 'empty'], ['abc', 'chars'], ['3/0', 'zero'], ['1/2+1/4', 'single'], ['5-3', 'single'],
  ['2*3', 'single'], ['3 × 4', 'single'], ['1..2', 'format'], ['1.2.3', 'format'], ['3/', 'format'], ['√2', 'inexact'],
  ['(3', 'format'], ['1 1/2/3', 'format'], ['2 5/4', 'format'], ['y = 3', 'variable'], ['0^-1', 'zero'], ['3 4', 'format'],
];
for (const [raw, code] of rejected) throwsCode(() => parseAnswer(raw, raw.startsWith('y') ? X : N), code, `reject "${raw}"`);

// ---------- independent evaluators used to verify generators ----------
function evalPlainInt(src) {
  // shunting-yard over integers with brackets around negatives, exact checks
  const toks = src.match(/\(-?\d+\)|\d+|[-+*/]/g);
  const vals = [], ops = [];
  const prec = { '+': 1, '-': 1, '*': 2, '/': 2 };
  const reduce = () => {
    const b = vals.pop(), a = vals.pop(), o = ops.pop();
    vals.push(o === '+' ? a.add(b) : o === '-' ? a.sub(b) : o === '*' ? a.mul(b) : a.div(b));
  };
  let expectNum = true;
  for (let i = 0; i < toks.length; i++) {
    let tk = toks[i];
    if (expectNum) {
      let s = 1;
      if (tk === '-') { s = -1; tk = toks[++i]; }
      vals.push(q(Number(tk.replace(/[()]/g, '')) * s));
      expectNum = false;
    } else {
      while (ops.length && prec[ops[ops.length - 1]] >= prec[tk]) reduce();
      ops.push(tk);
      expectNum = true;
    }
  }
  while (ops.length) reduce();
  return vals[0];
}
function verifyAnswer(t) {
  const P = t.params, x = t.answer;
  switch (t.topic) {
    case 'fractions': {
      const num = P.op === '+' ? P.n1 * P.d2 + P.n2 * P.d1 : P.n1 * P.d2 - P.n2 * P.d1;
      return x.eq(q(num, P.d1 * P.d2)) && P.n1 < P.d1 && P.n2 < P.d2 && P.n1 > 0 && P.n2 > 0;
    }
    case 'integers': return x.eq(evalPlainInt(t.plain)) && x.isInt();
    case 'equations': return x.mul(P.a).add(P.b).eq(x.mul(P.c).add(P.d)) && P.a !== P.c;
    case 'percent':
      if (t.subtype === 'of') return x.mul(100).eq(q(P.p * P.N));
      if (t.subtype === 'what') return x.mul(P.B).eq(q(100 * P.A));
      if (t.subtype === 'change') return x.eq(q(P.N * (P.dir === 'up' ? 100 + P.p : 100 - P.p), 100));
      return x.mul(P.p).eq(q(100 * P.A));
    default: return false;
  }
}
const levelRules = {
  'fractions-1': (t) => t.params.d1 === t.params.d2 && t.answer.sign() > 0,
  'fractions-2': (t) => t.params.d1 !== t.params.d2 && (t.params.d1 % t.params.d2 === 0 || t.params.d2 % t.params.d1 === 0 || gcdN(t.params.d1, t.params.d2) === 1) && t.answer.sign() > 0,
  'fractions-3': (t) => gcdN(t.params.d1, t.params.d2) > 1 && t.params.d1 % t.params.d2 !== 0 && t.params.d2 % t.params.d1 !== 0,
  'integers-1': (t) => t.params.ops.length === 1 && ['+', '-'].includes(t.params.ops[0]) && t.params.nums.some((v) => v < 0),
  'integers-2': (t) => t.params.ops.length === 1 && (['*', '/'].includes(t.params.ops[0]) || t.params.nums[1] < 0),
  'integers-3': (t) => t.params.ops.length === 2 && ['*', '/'].includes(t.params.ops[1]),
  'equations-1': (t) => t.params.c === 0 && t.params.a > 0 && t.answer.isInt() && t.answer.sign() > 0,
  'equations-2': (t) => t.params.c === 0,
  'equations-3': (t) => t.params.c !== 0,
  'percent-1': (t) => t.subtype === 'of' && t.answer.isInt(),
  'percent-2': (t) => ['of', 'what'].includes(t.subtype),
  'percent-3': (t) => ['change', 'whole'].includes(t.subtype),
};
function gcdN(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; }

// ---------- generators ----------
section('generators');
const SEEDS = 40;
for (const topic of TOPICS) {
  for (const level of LEVELS) {
    let valid = true, solvable = true, inLevel = true, unamb = true, seeded = true, latexOk = true, solOk = true;
    const distinct = new Set();
    for (let s = 0; s < SEEDS; s++) {
      const a = taskFromSeed(topic, level, `seed-${s}`, 0);
      const b = taskFromSeed(topic, level, `seed-${s}`, 0);
      if (a.topic !== topic || a.level !== level || !(a.answer instanceof Q) || !a.prompt || !a.prompt.key) valid = false;
      if (!verifyAnswer(a)) { solvable = false; console.log('unsolvable', topic, level, a.plain, a.params, String(a.answer)); }
      if (!levelRules[`${topic}-${level}`](a)) { inLevel = false; console.log('level rule', topic, level, a.params); }
      if (!isUnambiguous(a)) unamb = false;
      if (JSON.stringify(a.params) !== JSON.stringify(b.params) || !a.answer.eq(b.answer)) seeded = false;
      if (a.latex && !renders(a.latex)) latexOk = false;
      if (!rendersInline(t('en', a.prompt.key, a.prompt.params || {}))) latexOk = false;
      for (const st of solve(a)) if (st.m && !renders(st.m)) { solOk = false; console.log('bad latex', st.m); }
      const last = solve(a).at(-1);
      if (last.k !== 'sol.answer' || !last.m.includes(answerLatex(a))) solOk = false;
      distinct.add(taskKey(a));
    }
    ok(valid, `${topic} L${level}: tasks have the expected shape`);
    ok(solvable, `${topic} L${level}: stored answer is verified by an independent calculation`);
    ok(inLevel, `${topic} L${level}: tasks follow the level rules`);
    ok(unamb, `${topic} L${level}: misconception predictions are distinct from the answer and from each other`);
    ok(seeded, `${topic} L${level}: same seed gives the same task`);
    ok(distinct.size >= SEEDS * 0.6, `${topic} L${level}: different seeds give varied tasks (${distinct.size}/${SEEDS} distinct)`);
    ok(latexOk, `${topic} L${level}: prompt LaTeX renders with KaTeX`);
    ok(solOk, `${topic} L${level}: worked solution renders and ends with the answer`);
    // the correct answer, typed the way a teacher writes it, is accepted
    let typed = true;
    for (let s = 0; s < 15; s++) {
      const tk = taskFromSeed(topic, level, `typed-${s}`);
      const raw = answerPlain(tk);
      if (diagnose(tk, parseAnswer(raw, tk).value).status !== 'correct') typed = false;
      const scaled = `${tk.answer.n * 3n}/${tk.answer.d * 3n}`; // unsimplified form
      if (tk.answerType === 'number' && diagnose(tk, parseAnswer(scaled, tk).value).status !== 'correct') typed = false;
    }
    ok(typed, `${topic} L${level}: correct answers in equivalent forms are accepted`);
  }
}
{
  const s1 = generateSet('fractions', 2, 12, 'lesson-5');
  const s2 = generateSet('fractions', 2, 12, 'lesson-5');
  const s3 = generateSet('fractions', 2, 12, 'lesson-6');
  ok(s1.length === 12, 'set has n tasks');
  ok(s1.map(taskKey).join() === s2.map(taskKey).join(), 'set is reproducible from its seed');
  ok(s1.map(taskKey).join() !== s3.map(taskKey).join(), 'another seed gives another set');
  ok(new Set(s1.map(taskKey)).size === 12, 'no duplicate tasks in a set');
  for (const topic of TOPICS) {
    const big = generateSet(topic, 1, 30, 'big');
    ok(big.length === 30 && new Set(big.map(taskKey)).size >= 28, `${topic}: a 30-task set is (nearly) duplicate-free`);
  }
  const prefix = generateSet('percent', 3, 5, 'p').map(taskKey).join();
  ok(generateSet('percent', 3, 10, 'p').slice(0, 5).map(taskKey).join() === prefix, 'a longer set starts with the shorter set');
}

// ---------- misconceptions ----------
section('misconceptions');
ok(ALL_MISCONCEPTIONS.length === new Set(ALL_MISCONCEPTIONS.map((m) => m.id)).size, 'misconception ids are unique');
for (const topic of TOPICS) ok(CATALOG[topic].length >= 3 && CATALOG[topic].length <= 5, `${topic}: catalog has 3-5 misconceptions (${CATALOG[topic].length})`);

/** Spell a value the ways a student might type it. */
function spellings(v, task) {
  const out = [v.toString()];
  const dec = v.toDecimal();
  if (dec) out.push(dec.replace('.', ','));
  if (task.answerType === 'percent') out.push(`${dec || v.toString()}%`);
  if (task.variable) out.push(`x = ${v.toString()}`);
  return out;
}
for (const m of ALL_MISCONCEPTIONS) {
  const topic = Object.keys(CATALOG).find((tp) => CATALOG[tp].includes(m));
  let found = 0, matchedRight = true, explained = true, lastApplicable = null;
  for (let s = 0; s < 400 && found < 12; s++) {
    const level = LEVELS[s % 3];
    const task = taskFromSeed(topic, level, `mis-${m.id}-${s}`);
    const preds = predictAll(task).filter((p) => p.id === m.id);
    if (!preds.length) continue;
    found++;
    lastApplicable = task;
    for (const p of preds) {
      for (const raw of spellings(p.value, task)) {
        let d;
        try { d = diagnose(task, parseAnswer(raw, task).value); } catch (e) { d = { status: `parse:${e.code}` }; }
        if (d.status !== 'misconception' || d.matches.length !== 1 || d.matches[0].id !== m.id) {
          matchedRight = false;
          console.log('mismatch', m.id, task.plain || task.params, raw, JSON.stringify(d));
        }
      }
      if (!renders(p.work)) { explained = false; console.log('bad work latex', p.work); }
    }
  }
  ok(found > 0, `${m.id}: applies to generated tasks`);
  ok(matchedRight, `${m.id}: simulated wrong answers are diagnosed with this label only`);
  ok(explained, `${m.id}: the "what you probably did" line renders`);
  for (const lang of LANGS) {
    ok(Boolean(STRINGS[lang][`mis.${m.id}.name`]) && Boolean(STRINGS[lang][`mis.${m.id}.explain`]), `${m.id}: name and explanation exist in ${lang}`);
  }
  // after a diagnosed mistake, the "similar task" keeps topic, level and
  // subtype, and gives the same misconception a chance to show up again
  let simOk = lastApplicable !== null;
  for (let s = 0; simOk && s < 5; s++) {
    const sim = similarTask(lastApplicable, m.id, `sim-${s}`);
    if (sim.topic !== topic || sim.level !== lastApplicable.level || sim.subtype !== lastApplicable.subtype || !predictAll(sim).some((p) => p.id === m.id) || taskKey(sim) === '') simOk = false;
  }
  ok(simOk, `${m.id}: similar tasks keep topic, level and subtype and allow the same misconception`);
}
{
  // a classic: 1/2 + 1/3 = 2/5
  const task = { topic: 'fractions', level: 2, subtype: 'add', params: { n1: 1, d1: 2, n2: 1, d2: 3, op: '+' }, answer: q(5, 6), answerType: 'number' };
  const d = diagnose(task, parseAnswer('2/5').value);
  ok(d.status === 'misconception' && d.matches[0].id === 'frac.add_across', '1/2 + 1/3 = 2/5 is "added across"');
  ok(diagnose(task, parseAnswer('2/3').value).matches[0].id === 'frac.keep_one_denominator', '1/2 + 1/3 = 2/3 is "kept one denominator"');
  ok(diagnose(task, parseAnswer('2/6').value).matches[0].id === 'frac.numerators_not_scaled', '1/2 + 1/3 = 2/6 is "numerators not scaled"');
  ok(diagnose(task, parseAnswer('10/12').value).status === 'correct', '10/12 is correct');
  ok(diagnose(task, parseAnswer('7/11').value).status === 'unclear', 'an unrelated answer is "unclear", not a guess');
}
{
  // 3x + 5 = 20 -> x = 5
  const task = { topic: 'equations', level: 1, subtype: 'oneside', params: { a: 3, b: 5, c: 0, d: 20 }, answer: q(5), answerType: 'number', variable: 'x' };
  ok(diagnose(task, q(25, 3)).matches[0].id === 'eq.const_sign', '3x+5=20 -> 25/3 is a sign error when moving');
  ok(diagnose(task, q(15)).matches[0].id === 'eq.one_side', '3x+5=20 -> 15 divided only one side');
  ok(diagnose(task, q(1, 5)).matches[0].id === 'eq.inverted', '3x+5=20 -> 1/5 inverted division');
  ok(diagnose(task, q(12)).matches[0].id === 'eq.coef_addend', '3x+5=20 -> 12 coefficient as addend');
  ok(diagnose(task, q(6)).status === 'unclear', '3x+5=20 -> 6 is unclear');
}
{
  // 15 is what percent of 60? -> 25
  const task = { topic: 'percent', level: 2, subtype: 'what', params: { A: 15, B: 60 }, answer: q(25), answerType: 'percent' };
  ok(diagnose(task, parseAnswer('400%', task).value).matches[0].id === 'pct.part_whole', '15 of 60 -> 400% swaps part and whole');
  ok(diagnose(task, parseAnswer('0.25', task).value).matches[0].id === 'pct.no_100', '15 of 60 -> 0.25 forgot 100');
  ok(diagnose(task, parseAnswer('25%', task).value).status === 'correct', '15 of 60 -> 25% is correct');
}
{
  // random wrong answers never produce a misconception label unless they equal a prediction
  let honest = true;
  for (let s = 0; s < 200; s++) {
    const topic = TOPICS[s % 4];
    const task = taskFromSeed(topic, 1 + (s % 3), `honest-${s}`);
    const wrong = task.answer.add(q(1, 7)).mul(q(13, 11));
    const predicted = predictAll(task).some((p) => p.value.eq(wrong));
    const d = diagnose(task, wrong);
    if (predicted ? d.status !== 'misconception' : d.status !== 'unclear') honest = false;
  }
  ok(honest, 'unmatched wrong answers are reported as unclear (200 tasks)');
}

// ---------- adaptive ----------
section('adaptive');
ok(Math.abs(expected(1000, 2) - 0.5) < 1e-12, 'equal rating means 50% expected');
ok(expected(START_RATING, 1) > expected(START_RATING, 2) && expected(START_RATING, 2) > expected(START_RATING, 3), 'harder levels have lower expected success');
ok(update(900, 1, true) > 900 && update(900, 1, false) < 900, 'correct raises, wrong lowers the estimate');
ok(update(900, 3, true) - 900 > update(900, 1, true) - 900, 'a correct hard task counts more than an easy one');
ok(900 - update(900, 1, false) > 900 - update(900, 3, false), 'a wrong easy task costs more than a wrong hard one');
ok(pickLevel(START_RATING) === 1, 'a new student starts at level 1');
ok(pickLevel(1100) === 2 && pickLevel(1400) === 3, 'higher ability picks higher levels');
ok(update(MAX_RATING, 1, true) <= MAX_RATING && update(MIN_RATING, 3, false) >= MIN_RATING, 'estimate is clamped');
{
  let r = START_RATING, n = 0;
  while (pickLevel(r) === 1 && n < 50) { r = update(r, 1, true); n++; }
  ok(n >= 3 && n <= 8, `level 2 is reached after a few correct answers in a row (${n})`);
}

// ---------- i18n ----------
section('i18n');
const enKeys = Object.keys(STRINGS.en);
for (const lang of LANGS) {
  const missing = enKeys.filter((k) => !(k in STRINGS[lang]));
  const extra = Object.keys(STRINGS[lang]).filter((k) => !(k in STRINGS.en));
  ok(missing.length === 0 && extra.length === 0, `${lang}: same keys as English (missing ${missing.join(', ') || 'none'})`);
  let placeholders = true, math = true;
  for (const k of enKeys) {
    const ph = (s) => [...(s || '').matchAll(/\{([A-Za-z]\w*)\}/g)].map((m) => m[1]).sort().join();
    if (ph(STRINGS.en[k]) !== ph(STRINGS[lang][k])) { placeholders = false; console.log('placeholder mismatch', lang, k); }
    const sample = t(lang, k, { p: 12, N: 50, A: 6, B: 24, d: 5, d1: 4, d2: 6, m: 12, g: 2, f: 112, b: '+5', big: '-7', n: 3, c: 2, r: 950, v: '\\frac{1}{2}', topic: 'X', level: 1, seed: 's', i: 1, pct: 50, list: 'a' });
    if (!rendersInline(sample)) { math = false; console.log('math does not render', lang, k, sample); }
  }
  ok(placeholders, `${lang}: placeholders match English`);
  ok(math, `${lang}: every $...$ segment renders with KaTeX`);
}
{
  const used = new Set();
  for (const topic of TOPICS) for (const level of LEVELS) for (let s = 0; s < 30; s++) {
    const tk = taskFromSeed(topic, level, `keys-${s}`);
    used.add(tk.prompt.key);
    for (const st of solve(tk)) used.add(st.k);
  }
  const missing = [...used].filter((k) => !LANGS.every((l) => k in STRINGS[l]));
  ok(missing.length === 0, `every prompt and solution key used by generated tasks is translated (${used.size} keys)`);
}

// ---------- results summary ----------
section('results');
{
  const rows = [
    { topic: 'fractions', attempts: 10, correct: 7, unclear: 1, mis: { 'frac.add_across': 2, 'frac.keep_one_denominator': 1 } },
    { topic: 'percent', attempts: 0, correct: 0, unclear: 0, mis: {} },
  ];
  const en = buildSummary('en', rows, { level: 2, n: 10, seed: 'abc' });
  ok(en.includes('Fractions: 7/10 correct (70%)'), 'summary has topic and score');
  ok(en.includes('Added numerators and denominators separately (2)') && en.indexOf('(2)') < en.indexOf('(1)'), 'summary lists misconceptions, most frequent first');
  ok(en.includes('unclear: 1') && en.includes('seed abc'), 'summary has unclear count and set info');
  ok(!en.includes('Percentages'), 'topics without answers are left out');
  ok(en.split('\n').length <= 5, 'summary is short');
  ok(buildSummary('uz', rows).includes('Kasrlar: 7/10') && buildSummary('ru', rows).includes('Дроби: 7/10'), 'summary is translated');
  ok(buildSummary('en', [{ topic: 'integers', attempts: 0, correct: 0, unclear: 0, mis: {} }]).includes('No answers yet.'), 'empty summary says so');
  ok(JSON.stringify(topMistakes({ a: 1, b: 3, c: 2, d: 0 })) === '[["b",3],["c",2],["a",1]]', 'topMistakes sorts and drops zeros');
}

// ---------- files ----------
section('files');
for (const f of ['index.html', 'sw.js', 'css/app.css', 'css/print.css', 'js/ui.js', 'vendor/katex/katex.min.css', 'README.md', 'docs/usage-confirmation-template.md']) {
  let exists = true;
  try { readFileSync(join(root, f)); } catch { exists = false; }
  ok(exists, `${f} exists`);
}
const readOr = (f) => { try { return readFileSync(join(root, f), 'utf8'); } catch { return ''; } };
{
  const sw = readOr('sw.js');
  const listed = [...sw.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]);
  let all = true;
  for (const f of listed) { try { readFileSync(join(root, f)); } catch { all = false; console.log('missing precache file', f); } }
  ok(listed.length > 10 && all, `every file in the offline precache list exists (${listed.length})`);
  const html = readOr('index.html');
  ok(html.length > 0 && !/(src|href)\s*=\s*["']?https?:/i.test(html), 'index.html loads nothing from the network');
}

// ---------- report ----------
console.log('');
for (const [g, n] of Object.entries(groups)) console.log(`${g.padEnd(16)} ${n} assertions`);
console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total`);
if (failed) {
  console.log('\nFailures:');
  for (const f of failures) console.log('  - ' + f);
  process.exit(1);
}
