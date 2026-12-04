# Partial-Flow Pipe Calculator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use `- [ ]`.

**Goal:** Standalone offline single-file HTML partial-flow calculator (circular /
elliptical / rectangular), deployed as `partial-flow.html` on gh-pages.

**Architecture:** Pure-math engine (`lib/pf-engine.js`) + data (`lib/pf-data.js`),
both UMD (`window.PF` / `module.exports`), tested with `node --test`. A dev HTML
loads them via `<script src>`; `build-pf.js` inlines them into one file.

**Tech stack:** Vanilla JS, inline SVG, Node ≥18 built-in test runner. No deps.

Spec: `docs/superpowers/specs/2026-12-04-partial-flow-calculator-design.md`.

---

## Engine API (lock these names)

All lengths ft, Q cfs, V ft/s. `sec` = section object.

```js
PF.makeSection(shape, dims)       // shape: "circular"|"elliptical"|"rectangular"
  // dims: {D} | {span, rise} (ft). Returns
  // {shape, rise, span, geom(y)->{A,P,T}, full:{A,P}}
  // rectangular geom(y>=rise) = full (top slab in P); geom(y<rise) open.
PF.manningV(R, n, S)              // 1.486/n * R^(2/3) * S^(1/2)
PF.fullFlow(sec, n, S)            // {A,P,R,V,Q}
PF.state(sec, n, S, y)            // {y,yD,A,P,R,V,Q,T,Fr}  Fr=null when T<=0
PF.peak(sec, n, S)                // {y,Q}: golden-section on [0.5,1]·rise;
                                  //   rectangular -> y = rise*(1-1e-9)
PF.normalDepth(sec, n, S, Qb)     // {status:"ok"|"surcharged", y, unstable,
                                  //  peak, iterations:[{i,lo,hi,y,yD,A,P,R,Q,dQ,pct}]}
                                  //  bisection on [0,peak.y]; stop |dQ|/Qb<1e-6 or 60
PF.ratioTable(sec)                // 100 rows yD .01..1.00: {yD,AA,PP,RR,VV,QQ}
PF.interpolateYD(rows, key, v)    // key "QQ"|"VV"; returns sorted array of roots
PF.solve(input)                   // input {Q,usInv,dsInv,L,N,shape,dims,n}
                                  // -> {errors:[], S, Qb, sec, full, nd, partial,
                                  //     ratios:{QQ,VV}, steps:[{title,lines:[{sym,sub,res}]}]}
```

Elliptical: A closed form (as `partial_flow_tables.elliptical_area`); wetted P =
2∫₀^φ₁ √(a²cos²φ + b²sin²φ) dφ, φ₁ = acos(−z/b), z = y − b, Simpson 4096 panels;
full P via Ramanujan II; T = 2a√(1 − z²/b²).

---

### Task 1: Data + engine geometry/Manning (TDD)

**Files:** create `partial-flow-calculator/lib/pf-data.js`, `lib/pf-engine.js`,
`pf-tests/package.json` (`{"scripts":{"test":"node --test"}}`), `pf-tests/engine.test.js`.

- [ ] Write tests:
  - circular D=2: `geom(1).A === π/2` (1e-12), `full.P === 2π`.
  - elliptical 23×14 in: A/A_f and R/R_f at y/rise .25/.50/.75 equal
    `docs/template-analysis/hds5_chart24_elliptical.csv` rows (1e-4);
    Simpson full P within 1e-6 of Ramanujan.
  - rectangular 4×3: geom(1.5) → A 6, P 7; geom(3) → A 12, P 14.
  - data: 25 circular sizes, 16 elliptical, materials include Concrete pipe n 0.013.
- [ ] `cd partial-flow-calculator/pf-tests && npm test` → FAIL (module missing).
- [ ] Implement data + `makeSection`, `manningV`, `fullFlow`, `state`.
- [ ] Tests PASS. Commit `feat(pf): engine geometry + Manning`.

### Task 2: Peak, normal depth, ratio table, interpolation (TDD)

