// Answer parser and checker.
//
// Accepted forms (spaces anywhere): integers "-5", fractions "3/4", "6/8",
// "3/-4", mixed numbers "1 1/2", decimals with a dot or comma "0.75" "0,75"
// ".5", percents "75%", powers "2^3", square roots "√16" or "sqrt(16)",
// brackets "(-3)", and an optional "x =" prefix for equations.
// Sums and products are rejected on purpose: the student must give a value,
// not retype the question. Results are exact rationals (Q), never floats.

import { Q, q } from './rational.js';

export class ParseError extends Error {
  constructor(code) { super(code); this.code = code; }
}

function normalize(raw) {
  return String(raw)
    .replace(/[−‒–—]/g, '-') // unicode minus and dashes
    .replace(/[÷∕⁄]/g, '/') // division slash, fraction slash
    .replace(/ /g, ' ')
    .replace(/sqrt/gi, '√')
    .trim();
}

function tokenize(s) {
  const tokens = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === ' ' || ch === '\t') {
      // a space only matters between two numbers ("1 1/2"); remember it
      if (tokens.length && tokens[tokens.length - 1].t !== 'sp') tokens.push({ t: 'sp' });
      i++;
      continue;
    }
    if (/[0-9.,]/.test(ch)) {
      let j = i;
      while (j < s.length && /[0-9.,]/.test(s[j])) j++;
      const text = s.slice(i, j);
      if ((text.match(/[.,]/g) || []).length > 1 || text === '.' || text === ',') throw new ParseError('format');
      tokens.push({ t: 'num', v: text });
      i = j;
      continue;
    }
    if ('-+/^%()√'.includes(ch)) { tokens.push({ t: ch }); i++; continue; }
    throw new ParseError('chars');
  }
  // drop spaces next to operators; keep spaces between two number-like tokens
  return tokens.filter((tok, k) => tok.t !== 'sp' || (tokens[k - 1] && tokens[k + 1] && tokens[k - 1].t === 'num' && tokens[k + 1].t === 'num'));
}

function decimalToQ(text) {
  const [ip, fp = ''] = text.replace(',', '.').split('.');
  const digits = (ip || '0') + fp;
  return new Q(BigInt(digits), 10n ** BigInt(fp.length));
}

/**
 * Grammar (no + - * between values):
 *   answer   := sign? quantity '%'?
 *   quantity := INT SP fraction        (mixed number)
 *             | power ('/' sign? power)?
 *   power    := atom ('^' sign? INT)?
 *   atom     := NUM | '(' answer ')' | '√' atom
 */
function parseTokens(tokens) {
  let pos = 0;
  const peek = () => tokens[pos];
  const take = (t) => (peek() && peek().t === t ? tokens[pos++] : null);
  const fail = (c = 'format') => { throw new ParseError(c); };

  function sign() {
    let s = 1;
    while (peek() && (peek().t === '-' || peek().t === '+')) if (tokens[pos++].t === '-') s = -s;
    return s;
  }
  function atom() {
    const tok = peek();
    if (!tok) fail();
    if (tok.t === 'num') { pos++; return decimalToQ(tok.v); }
    if (take('(')) { const v = answer(); if (!take(')')) fail(); return v; }
    if (take('√')) {
      const v = atom();
      const r = v.sqrt();
      if (!r) fail('inexact');
      return r;
    }
    return fail();
  }
  function power() {
    let base = atom();
    if (take('^')) {
      const s = sign();
      const e = peek();
      if (!e || e.t !== 'num' || /[.,]/.test(e.v)) fail();
      pos++;
      const k = s * Number(e.v);
      if (Math.abs(k) > 64) fail('format');
      if (base.isZero() && k < 0) fail('zero');
      base = base.pow(k);
    }
    return base;
  }
  function quantity() {
    // mixed number: INT space INT/INT
    if (peek() && peek().t === 'num' && tokens[pos + 1] && tokens[pos + 1].t === 'sp') {
      const whole = tokens[pos].v;
      if (/[.,]/.test(whole)) fail();
      pos += 2;
      const n = take('num'); if (!n || !take('/')) fail();
      const d = take('num'); if (!d) fail();
      if (/[.,]/.test(n.v) || /[.,]/.test(d.v)) fail();
      const fr = new Q(BigInt(n.v), BigInt(d.v) === 0n ? fail('zero') : BigInt(d.v));
      if (fr.cmp(1) >= 0) fail();
      return new Q(BigInt(whole)).add(fr);
    }
    let v = power();
    if (take('/')) {
      const s = sign();
      const den = power();
      if (den.isZero()) fail('zero');
      v = v.div(den).mul(s);
    }
    return v;
  }
  function answer() {
    const s = sign();
    let v = quantity().mul(s);
    if (take('%')) v = v.div(100);
    if (peek() && peek().t === 'sp') fail();
    return v;
  }

  const v = answer();
  if (pos !== tokens.length) fail(peek() && ['-', '+'].includes(peek().t) ? 'single' : 'format');
  return v;
}

