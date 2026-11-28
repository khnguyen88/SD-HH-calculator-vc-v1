# Spec 8a-pre — Calculator Test Suite Repair

- **Date:** 2026-11-28
- **Status:** Design approved. Blocks Spec 8a.
- **Type:** Test-only repair. No production code behavior changes.

## Problem

`tests/run-tests.mjs` fails **27 of 115 tests** on `main` at commit `6172d53`. The other two
suites are green (visualizer 133/133; template pytest 87 passed / 5 skipped).

The failures are stale tests, not broken product code. Two prior specs changed behavior and
updated the pytest and visualizer suites but never the calculator suite.

### Measured baseline

```
tests/                        88 pass / 27 fail      ← red
visualizer/visualizer-tests/  133 pass / 0 fail
docs/template-analysis/       87 passed / 5 skipped
```

### Failure split, by actual error signature

| Cause | Count | Error |
|---|---|---|
| Writer removed | 17 | `sdc.buildWorkbook is not a function` |
| `__sdc` surface assertion | 1 | `buildWorkbook missing` (test 2 asserts the symbol exists) |
| Spec-6-obsolete HGL method | 9 | assertions about "conservative" crown-pin behavior |

**Writer removal.** Commit `0be534a` ("drop legacy writer") deleted `buildWorkbook`; `ddc8a54`
replaced it with `buildSimpleWorkbook` (dev HTML line ~6419) and `buildRobustWorkbook` (line
~6129). Both are `async` and **neither is exposed on `window.__sdc`**, so the dead tests cannot
simply be repointed — the replacements must be exposed first.

**The export format changed too, not just the function name.** This is the part that makes the
repair larger than a rename, and it was verified by reading both writers rather than assumed:

- Both writers begin with `await loadGoldenBase()` and write *cells into the golden template's
  existing sheets* — `STORM DRAIN COMPS`, `C_FACTOR`, `Config`. `buildRobustWorkbook` additionally
  appends `TR-55 Segments`, `Outlet Structures`, `Outlet Devices`, a dynamic rating sheet, and
  `Rainfall Settings`.
- The legacy row-oriented sheets the dead tests assert — `Drainage Area`, `Inlet Spacing`,
  `Pipe Sizing`, `Junction Structure` — **do not exist in either writer**, and the strings appear
  nowhere in the dev HTML as sheet names (verified by grep).
- Neither writer exports computed HGL or EGL *values*. The golden template's `HGL` sheet derives
  them with Excel formulas, which SheetJS does not evaluate. The only `wb.Sheets[...]` handles in
  either writer are the three named above (lines 6131, 6169, 6421-6423).

So a test asserting `wb.Sheets["Junction Structure"]["Q"+row].f` is not describing a renamed
function; it is describing a workbook schema that was deliberately replaced. Those tests cannot be
repointed and cannot be rewritten against the golden layout either, because the values they
compare against are no longer written.

**Spec-6 obsolescence.** Commit `898504d` dropped the legacy both-end crown floor HGL method.
`hglMethodFromLabel(_v)` now ignores its argument and always returns `hec22`. Spec 6's own
testing section predicted "82 passed → ~81 passed," so the cleanup was anticipated; it landed in
pytest and the visualizer suite but not here.

## Why this blocks Spec 8a

Spec 8a is a pure refactor whose entire acceptance criterion is "zero behavior change, verified by
the existing suites." Against a red baseline that claim is unverifiable: a post-refactor failure
cannot be distinguished from a pre-existing one.

The dead tests also include the guards that would catch an engine-extraction bug — but only some
of them can be brought back, which changes what 8a-pre can honestly promise:

| Guard | Status after repair |
|---|---|
| **#102** visualizer-payload drift vs xlsx import (HEC-22) | **restorable** — the visualizer's xlsx importer already reads the golden format, so only the writer call needs swapping. This becomes the strongest surviving guard: it drives a full export → import → compare cycle through `computeStructureCalc` and `calcPipeRow`. |
| **#103** same guard under Conservative | not restorable as written, and redundant — after Spec 6 it duplicates #102 |
| **#75** round-trip row counts | restorable, rewritten to count golden-sheet rows |
| **#76 / #96** exported HGL / EGL vs live computed | **not restorable** — those values are no longer exported |
| **#97** Upstream EGL live formula | not restorable — the sheet and column are gone |

