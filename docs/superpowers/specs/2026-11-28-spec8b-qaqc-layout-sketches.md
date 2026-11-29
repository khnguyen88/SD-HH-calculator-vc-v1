# Spec 8b — QA/QC Checker: per-breakpoint ASCII layout sketches

Standing project rule: no CSS gets written for this app until these sketches
exist. Produced as Task 10 of the 8b plan.

**Approval note.** This session's user directive was "don't reach out — make
the decisions yourself." The sketches below were self-approved by the master
agent on 2026-11-29 so Task 11 can proceed. If you (the user) disagree with
anything here, revise this file and the CSS in Task 11 will be regenerated to
match — moving boxes around a sketch is cheap; moving them around in built
CSS is not.

Visual language inherited from the calculator and the visualizer: dark
engineering surface (near-black bg, cyan/white text), monospace numerics,
system fonts, no webfonts, no icons that depend on external assets. Severity
glyphs are block characters (`■`) rather than icons for the same reason.

Four breakpoints covered:

- Desktop (≥ 1200 px)
- Tablet (768 px – 1199 px)
- Mobile (< 768 px)
- Print

---

## 1. Desktop ≥ 1200 px

Extends the spec's screen sketch (spec §UI). Full width ~1200–1440 px; the
findings column caps at ~1100 px wide and centers within the viewport so
long category rows do not become unreadable scan lines.

```
┌────────────────────────────────────────────────────────────────────────────────────────────┐
│ QA/QC CHECKER                       [⤓ Import xlsx] [Overlay: none ▾]       [⎙ Print] [⤓ xlsx] │
├────────────────────────────────────────────────────────────────────────────────────────────┤
│ bburg-submission.xlsx  ·  shape: robust  ·  contract v2  ·  overlay: none  ·  catalog 1.0.0 │
│                                                                                            │
│  ■ FAIL  4     ■ WARN  11     ■ INFO  6     ■ PASS  23        ←  click chip = filter       │
├────────────────────────────────────────────────────────────────────────────────────────────┤
│                                                                                            │
│ ▾ GEOMETRY & PHYSICS                                                       2 fail · 10 pass │
│                                                                                            │
│   FAIL  GEO-001   I-3 → MH-4                                                               │
│         Downstream invert above upstream invert                                            │
│         U/S inv 304.80, D/S inv 305.25 — rises 0.45 ft over 118 ft                         │
│         expected: D/S invert < U/S invert    actual: +0.45 ft           physics            │
│                                                                                            │
│   FAIL  GEO-010   project                                                                  │
│         Network has no single outfall                                                      │
│         Flow terminates at 2 structures: OUT-1, OUT-2                                      │
│         expected: exactly 1 outfall   actual: 2 outfalls         MDSHA Ch. 5               │
│                                                                                            │
│ ▸ HYDRAULIC CRITERIA                                               2 fail · 7 warn · 2 pass│
│ ▸ RECOMPUTE                                                                      3 warn     │
│ ▸ COMPLETENESS                                                         1 warn · 5 pass     │
│ ▸ INTEGRITY                                                                      3 pass     │
│                                                                                            │
├────────────────────────────────────────────────────────────────────────────────────────────┤
│ catalog 1.0.0 · reviewed 2026-11-29 14:22  ·  38 rules evaluated  ·  empty state hidden     │
└────────────────────────────────────────────────────────────────────────────────────────────┘
```

**What this resolves.**

- **Chip row sits one row below the toolbar**, inside the header block. The chip row is the
  file-info line's sibling, not the toolbar's — that is why it does not compete for space
  with the two right-aligned buttons. The toolbar contains only actions; the chips are a
  live summary.
- **Each finding takes four lines** at desktop width: severity + id + target, then title,
  then the detail sentence, then the fourth line carrying `expected: …` + `actual: …` on
  the left and the citation (document + section) **right-aligned** on the same row. That
  keeps the citation glance-able without stealing horizontal room from `actual`.
- **Categories collapse by default; sections containing failures start expanded.** Expand
  state is per-session only — no cookies, no localStorage (consistent with the calculator's
  Export is the record rule).
- **No action on a finding row.** The checker reports; it never fixes. A row has no
  per-item button, no "ignore" control, no "mark reviewed" toggle. Spec risk 5.
- **Footer carries the audit trail**: catalog version, review timestamp, rule count — on a
  single line. Printed too; see §4.

---

## 2. Tablet 768 px – 1199 px

Toolbar and chip row still fit on single lines. The per-finding "expected / actual /
citation" line **stacks the citation onto the next line** rather than right-aligning,
because right-alignment at 900 px leaves the citation stranded in whitespace while the
`actual` runs into it.

