# Structure Transition Checks — Design Spec

**Date:** 2026-12-03
**Status:** Design (pre-implementation)
**Scope:** Add crown-continuity and minimum-invert-drop checks at structure
transitions, on both `STORM DRAIN COMPS` templates (basic + advanced) and in the
QA/QC Checker.

---

## 1. Problem

Three adjacent design conventions are universally applied in Maryland practice
but are not currently flagged by this tool:

1. **Match-crown at a structure** — the outgoing pipe's inside crown should
   be at or below the inbound pipe's inside crown. HGL continuity depends on
   this; a step-up violates the walk.
2. **Minimum invert drop across a structure** — the outbound invert should
   be at least some small vertical distance below the inbound invert, to
   prevent ponding/sedimentation and to absorb energy losses.
3. **Pipe cover** — vertical cover from rim to pipe crown must meet a
   jurisdictional minimum. *Already encoded in the Checker as `HYD-005`;
   out of scope for this spec except as a reference point.*

No column on `STORM DRAIN COMPS` surfaces these to the designer live in Excel.
The Checker has rules for cover (`HYD-005`) and for *large* drops with
treatment requirements (`HYD-011`, > 2 ft), but no rules for match-crown or
minimum drop.

**Citations exist for all three jurisdictions** — pulled directly from the
source PDFs (see §7 Citations).

---

## 2. Decisions

### 2.1 Where the checks live (Q1)

**Both surfaces — SDC columns + Checker rules.** Not a cover column (HYD-005
already covers cover in the Checker). Rationale: the single-source-of-truth
principle is load-bearing in this repo (shared engine, matching template
formulas). Both surfaces reinforce each other — designer sees warnings live
while filling in Excel; reviewer sees them in the QA/QC report.

### 2.2 Threshold strategy (Q2)

**Strictest-wins — one pair of thresholds, no jurisdictional branching.**

- **Minimum invert drop:** warn < **0.2 ft** (MDSHA), fail < **0.1 ft**
  (MCDOT + PGCo).
- **Match-crown:** warn when inbound D/S crown > outbound U/S crown (any
  crown rise — PGCo's universal rule). No hard fail.

Matches HYD-005's existing pattern (one pair of thresholds, MDSHA most-
conservative for warn, MCDOT/PGCo for fail). Consistent with the citation
table's precedence note ("MDSHA > MoCo (MCDOT) > HEC-22"). Avoids a new
jurisdictional lookup that doesn't exist in the current template.

### 2.3 Match-crown scope (Q3)

**Universal, warn-only.** PGCo's "Equal crown or greater" applies to every
structure, not just size-increases. MDSHA §5.2.5 D is a subset of this
(size-increase case). Catches both automatically with one check.

### 2.4 Column count and output (Q4)

**Three columns on `STORM DRAIN COMPS`:**

| Column | Type | Purpose |
|---|---|---|
| `Crown Drop (ft)` | Numeric | Inbound D/S crown − outbound U/S crown. Positive = good (outbound lower). Blank on outfall. |
| `Invert Drop (ft)` | Numeric | Inbound D/S invert − outbound U/S invert. Positive = standard drop. Blank on outfall. |
| `Transition Status` | Text | `"OK"` / `"warn: ..."` / `"FAIL: ..."` / `""` on outfall. See §4.2 status matrix. |

Rationale: SDC already has ~60 columns and hidden-helper precedent (`BI`/`BJ`/
`BK`/`BL`/`BM`/`BN`). Three more at the right edge is cheap. Numerics let the
designer iterate and spot near-boundary cases.

### 2.5 Templates scope (Q5)

**Both templates.** Advanced via `build_golden.py` extension (shape-aware
helpers available); basic via a one-shot patcher (`apply_transition_checks_to_basic.py`;
updates `WIP_SHA256` pin). Shared Python helper generates formulas; branches
on column-map, not shape, because Spec 7 Path A made height = `O` (advanced) =
`N` (basic) for all shapes.

**Deliberate non-choice:** `repair.py` is NOT extended with an R6 step. Its
Spec-1 R1–R5 contract is "undo known WIP defects." Adding features belongs
elsewhere.

### 2.6 Edge cases (Q6)

