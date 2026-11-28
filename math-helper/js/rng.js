// Seeded pseudo-random numbers. The same seed always yields the same
// sequence, which is what makes teacher share links reproducible.

/** Hash any string to a 32-bit unsigned integer (FNV-1a with a final mix). */
export function hashSeed(str) {
  let h = 0x811c9dc5;
  for (const ch of String(str)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}

/** mulberry32: small, fast, good enough for task generation. */
export function makeRng(seed) {
  let a = hashSeed(seed);
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rng = {
    next,
    /** Integer in [lo, hi], inclusive. */
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    /** Integer in [lo, hi] that is not zero. */
    nonZero: (lo, hi) => {
      for (;;) {
        const v = lo + Math.floor(next() * (hi - lo + 1));
        if (v !== 0) return v;
      }
    },
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    sign: () => (next() < 0.5 ? -1 : 1),
    chance: (p) => next() < p,
  };
  return rng;
}

/** A fresh random seed string for practice mode (local only, no network). */
export function randomSeed() {
  const buf = new Uint32Array(1);
  if (globalThis.crypto && globalThis.crypto.getRandomValues) globalThis.crypto.getRandomValues(buf);
  else buf[0] = Math.floor(Math.random() * 4294967296);
  return buf[0].toString(36);
}
