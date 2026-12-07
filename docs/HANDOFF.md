# Handoff — state, next steps, verification contract

Last updated: 2026-12-07.

2026-12-07 (newest): **O/P headers renamed to the dimension convention.**
Advanced SDC O8 "Size/Span/Width (in)" (first dim: diameter / span /
width), P8 "Rise/Height (in)" (second dim); the calculator pipe table uses
the same labels. Reader accepts the old "Width (in)" P header too. Bug
fixed in scope (own commit): a non-circular size "23x14" exported only 23
to O and the separate width field (usually blank) to P, so the template
looked up 23x23, and re-import lost the rise. Writer now splits size into
O/P (`pipeDims`, width field is the fallback), reader recombines O/P into
"SPANxRISE" for elliptical/rectangular, engine takes the second dim from
`row.width` when size is one number. Regression tests in
`tests/xlsx-roundtrip.test.mjs` and `engine-dim-defaulting.test.mjs`.

2026-12-04: **basic-layout standard.** The user's Excel edit to
`template_basic.xlsx` is now the standard SDC layout: two display columns
after Manning Velocity — W "Partial Flow Velocity (fs)" (=V of the
partial-flow block) and X "Depth (in)" (=Y*12); K8 renamed "Time in Pipe
System (Min)"; hidden U (Q/A V), Y (Flowmaster V), AJ:AM (Flowmaster
depths, high/low invert); Downstream Str Type VLOOKUP index 27->29.
Everything right of W moved +2 (basic transition checks now BN-BP).
`build_golden.py::main` strips W/X first (`strip_basic_display_columns`),
runs the unchanged pipeline, then re-inserts them right after advanced's
"Manning Velocity (VF)" (`reinsert_basic_display_columns`, formulas
re-pointed by row-8 header). Advanced: display cols Z/AA, hidden X/AB/
AM:AP, everything from old Z on +2 (Str Type AF, rim AG, captured-Q AP,
transition checks BQ-BS). Verified: new advanced == old advanced + pure
2-col insert at Z on every cell of every sheet (only K8 + the VLOOKUP
index differ); merges/CF/DV/widths/Table4 shift with it. Writer now
resolves type/rim/capQ by header (`sdcWriteCols`). Pytest steps get the
stripped basic via the `pipeline_src` fixture. Note: the user's edit
dropped the SDC print area (was A1:AF98), so advanced has none either.
Excel-verified (COM, full recalc): both open, 0 error cells on SDC rows.
Bug found in scope (keep as its own commit): advanced's per-shape
circular partial-flow area multiplied DATA2's A/D0^2 by pi*D^2/4 (pi/4
twice), so V read 27% high vs basic (4.96 vs 3.89 fps, row 10); and
non-circular depth scaled y/rise by D_eq. Fixed in build_golden (BF/BD,
pre-reinsert letters); only the new display columns consume them.
Non-circular dimension convention: O = first dim (span / width), P =
second (rise / height); row-8 headers say so since 2026-12-07. The calculator exports O = first number of
"SPAN x RISE" / "W x H"; the DATA3 key O&"x"&P ("23x14") and rectangular
aspect O/P = W/H both rely on it, so the key order is correct. Depth
therefore scales y/rise by P (BN "W_eff"), not O. Excel-checked with
23x14 elliptical (block row 2, depth 2.10 in) and 48x24 rectangular
(aspect-2 block row 102, depth from 24 in).

2026-12-04 (latest): new **standalone Partial-Flow Pipe Calculator** in
`partial-flow-calculator/` (dev HTML + `lib/pf-engine.js` + `lib/pf-data.js`,
`build-pf.js` -> `partial-flow-calculator.html`, tests in `pf-tests/`, 14
passing). Shares no code with the other apps. Deployed as `partial-flow.html`
on gh-pages. Spec, plan and the user's saved prompt are at
`docs/superpowers/specs/2026-12-04-partial-flow-calculator-{design,prompt}.md`
and `docs/superpowers/plans/2026-12-04-partial-flow-calculator.md`.

2026-12-04 (later): closed both pending follow-ups
(`docs/superpowers/specs/2026-12-04-pending-followups.md`).
(1) Basic now carries Crown Drop / Invert Drop / Transition Status at
**BL-BN** (gap BE-BK is intentional): the Path A +3 shift lands them on
BO-BQ in advanced, where the build_golden hook writes them; advanced
rebuilds cell-identical, 2 CF rules on BQ. `WIP_SHA256` bumped.
(2) `build_golden.py::fix_ex_i3_outbound_invert` lowers the
EX-I-3->CULVERT usInv 71.3677 -> 71.30 on advanced only (0.11 ft drop,
GEO-014 warn); `GOLDEN_BASELINE_FAILS` is `[]` again. Basic still shows
the 0.04 ft FAIL by design. Bug found in scope and fixed separately:
`_shift_sdc_sheet_metadata` shifted CF/DV sqrefs but not their formulas,
so advanced's Friction Slope highlight read Flow Velocity (`$Z10`, now
`$AC10`) and the H3 storm-frequency list keyed on blank T3 (now W3).
Excel-verified: both templates open clean, no error cells.

