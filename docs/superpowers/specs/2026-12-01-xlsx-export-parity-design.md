# XLSX export parity between calculator and visualizer — Design

Date: 2026-12-01

## Problem

The calculator can import and export xlsx (robust + simple shapes).
The visualizer can import xlsx but only exports its own JSON. The
user asked for both apps to carry parity on xlsx import/export, so a
project can start in either app, be exported, imported into the
other, and round-trip cleanly.

The gap is one-sided: visualizer needs an xlsx writer. The reader
(`drainage-calculator/lib/xlsx-shape-reader.js`) is already shared;
the writer currently lives inside the calculator's dev HTML
(`buildRobustWorkbook` at line ~5422, `buildSimpleWorkbook` at ~5716,
~300 lines total plus private helpers).

## Non-goals

- Not making the QA/QC Checker a project-xlsx writer. Its xlsx
  output stays findings-report only.
- Not replicating `build_golden.py` in JS. The template scaffold
  (DATA2 / DATA3 / Config / EQUATIONS + INSTRUCTIONS) is
  Python-only; visualizer exports a project xlsx, not a template xlsx.
- Not changing the import path. The shape reader stays as-is;
  visualizer's `importFromXlsxFile` is unchanged.
- Not adding a new simple-shape path. Both apps continue to offer
  the robust shape as the primary export; simple stays as a toggle
  on the calculator only.
- Not changing the calculator's output byte-for-byte. The extraction
  is zero-behavior-change by construction, pinned by the calculator's
  existing xlsx round-trip tests in `run-tests.mjs`.

## Design

### Module extraction

Create `drainage-calculator/lib/xlsx-writer.js` that carries:

- `buildRobustWorkbook(state)` — takes a calculator-shape state
  object (or a visualizer-adapted one — same shape) and returns a
  SheetJS workbook.
- `buildSimpleWorkbook(state)` — same signature, simple-shape output.
- All private helpers currently inside the calculator dev HTML's
  xlsx-writing section (header writers, column-mapping constants,
  Spec 7 Path A column positions).

The module is an IIFE that attaches `window.__xlsxWriter = { ... }`
— same pattern as `calc-engine.js`. SheetJS is a precondition
(every build inlines it before the writer).

The calculator's dev HTML:
- Drops the extracted functions in place.
- Adds a destructure near the existing `window.__calcEngine`
  destructure block: `const { buildRobustWorkbook,
  buildSimpleWorkbook } = window.__xlsxWriter;`.
- Everything downstream — `exportExcel`, the export button handler,
  the test exports — stays as-is.

Both build scripts gain an `XLSX_WRITER_PLACEHOLDER` inline pass
identical to the `CALC_ENGINE_PLACEHOLDER` pass. The jsdom test
harness gains an eager inline.

### Visualizer export path

Visualizer carries the same visibility of `window.__xlsxWriter`
after inlining. New files:

| File | Role |
|---|---|
| `visualizer/lib/xlsx-export-adapter.js` | `exportVisualizerAsXlsx(importedState, writer)` — normalizes `state.imported` into the writer's input shape (field renames, defaults), calls `writer.buildRobustWorkbook`, returns the workbook. Pure function. |

`state.imported.pipes[].fromId` → writer's `fromStructureId`,
`toId` → `toStructureId`. Any field the writer requires but the
visualizer doesn't carry (e.g. per-pipe `designQ` override) is passed
through as-is if present or omitted (writer tolerates). The adapter
is explicit about every rename; no `Object.assign` merge, so a
schema drift between the two sides fails loudly.

Visualizer dev HTML gains:
- A toolbar button `Export .xlsx` next to the existing JSON-export
  button.
- A click handler that calls the adapter, writes the workbook via
  `XLSX.write(wb, { bookType: "xlsx", type: "buffer", bookSST: true })`,
  and triggers a browser download. **`bookSST: true` is required**
  by CLAUDE.md non-neg §4 and the calculator's export does the same.

### Round-trip verification

Three round-trip paths tested:

1. **calc → visualizer**: calculator seeds its example project → calls
   `buildRobustWorkbook` → visualizer imports via `importFromXlsxFile`
   → asserts `state.imported.structures.length` and
   `state.imported.pipes.length` match the calculator's seed.
2. **visualizer → calc**: visualizer imports its `calculator-demo`
   sample → calls the new export adapter → calculator reader
   consumes the resulting bytes → asserts the project reconstitutes
   with the same structure/pipe counts and ids.
3. **golden template → both apps**: load `docs/template_golden.xlsx` →
   both apps' import paths accept it without errors. Already passes
   today for visualizer (the shape reader handles it); this test
   pins it.

Baseline invariant: `tests/baseline/engine-baseline.json`
(`68fc63b`) must remain unchanged. The extraction is behavior-
preserving by construction.

### Component / file layout

**New files:**
- `drainage-calculator/lib/xlsx-writer.js` — extracted writer.
- `visualizer/lib/xlsx-export-adapter.js` — visualizer-side adapter.
- `tests/xlsx-roundtrip.test.mjs` — calc → viz → calc path.
- `visualizer/visualizer-tests/xlsx-export.test.js` — viz export,
  viz → calc path, golden import.

