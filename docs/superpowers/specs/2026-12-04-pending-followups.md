# Pending Follow-ups

**Date opened:** 2026-12-04
**Status:** Closed 2026-12-04 — follow-up 2 at `b7cf5e6`, follow-up 1 at
`de80a87` (option a, BL-BN), plus a shifter CF/DV-formula bug found in
scope at `2d411a0`. See `docs/HANDOFF.md`.

Captured at session end so the context isn't lost. Each item has enough
background to pick up cold.

---

## Follow-up 1 — Apply transition-check columns to `template_basic.xlsx`

**Why it exists:** The 2026-12-03 structure-transition-checks spec shipped
three new SDC columns (Crown Drop / Invert Drop / Transition Status) on
`template_advanced.xlsx` only. The one-shot patcher
`docs/template-analysis/apply_transition_checks_to_basic.py` landed as a
tool (commit `c32e6b4`) but was deliberately NOT run against basic's
bytes. Reason: running it today places the new columns at **BE-BG**
(cols 57-59), and `build_golden.py`'s `_shift_sdc_sheet_metadata` (a
post-save XML rewriter) unconditionally shifts every SDC column with
index ≥ 15 by +3. Those columns end up at **BH-BJ** in the advanced
output, colliding with Spec 7 Path A helpers at BI/BJ/BK (area, R,
D_eq). The collision breaks `test_golden_cf_rules_idempotent` and
likely other invariants.

**Two valid fixes**, pick one:

**(a) Place basic's columns at BL-BN so post-shift they land at BO-BQ.**
After the +3 shift, basic's BL-BN become BO-BQ in advanced — the same
position where `build_golden.py`'s Task-6 hook adds transition-check
columns. The hook's CF idempotency guard (Task 6 fix at `b9b3e59`)
would then skip re-adding on top of them. Basic gains a visual gap
between BD (last populated) and BL, but the gap is harmless.

**(b) Teach `build_golden.py` to strip transition-check columns from the
imported basic workbook before applying Spec-7 shifts.** Run the Task-6
hook afterward as today. Keeps basic's layout dense but requires an
extra preprocessing pass in build_golden.

**Files already in place (don't recreate):**
- `docs/template-analysis/apply_transition_checks_to_basic.py` — the
  patcher; just needs its `BASIC_MAP["newStartCol"]` updated for option
  (a), plus the docstring/STATUS block updated to drop the "deferred"
  caveat.
- `docs/template-analysis/transition_checks.py` — the shared helper
  that generates the formulas. Already handles any column_map, no
  changes needed.
- `docs/template-analysis/conftest.py:33` — `WIP_SHA256` pin; needs
  updating in the same commit that patches basic.
- `docs/template-analysis/test_repair.py::test_repair_does_not_add_transition_check_columns`
  — boundary test; must still pass after the patch (repair.py doesn't
  emit those headers; basic does, but via the one-shot patcher, not
  repair).

**Verification (tests must stay green after the fix):**
```bash
cd tests && npm test                           # 151/0
cd ../visualizer/visualizer-tests && npm test  # 168/0
cd ../../qa-qc-checker/qaqc-tests && npm test  # 116/0
cd ../../docs/template-analysis && python -m pytest  # 166 passed, 5 skipped
```

---

## Follow-up 2 — Fix the I-5 → EX-I-3 real 0.04 ft invert drop

**Why it exists:** GEO-014 (added in the 2026-12-03 spec) surfaced a
real template defect on `template_advanced.xlsx`:

| Inbound pipe | At structure | dsInv | Outbound usInv | Drop |
|---|---|---:|---:|---:|
| I-5 → EX-I-3 | EX-I-3 | 71.41 | 71.3677 | **0.0423 ft** |

That's below the PGCo G-14/15 + MCDOT §4.2.4(2)(a) 0.1 ft hard
minimum. It's a real template defect, not a rule misfire (the four
nominally-0.10 ft cases ARE floating-point artifacts and are correctly
handled by the 1e-6 EPS tolerance in `qa-qc-checker/lib/qaqc-rules.js`).

**Currently documented in** `qa-qc-checker/qaqc-tests/integration.test.js`:

```js
/* ... GEO-014 (added 2026-12-03): the I-5→EX-I-3 pipe has an invert
   drop of only 0.04 ft at EX-I-3 (71.41 - 71.3677), below the 0.1 ft
   PGCo G-14/15 / MCDOT §4.2.4(2)(a) hard minimum. ... */
const GOLDEN_BASELINE_FAILS = ["GEO-014"];
```

**Fix approach:** adjust the EX-I-3 outbound's usInvert downward by
~0.06 ft via `build_golden.py` (so basic stays untouched). Specifically,
lower the outbound pipe's usInvert from 71.3677 to around 71.31 (gives
a 0.10 ft drop that will show as a warn, not a fail). The exact number
depends on the downstream pipe's dsInvert and length — pick a value
that preserves a reasonable slope.

**Steps:**
1. Inspect `template_basic.xlsx` (via Excel MCP or openpyxl) to find the
   I-5 → EX-I-3 and EX-I-3 → CULVERT rows and their current inverts.
2. Decide: lower EX-I-3 outbound's usInvert, OR raise I-5's dsInvert.
   Lowering outbound is usually cleaner (doesn't shift the inbound's
   slope).
3. Add an edit to `build_golden.py`'s `main()` that patches the specific
   cell on the regenerated advanced. Example pattern:
   ```python
   # 2026-12-04 follow-up: resolve EX-I-3 outbound invert so GEO-014
   # drops below fail threshold. Was 71.3677 (0.04 ft drop), now
   # 71.31 (0.10 ft drop — warn-only).
   sdc["S{row_for_EX-I-3_outbound}"] = 71.31
   ```
4. Regenerate: `python docs/template-analysis/build_golden.py basic advanced`.
5. Remove `"GEO-014"` from `GOLDEN_BASELINE_FAILS` in
   `qa-qc-checker/qaqc-tests/integration.test.js`. Its explanatory note
   can stay as history, or be deleted.
6. Verify the integration test passes with an empty baseline:
   `cd qa-qc-checker/qaqc-tests && npm test`.

**Why not fix basic directly:** basic is "long-dirty by design" per
CLAUDE.md — the WIP source. Fixing the invert in `build_golden.py`
leaves basic untouched and the Spec-1 R1-R5 repair contract intact.
If the defect ever needs to be fixed in basic for a downstream reason,
that would be a separate WIP_SHA256 bump.

**Verification:** same four-suite contract as follow-up 1. After the
fix, `GOLDEN_BASELINE_FAILS` should be `[]` again.

---

## Not in this backlog (historical context only)

The 2026-12-03 Tc-accumulation fix (K column CSE MAX-of-IF) landed on
main at `bf82b79`; no open follow-up. The structure-transition-checks
spec itself landed at `10e2d6c`.
