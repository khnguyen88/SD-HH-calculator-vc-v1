# Spec 8b — QA/QC Checker App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A third standalone single-file offline HTML app that ingests a storm drain design file, recomputes it independently with the Spec 8a calc engine, tests it against a merged HEC-22 / MDSHA / MCDOT / PG County ruleset of 38 rules, and emits a findings report (screen + printable sheet + standalone xlsx) that a reviewer can sign and attach.

**Architecture:** A one-way chain of four separable stages — **read** (`__xlsxShapeReader`), **compute** (`__calcEngine` via a thin adapter), **judge** (`__qaqcRules`, pure: model + recomputed → `findings[]`), **present** (the app shell). The rules module has no DOM and no SheetJS access, so the entire ruleset is unit-testable in Node. The reviewed file is never modified.

**Tech Stack:** Plain `<script>` modules attaching one global each, inlined at build time by `qa-qc-checker/build-qaqc.js` (mirroring `visualizer/build-visualizer.js`). SheetJS for xlsx read/write. `node --test` for the suite. No framework, no build toolchain beyond the inline script.

**Spec:** `docs/superpowers/specs/2026-11-28-spec8b-qaqc-checker-design.md`

**Prerequisite:** **Spec 8a must be complete and verified.** `drainage-calculator/lib/calc-engine.js` must exist, expose `window.__calcEngine` with `setState`/`getState`, and all three existing suites must be green (98 / 133 / 87+5). The `RCP-*` rules compare stored design values against this engine; if 8a drifted, every `RCP-*` row becomes a false positive and reviewers will learn to ignore the whole category. Do not start 8b against an unverified engine.

---

## Orientation — read this before Task 1

**The three rules that will cost you the most time if you miss them:**

1. **Never hand-edit `qa-qc-checker/qa-qc-checker.html`.** It is generated. Edit
   `qa-qc-checker-dev.html` and run `node qa-qc-checker/build-qaqc.js`. This mirrors the calculator
   and visualizer conventions exactly (CLAUDE.md).

2. **The built file must be one self-contained offline HTML.** No CDN, no `<script src=`, no
   internet. Non-negotiable. The dev file loads its modules by `src` for a fast edit loop; the build
   inlines them.

3. **Excel export MUST use `bookSST: true`** (calculator spec §B.1). Without it the file is
   spec-invalid. This applies to the xlsx findings report in Task 14.

**The checker is read-only, forever.** It reports; it never fixes. The moment it offers to correct a
finding it becomes a second design tool with a second source of truth, and the two will diverge.
This is Spec 8b risk 5 and it is the easiest scope creep in this project to rationalize.

**Thresholds gate the code, not the reverse.** Task 1 produces the citation table and **no threshold
may be written into code until that table backs it with a document, section, and page.** The spec
contains a table of *proposed* starting values explicitly labelled unverified — they exist to frame
Task 1 and must not be copied into any rule. A wrong baked-in threshold is worse than no checker,
because reviewers trust confident output (risk 1).

### Two deliberate corrections to the spec's file layout

The spec's architecture diagram is right; its file list is incomplete. Two modules are needed, not
one, and the plan adds both:

| File | Why the spec's layout needs it |
|---|---|
| `qa-qc-checker/lib/qaqc-adapter.js` | The shape reader's model and the calc engine's `state` are **different shapes with different field names**. The reader returns pipes keyed by *label* (`fromId: "I-3"`); the engine's state keys pipes by *internal id* (`fromStructureId: 7`). Something must translate, and if that something lives in the app shell it cannot be tested in Node — which is exactly where the risk is. |
| `qa-qc-checker/lib/qaqc-recompute.js` | Driving `__calcEngine` over a whole model to produce the `recomputed` bundle depends only on the engine — no DOM, no SheetJS. Putting it in the shell would make the `RCP-*` rules' only input untestable. |

Both stay out of `qaqc-rules.js`, which remains genuinely pure. The resulting chain:

```
xlsx/json ─▶ __xlsxShapeReader ─▶ model
                                    ├─▶ __qaqcAdapter ─▶ engine state ─▶ __qaqcRecompute ─▶ recomputed
                                    │                                                          │
                                    └──────────────────────┬───────────────────────────────────┘
                                                           ▼
                                                     __qaqcRules  (pure)
                                                           ▼
                                                      app shell
```

### The canonical model — verified, not assumed

Read from `drainage-calculator/lib/xlsx-shape-reader.js` (lines 36-156). Every rule in this plan is
written against these exact field names:

```js
{
  _shape: "simple" | "robust" | "legacy-native",
  pipes: [{
    fromId, toId,            // STRING LABELS, e.g. "I-3" / "MH-4"
    size,                    // inches, may be "" or a string
    width, shape, barrelCount,
    length, usInvert, dsInvert, angle, n,
    _structureType, _rim, _inflowAngle1, _inflowAngle2, _capturedQOverride,
  }],
  structures: [{ structureId, type, rim, capturedQOverride }],
  drainage:   [{ structureId, area, C, tc }],
  config: { junctionAngleRule, hglCrownCeilingRule, hglMethod,
            projectName, templateShape, contractVersion },
  hydraulics: { jurisdiction, pipeStorm },
  // robust shape only:
  tr55Segments, outletStructures, outletDevices, rainfallSettings,
}
```

**Three facts about this model that shape the rules:**

- **Empty cells are `""`, not `undefined` or `0`.** A rule that does `if (!p.usInvert)` treats a
  legitimate invert of `0.00` as missing. Every rule must coerce through the `num()` helper in
  Task 2 and test for `Number.isFinite`, never truthiness.
- **`structures` is derived, never read directly.** The reader synthesizes one structure per unique
  `fromId`/`toId` and infers `type: "outfall"` for any structure that appears only as a `toId`
  (lines 97-103). So GEO-010 ("zero or multiple outfalls") is checking the *topology*, not a field
  someone typed — a design with two terminal nodes produces two outfalls automatically.
- **`legacy-native` and `simple` shapes have no `Config` sheet,** so `config` arrives at its
  hardcoded defaults (lines 128-135). The `INT-*` rules must degrade to `info` here rather than
  asserting a default is a real value. That is Spec 8b decision 9 and test group 4.

### The engine's state shape — verified

Read from `storm-drain-design-calculator-dev.html` line 1538. The adapter in Task 3 targets this:

```js
{
  project: "string",
  drainage: [{ id, structureId, desc, area, C, iOverride, tc, cf, tcMethod, tr55:{segments:[]} }],
  structures: [{ id, structureId, desc, drainageAreaId, type, forceElev, startElev, rim }],
  pipes: [{ id, fromStructureId, toStructureId,   // ← INTERNAL IDS, not labels
            angle, shape, size, n, slope, length,
            upstreamInvert, downstreamInvert }],
  kb: ..., pipeMaterials: ..., rainfall: ...,
  hydraulics: { hglMethod, junctionAngleRule, hglCrownCeilingRule },
}
```

The label→id translation is the adapter's entire reason for existing, and getting it wrong produces
a model that computes plausible numbers for the wrong network — a silent false pass (risk 4).

---

## File Structure

| File | Responsibility |
|---|---|
| `qa-qc-checker/qa-qc-checker-dev.html` | App shell: import UI, findings render, print view, xlsx export. **Edit this one.** |
| `qa-qc-checker/qa-qc-checker.html` | Built output. Generated; never hand-edited. |
| `qa-qc-checker/build-qaqc.js` | Inlines SheetJS → calc-engine → xlsx-shape-reader → adapter → recompute → rules. Throws on any missing marker. |
| `qa-qc-checker/lib/qaqc-rules.js` | `window.__qaqcRules` — rule registry + the dumb iterator. Pure. No DOM, no SheetJS, no engine. |
| `qa-qc-checker/lib/qaqc-adapter.js` | `window.__qaqcAdapter` — canonical model → engine state. Pure. |
| `qa-qc-checker/lib/qaqc-recompute.js` | `window.__qaqcRecompute` — drives `__calcEngine` over a model, returns the `recomputed` bundle. Depends on the engine only. |
| `qa-qc-checker/qaqc-tests/` | `node --test` suite. Mirrors `visualizer/visualizer-tests/`. |
| `docs/template-analysis/qaqc-rule-citations.md` | One row per rule: threshold, document, section, page. **Gates all threshold code.** |

Six source files instead of the spec's three, for one reason: each is independently testable in Node
without a browser. The alternative — a fat app shell — pushes the adapter and the recompute driver
behind a DOM boundary, which is where the highest-risk logic would become hardest to test.

---

### Task 1: Citation table — the gate

No rule thresholds may be written until this exists. This is the long pole and the highest-risk item
to rush (spec risk 1).

**Files:**
- Create: `docs/template-analysis/qaqc-rule-citations.md`

**Sources — all already in the repo:**

| Path | Governs |
|---|---|
| `docs/MDOTSHADrainageManual.pdf` | MDSHA — dominant on conflict |
| `docs/MCDrainageDesignCriteria10thRevised1Final.pdf` | MCDOT — dominant on the junction-angle rule (§4.3.2.3) |
| `docs/hif24006-hec22_v4.pdf` | HEC-22 v4 |
| `docs/dcv4552_design-review-checklist-storm-drain-and-paving-pdf.pdf` | PG County review checklist → the `CHK-*` rules |
| `docs/dcv4782_stormwater-management-design-manual-pdf.pdf` + `docs/dcv4783_appendices-pdf.pdf` | PG County SWM manual |

- [ ] **Step 1: Create the table skeleton with every rule ID**

Write `docs/template-analysis/qaqc-rule-citations.md` with this header and one row per rule needing
a threshold (all 11 `HYD-*`, the 6 `RCP-*`, plus `GEO-011` for the C range and `HYD-003` for minimum
size). `GEO-*` physics rules and `CHK-*`/`INT-*` completeness rules need a *source* but not a
numeric threshold — give them a row with `n/a` in the threshold columns so the table proves they
were considered rather than forgotten.

```markdown
# QA/QC Rule Citations

Every threshold baked into `qa-qc-checker/lib/qaqc-rules.js` traces to a row here.
A rule with no row has no business having a number in it.

**Rule catalog version:** 1.0.0

| Rule | Warn | Fail | Source document | Section | Page | Notes |
|---|---|---|---|---|---|---|
| GEO-001 | n/a | any rise | physics | — | — | D/S invert above U/S invert. No manual states this; it is impossible. |
| HYD-001 | | | | | | min velocity, self-cleansing |
...
```

- [ ] **Step 2: Extract the thresholds**

Read the source PDFs for each row. Record the **actual value, document, section, and page.** Where
sources disagree, record *every* value and note which governs and why — MDSHA/MoCo wins by default,
consistent with the existing `junctionAngleRule` default of `smaller-loss` and with MCDOT §4.3.2.3
mandating the controlling-angle procedure (HEC-22's flow-weighted approach is a documented
difference, not a bug).

**HYD-005 (minimum cover) is deliberately unspecified in the design.** It varies most by
jurisdiction and loading condition. It must come out of the documents, not from recollection. If the
sources give a range conditioned on loading, record the range and the condition, then implement the
*governing* (most conservative) value with the condition in the finding's `detail`.

- [ ] **Step 3: Mark anything you could not source**

If a threshold cannot be found in any document, write `UNSOURCED` in the row and leave the rule
unimplemented. An unimplemented rule is honest; a guessed threshold is not. Report the list of
`UNSOURCED` rows at the end of this task — that list is a decision for the user, not for you.

- [ ] **Step 4: Commit**

```bash
git add docs/template-analysis/qaqc-rule-citations.md
git commit -m "docs(qaqc): add rule citation table sourcing every threshold"
```

---

### Task 2: Rules module scaffold + the iterator + first rule (TDD)

Build the machinery with exactly one rule in it, prove it works, then add the other 37. Doing it the
other way round means debugging 38 rules and an untested iterator simultaneously.

**Files:**
- Create: `qa-qc-checker/lib/qaqc-rules.js`
- Create: `qa-qc-checker/qaqc-tests/package.json`
- Create: `qa-qc-checker/qaqc-tests/_model.js` (fixture builder)
- Create: `qa-qc-checker/qaqc-tests/engine.test.js`
- Create: `qa-qc-checker/qaqc-tests/geo.test.js`

- [ ] **Step 1: Create the test package**

`qa-qc-checker/qaqc-tests/package.json`:

```json
{
  "name": "qa-qc-checker-tests",
  "version": "1.0.0",
  "private": true,
  "type": "commonjs",
  "scripts": {
    "test": "node --test"
  },
  "dependencies": {
    "jsdom": "^24.0.0",
    "xlsx": "^0.18.5"
  }
}
```

```bash
cd qa-qc-checker/qaqc-tests && npm install
```

`type: "commonjs"` and jsdom `^24` match `visualizer/visualizer-tests/package.json` exactly. Do not
modernize either here — a version skew between the two suites is a debugging trap for no benefit.

- [ ] **Step 2: Write the fixture builder**

`qa-qc-checker/qaqc-tests/_model.js` — a valid, fully-populated model that every rule *passes*, plus
a helper to break one thing. Every per-rule test starts from clean and plants one defect, so a
finding can only come from the defect.

```js
"use strict";

// A clean two-inlet / one-junction / one-outfall network that passes every rule.
// Field names mirror lib/xlsx-shape-reader.js exactly.
function cleanModel(){
  return {
    _shape: "robust",
    pipes: [
      { fromId:"I-1", toId:"MH-1", size:18, width:"", shape:"circular", barrelCount:1,
        length:120, usInvert:312.50, dsInvert:311.90, angle:30, n:0.013,
        _structureType:"inlet", _rim:318.00, _inflowAngle1:"", _inflowAngle2:"",
        _capturedQOverride:"" },
      { fromId:"I-2", toId:"MH-1", size:18, width:"", shape:"circular", barrelCount:1,
        length:100, usInvert:312.40, dsInvert:311.90, angle:90, n:0.013,
        _structureType:"inlet", _rim:317.50, _inflowAngle1:"", _inflowAngle2:"",
        _capturedQOverride:"" },
      { fromId:"MH-1", toId:"OUT-1", size:24, width:"", shape:"circular", barrelCount:1,
        length:150, usInvert:311.90, dsInvert:311.10, angle:0, n:0.013,
        _structureType:"manhole", _rim:316.80, _inflowAngle1:30, _inflowAngle2:90,
        _capturedQOverride:"" },
    ],
    structures: [
      { structureId:"I-1",   type:"inlet",   rim:318.00, capturedQOverride:"" },
      { structureId:"I-2",   type:"inlet",   rim:317.50, capturedQOverride:"" },
      { structureId:"MH-1",  type:"manhole", rim:316.80, capturedQOverride:"" },
      { structureId:"OUT-1", type:"outfall", rim:"",     capturedQOverride:"" },
    ],
    drainage: [
      { structureId:"I-1", area:0.80, C:0.65, tc:9.0 },
      { structureId:"I-2", area:0.60, C:0.70, tc:8.0 },
    ],
    config: {
      junctionAngleRule:"smaller-loss", hglCrownCeilingRule:"crown-plus-1ft",
      hglMethod:"HEC-22 EGL (d/s crown floor)",
      projectName:"Test Project", templateShape:"robust", contractVersion:2,
    },
    hydraulics: { jurisdiction:"MCDOT", pipeStorm:"10yr" },
    tr55Segments: [], outletStructures: [], outletDevices: [],
    rainfallSettings: { "Rainfall Source":"MDSHA", "Design Storm":"10yr",
                        "Designer":"KN", "Date":"2026-11-28",
                        "Tailwater Condition":"free outfall" },
  };
}

// Deep-clone then mutate, so a test can never leak state into the next one.
function withDefect(mutate){
  const m = JSON.parse(JSON.stringify(cleanModel()));
  mutate(m);
  return m;
}

// Matching clean recompute bundle — stored values and recomputed agree exactly,
// so every RCP rule passes until a test perturbs one side.
function cleanRecomputed(model){
  const m = model || cleanModel();
  return {
    pipes: m.pipes.map(p => ({
      fromId:p.fromId, toId:p.toId,
      designQ: 4.00, qFull: 9.00, velocity: 5.00,
      hgl: Number(p.dsInvert) + 1.00,
    })),
    drainage: m.drainage.map(d => ({
      structureId:d.structureId, tc:Number(d.tc), intensity:5.50, q:4.00,
    })),
    structures: m.structures.map(s => ({
      structureId:s.structureId, hgl:313.00, egl:313.20, loss:0.10,
    })),
    stored: {
      pipes: m.pipes.map(() => ({ designQ:4.00, qFull:9.00, velocity:5.00, hgl:null })),
      drainage: m.drainage.map(d => ({ tc:Number(d.tc), intensity:5.50, q:4.00 })),
    },
  };
}

module.exports = { cleanModel, withDefect, cleanRecomputed };
```

**Why `recomputed` carries a `stored` sub-object:** an `RCP-*` rule compares two numbers, and both
have to come from somewhere the rules module can see. The stored side is read out of the file by the
recompute driver (Task 5) at the same time it computes the live side, so the pairing is established
once, in one place, rather than re-derived inside six rules.

- [ ] **Step 3: Write the failing iterator test**

`qa-qc-checker/qaqc-tests/engine.test.js`:

```js
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { cleanModel, withDefect, cleanRecomputed } = require("./_model.js");
const rulesSrc = require("../lib/qaqc-rules.js");

test("exposes a catalog version and a rule array", () => {
  assert.match(rulesSrc.CATALOG_VERSION, /^\d+\.\d+\.\d+$/);
  assert.ok(Array.isArray(rulesSrc.rules));
  assert.ok(rulesSrc.rules.length > 0);
});

test("every rule declares id, category, title, citation, requires, eval", () => {
  for(const r of rulesSrc.rules){
    assert.match(r.id, /^(GEO|HYD|RCP|CHK|INT|PGC)-\d{3}$/, "bad id: " + r.id);
    assert.ok(["geometry","hydraulic","recompute","checklist","integrity"]
      .includes(r.category), r.id + " bad category: " + r.category);
    assert.ok(r.title && r.title.length > 0, r.id + " missing title");
    assert.ok(r.citation && r.citation.source, r.id + " missing citation.source");
    assert.ok(Array.isArray(r.requires), r.id + " missing requires[]");
    assert.equal(typeof r.eval, "function", r.id + " missing eval");
  }
});

test("rule ids are unique", () => {
  const seen = new Set();
  for(const r of rulesSrc.rules){
    assert.ok(!seen.has(r.id), "duplicate rule id: " + r.id);
    seen.add(r.id);
  }
});

test("a rule returning no findings produces exactly one pass row", () => {
  const out = rulesSrc.run(cleanModel(), cleanRecomputed());
  const geo1 = out.filter(f => f.ruleId === "GEO-001");
  assert.equal(geo1.length, 1);
  assert.equal(geo1[0].severity, "pass");
});

test("a missing required input produces an info row and never calls eval", () => {
  const m = withDefect(mm => { mm.pipes.forEach(p => { p.usInvert = ""; }); });
  const out = rulesSrc.run(m, cleanRecomputed(m));
  const geo1 = out.filter(f => f.ruleId === "GEO-001");
  assert.equal(geo1.length, 1);
  assert.equal(geo1[0].severity, "info");
  assert.match(geo1[0].detail, /not evaluated/i);
  assert.match(geo1[0].detail, /invUp/);
});

test("every finding conforms to the finding data model", () => {
  const out = rulesSrc.run(cleanModel(), cleanRecomputed());
  for(const f of out){
    assert.ok(f.ruleId, "missing ruleId");
    assert.ok(["fail","warn","info","pass"].includes(f.severity),
      f.ruleId + " bad severity: " + f.severity);
    assert.ok(f.category, f.ruleId + " missing category");
    assert.ok(f.target && f.target.kind && "id" in f.target,
      f.ruleId + " bad target");
    assert.ok(["pipe","structure","project"].includes(f.target.kind),
      f.ruleId + " bad target.kind");
    assert.ok(f.title, f.ruleId + " missing title");
    assert.ok(f.citation && f.citation.source, f.ruleId + " missing citation");
  }
});

test("an unknown requires key throws rather than silently passing", () => {
  const bogus = { id:"GEO-999", category:"geometry", title:"x",
    citation:{source:"x"}, requires:["notARealKey"], eval(){ return []; } };
  assert.throws(() => rulesSrc.runOne(bogus, cleanModel(), cleanRecomputed()),
    /unknown requires key/i);
});
```

- [ ] **Step 4: Run it to confirm it fails**

```bash
cd qa-qc-checker/qaqc-tests && npm test 2>&1 | tail -20
```

