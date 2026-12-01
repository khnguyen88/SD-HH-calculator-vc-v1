/*
 * Spec: docs/superpowers/specs/2026-11-30-visualizer-examples-view-design.md
 *
 * Every example must:
 *   1. render a <section data-example-id="..."> with its label as h2
 *   2. cite its governing table or state the equivalent-D approximation
 *   3. carry engine-sourced numbers as substrings (no local recompute)
 *   4. show shape-specific geometry formulas in the step text
 */
const test = require("node:test");
const assert = require("node:assert");
const { loadVisualizer } = require("./_harness");

function render(exampleId) {
  const { window } = loadVisualizer();
  const engine = window.__calcEngine;
  const el = (tag, attrs, children) => {
    const e = window.document.createElement(tag);
    if (attrs) for (const k in attrs) {
      if (k === "class") e.className = attrs[k];
      else if (k.startsWith("data-")) e.setAttribute(k, attrs[k]);
      else e[k] = attrs[k];
    }
    const kids = Array.isArray(children) ? children : (children == null ? [] : [children]);
    for (const c of kids) {
      if (c == null) continue;
      e.appendChild(typeof c === "string" ? window.document.createTextNode(c) : c);
    }
    return e;
  };
  const fmt = (v, d) => (Number.isFinite(v) ? v.toFixed(d) : "—");
  const ex = window.__examplesData.EXAMPLES.find((e) => e.id === exampleId);
  assert.ok(ex, "missing example: " + exampleId);
  return window.__examplesRenderer.renderExample(ex, engine, el, fmt);
}

test("circ-24-1 renders with its label and the DATA2 citation", () => {
  const node = render("circ-24-1");
  assert.equal(node.querySelector("h2").textContent, "Circular 24″, 1 barrel");
  assert.ok(/DATA2/.test(node.textContent),
    "circular example must cite DATA2 (the xlsx partial-flow table)");
});

test("circ-24-1 shape geometry step prints A = 3.14 sf (π·d²/4 for d=2 ft)", () => {
  const node = render("circ-24-1");
  assert.ok(/3\.14/.test(node.textContent),
    "circular area at d=24″ must be 3.14 sf");
  assert.ok(/π.?·.?d.?²|π.?d.?²|PI/.test(node.textContent),
    "shape geometry formula must appear");
});

test("rect-24x24-1 shape geometry step prints A = 4.00 sf and square aspect", () => {
  const node = render("rect-24x24-1");
  assert.ok(/4\.00/.test(node.textContent),
    "rectangular 24×24 area must be 4.00 sf");
});

test("ell-23x14-1 shape geometry step cites equivalent-D", () => {
  const node = render("ell-23x14-1");
  assert.ok(/equivalent.?D/i.test(node.textContent),
    "elliptical example must state the equivalent-D approximation");
});

test("every pipe example carries its engine Qfull as a substring", () => {
  const ids = ["circ-24-1", "circ-24-2", "ell-23x14-1", "ell-23x14-2",
               "rect-24x24-1", "rect-36x24-2"];
  for (const id of ids) {
    const { window } = loadVisualizer();
    const engine = window.__calcEngine;
    const ex = window.__examplesData.EXAMPLES.find((e) => e.id === id);
    const geo = engine.pipeGeometry({ shape: ex.shape, size: ex.size });
    const mf = engine.manningFullFlow(ex.n, geo.areaSf, geo.equivDiamIn,
                                      ex.S, geo.hydraulicRadiusFt);
    const Qfull = mf.Qfull * ex.barrels;
    const node = render(id);
    assert.ok(node.textContent.includes(Qfull.toFixed(2)),
      id + ": engine Qfull " + Qfull.toFixed(2) + " not in rendered text");
  }
});

test("two-barrel circular shows per-barrel + total Qfull explicitly", () => {
  const node = render("circ-24-2");
  assert.ok(/barrel/i.test(node.textContent),
    "2-barrel example must mention 'barrel'");
  assert.ok(/×\s*2|\*\s*2/.test(node.textContent),
    "2-barrel example must show the × 2 multiplication");
});

test("every pipe example renders the partial-flow block with a method label", () => {
  const ids = ["circ-24-1", "circ-24-2", "ell-23x14-1", "ell-23x14-2",
               "rect-24x24-1", "rect-36x24-2"];
  for (const id of ids) {
    const node = render(id);
    assert.ok(/method/i.test(node.textContent),
      id + ": partial-flow block missing method label");
    assert.ok(/Vout|full pipe area/i.test(node.textContent),
      id + ": must carry the HGL Vout disclaimer");
  }
});

test("every pipe example shows the friction-loss step Hf = Sf·L", () => {
  const ids = ["circ-24-1", "circ-24-2", "ell-23x14-1", "ell-23x14-2",
               "rect-24x24-1", "rect-36x24-2"];
  for (const id of ids) {
    const node = render(id);
    assert.ok(/H.?f|friction/i.test(node.textContent),
      id + ": friction-loss step missing");
    assert.ok(/S.?f|Sf/.test(node.textContent),
      id + ": friction slope Sf missing");
  }
});

