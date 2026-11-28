// UI controller: practice, teacher worksheets, progress. Plain DOM, no framework.

import { TOPICS, LEVELS, taskFromSeed, generateSet, similarTask } from './generators.js';
import { parseAnswer, previewLatex, ParseError } from './checker.js';
import { diagnose } from './misconceptions.js';
import { solve, answerLatex, answerPlain } from './solutions.js';
import { update, pickLevel } from './adaptive.js';
import { LANGS, DEFAULT_LANG, t as tr } from './i18n.js';
import { loadState, saveState, resetState } from './storage.js';
import { buildSummary, topMistakes } from './results.js';
import { randomSeed } from './rng.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

let S = loadState(DEFAULT_LANG);
if (!LANGS.includes(S.lang)) S.lang = DEFAULT_LANG;
const t = (key, params) => tr(S.lang, key, params);

// ---------- math rendering ----------
function renderMath(target, latex, display = false) {
  const span = el('span', display ? 'math-d' : 'math-i');
  if (window.katex) {
    try { window.katex.render(latex, span, { throwOnError: false, displayMode: display, strict: 'ignore' }); } catch { span.textContent = latex; }
  } else span.textContent = latex;
  target.appendChild(span);
  return span;
}
/** Text with $...$ segments rendered as inline math. */
function renderRich(target, text) {
  target.textContent = '';
  text.split('$').forEach((part, i) => {
    if (i % 2) renderMath(target, part.trim());
    else if (part) target.appendChild(document.createTextNode(part));
  });
  return target;
}
const rich = (tag, cls, text) => renderRich(el(tag, cls), text);

// ---------- app state (not persisted unless noted) ----------
const ui = {
  view: 'practice',
  topic: 'fractions',
  levelChoice: 'auto',
  task: null,
  answered: false,
  lastDiag: null,
  set: null, // { topic, level, n, seed, tasks, i, results: [], extra: false }
  kbdOn: matchMedia('(pointer: coarse)').matches,
  sheet: null,
};