Losing #76 and #96 immediately before a refactor whose acceptance is "no computed value changes"
is the wrong trade, but it cannot be fixed here: 8a-pre is test-only and restoring them would
require re-adding an export format that was intentionally removed. The replacement belongs in
Spec 8a, where characterization testing against a recorded baseline is the right discipline
anyway — 8a's plan carries that task, and it covers strictly more surface than #76/#96 did.

## Goal

Three green suites, so Spec 8a's zero-change acceptance becomes meaningful.

## Approach

Three moves, in order:

1. **Expose the current writers.** Add `buildSimpleWorkbook` and `buildRobustWorkbook` to the
   `window.__sdc` export object (dev HTML line ~7017), then rebuild. Additive; cannot break
   existing callers. This is the only production-code change in 8a-pre.
2. **Repair the 10 tests that still describe live behavior** — 4 by repointing to the current
   writer, 6 by rewriting the assertion against the current format.
3. **Delete the 17 that describe removed behavior or a removed workbook schema.**

Both writers are `async`, so every repaired test that builds a workbook must become `async` and
`await` the call. `buildRobustWorkbook` is the right target in every case here: `buildSimpleWorkbook`
writes a strict subset of the same cells and appends no extra sheets, so it can satisfy no assertion
that Robust cannot.

### Dispositions — all 27

Every row below was decided by reading the test body and the current writer, not inferred from the
failure message. Test numbers are the `node --test` ordinals at the measured baseline.

**Repoint — swap the writer, add `async`/`await`, assertions unchanged (4)**

| # | Line | Test | Target |
|---|---|---|---|
| 36 | 362 | Rainfall Settings sheet exists with correct keys | `await buildRobustWorkbook()` — sheet is Robust-only (line 6414) |
| 73 | 700 | OOXML: no `t='str'` cell without a formula | `await buildRobustWorkbook()` — assertion is sheet-agnostic |
| 74 | 719 | OOXML: shared-string cells present | `await buildRobustWorkbook()` — sheet-agnostic |
| 102 | 1302 | visualizer payload matches xlsx import (HEC-22) | `await buildRobustWorkbook()` inside the `importExportedWorkbook` helper |

**Rewrite — assertion must change to match the current format (6)**

| # | Line | Test | Rewrite to |
|---|---|---|---|
| 2 | 35 | `__sdc` exposes key functions | assert `buildSimpleWorkbook` and `buildRobustWorkbook` instead of `buildWorkbook` |
| 47 | 478 | Pipe Sizing has US/DS Invert columns | assert `STORM DRAIN COMPS` cells `S{row}` / `T{row}` carry the inverts (writer lines 6445-6446) |
| 75 | 735 | round-trip: exported row counts match live state | count populated golden rows — pipes from `STORM DRAIN COMPS` row 10 down, drainage from `C_FACTOR` row 6 down |
| 87 | 974 | `hglMethodFromLabel` maps Excel labels | assert every input — including `"Conservative"`, `undefined`, `"Nonsense"` — returns `hec22` |
| 88 | 984 | HGL Method row on Rainfall Settings | assert the value is `"HEC-22"` regardless of state; the writer hardcodes it (line 6389) |
| 101 | 1253 | payload config maps HGL method | assert `hec22` → `hec22` only; drop the `legacy-both-crown` branch |

**Delete — behavior or schema genuinely gone (17)**