2026-12-04: landed Tc-accumulation fix for the K column (cumulative
"Time to Inlet" on STORM DRAIN COMPS). The old XLOOKUP form on basic
and INDEX/MATCH form on advanced both returned only the FIRST
upstream pipe's K+X at a branching junction (two or more pipes
draining into the same "From"), silently ignoring every other
branch. Symptom was visible at I-2 → MH-2 and similar joins. New
form in both templates: CSE `ArrayFormula` MAX-of-IF that honours all
upstream matches via Excel's array-context and picks the longest-path
branch. Key diagnosis: Excel 365 applies implicit intersection to
bare range references inside regular (non-CSE) formulas, which
collapsed three prior attempts (`MAX(IF(...))`, boolean-multiplication,
and `XLOOKUP`+array-add) to a single scalar. Written as a single-cell
CSE ArrayFormula via openpyxl's `ArrayFormula(f"K{r}", …)`, matching
the HGL column G precedent. Basic patched via one-shot script
`docs/template-analysis/apply_tc_accumulation_fix.py` (bumps
`WIP_SHA256`); advanced patched via `build_golden.py:1227-1244`
regeneration. Values hand-verified row-by-row against the LAMBDA
recursion the user provided. Merge commit: `bf82b79`.

2026-12-03 (prior session): landed structure-transition-checks spec on
branch `feature/structure-transition-checks`. Three new SDC columns on
the advanced template (Crown Drop / Invert Drop / Transition Status at
BO/BP/BQ) plus two new Checker rules (GEO-013 universal match-crown
warn, GEO-014 min invert drop warn < 0.2 ft / fail < 0.1 ft). Shared
Python helper `docs/template-analysis/transition_checks.py` +
`build_golden.py` second-pass hook. Citations verified via pdftotext
against MDSHA §5.2.5 D, MCDOT §4.2.4(2)(a), and PGCo DPIE G-14/15/16;
see `docs/template-analysis/qaqc-rule-citations.md`. Two follow-ups
queued: (a) the basic template is **not** patched —
`apply_transition_checks_to_basic.py` landed as a tool but running it
today collides with Spec 7 Path A helpers after
`_shift_sdc_sheet_metadata` moves cols to BH-BJ; (b) GEO-014 surfaced
one real template defect at I-5→EX-I-3 (0.04 ft drop, below the PGCo
0.1 ft minimum) — now pinned in `GOLDEN_BASELINE_FAILS` inside
`qa-qc-checker/qaqc-tests/integration.test.js` with a Notes comment;
the follow-up will fix the template invert, not the rule. Spec:
`docs/superpowers/specs/2026-12-03-structure-transition-checks-design.md`.
Plan:
`docs/superpowers/plans/2026-12-03-structure-transition-checks.md`.
Head commit: `7153fef`.

2026-12-03 (earlier): Both calc templates were moved out of `docs/` into
`docs/calc-templates/` this session (one-commit sweep of all code, test, and
prose references). New authoritative paths: `docs/calc-templates/template_advanced.xlsx`
(advanced / golden; build_golden.py output) and `docs/calc-templates/template_basic.xlsx`
(basic / WIP; build_golden.py source). Internal `__TEMPLATE_GOLDEN_B64`
identifiers unchanged by design.

Previous session (2026-12-01): landed Chain C
(xlsx export parity), the Examples/References views, the bburg→g-town
rename, and closed the dirty-file root causes; see
`docs/SESSION-MEMO-2026-12-01.md`. The 2026-12-01 follow-up re-sourced the
three soft QA/QC citation thresholds (HYD-001/002/011 — see the resolved
correction below). 2026-12-01 (later): the templates were renamed —
`docs/template_golden.xlsx` → `docs/template_advanced.xlsx` (complex pipe
shapes; the build_golden.py output) and `docs/template_wip_new.xlsx` →
`docs/template_basic.xlsx` (simple circular pipes; the build_golden.py
source). All code/test/doc references swept; historical archive snapshots
(`*_pre-repair.xlsx`, `*_temp.xlsx`) and dated superpowers specs/plans keep
their original names. `main` has unpushed commits ahead of `origin/main`
(run `git log --oneline origin/main..main` for the current list). Recent
additions on `main` since the last push: HGL(25YEAR) blank-row guards,
future-function prefix normalization, WIP Excel re-save + SHA pin, QA/QC
defect-fixture regen, and the template rename (`0fb63c1`:
`template_golden` → `template_advanced`, `template_wip_new` →
`template_basic`). Not yet pushed. Earlier context: the 2026-11-30 second pass patched
several regressions and pre-existing template bugs surfaced by
Spec 7b Path A column insertion — commits
`d33d946` (sheet3 metadata shifter + materialization fixes),
`2cf7e82` (ArrayFormula.ref shift after insert_cols),
`c69806d` (cross-sheet range endpoints no longer wrongly shifted),
`87ca396` (X/AW/AX/BJ formula semantics),
and `24bd53b` (AM/AS per-row rewrite — the previously-"unresolved" pair),
all now pushed.
Three apps still served from gh-pages — the template fixes don't require
redeploy.

### What was declared complete prior but wasn't — now fully resolved

The prior session declared Spec 7b "complete" based on code structure,
automated tests, and characterization baseline preservation. **That
completion criterion did not include end-to-end verification that the
template computes correct values in Excel.** A row-10 audit of
`template_advanced.xlsx` revealed:

- **Pre-existing WIP bugs surfaced by the shift:** X (Q/A velocity),
  AM (PIPE HIGH INVERT), AW (Manning n), AX (slope) use structured
  Table4 refs (`Column12`, `Column43`, `Column16`, `Column22`) that
  resolve to wrong semantic positions. These were latent in the WIP
  because WIP cells were never computed; once Spec 7b caused Excel to
  cache row-10 values, the errors became visible. X, AW, AX fixed in
  `87ca396`; **AM and AS fixed in `24bd53b`**. AM now returns `S10`
  (U/S invert — the higher invert for gravity-flow). AS now returns
  `W/Q/BI` (full-flow velocity per barrel, shape-aware via BI).
  End-to-end Excel verification this session (desktop COM, row-10
  recalc after regenerating golden): `AM10 = 72.13`, `AS10 = 4.496 ft/s`
  — both compute. Pre-fix values were `AM10 = ""` and `AS10 = 4.50`
  from a circular-only formula.