Expected: every test fails with `Cannot find module '../lib/qaqc-rules.js'`.

- [ ] **Step 5: Write the module with the iterator and GEO-001 only**

`qa-qc-checker/lib/qaqc-rules.js`:

```js
/* qaqc-rules.js — QA/QC rule registry and iterator.
   PURE: no DOM, no SheetJS, no calc engine. Receives the canonical model
   (see lib/xlsx-shape-reader.js) plus a recompute bundle; returns findings[].
   Exposes window.__qaqcRules in the browser, module.exports in Node. */
(function(){
  "use strict";

  const CATALOG_VERSION = "1.0.0";

  /* ---- numeric coercion ------------------------------------------------
     The reader yields "" for empty cells, so truthiness tests misread a
     legitimate 0.00. Everything numeric goes through num() and is checked
     with Number.isFinite. */
  function num(v){
    if(v === "" || v === null || v === undefined) return NaN;
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
  }
  const has = (v) => Number.isFinite(num(v));
  const f2 = (v) => num(v).toFixed(2);

  /* ---- input availability (Spec 8b decision 9) -------------------------
     One map, consulted by the iterator. A rule naming a key that is absent
     is never evaluated; the iterator emits the info row instead. This is
     why 38 rules contain no "if the data is missing" branches. */
  const AVAILABILITY = {
    pipes:      (m) => Array.isArray(m.pipes) && m.pipes.length > 0,
    structures: (m) => Array.isArray(m.structures) && m.structures.length > 0,
    drainage:   (m) => Array.isArray(m.drainage) && m.drainage.length > 0,
    invUp:      (m) => m.pipes.some(p => has(p.usInvert)),
    invDn:      (m) => m.pipes.some(p => has(p.dsInvert)),
    rim:        (m) => m.structures.some(s => has(s.rim)),
    size:       (m) => m.pipes.some(p => has(p.size)),
    length:     (m) => m.pipes.some(p => has(p.length)),
    mannings:   (m) => m.pipes.some(p => has(p.n)),
    angle:      (m) => m.pipes.some(p => has(p.angle)),
    area:       (m) => m.drainage.some(d => has(d.area)),
    cFactor:    (m) => m.drainage.some(d => has(d.C)),
    tc:         (m) => m.drainage.some(d => has(d.tc)),
    config:     (m) => !!m.config && m._shape === "robust",
    rainfall:   (m) => !!m.rainfallSettings
                       && Object.keys(m.rainfallSettings).length > 0,
    recomputed: (_m, r) => !!r && Array.isArray(r.pipes) && !!r.stored,
  };

  /* ---- finding constructors ------------------------------------------- */
  function finding(rule, severity, target, detail, expected, actual){
    return { ruleId: rule.id, severity, category: rule.category,
             target, title: rule.title, detail, expected, actual,
             citation: rule.citation };
  }
  const pipeTarget = (p) => ({ kind:"pipe", id: p.fromId + "→" + p.toId });
  const structTarget = (s) => ({ kind:"structure",
                                 id: s.structureId || String(s) });
  const projectTarget = () => ({ kind:"project", id:"project" });

  /* ---- the iterator — deliberately dumb ------------------------------- */
  function runOne(rule, model, recomputed){
    const missing = (rule.requires || []).filter(k => {
      const probe = AVAILABILITY[k];
      if(!probe) throw new Error("Unknown requires key: " + k);
      return !probe(model, recomputed);
    });
    if(missing.length){
      return [finding(rule, "info", projectTarget(),
        "Not evaluated — missing " + missing.join(", ") + ".",
        "—", "—")];
    }
    const found = rule.eval(model, recomputed) || [];
    if(found.length === 0){
      return [finding(rule, "pass", projectTarget(),
        "No exceptions found.", "—", "—")];
    }
    return found;
  }

  function run(model, recomputed, opts){
    const overlayKey = (opts && opts.overlay) || "none";
    const overlay = OVERLAYS[overlayKey];
    if(overlay === undefined){
      throw new Error("Unknown jurisdiction overlay: " + overlayKey);
    }
    const active = rules.concat(overlay);
    const out = [];
    for(const rule of active) out.push(...runOne(rule, model, recomputed));
    return out;
  }

  /* ===================== RULE REGISTRY ================================= */
  const rules = [
    { id: "GEO-001", category: "geometry",
      title: "Downstream invert above upstream invert",
      citation: { source: "physics", section: "—",
                  note: "No manual states this; gravity flow requires it." },
      requires: ["pipes", "invUp", "invDn"],
      eval(m){
        const out = [];
        for(const p of m.pipes){
          const up = num(p.usInvert), dn = num(p.dsInvert);
          if(!Number.isFinite(up) || !Number.isFinite(dn)) continue;
          if(dn > up){
            out.push(finding(this, "fail", pipeTarget(p),
              "U/S inv " + f2(up) + ", D/S inv " + f2(dn) + " — rises "
                + (dn - up).toFixed(2) + " ft over " + f2(p.length) + " ft.",
              "D/S invert < U/S invert",
              "+" + (dn - up).toFixed(2) + " ft"));
          }
        }
        return out;
      } },
  ];

  const OVERLAYS = { none: [] };

  const api = { CATALOG_VERSION, rules, run, runOne,
                AVAILABILITY, OVERLAYS, _num: num };
  if(typeof window !== "undefined") window.__qaqcRules = api;
  if(typeof module !== "undefined" && module.exports) module.exports = api;
})();
```

Three design points worth not undoing later:

- **A rule returns only exceptions.** The iterator synthesizes the `pass` row when a rule returns
  `[]`. Spec decision 4 requires pass rows so the report is a sign-off record; centralizing them
  means no rule has to remember.
- **`eval` is called as a method, so `this` is the rule.** That is how `finding(this, ...)` gets the
  id and citation without each rule repeating them. Do not convert these to arrow functions.
- **`per-pipe `continue` on non-finite values is not dead code.** `requires: ["invUp"]` only
  guarantees *some* pipe has an invert. A single blank row must be skipped, not reported as a
  reversal against `NaN`.

- [ ] **Step 6: Write the GEO-001 pair test**

`qa-qc-checker/qaqc-tests/geo.test.js` — start with just this rule; Task 3 appends the rest.

```js
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { cleanModel, withDefect, cleanRecomputed } = require("./_model.js");
const R = require("../lib/qaqc-rules.js");

function only(model, id){
  return R.run(model, cleanRecomputed(model)).filter(f => f.ruleId === id);
}

test("GEO-001 passes on a clean model", () => {
  const got = only(cleanModel(), "GEO-001");
  assert.equal(got.length, 1);
  assert.equal(got[0].severity, "pass");
});

test("GEO-001 fails when the downstream invert is higher", () => {
  const m = withDefect(mm => { mm.pipes[0].dsInvert = 312.95; });
  const got = only(m, "GEO-001");
  assert.equal(got.length, 1);
  assert.equal(got[0].severity, "fail");
  assert.equal(got[0].target.id, "I-1→MH-1");
  assert.match(got[0].actual, /\+0\.45 ft/);
});

test("GEO-001 ignores a pipe with a blank invert instead of reporting NaN", () => {
  const m = withDefect(mm => { mm.pipes[1].usInvert = ""; });
  const got = only(m, "GEO-001");
  assert.equal(got.length, 1);
  assert.equal(got[0].severity, "pass");
});

test("GEO-001 treats a 0.00 invert as present, not missing", () => {
  const m = withDefect(mm => {
    mm.pipes[0].usInvert = 0.00; mm.pipes[0].dsInvert = 0.50;
  });
  const got = only(m, "GEO-001");
  assert.equal(got[0].severity, "fail");
});
```

- [ ] **Step 7: Run the tests — expect green**

```bash
cd qa-qc-checker/qaqc-tests && npm test 2>&1 | tail -20
```

Expected: all tests in `engine.test.js` and `geo.test.js` pass.

If the "unknown requires key throws" test fails, you made `AVAILABILITY` lookups fall through to a
default instead of throwing. Do not. A typo'd `requires` key that silently resolves to "available"
turns a rule into a no-op that reports `pass` forever — the worst failure mode this app has.

- [ ] **Step 8: Commit**

```bash
git add qa-qc-checker/lib/qaqc-rules.js qa-qc-checker/qaqc-tests/
git commit -m "feat(qaqc): add rule registry, iterator, and GEO-001"
```

---

### Task 3: GEO-002 through GEO-012 (11 rules)

All `fail` severity. These are physically impossible or structurally invalid — not matters of
judgment, so there is no `warn` tier and no threshold to cite beyond the source document.

**Files:**
- Modify: `qa-qc-checker/lib/qaqc-rules.js` (append to the `rules` array)
- Modify: `qa-qc-checker/qaqc-tests/geo.test.js` (append pair tests)

- [ ] **Step 1: Write the pair tests first**

Append to `geo.test.js`. Each rule gets one passing and one tripping assertion — that pairing is
Spec 8b test group 1, and it is what catches a rule that never fires.

```js
test("GEO-002 fails on a non-positive slope", () => {
  // Equal inverts over a real length ⇒ slope 0.
  const m = withDefect(mm => { mm.pipes[0].dsInvert = mm.pipes[0].usInvert; });
  const got = only(m, "GEO-002");
  assert.equal(got[0].severity, "fail");
  assert.equal(only(cleanModel(), "GEO-002")[0].severity, "pass");
});

test("GEO-003 fails when an invert sits above the rim", () => {
  const m = withDefect(mm => { mm.structures[0].rim = 310.00; });
  assert.equal(only(m, "GEO-003")[0].severity, "fail");
  assert.equal(only(cleanModel(), "GEO-003")[0].severity, "pass");
});

test("GEO-004 fails on negative cover (crown above rim)", () => {
  // Rim 313.0, u/s inv 312.50, 18 in pipe ⇒ crown 314.00 > rim.
  const m = withDefect(mm => {
    mm.structures[0].rim = 313.00;
    mm.pipes[0]._rim = 313.00;
  });
  assert.equal(only(m, "GEO-004")[0].severity, "fail");
  assert.equal(only(cleanModel(), "GEO-004")[0].severity, "pass");
});

test("GEO-005 fails on a non-positive pipe length", () => {
  const m = withDefect(mm => { mm.pipes[2].length = 0; });
  assert.equal(only(m, "GEO-005")[0].severity, "fail");
  assert.equal(only(cleanModel(), "GEO-005")[0].severity, "pass");
});

test("GEO-006 fails when pipe size decreases downstream", () => {
  const m = withDefect(mm => { mm.pipes[2].size = 12; });
  const got = only(m, "GEO-006");
  assert.equal(got[0].severity, "fail");
  assert.equal(got[0].target.id, "MH-1→OUT-1");
  assert.equal(only(cleanModel(), "GEO-006")[0].severity, "pass");
});

test("GEO-007 fails on a dangling structure reference", () => {
  const m = withDefect(mm => { mm.pipes[0].toId = "GHOST-9"; });
  // The reader derives structures from pipe endpoints, so to make this a real
  // dangle the structure list must not contain the referenced id.
  assert.equal(only(m, "GEO-007")[0].severity, "fail");
  assert.equal(only(cleanModel(), "GEO-007")[0].severity, "pass");
});

test("GEO-008 fails on a duplicate structure ID", () => {
  const m = withDefect(mm => { mm.structures[1].structureId = "I-1"; });
  assert.equal(only(m, "GEO-008")[0].severity, "fail");
  assert.equal(only(cleanModel(), "GEO-008")[0].severity, "pass");
});

test("GEO-009 fails on a loop in the network graph", () => {
  const m = withDefect(mm => { mm.pipes[2].toId = "I-1"; });
  assert.equal(only(m, "GEO-009")[0].severity, "fail");
  assert.equal(only(cleanModel(), "GEO-009")[0].severity, "pass");
});

test("GEO-010 fails on zero outfalls", () => {
  const m = withDefect(mm => { mm.pipes[2].toId = "MH-1"; });
  assert.equal(only(m, "GEO-010")[0].severity, "fail");
});

test("GEO-010 fails on multiple outfalls", () => {
  const m = withDefect(mm => {
    mm.pipes.push({ fromId:"MH-1", toId:"OUT-2", size:24, width:"",
      shape:"circular", barrelCount:1, length:100, usInvert:311.90,
      dsInvert:311.20, angle:0, n:0.013, _structureType:"manhole",
      _rim:316.80, _inflowAngle1:"", _inflowAngle2:"",
      _capturedQOverride:"" });
    mm.structures.push({ structureId:"OUT-2", type:"outfall", rim:"",
      capturedQOverride:"" });
  });
  const got = only(m, "GEO-010");
  assert.equal(got[0].severity, "fail");
  assert.match(got[0].actual, /2 outfalls/);
  assert.equal(only(cleanModel(), "GEO-010")[0].severity, "pass");
});

test("GEO-011 fails when C is outside [0,1]", () => {
  const m = withDefect(mm => { mm.drainage[0].C = 1.4; });
  assert.equal(only(m, "GEO-011")[0].severity, "fail");
  assert.equal(only(cleanModel(), "GEO-011")[0].severity, "pass");
});

test("GEO-012 fails on a non-positive drainage area", () => {
  const m = withDefect(mm => { mm.drainage[1].area = 0; });
  assert.equal(only(m, "GEO-012")[0].severity, "fail");
  assert.equal(only(cleanModel(), "GEO-012")[0].severity, "pass");
});
```

- [ ] **Step 2: Run to confirm they fail**

```bash
cd qa-qc-checker/qaqc-tests && npm test 2>&1 | tail -30
```

Expected: 13 failures — each one `Cannot read properties of undefined (reading 'severity')`, because
`only()` returns an empty array for a rule that does not exist yet.

- [ ] **Step 3: Add two shared helpers above the registry**

Pipe size and the network graph are needed by several rules, so derive each once.

```js
  /* ---- shared derivations ---------------------------------------------
     Pipe "size" is the governing dimension in inches: diameter for circular,
     rise for everything else, with width tracked separately by the reader.
     Spec 7 added shape/width/barrelCount; a non-circular pipe's clear span
     is width, so area-equivalence comparisons use both. GEO-006 compares
     the governing dimension only, which is what the manuals specify. */
  function sizeIn(p){ return num(p.size); }
  function crownElev(p){
    const up = num(p.usInvert), d = sizeIn(p);
    if(!Number.isFinite(up) || !Number.isFinite(d)) return NaN;
    return up + d / 12;
  }

  /* Adjacency as from→[pipes], plus the sets needed for topology rules. */
  function graph(m){
    const out = Object.create(null);
    const froms = new Set(), tos = new Set();
    for(const p of m.pipes){
      if(!p.fromId || !p.toId) continue;
      (out[p.fromId] = out[p.fromId] || []).push(p);
      froms.add(p.fromId); tos.add(p.toId);
    }
    const terminals = [...tos].filter(id => !froms.has(id));
    return { out, froms, tos, terminals };
  }

  /* Depth-first cycle detection over the directed graph. Returns the first
     cycle found as an array of ids, or null. */
  function findCycle(m){
    const { out } = graph(m);
    const WHITE = 0, GREY = 1, BLACK = 2;
    const color = Object.create(null);
    const stack = [];
    let cycle = null;
    function visit(id){
      if(cycle) return;
      color[id] = GREY; stack.push(id);
      for(const p of (out[id] || [])){
        const nxt = p.toId;
        if(color[nxt] === GREY){
          cycle = stack.slice(stack.indexOf(nxt)).concat(nxt);
          return;
        }
        if((color[nxt] || WHITE) === WHITE) visit(nxt);
        if(cycle) return;
      }
      color[id] = BLACK; stack.pop();
    }
    for(const id of Object.keys(out)){
      if((color[id] || WHITE) === WHITE) visit(id);
      if(cycle) break;
    }
    return cycle;
  }
```

- [ ] **Step 4: Append the 11 rules to the registry**

```js
    { id: "GEO-002", category: "geometry", title: "Pipe slope is zero or negative",
      citation: { source: "MDSHA Drainage Manual", section: "Ch. 5",
                  note: "Gravity storm drain requires positive slope." },
      requires: ["pipes", "invUp", "invDn", "length"],
      eval(m){
        const out = [];
        for(const p of m.pipes){
          const up = num(p.usInvert), dn = num(p.dsInvert), L = num(p.length);
          if(![up, dn, L].every(Number.isFinite) || L <= 0) continue;
          const s = (up - dn) / L;
          if(s <= 0){
            out.push(finding(this, "fail", pipeTarget(p),
              "Fall " + (up - dn).toFixed(2) + " ft over " + f2(L)
                + " ft gives slope " + s.toFixed(5) + " ft/ft.",
              "slope > 0", s.toFixed(5) + " ft/ft"));
          }
        }
        return out;
      } },

    { id: "GEO-003", category: "geometry", title: "Pipe invert above structure rim",
      citation: { source: "physics", section: "—",
                  note: "A pipe cannot enter a structure above its own top." },
      requires: ["pipes", "structures", "invUp", "invDn", "rim"],
      eval(m){
        const rimOf = Object.create(null);
        for(const s of m.structures) rimOf[s.structureId] = num(s.rim);
        const out = [];
        for(const p of m.pipes){
          for(const [end, id, inv] of [["U/S", p.fromId, num(p.usInvert)],
                                       ["D/S", p.toId,  num(p.dsInvert)]]){
            const rim = rimOf[id];
            if(!Number.isFinite(rim) || !Number.isFinite(inv)) continue;
            if(inv > rim){
              out.push(finding(this, "fail", pipeTarget(p),
                end + " invert " + f2(inv) + " at " + id + " is above rim "
                  + f2(rim) + " (" + (inv - rim).toFixed(2) + " ft above).",
                "invert < rim", "+" + (inv - rim).toFixed(2) + " ft"));
            }
          }
        }
        return out;
      } },

    { id: "GEO-004", category: "geometry", title: "Pipe crown above rim (negative cover)",
      citation: { source: "MDSHA Drainage Manual", section: "Ch. 5",
                  note: "Cover is measured rim to crown; negative is invalid." },
      requires: ["pipes", "structures", "invUp", "rim", "size"],
      eval(m){
        const rimOf = Object.create(null);
        for(const s of m.structures) rimOf[s.structureId] = num(s.rim);
        const out = [];
        for(const p of m.pipes){
          const crown = crownElev(p), rim = rimOf[p.fromId];
          if(!Number.isFinite(crown) || !Number.isFinite(rim)) continue;
          if(crown > rim){
            out.push(finding(this, "fail", pipeTarget(p),
              "U/S crown " + f2(crown) + " (inv " + f2(p.usInvert) + " + "
                + f2(p.size) + " in) is above rim " + f2(rim) + ".",
              "crown < rim", (crown - rim).toFixed(2) + " ft above rim"));
          }
        }
        return out;
      } },

    { id: "GEO-005", category: "geometry", title: "Pipe length is zero or negative",
      citation: { source: "physics", section: "—", note: "—" },
      requires: ["pipes", "length"],
      eval(m){
        const out = [];
        for(const p of m.pipes){
          const L = num(p.length);
          if(!Number.isFinite(L)) continue;
          if(L <= 0){
            out.push(finding(this, "fail", pipeTarget(p),
              "Length is " + f2(L) + " ft.", "length > 0", f2(L) + " ft"));
          }
        }
        return out;
      } },

    { id: "GEO-006", category: "geometry", title: "Pipe size decreases downstream",
      citation: { source: "MDSHA Drainage Manual", section: "Ch. 5",
                  note: "Storm drains may not reduce in size in the "
                      + "direction of flow." },
      requires: ["pipes", "size"],
      eval(m){
        const { out: adj } = graph(m);
        const res = [];
        for(const p of m.pipes){
          const up = sizeIn(p);
          if(!Number.isFinite(up)) continue;
          for(const d of (adj[p.toId] || [])){
            const dn = sizeIn(d);
            if(!Number.isFinite(dn)) continue;
            if(dn < up){
              res.push(finding(this, "fail", pipeTarget(d),
                "Reduces from " + f2(up) + " in (" + p.fromId + "→" + p.toId
                  + ") to " + f2(dn) + " in downstream.",
                "downstream size ≥ upstream size",
                f2(up) + " in → " + f2(dn) + " in"));
            }
          }
        }
        return res;
      } },

    { id: "GEO-007", category: "geometry", title: "Dangling From/To structure reference",
      citation: { source: "physics", section: "—",
                  note: "Every pipe endpoint must resolve to a structure." },
      requires: ["pipes", "structures"],
      eval(m){
        const known = new Set(m.structures.map(s => s.structureId));
        const out = [];
        for(const p of m.pipes){
          for(const [end, id] of [["From", p.fromId], ["To", p.toId]]){
            if(!id){
              out.push(finding(this, "fail", pipeTarget(p),
                end + " structure is blank.", end + " populated", "(blank)"));
            } else if(!known.has(id)){
              out.push(finding(this, "fail", pipeTarget(p),
                end + " references \"" + id
                  + "\", which is not in the structure list.",
                end + " resolves to a structure", "\"" + id + "\" not found"));
            }
          }
        }
        return out;
      } },

    { id: "GEO-008", category: "geometry", title: "Duplicate structure ID",
      citation: { source: "physics", section: "—",
                  note: "Structure IDs are the network's primary key." },
      requires: ["structures"],
      eval(m){
        const count = Object.create(null);
        for(const s of m.structures){
          count[s.structureId] = (count[s.structureId] || 0) + 1;
        }
        return Object.keys(count).filter(id => count[id] > 1).map(id =>
          finding(this, "fail", { kind:"structure", id },
            "Structure ID \"" + id + "\" appears " + count[id] + " times.",
            "each ID appears once", count[id] + " occurrences"));
      } },

    { id: "GEO-009", category: "geometry", title: "Loop in the network graph",
      citation: { source: "physics", section: "—",
                  note: "Gravity networks are acyclic; a loop makes HGL "
                      + "and flow accumulation non-terminating." },
      requires: ["pipes"],
      eval(m){
        const cycle = findCycle(m);
        if(!cycle) return [];
        return [finding(this, "fail", projectTarget(),
          "Flow path returns to its start: " + cycle.join(" → ") + ".",
          "acyclic network", cycle.length - 1 + "-node loop")];
      } },

    { id: "GEO-010", category: "geometry", title: "Network has no single outfall",
      citation: { source: "MDSHA Drainage Manual", section: "Ch. 5",
                  note: "A storm drain system terminates at one outfall; "
                      + "multiple terminals are separate systems." },
      requires: ["pipes"],
      eval(m){
        const { terminals } = graph(m);
        if(terminals.length === 1) return [];
        if(terminals.length === 0){
          return [finding(this, "fail", projectTarget(),
            "Every structure has an outgoing pipe, so no outfall exists. "
              + "This usually means a loop (see GEO-009) or a missing "
              + "terminal segment.",
            "exactly 1 outfall", "0 outfalls")];
        }
        return [finding(this, "fail", projectTarget(),
          "Flow terminates at " + terminals.length + " structures: "
            + terminals.join(", ") + ". If these are separate systems, "
            + "review them as separate submissions.",
          "exactly 1 outfall", terminals.length + " outfalls")];
      } },

    { id: "GEO-011", category: "geometry", title: "Runoff coefficient outside [0, 1]",
      citation: { source: "MDSHA Drainage Manual", section: "Rational Method",
                  note: "C is a dimensionless fraction of rainfall." },
      requires: ["drainage", "cFactor"],
      eval(m){
        const out = [];
        for(const d of m.drainage){
          const c = num(d.C);
          if(!Number.isFinite(c)) continue;
          if(c < 0 || c > 1){
            out.push(finding(this, "fail", structTarget(d),
              "Runoff coefficient C = " + c.toFixed(3) + ".",
              "0 ≤ C ≤ 1", c.toFixed(3)));
          }
        }
        return out;
      } },

    { id: "GEO-012", category: "geometry", title: "Drainage area is zero or negative",
      citation: { source: "physics", section: "—", note: "—" },
      requires: ["drainage", "area"],
      eval(m){
        const out = [];
        for(const d of m.drainage){
          const a = num(d.area);
          if(!Number.isFinite(a)) continue;
          if(a <= 0){
            out.push(finding(this, "fail", structTarget(d),
              "Area is " + a.toFixed(3) + " ac.", "area > 0",
              a.toFixed(3) + " ac"));
          }
        }
        return out;
      } },