// ---------- static text ----------
function applyStaticText() {
  document.documentElement.lang = S.lang;
  document.querySelectorAll('[data-i]').forEach((n) => renderRich(n, t(n.dataset.i)));
  document.querySelectorAll('[data-i-aria]').forEach((n) => n.setAttribute('aria-label', t(n.dataset.iAria)));
  document.querySelectorAll('.lang button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === S.lang)));
}

function setLang(lang) {
  if (!LANGS.includes(lang)) return;
  S.lang = lang;
  saveState(S);
  rerenderAll();
}

function rerenderAll() {
  applyStaticText();
  renderPickers();
  renderKeyboard();
  renderTask(true);
  renderPreview();
  if (ui.answered && ui.lastDiag) $('answer-error').textContent = '';
  renderStats();
  if (ui.set) renderBanner();
  if (ui.set && ui.set.i >= ui.set.tasks.length) renderSetDone();
  renderTeacherForm();
  renderSheet();
  renderProgress();
}

// ---------- tabs ----------
function showView(view, focus = false) {
  if (ui.view !== view) window.scrollTo(0, 0);
  ui.view = view;
  for (const b of document.querySelectorAll('[role=tab]')) {
    const on = b.dataset.view === view;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
    if (on && focus) b.focus();
  }
  for (const v of ['practice', 'teacher', 'progress']) $(`view-${v}`).hidden = v !== view;
  if (view === 'progress') renderProgress();
  if (view === 'teacher' && !ui.sheet) generateSheet();
}

// ---------- pickers ----------
function renderPickers() {
  const tl = $('topic-list');
  tl.textContent = '';
  for (const topic of TOPICS) {
    const b = el('button', 'topic');
    b.type = 'button';
    b.dataset.topic = topic;
    b.setAttribute('aria-pressed', String(topic === ui.topic));
    b.append(el('b', '', t(`topic.${topic}`)), el('small', '', t(`topic.${topic}.desc`)));
    b.addEventListener('click', () => { if (ui.topic !== topic) { ui.topic = topic; renderPickers(); newTask(); } });
    tl.appendChild(b);
  }
  const ll = $('level-list');
  ll.textContent = '';
  for (const lv of ['auto', ...LEVELS]) {
    const b = el('button', '', lv === 'auto' ? t('level.auto') : String(lv));
    b.type = 'button';
    if (lv !== 'auto') b.setAttribute('aria-label', t('level.n', { n: lv }));
    b.setAttribute('aria-pressed', String(lv === ui.levelChoice));
    b.addEventListener('click', () => { if (ui.levelChoice !== lv) { ui.levelChoice = lv; renderPickers(); newTask(); } });
    ll.appendChild(b);
  }
  $('adaptive-note').hidden = ui.levelChoice !== 'auto';
}

// ---------- tasks ----------
function currentLevel() {
  return ui.levelChoice === 'auto' ? pickLevel(S.topics[ui.topic].rating) : ui.levelChoice;
}

function newTask() {
  if (ui.set) return nextSetTask();
  ui.task = taskFromSeed(ui.topic, currentLevel(), S.seedBase, S.counter++);
  saveState(S);
  ui.answered = false;
  ui.lastDiag = null;
  renderTask();
}

function renderTask(keepFeedback = false) {
  const task = ui.task;
  if (!task) return;
  const meta = [t(`topic.${task.topic}`), t('level.n', { n: task.level })];
  if (ui.set) meta.push(ui.set.extra ? t('set.extra') : t('set.progress', { i: ui.set.i + 1, n: ui.set.tasks.length }));
  $('task-meta').textContent = meta.join(' · ');
  renderRich($('prompt-text'), t(task.prompt.key, task.prompt.params || {}));
  const pm = $('prompt-math');
  pm.textContent = '';
  if (task.latex) renderMath(pm, task.latex, true);
  pm.hidden = !task.latex;

  const input = $('answer');
  if (!keepFeedback) {
    input.value = '';
    $('answer-error').textContent = '';
    $('answer-preview').textContent = '';
    $('feedback').textContent = '';
  } else if (ui.answered) {
    renderFeedback(); // re-translate
  }
  input.disabled = ui.answered;
  $('check-btn').disabled = ui.answered;
  $('skip-btn').hidden = ui.answered;
  $('next-btn').hidden = !ui.answered;
  $('similar-btn').hidden = !(ui.answered && ui.lastDiag && ui.lastDiag.status !== 'correct' && ui.lastDiag.status !== 'skipped');
  $('kbd').querySelectorAll('button').forEach((b) => { b.disabled = ui.answered; });
  // after an answer the keypad only takes space (mostly on phones): hide it
  $('kbd').hidden = !ui.kbdOn || ui.answered;
  $('kbd-toggle').parentElement.hidden = ui.answered;
  if (!keepFeedback && ui.view === 'practice' && document.activeElement && document.activeElement.closest('#task-card')) input.focus();
}

function recordResult(correct, diag) {
  const task = ui.task;
  const st = S.topics[task.topic];
  st.attempts++;
  if (correct) st.correct++;
  if (diag && diag.status === 'misconception') for (const m of diag.matches) st.mis[m.id] = (st.mis[m.id] || 0) + 1;
  if (diag && diag.status === 'unclear') st.unclear++;
  st.rating = update(st.rating, task.level, correct);
  saveState(S);
  if (ui.set && !ui.set.extra) ui.set.results.push({ correct, mis: diag && diag.status === 'misconception' ? diag.matches.map((m) => m.id) : [], unclear: diag && diag.status === 'unclear' });
}

function check() {
  if (ui.answered) return goNext();
  const task = ui.task;
  const raw = $('answer').value;
  let parsed;
  try {
    parsed = parseAnswer(raw, task);
  } catch (e) {
    if (e instanceof ParseError) {
      $('answer-error').textContent = t(`err.${e.code}`);
      $('answer').setAttribute('aria-invalid', 'true');
      $('answer').focus();
      return;
    }
    throw e;
  }
  $('answer').removeAttribute('aria-invalid');
  $('answer-error').textContent = '';
  const diag = diagnose(task, parsed.value);
  diag.value = parsed.value;
  diag.raw = raw;
  ui.answered = true;
  ui.lastDiag = diag;
  recordResult(diag.status === 'correct', diag);
  renderTask(true);
  renderFeedback();
  renderStats();
  $('next-btn').focus({ preventScroll: true });
  $('feedback').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function skip() {
  if (ui.answered) return;
  ui.answered = true;
  ui.lastDiag = { status: 'skipped' };
  if (ui.set && !ui.set.extra) ui.set.results.push({ correct: false, mis: [], unclear: false, skipped: true });
  renderTask(true);
  renderFeedback();
  renderStats();
  $('next-btn').focus({ preventScroll: true });
}

function renderSolution(parent, open) {
  const det = el('details', 'solution');
  det.open = open;
  det.appendChild(el('summary', '', t('fb.solution')));
  const ol = el('ol', 'steps');
  for (const st of solve(ui.task)) {
    const li = el('li');
    li.appendChild(rich('p', '', t(st.k, st.p)));
    if (st.m) { const d = el('div', 'step-math'); renderMath(d, st.m, true); li.appendChild(d); }
    ol.appendChild(li);
  }
  det.appendChild(ol);
  parent.appendChild(det);
}

function renderFeedback() {
  const fb = $('feedback');
  fb.textContent = '';
  const d = ui.lastDiag;
  if (!d) return;
  const task = ui.task;
  if (d.status === 'skipped') {
    const box = el('div', 'fb neutral');
    box.appendChild(el('p', 'fb-title', t('fb.skipped')));
    fb.appendChild(box);
    renderSolution(fb, true);
    return;
  }
  // show the answer as the student typed it (8/14 stays 8/14), not reduced
  const userLatex = previewLatex(d.raw, task) || answerLatex(task, d.value).split(' = ')[0];
  if (d.status === 'correct') {
    const box = el('div', 'fb ok');
    const canonical = answerPlain(task);
    const typedCanonical = d.raw.replace(/\s+/g, '').replace(/^x=/i, '') === canonical.replace(/\s+/g, '');
    box.appendChild(rich('p', 'fb-title', typedCanonical ? t('fb.correct') : t('fb.correct.form', { v: answerLatex(task) })));
    fb.appendChild(box);
    renderSolution(fb, false);
    return;
  }
  const box = el('div', 'fb bad');
  box.appendChild(el('p', 'fb-title', t('fb.wrong')));
  box.appendChild(rich('p', '', t('fb.yours', { v: userLatex, c: answerLatex(task) })));
  fb.appendChild(box);
  if (d.status === 'misconception') {
    const dg = el('section', 'diag');
    dg.setAttribute('aria-label', t('fb.diag.title'));
    dg.appendChild(el('p', 'tag', t('fb.diag.title')));
    if (d.matches.length > 1) dg.appendChild(el('p', '', t('fb.diag.multi')));
    for (const m of d.matches) {
      dg.appendChild(el('h3', '', t(`mis.${m.id}.name`)));
      dg.appendChild(el('p', 'did', t('fb.diag.did')));
      const w = el('div', 'work');
      renderMath(w, m.work, true);
      dg.appendChild(w);
      dg.appendChild(rich('p', '', t(`mis.${m.id}.explain`)));
    }
    fb.appendChild(dg);
  } else {
    const dg = el('section', 'diag unclear');
    dg.appendChild(el('p', 'tag', t('fb.unclear.title')));
    dg.appendChild(el('p', '', t('fb.unclear.text')));
    fb.appendChild(dg);
  }
  renderSolution(fb, true);
}

function goNext() {
  if (ui.set) {
    if (ui.set.extra) ui.set.extra = false;
    else ui.set.i++;
    return nextSetTask();
  }
  newTask();
}

function trySimilar() {
  const d = ui.lastDiag;
  const misId = d && d.status === 'misconception' ? d.matches[0].id : null;
  const sim = similarTask(ui.task, misId, `${S.seedBase}-${S.counter++}`);
  saveState(S);
  if (ui.set) {
    if (!ui.set.extra) ui.set.i++; // the scored task is finished; the extra one sits between tasks
    ui.set.extra = true;
  }
  ui.task = sim;
  ui.answered = false;
  ui.lastDiag = null;
  renderTask();
  $('answer').focus();
}

// ---------- stats line ----------
function renderStats() {
  const box = $('stats');
  box.textContent = '';
  if (ui.set) {
    const r = ui.set.results;
    box.appendChild(el('span', '', t('stats.score', { c: r.filter((x) => x.correct).length, n: r.length })));
    return;
  }
  const st = S.topics[ui.topic];
  box.appendChild(el('span', '', t('stats.score', { c: st.correct, n: st.attempts })));
  box.appendChild(el('span', '', t('stats.ability', { r: Math.round(st.rating) })));
  box.appendChild(el('span', '', t('stats.next', { n: pickLevel(st.rating) })));
  const cp = el('button', 'btn sm', t('copy.btn'));
  cp.type = 'button';
  cp.dataset.copy = 'all';
  cp.addEventListener('click', () => copyResults('all', cp));
  box.appendChild(cp);
}

// ---------- shared task sets (?topic=&level=&n=&seed=) ----------
function readSetParams() {
  const p = new URLSearchParams(location.search);
  const topic = p.get('topic'), level = Number(p.get('level')), n = Number(p.get('n')), seed = (p.get('seed') || '').slice(0, 32);
  if (!TOPICS.includes(topic) || !LEVELS.includes(level) || !Number.isInteger(n) || n < 1 || n > 40 || !seed) return null;
  return { topic, level, n, seed };
}

function startSet(params) {
  ui.set = { ...params, tasks: generateSet(params.topic, params.level, params.n, params.seed), i: 0, results: [], extra: false };
  ui.topic = params.topic;
  $('pickers').hidden = true;
  $('set-banner').hidden = false;
  $('set-done').hidden = true;
  $('task-card').hidden = false;
  nextSetTask();
}

function nextSetTask() {
  const s = ui.set;
  renderBanner();
  if (s.i >= s.tasks.length) return renderSetDone();
  ui.task = s.tasks[s.i];
  ui.answered = false;
  ui.lastDiag = null;
  renderTask();
  renderStats();
}

function renderBanner() {
  const s = ui.set;
  $('set-banner-text').textContent = t('set.banner', { topic: t(`topic.${s.topic}`), level: s.level, n: s.n, seed: s.seed });
}

function setRows() {
  const s = ui.set;
  const mis = {};
  let unclear = 0;
  for (const r of s.results) { for (const id of r.mis) mis[id] = (mis[id] || 0) + 1; if (r.unclear) unclear++; }
  return [{ topic: s.topic, attempts: s.results.length, correct: s.results.filter((r) => r.correct).length, unclear, mis }];
}

function renderSetDone() {
  $('task-card').hidden = true;
  const box = $('set-done');
  box.hidden = false;
  const [row] = setRows();
  $('set-done-score').textContent = t('set.score', { c: row.correct, n: ui.set.tasks.length });
  const m = $('set-done-mistakes');
  m.textContent = '';
  const top = topMistakes(row.mis);
  if (top.length) {
    m.appendChild(el('h3', '', t('progress.top')));
    const ul = el('ul', 'mis-list');
    for (const [id, n] of top) ul.appendChild(el('li', '', `${t(`mis.${id}.name`)} (${n})`));
    m.appendChild(ul);
  }
  if (row.unclear) m.appendChild(el('p', 'note', t('progress.unclear', { n: row.unclear })));
  renderStats();
  renderBanner();
  if (document.activeElement === document.body || !document.activeElement || document.activeElement.closest('#task-card')) $('set-done-title').setAttribute('tabindex', '-1'), $('set-done-title').focus();
}

function leaveSet() {
  ui.set = null;
  history.replaceState(null, '', location.pathname);
  $('pickers').hidden = false;
  $('set-banner').hidden = true;
  $('set-done').hidden = true;
  $('task-card').hidden = false;
  renderPickers();
  newTask();
  renderStats();
}

// ---------- copy results ----------
function summaryText(kind) {
  if (kind === 'set' && ui.set) return buildSummary(S.lang, setRows(), { level: ui.set.level, n: ui.set.tasks.length, seed: ui.set.seed });
  if (ui.set && ui.set.results.length) return buildSummary(S.lang, setRows(), { level: ui.set.level, n: ui.set.tasks.length, seed: ui.set.seed });
  return buildSummary(S.lang, TOPICS.map((topic) => ({ topic, ...S.topics[topic] })));
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fall back */ }
  const ta = el('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

async function copyResults(kind) {
  const text = summaryText(kind);
  const ok = await copyText(text);
  const where = kind === 'set' ? 'set' : ui.view === 'progress' ? 'all' : null;
  if (where) {
    const out = document.querySelector(`[data-copy-out="${where}"]`);
    out.value = text;
    out.hidden = false;
    document.querySelector(`[data-copy-status="${where}"]`).textContent = ok ? t('copy.done') : t('copy.fail');
    if (!ok) out.select();
  } else {
    const box = $('stats');
    let st = box.querySelector('.status');
    if (!st) { st = el('span', 'status'); box.appendChild(st); }
    st.textContent = ok ? t('copy.done') : t('copy.fail');
    if (!ok) { showView('progress'); copyResults('all'); }
  }
}

// ---------- on-screen keyboard ----------
const KEYS = [
  ['7'], ['8'], ['9'], ['/', 'a/b'], ['^', 'xⁿ', 'kbd.pow'], ['back', '⌫', 'kbd.back'],
  ['4'], ['5'], ['6'], ['-', '−'], ['√', '√', 'kbd.sqrt'], ['clear', 'C', 'kbd.clear'],
  ['1'], ['2'], ['3'], ['%'], ['('], [')'],
  ['0'], [','], ['.'], [' ', '␣'], ['left', '←', 'kbd.left'], ['right', '→', 'kbd.right'],
];

function renderKeyboard() {
  const k = $('kbd');
  k.textContent = '';
  for (const [key, label, aria] of KEYS) {
    const b = el('button', key.length > 1 ? 'k fn' : 'k', label || key);
    b.type = 'button';
    b.dataset.key = key;
    if (aria) b.setAttribute('aria-label', t(aria));
    else if (key === ' ') b.setAttribute('aria-label', 'space');
    else if (key === '-') b.setAttribute('aria-label', 'minus');
    b.disabled = ui.answered;
    k.appendChild(b);
  }
  k.hidden = !ui.kbdOn || ui.answered;
  const tg = $('kbd-toggle');
  tg.textContent = ui.kbdOn ? t('btn.syskbd') : t('btn.mathkbd');
  tg.setAttribute('aria-pressed', String(ui.kbdOn));
  $('answer').setAttribute('inputmode', ui.kbdOn && matchMedia('(pointer: coarse)').matches ? 'none' : 'text');
}

function pressKey(key) {
  const input = $('answer');
  if (input.disabled) return;
  const s = input.selectionStart ?? input.value.length, e = input.selectionEnd ?? s;
  const v = input.value;
  let pos = s;
  if (key === 'back') {
    if (s !== e) { input.value = v.slice(0, s) + v.slice(e); pos = s; } else if (s > 0) { input.value = v.slice(0, s - 1) + v.slice(s); pos = s - 1; }
  } else if (key === 'clear') { input.value = ''; pos = 0; }
  else if (key === 'left') pos = Math.max(0, s - 1);
  else if (key === 'right') pos = Math.min(v.length, e + 1);
  else { input.value = v.slice(0, s) + key + v.slice(e); pos = s + key.length; }
  input.focus({ preventScroll: true });
  input.setSelectionRange(pos, pos);
  onInput();
}

function onInput() {
  $('answer-error').textContent = '';
  $('answer').removeAttribute('aria-invalid');
  renderPreview();
}

function renderPreview() {
  const raw = $('answer').value;
  const p = $('answer-preview');
  p.textContent = '';
  if (!raw.trim() || !ui.task) return;
  const latex = previewLatex(raw, ui.task);
  if (latex) {
    p.appendChild(document.createTextNode(`${t('answer.preview')}: `));
    renderMath(p, latex);
  }
}

// ---------- teacher ----------
function renderTeacherForm() {
  const ts = $('ws-topic'), ls = $('ws-level');
  const tv = ts.value || ui.topic, lv = ls.value || '1';
  ts.textContent = '';
  for (const topic of TOPICS) { const o = el('option', '', t(`topic.${topic}`)); o.value = topic; ts.appendChild(o); }
  ts.value = tv;
  ls.textContent = '';
  for (const l of LEVELS) { const o = el('option', '', t('level.n', { n: l })); o.value = String(l); ls.appendChild(o); }
  ls.value = lv;
  if (!$('ws-seed').value) $('ws-seed').value = randomSeed().slice(0, 6);
}

function sheetParams() {
  let n = Math.round(Number($('ws-n').value));
  if (!Number.isFinite(n) || n < 1) n = 1;
  if (n > 40) n = 40;
  $('ws-n').value = String(n);
  let seed = $('ws-seed').value.trim().replace(/\s+/g, '-').slice(0, 32);
  if (!seed) { seed = randomSeed().slice(0, 6); }
  $('ws-seed').value = seed;
  return { topic: $('ws-topic').value, level: Number($('ws-level').value), n, seed };
}

function shareUrl(p) {
  const u = new URL(location.href);
  u.search = new URLSearchParams({ topic: p.topic, level: String(p.level), n: String(p.n), seed: p.seed }).toString();
  u.hash = '';
  return u.toString();
}

function generateSheet() {
  const p = sheetParams();
  ui.sheet = { ...p, tasks: generateSet(p.topic, p.level, p.n, p.seed) };
  $('ws-link').value = shareUrl(p);
  $('ws-status').textContent = '';
  renderSheet();
}

function renderSheet() {
  const box = $('sheet');
  box.textContent = '';
  const s = ui.sheet;
  if (!s) return;
  const meta = t('ws.meta', { topic: t(`topic.${s.topic}`), level: s.level, n: s.tasks.length, seed: s.seed });

  const page1 = el('div', 'sheet-page');
  const head = el('div', 'ws-head');
  head.appendChild(el('h2', '', t(`topic.${s.topic}`)));
  head.appendChild(el('p', 'ws-meta', meta));
  const fields = el('div', 'ws-fields');
  for (const k of ['ws.name', 'ws.class', 'ws.date']) { const f = el('span', 'ws-field'); f.append(el('span', '', t(k)), el('span', 'ws-line')); fields.appendChild(f); }
  head.appendChild(fields);
  // "Calculate." / "Solve the equation." is said once in the header, not per task
  const shared = s.tasks.every((x) => x.prompt.key === s.tasks[0].prompt.key && !x.prompt.params);
  head.appendChild(rich('p', 'ws-instr', (shared ? t(s.tasks[0].prompt.key) + ' ' : '') + t('ws.instr')));
  page1.appendChild(head);
  const ol = el('ol', 'ws-tasks');
  for (const task of s.tasks) {
    const li = el('li');
    if (!shared) li.appendChild(rich('p', 'ws-q', t(task.prompt.key, task.prompt.params || {})));
    if (task.latex) { const m = el('div', 'ws-m'); renderMath(m, task.latex, true); li.appendChild(m); }
    const ans = el('div', 'ws-ans');
    if (task.variable) renderMath(ans, `${task.variable} =`);
    li.appendChild(ans);
    ol.appendChild(li);
  }
  page1.appendChild(ol);
  box.appendChild(page1);

  const page2 = el('div', 'sheet-page key');
  const h2 = el('div', 'ws-head');
  h2.appendChild(el('h2', '', t('ws.key')));
  h2.appendChild(el('p', 'ws-meta', meta));
  page2.appendChild(h2);
  const ok = el('ol', 'ws-key');
  for (const task of s.tasks) {
    const li = el('li');
    renderMath(li, (task.variable ? `${task.variable} = ` : '') + answerLatex(task));
    ok.appendChild(li);
  }
  page2.appendChild(ok);
  box.appendChild(page2);
}

// ---------- progress ----------
function renderProgress() {
  const tb = $('progress-table');
  tb.textContent = '';
  const cap = el('caption', 'sr-only', t('progress.title'));
  tb.appendChild(cap);
  const thead = el('thead'), hr = el('tr');
  for (const k of ['progress.topic', 'progress.attempts', 'progress.correct', 'progress.ability', 'progress.level', 'progress.top']) {
    const th = el('th', '', t(k));
    th.scope = 'col';
    hr.appendChild(th);
  }
  thead.appendChild(hr);
  tb.appendChild(thead);
  const body = el('tbody');
  for (const topic of TOPICS) {
    const st = S.topics[topic];
    const tr = el('tr');
    const th = el('th', '', t(`topic.${topic}`));
    th.scope = 'row';
    tr.appendChild(th);
    tr.appendChild(el('td', 'num', String(st.attempts)));
    tr.appendChild(el('td', 'num', st.attempts ? `${st.correct} (${Math.round((100 * st.correct) / st.attempts)}%)` : '0'));
    tr.appendChild(el('td', 'num', String(Math.round(st.rating))));
    tr.appendChild(el('td', 'num', String(pickLevel(st.rating))));
    const td = el('td');
    const top = topMistakes(st.mis);
    if (!top.length && !st.unclear) td.textContent = st.attempts ? t('copy.noMistakes') : t('progress.none');
    else {
      const ul = el('ul', 'mis-list');
      for (const [id, n] of top) ul.appendChild(el('li', '', `${t(`mis.${id}.name`)} (${n})`));
      if (st.unclear) ul.appendChild(el('li', 'muted', t('progress.unclear', { n: st.unclear })));
      td.appendChild(ul);
    }
    tr.appendChild(td);
    body.appendChild(tr);
  }
  tb.appendChild(body);
}

// ---------- wiring ----------
function wire() {
  document.querySelectorAll('.lang button').forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));
  const tabs = [...document.querySelectorAll('[role=tab]')];
  tabs.forEach((b, i) => {
    b.addEventListener('click', () => showView(b.dataset.view));
    b.addEventListener('keydown', (e) => {
      let j = null;
      if (e.key === 'ArrowRight') j = (i + 1) % tabs.length;
      if (e.key === 'ArrowLeft') j = (i - 1 + tabs.length) % tabs.length;
      if (e.key === 'Home') j = 0;
      if (e.key === 'End') j = tabs.length - 1;
      if (j !== null) { e.preventDefault(); showView(tabs[j].dataset.view, true); }
    });
  });

  $('answer-form').addEventListener('submit', (e) => { e.preventDefault(); check(); });
  $('answer').addEventListener('input', onInput);
  $('next-btn').addEventListener('click', goNext);
  $('skip-btn').addEventListener('click', skip);
  $('similar-btn').addEventListener('click', trySimilar);
  $('kbd').addEventListener('pointerdown', (e) => { if (e.target.closest('button')) e.preventDefault(); }); // keep focus and caret in the input
  $('kbd').addEventListener('click', (e) => { const b = e.target.closest('button[data-key]'); if (b) pressKey(b.dataset.key); });
  $('kbd-toggle').addEventListener('click', () => { ui.kbdOn = !ui.kbdOn; renderKeyboard(); $('answer').focus(); });

  // Enter moves on after feedback, wherever the focus is inside the task card
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || ui.view !== 'practice' || !ui.answered) return;
    const a = document.activeElement;
    if (a && (a.tagName === 'BUTTON' || a.tagName === 'SUMMARY' || a.tagName === 'A' || a.tagName === 'TEXTAREA')) return;
    e.preventDefault();
    goNext();
  });

  $('set-leave').addEventListener('click', leaveSet);
  $('set-restart').addEventListener('click', () => startSet({ topic: ui.set.topic, level: ui.set.level, n: ui.set.n, seed: ui.set.seed }));
  document.querySelectorAll('button[data-copy]').forEach((b) => b.addEventListener('click', () => copyResults(b.dataset.copy)));

  $('ws-form').addEventListener('submit', (e) => { e.preventDefault(); generateSheet(); });
  for (const id of ['ws-topic', 'ws-level']) $(id).addEventListener('change', generateSheet);
  $('ws-n').addEventListener('change', generateSheet);
  $('ws-seed').addEventListener('change', generateSheet);
  $('ws-newseed').addEventListener('click', () => { $('ws-seed').value = randomSeed().slice(0, 6); generateSheet(); });
  $('ws-print').addEventListener('click', () => { if (!ui.sheet) generateSheet(); window.print(); });
  $('ws-copy').addEventListener('click', async () => {
    if (!ui.sheet) generateSheet();
    const ok = await copyText($('ws-link').value);
    $('ws-status').textContent = ok ? t('teacher.copied') : t('copy.fail');
    if (!ok) $('ws-link').select();
  });

  $('reset-btn').addEventListener('click', () => { $('reset-confirm').hidden = false; $('reset-no').focus(); });
  $('reset-no').addEventListener('click', () => { $('reset-confirm').hidden = true; $('reset-btn').focus(); });
  $('reset-yes').addEventListener('click', () => {
    S = resetState(S);
    $('reset-confirm').hidden = true;
    document.querySelector('[data-copy-out="all"]').hidden = true;
    document.querySelector('[data-copy-status="all"]').textContent = t('progress.resetDone');
    renderProgress();
    renderStats();
    if (!ui.set) newTask();
    $('reset-btn').focus();
  });
}

function boot() {
  wire();
  applyStaticText();
  renderPickers();
  renderKeyboard();
  renderTeacherForm();
  const p = readSetParams();
  if (p) startSet(p);
  else newTask();
  renderStats();
  showView('practice');
  document.body.classList.add('ready');
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is optional */ });
  }
}

// KaTeX loads with "defer", which runs before module scripts, so it is ready here.
boot();