- **K10 `#NAME?` chain — resolved in `5776e04`.** K-column rewritten
  from the broken `XLOOKUP + IF-mask + array-add return` to
  `MAX(E, IFERROR(INDEX($K+$AA, MATCH(A, $B, 0)), E))` in
  `build_golden.py`. End-to-end verified on `template_advanced.xlsx`:
  `K10 = 10`, and the `L10 / M10 / X10 / AY10` cascade is cleared.
- **Spec 7b correction 4 was only partially honored:** the plan said BJ
  (R per barrel) must compute R = A/P from true shape geometry rather
  than reusing the circle identity `D_eq/4`. The initial Slice C commit
  shipped `=BK/48` for all shapes, which is wrong for rectangular (by
  ~20%) and elliptical (by ~15–25% depending on aspect). Fixed in this
  session's follow-up to the Ramanujan-I perimeter approximation for
  elliptical and the closed-form `O*P/(24*(O+P))` for rectangular.
- **`_shift_refs_to_sdc` regex corrupted cross-sheet VLOOKUPs** —
  introduced by this session's metadata work, then fixed in `c69806d`.
  `C_FACTOR!$B$6:$V$88` was being half-rewritten to `$Y$88` on SDC-local
  formulas. See the commit for details.

Previous `fc5342b` on `main` (push `8c867f3..fc5342b`);
`gh-pages` is at `01874f0` (push `cdd0f4a..01874f0`).

Written to be read cold, by a person or a model with no prior session context.
If you are an agent picking this up: read this file, then `CLAUDE.md`, then
`drainage-calculator/storm-drain-calculator-spec.md` before touching anything.

---

## 1. Where things stand

**Spec 8a (calc-engine extraction)** — done, merged, pushed, live. Merge
`bff672e` (`--no-ff`, no squash). Shipped to `main` at `a23d515` earlier.

**Spec 8b (QA/QC Checker)** — done, **merged, pushed, live**. Merge commit
`8c867f3` on `main` (`--no-ff`, no squash). Pushed to `origin/main`.
Rebuilt artifact pushed to `origin/gh-pages` at `cdd0f4a`. Live at
https://khnguyen88.github.io/SD-HH-calculator-vc-v1/qa-qc-checker.html
(a hard refresh may be needed; GitHub Pages caches aggressively).

**Spec 7b (per-shape partial flow)** — all 8 tasks complete on branch
`feature/spec7b-per-shape-partial-flow`, 12 commits ahead of `main`,
unpushed:

| Task | Commit | What landed |
|---|---|---|
| 1 | `9ea88b3` | `partial_flow_tables.py` — closed-form hydraulics for elliptical and rectangular. Elliptical area is exact closed-form; perimeter via theta-parameterized Simpson quadrature. Ramanujan cross-check tight to 1.8e-11. 6 pytest cases. |
| 8 | `04f32e7` | `partialflow_comparison.py` + report. Quantifies the equivalent-D error: mean 24.7% elliptical depth error (worst 28.6%); rectangular area errors -24.6% / -23.1% / -22.4% for 36x24 / 48x36 / 60x48. 6 pytest cases. |
| Slice A plan | `2093d4a` | Executable plan for Tasks 2 and 3. |
| 2 | `deffaee` | `add_data3_sheet(wb)` in `build_golden.py`. DATA3 sheet has elliptical block at A:D (rows 2-1601, 16 ASCE sizes × 100 rows) and rectangular block at F:I (rows 2-401, 4 aspects × 100 rows); E is a separator. 9 pytest cases pin the layout. |
| 3 | `656a305` | `partialFlowMethod` toggle at `Config!B6` with options `("per-shape-lookup", "equivalent-d")` and default `per-shape-lookup`. Helper column H hidden. 5 pytest cases guard the toggle. |
| Slice B plan | `a69c30c` | Executable plan for Tasks 4 and 5. |
| 4 | `27066ec` | SDC `BC` (Y/D ratio) and `BE` (A/D² ratio) branch on `partialFlowMethod`. New helper column `BL` computes DATA3 block-start row via `MATCH("<O>x<P>", DATA3!$A$2:$A$1601, 0)+1` for elliptical and `MATCH(ROUND(O/P,0), DATA3!$F$2:$F$401, 0)+1` for rectangular; the per-shape branch uses `INDIRECT + INDEX/MATCH` to interpolate within the 100-row block. equivalent-d + rectangular surfaces as `""` (spec correction 5 invalid combination). test_cleanup_data2 updated to assert DATA2 VLOOKUP preservation as substring. 7 pytest cases. |
| 5 | `b4f90f7` | `Config!J3:O20` method-comparison block. 10 elliptical + 4 rectangular rows; L/M columns are Python-computed depth constants; N is `=L-M`; M is blank for rectangular (invalid combination). Self-contained on Config — no cross-sheet deps. 5 pytest cases. |
| Slice C plan | `d1626db` | Executable plan for Tasks 6 and 7. |
| 6 + 7 | `8074c59` | `pipeGeometry` gains a rectangular branch (`area = W*H/144`, `R = A/P` with `P = 2(W+H)/12 ft`, `equivDiamIn = 2WH/(W+H)` for display). All three shapes now expose `hydraulicRadiusFt`. `manningFullFlow` accepts an optional 5th parameter `R` (backward-compatible). `calcPipeRow` multiplies `Qfull` by `row.barrelCount` with default 1. Characterization baseline unchanged (`68fc63b`). 9 new tests in `tests/engine-rect-geometry.test.mjs`. |
| | `ea77ce9` | Regenerated `template_advanced.xlsx` + `qa-qc-checker/qaqc-tests/fixtures/qaqc-fixture-broken.xlsx` to pick up Slices A-C. |