```

- [ ] **Step 5: Run the tests — expect green**

```bash
cd qa-qc-checker/qaqc-tests && npm test 2>&1 | tail -20
```

Expected: all `engine.test.js` and `geo.test.js` tests pass.

**If GEO-010's "zero outfalls" test also trips GEO-009,** that is correct behavior, not a bug — a
loop genuinely removes the terminal. The test asserts only on `GEO-010` rows, so both firing is
fine. Do not suppress one from the other; a reviewer seeing both learns more than a reviewer seeing
one.

- [ ] **Step 6: Commit**

```bash
git add qa-qc-checker/lib/qaqc-rules.js qa-qc-checker/qaqc-tests/geo.test.js
git commit -m "feat(qaqc): add GEO-002..GEO-012 geometry and topology rules"
```

---

### Task 4: Model → engine state adapter

**Files:**
- Create: `qa-qc-checker/lib/qaqc-adapter.js`
- Create: `qa-qc-checker/qaqc-tests/adapter.test.js`

The reader's model keys pipes by *label*; the engine's state keys them by *internal id*. This module
is the translation, and it is the single most dangerous piece of logic in the app: a wrong mapping
produces a model that computes plausible numbers for the wrong network, which surfaces as a silent
false pass (Spec 8b risk 4).

- [ ] **Step 1: Write the failing test**

`qa-qc-checker/qaqc-tests/adapter.test.js`:

```js
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { cleanModel, withDefect } = require("./_model.js");
const A = require("../lib/qaqc-adapter.js");

test("maps every structure, pipe, and drainage row", () => {
  const st = A.toEngineState(cleanModel());
  assert.equal(st.structures.length, 4);
  assert.equal(st.pipes.length, 3);
  assert.equal(st.drainage.length, 2);
});

test("pipe endpoints resolve to internal structure ids, not labels", () => {
  const m = cleanModel();
  const st = A.toEngineState(m);
  const byId = new Map(st.structures.map(s => [s.id, s.structureId]));
  for(let i = 0; i < m.pipes.length; i++){
    assert.equal(byId.get(st.pipes[i].fromStructureId), m.pipes[i].fromId,
      "pipe " + i + " fromStructureId mismapped");
    assert.equal(byId.get(st.pipes[i].toStructureId), m.pipes[i].toId,
      "pipe " + i + " toStructureId mismapped");
  }
});

test("computes slope from inverts and length", () => {
  const st = A.toEngineState(cleanModel());
  // (312.50 - 311.90) / 120 = 0.005
  assert.ok(Math.abs(st.pipes[0].slope - 0.005) < 1e-9);
});

test("links each drainage row to its structure by internal id", () => {
  const st = A.toEngineState(cleanModel());
  const byId = new Map(st.structures.map(s => [s.id, s.structureId]));
  assert.equal(byId.get(st.drainage[0].structureId === undefined
    ? null : st.structures.find(s => s.drainageAreaId === st.drainage[0].id).id),
    "I-1");
});

test("the outfall is force-elevated so the HGL walk has a start", () => {
  const st = A.toEngineState(cleanModel());
  const out = st.structures.find(s => s.structureId === "OUT-1");
  assert.equal(out.forceElev, true);
  assert.ok(Number.isFinite(Number(out.startElev)));
});

test("a dangling endpoint yields a null id rather than throwing", () => {
  const m = withDefect(mm => { mm.pipes[0].toId = "GHOST-9"; });
  const st = A.toEngineState(m);
  assert.equal(st.pipes[0].toStructureId, null);
});

test("blank numeric cells arrive as empty strings, not zeros", () => {
  const m = withDefect(mm => { mm.pipes[0].n = ""; });
  const st = A.toEngineState(m);
  assert.equal(st.pipes[0].n, "");
});

test("hglMethod is always hec22 after Spec 6", () => {
  const st = A.toEngineState(cleanModel());
  assert.equal(st.hydraulics.hglMethod, "hec22");
});
```

- [ ] **Step 2: Run to confirm it fails**

```bash
cd qa-qc-checker/qaqc-tests && npm test adapter.test.js 2>&1 | tail -10
```

Expected: `Cannot find module '../lib/qaqc-adapter.js'`.

- [ ] **Step 3: Write the adapter**

`qa-qc-checker/lib/qaqc-adapter.js`:

```js
/* qaqc-adapter.js — canonical model (lib/xlsx-shape-reader.js) → calc engine
   state (storm-drain-design-calculator-dev.html line 1538).
   PURE: no DOM, no SheetJS, no engine. Exposes window.__qaqcAdapter. */
(function(){
  "use strict";

  function keep(v){
    // Preserve "" for blanks. Coercing a blank to 0 would make the engine
    // compute a confident wrong answer instead of reporting nothing.
    if(v === "" || v === null || v === undefined) return "";
    const n = Number(v);
    return Number.isFinite(n) ? n : v;
  }

  function toEngineState(model){
    let seq = 1;
    const nextId = () => seq++;

    const idOf = Object.create(null);
    const structures = model.structures.map(s => {
      const id = nextId();
      idOf[s.structureId] = id;
      return {
        id, structureId: s.structureId, desc: "",
        drainageAreaId: "", type: String(s.type || "manhole").toLowerCase(),
        forceElev: false, startElev: "", rim: keep(s.rim),
      };
    });

    const drainage = model.drainage.map(d => ({
      id: nextId(), structureId: d.structureId, desc: "",
      area: keep(d.area), C: keep(d.C), iOverride: "",
      tc: keep(d.tc), cf: 1.0, tcMethod: "direct",
      tr55: { segments: [] },
    }));
    // The engine resolves a structure's inflow through drainageAreaId, so the
    // link is stored on the structure, not the drainage row.
    for(const d of drainage){
      const sid = idOf[d.structureId];
      const st = structures.find(s => s.id === sid);
      if(st) st.drainageAreaId = d.id;
    }

    const pipes = model.pipes.map(p => {
      const up = Number(p.usInvert), dn = Number(p.dsInvert),
            L  = Number(p.length);
      const slope = ([up, dn, L].every(Number.isFinite) && L > 0)
        ? (up - dn) / L : "";
      return {
        id: nextId(),
        fromStructureId: idOf[p.fromId] !== undefined ? idOf[p.fromId] : null,
        toStructureId:   idOf[p.toId]   !== undefined ? idOf[p.toId]   : null,
        angle: keep(p.angle),
        shape: String(p.shape || "circular").toLowerCase(),
        size: keep(p.size), width: keep(p.width),
        barrelCount: Number(p.barrelCount) > 0 ? Number(p.barrelCount) : 1,
        n: keep(p.n), slope,
        length: keep(p.length),
        upstreamInvert: keep(p.usInvert),
        downstreamInvert: keep(p.dsInvert),
      };
    });

    // The HGL walk needs a known starting elevation. Pin every outfall to its
    // own downstream invert — the free-outfall assumption. If the file states
    // a tailwater, the shell overrides this before recomputing.
    for(const st of structures){
      if(st.type !== "outfall") continue;
      const inbound = pipes.find(p => p.toStructureId === st.id);
      const inv = inbound ? Number(inbound.downstreamInvert) : NaN;
      if(Number.isFinite(inv)){ st.forceElev = true; st.startElev = inv; }
    }

    return {
      project: (model.config && model.config.projectName) || "(imported)",
      active: "overview", exportShape: model._shape || "simple",
      drainage, structures, pipes,
      kb: [], pipeMaterials: [],
      outletStructures: [], outletDevices: [], activeOutletId: "",
      inletSpacing: [], inletSpacingSettings: {},
      rainfall: buildRainfall(model),
      hydraulics: {
        // Spec 6: HGL method is always HEC-22.
        hglMethod: "hec22",
        junctionAngleRule:
          (model.config && model.config.junctionAngleRule) || "smaller-loss",
        hglCrownCeilingRule:
          (model.config && model.config.hglCrownCeilingRule)
            || "crown-plus-1ft",
      },
    };
  }

  function buildRainfall(model){
    const rs = model.rainfallSettings || {};
    return {
      source: rs["Rainfall Source"] || model.hydraulics?.jurisdiction
              || "MDSHA",
      jurisdiction: (model.hydraulics && model.hydraulics.jurisdiction)
                    || "MCDOT",
      designStorm: rs["Design Storm"]
                   || (model.hydraulics && model.hydraulics.pipeStorm)
                   || "10yr",
      custom: {}, noaa: null,
    };
  }

  const api = { toEngineState, buildRainfall };
  if(typeof window !== "undefined") window.__qaqcAdapter = api;
  if(typeof module !== "undefined" && module.exports) module.exports = api;
})();
```

**Two decisions in here that are not obvious and must not be "simplified":**

- **`keep()` preserves `""`.** Coercing a blank to `0` is the single easiest way to turn "no data"
  into a confident wrong answer. A blank Manning's `n` must stay blank so the engine returns nothing
  and the `requires` gate reports `info` — not so it computes capacity with `n = 0` and reports a
  spectacular pass.
- **Outfalls are force-elevated to their inbound invert.** The engine's HGL walk needs a starting
  elevation; without one, every HGL value is `null` and all six `RCP-*` rules degrade to `info`. The
  free-outfall assumption is stated in the finding detail so the reviewer can see it was assumed.

- [ ] **Step 4: Run the tests — expect green**

```bash
cd qa-qc-checker/qaqc-tests && npm test adapter.test.js 2>&1 | tail -10
```

Expected: 8 pass.

- [ ] **Step 5: Commit**

```bash
git add qa-qc-checker/lib/qaqc-adapter.js qa-qc-checker/qaqc-tests/adapter.test.js
git commit -m "feat(qaqc): add canonical-model to calc-engine state adapter"
```

---

### Task 5: Recompute driver

**Files:**
- Create: `qa-qc-checker/lib/qaqc-recompute.js`
- Create: `qa-qc-checker/qaqc-tests/recompute.test.js`

This module drives `__calcEngine` over an entire model and returns the `recomputed` bundle the
`RCP-*` and `HYD-*` rules consume. It depends on the engine only — no DOM, no SheetJS — so it is
fully testable in Node by loading `calc-engine.js` directly.

**The engine function signatures, verified from the dev HTML:**

| Function | Signature | Returns |
|---|---|---|
| `calcPipeRow(row)` | one engine-state pipe | `{ areaSf, equivDiamIn, Qfull, V, designQ, pass }` |
| `calcDrainageRow(row)` | one engine-state drainage row | `{ CA, cf, A, C, Qs, storms, designQ, iOverridden }` |
| `computeStructureCalc(structureId, seen, stormOverride)` | **internal id**, a `Set`, optional storm | `{ structure, totalFlow, elevation, egl, Hf, Hb, kb, Vout, vhOut, crown, pinned, crownPass, rimPass, warnings, … }` |

Two traps in that table: `computeStructureCalc` takes the **internal id**, not the label, and its
`seen` argument must be a **fresh `Set` per call** — reusing one across structures makes the
recursion think it has already visited them and returns `NaN` elevations.

- [ ] **Step 1: Write the failing test**

`qa-qc-checker/qaqc-tests/recompute.test.js`:

```js
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const fs = require("node:fs");
const { cleanModel } = require("./_model.js");
const A = require("../lib/qaqc-adapter.js");

// The engine is a browser script attaching window.__calcEngine. Give it a
// window, evaluate it, and pull the global back out.
function loadEngine(){
  const src = fs.readFileSync(path.join(__dirname, "..", "..",
    "drainage-calculator", "lib", "calc-engine.js"), "utf8");
  const sandbox = { window: {} };
  new Function("window", src)(sandbox.window);
  assert.ok(sandbox.window.__calcEngine, "calc-engine did not attach");
  return sandbox.window.__calcEngine;
}

const engine = loadEngine();
const RC = require("../lib/qaqc-recompute.js");

test("returns one recomputed row per pipe, in model order", () => {
  const m = cleanModel();
  const r = RC.recompute(m, A.toEngineState(m), engine);
  assert.equal(r.pipes.length, m.pipes.length);
  assert.equal(r.pipes[0].fromId, "I-1");
  assert.equal(r.pipes[2].toId, "OUT-1");
});

test("computes finite capacity and velocity for every pipe", () => {
  const m = cleanModel();
  const r = RC.recompute(m, A.toEngineState(m), engine);
  for(const p of r.pipes){
    assert.ok(Number.isFinite(p.qFull), p.fromId + " qFull not finite");
    assert.ok(p.qFull > 0, p.fromId + " qFull not positive");
    assert.ok(Number.isFinite(p.velocity), p.fromId + " velocity not finite");
  }
});

test("resolves a finite HGL elevation at every structure", () => {
  const m = cleanModel();
  const r = RC.recompute(m, A.toEngineState(m), engine);
  for(const s of r.structures){
    assert.ok(Number.isFinite(s.hgl),
      s.structureId + " HGL not finite — check the outfall pin");
  }
});

test("uses a fresh seen-set per structure", () => {
  // If seen were shared, later structures would short-circuit to NaN.
  const m = cleanModel();
  const r = RC.recompute(m, A.toEngineState(m), engine);
  const finite = r.structures.filter(s => Number.isFinite(s.hgl)).length;
  assert.equal(finite, m.structures.length);
});

test("carries the stored side alongside the recomputed side", () => {
  const m = cleanModel();
  const r = RC.recompute(m, A.toEngineState(m), engine);
  assert.ok(r.stored, "missing stored bundle");
  assert.equal(r.stored.pipes.length, m.pipes.length);
  assert.equal(r.stored.drainage.length, m.drainage.length);
});

test("restores the engine's previous state so callers are not surprised", () => {
  const m = cleanModel();
  const before = engine.getState();
  RC.recompute(m, A.toEngineState(m), engine);
  assert.strictEqual(engine.getState(), before);
});
```

- [ ] **Step 2: Run to confirm it fails**

```bash
cd qa-qc-checker/qaqc-tests && npm test recompute.test.js 2>&1 | tail -10
```

Expected: `Cannot find module '../lib/qaqc-recompute.js'`.

- [ ] **Step 3: Write the driver**

`qa-qc-checker/lib/qaqc-recompute.js`:

```js
/* qaqc-recompute.js — drives __calcEngine over a whole model and returns the
   recompute bundle the RCP-* and HYD-* rules consume.
   Depends on the calc engine only — no DOM, no SheetJS.
   Exposes window.__qaqcRecompute. */
