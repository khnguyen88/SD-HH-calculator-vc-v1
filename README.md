# SD-HH-calculator-vc-v1
A simple SD &amp; HH calculator spun up for personal use.

## Live tools (GitHub Pages)

Each tool is one self-contained HTML file: it works offline, so you can also
download it and open it by double-clicking.

| Tool | Live URL | Source |
|---|---|---|
| Storm Drain Design Calculator | https://khnguyen88.github.io/SD-HH-calculator-vc-v1/ | `drainage-calculator/` |
| HGL/EGL Visualizer | https://khnguyen88.github.io/SD-HH-calculator-vc-v1/visualizer.html | `visualizer/` |
| QA/QC Checker | https://khnguyen88.github.io/SD-HH-calculator-vc-v1/qa-qc-checker.html | `qa-qc-checker/` |
| **Partial-Flow Pipe Calculator** | https://khnguyen88.github.io/SD-HH-calculator-vc-v1/partial-flow.html | `partial-flow-calculator/` |

### Partial-Flow Pipe Calculator

Standalone tool (independent of the other three) for a single storm drain run
flowing partly full. Circular, horizontal elliptical (MDSHA Table 4-6 sizes)
and rectangular box (ASTM C1433 sizes) pipes, or any custom size.

- **Inputs:** design Q, U/S and D/S inverts, length, number of barrels, shape,
  size, material (sets Manning's n from MDSHA Table 4-13; editable).
- **Calculator tab:** full-flow and normal-depth hydraulics (V, Q, y, y/D, A,
  P, R, top width, Froude), step-by-step equations with your numbers
  substituted, and the trial-iteration table for normal depth.
- **Chart tab:** Q/Q_full and V/V_full vs y/D for the current shape and size,
  with the design point marked.
- **Lookup Table tab:** y/D from 0.01 to 1.00, with interpolation from Q/Q_full,
  V/V_full, Q_partial or V_partial (it shows both depths where two exist).

Manning's n is constant with depth. Build with `node partial-flow-calculator/build-pf.js`;
tests: `cd partial-flow-calculator/pf-tests && npm test`.