- **Outfall pipe** (no outbound at D/S structure): empty on all three columns.
- **Junction with multiple outbounds** (rare — gravity drains are trees):
  - **Template-side:** first-found outbound (what `MATCH` returns naturally).
    Simple Excel formula; silent narrow coverage on branches.
  - **Checker-side:** worst-case iteration — `max(outbound U/S invert)` and
    `max(outbound U/S crown)` across all outbounds at the shared structure.
    The HIGHEST outbound value is the one most likely to violate (highest
    crown = most likely to rise above inbound; highest invert = smallest
    drop from inbound). No extra cost in JS; catches the violating branch.

---

## 3. Architecture

**One governing formula; two surfaces that read it.**

```
                       transition_checks.py (Python helper)
                              generates Excel formulas
                                      |
            +-------------------------+-------------------------+
            |                                                   |
            v                                                   v
   template_basic.xlsx                                  template_advanced.xlsx
   (one-shot patcher)                                  (build_golden.py)
            |                                                   |
            +--------------------- reads ------------------+----+
                                                            |
                                                            v
                                            calc-engine.js (unchanged)
                                                            |
                                                            v
                                        qa-qc-checker/lib/qaqc-rules.js
                                              GEO-013, GEO-014
                                        (independent iteration; same inputs)
```

- **Shared Python helper** — `docs/template-analysis/transition_checks.py`.
  Exposes `insert_transition_check_columns(sheet, column_map) -> None`.
- **Template surface** — three visible columns on SDC with Excel-native
  formulas and conditional formatting.
- **Checker surface** — two new rules in `qa-qc-checker/lib/qaqc-rules.js`.
  Reads the canonical model produced by `xlsx-shape-reader.js`; does not
  consume the new SDC columns.
- **Citations** — two new rows in `docs/template-analysis/qaqc-rule-citations.md`.

---

## 4. Template surface — column schema

### 4.1 Placement

- **Advanced** (post-Spec-7 Path A layout): new columns at **`BO` / `BP` / `BQ`**.
  `BM`/`BN` are taken by the dim-defaulting helpers; `BO` is the next free.
- **Basic** (pre-Spec-7 layout, SDC goes to ~`AR`): new columns at the next
  free letters after the existing populated range. Exact letters pinned in
  the plan.

### 4.2 Headers (row 8)

- `BO8 = "Crown Drop (ft)"`
- `BP8 = "Invert Drop (ft)"`
- `BQ8 = "Transition Status"`

### 4.3 Formula logic

Because Spec 7 Path A made `O` (advanced) = `N` (basic) the pipe's
**height/diameter in inches** for all shapes, crown is `invert + height/12`
on every row. No shape branching.

Column maps:

| Field | Basic col | Advanced col |
|---|---|---|
| fromId | `A` | `A` |
| toId | `B` | `B` |
| height (in) | `N` | `O` |
| U/S invert | `P` | `S` |
| D/S invert | `Q` | `T` |

Advanced formulas (basic uses relocated letters):

```
BO{r}  Crown Drop:
  = IFERROR((T{r} + O{r}/12)
            - (INDEX($S:$S, MATCH(B{r}, $A:$A, 0))
               + INDEX($O:$O, MATCH(B{r}, $A:$A, 0))/12), "")

BP{r}  Invert Drop:
  = IFERROR(T{r} - INDEX($S:$S, MATCH(B{r}, $A:$A, 0)), "")

BQ{r}  Transition Status (pseudocode — plan pins exact IF nesting):
  outbound = IFERROR(MATCH(B{r}, $A:$A, 0), "")
  if outbound == ""        → ""
  drop  = BP{r}
  crown = BO{r}
  pieces = []
  if drop < 0.1            → pieces += "FAIL: drop " & drop & " < 0.1 ft"
  elif drop < 0.2          → pieces += "warn: drop " & drop & " < 0.2 ft"
  if crown < 0             → pieces += "; crown rises " & (-crown) & " ft"
  return "OK" if pieces empty else join(pieces)
```

### 4.4 Status matrix

| Invert drop | Crown drop | Status |
|---|---|---|
| ≥ 0.2 ft | ≥ 0 | `OK` |
| 0.1–0.2 ft | ≥ 0 | `warn: drop X < 0.2 ft` |
| < 0.1 ft | ≥ 0 | `FAIL: drop X < 0.1 ft` |
| ≥ 0.2 ft | < 0 | `warn: crown rises Y ft` |
| 0.1–0.2 ft | < 0 | `warn: drop X < 0.2 ft; crown rises Y ft` |
| < 0.1 ft | < 0 | `FAIL: drop X < 0.1 ft; crown rises Y ft` |
| outfall | outfall | `""` |