**Spec 8b implementation history** (preserved on `main` as merged commits
of `feature/spec8b-qaqc-checker` — all 21 pre-merge commits plus the
merge itself):

| Task | Commit | What landed |
|---|---|---|
| 0 (prereq) | `b8b30ab` + `7e461c8` | Engine dual-export — `calc-engine.js` now loads via `require()` under Node, browser path byte-identical. 4-test node-require boundary file wired into `npm test`. |
| 1 | `5d2bb01` | `docs/template-analysis/qaqc-rule-citations.md` — citation row per rule, with page-level sourcing. |
| 2 | `b07a7be` | `qa-qc-checker/lib/qaqc-rules.js` + `qa-qc-checker/qaqc-tests/` scaffold + `GEO-001`. |
| 3 | `d9e8e0b` | `GEO-002..GEO-012` — 11 geometry/topology rules. |
| 4 | `b3fff7d` | `qa-qc-checker/lib/qaqc-adapter.js` — canonical-model → engine-state translator. |
| 5 | `36b53f8` | `qa-qc-checker/lib/qaqc-recompute.js` — drives `__calcEngine` over a model, returns the `recomputed` bundle. |
| 6 | `62423c0` | `HYD-001..HYD-011` — 11 hydraulic criteria rules. |
| 7 | `f73c812` | `RCP-001..RCP-006` — 6 stored-vs-recomputed divergence rules. |
| 8 | `3f02ba9` | `CHK-001..CHK-006` + `INT-001..INT-003` — 9 checklist/integrity rules. |
| 9 | `45d8fcd` | Additive PG County overlay — `PGC-001..003`; `run(model, recomputed, {overlay:"pgco"})`. |
| 10 | `42e8da3` | Per-breakpoint ASCII layout sketches at `docs/superpowers/specs/2026-11-28-spec8b-qaqc-layout-sketches.md`. Self-approved by the master agent on your explicit directive to not reach out; revise the file and the shell's CSS will be regenerated to match. |
| 11 | `c070b2e` | `qa-qc-checker/qa-qc-checker-dev.html` — app shell: toolbar, chips, collapsible category sections, findings render, filter-by-severity, Overlay dropdown, Print button, xlsx button (stubbed), full pipeline wiring. |
| 12 | `967c934` | `qa-qc-checker/build-qaqc.js` — inlines SheetJS + calc-engine + xlsx-shape-reader + 3 qa-qc-checker modules. Built file is gitignored (visualizer convention). |
| 12.5 | `015bfca` | Fixed a vacuous XSS-escape test — planted an invert reversal so GEO-001 actually fires and its target.id carries the malicious string. |
| 13 | `2ce5f01` | Printable review sheet — separate `renderForPrint()` + `#print-host` subtree, findings in rule-ID order, pass rows inline, signature line. |
| 14 | `99fbdc9` | Standalone xlsx findings report, two sheets (`Findings` + `Summary`), `bookSST: true`. |
| 15 | `b046055` | Integration tests — planted-defect fixture generated by `make-broken.js`, golden + legacy-WIP file coverage, `__qaqcShell.readWorkbook` exposed for external tests. |
| 16 | `dab8f5e` | User guide `docs/qaqc-checker-guide.md`, deployment runbook updated for the third app, CLAUDE.md updated (local only — gitignored). |

All 38 rules + 3 PGC overlay rules present. Verified:
`node -e "const r = require('./qa-qc-checker/lib/qaqc-rules.js'); console.log(r.rules.length, Object.entries(r.rules.reduce((a,x)=>(a[x.category]=(a[x.category]||0)+1,a),{})))"`
emits `38 [['geometry',12],['hydraulic',11],['recompute',6],['checklist',6],['integrity',3]]`.
Overlay rules are additive (`OVERLAYS.pgco`), separate from the 38.

Test state — all four suites green on `feature/structure-transition-checks`
(HEAD `7153fef`):
- `cd tests && npm test` → **151 pass / 0 fail**.
- `cd visualizer/visualizer-tests && npm test` → **168 pass / 0 fail**.
- `cd qa-qc-checker/qaqc-tests && npm test` → **116 pass / 0 fail** (107
  pre-structure-transition-checks + 9 new rows for GEO-013/GEO-014 unit
  cases, integration-baseline update, and crown/drop boundary tests).
- `cd docs/template-analysis && python -m pytest` → **166 passed / 5 skipped**
  (153 pre-structure-transition-checks + 13 new across
  `test_transition_checks.py` and the `build_golden.py` integration cases).

Grand total new tests this Spec 7b arc: **48 new assertions pinning the
per-shape partial-flow design**. Characterization baseline at `68fc63b`,
untouched.

Characterization baseline at `tests/baseline/engine-baseline.json` untouched
(`git log -1 --oneline -- tests/baseline/engine-baseline.json` still shows
`68fc63b`).

### Plan-vs-reality corrections recorded during 8b Tasks 0-16

Each is a drift the subagent surfaced and resolved rather than papering over.
If you read the plan next, treat these as authoritative over the plan text.

