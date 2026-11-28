// Step-by-step worked solutions.
// A step is { k, p, m }: an i18n key, its parameters, and an optional
// display-math LaTeX line. The UI translates k with p into the selected
// language, so the same solution reads correctly in Uzbek, Russian or English.

import { q, gcd, lcm } from './rational.js';

const frac = (n, d) => `\\frac{${n}}{${d}}`;
const par = (v) => (v < 0 ? `(${v})` : `${v}`);
const coefX = (a) => (a === 1 ? 'x' : a === -1 ? '-x' : `${a}x`);
const opL = { '+': '+', '-': '-', '*': '\\cdot', '/': '\\div' };

/** LaTeX of a final answer value, in the form a teacher would write it. */
export function answerLatex(task, value = task.answer) {
  if (task.answerType === 'percent') return `${value.toDecimal() || value.toLatex()}\\%`;
  if (task.topic === 'percent') return value.toDecimal() || value.toLatex();
  const mixed = task.topic === 'fractions' ? value.toMixedLatex() : null;
  return mixed ? `${value.toLatex()} = ${mixed}` : value.toLatex();
}

/** Plain-text answer for the answer key and copied summaries. */
export function answerPlain(task, value = task.answer) {
  const s = task.topic === 'percent' ? value.toDecimal() || value.toString() : value.toString();
  return task.answerType === 'percent' ? `${s}%` : s;
}

function fractionSteps({ params: { n1, d1, n2, d2, op }, answer }) {
  const steps = [];
  const opKey = op === '+' ? 'add' : 'sub';
  let A = n1, B = n2, m = d1;
  if (d1 === d2) {
    steps.push({ k: `sol.frac.same.${opKey}`, p: { d: d1 } });
  } else {
    m = lcm(d1, d2);
    const k1 = m / d1, k2 = m / d2;
    A = n1 * k1; B = n2 * k2;
    steps.push({ k: 'sol.frac.lcd', p: { d1, d2, m } });
    const parts = [];
    parts.push(k1 === 1 ? `${frac(n1, d1)}` : `${frac(n1, d1)} = ${frac(`${n1}\\cdot ${k1}`, `${d1}\\cdot ${k1}`)} = ${frac(A, m)}`);
    parts.push(k2 === 1 ? `${frac(n2, d2)}` : `${frac(n2, d2)} = ${frac(`${n2}\\cdot ${k2}`, `${d2}\\cdot ${k2}`)} = ${frac(B, m)}`);
    steps.push({ k: 'sol.frac.rewrite', p: { m }, m: parts.join(',\\qquad ') });
    steps.push({ k: `sol.frac.combine.${opKey}`, p: {} });
  }
  // the last step so far ("same denominator" or "combine") shows the numerator arithmetic
  const R = op === '+' ? A + B : A - B;
  steps[steps.length - 1].m = `${frac(A, m)} ${op} ${frac(B, m)} = ${frac(`${A} ${op} ${B}`, m)} = ${R < 0 ? '-' + frac(-R, m) : frac(R, m)}`;
  const g = gcd(R, m);
  if (g > 1) steps.push({ k: 'sol.simplify', p: { g }, m: `${R < 0 ? '-' : ''}${frac(Math.abs(R), m)} = ${R < 0 ? '-' : ''}${frac(`${Math.abs(R)} \\div ${g}`, `${m} \\div ${g}`)} = ${answer.toLatex()}` });
  const mixed = answer.toMixedLatex();
  if (mixed) steps.push({ k: 'sol.mixed', p: {}, m: `${answer.toLatex()} = ${mixed}` });
  return steps;
}

function integerSteps({ params: { nums, ops }, answer }) {
  const steps = [];
  if (ops.length === 1 && (ops[0] === '+' || ops[0] === '-')) {
    const [a, b] = nums;
    const e = ops[0] === '+' ? b : -b;
    if (ops[0] === '-' && b < 0) steps.push({ k: 'sol.int.minusneg', p: {}, m: `${a} - (${b}) = ${a} + ${-b}` });
    if (ops[0] === '+' && b < 0) steps.push({ k: 'sol.int.plusneg', p: {}, m: `${a} + (${b}) = ${a} - ${-b}` });
    if (ops[0] === '-' && b > 0) steps.push({ k: 'sol.int.minuspos', p: {}, m: `${a} - ${b} = ${a} + (${-b})` });
    if (Math.sign(a) === Math.sign(e)) {
      const s = Math.abs(a) + Math.abs(e);
      steps.push({ k: a < 0 ? 'sol.int.same.neg' : 'sol.int.same.pos', p: {}, m: `${Math.abs(a)} + ${Math.abs(e)} = ${s} \\;\\Rightarrow\\; ${answer.toLatex()}` });
    } else {
      const big = Math.abs(a) >= Math.abs(e) ? a : e, small = big === a ? e : a;
      steps.push({ k: big < 0 ? 'sol.int.diff.neg' : 'sol.int.diff.pos', p: { big: `${big}` }, m: `${Math.abs(big)} - ${Math.abs(small)} = ${Math.abs(big) - Math.abs(small)} \\;\\Rightarrow\\; ${answer.toLatex()}` });
    }
    return steps;
  }
  if (ops.length === 1) {
    const [a, b] = nums;
    const absR = ops[0] === '*' ? Math.abs(a * b) : Math.abs(a / b);
    steps.push({ k: ops[0] === '*' ? 'sol.int.mul.abs' : 'sol.int.div.abs', p: {}, m: `${Math.abs(a)} ${opL[ops[0]]} ${Math.abs(b)} = ${absR}` });
    steps.push({ k: Math.sign(a) === Math.sign(b) ? 'sol.int.sign.same' : 'sol.int.sign.diff', p: {}, m: `${par(a)} ${opL[ops[0]]} ${par(b)} = ${answer.toLatex()}` });
    return steps;
  }
  const [a, b, c] = nums;
  const prod = ops[1] === '*' ? b * c : b / c;
  steps.push({ k: 'sol.int.order', p: {}, m: `${par(b)} ${opL[ops[1]]} ${par(c)} = ${prod}` });
  steps.push({ k: 'sol.int.finish', p: {}, m: `${a} ${ops[0]} ${par(prod)} = ${answer.toLatex()}` });
  return steps;
}

