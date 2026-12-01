# XLSX export parity — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the visualizer the same xlsx export capability the calculator already has, so a project round-trips cleanly between the two apps.

**Architecture:** Extract `buildRobustWorkbook` and `buildSimpleWorkbook` (plus their private helpers) from the calculator's dev HTML into a new `drainage-calculator/lib/xlsx-writer.js` module. Both apps inline the writer. The visualizer adds a small adapter that maps its imported-state field shape onto the writer's expected shape, and a toolbar button. The golden template bytes are embedded by each build so the writer's `loadGoldenBase` resolves offline in either app.

**Tech Stack:** SheetJS (already inlined by both builds), vanilla JS, jsdom tests.

**Spec:** `docs/superpowers/specs/2026-12-01-xlsx-export-parity-design.md`

**Prerequisite:** Calc-engine lib pattern (Spec 8a) + xlsx-shape-reader shared lib pattern — both already live. Nothing new blocks this.

---

## Orientation — read before Task 1

### What the writer actually depends on

`buildRobustWorkbook` (dev HTML line ~5422) reads these free variables from its lexical scope:

| Free variable | Current source | Needs to become |
|---|---|---|
| `state` | top-level `state` object | explicit `state` parameter (adapter supplies) |
| `window.__TEMPLATE_GOLDEN_B64` | set by build-time replacement | still a global, both builds must inject |
| `loadGoldenBase`, `clearGoldenDataRows` | local helpers in dev HTML | moved into `xlsx-writer.js` |
| `findStructure`, `pipeEffectiveN`, `computeStructureCalc` | engine functions | **engine-sourced** — passed in via an `engine` parameter so the writer never touches a global `window.__calcEngine` directly |
| `round`, `fmt` number helpers | dev-file utilities | duplicate the minimal ones into the writer module |

The second column is the hazardous one. The calculator today lets `state.pipes[i]` evaluate freely because `state` is in scope; the extracted module can't do that. Task 1 makes `state` an explicit parameter, which also makes the visualizer side trivial — its adapter just builds a state-shaped object and passes it in.

### Visualizer-side shape adapter

`state.imported.pipes[].fromId` → `fromStructureId`. `toId` → `toStructureId`. The adapter must also provide:

- `state.structures` from `state.imported.structures` (fields mostly the same; `type` is present in both)
- `state.outletStructures` default `[]` if visualizer has none
- `state.hydraulics` default `{ hglMethod: "hec22" }`
- `state.pipeMaterials` default `[]` (visualizer doesn't carry materials — `pipeEffectiveN` falls back to `row.n`)

Any state field the calculator writer touches that the visualizer doesn't have gets a documented default; never `Object.assign`-merge — explicit renames only.

### Files

| File | Role |
|---|---|
| `drainage-calculator/lib/xlsx-writer.js` | Extracted writer. Exports `buildRobustWorkbook(state, engine)`, `buildSimpleWorkbook(state, engine)`. |
| `visualizer/lib/xlsx-export-adapter.js` | `buildStateForWriter(imported, overrides)` + `exportVisualizerAsXlsx(imported, writer, engine)`. |
| `drainage-calculator/storm-drain-design-calculator-dev.html` | In-place inline consumer; destructure block picks up the two writer exports. |
| `visualizer/storm-drain-visualizer-dev.html` | Placeholder pairs; toolbar button; click handler. |
| `visualizer/build-visualizer.js` | Two new inline passes + golden-template-B64 injection. |
| `drainage-calculator/build.js` | One new inline pass for the writer module. |
| `visualizer/visualizer-tests/_harness.js` | Two new eager inlines. |
| `tests/xlsx-roundtrip.test.mjs` | calc → viz → calc path. |
| `visualizer/visualizer-tests/xlsx-export.test.js` | viz export + viz → calc + golden import. |

### Non-negotiables this plan must honor

- CLAUDE.md non-neg §3 — single-file / offline. Writer-module inline runs **after** SheetJS inline in both builds.
- CLAUDE.md non-neg §4 — Excel export uses `bookSST: true`. Both writers already do; the test asserts this stays true for the visualizer.
- CLAUDE.md non-neg §6 — "every computed value traces to one governing equation." The writer extraction keeps the writer calling the engine, not recomputing.
- Baseline `tests/baseline/engine-baseline.json` at `68fc63b` must not move.
- No LLM attribution in commits.

---

## Task 1: Extract xlsx-writer into a shared lib module

**Files:**
- Create: `drainage-calculator/lib/xlsx-writer.js`
- Modify: `drainage-calculator/storm-drain-design-calculator-dev.html` — drop the extracted functions, add placeholder + destructure
- Modify: `drainage-calculator/build.js` — inline pass for the new module

The calculator's current `buildRobustWorkbook` and `buildSimpleWorkbook` live inside its dev HTML as top-level async functions. They read `state` and various engine functions from lexical scope. The extraction makes `state` and `engine` explicit parameters without changing output bytes.

- [ ] **Step 1: Pin the calculator's current xlsx-round-trip test state**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/tests
npm test 2>&1 | grep -E "# tests|# pass|# fail" | head -3
```

Expected: `# pass 149` / `# fail 0`. Record this number — the extraction must not change it.

- [ ] **Step 2: Read the two writers end-to-end**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
grep -n "^async function buildRobustWorkbook\|^async function buildSimpleWorkbook\|^function loadGoldenBase\|^function clearGoldenDataRows" drainage-calculator/storm-drain-design-calculator-dev.html
```

Note the line ranges. On the commit this plan was written against (`53043ba`):
- `loadGoldenBase` ≈ L5391-5406
- `clearGoldenDataRows` ≈ L5409-5420
- `buildRobustWorkbook` ≈ L5422-5714
- `buildSimpleWorkbook` ≈ L5716-5795

If those have drifted, re-locate by grep before cutting. The whole block is contiguous.

- [ ] **Step 3: Create `drainage-calculator/lib/xlsx-writer.js` with the extraction wrapper**

Write the module as an IIFE that attaches `window.__xlsxWriter`. The inner body is the four functions pasted verbatim from the dev HTML, with two text changes:

- `async function buildRobustWorkbook()` → `async function buildRobustWorkbook(state, engine)`
- `async function buildSimpleWorkbook()` → `async function buildSimpleWorkbook(state, engine)`

Inside those two functions, replace every bare `findStructure(`, `pipeEffectiveN(`, `computeStructureCalc(`, `round(`, `fmt(`, `pipeDesignQ(`, `pipeGeometry(`, `manningFullFlow(`, `frictionSlope(`, `pipeEffectiveSlope(` with `engine.findStructure(`, etc. The grep below produces the full dependency list — do the renames mechanically for every match.

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
# Print a one-shot dependency manifest for buildRobustWorkbook + buildSimpleWorkbook.
awk '/^async function buildRobustWorkbook/,/^async function buildSimpleWorkbook/' \
  drainage-calculator/storm-drain-design-calculator-dev.html \
  | grep -oE '\b(findStructure|pipeEffectiveN|computeStructureCalc|pipeDesignQ|pipeGeometry|manningFullFlow|frictionSlope|pipeEffectiveSlope|round|fmt|pipeInvertState|calcPipeRow|interpKb|kAhFromAngle|resolveStructureCategory)\b' \
  | sort -u
awk '/^async function buildSimpleWorkbook/,/^function |^var |^const /' \
  drainage-calculator/storm-drain-design-calculator-dev.html \
  | grep -oE '\b(findStructure|pipeEffectiveN|computeStructureCalc|pipeDesignQ|pipeGeometry|manningFullFlow|frictionSlope|pipeEffectiveSlope|round|fmt|pipeInvertState|calcPipeRow|interpKb|kAhFromAngle|resolveStructureCategory)\b' \
  | sort -u
```

Expected: a list like `["findStructure","pipeEffectiveN","computeStructureCalc","round","fmt"]` plus maybe 1-3 others. Record it — the destructure block in Step 5 must list exactly these names.

Module skeleton (fill the `// === …` block with the pasted-and-param-renamed source):

```javascript
// drainage-calculator/lib/xlsx-writer.js
// Spec 2026-12-01: shared robust/simple xlsx writer. Extracted from
// the calculator dev HTML so the visualizer can call the same path.
// Zero behavior change in the calculator — compare its xlsx
// round-trip test counts before/after.
(function(){
  "use strict";

  async function loadGoldenBase(){
    if (typeof window !== "undefined"
        && window.__TEMPLATE_GOLDEN_B64_PENDING) {
      await window.__TEMPLATE_GOLDEN_B64_PENDING;
    }
    const b64 = (typeof window !== "undefined") ? window.__TEMPLATE_GOLDEN_B64 : null;
    if (!b64) {
      throw new Error("No golden template bytes available. "
        + "The host app must inject window.__TEMPLATE_GOLDEN_B64.");
    }
    const bin = atob(b64);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return XLSX.read(u8, { type: "array" });
  }

  function clearGoldenDataRows(ws, firstRow, lastRow){
    // (paste the exact body from the dev HTML)
  }

  async function buildRobustWorkbook(state, engine){
    // (paste the exact body from the dev HTML,
    // with engine.X prefixes on the identifiers from Step 3)
  }

  async function buildSimpleWorkbook(state, engine){
    // (paste the exact body from the dev HTML,
    // with engine.X prefixes)
  }

  if (typeof window !== "undefined") {
    window.__xlsxWriter = {
      buildRobustWorkbook,
      buildSimpleWorkbook,
      // Helpers surfaced for tests + harness introspection only.
      loadGoldenBase,
    };
  }
})();
```

- [ ] **Step 4: Add the placeholder pair to the calculator dev HTML**

Find the `CALC_ENGINE_PLACEHOLDER` block in the calculator dev HTML (not the visualizer — different file). Immediately after the calc-engine script-src pair, add:

```html
<!-- XLSX_WRITER_PLACEHOLDER -->
<script src="lib/xlsx-writer.js"></script>
```

If calc-engine is loaded via `lib/calc-engine.js` src, mirror that exact prefix (with or without `./`). Match what the existing calc-engine line uses.

- [ ] **Step 5: Replace the extracted bodies in the dev HTML with a destructure**

Delete the four extracted functions (`loadGoldenBase`, `clearGoldenDataRows`, `buildRobustWorkbook`, `buildSimpleWorkbook`) from the dev HTML. In their place, add:

```javascript
// Spec 2026-12-01: writer moved to drainage-calculator/lib/xlsx-writer.js
if (!window.__xlsxWriter) {
  throw new Error("xlsx-writer not loaded — did you open the BUILT file?");
}
const {
  buildRobustWorkbook: _buildRobustWorkbookRaw,
  buildSimpleWorkbook: _buildSimpleWorkbookRaw,
} = window.__xlsxWriter;
// Thin shims so every existing call site (exportExcel, test exports)
// keeps working without passing state/engine at each site.
async function buildRobustWorkbook(){
  return _buildRobustWorkbookRaw(state, window.__calcEngine);
}
async function buildSimpleWorkbook(){
  return _buildSimpleWorkbookRaw(state, window.__calcEngine);
}
```

The zero-arg public signature is intentional — every existing caller in the dev file (`exportExcel`, UI handlers, 7+ test exports in `run-tests.mjs`) stays untouched.

- [ ] **Step 6: Add the inline pass to `drainage-calculator/build.js`**

Find the existing SheetJS-inline + CALC-engine-inline passes. After the calc-engine pass, add:

```javascript
const XLSX_WRITER = path.join(__dirname, "lib", "xlsx-writer.js");
const xlsxWriterSrc = fs.readFileSync(XLSX_WRITER, "utf8");
const xlsxWriterRe = /<!--\s*XLSX_WRITER_PLACEHOLDER\s*-->[\s\S]*?<script src="lib\/xlsx-writer\.js"><\/script>/;
if (!xlsxWriterRe.test(out)) {
  throw new Error("XLSX_WRITER_PLACEHOLDER marker not found in dev HTML");
}
out = out.replace(xlsxWriterRe,
  () => "<script>\n/* ==== xlsx-writer (inlined by build.js) ==== */\n"
      + xlsxWriterSrc
      + "\n/* ==== end xlsx-writer ==== */\n</script>");
```

Match whatever leading src path the dev HTML uses — if the existing calc-engine line is `lib/calc-engine.js` (no `./`), the regex here must be `lib\/xlsx-writer\.js`; if `./lib/...`, adjust accordingly.

- [ ] **Step 7: Build and run every xlsx round-trip test**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
node drainage-calculator/build.js 2>&1 | tail -2
grep -c 'XLSX_WRITER_PLACEHOLDER' drainage-calculator/storm-drain-design-calculator.html
grep -c '<script src=' drainage-calculator/storm-drain-design-calculator.html
cd tests
npm test 2>&1 | grep -E "# pass|# fail" | head -3
```

Expected:
- Build succeeds.
- `grep -c 'XLSX_WRITER_PLACEHOLDER'` → `0`.
- `grep -c '<script src='` → `0`.
- Test pass count equals Step 1's reading (**149**). If it changed, the extraction broke something; diff the written workbooks before and after.

- [ ] **Step 8: Baseline unmoved + offline rule**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git log -1 --oneline -- tests/baseline/engine-baseline.json
```

Expected: `68fc63b`.

- [ ] **Step 9: Commit**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git add drainage-calculator/lib/xlsx-writer.js drainage-calculator/storm-drain-design-calculator-dev.html drainage-calculator/storm-drain-design-calculator.html drainage-calculator/build.js
git commit -m "refactor(calc): extract buildRobustWorkbook/buildSimpleWorkbook to lib/xlsx-writer.js

Zero-behavior-change extraction. The two writers (plus
loadGoldenBase and clearGoldenDataRows) move out of the dev HTML
into a shared IIFE module that exports window.__xlsxWriter. Dev HTML
keeps zero-arg shim functions around the raw exports so every
existing call site (exportExcel, test exports) stays untouched.

state and engine are now explicit parameters, so the visualizer
(Task 2+) can call the same path by passing its adapted imported
state and the shared __calcEngine.

tests/ pass count unchanged (149/0), characterization baseline
unmoved at 68fc63b, built file still 0 <script src= tags."
```

---

## Task 2: Visualizer inlines writer + adapter + golden template bytes

**Files:**
- Create: `visualizer/lib/xlsx-export-adapter.js`
- Modify: `visualizer/storm-drain-visualizer-dev.html` — three placeholder pairs (golden-B64, writer, adapter)
- Modify: `visualizer/build-visualizer.js` — three new inline passes
- Modify: `visualizer/visualizer-tests/_harness.js` — three new eager inlines

No UI yet. This task gets the modules loaded and accessible on `window.__xlsxWriter` and `window.__xlsxExportAdapter` in the visualizer; a tiny smoke test asserts both are present.

- [ ] **Step 1: Write the smoke test first**

Create `visualizer/visualizer-tests/xlsx-export.test.js`:

```javascript
/*
 * Spec: docs/superpowers/specs/2026-12-01-xlsx-export-parity-design.md
 *
 * These tests prove that after inlining xlsx-writer + xlsx-export-adapter
 * + the golden-template bytes, the visualizer's window carries exactly
 * the same writer API as the calculator.
 */
const test = require("node:test");
const assert = require("node:assert");
const { loadVisualizer } = require("./_harness");

test("visualizer window exposes __xlsxWriter after inline", () => {
  const { window } = loadVisualizer();
  assert.ok(window.__xlsxWriter, "window.__xlsxWriter missing");
  assert.equal(typeof window.__xlsxWriter.buildRobustWorkbook, "function");
  assert.equal(typeof window.__xlsxWriter.buildSimpleWorkbook, "function");
});

test("visualizer window exposes __xlsxExportAdapter after inline", () => {
  const { window } = loadVisualizer();
  assert.ok(window.__xlsxExportAdapter, "window.__xlsxExportAdapter missing");
  assert.equal(typeof window.__xlsxExportAdapter.buildStateForWriter, "function");
  assert.equal(typeof window.__xlsxExportAdapter.exportVisualizerAsXlsx, "function");
});

test("visualizer carries the golden-template bytes", () => {
  const { window } = loadVisualizer();
  // At minimum the key is defined; the harness may inject a stub.
  // In the built file the value is a ~500KB base64 string.
  assert.ok(typeof window.__TEMPLATE_GOLDEN_B64 === "string"
         || window.__TEMPLATE_GOLDEN_B64_PENDING,
    "golden-template bytes not available");
});
```

- [ ] **Step 2: Run — expect FAIL**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/visualizer/visualizer-tests
node --test xlsx-export.test.js 2>&1 | grep -E "# pass|# fail" | head -3
```

Expected: 3 FAIL (modules not inlined yet).

- [ ] **Step 3: Create the adapter**

Write `visualizer/lib/xlsx-export-adapter.js`:

```javascript
// visualizer/lib/xlsx-export-adapter.js
// Spec 2026-12-01: normalize the visualizer's imported-state shape
// into the shape the xlsx-writer expects (same as calculator's state).
// Explicit field renames — no Object.assign merge — so a schema drift
// fails loudly instead of silently producing a malformed export.
(function(){
  "use strict";

  function buildStateForWriter(imported, overrides){
    const ovr = overrides || {};
    const pipes = (imported.pipes || []).map((p) => ({
      id: p.id,
      fromStructureId: p.fromId,
      toStructureId: p.toId,
      shape: p.shape || "circular",
      size: p.size != null ? p.size : "",
      width: p.width != null ? p.width : "",
      barrelCount: p.barrelCount || 1,
      length: p.length,
      upstreamInvert: p.usInvert != null ? p.usInvert : p.upstreamInvert,
      downstreamInvert: p.dsInvert != null ? p.dsInvert : p.downstreamInvert,
      angle: p.angle != null ? p.angle : 0,
      splitRole: p.splitRole || "",
      n: p.n,
      material: p.material || "",
      slope: p.slope,
      designQ: p.designQ,
    }));
    const structures = (imported.structures || []).map((s) => ({
      id: s.id,
      structureId: s.id,
      type: s.type || "manhole",
      rim: s.rim,
      startElev: s.startElev,
      crown: s.crown,
    }));
    return {
      pipes,
      structures,
      outletStructures: [],
      drainage: [],
      kb: imported.kbTable || [],
      pipeMaterials: [],
      hydraulics: {
        hglMethod: (imported.config && imported.config.hglMethod) || "hec22",
        jurisdiction: (imported.config && imported.config.jurisdiction) || "",
      },
      rainfall: {},
      outfall: imported.outfall || {},
      project: (imported.config && imported.config.project) || "",
    };
  }

  async function exportVisualizerAsXlsx(imported, writer, engine, overrides){
    const state = buildStateForWriter(imported, overrides);
    return writer.buildRobustWorkbook(state, engine);
  }

  if (typeof window !== "undefined") {
    window.__xlsxExportAdapter = { buildStateForWriter, exportVisualizerAsXlsx };
  }
})();
```

The `outletStructures`, `drainage`, `pipeMaterials` defaults cover fields the robust writer touches but the visualizer doesn't carry. The writer tolerates empty arrays.

- [ ] **Step 4: Add placeholder pairs to the visualizer dev HTML**

Find the `CALC_ENGINE_PLACEHOLDER` block in `visualizer/storm-drain-visualizer-dev.html`. Immediately after it (and before the Examples-data placeholders), insert:

```html
<!-- TEMPLATE_GOLDEN_B64_PLACEHOLDER -->
<script>window.__TEMPLATE_GOLDEN_B64 = "";</script>
<!-- XLSX_WRITER_PLACEHOLDER -->
<script src="../drainage-calculator/lib/xlsx-writer.js"></script>
<!-- XLSX_EXPORT_ADAPTER_PLACEHOLDER -->
<script src="./lib/xlsx-export-adapter.js"></script>
```

The empty placeholder `window.__TEMPLATE_GOLDEN_B64 = ""` is deliberate — the dev file must still load in a browser via file:// without a build. The build replaces the whole line with the real bytes.

- [ ] **Step 5: Add three inline passes to `build-visualizer.js`**

Find the existing calc-engine inline block. After it, add — in order — golden-B64 injection, writer inline, adapter inline:

```javascript
// 2026-12-01 Spec xlsx-export-parity: embed the golden template bytes
// so loadGoldenBase() resolves without a network fetch (same pattern
// the calculator build uses).
const goldenBytes = fs.readFileSync(
  path.join(ROOT, "..", "docs", "template_golden.xlsx")
);
const goldenB64 = goldenBytes.toString("base64");
const goldenRe = /<!--\s*TEMPLATE_GOLDEN_B64_PLACEHOLDER\s*-->\s*<script>window\.__TEMPLATE_GOLDEN_B64\s*=\s*"[^"]*";<\/script>/;
if (!goldenRe.test(out)) {
  throw new Error("TEMPLATE_GOLDEN_B64_PLACEHOLDER marker not found in dev HTML");
}
out = out.replace(goldenRe,
  () => '<script>window.__TEMPLATE_GOLDEN_B64 = "' + goldenB64 + '";</script>');

// Inline the writer module shared with the calculator.
const XLSX_WRITER = path.join(ROOT, "..", "drainage-calculator", "lib", "xlsx-writer.js");
const xlsxWriterSrc = fs.readFileSync(XLSX_WRITER, "utf8");
const xlsxWriterRe = /<!--\s*XLSX_WRITER_PLACEHOLDER\s*-->[\s\S]*?<script src="\.\.\/drainage-calculator\/lib\/xlsx-writer\.js"><\/script>/;
if (!xlsxWriterRe.test(out)) {
  throw new Error("XLSX_WRITER_PLACEHOLDER marker not found in visualizer dev HTML");
}
out = out.replace(xlsxWriterRe,
  () => "<script>\n/* ==== xlsx-writer (inlined by build-visualizer.js) ==== */\n"
      + xlsxWriterSrc
      + "\n/* ==== end xlsx-writer ==== */\n</script>");

// Inline the visualizer-side adapter.
const XLSX_EXPORT_ADAPTER = path.join(ROOT, "lib", "xlsx-export-adapter.js");
const xlsxAdapterSrc = fs.readFileSync(XLSX_EXPORT_ADAPTER, "utf8");
const xlsxAdapterRe = /<!--\s*XLSX_EXPORT_ADAPTER_PLACEHOLDER\s*-->[\s\S]*?<script src="\.\/lib\/xlsx-export-adapter\.js"><\/script>/;
if (!xlsxAdapterRe.test(out)) {
  throw new Error("XLSX_EXPORT_ADAPTER_PLACEHOLDER marker not found in visualizer dev HTML");
}
out = out.replace(xlsxAdapterRe,
  () => "<script>\n/* ==== xlsx-export-adapter (inlined by build-visualizer.js) ==== */\n"
      + xlsxAdapterSrc
      + "\n/* ==== end xlsx-export-adapter ==== */\n</script>");
```

- [ ] **Step 6: Add three eager inlines to `visualizer/visualizer-tests/_harness.js`**

Beside the other `fs.readFileSync` / `html.replace` pairs for shape-reader and calc-engine, add — in the same order the builds use — golden-B64, writer, adapter:

```javascript
const goldenBytes = fs.readFileSync(
  path.join(__dirname, "..", "..", "docs", "template_golden.xlsx")
);
const goldenB64 = goldenBytes.toString("base64");
html = html.replace(
  /<script>window\.__TEMPLATE_GOLDEN_B64\s*=\s*"[^"]*";<\/script>/,
  () => '<script>window.__TEMPLATE_GOLDEN_B64 = "' + goldenB64 + '";</script>'
);

const XLSX_WRITER_PATH = path.join(__dirname, "..", "..",
  "drainage-calculator", "lib", "xlsx-writer.js");
const xlsxWriterSrc = fs.readFileSync(XLSX_WRITER_PATH, "utf8");
html = html.replace(
  /<script src="\.\.\/drainage-calculator\/lib\/xlsx-writer\.js"><\/script>/,
  () => "<script>\n" + xlsxWriterSrc + "\n</script>"
);

const XLSX_ADAPTER_PATH = path.join(__dirname, "..", "lib", "xlsx-export-adapter.js");
const xlsxAdapterSrc = fs.readFileSync(XLSX_ADAPTER_PATH, "utf8");
html = html.replace(
  /<script src="\.\/lib\/xlsx-export-adapter\.js"><\/script>/,
  () => "<script>\n" + xlsxAdapterSrc + "\n</script>"
);
```

- [ ] **Step 7: Build and run the smoke test**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
node visualizer/build-visualizer.js 2>&1 | tail -1
cd visualizer/visualizer-tests
node --test xlsx-export.test.js 2>&1 | grep -E "# pass|# fail" | head -3
```

Expected: 3/3 pass. Full visualizer suite also green (unchanged from 160).

- [ ] **Step 8: Commit**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git add visualizer/lib/xlsx-export-adapter.js visualizer/storm-drain-visualizer-dev.html visualizer/build-visualizer.js visualizer/visualizer-tests/_harness.js visualizer/visualizer-tests/xlsx-export.test.js
git commit -m "feat(viz): inline xlsx-writer + xlsx-export-adapter + golden-template bytes

Visualizer now carries the same writer API the calculator does.
window.__xlsxWriter and window.__xlsxExportAdapter are available
after init; window.__TEMPLATE_GOLDEN_B64 holds the embedded golden
template so loadGoldenBase() resolves without a network fetch.

No UI wire-up yet — toolbar button lands in Task 3."
```

---

## Task 3: Visualizer Export .xlsx toolbar button

**Files:**
- Modify: `visualizer/storm-drain-visualizer-dev.html` — add toolbar button; click handler; download helper.
- Modify: `visualizer/visualizer-tests/xlsx-export.test.js` — append 3 tests.

- [ ] **Step 1: Locate the existing JSON-export entry in the topbar**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
grep -n 'buildTweakedJsonExport\|downloadJson\|Export.*\.json\|exportJson' visualizer/storm-drain-visualizer-dev.html | head -10
```

Note the line where the JSON-export button is rendered in the DOM. The xlsx-export button sits right next to it.

- [ ] **Step 2: Append the three follow-up tests**

```javascript
test("export button exists in the toolbar", () => {
  const { window } = loadVisualizer();
  const btn = window.document.getElementById("exportXlsxBtn");
  assert.ok(btn, "exportXlsxBtn missing from toolbar");
  assert.equal(btn.tagName, "BUTTON");
  assert.ok(/xlsx|\.xlsx|Excel/i.test(btn.textContent),
    "button label should mention xlsx / Excel");
});

test("exportVisualizerAsXlsx produces a workbook with STORM DRAIN COMPS", async () => {
  const { window } = loadVisualizer();
  // Load the calculator-demo sample so state.imported is populated.
  window.loadSample("calculator-demo");
  const imp = window.state.imported;
  const wb = await window.__xlsxExportAdapter.exportVisualizerAsXlsx(
    imp, window.__xlsxWriter, window.__calcEngine);
  assert.ok(wb, "no workbook returned");
  assert.ok(wb.SheetNames.indexOf("STORM DRAIN COMPS") !== -1,
    "exported workbook missing STORM DRAIN COMPS sheet");
  assert.ok(wb.SheetNames.indexOf("Outlet Structures") !== -1,
    "exported workbook missing Outlet Structures sheet (robust shape)");
});

test("exportVisualizerAsXlsx writes bookSST: true (CLAUDE.md non-neg §4)", async () => {
  const { window } = loadVisualizer();
  window.loadSample("calculator-demo");
  const imp = window.state.imported;
  const wb = await window.__xlsxExportAdapter.exportVisualizerAsXlsx(
    imp, window.__xlsxWriter, window.__calcEngine);
  const XLSX = window.XLSX;
  // Write with bookSST: true (the production path) and confirm it round-trips.
  const buf = XLSX.write(wb, { bookType: "xlsx", type: "buffer", bookSST: true });
  const re = XLSX.read(buf, { type: "buffer" });
  assert.ok(re.SheetNames.indexOf("STORM DRAIN COMPS") !== -1,
    "bookSST:true round-trip lost STORM DRAIN COMPS");
});
```

- [ ] **Step 3: Run — expect FAIL on button test (handler not wired)**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/visualizer/visualizer-tests
node --test xlsx-export.test.js 2>&1 | grep -E "# pass|# fail|not ok" | head -8
```

Expected: first 3 tests pass (from Task 2 Step 7), the button test fails, the two export-call tests may pass (API is already available).

- [ ] **Step 4: Add the toolbar button in the visualizer dev HTML**

Find the topbar DOM declaration where the sample-select and JSON export live. Add the new button next to them:

```javascript
    el("button", {
      id: "exportXlsxBtn",
      class: "btn btn-sm",
      style: "margin-left: 8px;",
      title: "Export the current project as a calculator-compatible .xlsx",
      onclick: () => exportCurrentAsXlsx(),
    }, "⤓ Export .xlsx"),
```

Place it so it appears after the JSON export button or wherever the existing download controls are grouped.

- [ ] **Step 5: Add the click handler**

Near the other download/export helpers (search for where `buildTweakedJsonExport` or the JSON download code lives), add:

```javascript
async function exportCurrentAsXlsx(){
  if (!state.imported || !state.imported.structures || !state.imported.structures.length) {
    alert("No project loaded — import a file or pick a sample first.");
    return;
  }
  try {
    const wb = await window.__xlsxExportAdapter.exportVisualizerAsXlsx(
      state.imported, window.__xlsxWriter, window.__calcEngine);
    const buf = XLSX.write(wb, { bookType: "xlsx", type: "buffer", bookSST: true });
    const blob = new Blob([buf], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
    const url = URL.createObjectURL(blob);
    const base = (state.ui.fileName || "visualizer-project")
      .replace(/\.(json|xlsx)$/i, "");
    const a = document.createElement("a");
    a.href = url;
    a.download = base + ".xlsx";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (err) {
    alert("Export failed: " + (err && err.message ? err.message : err));
    console.error(err);
  }
}
```

- [ ] **Step 6: Expose `exportCurrentAsXlsx` on `window` for tests + confirm `loadSample` + `state` are on window**

Find the `window.state = state;` / `window.renderActiveView = renderActiveView;` block (added by Spec 7c Task 6 Step 2). Append:

```javascript
window.exportCurrentAsXlsx = exportCurrentAsXlsx;
window.loadSample = loadSample;   // may already be exposed; harmless if duplicated
```

- [ ] **Step 7: Build and run all three tests**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
node visualizer/build-visualizer.js 2>&1 | tail -1
cd visualizer/visualizer-tests
node --test xlsx-export.test.js 2>&1 | grep -E "# pass|# fail" | head -3
```

Expected: 6 pass / 0 fail.

- [ ] **Step 8: Full visualizer suite**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/visualizer/visualizer-tests
npm test 2>&1 | grep "# pass" | head -1
```

Expected: `# pass 166` (160 + 6 new).

- [ ] **Step 9: Commit**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git add visualizer/storm-drain-visualizer-dev.html visualizer/visualizer-tests/xlsx-export.test.js
git commit -m "feat(viz): Export .xlsx toolbar button + click handler

Button lives next to the JSON export in the topbar. Click adapts
state.imported through xlsx-export-adapter, calls
__xlsxWriter.buildRobustWorkbook, writes with bookSST:true per
CLAUDE.md non-neg Section 4, and triggers a browser download.

Filename uses state.ui.fileName (if set) with .xlsx extension.
Zero-import-state case shows an alert and returns.

3 new tests cover button presence, workbook structure (STORM DRAIN
COMPS + Outlet Structures sheets), and bookSST:true round-trip."
```

---

## Task 4: Round-trip tests calc ↔ viz

**Files:**
- Create: `tests/xlsx-roundtrip.test.mjs`
- Modify: `visualizer/visualizer-tests/xlsx-export.test.js` — append 2 reverse-direction tests.

- [ ] **Step 1: Write the calc → viz test**

Create `tests/xlsx-roundtrip.test.mjs`:

```javascript
/*
 * Spec 2026-12-01: export parity.
 *
 * Boots the calculator in jsdom, lets its seedExample() populate state,
 * calls __xlsxWriter.buildRobustWorkbook, serializes, then parses the
 * bytes through the shared shape reader (window.__xlsxShapeReader) to
 * simulate the visualizer's import path. Asserts counts + ids survive.
 */
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { test } from "node:test";
import assert from "node:assert/strict";
import XLSX_NODE from "xlsx";

const html = readFileSync(
  new URL("../drainage-calculator/storm-drain-design-calculator.html", import.meta.url),
  "utf8"
);
const dom = new JSDOM(html, {
  runScripts: "dangerously",
  resources: "usable",
  pretendToBeVisual: true,
});
const { window } = dom;
await new Promise((resolve, reject) => {
  const start = Date.now();
  const interval = setInterval(() => {
    if (window.__sdc) { clearInterval(interval); resolve(); }
    else if (Date.now() - start > 4000) {
      clearInterval(interval);
      reject(new Error("__sdc not populated after 4s"));
    }
  }, 20);
});

test("calculator robust export round-trips through the shape reader", async () => {
  // Calculator's init already calls seedExample(), so state.pipes is populated.
  assert.ok(window.state.pipes.length > 0, "seeded calc has no pipes");
  const seedStructures = window.state.structures.length;
  const seedPipes = window.state.pipes.length;

  const wb = await window.__xlsxWriter.buildRobustWorkbook(
    window.state, window.__calcEngine);
  const buf = window.XLSX.write(wb, {
    bookType: "xlsx", type: "buffer", bookSST: true,
  });
  // Parse the exported bytes with Node-realm XLSX (same engine, different realm).
  const reParsed = XLSX_NODE.read(buf, { type: "buffer" });

  // Shape reader lives on the same window; use it on the Node-parsed wb.
  const reader = window.__xlsxShapeReader;
  assert.strictEqual(reader.detectShape(reParsed), "robust",
    "round-tripped wb must still be robust-shape");
  const model = reader.readRobustWorkbook(reParsed);

  assert.strictEqual(model.structures.length, seedStructures,
    "structure count drift: " + seedStructures + " -> " + model.structures.length);
  assert.strictEqual(model.pipes.length, seedPipes,
    "pipe count drift: " + seedPipes + " -> " + model.pipes.length);

  // Ids survive unchanged.
  const seedPipeIds = window.state.pipes
    .map(p => (window.__calcEngine.findStructure(p.fromStructureId) || {}).structureId
            || p.fromStructureId).sort();
  const parsedPipeIds = model.pipes.map(p => p.fromId).sort();
  assert.deepStrictEqual(parsedPipeIds, seedPipeIds,
    "pipe fromId set drifted between calc export and shape reader");
});
```

- [ ] **Step 2: Run the calc → viz test — expect PASS**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/tests
node --test xlsx-roundtrip.test.mjs 2>&1 | grep -E "# pass|# fail" | head -3
```

Expected: `# pass 1`. If it fails, the extraction in Task 1 changed byte output; diff the workbook structure.

- [ ] **Step 3: Wire the new file into `tests/package.json`**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/tests
cat package.json | grep '"test"'
```

The `test` script lists files explicitly. Append `xlsx-roundtrip.test.mjs`:

```json
"test": "node --test run-tests.mjs engine-characterization.mjs ui-smoke.mjs engine-node-require.test.mjs engine-rect-geometry.test.mjs engine-dim-defaulting.test.mjs xlsx-roundtrip.test.mjs"
```

Run `npm test` and confirm the count grew by 1 (150 total).

- [ ] **Step 4: Write the viz → calc test**

Append to `visualizer/visualizer-tests/xlsx-export.test.js`:

```javascript
test("visualizer export round-trips through the shape reader (same realm)", async () => {
  const { window } = loadVisualizer();
  window.loadSample("calculator-demo");
  const impBefore = window.state.imported;
  const seedStructures = impBefore.structures.length;
  const seedPipes = impBefore.pipes.length;

  const wb = await window.__xlsxExportAdapter.exportVisualizerAsXlsx(
    impBefore, window.__xlsxWriter, window.__calcEngine);
  const buf = window.XLSX.write(wb, {
    bookType: "xlsx", type: "buffer", bookSST: true,
  });
  const reParsed = window.XLSX.read(buf, { type: "buffer" });

  const reader = window.__xlsxShapeReader;
  assert.strictEqual(reader.detectShape(reParsed), "robust");
  const model = reader.readRobustWorkbook(reParsed);

  assert.strictEqual(model.structures.length, seedStructures,
    "viz export -> shape reader structure count drift");
  assert.strictEqual(model.pipes.length, seedPipes,
    "viz export -> shape reader pipe count drift");

  const beforeIds = impBefore.pipes.map(p => p.fromId).sort();
  const afterIds = model.pipes.map(p => p.fromId).sort();
  assert.deepStrictEqual(afterIds, beforeIds,
    "viz pipe fromId set drifted on round-trip");
});
```

- [ ] **Step 5: Run — expect PASS**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/visualizer/visualizer-tests
node --test xlsx-export.test.js 2>&1 | grep -E "# pass|# fail" | head -3
```

Expected: 7 pass. If the model drops a field, the adapter's defaults don't cover something the writer needed — fix the adapter, not the test.

- [ ] **Step 6: Full suites green**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
cd tests && npm test 2>&1 | grep "# pass" | head -1
cd ../visualizer/visualizer-tests && npm test 2>&1 | grep "# pass" | head -1
```

Expected: tests = 150, visualizer = 167.

- [ ] **Step 7: Commit**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git add tests/xlsx-roundtrip.test.mjs tests/package.json visualizer/visualizer-tests/xlsx-export.test.js
git commit -m "test: round-trip calc export -> shape reader + viz export -> shape reader

Two end-to-end tests pin the export-parity acceptance criterion:

- tests/xlsx-roundtrip.test.mjs boots the calculator in jsdom,
  seedExample() populates state, calls __xlsxWriter.buildRobustWorkbook,
  serializes with bookSST:true, parses through node-xlsx, runs
  __xlsxShapeReader.readRobustWorkbook on the result, asserts
  structure + pipe counts and fromId sets survive.

- visualizer-tests/xlsx-export.test.js adds the mirror case: load
  calculator-demo sample, run exportVisualizerAsXlsx, serialize,
  parse through same-realm XLSX, reader.readRobustWorkbook, assert
  counts + ids.

tests/package.json gains the new file in its test script."
```

---

## Task 5: Pin golden-template import on both apps

**Files:**
- Modify: `tests/xlsx-roundtrip.test.mjs` — append 1 test (calculator import of golden).
- Modify: `visualizer/visualizer-tests/xlsx-export.test.js` — append 1 test (visualizer import of golden).

The golden template should import cleanly on both apps today (the shape reader already handles it via `detectShape` → `"robust"`). This task adds explicit pins so the behavior doesn't regress silently.

- [ ] **Step 1: Append the calculator-side test**

In `tests/xlsx-roundtrip.test.mjs`:

```javascript
test("calculator reads docs/template_golden.xlsx without errors", () => {
  // The shape reader is on window; use it on bytes read directly from disk.
  const goldenBytes = readFileSync(
    new URL("../docs/template_golden.xlsx", import.meta.url));
  const wb = XLSX_NODE.read(goldenBytes, { type: "buffer" });
  const reader = window.__xlsxShapeReader;
  assert.strictEqual(reader.detectShape(wb), "robust",
    "golden template must detect as robust shape");
  const model = reader.readRobustWorkbook(wb);
  // The template carries no populated pipe rows out of the box;
  // just assert the read did not throw and returned the expected shape.
  assert.ok(Array.isArray(model.pipes), "model.pipes must be an array");
  assert.ok(Array.isArray(model.structures), "model.structures must be an array");
});
```

- [ ] **Step 2: Append the visualizer-side test**

In `visualizer/visualizer-tests/xlsx-export.test.js`:

```javascript
test("visualizer reads docs/template_golden.xlsx without errors", () => {
  const { window } = loadVisualizer();
  const goldenBytes = require("fs").readFileSync(
    require("path").join(__dirname, "..", "..", "docs", "template_golden.xlsx"));
  const wb = window.XLSX.read(goldenBytes, { type: "buffer" });
  const reader = window.__xlsxShapeReader;
  assert.strictEqual(reader.detectShape(wb), "robust");
  const model = reader.readRobustWorkbook(wb);
  assert.ok(Array.isArray(model.pipes));
  assert.ok(Array.isArray(model.structures));
});
```

- [ ] **Step 3: Run both — expect PASS**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
cd tests && npm test 2>&1 | grep "# pass" | head -1
cd ../visualizer/visualizer-tests && npm test 2>&1 | grep "# pass" | head -1
```

Expected: tests = 151, visualizer = 168.

- [ ] **Step 4: Commit**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git add tests/xlsx-roundtrip.test.mjs visualizer/visualizer-tests/xlsx-export.test.js
git commit -m "test: pin that docs/template_golden.xlsx imports cleanly on both apps

The shape reader already handles this today; the tests pin it so
a future column-insert that breaks detection or the robust reader
fails loudly rather than producing a silent zero-row model."
```

---

## Task 6: Docs + final sweep + redeploy

**Files:**
- Modify: `docs/engineering-methodology.md`
- Modify: `docs/HANDOFF.md`

- [ ] **Step 1: Run every test suite end-to-end**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
cd tests && npm test 2>&1 | grep "# pass" | head -1
cd ../visualizer/visualizer-tests && npm test 2>&1 | grep "# pass" | head -1
cd ../../qa-qc-checker/qaqc-tests && npm test 2>&1 | grep "# pass" | head -1
cd ../../docs/template-analysis && python -m pytest 2>&1 | tail -1
```

Expected:
- `tests/` = `# pass 151` (149 + 2 new from Tasks 4+5).
- `visualizer-tests/` = `# pass 168` (160 + 8 new from Tasks 2-5).
- `qaqc-tests/` = `# pass 104` (unchanged).
- pytest = `145 passed, 5 skipped` (unchanged).

- [ ] **Step 2: Baseline + offline rule**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git log -1 --oneline -- tests/baseline/engine-baseline.json
grep -c '<script src=' drainage-calculator/storm-drain-design-calculator.html visualizer/storm-drain-visualizer.html
grep -c 'XLSX_WRITER_PLACEHOLDER\|XLSX_EXPORT_ADAPTER_PLACEHOLDER\|TEMPLATE_GOLDEN_B64_PLACEHOLDER' drainage-calculator/storm-drain-design-calculator.html visualizer/storm-drain-visualizer.html
```

Expected:
- Baseline at `68fc63b`.
- All grep counts `0`.

- [ ] **Step 3: Methodology pointer**

In `docs/engineering-methodology.md`, find the section that references the apps / outputs. After the existing reference to the Examples + References views (added by prior chains), append one line:

```markdown

Both apps carry parity on xlsx I/O: the robust writer
(`drainage-calculator/lib/xlsx-writer.js`) and the shape reader
(`drainage-calculator/lib/xlsx-shape-reader.js`) are shared, so a
project round-trips calculator ↔ visualizer without data loss. The
visualizer's **Export .xlsx** toolbar button produces a
calculator-compatible workbook.
```

- [ ] **Step 4: HANDOFF closure**

In `docs/HANDOFF.md`, under the current "Cleared on" subsection, append:

```markdown
- **Chain C landed: xlsx export parity.** Extracted
  `buildRobustWorkbook` / `buildSimpleWorkbook` from the calculator
  dev HTML into `drainage-calculator/lib/xlsx-writer.js` (zero-
  behavior-change; calculator's round-trip tests unchanged).
  Visualizer gains an **Export .xlsx** toolbar button; a new
  `visualizer/lib/xlsx-export-adapter.js` normalizes
  `state.imported` into the writer's expected shape. The golden
  template bytes are now embedded by the visualizer build via the
  same `TEMPLATE_GOLDEN_B64_PLACEHOLDER` pattern the calculator
  uses. 10 new tests pin the three round-trip paths (calc → reader,
  viz → reader, golden → both apps). Baseline unmoved at `68fc63b`.
  Spec: `docs/superpowers/specs/2026-12-01-xlsx-export-parity-design.md`.
  Plan: `docs/superpowers/plans/2026-12-01-xlsx-export-parity.md`.
```

- [ ] **Step 5: Commit docs**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git add docs/engineering-methodology.md docs/HANDOFF.md
git commit -m "docs: Chain C closure + methodology pointer for xlsx export parity"
```

- [ ] **Step 6: Push + redeploy**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git push origin main 2>&1 | tail -3
node drainage-calculator/build.js 2>&1 | tail -1
node visualizer/build-visualizer.js 2>&1 | tail -1
node qa-qc-checker/build-qaqc.js 2>&1 | tail -1
cp drainage-calculator/storm-drain-design-calculator.html ../gh-pages-deploy/index.html
cp visualizer/storm-drain-visualizer.html ../gh-pages-deploy/visualizer.html
cp qa-qc-checker/qa-qc-checker.html ../gh-pages-deploy/qa-qc-checker.html
cd ../gh-pages-deploy
git status --short
```

If any of `index.html`, `visualizer.html`, `qa-qc-checker.html` is modified, commit + push:

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/../gh-pages-deploy
git add index.html visualizer.html qa-qc-checker.html
git commit -m "deploy: Chain C xlsx export parity

Calculator rebuild picks up the writer extraction (zero behavior
change). Visualizer rebuild adds the Export .xlsx toolbar button
and embeds the golden template bytes for the writer's
loadGoldenBase(). qa-qc-checker rebuild is incidental.

Source commits on main: 53043ba..<head>."
git push origin gh-pages 2>&1 | tail -3
```

- [ ] **Step 7: No commit** — Task 6 is docs + deploy only; previous commits already landed the code.

---

## Done when

- Visualizer toolbar shows **⤓ Export .xlsx**; click downloads a `.xlsx` that imports into the calculator without errors.
- `tests/` → 151 pass; `visualizer-tests/` → 168 pass; `qaqc-tests/` → 104; pytest → 145/5.
- Baseline `tests/baseline/engine-baseline.json` last-touched at `68fc63b`.
- `grep -c '<script src='` and `grep -c '*_PLACEHOLDER'` on every built file → 0.
- `docs/template_golden.xlsx` imports cleanly on both apps (pinned by the two new tests).
- HANDOFF + methodology doc reflect Chain C closure.
- Live at https://khnguyen88.github.io/SD-HH-calculator-vc-v1/ after the gh-pages push.

---

## Report rather than work around

1. **Calculator xlsx-round-trip test count changes after Task 1.** The extraction was supposed to be zero behavior change. A moved test means the writer's output drifted — diff the byte streams of pre/post `buildRobustWorkbook(state)` output on the seed example and find the delta before papering over it.
2. **`window.__TEMPLATE_GOLDEN_B64` is still the empty string after Task 2.** The visualizer build regex didn't match. Re-check the placeholder line — the dev HTML must have `<script>window.__TEMPLATE_GOLDEN_B64 = "";</script>` exactly as the regex expects.
3. **Visualizer export produces bytes that the shape reader refuses.** Either the adapter's defaults (`outletStructures`, `pipeMaterials`) aren't what the writer expected, or a required field is missing on the visualizer side. Fix the adapter, not the writer — the calculator's path must not change.
4. **The visualizer's built file jumps past 1.5 MB.** Something besides the golden template got re-embedded. Expected size is ~1.1 MB after the golden (692 KB + ~380 KB golden b64). Check for a second copy of SheetJS or a duplicated calc-engine inline.
5. **A `fromId` string ends up as `undefined` in the exported sheet.** The adapter didn't rename cleanly, or the sample has null structure ids. Inspect `buildStateForWriter(imported)` output directly — it should have `fromStructureId` on every pipe.