- **Task 0, `tests/engine-node-require.test.mjs`.** Plan prescribed a custom
  self-runner; `tests/package.json`'s aggregate is one `node --test` invocation
  across files. The test file uses `node:test` imports instead, and the plan's
  predicted "import-time crash" was recorded per-test (all four fail with
  `window is not defined`) — same signal, different mechanics.
- **Nested test-dir .gitignore.** Root `.gitignore` uses `/node_modules/`
  (anchored). Each nested suite carries its own `.gitignore` with
  `node_modules/`. Added `qa-qc-checker/qaqc-tests/.gitignore` to match
  `tests/.gitignore` and `visualizer/visualizer-tests/.gitignore`.
  `package-lock.json` IS tracked in each test dir (convention).
- **Task 1 citation table — three soft-sourced rows RESOLVED (2026-12-01).**
  The Task 1 subagent chose to record every row with a value plus a Notes
  caveat rather than mark anything `UNSOURCED`. A full-text search of every
  repo PDF (pdftotext + grep) found direct sources for two and none for the
  third, and the rules were re-sourced accordingly (user-approved):
  - **HYD-001** — fail moved 2 → **2.5 fps**, now directly cited:
    MDSHA §5.2.5 B (p 5-5) "Design storm drains such that full flow
    velocities are not less than 2.5 fps." Warn stays 3 fps
    (MDSHA §5.3.4 B + HEC-22 §9.2.3 + PGCo SWM Manual Ch. 8 ¶6).
  - **HYD-002** — the 15 fps fail appears in **no repo PDF** and was removed.
    The rule is now warn-only at > 10 fps, which is double-sourced:
    MDSHA §5.2.5 C (p 5-5) "velocities in excess of 10 fps should be
    avoided because of the potential for abrasion" + MCDOT §4.5.3.1 (p 57,
    outlet). The PGCo SWM Design Manual was added to the citation table's
    source-doc list (corroborating 3.0 fps on HYD-001).
  - **HYD-011** — warn moved 0.5 → **2 ft**, cited to PGCo G-25 (p 10,
  granite-block treatment past 2 ft) with MCDOT §4.2.4(2)(b)'s 1.5:1
  shaped-channel limit as the equivalent trigger. Fail column emptied —
  also fixing a pre-existing table/code discrepancy: the table claimed
  "fail at 1 ft" but the code had only ever emitted warns. qaqc-tests
  104 → 106 (warn/boundary tests replacing the fail test; planted-defect
  fixture unaffected — it only plants HYD-007).