/**
 * Parse raw input into { value: Q, hadPercent: boolean }.
 * For answerType 'percent', "25%" and "25" both mean 25 percent.
 * For answerType 'number', "50%" means 1/2.
 * Throws ParseError with code: empty | chars | format | single | zero | inexact | variable.
 */
export function parseAnswer(raw, { answerType = 'number', variable = null } = {}) {
  let s = normalize(raw);
  // "x = 3" for equations (any single latin letter is allowed as the variable)
  const m = s.match(/^([a-zA-Z])\s*=\s*(.*)$/);
  if (m) {
    if (variable && m[1].toLowerCase() !== variable) throw new ParseError('variable');
    s = m[2].trim();
  }
  if (!s) throw new ParseError('empty');
  if (/[a-zA-Z]/.test(s)) throw new ParseError('chars');
  if (/[*×·]/.test(s)) throw new ParseError('single');
  const tokens = tokenize(s);
  if (!tokens.length) throw new ParseError('empty');
  const hadPercent = tokens.some((t) => t.t === '%');
  let value = parseTokens(tokens);
  if (answerType === 'percent' && hadPercent) value = value.mul(100);
  return { value, hadPercent };
}

/** Convenience: true/false equivalence check against an expected Q. */
export function isEquivalent(raw, expected, opts) {
  try { return parseAnswer(raw, opts).value.eq(q(expected)); } catch { return false; }
}

/**
 * LaTeX of the input exactly as typed (not reduced), shown live under the
 * input field, or null while the input does not parse.
 */
export function previewLatex(raw, opts) {
  try { parseAnswer(raw, opts); } catch { return null; }
  let s = normalize(raw).replace(/^([a-zA-Z])\s*=\s*/, (m, v) => `${v.toLowerCase()} = `);
  s = s.replace(/\s*([/^%()√])\s*/g, '$1').replace(/([-+])\s+/g, '$1');
  s = s.replace(/(\d+)\s+(\d+)\/(\d+)/g, '$1\\tfrac{$2}{$3}'); // mixed number
  s = s.replace(/√\(([^()]*)\)/g, '\\sqrt{$1}').replace(/√([0-9.,]+)/g, '\\sqrt{$1}');
  s = s.replace(/\^([-+]?\d+)/g, '^{$1}');
  const operand = String.raw`(\\sqrt\{[^}]*\}|\([^()]*\)|[0-9.,]+(?:\^\{[-+]?\d+\})?)`;
  const unwrap = (x) => x.replace(/^\((.*)\)$/, '$1');
  s = s.replace(new RegExp(`${operand}/([-+]?)${operand}`, 'g'), (m, a, sg, b) => `${sg}\\frac{${unwrap(a)}}{${unwrap(b)}}`);
  return s.replace(/%/g, '\\%').replace(/,/g, '{,}');
}
