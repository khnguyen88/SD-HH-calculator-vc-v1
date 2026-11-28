# Spec 8b — QA/QC Checker App

- **Date:** 2026-11-28
- **Status:** Design approved. Blocked on Spec 8a.
- **Depends on:** Spec 8a (calc engine as shared module), existing `lib/xlsx-shape-reader.js`

## Problem

Storm drain designs are reviewed by hand against several overlapping rule sets (HEC-22, MDSHA
Drainage Manual, MCDOT Drainage Design Criteria, PG County review checklists), plus physical
sanity checks no manual states explicitly because they are obvious — a downstream invert must not
sit above its upstream invert. Manual review is slow, inconsistent between reviewers, and silent
about what it did *not* check.

Two of this project's own outstanding verification items (HGL reference-value regression and the
junction-loss controlling-angle check) are manual Excel procedures precisely because nothing
automates them.

## Goal

A third standalone app that ingests a design file, recomputes it independently, tests it against a
merged ruleset, and emits a findings report a reviewer can sign and attach.

## Approved decisions

| # | Decision | Chosen | Rejected alternatives |
|---|---|---|---|
| 1 | Standards in v1 | **All merged into one ruleset.** MDSHA/MoCo governs on conflict (notably the junction-angle rule). | Phased single-standard MVP |
| 2 | Delivery | **New standalone single-file offline HTML** (3rd app) | Tab inside the calculator; Node CLI |
| 3 | Input | **One file at a time, any known shape** | Multi-file batch (deferred to v2 — pure UI loop over the same engine) |
| 4 | Severity | **4 levels: Fail / Warn / Info / Pass** | 2 or 3 levels. Pass rows are required so the report is a sign-off record. |
| 5 | Depth | **Recompute + compare**, not inspect-only | Inspect-only; toggle-gated deep check |
| 6 | Regression mode | **Out of scope** — belongs in pytest where CI runs it | In-app golden-file regression |
| 7 | Output | **Screen + printable sheet + standalone xlsx report** | Screen-only; appending findings into the reviewed file (breaks chain of custody) |
| 8 | Thresholds | **Baked in**, sourced from the rule-book PDFs | Runtime-editable settings panel |
| 9 | Degraded input | **Emit `info` "not evaluated — missing X"** | Skip silently; warn |
| 10 | Jurisdiction overlay | **Additive only** — never relaxes a merged threshold | Override semantics |
| 11 | Shared-module location | **Keep `drainage-calculator/lib/`** | Move to top-level `lib/` |

Deferred to v2: per-jurisdiction attribution on findings ("fails MDSHA, passes PGCo"), multi-file
batch mode.

## Architecture

One-way dependency chain. Each stage is independently testable and replaceable.

```
xlsx / json  ──▶  __xlsxShapeReader  ──▶  canonical model
                                               │
                           __calcEngine  ◀─────┤
                                 │             │
                                 ▼             ▼
                           recomputed      stored values
                                 └──────┬──────┘
                                        ▼
                                  __qaqcRules        (pure: → findings[])
                                        ▼
                                   app shell         (render / print / xlsx)
```

`qaqc-rules.js` has no DOM access and no SheetJS access. It receives the model plus the recomputed
values and returns findings. The whole ruleset is therefore unit-testable in Node without a
browser, and the three concerns — **read**, **compute**, **judge** — stay separable.

### File layout

```
qa-qc-checker/
  qa-qc-checker-dev.html      ← edit this
  qa-qc-checker.html          ← built output; never hand-edit
  build-qaqc.js
  lib/qaqc-rules.js           ← window.__qaqcRules
  qaqc-tests/                 ← Node suite, mirrors visualizer-tests/
```

`build-qaqc.js` inlines, in order: SheetJS bundle → `calc-engine.js` → `xlsx-shape-reader.js` →
`qaqc-rules.js`. The first three are read from `../drainage-calculator/lib/`, mirroring how
`build-visualizer.js` already reaches across. Each inline step throws if its marker is absent.

Rules live under `qa-qc-checker/lib/` rather than the shared directory because only this app
consumes them — but they stay a separate file from the HTML so the Node tests can load them
directly.