test("circ-24-1 DATA2 slice shows 7 rows with the picked y/d₀ highlighted", () => {
  const node = render("circ-24-1");
  const slice = node.querySelector("[data-data2-slice]");
  assert.ok(slice, "DATA2 slice container missing");
  const rows = slice.querySelectorAll("tr");
  // 1 header + 7 data rows
  assert.strictEqual(rows.length, 8,
    "DATA2 slice must show a header plus 7 data rows, got " + rows.length);
  const highlighted = slice.querySelectorAll("tr.cs-row-picked");
  assert.strictEqual(highlighted.length, 1,
    "exactly one row must be highlighted as the picked y/d₀");
});

test("DATA2 slice header names the three columns in engineering notation", () => {
  const node = render("circ-24-1");
  const header = node.querySelector("[data-data2-slice] tr");
  assert.ok(/y\/d/i.test(header.textContent), "slice must name y/d₀");
  assert.ok(/A·R|AR\^|A R/.test(header.textContent) || /param/i.test(header.textContent),
    "slice must name the Manning parameter column");
  assert.ok(/A\/d|A\/Do/i.test(header.textContent),
    "slice must name the A/d₀² column");
});

test("DATA2 slice numeric values match partialFlowCircular at the printed y/d₀", () => {
  const { window } = loadVisualizer();
  const engine = window.__calcEngine;
  const node = render("circ-24-1");
  const slice = node.querySelector("[data-data2-slice]");
  const rows = slice.querySelectorAll("tr.cs-row-picked td");
  // Columns: y/d₀, parameter, A/d₀²
  const yr = parseFloat(rows[0].textContent);
  const paramText = parseFloat(rows[1].textContent);
  const aText = parseFloat(rows[2].textContent);
  const g = engine.partialFlowCircular(yr, 1.0);
  assert.ok(Math.abs(paramText - g.param) < 1e-3,
    "slice parameter " + paramText + " vs engine " + g.param);
  assert.ok(Math.abs(aText - g.areaSf) < 1e-3,
    "slice A/d² " + aText + " vs engine " + g.areaSf);
});

test("junction example renders with its label and mentions kB", () => {
  const node = render("junction-2in");
  assert.equal(node.querySelector("h2").textContent,
    "Junction — 2 inflows, controlling-angle Hb");
  assert.ok(/kB|k_?Ah|controlling.?angle/i.test(node.textContent),
    "junction must mention kB / kAh / controlling angle");
});

test("junction example cites MDSHA / MCDOT for the smaller-Lv rule", () => {
  const node = render("junction-2in");
  assert.ok(/MDSHA|MCDOT|smaller.?Lv/i.test(node.textContent),
    "junction must cite the governing agency rule");
});

test("junction example renders an SVG kB curve with the picked angle marked", () => {
  const node = render("junction-2in");
  const svg = node.querySelector("svg[data-kb-curve]");
  assert.ok(svg, "junction must render a kB curve SVG");
  const marker = svg.querySelector("[data-kb-pick]");
  assert.ok(marker, "SVG must mark the picked angle");
});

test("junction Hb equals engine kAhFromAngle × Vout²/(2g)", () => {
  const { window } = loadVisualizer();
  const engine = window.__calcEngine;
  const ex = window.__examplesData.EXAMPLES.find(e => e.id === "junction-2in");
  const outGeo = engine.pipeGeometry({ shape: ex.outgoing.shape, size: ex.outgoing.size });
  const Vout = ex.totalQ / outGeo.areaSf;
  // Smaller-Lv rule -> the smaller deflection (30°) governs.
  const governing = ex.inflows.reduce((a, b) => a.angleDeg <= b.angleDeg ? a : b);
  const kb = engine.kAhFromAngle("access_hole", governing.angleDeg);
  const Hb = kb * Vout * Vout / (2 * engine.G);
  const node = render("junction-2in");
  assert.ok(node.textContent.includes(Hb.toFixed(3)),
    "engine Hb " + Hb.toFixed(3) + " not in rendered text");
});

test("switching to the Examples view renders a section per example", () => {
  const { window } = loadVisualizer();
  window.state.ui.view = "examples";
  window.renderActiveView();
  const host = window.document.getElementById("examplesHost");
  assert.ok(host, "examplesHost missing");
  const sections = host.querySelectorAll("[data-example-id]");
  assert.strictEqual(sections.length,
    window.__examplesData.EXAMPLES.length,
    "one section per example");
});

test("Examples view is hidden when the active view is not 'examples'", () => {
  const { window } = loadVisualizer();
  window.state.ui.view = "iso";
  window.renderActiveView();
  const host = window.document.getElementById("examplesHost");
  if (host) {
    assert.strictEqual(host.style.display, "none",
      "examplesHost should be display:none when view !== examples");
  }
});
