# Handoff — state, next steps, verification contract

Last updated: 2026-11-29, after Task 8 and the 8b prerequisite were detailed
and all four merged worktrees + their branches were cleaned up.

Written to be read cold, by a person or a model with no prior session context.
If you are an agent picking this up: read this file, then `CLAUDE.md`, then
`drainage-calculator/storm-drain-calculator-spec.md` before touching anything.

---

## 1. Where things stand

Spec 8a (calculation-engine extraction) is **done, merged, pushed and live**.
It came onto `main` as merge commit `bff672e` (`--no-ff`, no squash), and
`main` is now at `a23d515` and matches `origin/main`. The live site was
redeployed from it (`gh-pages` `d97a6b5`).

The engine — ~980 lines of hydrology, geometry, Manning's, TR-55, HGL and
intensity code — now lives in `drainage-calculator/lib/calc-engine.js` and is
inlined into both built apps at build time. The calculator and the visualizer
share one copy instead of two drifting ones. **Zero behavior change** was the
whole point, and it is evidenced, not asserted (see §4).

How the sharing works, because it is the thing most likely to be broken by
accident:

- `calc-engine.js` is an IIFE that attaches exactly one global,
  `window.__calcEngine`, with 54 exports.
- It owns a module-scoped `let state`. The calculator calls
  `window.__calcEngine.setState(state)` once, at module level, passing a
  **reference** to its own live state object. Later mutations are therefore
  visible to the engine without re-calling `setState`.
- The dev file destructures all 54 names into local bindings in one block
  immediately after `"use strict";`. This is why ~200 existing bare-name call
  sites needed no edits. **That block is load-bearing** — see §6.
- Both build scripts replace a `<!-- CALC_ENGINE_PLACEHOLDER -->` marker plus
  `<script src>` pair with the engine source. The built files contain zero
  `<script src=` and work offline from a double-click.

One follow-up shipped alongside it (`a23d515`): the golden template's `Config`
sheet no longer offers the `hglMethod` option `"legacy both-end crown floor"`.
Spec 6 deleted that method from the app back in `898504d`, but the dropdown
kept offering it, so a user could select a value the calculator silently
ignored on import. `Config!B5` and the `hglMethod` named range are retained —
the Spec 3 import contract reads B5. The dropdown's source range now derives
from the option count rather than being hardcoded to two rows.

Everything else in the backlog is unstarted.

---

## 2. Your action items

These need a human. Nothing below is blocked on anything else.

- [ ] **Manual browser walk of the calculator.** Double-click
      `drainage-calculator/storm-drain-design-calculator.html`, open DevTools
      console, and visit all 12 tabs: Overview, Rainfall & IDF, Drainage Area,
      Junction Structures, Inlet Spacing, Pipe Sizing, HGL, Outlet Structure,
      Formulas & Examples, Table 4-6, Manning's n, Kb Coefficients. Then enable
      the 25-yr check on the Rainfall tab to reveal the two conditional tabs and
      visit those. Open a few Detail sheets. Hit Print All. Export to xlsx, then
      re-import that file. Console must stay clean.
      *Mostly automated now by `tests/ui-smoke.mjs`, which clicks all 14 tabs
      and every Detail button and fails on any error. What it cannot check:
      layout, print pagination, and whether the real xlsx download is
      well-formed.*
- [ ] **Manual browser walk of the visualizer.** Double-click
      `visualizer/storm-drain-visualizer.html`. Load a built-in sample, then
      import the xlsx you exported above. Confirm the profile draws.
- [x] **Merge Spec 8a.** Done — `bff672e`, `--no-ff`, no squash.
- [x] **Push and deploy.** Done. `main` → `origin/main` at `a23d515`;
      `gh-pages` → `d97a6b5`. Live at
      https://khnguyen88.github.io/SD-HH-calculator-vc-v1/ — a hard refresh
      may be needed, GitHub Pages caches aggressively.