## Finding data model

The contract between `qaqc-rules.js` and the app shell.

```js
{
  ruleId:    "GEO-001",
  severity:  "fail" | "warn" | "info" | "pass",
  category:  "geometry" | "hydraulic" | "recompute" | "checklist" | "integrity",
  target:    { kind: "pipe" | "structure" | "project", id: "I-3→MH-4" },
  title:     "Downstream invert above upstream invert",
  detail:    "U/S inv 312.40, D/S inv 312.85 — rises 0.45 ft over 85 ft.",
  expected:  "D/S invert < U/S invert",
  actual:    "+0.45 ft",
  citation:  { source: "MDSHA Drainage Manual", section: "Ch. 5", note: "physics" }
}
```

## Rule registry

Each rule is a self-describing object; the engine is a dumb iterator.

```js
{ id: "GEO-001", category: "geometry", title: "...",
  citation: { ... },
  requires: ["invUp", "invDn"],
  eval(model, recomputed) { return findings[] } }
```

`requires` implements decision 9 centrally: if any named input is absent, the engine emits the
`info` "not evaluated — missing X" finding and never calls `eval`. That logic exists once, not
duplicated across 38 rules.

### v1 catalog — 38 rules

**GEO — geometry & physics (12).** All `fail`; these are physically impossible or structurally
invalid, not matters of judgment.

| ID | Check |
|---|---|
| GEO-001 | D/S invert above U/S invert |
| GEO-002 | Slope ≤ 0 |
| GEO-003 | Invert above rim |
| GEO-004 | Crown above rim (negative cover) |
| GEO-005 | Pipe length ≤ 0 |
| GEO-006 | Pipe size decreases downstream |
| GEO-007 | Dangling From/To structure reference |
| GEO-008 | Duplicate structure ID |
| GEO-009 | Loop in the network graph |
| GEO-010 | Zero outfalls, or multiple outfalls |
| GEO-011 | Runoff coefficient C outside [0, 1] |
| GEO-012 | Drainage area ≤ 0 |

**HYD — hydraulic criteria (11).** Thresholds per the citation table.

| ID | Check |
|---|---|
| HYD-001 | Minimum velocity at design Q (self-cleansing) |
| HYD-002 | Maximum velocity (abrasion / dissipation required) |
| HYD-003 | Minimum pipe size (mainline) |
| HYD-004 | Full-flow capacity below design Q (undersized) |
| HYD-005 | Minimum cover over pipe |
| HYD-006 | Minimum Tc floor |
| HYD-007 | Manning's n inconsistent with stated material |
| HYD-008 | HGL clearance below rim |
| HYD-009 | HGL clearance below crown |
| HYD-010 | Junction angle rule not per MDSHA/MoCo controlling-angle |
| HYD-011 | Invert drop at structure exceeds drop-structure threshold |

**RCP — recompute divergence (6).** Stored value vs `__calcEngine` output.

| ID | Quantity |
|---|---|
| RCP-001 | Design Q |
| RCP-002 | Full-flow capacity Qfull |
| RCP-003 | Velocity V |
| RCP-004 | Time of concentration Tc |
| RCP-005 | Rainfall intensity i |
| RCP-006 | HGL elevation |

**CHK — completeness checklist (6).** Sourced from the PG County design review checklist.

| ID | Check |
|---|---|
| CHK-001 | Project name / designer / date populated |
| CHK-002 | Design return period stated |
| CHK-003 | Rainfall source cited |
| CHK-004 | Every structure has a type assigned |
| CHK-005 | Every pipe has material and Manning's n |
| CHK-006 | Tailwater / outfall condition stated |

**INT — template integrity (3).**

| ID | Check |
|---|---|
| INT-001 | Config toggles present with valid enum values |
| INT-002 | Contract version recognized |
| INT-003 | HGL method consistent between Config and computed columns |

**Jurisdiction overlay.** Selecting a jurisdiction adds a `PGC-###` block (or equivalent) of
checklist items specific to that reviewer. Additive only — it never relaxes a merged threshold, so
a design cannot be made to pass by changing the dropdown.