(function(){
  "use strict";

  function num(v){
    if(v === "" || v === null || v === undefined) return NaN;
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
  }

  function recompute(model, engineState, engine){
    const eng = engine
      || (typeof window !== "undefined" && window.__calcEngine);
    if(!eng) throw new Error("calc-engine not available");

    // The engine reads one module-scoped state. Swap ours in, compute, and
    // put the caller's back — otherwise checking a file would silently
    // repoint the engine for everything else on the page.
    const prev = eng.getState();
    eng.setState(engineState);
    try {
      const pipes = engineState.pipes.map((row, i) => {
        const src = model.pipes[i];
        const c = eng.calcPipeRow(row) || {};
        return {
          fromId: src.fromId, toId: src.toId,
          designQ: num(c.designQ), qFull: num(c.Qfull),
          velocity: num(c.V), areaSf: num(c.areaSf),
          equivDiamIn: num(c.equivDiamIn),
          capacityPass: c.pass === true,
          hgl: NaN, // filled from the structure walk below
        };
      });

      const drainage = engineState.drainage.map((row, i) => {
        const src = model.drainage[i];
        const c = eng.calcDrainageRow(row) || {};
        return {
          structureId: src.structureId,
          tc: num(row.tc), CA: num(c.CA),
          q: num(c.designQ),
          // Intensity is i = Q / (cf·CA); the engine does not return it
          // directly, and recomputing it from the lookup would duplicate
          // the engine's storm-selection logic.
          intensity: (num(c.CA) > 0 && num(c.cf) > 0)
            ? num(c.designQ) / (num(c.cf) * num(c.CA)) : NaN,
        };
      });

      const structures = engineState.structures.map((st, i) => {
        const src = model.structures[i];
        // Fresh Set per call: a shared one makes the recursion believe it
        // already visited these structures and return NaN.
        const c = eng.computeStructureCalc(st.id, new Set()) || {};
        return {
          structureId: src.structureId,
          hgl: num(c.elevation), egl: num(c.egl),
          loss: num(c.Hb), friction: num(c.Hf), kb: num(c.kb),
          totalFlow: num(c.totalFlow),
          crown: num(c.crown), crownAssumed: c.crownAssumed === true,
          pinned: c.pinned === true,
          crownPass: c.crownPass, rimPass: c.rimPass,
          warnings: c.warnings || [],
        };
      });

      // A pipe's HGL is the elevation at its upstream structure — that is
      // the value plotted and the value the manuals compare against rim.
      const hglByStruct = Object.create(null);
      for(const s of structures) hglByStruct[s.structureId] = s.hgl;
      for(const p of pipes) p.hgl = hglByStruct[p.fromId];

      return { pipes, drainage, structures, stored: readStored(model) };
    } finally {
      eng.setState(prev);
    }
  }

  /* The stored side of every RCP comparison. Pairing both sides here, once,
     keeps six rules from re-deriving where a stored value lives. A file that
     carries no cached value yields NaN, which makes the rule report info
     rather than a spurious divergence. */
  function readStored(model){
    const rs = model.rainfallSettings || {};
    return {
      pipes: model.pipes.map(p => ({
        designQ: num(p.storedDesignQ), qFull: num(p.storedQFull),
        velocity: num(p.storedVelocity), hgl: num(p.storedHgl),
      })),
      drainage: model.drainage.map(d => ({
        tc: num(d.tc), intensity: num(d.storedIntensity), q: num(d.storedQ),
      })),
      rainfallSource: rs["Rainfall Source"] || "",
      designStorm: rs["Design Storm"]
                   || (model.hydraulics && model.hydraulics.pipeStorm) || "",
    };
  }

  const api = { recompute, readStored };
  if(typeof window !== "undefined") window.__qaqcRecompute = api;
  if(typeof module !== "undefined" && module.exports) module.exports = api;
})();
```

**On `stored*` fields being absent from the reader's model.** They are, today. The shape reader
pulls geometry and inputs but not the cached computed columns. `readStored` therefore yields `NaN`
for most quantities, which makes the matching `RCP-*` rule report `info` — "not evaluated — missing
stored value" — rather than inventing a comparison. That is honest and correct behavior for v1.

Extending the reader to pull cached computed columns from `STORM DRAIN COMPS` would make four more
`RCP-*` rules live. It is deliberately **not** in this plan: it changes a module shared by the
calculator and the visualizer, which means re-verifying 133 visualizer tests for a change that
benefits only this app. Record it as follow-on work in Task 16 and get it agreed before doing it.

The one stored value that *is* available today is `tc` (read from `C_FACTOR` column V), so
`RCP-004` is live in v1 while `RCP-001/002/003/005/006` largely report `info` until the reader is
extended. Say this plainly in the UI (Task 12) — a reviewer must not read `info` as `pass`.

- [ ] **Step 4: Run the tests — expect green**

```bash
cd qa-qc-checker/qaqc-tests && npm test recompute.test.js 2>&1 | tail -10
```

Expected: 6 pass.

If `loadEngine()` throws, read the error before adapting the harness. `new Function("window", src)`
works only because `calc-engine.js` is a plain IIFE that touches nothing but `window`. If 8a left a
`document` reference in the module, this throws — and that is a **Spec 8a defect**, not a test
problem. Report it rather than adding a jsdom shim here; the engine's whole purpose is to be
consumable without a DOM.

- [ ] **Step 5: Commit**

```bash
git add qa-qc-checker/lib/qaqc-recompute.js \
        qa-qc-checker/qaqc-tests/recompute.test.js
git commit -m "feat(qaqc): add calc-engine recompute driver"
```

---

### Task 6: HYD-001 through HYD-011 (11 rules)

**Files:**
- Modify: `qa-qc-checker/lib/qaqc-rules.js`
- Create: `qa-qc-checker/qaqc-tests/hyd.test.js`

**Gate:** every numeric threshold below must already appear in
`docs/template-analysis/qaqc-rule-citations.md` with a document, section, and page. The constants in
this task's code are written as named `THRESHOLDS` entries so there is exactly one place to put the
sourced values and exactly one place to audit them.

- [ ] **Step 1: Add the threshold block, sourced from Task 1**

Insert above the registry in `qaqc-rules.js`. Replace each `FROM_CITATION_TABLE` with the value from
your Task 1 row **and update the trailing comment to name the document and section.** Do not leave a
`FROM_CITATION_TABLE` in the committed file — the Task 7 test asserts none remain.

```js
  /* ---- thresholds ------------------------------------------------------
     Every number here traces to a row in
     docs/template-analysis/qaqc-rule-citations.md. Changing one without
     changing that row is how this app starts lying to reviewers. */
  const T = {
    vMinWarn:      FROM_CITATION_TABLE, // fps — <doc> <section>
    vMinFail:      FROM_CITATION_TABLE,
    vMaxWarn:      FROM_CITATION_TABLE,
    vMaxFail:      FROM_CITATION_TABLE,
    sizeMinWarnIn: FROM_CITATION_TABLE, // in
    sizeMinFailIn: FROM_CITATION_TABLE,
    coverMinWarnFt:FROM_CITATION_TABLE, // ft — HYD-005, condition-dependent
    coverMinFailFt:FROM_CITATION_TABLE,
    tcMinWarnMin:  FROM_CITATION_TABLE, // min
    hglRimWarnFt:  FROM_CITATION_TABLE, // ft of clearance
    hglCrownWarnFt:FROM_CITATION_TABLE,
    junctionDropWarnFt: FROM_CITATION_TABLE,
  };
```

- [ ] **Step 2: Write the pair tests**

`qa-qc-checker/qaqc-tests/hyd.test.js`. These assert *behavior relative to the threshold* rather
than hard-coding a number, so the tests survive a citation correction without rewriting:

```js
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { cleanModel, withDefect, cleanRecomputed } = require("./_model.js");
const R = require("../lib/qaqc-rules.js");

const T = R.THRESHOLDS;
function only(model, id, rc){
  return R.run(model, rc || cleanRecomputed(model)).filter(f => f.ruleId === id);
}
// Perturb one recomputed field on pipe 0.
function withRc(model, mutate){
  const rc = cleanRecomputed(model);
  mutate(rc);
  return rc;
}

test("no threshold was left unsourced", () => {
  for(const [k, v] of Object.entries(T)){
    assert.ok(Number.isFinite(v),
      "threshold " + k + " is not a number — still FROM_CITATION_TABLE?");
  }
});

test("HYD-001 fails below the minimum-velocity fail threshold", () => {
  const m = cleanModel();
  const rc = withRc(m, r => { r.pipes[0].velocity = T.vMinFail - 0.1; });
  assert.equal(only(m, "HYD-001", rc)[0].severity, "fail");
});

test("HYD-001 warns between the fail and warn velocity thresholds", () => {
  const m = cleanModel();
  const rc = withRc(m, r => {
    r.pipes[0].velocity = (T.vMinFail + T.vMinWarn) / 2;
  });
  assert.equal(only(m, "HYD-001", rc)[0].severity, "warn");
});

test("HYD-001 passes at an adequate velocity", () => {
  assert.equal(only(cleanModel(), "HYD-001")[0].severity, "pass");
});

test("HYD-002 fails above the maximum-velocity fail threshold", () => {
  const m = cleanModel();
  const rc = withRc(m, r => { r.pipes[0].velocity = T.vMaxFail + 1; });
  assert.equal(only(m, "HYD-002", rc)[0].severity, "fail");
  assert.equal(only(cleanModel(), "HYD-002")[0].severity, "pass");
});

test("HYD-003 fails below the minimum mainline pipe size", () => {
  const m = withDefect(mm => { mm.pipes[0].size = T.sizeMinFailIn - 1; });
  assert.equal(only(m, "HYD-003")[0].severity, "fail");
  assert.equal(only(cleanModel(), "HYD-003")[0].severity, "pass");
});

test("HYD-004 fails when capacity is below design Q", () => {
  const m = cleanModel();
  const rc = withRc(m, r => {
    r.pipes[0].qFull = 2.00; r.pipes[0].designQ = 4.00;
  });
  const got = only(m, "HYD-004", rc);
  assert.equal(got[0].severity, "fail");
  assert.match(got[0].detail, /2\.00/);
  assert.equal(only(cleanModel(), "HYD-004")[0].severity, "pass");
});

test("HYD-005 fails below the minimum cover", () => {
  // Rim minus crown < coverMinFailFt.
  const m = withDefect(mm => {
    const crown = 312.50 + 18 / 12;
    mm.structures[0].rim = crown + T.coverMinFailFt - 0.1;
  });
  assert.equal(only(m, "HYD-005")[0].severity, "fail");
  assert.equal(only(cleanModel(), "HYD-005")[0].severity, "pass");
});

test("HYD-006 warns below the Tc floor", () => {
  const m = withDefect(mm => { mm.drainage[0].tc = T.tcMinWarnMin - 1; });
  assert.equal(only(m, "HYD-006")[0].severity, "warn");
  assert.equal(only(cleanModel(), "HYD-006")[0].severity, "pass");
});

test("HYD-007 warns when Manning's n does not match the material", () => {
  const m = withDefect(mm => { mm.pipes[0].n = 0.009; });
  assert.equal(only(m, "HYD-007")[0].severity, "warn");
  assert.equal(only(cleanModel(), "HYD-007")[0].severity, "pass");
});

test("HYD-008 fails when HGL is above the rim", () => {
  const m = cleanModel();
  const rc = withRc(m, r => { r.structures[0].hgl = 319.00; });
  assert.equal(only(m, "HYD-008", rc)[0].severity, "fail");
  assert.equal(only(cleanModel(), "HYD-008")[0].severity, "pass");
});

test("HYD-008 warns on inadequate rim clearance", () => {
  const m = cleanModel();
  const rc = withRc(m, r => {
    r.structures[0].hgl = 318.00 - T.hglRimWarnFt / 2;
  });
  assert.equal(only(m, "HYD-008", rc)[0].severity, "warn");
});

test("HYD-009 warns on inadequate crown clearance", () => {
  const m = cleanModel();
  const rc = withRc(m, r => {
    // Crown of pipe I-1→MH-1 is 312.50 + 1.50 = 314.00.
    r.structures[0].hgl = 314.00 + T.hglCrownWarnFt / 2;
    r.structures[0].crown = 314.00;
  });
  assert.equal(only(m, "HYD-009", rc)[0].severity, "warn");
  assert.equal(only(cleanModel(), "HYD-009")[0].severity, "pass");
});

test("HYD-010 warns when the junction angle rule is not controlling-angle", () => {
  const m = withDefect(mm => { mm.config.junctionAngleRule = "flow-weighted"; });
  const got = only(m, "HYD-010");
  assert.equal(got[0].severity, "warn");
  assert.match(got[0].detail, /MCDOT/);
  assert.equal(only(cleanModel(), "HYD-010")[0].severity, "pass");
});

test("HYD-011 warns on an undeclared invert drop at a structure", () => {
  const m = withDefect(mm => { mm.pipes[2].usInvert = 310.00; });
  assert.equal(only(m, "HYD-011")[0].severity, "warn");
  assert.equal(only(cleanModel(), "HYD-011")[0].severity, "pass");
});
```

- [ ] **Step 3: Run to confirm they fail**

```bash
cd qa-qc-checker/qaqc-tests && npm test hyd.test.js 2>&1 | tail -20
```

Expected: all fail — `T` is undefined until Step 1's block is exported.

- [ ] **Step 4: Append the 11 rules and export `THRESHOLDS`**

Add `THRESHOLDS: T` to the `api` object, then append:

```js
    { id: "HYD-001", category: "hydraulic", title: "Velocity below self-cleansing minimum",
      citation: { source: "MDSHA Drainage Manual", section: "Ch. 5",
                  note: "Minimum velocity prevents sediment deposition." },
      requires: ["pipes", "recomputed"],
      eval(m, rc){
        const out = [];
        rc.pipes.forEach((c, i) => {
          const v = num(c.velocity);
          if(!Number.isFinite(v)) return;
          const sev = v < T.vMinFail ? "fail" : (v < T.vMinWarn ? "warn" : null);
          if(!sev) return;
          out.push(finding(this, sev, pipeTarget(m.pipes[i]),
            "Full-flow velocity " + v.toFixed(2) + " fps.",
            "≥ " + T.vMinWarn.toFixed(2) + " fps", v.toFixed(2) + " fps"));
        });
        return out;
      } },

    { id: "HYD-002", category: "hydraulic", title: "Velocity above maximum",
      citation: { source: "MDSHA Drainage Manual", section: "Ch. 5",
                  note: "High velocity causes abrasion; outlet protection "
                      + "or energy dissipation is required." },
      requires: ["pipes", "recomputed"],
      eval(m, rc){
        const out = [];
        rc.pipes.forEach((c, i) => {
          const v = num(c.velocity);
          if(!Number.isFinite(v)) return;
          const sev = v > T.vMaxFail ? "fail" : (v > T.vMaxWarn ? "warn" : null);
          if(!sev) return;
          out.push(finding(this, sev, pipeTarget(m.pipes[i]),
            "Full-flow velocity " + v.toFixed(2)
              + " fps — confirm abrasion resistance and energy dissipation.",
            "≤ " + T.vMaxWarn.toFixed(2) + " fps", v.toFixed(2) + " fps"));
        });
        return out;
      } },

    { id: "HYD-003", category: "hydraulic", title: "Pipe smaller than the mainline minimum",
      citation: { source: "MDSHA Drainage Manual", section: "Ch. 5",
                  note: "Minimum size for maintenance access and "
                      + "clog resistance." },
      requires: ["pipes", "size"],
      eval(m){
        const out = [];
        for(const p of m.pipes){
          const d = sizeIn(p);
          if(!Number.isFinite(d)) continue;
          const sev = d < T.sizeMinFailIn ? "fail"
                    : (d < T.sizeMinWarnIn ? "warn" : null);
          if(!sev) continue;
          out.push(finding(this, sev, pipeTarget(p),
            f2(d) + " in " + (p.shape || "circular") + " pipe.",
            "≥ " + T.sizeMinWarnIn + " in", f2(d) + " in"));
        }
        return out;
      } },

    { id: "HYD-004", category: "hydraulic", title: "Full-flow capacity below design Q",
      citation: { source: "HEC-22 v4", section: "Storm Drain Design",
                  note: "Conduit must convey the design discharge." },
      requires: ["pipes", "recomputed"],
      eval(m, rc){
        const out = [];
        rc.pipes.forEach((c, i) => {
          const qf = num(c.qFull), q = num(c.designQ);
          if(!Number.isFinite(qf) || !Number.isFinite(q)) return;
          if(qf >= q) return;
          out.push(finding(this, "fail", pipeTarget(m.pipes[i]),
            "Capacity " + qf.toFixed(2) + " cfs is below design Q "
              + q.toFixed(2) + " cfs — short by "
              + (q - qf).toFixed(2) + " cfs.",
            "Qfull ≥ Qdesign",
            qf.toFixed(2) + " < " + q.toFixed(2) + " cfs"));
        });
        return out;
      } },

    { id: "HYD-005", category: "hydraulic", title: "Cover over pipe below minimum",
      citation: { source: "MDSHA Drainage Manual", section: "see citation table",
                  note: "Varies by jurisdiction and loading condition; the "
                      + "governing (most conservative) value is applied." },
      requires: ["pipes", "structures", "invUp", "rim", "size"],
      eval(m){
        const rimOf = Object.create(null);
        for(const s of m.structures) rimOf[s.structureId] = num(s.rim);
        const out = [];
        for(const p of m.pipes){
          const crown = crownElev(p), rim = rimOf[p.fromId];
          if(!Number.isFinite(crown) || !Number.isFinite(rim)) continue;
          const cover = rim - crown;
          const sev = cover < T.coverMinFailFt ? "fail"
                    : (cover < T.coverMinWarnFt ? "warn" : null);
          if(!sev) continue;
          out.push(finding(this, sev, pipeTarget(p),
            "Cover at " + p.fromId + " is " + cover.toFixed(2)
              + " ft (rim " + f2(rim) + " − crown " + f2(crown)
              + "). Confirm the loading condition behind this minimum.",
            "≥ " + T.coverMinWarnFt.toFixed(2) + " ft",
            cover.toFixed(2) + " ft"));
        }
        return out;
      } },

    { id: "HYD-006", category: "hydraulic", title: "Time of concentration below the floor",
      citation: { source: "MDSHA Drainage Manual", section: "Rational Method",
                  note: "A Tc floor prevents the intensity curve from being "
                      + "read in its unreliable short-duration region." },
      requires: ["drainage", "tc"],
      eval(m){
        const out = [];
        for(const d of m.drainage){
          const tc = num(d.tc);
          if(!Number.isFinite(tc)) continue;
          if(tc < T.tcMinWarnMin){
            out.push(finding(this, "warn", structTarget(d),
              "Tc = " + tc.toFixed(2) + " min.",
              "≥ " + T.tcMinWarnMin.toFixed(2) + " min",
              tc.toFixed(2) + " min"));
          }
        }
        return out;
      } },

    { id: "HYD-007", category: "hydraulic", title: "Manning's n inconsistent with the stated material",
      citation: { source: "HEC-22 v4", section: "Table — Manning's n",
                  note: "n outside the published band for any common storm "
                      + "drain material." },
      requires: ["pipes", "mannings"],
      eval(m){
        // No material column exists in the canonical model, so this checks
        // that n falls inside the union of published bands for common storm
        // drain materials — 0.009 (smooth-wall plastic) to 0.024 (CMP).
        // A value outside that union cannot match any stated material.
        const LO = 0.009, HI = 0.024;
        const out = [];
        for(const p of m.pipes){
          const n = num(p.n);
          if(!Number.isFinite(n)) continue;
          if(n < LO || n > HI){
            out.push(finding(this, "warn", pipeTarget(p),
              "n = " + n.toFixed(4) + " is outside the published band for "
                + "every common storm drain material.",
              LO.toFixed(3) + " ≤ n ≤ " + HI.toFixed(3), n.toFixed(4)));
          }
        }
        return out;
      } },

    { id: "HYD-008", category: "hydraulic", title: "HGL clearance below rim inadequate",
      citation: { source: "MDSHA Drainage Manual", section: "HGL",
                  note: "HGL must stay below the rim with freeboard; above "
                      + "the rim means surcharge to the surface." },
      requires: ["structures", "rim", "recomputed"],
      eval(m, rc){
        const out = [];
        rc.structures.forEach((c, i) => {
          const s = m.structures[i];
          const rim = num(s.rim), hgl = num(c.hgl);
          if(!Number.isFinite(rim) || !Number.isFinite(hgl)) return;
          const clear = rim - hgl;
          const sev = clear < 0 ? "fail"
                    : (clear < T.hglRimWarnFt ? "warn" : null);
          if(!sev) return;
          out.push(finding(this, sev, structTarget(s),
            clear < 0
              ? "HGL " + hgl.toFixed(2) + " is above rim " + rim.toFixed(2)
                  + " — surcharges to the surface."
              : "HGL " + hgl.toFixed(2) + " leaves only " + clear.toFixed(2)
                  + " ft below rim " + rim.toFixed(2) + ".",
            "≥ " + T.hglRimWarnFt.toFixed(2) + " ft below rim",
            clear.toFixed(2) + " ft"));
        });
        return out;
      } },

    { id: "HYD-009", category: "hydraulic", title: "HGL clearance below crown inadequate",
      citation: { source: "HEC-22 v4", section: "HGL",
                  note: "HGL above the crown indicates pressure flow." },
      requires: ["structures", "recomputed"],
      eval(m, rc){
        const out = [];
        rc.structures.forEach((c, i) => {
          const crown = num(c.crown), hgl = num(c.hgl);
          if(!Number.isFinite(crown) || !Number.isFinite(hgl)) return;
          const over = hgl - crown;
          if(over <= -T.hglCrownWarnFt) return;
          out.push(finding(this, "warn", structTarget(m.structures[i]),
            "HGL " + hgl.toFixed(2) + " vs crown " + crown.toFixed(2)
              + (c.crownAssumed
                  ? " (crown assumed — no invert stated at this structure)"
                  : "")
              + (over > 0 ? " — pressure flow." : "."),
            "≥ " + T.hglCrownWarnFt.toFixed(2) + " ft below crown",
            (over > 0 ? "+" : "") + over.toFixed(2) + " ft"));
        });
        return out;
      } },

    { id: "HYD-010", category: "hydraulic", title: "Junction angle rule is not the controlling-angle procedure",
      citation: { source: "MCDOT Drainage Design Criteria", section: "§4.3.2.3",
                  note: "MCDOT mandates the controlling-angle procedure. "
                      + "HEC-22's flow-weighted method is a documented "
                      + "difference, not an equivalent." },
      requires: ["config"],
      eval(m){
        const rule = String(m.config.junctionAngleRule || "");
        if(rule === "smaller-loss" || rule === "controlling-angle") return [];
        return [finding(this, "warn", projectTarget(),
          "Junction angle rule is \"" + rule + "\". MCDOT §4.3.2.3 mandates "
            + "the controlling-angle procedure; a flow-weighted kAh will not "
            + "match a MoCo review.",
          "controlling-angle (smaller-loss)", rule || "(unset)")];
      } },

    { id: "HYD-011", category: "hydraulic", title: "Invert drop at structure exceeds the drop-structure threshold",
      citation: { source: "MDSHA Drainage Manual", section: "Ch. 5",
                  note: "A drop beyond the threshold requires a drop "
                      + "structure or energy dissipation." },
      requires: ["pipes", "invUp", "invDn"],
      eval(m){
        const { out: adj } = graph(m);
        const res = [];
        for(const p of m.pipes){
          const inDn = num(p.dsInvert);
          if(!Number.isFinite(inDn)) continue;
          for(const d of (adj[p.toId] || [])){
            const outUp = num(d.usInvert);
            if(!Number.isFinite(outUp)) continue;
            const drop = inDn - outUp;
            if(drop <= T.junctionDropWarnFt) continue;
            res.push(finding(this, "warn", structTarget({ structureId: p.toId }),
              "Inbound invert " + inDn.toFixed(2) + " drops "
                + drop.toFixed(2) + " ft to outbound invert "
                + outUp.toFixed(2) + " — confirm a drop structure or "
                + "energy dissipation is provided.",
              "≤ " + T.junctionDropWarnFt.toFixed(2) + " ft without a drop structure",
              drop.toFixed(2) + " ft"));
          }
        }
        return res;
      } },
