# Dimension defaulting for non-circular pipes — Design

Date: 2026-11-30

## Problem

The storm-drain template and its calculator engine require both `height`
(O) and `width` (P) for rectangular and elliptical pipe shapes. When a
user enters only one dimension, every shape-aware formula on the SDC
sheet (and `pipeGeometry` in the engine) returns `""` / `null`. Two
reasonable degenerate cases — a square (rectangular 1:1) and a circle
(elliptical equal-axis) — look like data-entry errors from the user's
perspective instead of being accepted as the natural interpretation.

Secondary: `docs/template_wip_new_pre-repair.xlsx` currently lives
beside the live WIP at the repo's `docs/` root, which conflates an
immutable historical input with the actively-mutated working file. It
should live under a clear archive location.

## Non-goals

- Not touching DATA3's elliptical table to add equal-axis keys.
  Degenerate elliptical (span=rise) and rectangular 1:1 may produce
  blank partial-flow columns (BC/BD/BE) when the DATA3 lookup misses —
  explicitly acceptable per the brainstorming scope choice. The primary
  hydraulic quantities (A, R, D_eq) still compute.
- Not auto-populating the input cells themselves — defaulting lives in
  formulas and code. User-typed values stay as typed.
- Not changing the xlsx import/export schema. The engine still receives
  `row.size` as a single `"WxH"` string.
- Not addressing adjacent edge cases outside the user's directive:
  shape-string case sensitivity, zero/negative dimensions, blank shape.
  Those are QA/QC rule territory (or future work) and should not be
  smuggled into this scope.
- Not changing any QA/QC rule behavior. Rules do not currently assert
  "both dims present"; the implicit default is simply valid input.

## Design

Four deliverables, each landing as its own commit.

### D1 — Archive the pre-repair WIP

**Files:**
- Move: `docs/template_wip_new_pre-repair.xlsx` →
  `docs/template-archive/template_wip_new_pre-repair.xlsx` via `git mv`.
- Modify: `docs/template-analysis/conftest.py` — update the `BACKUP`
  constant (currently line 26) to the new path.
- Modify: `docs/template-analysis/test_extract.py` — update the `WIP`
  constant (currently line 13) to the new path.
- Regenerate: `docs/template-analysis/pass_a.json` — `extract.py`'s
  existing repo-relative-path logic will emit the new path on next run.

### D2 — Template dimension defaulting

**Approach:** two hidden helper columns on `STORM DRAIN COMPS` — `BM`
("effective height") and `BN` ("effective width"). Downstream
shape-aware formulas read from `BM`/`BN` instead of `O`/`P`.

**Files:**
- Modify: `docs/template-analysis/build_golden.py` — Spec 7b Slice C
  helper-column block (currently defines BI, BJ, BK, BL). Add BM and BN
  header cells + per-row formulas; rewrite BI/BJ/BK/BL to consume
  BM/BN in the non-circular branches; relax the outer `OR(O="",P="")`
  guards to `AND(BM="",BN="")`.
- Modify: `docs/template-analysis/test_build_golden.py` — four new
  pytest cases pinning BM/BN values and the downstream BI/BJ/BK
  outputs for the four half-populated input combinations:
  `(N=rectangular, O=24, P="")`, `(N=rectangular, O="", P=36)`,
  `(N=elliptical, O=23, P="")`, `(N=elliptical, O="", P=14)`.
- Regenerate: `docs/template_golden.xlsx`.

**Formulas (per data row `r`):**

```
BM{r} = =IF(N{r}="circular",O{r},
          IF(AND(O{r}="",P{r}<>""),P{r},O{r}))

BN{r} = =IF(N{r}="circular","",
          IF(AND(P{r}="",O{r}<>""),O{r},P{r}))
```