## Thresholds and citations

Thresholds are baked into the code, but **no threshold is written until a source backs it.** The
first implementation task reads the rule books already in `docs/` and produces
`docs/template-analysis/qaqc-rule-citations.md` — one row per rule: threshold value, governing
document, section, page.

Sources:

- `docs/MDOTSHADrainageManual.pdf`
- `docs/MCDrainageDesignCriteria10thRevised1Final.pdf`
- `docs/hif24006-hec22_v4.pdf` (HEC-22 v4)
- `docs/dcv4552_design-review-checklist-storm-drain-and-paving-pdf.pdf` (PG County)
- `docs/dcv4782_stormwater-management-design-manual-pdf.pdf` + appendices

Where sources genuinely disagree, the table records every value and notes which governs and why.
MDSHA/MoCo wins by default, consistent with the existing `junctionAngleRule` default of
`smaller-loss` and with `project_junction_loss_governing_source` (MCDOT §4.3.2.3 mandates the
controlling-angle procedure; HEC-22's flow-weighted approach is a documented difference, not a bug).

**Minimum cover (HYD-005) is deliberately unspecified in this design.** It varies most by
jurisdiction and loading condition, and it must come out of the source documents rather than from
anyone's recollection.

The proposed starting values below are **unverified** and exist only to frame the citation task.
They must not be copied into code.

| Rule | Proposed warn | Proposed fail |
|---|---|---|
| HYD-001 min velocity | < 2.5 fps | < 2.0 fps |
| HYD-002 max velocity | > 15 fps | > 20 fps |
| HYD-003 min size | 12–15 in | < 12 in |
| HYD-005 min cover | *from sources* | *from sources* |
| HYD-006 min Tc | < 6 min | — |
| HYD-008 HGL vs rim | < 1.0 ft clearance | above rim |
| HYD-009 HGL vs crown | < 1.0 ft | — |
| HYD-011 junction drop | > 1 ft without drop structure | — |
| RCP-001/2/3 | > 1% relative | > 5% relative |
| RCP-004 Tc | > 0.1 min | > 1.0 min |
| RCP-006 HGL elevation | > 0.01 ft | > 0.10 ft |

RCP tolerances are engine-fidelity judgments rather than code requirements; HGL uses 0.01 ft
because elevations are reported to that precision.

## UI

Dark engineering aesthetic, monospace numerics, system fonts — consistent with the other two apps.

```
┌──────────────────────────────────────────────────────────────┐
│ QA/QC CHECKER      [Import xlsx ▾] [Overlay: none ▾]  ⎙  ⤓   │
├──────────────────────────────────────────────────────────────┤
│ bburg-submission.xlsx · golden shape · contract v2           │
│  ■ FAIL 4    ■ WARN 11    ■ INFO 6    ■ PASS 23              │ ← click = filter
├──────────────────────────────────────────────────────────────┤
│ ▾ GEOMETRY & PHYSICS                              2 fail     │
│   FAIL  GEO-001  I-3→MH-4   D/S invert above U/S invert      │
│         exp: d/s < u/s   act: +0.45 ft    MDSHA Ch.5         │
│   FAIL  GEO-010  project    No outfall defined               │
│ ▸ HYDRAULIC CRITERIA                        2 fail · 7 warn   │
│ ▸ RECOMPUTE                                        3 warn     │
│ ▸ COMPLETENESS                              1 warn · 5 pass   │
│ ▸ INTEGRITY                                        3 pass     │
└──────────────────────────────────────────────────────────────┘
```

Categories collapse by default; sections containing failures start expanded so the worst news
needs no click. Severity chips filter.

Per-breakpoint ASCII sketches are a plan task preceding any CSS, per standing preference.

## Report outputs

**Printable sheet.** Flat and uncollapsed, findings in rule-ID order, with a header block
(file name, detected shape, contract version, overlay, timestamp, rule-catalog version) and a
signature line.

**xlsx report.** A standalone file; the reviewed input is never modified. `bookSST: true` per
spec §B.1 — without it the file is spec-invalid. Two sheets:

- `Findings` — one row per finding, all model fields
- `Summary` — counts by severity × category, plus the same header block

Both outputs carry a **rule-catalog version**. Without it, two reports on the same file can
disagree with no way to tell which ruleset produced each.

## Testing

`qa-qc-checker/qaqc-tests/`, mirroring `visualizer/visualizer-tests/`.

1. **Per-rule pair test.** Each rule gets a tripping fixture and a non-tripping fixture — 38 rules,
   76 assertions. Plain model objects; no xlsx, no DOM.
2. **Planted-defect fixture.** `qaqc-fixture-broken.xlsx` carrying a known list of injected defects
   (reverse invert, undersized pipe, missing outfall, stale cached HGL value). Assert the checker
   reports *exactly* that set — catching false negatives and false positives together.
3. **Clean-file test.** `template_golden.xlsx` with valid sample data yields zero `fail` findings.
   A failure here means either the template or a threshold is wrong, which is worth surfacing
   immediately.
4. **Shape coverage.** The same design through golden / legacy WIP / calculator-native /
   visualizer JSON. Integrity rules must degrade to `info` on legacy WIP (which has no `Config`)
   rather than failing.

## Deployment

`gh-pages` is flat: `index.html` (calculator), `visualizer.html`, `README.md`. Add
`qa-qc-checker.html` alongside. Deploy through the standing worktree at
`C:/_AAA/WS_HH/gh-pages-deploy` — never `git clean -fdx`.

CLAUDE.md's deploy section and `docs/deployment-runbook.md` each need a third-app line.

## Non-goals

- Multi-file batch mode (v2 — a loop over the same engine).
- Per-jurisdiction attribution on findings (v2).
- Runtime-editable thresholds.
- Golden-file regression mode (stays in pytest).
- BMP / outlet-structure rules — the engine extraction deliberately leaves rating curves behind.
- Inlet-spacing rules.
- Any mutation of the reviewed file.

## Risks

1. **Threshold accuracy.** A wrong baked-in threshold produces confident, wrong findings — worse
   than no checker, because reviewers will trust it. *Mitigation:* the citation table gates all
   coding; every threshold traces to a document, section, and page.
2. **RCP false positives.** The recompute rules are only as good as 8a's fidelity. If 8a drifts,
   every `RCP-*` row becomes noise and the reviewer learns to ignore the category.
   *Mitigation:* 8a's zero-behavior-change acceptance is strict and verified against three existing
   suites before 8b starts.
3. **Over-reporting.** 38 rules across ~40 pipes can produce hundreds of rows; a wall of warnings
   gets ignored. *Mitigation:* collapse by default, failures-first, severity filters. If v1 proves
   noisy, promote the noisiest rules to `info`.
4. **Shape coverage gaps.** A shape the reader handles loosely could yield a model with plausible
   but wrong values, producing silent false passes. *Mitigation:* test 4 above; integrity rules
   report shape and contract version on every run so the reviewer sees what was parsed.
5. **Scope creep into design authoring.** The checker must stay read-only. The moment it offers to
   fix a finding it becomes a second design tool with a second source of truth.

## Deliverables

1. `qa-qc-checker/qa-qc-checker-dev.html`
2. `qa-qc-checker/lib/qaqc-rules.js`
3. `qa-qc-checker/build-qaqc.js`
4. `qa-qc-checker/qaqc-tests/` (4 test groups above)
5. `qa-qc-checker/qaqc-tests/fixtures/qaqc-fixture-broken.xlsx`
6. `docs/template-analysis/qaqc-rule-citations.md`
7. Built `qa-qc-checker/qa-qc-checker.html`
8. CLAUDE.md + `docs/deployment-runbook.md` third-app lines
9. `gh-pages` deploy of `qa-qc-checker.html`

## Estimate

Citation extraction 0.5–1 day · rules + tests 1.5 days · app shell, print, xlsx 1 day ·
validation + deploy 0.5 day. **Roughly 3.5–4 days**, with the citation table the long pole and the
highest-risk item to rush.
