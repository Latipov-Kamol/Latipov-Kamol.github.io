// Progress storage. Everything lives in this browser's localStorage under a
// single key. No accounts, no names, nothing is sent anywhere.

import { TOPICS } from './generators.js';
import { START_RATING } from './adaptive.js';
import { randomSeed } from './rng.js';

const KEY = 'math-mistake-coach.v1';

const emptyTopic = () => ({ rating: START_RATING, attempts: 0, correct: 0, unclear: 0, mis: {} });

function fresh(lang) {
  const topics = {};
  for (const t of TOPICS) topics[t] = emptyTopic();
  return { v: 1, lang, topics, seedBase: randomSeed(), counter: 0 };
}

function storage() {
  try { return globalThis.localStorage || null; } catch { return null; } // blocked storage
}

export function loadState(defaultLang) {
  let s = null;
  try { s = JSON.parse(storage()?.getItem(KEY) || 'null'); } catch { s = null; }
  if (!s || s.v !== 1 || typeof s.topics !== 'object') s = fresh(defaultLang);
  for (const t of TOPICS) s.topics[t] = { ...emptyTopic(), ...(s.topics[t] || {}) };
  if (!s.seedBase) s.seedBase = randomSeed();
  if (!Number.isInteger(s.counter)) s.counter = 0;
  return s;
}

export function saveState(s) {
  try { storage()?.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or blocked: keep working in memory */ }
}

/** Delete progress but keep the chosen language. */
export function resetState(s) {
  const lang = s.lang;
  try { storage()?.removeItem(KEY); } catch { /* ignore */ }
  const n = fresh(lang);
  saveState(n);
  return n;
}