### 4.5 Visibility and formatting

- **Visible by default** (not hidden like `BL`). Reviewer sees them while
  filling in the template.
- **Conditional formatting on `BQ`:**
  - Amber fill on cells where the text starts with `"warn:"`.
  - Red fill on cells where the text starts with `"FAIL:"`.
  - No formatting on `"OK"` or blank cells.

---

## 5. Checker surface — new rules

### 5.1 GEO-013 — Match-crown at structure (warn-only)

```js
{ id: "GEO-013", category: "geometry",
  title: "Outbound pipe crown rises above inbound (match-crown violation)",
  citation: {
    source: "PGCo DPIE Storm Drain Checklist",
    section: "G-15/16 (p 8)",
    note: "Design preference: outgoing pipe crown should be at or below "
        + "inbound. MDSHA §5.2.5 D (p 5-6) corroborates for size-increase "
        + "cases. Warn-only across the board."
  },
  requires: ["pipes", "invUp", "invDn", "size"],
  eval(m) {
    // For each inbound pipe at each structure, compare inbound D/S crown
    // against the MINIMUM (worst-case) outbound U/S crown at the shared
    // structure. Finding targets the inbound pipe. Skip pipes whose toId
    // has no outbound (outfall).
  }
}
```

### 5.2 GEO-014 — Insufficient invert drop at structure (warn/fail)

```js
{ id: "GEO-014", category: "geometry",
  title: "Invert drop at structure below minimum",
  citation: {
    source: "MDSHA §5.2.5 D; MCDOT §4.2.4(2)(a); PGCo DPIE G-14/15",
    section: "MDSHA p 5-6; MCDOT p 40; PGCo p 8",
    note: "Warn < 0.2 ft (MDSHA preferred standard); fail < 0.1 ft "
        + "(MCDOT + PGCo hard minimum). Strictest-wins per citation "
        + "precedence."
  },
  requires: ["pipes", "invUp", "invDn"],
  eval(m) {
    // For each inbound pipe, compute drop = inbound.dsInvert
    // - max(outbound.usInvert). Fail if drop < 0.1; warn if drop < 0.2;
    // skip on outfall. Finding targets the inbound pipe.
  }
}
```

### 5.3 Threshold additions to `T` (~`qaqc-rules.js:130`)

```js
invertDropMinWarnFt: 0.2,   // ft — MDSHA §5.2.5 D p 5-6 (standard design drop)
invertDropMinFailFt: 0.1,   // ft — MCDOT §4.2.4(2)(a) p 40; PGCo G-14/15 p 8
crownRiseWarnFt: 0,         // ft — any crown rise warns (PGCo G-15/16)
```

### 5.4 Category rationale

`geometry`, not `hydraulic`. These are physical-configuration checks at
structure boundaries, consistent with GEO-001 (invert within a pipe) and
GEO-004 (crown vs rim).

### 5.5 Why new rules, not extending HYD-011

HYD-011 flags *large* drops (> 2 ft, treatment-required, granite-block
lining). GEO-014 flags *small* drops (< 0.1/0.2 ft, insufficient drop).
Opposite ends of the same axis; different citations; different severity
distribution. Cleaner as two rules.

---

## 6. Implementation plumbing

### 6.1 Shared helper

`docs/template-analysis/transition_checks.py` — one public function:

```python
def insert_transition_check_columns(sheet, column_map):
    """Insert Crown Drop / Invert Drop / Transition Status columns at the
    right edge of a STORM DRAIN COMPS sheet.

    column_map: dict with keys 'fromId', 'toId', 'height', 'usInvert',
    'dsInvert' — each maps to the column letter on this sheet. This is
    what differs between basic (pre-Spec-7 layout) and advanced (post-
    Spec-7). No shape branching: crown is invert + height/12 for all
    shapes per Spec 7 Path A.

    Adds conditional formatting on the status column (amber/red by text
    prefix). Writes headers at row 8.
    """
```

Pure formula generation; no behavior. Characterization baseline
(`tests/baseline/engine-baseline.json`) is unaffected — the engine does
not read these columns.

### 6.2 Advanced template

