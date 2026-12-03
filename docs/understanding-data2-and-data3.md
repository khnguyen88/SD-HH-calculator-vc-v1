# Understanding DATA2 and DATA3

A plain-language walkthrough of the partial-flow lookup tables: what problem they
solve, why they look the way they do, how the spreadsheet uses them, and what
changes when DATA3 arrives.

Written for personal reference. No prior context assumed. If you only read one
section, read [The one-sentence version](#the-one-sentence-version) and then
[Why a table at all](#why-a-table-at-all).

---

## The one-sentence version

**DATA2 answers the question "my pipe is carrying 12 cfs — how deep is the
water?", which algebra cannot answer directly, by looking the answer up in a
pre-computed table of 100 rows.**

DATA3 does the same thing, except it has a separate table for each pipe shape
and size instead of one table that assumes every pipe is a circle.

---

## Part 1 — The problem

### Full flow is the easy case

Manning's equation tells you how much water a pipe carries:

```
Q = (1.486 / n) · A · R^(2/3) · √S
```

| Symbol | Meaning | Units |
|---|---|---|
| `Q` | flow rate | cfs (cubic feet per second) |
| `n` | Manning's roughness (0.013 for concrete) | dimensionless |
| `A` | cross-sectional area of the **flowing water** | sq ft |
| `R` | hydraulic radius = `A / P`, where `P` is wetted perimeter | ft |
| `S` | slope of the pipe | ft/ft |
| `1.486` | unit constant for US customary units | — |

The intuition behind `R = A/P`: area is how much water there is, wetted
perimeter is how much pipe wall is rubbing against it and slowing it down. A
high ratio means lots of water with little friction, so it moves fast.

If the pipe is running **completely full**, this is trivial. A 24″ circular
pipe has `A = π(2 ft)²/4 = 3.14 sq ft` and `R = D/4 = 0.5 ft`, always. Plug in
and you're done. This is what the spreadsheet's **Full Flow Capacity** column
(`W`) does, and what the calculator app's `manningFullFlow()` does.

### Partial flow is the hard case

But storm drains usually *don't* run full. If your 24″ pipe is carrying 12 cfs
and its full capacity is 20 cfs, the water is partway up — and you need to know
how far, because:

- **HGL** (hydraulic grade line) starts from the water surface, so depth feeds
  the whole downstream-to-upstream HGL walk
- **Freeboard** checks compare the water surface to the pipe crown and the
  structure rim
- Reviewers ask for `d/D` (depth over diameter) directly on submittals

So: given `Q`, find `y` (the depth). Now the trouble starts.

### Why you can't just solve for depth

When a circular pipe is partly full, the flow cross-section is a shape called a
*circular segment* — the area below a horizontal chord. Its area and wetted
perimeter are:

```
A(y) = (D²/8) · (θ − sin θ)
P(y) = (D/2) · θ
       where θ = 2 · arccos(1 − 2y/D)
```

Substitute those into Manning's equation and you get something like:

```
Q = (1.486/n) · √S · (D²/8)(θ − sin θ) · [ (D/4)·(θ − sin θ)/θ ]^(2/3)
```

with `θ` itself an `arccos` of `y`. You cannot isolate `y`. It's *transcendental*
— `y` appears inside a trig function and outside it, at a fractional power. No
rearrangement gets it alone on one side. This isn't a case of the algebra being
tedious; there is provably no closed-form solution.

Your options are:

1. **Iterate.** Guess a depth, compute `Q`, compare, adjust, repeat. Correct but
   needs a loop — awkward in a spreadsheet cell, and historically impossible on
   a slide rule.
2. **Tabulate.** Solve it once, in the easy direction, for every depth. Store
   the results. Then "solving" becomes looking up a row.

DATA2 is option 2. And this is why the column is laid out the way it is — read
on, because this is the part that confuses everyone.

---

## Part 2 — The trick that makes one table serve every pipe

### Step 1: put the knowns on one side

Take Manning's equation and move everything you know to the right:

```
Q = (1.486/n) · A · R^(2/3) · √S

        ⇓  rearrange

A · R^(2/3)  =  Q · n / (1.486 · √S)
```

The right-hand side is entirely made of things you already have: flow,
roughness, slope. The left-hand side is entirely made of geometry, which depends
on the unknown depth.

So the question becomes: **what depth produces this particular value of
`A·R^(2/3)`?** That's a one-to-one question with a lookupable answer.

### Step 2: make it dimensionless

There's still a problem. `A·R^(2/3)` for a 24″ pipe at half-full is a different
number than for a 36″ pipe at half-full. You'd need a separate table per pipe
size — hundreds of tables.

Fix: divide both sides by `d_o^(8/3)`, where `d_o` is the pipe diameter.

```
A · R^(2/3) / d_o^(8/3)   =   Q · n / (1.486 · √S · d_o^(8/3))
```

Why `8/3`? Because it makes the left side *dimensionless*, and dimensionless
means size-independent. Count it up: `A` scales as length², `R^(2/3)` scales as
length^(2/3), so together length^(2 + 2/3) = length^(8/3). Dividing by
`d_o^(8/3)` cancels the units exactly.

The consequence is the whole point:

> **The left-hand side now depends only on the *relative* depth `y/d_o`, not on
> the pipe size.** A 24″ pipe at 50% full and a 96″ pipe at 50% full give the
> identical value.

So one table, 100 rows, covers every circular pipe that will ever exist. That
left-hand quantity is the header of DATA2 column A: `AR2/3/do8/3`.

### Step 3: tabulate it

Walk `y/d_o` from 0.01 to 1.00. At each step compute the dimensionless
parameter in the *easy* direction (geometry → number). Write both down. Done —
that's DATA2.

---

## Part 3 — Reading the actual sheet

DATA2 is `A1:L101`, but **only columns A, B and C hold anything**. D through L
are empty; the stated dimensions are misleading.

| Column | Header | What it is |
|---|---|---|
| **A** | `AR2/3/do8/3` | the **key** you search for |
| **B** | `y/do` | relative depth — the answer you want |
| **C** | `A/do2` | relative flow area — the other answer you want |

100 data rows (rows 2–101), `y/do` stepping by 0.01.

### Sample rows

| Row | A (`AR^⅔/do^⁸ᐟ³`) | B (`y/do`) | C (`A/do²`) |
|---|---|---|---|
| 2 | 0.0000 | 0.01 | 0.0013 |
| 3 | 0.0002 | 0.02 | 0.0037 |
| … | | | |
| 95 | **0.3353** | **0.94** | 0.7700 |
| 96 | 0.3349 | 0.95 | 0.7707 |
| 99 | 0.3291 | 0.98 | 0.7816 |
| 101 | 0.3117 | 1.00 | **0.7854** |

### Two numbers that prove the table is real hydraulics

**`A/do²` = 0.7854 at full flow.** A full circle has area `πd²/4`, so
`A/d² = π/4 = 0.785398…`. The table says 0.7854. That's π/4 to four decimals —
not a digitized approximation, actual geometry.

**Column A peaks at `y/do` = 0.94, then *decreases*.** This surprises everyone
the first time. A pipe flowing 94% full carries **more** water than the same
pipe flowing 100% full — about 7% more.

Why: as water rises through the top of the pipe, the walls curve back inward.
You gain a sliver of extra area but you add a lot of wetted perimeter. So `R =
A/P` falls, and `R` is in Manning's equation at the 2/3 power. Past 94%, the
friction penalty outruns the area gain.

The textbook value for maximum discharge in a circular pipe is `y/D ≈ 0.938`.
The table's peak at 0.94 is exactly right.

> *(Related trivia: maximum **velocity** happens even earlier, around
> `y/D ≈ 0.81`. Capacity and velocity peak at different depths because capacity
> is `A·R^(2/3)` while velocity is just `R^(2/3)`.)*

### A hazard hiding in that hump

The spreadsheet looks values up with `VLOOKUP(key, range, col)` and **no fourth
argument**, which means *approximate match*. Approximate-match VLOOKUP runs a
binary search and **requires the lookup column to be sorted ascending**.

Column A ascends only through row 95. Rows 96–101 descend.

So for any pipe whose parameter lands in the top ~6% of the range, the binary
search is running on unsorted data and the result is formally undefined. Excel
won't complain — it will just hand back *a* row.

And there's a deeper issue the table simply cannot express: above the hump,
**two different depths give the same discharge.** A single-valued lookup can't
represent that. If a pipe is near or above capacity, what you actually need to
know is "this pipe is surcharged, go do a pressure-flow analysis" — and neither
the table nor the lookup can tell you that. Treat any result with `y/do > 0.9`
as a flag to check by hand.

---

## Part 4 — How the spreadsheet actually wires it up

The chain lives in hidden staging columns `AW`–`BF` on **STORM DRAIN COMPS**.
There are **178 formulas referencing DATA2** — two per data row across 89 rows.
It's the most-replicated mechanism in the workbook.

Here is row 10, verbatim from the file:

```
AW10  = n                      Manning's roughness
AX10  = S                      slope
AY10  = M10/Q10                total Q ÷ barrel count  →  flow per barrel
AZ10  = BK10                   D_eq in inches  (see Part 5)

BB10  = ((AY10*AW10)/(1.49*(AX10)^0.5))/(AZ10/12)^2.66666667
BC10  = VLOOKUP(BB10, DATA2!$A$2:$D$101, 2)     →  y/do
BD10  = BC10*AZ10/12                             →  y in FEET
BE10  = VLOOKUP(BB10, DATA2!$A$2:$D$101, 3)     →  A/do²
BF10  = BE10*(AZ10/12)^2                         →  A in SQUARE FEET
```

Mapping that back to the derivation:

- **`BB10` is the dimensionless key.** `1.49` is Manning's constant (1.486
  rounded), and `2.66666667` is 8/3. Compare it to the formula from Step 2 —
  it's the same expression, with `/12` converting inches to feet.
- **`BC` and `BE` are the two lookups** — one for depth, one for area.
- **`BD` and `BF` undo the normalization.** The table gives you *ratios*; you
  multiply back by `d_o` (for depth) or `d_o²` (for area) to get real units.

That's the entire method. Four lines of setup, two lookups, two rescalings.

### Why there's an `AY10 = M10/Q10`

`Q10` is the **barrel count** (column `Q` is headed `#`). If a run uses twin
30″ pipes, the flow splits between them, and each barrel's depth depends on
*its* share. So total flow is divided before the lookup. Easy to forget, and
forgetting it overestimates depth badly.

---

## Part 5 — Where it goes wrong for non-circular pipes

DATA2 assumes a circle. But the template supports three shapes (`N8` = *Pipe
Shape*: circular, elliptical, rectangular). So how does an ellipse get through a
circular table?

By being replaced with a circle first. Column `BK`:

```
BK10 = IF(N10="rectangular", 2*O10*P10/(O10+P10),
       IF(N10="elliptical",  SQRT(O10*P10),
                             O10))
```

`BK` is the **equivalent diameter** — "the circle I'll pretend this pipe is."
Those are two *different* notions of equivalence, which is the crux of the whole
issue.

### Elliptical: `√(span · rise)` matches AREA

A circle's area is `πD²/4`. An ellipse's is `π·S·T/4`. Set them equal:

```
πD²/4 = π·S·T/4   ⟹   D = √(S·T)
```

That's the **geometric mean** of span and rise. And it reproduces the published
MDSHA Table 4-6 equivalent diameters almost exactly:

| Size | `√(S·T)` | Table 4-6 | diff |
|---|---|---|---|
| 23×14 | 17.94 | 18 | −0.06 |
| 30×19 | 23.87 | 24 | −0.13 |
| 42×27 | 33.67 | 33 | +0.67 |
| 60×38 | 47.75 | 48 | −0.25 |

**This is the single most useful thing to understand about the whole mechanism:**
the published "equivalent diameter" is the *area*-equivalent diameter. It was
constructed to conserve area and it says nothing whatsoever about depth.

Which explains the error pattern perfectly:

| What you ask for | Error | Why |
|---|---|---|
| Capacity, area, velocity | **~1%** | the approximation conserves area by construction — it's doing its job |
| **Flow depth, `d/D`** | **+22% to +31%** | it was never designed to answer this |

Look at a 23×14 elliptical pipe. Its `D_eq` is **18″** — but the pipe's actual
rise is only **14″**. The substitute circle is *taller than the pipe*. So depth
has nowhere correct to land: at half capacity the true depth is 7.00″ while the
equivalent-circle path reports 9.00″. The reported depth exceeds what the pipe
physically allows as a fraction of its height.

This is not a bug in the approximation. It's the approximation working exactly
as intended, being asked a question outside its design. **Don't try to fix it by
rescaling `D_eq`** — there is no single circle that matches both area and height.

### Rectangular: `2BH/(B+H)` matches HYDRAULIC RADIUS, and is genuinely wrong

Different criterion entirely. A rectangle's full-flow hydraulic radius is
`R = BH/(2(B+H))`; a circle's is `D/4`. Equate them:

```
D/4 = BH/(2(B+H))   ⟹   D = 2BH/(B+H)
```

That conserves `R` — but it badly fails to conserve area:

| Box | `D_eq` | that circle's area | true area | error |
|---|---|---|---|---|
| 36×24 | 28.80″ | 651 in² | 864 in² | **−24.6%** |
| 48×36 | 41.14″ | 1330 in² | 1728 in² | **−23.1%** |
| 60×48 | 53.33″ | 2234 in² | 2880 in² | **−22.4%** |

And since `BF = BE·(D_eq/12)²` rebuilds flow area from that circle, **a
rectangular pipe's reported partial-flow area is low by about a quarter.** That
is not an approximation you can defend in a submittal.

### The cross-wiring

It gets worse, in an interesting way. Full-flow capacity (`W`) uses `BI` — the
**true** per-shape area:

```
BI10 = IF(N10="rectangular", O10*P10/144,
       IF(N10="elliptical",  PI()*O10*P10/(4*144),
                             PI()*O10^2/(4*144)))
```

…but pairs it with `BJ = BK/48`, the **equivalent-circle** hydraulic radius. So:

| Shape | in `W` (full flow) | in `BF` (partial flow) |
|---|---|---|
| **Rectangular** | `R` is **right** (that's what `D_eq` matched) | area is **−23% wrong** |
| **Elliptical** | `R` is **+4% high** (matching area ≠ matching perimeter) | area is **right** |

Each shape's `D_eq` was chosen to suit whichever column its author was looking
at, and then both got used in both places. That's the defect DATA3 exists to
remove.

---

## Part 6 — What DATA3 changes

DATA3 keeps the architecture and throws out the shape assumption.

The key realization: **the lookup trick never actually depended on the pipe
being circular.** It depended on there being a *one-parameter family* of
depths — one unknown, one answer. Every fixed cross-section has that. A circle
isn't special; it's just the one somebody already tabulated.

What *is* special about a circle: it has only **one shape**. Scale a circle and
it's still the same circle. That's why normalizing by `d_o^(8/3)` collapses
every circular pipe onto one curve, and why DATA2 is 100 rows and finished.

Other shapes don't collapse that neatly:

- **Ellipses** have an **aspect ratio**. 23/14 = 1.64, 60/38 = 1.58,
  121/77 = 1.57. Close, but not identical — so the normalized curve shifts
  slightly with size. DATA3 therefore needs **one block per size**, keyed on the
  real ASCE/Table 4-6 series.
- **Rectangles** have aspect `k = B/H` too, so one block per aspect. Though
  rectangles are *exact in closed form* — `A = B·y`, `P = B + 2y`, no trig at
  all — so no table is strictly needed. DATA3 carries it anyway purely so the
  workbook can VLOOKUP uniformly instead of branching into different formula
  shapes per row.

### Side by side

| | **DATA2** (today) | **DATA3** (new) |
|---|---|---|
| Lookup key | `A·R^(2/3)/d_o^(8/3)` | same form, normalized on rise or height |
| Returns | `y/d_o`, `A/d_o²` | `y/rise`, `A/A_full`, **and `R/R_full`** |
| Number of blocks | one, universal | one per size (elliptical) / per aspect (rectangular) |
| Where the numbers come from | circular segment geometry | closed-form hydraulics, generated by `partial_flow_tables.py` |
| Shape handling | replace the pipe with a circle | use the pipe's real geometry |
| Consumed at | `BC` / `BE` via VLOOKUP | **the same two cells** |

That last row is the good news: because the original design isolated the
inversion into exactly two cells, swapping the method is a small, contained
change. `BC` and `BE` branch on a new `partialFlowMethod` Config toggle, and
`D_eq` stops being load-bearing for depth.

### Which method is the default

**`per-shape-lookup` — the accurate one.** `equivalent-d` remains selectable for
exactly one purpose: reproducing the numbers in a spreadsheet you already
submitted. It is not a design option, and for rectangular pipes it is not valid
at all.

### Why generated instead of read off a chart

The Spec 7b design originally called for digitizing HDS-5 Chart 24. That chart
isn't in this repo — the PDF labeled as such is actually HEC-22 4th edition, and
a 313-page text scan found zero hits for "chart 24" or "hydraulic elements."

So the tables are computed from closed-form hydraulics instead. This is
*strictly better* than reading pixels off a nomograph: no digitization error, and
it's reproducible — anyone can re-run the generator and get identical numbers.

For the curious, the elliptical area below depth `z` (measured from the
centre, so `y = z + b` with semi-axes `a = S/2`, `b = T/2`):

```
A(z) = (2a/b) · [ (z/2)·√(b² − z²) + (b²/2)·asin(z/b) + πb²/4 ]
```

The wetted perimeter has no elementary closed form (it's an elliptic integral),
so it's computed by numerical quadrature — parameterized in the angle `θ` rather
than in `z`, because in `z` the integrand blows up at the springline where the
ellipse wall goes vertical:

```
x = a·sin θ,  z = −b·cos θ,  θ ∈ [0, π]
ds/dθ = √(a²cos²θ + b²sin²θ)
```

Sanity check on the result: the full perimeter must match Ramanujan's
approximation `P ≈ π[3(a+b) − √((3a+b)(a+3b))]` to a few decimals. If it
doesn't, the quadrature was done in the wrong variable.

---

## Part 7 — The app has none of this

Worth knowing, because it explains the rest of the roadmap. The calculator app's
entire hydraulic engine for pipes is:

```js
function manningFullFlow(n, areaSf, equivDiamIn, slope){
  const R = (equivDiamIn/12)/4;
  const V = (1.486/n) * Math.pow(R, 2/3) * Math.sqrt(Math.max(slope,0));
  const Qfull = V*areaSf;
  return {R, V, Qfull};
}
```

That's `calc-engine.js:553`. **Full flow only.** There is no DATA2 equivalent in
JavaScript — the app never computes a flow depth at all. Note also `R =
(equivDiamIn/12)/4`, which is the circle-only identity `R = D/4`; a rectangular
pipe cannot correctly route through this function.

And `pipeGeometry()` at `calc-engine.js:537` has just two branches — circular,
or else parse `"span x rise"` and look up an ellipse. A rectangular pipe returns
`null` and doesn't compute.

So:

- **Spec 7b** gives the engine per-shape partial flow and makes rectangular work
- **Spec 7c** surfaces the derivation in the UI, the visualizer, and the xlsx
  export — not exposing a hidden calculation, but displaying a brand new one

---

## Glossary

| Term | Meaning |
|---|---|
| **Partial flow** | pipe running less than completely full (the normal case) |
| **Full flow** | pipe exactly brim-full, no pressure |
| **Surcharged** | pipe pressurized, water above the crown — Manning no longer applies |
| **Wetted perimeter `P`** | length of pipe wall in contact with water; excludes the free surface |
| **Hydraulic radius `R`** | `A/P`. Roughly "water per unit of friction." For a full circle, `D/4` |
| **`d/D`** or **`y/do`** | depth ÷ diameter. Relative depth, 0 to 1 |
| **Equivalent diameter `D_eq`** | the circle a non-circular pipe is replaced with. Area-equivalent for ellipses, `R`-equivalent for rectangles |
| **Normal depth** | the steady depth flow settles to on a given slope — what DATA2 returns |
| **Dimensionless parameter** | a combination with units cancelled, so it's size-independent. The reason one table works for all pipe sizes |
| **Springline** | the ellipse's widest horizontal line, at mid-height |
| **Barrel** | one pipe of a multi-pipe run. Flow divides between barrels |

---

## Quick reference: tracing one pipe by hand

A 24″ concrete circular pipe, `n = 0.013`, slope 1.0%, carrying 12 cfs, single
barrel.

1. **Dimensionless key.**
   `BB = (12 × 0.013) / (1.49 × √0.01) / (24/12)^(8/3)`
   `= 0.156 / 0.149 / 2^2.6667 = 1.047 / 6.350 = 0.1649`
2. **Look up `y/do`.** Find 0.1649 in DATA2 column A, read column B. Lands
   around `y/do ≈ 0.50`.
3. **Real depth.** `BD = 0.50 × 24/12 = 1.00 ft`.
4. **Look up `A/do²`.** Same row, column C → about 0.3927.
5. **Real area.** `BF = 0.3927 × (24/12)² = 1.571 sq ft`.
6. **Velocity.** `V = Q/A = 12 / 1.571 = 7.64 ft/s`.

Cross-check: half-full should give exactly half the full area, and full area is
`π(2)²/4 = 3.1416`, so half is `1.5708`. Step 5 gave 1.571. Consistent.

---

## Source locations

| What | Where |
|---|---|
| The table | `docs/calc-templates/template_advanced.xlsx`, sheet `DATA2`, `A1:C101` |
| The lookup chain | same workbook, `STORM DRAIN COMPS`, columns `AW`–`BF`, rows 10–98 |
| Equivalent diameter | same sheet, column `BK` |
| True per-shape area | same sheet, column `BI` |
| Template generator | `docs/template-analysis/build_golden.py` |
| Table 4-6 in the app | `drainage-calculator/lib/calc-engine.js`, `TABLE46` (~line 480) |
| App full-flow math | `drainage-calculator/lib/calc-engine.js:553` |
| App pipe geometry | `drainage-calculator/lib/calc-engine.js:537` |
| DATA3 plan + corrections | `docs/superpowers/plans/2026-11-28-spec7b-per-shape-partial-flow.md` |