- [ ] **Confirm one Spec 7b scope decision: computed rather than chart-read
      numbers.** `docs/superpowers/plans/2026-11-28-spec7b-per-shape-partial-flow.md`
      takes the fallback the 7b spec itself recommends in its closing
      "Open question": **generate the partial-flow tables from closed-form
      hydraulics instead of digitizing HDS-5 charts.** That is not a
      preference — the charts are not in this repo (see §6), so the spec's
      Phase A Tasks 1–2 as written cannot be executed. Every downstream
      deliverable is preserved; only the provenance of the numbers changes.
      Confirm you are happy with that before anyone starts Task 1.

      The plan's other decision — the **default partial-flow method** — is
      **settled, and the plan says so in corrections 4 and 5. Do not
      re-derive it.** `per-shape-lookup` is the default for every shape;
      `equivalent-d` is retained only to reproduce a prior submittal, and is
      rejected outright for rectangular. The short version of why, since it is
      the single most surprising thing in this subsystem: `STORM DRAIN COMPS`
      column `BK` encodes **two different equivalence criteria** and
      cross-wires them against the columns that consume them.
      Elliptical `SQRT(span*rise)` is *area*-equivalent, so it reproduces
      capacity to ~1% but reports flow depth **+22% to +31% high** (a 23×14
      resolves to `D_eq` = 18″; at half capacity true depth is 7.00″ against
      the equivalent-D path's 9.00″). Rectangular `2BH/(B+H)` is
      *hydraulic-radius*-equivalent, correct in the full-flow column but it
      **understates partial-flow area by 22–25%** (36×24: −24.6%, 48×36:
      −23.1%, 60×48: −22.4%). So the elliptical error is an approximation used
      outside its domain; the rectangular one is a genuine defect.
      The spec's own 2%-average gate is unusable — averaging area against
      depth passes while depth is wrong by a quarter.

      Background reading if any of this is unfamiliar:
      `docs/understanding-data2-and-data3.md` explains the DATA2 inverse
      lookup from first principles, traces one pipe through the live formula
      chain by hand, and says what DATA3 changes.
- [ ] **Optional: finish the Impeccable plugin install.** The marketplace was
      added (`/plugin marketplace add pbakaus/impeccable` succeeded) but the
      plugin itself is not installed: `/plugin` → Discover → Impeccable.
      Treat its suggestions as advisory only in this repo — it optimizes for
      general web aesthetics and will happily suggest webfonts or external
      assets, which violate both the dark-engineering-aesthetic rule and the
      single-file/offline rule.

---

## 3. What to build next, in order

Two independent chains. Either can go first.

### Chain A: 8a → 8b

**Spec 8b — QA/QC Checker app.** Spec at
`docs/superpowers/specs/2026-11-28-spec8b-qaqc-checker-design.md`, plan at
`docs/superpowers/plans/2026-11-28-spec8b-qaqc-checker.md`. A new standalone
offline app that imports one or more calculator xlsx files, recomputes every
value against the 8a engine, compares, and reports 38 rules across 4 severity
levels — HEC-22, county standards, MDSHA, PGCo checklists, plus common-sense
checks like "downstream invert must not sit above upstream invert". Produces a
printable sheet and a standalone xlsx report.

It was blocked on 8a and is now unblocked. **Start with the prerequisite, not
with the 8b plan's Task 1:**
`docs/superpowers/plans/2026-11-29-spec8b-task0-engine-dual-export.md`.
`calc-engine.js` has no `typeof window` guard and no `module.exports`, so
`require()`-ing it in Node throws `ReferenceError: window is not defined`, and
8b recomputes values against that engine. That prerequisite turned out to be
**much smaller than it reads** — `window` appears exactly once in the engine's
1090 lines (`:1062`, the export assignment), confirmed by grepping the whole
file for `window.` / `document.` / `globalThis`. So it is a one-line conditional
export, and the other 8 steps are verification. Re-run that grep first: more
than one hit means someone added a browser dependency and the premise is stale.

### Chain B: 7b → 7c

**Spec 7b — per-shape partial flow + rectangular calc.** Spec at
`docs/superpowers/specs/2026-11-28-spec7b-per-shape-partial-flow-design.md`,
plan at `docs/superpowers/plans/2026-11-28-spec7b-per-shape-partial-flow.md`.

**Detail status — check this before handing a task to anyone.** Only Tasks 1 and
8 are specified at executable granularity. **Tasks 2–7 are briefs, not plans:**
they name the right files and carry the binding decisions, but their
step-by-step detail has not been written. Writing it is the next unit of work
for those five, and the plan's closing section "Writing the missing detail for
Tasks 2–7" breaks it into three independently-writable slices (2+3, 4+5, 6+7)
and lists the specific questions each must settle against live code. That is a
plan-writing job — use `superpowers:writing-plans`, not an implementer.

Task 8's detail is at
`docs/superpowers/plans/2026-11-28-spec7b-task8-detail.md`. It needs only Task 1,
not Tasks 2–7, so it can be executed as soon as Task 1 lands.

**Task 1 of that plan is fully specified, self-contained and verified** — the
closed-form hydraulics module plus its 7 tests. Its math was checked
numerically before the plan was written: elliptical area is exact to 1e-16
against `pi*S*T/4`, the wetted-perimeter quadrature agrees with Ramanujan's
approximation to 1e-11, the 24x24 circle degenerate case reproduces textbook
`A = pi*r^2/2` and `P = pi*r`, and the rectangular table matches its closed
form exactly. **Start there.** Tasks 2–8 are listed with their files and
decision criteria but still need step-level detail written before execution.

The plan opens with **five corrections to the spec. Read all five** — four are
load-bearing: the source charts are absent from the repo (correction 1); the
spec's Config row/column numbers (`B8`, helper columns, the `E8:J20`
comparison block) are all wrong and would collide with existing hidden helper
columns (correction 3); and corrections 4 and 5 settle the default method and
impose three concrete requirements — Task 3 defaults to `per-shape-lookup`,
Task 4 must reject `equivalent-d` + `rectangular` as an invalid combination,
and Task 6 must compute `R = A/P` from true geometry instead of reusing
`manningFullFlow`, whose `R = (equivDiamIn/12)/4` is a circle-only identity.