`docs/template-analysis/build_golden.py`:
- Imports `insert_transition_check_columns` from the shared helper.
- Calls it after the existing enrichment steps in `main()`.
- Passes the advanced column map (`{'fromId':'A', 'toId':'B', 'height':'O',
  'usInvert':'S', 'dsInvert':'T'}`).
- No other changes to `build_golden.py`.

Regenerated `template_advanced.xlsx` bytes committed in the same change.

### 6.3 Basic template

New script `docs/template-analysis/apply_transition_checks_to_basic.py`:
- Loads `template_basic.xlsx` with openpyxl.
- Calls `insert_transition_check_columns` with the basic column map
  (`{'fromId':'A', 'toId':'B', 'height':'N', 'usInvert':'P', 'dsInvert':'Q'}`).
- Writes the file in place.
- Runs **once**; output committed. Not run by tests.

**`conftest.py:33`** — `WIP_SHA256` updated in the same commit (new bytes
mean new SHA).

**`repair.py`** — untouched. R1–R5 contract preserved.

### 6.4 QA/QC Checker

- `qa-qc-checker/lib/qaqc-rules.js` — new rules appended to the `rules`
  array; new threshold constants in `T`. No modifications to existing rule
  bodies.
- `docs/template-analysis/qaqc-rule-citations.md` — two new rows appended
  to the main table. No existing rows change.

### 6.5 Test fixture regeneration

`qa-qc-checker/qaqc-tests/fixtures/qaqc-fixture-broken.xlsx` is derived
from `template_advanced.xlsx` via `make-broken.js`. Regenerate against the
new golden; commit the regenerated bytes.

One new planted defect in `make-broken.js`: pick a pipe, raise its U/S
invert high enough that the outbound crown goes above inbound AND the
invert drop goes below 0.1 ft. Trips both GEO-013 (warn) and GEO-014
(fail) on one pipe.

---

## 7. Citations added to `qaqc-rule-citations.md`

Verified via pdftotext against the exact page text in each PDF.

### GEO-013 — Match-crown

| Source | Page | Exact text |
|---|---|---|
| PGCo DPIE Checklist G-15/16 | p 8 | "Equal crown or greater in structure for incoming and outgoing pipes." |
| MDSHA §5.2.5 D | p 5-6 | "Where pipe sizes increase across a structure (pipe out is larger than pipe in), the inside crown of the pipes should be set to the same elevation, resulting in an invert drop of the difference in pipe size." (Size-increase subset; universal interpretation adopted per PGCo.) |
| MCDOT | — | Not explicitly stated. §4.2.4(2)(b)'s shaped-channel language implies crown alignment but does not require it. |

### GEO-014 — Minimum invert drop

| Source | Page | Exact text |
|---|---|---|
| MDSHA §5.2.5 D | p 5-6 | "The standard design drop from the pipe invert into a structure to the pipe invert out from a structure is 0.2 feet for equal sized pipes." |
| MCDOT §4.2.4(2)(a) | p 40 | "A minimum slope of 1 percent or 0.1 ft. drop, whichever is greater, shall be provided through structure inverts." |
| PGCo DPIE Checklist G-14/15 | p 8 | "A minimum drop of 0.1 foot shall be provided through the structure." |

### GEO-013 row (for the table)

```
| GEO-013 | crown rises | — | PGCo; MDSHA | PGCo G-15/16; MDSHA §5.2.5 D | PGCo p 8; MDSHA p 5-6 | **PGCo G-15/16**: "Equal crown or greater in structure for incoming and outgoing pipes." Universal rule — applies at every structure. **MDSHA §5.2.5 D (p 5-6)**: "Where pipe sizes increase across a structure (pipe out is larger than pipe in), the inside crown of the pipes should be set to the same elevation, resulting in an invert drop of the difference in pipe size." MDSHA states it only for size-increase; PGCo universal rule is strictest. Warn-only (design preference across all three). MCDOT is silent. |
```

### GEO-014 row

