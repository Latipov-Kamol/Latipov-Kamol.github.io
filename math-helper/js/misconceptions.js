// Misconception catalog and matcher.
//
// Each entry knows which tasks it applies to and predicts the exact answer a
// student holding that misconception would give, together with a LaTeX line
// showing the faulty work. A wrong answer is diagnosed only when it equals a
// prediction exactly. If nothing matches, the result is "unclear": the app
// never guesses.

import { q, lcm } from './rational.js';

const frac = (n, d) => `\\frac{${n}}{${d}}`;
const par = (v) => (v < 0 ? `(${v})` : `${v}`);
const coefX = (a) => (a === 1 ? 'x' : a === -1 ? '-x' : `${a}x`);
const L = (v) => v.toLatex();
const sgn = (v) => (v < 0 ? -1 : 1);

// ---------- fractions ----------
const fractions = [
  {
    id: 'frac.add_across',
    predict({ params: { n1, d1, n2, d2, op } }) {
      if (op === '+') {
        const v = q(n1 + n2, d1 + d2);
        return [{ value: v, work: `${frac(`${n1}+${n2}`, `${d1}+${d2}`)} = ${frac(n1 + n2, d1 + d2)}` }];
      }
      if (d1 > d2 && n1 > n2) {
        const v = q(n1 - n2, d1 - d2);
        return [{ value: v, work: `${frac(`${n1}-${n2}`, `${d1}-${d2}`)} = ${frac(n1 - n2, d1 - d2)}` }];
      }
      return [];
    },
  },
  {
    id: 'frac.keep_one_denominator',
    predict({ params: { n1, d1, n2, d2, op } }) {
      if (d1 === d2) return [];
      const top = op === '+' ? n1 + n2 : n1 - n2;
      if (top <= 0) return [];
      return [d1, d2].map((d) => ({ value: q(top, d), work: `${frac(`${n1} ${op} ${n2}`, d)} = ${frac(top, d)}` }));
    },
  },
  {
    id: 'frac.numerators_not_scaled',
    predict({ params: { n1, d1, n2, d2, op } }) {
      if (d1 === d2) return [];
      const top = op === '+' ? n1 + n2 : n1 - n2;
      if (top <= 0) return [];
      const ds = [...new Set([lcm(d1, d2), d1 * d2])].filter((d) => d !== d1 && d !== d2);
      return ds.map((d) => ({ value: q(top, d), work: `${frac(n1, d)} ${op} ${frac(n2, d)} = ${frac(top, d)}` }));
    },
  },
  {
    id: 'frac.sign_lost',
    predict({ params: { n1, d1, n2, d2, op }, answer }) {
      if (op !== '-' || answer.sign() >= 0) return [];
      const m = lcm(d1, d2), A = (n1 * m) / d1, B = (n2 * m) / d2;
      return [{ value: answer.neg(), work: `${frac(A, m)} - ${frac(B, m)} \\;\\to\\; ${frac(`${B}-${A}`, m)} = ${L(answer.neg())}` }];
    },
  },
];

// ---------- integers ----------
const applyOp = (a, o, b) => (o === '+' ? a.add(b) : o === '-' ? a.sub(b) : o === '*' ? a.mul(b) : a.div(b));
const opL = { '+': '+', '-': '-', '*': '\\cdot', '/': '\\div' };

const integers = [
  {
    id: 'int.sum_sign',
    predict({ params: { nums, ops }, latex, answer }) {
      if (ops.length !== 1 || !['+', '-'].includes(ops[0])) return [];
      return [{ value: answer.neg(), work: `${latex} = ${L(answer.neg())}` }];
    },
  },
  {
    id: 'int.added_abs',
    predict({ params: { nums: [a, b], ops } }) {
      if (ops.length !== 1 || !['+', '-'].includes(ops[0])) return [];
      const e = ops[0] === '+' ? b : -b;
      if (sgn(a) === sgn(e)) return [];
      const s = Math.abs(a) + Math.abs(e);
      return [s, -s].map((v) => ({ value: q(v), work: `${Math.abs(a)} + ${Math.abs(e)} = ${s} \\;\\to\\; ${v}` }));
    },
  },
  {
    id: 'int.minus_negative',
    predict({ params: { nums: [a, b], ops } }) {
      if (ops.length !== 1 || ops[0] !== '-' || b >= 0) return [];
      return [{ value: q(a + b), work: `${a} - ${par(b)} \\;\\to\\; ${a} - ${-b} = ${a + b}` }];
    },
  },
  {
    id: 'int.product_sign',
    predict({ params: { nums, ops }, latex, answer }) {
      if (ops.length === 1) {
        if (!['*', '/'].includes(ops[0])) return [];
        return [{ value: answer.neg(), work: `${latex} = ${L(answer.neg())}` }];
      }
      const [a, b, c] = nums.map((v) => q(v));
      const prod = applyOp(b, ops[1], c);
      const wrong = applyOp(a, ops[0], prod.neg());
      return [{ value: wrong, work: `${par(nums[1])} ${opL[ops[1]]} ${par(nums[2])} = ${L(prod.neg())} \\;\\to\\; ${nums[0]} ${ops[0]} ${par(Number(prod.neg().n))} = ${L(wrong)}` }];
    },
  },
  {
    id: 'int.left_to_right',
    predict({ params: { nums, ops } }) {
      if (ops.length !== 2) return [];
      const [a, b, c] = nums.map((v) => q(v));
      const first = applyOp(a, ops[0], b);
      const wrong = applyOp(first, ops[1], c);
      return [{ value: wrong, work: `(${nums[0]} ${ops[0]} ${par(nums[1])}) ${opL[ops[1]]} ${par(nums[2])} = ${par(Number(first.n))} ${opL[ops[1]]} ${par(nums[2])} = ${L(wrong)}` }];
    },
  },
];