**Spec 7c — partial-flow display.** Spec at
`docs/superpowers/specs/2026-11-28-spec7c-partial-flow-display-design.md`,
plan at `docs/superpowers/plans/2026-11-28-spec7c-partial-flow-display.md`.
Shows the partial-flow derivation per pipe in the calculator, the visualizer,
and the xlsx export. Needs 7b's math to exist first.

---

## 4. Verification contract

**Run this before and after every change. If the numbers move and you did not
intend them to, you broke something.**

```bash
# Each line from the repo root; each suite must be run from its own directory.
cd tests && npm test                          # => 107 pass / 0 fail
cd visualizer/visualizer-tests && npm test    # => 133 pass / 0 fail
cd docs/template-analysis && python -m pytest  # => 88 passed / 5 skipped
```

The pytest run emits a `WIP SHA drift at session start` warning. That is
expected and pre-existing: the Spec-1 fixtures rewrite
`docs/template_wip_new.xlsx` in place, so the file is dirty in git after any
test run. Do not "fix" it by re-pinning the SHA, and do not commit that file
as a side effect of running tests.

Breakdown of the 107:

| Suite | Count | Script | Guards |
|---|---|---|---|
| `run-tests.mjs` | 98 | `npm run test:unit` | engine math, xlsx round-trip |
| `engine-characterization.mjs` | 4 | `npm run test:characterize` | every computed field of every seed row |
| `ui-smoke.mjs` | 5 | `npm run test:ui` | all 14 tabs + every Detail button render |

### The characterization baseline is the load-bearing artifact