```

- [ ] **Step 5: Run the tests — expect green**

```bash
cd qa-qc-checker/qaqc-tests && npm test 2>&1 | tail -20
```

Expected: all `engine` / `geo` / `adapter` / `recompute` / `hyd` tests pass.

**If "no threshold was left unsourced" fails,** you left a `FROM_CITATION_TABLE` in the code. Do not
substitute a plausible number to make the test pass — that is the exact failure mode Task 1 exists
to prevent. Go back to the citation table.

- [ ] **Step 6: Commit**

```bash
git add qa-qc-checker/lib/qaqc-rules.js qa-qc-checker/qaqc-tests/hyd.test.js
git commit -m "feat(qaqc): add HYD-001..HYD-011 hydraulic criteria rules"
```

---

### Task 7: RCP-001 through RCP-006 (6 rules)

Stored value vs `__calcEngine` output. These are the rules that catch a stale cached column — a
design edited after its last recalculation.

**Files:**
- Modify: `qa-qc-checker/lib/qaqc-rules.js`
- Create: `qa-qc-checker/qaqc-tests/rcp.test.js`

All six are the same comparison with different fields, so write them with one shared builder rather
than six near-identical bodies. Six copies of a tolerance comparison is six places for a sign error.

- [ ] **Step 1: Add RCP tolerances to the threshold block**

```js
    rcpRelWarn:    0.01,  // 1% relative — engine-fidelity judgment
    rcpRelFail:    0.05,  // 5% relative
    rcpTcWarnMin:  0.1,   // min, absolute
    rcpTcFailMin:  1.0,
    rcpHglWarnFt:  0.01,  // ft — elevations are reported to 0.01
    rcpHglFailFt:  0.10,
```

These six are **engine-fidelity judgments, not code requirements**, and the citation table should
say so in its Notes column rather than inventing a document. HGL uses 0.01 ft because that is the
precision elevations are reported to; a divergence smaller than the reported precision is not a
finding.

- [ ] **Step 2: Write the pair tests**

`qa-qc-checker/qaqc-tests/rcp.test.js`:

```js
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { cleanModel, cleanRecomputed } = require("./_model.js");
const R = require("../lib/qaqc-rules.js");

const T = R.THRESHOLDS;
function run(model, rc, id){
  return R.run(model, rc).filter(f => f.ruleId === id);
}

test("RCP-001 passes when stored and recomputed design Q agree", () => {
  const m = cleanModel();
  assert.equal(run(m, cleanRecomputed(m), "RCP-001")[0].severity, "pass");
});

test("RCP-001 warns on a divergence past the warn tolerance", () => {
  const m = cleanModel();
  const rc = cleanRecomputed(m);
  rc.stored.pipes[0].designQ = rc.pipes[0].designQ * (1 + T.rcpRelWarn * 2);
  const got = run(m, rc, "RCP-001");
  assert.equal(got[0].severity, "warn");
  assert.equal(got[0].target.id, "I-1→MH-1");
});

test("RCP-001 fails on a divergence past the fail tolerance", () => {
  const m = cleanModel();
  const rc = cleanRecomputed(m);
  rc.stored.pipes[0].designQ = rc.pipes[0].designQ * (1 + T.rcpRelFail * 2);
  assert.equal(run(m, rc, "RCP-001")[0].severity, "fail");
});

test("RCP-002 and RCP-003 compare their own fields", () => {
  const m = cleanModel();
  const rc = cleanRecomputed(m);
  rc.stored.pipes[0].qFull = rc.pipes[0].qFull * 1.5;
  assert.equal(run(m, rc, "RCP-002")[0].severity, "fail");
  // Velocity untouched, so RCP-003 must still pass.
  assert.equal(run(m, rc, "RCP-003")[0].severity, "pass");
});

test("RCP-004 uses an absolute Tc tolerance, not relative", () => {
  const m = cleanModel();
  const rc = cleanRecomputed(m);
  rc.stored.drainage[0].tc = rc.drainage[0].tc + T.rcpTcFailMin * 2;
  assert.equal(run(m, rc, "RCP-004")[0].severity, "fail");
});

test("RCP-006 uses an absolute HGL tolerance in feet", () => {
  const m = cleanModel();
  const rc = cleanRecomputed(m);
  rc.stored.pipes[0].hgl = rc.pipes[0].hgl + T.rcpHglFailFt * 2;
  const got = run(m, rc, "RCP-006");
  assert.equal(got[0].severity, "fail");
  assert.match(got[0].actual, /ft/);
});

test("a missing stored value reports info, never a spurious divergence", () => {
  const m = cleanModel();
  const rc = cleanRecomputed(m);
  rc.stored.pipes.forEach(p => { p.designQ = NaN; });
  const got = run(m, rc, "RCP-001");
  assert.equal(got[0].severity, "info");
  assert.match(got[0].detail, /no stored value/i);
});

test("a zero stored value does not produce an infinite relative error", () => {
  const m = cleanModel();
  const rc = cleanRecomputed(m);
  rc.stored.pipes[0].designQ = 0;
  const got = run(m, rc, "RCP-001");
  assert.ok(["warn","fail"].includes(got[0].severity));
  assert.ok(!/Infinity|NaN/.test(got[0].actual), "leaked Infinity/NaN: "
    + got[0].actual);
});
```

- [ ] **Step 3: Run to confirm they fail**

```bash
cd qa-qc-checker/qaqc-tests && npm test rcp.test.js 2>&1 | tail -20
```

Expected: all fail — no `RCP-*` rules exist yet, so `run()` returns `[]` and the index is undefined.

- [ ] **Step 4: Add the shared comparison builder**

Place above the registry:

```js
  /* ---- RCP comparison -------------------------------------------------
     One comparator, six rules. mode "rel" uses a relative tolerance with an
     absolute floor so a near-zero stored value cannot produce Infinity;
     mode "abs" compares in the quantity's own units. */
  function compare(rule, label, units, mode, warnTol, failTol, pairs){
    const out = [];
    let evaluated = 0;
    for(const { target, stored, live } of pairs){
      const s = num(stored), v = num(live);
      if(!Number.isFinite(s) || !Number.isFinite(v)) continue;
      evaluated++;
      let delta, shown, expected;
      if(mode === "rel"){
        const denom = Math.max(Math.abs(s), Math.abs(v), 1e-9);
        delta = Math.abs(s - v) / denom;
        shown = (delta * 100).toFixed(2) + "%";
        expected = "within " + (warnTol * 100).toFixed(1) + "%";
      } else {
        delta = Math.abs(s - v);
        shown = delta.toFixed(mode === "ft" ? 3 : 2) + " " + units;
        expected = "within " + warnTol + " " + units;
      }
      const sev = delta > failTol ? "fail" : (delta > warnTol ? "warn" : null);
      if(!sev) continue;
      out.push(finding(rule, sev, target,
        label + ": file says " + s.toFixed(3) + " " + units
          + ", engine computes " + v.toFixed(3) + " " + units
          + ". A stale cached column is the usual cause.",
        expected, shown));
    }
    if(evaluated === 0){
      return [finding(rule, "info", projectTarget(),
        "Not evaluated — no stored value for " + label
          + " is present in this file shape.", "—", "—")];
    }
    return out;
  }

  function pipePairs(m, rc, field){
    return m.pipes.map((p, i) => ({
      target: pipeTarget(p),
      stored: rc.stored.pipes[i] ? rc.stored.pipes[i][field] : NaN,
      live:   rc.pipes[i] ? rc.pipes[i][field] : NaN,
    }));
  }
  function drainagePairs(m, rc, field){
    return m.drainage.map((d, i) => ({
      target: structTarget(d),
      stored: rc.stored.drainage[i] ? rc.stored.drainage[i][field] : NaN,
      live:   rc.drainage[i] ? rc.drainage[i][field] : NaN,
    }));
  }
```

**Why `compare` returns the `info` row itself rather than relying on `requires`.** The `requires`
gate asks "does this file have stored values *at all*", which is too coarse here — `tc` is present
while `designQ` is not. Per-quantity availability has to be decided inside the rule, and
`evaluated === 0` is the honest signal. The `info` row is produced here rather than by the iterator
because a rule returning `[]` means "checked, found nothing" and must not be confused with "could
not check."

- [ ] **Step 5: Append the 6 rules**

```js
    { id: "RCP-001", category: "recompute", title: "Stored design Q diverges from recomputed",
      citation: { source: "engine fidelity", section: "—",
                  note: "Spec 8a calc engine is the reference." },
      requires: ["pipes", "recomputed"],
      eval(m, rc){ return compare(this, "Design Q", "cfs", "rel",
        T.rcpRelWarn, T.rcpRelFail, pipePairs(m, rc, "designQ")); } },

    { id: "RCP-002", category: "recompute", title: "Stored full-flow capacity diverges from recomputed",
      citation: { source: "engine fidelity", section: "—",
                  note: "Manning's full-flow capacity." },
      requires: ["pipes", "recomputed"],
      eval(m, rc){ return compare(this, "Qfull", "cfs", "rel",
        T.rcpRelWarn, T.rcpRelFail, pipePairs(m, rc, "qFull")); } },

    { id: "RCP-003", category: "recompute", title: "Stored velocity diverges from recomputed",
      citation: { source: "engine fidelity", section: "—", note: "—" },
      requires: ["pipes", "recomputed"],
      eval(m, rc){ return compare(this, "Velocity", "fps", "rel",
        T.rcpRelWarn, T.rcpRelFail, pipePairs(m, rc, "velocity")); } },

    { id: "RCP-004", category: "recompute", title: "Stored time of concentration diverges from recomputed",
      citation: { source: "engine fidelity", section: "—",
                  note: "TR-55 segmental Tc." },
      requires: ["drainage", "recomputed"],
      eval(m, rc){ return compare(this, "Tc", "min", "abs",
        T.rcpTcWarnMin, T.rcpTcFailMin, drainagePairs(m, rc, "tc")); } },

    { id: "RCP-005", category: "recompute", title: "Stored rainfall intensity diverges from recomputed",
      citation: { source: "engine fidelity", section: "—",
                  note: "Intensity from the stated source at the stated Tc." },
      requires: ["drainage", "recomputed"],
      eval(m, rc){ return compare(this, "Intensity", "in/hr", "rel",
        T.rcpRelWarn, T.rcpRelFail, drainagePairs(m, rc, "intensity")); } },

    { id: "RCP-006", category: "recompute", title: "Stored HGL elevation diverges from recomputed",
      citation: { source: "engine fidelity", section: "—",
                  note: "HEC-22 EGL walk with d/s crown floor (Spec 6)." },
      requires: ["pipes", "recomputed"],
      eval(m, rc){ return compare(this, "HGL", "ft", "ft",
        T.rcpHglWarnFt, T.rcpHglFailFt, pipePairs(m, rc, "hgl")); } },
```

- [ ] **Step 6: Run the tests — expect green**

```bash
cd qa-qc-checker/qaqc-tests && npm test 2>&1 | tail -20
```

Expected: everything through `rcp.test.js` passes.

**If "a zero stored value does not produce an infinite relative error" fails,** the `1e-9` floor in
the `rel` denominator was dropped. Keep it. A stored `0` against a computed `4.0` must report a
divergence, not `Infinity%`, and a reviewer must never see `NaN` in a finding.

- [ ] **Step 7: Commit**

```bash
git add qa-qc-checker/lib/qaqc-rules.js qa-qc-checker/qaqc-tests/rcp.test.js
git commit -m "feat(qaqc): add RCP-001..RCP-006 recompute divergence rules"
```

---

### Task 8: CHK (6) and INT (3) rules

`CHK-*` comes from the PG County design review checklist. `INT-*` checks template integrity and is
the group that must **degrade to `info` on a legacy shape** rather than fail — a file with no
`Config` sheet is not a non-compliant file, it is an older file (Spec 8b decision 9, test group 4).

**Files:**
- Modify: `qa-qc-checker/lib/qaqc-rules.js`
- Create: `qa-qc-checker/qaqc-tests/chk-int.test.js`

- [ ] **Step 1: Write the pair tests**

`qa-qc-checker/qaqc-tests/chk-int.test.js`:

```js
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { cleanModel, withDefect, cleanRecomputed } = require("./_model.js");
const R = require("../lib/qaqc-rules.js");

function only(model, id){
  return R.run(model, cleanRecomputed(model)).filter(f => f.ruleId === id);
}

test("CHK-001 warns when project name, designer, or date is blank", () => {
  const m = withDefect(mm => { mm.config.projectName = ""; });
  assert.equal(only(m, "CHK-001")[0].severity, "warn");
  assert.equal(only(cleanModel(), "CHK-001")[0].severity, "pass");
});

test("CHK-002 warns when the design return period is not stated", () => {
  const m = withDefect(mm => {
    mm.rainfallSettings["Design Storm"] = "";
    mm.hydraulics.pipeStorm = "";
  });
  assert.equal(only(m, "CHK-002")[0].severity, "warn");
  assert.equal(only(cleanModel(), "CHK-002")[0].severity, "pass");
});

test("CHK-003 warns when the rainfall source is not cited", () => {
  const m = withDefect(mm => { mm.rainfallSettings["Rainfall Source"] = ""; });
  assert.equal(only(m, "CHK-003")[0].severity, "warn");
  assert.equal(only(cleanModel(), "CHK-003")[0].severity, "pass");
});

test("CHK-004 warns when a structure has no type assigned", () => {
  const m = withDefect(mm => { mm.structures[1].type = ""; });
  const got = only(m, "CHK-004");
  assert.equal(got[0].severity, "warn");
  assert.equal(got[0].target.id, "I-2");
  assert.equal(only(cleanModel(), "CHK-004")[0].severity, "pass");
});

test("CHK-005 warns when a pipe has no Manning's n", () => {
  const m = withDefect(mm => { mm.pipes[2].n = ""; });
  assert.equal(only(m, "CHK-005")[0].severity, "warn");
  assert.equal(only(cleanModel(), "CHK-005")[0].severity, "pass");
});

test("CHK-006 warns when the tailwater condition is not stated", () => {
  const m = withDefect(mm => {
    delete mm.rainfallSettings["Tailwater Condition"];
  });
  assert.equal(only(m, "CHK-006")[0].severity, "warn");
  assert.equal(only(cleanModel(), "CHK-006")[0].severity, "pass");
});

test("INT-001 fails on an out-of-enum Config toggle", () => {
  const m = withDefect(mm => { mm.config.hglCrownCeilingRule = "whatever"; });
  assert.equal(only(m, "INT-001")[0].severity, "fail");
  assert.equal(only(cleanModel(), "INT-001")[0].severity, "pass");
});

test("INT-002 warns on an unrecognized contract version", () => {
  const m = withDefect(mm => { mm.config.contractVersion = 99; });
  assert.equal(only(m, "INT-002")[0].severity, "warn");
  assert.equal(only(cleanModel(), "INT-002")[0].severity, "pass");
});

test("INT-003 passes when the Config HGL method is HEC-22", () => {
  assert.equal(only(cleanModel(), "INT-003")[0].severity, "pass");
});

test("INT-003 warns on a pre-Spec-6 conservative HGL method label", () => {
  const m = withDefect(mm => { mm.config.hglMethod = "Conservative"; });
  const got = only(m, "INT-003");
  assert.equal(got[0].severity, "warn");
  assert.match(got[0].detail, /Spec 6/);
});

test("every INT rule degrades to info on a shape with no Config sheet", () => {
  const m = withDefect(mm => { mm._shape = "simple"; });
  for(const id of ["INT-001", "INT-002", "INT-003"]){
    const got = only(m, id);
    assert.equal(got[0].severity, "info", id + " should be info, got "
      + got[0].severity);
    assert.match(got[0].detail, /not evaluated/i);
  }
});

test("a legacy shape produces zero fail findings from the INT group", () => {
  const m = withDefect(mm => { mm._shape = "legacy-native"; });
  const fails = R.run(m, cleanRecomputed(m))
    .filter(f => f.category === "integrity" && f.severity === "fail");
  assert.equal(fails.length, 0);
});
```

- [ ] **Step 2: Run to confirm they fail**

```bash
cd qa-qc-checker/qaqc-tests && npm test chk-int.test.js 2>&1 | tail -20
```

Expected: all fail.

- [ ] **Step 3: Add the enum table and append the 9 rules**

```js
  /* ---- Config enums, mirroring the calculator's own state --------------
     INT-001 fails on anything outside these; the reader's defaults are
     members, so a defaulted value is valid rather than suspicious. */
  const CONFIG_ENUMS = {
    junctionAngleRule:   ["smaller-loss", "controlling-angle", "flow-weighted"],
    hglCrownCeilingRule: ["crown-plus-1ft", "crown", "none"],
  };
  const KNOWN_CONTRACT_VERSIONS = [1, 2];

  const PGCO = "PG County Design Review Checklist — Storm Drain and Paving";
