// Plain-text result summaries for the "Copy results" button.
// Short enough to paste into Telegram; contains no names or personal data.

import { t } from './i18n.js';

/** The k most frequent misconception ids: [[id, count], ...]. Ties keep catalog order. */
export function topMistakes(mis, k = 3) {
  return Object.entries(mis || {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, k);
}

/**
 * rows: [{ topic, attempts, correct, unclear, mis }]
 * set:  { level, n, seed } when the results come from a shared task set
 */
export function buildSummary(lang, rows, set = null) {
  const lines = [t(lang, 'copy.head')];
  if (set) lines.push(t(lang, 'copy.set', set));
  const used = rows.filter((r) => r.attempts > 0);
  if (!used.length) {
    lines.push(t(lang, 'copy.empty'));
    return lines.join('\n');
  }
  for (const r of used) {
    const pct = Math.round((100 * r.correct) / r.attempts);
    lines.push(t(lang, 'copy.line', { topic: t(lang, `topic.${r.topic}`), c: r.correct, n: r.attempts, pct }));
    const top = topMistakes(r.mis).map(([id, n]) => `${t(lang, `mis.${id}.name`)} (${n})`);
    let list = top.length ? top.join('; ') : t(lang, 'copy.noMistakes');
    if (r.unclear) list += `; ${t(lang, 'copy.unclear', { n: r.unclear })}`;
    lines.push(top.length ? t(lang, 'copy.mistakes', { list }) : list);
  }
  return lines.join('\n');
}
