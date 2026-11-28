// Exact rational numbers backed by BigInt.
// Every value in the app (task answers, student answers, misconception
// predictions) is a Q, so comparisons are exact and never use floats.

const big = (v) => (typeof v === 'bigint' ? v : BigInt(v));
const absB = (a) => (a < 0n ? -a : a);

export function gcdB(a, b) {
  a = absB(a);
  b = absB(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

export class Q {
  constructor(n, d = 1n) {
    n = big(n);
    d = big(d);
    if (d === 0n) throw new RangeError('Zero denominator');
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    const g = gcdB(n, d) || 1n;
    this.n = n / g;
    this.d = d / g;
    Object.freeze(this);
  }

  add(o) { o = q(o); return new Q(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o) { o = q(o); return new Q(this.n * o.d - o.n * this.d, this.d * o.d); }
  mul(o) { o = q(o); return new Q(this.n * o.n, this.d * o.d); }
  div(o) {
    o = q(o);
    if (o.n === 0n) throw new RangeError('Division by zero');
    return new Q(this.n * o.d, this.d * o.n);
  }
  neg() { return new Q(-this.n, this.d); }
  abs() { return new Q(absB(this.n), this.d); }
  pow(k) {
    // Integer exponent only.
    k = Number(k);
    if (!Number.isInteger(k)) throw new RangeError('Non-integer exponent');
    if (k < 0) return new Q(1).div(this.pow(-k));
    return new Q(this.n ** BigInt(k), this.d ** BigInt(k));
  }
  eq(o) { o = q(o); return this.n === o.n && this.d === o.d; }
  cmp(o) { o = q(o); const l = this.n * o.d, r = o.n * this.d; return l < r ? -1 : l > r ? 1 : 0; }
  isInt() { return this.d === 1n; }
  isZero() { return this.n === 0n; }
  sign() { return this.n < 0n ? -1 : this.n > 0n ? 1 : 0; }

  /** Exact square root if it exists, otherwise null. */
  sqrt() {
    if (this.n < 0n) return null;
    const rn = isqrt(this.n), rd = isqrt(this.d);
    if (rn * rn !== this.n || rd * rd !== this.d) return null;
    return new Q(rn, rd);
  }

  /** Plain-text form, e.g. "-3/4" or "5". */
  toString() { return this.d === 1n ? `${this.n}` : `${this.n}/${this.d}`; }

  /** LaTeX form. Negative fractions put the minus in front. */
  toLatex() {
    if (this.d === 1n) return `${this.n}`;
    const s = this.n < 0n ? '-' : '';
    return `${s}\\frac{${absB(this.n)}}{${this.d}}`;
  }

  /** Mixed number LaTeX for improper fractions, or null when not improper. */
  toMixedLatex() {
    if (this.d === 1n || absB(this.n) < this.d) return null;
    const a = absB(this.n);
    const s = this.n < 0n ? '-' : '';
    return `${s}${a / this.d}\\tfrac{${a % this.d}}{${this.d}}`;
  }

  /** Exact decimal string if the decimal terminates, otherwise null. */
  toDecimal() {
    let d = this.d;
    let twos = 0, fives = 0;
    while (d % 2n === 0n) { d /= 2n; twos++; }
    while (d % 5n === 0n) { d /= 5n; fives++; }
    if (d !== 1n) return null;
    const places = Math.max(twos, fives);
    if (places === 0) return this.toString();
    const scaled = absB(this.n) * 10n ** BigInt(places) / this.d;
    let str = scaled.toString().padStart(places + 1, '0');
    str = `${str.slice(0, -places)}.${str.slice(-places)}`;
    return (this.n < 0n ? '-' : '') + str;
  }

  /** Approximate number, for the adaptive model and display only. */
  toNumber() { return Number(this.n) / Number(this.d); }
}

function isqrt(n) {
  if (n < 2n) return n;
  let x = BigInt(Math.floor(Math.sqrt(Number(n))));
  while (x * x > n) x--;
  while ((x + 1n) * (x + 1n) <= n) x++;
  return x;
}

/** Coerce a number, bigint or Q into a Q. */
export function q(v, d) {
  if (v instanceof Q) return v;
  if (d !== undefined) return new Q(v, d);
  if (typeof v === 'number' && !Number.isInteger(v)) throw new TypeError('Use integers or Q, not floats');
  return new Q(v);
}

export const gcd = (a, b) => Number(gcdB(big(a), big(b)));
export const lcm = (a, b) => Math.abs(a * b) / gcd(a, b);