```
┌────────────────────────────────────────────────────────────┐
│ QA/QC CHECKER           [⤓ Import xlsx] [Overlay ▾]  ⎙  ⤓ │
├────────────────────────────────────────────────────────────┤
│ bburg-submission.xlsx · shape: robust · contract v2        │
│ overlay: none · catalog 1.0.0                              │
│                                                            │
│  ■ FAIL 4   ■ WARN 11   ■ INFO 6   ■ PASS 23              │
├────────────────────────────────────────────────────────────┤
│ ▾ GEOMETRY & PHYSICS                        2 fail · 10 ok │
│                                                            │
│   FAIL  GEO-001   I-3 → MH-4                              │
│         Downstream invert above upstream invert            │
│         U/S inv 304.80, D/S inv 305.25 — rises 0.45 ft     │
│         over 118 ft                                        │
│         expected: D/S invert < U/S invert                  │
│         actual:   +0.45 ft                                 │
│         source:   physics                                  │
│                                                            │
│ ▸ HYDRAULIC CRITERIA                   2 fail · 7 warn     │
│ ▸ RECOMPUTE                                       3 warn   │
│ ▸ COMPLETENESS                           1 warn · 5 pass   │
│ ▸ INTEGRITY                                       3 pass   │
├────────────────────────────────────────────────────────────┤
│ catalog 1.0.0 · reviewed 2026-11-29 14:22 · 38 rules       │
└────────────────────────────────────────────────────────────┘
```

**What this resolves.**

- **File-info line wraps to two lines**, not three. `overlay` and `catalog` move to row 2.
  This keeps the chip row from being pushed below the fold.
- **Chips do not wrap**; at 768 px they still fit on one line as `■ FAIL N  ■ WARN N  ■
  INFO N  ■ PASS N`. If count labels grow (e.g. `WARN 999`), chips can shorten to `W999`
  — but at the baselines here that is not required.
- **expected / actual / citation stack onto three labelled rows**. Each label is left-
  aligned in a 10-ch monospace column so the values form a clean left edge regardless of
  whether `expected` is a word or an inequality.
- **Category count line keeps its running summary** (`2 fail · 7 warn`) — same shape as
  desktop. No change here is a feature; readers trained on desktop scan the same shape.

---

## 3. Mobile < 768 px

The toolbar collapses: the three right-side controls (Overlay, Print, xlsx) move behind a
single `⋯` menu button. The file-info line becomes two stacked rows. The findings column
takes the full width minus 1 ch each side.

```
┌────────────────────────────────┐
│ QA/QC CHECKER      [⤓ Import] ⋯│
├────────────────────────────────┤
│ bburg-submission.xlsx          │
│ robust · v2 · catalog 1.0.0    │
│                                │
│  ■4  ■11  ■6  ■23              │
├────────────────────────────────┤
│ ▾ GEOMETRY & PHYSICS           │
│   2 fail · 10 pass             │
│                                │
│   FAIL  GEO-001                │
│   I-3 → MH-4                   │
│   Downstream invert above      │
│   upstream invert              │
│   U/S inv 304.80, D/S inv      │
│   305.25 — rises 0.45 ft over  │
│   118 ft                       │
│   expected:                    │
│     D/S invert < U/S invert    │
│   actual:                      │
│     +0.45 ft                   │
│   source: physics              │
│                                │
│ ▸ HYDRAULIC CRITERIA           │
│ ▸ RECOMPUTE                    │
│ ▸ COMPLETENESS                 │
│ ▸ INTEGRITY                    │
├────────────────────────────────┤
│ catalog 1.0.0 · 38 rules       │
└────────────────────────────────┘
```

**What this resolves.**

- **Chips drop their labels, keep their counts** (`■4  ■11  ■6  ■23`). The background
  color is the severity cue; the number is the content. Tapping still filters.
- **Category count moves below the heading** instead of right-aligned. At 320 px there is
  no "right" that is not also "on top of the heading".
- **Finding rows become a stack of labelled lines**, each full width. The `expected` value
  wraps onto the next line under its own label; this is the first breakpoint where a
  value may exceed the row width, so labels and values get their own lines rather than
  sharing one.
- **No horizontal scrolling anywhere**, ever. A storm-drain reviewer on a phone is checking
  one or two fields during a site walk, not reading the whole report; panel readability
  wins over density.