```
| GEO-014 | < 0.2 ft | < 0.1 ft | MDSHA; MCDOT; PGCo | MDSHA §5.2.5 D; MCDOT §4.2.4(2)(a); PGCo G-14/15 | MDSHA p 5-6; MCDOT p 40; PGCo p 8 | **MDSHA §5.2.5 D (p 5-6)**: "The standard design drop from the pipe invert into a structure to the pipe invert out from a structure is 0.2 feet for equal sized pipes." **MCDOT §4.2.4(2)(a) (p 40)**: "A minimum slope of 1 percent or 0.1 ft. drop, whichever is greater, shall be provided through structure inverts." **PGCo G-14/15 (p 8)**: "A minimum drop of 0.1 foot shall be provided through the structure." **Governing:** strictest-wins. Warn < 0.2 ft (MDSHA preferred standard); fail < 0.1 ft (MCDOT + PGCo hard minimum). MCDOT's "or 1% slope" clause is a floor on the structure-invert slope, not on the pipe-to-pipe drop directly — the 0.1 ft threshold is the operative drop minimum. |
```

---

## 8. Test strategy

### 8.1 Python pytests (`docs/template-analysis/`)

New `test_transition_checks.py`:
- Headers at the expected column letters on basic and advanced
- `BO`/`BP` cells are numeric formulas (contain `MATCH`, `INDEX`, operate on
  the right columns per each layout)
- `BQ` cells produce `"OK"` on a known-good row, `"FAIL:..."` on a planted
  defect row
- Outfall rows produce `""` in all three cells
- Formulas use the correct column letters for each template (regression
  against future layout drift)

`test_build_golden.py`:
- New assertion: advanced has the three columns after `build_golden.py` runs
- No existing assertion changes

`test_repair.py`:
- New assertion: `repair.py` does **not** emit these columns (pins the
  "not an R6 step" boundary)

### 8.2 Node tests (`qa-qc-checker/qaqc-tests/`)

New `rules-geo-013.test.js`:
- Clean model: no findings
- Outbound crown 0.5 ft above inbound: warn, target is the inbound pipe
- Junction (two inbounds, one outbound rising): warn on both inbound pipes
- Branching (one inbound, two outbounds; one rises): warn once (worst-case)
- Outfall pipe: no finding

New `rules-geo-014.test.js`:
- Clean model: no findings
- Drop = 0.25 ft → OK
- Drop = 0.15 ft → warn
- Drop = 0.08 ft → fail
- Junction, two outbounds at 0.05 and 0.25 → fail (worst-case picks 0.05)
- Outfall: no finding

`integration.test.js`:
- Planted defect in `make-broken.js` trips GEO-013 + GEO-014 on one pipe
- `GOLDEN_BASELINE_FAILS` must remain `[]` — the golden with the new
  columns must not trip GEO-013/014 by accident. If it does, that's a
  template bug fixed in this spec per `feedback_fix_bugs_found_in_scope`.
- "every rule in the catalog produced at least one finding row" test
  passes with the new planted defect

### 8.3 Verification contract

- `docs/HANDOFF.md §4` test counts bump to reflect new tests
- Characterization baseline `tests/baseline/engine-baseline.json` unchanged
  (verify via `git log -1`)
- `storm-drain-design-calculator.html` (built) unchanged (no engine or app
  code touched)
- Working tree clean after `pytest` (new `WIP_SHA256` already matches on-
  disk bytes)

---

## 9. Non-goals / out of scope

- **Material-aware pipe cover.** `HYD-005` currently uses a single floor;
  PGCo's 2 ft rule for flexible pipe (G-12) is not applied. Flagged for a
  future HYD-005 enhancement, not this spec.
- **U/S-end cover check.** `HYD-005` checks U/S cover only. D/S cover
  could also fall below minimum; not this spec.
- **Jurisdiction-aware thresholds.** Ruled out by the strictest-wins
  decision (§2.2).
- **Tc accumulation fix at branching junctions** (I-2 → MH-2 symptom).
  Flagged as task #10. Separate follow-up after this spec lands.
- **Engine changes.** `drainage-calculator/lib/calc-engine.js` is
  untouched; the transition checks are a QA concern, not a hydraulic
  computation.
- **`repair.py` extension.** Its Spec-1 R1–R5 contract stays frozen.

---

## 10. Order of implementation (anticipating the plan)

1. Add the Python helper `transition_checks.py` + pytests pinning formula
   structure.
2. Run the one-shot patcher on basic; commit new bytes + updated
   `WIP_SHA256` pin in `conftest.py`.
3. Add the build step in `build_golden.py`; regenerate advanced.
4. Add the two Checker rules + their citation rows + Node tests.
5. Regenerate the QA/QC planted-defect fixture (`qaqc-fixture-broken.xlsx`).
6. Update `docs/HANDOFF.md` (§4 test counts, new session note).