```

```js
    { id: "CHK-001", category: "checklist", title: "Project name, designer, or date missing",
      citation: { source: PGCO, section: "General", note: "—" },
      requires: [],
      eval(m){
        const rs = m.rainfallSettings || {};
        const blanks = [];
        if(!String((m.config && m.config.projectName) || "").trim()){
          blanks.push("project name");
        }
        if(!String(rs["Designer"] || "").trim()) blanks.push("designer");
        if(!String(rs["Date"] || "").trim()) blanks.push("date");
        if(!blanks.length) return [];
        return [finding(this, "warn", projectTarget(),
          "Missing: " + blanks.join(", ") + ".",
          "all three populated", blanks.length + " blank")];
      } },

    { id: "CHK-002", category: "checklist", title: "Design return period not stated",
      citation: { source: PGCO, section: "General", note: "—" },
      requires: [],
      eval(m){
        const rs = m.rainfallSettings || {};
        const storm = String(rs["Design Storm"]
          || (m.hydraulics && m.hydraulics.pipeStorm) || "").trim();
        if(storm) return [];
        return [finding(this, "warn", projectTarget(),
          "No design storm / return period stated anywhere in the file.",
          "design storm stated", "(blank)")];
      } },

    { id: "CHK-003", category: "checklist", title: "Rainfall source not cited",
      citation: { source: PGCO, section: "Hydrology", note: "—" },
      requires: [],
      eval(m){
        const rs = m.rainfallSettings || {};
        const src = String(rs["Rainfall Source"] || "").trim();
        if(src) return [];
        return [finding(this, "warn", projectTarget(),
          "No rainfall source cited — intensity values cannot be "
            + "independently verified.",
          "source cited", "(blank)")];
      } },

    { id: "CHK-004", category: "checklist", title: "Structure has no type assigned",
      citation: { source: PGCO, section: "Structures", note: "—" },
      requires: ["structures"],
      eval(m){
        const out = [];
        for(const s of m.structures){
          if(String(s.type || "").trim()) continue;
          out.push(finding(this, "warn", structTarget(s),
            "No structure type assigned, so no junction-loss coefficient "
              + "can be selected.",
            "type assigned", "(blank)"));
        }
        return out;
      } },

    { id: "CHK-005", category: "checklist", title: "Pipe missing material or Manning's n",
      citation: { source: PGCO, section: "Storm Drain", note: "—" },
      requires: ["pipes"],
      eval(m){
        const out = [];
        for(const p of m.pipes){
          if(has(p.n)) continue;
          out.push(finding(this, "warn", pipeTarget(p),
            "No Manning's n stated, so capacity and velocity cannot be "
              + "verified.",
            "n stated", "(blank)"));
        }
        return out;
      } },

    { id: "CHK-006", category: "checklist", title: "Tailwater / outfall condition not stated",
      citation: { source: PGCO, section: "Outfall", note: "—" },
      requires: [],
      eval(m){
        const rs = m.rainfallSettings || {};
        const tw = String(rs["Tailwater Condition"] || "").trim();
        if(tw) return [];
        return [finding(this, "warn", projectTarget(),
          "No tailwater or outfall condition stated. The HGL walk was "
            + "recomputed assuming a free outfall at the terminal invert; "
            + "a submerged outfall would raise every elevation upstream.",
          "tailwater condition stated", "(blank — free outfall assumed)")];
      } },

    { id: "INT-001", category: "integrity", title: "Config toggle outside its valid enum",
      citation: { source: "template contract", section: "Config sheet",
                  note: "—" },
      requires: ["config"],
      eval(m){
        const out = [];
        for(const [key, allowed] of Object.entries(CONFIG_ENUMS)){
          const v = String(m.config[key] || "");
          if(allowed.includes(v)) continue;
          out.push(finding(this, "fail", projectTarget(),
            "Config." + key + " is \"" + v + "\", which the calculator "
              + "cannot interpret. Expected one of: " + allowed.join(", ")
              + ".",
            allowed.join(" | "), v || "(blank)"));
        }
        return out;
      } },

    { id: "INT-002", category: "integrity", title: "Unrecognized template contract version",
      citation: { source: "template contract", section: "Config B7",
                  note: "—" },
      requires: ["config"],
      eval(m){
        const v = num(m.config.contractVersion);
        if(KNOWN_CONTRACT_VERSIONS.includes(v)) return [];
        return [finding(this, "warn", projectTarget(),
          "Contract version " + (Number.isFinite(v) ? v : "(blank)")
            + " is not one this checker knows ("
            + KNOWN_CONTRACT_VERSIONS.join(", ") + "). Columns may have "
            + "moved, so every geometry finding below is suspect.",
          KNOWN_CONTRACT_VERSIONS.join(" | "),
          Number.isFinite(v) ? String(v) : "(blank)")];
      } },

    { id: "INT-003", category: "integrity", title: "HGL method inconsistent with the computed columns",
      citation: { source: "template contract", section: "Config B5",
                  note: "Spec 6 removed the both-end crown floor method; "
                      + "HEC-22 is the only method." },
      requires: ["config"],
      eval(m){
        const label = String(m.config.hglMethod || "");
        if(/hec[-\s]?22/i.test(label)) return [];
        return [finding(this, "warn", projectTarget(),
          "Config states HGL method \"" + label + "\". Spec 6 removed the "
            + "legacy both-end crown floor method; the computed columns in "
            + "this file were produced by HEC-22 regardless of this label, "
            + "so the label is stale.",
          "a HEC-22 method label", label || "(blank)")];
      } },
```

- [ ] **Step 4: Run the tests — expect green**

```bash
cd qa-qc-checker/qaqc-tests && npm test 2>&1 | tail -20
```

Expected: all tests across all six files pass.

Note how `CHK-*` rules declare `requires: []` on purpose. A blank project name *is* the finding —
gating it behind an availability probe would make a completely empty header report `info` ("not
evaluated") instead of `warn` ("you did not fill this in"), which inverts the rule's entire purpose.

- [ ] **Step 5: Commit**

```bash
git add qa-qc-checker/lib/qaqc-rules.js qa-qc-checker/qaqc-tests/chk-int.test.js
git commit -m "feat(qaqc): add CHK and INT checklist and integrity rules"
```

---

### Task 9: Jurisdiction overlay

Additive only. Selecting a jurisdiction **adds** checklist items; it never relaxes a merged
threshold, so a design cannot be made to pass by changing the dropdown (Spec 8b decision 10).

**Files:**
- Modify: `qa-qc-checker/lib/qaqc-rules.js`
- Create: `qa-qc-checker/qaqc-tests/overlay.test.js`

- [ ] **Step 1: Write the failing test**

`qa-qc-checker/qaqc-tests/overlay.test.js`:

```js
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { cleanModel, cleanRecomputed } = require("./_model.js");
const R = require("../lib/qaqc-rules.js");

test("the default overlay adds nothing", () => {
  const base = R.run(cleanModel(), cleanRecomputed());
  const none = R.run(cleanModel(), cleanRecomputed(), { overlay: "none" });
  assert.equal(none.length, base.length);
});

test("an overlay only adds rules — never removes or downgrades one", () => {
  const m = cleanModel();
  const rc = cleanRecomputed(m);
  const base = R.run(m, rc);
  const over = R.run(m, rc, { overlay: "pgco" });
  assert.ok(over.length > base.length, "overlay added nothing");

  const sevById = new Map(base.map(f => [f.ruleId + "|" + f.target.id,
                                          f.severity]));
  for(const f of over){
    const key = f.ruleId + "|" + f.target.id;
    if(!sevById.has(key)) continue; // an added rule
    assert.equal(f.severity, sevById.get(key),
      key + " severity changed under overlay — overlays must be additive");
  }
  for(const key of sevById.keys()){
    assert.ok(over.some(f => f.ruleId + "|" + f.target.id === key),
      key + " disappeared under overlay");
  }
});

test("overlay rule ids are namespaced and do not collide with the base", () => {
  const baseIds = new Set(R.rules.map(r => r.id));
  for(const r of R.OVERLAYS.pgco){
    assert.match(r.id, /^PGC-\d{3}$/, "bad overlay id: " + r.id);
    assert.ok(!baseIds.has(r.id), "overlay id collides with base: " + r.id);
  }
});

test("an unknown overlay throws rather than silently checking nothing", () => {
  assert.throws(
    () => R.run(cleanModel(), cleanRecomputed(), { overlay: "atlantis" }),
    /unknown jurisdiction overlay/i);
});
```

- [ ] **Step 2: Run to confirm it fails**

```bash
cd qa-qc-checker/qaqc-tests && npm test overlay.test.js 2>&1 | tail -10
```

Expected: fails on `R.OVERLAYS.pgco` being undefined.

- [ ] **Step 3: Add the PG County overlay**

Replace the `OVERLAYS` placeholder from Task 2:

```js
  /* ---- jurisdiction overlays ------------------------------------------
     Additive only (Spec 8b decision 10). An overlay may add rules; it may
     not remove one or lower a severity, because then a reviewer could make
     a design pass by changing a dropdown. The overlay test enforces this.
     Overlay ids are namespaced (PGC-###) so they never collide. */
  const OVERLAYS = {
    none: [],
    pgco: [
      { id: "PGC-001", category: "checklist",
        title: "Storm drain profile sheet referenced",
        citation: { source: PGCO, section: "Submission contents",
                    note: "PG County requires a profile sheet with the "
                        + "computation submission." },
        requires: [],
        eval(m){
          const rs = m.rainfallSettings || {};
          if(String(rs["Profile Sheet"] || "").trim()) return [];
          return [finding(this, "warn", projectTarget(),
            "No profile sheet reference recorded in the file. PG County "
              + "review expects the computations to cite the profile sheet "
              + "they correspond to.",
            "profile sheet referenced", "(blank)")];
        } },

      { id: "PGC-002", category: "checklist",
        title: "Outfall erosion protection noted",
        citation: { source: PGCO, section: "Outfall", note: "—" },
        requires: ["structures"],
        eval(m){
          const rs = m.rainfallSettings || {};
          if(String(rs["Outfall Protection"] || "").trim()) return [];
          const outfalls = m.structures.filter(s => s.type === "outfall");
          return outfalls.map(s => finding(this, "warn", structTarget(s),
            "No outfall erosion protection noted for this outfall.",
            "protection noted", "(blank)"));
        } },

      { id: "PGC-003", category: "checklist",
        title: "Utility conflict review noted",
        citation: { source: PGCO, section: "General", note: "—" },
        requires: [],
        eval(m){
          const rs = m.rainfallSettings || {};
          if(String(rs["Utility Review"] || "").trim()) return [];
          return [finding(this, "info", projectTarget(),
            "No utility conflict review recorded. This checker cannot "
              + "evaluate utility conflicts from the computation file; the "
              + "item is listed so it is not forgotten.",
            "utility review noted", "(blank)")];
        } },
    ],
  };
```

Expand `pgco` with the rest of the checklist items your Task 1 reading of
`dcv4552_design-review-checklist-storm-drain-and-paving-pdf.pdf` identified as checkable from a
computation file alone. **Items the file cannot possibly answer must be `info`, not `warn`** — see
`PGC-003`. A `warn` a reviewer can never clear is noise, and noise is how a reviewer learns to
ignore the whole category (Spec 8b risk 3).

- [ ] **Step 4: Run the tests — expect green**

```bash
cd qa-qc-checker/qaqc-tests && npm test 2>&1 | tail -20
```

Expected: all pass, including the additive-only invariant.

- [ ] **Step 5: Commit**

```bash
git add qa-qc-checker/lib/qaqc-rules.js qa-qc-checker/qaqc-tests/overlay.test.js
git commit -m "feat(qaqc): add additive PG County jurisdiction overlay"
```

---

### Task 10: ASCII layout sketches — gate before any CSS

**No layout or CSS may be written until these are confirmed.** This is a standing project
preference, and the spec names it as a plan task preceding any CSS.

**Files:**
- Create: `docs/superpowers/specs/2026-11-28-spec8b-qaqc-layout-sketches.md`

- [ ] **Step 1: Sketch each breakpoint in ASCII**

Produce one sketch per breakpoint, showing real content rather than boxes labelled "content":

| Breakpoint | What the sketch must resolve |
|---|---|
| Desktop ≥ 1200px | Where the summary chips sit relative to the toolbar; how a finding's `expected` / `actual` / `citation` line wraps; whether the citation is inline or right-aligned |
| Tablet 768–1199px | Whether the chip row wraps or scrolls; whether `expected`/`actual` stack |
| Mobile < 768px | Whether the toolbar collapses; what a finding row looks like with no horizontal room for the detail line |
| Print | Flat and uncollapsed, rule-ID order, header block, signature line — this is a different layout, not a restyled screen |

Start from the spec's screen sketch and extend it; do not redesign it.

- [ ] **Step 2: Confirm the sketches with the user before writing any CSS**

Present the sketches as text. Wait for confirmation. This gate exists because layout rework after
the CSS is written costs several times what it costs to move a box in a sketch.

- [ ] **Step 3: Commit**

```bash
git add docs/superpowers/specs/2026-11-28-spec8b-qaqc-layout-sketches.md
git commit -m "docs(qaqc): add per-breakpoint ASCII layout sketches"
```

---

### Task 11: App shell — import and render

**Files:**
- Create: `qa-qc-checker/qa-qc-checker-dev.html`
- Create: `qa-qc-checker/qaqc-tests/shell.test.js`

The shell does four things and nothing else: read a file, orchestrate the four modules, render
findings, and produce the two reports. All judgment lives in `qaqc-rules.js`.

- [ ] **Step 1: Write the dev HTML**

Match the calculator and visualizer conventions: dark engineering aesthetic, monospace numerics,
system fonts only. Use the Task 10 sketches for layout.

The structural skeleton — placeholders exactly as the build script will match them:

```html
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Storm Drain QA/QC Checker</title>
<style>
/* Dark engineering aesthetic. System fonts only, monospace for all numerics.
   Layout per docs/superpowers/specs/2026-11-28-spec8b-qaqc-layout-sketches.md */
</style>
</head>
<body>

<header id="toolbar">
  <h1>QA/QC CHECKER</h1>
  <input type="file" id="fileInput" accept=".xlsx,.json">
  <select id="overlaySelect">
    <option value="none">Overlay: none</option>
    <option value="pgco">Overlay: PG County</option>
  </select>
  <button id="btnPrint" disabled>Print sheet</button>
  <button id="btnExport" disabled>Export xlsx report</button>
</header>

<section id="fileMeta" hidden></section>
<section id="chips" hidden></section>
<main id="findings"></main>
<section id="printView" hidden></section>

<script>/* SHEETJS_BUNDLE */</script>
<!-- CALC_ENGINE_PLACEHOLDER -->
<script src="../drainage-calculator/lib/calc-engine.js"></script>
<!-- XLSX_SHAPE_READER_PLACEHOLDER -->
<script src="../drainage-calculator/lib/xlsx-shape-reader.js"></script>
<!-- QAQC_ADAPTER_PLACEHOLDER -->
<script src="lib/qaqc-adapter.js"></script>
<!-- QAQC_RECOMPUTE_PLACEHOLDER -->
<script src="lib/qaqc-recompute.js"></script>
<!-- QAQC_RULES_PLACEHOLDER -->
<script src="lib/qaqc-rules.js"></script>

