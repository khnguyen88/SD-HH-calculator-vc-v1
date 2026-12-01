# Session memo — 2026-11-30 / 2026-12-01

Written cold at session close. Everything landed on `main` (pushed)
and `gh-pages` (deployed). Pick this up by reading `HANDOFF.md` first,
then this memo for the short version.

## What shipped this session

Six independent changes landed on `main`, in order:

| # | Range | What |
|---|---|---|
| 1 | `f1dcfdf..5b4170f` | **xlsx housekeeping + K10 fix.** Pruned the pre-Path-A backup dir, closed the dirty-file root causes (pass_a.json abs-path, WIP teardown restore, qaqc fixture regen), fixed the K10 `#NAME?` cascade on the template with an `INDEX/MATCH` rewrite, rebuilt calculator. |
| 2 | `5b4170f..b16ee06` | **Dim-defaulting + Spec 7c partial-flow display.** Rectangular/elliptical pipes with a single dim auto-default to the sibling dim (BM/BN helpers on SDC + `pipeGeometry` fallback). Spec 7c landed in full: `partialFlowCircular` + `solvePartialFlow` + `partialFlowSteps` on the engine, per-reach blocks on calculator detail sheets + HGL rows, visualizer partial-flow panel on every `hf` row, xlsx `D (in)` relabel + equations-sheet derivation. 17 engine tests + 13 pytest + 4 visualizer tests. |
| 3 | `b16ee06..d6c1772` | **Visualizer Examples view + References & Lookup Tables + bburg→g-town rename.** New top-level "Examples" view in the visualizer renders six shape×barrel walkthroughs + a junction (kAh SVG). New "References" view in the visualizer and section 11 of the calculator's formulas reference carry external-doc hyperlinks + full 100-row DATA2 + HEC-22 Table 9.4 + TABLE46. Active-code bburg→g-town rename (sample id, calc-engine comments, tests). |
| 4 | `d6c1772..0ffa8dc` | **Chain C: xlsx export parity.** Extracted `buildRobustWorkbook`/`buildSimpleWorkbook` from the calculator dev HTML into `drainage-calculator/lib/xlsx-writer.js` (zero behavior change). Visualizer gains an **⤓ Export .xlsx** toolbar button + `visualizer/lib/xlsx-export-adapter.js` that normalizes imported-state field shape. Golden template bytes now embedded by the visualizer build. 10 new tests pin calc→reader, viz→reader, and golden-import on both apps. |

## Test state at session close

- `cd tests && npm test` → **151 pass / 0 fail**
- `cd visualizer/visualizer-tests && npm test` → **168 pass / 0 fail**
- `cd qa-qc-checker/qaqc-tests && npm test` → **104 pass / 0 fail**
- `cd docs/template-analysis && python -m pytest` → **145 passed / 5 skipped**
- Characterization baseline `tests/baseline/engine-baseline.json` at `68fc63b` — unmoved through the whole session.

Grep sanity on built artifacts (all three apps):

- `<script src=` count → 0.
- `*_PLACEHOLDER` marker count → 0.

## Memory + preferences captured this session

- `feedback_no_unsourced_thresholds` — don't accept unsourced QA/QC thresholds as a compromise.
- `feedback_multi_file_dev_single_file_built` — breaking dev HTMLs into lib modules is encouraged; built output must stay single-file offline.

Existing memory entries still apply; nothing was deprecated.

## What's left — in rough priority order

1. **Three citation-table rows still soft-sourced.** `HYD-001` 2 ft/s, `HYD-002` 15 ft/s, `HYD-011` 0.5/1 ft. The user's standing direction is "no unsourced info" — the right fix is sourcing them properly against the repo PDFs, not demoting to `UNSOURCED`. Open the four manuals (HEC-22, HDS-5, MDSHA, MCDOT) and track down each threshold; if a source can't be found, remove the rule.
2. **Manual browser walk of the new visualizer views** (Examples, References, Export .xlsx). Automated tests cover rendering + wiring; they can't confirm the printed reference paginates sanely or that the exported xlsx looks right when a human opens it in Excel.
3. **Rectangular pipe path in the calculator UI.** Dim-defaulting works in the engine + template, but the input UI's acceptance of a 36×24 rectangular has never been eyeballed; HANDOFF §2 flagged this before. ~5-minute double-click test.
4. **Optional: Impeccable plugin install.** Marketplace added, plugin not installed. Dark-engineering aesthetic + offline rule still apply — treat its suggestions as advisory.

## Where things are

| Resource | Path |
|---|---|
| Live apps | https://khnguyen88.github.io/SD-HH-calculator-vc-v1/ |
| Status doc | `docs/HANDOFF.md` (updated this session) |
| Methodology | `docs/engineering-methodology.md` §3.1 (Spec 7c partial flow) |
| Specs this session | `docs/superpowers/specs/2026-11-30-*.md` + `2026-12-01-*.md` |
| Plans this session | `docs/superpowers/plans/2026-11-30-*.md` + `2026-12-01-*.md` |
| gh-pages worktree | `../gh-pages-deploy/` (permanent — don't recreate or remove) |

## Resume recipe for next session

1. Read `docs/HANDOFF.md` top-to-bottom.
2. Read this memo.
3. Run the four test suites listed above. If any count moved, the next session's first job is reconciling that before touching new work.
4. Pick one of the "What's left" items. #1 (citation sourcing) is the most token-efficient — it's search-and-paste through repo PDFs with no code changes.
