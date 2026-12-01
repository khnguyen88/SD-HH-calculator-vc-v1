// Spec: docs/superpowers/specs/2026-11-30-visualizer-examples-view-design.md
// Pure DOM renderers. Take the engine + a DOM helper (el) + a number
// formatter (fmt) as parameters so there are no globals and the module
// is testable with any compatible stand-ins.
(function(){
  "use strict";

  function renderExample(example, engine, el, fmt){
    if (example.kind === "junction") {
      return renderJunctionExample(example, engine, el, fmt);
    }
    return renderPipeExample(example, engine, el, fmt);
  }

  function renderJunctionExample(ex, engine, el, fmt){
    const outGeo = engine.pipeGeometry({ shape: ex.outgoing.shape,
                                         size: ex.outgoing.size });
    const Vout = ex.totalQ / outGeo.areaSf;
    // Smaller-Lv rule: governing deflection is the smaller one.
    const governing = ex.inflows.reduce(
      (a, b) => a.angleDeg <= b.angleDeg ? a : b);
    const kb = engine.kAhFromAngle("access_hole", governing.angleDeg);
    const Hb = kb * Vout * Vout / (2 * engine.G);

    const givenKids = [
      el("h3", { class: "cs-section-title" }, "Given"),
      csEq(el, "Outgoing pipe",
        ex.outgoing.shape + " " + ex.outgoing.size + " in", "", "", ""),
      csEq(el, "Total Q",  fmt(ex.totalQ, 2), "", "", "cfs"),
    ];
    for (const inp of ex.inflows) {
      givenKids.push(csEq(el, "Inflow " + inp.id + " — deflection",
        fmt(inp.angleDeg, 1) + "°", "", "", ""));
      givenKids.push(csEq(el, "Inflow " + inp.id + " — Q",
        fmt(inp.Q, 2), "", "", "cfs"));
    }

    const kids = [
      el("h2", { class: "example-title" }, ex.label),
      el("div", { class: "cs-section" }, givenKids),
      el("div", { class: "cs-section" }, [
        el("h3", { class: "cs-section-title" },
          "Controlling-angle rule"),
        el("div", { class: "cs-note" },
          "MDSHA Ch. 5 / MCDOT §4.3.2.3: smaller-Lv's angle controls " +
          "(default). Lv = 1 − k_Ah, so the smaller k_Ah governs — i.e. " +
          "the smaller deflection wins."),
        csEq(el, "Governing deflection",
          fmt(governing.angleDeg, 1) + "° (Inflow " + governing.id + ")",
          "", "", ""),
      ]),
      el("div", { class: "cs-section" }, [
        el("h3", { class: "cs-section-title" },
          "k_Ah from HEC-22 Table 9.4"),
        el("div", { class: "cs-note" },
          "Piecewise linear in interior angle θ = 180° − deflection. " +
          "Knots at θ = 180°, 157.5°, 135°, 120°, 90° (deflection 0°, " +
          "22.5°, 45°, 60°, 90°)."),
        renderKbCurve(governing.angleDeg, engine, el, fmt),
        csEq(el, "k_Ah (interpolated)",
          "kAhFromAngle(access_hole, " + fmt(governing.angleDeg, 1) + "°)",
          "", fmt(kb, 3), ""),
      ]),
      el("div", { class: "cs-section" }, [
        el("h3", { class: "cs-section-title" }, "Structure loss Hb"),
        csEq(el, "Vout = Q / A_outgoing",
          fmt(ex.totalQ, 2) + " / " + fmt(outGeo.areaSf, 3),
          fmt(Vout, 2), "", "fps"),
        csEq(el, "Hb = k_Ah · Vout² / 2g",
          fmt(kb, 3) + " · " + fmt(Vout, 2) + "² / " + fmt(2 * engine.G, 1),
          fmt(Hb, 3), "", "ft"),
      ]),
    ];
    return el("section", { class: "example-section",
      "data-example-id": ex.id }, kids);
  }

  // Compact SVG: deflection on x (0..90°), k_Ah on y (0..1.5). Four
  // linear segments between the HEC-22 knots, with the picked point
  // marked as a filled circle.
  function renderKbCurve(pickedDeg, engine, el, fmt){
    const W = 320, H = 160, pad = 24;
    const xs = [0, 22.5, 45, 60, 90];
    const pts = xs.map(d => ({
      x: d,
      y: engine.kAhFromAngle("access_hole", d)
    }));
    const xMax = 90, yMax = 1.5;
    const sx = (x) => pad + (x / xMax) * (W - 2 * pad);
    const sy = (y) => H - pad - (y / yMax) * (H - 2 * pad);
    const poly = pts.map(p => sx(p.x) + "," + sy(p.y)).join(" ");

    const pickedY = engine.kAhFromAngle("access_hole", pickedDeg);

    const svgns = "http://www.w3.org/2000/svg";
    const svgEl = (tag, attrs) => {
      const e = document.createElementNS(svgns, tag);
      if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]);
      return e;
    };
    const svg = el("svg", {
      "data-kb-curve": "",
      width: String(W), height: String(H),
      viewBox: "0 0 " + W + " " + H,
      style: "background: var(--panel-bg, #f8f8f8); border: 1px solid #ccc;",
    });
    svg.setAttribute("xmlns", svgns);

    const axisX = svgEl("line", {
      x1: pad, y1: H - pad, x2: W - pad, y2: H - pad,
      stroke: "#666", "stroke-width": "1",
    });
    const axisY = svgEl("line", {
      x1: pad, y1: pad, x2: pad, y2: H - pad,
      stroke: "#666", "stroke-width": "1",
    });
    const curve = svgEl("polyline", {
      points: poly, fill: "none",
      stroke: "#1a7", "stroke-width": "2",
    });
    const xLabel = svgEl("text", {
      x: W / 2, y: H - 6,
      "font-size": "10", "text-anchor": "middle", fill: "#333",
    });
    xLabel.textContent = "deflection (°)";
    const yLabel = svgEl("text", {
      x: 8, y: H / 2,
      "font-size": "10", "text-anchor": "middle", fill: "#333",
      transform: "rotate(-90 8 " + (H / 2) + ")",
    });
    yLabel.textContent = "k_Ah";
    const marker = svgEl("circle", {
      "data-kb-pick": "",
      cx: sx(pickedDeg), cy: sy(pickedY), r: "4",
      fill: "#c22", stroke: "#000", "stroke-width": "1",
    });

    svg.appendChild(axisX);
    svg.appendChild(axisY);
    svg.appendChild(curve);
    svg.appendChild(xLabel);
    svg.appendChild(yLabel);
    svg.appendChild(marker);
    return svg;
  }

  function renderPipeExample(ex, engine, el, fmt){
    const row = { shape: ex.shape, size: ex.size, barrelCount: ex.barrels,
                  n: ex.n, slope: ex.S, length: ex.L };
    const geo = engine.pipeGeometry(row);
    if (!geo) {
      return el("section", { class: "example-section",
        "data-example-id": ex.id }, [
        el("h2", { class: "example-title" }, ex.label),
        el("div", { class: "example-pending" },
          "Pipe geometry could not be resolved for this example."),
      ]);
    }
    const mf = engine.manningFullFlow(ex.n, geo.areaSf, geo.equivDiamIn,
                                      ex.S, geo.hydraulicRadiusFt);
    const QfullTotal = mf.Qfull * ex.barrels;

    const kids = [
      el("h2", { class: "example-title" }, ex.label),
      renderGivenBlock(ex, el, fmt),
      renderGeometryBlock(ex, geo, el, fmt),
      renderSdCapacityBlock(ex, mf, QfullTotal, el, fmt),
      renderPartialFlowBlock(ex, geo, engine, el, fmt),
      renderRatiosBlock(ex, geo, mf, engine, el, fmt),
      renderFrictionBlock(ex, geo, engine, el, fmt),
    ];
    return el("section", { class: "example-section",
      "data-example-id": ex.id }, kids);
  }

  function csEq(el, label, expr, substituted, result, units){
    return el("div", { class: "cs-step" }, [
      el("div", { class: "cs-step-label" }, label),
      el("div", { class: "cs-step-body" },
        expr + (substituted ? "   =   " + substituted : "")
             + (result != null && result !== ""
                 ? "   =   " + result + (units ? " " + units : "")
                 : "")),
    ]);
  }

  function renderGivenBlock(ex, el, fmt){
    return el("div", { class: "cs-section" }, [
      el("h3", { class: "cs-section-title" }, "Given"),
      csEq(el, "Shape",   ex.shape, "", "", ""),
      csEq(el, "Size",    ex.size + " in", "", "", ""),
      csEq(el, "Barrels", String(ex.barrels), "", "", ""),
      csEq(el, "Manning n", fmt(ex.n, 3), "", "", ""),
      csEq(el, "Slope S", fmt(ex.S, 4), "", "ft/ft", ""),
      csEq(el, "Length L", fmt(ex.L, 1), "", "ft", ""),
      csEq(el, "Design Q", fmt(ex.Q, 2), "", "cfs", ""),
    ]);
  }

  function renderGeometryBlock(ex, geo, el, fmt){
    const kids = [el("h3", { class: "cs-section-title" }, "Shape geometry")];
    if (ex.shape === "circular") {
      const d = parseFloat(ex.size);
      kids.push(csEq(el, "A = π·d²/4",
        "π · (" + fmt(d/12, 3) + ")² / 4",
        "", fmt(geo.areaSf, 3), "sf"));
      kids.push(csEq(el, "P = π·d",
        "π · " + fmt(d/12, 3),
        "", fmt(Math.PI * d / 12, 3), "ft"));
      kids.push(csEq(el, "R = A/P = d/4",
        fmt(d/12, 3) + " / 4",
        "", fmt(geo.hydraulicRadiusFt, 3), "ft"));
      kids.push(csEq(el, "D_eq", "d (circle identity)",
        fmt(geo.equivDiamIn, 2), "", "in"));
    } else if (ex.shape === "rectangular") {
      const parts = ex.size.split("x").map(Number);
      const W = parts[0], H = parts[1];
      kids.push(csEq(el, "A = W·H",
        fmt(W/12, 3) + " · " + fmt(H/12, 3),
        "", fmt(geo.areaSf, 3), "sf"));
      kids.push(csEq(el, "P = 2(W+H)",
        "2 · (" + fmt(W/12, 3) + " + " + fmt(H/12, 3) + ")",
        "", fmt(2*(W+H)/12, 3), "ft"));
      kids.push(csEq(el, "R = A/P",
        fmt(geo.areaSf, 3) + " / " + fmt(2*(W+H)/12, 3),
        "", fmt(geo.hydraulicRadiusFt, 3), "ft"));
      kids.push(csEq(el, "D_eq = 2·W·H/(W+H)",
        "equivalent-D (2WH/(W+H)); used for Manning's R in the xlsx template",
        fmt(geo.equivDiamIn, 2), "", "in"));
    } else {
      // elliptical
      const parts = ex.size.split("x").map(Number);
      const S = parts[0], T = parts[1];
      kids.push(csEq(el, "A ≈ π·S·T/4",
        "π · " + fmt(S/12, 3) + " · " + fmt(T/12, 3) + " / 4",
        "", fmt(geo.areaSf, 3), "sf"));
      kids.push(csEq(el, "R",
        "computed by ellipticalLookup (HDS-5 Chart 24 equivalents)",
        "", fmt(geo.hydraulicRadiusFt, 3), "ft"));
      kids.push(csEq(el, "D_eq = equivalent diameter",
        "equivalent-D (circular lookup for Manning's R)",
        fmt(geo.equivDiamIn, 2), "", "in"));
    }
    return el("div", { class: "cs-section" }, kids);
  }

  function renderSdCapacityBlock(ex, mf, QfullTotal, el, fmt){
    const kids = [el("h3", { class: "cs-section-title" }, "SD capacity (Manning full-flow)")];
    kids.push(csEq(el,
      "Q_full_per_barrel = (1.486/n) · A · R^(2/3) · S^(1/2)",
      "(1.486 / " + fmt(ex.n, 3) + ") · <A> · <R>^(2/3) · √" + fmt(ex.S, 4),
      fmt(mf.Qfull, 2), "", "cfs"));
    if (ex.barrels > 1) {
      kids.push(csEq(el,
        "Q_full_total = Q_full_per_barrel × barrels",
        fmt(mf.Qfull, 2) + " × " + ex.barrels,
        fmt(QfullTotal, 2), "", "cfs"));
    }
    return el("div", { class: "cs-section" }, kids);
  }

  function renderPartialFlowBlock(ex, geo, engine, el, fmt){
    const steps = engine.partialFlowSteps({
      label: ex.label,
      Q: ex.Q, n: ex.n, S: ex.S,
      diamFt: geo.equivDiamIn / 12,
      shape: ex.shape,
      areaFullSf: geo.areaSf,
    });
    const kids = [
      el("h3", { class: "cs-section-title" }, "Partial-flow depth"),
      el("div", { class: "cs-note" }, "method: " + steps.method),
    ];
    for (const s of steps.steps) {
      kids.push(csEq(el, s.label, s.expr, s.substituted, s.result, s.units));
    }
    if (steps.note) kids.push(el("div", { class: "cs-note" }, steps.note));
    kids.push(el("div", { class: "cs-note" }, steps.hglNote));

    // Table reference: inline a slice of DATA2 for circular; narrate the
    // equivalent-D caveat for non-circular.
    if (ex.shape === "circular" && steps.solved && !steps.surcharged) {
      let pickedYr = null;
      for (const s of steps.steps) {
        if (/y\/d/i.test(s.label) && /Solve/i.test(s.label)) {
          pickedYr = parseFloat(s.result);
        }
      }
      if (Number.isFinite(pickedYr)) {
        kids.push(renderData2Slice(pickedYr, geo.equivDiamIn / 12, engine, el, fmt));
      }
    } else {
      kids.push(el("div", { class: "cs-note" },
        "Non-circular partial-flow is solved via the equivalent-diameter " +
        "approximation. The xlsx template's DATA3 block carries per-shape " +
        "lookup tables for true depth; this view reports the equivalent-D " +
        "result the engine uses."));
    }
    return el("div", { class: "cs-section" }, kids);
  }

  function renderRatiosBlock(ex, geo, mf, engine, el, fmt){
    const sol = engine.solvePartialFlow({
      Q: ex.Q, n: ex.n, S: ex.S,
      diamFt: geo.equivDiamIn / 12,
    });
    const kids = [el("h3", { class: "cs-section-title" }, "Full/partial ratios")];
    if (sol.solved && !sol.surcharged) {
      const QoverQf = ex.Q / mf.Qfull;
      const VoverVf = sol.V / mf.V;
      const AoverAf = sol.areaSf / geo.areaSf;
      kids.push(csEq(el, "Q/Qfull",
        fmt(ex.Q, 2) + " / " + fmt(mf.Qfull, 2),
        "", fmt(QoverQf, 3), ""));
      kids.push(csEq(el, "A/Afull",
        fmt(sol.areaSf, 3) + " / " + fmt(geo.areaSf, 3),
        "", fmt(AoverAf, 3), ""));
      kids.push(csEq(el, "V/Vfull",
        fmt(sol.V, 2) + " / " + fmt(mf.V, 2),
        "", fmt(VoverVf, 3), ""));
    } else {
      kids.push(el("div", { class: "cs-note" },
        "Ratios not shown — the partial-flow solve " +
        (sol.surcharged ? "reports surcharge." : "did not converge.")));
    }
    return el("div", { class: "cs-section" }, kids);
  }

  function renderFrictionBlock(ex, geo, engine, el, fmt){
    const Sf = engine.frictionSlope(ex.Q, ex.n, geo.areaSf, geo.hydraulicRadiusFt);
    const Hf = Sf * ex.L;
    return el("div", { class: "cs-section" }, [
      el("h3", { class: "cs-section-title" }, "Friction loss (HGL component)"),
      csEq(el,
        "Sf = (Q·n / (1.486·A·R^(2/3)))²",
        "(" + fmt(ex.Q, 2) + " · " + fmt(ex.n, 3)
          + " / (1.486 · " + fmt(geo.areaSf, 3)
          + " · " + fmt(geo.hydraulicRadiusFt, 3) + "^(2/3)))²",
        fmt(Sf, 6), "", "ft/ft"),
      csEq(el,
        "Hf = Sf · L",
        fmt(Sf, 6) + " · " + fmt(ex.L, 1),
        fmt(Hf, 4), "", "ft"),
    ]);
  }

  // Spec 7c Task 8 verified: closed-form A·R^(2/3)/d₀^(8/3), A/d₀² match
  // DATA2's tabulated values to 2×10⁻³. Rather than inline 100 rows of
  // numeric data (and risk drift), the slice is computed on demand from
  // engine.partialFlowCircular — the same math DATA2 encodes.
  function renderData2Slice(pickedYr, diamFt, engine, el, fmt){
    // Snap to DATA2's 0.01 grid so highlighted row aligns with how a
    // reviewer would look it up in the xlsx.
    const snapped = Math.max(0.01, Math.min(0.99, Math.round(pickedYr * 100) / 100));
    const rows = [];
    for (let i = -3; i <= 3; i++) {
      const yr = snapped + i * 0.01;
      if (yr <= 0 || yr > 1) continue;
      const g = engine.partialFlowCircular(yr, 1.0);
      rows.push({ yr, param: g.param, aOverD2: g.areaSf });
    }
    const head = el("tr", {}, [
      el("th", {}, "y/d₀"),
      el("th", {}, "A·R^(2/3)/d₀^(8/3)"),
      el("th", {}, "A/d₀²"),
    ]);
    const body = rows.map(r => el("tr", {
      class: Math.abs(r.yr - snapped) < 1e-9 ? "cs-row-picked" : ""
    }, [
      el("td", {}, fmt(r.yr, 2)),
      el("td", {}, fmt(r.param, 4)),
      el("td", {}, fmt(r.aOverD2, 4)),
    ]));
    return el("div", { class: "cs-section" }, [
      el("div", { class: "cs-note" },
        "DATA2 slice (col A = A·R^(2/3)/d₀^(8/3), col B = y/d₀, " +
        "col C = A/d₀²). Values computed from the exact closed form; " +
        "matches the xlsx DATA2 table to 2×10⁻³."),
      el("table", { class: "cs-table", "data-data2-slice": "" },
        [head].concat(body)),
    ]);
  }

  function renderExamplesView(engine, el, fmt){
    const exs = (window.__examplesData && window.__examplesData.EXAMPLES) || [];
    const wrap = el("section", { id: "examplesView" });
    wrap.appendChild(el("div", { class: "examples-toolbar" }, [
      el("h1", { class: "examples-title" }, "Worked Examples — Pipe Hydraulics"),
      el("button", {
        class: "btn btn-sm",
        onclick: () => window.print(),
      }, "🖨 Print this reference"),
    ]));
    for (const ex of exs) {
      wrap.appendChild(renderExample(ex, engine, el, fmt));
    }
    return wrap;
  }

  if (typeof window !== "undefined") {
    window.__examplesRenderer = { renderExample, renderExamplesView };
  }
})();