Semantics:
- Circular: `BM` passes `O` through (the circle's single size); `BN` is
  blank (width is not meaningful).
- Rectangular/elliptical with both dims populated: `BM = O`, `BN = P`.
- Rectangular/elliptical with only `O`: `BM = O`, `BN = O`.
- Rectangular/elliptical with only `P`: `BM = P`, `BN = P`.
- Rectangular/elliptical with both blank: `BM = ""`, `BN = ""` —
  downstream formulas remain blank.

### D3 — Engine dimension defaulting

**Approach:** inside `pipeGeometry` in `calc-engine.js`, after parsing
the `WxH` string, if exactly one of `{w, h}` is non-finite and the
other is, copy the finite value into the missing one. Both must be
`> 0` for the pipe to compute. Same pattern in the elliptical branch.

**Files:**
- Modify: `drainage-calculator/lib/calc-engine.js` — rectangular and
  elliptical branches of `pipeGeometry` gain the symmetric defaulting.
- Create: `tests/engine-dim-defaulting.test.mjs` — four cases (rect
  w-only, rect h-only, ell span-only, ell rise-only) assert finite
  `areaSf`, `hydraulicRadiusFt`, `equivDiamIn` and that the defaulting
  matches the template's semantics.

**Baseline invariant:** `tests/baseline/engine-baseline.json`
(characterization baseline, last touched `68fc63b`) must remain
unchanged. The 5 baseline pipes all have both dims populated, so the
engine change only affects a branch they never take. Verify before
committing; if any baseline pipe does half-populate, **stop** — do not
re-record.

### D4 — Rebuild the calculator app

**Files:**
- Modify: `drainage-calculator/storm-drain-design-calculator.html` —
  rebuilt via `node drainage-calculator/build.js` to pick up the
  dim-defaulting golden (which is embedded as `__TEMPLATE_GOLDEN_B64`)
  and the engine change. Dev file unchanged — this is a pure rebuild
  commit, parallel to the K10 rebuild pattern.

## Verification contract

- `cd docs/template-analysis && python -m pytest` → `132 passed, 5
  skipped` (128 pre-this-work + 4 new regression tests from D2).
- `cd tests && npm test` → `124 pass / 0 fail` (120 pre-this-work + 4
  new engine cases from D3).
- `cd visualizer/visualizer-tests && npm test` → `133 pass / 0 fail`
  (unchanged; visualizer doesn't read dim defaults).
- `cd qa-qc-checker/qaqc-tests && npm test` → `104 pass / 0 fail`
  (unchanged; QA/QC rules are untouched).
- `git log -1 --oneline -- tests/baseline/engine-baseline.json` →
  `68fc63b` (unchanged).
- MCP Excel verification on `template_golden.xlsx`: seed row 10 with
  `N=rectangular, O=24, P=""` (not committed to the golden; a temp
  edit) and assert `BK10`, `BI10`, `BJ10` evaluate to non-error
  values; revert the temp edit.

## Risk + rollback

- **Risk:** adding two new helper columns (BM, BN) collides with
  existing hidden helper columns. Mitigation — read the current column
  layout before adding (Spec 7b Slice C comment identifies BI/BJ/BK/BL
  at cols 61/62/63/64; BM/BN at 65/66 should be clear).
- **Risk:** the pre-repair file move breaks the three code references.
  Mitigation — grep for `template_wip_new_pre-repair` before committing
  D1 to confirm all three (`conftest.py`, `test_extract.py`,
  `pass_a.json`) are updated.
- **Risk:** engine defaulting changes the characterization baseline.
  Mitigation — verified non-trigger on the 5 baseline pipes; stop and
  reconcile if the baseline diffs.
- **Rollback:** each commit is independently revertable; D4 depends on
  D2 (golden bytes) so D4 should be reverted together with D2 if D2 is
  ever reverted.

## Acceptance

- `docs/template_wip_new_pre-repair.xlsx` no longer exists at `docs/`;
  the file lives under `docs/template-archive/` and all three code
  references point there.
- A row on `STORM DRAIN COMPS` with `N=rectangular, O=24, P=""` (or
  symmetric) computes `BK`, `BI`, `BJ` to finite values matching the
  square case (`O=P=24`). Same for elliptical.
- `pipeGeometry({shape:"rectangular", size:"24"})` returns a non-null
  geometry matching `size:"24x24"`. Same for `"x24"`. Same for
  elliptical.
- All four test suites pass; characterization baseline unchanged;
  built calculator contains the embedded dim-defaulting golden.
- HANDOFF updated to reflect the archive move and the dim-defaulting
  feature.