| # | Line | Test | Reason |
|---|---|---|---|
| 37 | 374 | Drainage Area has CA column | sheet removed |
| 41 | 428 | Inlet Spacing has Linked Structure column | sheet removed |
| 62 | 592 | structure fields in Junction Structure sheet | sheet removed |
| 76 | 766 | exported HGL elevation vs live computed | HGL values no longer exported |
| 77 | 812 | conservative pins HGL below crown to crown | Spec 6 removed the method |
| 80 | 864 | pinned elevation propagates upstream | Spec 6 |
| 82 | 886 | conservative applies to 25-yr override chain | Spec 6 |
| 85 | 927 | assumed-invert crown still pinned and flagged | Spec 6 |
| 86 | 952 | renderRainfall HGL method selector | control removed — `rf:hglMethod` matches nothing in the dev HTML |
| 90 | 1015 | buildHglRowSheet pin note | pin note removed |
| 93 | 1060 | conservative HGL formula conditional pin | Junction Structure sheet and formula both removed |
| 94 | 1087 | HEC-22 plain chain formula, no pin branch | same sheet removed |
| 95 | 1103 | cached HGL value 101.00 / 100.00 | Spec 6 + sheet removed |
| 96 | 1122 | exported Upstream EGL vs live computed | EGL values no longer exported |
| 97 | 1150 | Upstream EGL live formula on column R | sheet and column removed |
| 98 | 1198 | buildFormulasReferenceSheet pin note | pin note removed |
| 103 | 1321 | drift guard under Conservative | after Spec 6 this is a duplicate of #102 |

Seventeen deletions is a real coverage loss, not a bookkeeping convenience. It is accepted here
because each deleted test asserts something the product no longer does, and because the alternative
— re-adding the legacy export schema so the old assertions can pass — would be a far larger and
genuinely risky production change made for the benefit of tests.

## Acceptance

```
tests/                         98 pass / 0 fail   (115 − 17 deleted)
visualizer/visualizer-tests/  133 pass / 0 fail   (unchanged)
docs/template-analysis/        87 passed / 5 skipped (unchanged)
```

The required outcome is **zero failures in all three suites**. **98** is the number Spec 8a holds
steady against; the plan's final verification step must confirm it exactly rather than approximately.

## Non-goals

- No production code changes beyond the two-symbol `__sdc` addition.
- No new test coverage. Replacing the lost #76/#96 value guards is Spec 8a's first task, where a
  recorded characterization baseline covers that ground properly. Adding it here would mean writing
  a baseline against code 8a is about to move.
- No re-addition of the legacy export sheets to make old assertions passable.
- No fix for backlog item 3.1 (round-trip never re-imports via the file-input path). Repointing
  the existing round-trip tests to the current writers does not close it; `importExcel` is still
  unexposed. The item stays open.
- No fix for backlog 3.2 (OOXML `level`-attribute check).
- No `pass_a.json` or `WIP_SHA256` policy change — both warn during pytest but neither fails.

## Risks

1. **A repointed test fails on substance, not plumbing.** Converting a `buildWorkbook` test to
   `buildRobustWorkbook` may reveal a real behavior difference between the old and new writers.
   *Mitigation:* that is a genuine finding, not a repair failure. Stop and report rather than
   relaxing the assertion to make it green — a weakened assertion here silently removes the guard
   8a depends on.
2. **A deletion hides a real regression.** Seventeen deletions is enough that one of them could
   have been failing for a second, genuine reason on top of the obsolete one, and deleting it would
   bury that. *Mitigation:* the four repointed tests and six rewrites are verified individually, and
   #102 — which exercises the full export → visualizer-import → compare cycle — must pass before
   any deletion is committed. If #102 passes, the export path is intact.
3. **Async conversion errors.** Both writers are `async`; a missing `await` yields a pending
   Promise that passes a truthiness check while asserting nothing. *Mitigation:* every repointed
   test asserts a concrete property of the returned workbook, never just its existence.

## Deliverables

1. Two symbols added to `window.__sdc` in `storm-drain-design-calculator-dev.html`
2. Rebuilt `storm-drain-design-calculator.html` (the suite loads the built file, not the dev file)
3. Repaired `tests/run-tests.mjs`
4. Recorded final pass count for Spec 8a to hold steady against

## Estimate

Half a day. The writer repointing is mechanical; the nine dispositions need judgment but each is
small.

## Note on test target

`tests/run-tests.mjs` loads **`storm-drain-design-calculator.html`** — the *built* file, not the
dev file. Every change to the dev HTML requires `node drainage-calculator/build.js` before the
suite reflects it. This trips people up and is the first thing to check when a change appears to
have no effect.
