# Math Mistake Coach

A static web app that helps students and math teachers. A student solves generated tasks. When an answer is wrong, the app checks it against a catalog of known misconceptions, names the most likely one, shows the faulty step the student probably took, explains it, gives a step-by-step worked solution and offers a similar task. Teachers can build printable worksheets and share a link so a whole class gets the same set.

- 4 topics: fractions (add and subtract), integer operations and signs, linear equations, percentages
- 3 difficulty levels per topic
- 19 misconception types (fractions 4, integers 5, equations 5, percentages 5)
- Interface in Uzbek (Latin, default), Russian and English
- No backend, no build step, no accounts, no tracking. Works offline after the first visit.

Address once published with the portfolio: <https://latipov-kamol.github.io/math-helper/>

## Who it is for

- **Students** (roughly grades 5 to 8) who want to practise and understand *why* an answer is wrong, not only *that* it is wrong.
- **Math teachers** who want quick, reproducible practice sets and printable worksheets with an answer key, and who want to see which misconceptions come up most often.

## How to use it

### Practice

1. Pick a topic and a level. **Auto** chooses the level for you (see "Adaptive difficulty" below).
2. Type the answer with the physical keyboard or the on-screen math keyboard and press **Enter** (or **Check**).
3. If the answer is right, the app says so and keeps the worked solution one click away. If you typed an unsimplified form such as `6/8`, it is accepted and the simplest form is shown.
4. If the answer is wrong, you see:
   - the likely misconception and the faulty step written out (for example `(1+2)/(5+5) = 3/10`),
   - a short explanation,
   - the full worked solution,
   - a **Try a similar task** button. The new task has the same topic, level and type, and is chosen so that the same mistake could happen again, so you can check whether it is fixed.
5. If the wrong answer matches nothing in the catalog, the app says **Unclear mistake** and only shows the worked solution. It never guesses.
6. Press **Enter** again to go to the next task.

Accepted answer forms: integers `-5`, fractions `3/4` `6/8` `3/-4`, mixed numbers `1 1/2`, decimals with a dot or a comma `0.75` `0,75` `.5`, percents `75%`, powers `2^3`, square roots `√16` or `sqrt(9/4)`, brackets, and `x = 3` for equations. Sums such as `1/2+1/4` are rejected on purpose: the answer must be a value, not the question typed back.

### Teacher mode

1. Open **Teacher**, choose topic, level, number of tasks (1 to 40) and a seed (any short text, for example `7b-week3`).
2. **Print or save as PDF** prints an A4 worksheet: page 1 has the tasks with answer boxes and Name / Class / Date lines, page 2 is the answer key. Only the worksheet is printed.
3. **Copy share link** copies a link like
   `.../math-helper/?topic=fractions&level=2&n=10&seed=7b-week3`.
   Everyone who opens it gets exactly the same tasks in the same order as the printed sheet. Students work through the set, get diagnoses as usual, and see a summary at the end.

### Copy results

**Copy results** (in Practice, in Progress and at the end of a shared set) copies a short plain-text summary that can be pasted into Telegram, for example:

```
Math Mistake Coach: results
Set: level 3, 8 tasks, seed class-7b
Percentages: 5/8 correct (63%)
Frequent mistakes: Added the percent as a plain number (1); Confused the part and the whole (1); unclear: 1
```

It contains no names and no personal data.

### Privacy

- No accounts and no names.
- Progress (per-topic counts, ability estimate, misconception counts, chosen language) is stored only in this browser's `localStorage` under the key `math-mistake-coach.v1`. **Progress → Reset progress** deletes it.
- After the page has loaded, the app makes no network requests. All files, including KaTeX and its fonts, are served from this folder. A service worker caches them so the app also works offline.

## How it works

All logic is vanilla JavaScript ES modules in `js/`. Every number is an exact rational (BigInt numerator and denominator); no floating point is used for checking or diagnosis.

| Module | Role |
| --- | --- |
| `rational.js` | Exact rational arithmetic (`Q`): add, subtract, multiply, divide, power, exact square root, decimal and mixed-number output. |
| `rng.js` | Seeded random numbers (FNV-1a string hash + mulberry32). The same seed always gives the same sequence. |
| `generators.js` | One generator per topic and level. Each task is plain data: parameters, exact answer, LaTeX, prompt key. A task is re-rolled until it is valid and unambiguous (see below). Also builds seeded sets and similar tasks. |
| `checker.js` | Parses student input into an exact value with a small grammar; returns a typed error (empty, invalid characters, not a single number, division by zero, inexact root, wrong variable) shown in the selected language. Also renders a live preview of the input as typed. |
| `misconceptions.js` | The misconception catalog and the matcher. |
| `adaptive.js` | Elo-style ability estimate and level choice. |
| `solutions.js` | Step-by-step worked solutions as language-neutral steps (an i18n key, its parameters and a LaTeX line). |
| `i18n.js` | All interface, solution and misconception text in Uzbek, Russian and English (185 keys per language). |
| `results.js` | Plain-text summary for "Copy results". |
| `storage.js` | `localStorage` load, save and reset. |
| `ui.js` | DOM rendering, on-screen keyboard, teacher worksheets, progress table, share links. |
| `sw.js` | Service worker for offline use (stale-while-revalidate, same origin only). |