`tests/baseline/engine-baseline.json` pins 13 entries — 6 structures, 5 pipes,
2 drainage areas — recording every computed field to 6 decimals. It was
recorded against **unmodified pre-8a code** and has been touched by exactly one
commit (`68fc63b`) and is byte-identical since. That is the entire basis for
the zero-behavior-change claim.

**Do not run `npm run record-baseline` to make a failing test pass.** Re-record
only when you have deliberately and knowingly changed a computed value, and say
so in the commit message. A re-recorded baseline is a deleted test.

### Things to check that the suites do not

1. **Built files must be reproducible.** `md5sum` both built files, run both
   build scripts, `md5sum` again. Identical means the committed output matches
   source. Drift means someone hand-edited a built file.
   ```bash
   node drainage-calculator/build.js
   node visualizer/build-visualizer.js
   git status --short      # built files must NOT appear as modified
   ```
2. **Single-file/offline rule.** `grep -c '<script src=' ` on both built files
   must return `0`. So must `grep -c 'CALC_ENGINE_PLACEHOLDER'` — a surviving
   marker means the inline silently failed.
3. **No unresolved identifiers in the engine.** Every name `calc-engine.js`
   calls must be one it defines, a JS builtin, or reached through `window`.
   A leak here is a latent `ReferenceError` on an untested path. The audit:
   strip block comments, line comments, then string and template literals;
   collect declarations, function params and destructured names as *defined*;
   collect call sites **not** preceded by a dot as *used*; diff. Expect none.
   Fix any hit by **moving the identifier into the engine**, never by adding a
   `window.` prefix.
4. **The pre-existing pytest `UserWarning` about WIP SHA drift is expected.**
   It traces to the dirty `docs/template_wip_new.xlsx`, not to your change.

### Leave these alone

`docs/template-analysis/pass_a.json`, `docs/template_wip_new.xlsx` and the
untracked `docs/template_golden_temp.xlsx` have been dirty for several sessions
and are someone's in-progress work. Never stage, revert or clean them.

---

## 5. Non-negotiables

Violating any of these produces a broken deliverable, not a style complaint.

1. **Edit `drainage-calculator/storm-drain-design-calculator-dev.html`, never
   `storm-drain-design-calculator.html`.** The latter is build output;
   hand-edits are silently overwritten on the next build. Same relationship
   between `visualizer/storm-drain-visualizer-dev.html` and its built file.
2. **Run `node drainage-calculator/build.js` after every dev-file edit**, and
   `node visualizer/build-visualizer.js` after every visualizer edit. A stale
   built file passed its tests once already in this project's history and
   wasted real time.
3. **The built file is ONE self-contained HTML.** All CSS and JS inline,
   SheetJS inline, no CDN, no network, opens by double-clicking. No exceptions.
4. **Excel export must use `bookSST: true`** (spec §B.1) or files are
   spec-invalid.
5. **All state-mutating input handlers route through `withFocusPreserved`**
   (spec §A.2).
6. **Every computed value traces to one governing equation**, shared by the UI,
   the detail sheets and the Excel export. Never let the three drift. This is
   now enforced structurally: the equation lives in `calc-engine.js` and all
   three consume it from there.
7. **Never weaken an assertion to get past a failure.** If a guard is genuinely
   too broad, narrow it with a per-field justification comment explaining why
   that specific field cannot be checked.
8. **If a narrow task uncovers a production bug, fix it — in its own separate
   commit**, not folded into the feature.
9. **No LLM attribution in commit messages.** No `Co-Authored-By: Claude`, no
   "Generated with" trailers.
10. **Never push without explicit per-occasion permission.** Integrate feature
    branches with `git merge --no-ff` onto **local** `main`. No squash.
11. **`CLAUDE.md` must stay under 200 lines** and is gitignored — never
    commit it. Long-form docs go in `/docs`.
12. **Do not remove or recreate the `../gh-pages-deploy` worktree.**
13. **Agents must work in the main worktree on the current feature branch.**
    Do not create a worktree or a new branch; a subagent did this once in this
    project and its commits landed somewhere nobody was looking.