// ---------- linear equations ax + b = cx + d ----------
const equations = [
  {
    id: 'eq.const_sign',
    predict({ params: { a, b, c, d } }) {
      const A = a - c;
      if (A === 0) return [];
      const v = q(d + b, A);
      return [{ value: v, work: `${coefX(A)} = ${d} + ${par(b)} = ${d + b} \\;\\Rightarrow\\; x = ${L(v)}` }];
    },
  },
  {
    id: 'eq.var_sign',
    predict({ params: { a, b, c, d } }) {
      if (c === 0 || a + c === 0) return [];
      const v = q(d - b, a + c);
      return [{ value: v, work: `${coefX(a)} + ${par(c)}x = ${d} - ${par(b)} \\;\\Rightarrow\\; ${coefX(a + c)} = ${d - b} \\;\\Rightarrow\\; x = ${L(v)}` }];
    },
  },
  {
    id: 'eq.one_side',
    predict({ params: { a, b, c, d } }) {
      const A = a - c;
      if (A === 1) return [];
      return [{ value: q(d - b), work: `${coefX(A)} = ${d - b} \\;\\Rightarrow\\; x = ${d - b}` }];
    },
  },
  {
    id: 'eq.inverted',
    predict({ params: { a, b, c, d } }) {
      const A = a - c, R = d - b;
      if (R === 0) return [];
      const v = q(A, R);
      return [{ value: v, work: `${coefX(A)} = ${R} \\;\\Rightarrow\\; x = ${frac(A, R)} = ${L(v)}` }];
    },
  },
  {
    id: 'eq.coef_addend',
    predict({ params: { a, b, c, d } }) {
      if (c !== 0) return [];
      const R = d - b;
      return [{ value: q(R - a), work: `${a} + x = ${R} \\;\\Rightarrow\\; x = ${R} - ${par(a)} = ${R - a}` }];
    },
  },
];

// ---------- percentages ----------
const D = (v) => v.toDecimal() || L(v); // percentages read best as decimals
const pct = (v) => `${D(v)}\\%`;
const percent = [
  {
    id: 'pct.part_whole',
    predict({ subtype, params: P }) {
      if (subtype === 'what') {
        const v = q(100 * P.B, P.A);
        return [{ value: v, work: `${frac(P.B, P.A)} \\cdot 100\\% = ${pct(v)}` }];
      }
      if (subtype === 'whole') {
        const v = q(P.A * P.p, 100);
        return [{ value: v, work: `${P.A} \\cdot ${frac(P.p, 100)} = ${D(v)}` }];
      }
      return [];
    },
  },
  {
    id: 'pct.no_100',
    predict({ subtype, params: P }) {
      if (subtype === 'of') return [{ value: q(P.p * P.N), work: `${P.p} \\cdot ${P.N} = ${P.p * P.N}` }];
      if (subtype === 'what') { const v = q(P.A, P.B); return [{ value: v, work: `${frac(P.A, P.B)} = ${D(v)}` }]; }
      if (subtype === 'whole') { const v = q(P.A, P.p); return [{ value: v, work: `${frac(P.A, P.p)} = ${D(v)}` }]; }
      return [];
    },
  },
  {
    id: 'pct.as_amount',
    predict({ subtype, params: P }) {
      if (subtype !== 'change') return [];
      const v = P.dir === 'up' ? P.N + P.p : P.N - P.p;
      return [{ value: q(v), work: `${P.N} ${P.dir === 'up' ? '+' : '-'} ${P.p} = ${v}` }];
    },
  },
  {
    id: 'pct.change_only',
    predict({ subtype, params: P }) {
      if (subtype !== 'change') return [];
      const v = q(P.p * P.N, 100);
      return [{ value: v, work: `${P.N} \\cdot ${frac(P.p, 100)} = ${D(v)}` }];
    },
  },
  {
    id: 'pct.divided_by_p',
    predict({ subtype, params: P }) {
      if (subtype !== 'of') return [];
      const v = q(P.N, P.p);
      return [{ value: v, work: `${P.N} \\div ${P.p} = ${D(v)}` }];
    },
  },
];

export const CATALOG = { fractions, integers, equations, percent };
export const ALL_MISCONCEPTIONS = Object.values(CATALOG).flat();
export const misconceptionTopic = (id) => Object.keys(CATALOG).find((t) => CATALOG[t].some((m) => m.id === id));

/** Every prediction for a task: [{ id, value, work }]. */
export function predictAll(task) {
  const out = [];
  for (const m of CATALOG[task.topic] || []) {
    let preds = [];
    try { preds = m.predict(task); } catch { preds = []; } // e.g. a division by zero means "not applicable"
    for (const p of preds) out.push({ id: m.id, value: p.value, work: p.work });
  }
  return out;
}

/**
 * Diagnose a parsed student answer (a Q).
 * Returns { status: 'correct' } | { status: 'misconception', matches: [{id, work}] } | { status: 'unclear' }.
 * More than one match is only possible if the generator allowed an ambiguous
 * task; then every matching label is reported, never a single guess.
 */
export function diagnose(task, value) {
  if (value.eq(task.answer)) return { status: 'correct' };
  const matches = [];
  for (const p of predictAll(task)) {
    if (p.value.eq(value) && !matches.some((m) => m.id === p.id)) matches.push({ id: p.id, work: p.work });
  }
  return matches.length ? { status: 'misconception', matches } : { status: 'unclear' };
}
