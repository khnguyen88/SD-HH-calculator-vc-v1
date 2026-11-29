# Consolidated Backlog — as of 2026-11-28

Supersedes `2026-11-26-outstanding-todos.md` for status purposes. That note stays for its detailed
DATA2 analysis and junction-loss verification procedure, which are still the best write-ups of
those topics.

Assembled by scanning every file in `docs/superpowers/specs/` and `docs/superpowers/plans/` plus
the prior TODO note.

**Note on stale checkboxes:** the unchecked `- [ ]` items in the September plans
(`2026-09-09-inlet-spacing-calculator.md`, `2026-09-09-spec-update-docs-and-pages-deploy.md`, and
others) are artifacts of plans that were never checked off as they were executed. That work
shipped — inlet spacing, the docs set, and the gh-pages deploy are all live. Do not treat those
boxes as outstanding work.

---

## 1. Designed and ready to execute

| Spec | Scope | Blocker |
|---|---|---|
| **7b** | Per-shape partial-flow lookups + rectangular JS calc | none — plan written |
| ~~**8a-pre**~~ | ~~Repair the red calculator test suite~~ | **DONE 2026-11-28** — 98 pass / 0 fail on `feature/spec8a-pre-test-repair` |
| **8a** | Extract calc engine to shared module | 8a-pre |
| **8b** | QA/QC Checker app | 8a |
| **7c** | Partial-flow equation + process display | 7b |

All five have written plans in `docs/superpowers/plans/`.

Recommended order: ~~8a-pre~~ → **8a → 8b**, with **7b → 7c** independently. 8a/8b is the
higher-value track because it converts manual verification debt (items 2.3 and 2.4 below) into
automated checks.

**8a-pre is done.** It was discovered during plan-writing that `tests/run-tests.mjs` was red on
`main` — 27 of 115 failing, every one a stale test from the legacy-writer removal (`0be534a`) or
Spec 6's HGL-method drop (`898504d`). 8a's whole acceptance criterion is "existing suites hold
steady," which means nothing against a red baseline. 8a-pre landed on **98 pass / 0 fail**, and that
is the figure 8a, 8b, and 7c all hold against.