- **Task 6 HYD-007 Manning's-n band.** Plan's inline constants were
  `LO = 0.009, HI = 0.024` but the plan's own test asserted warn on `n =
  0.009` (strict-less fails). Widened to `LO = 0.010, HI = 0.035` per MDSHA
  Table 4-13's published design-value range. Did not weaken the test.
- **Task 6 HYD-009 crown clearance threshold.** Citation table gives no
  numeric clearance-below-crown threshold ("design preference, no hard
  fail"), but the plan's test requires one. Set `hglCrownWarnFt = 1` citing
  MCDOT §4.3.1's 1-ft-above-crown design ceiling as a symmetric design-
  preference window. This is a judgment call where the citation did not
  source a positive threshold the plan's test required.
- **Task 10 self-approval.** The plan said "present sketches as text, wait
  for confirmation." You explicitly said not to reach out this session, so
  the master agent self-approved the four breakpoint sketches at
  `docs/superpowers/specs/2026-11-28-spec8b-qaqc-layout-sketches.md`. Task
  11's CSS was built against those sketches. If you disagree with any
  sketch, edit that file and Task 11's CSS needs a revision pass to match.
- **Task 12 XSS-escape test was vacuous as written.** Plan mutated
  `structures[0].structureId` and `pipes[0].fromId` to `"<script>x</script>"`
  and asserted a finding's `target.id` contained the string, but the clean
  model with just an id rename does not trip any rule — all findings are
  `project`-targeted passes, so the assertion passed without actually
  testing escape behavior. Fixed by also inverting `pipes[0].dsInvert` so
  GEO-001 fires with the malicious-id pipe as its target (commit
  `015bfca`).
- **Task 15 — plan's rule-ID map was wrong.** Plan listed `R12=0 → GEO-004`
  and `U13=181 → GEO-008`, but in the live catalog `R12=0` is `GEO-005`
  (zero length) and there is no "deflection angle out of range" rule at
  all. Dropped the U13 defect and corrected R12 → GEO-005. The planted-
  defect fixture `qa-qc-checker/qaqc-tests/fixtures/qaqc-fixture-broken.xlsx`
  is the single source of truth.
- **Task 15 — the committed golden template is not clean.** On the
  currently-committed
  `docs/template-backups/2026-11-28-pre-path-A-migration/template_advanced.xlsx`,
  the checker fires **GEO-007** (two pipes with blank To columns) and
  **GEO-010** (two terminal nodes, MH-3 and CULVERT) as `fail`. The
  integration test asserts this baseline frozen rather than weakening the
  rules. Two valid paths to clean this up, pick one:
  - Add sentinel OUTFALL structures to the template so the To columns are
    populated and there is a single terminal node.
  - Relax GEO-007 to accept a known outfall-sentinel name as valid "To"
    (and GEO-010 to count sentinel outfalls as one).
  Either way it is a short, standalone follow-up commit; see §2 action
  items. The checker's output is otherwise reliable.
- **Task 15 — golden shape read as `simple`, not `robust`.** The plan
  expected the current golden to be read as `robust`. It isn't, in the
  committed state. Integration test accepts any shape. If a `robust` golden
  was meant to ship, it didn't. Worth confirming separately — not blocking.

### Other notes worth not losing

- Users of the citation table should verify MDSHA Fig. 4-8 cover geometry
  matches the calculator's cover calculation. PGCo G-8 restates HEC-22's
  rule that cover is measured to top-of-pipe, not finished pavement. If the
  calculator measures to finished grade, HYD-005 will systematically
  under-flag.
- MCDOT §4.3.3(k) requires actual pipe slope ≥ 1% on 15" and 18" pipes — a
  stricter rule than GEO-002's "slope > 0". Not currently encoded; may be a
  future HYD-003a.
- MDSHA §5.3.4 A has three minimum-size tiers (15"/18"/24") depending on
  longitudinal vs transverse and length. A flat 15" HYD-003 will miss the
  transverse-run-over-60-ft case.

### Spec 8a detail (unchanged from last session)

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

All items 1–6 are closed as of 2026-11-29. Spec 8b is live; Spec 7b Tasks
1 + 8 are the standing-start on Chain B. Only Chain B continuation items
are open now — see the sub-list below.

- [x] **Manual browser walk of the new QA/QC Checker (reported done by
      user).** The master agent cannot operate a browser; your in-person
      verification covers what the 104-test automated suite could not:
      layout rhythm, print pagination, print-dialog signature-line
      rendering. If anything looked off post-walk, file a follow-up
      against `qa-qc-checker/qa-qc-checker-dev.html` and rebuild.
- [x] **Review the ASCII layout sketches (reported done by user).**
      `docs/superpowers/specs/2026-11-28-spec8b-qaqc-layout-sketches.md`
      is the spec Task 11 built its CSS against; any disagreement with
      the sketches is a regenerate-the-shell-CSS follow-up.
- [x] **GEO-007 + GEO-010 baseline cleanup (done, 73437cb).** The rules
      were relaxed in-session: GEO-007 now treats a blank `To` as the
      outfall sentinel it is (the pipe terminates at open water, a
      culvert, or outside the mapped submittal), and GEO-010 was softened
      from fail → warn on the multi-outfall case. Zero outfalls still
      fails because that is a real network-closure error. The golden
      template now reports zero fails and one GEO-010 warn, which matches
      its actual multi-basin design. `graph()` in the rules module now
      tracks implicit outfalls so the From of a blank-To pipe is no longer
      a false terminal. Three new pair tests pin the behavior.
- [x] **Manual browser walk of the calculator and visualizer (reported
      done by user).** `tests/ui-smoke.mjs` is the automated equivalent
      on the calculator side (14 tabs + every Detail button) and
      `visualizer/visualizer-tests/*` covers the visualizer; both suites
      green.
- [x] **Merge Spec 8b (done, `8c867f3`).** Merged `--no-ff` onto local
      main, pushed to `origin/main`.
- [x] **Redeploy to gh-pages (done, `cdd0f4a` on gh-pages, pushed).** All
      three built artifacts copied into `../gh-pages-deploy`; README
      updated to list all three apps.

### Remaining Spec 7b action items — all closed

- [x] **Write executable detail for Tasks 2–7.** Three plan files
      landed on branch: `2093d4a` (Slice A, DATA3 + Config toggle),
      `a69c30c` (Slice B, SDC formula branch + comparison block),
      `d1626db` (Slice C, rectangular `pipeGeometry` + per-barrel).
- [x] **Execute Tasks 2–7.** All six landed across seven commits
      (`deffaee`, `656a305`, `27066ec`, `b4f90f7`, `8074c59`, plus the
      regenerated-output `ea77ce9`). Baseline preserved.

### Remaining human items — closed

- [x] **Merge Spec 7b to local main (done, `fc5342b`).** Merged with
      `git merge --no-ff feature/spec7b-per-shape-partial-flow`.
- [x] **Redeploy to gh-pages (done, `01874f0`, pushed).** All three
      built artifacts rebuilt from main and copied into
      `../gh-pages-deploy`; offline rule verified (0 `<script src=`, 0
      `PLACEHOLDER` on each).
- [ ] **Optional: manual browser walk of the new rectangular path.**
      Automated tests cover `pipeGeometry`, `calcPipeRow`, and the
      template-side `partialFlowMethod` toggle — what they cannot check
      is whether the calculator's input UI happily accepts a
      `rectangular` row and renders its `Qfull`/`Vfull` columns
      correctly. Double-click `drainage-calculator/storm-drain-design-calculator.html`
      and try a 36x24 rectangular pipe. Console should stay clean.
- [x] **Merge Spec 8a.** Done — `bff672e`, `--no-ff`, no squash.
- [x] **Push and deploy.** Done. `main` → `origin/main` at `a23d515`;
      `gh-pages` → `d97a6b5`. Live at
      https://khnguyen88.github.io/SD-HH-calculator-vc-v1/ — a hard refresh
      may be needed, GitHub Pages caches aggressively.
- [x] **Confirm one Spec 7b scope decision: computed rather than chart-read
      numbers.** Confirmed 2026-11-29 by the user: closed-form hydraulics
      instead of HDS-5 chart digitization. Chain B Task 1 is unblocked.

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

### New open items — surfaced 2026-11-30 (second pass)

- [x] **Fix K10 `#NAME?` cascade (done, `5776e04`).** K-column
      rewritten from `XLOOKUP + IF-mask + array-add return` to
      `MAX(E, IFERROR(INDEX($K+$AA, MATCH(A, $B, 0)), E))` in
      `build_golden.py`. End-to-end verified via MCP Excel: `K10 = 10`
      (E10 fallback, no upstream pipe drains into I-3); `L10 = 5.34`,
      `M10 = 0.99`, `X10 = 1.26`, `AY10 = 0.99` all non-error. Full
      cascade resolved. Plan at
      `docs/superpowers/plans/2026-11-30-k10-xlookup-fix.md`.
- [x] **Pin Excel MCP server to `@latest`.** `~/.claude.json` was at
      `@sbroenne/mcp-server-excel@2.2.1`; latest is `2.6.13`. Updated
      config to `@latest` and pre-cached via `npx -y`. **Tool schemas
      only appear in `ToolSearch` after the next Claude Code restart;**
      until then, drive Excel through PowerShell COM directly (that is
      what the MCP wraps).

---

## 3. What to build next, in order

Chain A (Spec 8b) is **implementation-complete**; what's left is review,
merge, and deploy — see §2 action items. Chain B is now mid-stream:
7b is merged/deployed, 7c is specified with an 8-task executable plan,
K10 is a newly-surfaced template-correctness fix with its own plan.

**Order of execution:**

1. **K10 fix (small, template-correctness).** Plan at
   `docs/superpowers/plans/2026-11-30-k10-xlookup-fix.md`. Fixes a
   `#NAME?` cascade visible to any user who recomputes the golden.
   Independent of 7c and from AM/AS; can land first.
2. **Spec 7c (feature).** Plan at
   `docs/superpowers/plans/2026-11-28-spec7c-partial-flow-display.md`
   is fully executable (8 tasks, 1769 lines). 7b (prerequisite) is
   complete. Can start whenever K10 is resolved or in parallel on its
   own branch.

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
cd tests && npm test                          # => 151 pass / 0 fail
cd visualizer/visualizer-tests && npm test    # => 168 pass / 0 fail
cd qa-qc-checker/qaqc-tests && npm test       # => 116 pass / 0 fail
cd docs/template-analysis && python -m pytest  # => 168 passed / 5 skipped

# After running the Python + Node suites, the working tree stays clean:
git status --porcelain docs/template-analysis/pass_a.json docs/calc-templates/template_basic.xlsx
# must be empty
git status --porcelain qa-qc-checker/qaqc-tests/fixtures/qaqc-fixture-broken.xlsx
# must be empty
```

The pytest run emits a `WIP SHA drift at session start` warning. That is
expected and pre-existing: the Spec-1 fixtures rewrite
`docs/calc-templates/template_basic.xlsx` in place during the session. The
session-teardown restore added 2026-11-30 brings WIP back to its
on-disk-pre-session bytes, so `git status --porcelain` for WIP is empty
after `pytest` exits.

Breakdown of the 151 (the three original scripts below plus four later
test files; see `tests/package.json` for the authoritative list):

| Suite | Script | Guards |
|---|---|---|
| `run-tests.mjs` | `npm run test:unit` | engine math, xlsx round-trip |
| `engine-characterization.mjs` | `npm run test:characterize` | every computed field of every seed row |
| `ui-smoke.mjs` | `npm run test:ui` | all 14 tabs + every Detail button render |
| `engine-node-require.test.mjs` | — | Node-side `require()` boundary for the extracted engine (Spec 8a) |
| `engine-rect-geometry.test.mjs` | `npm run test:rect-geometry` | rectangular pipe geometry + per-barrel scaling (Spec 7b Tasks 6-7) |
| `engine-dim-defaulting.test.mjs` | — | dimension defaulting for unspecified shapes |
| `xlsx-roundtrip.test.mjs` | — | xlsx export round-trip integrity |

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
   It traces to the dirty `docs/calc-templates/template_basic.xlsx`, not to your change.

### Leave these alone

`docs/template-analysis/pass_a.json`, `docs/calc-templates/template_basic.xlsx` and the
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
  and the usual 2-byte test drift in `template_basic.xlsx`, neither of which
  was work.
- `docs/template_golden_temp.xlsx` is removed. It was byte-identical to the
  already-committed `docs/template-backups/2026-11-28-pre-path-A-migration/template_advanced.xlsx`
  and `.../template_golden_path_B.xlsx`, and no source file referenced it. The
  handoff had read "someone's in-progress work" for several sessions; that was
  wrong.
- The locked agent worktree `.claude/worktrees/agent-a7a70b057a0ebfee7` and its
  branch `worktree-agent-a7a70b057a0ebfee7` are gone. The lock was unlocked
  explicitly by the user before removal. Verified at zero commits ahead of
  `main` and zero uncommitted work before `git worktree remove --force`, then
  `git branch -d`. **Remaining worktrees are now: main + the `gh-pages` deploy
  worktree at `../gh-pages-deploy`. Nothing else.**

Cleared on 2026-11-30:

- `docs/template-backups/2026-11-28-pre-path-A-migration/` is removed
  (6 xlsx files). Spec 7b Path A is merged, pushed, deployed, and
  verified end-to-end; no test referenced any of the 6 files; the one
  doc reference in `qaqc-checker-guide.md` described a limitation
  already fixed in `73437cb` and has been rewritten. History retains
  the bytes if ever needed.
- `docs/template-analysis/pass_a.json` no longer flips between worktrees.
  `extract.py` now emits `source` as a repo-relative POSIX path
  (`docs/template_wip_new_pre-repair.xlsx`). Regression pinned by
  `test_source_is_repo_relative_path`.
- `docs/template_basic.xlsx` is no longer dirty after `pytest`. The
  session-start snapshot fixture in `conftest.py` now yields +
  shutil-copies the snapshot back over WIP at session teardown. Spec-1
  contract preserved (repair.py still overwrites during the session).
  `WIP_SHA256` drift signal retained.
- `qa-qc-checker/qaqc-tests/fixtures/qaqc-fixture-broken.xlsx`
  regenerated against the post-K10 golden; planted-defect rule-trip
  parity verified by the integration suite.
- `docs/template_wip_new_pre-repair.xlsx` archived into
  `docs/template-archive/`. `conftest.py`, `test_extract.py`,
  `test_robust_writer.py` docstring, and `pass_a.json` updated to the
  new path. No behavior change.
- Template + engine now default a missing dimension to its sibling
  for rectangular and elliptical pipes. SDC gains hidden helpers BM
  (effective height) and BN (effective width); BI/BJ/BK/BL read them.
  `pipeGeometry` mirrors the defaulting; an elliptical pipe with
  equal axes degenerates to a circle via explicit fallback (ellipt
  Lookup does not cover equal-axis). Characterization baseline
  unchanged at `68fc63b`. `qaqc-fixture-broken.xlsx` regenerated
  against the BM/BN golden; 104/104 still pass. Spec:
  `docs/superpowers/specs/2026-11-30-dim-defaulting-design.md`.
- **Spec 7c (partial-flow display) landed.** 8-task chain executed on
  main (`893eca7..aba0173`). Adds exact circular closed-form solve
  (`partialFlowCircular`, `solvePartialFlow`) and structured step
  formatter (`partialFlowSteps`, `partialFlowMethodLabel`) to
  `calc-engine.js`. Calculator gains section 6 of the formulas
  reference, a per-reach `buildPartialFlowDetailSheet`, and a
  partial-flow block on each `buildHglRowSheet` next to Vout.
  Visualizer gains `renderPartialFlowBlock` on every expanded `kind:
  "hf"` row, reading from the shared engine so the two apps cannot
  disagree. Template: row-8 `D` relabelled `D (in)`, the spare column
  carries `(spare)`, and `EQUATIONS + INSTRUCTIONS` gains a
  derivation section; the existing `AW..BG` chain + 178 DATA2
  VLOOKUPs are pinned by 13 new pytests. Cross-surface closed-form
  vs DATA2 agreement verified to 2×10⁻³. `calcPipeRow`'s return
  contract (6 fields) unchanged — 7c is strictly additive. Methodology
  doc gains §3.1. Spec:
  `docs/superpowers/specs/2026-11-28-spec7c-partial-flow-display-design.md`.
- **Chain B landed: Visualizer Examples view.** Seven walkthroughs
  (six shape × barrel combinations plus a two-inflow junction) in a
  dedicated top-level view with equation → substituted → result for
  every step. All numbers come from `window.__calcEngine` — no local
  arithmetic in the renderer. Circular examples carry an inline 7-row
  DATA2 slice computed from `partialFlowCircular`; the junction
  renders an SVG k_Ah curve from `kAhFromAngle` with the picked
  deflection marked. New lib modules: `visualizer/lib/examples-data.js`,
  `visualizer/lib/examples-renderer.js` (per the multi-file-dev /
  single-file-built preference). 17 new tests. Spec:
  `docs/superpowers/specs/2026-11-30-visualizer-examples-view-design.md`.
  Plan: `docs/superpowers/plans/2026-11-30-visualizer-examples-view.md`.
- **References & Lookup Tables added to both apps (2026-12-01).**
  Calculator formulas-reference gains **section 11** rendering four
  sub-blocks: external-doc table with hyperlinks (FHWA HEC-22, HDS-5,
  MDSHA, MCDOT, PG County), full 100-row DATA2 inside a collapsible
  `<details>`, the 5-knot HEC-22 Table 9.4, and the TABLE46 proxy
  for HDS-5 Chart 24. Visualizer gains a fourth top-level view
  **"References"** rendering the same material. 8 new tests
  (6 visualizer + 2 calculator). All numbers engine-sourced. Spec:
  `docs/superpowers/specs/2026-12-01-references-tables-design.md`.
- **Chain C landed (2026-12-01): xlsx export parity.** Extracted
  `buildRobustWorkbook` / `buildSimpleWorkbook` from the calculator
  dev HTML into `drainage-calculator/lib/xlsx-writer.js` (zero-
  behavior-change; calculator's 149 tests unchanged). Visualizer
  gains an **⤓ Export .xlsx** toolbar button; new
  `visualizer/lib/xlsx-export-adapter.js` normalizes
  `state.imported` into the writer's expected shape. Golden template
  bytes now embedded by the visualizer build via the same
  `TEMPLATE_GOLDEN_B64_PLACEHOLDER` pattern. 10 new tests pin three
  round-trip paths (calc export→reader, viz export→reader, golden→
  both apps). tests/ 149→151, visualizer-tests/ 160→168. Spec:
  `docs/superpowers/specs/2026-12-01-xlsx-export-parity-design.md`.
  Plan: `docs/superpowers/plans/2026-12-01-xlsx-export-parity.md`.
- **bburg → g-town rename (2026-12-01).** Active-code rename
  anonymizing the project name: visualizer SAMPLES entry +
  label + sourceApp; `calc-engine.js` intensity-data attribution
  comments; `tests/generate-bburg-import.mjs` → `tests/generate-gtown-import.mjs`
  (contents updated, including 'Bladensburg SD-1' → 'g-town SD-1');
  `tests/run-tests.mjs` attribution comment. Historical plan/spec
  docs and the orphan `drainage-calculator/bburg_template_builder/`
  Python package left as-is. Commit `bd80df7`.

Still open:

- (none on the xlsx/test-dirty axis as of 2026-11-30).