<script>
(function(){
  "use strict";

  for(const g of ["__calcEngine","__xlsxShapeReader","__qaqcAdapter",
                  "__qaqcRecompute","__qaqcRules"]){
    if(!window[g]){
      throw new Error(g + " not loaded — did you open the BUILT file?");
    }
  }

  const el = (id) => document.getElementById(id);
  const SEVERITIES = ["fail","warn","info","pass"];
  const CATEGORIES = [
    ["geometry",  "GEOMETRY & PHYSICS"],
    ["hydraulic", "HYDRAULIC CRITERIA"],
    ["recompute", "RECOMPUTE"],
    ["checklist", "COMPLETENESS"],
    ["integrity", "INTEGRITY"],
  ];

  let lastRun = null;        // { model, findings, meta }
  let activeFilter = null;   // null = show all

  /* ---- the whole pipeline, in one place ---------------------------- */
  function check(model, overlay){
    const engineState = window.__qaqcAdapter.toEngineState(model);
    const recomputed  = window.__qaqcRecompute.recompute(
      model, engineState, window.__calcEngine);
    const findings    = window.__qaqcRules.run(model, recomputed, { overlay });
    return { model, recomputed, findings };
  }

  function escapeHtml(s){
    return String(s).replace(/[&<>"']/g, c => ({
      "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
  }

  /* ---- import ------------------------------------------------------ */
  el("fileInput").addEventListener("change", async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if(!file) return;
    try {
      const model = file.name.toLowerCase().endsWith(".json")
        ? JSON.parse(await file.text())
        : readWorkbook(new Uint8Array(await file.arrayBuffer()));
      lastRun = check(model, el("overlaySelect").value);
      lastRun.meta = {
        fileName: file.name,
        shape: model._shape || "unknown",
        contractVersion: (model.config && model.config.contractVersion)
                         ?? "—",
        overlay: el("overlaySelect").value,
        catalogVersion: window.__qaqcRules.CATALOG_VERSION,
        timestamp: new Date().toISOString().slice(0, 19).replace("T", " "),
      };
      render();
      el("btnPrint").disabled = false;
      el("btnExport").disabled = false;
    } catch (err) {
      el("findings").innerHTML =
        '<p class="err">Could not read this file: '
        + escapeHtml(err.message) + "</p>";
      el("btnPrint").disabled = true;
      el("btnExport").disabled = true;
    }
  });

  function readWorkbook(bytes){
    const wb = XLSX.read(bytes, { type: "array" });
    const R = window.__xlsxShapeReader;
    const shape = R.detectShape(wb);
    if(shape === "robust") return R.readRobustWorkbook(wb);
    if(shape === "simple") return R.readSimpleWorkbook(wb);
    if(shape === "legacy-native") return R.readLegacyNativeWorkbook(wb);
    throw new Error("Unrecognized workbook shape. Expected a storm drain "
      + "template (golden, legacy WIP, or calculator-native export).");
  }

  el("overlaySelect").addEventListener("change", () => {
    if(!lastRun) return;
    const overlay = el("overlaySelect").value;
    const next = check(lastRun.model, overlay);
    next.meta = Object.assign({}, lastRun.meta, { overlay });
    lastRun = next;
    render();
  });

  /* ---- render ------------------------------------------------------ */
  function render(){
    const { findings, meta } = lastRun;

    el("fileMeta").hidden = false;
    el("fileMeta").textContent = meta.fileName + " · " + meta.shape
      + " shape · contract v" + meta.contractVersion
      + " · catalog v" + meta.catalogVersion;

    const counts = {};
    for(const s of SEVERITIES){
      counts[s] = findings.filter(f => f.severity === s).length;
    }
    el("chips").hidden = false;
    el("chips").innerHTML = SEVERITIES.map(s =>
      '<button class="chip sev-' + s
        + (activeFilter === s ? " active" : "")
        + '" data-sev="' + s + '">' + s.toUpperCase() + " "
        + counts[s] + "</button>").join("");
    el("chips").querySelectorAll(".chip").forEach(btn => {
      btn.addEventListener("click", () => {
        const s = btn.dataset.sev;
        activeFilter = (activeFilter === s) ? null : s;
        render();
      });
    });

    const shown = activeFilter
      ? findings.filter(f => f.severity === activeFilter) : findings;

    el("findings").innerHTML = CATEGORIES.map(([key, label]) => {
      const rows = shown.filter(f => f.category === key);
      if(!rows.length) return "";
      const nFail = rows.filter(f => f.severity === "fail").length;
      const nWarn = rows.filter(f => f.severity === "warn").length;
      const tally = [nFail ? nFail + " fail" : null,
                     nWarn ? nWarn + " warn" : null]
                    .filter(Boolean).join(" · ") || rows.length + " checked";
      // Sections with failures start expanded so the worst news needs no
      // click; everything else collapses.
      return '<details class="cat"' + (nFail ? " open" : "")
        + '><summary>' + label + '<span class="tally">' + tally
        + "</span></summary>"
        + rows.map(renderFinding).join("") + "</details>";
    }).join("") || "<p>No findings for this filter.</p>";
  }

  function renderFinding(f){
    return '<div class="finding sev-' + f.severity + '" data-rule="'
      + escapeHtml(f.ruleId) + '">'
      + '<span class="sev">' + f.severity.toUpperCase() + "</span> "
      + '<span class="rid">' + escapeHtml(f.ruleId) + "</span> "
      + '<span class="tgt">' + escapeHtml(f.target.id) + "</span> "
      + '<span class="ttl">' + escapeHtml(f.title) + "</span>"
      + '<div class="detail">' + escapeHtml(f.detail) + "</div>"
      + '<div class="meta">exp: ' + escapeHtml(f.expected)
      + "   act: " + escapeHtml(f.actual)
      + '   <span class="cite">' + escapeHtml(f.citation.source)
      + (f.citation.section && f.citation.section !== "—"
          ? " " + escapeHtml(f.citation.section) : "")
      + "</span></div></div>";
  }

  window.__qaqcShell = { check, render,
                         getLastRun: () => lastRun };
})();
</script>
</body>
</html>
```

**Why `info` must not be rendered to look like `pass`.** The Task 5 note explains that most
`RCP-*` rules report `info` in v1 because the reader does not yet pull cached computed columns. Give
`info` its own distinct colour in the CSS and make the chip label unambiguous. A reviewer who reads
"INFO 14" as "14 more things that are fine" has been misled by the UI, not by the rules.

- [ ] **Step 2: Write the shell test**

`qa-qc-checker/qaqc-tests/shell.test.js` — loads the **built** file in jsdom, mirroring how
`visualizer/visualizer-tests/_harness.js` works. The built file has everything inlined, so no
eager-inline step is needed here.

```js
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const { cleanModel } = require("./_model.js");

const BUILT = path.join(__dirname, "..", "qa-qc-checker.html");

function boot(){
  const html = fs.readFileSync(BUILT, "utf8");
  const dom = new JSDOM(html, { runScripts: "dangerously" });
  return dom.window;
}

test("the built file loads with all five globals attached", () => {
  const w = boot();
  for(const g of ["__calcEngine","__xlsxShapeReader","__qaqcAdapter",
                  "__qaqcRecompute","__qaqcRules","__qaqcShell"]){
    assert.ok(w[g], g + " missing from the built file");
  }
});

test("check() runs the whole pipeline and returns findings", () => {
  const w = boot();
  const out = w.__qaqcShell.check(cleanModel(), "none");
  assert.ok(Array.isArray(out.findings));
  assert.ok(out.findings.length >= 38);
});

test("every rule in the catalog produced at least one finding row", () => {
  const w = boot();
  const out = w.__qaqcShell.check(cleanModel(), "none");
  const seen = new Set(out.findings.map(f => f.ruleId));
  for(const r of w.__qaqcRules.rules){
    assert.ok(seen.has(r.id), r.id + " produced no row at all — a rule that "
      + "emits nothing is invisible to the reviewer");
  }
});

test("findings are rendered as HTML with escaped content", () => {
  const w = boot();
  const model = JSON.parse(JSON.stringify(cleanModel()));
  model.structures[0].structureId = "<script>x</script>";
  model.pipes[0].fromId = "<script>x</script>";
  const out = w.__qaqcShell.check(model, "none");
  const html = out.findings.map(f => f.target.id).join("");
  assert.ok(html.includes("<script>"),
    "the model should carry the raw string; escaping happens at render");
  // And the rendered DOM must not contain a live script element.
  assert.equal(w.document.querySelectorAll("#findings script").length, 0);
});
```

- [ ] **Step 3: Commit (the test will not pass until Task 12 builds the file)**

```bash
git add qa-qc-checker/qa-qc-checker-dev.html qa-qc-checker/qaqc-tests/shell.test.js
git commit -m "feat(qaqc): add app shell with import, pipeline, and findings render"
```

---

### Task 12: Build script

**Files:**
- Create: `qa-qc-checker/build-qaqc.js`
- Create: `qa-qc-checker/qa-qc-checker.html` (generated)

Mirror `visualizer/build-visualizer.js`, which already reaches across to
`../drainage-calculator/lib/`. **Every inline step throws if its marker is absent** — do not copy
`drainage-calculator/build.js`'s omission, which validates only the SheetJS placeholder and would
silently ship a live `<script src>` if a marker were renamed.

- [ ] **Step 1: Write the build script**

`qa-qc-checker/build-qaqc.js`:

```js
/* build-qaqc.js — inlines every dependency into one offline HTML file.
   Order matters: SheetJS, then the calc engine, then the shape reader,
   then this app's three modules. Run after every dev-file edit. */
const fs = require("fs");
const path = require("path");

const HERE = __dirname;
const SHARED = path.join(HERE, "..", "drainage-calculator", "lib");

const dev = fs.readFileSync(
  path.join(HERE, "qa-qc-checker-dev.html"), "utf8");

// SheetJS goes in through the same comment placeholder the other two apps use.
const bundle = fs.readFileSync(path.join(SHARED, "sheetjs-bundle.js"), "utf8");
if(dev.indexOf("/* SHEETJS_BUNDLE */") === -1){
  throw new Error("SHEETJS_BUNDLE placeholder missing from the dev file");
}
let out = dev.replace("/* SHEETJS_BUNDLE */", () => bundle);

// Each entry: marker comment, the dev-mode script tag to replace, source path.
const INLINES = [
  ["CALC_ENGINE_PLACEHOLDER",
   '<script src="../drainage-calculator/lib/calc-engine.js"></script>',
   path.join(SHARED, "calc-engine.js")],
  ["XLSX_SHAPE_READER_PLACEHOLDER",
   '<script src="../drainage-calculator/lib/xlsx-shape-reader.js"></script>',
   path.join(SHARED, "xlsx-shape-reader.js")],
  ["QAQC_ADAPTER_PLACEHOLDER",
   '<script src="lib/qaqc-adapter.js"></script>',
   path.join(HERE, "lib", "qaqc-adapter.js")],
  ["QAQC_RECOMPUTE_PLACEHOLDER",
   '<script src="lib/qaqc-recompute.js"></script>',
   path.join(HERE, "lib", "qaqc-recompute.js")],
  ["QAQC_RULES_PLACEHOLDER",
   '<script src="lib/qaqc-rules.js"></script>',
   path.join(HERE, "lib", "qaqc-rules.js")],
];

for(const [marker, tag, srcPath] of INLINES){
  const re = new RegExp("<!--\\s*" + marker + "\\s*-->[\\s\\S]*?"
    + tag.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&"));
  if(!re.test(out)){
    throw new Error("Marker or script tag missing for " + marker
      + " — the built file would reference an external script, which breaks "
      + "the single-file offline rule.");
  }
  const src = fs.readFileSync(srcPath, "utf8");
  // Function replacer: a string replacement would interpret $& and $$.
  out = out.replace(re, () => "<script>\n" + src + "\n</script>");
}

if(out.indexOf("<script src=") !== -1){
  throw new Error("Built output still contains a <script src=> — refusing "
    + "to write a file that is not self-contained.");
}

fs.writeFileSync(path.join(HERE, "qa-qc-checker.html"), out);
console.log("Wrote qa-qc-checker.html (" + (out.length / 1024).toFixed(0)
  + " KB)");
```

The final `<script src=` guard is the belt-and-braces check the other two build scripts lack. It
costs one line and makes it impossible to ship a broken offline file.

- [ ] **Step 2: Build**

```bash
node qa-qc-checker/build-qaqc.js
```

Expected: `Wrote qa-qc-checker.html (… KB)`.

- [ ] **Step 3: Verify the single-file rule**

```bash
grep -c '<script src=' qa-qc-checker/qa-qc-checker.html
grep -c 'PLACEHOLDER' qa-qc-checker/qa-qc-checker.html
```

Expected: `0` for both. A surviving `PLACEHOLDER` comment means a replacement silently did not run.

- [ ] **Step 4: Run the shell test**

```bash
cd qa-qc-checker/qaqc-tests && npm test shell.test.js 2>&1 | tail -10
```

Expected: 4 pass.

- [ ] **Step 5: Open the built file by double-clicking it**

Not through a dev server. Confirm it renders, then import a calculator xlsx export and confirm
findings appear. Console must be clean.

- [ ] **Step 6: Commit**

```bash
git add qa-qc-checker/build-qaqc.js qa-qc-checker/qa-qc-checker.html
git commit -m "build(qaqc): add build script inlining all five dependencies"
```

---

### Task 13: Printable review sheet

**Files:**
- Modify: `qa-qc-checker/qa-qc-checker-dev.html`
- Test: `qa-qc-checker/qaqc-tests/print.test.js`

The on-screen view is collapsible and filterable. A printed review sheet is neither — it is a
record handed to someone who cannot click. So print is a **separate render**, not CSS applied to
the live DOM.

Why a separate builder rather than `@media print` on the existing tree: the live view hides
findings by filter chip and collapses categories by `<details>`. Print CSS that expands everything
still inherits whatever filter the reviewer happened to leave active, which silently drops
findings from a record that looks complete. Build the print DOM from `lastRun.findings` directly
and the filter cannot leak in.

- [ ] **Step 1: Write the failing test**

Create `qa-qc-checker/qaqc-tests/print.test.js`:

```js
const test = require("node:test");
const assert = require("node:assert");
const { loadShell } = require("./_shell");
const { cleanModel, withDefect } = require("./_model");

test("print sheet lists every finding regardless of the active filter", async () => {
  const { win, doc } = await loadShell();
  win.__qaqcShell.check(cleanModel(), "none");
  const all = win.__qaqcShell.getLastRun().findings.length;

  doc.querySelector('[data-sev-filter="fail"]').click();   // hide everything but failures
  const html = win.__qaqcShell.buildPrintSheet();
  const rows = html.match(/data-print-row/g) || [];
  assert.strictEqual(rows.length, all);
});

test("print sheet rows are in rule-ID order", async () => {
  const { win } = await loadShell();
  win.__qaqcShell.check(cleanModel(), "none");
  const html = win.__qaqcShell.buildPrintSheet();
  const ids = [...html.matchAll(/data-print-rule="([^"]+)"/g)].map((m) => m[1]);
  const sorted = [...ids].sort();
  assert.deepStrictEqual(ids, sorted);
});

test("print header carries file name, shape, contract version, overlay, catalog version", async () => {
  const { win } = await loadShell();
  win.__qaqcShell.check(cleanModel(), "pgco");
  const html = win.__qaqcShell.buildPrintSheet();
  for (const key of ["File", "Template shape", "Contract version", "Checklist overlay",
                     "Rule catalog", "Reviewed"]) {
    assert.ok(html.includes(key), "missing header field: " + key);
  }
});

test("print sheet has a signature block", async () => {
  const { win } = await loadShell();
  win.__qaqcShell.check(cleanModel(), "none");
  const html = win.__qaqcShell.buildPrintSheet();
  assert.ok(/Reviewed by/.test(html));
  assert.ok(/Date/.test(html));
});

test("a defect appears in the print sheet with its citation", async () => {
  const { win } = await loadShell();
  const bad = withDefect((m) => { m.pipes[0].dsInvert = m.pipes[0].usInvert + 1; });
  win.__qaqcShell.check(bad, "none");
  const html = win.__qaqcShell.buildPrintSheet();
  assert.ok(html.includes("GEO-001"));
  assert.ok(/HEC-22/.test(html), "citation text must print — it is the whole point of the record");
});
```

- [ ] **Step 2: Run it to verify it fails**

```bash
cd qa-qc-checker/qaqc-tests && npm test print.test.js 2>&1 | tail -20
```

Expected: FAIL — `win.__qaqcShell.buildPrintSheet is not a function`.

- [ ] **Step 3: Implement `buildPrintSheet`**

Add to the shell script in `qa-qc-checker/qa-qc-checker-dev.html`, above the
`window.__qaqcShell = {...}` assignment:

```js
  function esc(s){
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  const SEV_LABEL = { fail: "FAIL", warn: "WARN", info: "INFO", pass: "PASS" };

  function buildPrintSheet(){
    const run = getLastRun();
    if(!run) throw new Error("Nothing to print — run a check first.");
    const m = run.meta;

    const counts = { fail: 0, warn: 0, info: 0, pass: 0 };
    for(const f of run.findings) counts[f.severity]++;

    // Rule-ID order, then target, so a multi-target rule reads top-to-bottom predictably.
    const rows = [...run.findings].sort((a, b) => {
      if(a.ruleId !== b.ruleId) return a.ruleId < b.ruleId ? -1 : 1;
      const ta = (a.target && a.target.id) || "", tb = (b.target && b.target.id) || "";
      return ta < tb ? -1 : ta > tb ? 1 : 0;
    });

    const head =
      '<table class="print-meta">' +
      '<tr><th>File</th><td>' + esc(m.fileName) + '</td>' +
      '<th>Reviewed</th><td>' + esc(m.timestamp) + '</td></tr>' +
      '<tr><th>Template shape</th><td>' + esc(m.shape) + '</td>' +
      '<th>Contract version</th><td>' + esc(m.contractVersion) + '</td></tr>' +
      '<tr><th>Checklist overlay</th><td>' + esc(m.overlay) + '</td>' +
      '<th>Rule catalog</th><td>' + esc(m.catalogVersion) + '</td></tr>' +
      '</table>' +
      '<p class="print-counts">' +
      counts.fail + ' fail &middot; ' + counts.warn + ' warn &middot; ' +
      counts.info + ' not evaluated &middot; ' + counts.pass + ' pass</p>';

    const body = rows.map((f) =>
      '<tr data-print-row data-print-rule="' + esc(f.ruleId) + '">' +
      '<td>' + esc(f.ruleId) + '</td>' +
      '<td>' + SEV_LABEL[f.severity] + '</td>' +
      '<td>' + esc(f.category) + '</td>' +
      '<td>' + esc(f.target && f.target.id) + '</td>' +
      '<td>' + esc(f.title) + '<br><span class="print-detail">' + esc(f.detail) + '</span></td>' +
      '<td>' + esc(f.expected) + '</td>' +
      '<td>' + esc(f.actual) + '</td>' +
      '<td class="print-cite">' + esc(f.citation) + '</td>' +
      '</tr>'
    ).join("");

    const sig =
      '<table class="print-sig"><tr>' +
      '<td>Reviewed by _______________________________</td>' +
      '<td>Date _________________</td>' +
      '</tr></table>';

    return '<section class="print-sheet"><h1>Storm Drain QA/QC Review</h1>' + head +
      '<table class="print-findings"><thead><tr>' +
      '<th>Rule</th><th>Result</th><th>Category</th><th>Target</th>' +
      '<th>Finding</th><th>Expected</th><th>Actual</th><th>Citation</th>' +
      '</tr></thead><tbody>' + body + '</tbody></table>' + sig + '</section>';
  }

  function printReport(){
    const host = document.getElementById("print-host");
    host.innerHTML = buildPrintSheet();
    window.print();
  }
```

Add the host element to the body markup, after the results container:

```html
  <div id="print-host" aria-hidden="true"></div>
```

Add the Print button beside the existing export controls:

```html
  <button id="btn-print" type="button">Print review sheet</button>
```

Wire it in init and extend the test hook:

```js
  document.getElementById("btn-print").addEventListener("click", printReport);

  window.__qaqcShell = { check, render, getLastRun, buildPrintSheet };
```

- [ ] **Step 4: Add the print CSS**

In the dev file's `<style>` block:

```css
  #print-host { display: none; }
  @media print {
    body > *:not(#print-host) { display: none !important; }
    #print-host { display: block; }
    .print-sheet { color: #000; background: #fff; font-size: 9pt; }
    .print-sheet h1 { font-size: 13pt; margin: 0 0 6pt; }
    .print-meta, .print-findings, .print-sig {
      width: 100%; border-collapse: collapse; margin-bottom: 8pt;
    }
    .print-meta th { text-align: left; width: 14%; background: #eee; }
    .print-meta td { width: 36%; }
    .print-meta th, .print-meta td,
    .print-findings th, .print-findings td { border: 0.5pt solid #000; padding: 2pt 3pt; }
    .print-findings thead { display: table-header-group; }
    .print-findings tr { page-break-inside: avoid; }
    .print-detail { font-size: 8pt; }
    .print-cite { font-size: 7.5pt; }
    .print-sig td { border: 0; padding-top: 18pt; }
    @page { size: landscape; margin: 0.4in; }
  }
```

`display: table-header-group` on `thead` repeats the column headings on every page. Without it a
three-page finding list has unlabelled columns on pages two and three — the single most common
complaint about printed review sheets.

- [ ] **Step 5: Run the test to verify it passes**

```bash
cd qa-qc-checker/qaqc-tests && npm test print.test.js 2>&1 | tail -10
```

Expected: 5 pass.

- [ ] **Step 6: Build and print-preview by hand**

```bash
node qa-qc-checker/build-qaqc.js
```

Open the built file, import a calculator export, click **Print review sheet**, and check the
browser's print preview: landscape, repeated headers, no clipped citation column, signature block
on the last page.

- [ ] **Step 7: Commit**

```bash
git add qa-qc-checker/qa-qc-checker-dev.html qa-qc-checker/qa-qc-checker.html qa-qc-checker/qaqc-tests/print.test.js
git commit -m "feat(qaqc): printable review sheet with citations and signature block"
```

---

### Task 14: Standalone xlsx report

**Files:**
- Modify: `qa-qc-checker/qa-qc-checker-dev.html`
- Test: `qa-qc-checker/qaqc-tests/report-xlsx.test.js`

Two sheets. `Findings` is one row per finding with every field of the data model, so a reviewer can
filter and sort in Excel. `Summary` is counts by severity × category plus the same header block as
the print sheet.

**The reviewed input is never modified.** This is a brand-new workbook built with
`XLSX.utils.aoa_to_sheet` — the imported workbook object is not touched, re-written, or used as a
base. That is the read-only guarantee from the spec's risk 5, enforced by a test.

- [ ] **Step 1: Write the failing test**

Create `qa-qc-checker/qaqc-tests/report-xlsx.test.js`:

```js
const test = require("node:test");
const assert = require("node:assert");
const XLSX = require("xlsx");
const { loadShell } = require("./_shell");
const { cleanModel, withDefect } = require("./_model");

async function buildReport(model, overlay){
  const { win } = await loadShell();
  win.__qaqcShell.check(model, overlay || "none");
  const wb = win.__qaqcShell.buildReportWorkbook();
  return { win, wb };
}

test("report has exactly the Findings and Summary sheets", async () => {
  const { wb } = await buildReport(cleanModel());
  assert.deepStrictEqual(wb.SheetNames, ["Findings", "Summary"]);
});

test("Findings has one data row per finding plus a header row", async () => {
  const { win, wb } = await buildReport(cleanModel());
  const rows = XLSX.utils.sheet_to_json(wb.Sheets.Findings, { header: 1 });
  assert.strictEqual(rows.length, win.__qaqcShell.getLastRun().findings.length + 1);
});

test("Findings header names every field of the finding model", async () => {
  const { wb } = await buildReport(cleanModel());
  const header = XLSX.utils.sheet_to_json(wb.Sheets.Findings, { header: 1 })[0];
  assert.deepStrictEqual(header, ["Rule", "Result", "Category", "Target Kind", "Target",
                                  "Title", "Detail", "Expected", "Actual", "Citation"]);
});

test("Summary carries the header block and per-category counts", async () => {
  const { wb } = await buildReport(cleanModel(), "pgco");
  const text = XLSX.utils.sheet_to_csv(wb.Sheets.Summary);
  for (const key of ["File", "Template shape", "Contract version", "Checklist overlay",
                     "Rule catalog", "Reviewed"]) {
    assert.ok(text.includes(key), "missing header field: " + key);
  }
  for (const cat of ["Geometry", "Hydraulics", "Recompute", "Checklist", "Integrity"]) {
    assert.ok(text.includes(cat), "missing category row: " + cat);
  }
});

test("Summary severity totals match the findings list", async () => {
  const { win, wb } = await buildReport(withDefect((m) => {
    m.pipes[0].dsInvert = m.pipes[0].usInvert + 1;
  }));
  const findings = win.__qaqcShell.getLastRun().findings;
  const fails = findings.filter((f) => f.severity === "fail").length;
  const rows = XLSX.utils.sheet_to_json(wb.Sheets.Summary, { header: 1 });
  const totalRow = rows.find((r) => String(r[0]).toLowerCase() === "total");
  assert.ok(totalRow, "Summary must have a Total row");
  assert.strictEqual(Number(totalRow[1]), fails);
});

test("the imported workbook object is not mutated", async () => {
  const { win } = await loadShell();
  const src = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(src, XLSX.utils.aoa_to_sheet([["untouched"]]), "Only");
  const before = JSON.stringify(src);
  win.__qaqcShell.check(cleanModel(), "none");
  win.__qaqcShell.buildReportWorkbook(src);
  assert.strictEqual(JSON.stringify(src), before,
    "the checker is read-only — it must never write into the reviewed file");
});

test("writing uses bookSST", async () => {
  const { win, wb } = await buildReport(cleanModel());
  const opts = win.__qaqcShell.getWriteOptions();
  assert.strictEqual(opts.bookSST, true);
  const buf = XLSX.write(wb, opts);
  const back = XLSX.read(buf, { type: opts.type === "array" ? "array" : "buffer" });
  assert.deepStrictEqual(back.SheetNames, ["Findings", "Summary"]);
});
```

- [ ] **Step 2: Run it to verify it fails**

```bash
cd qa-qc-checker/qaqc-tests && npm test report-xlsx.test.js 2>&1 | tail -20
```

Expected: FAIL — `win.__qaqcShell.buildReportWorkbook is not a function`.

- [ ] **Step 3: Implement the workbook builder**

Add to the shell script, next to `buildPrintSheet`:

```js
  const WRITE_OPTS = { bookType: "xlsx", bookSST: true, type: "array" };

  const FINDING_HEADER = ["Rule", "Result", "Category", "Target Kind", "Target",
                          "Title", "Detail", "Expected", "Actual", "Citation"];

  function buildReportWorkbook(){
    const run = getLastRun();
    if(!run) throw new Error("Nothing to export — run a check first.");
    const m = run.meta;

    const rows = [...run.findings].sort((a, b) => {
      if(a.ruleId !== b.ruleId) return a.ruleId < b.ruleId ? -1 : 1;
      const ta = (a.target && a.target.id) || "", tb = (b.target && b.target.id) || "";
      return ta < tb ? -1 : ta > tb ? 1 : 0;
    });

    const aoa = [FINDING_HEADER.slice()];
    for(const f of rows){
      aoa.push([f.ruleId, SEV_LABEL[f.severity], f.category,
                (f.target && f.target.kind) || "", (f.target && f.target.id) || "",
                f.title, f.detail, f.expected, f.actual, f.citation]);
    }
    const findings = XLSX.utils.aoa_to_sheet(aoa);
    findings["!cols"] = [{ wch: 9 }, { wch: 7 }, { wch: 12 }, { wch: 10 }, { wch: 14 },
                         { wch: 34 }, { wch: 52 }, { wch: 16 }, { wch: 16 }, { wch: 44 }];
    findings["!autofilter"] = {
      ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 },
                                     e: { r: aoa.length - 1, c: FINDING_HEADER.length - 1 } })
    };

    const tally = {};
    for(const cat of CATEGORIES) tally[cat] = { fail: 0, warn: 0, info: 0, pass: 0 };
    const totals = { fail: 0, warn: 0, info: 0, pass: 0 };
    for(const f of run.findings){
      if(tally[f.category]) tally[f.category][f.severity]++;
      totals[f.severity]++;
    }

    const sum = [
      ["Storm Drain QA/QC Review"],
      [],
      ["File", m.fileName],
      ["Reviewed", m.timestamp],
      ["Template shape", m.shape],
      ["Contract version", m.contractVersion],
      ["Checklist overlay", m.overlay],
      ["Rule catalog", m.catalogVersion],
      [],
      ["Category", "Fail", "Warn", "Not evaluated", "Pass"],
    ];
    for(const cat of CATEGORIES){
      const t = tally[cat];
      sum.push([cat, t.fail, t.warn, t.info, t.pass]);
    }
    sum.push(["Total", totals.fail, totals.warn, totals.info, totals.pass]);
    const summary = XLSX.utils.aoa_to_sheet(sum);
    summary["!cols"] = [{ wch: 22 }, { wch: 7 }, { wch: 7 }, { wch: 15 }, { wch: 7 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, findings, "Findings");
    XLSX.utils.book_append_sheet(wb, summary, "Summary");
    return wb;
  }

  function getWriteOptions(){ return Object.assign({}, WRITE_OPTS); }

  function exportReport(){
    const wb = buildReportWorkbook();
    const run = getLastRun();
    const base = String(run.meta.fileName || "review").replace(/\.[^.]+$/, "");
    const stamp = new Date().toISOString().slice(0, 10);
    const out = XLSX.write(wb, WRITE_OPTS);
    const blob = new Blob([out], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = base + "-qaqc-" + stamp + ".xlsx";
    a.click();
    URL.revokeObjectURL(a.href);
  }
```

`buildReportWorkbook` takes no arguments on purpose. The test passes one to prove it is ignored —
a signature that cannot receive the source workbook cannot accidentally write into it.

Extend the test hook:

```js
  window.__qaqcShell = { check, render, getLastRun, buildPrintSheet,
                         buildReportWorkbook, getWriteOptions };
```

Add the button and wire it:

```html
  <button id="btn-export" type="button">Export xlsx report</button>
```

```js
  document.getElementById("btn-export").addEventListener("click", exportReport);
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd qa-qc-checker/qaqc-tests && npm test report-xlsx.test.js 2>&1 | tail -10
```

Expected: 7 pass.

If the `bookSST` test fails, do **not** delete the assertion. `bookSST: true` is mandated by the
calculator spec §B.1 and applies to every xlsx this project writes; a file written without it is
spec-invalid even though Excel opens it.

- [ ] **Step 5: Build and export by hand**

```bash
node qa-qc-checker/build-qaqc.js
```

Open the built file, import a calculator export, click **Export xlsx report**, open the downloaded
file in Excel. Check: autofilter works on `Findings`, `Summary` totals match, citation column is
readable, and the originally imported file's modified timestamp is unchanged.

- [ ] **Step 6: Commit**

```bash
git add qa-qc-checker/qa-qc-checker-dev.html qa-qc-checker/qa-qc-checker.html qa-qc-checker/qaqc-tests/report-xlsx.test.js
git commit -m "feat(qaqc): standalone xlsx report with Findings and Summary sheets"
```

---

### Task 15: Integration tests against real files

**Files:**
- Create: `qa-qc-checker/qaqc-tests/fixtures/make-broken.js`
- Create: `qa-qc-checker/qaqc-tests/fixtures/qaqc-fixture-broken.xlsx` (generated)
- Create: `qa-qc-checker/qaqc-tests/integration.test.js`

Tasks 2-9 test rules against hand-built model objects. That proves the judging logic but says
nothing about whether the reader → adapter → engine → rules chain survives a real file. These three
tests close that gap, and they are the ones that would catch a column-letter drift in the template.

The existing real files to test against:

| File | Shape | Purpose here |
|---|---|---|
| `docs/template_golden.xlsx` | robust | must produce **zero** `fail` findings |
| `docs/template_wip_new.xlsx` | legacy / in-progress | `INT-*` must degrade to `info`, must not crash |
| `visualizer/visualizer-tests/fixtures/main-app-export.xlsx` | calculator-native | the shape a real user actually hands the checker |

- [ ] **Step 1: Write the fixture generator**

Create `qa-qc-checker/qaqc-tests/fixtures/make-broken.js`:

```js
// Generates qaqc-fixture-broken.xlsx from the golden template by planting a known,
// enumerated set of defects. Regenerate with: node make-broken.js
//
// Column map for STORM DRAIN COMPS (verified in drainage-calculator/lib/xlsx-shape-reader.js):
//   A fromId   B toId    O shape   P width   Q barrels
//   R length   S usInv   T dsInv   U angle   V mannings n
// Pipe rows start at row 10.

const fs = require("fs");
const path = require("path");
const XLSX = require("xlsx");

const REPO = path.resolve(__dirname, "../../..");
const SRC = path.join(REPO, "docs", "template_golden.xlsx");
const OUT = path.join(__dirname, "qaqc-fixture-broken.xlsx");

// Each entry is [cell, value, expectedRuleId] — the third element is documentation and is
// also asserted by integration.test.js, so this array is the single source of truth.
const DEFECTS = [
  ["S10", 100.00, "GEO-001"],   // us invert below ds invert on the first pipe
  ["T10", 101.50, "GEO-001"],
  ["V11", 0.400, "HYD-007"],    // Manning's n far outside any published material band
  ["R12", 0,     "GEO-004"],    // zero length
  ["U13", 181,   "GEO-008"],    // deflection angle out of range
];

const wb = XLSX.readFile(SRC, { cellStyles: true, cellNF: true });
const ws = wb.Sheets["STORM DRAIN COMPS"];
if(!ws) throw new Error("golden template has no STORM DRAIN COMPS sheet");

for(const [addr, value] of DEFECTS){
  if(!ws[addr]) throw new Error(
    "Cell " + addr + " is empty in the golden template. The fixture must plant defects on rows "
    + "that already carry a pipe, otherwise the defect lands on a row the reader skips "
    + "(the reader stops reading a row when column A is blank). Pick a populated row.");
  ws[addr] = { t: "n", v: value };
}

XLSX.writeFile(wb, OUT, { bookType: "xlsx", bookSST: true });
console.log("Wrote " + OUT + " with " + DEFECTS.length + " planted defects");

module.exports = { DEFECTS };
```

The guard on `ws[addr]` matters. The reader treats a blank column A as end-of-data, so planting a
defect on an unpopulated row produces a fixture that looks broken in Excel but reads as clean —
a silently passing test. Fail loudly instead.

- [ ] **Step 2: Generate the fixture**

```bash
node qa-qc-checker/qaqc-tests/fixtures/make-broken.js
```

Expected: `Wrote …qaqc-fixture-broken.xlsx with 5 planted defects`.

If it throws on an empty cell, open `docs/template_golden.xlsx`, find which `STORM DRAIN COMPS`
rows actually carry pipes, and adjust the row numbers in `DEFECTS`. Do not remove the guard.

- [ ] **Step 3: Write the integration tests**

Create `qa-qc-checker/qaqc-tests/integration.test.js`:

```js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const XLSX = require("xlsx");
const { loadShell } = require("./_shell");
const { DEFECTS } = require("./fixtures/make-broken");

const REPO = path.resolve(__dirname, "../..");

async function checkFile(absPath, overlay){
  const { win } = await loadShell();
  const wb = XLSX.read(fs.readFileSync(absPath), { type: "buffer" });
  const model = win.__qaqcShell.readWorkbook(wb);
  win.__qaqcShell.check(model, overlay || "none");
  return { win, model, run: win.__qaqcShell.getLastRun() };
}

const sev = (run, s) => run.findings.filter((f) => f.severity === s);
const ids = (run, s) => [...new Set(sev(run, s).map((f) => f.ruleId))].sort();

test("the golden template produces zero fail findings", async () => {
  const { run } = await checkFile(path.join(REPO, "docs", "template_golden.xlsx"));
  assert.deepStrictEqual(ids(run, "fail"), [],
    "A clean reference file must not fail. A failure here is either a real template defect "
    + "or a wrong threshold in the citation table — investigate before relaxing anything.");
});

test("the golden template is read as the robust shape", async () => {
  const { model } = await checkFile(path.join(REPO, "docs", "template_golden.xlsx"));
  assert.strictEqual(model._shape, "robust");
});

test("the planted-defect fixture fails exactly the injected rules", async () => {
  const fixture = path.join(__dirname, "fixtures", "qaqc-fixture-broken.xlsx");
  const { run } = await checkFile(fixture);
  const expected = [...new Set(DEFECTS.map((d) => d[2]))].sort();
  assert.deepStrictEqual(ids(run, "fail"), expected);
});

test("every planted defect names its pipe in the finding detail", async () => {
  const fixture = path.join(__dirname, "fixtures", "qaqc-fixture-broken.xlsx");
  const { run } = await checkFile(fixture);
  for(const f of sev(run, "fail")){
    assert.ok(f.target && f.target.id,
      f.ruleId + " produced a fail with no target — a reviewer cannot act on it");
    assert.ok(f.citation && f.citation.length > 3,
      f.ruleId + " produced a fail with no citation");
  }
});

test("a legacy in-progress template does not crash and degrades INT-* to info", async () => {
  const { run } = await checkFile(path.join(REPO, "docs", "template_wip_new.xlsx"));
  const intFindings = run.findings.filter((f) => f.ruleId.startsWith("INT-"));
  assert.ok(intFindings.length > 0, "INT-* rules must still report, not vanish");
  assert.deepStrictEqual(intFindings.filter((f) => f.severity === "fail"), [],
    "a file with no Config sheet has nothing to be inconsistent with — INT-* must be info");
});

test("a calculator-native export reads and checks end to end", async () => {
  const { model, run } = await checkFile(
    path.join(REPO, "visualizer", "visualizer-tests", "fixtures", "main-app-export.xlsx"));
  assert.ok(model.pipes.length > 0, "no pipes read — the column map has drifted");
  assert.ok(run.findings.length > 0);
});

test("every rule in the catalog reports on at least one real file", async () => {
  const { win } = await loadShell();
  const all = win.__qaqcRules.allRules("pgco").map((r) => r.id);
  const files = ["docs/template_golden.xlsx", "docs/template_wip_new.xlsx"];
  const seen = new Set();
  for(const rel of files){
    const { run } = await checkFile(path.join(REPO, rel), "pgco");
    for(const f of run.findings) seen.add(f.ruleId);
  }
  const silent = all.filter((id) => !seen.has(id));
  assert.deepStrictEqual(silent, [],
    "these rules produced no row at all on any real file — a rule that never reports "
    + "is indistinguishable from a rule that is not wired up: " + silent.join(", "));
});
```

The last test is the one worth keeping when the others feel redundant. A rule that is registered
but never evaluated — a typo in `requires`, a category that the renderer drops, an overlay that
never loads — passes every unit test in Tasks 2-9 and reports nothing. This catches it.

- [ ] **Step 4: Run the integration tests**

```bash
cd qa-qc-checker/qaqc-tests && npm test integration.test.js 2>&1 | tail -30
```

Expected: 7 pass.

Diagnostics:

| Symptom | Meaning |
|---|---|
| golden template produces a `fail` | either a real template defect or a wrong threshold — go back to the citation table (Task 1). Do not widen the threshold to make the test green. |
| `model.pipes.length === 0` | the `STORM DRAIN COMPS` column map drifted. Fix `xlsx-shape-reader.js`, then re-run the 133 visualizer tests, which also depend on it. |
| planted fixture fails *more* rules than planted | a planted value tripped a second rule too. Verify it is a legitimate consequence, then add that rule ID to the `DEFECTS` entry's third element. |
| planted fixture fails *fewer* rules than planted | the rule is not reached. Check `requires` and the availability probe. |
| a rule is in the `silent` list | it is registered but dead. Trace `allRules` → `runOne` → render. |

- [ ] **Step 5: Run the whole suite**

```bash
cd qa-qc-checker/qaqc-tests && npm test 2>&1 | tail -15
```

Expected: every test file green. Record the total pass count — it is the number later work holds
steady against.

- [ ] **Step 6: Confirm the other two suites are untouched**

```bash
node tests/run-tests.mjs 2>&1 | tail -5
cd visualizer/visualizer-tests && npm test 2>&1 | tail -5
```

Expected: 98 / 0 and 133 / 0. 8b adds a third app; it must not have perturbed the first two. If
either moved, something in `lib/` was edited — find out what and why before continuing.

- [ ] **Step 7: Commit**

```bash
git add qa-qc-checker/qaqc-tests/fixtures/make-broken.js \
        qa-qc-checker/qaqc-tests/fixtures/qaqc-fixture-broken.xlsx \
        qa-qc-checker/qaqc-tests/integration.test.js
git commit -m "test(qaqc): integration tests against golden, legacy, and planted-defect files"
```

---

### Task 16: Documentation and deployment

**Files:**
- Modify: `CLAUDE.md`
- Modify: `docs/deployment-runbook.md`
- Create: `docs/qaqc-checker-guide.md`
- Modify: `README.md` (gh-pages worktree copy)

The repo now has three apps. Anyone — human or agent — who opens it needs to know that, and needs
to know the third app is built by its own script.

- [ ] **Step 1: Update CLAUDE.md**

Add to the **Key files** section:

```markdown
- `qa-qc-checker/qa-qc-checker-dev.html` — **edit this** (QA/QC Checker app).
- `qa-qc-checker/qa-qc-checker.html` — built output; do not hand-edit.
- `qa-qc-checker/build-qaqc.js` — inlines SheetJS + calc engine + shape reader + 3 qaqc modules.
- `docs/template-analysis/qaqc-rule-citations.md` — every QA/QC threshold and its source document.
```

Add to **Non-negotiable constraints**:

```markdown
- **The QA/QC Checker is read-only.** It never writes to the file under review. Its xlsx report is
  always a new workbook.
- **Every QA/QC rule threshold must cite a source document** in
  `docs/template-analysis/qaqc-rule-citations.md`. An uncited threshold is a guess wearing a
  citation's clothes, and a reviewer will act on it.
```

Then check the line count:

```bash
wc -l CLAUDE.md
```

Expected: **≤ 200**. This cap is absolute. If the additions push it over, move something long-form
into `/docs` and leave a one-line pointer — do not trim the new constraints.

- [ ] **Step 2: Write the user guide**

Create `docs/qaqc-checker-guide.md`:

```markdown
# QA/QC Checker — User Guide

## What it does

Reads a storm drain design file, recomputes the hydraulics independently, and reports where the
design departs from HEC-22, the MDSHA Drainage Manual, MCDOT, or a selected county checklist.

It never modifies the file you give it.

## What you can feed it

| File | Read as |
|---|---|
| Calculator xlsx export (robust) | full check — all rule groups active |
| Calculator xlsx export (simple) | geometry + hydraulics; `INT-*` reports *not evaluated* |
| Legacy / in-progress template | geometry where data exists; most other rules *not evaluated* |

## The four results

| Result | Meaning | What to do |
|---|---|---|
| **Fail** | Violates a cited requirement. | Fix the design, or document a variance. |
| **Warn** | Outside normal practice but defensible. | Confirm it is intentional. |
| **Not evaluated** | The rule could not run — the file does not carry the data. | Nothing. This is not a pass. |
| **Pass** | The rule ran and found no exceptions. | Nothing. |

**"Not evaluated" is not "pass."** It is the single most important distinction in the report. A
file with 30 *not evaluated* rows has been checked for almost nothing.

## Checklist overlays

The default ruleset merges HEC-22, MDSHA, and MCDOT. Where MDSHA/MCDOT and HEC-22 disagree on
junction-loss angle procedure, MCDOT §4.3.2.3 governs — this is a documented jurisdictional
difference, not a bug.

Selecting a county overlay *adds* rules. It never removes or downgrades one.

## Reports

- **Print review sheet** — flat, every finding, in rule-ID order, with citations and a signature
  block. This is the artifact you attach to a submission.
- **Export xlsx report** — `Findings` (one filterable row per finding) and `Summary` (counts by
  severity and category). A new file; your input is untouched.

## Where the thresholds come from

`docs/template-analysis/qaqc-rule-citations.md` — one row per rule with document, section, and
page. If a finding looks wrong, check the citation first.
```

- [ ] **Step 3: Update the deployment runbook**

Add a section to `docs/deployment-runbook.md`:

```markdown
## Third app: QA/QC Checker

Build: `node qa-qc-checker/build-qaqc.js` → `qa-qc-checker/qa-qc-checker.html`

Deploy to `gh-pages` as `qa-qc-checker.html` alongside `index.html` (calculator) and
`visualizer.html`. The branch layout is flat.

Use the standing worktree at `C:/_AAA/WS_HH/gh-pages-deploy`:

1. Build all three apps from their dev files.
2. Copy `qa-qc-checker/qa-qc-checker.html` into the worktree as `qa-qc-checker.html`.
3. Add a link to it from `README.md`.
4. Commit and push from the worktree.

Never `git clean -fdx` the worktree — it holds local `.claude` state. Never hand-edit the built
HTML in the worktree; always copy the build output over it.
```

- [ ] **Step 4: Verify the three-app build from clean**

```bash
node drainage-calculator/build.js
node visualizer/build-visualizer.js
node qa-qc-checker/build-qaqc.js
grep -c '<script src=' drainage-calculator/storm-drain-design-calculator.html visualizer/storm-drain-visualizer.html qa-qc-checker/qa-qc-checker.html
```

Expected: `0` for all three. Any non-zero count means that app would 404 offline.

- [ ] **Step 5: Commit the docs**

```bash
git add docs/qaqc-checker-guide.md docs/deployment-runbook.md
git commit -m "docs(qaqc): user guide and three-app deployment steps"
```

`CLAUDE.md` is gitignored and local-only — do not stage it.

- [ ] **Step 6: Deploy (ask first)**

Deployment pushes to a public branch. **Confirm with the user before running this step**, then:

```bash
cp qa-qc-checker/qa-qc-checker.html ../gh-pages-deploy/qa-qc-checker.html
cd ../gh-pages-deploy && git add qa-qc-checker.html README.md && \
  git commit -m "deploy: add QA/QC Checker" && git push
```

Verify at https://khnguyen88.github.io/SD-HH-calculator-vc-v1/qa-qc-checker.html — load it, import
a file, and confirm findings render. A page that loads but produces no findings usually means an
inline script was truncated; check the browser console.

---

## Done when

| Check | Expected |
|---|---|
| `docs/template-analysis/qaqc-rule-citations.md` | one row per implemented rule, no `FROM_CITATION_TABLE` and no `UNSOURCED` rows left implemented |
| `cd qa-qc-checker/qaqc-tests && npm test` | all green; total recorded |
| `node tests/run-tests.mjs` | 98 pass / 0 fail (unchanged) |
| `cd visualizer/visualizer-tests && npm test` | 133 pass / 0 fail (unchanged) |
| `pytest docs/template-analysis/` | 87 passed / 5 skipped (unchanged) |
| `grep -c '<script src=' qa-qc-checker/qa-qc-checker.html` | 0 |
| `grep -c 'PLACEHOLDER' qa-qc-checker/qa-qc-checker.html` | 0 |
| Golden template check | zero `fail` findings |
| Planted-defect fixture | exactly the injected rule IDs fail |
| Every catalog rule | reports at least one row on a real file |
| Built file opened by double-click | renders, imports, reports, prints, exports; console clean |
| `wc -l CLAUDE.md` | ≤ 200 |

## Report rather than work around

Four findings to surface to the user instead of absorbing:

1. **A threshold cannot be sourced.** Leave the rule unimplemented, list it, and ask. A plausible
   number with a vague citation is worse than a missing rule: a reviewer will red-line a design
   over it and be unable to defend the call.

2. **The golden template fails a rule.** This is either a real defect in the project's own
   reference file or a wrong threshold. Both are worth knowing. Do not widen the threshold to make
   the suite green — that silently removes the rule for every future review.

3. **A `RCP-*` rule disagrees with the stored value by more than the fail tolerance.** That is
   either a Spec 8a extraction defect or a genuine design error, and the two look identical from
   here. Report the pipe, the stored value, and the recomputed value; do not adjust the tolerance.

4. **More than about a third of the catalog reports *not evaluated* on a robust golden file.** The
   reader is probably not surfacing data the rules need. Say so — the honest fix is extending
   `xlsx-shape-reader.js` (and re-verifying the 133 visualizer tests), which is a scope decision
   for the user, not a judgment call for the implementer.
