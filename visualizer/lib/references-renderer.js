// Spec: docs/superpowers/specs/2026-12-01-references-tables-design.md
// Renders the References view: external doc URLs, full DATA2, HEC-22
// Table 9.4, and TABLE46 (HDS-5 Chart 24 proxy). Every number comes
// from window.__calcEngine; references data comes from
// window.__referencesData. Pure functions — no globals captured.
(function(){
  "use strict";

  function renderReferencesView(engine, el, fmt){
    const data = (window.__referencesData && window.__referencesData.REFERENCES) || [];
    const wrap = el("section", { id: "referencesView" });
    wrap.appendChild(el("div", { class: "examples-toolbar" }, [
      el("h1", { class: "examples-title" }, "References & Lookup Tables"),
      el("button", {
        class: "btn btn-sm",
        onclick: () => window.print(),
      }, "🖨 Print this reference"),
    ]));
    wrap.appendChild(renderExternalRefs(data, el));
    wrap.appendChild(renderData2FullTable(engine, el, fmt));
    wrap.appendChild(renderKbTable(engine, el, fmt));
    wrap.appendChild(renderTable46(engine, el, fmt));
    return wrap;
  }

  function renderExternalRefs(data, el){
    const head = el("tr", {}, [
      el("th", {}, "Document"),
      el("th", {}, "Section / table / chart"),
      el("th", {}, "Link"),
      el("th", {}, "Used in"),
    ]);
    const body = data.map(r => el("tr", {}, [
      el("td", {}, r.doc),
      el("td", {}, r.section),
      el("td", {}, [el("a", {
        href: r.url,
        target: "_blank",
        rel: "noopener noreferrer",
      }, r.url)]),
      el("td", {}, r.usedIn),
    ]));
    return el("div", { class: "example-section", "data-refs-block": "external" }, [
      el("h2", { class: "example-title" }, "External document references"),
      el("div", { class: "cs-note" },
        "Links open in a new tab. The repo also bundles HEC-22 " +
        "(docs/hif24006.pdf) and MDSHA / MCDOT / PG County manuals " +
        "as PDFs; HDS-5 is linked out only (not bundled)."),
      el("table", { class: "cs-table cs-table-wide" }, [head].concat(body)),
    ]);
  }

  function renderData2FullTable(engine, el, fmt){
    const head = el("tr", {}, [
      el("th", {}, "y/d₀"),
      el("th", {}, "A·R^(2/3)/d₀^(8/3)"),
      el("th", {}, "A/d₀²"),
    ]);
    const body = [];
    for (let i = 1; i <= 100; i++) {
      const yr = i / 100;
      const g = engine.partialFlowCircular(yr, 1.0);
      body.push(el("tr", {}, [
        el("td", {}, fmt(yr, 2)),
        el("td", {}, fmt(g.param, 4)),
        el("td", {}, fmt(g.areaSf, 4)),
      ]));
    }
    const details = el("details", {},  [
      el("summary", {}, "DATA2 — full 100-row circular partial-flow table (click to expand)"),
      el("div", { class: "cs-note" },
        "Computed from engine.partialFlowCircular (exact closed form). " +
        "Matches the xlsx DATA2 table to 2×10⁻³; see Spec 7c Task 8 " +
        "for the agreement test."),
      el("table", { class: "cs-table", "data-data2-full": "" },
        [head].concat(body)),
    ]);
    return el("div", { class: "example-section", "data-refs-block": "data2" }, [
      el("h2", { class: "example-title" },
        "DATA2 — circular partial-flow lookup (100 rows)"),
      details,
    ]);
  }

  function renderKbTable(engine, el, fmt){
    const rows = [
      { defl: 0,    theta: 180 },
      { defl: 22.5, theta: 157.5 },
      { defl: 45,   theta: 135 },
      { defl: 60,   theta: 120 },
      { defl: 90,   theta: 90 },
    ];
    const head = el("tr", {}, [
      el("th", {}, "Interior angle θ (°)"),
      el("th", {}, "Deflection (°)"),
      el("th", {}, "k_Ah (access_hole)"),
    ]);
    const body = rows.map(r => el("tr", { "data-kb-knot": "" }, [
      el("td", {}, fmt(r.theta, 1)),
      el("td", {}, fmt(r.defl, 1)),
      el("td", {}, fmt(engine.kAhFromAngle("access_hole", r.defl), 3)),
    ]));
    return el("div", { class: "example-section", "data-refs-block": "hec22-9-4" }, [
      el("h2", { class: "example-title" },
        "HEC-22 Table 9.4 — k_Ah piecewise linear (access_hole)"),
      el("div", { class: "cs-note" },
        "Values from engine.kAhFromAngle. Piecewise linear between the " +
        "five knots below. The junction Example renders this same curve " +
        "as an SVG with the picked deflection marked."),
      el("table", { class: "cs-table" }, [head].concat(body)),
    ]);
  }

  function renderTable46(engine, el, fmt){
    const t = engine.TABLE46 || [];
    const head = el("tr", {}, [
      el("th", {}, "Circular D (in)"),
      el("th", {}, "Circular A (sf)"),
      el("th", {}, "Elliptical span (in)"),
      el("th", {}, "Elliptical rise (in)"),
      el("th", {}, "Elliptical A (sf)"),
    ]);
    const body = t.map(r => el("tr", {}, [
      el("td", {}, fmt(r.cdia, 0)),
      el("td", {}, fmt(r.carea, 2)),
      el("td", {}, r.espan == null ? "—" : fmt(r.espan, 0)),
      el("td", {}, r.erise == null ? "—" : fmt(r.erise, 0)),
      el("td", {}, r.earea == null ? "—" : fmt(r.earea, 2)),
    ]));
    return el("div", { class: "example-section", "data-refs-block": "table46" }, [
      el("h2", { class: "example-title" },
        "TABLE46 — HDS-5 Chart 24 proxy (circular ↔ elliptical equivalents)"),
      el("div", { class: "cs-note" },
        "This is the engine's actual lookup for elliptical pipes " +
        "(equivalent-D approximation). Dashes mean no canonical " +
        "elliptical size exists at that circular diameter; the engine " +
        "interpolates or falls through to circular. For the original " +
        "chart see the HDS-5 link above."),
      el("table", { class: "cs-table cs-table-wide", "data-table46": "" },
        [head].concat(body)),
    ]);
  }

  if (typeof window !== "undefined") {
    window.__referencesRenderer = { renderReferencesView,
      renderExternalRefs, renderData2FullTable, renderKbTable, renderTable46 };
  }
})();