---

## 6. Traps specific to this codebase

- **The destructure block in the dev file (~line 738) is load-bearing.** If you
  add a function to `calc-engine.js` and forget to add its name to both the
  engine's export object and that destructure, you get `undefined` — then a
  `TypeError` the moment a render path calls it. `tests/ui-smoke.mjs` catches
  this; it was verified non-blind by dropping `hglMethodLabel` and watching it
  go red.
- **Function declarations hoist; `const` does not.** The destructure must stay
  at the very top of the IIFE. For the same reason, any `const` an engine
  function depends on must move into the engine with it. Four of these went
  undocumented during 8a and each produced a `ReferenceError`: `_mdshaEntries`
  (used by `STRUCTURE_CATALOG`), `TABLE46`, the `uid`/`nextId` pair (move them
  together or the ID counter forks), and `availableStorms`.
- **jsdom fetches `<script src>` asynchronously** even with
  `resources: "usable"`. Any test harness booting a **dev** HTML file must
  inline the engine eagerly before handing the HTML to jsdom. See
  `visualizer/visualizer-tests/samples-drift.test.js` for the pattern — and
  note its ordering comment: the `__getApp` injection must happen *before* the
  engine inline, because `calc-engine.js` opens with its own `"use strict";`
  and an `indexOf` search would otherwise match the engine's copy.
- **jsdom has no `ResizeObserver`**, and `init()` constructs one. Stub it in
  `beforeParse`. See `tests/ui-smoke.mjs`.
- **`Vout` is a continuity velocity** (`totalFlow / areaSf`), *not* Manning's
  full-flow `V`. And `Sf` comes from a separate `frictionSlope` function with
  its own `1.486` constant. So `manningFullFlow` is **not** on the HGL path —
  sabotaging it will not move HGL results. Sabotage `frictionSlope` instead if
  you need to prove the HGL path is guarded.
- **The plans in `docs/superpowers/plans/` are reliable on structure and
  unreliable on specifics.** During 8a: line numbers had drifted, six field
  names in Task 1 did not exist on the live return shapes, four `const`
  dependencies were unlisted, one success criterion was logically impossible,
  and two verification expectations were miscalibrated. **Verify plan claims
  against the live code before acting on them, and write load-bearing
  corrections back into the plan file as their own `docs(plan):` commit.**
- **`visualizer/storm-drain-visualizer.html` is deliberately gitignored**
  (`.gitignore:41-42`); the calculator's built file is tracked. This asymmetry
  is intentional — do not `git add -f` the visualizer build.
- **`docs/hif24006.pdf` is HEC-22 4th edition, not HDS-5**, and
  `docs/hif24006-hec22_v4.pdf` is a byte-identical duplicate of it. It does
  **not** contain HDS-5 Chart 24 (elliptical partial flow) or Chart 10
  (rectangular hydraulic elements): a text scan of all 313 pages returns 0 hits
  for "chart 24", 0 for "hydraulic elements", 0 for "equivalent diameter", and
  a single qualitative mention of "elliptical" on p. 172. It cites HDS-5 only
  as the source of laboratory Manning's *n* values (Table 9.1).
  `MDOTSHADrainageManual.pdf` has no partial-flow tables either. Any task that
  says "digitize the chart from the repo PDF" cannot be executed as written —
  compute the values closed-form instead.
- **`build_golden.py` is a second surface that encodes app design decisions.**
  Spec 6 (`898504d`) deleted the legacy both-end-crown-floor HGL method from
  the calculator, but `CONFIG_ROWS` in `build_golden.py` kept offering it as a
  dropdown option for 19 commits, so the template presented a value the app
  silently ignored on import. Fixed in `a23d515`, guarded by
  `test_config_offers_no_legacy_hgl_method`. **Generalize the lesson: when you
  drop a method, an option or a shape from the app, check the template
  generator too.** Related: that generator derives each dropdown's source
  range from `len(options)`, so a single-option list does not pull a trailing
  blank cell into the validation range.