- [ ] Tests:
  - circular: peak Q/Q_f = 1.0757±0.001 at yD 0.938±0.002; max VV in ratioTable
    1.1397±0.001 near yD 0.81±0.01; state at yD 0.5 → Q/Q_f = 0.5 (1e-9).
  - round trip: for each shape, 10 depths in (0.05..0.9)·rise: Q=state(y).Q →
    normalDepth(Q).y within 1e-6·rise.
  - rectangular 4×3 n .013 S .005 Q 40 → y equals independent Newton solve on
    `Q(y)=1.486/.013*(4y)*((4y)/(4+2y))^(2/3)*√.005` (1e-6).
  - surcharge: Qb = 1.01·peak.Q → status "surcharged"; 0.99·peak.Q → "ok";
    circular Qb between Q_f and peak → `unstable === true`.
  - interpolateYD(circular rows, "VV", 1.10) → two roots, one < 0.81 < other;
    ("QQ", 0.5) → [0.5±0.005]; ("QQ", 2) → [].
- [ ] Run → FAIL. Implement. Run → PASS. Commit `feat(pf): normal depth solver + lookup`.

### Task 3: `solve()` + step-by-step lines (TDD)

- [ ] Tests: solve circular 24 in, Q 10, US 100, DS 99, L 100, N 1, n .013 →
  S 0.01, errors []; steps titles include "Slope", "Full flow", "Normal depth",
  "Partial flow"; every `sub` string contains digits; N=2 → Qb = 5.
  Errors: L 0, DS ≥ US, N 0, Q ≤ 0 each yields a non-empty `errors`.
- [ ] Implement steps per shape (circular θ/A/P; elliptical z/A/Simpson P;
  rectangular A=b·y, P=b+2y). Format numbers 4 sig-ish via `fmt(x, d)`.
- [ ] PASS. Commit `feat(pf): solve + substituted step lines`.

### Task 4: Dev HTML — layout + Calculator tab

**Files:** `partial-flow-calculator/partial-flow-calculator-dev.html`.

- [ ] Shell per spec §5 sketch: header + tab bar (Calculator / Chart / Lookup
  Table), CSS grid 300px | 1fr ≥1100px; 2-col inputs <1100; 1-col <700;
  `@media print` light palette, hide tab bar & non-calc tabs.
- [ ] Inputs: Q, US, DS, L, N, shape, size select (rebuilt per shape, + Custom
  fields), material select (filtered: rectangular → Concrete box default), n field
  (editing marks "custom n"). `input` events → `render()`.
- [ ] Results cards: Full (A,P,R,V,Q per barrel + total Q), Partial (y ft/in,
  y/D, A,P,R,V,Q,T,Fr, % full), Ratios (Q/Q_f, V/V_f) + status banner
  (ok / unstable / surcharged / errors).
- [ ] Steps: render `steps` as blocks: symbolic line, substituted line, result.
- [ ] Iteration table from `nd.iterations`, last row highlighted.
- [ ] Open in browser via Playwright/Chrome headless screenshot at 1280 and 600 px.
  Commit `feat(pf): calculator tab`.

### Task 5: Chart tab + Lookup tab

- [ ] Chart: SVG 0..1.1 × 0..1 with 0.1 grid, two polylines from `ratioTable`
  (QQ solid accent, VV dashed), design point crosshair at (QQ, yD) and (VV, yD),
  mousemove readout (nearest row). Title names shape + size.
- [ ] Lookup: 100-row table; interpolation panel (kind select: Q/Q_f, V/V_f,
  Q_partial, V_partial; value input). Partial → ratio via current per-barrel
  Q_f/V_f. Show all roots (y/D and y ft); highlight bracketing rows; out-of-range
  message.
- [ ] Screenshot check. Commit `feat(pf): chart + lookup tabs`.

### Task 6: Build + offline test

**Files:** `partial-flow-calculator/build-pf.js`, `pf-tests/build.test.js`.

- [ ] Test: after running build, built HTML exists, contains `window.PF`, has no
  `<script src=` and no `http://`/`https://` in `src=`/`href=` attributes.
- [ ] build-pf.js: replace each `<script src="lib/X.js"></script>` with inline
  contents; write `partial-flow-calculator.html`. PASS. Commit built + script.

### Task 7: Docs + deploy

- [ ] `README.md` (main): section listing the four tools with live URLs, incl.
  partial-flow; `docs/deployment-runbook.md`: fourth app + copy line.
- [ ] Run all suites (pf, tests, visualizer, qaqc, pytest). Merge `--no-ff` to main,
  push. gh-pages worktree: copy built → `partial-flow.html`, add to gh-pages
  README, commit, push. HANDOFF.md entry.