- **Toolbar's Overlay / Print / xlsx actions move behind `⋯`.** Not critical on mobile
  because Print on mobile is an operating-system share-sheet affair and xlsx export is
  usually a desktop action. The actions remain reachable, one tap deeper.

---

## 4. Print

A different layout, not a restyled screen. Flat and uncollapsed; findings in rule-ID
order (not severity order); each finding on one or two lines; header block repeats on
every page; signature line at the bottom of the last page.

```
──────────────────────────────────────────────────────────────────────────────
QA/QC Review  —  bburg-submission.xlsx
Reviewed 2026-11-29 14:22  ·  shape: robust  ·  contract v2
Overlay: none  ·  catalog 1.0.0  ·  38 rules evaluated
──────────────────────────────────────────────────────────────────────────────
Summary:   FAIL 4   WARN 11   INFO 6   PASS 23
──────────────────────────────────────────────────────────────────────────────

GEO-001  FAIL   I-3 → MH-4    Downstream invert above upstream invert
         U/S inv 304.80, D/S inv 305.25 — rises 0.45 ft over 118 ft.
         expected: D/S invert < U/S invert    actual: +0.45 ft    [physics]

GEO-002  PASS   —             Pipe slope is zero or negative
                              No exceptions found.

GEO-003  PASS   —             Pipe invert above structure rim
                              No exceptions found.

GEO-004  PASS   —             Pipe crown above rim (negative cover)
                              No exceptions found.

…

── page 1 of 4 ───────────────────────────────────────────────────────────────

                                                        [continued on page 2]
──────────────────────────────────────────────────────────────────────────────
QA/QC Review  —  bburg-submission.xlsx                         page 2 of 4
Reviewed 2026-11-29 14:22  ·  shape: robust  ·  contract v2
Overlay: none  ·  catalog 1.0.0
──────────────────────────────────────────────────────────────────────────────

GEO-005  PASS   —             Pipe length is zero or negative
                              No exceptions found.

…

──────────────────────────────────────────────────────────────────────────────
Reviewed by: __________________________________  Date: __________________
Signature:   __________________________________
──────────────────────────────────────────────────────────────────────────────
```

**What this resolves.**

- **Every page carries the header block.** A page separated from the rest of the report
  is still identifiable; the file name, shape, contract version, overlay, and catalog
  version all travel with each page.
- **Rule-ID order, not severity order.** The screen sorts by severity because severity
  is the reader's primary question ("how bad is this?"). The printed sheet is consumed
  as an audit record where "has GEO-007 been checked?" is the primary question — rule-
  ID order lets the reader scan by ID.
- **PASS rows are visible, in-line, not collapsed into "27 passed".** A `pass` with a
  citation and a timestamp is the whole point of printing the thing. If the printed
  sheet does not show `pass` rows, it is not a sign-off record, it is a bug list.
- **Signature line at the end.** Spec 8b's whole point is that this is the output a
  reviewer signs and attaches to a submittal. The signature line is where the audit
  ends.
- **Page break between categories is preferred, not forced.** Forcing one leaves lots of
  bottom whitespace; preferring one keeps categories tidy without wasting a quarter of a
  page.

---

## Cross-breakpoint invariants

Lock these before Task 11 starts. Any CSS that violates them is wrong.

1. **Severity chip colors never change across breakpoints.** The same block means the
   same thing on a 320 px phone and on a printed page. Specifically: FAIL = red
   (foreground on dark), WARN = amber, INFO = cyan, PASS = green. Exact hex comes from
   the calculator's existing palette (see `storm-drain-design-calculator-dev.html` CSS
   for `--err`, `--warn`, `--info`, `--ok` or the equivalent variables); pick those.
2. **Rule IDs and numeric values are monospace** everywhere — on screen and in print.
   Everything else is system sans-serif. No webfonts.
3. **No action is ever offered on a finding.** No "mark reviewed", no "ignore", no
   "jump to row in source file". This is a read-only tool; adding any of those is a
   second source of truth and the Spec 8b risk 5 trap.
4. **Catalog version appears at least once on every surface.** Toolbar header, printed
   footer, and the xlsx Summary sheet all carry it. Two runs of the checker against the
   same file that produce different findings must be distinguishable.
5. **The reviewed input file name is visible on every surface**, including every printed
   page. A print divorced from its file name is a floating artifact.
6. **No horizontal scrollbar at any breakpoint.** If a finding does not fit, wrap. The
   information is more important than its layout rhythm.

---

## Signoff

Agent self-approved for Task 11 use, 2026-11-29. If the user revises any
sketch above, Task 11's CSS must regenerate to match — this file is the
spec Task 11 consumes.