- **Background subagents can exhaust the usage quota and produce nothing.** On
  2026-11-29 three were dispatched in parallel to write plan detail; all three
  ran for ~17 minutes, used 30-40 tool calls each, and terminated with the
  result `You're out of extra usage · resets Dec 3, 3am (America/New_York)` —
  zero bytes written to disk, no file created, no error surfaced before the
  completion notification arrived. **Verify a file actually exists on disk
  before reporting subagent work as done** — `ls` the expected output path and
  check `git status`. The `.output` files under the temp tasks directory are
  not a useful progress signal: they read 0 bytes for both live and completed
  agents. If you must dispatch in parallel near a usage limit, assume at least
  one will burn through its budget without producing output and plan the
  resume path accordingly.
- **Known pre-existing breakage, left alone on purpose:**
  `visualizer/visualizer-tests/fixtures/generate-fixture.js` calls
  `buildWorkbook`, which no longer exists (removed in `0be534a`, replaced by
  `buildRobustWorkbook` / `buildSimpleWorkbook`). It is not a `*.test.js` and
  sits outside the 133.

---

## 7. Housekeeping backlog

None of this is authorized. Ask before doing any of it.

Cleared on 2026-11-28: `main` is pushed, `gh-pages` is redeployed, and the
three merged branches with no worktree attached (`feature/spec3-three-shape`,
`feature/spec8a-calc-engine`, `feature/spec8a-pre-test-repair`) were deleted
with `git branch -d`, which refuses anything unmerged.

Cleared on 2026-11-29:

- The three remaining merged feature worktrees are gone, along with their
  branches: `.worktrees/hgl-egl-visualizer`, `.worktrees/inlet-spacing` and
  `.worktrees/spec3-three-shape` (which confusingly held
  `feature/spec4-5-legacy-and-viz-tests`). All three were verified at zero
  commits ahead of `main` before removal (`git log main..HEAD` empty for each),
  and `git branch -d` was used — the safe form, which refuses an unmerged
  branch. The only uncommitted content in any of them was a `.claude/settings.local.json`
  and the usual 2-byte test drift in `template_wip_new.xlsx`, neither of which
  was work.
- `docs/template_golden_temp.xlsx` is removed. It was byte-identical to the
  already-committed `docs/template-backups/2026-11-28-pre-path-A-migration/template_golden.xlsx`
  and `.../template_golden_path_B.xlsx`, and no source file referenced it. The
  handoff had read "someone's in-progress work" for several sessions; that was
  wrong.
- The locked agent worktree `.claude/worktrees/agent-a7a70b057a0ebfee7` and its
  branch `worktree-agent-a7a70b057a0ebfee7` are gone. The lock was unlocked
  explicitly by the user before removal. Verified at zero commits ahead of
  `main` and zero uncommitted work before `git worktree remove --force`, then
  `git branch -d`. **Remaining worktrees are now: main + the `gh-pages` deploy
  worktree at `../gh-pages-deploy`. Nothing else.**

Still open:

- **`docs/template-analysis/pass_a.json` perpetually shows `M`.** It is a
  tracked test-output artifact written by `test_extract.py:14` and its only
  content is an embedded absolute path. Every test run flips that path between
  whichever worktree ran it. Fix candidate (not authorized): rewrite the path
  as relative to the repo root when the artifact is written, so running the
  suite stops dirtying a tracked file. One-line change in `test_extract.py`,
  plus re-commit the regenerated `pass_a.json` once.
- **`docs/template_wip_new.xlsx` is modified in place by running the template
  test suite** — `conftest.py:3` says so outright, and `conftest.py` warns
  about SHA drift at session start because of it. This matters when
  regenerating the golden: build from the *committed* WIP bytes
  (`git show HEAD:docs/template_wip_new.xlsx`) or you will bake test-run drift
  into a deployed artifact. The `a23d515` regeneration did exactly that and
  verified the result differed from the previous golden by exactly 2 cells.