### Task generators

| Topic | Level 1 | Level 2 | Level 3 |
| --- | --- | --- | --- |
| Fractions | equal denominators | one denominator is a multiple of the other, or coprime denominators | denominators share a factor but neither divides the other (e.g. 4 and 6); subtraction may give a negative result |
| Integers | `a ± b` with at least one negative | `a · b`, `a ÷ b` with negatives, and `a − (−b)` | `a ± b · c` or `a ± b ÷ c` (order of operations) |
| Linear equations | `ax + b = c`, positive whole solution | `ax + b = c` with negative coefficients, negative or fractional solutions | `ax + b = cx + d` |
| Percentages | p% of N with friendly percents | p% of N, and "what percent of B is A" | increase / decrease by p%, and "A is p% of what number" |

Task sets for worksheets and share links are built from `(seed, topic, level, task index)`, so a longer set starts with the same tasks as a shorter one with the same seed, and duplicates inside a set are re-rolled deterministically.

### Misconception matcher

Each catalog entry has a `predict(task)` function that computes the exact answer a student holding that misconception would give, plus a LaTeX line of the faulty work. For a wrong answer:

1. Parse the input to an exact rational.
2. Compute every prediction for the task.
3. If the input equals one or more predictions exactly, report those misconceptions with their faulty-work lines. Otherwise report **unclear mistake** and show only the worked solution.

To keep a diagnosis meaningful, the generator only keeps tasks where every prediction differs from the correct answer and different misconceptions never predict the same value. So within generated tasks a matched answer has exactly one explanation. (If a task were ever ambiguous, every matching label would be shown, never a single guess.)

The catalog:

| Topic | Misconception | Predicted answer (example) |
| --- | --- | --- |
| Fractions | Added numerators and denominators separately | 1/2 + 1/3 → 2/5 |
| | Forgot the common denominator (kept one denominator) | 1/2 + 1/3 → 2/3 or 2/2 |
| | Changed the denominators but not the numerators | 1/2 + 1/3 → 2/6 |
| | Lost the minus sign | 1/4 − 5/6 → 7/12 instead of −7/12 |
| Integers | Wrong sign of the result | −1 + 6 → −5 |
| | Added absolute values instead of subtracting | −7 + 3 → −10 or 10 |
| | Treated "minus a negative" as ordinary subtraction | 3 − (−5) → −2 |
| | Sign rule for multiplication and division | (−4) · (−3) → −12 |
| | Order of operations (left to right) | 2 + 3 · 4 → 20 |
| Linear equations | Moved a number without changing its sign | 3x + 5 = 20 → x = 25/3 |
| | Moved the x term without changing its sign | 8x + 8 = 2x + 50 → x = 21/5 |
| | Divided only one side | 3x + 5 = 20 → x = 15 |
| | Divided in the wrong order | 3x + 5 = 20 → x = 1/5 |
| | Treated the coefficient as an added number | 3x + 5 = 20 → x = 12 |
| Percentages | Confused the part and the whole | 15 of 60 → 400% |
| | Forgot the factor 100 | 15 of 60 → 0.25 |
| | Added the percent as a plain number | 280 decreased by 15% → 265 |
| | Found only the change | 280 decreased by 15% → 42 |
| | Divided by the percent | 20% of 80 → 4 |

### Adaptive difficulty (Elo-style)

Each topic has its own ability rating `R`, starting at 900. Each level has a fixed difficulty: level 1 = 800, level 2 = 1000, level 3 = 1200.

- Expected chance of a correct answer: `E = 1 / (1 + 10^((D − R) / 400))`, where `D` is the level's difficulty.
- After each answer: `R ← R + K · (S − E)` with `K = 80`, `S = 1` for correct and `0` for wrong, clamped to 500…1500.
- **Auto** picks the level whose `E` is closest to 0.65, i.e. tasks the student is expected to solve about two times out of three: challenging but doable.

What this means in practice (computed from the code above, not measured on students):