**Modified files:**
- `drainage-calculator/storm-drain-design-calculator-dev.html` —
  drop extracted functions; add destructure; add
  `XLSX_WRITER_PLACEHOLDER` pair.
- `drainage-calculator/build.js` — new inline pass.
- `visualizer/storm-drain-visualizer-dev.html` — placeholder pairs
  for xlsx-writer + xlsx-export-adapter; toolbar button; click
  handler; expose `exportVisualizerAsXlsx` on `window` for tests.
- `visualizer/build-visualizer.js` — two new inline passes.
- `visualizer/visualizer-tests/_harness.js` — two new eager inlines.
- `docs/engineering-methodology.md` — §3.1 (or a new §): "both apps
  carry xlsx I/O via the shared lib modules."
- `docs/HANDOFF.md` — closure line.

## Verification contract

- `cd tests && npm test` → **~151 pass / 0 fail** (149 + ~2 new
  roundtrip test cases).
- `cd visualizer/visualizer-tests && npm test` → **~166 pass / 0 fail**
  (160 + ~6 export + roundtrip + golden-import).
- `cd qa-qc-checker/qaqc-tests && npm test` → 104 / 0 fail (unchanged).
- `cd docs/template-analysis && python -m pytest` → 145 / 5 skipped.
- `git log -1 --oneline -- tests/baseline/engine-baseline.json` →
  `68fc63b`.
- `grep -c '<script src=' drainage-calculator/storm-drain-design-calculator.html` → 0.
- `grep -c '<script src=' visualizer/storm-drain-visualizer.html` → 0.
- `grep -c 'XLSX_WRITER_PLACEHOLDER' <both built files>` → 0.
- `grep -c 'XLSX_EXPORT_ADAPTER_PLACEHOLDER' visualizer/storm-drain-visualizer.html` → 0.

Three cross-surface guards in new tests:

1. **Byte-stable extraction.** The calculator's existing xlsx
   round-trip tests in `run-tests.mjs` pass unchanged — the
   extraction preserves behavior.
2. **No locally recomputed workbook.** The visualizer's export tests
   call `window.__xlsxWriter.buildRobustWorkbook` via the adapter,
   not a duplicated writer. If a visualizer-only recompute sneaks
   in, the test for `window.__xlsxWriter` presence catches it.
3. **Round-trip preserves counts + ids.** A calculator-exported xlsx
   imported into the visualizer has the same count of structures,
   pipes, and outfalls, and the same id strings. Reverse direction
   same assertion.

## Risk + rollback

- **Risk: `buildRobustWorkbook` references `state` globally.** The
  calculator's version uses `state.structures`, `state.pipes`, etc.
  as free variables. Extraction must pass `state` in explicitly.
  Mitigation: Task 1 of the plan re-reads the function, makes `state`
  a parameter, confirms the dev HTML still works before extraction.
- **Risk: destructure block drift (HANDOFF trap).** Adding
  `buildRobustWorkbook` / `buildSimpleWorkbook` to the destructure
  block without adding them to `__xlsxWriter`'s export object
  produces `undefined` and a TypeError on export. Mitigation: a
  count-pin test in `engine-node-require.test.mjs` pattern — assert
  `Object.keys(__xlsxWriter).length === 2` (or whatever the final
  export count is).
- **Risk: SheetJS not available at writer-module load time.** The
  module uses `XLSX` as a global. If the inline order puts the
  writer before SheetJS, the module load crashes. Mitigation: the
  build-script inline passes put the writer **after**
  `<!-- SHEETJS -->`, same as every other module that depends on it.
- **Risk: visualizer state shape mismatch.** The adapter does
  explicit renames; if the visualizer's `imported` shape drifts, the
  adapter breaks loudly. Mitigation: three adapter unit tests cover
  the field-renames path; one roundtrip test covers end-to-end.
- **Rollback:** each commit is independently revertable. The writer
  extraction is the heaviest; revert reverts everything.

## Commit granularity

Six commits:

1. `refactor(calc): extract buildRobustWorkbook / buildSimpleWorkbook
   to lib/xlsx-writer.js` — module + calculator-side inline + dest-
   ructure block; calculator xlsx round-trip tests unchanged.
2. `feat(viz): inline xlsx-writer + xlsx-export-adapter lib modules`
   — adapter + build + harness inlines; no UI wire-up.
3. `feat(viz): Export .xlsx toolbar button + click handler` — UI
   wire-up; export produces a downloadable file.
4. `test: round-trip calc → viz → calc + viz → calc` — the real
   acceptance tests.
5. `test: golden template imports cleanly on both apps` — the one
   pin that might already pass today; explicit so it stays pinned.
6. `docs: Chain C closure + methodology pointer`

## Acceptance

- Visualizer toolbar has `Export .xlsx`; click downloads a
  robust-shape workbook of the current state.
- Calculator-exported xlsx imports into the visualizer with matching
  counts + ids.
- Visualizer-exported xlsx imports into the calculator with matching
  counts + ids.
- `docs/template_golden.xlsx` imports into both apps without errors.
- All four test suites pass; baseline at `68fc63b` unmoved; built
  apps pass the single-file / offline rule.
- Methodology doc + HANDOFF reflect the new feature.