function equationSteps({ params: { a, b, c, d }, answer }) {
  const steps = [];
  const A = a - c, R = d - b;
  if (c !== 0) {
    steps.push({ k: 'sol.eq.collect', p: {}, m: `${coefX(a)} - ${par(c)}x = ${d} - ${par(b)}` });
    steps.push({ k: 'sol.eq.combine', p: {}, m: `${coefX(A)} = ${R}` });
  } else {
    steps.push({ k: 'sol.eq.move', p: { b: `${b > 0 ? '+' : '-'}${Math.abs(b)}` }, m: `${coefX(a)} = ${d} ${b > 0 ? '-' : '+'} ${Math.abs(b)} \\;\\Rightarrow\\; ${coefX(a)} = ${R}` });
  }
  if (A !== 1) steps.push({ k: 'sol.eq.divide', p: { A: `${A}` }, m: `x = ${frac(R, A)} = ${answer.toLatex()}` });
  const lhs = answer.mul(a).add(b), rhs = answer.mul(c).add(d);
  const xs = answer.isInt() ? par(Number(answer.n)) : `\\left(${answer.toLatex()}\\right)`;
  const left = `${a}\\cdot ${xs} ${b < 0 ? '-' : '+'} ${Math.abs(b)}`;
  const right = c === 0 ? `${d}` : `${c}\\cdot ${xs} ${d < 0 ? '-' : '+'} ${Math.abs(d)}`;
  steps.push({ k: 'sol.eq.check', p: {}, m: `${left} = ${lhs.toLatex()},\\qquad ${right} = ${rhs.toLatex()}` });
  return steps;
}

function percentSteps({ subtype, params: P, answer }) {
  const dec = (v) => v.toDecimal() || v.toLatex();
  if (subtype === 'of') {
    return [{ k: 'sol.pct.of', p: { p: P.p }, m: `${frac(P.p, 100)} \\cdot ${P.N} = ${frac(P.p * P.N, 100)} = ${dec(answer)}` }];
  }
  if (subtype === 'what') {
    return [{ k: 'sol.pct.what', p: {}, m: `${frac(P.A, P.B)} \\cdot 100\\% = ${dec(answer)}\\%` }];
  }
  if (subtype === 'change') {
    const up = P.dir === 'up', f = up ? 100 + P.p : 100 - P.p;
    const ch = q(P.N * P.p, 100);
    return [
      { k: up ? 'sol.pct.change.up' : 'sol.pct.change.down', p: { p: P.p, f }, m: `${P.N} \\cdot ${frac(f, 100)} = ${dec(answer)}` },
      { k: 'sol.pct.change.check', p: {}, m: `${P.N} \\cdot ${frac(P.p, 100)} = ${dec(ch)},\\qquad ${P.N} ${up ? '+' : '-'} ${dec(ch)} = ${dec(answer)}` },
    ];
  }
  return [
    { k: 'sol.pct.whole', p: { p: P.p, A: P.A }, m: `W \\cdot ${frac(P.p, 100)} = ${P.A}` },
    { k: 'sol.pct.whole.divide', p: {}, m: `W = ${P.A} \\div ${frac(P.p, 100)} = ${frac(`${P.A}\\cdot 100`, P.p)} = ${dec(answer)}` },
  ];
}

const SOLVERS = { fractions: fractionSteps, integers: integerSteps, equations: equationSteps, percent: percentSteps };

/** Full worked solution: the topic steps plus a final answer line. */
export function solve(task) {
  const steps = SOLVERS[task.topic](task);
  steps.push({ k: 'sol.answer', p: {}, m: (task.variable ? `${task.variable} = ` : '') + answerLatex(task) });
  return steps;
}
