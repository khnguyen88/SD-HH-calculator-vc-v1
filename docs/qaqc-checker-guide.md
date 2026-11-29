# QA/QC Checker — User Guide

## What it does

Reads a storm drain design file, recomputes the hydraulics independently, and
reports where the design departs from HEC-22, the MDSHA Drainage Manual, MCDOT,
or a selected county checklist.

It never modifies the file you give it. Its xlsx report is always a new
workbook; its print view is a separate browser window.

## What you can feed it

| File | Read as |
|---|---|
| Calculator xlsx export (robust) | full check — all rule groups active |
| Calculator xlsx export (simple)  | geometry + hydraulics; `INT-*` reports *not evaluated* |
| Legacy / in-progress template    | geometry where data exists; most other rules *not evaluated* |

The reader is tolerant: columns are matched by header text, not by position, so
light variations in column order or casing are absorbed. A column that is
genuinely missing causes rules that depend on it to report *not evaluated*
rather than fail.

## The four results

| Result | Meaning | What to do |
|---|---|---|
| **Fail** | Violates a cited requirement. | Fix the design, or document a variance. |
| **Warn** | Outside normal practice but defensible. | Confirm it is intentional. |
| **Not evaluated** | The rule could not run — the file does not carry the data. | Nothing. This is not a pass. |
| **Pass** | The rule ran and found no exceptions. | Nothing. |

**"Not evaluated" is not "pass."** It is the single most important distinction
in the report. A file with 30 *not evaluated* rows has been checked for almost
nothing.

## Rule catalog

38 rules across five groups:

| Prefix | Group | Count | What it covers |
|---|---|---:|---|
| `GEO-*` | Geometry      | 12 | network topology, invert order, cover, slope, structure placement |
| `RCP-*` | Hydraulic     | 11 | recomputation of velocity, capacity, HGL/EGL, junction losses |
| `REC-*` | Recompute     |  6 | independent recomputation against stored calculator values |
| `CHK-*` | Checklist     |  6 | submittal-package items (signed sheets, sealed drawings, etc.) |
| `INT-*` | Integrity     |  3 | workbook-level cross-sheet consistency (requires calculator export) |

The default ruleset merges HEC-22, MDSHA, and MCDOT citations.

## Jurisdictions overlay

A county overlay *adds* rules; it never removes or downgrades one.

| Overlay | Rules added |
|---|---|
| `none` | — |
| `pgco` | `PGC-001`, `PGC-002`, `PGC-003` |

Where MDSHA/MCDOT and HEC-22 disagree on junction-loss angle procedure, MCDOT
§4.3.2.3 governs — this is a documented jurisdictional difference, not a bug.

## Reports

- **Print review sheet** — flat, every finding, in rule-ID order, with
  citations and a signature block. This is the artifact you attach to a
  submission.
- **Export xlsx report** — `Findings` (one filterable row per finding) and
  `Summary` (counts by severity and category). A new file; your input is
  untouched.

## Where the thresholds come from

[`docs/template-analysis/qaqc-rule-citations.md`](template-analysis/qaqc-rule-citations.md)
— one row per rule with document, section, and page. If a finding looks wrong,
check the citation first.

## Known limitations

- **Outfall termination (`GEO-007`, `GEO-010`).** On a file whose terminal
  pipes have a blank **To Structure** column and whose outfalls are implicit
  (no sentinel structure row), these two rules currently FAIL. The committed
  reference file `docs/template-backups/2026-11-28-pre-path-A-migration/template_golden.xlsx`
  reproduces this. Two acceptable resolutions:
  1. Add a sentinel `OUTFALL` structure row to the template and point each
     terminal pipe's **To** column at it.
  2. Teach `GEO-007` / `GEO-010` to recognise a documented outfall sentinel
     token as valid termination.

  Either is a template/schema decision, not a rule-threshold decision. Flag
  the finding to the reviewer rather than suppressing it.

- **Simple calculator exports → `INT-*` not evaluated.** The integrity rules
  cross-check sheets that only the robust export carries. A simple export is
  still fully checked for geometry and hydraulics.

- **Legacy templates → most rules not evaluated.** The checker can only grade
  what the file carries. A legacy template with columns the reader cannot map
  will pass almost nothing — and almost nothing is *not evaluated*, not *pass*.

## Build

```bash
node qa-qc-checker/build-qaqc.js
```

Produces `qa-qc-checker/qa-qc-checker.html` — a single self-contained file
with SheetJS, the calc engine, the shape reader, and the three qaqc modules
inlined. Opens by double-click; no CDN, no internet required.