It also found three production bugs that no suite had caught, all now fixed on the branch:
`readSimpleWorkbook` referenced an undefined `cols` object and crashed every golden-layout xlsx
import (introduced by Spec 7's `1d78629`); both writers exported the golden's own 13 sample pipe
rows and 9 sample drainage rows as phantom project data; and pipe slope imported as `0` because the
golden derives it with a formula. The lesson for the remaining specs: the visualizer's xlsx tests
build synthetic workbooks keyed off human-readable headers, so they take the named-header path and
never exercise the golden-layout reader. That path had no coverage at all until #102 was repointed.

**Open decision inside 7b:** digitize HDS-5 Chart 24 into CSVs, or use closed-form elliptical
hydraulics (Ramanujan perimeter + numerical partial-area integration). The spec recommends
closed-form — fewer steps, no chart-reading error, and rectangular is closed-form by construction
anyway.

---

## 2. Human-verification debt

Requires a person in Excel; cannot be automated with today's tooling. Items 2.3 and 2.4 become
automatable once Spec 8b ships.

1. **Spec 2 §8 steps 1–5 in Excel 365** — open golden with no repair prompt; flip
   `junctionAngleRule`, `hglCrownCeilingRule`, `hglMethod` and confirm the expected cells respond;
   populate a 3-pipe sample and confirm every sheet computes.
2. **HGL on-open populate** — confirm `HGL` columns G/K/M fill on a fresh open with no manual
   recompute. `iterate=True` is set on both WIP and golden (commit `113b750`); this confirms the fix.
3. **HGL reference-value regression** — compare `template_wip_new.xlsx` HGL row-by-row against
   `docs/template-analysis/hgl-reference-values.md`. Expected identical.
4. **Junction-loss controlling-angle** — verify against MDSHA Drainage Manual Ch. 5 p. 5-26
   Fig 5-8 and PG SWM Ch. 8 Appendix 8-15. Should reproduce MDSHA's numbers under `smaller-loss`
   and PG's under `larger-loss`. Full procedure in the 2026-11-26 note §2.

---

## 3. Code and test debt

1. **§C.4 — round-trip never re-imports.** `importExcel` is not on `window.__sdc`, so tests read
   the export back and compare to live state but never wipe state and re-import. Needs the hidden
   file input's change path driven under jsdom. Spec 8a reduces but does not close this.
2. **§C.5 — OOXML `level`-attribute check missing.** `task-40-02` covers "no `t='str'` without a
   formula" but not the second required check. Requires unzipping sheet XML.
3. **Coverage lost to Spec 8a-pre — 17 deleted tests.** New debt, created deliberately. Each
   deleted test asserted behavior the product no longer has (a removed export schema, or Spec 6's
   dropped crown-pin HGL method), so none could be repaired. The alternative — re-adding the legacy
   export sheets so the old assertions could pass — would have been a far larger and genuinely
   risky production change made solely for the benefit of tests.

   Two of the deletions matter more than the rest and have a named replacement:

   | Deleted | What it guarded | Replacement |
   |---|---|---|
   | #76 | exported HGL elevation vs live computed | Spec 8a's characterization baseline |
   | #96 | exported Upstream EGL vs live computed | Spec 8a's characterization baseline |

   Those two values are no longer written to any sheet — the golden template derives HGL with Excel
   formulas, which SheetJS does not evaluate. The characterization baseline covers strictly more
   surface than they did, but **until Spec 8a ships, no test compares a computed HGL or EGL value
   against a recorded expectation.** That is the open window. Do not let 8a slip without it.

   The surviving strong guard is #102, the visualizer-payload drift check, which drives a full
   export → import → compare cycle through `computeStructureCalc` and `calcPipeRow`. 8a-pre requires
   it to pass before any deletion is committed.

   **Resolved 2026-11-28, but narrower than the spec promised.** 8a-pre shipped; the suite is
   98 pass / 0 fail. The spec assumed #102 only needed its writer call swapped. In fact the golden
   format cannot carry 13 of the fields it originally compared, so #102 now excludes them, each for
   a named structural reason listed in a comment above the test. What it still proves is that every
   *input* round-trips. It proves nothing about computed output.

   **Consequence: no test currently compares a computed HGL or EGL value against a recorded
   expectation.** Spec 8a's characterization baseline is the only planned guard. That is now a
   single point of failure, not a redundant one.

4. **K-column XLOOKUP single-match at junctions.** Design Tc may understate the controlling inflow
   at structures with 2+ inflows, overstating `i` and `Q`. Currently mitigated by a disclosure note
   on `EQUATIONS + INSTRUCTIONS`. `FILTER+MAX` trips Excel's static circular-reference detector;
   the documented future direction is a non-array `LET`+`LAMBDA` recursive evaluation. Not urgent.

5. **Visualizer xlsx adapter discards pipe shape.** `visualizer/storm-drain-visualizer-dev.html`
   ~963 sets `shape: normShape` where `normShape = normalizeShape("circular")` — hardcoded, so the
   reader's `shape`/`width`/`barrelCount` are thrown away on every xlsx import. The adapter comment
   still claims "Simple/Robust templates encode circular pipes only", which was true before Spec 7
   and is false now. Latent only because the drift fixture is all-circular. Unfinished Spec 7 work;
   found during 8a-pre and left alone to keep that spec test-only.

6. **Captured-Q is written under an invert header.** The calculator's writers put captured flow in
   `STORM DRAIN COMPS` column `AN`, which the golden labels `PIPE LOW INVERT ELEVATION` and ships
   with a real invert value (`68.31`). Writer and reader agree, so the round-trip works — but
   exported files show a flow value under an invert header, which will confuse any human reviewer
   and any future QA/QC rule keyed off that column. Relevant to Spec 8b.

---

## 4. Hygiene

1. **DATA2 cleanup** — blocks `D`, `E–H`, and `J–L` have zero references. `A–C` is the live
   partial-flow table (178 VLOOKUPs). Deleting the unreferenced blocks is safe and purely cosmetic;
   the VLOOKUP range `DATA2!$A$2:$D$101` stays valid — column `D` is inside the range but is empty
   and is never a return index, so clearing it changes nothing. Note this interacts with Spec 7b,
   which adds a `DATA3` sheet — do the cleanup in the same pass.

   Also interacts with Spec 7c, whose guard tests assert **at least 178 DATA2 references**. The
   cleanup touches unreferenced *columns*, not the 178 VLOOKUPs that point at `A–C`, so it should
   not trip those tests. If it does, the cleanup removed more than intended.
2. **Manning constant differs between the template and the apps.** `STORM DRAIN COMPS` column
   `BB` (the partial-flow parameter) uses **`1.49`**; `manningFullFlow` in both JS apps uses
   **`1.486`**. The resulting shift in `y/d₀` is well under DATA2's own `0.01` grid, so nothing is
   currently wrong — but the two surfaces are not literally the same equation.

   Deliberately *not* reconciled, and Spec 7c's plan says so explicitly. Changing the template's
   constant rewrites 89 formulas and moves stored results in every existing project file; changing
   the apps' puts the partial-flow solve out of step with the full-flow calc next to it. 7c
   documents the discrepancy on `EQUATIONS + INSTRUCTIONS` instead. Revisit only as a deliberate
   template-wide change with its own decision.

3. **Doc corrections**
   - `docs/template-analysis/01-storm-drain-comps.md` labels column `R` as "Manning's n". The
     actual row-8 header is `Angle Out of Pipe (Deg) - Whole #`; column `S` is Manning's n. The
     `AD`/`AN` controlling-angle formulas confirm `R` is an angle column.
   - `docs/template-analysis/05-c-factor.md` / Spec 1 U7 claimed `C_FACTOR` column `I` held a
     Table 3-3 Tc lookup. Column `I` is "C-Soil Group Impervious Area"; Spec 2 Edit 5 put the Tc
     lookup on column `W`.
3. **`.gitignore`** — add `~$*.xlsx` so Excel lock files cannot be staged accidentally.
4. **`pass_a.json` policy** — Spec 1's Pass A extraction is committed as a reference artifact but
   test runs regenerate it, so it churns. Either gitignore and regenerate on demand, or accept it.
   Currently showing as modified.
5. **WIP SHA pin drift** — `conftest.py`'s `WIP_SHA256` re-pins after every session that touches
   the `repaired_wb` fixture, because Spec 1's contract has `repair.py` mutate WIP in place.
   Options: accept the noise, write to a tmp path (breaks the Spec-1 contract `test_repair.py`
   verifies), or drop the pin and rely on semantic control tests.

---

## 5. Working-tree and repo state

- **Uncommitted:** `M docs/template-analysis/pass_a.json`, `?? docs/template_golden_temp.xlsx`
- **Stale feature worktrees** still registered, all representing shipped work:
  - `.worktrees/hgl-egl-visualizer` → `feature/hgl-egl-visualizer`
  - `.worktrees/inlet-spacing` → `feature/inlet-spacing`
  - `.worktrees/spec3-three-shape` → `feature/spec4-5-legacy-and-viz-tests`

  Harmless but they clutter `git worktree list`. Removal is a user decision, not an automatic
  cleanup.
- **Permanent gh-pages worktree:** `C:/_AAA/WS_HH/gh-pages-deploy`. Do not recreate or remove.
  Layout is flat: `index.html` (calculator), `visualizer.html`, `README.md`. Spec 8b adds
  `qa-qc-checker.html`.

---

## 6. Deferred by explicit decision

Recorded so they are not rediscovered as gaps.

- **Per-jurisdiction attribution on QA/QC findings** ("fails MDSHA, passes PGCo") — Spec 8b v2.
- **Multi-file batch mode** for the QA/QC checker — Spec 8b v2; a UI loop over the same engine.
- **Runtime-editable QA/QC thresholds** — rejected; thresholds stay baked in with one source of truth.
- **In-app golden-file regression mode** — rejected; regression belongs in pytest where CI runs it.
- **Pure-function engine refactor** (threading `state` as a parameter) — Spec 8a option B,
  rejected as too large; the singleton plus `setState` is the chosen shape.
- **Visualizer de-duplication onto the shared engine** — possible Spec 8d; excluded from 8a so its
  zero-behavior-change acceptance stays verifiable.
- **BMP / rating-curve and inlet-spacing QA rules** — out of Spec 8b's catalog.
- **Non-standard elliptical sizes** outside HDS-5 Chart 24 — fall back to equivalent-D with a
  disclosure toast (Spec 7b).
- **Supercritical flow** — storm drain reaches assumed subcritical.