- A new student starts at level 1 (`E` = 0.64 at R = 900).
- One correct answer moves R from 900 to 928.8; one wrong answer moves it to 848.8.
- Auto switches to level 2 above R ≈ 1016.5 and to level 3 above R ≈ 1216.5. Starting from 900, that is 5 correct answers in a row on level 1, then 8 more on level 2.
- A correct answer on a harder level raises R more; a wrong answer on an easier level lowers it more.

Choosing a fixed level (1, 2 or 3) overrides Auto; the rating still updates. Answers in a shared set also update the rating, but the set's level stays fixed.

## Honest limitations

- The catalog covers only the 19 listed misconceptions. Many real mistakes (arithmetic slips, misreading the task, partial work) are reported as "unclear mistake" by design.
- Only the final answer is checked. There is no handwriting input, no step-by-step input, and no recognition of written work.
- Only 4 topics, each limited to the task types in the table above.
- An answer is diagnosed only when it equals a prediction exactly; a student who makes two mistakes at once will usually see "unclear".
- The ability estimate is a simple per-topic Elo update with hand-picked constants. It has not been calibrated on real student data.
- Progress is per browser: clearing site data, switching devices or using private mode loses it. There is no teacher dashboard; results reach a teacher only if the student copies and sends them.
- The Uzbek and Russian texts were written for this project and have not yet been reviewed by a professional math teacher.
- No usage statistics exist yet. `docs/usage-confirmation-template.md` is a blank form for a school to confirm real use.

## Running it locally

ES modules do not load from `file://`, so serve the folder over HTTP, for example from the repository root:

```
python -m http.server 8000
```

then open <http://localhost:8000/math-helper/>.

## Tests

```
node tests/run-tests.js
```

Plain Node (tested with Node 26), no dependencies, no install step. The runner prints the number of assertions per group and exits with code 1 on any failure. Current result: **411 passed, 0 failed** (411 assertions).

What is covered:

- **Exact arithmetic**: reduction, signs, BigInt precision, exact roots, terminating decimals.
- **Checker**: 57 accepted inputs in equivalent forms (`3/4` = `6/8` = `0,75` = `75%` …), 18 rejected inputs with the right error code, rounded decimals are not equal to fractions, and the live preview for all accepted inputs renders with KaTeX.
- **Every generator** (4 topics × 3 levels × 40 seeds): the stored answer is verified by an independent calculation (an independent integer expression evaluator, cross-multiplication, substitution into the equation), level rules hold, the same seed gives the same task, seeds give varied tasks, prompts and every worked-solution line render with the vendored KaTeX, the final step shows the answer, and correct answers typed in equivalent forms are accepted. Sets: reproducible, duplicate-free, prefix-stable.
- **Every misconception** (19): it applies to generated tasks; its simulated wrong answer, typed as a fraction, a decimal with a comma, a percent or `x = …`, is diagnosed with exactly that label; its faulty-work line renders; its name and explanation exist in all three languages; and "similar task" keeps topic, level and type and allows the same misconception again. Fixed examples (1/2 + 1/3 = 2/5, 3x + 5 = 20, and so on) and 200 random wrong answers check that unmatched answers are reported as unclear.
- **Adaptive model**, **results summary**, **i18n** (same keys and placeholders in all languages, every `$…$` segment renders), and **files** (all offline-cache entries exist; `index.html` loads nothing from the network).

## Adding a new topic

1. **Generator** (`js/generators.js`): write `genMyTopic(rng, level, opts)` returning `{ topic, level, subtype, params, answer, answerType, latex, plain, prompt }` and a `validMyTopic(task)` filter, then add both to `GEN` and the id to `TOPICS`.
2. **Misconceptions** (`js/misconceptions.js`): add 3 to 5 entries to `CATALOG.myTopic`, each `{ id, predict(task) → [{ value: Q, work: LaTeX }] }`. Return `[]` when the misconception does not apply.
3. **Solutions** (`js/solutions.js`): add a `myTopicSteps(task)` function returning `[{ k, p, m }]` and register it in `SOLVERS`.
4. **Text** (`js/i18n.js`): add `topic.myTopic`, `topic.myTopic.desc`, prompt keys, solution step keys, and `mis.<id>.name` / `mis.<id>.explain` in all three languages.
5. **Tests** (`tests/run-tests.js`): add a `verifyAnswer` case and level rules for the topic. The misconception, i18n and rendering tests pick up new entries automatically.
6. **Offline cache**: if you add a file, list it in `sw.js` and bump `VERSION`.

## Credits

Math rendering: [KaTeX](https://katex.org) 0.19.1 (MIT licence, see `vendor/katex/LICENSE`), vendored with its WOFF2 and WOFF fonts. Everything else in this folder was written for this project.
